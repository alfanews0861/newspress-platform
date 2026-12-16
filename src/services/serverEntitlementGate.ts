/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side Zero-Trust Authentication & Commercial Entitlement Gate
 *
 * - Cryptographically verifies Firebase ID tokens via firebase-admin/auth
 *   initialized solely with projectId (requires zero IAM permissions; works on all Firebase tiers).
 * - Resolves active paid subscriptions from:
 *     1. Verified Platform Admin identity (email_verified === true + allowlisted admin email)
 *     2. Server-side verified Razorpay payment ledger (persisted on disk)
 *     3. Admin-only Firestore publisherSubscriptions / entitlementGrants (read via Firestore REST
 *        using the caller's own verified Firebase Bearer token; non-admins cannot write these docs).
 * - Computes authoritative INR plan & add-on pricing on the server to prevent amount tampering.
 *
 * SERVER-ONLY MODULE: Never import from browser client bundles.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseAppletConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { PlanCatalogService } from './planCatalogService';
import type { AddOnPackId, BillingInterval, PublishingPlanId } from '../types/billing';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');

const SUBSCRIPTIONS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'verified_subscriptions.json');
const PENDING_ORDERS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'verified_pending_orders.json');

export const PLATFORM_ADMIN_EMAILS = new Set([
  'alfanews0861@gmail.com',
  'alfanewsservice@gmail.com',
]);

export const GST_RATE = 0.18;

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  isPlatformAdmin: boolean;
  idToken: string;
}

export interface VerifiedServerSubscription {
  uid: string;
  tenantId: string;
  email?: string;
  planId: PublishingPlanId;
  billingInterval: BillingInterval;
  status: 'ACTIVE' | 'TRIALING' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  source: 'FREE_TRIAL' | 'RAZORPAY_CHECKOUT' | 'RAZORPAY_WEBHOOK' | 'ADMIN_GRANT';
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
  hasUsedFreeTrial?: boolean;
  reason?: string;
  grantedBy?: string;
  updatedAt: string;
}

export interface PendingRazorpayOrder {
  orderId: string;
  uid: string;
  tenantId: string;
  email?: string;
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP' | 'MARKETPLACE_PURCHASE' | 'GENERAL';
  planId?: PublishingPlanId;
  billingInterval?: BillingInterval;
  packId?: AddOnPackId;
  subtotalInr: number;
  gstInr: number;
  totalInr: number;
  amountPaise: number;
  currency: string;
  createdAt: string;
  verifiedAt?: string;
  paymentId?: string;
}

export interface ResolvedEntitlement {
  hasPaidAccess: boolean;
  isPlatformAdmin: boolean;
  status: 'ACTIVE' | 'TRIALING' | 'UNPAID' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  planId: PublishingPlanId;
  planName: string;
  billingInterval: BillingInterval;
  source: 'PLATFORM_ADMIN' | 'FREE_TRIAL' | 'RAZORPAY_CHECKOUT' | 'RAZORPAY_WEBHOOK' | 'ADMIN_GRANT' | 'NONE';
  tenantId: string;
  uid: string;
  email: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  walletBalanceInr: number;
  usage: {
    editionsUsed: number;
    editionsLimit: number;
    videosUsed: number;
    videosLimit: number;
    deskOpsUsed: number;
    deskOpsLimit: number;
  };
  reason?: string;
}

export type BillableCapability = 'edition' | 'video' | 'desk' | 'marketplace' | 'any';

export interface AuthenticatedRequest extends Request {
  verifiedCaller?: VerifiedCaller;
  resolvedEntitlement?: ResolvedEntitlement;
}

