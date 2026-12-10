import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import {
  snapshotTagFor,
  testedTagFor,
  testDesignBranch,
  type TestPublishSource,
} from "../config/testPublishSources";
import { runCheckCommand } from "./DeployAutoSyncService";
import {
  isSecretFileName,
  secretContentDetectedIn,
} from "./DeployChecksService";
import {
  classifyPath,
  parseStatusChanges,
} from "./DeployGitPushService";
import { parseWorktreeList } from "./DeployWorkspace";

/**
 * RWQAN deploy snapshots.
 *
 * LOCAL is the source of truth. A snapshot is an immutable Git commit whose
 * tree is the selected worktree's application content (tracked + selected
 * untracked files) on top of its current HEAD. The commit is published under a
 * design-scoped tag:
 *
 *   refs/tags/rwqan-snapshot/OLD/<full-sha>
 *   refs/tags/rwqan-snapshot/NEW/<full-sha>
 *
 * TEST and LIVE both deploy exactly that tag target. A second tag, created by
 * the TEST workflow only after its rollout succeeds, records that the same SHA
 * was tested:
 *
 *   refs/tags/rwqan-tested/OLD/<full-sha>
 *   refs/tags/rwqan-tested/NEW/<full-sha>
 *
 * No branch is moved and no merge/reset/clean/checkout/stash is performed. The
 * current worktree and its index are never modified: a temporary Git index is
 * used to build the snapshot tree.
 */

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 30_000;
const GIT_MAX_BUFFER = 1024 * 1024 * 64;
const MAX_SCANNED_FILE_BYTES = 512 * 1024;

export type SnapshotDesign = TestPublishSource;

export interface DeploySnapshotDependencies {
  run(
    args: string[],
    cwd: string,
    environment?: Record<string, string | undefined>,
  ): Promise<string>;
  push(args: string[], cwd: string): Promise<string>;
  lsRemote(args: string[], cwd: string): Promise<string>;
  readTextFile(absolutePath: string): Promise<string | null>;
  checks: {
    typecheck(cwd: string): Promise<{ ok: boolean; detail: string }>;
    tests(cwd: string): Promise<{ ok: boolean; detail: string }>;
  };
  tempDir(): string;
  removeDir(directory: string): void;
}

export interface DeploySnapshotPreview {
  design: SnapshotDesign;
  branch: string;
  workspacePath: string;
  baseSha: string;
  snapshotSha: string | null;
  treeSha: string | null;
  snapshotTag: string | null;
  testedTag: string | null;
  committedAt: string | null;
  subject: string | null;
  changeCount: number;
  excludedCount: number;
  blockedCount: number;
  includedFiles: string[];
  excludedFiles: string[];
  blockedFiles: string[];
  saved: boolean;
  tested: boolean;
  available: boolean;
  reason?: string;
}

export interface EnsureSnapshotInput {
  repoRoot: string;
  design: SnapshotDesign;
  /** Optional pre-approved preview SHA. If it differs, the request is refused. */
  expectedSha?: string | null;
  /** Optional explicit workspace path (used by tests). */
  workspacePath?: string;
  /** Run typecheck + tests before publishing the snapshot. Defaults to true. */
  runChecks?: boolean;
  dependencies?: Partial<DeploySnapshotDependencies>;
}

export interface EnsureSnapshotResult {
  ok: boolean;
  preview: DeploySnapshotPreview | null;
  pushed: boolean;
  detail: string;
}

export interface SnapshotDeployGate {
  ok: boolean;
  reason?: string;
  snapshotSaved: boolean;
  tested: boolean;
  snapshotTag: string;
  testedTag: string;
}

function normalizeOutput(value: string): string {
  return value.replace(/\r?\n$/, "");
}

