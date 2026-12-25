/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Print Edition PDF Monthly Extra Regeneration Quota Service
 *
 * Business Rule:
 * - Every calendar month includes 1 prepared overnight edition per day
 *   (e.g., 30 days = 30 daily editions, 31 days = 31 daily editions).
 * - Standard users receive 3 EXTRA regenerations per calendar month for urgent/breaking news
 *   (30+3 = 33 in a 30-day month, 31+3 = 34 in a 31-day month).
 * - Opening, viewing, or downloading the prepared overnight edition does NOT consume a credit.
 * - Platform Admins and Super Admins receive unlimited regenerations.
 *
 * Persistence:
 * - Firestore document path: /editionPdfQuotas/{userId}_{YYYY-MM}-00
 *   (uses the `-00` month-bucket dateKey suffix so it never collides with real calendar days
 *   and stays 100% compatible with existing Firestore security rules requiring YYYY-MM-DD
 *   and dailyLimit == 3, generationCount <= 3).
 * - Also syncs with backend API (/api/newspaper/generation-quota) and a local mirror.
 */

import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { User } from '../types/user';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { readLocalString, writeLocalString } from '../utils/localStore';
import { authFetch } from '../utils/authFetch';

export const MONTHLY_EXTRA_REGENERATION_LIMIT = 3;
// Legacy alias preserved for any older callers referencing the limit constant
export const DAILY_PDF_GENERATION_LIMIT = MONTHLY_EXTRA_REGENERATION_LIMIT;

const PLATFORM_ADMIN_EMAILS = new Set([
  'alfanews0861@gmail.com',
  'alfanewsservice@gmail.com',
]);

export interface EditionPdfQuotaStatus {
  quotaId: string;
  userId: string;
  monthKey: string; // YYYY-MM
  dateKey: string; // YYYY-MM-00 Firestore bucket key
  daysInMonth: number; // 28, 29, 30, or 31
  usedThisMonth: number; // extra regenerations used this month (0..3 for standard users)
  monthlyExtraLimit: number; // 3 extra regenerations per month
  totalMonthlyAllowance: number; // daysInMonth + monthlyExtraLimit (e.g., 30+3=33, 31+3=34)
  // Backward-compatible aliases used by existing components/responses
  usedToday: number;
  dailyLimit: number;
  remaining: number | null; // null indicates unlimited (Platform/Super Admin)
  isUnlimitedAdmin: boolean;
  canGenerate: boolean; // true if can perform an extra regeneration
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
}

interface LocalQuotaRecord {
  quotaId: string;
  userId: string;
  monthKey: string;
  dateKey: string;
  generationCount: number;
  monthlyExtraLimit: number;
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
  updatedAt: string;
}

