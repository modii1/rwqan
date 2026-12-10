"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface TermsSection {
  id: string;
  title: string;
  body: string;
  isVisible: boolean;
  sortOrder: number;
}

interface PublicTerms {
  title: string;
  intro: string;
  sections: TermsSection[];
  publishedAt: string;
}

export function TermsPageClient() {
  const [terms, setTerms] = useState<PublicTerms | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">(
    "loading",
  );

  useEffect(() => {
    let active = true;
    fetch("/api/terms", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 404) {
          if (active) setState("missing");
          return;
        }
        if (!response.ok) throw new Error("failed");
        const data = (await response.json()) as PublicTerms;
        if (!active) return;
        setTerms(data);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  if (state === "loading") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-muted-foreground">
        جارٍ تحميل الشروط والأحكام...
      </div>
    );
  }

  if (state === "missing") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>الشروط والأحكام</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground">
            لم يتم نشر الشروط والأحكام بعد.
          </CardContent>
        </Card>
      </div>
    );
  }

  if (state === "error" || !terms) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>الشروط والأحكام</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground">
            تعذر تحميل الشروط والأحكام حالياً. حاول تحديث الصفحة لاحقاً.
          </CardContent>
        </Card>
      </div>
    );
  }

  const updated = new Date(terms.publishedAt).toLocaleString("ar-SA", {
    timeZone: "Asia/Riyadh",
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10" dir="rtl">
      <Card>
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl">{terms.title}</CardTitle>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">آخر تحديث: {updated}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {terms.intro ? (
            <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">
              {terms.intro}
            </p>
          ) : null}
          {terms.sections.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              لا توجد أقسام منشورة حالياً.
            </p>
          ) : (
            terms.sections.map((section) => (
              <section key={section.id} className="space-y-2">
                <h2 className="text-lg font-bold text-foreground">
                  {section.title}
                </h2>
                <p className="whitespace-pre-line text-sm leading-7 text-muted-foreground">
                  {section.body}
                </p>
              </section>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
