/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Verification Suite: Strict 2-Email Admin RBAC & Admin Control Center Engine
 */

import assert from 'node:assert/strict';
import { isStrictAdminEmail, serverEntitlementGate } from '../services/serverEntitlementGate';
import { isPlatformAdminEmail } from '../services/authService';

async function runTests() {
  console.log('Running Admin RBAC & Control Center verification...');

  // 1. Strict 2-Email RBAC checks
  assert.equal(isStrictAdminEmail('alfanews0861@gmail.com', true), true);
  assert.equal(isStrictAdminEmail('ALFANEWS0861@GMAIL.COM', true), true);
  assert.equal(isStrictAdminEmail('alfanewsservice@gmail.com', true), true);
  assert.equal(isStrictAdminEmail('alfanews0861@gmail.com', false), false, 'Unverified email must NOT be admin');
  assert.equal(isStrictAdminEmail('other.admin@gmail.com', true), false);
  assert.equal(isStrictAdminEmail('editor@newspress.in', true), false);
  assert.equal(isPlatformAdminEmail('alfanews0861@gmail.com'), true);
  assert.equal(isPlatformAdminEmail('alfanewsservice@gmail.com'), true);
  assert.equal(isPlatformAdminEmail('fakeadmin@gmail.com'), false);

  const testUid = `test_uid_${Date.now()}`;
  const testTenant = `tenant_${testUid}`;
  const testEmail = `publisher.test.${Date.now()}@example.com`;

  // Clean start for test user
  serverEntitlementGate.deleteUserEntitlementData(testUid, testTenant);

  // 2. Manual Plan Upgrade without payment
  const upgraded = serverEntitlementGate.setAdminGrant({
    uid: testUid,
    tenantId: testTenant,
    email: testEmail,
    planId: 'STANDARD',
    billingInterval: 'MONTHLY',
    status: 'ACTIVE',
    durationDays: 30,
    reason: 'Manual verification upgrade test',
    grantedBy: 'alfanews0861@gmail.com',
    grantedByUid: 'admin_1',
  });
  assert.equal(upgraded.planId, 'STANDARD');
  assert.equal(upgraded.status, 'ACTIVE');

  // Record 1 video + 1 edition usage
  serverEntitlementGate.recordBillableConsumption(testUid, testTenant, 'video');
  serverEntitlementGate.recordBillableConsumption(testUid, testTenant, 'edition');

  // 3. Manual Dispute Credit addition (no Razorpay payment required)
  const credited = serverEntitlementGate.grantManualCredits({
    uid: testUid,
    tenantId: testTenant,
    email: testEmail,
    walletDeltaInr: 500,
    bonusVideosDelta: 3,
    bonusEditionsDelta: 2,
    disputeRef: 'DISP-TEST-01',
    reason: 'Dispute settlement compensation',
    grantedBy: 'alfanewsservice@gmail.com',
    grantedByUid: 'admin_2',
  });
  assert.equal(credited.walletBalanceInr, 500);
  assert.equal(credited.bonusVideos, 3);
  assert.equal(credited.bonusEditions, 2);
  assert.equal(credited.videosUsed, 1);
  assert.equal(credited.editionsUsed, 1);

  // 4. Suspend user -> blocked check + entitlement status SUSPENDED
  serverEntitlementGate.setUserAccountStatus({
    uid: testUid,
    email: testEmail,
    tenantId: testTenant,
    status: 'suspended',
    reason: 'Verification suspend test',
    actorUid: 'admin_1',
    actorEmail: 'alfanews0861@gmail.com',
  });
  const blockAfterSuspend = serverEntitlementGate.isAccountBlocked(testUid, testEmail);
  assert.equal(blockAfterSuspend.blocked, true);
  assert.equal(blockAfterSuspend.status, 'suspended');

  const entSuspended = await serverEntitlementGate.resolveEntitlement(
    {
      uid: testUid,
      email: testEmail,
      emailVerified: true,
      isPlatformAdmin: false,
      idToken: 'mock',
    },
    testTenant
  );
  assert.equal(entSuspended.status, 'SUSPENDED');
  assert.equal(entSuspended.hasPaidAccess, false);

  // 5. Protect admin emails from accidental suspension
  assert.throws(() => {
    serverEntitlementGate.setUserAccountStatus({
      uid: 'admin_uid_guard',
      email: 'alfanews0861@gmail.com',
      status: 'suspended',
      reason: 'Should fail',
      actorUid: 'admin_2',
      actorEmail: 'alfanewsservice@gmail.com',
    });
  });

  // 6. Reactivate & verify audit/failure recording
  serverEntitlementGate.setUserAccountStatus({
    uid: testUid,
    email: testEmail,
    tenantId: testTenant,
    status: 'active',
    reason: 'Restored after review',
    actorUid: 'admin_1',
    actorEmail: 'alfanews0861@gmail.com',
  });
  assert.equal(serverEntitlementGate.isAccountBlocked(testUid, testEmail).blocked, false);

  const failRec = serverEntitlementGate.recordOperationFailure({
    uid: testUid,
    tenantId: testTenant,
    email: testEmail,
    category: 'VIDEO',
    operation: 'YOUTUBE_BROADCAST_PIPELINE',
    title: 'Test Failure Video',
    errorMessage: 'Simulated encoder timeout',
  });
  assert.equal(failRec.resolved, false);

  const resolvedFail = serverEntitlementGate.resolveOperationFailure(
    failRec.failureId,
    'admin_1',
    'alfanews0861@gmail.com',
    'Credited user'
  );
  assert.equal(resolvedFail?.resolved, true);

  // 7. Soft delete keeps blocked state; permanent purge erases user state, subscription, and failures cleanly
  serverEntitlementGate.setUserAccountStatus({
    uid: testUid,
    email: testEmail,
    tenantId: testTenant,
    status: 'deleted',
    reason: 'Soft delete check',
    actorUid: 'admin_1',
    actorEmail: 'alfanews0861@gmail.com',
    purgeSubscription: false,
  });
  const blockAfterSoftDelete = serverEntitlementGate.isAccountBlocked(testUid, testEmail);
  assert.equal(blockAfterSoftDelete.blocked, true);
  assert.equal(blockAfterSoftDelete.status, 'deleted');
  assert.ok(serverEntitlementGate.getUserAccountState(testUid, testEmail));

  serverEntitlementGate.setUserAccountStatus({
    uid: testUid,
    email: testEmail,
    tenantId: testTenant,
    status: 'deleted',
    reason: 'Permanent purge check',
    actorUid: 'admin_1',
    actorEmail: 'alfanews0861@gmail.com',
    purgeSubscription: true,
  });
  assert.equal(serverEntitlementGate.isAccountBlocked(testUid, testEmail).blocked, false);
  assert.equal(serverEntitlementGate.getUserAccountState(testUid, testEmail), null);
  assert.equal(
    serverEntitlementGate.getAllFailures(1000).some((f) => f.uid === testUid),
    false,
    'Failures for permanently purged user must be removed'
  );

  // 8. Opt-in marketing consent lifecycle (separate from account deletion)
  const marketingEmail = `marketing.test.${Date.now()}@example.com`;
  const optedIn = serverEntitlementGate.upsertMarketingConsent({
    email: marketingEmail,
    consentGranted: true,
    consentSource: 'account_deletion_opt_in',
  });
  assert.equal(optedIn.consentGranted, true);
  assert.equal(optedIn.email, marketingEmail);
  assert.equal(serverEntitlementGate.getMarketingConsentByEmail(marketingEmail)?.consentGranted, true);
  assert.equal(
    serverEntitlementGate.listMarketingContacts().some((c) => c.contactId === optedIn.contactId),
    true
  );

  const optedOut = serverEntitlementGate.upsertMarketingConsent({
    email: marketingEmail,
    consentGranted: false,
    consentSource: 'user_portal',
  });
  assert.equal(optedOut.consentGranted, false);
  assert.ok(optedOut.unsubscribedAt);

  const deletedContact = serverEntitlementGate.deleteMarketingContact(optedIn.contactId);
  assert.equal(deletedContact, true);
  assert.equal(serverEntitlementGate.getMarketingConsentByEmail(marketingEmail), null);

  // Clean up test record from disk stores so dev workspace stays clean
  serverEntitlementGate.purgeUserAccountCompletely(testUid, testTenant, testEmail);

  console.log('All Admin RBAC, Permanent Purge & Marketing Consent tests PASSED.');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
