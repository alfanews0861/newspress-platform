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
import { readLocalJson, writeLocalJson } from '../utils/localStore';

const AFFILIATE_STORAGE_KEY = 'youpress_affiliate_state_v2';

interface PersistedAffiliateState {
  partners: Record<string, AffiliatePartner>;
  leads: Record<string, ReferralLead[]>;
  commissions: Record<string, AffiliateCommission[]>;
  payouts: Record<string, AffiliatePayoutRequest[]>;
}

function buildPartnerCode(userId?: string, email?: string | null): string {
  const emailPrefix = (email || '')
    .split('@')[0]
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  const uidSuffix = (userId || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4);
  const combined = `${emailPrefix || 'YOUPRESS'}_${uidSuffix || 'PARTNER'}`;
  return combined.slice(0, 24);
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
    const cleanCode =
      String(referralCode || 'YOUPRESS_PARTNER')
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 40) || 'YOUPRESS_PARTNER';
    return `${this.getReferralBaseUrl()}/r/${cleanCode}`;
  }

  public static captureReferralCode(rawCode: string): string | null {
    this.hydrate();
    const cleanCode = String(rawCode || '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '')
      .slice(0, 40);
    if (cleanCode.length < 2) return null;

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
            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
          })
        );

        if (!alreadyCapturedSame) {
          for (const p of this.partners.values()) {
            if (p.referralCode.toUpperCase() === cleanCode.toUpperCase()) {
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

  public static getAffiliateProfile(userId?: string): AffiliatePartner {
    this.hydrate();
    const fbUser = auth?.currentUser || null;
    const resolvedUserId = userId || fbUser?.uid || 'partner-self';
    const affiliateId = `aff-${resolvedUserId}`;

    let partner = this.partners.get(resolvedUserId) || this.partners.get(affiliateId);

    if (!partner) {
      const now = new Date().toISOString();
      const referralCode = buildPartnerCode(resolvedUserId, fbUser?.email);
      partner = {
        affiliateId,
        userId: resolvedUserId,
        fullName: fbUser?.displayName || fbUser?.email?.split('@')[0] || 'YouPress Partner',
        email: fbUser?.email || '',
        phone: fbUser?.phoneNumber || '',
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
    }

    // Always keep referralLink synchronized with the live origin (e.g. https://youpress.in/r/CODE)
    const liveLink = this.buildReferralLink(partner.referralCode);
    if (partner.referralLink !== liveLink) {
      partner = { ...partner, referralLink: liveLink };
      this.partners.set(partner.affiliateId, partner);
      if (partner.userId) {
        this.partners.set(partner.userId, partner);
      }
      this.persist();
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
      updated.referralLink = this.buildReferralLink(updates.referralCode);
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

    // Indian Income Tax Section 194H: 5% TDS with PAN, 20% without PAN
    const tdsRate = panNumber && panNumber.trim().length === 10 ? 5 : 20;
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
      upiId,
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
      notes: `TDS (${tdsRate}% under 194H): ₹${tdsAmount} deducted. Net ₹${netPayout} to ${upiId}`,
    };

    partner.availableBalance -= requestedAmount;
    partner.paidEarnings += requestedAmount;
    partner.updatedAt = new Date().toISOString();

    const currentPayouts = this.payouts.get(affiliateId) || [];
    currentPayouts.unshift(payout);
    this.payouts.set(affiliateId, currentPayouts);
    this.persist();

    return payout;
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
