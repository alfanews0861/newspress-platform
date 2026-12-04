/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Razorpay & UPI Production Gateway Verification Suite
 */

import crypto from 'node:crypto';
import { razorpayServerGateway, RazorpayGatewayError } from '../services/payment/razorpayServerGateway';
import { PaymentWebhookService } from '../services/paymentWebhookService';
import { SubscriptionEntitlementService } from '../services/subscriptionEntitlementService';
import { InvoiceService } from '../services/invoiceService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function runRazorpayGatewayTests() {
  console.log('====================================================');
  console.log('STARTING RAZORPAY & UPI GATEWAY TEST SUITE');
  console.log('====================================================');

  const origKeyId = process.env.RAZORPAY_KEY_ID;
  const origKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const origWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const origUpiEnabled = process.env.RAZORPAY_UPI_ENABLED;

  try {
    // 1. Sandbox mode config
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    process.env.RAZORPAY_UPI_ENABLED = 'true';

    const sbxConfig = razorpayServerGateway.getPublicConfig();
    assert(sbxConfig.mode === 'sandbox', 'Mode should be sandbox when keys are unset.');
    assert(sbxConfig.upiEnabled === true, 'UPI should be enabled by default.');
    assert(sbxConfig.supportedMethods.includes('upi'), 'UPI must be in supportedMethods.');
    console.log('✓ Test 1 Passed: Sandbox config and UPI enablement.');

    // 2. Order creation in sandbox mode (INR -> paise)
    const order = await razorpayServerGateway.createOrder({
      amountInr: 4999,
      currency: 'INR',
      tenantId: 'tenant-metro-chronicle',
      purpose: 'SUBSCRIPTION_UPGRADE',
    });
    assert(order.orderId.startsWith('order_sbx_'), 'Sandbox order ID should have order_sbx_ prefix.');
    assert(order.amountPaise === 499900, 'Amount in paise must be 499900.');
    assert(order.upiEnabled === true, 'Order must have upiEnabled=true.');
    console.log('✓ Test 2 Passed: Order creation converts INR to paise.');

    // 3. Minimum amount validation
    let minErr = false;
    try {
      await razorpayServerGateway.createOrder({ amountInr: 0.5, purpose: 'GENERAL' });
    } catch {
      minErr = true;
    }
    assert(minErr, 'Amounts below ₹1 must be rejected.');
    console.log('✓ Test 3 Passed: Minimum ₹1 order validation.');

    // 4. Sandbox payment verification
    const sbxVerify = await razorpayServerGateway.verifyPayment({
      razorpay_order_id: order.orderId,
      razorpay_payment_id: 'pay_sbx_test_1',
      razorpay_signature: 'sandbox',
    });
    assert(sbxVerify.verified === true && sbxVerify.method === 'upi', 'Sandbox UPI payment should verify.');
    console.log('✓ Test 4 Passed: Sandbox UPI payment verification.');

    // 5. Live/Test mode HMAC signature rejection
    process.env.RAZORPAY_KEY_ID = 'rzp_test_1234567890';
    process.env.RAZORPAY_KEY_SECRET = 'test_secret_abc';
    const testConfig = razorpayServerGateway.getPublicConfig();
    assert(testConfig.mode === 'test' && testConfig.configured === true, 'Test mode should be detected.');

    const badSigVerify = await razorpayServerGateway.verifyPayment({
      razorpay_order_id: 'order_real_123',
      razorpay_payment_id: 'pay_real_456',
      razorpay_signature: '0000000000000000000000000000000000000000000000000000000000000000',
    });
    assert(badSigVerify.verified === false && badSigVerify.statusCode === 400, 'Invalid HMAC signature must be rejected with 400.');
    console.log('✓ Test 5 Passed: Invalid payment HMAC signature rejected.');

    // 6. Live mode fail-closed webhook check when webhook secret missing
    process.env.RAZORPAY_KEY_ID = 'rzp_live_1234567890';
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const liveNoSecret = razorpayServerGateway.verifyWebhookSignature('{"event":"payment.captured"}', 'any');
    assert(liveNoSecret.valid === false, 'Live mode without RAZORPAY_WEBHOOK_SECRET must fail closed.');
    console.log('✓ Test 6 Passed: Live mode webhook fails closed without secret.');

    // 7. Real HMAC-SHA256 webhook verification & nested Razorpay payload processing
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_secret_999';
    PaymentWebhookService.resetStore();
    SubscriptionEntitlementService.resetStore();
    InvoiceService.resetStore();

    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_upi_987654',
            method: 'upi',
            vpa: 'editor@okicici',
            amount: 589882,
            currency: 'INR',
            notes: {
              tenantId: 'tenant-razorpay-upi',
            },
          },
        },
      },
    });
    const validHmac = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(webhookPayload)
      .digest('hex');

    const sigOk = razorpayServerGateway.verifyWebhookSignature(webhookPayload, validHmac);
    assert(sigOk.valid === true, 'Valid Razorpay webhook HMAC must pass.');

    const webhookRes = await PaymentWebhookService.processWebhook({
      provider: 'RAZORPAY',
      rawBody: webhookPayload,
      signature: validHmac,
      headers: { 'x-razorpay-event-id': 'evt_rzp_upi_1' },
    });
    assert(webhookRes.success === true && webhookRes.duplicate === false, 'Webhook must process cleanly.');
    const sub = SubscriptionEntitlementService.getSubscription('tenant-razorpay-upi');
    assert(sub?.status === 'ACTIVE', 'Tenant subscription must become ACTIVE after payment.captured.');

    const dupRes = await PaymentWebhookService.processWebhook({
      provider: 'RAZORPAY',
      rawBody: webhookPayload,
      signature: validHmac,
      headers: { 'x-razorpay-event-id': 'evt_rzp_upi_1' },
    });
    assert(dupRes.success === true && dupRes.duplicate === true, 'Duplicate webhook must be idempotent.');
    console.log('✓ Test 7 Passed: Real HMAC webhook verification, nested UPI payload & idempotency.');

    // 8. Standard order minimum paise validation (< 100 paise -> 400)
    let stdMinErr: any = null;
    try {
      await razorpayServerGateway.createStandardOrder({ amount: 99, currency: 'INR' });
    } catch (err) {
      stdMinErr = err;
    }
    assert(stdMinErr instanceof RazorpayGatewayError && stdMinErr.statusCode === 400, 'Standard order < 100 paise must fail with 400.');
    console.log('✓ Test 8 Passed: Standard order minimum 100 paise validation.');

    // 9. Standard order missing credentials -> 401
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    let stdAuthErr: any = null;
    try {
      await razorpayServerGateway.createStandardOrder({ amount: 50000, currency: 'INR' });
    } catch (err) {
      stdAuthErr = err;
    }
    assert(stdAuthErr instanceof RazorpayGatewayError && stdAuthErr.statusCode === 401, 'Standard order without credentials must fail with 401.');
    console.log('✓ Test 9 Passed: Standard order auth check returns 401 when credentials missing.');

    // 10. Missing signature fields rejected with 400
    process.env.RAZORPAY_KEY_ID = 'rzp_test_1234567890';
    process.env.RAZORPAY_KEY_SECRET = 'test_secret_abc';
    const missingSig = await razorpayServerGateway.verifyPayment({
      razorpay_order_id: 'order_abc',
      razorpay_payment_id: 'pay_xyz',
      razorpay_signature: '',
    });
    assert(missingSig.verified === false && missingSig.statusCode === 400, 'Missing signature must fail with 400.');
    console.log('✓ Test 10 Passed: Missing signature rejected with 400.');

    console.log('====================================================');
    console.log('ALL 10/10 RAZORPAY & UPI GATEWAY TESTS PASSED!');
    console.log('====================================================');
  } finally {
    if (origKeyId !== undefined) process.env.RAZORPAY_KEY_ID = origKeyId;
    else delete process.env.RAZORPAY_KEY_ID;
    if (origKeySecret !== undefined) process.env.RAZORPAY_KEY_SECRET = origKeySecret;
    else delete process.env.RAZORPAY_KEY_SECRET;
    if (origWebhookSecret !== undefined) process.env.RAZORPAY_WEBHOOK_SECRET = origWebhookSecret;
    else delete process.env.RAZORPAY_WEBHOOK_SECRET;
    if (origUpiEnabled !== undefined) process.env.RAZORPAY_UPI_ENABLED = origUpiEnabled;
    else delete process.env.RAZORPAY_UPI_ENABLED;
  }
}

runRazorpayGatewayTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
