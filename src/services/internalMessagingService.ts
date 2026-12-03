/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Internal Messaging Service
 * Supports 1-to-1 Direct Messages and Editorial Desk Channels with inline Story/Edition links,
 * real-time Firestore listeners, local persistence fallback, and automatic unread notifications.
 */

import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  limit,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import {
  DeskChannelType,
  DirectMessageThread,
  DirectThreadMessage,
  InternalChannel,
  InternalChannelMessage,
  LinkedEntityType,
  NewsroomContactPerson,
} from '../types/communication';
import { NewsroomStaffService } from './newsroomStaffService';
import { NotificationCenterService } from './notificationCenterService';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { readLocalJson, writeLocalJson } from '../utils/localStore';

const LOCAL_CHANNELS_KEY = 'newspress_internal_channels_v1';
const LOCAL_CHANNEL_MSGS_KEY = 'newspress_internal_channel_msgs_v1';
const LOCAL_DM_THREADS_KEY = 'newspress_direct_threads_v1';
const LOCAL_DM_MSGS_KEY = 'newspress_direct_thread_msgs_v1';

type MessagingChangeListener = () => void;

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function buildDirectThreadId(tenantId: string, uidA: string, uidB: string): string {
  const sorted = [sanitizeId(uidA), sanitizeId(uidB)].sort();
  return sanitizeId(`dm_${tenantId}_${sorted[0]}_${sorted[1]}`).slice(0, 128);
}

class InternalMessagingStore {
  public channels: Map<string, InternalChannel> = new Map();
  public channelMessages: Map<string, InternalChannelMessage[]> = new Map();
  public directThreads: Map<string, DirectMessageThread> = new Map();
  public directMessages: Map<string, DirectThreadMessage[]> = new Map();
  private listeners: Set<MessagingChangeListener> = new Set();
  private seededTenants: Set<string> = new Set();

  constructor() {
    const ch = readLocalJson<InternalChannel[]>(LOCAL_CHANNELS_KEY, []);
    ch.forEach((c) => c?.channelId && this.channels.set(c.channelId, c));

    const chMsgs = readLocalJson<Record<string, InternalChannelMessage[]>>(LOCAL_CHANNEL_MSGS_KEY, {});
    Object.entries(chMsgs).forEach(([cid, list]) => {
      if (Array.isArray(list)) this.channelMessages.set(cid, list);
    });

    const threads = readLocalJson<DirectMessageThread[]>(LOCAL_DM_THREADS_KEY, []);
    threads.forEach((t) => t?.threadId && this.directThreads.set(t.threadId, t));

    const dmMsgs = readLocalJson<Record<string, DirectThreadMessage[]>>(LOCAL_DM_MSGS_KEY, {});
    Object.entries(dmMsgs).forEach(([tid, list]) => {
      if (Array.isArray(list)) this.directMessages.set(tid, list);
    });
  }

