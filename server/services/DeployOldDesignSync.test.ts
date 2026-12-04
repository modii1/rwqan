import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  runOldDesignTestSync,
  type DeployAutoSyncDependencies,
} from "./DeployAutoSyncService";

const OLD = "/old";
const WT = "/old-test";
const HEAD = "b".repeat(40);
const REMOTE = "a".repeat(40);

function harness(input: {
  oldStatus?: string;
  oldFiles?: Record<string, string>;
  targetStatus?: string;
  ahead?: number;
  behind?: number;
  checksOk?: boolean;
  noStagedChanges?: boolean;
}) {
  const oldFiles = input.oldFiles ?? {};
  const written = new Map<string, string>();
  const pushed: string[] = [];
  const ahead = input.ahead ?? 0;
  const behind = input.behind ?? 0;
  let remoteTip = ahead > 0 || behind > 0 ? REMOTE : HEAD;

  const deps: DeployAutoSyncDependencies = {
    run: async (args: string[], cwd: string) => {
      const cmd = args.join(" ");
      if (cmd === "rev-parse --verify refs/heads/test/old-design") return HEAD;
      if (cmd === "rev-parse --abbrev-ref HEAD") return "test/old-design";
      if (cmd === "status --porcelain --untracked-files=all") {
        return cwd === OLD ? input.oldStatus ?? "" : input.targetStatus ?? "";
      }
      if (cmd === "rev-parse HEAD") return HEAD;
      if (cmd === "diff --cached --quiet") {
        if (input.noStagedChanges) return "";
        throw new Error("staged changes");
      }
      if (args[0] === "rev-list") return `${ahead}\t${behind}`;
      if (cmd === "config --get remote.origin.url") {
        return "https://github.com/modii1/rwqan.git";
      }
      if (args[0] === "config" && args[1] === "--get") return "";
      if (args[0] === "add") return "";
      if (args.includes("commit")) return "";
      if (args[0] === "branch") return "";
      if (args[0] === "worktree") return "";
      throw new Error(`unexpected git call: ${cmd}`);
    },
    showFile: async () => "",
    runWithInput: async () => "",
    push: async (_args: string[], cwd: string) => {
      pushed.push(cwd);
      remoteTip = HEAD;
      return "";
    },
    lsRemote: async () => `${remoteTip}\trefs/heads/test/old-design`,
    readTextFile: async (absolutePath: string) => {
      // The service resolves paths with the OS separator; normalize for the map.
      const normalized = absolutePath.replace(/\\/g, "/");
      const relative = normalized.slice(normalized.lastIndexOf("/old/") + "/old/".length);
      return oldFiles[relative] ?? null;
    },
    writeTextFile: async (absolutePath: string, content: string) => {
      written.set(absolutePath, content);
    },
    deleteFile: async (absolutePath: string) => {
      written.delete(absolutePath);
    },
    checks: {
      typecheck: async () => ({
        ok: input.checksOk !== false,
        detail: input.checksOk === false ? "tsc failed" : "ok",
      }),
      tests: async () => ({
        ok: input.checksOk !== false,
        detail: input.checksOk === false ? "tests failed" : "ok",
      }),
      build: async () => ({ ok: true, detail: "ok" }),
    },
  };

  return { deps, written, pushed };
}

function run(deps: DeployAutoSyncDependencies) {
  return runOldDesignTestSync({
    oldWorkspace: OLD,
    repoRoot: OLD,
    worktreePath: WT,
    dependencies: deps,
  });
}

test("OLD sync with no working-tree changes and no unpushed commits is a precise skip", async () => {
  const { deps, pushed } = harness({});
  const result = await run(deps);
  assert.equal(result.ok, true);
  assert.equal(result.skipped, true);
  assert.equal(result.pushed, false);
  assert.equal(result.branch, "test/old-design");
  assert.equal(result.remoteSha, HEAD);
  assert.match(result.detail, /OLD/);
  assert.match(result.detail, /test\/old-design/);
  assert.equal(pushed.length, 0);
});

test("OLD sync mirrors Working Tree changes into test/old-design and pushes", async () => {
  const { deps, written, pushed } = harness({
    oldStatus: " M src/feature.ts",
    oldFiles: { "src/feature.ts": "export const feature = true;" },
  });
  const result = await run(deps);
  assert.equal(result.ok, true);
  assert.equal(result.pushed, true);
  assert.equal(result.skipped, false);
  assert.equal(result.branch, "test/old-design");
  assert.equal(
    written.get(path.resolve(WT, "src/feature.ts")),
    "export const feature = true;",
  );
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0], WT);
});

test("repeating OLD sync after a successful push is no_changes, with no new commit or push", async () => {
  const { deps, pushed } = harness({
    oldStatus: " M src/feature.ts",
    oldFiles: { "src/feature.ts": "already synced" },
    noStagedChanges: true,
  });
  const result = await run(deps);
  assert.equal(result.ok, true);
  assert.equal(result.skipped, true);
  assert.equal(result.pushed, false);
  assert.equal(result.changeCount, 0);
  assert.equal(result.branch, "test/old-design");
  assert.equal(result.commitSha, HEAD);
  assert.equal(result.remoteSha, HEAD);
  assert.match(result.detail, /لا توجد تحديثات جديدة/);
  assert.match(result.detail, /متزامنة بالفعل/);
  assert.match(result.detail, /test\/old-design/);
  assert.equal(pushed.length, 0);
});

test("OLD sync refuses to commit or push when the local branch is behind origin", async () => {
  const { deps, pushed } = harness({
    oldStatus: " M src/feature.ts",
    oldFiles: { "src/feature.ts": "local copy" },
    noStagedChanges: true,
    behind: 1,
  });
  const result = await run(deps);
  assert.equal(result.ok, false);
  assert.equal(result.pushed, false);
  assert.match(result.detail, /متأخر عن origin\/test\/old-design/);
  assert.match(result.detail, /لم يُنشأ Commit ولم يُنفّذ Push/);
  assert.equal(pushed.length, 0);
});

test("OLD sync pushes existing unpushed commits even without Working Tree changes", async () => {
  const { deps, pushed } = harness({ ahead: 2 });
  const result = await run(deps);
  assert.equal(result.ok, true);
  assert.equal(result.pushed, true);
  assert.equal(result.skipped, false);
  assert.equal(pushed.length, 1);
});

test("OLD sync refuses a dirty dedicated worktree instead of overwriting it", async () => {
  const { deps, written, pushed } = harness({
    oldStatus: " M src/feature.ts",
    oldFiles: { "src/feature.ts": "x" },
    targetStatus: " M other.ts",
  });
  const result = await run(deps);
  assert.equal(result.ok, false);
  assert.equal(result.pushed, false);
  assert.equal(written.size, 0);
  assert.equal(pushed.length, 0);
  assert.match(result.detail, /تعارض/);
});

test("OLD sync never writes or pushes when checks fail", async () => {
  const { deps, written, pushed } = harness({
    oldStatus: " M src/feature.ts",
    oldFiles: { "src/feature.ts": "x" },
    checksOk: false,
  });
  const result = await run(deps);
  assert.equal(result.ok, false);
  assert.equal(result.pushed, false);
  assert.equal(written.size, 0);
  assert.equal(pushed.length, 0);
});
