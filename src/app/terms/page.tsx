import type { Metadata } from "next";
import { TermsPageClient } from "@/components/terms/terms-page-client";

export const metadata: Metadata = {
  title: "الشروط والأحكام | روقان",
  description: "الشروط والأحكام وسياسات الاشتراكات والعمولات في منصة روقان.",
};

export default function TermsPage() {
  return <TermsPageClient />;
}
