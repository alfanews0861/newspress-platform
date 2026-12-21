/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Client-Side Razorpay Standard Web Checkout & UPI Helper
 * Loads Razorpay Checkout.js, creates server-signed orders via /api/create-order,
 * supports UPI (GPay, PhonePe, Paytm, BHIM), cards, netbanking & wallets,
 * and verifies HMAC-SHA256 payment signatures via /api/verify-payment.
 */

import { authFetch } from '../../utils/authFetch';
import { AffiliateService } from '../affiliateService';

export interface RazorpayClientConfig {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured' | 'sandbox';
  keyId: string | null;
  upiEnabled: boolean;
  upiFlow: string;
  supportedMethods: string[];
}

export interface RazorpayCheckoutRequest {
  amountInr: number;
  currency?: string;
  receipt?: string;
  tenantId: string;
  purpose: 'MARKETPLACE_PURCHASE' | 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP' | 'GENERAL';
  planId?: string;
  billingInterval?: 'MONTHLY' | 'ANNUAL';
  packId?: string;
  couponCode?: string;
  description: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  preferUpi?: boolean;
  upiVpa?: string;
  notes?: Record<string, string>;
  routeTransfer?: {
    linkedAccountId: string;
    transferAmountPaise: number;
    holdWindowHours?: number;
    notes?: Record<string, string>;
  };
}

