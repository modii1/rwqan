import { activeFirestore as db } from "../config/dataEnvironment";
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_SCHEMA_VERSION,
  normalizeSiteFontId,
  normalizeSiteSettings,
  parseSiteSettings,
  type SiteSettings,
} from "../../shared/siteSettings";

const SETTINGS_COLLECTION = "settings";
const SITE_SETTINGS_DOCUMENT = "site_settings";
const PLATFORM_FONT_DOCUMENT = "platform_font";

export class SiteSettingsError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "SiteSettingsError";
    this.code = code;
    this.status = status;
  }
}

export interface SiteSettingsDraft extends SiteSettings {
  updatedAt: string | null;
  updatedByLabel?: string;
}

export interface SiteSettingsPublished extends SiteSettings {
  publishedAt: string;
  publishedByLabel?: string;
}

export interface SiteSettingsAdminView {
  draft: SiteSettingsDraft;
  published: SiteSettingsPublished | null;
}

export interface PublicSiteSettings {
  settings: SiteSettings;
  publishedAt: string | null;
}

function isoNow(): string {
  return new Date().toISOString();
}

/**
 * Validate and normalise a settings payload, preserving the existing defaults
 * for any missing field. Parsing failure is a hard error (never a silent save).
 */
function validateSettings(input: unknown): SiteSettings {
  try {
    return parseSiteSettings(input);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "إعدادات الموقع غير صالحة";
    throw new SiteSettingsError("SITE_SETTINGS_INVALID", 400, message);
  }
}

/** Never throws: used for public reads and stored payloads. */
function safeSettings(value: unknown): SiteSettings | null {
  if (!value || typeof value !== "object") return null;
  return normalizeSiteSettings(value);
}

function safePublished(value: unknown): SiteSettingsPublished | null {
  const settings = safeSettings(value);
  if (!settings) return null;
  const record = value as Record<string, unknown>;
  const publishedAt =
    typeof record.publishedAt === "string" ? record.publishedAt : null;
  if (!publishedAt) return null;
  return {
    ...settings,
    publishedAt,
    publishedByLabel:
      typeof record.publishedByLabel === "string"
        ? record.publishedByLabel
        : undefined,
  };
}

export class SiteSettingsService {
  private documentRef() {
    return db.collection(SETTINGS_COLLECTION).doc(SITE_SETTINGS_DOCUMENT);
  }

  private async readPlatformFontFallback(): Promise<SiteSettings> {
    try {
      const snapshot = await db
        .collection(SETTINGS_COLLECTION)
        .doc(PLATFORM_FONT_DOCUMENT)
        .get();
      const fontId = snapshot.exists ? snapshot.data()?.fontId : undefined;
      if (!fontId) return DEFAULT_SITE_SETTINGS;
      return {
        ...DEFAULT_SITE_SETTINGS,
        typography: {
          ...DEFAULT_SITE_SETTINGS.typography,
          arabicFont: normalizeSiteFontId(fontId),
        },
      };
    } catch {
      return DEFAULT_SITE_SETTINGS;
    }
  }

  async getAdminView(): Promise<SiteSettingsAdminView> {
    const snapshot = await this.documentRef().get();
    const data = snapshot.exists
      ? (snapshot.data() as Record<string, any>)
      : null;

    // First-run continuity: seed the draft from the legacy single font setting
    // (read-only). We never write to `settings/platform_font`.
    const draft =
      safeSettings(data?.draft) ?? (await this.readPlatformFontFallback());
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

  /**
   * Public read: only the published snapshot is exposed. When nothing has been
   * published yet we return the built-in defaults (identical to the current
   * design) so the public site always renders safely.
   */
  async getPublicSettings(): Promise<PublicSiteSettings> {
    try {
      const snapshot = await this.documentRef().get();
      if (!snapshot.exists) {
        return { settings: DEFAULT_SITE_SETTINGS, publishedAt: null };
      }
      const data = snapshot.data() as Record<string, unknown>;
      const published = safePublished(data?.published);
      if (!published) {
        return { settings: DEFAULT_SITE_SETTINGS, publishedAt: null };
      }
      return { settings: published, publishedAt: published.publishedAt };
    } catch {
      return { settings: DEFAULT_SITE_SETTINGS, publishedAt: null };
    }
  }

  async saveDraft(
    input: unknown,
    adminId: string,
    adminLabel?: string,
  ): Promise<SiteSettingsAdminView> {
    const settings = validateSettings(input);
    const current = await this.getAdminView();
    const now = isoNow();
    const draft: SiteSettingsDraft = {
      ...settings,
      updatedAt: now,
      updatedByLabel: adminLabel || current.draft.updatedByLabel,
    };

    await this.documentRef().set(
      {
        schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
        draft,
        // Preserve the published snapshot untouched: saving a draft must never
        // publish. If nothing was published we keep whatever is stored.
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
  ): Promise<SiteSettingsAdminView> {
    const current = await this.getAdminView();
    const now = isoNow();
    const { updatedAt, updatedByLabel, ...settings } = current.draft;
    const published: SiteSettingsPublished = {
      ...settings,
      publishedAt: now,
      publishedByLabel: updatedByLabel || adminLabel || "الإدارة",
    };

    await this.documentRef().set(
      {
        schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
        published,
        updatedAt: now,
        updatedBy: adminId,
        publishedAt: now,
        publishedBy: adminId,
      },
      { merge: true },
    );

    return { draft: current.draft, published };
  }

  /**
   * Restore the last published snapshot into the draft. This only copies into
   * the draft; it never re-publishes and never alters the published snapshot.
   */
  async restorePublished(
    adminId: string,
    adminLabel?: string,
  ): Promise<SiteSettingsAdminView> {
    const current = await this.getAdminView();
    if (!current.published) {
      throw new SiteSettingsError(
        "SITE_SETTINGS_NOT_PUBLISHED",
        409,
        "لا توجد نسخة منشورة لاستعادتها بعد.",
      );
    }
    const now = isoNow();
    const {
      publishedAt,
      publishedByLabel,
      ...settings
    } = current.published;
    const draft: SiteSettingsDraft = {
      ...settings,
      updatedAt: now,
      updatedByLabel: adminLabel || publishedByLabel || current.draft.updatedByLabel,
    };

    await this.documentRef().set(
      {
        schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
        draft,
        published: current.published,
        updatedAt: now,
        updatedBy: adminId,
      },
      { merge: true },
    );

    return { draft, published: current.published };
  }

  /** Validate a draft payload without persisting (used by the live preview). */
  preview(input: unknown): { settings: SiteSettings } {
    return { settings: validateSettings(input) };
  }
}

export const siteSettingsService = new SiteSettingsService();
