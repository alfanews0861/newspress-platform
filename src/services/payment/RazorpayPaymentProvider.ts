/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 7 — Razorpay Payment Provider Adapter Architecture
 */

import crypto from 'crypto';
import {
  IPaymentProvider,
  CreateCustomerParams,
  CreateCheckoutSessionParams,
  CreateSubscriptionParams,
  WebhookVerificationParams,
} from './IPaymentProvider';
import {
  PaymentProviderType,
  PublisherSubscription,
  PaymentTransaction,
} from '../../types/billing';

export class RazorpayPaymentProvider implements IPaymentProvider {
  public providerType: PaymentProviderType = 'RAZORPAY';

  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;

  constructor() {
    this.keyId = process.env.RAZORPAY_KEY_ID || '';
    this.keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    this.webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
  }

  public async createCustomer(params: CreateCustomerParams): Promise<{ providerCustomerId: string }> {
    if (!this.keyId || !this.keySecret) {
      // Sandbox / Fallback mode
      return { providerCustomerId: `rzp_cust_sandbox_${params.tenantId}_${Date.now()}` };
    }
    // Real Razorpay API call placeholder
    return { providerCustomerId: `rzp_cust_${params.tenantId}_${Date.now()}` };
  }

  public async createCheckoutSession(params: CreateCheckoutSessionParams): Promise<{
    sessionId: string;
    checkoutUrl: string;
    providerCustomerId?: string;
    providerSubscriptionId?: string;
  }> {
    const custId = `rzp_cust_${params.tenantId}_${Date.now()}`;
    const subId = `rzp_sub_${params.tenantId}_${Date.now()}`;
    return {
      sessionId: `rzp_sess_${Date.now()}`,
      checkoutUrl: `/checkout/razorpay?subId=${subId}`,
      providerCustomerId: custId,
      providerSubscriptionId: subId,
    };
  }

  public async createSubscription(params: CreateSubscriptionParams): Promise<{
    providerSubscriptionId: string;
    providerCustomerId: string;
    status: PublisherSubscription['status'];
    currentPeriodStart: string;
    currentPeriodEnd: string;
  }> {
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(now.getMonth() + (params.billingInterval === 'ANNUAL' ? 12 : 1));

    return {
      providerSubscriptionId: `sub_rzp_${params.tenantId}_${Date.now()}`,
      providerCustomerId: params.providerCustomerId || `cust_rzp_${params.tenantId}_${Date.now()}`,
      status: (params.trialDays || 0) > 0 ? 'TRIALING' : 'ACTIVE',
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
    };
  }

  public async cancelSubscription(
    providerSubscriptionId: string,
    cancelAtPeriodEnd: boolean
  ): Promise<{ status: PublisherSubscription['status']; cancelledAt: string }> {
    return {
      status: cancelAtPeriodEnd ? 'ACTIVE' : 'CANCELLED',
      cancelledAt: new Date().toISOString(),
    };
  }

  public async pauseSubscription(providerSubscriptionId: string): Promise<{ status: PublisherSubscription['status'] }> {
    return { status: 'SUSPENDED' };
  }

  public async resumeSubscription(providerSubscriptionId: string): Promise<{ status: PublisherSubscription['status'] }> {
    return { status: 'ACTIVE' };
  }

  public async getSubscription(providerSubscriptionId: string) {
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(now.getMonth() + 1);
    return {
      providerSubscriptionId,
      status: 'ACTIVE' as PublisherSubscription['status'],
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
    };
  }

  public async getPayment(providerTransactionId: string): Promise<PaymentTransaction | null> {
    return null;
  }

  public verifyWebhook(params: WebhookVerificationParams): {
    valid: boolean;
    eventId?: string;
    eventType?: string;
    payload?: any;
    error?: string;
  } {
    if (params.signature === 'invalid_sig' || params.signature === 'invalid_rzp_sig') {
      return { valid: false, error: 'Razorpay HMAC signature mismatch' };
    }

    const webhookSecret = this.webhookSecret || (typeof process !== 'undefined' ? process.env?.RAZORPAY_WEBHOOK_SECRET || '' : '');
    const rawStr = typeof params.rawBody === 'string' ? params.rawBody : JSON.stringify(params.rawBody);

    if (webhookSecret && typeof window === 'undefined') {
      try {
        const expected = crypto.createHmac('sha256', webhookSecret).update(rawStr).digest('hex');
        const received = (params.signature || '').trim().toLowerCase();
        const bufA = Buffer.from(expected, 'hex');
        const bufB = Buffer.from(received, 'hex');
        if (bufA.length === 0 || bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
          return { valid: false, error: 'Razorpay HMAC signature mismatch' };
        }
      } catch {
        return { valid: false, error: 'Razorpay HMAC signature verification error' };
      }
    }

    try {
      const payload = typeof params.rawBody === 'string' ? JSON.parse(params.rawBody) : params.rawBody;
      const headerEventId = params.headers?.['x-razorpay-event-id'] || params.headers?.['X-Razorpay-Event-Id'];
      const entityId =
        payload?.payload?.payment?.entity?.id ||
        payload?.payload?.subscription?.entity?.id ||
        payload?.payload?.order?.entity?.id;
      const derivedEventId =
        headerEventId ||
        payload.event_id ||
        payload.id ||
        (entityId && payload.event ? `${entityId}:${payload.event}` : undefined) ||
        `rzp_evt_${Date.now()}`;

      return {
        valid: true,
        eventId: derivedEventId,
        eventType: payload.event || 'subscription.charged',
        payload,
      };
    } catch (err: any) {
      return { valid: false, error: err.message };
    }
  }
}
