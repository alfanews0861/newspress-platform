/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Commercial Subscription Required Gate
 * Rendered whenever a non-admin publisher without a verified active payment or admin grant
 * navigates to a billable newsroom, print edition, broadcast studio, or marketplace module.
 */

import React, { useState } from 'react';
import { Lock, ArrowRight, RefreshCw, CreditCard, CheckCircle2 } from 'lucide-react';
import { getLockedModuleMetadata } from '../../config/entitlementRoutes';
import { PlanCatalogService } from '../../services/planCatalogService';

export interface SubscriptionGateProps {
  currentPath: string;
  status: string;
  reason?: string;
  onNavigate: (href: string) => void;
  onRefresh: () => Promise<void>;
}

export const SubscriptionGate: React.FC<SubscriptionGateProps> = ({
  currentPath,
  status,
  reason,
  onNavigate,
  onRefresh,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const meta = getLockedModuleMetadata(currentPath);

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

  return (
    <div className="w-full max-w-6xl mx-auto py-1 sm:py-5 font-sans">
      <div className="bg-white dark:bg-[#202124] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 sm:p-8 shadow-xs">
        <div className="pb-5 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-amber-800 dark:text-amber-400">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{statusText}</span>
              </span>
              <span aria-hidden="true" className="text-amber-400">·</span>
              <span className="text-[#5f6368] dark:text-[#bdc1c6]">{meta.recommendedPlanLabel}</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold text-black dark:text-white tracking-tight leading-snug text-balance">
              {meta.title} requires an active publishing plan
            </h1>
            <p className="text-sm sm:text-base text-[#5f6368] dark:text-[#bdc1c6] leading-relaxed">
              {reason || meta.summary}
            </p>
          </div>
        </div>

        {/* Commercial Tier Comparison Strip */}
        <div className="py-5 sm:py-6 border-b border-[#e0e3e7] dark:border-[#3c4043]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-4">
            <h2 className="text-sm font-semibold text-black dark:text-white">
              Available Commercial Plans
            </h2>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
              All rates in INR · 18% GST added at checkout
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {paidPlans.map((plan) => {
              const isPayg = plan.planId === 'PAY_AS_YOU_GO';
              const isTrial = plan.planId === 'BASIC';
              const priceLabel = isTrial
                ? '₹0'
                : isPayg
                ? `₹${(plan.meteredRates?.minWalletTopUpInr || 499).toLocaleString('en-IN')}`
                : `₹${plan.price.toLocaleString('en-IN')}`;
              const cadenceLabel = isTrial
                ? '14-day trial'
                : isPayg
                ? 'min wallet top-up'
                : '/ month';

              return (
                <div
                  key={plan.planId}
                  className={`p-4 rounded-xl border flex flex-col justify-between transition-colors ${
                    plan.featured
                      ? 'border-[#1a73e8] bg-[#f8fbff] dark:bg-[#173054]/30'
                      : 'border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#242629]'
                  }`}
                >
                  <div>
                    <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                      {isTrial
                        ? status === 'EXPIRED' || status === 'UNPAID' || status === 'CANCELLED'
                          ? 'Trial Completed'
                          : 'Included on Sign-Up'
                        : plan.audienceLabel || 'Commercial Plan'}
                    </div>
                    <div className="text-base font-bold text-black dark:text-white mt-0.5">
                      {plan.name}
                    </div>
                    <div className="mt-2.5 flex items-baseline gap-1">
                      <span className="text-xl font-bold text-black dark:text-white font-mono tabular-nums">
                        {priceLabel}
                      </span>
                      <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                        {cadenceLabel}
                      </span>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043] space-y-1.5 text-xs text-[#3c4043] dark:text-[#bdc1c6] tabular-nums">
                      <div>
                        {isPayg
                          ? '₹79 per newspaper edition PDF'
                          : `${plan.limits.editionLimit} newspaper editions ${plan.limits.isLifetimeCap ? '(trial)' : '/ mo'}`}
                      </div>
                      <div>
                        {isPayg
                          ? '₹39 per 1080p news bulletin'
                          : `${plan.limits.youtubeVideoLimit} broadcast bulletins ${plan.limits.isLifetimeCap ? '(trial)' : '/ mo'}`}
                      </div>
                      <div>
                        {plan.limits.staffMemberLimit} staff · {plan.limits.reporterLimit} reporters
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Footer */}
        <div className="pt-5 sm:pt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-2 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <CheckCircle2 className="w-4 h-4 text-[#1e8e3e] shrink-0 mt-0.5 sm:mt-0" />
            <span>Instant activation via Razorpay UPI, Cards, or Netbanking. GST tax invoice issued automatically.</span>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-[#dadce0] dark:border-[#5f6368] text-[#202124] dark:text-[#e8eaed] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Checking...' : 'Refresh Status'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/finance/billing')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#1a73e8] hover:bg-[#1557b0] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>Choose Plan &amp; Pay</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
