/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Publisher Subscription, Billing, Usage Meters & Add-On Packs Page
 */

import React, { useState, useEffect } from 'react';
import {
  Shield,
  Zap,
  Crown,
  Check,
  AlertTriangle,
  Download,
  Layers,
  FileText,
  Sparkles,
  RefreshCw,
  Award,
  Youtube,
  Plus,
  Wallet,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { isUnlimitedPdfAdmin } from '../../services/editionPdfQuotaService';
import { PlanCatalogService, ADDON_PACK_CATALOG } from '../../services/planCatalogService';
import { getPlanGoogleTheme } from '../../config/planThemeConfig';
import { SubscriptionUpgradeService } from '../../services/subscriptionUpgradeService';
import { InvoiceService } from '../../services/invoiceService';
import { EntitlementGrantService } from '../../services/entitlementGrantService';
import {
  fetchRazorpayConfig,
  openRazorpayCheckout,
  redeemFreeCouponOrder,
  RazorpayClientConfig,
  type CouponQuote,
} from '../../services/payment/razorpayCheckoutClient';
import { CouponApplyBox } from '../../components/finance/CouponApplyBox';
import { AccountStatementPanel } from '../../components/finance/AccountStatementPanel';
import {
  PublisherSubscription,
  Invoice,
  PlanRecord,
  EntitlementGrant,
  AddOnPack,
} from '../../types/billing';

interface UsageMeterSummary {
  used: number;
  limit: number;
  remaining: number;
  isLifetimeCap?: boolean;
  isUnlimitedAdmin?: boolean;
}

export interface PublisherBillingPageProps {
  embedded?: boolean;
}

export const PublisherBillingPage: React.FC<PublisherBillingPageProps> = ({ embedded = false }) => {
  const { currentTenant } = useTenant();
  const { user, entitlement, hasPaidAccess, isPlatformAdmin, refreshEntitlement } = useAuth();

  const [subscription, setSubscription] = useState<PublisherSubscription | null>(null);
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [grants, setGrants] = useState<EntitlementGrant[]>([]);
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Plan Switch Modal state
  const [selectedPlanForChange, setSelectedPlanForChange] = useState<PlanRecord | null>(null);
  const [showPlanModal, setShowPlanModal] = useState(false);

  // Add-On Pack Purchase Modal state
  const [selectedAddOnPack, setSelectedAddOnPack] = useState<AddOnPack | null>(null);
  const [showAddOnModal, setShowAddOnModal] = useState(false);

  const [processingPayment, setProcessingPayment] = useState(false);
  const [statementRefreshKey, setStatementRefreshKey] = useState(0);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [gatewayConfig, setGatewayConfig] = useState<RazorpayClientConfig | null>(null);

  // Quick Razorpay Checkout state
  const [quickAmountInr, setQuickAmountInr] = useState<string>('499');
  const [quickDescription, setQuickDescription] = useState<string>('Workspace Wallet Top-Up');
  const [quickCheckoutLoading, setQuickCheckoutLoading] = useState(false);
  const [quickCheckoutError, setQuickCheckoutError] = useState<string | null>(null);
  const [quickCheckoutReceipt, setQuickCheckoutReceipt] = useState<{
    orderId: string;
    paymentId: string;
    amountInr: number;
    amountPaise: number;
    method?: string;
    currency: string;
  } | null>(null);
  const [planCouponQuote, setPlanCouponQuote] = useState<CouponQuote | null>(null);
  const [addOnCouponQuote, setAddOnCouponQuote] = useState<CouponQuote | null>(null);
  const [quickCouponQuote, setQuickCouponQuote] = useState<CouponQuote | null>(null);

  // 4 Core Usage Meters
  const [editionUsage, setEditionUsage] = useState<UsageMeterSummary>({ used: 0, limit: 2, remaining: 2, isLifetimeCap: true });
  const [videoUsage, setVideoUsage] = useState<UsageMeterSummary>({ used: 0, limit: 2, remaining: 2, isLifetimeCap: true });
  const [deskOpUsage, setDeskOpUsage] = useState<UsageMeterSummary>({ used: 0, limit: 20, remaining: 20, isLifetimeCap: true });
  const [newsUsage, setNewsUsage] = useState<UsageMeterSummary>({ used: 0, limit: 40, remaining: 40, isLifetimeCap: true });

  const loadBillingData = () => {
    if (!currentTenant) return;

    const { subscription: sub } = SubscriptionEntitlementService.getOrCreateSubscription(
      currentTenant.tenantId
    );
    setSubscription(sub);

    setPlans(PlanCatalogService.getActivePlans());
    setInvoices(InvoiceService.getTenantInvoices(currentTenant.tenantId));
    setGrants(EntitlementGrantService.getActiveGrants(currentTenant.tenantId));

    setEditionUsage(
      SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'EDITION_CREATED')
    );
    setVideoUsage(
      SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'YOUTUBE_VIDEO_GENERATED')
    );
    setDeskOpUsage(
      SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'AI_HEADLINE')
    );
    setNewsUsage(
      SubscriptionEntitlementService.getRemainingUsage(currentTenant.tenantId, 'NEWS_PROCESSED')
    );
  };

  useEffect(() => {
    loadBillingData();
    fetchRazorpayConfig().then(setGatewayConfig);
  }, [currentTenant, entitlement]);

  if (!currentTenant) {
    return (
      <div className="p-8 text-slate-500 dark:text-slate-400">
        Please select a publication workspace to manage billing.
      </div>
    );
  }

  const isAdminUser = isPlatformAdmin || isUnlimitedPdfAdmin(user);
  const isUnpaidAccount = !isAdminUser && !hasPaidAccess;
  const authoritativePlanId = isUnpaidAccount
    ? 'BASIC'
    : (entitlement?.planId || subscription?.planId || 'BASIC');
  const currentPlanRecord = PlanCatalogService.getPlan(authoritativePlanId as any);
  const isFreeTrialActive = !isUnpaidAccount && authoritativePlanId === 'BASIC';
  const displayedMonthlyPrice = isUnpaidAccount
    ? 0
    : currentPlanRecord?.price ?? subscription?.price ?? 0;

  const effectiveEditionUsage: UsageMeterSummary = isUnpaidAccount
    ? { used: 0, limit: 0, remaining: 0, isLifetimeCap: true }
    : entitlement?.usage
    ? {
        used: entitlement.usage.editionsUsed,
        limit: entitlement.usage.editionsLimit,
        remaining:
          entitlement.usage.editionsLimit === -1
            ? 999999
            : Math.max(0, entitlement.usage.editionsLimit - entitlement.usage.editionsUsed),
        isLifetimeCap: authoritativePlanId === 'BASIC',
        isUnlimitedAdmin: isAdminUser,
      }
    : editionUsage;

  const effectiveVideoUsage: UsageMeterSummary = isUnpaidAccount
    ? { used: 0, limit: 0, remaining: 0, isLifetimeCap: true }
    : entitlement?.usage
    ? {
        used: entitlement.usage.videosUsed,
        limit: entitlement.usage.videosLimit,
        remaining:
          entitlement.usage.videosLimit === -1
            ? 999999
            : Math.max(0, entitlement.usage.videosLimit - entitlement.usage.videosUsed),
        isLifetimeCap: authoritativePlanId === 'BASIC',
        isUnlimitedAdmin: isAdminUser,
      }
    : videoUsage;

  const effectiveDeskOpUsage: UsageMeterSummary = isUnpaidAccount
    ? { used: 0, limit: 0, remaining: 0, isLifetimeCap: true }
    : entitlement?.usage
    ? {
        used: entitlement.usage.deskOpsUsed,
        limit: entitlement.usage.deskOpsLimit,
        remaining:
          entitlement.usage.deskOpsLimit === -1
            ? 999999
            : Math.max(0, entitlement.usage.deskOpsLimit - entitlement.usage.deskOpsUsed),
        isLifetimeCap: authoritativePlanId === 'BASIC',
        isUnlimitedAdmin: isAdminUser,
      }
    : deskOpUsage;

  const getEffectivePlanAmountInr = (plan: PlanRecord): number => {
    if (plan.planId === 'PAY_AS_YOU_GO') {
      return plan.meteredRates?.minWalletTopUpInr || 499;
    }
    if (billingPeriod === 'annual' && typeof plan.annualMonthlyPrice === 'number') {
      return plan.annualMonthlyPrice * 12;
    }
    return plan.price;
  };

  const handleOpenPlanModal = (plan: PlanRecord) => {
    setSelectedPlanForChange(plan);
    setPlanCouponQuote(null);
    setShowPlanModal(true);
    setActionError(null);
  };

  const handleOpenAddOnModal = (pack: AddOnPack) => {
    setSelectedAddOnPack(pack);
    setAddOnCouponQuote(null);
    setShowAddOnModal(true);
    setActionError(null);
  };

  const handleConfirmPlanChange = async () => {
    if (!selectedPlanForChange || !currentTenant || !subscription) return;
    setProcessingPayment(true);
    setActionError(null);

    try {
      if (selectedPlanForChange.planId === 'BASIC') {
        throw new Error(
          'Your workspace already includes a one-time 14-day Free Trial upon registration. Select Pay As You Go or a monthly/annual commercial plan to upgrade.'
        );
      }

      const isPayg = selectedPlanForChange.planId === 'PAY_AS_YOU_GO';
      const chargeSubtotal = getEffectivePlanAmountInr(selectedPlanForChange);
      if (chargeSubtotal <= 0) {
        throw new Error('Selected plan must be activated through verified Razorpay payment.');
      }

      const isUpgrade =
        isUnpaidAccount ||
        authoritativePlanId === 'BASIC' ||
        selectedPlanForChange.price >= subscription.price ||
        (subscription.planId === 'BASIC' && isPayg);

      if (isUpgrade) {
        const appliedCode = planCouponQuote?.coupon.code;
        let paymentSummary = '';
        let invoiceSubtotal = chargeSubtotal;

        if (planCouponQuote?.isFreeFullDiscount) {
          await redeemFreeCouponOrder({
            code: planCouponQuote.coupon.code,
            tenantId: currentTenant.tenantId,
            purpose: 'SUBSCRIPTION_UPGRADE',
            planId: selectedPlanForChange.planId,
            billingInterval: billingPeriod === 'annual' ? 'ANNUAL' : 'MONTHLY',
          });
          invoiceSubtotal = 0;
          paymentSummary = ` (100% Coupon Applied: ${planCouponQuote.coupon.code})`;
        } else {
          const checkoutResult = await openRazorpayCheckout({
            amountInr: chargeSubtotal,
            currency: selectedPlanForChange.currency || 'INR',
            tenantId: currentTenant.tenantId,
            purpose: 'SUBSCRIPTION_UPGRADE',
            planId: selectedPlanForChange.planId,
            billingInterval: billingPeriod === 'annual' ? 'ANNUAL' : 'MONTHLY',
            couponCode: appliedCode,
            description: isPayg
              ? `Pay As You Go Wallet Opening Balance (₹${chargeSubtotal}) + 18% GST`
              : `${selectedPlanForChange.name} (${billingPeriod === 'annual' ? 'Annual' : 'Monthly'}) + 18% GST`,
            customerName: user?.displayName || currentTenant.name || 'Publisher Admin',
            customerEmail: user?.email || undefined,
            notes: {
              planId: selectedPlanForChange.planId,
              billingPeriod,
              ...(appliedCode ? { couponCode: appliedCode } : {}),
            },
          });
          if (planCouponQuote) {
            invoiceSubtotal = planCouponQuote.discountedSubtotalInr;
          }
          paymentSummary = ` (Payment ID: ${checkoutResult.paymentId}${
            checkoutResult.method ? ` via ${checkoutResult.method.toUpperCase()}` : ''
          }${appliedCode ? ` · Coupon ${appliedCode}` : ''})`;
        }

        const now = new Date();
        const periodEnd = new Date(now);
        periodEnd.setMonth(now.getMonth() + (billingPeriod === 'annual' && !isPayg ? 12 : 1));

        const invoice = InvoiceService.createInvoice({
          tenantId: currentTenant.tenantId,
          subscriptionId: subscription.subscriptionId,
          provider: 'RAZORPAY',
          planId: selectedPlanForChange.planId,
          planName: isPayg
            ? `${selectedPlanForChange.name} (Wallet Recharge)`
            : `${selectedPlanForChange.name} (${billingPeriod === 'annual' ? 'Annual' : 'Monthly'})`,
          amount: invoiceSubtotal,
          currency: selectedPlanForChange.currency || 'INR',
          billingPeriodStart: now.toISOString(),
          billingPeriodEnd: periodEnd.toISOString(),
        });
        InvoiceService.markInvoicePaid(
          currentTenant.tenantId,
          invoice.invoiceId,
          now.toISOString()
        );

        SubscriptionUpgradeService.upgradePlan(
          currentTenant.tenantId,
          selectedPlanForChange.planId,
          user?.uid || 'user-admin',
          user?.displayName || 'Publisher Admin'
        );

        await refreshEntitlement();
        setPlanCouponQuote(null);

        setActionSuccess(
          isPayg
            ? `Pay As You Go activated with ₹${chargeSubtotal} prepaid wallet credit.${paymentSummary}`
            : `Workspace upgraded to ${selectedPlanForChange.name}.${paymentSummary}`
        );
      } else {
        SubscriptionUpgradeService.downgradePlan(
          currentTenant.tenantId,
          selectedPlanForChange.planId,
          {
            immediate: false,
            actorId: user?.uid,
            actorName: user?.displayName || 'Admin',
          }
        );

        setActionSuccess(
          `Scheduled transition to ${selectedPlanForChange.name} at the end of the current billing cycle.`
        );
      }

      setShowPlanModal(false);
      loadBillingData();
      setStatementRefreshKey((k) => k + 1);
    } catch (err: any) {
      setActionError(err.message || 'Failed to process plan change.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleConfirmAddOnPurchase = async () => {
    if (!selectedAddOnPack || !currentTenant || !subscription) return;
    setProcessingPayment(true);
    setActionError(null);

    try {
      const subtotal = selectedAddOnPack.priceInr;
      const appliedCode = addOnCouponQuote?.coupon.code;
      let invoiceSubtotal = subtotal;
      let refMsg = '';

      if (addOnCouponQuote?.isFreeFullDiscount) {
        await redeemFreeCouponOrder({
          code: addOnCouponQuote.coupon.code,
          tenantId: currentTenant.tenantId,
          purpose: 'ADDON_PACK',
          packId: selectedAddOnPack.packId,
        });
        invoiceSubtotal = 0;
        refMsg = `Coupon Applied: ${addOnCouponQuote.coupon.code}`;
      } else {
        const checkoutResult = await openRazorpayCheckout({
          amountInr: subtotal,
          currency: 'INR',
          tenantId: currentTenant.tenantId,
          purpose: 'ADDON_PACK',
          packId: selectedAddOnPack.packId,
          couponCode: appliedCode,
          description: `${selectedAddOnPack.name} (${selectedAddOnPack.allowanceSummary}) + 18% GST`,
          customerName: user?.displayName || currentTenant.name || 'Publisher Admin',
          customerEmail: user?.email || undefined,
          notes: {
            addOnPackId: selectedAddOnPack.packId,
            packId: selectedAddOnPack.packId,
            ...(appliedCode ? { couponCode: appliedCode } : {}),
          },
        });
        if (addOnCouponQuote) {
          invoiceSubtotal = addOnCouponQuote.discountedSubtotalInr;
        }
        refMsg = `Payment ID: ${checkoutResult.paymentId}${appliedCode ? ` · Coupon ${appliedCode}` : ''}`;
      }

      const now = new Date();
      const periodEnd = new Date(now.getTime() + 30 * 86400 * 1000);

      const invoice = InvoiceService.createInvoice({
        tenantId: currentTenant.tenantId,
        subscriptionId: subscription.subscriptionId,
        provider: 'RAZORPAY',
        planId: subscription.planId,
        planName: `Add-On: ${selectedAddOnPack.name}`,
        amount: invoiceSubtotal,
        currency: 'INR',
        billingPeriodStart: now.toISOString(),
        billingPeriodEnd: periodEnd.toISOString(),
      });
      InvoiceService.markInvoicePaid(currentTenant.tenantId, invoice.invoiceId, now.toISOString());

      SubscriptionEntitlementService.applyAddOnPack(
        currentTenant.tenantId,
        selectedAddOnPack.packId,
        user?.uid || 'publisher_admin'
      );

      await refreshEntitlement();
      setAddOnCouponQuote(null);

      setActionSuccess(
        `Credited ${selectedAddOnPack.allowanceSummary} (${selectedAddOnPack.name}) to your active cycle. ${refMsg}`
      );
      setShowAddOnModal(false);
      loadBillingData();
      setStatementRefreshKey((k) => k + 1);
    } catch (err: any) {
      setActionError(err.message || 'Failed to purchase add-on pack.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleQuickRazorpayCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant || !subscription) return;

    const parsedInr = Math.round(Number(quickAmountInr));
    if (!Number.isFinite(parsedInr) || parsedInr < 499) {
      setQuickCheckoutError('Minimum Pay As You Go wallet recharge is ₹499 (+ 18% GST).');
      return;
    }

    setQuickCheckoutLoading(true);
    setQuickCheckoutError(null);
    setQuickCheckoutReceipt(null);

    try {
      const desc = quickDescription.trim() || 'Workspace Wallet Top-Up';
      const appliedCode = quickCouponQuote?.coupon.code;

      if (quickCouponQuote?.isFreeFullDiscount) {
        await redeemFreeCouponOrder({
          code: quickCouponQuote.coupon.code,
          tenantId: currentTenant.tenantId,
          purpose: 'WALLET_TOPUP',
          amountInr: parsedInr,
        });
        const now = new Date();
        const periodEnd = new Date(now.getTime() + 365 * 86400 * 1000);
        const invoice = InvoiceService.createInvoice({
          tenantId: currentTenant.tenantId,
          subscriptionId: subscription.subscriptionId,
          provider: 'RAZORPAY',
          planId: 'PAY_AS_YOU_GO',
          planName: `${desc} (Coupon ${quickCouponQuote.coupon.code})`,
          amount: 0,
          currency: 'INR',
          billingPeriodStart: now.toISOString(),
          billingPeriodEnd: periodEnd.toISOString(),
        });
        InvoiceService.markInvoicePaid(currentTenant.tenantId, invoice.invoiceId, now.toISOString());
        await refreshEntitlement();
        setQuickCouponQuote(null);
        setActionSuccess(
          `Wallet recharge verified (₹${parsedInr} credit) via 100% coupon ${quickCouponQuote.coupon.code}.`
        );
        loadBillingData();
      setStatementRefreshKey((k) => k + 1);
        return;
      }

      const result = await openRazorpayCheckout({
        amountInr: parsedInr,
        currency: 'INR',
        tenantId: currentTenant.tenantId,
        purpose: 'WALLET_TOPUP',
        couponCode: appliedCode,
        description: `${desc} (₹${parsedInr} + 18% GST)`,
        customerName: user?.displayName || currentTenant.name || 'Publisher Admin',
        customerEmail: user?.email || undefined,
        notes: {
          source: 'quick_checkout',
          tenantId: currentTenant.tenantId,
          ...(appliedCode ? { couponCode: appliedCode } : {}),
        },
      });

      const now = new Date();
      const periodEnd = new Date(now.getTime() + 365 * 86400 * 1000);
      const effectiveSubtotal = quickCouponQuote ? quickCouponQuote.discountedSubtotalInr : parsedInr;
      const totalInr = Math.round((result.amountPaise ?? Math.round(effectiveSubtotal * 1.18 * 100)) / 100);
      const invoice = InvoiceService.createInvoice({
        tenantId: currentTenant.tenantId,
        subscriptionId: subscription.subscriptionId,
        provider: 'RAZORPAY',
        planId: 'PAY_AS_YOU_GO',
        planName: appliedCode ? `${desc} (Coupon ${appliedCode})` : desc,
        amount: effectiveSubtotal,
        currency: result.currency || 'INR',
        billingPeriodStart: now.toISOString(),
        billingPeriodEnd: periodEnd.toISOString(),
      });
      InvoiceService.markInvoicePaid(currentTenant.tenantId, invoice.invoiceId, now.toISOString());

      await refreshEntitlement();
      setQuickCouponQuote(null);

      setQuickCheckoutReceipt({
        orderId: result.orderId,
        paymentId: result.paymentId,
        amountInr: totalInr,
        amountPaise: result.amountPaise ?? totalInr * 100,
        method: result.method,
        currency: result.currency || 'INR',
      });
      setActionSuccess(
        `Wallet recharge verified (₹${parsedInr} credit) and invoice ${invoice.invoiceNumber} recorded. Payment ID: ${result.paymentId}`
      );
      loadBillingData();
      setStatementRefreshKey((k) => k + 1);
    } catch (err: any) {
      setQuickCheckoutError(err?.message || 'Razorpay checkout did not complete.');
    } finally {
      setQuickCheckoutLoading(false);
    }
  };

  const handleCancelSubscription = () => {
    if (!currentTenant || !subscription) return;
    setShowCancelConfirm(true);
  };

  const confirmCancelSubscription = () => {
    if (!currentTenant || !subscription) return;
    subscription.cancelAtPeriodEnd = true;
    subscription.updatedAt = new Date().toISOString();
    SubscriptionEntitlementService.setSubscription(currentTenant.tenantId, subscription);
    setActionSuccess('Subscription set to cancel at current period end.');
    setShowCancelConfirm(false);
    loadBillingData();
  };

  const getStatusBadge = (status: PublisherSubscription['status']) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <Badge variant="emerald" className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800">
            ACTIVE
          </Badge>
        );
      case 'UNPAID':
        return (
          <Badge variant="amber" className="bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
            PAYMENT REQUIRED
          </Badge>
        );
      case 'TRIALING':
        return (
          <Badge variant="blue" className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800">
            {isAdminUser ? 'PLATFORM ADMIN (UNLIMITED)' : 'FREE TRIAL ACTIVE'}
          </Badge>
        );
      case 'PAST_DUE':
        return (
          <Badge variant="amber" className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800">
            PAST DUE
          </Badge>
        );
      case 'GRACE_PERIOD':
        return (
          <Badge variant="rose" className="bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800">
            GRACE PERIOD
          </Badge>
        );
      case 'EXPIRED':
        return (
          <Badge variant="amber" className="bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800">
            {authoritativePlanId === 'BASIC' ? 'TRIAL USED' : 'EXPIRED'}
          </Badge>
        );
      case 'CANCELLED':
        return (
          <Badge variant="default" className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
            CANCELLED
          </Badge>
        );
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const renderMeterCard = (params: {
    label: string;
    icon: React.ReactNode;
    meter: UsageMeterSummary;
    unitNoun: string;
    meteredRateLabel?: string;
  }) => {
    const { label, icon, meter, unitNoun, meteredRateLabel } = params;
    const isAdminMeter = Boolean(meter.isUnlimitedAdmin || isAdminUser);
    const isMetered = !isAdminMeter && meter.limit === -1;
    const pct =
      isAdminMeter
        ? 100
        : !isMetered && meter.limit > 0
        ? Math.min(100, Math.round((meter.used / meter.limit) * 100))
        : 0;
    const barColor =
      isAdminMeter
        ? 'bg-[#1a73e8]'
        : pct >= 100
        ? 'bg-red-600'
        : pct >= 80
        ? 'bg-amber-500'
        : 'bg-[#1a73e8]';

    return (
      <div className="p-4 bg-[#f8fafd] dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            {icon}
            <span>{label}</span>
          </span>
          <span className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
            {isAdminMeter
              ? `${meter.used} used · Unlimited`
              : isMetered
              ? `${meter.used} used`
              : `${meter.used} / ${meter.limit}`}
          </span>
        </div>

        <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
          <div
            className={`${barColor} h-full transition-all`}
            style={{ width: isMetered ? '18%' : `${pct}%` }}
          />
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          {isAdminMeter
            ? 'Unlimited Free Trial allowance · Admin'
            : isMetered
            ? meteredRateLabel || 'Metered via prepaid wallet'
            : meter.remaining === 0
            ? meter.isLifetimeCap
              ? `Trial cap reached · Upgrade or recharge wallet`
              : `Cycle cap reached · Add top-up pack`
            : `${meter.remaining} ${unitNoun} remaining${meter.isLifetimeCap ? ' (one-time trial)' : ''}`}
        </p>
      </div>
    );
  };

  const commercialPlans = plans;

  return (
    <div className={embedded ? 'space-y-7 font-sans' : 'p-6 max-w-7xl mx-auto space-y-8 font-sans'}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            Publisher Subscription &amp; Billing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Monitor edition, broadcast video, and editorial desk quotas, switch plans, or add modular capacity packs.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {gatewayConfig && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Razorpay {gatewayConfig.upiEnabled ? 'UPI & Cards' : 'Cards'} ·{' '}
              {!gatewayConfig.configured
                ? 'Gateway Not Configured'
                : gatewayConfig.mode === 'live'
                ? 'Live'
                : 'Test Mode'}
            </span>
          )}
          <Button
            variant="outline"
            onClick={() => {
              void refreshEntitlement();
              loadBillingData();
      setStatementRefreshKey((k) => k + 1);
            }}
            className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
          >
            <RefreshCw className="w-4 h-4 mr-2" /> Refresh
          </Button>
        </div>
      </div>

      {gatewayConfig && !gatewayConfig.configured && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs rounded-xl flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Online Razorpay checkout requires valid <code className="font-mono font-semibold">RAZORPAY_KEY_ID</code> and{' '}
            <code className="font-mono font-semibold">RAZORPAY_KEY_SECRET</code> credentials configured on the server.
            Sandbox auto-approval is disabled for production security.
          </span>
        </div>
      )}

      {isUnpaidAccount && (
        <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs rounded-xl flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            {entitlement?.reason ||
              'Your Free Trial period has ended. Select Pay As You Go (₹499 wallet) or a monthly/annual commercial plan below to unlock Print Editions, Digital Broadcast Studio, Editorial Desk, and Marketplace tools immediately.'}
          </span>
        </div>
      )}

      {isFreeTrialActive && !isAdminUser && (
        <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs rounded-xl flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-[#1a73e8] dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            <strong>Free Trial Active:</strong> Your account automatically activates with 2 press-ready newspaper editions and 2 YouTube news bulletins for 14 days. You can also skip the trial and pay for Pay As You Go (₹499 wallet) or any monthly/annual plan below anytime.
          </span>
        </div>
      )}

      {actionSuccess && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm rounded-xl flex items-center gap-2">
          <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Active Subscription Banner + 4 Balanced Usage Meters */}
      {subscription && (
        <Card className="p-6 space-y-6 border border-slate-200 dark:border-slate-800">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800 pb-6">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                  Active Workspace Plan
                </span>
                {getStatusBadge(subscription.status)}
                {subscription.remediationRequired && (
                  <Badge variant="amber">
                    <AlertTriangle className="w-3 h-3 mr-1" /> Remediation Required
                  </Badge>
                )}
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {isUnpaidAccount
                  ? 'No Active Commercial Plan'
                  : currentPlanRecord?.name || subscription.planId}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {isUnpaidAccount
                  ? 'Select Pay As You Go (₹499 wallet) or a monthly/annual publishing plan below to activate full workspace access.'
                  : isFreeTrialActive
                  ? isAdminUser
                    ? 'Platform Administrator account · Unlimited access across editions, YouTube bulletins, and editorial desk operations'
                    : `Evaluation Window: ${new Date(subscription.currentPeriodStart).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })} — ${new Date(subscription.currentPeriodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })} · Strict lifetime cap of 2 editions & 2 YouTube bulletins`
                  : `Billing Cycle: ${new Date(subscription.currentPeriodStart).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })} — ${new Date(subscription.currentPeriodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`}
              </p>
            </div>

            <div className="flex items-center gap-6 text-right">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">
                  {!isUnpaidAccount && authoritativePlanId === 'PAY_AS_YOU_GO'
                    ? 'Prepaid Wallet Model'
                    : 'Monthly Subscription'}
                </span>
                <span className="text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                  ₹{displayedMonthlyPrice.toLocaleString('en-IN')}{' '}
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-sans">
                    {displayedMonthlyPrice > 0 ? '/ mo + GST' : ''}
                  </span>
                </span>
              </div>

              {!isUnpaidAccount && authoritativePlanId !== 'BASIC' &&
                (subscription.cancelAtPeriodEnd ? (
                  <div className="text-left bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 p-3 rounded-xl text-xs text-amber-800 dark:text-amber-300">
                    Cancels on {new Date(subscription.currentPeriodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    onClick={handleCancelSubscription}
                    className="border-rose-300 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950"
                  >
                    Cancel Plan
                  </Button>
                ))}
            </div>
          </div>

          {subscription.status === 'GRACE_PERIOD' && (
            <div className="p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs rounded-xl flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>
                  Your last payment failed. Your account is in a 7-day grace period ending on{' '}
                  {subscription.gracePeriodEnd
                    ? new Date(subscription.gracePeriodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })
                    : 'soon'}
                  . Please update your payment method to avoid service interruption.
                </span>
              </div>
              <Button size="sm" className="bg-rose-600 hover:bg-rose-500 text-white shrink-0">
                Pay Now
              </Button>
            </div>
          )}

          {/* 4 Balanced Usage Meters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {renderMeterCard({
              label: 'Newspaper Editions',
              icon: <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
              meter: effectiveEditionUsage,
              unitNoun: 'editions',
              meteredRateLabel: '₹79 per compiled print edition',
            })}
            {renderMeterCard({
              label: 'YouTube Bulletins',
              icon: <Youtube className="w-4 h-4 text-red-600 dark:text-red-400" />,
              meter: effectiveVideoUsage,
              unitNoun: 'videos',
              meteredRateLabel: '₹39 per 1080p broadcast video',
            })}
            {renderMeterCard({
              label: 'Editorial Desk Ops',
              icon: <Sparkles className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />,
              meter: effectiveDeskOpUsage,
              unitNoun: 'operations',
              meteredRateLabel: '₹3 per editorial desk operation',
            })}
            {renderMeterCard({
              label: 'News Dispatches',
              icon: <Layers className="w-4 h-4 text-slate-600 dark:text-slate-400" />,
              meter: isUnpaidAccount ? { used: 0, limit: 0, remaining: 0, isLifetimeCap: true } : newsUsage,
              unitNoun: 'dispatches',
              meteredRateLabel: 'Included with active wallet',
            })}
          </div>
        </Card>
      )}

      {/* Active Entitlement Grants & Purchased Add-Ons */}
      {grants.length > 0 && (
        <Card className="bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-4 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 font-semibold text-sm">
            <Award className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" /> Active Add-On Top-Ups &amp; Grants
          </div>
          <div className="space-y-1">
            {grants.map((g) => (
              <div
                key={g.grantId}
                className="text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-2"
              >
                <span>
                  <strong>{g.reason.startsWith('ADDON_PACK:') ? 'Add-On Pack' : `${g.source} Grant`}:</strong>{' '}
                  {g.reason.replace(/^ADDON_PACK:/, '')}
                </span>
                <span className="text-blue-700 dark:text-blue-400 font-mono tabular-nums shrink-0">
                  Valid until {new Date(g.endsAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Available Commercial Publishing Plans */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Publishing Plans
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              All rates exclude 18% GST. Switch up instantly via Razorpay UPI or Cards.
            </p>
          </div>

          <div className="inline-flex self-start sm:self-auto items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setBillingPeriod('monthly')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingPeriod === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingPeriod('annual')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                billingPeriod === 'annual'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Annual (Save ~15%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
          {commercialPlans.map((plan) => {
            const isCurrent = hasPaidAccess && authoritativePlanId === plan.planId;
            const isPayg = plan.planId === 'PAY_AS_YOU_GO';
            const isTrial = plan.planId === 'BASIC';
            const isBroadcast = plan.planId === 'BROADCAST_PRO';
            const theme = getPlanGoogleTheme(plan.planId);
            const displayMonthlyRate =
              billingPeriod === 'annual' && typeof plan.annualMonthlyPrice === 'number'
                ? plan.annualMonthlyPrice
                : plan.price;

            return (
              <Card
                key={plan.planId}
                className={`overflow-hidden flex flex-col justify-between border transition-colors p-0 ${theme.cardSurfaceClass} ${
                  isCurrent ? theme.activeRingClass : theme.cardBorderClass
                }`}
              >
                <div className={`h-1.5 w-full ${theme.topBarClass}`} />
                <div className="p-4 flex flex-col flex-1 justify-between">
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] font-bold tracking-tight flex items-center gap-1.5 min-w-0 ${theme.accentTextClass}`}>
                        {plan.planId === 'PREMIUM' ? (
                          <Crown className="w-4 h-4 shrink-0" />
                        ) : isBroadcast ? (
                          <Youtube className="w-4 h-4 shrink-0" />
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
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                        {plan.description}
                      </p>
                    </div>

                    <div className="pt-1">
                      <div className="text-3xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                        ₹{displayMonthlyRate.toLocaleString('en-IN')}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {isTrial
                          ? 'One-time 14-day evaluation'
                          : isPayg
                          ? '/ month · ₹499 min prepaid wallet'
                          : billingPeriod === 'annual'
                          ? `/ mo · billed ₹${(displayMonthlyRate * 12).toLocaleString('en-IN')}/yr + GST`
                          : '/ month + 18% GST'}
                      </div>
                    </div>

                    <div className={`border-t ${theme.dividerClass} pt-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-200`}>
                      {isPayg ? (
                        <>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              ₹{plan.meteredRates?.editionInr || 79} per Newspaper Print Edition
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              ₹{plan.meteredRates?.videoInr || 39} per 1080p YouTube Bulletin
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              ₹{plan.meteredRates?.editorialOpInr || 3} per Editorial Desk Operation
                            </span>
                          </div>
                        </>
                      ) : isBroadcast ? (
                        <>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.youtubeVideoLimit}</strong> YouTube Bulletins / month
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.editionLimit}</strong> Weekly Newspaper Editions / month
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.monthlyAIUsageLimit}</strong> Editorial Desk Ops / month
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.editionLimit}</strong> Newspaper Editions{' '}
                              {plan.limits.isLifetimeCap ? '(lifetime cap)' : '/ month'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.youtubeVideoLimit}</strong> YouTube Bulletins{' '}
                              {plan.limits.isLifetimeCap ? '(lifetime cap)' : '/ month'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                            <span className="tabular-nums">
                              <strong>{plan.limits.monthlyAIUsageLimit}</strong> Editorial Desk Ops{' '}
                              {plan.limits.isLifetimeCap ? '(trial total)' : '/ month'}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex items-center gap-2">
                        <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                        <span className="tabular-nums">
                          {plan.limits.staffMemberLimit} Staff · {plan.limits.reporterLimit} Reporters
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className={`w-3.5 h-3.5 shrink-0 ${theme.accentTextClass}`} />
                        <span className="tabular-nums">
                          {plan.limits.storageLimitMb >= 1000
                            ? `${Math.round(plan.limits.storageLimitMb / 1000)} GB`
                            : `${plan.limits.storageLimitMb} MB`}{' '}
                          Storage
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 mt-auto">
                    <Button
                      onClick={() => handleOpenPlanModal(plan)}
                      disabled={isCurrent || isTrial}
                      variant={isCurrent || isTrial ? 'outline' : 'primary'}
                      className={`w-full whitespace-normal text-center leading-snug ${
                        isCurrent || isTrial
                          ? `${theme.buttonOutlineClass} opacity-80 cursor-default`
                          : theme.buttonSolidClass
                      }`}
                    >
                      {isCurrent && hasPaidAccess
                        ? isTrial
                          ? 'Active Free Trial'
                          : 'Current Plan'
                        : isTrial
                        ? entitlement?.status === 'EXPIRED' || entitlement?.status === 'UNPAID' || entitlement?.status === 'CANCELLED'
                          ? 'Trial Already Used'
                          : 'Included on Sign-Up'
                        : isPayg
                        ? 'Activate ₹499 Wallet'
                        : `Pay & Activate ${plan.name}`}
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Modular Add-On Top-Up Packs */}
      <div className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Modular Add-On Top-Up Packs
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Need extra print editions, YouTube bulletins, desk operations, or reporter seats this month? Add instant capacity without changing your base tier.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {ADDON_PACK_CATALOG.map((pack) => (
            <Card
              key={pack.packId}
              className="p-5 flex flex-col justify-between gap-4 border border-slate-200 dark:border-slate-800"
            >
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {pack.name}
                  </h3>
                  <span className="text-base font-bold font-mono tabular-nums text-[#1a73e8] dark:text-blue-400 shrink-0">
                    ₹{pack.priceInr.toLocaleString('en-IN')}
                    {pack.billingType === 'MONTHLY' ? '/mo' : ''}
                  </span>
                </div>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {pack.allowanceSummary}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {pack.tagline}
                </p>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => handleOpenAddOnModal(pack)}
                className="w-full justify-center"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Pack (+18% GST)
              </Button>
            </Card>
          ))}
        </div>
      </div>

      {/* Direct Razorpay Standard Checkout */}
      <Card className="p-6 space-y-5 border border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#1a73e8] dark:text-blue-400 shrink-0" />
              <span>Quick Checkout &amp; Wallet Payment</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recharge your Pay As You Go wallet (minimum ₹499 + 18% GST) via UPI, Card, Netbanking, or Wallet with instant server signature verification.
            </p>
          </div>
          {gatewayConfig && (
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
              {!gatewayConfig.configured
                ? 'Gateway Not Configured'
                : gatewayConfig.mode === 'live'
                ? 'Live Gateway'
                : 'Razorpay Test Mode'}{' '}
              · {gatewayConfig.keyId || 'Keys Required'}
            </span>
          )}
        </div>

        <form onSubmit={handleQuickRazorpayCheckout} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4 space-y-1.5">
              <label htmlFor="quick-razorpay-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Wallet Credit (INR, excl. 18% GST)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="quick-razorpay-amount"
                  type="number"
                  min="499"
                  step="1"
                  value={quickAmountInr}
                  onChange={(e) => {
                    setQuickAmountInr(e.target.value);
                    setQuickCouponQuote(null);
                    setQuickCheckoutError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                  placeholder="499"
                  required
                />
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  {quickCouponQuote
                    ? `₹${quickCouponQuote.totalInr.toLocaleString('en-IN')} incl. GST`
                    : Number.isFinite(Number(quickAmountInr)) && Number(quickAmountInr) >= 499
                    ? `₹${Math.round(Number(quickAmountInr) * 1.18).toLocaleString('en-IN')} incl. GST`
                    : 'Min ₹499'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                {[499, 999, 1999].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setQuickAmountInr(String(preset));
                      setQuickCouponQuote(null);
                      setQuickCheckoutError(null);
                    }}
                    className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      Number(quickAmountInr) === preset
                        ? 'bg-[#1a73e8] text-white border-[#1a73e8]'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-5 space-y-1.5">
              <label htmlFor="quick-razorpay-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Payment Description
              </label>
              <input
                id="quick-razorpay-desc"
                type="text"
                maxLength={80}
                value={quickDescription}
                onChange={(e) => setQuickDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                placeholder="Workspace Wallet Top-Up"
              />
            </div>

            <div className="md:col-span-3 flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={quickCheckoutLoading}
                className="w-full justify-center whitespace-nowrap shrink-0"
              >
                {quickCheckoutLoading
                  ? 'Processing...'
                  : quickCouponQuote?.isFreeFullDiscount
                  ? 'Activate Free Credit'
                  : quickCouponQuote
                  ? `Pay ₹${quickCouponQuote.totalInr.toLocaleString('en-IN')}`
                  : 'Proceed to Pay'}
              </Button>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 max-w-md">
            <CouponApplyBox
              tenantId={currentTenant.tenantId}
              purpose="WALLET_TOPUP"
              amountInr={Math.max(499, Math.round(Number(quickAmountInr) || 499))}
              appliedQuote={quickCouponQuote}
              onApply={setQuickCouponQuote}
              disabled={quickCheckoutLoading}
            />
          </div>
        </form>

        {quickCheckoutError && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs rounded-xl flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{quickCheckoutError}</span>
          </div>
        )}

        {quickCheckoutReceipt && (
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-200">
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Signature Verified &amp; Payment Captured</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 font-mono tabular-nums text-slate-700 dark:text-slate-200">
              <div>
                <span className="block font-sans text-[11px] text-slate-500 dark:text-slate-400">Order ID</span>
                <span>{quickCheckoutReceipt.orderId}</span>
              </div>
              <div>
                <span className="block font-sans text-[11px] text-slate-500 dark:text-slate-400">Payment ID</span>
                <span>{quickCheckoutReceipt.paymentId}</span>
              </div>
              <div>
                <span className="block font-sans text-[11px] text-slate-500 dark:text-slate-400">Verified Amount</span>
                <span>
                  ₹{quickCheckoutReceipt.amountInr.toLocaleString('en-IN')} ({quickCheckoutReceipt.amountPaise.toLocaleString('en-IN')} paise)
                  {quickCheckoutReceipt.method ? ` · ${quickCheckoutReceipt.method.toUpperCase()}` : ''}
                </span>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Live Account Statement & Wallet Ledger */}
      <AccountStatementPanel refreshKey={statementRefreshKey} />

      {/* Invoices & Billing History */}
      <Card className="p-6 space-y-4 border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Billing History &amp; Tax Invoices
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Review official GST tax invoices for subscriptions, wallet recharges, and add-on packs.
            </p>
          </div>
        </div>

        {invoices.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No historical invoices generated yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
              <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3">Invoice #</th>
                  <th className="p-3">Issued Date</th>
                  <th className="p-3">Period</th>
                  <th className="p-3">Subtotal</th>
                  <th className="p-3">GST (18%)</th>
                  <th className="p-3">Total</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.map((inv) => (
                  <tr key={inv.invoiceId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3 font-mono font-medium text-slate-900 dark:text-slate-200">
                      {inv.invoiceNumber}
                    </td>
                    <td className="p-3 tabular-nums">
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="p-3 text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(inv.billingPeriodStart).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })} –{' '}
                      {new Date(inv.billingPeriodEnd).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </td>
                    <td className="p-3 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      ₹{inv.subtotal.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      ₹{inv.tax.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      ₹{inv.total.toLocaleString('en-IN')}
                    </td>
                    <td className="p-3">
                      <Badge
                        variant={
                          inv.status === 'PAID'
                            ? 'emerald'
                            : inv.status === 'OPEN'
                            ? 'blue'
                            : 'rose'
                        }
                      >
                        {inv.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                      >
                        <Download className="w-3.5 h-3.5 mr-1" /> PDF
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Plan Change Confirmation Modal */}
      {showPlanModal && selectedPlanForChange && (() => {
        const baseSubtotal = getEffectivePlanAmountInr(selectedPlanForChange);
        const discountInr = planCouponQuote?.discountInr || 0;
        const discountedSubtotal = planCouponQuote ? planCouponQuote.discountedSubtotalInr : baseSubtotal;
        const gst = planCouponQuote ? planCouponQuote.gstInr : Math.round(baseSubtotal * 0.18);
        const totalDue = planCouponQuote ? planCouponQuote.totalInr : baseSubtotal + gst;
        const isPayg = selectedPlanForChange.planId === 'PAY_AS_YOU_GO';
        return (
          <Modal
            isOpen={showPlanModal}
            onClose={() => {
              setPlanCouponQuote(null);
              setShowPlanModal(false);
            }}
            title={`Confirm Switch to ${selectedPlanForChange.name}`}
          >
            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p>
                {isPayg
                  ? 'Activating Pay As You Go adds an opening prepaid wallet balance of ₹499 (₹79/edition, ₹39/video, ₹3/editorial desk op).'
                  : `You are selecting ${selectedPlanForChange.name} (${
                      billingPeriod === 'annual' ? 'Annual billing' : 'Monthly billing'
                    }) with ${selectedPlanForChange.limits.editionLimit} editions and ${selectedPlanForChange.limits.youtubeVideoLimit} YouTube bulletins.`}
              </p>

              <CouponApplyBox
                tenantId={currentTenant.tenantId}
                purpose="SUBSCRIPTION_UPGRADE"
                planId={selectedPlanForChange.planId}
                billingInterval={billingPeriod === 'annual' ? 'ANNUAL' : 'MONTHLY'}
                appliedQuote={planCouponQuote}
                onApply={setPlanCouponQuote}
                disabled={processingPayment}
              />

              <div className="p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isPayg
                      ? 'Opening Wallet Balance:'
                      : billingPeriod === 'annual'
                      ? 'Annual Plan Subtotal (12 mo):'
                      : 'Monthly Plan Subtotal:'}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                    ₹{baseSubtotal.toLocaleString('en-IN')}
                  </span>
                </div>
                {discountInr > 0 && planCouponQuote && (
                  <div className="flex justify-between text-[#137333] dark:text-[#81c995] font-medium">
                    <span>Coupon ({planCouponQuote.coupon.code}):</span>
                    <span className="font-mono tabular-nums">
                      -₹{discountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {discountInr > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Discounted Subtotal:</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                      ₹{discountedSubtotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">GST (18%):</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                    ₹{gst.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-sm text-slate-900 dark:text-white">
                  <span>Total Due:</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    ₹{totalDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {actionError && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl">
                  {actionError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPlanCouponQuote(null);
                    setShowPlanModal(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmPlanChange}
                  disabled={processingPayment}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                >
                  {processingPayment
                    ? 'Processing...'
                    : totalDue === 0
                    ? 'Activate Free with Coupon'
                    : `Pay ₹${totalDue.toLocaleString('en-IN')}`}
                </Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      {/* Add-On Pack Confirmation Modal */}
      {showAddOnModal && selectedAddOnPack && (() => {
        const baseSubtotal = selectedAddOnPack.priceInr;
        const discountInr = addOnCouponQuote?.discountInr || 0;
        const discountedSubtotal = addOnCouponQuote ? addOnCouponQuote.discountedSubtotalInr : baseSubtotal;
        const gst = addOnCouponQuote ? addOnCouponQuote.gstInr : Math.round(baseSubtotal * 0.18);
        const totalDue = addOnCouponQuote ? addOnCouponQuote.totalInr : baseSubtotal + gst;
        return (
          <Modal
            isOpen={showAddOnModal}
            onClose={() => {
              setAddOnCouponQuote(null);
              setShowAddOnModal(false);
            }}
            title={`Purchase ${selectedAddOnPack.name}`}
          >
            <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300">
              <p>
                Adds <strong className="text-slate-900 dark:text-white">{selectedAddOnPack.allowanceSummary}</strong> immediately to your active workspace cycle.
              </p>

              <CouponApplyBox
                tenantId={currentTenant.tenantId}
                purpose="ADDON_PACK"
                packId={selectedAddOnPack.packId}
                appliedQuote={addOnCouponQuote}
                onApply={setAddOnCouponQuote}
                disabled={processingPayment}
              />

              <div className="p-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Add-On Subtotal:</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                    ₹{baseSubtotal.toLocaleString('en-IN')}
                  </span>
                </div>
                {discountInr > 0 && addOnCouponQuote && (
                  <div className="flex justify-between text-[#137333] dark:text-[#81c995] font-medium">
                    <span>Coupon ({addOnCouponQuote.coupon.code}):</span>
                    <span className="font-mono tabular-nums">
                      -₹{discountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {discountInr > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Discounted Subtotal:</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                      ₹{discountedSubtotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">GST (18%):</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                    ₹{gst.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="border-t border-slate-200 dark:border-slate-700 pt-2 flex justify-between font-bold text-sm text-slate-900 dark:text-white">
                  <span>Total Due:</span>
                  <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    ₹{totalDue.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {actionError && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl">
                  {actionError}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <Button
                  variant="outline"
                  onClick={() => {
                    setAddOnCouponQuote(null);
                    setShowAddOnModal(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmAddOnPurchase}
                  disabled={processingPayment}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                >
                  {processingPayment
                    ? 'Processing...'
                    : totalDue === 0
                    ? 'Activate Pack Free'
                    : `Pay ₹${totalDue.toLocaleString('en-IN')} & Credit Pack`}
                </Button>
              </div>
            </div>
          </Modal>
        );
      })()}

      <ConfirmDialog
        isOpen={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={confirmCancelSubscription}
        title="Cancel Subscription"
        message="Are you sure you want to cancel your subscription at the end of the current billing period?"
        variant="danger"
        confirmLabel="Cancel Subscription"
      />
    </div>
  );
};
