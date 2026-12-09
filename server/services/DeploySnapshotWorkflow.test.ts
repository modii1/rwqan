import assert from "node:assert/strict";
import test from "node:test";

import {
  DEPLOY_GH_TOKEN_ENV_KEY,
  dispatchSnapshotDeployWorkflow,
  resetDeployWorkflowStatusCache,
} from "./DeployGhWorkflowService";
import { snapshotTagFor, testedTagFor } from "../config/testPublishSources";

const COMMIT = "c".repeat(40);
const OTHER = "d".repeat(40);
const TOKEN = "ghs_test-token-value-000000000000000000000";

interface FakeRemote {
  snapshotTags: Map<string, string>;
  testedTags: Map<string, string>;
  dispatched: Array<{ url: string; body: Record<string, unknown> }>;
  running?: boolean;
  annotatedTested?: boolean;
}

function remote(): FakeRemote {
  return {
    snapshotTags: new Map(),
    testedTags: new Map(),
    dispatched: [],
    running: false,
    annotatedTested: false,
  };
}

function fakeFetch(state: FakeRemote): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "GET" && u.includes("/git/tags/")) {
      return {
        status: 200,
        json: async () => ({ object: { type: "commit", sha: COMMIT } }),
      } as Response;
    }
    if (method === "GET" && u.includes("/git/ref/tags/")) {
      const encoded = u.split("/git/ref/tags/")[1] ?? "";
      const tag = decodeURIComponent(encoded);
      const map = tag.startsWith("rwqan-tested/")
        ? state.testedTags
        : state.snapshotTags;
      const sha = map.get(tag);
      if (!sha) {
        return { status: 404, json: async () => ({}) } as Response;
      }
      if (tag.startsWith("rwqan-tested/") && state.annotatedTested) {
        return {
          status: 200,
          json: async () => ({ object: { type: "tag", sha: "e".repeat(40) } }),
        } as Response;
      }
      return {
        status: 200,
        json: async () => ({ object: { type: "commit", sha } }),
      } as Response;
    }
    if (method === "GET" && u.includes("/actions/workflows/")) {
      return {
        status: 200,
        json: async () => ({
          workflow_runs: state.running
            ? [{ id: 1, status: "in_progress", head_sha: COMMIT }]
            : [],
        }),
      } as Response;
    }
    if (method === "POST") {
      state.dispatched.push({
        url: u,
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      });
      return { status: 204 } as Response;
    }
    throw new Error(`unexpected request: ${method} ${u}`);
  }) as typeof fetch;
}

test("missing snapshot tag blocks TEST before any dispatch", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "TEST", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /Snapshot/);
  assert.equal(state.dispatched.length, 0);
});

test("LIVE refuses an untested snapshot and never dispatches", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "LIVE", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "blocked");
  assert.equal(result.kind === "blocked" ? result.stage : null, "source");
  assert.match(result.kind === "blocked" ? result.reason : "", /TEST/);
  assert.equal(state.dispatched.length, 0);
});

test("TEST and LIVE dispatch the exact same tested snapshot SHA", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  state.testedTags.set(testedTagFor("OLD", COMMIT), COMMIT);

  const testResult = await dispatchSnapshotDeployWorkflow(
    { environment: "TEST", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  const liveResult = await dispatchSnapshotDeployWorkflow(
    { environment: "LIVE", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );

  assert.equal(testResult.kind, "accepted");
  assert.equal(liveResult.kind, "accepted");
  assert.equal(testResult.kind === "accepted" ? testResult.commit : null, COMMIT);
  assert.equal(liveResult.kind === "accepted" ? liveResult.commit : null, COMMIT);
  assert.equal(testResult.kind === "accepted" ? testResult.branch : null, "test/old-design");
  assert.equal(liveResult.kind === "accepted" ? liveResult.branch : null, "main");
  assert.equal(state.dispatched.length, 2);
  assert.deepEqual(state.dispatched[0]?.body.inputs, {
    source: "OLD",
    expected_sha: COMMIT,
  });
  assert.deepEqual(state.dispatched[1]?.body.inputs, {
    source: "OLD",
    expected_sha: COMMIT,
  });
});

test("OLD snapshot cannot be dispatched as NEW", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "TEST", source: "NEW", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "blocked");
  assert.match(result.kind === "blocked" ? result.reason : "", /Snapshot|NEW/);
  assert.equal(state.dispatched.length, 0);
});

