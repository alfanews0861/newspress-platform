/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Real-Time Notification Center Service
 * Unifies editorial workflow alerts, print edition status alerts, internal messages,
 * and feedback roadmap updates with Firestore real-time sync and local fallback.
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
  orderBy,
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

const LOCAL_NOTIFS_KEY = 'newspress_unified_notifications_v1';
const LOCAL_PREFS_KEY = 'newspress_notification_prefs_v1';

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
  private seededTenants: Set<string> = new Set();

  constructor() {
    const saved = readLocalJson<UnifiedNotification[]>(LOCAL_NOTIFS_KEY, []);
    if (Array.isArray(saved)) {
      saved.forEach((n) => {
        if (n?.notificationId) {
          this.items.set(n.notificationId, n);
        }
      });
    }
  }

  private persistLocal(): void {
    const sorted = this.getAllSorted().slice(0, 200);
    writeLocalJson(LOCAL_NOTIFS_KEY, sorted);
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

  public replaceFirestoreRecords(records: UnifiedNotification[]): void {
    records.forEach((r) => {
      this.items.set(r.notificationId, r);
    });
    this.persistLocal();
    this.notifyListeners();
  }

  public ensureSeededForWorkspace(tenantId: string, userId: string): void {
    if (!tenantId || !userId) return;
    const key = `${tenantId}_${userId}`;
    if (this.seededTenants.has(key)) return;
    this.seededTenants.add(key);

    const existing = this.getAllSorted().filter(
      (n) => n.tenantId === tenantId && (n.recipientUserId === userId || n.recipientUserId === 'tenant_all')
    );
    if (existing.length > 0) return;

    const now = Date.now();
    const mkIso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

    const initialAlerts: UnifiedNotification[] = [
      {
        notificationId: sanitizeId(`notif_seed_ed_${tenantId}_1`),
        tenantId,
        recipientUserId: userId,
        category: 'edition',
        type: 'edition_finalized',
        title: 'Morning Main Edition Ready for Press',
        message: 'Page 1–12 preflight checks passed with zero overflow warnings. Print PDF package is ready for dispatch.',
        actionUrl: '/newspaper/editions',
        entityId: 'ed-morning-main',
        read: false,
        createdAt: mkIso(14),
        updatedAt: mkIso(14),
      },
      {
        notificationId: sanitizeId(`notif_seed_news_${tenantId}_2`),
        tenantId,
        recipientUserId: userId,
        category: 'editorial',
        type: 'NEWS_SUBMITTED',
        title: 'Story Submitted to City Desk Queue',
        message: 'Metro Rail Phase-2 commissioning report submitted by Senior Reporter for copy desk review.',
        actionUrl: '/newsroom/editorial-queue',
        entityId: 'story-metro-phase2',
        read: false,
        createdAt: mkIso(42),
        updatedAt: mkIso(42),
      },
      {
        notificationId: sanitizeId(`notif_seed_edit_${tenantId}_3`),
        tenantId,
        recipientUserId: userId,
        category: 'editorial',
        type: 'EDITOR_COMMENT_ADDED',
        title: 'Copy Desk Note on Lead Feature',
        message: 'Managing Editor requested an updated district infographic caption before front-page lock.',
        actionUrl: '/newsroom/news',
        entityId: 'story-lead-feature',
        read: false,
        createdAt: mkIso(95),
        updatedAt: mkIso(95),
      },
      {
        notificationId: sanitizeId(`notif_seed_prod_${tenantId}_4`),
        tenantId,
        recipientUserId: userId,
        category: 'edition',
        type: 'production_ready',
        title: 'Print Production Preflight Passed',
        message: 'CMYK color profile & embedded font verification completed for City Supplement.',
        actionUrl: '/production/operations',
        entityId: 'prod-city-supp',
        read: true,
        readAt: mkIso(180),
        createdAt: mkIso(210),
        updatedAt: mkIso(180),
      },
    ];

    initialAlerts.forEach((a) => this.items.set(a.notificationId, a));
    this.persistLocal();
    this.notifyListeners();
  }

  public clearForTests(): void {
    this.items.clear();
    this.seededTenants.clear();
    this.notifyListeners();
  }
}

