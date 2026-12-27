/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Platform Admin Control Center
 * Route: /admin (also /admin/accounts, /admin/console)
 * Strictly restricted to alfanews0861@gmail.com and alfanewsservice@gmail.com.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  RefreshCw,
  Search,
  Download,
  Lock,
  CreditCard,
  Gift,
  UserCheck,
  UserX,
  Trash2,
  Eye,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Video,
  FileText,
  ArrowUpRight,
  Sliders,
  LifeBuoy,
  Rss,
  ClipboardCheck,
  Ticket,
  Copy,
  Plus,
  Mail,
  Settings,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { isPlatformAdminEmail } from '../../services/authService';
import {
  AdminPanelService,
  type AdminDashboardSnapshot,
  type AdminFailureRecord,
  type AdminUserSummary,
  type PromoCouponRecord,
  type CouponRedemptionRecord,
  type MarketingContactRecord,
} from '../../services/adminPanelService';
import {
  UserSettingsAssistService,
  type SupportStaffMember,
} from '../../services/userSettingsAssistService';
import {
  AccountStatusModal,
  ManualCreditModal,
  PlanUpgradeModal,
} from '../../components/admin/AdminModals';
import { CouponCreateModal, type CouponCreatePrefill } from '../../components/admin/CouponCreateModal';
import { UserInspectorDrawer } from '../../components/admin/UserInspectorDrawer';
import { UserSettingsEditorModal } from '../../components/admin/UserSettingsEditorModal';
import { navigateTo } from '../../utils/navigation';

type AdminTab =
  | 'overview'
  | 'accounts'
  | 'inactivity'
  | 'failures'
  | 'credits'
  | 'coupons'
  | 'marketing'
  | 'support_team'
  | 'tools';
type AccountCohortFilter =
  | 'all'
  | 'paid'
  | 'paid_inactive'
  | 'trial_unpaid'
  | 'inactive'
  | 'suspended'
  | 'deleted'
  | 'failures';

const fmtCurrency = (inr: number) => `₹${Math.round(inr || 0).toLocaleString('en-IN')}`;

const fmtShortDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
};

const fmtDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const AdminControlCenterPage: React.FC = () => {
  const { user, isPlatformAdmin } = useAuth();
  const hasStrictAdminAccess = Boolean(isPlatformAdmin && isPlatformAdminEmail(user?.email));

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [inactiveThresholdDays, setInactiveThresholdDays] = useState<number>(14);
  const [snapshot, setSnapshot] = useState<AdminDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Accounts filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [cohortFilter, setCohortFilter] = useState<AccountCohortFilter>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'videos' | 'editions' | 'wallet' | 'failures'>('recent');

  // Failures filters
  const [failureCategoryFilter, setFailureCategoryFilter] = useState<'ALL' | 'VIDEO' | 'EDITION' | 'PAYMENT' | 'STUDIO'>('ALL');
  const [failureStatusFilter, setFailureStatusFilter] = useState<'UNRESOLVED' | 'RESOLVED' | 'ALL'>('UNRESOLVED');

  // Quick Credits Desk selection
  const [quickCreditUid, setQuickCreditUid] = useState<string>('');

  // Promo Coupons & Redemptions
  const [coupons, setCoupons] = useState<PromoCouponRecord[]>([]);
  const [couponRedemptions, setCouponRedemptions] = useState<CouponRedemptionRecord[]>([]);
  const [couponFilter, setCouponFilter] = useState<'ALL' | 'CAMPAIGN_MULTI_USER' | 'SPECIAL_SINGLE_USE' | 'ACTIVE' | 'EXHAUSTED'>('ALL');
  const [couponSearch, setCouponSearch] = useState<string>('');
  const [couponModalOpen, setCouponModalOpen] = useState<boolean>(false);
  const [couponModalPrefill, setCouponModalPrefill] = useState<CouponCreatePrefill | null>(null);

  // Opt-In Marketing Contacts
  const [marketingContacts, setMarketingContacts] = useState<MarketingContactRecord[]>([]);
  const [marketingFilter, setMarketingFilter] = useState<'SUBSCRIBED' | 'ALL' | 'UNSUBSCRIBED'>('SUBSCRIBED');
  const [marketingSearch, setMarketingSearch] = useState<string>('');

  // Inspector & Modals state
  const [inspectedUid, setInspectedUid] = useState<string | null>(null);
  const [planModalUser, setPlanModalUser] = useState<AdminUserSummary | null>(null);
  const [creditModalState, setCreditModalState] = useState<{
    user: AdminUserSummary;
    disputeRef?: string;
    reason?: string;
  } | null>(null);
  const [statusModalState, setStatusModalState] = useState<{
    user: AdminUserSummary;
    action: 'suspend' | 'activate' | 'delete';
  } | null>(null);
  const [settingsModalUser, setSettingsModalUser] = useState<AdminUserSummary | null>(null);

  // Office Support Team state
  const [supportStaff, setSupportStaff] = useState<SupportStaffMember[]>([]);
  const [staffSaving, setStaffSaving] = useState<boolean>(false);
  const [staffSelectedUid, setStaffSelectedUid] = useState<string>('');
  const [staffEmailInput, setStaffEmailInput] = useState<string>('');
  const [staffNameInput, setStaffNameInput] = useState<string>('');
  const [staffNotesInput, setStaffNotesInput] = useState<string>('');

  const loadData = useCallback(async () => {
    if (!hasStrictAdminAccess) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [next, couponData, contactsData, staffData] = await Promise.all([
        AdminPanelService.loadDashboardSnapshot(inactiveThresholdDays),
        AdminPanelService.loadCoupons().catch(() => ({ coupons: [], redemptions: [] })),
        AdminPanelService.loadMarketingContacts().catch(() => []),
        UserSettingsAssistService.listSupportStaff().catch(() => []),
      ]);
      setSnapshot(next);
      setCoupons(couponData.coupons);
      setCouponRedemptions(couponData.redemptions);
      setMarketingContacts(contactsData);
      setSupportStaff(staffData);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load platform administration telemetry.');
    } finally {
      setLoading(false);
    }
  }, [hasStrictAdminAccess, inactiveThresholdDays]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const inspectedUser = useMemo(
    () => (inspectedUid && snapshot ? snapshot.users.find((u) => u.uid === inspectedUid) || null : null),
    [inspectedUid, snapshot]
  );

  const filteredUsers = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = snapshot.users.filter((u) => {
      if (cohortFilter === 'paid' && !u.isPaidAccount) return false;
      if (cohortFilter === 'paid_inactive' && !u.isPaidButInactive) return false;
      if (cohortFilter === 'trial_unpaid' && !u.isTrialUsedUnpaid) return false;
      if (cohortFilter === 'inactive' && !u.isInactive) return false;
      if (cohortFilter === 'suspended' && u.accountStatus !== 'suspended') return false;
      if (cohortFilter === 'deleted' && u.accountStatus !== 'deleted') return false;
      if (cohortFilter === 'failures' && u.totalFailuresCount === 0) return false;

      if (q) {
        const hay = `${u.displayName} ${u.email} ${u.uid} ${u.tenantId} ${u.organizationName} ${u.planName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'videos') return b.videosCreatedCount - a.videosCreatedCount;
      if (sortBy === 'editions') return b.editionsCreatedCount - a.editionsCreatedCount;
      if (sortBy === 'wallet') return b.walletBalanceInr - a.walletBalanceInr;
      if (sortBy === 'failures') return b.unresolvedFailuresCount - a.unresolvedFailuresCount;
      return (b.lastActivityAt || b.createdAt || '').localeCompare(a.lastActivityAt || a.createdAt || '');
    });
    return sorted;
  }, [snapshot, searchQuery, cohortFilter, sortBy]);

  const paidInactiveUsers = useMemo(
    () => (snapshot ? snapshot.users.filter((u) => u.isPaidButInactive) : []),
    [snapshot]
  );

  const trialUsedUnpaidUsers = useMemo(
    () => (snapshot ? snapshot.users.filter((u) => u.isTrialUsedUnpaid) : []),
    [snapshot]
  );

  const dormantUsers = useMemo(
    () => (snapshot ? snapshot.users.filter((u) => u.isInactive) : []),
    [snapshot]
  );

  const filteredFailures = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.failures.filter((f) => {
      if (failureCategoryFilter !== 'ALL' && f.category !== failureCategoryFilter) return false;
      if (failureStatusFilter === 'UNRESOLVED' && f.resolved) return false;
      if (failureStatusFilter === 'RESOLVED' && !f.resolved) return false;
      return true;
    });
  }, [snapshot, failureCategoryFilter, failureStatusFilter]);

  const findUserForFailure = useCallback(
    (f: AdminFailureRecord): AdminUserSummary | null => {
      if (!snapshot) return null;
      return (
        snapshot.users.find((u) => u.uid === f.uid) ||
        snapshot.users.find((u) => f.email && u.email.toLowerCase() === f.email.toLowerCase()) ||
        snapshot.users.find((u) => u.tenantId === f.tenantId) ||
        null
      );
    },
    [snapshot]
  );

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (couponFilter === 'CAMPAIGN_MULTI_USER' && c.type !== 'CAMPAIGN_MULTI_USER') return false;
      if (couponFilter === 'SPECIAL_SINGLE_USE' && c.type !== 'SPECIAL_SINGLE_USE') return false;
      if (couponFilter === 'ACTIVE') {
        const expired = new Date(c.expiresAt).getTime() <= Date.now();
        if (c.status !== 'ACTIVE' || expired) return false;
      }
      if (couponFilter === 'EXHAUSTED' && c.status !== 'EXHAUSTED') return false;
      if (q) {
        const hay = `${c.code} ${c.targetEmail || ''} ${c.description || ''} ${c.targetAudience}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [coupons, couponFilter, couponSearch]);

  const activeCouponCount = useMemo(
    () => coupons.filter((c) => c.status === 'ACTIVE' && new Date(c.expiresAt).getTime() > Date.now()).length,
    [coupons]
  );

  const burnedSingleUseCount = useMemo(
    () => coupons.filter((c) => c.type === 'SPECIAL_SINGLE_USE' && c.status === 'EXHAUSTED').length,
    [coupons]
  );

  const totalDiscountGrantedInr = useMemo(
    () => coupons.reduce((sum, c) => sum + (c.totalDiscountGivenInr || 0), 0),
    [coupons]
  );

  const subscribedMarketingCount = useMemo(
    () => marketingContacts.filter((c) => c.consentGranted).length,
    [marketingContacts]
  );

  const unsubscribedMarketingCount = useMemo(
    () => marketingContacts.filter((c) => !c.consentGranted).length,
    [marketingContacts]
  );

  const filteredMarketingContacts = useMemo(() => {
    const q = marketingSearch.trim().toLowerCase();
    return marketingContacts.filter((c) => {
      if (marketingFilter === 'SUBSCRIBED' && !c.consentGranted) return false;
      if (marketingFilter === 'UNSUBSCRIBED' && c.consentGranted) return false;
      if (q) {
        const hay = `${c.email} ${c.consentSource} ${c.consentTextVersion}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [marketingContacts, marketingFilter, marketingSearch]);

  if (!hasStrictAdminAccess) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] p-8 text-center">
          <div className="w-11 h-11 rounded-lg bg-[#fce8e6] dark:bg-[#3c1816] text-[#d93025] dark:text-[#f28b82] flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-[#202124] dark:text-[#f8f9fa]">
            Restricted Platform Administration
          </h1>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-2 leading-relaxed">
            Access to the Platform Admin Control Center is strictly restricted to verified allowlisted administrator accounts.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/dashboard')}
            className="mt-5 h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold cursor-pointer"
          >
            Return to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const metrics = snapshot?.metrics;

  const handlePlanSubmit = async (payload: {
    uid: string;
    email: string;
    tenantId: string;
    planId: any;
    billingInterval: any;
    status: any;
    durationDays: number;
    walletBalanceInr?: number;
    resetUsage: boolean;
    reason: string;
  }) => {
    await AdminPanelService.upgradeUserPlan({
      ...payload,
      actorEmail: user?.email || 'admin',
    });
    showToast(`Plan updated to ${payload.planId} for ${payload.email || payload.uid}.`);
    await loadData();
  };

  const handleCreditSubmit = async (payload: {
    uid: string;
    email: string;
    tenantId: string;
    walletDeltaInr: number;
    bonusEditionsDelta: number;
    bonusVideosDelta: number;
    bonusDeskOpsDelta: number;
    disputeRef?: string;
    reason: string;
  }) => {
    await AdminPanelService.addManualCredits({
      ...payload,
      actorEmail: user?.email || 'admin',
    });
    showToast(`Manual credits applied to ${payload.email || payload.uid}.`);
    await loadData();
  };

  const handleStatusSubmit = async (payload: {
    uid: string;
    email: string;
    tenantId: string;
    status: 'active' | 'suspended' | 'deleted';
    reason: string;
    purgeSubscription: boolean;
  }) => {
    await AdminPanelService.updateUserAccountStatus(payload);
    showToast(
      payload.status === 'deleted' && payload.purgeSubscription
        ? `Account permanently deleted and purged for ${payload.email || payload.uid}.`
        : `Account status set to ${payload.status.toUpperCase()} for ${payload.email || payload.uid}.`
    );
    await loadData();
  };

  const handleDeleteMarketingContact = async (contact: MarketingContactRecord) => {
    try {
      await AdminPanelService.deleteMarketingContact(contact.contactId);
      showToast(`Removed ${contact.email} from Marketing Contacts.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to remove marketing contact.');
    }
  };

  const handleResolveFailure = async (f: AdminFailureRecord) => {
    if (f.source !== 'server') {
      showToast('Client queue failures update automatically when retried or dismissed.');
      return;
    }
    try {
      await AdminPanelService.resolveFailure(f.failureId, 'Reviewed and resolved by Platform Admin');
      showToast(`Failure ${f.failureId} marked as resolved.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to resolve failure.');
    }
  };

  const openCouponCreator = (prefill?: CouponCreatePrefill) => {
    setCouponModalPrefill(prefill || null);
    setCouponModalOpen(true);
  };

  const handleCouponCreate = async (payload: Parameters<typeof AdminPanelService.createCoupon>[0]) => {
    const created = await AdminPanelService.createCoupon(payload);
    showToast(`Coupon ${created.code} published successfully.`);
    await loadData();
  };

  const handleCouponToggle = async (coupon: PromoCouponRecord) => {
    try {
      const nextEnabled = coupon.status !== 'ACTIVE';
      await AdminPanelService.toggleCoupon(coupon.couponId, nextEnabled);
      showToast(`Coupon ${coupon.code} ${nextEnabled ? 'enabled' : 'disabled'}.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to update coupon status.');
    }
  };

  const handleCouponDelete = async (coupon: PromoCouponRecord) => {
    try {
      await AdminPanelService.deleteCoupon(coupon.couponId);
      showToast(`Unused coupon ${coupon.code} deleted.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to delete coupon.');
    }
  };

  const handleCopyCouponCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied coupon code ${code} to clipboard.`);
    } catch {
      showToast(`Coupon code: ${code}`);
    }
  };

  const renderStatusIndicator = (u: AdminUserSummary) => {
    if (u.accountStatus === 'suspended') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b45309] dark:text-[#fbbf24]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
          Suspended
        </span>
      );
    }
    if (u.accountStatus === 'deleted') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#d93025] dark:text-[#f28b82]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#d93025]" />
          Deleted
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#137333] dark:text-[#81c995]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#137333]" />
        Active
      </span>
    );
  };

  const selectedQuickUser = snapshot?.users.find((u) => u.uid === quickCreditUid) || null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Top Header Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#e0e3e7] dark:border-[#3c4043] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#1a73e8]" />
            <h1 className="text-xl font-bold tracking-tight text-[#202124] dark:text-[#f8f9fa]">
              Platform Admin Control Center
            </h1>
          </div>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Signed in as <span className="font-mono font-semibold text-[#202124] dark:text-[#e8eaed]">{user?.email}</span>
            {' · '}Strict 2-admin RBAC enforcement{' · '}
            {snapshot ? `Updated ${fmtDateTime(snapshot.fetchedAt)}` : 'Synchronizing live ledger...'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-[#5f6368] dark:text-[#9aa0a6] border border-[#dadce0] dark:border-[#3c4043] rounded-lg px-2.5 h-9 bg-white dark:bg-[#242629]">
            <Clock className="w-3.5 h-3.5" />
            <span>Inactivity:</span>
            <select
              value={inactiveThresholdDays}
              onChange={(e) => setInactiveThresholdDays(Number(e.target.value) || 14)}
              className="bg-transparent font-semibold text-[#202124] dark:text-[#f8f9fa] focus:outline-none cursor-pointer"
            >
              <option value={7}>7 days</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
            </select>
          </label>

          {snapshot && (
            <button
              type="button"
              onClick={() => AdminPanelService.exportUsersCsv(filteredUsers)}
              className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-medium text-[#202124] dark:text-[#f8f9fa] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="h-9 px-3.5 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-[#b7dfbf] dark:border-[#2e5b3c] bg-[#e6f4ea] dark:bg-[#1e3a28] text-xs font-medium text-[#137333] dark:text-[#81c995] flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toastMsg}
          </span>
          <button type="button" onClick={() => setToastMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-[#f5c2c7] dark:border-[#692320] bg-[#fce8e6] dark:bg-[#3c1816] text-xs font-medium text-[#d93025] dark:text-[#f28b82]">
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#e0e3e7] dark:border-[#3c4043] pb-px">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'accounts', label: `Accounts (${metrics?.totalUsers ?? 0})` },
          {
            id: 'inactivity',
            label: `Inactivity & Trials (${(metrics?.paidButInactiveUsers ?? 0) + (metrics?.trialUsedUnpaidUsers ?? 0)})`,
          },
          { id: 'failures', label: `Failures & Diagnostics (${metrics?.unresolvedFailures ?? 0})` },
          { id: 'credits', label: 'Dispute Credits & Audit' },
          { id: 'coupons', label: `Promo & Coupons (${activeCouponCount})` },
          { id: 'marketing', label: `Marketing Contacts (${subscribedMarketingCount})` },
          { id: 'support_team', label: `Support Team (${supportStaff.length})` },
          { id: 'tools', label: 'Operations Suite' },
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as AdminTab)}
              className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8]'
                  : 'border-transparent text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#202124] dark:hover:text-[#f8f9fa]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && metrics && (
        <div className="space-y-6">
          {/* Primary KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Users</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-1">
                {metrics.totalUsers}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                {metrics.activeUsers} active · {metrics.suspendedUsers} susp · {metrics.deletedUsers} del
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Paid vs Trial Accounts</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#137333] dark:text-[#81c995] mt-1">
                {metrics.paidSubscribers} Paid
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                {metrics.trialUsers} on trial · {metrics.trialUsedUnpaidUsers} trial unpaid
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Videos & Print Editions</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-1">
                {metrics.totalVideosCreated}V / {metrics.totalEditionsCreated}E
              </div>
              <div className="text-[11px] text-[#d93025] dark:text-[#f28b82] mt-1 font-mono">
                {metrics.totalVideosFailed} video fail · {metrics.totalEditionsFailed} edition fail
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Revenue & Manual Credits</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-1">
                {fmtCurrency(metrics.totalGatewayRevenueInr)}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                Wallet: {fmtCurrency(metrics.totalWalletLiabilityInr)} · Dispute Cr: {fmtCurrency(metrics.totalManualCreditsInr)}
              </div>
            </div>
          </div>

          {/* Actionable Retention & Operations Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    Paid Users Currently Inactive
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#d97706]">
                    {metrics.paidButInactiveUsers}
                  </span>
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1.5 leading-relaxed">
                  Subscribers who paid or hold positive wallet credit, yet generated zero output or stayed inactive for {inactiveThresholdDays}+ days.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('inactivity')}
                className="text-xs font-semibold text-[#1a73e8] hover:underline inline-flex items-center gap-1 cursor-pointer self-start"
              >
                <span>Inspect Paid-Inactive Cohort</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    Trial Used — Pending Payment
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#1a73e8]">
                    {metrics.trialUsedUnpaidUsers}
                  </span>
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1.5 leading-relaxed">
                  Publishers who consumed free trial editions, videos, or editorial desk operations without upgrading to a paid tier.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCohortFilter('trial_unpaid');
                  setActiveTab('accounts');
                }}
                className="text-xs font-semibold text-[#1a73e8] hover:underline inline-flex items-center gap-1 cursor-pointer self-start"
              >
                <span>View Trial Conversion List</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    Unresolved Failures & Support
                  </span>
                  <span className="text-lg font-bold font-mono tabular-nums text-[#d93025]">
                    {metrics.unresolvedFailures}
                  </span>
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1.5 leading-relaxed">
                  Failed broadcast renders, PDF edition builds, and gateway verification errors ({metrics.openSupportCases} open support tickets).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('failures')}
                className="text-xs font-semibold text-[#d93025] hover:underline inline-flex items-center gap-1 cursor-pointer self-start"
              >
                <span>Open Failure Diagnostics</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Plan Breakdown + Recent Audit Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e0e3e7] dark:border-[#3c4043] font-semibold text-xs text-[#202124] dark:text-[#f8f9fa]">
                Subscription Tier Distribution
              </div>
              <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-xs">
                {(['BASIC', 'PAY_AS_YOU_GO', 'STANDARD', 'BROADCAST_PRO', 'PREMIUM'] as const).map((pid) => {
                  const group = snapshot.users.filter(
                    (u) => !u.isAdminAccount && u.accountStatus !== 'deleted' && u.planId === pid
                  );
                  const activeCount = group.filter((u) => u.planStatus === 'ACTIVE' || u.planStatus === 'TRIALING').length;
                  return (
                    <div key={pid} className="px-4 py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-[#202124] dark:text-[#f8f9fa]">{pid}</span>
                        <span className="text-[#5f6368] dark:text-[#9aa0a6] ml-2 font-mono">
                          {activeCount} operational
                        </span>
                      </div>
                      <span className="font-mono font-semibold tabular-nums text-[#202124] dark:text-[#f8f9fa]">
                        {group.length} accounts
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
                <span className="font-semibold text-xs text-[#202124] dark:text-[#f8f9fa]">
                  Recent Admin Actions
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('credits')}
                  className="text-[11px] font-semibold text-[#1a73e8] hover:underline cursor-pointer"
                >
                  View Full Audit Log
                </button>
              </div>
              {snapshot.auditLogs.length === 0 ? (
                <div className="p-4 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  No manual plan overrides, credits, or suspensions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-xs">
                  {snapshot.auditLogs.slice(0, 6).map((log) => (
                    <div key={log.auditId} className="px-4 py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#202124] dark:text-[#f8f9fa] truncate">
                          {log.action.replace(/_/g, ' ')} · {log.targetEmail || log.targetUid}
                        </div>
                        <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate">{log.reason}</div>
                      </div>
                      <span className="text-[11px] font-mono text-[#5f6368] shrink-0">
                        {fmtDateTime(log.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACCOUNTS DIRECTORY */}
      {activeTab === 'accounts' && snapshot && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${snapshot.users.length})` },
                  { id: 'paid', label: `Paid (${snapshot.users.filter((u) => u.isPaidAccount).length})` },
                  { id: 'paid_inactive', label: `Paid & Inactive (${paidInactiveUsers.length})` },
                  { id: 'trial_unpaid', label: `Trial Unpaid (${trialUsedUnpaidUsers.length})` },
                  { id: 'inactive', label: `Dormant ${inactiveThresholdDays}d+ (${dormantUsers.length})` },
                  { id: 'suspended', label: `Suspended (${metrics?.suspendedUsers ?? 0})` },
                  { id: 'deleted', label: `Deleted (${metrics?.deletedUsers ?? 0})` },
                  {
                    id: 'failures',
                    label: `With Failures (${snapshot.users.filter((u) => u.totalFailuresCount > 0).length})`,
                  },
                ] as Array<{ id: AccountCohortFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCohortFilter(f.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                    cohortFilter === f.id
                      ? 'bg-[#e8f0fe] dark:bg-[#1e293b] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8] font-semibold'
                      : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search email, name, UID, plan..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs text-[#202124] dark:text-[#f8f9fa]"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="recent">Sort: Recent Activity</option>
                <option value="videos">Sort: Most Videos</option>
                <option value="editions">Sort: Most Editions</option>
                <option value="wallet">Sort: Wallet Balance</option>
                <option value="failures">Sort: Most Failures</option>
              </select>
            </div>
          </div>

          {cohortFilter === 'deleted' && filteredUsers.length > 0 && (
            <div className="px-4 py-2.5 rounded-lg border border-[#f5c2c7] dark:border-[#692320] bg-[#fce8e6]/60 dark:bg-[#3c1816]/40 text-xs text-[#b3261e] dark:text-[#f28b82]">
              Deactivated accounts stay listed here until permanently purged. Click the red Delete icon next to an account and select <strong>Permanent Delete &amp; Purge</strong> to erase its profile, account state, and authentication login so the user can re-register cleanly with the same email.
            </div>
          )}

          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-3 px-4">User Account</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Plan & Expiry</th>
                    <th className="py-3 px-3 text-right">Wallet / Paid</th>
                    <th className="py-3 px-3 text-right">Videos</th>
                    <th className="py-3 px-3 text-right">Editions</th>
                    <th className="py-3 px-3 text-right">Failures</th>
                    <th className="py-3 px-3">Last Active</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        No accounts match the selected filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr
                        key={u.uid}
                        className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31] transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[230px]">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa] truncate">
                            {u.displayName}
                            {u.isAdminAccount && (
                              <span className="ml-1.5 text-[10px] font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                                ADMIN
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate">
                            {u.email || u.uid}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{renderStatusIndicator(u)}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-medium text-[#202124] dark:text-[#f8f9fa]">{u.planName}</div>
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] font-mono">
                            {u.planStatus} · exp {fmtShortDate(u.currentPeriodEnd)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#137333] dark:text-[#81c995]">
                            {fmtCurrency(u.walletBalanceInr)}
                          </div>
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                            paid {fmtCurrency(u.amountPaidInr)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                            {u.videosCreatedCount} / {u.videosLimit === -1 ? '∞' : u.videosLimit}
                          </div>
                          {u.videosFailedCount > 0 && (
                            <div className="text-[11px] text-[#d93025]">{u.videosFailedCount} failed</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                            {u.editionsCreatedCount} / {u.editionsLimit === -1 ? '∞' : u.editionsLimit}
                          </div>
                          {u.editionsFailedCount > 0 && (
                            <div className="text-[11px] text-[#d93025]">{u.editionsFailedCount} failed</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={
                              u.unresolvedFailuresCount > 0
                                ? 'font-bold text-[#d93025]'
                                : 'text-[#5f6368] dark:text-[#9aa0a6]'
                            }
                          >
                            {u.unresolvedFailuresCount} / {u.totalFailuresCount}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                          <div>{fmtShortDate(u.lastActivityAt)}</div>
                          <div>{u.daysSinceActive !== null ? `${u.daysSinceActive}d ago` : '—'}</div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInspectedUid(u.uid)}
                              title="Inspect 360° Details"
                              className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSettingsModalUser(u)}
                              title="Edit User Settings"
                              className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#1a73e8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] cursor-pointer"
                            >
                              <Settings className="w-3.5 h-3.5" />
                            </button>
                            {!u.isAdminAccount && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPlanModalUser(u)}
                                  title="Upgrade / Change Plan"
                                  className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#1a73e8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCreditModalState({ user: u })}
                                  title="Add Manual / Dispute Credits"
                                  className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#137333] hover:bg-[#e6f4ea] dark:hover:bg-[#1e3a28] cursor-pointer"
                                >
                                  <Gift className="w-3.5 h-3.5" />
                                </button>
                                {u.accountStatus === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => setStatusModalState({ user: u, action: 'suspend' })}
                                    title="Suspend Account"
                                    className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#d97706] hover:bg-[#fef3c7] dark:hover:bg-[#3a2a12] cursor-pointer"
                                  >
                                    <UserX className="w-3.5 h-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setStatusModalState({ user: u, action: 'activate' })}
                                    title="Activate / Restore Account"
                                    className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#137333] hover:bg-[#e6f4ea] dark:hover:bg-[#1e3a28] cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setStatusModalState({ user: u, action: 'delete' })}
                                  title="Delete Account"
                                  className="p-1.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#d93025] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: INACTIVITY & TRIAL COHORTS */}
      {activeTab === 'inactivity' && snapshot && (
        <div className="space-y-6">
          {/* Cohort 1: Paid Users Who Are Inactive */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap items-center justify-between gap-2 bg-[#f8fafd] dark:bg-[#1a1c1e]">
              <div>
                <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Paid Users — Inactive / Zero Publishing Output ({paidInactiveUsers.length})
                </h2>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  Accounts with an active paid plan or positive wallet balance that have been inactive ({inactiveThresholdDays}+ days) or produced 0 videos and editions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => AdminPanelService.exportUsersCsv(paidInactiveUsers)}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs font-medium cursor-pointer"
              >
                Export Paid-Inactive CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-2.5 px-4">Subscriber</th>
                    <th className="py-2.5 px-3">Plan</th>
                    <th className="py-2.5 px-3 text-right">Paid / Wallet</th>
                    <th className="py-2.5 px-3 text-right">Videos · Editions</th>
                    <th className="py-2.5 px-3">Last Active</th>
                    <th className="py-2.5 px-4 text-right">Retention Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {paidInactiveUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        All paid subscribers are actively publishing within threshold.
                      </td>
                    </tr>
                  ) : (
                    paidInactiveUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">{u.displayName}</div>
                          <div className="text-[11px] text-[#5f6368]">{u.email || u.uid}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-medium text-[#202124] dark:text-[#f8f9fa]">{u.planName}</span>
                          <div className="text-[11px] text-[#5f6368] font-mono">exp {fmtShortDate(u.currentPeriodEnd)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {fmtCurrency(u.amountPaidInr)} / {fmtCurrency(u.walletBalanceInr)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.videosCreatedCount}V · {u.editionsCreatedCount}E
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#b45309] dark:text-[#fbbf24]">
                          {fmtShortDate(u.lastActivityAt)} ({u.daysSinceActive ?? '?'}d ago)
                        </td>
                        <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openCouponCreator({
                                type: 'SPECIAL_SINGLE_USE',
                                targetAudience: 'SPECIFIC_EMAIL',
                                targetEmail: u.email,
                                discountMode: 'PERCENT',
                                discountValue: 20,
                                validityMonths: 1,
                                description: `Win-back discount for inactive subscriber ${u.displayName}`,
                              })
                            }
                            className="text-xs font-semibold text-[#b45309] dark:text-[#fbbf24] hover:underline cursor-pointer"
                          >
                            Issue Coupon
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditModalState({ user: u, reason: 'Onboarding assistance / goodwill retention credit' })}
                            className="text-xs font-semibold text-[#137333] hover:underline cursor-pointer"
                          >
                            + Bonus Credit
                          </button>
                          <button
                            type="button"
                            onClick={() => setInspectedUid(u.uid)}
                            className="text-xs font-semibold text-[#1a73e8] hover:underline cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cohort 2: Trial Users Who Used Trial & Haven't Paid */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap items-center justify-between gap-2 bg-[#f8fafd] dark:bg-[#1a1c1e]">
              <div>
                <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Trial Users — Consumed Trial Without Paying ({trialUsedUnpaidUsers.length})
                </h2>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  Accounts that used Free Trial quota (or reached trial expiry) with ₹0 paid revenue and ₹0 wallet balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => AdminPanelService.exportUsersCsv(trialUsedUnpaidUsers)}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs font-medium cursor-pointer"
              >
                Export Trial-Unpaid CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-2.5 px-4">Trial Publisher</th>
                    <th className="py-2.5 px-3">Trial Status</th>
                    <th className="py-2.5 px-3 text-right">Videos Used</th>
                    <th className="py-2.5 px-3 text-right">Editions Used</th>
                    <th className="py-2.5 px-3 text-right">Ops · Fails</th>
                    <th className="py-2.5 px-3">Trial End</th>
                    <th className="py-2.5 px-4 text-right">Conversion Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {trialUsedUnpaidUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        No unconverted trial usage accounts found.
                      </td>
                    </tr>
                  ) : (
                    trialUsedUnpaidUsers.map((u) => (
                      <tr key={u.uid} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">{u.displayName}</div>
                          <div className="text-[11px] text-[#5f6368]">{u.email || u.uid}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          <span className={u.planStatus === 'EXPIRED' ? 'text-[#d93025] font-semibold' : 'text-[#1a73e8]'}>
                            {u.planStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.videosCreatedCount} / {u.videosLimit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.editionsCreatedCount} / {u.editionsLimit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {u.deskOpsUsed} ops ·{' '}
                          <span className={u.totalFailuresCount > 0 ? 'text-[#d93025] font-semibold' : ''}>
                            {u.totalFailuresCount} fail
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#5f6368]">
                          {fmtShortDate(u.currentPeriodEnd)}
                        </td>
                        <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              openCouponCreator({
                                type: 'SPECIAL_SINGLE_USE',
                                targetAudience: u.email ? 'SPECIFIC_EMAIL' : 'INACTIVE_USERS',
                                targetEmail: u.email || undefined,
                                discountMode: 'PERCENT',
                                discountValue: 25,
                                validityMonths: 1,
                                description: `Trial conversion offer for ${u.displayName}`,
                              })
                            }
                            className="text-xs font-semibold text-[#b45309] dark:text-[#fbbf24] hover:underline cursor-pointer"
                          >
                            Issue Coupon
                          </button>
                          <button
                            type="button"
                            onClick={() => setPlanModalUser(u)}
                            className="text-xs font-semibold text-[#1a73e8] hover:underline cursor-pointer"
                          >
                            Upgrade Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => setCreditModalState({ user: u, reason: 'Trial extension / evaluation credit' })}
                            className="text-xs font-semibold text-[#137333] hover:underline cursor-pointer"
                          >
                            + Trial Credit
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cohort 3: General Dormant Accounts */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e]">
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                All Dormant Accounts ({inactiveThresholdDays}+ Days Inactive: {dormantUsers.length})
              </h2>
            </div>
            <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-xs">
              {dormantUsers.length === 0 ? (
                <div className="p-5 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                  No dormant accounts exceeding {inactiveThresholdDays} days of inactivity.
                </div>
              ) : (
                dormantUsers.slice(0, 40).map((u) => (
                  <div key={u.uid} className="px-5 py-2.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#202124] dark:text-[#f8f9fa] truncate">
                        {u.displayName} <span className="font-normal text-[#5f6368]">({u.email || u.uid})</span>
                      </div>
                      <div className="text-[11px] text-[#5f6368] font-mono">
                        {u.planName} · {u.videosCreatedCount}V · {u.editionsCreatedCount}E · Last active {fmtShortDate(u.lastActivityAt)} ({u.daysSinceActive}d ago)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedUid(u.uid)}
                      className="text-xs font-semibold text-[#1a73e8] hover:underline cursor-pointer shrink-0"
                    >
                      Inspect
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FAILURES & DIAGNOSTICS */}
      {activeTab === 'failures' && snapshot && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['ALL', 'VIDEO', 'EDITION', 'STUDIO', 'PAYMENT'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFailureCategoryFilter(cat)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    failureCategoryFilter === cat
                      ? 'bg-[#e8f0fe] dark:bg-[#1e293b] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8] font-semibold'
                      : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {(['UNRESOLVED', 'RESOLVED', 'ALL'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFailureStatusFilter(st)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    failureStatusFilter === st
                      ? 'bg-[#fce8e6] dark:bg-[#3c1816] border-[#d93025] text-[#d93025] dark:text-[#f28b82] font-semibold'
                      : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            {filteredFailures.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                No failure incidents match the current filter.
              </div>
            ) : (
              <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-xs">
                {filteredFailures.map((f) => {
                  const targetUser = findUserForFailure(f);
                  return (
                    <div key={f.failureId} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-[#d93025] dark:text-[#f28b82]">
                            {f.category === 'VIDEO' ? (
                              <Video className="w-3.5 h-3.5" />
                            ) : f.category === 'EDITION' ? (
                              <FileText className="w-3.5 h-3.5" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5" />
                            )}
                            {f.category}
                          </span>
                          <span className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                            {f.title || f.operation}
                          </span>
                          <span className="text-[11px] font-mono text-[#5f6368]">
                            · {fmtDateTime(f.createdAt)}
                          </span>
                        </div>
                        <div className="text-[#d93025] dark:text-[#f28b82] break-words">{f.errorMessage}</div>
                        <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] font-mono">
                          Account: {targetUser ? `${targetUser.displayName} (${targetUser.email || targetUser.uid})` : f.email || f.uid}
                          {f.entityId ? ` · Entity: ${f.entityId}` : ''}
                          {f.resolved ? ` · Resolved by ${f.resolvedBy}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {targetUser && !targetUser.isAdminAccount && (
                          <button
                            type="button"
                            onClick={() =>
                              setCreditModalState({
                                user: targetUser,
                                disputeRef: f.entityId || f.failureId,
                                reason: `Dispute credit for failed ${f.category}: ${f.title || f.operation}`,
                              })
                            }
                            className="h-8 px-3 rounded-lg bg-[#137333] hover:bg-[#0d5926] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            + Compensate Credits
                          </button>
                        )}
                        {!f.resolved && f.source === 'server' && (
                          <button
                            type="button"
                            onClick={() => handleResolveFailure(f)}
                            className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer whitespace-nowrap"
                          >
                            Mark Resolved
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: DISPUTE CREDITS & AUDIT LEDGER */}
      {activeTab === 'credits' && snapshot && (
        <div className="space-y-6">
          {/* Quick Dispute & Manual Action Launcher */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                Dispute Resolution & Offline Settlement Desk
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                Select any publisher account to manually upgrade their plan or credit wallet INR, bonus videos, and bonus print editions without requiring an online Razorpay transaction.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <select
                value={quickCreditUid}
                onChange={(e) => setQuickCreditUid(e.target.value)}
                className="flex-1 h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="">Select user account by email or name...</option>
                {snapshot.users
                  .filter((u) => !u.isAdminAccount)
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.email || u.uid}) — {u.planName} · ₹{u.walletBalanceInr}
                    </option>
                  ))}
              </select>

              <button
                type="button"
                disabled={!selectedQuickUser}
                onClick={() => selectedQuickUser && setCreditModalState({ user: selectedQuickUser })}
                className="h-9 px-4 rounded-lg bg-[#137333] hover:bg-[#0d5926] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Add Dispute Credits</span>
              </button>

              <button
                type="button"
                disabled={!selectedQuickUser}
                onClick={() => selectedQuickUser && setPlanModalUser(selectedQuickUser)}
                className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Upgrade / Set Plan</span>
              </button>
            </div>
          </div>

          {/* Complete Admin Audit Log */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                Immutable Admin Audit Trail ({snapshot.auditLogs.length})
              </h3>
            </div>
            {snapshot.auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                No administrative mutations logged yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                      <th className="py-2.5 px-4">Timestamp</th>
                      <th className="py-2.5 px-3">Admin</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Target Account</th>
                      <th className="py-2.5 px-3">Ref</th>
                      <th className="py-2.5 px-4">Audit Reason & Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                    {snapshot.auditLogs.map((log) => (
                      <tr key={log.auditId} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap text-[#5f6368]">
                          {fmtDateTime(log.timestamp)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#202124] dark:text-[#f8f9fa]">
                          {log.actorEmail}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[#1a73e8] dark:text-[#8ab4f8] whitespace-nowrap">
                          {log.action.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 px-3 text-[#202124] dark:text-[#f8f9fa]">
                          {log.targetEmail || log.targetUid}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#5f6368]">
                          {log.disputeRef || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-[#5f6368] dark:text-[#9aa0a6] max-w-md">
                          <div className="text-[#202124] dark:text-[#e8eaed]">{log.reason}</div>
                          {log.metadata && (
                            <div className="text-[11px] font-mono mt-0.5 truncate">
                              {JSON.stringify(log.metadata)}
                            </div>
                          )}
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

      {/* TAB 6: PROMO & SPECIAL DISCOUNT COUPONS */}
      {activeTab === 'coupons' && (
        <div className="space-y-6">
          {/* Action Header */}
          <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-2">
                <Ticket className="w-4 h-4 text-[#1a73e8]" />
                <span>Promotional Campaign & Exclusive Single-Use Coupons</span>
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                Every coupon works strictly once per user account. Campaign codes stay valid for multi-month windows; Special Single-Use codes permanently burn after the first redemption by any publisher.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  openCouponCreator({
                    type: 'CAMPAIGN_MULTI_USER',
                    targetAudience: 'INACTIVE_USERS',
                    discountMode: 'PERCENT',
                    discountValue: 20,
                    validityMonths: 3,
                    description: '20% Win-Back Campaign for inactive & unpaid trial accounts',
                  })
                }
                className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] cursor-pointer whitespace-nowrap"
              >
                + 20% Inactive Campaign (3 Mo)
              </button>
              <button
                type="button"
                onClick={() =>
                  openCouponCreator({
                    type: 'SPECIAL_SINGLE_USE',
                    targetAudience: 'ALL_USERS',
                    discountMode: 'PERCENT',
                    discountValue: 50,
                    validityMonths: 1,
                    description: 'Exclusive single-use code (burns forever after 1st use)',
                  })
                }
                className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-semibold text-[#b45309] dark:text-[#fbbf24] cursor-pointer whitespace-nowrap"
              >
                + Special 1-Time Code
              </button>
              <button
                type="button"
                onClick={() => openCouponCreator()}
                className="h-9 px-3.5 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Coupon Code</span>
              </button>
            </div>
          </div>

          {/* Coupon KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Active Coupons</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#137333] dark:text-[#81c995] mt-1">
                {activeCouponCount}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                {coupons.length} total created
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Single-Use Burned Forever</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#b45309] dark:text-[#fbbf24] mt-1">
                {burnedSingleUseCount}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                Permanently exhausted codes
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Redemptions</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-1">
                {couponRedemptions.length}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                Strict 1x per user enforced
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Discount Granted</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#1a73e8] dark:text-[#8ab4f8] mt-1">
                {fmtCurrency(totalDiscountGrantedInr)}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1 font-mono">
                Across plans, packs & wallet
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All (${coupons.length})` },
                  { id: 'CAMPAIGN_MULTI_USER', label: 'Multi-Month Campaign' },
                  { id: 'SPECIAL_SINGLE_USE', label: 'Special Single-Use' },
                  { id: 'ACTIVE', label: 'Active' },
                  { id: 'EXHAUSTED', label: 'Burned / Exhausted' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCouponFilter(f.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    couponFilter === f.id
                      ? 'bg-[#e8f0fe] dark:bg-[#1e293b] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8] font-semibold'
                      : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={couponSearch}
                onChange={(e) => setCouponSearch(e.target.value)}
                placeholder="Search code or email..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          </div>

          {/* Coupons Directory Table */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-2.5 px-4">Code & Type</th>
                    <th className="py-2.5 px-3">Discount</th>
                    <th className="py-2.5 px-3">Targeting & Scope</th>
                    <th className="py-2.5 px-3">Validity</th>
                    <th className="py-2.5 px-3 text-right">Usage & Savings</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {filteredCoupons.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        No coupon codes found matching this filter. Click "Create Coupon Code" to issue one.
                      </td>
                    </tr>
                  ) : (
                    filteredCoupons.map((c) => {
                      const isExpired = new Date(c.expiresAt).getTime() <= Date.now();
                      const displayStatus =
                        c.status === 'EXHAUSTED'
                          ? 'Burned Forever'
                          : c.status === 'DISABLED'
                          ? 'Disabled'
                          : isExpired
                          ? 'Expired'
                          : 'Active';
                      const dotColor =
                        displayStatus === 'Active'
                          ? 'bg-[#137333]'
                          : displayStatus === 'Burned Forever'
                          ? 'bg-[#d97706]'
                          : 'bg-[#d93025]';
                      return (
                        <tr key={c.couponId} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#202124] dark:text-[#f8f9fa] tracking-wide">
                                {c.code}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyCouponCode(c.code)}
                                className="p-1 rounded hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] text-[#5f6368] hover:text-[#1a73e8] cursor-pointer"
                                title="Copy coupon code"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                              {c.type === 'SPECIAL_SINGLE_USE'
                                ? 'Special Single-Use Global (1 total)'
                                : 'Multi-Month Campaign (1x/user)'}
                            </div>
                            {c.description && (
                              <div className="text-[11px] text-[#5f6368] truncate max-w-[230px]">
                                {c.description}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 font-mono font-semibold text-[#137333] dark:text-[#81c995]">
                            {c.discountMode === 'PERCENT'
                              ? `${c.discountValue}% OFF`
                              : `${fmtCurrency(c.discountValue)} OFF`}
                            {(c.maxDiscountInr || c.minOrderInr) && (
                              <div className="text-[11px] font-normal text-[#5f6368]">
                                {c.maxDiscountInr ? `cap ₹${c.maxDiscountInr}` : ''}
                                {c.maxDiscountInr && c.minOrderInr ? ' · ' : ''}
                                {c.minOrderInr ? `min ₹${c.minOrderInr}` : ''}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3">
                            <div className="font-medium text-[#202124] dark:text-[#f8f9fa]">
                              {c.targetAudience === 'SPECIFIC_EMAIL'
                                ? c.targetEmail
                                : c.targetAudience === 'INACTIVE_USERS'
                                ? `Inactive ${c.inactivityDaysThreshold || 14}+d / Lapsed Trials`
                                : c.targetAudience === 'FIRST_PAID_ONLY'
                                ? 'First Paid Upgrade Only'
                                : 'All Publishers'}
                            </div>
                            <div className="text-[11px] text-[#5f6368]">
                              Scope: {c.applicableScope.replace(/_/g, ' ')}
                            </div>
                          </td>

                          <td className="py-3 px-3 font-mono text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                            <div>{c.validityMonths} mo window</div>
                            <div>exp {fmtShortDate(c.expiresAt)}</div>
                          </td>

                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                              {c.redemptionCount}
                              {c.maxGlobalRedemptions ? ` / ${c.maxGlobalRedemptions}` : ''} used
                            </div>
                            <div className="text-[11px] text-[#5f6368]">
                              {fmtCurrency(c.totalDiscountGivenInr)} saved
                            </div>
                          </td>

                          <td className="py-3 px-3">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#202124] dark:text-[#f8f9fa]">
                              <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                              {displayStatus}
                            </span>
                            {c.exhaustedByEmail && (
                              <div className="text-[11px] font-mono text-[#b45309] dark:text-[#fbbf24] truncate max-w-[160px]">
                                by {c.exhaustedByEmail}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                            {c.status !== 'EXHAUSTED' && !isExpired && (
                              <button
                                type="button"
                                onClick={() => handleCouponToggle(c)}
                                className="text-xs font-semibold text-[#1a73e8] hover:underline cursor-pointer"
                              >
                                {c.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                              </button>
                            )}
                            {c.redemptionCount === 0 && (
                              <button
                                type="button"
                                onClick={() => handleCouponDelete(c)}
                                className="text-xs font-semibold text-[#d93025] hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Coupon Redemption Ledger */}
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                Coupon Redemption Audit Ledger ({couponRedemptions.length})
              </h3>
            </div>
            {couponRedemptions.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                No coupon redemptions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                      <th className="py-2.5 px-4">Redeemed At</th>
                      <th className="py-2.5 px-3">Code</th>
                      <th className="py-2.5 px-3">Publisher</th>
                      <th className="py-2.5 px-3">Order Scope</th>
                      <th className="py-2.5 px-3 text-right">Original</th>
                      <th className="py-2.5 px-3 text-right">Discount</th>
                      <th className="py-2.5 px-4 text-right">Paid Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                    {couponRedemptions.slice(0, 100).map((r) => (
                      <tr key={r.redemptionId} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-2.5 px-4 font-mono text-[11px] text-[#5f6368] whitespace-nowrap">
                          {fmtDateTime(r.redeemedAt)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#202124] dark:text-[#f8f9fa]">
                          {r.code}
                        </td>
                        <td className="py-2.5 px-3 text-[#202124] dark:text-[#f8f9fa]">
                          {r.email || r.uid}
                        </td>
                        <td className="py-2.5 px-3 text-[#5f6368] dark:text-[#9aa0a6]">
                          {r.purpose.replace(/_/g, ' ')}
                          {r.planId ? ` · ${r.planId}` : ''}
                          {r.packId ? ` · ${r.packId}` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5f6368]">
                          {fmtCurrency(r.originalSubtotalInr)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#137333] dark:text-[#81c995]">
                          -{fmtCurrency(r.discountInr)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#202124] dark:text-[#f8f9fa]">
                          {fmtCurrency(r.finalTotalInr)}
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

      {/* TAB 7: OPT-IN MARKETING CONTACTS */}
      {activeTab === 'marketing' && (
        <div className="space-y-5">
          <div className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#1a73e8]" />
                <span>Opt-In Marketing Contacts (Consent Ledger)</span>
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 leading-relaxed">
                Stores only email addresses where users explicitly opted in via an unchecked-by-default consent checkbox during sign-up, onboarding, portal preferences, or account deletion. Workspace personal data is never stored here.
              </p>
            </div>
            <button
              type="button"
              disabled={filteredMarketingContacts.length === 0}
              onClick={() => AdminPanelService.exportMarketingContactsCsv(filteredMarketingContacts)}
              className="h-9 px-3.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Marketing CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Subscribed (Opted-In)</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#137333] dark:text-[#81c995] mt-1">
                {subscribedMarketingCount}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1">
                Eligible for product &amp; offer campaigns
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Unsubscribed</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#b45309] dark:text-[#fbbf24] mt-1">
                {unsubscribedMarketingCount}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1">
                Opted out (excluded from mailings)
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6]">Total Consent Records</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-1">
                {marketingContacts.length}
              </div>
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1">
                Auditable timestamp &amp; source stored
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'SUBSCRIBED', label: `Subscribed (${subscribedMarketingCount})` },
                  { id: 'ALL', label: `All Records (${marketingContacts.length})` },
                  { id: 'UNSUBSCRIBED', label: `Unsubscribed (${unsubscribedMarketingCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMarketingFilter(f.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    marketingFilter === f.id
                      ? 'bg-[#e8f0fe] dark:bg-[#1e293b] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8] font-semibold'
                      : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={marketingSearch}
                onChange={(e) => setMarketingSearch(e.target.value)}
                placeholder="Search email or consent source..."
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-2.5 px-4">Email Address</th>
                    <th className="py-2.5 px-3">Consent Status</th>
                    <th className="py-2.5 px-3">Consent Source</th>
                    <th className="py-2.5 px-3">Policy Version</th>
                    <th className="py-2.5 px-3">Consented / Updated</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {filteredMarketingContacts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        No opt-in marketing contacts found matching this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredMarketingContacts.map((c) => (
                      <tr key={c.contactId} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-3 px-4 font-mono font-semibold text-[#202124] dark:text-[#f8f9fa]">
                          {c.email}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {c.consentGranted ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#137333] dark:text-[#81c995]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#137333]" />
                              Subscribed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b45309] dark:text-[#fbbf24]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#d97706]" />
                              Unsubscribed
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-[#202124] dark:text-[#f8f9fa] font-mono text-[11px]">
                          {c.consentSource.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                          {c.consentTextVersion}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#5f6368] dark:text-[#9aa0a6] whitespace-nowrap">
                          <div>{fmtDateTime(c.consentGranted ? c.consentedAt : c.updatedAt)}</div>
                          {!c.consentGranted && c.unsubscribedAt && (
                            <div className="text-[10px]">Opted out {fmtShortDate(c.unsubscribedAt)}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleDeleteMarketingContact(c)}
                            className="text-xs font-semibold text-[#d93025] hover:underline cursor-pointer"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: OFFICE SUPPORT TEAM */}
      {activeTab === 'support_team' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Add Office Support Team Member
                </h2>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                  Support staff can configure user settings and resolve support tickets from{' '}
                  <span className="font-mono">/admin/support</span>. They cannot access billing,
                  plans, credits, coupons, or suspend/delete accounts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('/admin/support')}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold text-[#1a73e8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                <span>Open Support Desk</span>
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return;
                setStaffSaving(true);
                setErrorMsg(null);
                try {
                  await UserSettingsAssistService.addOrUpdateSupportStaff({
                    uid: staffSelectedUid || undefined,
                    email: staffEmailInput,
                    displayName: staffNameInput,
                    notes: staffNotesInput,
                    actor: {
                      uid: user.uid,
                      email: user.email || '',
                      displayName: user.displayName || 'Platform Admin',
                      role: 'platform_admin',
                    },
                  });
                  setStaffSelectedUid('');
                  setStaffEmailInput('');
                  setStaffNameInput('');
                  setStaffNotesInput('');
                  const refreshed = await UserSettingsAssistService.listSupportStaff();
                  setSupportStaff(refreshed);
                  showToast('Office Support Team access granted.');
                } catch (err: any) {
                  setErrorMsg(err?.message || 'Unable to add support team member.');
                } finally {
                  setStaffSaving(false);
                }
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs"
            >
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-[#5f6368] mb-1">
                  Pick Existing User (Optional)
                </label>
                <select
                  value={staffSelectedUid}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setStaffSelectedUid(uid);
                    const matched = snapshot?.users.find((u) => u.uid === uid);
                    if (matched) {
                      setStaffEmailInput(matched.email || '');
                      setStaffNameInput(matched.displayName || '');
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa]"
                >
                  <option value="">Select user account...</option>
                  {(snapshot?.users || [])
                    .filter((u) => !u.isAdminAccount && u.email)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.email})
                      </option>
                    ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-[#5f6368] mb-1">
                  Staff Email
                </label>
                <input
                  type="email"
                  required
                  value={staffEmailInput}
                  onChange={(e) => setStaffEmailInput(e.target.value)}
                  placeholder="staff@organization.com"
                  className="w-full h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-[#5f6368] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={staffNameInput}
                  onChange={(e) => setStaffNameInput(e.target.value)}
                  placeholder="Staff name"
                  className="w-full h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-[#5f6368] mb-1">
                  Desk Note
                </label>
                <input
                  type="text"
                  value={staffNotesInput}
                  onChange={(e) => setStaffNotesInput(e.target.value)}
                  placeholder="e.g. Onboarding Desk"
                  className="w-full h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa]"
                />
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={staffSaving}
                  className="w-full h-9 px-3 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{staffSaving ? 'Saving...' : 'Grant Access'}</span>
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
              Active & Paused Support Staff ({supportStaff.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#e0e3e7] dark:border-[#3c4043] text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6]">
                    <th className="py-2.5 px-4">Staff Member</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Desk Note</th>
                    <th className="py-2.5 px-3">Added By</th>
                    <th className="py-2.5 px-3">Updated</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
                  {supportStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                        No Office Support Team accounts added yet. Use the form above to authorize staff.
                      </td>
                    </tr>
                  ) : (
                    supportStaff.map((member) => (
                      <tr key={member.uid} className="hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                            {member.displayName}
                          </div>
                          <div className="text-[11px] text-[#5f6368] font-mono">
                            {member.email} · {member.uid}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              member.status === 'active'
                                ? 'text-[#137333] dark:text-[#81c995]'
                                : 'text-[#d97706] dark:text-[#fbbf24]'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                member.status === 'active' ? 'bg-[#137333]' : 'bg-[#d97706]'
                              }`}
                            />
                            {member.status === 'active' ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[#5f6368] dark:text-[#9aa0a6]">
                          {member.notes || '—'}
                        </td>
                        <td className="py-3 px-3 text-[11px] font-mono text-[#5f6368]">
                          {member.addedByEmail || '—'}
                        </td>
                        <td className="py-3 px-3 text-[11px] font-mono text-[#5f6368]">
                          {fmtShortDate(member.updatedAt || member.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!user) return;
                                const nextStatus =
                                  member.status === 'active' ? 'inactive' : 'active';
                                try {
                                  await UserSettingsAssistService.setSupportStaffStatus(
                                    member,
                                    nextStatus,
                                    {
                                      uid: user.uid,
                                      email: user.email || '',
                                      displayName: user.displayName || 'Platform Admin',
                                      role: 'platform_admin',
                                    }
                                  );
                                  setSupportStaff((prev) =>
                                    prev.map((m) =>
                                      m.uid === member.uid ? { ...m, status: nextStatus } : m
                                    )
                                  );
                                  showToast(
                                    `${member.displayName} marked ${
                                      nextStatus === 'active' ? 'Active' : 'Paused'
                                    }.`
                                  );
                                } catch (err: any) {
                                  setErrorMsg(err?.message || 'Failed to update staff status.');
                                }
                              }}
                              className="text-xs font-semibold text-[#1a73e8] hover:underline cursor-pointer"
                            >
                              {member.status === 'active' ? 'Pause' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!user) return;
                                try {
                                  await UserSettingsAssistService.removeSupportStaff(member, {
                                    uid: user.uid,
                                    email: user.email || '',
                                    displayName: user.displayName || 'Platform Admin',
                                    role: 'platform_admin',
                                  });
                                  setSupportStaff((prev) =>
                                    prev.filter((m) => m.uid !== member.uid)
                                  );
                                  showToast(`Removed support access for ${member.displayName}.`);
                                } catch (err: any) {
                                  setErrorMsg(err?.message || 'Failed to remove staff access.');
                                }
                              }}
                              className="text-xs font-semibold text-[#d93025] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 9: OPERATIONS SUITE LAUNCHPAD */}
      {activeTab === 'tools' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              title: 'Billing Catalog & Margin Guard',
              desc: 'Configure plan pricing, unit cost margins, add-on packs, promotional grants, and GST invoices.',
              href: '/admin/billing',
              icon: <CreditCard className="w-4 h-4 text-[#1a73e8]" />,
            },
            {
              title: 'Platform Config & Broadcast Capacity',
              desc: 'Manage broadcast upload quota pools, tenant onboarding records, and launch gates.',
              href: '/admin/platform',
              icon: <Sliders className="w-4 h-4 text-[#1a73e8]" />,
            },
            {
              title: 'Support & Escalation Desk',
              desc: 'Review publisher support tickets, billing disputes, and severity escalations.',
              href: '/admin/support',
              icon: <LifeBuoy className="w-4 h-4 text-[#1a73e8]" />,
            },
            {
              title: 'Wire Feeds Administration',
              desc: 'Manage syndicated press wire sources, ingestion schedules, and editorial feed quality.',
              href: '/admin/wire-feeds',
              icon: <Rss className="w-4 h-4 text-[#1a73e8]" />,
            },
            {
              title: 'Launch Readiness Checklist',
              desc: 'Inspect system health verifications, commercial readiness, and compliance posture.',
              href: '/admin/readiness',
              icon: <ClipboardCheck className="w-4 h-4 text-[#1a73e8]" />,
            },
            {
              title: 'Executive Analytics & MIS',
              desc: 'View cross-tenant revenue analytics, content velocity, and custom MIS exports.',
              href: '/admin/analytics/executive',
              icon: <Users className="w-4 h-4 text-[#1a73e8]" />,
            },
          ].map((tool) => (
            <button
              key={tool.href}
              type="button"
              onClick={() => navigateTo(tool.href)}
              className="p-5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] hover:border-[#1a73e8] text-left transition-colors cursor-pointer flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#202124] dark:text-[#f8f9fa]">
                    {tool.icon}
                    <span>{tool.title}</span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#5f6368]" />
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">{tool.desc}</p>
              </div>
              <span className="text-xs font-semibold text-[#1a73e8]">{tool.href}</span>
            </button>
          ))}
        </div>
      )}

      {/* User 360° Inspector Drawer */}
      <UserInspectorDrawer
        user={inspectedUser}
        onClose={() => setInspectedUid(null)}
        onOpenPlanModal={(u) => setPlanModalUser(u)}
        onOpenCreditModal={(u, prefill) =>
          setCreditModalState({ user: u, disputeRef: prefill?.disputeRef, reason: prefill?.reason })
        }
        onOpenCouponModal={(u) =>
          openCouponCreator({
            type: 'SPECIAL_SINGLE_USE',
            targetAudience: u.email ? 'SPECIFIC_EMAIL' : 'INACTIVE_USERS',
            targetEmail: u.email || undefined,
            discountMode: 'PERCENT',
            discountValue: 20,
            validityMonths: 1,
            description: `Special exclusive discount for ${u.displayName}`,
          })
        }
        onOpenSettingsModal={(u) => setSettingsModalUser(u)}
        onOpenStatusModal={(u, action) => setStatusModalState({ user: u, action })}
        onResolveFailure={handleResolveFailure}
      />

      {/* Action Modals */}
      <PlanUpgradeModal
        isOpen={Boolean(planModalUser)}
        onClose={() => setPlanModalUser(null)}
        targetUser={planModalUser}
        onSubmit={handlePlanSubmit}
      />

      <ManualCreditModal
        isOpen={Boolean(creditModalState)}
        onClose={() => setCreditModalState(null)}
        targetUser={creditModalState?.user || null}
        initialDisputeRef={creditModalState?.disputeRef}
        initialReason={creditModalState?.reason}
        onSubmit={handleCreditSubmit}
      />

      <AccountStatusModal
        isOpen={Boolean(statusModalState)}
        onClose={() => setStatusModalState(null)}
        targetUser={statusModalState?.user || null}
        actionType={statusModalState?.action || 'suspend'}
        onSubmit={handleStatusSubmit}
      />

      <CouponCreateModal
        isOpen={couponModalOpen}
        onClose={() => setCouponModalOpen(false)}
        prefill={couponModalPrefill}
        onSubmit={handleCouponCreate}
      />

      <UserSettingsEditorModal
        isOpen={Boolean(settingsModalUser)}
        targetUser={
          settingsModalUser
            ? {
                uid: settingsModalUser.uid,
                tenantId: settingsModalUser.tenantId,
                email: settingsModalUser.email,
                displayName: settingsModalUser.displayName,
              }
            : null
        }
        actor={{
          uid: user?.uid || '',
          email: user?.email || '',
          displayName: user?.displayName || 'Platform Admin',
          role: 'platform_admin',
        }}
        onClose={() => setSettingsModalUser(null)}
        onSaved={(sectionLabel) => {
          showToast(`${sectionLabel} updated successfully.`);
        }}
      />
    </div>
  );
};
