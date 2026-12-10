import { z } from "zod";

/**
 * RWQAN — central, publishable site settings.
 *
 * This model is intentionally independent from the NEW redesign marker file
 * `shared/platformFonts.ts`. It reuses the existing `settings` Firestore
 * collection and the draft/published pattern already used by legal terms.
 */

export const SITE_SETTINGS_SCHEMA_VERSION = 1;

export const SITE_FONT_IDS = [
  "cairo",
  "thmanyah",
  "tajawal",
  "ibm-plex-sans-arabic",
  "noto-sans-arabic",
  "alexandria",
] as const;

export type SiteFontId = (typeof SITE_FONT_IDS)[number];

export interface SiteFontOption {
  id: SiteFontId;
  family: string;
  label: string;
  note: string;
  weights: string;
  /**
   * Optional external stylesheet for fonts that are not on Google Fonts.
   * The Thmanyah font is served from the community jsDelivr package; no font
   * files are bundled or self-hosted by this project.
   */
  stylesheetUrl?: string;
}

export const SITE_FONTS: readonly SiteFontOption[] = [
  {
    id: "cairo",
    family: "Cairo",
    label: "Cairo",
    note: "خط المنصة الحالي والافتراضي",
    weights: "400;500;600;700",
  },
  {
    id: "thmanyah",
    family: "Thmanyah Sans",
    label: "ثمانية (Thmanyah)",
    note: "خط قناة ثمانية — يُحمّل من CDN",
    weights: "300;400;500;700;900",
    stylesheetUrl:
      "https://cdn.jsdelivr.net/npm/@dawod/thmanyah-font-web/sans.css",
  },
  {
    id: "tajawal",
    family: "Tajawal",
    label: "Tajawal",
    note: "خط عربي حديث وواضح",
    weights: "400;500;700",
  },
  {
    id: "ibm-plex-sans-arabic",
    family: "IBM Plex Sans Arabic",
    label: "IBM Plex Sans Arabic",
    note: "خط عربي محايد مناسب للواجهات",
    weights: "400;500;600;700",
  },
  {
    id: "noto-sans-arabic",
    family: "Noto Sans Arabic",
    label: "Noto Sans Arabic",
    note: "خط عربي عالي الوضوح",
    weights: "400;500;600;700",
  },
  {
    id: "alexandria",
    family: "Alexandria",
    label: "Alexandria",
    note: "خط عربي عصري بحروف عريضة",
    weights: "400;500;600;700",
  },
] as const;

export const DEFAULT_WINTER_BANNER_IMAGE =
  "https://images.pexels.com/photos/34476404/pexels-photo-34476404.jpeg?auto=compress&cs=tinysrgb&w=1800";

export const WINTER_CATEGORY_KEYS = [
  "camps",
  "fire",
  "chalets",
  "resthouses",
  "desert",
  "coffee",
  "views",
] as const;

export type WinterCategoryKey = (typeof WINTER_CATEGORY_KEYS)[number];

export interface WinterCategoryDefinition {
  key: WinterCategoryKey;
  label: string;
  shortLabel: string;
  description: string;
  imageUrl: string;
  types: readonly string[];
  facilities: readonly string[];
  terms: readonly string[];
}

export const WINTER_CATEGORIES: readonly WinterCategoryDefinition[] = [
  {
    key: "camps",
    label: "الخيام والمخيمات",
    shortLabel: "خيام ومخيمات",
    description: "خيام ومخيمات وجلسات برية بإطلالة شتوية دافئة",
    imageUrl:
      "https://images.pexels.com/photos/18671249/pexels-photo-18671249.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["خيمة شتوية", "خيمة عربية", "مخيم"],
    terms: ["مخيم", "خيمة", "تخييم"],
  },
  {
    key: "fire",
    label: "جلسات النار والحطب",
    shortLabel: "نار وحطب",
    description: "مشب وجلسات نار وحطب وشواء في أجواء باردة",
    imageUrl:
      "https://images.pexels.com/photos/7115799/pexels-photo-7115799.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["مشب", "دكة نار", "منطقة شواء"],
    terms: ["نار", "حطب", "مشب", "شواء", "جمر"],
  },
  {
    key: "chalets",
    label: "الشاليهات الشتوية",
    shortLabel: "شاليهات",
    description: "شاليهات دافئة مناسبة للعائلات في الشتاء",
    imageUrl:
      "https://images.pexels.com/photos/17049056/pexels-photo-17049056.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: [],
    terms: ["شاليه", "شالية", "شاليهات"],
  },
  {
    key: "resthouses",
    label: "الاستراحات الشتوية",
    shortLabel: "استراحات",
    description: "استراحات وجلسات عائلية تناسب الأجواء الباردة",
    imageUrl:
      "https://images.pexels.com/photos/17049069/pexels-photo-17049069.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["مجلس رجال", "مجلس نساء", "حديقة", "ملحق"],
    terms: ["استراحة", "استراحات", "عائلية"],
  },
  {
    key: "desert",
    label: "الطلعات البرية",
    shortLabel: "طلعات برية",
    description: "طلعات وكشتات ومخيمات برية في طبيعة القصيم",
    imageUrl:
      "https://images.pexels.com/photos/28791730/pexels-photo-28791730.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["مخيم", "خيمة شتوية", "خيمة عربية"],
    terms: ["مخيم", "كشتة", "طلعات", "برية"],
  },
  {
    key: "coffee",
    label: "جلسات القهوة والضيافة",
    shortLabel: "قهوة وضيافة",
    description: "دلة وقهوة ومجالس ضيافة سعودية أصيلة",
    imageUrl:
      "https://images.pexels.com/photos/11695871/pexels-photo-11695871.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["مجلس رجال", "مجلس نساء", "صالة جلوس", "مقلط"],
    terms: ["مجلس", "ضيافة", "قهوة", "دلة"],
  },
  {
    key: "views",
    label: "الإطلالات والأماكن الشتوية",
    shortLabel: "إطلالات",
    description: "إطلالات ومطلات وأماكن مميزة في الشتاء",
    imageUrl:
      "https://images.pexels.com/photos/15612135/pexels-photo-15612135.jpeg?auto=compress&cs=tinysrgb&w=900",
    types: [],
    facilities: ["جلسات خارجية", "مسطحات خضراء", "حديقة"],
    terms: ["حديقة", "خارجية", "إطلالة", "مطل"],
  },
];

