"use client";
// client/src/pages/admin/index.tsx
"use client";
import { useRouter } from "next/navigation";
import AdminWhatsAppSection from "./sections/whatsapp";
import AdminVerificationSection from "./sections/verification";
import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Home,
  CreditCard,
  Gift,
  Inbox,
  Settings,
  DollarSign,
  BarChart3,
  TrendingUp,
  Users,
  Zap,
  HardDrive,
  Code2,
  Eye,
  Smartphone,
  Monitor,
  Tablet,
  MapPin,
  MessageCircle,
  ArrowRight,
  Clock,
  Bell,
  Wallet,
  Settings2,
  Calendar,
  ChevronDown,
  Volume2,
  VolumeX,
  Package,
  Building2,
  Flag,
  FileText,
  Link,
  MousePointerClick,
  PauseCircle,
  ReceiptText,
  ListChecks,
  Rocket,
  Star,
  ShieldCheck,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

import PropertiesSection from "./sections/properties";
import AdminSubscriptionsSection from "./sections/admin-subscriptions";
import PackagesSection from "./sections/packages";
import DiscountsSection from "./sections/discounts";
import RequestsSection from "./sections/requests";
import PaymentsSection from "./sections/payments";
import AdminAnalytics from "./admin-analytics";
import AdminBackup from "./admin-backup";
import AdminCodeBackup from "./admin-code-backup";
import VerificationLogsPage from "./sections/verification-logs";
import PlatformSettingsSection from "./sections/platform-settings";
import PartnerProfitsSection from "./sections/partner-profits";
import FeeConfigsSection from "./sections/fee-configs";
import AdminAddonsSection from "./sections/addons";
import BankAccountsSection from "./sections/bank-accounts";
import FeatureFlagsSection from "./sections/feature-flags";
import AdminBlogSection from "./sections/blog";
import AdminLinkedPropertiesSection from "./sections/linked-properties";
import AdminOccasionsSection from "./sections/occasions";
import ContactAnalyticsSection from "./sections/contact-analytics";
import SuspendedSubscriptionsSection from "./sections/suspended-subscriptions";
import BookingCommissionsSection from "./sections/booking-commissions";
import CustomersSection from "./sections/customers";
import DeploySection from "./sections/deploy";
import AdminOperationsInbox from "./sections/operations-inbox";
import PropertyReviewsSection from "./sections/property-reviews";
import OwnerFollowupsSection from "./sections/owner-followups";
import CommissionPolicySection from "./sections/commission-policy";
import TermsSection from "./sections/terms";
import { formatDateGMT3, formatFullDate } from "@/lib/dateUtils";


export type AdminSection =
  | ""
  | "operations"
  | "properties"
  | "linked-properties"
  | "subscriptions"
  | "suspended-subscriptions"
  | "packages"
  | "commission-policy"
  | "discounts"
  | "addons"
  | "requests"
  | "contact-analytics"
  | "booking-commissions"
  | "customers"
  | "owner-followups"
  | "property-reviews"
  | "payments"
  | "analytics"
  | "verification"
  | "verification-logs"
  | "backup"
  | "code-backup"
  | "whatsapp"
  | "settings"
  | "partner-profits"
  | "fee-configs"
  | "bank-accounts"
  | "feature-flags"
  | "blog"
  | "terms"
  | "occasions"
  | "deploy";