function npxBin(): string {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

function npmBin(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

const DEFAULT_DEPENDENCIES: DeploySnapshotDependencies = {
  run: async (args, cwd, environment) => {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: GIT_MAX_BUFFER,
      env: environment ? { ...process.env, ...environment } : process.env,
    });
    return normalizeOutput(stdout);
  },
  push: async (args, cwd) => {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: GIT_MAX_BUFFER,
    });
    return normalizeOutput(stdout);
  },
  lsRemote: async (args, cwd) => {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      timeout: GIT_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: GIT_MAX_BUFFER,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
    return normalizeOutput(stdout);
  },
  readTextFile: async (absolutePath) => {
    try {
      const content = await readFile(absolutePath);
      if (content.length > MAX_SCANNED_FILE_BYTES) return null;
      if (content.includes(0)) return null;
      return content.toString("utf8");
    } catch {
      return null;
    }
  },
  checks: {
    typecheck: (cwd) =>
      runCheckCommand(npxBin(), ["tsc", "--noEmit"], cwd, 10 * 60_000),
    tests: (cwd) =>
      runCheckCommand(npmBin(), ["test"], cwd, 10 * 60_000),
  },
  tempDir: () => mkdtempSync(path.join(tmpdir(), "rwqan-snapshot-")),
  removeDir: (directory) => rmSync(directory, { recursive: true, force: true }),
};

function withDependencies(
  partial?: Partial<DeploySnapshotDependencies>,
): DeploySnapshotDependencies {
  return { ...DEFAULT_DEPENDENCIES, ...(partial ?? {}) };
}

function unquoteStatusPath(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function renamePairsFromStatus(output: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const rawLine of (output ?? "").split(/\r?\n/)) {
    if (!rawLine.includes(" -> ")) continue;
    const filePart = rawLine.slice(3);
    const [oldPart, newPart] = filePart.split(" -> ");
    if (!oldPart || !newPart) continue;
    pairs.set(unquoteStatusPath(newPart), unquoteStatusPath(oldPart));
  }
  return pairs;
}

function emptyPreview(
  design: SnapshotDesign,
  branch: string,
  workspacePath: string,
  reason: string,
): DeploySnapshotPreview {
  return {
    design,
    branch,
    workspacePath,
    baseSha: "",
    snapshotSha: null,
    treeSha: null,
    snapshotTag: null,
    testedTag: null,
    committedAt: null,
    subject: null,
    changeCount: 0,
    excludedCount: 0,
    blockedCount: 0,
    includedFiles: [],
    excludedFiles: [],
    blockedFiles: [],
    saved: false,
    tested: false,
    available: false,
    reason,
  };
}

/**
 * Reads the branch a worktree is actually checked out on. Used as a fail-closed
 * guard so a snapshot can never be built from a different design's worktree.
 */
async function readWorktreeBranch(
  workspacePath: string,
  deps: DeploySnapshotDependencies,
): Promise<string> {
  return (
    await deps.run(["rev-parse", "--abbrev-ref", "HEAD"], workspacePath)
  ).trim();
}

/**
 * Refuses unless `workspacePath` is checked out on the design's own branch.
 * OLD → test/old-design, NEW → test/unified-gateway-ui-only.
 */
async function assertDesignWorkspaceBranch(
  workspacePath: string,
  design: SnapshotDesign,
  deps: DeploySnapshotDependencies,
): Promise<string> {
  const expected = testDesignBranch(design);
  let actual = "";
  try {
    actual = await readWorktreeBranch(workspacePath, deps);
  } catch {
    actual = "";
  }
  if (actual !== expected) {
    throw new Error(
      `شجرة العمل "${workspacePath}" على الفرع "${actual || "غير معروف"}" ` +
        `وليست على "${expected}" المطلوب للتصميم ${design} — رُفض Snapshot.`,
    );
  }
  return expected;
}

/** Resolve the worktree that belongs to a design, never mixing OLD and NEW. */
export async function resolveDesignWorkspace(
  repoRoot: string,
  design: SnapshotDesign,
  dependencies?: Partial<DeploySnapshotDependencies>,
): Promise<{ path: string; branch: string }> {
  const deps = withDependencies(dependencies);
  const branch = testDesignBranch(design);
  const output = await deps.run(
    ["worktree", "list", "--porcelain"],
    path.resolve(repoRoot),
  );
  const entries = parseWorktreeList(output);
  const expectedRef = `refs/heads/${branch}`;
  const matches = entries.filter((entry) => entry.branch === expectedRef);
  if (matches.length === 0) {
    throw new Error(
      `تعذّر العثور على Worktree مستقل على الفرع ${branch} للتصميم ${design}. ` +
        "لن يُستخدم worktree تصميم آخر بدلًا منه.",
    );
  }
  // Prefer the worktree the server is running from when it already matches, so
  // the panel never silently snapshots a sibling checkout on the same branch.
  const current = path.resolve(repoRoot);
  const chosen =
    matches.find((entry) => path.resolve(entry.path) === current) ?? matches[0];
  const resolved = path.resolve(chosen.path);
  await assertDesignWorkspaceBranch(resolved, design, deps);
  return { path: resolved, branch };
}