export const DEFAULT_SITE_FONT_ID: SiteFontId = "cairo";

export const LATIN_FONT_IDS = ["system", "inter", "roboto"] as const;
export type LatinFontId = (typeof LATIN_FONT_IDS)[number];

export interface LatinFontOption {
  id: LatinFontId;
  family: string;
  label: string;
  note: string;
  weights: string;
}

export const LATIN_FONTS: readonly LatinFontOption[] = [
  {
    id: "system",
    family: "system-ui",
    label: "خط النظام",
    note: "افتراضي — لا يحتاج تحميلًا خارجيًا",
    weights: "",
  },
  {
    id: "inter",
    family: "Inter",
    label: "Inter",
    note: "خط لاتيني محايد للواجهات",
    weights: "400;500;600;700",
  },
  {
    id: "roboto",
    family: "Roboto",
    label: "Roboto",
    note: "خط لاتيني واضح",
    weights: "400;500;700",
  },
] as const;

export function isSiteFontId(value: unknown): value is SiteFontId {
  return (
    typeof value === "string" &&
    (SITE_FONT_IDS as readonly string[]).includes(value)
  );
}

export function normalizeSiteFontId(value: unknown): SiteFontId {
  return isSiteFontId(value) ? value : DEFAULT_SITE_FONT_ID;
}

export function getSiteFontOption(value: unknown): SiteFontOption {
  const id = normalizeSiteFontId(value);
  return SITE_FONTS.find((font) => font.id === id) ?? SITE_FONTS[0];
}

export function isLatinFontId(value: unknown): value is LatinFontId {
  return (
    typeof value === "string" &&
    (LATIN_FONT_IDS as readonly string[]).includes(value)
  );
}

export function normalizeLatinFontId(value: unknown): LatinFontId {
  return isLatinFontId(value) ? value : "system";
}

export function getLatinFontOption(value: unknown): LatinFontOption {
  const id = normalizeLatinFontId(value);
  return LATIN_FONTS.find((font) => font.id === id) ?? LATIN_FONTS[0];
}

export function getSiteFontFamilyStack(value: unknown): string {
  const font = getSiteFontOption(value);
  return `'${font.family}', 'Cairo', system-ui, -apple-system, 'Segoe UI', sans-serif`;
}

export function getLatinFontFamilyStack(value: unknown): string {
  const font = getLatinFontOption(value);
  if (font.id === "system") return "system-ui, -apple-system, 'Segoe UI', sans-serif";
  return `'${font.family}', system-ui, -apple-system, 'Segoe UI', sans-serif`;
}

const ARABIC_FONT_QUERY = SITE_FONTS.filter((font) => !font.stylesheetUrl)
  .map((font) => `family=${font.family.replace(/ /g, "+")}:wght@${font.weights}`)
  .join("&");

const LATIN_FONT_QUERY = LATIN_FONTS.filter((font) => font.id !== "system")
  .map((font) => `family=${font.family.replace(/ /g, "+")}:wght@${font.weights}`)
  .join("&");

export function getSiteFontStylesheetUrl(): string {
  return `https://fonts.googleapis.com/css2?${ARABIC_FONT_QUERY}&${LATIN_FONT_QUERY}&display=block`;
}

/**
 * Every stylesheet the site needs to render the font catalog:
 * Google Fonts plus any extra CDN-hosted families (e.g. Thmanyah).
 */
