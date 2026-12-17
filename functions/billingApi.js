/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Production Billing, Razorpay Checkout & Server Entitlement Cloud Function
 * Deployed to asia-south1 and routed behind https://youpress.in/api/* via Firebase Hosting.
 *
 * Zero-Trust Guarantees:
 * - Private secrets (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET) live strictly in process.env.
 * - Every authenticated endpoint cryptographically verifies Firebase ID tokens via admin.auth().verifyIdToken().
 * - Commercial plan, add-on, and wallet pricing (+ 18% GST) is computed authoritatively on the server.
 * - Subscriptions, pending orders, and webhook deduplication records persist in Firestore database
 *   `ai-studio-9028c422-4dc9-4d54-bb36-aecf77ecd094`.
 */

const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const crypto = require('crypto');

if (!admin.apps.length) {
  admin.initializeApp({
    storageBucket: 'alfa-news-service-test-project.firebasestorage.app',
  });
}

const FIRESTORE_DATABASE_ID =
  (process.env.FIRESTORE_DATABASE_ID || '').trim() || 'ai-studio-9028c422-4dc9-4d54-bb36-aecf77ecd094';

const PLATFORM_ADMIN_EMAILS = new Set([
  'alfanews0861@gmail.com',
  'alfanewsservice@gmail.com',
]);

const GST_RATE = 0.18;

const ALLOWED_ORIGINS = [
  'https://youpress.in',
  'https://www.youpress.in',
  'https://alfa-news-service-test-project.web.app',
  'https://alfa-news-service-test-project.firebaseapp.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const COMMERCIAL_PLAN_CATALOG = {
  BASIC: {
    planId: 'BASIC',
    name: 'Free Trial',
    price: 0,
    annualMonthlyPrice: 0,
    trialDays: 14,
    editionLimit: 2,
    youtubeVideoLimit: 2,
    monthlyAIUsageLimit: 20,
  },
  PAY_AS_YOU_GO: {
    planId: 'PAY_AS_YOU_GO',
    name: 'Pay As You Go',
    price: 0,
    annualMonthlyPrice: 0,
    minWalletTopUpInr: 499,
    editionLimit: -1,
    youtubeVideoLimit: -1,
    monthlyAIUsageLimit: -1,
  },
  STANDARD: {
    planId: 'STANDARD',
    name: 'Newsroom Pro',
    price: 2999,
    annualMonthlyPrice: 2499,
    editionLimit: 30,
    youtubeVideoLimit: 20,
    monthlyAIUsageLimit: 200,
  },
  BROADCAST_PRO: {
    planId: 'BROADCAST_PRO',
    name: 'Broadcast Pro',
    price: 3499,
    annualMonthlyPrice: 2999,
    editionLimit: 4,
    youtubeVideoLimit: 120,
    monthlyAIUsageLimit: 300,
  },
  PREMIUM: {
    planId: 'PREMIUM',
    name: 'Media House Max',
    price: 9999,
    annualMonthlyPrice: 8499,
    editionLimit: 90,
    youtubeVideoLimit: 60,
    monthlyAIUsageLimit: 600,
  },
};

const ADDON_PACK_CATALOG = {
  EXTRA_PRINT_15: {
    packId: 'EXTRA_PRINT_15',
    name: 'Extra Print Pack',
    priceInr: 999,
    allowanceSummary: '+15 Newspaper Print Editions',
    limitIncrements: { editionLimit: 15 },
  },
  EXTRA_BROADCAST_15: {
    packId: 'EXTRA_BROADCAST_15',
    name: 'Extra Broadcast Pack',
    priceInr: 499,
    allowanceSummary: '+15 YouTube News Bulletins',
    limitIncrements: { youtubeVideoLimit: 15 },
  },
  EXTRA_EDITORIAL_500: {
    packId: 'EXTRA_EDITORIAL_500',
    name: 'Extra Editorial Desk Pack',
    priceInr: 799,
    allowanceSummary: '+500 Editorial Desk Operations',
    limitIncrements: { monthlyAIUsageLimit: 500 },
  },
  EXTRA_TEAM_STORAGE: {
    packId: 'EXTRA_TEAM_STORAGE',
    name: 'Extra Team & Storage Pack',
    priceInr: 799,
    allowanceSummary: '+10 Reporters · +25 GB Storage',
    limitIncrements: { reporterLimit: 10, storageLimitMb: 25000 },
  },
};

function getBillingDb() {
  return getFirestore(admin.app(), FIRESTORE_DATABASE_ID);
}

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin)) return true;
  return false;
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Tenant-Id, X-Razorpay-Signature');
}

function getRazorpayCredentials() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const upiEnabled = process.env.RAZORPAY_UPI_ENABLED !== 'false';
  const upiFlow = String(process.env.RAZORPAY_UPI_FLOW || 'both').trim();
  const configured = Boolean(keyId && keySecret);
  const mode = !configured ? 'sandbox' : keyId.startsWith('rzp_live_') ? 'live' : 'test';
  return { keyId, keySecret, webhookSecret, upiEnabled, upiFlow, configured, mode };
}

function getPublicGatewayConfig() {
  const { keyId, upiEnabled, upiFlow, configured, mode } = getRazorpayCredentials();
  return {
    configured,
    mode,
    keyId: configured ? keyId : null,
    upiEnabled,
    upiFlow,
    supportedMethods: upiEnabled ? ['upi', 'card', 'netbanking', 'wallet'] : ['card', 'netbanking', 'wallet'],
  };
}