const store = new NotificationCenterStore();

export class NotificationCenterService {
  public static subscribe(listener: NotificationListener): () => void {
    return store.subscribe(listener);
  }

  public static ensureSeeded(tenantId: string, userId: string): void {
    store.ensureSeededForWorkspace(tenantId, userId);
  }

  public static getForUser(userId: string, tenantId?: string): UnifiedNotification[] {
    return store.getAllSorted().filter((n) => {
      const matchesUser = !userId || n.recipientUserId === userId || n.recipientUserId === 'tenant_all';
      const matchesTenant = !tenantId || n.tenantId === tenantId;
      return matchesUser && matchesTenant;
    });
  }

  public static getUnreadCount(userId: string, tenantId?: string): number {
    return this.getForUser(userId, tenantId).filter((n) => !n.read).length;
  }

  public static getPreferences(userId: string): NotificationPreferences {
    const all = readLocalJson<Record<string, NotificationPreferences>>(LOCAL_PREFS_KEY, {});
    return all[userId] || { ...DEFAULT_PREFS };
  }

  public static savePreferences(userId: string, prefs: NotificationPreferences): void {
    const all = readLocalJson<Record<string, NotificationPreferences>>(LOCAL_PREFS_KEY, {});
    all[userId] = prefs;
    writeLocalJson(LOCAL_PREFS_KEY, all);
  }

  /**
   * Attaches real-time Firestore listener strictly when Firebase is configured and authenticated.
   */
  public static attachRealtimeListener(
    firebaseUid: string | null | undefined,
    tenantId: string
  ): () => void {
    if (!isFirebaseConfigured || !db || !firebaseUid || !auth?.currentUser?.uid) {
      return () => {};
    }

    const activeUid = auth.currentUser.uid;
    const colPath = 'notifications';
    const q = query(
      collection(db, colPath),
      where('recipientUserId', '==', activeUid),
      orderBy('createdAt', 'desc'),
      limit(60)
    );

    return onSnapshot(
      q,
      (snap) => {
        const docs: UnifiedNotification[] = snap.docs
          .map((d) => d.data() as UnifiedNotification)
          .filter((d) => !tenantId || d.tenantId === tenantId);
        if (docs.length > 0) {
          store.replaceFirestoreRecords(docs);
        }
      },
      (err) => {
        const msg = err?.message || String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.LIST, colPath);
          } catch {
            // Logged structured context; UI stays operational with cached local notifications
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
    const recipient = input.recipientUserId || activeFbUid || 'tenant_all';
    const category = input.category || inferCategoryFromType(input.type);
    const notificationId = sanitizeId(
      `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
    );

    const record: UnifiedNotification = {
      notificationId,
      tenantId: String(input.tenantId || 'default').slice(0, 128),
      recipientUserId: String(recipient).slice(0, 128),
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

    // Respect user notification preferences when dispatching in browser
    const prefs = this.getPreferences(record.recipientUserId);
    if (
      (category === 'editorial' && !prefs.editorialAlerts) ||
      (category === 'edition' && !prefs.editionAlerts) ||
      (category === 'message' && !prefs.messageAlerts) ||
      (category === 'feedback' && !prefs.feedbackAlerts)
    ) {
      return record;
    }

    store.upsertLocal(record);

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
            // Non-blocking for local seeded items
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
        unread
          .filter((n) => !n.notificationId.startsWith('notif_seed_'))
          .slice(0, 50)
          .forEach((n) => {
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
    if (isFirebaseConfigured && db && auth?.currentUser?.uid && !notificationId.startsWith('notif_seed_')) {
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