  public subscribe(listener: MessagingChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(): void {
    this.persist();
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    });
  }

  private persist(): void {
    writeLocalJson(LOCAL_CHANNELS_KEY, Array.from(this.channels.values()));
    const chMsgsObj: Record<string, InternalChannelMessage[]> = {};
    this.channelMessages.forEach((v, k) => {
      chMsgsObj[k] = v.slice(-100);
    });
    writeLocalJson(LOCAL_CHANNEL_MSGS_KEY, chMsgsObj);

    writeLocalJson(LOCAL_DM_THREADS_KEY, Array.from(this.directThreads.values()));
    const dmMsgsObj: Record<string, DirectThreadMessage[]> = {};
    this.directMessages.forEach((v, k) => {
      dmMsgsObj[k] = v.slice(-100);
    });
    writeLocalJson(LOCAL_DM_MSGS_KEY, dmMsgsObj);
  }

  public ensureSeeded(tenantId: string, currentUserId: string, currentUserName: string): void {
    if (!tenantId || !currentUserId) return;
    const seedKey = `${tenantId}_${currentUserId}`;
    if (this.seededTenants.has(seedKey)) return;
    this.seededTenants.add(seedKey);

    const existingChannels = Array.from(this.channels.values()).filter((c) => c.tenantId === tenantId);
    const nowMs = Date.now();
    const isoAgo = (mins: number) => new Date(nowMs - mins * 60_000).toISOString();

    if (existingChannels.length === 0) {
      const defaultChannels: InternalChannel[] = [
        {
          channelId: sanitizeId(`ch_${tenantId}_editorial`),
          tenantId,
          name: 'Editorial Desk',
          slug: 'editorial-desk',
          description: 'Front-page story sign-offs, headline copy fitting, and breaking assignments.',
          deskType: 'editorial',
          createdBy: currentUserId,
          memberIds: [currentUserId, 'user-editor-chief', 'user-news-editor', 'user-aarav-sharma'],
          lastMessagePreview: 'Lead Metro Rail story cleared fact-check; ready for front-page slot.',
          lastMessageAt: isoAgo(18),
          createdAt: isoAgo(720),
          updatedAt: isoAgo(18),
        },
        {
          channelId: sanitizeId(`ch_${tenantId}_production`),
          tenantId,
          name: 'Print Production Desk',
          slug: 'print-production',
          description: 'Page layout locks, preflight PDF verification, and rotary press dispatch cutoff.',
          deskType: 'production',
          createdBy: currentUserId,
          memberIds: [currentUserId, 'user-editor-chief', 'user-rohan-kulkarni'],
          lastMessagePreview: 'Pages 1-8 PDF proof verified. Press cutoff remains 10:00 PM IST.',
          lastMessageAt: isoAgo(45),
          createdAt: isoAgo(720),
          updatedAt: isoAgo(45),
        },
        {
          channelId: sanitizeId(`ch_${tenantId}_city`),
          tenantId,
          name: 'City & Bureau Desk',
          slug: 'city-bureau',
          description: 'Regional correspondents, civic beats, and field photo dispatches.',
          deskType: 'city',
          createdBy: currentUserId,
          memberIds: [currentUserId, 'user-news-editor', 'user-meera-nair', 'user-kavita-deshmukh'],
          lastMessagePreview: 'Updated municipal budget charts uploaded to media bin.',
          lastMessageAt: isoAgo(130),
          createdAt: isoAgo(720),
          updatedAt: isoAgo(130),
        },
      ];

      defaultChannels.forEach((c) => {
        this.channels.set(c.channelId, c);
      });

      const edChId = defaultChannels[0].channelId;
      this.channelMessages.set(edChId, [
        {
          messageId: sanitizeId(`cmsg_${edChId}_1`),
          channelId: edChId,
          tenantId,
          senderId: 'user-news-editor',
          senderName: 'Meera Nair',
          senderRole: 'Senior News Editor',
          body: 'Good morning desk — please prioritize the Civic Infrastructure dispatch for the 4-column lead slot today.',
          linkedEntityType: 'story',
          linkedEntityId: 'story-civic-infra',
          linkedEntityTitle: 'Civic Infrastructure Budget Approved for Metro Corridors',
          memberIds: defaultChannels[0].memberIds,
          createdAt: isoAgo(65),
        },
        {
          messageId: sanitizeId(`cmsg_${edChId}_2`),
          channelId: edChId,
          tenantId,
          senderId: 'user-editor-chief',
          senderName: 'Aarav Sharma',
          senderRole: 'Editor-in-Chief',
          body: 'Lead Metro Rail story cleared fact-check; ready for front-page slot.',
          linkedEntityType: 'edition',
          linkedEntityId: 'ed-morning-main',
          linkedEntityTitle: 'Morning Main Edition — Page 1',
          memberIds: defaultChannels[0].memberIds,
          createdAt: isoAgo(18),
        },
      ]);

      const prodChId = defaultChannels[1].channelId;
      this.channelMessages.set(prodChId, [
        {
          messageId: sanitizeId(`cmsg_${prodChId}_1`),
          channelId: prodChId,
          tenantId,
          senderId: 'user-rohan-kulkarni',
          senderName: 'Rohan Kulkarni',
          senderRole: 'Print Production Lead',
          body: 'Pages 1-8 PDF proof verified. Press cutoff remains 10:00 PM IST.',
          linkedEntityType: 'edition',
          linkedEntityId: 'ed-morning-main',
          linkedEntityTitle: 'Morning Main Edition',
          memberIds: defaultChannels[1].memberIds,
          createdAt: isoAgo(45),
        },
      ]);
    }

    // Seed one starter 1-to-1 DM thread if user has none
    const userThreads = Array.from(this.directThreads.values()).filter(
      (t) => t.tenantId === tenantId && (t.participantA === currentUserId || t.participantB === currentUserId)
    );
    if (userThreads.length === 0) {
      const peerId = currentUserId === 'user-editor-chief' ? 'user-news-editor' : 'user-editor-chief';
      const peerName = currentUserId === 'user-editor-chief' ? 'Meera Nair' : 'Aarav Sharma';
      const peerRole = currentUserId === 'user-editor-chief' ? 'Senior News Editor' : 'Editor-in-Chief';
      const threadId = buildDirectThreadId(tenantId, currentUserId, peerId);
      const isUserA = sanitizeId(currentUserId) < sanitizeId(peerId);

      const thread: DirectMessageThread = {
        threadId,
        tenantId,
        participantA: isUserA ? currentUserId : peerId,
        participantB: isUserA ? peerId : currentUserId,
        participantAName: isUserA ? currentUserName : peerName,
        participantBName: isUserA ? peerName : currentUserName,
        participantARole: isUserA ? 'Newsroom Member' : peerRole,
        participantBRole: isUserA ? peerRole : 'Newsroom Member',
        lastMessagePreview: 'Please share the finalized headline update before 6 PM.',
        lastMessageAt: isoAgo(32),
        unreadCountA: isUserA ? 1 : 0,
        unreadCountB: isUserA ? 0 : 1,
        createdAt: isoAgo(240),
        updatedAt: isoAgo(32),
      };
      this.directThreads.set(threadId, thread);
      this.directMessages.set(threadId, [
        {
          messageId: sanitizeId(`dmsg_${threadId}_1`),
          threadId,
          tenantId,
          senderId: peerId,
          recipientId: currentUserId,
          senderName: peerName,
          body: 'Please share the finalized headline update before 6 PM so we can lock Page 1.',
          linkedEntityType: 'edition',
          linkedEntityId: 'ed-morning-main',
          linkedEntityTitle: 'Morning Main Edition',
          read: false,
          createdAt: isoAgo(32),
        },
      ]);
    }

    this.persist();
  }
}

