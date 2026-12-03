/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Communication, Notifications, Internal Messaging & Feedback Types
 */

export type NotificationCategory = 'editorial' | 'edition' | 'message' | 'feedback';

export interface UnifiedNotification {
  notificationId: string;
  tenantId: string;
  recipientUserId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  message: string;
  actionUrl?: string;
  entityId?: string;
  read: boolean;
  readAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  editorialAlerts: boolean;
  editionAlerts: boolean;
  messageAlerts: boolean;
  feedbackAlerts: boolean;
}

export type DeskChannelType = 'editorial' | 'production' | 'city' | 'investigative' | 'custom';

export interface InternalChannel {
  channelId: string;
  tenantId: string;
  name: string;
  slug: string;
  description?: string;
  deskType: DeskChannelType;
  createdBy: string;
  memberIds: string[];
  lastMessagePreview?: string;
  lastMessageAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type LinkedEntityType = 'none' | 'story' | 'edition';

export interface InternalChannelMessage {
  messageId: string;
  channelId: string;
  tenantId: string;
  senderId: string;
  senderName: string;
  senderRole?: string;
  body: string;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
  linkedEntityTitle?: string;
  memberIds: string[];
  createdAt: string;
}

export interface DirectMessageThread {
  threadId: string;
  tenantId: string;
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  participantARole?: string;
  participantBRole?: string;
  lastMessagePreview?: string;
  lastMessageAt?: string;
  unreadCountA?: number;
  unreadCountB?: number;
  createdAt: string;
  updatedAt: string;
}

export interface DirectThreadMessage {
  messageId: string;
  threadId: string;
  tenantId: string;
  senderId: string;
  recipientId: string;
  senderName: string;
  body: string;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
  linkedEntityTitle?: string;
  read: boolean;
  createdAt: string;
}

export interface NewsroomContactPerson {
  userId: string;
  displayName: string;
  roleLabel: string;
  department: string;
  avatarUrl?: string;
}

export type FeatureSuggestionType = 'suggestion' | 'feature_request';
export type FeatureSuggestionImpact = 'nice_to_have' | 'daily_workflow' | 'critical_blocker';
export type FeatureSuggestionStatus =
  | 'under_review'
  | 'planned'
  | 'in_progress'
  | 'shipped'
  | 'declined';

export interface FeatureSuggestion {
  requestId: string;
  type: FeatureSuggestionType;
  module: string;
  impact: FeatureSuggestionImpact;
  title: string;
  description: string;
  status: FeatureSuggestionStatus;
  upvotesCount: number;
  authorDisplayName: string;
  authorOrganization?: string;
  authorUserId: string;
  officialResponse?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureSuggestionVote {
  voteId: string;
  requestId: string;
  voterId: string;
  createdAt: string;
}