// Guarded single Firebase Admin initialization strictly with projectId (zero IAM needed for verifyIdToken)
function getFirebaseAdminAuth() {
  const projectId =
    typeof firebaseAppletConfig?.projectId === 'string' &&
    firebaseAppletConfig.projectId.trim() &&
    firebaseAppletConfig.projectId !== 'remixed-project-id'
      ? firebaseAppletConfig.projectId.trim()
      : '';

  if (!projectId) {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json.');
  }

  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

// In-memory stores backed by disk persistence
const subscriptionByUid = new Map<string, VerifiedServerSubscription>();
const subscriptionByTenant = new Map<string, VerifiedServerSubscription>();
const pendingOrdersMap = new Map<string, PendingRazorpayOrder>();

// Short-lived cache for Firestore REST entitlement lookups (prevents excessive reads)
const firestoreSubCache = new Map<string, { expiresAt: number; record: VerifiedServerSubscription | null }>();
const FIRESTORE_CACHE_TTL_MS = 20_000;

function loadStoresFromDisk(): void {
  try {
    if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const list: VerifiedServerSubscription[] = Array.isArray(parsed.records)
          ? parsed.records
          : Object.values(parsed);
        for (const rec of list) {
          if (rec && typeof rec.uid === 'string' && rec.uid) {
            subscriptionByUid.set(rec.uid, rec);
          }
          if (rec && typeof rec.tenantId === 'string' && rec.tenantId) {
            subscriptionByTenant.set(rec.tenantId, rec);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load verified subscriptions store:', err);
  }

  try {
    if (fs.existsSync(PENDING_ORDERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PENDING_ORDERS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof (v as any).orderId === 'string') {
            pendingOrdersMap.set(k, v as PendingRazorpayOrder);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load pending orders store:', err);
  }
}

function persistSubscriptions(): void {
  try {
    const dir = path.dirname(SUBSCRIPTIONS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const deduped = new Map<string, VerifiedServerSubscription>();
    for (const rec of subscriptionByTenant.values()) {
      deduped.set(rec.uid || rec.tenantId, rec);
    }
    for (const rec of subscriptionByUid.values()) {
      deduped.set(rec.uid || rec.tenantId, rec);
    }
    fs.writeFileSync(
      SUBSCRIPTIONS_FILE,
      JSON.stringify({ records: Array.from(deduped.values()), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist verified subscriptions:', err);
  }
}

function persistPendingOrders(): void {
  try {
    const dir = path.dirname(PENDING_ORDERS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const obj: Record<string, PendingRazorpayOrder> = {};
    for (const [k, v] of pendingOrdersMap.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(PENDING_ORDERS_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist pending orders:', err);
  }
}

loadStoresFromDisk();

/**
 * Extract a plain JS value from a Firestore REST typed field object.
 */
function parseFirestoreField(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  return undefined;
}

/**
 * Fetch an admin-written publisherSubscriptions doc via Firestore REST API using the caller's
 * own verified Firebase ID token. Because firestore.rules restricts writes on publisherSubscriptions
 * strictly to isPlatformAdmin(), any ACTIVE document returned here is unforgeable by non-admins.
 */
async function fetchAdminGrantedSubscriptionFromFirestore(
  uid: string,
  tenantId: string,
  idToken: string
): Promise<VerifiedServerSubscription | null> {
  const cacheKey = `${uid}::${tenantId}`;
  const cached = firestoreSubCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.record;
  }

  const projectId = firebaseAppletConfig?.projectId?.trim();
  const databaseId = firebaseAppletConfig?.firestoreDatabaseId?.trim() || '(default)';
  if (!projectId || projectId === 'remixed-project-id') {
    return null;
  }

  const candidateDocIds = Array.from(
    new Set([
      `sub_${uid}`,
      tenantId ? `sub_${tenantId}` : '',
      tenantId || '',
      uid,
    ].filter((id) => id && /^[a-zA-Z0-9_-]{1,128}$/.test(id)))
  );

  for (const docId of candidateDocIds) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents/publisherSubscriptions/${encodeURIComponent(
        docId
      )}`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(4500),
      });

      if (!resp.ok) continue;
      const json: any = await resp.json();
      const fields = json?.fields;
      if (!fields || typeof fields !== 'object') continue;

      const statusRaw = String(parseFirestoreField(fields.status) || '').toUpperCase();
      const planIdRaw = String(parseFirestoreField(fields.planId) || 'BASIC').toUpperCase() as PublishingPlanId;
      const currentPeriodEnd = String(parseFirestoreField(fields.currentPeriodEnd) || '');
      const currentPeriodStart = String(parseFirestoreField(fields.currentPeriodStart) || new Date().toISOString());
      const walletBalanceInr = Number(parseFirestoreField(fields.walletBalanceInr) || 0);
      const billingInterval =
        String(parseFirestoreField(fields.billingInterval) || 'MONTHLY').toUpperCase() === 'ANNUAL'
          ? 'ANNUAL'
          : 'MONTHLY';
      const sourceRaw = String(parseFirestoreField(fields.source) || 'ADMIN_GRANT').toUpperCase();
      const docTenantId = String(parseFirestoreField(fields.tenantId) || tenantId || `tenant_${uid}`);
      const docUid = String(parseFirestoreField(fields.uid) || uid);

      const allowedStatuses = new Set(['ACTIVE', 'TRIALING', 'EXPIRED', 'CANCELLED', 'SUSPENDED']);
      if (allowedStatuses.has(statusRaw)) {
        const record: VerifiedServerSubscription = {
          uid: docUid,
          tenantId: docTenantId,
          email: parseFirestoreField(fields.email),
          planId: planIdRaw,
          billingInterval,
          status: statusRaw as VerifiedServerSubscription['status'],
          source:
            sourceRaw === 'RAZORPAY_CHECKOUT' ||
            sourceRaw === 'RAZORPAY_WEBHOOK' ||
            sourceRaw === 'FREE_TRIAL'
              ? sourceRaw
              : 'ADMIN_GRANT',
          paymentId: parseFirestoreField(fields.paymentId),
          orderId: parseFirestoreField(fields.orderId),
          amountPaidInr: Number(parseFirestoreField(fields.price) || 0),
          walletBalanceInr,
          currentPeriodStart,
          currentPeriodEnd: currentPeriodEnd || new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
          editionsUsed: Number(parseFirestoreField(fields.editionsUsed) || 0),
          videosUsed: Number(parseFirestoreField(fields.videosUsed) || 0),
          deskOpsUsed: Number(parseFirestoreField(fields.deskOpsUsed) || 0),
          bonusEditions: Number(parseFirestoreField(fields.bonusEditions) || 0),
          bonusVideos: Number(parseFirestoreField(fields.bonusVideos) || 0),
          bonusDeskOps: Number(parseFirestoreField(fields.bonusDeskOps) || 0),
          hasUsedFreeTrial: Boolean(parseFirestoreField(fields.hasUsedFreeTrial) ?? (planIdRaw === 'BASIC')),
          reason: parseFirestoreField(fields.reason),
          grantedBy: parseFirestoreField(fields.grantedBy),
          updatedAt: String(parseFirestoreField(fields.updatedAt) || new Date().toISOString()),
        };
        firestoreSubCache.set(cacheKey, { expiresAt: Date.now() + FIRESTORE_CACHE_TTL_MS, record });
        return record;
      }
    } catch {
      // Try next candidate doc ID
    }
  }

  firestoreSubCache.set(cacheKey, { expiresAt: Date.now() + FIRESTORE_CACHE_TTL_MS, record: null });
  return null;
}

/**
 * Check if caller's Firestore users/{uid} doc marks them as super_admin or platform_admin.
 */
async function checkFirestoreUserPlatformAdmin(uid: string, idToken: string): Promise<boolean> {
  const projectId = firebaseAppletConfig?.projectId?.trim();
  const databaseId = firebaseAppletConfig?.firestoreDatabaseId?.trim() || '(default)';
  if (!projectId || projectId === 'remixed-project-id') return false;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(uid)}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return false;
    const json: any = await resp.json();
    const role = String(parseFirestoreField(json?.fields?.platformRole) || '').toLowerCase();
    return role === 'super_admin' || role === 'platform_admin';
  } catch {
    return false;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token.length > 20 ? token : null;
  }
  return null;
}

export async function verifyCallerIdentity(req: Request): Promise<VerifiedCaller | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;

  try {
    const adminAuth = getFirebaseAdminAuth();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const uid = decoded.uid;
    const email = String(decoded.email || '').trim().toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);

    let isPlatformAdmin = emailVerified && Boolean(email) && PLATFORM_ADMIN_EMAILS.has(email);
    if (!isPlatformAdmin && uid) {
      isPlatformAdmin = await checkFirestoreUserPlatformAdmin(uid, idToken);
    }

    return {
      uid,
      email,
      emailVerified,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      isPlatformAdmin,
      idToken,
    };
  } catch (err: any) {
    console.warn('[EntitlementGate] Firebase token verification failed:', err?.message || err);
    return null;
  }
}

/**
 * Authoritatively calculate INR subtotal, GST, and total paise on the server from the Plan Catalog.
 */
export function calculateAuthoritativeCheckoutAmount(params: {
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP' | 'MARKETPLACE_PURCHASE' | 'GENERAL';
  planId?: string;
  billingInterval?: string;
  packId?: string;
  requestedAmountInr?: number;
}): {
  subtotalInr: number;
  gstInr: number;
  totalInr: number;
  amountPaise: number;
  resolvedPlanId?: PublishingPlanId;
  resolvedInterval?: BillingInterval;
  resolvedPackId?: AddOnPackId;
  description: string;
} {
  const interval: BillingInterval =
    String(params.billingInterval || '').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';

  if (params.purpose === 'SUBSCRIPTION_UPGRADE' && params.planId) {
    const planId = String(params.planId).toUpperCase() as PublishingPlanId;
    const plan = PlanCatalogService.getPlan(planId);
    if (!plan || plan.status !== 'ACTIVE' || plan.planId === 'BASIC') {
      throw new Error(`Invalid or non-billable subscription plan: ${planId}`);
    }

    let subtotalInr = 0;
    if (plan.planId === 'PAY_AS_YOU_GO') {
      const minTopUp = plan.meteredRates?.minWalletTopUpInr || 499;
      const requested = Number(params.requestedAmountInr || minTopUp);
      if (!Number.isFinite(requested) || requested < minTopUp) {
        throw new Error(`Pay As You Go requires a minimum opening wallet balance of ₹${minTopUp}.`);
      }
      subtotalInr = Math.round(requested);
    } else if (interval === 'ANNUAL' && typeof plan.annualMonthlyPrice === 'number') {
      subtotalInr = Math.round(plan.annualMonthlyPrice * 12);
    } else {
      subtotalInr = Math.round(plan.price);
    }

    if (subtotalInr <= 0) {
      throw new Error('Selected plan must have a positive billable price.');
    }

    const totalInr = Math.round(subtotalInr * (1 + GST_RATE));
    const gstInr = totalInr - subtotalInr;

    return {
      subtotalInr,
      gstInr,
      totalInr,
      amountPaise: totalInr * 100,
      resolvedPlanId: plan.planId,
      resolvedInterval: interval,
      description:
        plan.planId === 'PAY_AS_YOU_GO'
          ? `Pay As You Go Wallet Recharge (₹${subtotalInr} + 18% GST)`
          : `${plan.name} (${interval === 'ANNUAL' ? 'Annual' : 'Monthly'}) + 18% GST`,
    };
  }

  if (params.purpose === 'ADDON_PACK' && params.packId) {
    const packId = String(params.packId).toUpperCase() as AddOnPackId;
    const pack = PlanCatalogService.getAddOnPack(packId);
    if (!pack) {
      throw new Error(`Unknown add-on pack: ${packId}`);
    }
    const subtotalInr = Math.round(pack.priceInr);
    const totalInr = Math.round(subtotalInr * (1 + GST_RATE));
    const gstInr = totalInr - subtotalInr;

    return {
      subtotalInr,
      gstInr,
      totalInr,
      amountPaise: totalInr * 100,
      resolvedPackId: pack.packId,
      description: `${pack.name} (${pack.allowanceSummary}) + 18% GST`,
    };
  }

  if (params.purpose === 'WALLET_TOPUP') {
    const minTopUp = 499;
    const requested = Math.round(Number(params.requestedAmountInr || 0));
    if (!Number.isFinite(requested) || requested < minTopUp) {
      throw new Error(`Minimum Pay As You Go wallet recharge is ₹${minTopUp}.`);
    }
    const totalInr = Math.round(requested * (1 + GST_RATE));
    const gstInr = totalInr - requested;
    return {
      subtotalInr: requested,
      gstInr,
      totalInr,
      amountPaise: totalInr * 100,
      resolvedPlanId: 'PAY_AS_YOU_GO',
      description: `Workspace Wallet Recharge (₹${requested} + 18% GST)`,
    };
  }

  // Marketplace purchase or general validated amount (minimum ₹1)
  const requested = Number(params.requestedAmountInr || 0);
  if (!Number.isFinite(requested) || requested < 1) {
    throw new Error('Order amount must be at least ₹1.');
  }
  const totalInr = Math.round(requested);
  return {
    subtotalInr: totalInr,
    gstInr: 0,
    totalInr,
    amountPaise: Math.round(requested * 100),
    description: 'YouPress Commercial Payment',
  };
}

export const serverEntitlementGate = {
  recordPendingOrder(order: PendingRazorpayOrder): void {
    pendingOrdersMap.set(order.orderId, order);
    persistPendingOrders();
  },

  getPendingOrder(orderId: string): PendingRazorpayOrder | null {
    return pendingOrdersMap.get(orderId) || null;
  },

  getAllSubscriptions(): VerifiedServerSubscription[] {
    const unique = new Map<string, VerifiedServerSubscription>();
    for (const rec of subscriptionByTenant.values()) {
      unique.set(rec.uid || rec.tenantId, rec);
    }
    for (const rec of subscriptionByUid.values()) {
      unique.set(rec.uid || rec.tenantId, rec);
    }
    return Array.from(unique.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  /**
   * Activate or update a user's paid subscription strictly after verified Razorpay payment or webhook.
   */
  activateFromVerifiedPayment(params: {
    orderId: string;
    paymentId: string;
    uid?: string;
    tenantId?: string;
    email?: string;
    paidAmountPaise?: number;
    source: 'RAZORPAY_CHECKOUT' | 'RAZORPAY_WEBHOOK';
    fallbackPlanId?: PublishingPlanId;
    fallbackBillingInterval?: BillingInterval;
  }): VerifiedServerSubscription | null {
    const pending = pendingOrdersMap.get(params.orderId);
    const uid = pending?.uid || params.uid || '';
    const tenantId = pending?.tenantId || params.tenantId || (uid ? `tenant_${uid}` : '');
    const email = pending?.email || params.email;

    if (!uid && !tenantId) return null;

    // Verify paid amount matches or exceeds server-computed pending order amount
    if (
      pending &&
      typeof params.paidAmountPaise === 'number' &&
      params.paidAmountPaise > 0 &&
      params.paidAmountPaise < pending.amountPaise
    ) {
      throw new Error(
        `Paid amount (₹${(params.paidAmountPaise / 100).toFixed(2)}) is less than required order total (₹${(
          pending.amountPaise / 100
        ).toFixed(2)}).`
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const existing =
      (uid ? subscriptionByUid.get(uid) : undefined) ||
      (tenantId ? subscriptionByTenant.get(tenantId) : undefined);

    if (pending) {
      pending.verifiedAt = nowIso;
      pending.paymentId = params.paymentId;
      pendingOrdersMap.set(pending.orderId, pending);
      persistPendingOrders();
    }

    // Handle Add-On Pack credit
    if (pending?.purpose === 'ADDON_PACK' && pending.packId) {
      const pack = PlanCatalogService.getAddOnPack(pending.packId);
      if (existing && pack) {
        const updated: VerifiedServerSubscription = {
          ...existing,
          bonusEditions: existing.bonusEditions + (pack.limitIncrements.editionLimit || 0),
          bonusVideos: existing.bonusVideos + (pack.limitIncrements.youtubeVideoLimit || 0),
          bonusDeskOps: existing.bonusDeskOps + (pack.limitIncrements.monthlyAIUsageLimit || 0),
          amountPaidInr: existing.amountPaidInr + pending.totalInr,
          paymentId: params.paymentId,
          orderId: params.orderId,
          updatedAt: nowIso,
        };
        if (updated.uid) subscriptionByUid.set(updated.uid, updated);
        if (updated.tenantId) subscriptionByTenant.set(updated.tenantId, updated);
        persistSubscriptions();
        firestoreSubCache.clear();
        return updated;
      }
    }

    const planId: PublishingPlanId =
      pending?.planId ||
      params.fallbackPlanId ||
      (pending?.purpose === 'WALLET_TOPUP' ? 'PAY_AS_YOU_GO' : 'STANDARD');
    const billingInterval: BillingInterval =
      pending?.billingInterval || params.fallbackBillingInterval || 'MONTHLY';

    const periodEnd = new Date(now);
    if (planId === 'PAY_AS_YOU_GO') {
      periodEnd.setFullYear(now.getFullYear() + 1); // Wallet balance valid 12 months
    } else if (billingInterval === 'ANNUAL') {
      periodEnd.setFullYear(now.getFullYear() + 1);
    } else {
      periodEnd.setMonth(now.getMonth() + 1);
    }

    const addedWalletCredit =
      planId === 'PAY_AS_YOU_GO' || pending?.purpose === 'WALLET_TOPUP'
        ? pending?.subtotalInr || Math.round((params.paidAmountPaise || 0) / 118)
        : 0;

    const record: VerifiedServerSubscription = {
      uid: uid || existing?.uid || tenantId,
      tenantId: tenantId || existing?.tenantId || `tenant_${uid}`,
      email: email || existing?.email,
      planId,
      billingInterval,
      status: 'ACTIVE',
      source: params.source,
      paymentId: params.paymentId,
      orderId: params.orderId,
      amountPaidInr: pending?.totalInr || Math.round((params.paidAmountPaise || 0) / 100),
      walletBalanceInr: (existing?.walletBalanceInr || 0) + addedWalletCredit,
      currentPeriodStart: nowIso,
      currentPeriodEnd: periodEnd.toISOString(),
      editionsUsed: 0,
      videosUsed: 0,
      deskOpsUsed: 0,
      bonusEditions: existing?.bonusEditions || 0,
      bonusVideos: existing?.bonusVideos || 0,
      bonusDeskOps: existing?.bonusDeskOps || 0,
      hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? true,
      updatedAt: nowIso,
    };

    if (record.uid) subscriptionByUid.set(record.uid, record);
    if (record.tenantId) subscriptionByTenant.set(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();
    return record;
  },

  /**
   * Platform Admin manual grant or revocation (synced with Firestore admin writes).
   */
  setAdminGrant(params: {
    uid: string;
    tenantId: string;
    email?: string;
    planId: PublishingPlanId;
    status: 'ACTIVE' | 'CANCELLED' | 'SUSPENDED';
    durationDays: number;
    walletBalanceInr?: number;
    reason?: string;
    grantedBy: string;
  }): VerifiedServerSubscription {
    const now = new Date();
    const periodEnd = new Date(now.getTime() + Math.max(1, params.durationDays) * 86400 * 1000);
    const existing =
      subscriptionByUid.get(params.uid) || subscriptionByTenant.get(params.tenantId);

    const record: VerifiedServerSubscription = {
      uid: params.uid,
      tenantId: params.tenantId,
      email: params.email || existing?.email,
      planId: params.planId,
      billingInterval: params.durationDays >= 360 ? 'ANNUAL' : 'MONTHLY',
      status: params.status,
      source: 'ADMIN_GRANT',
      amountPaidInr: existing?.amountPaidInr || 0,
      walletBalanceInr:
        typeof params.walletBalanceInr === 'number'
          ? params.walletBalanceInr
          : params.planId === 'PAY_AS_YOU_GO'
          ? Math.max(499, existing?.walletBalanceInr || 0)
          : existing?.walletBalanceInr || 0,
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
      editionsUsed: params.status === 'ACTIVE' ? 0 : existing?.editionsUsed || 0,
      videosUsed: params.status === 'ACTIVE' ? 0 : existing?.videosUsed || 0,
      deskOpsUsed: params.status === 'ACTIVE' ? 0 : existing?.deskOpsUsed || 0,
      bonusEditions: existing?.bonusEditions || 0,
      bonusVideos: existing?.bonusVideos || 0,
      bonusDeskOps: existing?.bonusDeskOps || 0,
      reason: params.reason || 'Platform Administrator Activation',
      grantedBy: params.grantedBy,
      updatedAt: now.toISOString(),
    };

    if (record.uid) subscriptionByUid.set(record.uid, record);
    if (record.tenantId) subscriptionByTenant.set(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();
    return record;
  },

  /**
   * Resolve authoritative commercial access for a verified caller.
   */
  async resolveEntitlement(
    caller: VerifiedCaller,
    requestedTenantId?: string
  ): Promise<ResolvedEntitlement> {
    const tenantId =
      typeof requestedTenantId === 'string' && requestedTenantId.trim()
        ? requestedTenantId.trim().slice(0, 128)
        : `tenant_${caller.uid}`;

    if (caller.isPlatformAdmin) {
      return {
        hasPaidAccess: true,
        isPlatformAdmin: true,
        status: 'ACTIVE',
        planId: 'PREMIUM',
        planName: 'Platform Administrator (Unlimited)',
        billingInterval: 'ANNUAL',
        source: 'PLATFORM_ADMIN',
        tenantId,
        uid: caller.uid,
        email: caller.email,
        walletBalanceInr: 0,
        usage: {
          editionsUsed: 0,
          editionsLimit: -1,
          videosUsed: 0,
          videosLimit: -1,
          deskOpsUsed: 0,
          deskOpsLimit: -1,
        },
      };
    }

    // 1. Check server-side verified payment / trial store
    let sub: VerifiedServerSubscription | null =
      subscriptionByUid.get(caller.uid) || subscriptionByTenant.get(tenantId) || null;

    // 2. Check Firestore publisherSubscriptions if no paid local sub exists (catches admin grants & cross-instance records)
    const isLocallyActivePaid =
      sub &&
      sub.status === 'ACTIVE' &&
      sub.planId !== 'BASIC' &&
      new Date(sub.currentPeriodEnd).getTime() > Date.now() &&
      (sub.planId !== 'PAY_AS_YOU_GO' || sub.walletBalanceInr > 0);

    if (!isLocallyActivePaid) {
      const fsSub = await fetchAdminGrantedSubscriptionFromFirestore(
        caller.uid,
        tenantId,
        caller.idToken
      );
      if (fsSub) {
        if (!sub || fsSub.planId !== 'BASIC' || fsSub.status !== 'TRIALING' || fsSub.updatedAt >= sub.updatedAt) {
          sub = fsSub;
          if (sub.uid) subscriptionByUid.set(sub.uid, sub);
          if (sub.tenantId) subscriptionByTenant.set(sub.tenantId, sub);
          persistSubscriptions();
        }
      }
    }

    // 3. Auto-activate one-time 14-day Free Trial (2 Print Editions + 2 YouTube Videos) upon first registration/session
    if (!sub) {
      const now = new Date();
      const trialDays = PlanCatalogService.getPlan('BASIC')?.trialDays || 14;
      const trialEnd = new Date(now.getTime() + trialDays * 86400 * 1000);
      const trialRecord: VerifiedServerSubscription = {
        uid: caller.uid,
        tenantId,
        email: caller.email,
        planId: 'BASIC',
        billingInterval: 'MONTHLY',
        status: 'TRIALING',
        source: 'FREE_TRIAL',
        amountPaidInr: 0,
        walletBalanceInr: 0,
        currentPeriodStart: now.toISOString(),
        currentPeriodEnd: trialEnd.toISOString(),
        editionsUsed: 0,
        videosUsed: 0,
        deskOpsUsed: 0,
        bonusEditions: 0,
        bonusVideos: 0,
        bonusDeskOps: 0,
        hasUsedFreeTrial: true,
        reason: 'Auto-activated 14-day Free Trial (2 Print Editions & 2 Broadcast Videos)',
        updatedAt: now.toISOString(),
      };
      subscriptionByUid.set(caller.uid, trialRecord);
      subscriptionByTenant.set(tenantId, trialRecord);
      persistSubscriptions();
      sub = trialRecord;
    }

    const nowMs = Date.now();
    const endMs = new Date(sub.currentPeriodEnd).getTime();
    const isExpired = Number.isFinite(endMs) && endMs <= nowMs;

    if (sub.planId === 'BASIC') {
      const trialPlan = PlanCatalogService.getPlan('BASIC');
      const baseEditions = trialPlan?.limits.editionLimit ?? 2;
      const baseVideos = trialPlan?.limits.youtubeVideoLimit ?? 2;
      const baseDeskOps = trialPlan?.limits.monthlyAIUsageLimit ?? 20;
      const trialOperational = (sub.status === 'TRIALING' || sub.status === 'ACTIVE') && !isExpired;

      if (!trialOperational) {
        const effectiveStatus = isExpired ? 'EXPIRED' : sub.status;
        return {
          hasPaidAccess: false,
          isPlatformAdmin: false,
          status: effectiveStatus,
          planId: 'BASIC',
          planName: trialPlan?.name || 'Free Trial',
          billingInterval: 'MONTHLY',
          source: sub.source || 'FREE_TRIAL',
          tenantId: sub.tenantId || tenantId,
          uid: caller.uid,
          email: caller.email,
          currentPeriodStart: sub.currentPeriodStart,
          currentPeriodEnd: sub.currentPeriodEnd,
          walletBalanceInr: 0,
          usage: {
            editionsUsed: sub.editionsUsed,
            editionsLimit: baseEditions,
            videosUsed: sub.videosUsed,
            videosLimit: baseVideos,
            deskOpsUsed: sub.deskOpsUsed,
            deskOpsLimit: baseDeskOps,
          },
          reason:
            effectiveStatus === 'EXPIRED'
              ? 'Your 14-day Free Trial has expired. Choose Pay As You Go (₹499 wallet) or a monthly publishing plan to continue.'
              : `Your Free Trial status is ${effectiveStatus}. Activate a paid publishing plan to continue.`,
        };
      }

      return {
        hasPaidAccess: true,
        isPlatformAdmin: false,
        status: 'TRIALING',
        planId: 'BASIC',
        planName: trialPlan?.name || 'Free Trial',
        billingInterval: 'MONTHLY',
        source: sub.source || 'FREE_TRIAL',
        tenantId: sub.tenantId || tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        walletBalanceInr: 0,
        usage: {
          editionsUsed: sub.editionsUsed,
          editionsLimit: baseEditions + (sub.bonusEditions || 0),
          videosUsed: sub.videosUsed,
          videosLimit: baseVideos + (sub.bonusVideos || 0),
          deskOpsUsed: sub.deskOpsUsed,
          deskOpsLimit: baseDeskOps + (sub.bonusDeskOps || 0),
        },
      };
    }

    if (sub.status !== 'ACTIVE' || isExpired) {
      const effectiveStatus = isExpired ? 'EXPIRED' : sub.status;
      const plan = PlanCatalogService.getPlan(sub.planId);
      return {
        hasPaidAccess: false,
        isPlatformAdmin: false,
        status: effectiveStatus,
        planId: sub.planId,
        planName: plan?.name || sub.planId,
        billingInterval: sub.billingInterval,
        source: sub.source,
        tenantId: sub.tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        walletBalanceInr: sub.walletBalanceInr,
        usage: {
          editionsUsed: sub.editionsUsed,
          editionsLimit: 0,
          videosUsed: sub.videosUsed,
          videosLimit: 0,
          deskOpsUsed: sub.deskOpsUsed,
          deskOpsLimit: 0,
        },
        reason:
          effectiveStatus === 'EXPIRED'
            ? 'Your subscription period has expired. Please renew your plan to continue publishing.'
            : `Your subscription status is ${effectiveStatus}. Please activate a paid plan to continue.`,
      };
    }

    if (sub.planId === 'PAY_AS_YOU_GO' && sub.walletBalanceInr <= 0) {
      return {
        hasPaidAccess: false,
        isPlatformAdmin: false,
        status: 'UNPAID',
        planId: 'PAY_AS_YOU_GO',
        planName: 'Pay As You Go (Balance Depleted)',
        billingInterval: 'MONTHLY',
        source: sub.source,
        tenantId: sub.tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        walletBalanceInr: 0,
        usage: {
          editionsUsed: sub.editionsUsed,
          editionsLimit: -1,
          videosUsed: sub.videosUsed,
          videosLimit: -1,
          deskOpsUsed: sub.deskOpsUsed,
          deskOpsLimit: -1,
        },
        reason: 'Your Pay As You Go wallet balance is ₹0. Recharge at least ₹499 to continue.',
      };
    }

    const plan = PlanCatalogService.getPlan(sub.planId);
    const baseEditions = plan?.limits.editionLimit ?? 30;
    const baseVideos = plan?.limits.youtubeVideoLimit ?? 20;
    const baseDeskOps = plan?.limits.monthlyAIUsageLimit ?? 200;

    return {
      hasPaidAccess: true,
      isPlatformAdmin: false,
      status: 'ACTIVE',
      planId: sub.planId,
      planName: plan?.name || sub.planId,
      billingInterval: sub.billingInterval,
      source: sub.source,
      tenantId: sub.tenantId,
      uid: caller.uid,
      email: caller.email,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      walletBalanceInr: sub.walletBalanceInr,
      usage: {
        editionsUsed: sub.editionsUsed,
        editionsLimit: baseEditions === -1 ? -1 : baseEditions + (sub.bonusEditions || 0),
        videosUsed: sub.videosUsed,
        videosLimit: baseVideos === -1 ? -1 : baseVideos + (sub.bonusVideos || 0),
        deskOpsUsed: sub.deskOpsUsed,
        deskOpsLimit: baseDeskOps === -1 ? -1 : baseDeskOps + (sub.bonusDeskOps || 0),
      },
    };
  },

  /**
   * Check whether a specific billable action is within the active plan's remaining quota/wallet.
   */
  checkCapabilityQuota(
    entitlement: ResolvedEntitlement,
    capability: BillableCapability
  ): { allowed: boolean; reason?: string; code?: string } {
    if (entitlement.isPlatformAdmin) return { allowed: true };
    if (!entitlement.hasPaidAccess) {
      return {
        allowed: false,
        code: 'PAYMENT_REQUIRED',
        reason:
          entitlement.reason ||
          'An active paid plan is required to use this service. Please complete payment in Billing & Plans.',
      };
    }

    if (entitlement.planId === 'PAY_AS_YOU_GO') {
      const rate = capability === 'edition' ? 79 : capability === 'video' ? 39 : capability === 'desk' ? 3 : 0;
      if (rate > 0 && entitlement.walletBalanceInr < rate) {
        return {
          allowed: false,
          code: 'INSUFFICIENT_WALLET_BALANCE',
          reason: `Insufficient Pay As You Go wallet balance (₹${entitlement.walletBalanceInr} available; ₹${rate} required). Please recharge your wallet.`,
        };
      }
      return { allowed: true };
    }

    const isTrial = entitlement.planId === 'BASIC';

    if (
      capability === 'edition' &&
      entitlement.usage.editionsLimit >= 0 &&
      entitlement.usage.editionsUsed >= entitlement.usage.editionsLimit
    ) {
      return {
        allowed: false,
        code: isTrial ? 'TRIAL_EDITION_LIMIT_REACHED' : 'PLAN_EDITION_LIMIT_REACHED',
        reason: isTrial
          ? `Free Trial limit reached (${entitlement.usage.editionsUsed} of ${entitlement.usage.editionsLimit} newspaper editions used). Upgrade to Newsroom Pro (₹2,999/mo) or recharge Pay As You Go (₹499) in Billing.`
          : `Monthly edition allowance reached (${entitlement.usage.editionsUsed} of ${entitlement.usage.editionsLimit}). Purchase the Extra Print Pack or upgrade your plan.`,
      };
    }

    if (
      capability === 'video' &&
      entitlement.usage.videosLimit >= 0 &&
      entitlement.usage.videosUsed >= entitlement.usage.videosLimit
    ) {
      return {
        allowed: false,
        code: isTrial ? 'TRIAL_VIDEO_LIMIT_REACHED' : 'PLAN_VIDEO_LIMIT_REACHED',
        reason: isTrial
          ? `Free Trial limit reached (${entitlement.usage.videosUsed} of ${entitlement.usage.videosLimit} YouTube broadcast videos used). Recharge Pay As You Go (₹499) or upgrade to Broadcast Pro in Billing.`
          : `Monthly broadcast bulletin allowance reached (${entitlement.usage.videosUsed} of ${entitlement.usage.videosLimit}). Purchase the Extra Broadcast Pack or upgrade your plan.`,
      };
    }

    if (
      capability === 'desk' &&
      entitlement.usage.deskOpsLimit >= 0 &&
      entitlement.usage.deskOpsUsed >= entitlement.usage.deskOpsLimit
    ) {
      return {
        allowed: false,
        code: isTrial ? 'TRIAL_DESK_LIMIT_REACHED' : 'PLAN_DESK_LIMIT_REACHED',
        reason: isTrial
          ? `Free Trial limit reached (${entitlement.usage.deskOpsUsed} of ${entitlement.usage.deskOpsLimit} editorial desk operations used). Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro in Billing.`
          : `Monthly editorial desk allowance reached (${entitlement.usage.deskOpsUsed} of ${entitlement.usage.deskOpsLimit}). Purchase the Extra Editorial Desk Pack or upgrade your plan.`,
      };
    }

    return { allowed: true };
  },

  /**
   * Atomically record consumed quota (or deduct PAYG balance) on the server after billable work succeeds.
   */
  recordBillableConsumption(uid: string, tenantId: string, capability: 'edition' | 'video' | 'desk'): void {
    const rec = subscriptionByUid.get(uid) || subscriptionByTenant.get(tenantId);
    if (!rec) return;

    if (capability === 'edition') {
      rec.editionsUsed += 1;
      if (rec.planId === 'PAY_AS_YOU_GO') {
        rec.walletBalanceInr = Math.max(0, rec.walletBalanceInr - 79);
      }
    } else if (capability === 'video') {
      rec.videosUsed += 1;
      if (rec.planId === 'PAY_AS_YOU_GO') {
        rec.walletBalanceInr = Math.max(0, rec.walletBalanceInr - 39);
      }
    } else if (capability === 'desk') {
      rec.deskOpsUsed += 1;
      if (rec.planId === 'PAY_AS_YOU_GO') {
        rec.walletBalanceInr = Math.max(0, rec.walletBalanceInr - 3);
      }
    }

    rec.updatedAt = new Date().toISOString();
    if (rec.uid) subscriptionByUid.set(rec.uid, rec);
    if (rec.tenantId) subscriptionByTenant.set(rec.tenantId, rec);
    persistSubscriptions();
  },

  /**
   * Express middleware: requires valid verified Firebase ID token.
   */
  requireAuthenticatedUser() {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const caller = await verifyCallerIdentity(req);
      if (!caller) {
        return res.status(401).json({
          error: 'Authentication required. Please sign in to continue.',
          code: 'AUTH_REQUIRED',
        });
      }
      req.verifiedCaller = caller;
      return next();
    };
  },

  /**
   * Express middleware: requires verified Firebase ID token AND active paid subscription/admin grant.
   */
  requirePaidEntitlement(capability: BillableCapability = 'any') {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const caller = await verifyCallerIdentity(req);
      if (!caller) {
        return res.status(401).json({
          error: 'Authentication required. Please sign in to continue.',
          code: 'AUTH_REQUIRED',
        });
      }
      req.verifiedCaller = caller;

      const requestedTenantId =
        (typeof req.body?.tenantId === 'string' && req.body.tenantId) ||
        (typeof req.query?.tenantId === 'string' && req.query.tenantId) ||
        (typeof req.headers['x-tenant-id'] === 'string' && req.headers['x-tenant-id']) ||
        undefined;

      const entitlement = await serverEntitlementGate.resolveEntitlement(caller, requestedTenantId);
      req.resolvedEntitlement = entitlement;

      const check = serverEntitlementGate.checkCapabilityQuota(entitlement, capability);
      if (!check.allowed) {
        const statusCode =
          check.code === 'PAYMENT_REQUIRED' || check.code === 'INSUFFICIENT_WALLET_BALANCE' ? 402 : 429;
        return res.status(statusCode).json({
          error: check.reason || 'An active paid subscription is required to use this service.',
          code: check.code || 'PAYMENT_REQUIRED',
          entitlement,
        });
      }

      return next();
    };
  },
};
