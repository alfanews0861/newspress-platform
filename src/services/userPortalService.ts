/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * User Portal Service
 * Alfa New Gen Platforms - State Management & Operations for User Hub
 */

import {
  ExtendedUserProfile,
  UserSubscriptionPlan,
  UserCreditWallet,
  UserCreditTransaction,
  UserPaperBookmark,
  UserReporterDispatch,
  UserYouTubeSettingsConfig,
  UserRoleType,
} from '../types/userPortal';

import { auth } from './firebase';

const STORAGE_KEYS = {
  PROFILE: 'youpress_user_profile_v2',
  PLAN: 'youpress_user_plan_v2',
  WALLET: 'youpress_user_wallet_v2',
  PAPERS: 'youpress_user_papers_v2',
  DISPATCHES: 'youpress_user_dispatches_v2',
  YOUTUBE: 'youpress_user_youtube_v2',
};

function buildBlankProfile(): ExtendedUserProfile {
  const fbUser = auth?.currentUser || null;
  const now = new Date().toISOString();
  return {
    uid: fbUser?.uid || '',
    displayName: fbUser?.displayName || fbUser?.email?.split('@')[0] || '',
    email: fbUser?.email || '',
    photoURL: fbUser?.photoURL || '',
    phoneNumber: fbUser?.phoneNumber || '',
    isPhoneVerified: false,
    role: 'publisher',
    organizationName: '',
    state: '',
    district: '',
    mandalOrCity: '',
    pincode: '',
    pressAccreditationId: '',
    govtIdMasked: '',
    upiId: '',
    bankAccountHolderName: '',
    bankAccountNumberMasked: '',
    bankIfsc: '',
    hasAcceptedLegalAgreements: false,
    agreementsAcceptedAt: '',
    agreementsVersion: 'YouPress-v3.0-2026',
    acceptedPolicies: {
      termsOfService: false,
      privacyPolicyDPDP: false,
      googleApiUserPolicy: false,
      youtubeTermsOfService: false,
      playStoreUserPolicy: false,
      pciEthicsCode: false,
    },
    onboardingCompleted: false,
    createdAt: now,
    updatedAt: now,
  };
}

const DEFAULT_PLAN: UserSubscriptionPlan = {
  planId: 'free_reader',
  name: 'Free Starter Plan',
  pricePerMonthINR: 0,
  billingCycle: 'monthly',
  status: 'active',
  startDate: new Date().toISOString(),
  renewalDate: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
  monthlyCreditQuota: 0,
  features: [
    'Digital Newsroom Workspace',
    'Print Edition Composer & Preview',
    'Broadcast Studio Access',
  ],
  maxEditions: 2,
  maxReporters: 1,
  hasYouTubeAutomation: false,
};

const DEFAULT_WALLET: UserCreditWallet = {
  currentBalance: 0,
  lifetimePurchased: 0,
  lifetimeConsumed: 0,
  lastRechargeAt: '',
  transactions: [],
};

const DEFAULT_PAPERS: UserPaperBookmark[] = [];

const DEFAULT_DISPATCHES: UserReporterDispatch[] = [];

const DEFAULT_YOUTUBE: UserYouTubeSettingsConfig = {
  isConnected: false,
  channelId: '',
  channelTitle: '',
  channelHandle: '',
  subscriberCount: 0,
  connectedAt: '',
  autoPublishReels: false,
  preferredVoice: 'Kore',
  voiceLanguage: 'en-IN',
  newsStyle: 'dramatic_primetime',
  scrollingTickerSpeed: 'normal',
  overlayWatermark: true,
  channelLogoUrl: '',
  communityGuidelinesConsent: false,
  autoInsertCopyrightDisclaimer: true,
  safeHarborExemptionAcknowledged: false,
  defaultDescriptionDisclaimer: '',
};

