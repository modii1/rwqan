import { z } from "zod";

/**
 * Owner property-completion follow-up.
 *
 * Only NEW, incomplete properties are enrolled. The sequence starts at
 * `property.createdAt` and stops automatically as soon as the property becomes
 * complete. Payment, subscription, owner verification, property approval and
 * public visibility are deliberately NOT changed by this flow.
 */

export const OWNER_COMPLETION_FOLLOWUP_DAYS = [0, 2, 5, 8, 10] as const;

export type OwnerCompletionFollowupDay =
  (typeof OWNER_COMPLETION_FOLLOWUP_DAYS)[number];

export const ownerCompletionFollowupKindSchema = z.enum([
  "welcome",
  "day_2",
  "day_5",
  "day_8",
  "day_10",
  "manual",
]);

export type OwnerCompletionFollowupKind = z.infer<
  typeof ownerCompletionFollowupKindSchema
>;

export const ownerCompletionFollowupJobStatusSchema = z.enum([
  "pending",
  "claimed",
  "sent",
  "failed",
  "cancelled",
]);

export type OwnerCompletionFollowupJobStatus = z.infer<
  typeof ownerCompletionFollowupJobStatusSchema
>;

export const ownerCompletionFollowupSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /**
   * Properties created before this instant are never enrolled. This is the
   * guard that keeps old properties out of the sequence even if they are
   * incomplete.
   */
  activationDate: z.string().datetime().nullable().default(null),
  delaysDays: z
    .array(z.number().int().min(0).max(60))
    .default([...OWNER_COMPLETION_FOLLOWUP_DAYS]),
  dailyLimit: z.number().int().min(1).max(500).default(50),
  manualResendCooldownMinutes: z
    .number()
    .int()
    .min(1)
    .max(10_080)
    .default(60),
  /** Optional per-channel switch; `allNotifications` is also honoured. */
  enabledForOwners: z.boolean().default(true),
  updatedAt: z.string().datetime().nullable().default(null),
  updatedBy: z.string().trim().max(200).optional(),
});

export type OwnerCompletionFollowupSettings = z.infer<
  typeof ownerCompletionFollowupSettingsSchema
>;

export const ownerCompletionFollowupJobSchema = z.object({
  id: z.string().trim().min(1).max(200),
  propertyNumber: z.string().trim().min(1).max(80),
  ownerPhone: z.string().trim().max(40).default(""),
  kind: ownerCompletionFollowupKindSchema,
  dayOffset: z.number().int().min(0).max(60),
  scheduledAt: z.string().datetime(),
  status: ownerCompletionFollowupJobStatusSchema,
  attempts: z.number().int().min(0).default(0),
  leaseToken: z.string().nullable().default(null),
  leaseExpiresAt: z.string().datetime().nullable().default(null),
  claimedAt: z.string().datetime().nullable().default(null),
  sentAt: z.string().datetime().nullable().default(null),
  failedAt: z.string().datetime().nullable().default(null),
  cancelledAt: z.string().datetime().nullable().default(null),
  providerError: z.string().nullable().default(null),
  missingFields: z.array(z.string()).default([]),
  manualResend: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type OwnerCompletionFollowupJob = z.infer<
  typeof ownerCompletionFollowupJobSchema
>;

export const ownerCompletionFollowupSettingsInputSchema =
  ownerCompletionFollowupSettingsSchema.partial().extend({
    updatedBy: z.string().trim().max(200).optional(),
  });

export type OwnerCompletionFollowupSettingsInput = z.infer<
  typeof ownerCompletionFollowupSettingsInputSchema
>;

export function defaultOwnerCompletionFollowupSettings(): OwnerCompletionFollowupSettings {
  return ownerCompletionFollowupSettingsSchema.parse({});
}

export function ownerCompletionKindForDay(
  dayOffset: number,
): OwnerCompletionFollowupKind {
  switch (dayOffset) {
    case 0:
      return "welcome";
    case 2:
      return "day_2";
    case 5:
      return "day_5";
    case 8:
      return "day_8";
    case 10:
      return "day_10";
    default:
      return "manual";
  }
}

export function buildOwnerFollowupSchedule(
  createdAt: string,
  delaysDays: number[],
): Array<{
  kind: OwnerCompletionFollowupKind;
  dayOffset: number;
  scheduledAt: string;
}> {
  const base = Date.parse(createdAt);
  if (!Number.isFinite(base)) {
    throw new RangeError("property.createdAt is invalid");
  }
  return [...new Set(delaysDays)]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 60)
    .sort((a, b) => a - b)
    .map((dayOffset) => ({
      kind: ownerCompletionKindForDay(dayOffset),
      dayOffset,
      scheduledAt: new Date(base + dayOffset * 24 * 60 * 60 * 1_000).toISOString(),
    }));
}

export function buildOwnerFollowupMessage(input: {
  kind: OwnerCompletionFollowupKind;
  propertyName: string;
  propertyNumber: string;
  missingFields: string[];
  termsUrl: string;
}): string {
  const name = input.propertyName.trim() || input.propertyNumber;
  const missing =
    input.missingFields.length > 0
      ? input.missingFields.join("، ")
      : "لا توجد نواقص";
  const footer = `\n\nالشروط والأحكام: ${input.termsUrl}`;
  switch (input.kind) {
    case "welcome":
      return `مرحبًا بك في روقان.\nتم تسجيل العقار ${name} (${input.propertyNumber}) بنجاح.\nلإتاحته للعملاء، يرجى استكمال البيانات التالية:\n${missing}${footer}`;
    case "day_2":
      return `تذكير: العقار ${name} (${input.propertyNumber}) ما زال يحتاج إلى استكمال:\n${missing}${footer}`;
    case "day_5":
      return `متابعة: النواقص المتبقية للعقار ${name} (${input.propertyNumber}):\n${missing}${footer}`;
    case "day_8":
      return `تنبيه: يقترب انتهاء فترة استكمال بيانات العقار ${name} (${input.propertyNumber}).\nالمتبقي:\n${missing}${footer}`;
    case "day_10":
      return `انتهت فترة استكمال بيانات العقار ${name} (${input.propertyNumber}).\nيمكنك الدخول إلى حسابك واستكمال البيانات في أي وقت.\nالمتبقي:\n${missing}\n\nملاحظة: انتهاء الفترة لا يمنع الدخول أو التعديل، ولا يعني اعتماد العقار أو ظهوره للعامة.${footer}`;
    case "manual":
    default:
      return `متابعة يدوية للعقار ${name} (${input.propertyNumber}).\nالنواقص الحالية:\n${missing}${footer}`;
  }
}