export function getSiteFontStylesheetUrls(): string[] {
  const urls = [getSiteFontStylesheetUrl()];
  for (const font of SITE_FONTS) {
    if (font.stylesheetUrl && !urls.includes(font.stylesheetUrl)) {
      urls.push(font.stylesheetUrl);
    }
  }
  return urls;
}

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "يجب أن يكون اللون بصيغة #RRGGBB");

const optionalAssetUrlSchema = z
  .string()
  .trim()
  .max(500)
  .default("")
  .refine(
    (value) =>
      value.length === 0 ||
      value.startsWith("/") ||
      /^https?:\/\//i.test(value),
    "يجب أن يكون الرابط مسارًا داخليًا يبدأ بـ/ أو رابطًا كاملًا http(s)",
  );

const linkSchema = z.object({
  id: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(160),
  href: z.string().trim().min(1).max(500),
  visible: z.boolean().default(true),
  order: z.number().int().min(0).max(999).default(0),
  icon: z.enum(["home", "suggest", "blog", "custom"]).default("custom"),
  platform: z.string().trim().max(60).default(""),
});

export type SiteLink = z.infer<typeof linkSchema>;

const footerBlockSchema = z.object({
  id: z.string().trim().min(1).max(120),
  type: z.enum(["brand", "links", "contact", "social", "apps", "legal"]),
  title: z.string().max(160).default(""),
  description: z.string().max(4000).default(""),
  showLogo: z.boolean().default(false),
  showPhone: z.boolean().default(true),
  showEmail: z.boolean().default(true),
  showAddress: z.boolean().default(true),
  links: z.array(linkSchema).default([]),
  visible: z.boolean().default(true),
  order: z.number().int().min(0).max(999).default(0),
});

export type SiteFooterBlock = z.infer<typeof footerBlockSchema>;

const contactSchema = z.object({
  phone: z.string().trim().max(200).default(""),
  email: z.string().trim().max(200).default(""),
  address: z.string().trim().max(300).default(""),
  whatsapp: z.string().trim().max(200).default(""),
});

export type SiteContact = z.infer<typeof contactSchema>;

const colorPaletteSchema = z.object({
  background: hexColorSchema,
  foreground: hexColorSchema,
  card: hexColorSchema,
  cardForeground: hexColorSchema,
  border: hexColorSchema,
  primary: hexColorSchema,
  primaryForeground: hexColorSchema,
  secondary: hexColorSchema,
  secondaryForeground: hexColorSchema,
  button: hexColorSchema,
  buttonForeground: hexColorSchema,
  link: hexColorSchema,
  muted: hexColorSchema,
  mutedForeground: hexColorSchema,
  accent: hexColorSchema,
  accentForeground: hexColorSchema,
  destructive: hexColorSchema,
  destructiveForeground: hexColorSchema,
  input: hexColorSchema,
  ring: hexColorSchema,
  success: hexColorSchema,
  warning: hexColorSchema,
  info: hexColorSchema,
});

export type SiteColorPalette = z.infer<typeof colorPaletteSchema>;

const typographySchema = z.object({
  arabicFont: z.enum(SITE_FONT_IDS).default(DEFAULT_SITE_FONT_ID),
  latinFont: z.enum(LATIN_FONT_IDS).default("system"),
  baseFontSize: z.number().min(12).max(22).default(16),
  headingWeight: z.number().int().min(400).max(900).default(700),
  headingScale: z.number().min(0.8).max(1.5).default(1),
  lineHeight: z.number().min(1.2).max(2.2).default(1.6),
  letterSpacing: z.number().min(-0.05).max(0.2).default(0),
  fontSmoothing: z.boolean().default(true),
});

export type SiteTypography = z.infer<typeof typographySchema>;

const appearanceSchema = z.object({
  light: colorPaletteSchema,
  dark: colorPaletteSchema,
  buttonStyle: z.enum(["solid", "gradient", "outline"]).default("gradient"),
  cardRadius: z.number().min(0).max(32).default(10),
  shadowStrength: z.enum(["none", "soft", "medium", "strong"]).default("soft"),
  containerWidth: z.number().int().min(960).max(1600).default(1280),
  sectionSpacing: z.number().min(12).max(64).default(24),
  mobileCompact: z.boolean().default(false),
});

export type SiteAppearance = z.infer<typeof appearanceSchema>;

const winterCategoryKeySchema = z.enum([
  "camps",
  "fire",
  "chalets",
  "resthouses",
  "desert",
  "coffee",
  "views",
]);

const winterBannerImageSchema = z
  .string()
  .trim()
  .max(500)
  .default(DEFAULT_WINTER_BANNER_IMAGE)
  .refine(
    (value) => value.startsWith("/") || /^https?:\/\//i.test(value),
    "يجب أن تكون صورة البنر مسارًا داخليًا أو رابطًا كاملًا http(s)",
  );

