"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

interface PolicyRow {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  commissionRateBasisPoints: number;
  commissionExempt: boolean;
  commissionPolicyEffectiveFrom: string | null;
  commissionPolicyVersion: string;
  resolved: {
    rateBasisPoints: number;
    exempt: boolean;
    policyVersion: string;
    effectiveFrom: string | null;
    source: "package" | "legacy";
  };
}

interface EditState {
  ratePercent: string;
  exempt: boolean;
  effectiveFrom: string;
  version: string;
}

function toLocalDateTime(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function CommissionPolicySection() {
  const { toast } = useToast();
  const [rows, setRows] = useState<PolicyRow[]>([]);
  const [edits, setEdits] = useState<Record<string, EditState>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/commission-policy", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("failed");
      const data = (await response.json()) as { packages: PolicyRow[] };
      setRows(data.packages || []);
      const next: Record<string, EditState> = {};
      for (const row of data.packages || []) {
        next[row.id] = {
          ratePercent: String(row.commissionRateBasisPoints / 100),
          exempt: row.commissionExempt === true,
          effectiveFrom: toLocalDateTime(row.commissionPolicyEffectiveFrom),
          version: row.commissionPolicyVersion || "policy-v1",
        };
      }
      setEdits(next);
    } catch {
      toast({
        title: "تعذر تحميل سياسة العمولة",
        description: "حدّث الصفحة ثم حاول مرة أخرى.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (row: PolicyRow) => {
    const edit = edits[row.id];
    if (!edit) return;
    const percent = Number(edit.ratePercent);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      toast({
        title: "نسبة غير صالحة",
        description: "أدخل نسبة بين 0 و100.",
        variant: "destructive",
      });
      return;
    }
    setBusyId(row.id);
    try {
      const response = await fetch(
        `/api/admin/commission-policy/${encodeURIComponent(row.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commissionRateBasisPoints: Math.round(percent * 100),
            commissionExempt: edit.exempt,
            commissionPolicyEffectiveFrom: edit.effectiveFrom
              ? new Date(edit.effectiveFrom).toISOString()
              : null,
            commissionPolicyVersion: edit.version.trim() || "policy-v1",
          }),
        },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "تعذر حفظ السياسة");
      }
      toast({ title: `تم حفظ سياسة ${row.name}` });
      await load();
    } catch (error) {
      toast({
        title: "تعذر حفظ السياسة",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return <div className="p-6 text-muted-foreground">جارٍ تحميل السياسة...</div>;
  }

  return (
    <div className="space-y-4" data-testid="admin-commission-policy">
      <Card>
        <CardHeader>
          <CardTitle>سياسة العمولات والباقات</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            النسبة الافتراضية 10%. يمكن تخصيص نسبة أو إعفاء لكل باقة، مع تاريخ
            سريان. لا تُطبَّق التغييرات بأثر رجعي، ويُحفظ Snapshot للسياسة على
            الحجز عند تأكيده.
          </p>
          <p>
            حصة الشريك 50% نظام منفصل ولا تتأثر بهذه الإعدادات. تحصيل العمولة
            الجديد يبقى معطّلًا حتى تفعيل دورة اكتمال الإقامة بقرار مستقل.
          </p>
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            لا توجد باقات.
          </CardContent>
        </Card>
      ) : null}

      {rows.map((row) => {
        const edit = edits[row.id] || {
          ratePercent: "10",
          exempt: false,
          effectiveFrom: "",
          version: "policy-v1",
        };
        return (
          <Card key={row.id}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{row.name}</CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant={row.isActive ? "default" : "secondary"}>
                    {row.isActive ? "نشطة" : "غير نشطة"}
                  </Badge>
                  <Badge variant="outline">{row.type}</Badge>
                  <Badge variant="outline">
                    المطبق:{" "}
                    {row.resolved.exempt
                      ? "معفاة"
                      : `${row.resolved.rateBasisPoints / 100}%`}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-4">
              <div className="space-y-2">
                <Label>نسبة العمولة %</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={edit.ratePercent}
                  disabled={edit.exempt}
                  onChange={(event) =>
                    setEdits((current) => ({
                      ...current,
                      [row.id]: { ...edit, ratePercent: event.target.value },
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>تاريخ السريان</Label>
                <Input
                  type="datetime-local"
                  value={edit.effectiveFrom}
                  onChange={(event) =>
                    setEdits((current) => ({
                      ...current,
                      [row.id]: {
                        ...edit,
                        effectiveFrom: event.target.value,
                      },
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>إصدار السياسة</Label>
                <Input
                  value={edit.version}
                  onChange={(event) =>
                    setEdits((current) => ({
                      ...current,
                      [row.id]: { ...edit, version: event.target.value },
                    }))
                  }
                />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={edit.exempt}
                    onChange={(event) =>
                      setEdits((current) => ({
                        ...current,
                        [row.id]: { ...edit, exempt: event.target.checked },
                      }))
                    }
                  />
                  إعفاء كامل من العمولة
                </label>
                <Button
                  onClick={() => save(row)}
                  disabled={busyId === row.id}
                >
                  حفظ سياسة الباقة
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
