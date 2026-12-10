"use client";

import { useSessionQuery } from "@/hooks/use-session";
import {
    getCustomerSessionCacheScope,
    hasServerResolvedContactIdentity,
    useContactIdentityQuery,
} from "@/hooks/use-contact-identity";
import { useCustomerProfileQuery } from "@/hooks/use-customer-account";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Home, Lightbulb, Loader2, LogIn, LogOut, LayoutDashboard, Shield, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContactIdentityMenu } from "@/components/contact/contact-identity-menu";
import { deriveHeaderAccountMode } from "@/components/contact/header-contact-state";
import { useSiteSettings } from "@/components/site-settings-provider";
import { isWinterCampaignActive } from "@shared/siteSettings";
import Link from "next/link";

export function Header() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const siteSettings = useSiteSettings();
    const { header: headerSettings, brand } = siteSettings;
    const winterActive = isWinterCampaignActive(siteSettings);
    const visibleHeaderHrefs = new Set(
        headerSettings.links
            .filter((link) => link.visible)
            .map((link) => link.href),
    );
    const logoUrl =
        headerSettings.logoUrl || brand.logoMarkUrl || brand.logoUrl || "/assets/logo-icon.png";
    const { data: session } = useSessionQuery();
    const contactIdentityQuery = useContactIdentityQuery();
    const hasResolvedContactIdentity = hasServerResolvedContactIdentity(contactIdentityQuery);
    const contactIdentity = hasResolvedContactIdentity
        ? contactIdentityQuery.data
        : undefined;
    const customerSessionScope = getCustomerSessionCacheScope(contactIdentityQuery);
    const customerProfileQuery = useCustomerProfileQuery(
        contactIdentity?.kind === "client" && Boolean(customerSessionScope),
        customerSessionScope,
    );
    const customerName = customerProfileQuery.data?.fullName.trim() || null;
    const isContactIdentityPending = !hasResolvedContactIdentity
        && (contactIdentityQuery.isPending || contactIdentityQuery.isFetching);

    // التحقق من الأدمن
    const { data: adminSession } = useQuery<{ isAdmin: boolean }>({
        queryKey: ["/api/admin/session"],
        staleTime: 1000 * 60 * 5,
    });

    const accountMode = deriveHeaderAccountMode({
        contactIdentityKind: contactIdentity?.kind,
        contactIdentityPending: isContactIdentityPending,
        ownerLoggedIn: Boolean(session?.user),
        adminLoggedIn: Boolean(adminSession?.isAdmin),
    });
    const isAuthenticated = accountMode === "owner" || accountMode === "admin";

    const handleHome = () => {
        sessionStorage.removeItem("propertyFilters");
        sessionStorage.removeItem("visibleCount");
        sessionStorage.removeItem("scrollPosition");
        sessionStorage.removeItem("shuffleKey");
        window.location.href = "/";
    };

    const handleLogout = async () => {
        try {
            await fetch("/api/owner/logout", {
                method: "POST",
                credentials: "include",
            });
            queryClient.clear();
        } catch (e) {
            console.error("Logout error:", e);
        }
        window.location.href = "/";
    };

    return (
        <header
            className={`${headerSettings.glass ? "header-glass" : "bg-background"} ${headerSettings.sticky ? "sticky top-0" : "relative"} z-50 overflow-visible`}
            style={{ height: `${headerSettings.height}px` }}
        >
            <div className="max-w-7xl mx-auto px-4 h-full flex items-center justify-between">
                <Link
                    href="/"
                    className="flex items-center hover:opacity-80 transition-opacity duration-300"
                    onClick={handleHome}
                >
                    {headerSettings.showLogo ? (
                        winterActive ? (
                            <span className="winter-logo-crop" aria-label={brand.name || "روقـان"}>
                                <img
                                    src="/assets/logo-full.png"
                                    alt={brand.name || "روقـان"}
                                    className="winter-logo-crop-image"
                                />
                            </span>
                        ) : (
                            <img
                                src={logoUrl}
                                alt={brand.name || "روقـان"}
                                className="h-11 w-auto object-contain drop-shadow-sm sm:h-14 md:h-[64px]"
                            />
                        )
                    ) : (
                        <span className="text-lg font-bold text-foreground">
                            {headerSettings.title || brand.name}
                        </span>
                    )}
                </Link>
                <nav className="flex items-center gap-0.5 sm:gap-1 md:gap-2">
                    {visibleHeaderHrefs.has("/") && (
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={handleHome}
                            title="الرئيسية - مسح الفلاتر"
                            data-testid="button-home-clear-filters"
                            className={`hover:bg-primary/10 transition-colors duration-200 rounded-xl h-10 ${winterActive ? "w-auto gap-1.5 px-2.5" : "w-10"}`}
                        >
                            <Home className="w-5 h-5 text-foreground/80" />
                            {winterActive && (
                                <span className="hidden text-xs font-semibold lg:inline">الرئيسية</span>
                            )}
                        </Button>
                    )}
                    {visibleHeaderHrefs.has("/suggest") && (
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/suggest")}
                            title="اقترح لنا"
                            className={`hover:bg-primary/10 transition-colors duration-200 rounded-xl h-10 ${winterActive ? "w-auto gap-1.5 px-2.5" : "w-10"}`}
                        >
                            <Lightbulb className="w-5 h-5 text-foreground/80" />
                            {winterActive && (
                                <span className="hidden text-xs font-semibold lg:inline">اقترح لنا</span>
                            )}
                        </Button>
                    )}

                    {visibleHeaderHrefs.has("/blog") && (
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/blog")}
                            title="المدونة"
                            data-testid="button-blog"
                            className={`hover:bg-primary/10 transition-colors duration-200 rounded-xl h-10 ${winterActive ? "w-auto gap-1.5 px-2.5" : "w-10"}`}
                        >
                            <BookOpen className="w-5 h-5 text-foreground/80" />
                            {winterActive && (
                                <span className="hidden text-xs font-semibold lg:inline">المدونة</span>
                            )}
                        </Button>
                    )}

                    {winterActive && (
                        <Link
                            href="/subscription"
                            className="hidden h-10 items-center rounded-xl border border-[#b8763e]/45 bg-[#b8763e]/12 px-3 text-xs font-bold text-[#f7f4ee] transition hover:bg-[#b8763e]/22 lg:inline-flex"
                        >
                            أضف عقارك
                        </Link>
                    )}

                    {accountMode === "owner" && (
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/owner/dashboard")}
                            title="لوحة التحكم"
                            className="hover:bg-primary/10 transition-colors duration-200 rounded-xl h-10 w-10"
                        >
                            <LayoutDashboard className="w-5 h-5 text-primary" />
                        </Button>
                    )}

                    {headerSettings.showAdmin && accountMode === "admin" && (
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => router.push("/admin")}
                            title="لوحة الأدمن"
                            data-testid="button-admin-panel"
                            className="hover:bg-red-50 transition-colors duration-200 rounded-xl h-10 w-10"
                        >
                            <Shield className="w-5 h-5 text-red-600" />
                        </Button>
                    )}

                    {accountMode === "loading" ? (
                        <div
                            role="status"
                            aria-label="جاري التحقق من حالة التواصل"
                            data-testid="header-account-loading"
                            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-background/60 text-muted-foreground"
                        >
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        </div>
                    ) : accountMode === "client" && contactIdentity ? (
                        <ContactIdentityMenu
                            identity={contactIdentity}
                            customerName={customerName}
                        />
                    ) : headerSettings.showLogin || isAuthenticated ? (
                        <Button
                            variant={isAuthenticated ? "outline" : "default"}
                            size="icon"
                            onClick={isAuthenticated ? handleLogout : () => router.push("/customer/login")}
                            title={isAuthenticated ? "تسجيل الخروج" : "تسجيل الدخول"}
                            className={`transition-all duration-200 rounded-xl h-10 ${winterActive ? "w-auto gap-1.5 px-3" : "w-10"} ${!isAuthenticated ? 'gradient-golden hover:shadow-golden' : 'border-primary/30 hover:bg-primary/5'}`}
                        >
                            {isAuthenticated ? (
                                <LogOut className="w-5 h-5 text-foreground/80" />
                            ) : (
                                <LogIn className="w-5 h-5 text-white" />
                            )}
                            {winterActive && (
                                <span className={`hidden text-xs font-bold lg:inline ${isAuthenticated ? "text-foreground/80" : "text-white"}`}>
                                    {isAuthenticated ? "خروج" : "دخول"}
                                </span>
                            )}
                        </Button>
                    ) : null}
                </nav>
            </div>
        </header>
    );
}
