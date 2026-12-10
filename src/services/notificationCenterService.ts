/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Real-Time Notification Center Service
 * Unifies editorial workflow alerts, print edition status alerts, internal messages,
 * and feedback roadmap updates with Firestore real-time sync and user-scoped local cache.
 */

import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  limit,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import {
  NotificationCategory,
  NotificationPreferences,
  UnifiedNotification,
} from '../types/communication';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { readLocalJson, writeLocalJson } from '../utils/localStore';

const LOCAL_NOTIFS_KEY = 'newspress_unified_notifications_v2';
const LOCAL_PREFS_KEY = 'newspress_notification_prefs_v2';

const DEFAULT_PREFS: NotificationPreferences = {
  editorialAlerts: true,
  editionAlerts: true,
  messageAlerts: true,
  feedbackAlerts: true,
};

type NotificationListener = (items: UnifiedNotification[]) => void;

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `notif_${Date.now()}`;
}

function getScopedStorageKey(baseKey: string, explicitUid?: string): string {
  const uid = explicitUid || auth?.currentUser?.uid || '';
  return uid ? `${baseKey}__uid_${uid}` : `${baseKey}__guest`;
}

export function inferCategoryFromType(type: string): NotificationCategory {
  const t = String(type || '').toLowerCase();
  if (
    t.includes('edition') ||
    t.includes('production') ||
    t.includes('preflight') ||
    t.includes('print') ||
    t.includes('correction')
  ) {
    return 'edition';
  }
  if (t.includes('message') || t.includes('dm') || t.includes('channel')) {
    return 'message';
  }
  if (t.includes('feedback') || t.includes('feature') || t.includes('suggestion')) {
    return 'feedback';
  }
  return 'editorial';
}

export function resolveActionUrl(type: string, entityId?: string): string {
  const t = String(type || '').toLowerCase();
  if (t.includes('message') || t.includes('dm') || t.includes('channel')) {
    return entityId ? `/messages?thread=${encodeURIComponent(entityId)}` : '/messages';
  }
  if (t.includes('production_ready') || t.includes('production_started') || t.includes('production_failed')) {
    return '/production/operations';
  }
  if (t.includes('edition') || t.includes('print') || t.includes('correction')) {
    return '/newspaper/editions';
  }
  if (t.includes('assignment')) {
    return '/newsroom/assignments';
  }
  if (t.includes('feedback') || t.includes('feature') || t.includes('suggestion')) {
    return '/contact?tab=roadmap';
  }
  if (t.includes('marketplace')) {
    return '/marketplace';
  }
  return '/newsroom/news';
}

class NotificationCenterStore {
  private items: Map<string, UnifiedNotification> = new Map();
  private listeners: Set<NotificationListener> = new Set();
  private activeScopeUid: string | null = null;

  constructor() {
    this.loadForCurrentScope();
    // Clean up any legacy unscoped v1 seed cache so old fake notifications never linger
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('newspress_unified_notifications_v1');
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
    this.notifyListeners();
  }

  private loadForCurrentScope(explicitUid?: string): void {
    this.items.clear();
    const saved = readLocalJson<UnifiedNotification[]>(
      getScopedStorageKey(LOCAL_NOTIFS_KEY, explicitUid),
      []
    );
    if (Array.isArray(saved)) {
      saved.forEach((n) => {
        if (n?.notificationId && !n.notificationId.startsWith('notif_seed_')) {
          this.items.set(n.notificationId, n);
        }
      });
    }
  }

  private persistLocal(): void {
    const sorted = this.getAllSorted().slice(0, 200);
    const scopeUid =
      this.activeScopeUid && this.activeScopeUid !== '__guest__'
        ? this.activeScopeUid
        : auth?.currentUser?.uid;
    writeLocalJson(getScopedStorageKey(LOCAL_NOTIFS_KEY, scopeUid), sorted);
  }

