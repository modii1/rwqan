import { Router } from "express";
import { ownerCompletionFollowupService } from "../../services/OwnerCompletionFollowupService";
import { runOwnerCompletionFollowupWorker } from "../../services/OwnerCompletionFollowupWorker";

const router = Router();

function adminId(req: any): string {
  return String(req.sessionID || "admin");
}

router.get("/api/admin/owner-followups/settings", async (_req, res) => {
  try {
    res.json(await ownerCompletionFollowupService.getSettings());
  } catch (error) {
    console.error("Owner follow-up settings lookup failed:", error);
    res.status(500).json({ error: "تعذر جلب إعدادات المتابعة" });
  }
});

router.put("/api/admin/owner-followups/settings", async (req, res) => {
  try {
    const settings = await ownerCompletionFollowupService.saveSettings(
      req.body,
      adminId(req),
    );
    res.json(settings);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(400).json({ error: message });
  }
});

router.post("/api/admin/owner-followups/run", async (_req, res) => {
  try {
    const result = await runOwnerCompletionFollowupWorker();
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

router.get("/api/admin/owner-followups", async (_req, res) => {
  try {
    res.json(await ownerCompletionFollowupService.getDashboard());
  } catch (error) {
    console.error("Owner follow-up dashboard failed:", error);
    res.status(500).json({ error: "تعذر جلب لوحة متابعة الملاك" });
  }
});

router.get("/api/admin/owner-followups/:ownerAccountId", async (req, res) => {
  try {
    const detail = await ownerCompletionFollowupService.getOwnerDetail(
      req.params.ownerAccountId,
    );
    if (!detail) {
      return res.status(404).json({ error: "سجل المالك غير موجود" });
    }
    return res.json(detail);
  } catch (error) {
    console.error("Owner follow-up detail failed:", error);
    return res.status(500).json({ error: "تعذر جلب تفاصيل المالك" });
  }
});

router.post(
  "/api/admin/owner-followups/:propertyNumber/resend",
  async (req, res) => {
    try {
      const idempotencyKey =
        typeof req.body?.idempotencyKey === "string"
          ? req.body.idempotencyKey
          : "";
      if (!idempotencyKey) {
        return res.status(400).json({ error: "idempotencyKey مطلوب" });
      }
      const result = await ownerCompletionFollowupService.manualResend({
        propertyNumber: req.params.propertyNumber,
        adminId: adminId(req),
        idempotencyKey,
      });
      return res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return res.status(400).json({ error: message });
    }
  },
);

export default router;
