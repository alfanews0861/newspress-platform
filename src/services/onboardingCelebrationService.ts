/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Onboarding Celebration Service
 * Tracks first-time trial welcome and first-time settings save milestones
 * per authenticated user (uid) using localStorage, and computes accurate
 * IST publication schedules matching functions/index.js nightly batch logic.
 */

import { readLocalString, writeLocalString } from '../utils/localStore';
import type { PublicationFrequency } from '../types/edition';

const TRIAL_SEEN_PREFIX = 'youpress_onboarding_trial_unlocked_v1_';
const YT_SAVED_PREFIX = 'youpress_onboarding_yt_saved_v1_';
const PAPER_SAVED_PREFIX = 'youpress_onboarding_paper_saved_v1_';
const DELIVERY_SAVED_PREFIX = 'youpress_onboarding_delivery_saved_v1_';

export const ONBOARDING_CELEBRATION_EVENT = 'youpress:onboarding-celebration';

export interface YouTubeSetupCelebrationDetail {
  kind: 'youtube_saved';
  channelTitle?: string;
}

export interface PaperSetupCelebrationDetail {
  kind: 'paper_saved';
  brandName: string;
  frequency?: PublicationFrequency | string;
  pageCount?: number;
  paperSize?: string;
}

export interface DeliverySetupCelebrationDetail {
  kind: 'delivery_saved';
  brandName?: string;
  frequency?: PublicationFrequency | string;
  whatsappEnabled: boolean;
  telegramTargetsCount: number;
  onNightlyEdition: boolean;
  onManualRegeneration: boolean;
}

export type OnboardingCelebrationDetail =
  | { kind: 'trial_unlocked'; trialDays?: number; editionsLimit?: number; videosLimit?: number }
  | YouTubeSetupCelebrationDetail
  | PaperSetupCelebrationDetail
  | DeliverySetupCelebrationDetail;

export interface PublicationScheduleSummary {
  frequencyLabel: string;
  nextIssueDateLabel: string;
  deliveryWindowLabel: string;
  detailLine: string;
}

