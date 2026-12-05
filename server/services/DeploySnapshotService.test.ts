import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import {
  buildSnapshotPreview,
  ensureSnapshot,
  readDeploySnapshotSource,
  resolveDesignWorkspace,
  verifySnapshotForDeploy,
  type DeploySnapshotDependencies,
} from "./DeploySnapshotService";

const OLD_SHA = "15c60767c49b812f6f35e8c29245651cbd4fe3dd";

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  }).trim();
}

function initRepo(): string {
  const root = mkdtempSync(path.join(tmpdir(), "rwqan-snapshot-test-"));
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "snapshot-test@rwqan.local"]);
  git(root, ["config", "user.name", "Snapshot Test"]);
  mkdirSync(path.join(root, "src"), { recursive: true });
  writeFileSync(path.join(root, "src", "app.ts"), "export const value = 1;\n");
  writeFileSync(path.join(root, "apphosting.yaml"), "runConfig:\n  minInstances: 0\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "base"]);
  return root;
}

function fakeRemote(gitCwd: string) {
  const tags = new Map<string, string>();
  const deps: Partial<DeploySnapshotDependencies> = {
    push: async (args, cwd) => {
      const refspec = args[2] ?? "";
      const tag = refspec.split(":")[0]?.replace(/^refs\/tags\//, "") ?? "";
      const sha = git(cwd, ["rev-parse", `refs/tags/${tag}`]);
      tags.set(tag, sha);
      return "";
    },
    lsRemote: async (args) => {
      const ref = args[args.length - 1] ?? "";
      const tag = ref.replace(/^refs\/tags\//, "");
      if (tag.endsWith("*")) {
        const prefix = tag.slice(0, -1);
        return [...tags.entries()]
          .filter(([name]) => name.startsWith(prefix))
          .map(([name, sha]) => `${sha}\trefs/tags/${name}`)
          .join("\n");
      }
      const sha = tags.get(tag);
      return sha ? `${sha}\trefs/tags/${tag}` : "";
    },
    checks: {
      typecheck: async () => ({ ok: true, detail: "ok" }),
      tests: async () => ({ ok: true, detail: "ok" }),
    },
  };
  return { tags, deps, gitCwd };
}

test("a modified local file is included in the snapshot and the local tree is untouched", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 2;\n");
    const before = git(root, ["status", "--porcelain"]);
    const result = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      runChecks: true,
      dependencies: remote.deps,
    });
    assert.equal(result.ok, true);
    assert.equal(result.preview?.available, true);
    assert.ok(result.preview?.snapshotSha);
    assert.equal(
      git(root, ["show", `${result.preview!.snapshotSha}:src/app.ts`]),
      "export const value = 2;",
    );
    assert.equal(git(root, ["status", "--porcelain"]), before);
    assert.equal(remote.tags.has(result.preview!.snapshotTag!), true);
    assert.match(result.detail, /Snapshot/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an untracked application file is included; artifacts are excluded and secrets block publishing", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    mkdirSync(path.join(root, "src"), { recursive: true });
    writeFileSync(path.join(root, "src", "new-feature.ts"), "export const added = true;\n");
    mkdirSync(path.join(root, "reports"), { recursive: true });
    writeFileSync(path.join(root, "reports", "generated.json"), "{}\n");
    writeFileSync(path.join(root, ".env"), "SECRET=do-not-commit\n");

    const preview = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.equal(preview.available, false);
    assert.equal(preview.blockedFiles.includes(".env"), true);
    assert.equal(preview.excludedFiles.includes("reports/generated.json"), true);
    assert.equal(preview.includedFiles.includes("src/new-feature.ts"), true);

    rmSync(path.join(root, ".env"));
    const result = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.equal(result.ok, true);
    assert.equal(
      git(root, ["show", `${result.preview!.snapshotSha}:src/new-feature.ts`]),
      "export const added = true;",
    );
    const artifact = spawnSync(
      "git",
      ["cat-file", "-e", `${result.preview!.snapshotSha}:reports/generated.json`],
      { cwd: root, stdio: "ignore", windowsHide: true },
    );
    assert.notEqual(artifact.status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a stale or pinned SHA can never be substituted for the current LOCAL snapshot", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 3;\n");
    const preview = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.ok(preview.snapshotSha);
    assert.notEqual(preview.snapshotSha, OLD_SHA);
    const refused = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      expectedSha: OLD_SHA,
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.equal(refused.ok, false);
    assert.match(refused.detail, /تغيّرت|لن يُنشر/);
    assert.equal(remote.tags.size, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("OLD and NEW use separate worktrees and separate snapshot namespaces", async () => {
  const root = initRepo();
  const newPath = path.join(path.dirname(root), `${path.basename(root)}-new`);
  try {
    git(root, ["worktree", "add", "-b", "test/unified-gateway-ui-only", newPath, "main"]);
    writeFileSync(path.join(root, "src", "old-only.ts"), "export const oldOnly = true;\n");
    writeFileSync(path.join(newPath, "src", "new-only.ts"), "export const newOnly = true;\n");
    const remote = fakeRemote(root);

    const oldWs = await resolveDesignWorkspace(root, "OLD", remote.deps);
    const newWs = await resolveDesignWorkspace(root, "NEW", remote.deps);
    assert.equal(path.resolve(oldWs.path), path.resolve(root));
    assert.equal(path.resolve(newWs.path), path.resolve(newPath));

    const oldPreview = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    const newPreview = await buildSnapshotPreview({
      repoRoot: root,
      design: "NEW",
      dependencies: remote.deps,
    });
    assert.match(oldPreview.snapshotTag ?? "", /^rwqan-snapshot\/OLD\//);
    assert.match(newPreview.snapshotTag ?? "", /^rwqan-snapshot\/NEW\//);
    assert.equal(oldPreview.includedFiles.includes("src/old-only.ts"), true);
    assert.equal(oldPreview.includedFiles.includes("src/new-only.ts"), false);
    assert.equal(newPreview.includedFiles.includes("src/new-only.ts"), true);
    assert.equal(newPreview.includedFiles.includes("src/old-only.ts"), false);
  } finally {
    rmSync(newPath, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});

test("TEST and LIVE can resolve the exact same snapshot SHA", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 4;\n");
    const result = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.equal(result.ok, true);
    const sha = result.preview!.snapshotSha!;
    remote.tags.set(`rwqan-tested/OLD/${sha}`, sha);
    // An older saved snapshot must be listed but never selected as current.
    remote.tags.set(`rwqan-snapshot/OLD/${"e".repeat(40)}`, "e".repeat(40));

    const source = await readDeploySnapshotSource({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    assert.equal(source.snapshotProtocol, 2);
    assert.equal(source.snapshotSha, sha);
    assert.equal(source.snapshotSaved, true);
    assert.equal(source.tested, true);
    assert.equal(source.savedSnapshotTags?.includes(result.preview!.snapshotTag!), true);
    assert.equal(source.savedSnapshotTags?.includes(`rwqan-snapshot/OLD/${"e".repeat(40)}`), true);

    const testGate = await verifySnapshotForDeploy({
      repoRoot: root,
      design: "OLD",
      sha,
      requireTested: false,
      dependencies: remote.deps,
    });
    const liveGate = await verifySnapshotForDeploy({
      repoRoot: root,
      design: "OLD",
      sha,
      requireTested: true,
      dependencies: remote.deps,
    });
    assert.equal(testGate.ok, true);
    assert.equal(liveGate.ok, true);
    assert.equal(liveGate.tested, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("LIVE refuses a snapshot SHA that did not succeed on TEST", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 5;\n");
    const result = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    const sha = result.preview!.snapshotSha!;
    const liveGate = await verifySnapshotForDeploy({
      repoRoot: root,
      design: "OLD",
      sha,
      requireTested: true,
      dependencies: remote.deps,
    });
    assert.equal(liveGate.ok, false);
    assert.match(liveGate.reason ?? "", /TEST/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("snapshot push failure stops publishing and never falls back to an older SHA", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    const failing: Partial<DeploySnapshotDependencies> = {
      ...remote.deps,
      push: async () => {
        throw new Error("network refused");
      },
    };
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 6;\n");
    const result = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: failing,
    });
    assert.equal(result.ok, false);
    assert.match(result.detail, /فشل رفع Snapshot/);
    assert.equal(remote.tags.size, 0);
    const liveGate = await verifySnapshotForDeploy({
      repoRoot: root,
      design: "OLD",
      sha: result.preview?.snapshotSha ?? OLD_SHA,
      requireTested: true,
      dependencies: remote.deps,
    });
    assert.equal(liveGate.ok, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("repeating the same snapshot does not create an empty commit or a new SHA", async () => {
  const root = initRepo();
  try {
    const remote = fakeRemote(root);
    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 7;\n");
    const first = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    const second = await ensureSnapshot({
      repoRoot: root,
      design: "OLD",
      workspacePath: root,
      dependencies: remote.deps,
    });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(first.preview!.snapshotSha, second.preview!.snapshotSha);
    assert.equal(first.pushed, true);
    assert.equal(second.pushed, false);
    assert.equal(remote.tags.size, 1);
    assert.equal(git(root, ["rev-list", "--count", "HEAD"]), "1");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a one-character edit in OLD or NEW changes only that design's snapshot SHA", async () => {
  const root = initRepo();
  const newPath = path.join(path.dirname(root), `${path.basename(root)}-new-char`);
  try {
    git(root, ["worktree", "add", "-b", "test/unified-gateway-ui-only", newPath, "main"]);
    const remote = fakeRemote(root);

    const oldBefore = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    const newBefore = await buildSnapshotPreview({
      repoRoot: root,
      design: "NEW",
      dependencies: remote.deps,
    });

    writeFileSync(path.join(root, "src", "app.ts"), "export const value = 2;\n");
    const oldAfter = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    const newUnchanged = await buildSnapshotPreview({
      repoRoot: root,
      design: "NEW",
      dependencies: remote.deps,
    });
    assert.notEqual(oldAfter.snapshotSha, oldBefore.snapshotSha);
    assert.equal(newUnchanged.snapshotSha, newBefore.snapshotSha);

    writeFileSync(path.join(newPath, "src", "app.ts"), "export const value = 2;\n");
    const newAfter = await buildSnapshotPreview({
      repoRoot: root,
      design: "NEW",
      dependencies: remote.deps,
    });
    const oldUnchanged = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    assert.notEqual(newAfter.snapshotSha, newBefore.snapshotSha);
    assert.equal(oldUnchanged.snapshotSha, oldAfter.snapshotSha);

    // Re-previewing the same content is stable: no empty/new snapshot SHA.
    const oldRepeat = await buildSnapshotPreview({
      repoRoot: root,
      design: "OLD",
      dependencies: remote.deps,
    });
    assert.equal(oldRepeat.snapshotSha, oldAfter.snapshotSha);
  } finally {
    rmSync(newPath, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
  }
});