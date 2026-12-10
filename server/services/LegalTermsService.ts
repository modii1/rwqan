import { activeFirestore as db } from "../config/dataEnvironment";
import {
  createEmptyLegalTermsDraft,
  legalTermsContentSchema,
  legalTermsDraftInputSchema,
  legalTermsPublishedSchema,
  visibleLegalTermsSections,
  type LegalTermsContent,
  type LegalTermsDraftInput,
  type LegalTermsPublished,
} from "../../shared/legalTerms";

const SETTINGS_COLLECTION = "settings";
const TERMS_DOCUMENT = "legal_terms";

export class LegalTermsError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "LegalTermsError";
    this.code = code;
    this.status = status;
  }
}

export interface LegalTermsAdminView {
  draft: LegalTermsContent & {
    updatedAt: string | null;
    updatedByLabel?: string;
  };
  published: LegalTermsPublished | null;
}

export interface PublicLegalTerms {
  title: string;
  intro: string;
  sections: LegalTermsContent["sections"];
  publishedAt: string;
}

function isoNow(): string {
  return new Date().toISOString();
}

function safeContent(value: unknown): LegalTermsContent | null {
  const parsed = legalTermsContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function safePublished(value: unknown): LegalTermsPublished | null {
  const parsed = legalTermsPublishedSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export class LegalTermsService {
  private documentRef() {
    return db.collection(SETTINGS_COLLECTION).doc(TERMS_DOCUMENT);
  }

  async getAdminView(): Promise<LegalTermsAdminView> {
    const snapshot = await this.documentRef().get();
    const data = snapshot.exists ? (snapshot.data() as Record<string, any>) : null;
    const draft = safeContent(data?.draft) ?? createEmptyLegalTermsDraft();
    const published = safePublished(data?.published);
    return {
      draft: {
        ...draft,
        updatedAt:
          typeof data?.draft?.updatedAt === "string"
            ? data.draft.updatedAt
            : null,
        updatedByLabel:
          typeof data?.draft?.updatedByLabel === "string"
            ? data.draft.updatedByLabel
            : undefined,
      },
      published,
    };
  }

  async getPublicTerms(): Promise<PublicLegalTerms | null> {
    const { published } = await this.getAdminView();
    if (!published || !published.isVisible) return null;
    const sections = visibleLegalTermsSections(published.sections);
    if (!published.intro.trim() && sections.length === 0) return null;
    return {
      title: published.title,
      intro: published.intro,
      sections,
      publishedAt: published.publishedAt,
    };
  }

  async getStatus(): Promise<{
    visible: boolean;
    publishedAt: string | null;
  }> {
    const { published } = await this.getAdminView();
    const visible = Boolean(
      published?.isVisible &&
        (published.intro.trim().length > 0 ||
          visibleLegalTermsSections(published.sections).length > 0),
    );
    return {
      visible,
      publishedAt: visible ? published?.publishedAt ?? null : null,
    };
  }

  async saveDraft(
    input: unknown,
    adminId: string,
    adminLabel?: string,
  ): Promise<LegalTermsAdminView> {
    const parsed: LegalTermsDraftInput = legalTermsDraftInputSchema.parse(input);
    const current = await this.getAdminView();
    const now = isoNow();
    const draft = {
      title: parsed.title,
      intro: parsed.intro,
      sections: parsed.sections,
      isVisible: parsed.isVisible,
      updatedAt: now,
      updatedByLabel: parsed.updatedByLabel || current.draft.updatedByLabel,
    };
    await this.documentRef().set(
      {
        slug: "terms",
        draft,
        published: current.published,
        updatedAt: now,
        updatedBy: adminId,
      },
      { merge: true },
    );
    return { draft, published: current.published };
  }

  async publish(
    adminId: string,
    adminLabel?: string,
  ): Promise<LegalTermsAdminView> {
    const current = await this.getAdminView();
    const visibleSections = current.draft.sections.filter(
      (section) => section.isVisible,
    );
    if (!current.draft.intro.trim() && visibleSections.length === 0) {
      throw new LegalTermsError(
        "TERMS_EMPTY",
        400,
        "أضف مقدمة أو قسمًا ظاهرًا واحدًا على الأقل قبل النشر.",
      );
    }
    const now = isoNow();
    const published: LegalTermsPublished = {
      title: current.draft.title,
      intro: current.draft.intro,
      sections: current.draft.sections,
      isVisible: current.draft.isVisible,
      publishedAt: now,
      publishedByLabel:
        current.draft.updatedByLabel || adminLabel || "الإدارة",
    };
    await this.documentRef().set(
      {
        slug: "terms",
        published,
        updatedAt: now,
        updatedBy: adminId,
      },
      { merge: true },
    );
    return { draft: current.draft, published };
  }

  async unpublish(adminId: string): Promise<LegalTermsAdminView> {
    const current = await this.getAdminView();
    const now = isoNow();
    await this.documentRef().set(
      {
        slug: "terms",
        published: null,
        updatedAt: now,
        updatedBy: adminId,
      },
      { merge: true },
    );
    return { draft: current.draft, published: null };
  }

  preview(input: unknown): PublicLegalTerms {
    const parsed = legalTermsDraftInputSchema.parse(input);
    const sections = visibleLegalTermsSections(parsed.sections);
    return {
      title: parsed.title,
      intro: parsed.intro,
      sections,
      publishedAt: isoNow(),
    };
  }
}

export const legalTermsService = new LegalTermsService();