const msgStore = new InternalMessagingStore();

export class InternalMessagingService {
  public static subscribe(listener: MessagingChangeListener): () => void {
    return msgStore.subscribe(listener);
  }

  public static ensureSeeded(tenantId: string, userId: string, userName: string): void {
    msgStore.ensureSeeded(tenantId, userId, userName);
  }

  public static getDirectoryContacts(
    tenantId: string,
    excludeUserId?: string
  ): NewsroomContactPerson[] {
    const contactsMap = new Map<string, NewsroomContactPerson>();

    const staff = NewsroomStaffService.getTenantMembers(tenantId);
    const reporters = NewsroomStaffService.getTenantReporters(tenantId);
    staff.forEach((m) => {
      if (m.userId === excludeUserId) return;
      const rep = reporters.find((r) => r.userId === m.userId);
      contactsMap.set(m.userId, {
        userId: m.userId,
        displayName: rep?.byline || m.designation || m.role.replace(/_/g, ' '),
        roleLabel: m.designation || m.role.replace(/_/g, ' '),
        department: m.department || 'Editorial',
      });
    });

    const standardDirectory: NewsroomContactPerson[] = [
      {
        userId: 'user-editor-chief',
        displayName: 'Aarav Sharma',
        roleLabel: 'Editor-in-Chief',
        department: 'Editorial Desk',
      },
      {
        userId: 'user-news-editor',
        displayName: 'Meera Nair',
        roleLabel: 'Senior News Editor',
        department: 'City & Bureau Desk',
      },
      {
        userId: 'user-rohan-kulkarni',
        displayName: 'Rohan Kulkarni',
        roleLabel: 'Print Production Lead',
        department: 'Print Production Desk',
      },
      {
        userId: 'user-kavita-deshmukh',
        displayName: 'Kavita Deshmukh',
        roleLabel: 'Special Correspondent',
        department: 'Investigative Desk',
      },
      {
        userId: 'user-vikram-mehta',
        displayName: 'Vikram Mehta',
        roleLabel: 'Broadcast Desk Producer',
        department: 'Television News Studio',
      },
    ];

    standardDirectory.forEach((c) => {
      if (c.userId !== excludeUserId && !contactsMap.has(c.userId)) {
        contactsMap.set(c.userId, c);
      }
    });

    return Array.from(contactsMap.values());
  }