  private notifyListeners(): void {
    const snapshot = this.getAllSorted();
    this.listeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {
        // Ignore subscriber UI error
      }
    });
  }

  public getAllSorted(): UnifiedNotification[] {
    return Array.from(this.items.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener);
    listener(this.getAllSorted());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public upsertLocal(record: UnifiedNotification): void {
    this.items.set(record.notificationId, record);
    this.persistLocal();
    this.notifyListeners();
  }

  public removeLocal(notificationId: string): void {
    if (this.items.delete(notificationId)) {
      this.persistLocal();
      this.notifyListeners();
    }
  }

  /**
   * Authoritatively replaces remote notifications for the active user from Firestore snapshot.
   */
  public replaceFirestoreRecords(recipientUid: string, records: UnifiedNotification[]): void {
    // Remove previous records belonging to this recipient so deleted/empty snapshots stay accurate
    for (const [id, existing] of this.items.entries()) {
      if (existing.recipientUserId === recipientUid) {
        this.items.delete(id);
      }
    }
    records.forEach((r) => {
      if (r?.notificationId && !r.notificationId.startsWith('notif_seed_')) {
        this.items.set(r.notificationId, r);
      }
    });
    this.persistLocal();
    this.notifyListeners();
  }

  public clearForTests(): void {
    this.items.clear();
    this.activeScopeUid = null;
    this.notifyListeners();
  }
}

const store = new NotificationCenterStore();

export class NotificationCenterService {
  public static subscribe(listener: NotificationListener): () => void {
    return store.subscribe(listener);
  }

  /**
   * Kept as a backwards-compatible no-op. Production workspaces start clean with zero fake/demo alerts.
   */
  public static ensureSeeded(_tenantId: string, userId: string): void {
    store.syncScopeForUser(userId);
  }

  public static getForUser(userId: string, tenantId?: string): UnifiedNotification[] {
    if (!userId || userId === 'guest') return [];
    store.syncScopeForUser(userId);
    return store.getAllSorted().filter((n) => {
      if (n.notificationId.startsWith('notif_seed_')) return false;
      const matchesUser = n.recipientUserId === userId;
      const matchesTenant =
        !tenantId ||
        tenantId === 'default' ||
        tenantId === 'tenant-primary' ||
        !n.tenantId ||
        n.tenantId === tenantId;
      return matchesUser && matchesTenant;
    });
  }

  public static getUnreadCount(userId: string, tenantId?: string): number {
    return this.getForUser(userId, tenantId).filter((n) => !n.read).length;
  }

  public static getPreferences(userId: string): NotificationPreferences {
    const all = readLocalJson<Record<string, NotificationPreferences>>(
      getScopedStorageKey(LOCAL_PREFS_KEY, userId),
      {}
    );
    return all[userId] || { ...DEFAULT_PREFS };
  }

  public static savePreferences(userId: string, prefs: NotificationPreferences): void {
    const key = getScopedStorageKey(LOCAL_PREFS_KEY, userId);
    const all = readLocalJson<Record<string, NotificationPreferences>>(key, {});
    all[userId] = prefs;
    writeLocalJson(key, all);
  }

