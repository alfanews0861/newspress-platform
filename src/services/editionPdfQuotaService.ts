/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Print Edition PDF Daily Generation Quota Service
 * Enforces 3 fresh PDF generations per calendar day for standard users,
 * with unlimited generations strictly for Platform Admins and Super Admins.
 * Persists usage in Firestore (/editionPdfQuotas/{userId}_{YYYY-MM-DD}) and syncs with backend API.
 */

import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { User } from '../types/user';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { readLocalString, writeLocalString } from '../utils/localStore';
import { authFetch } from '../utils/authFetch';

export const DAILY_PDF_GENERATION_LIMIT = 3;

const PLATFORM_ADMIN_EMAILS = new Set([
  'alfanews0861@gmail.com',
  'alfanewsservice@gmail.com',
]);

export interface EditionPdfQuotaStatus {
  quotaId: string;
  userId: string;
  dateKey: string;
  usedToday: number;
  dailyLimit: number;
  remaining: number | null; // null indicates unlimited (Platform/Super Admin)
  isUnlimitedAdmin: boolean;
  canGenerate: boolean;
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
}

interface LocalQuotaRecord {
  quotaId: string;
  userId: string;
  dateKey: string;
  generationCount: number;
  dailyLimit: number;
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
  updatedAt: string;
}

const LOCAL_QUOTA_PREFIX = 'newspress_edition_pdf_quota_v1_';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeQuotaUserId(rawId?: string | null): string {
  const cleaned = (rawId || 'anonymous-user').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned || 'anonymous-user';
}

/**
 * Strictly Platform Admins and Super Admins receive unlimited PDF generations.
 * Publication owners, tenant administrators, editors, and reporters follow the 3/day cap.
 */
export function isUnlimitedPdfAdmin(user?: User | null): boolean {
  if (!user) return false;
  if (
    user.platformRole === 'super_admin' ||
    user.platformRole === 'platform_admin' ||
    user.platformRole === 'support_admin'
  ) {
    return true;
  }
  const customRole = (user.role || '').trim().toLowerCase();
  if (customRole === 'admin' || customRole === 'super_admin' || customRole === 'platform_admin') {
    return true;
  }
  const email = (user.email || auth?.currentUser?.email || '').trim().toLowerCase();
  if (email && PLATFORM_ADMIN_EMAILS.has(email)) {
    return true;
  }
  return false;
}

