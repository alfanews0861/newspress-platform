/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress YouTube Service
 * Handles Google OAuth YouTube Channel connection, Channel Branding Settings,
 * and YouTube Data API v3 direct video & thumbnail publishing.
 */

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  setPersistence,
  inMemoryPersistence,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, getDocs, collection, query, orderBy, limit, where } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { auth, db, storage } from './firebase';
import { authFetch } from '../utils/authFetch';
import { firebaseConfig, isFirebaseConfigured } from '../config/firebase';
import { sanitizeFirestore } from '../utils/sanitizeFirestore';
import {
  YouTubeConnectedAccount,
  YouTubeChannelBrandingSettings,
  YouTubePublishResult,
  YouTubeBroadcastRecord,
  YouTubeDiscoveredChannel,
  YouTubeConnectDiscoveryResult,
  YouTubeQuotaPoolOverview,
} from '../types/youtube';
import { loadMediaBlob } from '../utils/mediaBlobStore';
import {
  getComposeVideoBaseUrl,
  getDefaultPlatformYouTubeClientId,
  getProductionOrigin,
  isPreviewOrLocalOrigin,
} from '../config/videoServiceConfig';

const SETTINGS_STORAGE_KEY = 'newspress_youtube_branding_settings_v1';
const ACCOUNT_STORAGE_KEY = 'newspress_youtube_connected_account_v1';
const ACCOUNTS_LIST_STORAGE_KEY = 'newspress_youtube_connected_accounts_list_v1';
const BROADCAST_HISTORY_STORAGE_KEY = 'newspress_youtube_broadcast_history_v1';
const GOOGLE_OAUTH_CLIENT_ID_PATTERN = /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;

function getActiveUid(overrideUid?: string): string {
  return (overrideUid || auth?.currentUser?.uid || '').trim();
}

function getUserScopedKey(baseKey: string, overrideUid?: string): string {
  const uid = getActiveUid(overrideUid);
  return uid ? `${baseKey}__uid_${uid}` : baseKey;
}

function computeNextYouTubeQuotaResetIso(): string {
  // YouTube Data API daily quota resets at midnight Pacific Time (approx 08:00 UTC / 13:30 IST)
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 5, 0));
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export const DEFAULT_BRANDING_SETTINGS: YouTubeChannelBrandingSettings = {
  watermark: {
    // Channel Logo Settings
    logoPlacement: 'top-right',
    logoScalePercent: 18,
    logoOpacityPercent: 90,
    logoXPercent: 88, // 88% from left (Top-Right)
    logoYPercent: 8,  // 8% from top

    // White Text Watermark (Middle / Center by default, or adjustable with 2 bars)
    placement: 'top-left',
    text: 'NEWS 24X7',
    textColor: '#ffffff',
    scalePercent: 18,
    opacityPercent: 85,
    xPercent: 50, // 50% (Center / Middle horizontal)
    yPercent: 50, // 50% (Center / Middle vertical)
    offsetX: 32,
    offsetY: 32,
  },
  defaultLanguage: 'te',
  voiceGender: 'male',
  voiceActorId: 'ravi_shankar',
  emotionalStyle: 'emotional_breaking',
  speechRate: 1.3, // High-energy fast breaking news default
  defaultCategory: '25', // News & Politics
  defaultTags: ['BreakingNews', 'NewsToday', 'TopStories', 'LatestNews'],
  descriptionTemplate: `🔴 Latest News Bulletin.\n\nSubscribe to our channel for authentic, real-time news updates.\n\nDisclaimer: This video report is produced using verified journalistic field footage and editorial summary.\n#News #BreakingNews #Updates`,
  privacyStatus: 'public', // Direct Public publication as requested
};

export const YOUTUBE_ACCOUNT_UPDATED_EVENT = 'youtube-account-updated';
export const YOUTUBE_SETTINGS_UPDATED_EVENT = 'youtube-settings-updated';

export class YouTubeService {
  private static _inFlightTokenRefresh = new Map<string, Promise<string>>();
  private static _inFlightChannelSync = new Map<string, Promise<YouTubeConnectedAccount[]>>();
  private static _lastChannelSyncAt = new Map<string, number>();
  private static _inMemoryTokenCache = new Map<
    string,
    { accessToken: string; tokenExpiresAt: number; lastRefreshedAt: string; refreshToken?: string }
  >();
  private static _settingsCache = new Map<string, YouTubeChannelBrandingSettings>();
  private static _lastSettingsLoadAt = new Map<string, number>();
  private static _inFlightSettingsLoad = new Map<string, Promise<YouTubeChannelBrandingSettings>>();
  private static _activeAccountCache = new Map<string, YouTubeConnectedAccount>();
  private static _accountsListCache = new Map<string, YouTubeConnectedAccount[]>();
  private static _broadcastHistoryCache = new Map<string, YouTubeBroadcastRecord[]>();
  private static _lastHistoryLoadAt = new Map<string, number>();
  private static readonly CHANNEL_SYNC_COOLDOWN_MS = 60_000;
  private static readonly SETTINGS_LOAD_COOLDOWN_MS = 5 * 60_000;
  private static readonly HISTORY_LOAD_COOLDOWN_MS = 60_000;

  /**
   * In production (Firebase configured), Firestore + in-memory caches are the single source of truth
   * and browser localStorage is NOT used for settings, accounts, OAuth tokens, or broadcast history.
   * Offline/unit-test environments without Firebase keep localStorage strictly as an in-process mock.
   */
  private static useBrowserLocalStorageFallback(): boolean {
    return !isFirebaseConfigured;
  }

  private static purgeLegacyLocalStorageKeys(keys: string[]): void {
    try {
      if (typeof localStorage === 'undefined') return;
      for (const key of keys) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors
    }
  }