async function readRemoteTag(
  tag: string,
  cwd: string,
  deps: DeploySnapshotDependencies,
): Promise<{ ok: boolean; sha: string | null }> {
  try {
    const raw = await deps.lsRemote(
      ["ls-remote", "--tags", "origin", `refs/tags/${tag}*`],
      cwd,
    );
    const lines = raw
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean);
    // An annotated tag is advertised twice: the tag object and its peeled
    // commit (`refs/tags/<tag>^{}`). The peeled commit is the deployable SHA.
    const chosen =
      lines.find((entry) => entry.endsWith(`refs/tags/${tag}^{}`)) ??
      lines.find((entry) => entry.endsWith(`refs/tags/${tag}`));
    if (!chosen) return { ok: true, sha: null };
    const sha = chosen.split(/\s+/)[0]?.toLowerCase() ?? "";
    return /^[0-9a-f]{40}$/.test(sha)
      ? { ok: true, sha }
      : { ok: false, sha: null };
  } catch {
    return { ok: false, sha: null };
  }
}

function snapshotCommitMessage(input: {
  design: SnapshotDesign;
  baseSha: string;
  treeSha: string;
  fileCount: number;
}): string {
  return [
    `snapshot(${input.design}): LOCAL deployable application`,
    "",
    `RWQAN-Design: ${input.design}`,
    "RWQAN-Snapshot: 1",
    `RWQAN-Base: ${input.baseSha}`,
    `RWQAN-Files: ${input.fileCount}`,
    `RWQAN-Tree: ${input.treeSha}`,
  ].join("\n");
}

/**
 * Build a deterministic snapshot commit object without touching the worktree or
 * the real index. The same base tree + same files always produce the same SHA,
 * so repeated clicks do not create empty commits or drift to a new SHA.
 */
async function createSnapshotCommit(input: {
  workspacePath: string;
  design: SnapshotDesign;
  baseSha: string;
  files: string[];
  deps: DeploySnapshotDependencies;
}): Promise<{ sha: string; treeSha: string; message: string | null }> {
  const { deps, workspacePath, baseSha, files, design } = input;
  const baseTree = await deps.run(
    ["rev-parse", `${baseSha}^{tree}`],
    workspacePath,
  );
  if (files.length === 0) {
    return { sha: baseSha, treeSha: baseTree, message: null };
  }

  const temp = deps.tempDir();
  try {
    const indexPath = path.join(temp, "index").replace(/\\/g, "/");
    const indexEnv = { GIT_INDEX_FILE: indexPath };
    await deps.run(["read-tree", baseSha], workspacePath, indexEnv);
    await deps.run(["add", "-A", "--", ...files], workspacePath, indexEnv);
    const treeSha = await deps.run(["write-tree"], workspacePath, indexEnv);
    if (treeSha === baseTree) {
      return { sha: baseSha, treeSha, message: null };
    }
    const date = await deps
      .run(["show", "-s", "--format=%cI", baseSha], workspacePath)
      .catch(() => "2000-01-01T00:00:00Z");
    const message = snapshotCommitMessage({
      design,
      baseSha,
      treeSha,
      fileCount: files.length,
    });
    const sha = await deps.run(
      ["commit-tree", treeSha, "-p", baseSha, "-m", message],
      workspacePath,
      {
        GIT_AUTHOR_NAME: "RWQAN Snapshot",
        GIT_AUTHOR_EMAIL: "snapshot@rwqan.local",
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_NAME: "RWQAN Snapshot",
        GIT_COMMITTER_EMAIL: "snapshot@rwqan.local",
        GIT_COMMITTER_DATE: date,
      },
    );
    if (!/^[0-9a-f]{40}$/i.test(sha)) {
      throw new Error("تعذّر إنشاء SHA صالح للـSnapshot.");
    }
    return { sha: sha.toLowerCase(), treeSha, message };
  } finally {
    deps.removeDir(temp);
  }
}

/**
 * Build a snapshot preview (read-only from the worktree's perspective). The
 * snapshot commit object is deterministic but is NOT published here.
 */