const winterBannerSchema = z.object({
  visible: z.boolean().default(true),
  title: z
    .string()
    .trim()
    .max(120)
    .default("حيّ الشتاء وحيّ ما جابه"),
  subtitle: z
    .string()
    .trim()
    .max(200)
    .default("شتاؤك أحلى.. ووجهتك عند روقان"),
  description: z
    .string()
    .trim()
    .max(300)
    .default("اكتشف وجهتك الشتوية مع روقان"),
  ctaLabel: z
    .string()
    .trim()
    .max(60)
    .default("اكتشف الوجهات الشتوية"),
  imageUrl: winterBannerImageSchema,
});

export type WinterBannerSettings = z.infer<typeof winterBannerSchema>;

const winterThemeSchema = z.object({
  fontId: z.enum(SITE_FONT_IDS).default("tajawal"),
  navy: hexColorSchema.default("#0B1B2B"),
  coffee: hexColorSchema.default("#3B2A21"),
  beige: hexColorSchema.default("#E8DCC8"),
  snow: hexColorSchema.default("#F7F4EE"),
  copper: hexColorSchema.default("#B8763E"),
});

export type WinterThemeSettings = z.infer<typeof winterThemeSchema>;

const winterCampaignSchema = z.object({
  enabled: z.boolean().default(true),
  paused: z.boolean().default(false),
  banner: winterBannerSchema,
  theme: winterThemeSchema,
  categoryOrder: z
    .array(winterCategoryKeySchema)
    .default([...WINTER_CATEGORY_KEYS]),
  hiddenCategories: z.array(winterCategoryKeySchema).default([]),
  featuredPropertyNumbers: z
    .array(z.string().trim().min(1).max(80))
    .max(24)
    .default([]),
  baseline: z
    .object({
      appearance: appearanceSchema,
      typography: typographySchema,
    })
    .nullable()
    .default(null),
});

export type WinterCampaignSettings = z.infer<typeof winterCampaignSchema>;

export const DEFAULT_WINTER_CAMPAIGN: WinterCampaignSettings = {
  enabled: true,
  paused: false,
  banner: {
    visible: true,
    title: "حيّ الشتاء وحيّ ما جابه",
    subtitle: "شتاؤك أحلى.. ووجهتك عند روقان",
    description: "اكتشف وجهتك الشتوية مع روقان",
    ctaLabel: "اكتشف الوجهات الشتوية",
    imageUrl: DEFAULT_WINTER_BANNER_IMAGE,
  },
  theme: {
    fontId: "tajawal",
    navy: "#0B1B2B",
    coffee: "#3B2A21",
    beige: "#E8DCC8",
    snow: "#F7F4EE",
    copper: "#B8763E",
  },
  categoryOrder: [...WINTER_CATEGORY_KEYS],
  hiddenCategories: [],
  featuredPropertyNumbers: [],
  baseline: null,
};

const headerSchema = z.object({
  showLogo: z.boolean().default(true),
  logoUrl: optionalAssetUrlSchema,
  title: z.string().trim().max(160).default(""),
  subtitle: z.string().trim().max(160).default(""),
  links: z.array(linkSchema).default([]),
  showLogin: z.boolean().default(true),
  showAdmin: z.boolean().default(true),
  sticky: z.boolean().default(true),
  glass: z.boolean().default(true),
  height: z.number().int().min(56).max(96).default(70),
});

export type SiteHeaderSettings = z.infer<typeof headerSchema>;

const footerBottomSchema = z.object({
  text: z.string().max(500).default(""),
  copyright: z.string().max(300).default(""),
  showYear: z.boolean().default(true),
  visible: z.boolean().default(true),
});

const footerSchema = z.object({
  blocks: z.array(footerBlockSchema).default([]),
  bottom: footerBottomSchema,
});

export type SiteFooterSettings = z.infer<typeof footerSchema>;

const seoSchema = z.object({
  defaultTitle: z.string().trim().max(200).default(""),
  description: z.string().trim().max(500).default(""),
  keywords: z.string().trim().max(500).default(""),
  socialImage: optionalAssetUrlSchema,
});

const siteSchema = z.object({
  name: z.string().trim().max(200).default(""),
  description: z.string().trim().max(500).default(""),
  contact: contactSchema,
  publicLinks: z.array(linkSchema).default([]),
  seo: seoSchema,
});

export type SiteInfoSettings = z.infer<typeof siteSchema>;

const brandSchema = z.object({
  name: z.string().trim().max(200).default(""),
  shortName: z.string().trim().max(80).default(""),
  tagline: z.string().trim().max(200).default(""),
  description: z.string().trim().max(2000).default(""),
  logoUrl: optionalAssetUrlSchema,
  logoMarkUrl: optionalAssetUrlSchema,
  faviconUrl: optionalAssetUrlSchema,
});

export type SiteBrandSettings = z.infer<typeof brandSchema>;

