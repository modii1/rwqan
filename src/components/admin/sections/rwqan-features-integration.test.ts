import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

test("admin terms screen is wired to draft, publish, visibility and preview APIs", () => {
  const source = read("./terms.tsx");
  assert.match(source, /\/api\/admin\/terms/);
  assert.match(source, /\/api\/admin\/terms\/publish/);
  assert.match(source, /\/api\/admin\/terms\/unpublish/);
  assert.match(source, /isVisible/);
  assert.match(source, /معاينة/);
  assert.match(source, /sortSections/);
});

test("commission policy screen edits per-package rate, exemption and effective date", () => {
  const source = read("./commission-policy.tsx");
  assert.match(source, /\/api\/admin\/commission-policy/);
  assert.match(source, /commissionRateBasisPoints/);
  assert.match(source, /commissionExempt/);
  assert.match(source, /commissionPolicyEffectiveFrom/);
  assert.match(source, /تاريخ السريان/);
});

test("owner follow-up screen exposes settings, run, resend and separate state columns", () => {
  const source = read("./owner-followups.tsx");
  assert.match(source, /\/api\/admin\/owner-followups/);
  assert.match(source, /\/api\/admin\/owner-followups\/run/);
  assert.match(source, /\/resend/);
  assert.match(source, /manualResendCooldownMinutes/);
  assert.match(source, /الدفع/);
  assert.match(source, /الاشتراك/);
  assert.match(source, /النواقص/);
});

test("public terms page and footer link are present and status-gated", () => {
  const footer = read("../../footer.tsx");
  const termsPage = read("../../../app/terms/page.tsx");
  const client = read("../../terms/terms-page-client.tsx");
  assert.match(footer, /\/api\/terms\/status/);
  assert.match(footer, /href="\/terms"/);
  assert.match(termsPage, /TermsPageClient/);
  assert.match(client, /\/api\/terms/);
  assert.match(client, /الشروط والأحكام/);
});
