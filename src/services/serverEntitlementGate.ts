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
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Request, Response, NextFunction } from 'express';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GCP_FIREBASE_CONFIG } from '../config/gcpFirebaseConfig';
import { PlanCatalogService } from './planCatalogService';
import type { AddOnPackId, BillingInterval, PublishingPlanId } from '../types/billing';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');

const SUBSCRIPTIONS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'verified_subscriptions.json');
const PENDING_ORDERS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'verified_pending_orders.json');
const USER_STATES_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'user_account_states.json');
const TRIAL_USED_EMAILS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'trial_used_emails.json');
const FAILURES_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'operation_failures.json');
const ADMIN_AUDIT_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'admin_audit_logs.json');
const PROMO_COUPONS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'promo_coupons.json');
const COUPON_REDEMPTIONS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'coupon_redemptions.json');
const MARKETING_CONTACTS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'marketing_contacts.json');

export const PLATFORM_ADMIN_EMAILS = new Set([
  'alfanews0861@gmail.com',
  'alfanewsservice@gmail.com',
]);

export function isStrictAdminEmail(email?: string | null, emailVerified = true): boolean {
  if (!emailVerified || !email) return false;
  return PLATFORM_ADMIN_EMAILS.has(String(email).trim().toLowerCase());
}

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
  manualCreditsInr?: number;
  hasUsedFreeTrial?: boolean;
  lastActivityAt?: string;
  lastLoginAt?: string;
  couponCode?: string;
  discountInr?: number;
  reason?: string;
  grantedBy?: string;
  updatedAt: string;
}

export interface UserAccountStateRecord {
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
  lastInactivityGapDays?: number;
  lastInactivityGapRecordedAt?: string;
}

export interface OperationFailureRecord {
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
}

export interface AdminAuditRecord {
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

export type MarketingConsentSource =
  | 'signup'
  | 'google_onboarding'
  | 'user_portal'
  | 'account_deletion_opt_in'
  | 'admin_import';

export interface MarketingContactRecord {
  contactId: string;
  email: string;
  consentGranted: boolean;
  consentSource: MarketingConsentSource;
  consentTextVersion: string;
  consentedAt: string;
  unsubscribedAt?: string;
  updatedAt: string;
}

export type CouponType = 'CAMPAIGN_MULTI_USER' | 'SPECIAL_SINGLE_USE';
export type CouponDiscountMode = 'PERCENT' | 'FIXED_INR';
export type CouponTargetAudience = 'ALL_USERS' | 'INACTIVE_USERS' | 'FIRST_PAID_ONLY' | 'SPECIFIC_EMAIL';
export type CouponScope = 'ALL' | 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
export type CouponStatus = 'ACTIVE' | 'EXHAUSTED' | 'DISABLED';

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
  activeReservation?: {
    uid: string;
    email?: string;
    orderId: string;
    reservedAt: string;
    expiresAt: string;
  };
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
  packId?: AddOnPackId;
  orderId: string;
  paymentId?: string;
  originalSubtotalInr: number;
  discountInr: number;
  discountedSubtotalInr: number;
  gstInr: number;
  finalTotalInr: number;
  redeemedAt: string;
}

export interface CouponPricingQuote {
  coupon: {
    couponId: string;
    code: string;
    type: CouponType;
    discountMode: CouponDiscountMode;
    discountValue: number;
    description?: string;
    expiresAt: string;
  };
  originalSubtotalInr: number;
  discountInr: number;
  discountedSubtotalInr: number;
  gstInr: number;
  totalInr: number;
  amountPaise: number;
  isFreeFullDiscount: boolean;
  resolvedPlanId?: PublishingPlanId;
  resolvedInterval?: BillingInterval;
  resolvedPackId?: AddOnPackId;
  description: string;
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
  couponId?: string;
  couponCode?: string;
  couponType?: CouponType;
  originalSubtotalInr?: number;
  discountInr?: number;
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
  const rawProjectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    GCP_FIREBASE_CONFIG.projectId;
  const projectId =
    typeof rawProjectId === 'string' && rawProjectId.trim() && rawProjectId !== 'remixed-project-id'
      ? rawProjectId.trim()
      : '';

  if (!projectId) {
    throw new Error('Firebase projectId is not configured in GCP configuration.');
  }

  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

// In-memory stores backed by disk persistence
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

function getSubscriptionByTenantSafe(tenantId?: string | null, uid?: string | null): VerifiedServerSubscription | undefined {
  if (!tenantId || isGenericSharedTenantId(tenantId)) return undefined;
  const rec = subscriptionByTenant.get(tenantId);
  if (!rec) return undefined;
  if (uid && rec.uid && rec.uid !== uid) return undefined;
  return rec;
}

function setSubscriptionByTenantSafe(tenantId: string | undefined | null, rec: VerifiedServerSubscription): void {
  if (!tenantId || isGenericSharedTenantId(tenantId)) return;
  subscriptionByTenant.set(tenantId, rec);
}

const subscriptionByUid = new Map<string, VerifiedServerSubscription>();
const subscriptionByTenant = new Map<string, VerifiedServerSubscription>();
const pendingOrdersMap = new Map<string, PendingRazorpayOrder>();
const userStatesByUid = new Map<string, UserAccountStateRecord>();
const usedTrialEmails = new Set<string>();
const failuresList: OperationFailureRecord[] = [];
const adminAuditLogsList: AdminAuditRecord[] = [];
const promoCouponsByCode = new Map<string, PromoCouponRecord>();
const promoCouponsById = new Map<string, PromoCouponRecord>();
const couponRedemptionsList: CouponRedemptionRecord[] = [];
const marketingContactsById = new Map<string, MarketingContactRecord>();
const lastActivityFlushByUid = new Map<string, number>();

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
            setSubscriptionByTenantSafe(rec.tenantId, rec);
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

