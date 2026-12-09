"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

interface PropertyRow {
  propertyNumber: string;
  name: string;
  createdAt: string | null;
  daysSinceRegistration: number | null;
  verificationStatus: string | null;
  publicVisible: boolean;
  dataComplete: boolean;
  completionScore: number;
  missingFields: string[];
  subscriptionStatus: string | null;
  subscriptionEndDate: string | null;
  packageId: string | null;
  packageName: string | null;
  paymentStatus: string | null;
  lastMessageAt: string | null;
  lastMessageKind: string | null;
  nextMessageAt: string | null;
  nextMessageKind: string | null;
}

interface OwnerRow {
  ownerAccountId: string;
  phone: string;
  ownerStatus: string;
  ownerCreatedAt: string | null;
  properties: PropertyRow[];
  lastMessageAt: string | null;
  nextMessageAt: string | null;
  followUpActive: boolean;
}

interface Counts {
  totalOwners: number;
  ownersWithIncompleteData: number;
  ownersWithIncompleteVerification: number;
  inactiveSubscriptions: number;
  pastTenDays: number;
  hiddenProperties: number;
  eligibleProperties: number;
  activeSubscriptions: number;
  messagesSent: number;
  messagesFailed: number;
  followUpEnabled: boolean;
  termsVisible: boolean;
}

interface Dashboard {
  counts: Counts;
  owners: OwnerRow[];
  settings: {
    enabled: boolean;
    activationDate: string | null;
    delaysDays: number[];
    dailyLimit: number;
    manualResendCooldownMinutes: number;
    enabledForOwners: boolean;
  };
  terms: { visible: boolean; publishedAt: string | null; url: string };
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" });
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

const KPI: Array<{ key: keyof Counts; label: string }> = [
  { key: "totalOwners", label: "إجمالي الملاك" },
  { key: "ownersWithIncompleteData", label: "بانتظار استكمال البيانات" },
  { key: "ownersWithIncompleteVerification", label: "توثيق ناقص" },
  { key: "inactiveSubscriptions", label: "اشتراكات غير نشطة" },
  { key: "pastTenDays", label: "مرّ 10 أيام على التسجيل" },
  { key: "hiddenProperties", label: "عقارات مخفية" },
  { key: "eligibleProperties", label: "عقارات مؤهلة للظهور" },
  { key: "messagesSent", label: "رسائل مرسلة" },
  { key: "messagesFailed", label: "رسائل فاشلة" },
];

const OWNER_STATUS_LABELS: Record<string, string> = {
  active: "نشط",
  inactive: "غير نشط",
  suspended: "موقوف",
  legacy: "حساب قديم",
  unknown: "غير محدد",
};

const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  draft: "مسودة",
  incomplete: "بيانات ناقصة",
  pending: "بانتظار المراجعة",
  verified: "موثّق",
  approved: "معتمد",
  rejected: "مرفوض",
};

const JOB_KIND_LABELS: Record<string, string> = {
  welcome: "ترحيب",
  day_2: "تذكير اليوم 2",
  day_5: "متابعة اليوم 5",
  day_8: "تنبيه اليوم 8",
  day_10: "إشعار اليوم 10",
  manual: "إرسال يدوي",
};

const JOB_STATUS_LABELS: Record<string, string> = {
  pending: "بانتظار الإرسال",
  claimed: "قيد المعالجة",
  sent: "تم الإرسال",
  failed: "فشل",
  cancelled: "ملغاة",
};

function arabicStatus(
  labels: Record<string, string>,
  value: string | null | undefined,
  fallback = "غير محدد",
): string {
  if (!value) return fallback;
  return labels[value] ?? value;
}

function parseDelays(value: string): number[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((part) => Number(part.trim()))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 60),
    ),
  ].sort((a, b) => a - b);
}

function SettingsToggle({
  id,
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border bg-muted/20 p-3">
      <div className="space-y-1">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </div>
  );
}

