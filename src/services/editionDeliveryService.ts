/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client Service for Automated Edition PDF Delivery (WhatsApp Cloud API + Telegram Bot API)
 *
 * - Primary sync via authenticated /api/delivery/* endpoints (Cloud Functions in prod, Express in dev)
 * - Clean direct persistence to (default) Firestore `editionDeliverySettings/{uid}` so publisher
 *   preferences save immediately across devices even before server messaging credentials are activated
 */

import { doc, getDoc, setDoc, collection, query, where, limit, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { authFetch } from '../utils/authFetch';
import type {
  DeliveryDispatchSummary,
  DeliveryServerStatus,
  DeliverySettingsResponse,
  DeliveryTestResponse,
  EditionDeliveryLog,
  EditionDeliverySettings,
  TelegramTargetConfig,
} from '../types/editionDelivery';

const DEFAULT_SERVER_STATUS: DeliveryServerStatus = {
  whatsappConfigured: false,
  telegramConfigured: false,
  telegramBotUsername: '',
};

export function createEmptyDeliverySettings(uid = '', tenantId = ''): EditionDeliverySettings {
  return {
    uid,
    tenantId: tenantId || (uid ? `tenant_${uid}` : ''),
    whatsapp: {
      enabled: false,
      phoneNumber: '',
      consentGranted: false,
    },
    telegram: {
      enabled: false,
      targets: [],
    },
    triggers: {
      onNightlyEdition: true,
      onManualRegeneration: true,
    },
  };
}

export function normalizeIndianPhoneClient(raw: string): string {
  let digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 && /^[6-9]/.test(digits)) digits = `91${digits}`;
  return digits;
}

export function formatPhoneDisplay(raw: string): string {
  const digits = normalizeIndianPhoneClient(raw);
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
}

export function normalizeTelegramHandleClient(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/^https?:\/\/(?:www\.)?t\.me\/([a-zA-Z0-9_]{4,64})\/?$/i);
  if (match) return `@${match[1]}`;
  return trimmed;
}

