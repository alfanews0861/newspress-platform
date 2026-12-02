/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Client-Side Razorpay & UPI Checkout Helper
 * Loads Razorpay Checkout.js on demand, creates server-signed orders,
 * prioritizes UPI (GPay, PhonePe, Paytm, BHIM, QR, VPA), and verifies
 * payment signatures on the backend before unlocking entitlements.
 */

export interface RazorpayClientConfig {
  configured: boolean;
  mode: 'live' | 'test' | 'sandbox';
  keyId: string | null;
  upiEnabled: boolean;
  upiFlow: string;
  supportedMethods: string[];
}

export interface RazorpayCheckoutRequest {
  amountInr: number;
  currency?: string;
  tenantId: string;
  purpose: 'MARKETPLACE_PURCHASE' | 'SUBSCRIPTION_UPGRADE' | 'GENERAL';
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

export interface RazorpayCheckoutSuccess {
  verified: boolean;
  mode: 'live' | 'test' | 'sandbox';
  orderId: string;
  paymentId: string;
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
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay Checkout SDK.')));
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
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

export async function fetchRazorpayConfig(): Promise<RazorpayClientConfig> {
  try {
    const res = await fetch('/api/payments/razorpay/config');
    if (!res.ok) throw new Error('Config unavailable');
    return await res.json();
  } catch {
    return {
      configured: false,
      mode: 'sandbox',
      keyId: null,
      upiEnabled: true,
      upiFlow: 'both',
      supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
    };
  }
}

export async function openRazorpayCheckout(
  req: RazorpayCheckoutRequest
): Promise<RazorpayCheckoutSuccess> {
  const orderRes = await fetch('/api/payments/razorpay/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amountInr: req.amountInr,
      currency: req.currency || 'INR',
      tenantId: req.tenantId,
      purpose: req.purpose,
      notes: req.notes,
      routeTransfer: req.routeTransfer,
    }),
  });

  const orderData = await orderRes.json();
  if (!orderRes.ok) {
    throw new Error(orderData?.error || 'Unable to initialize Razorpay payment order.');
  }

  // Sandbox fallback when RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are not yet set in .env
  if (orderData.mode === 'sandbox' || !orderData.keyId) {
    const sbxPaymentId = `pay_sbx_${Date.now()}`;
    const verifyRes = await fetch('/api/payments/razorpay/verify-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: orderData.orderId,
        razorpay_payment_id: sbxPaymentId,
        razorpay_signature: 'sandbox',
      }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok || !verifyData.verified) {
      throw new Error(verifyData?.error || 'Sandbox payment verification failed.');
    }
    return {
      verified: true,
      mode: 'sandbox',
      orderId: orderData.orderId,
      paymentId: sbxPaymentId,
      method: 'upi',
      vpa: req.upiVpa || 'sandbox@upi',
      amountPaise: orderData.amountPaise,
      currency: orderData.currency,
    };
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

    const options: Record<string, any> = {
      key: orderData.keyId,
      amount: orderData.amountPaise,
      currency: orderData.currency || 'INR',
      name: 'NewsPress Platform',
      description: req.description,
      order_id: orderData.orderId,
      prefill: {
        name: req.customerName || 'Publisher Admin',
        email: req.customerEmail || '',
        contact: req.customerPhone || '',
        ...(req.preferUpi ? { method: 'upi' } : {}),
        ...(req.upiVpa ? { vpa: req.upiVpa } : {}),
      },
      notes: {
        tenantId: req.tenantId,
        purpose: req.purpose,
        ...(req.notes || {}),
      },
      theme: {
        color: '#2563eb',
      },
      config: orderData.upiEnabled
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
          const verifyRes = await fetch('/api/payments/razorpay/verify-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          const verifyData = await verifyRes.json();
          if (!verifyRes.ok || !verifyData.verified) {
            throw new Error(verifyData?.error || 'Payment signature verification failed.');
          }
          settled = true;
          resolve({
            verified: true,
            mode: verifyData.mode || orderData.mode,
            orderId: verifyData.orderId || response.razorpay_order_id,
            paymentId: verifyData.paymentId || response.razorpay_payment_id,
            method: verifyData.method,
            vpa: verifyData.vpa,
            amountPaise: verifyData.amountPaise,
            currency: verifyData.currency,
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
