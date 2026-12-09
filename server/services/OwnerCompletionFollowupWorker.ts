import { shouldStartScheduledBackgroundWork } from "../config/schedulerStartup";
import { ownerCompletionFollowupService } from "./OwnerCompletionFollowupService";

export const OWNER_FOLLOWUP_WORKER_OPT_IN =
  "ENABLE_OWNER_FOLLOWUP_WORKER_IN_DEVELOPMENT";

export async function runOwnerCompletionFollowupWorker(
  now = new Date(),
): Promise<Awaited<ReturnType<typeof ownerCompletionFollowupService.run>>> {
  return ownerCompletionFollowupService.run(now);
}

export function startOwnerCompletionFollowupWorker(): void {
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
