"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Property } from "@shared/schema";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Search, MapPin, SlidersHorizontal, ChevronUp, ChevronRight, ChevronLeft, Star, X, Moon, UserPlus, CreditCard, Home, CheckCircle2, Sparkles, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PriceDisplay } from "@/components/price-display";
import { FilterModal } from "@/components/filter-modal";
import { normalizeArabicText } from "@/lib/arabicSearch";
import type { ActiveOccasion } from "@/lib/server-fetch";
import {
    getPublicPropertyDisplayName,
    getPublicPropertyLabel,
    isPublicPropertyPremium,
} from "@/lib/public-subscription";
import {
    getCachedPropertyImage,
    getPropertyImageSetKey,
    hasCachedPropertyImages,
    fetchPropertyImageUrls,
    PROPERTY_IMAGE_PLACEHOLDER,
} from "@/lib/property-images";
import {
    buildPropertySearchQueryString,
    normalizePropertyFacilityFilters,
    normalizePropertyFilterChoice,
    parseStoredPropertyFilters,
} from "@/lib/property-search";
import {
    propertyMatchesAllFacilityFilters,
    togglePropertyFacilitySelection,
} from "@shared/propertyFacilityFilter";
import {
    getMaximumPrimaryPropertyPrice,
    getPrimaryPropertyPrice,
    getPrimaryPropertyPriceDisplay,
} from "@shared/propertyPrice";
import { PropertyFavoriteButton } from "@/components/customer/property-favorite-button";
import { useSiteSettings } from "@/components/site-settings-provider";
import {
    isWinterCampaignActive,
    type WinterCategoryKey,
} from "@shared/siteSettings";
import {
    WinterBanner,
    WinterCategoryFilters,
    WinterSection,
    buildWinterFilterCards,
    isCampProperty,
    propertyMatchesAnyWinter,
    propertyMatchesWinterCategory,
} from "@/components/winter-campaign";

const CITIES = ["بريدة", "عنيزة", "الرس", "البكيرية", "المذنب", "البدائع", "الأسياح", "رياض الخبراء", "عيون الجواء"];
const DIRECTIONS = ["شمال", "جنوب", "شرق", "غرب"];
const TYPES = ["قسم", "قسمين"];

const CITY_IMAGES: Record<string, string> = {
    "بريدة": "/images/cities/بريدة.jpeg",
    "عنيزة": "/images/cities/عنيزة.jpeg",
    "الرس": "/images/cities/الرس.jpeg",
    "البكيرية": "/images/cities/البكيرية.jpeg",
    "المذنب": "/images/cities/المذنب.jpeg",
    "البدائع": "/images/cities/البدائع.jpeg",
    "الأسياح": "/images/cities/الاسياح.jpeg",
    "رياض الخبراء": "/images/cities/رياض_الخبراء.jpeg",
    "عيون الجواء": "/images/cities/عيون_الجواء.jpeg"
};

const FACILITIES = [
    "مسبح", "بدون مسبح", "مبيت", "ألعاب مائية", "ملعب",
    "مناسبات", "شتاء", "صيف", "مكيف", "واي فاي",
];

const ARABIC_COUNT_FORMATTER = new Intl.NumberFormat("ar-SA", {
    useGrouping: true,
    numberingSystem: "arab",
});

interface HomeClientProps {
    initialProperties?: Property[];
    initialOccasion?: ActiveOccasion | null;
    initialImages?: Record<string, string[]>;
}