  /**
   * Attaches real-time Firestore listener strictly for the signed-in user's notifications.
   * Uses a single-field equality filter (no composite index required) and sorts newest-first in memory.
   */
  public static attachRealtimeListener(
    firebaseUid: string | null | undefined,
    _tenantId: string
  ): () => void {
    if (!isFirebaseConfigured || !db || !firebaseUid || !auth?.currentUser?.uid) {
      return () => {};
    }

    const activeUid = auth.currentUser.uid;
    store.syncScopeForUser(activeUid);
    const colPath = 'notifications';
    const q = query(
      collection(db, colPath),
      where('recipientUserId', '==', activeUid),
      limit(60)
    );

    return onSnapshot(
      q,
      (snap) => {
        const docs: UnifiedNotification[] = snap.docs
          .map((d) => d.data() as UnifiedNotification)
          .filter((d) => d?.recipientUserId === activeUid);
        store.replaceFirestoreRecords(activeUid, docs);
      },
      (err) => {
        const msg = err?.message || String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.LIST, colPath);
          } catch {
            // Logged structured context; UI remains operational
          }
        }
      }
    );
  }

  public static async dispatch(input: {
    tenantId: string;
    recipientUserId?: string;
    category?: NotificationCategory;
    type: string;
    title: string;
    message: string;
    actionUrl?: string;
    entityId?: string;
  }): Promise<UnifiedNotification> {
    const now = new Date().toISOString();
    const activeFbUid = auth?.currentUser?.uid;
    const recipient = input.recipientUserId || activeFbUid || '';
    const category = input.category || inferCategoryFromType(input.type);
    const notificationId = sanitizeId(
      `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    );

    const record: UnifiedNotification = {
      notificationId,
      tenantId: String(input.tenantId || (recipient ? `tenant_${recipient}` : 'default')).slice(0, 128),
      recipientUserId: String(recipient || 'unknown').slice(0, 128),
      category,
      type: String(input.type || 'editorial_update').slice(0, 64),
      title: String(input.title || 'Editorial Update').slice(0, 180),
      message: String(input.message || '').slice(0, 800) || String(input.title || 'Update').slice(0, 180),
      actionUrl: (input.actionUrl || resolveActionUrl(input.type, input.entityId)).slice(0, 240),
      entityId: input.entityId ? String(input.entityId).slice(0, 128) : undefined,
      read: false,
      createdAt: now,
      updatedAt: now,
    };

    if (!recipient) {
      return record;
    }

    // Respect user notification preferences when dispatching for the active browser user
    const prefs = this.getPreferences(record.recipientUserId);
    if (
      (category === 'editorial' && !prefs.editorialAlerts) ||
      (category === 'edition' && !prefs.editionAlerts) ||
      (category === 'message' && !prefs.messageAlerts) ||
      (category === 'feedback' && !prefs.feedbackAlerts)
    ) {
      return record;
    }

    // Only write into local in-memory/browser cache if this alert is for the currently signed-in user
    // (or in non-browser/unit test mode where Firebase auth is not active).
    if (!activeFbUid || record.recipientUserId === activeFbUid) {
      store.upsertLocal(record);
    }

    if (isFirebaseConfigured && db && activeFbUid && record.recipientUserId !== 'tenant_all') {
      const docPath = `notifications/${notificationId}`;
      try {
        const payload: Record<string, unknown> = {
          notificationId: record.notificationId,
          tenantId: record.tenantId,
          recipientUserId: record.recipientUserId,
          category: record.category,
          type: record.type,
          title: record.title,
          message: record.message,
          read: false,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        };
        if (record.actionUrl) payload.actionUrl = record.actionUrl;
        if (record.entityId) payload.entityId = record.entityId;
        await setDoc(doc(db, 'notifications', notificationId), payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, docPath);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return record;
  }

  public static async markAsRead(notificationId: string): Promise<void> {
    const existing = store.getAllSorted().find((n) => n.notificationId === notificationId);
    const now = new Date().toISOString();
    if (existing) {
      store.upsertLocal({
        ...existing,
        read: true,
        readAt: now,
        updatedAt: now,
      });
    }

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const docPath = `notifications/${notificationId}`;
      try {
        await updateDoc(doc(db, 'notifications', notificationId), {
          read: true,
          readAt: now,
          updatedAt: now,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, docPath);
          } catch {
            // Non-blocking
          }
        }
      }
    }
  }

  public static async markAllAsRead(userId: string, tenantId?: string): Promise<void> {
    const unread = this.getForUser(userId, tenantId).filter((n) => !n.read);
    if (unread.length === 0) return;

    const now = new Date().toISOString();
    unread.forEach((n) => {
      store.upsertLocal({
        ...n,
        read: true,
        readAt: now,
        updatedAt: now,
      });
    });

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      try {
        const batch = writeBatch(db);
        unread.slice(0, 50).forEach((n) => {
          batch.update(doc(db, 'notifications', n.notificationId), {
            read: true,
            readAt: now,
            updatedAt: now,
          });
        });
        await batch.commit();
      } catch {
        // Local state already updated
      }
    }
  }

  public static async removeNotification(notificationId: string): Promise<void> {
    store.removeLocal(notificationId);
    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      try {
        await deleteDoc(doc(db, 'notifications', notificationId));
      } catch {
        // Ignore if not persisted remotely
      }
    }
  }

  public static resetForTests(): void {
    store.clearForTests();
  }
}
