"use client";

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { queryClient, apiRequest } from "@/lib/queryClient";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { WhatsAppNotificationSettings } from "./settings";
import FeatureFlagsSection from "./feature-flags";
import {
  DEFAULT_SITE_SETTINGS,
  LATIN_FONTS,
  SITE_FONTS,
  WINTER_CATEGORIES,
  buildSiteCssVariables,
  getSiteFontOption,
  type SiteColorPalette,
  type SiteFooterBlock,
  type SiteHeaderSettings,
  type SiteLink,
  type SiteSettings,
  type WinterCampaignSettings,
  type WinterCategoryKey,
} from "@shared/siteSettings";
import type { Property } from "@shared/schema";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Eye,
  Flag,
  Globe,
  LayoutTemplate,
  Loader2,
  Palette,
  PanelBottom,
  PanelTop,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Snowflake,
  Trash2,
  Type,
} from "lucide-react";

interface SiteSettingsDraft extends SiteSettings {
  updatedAt: string | null;
  updatedByLabel?: string;
}

interface SiteSettingsPublished extends SiteSettings {
  publishedAt: string;
  publishedByLabel?: string;
}

interface SiteSettingsAdminView {
  draft: SiteSettingsDraft;
  published: SiteSettingsPublished | null;
}

const COLOR_FIELDS: { key: keyof SiteColorPalette; label: string }[] = [
  { key: "background", label: "الخلفية" },
  { key: "foreground", label: "النص الأساسي" },
  { key: "card", label: "خلفية البطاقات" },
  { key: "cardForeground", label: "نص البطاقات" },
  { key: "border", label: "الحدود" },
  { key: "primary", label: "اللون الأساسي" },
  { key: "primaryForeground", label: "نص اللون الأساسي" },
  { key: "secondary", label: "اللون الثانوي" },
  { key: "secondaryForeground", label: "نص اللون الثانوي" },
  { key: "button", label: "خلفية الأزرار" },
  { key: "buttonForeground", label: "نص الأزرار" },
  { key: "link", label: "الروابط" },
  { key: "muted", label: "خلفية هادئة" },
  { key: "mutedForeground", label: "نص هادئ" },
  { key: "accent", label: "لون التمييز" },
  { key: "accentForeground", label: "نص التمييز" },
  { key: "destructive", label: "الخطأ" },
  { key: "destructiveForeground", label: "نص الخطأ" },
  { key: "ring", label: "حلقة التركيز" },
  { key: "success", label: "النجاح" },
  { key: "warning", label: "التحذير" },
  { key: "info", label: "المعلومات" },
];

const BLOCK_TYPE_LABELS: Record<SiteFooterBlock["type"], string> = {
  brand: "هوية",
  links: "روابط",
  contact: "تواصل",
  social: "تواصل اجتماعي",
  apps: "تطبيقات",
  legal: "قانوني",
};

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

function stripMeta(settings: SiteSettingsDraft): SiteSettings {
  const { updatedAt, updatedByLabel, ...rest } = settings;
  void updatedAt;
  void updatedByLabel;
  return rest;
}

function reorder<T extends { order: number }>(
  items: T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next.map((item, position) => ({ ...item, order: position }));
}

function normalizeLinkOrders(links: SiteLink[]): SiteLink[] {
  return links.map((link, index) => ({ ...link, order: index }));
}

function normalizeBlockOrders(blocks: SiteFooterBlock[]): SiteFooterBlock[] {
  return blocks.map((block, index) => ({
    ...block,
    order: index,
    links: normalizeLinkOrders(block.links),
  }));
}

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ar-SA", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function withWinterBaseline(settings: SiteSettings): SiteSettings {
  const campaign = settings.winterCampaign;
  if (!campaign.enabled || campaign.baseline) return settings;
  return {
    ...settings,
    winterCampaign: {
      ...campaign,
      baseline: {
        appearance: settings.appearance,
        typography: settings.typography,
      },
    },
  };
}