export default function OwnerFollowupsSection() {
  const { toast } = useToast();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [activationDate, setActivationDate] = useState("");
  const [delays, setDelays] = useState("0,2,5,8,10");
  const [dailyLimit, setDailyLimit] = useState("50");
  const [cooldown, setCooldown] = useState("60");

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/owner-followups", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("failed");
      const data = (await response.json()) as Dashboard;
      setDashboard(data);
      setActivationDate(toLocalDateTime(data.settings.activationDate));
      setDelays((data.settings.delaysDays || [0, 2, 5, 8, 10]).join(","));
      setDailyLimit(String(data.settings.dailyLimit));
      setCooldown(String(data.settings.manualResendCooldownMinutes));
    } catch {
      toast({
        title: "تعذر تحميل متابعة الملاك",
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

  const counts = dashboard?.counts;
  const owners = useMemo(() => dashboard?.owners || [], [dashboard]);
  const scheduledDays = useMemo(() => parseDelays(delays), [delays]);

  const saveSettings = async (patch: Record<string, unknown>) => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/owner-followups/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "تعذر الحفظ");
      toast({ title: "تم حفظ إعدادات المتابعة" });
      await load();
    } catch (error) {
      toast({
        title: "تعذر حفظ الإعدادات",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const saveSchedule = () => {
    const parsedDelays = parseDelays(delays);
    const limit = Number(dailyLimit);
    const cooldownMinutes = Number(cooldown);
    const activation = activationDate ? new Date(activationDate) : null;

    if (parsedDelays.length === 0) {
      toast({
        title: "أضف موعدًا واحدًا على الأقل",
        description: "اكتب أرقام الأيام مفصولة بفاصلة، مثل: 0,2,5,8,10",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      toast({
        title: "الحد اليومي غير صحيح",
        description: "أدخل رقمًا بين 1 و500 رسالة في اليوم.",
        variant: "destructive",
      });
      return;
    }
    if (
      !Number.isInteger(cooldownMinutes) ||
      cooldownMinutes < 1 ||
      cooldownMinutes > 10080
    ) {
      toast({
        title: "فترة الانتظار غير صحيحة",
        description: "أدخل مدة بين دقيقة واحدة و10080 دقيقة (أسبوع).",
        variant: "destructive",
      });
      return;
    }
    if (activation && !Number.isFinite(activation.getTime())) {
      toast({
        title: "تاريخ البداية غير صحيح",
        variant: "destructive",
      });
      return;
    }

    void saveSettings({
      activationDate: activation ? activation.toISOString() : null,
      delaysDays: parsedDelays,
      dailyLimit: limit,
      manualResendCooldownMinutes: cooldownMinutes,
    });
  };

  const runNow = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/owner-followups/run", {
        method: "POST",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "تعذر التشغيل");
      toast({
        title: "تم تشغيل المتابعة",
        description: `مرسل: ${data?.dispatch?.sent ?? 0} · فاشل: ${
          data?.dispatch?.failed ?? 0
        }`,
      });
      await load();
    } catch (error) {
      toast({
        title: "تعذر تشغيل المتابعة",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (ownerId: string) => {
    try {
      const response = await fetch(
        `/api/admin/owner-followups/${encodeURIComponent(ownerId)}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("failed");
      setDetail(await response.json());
      setDetailOpen(true);
    } catch {
      toast({
        title: "تعذر جلب تفاصيل المالك",
        variant: "destructive",
      });
    }
  };

  const resend = async (propertyNumber: string) => {
    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await fetch(
        `/api/admin/owner-followups/${encodeURIComponent(
          propertyNumber,
        )}/resend`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idempotencyKey }),
        },
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "تعذر إعادة الإرسال");
      }
      toast({ title: "تم جدولة إعادة الإرسال اليدوي" });
      await load();
    } catch (error) {
      toast({
        title: "تعذر إعادة الإرسال",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return <div className="p-6 text-muted-foreground">جارٍ تحميل المتابعة...</div>;
  }

  return (
    <div className="space-y-4" data-testid="admin-owner-followups">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {KPI.map((item) => (
          <Card key={item.key}>
            <CardContent className="p-3">
              <p className="text-xs text-muted-foreground">{item.label}</p>
              <p className="mt-1 text-xl font-bold">
                {counts ? counts[item.key] : 0}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>إعدادات متابعة العقارات الجديدة</CardTitle>
          <CardDescription>
            رسائل تذكير آلية للملاك الذين لم يستكملوا بيانات عقاراتهم. لا تغيّر
            حالة الدفع أو التوثيق أو الاعتماد أو ظهور العقار.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 md:grid-cols-2">
            <SettingsToggle
              id="owner-followup-enabled"
              label="تفعيل النظام"
              description="عند الإيقاف يتوقف إنشاء الرسائل المجدولة، ولا تُرسل أي رسالة جديدة."
              checked={dashboard?.settings.enabled === true}
              disabled={busy}
              onCheckedChange={(checked) =>
                void saveSettings({ enabled: checked })
              }
            />
            <SettingsToggle
              id="owner-followup-channel"
              label="إرسال الرسائل للملاك"
              description="عند الإيقاف تُسجَّل الرسائل في السجل فقط دون إرسال عبر واتساب."
              checked={dashboard?.settings.enabledForOwners === true}
              disabled={busy}
              onCheckedChange={(checked) =>
                void saveSettings({ enabledForOwners: checked })
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-3 text-sm">
            <span className="font-medium">الشروط المنشورة:</span>
            <Badge variant={dashboard?.terms.visible ? "default" : "secondary"}>
              {dashboard?.terms.visible ? "منشورة ويظهر رابطها" : "غير منشورة"}
            </Badge>
            {dashboard?.terms.visible ? (
              <a
                href={dashboard.terms.url}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
              >
                عرض الشروط
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">
                انشر الشروط من «المحتوى والموقع ← الشروط والأحكام» ليظهر رابطها في
                الرسائل.
              </span>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="owner-followup-days">
              مواعيد الرسائل بعد إضافة العقار
            </Label>
            <Input
              id="owner-followup-days"
              value={delays}
              onChange={(event) => setDelays(event.target.value)}
              placeholder="0,2,5,8,10"
              dir="ltr"
              className="text-left"
            />
            <p className="text-xs text-muted-foreground">
              أرقام الأيام مفصولة بفاصلة (من 0 إلى 60). الرقم 0 يعني رسالة
              الترحيب فور إضافة العقار.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {scheduledDays.length === 0 ? (
                <span className="text-xs text-red-600">
                  لا توجد مواعيد صالحة بعد.
                </span>
              ) : (
                scheduledDays.map((day) => (
                  <Badge key={day} variant="outline">
                    {day === 0
                      ? "فور الإضافة"
                      : day === 1
                        ? "بعد يوم"
                        : day === 2
                          ? "بعد يومين"
                          : day <= 10
                            ? `بعد ${day} أيام`
                            : `بعد ${day} يومًا`}
                  </Badge>
                ))
              )}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="owner-followup-activation">بداية التفعيل</Label>
              <Input
                id="owner-followup-activation"
                type="datetime-local"
                value={activationDate}
                onChange={(event) => setActivationDate(event.target.value)}
                dir="ltr"
                className="text-left"
              />
              <p className="text-xs leading-5 text-muted-foreground">
                العقارات المضافة قبل هذا التاريخ لا تدخل في المتابعة. اتركه فارغًا
                لتشمل كل العقارات الجديدة.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="owner-followup-daily">
                الحد اليومي (رسالة/يوم)
              </Label>
              <Input
                id="owner-followup-daily"
                type="number"
                min={1}
                max={500}
                value={dailyLimit}
                onChange={(event) => setDailyLimit(event.target.value)}
                dir="ltr"
                className="text-left"
              />
              <p className="text-xs leading-5 text-muted-foreground">
                أقصى عدد رسائل يُرسل في اليوم الواحد.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="owner-followup-cooldown">
                فترة الانتظار بين الإرسالين (دقيقة)
              </Label>
              <Input
                id="owner-followup-cooldown"
                type="number"
                min={1}
                max={10080}
                value={cooldown}
                onChange={(event) => setCooldown(event.target.value)}
                dir="ltr"
                className="text-left"
              />
              <p className="text-xs leading-5 text-muted-foreground">
                تمنع تكرار الإرسال اليدوي لنفس العقار خلال هذه المدة.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <Button disabled={busy} onClick={saveSchedule}>
              حفظ الإعدادات
            </Button>
            <Button
              variant="outline"
              onClick={() => void runNow()}
              disabled={busy}
            >
              تشغيل المتابعة الآن
            </Button>
            <span className="text-xs text-muted-foreground">
              الحفظ لا يرسل رسائل. «تشغيل الآن» يعالج الرسائل المستحقة فقط.
            </span>
          </div>

          <p className="rounded-lg bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
            تبدأ المتابعة من <strong>تاريخ إضافة العقار</strong> للعقارات الجديدة
            الناقصة فقط، وتتوقف تلقائيًا عند اكتمال البيانات. لا تؤثر على الدفع أو
            التوثيق أو الاعتماد أو النشر.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>سجل الملاك</CardTitle>
          <CardDescription>
            حسابات الملاك المسجلين وحالة رسائل المتابعة لكل منهم.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {owners.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">
              لا توجد حسابات ملاك مسجلة.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {owners.length} حساب مالك — تُحدَّث القائمة عند كل زيارة أو بعد أي
                إجراء.
              </p>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr className="text-right">
                      <th className="p-2.5 font-medium">الجوال</th>
                      <th className="p-2.5 font-medium">حالة الحساب</th>
                      <th className="p-2.5 font-medium">المتابعة</th>
                      <th className="p-2.5 font-medium">العقارات</th>
                      <th className="p-2.5 font-medium">عقارات ناقصة</th>
                      <th className="p-2.5 font-medium">آخر رسالة</th>
                      <th className="p-2.5 font-medium">الرسالة القادمة</th>
                      <th className="p-2.5 font-medium">تفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {owners.map((owner) => {
                      const incomplete = owner.properties.filter(
                        (property) => !property.dataComplete,
                      ).length;
                      return (
                        <tr
                          key={owner.ownerAccountId}
                          className="border-t align-middle hover:bg-muted/20"
                        >
                          <td className="p-2.5 font-medium" dir="ltr">
                            {owner.phone || "—"}
                          </td>
                          <td className="p-2.5">
                            <Badge
                              variant={
                                owner.ownerStatus === "active"
                                  ? "default"
                                  : "secondary"
                              }
                            >
                              {arabicStatus(
                                OWNER_STATUS_LABELS,
                                owner.ownerStatus,
                                "غير نشط",
                              )}
                            </Badge>
                          </td>
                          <td className="p-2.5">
                            <Badge
                              variant={
                                owner.followUpActive ? "outline" : "secondary"
                              }
                            >
                              {owner.followUpActive ? "نشطة" : "متوقفة"}
                            </Badge>
                          </td>
                          <td className="p-2.5">{owner.properties.length}</td>
                          <td className="p-2.5">
                            {incomplete > 0 ? (
                              <Badge variant="secondary">{incomplete}</Badge>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </td>
                          <td className="p-2.5 text-xs text-muted-foreground">
                            {formatDate(owner.lastMessageAt)}
                          </td>
                          <td className="p-2.5 text-xs text-muted-foreground">
                            {formatDate(owner.nextMessageAt)}
                          </td>
                          <td className="p-2.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openDetail(owner.ownerAccountId)}
                            >
                              عرض
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تفاصيل المالك</DialogTitle>
          </DialogHeader>
          {detail ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge>
                  {arabicStatus(
                    OWNER_STATUS_LABELS,
                    detail.ownerStatus,
                    "غير نشط",
                  )}
                </Badge>
                <span dir="ltr">{detail.phone || "—"}</span>
                <span>تاريخ التسجيل: {formatDate(detail.ownerCreatedAt)}</span>
              </div>
              {detail.properties?.map((property: PropertyRow) => (
                <Card key={property.propertyNumber}>
                  <CardContent className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold">
                          {property.name} ({property.propertyNumber})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          التسجيل: {formatDate(property.createdAt)} · مضى:{" "}
                          {property.daysSinceRegistration ?? "—"} يوم · الاكتمال:{" "}
                          {property.completionScore}%
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Badge
                          variant={property.dataComplete ? "default" : "secondary"}
                        >
                          {property.dataComplete ? "بيانات مكتملة" : "بيانات ناقصة"}
                        </Badge>
                        <Badge variant="outline">
                          {arabicStatus(
                            VERIFICATION_STATUS_LABELS,
                            property.verificationStatus,
                            "بلا حالة",
                          )}
                        </Badge>
                        <Badge
                          variant={property.publicVisible ? "default" : "secondary"}
                        >
                          {property.publicVisible ? "ظاهر" : "مخفي"}
                        </Badge>
                      </div>
                    </div>
                    <div className="grid gap-2 text-xs md:grid-cols-2">
                      <p>
                        الاشتراك: {property.subscriptionStatus || "لا يوجد"} ·{" "}
                        {property.packageName || property.packageId || "—"}
                      </p>
                      <p>الدفع: {property.paymentStatus || "لا يوجد"}</p>
                      <p>آخر رسالة: {formatDate(property.lastMessageAt)}</p>
                      <p>الرسالة القادمة: {formatDate(property.nextMessageAt)}</p>
                    </div>
                    {property.missingFields.length > 0 ? (
                      <p className="text-xs text-red-600">
                        النواقص: {property.missingFields.join("، ")}
                      </p>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => resend(property.propertyNumber)}
                    >
                      إعادة إرسال يدوي
                    </Button>
                  </CardContent>
                </Card>
              ))}
              {detail.jobs?.length ? (
                <div>
                  <p className="mb-2 font-bold">سجل رسائل المتابعة</p>
                  <div className="space-y-1 text-xs">
                    {detail.jobs.slice(0, 30).map((job: any) => (
                      <div
                        key={job.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border p-2"
                      >
                        <span>
                          {job.propertyNumber} ·{" "}
                          {arabicStatus(JOB_KIND_LABELS, job.kind, "رسالة")} ·{" "}
                          {arabicStatus(JOB_STATUS_LABELS, job.status, "غير محدد")}
                        </span>
                        <span>{formatDate(job.scheduledAt)}</span>
                        {job.providerError ? (
                          <span className="text-red-600">{job.providerError}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
