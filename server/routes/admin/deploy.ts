import path from "node:path";
import { Router, type Response } from "express";
import { requireAdmin, requireSameOrigin } from "../middleware";
import {
  DEPLOY_STORE_UNAVAILABLE_BODY,
  DEPLOY_SYSTEM_DISABLED_BODY,
  deploySystemEnabled,
} from "../../config/deployEnvironment";
import {
  buildDeployState,
  DEPLOY_SYSTEM_PROTOTYPE_VERSION,
  DeployStoreUnavailableError,
  evaluateRestore,
  getDeploySystemStore,
  type DeploySystemStoreContract,
} from "../../services/DeploySystemStore";
import { resolveStableRelease } from "../../services/StableReleaseService";
import {
  collectDeployChecks,
  type DeployCheckReport,
} from "../../services/DeployChecksService";
import {
  buildChecksMeta,
  runReleaseChecks,
} from "../../services/DeployChecksRunner";
import { readDeployGitInfo } from "../../services/DeployGitInfoService";
import {
  runBranchSwitch,
  runBranchSwitchPreview,
  runBranchUpload,
  runBranchUploadPreview,
} from "../../services/DeployGitPushService";
import {
  resolveDeployWorkspace,
} from "../../services/DeployWorkspace";
import {
  runLiveSync,
  runLiveSyncPreflight,
  runOldDesignTestSync,
  runTestAutoSync,
} from "../../services/DeployAutoSyncService";
import {
  githubLsRemoteEnabled,
  readDeployGitHubInfo,
} from "../../services/DeployGitHubService";
import {
  createDeployExecutor,
  isFullPublishSha,
  TEST_PUBLISH_APPROVED_OLD_SHA,
  type DeployExecutor,
  type DeployPublishOutcome,
} from "../../services/DeployExecutor";
import { productionDeployEnabled } from "../../config/deployTarget";
import {
  buildRestorePreview as defaultBuildRestorePreview,
} from "../../services/DeployRestoreService";
import {
  DEPLOY_PUBLISH_NOTICE,
  DEPLOY_RESTORE_REAL_NOTICE,
  isFullGitSha,
  type DeployBranchPushResult,
  type DeployChecks,
  type DeployCheckRun,
  type DeployEnvironment,
  type DeployGitHubInfo,
  type DeployGitInfo,
  type DeployPostDeployVerification,
  type DeployRelease,
  type DeployRestorePreview,
  type DeployToolsInfo,
  type DeployUploadStageResult,
  type DeployWorktreeState,
} from "../../../shared/deploySystem";
import { readDeployToolsInfo } from "../../services/DeployToolsService";
import {
  dispatchLiveDesignDeployWorkflow,
  dispatchSnapshotDeployWorkflow,
  dispatchTestDeployWorkflow,
  readDeployWorkflowRunStatus,
} from "../../services/DeployGhWorkflowService";
import {
  ensureSnapshot,
  readDeploySnapshotSource,
  verifySnapshotForDeploy,
} from "../../services/DeploySnapshotService";
import { testDesignBranch } from "../../config/testPublishSources";
import {
  resolveDeployGithubToken,
  DEPLOY_GITHUB_TOKEN_ENV_KEY,
} from "../../services/GitHubAuthService";
import {
  getDeployAuthStatus,
  startDeployAuthFlow,
  getAndDeletePendingPublish,
  type DeployAuthStartResult,
} from "../../services/deployAuth";

/**
 * RWQAN DEPLOY — admin release registry (Phase C).
 *
 * Guarded by the central `/api/admin` boundary plus this router's own
 * requireSameOrigin/requireAdmin/DEV gate (fail closed outside development).
 *
 * Every value that matters for trust (status, actor, Git provenance) is derived
 * server-side and can never be supplied by the client:
 *   - Git commit/branch/tag/remote come from a read-only local Git probe;
 *   - the release status comes from the server-side checks;
 *   - `savedToGit`/`deployed` are always false — no commit, push, or deploy;
 *   - the actor is the authenticated admin session.
 *
 * A storage failure is surfaced as 503 and never reported as success.
 */

const VERSION_MAX_LENGTH = 40;
const CHANGE_SUMMARY_MAX_LENGTH = 500;
const RELEASE_ID_MAX_LENGTH = 120;

export interface DeployRouterOptions {
  enabled?: () => boolean;
  /** Test seam: override the server-side checks collection. */
  collectChecks?: () => Promise<DeployCheckReport>;
  /** Test seam: override the explicit release-checks run. */
  runChecks?: () => Promise<DeployCheckRun>;
  /**
   * Deploy/restore executor. Defaults to a fail-closed executor (nothing is
   * built, committed, pushed, or deployed) unless a real deploy is explicitly
   * enabled. A real executor resolves its target from the active environment,
   * requires explicit approval, and never auto-deploys on a plain push.
   */
  executor?: DeployExecutor;
  /** Test seam: decide whether production deploys are enabled (defaults to env). */
  productionDeployEnabled?: () => boolean;
  /** Test seam: override the read-only restore preview (Phase D). */
  restorePreview?: (
    release: DeployRelease,
    context: DeployRestoreContext,
  ) => Promise<DeployRestorePreview>;
  /**
   * Test seam: resolve the verified official stable release for a repo cwd.
   * Defaults to the real, read-only Git verification (fail closed to null).
   */
  resolveStableRelease?: (cwd: string) => Promise<DeployRelease | null>;
  /**
   * Test seam: read-only deploy-tools availability (`firebase --version` probe,
   * cached). Defaults to the real probe; tests inject a stub so no test ever
   * needs the CLI on the machine.
   */
  readTools?: () => Promise<DeployToolsInfo>;
  /** Test seam: override the branch upload (commit + push) pipeline. */
  runUpload?: typeof runBranchUpload;
  /** Test seam: override the read-only upload preview. */
  runUploadPreview?: typeof runBranchUploadPreview;
  /** Test seam: override the read-only branch-switch assessment. */
  runBranchSwitchPreview?: typeof runBranchSwitchPreview;
  /** Test seam: override the branch switch action. */
  runBranchSwitch?: typeof runBranchSwitch;
  /** Test seam: override the per-environment isolated workspace resolver. */
  resolveWorkspace?: typeof resolveDeployWorkspace;
  /** Test seam: override the automatic TEST sync. */
  runTestSync?: typeof runTestAutoSync;
  /** Test seam: override the OLD-design sync into test/old-design. */
  runOldDesignSync?: typeof runOldDesignTestSync;
  /**
   * TEST-ONLY compatibility flag for the legacy branch commit/push path.
   * Production defaults to FALSE: the deploy bar must use immutable snapshot
   * tags and must never commit/push `test/old-design` or a branch again.
   */
  legacyBranchSync?: boolean;
  /** Test seam: override the TEST workflow dispatch (used by combined sync). */
  dispatchTest?: typeof dispatchTestDeployWorkflow;
  /** Test seam: override the design-aware LIVE workflow dispatch. */
  dispatchLiveDesign?: typeof dispatchLiveDesignDeployWorkflow;
  /** Test seam: override the LIVE sync preflight. */
  runLivePreflight?: typeof runLiveSyncPreflight;
  /** Test seam: override the LIVE sync action. */
  runLiveSync?: typeof runLiveSync;
}

/** DEV root + observed working-tree state + target environment for a restore. */
export interface DeployRestoreContext {
  devRoot: string;
  worktree: DeployWorktreeState | null;
  /** Active environment the restore targets (console env). */
  targetEnvironment: DeployEnvironment;
  /** TRUE only when a LIVE target restore has been explicitly approved. */
  liveRestoreApproved: boolean;
}

function isDeployEnvironment(value: unknown): value is DeployEnvironment {
  return value === "TEST" || value === "LIVE" || value === "LOCAL";
}

function boundedString(value: unknown, maximumLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maximumLength) return null;
  return trimmed;
}

function optionalBoundedString(value: unknown, maximumLength: number): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed.length > maximumLength ? trimmed.slice(0, maximumLength) : trimmed;
}

function handleStoreFailure(res: Response, error: unknown): boolean {
  if (error instanceof DeployStoreUnavailableError) {
    res.status(503).json(DEPLOY_STORE_UNAVAILABLE_BODY);
    return true;
  }
  return false;
}

/** Compact, secret-free summary of a checks run for the audit log. */
function describeChecks(checks: DeployChecks): string {
  return (Object.keys(checks) as (keyof DeployChecks)[])
    .map((key) => `${key}=${checks[key]}`)
    .join(", ");
}

