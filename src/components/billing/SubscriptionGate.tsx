/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Commercial Subscription Required Gate
 * Rendered whenever a non-admin publisher without a verified active payment or admin grant
 * navigates to a billable newsroom, print edition, broadcast studio, or marketplace module.
 */

import React, { useState } from 'react';
import {
  Lock,
  ArrowRight,
  RefreshCw,
  CreditCard,
  CheckCircle2,
  Tv,
  Newspaper,
  Printer,
  Globe,
  PenTool,
  Code2,
  BarChart3,
  Clock,
  Wallet,
  Crown,
  Check,
} from 'lucide-react';
import { getLockedModuleMetadata, type LockedModuleMeta } from '../../config/entitlementRoutes';
import { PlanCatalogService } from '../../services/planCatalogService';

export interface SubscriptionGateProps {
  currentPath: string;
  status: string;
  reason?: string;
  onNavigate: (href: string) => void;
  onRefresh: () => Promise<void>;
}

interface PlanTheme {
  topBar: string;
  cardSurface: string;
  cardBorder: string;
  iconBox: string;
  kickerText: string;
  priceText: string;
  divider: string;
  checkIcon: string;
  actionText: string;
  Icon: React.FC<{ className?: string }>;
}

const getPlanTheme = (planId: string, featured?: boolean): PlanTheme => {
  switch (planId) {
    case 'BASIC':
      return {
        topBar: 'bg-gradient-to-r from-sky-400 to-cyan-500',
        cardSurface:
          'bg-gradient-to-b from-sky-50/80 via-white to-white dark:from-sky-950/35 dark:via-[#242629] dark:to-[#242629]',
        cardBorder: 'border-sky-200/90 hover:border-sky-400 dark:border-sky-800/60 dark:hover:border-sky-500',
        iconBox: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
        kickerText: 'text-sky-700 dark:text-sky-300',
        priceText: 'text-sky-900 dark:text-sky-100',
        divider: 'border-sky-200/70 dark:border-sky-800/50',
        checkIcon: 'text-sky-600 dark:text-sky-400',
        actionText: 'text-sky-700 dark:text-sky-300',
        Icon: Clock,
      };
    case 'PAY_AS_YOU_GO':
      return {
        topBar: 'bg-gradient-to-r from-emerald-500 to-teal-500',
        cardSurface:
          'bg-gradient-to-b from-emerald-50/90 via-teal-50/35 to-white dark:from-emerald-950/40 dark:via-[#242629] dark:to-[#242629]',
        cardBorder:
          'border-emerald-200 hover:border-emerald-500 dark:border-emerald-800/60 dark:hover:border-emerald-500',
        iconBox: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
        kickerText: 'text-emerald-700 dark:text-emerald-300',
        priceText: 'text-emerald-800 dark:text-emerald-300',
        divider: 'border-emerald-200/80 dark:border-emerald-800/50',
        checkIcon: 'text-emerald-600 dark:text-emerald-400',
        actionText: 'text-emerald-700 dark:text-emerald-300',
        Icon: Wallet,
      };
    case 'STANDARD':
      return {
        topBar: 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500',
        cardSurface:
          'bg-gradient-to-b from-amber-50/95 via-orange-50/35 to-white dark:from-amber-950/40 dark:via-[#242629] dark:to-[#242629]',
        cardBorder: 'border-amber-200 hover:border-amber-500 dark:border-amber-800/60 dark:hover:border-amber-500',
        iconBox: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
        kickerText: 'text-amber-800 dark:text-amber-300',
        priceText: 'text-amber-900 dark:text-amber-300',
        divider: 'border-amber-200/80 dark:border-amber-800/50',
        checkIcon: 'text-amber-600 dark:text-amber-400',
        actionText: 'text-amber-800 dark:text-amber-300',
        Icon: Newspaper,
      };
    case 'BROADCAST_PRO':
      return {
        topBar: 'bg-gradient-to-r from-[#1a73e8] via-blue-600 to-indigo-600',
        cardSurface:
          'bg-gradient-to-b from-blue-50 via-indigo-50/55 to-white dark:from-blue-950/50 dark:via-indigo-950/30 dark:to-[#242629]',
        cardBorder: featured
          ? 'border-[#1a73e8] ring-2 ring-[#1a73e8]/15 shadow-lg shadow-blue-500/10 dark:border-[#8ab4f8] dark:ring-[#8ab4f8]/20'
          : 'border-blue-300 hover:border-[#1a73e8] dark:border-blue-700/70 dark:hover:border-[#8ab4f8]',
        iconBox: 'bg-gradient-to-br from-[#1a73e8] to-indigo-600 text-white shadow-xs',
        kickerText: 'text-[#1557b0] dark:text-[#8ab4f8]',
        priceText: 'text-[#1557b0] dark:text-[#8ab4f8]',
        divider: 'border-blue-200 dark:border-blue-800/60',
        checkIcon: 'text-[#1a73e8] dark:text-[#8ab4f8]',
        actionText: 'text-[#1557b0] dark:text-[#8ab4f8]',
        Icon: Tv,
      };
    case 'PREMIUM':
      return {
        topBar: 'bg-gradient-to-r from-rose-500 via-pink-500 to-purple-600',
        cardSurface:
          'bg-gradient-to-b from-rose-50/95 via-fuchsia-50/35 to-white dark:from-rose-950/40 dark:via-purple-950/25 dark:to-[#242629]',
        cardBorder: 'border-rose-200 hover:border-rose-500 dark:border-rose-800/60 dark:hover:border-rose-400',
        iconBox: 'bg-gradient-to-br from-rose-500 to-purple-600 text-white shadow-xs',
        kickerText: 'text-rose-700 dark:text-rose-300',
        priceText: 'text-rose-800 dark:text-rose-300',
        divider: 'border-rose-200/80 dark:border-rose-800/50',
        checkIcon: 'text-rose-600 dark:text-rose-400',
        actionText: 'text-rose-700 dark:text-rose-300',
        Icon: Crown,
      };
    default:
      return {
        topBar: 'bg-gradient-to-r from-violet-500 to-blue-500',
        cardSurface:
          'bg-gradient-to-b from-violet-50/80 via-white to-white dark:from-violet-950/35 dark:via-[#242629] dark:to-[#242629]',
        cardBorder:
          'border-violet-200 hover:border-violet-500 dark:border-violet-800/60 dark:hover:border-violet-400',
        iconBox: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300',
        kickerText: 'text-violet-700 dark:text-violet-300',
        priceText: 'text-violet-900 dark:text-violet-200',
        divider: 'border-violet-200/80 dark:border-violet-800/50',
        checkIcon: 'text-violet-600 dark:text-violet-400',
        actionText: 'text-violet-700 dark:text-violet-300',
        Icon: BarChart3,
      };
  }
};