export default function PlatformSettingsSection() {
  const { toast } = useToast();
  const router = useRouter();

  const { data, isLoading, isError, error, refetch } = useQuery<SiteSettingsAdminView>({
    queryKey: ["/api/admin/site-settings"],
  });

  const [draft, setDraft] = useState<SiteSettings | null>(null);
  const [routeUnavailable, setRouteUnavailable] = useState(false);

  useEffect(() => {
    if (data?.draft) {
      setDraft(stripMeta(data.draft));
      setRouteUnavailable(false);
    }
  }, [data]);

  // Graceful degradation: if the server process is still running an older
  // build without the new routes (404), show the defaults instead of a dead
  // page and clearly ask for a one-time restart before saving/publishing.
  useEffect(() => {
    if (isError && String(error ?? "").includes("404")) {
      setDraft((current) => current ?? DEFAULT_SITE_SETTINGS);
      setRouteUnavailable(true);
    }
  }, [isError, error]);

  const saveMutation = useMutation({
    mutationFn: async (settings: SiteSettings) => {
      const response = await apiRequest(
        "PUT",
        "/api/admin/site-settings",
        settings,
      );
      return (await response.json()) as SiteSettingsAdminView;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(["/api/admin/site-settings"], view);
      setDraft(stripMeta(view.draft));
      toast({ title: "تم حفظ المسودة", description: "لم يتم نشر التغييرات بعد." });
    },
    onError: (error: Error) => {
      toast({
        title: "تعذر حفظ المسودة",
        description: error.message.replace(/^\d+:\s*/, ""),
        variant: "destructive",
      });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest(
        "POST",
        "/api/admin/site-settings/publish",
      );
      return (await response.json()) as SiteSettingsAdminView;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(["/api/admin/site-settings"], view);
      toast({
        title: "تم نشر الإعدادات",
        description: "أصبحت التغييرات ظاهرة على الموقع العام.",
      });
      router.refresh();
    },
    onError: (error: Error) => {
      toast({
        title: "تعذر النشر",
        description: error.message.replace(/^\d+:\s*/, ""),
        variant: "destructive",
      });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest(
        "POST",
        "/api/admin/site-settings/restore-published",
      );
      return (await response.json()) as SiteSettingsAdminView;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(["/api/admin/site-settings"], view);
      setDraft(stripMeta(view.draft));
      toast({
        title: "تمت استعادة النسخة المنشورة",
        description: "تم نسخها إلى المسودة دون نشر.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "تعذر الاستعادة",
        description: error.message.replace(/^\d+:\s*/, ""),
        variant: "destructive",
      });
    },
  });

  const busy =
    saveMutation.isPending ||
    publishMutation.isPending ||
    restoreMutation.isPending;

  const update = (mutator: (current: SiteSettings) => SiteSettings) => {
    setDraft((current) => (current ? mutator(current) : current));
  };

  const patchTop = <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => {
    update((current) => ({
      ...current,
      [key]: { ...(current[key] as Record<string, unknown>), ...value },
    }));
  };

  const handleSave = async () => {
    if (!draft) return;
    await saveMutation.mutateAsync(withWinterBaseline(draft)).catch(() => undefined);
  };

  const handlePublish = async () => {
    if (!draft) return;
    try {
      // Persist the current editor state first, then publish that exact draft.
      await saveMutation.mutateAsync(withWinterBaseline(draft));
      await publishMutation.mutateAsync();
    } catch {
      // Errors are surfaced by the individual mutation handlers.
    }
  };

  const handleRestoreWinter = async () => {
    if (!draft) return;
    const confirmed = window.confirm(
      "سيتم إيقاف الحملة الشتوية واستعادة ألوان المنصة وخطوطها وترتيب الصفحة السابقة. لن يتم حذف أي عقارات أو حجوزات أو بيانات. هل تريد المتابعة؟",
    );
    if (!confirmed) return;
    const baseline = draft.winterCampaign.baseline;
    const restored: SiteSettings = {
      ...draft,
      appearance: baseline?.appearance ?? DEFAULT_SITE_SETTINGS.appearance,
      typography: baseline?.typography ?? DEFAULT_SITE_SETTINGS.typography,
      winterCampaign: {
        ...draft.winterCampaign,
        enabled: false,
        paused: true,
      },
    };
    setDraft(restored);
    try {
      await saveMutation.mutateAsync(restored);
      await publishMutation.mutateAsync();
      toast({
        title: "تمت استعادة الوضع الافتراضي",
        description: "أُوقفت الحملة الشتوية وأُعيدت إعدادات التصميم الأصلية ونُشرت.",
      });
    } catch {
      // Errors are surfaced by the individual mutation handlers.
    }
  };

  if (isLoading && !draft) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">جارٍ تحميل إعدادات المنصة...</p>
        </div>
      </div>
    );
  }

  if (isError && !routeUnavailable) {
    return (
      <Card className="p-8 text-center">
        <p className="mb-3 text-sm text-muted-foreground">تعذر تحميل إعدادات المنصة.</p>
        <Button onClick={() => refetch()}>إعادة المحاولة</Button>
      </Card>
    );
  }

  if (!draft) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">جارٍ تحميل إعدادات المنصة...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="platform-settings-hub">
      <Card className="border-primary/30 bg-gradient-to-l from-primary/10 via-card to-card">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ShieldCheck className="h-5 w-5 text-primary" />
                إعدادات المنصة
              </CardTitle>
              <CardDescription>
                الهوية والخطوط والألوان والهيدر والفوتر والموقع وSEO، مع المعاينة والنشر.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-[11px]">
                المسودة: {formatDate(data?.draft.updatedAt)}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                المنشور: {formatDate(data?.published?.publishedAt)}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSave} disabled={busy || routeUnavailable} data-testid="button-save-draft">
              {saveMutation.isPending ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="me-2 h-4 w-4" />
              )}
              حفظ المسودة
            </Button>
            <Button
              onClick={handlePublish}
              disabled={busy || routeUnavailable}
              data-testid="button-publish-settings"
            >
              {publishMutation.isPending ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="me-2 h-4 w-4" />
              )}
              نشر على الموقع
            </Button>
            <Button
              variant="outline"
              onClick={() => restoreMutation.mutate()}
              disabled={busy || !data?.published}
              data-testid="button-restore-published"
            >
              {restoreMutation.isPending ? (
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
              ) : (
                <RotateCcw className="me-2 h-4 w-4" />
              )}
              استعادة آخر نسخة منشورة
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            حفظ المسودة لا يغيّر الموقع العام. التغييرات تظهر للزوّار فقط بعد الضغط على «نشر».
          </p>
        </CardContent>
      </Card>

      {routeUnavailable ? (
        <div
          role="status"
          data-testid="site-settings-route-unavailable"
          className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <p className="font-bold">واجهة إعدادات المنصة غير مفعّلة بعد في هذه النسخة.</p>
          <p className="mt-1 leading-relaxed">
            المعروض الآن هو القيم الافتراضية فقط. لا يمكن الحفظ أو النشر قبل
            تفعيل واجهات الخادم الجديدة، ويتطلب ذلك إعادة تشغيل خدمة الاختبار
            مرة واحدة. لن يتم فقدان أي بيانات.
          </p>
        </div>
      ) : null}

      <Tabs defaultValue="brand" className="w-full">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/40 p-1">
          <TabsTrigger value="brand" className="gap-1 text-xs">
            <LayoutTemplate className="h-3.5 w-3.5" /> الهوية
          </TabsTrigger>
          <TabsTrigger value="typography" className="gap-1 text-xs">
            <Type className="h-3.5 w-3.5" /> الخطوط
          </TabsTrigger>
          <TabsTrigger value="appearance" className="gap-1 text-xs">
            <Palette className="h-3.5 w-3.5" /> الألوان والتصميم
          </TabsTrigger>
          <TabsTrigger value="header" className="gap-1 text-xs">
            <PanelTop className="h-3.5 w-3.5" /> الهيدر
          </TabsTrigger>
          <TabsTrigger value="footer" className="gap-1 text-xs">
            <PanelBottom className="h-3.5 w-3.5" /> الفوتر
          </TabsTrigger>
          <TabsTrigger value="site" className="gap-1 text-xs">
            <Globe className="h-3.5 w-3.5" /> الموقع وSEO
          </TabsTrigger>
          <TabsTrigger value="winter" className="gap-1 text-xs">
            <Snowflake className="h-3.5 w-3.5" /> الحملة الشتوية
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1 text-xs">
            <Eye className="h-3.5 w-3.5" /> المعاينة والنشر
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1 text-xs">
            <Bell className="h-3.5 w-3.5" /> الإشعارات
          </TabsTrigger>
          <TabsTrigger value="feature-flags" className="gap-1 text-xs">
            <Flag className="h-3.5 w-3.5" /> أعلام الميزات
          </TabsTrigger>
        </TabsList>

        <TabsContent value="brand" className="mt-3">
          <BrandTab draft={draft} patchTop={patchTop} />
        </TabsContent>

        <TabsContent value="typography" className="mt-3">
          <TypographyTab draft={draft} patchTop={patchTop} />
        </TabsContent>

        <TabsContent value="appearance" className="mt-3">
          <AppearanceTab draft={draft} update={update} patchTop={patchTop} />
        </TabsContent>

        <TabsContent value="header" className="mt-3">
          <HeaderTab draft={draft} patchTop={patchTop} update={update} />
        </TabsContent>

        <TabsContent value="footer" className="mt-3">
          <FooterTab draft={draft} update={update} />
        </TabsContent>

        <TabsContent value="site" className="mt-3">
          <SiteTab draft={draft} patchTop={patchTop} update={update} />
        </TabsContent>

        <TabsContent value="winter" className="mt-3">
          <WinterCampaignTab
            draft={draft}
            update={update}
            onRestore={handleRestoreWinter}
            busy={busy}
          />
        </TabsContent>

        <TabsContent value="preview" className="mt-3">
          <PreviewTab
            draft={draft}
            published={data?.published ?? null}
            draftUpdatedAt={data?.draft.updatedAt ?? null}
          />
        </TabsContent>

        <TabsContent value="notifications" className="mt-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">إعدادات الإشعارات</CardTitle>
              <CardDescription>
                نفس إعدادات واتساب الحالية، داخل مركز إعدادات المنصة.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <WhatsAppNotificationSettings />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="feature-flags" className="mt-3">
          <div className="mb-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            تحذير: أعلام الميزات تؤثر مباشرة على سلوك المنصة. المسار المباشر
            <span dir="ltr" className="mx-1 font-mono">/admin/feature-flags</span>
            لا يزال يعمل.
          </div>
          <FeatureFlagsSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared field primitives                                             */