  public static getChannels(tenantId: string, userId: string): InternalChannel[] {
    return Array.from(msgStore.channels.values())
      .filter((c) => c.tenantId === tenantId && (!userId || c.memberIds.includes(userId) || c.createdBy === userId))
      .sort((a, b) => {
        const ta = new Date(a.lastMessageAt || a.updatedAt).getTime();
        const tb = new Date(b.lastMessageAt || b.updatedAt).getTime();
        return tb - ta;
      });
  }

  public static getChannelMessages(channelId: string): InternalChannelMessage[] {
    return [...(msgStore.channelMessages.get(channelId) || [])].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }

  public static getDirectThreads(tenantId: string, userId: string): DirectMessageThread[] {
    return Array.from(msgStore.directThreads.values())
      .filter((t) => t.tenantId === tenantId && (t.participantA === userId || t.participantB === userId))
      .sort((a, b) => {
        const ta = new Date(a.lastMessageAt || a.updatedAt).getTime();
        const tb = new Date(b.lastMessageAt || b.updatedAt).getTime();
        return tb - ta;
      });
  }

  public static getDirectMessages(threadId: string): DirectThreadMessage[] {
    return [...(msgStore.directMessages.get(threadId) || [])].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }

  public static getTotalUnreadDirectCount(tenantId: string, userId: string): number {
    return this.getDirectThreads(tenantId, userId).reduce((sum, t) => {
      if (t.participantA === userId) return sum + (t.unreadCountA || 0);
      if (t.participantB === userId) return sum + (t.unreadCountB || 0);
      return sum;
    }, 0);
  }

