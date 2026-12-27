/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * User Portal & Master Account Management Console
 * Alfa New Gen Platforms - Comprehensive Profile, Subscription, Credits & Statutory Governance Hub
 */

import React, { useState, useEffect } from 'react';
import {
  User,
  ShieldCheck,
  CreditCard,
  Coins,
  BookOpen,
  Send,
  Youtube,
  Scale,
  Download,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  ChevronRight,
  QrCode,
  Clock,
  Play,
  Wallet,
  Mail,
} from 'lucide-react';
import { BroadcastHistoryPanel } from '../../components/editorial/BroadcastHistoryPanel';
import { openBroadcastGuide } from '../../services/broadcastGuideService';
import { UserPortalService } from '../../services/userPortalService';
import { brandManagementService } from '../../services/brandManagementService';
import { authFetch } from '../../utils/authFetch';
import { MarketingConsentService } from '../../services/marketingConsentService';
import { EPaperCardPreview } from '../../components/editorial/EPaperCardPreview';
import { loadMediaBlob } from '../../utils/mediaBlobStore';
import { GoogleProfileOnboardingModal } from '../../components/auth/GoogleProfileOnboardingModal';
import { PublisherBillingPage } from '../finance/PublisherBillingPage';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { PlanCatalogService } from '../../services/planCatalogService';
import { InvoiceService } from '../../services/invoiceService';
import {
  fetchRazorpayConfig,
  openRazorpayCheckout,
  redeemFreeCouponOrder,
  type CouponQuote,
  type RazorpayClientConfig,
} from '../../services/payment/razorpayCheckoutClient';
import { CouponApplyBox } from '../../components/finance/CouponApplyBox';
import { AccountStatementPanel } from '../../components/finance/AccountStatementPanel';
import type { Invoice } from '../../types/billing';
import type {
  UserPortalProfile,
  UserPortalTabKey,
  DigitalEPaperItem,
  ReporterDispatchItem,
  YouTubeAutomationConfig,
} from '../../types/userPortal';
import { VOICE_ACTORS } from '../../types/youtube';

export type { UserPortalTabKey };

const VALID_PORTAL_TABS: UserPortalTabKey[] = [
  'profile',
  'plan',
  'credits',
  'paper',
  'reporter',
  'youtube',
  'broadcasts',
  'legal',
];

function resolvePortalTabFromUrl(fallback: UserPortalTabKey): UserPortalTabKey {
  const normalize = (tab: UserPortalTabKey): UserPortalTabKey =>
    tab === 'broadcasts' ? 'youtube' : tab;
  if (typeof window === 'undefined') return normalize(fallback);
  try {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab') as UserPortalTabKey | null;
    if (tabParam && VALID_PORTAL_TABS.includes(tabParam)) {
      return normalize(tabParam);
    }
  } catch {
    // Ignore malformed search query
  }
  return normalize(fallback);
}

interface UserPortalPageProps {
  initialTab?: UserPortalTabKey;
  onNavigate?: (path: string) => void;
}

