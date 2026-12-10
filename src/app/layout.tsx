import type { Metadata } from "next";
import "./globals.css";
import LayoutContent from "./layout-content";
import { siteSettingsService } from "../../server/services/SiteSettingsService";
import {
    buildSiteScopedCss,
    getSiteFontStylesheetUrls,
} from "../../shared/siteSettings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
    const { settings } = await siteSettingsService.getPublicSettings();
    const title =
        settings.site.seo.defaultTitle ||
        settings.site.name ||
        settings.brand.name;
    const description =
        settings.site.seo.description || settings.site.description;
    const image =
        settings.site.seo.socialImage || settings.brand.logoUrl || undefined;
    const keywords = settings.site.seo.keywords
        ? settings.site.seo.keywords
              .split(",")
              .map((keyword) => keyword.trim())
              .filter(Boolean)
        : undefined;

    return {
        title,
        description,
        ...(keywords && keywords.length > 0 ? { keywords } : {}),
        openGraph: {
            title,
            description,
            ...(image ? { images: [{ url: image }] } : {}),
        },
    };
}

export default async function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    // Read the published site settings on the server so the very first paint
    // already reflects the admin-approved identity, fonts, colors and SEO.
    const { settings } = await siteSettingsService.getPublicSettings();
    const themeCss = buildSiteScopedCss(settings);
    const fontStylesheets = getSiteFontStylesheetUrls();
    const favicon = settings.brand.faviconUrl || "/assets/rwqan-logo.jpeg";

    return (
        <html lang="ar" dir="rtl" data-site-theme="published">
            <head>
                <link rel="icon" href={favicon} />
                <link rel="shortcut icon" href={favicon} />
                {fontStylesheets.map((href) => (
                    <link key={href} rel="stylesheet" href={href} />
                ))}
                <style
                    id="site-settings-theme"
                    dangerouslySetInnerHTML={{ __html: themeCss }}
                />
                <meta
                    name="google-site-verification"
                    content="YP-NxidFz8ZdzkgmHj24_gsaL0okWiIW5G4o7kkcetY"
                />
            </head>
            <body className="font-sans antialiased bg-background text-foreground custom-scrollbar modern-layout">
                <LayoutContent settings={settings}>{children}</LayoutContent>
            </body>
        </html>
    );
}
