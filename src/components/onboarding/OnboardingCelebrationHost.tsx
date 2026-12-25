/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * In-App Onboarding Celebration Modal Host
 * Renders directly in the React DOM (never via window.open or browser alerts)
 * so popup blockers can never block it.
 *
 * Handles:
 * 1. First-time Trial Unlocked welcome modal with YouTube Studio & Open Newsroom setup CTAs.
 * 2. First-time YouTube Studio settings save congratulations modal.
 * 3. First-time Newspaper Brand settings save congratulations modal with exact IST schedule.
 * 4. First-time Edition Delivery settings save congratulations modal.
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Gift,
  Newspaper,
  Send,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { navigateTo } from '../../utils/navigation';
import { BrandLogo } from '../common/BrandLogo';
import { ConfettiBurst } from './ConfettiBurst';
import {
  ONBOARDING_CELEBRATION_EVENT,
  OnboardingCelebrationDetail,
  getNextPublicationSchedule,
  hasSeenTrialUnlocked,
  markTrialUnlockedSeen,
} from '../../services/onboardingCelebrationService';

export const OnboardingCelebrationHost: React.FC = () => {
  const { user, isLoading, isEntitlementLoading, isPlatformAdmin, entitlement } = useAuth();
  const [activeModal, setActiveModal] = useState<OnboardingCelebrationDetail | null>(null);
  const [currentPathname, setCurrentPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/dashboard'
  );

  // Track SPA route transitions so the welcome modal appears immediately after leaving /login
  useEffect(() => {
    const syncPath = (ev?: Event) => {
      const custom = ev as CustomEvent<string> | undefined;
      if (custom?.detail && typeof custom.detail === 'string') {
        const clean = custom.detail.split('?')[0].replace(/\/+$/, '') || '/';
        setCurrentPathname(clean);
      } else if (typeof window !== 'undefined') {
        setCurrentPathname(window.location.pathname.replace(/\/+$/, '') || '/');
      }
    };
    window.addEventListener('navigate', syncPath);
    window.addEventListener('popstate', syncPath);
    return () => {
      window.removeEventListener('navigate', syncPath);
      window.removeEventListener('popstate', syncPath);
    };
  }, []);

  // Listen for first-time settings save celebration events from any page
  useEffect(() => {
    const handleEvent = (ev: Event) => {
      const custom = ev as CustomEvent<OnboardingCelebrationDetail>;
      if (custom.detail) {
        setActiveModal(custom.detail);
      }
    };
    window.addEventListener(ONBOARDING_CELEBRATION_EVENT, handleEvent);
    return () => window.removeEventListener(ONBOARDING_CELEBRATION_EVENT, handleEvent);
  }, []);

  // Automatically welcome first-time trial users after login (in-app overlay, popup-blocker proof)
  useEffect(() => {
    if (isLoading || isEntitlementLoading || !user?.uid || isPlatformAdmin) {
      return;
    }
    if (!entitlement || entitlement.status !== 'TRIALING' || !entitlement.hasPaidAccess) {
      return;
    }
    if (hasSeenTrialUnlocked(user.uid)) {
      return;
    }
    // Wait until user leaves /login so the modal appears warmly inside the workspace
    if (currentPathname === '/login' || currentPathname === '/' || currentPathname === '/landing') {
      return;
    }

    const editionsLimit = entitlement.usage?.editionsLimit ?? 2;
    const videosLimit = entitlement.usage?.videosLimit ?? 2;

    let trialDays = 14;
    if (entitlement.currentPeriodStart && entitlement.currentPeriodEnd) {
      const diffMs =
        new Date(entitlement.currentPeriodEnd).getTime() -
        new Date(entitlement.currentPeriodStart).getTime();
      const computed = Math.round(diffMs / 86_400_000);
      if (Number.isFinite(computed) && computed > 0 && computed <= 90) {
        trialDays = computed;
      }
    }

    markTrialUnlockedSeen(user.uid);
    setActiveModal({
      kind: 'trial_unlocked',
      trialDays,
      editionsLimit,
      videosLimit,
    });
  }, [user?.uid, isLoading, isEntitlementLoading, isPlatformAdmin, entitlement, currentPathname]);

  // Close on Escape key
  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal]);

  const closeAndGo = useCallback((href?: string) => {
    setActiveModal(null);
    if (href) {
      navigateTo(href);
    }
  }, []);

  if (!activeModal) return null;

  const firstName = user?.displayName?.trim().split(/\s+/)[0] || 'Publisher';

  // 1. FIRST-TIME TRIAL UNLOCKED MODAL
  if (activeModal.kind === 'trial_unlocked') {
    const trialDays = activeModal.trialDays ?? 14;
    const editionsLimit = activeModal.editionsLimit ?? 2;
    const videosLimit = activeModal.videosLimit ?? 2;

    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-xs yp-modal-fade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="yp-trial-unlocked-title"
        onClick={() => closeAndGo()}
      >
        <div
          className="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-[#242629] shadow-2xl overflow-hidden yp-modal-pop"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Iconic 4-Color YouPress Top Strip */}
          <div className="h-1.5 w-full google-spectrum-bar" />

          {/* Luminous Celebration Header */}
          <div className="relative px-6 pt-8 pb-6 sm:px-9 sm:pt-10 sm:pb-7 text-center overflow-hidden bg-gradient-to-br from-[#eef4ff] via-[#fffdf5] to-[#edf8f0] dark:from-[#1b2940] dark:via-[#242629] dark:to-[#182e21]">
            <ConfettiBurst />

            <button
              type="button"
              onClick={() => closeAndGo()}
              aria-label="Close welcome message"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative z-10 flex flex-col items-center space-y-4">
              <div className="flex items-center gap-2.5">
                <BrandLogo size="sm" />
              </div>

              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#1a73e8] via-[#ea4335] to-[#fbbc04] p-[2px] shadow-lg shadow-blue-500/20">
                <div className="w-full h-full rounded-[14px] bg-white dark:bg-[#242629] flex items-center justify-center">
                  <Gift className="w-8 h-8 text-[#ea4335]" />
                </div>
              </div>

              <div className="space-y-2 max-w-lg">
                <div className="text-xs font-semibold tracking-wide text-[#1a73e8] dark:text-[#8ab4f8]">
                  Welcome aboard, {firstName}
                </div>
                <h2
                  id="yp-trial-unlocked-title"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-black dark:text-white leading-tight"
                >
                  Congratulations! Your Free Trial is Unlocked
                </h2>
                <p className="text-sm sm:text-[15px] text-[#1f1f1f] dark:text-[#dadce0] leading-relaxed">
                  Your publishing journey starts right now. Everything is unlocked with zero payment
                  needed today — step into your studio and launch your first newspaper or news video.
                </p>
              </div>

              {/* Clean unboxed unlocked summary line */}
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-[13px] font-semibold text-[#137333] dark:text-[#81c995] tabular-nums pt-1">
                <span>{trialDays}-Day Free Access</span>
                <span aria-hidden="true" className="text-[#dadce0] dark:text-[#5f6368]">·</span>
                <span>{editionsLimit} Print Editions</span>
                <span aria-hidden="true" className="text-[#dadce0] dark:text-[#5f6368]">·</span>
                <span>{videosLimit} Broadcast Videos</span>
              </div>
            </div>
          </div>

          {/* Action Selection Cards */}
          <div className="px-6 py-6 sm:px-9 sm:py-7 space-y-5 bg-white dark:bg-[#242629]">
            <p className="text-center text-xs sm:text-[13px] font-medium text-[#3c4043] dark:text-[#bdc1c6]">
              Choose where you would like to start — we will guide you straight to its setup page.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Button 1: YouTube Studio -> YouTube Settings */}
              <button
                type="button"
                onClick={() => closeAndGo('/settings?tab=youtube')}
                className="group text-left rounded-2xl p-5 bg-gradient-to-br from-[#ea4335] via-[#dc2626] to-[#f97316] text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[136px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Youtube className="w-5 h-5 text-white" />
                  </div>
                  <ArrowRight className="w-5 h-5 text-white/80 group-hover:translate-x-1 transition-transform shrink-0 mt-1" />
                </div>
                <div className="space-y-1">
                  <div className="text-base font-bold text-white leading-snug">
                    YouTube Studio
                  </div>
                  <div className="text-xs text-white/90 leading-snug">
                    Configure channel branding, anchor voice &amp; graphics
                  </div>
                </div>
              </button>

              {/* Button 2: Open Newsroom -> Paper & Brand Settings */}
              <button
                type="button"
                onClick={() => closeAndGo('/settings?tab=paper')}
                className="group text-left rounded-2xl p-5 bg-gradient-to-br from-[#1a73e8] via-[#0284c7] to-[#1e8e3e] text-white shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between gap-4 min-h-[136px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Newspaper className="w-5 h-5 text-white" />
                  </div>
                  <ArrowRight className="w-5 h-5 text-white/80 group-hover:translate-x-1 transition-transform shrink-0 mt-1" />
                </div>
                <div className="space-y-1">
                  <div className="text-base font-bold text-white leading-snug">
                    Open Newsroom
                  </div>
                  <div className="text-xs text-white/90 leading-snug">
                    Set up your newspaper masthead, layout &amp; imprint
                  </div>
                </div>
              </button>
            </div>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => closeAndGo('/dashboard')}
                className="text-xs font-semibold text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] py-2 px-4 rounded-lg transition-colors cursor-pointer"
              >
                Explore Dashboard Later
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. YOUTUBE STUDIO FIRST-TIME SETTINGS SAVED MODAL
  if (activeModal.kind === 'youtube_saved') {
    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-xs yp-modal-fade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="yp-yt-saved-title"
        onClick={() => closeAndGo()}
      >
        <div
          className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-[#242629] shadow-2xl overflow-hidden yp-modal-pop"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#ea4335] via-[#fbbc04] to-[#1a73e8]" />

          <div className="relative px-6 pt-8 pb-6 sm:px-8 sm:pt-9 text-center overflow-hidden bg-gradient-to-br from-[#fef1f0] via-[#fff9e6] to-white dark:from-[#3a1f1d] dark:via-[#2f2818] dark:to-[#242629]">
            <ConfettiBurst />

            <button
              type="button"
              onClick={() => closeAndGo()}
              aria-label="Close congratulations message"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative z-10 flex flex-col items-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#ea4335] to-[#f97316] text-white flex items-center justify-center shadow-lg shadow-red-500/25">
                <Youtube className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-md">
                <div className="text-xs font-semibold tracking-wide text-[#c5221f] dark:text-[#f28b82]">
                  {activeModal.channelTitle ? `${activeModal.channelTitle} · Setup Complete` : 'Broadcast Studio Setup Complete'}
                </div>
                <h2
                  id="yp-yt-saved-title"
                  className="text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-black dark:text-white leading-tight"
                >
                  Congratulations! Your Studio is Ready
                </h2>
                <p className="text-sm text-[#1f1f1f] dark:text-[#dadce0] leading-relaxed">
                  Your branding, anchor voice, and broadcast graphics are saved. Your audience is
                  waiting — upload your first news video right now and go live!
                </p>
              </div>
            </div>
          </div>

          <div className="px-6 py-6 sm:px-8 space-y-4 bg-white dark:bg-[#242629]">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs font-semibold text-[#137333] dark:text-[#81c995]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Branding Saved
              </span>
              <span aria-hidden="true" className="text-[#dadce0] dark:text-[#5f6368]">·</span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Voice Ready
              </span>
              <span aria-hidden="true" className="text-[#dadce0] dark:text-[#5f6368]">·</span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Ready to Publish
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => closeAndGo('/newsroom/youtube-studio')}
                className="flex-1 min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#ea4335] to-[#f97316] hover:from-[#d93025] hover:to-[#ea580c] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload Your First News Video</span>
              </button>
              <button
                type="button"
                onClick={() => closeAndGo()}
                className="min-h-[46px] px-5 rounded-xl border border-[#dadce0] dark:border-[#5f6368] hover:bg-[#f8fafd] dark:hover:bg-[#2e3135] text-[#202124] dark:text-[#f8f9fa] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Stay Here
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. NEWSPAPER BRAND FIRST-TIME SETTINGS SAVED MODAL
  if (activeModal.kind === 'paper_saved') {
    const schedule = getNextPublicationSchedule(activeModal.frequency);

    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-xs yp-modal-fade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="yp-paper-saved-title"
        onClick={() => closeAndGo()}
      >
        <div
          className="relative w-full max-w-xl rounded-3xl bg-white dark:bg-[#242629] shadow-2xl overflow-hidden yp-modal-pop"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="h-1.5 w-full bg-gradient-to-r from-[#34a853] via-[#1a73e8] to-[#fbbc04]" />

          <div className="relative px-6 pt-8 pb-6 sm:px-8 sm:pt-9 text-center overflow-hidden bg-gradient-to-br from-[#edf8f0] via-[#eef4ff] to-white dark:from-[#163022] dark:via-[#19283e] dark:to-[#242629]">
            <ConfettiBurst />

            <button
              type="button"
              onClick={() => closeAndGo()}
              aria-label="Close congratulations message"
              className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative z-10 flex flex-col items-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#1e8e3e] to-[#1a73e8] text-white flex items-center justify-center shadow-lg shadow-emerald-500/25">
                <Newspaper className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-md">
                <div className="text-xs font-semibold tracking-wide text-[#137333] dark:text-[#81c995]">
                  {activeModal.brandName} · Publication Configured
                </div>
                <h2
                  id="yp-paper-saved-title"
                  className="text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-black dark:text-white leading-tight"
                >
                  Congratulations! Your Newspaper is Ready to Launch
                </h2>
                <p className="text-sm text-[#1f1f1f] dark:text-[#dadce0] leading-relaxed">
                  Your masthead, layout format, and statutory imprint are saved. Your publication
                  desk is now live and scheduled for press delivery.
                </p>
              </div>
            </div>
          </div>

          <div className="px-6 py-6 sm:px-8 space-y-5 bg-white dark:bg-[#242629]">
            {/* Exact Publication Schedule */}
            <div className="rounded-2xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                <CalendarClock className="w-4 h-4 shrink-0" />
                <span>When Your First Edition Arrives</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-0.5">
                <div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6]">Next Issue Date</div>
                  <div className="font-bold text-sm text-black dark:text-white mt-0.5 tabular-nums">
                    {schedule.nextIssueDateLabel}
                  </div>
                </div>
                <div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6]">Delivery Window</div>
                  <div className="font-bold text-sm text-[#137333] dark:text-[#81c995] mt-0.5 tabular-nums">
                    {schedule.deliveryWindowLabel}
                  </div>
                </div>
              </div>
              <p className="text-xs text-[#3c4043] dark:text-[#bdc1c6] leading-relaxed pt-1 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                {schedule.frequencyLabel}. {schedule.detailLine} You can also generate an edition
                anytime right away from the Print Edition Desk.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => closeAndGo('/newspaper/print-edition')}
                className="flex-1 min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#1e8e3e] to-[#1a73e8] hover:from-[#137333] hover:to-[#1557b0] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <Newspaper className="w-4 h-4 shrink-0" />
                <span>Open Print Edition Desk</span>
              </button>
              <button
                type="button"
                onClick={() => closeAndGo('/settings?tab=delivery')}
                className="min-h-[46px] px-4 rounded-xl border border-[#dadce0] dark:border-[#5f6368] hover:bg-[#f8fafd] dark:hover:bg-[#2e3135] text-[#202124] dark:text-[#f8f9fa] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4 shrink-0 text-[#1e8e3e]" />
                <span>Set Up Delivery</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. EDITION DELIVERY FIRST-TIME SETTINGS SAVED MODAL
  const deliverySchedule = getNextPublicationSchedule(activeModal.frequency);
  const channelsLabel = [
    activeModal.whatsappEnabled ? 'WhatsApp' : '',
    activeModal.telegramTargetsCount > 0
      ? `${activeModal.telegramTargetsCount} Telegram ${activeModal.telegramTargetsCount === 1 ? 'target' : 'targets'}`
      : '',
  ]
    .filter(Boolean)
    .join(' & ');

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-xs yp-modal-fade"
      role="dialog"
      aria-modal="true"
      aria-labelledby="yp-delivery-saved-title"
      onClick={() => closeAndGo()}
    >
      <div
        className="relative w-full max-w-lg rounded-3xl bg-white dark:bg-[#242629] shadow-2xl overflow-hidden yp-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-[#34a853] via-[#1a73e8] to-[#fbbc04]" />

        <div className="relative px-6 pt-8 pb-6 sm:px-8 sm:pt-9 text-center overflow-hidden bg-gradient-to-br from-[#edf8f0] via-[#eef4ff] to-white dark:from-[#163022] dark:via-[#19283e] dark:to-[#242629]">
          <ConfettiBurst />

          <button
            type="button"
            onClick={() => closeAndGo()}
            aria-label="Close congratulations message"
            className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full flex items-center justify-center text-[#5f6368] dark:text-[#bdc1c6] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="relative z-10 flex flex-col items-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#34a853] to-[#1a73e8] text-white flex items-center justify-center shadow-lg shadow-emerald-500/25">
              <Send className="w-8 h-8" />
            </div>

            <div className="space-y-2 max-w-md">
              <div className="text-xs font-semibold tracking-wide text-[#137333] dark:text-[#81c995]">
                {activeModal.brandName ? `${activeModal.brandName} · Delivery Ready` : 'Edition Delivery Ready'}
              </div>
              <h2
                id="yp-delivery-saved-title"
                className="text-2xl sm:text-[1.75rem] font-extrabold tracking-tight text-black dark:text-white leading-tight"
              >
                Congratulations! Your Delivery Schedule is Set
              </h2>
              <p className="text-sm text-[#1f1f1f] dark:text-[#dadce0] leading-relaxed">
                {channelsLabel
                  ? `Finished PDF editions are now linked to ${channelsLabel}.`
                  : 'Your delivery preferences are saved.'}{' '}
                {activeModal.onNightlyEdition
                  ? `Your next scheduled dispatch arrives ${deliverySchedule.nextIssueDateLabel} (${deliverySchedule.deliveryWindowLabel}).`
                  : 'Editions will dispatch whenever you export them from the Print Edition Desk.'}
              </p>
            </div>
          </div>
        </div>

        <div className="px-6 py-6 sm:px-8 space-y-4 bg-white dark:bg-[#242629]">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => closeAndGo('/newspaper/print-edition')}
              className="flex-1 min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#1e8e3e] to-[#1a73e8] hover:from-[#137333] hover:to-[#1557b0] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer whitespace-nowrap"
            >
              <Newspaper className="w-4 h-4 shrink-0" />
              <span>Open Print Edition Desk</span>
            </button>
            <button
              type="button"
              onClick={() => closeAndGo()}
              className="min-h-[46px] px-5 rounded-xl border border-[#dadce0] dark:border-[#5f6368] hover:bg-[#f8fafd] dark:hover:bg-[#2e3135] text-[#202124] dark:text-[#f8f9fa] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