function timingSafeHexEqual(expectedHex, receivedHex) {
  try {
    const cleanReceived = String(receivedHex || '').trim().toLowerCase();
    const cleanExpected = String(expectedHex || '').trim().toLowerCase();
    if (!cleanReceived || cleanReceived.length !== cleanExpected.length) return false;
    const bufA = Buffer.from(cleanExpected, 'hex');
    const bufB = Buffer.from(cleanReceived, 'hex');
    if (bufA.length === 0 || bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

async function razorpayApiRequest(method, endpoint, body, apiVersion = 'v1') {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    const err = new Error('Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.');
    err.statusCode = 503;
    throw err;
  }
  const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/${apiVersion}${endpoint}`, {
    method,
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.description || data?.error?.reason || `Razorpay API error (${response.status})`;
    const err = new Error(errMsg);
    err.statusCode = response.status === 401 ? 401 : response.status >= 400 && response.status < 500 ? 400 : 502;
    throw err;
  }
  return data;
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token.length > 20 ? token : null;
  }
  return null;
}

async function verifyCallerIdentity(req) {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;

  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    const uid = decoded.uid;
    const email = String(decoded.email || '').trim().toLowerCase();
    const emailVerified = Boolean(decoded.email_verified);

    let isPlatformAdmin = emailVerified && Boolean(email) && PLATFORM_ADMIN_EMAILS.has(email);
    if (!isPlatformAdmin && uid) {
      try {
        const db = getBillingDb();
        const userSnap = await db.collection('users').doc(uid).get();
        if (userSnap.exists) {
          const role = String(userSnap.data()?.platformRole || '').toLowerCase();
          if (role === 'super_admin' || role === 'platform_admin') {
            isPlatformAdmin = true;
          }
        }
      } catch {
        // Ignore lookup error and keep strict default false
      }
    }

    return {
      uid,
      email,
      emailVerified,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      isPlatformAdmin,
    };
  } catch (err) {
    console.warn('[billingApi] Token verification failed:', err?.message || err);
    return null;
  }
}

function calculateAuthoritativeCheckoutAmount({
  purpose,
  planId,
  billingInterval,
  packId,
  requestedAmountInr,
}) {
  const interval = String(billingInterval || '').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';

  if (purpose === 'SUBSCRIPTION_UPGRADE' && planId) {
    const normalizedPlanId = String(planId).toUpperCase();
    const plan = COMMERCIAL_PLAN_CATALOG[normalizedPlanId];
    if (!plan || normalizedPlanId === 'BASIC') {
      const err = new Error(`Invalid or non-billable subscription plan: ${normalizedPlanId}`);
      err.statusCode = 400;
      throw err;
    }

    let subtotalInr = 0;
    if (plan.planId === 'PAY_AS_YOU_GO') {
      const minTopUp = plan.minWalletTopUpInr || 499;
      const requested = Number(requestedAmountInr || minTopUp);
      if (!Number.isFinite(requested) || requested < minTopUp) {
        const err = new Error(`Pay As You Go requires a minimum opening wallet balance of ₹${minTopUp}.`);
        err.statusCode = 400;
        throw err;
      }
      subtotalInr = Math.round(requested);
    } else if (interval === 'ANNUAL' && typeof plan.annualMonthlyPrice === 'number') {
      subtotalInr = Math.round(plan.annualMonthlyPrice * 12);
    } else {
      subtotalInr = Math.round(plan.price);
    }

    if (subtotalInr <= 0) {
      const err = new Error('Selected plan must have a positive billable price.');
      err.statusCode = 400;
      throw err;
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

  if (purpose === 'ADDON_PACK' && packId) {
    const normalizedPackId = String(packId).toUpperCase();
    const pack = ADDON_PACK_CATALOG[normalizedPackId];
    if (!pack) {
      const err = new Error(`Unknown add-on pack: ${normalizedPackId}`);
      err.statusCode = 400;
      throw err;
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

  if (purpose === 'WALLET_TOPUP') {
    const minTopUp = 499;
    const requested = Math.round(Number(requestedAmountInr || 0));
    if (!Number.isFinite(requested) || requested < minTopUp) {
      const err = new Error(`Minimum Pay As You Go wallet recharge is ₹${minTopUp}.`);
      err.statusCode = 400;
      throw err;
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

  const requested = Number(requestedAmountInr || 0);
  if (!Number.isFinite(requested) || requested < 1) {
    const err = new Error('Order amount must be at least ₹1.');
    err.statusCode = 400;
    throw err;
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

function sanitizeDocId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

async function fetchSubscriptionDoc(uid, tenantId) {
  const db = getBillingDb();
  const candidates = Array.from(
    new Set([
      uid ? `sub_${sanitizeDocId(uid)}` : '',
      tenantId ? `sub_${sanitizeDocId(tenantId)}` : '',
      tenantId ? sanitizeDocId(tenantId) : '',
      uid ? sanitizeDocId(uid) : '',
    ].filter(Boolean))
  );

  for (const docId of candidates) {
    const snap = await db.collection('publisherSubscriptions').doc(docId).get();
    if (snap.exists) {
      return { docId, data: snap.data() };
    }
  }
  return null;
}

async function resolveEntitlementForCaller(caller, requestedTenantId) {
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

  try {
    const db = getBillingDb();
    const stateSnap = await db.collection('userAccountStates').doc(sanitizeDocId(caller.uid)).get();
    if (stateSnap.exists) {
      const stateData = stateSnap.data() || {};
      if (stateData.status === 'suspended' || stateData.status === 'deleted') {
        return {
          hasPaidAccess: false,
          isPlatformAdmin: false,
          status: stateData.status === 'deleted' ? 'CANCELLED' : 'SUSPENDED',
          planId: 'BASIC',
          planName: stateData.status === 'deleted' ? 'Account Removed' : 'Account Suspended',
          billingInterval: 'MONTHLY',
          source: 'ADMIN_ACTION',
          tenantId,
          uid: caller.uid,
          email: caller.email,
          walletBalanceInr: 0,
          usage: {
            editionsUsed: 0,
            editionsLimit: 0,
            videosUsed: 0,
            videosLimit: 0,
            deskOpsUsed: 0,
            deskOpsLimit: 0,
          },
          reason:
            stateData.status === 'deleted'
              ? 'This account has been deactivated and removed by an administrator.'
              : stateData.reason || 'Your account has been suspended by a platform administrator.',
        };
      }
    }
  } catch {
    // Non-fatal state lookup fallback
  }

  let found = await fetchSubscriptionDoc(caller.uid, tenantId);
  let sub = found?.data || null;

  // Auto-activate one-time 14-day Free Trial (2 Print Editions + 2 YouTube Videos) upon first authenticated session
  if (!sub) {
    const db = getBillingDb();
    const trialDocId = `sub_${sanitizeDocId(caller.uid || tenantId)}`;
    const now = new Date();
    const trialEnd = new Date(now.getTime() + 14 * 86400 * 1000);
    const trialRecord = {
      subscriptionId: trialDocId,
      uid: caller.uid,
      tenantId,
      email: caller.email || '',
      planId: 'BASIC',
      billingInterval: 'MONTHLY',
      status: 'TRIALING',
      source: 'FREE_TRIAL',
      provider: 'FREE_TRIAL',
      price: 0,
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
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    try {
      await db.collection('publisherSubscriptions').doc(trialDocId).create(trialRecord);
      sub = trialRecord;
    } catch (createErr) {
      // Handle concurrent first-request race cleanly by reading the existing doc
      const existingSnap = await db.collection('publisherSubscriptions').doc(trialDocId).get();
      sub = existingSnap.exists ? existingSnap.data() : trialRecord;
    }
  }

  const planId = String(sub?.planId || 'BASIC').toUpperCase();
  const statusRaw = String(sub.status || 'UNPAID').toUpperCase();
  const endMs = sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).getTime() : NaN;
  const isExpired = Number.isFinite(endMs) && endMs <= Date.now();
  const plan = COMMERCIAL_PLAN_CATALOG[planId];
  const walletBalanceInr = Number(sub.walletBalanceInr || 0);

  if (planId === 'BASIC') {
    const baseEditions = plan?.editionLimit ?? 2;
    const baseVideos = plan?.youtubeVideoLimit ?? 2;
    const baseDeskOps = plan?.monthlyAIUsageLimit ?? 20;
    const trialOperational = (statusRaw === 'TRIALING' || statusRaw === 'ACTIVE') && !isExpired;

    if (!trialOperational) {
      const effectiveStatus = isExpired ? 'EXPIRED' : statusRaw;
      return {
        hasPaidAccess: false,
        isPlatformAdmin: false,
        status: effectiveStatus,
        planId: 'BASIC',
        planName: plan?.name || 'Free Trial',
        billingInterval: 'MONTHLY',
        source: sub.source || 'FREE_TRIAL',
        tenantId: sub.tenantId || tenantId,
        uid: caller.uid,
        email: caller.email,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        walletBalanceInr: 0,
        usage: {
          editionsUsed: Number(sub.editionsUsed || 0),
          editionsLimit: baseEditions,
          videosUsed: Number(sub.videosUsed || 0),
          videosLimit: baseVideos,
          deskOpsUsed: Number(sub.deskOpsUsed || 0),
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
      planName: plan?.name || 'Free Trial',
      billingInterval: 'MONTHLY',
      source: sub.source || 'FREE_TRIAL',
      tenantId: sub.tenantId || tenantId,
      uid: caller.uid,
      email: caller.email,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      walletBalanceInr: 0,
      usage: {
        editionsUsed: Number(sub.editionsUsed || 0),
        editionsLimit: baseEditions + Number(sub.bonusEditions || 0),
        videosUsed: Number(sub.videosUsed || 0),
        videosLimit: baseVideos + Number(sub.bonusVideos || 0),
        deskOpsUsed: Number(sub.deskOpsUsed || 0),
        deskOpsLimit: baseDeskOps + Number(sub.bonusDeskOps || 0),
      },
    };
  }

  if (statusRaw !== 'ACTIVE' || isExpired) {
    const effectiveStatus = isExpired ? 'EXPIRED' : statusRaw;
    return {
      hasPaidAccess: false,
      isPlatformAdmin: false,
      status: effectiveStatus,
      planId,
      planName: plan?.name || planId,
      billingInterval: String(sub.billingInterval || 'MONTHLY').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
      source: sub.source || 'ADMIN_GRANT',
      tenantId: sub.tenantId || tenantId,
      uid: caller.uid,
      email: caller.email,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      walletBalanceInr,
      usage: {
        editionsUsed: Number(sub.editionsUsed || 0),
        editionsLimit: 0,
        videosUsed: Number(sub.videosUsed || 0),
        videosLimit: 0,
        deskOpsUsed: Number(sub.deskOpsUsed || 0),
        deskOpsLimit: 0,
      },
      reason:
        effectiveStatus === 'EXPIRED'
          ? 'Your subscription period has expired. Please renew your plan to continue publishing.'
          : `Your subscription status is ${effectiveStatus}. Please activate a paid plan to continue.`,
    };
  }

  if (planId === 'PAY_AS_YOU_GO' && walletBalanceInr <= 0) {
    return {
      hasPaidAccess: false,
      isPlatformAdmin: false,
      status: 'UNPAID',
      planId: 'PAY_AS_YOU_GO',
      planName: 'Pay As You Go (Balance Depleted)',
      billingInterval: 'MONTHLY',
      source: sub.source || 'RAZORPAY_CHECKOUT',
      tenantId: sub.tenantId || tenantId,
      uid: caller.uid,
      email: caller.email,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      walletBalanceInr: 0,
      usage: {
        editionsUsed: Number(sub.editionsUsed || 0),
        editionsLimit: -1,
        videosUsed: Number(sub.videosUsed || 0),
        videosLimit: -1,
        deskOpsUsed: Number(sub.deskOpsUsed || 0),
        deskOpsLimit: -1,
      },
      reason: 'Your Pay As You Go wallet balance is ₹0. Recharge at least ₹499 to continue.',
    };
  }

  const baseEditions = plan?.editionLimit ?? 30;
  const baseVideos = plan?.youtubeVideoLimit ?? 20;
  const baseDeskOps = plan?.monthlyAIUsageLimit ?? 200;

  return {
    hasPaidAccess: true,
    isPlatformAdmin: false,
    status: 'ACTIVE',
    planId,
    planName: plan?.name || planId,
    billingInterval: String(sub.billingInterval || 'MONTHLY').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
    source: sub.source || 'RAZORPAY_CHECKOUT',
    tenantId: sub.tenantId || tenantId,
    uid: caller.uid,
    email: caller.email,
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd: sub.currentPeriodEnd,
    walletBalanceInr,
    usage: {
      editionsUsed: Number(sub.editionsUsed || 0),
      editionsLimit: baseEditions === -1 ? -1 : baseEditions + Number(sub.bonusEditions || 0),
      videosUsed: Number(sub.videosUsed || 0),
      videosLimit: baseVideos === -1 ? -1 : baseVideos + Number(sub.bonusVideos || 0),
      deskOpsUsed: Number(sub.deskOpsUsed || 0),
      deskOpsLimit: baseDeskOps === -1 ? -1 : baseDeskOps + Number(sub.bonusDeskOps || 0),
    },
  };
}

function checkCapabilityQuota(entitlement, capability = 'any') {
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
}

async function activateSubscriptionFromVerifiedPayment({
  orderId,
  paymentId,
  uid,
  tenantId,
  email,
  paidAmountPaise,
  source,
  fallbackPlanId,
  fallbackBillingInterval,
}) {
  const db = getBillingDb();
  const orderRef = db.collection('pendingRazorpayOrders').doc(sanitizeDocId(orderId));
  const orderSnap = await orderRef.get();
  const pending = orderSnap.exists ? orderSnap.data() : null;

  const targetUid = pending?.uid || uid || '';
  const targetTenantId = pending?.tenantId || tenantId || (targetUid ? `tenant_${targetUid}` : '');
  const targetEmail = pending?.email || email || '';
  if (!targetUid && !targetTenantId) return null;

  if (pending && typeof paidAmountPaise === 'number' && paidAmountPaise > 0 && paidAmountPaise < pending.amountPaise) {
    const err = new Error(
      `Paid amount (₹${(paidAmountPaise / 100).toFixed(2)}) is less than required order total (₹${(
        pending.amountPaise / 100
      ).toFixed(2)}).`
    );
    err.statusCode = 400;
    throw err;
  }

  // Idempotency guard: if this exact order was already fulfilled, return current record without double-crediting
  const subDocId = `sub_${sanitizeDocId(targetUid || targetTenantId)}`;
  const subRef = db.collection('publisherSubscriptions').doc(subDocId);
  if (pending?.verifiedAt && pending?.paymentId) {
    const existingSnap = await subRef.get();
    return existingSnap.exists ? existingSnap.data() : null;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const existingSnap = await subRef.get();
  const existing = existingSnap.exists ? existingSnap.data() : null;

  if (pending) {
    await orderRef.set({ verifiedAt: nowIso, paymentId }, { merge: true });
  }

  // Handle Add-On Pack
  if (pending?.purpose === 'ADDON_PACK' && pending.packId) {
    const pack = ADDON_PACK_CATALOG[pending.packId];
    if (existing && pack) {
      const updated = {
        ...existing,
        bonusEditions: Number(existing.bonusEditions || 0) + (pack.limitIncrements.editionLimit || 0),
        bonusVideos: Number(existing.bonusVideos || 0) + (pack.limitIncrements.youtubeVideoLimit || 0),
        bonusDeskOps: Number(existing.bonusDeskOps || 0) + (pack.limitIncrements.monthlyAIUsageLimit || 0),
        amountPaidInr: Number(existing.amountPaidInr || 0) + Number(pending.totalInr || 0),
        paymentId,
        orderId,
        updatedAt: nowIso,
      };
      await subRef.set(updated, { merge: true });
      return updated;
    }
  }

  const planId =
    pending?.planId ||
    fallbackPlanId ||
    (pending?.purpose === 'WALLET_TOPUP' ? 'PAY_AS_YOU_GO' : 'STANDARD');
  const billingInterval =
    pending?.billingInterval || fallbackBillingInterval || 'MONTHLY';

  const periodEnd = new Date(now);
  if (planId === 'PAY_AS_YOU_GO' || billingInterval === 'ANNUAL') {
    periodEnd.setFullYear(now.getFullYear() + 1);
  } else {
    periodEnd.setMonth(now.getMonth() + 1);
  }

  const addedWalletCredit =
    planId === 'PAY_AS_YOU_GO' || pending?.purpose === 'WALLET_TOPUP'
      ? Number(pending?.subtotalInr || Math.round((paidAmountPaise || 0) / 118))
      : 0;

  const record = {
    subscriptionId: subDocId,
    uid: targetUid || existing?.uid || targetTenantId,
    tenantId: targetTenantId || existing?.tenantId || `tenant_${targetUid}`,
    email: targetEmail || existing?.email || '',
    planId,
    billingInterval,
    status: 'ACTIVE',
    source,
    provider: 'RAZORPAY',
    paymentId,
    orderId,
    price: Number(pending?.subtotalInr || COMMERCIAL_PLAN_CATALOG[planId]?.price || 0),
    amountPaidInr: Number(pending?.totalInr || Math.round((paidAmountPaise || 0) / 100)),
    walletBalanceInr: Number(existing?.walletBalanceInr || 0) + addedWalletCredit,
    currentPeriodStart: nowIso,
    currentPeriodEnd: periodEnd.toISOString(),
    editionsUsed: 0,
    videosUsed: 0,
    deskOpsUsed: 0,
    bonusEditions: Number(existing?.bonusEditions || 0),
    bonusVideos: Number(existing?.bonusVideos || 0),
    bonusDeskOps: Number(existing?.bonusDeskOps || 0),
    hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? true,
    updatedAt: nowIso,
  };

  await subRef.set(record, { merge: true });
  return record;
}

async function recordCloudFunctionConsumption(uid, tenantId, capability) {
  const db = getBillingDb();
  const found = await fetchSubscriptionDoc(uid, tenantId);
  if (!found) return;
  const sub = found.data;
  const updates = { updatedAt: new Date().toISOString() };

  if (capability === 'edition') {
    updates.editionsUsed = Number(sub.editionsUsed || 0) + 1;
    if (String(sub.planId).toUpperCase() === 'PAY_AS_YOU_GO') {
      updates.walletBalanceInr = Math.max(0, Number(sub.walletBalanceInr || 0) - 79);
    }
  } else if (capability === 'video') {
    updates.videosUsed = Number(sub.videosUsed || 0) + 1;
    if (String(sub.planId).toUpperCase() === 'PAY_AS_YOU_GO') {
      updates.walletBalanceInr = Math.max(0, Number(sub.walletBalanceInr || 0) - 39);
    }
  } else if (capability === 'desk') {
    updates.deskOpsUsed = Number(sub.deskOpsUsed || 0) + 1;
    if (String(sub.planId).toUpperCase() === 'PAY_AS_YOU_GO') {
      updates.walletBalanceInr = Math.max(0, Number(sub.walletBalanceInr || 0) - 3);
    }
  }

  await db.collection('publisherSubscriptions').doc(found.docId).set(updates, { merge: true });
}

/**
 * Reusable zero-trust guard for billable Cloud Functions (renderEditionPdf, composeVideo).
 */
async function verifyPaidCloudFunctionRequest(req, capability = 'any') {
  const caller = await verifyCallerIdentity(req);
  if (!caller) {
    return {
      ok: false,
      status: 401,
      body: {
        error: 'Authentication required. Please sign in to continue.',
        code: 'AUTH_REQUIRED',
      },
    };
  }

  const requestedTenantId =
    (typeof req.body?.tenantId === 'string' && req.body.tenantId) ||
    (typeof req.query?.tenantId === 'string' && req.query.tenantId) ||
    (typeof req.headers['x-tenant-id'] === 'string' && req.headers['x-tenant-id']) ||
    undefined;

  const entitlement = await resolveEntitlementForCaller(caller, requestedTenantId);
  const check = checkCapabilityQuota(entitlement, capability);
  if (!check.allowed) {
    const status =
      check.code === 'PAYMENT_REQUIRED' || check.code === 'INSUFFICIENT_WALLET_BALANCE' ? 402 : 429;
    return {
      ok: false,
      status,
      body: {
        error: check.reason || 'An active paid subscription is required to use this service.',
        code: check.code || 'PAYMENT_REQUIRED',
        entitlement,
      },
    };
  }

  return { ok: true, caller, entitlement };
}

async function verifyRazorpayPaymentCore({ razorpay_order_id, razorpay_payment_id, razorpay_signature }) {
  const { keySecret, configured, mode } = getRazorpayCredentials();
  if (!configured) {
    return {
      verified: false,
      success: false,
      statusCode: 503,
      mode: 'sandbox',
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      error: 'Razorpay credentials are not configured on the server. Sandbox auto-approval is disabled.',
    };
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (!timingSafeHexEqual(expectedSignature, razorpay_signature)) {
    return {
      verified: false,
      success: false,
      statusCode: 400,
      mode,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      error: 'Razorpay payment signature verification failed.',
    };
  }

  let payment = await razorpayApiRequest('GET', `/payments/${encodeURIComponent(razorpay_payment_id)}`);
  if (payment.status === 'authorized') {
    payment = await razorpayApiRequest('POST', `/payments/${encodeURIComponent(razorpay_payment_id)}/capture`, {
      amount: Number(payment.amount),
      currency: payment.currency || 'INR',
    });
  }

  if (payment.status !== 'captured') {
    return {
      verified: false,
      success: false,
      statusCode: 400,
      mode,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      status: payment.status,
      error: `Payment is in "${payment.status}" state and not captured.`,
    };
  }

  return {
    verified: true,
    success: true,
    statusCode: 200,
    mode,
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    method: payment.method,
    vpa: payment.vpa || null,
    status: payment.status,
    amountPaise: Number(payment.amount),
    currency: payment.currency || 'INR',
    acquirerData: payment.acquirer_data || null,
  };
}

/**
 * Main Billing & Razorpay API Cloud Function (`billingApi`)
 */
const billingApi = onRequest(
  {
    region: 'asia-south1',
    memory: '512MiB',
    timeoutSeconds: 60,
    invoker: 'public',
  },
  async (req, res) => {
    applyCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      return res.status(204).send('');
    }

    const rawPath = (req.path || '/').replace(/\/+$/, '') || '/';
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    try {
      // 1. Public Razorpay Gateway Configuration
      if (req.method === 'GET' && rawPath === '/api/payments/razorpay/config') {
        return res.status(200).json(getPublicGatewayConfig());
      }

      // 2. Razorpay Webhook (HMAC-SHA256 verified against req.rawBody)
      if (req.method === 'POST' && rawPath === '/api/payments/razorpay/webhook') {
        const { webhookSecret } = getRazorpayCredentials();
        if (!webhookSecret) {
          return res.status(503).json({ received: false, error: 'RAZORPAY_WEBHOOK_SECRET is not configured on the server.' });
        }
        const signature = String(req.headers['x-razorpay-signature'] || '');
        const rawPayload = req.rawBody ? req.rawBody : Buffer.from(JSON.stringify(body), 'utf8');
        const expected = crypto.createHmac('sha256', webhookSecret).update(rawPayload).digest('hex');

        if (!timingSafeHexEqual(expected, signature)) {
          return res.status(400).json({ received: false, error: 'Razorpay webhook HMAC signature mismatch.' });
        }

        const parsed = typeof body === 'object' && Object.keys(body).length > 0
          ? body
          : JSON.parse(rawPayload.toString('utf8'));
        const evt = String(parsed?.event || '');
        const paymentEntity = parsed?.payload?.payment?.entity;
        const notes = paymentEntity?.notes || parsed?.payload?.subscription?.entity?.notes || {};
        const eventId = String(req.headers['x-razorpay-event-id'] || `${evt}_${paymentEntity?.id || Date.now()}`);

        const db = getBillingDb();
        const evtRef = db.collection('paymentWebhookEvents').doc(sanitizeDocId(eventId));
        const existingEvt = await evtRef.get();
        if (existingEvt.exists) {
          return res.status(200).json({ received: true, duplicate: true, eventId });
        }

        await evtRef.set({
          eventId,
          provider: 'RAZORPAY',
          event: evt,
          paymentId: paymentEntity?.id || null,
          orderId: paymentEntity?.order_id || null,
          receivedAt: new Date().toISOString(),
        });

        if (
          (evt === 'payment.captured' || evt === 'subscription.charged' || evt === 'order.paid') &&
          paymentEntity?.id
        ) {
          await activateSubscriptionFromVerifiedPayment({
            orderId: String(paymentEntity.order_id || paymentEntity.id),
            paymentId: String(paymentEntity.id),
            uid: typeof notes.uid === 'string' ? notes.uid : undefined,
            tenantId: typeof notes.tenantId === 'string' ? notes.tenantId : undefined,
            email: typeof notes.email === 'string' ? notes.email : paymentEntity.email,
            paidAmountPaise: Number(paymentEntity.amount || 0),
            source: 'RAZORPAY_WEBHOOK',
            fallbackPlanId: typeof notes.planId === 'string' ? notes.planId.toUpperCase() : undefined,
            fallbackBillingInterval:
              String(notes.billingInterval || '').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY',
          });
        }

        return res.status(200).json({ received: true, duplicate: false, eventId });
      }

      // All remaining endpoints require verified Firebase ID token
      const caller = await verifyCallerIdentity(req);
      if (!caller) {
        return res.status(401).json({
          error: 'Authentication required. Please sign in to continue.',
          code: 'AUTH_REQUIRED',
        });
      }

      // 3. Authoritative Entitlement Status
      if (req.method === 'GET' && rawPath === '/api/billing/entitlement-status') {
        const tenantId =
          typeof req.query?.tenantId === 'string' && req.query.tenantId.trim()
            ? req.query.tenantId.trim()
            : undefined;
        const entitlement = await resolveEntitlementForCaller(caller, tenantId);
        return res.status(200).json({
          entitlement,
          gateway: getPublicGatewayConfig(),
        });
      }

      // 4. Platform Admin: List Subscriptions
      if (req.method === 'GET' && rawPath === '/api/billing/admin/subscriptions') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const snap = await db.collection('publisherSubscriptions').limit(200).get();
        const subscriptions = snap.docs
          .map((d) => ({ subscriptionId: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        return res.status(200).json({ subscriptions });
      }

      // 5. Platform Admin: Manual Grant / Revoke
      if (req.method === 'POST' && rawPath === '/api/billing/admin/grant') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const targetUid = String(body.uid || '').trim();
        const targetTenantId = String(body.tenantId || (targetUid ? `tenant_${targetUid}` : '')).trim();
        const targetEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const planId = String(body.planId || 'STANDARD').trim().toUpperCase();
        const statusRaw = String(body.status || 'ACTIVE').trim().toUpperCase();
        const status = statusRaw === 'CANCELLED' || statusRaw === 'SUSPENDED' ? statusRaw : 'ACTIVE';
        const durationDays = Math.min(1825, Math.max(1, Number(body.durationDays) || 30));
        const walletBalanceInr =
          body.walletBalanceInr !== undefined ? Math.max(0, Number(body.walletBalanceInr) || 0) : undefined;
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : 'Platform Administrator Activation';

        if (!targetUid && !targetTenantId) {
          return res.status(400).json({ error: 'Target uid or tenantId is required.' });
        }

        const now = new Date();
        const periodEnd = new Date(now.getTime() + durationDays * 86400 * 1000);
        const subDocId = `sub_${sanitizeDocId(targetUid || targetTenantId)}`;
        const db = getBillingDb();
        const existingSnap = await db.collection('publisherSubscriptions').doc(subDocId).get();
        const existing = existingSnap.exists ? existingSnap.data() : null;

        const record = {
          subscriptionId: subDocId,
          uid: targetUid || targetTenantId,
          tenantId: targetTenantId || `tenant_${targetUid}`,
          email: targetEmail || existing?.email || '',
          planId,
          billingInterval: durationDays >= 360 ? 'ANNUAL' : 'MONTHLY',
          status,
          source: 'ADMIN_GRANT',
          provider: 'ADMIN',
          price: Number(COMMERCIAL_PLAN_CATALOG[planId]?.price || 0),
          amountPaidInr: Number(existing?.amountPaidInr || 0),
          walletBalanceInr:
            typeof walletBalanceInr === 'number'
              ? walletBalanceInr
              : planId === 'PAY_AS_YOU_GO'
              ? Math.max(499, Number(existing?.walletBalanceInr || 0))
              : Number(existing?.walletBalanceInr || 0),
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          editionsUsed: status === 'ACTIVE' ? 0 : Number(existing?.editionsUsed || 0),
          videosUsed: status === 'ACTIVE' ? 0 : Number(existing?.videosUsed || 0),
          deskOpsUsed: status === 'ACTIVE' ? 0 : Number(existing?.deskOpsUsed || 0),
          bonusEditions: Number(existing?.bonusEditions || 0),
          bonusVideos: Number(existing?.bonusVideos || 0),
          bonusDeskOps: Number(existing?.bonusDeskOps || 0),
          reason,
          grantedBy: caller.email || caller.uid,
          updatedAt: now.toISOString(),
        };

        await db.collection('publisherSubscriptions').doc(subDocId).set(record, { merge: true });
        return res.status(200).json({ success: true, subscription: record });
      }

      // 6. Create Order (Authoritative Server Pricing)
      if (
        req.method === 'POST' &&
        (rawPath === '/api/create-order' || rawPath === '/api/payments/razorpay/create-order')
      ) {
        const currency = typeof body.currency === 'string' && body.currency.trim() ? body.currency.trim().toUpperCase() : 'INR';
        const tenantId =
          typeof body.tenantId === 'string' && body.tenantId.trim()
            ? body.tenantId.trim().slice(0, 128)
            : `tenant_${caller.uid}`;
        const rawPurpose = String(body.purpose || 'GENERAL').toUpperCase();
        const purpose =
          rawPurpose === 'SUBSCRIPTION_UPGRADE' ||
          rawPurpose === 'ADDON_PACK' ||
          rawPurpose === 'WALLET_TOPUP' ||
          rawPurpose === 'MARKETPLACE_PURCHASE'
            ? rawPurpose
            : 'GENERAL';
        const notes = body.notes && typeof body.notes === 'object' ? body.notes : {};
        const planId = typeof body.planId === 'string' ? body.planId : notes.planId;
        const billingInterval =
          typeof body.billingInterval === 'string'
            ? body.billingInterval
            : notes.billingPeriod || notes.billingInterval;
        const packId = typeof body.packId === 'string' ? body.packId : notes.packId;
        const requestedAmountInr =
          typeof body.amountInr === 'number'
            ? body.amountInr
            : Number.isFinite(Number(body.amount))
            ? Number(body.amount) / 100
            : 0;

        const priced = calculateAuthoritativeCheckoutAmount({
          purpose,
          planId,
          billingInterval,
          packId,
          requestedAmountInr,
        });

        const receipt = String(
          body.receipt || `yp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        ).slice(0, 40);

        const orderPayload = {
          amount: priced.amountPaise,
          currency,
          receipt,
          notes: {
            ...notes,
            uid: caller.uid,
            email: caller.email,
            tenantId,
            purpose,
            ...(priced.resolvedPlanId ? { planId: priced.resolvedPlanId } : {}),
            ...(priced.resolvedInterval ? { billingInterval: priced.resolvedInterval } : {}),
            ...(priced.resolvedPackId ? { packId: priced.resolvedPackId } : {}),
          },
        };

        const rawRoute = body.routeTransfer;
        if (
          purpose === 'MARKETPLACE_PURCHASE' &&
          rawRoute &&
          typeof rawRoute === 'object' &&
          typeof rawRoute.linkedAccountId === 'string' &&
          rawRoute.linkedAccountId.startsWith('acc_') &&
          Number.isFinite(Number(rawRoute.transferAmountPaise)) &&
          Number(rawRoute.transferAmountPaise) >= 100 &&
          Number(rawRoute.transferAmountPaise) <= priced.amountPaise
        ) {
          const holdHours = Math.min(168, Math.max(1, Number(rawRoute.holdWindowHours) || 24));
          orderPayload.transfers = [
            {
              account: String(rawRoute.linkedAccountId).trim().slice(0, 64),
              amount: Math.round(Number(rawRoute.transferAmountPaise)),
              currency,
              notes: {
                settlementType: 'MARKETPLACE_REPORTER_SHARE',
                ...(rawRoute.notes && typeof rawRoute.notes === 'object' ? rawRoute.notes : {}),
              },
              on_hold: true,
              on_hold_until: Math.floor(Date.now() / 1000) + holdHours * 3600,
            },
          ];
        }

        const rzpOrder = await razorpayApiRequest('POST', '/orders', orderPayload);
        const { keyId, mode, upiEnabled } = getRazorpayCredentials();

        const db = getBillingDb();
        await db.collection('pendingRazorpayOrders').doc(sanitizeDocId(rzpOrder.id)).set({
          orderId: rzpOrder.id,
          uid: caller.uid,
          tenantId,
          email: caller.email,
          purpose,
          planId: priced.resolvedPlanId || null,
          billingInterval: priced.resolvedInterval || null,
          packId: priced.resolvedPackId || null,
          subtotalInr: priced.subtotalInr,
          gstInr: priced.gstInr,
          totalInr: priced.totalInr,
          amountPaise: priced.amountPaise,
          currency: rzpOrder.currency || currency,
          createdAt: new Date().toISOString(),
        });

        return res.status(200).json({
          order_id: rzpOrder.id,
          orderId: rzpOrder.id,
          amount: Number(rzpOrder.amount),
          amountInr: priced.totalInr,
          amountPaise: Number(rzpOrder.amount),
          currency: rzpOrder.currency || currency,
          key_id: keyId,
          keyId,
          receipt: rzpOrder.receipt || receipt,
          mode,
          upiEnabled,
          subtotalInr: priced.subtotalInr,
          gstInr: priced.gstInr,
          totalInr: priced.totalInr,
        });
      }

      // 7. Verify Payment & Activate Paid Subscription
      if (
        req.method === 'POST' &&
        (rawPath === '/api/verify-payment' || rawPath === '/api/payments/razorpay/verify-payment')
      ) {
        const razorpay_order_id = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
        const razorpay_payment_id = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
        const razorpay_signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
          return res.status(400).json({
            success: false,
            verified: false,
            error: 'Missing required fields: razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
          });
        }

        const db = getBillingDb();
        const pendingSnap = await db.collection('pendingRazorpayOrders').doc(sanitizeDocId(razorpay_order_id)).get();
        const pendingOrder = pendingSnap.exists ? pendingSnap.data() : null;

        if (pendingOrder && pendingOrder.uid !== caller.uid && !caller.isPlatformAdmin) {
          return res.status(403).json({
            success: false,
            verified: false,
            error: 'Order ownership mismatch. This payment order belongs to a different account.',
          });
        }

        const verification = await verifyRazorpayPaymentCore({
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
        });

        if (!verification.verified) {
          return res.status(verification.statusCode || 400).json(verification);
        }

        if (
          pendingOrder &&
          (pendingOrder.purpose === 'SUBSCRIPTION_UPGRADE' ||
            pendingOrder.purpose === 'ADDON_PACK' ||
            pendingOrder.purpose === 'WALLET_TOPUP')
        ) {
          await activateSubscriptionFromVerifiedPayment({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            uid: caller.uid,
            tenantId: pendingOrder.tenantId,
            email: caller.email,
            paidAmountPaise: verification.amountPaise,
            source: 'RAZORPAY_CHECKOUT',
          });
        }

        const entitlement = await resolveEntitlementForCaller(caller, pendingOrder?.tenantId);
        return res.status(200).json({
          ...verification,
          entitlement,
        });
      }

      // 8. Create Subscription or Order
      if (req.method === 'POST' && rawPath === '/api/payments/razorpay/create-subscription') {
        const tenantId = String(body.tenantId || `tenant_${caller.uid}`);
        const planId = String(body.planId || '').toUpperCase();
        const billingInterval = String(body.billingInterval || '').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
        const currency = typeof body.currency === 'string' ? body.currency : 'INR';
        const notes = body.notes && typeof body.notes === 'object' ? body.notes : {};

        if (!tenantId || !planId) {
          return res.status(400).json({ error: 'tenantId and planId are required.' });
        }

        const priced = calculateAuthoritativeCheckoutAmount({
          purpose: 'SUBSCRIPTION_UPGRADE',
          planId,
          billingInterval,
          requestedAmountInr: Number(body.amountInr),
        });

        const { keyId, mode, upiEnabled } = getRazorpayCredentials();
        const envPlanKey = `RAZORPAY_PLAN_ID_${planId}_${billingInterval}`;
        const configuredPlanId = String(process.env[envPlanKey] || '').trim();

        if (configuredPlanId) {
          const subscription = await razorpayApiRequest('POST', '/subscriptions', {
            plan_id: configuredPlanId,
            total_count: billingInterval === 'ANNUAL' ? 5 : 12,
            customer_notify: 1,
            notes: {
              ...notes,
              uid: caller.uid,
              email: caller.email,
              tenantId,
              planId,
              billingInterval,
            },
          });
          return res.status(200).json({
            kind: 'subscription',
            subscriptionId: subscription.id,
            keyId,
            mode,
            upiEnabled,
          });
        }

        const receipt = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 40);
        const rzpOrder = await razorpayApiRequest('POST', '/orders', {
          amount: priced.amountPaise,
          currency,
          receipt,
          notes: {
            ...notes,
            uid: caller.uid,
            email: caller.email,
            tenantId,
            purpose: 'SUBSCRIPTION_UPGRADE',
            planId: priced.resolvedPlanId,
            billingInterval: priced.resolvedInterval,
          },
        });

        const db = getBillingDb();
        await db.collection('pendingRazorpayOrders').doc(sanitizeDocId(rzpOrder.id)).set({
          orderId: rzpOrder.id,
          uid: caller.uid,
          tenantId,
          email: caller.email,
          purpose: 'SUBSCRIPTION_UPGRADE',
          planId: priced.resolvedPlanId,
          billingInterval: priced.resolvedInterval,
          subtotalInr: priced.subtotalInr,
          gstInr: priced.gstInr,
          totalInr: priced.totalInr,
          amountPaise: priced.amountPaise,
          currency: rzpOrder.currency || currency,
          createdAt: new Date().toISOString(),
        });

        return res.status(200).json({
          kind: 'order',
          order: {
            orderId: rzpOrder.id,
            amountInr: priced.totalInr,
            amountPaise: Number(rzpOrder.amount),
            currency: rzpOrder.currency || currency,
            keyId,
            receipt: rzpOrder.receipt || receipt,
            mode,
            upiEnabled,
          },
          keyId,
          mode,
          upiEnabled,
        });
      }

      // 9. Marketplace Route Linked Account Onboarding
      if (req.method === 'POST' && rawPath === '/api/payments/razorpay/route/linked-account') {
        const cleanPan = String(body.panNumber || '').trim().toUpperCase();
        if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
          return res.status(400).json({ error: 'Invalid Indian PAN format. Expected 10 characters (e.g., ABCDE1234F).' });
        }
        const legalName = String(body.legalName || '').trim();
        if (legalName.length < 3) {
          return res.status(400).json({ error: 'Legal name matching PAN is required.' });
        }
        const settlementMethod = body.settlementMethod === 'UPI' ? 'UPI' : 'BANK';
        if (settlementMethod === 'UPI') {
          if (!body.upiId || !/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(String(body.upiId).trim())) {
            return res.status(400).json({ error: 'Valid UPI ID is required for UPI settlements.' });
          }
        } else {
          if (!body.bankAccountNumber || String(body.bankAccountNumber).trim().length < 8) {
            return res.status(400).json({ error: 'Valid bank account number is required.' });
          }
          if (!body.ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(body.ifscCode).trim().toUpperCase())) {
            return res.status(400).json({ error: 'Valid 11-character IFSC code is required.' });
          }
        }

        const panMasked = `${cleanPan.slice(0, 5)}****${cleanPan.slice(9)}`;
        const { mode } = getRazorpayCredentials();
        const reporterId = String(body.reporterId || caller.uid).trim();
        const account = await razorpayApiRequest(
          'POST',
          '/accounts',
          {
            email: String(body.email || caller.email || '').trim(),
            phone: String(body.phone || '').trim(),
            type: 'route',
            reference_id: reporterId.slice(0, 40),
            legal_business_name: legalName,
            business_type: 'individual',
            contact_name: legalName,
            profile: {
              category: 'media_and_entertainment',
              subcategory: 'news_and_publishing',
              addresses: {
                registered: {
                  street1: 'Independent Correspondent Desk',
                  street2: 'India',
                  city: 'Mumbai',
                  state: 'Maharashtra',
                  postal_code: '400001',
                  country: 'IN',
                },
              },
            },
            legal_info: { pan: cleanPan },
          },
          'v2'
        );

        return res.status(200).json({
          linkedAccountId: account.id,
          status: account.status === 'activated' ? 'VERIFIED' : 'PENDING',
          mode,
          panMasked,
          settlementChannel: settlementMethod,
        });
      }

      // 10. Authoritative Trial & Edition Quota Endpoints
      if (req.method === 'GET' && rawPath === '/api/trial-quota') {
        const entitlement = await resolveEntitlementForCaller(
          caller,
          typeof req.query?.tenantId === 'string' ? req.query.tenantId : undefined
        );
        return res.status(200).json({
          userId: caller.uid,
          isUnlimitedAdmin: caller.isPlatformAdmin,
          hasPaidAccess: entitlement.hasPaidAccess,
          planId: entitlement.planId,
          status: entitlement.status,
          trialEditionsUsed: entitlement.usage.editionsUsed,
          trialEditionsLimit: entitlement.usage.editionsLimit,
          trialEditionsRemaining:
            caller.isPlatformAdmin || entitlement.usage.editionsLimit === -1
              ? null
              : Math.max(0, entitlement.usage.editionsLimit - entitlement.usage.editionsUsed),
          canGenerateTrialEdition:
            caller.isPlatformAdmin ||
            (entitlement.hasPaidAccess &&
              (entitlement.usage.editionsLimit === -1 ||
                entitlement.usage.editionsUsed < entitlement.usage.editionsLimit)),
          trialVideosUsed: entitlement.usage.videosUsed,
          trialVideosLimit: entitlement.usage.videosLimit,
          trialVideosRemaining:
            caller.isPlatformAdmin || entitlement.usage.videosLimit === -1
              ? null
              : Math.max(0, entitlement.usage.videosLimit - entitlement.usage.videosUsed),
          canGenerateTrialVideo:
            caller.isPlatformAdmin ||
            (entitlement.hasPaidAccess &&
              (entitlement.usage.videosLimit === -1 ||
                entitlement.usage.videosUsed < entitlement.usage.videosLimit)),
        });
      }

      if (req.method === 'POST' && rawPath === '/api/trial-quota/consume-video') {
        const guard = await verifyPaidCloudFunctionRequest(req, 'video');
        if (!guard.ok) {
          return res.status(guard.status).json(guard.body);
        }
        if (!guard.caller.isPlatformAdmin) {
          await recordCloudFunctionConsumption(guard.caller.uid, guard.entitlement.tenantId, 'video');
        }
        const updated = await resolveEntitlementForCaller(guard.caller, guard.entitlement.tenantId);
        return res.status(200).json({
          success: true,
          entitlement: updated,
          trial: {
            userId: guard.caller.uid,
            isUnlimitedAdmin: guard.caller.isPlatformAdmin,
            trialVideosUsed: updated.usage.videosUsed,
            trialVideosLimit: updated.usage.videosLimit,
            trialVideosRemaining:
              guard.caller.isPlatformAdmin || updated.usage.videosLimit === -1
                ? null
                : Math.max(0, updated.usage.videosLimit - updated.usage.videosUsed),
            canGenerateTrialVideo:
              guard.caller.isPlatformAdmin ||
              (updated.hasPaidAccess &&
                (updated.usage.videosLimit === -1 || updated.usage.videosUsed < updated.usage.videosLimit)),
          },
        });
      }

      if (req.method === 'GET' && rawPath === '/api/newspaper/generation-quota') {
        const entitlement = await resolveEntitlementForCaller(
          caller,
          typeof req.query?.tenantId === 'string' ? req.query.tenantId : undefined
        );
        const dateKey =
          typeof req.query?.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateKey.trim())
            ? req.query.dateKey.trim()
            : new Date().toISOString().slice(0, 10);
        const withinEditionAllowance =
          entitlement.hasPaidAccess &&
          (entitlement.usage.editionsLimit === -1 ||
            entitlement.usage.editionsUsed < entitlement.usage.editionsLimit);
        return res.status(200).json({
          quotaId: `${caller.uid}_${dateKey}`,
          userId: caller.uid,
          dateKey,
          usedToday: 0,
          dailyLimit: 3,
          remaining: caller.isPlatformAdmin ? null : withinEditionAllowance ? 3 : 0,
          isUnlimitedAdmin: caller.isPlatformAdmin,
          canGenerate: caller.isPlatformAdmin || withinEditionAllowance,
          hasPaidAccess: entitlement.hasPaidAccess,
          entitlement,
        });
      }

      // 11. Platform Admin Control Center Endpoints (Strictly Platform Admin RBAC)
      if (rawPath === '/api/admin/users' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const [subSnap, stateSnap, failSnap, auditSnap] = await Promise.all([
          db.collection('publisherSubscriptions').limit(500).get(),
          db.collection('userAccountStates').limit(500).get(),
          db.collection('operationFailures').limit(300).get(),
          db.collection('adminAuditLogs').limit(200).get(),
        ]);
        const subscriptions = subSnap.docs
          .map((d) => ({ subscriptionId: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        const userStates = stateSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
        const failures = failSnap.docs
          .map((d) => ({ failureId: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        const auditLogs = auditSnap.docs
          .map((d) => {
            const data = d.data() || {};
            return { auditId: d.id, ...data, timestamp: data.timestamp || data.createdAt || '' };
          })
          .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
        return res.status(200).json({ subscriptions, userStates, failures, auditLogs });
      }

      if (rawPath === '/api/admin/overview' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const [subSnap, stateSnap, failSnap, auditSnap] = await Promise.all([
          db.collection('publisherSubscriptions').limit(500).get(),
          db.collection('userAccountStates').limit(500).get(),
          db.collection('operationFailures').limit(300).get(),
          db.collection('adminAuditLogs').limit(200).get(),
        ]);
        const subscriptions = subSnap.docs
          .map((d) => ({ subscriptionId: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        const userStates = stateSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
        const failures = failSnap.docs
          .map((d) => ({ failureId: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        const auditLogs = auditSnap.docs
          .map((d) => {
            const data = d.data() || {};
            return { auditId: d.id, ...data, timestamp: data.timestamp || data.createdAt || '' };
          })
          .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

        let totalManualCreditsInr = 0;
        let totalWalletLiabilityInr = 0;
        let totalGatewayPaidInr = 0;
        let totalVideosRecorded = 0;
        let totalEditionsRecorded = 0;
        for (const s of subscriptions) {
          totalManualCreditsInr += Number(s.manualCreditsInr || 0);
          totalWalletLiabilityInr += Number(s.walletBalanceInr || 0);
          totalGatewayPaidInr += Number(s.amountPaidInr || 0);
          totalVideosRecorded += Number(s.videosUsed || 0);
          totalEditionsRecorded += Number(s.editionsUsed || 0);
        }

        return res.status(200).json({
          totals: {
            subscriptionsCount: subscriptions.length,
            suspendedCount: userStates.filter((u) => u.status === 'suspended').length,
            deletedCount: userStates.filter((u) => u.status === 'deleted').length,
            unresolvedFailuresCount: failures.filter((f) => !f.resolved).length,
            totalFailuresCount: failures.length,
            totalManualCreditsInr,
            totalWalletLiabilityInr,
            totalGatewayPaidInr,
            totalVideosRecorded,
            totalEditionsRecorded,
          },
          subscriptions,
          userStates,
          failures,
          auditLogs,
        });
      }

      const statusMatch = rawPath.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
      if (statusMatch && req.method === 'POST') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const targetUid = decodeURIComponent(statusMatch[1] || '').trim();
        const statusRaw = String(body.status || '').trim().toLowerCase();
        if (!targetUid || !['active', 'suspended', 'deleted'].includes(statusRaw)) {
          return res.status(400).json({ error: 'Valid target uid and status (active, suspended, deleted) are required.' });
        }
        const reason = String(body.reason || '').trim().slice(0, 320);
        if (!reason) {
          return res.status(400).json({ error: 'An audit reason is required for account status changes.' });
        }

        const cleanEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (cleanEmail && PLATFORM_ADMIN_EMAILS.has(cleanEmail) && statusRaw !== 'active') {
          return res.status(400).json({ error: 'Protected platform administrator accounts cannot be suspended or deleted.' });
        }

        const db = getBillingDb();
        const stateRef = db.collection('userAccountStates').doc(sanitizeDocId(targetUid));
        const subDocId = `sub_${sanitizeDocId(targetUid)}`;
        const subRef = db.collection('publisherSubscriptions').doc(subDocId);
        const [prevStateSnap, subSnap] = await Promise.all([stateRef.get(), subRef.get()]);
        const prevState = prevStateSnap.exists ? prevStateSnap.data() : null;
        const existingSub = subSnap.exists ? subSnap.data() : null;

        if (existingSub?.email && PLATFORM_ADMIN_EMAILS.has(String(existingSub.email).toLowerCase()) && statusRaw !== 'active') {
          return res.status(400).json({ error: 'Protected platform administrator accounts cannot be suspended or deleted.' });
        }

        const nowIso = new Date().toISOString();
        const resolvedTenantId =
          (typeof body.tenantId === 'string' && body.tenantId.trim()) ||
          existingSub?.tenantId ||
          prevState?.tenantId ||
          `tenant_${targetUid}`;
        const resolvedEmail = cleanEmail || existingSub?.email || prevState?.email || '';

        const purgeSubscription = Boolean(body.purgeSubscription);
        const isPermanentPurge = statusRaw === 'deleted' && purgeSubscription;
        const nextState = {
          uid: targetUid,
          email: resolvedEmail,
          tenantId: resolvedTenantId,
          status: statusRaw,
          reason,
          updatedBy: caller.email || caller.uid,
          updatedAt: nowIso,
          ...(prevState?.lastLoginAt ? { lastLoginAt: prevState.lastLoginAt } : {}),
          ...(prevState?.lastActivityAt ? { lastActivityAt: prevState.lastActivityAt } : {}),
          ...(statusRaw === 'suspended' ? { suspendedAt: nowIso } : {}),
          ...(statusRaw === 'deleted' ? { deletedAt: nowIso } : {}),
        };

        let updatedSub = existingSub;
        let authDeleted = false;
        if (isPermanentPurge) {
          const deleteQueryMatches = async (collectionName, field, value) => {
            if (!value) return;
            const snap = await db.collection(collectionName).where(field, '==', value).limit(100).get().catch(() => null);
            if (!snap || snap.empty) return;
            await Promise.all(snap.docs.map((d) => d.ref.delete().catch(() => {})));
          };

          await Promise.all([
            stateRef.delete().catch(() => {}),
            subRef.delete().catch(() => {}),
            db.collection('users').doc(sanitizeDocId(targetUid)).delete().catch(() => {}),
            db.collection('persons').doc(`person_${sanitizeDocId(targetUid)}`).delete().catch(() => {}),
            db.collection('tenants').doc(sanitizeDocId(resolvedTenantId)).delete().catch(() => {}),
            deleteQueryMatches('reporterProfiles', 'userId', targetUid),
            deleteQueryMatches('payoutProfiles', 'ownerId', targetUid),
            deleteQueryMatches('notifications', 'recipientUserId', targetUid),
            deleteQueryMatches('youtube_broadcasts', 'createdBy', targetUid),
            deleteQueryMatches('youtube_video_queue', 'userId', targetUid),
            deleteQueryMatches('tenantMembers', 'userId', targetUid),
            deleteQueryMatches('editionPdfQuotas', 'userId', targetUid),
            deleteQueryMatches('operationFailures', 'uid', targetUid),
          ]);
          try {
            await admin.auth().deleteUser(targetUid);
            authDeleted = true;
          } catch (authErr) {
            if (authErr?.code === 'auth/user-not-found') {
              authDeleted = true;
            } else {
              console.warn('[billingApi] Auth user delete warning:', authErr?.message || authErr);
            }
          }
          updatedSub = null;
        } else {
          await stateRef.set(nextState, { merge: true });
          await db
            .collection('users')
            .doc(sanitizeDocId(targetUid))
            .set(
              {
                status: statusRaw,
                ...(statusRaw === 'suspended'
                  ? { suspendedReason: reason, suspendedAt: nowIso }
                  : statusRaw === 'deleted'
                  ? { deletedReason: reason, deletedAt: nowIso }
                  : { suspendedReason: '', deletedReason: '' }),
                updatedAt: nowIso,
              },
              { merge: true }
            )
            .catch(() => {});

          if (existingSub) {
            const nextSubStatus =
              statusRaw === 'suspended'
                ? 'SUSPENDED'
                : statusRaw === 'deleted'
                ? 'CANCELLED'
                : existingSub.planId === 'BASIC'
                ? 'TRIALING'
                : 'ACTIVE';
            updatedSub = {
              ...existingSub,
              status: nextSubStatus,
              reason,
              grantedBy: caller.email || caller.uid,
              updatedAt: nowIso,
            };
            await subRef.set(updatedSub, { merge: true });
          }
        }

        const actionMap = {
          suspended: 'SUSPEND_USER',
          active: 'ACTIVATE_USER',
          deleted: 'DELETE_USER',
        };
        const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db
          .collection('adminAuditLogs')
          .doc(auditId)
          .set({
            auditId,
            actorUid: caller.uid,
            actorEmail: caller.email || caller.uid,
            action: actionMap[statusRaw],
            targetUid,
            targetEmail: isPermanentPurge ? '[permanently_purged]' : resolvedEmail,
            targetTenantId: resolvedTenantId,
            reason,
            metadata: {
              purgeSubscription,
              permanentPurge: isPermanentPurge,
              authDeleted,
              previousStatus: prevState?.status || 'active',
            },
            timestamp: nowIso,
            createdAt: nowIso,
          });

        return res.status(200).json({
          success: true,
          permanentPurge: isPermanentPurge,
          authDeleted,
          state: isPermanentPurge ? null : nextState,
          subscription: updatedSub,
        });
      }

      const planMatch = rawPath.match(/^\/api\/admin\/users\/([^/]+)\/plan$/);
      if (planMatch && req.method === 'POST') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const targetUid = decodeURIComponent(planMatch[1] || '').trim();
        if (!targetUid) {
          return res.status(400).json({ error: 'Target uid is required.' });
        }
        const planId = String(body.planId || 'STANDARD').trim().toUpperCase();
        const billingInterval = String(body.billingInterval || '').toUpperCase() === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
        const statusRaw = String(body.status || (planId === 'BASIC' ? 'TRIALING' : 'ACTIVE')).trim().toUpperCase();
        const status = ['TRIALING', 'CANCELLED', 'SUSPENDED'].includes(statusRaw) ? statusRaw : 'ACTIVE';
        const durationDays = Math.min(1825, Math.max(1, Number(body.durationDays) || (billingInterval === 'ANNUAL' ? 365 : 30)));
        const walletBalanceInr =
          body.walletBalanceInr !== undefined && body.walletBalanceInr !== ''
            ? Math.max(0, Number(body.walletBalanceInr) || 0)
            : undefined;
        const resetUsage = Boolean(body.resetUsage);
        const reason = String(body.reason || 'Manual plan upgrade by Platform Admin').trim().slice(0, 320);

        const db = getBillingDb();
        const subDocId = `sub_${sanitizeDocId(targetUid)}`;
        const subRef = db.collection('publisherSubscriptions').doc(subDocId);
        const existingSnap = await subRef.get();
        const existing = existingSnap.exists ? existingSnap.data() : null;
        const now = new Date();
        const nowIso = now.toISOString();
        const periodEnd = new Date(now.getTime() + durationDays * 86400 * 1000);
        const targetTenantId =
          (typeof body.tenantId === 'string' && body.tenantId.trim()) ||
          existing?.tenantId ||
          `tenant_${targetUid}`;
        const targetEmail =
          (typeof body.email === 'string' && body.email.trim().toLowerCase()) ||
          existing?.email ||
          '';

        const record = {
          subscriptionId: subDocId,
          uid: targetUid,
          tenantId: targetTenantId,
          email: targetEmail,
          planId,
          billingInterval,
          status,
          source: 'ADMIN_GRANT',
          provider: 'ADMIN',
          price: Number(COMMERCIAL_PLAN_CATALOG[planId]?.price || 0),
          amountPaidInr: Number(existing?.amountPaidInr || 0),
          walletBalanceInr:
            typeof walletBalanceInr === 'number'
              ? walletBalanceInr
              : planId === 'PAY_AS_YOU_GO'
              ? Math.max(499, Number(existing?.walletBalanceInr || 0))
              : Number(existing?.walletBalanceInr || 0),
          currentPeriodStart: nowIso,
          currentPeriodEnd: periodEnd.toISOString(),
          editionsUsed: resetUsage ? 0 : Number(existing?.editionsUsed || 0),
          videosUsed: resetUsage ? 0 : Number(existing?.videosUsed || 0),
          deskOpsUsed: resetUsage ? 0 : Number(existing?.deskOpsUsed || 0),
          bonusEditions: Number(existing?.bonusEditions || 0),
          bonusVideos: Number(existing?.bonusVideos || 0),
          bonusDeskOps: Number(existing?.bonusDeskOps || 0),
          manualCreditsInr: Number(existing?.manualCreditsInr || 0),
          hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? (planId === 'BASIC'),
          reason,
          grantedBy: caller.email || caller.uid,
          updatedAt: nowIso,
        };
        await subRef.set(record, { merge: true });

        if (status === 'ACTIVE' || status === 'TRIALING') {
          await db
            .collection('userAccountStates')
            .doc(sanitizeDocId(targetUid))
            .set({ uid: targetUid, email: targetEmail, tenantId: targetTenantId, status: 'active', updatedAt: nowIso }, { merge: true })
            .catch(() => {});
        }

        const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db.collection('adminAuditLogs').doc(auditId).set({
          auditId,
          actorUid: caller.uid,
          actorEmail: caller.email || caller.uid,
          action: 'UPGRADE_PLAN',
          targetUid,
          targetEmail,
          targetTenantId,
          reason,
          metadata: { previousPlanId: existing?.planId || 'NONE', newPlanId: planId, status, durationDays, resetUsage },
          timestamp: nowIso,
          createdAt: nowIso,
        });

        return res.status(200).json({ success: true, subscription: record });
      }

      const creditsMatch = rawPath.match(/^\/api\/admin\/users\/([^/]+)\/credits$/);
      if (creditsMatch && req.method === 'POST') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const targetUid = decodeURIComponent(creditsMatch[1] || '').trim();
        if (!targetUid) {
          return res.status(400).json({ error: 'Target uid is required.' });
        }
        const reason = String(body.reason || '').trim().slice(0, 320);
        if (!reason) {
          return res.status(400).json({ error: 'A clear reason or dispute note is required when issuing manual credits.' });
        }

        const walletDelta = Math.max(0, Math.round(Number(body.walletDeltaInr || 0)));
        const edDelta = Math.max(0, Math.round(Number(body.bonusEditionsDelta || 0)));
        const vidDelta = Math.max(0, Math.round(Number(body.bonusVideosDelta || 0)));
        const deskDelta = Math.max(0, Math.round(Number(body.bonusDeskOpsDelta || 0)));
        if (walletDelta === 0 && edDelta === 0 && vidDelta === 0 && deskDelta === 0) {
          return res.status(400).json({ error: 'Specify at least one positive credit amount (Wallet INR, Editions, Videos, or Editorial Ops).' });
        }

        const db = getBillingDb();
        const subDocId = `sub_${sanitizeDocId(targetUid)}`;
        const subRef = db.collection('publisherSubscriptions').doc(subDocId);
        const existingSnap = await subRef.get();
        const existing = existingSnap.exists ? existingSnap.data() : null;
        const now = new Date();
        const nowIso = now.toISOString();
        const end1Yr = new Date(now);
        end1Yr.setFullYear(now.getFullYear() + 1);
        const end30d = new Date(now.getTime() + 30 * 86400 * 1000);
        const existingEndMs = existing?.currentPeriodEnd ? new Date(existing.currentPeriodEnd).getTime() : 0;
        const isExpiredOrMissing = !existing || existingEndMs <= now.getTime();

        let nextPlanId = existing?.planId || (walletDelta > 0 ? 'PAY_AS_YOU_GO' : 'BASIC');
        let nextStatus = existing?.status || (walletDelta > 0 ? 'ACTIVE' : 'TRIALING');
        let nextPeriodEnd = existing?.currentPeriodEnd || (walletDelta > 0 ? end1Yr.toISOString() : end30d.toISOString());
        if (walletDelta > 0 && (nextPlanId === 'BASIC' || nextStatus !== 'ACTIVE' || isExpiredOrMissing)) {
          if (nextPlanId === 'BASIC' || nextPlanId === 'PAY_AS_YOU_GO') nextPlanId = 'PAY_AS_YOU_GO';
          nextStatus = 'ACTIVE';
          nextPeriodEnd = end1Yr.toISOString();
        } else if ((edDelta > 0 || vidDelta > 0 || deskDelta > 0) && (nextStatus === 'EXPIRED' || isExpiredOrMissing)) {
          nextStatus = nextPlanId === 'BASIC' ? 'TRIALING' : 'ACTIVE';
          nextPeriodEnd = end30d.toISOString();
        }

        const targetTenantId =
          (typeof body.tenantId === 'string' && body.tenantId.trim()) ||
          existing?.tenantId ||
          `tenant_${targetUid}`;
        const targetEmail =
          (typeof body.email === 'string' && body.email.trim().toLowerCase()) ||
          existing?.email ||
          '';

        const record = {
          subscriptionId: subDocId,
          uid: targetUid,
          tenantId: targetTenantId,
          email: targetEmail,
          planId: nextPlanId,
          billingInterval: existing?.billingInterval || 'MONTHLY',
          status: nextStatus,
          source: existing?.source || 'ADMIN_GRANT',
          amountPaidInr: Number(existing?.amountPaidInr || 0),
          walletBalanceInr: Number(existing?.walletBalanceInr || 0) + walletDelta,
          currentPeriodStart: existing?.currentPeriodStart || nowIso,
          currentPeriodEnd: nextPeriodEnd,
          editionsUsed: Number(existing?.editionsUsed || 0),
          videosUsed: Number(existing?.videosUsed || 0),
          deskOpsUsed: Number(existing?.deskOpsUsed || 0),
          bonusEditions: Number(existing?.bonusEditions || 0) + edDelta,
          bonusVideos: Number(existing?.bonusVideos || 0) + vidDelta,
          bonusDeskOps: Number(existing?.bonusDeskOps || 0) + deskDelta,
          manualCreditsInr: Number(existing?.manualCreditsInr || 0) + walletDelta,
          hasUsedFreeTrial: existing?.hasUsedFreeTrial ?? (nextPlanId === 'BASIC'),
          reason,
          grantedBy: caller.email || caller.uid,
          updatedAt: nowIso,
        };
        await subRef.set(record, { merge: true });

        const disputeRef = typeof body.disputeRef === 'string' ? body.disputeRef.trim().slice(0, 120) : '';
        const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db.collection('adminAuditLogs').doc(auditId).set({
          auditId,
          actorUid: caller.uid,
          actorEmail: caller.email || caller.uid,
          action: 'ADD_CREDITS',
          targetUid,
          targetEmail,
          targetTenantId,
          reason,
          disputeRef,
          metadata: {
            walletDeltaInr: walletDelta,
            bonusEditionsDelta: edDelta,
            bonusVideosDelta: vidDelta,
            bonusDeskOpsDelta: deskDelta,
            newWalletBalanceInr: record.walletBalanceInr,
            resultingPlanId: record.planId,
          },
          timestamp: nowIso,
          createdAt: nowIso,
        });

        return res.status(200).json({ success: true, subscription: record });
      }

      if (rawPath === '/api/admin/failures' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const snap = await db.collection('operationFailures').limit(500).get();
        const failures = snap.docs
          .map((d) => ({ failureId: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        return res.status(200).json({ failures });
      }

      const failResolveMatch = rawPath.match(/^\/api\/admin\/failures\/([^/]+)\/resolve$/);
      if (failResolveMatch && req.method === 'POST') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const failureId = decodeURIComponent(failResolveMatch[1] || '').trim();
        const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 240) : 'Resolved by Platform Admin';
        const db = getBillingDb();
        const ref = db.collection('operationFailures').doc(sanitizeDocId(failureId));
        const snap = await ref.get();
        const nowIso = new Date().toISOString();
        if (!snap.exists) {
          return res.status(404).json({ error: 'Failure record not found.' });
        }
        const updated = {
          ...snap.data(),
          failureId,
          resolved: true,
          resolvedBy: caller.email || caller.uid,
          resolvedAt: nowIso,
          resolutionNote: note,
        };
        await ref.set(updated, { merge: true });
        const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await db.collection('adminAuditLogs').doc(auditId).set({
          auditId,
          actorUid: caller.uid,
          actorEmail: caller.email || caller.uid,
          action: 'RESOLVE_FAILURE',
          targetUid: updated.uid || '',
          targetEmail: updated.email || '',
          targetTenantId: updated.tenantId || '',
          reason: note,
          metadata: { failureId, category: updated.category, operation: updated.operation },
          timestamp: nowIso,
          createdAt: nowIso,
        });
        return res.status(200).json({ success: true, failure: updated });
      }

      if (rawPath === '/api/admin/audit-logs' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const snap = await db.collection('adminAuditLogs').limit(300).get();
        const auditLogs = snap.docs
          .map((d) => {
            const data = d.data() || {};
            return { auditId: d.id, ...data, timestamp: data.timestamp || data.createdAt || '' };
          })
          .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
        return res.status(200).json({ auditLogs });
      }

      // Admin Promo Coupons CRUD
      if (rawPath === '/api/admin/coupons' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const [cpnSnap, rdmSnap] = await Promise.all([
          db.collection('promoCoupons').limit(300).get(),
          db.collection('couponRedemptions').limit(400).get(),
        ]);
        const coupons = cpnSnap.docs
          .map((d) => ({ couponId: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        const redemptions = rdmSnap.docs
          .map((d) => ({ redemptionId: d.id, ...d.data() }))
          .sort((a, b) => String(b.redeemedAt || '').localeCompare(String(a.redeemedAt || '')));
        return res.status(200).json({ coupons, redemptions });
      }

      if (rawPath === '/api/admin/coupons' && req.method === 'POST') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const code = String(body.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) {
          return res.status(400).json({
            error: 'Coupon code must be 3 to 32 characters using uppercase letters, digits, hyphens, or underscores.',
          });
        }
        const type = body.type === 'SPECIAL_SINGLE_USE' ? 'SPECIAL_SINGLE_USE' : 'CAMPAIGN_MULTI_USER';
        const discountMode = body.discountMode === 'FIXED_INR' ? 'FIXED_INR' : 'PERCENT';
        const discountValue = Number(body.discountValue);
        if (!Number.isFinite(discountValue) || discountValue <= 0) {
          return res.status(400).json({ error: 'Discount value must be greater than zero.' });
        }
        if (discountMode === 'PERCENT' && (discountValue < 1 || discountValue > 100)) {
          return res.status(400).json({ error: 'Percentage discount must be between 1% and 100%.' });
        }
        if (discountMode === 'FIXED_INR' && discountValue > 250000) {
          return res.status(400).json({ error: 'Fixed INR discount cannot exceed ₹2,50,000.' });
        }

        const db = getBillingDb();
        const existingCodeSnap = await db.collection('promoCoupons').where('code', '==', code).limit(1).get();
        if (!existingCodeSnap.empty) {
          return res.status(400).json({ error: `Coupon code "${code}" already exists. Choose a unique code.` });
        }

        const targetAudience = ['INACTIVE_USERS', 'FIRST_PAID_ONLY', 'SPECIFIC_EMAIL'].includes(body.targetAudience)
          ? body.targetAudience
          : 'ALL_USERS';
        const targetEmail = typeof body.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : '';
        if (targetAudience === 'SPECIFIC_EMAIL' && (!targetEmail || !targetEmail.includes('@'))) {
          return res.status(400).json({ error: 'A valid target user email is required for single-user locked coupons.' });
        }
        const applicableScope = ['SUBSCRIPTION_UPGRADE', 'ADDON_PACK', 'WALLET_TOPUP'].includes(body.applicableScope)
          ? body.applicableScope
          : 'ALL';

        const now = new Date();
        const nowIso = now.toISOString();
        const validityMonths = Math.min(24, Math.max(1, Math.round(Number(body.validityMonths) || 3)));
        const exp = new Date(now);
        exp.setMonth(exp.getMonth() + validityMonths);
        const expiresAt =
          typeof body.expiresAt === 'string' && !Number.isNaN(new Date(body.expiresAt).getTime())
            ? new Date(body.expiresAt).toISOString()
            : exp.toISOString();

        const couponId = `cpn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const maxGlobalRedemptions =
          type === 'SPECIAL_SINGLE_USE'
            ? 1
            : body.maxGlobalRedemptions && Number(body.maxGlobalRedemptions) >= 2
            ? Math.round(Number(body.maxGlobalRedemptions))
            : null;

        const record = {
          couponId,
          code,
          type,
          discountMode,
          discountValue: Math.round(discountValue),
          ...(body.maxDiscountInr && Number(body.maxDiscountInr) > 0
            ? { maxDiscountInr: Math.round(Number(body.maxDiscountInr)) }
            : {}),
          ...(body.minOrderInr && Number(body.minOrderInr) > 0
            ? { minOrderInr: Math.round(Number(body.minOrderInr)) }
            : {}),
          applicableScope,
          targetAudience,
          ...(targetEmail ? { targetEmail } : {}),
          ...(targetAudience === 'INACTIVE_USERS'
            ? { inactivityDaysThreshold: Math.min(90, Math.max(3, Math.round(Number(body.inactivityDaysThreshold) || 14))) }
            : {}),
          validityMonths,
          validFrom: nowIso,
          expiresAt,
          maxGlobalRedemptions,
          maxRedemptionsPerUser: 1,
          redemptionCount: 0,
          redeemedByUids: [],
          redeemedByEmails: [],
          totalDiscountGivenInr: 0,
          status: 'ACTIVE',
          ...(typeof body.description === 'string' && body.description.trim()
            ? { description: body.description.trim().slice(0, 200) }
            : {}),
          createdByUid: caller.uid,
          createdByEmail: caller.email || caller.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await db.collection('promoCoupons').doc(couponId).set(record);
        return res.status(201).json({ success: true, coupon: record });
      }

      const couponIdMatch = rawPath.match(/^\/api\/admin\/coupons\/([^/]+)$/);
      if (couponIdMatch && req.method === 'PATCH') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const couponId = decodeURIComponent(couponIdMatch[1] || '').trim();
        const db = getBillingDb();
        const ref = db.collection('promoCoupons').doc(sanitizeDocId(couponId));
        const snap = await ref.get();
        if (!snap.exists) {
          return res.status(404).json({ error: 'Coupon not found.' });
        }
        const coupon = snap.data();
        if (
          coupon.status === 'EXHAUSTED' ||
          (coupon.maxGlobalRedemptions !== null && coupon.redemptionCount >= coupon.maxGlobalRedemptions)
        ) {
          return res.status(400).json({ error: 'Single-use or exhausted coupons cannot be reactivated after redemption.' });
        }
        const nextStatus = body.enabled ? 'ACTIVE' : 'DISABLED';
        const nowIso = new Date().toISOString();
        const updated = { ...coupon, status: nextStatus, updatedAt: nowIso };
        await ref.set({ status: nextStatus, updatedAt: nowIso }, { merge: true });
        return res.status(200).json({ success: true, coupon: updated });
      }

      if (couponIdMatch && req.method === 'DELETE') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const couponId = decodeURIComponent(couponIdMatch[1] || '').trim();
        const db = getBillingDb();
        const ref = db.collection('promoCoupons').doc(sanitizeDocId(couponId));
        const snap = await ref.get();
        if (!snap.exists) {
          return res.status(404).json({ error: 'Coupon not found.' });
        }
        const coupon = snap.data();
        if (Number(coupon.redemptionCount || 0) > 0) {
          return res.status(400).json({ error: 'Redeemed coupons cannot be deleted for financial audit integrity.' });
        }
        await ref.delete();
        return res.status(200).json({ success: true, deletedCode: coupon.code });
      }

      // 12. Publisher Coupon Validation & 100% Free Redemption Endpoints
      if (rawPath === '/api/coupons/validate' && req.method === 'POST') {
        const normalizedCode = String(body.code || '').trim().toUpperCase();
        if (!normalizedCode) {
          return res.status(400).json({ valid: false, error: 'Please enter a coupon code.' });
        }
        const db = getBillingDb();
        const snap = await db.collection('promoCoupons').where('code', '==', normalizedCode).limit(1).get();
        if (snap.empty) {
          return res.status(400).json({ valid: false, error: 'Invalid coupon code. Please verify the code and try again.' });
        }
        const coupon = snap.docs[0].data();
        if (
          coupon.status === 'EXHAUSTED' ||
          (coupon.maxGlobalRedemptions !== null && Number(coupon.redemptionCount || 0) >= coupon.maxGlobalRedemptions)
        ) {
          return res.status(400).json({
            valid: false,
            error:
              coupon.type === 'SPECIAL_SINGLE_USE'
                ? 'This special single-use coupon code has already been redeemed and is permanently inactive.'
                : 'This promotional campaign code has reached its maximum redemption limit.',
          });
        }
        if (coupon.status === 'DISABLED') {
          return res.status(400).json({ valid: false, error: 'This coupon code is currently disabled.' });
        }
        const nowMs = Date.now();
        if (nowMs < new Date(coupon.validFrom).getTime()) {
          return res.status(400).json({ valid: false, error: 'This coupon code is not active yet.' });
        }
        if (nowMs > new Date(coupon.expiresAt).getTime()) {
          return res.status(400).json({ valid: false, error: 'This coupon code has expired.' });
        }
        const callerEmail = String(caller.email || '').trim().toLowerCase();
        const redeemedUids = Array.isArray(coupon.redeemedByUids) ? coupon.redeemedByUids : [];
        const redeemedEmails = Array.isArray(coupon.redeemedByEmails) ? coupon.redeemedByEmails : [];
        if (redeemedUids.includes(caller.uid) || (callerEmail && redeemedEmails.includes(callerEmail))) {
          return res.status(400).json({
            valid: false,
            error: 'You have already redeemed this coupon code. Each coupon works only once per account.',
          });
        }
        const rawPurpose = String(body.purpose || 'SUBSCRIPTION_UPGRADE').toUpperCase();
        const purpose = ['ADDON_PACK', 'WALLET_TOPUP'].includes(rawPurpose) ? rawPurpose : 'SUBSCRIPTION_UPGRADE';
        if (coupon.applicableScope !== 'ALL' && coupon.applicableScope !== purpose) {
          return res.status(400).json({ valid: false, error: `Coupon "${coupon.code}" is not valid for this purchase type.` });
        }
        if (coupon.targetAudience === 'SPECIFIC_EMAIL' && callerEmail !== String(coupon.targetEmail || '').toLowerCase()) {
          return res.status(400).json({ valid: false, error: 'This special coupon code is assigned to a different publisher account.' });
        }
        const base = calculateAuthoritativeCheckoutAmount({
          purpose,
          planId: typeof body.planId === 'string' ? body.planId : undefined,
          billingInterval: typeof body.billingInterval === 'string' ? body.billingInterval : undefined,
          packId: typeof body.packId === 'string' ? body.packId : undefined,
          requestedAmountInr: typeof body.amountInr === 'number' ? body.amountInr : undefined,
        });
        if (coupon.minOrderInr && base.subtotalInr < coupon.minOrderInr) {
          return res.status(400).json({
            valid: false,
            error: `Minimum order subtotal of ₹${Number(coupon.minOrderInr).toLocaleString('en-IN')} is required to use "${coupon.code}".`,
          });
        }
        let rawDiscount =
          coupon.discountMode === 'PERCENT'
            ? Math.round((base.subtotalInr * Number(coupon.discountValue)) / 100)
            : Math.round(Number(coupon.discountValue));
        if (coupon.discountMode === 'PERCENT' && coupon.maxDiscountInr && coupon.maxDiscountInr > 0) {
          rawDiscount = Math.min(rawDiscount, Number(coupon.maxDiscountInr));
        }
        const discountInr = Math.min(base.subtotalInr, Math.max(0, rawDiscount));
        const discountedSubtotalInr = Math.max(0, base.subtotalInr - discountInr);
        const totalInr = discountedSubtotalInr === 0 ? 0 : Math.round(discountedSubtotalInr * (1 + GST_RATE));
        const gstInr = totalInr - discountedSubtotalInr;

        return res.status(200).json({
          valid: true,
          quote: {
            coupon: {
              couponId: coupon.couponId,
              code: coupon.code,
              type: coupon.type,
              discountMode: coupon.discountMode,
              discountValue: coupon.discountValue,
              description: coupon.description,
              expiresAt: coupon.expiresAt,
            },
            originalSubtotalInr: base.subtotalInr,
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
          },
        });
      }

      if (rawPath === '/api/coupons/redeem-free' && req.method === 'POST') {
        const normalizedCode = String(body.code || '').trim().toUpperCase();
        const tenantId =
          typeof body.tenantId === 'string' && body.tenantId.trim()
            ? body.tenantId.trim().slice(0, 128)
            : `tenant_${caller.uid}`;
        const rawPurpose = String(body.purpose || 'SUBSCRIPTION_UPGRADE').toUpperCase();
        const purpose = ['ADDON_PACK', 'WALLET_TOPUP'].includes(rawPurpose) ? rawPurpose : 'SUBSCRIPTION_UPGRADE';
        const db = getBillingDb();
        const snap = await db.collection('promoCoupons').where('code', '==', normalizedCode).limit(1).get();
        if (snap.empty) {
          return res.status(400).json({ success: false, error: 'Invalid coupon code.' });
        }
        const couponRef = snap.docs[0].ref;
        const base = calculateAuthoritativeCheckoutAmount({
          purpose,
          planId: typeof body.planId === 'string' ? body.planId : undefined,
          billingInterval: typeof body.billingInterval === 'string' ? body.billingInterval : undefined,
          packId: typeof body.packId === 'string' ? body.packId : undefined,
          requestedAmountInr: typeof body.amountInr === 'number' ? body.amountInr : undefined,
        });

        const txResult = await db.runTransaction(async (tx) => {
          const cSnap = await tx.get(couponRef);
          const coupon = cSnap.data();
          if (!coupon || coupon.status === 'EXHAUSTED' || coupon.status === 'DISABLED') {
            throw new Error('Coupon is inactive or already exhausted.');
          }
          const callerEmail = String(caller.email || '').trim().toLowerCase();
          const redeemedUids = Array.isArray(coupon.redeemedByUids) ? coupon.redeemedByUids : [];
          const redeemedEmails = Array.isArray(coupon.redeemedByEmails) ? coupon.redeemedByEmails : [];
          if (redeemedUids.includes(caller.uid) || (callerEmail && redeemedEmails.includes(callerEmail))) {
            throw new Error('You have already redeemed this coupon code.');
          }
          if (coupon.maxGlobalRedemptions !== null && Number(coupon.redemptionCount || 0) >= coupon.maxGlobalRedemptions) {
            throw new Error('This coupon has reached its maximum redemption limit.');
          }
          let rawDiscount =
            coupon.discountMode === 'PERCENT'
              ? Math.round((base.subtotalInr * Number(coupon.discountValue)) / 100)
              : Math.round(Number(coupon.discountValue));
          if (coupon.discountMode === 'PERCENT' && coupon.maxDiscountInr && coupon.maxDiscountInr > 0) {
            rawDiscount = Math.min(rawDiscount, Number(coupon.maxDiscountInr));
          }
          const discountInr = Math.min(base.subtotalInr, Math.max(0, rawDiscount));
          const discountedSubtotalInr = Math.max(0, base.subtotalInr - discountInr);
          if (discountedSubtotalInr > 0) {
            throw new Error('This coupon does not cover 100% of the order amount.');
          }

          const nowIso = new Date().toISOString();
          const nextCount = Number(coupon.redemptionCount || 0) + 1;
          const nextExhausted =
            coupon.type === 'SPECIAL_SINGLE_USE' ||
            (coupon.maxGlobalRedemptions !== null && nextCount >= coupon.maxGlobalRedemptions);
          tx.set(
            couponRef,
            {
              redemptionCount: nextCount,
              redeemedByUids: [...redeemedUids, caller.uid],
              redeemedByEmails: callerEmail ? [...redeemedEmails, callerEmail] : redeemedEmails,
              totalDiscountGivenInr: Number(coupon.totalDiscountGivenInr || 0) + discountInr,
              status: nextExhausted ? 'EXHAUSTED' : coupon.status,
              ...(nextExhausted ? { exhaustedAt: nowIso, exhaustedByUid: caller.uid, exhaustedByEmail: callerEmail } : {}),
              updatedAt: nowIso,
            },
            { merge: true }
          );

          const redemptionId = `rdm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const redemption = {
            redemptionId,
            couponId: coupon.couponId,
            code: coupon.code,
            couponType: coupon.type,
            uid: caller.uid,
            tenantId,
            email: callerEmail,
            purpose,
            originalSubtotalInr: base.subtotalInr,
            discountInr,
            discountedSubtotalInr: 0,
            gstInr: 0,
            finalTotalInr: 0,
            redeemedAt: nowIso,
          };
          tx.set(db.collection('couponRedemptions').doc(redemptionId), redemption);

          return { coupon, discountInr, redemption };
        });

        const subscription = await activateSubscriptionFromVerifiedPayment({
          orderId: `free_cpn_${Date.now()}`,
          paymentId: `coupon_${txResult.coupon.code}`,
          uid: caller.uid,
          tenantId,
          email: caller.email,
          paidAmountPaise: 0,
          source: 'COUPON_100_OFF',
          fallbackPlanId: base.resolvedPlanId,
          fallbackBillingInterval: base.resolvedInterval,
        });
        const entitlement = await resolveEntitlementForCaller(caller, tenantId);
        return res.status(200).json({
          success: true,
          quote: {
            coupon: {
              couponId: txResult.coupon.couponId,
              code: txResult.coupon.code,
              type: txResult.coupon.type,
              discountMode: txResult.coupon.discountMode,
              discountValue: txResult.coupon.discountValue,
            },
            originalSubtotalInr: base.subtotalInr,
            discountInr: txResult.discountInr,
            discountedSubtotalInr: 0,
            gstInr: 0,
            totalInr: 0,
            amountPaise: 0,
            isFreeFullDiscount: true,
          },
          subscription,
          redemption: txResult.redemption,
          entitlement,
        });
      }

      // 13. Authenticated Telemetry & Session Heartbeat Hooks
      if (rawPath === '/api/telemetry/failure' && req.method === 'POST') {
        const rawCat = String(body.category || 'VIDEO').toUpperCase();
        const category = ['EDITION', 'PAYMENT', 'STUDIO'].includes(rawCat) ? rawCat : 'VIDEO';
        const failureId = `fail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const rec = {
          failureId,
          uid: caller.uid,
          tenantId:
            typeof body.tenantId === 'string' && body.tenantId.trim()
              ? body.tenantId.trim().slice(0, 128)
              : `tenant_${caller.uid}`,
          email: caller.email || '',
          category,
          operation: String(body.operation || 'CLIENT_OPERATION').slice(0, 120),
          ...(typeof body.entityId === 'string' ? { entityId: body.entityId.slice(0, 160) } : {}),
          ...(typeof body.title === 'string' ? { title: body.title.slice(0, 220) } : {}),
          errorMessage: String(body.errorMessage || 'Operation failed').slice(0, 600),
          ...(typeof body.errorCode === 'string' ? { errorCode: body.errorCode.slice(0, 80) } : {}),
          severity: body.severity === 'warning' ? 'warning' : 'critical',
          resolved: false,
          createdAt: new Date().toISOString(),
        };
        const db = getBillingDb();
        await db.collection('operationFailures').doc(failureId).set(rec);
        return res.status(200).json({ ok: true, failureId });
      }

      if (rawPath === '/api/user/heartbeat' && req.method === 'POST') {
        const tenantId =
          typeof body.tenantId === 'string' && body.tenantId.trim()
            ? body.tenantId.trim().slice(0, 128)
            : `tenant_${caller.uid}`;
        const activityType = body.type === 'LOGIN' ? 'LOGIN' : 'HEARTBEAT';
        const nowIso = new Date().toISOString();
        const db = getBillingDb();
        await db
          .collection('userAccountStates')
          .doc(sanitizeDocId(caller.uid))
          .set(
            {
              uid: caller.uid,
              email: caller.email || '',
              tenantId,
              lastActivityAt: nowIso,
              lastActivityType: activityType,
              ...(activityType === 'LOGIN' ? { lastLoginAt: nowIso } : {}),
              updatedAt: nowIso,
            },
            { merge: true }
          )
          .catch(() => {});
        return res.status(200).json({ ok: true });
      }

      if (rawPath === '/api/account/delete' && req.method === 'POST') {
        const db = getBillingDb();
        const safeUid = sanitizeDocId(caller.uid);
        const failSnap = await db.collection('operationFailures').where('uid', '==', caller.uid).limit(100).get().catch(() => null);
        const quotaSnap = await db.collection('editionPdfQuotas').where('userId', '==', caller.uid).limit(50).get().catch(() => null);
        await Promise.all([
          db.collection('userAccountStates').doc(safeUid).delete().catch(() => {}),
          db.collection('publisherSubscriptions').doc(`sub_${safeUid}`).delete().catch(() => {}),
          ...(failSnap ? failSnap.docs.map((d) => d.ref.delete().catch(() => {})) : []),
          ...(quotaSnap ? quotaSnap.docs.map((d) => d.ref.delete().catch(() => {})) : []),
        ]);
        return res.status(200).json({ success: true });
      }

      // 14. Opt-In Marketing Contacts & Consent Management
      const buildContactId = (email) =>
        `mc_${crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 28)}`;

      if (rawPath === '/api/marketing/status' && req.method === 'GET') {
        const cleanEmail = String(caller.email || '').trim().toLowerCase();
        if (!cleanEmail) {
          return res.status(200).json({ email: '', subscribed: false, contact: null });
        }
        const db = getBillingDb();
        const snap = await db.collection('marketingContacts').doc(buildContactId(cleanEmail)).get();
        const contact = snap.exists ? snap.data() : null;
        return res.status(200).json({
          email: cleanEmail,
          subscribed: Boolean(contact?.consentGranted),
          contact,
        });
      }

      if (rawPath === '/api/marketing/opt-in' && req.method === 'POST') {
        const requestedEmail = String(body.email || caller.email || '').trim().toLowerCase();
        if (!requestedEmail || !requestedEmail.includes('@')) {
          return res.status(400).json({ error: 'Valid email address is required.' });
        }
        if (caller.email && requestedEmail !== caller.email && !caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'You can only manage marketing preferences for your own email address.' });
        }
        const allowedSources = new Set([
          'signup',
          'google_onboarding',
          'user_portal',
          'account_deletion_opt_in',
          'admin_import',
        ]);
        const rawSource = String(body.consentSource || 'user_portal');
        const consentSource = allowedSources.has(rawSource) ? rawSource : 'user_portal';
        const consentGranted = body.consentGranted !== false;
        const contactId = buildContactId(requestedEmail);
        const nowIso = new Date().toISOString();
        const db = getBillingDb();
        const docRef = db.collection('marketingContacts').doc(contactId);
        const prevSnap = await docRef.get();
        const prev = prevSnap.exists ? prevSnap.data() : null;
        const contact = {
          contactId,
          email: requestedEmail,
          consentGranted,
          consentSource,
          consentTextVersion:
            typeof body.consentTextVersion === 'string' && body.consentTextVersion.trim()
              ? body.consentTextVersion.trim().slice(0, 64)
              : 'YouPress-Marketing-OptIn-v1.0',
          consentedAt: consentGranted ? nowIso : prev?.consentedAt || nowIso,
          ...(consentGranted ? {} : { unsubscribedAt: nowIso }),
          updatedAt: nowIso,
        };
        await docRef.set(contact);
        return res.status(200).json({ success: true, contact });
      }

      if (rawPath === '/api/marketing/unsubscribe' && req.method === 'POST') {
        const cleanEmail = String(caller.email || '').trim().toLowerCase();
        if (!cleanEmail) {
          return res.status(400).json({ error: 'Authenticated email is required.' });
        }
        const contactId = buildContactId(cleanEmail);
        const nowIso = new Date().toISOString();
        const db = getBillingDb();
        const docRef = db.collection('marketingContacts').doc(contactId);
        const prevSnap = await docRef.get();
        const prev = prevSnap.exists ? prevSnap.data() : null;
        const contact = {
          contactId,
          email: cleanEmail,
          consentGranted: false,
          consentSource: prev?.consentSource || 'user_portal',
          consentTextVersion: prev?.consentTextVersion || 'YouPress-Marketing-OptIn-v1.0',
          consentedAt: prev?.consentedAt || nowIso,
          unsubscribedAt: nowIso,
          updatedAt: nowIso,
        };
        await docRef.set(contact);
        return res.status(200).json({ success: true, contact });
      }

      if (rawPath === '/api/admin/marketing-contacts' && req.method === 'GET') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const db = getBillingDb();
        const snap = await db.collection('marketingContacts').limit(1000).get();
        const contacts = snap.docs
          .map((d) => ({ contactId: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        return res.status(200).json({ contacts });
      }

      const deleteMarketingMatch = rawPath.match(/^\/api\/admin\/marketing-contacts\/([^/]+)$/);
      if (deleteMarketingMatch && req.method === 'DELETE') {
        if (!caller.isPlatformAdmin) {
          return res.status(403).json({ error: 'Platform Administrator access required.' });
        }
        const targetId = decodeURIComponent(deleteMarketingMatch[1] || '').trim();
        if (!targetId) {
          return res.status(400).json({ error: 'Contact ID is required.' });
        }
        const db = getBillingDb();
        await db.collection('marketingContacts').doc(sanitizeDocId(targetId)).delete();
        return res.status(200).json({ success: true, deleted: true });
      }

      return res.status(404).json({ error: `Unknown billing endpoint: ${req.method} ${rawPath}` });
    } catch (err) {
      const status = Number(err?.statusCode) || 500;
      console.error('[billingApi] Error:', err?.message || err);
      return res.status(status).json({
        success: false,
        error: err?.message || 'Internal billing gateway error.',
      });
    }
  }
);

module.exports = {
  billingApi,
  verifyPaidCloudFunctionRequest,
  recordCloudFunctionConsumption,
  resolveEntitlementForCaller,
  calculateAuthoritativeCheckoutAmount,
  verifyCallerIdentity,
  getBillingDb,
};
