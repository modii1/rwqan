/**
 * TEST publish source policy (OLD / NEW) — single source of truth.
 *
 * These values are deliberately NOT derived from the local working tree, the
 * local branch, or the deployed runtime. OLD always deploys the pinned
 * application SHA below; the branch tip may legitimately be NEWER because it
 * contains the `deploy-test.yml` workflow definition (a separate commit from
 * the application code).
 */

export type TestPublishSource = "OLD" | "NEW";

/**
 * OLD application code lives on `main` (which is ALSO the LIVE source). To keep
 * OLD→TEST independent from LIVE, OLD TEST sync targets this dedicated branch
 * only — never `main`.
 */
export const TEST_PUBLISH_OLD_DESIGN_BRANCH = "test/old-design" as const;
/**
 * LEGACY/LIVE branch. Kept for the legacy publish path and the LIVE workflow
 * ref only; it is NOT the OLD snapshot source anymore. OLD snapshots are built
 * from `TEST_PUBLISH_OLD_DESIGN_BRANCH` (see DeploySnapshotService).
 */
export const TEST_PUBLISH_OLD_BRANCH = "main" as const;
export const TEST_PUBLISH_NEW_BRANCH = "test/unified-gateway-ui-only" as const;

/**
 * LEGACY ONLY — the old fast path pinned OLD to this static application SHA.
 * The design-aware deploy bar no longer uses it: TEST and LIVE now deploy an
 * immutable LOCAL snapshot tag. Kept exported because the legacy executor and
 * its tests still reference it; it must never be used by the snapshot path.
 *
 * @deprecated Use `rwqan-snapshot/<OLD|NEW>/<sha>` from DeploySnapshotService.
 */
export const TEST_PUBLISH_APPROVED_OLD_SHA =
  "15c60767c49b812f6f35e8c29245651cbd4fe3dd" as const;

/** Immutable, design-scoped snapshot tag: rwqan-snapshot/OLD/<full-sha>. */
export const SNAPSHOT_TAG_PREFIX = "rwqan-snapshot" as const;

/** Tag written by TEST only after its rollout succeeds. */
export const TESTED_TAG_PREFIX = "rwqan-tested" as const;

export function snapshotTagFor(source: TestPublishSource, sha: string): string {
  return `${SNAPSHOT_TAG_PREFIX}/${source}/${sha.trim().toLowerCase()}`;
}

export function testedTagFor(source: TestPublishSource, sha: string): string {
  return `${TESTED_TAG_PREFIX}/${source}/${sha.trim().toLowerCase()}`;
}

/** The canonical branch used by the LEGACY TEST publish path (OLD=main). */
export function testPublishBranch(source: TestPublishSource): string {
  return source === "OLD" ? TEST_PUBLISH_OLD_BRANCH : TEST_PUBLISH_NEW_BRANCH;
}

/**
 * Design-first branch mapping for the integrated TEST flow:
 *   OLD → test/old-design (never main, so LIVE source is untouched)
 *   NEW → test/unified-gateway-ui-only
 */
export function testDesignBranch(source: TestPublishSource): string {
  return source === "OLD"
    ? TEST_PUBLISH_OLD_DESIGN_BRANCH
    : TEST_PUBLISH_NEW_BRANCH;
}