const getModuleVisual = (key: LockedModuleMeta['key']) => {
  switch (key) {
    case 'broadcast':
      return {
        Icon: Tv,
        gradient: 'from-[#ea4335] via-[#e11d48] to-[#7c3aed]',
        glow: 'shadow-rose-500/25',
        accentText: 'from-[#1a73e8] via-[#7c3aed] to-[#ea4335] dark:from-[#8ab4f8] dark:via-[#c4b5fd] dark:to-[#f28b82]',
        label: '1080p Studio Output',
        sublabel: '24kHz Anchor Narration · Ticker Overlays',
      };
    case 'print':
      return {
        Icon: Newspaper,
        gradient: 'from-[#1a73e8] via-[#2563eb] to-[#0891b2]',
        glow: 'shadow-blue-500/25',
        accentText: 'from-[#1a73e8] via-[#0284c7] to-[#0d9488] dark:from-[#8ab4f8] dark:via-[#7dd3fc] dark:to-[#5eead4]',
        label: 'Press-Ready Editions',
        sublabel: 'Broadsheet & Tabloid PDF Layouts',
      };
    case 'production':
      return {
        Icon: Printer,
        gradient: 'from-amber-500 via-orange-500 to-rose-500',
        glow: 'shadow-orange-500/25',
        accentText: 'from-[#d97706] via-[#ea580c] to-[#e11d48] dark:from-[#fcd34d] dark:via-[#fb923c] dark:to-[#fb7185]',
        label: 'Dispatch Operations',
        sublabel: 'Preflight Checks · Print Snapshots',
      };
    case 'marketplace':
      return {
        Icon: Globe,
        gradient: 'from-[#34a853] via-emerald-500 to-teal-500',
        glow: 'shadow-emerald-500/25',
        accentText: 'from-[#059669] via-[#0d9488] to-[#1a73e8] dark:from-[#6ee7b7] dark:via-[#5eead4] dark:to-[#8ab4f8]',
        label: 'Syndication Wire',
        sublabel: 'Territorial Licensing · Regional Desks',
      };
    case 'editorial':
      return {
        Icon: PenTool,
        gradient: 'from-indigo-500 via-purple-500 to-pink-500',
        glow: 'shadow-indigo-500/25',
        accentText: 'from-[#4f46e5] via-[#9333ea] to-[#db2777] dark:from-[#a5b4fc] dark:via-[#d8b4fe] dark:to-[#f9a8d4]',
        label: 'Newsroom Desk',
        sublabel: 'Reporter Beats · Copy Queues',
      };
    case 'developer':
      return {
        Icon: Code2,
        gradient: 'from-slate-700 via-indigo-700 to-blue-600',
        glow: 'shadow-indigo-500/25',
        accentText: 'from-[#1e3a8a] via-[#4338ca] to-[#0284c7] dark:from-[#93c5fd] dark:via-[#a5b4fc] dark:to-[#7dd3fc]',
        label: 'API & Webhooks',
        sublabel: 'Credentials · Signed Event Delivery',
      };
    default:
      return {
        Icon: BarChart3,
        gradient: 'from-[#1a73e8] via-emerald-500 to-amber-500',
        glow: 'shadow-blue-500/25',
        accentText: 'from-[#1a73e8] via-[#0d9488] to-[#ea4335] dark:from-[#8ab4f8] dark:via-[#5eead4] dark:to-[#f28b82]',
        label: 'Publishing Suite',
        sublabel: 'Revenue Analytics · Team Workflows',
      };
  }
};

