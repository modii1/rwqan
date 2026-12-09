"use client";

import { useEffect, useState } from "react";
import { MapPin, Phone, Mail, ExternalLink } from "lucide-react";
import { useSiteSettings } from "@/components/site-settings-provider";
import type { SiteFooterBlock, SiteLink } from "@shared/siteSettings";

function renderCopyright(text: string, year: number): string {
    return text.replace(/\{year\}/g, String(year));
}

export function Footer() {
    const settings = useSiteSettings();
    const { footer, site, brand } = settings;
    const [termsVisible, setTermsVisible] = useState(false);

    useEffect(() => {
        let active = true;
        fetch("/api/terms/status", { cache: "no-store" })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (active && data?.visible === true) setTermsVisible(true);
            })
            .catch(() => {
                // The footer link simply stays hidden when status is unavailable.
            });
        return () => {
            active = false;
        };
    }, []);

    // The legal terms link is only shown when the terms document is actually
    // published and visible, regardless of what the footer config says.
    const isLinkVisible = (href: string) =>
        href === "/terms" ? termsVisible : true;

    const visibleBlocks = [...footer.blocks]
        .filter((block) => block.visible)
        .sort((a, b) => a.order - b.order);

    const sortedLinks = (links: SiteLink[]) =>
        [...links]
            .filter((link) => link.visible && isLinkVisible(link.href))
            .sort((a, b) => a.order - b.order);

    const year = new Date().getFullYear();

    const renderBlock = (block: SiteFooterBlock) => {
        const links = sortedLinks(block.links);

        if (block.type === "brand") {
            const description = block.description || site.description || brand.description;
            return (
                <div key={block.id} className="space-y-4" data-footer-block={block.id}>
                    {block.showLogo && (
                        <img
                            src={settings.brand.logoMarkUrl || settings.brand.logoUrl || "/assets/logo-icon.png"}
                            alt={brand.name}
                            className="h-16 w-auto"
                        />
                    )}
                    {block.description && (
                        <p className="text-muted-foreground text-sm leading-relaxed max-w-xs">
                            {description}
                        </p>
                    )}
                </div>
            );
        }

        if (block.type === "contact") {
            const contact = site.contact;
            return (
                <div key={block.id} className="space-y-4" data-footer-block={block.id}>
                    {block.title && (
                        <h3 className="font-bold text-lg text-foreground">{block.title}</h3>
                    )}
                    <div className="space-y-3">
                        {block.showPhone && contact.phone && (
                            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                <Phone className="w-4 h-4 text-primary" />
                                <span>{contact.phone}</span>
                            </div>
                        )}
                        {block.showEmail && contact.email && (
                            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                <Mail className="w-4 h-4 text-primary" />
                                <span>{contact.email}</span>
                            </div>
                        )}
                        {block.showAddress && contact.address && (
                            <div className="flex items-center gap-3 text-sm text-muted-foreground">
                                <MapPin className="w-4 h-4 text-primary" />
                                <span>{contact.address}</span>
                            </div>
                        )}
                        {links.map((link) => (
                            <a
                                key={link.id}
                                href={link.href}
                                className="flex items-center gap-3 text-sm text-muted-foreground hover:text-primary transition-colors duration-200"
                                target={/^https?:\/\//i.test(link.href) ? "_blank" : undefined}
                                rel={/^https?:\/\//i.test(link.href) ? "noopener noreferrer" : undefined}
                            >
                                <ExternalLink className="w-4 h-4 text-primary" />
                                <span>{link.label}</span>
                            </a>
                        ))}
                    </div>
                </div>
            );
        }

        // links / social / apps / legal all share the same list rendering.
        return (
            <div key={block.id} className="space-y-4" data-footer-block={block.id}>
                {block.title && (
                    <h3 className="font-bold text-lg text-foreground">{block.title}</h3>
                )}
                {block.description && (
                    <p className="text-muted-foreground text-sm leading-relaxed">
                        {block.description}
                    </p>
                )}
                {links.length > 0 && (
                    <nav className="space-y-3">
                        {links.map((link) => (
                            <a
                                key={link.id}
                                href={link.href}
                                className="block text-muted-foreground hover:text-primary transition-colors duration-200 text-sm"
                                target={/^https?:\/\//i.test(link.href) ? "_blank" : undefined}
                                rel={/^https?:\/\//i.test(link.href) ? "noopener noreferrer" : undefined}
                            >
                                {link.label}
                            </a>
                        ))}
                    </nav>
                )}
            </div>
        );
    };

    return (
        <footer className="bg-gradient-to-b from-background to-muted/30 mt-auto relative overflow-hidden">
            {/* Decorative top line */}
            <div className="footer-line" />

            <div className="max-w-7xl mx-auto px-4 pt-16 pb-8">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-12 mb-12">
                    {visibleBlocks.map(renderBlock)}
                </div>

                {/* Divider */}
                <div className="divider-gold mb-8" />

                {/* Bottom Section */}
                {footer.bottom.visible && (
                    <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                        {footer.bottom.text && (
                            <p className="text-xs text-muted-foreground">
                                {footer.bottom.text}
                            </p>
                        )}
                        {footer.bottom.copyright && (
                            <p className="text-xs text-muted-foreground">
                                {footer.bottom.showYear
                                    ? renderCopyright(footer.bottom.copyright, year)
                                    : footer.bottom.copyright.replace(/\s*\{year\}\s*/g, " ").trim()}
                            </p>
                        )}
                    </div>
                )}
            </div>
        </footer>
    );
}