export interface CouponQuote {
  coupon: {
    couponId: string;
    code: string;
    type: 'CAMPAIGN_MULTI_USER' | 'SPECIAL_SINGLE_USE';
    discountMode: 'PERCENT' | 'FIXED_INR';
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
  description: string;
}

export interface RazorpayCheckoutSuccess {
  verified: boolean;
  mode: 'live' | 'test' | 'sandbox';
  orderId: string;
  paymentId: string;
  signature?: string;
  method?: string;
  vpa?: string | null;
  amountPaise?: number;
  currency?: string;
}

declare global {
  interface Window {
    Razorpay?: any;
  }
}

let scriptLoadPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => {
        scriptLoadPromise = null;
        reject(new Error('Failed to load Razorpay Checkout SDK.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load Razorpay Checkout SDK. Please check your internet connection.'));
    };
    const targetParent = document.head || document.body;
    if (!targetParent) {
      scriptLoadPromise = null;
      reject(new Error('Document container unavailable for Razorpay Checkout SDK.'));
      return;
    }
    targetParent.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function fetchRazorpayConfig(): Promise<RazorpayClientConfig> {
  const publicEnvKey = (import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim() || null;
  try {
    const res = await fetch('/api/payments/razorpay/config');
    if (!res.ok) throw new Error('Config unavailable');
    const data = await res.json();
    return {
      ...data,
      keyId: data.keyId || publicEnvKey,
    };
  } catch {
    return {
      configured: Boolean(publicEnvKey),
      mode: publicEnvKey ? (publicEnvKey.startsWith('rzp_live_') ? 'live' : 'test') : 'unconfigured',
      keyId: publicEnvKey,
      upiEnabled: true,
      upiFlow: 'both',
      supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
    };
  }
}

export async function validateCouponCode(params: {
  code: string;
  tenantId: string;
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
  planId?: string;
  billingInterval?: 'MONTHLY' | 'ANNUAL';
  packId?: string;
  amountInr?: number;
}): Promise<CouponQuote> {
  const res = await authFetch('/api/coupons/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.quote) {
    throw new Error(data?.error || 'Invalid coupon code.');
  }
  return data.quote as CouponQuote;
}

export async function redeemFreeCouponOrder(params: {
  code: string;
  tenantId: string;
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
  planId?: string;
  billingInterval?: 'MONTHLY' | 'ANNUAL';
  packId?: string;
  amountInr?: number;
}): Promise<{ quote: CouponQuote; subscription: any; entitlement: any }> {
  const res = await authFetch('/api/coupons/redeem-free', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || 'Unable to redeem 100% discount coupon.');
  }
  return {
    quote: data.quote,
    subscription: data.subscription,
    entitlement: data.entitlement,
  };
}

export async function openRazorpayCheckout(
  req: RazorpayCheckoutRequest
): Promise<RazorpayCheckoutSuccess> {
  const amountPaise = Math.round(Number(req.amountInr) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error('Minimum payment amount is ₹1 (100 paise).');
  }

  const orderRes = await authFetch('/api/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: amountPaise,
      amountInr: Number(req.amountInr),
      currency: req.currency || 'INR',
      receipt: req.receipt || `rcpt_${Date.now()}`,
      tenantId: req.tenantId,
      purpose: req.purpose,
      planId: req.planId,
      billingInterval: req.billingInterval,
      packId: req.packId,
      couponCode: req.couponCode ? req.couponCode.trim().toUpperCase() : undefined,
      referralCode: AffiliateService.getCapturedReferralCode() || undefined,
      notes: req.notes,
      routeTransfer: req.routeTransfer,
    }),
  });

  const orderData = await orderRes.json().catch(() => ({}));
  if (!orderRes.ok) {
    throw new Error(orderData?.error || 'Unable to initialize Razorpay payment order.');
  }

  const publicKeyId =
    orderData.key_id ||
    orderData.keyId ||
    (import.meta.env.VITE_RAZORPAY_KEY_ID || '').trim() ||
    null;
  const resolvedOrderId = orderData.order_id || orderData.orderId;
  const resolvedAmountPaise = Number(orderData.amount ?? orderData.amountPaise ?? amountPaise);
  const resolvedCurrency = orderData.currency || req.currency || 'INR';

  if (!publicKeyId || !resolvedOrderId) {
    throw new Error('Razorpay payment gateway is not configured. Please contact support or configure RAZORPAY_KEY_ID.');
  }

  await loadRazorpayCheckoutScript();
  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout SDK did not initialize.');
  }

  return new Promise<RazorpayCheckoutSuccess>((resolve, reject) => {
    let settled = false;

    const upiBlock = {
      name: 'Pay via UPI (GPay, PhonePe, Paytm, BHIM)',
      instruments: [{ method: 'upi' }],
    };
    const otherBlock = {
      name: 'Cards, Netbanking & Wallets',
      instruments: [
        { method: 'card' },
        { method: 'netbanking' },
        { method: 'wallet' },
      ],
    };

    const checkoutLogoUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}/assets/youpress-checkout-logo.png`
        : 'https://youpress.in/assets/youpress-checkout-logo.png';

    const options: Record<string, any> = {
      key: publicKeyId,
      amount: resolvedAmountPaise,
      currency: resolvedCurrency,
      name: 'youpress',
      description: req.description,
      image: checkoutLogoUrl,
      order_id: resolvedOrderId,
      prefill: {
        name: req.customerName || 'Publisher Admin',
        email: req.customerEmail || '',
        contact: req.customerPhone || '',
        ...(req.upiVpa ? { vpa: req.upiVpa } : {}),
      },
      notes: {
        tenantId: req.tenantId,
        purpose: req.purpose,
        ...(req.notes || {}),
      },
      theme: {
        color: '#ffffff',
        backdrop_color: '#f8fafc',
      },
      config: orderData.upiEnabled !== false
        ? {
            display: {
              blocks: {
                upi: upiBlock,
                other: otherBlock,
              },
              sequence: ['block.upi', 'block.other'],
              preferences: {
                show_default_blocks: true,
              },
            },
          }
        : undefined,
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Payment cancelled before completion.'));
          }
        },
      },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        try {
          const verifyRes = await authFetch('/api/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          const verifyData = await verifyRes.json().catch(() => ({}));
          if (!verifyRes.ok || !verifyData.verified) {
            throw new Error(verifyData?.error || 'Payment signature verification failed.');
          }
          settled = true;
          resolve({
            verified: true,
            mode: verifyData.mode || orderData.mode || 'test',
            orderId: verifyData.orderId || response.razorpay_order_id,
            paymentId: verifyData.paymentId || response.razorpay_payment_id,
            signature: response.razorpay_signature,
            method: verifyData.method,
            vpa: verifyData.vpa,
            amountPaise: verifyData.amountPaise ?? resolvedAmountPaise,
            currency: verifyData.currency || resolvedCurrency,
          });
        } catch (err: any) {
          settled = true;
          reject(new Error(err?.message || 'Unable to verify payment signature.'));
        }
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (resp: any) => {
      if (!settled) {
        settled = true;
        reject(new Error(resp?.error?.description || 'Razorpay payment failed.'));
      }
    });
    rzp.open();
  });
}