export const SubscriptionGate: React.FC<SubscriptionGateProps> = ({
  currentPath,
  status,
  reason,
  onNavigate,
  onRefresh,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const meta = getLockedModuleMetadata(currentPath);
  const moduleVisual = getModuleVisual(meta.key);
  const ModuleIcon = moduleVisual.Icon;

  const paidPlans = PlanCatalogService.getActivePlans();

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const statusText =
    status === 'EXPIRED'
      ? 'Subscription Expired'
      : status === 'CANCELLED'
      ? 'Subscription Cancelled'
      : status === 'SUSPENDED'
      ? 'Account Suspended'
      : 'Plan Activation Required';

  const statusColorClass =
    status === 'SUSPENDED' || status === 'CANCELLED'
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-amber-800 dark:text-amber-300';

  return (
    <div className="w-full max-w-6xl mx-auto py-2 sm:py-5 space-y-5 font-sans">
      {/* Vibrant Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#d2e3fc] dark:border-[#3c4043] google-hero-glow shadow-xs">
        <div className="h-1.5 w-full google-spectrum-bar" aria-hidden="true" />
        <div className="p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold">
              <span className={`inline-flex items-center gap-1.5 ${statusColorClass}`}>
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{statusText}</span>
              </span>
              <span aria-hidden="true" className="text-[#9aa0a6]">
                ·
              </span>
              <span className="text-[#1a73e8] dark:text-[#8ab4f8]">{meta.recommendedPlanLabel}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance text-black dark:text-white">
              <span className={`bg-gradient-to-r ${moduleVisual.accentText} bg-clip-text text-transparent`}>
                {meta.title}
              </span>{' '}
              requires an active publishing plan
            </h1>

            <p className="text-sm sm:text-base text-[#3c4043] dark:text-[#dadce0] leading-relaxed">
              {reason || meta.summary}
            </p>
          </div>

          <div className="hidden md:flex flex-col items-end shrink-0 text-right gap-3">
            <div
              className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${moduleVisual.gradient} text-white flex items-center justify-center shadow-lg ${moduleVisual.glow}`}
            >
              <ModuleIcon className="w-8 h-8" />
            </div>
            <div>
              <div className="text-sm font-bold text-black dark:text-white">{moduleVisual.label}</div>
              <div className="text-xs text-[#3c4043] dark:text-[#bdc1c6] mt-0.5">{moduleVisual.sublabel}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Colorful Commercial Tier Grid */}
      <section aria-labelledby="commercial-plans-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-0.5">
          <h2 id="commercial-plans-heading" className="text-base font-bold text-black dark:text-white">
            Available Commercial Plans
          </h2>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            All rates in INR · 18% GST added at checkout
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {paidPlans.map((plan) => {
            const isPayg = plan.planId === 'PAY_AS_YOU_GO';
            const isTrial = plan.planId === 'BASIC';
            const theme = getPlanTheme(plan.planId, plan.featured);
            const PlanIcon = theme.Icon;
            const priceLabel = isTrial
              ? '₹0'
              : isPayg
              ? `₹${(plan.meteredRates?.minWalletTopUpInr || 499).toLocaleString('en-IN')}`
              : `₹${plan.price.toLocaleString('en-IN')}`;
            const cadenceLabel = isTrial ? '14-day trial' : isPayg ? 'min wallet top-up' : '/ month';

            const kickerText = isTrial
              ? status === 'EXPIRED' || status === 'UNPAID' || status === 'CANCELLED'
                ? 'Trial Completed'
                : 'Included on Sign-Up'
              : plan.audienceLabel || 'Commercial Plan';

            return (
              <button
                key={plan.planId}
                type="button"
                onClick={() => onNavigate('/finance/billing')}
                className={`group text-left overflow-hidden rounded-2xl border flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8] cursor-pointer ${theme.cardSurface} ${theme.cardBorder}`}
              >
                <div className={`h-1.5 w-full ${theme.topBar}`} aria-hidden="true" />

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${theme.iconBox}`}
                      >
                        <PlanIcon className="w-4.5 h-4.5" />
                      </div>
                      {plan.featured && (
                        <span className={`text-xs font-bold whitespace-nowrap ${theme.kickerText}`}>
                          Recommended
                        </span>
                      )}
                    </div>

                    <div className={`text-xs font-medium leading-snug ${theme.kickerText}`}>
                      {kickerText}
                    </div>
                    <div className="text-base font-bold text-black dark:text-white mt-0.5">
                      {plan.name}
                    </div>

                    <div className="mt-3 flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
                      <span className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${theme.priceText}`}>
                        {priceLabel}
                      </span>
                      <span className="text-xs text-[#5f6368] dark:text-[#bdc1c6] whitespace-nowrap">
                        {cadenceLabel}
                      </span>
                    </div>

                    <div
                      className={`mt-3.5 pt-3.5 border-t ${theme.divider} space-y-2 text-xs text-[#202124] dark:text-[#e8eaed] tabular-nums`}
                    >
                      <div className="flex items-start gap-2">
                        <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${theme.checkIcon}`} />
                        <span>
                          {isPayg
                            ? '₹79 per newspaper edition PDF'
                            : `${plan.limits.editionLimit} newspaper editions ${
                                plan.limits.isLifetimeCap ? '(trial)' : '/ mo'
                              }`}
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${theme.checkIcon}`} />
                        <span>
                          {isPayg
                            ? '₹39 per 1080p news bulletin'
                            : `${plan.limits.youtubeVideoLimit} broadcast bulletins ${
                                plan.limits.isLifetimeCap ? '(trial)' : '/ mo'
                              }`}
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <Check className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${theme.checkIcon}`} />
                        <span>
                          {plan.limits.staffMemberLimit} staff · {plan.limits.reporterLimit} reporters
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`pt-2 flex items-center gap-1 text-xs font-semibold ${theme.actionText} whitespace-nowrap`}
                  >
                    <span>{isTrial ? 'View Plans' : isPayg ? 'Top Up Wallet' : 'Select Plan'}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Vibrant Action Footer */}
      <section className="rounded-2xl border border-[#ceead6] dark:border-[#3c4043] bg-gradient-to-r from-[#edf8f0] via-white to-[#eef4ff] dark:from-emerald-950/30 dark:via-[#242629] dark:to-blue-950/30 px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-[#1e4620] dark:text-emerald-200 font-medium">
          <span className="w-7 h-7 rounded-lg bg-[#e6f4ea] dark:bg-emerald-900/50 text-[#1e8e3e] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </span>
          <span>
            Instant activation via Razorpay UPI, Cards, or Netbanking. GST tax invoice issued automatically.
          </span>
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border border-[#dadce0] dark:border-[#5f6368] bg-white dark:bg-[#202124] text-[#202124] dark:text-[#e8eaed] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Checking...' : 'Refresh Status'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/finance/billing')}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-[#1a73e8] via-[#2563eb] to-[#4f46e5] hover:from-[#1557b0] hover:via-[#1d4ed8] hover:to-[#4338ca] text-white shadow-md shadow-blue-500/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <CreditCard className="w-4 h-4" />
            <span>Choose Plan &amp; Pay</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
};

