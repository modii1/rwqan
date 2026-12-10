import { Router } from "express";
import {
  siteSettingsService,
  SiteSettingsError,
} from "../../services/SiteSettingsService";

const router = Router();

function adminId(req: any): string {
  return String(req.sessionID || "admin");
}

function adminLabel(req: any): string | undefined {
  const label = req.body?.updatedByLabel;
  return typeof label === "string" && label.trim()
    ? label.trim().slice(0, 200)
    : undefined;
}

function sendSettingsError(res: any, error: unknown) {
  if (error instanceof SiteSettingsError) {
    return res.status(error.status).json({
      code: error.code,
      error: error.message,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  return res.status(400).json({ error: message });
}

router.get("/api/admin/site-settings", async (_req, res) => {
  try {
    res.json(await siteSettingsService.getAdminView());
  } catch (error) {
    console.error("Admin site settings lookup failed:", error);
    res.status(500).json({ error: "تعذر جلب إعدادات الموقع" });
  }
});

router.put("/api/admin/site-settings", async (req, res) => {
  try {
    const view = await siteSettingsService.saveDraft(
      req.body,
      adminId(req),
      adminLabel(req),
    );
    res.json(view);
  } catch (error) {
    sendSettingsError(res, error);
  }
});

router.post("/api/admin/site-settings/publish", async (req, res) => {
  try {
    const view = await siteSettingsService.publish(
      adminId(req),
      adminLabel(req) || "الإدارة",
    );
    res.json(view);
  } catch (error) {
    sendSettingsError(res, error);
  }
});

router.post("/api/admin/site-settings/restore-published", async (req, res) => {
  try {
    const view = await siteSettingsService.restorePublished(
      adminId(req),
      adminLabel(req),
    );
    res.json(view);
  } catch (error) {
    sendSettingsError(res, error);
  }
});

router.post("/api/admin/site-settings/preview", async (req, res) => {
  try {
    res.json(siteSettingsService.preview(req.body));
  } catch (error) {
    sendSettingsError(res, error);
  }
});

export default router;