export const EditionDeliveryService = {
  async loadSettings(tenantId?: string): Promise<DeliverySettingsResponse> {
    const uid = auth?.currentUser?.uid || '';
    let apiResult: DeliverySettingsResponse | null = null;

    try {
      const resp = await authFetch('/api/delivery/settings', { method: 'GET' });
      if (resp.ok) {
        const json = await resp.json();
        if (json?.success) {
          apiResult = {
            success: true,
            settings: json.settings || null,
            logs: Array.isArray(json.logs) ? json.logs : [],
            serverStatus: json.serverStatus || DEFAULT_SERVER_STATUS,
          };
        }
      }
    } catch {
      // Fall back to direct Firestore read below
    }

    let firestoreSettings: EditionDeliverySettings | null = null;
    let firestoreLogs: EditionDeliveryLog[] = [];
    if (isFirebaseConfigured && db && uid) {
      try {
        const snap = await getDoc(doc(db, 'editionDeliverySettings', uid));
        if (snap.exists()) {
          firestoreSettings = snap.data() as EditionDeliverySettings;
        }
      } catch {
        // Non-fatal
      }

      if (!apiResult || apiResult.logs.length === 0) {
        try {
          const logsQ = query(
            collection(db, 'editionDeliveryLogs'),
            where('uid', '==', uid),
            limit(25)
          );
          const logsSnap = await getDocs(logsQ);
          firestoreLogs = logsSnap.docs
            .map((d) => d.data() as EditionDeliveryLog)
            .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')));
        } catch {
          // Non-fatal
        }
      }
    }

    // Prefer the most recently updated settings record between API and Firestore
    const chosenSettings = (() => {
      if (apiResult?.settings && firestoreSettings) {
        const aTs = Date.parse(apiResult.settings.updatedAt || '') || 0;
        const fTs = Date.parse(firestoreSettings.updatedAt || '') || 0;
        return fTs > aTs ? firestoreSettings : apiResult.settings;
      }
      return apiResult?.settings || firestoreSettings || createEmptyDeliverySettings(uid, tenantId);
    })();

    const mergedLogs = (apiResult?.logs?.length ? apiResult.logs : firestoreLogs).slice(0, 25);

    return {
      success: true,
      settings: chosenSettings,
      logs: mergedLogs,
      serverStatus: apiResult?.serverStatus || DEFAULT_SERVER_STATUS,
    };
  },

  async saveSettings(payload: {
    tenantId?: string;
    whatsapp: {
      enabled: boolean;
      phoneNumber: string;
      consentGranted: boolean;
    };
    telegram: {
      enabled: boolean;
      targets: TelegramTargetConfig[];
    };
    triggers: {
      onNightlyEdition: boolean;
      onManualRegeneration: boolean;
    };
  }): Promise<DeliverySettingsResponse> {
    const uid = auth?.currentUser?.uid || '';
    const cleanedPhone = payload.whatsapp.phoneNumber.trim()
      ? normalizeIndianPhoneClient(payload.whatsapp.phoneNumber)
      : '';

    const normalizedTargets = payload.telegram.targets
      .map((t) => ({
        ...t,
        label: t.label.trim() || normalizeTelegramHandleClient(t.chatId),
        chatId: normalizeTelegramHandleClient(t.chatId),
      }))
      .filter((t) => Boolean(t.chatId));

    const requestBody = {
      tenantId: payload.tenantId || (uid ? `tenant_${uid}` : ''),
      whatsapp: {
        enabled: payload.whatsapp.enabled,
        phoneNumber: cleanedPhone,
        consentGranted: payload.whatsapp.consentGranted,
      },
      telegram: {
        enabled: payload.telegram.enabled,
        targets: normalizedTargets,
      },
      triggers: payload.triggers,
    };

    let savedSettings: EditionDeliverySettings | null = null;
    let serverStatus: DeliveryServerStatus = DEFAULT_SERVER_STATUS;
    let apiError: string | null = null;

    try {
      const resp = await authFetch('/api/delivery/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.ok && json?.success) {
        savedSettings = json.settings;
        serverStatus = json.serverStatus || DEFAULT_SERVER_STATUS;
      } else {
        apiError = json?.error || 'Could not save delivery preferences.';
        if (resp.status >= 400 && resp.status < 500) {
          throw new Error(apiError || 'Could not save delivery preferences.');
        }
      }
    } catch (err: any) {
      if (apiError && err?.message === apiError) throw err;
    }

    // Fallback direct write to (default) Firestore only if the backend API endpoint was unreachable
    if (!savedSettings && isFirebaseConfigured && db && uid) {
      const nowIso = new Date().toISOString();
      const record: EditionDeliverySettings = {
        uid,
        tenantId: requestBody.tenantId,
        whatsapp: {
          ...requestBody.whatsapp,
          ...(requestBody.whatsapp.consentGranted ? { consentedAt: nowIso } : {}),
        },
        telegram: requestBody.telegram,
        triggers: requestBody.triggers,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setDoc(doc(db, 'editionDeliverySettings', uid), record, { merge: true });
      savedSettings = record;
    }

    if (!savedSettings) {
      throw new Error(apiError || 'Please sign in to save delivery settings.');
    }

    return {
      success: true,
      settings: savedSettings,
      logs: [],
      serverStatus,
    };
  },

  /**
   * Quick helper invoked right after signup or onboarding when the user provides
   * an optional WhatsApp number and/or Telegram channel/group handle.
   */
  async saveOnboardingPreferences(params: {
    whatsappNumber?: string;
    whatsappConsent?: boolean;
    telegramHandle?: string;
    tenantId?: string;
  }): Promise<void> {
    const waPhone = normalizeIndianPhoneClient(params.whatsappNumber || '');
    const tgChat = normalizeTelegramHandleClient(params.telegramHandle || '');
    if (!waPhone && !tgChat) return;

    const enableWa = Boolean(waPhone && params.whatsappConsent);
    const targets: TelegramTargetConfig[] = tgChat
      ? [
          {
            id: `tg_primary`,
            label: tgChat,
            chatId: tgChat,
            type: tgChat.startsWith('-100') || tgChat.startsWith('-') ? 'group' : 'channel',
          },
        ]
      : [];

    await this.saveSettings({
      tenantId: params.tenantId,
      whatsapp: {
        enabled: enableWa,
        phoneNumber: waPhone,
        consentGranted: enableWa,
      },
      telegram: {
        enabled: Boolean(targets.length > 0),
        targets,
      },
      triggers: {
        onNightlyEdition: true,
        onManualRegeneration: true,
      },
    });
  },

  /**
   * Automatically subscribes new users to WhatsApp (using their contact mobile number)
   * and Telegram delivery by default when they have not configured delivery settings yet.
   * Respects existing preferences so users who later opt out are never re-subscribed.
   */
  async ensureDefaultSubscription(phoneNumber: string, tenantId?: string): Promise<void> {
    const uid = auth?.currentUser?.uid || '';
    if (!uid) return;
    const waPhone = normalizeIndianPhoneClient(phoneNumber || '');
    if (!waPhone || waPhone.length < 10) return;

    if (isFirebaseConfigured && db) {
      try {
        const snap = await getDoc(doc(db, 'editionDeliverySettings', uid));
        if (snap.exists()) {
          return;
        }
      } catch {
        // Avoid overwriting existing opt-outs if preference check fails
        return;
      }
    }

    await this.saveSettings({
      tenantId: tenantId || `tenant_${uid}`,
      whatsapp: {
        enabled: true,
        phoneNumber: waPhone,
        consentGranted: true,
      },
      telegram: {
        enabled: true,
        targets: [],
      },
      triggers: {
        onNightlyEdition: true,
        onManualRegeneration: true,
      },
    });
  },

  async sendTest(params: {
    channel: 'whatsapp' | 'telegram';
    phoneNumber?: string;
    chatId?: string;
    label?: string;
    brandName?: string;
  }): Promise<DeliveryTestResponse> {
    const resp = await authFetch('/api/delivery/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok && !json?.status) {
      throw new Error(json?.error || 'Could not send test message.');
    }
    return {
      success: Boolean(json?.success),
      status: json?.status || 'FAILED',
      message: json?.message || json?.error || 'Test completed.',
      log: json?.log || null,
      serverStatus: json?.serverStatus || DEFAULT_SERVER_STATUS,
    };
  },

  async sendEditionNow(params: {
    archiveId?: string;
    pdfUrl?: string;
    brandId?: string;
    brandName?: string;
    editionDate?: string;
    pageCount?: number;
    storyCount?: number;
  }): Promise<{ success: boolean; summary: DeliveryDispatchSummary; serverStatus: DeliveryServerStatus }> {
    const resp = await authFetch('/api/delivery/send-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(json?.error || 'Could not dispatch this edition.');
    }
    return {
      success: Boolean(json?.success),
      summary: json?.summary || {
        whatsapp: { attempted: false, status: 'SKIPPED' },
        telegram: { attempted: false, sent: 0, failed: 0, skipped: 0 },
      },
      serverStatus: json?.serverStatus || DEFAULT_SERVER_STATUS,
    };
  },
};
