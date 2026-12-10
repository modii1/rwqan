"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";

interface TermsSection {
  id: string;
  title: string;
  body: string;
  isVisible: boolean;
  sortOrder: number;
}

interface TermsDraft {
  title: string;
  intro: string;
  sections: TermsSection[];
  isVisible: boolean;
  updatedAt: string | null;
  updatedByLabel?: string;
}

interface TermsPublished {
  title: string;
  intro: string;
  sections: TermsSection[];
  isVisible: boolean;
  publishedAt: string;
  publishedByLabel?: string;
}

interface TermsAdminView {
  draft: TermsDraft;
  published: TermsPublished | null;
}

const EMPTY_DRAFT: TermsDraft = {
  title: "الشروط والأحكام",
  intro: "",
  sections: [],
  isVisible: true,
  updatedAt: null,
};

function sortSections(sections: TermsSection[]): TermsSection[] {
  return [...sections]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((section, index) => ({ ...section, sortOrder: index }));
}

export default function TermsSection() {
  const { toast } = useToast();
  const [draft, setDraft] = useState<TermsDraft>(EMPTY_DRAFT);
  const [published, setPublished] = useState<TermsPublished | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [adminLabel, setAdminLabel] = useState("الإدارة");

  const load = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/terms", { cache: "no-store" });
      if (!response.ok) throw new Error("failed");
      const data = (await response.json()) as TermsAdminView;
      setDraft(
        data.draft
          ? { ...data.draft, sections: sortSections(data.draft.sections) }
          : EMPTY_DRAFT,
      );
      setPublished(data.published || null);
      if (data.draft?.updatedByLabel) setAdminLabel(data.draft.updatedByLabel);
    } catch {
      toast({
        title: "تعذر تحميل الشروط",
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

  const visibleSections = useMemo(
    () =>
      [...draft.sections]
        .filter((section) => section.isVisible)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [draft.sections],
  );

  const updateSection = (index: number, patch: Partial<TermsSection>) => {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section, position) =>
        position === index ? { ...section, ...patch } : section,
      ),
    }));
  };

  const addSection = () => {
    setDraft((current) => ({
      ...current,
      sections: [
        ...current.sections,
        {
          id: crypto.randomUUID(),
          title: "",
          body: "",
          isVisible: true,
          sortOrder: current.sections.length,
        },
      ],
    }));
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.sections.length) return current;
      const copy = [...current.sections];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return { ...current, sections: sortSections(copy) };
    });
  };

  const removeSection = (index: number) => {
    setDraft((current) => ({
      ...current,
      sections: sortSections(
        current.sections.filter((_, position) => position !== index),
      ),
    }));
  };

  const saveDraft = async (): Promise<boolean> => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/terms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: draft.title,
          intro: draft.intro,
          sections: sortSections(draft.sections),
          isVisible: draft.isVisible,
          updatedByLabel: adminLabel,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "تعذر حفظ المسودة");
      }
      setDraft(data.draft);
      setPublished(data.published || null);
      toast({ title: "تم حفظ المسودة" });
      return true;
    } catch (error) {
      toast({
        title: "تعذر حفظ المسودة",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    setBusy(true);
    try {
      const saved = await saveDraft();
      if (!saved) return;
      const response = await fetch("/api/admin/terms/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updatedByLabel: adminLabel }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || "تعذر نشر الشروط");
      }
      setPublished(data.published || null);
      toast({ title: "تم نشر الشروط والأحكام" });
    } catch (error) {
      toast({
        title: "تعذر نشر الشروط",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/terms/unpublish", {
        method: "POST",
      });
      if (!response.ok) throw new Error("تعذر إلغاء النشر");
      setPublished(null);
      toast({ title: "تم إخفاء الشروط عن العامة" });
    } catch (error) {
      toast({
        title: "تعذر إلغاء النشر",
        description: error instanceof Error ? error.message : "خطأ غير متوقع",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-muted-foreground">جارٍ تحميل الشروط...</div>;
  }

  return (
    <div className="space-y-4" data-testid="admin-terms-section">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>الشروط والأحكام</CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant={published ? "default" : "secondary"}>
                {published ? "منشورة" : "مسودة / غير منشورة"}
              </Badge>
              {published ? (
                <Badge variant="outline">
                  آخر نشر:{" "}
                  {new Date(published.publishedAt).toLocaleString("ar-SA", {
                    timeZone: "Asia/Riyadh",
                  })}
                </Badge>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Label>عنوان الصفحة</Label>
              <Input
                value={draft.title}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                data-testid="terms-title"
              />
            </div>
            <div className="space-y-2">
              <Label>اسم المسؤول عن التعديل</Label>
              <Input
                value={adminLabel}
                onChange={(event) => setAdminLabel(event.target.value)}
                data-testid="terms-admin-label"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>المقدمة</Label>
            <Textarea
              value={draft.intro}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  intro: event.target.value,
                }))
              }
              rows={4}
              data-testid="terms-intro"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.isVisible}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  isVisible: event.target.checked,
                }))
              }
              data-testid="terms-visible"
            />
            إظهار رابط الصفحة في الفوتر عند النشر
          </label>

          <div className="flex flex-wrap gap-2">
            <Button onClick={addSection} variant="outline" disabled={busy}>
              إضافة قسم
            </Button>
            <Button onClick={() => setPreview((value) => !value)} variant="outline">
              {preview ? "إغلاق المعاينة" : "معاينة"}
            </Button>
            <Button onClick={saveDraft} disabled={busy}>
              حفظ المسودة
            </Button>
            <Button onClick={publish} disabled={busy}>
              نشر
            </Button>
            {published ? (
              <Button onClick={unpublish} variant="destructive" disabled={busy}>
                إلغاء النشر
              </Button>
            ) : null}
          </div>
          {draft.updatedAt ? (
            <p className="text-xs text-muted-foreground">
              آخر تعديل للمسودة:{" "}
              {new Date(draft.updatedAt).toLocaleString("ar-SA", {
                timeZone: "Asia/Riyadh",
              })}
              {draft.updatedByLabel ? ` — ${draft.updatedByLabel}` : ""}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>الأقسام</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {draft.sections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              لا توجد أقسام. أضف قسمًا ثم احفظ المسودة.
            </p>
          ) : null}
          {draft.sections.map((section, index) => (
            <div key={section.id} className="rounded-lg border p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={section.title}
                  placeholder="عنوان القسم"
                  onChange={(event) =>
                    updateSection(index, { title: event.target.value })
                  }
                  className="max-w-sm"
                />
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={section.isVisible}
                    onChange={(event) =>
                      updateSection(index, { isVisible: event.target.checked })
                    }
                  />
                  ظاهر
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => moveSection(index, -1)}
                  disabled={index === 0}
                >
                  أعلى
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => moveSection(index, 1)}
                  disabled={index === draft.sections.length - 1}
                >
                  أسفل
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => removeSection(index)}
                >
                  حذف
                </Button>
              </div>
              <Textarea
                value={section.body}
                placeholder="نص القسم"
                rows={4}
                onChange={(event) =>
                  updateSection(index, { body: event.target.value })
                }
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle>معاينة المحتوى الظاهر فقط</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <h2 className="text-xl font-bold">{draft.title}</h2>
            {draft.intro ? (
              <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">
                {draft.intro}
              </p>
            ) : null}
            {visibleSections.map((section) => (
              <div key={section.id} className="space-y-1">
                <h3 className="font-bold">{section.title}</h3>
                <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">
                  {section.body}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