export class UserPortalService {
  /**
   * Get user profile. If absent, initialize cleanly from the authenticated user.
   */
  static getProfile(): ExtendedUserProfile {
    const blank = buildBlankProfile();
    if (typeof window === 'undefined') return blank;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PROFILE);
      if (data) {
        const parsed = JSON.parse(data) as ExtendedUserProfile;
        return {
          ...blank,
          ...parsed,
          uid: parsed.uid || blank.uid,
          email: parsed.email || blank.email,
          displayName: parsed.displayName || blank.displayName,
          photoURL: parsed.photoURL || blank.photoURL,
        };
      }
    } catch (e) {
      console.warn('Error reading user profile:', e);
    }
    return blank;
  }

  static saveProfile(profile: ExtendedUserProfile): void {
    if (typeof window === 'undefined') return;
    try {
      const updated = { ...profile, updatedAt: new Date().toISOString() };
      localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alfanewgen_user_profile_updated', { detail: updated }));
    } catch (e) {
      console.warn('Error saving user profile:', e);
    }
  }

  /**
   * Complete Google Onboarding Flow
   */
  static completeOnboarding(updates: Partial<ExtendedUserProfile>): ExtendedUserProfile {
    const current = this.getProfile();
    const completed: ExtendedUserProfile = {
      ...current,
      ...updates,
      onboardingCompleted: true,
      hasAcceptedLegalAgreements: true,
      agreementsAcceptedAt: new Date().toISOString(),
      agreementsVersion: 'Alfa-v3.0-2026',
      updatedAt: new Date().toISOString(),
    };
    this.saveProfile(completed);
    return completed;
  }

  /**
   * Subscription Plan
   */
  static getPlan(): UserSubscriptionPlan {
    if (typeof window === 'undefined') return DEFAULT_PLAN;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PLAN);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.warn('Error reading plan:', e);
    }
    return DEFAULT_PLAN;
  }

  static upgradePlan(planId: UserSubscriptionPlan['planId']): UserSubscriptionPlan {
    const planCatalog: Record<UserSubscriptionPlan['planId'], Partial<UserSubscriptionPlan>> = {
      free_reader: {
        planId: 'free_reader',
        name: 'Free Reader Tier',
        pricePerMonthINR: 0,
        monthlyCreditQuota: 200,
        features: ['Browse Digital ePaper Daily', 'Read Headlines & Video Summaries'],
        maxEditions: 1,
        maxReporters: 1,
        hasYouTubeAutomation: false,
      },
      reporter_pro: {
        planId: 'reporter_pro',
        name: 'Reporter Pro & Stringer Desk',
        pricePerMonthINR: 499,
        monthlyCreditQuota: 2500,
        features: [
          'Digital Press ID Card with QR Verification',
          'Unlimited Wire Story Submissions with Plagiarism Check',
          'Direct UPI Royalties on Published BroadSheets',
          'High-Resolution ePaper BroadSheet Downloads',
          'Broadcast News-to-Video Reel Creator (10 videos/mo)',
          'Full Legal Intermediary Safe Harbor & Statutory Protection',
        ],
        maxEditions: 5,
        maxReporters: 3,
        hasYouTubeAutomation: true,
      },
      publisher_standard: {
        planId: 'publisher_standard',
        name: 'Publisher Standard Broadsheet Scale',
        pricePerMonthINR: 2499,
        monthlyCreditQuota: 10000,
        features: [
          'Multi-Edition Web Offset Night Press Lock (8-Col broadsheet)',
          'Automated Bureau Distribution & Stringer Roster',
          'Integrated YouTube Studio & Channel Auto-Syndication',
          'Full Section 194J TDS Ledger & Tax Withholding Statements',
          'Unlimited High-Resolution Vector Print PDFs',
        ],
        maxEditions: 15,
        maxReporters: 25,
        hasYouTubeAutomation: true,
      },
      enterprise_network: {
        planId: 'enterprise_network',
        name: 'Enterprise Media Network & TV Broadcaster',
        pricePerMonthINR: 9999,
        monthlyCreditQuota: 50000,
        features: [
          'Custom Multi-Tenant Domain & Masthead Branding',
          'Dedicated MeitY Tier-4 Cloud Server Cluster',
          '24x7 Statutory Legal & Grievance Representation Hotline',
          'Custom Neural Indic Voice Cloning for News Anchors',
        ],
        maxEditions: 99,
        maxReporters: 200,
        hasYouTubeAutomation: true,
      },
    };

    const current = this.getPlan();
    const updated: UserSubscriptionPlan = {
      ...current,
      ...(planCatalog[planId] || planCatalog.reporter_pro),
      startDate: new Date().toISOString(),
      renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };

    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.PLAN, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alfanewgen_user_plan_updated', { detail: updated }));
    }
    return updated;
  }

  /**
   * Credit Wallet Management
   */
  static getWallet(): UserCreditWallet {
    if (typeof window === 'undefined') return DEFAULT_WALLET;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.WALLET);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.warn('Error reading wallet:', e);
    }
    return DEFAULT_WALLET;
  }

  static rechargeWallet(amountCredits: number, priceINR: number, upiRef: string): UserCreditWallet {
    const wallet = this.getWallet();
    const newBalance = wallet.currentBalance + amountCredits;
    const newTx: UserCreditTransaction = {
      id: `tx_${Date.now()}`,
      type: 'credit',
      amount: amountCredits,
      balanceAfter: newBalance,
      description: `Recharge Pack (₹${priceINR}) - Added ${amountCredits} Credits`,
      category: 'recharge',
      timestamp: new Date().toISOString(),
      referenceId: upiRef,
    };

    const updated: UserCreditWallet = {
      ...wallet,
      currentBalance: newBalance,
      lifetimePurchased: wallet.lifetimePurchased + amountCredits,
      lastRechargeAt: new Date().toISOString(),
      transactions: [newTx, ...wallet.transactions],
    };

    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.WALLET, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alfanewgen_wallet_updated', { detail: updated }));
    }
    return updated;
  }

  static debitCredits(amountCredits: number, description: string, descriptionTe: string, category: UserCreditTransaction['category']): boolean {
    const wallet = this.getWallet();
    if (wallet.currentBalance < amountCredits) {
      return false;
    }
    const newBalance = wallet.currentBalance - amountCredits;
    const newTx: UserCreditTransaction = {
      id: `tx_${Date.now()}`,
      type: 'debit',
      amount: amountCredits,
      balanceAfter: newBalance,
      description,
      descriptionTe,
      category,
      timestamp: new Date().toISOString(),
    };

    const updated: UserCreditWallet = {
      ...wallet,
      currentBalance: newBalance,
      lifetimeConsumed: wallet.lifetimeConsumed + amountCredits,
      transactions: [newTx, ...wallet.transactions],
    };

    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.WALLET, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alfanewgen_wallet_updated', { detail: updated }));
    }
    return true;
  }

  /**
   * ePaper Management
   */
  static getPapers(): UserPaperBookmark[] {
    if (typeof window === 'undefined') return DEFAULT_PAPERS;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PAPERS);
      if (data) {
        const parsed = JSON.parse(data) as UserPaperBookmark[];
        return [...parsed]
          .sort((a, b) => {
            const dateDiff = (b.editionDate || '').localeCompare(a.editionDate || '');
            if (dateDiff !== 0) return dateDiff;
            return (b.generatedAt || '').localeCompare(a.generatedAt || '');
          })
          .slice(0, 30);
      }
    } catch (e) {
      console.warn('Error reading papers:', e);
    }
    return DEFAULT_PAPERS;
  }

  /**
   * Records a generated daily/weekly/monthly paper PDF into the user's account archive,
   * sorted date-wise newest first and retaining the last 30 PDFs.
   */
  static recordGeneratedPaper(
    entry: Omit<UserPaperBookmark, 'id' | 'thumbnailUrl' | 'isNightPressLocked' | 'district' | 'language' | 'pageCount'> & {
      id?: string;
      thumbnailUrl?: string;
      isNightPressLocked?: boolean;
      district?: string;
      language?: string;
      pageCount?: number;
    }
  ): UserPaperBookmark[] {
    const existing = this.getPapers();
    const nowIso = new Date().toISOString();
    const item: UserPaperBookmark = {
      id: entry.id || `paper-${entry.brandId || 'default'}-${entry.editionDate}`,
      editionId: entry.editionId,
      brandId: entry.brandId,
      frequency: entry.frequency || 'daily',
      editionTitle: entry.editionTitle,
      editionDate: entry.editionDate,
      district: entry.district || 'National Edition',
      language: entry.language || 'English',
      pageCount: entry.pageCount || 4,
      storyCount: entry.storyCount,
      pdfDownloadUrl: entry.pdfDownloadUrl || '#',
      thumbnailUrl:
        entry.thumbnailUrl ||
        'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=600&auto=format&fit=crop&q=80',
      isNightPressLocked: entry.isNightPressLocked ?? false,
      generatedAt: entry.generatedAt || nowIso,
    };

    const filtered = existing.filter(
      (p) =>
        !(
          (item.editionId && p.editionId === item.editionId) ||
          (p.editionDate === item.editionDate && p.editionTitle === item.editionTitle)
        )
    );

    const updated = [item, ...filtered]
      .sort((a, b) => {
        const dateDiff = (b.editionDate || '').localeCompare(a.editionDate || '');
        if (dateDiff !== 0) return dateDiff;
        return (b.generatedAt || '').localeCompare(a.generatedAt || '');
      })
      .slice(0, 30);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEYS.PAPERS, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('alfanewgen_papers_updated'));
      } catch (e) {
        console.warn('Error saving generated paper archive:', e);
      }
    }
    return updated;
  }

  /**
   * Reporter Desk & Dispatches
   */
  static getDispatches(): UserReporterDispatch[] {
    if (typeof window === 'undefined') return DEFAULT_DISPATCHES;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DISPATCHES);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.warn('Error reading dispatches:', e);
    }
    return DEFAULT_DISPATCHES;
  }

  static submitDispatch(dispatch: Omit<UserReporterDispatch, 'id' | 'submittedAt' | 'status' | 'isRoyaltyPaid'>): UserReporterDispatch {
    const list = this.getDispatches();
    const newRecord: UserReporterDispatch = {
      ...dispatch,
      id: `disp_${Date.now()}`,
      submittedAt: new Date().toISOString(),
      status: 'under_review',
      isRoyaltyPaid: false,
    };
    const updated = [newRecord, ...list];
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEYS.DISPATCHES, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('alfanewgen_dispatches_updated', { detail: updated }));
    }
    return newRecord;
  }

  /**
   * YouTube Settings Management
   */
  static getYouTubeSettings(): UserYouTubeSettingsConfig {
    if (typeof window === 'undefined') return DEFAULT_YOUTUBE;
    try {
      const data = localStorage.getItem(STORAGE_KEYS.YOUTUBE);
      if (data) return JSON.parse(data);
    } catch (e) {
      console.warn('Error reading youtube settings:', e);
    }
    return DEFAULT_YOUTUBE;
  }

  static saveYouTubeSettings(settings: UserYouTubeSettingsConfig): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEYS.YOUTUBE, JSON.stringify(settings));
      window.dispatchEvent(new CustomEvent('alfanewgen_youtube_updated', { detail: settings }));
    } catch (e) {
      console.warn('Error saving youtube settings:', e);
    }
  }

  /**
   * Google Play Store Account Deletion Compliance
   */
  static requestAccountDeletion(): { success: boolean; message: string } {
    if (typeof window !== 'undefined') {
      localStorage.setItem('alfanewgen_account_deletion_requested', new Date().toISOString());
    }
    return {
      success: true,
      message: 'Account deletion request received under Google Play Developer Policy. Your personal data and profile will be completely purged within 7 business days.',
    };
  }

  static getSubscriptionPlan(): UserSubscriptionPlan {
    return this.getPlan();
  }

  static getCreditWallet(): UserCreditWallet {
    return this.getWallet();
  }

  static getDigitalEPapers(): UserPaperBookmark[] {
    return this.getPapers();
  }

  static getReporterDispatches(): UserReporterDispatch[] {
    return this.getDispatches();
  }

  static subscribe(listener: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const events = [
      'alfanewgen_user_profile_updated',
      'alfanewgen_user_plan_updated',
      'alfanewgen_wallet_updated',
      'alfanewgen_papers_updated',
      'alfanewgen_dispatches_updated',
      'alfanewgen_youtube_updated',
    ];
    events.forEach((evt) => window.addEventListener(evt, listener));
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, listener));
    };
  }
}

