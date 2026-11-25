import assert from "node:assert/strict";
import test from "node:test";
import { TEST_PUBLISH_APPROVED_OLD_SHA } from "../config/testPublishSources";
import {
  dispatchTestDeployWorkflow,
  dispatchLiveDeployWorkflow,
  dispatchLiveDesignDeployWorkflow,
  DEPLOY_GH_TOKEN_ENV_KEY,
  DEPLOY_GH_LIVE_BRANCH_ENV_KEY,
  type GhWorkflowDispatchRequest,
  type GhLiveWorkflowDispatchRequest,
  type GhLiveDesignDispatchRequest,
  readDeployWorkflowRunStatus,
  readTestSourceSnapshot,
  resetDeployWorkflowStatusCache,
} from "./DeployGhWorkflowService";

const COMMIT = "a".repeat(40);
const OTHER_COMMIT = "b".repeat(40);
const TOKEN = "ghs_test-token-value-000000000000000000000";
const CWD = "/repo";

function request(
  overrides: Partial<GhWorkflowDispatchRequest> = {},
): GhWorkflowDispatchRequest {
  return {
    commit: COMMIT,
    cwd: CWD,
    source: "NEW",
    expectedSha: COMMIT,
    ...overrides,
  };
}

function liveRequest(): GhLiveWorkflowDispatchRequest {
  return { cwd: CWD };
}

function liveDesignRequest(
  overrides: Partial<GhLiveDesignDispatchRequest> = {},
): GhLiveDesignDispatchRequest {
  return {
    commit: COMMIT,
    cwd: CWD,
    source: "OLD",
    expectedSha: COMMIT,
    ...overrides,
  };
}

function liveDispatchFetch(calls: Array<{ url: string; body: unknown }>) {
  return async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const u = String(url);
    calls.push({
      url: u,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (u.includes("/runs")) {
      return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
    }
    return { status: 204 } as Response;
  };
}

/** fetchImpl that must NEVER be reached (used for fail-closed paths). */
function fetchThatMustNotRun(): Promise<Response> {
  throw new Error("fetch must not be called on this path");
}

test("missing token fails closed at stage auth without any API call", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    {},
    fetchThatMustNotRun,
    () => {
      throw new Error("readTip must not be called without a token");
    },
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "auth");
  const reason = result.kind === "blocked" ? result.reason : "";
  assert.match(reason, /إعداد GitHub المطلوب غير متوفر/);
  assert.match(reason, new RegExp(DEPLOY_GH_TOKEN_ENV_KEY));
});

test("an unknown branch override is refused before token/API use", async () => {
  const result = await dispatchTestDeployWorkflow(
    request({ branch: "feature/unknown" }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun,
    () => {
      throw new Error("readTip must not be called");
    },
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "target");
  assert.match(
    result.kind === "blocked" ? result.reason : "",
    /غير مصرح/,
  );
});

test("remote tip failing read-only (ls-remote AND API) is blocked at source and never pushes", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun, // the API fallback throwing counts as an API failure
    async () => ({
      tip: null,
      reason: "قراءة فقط فشلت.",
    }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /push/);
});

test("ls-remote failure falls back to a read-only API tip query and dispatches when it matches", async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      calls.push({
        url: String(url),
        method: (init?.method ?? "GET").toUpperCase(),
      });
      const u = String(url);
      if (u.includes("/branches/")) {
        // read-only branch tip API: the tip MATCHES the approved commit
        return {
          status: 200,
          json: async () => ({ commit: { sha: COMMIT } }),
        } as Response;
      }
      if (u.includes("/runs")) {
        // read-only duplicate-guard probe: nothing running → proceed
        return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
      }
      // the dispatch itself
      return { status: 204 } as Response;
    },
    async () => ({ tip: null, reason: "لا remote محلي." }),
  );

  assert.equal(result.kind, "accepted");
  // Order: read-only GET tip → read-only GET runs (dup guard) → POST dispatch.
  assert.equal(calls.length, 3);
  assert.equal(calls[0].method, "GET");
  assert.match(calls[0].url, /\/repos\/modii1\/rwqan\/branches\/test%2Funified-gateway-ui-only$/);
  assert.equal(calls[1].method, "GET");
  assert.match(calls[1].url, /\/runs[?/]/);
  assert.equal(calls[2].method, "POST");
  assert.match(calls[2].url, /\/dispatches$/);
});

