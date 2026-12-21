/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * YouPress Affiliate, Referral & Strategic Partner Program Service
 */

import {
  AffiliatePartner,
  ReferralLead,
  AffiliateCommission,
  AffiliatePayoutRequest,
  AffiliateMarketingAsset,
} from '../types/affiliate';
import { auth } from './firebase';
import { authFetch } from '../utils/authFetch';
import { readLocalJson, writeLocalJson } from '../utils/localStore';

const AFFILIATE_STORAGE_KEY = 'youpress_affiliate_state_v2';
export const REFERRAL_ATTRIBUTION_DAYS = 30;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export interface AffiliateUserInput {
  uid?: string;
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
}

interface PersistedAffiliateState {
  partners: Record<string, AffiliatePartner>;
  leads: Record<string, ReferralLead[]>;
  commissions: Record<string, AffiliateCommission[]>;
  payouts: Record<string, AffiliatePayoutRequest[]>;
}

/**
 * Deterministic 32-bit FNV-1a hash converted to uppercase base36.
 * Ensures every distinct Firebase UID produces a unique, stable suffix.
 */
function hashUidToBase36(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 5);
  const part2 = (h2 >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 4);
  return `${part1}${part2}`;
}

export function normalizeReferralCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function buildPartnerCode(userId: string, email?: string | null, displayName?: string | null): string {
  const emailPrefix = (email || '')
    .split('@')[0]
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const namePrefix = (displayName || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const prefix = emailPrefix || namePrefix || 'YP';
  const uniqueSuffix = hashUidToBase36(userId);
  return `${prefix}_${uniqueSuffix}`.slice(0, 24);
}

export class AffiliateService {
  private static partners: Map<string, AffiliatePartner> = new Map();
  private static leads: Map<string, ReferralLead[]> = new Map();
  private static commissions: Map<string, AffiliateCommission[]> = new Map();
  private static payouts: Map<string, AffiliatePayoutRequest[]> = new Map();
  private static hydrated = false;

  private static readonly REFERRAL_STORAGE_KEY = 'youpress_referral_attribution_v1';

  private static hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    const saved = readLocalJson<PersistedAffiliateState | null>(AFFILIATE_STORAGE_KEY, null);
    if (!saved) return;
    if (saved.partners) {
      for (const [k, v] of Object.entries(saved.partners)) {
        this.partners.set(k, v);
      }
    }
    if (saved.leads) {
      for (const [k, v] of Object.entries(saved.leads)) {
        if (Array.isArray(v)) this.leads.set(k, v);
      }
    }
    if (saved.commissions) {
      for (const [k, v] of Object.entries(saved.commissions)) {
        if (Array.isArray(v)) this.commissions.set(k, v);
      }
    }
    if (saved.payouts) {
      for (const [k, v] of Object.entries(saved.payouts)) {
        if (Array.isArray(v)) this.payouts.set(k, v);
      }
    }
  }

  private static persist(): void {
    const partnersObj: Record<string, AffiliatePartner> = {};
    for (const [k, v] of this.partners.entries()) {
      partnersObj[k] = v;
    }
    writeLocalJson(AFFILIATE_STORAGE_KEY, {
      partners: partnersObj,
      leads: Object.fromEntries(this.leads.entries()),
      commissions: Object.fromEntries(this.commissions.entries()),
      payouts: Object.fromEntries(this.payouts.entries()),
    });
  }

  public static getReferralBaseUrl(): string {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin.replace(/\/+$/, '');
    }
    return 'https://youpress.in';
  }

  public static buildReferralLink(referralCode: string): string {
    const cleanCode = normalizeReferralCode(referralCode) || 'YOUPRESS_PARTNER';
    return `${this.getReferralBaseUrl()}/r/${cleanCode}`;
  }

  public static captureReferralCode(rawCode: string): string | null {
    this.hydrate();
    const cleanCode = normalizeReferralCode(rawCode);
    if (cleanCode.length < 3) return null;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const existingRaw = window.localStorage.getItem(this.REFERRAL_STORAGE_KEY);
        const existing = existingRaw ? JSON.parse(existingRaw) : null;
        const alreadyCapturedSame =
          existing?.code === cleanCode &&
          typeof existing?.capturedAt === 'number' &&
          Date.now() - existing.capturedAt < 60 * 60 * 1000;

        window.localStorage.setItem(
          this.REFERRAL_STORAGE_KEY,
          JSON.stringify({
            code: cleanCode,
            capturedAt: Date.now(),
            expiresAt: Date.now() + REFERRAL_ATTRIBUTION_DAYS * 24 * 60 * 60 * 1000,
          })
        );

        const currentUid = auth?.currentUser?.uid || null;
        if (!alreadyCapturedSame) {
          for (const p of this.partners.values()) {
            if (normalizeReferralCode(p.referralCode) === cleanCode) {
              // Prevent self-referral click inflation when a signed-in partner opens their own link
              if (currentUid && p.userId === currentUid) {
                break;
              }
              p.clicksCount += 1;
              p.updatedAt = new Date().toISOString();
              this.persist();
              break;
            }
          }
        }
      }
    } catch {
      // Ignore storage restrictions
    }

    return cleanCode;
  }

  public static getCapturedReferralCode(): string | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(this.REFERRAL_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.code && typeof parsed?.expiresAt === 'number' && Date.now() < parsed.expiresAt) {
        return String(parsed.code);
      }
    } catch {
      // Ignore malformed storage
    }
    return null;
  }

  public static getAffiliateProfile(userOrId?: string | AffiliateUserInput): AffiliatePartner {
    this.hydrate();
    const fbUser = auth?.currentUser || null;
    const userObj: AffiliateUserInput | null =
      typeof userOrId === 'string'
        ? { uid: userOrId }
        : userOrId || null;

    const resolvedUserId = userObj?.uid || fbUser?.uid || 'partner-self';
    const resolvedEmail = userObj?.email ?? fbUser?.email ?? '';
    const resolvedName =
      userObj?.displayName ||
      fbUser?.displayName ||
      (resolvedEmail ? resolvedEmail.split('@')[0] : '') ||
      'YouPress Partner';
    const resolvedPhone = userObj?.phoneNumber ?? fbUser?.phoneNumber ?? '';
    const affiliateId = `aff-${resolvedUserId}`;

    let partner = this.partners.get(resolvedUserId) || this.partners.get(affiliateId);

    if (!partner) {
      const now = new Date().toISOString();
      const referralCode = buildPartnerCode(resolvedUserId, resolvedEmail, resolvedName);
      partner = {
        affiliateId,
        userId: resolvedUserId,
        fullName: resolvedName,
        email: resolvedEmail,
        phone: resolvedPhone,
        referralCode,
        referralLink: this.buildReferralLink(referralCode),
        tier: 'SILVER',
        commissionRatePercent: 15,
        upiId: '',
        panNumber: '',
        totalEarnings: 0,
        availableBalance: 0,
        paidEarnings: 0,
        activeReferralsCount: 0,
        clicksCount: 0,
        conversionsCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      this.partners.set(affiliateId, partner);
      this.partners.set(resolvedUserId, partner);
      this.persist();
    } else {
      let changed = false;
      const updates: Partial<AffiliatePartner> = {};

      // Upgrade placeholder identity if real user details arrived after initial load
      if (!partner.email && resolvedEmail) {
        updates.email = resolvedEmail;
        changed = true;
      }
      if (
        (!partner.fullName || partner.fullName === 'YouPress Partner') &&
        resolvedName !== 'YouPress Partner'
      ) {
        updates.fullName = resolvedName;
        changed = true;
      }
      if (!partner.phone && resolvedPhone) {
        updates.phone = resolvedPhone;
        changed = true;
      }

      const normalizedCode = normalizeReferralCode(partner.referralCode);
      if (normalizedCode && normalizedCode !== partner.referralCode) {
        updates.referralCode = normalizedCode;
        changed = true;
      }

      // Always keep referralLink synchronized with the live origin (e.g. https://youpress.in/r/CODE)
      const effectiveCode = updates.referralCode || partner.referralCode;
      const liveLink = this.buildReferralLink(effectiveCode);
      if (partner.referralLink !== liveLink) {
        updates.referralLink = liveLink;
        changed = true;
      }

      if (changed) {
        partner = { ...partner, ...updates, updatedAt: new Date().toISOString() };
        this.partners.set(partner.affiliateId, partner);
        if (partner.userId) {
          this.partners.set(partner.userId, partner);
        }
        this.persist();
      }
    }

    return partner;
  }

  public static updateProfile(
    affiliateId: string,
    updates: Partial<AffiliatePartner>
  ): AffiliatePartner {
    this.hydrate();
    const partner = this.partners.get(affiliateId);
    if (!partner) {
      throw new Error('Affiliate partner profile not found.');
    }

    const updated: AffiliatePartner = {
      ...partner,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    if (updates.referralCode) {
      const normalized = normalizeReferralCode(updates.referralCode);
      if (normalized.length < 3) {
        throw new Error('Referral code must be at least 3 alphanumeric characters.');
      }
      updated.referralCode = normalized;
      updated.referralLink = this.buildReferralLink(normalized);
    }

    // Sustainable 12-month recurring tiers: Silver (1-10: 15%), Gold (11-25: 18%), Platinum (26+: 20%)
    if (updated.activeReferralsCount >= 26) {
      updated.tier = 'PLATINUM';
      updated.commissionRatePercent = 20;
    } else if (updated.activeReferralsCount >= 11) {
      updated.tier = 'GOLD';
      updated.commissionRatePercent = 18;
    } else {
      updated.tier = 'SILVER';
      updated.commissionRatePercent = 15;
    }

    this.partners.set(affiliateId, updated);
    if (partner.userId) {
      this.partners.set(partner.userId, updated);
    }
    this.persist();
    return updated;
  }

  public static getLeads(affiliateId: string): ReferralLead[] {
    this.hydrate();
    return this.leads.get(affiliateId) || [];
  }

  public static getCommissions(affiliateId: string): AffiliateCommission[] {
    this.hydrate();
    return this.commissions.get(affiliateId) || [];
  }

  public static getPayoutHistory(affiliateId: string): AffiliatePayoutRequest[] {
    this.hydrate();
    return this.payouts.get(affiliateId) || [];
  }

  public static requestPayout(
    affiliateId: string,
    requestedAmount: number,
    upiId: string,
    panNumber?: string
  ): AffiliatePayoutRequest {
    this.hydrate();
    const partner = this.partners.get(affiliateId);
    if (!partner) throw new Error('Affiliate partner not found');

    if (requestedAmount < 1000) {
      throw new Error('Minimum withdrawal amount is ₹1,000');
    }

    if (requestedAmount > partner.availableBalance) {
      throw new Error('Insufficient available balance in your wallet');
    }

    // Indian Income Tax Section 194H: 5% TDS with valid PAN, 20% without PAN (Sec 206AA)
    const normalizedPan = (panNumber || '').trim().toUpperCase();
    const hasValidPan = PAN_REGEX.test(normalizedPan);
    const tdsRate = hasValidPan ? 5 : 20;
    const tdsAmount = Math.round((requestedAmount * tdsRate) / 100);
    const netPayout = requestedAmount - tdsAmount;

    const payout: AffiliatePayoutRequest = {
      payoutId: `payout-${Date.now()}`,
      affiliateId,
      grossAmount: requestedAmount,
      tdsRatePercent: tdsRate,
      tdsAmount,
      netPayoutAmount: netPayout,
      payoutMethod: 'UPI',
      upiId: upiId.trim(),
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
      notes: `TDS (${tdsRate}% under ${hasValidPan ? '194H' : '206AA'}): ₹${tdsAmount} deducted. Net ₹${netPayout} to ${upiId.trim()}`,
    };

    // Reserve balance on pending request; only credit paidEarnings after settlement completes
    partner.availableBalance -= requestedAmount;
    partner.upiId = upiId.trim();
    if (hasValidPan) {
      partner.panNumber = normalizedPan;
    }
    partner.updatedAt = new Date().toISOString();

    const currentPayouts = this.payouts.get(affiliateId) || [];
    currentPayouts.unshift(payout);
    this.payouts.set(affiliateId, currentPayouts);
    this.persist();

    return payout;
  }

  /**
   * Public server-side click tracking for /r/:code or ?ref=CODE visits.
   * Works across devices/browsers without requiring visitor sign-in.
   */
  public static async trackClickServer(rawCode: string): Promise<boolean> {
    const cleanCode = normalizeReferralCode(rawCode);
    if (cleanCode.length < 3) return false;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const fbUser = auth?.currentUser;
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {
          // Proceed anonymously if token unavailable
        }
      }
      const res = await fetch('/api/affiliate/track-click', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: cleanCode }),
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      return Boolean(data?.valid);
    } catch {
      return false;
    }
  }

  /**
   * Bind the currently signed-in user to a captured referral code on the server (first-touch lock).
   */
  public static async syncAttributionToServer(
    rawCode?: string | null,
    tenantId?: string
  ): Promise<boolean> {
    const cleanCode = normalizeReferralCode(rawCode || this.getCapturedReferralCode() || '');
    if (cleanCode.length < 3 || !auth?.currentUser) return false;
    try {
      const res = await authFetch('/api/affiliate/attribute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          referralCode: cleanCode,
          tenantId,
          displayName: auth.currentUser.displayName || undefined,
        }),
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      return Boolean(data?.attributed || data?.reason === 'ALREADY_ATTRIBUTED');
    } catch {
      return false;
    }
  }

  /**
   * Fetch authoritative partner profile, leads, commissions, and payouts from Firestore backend.
   * Synchronizes local cache and gracefully falls back if offline.
   */
  public static async fetchAffiliateDashboard(
    userOrId?: string | AffiliateUserInput
  ): Promise<{
    partner: AffiliatePartner;
    leads: ReferralLead[];
    commissions: AffiliateCommission[];
    payouts: AffiliatePayoutRequest[];
    syncedFromServer: boolean;
  }> {
    this.hydrate();
    try {
      const res = await authFetch('/api/affiliate/me', { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        if (data?.partner?.affiliateId) {
          const liveLink = this.buildReferralLink(data.partner.referralCode);
          const serverPartner: AffiliatePartner = {
            ...data.partner,
            referralLink: liveLink,
          };
          const serverLeads: ReferralLead[] = Array.isArray(data.leads) ? data.leads : [];
          const serverComms: AffiliateCommission[] = Array.isArray(data.commissions) ? data.commissions : [];
          const serverPayouts: AffiliatePayoutRequest[] = Array.isArray(data.payouts) ? data.payouts : [];

          this.partners.set(serverPartner.affiliateId, serverPartner);
          if (serverPartner.userId) {
            this.partners.set(serverPartner.userId, serverPartner);
          }
          this.leads.set(serverPartner.affiliateId, serverLeads);
          this.commissions.set(serverPartner.affiliateId, serverComms);
          this.payouts.set(serverPartner.affiliateId, serverPayouts);
          this.persist();

          return {
            partner: serverPartner,
            leads: serverLeads,
            commissions: serverComms,
            payouts: serverPayouts,
            syncedFromServer: true,
          };
        }
      }
    } catch {
      // Offline or backend not deployed yet — fall back to local cache
    }

    const localPartner = this.getAffiliateProfile(userOrId);
    return {
      partner: localPartner,
      leads: this.getLeads(localPartner.affiliateId),
      commissions: this.getCommissions(localPartner.affiliateId),
      payouts: this.getPayoutHistory(localPartner.affiliateId),
      syncedFromServer: false,
    };
  }

  /**
   * Submit a payout withdrawal request to the authoritative server ledger.
   */
  public static async requestPayoutServer(
    requestedAmount: number,
    upiId: string,
    panNumber?: string
  ): Promise<AffiliatePayoutRequest> {
    const res = await authFetch('/api/affiliate/payout-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: requestedAmount,
        upiId: upiId.trim(),
        panNumber: (panNumber || '').trim().toUpperCase(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.payout) {
      throw new Error(data?.error || 'Unable to submit payout request to server.');
    }
    return data.payout as AffiliatePayoutRequest;
  }

  public static getMarketingAssets(affiliateCode: string = 'YOUPRESS_PARTNER'): AffiliateMarketingAsset[] {
    const refLink = this.buildReferralLink(affiliateCode);

    return [
      {
        assetId: 'asset-wa-national-01',
        title: 'WhatsApp Broadcast (For Publishers, Printers & Media Houses)',
        category: 'WHATSAPP',
        language: 'en',
        languageLabel: 'English',
        content: `Greetings!\n\nLooking to modernize your daily newspaper production and digital newsroom?\n\nIntroducing *YouPress Platform* — built for Indian newspapers and regional news desks:\n\n• 1-Click multi-script vector PDF broadsheet & tabloid editions\n• Headline desk, story summaries, and column copy-fitting tools\n• 1080p YouTube News Broadcast Studio with 24kHz regional anchor voice-overs\n• Free Trial includes 2 newspaper editions & 2 YouTube bulletins\n• Pay As You Go from ₹499 wallet (₹79/edition, ₹39/video) or Newsroom Pro at ₹2,999/month (+GST)\n\nStart your Free Trial with my referral link:\n${refLink}\n\nPartner Code: *${affiliateCode}*`,
      },
      {
        assetId: 'asset-wa-en-02',
        title: 'WhatsApp Message (For Editors & Digital Broadcast Creators)',
        category: 'WHATSAPP',
        language: 'en',
        languageLabel: 'English',
        content: `Hi there,\n\nProduce daily regional newspapers and 1080p YouTube news bulletins from one desk with *YouPress Platform*:\n\n• Press-ready multi-script broadsheet & tabloid PDF exports\n• 24kHz studio anchor narration, breaking tickers & custom channel watermarks\n• Start with a Free Trial (2 Editions + 2 Videos) — then Pay As You Go (₹499 wallet) or Newsroom Pro (₹2,999/mo + GST)\n\nTry it here:\n${refLink}\n\nReferral Code: *${affiliateCode}*`,
      },
      {
        assetId: 'asset-pitch-dtp-03',
        title: 'Email & Letter Pitch (For Printing Presses & DTP Centers)',
        category: 'EMAIL_TEMPLATE',
        language: 'en',
        languageLabel: 'English',
        content: `Subject: Faster Daily Newspaper Pagination & Broadcast Desk with YouPress\n\nDear Publisher / Press Owner,\n\nStreamline late-night newspaper layout and digital video bulletins with YouPress.\n\nHighlights:\n1. Multi-column broadsheet & tabloid pagination with server-compiled vector PDF output.\n2. Copy-fitting tools, headline desk options, and column filler placement.\n3. Flexible pricing: Free Trial (2 editions + 2 videos), Pay As You Go (₹79/edition, ₹499 min wallet), or Newsroom Pro (30 daily editions/month at ₹2,999 + GST).\n\nExplore the workspace: ${refLink}`,
      },
    ];
  }
}