  private static notifyAccountUpdated(account: YouTubeConnectedAccount): void {
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent(YOUTUBE_ACCOUNT_UPDATED_EVENT, { detail: account }));
      }
    } catch {
      // Non-browser test environments
    }
  }

  private static notifySettingsUpdated(settings: YouTubeChannelBrandingSettings): void {
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent(YOUTUBE_SETTINGS_UPDATED_EVENT, { detail: settings }));
      }
    } catch {
      // Non-browser test environments
    }
  }

  private static async waitForGisOAuth2(timeoutMs = 3500): Promise<any | null> {
    if (typeof window === 'undefined') return null;
    const existing = (window as any).google?.accounts?.oauth2;
    if (existing && (typeof existing.initCodeClient === 'function' || typeof existing.initTokenClient === 'function')) {
      return existing;
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      const loaded = (window as any).google?.accounts?.oauth2;
      if (loaded && (typeof loaded.initCodeClient === 'function' || typeof loaded.initTokenClient === 'function')) {
        return loaded;
      }
    }
    return null;
  }

  /**
   * Parses a Google OAuth 2.0 Client JSON file (used exclusively by Platform Super Admin
   * when adding broadcast capacity nodes to the auto-scaling pool).
   */
  static parseGoogleOAuthClientJson(rawJsonText: string): {
    clientId: string;
    clientSecret?: string;
    projectId?: string;
  } {
    let parsed: any;
    try {
      parsed = JSON.parse(rawJsonText);
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }

    const section = parsed?.web || parsed?.installed || parsed;
    const clientId = typeof section?.client_id === 'string' ? section.client_id.trim() : '';
    const clientSecret = typeof section?.client_secret === 'string' ? section.client_secret.trim() : undefined;
    const projectId = typeof section?.project_id === 'string' ? section.project_id.trim() : undefined;

    if (!GOOGLE_OAUTH_CLIENT_ID_PATTERN.test(clientId)) {
      throw new Error('Could not find a valid Google OAuth Client ID in this JSON file.');
    }

    return { clientId, clientSecret, projectId };
  }

  /**
   * Fetches the healthiest active platform OAuth client from the server-managed auto-scaling pool.
   * Falls back cleanly to the platform's default production OAuth client if the endpoint is unreachable.
   */
  static async getPlatformConnectConfig(): Promise<{
    clientId: string;
    poolNodeId: string;
    hasServerSecret: boolean;
    fromServerPool: boolean;
    capacityStatus: 'healthy' | 'high_load' | 'cooldown';
    nextResetAtUtc?: string;
  }> {
    const fallbackClientId = getDefaultPlatformYouTubeClientId();
    try {
      const resp = await fetch(`${getComposeVideoBaseUrl()}?action=get_connect_config`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(4500)
          : undefined,
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        if (data && typeof data.clientId === 'string' && GOOGLE_OAUTH_CLIENT_ID_PATTERN.test(data.clientId.trim())) {
          return {
            clientId: data.clientId.trim(),
            poolNodeId: typeof data.poolNodeId === 'string' ? data.poolNodeId : 'primary_default',
            hasServerSecret: Boolean(data.hasServerSecret),
            fromServerPool: true,
            capacityStatus:
              data.capacityStatus === 'high_load' || data.capacityStatus === 'cooldown'
                ? data.capacityStatus
                : 'healthy',
            nextResetAtUtc: typeof data.nextResetAtUtc === 'string' ? data.nextResetAtUtc : undefined,
          };
        }
      }
    } catch {
      // Fall back smoothly to configured production platform client
    }

    return {
      clientId: fallbackClientId,
      poolNodeId: 'primary_default',
      hasServerSecret: false,
      fromServerPool: false,
      capacityStatus: 'healthy',
      nextResetAtUtc: computeNextYouTubeQuotaResetIso(),
    };
  }

  /**
   * Origin-safe YouTube OAuth via an isolated secondary Firebase App instance.
   * Routes Google OAuth through Firebase's registered authDomain handler so
   * Google never rejects dynamic/unregistered JavaScript origins with Error 400: origin_mismatch,
   * while leaving the user's primary NewsPress sign-in session untouched.
   */
  private static async signInYouTubeViaFirebasePopup(
    clientId: string,
    poolNodeId: string
  ): Promise<YouTubeConnectDiscoveryResult> {
    const helperAppName = 'youtube-oauth-helper';
    const helperApp =
      getApps().find((a) => a.name === helperAppName) ||
      initializeApp(firebaseConfig, helperAppName);
    const helperAuth = getAuth(helperApp);

    try {
      await setPersistence(helperAuth, inMemoryPersistence);
    } catch {
      // Best-effort in-memory isolation
    }

    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/youtube.upload');
    provider.addScope('https://www.googleapis.com/auth/youtube.readonly');
    provider.setCustomParameters({
      prompt: 'select_account consent',
    });

    try {
      const result = await signInWithPopup(helperAuth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken || '';
      const googleEmail = result.user?.email || undefined;

      // Immediately clear the isolated helper session without affecting primary auth
      fbSignOut(helperAuth).catch(() => {});

      if (!accessToken) {
        throw new Error(
          'Google sign-in succeeded, but YouTube access permission was not granted. Please try again and allow YouTube access.'
        );
      }

      const channels = await this.fetchAllYouTubeChannelsWithAccessToken(accessToken);

      return {
        channels,
        accessToken,
        hasRefreshToken: false,
        tokenExpiresAt: Date.now() + 3500 * 1000,
        googleEmail,
        clientId,
        poolNodeId,
      };
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new Error('Google Sign-In was closed before selecting a channel.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.'
        );
      }
      throw err;
    }
  }

  /**
   * Fetches ALL YouTube channels owned/managed by the authenticated Google account.
   */
  private static async fetchAllYouTubeChannelsWithAccessToken(
    accessToken: string
  ): Promise<YouTubeDiscoveredChannel[]> {
    const discovered: YouTubeDiscoveredChannel[] = [];
    const seenIds = new Set<string>();
    let pageToken = '';

    for (let page = 0; page < 3; page++) {
      const url = new URL('https://www.googleapis.com/youtube/v3/channels');
      url.searchParams.set('part', 'snippet,statistics');
      url.searchParams.set('mine', 'true');
      url.searchParams.set('maxResults', '50');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const resp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!resp.ok) break;
      const data = await resp.json().catch(() => ({}));
      const items = Array.isArray(data.items) ? data.items : [];
      for (const item of items) {
        const id = typeof item?.id === 'string' ? item.id.trim() : '';
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);
        discovered.push({
          channelId: id,
          channelTitle: item.snippet?.title || 'YouTube Channel',
          channelCustomUrl: item.snippet?.customUrl || undefined,
          channelAvatar:
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            '',
          subscriberCount: parseInt(item.statistics?.subscriberCount || '0', 10) || 0,
          videoCount: parseInt(item.statistics?.videoCount || '0', 10) || 0,
        });
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }

    return discovered;
  }

  /**
   * Reports a daily upload limit response to the server so the platform quota pool
   * automatically rotates new connections and uploads onto another healthy capacity node.
   */
  static async reportQuotaExhausted(
    clientId?: string,
    poolNodeId?: string,
    reason?: string
  ): Promise<void> {
    try {
      await fetch(`${getComposeVideoBaseUrl()}?action=report_quota_exhausted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: clientId || '',
          poolNodeId: poolNodeId || '',
          reason: reason || 'quotaExceeded',
        }),
      });
    } catch {
      // Best-effort server notification
    }
  }

  /**
   * Super Admin: Fetches live auto-scaling YouTube broadcast capacity pool overview.
   */
  static async getQuotaPoolOverview(): Promise<YouTubeQuotaPoolOverview> {
    const productionOrigin = getProductionOrigin();
    const backendEndpoint = getComposeVideoBaseUrl();

    const headers: Record<string, string> = { Accept: 'application/json' };
    try {
      const idToken = await auth?.currentUser?.getIdToken?.();
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
    } catch {
      // Proceed without token if unavailable
    }

    try {
      const resp = await fetch(`${backendEndpoint}?action=quota_pool_admin`, {
        method: 'GET',
        headers,
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok) {
          return {
            dateKeyPt: data.dateKeyPt || new Date().toISOString().slice(0, 10),
            nextResetAtUtc: data.nextResetAtUtc || computeNextYouTubeQuotaResetIso(),
            totalDailyUnits: Number(data.totalDailyUnits) || 10000,
            totalUnitsUsed: Number(data.totalUnitsUsed) || 0,
            totalUploadsCompletedToday: Number(data.totalUploadsCompletedToday) || 0,
            totalRemainingUnits: Number(data.totalRemainingUnits) || 0,
            estimatedUploadsRemaining: Number(data.estimatedUploadsRemaining) || 0,
            aggregateUtilizationPercent: Number(data.aggregateUtilizationPercent) || 0,
            activeNodeCount: Number(data.activeNodeCount) || 0,
            totalNodeCount: Number(data.totalNodeCount) || 0,
            scaleUpAdvisory: Boolean(data.scaleUpAdvisory),
            scaleUpMessage: typeof data.scaleUpMessage === 'string' ? data.scaleUpMessage : null,
            productionOrigin,
            backendEndpoint,
            nodes: Array.isArray(data.nodes) ? data.nodes : [],
          };
        }
      }
    } catch {
      // Fall back to baseline production overview until Cloud Functions are redeployed
    }

    const defaultClientId = getDefaultPlatformYouTubeClientId();
    const maskedDefault =
      defaultClientId.length > 26
        ? `${defaultClientId.slice(0, 12)}…${defaultClientId.slice(-14)}`
        : defaultClientId;

    return {
      dateKeyPt: new Date().toISOString().slice(0, 10),
      nextResetAtUtc: computeNextYouTubeQuotaResetIso(),
      totalDailyUnits: 10000,
      totalUnitsUsed: 0,
      totalUploadsCompletedToday: 0,
      totalRemainingUnits: 10000,
      estimatedUploadsRemaining: 100,
      aggregateUtilizationPercent: 0,
      activeNodeCount: defaultClientId ? 1 : 0,
      totalNodeCount: defaultClientId ? 1 : 0,
      scaleUpAdvisory: false,
      scaleUpMessage: null,
      productionOrigin,
      backendEndpoint,
      nodes: defaultClientId
        ? [
            {
              nodeId: 'primary_default',
              label: 'Primary Platform Broadcast Pool',
              clientId: defaultClientId,
              clientIdMasked: maskedDefault,
              projectId: 'alfa-news-service-test-project',
              dailyUnitLimit: 10000,
              unitsUsedToday: 0,
              uploadsCompletedToday: 0,
              remainingUnitsToday: 10000,
              estimatedUploadsRemaining: 100,
              utilizationPercent: 0,
              enabled: true,
              priority: 1,
              hasServerSecret: true,
              isPrimaryDefault: true,
              status: 'active',
              cooldownUntil: null,
            },
          ]
        : [],
    };
  }

  /**
   * Super Admin: Adds or updates a YouTube OAuth capacity node in the auto-scaling pool.
   */
  static async upsertQuotaPoolNode(payload: {
    nodeId?: string;
    label: string;
    clientId?: string;
    clientSecret?: string;
    projectId?: string;
    dailyUnitLimit?: number;
    priority?: number;
    enabled?: boolean;
  }): Promise<void> {
    const idToken = await auth?.currentUser?.getIdToken?.();
    if (!idToken) {
      throw new Error('Platform Super Admin sign-in is required to update broadcast capacity.');
    }

    const resp = await fetch(`${getComposeVideoBaseUrl()}?action=quota_pool_admin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      throw new Error(data?.details || data?.error || 'Could not save broadcast capacity node.');
    }
  }

  /**
   * Super Admin: Removes a YouTube OAuth capacity node from the auto-scaling pool.
   */
  static async deleteQuotaPoolNode(nodeId: string): Promise<void> {
    const idToken = await auth?.currentUser?.getIdToken?.();
    if (!idToken) {
      throw new Error('Platform Super Admin sign-in is required to remove a capacity node.');
    }

    const resp = await fetch(
      `${getComposeVideoBaseUrl()}?action=quota_pool_admin&nodeId=${encodeURIComponent(nodeId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok) {
      throw new Error(data?.details || data?.error || 'Could not remove broadcast capacity node.');
    }
  }
  /**
   * Builds a safe, localStorage- and Firestore-friendly copy of branding settings
   * (omits Blob instances and ephemeral blob: object URLs).
   */
  private static buildStorableSettings(
    merged: YouTubeChannelBrandingSettings,
    options?: { omitLargeLogoDataUrl?: boolean }
  ): YouTubeChannelBrandingSettings {
    const stripEphemeralBlobUrl = (val?: string) =>
      val && val.startsWith('blob:') ? undefined : val;

    const rawLogoDataUrl = merged.watermark?.logoDataUrl;
    const safeLogoDataUrl =
      options?.omitLargeLogoDataUrl || (rawLogoDataUrl && rawLogoDataUrl.length > 250_000)
        ? undefined
        : rawLogoDataUrl;

    return {
      ...merged,
      privacyStatus: 'public',
      introVideoUrl: stripEphemeralBlobUrl(merged.introVideoUrl),
      outroVideoUrl: stripEphemeralBlobUrl(merged.outroVideoUrl),
      lowerThirdBannerUrl: stripEphemeralBlobUrl(merged.lowerThirdBannerUrl),
      watermark: {
        ...DEFAULT_BRANDING_SETTINGS.watermark,
        ...(merged.watermark || {}),
        logoVideoUrl: stripEphemeralBlobUrl(merged.watermark?.logoVideoUrl),
        logoDataUrl: safeLogoDataUrl,
        logoVideoBlob: undefined,
      },
    };
  }

  /**
   * Retrieves stored branding and production settings from in-memory cache (backed by Firestore).
   */
  static getSettings(): YouTubeChannelBrandingSettings {
    const scopedKey = getUserScopedKey(SETTINGS_STORAGE_KEY);
    const cached = this._settingsCache.get(scopedKey);
    if (cached) {
      return {
        ...DEFAULT_BRANDING_SETTINGS,
        ...cached,
        watermark: {
          ...DEFAULT_BRANDING_SETTINGS.watermark,
          ...(cached.watermark || {}),
        },
        voiceActorId: cached.voiceActorId || 'ravi_shankar',
        emotionalStyle: cached.emotionalStyle || 'emotional_breaking',
        speechRate: cached.speechRate && cached.speechRate !== 1.0 ? cached.speechRate : 1.3,
      };
    }

    if (this.useBrowserLocalStorageFallback()) {
      try {
        let stored = localStorage.getItem(scopedKey);
        if (!stored && scopedKey !== SETTINGS_STORAGE_KEY) {
          const legacy = localStorage.getItem(SETTINGS_STORAGE_KEY);
          if (legacy) {
            stored = legacy;
            try {
              localStorage.setItem(scopedKey, legacy);
            } catch {
              // Non-fatal if storage is tight
            }
          }
        }
        if (stored) {
          const parsed = JSON.parse(stored);
          return {
            ...DEFAULT_BRANDING_SETTINGS,
            ...parsed,
            watermark: {
              ...DEFAULT_BRANDING_SETTINGS.watermark,
              ...(parsed.watermark || {}),
            },
            voiceActorId: parsed.voiceActorId || 'ravi_shankar',
            emotionalStyle: parsed.emotionalStyle || 'emotional_breaking',
            speechRate: parsed.speechRate && parsed.speechRate !== 1.0 ? parsed.speechRate : 1.3,
          };
        }
      } catch (e) {
        console.warn('Failed to parse YouTube settings from storage fallback:', e);
      }
    }

    return {
      ...DEFAULT_BRANDING_SETTINGS,
      watermark: { ...DEFAULT_BRANDING_SETTINGS.watermark },
    };
  }

  /**
   * Saves branding and production settings to in-memory cache and Firestore.
   */
  static saveSettings(
    settings: Partial<YouTubeChannelBrandingSettings>,
    options?: { skipCloudSync?: boolean; skipNotify?: boolean }
  ): YouTubeChannelBrandingSettings {
    const existing = this.getSettings();
    const merged: YouTubeChannelBrandingSettings & { updatedAt?: string } = {
      ...existing,
      ...settings,
      privacyStatus: 'public',
      ...(options?.skipCloudSync ? {} : { updatedAt: new Date().toISOString() }),
      watermark: {
        ...DEFAULT_BRANDING_SETTINGS.watermark,
        ...existing.watermark,
        ...(settings.watermark || {}),
      },
    };

    const scopedKey = getUserScopedKey(SETTINGS_STORAGE_KEY);
    const storable = this.buildStorableSettings(merged);

    if (this.useBrowserLocalStorageFallback()) {
      try {
        localStorage.setItem(scopedKey, JSON.stringify(storable));
      } catch (e) {
        try {
          const compact = this.buildStorableSettings(merged, { omitLargeLogoDataUrl: true });
          localStorage.setItem(scopedKey, JSON.stringify(compact));
        } catch (retryErr) {
          console.error('Failed to save YouTube settings:', retryErr || e);
        }
      }
    } else {
      // Production: keep sanitized copy in memory only (persisted in Firestore)
      this._settingsCache.set(scopedKey, storable);
    }

    if (!options?.skipNotify) {
      this.notifySettingsUpdated(merged);
    }

    if (!options?.skipCloudSync) {
      void this.syncSettingsToCloud(storable);
    }

    return merged;
  }

  /**
   * Flushes settings to local cache and awaits Firestore cloud persistence.
   */
  static async saveSettingsToCloud(
    settings: Partial<YouTubeChannelBrandingSettings>
  ): Promise<YouTubeChannelBrandingSettings> {
    const merged = this.saveSettings(settings, { skipCloudSync: true });
    await this.syncSettingsToCloud(this.buildStorableSettings(merged));
    return merged;
  }

  /**
   * Uploads a channel branding asset (logo, intro, outro, lower-third banner) to Firebase Storage
   * so settings persist across devices, browsers, and cache clears.
   */
  static async uploadBrandingAssetToCloud(
    blob: Blob,
    assetKey: 'logo_image' | 'logo_video' | 'intro_video' | 'outro_video' | 'lower_third_banner',
    previousStoragePath?: string
  ): Promise<{ url?: string; storagePath?: string }> {
    const uid = getActiveUid();
    if (!isFirebaseConfigured || !storage || !uid) {
      return {};
    }

    const mime = (blob.type || '').toLowerCase();
    const origName = ((blob as File).name || '').toLowerCase();
    let ext = 'bin';
    if (mime.includes('png') || origName.endsWith('.png')) ext = 'png';
    else if (mime.includes('jpeg') || mime.includes('jpg') || origName.endsWith('.jpg') || origName.endsWith('.jpeg')) ext = 'jpg';
    else if (mime.includes('gif') || origName.endsWith('.gif')) ext = 'gif';
    else if (mime.includes('webp') || origName.endsWith('.webp')) ext = 'webp';
    else if (mime.includes('svg') || origName.endsWith('.svg')) ext = 'svg';
    else if (mime.includes('webm') || origName.endsWith('.webm')) ext = 'webm';
    else if (mime.includes('quicktime') || origName.endsWith('.mov')) ext = 'mov';
    else if (mime.includes('mp4') || origName.endsWith('.mp4')) ext = 'mp4';

    const storagePath = `youtube_branding/${uid}/${assetKey}_${Date.now()}.${ext}`;
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, blob, blob.type ? { contentType: blob.type } : undefined);
    const url = await getDownloadURL(storageRef);

    if (previousStoragePath && previousStoragePath !== storagePath) {
      await deleteObject(ref(storage, previousStoragePath)).catch(() => {});
    }

    return { url, storagePath };
  }

  /**
   * Removes a channel branding asset from Firebase Storage.
   */
  static async deleteBrandingAssetFromCloud(storagePath?: string): Promise<void> {
    if (!isFirebaseConfigured || !storage || !storagePath) return;
    await deleteObject(ref(storage, storagePath)).catch(() => {});
  }

  /**
   * Best-effort cloud sync of branding metadata to users/{uid} in Firestore.
   */
  private static async syncSettingsToCloud(storable: YouTubeChannelBrandingSettings): Promise<void> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser?.uid) return;
    try {
      const uid = auth.currentUser.uid;
      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      if (!snap.exists()) return;
      const compactCloud = this.buildStorableSettings(storable, { omitLargeLogoDataUrl: true });
      await updateDoc(userRef, {
        youtubeChannelSettings: sanitizeFirestore({
          ...compactCloud,
          updatedAt: new Date().toISOString(),
        }),
      });
    } catch (err) {
      console.warn('[YouTubeService] Cloud settings sync warning:', err);
    }
  }

  /**
   * Loads cloud-persisted channel branding settings from Firestore with in-memory TTL caching
   * (5-minute cooldown + in-flight deduplication to keep Firestore read costs minimal).
   */
  static async loadSettingsFromCloud(
    options?: { force?: boolean }
  ): Promise<YouTubeChannelBrandingSettings> {
    const local = this.getSettings();
    const uid = auth?.currentUser?.uid;
    if (!isFirebaseConfigured || !db || !uid) return local;

    const existingPromise = this._inFlightSettingsLoad.get(uid);
    if (existingPromise) return existingPromise;

    const scopedKey = getUserScopedKey(SETTINGS_STORAGE_KEY);
    const lastLoad = this._lastSettingsLoadAt.get(uid) || 0;
    if (
      !options?.force &&
      this._settingsCache.has(scopedKey) &&
      Date.now() - lastLoad < this.SETTINGS_LOAD_COOLDOWN_MS
    ) {
      return local;
    }

    const loadPromise = (async () => {
      try {
        const hasCached = this._settingsCache.has(scopedKey);
        const snap = await getDoc(doc(db, 'users', uid));
        this._lastSettingsLoadAt.set(uid, Date.now());
        const cloud = snap.exists() ? (snap.data()?.youtubeChannelSettings as any) : null;
        if (cloud && typeof cloud === 'object') {
          const localUpdatedAt = typeof (local as any).updatedAt === 'string' ? (local as any).updatedAt : '';
          const cloudUpdatedAt = typeof cloud.updatedAt === 'string' ? cloud.updatedAt : '';
          const preferCloud = !hasCached || (cloudUpdatedAt && (!localUpdatedAt || cloudUpdatedAt >= localUpdatedAt));

          const pickHttps = (primary?: string, secondary?: string) =>
            primary && !primary.startsWith('blob:')
              ? primary
              : secondary && !secondary.startsWith('blob:')
              ? secondary
              : primary || secondary;

          const merged: YouTubeChannelBrandingSettings = preferCloud
            ? {
                ...DEFAULT_BRANDING_SETTINGS,
                ...cloud,
                introVideoUrl: pickHttps(cloud.introVideoUrl, local.introVideoUrl),
                outroVideoUrl: pickHttps(cloud.outroVideoUrl, local.outroVideoUrl),
                lowerThirdBannerUrl: pickHttps(cloud.lowerThirdBannerUrl, local.lowerThirdBannerUrl),
                watermark: {
                  ...DEFAULT_BRANDING_SETTINGS.watermark,
                  ...(cloud.watermark || {}),
                  logoUrl: pickHttps(cloud.watermark?.logoUrl, local.watermark?.logoUrl),
                  logoVideoUrl: pickHttps(cloud.watermark?.logoVideoUrl, local.watermark?.logoVideoUrl),
                  logoDataUrl: local.watermark?.logoDataUrl || cloud.watermark?.logoDataUrl,
                  logoVideoBlob: local.watermark?.logoVideoBlob,
                },
              }
            : {
                ...DEFAULT_BRANDING_SETTINGS,
                ...cloud,
                ...local,
                introVideoUrl: pickHttps(local.introVideoUrl, cloud.introVideoUrl),
                outroVideoUrl: pickHttps(local.outroVideoUrl, cloud.outroVideoUrl),
                lowerThirdBannerUrl: pickHttps(local.lowerThirdBannerUrl, cloud.lowerThirdBannerUrl),
                watermark: {
                  ...DEFAULT_BRANDING_SETTINGS.watermark,
                  ...(cloud.watermark || {}),
                  ...(local.watermark || {}),
                  logoUrl: pickHttps(local.watermark?.logoUrl, cloud.watermark?.logoUrl),
                  logoVideoUrl: pickHttps(local.watermark?.logoVideoUrl, cloud.watermark?.logoVideoUrl),
                  logoDataUrl: local.watermark?.logoDataUrl || cloud.watermark?.logoDataUrl,
                  logoVideoBlob: local.watermark?.logoVideoBlob,
                },
              };
          this.saveSettings(merged, { skipCloudSync: true, skipNotify: true });
          // Clean up any stale legacy localStorage entries from older browser sessions
          this.purgeLegacyLocalStorageKeys([scopedKey, SETTINGS_STORAGE_KEY]);
          return merged;
        }
      } catch {
        // Ignore offline/permission errors and keep in-memory cache
      } finally {
        this._inFlightSettingsLoad.delete(uid);
      }
      return local;
    })();

    this._inFlightSettingsLoad.set(uid, loadPromise);
    return loadPromise;
  }

  /**
   * Restores connected YouTube channels from the server-side Firestore registry
   * so channel connections work seamlessly across browsers and devices.
   */
  static async syncConnectedChannelsFromServer(
    options?: { force?: boolean }
  ): Promise<YouTubeConnectedAccount[]> {
    const localList = this.getConnectedAccountsList();
    const uid = auth?.currentUser?.uid;
    if (!isFirebaseConfigured || !uid) return localList;

    const existingPromise = this._inFlightChannelSync.get(uid);
    if (existingPromise) return existingPromise;

    const lastSync = this._lastChannelSyncAt.get(uid) || 0;
    if (!options?.force && localList.length > 0 && Date.now() - lastSync < this.CHANNEL_SYNC_COOLDOWN_MS) {
      return localList;
    }

    const syncPromise = (async () => {
      try {
        const resp = await authFetch(`${getComposeVideoBaseUrl()}?action=list_connected_channels`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? AbortSignal.timeout(8000)
            : undefined,
        });
        this._lastChannelSyncAt.set(uid, Date.now());
        if (!resp.ok) return localList;
        const data = await resp.json().catch(() => null);
        const serverChannels: any[] = Array.isArray(data?.channels) ? data.channels : [];
        if (serverChannels.length === 0) return localList;

        const byId = new Map<string, YouTubeConnectedAccount>();
        for (const acc of localList) {
          if (acc.channelId) byId.set(acc.channelId, acc);
        }
        let changed = false;
        for (const srv of serverChannels) {
          if (!srv?.channelId) continue;
          const existing = byId.get(srv.channelId);
          const nextAcc: YouTubeConnectedAccount = {
            ...(existing || {}),
            isConnected: true,
            channelId: srv.channelId,
            channelTitle: srv.channelTitle || existing?.channelTitle || 'YouTube Channel',
            channelCustomUrl: srv.channelCustomUrl || existing?.channelCustomUrl,
            channelAvatar: srv.channelAvatar || existing?.channelAvatar,
            subscriberCount: typeof srv.subscriberCount === 'number' ? srv.subscriberCount : existing?.subscriberCount,
            googleEmail: srv.googleEmail || existing?.googleEmail,
            clientId: srv.clientId || existing?.clientId,
            poolNodeId: srv.poolNodeId || existing?.poolNodeId,
            oauthMode: 'platform_pool',
            hasRefreshToken: Boolean(srv.hasRefreshToken || existing?.hasRefreshToken || existing?.refreshToken),
            connectedAt: existing?.connectedAt || srv.updatedAt || new Date().toISOString(),
          };
          if (
            !existing ||
            existing.channelTitle !== nextAcc.channelTitle ||
            existing.channelAvatar !== nextAcc.channelAvatar ||
            existing.subscriberCount !== nextAcc.subscriberCount ||
            existing.hasRefreshToken !== nextAcc.hasRefreshToken ||
            existing.clientId !== nextAcc.clientId ||
            existing.poolNodeId !== nextAcc.poolNodeId
          ) {
            changed = true;
          }
          byId.set(srv.channelId, nextAcc);
        }
        const mergedList = Array.from(byId.values());
        const currentActive = this.getConnectedAccount();
        const activeAccount =
          (currentActive.isConnected && currentActive.channelId && byId.get(currentActive.channelId)) ||
          mergedList[0];

        if (changed || !currentActive.isConnected) {
          const listKey = getUserScopedKey(ACCOUNTS_LIST_STORAGE_KEY);
          const accKey = getUserScopedKey(ACCOUNT_STORAGE_KEY);
          if (this.useBrowserLocalStorageFallback()) {
            try {
              localStorage.setItem(listKey, JSON.stringify(mergedList));
              if (activeAccount) {
                localStorage.setItem(accKey, JSON.stringify(activeAccount));
              }
            } catch {
              // Ignore storage cache errors
            }
          } else {
            this._accountsListCache.set(listKey, mergedList);
            if (activeAccount) {
              this._activeAccountCache.set(accKey, activeAccount);
            }
            // Purge any legacy token/account localStorage keys from older builds
            this.purgeLegacyLocalStorageKeys([listKey, accKey, ACCOUNTS_LIST_STORAGE_KEY, ACCOUNT_STORAGE_KEY]);
          }
          if (activeAccount) {
            this.notifyAccountUpdated(activeAccount);
          }
        }
        return mergedList;
      } catch {
        return localList;
      } finally {
        this._inFlightChannelSync.delete(uid);
      }
    })();

    this._inFlightChannelSync.set(uid, syncPromise);
    return syncPromise;
  }

  /**
   * Retrieves currently connected YouTube account (strictly scoped to the signed-in user).
   * In production, stored strictly in memory + server-side Firestore (never localStorage).
   */
  static getConnectedAccount(): YouTubeConnectedAccount {
    const accKey = getUserScopedKey(ACCOUNT_STORAGE_KEY);
    const inMem = this._activeAccountCache.get(accKey);
    if (inMem) {
      const mem = inMem.channelId ? this._inMemoryTokenCache.get(inMem.channelId) : undefined;
      if (
        mem &&
        mem.tokenExpiresAt > Date.now() &&
        (!inMem.accessToken || (inMem.tokenExpiresAt || 0) < mem.tokenExpiresAt)
      ) {
        return {
          ...inMem,
          accessToken: mem.accessToken,
          tokenExpiresAt: mem.tokenExpiresAt,
          lastRefreshedAt: mem.lastRefreshedAt,
          ...(mem.refreshToken && !inMem.refreshToken ? { refreshToken: mem.refreshToken } : {}),
        };
      }
      return inMem;
    }

    if (this.useBrowserLocalStorageFallback()) {
      try {
        const stored = localStorage.getItem(accKey);
        if (stored) {
          const parsed = JSON.parse(stored) as YouTubeConnectedAccount;
          const memKey = parsed.channelId || '';
          const mem = memKey ? this._inMemoryTokenCache.get(memKey) : undefined;
          if (
            mem &&
            mem.tokenExpiresAt > Date.now() &&
            (!parsed.accessToken || (parsed.tokenExpiresAt || 0) < mem.tokenExpiresAt)
          ) {
            return {
              ...parsed,
              accessToken: mem.accessToken,
              tokenExpiresAt: mem.tokenExpiresAt,
              lastRefreshedAt: mem.lastRefreshedAt,
              ...(mem.refreshToken && !parsed.refreshToken ? { refreshToken: mem.refreshToken } : {}),
            };
          }
          return parsed;
        }
      } catch (e) {
        console.warn('Failed to parse YouTube account from storage fallback:', e);
      }
    }

    return {
      isConnected: false,
    };
  }

  /**
   * Retrieves all connected YouTube channels for the currently signed-in user.
   */
  static getConnectedAccountsList(): YouTubeConnectedAccount[] {
    const listKey = getUserScopedKey(ACCOUNTS_LIST_STORAGE_KEY);
    const inMemList = this._accountsListCache.get(listKey);
    if (Array.isArray(inMemList) && inMemList.length > 0) return inMemList;

    if (this.useBrowserLocalStorageFallback()) {
      try {
        const stored = localStorage.getItem(listKey);
        if (stored) {
          const list = JSON.parse(stored);
          if (Array.isArray(list) && list.length > 0) return list;
        }
      } catch (e) {}
    }
    const current = this.getConnectedAccount();
    return current.isConnected ? [current] : [];
  }

  /**
   * Saves or disconnects YouTube account and keeps the user's multi-channel registry synchronized.
   * In production, OAuth tokens stay strictly in server-side Firestore + browser RAM (never localStorage).
   */
  static saveConnectedAccount(account: YouTubeConnectedAccount): void {
    try {
      // Strip any accidental clientSecret before persistence
      const sanitized: YouTubeConnectedAccount = { ...account };
      delete (sanitized as any).clientSecret;

      // Preserve existing refreshToken for the same channelId if omitted on re-auth
      if (sanitized.isConnected && sanitized.channelId && !sanitized.refreshToken && !sanitized.needsReconnect) {
        const list = this.getConnectedAccountsList();
        const prevForChannel = list.find((c) => c.channelId === sanitized.channelId);
        if (prevForChannel?.refreshToken) {
          sanitized.refreshToken = prevForChannel.refreshToken;
        }
      }
      sanitized.hasRefreshToken = Boolean(sanitized.refreshToken || sanitized.hasRefreshToken);

      if (sanitized.isConnected && sanitized.channelId && sanitized.accessToken && sanitized.tokenExpiresAt) {
        this._inMemoryTokenCache.set(sanitized.channelId, {
          accessToken: sanitized.accessToken,
          tokenExpiresAt: sanitized.tokenExpiresAt,
          lastRefreshedAt: sanitized.lastRefreshedAt || new Date().toISOString(),
          refreshToken: sanitized.refreshToken,
        });
      } else if (!sanitized.isConnected && sanitized.channelId) {
        this._inMemoryTokenCache.delete(sanitized.channelId);
      }

      const accKey = getUserScopedKey(ACCOUNT_STORAGE_KEY);
      const listKey = getUserScopedKey(ACCOUNTS_LIST_STORAGE_KEY);
      if (this.useBrowserLocalStorageFallback()) {
        localStorage.setItem(accKey, JSON.stringify(sanitized));
        if (sanitized.isConnected && sanitized.channelId) {
          const list = this.getConnectedAccountsList().map((c) => {
            const copy = { ...c };
            delete (copy as any).clientSecret;
            return copy;
          });
          const existingIdx = list.findIndex((c) => c.channelId === sanitized.channelId);
          if (existingIdx >= 0) {
            list[existingIdx] = sanitized;
          } else {
            list.push(sanitized);
          }
          localStorage.setItem(listKey, JSON.stringify(list));
        }
      } else {
        this._activeAccountCache.set(accKey, sanitized);
        if (sanitized.isConnected && sanitized.channelId) {
          const list = this.getConnectedAccountsList().map((c) => {
            const copy = { ...c };
            delete (copy as any).clientSecret;
            return copy;
          });
          const existingIdx = list.findIndex((c) => c.channelId === sanitized.channelId);
          if (existingIdx >= 0) {
            list[existingIdx] = sanitized;
          } else {
            list.push(sanitized);
          }
          this._accountsListCache.set(listKey, list);
        }
        this.purgeLegacyLocalStorageKeys([accKey, listKey, ACCOUNT_STORAGE_KEY, ACCOUNTS_LIST_STORAGE_KEY]);
      }
      this.notifyAccountUpdated(sanitized);
    } catch (e) {
      console.error('Failed to persist connected YouTube account:', e);
    }
  }

  /**
   * Switches the active broadcast channel from the multi-channel list with 1-click.
   */
  static switchActiveChannel(channelId: string): YouTubeConnectedAccount | null {
    const list = this.getConnectedAccountsList();
    const target = list.find((c) => c.channelId === channelId);
    if (target) {
      this.saveConnectedAccount(target);
      return target;
    }
    return null;
  }

  /**
   * 1-Click Google Sign-In + Multi-Channel Discovery:
   * Uses the platform's managed auto-scaling OAuth pool so publishers never touch technical
   * setup. Returns ALL YouTube channels on the signed-in Google account so the publisher can
   * pick one or more channels in the checklist modal.
   */
  static async discoverGoogleYouTubeChannels(override?: {
    clientId?: string;
    poolNodeId?: string;
    hasServerSecret?: boolean;
  }): Promise<YouTubeConnectDiscoveryResult> {
    const platformConfig = override?.clientId
      ? {
          clientId: override.clientId.trim(),
          poolNodeId: override.poolNodeId || 'primary_default',
          hasServerSecret: override.hasServerSecret ?? true,
          fromServerPool: Boolean(override.hasServerSecret),
        }
      : await this.getPlatformConnectConfig();

    const clientId = platformConfig.clientId;
    const poolNodeId = platformConfig.poolNodeId;
    const hasServerSecret = platformConfig.hasServerSecret;
    const fromServerPool = platformConfig.fromServerPool;
    const currentOrigin = typeof window !== 'undefined' ? window.location?.origin || '' : '';
    const isPreviewOrigin = Boolean(currentOrigin) && isPreviewOrLocalOrigin(currentOrigin);

    // Mode 0 (Origin-Safe Firebase Auth Popup):
    // Prevents Google's "Error 400: origin_mismatch" whenever running on preview/local origins
    // or whenever server-side OAuth code exchange is not yet active on the backend.
    if (isFirebaseConfigured && (isPreviewOrigin || !fromServerPool || !hasServerSecret)) {
      return this.signInYouTubeViaFirebasePopup(clientId, poolNodeId);
    }

    if (!clientId || !GOOGLE_OAUTH_CLIENT_ID_PATTERN.test(clientId)) {
      throw new Error(
        'YouTube channel connection is temporarily unavailable. Please try again in a moment.'
      );
    }

    const cloudRunExchangeUrl = `${getComposeVideoBaseUrl()}?action=exchange_code`;
    const gis = await this.waitForGisOAuth2(4000);

    if (!gis) {
      if (isFirebaseConfigured) {
        return this.signInYouTubeViaFirebasePopup(clientId, poolNodeId);
      }
      throw new Error(
        'Google Sign-In is still loading. Please wait a second and click Connect YouTube Channel again.'
      );
    }

    // Mode A: Managed platform code exchange (permanent background refresh + multi-channel discovery)
    if (fromServerPool && hasServerSecret && !isPreviewOrigin && typeof gis.initCodeClient === 'function') {
      const gisOutcome = await new Promise<{
        result?: YouTubeConnectDiscoveryResult;
        userCancelled?: boolean;
        fatalError?: string;
      }>((resolve) => {
        let isHandled = false;

        try {
          const client = gis.initCodeClient({
            client_id: clientId,
            scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
            ux_mode: 'popup',
            select_account: true,
            callback: async (response: any) => {
              if (isHandled) return;
              isHandled = true;

              if (response.error) {
                console.warn('[YouTube Auth] GIS authorization returned error:', response.error);
                if (response.error === 'access_denied') {
                  return resolve({
                    fatalError:
                      'YouTube permission was declined. Please sign in and allow YouTube access to connect your channels.',
                  });
                }
                return resolve({ userCancelled: true });
              }

              if (!response.code) {
                return resolve({ userCancelled: true });
              }

              try {
                const exchangeHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
                try {
                  const idToken = await auth?.currentUser?.getIdToken?.();
                  if (idToken) {
                    exchangeHeaders.Authorization = `Bearer ${idToken}`;
                  }
                } catch {}

                const exResp = await fetch(cloudRunExchangeUrl, {
                  method: 'POST',
                  headers: exchangeHeaders,
                  body: JSON.stringify({
                    code: response.code,
                    clientId,
                    poolNodeId,
                    redirectUri: 'postmessage',
                  }),
                });

                if (exResp.ok) {
                  const data = await exResp.json();
                  const accessToken = data.accessToken || '';
                  let channels: YouTubeDiscoveredChannel[] = Array.isArray(data.channels)
                    ? data.channels
                        .filter((c: any) => c && c.channelId)
                        .map((c: any) => ({
                          channelId: String(c.channelId),
                          channelTitle: String(c.channelTitle || 'YouTube Channel'),
                          channelCustomUrl: c.channelCustomUrl || undefined,
                          channelAvatar: c.channelAvatar || '',
                          subscriberCount: Number(c.subscriberCount) || 0,
                          videoCount: Number(c.videoCount) || 0,
                        }))
                    : [];

                  // If backend is still on older single-channel response, discover full channel list directly
                  if (channels.length === 0 && accessToken) {
                    channels = await this.fetchAllYouTubeChannelsWithAccessToken(accessToken);
                  }
                  if (channels.length === 0 && data.channelId) {
                    channels = [
                      {
                        channelId: String(data.channelId),
                        channelTitle: String(data.channelTitle || 'YouTube Channel'),
                        channelAvatar: data.channelAvatar || '',
                        subscriberCount: Number(data.subscriberCount) || 0,
                      },
                    ];
                  }

                  return resolve({
                    result: {
                      channels,
                      accessToken,
                      refreshToken: data.refreshToken || undefined,
                      hasRefreshToken: Boolean(data.refreshToken || data.hasRefreshToken),
                      tokenExpiresAt:
                        typeof data.tokenExpiresAt === 'number'
                          ? data.tokenExpiresAt
                          : Date.now() + 3500 * 1000,
                      googleEmail: data.googleEmail || undefined,
                      clientId,
                      poolNodeId: data.poolNodeId || poolNodeId,
                    },
                  });
                }

                const errData = await exResp.json().catch(() => ({}));
                console.warn('[YouTube Auth] Server code exchange failed:', errData);
                resolve({
                  fatalError:
                    'Could not finish connecting your Google account right now. Please try again in a moment.',
                });
              } catch (exErr: any) {
                console.warn('[YouTube Auth] Server exchange exception:', exErr);
                resolve({
                  fatalError:
                    'Temporary connection issue while signing in to YouTube. Please check your internet and try again.',
                });
              }
            },
            error_callback: (err: any) => {
              console.warn('[YouTube Auth] GIS popup error callback:', err);
              if (!isHandled) {
                isHandled = true;
                if (err?.type === 'popup_closed') {
                  resolve({ userCancelled: true });
                } else {
                  resolve({
                    fatalError:
                      'Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.',
                  });
                }
              }
            },
          });

          client.requestCode();
        } catch (gisInitErr: any) {
          console.warn('[YouTube Auth] GIS init exception:', gisInitErr);
          resolve({ fatalError: 'Could not open Google Sign-In. Please refresh and try again.' });
        }
      });

      if (gisOutcome.result) {
        return gisOutcome.result;
      }
      if (gisOutcome.userCancelled) {
        throw new Error('Google Sign-In was closed before selecting a channel.');
      }
      if (gisOutcome.fatalError) {
        throw new Error(gisOutcome.fatalError);
      }
    }

    // Mode B: Direct GIS token flow fallback (discovers all channels cleanly)
    if (typeof gis.initTokenClient !== 'function') {
      throw new Error('Google Sign-In is unavailable right now. Please refresh and try again.');
    }

    const tokenOutcome = await new Promise<{
      accessToken?: string;
      expiresIn?: number;
      userCancelled?: boolean;
      fatalError?: string;
    }>((resolve) => {
      let isHandled = false;
      try {
        const tokenClient = gis.initTokenClient({
          client_id: clientId,
          scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
          prompt: 'consent select_account',
          callback: (resp: any) => {
            if (isHandled) return;
            isHandled = true;
            if (resp?.error) {
              if (resp.error === 'access_denied') {
                return resolve({
                  fatalError:
                    'YouTube permission was declined. Please sign in and allow YouTube access to connect your channels.',
                });
              }
              return resolve({ userCancelled: true });
            }
            if (!resp?.access_token) {
              return resolve({ userCancelled: true });
            }
            resolve({
              accessToken: resp.access_token,
              expiresIn: Number(resp.expires_in) || 3500,
            });
          },
          error_callback: (err: any) => {
            if (isHandled) return;
            isHandled = true;
            if (err?.type === 'popup_closed') {
              resolve({ userCancelled: true });
            } else {
              resolve({
                fatalError:
                  'Google Sign-In popup was blocked by your browser. Please allow popups for this site and try again.',
              });
            }
          },
        });
        tokenClient.requestAccessToken();
      } catch {
        resolve({ fatalError: 'Could not start Google Sign-In. Please try again.' });
      }
    });

    if (tokenOutcome.userCancelled) {
      throw new Error('Google Sign-In was closed before selecting a channel.');
    }
    if (tokenOutcome.fatalError || !tokenOutcome.accessToken) {
      throw new Error(tokenOutcome.fatalError || 'Could not sign in to Google. Please try again.');
    }

    const channels = await this.fetchAllYouTubeChannelsWithAccessToken(tokenOutcome.accessToken);

    return {
      channels,
      accessToken: tokenOutcome.accessToken,
      hasRefreshToken: false,
      tokenExpiresAt: Date.now() + (tokenOutcome.expiresIn || 3500) * 1000,
      clientId,
      poolNodeId,
    };
  }

  /**
   * Saves one or more channels selected by the publisher in the channel checklist modal
   * and sets the primary active broadcast channel.
   */
  static connectSelectedChannels(
    discovery: YouTubeConnectDiscoveryResult,
    selectedChannelIds: string[]
  ): YouTubeConnectedAccount {
    const idSet = new Set(selectedChannelIds.filter(Boolean));
    const chosen = discovery.channels.filter((ch) => idSet.has(ch.channelId));
    if (chosen.length === 0) {
      throw new Error('Please select at least one YouTube channel to connect.');
    }

    const existingList = this.getConnectedAccountsList().map((c) => {
      const copy = { ...c };
      delete (copy as any).clientSecret;
      return copy;
    });
    const currentActive = this.getConnectedAccount();
    const nowIso = new Date().toISOString();

    const updatedMap = new Map<string, YouTubeConnectedAccount>();
    for (const acc of existingList) {
      if (acc.channelId) {
        updatedMap.set(acc.channelId, acc);
      }
    }

    const newlyConnected: YouTubeConnectedAccount[] = chosen.map((ch) => {
      const prev = updatedMap.get(ch.channelId);
      const effectiveRefreshToken = discovery.refreshToken || prev?.refreshToken;
      const acc: YouTubeConnectedAccount = {
        isConnected: true,
        channelId: ch.channelId,
        channelTitle: ch.channelTitle,
        channelCustomUrl: ch.channelCustomUrl,
        channelAvatar: ch.channelAvatar,
        subscriberCount: ch.subscriberCount,
        googleEmail: discovery.googleEmail || prev?.googleEmail,
        accessToken: discovery.accessToken,
        refreshToken: effectiveRefreshToken,
        hasRefreshToken: Boolean(effectiveRefreshToken || discovery.hasRefreshToken),
        tokenExpiresAt: discovery.tokenExpiresAt,
        lastRefreshedAt: nowIso,
        needsReconnect: false,
        reconnectReason: undefined,
        clientId: discovery.clientId,
        poolNodeId: discovery.poolNodeId,
        oauthMode: 'platform_pool',
        connectedAt: prev?.connectedAt || nowIso,
      };
      updatedMap.set(ch.channelId, acc);
      return acc;
    });

    const mergedList = Array.from(updatedMap.values());
    const activeAccount =
      (currentActive.isConnected &&
        currentActive.channelId &&
        newlyConnected.find((c) => c.channelId === currentActive.channelId)) ||
      newlyConnected[0];

    try {
      const listKey = getUserScopedKey(ACCOUNTS_LIST_STORAGE_KEY);
      const accKey = getUserScopedKey(ACCOUNT_STORAGE_KEY);
      if (activeAccount?.channelId && activeAccount.accessToken && activeAccount.tokenExpiresAt) {
        this._inMemoryTokenCache.set(activeAccount.channelId, {
          accessToken: activeAccount.accessToken,
          tokenExpiresAt: activeAccount.tokenExpiresAt,
          lastRefreshedAt: activeAccount.lastRefreshedAt || new Date().toISOString(),
          refreshToken: activeAccount.refreshToken,
        });
      }
      if (this.useBrowserLocalStorageFallback()) {
        localStorage.setItem(listKey, JSON.stringify(mergedList));
        localStorage.setItem(accKey, JSON.stringify(activeAccount));
      } else {
        this._accountsListCache.set(listKey, mergedList);
        this._activeAccountCache.set(accKey, activeAccount);
        this.purgeLegacyLocalStorageKeys([listKey, accKey, ACCOUNTS_LIST_STORAGE_KEY, ACCOUNT_STORAGE_KEY]);
      }
      this.notifyAccountUpdated(activeAccount);
    } catch (e) {
      console.error('Failed to persist selected YouTube channels:', e);
    }

    return activeAccount;
  }

  /**
   * 1-Click direct connect / quick reconnect (used by Broadcast Studio quick-reconnect button).
   * Automatically reconnects the active channel (or connects all discovered channels).
   */
  static async connectGoogleYouTubeChannel(override?: {
    clientId?: string;
    poolNodeId?: string;
    hasServerSecret?: boolean;
  }): Promise<YouTubeConnectedAccount> {
    const discovery = await this.discoverGoogleYouTubeChannels(override);
    if (discovery.channels.length === 0) {
      throw new Error(
        'No YouTube channel was found on this Google account. Please create a YouTube channel first and try again.'
      );
    }

    const current = this.getConnectedAccount();
    const matchingCurrent =
      current.isConnected && current.channelId
        ? discovery.channels.find((c) => c.channelId === current.channelId)
        : undefined;

    const idsToConnect = matchingCurrent
      ? [matchingCurrent.channelId]
      : discovery.channels.map((c) => c.channelId);

    return this.connectSelectedChannels(discovery, idsToConnect);
  }

  /**
   * Connect YouTube channel using manual OAuth Access Token or Service Credentials.
   * Used for enterprise environments or direct API access.
   */
  static async connectWithAccessToken(token: string, channelName?: string): Promise<YouTubeConnectedAccount> {
    if (!token.trim()) {
      throw new Error('Access token cannot be empty.');
    }

    let channelTitle = channelName || 'Custom YouTube Channel';
    let channelId = 'UC_CustomChannel';
    let subscribers = 0;
    let channelAvatar = '';

    try {
      const resp = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data.items && data.items.length > 0) {
          const item = data.items[0];
          channelId = item.id;
          channelTitle = item.snippet?.title || channelTitle;
          channelAvatar = item.snippet?.thumbnails?.default?.url || '';
          subscribers = parseInt(item.statistics?.subscriberCount || '0', 10);
        }
      }
    } catch (e) {
      console.warn('Failed to query channel with token:', e);
    }

    const connected: YouTubeConnectedAccount = {
      isConnected: true,
      channelId,
      channelTitle,
      channelAvatar,
      subscriberCount: subscribers,
      accessToken: token,
      connectedAt: new Date().toISOString(),
    };

    this.saveConnectedAccount(connected);
    return connected;
  }

  /**
   * Automatically exchanges a permanent Google OAuth Refresh Token for a fresh short-lived Access Token.
   * Calls Google Cloud Run token microservice to execute the secure token exchange with transient retries.
   */
  static async refreshAccessToken(
    refreshToken: string,
    clientId?: string,
    channelId?: string,
    poolNodeId?: string
  ): Promise<{ accessToken: string; expiresIn: number; refreshToken?: string }> {
    const effectiveClientId =
      clientId?.trim() ||
      getDefaultPlatformYouTubeClientId() ||
      '';

    const endpoint = `${getComposeVideoBaseUrl()}?action=refresh_token`;
    const maxAttempts = 3;
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            refreshToken,
            clientId: effectiveClientId,
            ...(channelId ? { channelId } : {}),
            ...(poolNodeId ? { poolNodeId } : {}),
          }),
        });

        if (resp.ok) {
          const data = await resp.json();
          if (data.access_token) {
            return {
              accessToken: data.access_token,
              expiresIn: data.expires_in || 3600,
              refreshToken: data.refresh_token || undefined,
            };
          }
        }

        const errData = await resp.json().catch(() => ({}));
        const errCode = errData?.error || `http_${resp.status}`;
        const errDesc = errData?.error_description || '';
        const requiresReconnect =
          Boolean(errData?.requiresReconnect) ||
          ((resp.status === 400 || resp.status === 401) &&
            (errCode === 'invalid_grant' ||
              errCode === 'unauthorized_client' ||
              errCode === 'missing_refresh_token' ||
              /expired|revoked/i.test(errDesc)));

        const err: any = new Error(
          `Token refresh failed with HTTP ${resp.status}: ${errCode}${errDesc ? ` (${errDesc})` : ''}`
        );
        err.requiresReconnect = requiresReconnect;
        err.errorCode = errCode;
        err.httpStatus = resp.status;

        // Never retry permanent OAuth invalid_grant / revoked token errors
        if (requiresReconnect || (resp.status >= 400 && resp.status < 500 && resp.status !== 429)) {
          throw err;
        }
        lastError = err;
      } catch (e: any) {
        if (e?.requiresReconnect || (e?.httpStatus >= 400 && e?.httpStatus < 500 && e?.httpStatus !== 429)) {
          throw e;
        }
        lastError = e;
      }

      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 450));
      }
    }

    throw lastError || new Error('Token refresh failed after multiple attempts.');
  }

  /**
   * Connect YouTube channel using a permanent OAuth 2.0 Refresh Token.
   * Provides permanent 24/7 autonomous connectivity without requiring users or reporters to re-login every hour!
   */
  static async connectWithRefreshToken(
    refreshToken: string,
    channelName?: string,
    clientId?: string
  ): Promise<YouTubeConnectedAccount> {
    if (!refreshToken.trim()) {
      throw new Error('Refresh token cannot be empty.');
    }

    const refreshed = await this.refreshAccessToken(refreshToken.trim(), clientId?.trim());
    const accessToken = refreshed.accessToken;

    let channelTitle = channelName || 'Official News Channel';
    let channelId = 'UC_PermanentChannel';
    let subscribers = 0;
    let channelAvatar = '';

    try {
      const resp = await fetch(
        'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data.items && data.items.length > 0) {
          const item = data.items[0];
          channelId = item.id;
          channelTitle = item.snippet?.title || channelTitle;
          channelAvatar = item.snippet?.thumbnails?.default?.url || '';
          subscribers = parseInt(item.statistics?.subscriberCount || '0', 10);
        }
      }
    } catch (e) {
      console.warn('Channel query with refreshed token error:', e);
    }

    const connected: YouTubeConnectedAccount = {
      isConnected: true,
      channelId,
      channelTitle,
      channelAvatar,
      subscriberCount: subscribers,
      accessToken,
      refreshToken: refreshToken.trim(),
      tokenExpiresAt: Date.now() + (refreshed.expiresIn || 3500) * 1000,
      clientId: clientId?.trim(),
      connectedAt: new Date().toISOString(),
    };

    this.saveConnectedAccount(connected);
    return connected;
  }

  /**
   * Sanitizes video metadata to strictly satisfy YouTube Data API v3 limits
   * (title <= 100 chars, description <= 5000 chars, no '<' or '>', tags total <= 480 chars).
   */
  static sanitizeYouTubeMetadata(params: {
    title: string;
    description: string;
    tags: string[];
  }): { title: string; description: string; tags: string[] } {
    const cleanAngleBrackets = (s: string) => s.replace(/[<>]/g, '').trim();

    const safeTitle = (cleanAngleBrackets(params.title || '') || 'NewsPress Broadcast').slice(0, 100);
    const safeDescription = cleanAngleBrackets(params.description || '').slice(0, 5000);

    const safeTags: string[] = [];
    let totalTagChars = 0;
    for (const rawTag of params.tags || []) {
      const cleaned = cleanAngleBrackets(String(rawTag || '').replace(/^#+/, '')).slice(0, 60);
      if (!cleaned) continue;
      const addedLen = cleaned.includes(' ') ? cleaned.length + 2 : cleaned.length;
      if (totalTagChars + addedLen + (safeTags.length > 0 ? 1 : 0) > 480) break;
      safeTags.push(cleaned);
      totalTagChars += addedLen + (safeTags.length > 1 ? 1 : 0);
      if (safeTags.length >= 30) break;
    }

    return { title: safeTitle, description: safeDescription, tags: safeTags };
  }

  /**
   * Ensures an active, unexpired YouTube OAuth access token is available.
   * Deduplicates concurrent refreshes, retries transient errors, and flags permanent revocations cleanly.
   */
  static async getValidAccessToken(forceRefresh = false): Promise<string> {
    const account = this.getConnectedAccount();
    if (!account.isConnected) {
      throw new Error(
        'No YouTube channel connected. Please connect your YouTube channel in Channel Settings before publishing.'
      );
    }

    const now = Date.now();
    const hasExpiry = typeof account.tokenExpiresAt === 'number' && account.tokenExpiresAt > 0;
    const isNearExpiry =
      forceRefresh ||
      !account.accessToken ||
      (hasExpiry ? now >= account.tokenExpiresAt! - 300000 : false);
    const isHardExpired =
      !account.accessToken || (hasExpiry ? now >= account.tokenExpiresAt! - 15000 : false);

    const canRefresh = Boolean(account.refreshToken || account.hasRefreshToken);

    if (canRefresh && isNearExpiry) {
      const lockKey = account.channelId || 'active';
      const mem = account.channelId ? this._inMemoryTokenCache.get(account.channelId) : undefined;
      if (
        !forceRefresh &&
        mem &&
        mem.accessToken &&
        mem.tokenExpiresAt > now + 300_000
      ) {
        return mem.accessToken;
      }
      const existingPromise = this._inFlightTokenRefresh.get(lockKey);
      if (existingPromise) {
        return existingPromise;
      }

      const refreshPromise = (async () => {
        try {
          console.log('[YouTube Auth] Silently refreshing access token using refresh token...');
          const refreshed = await this.refreshAccessToken(
            account.refreshToken || '',
            account.clientId,
            account.channelId,
            account.poolNodeId
          );
          if (refreshed.accessToken) {
            const latest = this.getConnectedAccount();
            const updated: YouTubeConnectedAccount = {
              ...(latest.channelId === account.channelId ? latest : account),
              accessToken: refreshed.accessToken,
              tokenExpiresAt: Date.now() + (refreshed.expiresIn || 3500) * 1000,
              lastRefreshedAt: new Date().toISOString(),
              needsReconnect: false,
              reconnectReason: undefined,
              ...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
            };
            this.saveConnectedAccount(updated);
            return updated.accessToken!;
          }
          throw new Error('Refresh response did not include a valid access token.');
        } catch (e: any) {
          console.warn('[YouTube Auth] Auto-refresh with refresh token failed:', e?.message);
          if (e?.requiresReconnect) {
            const latest = this.getConnectedAccount();
            const target = latest.channelId === account.channelId ? { ...latest } : { ...account };
            target.needsReconnect = true;
            target.reconnectReason =
              'Your YouTube sign-in expired. Click Reconnect to continue publishing.';
            if (isHardExpired) {
              target.accessToken = undefined;
            }
            this.saveConnectedAccount(target);
            throw new Error(
              'Your YouTube channel connection expired. Please click Reconnect in Channel Settings.'
            );
          }

          if (!isHardExpired && account.accessToken && !forceRefresh) {
            return account.accessToken;
          }

          throw new Error(
            'Temporary connection issue while refreshing your YouTube session. Please try again in a moment.'
          );
        } finally {
          this._inFlightTokenRefresh.delete(lockKey);
        }
      })();

      this._inFlightTokenRefresh.set(lockKey, refreshPromise);
      return refreshPromise;
    }

    if (isHardExpired && !canRefresh) {
      const target: YouTubeConnectedAccount = {
        ...account,
        needsReconnect: true,
        reconnectReason:
          'Your YouTube sign-in needs a quick refresh. Click Reconnect to continue publishing.',
        accessToken: undefined,
      };
      this.saveConnectedAccount(target);
      throw new Error(
        'Your YouTube channel connection expired. Please click Reconnect in Channel Settings.'
      );
    }

    if (account.accessToken) {
      return account.accessToken;
    }

    throw new Error(
      'Your YouTube channel connection expired. Please click Reconnect in Channel Settings.'
    );
  }

  /**
   * Proactively refreshes expiring tokens in the background without throwing.
   * Keeps sessions warm and surfaces expired/revoked state immediately on page load.
   */
  static async ensureFreshTokenSilently(): Promise<YouTubeConnectedAccount> {
    const account = this.getConnectedAccount();
    if (!account.isConnected) return account;

    const now = Date.now();
    const hasExpiry = typeof account.tokenExpiresAt === 'number' && account.tokenExpiresAt > 0;
    const isApproachingExpiry =
      !account.accessToken || (hasExpiry ? now >= account.tokenExpiresAt! - 600000 : false);

    if (isApproachingExpiry && (account.refreshToken || account.hasRefreshToken)) {
      try {
        await this.getValidAccessToken();
      } catch {
        // State is updated via saveConnectedAccount when reconnect is required
      }
    } else if (!account.refreshToken && !account.hasRefreshToken && hasExpiry && now >= account.tokenExpiresAt! - 15000) {
      this.saveConnectedAccount({
        ...account,
        needsReconnect: true,
        reconnectReason: 'Your YouTube sign-in needs a quick refresh. Click Reconnect to continue publishing.',
      });
    }

    return this.getConnectedAccount();
  }

  /**
   * Disconnects a specific YouTube channel or clears all channels, purging ALL stored
   * YouTube API Authorized Data (OAuth tokens, channel profiles/metadata, and cached
   * broadcast records) locally and triggering immediate server-side deletion & revocation.
   */
  static disconnectYouTubeChannel(channelId?: string): void {
    const accountKey = getUserScopedKey(ACCOUNT_STORAGE_KEY);
    const listKey = getUserScopedKey(ACCOUNTS_LIST_STORAGE_KEY);
    const historyKey = getUserScopedKey(BROADCAST_HISTORY_STORAGE_KEY);
    const uid = getActiveUid();
    const portalYouTubeKey = uid ? `youpress_user_youtube_v2__uid_${uid}` : 'youpress_user_youtube_v2__guest';

    // Capture disconnected accounts before clearing localStorage so we can purge server-side records & revoke tokens
    const existingList = this.getConnectedAccountsList();
    const existingActive = this.getConnectedAccount();
    const allBefore = existingList.length > 0 ? existingList : existingActive.isConnected ? [existingActive] : [];
    const targetsToPurge = channelId
      ? allBefore.filter((c) => c.channelId === channelId)
      : allBefore;
    const channelIdsToPurge = Array.from(
      new Set([
        ...(channelId ? [channelId] : []),
        ...targetsToPurge.map((c) => c.channelId).filter((id): id is string => Boolean(id)),
      ])
    );
    const tokensToRevoke = Array.from(
      new Set(
        targetsToPurge
          .flatMap((c) => [c.refreshToken, c.accessToken])
          .filter((t): t is string => Boolean(t && t.trim()))
      )
    );

    if (!channelId) {
      this._activeAccountCache.delete(accountKey);
      this._accountsListCache.delete(listKey);
      this._broadcastHistoryCache.delete(historyKey);
      this._inMemoryTokenCache.clear();
      this._lastChannelSyncAt.clear();
      this._lastHistoryLoadAt.clear();
      this.purgeLegacyLocalStorageKeys([accountKey, listKey, historyKey, portalYouTubeKey, ACCOUNT_STORAGE_KEY, ACCOUNTS_LIST_STORAGE_KEY]);
      this.notifyAccountUpdated({ isConnected: false });
    } else {
      const list = existingList.filter((c) => c.channelId !== channelId);
      if (this.useBrowserLocalStorageFallback()) {
        localStorage.setItem(listKey, JSON.stringify(list));
      } else {
        this._accountsListCache.set(listKey, list);
      }
      this._inMemoryTokenCache.delete(channelId);

      // Purge cached YouTube broadcast metadata for the disconnected channel
      const existingHistory = this._broadcastHistoryCache.get(historyKey);
      if (Array.isArray(existingHistory)) {
        const remaining = existingHistory.filter((r) => r?.channelId !== channelId);
        if (remaining.length > 0) this._broadcastHistoryCache.set(historyKey, remaining);
        else this._broadcastHistoryCache.delete(historyKey);
      }
      try {
        const rawHistory = localStorage.getItem(historyKey);
        if (rawHistory) {
          const parsed = JSON.parse(rawHistory);
          if (Array.isArray(parsed)) {
            const remaining = parsed.filter((r: any) => r?.channelId !== channelId);
            if (remaining.length > 0 && this.useBrowserLocalStorageFallback()) {
              localStorage.setItem(historyKey, JSON.stringify(remaining));
            } else {
              localStorage.removeItem(historyKey);
            }
          }
        }
      } catch {}

      // Clear portal YouTube summary if it pointed to this channel
      try {
        const rawPortalYt = localStorage.getItem(portalYouTubeKey);
        if (rawPortalYt) {
          const parsedYt = JSON.parse(rawPortalYt);
          if (!parsedYt?.channelId || parsedYt.channelId === channelId) {
            localStorage.removeItem(portalYouTubeKey);
          }
        }
      } catch {}

      if (list.length > 0) {
        this.saveConnectedAccount(list[0]);
      } else {
        this._activeAccountCache.delete(accountKey);
        this.purgeLegacyLocalStorageKeys([accountKey, ACCOUNT_STORAGE_KEY]);
        this.notifyAccountUpdated({ isConnected: false });
      }
    }

    // Best-effort immediate server-side purge of stored YouTube API tokens, channel metadata, and broadcast logs
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      void (async () => {
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          const idToken = await auth?.currentUser?.getIdToken?.();
          if (idToken) {
            headers.Authorization = `Bearer ${idToken}`;
          }
          if (!idToken && channelIdsToPurge.length === 0 && tokensToRevoke.length === 0) {
            return;
          }
          await fetch(`${getComposeVideoBaseUrl()}?action=disconnect_youtube`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              channelIds: channelIdsToPurge,
              disconnectAll: !channelId,
              tokens: tokensToRevoke,
            }),
          });
        } catch {
          // Local purge is already complete; server purge retries on next sign-in/deletion if offline
        }
      })();
    }
  }

  /**
   * Direct video and thumbnail upload to YouTube Data API v3 using chunked resumable upload (8 MB chunks).
   * Supports optional language metadata, scheduled publishAt, auto captions (SRT), playlist assignment, and first comment.
   * Uses automatic background token renewal for permanent 24/7 autonomous uptime.
   */
  static async uploadVideoAndThumbnail(params: {
    videoBlob: Blob;
    thumbnailBlob?: Blob;
    title: string;
    description: string;
    tags: string[];
    categoryId?: string;
    privacyStatus?: 'public' | 'unlisted' | 'private';
    language?: string;
    publishAt?: string;
    playlistId?: string;
    firstCommentText?: string;
    captionsSrt?: string;
    onProgress?: (percent: number, message: string) => void;
  }): Promise<YouTubePublishResult> {
    const {
      videoBlob,
      thumbnailBlob,
      title,
      description,
      tags,
      categoryId = '25',
      privacyStatus = 'public',
      language,
      publishAt,
      playlistId,
      firstCommentText,
      captionsSrt,
      onProgress,
    } = params;
    
    // Automatically retrieve or silently refresh active OAuth credentials
    let accessToken = await this.getValidAccessToken();

    onProgress?.(10, 'Initializing YouTube Data API v3 resumable upload session...');

    try {
      const sanitizedMeta = this.sanitizeYouTubeMetadata({ title, description, tags });

      const validLang = language && /^[a-z]{2}(-[A-Z]{2})?$/i.test(language.trim())
        ? language.trim().toLowerCase()
        : '';
      let scheduledPublishAt = '';
      if (publishAt) {
        const parsed = new Date(publishAt);
        if (!isNaN(parsed.getTime()) && parsed.getTime() > Date.now() + 60 * 1000) {
          scheduledPublishAt = parsed.toISOString();
        }
      }

      const snippet: Record<string, any> = {
        title: sanitizedMeta.title,
        description: sanitizedMeta.description,
        tags: sanitizedMeta.tags,
        categoryId,
      };
      if (validLang) {
        snippet.defaultLanguage = validLang;
        snippet.defaultAudioLanguage = validLang;
      }

      const status: Record<string, any> = {
        // YouTube API requires privacyStatus='private' when publishAt is specified
        privacyStatus: scheduledPublishAt ? 'private' : privacyStatus,
        selfDeclaredMadeForKids: false,
      };
      if (scheduledPublishAt) {
        status.publishAt = scheduledPublishAt;
      }

      // Resumable YouTube Video Upload
      const metadata = {
        snippet,
        status,
      };

      const startUploadInit = (tok: string) =>
        fetch(
          'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${tok}`,
              'Content-Type': 'application/json; charset=UTF-8',
              'X-Upload-Content-Length': videoBlob.size.toString(),
              'X-Upload-Content-Type': videoBlob.type || 'video/mp4',
            },
            body: JSON.stringify(metadata),
          }
        );

      let initResponse = await startUploadInit(accessToken);

      // If Google returned 401 on an active token, force-refresh once and retry
      if (initResponse.status === 401) {
        const currentAcc = this.getConnectedAccount();
        if (currentAcc.refreshToken || currentAcc.hasRefreshToken) {
          accessToken = await this.getValidAccessToken(true);
          initResponse = await startUploadInit(accessToken);
        }
      }

        if (!initResponse.ok) {
          const errBody = await initResponse.json().catch(() => ({}));
          const errMsg = errBody?.error?.message || `YouTube returned HTTP ${initResponse.status}`;
          const reasons: string[] = Array.isArray(errBody?.error?.errors)
            ? errBody.error.errors.map((e: any) => String(e?.reason || ''))
            : [];
          const isQuotaLimit =
            initResponse.status === 403 &&
            (reasons.some((r) => /quotaExceeded|uploadLimitExceeded|dailyLimitExceeded/i.test(r)) ||
              /quotaExceeded|quota|uploadLimitExceeded/i.test(errMsg));

          if (isQuotaLimit) {
            const currentAcc = this.getConnectedAccount();
            this.reportQuotaExhausted(currentAcc.clientId, currentAcc.poolNodeId, errMsg).catch(() => {});
            const quotaErr: any = new Error(
              'Broadcast capacity is temporarily busy. Your video will automatically publish in the next available broadcast slot.'
            );
            quotaErr.code = 'YOUTUBE_QUOTA_EXCEEDED';
            quotaErr.resetAt = computeNextYouTubeQuotaResetIso();
            throw quotaErr;
          }

          if (initResponse.status === 401 || errMsg.includes('invalid authentication credentials') || errMsg.includes('Expected OAuth 2')) {
            throw new Error(
              'Your YouTube channel connection expired. Please click Reconnect to continue publishing.'
            );
          }
          throw new Error(`YouTube upload could not start: ${errMsg}`);
        }

        const uploadUrl = initResponse.headers.get('Location');
        if (!uploadUrl) {
          throw new Error('YouTube did not return a valid upload link. Please try again.');
        }

        onProgress?.(25, 'Transmitting 1080p broadcast video in resumable chunks...');
        const contentType = videoBlob.type || 'video/mp4';
        const totalSize = videoBlob.size;
        const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB chunks (multiple of 256 KB)
        const MAX_RETRIES = 3;
        let offset = 0;
        let uploadResp: Response | null = null;

        while (offset < totalSize) {
          const end = Math.min(offset + CHUNK_SIZE, totalSize);
          const chunk = videoBlob.slice(offset, end);
          let attempt = 0;
          let chunkDone = false;

          while (attempt < MAX_RETRIES && !chunkDone) {
            attempt += 1;
            try {
              const resp = await fetch(uploadUrl, {
                method: 'PUT',
                headers: {
                  'Content-Type': contentType,
                  'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`,
                },
                body: chunk,
              });

              if (resp.status === 308) {
                const rangeHeader = resp.headers?.get?.('Range') || '';
                const match = rangeHeader.match(/bytes=\d+-(\d+)/i);
                offset = match ? parseInt(match[1], 10) + 1 : end;
                const pct = 25 + Math.round((offset / Math.max(1, totalSize)) * 50);
                onProgress?.(Math.min(75, pct), 'Uploading broadcast video to YouTube...');
                chunkDone = true;
                continue;
              }

              if (resp.ok) {
                uploadResp = resp;
                offset = totalSize;
                chunkDone = true;
                continue;
              }

              if (resp.status >= 500 && attempt < MAX_RETRIES) {
                await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
                continue;
              }

              uploadResp = resp;
              offset = totalSize;
              chunkDone = true;
            } catch (netErr) {
              if (attempt >= MAX_RETRIES) throw netErr;
              await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
            }
          }
        }

        if (!uploadResp) {
          throw new Error('YouTube Video Upload Failed: No response received from upload server.');
        }

        if (!uploadResp.ok) {
          const errBody = await uploadResp.json().catch(() => ({}));
          const errMsg = errBody?.error?.message || `Upload failed with HTTP ${uploadResp.status}`;
          if (uploadResp.status === 403 && /quota|uploadLimitExceeded/i.test(errMsg)) {
            const currentAcc = this.getConnectedAccount();
            this.reportQuotaExhausted(currentAcc.clientId, currentAcc.poolNodeId, errMsg).catch(() => {});
            const quotaErr: any = new Error(
              'Broadcast capacity is temporarily busy. Your video will automatically publish in the next available broadcast slot.'
            );
            quotaErr.code = 'YOUTUBE_QUOTA_EXCEEDED';
            quotaErr.resetAt = computeNextYouTubeQuotaResetIso();
            throw quotaErr;
          }
          throw new Error(`YouTube Video Upload Failed: ${errMsg}`);
        }

        const videoData = await uploadResp.json();
        const videoId = videoData.id;

        onProgress?.(80, 'Uploading breaking news thumbnail...');
        let thumbSuccess = false;
        if (thumbnailBlob && videoId) {
          try {
            const thumbResp = await fetch(
              `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': thumbnailBlob.type || 'image/jpeg',
                },
                body: thumbnailBlob,
              }
            );
            thumbSuccess = thumbResp.ok;
          } catch (tErr) {
            console.warn('Thumbnail upload warning:', tErr);
          }
        }

        // Non-blocking optional captions upload (.srt)
        if (captionsSrt && captionsSrt.trim().length > 0 && videoId) {
          try {
            const boundary = `newspress_srt_${Date.now()}`;
            const captionMeta = JSON.stringify({
              snippet: {
                videoId,
                language: validLang || 'en',
                name: 'Broadcast Captions',
                isDraft: false,
              },
            });
            const multipartBody = [
              `--${boundary}`,
              'Content-Type: application/json; charset=UTF-8',
              '',
              captionMeta,
              `--${boundary}`,
              'Content-Type: application/x-subrip; charset=UTF-8',
              '',
              captionsSrt,
              `--${boundary}--`,
            ].join('\r\n');
            await fetch(
              'https://www.googleapis.com/upload/youtube/v3/captions?part=snippet&uploadType=multipart',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  'Content-Type': `multipart/related; boundary=${boundary}`,
                },
                body: multipartBody,
              }
            );
          } catch (capErr) {
            console.warn('Non-critical captions upload warning:', capErr);
          }
        }

        // Non-blocking optional playlist assignment
        if (playlistId && playlistId.trim().length > 0 && videoId) {
          try {
            await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                snippet: {
                  playlistId: playlistId.trim(),
                  resourceId: { kind: 'youtube#video', videoId },
                },
              }),
            });
          } catch (plErr) {
            console.warn('Non-critical playlist insert warning:', plErr);
          }
        }

        // Non-blocking optional first comment (skip if scheduled/private)
        if (firstCommentText && firstCommentText.trim().length > 0 && !scheduledPublishAt && videoId) {
          try {
            await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                snippet: {
                  videoId,
                  topLevelComment: {
                    snippet: { textOriginal: firstCommentText.trim().slice(0, 1000) },
                  },
                },
              }),
            });
          } catch (cErr) {
            console.warn('Non-critical first comment warning:', cErr);
          }
        }

        onProgress?.(100, scheduledPublishAt ? 'Scheduled on YouTube successfully!' : 'Published directly to YouTube as Public!');
        return {
          videoId,
          youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
          embedUrl: `https://www.youtube.com/embed/${videoId}`,
          title,
          publishedAt: new Date().toISOString(),
          privacyStatus: scheduledPublishAt ? 'private' : privacyStatus,
          thumbnailUploaded: thumbSuccess,
        };
      } catch (err: any) {
        console.error('YouTube upload error:', err);
        if (err?.code === 'YOUTUBE_QUOTA_EXCEEDED') {
          throw err;
        }
        throw new Error(err?.message || 'Failed to complete video upload to YouTube.');
      }
  }

  /**
   * Queries YouTube Data API v3 to inspect live video ingestion and transcoding status.
   * Tells users whether YouTube has finished processing SD/HD versions of their broadcast.
   * Once uploadStatus === 'processed', SD resolution is 100% ready to watch and share!
   */
  static async getVideoProcessingStatus(videoId: string, token?: string): Promise<{
    isProcessed: boolean;
    isSdReady: boolean;
    uploadStatus: string;
    processingStatus: string;
    progressPercentage?: number;
    privacyStatus?: string;
  }> {
    try {
      let accessToken = token;
      if (!accessToken) {
        try {
          accessToken = await this.getValidAccessToken();
        } catch (e) {}
      }
      if (!accessToken) {
        return { isProcessed: false, isSdReady: false, uploadStatus: 'unknown', processingStatus: 'unknown' };
      }

      const resp = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
        }
      );
      if (!resp.ok) {
        return { isProcessed: false, isSdReady: false, uploadStatus: 'unknown', processingStatus: 'unknown' };
      }
      const data = await resp.json();
      const item = data.items?.[0];
      if (!item) {
        return { isProcessed: false, isSdReady: false, uploadStatus: 'not_found', processingStatus: 'unknown' };
      }
      const uploadStatus = item.status?.uploadStatus || 'unknown';
      const processingStatus = item.processingDetails?.processingStatus || 'unknown';
      // In YouTube Data API, uploadStatus === 'processed' means SD processing is 100% finished and playable!
      const isSdReady = uploadStatus === 'processed' || processingStatus === 'succeeded';
      const isProcessed = isSdReady;

      let progressPercentage: number | undefined;
      const progress = item.processingDetails?.processingProgress;
      if (progress && progress.partsTotal > 0) {
        progressPercentage = Math.round((progress.partsProcessed / progress.partsTotal) * 100);
      }

      return {
        isProcessed,
        isSdReady,
        uploadStatus,
        processingStatus,
        progressPercentage,
        privacyStatus: item.status?.privacyStatus,
      };
    } catch (e) {
      console.warn('Failed to query YouTube video processing status:', e);
      return { isProcessed: false, isSdReady: false, uploadStatus: 'unknown', processingStatus: 'unknown' };
    }
  }

  /**
   * Saves a published broadcast record to user-scoped local storage and Firestore.
   * Always stamps the verified authenticated UID so users only ever see their own logs.
   */
  static async saveBroadcastRecord(record: YouTubeBroadcastRecord): Promise<void> {
    try {
      const activeUid = getActiveUid(record.createdBy);
      const safeTenantId =
        record.tenantId && record.tenantId !== 'tenant_default'
          ? record.tenantId
          : activeUid
          ? `tenant_${activeUid}`
          : '';
      const enriched: YouTubeBroadcastRecord = {
        ...record,
        privacyStatus: 'public',
        tenantId: safeTenantId,
        createdBy: activeUid || 'studio_user',
      };
      const storageKey = getUserScopedKey(BROADCAST_HISTORY_STORAGE_KEY, activeUid);
      const existing = this.getStoredBroadcastRecords({
        userId: activeUid,
        tenantId: safeTenantId,
        isPlatformAdmin: false,
      });
      const filtered = existing.filter((r) => r.videoId !== enriched.videoId);
      const updated = [enriched, ...filtered].slice(0, 60);
      if (this.useBrowserLocalStorageFallback()) {
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } else {
        this._broadcastHistoryCache.set(storageKey, updated);
        this.purgeLegacyLocalStorageKeys([storageKey]);
      }

      if (isFirebaseConfigured && db && auth?.currentUser) {
        try {
          await setDoc(
            doc(db, 'youtube_broadcasts', enriched.videoId),
            sanitizeFirestore({
              ...enriched,
              savedAt: new Date().toISOString(),
            }),
            { merge: true }
          );
        } catch (fsErr) {
          console.warn('Could not persist broadcast record to Firestore:', fsErr);
        }
      }
    } catch (e) {
      console.warn('Failed to save broadcast record locally:', e);
    }
  }

  /**
   * Returns locally cached broadcast records strictly isolated by signed-in UID.
   */
  static getStoredBroadcastRecords(
    scope?: string | { tenantId?: string; userId?: string; isPlatformAdmin?: boolean }
  ): YouTubeBroadcastRecord[] {
    try {
      const normalized =
        typeof scope === 'string'
          ? { tenantId: scope, userId: getActiveUid(), isPlatformAdmin: false }
          : {
              tenantId: scope?.tenantId,
              userId: getActiveUid(scope?.userId),
              isPlatformAdmin: Boolean(scope?.isPlatformAdmin),
            };

      const uid = normalized.userId;
      if (!uid && !normalized.isPlatformAdmin) return [];

      const storageKey = getUserScopedKey(BROADCAST_HISTORY_STORAGE_KEY, uid);
      let list: YouTubeBroadcastRecord[] | undefined = this._broadcastHistoryCache.get(storageKey);
      if (!list && this.useBrowserLocalStorageFallback()) {
        const data = localStorage.getItem(storageKey);
        list = data ? JSON.parse(data) : [];
      }
      if (!Array.isArray(list)) return [];

      if (normalized.isPlatformAdmin) {
        return list;
      }

      return list.filter((r) => {
        if (!r || !r.videoId) return false;
        if (r.createdBy && r.createdBy === uid) return true;
        if (!r.createdBy && normalized.tenantId && normalized.tenantId !== 'tenant_default' && r.tenantId === normalized.tenantId) {
          return true;
        }
        return false;
      });
    } catch {
      return [];
    }
  }

  /**
   * Retrieves broadcast records with strict multi-tenant & per-user isolation:
   * - Regular users ONLY receive broadcasts created by their own UID (never Admin or other users' logs).
   * - Platform Administrators receive ALL published broadcasts across every user.
   */
  static async getAllBroadcastRecords(
    scope?: string | { tenantId?: string; userId?: string; isPlatformAdmin?: boolean }
  ): Promise<YouTubeBroadcastRecord[]> {
    const normalized =
      typeof scope === 'string'
        ? { tenantId: scope, userId: getActiveUid(), isPlatformAdmin: false }
        : {
            tenantId: scope?.tenantId,
            userId: getActiveUid(scope?.userId),
            isPlatformAdmin: Boolean(scope?.isPlatformAdmin),
          };

    const effectiveUid = normalized.userId;
    const isAdmin = normalized.isPlatformAdmin;
    const local = this.getStoredBroadcastRecords(normalized);

    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return local;
    }
    if (!isAdmin && !effectiveUid) {
      return [];
    }

    const historyCacheKey = `${effectiveUid || 'anon'}:${isAdmin ? '1' : '0'}`;
    const lastHistLoad = this._lastHistoryLoadAt.get(historyCacheKey) || 0;
    if (local.length > 0 && Date.now() - lastHistLoad < this.HISTORY_LOAD_COOLDOWN_MS) {
      return local;
    }

    try {
      const remoteRecords: YouTubeBroadcastRecord[] = [];
      if (isAdmin) {
        const q = query(collection(db, 'youtube_broadcasts'), orderBy('publishedAt', 'desc'), limit(100));
        const snap = await getDocs(q);
        snap.forEach((d) => {
          const item = d.data() as YouTubeBroadcastRecord;
          if (item?.videoId) {
            remoteRecords.push(item);
          }
        });
      } else {
        // Strict per-user Firestore query matching firestore.rules (resource.data.createdBy == request.auth.uid)
        const userQuery = query(
          collection(db, 'youtube_broadcasts'),
          where('createdBy', '==', effectiveUid),
          limit(60)
        );
        const snap = await getDocs(userQuery);
        snap.forEach((d) => {
          const item = d.data() as YouTubeBroadcastRecord;
          if (item?.videoId && item.createdBy === effectiveUid) {
            remoteRecords.push(item);
          }
        });
      }

      const idMap = new Map<string, YouTubeBroadcastRecord>();
      for (const r of local) idMap.set(r.videoId, r);
      for (const r of remoteRecords) idMap.set(r.videoId, r);
      const merged = Array.from(idMap.values()).sort(
        (a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime()
      );
      if (effectiveUid) {
        const hKey = getUserScopedKey(BROADCAST_HISTORY_STORAGE_KEY, effectiveUid);
        if (this.useBrowserLocalStorageFallback()) {
          localStorage.setItem(hKey, JSON.stringify(merged));
        } else {
          this._broadcastHistoryCache.set(hKey, merged);
          this.purgeLegacyLocalStorageKeys([hKey]);
        }
      }
      this._lastHistoryLoadAt.set(historyCacheKey, Date.now());
      return merged;
    } catch (err) {
      console.warn('Failed to fetch broadcast records from Firestore, using user-scoped cache:', err);
    }
    return local;
  }

  /**
   * Rehydrates persisted intro, outro, logo, and lower-third banner blobs from IndexedDB
   * so user branding bumpers, logos, and banners work seamlessly after browser reloads.
   */
  static async getHydratedIntroOutroBlobs(): Promise<{
    introVideoBlob?: Blob;
    outroVideoBlob?: Blob;
    animatedLogoBlob?: Blob;
    logoImageBlob?: Blob;
    lowerThirdBannerBlob?: Blob;
  }> {
    const [introBlob, outroBlob, logoBlob, logoImageBlob, lowerThirdBannerBlob] = await Promise.all([
      loadMediaBlob('youtube_intro_video_blob'),
      loadMediaBlob('youtube_outro_video_blob'),
      loadMediaBlob('youtube_animated_logo_blob'),
      loadMediaBlob('youtube_logo_image_blob'),
      loadMediaBlob('youtube_lower_third_banner_blob'),
    ]);
    return {
      introVideoBlob: introBlob || undefined,
      outroVideoBlob: outroBlob || undefined,
      animatedLogoBlob: logoBlob || undefined,
      logoImageBlob: logoImageBlob || undefined,
      lowerThirdBannerBlob: lowerThirdBannerBlob || undefined,
    };
  }
}