export default function AdminDashboard({ initialSection }: { initialSection?: AdminSection } = {}) {
  const [activeSection, setActiveSection] = useState<AdminSection>(initialSection || "");

  // تحقق جلسة الأدمن
  const { data: adminSession, isLoading } = useQuery<{ isAdmin: boolean }>({
    queryKey: ["/api/admin/session"],
  });

  // جلب التنبيهات للعداد
  const { data: alertsData } = useQuery<any>({
    queryKey: ["/api/admin/alerts"],
    staleTime: 1000 * 60 * 2, // 2 دقيقة
  });

  const alertCount = alertsData?.summary?.totalAlerts || 0;

  // إعادة التوجيه إذا لم يكن أدمن - في useEffect لتجنب تحديث الحالة أثناء الـ render
  const router = useRouter();
  const navigateSection = (section: AdminSection) => {
    setActiveSection(section);
    router.push(section ? `/admin/${section}` : "/admin");
  };
  useEffect(() => {
    setActiveSection(initialSection || "");
  }, [initialSection]);
  useEffect(() => {
    if (isLoading) return;
    if (!adminSession?.isAdmin) {
      router.push("/owner/login");
    }
  }, [adminSession, isLoading, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Card className="p-8 text-center">
          <div className="inline-block w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-lg font-semibold text-foreground">
            جارٍ التحقق من الدخول...
          </p>
        </Card>
      </div>
    );
  }

  // إذا لم يكن أدمن، لا تعرض شيء (سيتم التوجيه عبر useEffect)
  if (!adminSession?.isAdmin) {
    return null;
  }


  return (
    <div className="flex min-h-screen w-full min-w-0 max-w-full flex-col overflow-x-hidden bg-background md:flex-row" dir="rtl">
      {/* Header للموبايل */}
      <div className="md:hidden border-b border-border bg-card p-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <LayoutDashboard className="w-5 h-5 text-primary" />
          <div>
            <h2 className="text-sm font-bold text-primary">لوحة التحكم</h2>
            <p className="text-[10px] text-muted-foreground">إدارة العقارات</p>
          </div>
        </div>
        {/* أيقونة التنبيهات مع العداد */}
        <button
          onClick={() => navigateSection("")}
          className="relative p-2 rounded-lg hover:bg-muted/50 transition"
          data-testid="button-alerts-mobile"
        >
          <Bell className="w-5 h-5 text-muted-foreground" />
          {alertCount > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse">
              {alertCount > 9 ? '9+' : alertCount}
            </span>
          )}
        </button>
      </div>

      {/* Sidebar */}
      <aside className="admin-sidebar-scroll w-full md:w-72 bg-card border-b md:border-b-0 md:border-l px-2 md:px-3 py-3 md:py-4 flex md:flex-col gap-1.5 md:gap-1 overflow-x-auto md:overflow-y-auto md:overflow-x-hidden md:sticky md:top-0 md:h-screen md:border-l">
        <div className="hidden md:flex items-center justify-between px-2 pb-3 mb-1 border-b border-border/50">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
              <LayoutDashboard className="w-4 h-4 text-primary" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">لوحة التحكم</h2>
              <p className="text-xs text-muted-foreground">إدارة الموارد</p>
            </div>
          </div>
          {/* أيقونة التنبيهات في السايدبار */}
          <button
            onClick={() => navigateSection("")}
            className="relative p-1.5 rounded-lg hover:bg-muted/50 transition"
            data-testid="button-alerts-desktop"
          >
            <Bell className="w-4 h-4 text-muted-foreground" />
            {alertCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center animate-pulse">
                {alertCount > 9 ? '9+' : alertCount}
              </span>
            )}
          </button>
        </div>

        <SidebarGroup title="الرئيسية" active={activeSection === "" || activeSection === "operations"} defaultOpen>
          <SidebarButton
            icon={<LayoutDashboard className="w-4 h-4 text-primary" />}
            label="الرئيسية والتنبيهات"
            active={activeSection === ""}
            onClick={() => navigateSection("")}
          />
          <SidebarButton
            icon={<ListChecks className="w-4 h-4 text-[#8b6b25]" />}
            label="صندوق العمليات"
            active={activeSection === "operations"}
            onClick={() => navigateSection("operations")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="إدارة العقارات"
          active={
            activeSection === "properties" ||
            activeSection === "linked-properties" ||
            activeSection === "subscriptions" ||
            activeSection === "suspended-subscriptions" ||
            activeSection === "requests"
          }
          defaultOpen
        >
          <SidebarButton
            icon={<Home className="w-4 h-4" />}
            label="العقارات"
            active={activeSection === "properties"}
            onClick={() => navigateSection("properties")}
          />
          <SidebarButton
            icon={<Link className="w-4 h-4 text-amber-600" />}
            label="العقارات المضافة"
            active={activeSection === "linked-properties"}
            onClick={() => navigateSection("linked-properties")}
          />
          <SidebarButton
            icon={<CreditCard className="w-4 h-4" />}
            label="الاشتراكات"
            active={activeSection === "subscriptions"}
            onClick={() => navigateSection("subscriptions")}
          />
          <SidebarButton
            icon={<PauseCircle className="w-4 h-4 text-slate-600" />}
            label="الاشتراكات الموقوفة"
            active={activeSection === "suspended-subscriptions"}
            onClick={() => navigateSection("suspended-subscriptions")}
          />
          <SidebarButton
            icon={<Inbox className="w-4 h-4" />}
            label="الطلبات"
            active={activeSection === "requests"}
            onClick={() => navigateSection("requests")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="العمليات المالية"
          active={
            activeSection === "payments" ||
            activeSection === "packages" ||
            activeSection === "commission-policy" ||
            activeSection === "discounts" ||
            activeSection === "addons" ||
            activeSection === "partner-profits" ||
            activeSection === "fee-configs" ||
            activeSection === "bank-accounts"
          }
        >
          <SidebarButton
            icon={<DollarSign className="w-4 h-4" />}
            label="المدفوعات"
            active={activeSection === "payments"}
            onClick={() => navigateSection("payments")}
          />
          <SidebarButton
            icon={<Gift className="w-4 h-4" />}
            label="الباقات"
            active={activeSection === "packages"}
            onClick={() => navigateSection("packages")}
          />
          <SidebarButton
            icon={<Wallet className="w-4 h-4 text-amber-700" />}
            label="سياسة العمولات"
            active={activeSection === "commission-policy"}
            onClick={() => navigateSection("commission-policy")}
          />
          <SidebarButton
            icon={<Gift className="w-4 h-4" />}
            label="الخصومات"
            active={activeSection === "discounts"}
            onClick={() => navigateSection("discounts")}
          />
          <SidebarButton
            icon={<Zap className="w-4 h-4 text-violet-600" />}
            label="الإضافات"
            active={activeSection === "addons"}
            onClick={() => navigateSection("addons")}
          />
          <SidebarButton
            icon={<Wallet className="w-4 h-4 text-emerald-600" />}
            label="أرباح الشريك"
            active={activeSection === "partner-profits"}
            onClick={() => navigateSection("partner-profits")}
          />
          <SidebarButton
            icon={<Settings2 className="w-4 h-4 text-amber-600" />}
            label="إعدادات الرسوم"
            active={activeSection === "fee-configs"}
            onClick={() => navigateSection("fee-configs")}
          />
          <SidebarButton
            icon={<Building2 className="w-4 h-4 text-blue-600" />}
            label="الحسابات البنكية"
            active={activeSection === "bank-accounts"}
            onClick={() => navigateSection("bank-accounts")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="الحجوزات والعملاء"
          active={
            activeSection === "booking-commissions" ||
            activeSection === "customers" ||
            activeSection === "owner-followups" ||
            activeSection === "property-reviews"
          }
        >
          <SidebarButton
            icon={<ReceiptText className="w-4 h-4 text-[#8b6b25]" />}
            label="الحجوزات والعمولات"
            active={activeSection === "booking-commissions"}
            onClick={() => navigateSection("booking-commissions")}
          />
          <SidebarButton
            icon={<Users className="w-4 h-4 text-emerald-700" />}
            label="العملاء"
            active={activeSection === "customers"}
            onClick={() => navigateSection("customers")}
          />
          <SidebarButton
            icon={<Users className="w-4 h-4 text-blue-700" />}
            label="متابعة الملاك"
            active={activeSection === "owner-followups"}
            onClick={() => navigateSection("owner-followups")}
          />
          <SidebarButton
            icon={<Star className="w-4 h-4 text-amber-600" />}
            label="تقييمات العملاء"
            active={activeSection === "property-reviews"}
            onClick={() => navigateSection("property-reviews")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="التواصل والتحليلات"
          active={
            activeSection === "contact-analytics" ||
            activeSection === "whatsapp" ||
            activeSection === "analytics"
          }
        >
          <SidebarButton
            icon={<MousePointerClick className="w-4 h-4 text-green-700" />}
            label="تحليلات التواصل"
            active={activeSection === "contact-analytics"}
            onClick={() => navigateSection("contact-analytics")}
          />
          <SidebarButton
            icon={<MessageCircle className="w-4 h-4 text-green-600" />}
            label="نظام الواتساب"
            active={activeSection === "whatsapp"}
            onClick={() => navigateSection("whatsapp")}
          />
          <SidebarButton
            icon={<BarChart3 className="w-4 h-4" />}
            label="إحصائيات"
            active={activeSection === "analytics"}
            onClick={() => navigateSection("analytics")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="التوثيق والأمان"
          active={
            activeSection === "verification" ||
            activeSection === "verification-logs" ||
            activeSection === "backup" ||
            activeSection === "code-backup"
          }
        >
          <SidebarButton
            icon={<Clock className="w-4 h-4" />}
            label="نظام التحقق"
            active={activeSection === "verification"}
            onClick={() => navigateSection("verification")}
          />
          <SidebarButton
            icon={<BarChart3 className="w-4 h-4 text-orange-500" />}
            label="سجل التحقق"
            active={activeSection === "verification-logs"}
            onClick={() => navigateSection("verification-logs")}
          />
          <SidebarButton
            icon={<HardDrive className="w-4 h-4" />}
            label="النسخ الاحتياطية"
            active={activeSection === "backup"}
            onClick={() => navigateSection("backup")}
          />
          <SidebarButton
            icon={<Code2 className="w-4 h-4" />}
            label="نسخ الأكواد"
            active={activeSection === "code-backup"}
            onClick={() => navigateSection("code-backup")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="المحتوى والموقع"
          active={
            activeSection === "occasions" ||
            activeSection === "blog" ||
            activeSection === "terms" ||
            activeSection === "deploy"
          }
        >
          <SidebarButton
            icon={<Calendar className="w-4 h-4 text-amber-600" />}
            label="المناسبات"
            active={activeSection === "occasions"}
            onClick={() => navigateSection("occasions")}
          />
          <SidebarButton
            icon={<FileText className="w-4 h-4 text-teal-600" />}
            label="المدونة"
            active={activeSection === "blog"}
            onClick={() => navigateSection("blog")}
          />
          <SidebarButton
            icon={<FileText className="w-4 h-4 text-amber-700" />}
            label="الشروط والأحكام"
            active={activeSection === "terms"}
            onClick={() => navigateSection("terms")}
          />
          <SidebarButton
            icon={<Rocket className="w-4 h-4 text-indigo-600" />}
            label="نظام النشر"
            active={activeSection === "deploy"}
            onClick={() => navigateSection("deploy")}
          />
        </SidebarGroup>

        <SidebarGroup
          title="إعدادات المنصة"
          active={activeSection === "settings" || activeSection === "feature-flags"}
          defaultOpen
        >
          <SidebarButton
            icon={<Settings className="w-4 h-4 text-primary" />}
            label="إعدادات المنصة"
            active={activeSection === "settings" || activeSection === "feature-flags"}
            onClick={() => navigateSection("settings")}
          />
        </SidebarGroup>

        <div className="contents md:mt-auto md:block md:border-t md:border-border/50 md:pt-3">
          <SidebarButton
            icon={<ArrowRight className="w-4 h-4" />}
            label="رجوع للموقع"
            active={false}
            onClick={() => router.push("/")}
          />
        </div>
      </aside>

      {/* المحتوى */}
      <main className="min-w-0 max-w-full flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-3 md:p-6">
        {/* زر الرجوع */}
        {activeSection !== "" && (
          <button
            onClick={() => navigateSection("")}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-primary/10 text-primary border border-primary/30 rounded-lg hover:bg-primary/20 mb-4 transition"
            data-testid="button-back"
          >
            <ArrowRight className="w-4 h-4" />
            رجوع للرئيسية
          </button>
        )}

        {activeSection === "" && <AlertsDashboard />}

        {activeSection === "operations" && <AdminOperationsInbox />}
        {activeSection === "properties" && <PropertiesSection />}
        {activeSection === "linked-properties" && <AdminLinkedPropertiesSection />}
        {activeSection === "subscriptions" && <AdminSubscriptionsSection />}
        {activeSection === "suspended-subscriptions" && <SuspendedSubscriptionsSection />}
        {activeSection === "payments" && <PaymentsSection />}
        {activeSection === "packages" && <PackagesSection />}
        {activeSection === "commission-policy" && <CommissionPolicySection />}
        {activeSection === "discounts" && <DiscountsSection />}
        {activeSection === "addons" && <AdminAddonsSection />}
        {activeSection === "requests" && <RequestsSection />}
        {activeSection === "contact-analytics" && <ContactAnalyticsSection />}
        {activeSection === "booking-commissions" && <BookingCommissionsSection />}
        {activeSection === "customers" && <CustomersSection />}
        {activeSection === "owner-followups" && <OwnerFollowupsSection />}
        {activeSection === "property-reviews" && <PropertyReviewsSection />}
        {activeSection === "analytics" && <AnalyticsContent />}
        {activeSection === "backup" && <AdminBackup />}
        {activeSection === "code-backup" && <AdminCodeBackup />}
        {activeSection === "whatsapp" && <AdminWhatsAppSection />}
        {activeSection === "verification" && <AdminVerificationSection />}
        {activeSection === "verification-logs" && <VerificationLogsPage />}
        {activeSection === "settings" && <PlatformSettingsSection />}
        {activeSection === "partner-profits" && <PartnerProfitsSection />}
        {activeSection === "fee-configs" && <FeeConfigsSection />}
        {activeSection === "bank-accounts" && <BankAccountsSection />}
        {activeSection === "feature-flags" && <FeatureFlagsSection />}
        {activeSection === "blog" && <AdminBlogSection />}
        {activeSection === "terms" && <TermsSection />}
        {activeSection === "occasions" && <AdminOccasionsSection />}
        {activeSection === "deploy" && <DeploySection />}
      </main>
    </div>
  );
}

const GROUP_ICONS: Record<string, React.ReactNode> = {
  "الرئيسية": <LayoutDashboard />,
  "إدارة العقارات": <Building2 />,
  "العمليات المالية": <Wallet />,
  "الحجوزات والعملاء": <Users />,
  "التواصل والتحليلات": <BarChart3 />,
  "التوثيق والأمان": <ShieldCheck />,
  "المحتوى والموقع": <FileText />,
  "إعدادات المنصة": <Settings />,
};

function SidebarButton({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`group relative flex shrink-0 items-center justify-start gap-2.5 overflow-hidden rounded-lg px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap md:w-full md:text-sm md:whitespace-normal ${
        active
          ? "bg-primary/10 text-primary"
          : "bg-transparent text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      }`}
    >
      {active ? (
        <span aria-hidden="true" className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-primary" />
      ) : null}
      <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-4 [&_svg]:w-4 [&_svg]:text-current">
        {icon}
      </span>
      <span>{label}</span>
    </button>
  );
}

function SidebarGroup({
  title,
  active,
  defaultOpen = false,
  children,
}: {
  title: string;
  active: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const storageKey = "adminSidebarGroups";
  const [open, setOpen] = useState(defaultOpen);

  // Load persisted group state once on the client.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (typeof parsed[title] === "boolean") setOpen(parsed[title]);
      }
    } catch {
      // Ignore corrupt storage; fall back to defaults.
    }
  }, [title]);

  // Always reveal the group that contains the active section.
  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  const toggle = () => {
    setOpen((previous) => {
      const next = !previous;
      try {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
        parsed[title] = next;
        localStorage.setItem(storageKey, JSON.stringify(parsed));
      } catch {
        // Persistence is best-effort only.
      }
      return next;
    });
  };

  return (
    <div
      className="shrink-0 md:border-t md:border-border/40 md:pt-1.5"
      data-sidebar-group={title}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className={`hidden md:flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors ${
          active
            ? "text-primary"
            : "text-muted-foreground/80 hover:bg-muted/40 hover:text-foreground"
        }`}
      >
        <span className="flex h-4 w-4 shrink-0 items-center justify-center [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-current">
          {GROUP_ICONS[title] ?? <LayoutDashboard />}
        </span>
        <span className="flex-1 text-start">{title}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${
            open ? "" : "-rotate-90"
          }`}
        />
      </button>
      <div
        className={`flex gap-1.5 md:flex-col md:gap-0.5 md:ps-1 md:pt-0.5 ${
          open ? "md:flex" : "md:hidden"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function AlertsDashboard() {
  const [expandedAlerts, setExpandedAlerts] = useState<Record<number, boolean>>({});

  const { data: alertsData, isLoading } = useQuery<any>({
    queryKey: ["/api/admin/alerts"],
    staleTime: 1000 * 60 * 2, // 2 دقيقة
  });

  // صوت التنبيه - متوافق مع Safari و Android
  const alertCount = alertsData?.summary?.totalAlerts || 0;
  const prevAlertCount = useRef(alertCount);
  const audioContextRef = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('adminSoundEnabled') === 'true';
    }
    return false;
  });

  const enableSound = useCallback(() => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      if (audioContextRef.current.state === 'suspended') {
        audioContextRef.current.resume();
      }
      setSoundEnabled(true);
      localStorage.setItem('adminSoundEnabled', 'true');

      const ctx = audioContextRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 600;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    } catch (e) {
      console.log('Sound not supported');
    }
  }, []);

  const disableSound = useCallback(() => {
    setSoundEnabled(false);
    localStorage.setItem('adminSoundEnabled', 'false');
  }, []);

  const playAlertSound = useCallback(() => {
    if (!soundEnabled) return;
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const playNote = (freq: number, startTime: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.3, startTime);
        gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration);
        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playNote(600, now, 0.15);
      playNote(800, now + 0.15, 0.15);
      playNote(1000, now + 0.3, 0.2);
    } catch (e) {
      console.log('Sound not supported');
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (alertCount > prevAlertCount.current && prevAlertCount.current > 0) {
      playAlertSound();
    }
    prevAlertCount.current = alertCount;
  }, [alertCount, playAlertSound]);

  const toggleExpand = (idx: number) => {
    setExpandedAlerts(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto mb-3"></div>
          <p className="text-muted-foreground text-sm">جاري تحميل التنبيهات...</p>
        </div>
      </div>
    );
  }

  const alerts = alertsData?.alerts || [];
  const stats = alertsData?.stats || {};
  const summary = alertsData?.summary || {};

  const getAlertIcon = (category: string) => {
    switch (category) {
      case 'new-properties': return <Home className="w-5 h-5 text-white" />;
      case 'new-subscriptions': return <Calendar className="w-5 h-5 text-white" />;
      case 'property-updates': return <TrendingUp className="w-5 h-5 text-white" />;
      case 'new-payments': return <CreditCard className="w-5 h-5 text-white" />;
      case 'pending-payments': return <Bell className="w-5 h-5 text-white" />;
      case 'suggestions': return <Zap className="w-5 h-5 text-white" />;
      case 'requests': return <MessageCircle className="w-5 h-5 text-white" />;
      case 'whatsapp-notifications': return <MessageCircle className="w-5 h-5 text-white" />;
      case 'expiring-subscriptions': return <Clock className="w-5 h-5 text-white" />;
      case 'expired-subscriptions': return <Bell className="w-5 h-5 text-white" />;
      case 'updates': return <TrendingUp className="w-5 h-5 text-white" />;
      case 'pending-addons': return <Package className="w-5 h-5 text-white" />;
      case 'new-addons': return <Package className="w-5 h-5 text-white" />;
      default: return <Bell className="w-5 h-5 text-white" />;
    }
  };

  const getAlertStyles = (type: string) => {
    switch (type) {
      case 'danger': return 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-800';
      case 'warning': return 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800';
      case 'info': return 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800';
      case 'success': return 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800';
      default: return 'bg-muted border-border';
    }
  };

  return (
    <div className="space-y-5 md:space-y-8">
      {/* رأس الصفحة الاحترافي */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-primary via-primary/90 to-primary/80 p-4 md:p-6 shadow-lg">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjAiIGhlaWdodD0iNjAiIHZpZXdCb3g9IjAgMCA2MCA2MCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPjxnIGZpbGw9IiNmZmYiIGZpbGwtb3BhY2l0eT0iMC4xIj48cGF0aCBkPSJNMzYgMzRoLTJ2LTRoMnY0em0wLTZoLTJ2LTRoMnY0em0tNiA2aC0ydi00aDJ2NHptMC02aC0ydi00aDJ2NHoiLz48L2c+PC9nPjwvc3ZnPg==')] opacity-30"></div>
        <div className="relative flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-inner">
              <LayoutDashboard className="w-7 h-7 md:w-8 md:h-8 text-white" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-white">لوحة التحكم</h1>
              <p className="text-sm md:text-base text-white/80">مرحباً بك في مركز إدارة روقان</p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {summary.criticalAlerts > 0 && (
              <div className="flex items-center gap-2 bg-red-500 text-white px-4 py-2 rounded-xl shadow-lg animate-pulse">
                <Bell className="w-4 h-4" />
                <span className="text-sm font-bold">{summary.criticalAlerts} عاجل</span>
              </div>
            )}
            {summary.warningAlerts > 0 && (
              <div className="flex items-center gap-2 bg-amber-500 text-white px-4 py-2 rounded-xl shadow-lg">
                <Clock className="w-4 h-4" />
                <span className="text-sm font-bold">{summary.warningAlerts} تحذير</span>
              </div>
            )}
            <div className="flex items-center gap-2 bg-white/20 backdrop-blur-sm text-white px-4 py-2 rounded-xl">
              <Calendar className="w-4 h-4" />
              <span className="text-sm">{formatFullDate(new Date().toISOString())}</span>
            </div>
            <button
              onClick={soundEnabled ? disableSound : enableSound}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${soundEnabled
                ? 'bg-emerald-500 text-white shadow-lg'
                : 'bg-white/20 backdrop-blur-sm text-white hover:bg-white/30'
                }`}
              title={soundEnabled ? 'إيقاف صوت التنبيهات' : 'تفعيل صوت التنبيهات'}
              data-testid="button-toggle-sound"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="text-sm hidden md:inline">{soundEnabled ? 'الصوت مفعل' : 'تفعيل الصوت'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* بطاقات الإحصائيات الرئيسية */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
        <Card className="relative overflow-hidden p-4 md:p-6 bg-gradient-to-br from-blue-500 to-blue-600 border-0 shadow-xl shadow-blue-500/20" data-testid="stat-properties">
          <div className="absolute top-0 left-0 w-20 h-20 bg-white/10 rounded-full -translate-x-10 -translate-y-10"></div>
          <div className="absolute bottom-0 right-0 w-32 h-32 bg-white/5 rounded-full translate-x-16 translate-y-16"></div>
          <div className="relative">
            <div className="flex items-center justify-between mb-3">
              <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Home className="w-6 h-6 text-white" />
              </div>
              <span className="text-white/80 text-sm font-medium">العقارات</span>
            </div>
            <p className="text-3xl md:text-4xl font-bold text-white mb-2">{stats.totalProperties || 0}</p>
            <div className="flex items-center gap-3 text-sm">
              <span className="bg-emerald-400/30 text-white px-2 py-0.5 rounded-full text-xs font-medium">{stats.trustedProperties || 0} مميز</span>
              <span className="text-white/70 text-xs">{stats.normalProperties || 0} عادي</span>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden p-4 md:p-6 bg-gradient-to-br from-emerald-500 to-emerald-600 border-0 shadow-xl shadow-emerald-500/20" data-testid="stat-subscriptions">
          <div className="absolute top-0 left-0 w-20 h-20 bg-white/10 rounded-full -translate-x-10 -translate-y-10"></div>
          <div className="absolute bottom-0 right-0 w-32 h-32 bg-white/5 rounded-full translate-x-16 translate-y-16"></div>
          <div className="relative">
            <div className="flex items-center justify-between mb-3">
              <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <CreditCard className="w-6 h-6 text-white" />
              </div>
              <span className="text-white/80 text-sm font-medium">الاشتراكات</span>
            </div>
            <p className="text-3xl md:text-4xl font-bold text-white mb-2">{stats.activeSubscriptions || 0}</p>
            <div className="flex items-center gap-3 text-sm">
              <span className="bg-white/20 text-white px-2 py-0.5 rounded-full text-xs font-medium">نشط</span>
              <span className="bg-red-400/40 text-white px-2 py-0.5 rounded-full text-xs">{stats.expiredSubscriptions || 0} منتهي</span>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden p-4 md:p-6 bg-gradient-to-br from-amber-500 to-orange-500 border-0 shadow-xl shadow-amber-500/20" data-testid="stat-requests">
          <div className="absolute top-0 left-0 w-20 h-20 bg-white/10 rounded-full -translate-x-10 -translate-y-10"></div>
          <div className="absolute bottom-0 right-0 w-32 h-32 bg-white/5 rounded-full translate-x-16 translate-y-16"></div>
          <div className="relative">
            <div className="flex items-center justify-between mb-3">
              <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <MessageCircle className="w-6 h-6 text-white" />
              </div>
              <span className="text-white/80 text-sm font-medium">الطلبات</span>
            </div>
            <p className="text-3xl md:text-4xl font-bold text-white mb-2">{stats.todayRequests || 0}</p>
            <div className="flex items-center gap-3 text-sm">
              <span className="bg-white/20 text-white px-2 py-0.5 rounded-full text-xs font-medium">اليوم</span>
              <span className="text-white/70 text-xs">{stats.weekRequests || 0} هذا الأسبوع</span>
            </div>
          </div>
        </Card>

        <Card className="relative overflow-hidden p-4 md:p-6 bg-gradient-to-br from-purple-500 to-violet-600 border-0 shadow-xl shadow-purple-500/20" data-testid="stat-payments">
          <div className="absolute top-0 left-0 w-20 h-20 bg-white/10 rounded-full -translate-x-10 -translate-y-10"></div>
          <div className="absolute bottom-0 right-0 w-32 h-32 bg-white/5 rounded-full translate-x-16 translate-y-16"></div>
          <div className="relative">
            <div className="flex items-center justify-between mb-3">
              <div className="w-12 h-12 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <DollarSign className="w-6 h-6 text-white" />
              </div>
              <span className="text-white/80 text-sm font-medium">مدفوعات اليوم</span>
            </div>
            <p className="text-3xl md:text-4xl font-bold text-white mb-2">{stats.todayCompletedPayments || 0}</p>
            <div className="flex items-center gap-3 text-sm">
              <span className="bg-emerald-400/30 text-white px-2 py-0.5 rounded-full text-xs font-medium">{stats.todayRevenue || 0} ر.س</span>
              <span className="text-white/70 text-[10px]">تتصفر نهاية اليوم</span>
            </div>
          </div>
        </Card>
      </div>

      {/* بطاقات إحصائيات إضافية ملونة */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4">
        <Card className="p-3 md:p-4 bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-950/50 dark:to-emerald-900/50 border-emerald-200 dark:border-emerald-800 hover:shadow-lg hover:shadow-emerald-500/10 transition-all duration-300" data-testid="stat-today-properties">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <Home className="w-4 h-4 text-emerald-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-emerald-600">{stats.todayProperties || 0}</p>
          <p className="text-xs text-emerald-700/70 dark:text-emerald-400/70 font-medium">عقارات جديدة</p>
        </Card>

        <Card className="p-3 md:p-4 bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950/50 dark:to-blue-900/50 border-blue-200 dark:border-blue-800 hover:shadow-lg hover:shadow-blue-500/10 transition-all duration-300" data-testid="stat-property-updates">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-blue-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-blue-600">{stats.propertyUpdates || 0}</p>
          <p className="text-xs text-blue-700/70 dark:text-blue-400/70 font-medium">تحديثات العقارات</p>
        </Card>

        <Card className="p-3 md:p-4 bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-950/50 dark:to-purple-900/50 border-purple-200 dark:border-purple-800 hover:shadow-lg hover:shadow-purple-500/10 transition-all duration-300" data-testid="stat-today-subscriptions">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <Calendar className="w-4 h-4 text-purple-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-purple-600">{stats.todayCompletedSubscriptions || 0}</p>
          <p className="text-xs text-purple-700/70 dark:text-purple-400/70 font-medium">اشتراكات اليوم ✓</p>
        </Card>

        <Card className="p-3 md:p-4 bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-950/50 dark:to-teal-900/50 border-teal-200 dark:border-teal-800 hover:shadow-lg hover:shadow-teal-500/10 transition-all duration-300" data-testid="stat-week-revenue">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-teal-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-teal-600">{(stats.weekRevenue || 0)}</p>
          <p className="text-xs text-teal-700/70 dark:text-teal-400/70 font-medium">إيرادات الأسبوع</p>
        </Card>

        <Card className="p-3 md:p-4 bg-gradient-to-br from-amber-50 to-amber-100 dark:from-amber-950/50 dark:to-amber-900/50 border-amber-200 dark:border-amber-800 hover:shadow-lg hover:shadow-amber-500/10 transition-all duration-300" data-testid="stat-suggestions">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <Zap className="w-4 h-4 text-amber-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-amber-600">{stats.pendingSuggestions || 0}</p>
          <p className="text-xs text-amber-700/70 dark:text-amber-400/70 font-medium">اقتراحات جديدة</p>
        </Card>

        <Card className="p-3 md:p-4 bg-gradient-to-br from-red-50 to-red-100 dark:from-red-950/50 dark:to-red-900/50 border-red-200 dark:border-red-800 hover:shadow-lg hover:shadow-red-500/10 transition-all duration-300" data-testid="stat-pending">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center">
              <Bell className="w-4 h-4 text-red-600" />
            </div>
          </div>
          <p className="text-2xl md:text-3xl font-bold text-red-600">{stats.pendingPayments || 0}</p>
          <p className="text-xs text-red-700/70 dark:text-red-400/70 font-medium">مدفوعات معلقة</p>
        </Card>
      </div>

      {/* قسم التنبيهات والأحداث */}
      <div className="space-y-3">
        {/* رأس التنبيهات */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
              <Bell className="w-4 h-4 text-primary" />
            </div>
            <h2 className="text-sm md:text-base font-bold text-foreground">التنبيهات والأحداث</h2>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="text-xs">{alerts.length}</Badge>
            <span className="hidden sm:inline">{summary.lastUpdated || '-'}</span>
          </div>
        </div>

        {/* قائمة التنبيهات */}
        <div className="grid grid-cols-1 gap-2">
          {alerts.map((alert: any, idx: number) => {
            const isExpanded = expandedAlerts[idx];
            const getColorByCategory = (category: string) => {
              switch (category) {
                case 'suggestions': return { bg: 'bg-orange-50 dark:bg-orange-950/20', border: 'border-orange-200 dark:border-orange-800', icon: 'bg-orange-500', text: 'text-orange-700 dark:text-orange-400' };
                case 'new-subscriptions':
                case 'expiring-subscriptions':
                case 'expired-subscriptions': return { bg: 'bg-purple-50 dark:bg-purple-950/20', border: 'border-purple-200 dark:border-purple-800', icon: 'bg-purple-500', text: 'text-purple-700 dark:text-purple-400' };
                case 'new-payments':
                case 'pending-payments': return { bg: 'bg-red-50 dark:bg-red-950/20', border: 'border-red-200 dark:border-red-800', icon: 'bg-red-500', text: 'text-red-700 dark:text-red-400' };
                case 'new-properties':
                case 'property-updates': return { bg: 'bg-emerald-50 dark:bg-emerald-950/20', border: 'border-emerald-200 dark:border-emerald-800', icon: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' };
                case 'requests': 
                case 'whatsapp-notifications': return { bg: 'bg-green-50 dark:bg-green-950/20', border: 'border-green-200 dark:border-green-800', icon: 'bg-green-500', text: 'text-green-700 dark:text-green-400' };
                default: return { bg: 'bg-slate-50 dark:bg-slate-950/20', border: 'border-slate-200 dark:border-slate-800', icon: 'bg-slate-500', text: 'text-slate-700 dark:text-slate-400' };
              }
            };
            const colors = getColorByCategory(alert.category);

            return (
              <Card
                key={idx}
                className={`${colors.bg} ${colors.border} border cursor-pointer`}
                onClick={() => toggleExpand(idx)}
                data-testid={`alert-${alert.category}`}
              >
                <div className="p-3">
                  {/* رأس التنبيه */}
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-lg ${colors.icon} flex items-center justify-center flex-shrink-0`}>
                      {getAlertIcon(alert.category)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className={`text-xs md:text-sm font-bold ${colors.text} truncate`}>{alert.title}</h3>
                        <Badge className={`${colors.icon} text-white text-[10px]`}>{alert.count}</Badge>
                      </div>
                      <p className="text-[10px] md:text-xs text-muted-foreground">{alert.message}</p>
                    </div>
                    {alert.items && alert.items.length > 0 && (
                      <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    )}
                  </div>

                  {/* تفاصيل التنبيه */}
                  {alert.items && alert.items.length > 0 && isExpanded && (
                    <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
                      {alert.items.map((item: any, i: number) => (
                        <div key={i} className="flex flex-col gap-1 text-[10px] md:text-xs bg-background/50 rounded-md p-2 border border-border/30">
                          {/* السطر الأول */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {item.propertyNumber && (
                              <span className="font-mono font-bold text-primary">#{item.propertyNumber}</span>
                            )}
                            {item.name && (
                              <span className="font-medium text-foreground">{item.name}</span>
                            )}
                            {item.city && (
                              <Badge variant="outline" className="text-[9px] py-0">{item.city}</Badge>
                            )}
                          </div>

                          {/* السطر الثاني */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.type && (
                              <Badge variant="secondary" className={`text-[9px] py-0 ${item.type === 'مميز' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' : ''}`}>
                                {item.type === 'normal' ? 'عادي' : item.type}
                              </Badge>
                            )}
                            {item.packageId && (
                              <Badge variant="outline" className="text-[9px] py-0 text-blue-600">{item.packageId}</Badge>
                            )}
                            {item.daysLeft !== undefined && (
                              <Badge className="text-[9px] py-0 bg-amber-500">متبقي {item.daysLeft} يوم</Badge>
                            )}
                            {item.startDate && (
                              <span className="text-emerald-600 text-[9px]">بدأ: {formatDateGMT3(item.startDate, false)}</span>
                            )}
                            {item.createdAt && (
                              <span className="text-emerald-600 text-[9px]">أنشئ: {formatDateGMT3(item.createdAt, true)}</span>
                            )}
                            {item.endDate && !item.daysLeft && (
                              <span className="text-red-600 text-[9px]">انتهى: {formatDateGMT3(item.endDate, false)}</span>
                            )}
                            {item.updatedAt && (
                              <span className="text-blue-600 text-[9px]">تحديث: {formatDateGMT3(item.updatedAt, true)}</span>
                            )}
                            {item.lastChanges && (
                              <Badge variant="outline" className="text-[9px] py-0 text-purple-600 border-purple-300">
                                {item.lastChanges}
                              </Badge>
                            )}
                            {item.amount && (
                              <Badge className="text-[9px] py-0 bg-emerald-500">{item.amount} ر.س</Badge>
                            )}
                            {item.method && (
                              <span className="text-muted-foreground text-[9px]">{item.method === 'bank_transfer' ? 'تحويل' : item.method === 'card' ? 'بطاقة' : item.method}</span>
                            )}
                            {item.status && (
                              <Badge variant="secondary" className={`text-[9px] py-0 ${item.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : item.status === 'pending' ? 'bg-amber-100 text-amber-700' : ''}`}>
                                {item.status === 'completed' ? 'مكتمل' : item.status === 'pending' ? 'معلق' : item.status}
                              </Badge>
                            )}
                            {item.requestCode && (
                              <span className="text-blue-600 font-mono text-[9px]">{item.requestCode}</span>
                            )}
                            {item.timestamp && (
                              <span className="text-muted-foreground text-[9px]">{formatDateGMT3(item.timestamp, true)}</span>
                            )}
                            {item.suggestion && (
                              <span className="text-muted-foreground text-[9px] truncate max-w-[120px]">{item.suggestion}</span>
                            )}
                            {item.mobile && !item.propertyNumber && (
                              <span className="text-muted-foreground font-mono text-[9px]">{item.mobile}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}

          {alerts.length === 0 && (
            <Card className="p-6 text-center border-dashed">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mx-auto mb-3">
                <TrendingUp className="w-6 h-6 text-emerald-600" />
              </div>
              <h3 className="text-sm font-bold text-foreground mb-1">كل شيء تمام!</h3>
              <p className="text-xs text-muted-foreground">لا توجد تنبيهات مهمة</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function AnalyticsContent() {
  const { data: analyticsData, isLoading } = useQuery<any>({
    queryKey: ["/api/admin/analytics"],
    retry: false,
    refetchOnWindowFocus: false,
  });

  const { data: visitorsData } = useQuery<any>({
    queryKey: ["/api/admin/visitors"],
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPIs - Row 1 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-6 bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950 dark:to-blue-900 border-blue-200 dark:border-blue-800">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground mb-2 font-medium">إجمالي الزوار</p>
              <p className="text-3xl font-bold text-blue-600 dark:text-blue-400">
                {analyticsData?.visitors || 0}
              </p>
            </div>
            <TrendingUp className="w-8 h-8 text-blue-400 opacity-70" />
          </div>
        </Card>
        <Card className="p-6 bg-gradient-to-br from-emerald-50 to-emerald-100 dark:from-emerald-950 dark:to-emerald-900 border-emerald-200 dark:border-emerald-800">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground mb-2 font-medium">عدد العقارات</p>
              <p className="text-3xl font-bold text-emerald-600 dark:text-emerald-400">
                {analyticsData?.totalProperties || 0}
              </p>
            </div>
            <Home className="w-8 h-8 text-emerald-400 opacity-70" />
          </div>
        </Card>
        <Card className="p-6 bg-gradient-to-br from-purple-50 to-purple-100 dark:from-purple-950 dark:to-purple-900 border-purple-200 dark:border-purple-800">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground mb-2 font-medium">زوار فريدون</p>
              <p className="text-3xl font-bold text-purple-600 dark:text-purple-400">
                {analyticsData?.uniqueVisitors || 0}
              </p>
            </div>
            <Eye className="w-8 h-8 text-purple-400 opacity-70" />
          </div>
        </Card>
        <Card className="p-6 bg-gradient-to-br from-amber-50 to-amber-100 dark:from-amber-950 dark:to-amber-900 border-amber-200 dark:border-amber-800">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-muted-foreground mb-2 font-medium">متوسط الطلبات</p>
              <p className="text-3xl font-bold text-amber-600 dark:text-amber-400">
                {analyticsData?.totalProperties
                  ? Math.round(analyticsData.totalRequests / analyticsData.totalProperties)
                  : 0}
              </p>
            </div>
            <Zap className="w-8 h-8 text-amber-400 opacity-70" />
          </div>
        </Card>
      </div>

      {/* Devices & Cities */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Devices */}
        <Card className="p-6 border-2 border-primary/20">
          <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
            <Smartphone className="w-5 h-5" />
            توزيع الأجهزة
          </h2>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-gradient-to-r from-blue-50 to-transparent dark:from-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-800">
              <div className="flex items-center gap-2">
                <Monitor className="w-5 h-5 text-blue-600" />
                <span className="font-semibold">سطح المكتب</span>
              </div>
              <Badge className="bg-blue-600">{analyticsData?.devices?.desktop || 0}</Badge>
            </div>
            <div className="flex items-center justify-between p-3 bg-gradient-to-r from-green-50 to-transparent dark:from-green-950/30 rounded-lg border border-green-200 dark:border-green-800">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-green-600" />
                <span className="font-semibold">الأجهزة المحمولة</span>
              </div>
              <Badge className="bg-green-600">{analyticsData?.devices?.mobile || 0}</Badge>
            </div>
            <div className="flex items-center justify-between p-3 bg-gradient-to-r from-purple-50 to-transparent dark:from-purple-950/30 rounded-lg border border-purple-200 dark:border-purple-800">
              <div className="flex items-center gap-2">
                <Tablet className="w-5 h-5 text-purple-600" />
                <span className="font-semibold">الأجهزة اللوحية</span>
              </div>
              <Badge className="bg-purple-600">{analyticsData?.devices?.tablet || 0}</Badge>
            </div>
          </div>
        </Card>

        {/* Cities */}
        <Card className="p-6 border-2 border-primary/20">
          <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
            <MapPin className="w-5 h-5" />
            توزيع المدن
          </h2>
          <div className="space-y-2">
            {analyticsData?.cities?.slice(0, 6)?.map((city: any, idx: number) => (
              <div key={idx} className="flex items-center justify-between p-2 bg-gradient-to-r from-primary/5 to-transparent hover:from-primary/10 rounded-lg border border-primary/10 transition-colors">
                <span className="font-semibold text-sm">{city.name}</span>
                <Badge variant="outline">{city.count}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Visitor Details */}
      <Card className="p-6 border-2 border-primary/20">
        <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
          <Eye className="w-5 h-5" />
          آخر الزوار
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-primary/20 bg-primary/5">
                <th className="text-right p-3 font-semibold text-primary">اسم العقار</th>
                <th className="text-right p-3 font-semibold text-primary">الجهاز</th>
                <th className="text-right p-3 font-semibold text-primary">الوقت</th>
              </tr>
            </thead>
            <tbody>
              {visitorsData?.visitors?.slice(0, 20)?.map((visitor: any, idx: number) => (
                <tr key={idx} className="border-b border-border/50 hover:bg-primary/5 transition-colors">
                  <td className="p-3 font-semibold text-foreground">{visitor.propertyName}</td>
                  <td className="p-3">
                    <Badge variant="outline" className="flex w-fit gap-1 text-xs">
                      {visitor.deviceType === 'mobile' && <Smartphone className="w-3 h-3" />}
                      {visitor.deviceType === 'desktop' && <Monitor className="w-3 h-3" />}
                      {visitor.deviceType === 'tablet' && <Tablet className="w-3 h-3" />}
                      <span>{
                        visitor.deviceType === 'mobile' ? 'جوال' :
                          visitor.deviceType === 'tablet' ? 'تابلت' :
                            'سطح المكتب'
                      }</span>
                    </Badge>
                  </td>
                  <td className="p-3 text-muted-foreground text-xs">{visitor.dayOfWeek} {visitor.hourOfDay}:00</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Top Properties */}
      <Card className="p-6 border-2 border-primary/20">
        <h2 className="text-lg font-bold text-primary mb-4 flex items-center gap-2">
          <Home className="w-5 h-5" />
          أفضل العقارات طلباً
        </h2>
        <div className="space-y-2">
          {analyticsData?.byProperty?.slice(0, 10)?.map((prop: any, idx: number) => (
            <div
              key={idx}
              className="flex items-center justify-between p-3 bg-gradient-to-r from-primary/5 to-transparent hover:from-primary/10 rounded-lg border border-primary/10 transition-colors"
            >
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold text-primary">
                    {idx + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-foreground text-sm">{prop.propertyName}</p>
                  </div>
                </div>
              </div>
              <Badge className="bg-primary text-white">{prop.requestCount}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