export async function buildSnapshotPreview(input: {
  repoRoot: string;
  design: SnapshotDesign;
  workspacePath?: string;
  dependencies?: Partial<DeploySnapshotDependencies>;
}): Promise<DeploySnapshotPreview> {
  const deps = withDependencies(input.dependencies);
  const branch = testDesignBranch(input.design);
  let workspacePath = input.workspacePath
    ? path.resolve(input.workspacePath)
    : "";
  try {
    if (!workspacePath) {
      workspacePath = (
        await resolveDesignWorkspace(input.repoRoot, input.design, deps)
      ).path;
    } else {
      // An explicitly supplied worktree is validated too: a snapshot must never
      // be built from a checkout on another branch/design.
      await assertDesignWorkspaceBranch(workspacePath, input.design, deps);
    }
  } catch (error) {
    return emptyPreview(
      input.design,
      branch,
      workspacePath,
      error instanceof Error ? error.message : "تعذّر تحديد مساحة التصميم.",
    );
  }

  try {
    const baseSha = (
      await deps.run(["rev-parse", "HEAD"], workspacePath)
    ).toLowerCase();
    const statusOutput = await deps.run(
      ["status", "--porcelain", "--untracked-files=all"],
      workspacePath,
    );
    const parsed = parseStatusChanges(statusOutput);
    const renamePairs = renamePairsFromStatus(statusOutput);
    const included: Array<{ path: string; oldPath?: string }> = [];
    const excludedFiles: string[] = [];
    const blockedFiles: string[] = [];

    for (const change of parsed) {
      // GitHub rejects a tag that adds/updates a workflow file when pushed with
      // the Actions GITHUB_TOKEN ("workflows" permission is not grantable to it).
      // Workflow files are CI metadata, not app runtime, so keep them on the
      // branch and out of the deployable snapshot.
      if (
        change.path.replace(/\\/g, "/").startsWith(".github/workflows/")
      ) {
        excludedFiles.push(change.path);
        continue;
      }
      let blocked = isSecretFileName(change.path);
      let category = classifyPath(change.path, blocked);
      if (!blocked && change.kind !== "deleted" && category !== "artifacts") {
        const content = await deps.readTextFile(
          path.resolve(workspacePath, change.path),
        );
        if (content && secretContentDetectedIn(content, change.path)) {
          blocked = true;
          category = "sensitive";
        }
      }
      if (blocked) {
        blockedFiles.push(change.path);
        continue;
      }
      if (category === "artifacts") {
        excludedFiles.push(change.path);
        continue;
      }
      included.push({ path: change.path, oldPath: renamePairs.get(change.path) });
    }

    if (blockedFiles.length > 0) {
      return {
        ...emptyPreview(
          input.design,
          branch,
          workspacePath,
          `توجد ملفات حساسة (${blockedFiles.slice(0, 3).join(", ")}) — لن تُدخل في Snapshot ولن يُنشر شيء.`,
        ),
        baseSha,
        changeCount: included.length,
        excludedCount: excludedFiles.length,
        blockedCount: blockedFiles.length,
        includedFiles: included.map((entry) => entry.path),
        excludedFiles,
        blockedFiles,
      };
    }

    const paths = Array.from(
      new Set(
        included.flatMap((entry) =>
          entry.oldPath ? [entry.oldPath, entry.path] : [entry.path],
        ),
      ),
    );
    const commit = await createSnapshotCommit({
      workspacePath,
      design: input.design,
      baseSha,
      files: paths,
      deps,
    });
    const snapshotSha = commit.sha;
    const snapshotTag = snapshotTagFor(input.design, snapshotSha);
    const testedTag = testedTagFor(input.design, snapshotSha);
    const [savedState, testedState] = await Promise.all([
      readRemoteTag(snapshotTag, workspacePath, deps),
      readRemoteTag(testedTag, workspacePath, deps),
    ]);
    const committedAt = await deps
      .run(["show", "-s", "--format=%cI", snapshotSha], workspacePath)
      .catch(() => "");
    const subject = await deps
      .run(["show", "-s", "--format=%s", snapshotSha], workspacePath)
      .catch(() => "");
    const saved = savedState.ok && savedState.sha === snapshotSha;
    const tested = testedState.ok && testedState.sha === snapshotSha;

    return {
      design: input.design,
      branch,
      workspacePath,
      baseSha,
      snapshotSha,
      treeSha: commit.treeSha,
      snapshotTag,
      testedTag,
      committedAt: committedAt || null,
      subject: subject || null,
      changeCount: included.length,
      excludedCount: excludedFiles.length,
      blockedCount: 0,
      includedFiles: included.map((entry) => entry.path),
      excludedFiles,
      blockedFiles: [],
      saved,
      tested,
      available: true,
    };
  } catch (error) {
    return emptyPreview(
      input.design,
      branch,
      workspacePath,
      error instanceof Error ? error.message : "تعذّر بناء Snapshot.",
    );
  }
}

