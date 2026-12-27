/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Platform Admin Control Center Data & Action Service
 * Aggregates authoritative server billing/quota/failure/audit state with bounded
 * Firestore collection queries for strict 2-admin operational oversight.
 */

import { collection, deleteDoc, doc, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { isPlatformAdminEmail } from './authService';
import { PlanCatalogService } from './planCatalogService';
import { authFetch } from '../utils/authFetch';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import type { MarketingContactRecord, MarketingConsentSource } from './marketingConsentService';
import type { BillingInterval, PublishingPlanId } from '../types/billing';

export type { MarketingContactRecord, MarketingConsentSource };

export type AdminAccountStatus = 'active' | 'suspended' | 'deleted' | 'invited';

export interface ServerSubscriptionSnapshot {
  uid: string;
  tenantId: string;
  email?: string;
  planId: PublishingPlanId;
  billingInterval: BillingInterval;
  status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  source: string;
  paymentId?: string;
  orderId?: string;
  amountPaidInr: number;
  walletBalanceInr: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  editionsUsed: number;
  videosUsed: number;
  deskOpsUsed: number;
  bonusEditions: number;
  bonusVideos: number;
  bonusDeskOps: number;
  manualCreditsInr?: number;
  hasUsedFreeTrial?: boolean;
  lastActivityAt?: string;
  lastLoginAt?: string;
  reason?: string;
  grantedBy?: string;
  updatedAt: string;
}

export interface ServerUserStateSnapshot {
  uid: string;
  email?: string;
  tenantId?: string;
  status: 'active' | 'suspended' | 'deleted';
  reason?: string;
  updatedBy: string;
  updatedAt: string;
  suspendedAt?: string;
  deletedAt?: string;
  lastLoginAt?: string;
  lastActivityAt?: string;
  lastActivityType?: string;
}

export interface AdminFailureRecord {
  failureId: string;
  uid: string;
  tenantId: string;
  email?: string;
  category: 'VIDEO' | 'EDITION' | 'PAYMENT' | 'STUDIO';
  operation: string;
  entityId?: string;
  title?: string;
  errorMessage: string;
  errorCode?: string;
  severity: 'critical' | 'warning';
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  createdAt: string;
  source: 'server' | 'firestore_video_queue' | 'firestore_production' | 'firestore_payment';
}

export type CouponType = 'CAMPAIGN_MULTI_USER' | 'SPECIAL_SINGLE_USE';
export type CouponDiscountMode = 'PERCENT' | 'FIXED_INR';
export type CouponTargetAudience =
  | 'ALL_USERS'
  | 'INACTIVE_USERS'
  | 'FIRST_PAID_ONLY'
  | 'SPECIFIC_EMAIL';
export type CouponScope = 'ALL' | 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
export type CouponStatus = 'ACTIVE' | 'DISABLED' | 'EXHAUSTED' | 'EXPIRED';

export interface PromoCouponRecord {
  couponId: string;
  code: string;
  type: CouponType;
  discountMode: CouponDiscountMode;
  discountValue: number;
  maxDiscountInr?: number;
  minOrderInr?: number;
  applicableScope: CouponScope;
  targetAudience: CouponTargetAudience;
  targetEmail?: string;
  inactivityDaysThreshold?: number;
  validityMonths: number;
  validFrom: string;
  expiresAt: string;
  maxGlobalRedemptions: number | null;
  maxRedemptionsPerUser: 1;
  redemptionCount: number;
  redeemedByUids: string[];
  redeemedByEmails: string[];
  totalDiscountGivenInr: number;
  status: CouponStatus;
  exhaustedAt?: string;
  exhaustedByUid?: string;
  exhaustedByEmail?: string;
  description?: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface CouponRedemptionRecord {
  redemptionId: string;
  couponId: string;
  code: string;
  couponType: CouponType;
  uid: string;
  tenantId: string;
  email?: string;
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
  planId?: PublishingPlanId;
  billingInterval?: BillingInterval;
  packId?: string;
  orderId: string;
  paymentId?: string;
  originalSubtotalInr: number;
  discountInr: number;
  discountedSubtotalInr: number;
  gstInr: number;
  finalTotalInr: number;
  redeemedAt: string;
}

export interface AdminAuditLogEntry {
  auditId: string;
  actorUid: string;
  actorEmail: string;
  action:
    | 'SUSPEND_USER'
    | 'ACTIVATE_USER'
    | 'DELETE_USER'
    | 'UPGRADE_PLAN'
    | 'ADD_CREDITS'
    | 'RESOLVE_FAILURE'
    | 'CREATE_COUPON'
    | 'TOGGLE_COUPON'
    | 'DELETE_COUPON';
  targetUid: string;
  targetEmail?: string;
  targetTenantId?: string;
  reason: string;
  disputeRef?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface AdminUserVideoItem {
  id: string;
  title: string;
  status: string;
  youtubeUrl?: string;
  error?: string;
  timestamp: string;
  source: 'broadcast' | 'queue';
}

export interface AdminUserEditionItem {
  id: string;
  title: string;
  status: string;
  dateKey?: string;
  pageCount?: number;
  error?: string;
  timestamp: string;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  displayName: string;
  tenantId: string;
  organizationName: string;
  isAdminAccount: boolean;
  accountStatus: AdminAccountStatus;
  accountStatusReason?: string;
  planId: PublishingPlanId;
  planName: string;
  planStatus: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED' | 'UNPAID';
  billingInterval: BillingInterval;
  planSource: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  grantedBy?: string;
  planReason?: string;
  walletBalanceInr: number;
  amountPaidInr: number;
  manualCreditsInr: number;
  bonusEditions: number;
  bonusVideos: number;
  bonusDeskOps: number;
  videosCreatedCount: number;
  videosUsedQuota: number;
  videosLimit: number;
  videosFailedCount: number;
  editionsCreatedCount: number;
  editionsUsedQuota: number;
  editionsLimit: number;
  editionsFailedCount: number;
  deskOpsUsed: number;
  deskOpsLimit: number;
  productionJobsCount: number;
  productionFailedCount: number;
  paymentCount: number;
  paymentFailedCount: number;
  openSupportCasesCount: number;
  totalFailuresCount: number;
  unresolvedFailuresCount: number;
  createdAt?: string;
  lastLoginAt?: string;
  lastActivityAt?: string;
  daysSinceActive: number | null;
  isPaidAccount: boolean;
  isInactive: boolean;
  isPaidButInactive: boolean;
  isTrialUsedUnpaid: boolean;
  videoItems: AdminUserVideoItem[];
  editionItems: AdminUserEditionItem[];
  failures: AdminFailureRecord[];
}

export interface AdminDashboardSnapshot {
  users: AdminUserSummary[];
  failures: AdminFailureRecord[];
  auditLogs: AdminAuditLogEntry[];
  metrics: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    deletedUsers: number;
    paidSubscribers: number;
    trialUsers: number;
    inactiveUsers: number;
    paidButInactiveUsers: number;
    trialUsedUnpaidUsers: number;
    totalVideosCreated: number;
    totalVideosFailed: number;
    totalEditionsCreated: number;
    totalEditionsFailed: number;
    unresolvedFailures: number;
    totalFailures: number;
    totalGatewayRevenueInr: number;
    totalWalletLiabilityInr: number;
    totalManualCreditsInr: number;
    openSupportCases: number;
  };
  fetchedAt: string;
}

const PLAN_LABELS: Record<PublishingPlanId, string> = {
  BASIC: 'Free Trial',
  PAY_AS_YOU_GO: 'Pay As You Go',
  STANDARD: 'Newsroom Pro',
  BROADCAST_PRO: 'Broadcast Pro',
  PREMIUM: 'Media House Max',
  CREATOR: 'Creator Legacy',
  ENTERPRISE: 'Enterprise Legacy',
};

function computeDaysSince(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((Date.now() - ms) / 86400_000));
}

function maxIsoDate(...dates: Array<string | undefined | null>): string | undefined {
  let bestIso: string | undefined;
  let bestMs = 0;
  for (const d of dates) {
    if (!d) continue;
    const ms = new Date(d).getTime();
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      bestIso = d;
    }
  }
  return bestIso;
}