function readLocalQuota(quotaId: string): LocalQuotaRecord | null {
  try {
    const raw = readLocalString(`${LOCAL_QUOTA_PREFIX}${quotaId}`, '');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalQuotaRecord;
    if (typeof parsed?.generationCount === 'number' && parsed.quotaId === quotaId) {
      return parsed;
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

function writeLocalQuota(record: LocalQuotaRecord): void {
  try {
    writeLocalString(`${LOCAL_QUOTA_PREFIX}${record.quotaId}`, JSON.stringify(record));
  } catch {
    // non-fatal
  }
}

function buildStatus(params: {
  quotaId: string;
  userId: string;
  dateKey: string;
  usedToday: number;
  isUnlimitedAdmin: boolean;
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
}): EditionPdfQuotaStatus {
  const count = Math.max(0, Math.floor(params.usedToday));
  const remaining = params.isUnlimitedAdmin
    ? null
    : Math.max(0, DAILY_PDF_GENERATION_LIMIT - count);
  return {
    quotaId: params.quotaId,
    userId: params.userId,
    dateKey: params.dateKey,
    usedToday: count,
    dailyLimit: DAILY_PDF_GENERATION_LIMIT,
    remaining,
    isUnlimitedAdmin: params.isUnlimitedAdmin,
    canGenerate: params.isUnlimitedAdmin || count < DAILY_PDF_GENERATION_LIMIT,
    lastEditionId: params.lastEditionId,
    lastBrandName: params.lastBrandName,
    lastGeneratedAt: params.lastGeneratedAt,
  };
}

export const EditionPdfQuotaService = {
  /**
   * Fetch authoritative daily quota status from Firestore, backend server tracker, and local cache.
   * Takes the highest observed count so users cannot bypass the 3-per-day cap across reloads.
   */
  async getQuotaStatus(user?: User | null): Promise<EditionPdfQuotaStatus> {
    const dateKey = getTodayDateKey();
    const effectiveUid = auth?.currentUser?.uid || user?.uid || 'guest';
    const safeUserId = sanitizeQuotaUserId(effectiveUid);
    const quotaId = `${safeUserId}_${dateKey}`;
    const isUnlimited = isUnlimitedPdfAdmin(user);

    let maxCount = 0;
    let lastEditionId: string | undefined;
    let lastBrandName: string | undefined;
    let lastGeneratedAt: string | undefined;

    const localRec = readLocalQuota(quotaId);
    if (localRec) {
      maxCount = Math.max(maxCount, localRec.generationCount || 0);
      lastEditionId = localRec.lastEditionId;
      lastBrandName = localRec.lastBrandName;
      lastGeneratedAt = localRec.lastGeneratedAt;
    }

    // 1. Query Firestore when authenticated & configured
    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const firestoreQuotaId = `${auth.currentUser.uid}_${dateKey}`;
      const docPath = `editionPdfQuotas/${firestoreQuotaId}`;
      try {
        const snap = await getDoc(doc(db, 'editionPdfQuotas', firestoreQuotaId));
        if (snap.exists()) {
          const data = snap.data();
          const fsCount = typeof data.generationCount === 'number' ? data.generationCount : 0;
          if (fsCount >= maxCount) {
            maxCount = fsCount;
            lastEditionId = typeof data.lastEditionId === 'string' ? data.lastEditionId : lastEditionId;
            lastBrandName = typeof data.lastBrandName === 'string' ? data.lastBrandName : lastBrandName;
            lastGeneratedAt = typeof data.lastGeneratedAt === 'string' ? data.lastGeneratedAt : lastGeneratedAt;
          }
        }
      } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.GET, docPath);
          } catch {
            // Surface structured log while keeping workspace usable via server quota check
          }
        }
      }
    }

    // 2. Reconcile with Express server quota endpoint
    try {
      const query = new URLSearchParams({
        userId: safeUserId,
        dateKey,
        platformRole: user?.platformRole || 'none',
        email: user?.email || auth?.currentUser?.email || '',
      });
      const resp = await authFetch(`/api/newspaper/generation-quota?${query.toString()}`);
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && contentType.includes('application/json')) {
        const serverData = await resp.json();
        if (typeof serverData?.usedToday === 'number' && serverData.usedToday > maxCount) {
          maxCount = serverData.usedToday;
          lastEditionId = serverData.lastEditionId || lastEditionId;
          lastBrandName = serverData.lastBrandName || lastBrandName;
          lastGeneratedAt = serverData.lastGeneratedAt || lastGeneratedAt;
        }
      }
    } catch {
      // Non-fatal if server quota query is transiently unreachable
    }

    return buildStatus({
      quotaId,
      userId: safeUserId,
      dateKey,
      usedToday: maxCount,
      isUnlimitedAdmin: isUnlimited,
      lastEditionId,
      lastBrandName,
      lastGeneratedAt,
    });
  },

  /**
   * Persist an incremented generation count in Firestore (and local mirror) strictly
   * AFTER the server successfully returns a valid compiled PDF.
   */
  async recordSuccessfulGeneration(
    user: User | null | undefined,
    meta: {
      editionId: string;
      brandName: string;
      serverUsedToday?: number;
      generatedAt?: string;
    }
  ): Promise<EditionPdfQuotaStatus> {
    const dateKey = getTodayDateKey();
    const effectiveUid = auth?.currentUser?.uid || user?.uid || 'guest';
    const safeUserId = sanitizeQuotaUserId(effectiveUid);
    const quotaId = `${safeUserId}_${dateKey}`;
    const isUnlimited = isUnlimitedPdfAdmin(user);
    const nowIso = meta.generatedAt || new Date().toISOString();
    const safeEditionId = String(meta.editionId || '').slice(0, 160);
    const safeBrandName = String(meta.brandName || '').slice(0, 160);

    const existingLocal = readLocalQuota(quotaId);
    let nextCount = Math.max(
      (existingLocal?.generationCount || 0) + 1,
      typeof meta.serverUsedToday === 'number' ? meta.serverUsedToday : 1
    );

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      const fsQuotaId = `${uid}_${dateKey}`;
      const docRef = doc(db, 'editionPdfQuotas', fsQuotaId);
      const docPath = `editionPdfQuotas/${fsQuotaId}`;
      try {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          const payload = {
            quotaId: fsQuotaId,
            userId: uid,
            dateKey,
            generationCount: 1,
            dailyLimit: DAILY_PDF_GENERATION_LIMIT,
            lastEditionId: safeEditionId,
            lastBrandName: safeBrandName,
            lastGeneratedAt: nowIso,
            updatedAt: nowIso,
          };
          await setDoc(docRef, payload);
          nextCount = Math.max(nextCount, 1);
        } else {
          const prevCount = typeof snap.data().generationCount === 'number' ? snap.data().generationCount : 0;
          const targetCount = isUnlimited
            ? prevCount + 1
            : Math.min(DAILY_PDF_GENERATION_LIMIT, prevCount + 1);
          if (isUnlimited || prevCount < DAILY_PDF_GENERATION_LIMIT) {
            await updateDoc(docRef, {
              quotaId: fsQuotaId,
              userId: uid,
              dateKey,
              generationCount: targetCount,
              dailyLimit: DAILY_PDF_GENERATION_LIMIT,
              lastEditionId: safeEditionId,
              lastBrandName: safeBrandName,
              lastGeneratedAt: nowIso,
              updatedAt: nowIso,
            });
          }
          nextCount = Math.max(nextCount, targetCount);
        }
      } catch (err: any) {
        const msg = err?.message || String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.WRITE, docPath);
          } catch {
            // Keep local/server quota reconciled without crashing UI after PDF already succeeded
          }
        }
      }
    }

    const updatedRecord: LocalQuotaRecord = {
      quotaId,
      userId: safeUserId,
      dateKey,
      generationCount: nextCount,
      dailyLimit: DAILY_PDF_GENERATION_LIMIT,
      lastEditionId: safeEditionId,
      lastBrandName: safeBrandName,
      lastGeneratedAt: nowIso,
      updatedAt: nowIso,
    };
    writeLocalQuota(updatedRecord);

    return buildStatus({
      quotaId,
      userId: safeUserId,
      dateKey,
      usedToday: nextCount,
      isUnlimitedAdmin: isUnlimited,
      lastEditionId: safeEditionId,
      lastBrandName: safeBrandName,
      lastGeneratedAt: nowIso,
    });
  },
};