/**
 * Build the deterministic snapshot and publish its design-scoped tag only after
 * local checks pass. Any failure aborts before TEST/LIVE dispatch; there is no
 * fallback to an older SHA.
 */
export async function ensureSnapshot(
  input: EnsureSnapshotInput,
): Promise<EnsureSnapshotResult> {
  const deps = withDependencies(input.dependencies);
  const preview = await buildSnapshotPreview({
    repoRoot: input.repoRoot,
    design: input.design,
    workspacePath: input.workspacePath,
    dependencies: deps,
  });
  if (!preview.available || !preview.snapshotSha) {
    return {
      ok: false,
      preview,
      pushed: false,
      detail: preview.reason ?? "تعذّر بناء Snapshot صالح.",
    };
  }
  if (
    input.expectedSha &&
    preview.snapshotSha.toLowerCase() !== input.expectedSha.toLowerCase()
  ) {
    return {
      ok: false,
      preview,
      pushed: false,
      detail:
        "تغيّرت الملفات المحلية بعد معاينة Snapshot. حدّث المعاينة ثم أعد المحاولة — " +
        "لن يُنشر SHA قديم أو مختلف.",
    };
  }

  if (input.runChecks !== false) {
    const typecheck = await deps.checks.typecheck(preview.workspacePath);
    if (!typecheck.ok) {
      return {
        ok: false,
        preview,
        pushed: false,
        detail: `فشل Typecheck قبل حفظ Snapshot: ${typecheck.detail}`,
      };
    }
    const tests = await deps.checks.tests(preview.workspacePath);
    if (!tests.ok) {
      return {
        ok: false,
        preview,
        pushed: false,
        detail: `فشلت الاختبارات قبل حفظ Snapshot: ${tests.detail}`,
      };
    }
  }

  const snapshotSha = preview.snapshotSha;
  const snapshotTag = snapshotTagFor(input.design, snapshotSha);
  const remote = await readRemoteTag(snapshotTag, preview.workspacePath, deps);
  if (!remote.ok) {
    return {
      ok: false,
      preview,
      pushed: false,
      detail: "تعذّر التحقق من حالة Snapshot على GitHub — أُوقف النشر بدلًا من افتراضها.",
    };
  }
  if (remote.sha && remote.sha !== snapshotSha) {
    return {
      ok: false,
      preview,
      pushed: false,
      detail: `وسم Snapshot موجود على GitHub لـSHA مختلف (${remote.sha.slice(0, 7)} ≠ ${snapshotSha.slice(0, 7)}) — أُوقف النشر.`,
    };
  }

  let pushed = false;
  if (!remote.sha) {
    const localTag = await deps
      .run(["rev-parse", "--verify", `refs/tags/${snapshotTag}`], preview.workspacePath)
      .catch(() => "");
    if (localTag && localTag.toLowerCase() !== snapshotSha) {
      return {
        ok: false,
        preview,
        pushed: false,
        detail: `وسم Snapshot المحلي يشير إلى SHA مختلف (${localTag.slice(0, 7)}) — أُوقف النشر.`,
      };
    }
    if (!localTag) {
      await deps.run(["tag", snapshotTag, snapshotSha], preview.workspacePath);
    }
    try {
      await deps.push(
        ["push", "origin", `refs/tags/${snapshotTag}:refs/tags/${snapshotTag}`],
        preview.workspacePath,
      );
    } catch (error) {
      return {
        ok: false,
        preview,
        pushed: false,
        detail:
          "فشل رفع Snapshot إلى GitHub — أُوقف النشر بدلًا من استخدام نسخة قديمة. " +
          (error instanceof Error ? `(${error.message})` : ""),
      };
    }
    pushed = true;
    const after = await readRemoteTag(snapshotTag, preview.workspacePath, deps);
    if (!after.ok || after.sha !== snapshotSha) {
      return {
        ok: false,
        preview,
        pushed,
        detail: "لم يُثبت أن Snapshot المرفوع يطابق الـSHA المحلي — أُوقف النشر.",
      };
    }
  }

  return {
    ok: true,
    preview: { ...preview, snapshotTag, snapshotSha, saved: true },
    pushed,
    detail: pushed
      ? `تم حفظ Snapshot ${snapshotSha.slice(0, 7)} ورفعه إلى GitHub.`
      : `Snapshot ${snapshotSha.slice(0, 7)} محفوظ مسبقًا على GitHub.`,
  };
}