export const UserPortalPage: React.FC<UserPortalPageProps> = ({ initialTab = 'profile', onNavigate }) => {
  const { user, person, firebaseUser, entitlement, hasPaidAccess, isPlatformAdmin, refreshEntitlement, deleteAccount } = useAuth();
  const { currentTenant } = useTenant();

  // Query param & prop tab sync
  const [activeTab, setActiveTab] = useState<UserPortalTabKey>(() => resolvePortalTabFromUrl(initialTab));

  useEffect(() => {
    const normalized = initialTab === 'broadcasts' ? 'youtube' : initialTab;
    setActiveTab(normalized);
    if (initialTab === 'broadcasts' && typeof window !== 'undefined') {
      window.setTimeout(() => {
        document.getElementById('broadcast-video-logs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  }, [initialTab]);

  // Master State
  const [profile, setProfile] = useState<UserPortalProfile>(UserPortalService.getProfile());
  const [papers, setPapers] = useState<DigitalEPaperItem[]>(UserPortalService.getDigitalEPapers());
  const [dispatches, setDispatches] = useState<ReporterDispatchItem[]>(UserPortalService.getReporterDispatches());
  const [youtubeConfig, setYoutubeConfig] = useState<YouTubeAutomationConfig>(UserPortalService.getYouTubeSettings());
  const [billingInvoices, setBillingInvoices] = useState<Invoice[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<RazorpayClientConfig | null>(null);

  // UI Modals & Actions
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] = useState(false);
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);
  const [requiresReauthMode, setRequiresReauthMode] = useState<'google' | 'password' | null>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [keepMarketingEmail, setKeepMarketingEmail] = useState(false);
  const [marketingSubscribed, setMarketingSubscribed] = useState(false);
  const [marketingLoading, setMarketingLoading] = useState(false);
  const [walletTopupInr, setWalletTopupInr] = useState<string>('499');
  const [walletCouponQuote, setWalletCouponQuote] = useState<CouponQuote | null>(null);
  const [walletCheckoutLoading, setWalletCheckoutLoading] = useState(false);
  const [walletCheckoutError, setWalletCheckoutError] = useState<string | null>(null);
  const [statementRefreshKey, setStatementRefreshKey] = useState(0);
  const [downloadingPaperId, setDownloadingPaperId] = useState<string | null>(null);
  const [runningNightlyQueue, setRunningNightlyQueue] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  const activePlanRecord = entitlement?.planId
    ? PlanCatalogService.getPlan(entitlement.planId)
    : undefined;
  const paygPlan = PlanCatalogService.getPlan('PAY_AS_YOU_GO');
  const displayPlanName = isPlatformAdmin
    ? 'Platform Admin (Unlimited)'
    : entitlement?.planId === 'BASIC' && entitlement?.status === 'TRIALING'
    ? 'Free Trial (2 Editions · 2 Videos)'
    : hasPaidAccess
    ? activePlanRecord?.name || entitlement?.planId || 'Active Plan'
    : 'Plan Activation Required';
  const verifiedWalletInr = entitlement?.walletBalanceInr ?? 0;

  // Sync with browser Back/Forward, programmatic navigation, and storage updates
  useEffect(() => {
    const syncFromUrl = () => {
      setActiveTab(resolvePortalTabFromUrl('profile'));
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('navigate', syncFromUrl);

    const unsub = UserPortalService.subscribe(() => {
      setProfile(UserPortalService.getProfile());
      setPapers(UserPortalService.getDigitalEPapers());
      setDispatches(UserPortalService.getReporterDispatches());
      setYoutubeConfig(UserPortalService.getYouTubeSettings());
    });

    fetchRazorpayConfig().then(setGatewayConfig);

    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('navigate', syncFromUrl);
      unsub();
    };
  }, []);

  // Reload user-scoped portal state & sync publication metadata + cloud archive whenever the user changes
  useEffect(() => {
    setProfile(UserPortalService.getProfile());
    setPapers(UserPortalService.getDigitalEPapers());
    setDispatches(UserPortalService.getReporterDispatches());
    setYoutubeConfig(UserPortalService.getYouTubeSettings());
    if (user?.uid) {
      void brandManagementService.syncAllBrandsToCloud(currentTenant?.tenantId);
      void UserPortalService.syncArchivesFromCloud(user.uid).then((synced) => {
        setPapers(synced);
      });
    }
  }, [user?.uid, currentTenant?.tenantId]);

  useEffect(() => {
    if (currentTenant?.tenantId) {
      setBillingInvoices(InvoiceService.getTenantInvoices(currentTenant.tenantId));
    }
  }, [currentTenant?.tenantId, entitlement]);

  useEffect(() => {
    const targetEmail = user?.email || profile.email;
    if (!targetEmail) return;
    let active = true;
    MarketingConsentService.getMarketingStatus(targetEmail)
      .then((res) => {
        if (active) setMarketingSubscribed(Boolean(res.consentGranted));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.email, profile.email]);

  const handleToggleMarketingSubscription = async () => {
    const targetEmail = user?.email || profile.email;
    if (!targetEmail) return;
    setMarketingLoading(true);
    try {
      const nextConsent = !marketingSubscribed;
      await MarketingConsentService.saveMarketingPreference({
        email: targetEmail,
        consentGranted: nextConsent,
        consentSource: 'user_portal',
      });
      setMarketingSubscribed(nextConsent);
      showNotification(
        nextConsent
          ? 'Email updates preference enabled. You can unsubscribe anytime.'
          : 'You have been unsubscribed from product update emails.'
      );
    } catch {
      showNotification('Unable to update email preferences right now.');
    } finally {
      setMarketingLoading(false);
    }
  };

  const handleSelectTab = (tabId: UserPortalTabKey) => {
    setActiveTab(tabId);
    const nextUrl = tabId === 'profile' ? '/user/portal' : `/user/portal?tab=${tabId}`;
    if (onNavigate) {
      onNavigate(nextUrl);
    } else if (typeof window !== 'undefined') {
      try {
        window.history.pushState({ path: nextUrl }, '', nextUrl);
      } catch {
        // Ignore sandboxed history errors
      }
    }
  };

  const handleVerifiedWalletTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountInr = Math.round(Number(walletTopupInr));
    if (!Number.isFinite(amountInr) || amountInr < 499) {
      setWalletCheckoutError('Minimum Pay As You Go wallet top-up is ₹499 (+ 18% GST).');
      return;
    }

    setWalletCheckoutLoading(true);
    setWalletCheckoutError(null);
    try {
      const tenantId = currentTenant?.tenantId || (user?.uid ? `tenant_${user.uid}` : 'default_tenant');
      const appliedCode = walletCouponQuote?.coupon.code;

      if (walletCouponQuote?.isFreeFullDiscount) {
        await redeemFreeCouponOrder({
          code: walletCouponQuote.coupon.code,
          tenantId,
          purpose: 'WALLET_TOPUP',
          amountInr,
        });
        const now = new Date();
        const periodEnd = new Date(now.getTime() + 365 * 86400 * 1000);
        const inv = InvoiceService.createInvoice({
          tenantId,
          subscriptionId: `sub_${tenantId}`,
          provider: 'RAZORPAY',
          planId: 'PAY_AS_YOU_GO',
          planName: `Prepaid Wallet Recharge (Coupon ${walletCouponQuote.coupon.code})`,
          amount: 0,
          currency: 'INR',
          billingPeriodStart: now.toISOString(),
          billingPeriodEnd: periodEnd.toISOString(),
        });
        InvoiceService.markInvoicePaid(tenantId, inv.invoiceId, now.toISOString());
        setBillingInvoices(InvoiceService.getTenantInvoices(tenantId));
        await refreshEntitlement();
        setStatementRefreshKey((k) => k + 1);
        setWalletCouponQuote(null);
        showNotification(`₹${amountInr.toLocaleString('en-IN')} prepaid wallet credit activated via 100% coupon ${walletCouponQuote.coupon.code}.`);
        return;
      }

      const result = await openRazorpayCheckout({
        amountInr,
        currency: 'INR',
        tenantId,
        purpose: 'WALLET_TOPUP',
        couponCode: appliedCode,
        description: `Pay As You Go Prepaid Wallet Recharge (₹${amountInr} + 18% GST)`,
        customerName: user?.displayName || profile.displayName || 'Publisher',
        customerEmail: user?.email || profile.email || undefined,
        notes: {
          source: 'user_portal_wallet',
          tenantId,
          ...(appliedCode ? { couponCode: appliedCode } : {}),
        },
      });

      const now = new Date();
      const periodEnd = new Date(now.getTime() + 365 * 86400 * 1000);
      const effectiveSubtotal = walletCouponQuote ? walletCouponQuote.discountedSubtotalInr : amountInr;
      const inv = InvoiceService.createInvoice({
        tenantId,
        subscriptionId: `sub_${tenantId}`,
        provider: 'RAZORPAY',
        planId: 'PAY_AS_YOU_GO',
        planName: appliedCode ? `Prepaid Wallet Recharge (Coupon ${appliedCode})` : 'Prepaid Wallet Recharge',
        amount: effectiveSubtotal,
        currency: result.currency || 'INR',
        billingPeriodStart: now.toISOString(),
        billingPeriodEnd: periodEnd.toISOString(),
      });
      InvoiceService.markInvoicePaid(tenantId, inv.invoiceId, now.toISOString());
      setBillingInvoices(InvoiceService.getTenantInvoices(tenantId));

      await refreshEntitlement();
      setStatementRefreshKey((k) => k + 1);
      setWalletCouponQuote(null);
      showNotification(`₹${amountInr.toLocaleString('en-IN')} prepaid wallet credit verified via Razorpay (Payment ID: ${result.paymentId}).`);
    } catch (err: any) {
      setWalletCheckoutError(err?.message || 'Razorpay wallet recharge did not complete.');
    } finally {
      setWalletCheckoutLoading(false);
    }
  };

  const showNotification = (msg: string) => {
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(null), 4000);
  };

  const formatArchiveDateLabel = (dateStr?: string) => {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : dateStr || '';
  };

  const formatArchiveSavedTime = (iso?: string) => {
    if (!iso) return '';
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return '';
    }
  };

  const buildArchiveFileName = (p: DigitalEPaperItem) => {
    const base = (p.editionTitle || 'saved-edition')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '-')
      .trim();
    return `${base || 'saved-edition'}.pdf`;
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  };

  const openArchivedPaper = (p: DigitalEPaperItem, autoDownload = false) => {
    if (typeof window !== 'undefined') {
      try {
        if (p.editionId) {
          window.localStorage.setItem('newspress_active_edition_id_v1', p.editionId);
        }
        window.localStorage.setItem(
          'newspress_open_archive_paper_v1',
          JSON.stringify({
            id: p.id,
            editionId: p.editionId || '',
            brandId: p.brandId || '',
            editionDate: p.editionDate || '',
            editionTitle: p.editionTitle || '',
            pdfDownloadUrl: UserPortalService.isValidSavedPdfUrl(p.pdfDownloadUrl) ? p.pdfDownloadUrl : '',
            pdfBlobKey: p.pdfBlobKey || '',
            pageCount: p.pageCount || 4,
            storyCount: p.storyCount || 0,
            sizeKb: p.sizeKb || 0,
            generatedAt: p.generatedAt || '',
            autoDownload,
          })
        );
      } catch {
        // Ignore storage quota or sandbox errors
      }
    }
    if (onNavigate) {
      onNavigate('/newspaper/print-edition');
    } else if (typeof window !== 'undefined') {
      window.location.assign('/newspaper/print-edition');
    }
  };

  const downloadArchivedPaperPdf = async (p: DigitalEPaperItem) => {
    if (downloadingPaperId) return;
    setDownloadingPaperId(p.id);
    const fileName = buildArchiveFileName(p);
    try {
      // 1. Check local IndexedDB backup for the exact saved PDF first (instant, zero network)
      const candidateKeys = [
        p.pdfBlobKey,
        p.brandId && p.editionDate ? `edition_pdf_${p.brandId}__${p.editionDate}` : '',
        p.editionId ? `edition_pdf_${p.editionId}` : '',
      ].filter(Boolean) as string[];

      for (const key of candidateKeys) {
        const blob = await loadMediaBlob(key);
        if (blob && blob.size > 0) {
          triggerBlobDownload(blob, fileName);
          showNotification(`Downloaded saved ${formatArchiveDateLabel(p.editionDate)} PDF.`);
          return;
        }
      }

      // 2. Download directly from the saved Firebase Storage PDF URL
      if (UserPortalService.isValidSavedPdfUrl(p.pdfDownloadUrl)) {
        const remoteUrl = p.pdfDownloadUrl!.trim();
        try {
          const resp = await fetch(remoteUrl);
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.size > 0) {
              triggerBlobDownload(blob, fileName);
              showNotification(`Downloaded saved ${formatArchiveDateLabel(p.editionDate)} PDF.`);
              return;
            }
          }
        } catch {
          // CORS fallback: open direct saved PDF link in a new tab/download anchor
          const link = document.createElement('a');
          link.href = remoteUrl;
          link.download = fileName;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          link.remove();
          showNotification(`Opening saved ${formatArchiveDateLabel(p.editionDate)} PDF file.`);
          return;
        }
      }

      // 3. No saved PDF file exists for this legacy archive record — open its date view without silently regenerating
      showNotification(
        `No saved PDF file attached for ${formatArchiveDateLabel(p.editionDate)}. Opening archive view for that date.`
      );
      openArchivedPaper(p, false);
    } finally {
      setDownloadingPaperId(null);
    }
  };

  const handleRunNightlyQueue = async () => {
    if (runningNightlyQueue || !isPlatformAdmin) return;
    setRunningNightlyQueue(true);
    try {
      const resp = await authFetch('/api/admin/nightly-epaper-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        showNotification(data?.error || 'Unable to start the nightly queue right now.');
        return;
      }
      const workerInfo = data.targetConcurrency
        ? ` · ${data.targetConcurrency} parallel worker${data.targetConcurrency > 1 ? 's' : ''}`
        : '';
      const etaInfo = data.estimatedFinishIst ? ` · Est. finish ${data.estimatedFinishIst} IST` : '';
      showNotification(
        `Nightly queue started for ${data.dateKey || 'today'}: ${data.enqueued ?? 0} queued${workerInfo}${etaInfo}.`
      );
      if (user?.uid) {
        const refreshed = await UserPortalService.syncArchivesFromCloud(user.uid);
        setPapers(refreshed);
      }
    } catch {
      showNotification('Unable to connect to the nightly queue service.');
    } finally {
      setRunningNightlyQueue(false);
    }
  };

  const tabs = [
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    { id: 'plan', label: 'Plan', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'credits', label: 'Credits', icon: <Coins className="w-4 h-4" /> },
    { id: 'paper', label: 'ePaper', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'reporter', label: 'Reporter', icon: <Send className="w-4 h-4" /> },
    { id: 'youtube', label: 'Broadcast', icon: <Youtube className="w-4 h-4" /> },
    { id: 'legal', label: 'Legal', icon: <Scale className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-10">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-[#202124] dark:text-[#f8f9fa] tracking-tight">
            Account &amp; Wallet
          </h1>
          <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 truncate">
            {profile.displayName || user?.displayName || user?.email || 'Publisher Account'} · {displayPlanName}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOnboardingModalOpen(true)}
          className="min-h-[40px] sm:min-h-[38px] px-4 rounded-xl bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] text-[#202124] dark:text-[#e8eaed] text-xs font-medium hover:bg-[#f8f9fa] dark:hover:bg-[#2f3136] cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <User className="w-3.5 h-3.5" />
          <span>Edit Profile</span>
        </button>
      </div>

      {/* Global Notification Banner */}
      {actionSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] min-w-0">
          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Profile</div>
          <div className="text-sm font-semibold text-[#202124] dark:text-white truncate mt-1">
            {profile.displayName || user?.displayName || user?.email || 'Publisher'}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] min-w-0">
          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Plan</div>
          <div className="text-sm font-semibold text-[#202124] dark:text-white truncate mt-1">
            {displayPlanName}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] min-w-0">
          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Prepaid Wallet</div>
          <div className="text-sm font-semibold text-[#1a73e8] dark:text-[#8ab4f8] font-mono tabular-nums mt-1">
            ₹{verifiedWalletInr.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] min-w-0">
          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">Broadcast</div>
          <div className="text-sm font-semibold text-[#202124] dark:text-white truncate mt-1">
            {youtubeConfig.isConnected ? 'Connected' : 'Not Connected'}
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="border-b border-[#e0e3e7] dark:border-[#3c4043]">
        <nav className="flex items-center gap-1 overflow-x-auto scrollbar-none -mb-px">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id as UserPortalTabKey)}
                className={`min-h-[44px] flex items-center gap-2 px-3.5 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8]'
                    : 'border-transparent text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* =========================================================================
         TAB 1: USER PROFILE & KYC DETAILS
         ========================================================================= */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: User Card & Digital Press Pass */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm text-center relative overflow-hidden">
              <div className="w-20 h-20 rounded-full mx-auto overflow-hidden border-4 border-blue-500/20 shadow-md mb-3">
                <img src={profile.photoURL} alt={profile.displayName} className="w-full h-full object-cover" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{profile.displayName}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{profile.email}</p>
              <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-xs font-semibold uppercase">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{profile.role.toUpperCase()} • VERIFIED</span>
              </div>

              {/* Digital Press ID Card Preview (Accreditation) */}
              <div className="mt-6 p-4 rounded-2xl bg-linear-to-br from-[#202124] via-[#2b2d30] to-[#174ea6] text-white text-left shadow-lg border border-slate-700 space-y-3 relative">
                <div className="flex items-center justify-between border-b border-white/20 pb-2">
                  <div className="text-[10px] font-mono tracking-widest text-blue-300 uppercase">
                    ALFA NEW GEN PLATFORMS • PRESS PASS
                  </div>
                  <QrCode className="w-4 h-4 text-blue-300" />
                </div>
                <div className="flex items-center gap-3">
                  <img src={profile.photoURL} alt="ID" className="w-12 h-12 rounded-xl object-cover border border-white/30" />
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-white truncate">{profile.displayName}</div>
                    <div className="text-[10px] text-blue-200">Accredited Field Journalist</div>
                    <div className="text-[10px] font-mono text-slate-300 mt-0.5">ID: {profile.pressAccreditationId || 'TS-PRESS-8942'}</div>
                  </div>
                </div>
                <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-slate-300">
                  <span>BUREAU: {profile.district.toUpperCase()}</span>
                  <span className="text-emerald-400 font-semibold">VALID 2026-2027</span>
                </div>
              </div>
            </div>

            {/* Email Updates & Marketing Preferences */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white uppercase">
                  <Mail className="w-4 h-4 text-[#1a73e8]" />
                  <span>Email Preferences</span>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    marketingSubscribed
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {marketingSubscribed ? 'Subscribed' : 'Not Subscribed'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Receive optional product updates, feature announcements, and special offers via email. You can opt out anytime.
              </p>
              <button
                type="button"
                disabled={marketingLoading}
                onClick={handleToggleMarketingSubscription}
                className={`w-full py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                  marketingSubscribed
                    ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    : 'bg-[#1a73e8] hover:bg-[#1557b0] text-white'
                }`}
              >
                {marketingLoading
                  ? 'Updating...'
                  : marketingSubscribed
                  ? 'Unsubscribe from Updates'
                  : 'Subscribe to Email Updates'}
              </button>
            </div>

            {/* Google Play Store Account Deletion Box */}
            <div className="bg-red-50/60 dark:bg-red-950/20 rounded-2xl border border-red-200 dark:border-red-900/40 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-400 uppercase">
                <Trash2 className="w-4 h-4" />
                <span>Google Play Policy: Account Deletion</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Under Google Play Developer Policies and DPDP Act 2023, you can permanently request complete deletion of your account and personal data.
              </p>
              <button
                onClick={() => {
                  setDeleteAccountError(null);
                  setRequiresReauthMode(null);
                  setReauthPassword('');
                  setKeepMarketingEmail(false);
                  setIsDeleteAccountModalOpen(true);
                }}
                className="w-full py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                Delete Account &amp; Personal Data
              </button>
            </div>
          </div>

          {/* Right: Full Verified Profile Metadata */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-sm space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Verified Profile &amp; KYC Information
                </h3>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold">
                  KYC Verified
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Legal Full Name</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{profile.displayName}</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Verified Google Email</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 font-mono">{profile.email}</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Mobile Number</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 font-mono">
                    {user?.phoneNumber || person?.phone || profile.phoneNumber || 'Not added yet'}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Role &amp; Permissions</div>
                  <div className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5 capitalize">{profile.role}</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Location &amp; Bureau (Optional)</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {[profile.mandalOrCity, profile.district, profile.state].filter(Boolean).join(', ') || 'Not added yet'}
                    {profile.pincode ? ` - ${profile.pincode}` : ''}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Settlement UPI VPA (Optional)</div>
                  <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                    {profile.upiId || 'Not added yet'}
                  </div>
                </div>
              </div>

              {/* Legal Consent Audit Stamp */}
              <div className="p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-blue-400 uppercase">
                  <Scale className="w-4 h-4" />
                  <span>Legal Consent &amp; Safe Harbor Audit</span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <div>Accepted Version: <strong className="text-slate-900 dark:text-white">{profile.agreementsVersion || 'YouPress-v3.0-2026'}</strong></div>
                  <div>
                    Audit Timestamp:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {profile.agreementsAcceptedAt && !Number.isNaN(Date.parse(profile.agreementsAcceptedAt))
                        ? new Date(profile.agreementsAcceptedAt).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
                        : 'Pending'}
                    </strong>
                  </div>
                  <div className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>IT Act Section 79 Safe Harbor, DPDP Act 2023, and Google/YouTube Limited Use terms confirmed.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
         TAB 2: USER PLAN & SUBSCRIPTION (UNIFIED AUTHORITATIVE COMMERCIAL CATALOG)
         ========================================================================= */}
      {activeTab === 'plan' && (
        <PublisherBillingPage embedded />
      )}

      {/* =========================================================================
         TAB 3: PREPAID WALLET & METERED USAGE (PAY AS YOU GO)
         ========================================================================= */}
      {activeTab === 'credits' && (
        <div className="space-y-6">
          {gatewayConfig && !gatewayConfig.configured && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Online Razorpay wallet recharge requires valid <code className="font-mono font-semibold">RAZORPAY_KEY_ID</code> and{' '}
                <code className="font-mono font-semibold">RAZORPAY_KEY_SECRET</code> configured on the server.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Verified Prepaid Wallet Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Verified Prepaid Wallet
                  </span>
                  <Wallet className="w-5 h-5 text-[#1a73e8] dark:text-blue-400" />
                </div>
                <div className="text-3xl font-bold text-slate-900 dark:text-white mt-2 font-mono tabular-nums">
                  ₹{verifiedWalletInr.toLocaleString('en-IN')}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isPlatformAdmin
                    ? 'Platform Administrator · Unlimited workspace allowance'
                    : hasPaidAccess
                    ? `Active Plan: ${displayPlanName}`
                    : 'Minimum ₹499 (+ 18% GST) wallet recharge unlocks Pay As You Go'}
                </p>
              </div>

              <form onSubmit={handleVerifiedWalletTopUp} className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label htmlFor="portal-wallet-amount" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Top-Up Amount (INR, excl. 18% GST)
                  </label>
                  <input
                    id="portal-wallet-amount"
                    type="number"
                    min={499}
                    step={1}
                    value={walletTopupInr}
                    onChange={(e) => {
                      setWalletTopupInr(e.target.value);
                      setWalletCouponQuote(null);
                      setWalletCheckoutError(null);
                    }}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
                    required
                  />
                  <div className="flex items-center gap-1.5 mt-2">
                    {[499, 1000, 2500].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setWalletTopupInr(String(preset));
                          setWalletCouponQuote(null);
                          setWalletCheckoutError(null);
                        }}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          Number(walletTopupInr) === preset
                            ? 'bg-[#1a73e8] text-white border-[#1a73e8]'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        ₹{preset}
                      </button>
                    ))}
                  </div>
                </div>

                <CouponApplyBox
                  tenantId={currentTenant?.tenantId || (user?.uid ? `tenant_${user.uid}` : 'default_tenant')}
                  purpose="WALLET_TOPUP"
                  amountInr={Math.max(499, Math.round(Number(walletTopupInr) || 499))}
                  appliedQuote={walletCouponQuote}
                  onApply={setWalletCouponQuote}
                  disabled={walletCheckoutLoading}
                />

                {walletCheckoutError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">{walletCheckoutError}</p>
                )}

                <button
                  type="submit"
                  disabled={walletCheckoutLoading}
                  className="w-full min-h-[40px] px-4 py-2 bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
                >
                  {walletCheckoutLoading
                    ? 'Processing...'
                    : walletCouponQuote?.isFreeFullDiscount
                    ? `Activate ₹${Math.max(499, Number(walletTopupInr) || 499).toLocaleString('en-IN')} Credit Free`
                    : walletCouponQuote
                    ? `Pay ₹${walletCouponQuote.totalInr.toLocaleString('en-IN')} incl. GST (Saved ₹${walletCouponQuote.discountInr.toLocaleString('en-IN')})`
                    : `Pay ₹${Math.round(Math.max(499, Number(walletTopupInr) || 499) * 1.18).toLocaleString('en-IN')} incl. GST`}
                </button>
              </form>
            </div>

            {/* Official Pay As You Go Metered Rate Card */}
            <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      Pay As You Go Metered Rates
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Zero fixed monthly rental. Wallet balance is deducted only when you generate output.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('plan')}
                    className="text-xs font-semibold text-[#1a73e8] dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap self-start sm:self-auto"
                  >
                    Compare Monthly Plans →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Newspaper Print Edition</div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1.5">
                      ₹{paygPlan?.meteredRates?.editionInr ?? 79}
                      <span className="text-xs font-sans font-normal text-slate-500"> / edition</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Compiled press-ready print PDF &amp; digital ePaper.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-300">1080p YouTube Bulletin</div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1.5">
                      ₹{paygPlan?.meteredRates?.videoInr ?? 39}
                      <span className="text-xs font-sans font-normal text-slate-500"> / video</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Full HD broadcast news video with 24kHz studio audio.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-300">Editorial Desk Operation</div>
                    <div className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-1.5">
                      ₹{paygPlan?.meteredRates?.editorialOpInr ?? 3}
                      <span className="text-xs font-sans font-normal text-slate-500"> / op</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                      Headline desk, story copy-fitting &amp; language desk.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>All recharges are verified server-side via Razorpay HMAC signature.</span>
                <span className="font-mono tabular-nums">Min Top-Up: ₹499 + 18% GST</span>
              </div>
            </div>
          </div>

          {/* Live Account Statement & Wallet Ledger */}
          <AccountStatementPanel refreshKey={statementRefreshKey} />

          {/* Verified Payment & Invoice Ledger (Local GST Invoices) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Verified Payment &amp; Recharge History
            </h3>
            {billingInvoices.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No verified payments recorded yet. Use the Razorpay recharge form above or select a commercial plan in the Plan tab.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="pb-3 font-semibold">Invoice #</th>
                      <th className="pb-3 font-semibold">Description</th>
                      <th className="pb-3 font-semibold text-right">Subtotal</th>
                      <th className="pb-3 font-semibold text-right">GST (18%)</th>
                      <th className="pb-3 font-semibold text-right">Total Paid</th>
                      <th className="pb-3 font-semibold text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {billingInvoices.map((inv) => (
                      <tr key={inv.invoiceId} className="text-slate-700 dark:text-slate-300">
                        <td className="py-3 font-mono font-medium text-slate-900 dark:text-white">{inv.invoiceNumber}</td>
                        <td className="py-3">{inv.lineItems?.[0]?.description || 'Workspace Billing'}</td>
                        <td className="py-3 font-mono tabular-nums text-right">₹{inv.subtotal.toLocaleString('en-IN')}</td>
                        <td className="py-3 font-mono tabular-nums text-right text-slate-500">₹{inv.tax.toLocaleString('en-IN')}</td>
                        <td className="py-3 font-mono tabular-nums font-semibold text-right text-slate-900 dark:text-white">
                          ₹{inv.total.toLocaleString('en-IN')}
                        </td>
                        <td className="py-3 font-mono tabular-nums text-right text-slate-500">
                          {new Date(inv.issuedAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
         TAB 4: MY EPAPER & DIGITAL EDITIONS
         ========================================================================= */}
      {activeTab === 'paper' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Generated ePaper &amp; PDF Archive (Last 30 Days)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Date-wise archive of your last {papers.length} generated newspaper PDFs (up to 30 most recent). Scheduled editions are queued sequentially after 12:05 AM IST.
              </p>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              {isPlatformAdmin && (
                <button
                  type="button"
                  onClick={() => { void handleRunNightlyQueue(); }}
                  disabled={runningNightlyQueue}
                  className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{runningNightlyQueue ? 'Queueing...' : 'Run Nightly Queue'}</span>
                </button>
              )}
              <button
                onClick={() => onNavigate ? onNavigate('/newspaper/print-edition') : window.location.assign('/newspaper/print-edition')}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Open Print Edition</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {papers.map((p) => {
              const hasSavedFile = Boolean(
                UserPortalService.isValidSavedPdfUrl(p.pdfDownloadUrl) || p.pdfBlobKey
              );
              const savedTimestamp = formatArchiveSavedTime(p.generatedAt);
              const isDownloading = downloadingPaperId === p.id;

              return (
                <div
                  key={p.id}
                  className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="h-52 overflow-hidden relative group bg-[#f7f4ec] dark:bg-[#1e1f23] border-b border-slate-100 dark:border-slate-800">
                      <EPaperCardPreview paper={p} />
                      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-900/85 backdrop-blur-md text-white text-[10px] font-bold shadow-sm">
                        {formatArchiveDateLabel(p.editionDate)}
                      </div>
                      {hasSavedFile ? (
                        <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Saved PDF
                        </div>
                      ) : (
                        <div className="absolute top-3 right-3 px-2 py-0.5 rounded-full bg-slate-700/90 text-white text-[10px] font-semibold flex items-center gap-1">
                          <Clock className="w-3 h-3" /> No PDF File
                        </div>
                      )}
                    </div>

                    <div className="p-5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wide">
                        <span>{p.source === 'nightly_auto' ? 'Nightly Edition' : (p.frequency || 'Daily')}</span>
                        <span>{formatArchiveDateLabel(p.editionDate)}</span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">{p.editionTitle}</h4>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>Language: <strong>{p.language.toUpperCase()}</strong></span>
                        <span>Pages: <strong>{p.pageCount} Pages</strong></span>
                      </div>
                      {savedTimestamp && (
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {hasSavedFile ? `Saved: ${savedTimestamp}` : `Logged: ${savedTimestamp}`}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-5 pt-0 border-t border-slate-100 dark:border-slate-800/80 flex gap-2">
                    <button
                      onClick={() => openArchivedPaper(p, false)}
                      className="flex-1 py-2 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-bold hover:bg-blue-100 cursor-pointer text-center"
                    >
                      Open Edition
                    </button>
                    <button
                      onClick={() => { void downloadArchivedPaperPdf(p); }}
                      disabled={isDownloading}
                      className="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                      title={hasSavedFile ? 'Download saved PDF for this date' : 'Open archive view for this date'}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isDownloading ? 'Saving...' : 'PDF'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =========================================================================
         TAB 5: AS REPORTER & NEWS DISPATCH DESK
         ========================================================================= */}
      {activeTab === 'reporter' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Reporter Desk &amp; Wire Royalties
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit on-ground news dispatches. Direct automated UPI royalties are settled instantly upon publication.
              </p>
            </div>
            <button
              onClick={() => setIsDispatchModalOpen(true)}
              className="px-4 py-2.5 bg-[#1a73e8] hover:bg-[#1557b0] text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-2 shrink-0 shadow-md"
            >
              <Send className="w-4 h-4" />
              <span>Submit News Dispatch</span>
            </button>
          </div>

          {/* Submissions Table / List */}
          <div className="space-y-4">
            {dispatches.map((disp) => (
              <div
                key={disp.id}
                className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2 max-w-2xl">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                      {disp.category}
                    </span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-500 font-medium">{disp.district} ({disp.mandal})</span>
                    <span className="text-slate-400">•</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold font-mono">
                      {disp.originalityScore}% Originality
                    </span>
                  </div>

                  <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {disp.headline}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {disp.bodyText}
                  </p>

                  {disp.reviewRemarks && (
                    <div className="text-[11px] text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/20 p-2 rounded-xl">
                      <strong>Editorial Remarks: </strong>{disp.reviewRemarks}
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-end gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                      disp.status === 'published_print'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : disp.status === 'approved'
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {disp.status.replace('_', ' ')}
                  </span>

                  <div className="text-right">
                    <div className="text-xs text-slate-500">Royalty Reward</div>
                    <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                      ₹{disp.royaltyEarnedINR}
                    </div>
                  </div>

                  {disp.isRoyaltyPaid ? (
                    <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Paid via UPI
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-600 font-semibold flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Pending Review
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =========================================================================
         TAB 6: YOUTUBE SETTINGS & VIDEO STUDIO
         ========================================================================= */}
      {activeTab === 'youtube' && (
        <div className="space-y-6">
          {/* YouTube Account Connection Card */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-md">
                <Youtube className="w-8 h-8" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{youtubeConfig.channelTitle}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    Connected
                  </span>
                </div>
                <div className="text-xs text-slate-500 font-mono">{youtubeConfig.channelHandle} • {youtubeConfig.subscriberCount?.toLocaleString()} subscribers</div>
                <div className="text-[11px] text-slate-400 mt-1">Authorized with Google OAuth 2.0</div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => onNavigate ? onNavigate('/newsroom/youtube-studio') : window.location.assign('/newsroom/youtube-studio')}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Open YouTube News Studio</span>
              </button>
            </div>
          </div>

          {/* Broadcast Studio Preferences */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-sm space-y-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Broadcast Studio Preferences
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  News Anchor Voice (Broadcast Studio)
                </label>
                <select
                  value={youtubeConfig.preferredVoice}
                  onChange={(e) => {
                    const updated = { ...youtubeConfig, preferredVoice: e.target.value };
                    setYoutubeConfig(updated);
                    UserPortalService.saveYouTubeSettings(updated);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {VOICE_ACTORS.map((actor) => (
                    <option key={actor.id} value={actor.googleOriginalVoice}>
                      {actor.name} ({actor.roleTitle})
                    </option>
                  ))}
                  {youtubeConfig.preferredVoice === 'Aoede' && (
                    <option value="Aoede">Meera Nair (Broadcast Bulletin Anchor)</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Broadcast Presentation Style
                </label>
                <select
                  value={youtubeConfig.newsStyle}
                  onChange={(e) => {
                    const updated = { ...youtubeConfig, newsStyle: e.target.value as any };
                    setYoutubeConfig(updated);
                    UserPortalService.saveYouTubeSettings(updated);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="emotional_breaking">Emotional Breaking News</option>
                  <option value="dramatic_primetime">Dramatic Primetime Debate</option>
                  <option value="urgent_investigative">Investigative Special Report</option>
                  <option value="speed_bulletin">Speed News Bulletin</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Scrolling Ticker Speed
                </label>
                <select
                  value={youtubeConfig.scrollingTickerSpeed}
                  onChange={(e) => {
                    const updated = { ...youtubeConfig, scrollingTickerSpeed: e.target.value as any };
                    setYoutubeConfig(updated);
                    UserPortalService.saveYouTubeSettings(updated);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="normal">Normal Speed</option>
                  <option value="fast">Fast Speed</option>
                  <option value="slow">Slow Speed</option>
                </select>
              </div>
            </div>

            {/* YouTube Safe Harbor Compliance Card */}
            <div className="p-4 rounded-2xl bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-red-700 dark:text-red-400 uppercase">
                <ShieldCheck className="w-4 h-4" />
                <span>YouTube Safe Harbor &amp; Copyright Protection</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                Automatically appends the statutory intermediary safe harbor disclaimer into your YouTube video descriptions to protect against copyright claims and disputes.
              </p>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={youtubeConfig.autoInsertCopyrightDisclaimer}
                  onChange={(e) => {
                    const updated = { ...youtubeConfig, autoInsertCopyrightDisclaimer: e.target.checked };
                    setYoutubeConfig(updated);
                    UserPortalService.saveYouTubeSettings(updated);
                    showNotification('Safe Harbor disclaimer preference updated successfully');
                  }}
                  className="rounded text-red-600 focus:ring-red-500"
                />
                <span>Automatically append statutory safe harbor disclaimer to all video descriptions</span>
              </label>
            </div>
          </div>
          {/* Broadcast Video Logs & History (integrated directly under Broadcast) */}
          <div id="broadcast-video-logs" className="space-y-4 pt-2 scroll-mt-20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Video Logs
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recent broadcasts published from your Television News Studio.
                </p>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  How to publish news in Broadcast Studio
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  16:9 Full Walkthrough &amp; 9:16 Short · Telugu narration · English captions · Indian language audio
                </div>
              </div>
              <button
                type="button"
                onClick={() => openBroadcastGuide({ format: '16:9', language: 'te' })}
                className="min-h-[38px] px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                <span>Watch Guide</span>
              </button>
            </div>
            <BroadcastHistoryPanel
              tenantId={currentTenant?.tenantId}
              onCreateNew={() => onNavigate?.('/newsroom/youtube-studio')}
            />
          </div>
        </div>
      )}

      {/* =========================================================================
         TAB 8: LEGAL & POLICIES HUB
         ========================================================================= */}
      {activeTab === 'legal' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Statutory Governance &amp; Policies Hub
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Review our statutory compliance documents under Indian IT laws, DPDP Act 2023, and Google/YouTube developer rules:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Terms of Service',
                sub: 'IT Act Sec 79 & Safe Harbor Protection',
                path: '/terms',
              },
              {
                title: 'Liability & Refund Protection',
                sub: 'Damage Cap ₹0/fees & Zero Loss Indemnity',
                path: '/legal',
              },
              {
                title: 'Digital Privacy Policy (DPDP Act 2023)',
                sub: 'Personal Data Protection & MeitY Cloud',
                path: '/privacy',
              },
              {
                title: 'Google & YouTube Policies',
                sub: 'Google API Limited Use & Community Rules',
                path: '/legal',
              },
              {
                title: 'Google Play Store Policy',
                sub: 'User Data Transparency & Account Deletion',
                path: '/legal',
              },
              {
                title: 'Grievance Redressal Mechanism',
                sub: 'Rule 11 IT Rules 2021 Redressal',
                path: '/grievance',
              },
            ].map((p, idx) => (
              <div
                key={idx}
                onClick={() => onNavigate ? onNavigate(p.path) : window.location.assign(p.path)}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 bg-slate-50/50 dark:bg-slate-800/30 transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-blue-600 transition-colors">
                    {p.title}
                  </h4>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{p.sub}</p>
              </div>
            ))}
          </div>
        </div>
      )}


      {/* =========================================================================
         MODAL 2: SUBMIT FIELD NEWS DISPATCH
         ========================================================================= */}
      {isDispatchModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-xl shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1a73e8] dark:text-[#8ab4f8] uppercase">
                <Send className="w-4 h-4" />
                <span>Submit Field News Dispatch</span>
              </div>
              <button onClick={() => setIsDispatchModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.target as HTMLFormElement;
                const headline = (form.elements.namedItem('headline') as HTMLInputElement).value;
                const category = (form.elements.namedItem('category') as HTMLSelectElement).value;
                const bodyText = (form.elements.namedItem('bodyText') as HTMLTextAreaElement).value;

                UserPortalService.submitDispatch({
                  headline,
                  headlineTe: headline,
                  category,
                  district: profile.district,
                  mandal: profile.mandalOrCity,
                  bodyText,
                  originalityScore: Math.floor(Math.random() * 10) + 90,
                  photos: ['https://images.unsplash.com/photo-1586771107445-d3ca888129ff?w=600&auto=format&fit=crop&q=80'],
                  royaltyEarnedINR: 500,
                });

                setIsDispatchModalOpen(false);
                showNotification('News dispatch submitted successfully! Royalty will be released upon editorial review.');
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Headline *</label>
                <input
                  name="headline"
                  required
                  placeholder="Enter news dispatch headline..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Category</label>
                  <select name="category" className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white">
                    <option value="Politics">Politics</option>
                    <option value="Development">Development &amp; Transport</option>
                    <option value="Agriculture">Agriculture</option>
                    <option value="Crime">Crime &amp; Judicial</option>
                    <option value="Entertainment">Entertainment</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">District / Bureau</label>
                  <input readOnly value={`${profile.district} (${profile.mandalOrCity})`} className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium" />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 uppercase mb-1">Story Details *</label>
                <textarea
                  name="bodyText"
                  rows={4}
                  required
                  placeholder="Enter event details, timestamp, official statements, and facts..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 text-[#174ea6] dark:text-blue-300 text-[11px] leading-relaxed border border-[#d2e3fc] dark:border-blue-900/40">
                Only factual dispatches with verified sources and high originality are approved for broadsheet ePaper publication.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsDispatchModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#1a73e8] hover:bg-[#1557b0] text-white rounded-xl font-bold cursor-pointer transition-colors shadow-xs"
                >
                  Submit Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
         MODAL 3: ACCOUNT DELETION CONFIRMATION (GOOGLE PLAY POLICY)
         ========================================================================= */}
      {isDeleteAccountModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-2.5 text-red-600 font-bold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Confirm Permanent Account Deletion</span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Permanently deleting your account will immediately erase your user account, profile, press credentials, credit wallet balance, workspace records, and all stored YouTube API data (tokens, channel metadata, and cached broadcast records). Deleting data in YouPress does not affect or delete videos or data stored on YouTube. This action cannot be undone.
            </p>

            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={keepMarketingEmail}
                onChange={(e) => setKeepMarketingEmail(e.target.checked)}
                disabled={isDeletingAccount}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="leading-relaxed">
                Optional: Keep only my email address for future product updates and offers after my account is erased (all other personal data is deleted; unsubscribe anytime).
              </span>
            </label>

            {deleteAccountError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                {deleteAccountError}
              </div>
            )}

            {requiresReauthMode && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-3">
                <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Security Verification Required
                </div>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  For your security, please verify your identity before permanently deleting this account.
                </p>

                {requiresReauthMode === 'google' ? (
                  <button
                    type="button"
                    disabled={isDeletingAccount}
                    onClick={async () => {
                      setIsDeletingAccount(true);
                      setDeleteAccountError(null);
                      try {
                        await deleteAccount({ reauthenticateGoogle: true, keepMarketingEmail });
                        setIsDeleteAccountModalOpen(false);
                        setRequiresReauthMode(null);
                        setReauthPassword('');
                        if (onNavigate) {
                          onNavigate('/login');
                        } else {
                          window.dispatchEvent(new CustomEvent('navigate', { detail: '/login' }));
                        }
                      } catch (err: any) {
                        setDeleteAccountError(
                          err?.message || 'Google verification failed. Please try again.'
                        );
                      } finally {
                        setIsDeletingAccount(false);
                      }
                    }}
                    className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
                  >
                    {isDeletingAccount ? 'Deleting Account...' : 'Verify with Google & Permanently Delete'}
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="password"
                      value={reauthPassword}
                      onChange={(e) => setReauthPassword(e.target.value)}
                      placeholder="Enter your account password"
                      disabled={isDeletingAccount}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={isDeletingAccount || !reauthPassword.trim()}
                      onClick={async () => {
                        setIsDeletingAccount(true);
                        setDeleteAccountError(null);
                        try {
                          await deleteAccount({ passwordForReauth: reauthPassword, keepMarketingEmail });
                          setIsDeleteAccountModalOpen(false);
                          setRequiresReauthMode(null);
                          setReauthPassword('');
                          if (onNavigate) {
                            onNavigate('/login');
                          } else {
                            window.dispatchEvent(new CustomEvent('navigate', { detail: '/login' }));
                          }
                        } catch (err: any) {
                          setDeleteAccountError(
                            err?.message || 'Password verification failed. Please check your password and try again.'
                          );
                        } finally {
                          setIsDeletingAccount(false);
                        }
                      }}
                      className="w-full py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
                    >
                      {isDeletingAccount ? 'Deleting Account...' : 'Verify Password & Permanently Delete'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => {
                  setIsDeleteAccountModalOpen(false);
                  setDeleteAccountError(null);
                  setRequiresReauthMode(null);
                  setReauthPassword('');
                  setKeepMarketingEmail(false);
                }}
                className="px-4 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              {!requiresReauthMode && (
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={async () => {
                    setIsDeletingAccount(true);
                    setDeleteAccountError(null);
                    try {
                      await deleteAccount({ keepMarketingEmail });
                      setIsDeleteAccountModalOpen(false);
                      setRequiresReauthMode(null);
                      setReauthPassword('');
                      if (onNavigate) {
                        onNavigate('/login');
                      } else {
                        window.dispatchEvent(new CustomEvent('navigate', { detail: '/login' }));
                      }
                    } catch (err: any) {
                      if (err?.code === 'REQUIRES_RECENT_LOGIN') {
                        const usesGoogle = firebaseUser?.providerData?.some(
                          (provider) => provider.providerId === 'google.com'
                        );
                        setRequiresReauthMode(usesGoogle ? 'google' : 'password');
                        setDeleteAccountError(null);
                      } else {
                        setDeleteAccountError(
                          err?.message || 'Could not delete your account. Please try again.'
                        );
                      }
                    } finally {
                      setIsDeletingAccount(false);
                    }
                  }}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  {isDeletingAccount ? 'Deleting Account...' : 'Confirm Delete'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Profile Onboarding Modal */}
      <GoogleProfileOnboardingModal
        isOpen={isOnboardingModalOpen}
        mode="edit"
        onClose={() => setIsOnboardingModalOpen(false)}
        initialName={user?.displayName || profile.displayName}
        initialPhone={user?.phoneNumber || person?.phone || profile.phoneNumber}
        email={user?.email || profile.email}
        onSuccess={(updated) => {
          setProfile(updated);
          showNotification('Contact details updated.');
        }}
      />
    </div>
  );
};