const LOCAL_QUOTA_PREFIX = 'newspress_edition_pdf_monthly_regen_v2_';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(dateKeyOverride?: string): string {
  if (typeof dateKeyOverride === 'string' && /^\d{4}-\d{2}/.test(dateKeyOverride.trim())) {
    return dateKeyOverride.trim().slice(0, 7);
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getDaysInMonth(monthKey: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!year || month < 1 || month > 12) return 30;
  return new Date(year, month, 0).getDate();
}

export function getMonthlyQuotaDateKey(monthKey: string): string {
  return `${monthKey}-00`;
}

export function formatNextMonthResetLabel(monthKey?: string): string {
  const mk = monthKey && /^\d{4}-\d{2}$/.test(monthKey) ? monthKey : getCurrentMonthKey();
  const [yStr, mStr] = mk.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return 'the 1st of next month';
  const next = new Date(year, month, 1); // JS month is 0-indexed, so passing `month` gives 1st of next month
  return next.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function sanitizeQuotaUserId(rawId?: string | null): string {
  const cleaned = (rawId || 'anonymous-user').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned || 'anonymous-user';
}

/**
 * Strictly Platform Admins and Super Admins receive unlimited PDF regenerations.
 * Publication owners, tenant administrators, editors, and reporters follow the
 * monthly cap (daily overnight editions + 3 extra regenerations per month).
 */
export function isUnlimitedPdfAdmin(user?: User | null): boolean {
  const email = (auth?.currentUser?.email || user?.email || '').trim().toLowerCase();
  if (!email) return false;
  if (auth?.currentUser && auth.currentUser.emailVerified === false) return false;
  return PLATFORM_ADMIN_EMAILS.has(email);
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
  monthKey: string;
  dateKey: string;
  usedThisMonth: number;
  isUnlimitedAdmin: boolean;
  lastEditionId?: string;
  lastBrandName?: string;
  lastGeneratedAt?: string;
}): EditionPdfQuotaStatus {
  const count = Math.max(0, Math.floor(params.usedThisMonth));
  const daysInMonth = getDaysInMonth(params.monthKey);
  const remaining = params.isUnlimitedAdmin
    ? null
    : Math.max(0, MONTHLY_EXTRA_REGENERATION_LIMIT - count);
  return {
    quotaId: params.quotaId,
    userId: params.userId,
    monthKey: params.monthKey,
    dateKey: params.dateKey,
    daysInMonth,
    usedThisMonth: count,
    monthlyExtraLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
    totalMonthlyAllowance: daysInMonth + MONTHLY_EXTRA_REGENERATION_LIMIT,
    usedToday: count,
    dailyLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
    remaining,
    isUnlimitedAdmin: params.isUnlimitedAdmin,
    canGenerate: params.isUnlimitedAdmin || count < MONTHLY_EXTRA_REGENERATION_LIMIT,
    lastEditionId: params.lastEditionId,
    lastBrandName: params.lastBrandName,
    lastGeneratedAt: params.lastGeneratedAt,
  };
}

export const EditionPdfQuotaService = {
  /**
   * Fetch authoritative monthly extra regeneration quota status from Firestore,
   * backend server tracker, and local mirror.
   */
  async getQuotaStatus(user?: User | null): Promise<EditionPdfQuotaStatus> {
    const monthKey = getCurrentMonthKey();
    const bucketDateKey = getMonthlyQuotaDateKey(monthKey);
    const effectiveUid = auth?.currentUser?.uid || user?.uid || 'guest';
    const safeUserId = sanitizeQuotaUserId(effectiveUid);
    const quotaId = `${safeUserId}_${bucketDateKey}`;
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
      const firestoreQuotaId = `${auth.currentUser.uid}_${bucketDateKey}`;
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

    // 2. Reconcile with backend quota endpoint
    try {
      const query = new URLSearchParams({
        userId: safeUserId,
        monthKey,
        dateKey: bucketDateKey,
        platformRole: user?.platformRole || 'none',
        email: user?.email || auth?.currentUser?.email || '',
      });
      const resp = await authFetch(`/api/newspaper/generation-quota?${query.toString()}`);
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (resp.ok && contentType.includes('application/json')) {
        const serverData = await resp.json();
        const serverUsed =
          typeof serverData?.usedThisMonth === 'number'
            ? serverData.usedThisMonth
            : typeof serverData?.usedToday === 'number'
              ? serverData.usedToday
              : 0;
        if (serverUsed > maxCount) {
          maxCount = serverUsed;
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
      monthKey,
      dateKey: bucketDateKey,
      usedThisMonth: maxCount,
      isUnlimitedAdmin: isUnlimited,
      lastEditionId,
      lastBrandName,
      lastGeneratedAt,
    });
  },

  /**
   * Persist an incremented monthly extra regeneration count in Firestore (and local mirror)
   * strictly AFTER the server successfully returns a valid regenerated PDF.
   * Opening/viewing the prepared overnight edition does NOT call this.
   */
  async recordSuccessfulGeneration(
    user: User | null | undefined,
    meta: {
      editionId: string;
      brandName: string;
      serverUsedThisMonth?: number;
      serverUsedToday?: number;
      generatedAt?: string;
    }
  ): Promise<EditionPdfQuotaStatus> {
    const monthKey = getCurrentMonthKey();
    const bucketDateKey = getMonthlyQuotaDateKey(monthKey);
    const effectiveUid = auth?.currentUser?.uid || user?.uid || 'guest';
    const safeUserId = sanitizeQuotaUserId(effectiveUid);
    const quotaId = `${safeUserId}_${bucketDateKey}`;
    const isUnlimited = isUnlimitedPdfAdmin(user);
    const nowIso = meta.generatedAt || new Date().toISOString();
    const safeEditionId = String(meta.editionId || '').slice(0, 160);
    const safeBrandName = String(meta.brandName || '').slice(0, 160);
    const serverReported =
      typeof meta.serverUsedThisMonth === 'number'
        ? meta.serverUsedThisMonth
        : typeof meta.serverUsedToday === 'number'
          ? meta.serverUsedToday
          : undefined;

    const existingLocal = readLocalQuota(quotaId);
    let nextCount = Math.max(
      (existingLocal?.generationCount || 0) + 1,
      typeof serverReported === 'number' ? serverReported : 1
    );

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      const fsQuotaId = `${uid}_${bucketDateKey}`;
      const docRef = doc(db, 'editionPdfQuotas', fsQuotaId);
      const docPath = `editionPdfQuotas/${fsQuotaId}`;
      try {
        const snap = await getDoc(docRef);
        if (!snap.exists()) {
          const payload = {
            quotaId: fsQuotaId,
            userId: uid,
            dateKey: bucketDateKey,
            generationCount: 1,
            dailyLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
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
            : Math.min(MONTHLY_EXTRA_REGENERATION_LIMIT, prevCount + 1);
          if (isUnlimited || prevCount < MONTHLY_EXTRA_REGENERATION_LIMIT) {
            await updateDoc(docRef, {
              quotaId: fsQuotaId,
              userId: uid,
              dateKey: bucketDateKey,
              generationCount: targetCount,
              dailyLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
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
      monthKey,
      dateKey: bucketDateKey,
      generationCount: nextCount,
      monthlyExtraLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
      lastEditionId: safeEditionId,
      lastBrandName: safeBrandName,
      lastGeneratedAt: nowIso,
      updatedAt: nowIso,
    };
    writeLocalQuota(updatedRecord);

    return buildStatus({
      quotaId,
      userId: safeUserId,
      monthKey,
      dateKey: bucketDateKey,
      usedThisMonth: nextCount,
      isUnlimitedAdmin: isUnlimited,
      lastEditionId: safeEditionId,
      lastBrandName: safeBrandName,
      lastGeneratedAt: nowIso,
    });
  },
};
