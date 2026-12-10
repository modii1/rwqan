import { Router } from "express";
import { siteSettingsService } from "../services/SiteSettingsService";

const router = Router();

/**
 * Public, read-only site settings. Only the published snapshot is ever
 * returned; drafts never leak to the public site.
 */
router.get("/api/site-settings", async (_req, res) => {
  try {
    const payload = await siteSettingsService.getPublicSettings();
    res.set("Cache-Control", "no-store, private");
    return res.json(payload);
  } catch (error) {
    console.error("Public site settings lookup failed:", error);
    // Fail safe: a public read must never break the page.
    return res.status(500).json({ error: "تعذر جلب إعدادات الموقع" });
  }
});

export default router;