test("API fallback tip mismatch is refused and NO dispatch POST is ever sent", async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      calls.push({ url: String(url), method: (init?.method ?? "GET").toUpperCase() });
      if ((init?.method ?? "GET").toUpperCase() === "GET") {
        return {
          status: 200,
          json: async () => ({ commit: { sha: "b".repeat(40) } }),
        } as Response;
      }
      throw new Error("dispatch POST must not be called after a tip mismatch");
    },
    async () => ({ tip: null, reason: "لا remote محلي." }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /لا يطابق الـSHA المعتمد/);
  assert.equal(calls.length, 1, "only the read-only GET may have run");
});

test("API fallback 404 produces a clear 'branch missing' reason", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async () => ({ status: 404, json: async () => ({}) } as Response),
    async () => ({ tip: null, reason: "لا remote محلي." }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /الفرع غير موجود|رفعه|push/);
});

test("remote tip different from the approved commit is refused", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun,
    async () => ({ tip: OTHER_COMMIT.toLowerCase() }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  const reason = result.kind === "blocked" ? result.reason : "";
  assert.match(reason, /bbbbbb/);
  assert.match(reason, /aaaaaa/);
});

test("OLD accepts a newer main tip when the approved app SHA is an ancestor", async () => {
  const newerTip = "c".repeat(40);
  const calls: Array<{ url: string; method: string }> = [];
  const result = await dispatchTestDeployWorkflow(
    request({
      branch: "main",
      source: "OLD",
      commit: TEST_PUBLISH_APPROVED_OLD_SHA,
      expectedSha: TEST_PUBLISH_APPROVED_OLD_SHA,
    }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      calls.push({ url: String(url), method: (init?.method ?? "GET").toUpperCase() });
      const u = String(url);
      if (u.includes("/compare/")) {
        return { status: 200, json: async () => ({ status: "ahead" }) } as Response;
      }
      if (u.includes("/runs")) {
        return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
      }
      return { status: 204 } as Response;
    },
    async () => ({ tip: newerTip }),
  );

  assert.equal(result.kind, "accepted");
  assert.equal(result.kind === "accepted" ? result.branch : null, "main");
  // The recorded source is the approved APPLICATION SHA, not the newer tip.
  assert.equal(
    result.kind === "accepted" ? result.commit : null,
    TEST_PUBLISH_APPROVED_OLD_SHA,
  );
  assert.ok(calls.some((call) => call.method === "POST"));
});

test("OLD refuses when the approved app SHA is not part of the branch (diverged)", async () => {
  let dispatched = 0;
  const result = await dispatchTestDeployWorkflow(
    request({
      branch: "main",
      source: "OLD",
      commit: TEST_PUBLISH_APPROVED_OLD_SHA,
      expectedSha: TEST_PUBLISH_APPROVED_OLD_SHA,
    }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      if ((init?.method ?? "GET").toUpperCase() === "POST") dispatched += 1;
      if (String(url).includes("/compare/")) {
        return { status: 200, json: async () => ({ status: "diverged" }) } as Response;
      }
      return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
    },
    async () => ({ tip: "c".repeat(40) }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.equal(dispatched, 0);
});

test("OLD refuses when ancestry cannot be proven (fail closed)", async () => {
  let dispatched = 0;
  const result = await dispatchTestDeployWorkflow(
    request({
      branch: "main",
      source: "OLD",
      commit: TEST_PUBLISH_APPROVED_OLD_SHA,
      expectedSha: TEST_PUBLISH_APPROVED_OLD_SHA,
    }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      if ((init?.method ?? "GET").toUpperCase() === "POST") dispatched += 1;
      return { status: 404, json: async () => ({}) } as Response;
    },
    async () => ({ tip: "c".repeat(40) }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.equal(dispatched, 0);
});

test("OLD snapshot pins the approved app SHA even when main's tip is newer", async () => {
  const newerTip = "c".repeat(40);
  const snapshot = await readTestSourceSnapshot(
    "OLD",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url) => {
      if (String(url).includes("/compare/")) {
        return { status: 200, json: async () => ({ status: "ahead" }) } as Response;
      }
      return { status: 404, json: async () => ({}) } as Response;
    },
    async () => ({ tip: newerTip }),
    process.cwd(),
  );

  assert.equal(snapshot.sha, TEST_PUBLISH_APPROVED_OLD_SHA);
  assert.equal(snapshot.branchTipSha, newerTip);
  assert.equal(snapshot.matchesApproved, true);
  assert.equal(snapshot.design, "old");
  assert.equal(snapshot.available, true);
});

test("OLD snapshot refuses an approved SHA that is not on main", async () => {
  const newerTip = "c".repeat(40);
  const snapshot = await readTestSourceSnapshot(
    "OLD",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url) => {
      if (String(url).includes("/compare/")) {
        return { status: 200, json: async () => ({ status: "diverged" }) } as Response;
      }
      return { status: 404, json: async () => ({}) } as Response;
    },
    async () => ({ tip: newerTip }),
    process.cwd(),
  );

  assert.equal(snapshot.sha, TEST_PUBLISH_APPROVED_OLD_SHA);
  assert.equal(snapshot.matchesApproved, false);
  assert.ok(snapshot.reason);
});

test("successful dispatch (204) returns accepted with non-secret fields", async () => {
  let captured: { url: string | URL | Request; init: RequestInit } | null = null;
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      captured = { url, init: init ?? {} };
      return { status: 204 } as Response;
    },
    async () => ({ tip: COMMIT.toLowerCase() }),
  );

  // TypeScript cannot track the assignment inside the callback — re-read the
  // captured value through an explicit typed alias before asserting on it.
  const call = captured as unknown as { url: string | URL | Request; init: RequestInit } | null;
  assert.ok(call);
  assert.match(
    String(call.url),
    /https:\/\/api\.github\.com\/repos\/modii1\/rwqan\/actions\/workflows\/deploy-test\.yml\/dispatches/,
  );
  const headers = new Headers(call.init.headers as HeadersInit);
  assert.equal(headers.get("Authorization"), `Bearer ${TOKEN}`);
  const body = JSON.parse(String(call.init.body)) as {
    ref?: string;
    inputs?: Record<string, string>;
  };
  assert.equal(body.ref, "test/unified-gateway-ui-only");
  assert.deepEqual(body.inputs, {
    source: "NEW",
    expected_sha: COMMIT.toLowerCase(),
  });

  assert.equal(result.kind, "accepted");
  if (result.kind === "accepted") {
    assert.equal(result.branch, "test/unified-gateway-ui-only");
    assert.match(result.actionsUrl, /actions\/workflows\/deploy-test\.yml$/);
    assert.ok(!result.detail.includes(TOKEN));
  }
});

