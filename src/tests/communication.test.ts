/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Phase 21 — Notifications, Internal Messaging & Suggestions/Roadmap Tests
 * Verifies zero hardcoded demo data, real-time dispatch, and strict per-user isolation.
 */

import { NotificationCenterService } from '../services/notificationCenterService';
import { NotificationService } from '../services/notificationService';
import { NotificationProviderService } from '../services/notificationProviderService';
import {
  InternalMessagingService,
  buildDirectThreadId,
} from '../services/internalMessagingService';
import { FeedbackRoadmapService } from '../services/feedbackRoadmapService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function runCommunicationTests() {
  console.log('================================================================');
  console.log('STARTING PHASE 21 COMMUNICATION & ROADMAP TESTS');
  console.log('================================================================');

  NotificationCenterService.resetForTests();
  InternalMessagingService.resetForTests();

  const tenantId = 'tenant-phase21-test';
  const userA = 'user-alpha-editor';
  const userB = 'user-beta-reporter';
  const userC = 'user-gamma-outsider';

  // 1. New user starts clean with ZERO fake hardcoded notifications or messages
  NotificationCenterService.ensureSeeded(tenantId, userA);
  InternalMessagingService.ensureSeeded(tenantId, userA, 'Alpha Editor');
  assert(
    NotificationCenterService.getForUser(userA, tenantId).length === 0,
    'New user must start with 0 fake/demo notifications.'
  );
  assert(
    InternalMessagingService.getChannels(tenantId, userA).length === 0,
    'New user must start with 0 fake/demo desk channels.'
  );
  assert(
    InternalMessagingService.getTotalUnreadDirectCount(tenantId, userA) === 0,
    'New user must start with 0 fake/demo unread messages.'
  );
  console.log('✓ Test 1 Passed: Zero fake/hardcoded notifications or messages for new accounts');

  // 2. NotificationService & NotificationProviderService bridge into NotificationCenterService
  await NotificationService.createNotification({
    tenantId,
    type: 'edition_finalized',
    editionId: 'ed-morning-city',
    title: 'Print Edition PDF Ready',
    message: 'Morning City Edition (Pages 1-8) passed preflight and is ready for dispatch.',
    recipientUserId: userA,
  });
  await NotificationProviderService.dispatchNotification({
    tenantId,
    userId: userA,
    type: 'NEWS_APPROVED',
    title: 'Story Approved for Front Page',
    message: 'Metro Rail Phase 2 expansion report cleared copy desk.',
  });
  const itemsA = NotificationCenterService.getForUser(userA, tenantId);
  assert(
    itemsA.some((n) => n.type === 'edition_finalized' && n.category === 'edition'),
    'Production edition_finalized alert must bridge into NotificationCenterService as edition category.'
  );
  assert(
    itemsA.some((n) => n.type === 'NEWS_APPROVED' && n.category === 'editorial'),
    'Editorial NEWS_APPROVED alert must bridge into NotificationCenterService as editorial category.'
  );
  assert(
    NotificationCenterService.getForUser(userC, tenantId).length === 0,
    'User A notifications must NEVER be visible to User C.'
  );
  console.log('✓ Test 2 Passed: NotificationService bridge & strict recipient isolation');

  // 3. Read / Unread state transitions
  const beforeUnread = NotificationCenterService.getUnreadCount(userA, tenantId);
  assert(beforeUnread === 2, 'User A must have 2 unread alerts before marking read.');
  const firstUnread = itemsA.find((n) => !n.read);
  assert(Boolean(firstUnread), 'Unread notification must exist.');
  await NotificationCenterService.markAsRead(firstUnread!.notificationId);
  assert(
    NotificationCenterService.getUnreadCount(userA, tenantId) === beforeUnread - 1,
    'Marking single notification read must decrement unread count.'
  );
  await NotificationCenterService.markAllAsRead(userA, tenantId);
  assert(
    NotificationCenterService.getUnreadCount(userA, tenantId) === 0,
    'markAllAsRead must clear all unread notifications.'
  );
  console.log('✓ Test 3 Passed: Read/unread tracking & markAllAsRead');

  // 4. Internal Desk Channels & inline story/edition links
  const customChannel = await InternalMessagingService.createChannel({
    tenantId,
    name: 'State Bureau Desk',
    description: 'Pan-India state bureau coordination',
    deskType: 'city',
    createdBy: userA,
    memberIds: [userA, userB],
  });
  const chMsg = await InternalMessagingService.sendChannelMessage({
    channelId: customChannel.channelId,
    tenantId,
    senderId: userA,
    senderName: 'Alpha Editor',
    senderRole: 'Editor-in-Chief',
    body: 'Please verify election commission bulletin quotes before 5 PM.',
    linkedEntityType: 'story',
    linkedEntityId: 'story-ec-bulletin',
    linkedEntityTitle: 'Election Commission Updates Schedule',
  });
  const channelMsgs = InternalMessagingService.getChannelMessages(customChannel.channelId);
  assert(
    channelMsgs.some(
      (m) => m.messageId === chMsg.messageId && m.linkedEntityType === 'story'
    ),
    'Channel message with linked story must persist.'
  );
  assert(
    InternalMessagingService.getChannels(tenantId, userC).length === 0,
    'Non-member User C must NOT see channels they do not belong to.'
  );
  console.log('✓ Test 4 Passed: Real editorial desk channels, inline story links, and member isolation');

  // 5. 1-to-1 Direct Messages & automatic unread notification dispatch
  const expectedThreadId = buildDirectThreadId(tenantId, userA, userB);
  const reverseThreadId = buildDirectThreadId(tenantId, userB, userA);
  assert(
    expectedThreadId === reverseThreadId,
    'Direct thread ID must be deterministic regardless of participant order.'
  );

  const thread = await InternalMessagingService.getOrCreateDirectThread({
    tenantId,
    currentUserId: userA,
    currentUserName: 'Alpha Editor',
    currentUserRole: 'Editor-in-Chief',
    peerUserId: userB,
    peerUserName: 'Beta Reporter',
    peerUserRole: 'Field Correspondent',
  });
  assert(thread.threadId === expectedThreadId, 'Thread ID must match deterministic ID.');

  await InternalMessagingService.sendDirectMessage({
    threadId: thread.threadId,
    tenantId,
    senderId: userA,
    senderName: 'Alpha Editor',
    recipientId: userB,
    body: 'Can you share high-res photos for the morning edition?',
    linkedEntityType: 'edition',
    linkedEntityId: 'ed-morning-1',
    linkedEntityTitle: 'Morning Main Edition',
  });

  const userBUnreadDMs = InternalMessagingService.getTotalUnreadDirectCount(tenantId, userB);
  assert(userBUnreadDMs === 1, 'Recipient unread DM count must increment to 1.');
  assert(
    InternalMessagingService.getDirectThreads(tenantId, userC).length === 0,
    'Outsider User C must NEVER see 1-to-1 DM threads between User A and User B.'
  );

  const userBAlerts = NotificationCenterService.getForUser(userB, tenantId);
  assert(
    userBAlerts.some((n) => n.type === 'DIRECT_MESSAGE_RECEIVED' && n.category === 'message'),
    'Sending a 1-to-1 DM must dispatch a DIRECT_MESSAGE_RECEIVED alert for the recipient.'
  );

  await InternalMessagingService.markDirectThreadRead(thread.threadId, userB);
  assert(
    InternalMessagingService.getTotalUnreadDirectCount(tenantId, userB) === 0,
    'markDirectThreadRead must reset unread count for viewer.'
  );
  console.log('✓ Test 5 Passed: 1-to-1 DMs, unread badge count, isolation, and notification dispatch');

  // 6. Product Suggestions & Feature Requests Roadmap Board
  const initialRoadmap = await FeedbackRoadmapService.listRoadmapItems();
  assert(initialRoadmap.items.length >= 4, 'Seeded roadmap items must load.');

  const createdIdea = await FeedbackRoadmapService.createRoadmapItem({
    type: 'feature_request',
    module: 'Print Edition & Page Designer',
    impact: 'daily_workflow',
    title: 'Keyboard Shortcut Overlay for Page Fitting',
    description: 'Display quick copy-fitting shortcuts inside the layout desk.',
    authorDisplayName: 'Alpha Editor',
    authorOrganization: 'Capital Daily',
    authorUserId: userA,
  });
  assert(createdIdea.upvotesCount === 1, 'New roadmap item should start with 1 upvote.');
  assert(!('email' in createdIdea) && !('phone' in createdIdea), 'Roadmap record must remain PII-free.');

  const unvoted = await FeedbackRoadmapService.toggleUpvote(createdIdea.requestId, userA);
  assert(!unvoted.hasVoted && unvoted.item.upvotesCount === 0, 'Toggling vote off must decrement count.');
  const revoted = await FeedbackRoadmapService.toggleUpvote(createdIdea.requestId, userA);
  assert(revoted.hasVoted && revoted.item.upvotesCount === 1, 'Toggling vote on must increment count.');
  console.log('✓ Test 6 Passed: Suggestions & Feature Request creation, PII safety, and upvoting');

  console.log('================================================================');
  console.log('ALL 6/6 PHASE 21 COMMUNICATION & ROADMAP TESTS PASSED!');
  console.log('================================================================');
}

runCommunicationTests().catch((err) => {
  console.error('Communication Test Suite Failed:', err);
  process.exit(1);
});
