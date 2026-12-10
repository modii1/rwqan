import { Router } from "express";
import {
  legalTermsService,
  LegalTermsError,
} from "../../services/LegalTermsService";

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

function sendTermsError(res: any, error: unknown) {
  if (error instanceof LegalTermsError) {
    return res.status(error.status).json({
      code: error.code,
      error: error.message,
    });
  }
  const message = error instanceof Error ? error.message : String(error);
  return res.status(400).json({ error: message });
}

router.get("/api/admin/terms", async (_req, res) => {
  try {
    res.json(await legalTermsService.getAdminView());
  } catch (error) {
    console.error("Admin terms lookup failed:", error);
    res.status(500).json({ error: "تعذر جلب الشروط" });
  }
});

router.put("/api/admin/terms", async (req, res) => {
  try {
    const view = await legalTermsService.saveDraft(
      req.body,
      adminId(req),
      adminLabel(req),
    );
    res.json(view);
  } catch (error) {
    sendTermsError(res, error);
  }
});

router.post("/api/admin/terms/publish", async (req, res) => {
  try {
    const view = await legalTermsService.publish(
      adminId(req),
      adminLabel(req) || "الإدارة",
    );
    res.json(view);
  } catch (error) {
    sendTermsError(res, error);
  }
});

router.post("/api/admin/terms/unpublish", async (req, res) => {
  try {
    const view = await legalTermsService.unpublish(adminId(req));
    res.json(view);
  } catch (error) {
    sendTermsError(res, error);
  }
});

router.post("/api/admin/terms/preview", async (req, res) => {
  try {
    res.json(legalTermsService.preview(req.body));
  } catch (error) {
    sendTermsError(res, error);
  }
});

export default router;