test("403 response maps to a clear permission failure without echoing the body", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async () => ({ status: 403, text: async () => "raw body must never appear" } as Response),
    async () => ({ tip: COMMIT.toLowerCase() }),
  );

  assert.equal(result.kind, "failed");
  const reason = result.kind === "failed" ? result.reason : "";
  assert.match(reason, /403/);
  assert.ok(!reason.includes("raw body"));
  assert.ok(!reason.includes(TOKEN));
});

test("network error maps to a sanitized failure", async () => {
  const result = await dispatchTestDeployWorkflow(
    request(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async () => {
      throw new Error(`leaky ${TOKEN}`);
    },
    async () => ({ tip: COMMIT.toLowerCase() }),
  );

  assert.equal(result.kind, "failed");
  const reason = result.kind === "failed" ? result.reason : "";
  assert.ok(!reason.includes(TOKEN));
  assert.ok(!reason.includes("leaky"));
});

// ---------------- LIVE environment tests ----------------

test("LIVE missing token fails closed at stage auth without any API call", async () => {
  const result = await dispatchLiveDeployWorkflow(
    liveRequest(),
    {},
    fetchThatMustNotRun,
    () => {
      throw new Error("readTip must not be called without a token");
    },
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.stage, "auth");
  const reason = result.kind === "blocked" ? result.reason : "";
  assert.match(reason, /إعداد GitHub المطلوب غير متوفر/);
  assert.match(reason, new RegExp(DEPLOY_GH_TOKEN_ENV_KEY));
});

test("LIVE invalid branch override refuses before token/API use", async () => {
  const result = await dispatchLiveDeployWorkflow(
    liveRequest(),
    {
      [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN,
      [DEPLOY_GH_LIVE_BRANCH_ENV_KEY]: "bad branch/name",
    },
    fetchThatMustNotRun,
    () => {
      throw new Error("readTip must not be called");
    },
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.stage, "target");
  assert.match(result.kind === "blocked" ? result.reason : "", /DEPLOY_GITHUB_LIVE_BRANCH/);
});

test("LIVE dispatch accepted: read-only tip via API (ls-remote off), dup guard skipped (none running), then POST — the LIVE request carries NO commit", async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const result = await dispatchLiveDeployWorkflow(
    liveRequest(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      calls.push({
        url: String(url),
        method: (init?.method ?? "GET").toUpperCase(),
      });
      const u = String(url);
      if (u.includes("/branches/")) {
        return { status: 200, json: async () => ({ commit: { sha: COMMIT } }) } as Response;
      }
      if (u.includes("/runs")) {
        return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
      }
      return { status: 204 } as Response; // dispatch accepted
    },
    async () => ({ tip: null, reason: "ls-remote disabled" }),
  );

  assert.equal(result.kind, "accepted");
  assert.equal(result.branch, "main");
  // No commit comparison for LIVE: the deployed source is the branch tip.
  const postCall = calls.find((c) => c.method === "POST");
  assert.ok(postCall, "a dispatch POST must be sent");
  assert.match(postCall.url, /\/dispatches$/);
  assert.match(
    postCall.url,
    /\/repos\/modii1\/rwqan\/actions\/workflows\/deploy-live\.yml\/dispatches$/,
    "LIVE must dispatch only the official repository workflow",
  );
  assert.ok(
    !calls.some((c) => c.method === "POST" && String(c.url).includes("commit")),
    "LIVE dispatch body must not contain a commit",
  );
});

test("LIVE refuses legacy-repository and TEST-branch overrides before any API call", async () => {
  const overrides = [
    { DEPLOY_GITHUB_LIVE_REPOSITORY: "iheeb1/rwqan-sa" },
    { DEPLOY_GITHUB_LIVE_BRANCH: "test/unified-gateway-ui-only" },
    { DEPLOY_GITHUB_LIVE_WORKFLOW_FILE: "deploy-test.yml" },
    { DEPLOY_GITHUB_LIVE_REMOTE: "origin" },
  ];
  for (const override of overrides) {
    const result = await dispatchLiveDeployWorkflow(
      liveRequest(),
      { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN, ...override },
      fetchThatMustNotRun,
      () => {
        throw new Error("readTip must not be called for an invalid LIVE destination");
      },
    );
    assert.equal(result.kind, "blocked");
    assert.equal(result.kind === "blocked" ? result.stage : null, "target");
  }
});

test("LIVE dup-guard blocks dispatch when a run is already running", async () => {
  const calls: Array<string> = [];
  const result = await dispatchLiveDeployWorkflow(
    liveRequest(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      calls.push((init?.method ?? "GET").toUpperCase());
      const u = String(url);
      if (u.includes("/branches/")) {
        return { status: 200, json: async () => ({ commit: { sha: COMMIT } }) } as Response;
      }
      if (u.includes("/runs")) {
        return {
          status: 200,
          json: async () => ({
            workflow_runs: [
              {
                status: "in_progress",
                conclusion: null,
                html_url: "https://github.com/modii1/rwqan/actions/runs/9",
              },
            ],
          }),
        } as Response;
      }
      throw new Error("dispatch POST must never be sent while a run is in progress");
    },
    async () => ({ tip: null, reason: "ls-remote disabled" }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.stage, "target");
  assert.match(result.kind === "blocked" ? result.reason : "", /قيد التنفيذ/);
  assert.equal(calls.length, 2, "only the read-only GETs may have run");
});

test("LIVE blocked when the branch tip cannot be read at all", async () => {
  const result = await dispatchLiveDeployWorkflow(
    liveRequest(),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun,
    async () => ({ tip: null, reason: "remote unavailable" }),
  );

  assert.equal(result.kind, "blocked");
  assert.equal(result.stage, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /غير موجود|تعذّر|push/);
});

test("read status returns the real run state per environment (anonymous read for public repo)", async () => {
  resetDeployWorkflowStatusCache();
  const running = await readDeployWorkflowRunStatus(
    "TEST",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url) => {
      const u = String(url);
      if (u.includes("/branches/")) {
        return { status: 200, json: async () => ({ commit: { sha: COMMIT } }) } as Response;
      }
      return {
        status: 200,
        json: async () => ({
          workflow_runs: [{ status: "in_progress", conclusion: null, head_sha: COMMIT }],
        }),
      } as Response;
    },
  );
  assert.equal(running.state, "running");
  assert.equal(running.headSha, COMMIT.toLowerCase());

  resetDeployWorkflowStatusCache();
  const anonymous = await readDeployWorkflowRunStatus("LIVE", {}, async (url, init) => {
    const u = String(url);
    const headers = new Headers(init?.headers as HeadersInit);
    assert.equal(headers.get("Authorization"), null, "anonymous read must not send a token");
    if (u.includes("/jobs")) {
      return {
        status: 200,
        json: async () => ({
          jobs: [{ name: "deploy", steps: [{ name: "Create rollout", conclusion: "success" }] }],
        }),
      } as Response;
    }
    return {
      status: 200,
      json: async () => ({
        workflow_runs: [
          {
            id: 7001,
            status: "completed",
            conclusion: "success",
            head_sha: COMMIT,
            html_url: "https://github.com/modii1/rwqan/actions/runs/7001",
          },
        ],
      }),
    } as Response;
  });
  assert.equal(anonymous.state, "success");
  assert.equal(anonymous.rolloutVerified, true);
});

test("an unreadable GitHub status returns a reason, never a fake success", async () => {
  resetDeployWorkflowStatusCache();
  const denied = await readDeployWorkflowRunStatus(
    "TEST",
    {},
    async () => ({ status: 403, json: async () => ({}) } as Response),
  );
  assert.equal(denied.state, "unknown");
  assert.equal(denied.rolloutVerified, false);
  assert.ok(denied.reason && denied.reason.includes("GitHub"));
});

test("a failed run exposes the failed job/step as its reason", async () => {
  resetDeployWorkflowStatusCache();
  const failed = await readDeployWorkflowRunStatus("TEST", {}, async (url) => {
    const u = String(url);
    if (u.includes("/jobs")) {
      return {
        status: 200,
        json: async () => ({
          jobs: [
            {
              name: "deploy-test",
              steps: [
                { name: "Create App Hosting TEST rollout", conclusion: "failure" },
              ],
            },
          ],
        }),
      } as Response;
    }
    return {
      status: 200,
      json: async () => ({
        workflow_runs: [
          {
            id: 7002,
            status: "completed",
            conclusion: "failure",
            head_sha: COMMIT,
            html_url: "https://github.com/modii1/rwqan/actions/runs/7002",
          },
        ],
      }),
    } as Response;
  });
  assert.equal(failed.state, "failed");
  assert.match(failed.failureReason ?? "", /deploy-test/);
  assert.match(failed.failureReason ?? "", /rollout/);
  assert.equal(failed.rolloutVerified, false);
});

// ---------------- TEST/LIVE separation + rollout verification ----------------

test("TEST refuses any source/branch mismatch", async () => {
  const cases: GhWorkflowDispatchRequest[] = [
    request({ branch: "main", source: "NEW" }),
    request({ branch: "test/unified-gateway-ui-only", source: "OLD" }),
  ];
  for (const req of cases) {
    const result = await dispatchTestDeployWorkflow(
      req,
      { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
      fetchThatMustNotRun,
      () => {
        throw new Error("readTip must not be called when the pair is refused");
      },
    );
    assert.equal(result.kind, "blocked");
    assert.equal(result.kind === "blocked" ? result.stage : null, "target");
  }
});

test("TEST refuses a missing or invalid expected SHA", async () => {
  for (const bad of ["", "abc", COMMIT.slice(0, 7)]) {
    const result = await dispatchTestDeployWorkflow(
      request({ expectedSha: bad }),
      { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
      fetchThatMustNotRun,
      () => {
        throw new Error("readTip must not be called for an invalid SHA");
      },
    );
    assert.equal(result.kind, "blocked");
    assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  }
});

function runStateFetch(
  options: {
    runId: number;
    rolloutConclusion: string;
    includeJobs?: boolean;
  },
) {
  return async (url: string | URL | Request): Promise<Response> => {
    const u = String(url);
    if (u.includes("/jobs")) {
      if (options.includeJobs === false) {
        return { status: 500, json: async () => ({}) } as Response;
      }
      return {
        status: 200,
        json: async () => ({
          jobs: [
            {
              steps: [
                { name: "Check out repository", conclusion: "success" },
                {
                  name: "Create App Hosting TEST rollout",
                  conclusion: options.rolloutConclusion,
                },
              ],
            },
          ],
        }),
      } as Response;
    }
    return {
      status: 200,
      json: async () => ({
        workflow_runs: [
          {
            id: options.runId,
            status: "completed",
            conclusion: "success",
            html_url: `https://github.com/modii1/rwqan/actions/runs/${options.runId}`,
            head_sha: COMMIT,
          },
        ],
      }),
    } as Response;
  };
}

test("LIVE design dispatch OLD targets main with exact source/SHA inputs", async () => {
  const calls: Array<{ url: string; body: unknown }> = [];
  const result = await dispatchLiveDesignDeployWorkflow(
    liveDesignRequest({ source: "OLD", expectedSha: COMMIT }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    liveDispatchFetch(calls),
    async () => ({ tip: COMMIT }),
  );
  assert.equal(result.kind, "accepted");
  assert.equal(result.kind === "accepted" ? result.branch : null, "main");
  const dispatchCall = calls.find((call) => call.url.includes("/dispatches"));
  assert.ok(dispatchCall);
  assert.deepEqual(dispatchCall?.body, {
    ref: "main",
    inputs: { source: "OLD", expected_sha: COMMIT },
  });
});

test("LIVE design dispatch NEW targets the NEW branch with exact source/SHA inputs", async () => {
  const calls: Array<{ url: string; body: unknown }> = [];
  const result = await dispatchLiveDesignDeployWorkflow(
    liveDesignRequest({ source: "NEW", expectedSha: COMMIT }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    liveDispatchFetch(calls),
    async () => ({ tip: COMMIT }),
  );
  assert.equal(result.kind, "accepted");
  assert.equal(
    result.kind === "accepted" ? result.branch : null,
    "test/unified-gateway-ui-only",
  );
  const dispatchCall = calls.find((call) => call.url.includes("/dispatches"));
  assert.ok(dispatchCall);
  assert.deepEqual(dispatchCall?.body, {
    ref: "test/unified-gateway-ui-only",
    inputs: { source: "NEW", expected_sha: COMMIT },
  });
});

test("LIVE design dispatch refuses a SHA that is not the NEW branch tip", async () => {
  const result = await dispatchLiveDesignDeployWorkflow(
    liveDesignRequest({ source: "NEW", expectedSha: COMMIT }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun,
    async () => ({ tip: OTHER_COMMIT }),
  );
  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
});

test("TEST dispatch refuses source NEW on the OLD design branch", async () => {
  const result = await dispatchTestDeployWorkflow(
    request({ branch: "test/old-design", source: "NEW", expectedSha: COMMIT }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fetchThatMustNotRun,
    () => {
      throw new Error("readTip must not be called");
    },
  );
  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "target");
});

test("TEST dispatch permits the dedicated OLD design branch with source OLD", async () => {
  const calls: Array<{ url: string; body: unknown }> = [];
  const result = await dispatchTestDeployWorkflow(
    request({ branch: "test/old-design", source: "OLD", expectedSha: COMMIT }),
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    async (url, init) => {
      const u = String(url);
      calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (u.includes("/runs")) {
        return { status: 200, json: async () => ({ workflow_runs: [] }) } as Response;
      }
      return { status: 204 } as Response;
    },
    async () => ({ tip: COMMIT }),
  );
  assert.equal(result.kind, "accepted");
  const dispatchCall = calls.find((call) => call.url.includes("/dispatches"));
  assert.ok(dispatchCall);
  assert.deepEqual(dispatchCall?.body, {
    ref: "test/old-design",
    inputs: { source: "OLD", expected_sha: COMMIT },
  });
});

test("a green run is only 'verified' when the rollout step itself succeeded", async () => {
  const ok = await readDeployWorkflowRunStatus(
    "TEST",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    runStateFetch({ runId: 9001, rolloutConclusion: "success" }),
  );
  assert.equal(ok.state, "success");
  assert.equal(ok.runId, 9001);
  assert.equal(ok.rolloutStep, "success");
  assert.equal(ok.rolloutVerified, true);
  assert.equal(ok.headSha, COMMIT.toLowerCase());

  const failedStep = await readDeployWorkflowRunStatus(
    "TEST",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    runStateFetch({ runId: 9002, rolloutConclusion: "failure" }),
  );
  assert.equal(failedStep.state, "success", "the overall run is still green");
  assert.equal(failedStep.rolloutStep, "failed");
  assert.equal(failedStep.rolloutVerified, false, "a failed rollout step is NOT a deployment");

  const skipped = await readDeployWorkflowRunStatus(
    "TEST",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    runStateFetch({ runId: 9003, rolloutConclusion: "skipped" }),
  );
  assert.equal(skipped.rolloutStep, "not_run");
  assert.equal(skipped.rolloutVerified, false);
});

test("a green run is never 'verified' when the jobs probe fails", async () => {
  const result = await readDeployWorkflowRunStatus(
    "TEST",
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    runStateFetch({ runId: 9004, rolloutConclusion: "success", includeJobs: false }),
  );
  assert.equal(result.state, "success");
  assert.equal(result.rolloutStep, "unknown");
  assert.equal(result.rolloutVerified, false, "unknown verification must fail closed");
});
