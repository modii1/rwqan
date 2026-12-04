"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { KeyRound, Loader2, ShieldAlert, ShieldCheck, Smartphone } from "lucide-react";
import { normalizePhoneDigits } from "@shared/phone";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ownerAccountApiError,
  parseOwnerAccountChallenge,
  validateOwnerAccountCode,
  validateOwnerAccountPhone,
  type OwnerAccountChallenge,
} from "@/lib/owner-account-client";

interface OwnerAccountLoginProps {
  onAuthenticated: () => void;
  onBusyChange?: (busy: boolean) => void;
  /** Switch to the existing property-number login (legacy) method. */
  onUsePropertyLogin?: () => void;
}

export function OwnerAccountLogin({
  onAuthenticated,
  onBusyChange,
  onUsePropertyLogin,
}: OwnerAccountLoginProps) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<OwnerAccountChallenge | null>(null);
  const [error, setError] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [requiresVerification, setRequiresVerification] = useState(false);

  useEffect(() => {
    onBusyChange?.(isBusy);
  }, [isBusy, onBusyChange]);

  const requestCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy) return;

    const validation = validateOwnerAccountPhone(phone);
    if (!validation.phone) {
      setError(validation.error || "رقم الجوال غير صحيح");
      return;
    }

    setError("");
    setRequiresVerification(false);
    setIsBusy(true);
    try {
      const response = await fetch("/api/owner/account/login/challenge", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: validation.phone }),
      });
      const payload = await response.json().catch(() => null) as
        | {
            code?: unknown;
            error?: unknown;
            message?: unknown;
            data?: { code?: unknown; error?: unknown; message?: unknown } | null;
          }
        | null;
      if (!response.ok) {
        // The server refuses to issue an OTP for an unverified / non-activated
        // owner account. The error code can be at the top level (`code`) or, if
        // an API layer wraps it, inside `data`. Also treat a 403 whose message
        // explicitly requires verification as the same case. In all cases we
        // show the verification guidance instead of an OTP step; no code was
        // sent and WhatsApp was not called.
        const nested = payload?.data ?? null;
        const errorCode = payload?.code ?? nested?.code ?? null;
        const errorText = [
          payload?.error,
          nested?.error,
          payload?.message,
          nested?.message,
        ].find((value): value is string => typeof value === "string" && value.trim().length > 0) ?? "";
        const requiresVerification =
          errorCode === "ACCOUNT_NOT_VERIFIED" ||
          (response.status === 403 && errorText.includes("التوثيق"));
        if (requiresVerification) {
          setRequiresVerification(true);
          setError("");
          return;
        }
        throw new Error(ownerAccountApiError(payload, "تعذر إرسال رمز التحقق"));
      }

      const nextChallenge = parseOwnerAccountChallenge(payload);
      if (!nextChallenge) throw new Error("تعذر تأكيد إرسال رمز التحقق");

      setPhone(validation.phone);
      setCode("");
      setChallenge(nextChallenge);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "تعذر إرسال رمز التحقق");
    } finally {
      setIsBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isBusy || !challenge) return;

    const validation = validateOwnerAccountCode(code);
    if (!validation.code) {
      setError(validation.error || "رمز التحقق غير صحيح");
      return;
    }

    setError("");
    setIsBusy(true);
    try {
      const response = await fetch("/api/owner/account/login/verify", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          phone,
          code: validation.code,
        }),
      });
      const payload = await response.json().catch(() => null) as { ok?: unknown } | null;
      if (!response.ok || payload?.ok !== true) {
        throw new Error(ownerAccountApiError(payload, "رمز التحقق غير صحيح أو منتهي"));
      }

      onAuthenticated();
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "رمز التحقق غير صحيح أو منتهي");
    } finally {
      setIsBusy(false);
    }
  };

  const returnToPhone = () => {
    if (isBusy) return;
    setChallenge(null);
    setCode("");
    setError("");
    setRequiresVerification(false);
  };

  const expiryMinutes = challenge
    ? Math.max(1, Math.ceil(challenge.expiresInSeconds / 60))
    : null;

  return (
    <div data-testid="owner-account-login" className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-[#d8c9a8] bg-[#fbf7ee] p-4">
        <span className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-[#29372f] text-[#d8bf76]">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="font-bold text-[#293129]">حساب واحد لكل عقاراتك</p>
          <p className="mt-1 text-sm leading-6 text-[#6f685b]">
            ادخل برقم الجوال الموثق وانتقل بين عقاراتك من لوحة واحدة.
          </p>
        </div>
      </div>

      {requiresVerification ? (
        <div
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-right"
          dir="rtl"
          role="alert"
          data-testid="owner-account-requires-verification"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-amber-100 text-amber-700">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <p className="font-bold leading-6 text-[#7a4b00]">يتطلب حسابك التوثيق</p>
              <p className="text-sm leading-6 text-[#7a5a20]">
                يرجى إكمال توثيق حساب المالك وتفعيل الحساب حتى تتمكن من تسجيل الدخول
                باستخدام رقم الجوال واستقبال رمز التحقق عبر واتساب.
              </p>
              <p className="text-sm leading-6 text-[#7a5a20]">
                يمكنك الدخول باستخدام رقم العقار وفق آلية الدخول الحالية.
              </p>
              {onUsePropertyLogin ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onUsePropertyLogin}
                  className="mt-1 h-9 border-amber-300 bg-white text-sm font-semibold text-[#7a4b00] hover:bg-amber-100"
                  data-testid="button-owner-login-use-property"
                >
                  الدخول برقم العقار
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {!challenge ? (
        <form onSubmit={requestCode} className="space-y-4" noValidate aria-busy={isBusy}>
          <div className="space-y-2">
            <Label htmlFor="owner-account-phone" className="font-semibold text-[#242822]">
              رقم الجوال
            </Label>
            <div className="relative">
              <Smartphone className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b7140]" aria-hidden="true" />
              <Input
                id="owner-account-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value.slice(0, 20));
                  if (error) setError("");
                  if (requiresVerification) setRequiresVerification(false);
                }}
                placeholder="05XXXXXXXX"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "owner-account-login-error" : "owner-account-phone-help"}
                disabled={isBusy}
                data-testid="input-owner-account-phone"
                className="h-12 rounded-xl border-[#d9cfb8] bg-white pl-3 pr-10 text-base focus-visible:ring-[#9a7623]"
              />
            </div>
            {!error ? (
              <p id="owner-account-phone-help" className="text-xs leading-5 text-[#7a705f]">
                يمكنك إدخاله بصيغة 05XXXXXXXX أو 9665XXXXXXXX.
              </p>
            ) : null}
          </div>

          {error ? (
            <p id="owner-account-login-error" className="text-sm font-medium text-red-600" role="alert">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            className="h-12 w-full rounded-xl bg-[#29372f] text-base font-bold text-white hover:bg-[#1f2b25]"
            disabled={isBusy}
            data-testid="button-owner-account-challenge"
          >
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
            إرسال رمز التحقق
          </Button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="space-y-4" noValidate aria-busy={isBusy}>
          <div className="rounded-xl border border-[#e9dfca] bg-white p-4 text-sm leading-6 text-[#625c4f]">
            أرسلنا رمز التحقق إلى الرقم <span dir="ltr" className="font-bold text-[#293129]">{challenge.maskedPhone}</span>.
            {expiryMinutes ? <span> ينتهي خلال {expiryMinutes} دقائق.</span> : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="owner-account-code" className="font-semibold text-[#242822]">
              رمز التحقق
            </Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b7140]" aria-hidden="true" />
              <Input
                id="owner-account-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                dir="ltr"
                value={code}
                onChange={(event) => {
                  setCode(normalizePhoneDigits(event.target.value).slice(0, 6));
                  if (error) setError("");
                }}
                maxLength={6}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "owner-account-login-error" : undefined}
                disabled={isBusy}
                data-testid="input-owner-account-code"
                className="h-12 rounded-xl border-[#d9cfb8] bg-white pl-3 pr-10 text-center text-xl tracking-[0.45em] focus-visible:ring-[#9a7623]"
              />
            </div>
          </div>

          {error ? (
            <p id="owner-account-login-error" className="text-sm font-medium text-red-600" role="alert">
              {error}
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" onClick={returnToPhone} disabled={isBusy}>
              تغيير رقم الجوال
            </Button>
            <Button
              type="submit"
              className="bg-[#29372f] font-bold text-white hover:bg-[#1f2b25]"
              disabled={isBusy}
              data-testid="button-owner-account-verify"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              دخول آمن
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