  try {
    if (fs.existsSync(USER_STATES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USER_STATES_FILE, 'utf8'));
      const records: UserAccountStateRecord[] = Array.isArray(parsed?.records)
        ? parsed.records
        : parsed && typeof parsed === 'object'
        ? Object.values(parsed)
        : [];
      for (const rec of records) {
        if (rec && typeof rec.uid === 'string' && rec.uid) {
          userStatesByUid.set(rec.uid, rec);
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load user account states store:', err);
  }

  try {
    if (fs.existsSync(TRIAL_USED_EMAILS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(TRIAL_USED_EMAILS_FILE, 'utf8'));
      const emails: string[] = Array.isArray(parsed?.emails) ? parsed.emails : [];
      for (const e of emails) {
        if (typeof e === 'string' && e.trim()) {
          usedTrialEmails.add(e.trim().toLowerCase());
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load trial-used emails store:', err);
  }

  try {
    if (fs.existsSync(FAILURES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(FAILURES_FILE, 'utf8'));
      if (Array.isArray(parsed?.records)) {
        failuresList.push(...parsed.records.slice(0, 1000));
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load operation failures store:', err);
  }

  try {
    if (fs.existsSync(ADMIN_AUDIT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_AUDIT_FILE, 'utf8'));
      if (Array.isArray(parsed?.records)) {
        adminAuditLogsList.push(...parsed.records.slice(0, 2000));
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load admin audit logs store:', err);
  }

  try {
    if (fs.existsSync(PROMO_COUPONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PROMO_COUPONS_FILE, 'utf8'));
      if (Array.isArray(parsed?.records)) {
        for (const rec of parsed.records as PromoCouponRecord[]) {
          if (rec && typeof rec.code === 'string' && typeof rec.couponId === 'string') {
            promoCouponsByCode.set(rec.code.toUpperCase(), rec);
            promoCouponsById.set(rec.couponId, rec);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load promo coupons store:', err);
  }

  try {
    if (fs.existsSync(COUPON_REDEMPTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(COUPON_REDEMPTIONS_FILE, 'utf8'));
      if (Array.isArray(parsed?.records)) {
        couponRedemptionsList.push(...parsed.records.slice(0, 5000));
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load coupon redemptions store:', err);
  }

  try {
    if (fs.existsSync(MARKETING_CONTACTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MARKETING_CONTACTS_FILE, 'utf8'));
      if (Array.isArray(parsed?.records)) {
        for (const rec of parsed.records as MarketingContactRecord[]) {
          if (rec && typeof rec.contactId === 'string' && typeof rec.email === 'string') {
            marketingContactsById.set(rec.contactId, rec);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[EntitlementGate] Could not load marketing contacts store:', err);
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

function persistUserStates(): void {
  try {
    const dir = path.dirname(USER_STATES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      USER_STATES_FILE,
      JSON.stringify({ records: Array.from(userStatesByUid.values()), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist user states:', err);
  }
}

const TRIAL_ALREADY_USED_REASON =
  'You have already used your free trial on this account. Please subscribe to any paid plan or Pay As You Go (₹499 wallet) below to continue.';

function persistUsedTrialEmails(): void {
  try {
    const dir = path.dirname(TRIAL_USED_EMAILS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      TRIAL_USED_EMAILS_FILE,
      JSON.stringify({ emails: Array.from(usedTrialEmails.values()), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist trial-used emails:', err);
  }
}

function reactivateDeletedUserStateIfNeeded(uid?: string, email?: string, tenantId?: string, actor = 'payment_system'): void {
  if (!uid) return;
  const existingState = userStatesByUid.get(uid);
  if (existingState && existingState.status === 'deleted') {
    userStatesByUid.set(uid, {
      ...existingState,
      email: email || existingState.email,
      tenantId: tenantId || existingState.tenantId,
      status: 'active',
      reason: 'Subscribed to a paid plan',
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
      deletedAt: undefined,
    });
    persistUserStates();
  }
}

function persistFailures(): void {
  try {
    const dir = path.dirname(FAILURES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      FAILURES_FILE,
      JSON.stringify({ records: failuresList.slice(0, 1000), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist operation failures:', err);
  }
}

function persistAdminAuditLogs(): void {
  try {
    const dir = path.dirname(ADMIN_AUDIT_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      ADMIN_AUDIT_FILE,
      JSON.stringify({ records: adminAuditLogsList.slice(0, 2000), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist admin audit logs:', err);
  }
}

function persistPromoCoupons(): void {
  try {
    const dir = path.dirname(PROMO_COUPONS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      PROMO_COUPONS_FILE,
      JSON.stringify({ records: Array.from(promoCouponsById.values()), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist promo coupons:', err);
  }
}

function persistMarketingContacts(): void {
  try {
    const dir = path.dirname(MARKETING_CONTACTS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      MARKETING_CONTACTS_FILE,
      JSON.stringify({ records: Array.from(marketingContactsById.values()), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist marketing contacts:', err);
  }
}

function buildMarketingContactId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 28);
  return `mc_${hash}`;
}

function persistCouponRedemptions(): void {
  try {
    const dir = path.dirname(COUPON_REDEMPTIONS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      COUPON_REDEMPTIONS_FILE,
      JSON.stringify({ records: couponRedemptionsList.slice(0, 5000), updatedAt: new Date().toISOString() }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.warn('[EntitlementGate] Could not persist coupon redemptions:', err);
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

  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    GCP_FIREBASE_CONFIG.projectId
  ).trim();
  const rawDbId = (
    process.env.FIRESTORE_DATABASE_ID ||
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    GCP_FIREBASE_CONFIG.firestoreDatabaseId ||
    '(default)'
  ).trim();
  const databaseId = !rawDbId || /^ai-studio-/i.test(rawDbId) ? '(default)' : rawDbId;
  if (!projectId || projectId === 'remixed-project-id') {
    return null;
  }

  const safeTenantId = tenantId && !isGenericSharedTenantId(tenantId) ? tenantId : '';
  const candidateDocIds = Array.from(
    new Set([
      `sub_${uid}`,
      safeTenantId ? `sub_${safeTenantId}` : '',
      safeTenantId || '',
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
      const docTenantId = String(parseFirestoreField(fields.tenantId) || safeTenantId || `tenant_${uid}`);
      const docUid = String(parseFirestoreField(fields.uid) || '').trim();
      if (docUid && docUid !== uid) continue;
      const resolvedDocUid = docUid || uid;

      const allowedStatuses = new Set(['ACTIVE', 'TRIALING', 'EXPIRED', 'CANCELLED', 'SUSPENDED']);
      if (allowedStatuses.has(statusRaw)) {
        const record: VerifiedServerSubscription = {
          uid: resolvedDocUid,
          tenantId: isGenericSharedTenantId(docTenantId) ? `tenant_${resolvedDocUid}` : docTenantId,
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
          amountPaidInr: Number(parseFirestoreField(fields.amountPaidInr) ?? parseFirestoreField(fields.price) ?? 0),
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

    // STRICT RBAC: Only the two verified allowlisted administrator emails may ever receive admin status.
    const isPlatformAdmin = isStrictAdminEmail(email, emailVerified);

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
      getSubscriptionByTenantSafe(tenantId, uid);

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
        if (pending.couponCode) {
          this.consumeCouponAtomically({
            code: pending.couponCode,
            uid,
            tenantId,
            email,
            purpose: 'ADDON_PACK',
            packId: pending.packId,
            orderId: params.orderId,
            paymentId: params.paymentId,
            originalSubtotalInr: pending.originalSubtotalInr ?? pending.subtotalInr,
            discountInr: pending.discountInr || 0,
            discountedSubtotalInr: pending.subtotalInr,
            gstInr: pending.gstInr,
            finalTotalInr: pending.totalInr,
          });
        }
        const updated: VerifiedServerSubscription = {
          ...existing,
          bonusEditions: existing.bonusEditions + (pack.limitIncrements.editionLimit || 0),
          bonusVideos: existing.bonusVideos + (pack.limitIncrements.youtubeVideoLimit || 0),
          bonusDeskOps: existing.bonusDeskOps + (pack.limitIncrements.monthlyAIUsageLimit || 0),
          amountPaidInr: existing.amountPaidInr + pending.totalInr,
          paymentId: params.paymentId,
          orderId: params.orderId,
          ...(pending.couponCode ? { couponCode: pending.couponCode, discountInr: pending.discountInr || 0 } : {}),
          updatedAt: nowIso,
        };
        if (updated.uid) subscriptionByUid.set(updated.uid, updated);
        if (updated.tenantId) setSubscriptionByTenantSafe(updated.tenantId, updated);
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

    if (pending?.couponCode && (pending.purpose === 'SUBSCRIPTION_UPGRADE' || pending.purpose === 'WALLET_TOPUP')) {
      this.consumeCouponAtomically({
        code: pending.couponCode,
        uid,
        tenantId,
        email,
        purpose: pending.purpose,
        planId,
        billingInterval,
        orderId: params.orderId,
        paymentId: params.paymentId,
        originalSubtotalInr: pending.originalSubtotalInr ?? pending.subtotalInr,
        discountInr: pending.discountInr || 0,
        discountedSubtotalInr: pending.subtotalInr,
        gstInr: pending.gstInr,
        finalTotalInr: pending.totalInr,
      });
    }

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
        ? pending?.originalSubtotalInr || pending?.subtotalInr || Math.round((params.paidAmountPaise || 0) / 118)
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
      amountPaidInr: (existing?.amountPaidInr || 0) + (pending?.totalInr || Math.round((params.paidAmountPaise || 0) / 100)),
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
      ...(pending?.couponCode ? { couponCode: pending.couponCode, discountInr: pending.discountInr || 0 } : {}),
      updatedAt: nowIso,
    };

    if (record.uid) subscriptionByUid.set(record.uid, record);
    if (record.tenantId) setSubscriptionByTenantSafe(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();
    reactivateDeletedUserStateIfNeeded(record.uid, record.email, record.tenantId, 'RAZORPAY_PAYMENT');
    this.markEmailFreeTrialUsed(record.email);
    return record;
  },

  /**
   * Append an immutable entry to the server-side admin audit log.
   */
  appendAdminAuditLog(entry: Omit<AdminAuditRecord, 'auditId' | 'timestamp'>): AdminAuditRecord {
    const record: AdminAuditRecord = {
      ...entry,
      auditId: `adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
    };
    adminAuditLogsList.unshift(record);
    if (adminAuditLogsList.length > 2000) adminAuditLogsList.length = 2000;
    persistAdminAuditLogs();
    return record;
  },

  getAdminAuditLogs(limit = 200): AdminAuditRecord[] {
    return adminAuditLogsList.slice(0, Math.max(1, Math.min(2000, limit)));
  },

  getAllUserAccountStates(): UserAccountStateRecord[] {
    return Array.from(userStatesByUid.values());
  },

  getUserAccountState(uid: string, email?: string): UserAccountStateRecord | null {
    if (uid && userStatesByUid.has(uid)) {
      return userStatesByUid.get(uid) || null;
    }
    const cleanEmail = email ? email.trim().toLowerCase() : '';
    if (cleanEmail) {
      for (const rec of userStatesByUid.values()) {
        if (rec.email && rec.email.trim().toLowerCase() === cleanEmail) {
          return rec;
        }
      }
    }
    return null;
  },

  isAccountBlocked(uid: string, email?: string): { blocked: boolean; status?: 'suspended'; reason?: string } {
    if (isStrictAdminEmail(email, true)) return { blocked: false };
    const state = this.getUserAccountState(uid, email);
    if (state && state.status === 'suspended') {
      return {
        blocked: true,
        status: 'suspended',
        reason: state.reason || 'Your account has been suspended by a platform administrator.',
      };
    }
    const sub = subscriptionByUid.get(uid);
    if (sub && sub.status === 'SUSPENDED') {
      return {
        blocked: true,
        status: 'suspended',
        reason: sub.reason || 'Your account access has been suspended by a platform administrator.',
      };
    }
    return { blocked: false };
  },

  markEmailFreeTrialUsed(email?: string): void {
    const clean = email ? email.trim().toLowerCase() : '';
    if (!clean) return;
    if (!usedTrialEmails.has(clean)) {
      usedTrialEmails.add(clean);
      persistUsedTrialEmails();
    }
  },

  hasEmailUsedFreeTrial(email?: string): boolean {
    const clean = email ? email.trim().toLowerCase() : '';
    if (!clean) return false;
    return usedTrialEmails.has(clean);
  },

  /**
   * Track user activity / login heartbeat so admins can detect paid-but-inactive & dormant accounts.
   */
  touchUserActivity(uid: string, email?: string, tenantId?: string, activityType = 'ACTIVE'): void {
    if (!uid) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const existingState = userStatesByUid.get(uid);
    const prevActivityMs = existingState?.lastActivityAt ? new Date(existingState.lastActivityAt).getTime() : 0;
    const gapDays =
      prevActivityMs > 0 && Number.isFinite(prevActivityMs)
        ? Math.floor((nowMs - prevActivityMs) / 86400_000)
        : 0;

    const prevRecordedGapMs = existingState?.lastInactivityGapRecordedAt
      ? new Date(existingState.lastInactivityGapRecordedAt).getTime()
      : 0;
    const keepPriorWinbackGap =
      prevRecordedGapMs > 0 && nowMs - prevRecordedGapMs < 7 * 86400_000
        ? existingState?.lastInactivityGapDays
        : undefined;

    const nextInactivityGapDays =
      gapDays >= 3 ? gapDays : keepPriorWinbackGap;
    const nextInactivityGapRecordedAt =
      gapDays >= 3 ? nowIso : keepPriorWinbackGap ? existingState?.lastInactivityGapRecordedAt : undefined;

    const nextState: UserAccountStateRecord = existingState
      ? {
          ...existingState,
          email: email || existingState.email,
          tenantId: tenantId || existingState.tenantId,
          lastActivityAt: nowIso,
          lastActivityType: activityType,
          lastInactivityGapDays: nextInactivityGapDays,
          lastInactivityGapRecordedAt: nextInactivityGapRecordedAt,
          ...(activityType === 'LOGIN' ? { lastLoginAt: nowIso } : {}),
        }
      : {
          uid,
          email: email || undefined,
          tenantId: tenantId || `tenant_${uid}`,
          status: 'active',
          updatedBy: 'system',
          updatedAt: nowIso,
          lastLoginAt: nowIso,
          lastActivityAt: nowIso,
          lastActivityType: activityType,
        };
    userStatesByUid.set(uid, nextState);

    const sub = subscriptionByUid.get(uid) || getSubscriptionByTenantSafe(tenantId, uid);
    if (sub) {
      sub.lastActivityAt = nowIso;
      if (activityType === 'LOGIN') sub.lastLoginAt = nowIso;
      if (email && !sub.email) sub.email = email;
    }

    const lastFlush = lastActivityFlushByUid.get(uid) || 0;
    if (Date.now() - lastFlush > 60_000 || activityType === 'LOGIN') {
      lastActivityFlushByUid.set(uid, Date.now());
      persistUserStates();
      if (sub) persistSubscriptions();
    }
  },

  /**
   * Admin account lifecycle action: Suspend, Activate/Restore, or Delete user access.
   */
  setUserAccountStatus(params: {
    uid: string;
    email?: string;
    tenantId?: string;
    status: 'active' | 'suspended' | 'deleted';
    reason: string;
    actorUid: string;
    actorEmail: string;
    purgeSubscription?: boolean;
  }): { state: UserAccountStateRecord; subscription: VerifiedServerSubscription | null } {
    const cleanEmail = params.email ? params.email.trim().toLowerCase() : undefined;
    if (cleanEmail && PLATFORM_ADMIN_EMAILS.has(cleanEmail) && params.status !== 'active') {
      throw new Error('Protected platform administrator accounts cannot be suspended or deleted.');
    }
    const existingSub =
      subscriptionByUid.get(params.uid) ||
      getSubscriptionByTenantSafe(params.tenantId, params.uid) ||
      null;
    if (existingSub?.email && PLATFORM_ADMIN_EMAILS.has(existingSub.email.toLowerCase()) && params.status !== 'active') {
      throw new Error('Protected platform administrator accounts cannot be suspended or deleted.');
    }

    const nowIso = new Date().toISOString();
    const prevState = userStatesByUid.get(params.uid);
    const resolvedTenantId = params.tenantId || existingSub?.tenantId || prevState?.tenantId || `tenant_${params.uid}`;
    const resolvedEmail = cleanEmail || existingSub?.email || prevState?.email;

    const isPermanentPurge = params.status === 'deleted' && Boolean(params.purgeSubscription);
    const nextState: UserAccountStateRecord = {
      uid: params.uid,
      email: resolvedEmail,
      tenantId: resolvedTenantId,
      status: params.status,
      reason: params.reason,
      updatedBy: params.actorEmail,
      updatedAt: nowIso,
      lastLoginAt: prevState?.lastLoginAt || existingSub?.lastLoginAt,
      lastActivityAt: prevState?.lastActivityAt || existingSub?.lastActivityAt,
      lastActivityType: prevState?.lastActivityType,
      suspendedAt: params.status === 'suspended' ? nowIso : undefined,
      deletedAt: params.status === 'deleted' ? nowIso : undefined,
    };

    let updatedSub: VerifiedServerSubscription | null = existingSub;
    if (isPermanentPurge) {
      this.purgeUserAccountCompletely(params.uid, resolvedTenantId, resolvedEmail);
      updatedSub = null;
    } else {
      userStatesByUid.set(params.uid, nextState);
      persistUserStates();
      if (existingSub) {
        if (params.status === 'suspended') {
          existingSub.status = 'SUSPENDED';
          existingSub.reason = params.reason;
        } else if (params.status === 'deleted') {
          existingSub.status = 'CANCELLED';
          existingSub.reason = params.reason;
        } else if (params.status === 'active') {
          existingSub.status = existingSub.planId === 'BASIC' ? 'TRIALING' : 'ACTIVE';
          existingSub.reason = params.reason || 'Account reactivated by Platform Admin';
        }
        existingSub.grantedBy = params.actorEmail;
        existingSub.updatedAt = nowIso;
        if (existingSub.uid) subscriptionByUid.set(existingSub.uid, existingSub);
        if (existingSub.tenantId) setSubscriptionByTenantSafe(existingSub.tenantId, existingSub);
        persistSubscriptions();
        firestoreSubCache.clear();
        updatedSub = existingSub;
      }
    }

    const actionMap: Record<'active' | 'suspended' | 'deleted', AdminAuditRecord['action']> = {
      suspended: 'SUSPEND_USER',
      active: 'ACTIVATE_USER',
      deleted: 'DELETE_USER',
    };

    this.appendAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: actionMap[params.status],
      targetUid: params.uid,
      targetEmail: isPermanentPurge ? '[permanently_purged]' : resolvedEmail,
      targetTenantId: resolvedTenantId,
      reason: params.reason,
      metadata: {
        purgeSubscription: Boolean(params.purgeSubscription),
        permanentPurge: isPermanentPurge,
        previousStatus: prevState?.status || 'active',
      },
    });

    return { state: nextState, subscription: updatedSub };
  },

  purgeUserAccountCompletely(uid: string, tenantId?: string, email?: string): void {
    const cleanEmail = email ? email.trim().toLowerCase() : '';
    this.deleteUserEntitlementData(uid, tenantId);

    let subChanged = false;
    if (cleanEmail) {
      for (const [k, rec] of Array.from(subscriptionByUid.entries())) {
        if (rec?.email?.trim().toLowerCase() === cleanEmail) {
          subscriptionByUid.delete(k);
          subChanged = true;
        }
      }
      for (const [k, rec] of Array.from(subscriptionByTenant.entries())) {
        if (rec?.email?.trim().toLowerCase() === cleanEmail) {
          subscriptionByTenant.delete(k);
          subChanged = true;
        }
      }
      if (subChanged) {
        persistSubscriptions();
        firestoreSubCache.clear();
      }
    }

    let stateChanged = false;
    if (uid && userStatesByUid.has(uid)) {
      userStatesByUid.delete(uid);
      stateChanged = true;
    }
    if (cleanEmail) {
      for (const [k, state] of Array.from(userStatesByUid.entries())) {
        if (state?.email?.trim().toLowerCase() === cleanEmail) {
          userStatesByUid.delete(k);
          stateChanged = true;
        }
      }
    }
    if (stateChanged) {
      persistUserStates();
    }

    if (uid || cleanEmail) {
      let failuresChanged = false;
      for (let i = failuresList.length - 1; i >= 0; i--) {
        const f = failuresList[i];
        const matchesUid = Boolean(uid && f?.uid === uid);
        const matchesEmail = Boolean(cleanEmail && f?.email?.trim().toLowerCase() === cleanEmail);
        if (matchesUid || matchesEmail) {
          failuresList.splice(i, 1);
          failuresChanged = true;
        }
      }
      if (failuresChanged) {
        persistFailures();
      }
      if (uid) {
        lastActivityFlushByUid.delete(uid);
      }
    }
  },

  upsertMarketingConsent(params: {
    email: string;
    consentGranted: boolean;
    consentSource: MarketingConsentSource;
    consentTextVersion?: string;
  }): MarketingContactRecord {
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Valid email address is required.');
    }
    const contactId = buildMarketingContactId(cleanEmail);
    const existing = marketingContactsById.get(contactId);
    const nowIso = new Date().toISOString();
    const record: MarketingContactRecord = {
      contactId,
      email: cleanEmail,
      consentGranted: Boolean(params.consentGranted),
      consentSource: params.consentSource,
      consentTextVersion: params.consentTextVersion || 'YouPress-Marketing-OptIn-v1.0',
      consentedAt: params.consentGranted ? nowIso : existing?.consentedAt || nowIso,
      ...(params.consentGranted ? {} : { unsubscribedAt: nowIso }),
      updatedAt: nowIso,
    };
    marketingContactsById.set(contactId, record);
    persistMarketingContacts();
    return record;
  },

  getMarketingConsentByEmail(email?: string): MarketingContactRecord | null {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) return null;
    return marketingContactsById.get(buildMarketingContactId(cleanEmail)) || null;
  },

  listMarketingContacts(): MarketingContactRecord[] {
    return Array.from(marketingContactsById.values()).sort((a, b) =>
      String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
    );
  },

  deleteMarketingContact(contactIdOrEmail: string): boolean {
    const raw = String(contactIdOrEmail || '').trim();
    if (!raw) return false;
    const targetId = raw.includes('@') ? buildMarketingContactId(raw) : raw;
    const existed = marketingContactsById.delete(targetId);
    if (existed) {
      persistMarketingContacts();
    }
    return existed;
  },

  /**
   * Platform Admin manual grant, plan upgrade, or revocation (synced with Firestore admin writes).
   */
  setAdminGrant(params: {
    uid: string;
    tenantId: string;
    email?: string;
    planId: PublishingPlanId;
    billingInterval?: BillingInterval;
    status: 'ACTIVE' | 'TRIALING' | 'CANCELLED' | 'SUSPENDED';
    durationDays: number;
    walletBalanceInr?: number;
    resetUsage?: boolean;
    reason?: string;
    grantedBy: string;
    grantedByUid?: string;
  }): VerifiedServerSubscription {
    const now = new Date();
    const nowIso = now.toISOString();
    const periodEnd = new Date(now.getTime() + Math.max(1, params.durationDays) * 86400 * 1000);
    const existing =
      subscriptionByUid.get(params.uid) || getSubscriptionByTenantSafe(params.tenantId, params.uid);

    const interval: BillingInterval =
      params.billingInterval || (params.durationDays >= 360 ? 'ANNUAL' : 'MONTHLY');

    const record: VerifiedServerSubscription = {
      uid: params.uid,
      tenantId: params.tenantId,
      email: params.email || existing?.email,
      planId: params.planId,
      billingInterval: interval,
      status: params.status,
      source: 'ADMIN_GRANT',
      amountPaidInr: existing?.amountPaidInr || 0,
      walletBalanceInr:
        typeof params.walletBalanceInr === 'number'
          ? Math.max(0, params.walletBalanceInr)
          : params.planId === 'PAY_AS_YOU_GO'
          ? Math.max(499, existing?.walletBalanceInr || 0)
          : existing?.walletBalanceInr || 0,
      currentPeriodStart: nowIso,
      currentPeriodEnd: periodEnd.toISOString(),
      editionsUsed: params.resetUsage ? 0 : existing?.editionsUsed || 0,
      videosUsed: params.resetUsage ? 0 : existing?.videosUsed || 0,
      deskOpsUsed: params.resetUsage ? 0 : existing?.deskOpsUsed || 0,
      bonusEditions: existing?.bonusEditions || 0,
      bonusVideos: existing?.bonusVideos || 0,
      bonusDeskOps: existing?.bonusDeskOps || 0,
      manualCreditsInr: existing?.manualCreditsInr || 0,
      hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? (params.planId === 'BASIC'),
      lastActivityAt: existing?.lastActivityAt,
      lastLoginAt: existing?.lastLoginAt,
      reason: params.reason || 'Platform Administrator Activation',
      grantedBy: params.grantedBy,
      updatedAt: nowIso,
    };

    if (record.uid) subscriptionByUid.set(record.uid, record);
    if (record.tenantId) setSubscriptionByTenantSafe(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();

    if (params.status === 'ACTIVE' || params.status === 'TRIALING') {
      const existingState = userStatesByUid.get(params.uid);
      if (existingState && existingState.status !== 'active') {
        userStatesByUid.set(params.uid, {
          ...existingState,
          status: 'active',
          reason: params.reason || 'Reactivated via Plan Override',
          updatedBy: params.grantedBy,
          updatedAt: nowIso,
          suspendedAt: undefined,
          deletedAt: undefined,
        });
        persistUserStates();
      }
    }

    this.appendAdminAuditLog({
      actorUid: params.grantedByUid || params.grantedBy,
      actorEmail: params.grantedBy,
      action: 'UPGRADE_PLAN',
      targetUid: params.uid,
      targetEmail: record.email,
      targetTenantId: params.tenantId,
      reason: params.reason || `Manual plan set to ${params.planId} (${params.status})`,
      metadata: {
        previousPlanId: existing?.planId || 'NONE',
        newPlanId: params.planId,
        status: params.status,
        durationDays: params.durationDays,
        resetUsage: Boolean(params.resetUsage),
      },
    });

    return record;
  },

  /**
   * Manually grant wallet balance (INR) and/or bonus quota credits for dispute resolution,
   * failed-render compensation, or offline settlements — even when no Razorpay payment exists.
   */
  grantManualCredits(params: {
    uid: string;
    tenantId: string;
    email?: string;
    walletDeltaInr?: number;
    bonusEditionsDelta?: number;
    bonusVideosDelta?: number;
    bonusDeskOpsDelta?: number;
    disputeRef?: string;
    reason: string;
    grantedBy: string;
    grantedByUid?: string;
  }): VerifiedServerSubscription {
    const now = new Date();
    const nowIso = now.toISOString();
    const walletDelta = Math.max(0, Math.round(Number(params.walletDeltaInr || 0)));
    const edDelta = Math.max(0, Math.round(Number(params.bonusEditionsDelta || 0)));
    const vidDelta = Math.max(0, Math.round(Number(params.bonusVideosDelta || 0)));
    const deskDelta = Math.max(0, Math.round(Number(params.bonusDeskOpsDelta || 0)));

    if (walletDelta === 0 && edDelta === 0 && vidDelta === 0 && deskDelta === 0) {
      throw new Error('Specify at least one positive credit amount (Wallet INR, Editions, Videos, or Editorial Ops).');
    }

    const existing =
      subscriptionByUid.get(params.uid) || getSubscriptionByTenantSafe(params.tenantId, params.uid);

    const end1Yr = new Date(now);
    end1Yr.setFullYear(now.getFullYear() + 1);
    const end30d = new Date(now.getTime() + 30 * 86400 * 1000);

    const existingEndMs = existing?.currentPeriodEnd ? new Date(existing.currentPeriodEnd).getTime() : 0;
    const isExpiredOrMissing = !existing || existingEndMs <= now.getTime();

    // If user had no active paid plan and admin added INR wallet credits, activate PAY_AS_YOU_GO cleanly
    let nextPlanId: PublishingPlanId = existing?.planId || (walletDelta > 0 ? 'PAY_AS_YOU_GO' : 'BASIC');
    let nextStatus: VerifiedServerSubscription['status'] = existing?.status || (walletDelta > 0 ? 'ACTIVE' : 'TRIALING');
    let nextPeriodEnd = existing?.currentPeriodEnd || (walletDelta > 0 ? end1Yr.toISOString() : end30d.toISOString());

    if (walletDelta > 0 && (nextPlanId === 'BASIC' || nextStatus !== 'ACTIVE' || isExpiredOrMissing)) {
      if (nextPlanId === 'BASIC' || nextPlanId === 'PAY_AS_YOU_GO') {
        nextPlanId = 'PAY_AS_YOU_GO';
      }
      nextStatus = 'ACTIVE';
      nextPeriodEnd = end1Yr.toISOString();
    } else if ((edDelta > 0 || vidDelta > 0 || deskDelta > 0) && (nextStatus === 'EXPIRED' || isExpiredOrMissing)) {
      nextStatus = nextPlanId === 'BASIC' ? 'TRIALING' : 'ACTIVE';
      nextPeriodEnd = end30d.toISOString();
    }

    const record: VerifiedServerSubscription = {
      uid: params.uid,
      tenantId: params.tenantId,
      email: params.email || existing?.email,
      planId: nextPlanId,
      billingInterval: existing?.billingInterval || 'MONTHLY',
      status: nextStatus,
      source: existing?.source || 'ADMIN_GRANT',
      paymentId: existing?.paymentId,
      orderId: existing?.orderId,
      amountPaidInr: existing?.amountPaidInr || 0,
      walletBalanceInr: (existing?.walletBalanceInr || 0) + walletDelta,
      currentPeriodStart: existing?.currentPeriodStart || nowIso,
      currentPeriodEnd: nextPeriodEnd,
      editionsUsed: existing?.editionsUsed || 0,
      videosUsed: existing?.videosUsed || 0,
      deskOpsUsed: existing?.deskOpsUsed || 0,
      bonusEditions: (existing?.bonusEditions || 0) + edDelta,
      bonusVideos: (existing?.bonusVideos || 0) + vidDelta,
      bonusDeskOps: (existing?.bonusDeskOps || 0) + deskDelta,
      manualCreditsInr: (existing?.manualCreditsInr || 0) + walletDelta,
      hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? (nextPlanId === 'BASIC'),
      lastActivityAt: existing?.lastActivityAt,
      lastLoginAt: existing?.lastLoginAt,
      reason: params.reason,
      grantedBy: params.grantedBy,
      updatedAt: nowIso,
    };

    if (record.uid) subscriptionByUid.set(record.uid, record);
    if (record.tenantId) setSubscriptionByTenantSafe(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();

    this.appendAdminAuditLog({
      actorUid: params.grantedByUid || params.grantedBy,
      actorEmail: params.grantedBy,
      action: 'ADD_CREDITS',
      targetUid: params.uid,
      targetEmail: record.email,
      targetTenantId: params.tenantId,
      reason: params.reason,
      disputeRef: params.disputeRef,
      metadata: {
        walletDeltaInr: walletDelta,
        bonusEditionsDelta: edDelta,
        bonusVideosDelta: vidDelta,
        bonusDeskOpsDelta: deskDelta,
        newWalletBalanceInr: record.walletBalanceInr,
        resultingPlanId: record.planId,
      },
    });

    return record;
  },

  recordOperationFailure(
    input: Omit<OperationFailureRecord, 'failureId' | 'resolved' | 'createdAt' | 'severity'> & {
      severity?: 'critical' | 'warning';
    }
  ): OperationFailureRecord {
    const rec: OperationFailureRecord = {
      failureId: `fail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      uid: input.uid || 'unknown',
      tenantId: input.tenantId || (input.uid ? `tenant_${input.uid}` : 'unknown'),
      email: input.email,
      category: input.category,
      operation: String(input.operation || 'UNKNOWN').slice(0, 120),
      entityId: input.entityId ? String(input.entityId).slice(0, 160) : undefined,
      title: input.title ? String(input.title).slice(0, 220) : undefined,
      errorMessage: String(input.errorMessage || 'Operation failed').slice(0, 600),
      errorCode: input.errorCode ? String(input.errorCode).slice(0, 80) : undefined,
      severity: input.severity || 'critical',
      resolved: false,
      createdAt: new Date().toISOString(),
    };
    failuresList.unshift(rec);
    if (failuresList.length > 1000) failuresList.length = 1000;
    persistFailures();
    return rec;
  },

  getAllFailures(limit = 300): OperationFailureRecord[] {
    return failuresList.slice(0, Math.max(1, Math.min(1000, limit)));
  },

  resolveOperationFailure(
    failureId: string,
    actorUid: string,
    actorEmail: string,
    note?: string
  ): OperationFailureRecord | null {
    const target = failuresList.find((f) => f.failureId === failureId);
    if (!target) return null;
    target.resolved = true;
    target.resolvedBy = actorEmail;
    target.resolvedAt = new Date().toISOString();
    target.resolutionNote = note || 'Resolved by Platform Admin';
    persistFailures();

    this.appendAdminAuditLog({
      actorUid,
      actorEmail,
      action: 'RESOLVE_FAILURE',
      targetUid: target.uid,
      targetEmail: target.email,
      targetTenantId: target.tenantId,
      reason: target.resolutionNote,
      metadata: {
        failureId: target.failureId,
        category: target.category,
        operation: target.operation,
      },
    });
    return target;
  },

  // --- Promo & Discount Coupon Engine ---

  getAllCoupons(): PromoCouponRecord[] {
    return Array.from(promoCouponsById.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  },

  getCouponRedemptions(limit = 300): CouponRedemptionRecord[] {
    return couponRedemptionsList.slice(0, Math.max(1, Math.min(2000, limit)));
  },

  createPromoCoupon(params: {
    code: string;
    type: CouponType;
    discountMode: CouponDiscountMode;
    discountValue: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
    applicableScope?: CouponScope;
    targetAudience?: CouponTargetAudience;
    targetEmail?: string;
    inactivityDaysThreshold?: number;
    validityMonths?: number;
    expiresAt?: string;
    maxGlobalRedemptions?: number | null;
    description?: string;
    createdByUid: string;
    createdByEmail: string;
  }): PromoCouponRecord {
    const code = String(params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
      throw new Error(
        'Coupon code must be 3 to 32 characters using uppercase letters, digits, hyphens, or underscores.'
      );
    }
    if (promoCouponsByCode.has(code)) {
      throw new Error(`Coupon code "${code}" already exists. Choose a unique code.`);
    }

    const type: CouponType =
      params.type === 'SPECIAL_SINGLE_USE' ? 'SPECIAL_SINGLE_USE' : 'CAMPAIGN_MULTI_USER';
    const discountMode: CouponDiscountMode =
      params.discountMode === 'FIXED_INR' ? 'FIXED_INR' : 'PERCENT';
    const discountValue = Number(params.discountValue);

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      throw new Error('Discount value must be greater than zero.');
    }
    if (discountMode === 'PERCENT' && (discountValue < 1 || discountValue > 100)) {
      throw new Error('Percentage discount must be between 1% and 100%.');
    }
    if (discountMode === 'FIXED_INR' && discountValue > 250000) {
      throw new Error('Fixed INR discount cannot exceed ₹2,50,000.');
    }

    const targetAudience: CouponTargetAudience =
      params.targetAudience === 'INACTIVE_USERS' ||
      params.targetAudience === 'FIRST_PAID_ONLY' ||
      params.targetAudience === 'SPECIFIC_EMAIL'
        ? params.targetAudience
        : 'ALL_USERS';

    const targetEmail = params.targetEmail ? params.targetEmail.trim().toLowerCase() : undefined;
    if (targetAudience === 'SPECIFIC_EMAIL' && (!targetEmail || !targetEmail.includes('@'))) {
      throw new Error('A valid target user email is required for single-user locked coupons.');
    }

    const applicableScope: CouponScope =
      params.applicableScope === 'SUBSCRIPTION_UPGRADE' ||
      params.applicableScope === 'ADDON_PACK' ||
      params.applicableScope === 'WALLET_TOPUP'
        ? params.applicableScope
        : 'ALL';

    const now = new Date();
    const validityMonths = Math.min(24, Math.max(1, Math.round(Number(params.validityMonths) || 3)));
    let expiresAtIso: string;
    if (params.expiresAt && !Number.isNaN(new Date(params.expiresAt).getTime())) {
      const exp = new Date(params.expiresAt);
      if (exp.getTime() <= now.getTime()) {
        throw new Error('Coupon expiry date must be in the future.');
      }
      expiresAtIso = exp.toISOString();
    } else {
      const exp = new Date(now);
      exp.setMonth(exp.getMonth() + validityMonths);
      expiresAtIso = exp.toISOString();
    }

    // Strict business invariant:
    // SPECIAL_SINGLE_USE: Strictly 1 global redemption across entire platform forever.
    // CAMPAIGN_MULTI_USER: Open to multiple users across multi-month validity, strictly 1 redemption per user.
    const maxGlobalRedemptions =
      type === 'SPECIAL_SINGLE_USE'
        ? 1
        : params.maxGlobalRedemptions && Number(params.maxGlobalRedemptions) >= 2
        ? Math.round(Number(params.maxGlobalRedemptions))
        : null;

    const nowIso = now.toISOString();
    const record: PromoCouponRecord = {
      couponId: `cpn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      code,
      type,
      discountMode,
      discountValue: Math.round(discountValue),
      ...(params.maxDiscountInr && Number(params.maxDiscountInr) > 0
        ? { maxDiscountInr: Math.round(Number(params.maxDiscountInr)) }
        : {}),
      ...(params.minOrderInr && Number(params.minOrderInr) > 0
        ? { minOrderInr: Math.round(Number(params.minOrderInr)) }
        : {}),
      applicableScope,
      targetAudience,
      ...(targetEmail ? { targetEmail } : {}),
      ...(targetAudience === 'INACTIVE_USERS'
        ? { inactivityDaysThreshold: Math.min(90, Math.max(3, Math.round(Number(params.inactivityDaysThreshold) || 14))) }
        : {}),
      validityMonths,
      validFrom: nowIso,
      expiresAt: expiresAtIso,
      maxGlobalRedemptions,
      maxRedemptionsPerUser: 1,
      redemptionCount: 0,
      redeemedByUids: [],
      redeemedByEmails: [],
      totalDiscountGivenInr: 0,
      status: 'ACTIVE',
      description: params.description ? String(params.description).trim().slice(0, 200) : undefined,
      createdByUid: params.createdByUid,
      createdByEmail: params.createdByEmail,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    promoCouponsByCode.set(record.code, record);
    promoCouponsById.set(record.couponId, record);
    persistPromoCoupons();

    this.appendAdminAuditLog({
      actorUid: params.createdByUid,
      actorEmail: params.createdByEmail,
      action: 'CREATE_COUPON',
      targetUid: record.couponId,
      targetEmail: record.targetEmail || record.targetAudience,
      reason: `Created ${record.type} coupon ${record.code} (${
        record.discountMode === 'PERCENT' ? `${record.discountValue}% OFF` : `₹${record.discountValue} OFF`
      }, valid ${record.validityMonths}mo)`,
      metadata: {
        code: record.code,
        type: record.type,
        discountMode: record.discountMode,
        discountValue: record.discountValue,
        targetAudience: record.targetAudience,
        applicableScope: record.applicableScope,
        expiresAt: record.expiresAt,
      },
    });

    return record;
  },

  togglePromoCouponStatus(params: {
    couponId: string;
    enabled: boolean;
    actorUid: string;
    actorEmail: string;
  }): PromoCouponRecord {
    const coupon = promoCouponsById.get(params.couponId);
    if (!coupon) {
      throw new Error('Coupon not found.');
    }
    if (coupon.status === 'EXHAUSTED' || (coupon.maxGlobalRedemptions !== null && coupon.redemptionCount >= coupon.maxGlobalRedemptions)) {
      throw new Error('Single-use or exhausted coupons cannot be reactivated after redemption.');
    }
    coupon.status = params.enabled ? 'ACTIVE' : 'DISABLED';
    coupon.updatedAt = new Date().toISOString();
    persistPromoCoupons();

    this.appendAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'TOGGLE_COUPON',
      targetUid: coupon.couponId,
      targetEmail: coupon.code,
      reason: `Set coupon ${coupon.code} to ${coupon.status}`,
      metadata: { status: coupon.status },
    });
    return coupon;
  },

  deletePromoCoupon(params: {
    couponId: string;
    actorUid: string;
    actorEmail: string;
  }): { deletedCode: string } {
    const coupon = promoCouponsById.get(params.couponId);
    if (!coupon) {
      throw new Error('Coupon not found.');
    }
    if (coupon.redemptionCount > 0) {
      throw new Error('Redeemed coupons cannot be deleted for financial audit integrity.');
    }
    promoCouponsById.delete(coupon.couponId);
    promoCouponsByCode.delete(coupon.code);
    persistPromoCoupons();

    this.appendAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'DELETE_COUPON',
      targetUid: coupon.couponId,
      targetEmail: coupon.code,
      reason: `Deleted unused coupon ${coupon.code}`,
    });
    return { deletedCode: coupon.code };
  },

  isUserEligibleForInactiveCoupon(
    caller: VerifiedCaller,
    tenantId: string,
    thresholdDays = 14
  ): boolean {
    const sub = subscriptionByUid.get(caller.uid) || getSubscriptionByTenantSafe(tenantId, caller.uid);
    const state = this.getUserAccountState(caller.uid, caller.email);

    if (
      state?.lastInactivityGapDays !== undefined &&
      state.lastInactivityGapDays >= thresholdDays
    ) {
      return true;
    }

    const lastIso = state?.lastActivityAt || sub?.lastActivityAt || state?.lastLoginAt;
    if (lastIso) {
      const gapDays = Math.floor((Date.now() - new Date(lastIso).getTime()) / 86400_000);
      if (gapDays >= thresholdDays) return true;
    }

    // Expired trial, cancelled, or unpaid account with prior usage qualifies for win-back discount
    if (sub) {
      const periodEnded = new Date(sub.currentPeriodEnd).getTime() <= Date.now();
      if (sub.status === 'EXPIRED' || sub.status === 'CANCELLED') return true;
      if (sub.planId === 'BASIC' && (periodEnded || (sub.editionsUsed + sub.videosUsed > 0 && sub.amountPaidInr === 0))) {
        return true;
      }
      if (sub.amountPaidInr > 0 && (sub.videosUsed + sub.editionsUsed === 0)) {
        return true;
      }
    }

    return false;
  },

  validateCouponForCheckout(params: {
    code: string;
    caller: VerifiedCaller;
    tenantId?: string;
    purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
    planId?: string;
    billingInterval?: string;
    packId?: string;
    requestedAmountInr?: number;
  }): CouponPricingQuote {
    const normalizedCode = String(params.code || '').trim().toUpperCase();
    if (!normalizedCode) {
      throw new Error('Please enter a coupon code.');
    }

    const coupon = promoCouponsByCode.get(normalizedCode);
    if (!coupon) {
      throw new Error('Invalid coupon code. Please verify the code and try again.');
    }

    // 1. Check permanent burn / exhaustion FIRST ("ఆ కోడ్ ఎవరయినా ఒకరు వాడితే మళ్ళీ ఎవరికీ ఎప్పటికి పనిచేయకూడదు")
    if (
      coupon.status === 'EXHAUSTED' ||
      (coupon.maxGlobalRedemptions !== null && coupon.redemptionCount >= coupon.maxGlobalRedemptions)
    ) {
      throw new Error(
        coupon.type === 'SPECIAL_SINGLE_USE'
          ? 'This special single-use coupon code has already been redeemed and is permanently inactive.'
          : 'This promotional campaign code has reached its maximum redemption limit.'
      );
    }

    if (coupon.status === 'DISABLED') {
      throw new Error('This coupon code is currently disabled.');
    }

    // 2. Check validity period
    const nowMs = Date.now();
    if (nowMs < new Date(coupon.validFrom).getTime()) {
      throw new Error('This coupon code is not active yet.');
    }
    if (nowMs > new Date(coupon.expiresAt).getTime()) {
      throw new Error('This coupon code has expired.');
    }

    // 3. Strict 1-time per-user enforcement ("కూపన్ కోడ్ లు వన్ టైం మాత్రమే పనిచేయాలి")
    const callerEmail = String(params.caller.email || '').trim().toLowerCase();
    if (
      coupon.redeemedByUids.includes(params.caller.uid) ||
      (callerEmail && coupon.redeemedByEmails.includes(callerEmail))
    ) {
      throw new Error('You have already redeemed this coupon code. Each coupon works only once per account.');
    }

    // 4. Active checkout reservation check for SPECIAL_SINGLE_USE (prevents concurrent checkout race)
    if (coupon.type === 'SPECIAL_SINGLE_USE' && coupon.activeReservation) {
      const resExpMs = new Date(coupon.activeReservation.expiresAt).getTime();
      if (resExpMs > nowMs && coupon.activeReservation.uid !== params.caller.uid) {
        throw new Error(
          'This exclusive single-use coupon is currently reserved in another active checkout.'
        );
      }
    }

    // 5. Scope check
    if (coupon.applicableScope !== 'ALL' && coupon.applicableScope !== params.purpose) {
      const scopeLabel =
        coupon.applicableScope === 'SUBSCRIPTION_UPGRADE'
          ? 'subscription plans'
          : coupon.applicableScope === 'ADDON_PACK'
          ? 'add-on packs'
          : 'wallet top-ups';
      throw new Error(`Coupon "${coupon.code}" is only valid for ${scopeLabel}.`);
    }

    // 6. Audience eligibility check
    const tenantId = params.tenantId || `tenant_${params.caller.uid}`;
    if (coupon.targetAudience === 'SPECIFIC_EMAIL') {
      if (!callerEmail || callerEmail !== String(coupon.targetEmail || '').toLowerCase()) {
        throw new Error('This special coupon code is assigned to a different publisher account.');
      }
    } else if (coupon.targetAudience === 'INACTIVE_USERS') {
      const eligible = this.isUserEligibleForInactiveCoupon(
        params.caller,
        tenantId,
        coupon.inactivityDaysThreshold || 14
      );
      if (!eligible) {
        throw new Error(
          'This win-back coupon is reserved for inactive publisher accounts or lapsed trials.'
        );
      }
    } else if (coupon.targetAudience === 'FIRST_PAID_ONLY') {
      const sub = subscriptionByUid.get(params.caller.uid) || getSubscriptionByTenantSafe(tenantId, params.caller.uid);
      if (sub && sub.amountPaidInr > 0) {
        throw new Error('This introductory coupon is valid only for your first paid upgrade.');
      }
    }

    // 7. Compute base price authoritatively from catalog
    const base = calculateAuthoritativeCheckoutAmount({
      purpose: params.purpose,
      planId: params.planId,
      billingInterval: params.billingInterval,
      packId: params.packId,
      requestedAmountInr: params.requestedAmountInr,
    });

    const originalSubtotalInr = base.subtotalInr;
    if (coupon.minOrderInr && originalSubtotalInr < coupon.minOrderInr) {
      throw new Error(
        `Minimum order subtotal of ₹${coupon.minOrderInr.toLocaleString('en-IN')} is required to use "${coupon.code}".`
      );
    }

    let rawDiscount =
      coupon.discountMode === 'PERCENT'
        ? Math.round((originalSubtotalInr * coupon.discountValue) / 100)
        : Math.round(coupon.discountValue);

    if (coupon.discountMode === 'PERCENT' && coupon.maxDiscountInr && coupon.maxDiscountInr > 0) {
      rawDiscount = Math.min(rawDiscount, coupon.maxDiscountInr);
    }

    const discountInr = Math.min(originalSubtotalInr, Math.max(0, rawDiscount));
    const discountedSubtotalInr = Math.max(0, originalSubtotalInr - discountInr);
    const totalInr = discountedSubtotalInr === 0 ? 0 : Math.round(discountedSubtotalInr * (1 + GST_RATE));
    const gstInr = totalInr - discountedSubtotalInr;

    return {
      coupon: {
        couponId: coupon.couponId,
        code: coupon.code,
        type: coupon.type,
        discountMode: coupon.discountMode,
        discountValue: coupon.discountValue,
        description: coupon.description,
        expiresAt: coupon.expiresAt,
      },
      originalSubtotalInr,
      discountInr,
      discountedSubtotalInr,
      gstInr,
      totalInr,
      amountPaise: totalInr * 100,
      isFreeFullDiscount: totalInr === 0,
      resolvedPlanId: base.resolvedPlanId,
      resolvedInterval: base.resolvedInterval,
      resolvedPackId: base.resolvedPackId,
      description: `${base.description} [Coupon ${coupon.code}: -₹${discountInr}]`,
    };
  },

  reserveSpecialCouponForOrder(code: string, uid: string, email: string, orderId: string): void {
    const coupon = promoCouponsByCode.get(String(code || '').trim().toUpperCase());
    if (!coupon || coupon.type !== 'SPECIAL_SINGLE_USE') return;

    const now = new Date();
    if (coupon.status === 'EXHAUSTED' || coupon.redemptionCount >= 1) {
      throw new Error('This special single-use coupon has already been redeemed.');
    }
    if (coupon.activeReservation) {
      const expMs = new Date(coupon.activeReservation.expiresAt).getTime();
      if (expMs > now.getTime() && coupon.activeReservation.uid !== uid) {
        throw new Error('This exclusive single-use coupon is currently reserved in another active checkout.');
      }
    }

    coupon.activeReservation = {
      uid,
      email,
      orderId,
      reservedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    };
    coupon.updatedAt = now.toISOString();
    persistPromoCoupons();
  },

  consumeCouponAtomically(params: {
    code: string;
    uid: string;
    tenantId: string;
    email?: string;
    purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
    planId?: PublishingPlanId;
    billingInterval?: BillingInterval;
    packId?: AddOnPackId;
    orderId: string;
    paymentId?: string;
    originalSubtotalInr: number;
    discountInr: number;
    discountedSubtotalInr: number;
    gstInr: number;
    finalTotalInr: number;
  }): CouponRedemptionRecord | null {
    const normalizedCode = String(params.code || '').trim().toUpperCase();
    const coupon = promoCouponsByCode.get(normalizedCode);
    if (!coupon) return null;

    const cleanEmail = params.email ? params.email.trim().toLowerCase() : '';
    const alreadyRedeemedThisOrder = couponRedemptionsList.some(
      (r) => r.couponId === coupon.couponId && r.orderId === params.orderId
    );
    if (alreadyRedeemedThisOrder) {
      return couponRedemptionsList.find((r) => r.orderId === params.orderId) || null;
    }

    if (
      coupon.status === 'EXHAUSTED' ||
      (coupon.maxGlobalRedemptions !== null && coupon.redemptionCount >= coupon.maxGlobalRedemptions)
    ) {
      throw new Error('This special single-use coupon has already been redeemed and cannot be used again.');
    }

    if (
      coupon.redeemedByUids.includes(params.uid) ||
      (cleanEmail && coupon.redeemedByEmails.includes(cleanEmail))
    ) {
      throw new Error('This coupon has already been redeemed by your account.');
    }

    const nowIso = new Date().toISOString();
    coupon.redemptionCount += 1;
    coupon.redeemedByUids.push(params.uid);
    if (cleanEmail && !coupon.redeemedByEmails.includes(cleanEmail)) {
      coupon.redeemedByEmails.push(cleanEmail);
    }
    coupon.totalDiscountGivenInr += Math.max(0, Math.round(params.discountInr || 0));
    coupon.activeReservation = undefined;
    coupon.updatedAt = nowIso;

    if (
      coupon.type === 'SPECIAL_SINGLE_USE' ||
      (coupon.maxGlobalRedemptions !== null && coupon.redemptionCount >= coupon.maxGlobalRedemptions)
    ) {
      coupon.status = 'EXHAUSTED';
      coupon.exhaustedAt = nowIso;
      coupon.exhaustedByUid = params.uid;
      coupon.exhaustedByEmail = cleanEmail || params.uid;
    }

    const redemption: CouponRedemptionRecord = {
      redemptionId: `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      couponId: coupon.couponId,
      code: coupon.code,
      couponType: coupon.type,
      uid: params.uid,
      tenantId: params.tenantId,
      email: cleanEmail || undefined,
      purpose: params.purpose,
      planId: params.planId,
      billingInterval: params.billingInterval,
      packId: params.packId,
      orderId: params.orderId,
      paymentId: params.paymentId,
      originalSubtotalInr: params.originalSubtotalInr,
      discountInr: params.discountInr,
      discountedSubtotalInr: params.discountedSubtotalInr,
      gstInr: params.gstInr,
      finalTotalInr: params.finalTotalInr,
      redeemedAt: nowIso,
    };

    couponRedemptionsList.unshift(redemption);
    if (couponRedemptionsList.length > 5000) couponRedemptionsList.length = 5000;
    persistPromoCoupons();
    persistCouponRedemptions();
    return redemption;
  },

  redeemFullDiscountOrder(params: {
    code: string;
    caller: VerifiedCaller;
    tenantId: string;
    purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
    planId?: string;
    billingInterval?: string;
    packId?: string;
    requestedAmountInr?: number;
  }): { quote: CouponPricingQuote; subscription: VerifiedServerSubscription; redemption: CouponRedemptionRecord | null } {
    const quote = this.validateCouponForCheckout({
      code: params.code,
      caller: params.caller,
      tenantId: params.tenantId,
      purpose: params.purpose,
      planId: params.planId,
      billingInterval: params.billingInterval,
      packId: params.packId,
      requestedAmountInr: params.requestedAmountInr,
    });

    if (!quote.isFreeFullDiscount || quote.totalInr > 0) {
      throw new Error('This coupon provides a partial discount. Complete remaining payment via Razorpay checkout.');
    }

    const freeOrderId = `cpn_free_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date();
    const nowIso = now.toISOString();

    const redemption = this.consumeCouponAtomically({
      code: quote.coupon.code,
      uid: params.caller.uid,
      tenantId: params.tenantId,
      email: params.caller.email,
      purpose: params.purpose,
      planId: quote.resolvedPlanId,
      billingInterval: quote.resolvedInterval,
      packId: quote.resolvedPackId,
      orderId: freeOrderId,
      originalSubtotalInr: quote.originalSubtotalInr,
      discountInr: quote.discountInr,
      discountedSubtotalInr: 0,
      gstInr: 0,
      finalTotalInr: 0,
    });

    const existing =
      subscriptionByUid.get(params.caller.uid) || getSubscriptionByTenantSafe(params.tenantId, params.caller.uid);

    if (params.purpose === 'ADDON_PACK' && quote.resolvedPackId) {
      const pack = PlanCatalogService.getAddOnPack(quote.resolvedPackId);
      if (!pack) throw new Error('Invalid add-on pack.');
      const basePlanId: PublishingPlanId = existing?.planId || 'STANDARD';
      const basePeriodEnd =
        existing?.currentPeriodEnd && new Date(existing.currentPeriodEnd).getTime() > now.getTime()
          ? existing.currentPeriodEnd
          : new Date(now.getTime() + 30 * 86400 * 1000).toISOString();

      const updated: VerifiedServerSubscription = {
        uid: params.caller.uid,
        tenantId: params.tenantId,
        email: params.caller.email || existing?.email,
        planId: basePlanId,
        billingInterval: existing?.billingInterval || 'MONTHLY',
        status: existing?.status === 'TRIALING' || existing?.status === 'ACTIVE' ? existing.status : 'ACTIVE',
        source: existing?.source || 'ADMIN_GRANT',
        orderId: freeOrderId,
        amountPaidInr: existing?.amountPaidInr || 0,
        walletBalanceInr: existing?.walletBalanceInr || 0,
        currentPeriodStart: existing?.currentPeriodStart || nowIso,
        currentPeriodEnd: basePeriodEnd,
        editionsUsed: existing?.editionsUsed || 0,
        videosUsed: existing?.videosUsed || 0,
        deskOpsUsed: existing?.deskOpsUsed || 0,
        bonusEditions: (existing?.bonusEditions || 0) + (pack.limitIncrements.editionLimit || 0),
        bonusVideos: (existing?.bonusVideos || 0) + (pack.limitIncrements.youtubeVideoLimit || 0),
        bonusDeskOps: (existing?.bonusDeskOps || 0) + (pack.limitIncrements.monthlyAIUsageLimit || 0),
        couponCode: quote.coupon.code,
        discountInr: quote.discountInr,
        reason: `100% Coupon Redemption (${quote.coupon.code}) for ${pack.name}`,
        updatedAt: nowIso,
      };
      subscriptionByUid.set(updated.uid, updated);
      setSubscriptionByTenantSafe(updated.tenantId, updated);
      persistSubscriptions();
      firestoreSubCache.clear();
      return { quote, subscription: updated, redemption };
    }

    const resolvedPlanId: PublishingPlanId =
      quote.resolvedPlanId || (params.purpose === 'WALLET_TOPUP' ? 'PAY_AS_YOU_GO' : 'STANDARD');
    const resolvedInterval: BillingInterval = quote.resolvedInterval || 'MONTHLY';
    const periodEnd = new Date(now);
    if (resolvedPlanId === 'PAY_AS_YOU_GO' || resolvedInterval === 'ANNUAL') {
      periodEnd.setFullYear(now.getFullYear() + 1);
    } else {
      periodEnd.setMonth(now.getMonth() + 1);
    }

    const addedWalletCredit =
      resolvedPlanId === 'PAY_AS_YOU_GO' || params.purpose === 'WALLET_TOPUP'
        ? quote.originalSubtotalInr
        : 0;

    const record: VerifiedServerSubscription = {
      uid: params.caller.uid,
      tenantId: params.tenantId,
      email: params.caller.email || existing?.email,
      planId: resolvedPlanId,
      billingInterval: resolvedInterval,
      status: 'ACTIVE',
      source: 'ADMIN_GRANT',
      orderId: freeOrderId,
      amountPaidInr: existing?.amountPaidInr || 0,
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
      couponCode: quote.coupon.code,
      discountInr: quote.discountInr,
      reason: `100% Coupon Redemption (${quote.coupon.code})`,
      updatedAt: nowIso,
    };

    subscriptionByUid.set(record.uid, record);
    setSubscriptionByTenantSafe(record.tenantId, record);
    persistSubscriptions();
    firestoreSubCache.clear();
    reactivateDeletedUserStateIfNeeded(record.uid, record.email, record.tenantId, 'COUPON_REDEMPTION');
    this.markEmailFreeTrialUsed(record.email);
    return { quote, subscription: record, redemption };
  },

  /**
   * Purge server-side subscription, pending order, and cache entries for a deleted account.
   */
  deleteUserEntitlementData(uid: string, tenantId?: string): void {
    const resolvedTenantId = tenantId || (uid ? `tenant_${uid}` : '');
    let subsChanged = false;

    if (uid && subscriptionByUid.has(uid)) {
      subscriptionByUid.delete(uid);
      subsChanged = true;
    }
    if (resolvedTenantId && subscriptionByTenant.has(resolvedTenantId)) {
      subscriptionByTenant.delete(resolvedTenantId);
      subsChanged = true;
    }
    for (const [k, rec] of Array.from(subscriptionByUid.entries())) {
      if (rec.uid === uid || (resolvedTenantId && rec.tenantId === resolvedTenantId)) {
        subscriptionByUid.delete(k);
        subsChanged = true;
      }
    }
    for (const [k, rec] of Array.from(subscriptionByTenant.entries())) {
      if (rec.uid === uid || (resolvedTenantId && rec.tenantId === resolvedTenantId)) {
        subscriptionByTenant.delete(k);
        subsChanged = true;
      }
    }
    if (subsChanged) {
      persistSubscriptions();
    }

    let ordersChanged = false;
    for (const [orderId, order] of Array.from(pendingOrdersMap.entries())) {
      if (order.uid === uid || (resolvedTenantId && order.tenantId === resolvedTenantId)) {
        pendingOrdersMap.delete(orderId);
        ordersChanged = true;
      }
    }
    if (ordersChanged) {
      persistPendingOrders();
    }

    for (const cacheKey of Array.from(firestoreSubCache.keys())) {
      if (cacheKey.startsWith(`${uid}::`)) {
        firestoreSubCache.delete(cacheKey);
      }
    }
  },

  /**
   * Resolve authoritative commercial access for a verified caller.
   */
  async resolveEntitlement(
    caller: VerifiedCaller,
    requestedTenantId?: string
  ): Promise<ResolvedEntitlement> {
    const rawReqTenant = typeof requestedTenantId === 'string' ? requestedTenantId.trim().slice(0, 128) : '';
    const tenantId =
      rawReqTenant && !isGenericSharedTenantId(rawReqTenant)
        ? rawReqTenant
        : `tenant_${caller.uid}`;

    this.touchUserActivity(caller.uid, caller.email, tenantId, 'ENTITLEMENT_CHECK');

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

    // Check admin suspension / deletion block immediately
    const blockCheck = this.isAccountBlocked(caller.uid, caller.email);
    if (blockCheck.blocked) {
      const subExisting = subscriptionByUid.get(caller.uid) || getSubscriptionByTenantSafe(tenantId, caller.uid);
      return {
        hasPaidAccess: false,
        isPlatformAdmin: false,
        status: 'SUSPENDED',
        planId: subExisting?.planId || 'BASIC',
        planName: subExisting?.planId || 'Suspended Account',
        billingInterval: subExisting?.billingInterval || 'MONTHLY',
        source: subExisting?.source || 'ADMIN_GRANT',
        tenantId: subExisting?.tenantId || tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: subExisting?.currentPeriodStart,
        currentPeriodEnd: subExisting?.currentPeriodEnd,
        walletBalanceInr: subExisting?.walletBalanceInr || 0,
        usage: {
          editionsUsed: subExisting?.editionsUsed || 0,
          editionsLimit: 0,
          videosUsed: subExisting?.videosUsed || 0,
          videosLimit: 0,
          deskOpsUsed: subExisting?.deskOpsUsed || 0,
          deskOpsLimit: 0,
        },
        reason: blockCheck.reason,
      };
    }

    // 1. Check server-side verified payment / trial store
    let sub: VerifiedServerSubscription | null =
      subscriptionByUid.get(caller.uid) || getSubscriptionByTenantSafe(tenantId, caller.uid) || null;

    // If an account was previously deleted and the user signs back in, show normal trial-used state (no fresh trial, no harsh lockout)
    const userState = this.getUserAccountState(caller.uid, caller.email);
    if (userState?.status === 'deleted') {
      return {
        hasPaidAccess: false,
        isPlatformAdmin: false,
        status: 'EXPIRED',
        planId: 'BASIC',
        planName: 'Free Trial',
        billingInterval: 'MONTHLY',
        source: 'FREE_TRIAL',
        tenantId: sub?.tenantId || tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: sub?.currentPeriodStart,
        currentPeriodEnd: sub?.currentPeriodEnd,
        walletBalanceInr: 0,
        usage: {
          editionsUsed: sub?.editionsUsed || 0,
          editionsLimit: 2,
          videosUsed: sub?.videosUsed || 0,
          videosLimit: 2,
          deskOpsUsed: sub?.deskOpsUsed || 0,
          deskOpsLimit: 20,
        },
        reason: TRIAL_ALREADY_USED_REASON,
      };
    }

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
          if (sub.tenantId) setSubscriptionByTenantSafe(sub.tenantId, sub);
          persistSubscriptions();
        }
      }
    }

    // 3. Auto-activate one-time 14-day Free Trial (2 Print Editions + 2 YouTube Videos) upon first registration/session
    if (!sub) {
      const now = new Date();
      const nowIso = now.toISOString();
      if (this.hasEmailUsedFreeTrial(caller.email)) {
        const expiredTrialRecord: VerifiedServerSubscription = {
          uid: caller.uid,
          tenantId,
          email: caller.email,
          planId: 'BASIC',
          billingInterval: 'MONTHLY',
          status: 'EXPIRED',
          source: 'FREE_TRIAL',
          amountPaidInr: 0,
          walletBalanceInr: 0,
          currentPeriodStart: nowIso,
          currentPeriodEnd: nowIso,
          editionsUsed: 0,
          videosUsed: 0,
          deskOpsUsed: 0,
          bonusEditions: 0,
          bonusVideos: 0,
          bonusDeskOps: 0,
          hasUsedFreeTrial: true,
          reason: TRIAL_ALREADY_USED_REASON,
          updatedAt: nowIso,
        };
        subscriptionByUid.set(caller.uid, expiredTrialRecord);
        setSubscriptionByTenantSafe(tenantId, expiredTrialRecord);
        persistSubscriptions();
        sub = expiredTrialRecord;
      } else {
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
          currentPeriodStart: nowIso,
          currentPeriodEnd: trialEnd.toISOString(),
          editionsUsed: 0,
          videosUsed: 0,
          deskOpsUsed: 0,
          bonusEditions: 0,
          bonusVideos: 0,
          bonusDeskOps: 0,
          hasUsedFreeTrial: true,
          reason: 'Auto-activated 14-day Free Trial (2 Print Editions & 2 Broadcast Videos)',
          updatedAt: nowIso,
        };
        subscriptionByUid.set(caller.uid, trialRecord);
        setSubscriptionByTenantSafe(tenantId, trialRecord);
        persistSubscriptions();
        this.markEmailFreeTrialUsed(caller.email);
        sub = trialRecord;
      }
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
            sub.reason === TRIAL_ALREADY_USED_REASON
              ? TRIAL_ALREADY_USED_REASON
              : effectiveStatus === 'EXPIRED'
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
    const rec = subscriptionByUid.get(uid) || getSubscriptionByTenantSafe(tenantId, uid);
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
    if (rec.tenantId) setSubscriptionByTenantSafe(rec.tenantId, rec);
    persistSubscriptions();
  },

  /**
   * Express middleware: requires valid verified Firebase ID token and rejects suspended/deleted non-admin accounts
   * (except /api/billing/entitlement-status so UI can show account status details).
   */
  requireAuthenticatedUser(options?: { allowSuspendedReadOnly?: boolean }) {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const caller = await verifyCallerIdentity(req);
      if (!caller) {
        return res.status(401).json({
          error: 'Authentication required. Please sign in to continue.',
          code: 'AUTH_REQUIRED',
        });
      }
      if (!caller.isPlatformAdmin && !options?.allowSuspendedReadOnly) {
        const block = serverEntitlementGate.isAccountBlocked(caller.uid, caller.email);
        if (block.blocked) {
          return res.status(403).json({
            error: block.reason || 'Your account has been suspended by an administrator.',
            code: 'ACCOUNT_SUSPENDED',
          });
        }
      }
      req.verifiedCaller = caller;
      return next();
    };
  },

  /**
   * Express middleware: strictly requires one of the two verified Platform Administrator emails.
   */
  requirePlatformAdmin() {
    return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const caller = await verifyCallerIdentity(req);
      if (!caller) {
        return res.status(401).json({
          error: 'Authentication required. Please sign in to continue.',
          code: 'AUTH_REQUIRED',
        });
      }
      if (!caller.isPlatformAdmin) {
        return res.status(403).json({
          error: 'Forbidden: Strictly restricted to authorized platform administrators.',
          code: 'PLATFORM_ADMIN_REQUIRED',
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
      if (!caller.isPlatformAdmin) {
        const block = serverEntitlementGate.isAccountBlocked(caller.uid, caller.email);
        if (block.blocked) {
          return res.status(403).json({
            error: block.reason || 'Your account has been suspended by an administrator.',
            code: 'ACCOUNT_SUSPENDED',
          });
        }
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
          entitlement.status === 'SUSPENDED'
            ? 403
            : check.code === 'PAYMENT_REQUIRED' || check.code === 'INSUFFICIENT_WALLET_BALANCE'
            ? 402
            : 429;
        return res.status(statusCode).json({
          error: check.reason || 'An active paid subscription is required to use this service.',
          code: entitlement.status === 'SUSPENDED' ? 'ACCOUNT_SUSPENDED' : check.code || 'PAYMENT_REQUIRED',
          entitlement,
        });
      }

      return next();
    };
  },
};
