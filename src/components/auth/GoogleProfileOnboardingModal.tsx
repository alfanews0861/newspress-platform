import React, { useEffect, useState } from 'react';
import { User, Phone, AlertCircle, CheckCircle2, ArrowRight, X, LogOut } from 'lucide-react';
import { UserPortalService } from '../../services/userPortalService';
import { MarketingConsentService } from '../../services/marketingConsentService';
import { formatPhoneDisplay, normalizeIndianPhoneClient } from '../../services/editionDeliveryService';
import { useAuth } from '../../hooks/useAuth';
import type { UserPortalProfile } from '../../types/userPortal';

interface GoogleProfileOnboardingModalProps {
  isOpen: boolean;
  email: string;
  initialName?: string;
  initialPhone?: string;
  mode?: 'onboarding' | 'edit';
  onSuccess: (profile: UserPortalProfile) => void;
  onClose: () => void;
  onSignOut?: () => void;
}

export function validateContactPhone(raw: string): { valid: boolean; formatted: string; error?: string } {
  const digits = normalizeIndianPhoneClient(raw);
  if (!digits) {
    return { valid: false, formatted: '', error: 'Please enter your mobile number so we can reach you.' };
  }
  if (digits.length < 10 || digits.length > 15) {
    return { valid: false, formatted: '', error: 'Please enter a valid 10-digit mobile number.' };
  }
  return { valid: true, formatted: formatPhoneDisplay(digits) };
}

export const GoogleProfileOnboardingModal: React.FC<GoogleProfileOnboardingModalProps> = ({
  isOpen,
  email,
  initialName = '',
  initialPhone = '',
  mode = 'onboarding',
  onSuccess,
  onClose,
  onSignOut,
}) => {
  const { updateContactProfile } = useAuth();
  const [displayName, setDisplayName] = useState(initialName);
  const [phoneNumber, setPhoneNumber] = useState(initialPhone);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isEditMode = mode === 'edit';

  useEffect(() => {
    if (isOpen) {
      setDisplayName(initialName);
      setPhoneNumber(initialPhone);
      setErrorMsg(null);
    }
  }, [isOpen, initialName, initialPhone]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanedName = displayName.trim();
    if (!cleanedName) {
      setErrorMsg('Please enter your name.');
      return;
    }

    const phoneCheck = validateContactPhone(phoneNumber);
    if (!phoneCheck.valid) {
      setErrorMsg(phoneCheck.error || 'Please enter a valid mobile number.');
      return;
    }

    setIsSaving(true);
    try {
      const now = new Date().toISOString();
      const updated = UserPortalService.completeOnboarding({
        displayName: cleanedName,
        email: email || UserPortalService.getProfile().email,
        phoneNumber: phoneCheck.formatted,
        isPhoneVerified: false,
        hasAcceptedLegalAgreements: true,
        agreementsAcceptedAt: now,
        agreementsVersion: 'YouPress-v3.0-2026',
      });

      await updateContactProfile(cleanedName, phoneCheck.formatted).catch((err) => {
        console.warn('Could not sync contact phone to cloud profile:', err);
      });

      if (!isEditMode && marketingOptIn && email) {
        await MarketingConsentService.saveMarketingPreference({
          email,
          consentGranted: true,
          consentSource: 'google_onboarding',
        }).catch(() => {});
      }

      onSuccess(updated);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save your details. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-contact-modal-title"
    >
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="h-1 w-full google-spectrum-bar" />

        <div className="p-6 sm:p-7 space-y-5 relative">
          {isEditMode && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute top-5 right-5 p-1.5 rounded-full text-[#5f6368] dark:text-[#bdc1c6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}

          <div className="space-y-1.5 pr-6">
            <h2
              id="quick-contact-modal-title"
              className="text-xl font-bold text-[#202124] dark:text-[#f8f9fa]"
            >
              {isEditMode ? 'Edit Contact Details' : 'One Quick Step'}
            </h2>
            <p className="text-sm text-[#5f6368] dark:text-[#bdc1c6] leading-relaxed">
              {isEditMode
                ? 'Update your name and contact mobile number.'
                : 'Add your mobile number so we can contact you for support. You can skip everything else for now.'}
            </p>
          </div>

          {email && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#202124] dark:text-[#e8eaed] font-medium truncate">{email}</span>
              <span className="inline-flex items-center gap-1 text-[#137333] dark:text-[#81c995] font-semibold shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="onboarding-full-name"
                className="block text-xs font-semibold text-[#202124] dark:text-[#e8eaed]"
              >
                Full Name <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#5f6368] dark:text-[#9aa0a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="onboarding-full-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  required
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#dadce0] dark:border-[#5f6368] bg-white dark:bg-[#1a1c1e] text-sm text-[#202124] dark:text-white placeholder-[#80868b] focus:border-[#1a73e8] focus:ring-2 focus:ring-[#1a73e8]/20 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="onboarding-mobile-number"
                className="block text-xs font-semibold text-[#202124] dark:text-[#e8eaed]"
              >
                Mobile Number <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#5f6368] dark:text-[#9aa0a6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="onboarding-mobile-number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+91 98765 43210"
                  required
                  autoFocus={!isEditMode}
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#dadce0] dark:border-[#5f6368] bg-white dark:bg-[#1a1c1e] text-sm text-[#202124] dark:text-white placeholder-[#80868b] font-mono focus:border-[#1a73e8] focus:ring-2 focus:ring-[#1a73e8]/20 outline-none"
                />
              </div>
              <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                Used for account support and default WhatsApp &amp; Telegram edition updates (manage anytime in Settings).
              </p>
            </div>

            {!isEditMode && (
              <label className="flex items-start gap-2.5 text-xs text-[#5f6368] dark:text-[#bdc1c6] cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
                />
                <span className="leading-snug">
                  Optional: Send me product updates and offers by email.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="w-full min-h-[46px] px-5 bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              <span>
                {isSaving
                  ? 'Saving...'
                  : isEditMode
                  ? 'Save Changes'
                  : 'Continue to Workspace'}
              </span>
              {!isSaving && <ArrowRight className="w-4 h-4" />}
            </button>

            {!isEditMode && (
              <p className="text-[11px] text-center text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
                By continuing, you agree to our{' '}
                <a href="/terms" className="text-[#1a73e8] dark:text-[#8ab4f8] hover:underline">
                  Terms
                </a>{' '}
                and{' '}
                <a href="/privacy" className="text-[#1a73e8] dark:text-[#8ab4f8] hover:underline">
                  Privacy Policy
                </a>
                .
              </p>
            )}

            {!isEditMode && onSignOut && (
              <div className="pt-1 text-center border-t border-[#e0e3e7] dark:border-[#3c4043]">
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#202124] dark:hover:text-white py-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Use a different account</span>
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