/** Read-only gate used before every snapshot dispatch. */
export async function verifySnapshotForDeploy(input: {
  repoRoot: string;
  design: SnapshotDesign;
  sha: string;
  requireTested: boolean;
  dependencies?: Partial<DeploySnapshotDependencies>;
}): Promise<SnapshotDeployGate> {
  const deps = withDependencies(input.dependencies);
  const sha = input.sha.toLowerCase();
  const snapshotTag = snapshotTagFor(input.design, sha);
  const testedTag = testedTagFor(input.design, sha);
  const [snapshot, tested] = await Promise.all([
    readRemoteTag(snapshotTag, path.resolve(input.repoRoot), deps),
    readRemoteTag(testedTag, path.resolve(input.repoRoot), deps),
  ]);
  const snapshotSaved = snapshot.ok && snapshot.sha === sha;
  const testedOk = tested.ok && tested.sha === sha;
  if (!snapshot.ok) {
    return {
      ok: false,
      reason: "تعذّر التحقق من وسم Snapshot على GitHub — أُوقف النشر.",
      snapshotSaved,
      tested: testedOk,
      snapshotTag,
      testedTag,
    };
  }
  if (!snapshotSaved) {
    return {
      ok: false,
      reason: `Snapshot ${sha.slice(0, 7)} غير محفوظ على GitHub — احفظه عبر TEST أولًا.`,
      snapshotSaved,
      tested: testedOk,
      snapshotTag,
      testedTag,
    };
  }
  if (input.requireTested && !testedOk) {
    return {
      ok: false,
      reason: `لم يثبت نجاح اختبار Snapshot ${sha.slice(0, 7)} على TEST — اختبر نفس الـSHA أولًا.`,
      snapshotSaved,
      tested: testedOk,
      snapshotTag,
      testedTag,
    };
  }
  return {
    ok: true,
    snapshotSaved,
    tested: testedOk,
    snapshotTag,
    testedTag,
  };
}

/** Read-only UI projection for one design. */
export async function readDeploySnapshotSource(input: {
  repoRoot: string;
  design: SnapshotDesign;
  dependencies?: Partial<DeploySnapshotDependencies>;
}): Promise<{
  source: SnapshotDesign;
  branch: string;
  sha: string | null;
  shortSha: string | null;
  branchTipSha: string | null;
  committedAt: string | null;
  subject: string | null;
  design: "old" | "new" | "unknown";
  markers: Record<string, boolean | null>;
  available: boolean;
  reason?: string;
  snapshotSha: string | null;
  snapshotTag: string | null;
  testedTag: string | null;
  snapshotSaved: boolean;
  tested: boolean;
  snapshotBaseSha: string | null;
  changeCount: number;
  excludedCount: number;
  blockedCount: number;
  approvedSha?: string;
  matchesApproved?: boolean;
}> {
  const preview = await buildSnapshotPreview(input);
  return {
    source: input.design,
    branch: preview.branch,
    sha: preview.snapshotSha,
    shortSha: preview.snapshotSha?.slice(0, 7) ?? null,
    branchTipSha: preview.baseSha || null,
    committedAt: preview.committedAt,
    subject: preview.subject,
    design: input.design === "OLD" ? "old" : "new",
    markers: {},
    available: preview.available,
    ...(preview.reason ? { reason: preview.reason } : {}),
    snapshotSha: preview.snapshotSha,
    snapshotTag: preview.snapshotTag,
    testedTag: preview.testedTag,
    snapshotSaved: preview.saved,
    tested: preview.tested,
    snapshotBaseSha: preview.baseSha || null,
    changeCount: preview.changeCount,
    excludedCount: preview.excludedCount,
    blockedCount: preview.blockedCount,
    ...(preview.snapshotSha
      ? { approvedSha: preview.snapshotSha, matchesApproved: true }
      : {}),
  };
}