export function createAdminDeployRouter(
  storeOverride?: DeploySystemStoreContract,
  options: DeployRouterOptions = {},
) {
  const enabled = options.enabled ?? (() => deploySystemEnabled());
  const collectChecks = options.collectChecks ?? (() => collectDeployChecks(process.cwd()));
  const runChecks = options.runChecks ?? (() => runReleaseChecks(process.cwd()));
  const runUpload = options.runUpload ?? runBranchUpload;
  const runUploadPreview = options.runUploadPreview ?? runBranchUploadPreview;
  const runSwitchPreview =
    options.runBranchSwitchPreview ?? runBranchSwitchPreview;
  const runSwitch = options.runBranchSwitch ?? runBranchSwitch;
  const resolveWorkspace = options.resolveWorkspace ?? resolveDeployWorkspace;
  const runTestSync = options.runTestSync ?? runTestAutoSync;
  const runOldDesignSync = options.runOldDesignSync ?? runOldDesignTestSync;
  const legacyBranchSync = options.legacyBranchSync === true;
  const dispatchTest = options.dispatchTest ?? dispatchTestDeployWorkflow;
  const dispatchLiveDesign =
    options.dispatchLiveDesign ?? dispatchLiveDesignDeployWorkflow;
  const runLivePreflight = options.runLivePreflight ?? runLiveSyncPreflight;
  const runLiveSyncAction = options.runLiveSync ?? runLiveSync;
  const executor = options.executor ?? createDeployExecutor();
  const productionEnabled = options.productionDeployEnabled ?? (() => productionDeployEnabled());
  const restorePreview =
    options.restorePreview ??
    ((release, context) =>
      defaultBuildRestorePreview({
        release,
        devRoot: context.devRoot,
        worktree: context.worktree,
        targetEnvironment: context.targetEnvironment,
        liveRestoreApproved: context.liveRestoreApproved,
      }));
  const resolveStable =
    options.resolveStableRelease ?? ((cwd: string) => resolveStableRelease({ cwd }));
  const readTools = options.readTools ?? (() => readDeployToolsInfo());
  const getStore = (): DeploySystemStoreContract =>
    storeOverride ?? getDeploySystemStore();
  /** Single-flight guard: a second real restore is refused while one runs. */
  let restoreInFlight = false;
  /**
   * Single-flight guard for publishes (mirrors the restore guard): a second
   * REAL publish is refused with 409 while one runs, so concurrent requests
   * cannot double-create rollouts or present misleading state. The flag is set
   * synchronously before any await and cleared in `finally` on every path.
   */
  let publishInFlight = false;
  /**
   * Single-flight guard for the DEDICATED branch upload (`git push origin`).
   * A second upload is refused with 409 while one runs, so the branch ref can
   * never be pushed concurrently.
   */
  let uploadInFlight = false;
  /** Single-flight guard for one-click TEST/LIVE synchronisation. */
  let syncInFlight = false;

  /**
   * Read-only Git/GitHub context. Local Git is read always; the GitHub remote
   * SHA is read from a pre-existing local ref (never a token, fetch, or push),
   * with an optional read-only `ls-remote` only when explicitly enabled.
   */
  const readGitContext = async (): Promise<{
    git: DeployGitInfo | null;
    github: DeployGitHubInfo | null;
    stableRelease: DeployRelease | null;
    tools: DeployToolsInfo | null;
  }> => {
    // Verified only when the commit exists AND is reachable locally (read-only).
    const stableRelease = await resolveStable(process.cwd()).catch(() => null);
    // The tools probe is cached and local-only; a failure is never an error,
    // just "could not be adjudged" (the gate renders غير متحقق).
    const tools = await readTools().catch(() => null);
    const git = await readDeployGitInfo(process.cwd()).catch(() => null);
    if (!git) return { git: null, github: null, stableRelease, tools };
    const github = await readDeployGitHubInfo({
      cwd: process.cwd(),
      localSha: git.commitSha,
      branch: git.branch,
      allowLsRemote: githubLsRemoteEnabled(),
    }).catch(() => null);
    return { git, github, stableRelease, tools };
  };

  // Read-only GitHub Actions status uses the same trusted credential as dispatch
  // when available. The public repository can be read anonymously, but the
  // shared anonymous limit (60/hour) is easily exhausted by polling; an
  // authenticated read (5,000/hour) keeps the status accurate.
  const resolveStatusGithubEnv = async (): Promise<
    Record<string, string | undefined>
  > => {
    if (process.env[DEPLOY_GITHUB_TOKEN_ENV_KEY]?.trim()) return process.env;
    const auth = await resolveDeployGithubToken(process.env, {
      allowGhCli: true,
    }).catch(() => null);
    if (!auth?.token) return process.env;
    return { ...process.env, [DEPLOY_GITHUB_TOKEN_ENV_KEY]: auth.token };
  };

  const GITHUB_DISPATCH_AUTH_REQUIRED_REASON =
    "تعذّر بدء عملية GitHub: لا يوجد DEPLOY_GITHUB_TOKEN ولا جلسة gh صالحة في بيئة التطوير.";
  const hasGithubDispatchToken = (
    environment: Record<string, string | undefined>,
  ): boolean => Boolean(environment[DEPLOY_GITHUB_TOKEN_ENV_KEY]?.trim());
  const githubDispatchEnvironment = async (): Promise<{
    environment: Record<string, string | undefined>;
    ready: boolean;
  }> => {
    const environment = await resolveStatusGithubEnv();
    return { environment, ready: hasGithubDispatchToken(environment) };
  };

  const router = Router();

  router.use("/api/admin/deploy", requireSameOrigin, requireAdmin);
  router.use("/api/admin/deploy", (_req, res, next) => {
    if (!enabled()) {
      res.status(404).json(DEPLOY_SYSTEM_DISABLED_BODY);
      return;
    }
    next();
  });

  router.get("/api/admin/deploy/state", async (_req, res) => {
    res.set("Cache-Control", "no-store, private");
    try {
      const context = await readGitContext();
      const state = await buildDeployState(getStore(), context);
      res.json({
        prototypeVersion: DEPLOY_SYSTEM_PROTOTYPE_VERSION,
        publishNotice: DEPLOY_PUBLISH_NOTICE,
        state,
      });
    } catch (error) {
      if (!handleStoreFailure(res, error)) {
        res.status(500).json({ code: "DEPLOY_STATE_FAILED", error: "تعذّر تحميل حالة النشر." });
      }
    }
  });

  // Read-only LOCAL snapshot preview for OLD and NEW. The design worktree is
  // resolved explicitly (main for OLD, test/unified-gateway-ui-only for NEW),
  // so the two designs can never inspect or publish each other's files. No ref
  // is moved and no deploy is dispatched here.
  router.get("/api/admin/deploy/test-sources", async (_req, res) => {
    res.set("Cache-Control", "no-store, private");
    try {
      const repoRoot = process.cwd();
      const [oldSnapshot, newSnapshot] = await Promise.all([
        readDeploySnapshotSource({ repoRoot, design: "OLD" }),
        readDeploySnapshotSource({ repoRoot, design: "NEW" }),
      ]);
      res.json({
        approvedOldSha: oldSnapshot.snapshotSha ?? "",
        sources: {
          OLD: oldSnapshot,
          NEW: newSnapshot,
        },
      });
    } catch {
      res.status(503).json({
        code: "TEST_SOURCES_UNAVAILABLE",
        error: "تعذّر بناء معاينة Snapshot المحلية (قراءة فقط).",
      });
    }
  });

  // Explicit release-checks run (outside the publish request). Executes the
  // DEV-safe local checks (real `tsc --noEmit` + secret scan) and stores the
  // result with run times. Slow checks (tests/build) stay NOT_RUN with a reason.
  router.post("/api/admin/deploy/checks", async (_req, res) => {
    res.set("Cache-Control", "no-store, private");
    const store = getStore();
    try {
      if (!(await store.isPersistent())) {
        res.status(503).json(DEPLOY_STORE_UNAVAILABLE_BODY);
        return;
      }
      const checkRun = await runChecks();
      await store.recordCheckRun(checkRun);
      const environment = await store.getEnvironment();
      const context = await readGitContext();
      await store.recordAudit({
        action: "checks_run",
        environment,
        result: "ok",
        reason: describeChecks(checkRun.checks),
      });
      res.json({
        checkRun,
        publishNotice: DEPLOY_PUBLISH_NOTICE,
        state: await buildDeployState(store, context),
      });
    } catch (error) {
      if (!handleStoreFailure(res, error)) {
        res.status(500).json({ code: "DEPLOY_CHECKS_FAILED", error: "تعذّر تشغيل فحوص الإصدار." });
      }
    }
  });

  // Read-only REAL deployment status from GitHub Actions for one environment's
  // own workflow (TEST → deploy-test.yml on its branch, LIVE → deploy-live.yml
  // on main). NO dispatch happens here; the answer only mirrors what GitHub
  // already runs. Unknown state when no token is present (fail quiet).
  router.get("/api/admin/deploy/status", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const requested =
      typeof req.query.environment === "string" ? req.query.environment : null;
    if (!isDeployEnvironment(requested) || requested === "LOCAL") {
      res.status(400).json({
        code: "INVALID_ENVIRONMENT",
        error: "قيمة البيئة غير صالحة (TEST أو LIVE).",
      });
      return;
    }
    const status = await readDeployWorkflowRunStatus(
      requested,
      await resolveStatusGithubEnv(),
    );
    res.json({
      environment: requested,
      status,
    });
  });

  router.post("/api/admin/deploy/environment", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const environment = (req.body ?? {}).environment;
    if (!isDeployEnvironment(environment)) {
      res.status(400).json({
        code: "INVALID_ENVIRONMENT",
        error: "قيمة البيئة غير صالحة (TEST أو LIVE).",
      });
      return;
    }
    const store = getStore();
    try {
      await store.setEnvironment(environment);
      await store.recordAudit({
        action: "environment_changed",
        environment,
        result: "ok",
      });
      res.json({
        publishNotice: DEPLOY_PUBLISH_NOTICE,
        state: await buildDeployState(store, await readGitContext()),
      });
    } catch (error) {
      if (!handleStoreFailure(res, error)) {
        res.status(500).json({ code: "DEPLOY_ENV_FAILED", error: "تعذّر تبديل البيئة." });
      }
    }
  });

  // One-click TEST flow (design-aware): detect the SELECTED design's changes,
  // run checks, commit, push to that design's dedicated TEST branch, then
  // dispatch the TEST publish ONCE.
  //  - OLD → test/old-design (main is NEVER pushed for TEST)
  //  - NEW → test/unified-gateway-ui-only
  // A failed sync never publishes. "No changes" never re-publishes (prevents
  // duplicates). A publish-only retry is available via `retryPublish` without
  // re-running the sync.
  router.post("/api/admin/deploy/sync/test", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.environment !== "TEST") {
      res.status(400).json({
        code: "DEPLOY_SYNC_ENVIRONMENT_REQUIRED",
        error: "مزامنة TEST تتطلب اختيار بيئة TEST.",
      });
      return;
    }
    const sourceRaw = typeof body.source === "string" ? body.source.trim() : "";
    // The design is MANDATORY: never silently fall back to NEW, otherwise a
    // stale/unaware client would examine a different tree than the one selected
    // in the bar (the exact cause of a misleading "no updates" message).
    if (sourceRaw !== "OLD" && sourceRaw !== "NEW") {
      res.status(400).json({
        code: "DEPLOY_SOURCE_REQUIRED",
        error:
          "حدد التصميم (OLD أو NEW) قبل مزامنة TEST — لن تُفحص شجرة أخرى بدلًا عنه.",
      });
      return;
    }
    const design: "OLD" | "NEW" = sourceRaw;
    const branch = testDesignBranch(design);
    const repoRoot = process.cwd();

    if (syncInFlight || uploadInFlight) {
      res.status(409).json({
        code: "DEPLOY_SYNC_IN_PROGRESS",
        error: "عملية مزامنة أو نشر قيد التنفيذ بالفعل — انتظر انتهاءها.",
      });
      return;
    }
    syncInFlight = true;
    try {
      // LEGACY sync path (kept for existing tests only). Production must use
      // `snapshot: true`; the legacy path commits/pushes branches and is the
      // exact mechanism that must never mutate test/old-design again.
      if (body.snapshot !== true) {
        if (!legacyBranchSync) {
          res.status(409).json({
            code: "DEPLOY_SNAPSHOT_REQUIRED",
            error:
              "مسار النشر القديم المعتمد على Commit/Push الفروع معطّل. أعد تحميل شريط النشر ثم أعد المحاولة — المطلوب Snapshot ثابت.",
          });
          return;
        }
        if (body.retryPublish === true) {
          const sha =
            typeof body.expectedSha === "string"
              ? body.expectedSha.trim().toLowerCase()
              : "";
          if (!/^[0-9a-f]{40}$/.test(sha)) {
            res.status(400).json({
              code: "DEPLOY_EXPECTED_SHA_REQUIRED",
              error: "إعادة محاولة النشر تتطلب SHA كاملًا (40 خانة).",
            });
            return;
          }
          const github = await githubDispatchEnvironment();
          if (!github.ready) {
            res.status(409).json({
              code: "DEPLOY_GITHUB_AUTH_REQUIRED",
              error: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
            });
            return;
          }
          const publish = await dispatchTest(
            {
              commit: sha,
              cwd: repoRoot,
              branch,
              source: design,
              expectedSha: sha,
            },
            github.environment,
          );
          res.json({ design, branch, retried: true, publish });
          return;
        }

        let workspace: Awaited<ReturnType<typeof resolveWorkspace>> | null = null;
        let result: DeployBranchPushResult;
        if (design === "NEW") {
          workspace = await resolveWorkspace({
            environment: "TEST",
            repoRoot,
            createLiveWorktree: false,
          });
          result = await runTestSync({ workspace });
        } else {
          const worktreePath = path.resolve(
            repoRoot,
            "..",
            `${path.basename(repoRoot)}-old-test`,
          );
          result = await runOldDesignSync({
            oldWorkspace: repoRoot,
            repoRoot,
            worktreePath,
          });
        }

        if (result.ok && result.skipped) {
          const tipLabel = result.remoteSha
            ? ` — رأس ${result.remoteSha.slice(0, 7)}`
            : "";
          result = {
            ...result,
            detail:
              design === "OLD"
                ? `لا توجد تحديثات جديدة، نسخة TEST متزامنة بالفعل — OLD → ${branch}${tipLabel}.`
                : `لا توجد تحديثات جديدة للتصميم ${design} على الفرع ${branch}${tipLabel}.`,
          };
        }

        try {
          const store = getStore();
          if (await store.isPersistent()) {
            await store.recordAudit({
              action: result.ok ? "sync_test" : "sync_test_failed",
              environment: "TEST",
              result: result.ok ? "ok" : "rejected",
              reason: `[${design}→${branch}] ${result.detail}`,
            });
          }
        } catch {
          // Best-effort audit.
        }

        let publish: unknown = null;
        if (result.ok && result.pushed) {
          const sha = (result.pushedSha ?? result.commitSha ?? "").toLowerCase();
          const github = await githubDispatchEnvironment();
          if (!github.ready) {
            publish = {
              kind: "blocked",
              stage: "auth",
              reason: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
            };
          } else {
            try {
              publish = await dispatchTest(
                {
                  commit: sha,
                  cwd: repoRoot,
                  branch,
                  source: design,
                  expectedSha: sha,
                },
                github.environment,
              );
            } catch (error) {
              publish = {
                kind: "blocked",
                stage: "target",
                reason:
                  error instanceof Error
                    ? error.message
                    : "تعذّر إرسال طلب النشر إلى GitHub.",
              };
            }
          }
        }

        res.json({ result, workspace, design, branch, publish });
        return;
      }

      const requestedSha =
        typeof body.expectedSha === "string"
          ? body.expectedSha.trim().toLowerCase()
          : "";
      if (!requestedSha || !/^[0-9a-f]{40}$/.test(requestedSha)) {
        res.status(400).json({
          code: "DEPLOY_EXPECTED_SHA_REQUIRED",
          error: "SHA المعتمد مطلوب ويجب أن يكون SHA كاملًا (40 خانة) — لا نشر بدون Snapshot محدد.",
        });
        return;
      }

      // Publish-only retry: the snapshot tag is already published; re-dispatch
      // exactly that SHA without rebuilding or falling back to another commit.
      if (body.retryPublish === true) {
        if (!requestedSha) {
          res.status(400).json({
            code: "DEPLOY_EXPECTED_SHA_REQUIRED",
            error: "إعادة محاولة النشر تتطلب SHA كاملًا (40 خانة).",
          });
          return;
        }
        const github = await githubDispatchEnvironment();
        if (!github.ready) {
          res.status(409).json({
            code: "DEPLOY_GITHUB_AUTH_REQUIRED",
            error: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
          });
          return;
        }
        const publish = await dispatchSnapshotDeployWorkflow(
          {
            environment: "TEST",
            source: design,
            expectedSha: requestedSha,
            cwd: repoRoot,
          },
          github.environment,
        );
        res.json({ design, branch, retried: true, publish });
        return;
      }

      const ensured = await ensureSnapshot({
        repoRoot,
        design,
        expectedSha: requestedSha || null,
        runChecks: true,
      });
      if (!ensured.ok || !ensured.preview?.snapshotSha) {
        try {
          const store = getStore();
          if (await store.isPersistent()) {
            await store.recordAudit({
              action: "sync_test_failed",
              environment: "TEST",
              result: "rejected",
              reason: `[${design}→${branch}] ${ensured.detail}`,
            });
          }
        } catch {
          // Best-effort audit.
        }
        res.status(409).json({
          code: "DEPLOY_SNAPSHOT_FAILED",
          error: ensured.detail,
          snapshot: ensured.preview,
        });
        return;
      }

      const snapshot = ensured.preview;
      const sha = snapshot.snapshotSha!;
      try {
        const store = getStore();
        if (await store.isPersistent()) {
          await store.recordAudit({
            action: "sync_test",
            environment: "TEST",
            result: "ok",
            reason: `[${design}→${branch}] ${ensured.detail}`,
          });
        }
      } catch {
        // Best-effort audit.
      }

      let publish: unknown = null;
      const github = await githubDispatchEnvironment();
      if (!github.ready) {
        publish = {
          kind: "blocked",
          stage: "auth",
          reason: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
        };
      } else {
        try {
          publish = await dispatchSnapshotDeployWorkflow(
            {
              environment: "TEST",
              source: design,
              expectedSha: sha,
              cwd: repoRoot,
            },
            github.environment,
          );
        } catch (error) {
          publish = {
            kind: "blocked",
            stage: "target",
            reason:
              error instanceof Error
                ? error.message
                : "تعذّر إرسال طلب النشر إلى GitHub.",
          };
        }
      }

      const result: DeployBranchPushResult = {
        environment: "TEST",
        ok: true,
        pushed: ensured.pushed,
        skipped: false,
        branch,
        localSha: sha,
        remoteSha: sha,
        pushedSha: sha,
        commitSha: sha,
        commitMessage: snapshot.subject,
        commitUrl: null,
        changeCount: snapshot.changeCount,
        detail: ensured.detail,
        stage: "final",
        stages: [
          {
            stage: "changes",
            status: "ok",
            message: `${snapshot.changeCount} ملف تطبيق داخل Snapshot (استُثني ${snapshot.excludedCount} مخرجًا).`,
          },
          {
            stage: ensured.pushed ? "push" : "verify",
            status: "ok",
            message: ensured.detail,
          },
        ],
      };

      res.json({
        result,
        workspace: {
          environment: "TEST",
          branch,
          path: snapshot.workspacePath,
          label: `مساحة ${design} — ${branch}`,
          created: false,
        },
        design,
        branch,
        publish,
        snapshot,
      });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحة TEST.",
      });
    } finally {
      syncInFlight = false;
    }
  });

  // LIVE preflight: count-only summary + state token. No writes.
  router.post("/api/admin/deploy/sync/live/preflight", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.environment !== "LIVE") {
      res.status(400).json({
        code: "DEPLOY_SYNC_ENVIRONMENT_REQUIRED",
        error: "مزامنة LIVE تتطلب اختيار بيئة LIVE.",
      });
      return;
    }
    try {
      const testWorkspace = await resolveWorkspace({
        environment: "TEST",
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const liveWorkspace = await resolveWorkspace({
        environment: "LIVE",
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const preflight = await runLivePreflight({
        testWorkspace,
        liveWorkspace,
      });
      res.json({ preflight });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحتي TEST وLIVE.",
      });
    }
  });

  // LIVE sync after the single confirmation: apply approved code, run checks +
  // build in the isolated LIVE worktree, commit on main, push, verify.
  router.post("/api/admin/deploy/sync/live", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.environment !== "LIVE") {
      res.status(400).json({
        code: "DEPLOY_SYNC_ENVIRONMENT_REQUIRED",
        error: "مزامنة LIVE تتطلب اختيار بيئة LIVE.",
      });
      return;
    }
    if (body.confirm !== true || typeof body.token !== "string") {
      res.status(400).json({
        code: "DEPLOY_SYNC_CONFIRM_REQUIRED",
        error: "مزامنة LIVE تتطلب تأكيدًا واحدًا صريحًا.",
      });
      return;
    }
    if (syncInFlight || uploadInFlight) {
      res.status(409).json({
        code: "DEPLOY_SYNC_IN_PROGRESS",
        error: "عملية مزامنة قيد التنفيذ بالفعل — انتظر انتهاءها.",
      });
      return;
    }
    syncInFlight = true;
    try {
      const testWorkspace = await resolveWorkspace({
        environment: "TEST",
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const liveWorkspace = await resolveWorkspace({
        environment: "LIVE",
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const result = await runLiveSyncAction({
        testWorkspace,
        liveWorkspace,
        token: body.token,
        confirm: true,
      });
      try {
        const store = getStore();
        if (await store.isPersistent()) {
          await store.recordAudit({
            action: result.ok
              ? "sync_live"
              : result.stage === "changes"
                ? "sync_live_blocked"
                : "sync_live_failed",
            environment: "LIVE",
            result: result.ok ? "ok" : "rejected",
            reason: result.detail,
          });
        }
      } catch {
        // Best-effort audit.
      }
      res.json({ result, workspace: liveWorkspace });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحتي TEST وLIVE.",
      });
    } finally {
      syncInFlight = false;
    }
  });

  // Read-only assessment for moving to the environment's approved branch.
  // Never switches, resets, cleans, stashes, merges, or pushes.
  router.post("/api/admin/deploy/branch/preview", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedEnvironment =
      typeof body.environment === "string" ? body.environment : null;
    const environment =
      requestedEnvironment === "TEST" || requestedEnvironment === "LIVE"
        ? requestedEnvironment
        : null;
    if (!environment) {
      res.status(400).json({
        code: "DEPLOY_BRANCH_ENVIRONMENT_REQUIRED",
        error: "بيئة الانتقال غير محددة — يُطلب TEST أو LIVE.",
      });
      return;
    }
    try {
      const workspace = await resolveWorkspace({
        environment,
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const assessment = await runSwitchPreview({
        environment,
        cwd: workspace.path,
      });
      res.json({ assessment, workspace });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحة العمل المستقلة لهذه البيئة.",
      });
    }
  });

  // Safe branch switch. Requires an explicit confirmation; refuses a dirty
  // working tree; requires acknowledgment for unpushed local commits; never
  // resets, cleans, stashes, merges, rebases, or force-switches.
  router.post("/api/admin/deploy/branch/switch", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedEnvironment =
      typeof body.environment === "string" ? body.environment : null;
    const environment =
      requestedEnvironment === "TEST" || requestedEnvironment === "LIVE"
        ? requestedEnvironment
        : null;
    if (!environment) {
      res.status(400).json({
        code: "DEPLOY_BRANCH_ENVIRONMENT_REQUIRED",
        error: "بيئة الانتقال غير محددة — يُطلب TEST أو LIVE.",
      });
      return;
    }
    try {
      const workspace = await resolveWorkspace({
        environment,
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const result = await runSwitch({
        environment,
        cwd: workspace.path,
        confirm: body.confirm === true,
        acknowledgeUnpushed: body.acknowledgeUnpushed === true,
      });
      // Best-effort audit (never blocks the response).
      try {
        const store = getStore();
        if (await store.isPersistent()) {
          const auditAction = result.ok
            ? "branch_switch"
            : result.switched
              ? "branch_switch_failed"
              : "branch_switch_blocked";
          await store.recordAudit({
            action: auditAction,
            environment,
            result: result.ok ? "ok" : "rejected",
            reason: result.detail,
          });
        }
      } catch {
        // Audit persistence is best-effort.
      }
      res.json({ result, workspace });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_BRANCH_SWITCH_FAILED",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تنفيذ الانتقال إلى الفرع المستهدف.",
      });
    }
  });

  // Read-only preview of local changes before an upload commit is approved.
  // It never stages, commits, pushes, resets, or switches branches.
  router.post("/api/admin/deploy/upload/preview", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedEnvironment =
      typeof body.environment === "string" ? body.environment : null;
    const environment =
      requestedEnvironment === "TEST" || requestedEnvironment === "LIVE"
        ? requestedEnvironment
        : null;
    if (!environment) {
      res.status(400).json({
        code: "DEPLOY_UPLOAD_ENVIRONMENT_REQUIRED",
        error: "بيئة الرفع غير محددة — يُطلب TEST أو LIVE.",
      });
      return;
    }
    try {
      const workspace = await resolveWorkspace({
        environment,
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
      const preview = await runUploadPreview({
        environment,
        cwd: workspace.path,
      });
      res.json({ preview: { ...preview, workspace } });
    } catch (error) {
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحة العمل المستقلة لهذه البيئة.",
      });
    }
  });

  // Dedicated branch upload: inspect, create ONE commit from the approved
  // selection, then `git push origin <approved-branch-for-environment>`.
  // INDEPENDENT from the publish flow: it never dispatches a GitHub Actions
  // workflow, never runs a Firebase CLI deploy and never force-pushes.
  router.post("/api/admin/deploy/upload", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    if (uploadInFlight) {
      res.status(409).json({
        code: "DEPLOY_UPLOAD_IN_PROGRESS",
        error: "عملية رفع الفرع قيد التنفيذ بالفعل — انتظر انتهاءها قبل المحاولة مجددًا.",
      });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const requestedEnvironment =
      typeof body.environment === "string" ? body.environment : null;
    const environment =
      requestedEnvironment === "TEST" || requestedEnvironment === "LIVE"
        ? requestedEnvironment
        : null;
    if (!environment) {
      res.status(400).json({
        code: "DEPLOY_UPLOAD_ENVIRONMENT_REQUIRED",
        error: "بيئة الرفع غير محددة — يُطلب TEST أو LIVE.",
      });
      return;
    }
    // No write is ever attempted without an explicit confirmation from the
    // review panel. This is checked before the single-flight flag is set.
    if (body.confirm !== true) {
      res.status(400).json({
        code: "DEPLOY_UPLOAD_CONFIRM_REQUIRED",
        error:
          "لم يتم تأكيد إنشاء Commit ورفع الفرع — راجع التغييرات ثم أكّد العملية.",
      });
      return;
    }
    uploadInFlight = true;
    const includePaths = Array.isArray(body.includePaths)
      ? body.includePaths.filter(
          (entry): entry is string => typeof entry === "string"
        )
      : undefined;
    const commitMessage =
      typeof body.commitMessage === "string" ? body.commitMessage : undefined;

    let workspace;
    try {
      workspace = await resolveWorkspace({
        environment,
        repoRoot: process.cwd(),
        createLiveWorktree: false,
      });
    } catch (error) {
      uploadInFlight = false;
      res.status(503).json({
        code: "DEPLOY_WORKSPACE_UNAVAILABLE",
        error:
          error instanceof Error
            ? error.message
            : "تعذّر تجهيز مساحة العمل المستقلة لهذه البيئة.",
      });
      return;
    }

    let result: DeployBranchPushResult;
    try {
      result = await runUpload({
        environment,
        cwd: workspace.path,
        approveAll: true,
        includePaths,
        commitMessage,
      });
    } catch {
      uploadInFlight = false;
      res.status(500).json({
        code: "DEPLOY_UPLOAD_FAILED",
        error: "تعذّر تنفيذ رفع الفرع.",
      });
      return;
    }
    // Best-effort audit trail for the upload pipeline (never blocks the response).
    try {
      const store = getStore();
      if (await store.isPersistent()) {
        const auditAction = result.ok
          ? result.skipped
            ? "branch_push_no_changes"
            : "branch_commit_push"
          : result.stage === "branch"
            ? "branch_push_blocked"
            : "branch_push_failed";
        await store.recordAudit({
          action: auditAction,
          environment,
          result: result.ok ? "ok" : "rejected",
          reason: result.detail,
        });
      }
    } catch {
      // Audit persistence is best-effort for the upload action.
    }
    uploadInFlight = false;
    res.json({ result, workspace });
  });

  router.post("/api/admin/deploy/releases", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    // Single-flight: refuse a second publish while one is running (checked and
    // set synchronously BEFORE any await, so overlapping requests are excluded).
    if (publishInFlight) {
      res.status(409).json({
        code: "DEPLOY_PUBLISH_IN_PROGRESS",
        error: "عملية نشر قيد التنفيذ بالفعل — انتظر انتهاءها قبل المحاولة مجددًا.",
      });
      return;
    }
    publishInFlight = true;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const explicitVersion = boundedString(body.version, VERSION_MAX_LENGTH);
    let version = explicitVersion ?? DEPLOY_SYSTEM_PROTOTYPE_VERSION;
    const changeSummary = optionalBoundedString(
      body.changeSummary,
      CHANGE_SUMMARY_MAX_LENGTH,
    );

    const store = getStore();
    try {
      // Fail closed before doing any work: no durable store, no record.
      if (!(await store.isPersistent())) {
        res.status(503).json(DEPLOY_STORE_UNAVAILABLE_BODY);
        return;
      }
      const storeEnvironment = await store.getEnvironment();
      // The UI environment selector is the client's expression of intent; the
      // server-side store is the source of truth. If the client sends an
      // environment it must match the store's active environment — otherwise
      // the two are out of sync and the publish is refused (fail closed). If
      // the client omits it, the store's active environment is used.
      const bodyEnvironment =
        typeof body.environment === "string" ? body.environment : null;
      if (bodyEnvironment !== null && !isDeployEnvironment(bodyEnvironment)) {
        res.status(400).json({
          code: "INVALID_ENVIRONMENT",
          error: "قيمة البيئة غير صالحة (TEST أو LIVE).",
        });
        return;
      }
      const environment = bodyEnvironment ?? storeEnvironment;
      if (bodyEnvironment !== null && bodyEnvironment !== storeEnvironment) {
        await store.recordAudit({
          action: "publish_failed",
          environment: storeEnvironment,
          result: "rejected",
          reason:
            "تضارب بين البيئة المختارة في الواجهة وحالة الخادم — لم يُنفَّذ أي نشر.",
        });
        res.status(409).json({
          code: "DEPLOY_ENVIRONMENT_MISMATCH",
          error: "تضارب بين البيئة المختارة في الواجهة وحالة الخادم.",
        });
        return;
      }

      // Extract and validate the TEST publish source + approved SHA.
      // TEST requires both; LIVE ignores them and keeps its own fixed path.
      const bodySource =
        typeof body.source === "string" ? body.source.trim() : null;
      const bodyExpectedSha =
        typeof body.expectedSha === "string" ? body.expectedSha.trim() : null;
      const approvalRequested =
        body.approve === true || body.approval === true;
      let publishSource: "OLD" | "NEW" | null = null;
      let publishExpectedSha: string | null = null;

      if (environment === "TEST" && approvalRequested) {
        if (bodySource !== "OLD" && bodySource !== "NEW") {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: "مصدر النشر إلى TEST مطلوب — يجب اختيار OLD أو NEW.",
          });
          res.status(400).json({
            code: "DEPLOY_SOURCE_REQUIRED",
            error: "مصدر النشر إلى TEST مطلوب — يجب اختيار OLD أو NEW.",
          });
          return;
        }
        if (!isFullPublishSha(bodyExpectedSha)) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: "SHA المعتمد مطلوب للنشر إلى TEST ويجب أن يكون SHA كاملًا.",
          });
          res.status(400).json({
            code: "DEPLOY_EXPECTED_SHA_REQUIRED",
            error: "SHA المعتمد مطلوب للنشر إلى TEST ويجب أن يكون SHA كاملًا (40 خانة).",
          });
          return;
        }
        publishExpectedSha = bodyExpectedSha.toLowerCase();
        if (
          body.snapshot !== true &&
          bodySource === "OLD" &&
          publishExpectedSha !== TEST_PUBLISH_APPROVED_OLD_SHA
        ) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: `SHA غير مطابق لـ OLD المعتمد (${TEST_PUBLISH_APPROVED_OLD_SHA.slice(0, 7)}).`,
          });
          res.status(409).json({
            code: "DEPLOY_OLD_SHA_MISMATCH",
            error: `SHA غير مطابق لنسخة OLD المعتمدة. المطلوب ${TEST_PUBLISH_APPROVED_OLD_SHA} — لن يُنشر commit آخر.`,
          });
          return;
        }
        publishSource = bodySource;
      } else if (environment === "LIVE") {
        // Design-aware LIVE only. There is no silent legacy fallback to main:
        // the selected design and its exact SHA must be explicit.
        if (bodySource !== "OLD" && bodySource !== "NEW") {
          res.status(400).json({
            code: "DEPLOY_SOURCE_REQUIRED",
            error: "نشر LIVE يتطلب اختيار التصميم OLD أو NEW صراحةً — لا يوجد رجوع صامت إلى OLD.",
          });
          return;
        }
        if (!isFullPublishSha(bodyExpectedSha)) {
          res.status(400).json({
            code: "DEPLOY_EXPECTED_SHA_REQUIRED",
            error: "نشر LIVE بالتصميم يتطلب SHA كاملًا معتمدًا (40 خانة).",
          });
          return;
        }
        publishSource = bodySource;
        publishExpectedSha = bodyExpectedSha.toLowerCase();
      }

      // The legacy no-snapshot path is TEST-ONLY. It must never be selected by
      // the production deploy bar: it can reuse a pinned SHA and is the source
      // of the stale 15c6076 behaviour.
      if (
        approvalRequested &&
        publishSource &&
        publishExpectedSha &&
        body.snapshot !== true &&
        !legacyBranchSync
      ) {
        await store.recordAudit({
          action: "publish_blocked",
          environment,
          result: "rejected",
          reason: "legacy design path disabled; snapshot required",
        });
        res.status(409).json({
          code: "DEPLOY_SNAPSHOT_REQUIRED",
          error:
            "مسار النشر القديم (بدون Snapshot) معطّل. أعد تحميل شريط النشر ثم أعد المحاولة — لن يُستخدم SHA قديم.",
        });
        return;
      }

      // Snapshot path used by the deploy bar for BOTH TEST and LIVE. The same
      // immutable commit SHA is sent to both workflows. TEST may create/publish
      // the snapshot (after local checks); LIVE may only consume a snapshot
      // whose exact SHA already succeeded on TEST.
      if (
        approvalRequested &&
        body.snapshot === true &&
        publishSource &&
        publishExpectedSha
      ) {
        let snapshot: unknown = null;
        if (environment === "TEST") {
          const ensured = await ensureSnapshot({
            repoRoot: process.cwd(),
            design: publishSource,
            expectedSha: publishExpectedSha,
            runChecks: true,
          });
          snapshot = ensured.preview;
          if (!ensured.ok || !ensured.preview?.snapshotSha) {
            await store.recordAudit({
              action: "publish_failed",
              environment,
              result: "rejected",
              reason: ensured.detail,
            });
            res.status(409).json({
              code: "DEPLOY_SNAPSHOT_FAILED",
              error: ensured.detail,
              snapshot: ensured.preview,
            });
            return;
          }
          if (ensured.preview.snapshotSha !== publishExpectedSha) {
            await store.recordAudit({
              action: "publish_failed",
              environment,
              result: "rejected",
              reason: "تغيّر Snapshot المحلي بعد المعاينة.",
            });
            res.status(409).json({
              code: "DEPLOY_SNAPSHOT_STALE",
              error:
                "تغيّرت الملفات المحلية بعد معاينة Snapshot. حدّث المعاينة ثم أعد المحاولة.",
              snapshot: ensured.preview,
            });
            return;
          }
        } else {
          const gate = await verifySnapshotForDeploy({
            repoRoot: process.cwd(),
            design: publishSource,
            sha: publishExpectedSha,
            requireTested: true,
          });
          snapshot = gate;
          if (!gate.ok) {
            await store.recordAudit({
              action: "publish_blocked",
              environment,
              result: "rejected",
              reason: gate.reason ?? "Snapshot غير جاهز للنشر.",
            });
            res.status(409).json({
              code: "DEPLOY_SNAPSHOT_NOT_READY",
              error: gate.reason ?? "Snapshot غير جاهز للنشر.",
              snapshot: gate,
            });
            return;
          }
        }

        const github = await githubDispatchEnvironment();
        if (!github.ready) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
          });
          res.status(409).json({
            code: "DEPLOY_GITHUB_AUTH_REQUIRED",
            error: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
            snapshot,
          });
          return;
        }
        const dispatch = await dispatchSnapshotDeployWorkflow(
          {
            environment: environment as "TEST" | "LIVE",
            source: publishSource,
            expectedSha: publishExpectedSha,
            cwd: process.cwd(),
          },
          github.environment,
        );
        if (dispatch.kind !== "accepted") {
          await store.recordAudit({
            action: dispatch.kind === "blocked" ? "publish_blocked" : "publish_failed",
            environment,
            result: "rejected",
            reason: dispatch.reason,
          });
          res.status(dispatch.kind === "blocked" ? 409 : 502).json({
            code: dispatch.kind === "blocked" ? "DEPLOY_BLOCKED" : "DEPLOY_GITHUB_DISPATCH_FAILED",
            error: dispatch.reason,
            stage: "stage" in dispatch ? dispatch.stage : null,
            via: "github_actions",
            design: publishSource,
            snapshot,
          });
          return;
        }
        await store.recordAudit({
          action: "publish_dispatched",
          environment,
          result: "accepted",
          reason: `${dispatch.detail} (commit ${dispatch.commit.slice(0, 7)})`,
        });
        res.status(202).json({
          code: "DEPLOY_GITHUB_DISPATCH_ACCEPTED",
          detail: dispatch.detail,
          target: null,
          branch: dispatch.branch,
          commit: dispatch.commit,
          actionsUrl: dispatch.actionsUrl,
          via: "github_actions",
          worktree: "clean",
          localChangesIgnored: false,
          environment,
          design: publishSource,
          snapshot,
        });
        return;
      }

      const context = await readGitContext();
      const report = await collectChecks();
      // Use the latest explicitly-run checks (real results + run times) where
      // available; the fresh in-request secret scan always wins so a secret
      // added since that run is still caught. Without a stored run the
      // in-request checks (NOT_RUN with reasons) are used as-is.
      const storedRun = await store.getLatestCheckRun().catch(() => null);
      const publishRanAt = new Date().toISOString();
      const checks: DeployChecks = {
        ...(storedRun ? storedRun.checks : report.checks),
        secretScan: report.checks.secretScan,
      };
      const checksMeta =
        storedRun?.meta ??
        buildChecksMeta(report.checks, report.reasons, publishRanAt);
      // The changed-file secret scan needs a local Git checkout. On the deployed
      // TEST runtime there is none, so it reports BLOCKED — that is "could not
      // be adjudged", NOT "a secret was found". For a TEST GitHub dispatch the
      // source is the immutable remote commit, so an unavailable scan must not
      // block the dispatch; an actual FAIL still blocks. LIVE keeps the strict
      // existing gate, and LOCAL keeps requiring a definitive PASS.
      const secretScanUnavailable = checks.secretScan === "BLOCKED" && report.git === null;
      const failedChecks =
        environment === "TEST" && secretScanUnavailable
          ? checks.typescript === "FAIL"
          : checks.secretScan !== "PASS" || checks.typescript === "FAIL";

      // Explicit admin approval + (optional) client-confirmed target. The client
      // can never pick the real target: it is fixed server-side; a mismatch or a
      // production value is refused by the executor.
      const publishBody = (req.body ?? {}) as Record<string, unknown>;
      const approval = publishBody.approve === true || publishBody.approval === true;
      const requestedTarget =
        typeof publishBody.target === "string" ? publishBody.target : null;

      // Ask the REAL executor to perform the publish. There is NO simulation: if
      // the real deploy path is not enabled the executor fails closed (blocked)
      // and NO release record is created. A publish is recorded ONLY when the
      // executor deployed AND the control-plane source proof AND the post-deploy
      // probe both passed.
      let deployed = false;
      let savedToGit = false;
      let deployTarget: string | undefined;
      let deployRef: string | null = null;
      let postDeploy: DeployPostDeployVerification | null = null;
      let deployDetail = DEPLOY_PUBLISH_NOTICE;
      if (!failedChecks) {
        // Design-aware LIVE: dispatch the selected design + approved SHA
        // directly to the LIVE workflow (which rolls out exactly that SHA).
        // The LEGACY LIVE path (no source) keeps using the executor below.
        if (environment === "LIVE" && publishSource && publishExpectedSha) {
          const liveBranch =
            publishSource === "OLD" ? "main" : "test/unified-gateway-ui-only";
          const github = await githubDispatchEnvironment();
          if (!github.ready) {
            await store.recordAudit({
              action: "publish_failed",
              environment,
              result: "rejected",
              reason: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
            });
            res.status(409).json({
              code: "DEPLOY_GITHUB_AUTH_REQUIRED",
              error: GITHUB_DISPATCH_AUTH_REQUIRED_REASON,
              design: publishSource,
              branch: liveBranch,
            });
            return;
          }
          let liveDispatch;
          try {
            liveDispatch = await dispatchLiveDesign(
              {
                commit: publishExpectedSha,
                cwd: process.cwd(),
                source: publishSource,
                expectedSha: publishExpectedSha,
              },
              github.environment,
            );
          } catch (error) {
            await store.recordAudit({
              action: "publish_failed",
              environment,
              result: "rejected",
              reason: `تعذّر إرسال طلب النشر: ${
                error instanceof Error ? error.message : String(error)
              }`,
            });
            res.status(502).json({
              code: "DEPLOY_EXECUTOR_FAILED",
              error: "تعذّر تنفيذ النشر.",
            });
            return;
          }
          if (liveDispatch.kind !== "accepted") {
            await store.recordAudit({
              action: "publish_blocked",
              environment,
              result: "rejected",
              reason: liveDispatch.reason,
            });
            res.status(409).json({
              code: "DEPLOY_BLOCKED",
              error: liveDispatch.reason,
              stage: "stage" in liveDispatch ? liveDispatch.stage : null,
              via: "github_actions",
              design: publishSource,
              branch: liveBranch,
            });
            return;
          }
          await store.recordAudit({
            action: "publish_dispatched",
            environment,
            result: "accepted",
            reason: `${liveDispatch.detail} (commit ${liveDispatch.commit.slice(0, 7)})`,
          });
          res.status(202).json({
            code: "DEPLOY_GITHUB_DISPATCH_ACCEPTED",
            detail: liveDispatch.detail,
            target: null,
            branch: liveDispatch.branch,
            commit: liveDispatch.commit,
            actionsUrl: liveDispatch.actionsUrl,
            via: "github_actions",
            worktree: context.git?.worktree ?? "unknown",
            localChangesIgnored: false,
            design: publishSource,
          });
          return;
        }
        // Firebase CLI authentication is a PUBLISH-time requirement only when
        // the Firebase CLI path is used. TEST and LIVE publishes are both
        // dispatched to GitHub Actions and never run the Firebase CLI from the
        // panel, so this Firebase-only auth gate no longer applies to either.
        const sessionId = (req.sessionID ?? "") as string;
        const adminId = sessionId; // Session ID is the admin-scoped identifier.
        // Fail closed: no publish reaches GitHub without the server already
        // being properly wired (DEPLOY_GITHUB_TOKEN) — the executor enforces
        // that; the Firebase OAuth gate is intentionally NOT required anymore
        // because the panel never runs Firebase CLI commands itself.
        const requiresFirebaseAuth = false;
        const authStatus = await getDeployAuthStatus(sessionId, adminId);
        if (requiresFirebaseAuth && !authStatus.authenticated) {
          // Store the pending publish intent for automatic resume after OAuth.
          // Single-use: deleted after retrieval via getAndDeletePendingPublish.
          const pendingPublish = {
            gitCommit: report.git?.commit ?? "",
            environment: environment as string,
            approval: approval === true,
            requestedTarget,
            worktree: (context.git?.worktree ?? "unknown") as string,
            sessionId,
            adminId,
            createdAt: Date.now(),
          };
          const authStart: DeployAuthStartResult = startDeployAuthFlow(
            sessionId,
            adminId,
            pendingPublish,
          );
          if (authStart.status === "not_configured") {
            await store.recordAudit({
              action: "publish_failed",
              environment,
              result: "rejected",
              reason: "إعدادات OAuth غير مهيأة على الخادم — لا يمكن إنشاء rollout.",
            });
            res.status(503).json({
              code: "DEPLOY_AUTH_NOT_CONFIGURED",
              error: authStart.reason,
            });
            return;
          }
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: "مصادقة Firebase CLI مطلوبة قبل النشر.",
          });
          res.status(403).json({
            code: "DEPLOY_AUTH_REQUIRED",
            error: "مصادقة Firebase CLI مطلوبة قبل النشر. يُرجى تسجيل الدخول عبر Google ثم المحاولة مجددًا.",
            authUrl: authStart.authUrl ?? null,
          });
          return;
        }

        let outcome: DeployPublishOutcome;
        try {
          outcome = await executor.publish({
            gitCommit: report.git?.commit ?? "",
            checks,
            approval,
            requestedTarget,
            worktree: context.git?.worktree ?? "unknown",
            environment,
            source: publishSource,
            expectedSha: publishExpectedSha,
            sessionId,
            adminId,
          });
        } catch (error) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: `تعذّر تنفيذ النشر: ${error instanceof Error ? error.message : String(error)}`,
          });
          res.status(502).json({
            code: "DEPLOY_EXECUTOR_FAILED",
            error: "تعذّر تنفيذ النشر.",
          });
          return;
        }

        deployDetail = outcome.detail;
        if (outcome.blocked === true) {
          await store.recordAudit({
            action: "publish_blocked",
            environment,
            result: "rejected",
            reason: outcome.detail,
          });
          res.status(409).json({
            code: "DEPLOY_BLOCKED",
            error: outcome.detail,
            stage: outcome.stage ?? null,
            target: outcome.target ?? null,
            via: outcome.via ?? null,
          });
          return;
        }
        if (outcome.authRequired === true) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: outcome.detail,
          });
          res.status(403).json({
            code: "DEPLOY_AUTH_REQUIRED",
            error: outcome.detail,
            authUrl: outcome.authUrl ?? null,
          });
          return;
        }
        if (outcome.ghDispatch?.accepted === true) {
          // The TEST publish was delegated to GitHub Actions (workflow_dispatch).
          // GitHub — not this app — creates the rollout, so this is recorded as
          // a REQUEST, never as a deploy; there is no release record here.
          const localChangesIgnored =
            environment === "TEST" && context.git?.worktree === "dirty";
          await store.recordAudit({
            action: "publish_dispatched",
            environment,
            result: "accepted",
            reason:
              `${outcome.detail} (commit ${outcome.ghDispatch.commit.slice(0, 7)})` +
              (localChangesIgnored
                ? " — تنبيه: تغييرات محلية غير محفوظة لم تُنشر."
                : ""),
          });
          res.status(202).json({
            code: "DEPLOY_GITHUB_DISPATCH_ACCEPTED",
            detail: outcome.detail,
            target: outcome.target ?? null,
            branch: outcome.ghDispatch.ref,
            commit: outcome.ghDispatch.commit,
            actionsUrl: outcome.ghDispatch.actionsUrl,
            via: outcome.via ?? "github_actions",
            worktree: context.git?.worktree ?? "unknown",
            localChangesIgnored,
          });
          return;
        }
        if (!outcome.deployed) {
          // The executor reached a stage and failed (build/deploy/verify) or
          // returned an ambiguous outcome — never recorded as success.
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: outcome.detail,
          });
          res.status(502).json({
            code: "DEPLOY_EXECUTOR_FAILED",
            error: outcome.detail,
            stage: outcome.stage ?? null,
            target: outcome.target ?? null,
            via: outcome.via ?? null,
          });
          return;
        }
        // The executor CLAIMS a deploy. Require the authoritative evidence: a
        // control-plane source-identity proof AND a reachability probe. A
        // finished command (or a claim of success) is never accepted as proof.
        const sourceProven = outcome.buildSource?.ok === true;
        const reachable = outcome.verify?.ok === true;
        if (!sourceProven || !reachable) {
          await store.recordAudit({
            action: "publish_failed",
            environment,
            result: "rejected",
            reason: `ادّعى المنفّذ النشر دون إثبات كافٍ: ${outcome.detail}`,
          });
          res.status(502).json({
            code: "DEPLOY_UNVERIFIED",
            error: "لم يثبت التحقق من النشر — لا يُسجَّل كنجاح.",
            stage: "verify",
            target: outcome.target ?? null,
          });
          return;
        }
        deployed = true;
        savedToGit = outcome.savedToGit;
        deployTarget = outcome.target ?? undefined;
        deployRef = outcome.releaseRef ?? null;
        postDeploy = outcome.verify ?? null;
      }

      // A REAL deploy always carries a real version. When the client sent none,
      // the prototype placeholder would wrongly keep the record out of the
      // stable list, so derive the version from the deployed commit's short SHA.
      if (deployed && !explicitVersion && report.git?.commit) {
        version = report.git.commit.slice(0, 7);
      }

      const release = await store.createRelease({
        version,
        environment,
        changeSummary,
        git: report.git,
        gitInfo: context.git,
        github: context.github,
        checks,
        checksMeta,
        checkRunAt: storedRun?.ranAt ?? null,
        checkNotes: report.reasons,
        deployed,
        savedToGit,
        deployTarget,
        deployRef,
        postDeploy,
      });
      const failed = release.status === "validation_failed";
      const auditAction = failed ? "publish_failed" : "publish";
      const audit = await store.recordAudit({
        action: auditAction,
        environment,
        result: failed ? "rejected" : "ok",
        releaseId: release.releaseId,
        reason: failed
          ? release.error ?? "فشل فحص إلزامي"
          : deployDetail,
      });

      res.status(201).json({
        release,
        audit,
        checks: release.checks,
        checkNotes: release.checkNotes ?? {},
        publishNotice: DEPLOY_PUBLISH_NOTICE,
        state: await buildDeployState(store, context),
      });
    } catch (error) {
      if (!handleStoreFailure(res, error)) {
        res.status(500).json({ code: "DEPLOY_PUBLISH_FAILED", error: "تعذّر تسجيل الإصدار." });
      }
    } finally {
      publishInFlight = false;
    }
  });

  // Read-only restore PREVIEW. Reports whether a release CAN be restored (valid
  // full SHA, local commit, trustworthy source, safe target, environment rule)
  // without executing anything. The working-tree state is reported for
  // information only — it is NOT a blocker, because the restore is built from an
  // immutable commit and the preview must match the real restore gate exactly.
  router.post(
    "/api/admin/deploy/releases/:releaseId/restore/preview",
    async (req, res) => {
      res.set("Cache-Control", "no-store, private");
      const releaseId = boundedString(req.params.releaseId, RELEASE_ID_MAX_LENGTH);
      if (!releaseId) {
        res.status(400).json({
          code: "INVALID_RELEASE_ID",
          error: "معرّف الإصدار غير صالح",
        });
        return;
      }
      const store = getStore();
      try {
        const environment = await store.getEnvironment();
        const context = await readGitContext();
        // The stable release lives in config (not the registry); resolve it here
        // so a preview is possible for it too.
        const release =
          (await store.getRelease(releaseId)) ??
          (context.stableRelease?.releaseId === releaseId
            ? context.stableRelease
            : undefined);
        if (!release) {
          await store.recordAudit({
            action: "restore_preview",
            environment,
            result: "rejected",
            releaseId,
            reason: "إصدار غير معروف",
          });
          res.status(404).json({ code: "RELEASE_NOT_FOUND", error: "إصدار غير معروف" });
          return;
        }
        const preview = await restorePreview(release, {
          devRoot: process.cwd(),
          worktree: context.git?.worktree ?? null,
          targetEnvironment: environment,
          liveRestoreApproved: environment === "LIVE" && productionEnabled(),
        });
        await store.recordAudit({
          action: "restore_preview",
          environment,
          result: preview.canRestore ? "ok" : "rejected",
          releaseId,
          reason: preview.canRestore
            ? "معاينة استعادة حقيقية معزولة"
            : preview.blockers.join(" "),
        });
        res.json({
          preview,
          restoreNotice: DEPLOY_RESTORE_REAL_NOTICE,
          state: await buildDeployState(store, context),
        });
      } catch (error) {
        if (!handleStoreFailure(res, error)) {
          res.status(500).json({
            code: "DEPLOY_RESTORE_PREVIEW_FAILED",
            error: "تعذّر بناء معاينة الاستعادة.",
          });
        }
      }
    },
  );

  // REAL hosting restore. Creates a new App Hosting rollout for the release's
  // IMMUTABLE full-SHA commit on the TARGET environment's backend (the active
  // console env — TEST is the isolated DEV backend; LIVE additionally requires
  // explicit approval), then proves the serving source from the control plane.
  // Never restores from a mutable local folder or a recorded id that is not a
  // full SHA. The current serving release is saved first. A single-flight lock
  // refuses a second concurrent restore.
  router.post("/api/admin/deploy/releases/:releaseId/restore", async (req, res) => {
    res.set("Cache-Control", "no-store, private");
    const releaseId = boundedString(req.params.releaseId, RELEASE_ID_MAX_LENGTH);
    if (!releaseId) {
      res.status(400).json({
        code: "INVALID_RELEASE_ID",
        error: "معرّف الإصدار غير صالح",
      });
      return;
    }
    if ((req.body ?? {}).confirm !== true) {
      res.status(400).json({
        code: "CONFIRMATION_REQUIRED",
        error: "الاستعادة تتطلب تأكيدًا صريحًا",
      });
      return;
    }
    if (restoreInFlight) {
      res.status(409).json({
        code: "RESTORE_IN_PROGRESS",
        error: "توجد استعادة قيد التنفيذ بالفعل.",
      });
      return;
    }

    restoreInFlight = true;
    const store = getStore();
    try {
      const environment = await store.getEnvironment();
      const context = await readGitContext();
      // Server-side eligibility gate (not found / unknown source / non-immutable
      // / incomplete / environment rule). The environment rule separates the
      // release's SOURCE env from the TARGET env: a LIVE-source release may be
      // restored into TEST, while a LIVE target needs explicit approval AND a
      // LIVE source. A rejection is audited, never success.
      const liveRestoreApproved = environment === "LIVE" && productionEnabled();
      let gate = await store.restoreRelease(releaseId, {
        targetEnvironment: environment,
        liveRestoreApproved,
      });
      // The stable release is config-backed, not in the registry: fall back to it
      // so the same eligibility rules apply.
      if (
        !gate.ok &&
        gate.code === "RELEASE_NOT_FOUND" &&
        context.stableRelease?.releaseId === releaseId
      ) {
        gate = evaluateRestore(context.stableRelease, {
          targetEnvironment: environment,
          liveRestoreApproved,
        });
      }
      if (!gate.ok) {
        await store.recordAudit({
          action: "restore_rejected",
          environment,
          result: "rejected",
          releaseId,
          reason: gate.reason,
        });
        const status = gate.code === "RELEASE_NOT_FOUND" ? 404 : 409;
        res.status(status).json({
          code: gate.code,
          error: gate.reason,
          state: await buildDeployState(store, context),
        });
        return;
      }

      const release = gate.release as DeployRelease;
      // Belt-and-suspenders: the source MUST be an immutable full SHA.
      if (!isFullGitSha(release.gitCommit)) {
        await store.recordAudit({
          action: "restore_rejected",
          environment,
          result: "rejected",
          releaseId,
          reason: "مصدر الاستعادة ليس SHA كاملًا.",
        });
        res.status(409).json({
          code: "RELEASE_SOURCE_NOT_IMMUTABLE",
          error: "الاستعادة تتطلب مصدرًا غير قابل للتغيير (SHA كامل).",
          state: await buildDeployState(store, context),
        });
        return;
      }

      // Save the CURRENT serving release before touching hosting.
      const current = (await store.listReleases()).find((item) => item.deployed === true);
      await store.recordAudit({
        action: "restore_snapshot",
        environment,
        result: "ok",
        releaseId,
        reason: current
          ? `الإصدار الحالي قبل الاستعادة: ${current.releaseId} (${current.gitCommit.slice(0, 7)})`
          : "لا يوجد إصدار منشور حالي مسجَّل قبل الاستعادة.",
      });

      // REAL hosting restore from the immutable commit.
      const restore = await executor.restore({
        gitCommit: release.gitCommit,
        approval: true,
        environment,
        sessionId: (req.sessionID ?? "") as string,
        adminId: (req.sessionID ?? "") as string,
      });

      if (restore.blocked === true) {
        await store.recordAudit({
          action: "restore_rejected",
          environment,
          result: "rejected",
          releaseId,
          reason: restore.detail,
        });
        res.status(409).json({
          code: "RESTORE_BLOCKED",
          error: restore.detail,
          stage: restore.stage ?? null,
          restoreNotice: DEPLOY_RESTORE_REAL_NOTICE,
          state: await buildDeployState(store, context),
        });
        return;
      }

      const sourceProven = restore.buildSource?.ok === true;
      const reachable = restore.verify ? restore.verify.ok === true : true;
      if (!restore.restored || !sourceProven || !reachable) {
        await store.recordAudit({
          action: "restore_rejected",
          environment,
          result: "rejected",
          releaseId,
          reason: restore.detail,
        });
        res.status(502).json({
          code: "RESTORE_FAILED",
          error: restore.detail,
          stage: restore.stage ?? null,
          restoreNotice: DEPLOY_RESTORE_REAL_NOTICE,
          state: await buildDeployState(store, context),
        });
        return;
      }

      await store.recordAudit({
        action: "restore_real",
        environment,
        result: "ok",
        releaseId,
        reason: restore.detail,
      });
      res.json({
        restored: release,
        restore: {
          status: "success" as const,
          real: true,
          verified: sourceProven && reachable,
          target: restore.target ?? null,
          releaseRef: restore.releaseRef ?? null,
          verify: restore.verify ?? null,
          buildSource: restore.buildSource ?? null,
          detail: restore.detail,
        },
        restoreNotice: DEPLOY_RESTORE_REAL_NOTICE,
        state: await buildDeployState(store, context),
      });
    } catch (error) {
      if (!handleStoreFailure(res, error)) {
        res.status(500).json({ code: "DEPLOY_RESTORE_FAILED", error: "تعذّرت الاستعادة." });
      }
    } finally {
      restoreInFlight = false;
    }
  });

  return router;
}

export default createAdminDeployRouter();
