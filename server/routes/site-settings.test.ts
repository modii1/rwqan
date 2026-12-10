import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import { siteSettingsService } from "../services/SiteSettingsService";
import { DEFAULT_SITE_SETTINGS } from "../../shared/siteSettings";
import publicSiteSettingsRouter from "./site-settings";

const originalGetPublicSettings = siteSettingsService.getPublicSettings;

test.afterEach(() => {
  siteSettingsService.getPublicSettings = originalGetPublicSettings;
});

async function withServer(
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(publicSiteSettingsRouter);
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

test("public site settings returns only the published snapshot", async () => {
  siteSettingsService.getPublicSettings = async () => ({
    settings: DEFAULT_SITE_SETTINGS,
    publishedAt: "2026-01-01T00:00:00.000Z",
  });

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/site-settings`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    const body = await response.json();
    assert.equal(body.publishedAt, "2026-01-01T00:00:00.000Z");
    assert.equal(body.settings.typography.arabicFont, "cairo");
    assert.equal(body.settings.site.contact.phone, "0533220646");
    assert.equal(body.draft, undefined);
  });
});

test("public site settings fails safe when the lookup throws", async () => {
  siteSettingsService.getPublicSettings = async () => {
    throw new Error("firestore down");
  };

  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/site-settings`);
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.ok(body.error);
  });
});
