import { z } from "zod";

/**
 * Editable Terms & Conditions page.
 *
 * This is deliberately a single page model, not a generic CMS. Draft and
 * published content are stored side by side so a visitor can never see an
 * unpublished edit.
 */

export const legalTermsSectionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20_000),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000),
});

export type LegalTermsSection = z.infer<typeof legalTermsSectionSchema>;

export const legalTermsContentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  intro: z.string().trim().max(5_000).default(""),
  sections: z.array(legalTermsSectionSchema).max(100).default([]),
  isVisible: z.boolean().default(true),
});

export type LegalTermsContent = z.infer<typeof legalTermsContentSchema>;

export const legalTermsDraftInputSchema = legalTermsContentSchema.extend({
  updatedByLabel: z.string().trim().max(200).optional(),
});

export type LegalTermsDraftInput = z.infer<typeof legalTermsDraftInputSchema>;

export const legalTermsPublishedSchema = legalTermsContentSchema.extend({
  publishedAt: z.string().datetime(),
  publishedByLabel: z.string().trim().max(200).optional(),
});

export type LegalTermsPublished = z.infer<typeof legalTermsPublishedSchema>;

export const legalTermsDocumentSchema = z.object({
  slug: z.literal("terms"),
  draft: legalTermsContentSchema.extend({
    updatedAt: z.string().datetime().nullable(),
    updatedByLabel: z.string().trim().max(200).optional(),
  }),
  published: legalTermsPublishedSchema.nullable().default(null),
  updatedAt: z.string().datetime().nullable(),
  updatedBy: z.string().trim().max(200).optional(),
});

export type LegalTermsDocument = z.infer<typeof legalTermsDocumentSchema>;

export const DEFAULT_LEGAL_TERMS_TITLE = "الشروط والأحكام";

export function createEmptyLegalTermsDraft(): LegalTermsContent & {
  updatedAt: null;
} {
  return {
    title: DEFAULT_LEGAL_TERMS_TITLE,
    intro: "",
    sections: [],
    isVisible: true,
    updatedAt: null,
  };
}

/** Only visible sections, in their configured order. */
export function visibleLegalTermsSections(
  sections: LegalTermsSection[],
): LegalTermsSection[] {
  return [...sections]
    .filter((section) => section.isVisible)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}