  public static async createChannel(input: {
    tenantId: string;
    name: string;
    description?: string;
    deskType: DeskChannelType;
    createdBy: string;
    memberIds?: string[];
  }): Promise<InternalChannel> {
    const cleanName = input.name.trim().slice(0, 100);
    if (!cleanName) throw new Error('Channel name is required.');

    const now = new Date().toISOString();
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'desk-channel';
    const channelId = sanitizeId(`ch_${input.tenantId}_${slug}_${Date.now().toString(36)}`);
    const uniqueMembers = Array.from(
      new Set([input.createdBy, ...(input.memberIds || [])].filter(Boolean))
    ).slice(0, 50);

    const channel: InternalChannel = {
      channelId,
      tenantId: input.tenantId.slice(0, 128),
      name: cleanName,
      slug,
      description: input.description?.trim().slice(0, 300) || undefined,
      deskType: input.deskType,
      createdBy: input.createdBy,
      memberIds: uniqueMembers,
      createdAt: now,
      updatedAt: now,
    };

    msgStore.channels.set(channelId, channel);
    msgStore.emit();

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const path = `internalChannels/${channelId}`;
      try {
        const payload: Record<string, unknown> = {
          channelId: channel.channelId,
          tenantId: channel.tenantId,
          name: channel.name,
          slug: channel.slug,
          deskType: channel.deskType,
          createdBy: auth.currentUser.uid,
          memberIds: Array.from(new Set([auth.currentUser.uid, ...uniqueMembers])).slice(0, 50),
          createdAt: channel.createdAt,
          updatedAt: channel.updatedAt,
        };
        if (channel.description) payload.description = channel.description;
        await setDoc(doc(db, 'internalChannels', channelId), payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, path);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return channel;
  }

  public static async sendChannelMessage(input: {
    channelId: string;
    tenantId: string;
    senderId: string;
    senderName: string;
    senderRole?: string;
    body: string;
    linkedEntityType?: LinkedEntityType;
    linkedEntityId?: string;
    linkedEntityTitle?: string;
  }): Promise<InternalChannelMessage> {
    const text = input.body.trim().slice(0, 2000);
    if (!text) throw new Error('Message cannot be empty.');

    const channel = msgStore.channels.get(input.channelId);
    if (!channel) throw new Error('Editorial desk channel not found.');

    const now = new Date().toISOString();
    const messageId = sanitizeId(`cmsg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    const memberIds = Array.from(new Set([...channel.memberIds, input.senderId])).slice(0, 50);

    const msg: InternalChannelMessage = {
      messageId,
      channelId: input.channelId,
      tenantId: input.tenantId,
      senderId: input.senderId,
      senderName: input.senderName.slice(0, 120),
      senderRole: input.senderRole?.slice(0, 64),
      body: text,
      linkedEntityType: input.linkedEntityType || 'none',
      linkedEntityId: input.linkedEntityId?.slice(0, 128),
      linkedEntityTitle: input.linkedEntityTitle?.slice(0, 180),
      memberIds,
      createdAt: now,
    };

    const list = msgStore.channelMessages.get(input.channelId) || [];
    list.push(msg);
    msgStore.channelMessages.set(input.channelId, list);

    msgStore.channels.set(input.channelId, {
      ...channel,
      memberIds,
      lastMessagePreview: text.slice(0, 240),
      lastMessageAt: now,
      updatedAt: now,
    });
    msgStore.emit();

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const msgPath = `internalChannels/${input.channelId}/messages/${messageId}`;
      try {
        const payload: Record<string, unknown> = {
          messageId: msg.messageId,
          channelId: msg.channelId,
          tenantId: msg.tenantId,
          senderId: auth.currentUser.uid,
          senderName: msg.senderName,
          body: msg.body,
          memberIds,
          createdAt: msg.createdAt,
        };
        if (msg.senderRole) payload.senderRole = msg.senderRole;
        if (msg.linkedEntityType && msg.linkedEntityType !== 'none') {
          payload.linkedEntityType = msg.linkedEntityType;
          if (msg.linkedEntityId) payload.linkedEntityId = msg.linkedEntityId;
          if (msg.linkedEntityTitle) payload.linkedEntityTitle = msg.linkedEntityTitle;
        }
        await setDoc(doc(db, 'internalChannels', input.channelId, 'messages', messageId), payload);
        await updateDoc(doc(db, 'internalChannels', input.channelId), {
          lastMessagePreview: text.slice(0, 240),
          lastMessageAt: now,
          updatedAt: now,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes('permission-denied') || errMsg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, msgPath);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return msg;
  }

  public static async getOrCreateDirectThread(input: {
    tenantId: string;
    currentUserId: string;
    currentUserName: string;
    currentUserRole?: string;
    peerUserId: string;
    peerUserName: string;
    peerUserRole?: string;
  }): Promise<DirectMessageThread> {
    if (input.currentUserId === input.peerUserId) {
      throw new Error('Cannot start a direct thread with yourself.');
    }

    const threadId = buildDirectThreadId(input.tenantId, input.currentUserId, input.peerUserId);
    const existing = msgStore.directThreads.get(threadId);
    if (existing) return existing;

    const isCurrentA = sanitizeId(input.currentUserId) < sanitizeId(input.peerUserId);
    const now = new Date().toISOString();

    const thread: DirectMessageThread = {
      threadId,
      tenantId: input.tenantId.slice(0, 128),
      participantA: isCurrentA ? input.currentUserId : input.peerUserId,
      participantB: isCurrentA ? input.peerUserId : input.currentUserId,
      participantAName: (isCurrentA ? input.currentUserName : input.peerUserName).slice(0, 120),
      participantBName: (isCurrentA ? input.peerUserName : input.currentUserName).slice(0, 120),
      participantARole: (isCurrentA ? input.currentUserRole : input.peerUserRole)?.slice(0, 64),
      participantBRole: (isCurrentA ? input.peerUserRole : input.currentUserRole)?.slice(0, 64),
      unreadCountA: 0,
      unreadCountB: 0,
      createdAt: now,
      updatedAt: now,
    };

    msgStore.directThreads.set(threadId, thread);
    msgStore.emit();

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const path = `directThreads/${threadId}`;
      try {
        const payload: Record<string, unknown> = {
          threadId: thread.threadId,
          tenantId: thread.tenantId,
          participantA: thread.participantA,
          participantB: thread.participantB,
          participantAName: thread.participantAName,
          participantBName: thread.participantBName,
          unreadCountA: 0,
          unreadCountB: 0,
          createdAt: thread.createdAt,
          updatedAt: thread.updatedAt,
        };
        if (thread.participantARole) payload.participantARole = thread.participantARole;
        if (thread.participantBRole) payload.participantBRole = thread.participantBRole;
        await setDoc(doc(db, 'directThreads', threadId), payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, path);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return thread;
  }

  public static async sendDirectMessage(input: {
    threadId: string;
    tenantId: string;
    senderId: string;
    senderName: string;
    recipientId: string;
    body: string;
    linkedEntityType?: LinkedEntityType;
    linkedEntityId?: string;
    linkedEntityTitle?: string;
  }): Promise<DirectThreadMessage> {
    const text = input.body.trim().slice(0, 2000);
    if (!text) throw new Error('Message cannot be empty.');

    const thread = msgStore.directThreads.get(input.threadId);
    if (!thread) throw new Error('Direct message thread not found.');

    const now = new Date().toISOString();
    const messageId = sanitizeId(`dmsg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);

    const msg: DirectThreadMessage = {
      messageId,
      threadId: input.threadId,
      tenantId: input.tenantId,
      senderId: input.senderId,
      recipientId: input.recipientId,
      senderName: input.senderName.slice(0, 120),
      body: text,
      linkedEntityType: input.linkedEntityType || 'none',
      linkedEntityId: input.linkedEntityId?.slice(0, 128),
      linkedEntityTitle: input.linkedEntityTitle?.slice(0, 180),
      read: false,
      createdAt: now,
    };

    const list = msgStore.directMessages.get(input.threadId) || [];
    list.push(msg);
    msgStore.directMessages.set(input.threadId, list);

    const isRecipientA = thread.participantA === input.recipientId;
    const nextUnreadA = isRecipientA ? (thread.unreadCountA || 0) + 1 : thread.unreadCountA || 0;
    const nextUnreadB = !isRecipientA ? (thread.unreadCountB || 0) + 1 : thread.unreadCountB || 0;

    msgStore.directThreads.set(input.threadId, {
      ...thread,
      lastMessagePreview: text.slice(0, 240),
      lastMessageAt: now,
      unreadCountA: nextUnreadA,
      unreadCountB: nextUnreadB,
      updatedAt: now,
    });
    msgStore.emit();

    // Dispatch real-time unread DM notification for recipient
    await NotificationCenterService.dispatch({
      tenantId: input.tenantId,
      recipientUserId: input.recipientId,
      category: 'message',
      type: 'DIRECT_MESSAGE_RECEIVED',
      title: `New message from ${input.senderName}`,
      message: text.slice(0, 140),
      actionUrl: `/messages?thread=${encodeURIComponent(input.threadId)}`,
      entityId: input.threadId,
    });

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const msgPath = `directThreads/${input.threadId}/messages/${messageId}`;
      try {
        const payload: Record<string, unknown> = {
          messageId: msg.messageId,
          threadId: msg.threadId,
          tenantId: msg.tenantId,
          senderId: auth.currentUser.uid,
          recipientId: msg.recipientId,
          senderName: msg.senderName,
          body: msg.body,
          read: false,
          createdAt: msg.createdAt,
        };
        if (msg.linkedEntityType && msg.linkedEntityType !== 'none') {
          payload.linkedEntityType = msg.linkedEntityType;
          if (msg.linkedEntityId) payload.linkedEntityId = msg.linkedEntityId;
          if (msg.linkedEntityTitle) payload.linkedEntityTitle = msg.linkedEntityTitle;
        }
        await setDoc(doc(db, 'directThreads', input.threadId, 'messages', messageId), payload);
        await updateDoc(doc(db, 'directThreads', input.threadId), {
          lastMessagePreview: text.slice(0, 240),
          lastMessageAt: now,
          unreadCountA: nextUnreadA,
          unreadCountB: nextUnreadB,
          updatedAt: now,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes('permission-denied') || errMsg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, msgPath);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return msg;
  }

  public static async markDirectThreadRead(threadId: string, viewerUserId: string): Promise<void> {
    const thread = msgStore.directThreads.get(threadId);
    if (!thread) return;

    const now = new Date().toISOString();
    const isViewerA = thread.participantA === viewerUserId;
    const isViewerB = thread.participantB === viewerUserId;
    if (!isViewerA && !isViewerB) return;

    const updated: DirectMessageThread = {
      ...thread,
      unreadCountA: isViewerA ? 0 : thread.unreadCountA || 0,
      unreadCountB: isViewerB ? 0 : thread.unreadCountB || 0,
      updatedAt: now,
    };
    msgStore.directThreads.set(threadId, updated);

    const msgs = msgStore.directMessages.get(threadId) || [];
    msgs.forEach((m) => {
      if (m.recipientId === viewerUserId) {
        m.read = true;
      }
    });
    msgStore.emit();

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      try {
        await updateDoc(doc(db, 'directThreads', threadId), {
          unreadCountA: updated.unreadCountA,
          unreadCountB: updated.unreadCountB,
          updatedAt: now,
        });
      } catch {
        // Non-blocking
      }
    }
  }

  public static attachRealtimeListeners(userId: string | null | undefined, tenantId: string): () => void {
    if (!isFirebaseConfigured || !db || !userId || !auth?.currentUser?.uid) {
      return () => {};
    }

    const activeUid = auth.currentUser.uid;
    const unsubs: Array<() => void> = [];

    const chQuery = query(
      collection(db, 'internalChannels'),
      where('memberIds', 'array-contains', activeUid),
      limit(40)
    );
    unsubs.push(
      onSnapshot(
        chQuery,
        (snap) => {
          snap.docs.forEach((d) => {
            const ch = d.data() as InternalChannel;
            if (ch.tenantId === tenantId) {
              msgStore.channels.set(ch.channelId, ch);
            }
          });
          msgStore.emit();
        },
        (err) => {
          if (err?.message?.includes('permission-denied')) {
            try {
              handleFirestoreError(err, OperationType.LIST, 'internalChannels');
            } catch {
              // Logged
            }
          }
        }
      )
    );

    const dmAQuery = query(
      collection(db, 'directThreads'),
      where('participantA', '==', activeUid),
      limit(40)
    );
    unsubs.push(
      onSnapshot(
        dmAQuery,
        (snap) => {
          snap.docs.forEach((d) => {
            const t = d.data() as DirectMessageThread;
            if (t.tenantId === tenantId) {
              msgStore.directThreads.set(t.threadId, t);
            }
          });
          msgStore.emit();
        },
        () => {}
      )
    );

    const dmBQuery = query(
      collection(db, 'directThreads'),
      where('participantB', '==', activeUid),
      limit(40)
    );
    unsubs.push(
      onSnapshot(
        dmBQuery,
        (snap) => {
          snap.docs.forEach((d) => {
            const t = d.data() as DirectMessageThread;
            if (t.tenantId === tenantId) {
              msgStore.directThreads.set(t.threadId, t);
            }
          });
          msgStore.emit();
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }

  public static attachChannelMessagesListener(channelId: string): () => void {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid || !channelId) {
      return () => {};
    }
    const path = `internalChannels/${channelId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const remote = snap.docs.map((d) => d.data() as InternalChannelMessage);
          msgStore.channelMessages.set(channelId, remote);
          msgStore.emit();
        }
      },
      () => {}
    );
  }

  public static attachDirectMessagesListener(threadId: string): () => void {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid || !threadId) {
      return () => {};
    }
    const path = `directThreads/${threadId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const remote = snap.docs.map((d) => d.data() as DirectThreadMessage);
          msgStore.directMessages.set(threadId, remote);
          msgStore.emit();
        }
      },
      () => {}
    );
  }
}
