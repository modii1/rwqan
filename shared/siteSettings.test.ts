import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SITE_SETTINGS,
  SITE_FONT_IDS,
  buildSiteCssVariables,
  buildSiteScopedCss,
  getSiteFontFamilyStack,
  getSiteFontStylesheetUrl,
  getSiteFontStylesheetUrls,
  getSiteFontOption,
  hexToHsl,
  normalizeSiteFontId,
  normalizeSiteSettings,
  parseSiteSettings,
  sortSiteSettings,
  type SiteSettings,
} from "./siteSettings";

test("default site settings are valid and use the legacy design values", () => {
  const parsed = parseSiteSettings(DEFAULT_SITE_SETTINGS);
  assert.deepEqual(parsed, DEFAULT_SITE_SETTINGS);
  assert.equal(parsed.typography.arabicFont, "cairo");
  assert.equal(parsed.appearance.light.primary, "#b88d2b");
  assert.equal(parsed.site.contact.phone, "0533220646");
});

test("normalizeSiteSettings fills missing fields from defaults", () => {
  const normalized = normalizeSiteSettings({ brand: { name: "منصة جديدة" } });
  assert.equal(normalized.brand.name, "منصة جديدة");
  assert.equal(normalized.typography.arabicFont, "cairo");
  assert.equal(normalized.appearance.light.primary, "#b88d2b");
  assert.ok(normalized.footer.blocks.length > 0);
});

test("normalizeSiteSettings never throws and falls back to defaults", () => {
  const normalized = normalizeSiteSettings({ appearance: "not-an-object" });
  assert.deepEqual(normalized.appearance, DEFAULT_SITE_SETTINGS.appearance);
});

test("parseSiteSettings rejects invalid colors", () => {
  const invalid = {
    ...DEFAULT_SITE_SETTINGS,
    appearance: {
      ...DEFAULT_SITE_SETTINGS.appearance,
      light: {
        ...DEFAULT_SITE_SETTINGS.appearance.light,
        primary: "gold",
      },
    },
  };
  assert.throws(() => parseSiteSettings(invalid));
});

test("parseSiteSettings rejects asset URLs that are neither / nor http(s)", () => {
  const invalid = {
    ...DEFAULT_SITE_SETTINGS,
    brand: {
      ...DEFAULT_SITE_SETTINGS.brand,
      logoUrl: "javascript:alert(1)",
    },
  };
  assert.throws(() => parseSiteSettings(invalid));
});

test("font ids are normalized safely", () => {
  assert.equal(normalizeSiteFontId("tajawal"), "tajawal");
  assert.equal(normalizeSiteFontId("nope"), "cairo");
  assert.equal(normalizeSiteFontId(undefined), "cairo");
  for (const id of SITE_FONT_IDS) {
    assert.equal(normalizeSiteFontId(id), id);
  }
  assert.match(getSiteFontFamilyStack("alexandria"), /Alexandria/);
  assert.match(getSiteFontStylesheetUrl(), /fonts\.googleapis\.com/);
  assert.match(getSiteFontStylesheetUrl(), /family=Cairo/);
});

test("the Thmanyah font is selectable and loaded from its own stylesheet", () => {
  assert.ok((SITE_FONT_IDS as readonly string[]).includes("thmanyah"));
  const option = getSiteFontOption("thmanyah");
  assert.equal(option.family, "Thmanyah Sans");
  assert.match(option.stylesheetUrl ?? "", /thmanyah-font-web/);
  assert.match(getSiteFontFamilyStack("thmanyah"), /Thmanyah Sans/);

  const urls = getSiteFontStylesheetUrls();
  assert.ok(urls.some((url) => url.includes("fonts.googleapis.com")));
  assert.ok(urls.some((url) => url.includes("thmanyah-font-web")));
  // Google Fonts must not be asked for a family it does not host.
  assert.doesNotMatch(getSiteFontStylesheetUrl(), /Thmanyah/);
});

test("hexToHsl converts the legacy gold to an HSL triple", () => {
  const hsl = hexToHsl("#b88d2b");
  const parts = hsl.split(" ");
  assert.equal(parts.length, 3);
  assert.ok(parts[0].endsWith("deg") === false);
  assert.match(hsl, /^\d+ \d+% \d+%$/);
  assert.equal(hexToHsl("not-a-color"), "0 0% 0%");
});

test("sortSiteSettings normalizes link and footer order", () => {
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    header: {
      ...DEFAULT_SITE_SETTINGS.header,
      links: [
        { id: "b", label: "ب", href: "/b", visible: true, order: 5, icon: "custom", platform: "" },
        { id: "a", label: "أ", href: "/a", visible: true, order: 1, icon: "custom", platform: "" },
      ],
    },
    footer: {
      ...DEFAULT_SITE_SETTINGS.footer,
      blocks: [
        { ...DEFAULT_SITE_SETTINGS.footer.blocks[0], id: "second", order: 9 },
        { ...DEFAULT_SITE_SETTINGS.footer.blocks[0], id: "first", order: 2 },
      ],
    },
  };
  const sorted = sortSiteSettings(settings);
  assert.deepEqual(
    sorted.header.links.map((link) => link.id),
    ["a", "b"],
  );
  assert.deepEqual(
    sorted.header.links.map((link) => link.order),
    [0, 1],
  );
  assert.deepEqual(
    sorted.footer.blocks.map((block) => block.id),
    ["first", "second"],
  );
});

test("CSS generation exposes theme variables and the scoped selector", () => {
  const vars = buildSiteCssVariables(DEFAULT_SITE_SETTINGS);
  assert.equal(vars["--primary"], hexToHsl("#b88d2b"));
  assert.match(vars["--font-sans"], /Cairo/);
  assert.ok(vars["--radius-lg"].endsWith("px"));
  assert.ok(vars["--site-button-bg"]);

  const css = buildSiteScopedCss(DEFAULT_SITE_SETTINGS);
  assert.match(css, /html\[data-site-theme="published"\]\{/);
  assert.match(css, /--primary:/);
  assert.match(css, /body\{font-family:var\(--font-sans\)/);
});