export default function HomeClient({ initialProperties, initialOccasion, initialImages }: HomeClientProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const featuredScrollRef = useRef<HTMLDivElement>(null);
    const citiesScrollRef = useRef<HTMLDivElement>(null);
    const siteSettings = useSiteSettings();
    const winter = siteSettings.winterCampaign;
    const winterActive = isWinterCampaignActive(siteSettings);
    const [winterCategory, setWinterCategory] = useState<
        WinterCategoryKey | "all" | null
    >(null);
    const winterFiltersRef = useRef<HTMLDivElement>(null);
    const winterResultsRef = useRef<HTMLDivElement>(null);

    const [searchQuery, setSearchQuery] = useState(searchParams.get("search") || "");
    const [selectedCity, setSelectedCity] = useState(
        normalizePropertyFilterChoice(searchParams.get("city")),
    );
    const [selectedDirection, setSelectedDirection] = useState(
        normalizePropertyFilterChoice(searchParams.get("direction")),
    );
    const [selectedType, setSelectedType] = useState(
        normalizePropertyFilterChoice(searchParams.get("type")),
    );
    const [selectedFacilities, setSelectedFacilities] = useState<string[]>(
        normalizePropertyFacilityFilters(searchParams.get("facilities")?.split(",")),
    );
    const maxPriceParam = searchParams.get("maxPrice");
    const initialMaxPrice = maxPriceParam && Number.isFinite(Number(maxPriceParam)) && Number(maxPriceParam) >= 0
        ? Number(maxPriceParam)
        : getMaximumPrimaryPropertyPrice(initialProperties);
    const [maxPrice, setMaxPrice] = useState<number>(initialMaxPrice);
    const [currentImageIndex, setCurrentImageIndex] = useState<Map<string, number>>(new Map());
    const [showFilters, setShowFilters] = useState(false);
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [propertyImages, setPropertyImages] = useState<Map<string, string[]>>(
        () => new Map(Object.entries(initialImages || {}))
    );
    const [loadingImages, setLoadingImages] = useState<Set<string>>(new Set());
    useEffect(() => {
        const onScroll = () => setShowScrollTop(window.scrollY > 400);
        window.addEventListener("scroll", onScroll);
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    const { data: allProperties = [], isLoading } = useQuery<Property[]>({
        queryKey: ["/api/properties"],
        initialData: initialProperties,
    });

    const { data: activeOccasion } = useQuery<ActiveOccasion | null>({
        queryKey: ["/api/occasions/active"],
        initialData: initialOccasion,
    });

    const [selectedDay, setSelectedDay] = useState<string>("");
    const occasionScrollRef = useRef<HTMLDivElement>(null);

    const maxPriceValue = useMemo(
        () => getMaximumPrimaryPropertyPrice(allProperties),
        [allProperties],
    );

    const initializedRef = useRef(false);
    useEffect(() => {
        if (initializedRef.current && !maxPriceParam) {
            setMaxPrice(maxPriceValue);
        }
    }, [maxPriceValue, maxPriceParam]);

    useEffect(() => {
        if (initializedRef.current) return;
        initializedRef.current = true;
        if (!maxPriceParam) {
            setMaxPrice(maxPriceValue);
        }

        const hasScrollPosition = sessionStorage.getItem("homeScrollY");
        const saved = sessionStorage.getItem("homeFilters");
        if (saved && hasScrollPosition) {
            const f = parseStoredPropertyFilters(saved);
            const hasUrlParams = searchParams.get("search") || searchParams.get("city")
                || searchParams.get("direction") || searchParams.get("type")
                || searchParams.get("facilities") || searchParams.get("maxPrice");
            if (f && !hasUrlParams) {
                setSearchQuery(f.searchQuery);
                setSelectedCity(f.selectedCity);
                setSelectedDirection(f.selectedDirection);
                setSelectedType(f.selectedType);
                setSelectedFacilities(f.selectedFacilities);
                if (f.maxPrice !== undefined) setMaxPrice(f.maxPrice);
            }
        }
        sessionStorage.removeItem("homeFilters");
    }, []);

    const filteredProperties = useMemo(() => {
        let results = allProperties;

        if (searchQuery.trim()) {
        const q = normalizeArabicText(searchQuery);
            results = results.filter(p => {
                const premiumSearchFields = isPublicPropertyPremium(p)
                    ? [
                        getPublicPropertyDisplayName(p),
                        (p as any).description,
                        (p as any).seoDescription,
                    ]
                    : [];
                const parts: (string | null | undefined)[] = [
                    p.propertyNumber,
                    p.city,
                    p.direction,
                    p.type,
                    ...(Array.isArray(p.facilities) ? p.facilities : []),
                    (p.prices?.overnight && p.prices.overnight !== "0" && p.prices.overnight !== "") ? "مبيت" : null,
                    ...premiumSearchFields,
                ];
                const searchable = normalizeArabicText(parts.filter(Boolean).join(" "));
                return searchable.includes(q);
            });
        }

        if (winterActive && winterCategory) {
            results = winterCategory === "all"
                ? results.filter(propertyMatchesAnyWinter)
                : results.filter((property) =>
                    propertyMatchesWinterCategory(property, winterCategory),
                );
        }

        return results.filter(p => {
            if (selectedCity && selectedCity !== "all") {
                if (normalizeArabicText(p.city) !== normalizeArabicText(selectedCity)) return false;
            }
            if (selectedDirection && selectedDirection !== "all") {
                if (p.direction !== selectedDirection) return false;
            }
            if (selectedType && selectedType !== "all") {
                if (p.type !== selectedType) return false;
            }
            if (selectedFacilities.length > 0) {
                if (!propertyMatchesAllFacilityFilters(p, selectedFacilities)) return false;
            }
            if (maxPrice < maxPriceValue) {
                const price = getPrimaryPropertyPrice(p.prices);
                if (price <= 0 || price > maxPrice) return false;
            }
            return true;
        }).sort((a, b) => {
            const aPremium = isPublicPropertyPremium(a) ? 1 : 0;
            const bPremium = isPublicPropertyPremium(b) ? 1 : 0;
            return bPremium - aPremium;
        });
    }, [allProperties, searchQuery, selectedCity, selectedDirection, selectedType, selectedFacilities, maxPrice, maxPriceValue, winterActive, winterCategory]);

    const premiumAll = useMemo(() =>
        filteredProperties.filter((property) => isPublicPropertyPremium(property)),
    [filteredProperties]);

    const [shuffledPremium, setShuffledPremium] = useState<Property[]>(() => premiumAll);

    useEffect(() => {
        const shuffled = [...premiumAll];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        setShuffledPremium(shuffled);
    }, [premiumAll]);

    const featuredProperties = winterActive
        ? shuffledPremium.filter((property) => !isCampProperty(property)).slice(0, 8)
        : shuffledPremium.slice(0, 8);
    const latestProperties = winterActive
        ? allProperties.filter((property) => !isCampProperty(property)).slice(0, 12)
        : shuffledPremium.slice(0, 12);

    const winterFilterCards = useMemo(
        () => buildWinterFilterCards(allProperties, winter),
        [allProperties, winter],
    );

    const winterSelectedProperties = useMemo(() => {
        const numbers = winter.featuredPropertyNumbers;
        if (!numbers.length) {
            return filteredProperties
                .filter(
                    (property) =>
                        !isCampProperty(property) &&
                        propertyMatchesAnyWinter(property),
                )
                .slice(0, 8);
        }
        const byNumber = new Map(
            allProperties.map((property) => [property.propertyNumber, property]),
        );
        return numbers
            .map((number) => byNumber.get(number))
            .filter((property): property is Property => Boolean(property))
            .filter((property) => !isCampProperty(property))
            .filter((property) =>
                filteredProperties.some(
                    (filtered) => filtered.propertyNumber === property.propertyNumber,
                ),
            );
    }, [allProperties, filteredProperties, winter.featuredPropertyNumbers]);

    const winterCamps = useMemo(() => {
        const matching = filteredProperties.filter((property) =>
            propertyMatchesWinterCategory(property, "camps"),
        );
        const namedCamps = matching.filter(isCampProperty);
        const tentOnly = matching.filter((property) => !isCampProperty(property));
        return [...namedCamps, ...tentOnly].slice(0, 4);
    }, [filteredProperties]);

    const winterHasSectionContent =
        winterSelectedProperties.length > 0 || winterCamps.length > 0;

    const cities = useMemo(() => {
        const counts: Record<string, number> = {};
        allProperties.forEach(p => {
            const normalizedCity = normalizeArabicText(p.city || "");
            if (normalizedCity) counts[normalizedCity] = (counts[normalizedCity] || 0) + 1;
        });
        return CITIES.map(city => ({
            name: city,
            count: counts[normalizeArabicText(city)] || 0,
            image: getCachedPropertyImage(
                allProperties.find(
                    p => normalizeArabicText(p.city || "") === normalizeArabicText(city),
                )?.propertyNumber || "0",
                0
            ),
        })).filter(c => c.count > 0);
    }, [allProperties]);

    const buildQueryString = () => {
        return buildPropertySearchQueryString({
            searchQuery,
            selectedCity,
            selectedDirection,
            selectedType,
            selectedFacilities,
            maxPrice,
            maxPriceCeiling: maxPriceValue,
        });
    };

    const toggleFacility = (f: string) => {
        setSelectedFacilities(prev => togglePropertyFacilitySelection(prev, f));
    };

    const clearFilters = () => {
        setSearchQuery("");
        setSelectedCity("");
        setSelectedDirection("");
        setSelectedType("");
        setSelectedFacilities([]);
        setMaxPrice(maxPriceValue);
        setWinterCategory(null);
    };

    const applyWinterCategory = (key: WinterCategoryKey | "all") => {
        clearFilters();
        setWinterCategory(key);
    };

    useEffect(() => {
        if (!winterActive || !winterCategory) return;
        const target = winterResultsRef.current;
        if (!target) return;
        const scroll = () =>
            target.scrollIntoView({ behavior: "smooth", block: "start" });
        requestAnimationFrame(() => requestAnimationFrame(scroll));
    }, [winterActive, winterCategory]);

    const goToProperty = (propertyNumber: string) => {
        const filters = { searchQuery, selectedCity, selectedDirection, selectedType, selectedFacilities, maxPrice };
        sessionStorage.setItem("homeFilters", JSON.stringify(filters));
        sessionStorage.setItem("homeScrollY", String(window.scrollY));
        router.push(`/property/${propertyNumber}`);
    };

    const renderHomePropertyCard = (property: Property) => (
        <PropertyCard
            key={property.propertyNumber}
            property={property}
            isPremium={isPublicPropertyPremium(property)}
            onNext={() => nextImage(property.propertyNumber)}
            onPrev={() => prevImage(property.propertyNumber)}
            imgIdx={getImgIdx(property.propertyNumber)}
            onClick={() => goToProperty(property.propertyNumber)}
            propertyImages={propertyImages}
            className={winterActive ? "winter-card" : undefined}
            winter={winterActive}
        />
    );

    const ownerCta = (
        <section className="max-w-7xl mx-auto px-4 -mt-2 mb-6">
            <div className="overflow-hidden rounded-2xl h-48 md:h-56 relative group">
                <img
                    src="https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=1000&h=500&fit=crop&q=80"
                    alt="عقار فاخر"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-[#1a1a2e]/70" />
                <div className="relative h-full flex flex-col justify-center items-center px-6 md:px-10 w-full text-center">
                    <span className="inline-block bg-[#b88d2b]/20 text-[#e8c66a] text-[10px] md:text-xs font-semibold px-3 py-1 rounded-full mb-2 backdrop-blur-sm border border-[#b88d2b]/30">
                        لملّاك العقارات
                    </span>
                    <h2 className="text-xl md:text-3xl font-bold text-white mb-2 leading-tight">
                        لديك عقار؟
                    </h2>
                    <p className="text-white/80 text-xs md:text-sm mb-4 leading-relaxed">
                        سجّل عقارك في منصة روقان وابدأ باستقبال الحجوزات بكل سهولة
                    </p>
                    <Link href="/subscription">
                        <Button className="bg-gradient-to-l from-[#b88d2b] to-[#d4a837] hover:from-[#9a7623] hover:to-[#b88d2b] text-white font-bold rounded-full px-6 text-xs md:text-sm h-10 shadow-lg shadow-[#b88d2b]/25 transition-all duration-300 hover:shadow-xl hover:shadow-[#b88d2b]/30 hover:-translate-y-0.5">
                            اشترك الآن ←
                        </Button>
                    </Link>
                </div>
            </div>
        </section>
    );

    const ownerSteps = [
        {
            icon: UserPlus,
            title: "سجّل حساب المالك",
            detail: "أنشئ حسابك خلال دقيقة",
        },
        {
            icon: CreditCard,
            title: "اختر الباقة",
            detail: "باقة تناسب عدد عقاراتك",
        },
        {
            icon: Home,
            title: "أضف العقار والصور",
            detail: "الموقع والمرافق والصور",
        },
        {
            icon: CheckCircle2,
            title: "راجع وانشر",
            detail: "واعرض عقارك للحجوزات",
        },
    ];

    const winterOwnerCta = (
        <section className="max-w-7xl mx-auto px-4 -mt-2 mb-6">
            <div className="relative h-48 overflow-hidden rounded-[26px] border border-[#d9a36a]/30 bg-[#0b1b2b] shadow-[0_20px_50px_rgba(11,27,43,0.16)] md:h-56">
                <img
                    src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1400&h=600&fit=crop&q=80"
                    alt="عقار فاخر"
                    className="absolute inset-0 h-full w-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(11,27,43,0.97)_0%,rgba(11,27,43,0.86)_48%,rgba(59,42,33,0.72)_100%)]" />
                <div className="absolute inset-x-8 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(217,163,106,0.75),transparent)]" />
                <div className="relative grid h-full items-center gap-4 px-5 sm:px-7 md:grid-cols-[0.94fr_1.06fr] md:px-9">
                    <div className="text-right">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d9a36a]/30 bg-[#d9a36a]/10 px-3 py-1 text-[10px] font-bold text-[#e8dcc8] md:text-xs">
                            <Sparkles className="h-3.5 w-3.5 text-[#d9a36a]" />
                            لملاك العقارات
                        </span>
                        <h2 className="mt-1.5 text-xl font-black leading-tight text-[#f7f4ee] md:text-3xl">
                            أضف عقارك في 4 خطوات
                        </h2>
                        <p className="mt-1 hidden text-xs text-[#e8dcc8]/75 md:block md:text-sm">
                            من التسجيل إلى النشر.. كل شيء واضح وآلي داخل منصة روقان.
                        </p>
                        <p className="mt-1 text-[10px] font-semibold text-[#d9a36a] md:hidden">
                            سجّل ← اختر الباقة ← أضف عقارك ← انشر
                        </p>
                        <Link href="/subscription">
                            <Button className="mt-2 h-9 gap-1.5 rounded-xl bg-[#b8763e] px-4 text-xs font-bold text-white shadow-lg shadow-black/20 hover:bg-[#a76532] md:mt-3 md:h-10 md:px-5 md:text-sm">
                                ابدأ إضافة عقارك
                                <ArrowLeft className="h-4 w-4" />
                            </Button>
                        </Link>
                    </div>

                    <div className="hidden grid-cols-2 gap-2 md:grid">
                        {ownerSteps.map((step, index) => {
                            const Icon = step.icon;
                            return (
                                <div
                                    key={step.title}
                                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 backdrop-blur-sm"
                                >
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#b8763e]/20 text-[#d9a36a]">
                                        <Icon className="h-4 w-4" />
                                    </span>
                                    <div className="min-w-0 text-right">
                                        <p className="truncate text-[11px] font-bold text-[#f7f4ee]">
                                            {index + 1}. {step.title}
                                        </p>
                                        <p className="truncate text-[9px] text-[#f7f4ee]/55">
                                            {step.detail}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );

    useEffect(() => {
        const savedScroll = sessionStorage.getItem("homeScrollY");
        if (savedScroll && allProperties.length > 0) {
            const scrollY = parseInt(savedScroll, 10);
            sessionStorage.removeItem("homeScrollY");
            const restore = () => window.scrollTo(0, scrollY);
            requestAnimationFrame(restore);
            setTimeout(restore, 50);
            setTimeout(restore, 150);
        }
    }, [allProperties.length]);

    const getImgIdx = (pn: string) => currentImageIndex.get(pn) || 0;

    const nextImage = (pn: string) => {
        const count = propertyImages.get(pn)?.length || 3;
        setCurrentImageIndex(prev => {
            const m = new Map(prev);
            m.set(pn, ((m.get(pn) || 0) + 1) % count);
            return m;
        });
    };

    const prevImage = (pn: string) => {
        const count = propertyImages.get(pn)?.length || 3;
        setCurrentImageIndex(prev => {
            const m = new Map(prev);
            const cur = m.get(pn) || 0;
            m.set(pn, cur === 0 ? count - 1 : cur - 1);
            return m;
        });
    };

    const hasActiveFilters = !!(searchQuery.trim() || selectedCity || selectedDirection || selectedType || selectedFacilities.length > 0 || maxPrice < maxPriceValue || winterCategory);

    const scrollContainer = (ref: React.RefObject<HTMLDivElement | null>, dir: "left" | "right") => {
        if (ref.current) {
            const amount = 280;
            ref.current.scrollBy({
                left: dir === "left" ? -amount : amount,
                behavior: "smooth",
            });
        }
    };

    useEffect(() => {
        const el = featuredScrollRef.current;
        if (!el || featuredProperties.length <= 1) return;

        const interval = setInterval(() => {
            const maxScroll = el.scrollWidth - el.clientWidth;
            if (Math.abs(el.scrollLeft) >= maxScroll - 10) {
                el.scrollTo({ left: 0, behavior: "smooth" });
            } else {
                el.scrollBy({ left: -280, behavior: "smooth" });
            }
        }, 3500);

        return () => clearInterval(interval);
    }, [featuredProperties.length]);

    const fetchPropertyImages = async (propertyNumber: string) => {
        if (hasCachedPropertyImages(propertyImages, propertyNumber) || loadingImages.has(propertyNumber)) return;
        setLoadingImages(prev => new Set(prev).add(propertyNumber));
        try {
            const images = await fetchPropertyImageUrls(propertyNumber);
            setPropertyImages(prev => {
                const newMap = new Map(prev);
                newMap.set(propertyNumber, images);
                return newMap;
            });
        } catch {
            setPropertyImages(prev => {
                const newMap = new Map(prev);
                newMap.set(propertyNumber, []);
                return newMap;
            });
        } finally {
            setLoadingImages(prev => {
                const newSet = new Set(prev);
                newSet.delete(propertyNumber);
                return newSet;
            });
        }
    };

    const neededImagePropertyNumbers = [
        ...new Set([
            ...latestProperties.map(p => p.propertyNumber),
            ...(activeOccasion
                ? activeOccasion.properties.map(op => op.propertyNumber)
                : []),
        ]),
    ];
    const neededPropertyImageKey = getPropertyImageSetKey(
        neededImagePropertyNumbers,
    );

    useEffect(() => {
        if (isLoading || allProperties.length === 0) return;
        neededImagePropertyNumbers.forEach(pn => fetchPropertyImages(pn));
    }, [neededPropertyImageKey, isLoading]);

    const handleSearch = () => {
        const qs = buildQueryString();
        router.push(`/properties${qs ? "?" + qs : ""}`);
    };

    return (
        <>
        <div className={`min-h-screen ${winterActive ? "winter-home" : "bg-[#fafafa]"}`}>
            {winterActive && (
                <div className="mx-auto max-w-7xl px-4 pt-4">
                    <WinterBanner
                        campaign={winter}
                        cards={winterFilterCards}
                        activeKey={winterCategory}
                        onSelect={applyWinterCategory}
                    />
                </div>
            )}

            {winterActive && (
                <section className="mx-auto max-w-7xl px-4 pt-5">
                    <div className="winter-search rounded-2xl border border-[#e5dac9] bg-white/95 p-3 shadow-lg shadow-[#0b1b2b]/5 backdrop-blur md:p-4">
                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto] lg:items-center">
                            <div className="relative sm:col-span-2 lg:col-span-1">
                                <Search className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#9ca3af]" />
                                <Input
                                    placeholder="ابحث عن مخيم أو شاليه أو جلسة..."
                                    value={searchQuery}
                                    onChange={(event) => setSearchQuery(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") handleSearch();
                                    }}
                                    className="h-12 rounded-xl border-[#e5dac9] bg-[#fbf8f2] pr-11 text-sm"
                                />
                            </div>
                            <select
                                value={selectedType}
                                onChange={(event) => setSelectedType(event.target.value)}
                                aria-label="نوع العقار"
                                className="h-12 w-full rounded-xl border border-[#e5dac9] bg-[#fbf8f2] px-3 text-sm text-foreground outline-none transition focus:border-[#b8763e] focus:ring-2 focus:ring-[#b8763e]/20"
                            >
                                <option value="">كل الأنواع</option>
                                {TYPES.map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                ))}
                            </select>
                            <select
                                value={selectedDirection}
                                onChange={(event) => setSelectedDirection(event.target.value)}
                                aria-label="اتجاه العقار"
                                className="h-12 w-full rounded-xl border border-[#e5dac9] bg-[#fbf8f2] px-3 text-sm text-foreground outline-none transition focus:border-[#b8763e] focus:ring-2 focus:ring-[#b8763e]/20"
                            >
                                <option value="">كل الاتجاهات</option>
                                {DIRECTIONS.map((d) => (
                                    <option key={d} value={d}>{d}</option>
                                ))}
                            </select>
                            <Button
                                onClick={handleSearch}
                                className="h-12 w-full rounded-xl bg-[#b8763e] px-7 text-sm font-bold text-white hover:bg-[#a76532] sm:col-span-2 lg:col-span-1 lg:w-auto"
                            >
                                عرض النتائج
                            </Button>
                        </div>
                    </div>
                </section>
            )}

            {winterActive && winterFilterCards.length > 1 && (
                <div ref={winterFiltersRef} className="mx-auto max-w-7xl px-4 pt-7">
                    <WinterCategoryFilters
                        cards={winterFilterCards}
                        activeKey={winterCategory}
                        onSelect={applyWinterCategory}
                    />
                </div>
            )}

            {winterActive && (winterHasSectionContent || winterCategory !== null) && (
                <div
                    ref={winterResultsRef}
                    className="mx-auto max-w-7xl space-y-8 px-4 py-10"
                >
                    {!winterHasSectionContent && (
                        <div className="winter-section py-12 text-center">
                            <p className="text-lg font-black text-[#0b1b2b]">
                                لا توجد عقارات مطابقة لهذا التصنيف حاليًا
                            </p>
                            <p className="mt-2 text-sm text-[#6f6256]">
                                جرّب تصنيفًا آخر أو استعرض جميع عقارات روقان المتاحة.
                            </p>
                            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => applyWinterCategory("all")}
                                    className="rounded-xl"
                                >
                                    جميع الوجهات الشتوية
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => router.push("/properties")}
                                    className="rounded-xl bg-[#b8763e] text-white hover:bg-[#a76532]"
                                >
                                    عرض جميع العقارات
                                </Button>
                            </div>
                        </div>
                    )}
                    <WinterSection
                        id="winter-featured"
                        title="عقارات مختارة للشتاء"
                        subtitle="اختيارات روقان لأجمل ليالي الشتاء"
                        properties={winterSelectedProperties}
                        renderProperty={renderHomePropertyCard}
                    />
                    <WinterSection
                        id="winter-camps"
                        title="مخيمات وخيام مميزة"
                        subtitle="خيام شتوية وجلسات برية"
                        properties={winterCamps}
                        renderProperty={renderHomePropertyCard}
                    />
                </div>
            )}

            {/* Hero Section */}
            {!winterActive && (
            <section className="bg-white pb-6">
                <div className="max-w-7xl mx-auto px-4 pt-8 md:pt-12">
                    <div className="text-center mb-6">
                        <h1 className="text-3xl md:text-4xl font-bold text-[#1a1a1a] mb-2">
                            روقـان | نُـزل ورفـاهية
                        </h1>
                        <p className="text-[#6b6b6b] text-base md:text-lg">
                            اكتشف أفضل الشاليهات والاستراحات
                        </p>
                    </div>
                </div>
            </section>
            )}

            {/* CTA Banner */}
            {!winterActive && ownerCta}

            {/* Search Card */}
            {!winterActive && (
            <section className="max-w-7xl mx-auto px-4 mb-8">
                <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-4 md:p-6">
                    <div className="relative mb-3">
                        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af]" />
                        <Input
                            placeholder="ابحث عن عقار..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="pr-11 h-12 rounded-xl border-gray-200 bg-[#f9fafb] text-sm"
                        />
                    </div>

                    <div className="flex flex-row gap-3 mb-4">
                        <Select
                            value={selectedType || "all"}
                            onValueChange={(value) => setSelectedType(value === "all" ? "" : value)}
                        >
                            <SelectTrigger className="h-11 flex-1 rounded-xl border-gray-200 bg-[#f9fafb] text-sm">
                                <SelectValue placeholder="النوع" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">الكل</SelectItem>
                                {TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                            </SelectContent>
                        </Select>

                        <Select
                            value={selectedDirection || "all"}
                            onValueChange={(value) => setSelectedDirection(value === "all" ? "" : value)}
                        >
                            <SelectTrigger className="h-11 flex-1 rounded-xl border-gray-200 bg-[#f9fafb] text-sm">
                                <SelectValue placeholder="الاتجاه" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">الكل</SelectItem>
                                {DIRECTIONS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>

                    <Button
                        onClick={handleSearch}
                        className="w-full h-12 bg-[#b88d2b] hover:bg-[#9a7623] text-white font-bold rounded-xl text-base"
                    >
                        عرض النتائج
                    </Button>
                </div>
            </section>
            )}

            {/* Cities Section */}
            {cities.length > 0 && (
                <section className="max-w-7xl mx-auto px-4 mb-8">
                    <h2 className="text-xl font-bold text-[#1a1a1a] mb-4">المدن</h2>
                    <div className="relative">
                        <div
                            ref={citiesScrollRef}
                            className={
                                winterActive
                                    ? "grid grid-cols-2 gap-3 sm:grid-cols-4"
                                    : "flex gap-3 overflow-x-hidden pb-2"
                            }
                        >
                            {cities.map((city) => (
                                <Link
                                    key={city.name}
                                    href={`/properties?city=${encodeURIComponent(city.name)}`}
                                    className={
                                        winterActive
                                            ? "group min-w-0"
                                            : "group flex-shrink-0 w-36 md:w-44"
                                    }
                                >
                                    <div className="relative overflow-hidden rounded-2xl aspect-[3/4] bg-gray-100">
                                        <img
                                            src={CITY_IMAGES[city.name] || city.image}
                                            alt={city.name}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                            onError={(e) => {
                                                (e.target as HTMLImageElement).src = "/images/cities/بريدة.jpeg";
                                            }}
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                                        <div className="absolute bottom-3 inset-x-0 text-center">
                                            <h3 className="text-white font-bold text-sm">{city.name}</h3>
                                            <p className="text-white/80 text-xs">{ARABIC_COUNT_FORMATTER.format(city.count)} عقار</p>
                                        </div>
                                    </div>
                                </Link>
                            ))}
                        </div>
                        {!winterActive && (
                            <button
                                onClick={() => scrollContainer(citiesScrollRef, "left")}
                                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center hover:bg-gray-50 transition-colors z-10"
                            >
                                <ChevronLeft className="w-4 h-4 text-gray-600" />
                            </button>
                        )}
                        {!winterActive && (
                            <button
                                onClick={() => scrollContainer(citiesScrollRef, "right")}
                                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center hover:bg-gray-50 transition-colors z-10"
                            >
                                <ChevronRight className="w-4 h-4 text-gray-600" />
                            </button>
                        )}
                    </div>
                </section>
            )}

            {/* عروض المناسبات - Active Occasion Section */}
            {activeOccasion && (() => {
                const theme = activeOccasion.occasion.theme || 'default';
                const themeStyles = {
                    eid: { bg: 'from-[#1a472a] via-[#0d3320] to-[#1a472a]', border: 'border-[#2d6b45]', accent: '#d4af37', accentBg: 'bg-[#d4af37]', accentText: 'text-[#d4af37]', pillActive: 'bg-[#d4af37] text-[#1a472a]', pillInactive: 'bg-[#2d6b45]/50 text-[#8fbc8f] hover:bg-[#2d6b45]', subtitle: 'text-[#8fbc8f]', icon: '☪', badge: 'bg-[#1a472a]/90 text-[#d4af37]' },
                    national: { bg: 'from-[#1b4332] via-[#0a2f1f] to-[#1b4332]', border: 'border-[#2d6b45]', accent: '#10b981', accentBg: 'bg-[#10b981]', accentText: 'text-[#10b981]', pillActive: 'bg-[#10b981] text-white', pillInactive: 'bg-[#2d6b45]/50 text-[#8fbc8f] hover:bg-[#2d6b45]', subtitle: 'text-[#8fbc8f]', icon: '🇸🇦', badge: 'bg-[#1b4332]/90 text-[#10b981]' },
                    ramadan: { bg: 'from-[#1a1a3e] via-[#0d0d2b] to-[#1a1a3e]', border: 'border-[#3b3b6b]', accent: '#f5c542', accentBg: 'bg-[#f5c542]', accentText: 'text-[#f5c542]', pillActive: 'bg-[#f5c542] text-[#1a1a3e]', pillInactive: 'bg-[#3b3b6b]/50 text-[#a0a0d0] hover:bg-[#3b3b6b]', subtitle: 'text-[#a0a0d0]', icon: '🌙', badge: 'bg-[#1a1a3e]/90 text-[#f5c542]' },
                    default: { bg: 'from-[#1e293b] via-[#0f172a] to-[#1e293b]', border: 'border-[#334155]', accent: '#f59e0b', accentBg: 'bg-[#f59e0b]', accentText: 'text-[#f59e0b]', pillActive: 'bg-[#f59e0b] text-[#1e293b]', pillInactive: 'bg-[#334155]/50 text-[#94a3b8] hover:bg-[#334155]', subtitle: 'text-[#94a3b8]', icon: '✨', badge: 'bg-[#1e293b]/90 text-[#f59e0b]' },
                };
                const t = themeStyles[theme as keyof typeof themeStyles] || themeStyles.default;

                const occasionProperties = activeOccasion.properties.filter(op => {
                    if (!selectedDay) return true;
                    return op.availability[selectedDay] === true;
                });
                const filteredProperties = occasionProperties.filter(op =>
                    allProperties.some(p => p.propertyNumber === op.propertyNumber)
                );

                return (
                <section className="max-w-7xl mx-auto px-4 mb-8">
                    <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-l ${t.bg} p-6 mb-4 ${t.border} border`}>
                        <div className="absolute top-2 right-6 opacity-30 text-4xl">{t.icon}</div>
                        <div className="absolute bottom-2 left-6 opacity-20 text-3xl">✦</div>

                        <div className="relative flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className={`w-12 h-12 rounded-full flex items-center justify-center`} style={{ background: `${t.accent}20`, border: `1px solid ${t.accent}60` }}>
                                    <Moon className="w-6 h-6" style={{ color: t.accent }} />
                                </div>
                                <div>
                                    <h2 className={`text-xl md:text-2xl font-bold ${t.accentText}`}>
                                        {activeOccasion.occasion.name}
                                    </h2>
                                    <p className={`${t.subtitle} text-xs md:text-sm`}>
                                        {activeOccasion.occasion.description || 'شاليهات متوفرة'}
                                    </p>
                                </div>
                            </div>
                            <Link href={`/properties?occasion=${activeOccasion.occasion.slug}`} className={`flex items-center gap-1 text-sm ${t.accentText} font-medium hover:underline`}>
                                عرض الكل
                                <ChevronLeft className="w-4 h-4" />
                            </Link>
                        </div>

                        <div className="flex gap-2 mt-4 overflow-x-auto pb-1">
                            <button
                                onClick={() => setSelectedDay("")}
                                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                                    selectedDay === "" ? t.pillActive : t.pillInactive
                                }`}
                            >
                                كل الأيام
                            </button>
                            {activeOccasion.occasion.days?.map(day => (
                                <button
                                    key={day.key}
                                    onClick={() => setSelectedDay(day.key)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                                        selectedDay === day.key ? t.pillActive : t.pillInactive
                                    }`}
                                >
                                    {day.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {filteredProperties.length > 0 ? (
                        <div className="relative">
                            <div
                                ref={occasionScrollRef}
                                className="flex gap-4 overflow-x-hidden pb-2"
                            >
                                {filteredProperties.map((op, idx) => {
                                    const property = allProperties.find(p => p.propertyNumber === op.propertyNumber);
                                    if (!property) return null;
                                    const publicLabel = getPublicPropertyLabel(property);

                                    return (
                                        <div
                                            key={`${op.propertyNumber}-${idx}`}
                                            onClick={() => goToProperty(op.propertyNumber)}
                                            className="flex-shrink-0 w-[260px] md:w-[300px] cursor-pointer bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-all overflow-hidden"
                                        >
                                            <div className="relative h-40 overflow-hidden">
                                                <img
                                                    src={getCachedPropertyImage(op.propertyNumber, 0, propertyImages)}
                                                    alt={publicLabel}
                                                    className="w-full h-full object-cover"
                                                    onError={(e) => {
                                                        (e.target as HTMLImageElement).src = PROPERTY_IMAGE_PLACEHOLDER;
                                                    }}
                                                />
                                                <div className="absolute top-2 right-2">
                                                    <span className={`${t.badge} text-[10px] px-2 py-1 rounded-full font-medium flex items-center gap-1`}>
                                                        <Moon className="w-3 h-3" />
                                                        {activeOccasion.occasion.name}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="p-3">
                                                <div className="flex items-center justify-between mb-2">
                                                    <h3 className="font-bold text-sm text-[#1a1a1a] truncate">{publicLabel}</h3>
                                                    <span className="text-xs text-[#6b6b6b]">{property.city}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5 mb-2">
                                                    {activeOccasion.occasion.days?.map(day => (
                                                        <div key={day.key} className="flex flex-col items-center gap-0.5">
                                                            <div
                                                                className={`w-4 h-4 rounded-full ${
                                                                    op.availability[day.key]
                                                                        ? "bg-green-500"
                                                                        : "bg-gray-200 border border-gray-300"
                                                                }`}
                                                            />
                                                            <span className="text-[8px] text-[#9ca3af] leading-none">
                                                                {(activeOccasion.occasion.days?.indexOf(day) ?? 0) + 1}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                                {op.prices && Object.values(op.prices).some(p => p) && (
                                                    <div className="flex items-center gap-1">
                                                        <PriceDisplay amount={selectedDay ? (op.prices[selectedDay] || Object.values(op.prices).find(p => p) || "") : (Object.values(op.prices).find(p => p) || "")} size="sm" />
                                                        <span className="text-[10px] text-gray-500">
                                                            {selectedDay
                                                                ? `/ ${activeOccasion.occasion.days?.find(d => d.key === selectedDay)?.label || "الليلة"}`
                                                                : "/ الليلة"}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <button
                                onClick={() => scrollContainer(occasionScrollRef, "left")}
                                className="absolute left-2 top-1/3 -translate-y-1/2 w-9 h-9 bg-white rounded-full shadow-md flex items-center justify-center hover:bg-gray-50 transition-colors z-10"
                            >
                                <ChevronLeft className="w-5 h-5 text-gray-600" />
                            </button>
                            <button
                                onClick={() => scrollContainer(occasionScrollRef, "right")}
                                className="absolute right-2 top-1/3 -translate-y-1/2 w-9 h-9 bg-white rounded-full shadow-md flex items-center justify-center hover:bg-gray-50 transition-colors z-10"
                            >
                                <ChevronLeft className="w-5 h-5 text-gray-600 rotate-180" />
                            </button>
                        </div>
                    ) : (
                        <div className="text-center py-16">
                            <div className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center" style={{ background: `${t.accent}15` }}>
                                <Moon className="w-8 h-8" style={{ color: t.accent }} />
                            </div>
                            <p className="text-lg font-medium" style={{ color: t.accent }}>
                                {activeOccasion.properties.length === 0
                                    ? "لا توجد شاليهات مضافة لهذه المناسبة بعد"
                                    : selectedDay
                                        ? "لا توجد شاليهات متوفرة لهذا اليوم"
                                        : "لا توجد شاليهات متوفرة"}
                            </p>
                            <p className={`${t.subtitle} text-sm mt-2`}>
                                {activeOccasion.properties.length === 0
                                    ? "يمكن للملاك إضافة شاليهاتهم من لوحة التحكم"
                                    : selectedDay
                                        ? "جرب اختيار يوم آخر"
                                        : ""}
                            </p>
                        </div>
                    )}

                    <div className="flex items-center justify-center gap-4 mt-3 text-xs text-[#6b6b6b]">
                        <div className="flex items-center gap-1">
                            <div className="w-3 h-3 rounded-full bg-green-500" />
                            <span>متوفر</span>
                        </div>
                        <div className="flex items-center gap-1">
                            <div className="w-3 h-3 rounded-full bg-gray-200 border border-gray-300" />
                            <span>غير متوفر</span>
                        </div>
                    </div>
                </section>
                );
            })()}

            {/* Featured Properties - Horizontal Scroll */}
            {featuredProperties.length > 0 && !activeOccasion && !(winterActive && featuredProperties.length < 2) && (
                <section className="max-w-7xl mx-auto px-4 mb-8">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-xl font-bold text-[#1a1a1a]">العروض المميزة</h2>
                        <Link href="/properties" className="flex items-center gap-1 text-sm text-[#b88d2b] font-medium hover:underline">
                            عرض الكل
                            <ChevronLeft className="w-4 h-4" />
                        </Link>
                    </div>
                    <div className="relative">
                        <div
                            ref={featuredScrollRef}
                            className="flex gap-4 overflow-x-hidden pb-2"
                        >
                            {featuredProperties.map(p => (
                                <div key={p.propertyNumber} className="flex-shrink-0 w-[260px] md:w-[300px]">
                                    <PropertyCard
                                        property={p}
                                        isPremium={true}
                                        onNext={() => nextImage(p.propertyNumber)}
                                        onPrev={() => prevImage(p.propertyNumber)}
                                        imgIdx={getImgIdx(p.propertyNumber)}
                                        onClick={() => goToProperty(p.propertyNumber)}
                                        propertyImages={propertyImages}
                                        className={winterActive ? "winter-card" : undefined}
                                        winter={winterActive}
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Latest Properties Grid */}
            <section className="max-w-7xl mx-auto px-4 pb-10">
                <div className="flex items-center justify-between mb-4">
                    <h2 className="text-xl font-bold text-[#1a1a1a]">
                        {winterActive ? "استكشف عقارات روقان" : "أحدث العقارات"}
                    </h2>
                    <Link href="/properties" className="flex items-center gap-1 text-sm text-[#b88d2b] font-medium hover:underline">
                        عرض الكل
                        <ChevronLeft className="w-4 h-4" />
                    </Link>
                </div>

                {isLoading ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                        {[...Array(6)].map((_, i) => (
                            <div key={i} className="h-72 bg-gray-100 rounded-2xl animate-pulse" />
                        ))}
                    </div>
                ) : latestProperties.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
                        {latestProperties.map(p => (
                            <PropertyCard
                                key={p.propertyNumber}
                                property={p}
                                isPremium={isPublicPropertyPremium(p)}
                                onNext={() => nextImage(p.propertyNumber)}
                                onPrev={() => prevImage(p.propertyNumber)}
                                imgIdx={getImgIdx(p.propertyNumber)}
                                onClick={() => goToProperty(p.propertyNumber)}
                                propertyImages={propertyImages}
                                className={winterActive ? "winter-card" : undefined}
                                winter={winterActive}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20">
                        <p className="text-[#6b6b6b] text-lg">لا توجد عقارات</p>
                    </div>
                )}
            </section>

            {winterActive && winterOwnerCta}
        </div>

        {/* Scroll to top button */}
        {showScrollTop && (
            <button
                onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                className="fixed bottom-6 left-6 z-50 w-11 h-11 rounded-full bg-[#b88d2b] text-white shadow-lg hover:bg-[#9a7623] transition-all duration-300 flex items-center justify-center"
            >
                <ChevronUp className="w-5 h-5" />
            </button>
        )}

        {/* WhatsApp contact button */}
        {showScrollTop && (
            <a
                href="https://wa.me/966533220646"
                target="_blank"
                rel="noopener noreferrer"
                className="fixed bottom-6 right-6 z-50 px-6 py-3 rounded-full bg-[#25D366] text-white shadow-lg hover:bg-[#1da851] transition-all duration-300 flex items-center gap-2 font-bold text-sm"
            >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                تواصل معنا
            </a>
        )}

        <FilterModal
            showFilters={showFilters}
            setShowFilters={setShowFilters}
            selectedDirection={selectedDirection}
            setSelectedDirection={setSelectedDirection}
            selectedType={selectedType}
            setSelectedType={setSelectedType}
            maxPrice={maxPrice}
            maxPriceValue={maxPriceValue}
            setMaxPrice={setMaxPrice}
            selectedFacilities={selectedFacilities}
            toggleFacility={toggleFacility}
            clearFilters={clearFilters}
            hasActiveFilters={hasActiveFilters}
            DIRECTIONS={DIRECTIONS}
            TYPES={TYPES}
            FACILITIES={FACILITIES}
        />
        </>
    );
}

interface PropertyCardProps {
    property: Property;
    isPremium: boolean;
    onNext: () => void;
    onPrev: () => void;
    imgIdx: number;
    onClick: () => void;
    propertyImages: Map<string, string[]>;
    className?: string;
    winter?: boolean;
}

function PropertyCard({ property, isPremium, onNext, onPrev, imgIdx, onClick, propertyImages, className, winter }: PropertyCardProps) {
    const imageUrl = getCachedPropertyImage(property.propertyNumber, imgIdx, propertyImages);
    const mainPrice = getPrimaryPropertyPriceDisplay(property.prices);
    const publicLabel = getPublicPropertyLabel(property);
    const facilities = Array.isArray(property.facilities) ? property.facilities.slice(0, 2) : [];

    return (
        <Card
            className={`group overflow-hidden rounded-2xl cursor-pointer transition-shadow hover:shadow-lg border-0 shadow-sm ${className || ""}`}
            onClick={onClick}
        >
            <div className="relative">
                <img
                    src={imageUrl}
                    alt={publicLabel}
                    className={`w-full object-cover ${winter ? "h-44 md:h-52" : "h-40 md:h-48"}`}
                    onError={(e) => {
                        (e.target as HTMLImageElement).src = PROPERTY_IMAGE_PLACEHOLDER;
                    }}
                />

                <PropertyFavoriteButton
                    propertyNumber={property.propertyNumber}
                    className="absolute left-2 top-2 z-20"
                />

                {!isPremium && property.createdAt && (Date.now() - new Date(property.createdAt).getTime()) < 7 * 24 * 60 * 60 * 1000 && (
                    <div className="absolute top-2 right-2 bg-green-600/90 px-2.5 py-1 rounded-lg shadow backdrop-blur-sm">
                        <span className="text-white font-bold text-xs">جديد</span>
                    </div>
                )}

                <div
                    className="absolute inset-0 flex items-center justify-between px-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                >
                    <button
                        onClick={(e) => { e.stopPropagation(); onPrev(); }}
                        className="w-7 h-7 bg-white/90 rounded-full flex items-center justify-center shadow hover:bg-white transition-colors"
                    >
                        <ChevronRight className="w-4 h-4 text-gray-700" />
                    </button>
                    <button
                        onClick={(e) => { e.stopPropagation(); onNext(); }}
                        className="w-7 h-7 bg-white/90 rounded-full flex items-center justify-center shadow hover:bg-white transition-colors"
                    >
                        <ChevronLeft className="w-4 h-4 text-gray-700" />
                    </button>
                </div>
            </div>

            <div className={`p-3.5 ${winter ? "space-y-2" : ""}`}>
                {(isPremium || winter) && (
                    <h3 className="font-bold text-[#1a1a1a] text-sm mb-1 line-clamp-1">
                        {publicLabel}
                    </h3>
                )}

                <div className="flex items-center gap-1 text-[#6b6b6b]">
                    <MapPin className="w-3 h-3 flex-shrink-0" />
                    <span className="text-xs truncate">
                        {property.city}
                        {winter && property.direction ? ` · ${property.direction}` : ""}
                        {!winter && (property.location || "") ? ` · ${property.location}` : ""}
                    </span>
                </div>

                {winter && facilities.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                        {facilities.map((facility) => (
                            <span
                                key={facility}
                                className="rounded-full bg-[#f4eee3] px-2 py-0.5 text-[10px] font-semibold text-[#6b4d35]"
                            >
                                {facility}
                            </span>
                        ))}
                    </div>
                )}

                <div className="flex items-end justify-between pt-1">
                    <div>
                        {winter && (
                            <p className="mb-0.5 text-[10px] font-semibold text-muted-foreground">
                                تبدأ من
                            </p>
                        )}
                        <PriceDisplay amount={mainPrice} size="md" />
                    </div>
                    {isPremium && (
                        <span className="-ml-3 bg-[#f5f0e4] text-[#b88d2b] text-xs font-bold pl-3 pr-4 py-1.5 rounded-tr-full">مميز</span>
                    )}
                </div>
            </div>
        </Card>
    );
}
