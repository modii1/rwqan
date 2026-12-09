import { Router } from "express";
import { legalTermsService } from "../services/LegalTermsService";

const router = Router();

router.get("/api/terms", async (_req, res) => {
  try {
    const terms = await legalTermsService.getPublicTerms();
    if (!terms) {
      return res.status(404).json({ error: "الشروط والأحكام غير متاحة حالياً" });
    }
    res.set("Cache-Control", "no-store, private");
    return res.json(terms);
  } catch (error) {
    console.error("Public terms lookup failed:", error);
    return res.status(500).json({ error: "تعذر جلب الشروط والأحكام" });
  }
});

router.get("/api/terms/status", async (_req, res) => {
  try {
    const status = await legalTermsService.getStatus();
    res.set("Cache-Control", "no-store, private");
    return res.json(status);
  } catch (error) {
    console.error("Public terms status lookup failed:", error);
    return res.status(500).json({ error: "تعذر جلب حالة الشروط" });
  }
});

export default router;
