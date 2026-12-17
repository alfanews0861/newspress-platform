/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Verification Suite: Promotional Multi-Month & Special Single-Use Global Coupon Engine
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  serverEntitlementGate,
  type VerifiedCaller,
} from '../services/serverEntitlementGate';

const DATA_FILES = [
  'promo_coupons.json',
  'coupon_redemptions.json',
  'verified_subscriptions.json',
  'user_account_states.json',
  'admin_audit_logs.json',
  'pending_razorpay_orders.json',
];

function snapshotDataDir(): Map<string, string | null> {
  const dir = path.resolve(process.cwd(), 'data');
  const snap = new Map<string, string | null>();
  for (const file of DATA_FILES) {
    const fp = path.join(dir, file);
    snap.set(fp, fs.existsSync(fp) ? fs.readFileSync(fp, 'utf8') : null);
  }
  return snap;
}

function restoreDataDir(snap: Map<string, string | null>) {
  for (const [fp, content] of snap.entries()) {
    if (content === null) {
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } else {
      fs.writeFileSync(fp, content, 'utf8');
    }
  }
}

async function runTests() {
  console.log('Running Promotional & Single-Use Coupon Engine verification...');
  const snap = snapshotDataDir();

  try {
    const suffix = Date.now();
    const userA: VerifiedCaller = {
      uid: `cpn_user_a_${suffix}`,
      email: `user.a.${suffix}@example.com`,
      emailVerified: true,
      isPlatformAdmin: false,
      idToken: 'mock_a',
    };
    const userB: VerifiedCaller = {
      uid: `cpn_user_b_${suffix}`,
      email: `user.b.${suffix}@example.com`,
      emailVerified: true,
      isPlatformAdmin: false,
      idToken: 'mock_b',
    };
    const userC: VerifiedCaller = {
      uid: `cpn_user_c_${suffix}`,
      email: `user.c.${suffix}@example.com`,
      emailVerified: true,
      isPlatformAdmin: false,
      idToken: 'mock_c',
    };

    // 1. Multi-month Campaign Coupon (20% OFF, 3 months, strictly 1x per user)
    const campaignCode = `CAMP20_${suffix}`.slice(0, 28).toUpperCase();
    const campaign = serverEntitlementGate.createPromoCoupon({
      code: campaignCode,
      type: 'CAMPAIGN_MULTI_USER',
      discountMode: 'PERCENT',
      discountValue: 20,
      applicableScope: 'ALL',
      targetAudience: 'ALL_USERS',
      validityMonths: 3,
      createdByUid: 'admin_1',
      createdByEmail: 'alfanews0861@gmail.com',
      description: '3-month 20% campaign test',
    });
    assert.equal(campaign.type, 'CAMPAIGN_MULTI_USER');
    assert.equal(campaign.maxGlobalRedemptions, null);
    assert.equal(campaign.maxRedemptionsPerUser, 1);

    const quoteA = serverEntitlementGate.validateCouponForCheckout({
      code: campaignCode,
      caller: userA,
      tenantId: `tenant_${userA.uid}`,
      purpose: 'SUBSCRIPTION_UPGRADE',
      planId: 'STANDARD',
      billingInterval: 'MONTHLY',
    });
    assert.equal(quoteA.originalSubtotalInr, 2999);
    assert.equal(quoteA.discountInr, 600);
    assert.equal(quoteA.discountedSubtotalInr, 2399);
    assert.equal(quoteA.isFreeFullDiscount, false);

    // User A redeems Campaign Code once
    serverEntitlementGate.recordPendingOrder({
      orderId: `ord_a_${suffix}`,
      uid: userA.uid,
      tenantId: `tenant_${userA.uid}`,
      email: userA.email,
      purpose: 'SUBSCRIPTION_UPGRADE',
      planId: 'STANDARD',
      billingInterval: 'MONTHLY',
      couponId: campaign.couponId,
      couponCode: campaignCode,
      couponType: 'CAMPAIGN_MULTI_USER',
      originalSubtotalInr: quoteA.originalSubtotalInr,
      discountInr: quoteA.discountInr,
      subtotalInr: quoteA.discountedSubtotalInr,
      gstInr: quoteA.gstInr,
      totalInr: quoteA.totalInr,
      amountPaise: quoteA.amountPaise,
      currency: 'INR',
      createdAt: new Date().toISOString(),
    });
    const subA = serverEntitlementGate.activateFromVerifiedPayment({
      orderId: `ord_a_${suffix}`,
      paymentId: `pay_a_${suffix}`,
      uid: userA.uid,
      tenantId: `tenant_${userA.uid}`,
      email: userA.email,
      paidAmountPaise: quoteA.amountPaise,
      source: 'RAZORPAY_CHECKOUT',
    });
    assert.ok(subA);
    assert.equal(subA.couponCode, campaignCode);
    assert.equal(subA.discountInr, 600);

    // User A CANNOT use Campaign Code a second time (even under a different uid with same email)
    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: campaignCode,
        caller: userA,
        tenantId: `tenant_${userA.uid}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /once per account/i);

    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: campaignCode,
        caller: { ...userA, uid: `alt_uid_${suffix}` },
        tenantId: `tenant_alt_${suffix}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /once per account/i);

    // User B CAN still use the Multi-Month Campaign Code once
    const quoteB = serverEntitlementGate.validateCouponForCheckout({
      code: campaignCode,
      caller: userB,
      tenantId: `tenant_${userB.uid}`,
      purpose: 'WALLET_TOPUP',
      requestedAmountInr: 1000,
    });
    assert.equal(quoteB.discountInr, 200);
    assert.equal(quoteB.discountedSubtotalInr, 800);

    // 2. Special Single-Use Global Code (burns permanently after 1 user redeems)
    const vipCode = `VIP1_${suffix}`.slice(0, 28).toUpperCase();
    const vip = serverEntitlementGate.createPromoCoupon({
      code: vipCode,
      type: 'SPECIAL_SINGLE_USE',
      discountMode: 'PERCENT',
      discountValue: 100,
      applicableScope: 'ALL',
      targetAudience: 'ALL_USERS',
      validityMonths: 1,
      createdByUid: 'admin_2',
      createdByEmail: 'alfanewsservice@gmail.com',
      description: '100% single-use special grant',
    });
    assert.equal(vip.maxGlobalRedemptions, 1);

    // Reserve for User B checkout; User C should see active reservation lock
    serverEntitlementGate.reserveSpecialCouponForOrder(
      vipCode,
      userB.uid,
      userB.email,
      `ord_res_${suffix}`
    );
    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: vipCode,
        caller: userC,
        tenantId: `tenant_${userC.uid}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /reserved/i);

    // Complete 100% Free Redemption for User B -> wallet top-up gets full ₹499 credit with ₹0 charged
    const freeRes = serverEntitlementGate.redeemFullDiscountOrder({
      code: vipCode,
      caller: userB,
      tenantId: `tenant_${userB.uid}`,
      purpose: 'WALLET_TOPUP',
      requestedAmountInr: 499,
    });
    assert.equal(freeRes.quote.isFreeFullDiscount, true);
    assert.equal(freeRes.quote.totalInr, 0);
    assert.equal(freeRes.subscription.walletBalanceInr, 499);

    // Verify coupon is permanently EXHAUSTED and cannot work for User C or be re-enabled
    const updatedVip = serverEntitlementGate.getAllCoupons().find((c) => c.code === vipCode);
    assert.equal(updatedVip?.status, 'EXHAUSTED');
    assert.equal(updatedVip?.exhaustedByEmail, userB.email.toLowerCase());

    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: vipCode,
        caller: userC,
        tenantId: `tenant_${userC.uid}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /already been redeemed and is permanently inactive/i);

    assert.throws(() => {
      serverEntitlementGate.togglePromoCouponStatus({
        couponId: vip.couponId,
        enabled: true,
        actorUid: 'admin_1',
        actorEmail: 'alfanews0861@gmail.com',
      });
    }, /cannot be reactivated/i);

    // 3. Inactive Users Win-Back Targeting + Email Lock Targeting
    const winbackCode = `WINBACK_${suffix}`.slice(0, 28).toUpperCase();
    serverEntitlementGate.createPromoCoupon({
      code: winbackCode,
      type: 'CAMPAIGN_MULTI_USER',
      discountMode: 'FIXED_INR',
      discountValue: 500,
      applicableScope: 'SUBSCRIPTION_UPGRADE',
      targetAudience: 'INACTIVE_USERS',
      inactivityDaysThreshold: 14,
      validityMonths: 6,
      createdByUid: 'admin_1',
      createdByEmail: 'alfanews0861@gmail.com',
    });

    // User C has zero inactivity gap yet -> rejected for INACTIVE_USERS coupon
    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: winbackCode,
        caller: userC,
        tenantId: `tenant_${userC.uid}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /inactive publisher accounts/i);

    // Give User C an expired trial -> now qualifies for INACTIVE_USERS win-back
    serverEntitlementGate.setAdminGrant({
      uid: userC.uid,
      tenantId: `tenant_${userC.uid}`,
      email: userC.email,
      planId: 'BASIC',
      status: 'TRIALING',
      durationDays: 1,
      grantedBy: 'alfanews0861@gmail.com',
    });
    // Force period end into past cleanly by creating a direct expired sub check: setAdminGrant sets future, so test via wallet-less paid inactive (0 usage)
    serverEntitlementGate.setAdminGrant({
      uid: userC.uid,
      tenantId: `tenant_${userC.uid}`,
      email: userC.email,
      planId: 'STANDARD',
      status: 'CANCELLED',
      durationDays: 10,
      grantedBy: 'alfanews0861@gmail.com',
    });
    const winbackQuote = serverEntitlementGate.validateCouponForCheckout({
      code: winbackCode,
      caller: userC,
      tenantId: `tenant_${userC.uid}`,
      purpose: 'SUBSCRIPTION_UPGRADE',
      planId: 'STANDARD',
    });
    assert.equal(winbackQuote.discountInr, 500);
    assert.equal(winbackQuote.discountedSubtotalInr, 2499);

    // Delete unused coupon works; deleting redeemed coupon fails
    const tempCode = `TMP_${suffix}`.slice(0, 28).toUpperCase();
    const tmpCoupon = serverEntitlementGate.createPromoCoupon({
      code: tempCode,
      type: 'SPECIAL_SINGLE_USE',
      discountMode: 'FIXED_INR',
      discountValue: 200,
      targetAudience: 'SPECIFIC_EMAIL',
      targetEmail: userC.email,
      validityMonths: 1,
      createdByUid: 'admin_1',
      createdByEmail: 'alfanews0861@gmail.com',
    });
    // Wrong user rejected for SPECIFIC_EMAIL
    assert.throws(() => {
      serverEntitlementGate.validateCouponForCheckout({
        code: tempCode,
        caller: userA,
        tenantId: `tenant_${userA.uid}`,
        purpose: 'SUBSCRIPTION_UPGRADE',
        planId: 'STANDARD',
      });
    }, /different publisher account/i);

    const delRes = serverEntitlementGate.deletePromoCoupon({
      couponId: tmpCoupon.couponId,
      actorUid: 'admin_1',
      actorEmail: 'alfanews0861@gmail.com',
    });
    assert.equal(delRes.deletedCode, tempCode);

    assert.throws(() => {
      serverEntitlementGate.deletePromoCoupon({
        couponId: vip.couponId,
        actorUid: 'admin_1',
        actorEmail: 'alfanews0861@gmail.com',
      });
    }, /cannot be deleted/i);

    console.log('✅ All Promotional & Special Single-Use Coupon tests passed!');
  } finally {
    restoreDataDir(snap);
  }
}

runTests().catch((err) => {
  console.error('❌ Coupon verification failed:', err);
  process.exit(1);
});
