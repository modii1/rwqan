"use client";

import type { ReactNode } from "react";
import { ArrowLeft, Coffee, Flame, Mountain, Sparkles, Tent } from "lucide-react";
import { Button } from "@/components/ui/button";
import { normalizeArabicText } from "@/lib/arabicSearch";
import {
  WINTER_CATEGORIES,
  type WinterCampaignSettings,
  type WinterCategoryDefinition,
  type WinterCategoryKey,
} from "@shared/siteSettings";
import type { Property } from "@shared/schema";

const WINTER_COUNT_FORMATTER = new Intl.NumberFormat("ar-SA", {
  useGrouping: true,
  numberingSystem: "arab",
});

function categoryText(property: Property): string {
  return normalizeArabicText(
    [
      property.name,
      property.type,
      property.city,
      property.direction,
      property.lastChanges,
      ...(property.facilities || []),
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function facilityMatches(property: Property, needle: string): boolean {
  const normalized = normalizeArabicText(needle);
  return (property.facilities || []).some((facility) => {
    const value = normalizeArabicText(facility);
    return value === normalized || value.includes(normalized);
  });
}

export function propertyMatchesWinterCategory(
  property: Property,
  key: WinterCategoryKey,
): boolean {
  const definition = WINTER_CATEGORIES.find((item) => item.key === key);
  if (!definition) return false;
  if (
    definition.facilities.some((facility) =>
      facilityMatches(property, facility),
    )
  ) {
    return true;
  }
  const text = categoryText(property);
  if (definition.terms.some((term) => text.includes(normalizeArabicText(term)))) {
    return true;
  }
  return definition.types.some((type) =>
    normalizeArabicText(property.type || "").includes(normalizeArabicText(type)),
  );
}

export function propertyMatchesAnyWinter(property: Property): boolean {
  return WINTER_CATEGORIES.some((definition) =>
    propertyMatchesWinterCategory(property, definition.key),
  );
}

export interface WinterFilterCard {
  key: WinterCategoryKey | "all";
  label: string;
  shortLabel: string;
  description: string;
  imageUrl: string;
  count: number;
}

export function buildWinterFilterCards(
  properties: Property[],
  campaign: WinterCampaignSettings,
): WinterFilterCard[] {
  const order = campaign.categoryOrder;
  const hidden = new Set(campaign.hiddenCategories);
  const cards: WinterFilterCard[] = [
    {
      key: "all",
      label: "جميع الوجهات الشتوية",
      shortLabel: "كل الوجهات",
      description: "كل ما يناسب الشتاء في مكان واحد",
      imageUrl:
        WINTER_CATEGORIES[0]?.imageUrl ||
        campaign.banner.imageUrl,
      count: properties.filter(propertyMatchesAnyWinter).length,
    },
  ];
  for (const key of order) {
    if (hidden.has(key)) continue;
    const definition = WINTER_CATEGORIES.find((item) => item.key === key);
    if (!definition) continue;
    const count = properties.filter((property) =>
      propertyMatchesWinterCategory(property, key),
    ).length;
    if (count === 0) continue;
    cards.push({
      key,
      label: definition.label,
      shortLabel: definition.shortLabel,
      description: definition.description,
      imageUrl: definition.imageUrl,
      count,
    });
  }
  return cards;
}

export function WinterBanner({
  campaign,
  onExplore,
}: {
  campaign: WinterCampaignSettings;
  onExplore: () => void;
}) {
  const banner = campaign.banner;
  return (
    <section
      className="winter-banner relative isolate overflow-hidden rounded-[30px] border border-[#d9c8ae]/60 bg-[#0b1b2b] shadow-[0_28px_70px_rgba(11,27,43,0.22)]"
      data-testid="winter-banner"
    >
      <div className="grid overflow-hidden rounded-[30px] lg:grid-cols-[1.02fr_0.98fr]">
        <div className="relative order-1 min-h-[170px] sm:min-h-[240px] lg:order-2 lg:min-h-[380px]">
          <img
            src={banner.imageUrl}
            alt="مخيم شتوي سعودي"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(11,27,43,0.12)_0%,rgba(11,27,43,0.02)_45%,rgba(11,27,43,0.72)_100%)] lg:bg-[linear-gradient(90deg,rgba(11,27,43,0.82)_0%,rgba(11,27,43,0.24)_35%,rgba(11,27,43,0.02)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0b1b2b]/70 to-transparent lg:hidden" />
        </div>

        <div className="relative order-2 flex flex-col justify-center gap-4 bg-[radial-gradient(circle_at_85%_10%,rgba(184,118,62,0.22),transparent_42%),linear-gradient(160deg,#0b1b2b_0%,#132b40_58%,#3b2a21_100%)] px-5 py-7 sm:gap-4 sm:px-8 lg:order-1 lg:px-10 lg:py-8 xl:px-12 xl:py-10">
          <div className="max-w-xl space-y-3 text-right sm:space-y-4">
            <p className="text-xs font-bold tracking-[0.18em] text-[#d9a36a] sm:text-sm">
              موسم الشتاء في القصيم
            </p>
            <h1 className="text-[2rem] font-black leading-[1.22] text-[#f7f4ee] drop-shadow-sm sm:text-4xl xl:text-5xl">
              {banner.title}
            </h1>
            <p className="text-base font-bold leading-relaxed text-[#e8dcc8] sm:text-lg xl:text-xl">
              {banner.subtitle}
            </p>
            <p className="max-w-lg text-sm leading-7 text-[#f7f4ee]/70">
              {banner.description}
            </p>
          </div>

          <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              onClick={onExplore}
              className="h-11 w-full gap-2 rounded-xl bg-[#b8763e] px-6 text-sm font-bold text-[#fffaf3] shadow-lg shadow-black/20 transition hover:bg-[#a76532] sm:h-12 sm:w-auto sm:text-base"
            >
              {banner.ctaLabel}
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#f7f4ee]/75 sm:inline-flex">
              <Tent className="h-3.5 w-3.5 text-[#d9a36a]" /> خيام ومخيمات
            </span>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-[#f7f4ee]/75 sm:inline-flex">
              <Flame className="h-3.5 w-3.5 text-[#d9a36a]" /> نار وحطب
            </span>
          </div>

          <div className="mt-1 hidden flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-[11px] font-semibold text-[#f7f4ee]/65 sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <Coffee className="h-3.5 w-3.5 text-[#d9a36a]" /> قهوة وضيافة
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mountain className="h-3.5 w-3.5 text-[#d9a36a]" /> إطلالات شتوية
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

export function WinterCategoryFilters({
  cards,
  activeKey,
  onSelect,
}: {
  cards: WinterFilterCard[];
  activeKey: WinterCategoryKey | "all" | null;
  onSelect: (key: WinterCategoryKey | "all") => void;
}) {
  if (cards.length <= 1) return null;
  return (
    <section className="winter-destinations space-y-3" id="winter-destinations">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#b8763e]" aria-hidden="true" />
            <h2 className="text-xl font-black text-[#0b1b2b] md:text-2xl">
              اختر وجهتك الشتوية
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#6f6256] md:text-sm">
            خيام ونار وقهوة وشاليهات.. كل ما يناسب شتاءك
          </p>
        </div>
        <span className="rounded-full bg-[#f0e7d8] px-3 py-1 text-[11px] font-bold text-[#6b4d35]">
          {WINTER_COUNT_FORMATTER.format(cards.length - 1)} وجهات
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
        {cards.map((card) => {
          const active = activeKey === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onSelect(card.key)}
              className={`group relative flex min-h-[118px] flex-col justify-end overflow-hidden rounded-2xl border p-3 text-right shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg ${
                active
                  ? "border-[#b8763e] ring-2 ring-[#b8763e]/40"
                  : "border-[#e5dac9]"
              }`}
              aria-pressed={active}
            >
              <img
                src={card.imageUrl}
                alt=""
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,27,43,0.08)_0%,rgba(11,27,43,0.82)_100%)]" />
              <span className="relative z-10 flex items-end justify-between gap-2">
                <span className="text-sm font-black leading-5 text-white drop-shadow">
                  {card.shortLabel}
                </span>
                <span className="rounded-full bg-[#b8763e]/90 px-2 py-0.5 text-[10px] font-bold text-white">
                  {WINTER_COUNT_FORMATTER.format(card.count)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function WinterSection({
  id,
  title,
  subtitle,
  properties,
  renderProperty,
}: {
  id: string;
  title: string;
  subtitle: string;
  properties: Property[];
  renderProperty: (property: Property) => ReactNode;
}) {
  if (properties.length === 0) return null;
  return (
    <section id={id} className="winter-section space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="text-xl font-black text-[#0b1b2b] md:text-2xl">
            {title}
          </h2>
          <p className="mt-1 text-xs text-[#6f6256] md:text-sm">{subtitle}</p>
        </div>
        <span className="h-px flex-1 bg-[linear-gradient(90deg,transparent,#d9a36a)]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {properties.map((property) => renderProperty(property))}
      </div>
    </section>
  );
}