const GENERIC_SHARED_TENANT_IDS = new Set([
  'tenant-primary',
  'tenant-default',
  'tenant_default',
  'default',
  'primary',
  'tenant-metro-chronicle',
]);

function isGenericSharedTenantId(id?: string | null): boolean {
  if (!id) return true;
  return GENERIC_SHARED_TENANT_IDS.has(String(id).trim().toLowerCase());
}

async function fetchBoundedCollection(collectionName: string, maxRows = 500): Promise<any[]> {
  if (!isFirebaseConfigured || !db) return [];
  try {
    const snap = await getDocs(query(collection(db, collectionName), limit(maxRows)));
    return snap.docs.map((d) => ({ __docId: d.id, ...d.data() }));
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('permission-denied') || msg.includes('insufficient permissions')) {
      try {
        handleFirestoreError(err, OperationType.LIST, collectionName);
      } catch {
        // Non-fatal fallback so other collections & server data still load
      }
    }
    return [];
  }
}

async function safeParseJsonResponse(resp: Response | null): Promise<{
  okJson: boolean;
  data: any;
  isHtmlFallback: boolean;
}> {
  if (!resp) {
    return { okJson: false, data: null, isHtmlFallback: true };
  }
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const rawText = await resp.text().catch(() => '');
  if (contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(rawText)) {
    return { okJson: false, data: null, isHtmlFallback: true };
  }
  if (!rawText.trim()) {
    return { okJson: true, data: {}, isHtmlFallback: false };
  }
  try {
    return { okJson: true, data: JSON.parse(rawText), isHtmlFallback: false };
  } catch {
    return { okJson: false, data: null, isHtmlFallback: false };
  }
}

