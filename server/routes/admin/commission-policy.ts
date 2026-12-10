import { Router } from "express";
import { commissionPolicyService } from "../../services/CommissionPolicyService";

const router = Router();

router.get("/api/admin/commission-policy", async (_req, res) => {
  try {
    const packages = await commissionPolicyService.listForAdmin();
    res.json({
      defaultRateBasisPoints: 1_000,
      packages,
    });
  } catch (error) {
    console.error("Commission policy lookup failed:", error);
    res.status(500).json({ error: "تعذر جلب سياسة العمولة" });
  }
});

router.put("/api/admin/commission-policy/:packageId", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = await commissionPolicyService.updatePackagePolicy(
      req.params.packageId,
      {
        ...(body.commissionRateBasisPoints !== undefined
          ? { commissionRateBasisPoints: Number(body.commissionRateBasisPoints) }
          : {}),
        ...(body.commissionExempt !== undefined
          ? { commissionExempt: body.commissionExempt === true }
          : {}),
        ...(body.commissionPolicyEffectiveFrom !== undefined
          ? {
              commissionPolicyEffectiveFrom:
                body.commissionPolicyEffectiveFrom === null
                  ? null
                  : String(body.commissionPolicyEffectiveFrom),
            }
          : {}),
        ...(body.commissionPolicyVersion !== undefined
          ? { commissionPolicyVersion: String(body.commissionPolicyVersion) }
          : {}),
      },
    );
    if (!updated) {
      return res.status(404).json({ error: "الباقة غير موجودة أو لا توجد حقول للتحديث" });
    }
    return res.json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(400).json({ error: message });
  }
});

export default router;