/* ------------------------------------------------------------------ */

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold">{label}</Label>
      {children}
      {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  textarea,
  dir,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  textarea?: boolean;
  dir?: "rtl" | "ltr";
}) {
  return (
    <Field label={label} hint={hint}>
      {textarea ? (
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          dir={dir}
          rows={3}
        />
      ) : (
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          dir={dir}
        />
      )}
    </Field>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const parsed = Number(event.target.value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
      />
    </Field>
  );
}

function ToggleField({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
      <div>
        <p className="text-xs font-semibold">{label}</p>
        {hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Brand tab                                                           */
/* ------------------------------------------------------------------ */

function BrandTab({
  draft,
  patchTop,
}: {
  draft: SiteSettings;
  patchTop: <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => void;
}) {
  const brand = draft.brand;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">الهوية والعلامة التجارية</CardTitle>
        <CardDescription>اسم المنصة والشعار والنصوص التعريفية.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <TextField
          label="اسم المنصة"
          value={brand.name}
          onChange={(value) => patchTop("brand", { name: value })}
        />
        <TextField
          label="الاسم المختصر"
          value={brand.shortName}
          onChange={(value) => patchTop("brand", { shortName: value })}
        />
        <TextField
          label="الشعار النصي (Tagline)"
          value={brand.tagline}
          onChange={(value) => patchTop("brand", { tagline: value })}
        />
        <TextField
          label="رابط الشعار"
          value={brand.logoUrl}
          onChange={(value) => patchTop("brand", { logoUrl: value })}
          dir="ltr"
          hint="مسار داخلي يبدأ بـ/ أو رابط كامل http(s). رفع الملفات غير مفعّل في TEST."
        />
        <TextField
          label="رابط الشعار المصغر"
          value={brand.logoMarkUrl}
          onChange={(value) => patchTop("brand", { logoMarkUrl: value })}
          dir="ltr"
        />
        <TextField
          label="رابط الأيقونة (Favicon)"
          value={brand.faviconUrl}
          onChange={(value) => patchTop("brand", { faviconUrl: value })}
          dir="ltr"
        />
        <div className="md:col-span-2">
          <TextField
            label="وصف المنصة"
            value={brand.description}
            onChange={(value) => patchTop("brand", { description: value })}
            textarea
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Typography tab                                                      */
/* ------------------------------------------------------------------ */

function TypographyTab({
  draft,
  patchTop,
}: {
  draft: SiteSettings;
  patchTop: <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => void;
}) {
  const typography = draft.typography;
  const font = getSiteFontOption(typography.arabicFont);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">الخطوط والطباعة</CardTitle>
        <CardDescription>
          يُطبّق الخط على الموقع كاملًا عبر متغيرات CSS عند النشر.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <Field label="الخط العربي" hint={`الخط الحالي: ${font.label}`}>
          <Select
            value={typography.arabicFont}
            onValueChange={(value) =>
              patchTop("typography", {
                arabicFont: value as SiteSettings["typography"]["arabicFont"],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SITE_FONTS.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label} — {option.note}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="الخط اللاتيني">
          <Select
            value={typography.latinFont}
            onValueChange={(value) =>
              patchTop("typography", {
                latinFont: value as SiteSettings["typography"]["latinFont"],
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LATIN_FONTS.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label} — {option.note}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <NumberField
          label="حجم النص الأساسي (px)"
          value={typography.baseFontSize}
          min={12}
          max={22}
          onChange={(value) => patchTop("typography", { baseFontSize: value })}
        />
        <NumberField
          label="وزن العناوين"
          value={typography.headingWeight}
          min={400}
          max={900}
          step={100}
          onChange={(value) => patchTop("typography", { headingWeight: value })}
        />
        <NumberField
          label="مقياس العناوين"
          value={typography.headingScale}
          min={0.8}
          max={1.5}
          step={0.05}
          onChange={(value) => patchTop("typography", { headingScale: value })}
        />
        <NumberField
          label="ارتفاع السطر"
          value={typography.lineHeight}
          min={1.2}
          max={2.2}
          step={0.1}
          onChange={(value) => patchTop("typography", { lineHeight: value })}
        />
        <NumberField
          label="تباعد الحروف (em)"
          value={typography.letterSpacing}
          min={-0.05}
          max={0.2}
          step={0.01}
          onChange={(value) => patchTop("typography", { letterSpacing: value })}
        />
        <ToggleField
          label="تحسين تنعيم الخط"
          checked={typography.fontSmoothing}
          onChange={(value) => patchTop("typography", { fontSmoothing: value })}
        />
        <div className="md:col-span-2 rounded-lg border border-border/60 p-4">
          <p className="mb-1 text-[11px] text-muted-foreground">معاينة الخط</p>
          <p
            className="text-lg font-bold text-foreground"
            style={{ fontFamily: `'${font.family}', 'Cairo', sans-serif` }}
          >
            روقان — نُزل ورفاهية للشاليهات والاستراحات
          </p>
          <p
            className="text-sm text-muted-foreground"
            style={{ fontFamily: `'${font.family}', 'Cairo', sans-serif` }}
          >
            تجربة حجز سهلة ومميزة لعملائنا في منطقة القصيم.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Appearance tab                                                      */
/* ------------------------------------------------------------------ */

function PaletteEditor({
  palette,
  onChange,
}: {
  palette: SiteColorPalette;
  onChange: (next: SiteColorPalette) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {COLOR_FIELDS.map((field) => (
        <div key={field.key} className="space-y-1">
          <Label className="text-[11px] font-medium text-muted-foreground">
            {field.label}
          </Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={palette[field.key]}
              onChange={(event) =>
                onChange({
                  ...palette,
                  [field.key]: event.target.value,
                } as SiteColorPalette)
              }
              className="h-9 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5"
              aria-label={field.label}
            />
            <Input
              value={palette[field.key]}
              dir="ltr"
              onChange={(event) =>
                onChange({
                  ...palette,
                  [field.key]: event.target.value,
                } as SiteColorPalette)
              }
              className="font-mono text-xs"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function AppearanceTab({
  draft,
  update,
  patchTop,
}: {
  draft: SiteSettings;
  update: (mutator: (current: SiteSettings) => SiteSettings) => void;
  patchTop: <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => void;
}) {
  const appearance = draft.appearance;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">الألوان والتصميم</CardTitle>
          <CardDescription>
            تُطبّق الألوان والحواف والظلال على الموقع كاملًا عند النشر.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="نمط الأزرار">
            <Select
              value={appearance.buttonStyle}
              onValueChange={(value) =>
                patchTop("appearance", {
                  buttonStyle: value as SiteSettings["appearance"]["buttonStyle"],
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gradient">متدرّج ذهبي</SelectItem>
                <SelectItem value="solid">لون صلب</SelectItem>
                <SelectItem value="outline">محدّد</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="قوة الظلال">
            <Select
              value={appearance.shadowStrength}
              onValueChange={(value) =>
                patchTop("appearance", {
                  shadowStrength:
                    value as SiteSettings["appearance"]["shadowStrength"],
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون</SelectItem>
                <SelectItem value="soft">ناعم</SelectItem>
                <SelectItem value="medium">متوسط</SelectItem>
                <SelectItem value="strong">قوي</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <NumberField
            label="انحناء البطاقات (px)"
            value={appearance.cardRadius}
            min={0}
            max={32}
            onChange={(value) => patchTop("appearance", { cardRadius: value })}
          />
          <NumberField
            label="عرض المحتوى (px)"
            value={appearance.containerWidth}
            min={960}
            max={1600}
            step={10}
            onChange={(value) => patchTop("appearance", { containerWidth: value })}
          />
          <NumberField
            label="تباعد الأقسام (px)"
            value={appearance.sectionSpacing}
            min={12}
            max={64}
            onChange={(value) => patchTop("appearance", { sectionSpacing: value })}
          />
          <ToggleField
            label="وضع الجوال المضغوط"
            checked={appearance.mobileCompact}
            onChange={(value) => patchTop("appearance", { mobileCompact: value })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ألوان الوضع الفاتح</CardTitle>
        </CardHeader>
        <CardContent>
          <PaletteEditor
            palette={appearance.light}
            onChange={(light) =>
              update((current) => ({
                ...current,
                appearance: { ...current.appearance, light },
              }))
            }
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ألوان الوضع الداكن</CardTitle>
        </CardHeader>
        <CardContent>
          <PaletteEditor
            palette={appearance.dark}
            onChange={(dark) =>
              update((current) => ({
                ...current,
                appearance: { ...current.appearance, dark },
              }))
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Link editor                                                         */
/* ------------------------------------------------------------------ */

function LinkEditor({
  links,
  onChange,
  idPrefix,
}: {
  links: SiteLink[];
  onChange: (links: SiteLink[]) => void;
  idPrefix: string;
}) {
  const add = () => {
    onChange([
      ...links,
      {
        id: newId(idPrefix),
        label: "رابط جديد",
        href: "/",
        visible: true,
        order: links.length,
        icon: "custom",
        platform: "",
      },
    ]);
  };

  return (
    <div className="space-y-2">
      {links.map((link, index) => (
        <div
          key={link.id}
          className="grid grid-cols-1 gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-12 sm:items-center"
        >
          <Input
            className="sm:col-span-4"
            value={link.label}
            placeholder="النص"
            onChange={(event) =>
              onChange(
                links.map((item) =>
                  item.id === link.id
                    ? { ...item, label: event.target.value }
                    : item,
                ),
              )
            }
          />
          <Input
            className="sm:col-span-4 font-mono text-xs"
            dir="ltr"
            value={link.href}
            placeholder="/path or https://..."
            onChange={(event) =>
              onChange(
                links.map((item) =>
                  item.id === link.id
                    ? { ...item, href: event.target.value }
                    : item,
                ),
              )
            }
          />
          <div className="flex items-center gap-1 sm:col-span-4 sm:justify-end">
            <span className="me-1 text-[10px] text-muted-foreground">ظاهر</span>
            <Switch
              checked={link.visible}
              onCheckedChange={(value) =>
                onChange(
                  links.map((item) =>
                    item.id === link.id ? { ...item, visible: value } : item,
                  ),
                )
              }
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={index === 0}
              onClick={() => onChange(reorder(links, index, -1))}
              title="أعلى"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={index === links.length - 1}
              onClick={() => onChange(reorder(links, index, 1))}
              title="أسفل"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() =>
                onChange(
                  normalizeLinkOrders(
                    links.filter((item) => item.id !== link.id),
                  ),
                )
              }
              title="حذف"
            >
              <Trash2 className="h-3.5 w-3.5 text-red-500" />
            </Button>
          </div>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={add}>
        <Plus className="me-1 h-3.5 w-3.5" /> إضافة رابط
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header tab                                                          */
/* ------------------------------------------------------------------ */

function HeaderTab({
  draft,
  patchTop,
  update,
}: {
  draft: SiteSettings;
  patchTop: <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => void;
  update: (mutator: (current: SiteSettings) => SiteSettings) => void;
}) {
  const header = draft.header;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">الهيدر</CardTitle>
        <CardDescription>الشعار والنصوص وروابط القائمة وسلوك الهيدر.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="رابط شعار الهيدر (اختياري)"
            value={header.logoUrl}
            onChange={(value) => patchTop("header", { logoUrl: value })}
            dir="ltr"
            hint="اتركه فارغًا لاستخدام شعار الهوية."
          />
          <TextField
            label="عنوان الهيدر"
            value={header.title}
            onChange={(value) => patchTop("header", { title: value })}
          />
          <TextField
            label="العنوان الفرعي"
            value={header.subtitle}
            onChange={(value) => patchTop("header", { subtitle: value })}
          />
          <NumberField
            label="ارتفاع الهيدر (px)"
            value={header.height}
            min={56}
            max={96}
            onChange={(value) => patchTop("header", { height: value })}
          />
        </div>

        <div className="grid gap-2 md:grid-cols-2">
          <ToggleField
            label="إظهار الشعار"
            checked={header.showLogo}
            onChange={(value) => patchTop("header", { showLogo: value })}
          />
          <ToggleField
            label="إظهار زر الدخول"
            checked={header.showLogin}
            onChange={(value) => patchTop("header", { showLogin: value })}
          />
          <ToggleField
            label="إظهار زر الإدارة"
            checked={header.showAdmin}
            onChange={(value) => patchTop("header", { showAdmin: value })}
          />
          <ToggleField
            label="هيدر ثابت عند التمرير"
            checked={header.sticky}
            onChange={(value) => patchTop("header", { sticky: value })}
          />
          <ToggleField
            label="تأثير زجاجي"
            checked={header.glass}
            onChange={(value) => patchTop("header", { glass: value })}
          />
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold">روابط الهيدر</p>
          <LinkEditor
            idPrefix="header-link"
            links={header.links}
            onChange={(links) =>
              update((current) => ({
                ...current,
                header: {
                  ...current.header,
                  links,
                } satisfies SiteHeaderSettings,
              }))
            }
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Footer tab                                                          */
/* ------------------------------------------------------------------ */

function FooterTab({
  draft,
  update,
}: {
  draft: SiteSettings;
  update: (mutator: (current: SiteSettings) => SiteSettings) => void;
}) {
  const footer = draft.footer;

  const setBlocks = (blocks: SiteFooterBlock[]) =>
    update((current) => ({
      ...current,
      footer: { ...current.footer, blocks: normalizeBlockOrders(blocks) },
    }));

  const addBlock = (type: SiteFooterBlock["type"]) => {
    const labels: Record<SiteFooterBlock["type"], string> = {
      brand: "",
      links: "روابط جديدة",
      contact: "تواصل معنا",
      social: "تابعنا",
      apps: "تطبيقاتنا",
      legal: "قانوني",
    };
    setBlocks([
      ...footer.blocks,
      {
        id: newId("footer-block"),
        type,
        title: labels[type],
        description: "",
        showLogo: type === "brand",
        showPhone: type === "contact",
        showEmail: type === "contact",
        showAddress: type === "contact",
        links: [],
        visible: true,
        order: footer.blocks.length,
      },
    ]);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">الفوتر</CardTitle>
              <CardDescription>
                كل النصوص والأعمدة والروابط قابلة للتعديل والإظهار والإخفاء والترتيب.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(BLOCK_TYPE_LABELS) as SiteFooterBlock["type"][]).map(
                (type) => (
                  <Button
                    key={type}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => addBlock(type)}
                  >
                    <Plus className="me-1 h-3 w-3" />
                    {BLOCK_TYPE_LABELS[type]}
                  </Button>
                ),
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {footer.blocks.map((block, index) => (
            <Card key={block.id} className="border-border/60">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[10px]">
                      {BLOCK_TYPE_LABELS[block.type]}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {block.visible ? "ظاهر" : "مخفي"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Switch
                      checked={block.visible}
                      onCheckedChange={(value) =>
                        setBlocks(
                          footer.blocks.map((item) =>
                            item.id === block.id
                              ? { ...item, visible: value }
                              : item,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={index === 0}
                      onClick={() => setBlocks(reorder(footer.blocks, index, -1))}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={index === footer.blocks.length - 1}
                      onClick={() => setBlocks(reorder(footer.blocks, index, 1))}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() =>
                        setBlocks(
                          footer.blocks.filter((item) => item.id !== block.id),
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <TextField
                    label="عنوان العمود"
                    value={block.title}
                    onChange={(value) =>
                      setBlocks(
                        footer.blocks.map((item) =>
                          item.id === block.id ? { ...item, title: value } : item,
                        ),
                      )
                    }
                  />
                  <TextField
                    label="الوصف"
                    value={block.description}
                    onChange={(value) =>
                      setBlocks(
                        footer.blocks.map((item) =>
                          item.id === block.id
                            ? { ...item, description: value }
                            : item,
                        ),
                      )
                    }
                  />
                </div>

                {(block.type === "brand" || block.type === "contact") && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {block.type === "brand" && (
                      <ToggleField
                        label="إظهار الشعار"
                        checked={block.showLogo}
                        onChange={(value) =>
                          setBlocks(
                            footer.blocks.map((item) =>
                              item.id === block.id
                                ? { ...item, showLogo: value }
                                : item,
                            ),
                          )
                        }
                      />
                    )}
                    {block.type === "contact" && (
                      <>
                        <ToggleField
                          label="إظهار الهاتف"
                          checked={block.showPhone}
                          onChange={(value) =>
                            setBlocks(
                              footer.blocks.map((item) =>
                                item.id === block.id
                                  ? { ...item, showPhone: value }
                                  : item,
                              ),
                            )
                          }
                        />
                        <ToggleField
                          label="إظهار البريد"
                          checked={block.showEmail}
                          onChange={(value) =>
                            setBlocks(
                              footer.blocks.map((item) =>
                                item.id === block.id
                                  ? { ...item, showEmail: value }
                                  : item,
                              ),
                            )
                          }
                        />
                        <ToggleField
                          label="إظهار العنوان"
                          checked={block.showAddress}
                          onChange={(value) =>
                            setBlocks(
                              footer.blocks.map((item) =>
                                item.id === block.id
                                  ? { ...item, showAddress: value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </>
                    )}
                  </div>
                )}

                <div>
                  <p className="mb-1 text-[11px] font-semibold">روابط العمود</p>
                  <LinkEditor
                    idPrefix={`footer-link-${block.id}`}
                    links={block.links}
                    onChange={(links) =>
                      setBlocks(
                        footer.blocks.map((item) =>
                          item.id === block.id ? { ...item, links } : item,
                        ),
                      )
                    }
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">الشريط السفلي</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <TextField
            label="النص السفلي"
            value={footer.bottom.text}
            onChange={(value) =>
              update((current) => ({
                ...current,
                footer: {
                  ...current.footer,
                  bottom: { ...current.footer.bottom, text: value },
                },
              }))
            }
          />
          <TextField
            label="حقوق النشر"
            value={footer.bottom.copyright}
            onChange={(value) =>
              update((current) => ({
                ...current,
                footer: {
                  ...current.footer,
                  bottom: { ...current.footer.bottom, copyright: value },
                },
              }))
            }
            hint="استخدم {year} لإدراج السنة الحالية تلقائيًا."
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <ToggleField
              label="إظهار الشريط السفلي"
              checked={footer.bottom.visible}
              onChange={(value) =>
                update((current) => ({
                  ...current,
                  footer: {
                    ...current.footer,
                    bottom: { ...current.footer.bottom, visible: value },
                  },
                }))
              }
            />
            <ToggleField
              label="إظهار السنة تلقائيًا"
              checked={footer.bottom.showYear}
              onChange={(value) =>
                update((current) => ({
                  ...current,
                  footer: {
                    ...current.footer,
                    bottom: { ...current.footer.bottom, showYear: value },
                  },
                }))
              }
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Site + SEO tab                                                      */
/* ------------------------------------------------------------------ */

function SiteTab({
  draft,
  patchTop,
  update,
}: {
  draft: SiteSettings;
  patchTop: <K extends keyof SiteSettings>(
    key: K,
    value: Partial<SiteSettings[K]>,
  ) => void;
  update: (mutator: (current: SiteSettings) => SiteSettings) => void;
}) {
  const site = draft.site;
  const setContact = (value: Partial<SiteSettings["site"]["contact"]>) =>
    update((current) => ({
      ...current,
      site: {
        ...current.site,
        contact: { ...current.site.contact, ...value },
      },
    }));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">الموقع وبيانات التواصل</CardTitle>
          <CardDescription>
            المصدر الموحّد لبيانات التواصل المستخدمة في الفوتر وSEO.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <TextField
            label="اسم الموقع"
            value={site.name}
            onChange={(value) => patchTop("site", { name: value })}
          />
          <TextField
            label="وصف الموقع"
            value={site.description}
            onChange={(value) => patchTop("site", { description: value })}
          />
          <TextField
            label="رقم الهاتف"
            value={site.contact.phone}
            onChange={(value) => setContact({ phone: value })}
            dir="ltr"
          />
          <TextField
            label="البريد الإلكتروني"
            value={site.contact.email}
            onChange={(value) => setContact({ email: value })}
            dir="ltr"
          />
          <TextField
            label="رقم واتساب"
            value={site.contact.whatsapp}
            onChange={(value) => setContact({ whatsapp: value })}
            dir="ltr"
          />
          <TextField
            label="العنوان"
            value={site.contact.address}
            onChange={(value) => setContact({ address: value })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">SEO ومشاركة الروابط</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <TextField
            label="عنوان الصفحة الافتراضي"
            value={site.seo.defaultTitle}
            onChange={(value) => patchTop("site", { seo: { ...site.seo, defaultTitle: value } })}
          />
          <TextField
            label="الكلمات المفتاحية"
            value={site.seo.keywords}
            onChange={(value) => patchTop("site", { seo: { ...site.seo, keywords: value } })}
            hint="افصل بينها بفاصلة."
          />
          <div className="md:col-span-2">
            <TextField
              label="وصف SEO"
              value={site.seo.description}
              onChange={(value) =>
                patchTop("site", { seo: { ...site.seo, description: value } })
              }
              textarea
            />
          </div>
          <div className="md:col-span-2">
            <TextField
              label="صورة المشاركة"
              value={site.seo.socialImage}
              onChange={(value) =>
                patchTop("site", { seo: { ...site.seo, socialImage: value } })
              }
              dir="ltr"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Winter campaign tab                                                 */
/* ------------------------------------------------------------------ */

function WinterCampaignTab({
  draft,
  update,
  onRestore,
  busy,
}: {
  draft: SiteSettings;
  update: (mutator: (current: SiteSettings) => SiteSettings) => void;
  onRestore: () => void;
  busy: boolean;
}) {
  const campaign = draft.winterCampaign;
  const [propertySearch, setPropertySearch] = useState("");
  const { data: properties, isLoading: propertiesLoading } = useQuery<Property[]>({
    queryKey: ["/api/properties"],
  });
  const propertyList = properties ?? [];
  const selectedNumbers = campaign.featuredPropertyNumbers;
  const selectedProperties = selectedNumbers
    .map((number) => propertyList.find((property) => property.propertyNumber === number))
    .filter((property): property is Property => Boolean(property));
  const normalizedSearch = propertySearch.trim();
  const propertyOptions = propertyList
    .filter((property) => {
      if (!normalizedSearch) return true;
      return [property.propertyNumber, property.name, property.city]
        .filter(Boolean)
        .some((value) => String(value).includes(normalizedSearch));
    })
    .slice(0, 40);

  const setCampaign = (value: Partial<WinterCampaignSettings>) =>
    update((current) => ({
      ...current,
      winterCampaign: { ...current.winterCampaign, ...value },
    }));

  const setBanner = (value: Partial<WinterCampaignSettings["banner"]>) =>
    update((current) => ({
      ...current,
      winterCampaign: {
        ...current.winterCampaign,
        banner: { ...current.winterCampaign.banner, ...value },
      },
    }));

  const setTheme = (value: Partial<WinterCampaignSettings["theme"]>) =>
    update((current) => ({
      ...current,
      winterCampaign: {
        ...current.winterCampaign,
        theme: { ...current.winterCampaign.theme, ...value },
      },
    }));

  const setEnabled = (enabled: boolean) =>
    update((current) => ({
      ...current,
      winterCampaign: {
        ...current.winterCampaign,
        enabled,
        paused: enabled ? false : current.winterCampaign.paused,
        baseline:
          current.winterCampaign.baseline ??
          (enabled
            ? {
                appearance: current.appearance,
                typography: current.typography,
              }
            : null),
      },
    }));

  const moveCategory = (key: WinterCategoryKey, direction: -1 | 1) => {
    const order = [...campaign.categoryOrder];
    const index = order.indexOf(key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    setCampaign({ categoryOrder: order });
  };

  const toggleCategoryVisibility = (key: WinterCategoryKey, visible: boolean) => {
    const hidden = new Set(campaign.hiddenCategories);
    if (visible) hidden.delete(key);
    else hidden.add(key);
    setCampaign({ hiddenCategories: [...hidden] });
  };

  const toggleFeatured = (propertyNumber: string) => {
    const next = selectedNumbers.includes(propertyNumber)
      ? selectedNumbers.filter((number) => number !== propertyNumber)
      : [...selectedNumbers, propertyNumber].slice(0, 24);
    setCampaign({ featuredPropertyNumbers: next });
  };

  return (
    <div className="space-y-4">
      <Card className="border-primary/25">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Snowflake className="h-4 w-4 text-primary" />
                حملة حيّ الشتاء وحيّ ما جابه
              </CardTitle>
              <CardDescription>
                تحكم كامل في البنر والفلاتر والأقسام الشتوية دون التأثير على الحجوزات أو المدفوعات.
              </CardDescription>
            </div>
            <Badge
              variant={campaign.enabled && !campaign.paused ? "default" : "outline"}
              data-testid="winter-campaign-status"
            >
              {campaign.enabled && !campaign.paused
                ? "الحملة ظاهرة الآن"
                : campaign.enabled
                  ? "الحملة متوقفة مؤقتًا"
                  : "الحملة غير مفعّلة"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <ToggleField
            label="تفعيل الحملة الشتوية"
            hint="يعرض البنر والفلاتر والأقسام الشتوية على الصفحة الرئيسية."
            checked={campaign.enabled}
            onChange={setEnabled}
          />
          <ToggleField
            label="إيقاف الحملة مؤقتًا"
            hint="يخفي عناصر الحملة مع الحفاظ على كل إعداداتها لإعادة تشغيلها لاحقًا."
            checked={campaign.paused}
            onChange={(value) => setCampaign({ paused: value })}
          />
          <div className="md:col-span-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold">استعادة الوضع الافتراضي</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  توقف الحملة وتستعيد ألوان المنصة وخطوطها وترتيب الصفحة الأصلي من النسخة المحفوظة قبل الحملة، ثم تنشر الاستعادة. لا تُحذف أي بيانات.
                </p>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={onRestore}
                disabled={busy || !campaign.enabled}
                data-testid="button-restore-winter-defaults"
              >
                <RotateCcw className="me-1.5 h-4 w-4" />
                استعادة الوضع الافتراضي
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">البنر الرئيسي</CardTitle>
          <CardDescription>العبارات والصورة وزر الوجهات.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <ToggleField
            label="إظهار البنر"
            checked={campaign.banner.visible}
            onChange={(value) => setBanner({ visible: value })}
          />
          <TextField
            label="العبارة الرئيسية"
            value={campaign.banner.title}
            onChange={(value) => setBanner({ title: value })}
          />
          <TextField
            label="العبارة الثانوية"
            value={campaign.banner.subtitle}
            onChange={(value) => setBanner({ subtitle: value })}
          />
          <TextField
            label="الوصف القصير"
            value={campaign.banner.description}
            onChange={(value) => setBanner({ description: value })}
          />
          <TextField
            label="نص الزر"
            value={campaign.banner.ctaLabel}
            onChange={(value) => setBanner({ ctaLabel: value })}
          />
          <TextField
            label="صورة البنر"
            value={campaign.banner.imageUrl}
            onChange={(value) => setBanner({ imageUrl: value })}
            dir="ltr"
            hint="مسار داخلي يبدأ بـ/ أو رابط كامل http(s)."
          />
          <div className="md:col-span-2 overflow-hidden rounded-xl border border-border/60">
            <div className="relative h-44">
              <img
                src={campaign.banner.imageUrl}
                alt="معاينة صورة البنر"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(11,27,43,0.94),rgba(59,42,33,0.4))]" />
              <div className="relative z-10 flex h-full flex-col justify-center gap-2 p-5 text-right">
                <p className="text-2xl font-black text-[#f7f4ee]">{campaign.banner.title}</p>
                <p className="text-sm font-bold text-[#e8dcc8]">{campaign.banner.subtitle}</p>
                <p className="text-xs text-white/75">{campaign.banner.ctaLabel}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">الهوية الشتوية</CardTitle>
          <CardDescription>الخط والألوان المستخدمة داخل الحملة فقط.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="خط الحملة">
            <Select
              value={campaign.theme.fontId}
              onValueChange={(value) =>
                setTheme({ fontId: value as WinterCampaignSettings["theme"]["fontId"] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SITE_FONTS.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label} — {option.note}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid grid-cols-5 gap-2">
            {(
              [
                ["navy", "كحلي"],
                ["coffee", "قهوة"],
                ["beige", "بيج"],
                ["snow", "ثلجي"],
                ["copper", "نحاسي"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <Label className="text-[10px] text-muted-foreground">{label}</Label>
                <input
                  type="color"
                  value={campaign.theme[key]}
                  onChange={(event) => setTheme({ [key]: event.target.value })}
                  className="h-9 w-full cursor-pointer rounded border border-border bg-transparent p-0.5"
                  aria-label={label}
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ترتيب التصنيفات وظهورها</CardTitle>
          <CardDescription>
            الترتيب هنا يطابق ترتيب بطاقات الفلاتر على الصفحة. أول 4 تصنيفات ظاهرة تظهر أيضًا كمربعات تفاعلية داخل البنر. التصنيفات التي لا تدعمها بيانات العقارات تُخفى تلقائيًا.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {campaign.categoryOrder.map((key, index) => {
            const definition = WINTER_CATEGORIES.find((item) => item.key === key);
            if (!definition) return null;
            const heroRank = campaign.categoryOrder
              .filter((item) => !campaign.hiddenCategories.includes(item))
              .slice(0, 4)
              .indexOf(key);
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[11px] font-bold">
                    {index + 1}
                  </span>
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold">
                      {definition.label}
                      {heroRank >= 0 && (
                        <Badge variant="secondary" className="text-[9px]">
                          مربع البنر
                        </Badge>
                      )}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{definition.shortLabel}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={index === 0}
                    onClick={() => moveCategory(key, -1)}
                    aria-label={`رفع ${definition.label}`}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    disabled={index === campaign.categoryOrder.length - 1}
                    onClick={() => moveCategory(key, 1)}
                    aria-label={`خفض ${definition.label}`}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Switch
                    checked={!campaign.hiddenCategories.includes(key)}
                    onCheckedChange={(value) => toggleCategoryVisibility(key, value)}
                    aria-label={`إظهار ${definition.label}`}
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">العقارات المميزة للشتاء</CardTitle>
          <CardDescription>
            اختيار يدوي من العقارات الحقيقية فقط. عند ترك القائمة فارغة تُستخدم أول النتائج المطابقة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {selectedProperties.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedProperties.map((property) => (
                <span
                  key={property.propertyNumber}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11px]"
                >
                  {property.name || `عقار ${property.propertyNumber}`}
                  <button
                    type="button"
                    onClick={() => toggleFeatured(property.propertyNumber)}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label="إزالة"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              لم يتم اختيار عقارات بعد؛ سيُعرض المحتوى تلقائيًا من نتائج الشتاء الحقيقية.
            </p>
          )}
          <Input
            value={propertySearch}
            onChange={(event) => setPropertySearch(event.target.value)}
            placeholder="ابحث برقم العقار أو الاسم أو المدينة..."
            className="h-10"
          />
          <div className="max-h-56 overflow-y-auto rounded-lg border border-border/60">
            {propertiesLoading ? (
              <p className="p-3 text-xs text-muted-foreground">جارٍ تحميل العقارات...</p>
            ) : propertyOptions.length === 0 ? (
              <p className="p-3 text-xs text-muted-foreground">لا توجد عقارات مطابقة.</p>
            ) : (
              propertyOptions.map((property) => {
                const selected = selectedNumbers.includes(property.propertyNumber);
                return (
                  <button
                    key={property.propertyNumber}
                    type="button"
                    onClick={() => toggleFeatured(property.propertyNumber)}
                    className="flex w-full items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-right text-xs last:border-b-0 hover:bg-muted/50"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">
                        {property.name || `عقار ${property.propertyNumber}`}
                      </span>
                      <span className="block text-[10px] text-muted-foreground">
                        {property.propertyNumber} — {property.city}
                      </span>
                    </span>
                    {selected ? (
                      <Badge variant="secondary" className="shrink-0 text-[10px]">مضاف</Badge>
                    ) : (
                      <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )}
                  </button>
                );
              })
            )}
          </div>
          <p className="text-[10px] text-muted-foreground">
            الحد الأقصى 24 عقارًا. ترتيب الظهور يتبع ترتيب الإضافة.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">معاينة الحملة</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
            احفظ ثم انشر لتظهر التغييرات على الموقع. زر المعاينة يفتح الصفحة الرئيسية في تبويب جديد دون المساس ببيانات الإنتاج.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => window.open("/", "_blank", "noopener,noreferrer")}
          >
            <Eye className="me-1.5 h-4 w-4" />
            فتح معاينة الموقع
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Preview + publish tab                                               */
/* ------------------------------------------------------------------ */

function PreviewTab({
  draft,
  published,
  draftUpdatedAt,
}: {
  draft: SiteSettings;
  published: SiteSettingsPublished | null;
  draftUpdatedAt: string | null;
}) {
  const vars = useMemo(
    () => buildSiteCssVariables(draft) as unknown as CSSProperties,
    [draft],
  );

  const fontOption = getSiteFontOption(draft.typography.arabicFont);
  const headerLinks = [...draft.header.links]
    .filter((link) => link.visible)
    .sort((a, b) => a.order - b.order);
  const footerBlocks = [...draft.footer.blocks]
    .filter((block) => block.visible)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">المعاينة والنشر</CardTitle>
          <CardDescription>
            معاينة مباشرة للهوية والخط والألوان، ومعرفة ما هو منشور حاليًا.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-border/60 p-3 text-xs">
            <p className="mb-1 font-semibold">المسودة الحالية</p>
            <p className="text-muted-foreground">
              آخر حفظ: {formatDate(draftUpdatedAt)}
            </p>
            <p className="text-muted-foreground">
              الخط: {fontOption.label} — {fontOption.note}
            </p>
          </div>
          <div className="rounded-lg border border-border/60 p-3 text-xs">
            <p className="mb-1 font-semibold">النسخة المنشورة</p>
            {published ? (
              <p className="text-muted-foreground">
                منشورة في: {formatDate(published.publishedAt)}
                {published.publishedByLabel
                  ? ` — بواسطة ${published.publishedByLabel}`
                  : ""}
              </p>
            ) : (
              <p className="text-muted-foreground">لا توجد نسخة منشورة بعد (يُعرض التصميم الافتراضي).</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">معاينة مباشرة</CardTitle>
          <CardDescription>
            هذه معاينة داخلية فقط، ولا تؤثر على الموقع العام قبل النشر.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div style={vars} className="overflow-hidden rounded-xl border border-border">
            {/* Header preview */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3" style={{ background: "hsl(var(--background))" }}>
              <div className="flex items-center gap-2">
                {draft.header.showLogo ? (
                  <img
                    src={draft.header.logoUrl || draft.brand.logoMarkUrl || draft.brand.logoUrl || "/assets/logo-icon.png"}
                    alt={draft.brand.name}
                    className="h-8 w-auto"
                  />
                ) : (
                  <span className="text-sm font-bold" style={{ color: "hsl(var(--foreground))" }}>
                    {draft.header.title || draft.brand.name}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: "hsl(var(--muted-foreground))" }}>
                {headerLinks.map((link) => (
                  <span key={link.id}>{link.label}</span>
                ))}
              </div>
            </div>

            {/* Body preview */}
            <div className="space-y-3 p-5" style={{ background: "hsl(var(--background))" }}>
              <h3
                className="text-lg font-bold"
                style={{ color: "hsl(var(--foreground))", fontFamily: "var(--font-sans)" }}
              >
                {draft.brand.name} — {draft.brand.tagline}
              </h3>
              <p className="text-xs" style={{ color: "hsl(var(--muted-foreground))" }}>
                {draft.brand.description}
              </p>
              <div className="flex flex-wrap gap-2">
                <span
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                  style={{
                    background:
                      draft.appearance.buttonStyle === "gradient"
                        ? "linear-gradient(135deg, var(--site-button-gradient-start), var(--site-button-gradient-end))"
                        : draft.appearance.buttonStyle === "solid"
                          ? "var(--site-button-bg)"
                          : "transparent",
                    color:
                      draft.appearance.buttonStyle === "outline"
                        ? "hsl(var(--primary))"
                        : "var(--site-button-fg)",
                    border:
                      draft.appearance.buttonStyle === "outline"
                        ? "1px solid hsl(var(--primary))"
                        : "none",
                    borderRadius: "var(--site-button-radius)",
                  }}
                >
                  زر تجريبي
                </span>
                <span
                  className="rounded-lg border px-3 py-1.5 text-xs"
                  style={{
                    borderColor: "hsl(var(--border))",
                    color: "hsl(var(--primary))",
                    background: "hsl(var(--card))",
                  }}
                >
                  اللون الأساسي
                </span>
              </div>
            </div>

            {/* Footer preview */}
            <div className="border-t border-border px-4 py-4" style={{ background: "hsl(var(--card))" }}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {footerBlocks.slice(0, 3).map((block) => (
                  <div key={block.id} className="space-y-1 text-[11px]" style={{ color: "hsl(var(--muted-foreground))" }}>
                    {block.title ? (
                      <p className="font-bold" style={{ color: "hsl(var(--foreground))" }}>
                        {block.title}
                      </p>
                    ) : null}
                    {block.type === "contact" ? (
                      <>
                        {block.showPhone && draft.site.contact.phone ? <p>{draft.site.contact.phone}</p> : null}
                        {block.showEmail && draft.site.contact.email ? <p>{draft.site.contact.email}</p> : null}
                        {block.showAddress && draft.site.contact.address ? <p>{draft.site.contact.address}</p> : null}
                      </>
                    ) : block.type === "brand" ? (
                      <p>{block.description || draft.site.description}</p>
                    ) : (
                      block.links
                        .filter((link) => link.visible)
                        .sort((a, b) => a.order - b.order)
                        .slice(0, 4)
                        .map((link) => <p key={link.id}>{link.label}</p>)
                    )}
                  </div>
                ))}
              </div>
              {draft.footer.bottom.visible ? (
                <p className="mt-3 text-[10px]" style={{ color: "hsl(var(--muted-foreground))" }}>
                  {draft.footer.bottom.text}
                  {draft.footer.bottom.copyright
                    ? ` — ${draft.footer.bottom.copyright.replace("{year}", String(new Date().getFullYear()))}`
                    : ""}
                </p>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ألوان مختارة</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {COLOR_FIELDS.slice(0, 12).map((field) => (
              <div key={field.key} className="flex items-center gap-1 rounded-md border border-border/60 p-1.5">
                <span
                  className="h-4 w-4 rounded border border-border"
                  style={{ background: draft.appearance.light[field.key] }}
                />
                <span className="text-[10px] text-muted-foreground">
                  {field.label}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