export const siteSettingsSchema = z.object({
  schemaVersion: z.literal(SITE_SETTINGS_SCHEMA_VERSION).default(SITE_SETTINGS_SCHEMA_VERSION),
  brand: brandSchema,
  typography: typographySchema,
  appearance: appearanceSchema,
  header: headerSchema,
  footer: footerSchema,
  site: siteSchema,
  winterCampaign: winterCampaignSchema.default(DEFAULT_WINTER_CAMPAIGN),
});

export type SiteSettings = z.infer<typeof siteSettingsSchema>;

const LIGHT_PALETTE: SiteColorPalette = {
  background: "#fafaf5",
  foreground: "#4a3b2a",
  card: "#fcfbf5",
  cardForeground: "#4a3b2a",
  border: "#e5e2d9",
  primary: "#b88d2b",
  primaryForeground: "#fafaf5",
  secondary: "#d4a035",
  secondaryForeground: "#4a3b2a",
  button: "#b88d2b",
  buttonForeground: "#ffffff",
  link: "#b88d2b",
  muted: "#e6e2d8",
  mutedForeground: "#6d5f4c",
  accent: "#e8e2d4",
  accentForeground: "#4a3b2a",
  destructive: "#c62828",
  destructiveForeground: "#fafafa",
  input: "#a89a85",
  ring: "#b88d2b",
  success: "#2e9e36",
  warning: "#d97706",
  info: "#2563eb",
};

const DARK_PALETTE: SiteColorPalette = {
  background: "#141312",
  foreground: "#f3f1ee",
  card: "#1b1917",
  cardForeground: "#f3f1ee",
  border: "#2a2724",
  primary: "#b88d2b",
  primaryForeground: "#141312",
  secondary: "#d4a035",
  secondaryForeground: "#141312",
  button: "#b88d2b",
  buttonForeground: "#141312",
  link: "#e0c97b",
  muted: "#2a2724",
  mutedForeground: "#a8a095",
  accent: "#28241f",
  accentForeground: "#f3f1ee",
  destructive: "#c62828",
  destructiveForeground: "#fafafa",
  input: "#5a5146",
  ring: "#b88d2b",
  success: "#34d399",
  warning: "#fbbf24",
  info: "#60a5fa",
};

function link(
  id: string,
  label: string,
  href: string,
  order: number,
  icon: SiteLink["icon"] = "custom",
): SiteLink {
  return { id, label, href, visible: true, order, icon, platform: "" };
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  schemaVersion: SITE_SETTINGS_SCHEMA_VERSION,
  brand: {
    name: "روقـان",
    shortName: "روقان",
    tagline: "نُـزل ورفـاهية",
    description:
      "منصة روقان الأولى للشاليهات والاستراحات في منطقة القصيم. نقدم تجربة حجز سهلة ومميزة لعملائنا.",
    logoUrl: "/assets/logo-icon.png",
    logoMarkUrl: "/assets/logo-icon.png",
    faviconUrl: "/assets/rwqan-logo.jpeg",
  },
  typography: {
    arabicFont: "cairo",
    latinFont: "system",
    baseFontSize: 16,
    headingWeight: 700,
    headingScale: 1,
    lineHeight: 1.6,
    letterSpacing: 0,
    fontSmoothing: true,
  },
  appearance: {
    light: LIGHT_PALETTE,
    dark: DARK_PALETTE,
    buttonStyle: "gradient",
    cardRadius: 10,
    shadowStrength: "soft",
    containerWidth: 1280,
    sectionSpacing: 24,
    mobileCompact: false,
  },
  header: {
    showLogo: true,
    logoUrl: "",
    title: "روقـان",
    subtitle: "",
    links: [
      link("header-home", "الرئيسية", "/", 0, "home"),
      link("header-suggest", "اقترح لنا", "/suggest", 1, "suggest"),
      link("header-blog", "المدونة", "/blog", 2, "blog"),
    ],
    showLogin: true,
    showAdmin: true,
    sticky: true,
    glass: true,
    height: 70,
  },
  footer: {
    blocks: [
      {
        id: "footer-brand",
        type: "brand",
        title: "",
        description:
          "منصة روقان الأولى للشاليهات والاستراحات في منطقة القصيم. نقدم تجربة حجز سهلة ومميزة لعملائنا.",
        showLogo: true,
        showPhone: true,
        showEmail: true,
        showAddress: true,
        links: [],
        visible: true,
        order: 0,
      },
      {
        id: "footer-quick-links",
        type: "links",
        title: "روابط سريعة",
        description: "",
        showLogo: false,
        showPhone: true,
        showEmail: true,
        showAddress: true,
        links: [
          link("footer-home", "الصفحة الرئيسية", "/", 0),
          link("footer-blog", "المدونة", "/blog", 1),
          link("footer-suggest", "اقترح لنا", "/suggest", 2),
          link("footer-subscription", "اشترك معنا", "/subscription", 3),
          link("footer-terms", "الشروط والأحكام", "/terms", 4),
        ],
        visible: true,
        order: 1,
      },
      {
        id: "footer-contact",
        type: "contact",
        title: "تواصل معنا",
        description: "",
        showLogo: false,
        showPhone: true,
        showEmail: true,
        showAddress: true,
        links: [],
        visible: true,
        order: 2,
      },
      {
        id: "footer-legal",
        type: "legal",
        title: "",
        description: "",
        showLogo: false,
        showPhone: false,
        showEmail: false,
        showAddress: false,
        links: [
          link("footer-privacy", "سياسة الخصوصية", "/privacy", 0),
        ],
        visible: false,
        order: 3,
      },
      {
        id: "footer-social",
        type: "social",
        title: "تابعنا",
        description: "",
        showLogo: false,
        showPhone: false,
        showEmail: false,
        showAddress: false,
        links: [],
        visible: false,
        order: 4,
      },
      {
        id: "footer-apps",
        type: "apps",
        title: "تطبيقاتنا",
        description: "",
        showLogo: false,
        showPhone: false,
        showEmail: false,
        showAddress: false,
        links: [],
        visible: false,
        order: 5,
      },
    ],
    bottom: {
      text: "روقـان | نُـزل ورفـاهية - للشاليهات والاستراحات والعقارات",
      copyright: "© {year} روقـان",
      showYear: true,
      visible: true,
    },
  },
  site: {
    name: "روقـان | نُـزل ورفـاهية",
    description:
      "نظام إدارة عقارات شامل للشاليهات والاستراحات في منطقة القصيم",
    contact: {
      phone: "0533220646",
      email: "info@rwqan.sa",
      address: "منطقة القصيم، المملكة العربية السعودية",
      whatsapp: "966533220646",
    },
    publicLinks: [],
    seo: {
      defaultTitle: "روقـان | نُـزل ورفـاهية",
      description:
        "نظام إدارة عقارات شامل للشاليهات والاستراحات في منطقة القصيم",
      keywords: "روقان, شاليهات, استراحات, القصيم, عقارات",
      socialImage: "/assets/logo-full.png",
    },
  },
  winterCampaign: DEFAULT_WINTER_CAMPAIGN,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(patch)) return base;
  if (!isPlainObject(base)) return patch as T;
  const output: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (isPlainObject(value) && isPlainObject(output[key])) {
      output[key] = deepMerge(output[key], value);
    } else {
      output[key] = value;
    }
  }
  return output as T;
}

