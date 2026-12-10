import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import {
  siteSettingsService,
  SiteSettingsError,
  type SiteSettingsAdminView,
} from "../../services/SiteSettingsService";
import { DEFAULT_SITE_SETTINGS } from "../../../shared/siteSettings";
import adminSiteSettingsRouter from "./site-settings";

function view(): SiteSettingsAdminView {
  return {
    draft: { ...DEFAULT_SITE_SETTINGS, updatedAt: null },
    published: null,
  };
}

const originals = {
  getAdminView: siteSettingsService.getAdminView,
  saveDraft: siteSettingsService.saveDraft,
  publish: siteSettingsService.publish,
  restorePublished: siteSettingsService.restorePublished,
  preview: siteSettingsService.preview,
};

test.afterEach(() => {
  siteSettingsService.getAdminView = originals.getAdminView;
  siteSettingsService.saveDraft = originals.saveDraft;
  siteSettingsService.publish = originals.publish;
  siteSettingsService.restorePublished = originals.restorePublished;
  siteSettingsService.preview = originals.preview;
});

async function withServer(
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use(adminSiteSettingsRouter);
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  try {
    const { port } = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test("admin view returns draft and published", async () => {
  siteSettingsService.getAdminView = async () => view();

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/site-settings`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.draft.typography.arabicFont, "cairo");
    assert.equal(body.published, null);
  });
});

test("saving a draft forwards the payload and editor label", async () => {
  let captured: { input: unknown; adminId: string; label?: string } | null = null;
  siteSettingsService.saveDraft = async (input, adminId, label) => {
    captured = { input, adminId, label };
    return view();
  };

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/site-settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...DEFAULT_SITE_SETTINGS,
        updatedByLabel: "مدير الاختبار",
      }),
    });
    assert.equal(response.status, 200);
    assert.ok(captured);
    assert.equal(captured!.label, "مدير الاختبار");
    assert.equal(
      (captured!.input as any).brand.name,
      DEFAULT_SITE_SETTINGS.brand.name,
    );
  });
});

test("validation errors are mapped to their status and code", async () => {
  siteSettingsService.saveDraft = async () => {
    throw new SiteSettingsError("SITE_SETTINGS_INVALID", 400, "لون غير صالح");
  };

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/admin/site-settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.code, "SITE_SETTINGS_INVALID");
    assert.equal(body.error, "لون غير صالح");
  });
});

test("publish and restore endpoints delegate to the service", async () => {
  let published = false;
  let restored = false;
  siteSettingsService.publish = async () => {
    published = true;
    return view();
  };
  siteSettingsService.restorePublished = async () => {
    restored = true;
    return view();
  };

  await withServer(async (baseUrl) => {
    const publishResponse = await fetch(
      `${baseUrl}/api/admin/site-settings/publish`,
      { method: "POST" },
    );
    assert.equal(publishResponse.status, 200);

    const restoreResponse = await fetch(
      `${baseUrl}/api/admin/site-settings/restore-published`,
      { method: "POST" },
    );
    assert.equal(restoreResponse.status, 200);
  });

  assert.equal(published, true);
  assert.equal(restored, true);
});

test("preview validates without persisting", async () => {
  let received: unknown = null;
  siteSettingsService.preview = (input) => {
    received = input;
    return { settings: DEFAULT_SITE_SETTINGS };
  };

  await withServer(async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/api/admin/site-settings/preview`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand: { name: "معاينة" } }),
      },
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.settings.brand.name, DEFAULT_SITE_SETTINGS.brand.name);
  });

  assert.deepEqual(received, { brand: { name: "معاينة" } });
});
