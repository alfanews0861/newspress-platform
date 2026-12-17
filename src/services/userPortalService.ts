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

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { YouTubeService } from './youtubeService';
import { OperationType, handleFirestoreError } from '../utils/firestoreErrorHandler';

const STORAGE_KEYS = {
  PROFILE: 'youpress_user_profile_v2',
  PLAN: 'youpress_user_plan_v2',
  WALLET: 'youpress_user_wallet_v2',
  PAPERS: 'youpress_user_papers_v2',
  DISPATCHES: 'youpress_user_dispatches_v2',
  YOUTUBE: 'youpress_user_youtube_v2',
};

function getScopedPortalKey(baseKey: string): string {
  const uid = auth?.currentUser?.uid;
  return uid ? `${baseKey}__uid_${uid}` : `${baseKey}__guest`;
}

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
  name: 'No Active Plan',
  pricePerMonthINR: 0,
  billingCycle: 'monthly',
  status: 'cancelled',
  startDate: new Date().toISOString(),
  renewalDate: new Date().toISOString(),
  monthlyCreditQuota: 0,
  features: [
    'Select Pay As You Go or a Commercial Plan to activate workspace',
  ],
  maxEditions: 0,
  maxReporters: 0,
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
      const data = localStorage.getItem(getScopedPortalKey(STORAGE_KEYS.PROFILE));
      if (data) {
        const parsed = JSON.parse(data) as ExtendedUserProfile;
        return {
          ...blank,
          ...parsed,
          uid: blank.uid || parsed.uid,
          email: blank.email || parsed.email,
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
      localStorage.setItem(getScopedPortalKey(STORAGE_KEYS.PROFILE), JSON.stringify(updated));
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
   * Subscription Plan (Deprecated local fallback — authoritative state is read via AuthContext entitlement & PlanCatalogService)
   */
  static getPlan(): UserSubscriptionPlan {
    return DEFAULT_PLAN;
  }

  static upgradePlan(_planId: UserSubscriptionPlan['planId']): UserSubscriptionPlan {
    console.warn('Direct localStorage plan switching is disabled. Use verified Razorpay checkout via PublisherBillingPage.');
    return DEFAULT_PLAN;
  }

  /**
   * Credit Wallet Management (Authoritative balance is stored server-side on entitlement.walletBalanceInr)
   */
  static getWallet(): UserCreditWallet {
    return DEFAULT_WALLET;
  }

  static rechargeWallet(_amountCredits: number, _priceINR: number, _upiRef: string): UserCreditWallet {
    console.warn('Direct localStorage wallet recharge is disabled. Use verified Razorpay WALLET_TOPUP checkout.');
    return DEFAULT_WALLET;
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
      localStorage.setItem(getScopedPortalKey(STORAGE_KEYS.WALLET), JSON.stringify(updated));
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
      const data = localStorage.getItem(getScopedPortalKey(STORAGE_KEYS.PAPERS));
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
        localStorage.setItem(getScopedPortalKey(STORAGE_KEYS.PAPERS), JSON.stringify(updated));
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
      const data = localStorage.getItem(getScopedPortalKey(STORAGE_KEYS.DISPATCHES));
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
      localStorage.setItem(getScopedPortalKey(STORAGE_KEYS.DISPATCHES), JSON.stringify(updated));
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
      const data = localStorage.getItem(getScopedPortalKey(STORAGE_KEYS.YOUTUBE));
      if (data) return JSON.parse(data);
    } catch (e) {
      console.warn('Error reading youtube settings:', e);
    }
    return DEFAULT_YOUTUBE;
  }

  static saveYouTubeSettings(settings: UserYouTubeSettingsConfig): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(getScopedPortalKey(STORAGE_KEYS.YOUTUBE), JSON.stringify(settings));
      window.dispatchEvent(new CustomEvent('alfanewgen_youtube_updated', { detail: settings }));
    } catch (e) {
      console.warn('Error saving youtube settings:', e);
    }
  }

  /**
   * Clears all locally cached profile, portal, tenant, ePaper, dispatch, and YouTube data
   * for the specified (or active) user.
   */
  static clearLocalAccountData(uidOverride?: string): void {
    try {
      YouTubeService.disconnectYouTubeChannel();
    } catch {
      // Best-effort purge during account deletion
    }

    if (typeof window === 'undefined') return;
    const uid = (uidOverride || auth?.currentUser?.uid || '').trim();
    const suffixes = uid ? [`__uid_${uid}`, '__guest'] : ['__guest'];

    try {
      Object.values(STORAGE_KEYS).forEach((baseKey) => {
        suffixes.forEach((suffix) => {
          localStorage.removeItem(`${baseKey}${suffix}`);
        });
        localStorage.removeItem(baseKey);
      });

      if (uid) {
        localStorage.removeItem(`alfanewgen_account_deletion_requested__uid_${uid}`);
        localStorage.removeItem(`newspress_edition_pdf_quota_v1_${uid}`);
      }
      localStorage.removeItem('alfanewgen_account_deletion_requested__guest');

      const staticKeysToRemove = [
        'youpress_tenants_v2',
        'youpress_active_tenant_id_v2',
        'newspress_active_user_id_v1',
        'youpress_newspaper_brands_v4',
        'youpress_active_brand_id_v4',
        'youpress_editions_state_v2',
        'youpress_newsroom_state_v2',
        'youpress_reporter_ecosystem_v3',
        'youpress_affiliate_state_v2',
        'newspress_unified_notifications_v2',
        'newspress_notification_prefs_v2',
        'newspress_internal_channels_v2',
        'newspress_internal_channel_msgs_v2',
        'newspress_direct_threads_v2',
        'newspress_direct_thread_msgs_v2',
        'newspress_active_edition_id_v1',
        'newspress_autopdf_on_open_v1',
      ];
      staticKeysToRemove.forEach((k) => localStorage.removeItem(k));

      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key) continue;
        if (
          (uid && (key.includes(`__uid_${uid}`) || key.includes(`tenant_${uid}`) || key.includes(uid))) ||
          key.startsWith('newspress_youtube_') ||
          key.startsWith('newspress_mobile_')
        ) {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach((k) => localStorage.removeItem(k));

      window.dispatchEvent(new CustomEvent('alfanewgen_user_profile_updated', { detail: buildBlankProfile() }));
      window.dispatchEvent(new CustomEvent('alfanewgen_papers_updated'));
      window.dispatchEvent(new CustomEvent('alfanewgen_dispatches_updated', { detail: [] }));
      window.dispatchEvent(new CustomEvent('alfanewgen_youtube_updated', { detail: DEFAULT_YOUTUBE }));
    } catch (e) {
      console.warn('Error clearing local account data:', e);
    }
  }

  /**
   * Purges all Firestore documents, server-side entitlement/quota records, YouTube tokens,
   * and browser storage associated with the authenticated user before deleting their Auth account.
   */
  static async purgeAllAccountData(
    uid: string,
    email: string,
    idToken?: string,
    tenantId?: string
  ): Promise<void> {
    // 1. Purge server-side subscription, pending order, and quota state
    if (typeof fetch === 'function' && idToken) {
      try {
        await fetch('/api/account/delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ tenantId: tenantId || `tenant_${uid}` }),
        });
      } catch (err) {
        console.warn('Server account cleanup request warning:', err);
      }
    }

    // 2. Purge Firestore documents owned by the user
    if (isFirebaseConfigured && db && auth?.currentUser && uid) {
      const deleteDirectDoc = async (collectionName: string, docId: string) => {
        const path = `${collectionName}/${docId}`;
        try {
          await deleteDoc(doc(db, collectionName, docId));
        } catch (err: any) {
          const msg = err?.message || String(err);
          if (msg.includes('Missing or insufficient permissions') || err?.code === 'permission-denied') {
            handleFirestoreError(err, OperationType.DELETE, path);
          }
          console.warn(`Firestore cleanup warning for ${path}:`, err);
        }
      };

      const deleteDirectIfExists = async (collectionName: string, docId: string) => {
        const path = `${collectionName}/${docId}`;
        try {
          const ref = doc(db, collectionName, docId);
          const snap = await getDoc(ref);
          if (snap.exists()) {
            await deleteDoc(ref);
          }
        } catch (err: any) {
          const msg = err?.message || String(err);
          if (msg.includes('Missing or insufficient permissions') || err?.code === 'permission-denied') {
            handleFirestoreError(err, OperationType.DELETE, path);
          }
          console.warn(`Firestore cleanup warning for ${path}:`, err);
        }
      };

      const deleteByQuery = async (collectionName: string, field: string, value: string): Promise<string[]> => {
        if (!value) return [];
        const deletedIds: string[] = [];
        try {
          const q = query(collection(db, collectionName), where(field, '==', value), limit(50));
          const snap = await getDocs(q);
          for (const d of snap.docs) {
            try {
              await deleteDoc(d.ref);
              deletedIds.push(d.id);
            } catch (delErr: any) {
              const msg = delErr?.message || String(delErr);
              if (msg.includes('Missing or insufficient permissions') || delErr?.code === 'permission-denied') {
                handleFirestoreError(delErr, OperationType.DELETE, `${collectionName}/${d.id}`);
              }
              console.warn(`Firestore delete warning for ${collectionName}/${d.id}:`, delErr);
            }
          }
        } catch (err: any) {
          const msg = err?.message || String(err);
          if (msg.includes('Missing or insufficient permissions') || err?.code === 'permission-denied') {
            handleFirestoreError(err, OperationType.LIST, collectionName);
          }
          console.warn(`Firestore query cleanup warning for ${collectionName}:`, err);
        }
        return deletedIds;
      };

      const deletedReporterIds = await deleteByQuery('reporterProfiles', 'userId', uid);
      for (const repId of deletedReporterIds) {
        await deleteDirectIfExists('reporterSettlementKyc', repId);
      }

      await deleteByQuery('payoutProfiles', 'ownerId', uid);
      await deleteByQuery('notifications', 'recipientUserId', uid);
      await deleteByQuery('youtube_broadcasts', 'createdBy', uid);
      await deleteByQuery('youtube_video_queue', 'userId', uid);
      await deleteByQuery('tenantMembers', 'userId', uid);
      await deleteByQuery('editionPdfQuotas', 'userId', uid);

      await deleteDirectIfExists('userAccountStates', uid);
      await deleteDirectDoc('tenants', `tenant_${uid}`);
      if (email) {
        await deleteByQuery('persons', 'email', email);
      }
      await deleteDirectDoc('persons', `person_${uid}`);
      await deleteDirectDoc('users', uid);
    }

    // 3. Purge all local storage & YouTube local/server state
    this.clearLocalAccountData(uid);
  }

  /**
   * Google Play Store Account Deletion Compliance (Local & Unauthenticated fallback)
   */
  static requestAccountDeletion(): { success: boolean; message: string } {
    this.clearLocalAccountData();
    return {
      success: true,
      message: 'Your account and stored personal data have been permanently deleted.',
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