function sortLinks<T extends SiteLink>(links: T[]): T[] {
  return [...links]
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({ ...item, order: index }));
}

function sortFooterBlocks(blocks: SiteFooterBlock[]): SiteFooterBlock[] {
  return [...blocks]
    .sort((a, b) => a.order - b.order)
    .map((block, index) => ({
      ...block,
      order: index,
      links: sortLinks(block.links),
    }));
}

export function sortSiteSettings(settings: SiteSettings): SiteSettings {
  return {
    ...settings,
    header: {
      ...settings.header,
      links: sortLinks(settings.header.links),
    },
    site: {
      ...settings.site,
      publicLinks: sortLinks(settings.site.publicLinks),
    },
    footer: {
      ...settings.footer,
      blocks: sortFooterBlocks(settings.footer.blocks),
    },
  };
}

export function normalizeSiteSettings(input: unknown): SiteSettings {
  const merged = deepMerge(DEFAULT_SITE_SETTINGS, input);
  const parsed = siteSettingsSchema.safeParse(merged);
  if (!parsed.success) return DEFAULT_SITE_SETTINGS;
  return sortSiteSettings(parsed.data);
}

export function parseSiteSettings(input: unknown): SiteSettings {
  return sortSiteSettings(siteSettingsSchema.parse(input));
}

export function isWinterCampaignActive(settings: SiteSettings): boolean {
  return settings.winterCampaign.enabled && !settings.winterCampaign.paused;
}

