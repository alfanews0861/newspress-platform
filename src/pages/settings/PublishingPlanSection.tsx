/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Publishing Plan & Editorial Entitlements Management Section
 * Displays active workspace tier, 4 production usage meters, and 4 commercial plans.
 */

import React, { useState } from 'react';
import { Check, Zap, Crown, Shield, Wallet, Tv } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PublishingPlanId } from '../../types/editorialAi';
import { EditorialPlanService } from '../../services/editorialPlanService';
import { PlanCatalogService, ADDON_PACK_CATALOG } from '../../services/planCatalogService';
import { getPlanGoogleTheme } from '../../config/planThemeConfig';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { SubscriptionUpgradeService } from '../../services/subscriptionUpgradeService';
import { isUnlimitedPdfAdmin } from '../../services/editionPdfQuotaService';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';

export const PublishingPlanSection: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [, setRefreshTick] = useState(0);
  const [updating, setUpdating] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!currentTenant) {
    return null;
  }

  const isAdminUser = isUnlimitedPdfAdmin(user);
  const activePlans = PlanCatalogService.getActivePlans();
  const { subscription } = SubscriptionEntitlementService.getOrCreateSubscription(currentTenant.tenantId);
  const activePlanId = subscription.planId;
  const activePlanRecord = PlanCatalogService.getPlan(activePlanId);

  const editionStats = SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'EDITION_CREATED');
  const videoStats = SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'YOUTUBE_VIDEO_GENERATED');
  const deskOpStats = SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'AI_HEADLINE');

  const handleSwitchPlan = (planId: PublishingPlanId) => {
    if (!currentTenant || !user) return;
    setUpdating(true);
    try {
      EditorialPlanService.setTenantPlan(
        currentTenant.tenantId,
        planId,
        user.uid,
        user.displayName || user.email || 'Admin',
        'administrator'
      );
      SubscriptionUpgradeService.upgradePlan(
        currentTenant.tenantId,
        planId,
        user.uid,
        user.displayName || user.email || 'Admin'
      );
      const targetName = PlanCatalogService.getPlan(planId)?.name || planId;
      setRefreshTick((t) => t + 1);
      setSuccessMsg(`Publishing plan updated to ${targetName}.`);
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      console.error(err);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Active Plan & Quota Summary */}
      <Card
        variant="editorial"
        className="p-6 bg-white dark:bg-[#1f1f1f] border border-slate-200 dark:border-slate-800 shadow-xs space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Publishing Plan
              </span>
              <Badge variant={isAdminUser ? 'blue' : activePlanId === 'PREMIUM' ? 'primary' : activePlanId === 'STANDARD' ? 'blue' : 'default'}>
                {isAdminUser && activePlanId === 'BASIC'
                  ? 'Unlimited Free Trial · Admin'
                  : activePlanRecord?.name || activePlanId}
              </Badge>
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 font-sans mt-1.5">
              Print Editions, Broadcast Studio &amp; Editorial Desk Entitlements
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {isAdminUser
                ? 'Platform Administrator workspace with unlimited free trials across print editions, YouTube bulletins, and editorial desk operations.'
                : activePlanRecord?.description}
            </p>
          </div>

          <div className="text-left md:text-right shrink-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block mb-0.5">
              {isAdminUser ? 'Admin Allowance' : 'Monthly Rate (Excl. 18% GST)'}
            </span>
            <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {isAdminUser ? (
                <span>
                  Unlimited
                  <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
                    Free Trial
                  </span>
                </span>
              ) : (
                <>
                  ₹{(activePlanRecord?.price ?? 0).toLocaleString('en-IN')}
                  <span className="text-xs font-sans font-normal text-slate-500 dark:text-slate-400 ml-1">
                    {activePlanId === 'PAY_AS_YOU_GO'
                      ? '/ mo (Prepaid Wallet)'
                      : activePlanId === 'BASIC'
                      ? 'Free Trial'
                      : '/ mo'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 3 Core Production Quota Readouts */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Newspaper Print Editions
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {isAdminUser || editionStats.isUnlimitedAdmin
                ? `${editionStats.used} used · Unlimited`
                : editionStats.limit === -1
                ? `${editionStats.used} used · ₹79/edition`
                : `${editionStats.used} / ${editionStats.limit}`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isAdminUser || editionStats.isUnlimitedAdmin
                ? 'Unlimited Free Trial · Admin'
                : editionStats.isLifetimeCap
                ? 'Strict one-time trial cap'
                : 'Current billing cycle'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              YouTube News Bulletins
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {isAdminUser || videoStats.isUnlimitedAdmin
                ? `${videoStats.used} used · Unlimited`
                : videoStats.limit === -1
                ? `${videoStats.used} used · ₹39/video`
                : `${videoStats.used} / ${videoStats.limit}`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isAdminUser || videoStats.isUnlimitedAdmin
                ? 'Unlimited Free Trial · Admin'
                : videoStats.isLifetimeCap
                ? 'Strict one-time trial cap'
                : '1080p + 24kHz studio audio'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Editorial Desk Operations
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {isAdminUser || deskOpStats.isUnlimitedAdmin
                ? `${deskOpStats.used} used · Unlimited`
                : deskOpStats.limit === -1
                ? `${deskOpStats.used} used · ₹3/op`
                : `${deskOpStats.used} / ${deskOpStats.limit}`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isAdminUser || deskOpStats.isUnlimitedAdmin
                ? 'Unlimited Free Trial · Admin'
                : 'Headline lab, summaries & copy-fit'}
            </div>
          </div>
        </div>

        {successMsg && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs rounded-xl flex items-center gap-2 font-sans">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}
      </Card>

      {/* Five Commercial Publishing Plans Grid (Each Styled with a Distinct Google Brand Color) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
        {activePlans.map((plan) => {
          const isCurrent = activePlanId === plan.planId;
          const isPayg = plan.planId === 'PAY_AS_YOU_GO';
          const isTrial = plan.planId === 'BASIC';
          const isBroadcast = plan.planId === 'BROADCAST_PRO';
          const theme = getPlanGoogleTheme(plan.planId);

          return (
            <Card
              key={plan.planId}
              className={`relative overflow-hidden flex flex-col justify-between p-0 transition-all border ${theme.cardSurfaceClass} ${
                isCurrent ? theme.activeRingClass : theme.cardBorderClass
              }`}
            >
              <div className={`h-1.5 w-full ${theme.topBarClass}`} />
              <div className="p-4 flex flex-col flex-1 justify-between">
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold tracking-tight flex items-center gap-1.5 ${theme.accentTextClass}`}>
                      {plan.planId === 'PREMIUM' ? (
                        <Crown className="w-4 h-4 shrink-0" />
                      ) : isBroadcast ? (
                        <Tv className="w-4 h-4 shrink-0" />
                      ) : plan.planId === 'STANDARD' ? (
                        <Zap className="w-4 h-4 shrink-0" />
                      ) : isPayg ? (
                        <Wallet className="w-4 h-4 shrink-0" />
                      ) : (
                        <Shield className="w-4 h-4 shrink-0" />
                      )}
                      <span className="truncate">{plan.audienceLabel || plan.planId}</span>
                    </span>
                    {isCurrent && (
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${theme.currentBadgeClass}`}>
                        Active
                      </span>
                    )}
                  </div>

                  <div>
                    <h4 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-sans">
                      {plan.name}
                    </h4>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      ₹{plan.price.toLocaleString('en-IN')}
                      <span className="text-xs font-sans font-normal text-slate-600 dark:text-slate-400 ml-1">
                        {isTrial ? 'one-time' : isPayg ? '/ mo (₹499 wallet)' : '/ mo + GST'}
                      </span>
                    </div>
                  </div>

                  <div className={`border-t ${theme.dividerClass} pt-3 space-y-2 text-xs text-slate-700 dark:text-slate-200`}>
                    {(plan.highlights || []).map((item) => (
                      <div key={item} className="flex items-start gap-2">
                        <Check className={`w-4 h-4 shrink-0 mt-0.5 ${theme.accentTextClass}`} />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-5 mt-auto">
                  {isCurrent ? (
                    <Button
                      disabled
                      variant="outline"
                      className={`w-full font-semibold opacity-100 cursor-default whitespace-nowrap ${theme.buttonOutlineClass}`}
                      leftIcon={<Check className="w-4 h-4" />}
                    >
                      Current Plan
                    </Button>
                  ) : (
                    <Button
                      onClick={() => handleSwitchPlan(plan.planId)}
                      disabled={updating}
                      variant="primary"
                      className={`w-full whitespace-nowrap ${theme.buttonSolidClass}`}
                    >
                      Select {plan.name}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add-On Packs Reference Row */}
      <Card className="p-5 border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Modular Add-On Packs (Available in Billing)
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Top up print editions, YouTube bulletins, editorial desk operations, or seats anytime.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {ADDON_PACK_CATALOG.map((pack) => (
            <div
              key={pack.packId}
              className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <div className="flex justify-between font-bold text-slate-900 dark:text-white">
                <span>{pack.name}</span>
                <span className="font-mono tabular-nums text-[#1a73e8]">
                  ₹{pack.priceInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                {pack.allowanceSummary}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
