"use client";

import { usePathname } from "next/navigation";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { DeployBar } from "@/components/deploy-bar";
import { LocalPathSwitch } from "@/components/local-path-switch";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import QueryProvider from "@/lib/query-provider";
import { SiteSettingsProvider } from "@/components/site-settings-provider";
import { isWinterCampaignActive, type SiteSettings } from "@shared/siteSettings";

export default function LayoutContent({
    children,
    settings,
}: {
    children: React.ReactNode;
    settings: SiteSettings;
}) {
    const pathname = usePathname();
    const isAdmin = pathname?.startsWith("/admin") ?? false;
    const isPropertyDetails = /^\/property\/[^/]+\/?$/.test(pathname || "");
    const winterActive = !isAdmin && isWinterCampaignActive(settings);

    return (
        <SiteSettingsProvider settings={settings}>
            <QueryProvider>
                <TooltipProvider>
                    <div
                        className={`min-h-screen flex flex-col bg-background ${
                            winterActive ? "winter-theme" : ""
                        }`}
                        data-winter-campaign={winterActive ? "true" : undefined}
                    >
                        <DeployBar />
                        {/* LOCAL-only: build-time gate, never rendered in TEST/LIVE builds. */}
                        {process.env.NODE_ENV !== "production" && <LocalPathSwitch />}
                        <Header />
                        <main className="flex-1">
                            {children}
                        </main>
                        {!isAdmin && !isPropertyDetails && <Footer />}
                        <Toaster />
                    </div>
                </TooltipProvider>
            </QueryProvider>
        </SiteSettingsProvider>
    );
}
