import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(relativeUrl: string): string {
  return readFileSync(new URL(relativeUrl, import.meta.url), "utf8");
}

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

const GROUP_TITLES = [
  "الرئيسية",
  "إدارة العقارات",
  "العمليات المالية",
  "الحجوزات والعملاء",
  "التواصل والتحليلات",
  "التوثيق والأمان",
  "المحتوى والموقع",
  "إعدادات المنصة",
];

const SECTION_LABELS = [
  "الرئيسية والتنبيهات",
  "صندوق العمليات",
  "العقارات",
  "العقارات المضافة",
  "الاشتراكات",
  "الاشتراكات الموقوفة",
  "الطلبات",
  "المدفوعات",
  "الباقات",
  "سياسة العمولات",
  "الخصومات",
  "الإضافات",
  "أرباح الشريك",
  "إعدادات الرسوم",
  "الحسابات البنكية",
  "الحجوزات والعمولات",
  "العملاء",
  "متابعة الملاك",
  "تقييمات العملاء",
  "تحليلات التواصل",
  "نظام الواتساب",
  "إحصائيات",
  "نظام التحقق",
  "سجل التحقق",
  "النسخ الاحتياطية",
  "نسخ الأكواد",
  "المناسبات",
  "المدونة",
  "الشروط والأحكام",
  "نظام النشر",
  "إعدادات المنصة",
  "رجوع للموقع",
];

test("sidebar exposes every group exactly once and in order", () => {
  const dashboard = source("./admin-dashboard.tsx");
  let lastIndex = -1;
  for (const title of GROUP_TITLES) {
    const marker = `title="${title}"`;
    assert.equal(count(dashboard, marker), 1, `group ${title} must appear once`);
    const index = dashboard.indexOf(marker);
    assert.ok(index > lastIndex, `group ${title} must keep the approved order`);
    lastIndex = index;
  }
});

test("sidebar keeps every existing section exactly once", () => {
  const dashboard = source("./admin-dashboard.tsx");
  for (const label of SECTION_LABELS) {
    const marker = `label="${label}"`;
    assert.equal(count(dashboard, marker), 1, `section ${label} must appear once`);
  }
});

test("settings hub is the single platform settings entry", () => {
  const dashboard = source("./admin-dashboard.tsx");
  assert.match(dashboard, /<PlatformSettingsSection \/>/);
  assert.doesNotMatch(dashboard, /label="أعلام الميزات"/);
});

test("platform settings hub exposes every approved tab and action", () => {
  const hub = source("./sections/platform-settings.tsx");
  for (const tab of [
    "brand",
    "typography",
    "appearance",
    "header",
    "footer",
    "site",
    "preview",
    "notifications",
    "feature-flags",
  ]) {
    assert.match(hub, new RegExp(`value="${tab}"`));
  }
  assert.match(hub, /WhatsAppNotificationSettings/);
  assert.match(hub, /FeatureFlagsSection/);
  assert.match(hub, /"PUT",\s*"\/api\/admin\/site-settings"/);
  assert.match(hub, /\/api\/admin\/site-settings\/publish/);
  assert.match(hub, /\/api\/admin\/site-settings\/restore-published/);
  assert.match(hub, /buildSiteCssVariables/);
});

test("footer is data-driven and no longer hardcodes contact details", () => {
  const footer = source("../footer.tsx");
  assert.match(footer, /useSiteSettings/);
  assert.match(footer, /footer\.blocks/);
  assert.doesNotMatch(footer, /0533220646/);
  assert.doesNotMatch(footer, /info@rwqan\.sa/);
});

test("root layout applies published fonts, colors and metadata on the server", () => {
  const layout = source("../../app/layout.tsx");
  assert.match(layout, /buildSiteScopedCss/);
  assert.match(layout, /getSiteFontStylesheetUrls/);
  assert.match(layout, /data-site-theme="published"/);
  assert.match(layout, /generateMetadata/);
  assert.match(layout, /siteSettingsService\.getPublicSettings/);
});

test("site settings public and admin routes are registered", () => {
  const routes = source("../../../server/routes/index.ts");
  assert.match(routes, /import siteSettingsRoutes from "\.\/site-settings"/);
  assert.match(routes, /import adminSiteSettingsRoutes from "\.\/admin\/site-settings"/);
  assert.match(routes, /app\.use\(siteSettingsRoutes\)/);
  assert.match(routes, /app\.use\(adminSiteSettingsRoutes\)/);
});