function safeKey(prefix: string, uid?: string | null): string {
  const clean = (uid || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${prefix}${clean}`;
}

export function hasSeenTrialUnlocked(uid?: string | null): boolean {
  if (!uid) return true;
  return readLocalString(safeKey(TRIAL_SEEN_PREFIX, uid), '') === '1';
}

export function markTrialUnlockedSeen(uid?: string | null): void {
  if (!uid) return;
  writeLocalString(safeKey(TRIAL_SEEN_PREFIX, uid), '1');
}

export function hasSeenYouTubeFirstSave(uid?: string | null): boolean {
  if (!uid) return true;
  return readLocalString(safeKey(YT_SAVED_PREFIX, uid), '') === '1';
}

export function markYouTubeFirstSaveSeen(uid?: string | null): void {
  if (!uid) return;
  writeLocalString(safeKey(YT_SAVED_PREFIX, uid), '1');
}

export function hasSeenPaperFirstSave(uid?: string | null): boolean {
  if (!uid) return true;
  return readLocalString(safeKey(PAPER_SAVED_PREFIX, uid), '') === '1';
}

export function markPaperFirstSaveSeen(uid?: string | null): void {
  if (!uid) return;
  writeLocalString(safeKey(PAPER_SAVED_PREFIX, uid), '1');
}

export function hasSeenDeliveryFirstSave(uid?: string | null): boolean {
  if (!uid) return true;
  return readLocalString(safeKey(DELIVERY_SAVED_PREFIX, uid), '') === '1';
}

export function markDeliveryFirstSaveSeen(uid?: string | null): void {
  if (!uid) return;
  writeLocalString(safeKey(DELIVERY_SAVED_PREFIX, uid), '1');
}

export function dispatchOnboardingCelebration(detail: OnboardingCelebrationDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OnboardingCelebrationDetail>(ONBOARDING_CELEBRATION_EVENT, { detail }));
}

function getIstParts(date: Date): { year: number; month: number; day: number; hour: number; weekday: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hour12: false,
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const wkMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year) || date.getUTCFullYear(),
    month: Number(map.month) || date.getUTCMonth() + 1,
    day: Number(map.day) || date.getUTCDate(),
    hour: Number(map.hour) === 24 ? 0 : Number(map.hour) || 0,
    weekday: wkMap[map.weekday] ?? date.getUTCDay(),
  };
}

function formatIstCalendarDate(year: number, month: number, day: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function addDaysIst(baseYear: number, baseMonth: number, baseDay: number, days: number): {
  year: number;
  month: number;
  day: number;
  weekday: number;
} {
  const d = new Date(Date.UTC(baseYear, baseMonth - 1, baseDay + days));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/**
 * Calculates the real next scheduled publication date & delivery window in IST,
 * matching the overnight pipeline in functions/index.js (12:05 AM -> ready before 5:00 AM IST).
 */
export function getNextPublicationSchedule(
  frequency?: PublicationFrequency | string,
  now: Date = new Date()
): PublicationScheduleSummary {
  const freq = String(frequency || 'daily').toLowerCase();
  const ist = getIstParts(now);

  // If current IST time is before 5:00 AM, today's morning run is upcoming; otherwise start checking tomorrow.
  const startOffset = ist.hour < 5 ? 0 : 1;

  if (freq === 'evening') {
    const eveningOffset = ist.hour < 18 ? 0 : 1;
    const target = addDaysIst(ist.year, ist.month, ist.day, eveningOffset);
    const label = `${eveningOffset === 0 ? 'Today, ' : 'Tomorrow, '}${formatIstCalendarDate(target.year, target.month, target.day)}`;
    return {
      frequencyLabel: 'Evening Daily Edition',
      nextIssueDateLabel: label,
      deliveryWindowLabel: 'Ready by 6:00 PM IST',
      detailLine:
        'Evening edition preparation starts automatically at 3:05 PM IST so your press-ready PDF is ready every evening by 6:00 PM IST (never generated at midnight).',
    };
  }

  if (freq === 'weekly') {
    let target = addDaysIst(ist.year, ist.month, ist.day, startOffset);
    for (let i = 0; i < 8; i++) {
      if (target.weekday === 0) break; // Sunday
      target = addDaysIst(target.year, target.month, target.day, 1);
    }
    const isToday = target.year === ist.year && target.month === ist.month && target.day === ist.day;
    return {
      frequencyLabel: 'Weekly Edition (Sundays)',
      nextIssueDateLabel: `${isToday ? 'Today, ' : ''}${formatIstCalendarDate(target.year, target.month, target.day)}`,
      deliveryWindowLabel: 'Before 5:00 AM IST',
      detailLine:
        'Every Sunday morning, edition assembly starts automatically at 12:05 AM IST so your press-ready PDF is ready before 5:00 AM IST.',
    };
  }

  if (freq === 'biweekly' || freq === 'fortnightly') {
    let target = addDaysIst(ist.year, ist.month, ist.day, startOffset);
    for (let i = 0; i < 35; i++) {
      if (target.day === 1 || target.day === 15) break;
      target = addDaysIst(target.year, target.month, target.day, 1);
    }
    const isToday = target.year === ist.year && target.month === ist.month && target.day === ist.day;
    return {
      frequencyLabel: 'Fortnightly (1st & 15th)',
      nextIssueDateLabel: `${isToday ? 'Today, ' : ''}${formatIstCalendarDate(target.year, target.month, target.day)}`,
      deliveryWindowLabel: 'Before 5:00 AM IST',
      detailLine:
        'Your edition prepares automatically overnight on the 1st and 15th of every month (12:05 AM – 5:00 AM IST).',
    };
  }

  if (freq === 'monthly') {
    let target = addDaysIst(ist.year, ist.month, ist.day, startOffset);
    for (let i = 0; i < 35; i++) {
      if (target.day === 1) break;
      target = addDaysIst(target.year, target.month, target.day, 1);
    }
    const isToday = target.year === ist.year && target.month === ist.month && target.day === ist.day;
    return {
      frequencyLabel: 'Monthly Edition (1st of Month)',
      nextIssueDateLabel: `${isToday ? 'Today, ' : ''}${formatIstCalendarDate(target.year, target.month, target.day)}`,
      deliveryWindowLabel: 'Before 5:00 AM IST',
      detailLine:
        'On the 1st of every month, your full issue assembles overnight between 12:05 AM and 5:00 AM IST.',
    };
  }

  // Default: Daily Morning
  const target = addDaysIst(ist.year, ist.month, ist.day, startOffset);
  const prefix = startOffset === 0 ? 'Today, ' : 'Tomorrow, ';
  return {
    frequencyLabel: 'Daily Morning Edition',
    nextIssueDateLabel: `${prefix}${formatIstCalendarDate(target.year, target.month, target.day)}`,
    deliveryWindowLabel: 'Before 5:00 AM IST',
    detailLine:
      'Overnight preparation begins automatically at 12:05 AM IST so your press-ready PDF is ready every morning before 5:00 AM IST.',
  };
}