export function hexToHsl(hex: string): string {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) return "0 0% 0%";
  const value = match[1];
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  return `${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

function cssValue(value: string | number): string {
  return String(value);
}

function toCssVariables(variables: Record<string, string | number>): string {
  return Object.entries(variables)
    .map(([key, value]) => `${key}: ${cssValue(value)};`)
    .join("");
}

function radiusValues(cardRadius: number): Record<string, string> {
  const r = Math.max(0, Math.min(32, cardRadius));
  return {
    "--radius-sm": `${Math.max(0, r - 7)}px`,
    "--radius-md": `${Math.max(0, r - 4)}px`,
    "--radius-lg": `${r}px`,
    "--radius-xl": `${Math.min(40, r + 2)}px`,
    "--radius-2xl": `${Math.min(48, r + 6)}px`,
    "--radius": `${r}px`,
    "--site-button-radius": `${Math.min(32, r + 2)}px`,
  };
}

function shadowValues(strength: SiteAppearance["shadowStrength"]): Record<string, string> {
  if (strength === "none") {
    return {
      "--shadow-2xs": "0 0 0 rgba(0,0,0,0)",
      "--shadow-xs": "0 0 0 rgba(0,0,0,0)",
      "--shadow-sm": "0 0 0 rgba(0,0,0,0)",
      "--shadow": "0 0 0 rgba(0,0,0,0)",
      "--shadow-md": "0 0 0 rgba(0,0,0,0)",
      "--shadow-lg": "0 0 0 rgba(0,0,0,0)",
      "--shadow-xl": "0 0 0 rgba(0,0,0,0)",
      "--shadow-2xl": "0 0 0 rgba(0,0,0,0)",
    };
  }
  if (strength === "strong") {
    return {
      "--shadow-2xs": "0 1px 2px rgba(0,0,0,0.06)",
      "--shadow-xs": "0 2px 4px rgba(0,0,0,0.08)",
      "--shadow-sm": "0 4px 10px rgba(0,0,0,0.10)",
      "--shadow": "0 6px 14px rgba(0,0,0,0.12)",
      "--shadow-md": "0 10px 22px rgba(0,0,0,0.14)",
      "--shadow-lg": "0 16px 32px rgba(0,0,0,0.16)",
      "--shadow-xl": "0 22px 44px rgba(0,0,0,0.18)",
      "--shadow-2xl": "0 30px 60px rgba(0,0,0,0.20)",
    };
  }
  if (strength === "medium") {
    return {
      "--shadow-2xs": "0 1px 2px rgba(0,0,0,0.03)",
      "--shadow-xs": "0 2px 4px rgba(0,0,0,0.05)",
      "--shadow-sm": "0 3px 8px rgba(0,0,0,0.07)",
      "--shadow": "0 4px 10px rgba(0,0,0,0.09)",
      "--shadow-md": "0 8px 18px rgba(0,0,0,0.12)",
      "--shadow-lg": "0 12px 26px rgba(0,0,0,0.14)",
      "--shadow-xl": "0 18px 36px rgba(0,0,0,0.16)",
      "--shadow-2xl": "0 24px 52px rgba(0,0,0,0.18)",
    };
  }
  return {
    "--shadow-2xs": "0px 2px 0px 0px hsl(40 15% 15% / 0.00)",
    "--shadow-xs": "0px 2px 0px 0px hsl(40 15% 15% / 0.00)",
    "--shadow-sm": "0px 0px 6px rgba(192,178,153,0.3)",
    "--shadow": "0px 2px 4px rgba(0,0,0,0.05)",
    "--shadow-md": "0px 0px 8px rgba(224,201,123,0.35)",
    "--shadow-lg": "0px 4px 6px -1px hsl(40 15% 15% / 0.12)",
    "--shadow-xl": "0px 8px 10px -1px hsl(40 15% 15% / 0.15)",
    "--shadow-2xl": "0px 10px 25px rgba(0,0,0,0.12)",
  };
}

function paletteVariables(palette: SiteColorPalette): Record<string, string> {
  return {
    "--background": hexToHsl(palette.background),
    "--foreground": hexToHsl(palette.foreground),
    "--card": hexToHsl(palette.card),
    "--card-foreground": hexToHsl(palette.cardForeground),
    "--card-border": hexToHsl(palette.border),
    "--border": hexToHsl(palette.border),
    "--primary": hexToHsl(palette.primary),
    "--primary-foreground": hexToHsl(palette.primaryForeground),
    "--secondary": hexToHsl(palette.secondary),
    "--secondary-foreground": hexToHsl(palette.secondaryForeground),
    "--muted": hexToHsl(palette.muted),
    "--muted-foreground": hexToHsl(palette.mutedForeground),
    "--accent": hexToHsl(palette.accent),
    "--accent-foreground": hexToHsl(palette.accentForeground),
    "--destructive": hexToHsl(palette.destructive),
    "--destructive-foreground": hexToHsl(palette.destructiveForeground),
    "--input": hexToHsl(palette.input),
    "--ring": hexToHsl(palette.ring),
    "--sidebar": hexToHsl(palette.card),
    "--sidebar-foreground": hexToHsl(palette.foreground),
    "--sidebar-border": hexToHsl(palette.border),
    "--sidebar-primary": hexToHsl(palette.primary),
    "--sidebar-primary-foreground": hexToHsl(palette.primaryForeground),
    "--sidebar-accent": hexToHsl(palette.accent),
    "--sidebar-accent-foreground": hexToHsl(palette.accentForeground),
    "--sidebar-ring": hexToHsl(palette.ring),
    "--site-button-bg": palette.button,
    "--site-button-fg": palette.buttonForeground,
    "--site-button-gradient-start": palette.primary,
    "--site-button-gradient-end": palette.secondary,
    "--site-link-color": palette.link,
    "--golden-light": palette.secondary,
    "--golden-border": palette.border,
    "--premium-bg": palette.card,
    "--price-bg": palette.card,
    "--price-border": palette.secondary,
    "--success": palette.success,
    "--warning": palette.warning,
    "--info": palette.info,
  };
}

function sharedVariables(settings: SiteSettings): Record<string, string | number> {
  return {
    ...radiusValues(settings.appearance.cardRadius),
    ...shadowValues(settings.appearance.shadowStrength),
    "--site-container-width": `${settings.appearance.containerWidth}px`,
    "--site-section-spacing": `${settings.appearance.sectionSpacing}px`,
    "--site-heading-weight": settings.typography.headingWeight,
    "--site-heading-scale": settings.typography.headingScale,
    "--site-line-height": settings.typography.lineHeight,
    "--site-letter-spacing": `${settings.typography.letterSpacing}em`,
    "--font-sans": getSiteFontFamilyStack(settings.typography.arabicFont),
    "--font-latin": getLatinFontFamilyStack(settings.typography.latinFont),
    "--font-serif": getSiteFontFamilyStack(settings.typography.arabicFont),
    "--site-button-style": settings.appearance.buttonStyle,
  };
}

export function buildSiteCssVariables(
  settings: SiteSettings,
): Record<string, string> {
  return {
    ...paletteVariables(settings.appearance.light),
    ...Object.fromEntries(
      Object.entries(sharedVariables(settings)).map(([key, value]) => [key, String(value)]),
    ),
  };
}

export function buildSiteCss(settings: SiteSettings): string {
  const root = buildSiteCssVariables(settings);
  const dark = {
    ...paletteVariables(settings.appearance.dark),
    ...Object.fromEntries(
      Object.entries(sharedVariables(settings)).map(([key, value]) => [key, String(value)]),
    ),
  };
  const typography = [
    `html{font-size:${settings.typography.baseFontSize}px;}`,
    `body{font-family:var(--font-sans);line-height:${settings.typography.lineHeight};letter-spacing:${settings.typography.letterSpacing}em;${settings.typography.fontSmoothing ? "-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;" : ""}}`,
    `:where(h1,h2,h3,h4,h5,h6){font-weight:${settings.typography.headingWeight};}`,
    `:lang(en){font-family:var(--font-latin);}`,
  ].join("");
  return `:root{${toCssVariables(root)}}.dark{${toCssVariables(dark)}}${typography}`;
}

/**
 * Same as {@link buildSiteCss} but scoped to a higher-specificity selector so
 * the published settings always win over the compiled `globals.css` `:root`
 * block, regardless of stylesheet injection order.
 */
export function buildSiteScopedCss(
  settings: SiteSettings,
  scope = 'html[data-site-theme="published"]',
): string {
  const root = {
    ...buildSiteCssVariables(settings),
    ...toAttributeVariables(settings),
  };
  const dark = {
    ...paletteVariables(settings.appearance.dark),
    ...Object.fromEntries(
      Object.entries(sharedVariables(settings)).map(([key, value]) => [key, String(value)]),
    ),
  };
  const typography = [
    `html{font-size:${settings.typography.baseFontSize}px;}`,
    `body{font-family:var(--font-sans);line-height:${settings.typography.lineHeight};letter-spacing:${settings.typography.letterSpacing}em;${settings.typography.fontSmoothing ? "-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;" : ""}}`,
    `:where(h1,h2,h3,h4,h5,h6){font-weight:${settings.typography.headingWeight};}`,
    `:lang(en){font-family:var(--font-latin);}`,
  ].join("");
  const winterCss = isWinterCampaignActive(settings)
    ? `.winter-theme{${toCssVariables({
        "--primary": hexToHsl(settings.winterCampaign.theme.copper),
        "--button": hexToHsl(settings.winterCampaign.theme.copper),
        "--link": hexToHsl(settings.winterCampaign.theme.copper),
        "--ring": hexToHsl(settings.winterCampaign.theme.copper),
        "--primary-foreground": hexToHsl(settings.winterCampaign.theme.snow),
        "--font-sans": getSiteFontFamilyStack(
          settings.winterCampaign.theme.fontId,
        ),
        "--font-serif": getSiteFontFamilyStack(
          settings.winterCampaign.theme.fontId,
        ),
        "--winter-navy": settings.winterCampaign.theme.navy,
        "--winter-coffee": settings.winterCampaign.theme.coffee,
        "--winter-beige": settings.winterCampaign.theme.beige,
        "--winter-snow": settings.winterCampaign.theme.snow,
        "--winter-copper": settings.winterCampaign.theme.copper,
      })}}`
    : "";
  return `${scope}{${toCssVariables(root)}}${scope}.dark,html.dark{${toCssVariables(dark)}}${typography}${winterCss}`;
}

function toAttributeVariables(
  _settings: SiteSettings,
): Record<string, string> {
  // Reserved for future data-attribute driven overrides.
  return {};
}


export function buildSitePreviewStyle(
  settings: SiteSettings,
): Record<string, string> {
  return buildSiteCssVariables(settings);
}
