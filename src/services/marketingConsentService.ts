/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Opt-In Marketing Consent & Email Preference Service
 * Ensures explicit opt-in consent is captured (unchecked by default) and stored
 * separately from workspace PII in compliance with DPDP Act 2023 & Google rules.
 */

import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { authFetch } from '../utils/authFetch';

export type MarketingConsentSource =
  | 'signup'
  | 'google_onboarding'
  | 'user_portal'
  | 'account_deletion_opt_in'
  | 'admin_import';

export interface MarketingContactRecord {
  contactId: string;
  email: string;
  consentGranted: boolean;
  consentSource: MarketingConsentSource;
  consentTextVersion: string;
  consentedAt: string;
  unsubscribedAt?: string;
  updatedAt: string;
}

export const DEFAULT_MARKETING_CONSENT_VERSION = 'YouPress-Marketing-OptIn-v1.0';

function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${input.length.toString(16).padStart(4, '0')}`.padEnd(28, '0').slice(0, 28);
}

export async function buildMarketingContactId(email: string): Promise<string> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return 'mc_unknown';
  try {
    const subtle = globalThis?.crypto?.subtle;
    if (subtle && typeof TextEncoder !== 'undefined') {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(cleanEmail));
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 28);
      return `mc_${hex}`;
    }
  } catch {
    // Fallback below if WebCrypto is unavailable
  }
  return `mc_${fallbackHashHex(cleanEmail)}`;
}

async function parseJsonSafe(resp: Response | null): Promise<any | null> {
  if (!resp) return null;
  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return null;
  try {
    return await resp.json();
  } catch {
    return null;
  }
}

export const MarketingConsentService = {
  async getMarketingStatus(emailOverride?: string): Promise<{
    consentGranted: boolean;
    contact: MarketingContactRecord | null;
  }> {
    const cleanEmail = String(emailOverride || auth?.currentUser?.email || '')
      .trim()
      .toLowerCase();
    if (!cleanEmail) {
      return { consentGranted: false, contact: null };
    }

    if (auth?.currentUser) {
      const resp = await authFetch('/api/marketing/status', { method: 'GET' }).catch(() => null);
      const data = await parseJsonSafe(resp);
      if (resp && resp.ok && data) {
        return {
          consentGranted: Boolean(data.consentGranted),
          contact: (data.contact as MarketingContactRecord | null) || null,
        };
      }
    }

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const contactId = await buildMarketingContactId(cleanEmail);
        const snap = await getDoc(doc(db, 'marketingContacts', contactId));
        if (snap.exists()) {
          const rec = snap.data() as MarketingContactRecord;
          return {
            consentGranted: Boolean(rec.consentGranted),
            contact: rec,
          };
        }
      } catch {
        // Non-fatal fallback
      }
    }

    return { consentGranted: false, contact: null };
  },

  async saveMarketingPreference(params: {
    email: string;
    consentGranted: boolean;
    consentSource: MarketingConsentSource;
    consentTextVersion?: string;
  }): Promise<MarketingContactRecord | null> {
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return null;
    }

    const version = params.consentTextVersion || DEFAULT_MARKETING_CONSENT_VERSION;
    const endpoint = params.consentGranted ? '/api/marketing/opt-in' : '/api/marketing/unsubscribe';
    const resp = await authFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        consentSource: params.consentSource,
        consentTextVersion: version,
      }),
    }).catch(() => null);

    const data = await parseJsonSafe(resp);
    let record: MarketingContactRecord | null =
      resp && resp.ok && data?.contact ? (data.contact as MarketingContactRecord) : null;

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const contactId = record?.contactId || (await buildMarketingContactId(cleanEmail));
        const ref = doc(db, 'marketingContacts', contactId);
        const existingSnap = await getDoc(ref).catch(() => null);
        const existing = existingSnap?.exists() ? (existingSnap.data() as MarketingContactRecord) : null;
        const nowIso = new Date().toISOString();

        // Only write to Firestore on unsubscribe if a record already exists (Firestore rules require consentGranted==true on non-admin create)
        if (params.consentGranted || existing) {
          const fsPayload: MarketingContactRecord = {
            contactId,
            email: cleanEmail,
            consentGranted: Boolean(params.consentGranted),
            consentSource: record?.consentSource || params.consentSource,
            consentTextVersion: record?.consentTextVersion || version,
            consentedAt: params.consentGranted
              ? record?.consentedAt || nowIso
              : existing?.consentedAt || nowIso,
            updatedAt: record?.updatedAt || nowIso,
            ...(params.consentGranted
              ? {}
              : { unsubscribedAt: record?.unsubscribedAt || nowIso }),
          };
          await setDoc(ref, fsPayload);
          record = fsPayload;
        }
      } catch (err) {
        console.warn('[MarketingConsentService] Firestore preference sync warning:', err);
      }
    }

    return record;
  },

  async deleteMarketingPreferenceForEmail(email: string): Promise<void> {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !isFirebaseConfigured || !db || !auth?.currentUser) return;
    try {
      const contactId = await buildMarketingContactId(cleanEmail);
      const ref = doc(db, 'marketingContacts', contactId);
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists()) {
        await deleteDoc(ref).catch(() => {});
      }
    } catch {
      // Best-effort cleanup
    }
  },
};
