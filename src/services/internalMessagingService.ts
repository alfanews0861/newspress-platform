/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Internal Messaging Service
 * Real Firestore-backed 1-to-1 Direct Messages and Editorial Desk Channels
 * with inline Story/Edition links, strict per-user cache isolation, and live unread notifications.
 */

import {
  collection,
  doc,
  getDocs,
  onSnapshot,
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

const LOCAL_CHANNELS_KEY = 'newspress_internal_channels_v2';
const LOCAL_CHANNEL_MSGS_KEY = 'newspress_internal_channel_msgs_v2';
const LOCAL_DM_THREADS_KEY = 'newspress_direct_threads_v2';
const LOCAL_DM_MSGS_KEY = 'newspress_direct_thread_msgs_v2';

const LEGACY_DEMO_USER_IDS = new Set([
  'user-editor-chief',
  'user-news-editor',
  'user-rohan-kulkarni',
  'user-kavita-deshmukh',
  'user-vikram-mehta',
  'user-aarav-sharma',
  'user-meera-nair',
]);

type MessagingChangeListener = () => void;

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function getScopedStorageKey(baseKey: string, explicitUid?: string): string {
  const uid = explicitUid || auth?.currentUser?.uid || '';
  return uid ? `${baseKey}__uid_${uid}` : `${baseKey}__guest`;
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
  private activeScopeUid: string | null = null;

  constructor() {
    this.loadForCurrentScope();
    // Clean up legacy unscoped v1 demo caches so old fake threads never linger
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('newspress_internal_channels_v1');
        window.localStorage.removeItem('newspress_internal_channel_msgs_v1');
        window.localStorage.removeItem('newspress_direct_threads_v1');
        window.localStorage.removeItem('newspress_direct_thread_msgs_v1');
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  public syncScopeForUser(uid?: string): void {
    const fbUid = auth?.currentUser?.uid;
    if (typeof window === 'undefined' || !fbUid) return;
    const resolved = fbUid || uid || '__guest__';
    if (this.activeScopeUid === resolved) return;
    this.activeScopeUid = resolved;
    this.loadForCurrentScope(resolved === '__guest__' ? undefined : resolved);
    this.emit(false);
  }

  private loadForCurrentScope(explicitUid?: string): void {
    this.channels.clear();
    this.channelMessages.clear();
    this.directThreads.clear();
    this.directMessages.clear();

    const ch = readLocalJson<InternalChannel[]>(
      getScopedStorageKey(LOCAL_CHANNELS_KEY, explicitUid),
      []
    );
    ch.forEach((c) => {
      if (c?.channelId) this.channels.set(c.channelId, c);
    });

    const chMsgs = readLocalJson<Record<string, InternalChannelMessage[]>>(
      getScopedStorageKey(LOCAL_CHANNEL_MSGS_KEY, explicitUid),
      {}
    );
    Object.entries(chMsgs).forEach(([cid, list]) => {
      if (Array.isArray(list)) this.channelMessages.set(cid, list);
    });

    const threads = readLocalJson<DirectMessageThread[]>(
      getScopedStorageKey(LOCAL_DM_THREADS_KEY, explicitUid),
      []
    );
    threads.forEach((t) => {
      if (
        t?.threadId &&
        !LEGACY_DEMO_USER_IDS.has(t.participantA) &&
        !LEGACY_DEMO_USER_IDS.has(t.participantB)
      ) {
        this.directThreads.set(t.threadId, t);
      }
    });

    const dmMsgs = readLocalJson<Record<string, DirectThreadMessage[]>>(
      getScopedStorageKey(LOCAL_DM_MSGS_KEY, explicitUid),
      {}
    );
    Object.entries(dmMsgs).forEach(([tid, list]) => {
      if (Array.isArray(list) && this.directThreads.has(tid)) {
        this.directMessages.set(tid, list);
      }
    });
  }

  public subscribe(listener: MessagingChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(shouldPersist = true): void {
    if (shouldPersist) {
      this.persist();
    }
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    });
  }

  private persist(): void {
    const scopeUid =
      this.activeScopeUid && this.activeScopeUid !== '__guest__'
        ? this.activeScopeUid
        : auth?.currentUser?.uid;

    writeLocalJson(
      getScopedStorageKey(LOCAL_CHANNELS_KEY, scopeUid),
      Array.from(this.channels.values())
    );
    const chMsgsObj: Record<string, InternalChannelMessage[]> = {};
    this.channelMessages.forEach((v, k) => {
      chMsgsObj[k] = v.slice(-100);
    });
    writeLocalJson(getScopedStorageKey(LOCAL_CHANNEL_MSGS_KEY, scopeUid), chMsgsObj);

    writeLocalJson(
      getScopedStorageKey(LOCAL_DM_THREADS_KEY, scopeUid),
      Array.from(this.directThreads.values())
    );
    const dmMsgsObj: Record<string, DirectThreadMessage[]> = {};
    this.directMessages.forEach((v, k) => {
      dmMsgsObj[k] = v.slice(-100);
    });
    writeLocalJson(getScopedStorageKey(LOCAL_DM_MSGS_KEY, scopeUid), dmMsgsObj);
  }

  public resetForTests(): void {
    this.channels.clear();
    this.channelMessages.clear();
    this.directThreads.clear();
    this.directMessages.clear();
    this.activeScopeUid = null;
    this.emit(false);
  }
}

const msgStore = new InternalMessagingStore();

export class InternalMessagingService {
  public static subscribe(listener: MessagingChangeListener): () => void {
    return msgStore.subscribe(listener);
  }

  /**
   * Backwards-compatible no-op. Production workspaces start clean with zero fake/demo threads or channels.
   */
  public static ensureSeeded(_tenantId: string, userId: string, _userName: string): void {
    msgStore.syncScopeForUser(userId);
  }

  /**
   * Returns real workspace colleagues from local NewsroomStaffService (no hardcoded dummy contacts).
   */
  public static getDirectoryContacts(
    tenantId: string,
    excludeUserId?: string
  ): NewsroomContactPerson[] {
    const contactsMap = new Map<string, NewsroomContactPerson>();

    const staff = NewsroomStaffService.getTenantMembers(tenantId);
    const reporters = NewsroomStaffService.getTenantReporters(tenantId);
    staff.forEach((m) => {
      if (!m.userId || m.userId === excludeUserId || LEGACY_DEMO_USER_IDS.has(m.userId)) return;
      const rep = reporters.find((r) => r.userId === m.userId);
      contactsMap.set(m.userId, {
        userId: m.userId,
        displayName: rep?.byline || m.designation || m.role.replace(/_/g, ' '),
        roleLabel: m.designation || m.role.replace(/_/g, ' '),
        department: m.department || 'Editorial',
      });
    });

    return Array.from(contactsMap.values());
  }

  /**
   * Loads real team members and invited reporters for the workspace from Firestore.
   */
  public static async loadDirectoryContactsFromFirestore(
    tenantId: string,
    excludeUserId?: string
  ): Promise<NewsroomContactPerson[]> {
    const contactsMap = new Map<string, NewsroomContactPerson>();
    this.getDirectoryContacts(tenantId, excludeUserId).forEach((c) => {
      contactsMap.set(c.userId, c);
    });

    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid || !tenantId) {
      return Array.from(contactsMap.values());
    }

    try {
      const [tmSnap, nmSnap] = await Promise.all([
        getDocs(query(collection(db, 'tenantMembers'), where('tenantId', '==', tenantId), limit(50))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'newsroomMembers'), where('tenantId', '==', tenantId), limit(50))).catch(
          () => null
        ),
      ]);

      tmSnap?.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        const uid = String(d.userId || d.uid || '');
        if (!uid || uid === excludeUserId || LEGACY_DEMO_USER_IDS.has(uid)) return;
        contactsMap.set(uid, {
          userId: uid,
          displayName: String(d.displayName || d.name || d.email || 'Team Member'),
          roleLabel: String(d.organizationRole || d.role || 'Newsroom Member').replace(/_/g, ' '),
          department: String(d.department || 'Editorial Desk'),
        });
      });

      nmSnap?.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        const uid = String(d.userId || d.uid || '');
        if (!uid || uid === excludeUserId || LEGACY_DEMO_USER_IDS.has(uid)) return;
        if (!contactsMap.has(uid)) {
          contactsMap.set(uid, {
            userId: uid,
            displayName: String(d.displayName || d.byline || d.designation || 'Newsroom Staff'),
            roleLabel: String(d.designation || d.role || 'Reporter').replace(/_/g, ' '),
            department: String(d.department || 'Newsroom'),
          });
        }
      });
    } catch {
      // Fall back to local staff directory if Firestore query unavailable
    }

    return Array.from(contactsMap.values());
  }

  public static getChannels(tenantId: string, userId: string): InternalChannel[] {
    if (!userId || userId === 'guest') return [];
    msgStore.syncScopeForUser(userId);
    return Array.from(msgStore.channels.values())
      .filter((c) => {
        const isMember = c.memberIds.includes(userId) || c.createdBy === userId;
        const matchesTenant =
          !tenantId ||
          tenantId === 'default' ||
          tenantId === 'tenant-primary' ||
          c.tenantId === tenantId;
        return isMember && matchesTenant;
      })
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
    if (!userId || userId === 'guest') return [];
    msgStore.syncScopeForUser(userId);
    return Array.from(msgStore.directThreads.values())
      .filter((t) => {
        const isParticipant = t.participantA === userId || t.participantB === userId;
        const matchesTenant =
          !tenantId ||
          tenantId === 'default' ||
          tenantId === 'tenant-primary' ||
          t.tenantId === tenantId;
        return isParticipant && matchesTenant;
      })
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
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || 'desk-channel';
    const effectiveUid = auth?.currentUser?.uid || input.createdBy;
    const safeTenantId =
      input.tenantId && input.tenantId !== 'tenant-primary' && input.tenantId !== 'tenant_default'
        ? input.tenantId
        : `tenant_${effectiveUid}`;
    const channelId = sanitizeId(`ch_${safeTenantId}_${slug}_${Date.now().toString(36)}`);
    const uniqueMembers = Array.from(
      new Set([effectiveUid, ...(input.memberIds || [])].filter(Boolean))
    ).slice(0, 50);

    const channel: InternalChannel = {
      channelId,
      tenantId: safeTenantId.slice(0, 128),
      name: cleanName,
      slug,
      description: input.description?.trim().slice(0, 300) || undefined,
      deskType: input.deskType,
      createdBy: effectiveUid,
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
            // Logged structured context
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
    const senderUid = auth?.currentUser?.uid || input.senderId;
    const memberIds = Array.from(new Set([...channel.memberIds, senderUid])).slice(0, 50);

    const msg: InternalChannelMessage = {
      messageId,
      channelId: input.channelId,
      tenantId: channel.tenantId || input.tenantId,
      senderId: senderUid,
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
            // Logged structured context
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
            // Logged structured context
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
    const senderUid = auth?.currentUser?.uid || input.senderId;

    const msg: DirectThreadMessage = {
      messageId,
      threadId: input.threadId,
      tenantId: thread.tenantId || input.tenantId,
      senderId: senderUid,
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
            // Logged structured context
          }
        }
      }
    }

    // Dispatch real-time unread DM notification strictly to the recipient
    await NotificationCenterService.dispatch({
      tenantId: thread.tenantId || input.tenantId,
      recipientUserId: input.recipientId,
      category: 'message',
      type: 'DIRECT_MESSAGE_RECEIVED',
      title: `New message from ${input.senderName}`,
      message: text.slice(0, 140),
      actionUrl: `/messages?thread=${encodeURIComponent(input.threadId)}`,
      entityId: input.threadId,
    });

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

  public static attachRealtimeListeners(userId: string | null | undefined, _tenantId: string): () => void {
    if (!isFirebaseConfigured || !db || !userId || !auth?.currentUser?.uid) {
      return () => {};
    }

    const activeUid = auth.currentUser.uid;
    msgStore.syncScopeForUser(activeUid);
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
          const remoteIds = new Set<string>();
          snap.docs.forEach((d) => {
            const ch = d.data() as InternalChannel;
            if (ch?.channelId) {
              remoteIds.add(ch.channelId);
              msgStore.channels.set(ch.channelId, ch);
            }
          });
          // Keep channels synced with Firestore snapshot
          for (const existingId of Array.from(msgStore.channels.keys())) {
            if (!remoteIds.has(existingId)) {
              msgStore.channels.delete(existingId);
            }
          }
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

    const dmThreadsA = new Map<string, DirectMessageThread>();
    const dmThreadsB = new Map<string, DirectMessageThread>();

    const syncMergedThreads = () => {
      msgStore.directThreads.clear();
      dmThreadsA.forEach((t, id) => msgStore.directThreads.set(id, t));
      dmThreadsB.forEach((t, id) => msgStore.directThreads.set(id, t));
      msgStore.emit();
    };

    const dmAQuery = query(
      collection(db, 'directThreads'),
      where('participantA', '==', activeUid),
      limit(40)
    );
    unsubs.push(
      onSnapshot(
        dmAQuery,
        (snap) => {
          dmThreadsA.clear();
          snap.docs.forEach((d) => {
            const t = d.data() as DirectMessageThread;
            if (t?.threadId) dmThreadsA.set(t.threadId, t);
          });
          syncMergedThreads();
        },
        (err) => {
          if (err?.message?.includes('permission-denied')) {
            try {
              handleFirestoreError(err, OperationType.LIST, 'directThreads');
            } catch {
              // Logged
            }
          }
        }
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
          dmThreadsB.clear();
          snap.docs.forEach((d) => {
            const t = d.data() as DirectMessageThread;
            if (t?.threadId) dmThreadsB.set(t.threadId, t);
          });
          syncMergedThreads();
        },
        (err) => {
          if (err?.message?.includes('permission-denied')) {
            try {
              handleFirestoreError(err, OperationType.LIST, 'directThreads');
            } catch {
              // Logged
            }
          }
        }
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
    // No composite index required; sorted chronologically in getChannelMessages()
    const q = query(collection(db, path), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const remote = snap.docs
          .map((d) => d.data() as InternalChannelMessage)
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        msgStore.channelMessages.set(channelId, remote);
        msgStore.emit();
      },
      (err) => {
        if (err?.message?.includes('permission-denied')) {
          try {
            handleFirestoreError(err, OperationType.LIST, path);
          } catch {
            // Logged
          }
        }
      }
    );
  }

  public static attachDirectMessagesListener(threadId: string): () => void {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid || !threadId) {
      return () => {};
    }
    const path = `directThreads/${threadId}/messages`;
    // No composite index required; sorted chronologically in getDirectMessages()
    const q = query(collection(db, path), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const remote = snap.docs
          .map((d) => d.data() as DirectThreadMessage)
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        msgStore.directMessages.set(threadId, remote);
        msgStore.emit();
      },
      (err) => {
        if (err?.message?.includes('permission-denied')) {
          try {
            handleFirestoreError(err, OperationType.LIST, path);
          } catch {
            // Logged
          }
        }
      }
    );
  }

  public static resetForTests(): void {
    msgStore.resetForTests();
  }
}