test("an older SHA is never accepted just because it existed before", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "LIVE", source: "OLD", expectedSha: OTHER, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "blocked");
  assert.equal(state.dispatched.length, 0);
});

test("a running TEST workflow blocks a second dispatch without sending POST", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  state.running = true;
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "TEST", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "blocked");
  assert.match(result.kind === "blocked" ? result.reason : "", /قيد التنفيذ/);
  assert.equal(state.dispatched.length, 0);
});

test("an annotated TEST evidence tag is dereferenced to its commit", async () => {
  resetDeployWorkflowStatusCache();
  const state = remote();
  state.snapshotTags.set(snapshotTagFor("OLD", COMMIT), COMMIT);
  state.testedTags.set(testedTagFor("OLD", COMMIT), COMMIT);
  state.annotatedTested = true;
  const result = await dispatchSnapshotDeployWorkflow(
    { environment: "LIVE", source: "OLD", expectedSha: COMMIT, cwd: "/repo" },
    { [DEPLOY_GH_TOKEN_ENV_KEY]: TOKEN },
    fakeFetch(state),
  );
  assert.equal(result.kind, "accepted");
  assert.equal(state.dispatched.length, 1);
});

test("workflow files require snapshot and TEST evidence tags", async () => {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const root = process.cwd();
  const testWorkflow = await fs.readFile(
    path.join(root, ".github", "workflows", "deploy-test.yml"),
    "utf8",
  );
  const liveWorkflow = await fs.readFile(
    path.join(root, ".github", "workflows", "deploy-live.yml"),
    "utf8",
  );
  assert.match(testWorkflow, /rwqan-snapshot\/\$\{SOURCE\}\/\$\{EXPECTED\}/);
  assert.match(testWorkflow, /rwqan-tested\/\$\{SOURCE\}\/\$\{EXPECTED\}/);
  assert.match(testWorkflow, /git-commit \$\{\{ steps\.approval\.outputs\.commit \}\}/);
  assert.match(testWorkflow, /contents: write/);
  // TEST evidence must follow the real create/build wait + URL smoke checks.
  assert.match(testWorkflow, /Verify TEST publish configuration/);
  assert.match(testWorkflow, /apphosting\[0\]\.backendId/);
  assert.match(testWorkflow, /TEST_BACKEND_ID: rwqan-backend/);
  assert.match(testWorkflow, /Create App Hosting TEST rollout/);
  assert.match(testWorkflow, /App Hosting completed the build and rollout/);
  assert.match(testWorkflow, /test-rollout-verified/);
  assert.match(testWorkflow, /Probe the TEST app URL/);
  assert.match(testWorkflow, /Smoke-test the new TEST features/);
  assert.match(testWorkflow, /api\/site-settings/);
  assert.match(testWorkflow, /git .*tag -a/);
  assert.match(testWorkflow, /RWQAN-TEST-VERIFIED/);
  const recordIndex = testWorkflow.indexOf("Record TEST-verified snapshot");
  const smokeIndex = testWorkflow.indexOf("Smoke-test the new TEST features");
  assert.equal(recordIndex > smokeIndex && smokeIndex > 0, true);

  assert.match(liveWorkflow, /rwqan-snapshot\/\$\{SOURCE\}\/\$\{EXPECTED\}/);
  assert.match(liveWorkflow, /rwqan-tested\/\$\{SOURCE\}\/\$\{EXPECTED\}/);
  assert.match(liveWorkflow, /git-commit \$\{\{ steps\.approval\.outputs\.commit \}\}/);
  assert.match(liveWorkflow, /environment: live/);
  // LIVE must refuse unless TEST is actually serving the approved SHA and the
  // evidence tag is an annotated, marker-bearing verification tag.
  assert.match(liveWorkflow, /Verify TEST currently serves the approved snapshot/);
  assert.match(liveWorkflow, /source\.codebase\.hash/);
  assert.match(liveWorkflow, /TEST_BACKEND_ID: rwqan-backend/);
  assert.match(liveWorkflow, /cat-file -t/);
  assert.match(liveWorkflow, /RWQAN-TEST-VERIFIED/);
});
