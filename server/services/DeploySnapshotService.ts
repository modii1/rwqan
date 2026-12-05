import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import {
  SNAPSHOT_TAG_PREFIX,
  snapshotTagFor,
  testedTagFor,
  testPublishBranch,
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
  /** A unique temporary INDEX FILE (never a directory/worktree). */
  tempIndexPath(): string;
  removeFile(filePath: string): void;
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
  /** All published snapshot tags for this design (immutable history). */
  savedSnapshotTags: string[];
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
      // Serial execution avoids the intermittent test-server port collision
      // seen when the package test files run concurrently.
      runCheckCommand(
        npmBin(),
        ["test", "--", "--test-concurrency=1"],
        cwd,
        10 * 60_000,
      ),
  },
  tempIndexPath: () =>
    path.join(
      tmpdir(),
      `rwqan-snapshot-index-${process.pid}-${randomUUID()}`,
    ),
  removeFile: (filePath) => rmSync(filePath, { force: true }),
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
    savedSnapshotTags: [],
    available: false,
    reason,
  };
}

/** Resolve the worktree that belongs to a design, never mixing OLD and NEW. */
export async function resolveDesignWorkspace(
  repoRoot: string,
  design: SnapshotDesign,
  dependencies?: Partial<DeploySnapshotDependencies>,
): Promise<{ path: string; branch: string }> {
  const deps = withDependencies(dependencies);
  const branch = testPublishBranch(design);
  const output = await deps.run(
    ["worktree", "list", "--porcelain"],
    path.resolve(repoRoot),
  );
  const entries = parseWorktreeList(output);
  const match = entries.find(
    (entry) => entry.branch === `refs/heads/${branch}`,
  );
  if (!match) {
    throw new Error(
      `تعذّر العثور على Worktree مستقل على الفرع ${branch} للتصميم ${design}. ` +
        "لن يُستخدم worktree تصميم آخر بدلًا منه.",
    );
  }
  return { path: path.resolve(match.path), branch };
}

async function readRemoteTag(
  tag: string,
  cwd: string,
  deps: DeploySnapshotDependencies,
): Promise<{ ok: boolean; sha: string | null }> {
  try {
    const raw = await deps.lsRemote(
      ["ls-remote", "--tags", "origin", `refs/tags/${tag}`],
      cwd,
    );
    const line = raw
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .find((entry) => entry.endsWith(`refs/tags/${tag}`));
    if (!line) return { ok: true, sha: null };
    const sha = line.split(/\s+/)[0]?.toLowerCase() ?? "";
    return /^[0-9a-f]{40}$/.test(sha)
      ? { ok: true, sha }
      : { ok: false, sha: null };
  } catch {
    return { ok: false, sha: null };
  }
}

/**
 * READ-ONLY list of every snapshot tag for one design. Used only for UI
 * clarity: a saved tag is NEVER treated as the current snapshot unless its SHA
 * exactly matches the preview built from the current worktree.
 */
async function readRemoteSnapshotTags(
  design: SnapshotDesign,
  cwd: string,
  deps: DeploySnapshotDependencies,
): Promise<string[]> {
  try {
    const prefix = `${SNAPSHOT_TAG_PREFIX}/${design}/`;
    const raw = await deps.lsRemote(
      ["ls-remote", "--tags", "origin", `refs/tags/${prefix}*`],
      cwd,
    );
    const tags = raw
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => entry.split(/\s+/)[1] ?? "")
      .map((ref) => ref.replace(/^refs\/tags\//, ""))
      .filter((tag) => tag.startsWith(prefix))
      .filter((tag) => /^rwqan-snapshot\/(OLD|NEW)\/[0-9a-f]{40}$/.test(tag));
    return Array.from(new Set(tags)).sort();
  } catch {
    return [];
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

  // A single temporary index FILE — no directory, no worktree, no project copy.
  const indexPath = deps.tempIndexPath().replace(/\\/g, "/");
  try {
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
    deps.removeFile(indexPath);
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
  const branch = testPublishBranch(input.design);
  let workspacePath = input.workspacePath
    ? path.resolve(input.workspacePath)
    : "";
  try {
    if (!workspacePath) {
      workspacePath = (
        await resolveDesignWorkspace(input.repoRoot, input.design, deps)
      ).path;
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
    const [savedState, testedState, savedSnapshotTags] = await Promise.all([
      readRemoteTag(snapshotTag, workspacePath, deps),
      readRemoteTag(testedTag, workspacePath, deps),
      readRemoteSnapshotTags(input.design, workspacePath, deps),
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
      savedSnapshotTags,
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
  /** Protocol marker: old servers that only return the pinned `sha` lack it. */
  snapshotProtocol: 2;
  savedSnapshotTags: string[];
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
    snapshotProtocol: 2,
    savedSnapshotTags: preview.savedSnapshotTags,
    snapshotBaseSha: preview.baseSha || null,
    changeCount: preview.changeCount,
    excludedCount: preview.excludedCount,
    blockedCount: preview.blockedCount,
    ...(preview.snapshotSha
      ? { approvedSha: preview.snapshotSha, matchesApproved: true }
      : {}),
  };
}
