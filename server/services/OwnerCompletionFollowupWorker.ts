import { shouldStartScheduledBackgroundWork } from "../config/schedulerStartup";
import { ownerCompletionFollowupService } from "./OwnerCompletionFollowupService";

export const OWNER_FOLLOWUP_WORKER_OPT_IN =
  "ENABLE_OWNER_FOLLOWUP_WORKER_IN_DEVELOPMENT";
/**
 * Production safety gate: the owner follow-up worker must never start
 * automatically on a deployed backend. It stays off until an operator sets this
 * flag explicitly. This prevents a new TEST/LIVE build from messaging real
 * owners before the environment is intentionally enabled.
 */
export const OWNER_FOLLOWUP_WORKER_ENABLE = "OWNER_FOLLOWUP_WORKER_ENABLED";

export async function runOwnerCompletionFollowupWorker(
  now = new Date(),
): Promise<Awaited<ReturnType<typeof ownerCompletionFollowupService.run>>> {
  return ownerCompletionFollowupService.run(now);
}

export function startOwnerCompletionFollowupWorker(): void {
  if (
    process.env.NODE_ENV === "production" &&
    process.env[OWNER_FOLLOWUP_WORKER_ENABLE] !== "true"
  ) {
    console.log(
      "Owner completion follow-up worker is disabled until explicitly enabled (OWNER_FOLLOWUP_WORKER_ENABLED).",
    );
    return;
  }
  if (
    !shouldStartScheduledBackgroundWork(process.env, [
      OWNER_FOLLOWUP_WORKER_OPT_IN,
    ])
  ) {
    console.log(
      "Owner completion follow-up worker is disabled outside production (opt-in required).",
    );
    return;
  }
  const interval = Number(
    process.env.OWNER_FOLLOWUP_WORKER_INTERVAL_MS || 60_000,
  );
  const safeInterval = Number.isFinite(interval)
    ? Math.max(30_000, interval)
    : 60_000;
  const run = () => {
    runOwnerCompletionFollowupWorker().catch((error) =>
      console.error("Owner completion follow-up worker failed:", error),
    );
  };
  setTimeout(() => {
    run();
    setInterval(run, safeInterval);
  }, 15_000);
  console.log(
    `Owner completion follow-up worker started (every ${Math.round(
      safeInterval / 1000,
    )}s).`,
  );
}