export const AdminPanelService = {
  async loadDashboardSnapshot(inactiveThresholdDays = 14): Promise<AdminDashboardSnapshot> {
    const [
      serverResp,
      fsUsers,
      fsTenants,
      fsBroadcasts,
      fsVideoQueue,
      fsEditions,
      fsPdfQuotas,
      fsProdJobs,
      fsSubs,
      fsPayments,
      fsSupportCases,
    ] = await Promise.all([
      authFetch('/api/admin/overview', { method: 'GET' }).catch(() => null),
      fetchBoundedCollection('users', 500),
      fetchBoundedCollection('tenants', 500),
      fetchBoundedCollection('youtube_broadcasts', 500),
      fetchBoundedCollection('youtube_video_queue', 500),
      fetchBoundedCollection('newspaperEditions', 500),
      fetchBoundedCollection('editionPdfQuotas', 500),
      fetchBoundedCollection('productionJobs', 500),
      fetchBoundedCollection('publisherSubscriptions', 500),
      fetchBoundedCollection('paymentTransactions', 500),
      fetchBoundedCollection('supportCases', 300),
    ]);

    const parsed = await safeParseJsonResponse(serverResp);
    if (serverResp && !serverResp.ok && parsed.okJson && (serverResp.status === 401 || serverResp.status === 403)) {
      throw new Error(parsed.data?.error || `Failed to load admin overview (HTTP ${serverResp.status}).`);
    }

    const serverData = parsed.okJson && serverResp?.ok ? parsed.data : null;
    const serverSubs: ServerSubscriptionSnapshot[] = Array.isArray(serverData?.subscriptions)
      ? serverData.subscriptions
      : [];
    const serverStates: ServerUserStateSnapshot[] = Array.isArray(serverData?.userStates)
      ? serverData.userStates
      : fsUsers
          .filter((u) => u.status === 'suspended' || u.status === 'deleted' || u.lastActivityAt || u.lastLoginAt)
          .map((u) => ({
            uid: String(u.uid || u.__docId || ''),
            email: typeof u.email === 'string' ? u.email : undefined,
            tenantId: String(u.activeTenantId || `tenant_${u.uid || u.__docId}`),
            status:
              u.status === 'suspended' || u.status === 'deleted'
                ? u.status
                : ('active' as const),
            reason: u.suspendedReason || u.deletedReason || undefined,
            updatedBy: 'firestore',
            updatedAt: String(u.updatedAt || u.createdAt || new Date().toISOString()),
            suspendedAt: u.suspendedAt,
            deletedAt: u.deletedAt,
            lastLoginAt: u.lastLoginAt,
            lastActivityAt: u.lastActivityAt,
          }));
    const serverFailures: any[] = Array.isArray(serverData?.failures) ? serverData.failures : [];
    let auditLogs: AdminAuditLogEntry[] = Array.isArray(serverData?.auditLogs) ? serverData.auditLogs : [];
    if (!serverData && auditLogs.length === 0) {
      const fsAuditLogs = await fetchBoundedCollection('auditLogs', 200);
      auditLogs = fsAuditLogs
        .map((a) => ({
          auditId: String(a.auditId || a.__docId || ''),
          actorUid: String(a.actorId || a.actorUid || ''),
          actorEmail: String(a.actorEmail || a.actorId || ''),
          action: (a.action || 'UPGRADE_PLAN') as AdminAuditLogEntry['action'],
          targetUid: String(a.targetUid || a.entityId || ''),
          targetEmail: typeof a.targetEmail === 'string' ? a.targetEmail : undefined,
          targetTenantId: typeof a.tenantId === 'string' ? a.tenantId : undefined,
          reason: String(a.reason || a.summary || a.action || ''),
          timestamp: String(a.timestamp || a.createdAt || ''),
        }))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }

    // Collect every known UID across Firestore users, server subscriptions, and server states
    const fsUserByUid = new Map<string, any>();
    const uidByEmail = new Map<string, string>();
    const tenantOwners = new Map<string, Set<string>>();
    for (const u of fsUsers) {
      const uid = String(u.uid || u.__docId || '');
      if (!uid) continue;
      fsUserByUid.set(uid, u);
      if (typeof u.email === 'string' && u.email) {
        uidByEmail.set(u.email.trim().toLowerCase(), uid);
      }
      const rawTid = typeof u.activeTenantId === 'string' ? u.activeTenantId.trim() : '';
      if (rawTid && !isGenericSharedTenantId(rawTid)) {
        const owners = tenantOwners.get(rawTid) || new Set<string>();
        owners.add(uid);
        tenantOwners.set(rawTid, owners);
      }
      const canonicalTid = `tenant_${uid}`;
      const canonicalOwners = tenantOwners.get(canonicalTid) || new Set<string>();
      canonicalOwners.add(uid);
      tenantOwners.set(canonicalTid, canonicalOwners);
    }

    // Only map tenantId -> uid when strictly unique (1 owner) and never a generic fallback ID
    const uidByTenant = new Map<string, string>();
    for (const [tid, owners] of tenantOwners.entries()) {
      if (owners.size === 1) {
        uidByTenant.set(tid, Array.from(owners)[0]);
      }
    }

    // Lookup maps strictly isolated by uid (and unique non-generic tenantId only)
    const isBetterSub = (candidate: any, existing: any): boolean => {
      if (!existing) return true;
      const candDocId = String(candidate.subscriptionId || candidate.__docId || '');
      const existDocId = String(existing.subscriptionId || existing.__docId || '');
      const candCanonical = Boolean(candidate.uid && candDocId === `sub_${candidate.uid}`);
      const existCanonical = Boolean(existing.uid && existDocId === `sub_${existing.uid}`);
      if (candCanonical !== existCanonical) return candCanonical;
      return String(candidate.updatedAt || '').localeCompare(String(existing.updatedAt || '')) >= 0;
    };

    const serverSubByUid = new Map<string, ServerSubscriptionSnapshot>();
    const serverSubByTenant = new Map<string, ServerSubscriptionSnapshot>();
    for (const s of serverSubs) {
      if (s.uid && isBetterSub(s, serverSubByUid.get(s.uid))) {
        serverSubByUid.set(s.uid, s);
      }
      if (s.tenantId && !isGenericSharedTenantId(s.tenantId) && isBetterSub(s, serverSubByTenant.get(s.tenantId))) {
        serverSubByTenant.set(s.tenantId, s);
      }
    }

    const fsSubByUid = new Map<string, any>();
    const fsSubByTenant = new Map<string, any>();
    for (const fsSub of fsSubs) {
      const subUid = fsSub.uid ? String(fsSub.uid).trim() : '';
      const subTid = fsSub.tenantId ? String(fsSub.tenantId).trim() : '';
      if (subUid && isBetterSub(fsSub, fsSubByUid.get(subUid))) {
        fsSubByUid.set(subUid, fsSub);
      }
      if (subTid && !isGenericSharedTenantId(subTid) && isBetterSub(fsSub, fsSubByTenant.get(subTid))) {
        fsSubByTenant.set(subTid, fsSub);
      }
    }

    const stateByUid = new Map<string, ServerUserStateSnapshot>();
    for (const st of serverStates) {
      if (st.uid) stateByUid.set(st.uid, st);
    }

    const tenantById = new Map<string, any>();
    for (const t of fsTenants) {
      const tid = String(t.tenantId || t.__docId || '');
      if (tid && !isGenericSharedTenantId(tid)) tenantById.set(tid, t);
    }

    const allUids = new Set<string>();
    for (const uid of fsUserByUid.keys()) allUids.add(uid);
    for (const s of serverSubs) {
      if (s.uid && !isGenericSharedTenantId(s.uid)) allUids.add(s.uid);
    }
    for (const st of serverStates) {
      if (st.uid) allUids.add(st.uid);
    }
    for (const fSub of fsSubs) {
      const subUid = fSub.uid ? String(fSub.uid).trim() : '';
      if (subUid && !isGenericSharedTenantId(subUid)) allUids.add(subUid);
    }

    // Map helper to resolve a record to a uid (never collapses onto shared fallback tenants)
    const resolveUid = (uid?: string, tenantId?: string, email?: string): string => {
      if (uid && allUids.has(uid)) return uid;
      if (uid && uid.startsWith('tenant_')) {
        const stripped = uid.slice(7);
        if (allUids.has(stripped)) return stripped;
      }
      if (tenantId && !isGenericSharedTenantId(tenantId)) {
        if (uidByTenant.has(tenantId)) return uidByTenant.get(tenantId)!;
        if (tenantId.startsWith('tenant_')) {
          const stripped = tenantId.slice(7);
          if (allUids.has(stripped)) return stripped;
        }
      }
      if (email && uidByEmail.has(email.trim().toLowerCase())) {
        return uidByEmail.get(email.trim().toLowerCase())!;
      }
      return uid || (tenantId && !isGenericSharedTenantId(tenantId) ? tenantId : 'unknown');
    };

    // Index broadcasts, video queue, editions, quotas, prodJobs, payments, supportCases by resolved UID
    const videoItemsByUid = new Map<string, AdminUserVideoItem[]>();
    const videoFailedCountByUid = new Map<string, number>();
    const seenVideoIds = new Set<string>();

    const allFailures: AdminFailureRecord[] = serverFailures.map((f) => ({
      ...f,
      source: 'server' as const,
    }));
    const seenFailureKeys = new Set<string>(
      allFailures.map((f) => `${f.uid}::${f.operation}::${f.entityId || f.title || ''}`)
    );

    const pushVideo = (uid: string, item: AdminUserVideoItem) => {
      const list = videoItemsByUid.get(uid) || [];
      list.push(item);
      videoItemsByUid.set(uid, list);
    };

    const seenFailedVideoKeys = new Set<string>();
    const seenFailedEditionKeys = new Set<string>();

    for (const b of fsBroadcasts) {
      const uid = resolveUid(b.createdBy, b.tenantId);
      const vidId = String(b.videoId || b.__docId || '');
      if (vidId) seenVideoIds.add(`${uid}::${vidId}`);
      const status = String(b.status || 'published');
      const isFailed = status.toLowerCase() === 'failed';
      if (isFailed) {
        const key = `${uid}::${vidId}`;
        if (!seenFailedVideoKeys.has(key)) {
          seenFailedVideoKeys.add(key);
          videoFailedCountByUid.set(uid, (videoFailedCountByUid.get(uid) || 0) + 1);
        }
      }
      pushVideo(uid, {
        id: vidId,
        title: String(b.title || 'Broadcast Video'),
        status,
        youtubeUrl: b.youtubeUrl,
        timestamp: String(b.publishedAt || b.createdAt || ''),
        source: 'broadcast',
      });
    }

    for (const qItem of fsVideoQueue) {
      const uid = resolveUid(qItem.userId, qItem.tenantId);
      const jobId = String(qItem.jobId || qItem.__docId || '');
      const status = String(qItem.status || 'QUEUED').toUpperCase();
      const isFailed = status === 'FAILED' || status === 'CANCELLED';
      if (isFailed) {
        const key = `${uid}::${jobId}`;
        if (!seenFailedVideoKeys.has(key)) {
          seenFailedVideoKeys.add(key);
          videoFailedCountByUid.set(uid, (videoFailedCountByUid.get(uid) || 0) + 1);
        }
        const failKey = `${uid}::VIDEO_QUEUE_JOB::${jobId}`;
        if (!seenFailureKeys.has(failKey)) {
          seenFailureKeys.add(failKey);
          allFailures.push({
            failureId: `fs_vq_${jobId}`,
            uid,
            tenantId: String(qItem.tenantId || `tenant_${uid}`),
            email: fsUserByUid.get(uid)?.email || serverSubByUid.get(uid)?.email,
            category: 'VIDEO',
            operation: 'YOUTUBE_QUEUE_JOB',
            entityId: jobId,
            title: String(qItem.title || 'Broadcast Video Job'),
            errorMessage: String(qItem.error || qItem.stageMessage || `Job ended with status ${status}`),
            severity: status === 'FAILED' ? 'critical' : 'warning',
            resolved: false,
            createdAt: String(qItem.completedAt || qItem.updatedAt || qItem.createdAt || new Date().toISOString()),
            source: 'firestore_video_queue',
          });
        }
      }
      // Avoid double counting published videos already in broadcasts
      if (!(qItem.videoId && seenVideoIds.has(`${uid}::${qItem.videoId}`))) {
        pushVideo(uid, {
          id: jobId,
          title: String(qItem.title || 'Queued Video'),
          status,
          youtubeUrl: qItem.youtubeUrl,
          error: qItem.error,
          timestamp: String(qItem.completedAt || qItem.updatedAt || qItem.createdAt || ''),
          source: 'queue',
        });
      }
    }

    const editionItemsByUid = new Map<string, AdminUserEditionItem[]>();
    const editionQuotaCountByUid = new Map<string, number>();
    const editionLatestActivityByUid = new Map<string, string>();
    const editionFailedCountByUid = new Map<string, number>();

    for (const ed of fsEditions) {
      const uid = resolveUid(ed.createdBy || ed.userId, ed.tenantId);
      const edId = String(ed.editionId || ed.__docId || '');
      const status = String(ed.status || 'draft');
      const isFailed = status.toLowerCase().includes('fail');
      if (isFailed) {
        const key = `${uid}::${edId}`;
        if (!seenFailedEditionKeys.has(key)) {
          seenFailedEditionKeys.add(key);
          editionFailedCountByUid.set(uid, (editionFailedCountByUid.get(uid) || 0) + 1);
        }
      }
      const ts = String(ed.updatedAt || ed.createdAt || ed.editionDate || '');
      editionLatestActivityByUid.set(uid, maxIsoDate(editionLatestActivityByUid.get(uid), ts) || ts);
      const list = editionItemsByUid.get(uid) || [];
      list.push({
        id: edId,
        title: String(ed.editionName || ed.brandName || ed.title || 'Print Edition'),
        status,
        dateKey: ed.editionDate,
        pageCount: Number(ed.pageCount || 0) || undefined,
        timestamp: ts,
      });
      editionItemsByUid.set(uid, list);
    }

    for (const qDoc of fsPdfQuotas) {
      const uid = resolveUid(qDoc.userId);
      const count = Number(qDoc.generationCount || 0);
      editionQuotaCountByUid.set(uid, (editionQuotaCountByUid.get(uid) || 0) + count);
      const ts = String(qDoc.lastGeneratedAt || qDoc.updatedAt || '');
      if (ts) {
        editionLatestActivityByUid.set(uid, maxIsoDate(editionLatestActivityByUid.get(uid), ts) || ts);
      }
    }

    const prodCountByUid = new Map<string, number>();
    const prodFailedByUid = new Map<string, number>();
    for (const job of fsProdJobs) {
      const uid = resolveUid(job.requestedBy || job.userId, job.tenantId);
      prodCountByUid.set(uid, (prodCountByUid.get(uid) || 0) + 1);
      const st = String(job.status || '').toUpperCase();
      if (st === 'FAILED' || st === 'ERROR') {
        prodFailedByUid.set(uid, (prodFailedByUid.get(uid) || 0) + 1);
        const jobId = String(job.jobId || job.__docId || '');
        const failKey = `${uid}::PRODUCTION_JOB::${jobId}`;
        if (!seenFailureKeys.has(failKey)) {
          seenFailureKeys.add(failKey);
          allFailures.push({
            failureId: `fs_prod_${jobId}`,
            uid,
            tenantId: String(job.tenantId || `tenant_${uid}`),
            email: fsUserByUid.get(uid)?.email || serverSubByUid.get(uid)?.email,
            category: 'EDITION',
            operation: String(job.jobType || 'PRODUCTION_JOB'),
            entityId: jobId,
            title: String(job.title || `Edition Print Job (${job.editionId || jobId})`),
            errorMessage: String(job.errorMessage || job.error || 'Production export job failed.'),
            severity: 'critical',
            resolved: false,
            createdAt: String(job.updatedAt || job.createdAt || new Date().toISOString()),
            source: 'firestore_production',
          });
        }
      }
    }

    const payCountByUid = new Map<string, number>();
    const payFailedByUid = new Map<string, number>();
    for (const tx of fsPayments) {
      const uid = resolveUid(tx.userId || tx.uid, tx.tenantId, tx.email);
      payCountByUid.set(uid, (payCountByUid.get(uid) || 0) + 1);
      const st = String(tx.status || '').toUpperCase();
      if (st === 'FAILED' || st === 'DECLINED' || st === 'ERROR') {
        payFailedByUid.set(uid, (payFailedByUid.get(uid) || 0) + 1);
        const txId = String(tx.transactionId || tx.__docId || '');
        const failKey = `${uid}::PAYMENT_TX::${txId}`;
        if (!seenFailureKeys.has(failKey)) {
          seenFailureKeys.add(failKey);
          allFailures.push({
            failureId: `fs_pay_${txId}`,
            uid,
            tenantId: String(tx.tenantId || `tenant_${uid}`),
            email: tx.email || fsUserByUid.get(uid)?.email,
            category: 'PAYMENT',
            operation: 'PAYMENT_TRANSACTION',
            entityId: txId,
            title: `Payment Attempt (${tx.amount ? `₹${tx.amount}` : txId})`,
            errorMessage: String(tx.failureReason || tx.errorMessage || `Payment ended with status ${st}`),
            severity: 'warning',
            resolved: false,
            createdAt: String(tx.updatedAt || tx.createdAt || new Date().toISOString()),
            source: 'firestore_payment',
          });
        }
      }
    }

    const supportOpenByUid = new Map<string, number>();
    let totalOpenSupportCases = 0;
    for (const sc of fsSupportCases) {
      const uid = resolveUid(sc.createdByUserId || sc.userId, sc.tenantId);
      const st = String(sc.status || '').toUpperCase();
      if (st !== 'RESOLVED' && st !== 'CLOSED') {
        totalOpenSupportCases += 1;
        supportOpenByUid.set(uid, (supportOpenByUid.get(uid) || 0) + 1);
      }
    }

    const failuresByUid = new Map<string, AdminFailureRecord[]>();
    for (const f of allFailures) {
      const uid = resolveUid(f.uid, f.tenantId, f.email);
      if (f.category === 'EDITION' && f.source === 'server') {
        const key = `${uid}::${f.entityId || f.failureId}`;
        if (!seenFailedEditionKeys.has(key)) {
          seenFailedEditionKeys.add(key);
          editionFailedCountByUid.set(uid, (editionFailedCountByUid.get(uid) || 0) + 1);
        }
      }
      if (f.category === 'VIDEO' && f.source === 'server') {
        const key = `${uid}::${f.entityId || f.failureId}`;
        if (!seenFailedVideoKeys.has(key)) {
          seenFailedVideoKeys.add(key);
          videoFailedCountByUid.set(uid, (videoFailedCountByUid.get(uid) || 0) + 1);
        }
      }
      const list = failuresByUid.get(uid) || [];
      list.push(f);
      failuresByUid.set(uid, list);
    }

    // Assemble unified per-user records (strictly isolated — zero cross-tenant bleed)
    const users: AdminUserSummary[] = [];
    const pickOwnedSub = (uid: string, sub?: any): any | undefined => {
      if (!sub) return undefined;
      const subUid = sub.uid ? String(sub.uid).trim() : '';
      if (subUid && subUid !== uid) return undefined;
      return sub;
    };

    for (const uid of allUids) {
      if (!uid || uid === 'unknown') continue;
      const fsUser = fsUserByUid.get(uid);
      const state = stateByUid.get(uid);
      const rawUserTenantId = typeof fsUser?.activeTenantId === 'string' ? fsUser.activeTenantId.trim() : '';
      const safeUserTenantId =
        rawUserTenantId && !isGenericSharedTenantId(rawUserTenantId) && uidByTenant.get(rawUserTenantId) === uid
          ? rawUserTenantId
          : '';

      const sSub =
        pickOwnedSub(uid, serverSubByUid.get(uid)) ||
        (safeUserTenantId ? pickOwnedSub(uid, serverSubByTenant.get(safeUserTenantId)) : undefined);
      const fSub =
        pickOwnedSub(uid, fsSubByUid.get(uid)) ||
        (safeUserTenantId ? pickOwnedSub(uid, fsSubByTenant.get(safeUserTenantId)) : undefined);

      const candidateTenant =
        safeUserTenantId ||
        (sSub?.tenantId && !isGenericSharedTenantId(sSub.tenantId) ? String(sSub.tenantId) : '') ||
        (fSub?.tenantId && !isGenericSharedTenantId(fSub.tenantId) ? String(fSub.tenantId) : '') ||
        (state?.tenantId && !isGenericSharedTenantId(state.tenantId) ? String(state.tenantId) : '') ||
        `tenant_${uid}`;
      const tenantId = candidateTenant;
      const tenantDoc = tenantById.get(tenantId);

      const email = String(fsUser?.email || sSub?.email || fSub?.email || state?.email || '').trim();
      const displayName = String(
        fsUser?.displayName || (email ? email.split('@')[0] : '') || uid
      ).trim();
      const organizationName = String(tenantDoc?.organizationName || `${displayName} Workspace`);
      const isAdminAccount = isPlatformAdminEmail(email);

      // Account status reconciliation (server block state takes precedence, otherwise Firestore)
      const rawStatus = (state?.status || fsUser?.status || 'active').toLowerCase();
      const accountStatus: AdminAccountStatus =
        rawStatus === 'suspended' || rawStatus === 'deleted' || rawStatus === 'invited'
          ? (rawStatus as AdminAccountStatus)
          : 'active';

      const accountStatusReason =
        state?.reason || fsUser?.suspendedReason || fsUser?.deletedReason || undefined;

      // Subscription & Plan reconciliation (Platform Admins never inherit regular subscriber billing)
      const effectiveSub = isAdminAccount ? undefined : sSub || fSub;
      const planId = (String(effectiveSub?.planId || (isAdminAccount ? 'PREMIUM' : 'BASIC')).toUpperCase() as PublishingPlanId);
      const catalogPlan = PlanCatalogService.getPlan(planId);
      const planName = isAdminAccount
        ? 'Platform Administrator (Unlimited)'
        : PLAN_LABELS[planId] || catalogPlan?.name || planId;

      const rawPlanStatus = String(
        effectiveSub?.status || (isAdminAccount ? 'ACTIVE' : planId === 'BASIC' ? 'TRIALING' : 'UNPAID')
      ).toUpperCase();
      const currentPeriodEnd = isAdminAccount
        ? undefined
        : effectiveSub?.currentPeriodEnd
        ? String(effectiveSub.currentPeriodEnd)
        : undefined;
      const isPeriodExpired = Boolean(
        currentPeriodEnd && Number.isFinite(new Date(currentPeriodEnd).getTime()) && new Date(currentPeriodEnd).getTime() <= Date.now()
      );
      const planStatus: AdminUserSummary['planStatus'] =
        accountStatus === 'suspended'
          ? 'SUSPENDED'
          : accountStatus === 'deleted'
          ? 'CANCELLED'
          : rawPlanStatus === 'ACTIVE' && isPeriodExpired
          ? 'EXPIRED'
          : rawPlanStatus === 'TRIALING' && isPeriodExpired
          ? 'EXPIRED'
          : (rawPlanStatus as AdminUserSummary['planStatus']);

      const billingInterval: BillingInterval =
        String(effectiveSub?.billingInterval || (isAdminAccount ? 'ANNUAL' : 'MONTHLY')).toUpperCase() === 'ANNUAL'
          ? 'ANNUAL'
          : 'MONTHLY';

      const baseEditions = catalogPlan?.limits.editionLimit ?? (planId === 'BASIC' ? 2 : 30);
      const baseVideos = catalogPlan?.limits.youtubeVideoLimit ?? (planId === 'BASIC' ? 2 : 20);
      const baseDeskOps = catalogPlan?.limits.monthlyAIUsageLimit ?? (planId === 'BASIC' ? 20 : 200);

      const bonusEditions = Number(effectiveSub?.bonusEditions || 0);
      const bonusVideos = Number(effectiveSub?.bonusVideos || 0);
      const bonusDeskOps = Number(effectiveSub?.bonusDeskOps || 0);

      const editionsLimit = isAdminAccount || baseEditions === -1 ? -1 : baseEditions + bonusEditions;
      const videosLimit = isAdminAccount || baseVideos === -1 ? -1 : baseVideos + bonusVideos;
      const deskOpsLimit = isAdminAccount || baseDeskOps === -1 ? -1 : baseDeskOps + bonusDeskOps;

      const videoItems = (videoItemsByUid.get(uid) || []).sort((a, b) =>
        (b.timestamp || '').localeCompare(a.timestamp || '')
      );
      const editionItems = (editionItemsByUid.get(uid) || []).sort((a, b) =>
        (b.timestamp || '').localeCompare(a.timestamp || '')
      );

      const videosUsedQuota = Number(effectiveSub?.videosUsed || 0);
      const editionsUsedQuota = Number(effectiveSub?.editionsUsed || 0);
      const deskOpsUsed = Number(effectiveSub?.deskOpsUsed || 0);

      const videosCreatedCount = Math.max(
        videoItems.filter((v) => !['FAILED', 'CANCELLED', 'failed'].includes(v.status)).length,
        videosUsedQuota
      );
      const editionsCreatedCount = Math.max(
        editionItems.length,
        editionQuotaCountByUid.get(uid) || 0,
        editionsUsedQuota
      );

      const userFailures = (failuresByUid.get(uid) || []).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      const unresolvedFailuresCount = userFailures.filter((f) => !f.resolved).length;

      const walletBalanceInr = isAdminAccount ? 0 : Number(effectiveSub?.walletBalanceInr || 0);
      const amountPaidInr = isAdminAccount ? 0 : Number(effectiveSub?.amountPaidInr || 0);
      const manualCreditsInr = isAdminAccount ? 0 : Number(effectiveSub?.manualCreditsInr || 0);

      const createdAt = fsUser?.createdAt || effectiveSub?.currentPeriodStart || undefined;
      const lastLoginAt = maxIsoDate(fsUser?.lastLoginAt, state?.lastLoginAt, effectiveSub?.lastLoginAt);
      const latestVideoAt = videoItems[0]?.timestamp;
      const latestEditionAt = editionLatestActivityByUid.get(uid);
      const lastActivityAt = maxIsoDate(
        lastLoginAt,
        state?.lastActivityAt,
        effectiveSub?.lastActivityAt,
        effectiveSub?.updatedAt,
        latestVideoAt,
        latestEditionAt
      );
      const daysSinceActive = computeDaysSince(lastActivityAt || createdAt);

      const isPaidAccount =
        !isAdminAccount &&
        accountStatus !== 'deleted' &&
        ((planId !== 'BASIC' && (planStatus === 'ACTIVE' || amountPaidInr > 0)) || walletBalanceInr > 0);
      const isInactive =
        !isAdminAccount &&
        accountStatus === 'active' &&
        (daysSinceActive !== null ? daysSinceActive >= inactiveThresholdDays : false);

      const isPaidButInactive =
        isPaidAccount &&
        accountStatus === 'active' &&
        (isInactive ||
          (videosCreatedCount === 0 &&
            editionsCreatedCount === 0 &&
            deskOpsUsed === 0 &&
            (daysSinceActive === null || daysSinceActive >= 3)));

      const hasUsedTrialQuota =
        editionsUsedQuota > 0 ||
        videosUsedQuota > 0 ||
        deskOpsUsed > 0 ||
        editionsCreatedCount > 0 ||
        videosCreatedCount > 0;
      const isTrialUsedUnpaid =
        !isAdminAccount &&
        accountStatus === 'active' &&
        planId === 'BASIC' &&
        amountPaidInr === 0 &&
        walletBalanceInr === 0 &&
        (hasUsedTrialQuota || planStatus === 'EXPIRED');

      users.push({
        uid,
        email,
        displayName,
        tenantId,
        organizationName,
        isAdminAccount,
        accountStatus,
        accountStatusReason,
        planId,
        planName,
        planStatus,
        billingInterval,
        planSource: String(effectiveSub?.source || (isAdminAccount ? 'PLATFORM_ADMIN' : 'FREE_TRIAL')),
        currentPeriodStart: effectiveSub?.currentPeriodStart,
        currentPeriodEnd,
        grantedBy: effectiveSub?.grantedBy,
        planReason: effectiveSub?.reason,
        walletBalanceInr,
        amountPaidInr,
        manualCreditsInr,
        bonusEditions,
        bonusVideos,
        bonusDeskOps,
        videosCreatedCount,
        videosUsedQuota,
        videosLimit,
        videosFailedCount: videoFailedCountByUid.get(uid) || 0,
        editionsCreatedCount,
        editionsUsedQuota,
        editionsLimit,
        editionsFailedCount: editionFailedCountByUid.get(uid) || 0,
        deskOpsUsed,
        deskOpsLimit,
        productionJobsCount: prodCountByUid.get(uid) || 0,
        productionFailedCount: prodFailedByUid.get(uid) || 0,
        paymentCount: payCountByUid.get(uid) || 0,
        paymentFailedCount: payFailedByUid.get(uid) || 0,
        openSupportCasesCount: supportOpenByUid.get(uid) || 0,
        totalFailuresCount: userFailures.length,
        unresolvedFailuresCount,
        createdAt,
        lastLoginAt,
        lastActivityAt,
        daysSinceActive,
        isPaidAccount,
        isInactive,
        isPaidButInactive,
        isTrialUsedUnpaid,
        videoItems,
        editionItems,
        failures: userFailures,
      });
    }

    users.sort((a, b) => {
      if (a.isAdminAccount !== b.isAdminAccount) return a.isAdminAccount ? -1 : 1;
      return (b.lastActivityAt || b.createdAt || '').localeCompare(a.lastActivityAt || a.createdAt || '');
    });

    allFailures.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const metrics = {
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.accountStatus === 'active').length,
      suspendedUsers: users.filter((u) => u.accountStatus === 'suspended').length,
      deletedUsers: users.filter((u) => u.accountStatus === 'deleted').length,
      paidSubscribers: users.filter((u) => u.isPaidAccount && u.planStatus === 'ACTIVE').length,
      trialUsers: users.filter((u) => !u.isAdminAccount && u.accountStatus !== 'deleted' && u.planId === 'BASIC').length,
      inactiveUsers: users.filter((u) => u.isInactive).length,
      paidButInactiveUsers: users.filter((u) => u.isPaidButInactive).length,
      trialUsedUnpaidUsers: users.filter((u) => u.isTrialUsedUnpaid).length,
      totalVideosCreated: users.reduce((s, u) => s + u.videosCreatedCount, 0),
      totalVideosFailed: users.reduce((s, u) => s + u.videosFailedCount, 0),
      totalEditionsCreated: users.reduce((s, u) => s + u.editionsCreatedCount, 0),
      totalEditionsFailed: users.reduce((s, u) => s + u.editionsFailedCount, 0),
      unresolvedFailures: allFailures.filter((f) => !f.resolved).length,
      totalFailures: allFailures.length,
      totalGatewayRevenueInr: users.reduce((s, u) => s + u.amountPaidInr, 0),
      totalWalletLiabilityInr: users
        .filter((u) => u.accountStatus !== 'deleted')
        .reduce((s, u) => s + u.walletBalanceInr, 0),
      totalManualCreditsInr: users.reduce((s, u) => s + u.manualCreditsInr, 0),
      openSupportCases: totalOpenSupportCases,
    };

    return {
      users,
      failures: allFailures,
      auditLogs,
      metrics,
      fetchedAt: new Date().toISOString(),
    };
  },

  async updateUserAccountStatus(params: {
    uid: string;
    email?: string;
    tenantId?: string;
    status: 'active' | 'suspended' | 'deleted';
    reason: string;
    purgeSubscription?: boolean;
  }): Promise<void> {
    const resp = await authFetch(`/api/admin/users/${encodeURIComponent(params.uid)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: params.email,
        tenantId: params.tenantId,
        status: params.status,
        reason: params.reason,
        purgeSubscription: Boolean(params.purgeSubscription),
      }),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    const data = parsed.okJson ? parsed.data : {};
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(data?.error || 'Failed to update account status on server.');
    }
    if ((!resp || parsed.isHtmlFallback || !parsed.okJson) && (!isFirebaseConfigured || !db)) {
      throw new Error('Failed to update account status on server.');
    }

    if (isFirebaseConfigured && db) {
      const nowIso = new Date().toISOString();
      try {
        if (params.status === 'deleted' && params.purgeSubscription) {
          const resolvedTenantId = params.tenantId || `tenant_${params.uid}`;
          const deleteByField = async (collectionName: string, field: string, value?: string) => {
            if (!value || !db) return;
            try {
              const snap = await getDocs(
                query(collection(db, collectionName), where(field, '==', value), limit(100))
              );
              for (const d of snap.docs) {
                await deleteDoc(d.ref).catch(() => {});
              }
            } catch {
              // Best-effort cleanup
            }
          };

          await Promise.all([
            deleteDoc(doc(db, 'userAccountStates', params.uid)).catch(() => {}),
            deleteDoc(doc(db, 'users', params.uid)).catch(() => {}),
            deleteDoc(doc(db, 'persons', `person_${params.uid}`)).catch(() => {}),
            deleteDoc(doc(db, 'tenants', resolvedTenantId)).catch(() => {}),
            deleteDoc(doc(db, 'publisherSubscriptions', `sub_${params.uid}`)).catch(() => {}),
            deleteDoc(doc(db, 'publisherSubscriptions', `sub_${resolvedTenantId}`)).catch(() => {}),
            deleteDoc(doc(db, 'publisherSubscriptions', resolvedTenantId)).catch(() => {}),
            deleteDoc(doc(db, 'publisherSubscriptions', params.uid)).catch(() => {}),
          ]);

          await Promise.all([
            params.email ? deleteByField('persons', 'email', params.email) : Promise.resolve(),
            deleteByField('reporterProfiles', 'userId', params.uid),
            deleteByField('payoutProfiles', 'ownerId', params.uid),
            deleteByField('notifications', 'recipientUserId', params.uid),
            deleteByField('youtube_broadcasts', 'createdBy', params.uid),
            deleteByField('youtube_video_queue', 'userId', params.uid),
            deleteByField('tenantMembers', 'userId', params.uid),
            deleteByField('editionPdfQuotas', 'userId', params.uid),
          ]);
        } else {
          await setDoc(
            doc(db, 'users', params.uid),
            {
              status: params.status,
              ...(params.status === 'suspended'
                ? { suspendedReason: params.reason, suspendedAt: nowIso }
                : params.status === 'deleted'
                ? { deletedReason: params.reason, deletedAt: nowIso }
                : { suspendedReason: '', deletedReason: '' }),
              updatedAt: nowIso,
            },
            { merge: true }
          );

          if (data?.subscription) {
            await setDoc(
              doc(db, 'publisherSubscriptions', `sub_${params.uid}`),
              {
                subscriptionId: `sub_${params.uid}`,
                uid: params.uid,
                tenantId: params.tenantId || `tenant_${params.uid}`,
                email: params.email || '',
                planId: data.subscription.planId,
                status: data.subscription.status,
                reason: params.reason,
                updatedAt: nowIso,
              },
              { merge: true }
            ).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('[AdminPanelService] Firestore status sync warning:', err);
      }
    }
  },

  async upgradeUserPlan(params: {
    uid: string;
    email?: string;
    tenantId?: string;
    planId: PublishingPlanId;
    billingInterval: BillingInterval;
    status: 'ACTIVE' | 'TRIALING' | 'CANCELLED' | 'SUSPENDED';
    durationDays: number;
    walletBalanceInr?: number;
    resetUsage?: boolean;
    reason: string;
    actorEmail: string;
  }): Promise<void> {
    const resp = await authFetch(`/api/admin/users/${encodeURIComponent(params.uid)}/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    let data = parsed.okJson ? parsed.data : {};
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(data?.error || 'Failed to update plan on server.');
    }
    if ((!resp || parsed.isHtmlFallback || !parsed.okJson) && isFirebaseConfigured && db) {
      const now = new Date();
      const periodEnd = new Date(now.getTime() + Math.max(1, params.durationDays) * 86400 * 1000);
      data = {
        subscription: {
          uid: params.uid,
          tenantId: params.tenantId || `tenant_${params.uid}`,
          email: params.email || '',
          planId: params.planId,
          billingInterval: params.billingInterval,
          status: params.status,
          walletBalanceInr: params.walletBalanceInr ?? 0,
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          editionsUsed: 0,
          videosUsed: 0,
          deskOpsUsed: 0,
          bonusEditions: 0,
          bonusVideos: 0,
          bonusDeskOps: 0,
          updatedAt: now.toISOString(),
        },
      };
    } else if (!resp || parsed.isHtmlFallback || !parsed.okJson) {
      throw new Error('Failed to update plan on server.');
    }

    if (isFirebaseConfigured && db && data?.subscription) {
      const sub = data.subscription;
      const catalogPlan = PlanCatalogService.getPlan(sub.planId);
      try {
        await setDoc(
          doc(db, 'publisherSubscriptions', `sub_${params.uid}`),
          {
            subscriptionId: `sub_${params.uid}`,
            uid: params.uid,
            tenantId: sub.tenantId,
            email: params.email || sub.email || '',
            planId: sub.planId,
            planName: catalogPlan?.name || sub.planId,
            billingInterval: sub.billingInterval,
            status: sub.status,
            source: 'ADMIN_GRANT',
            walletBalanceInr: sub.walletBalanceInr,
            currentPeriodStart: sub.currentPeriodStart,
            currentPeriodEnd: sub.currentPeriodEnd,
            editionsUsed: sub.editionsUsed,
            videosUsed: sub.videosUsed,
            deskOpsUsed: sub.deskOpsUsed,
            bonusEditions: sub.bonusEditions,
            bonusVideos: sub.bonusVideos,
            bonusDeskOps: sub.bonusDeskOps,
            reason: params.reason,
            grantedBy: params.actorEmail,
            updatedAt: sub.updatedAt,
          },
          { merge: true }
        );
        if (params.status === 'ACTIVE' || params.status === 'TRIALING') {
          await updateDoc(doc(db, 'users', params.uid), {
            status: 'active',
            updatedAt: new Date().toISOString(),
          }).catch(() => {});
        }
      } catch (err) {
        console.warn('[AdminPanelService] Firestore plan sync warning:', err);
      }
    }
  },

  async addManualCredits(params: {
    uid: string;
    email?: string;
    tenantId?: string;
    walletDeltaInr: number;
    bonusEditionsDelta: number;
    bonusVideosDelta: number;
    bonusDeskOpsDelta: number;
    disputeRef?: string;
    reason: string;
    actorEmail: string;
  }): Promise<void> {
    const resp = await authFetch(`/api/admin/users/${encodeURIComponent(params.uid)}/credits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    let data = parsed.okJson ? parsed.data : {};
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(data?.error || 'Failed to apply manual credits.');
    }
    if ((!resp || parsed.isHtmlFallback || !parsed.okJson) && (!isFirebaseConfigured || !db)) {
      throw new Error('Failed to apply manual credits.');
    }
    if ((!resp || parsed.isHtmlFallback || !parsed.okJson) && isFirebaseConfigured && db) {
      const now = new Date();
      const end1Yr = new Date(now);
      end1Yr.setFullYear(now.getFullYear() + 1);
      const fsSubs = await fetchBoundedCollection('publisherSubscriptions', 500);
      const existing = fsSubs.find((s) => s.uid === params.uid || s.__docId === `sub_${params.uid}`);
      data = {
        subscription: {
          uid: params.uid,
          tenantId: params.tenantId || existing?.tenantId || `tenant_${params.uid}`,
          email: params.email || existing?.email || '',
          planId: existing?.planId || (params.walletDeltaInr > 0 ? 'PAY_AS_YOU_GO' : 'BASIC'),
          status: params.walletDeltaInr > 0 ? 'ACTIVE' : existing?.status || 'TRIALING',
          source: existing?.source || 'ADMIN_GRANT',
          walletBalanceInr: Number(existing?.walletBalanceInr || 0) + Math.max(0, Math.round(params.walletDeltaInr)),
          bonusEditions: Number(existing?.bonusEditions || 0) + Math.max(0, Math.round(params.bonusEditionsDelta)),
          bonusVideos: Number(existing?.bonusVideos || 0) + Math.max(0, Math.round(params.bonusVideosDelta)),
          bonusDeskOps: Number(existing?.bonusDeskOps || 0) + Math.max(0, Math.round(params.bonusDeskOpsDelta)),
          manualCreditsInr: Number(existing?.manualCreditsInr || 0) + Math.max(0, Math.round(params.walletDeltaInr)),
          currentPeriodStart: existing?.currentPeriodStart || now.toISOString(),
          currentPeriodEnd: existing?.currentPeriodEnd || end1Yr.toISOString(),
        },
      };
    }

    if (isFirebaseConfigured && db && data?.subscription) {
      const sub = data.subscription;
      const nowIso = new Date().toISOString();
      try {
        await setDoc(
          doc(db, 'publisherSubscriptions', `sub_${params.uid}`),
          {
            subscriptionId: `sub_${params.uid}`,
            uid: params.uid,
            tenantId: sub.tenantId,
            email: params.email || sub.email || '',
            planId: sub.planId,
            status: sub.status,
            source: sub.source || 'ADMIN_GRANT',
            walletBalanceInr: sub.walletBalanceInr,
            bonusEditions: sub.bonusEditions,
            bonusVideos: sub.bonusVideos,
            bonusDeskOps: sub.bonusDeskOps,
            manualCreditsInr: sub.manualCreditsInr || 0,
            currentPeriodStart: sub.currentPeriodStart,
            currentPeriodEnd: sub.currentPeriodEnd,
            reason: params.reason,
            grantedBy: params.actorEmail,
            updatedAt: nowIso,
          },
          { merge: true }
        );

        const grantId = `credit_${Date.now()}_${params.uid.slice(0, 8)}`;
        await setDoc(doc(db, 'entitlementGrants', grantId), {
          grantId,
          tenantId: sub.tenantId,
          uid: params.uid,
          email: params.email || '',
          grantType: 'DISPUTE_CREDIT',
          walletDeltaInr: params.walletDeltaInr,
          bonusEditionsDelta: params.bonusEditionsDelta,
          bonusVideosDelta: params.bonusVideosDelta,
          bonusDeskOpsDelta: params.bonusDeskOpsDelta,
          disputeRef: params.disputeRef || '',
          reason: params.reason,
          grantedBy: params.actorEmail,
          createdAt: nowIso,
        }).catch(() => {});
      } catch (err) {
        console.warn('[AdminPanelService] Firestore credit sync warning:', err);
      }
    }
  },

  async resolveFailure(failureId: string, note: string): Promise<void> {
    const resp = await authFetch(`/api/admin/failures/${encodeURIComponent(failureId)}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note }),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (!resp || parsed.isHtmlFallback || !parsed.okJson) {
      throw new Error('Admin failure resolution API is unavailable in static preview.');
    }
    if (!resp.ok) {
      throw new Error(parsed.data?.error || 'Unable to resolve failure item.');
    }
  },

  exportUsersCsv(users: AdminUserSummary[]): void {
    const headers = [
      'UID',
      'Email',
      'Name',
      'Account Status',
      'Plan',
      'Plan Status',
      'Wallet INR',
      'Paid INR',
      'Manual Credits INR',
      'Videos Created',
      'Videos Failed',
      'Editions Created',
      'Editions Failed',
      'Unresolved Failures',
      'Days Since Active',
      'Paid But Inactive',
      'Trial Used Unpaid',
      'Last Active',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = users.map((u) =>
      [
        u.uid,
        u.email,
        u.displayName,
        u.accountStatus,
        u.planName,
        u.planStatus,
        u.walletBalanceInr,
        u.amountPaidInr,
        u.manualCreditsInr,
        u.videosCreatedCount,
        u.videosFailedCount,
        u.editionsCreatedCount,
        u.editionsFailedCount,
        u.unresolvedFailuresCount,
        u.daysSinceActive ?? '',
        u.isPaidButInactive ? 'YES' : 'NO',
        u.isTrialUsedUnpaid ? 'YES' : 'NO',
        u.lastActivityAt || '',
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.map(escape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newspress-admin-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async loadCoupons(): Promise<{
    coupons: PromoCouponRecord[];
    redemptions: CouponRedemptionRecord[];
  }> {
    const resp = await authFetch('/api/admin/coupons').catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && resp.ok && parsed.okJson) {
      return {
        coupons: Array.isArray(parsed.data?.coupons) ? parsed.data.coupons : [],
        redemptions: Array.isArray(parsed.data?.redemptions) ? parsed.data.redemptions : [],
      };
    }
    if (resp && !resp.ok && parsed.okJson && (resp.status === 401 || resp.status === 403)) {
      throw new Error(parsed.data?.error || 'Unable to load promotional coupons.');
    }
    const [fsCoupons, fsRedemptions] = await Promise.all([
      fetchBoundedCollection('promoCoupons', 300),
      fetchBoundedCollection('couponRedemptions', 400),
    ]);
    return {
      coupons: fsCoupons
        .map((c) => ({
          ...c,
          couponId: String(c.couponId || c.__docId || ''),
          redeemedByUids: Array.isArray(c.redeemedByUids) ? c.redeemedByUids : [],
          redeemedByEmails: Array.isArray(c.redeemedByEmails) ? c.redeemedByEmails : [],
        }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))) as PromoCouponRecord[],
      redemptions: fsRedemptions
        .map((r) => ({ ...r, redemptionId: String(r.redemptionId || r.__docId || '') }))
        .sort((a, b) => String(b.redeemedAt || '').localeCompare(String(a.redeemedAt || ''))) as CouponRedemptionRecord[],
    };
  },

  async createCoupon(params: {
    code: string;
    type: CouponType;
    discountMode: CouponDiscountMode;
    discountValue: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
    applicableScope: CouponScope;
    targetAudience: CouponTargetAudience;
    targetEmail?: string;
    inactivityDaysThreshold?: number;
    validityMonths: number;
    maxGlobalRedemptions?: number | null;
    description?: string;
  }): Promise<PromoCouponRecord> {
    const resp = await authFetch('/api/admin/coupons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(parsed.data?.error || 'Failed to create coupon code.');
    }

    let created: PromoCouponRecord | null =
      resp && resp.ok && parsed.okJson && parsed.data?.coupon ? parsed.data.coupon : null;

    if (!created && isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const now = new Date();
      const nowIso = now.toISOString();
      const exp = new Date(now);
      exp.setMonth(exp.getMonth() + Math.min(24, Math.max(1, Math.round(Number(params.validityMonths) || 3))));
      const code = String(params.code || '').trim().toUpperCase();
      created = {
        couponId: `cpn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        code,
        type: params.type,
        discountMode: params.discountMode,
        discountValue: Math.round(Number(params.discountValue)),
        ...(params.maxDiscountInr && Number(params.maxDiscountInr) > 0 ? { maxDiscountInr: Math.round(Number(params.maxDiscountInr)) } : {}),
        ...(params.minOrderInr && Number(params.minOrderInr) > 0 ? { minOrderInr: Math.round(Number(params.minOrderInr)) } : {}),
        applicableScope: params.applicableScope,
        targetAudience: params.targetAudience,
        ...(params.targetEmail ? { targetEmail: params.targetEmail.trim().toLowerCase() } : {}),
        ...(params.targetAudience === 'INACTIVE_USERS'
          ? { inactivityDaysThreshold: Math.min(90, Math.max(3, Math.round(Number(params.inactivityDaysThreshold) || 14))) }
          : {}),
        validityMonths: Math.min(24, Math.max(1, Math.round(Number(params.validityMonths) || 3))),
        validFrom: nowIso,
        expiresAt: exp.toISOString(),
        maxGlobalRedemptions: params.type === 'SPECIAL_SINGLE_USE' ? 1 : params.maxGlobalRedemptions || null,
        maxRedemptionsPerUser: 1,
        redemptionCount: 0,
        redeemedByUids: [],
        redeemedByEmails: [],
        totalDiscountGivenInr: 0,
        status: 'ACTIVE',
        ...(params.description ? { description: params.description.trim().slice(0, 200) } : {}),
        createdByUid: auth.currentUser.uid,
        createdByEmail: auth.currentUser.email || '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    if (!created) {
      throw new Error('Failed to create coupon code.');
    }

    if (isFirebaseConfigured && db) {
      try {
        await setDoc(doc(db, 'promoCoupons', created.couponId), {
          couponId: created.couponId,
          code: created.code,
          type: created.type,
          discountMode: created.discountMode,
          discountValue: created.discountValue,
          ...(created.maxDiscountInr !== undefined ? { maxDiscountInr: created.maxDiscountInr } : {}),
          ...(created.minOrderInr !== undefined ? { minOrderInr: created.minOrderInr } : {}),
          applicableScope: created.applicableScope,
          targetAudience: created.targetAudience,
          ...(created.targetEmail ? { targetEmail: created.targetEmail } : {}),
          ...(created.inactivityDaysThreshold !== undefined
            ? { inactivityDaysThreshold: created.inactivityDaysThreshold }
            : {}),
          validityMonths: created.validityMonths,
          validFrom: created.validFrom,
          expiresAt: created.expiresAt,
          maxGlobalRedemptions: created.maxGlobalRedemptions,
          maxRedemptionsPerUser: created.maxRedemptionsPerUser,
          redemptionCount: created.redemptionCount,
          totalDiscountGivenInr: created.totalDiscountGivenInr,
          status: created.status,
          ...(created.description ? { description: created.description } : {}),
          createdByUid: created.createdByUid,
          createdByEmail: created.createdByEmail,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        }).catch(() => {});
      } catch {
        // Non-fatal Firestore backup mirror
      }
    }

    return created;
  },

  async toggleCoupon(couponId: string, enabled: boolean): Promise<PromoCouponRecord> {
    const resp = await authFetch(`/api/admin/coupons/${encodeURIComponent(couponId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(parsed.data?.error || 'Failed to update coupon status.');
    }
    const nowIso = new Date().toISOString();
    const nextStatus: CouponStatus = enabled ? 'ACTIVE' : 'DISABLED';
    const updated: PromoCouponRecord | null =
      resp && resp.ok && parsed.okJson && parsed.data?.coupon ? parsed.data.coupon : null;

    if (isFirebaseConfigured && db) {
      await updateDoc(doc(db, 'promoCoupons', couponId), {
        status: updated ? updated.status : nextStatus,
        updatedAt: updated ? updated.updatedAt : nowIso,
      }).catch(() => {});
    }

    if (updated) return updated;
    if (!resp || parsed.isHtmlFallback || !parsed.okJson) {
      const fsCoupons = await fetchBoundedCollection('promoCoupons', 300);
      const found = fsCoupons.find((c) => c.couponId === couponId || c.__docId === couponId);
      if (found) {
        return { ...found, status: nextStatus, updatedAt: nowIso } as PromoCouponRecord;
      }
    }
    throw new Error('Failed to update coupon status.');
  },

  async deleteCoupon(couponId: string): Promise<void> {
    const resp = await authFetch(`/api/admin/coupons/${encodeURIComponent(couponId)}`, {
      method: 'DELETE',
    }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(parsed.data?.error || 'Failed to delete coupon.');
    }

    if (isFirebaseConfigured && db) {
      await deleteDoc(doc(db, 'promoCoupons', couponId)).catch(() => {});
    }
  },

  async loadMarketingContacts(): Promise<MarketingContactRecord[]> {
    const resp = await authFetch('/api/admin/marketing-contacts', { method: 'GET' }).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && resp.ok && parsed.okJson && Array.isArray(parsed.data?.contacts)) {
      return parsed.data.contacts as MarketingContactRecord[];
    }
    if (resp && !resp.ok && parsed.okJson && (resp.status === 401 || resp.status === 403)) {
      throw new Error(parsed.data?.error || 'Unable to load marketing contacts.');
    }
    const fsContacts = await fetchBoundedCollection('marketingContacts', 1000);
    return fsContacts
      .map((c) => ({
        contactId: String(c.contactId || c.__docId || ''),
        email: String(c.email || ''),
        consentGranted: Boolean(c.consentGranted),
        consentSource: (c.consentSource || 'signup') as MarketingConsentSource,
        consentTextVersion: String(c.consentTextVersion || 'YouPress-Marketing-OptIn-v1.0'),
        consentedAt: String(c.consentedAt || c.updatedAt || ''),
        ...(c.unsubscribedAt ? { unsubscribedAt: String(c.unsubscribedAt) } : {}),
        updatedAt: String(c.updatedAt || c.consentedAt || ''),
      }))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  },

  async deleteMarketingContact(contactId: string): Promise<void> {
    const resp = await authFetch(
      `/api/admin/marketing-contacts/${encodeURIComponent(contactId)}`,
      { method: 'DELETE' }
    ).catch(() => null);
    const parsed = await safeParseJsonResponse(resp);
    if (resp && !resp.ok && parsed.okJson) {
      throw new Error(parsed.data?.error || 'Failed to delete marketing contact.');
    }
    if (isFirebaseConfigured && db) {
      await deleteDoc(doc(db, 'marketingContacts', contactId)).catch(() => {});
    }
  },

  exportMarketingContactsCsv(contacts: MarketingContactRecord[]): void {
    const headers = [
      'Contact ID',
      'Email',
      'Consent Status',
      'Consent Source',
      'Consent Version',
      'Consented At',
      'Unsubscribed At',
      'Updated At',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = contacts.map((c) =>
      [
        c.contactId,
        c.email,
        c.consentGranted ? 'SUBSCRIBED' : 'UNSUBSCRIBED',
        c.consentSource,
        c.consentTextVersion,
        c.consentedAt,
        c.unsubscribedAt || '',
        c.updatedAt,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.map(escape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `youpress-marketing-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
