/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress YouTube Service
 * Handles Google OAuth YouTube Channel connection, Channel Branding Settings,
 * and YouTube Data API v3 direct video & thumbnail publishing.
 */

import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { doc, setDoc, getDocs, collection, query, orderBy, limit } from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { sanitizeFirestore } from '../utils/sanitizeFirestore';
import {
  YouTubeConnectedAccount,
  YouTubeChannelBrandingSettings,
  YouTubePublishResult,
  YouTubeBroadcastRecord,
  SupportedIndianLanguage,
} from '../types/youtube';
import { loadMediaBlob } from '../utils/mediaBlobStore';

const SETTINGS_STORAGE_KEY = 'newspress_youtube_branding_settings_v1';
const ACCOUNT_STORAGE_KEY = 'newspress_youtube_connected_account_v1';
const ACCOUNTS_LIST_STORAGE_KEY = 'newspress_youtube_connected_accounts_list_v1';
const BROADCAST_HISTORY_STORAGE_KEY = 'newspress_youtube_broadcast_history_v1';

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

export class YouTubeService {
  private static _inFlightTokenRefresh = new Map<string, Promise<string>>();

  private static notifyAccountUpdated(account: YouTubeConnectedAccount): void {
    try {
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent(YOUTUBE_ACCOUNT_UPDATED_EVENT, { detail: account }));
      }
    } catch {
      // Non-browser test environments
    }
  }

  private static async waitForGisOAuth2(timeoutMs = 3500): Promise<any | null> {
    if (typeof window === 'undefined') return null;
    const existing = (window as any).google?.accounts?.oauth2;
    if (existing && typeof existing.initCodeClient === 'function') {
      return existing;
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      const loaded = (window as any).google?.accounts?.oauth2;
      if (loaded && typeof loaded.initCodeClient === 'function') {
        return loaded;
      }
    }
    return null;
  }
  /**
   * Retrieves stored branding and production settings.
   */
  static getSettings(): YouTubeChannelBrandingSettings {
    try {
      const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          ...DEFAULT_BRANDING_SETTINGS,
          ...parsed,
          voiceActorId: parsed.voiceActorId || 'ravi_shankar',
          emotionalStyle: parsed.emotionalStyle || 'emotional_breaking',
          speechRate: (parsed.speechRate && parsed.speechRate !== 1.0) ? parsed.speechRate : 1.3,
        };
      }
    } catch (e) {
      console.warn('Failed to parse YouTube settings from localStorage:', e);
    }
    return DEFAULT_BRANDING_SETTINGS;
  }

  /**
   * Saves branding and production settings.
   */
  static saveSettings(settings: Partial<YouTubeChannelBrandingSettings>): YouTubeChannelBrandingSettings {
    const merged = { ...this.getSettings(), ...settings };
    // Never serialize raw Blob objects into localStorage (animated logo blob is persisted in IndexedDB)
    const storable: YouTubeChannelBrandingSettings = {
      ...merged,
      privacyStatus: 'public',
      watermark: {
        ...merged.watermark,
        logoVideoBlob: undefined,
      },
    };
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(storable));
    } catch (e) {
      console.error('Failed to save YouTube settings:', e);
    }
    return merged;
  }

  /**
   * Retrieves currently connected YouTube account.
   */
  static getConnectedAccount(): YouTubeConnectedAccount {
    try {
      const stored = localStorage.getItem(ACCOUNT_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Failed to parse YouTube account from storage:', e);
    }

    // If no stored account, return disconnected state
    return {
      isConnected: false,
    };
  }

  /**
   * Retrieves all connected YouTube channels (multi-channel support for users managing multiple channels).
   */
  static getConnectedAccountsList(): YouTubeConnectedAccount[] {
    try {
      const stored = localStorage.getItem(ACCOUNTS_LIST_STORAGE_KEY);
      if (stored) {
        const list = JSON.parse(stored);
        if (Array.isArray(list) && list.length > 0) return list;
      }
    } catch (e) {}
    const current = this.getConnectedAccount();
    return current.isConnected ? [current] : [];
  }

  /**
   * Saves or disconnects YouTube account and keeps the multi-channel registry synchronized.
   */
  static saveConnectedAccount(account: YouTubeConnectedAccount): void {
    try {
      // Strip any accidental clientSecret before browser persistence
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

      localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(sanitized));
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
        localStorage.setItem(ACCOUNTS_LIST_STORAGE_KEY, JSON.stringify(list));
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
   * Connect YouTube channel via Google OAuth with YouTube scopes.
   * Commercial 1-Click Connection:
   * 1. Attempts Google Identity Services (GIS) initCodeClient to obtain permanent Refresh Token.
   * 2. Falls back to Firebase signInWithPopup if GIS is unavailable.
   * Never requires manual technical token configuration from end users!
   */
  static async connectGoogleYouTubeChannel(): Promise<YouTubeConnectedAccount> {
    const clientId = (import.meta as any).env?.VITE_YOUTUBE_CLIENT_ID || '';
    const cloudRunExchangeUrl = 'https://composevideo-vz346mffwa-uc.a.run.app?action=exchange_code';

    // 1. Try Google Identity Services (GIS) Code Flow to obtain a Refresh Token
    const gis = clientId ? await this.waitForGisOAuth2(3500) : null;

    if (clientId && gis) {
      const gisOutcome = await new Promise<{
        account?: YouTubeConnectedAccount;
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
                      'Google OAuth access was denied. Please grant YouTube upload permission or verify your account is authorized under Test Users in Google Cloud Console.',
                  });
                }
                return resolve({ userCancelled: true });
              }

              if (!response.code) {
                return resolve({ userCancelled: true });
              }

              try {
                console.log('[YouTube Auth] Exchanging authorization code via backend...');
                const exResp = await fetch(cloudRunExchangeUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    code: response.code,
                    clientId,
                    redirectUri: 'postmessage',
                  }),
                });

                if (exResp.ok) {
                  const accountData: YouTubeConnectedAccount = await exResp.json();
                  if (accountData.isConnected) {
                    accountData.clientId = clientId;
                    accountData.needsReconnect = false;
                    accountData.reconnectReason = undefined;
                    accountData.lastRefreshedAt = new Date().toISOString();
                    accountData.hasRefreshToken = Boolean(
                      accountData.refreshToken || accountData.hasRefreshToken
                    );
                    this.saveConnectedAccount(accountData);
                    return resolve({ account: this.getConnectedAccount() });
                  }
                }
                const errData = await exResp.json().catch(() => ({}));
                console.warn('[YouTube Auth] Server code exchange failed:', errData);
                resolve({
                  fatalError:
                    errData?.error_description ||
                    errData?.error ||
                    'Could not complete Google YouTube authorization exchange.',
                });
              } catch (exErr: any) {
                console.warn('[YouTube Auth] Server exchange exception:', exErr);
                resolve({
                  fatalError: exErr?.message || 'Network error during Google authorization exchange.',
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
                      'Google Sign-In popup was blocked or closed. Please allow popups for this site and try again.',
                  });
                }
              }
            },
          });

          client.requestCode();
        } catch (gisInitErr: any) {
          console.warn('[YouTube Auth] GIS init exception:', gisInitErr);
          resolve({ fatalError: gisInitErr?.message || 'Failed to launch Google Sign-In.' });
        }
      });

      if (gisOutcome.account && gisOutcome.account.isConnected) {
        return gisOutcome.account;
      }
      if (gisOutcome.userCancelled) {
        throw new Error('Google Sign-In popup was closed before completing authorization.');
      }
      if (gisOutcome.fatalError) {
        throw new Error(gisOutcome.fatalError);
      }
    }

    // 2. Fallback: Firebase signInWithPopup (only when GIS is unavailable or clientId is unset)
    if (!auth || !isFirebaseConfigured) {
      throw new Error(
        'Firebase Authentication is not configured. Please verify your environment configuration.'
      );
    }

    try {
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/youtube.upload');
      provider.addScope('https://www.googleapis.com/auth/youtube.readonly');
      provider.setCustomParameters({
        prompt: 'consent select_account',
        access_type: 'offline',
      });

      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken;

      let channelTitle = result.user.displayName || 'News Channel';
      let channelAvatar = result.user.photoURL || '';
      let channelId = `UC_${result.user.uid}`;
      let subscribers = 0;

      // Fetch authentic YouTube channel details from YouTube Data API v3
      if (accessToken) {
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
              channelAvatar = item.snippet?.thumbnails?.default?.url || channelAvatar;
              subscribers = parseInt(item.statistics?.subscriberCount || '0', 10);
            }
          } else {
            const errData = await resp.json().catch(() => ({}));
            console.warn('YouTube channel fetch returned non-200:', errData);
          }
        } catch (apiErr) {
          console.warn('Direct YouTube channel info fetch failed, using Google account details:', apiErr);
        }
      }

      // Only preserve an existing refreshToken if it belongs to the exact same channelId
      const existingForChannel = this.getConnectedAccountsList().find(
        (c) => c.channelId === channelId
      );

      const connected: YouTubeConnectedAccount = {
        isConnected: true,
        channelId,
        channelTitle,
        channelAvatar,
        subscriberCount: subscribers,
        accessToken,
        refreshToken: existingForChannel?.refreshToken,
        hasRefreshToken: Boolean(existingForChannel?.refreshToken),
        needsReconnect: false,
        reconnectReason: existingForChannel?.refreshToken
          ? undefined
          : 'Connected via 1-hour session fallback (auto-refresh token unavailable).',
        tokenExpiresAt: Date.now() + 3500 * 1000,
        googleEmail: result.user.email || undefined,
        clientId,
        connectedAt: new Date().toISOString(),
      };

      this.saveConnectedAccount(connected);
      return connected;
    } catch (err: any) {
      console.error('Google YouTube OAuth connection failed:', err);

      // Handle Google OAuth access_denied / 403 specifically
      if (
        err?.code === 'auth/access-denied' ||
        err?.message?.includes('access_denied') ||
        err?.message?.includes('Error 403')
      ) {
        throw new Error(
          'Google OAuth 403 (Access Denied): Please ensure your Google account is listed under "Test Users" in your OAuth consent screen configuration, or use the Permanent Token option.'
        );
      }

      if (err?.code === 'auth/popup-closed-by-user') {
        throw new Error('Google Sign-In popup was closed before completing authorization.');
      }

      throw new Error(err?.message || 'Failed to authenticate with Google YouTube service.');
    }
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
    channelId?: string
  ): Promise<{ accessToken: string; expiresIn: number; refreshToken?: string }> {
    const effectiveClientId =
      clientId?.trim() ||
      (import.meta as any).env?.VITE_YOUTUBE_CLIENT_ID ||
      '';

    const endpoint = 'https://composevideo-vz346mffwa-uc.a.run.app?action=refresh_token';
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
            account.channelId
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
              'Your Google authorization expired or was revoked. Click "Reconnect YouTube Channel" to re-authorize.';
            if (isHardExpired) {
              target.accessToken = undefined;
            }
            this.saveConnectedAccount(target);
            throw new Error(
              'Your YouTube channel session could not be refreshed automatically. Please click "Reconnect YouTube Channel" in Channel Settings.'
            );
          }

          if (!isHardExpired && account.accessToken && !forceRefresh) {
            return account.accessToken;
          }

          throw new Error(
            'Temporary network or server issue while refreshing your YouTube session. Please try again in a moment.'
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
          'Google OAuth access tokens expire after 1 hour. Reconnect your channel to enable automatic refresh.',
        accessToken: undefined,
      };
      this.saveConnectedAccount(target);
      throw new Error(
        'Your YouTube channel session has expired (Google OAuth tokens expire after 1 hour). Please click "Reconnect YouTube Channel" in Channel Settings to refresh your session.'
      );
    }

    if (account.accessToken) {
      return account.accessToken;
    }

    throw new Error(
      'Your YouTube channel session has expired. Please click "Reconnect YouTube Channel" in Channel Settings.'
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
        reconnectReason: '1-hour authorization session expired. Reconnect your channel to renew.',
      });
    }

    return this.getConnectedAccount();
  }

  /**
   * Disconnects a specific YouTube channel or clears all channels.
   */
  static disconnectYouTubeChannel(channelId?: string): void {
    if (!channelId) {
      localStorage.removeItem(ACCOUNT_STORAGE_KEY);
      localStorage.removeItem(ACCOUNTS_LIST_STORAGE_KEY);
      this.notifyAccountUpdated({ isConnected: false });
      return;
    }
    const list = this.getConnectedAccountsList().filter((c) => c.channelId !== channelId);
    localStorage.setItem(ACCOUNTS_LIST_STORAGE_KEY, JSON.stringify(list));
    if (list.length > 0) {
      this.saveConnectedAccount(list[0]);
    } else {
      localStorage.removeItem(ACCOUNT_STORAGE_KEY);
      this.notifyAccountUpdated({ isConnected: false });
    }
  }

  /**
   * Direct video and thumbnail upload to YouTube Data API v3.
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
    onProgress?: (percent: number, message: string) => void;
  }): Promise<YouTubePublishResult> {
    const { videoBlob, thumbnailBlob, title, description, tags, categoryId = '25', privacyStatus = 'public', onProgress } = params;
    
    // Automatically retrieve or silently refresh active OAuth credentials
    let accessToken = await this.getValidAccessToken();

    onProgress?.(10, 'Initializing YouTube Data API v3 resumable upload session...');

    try {
      const sanitizedMeta = this.sanitizeYouTubeMetadata({ title, description, tags });

      // Resumable YouTube Video Upload
      const metadata = {
        snippet: {
          title: sanitizedMeta.title,
          description: sanitizedMeta.description,
          tags: sanitizedMeta.tags,
          categoryId,
        },
        status: {
          privacyStatus,
          selfDeclaredMadeForKids: false,
        },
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
          const errMsg = errBody?.error?.message || `YouTube API returned HTTP ${initResponse.status}`;
          if (initResponse.status === 401 || errMsg.includes('invalid authentication credentials') || errMsg.includes('Expected OAuth 2')) {
            throw new Error(
              'Your YouTube channel session has expired (Google OAuth tokens expire after 1 hour). Please click "Reconnect YouTube Channel" below to refresh your token and broadcast.'
            );
          }
          throw new Error(`YouTube API Initialization Failed: ${errMsg}`);
        }

        const uploadUrl = initResponse.headers.get('Location');
        if (!uploadUrl) {
          throw new Error('YouTube API did not provide a valid resumable upload location URL.');
        }

        onProgress?.(35, 'Transmitting 1080p broadcast video to YouTube Data API...');
        const uploadResp = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': videoBlob.type || 'video/mp4',
          },
          body: videoBlob,
        });

        if (!uploadResp.ok) {
          const errBody = await uploadResp.json().catch(() => ({}));
          const errMsg = errBody?.error?.message || `Upload failed with HTTP ${uploadResp.status}`;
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

        onProgress?.(100, 'Published directly to YouTube as Public!');
        return {
          videoId,
          youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
          embedUrl: `https://www.youtube.com/embed/${videoId}`,
          title,
          publishedAt: new Date().toISOString(),
          privacyStatus,
          thumbnailUploaded: thumbSuccess,
        };
      } catch (err: any) {
        console.error('YouTube Data API execution error:', err);
        throw new Error(err?.message || 'Failed to complete video upload to YouTube Data API.');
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
   * Saves a published broadcast record to local storage and Firestore.
   * Ensures resilience against browser crash or tab closing.
   */
  static async saveBroadcastRecord(record: YouTubeBroadcastRecord): Promise<void> {
    try {
      const enriched: YouTubeBroadcastRecord = {
        ...record,
        privacyStatus: 'public',
        tenantId: record.tenantId || 'tenant_default',
        createdBy: record.createdBy || auth?.currentUser?.uid || 'studio_user',
      };
      const existing = this.getStoredBroadcastRecords();
      const filtered = existing.filter((r) => r.videoId !== enriched.videoId);
      const updated = [enriched, ...filtered].slice(0, 60);
      localStorage.setItem(BROADCAST_HISTORY_STORAGE_KEY, JSON.stringify(updated));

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
   * Returns locally cached broadcast records instantly.
   */
  static getStoredBroadcastRecords(tenantId?: string): YouTubeBroadcastRecord[] {
    try {
      const data = localStorage.getItem(BROADCAST_HISTORY_STORAGE_KEY);
      const list: YouTubeBroadcastRecord[] = data ? JSON.parse(data) : [];
      if (!tenantId) return list;
      return list.filter((r) => !r.tenantId || r.tenantId === tenantId || r.tenantId === 'tenant_default');
    } catch {
      return [];
    }
  }

  /**
   * Retrieves all processed broadcast records across Firestore and local storage.
   */
  static async getAllBroadcastRecords(tenantId?: string): Promise<YouTubeBroadcastRecord[]> {
    const local = this.getStoredBroadcastRecords(tenantId);
    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return local;
    }
    try {
      const q = query(collection(db, 'youtube_broadcasts'), orderBy('publishedAt', 'desc'), limit(50));
      const snap = await getDocs(q);
      const remoteRecords: YouTubeBroadcastRecord[] = [];
      snap.forEach((d) => {
        const item = d.data() as YouTubeBroadcastRecord;
        if (item.videoId) {
          if (!tenantId || !item.tenantId || item.tenantId === tenantId || item.tenantId === 'tenant_default') {
            remoteRecords.push(item);
          }
        }
      });
      if (remoteRecords.length > 0) {
        const idMap = new Map<string, YouTubeBroadcastRecord>();
        for (const r of local) idMap.set(r.videoId, r);
        for (const r of remoteRecords) idMap.set(r.videoId, r);
        const merged = Array.from(idMap.values()).sort(
          (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
        );
        localStorage.setItem(BROADCAST_HISTORY_STORAGE_KEY, JSON.stringify(merged));
        return merged;
      }
    } catch (err) {
      console.warn('Failed to fetch broadcast records from Firestore, using local cache:', err);
    }
    return local;
  }

  /**
   * Rehydrates persisted intro, outro, and animated logo blobs from IndexedDB
   * so user branding bumpers and animated channel bugs work seamlessly after browser reloads.
   */
  static async getHydratedIntroOutroBlobs(): Promise<{
    introVideoBlob?: Blob;
    outroVideoBlob?: Blob;
    animatedLogoBlob?: Blob;
    lowerThirdBannerBlob?: Blob;
  }> {
    const [introBlob, outroBlob, logoBlob, lowerThirdBannerBlob] = await Promise.all([
      loadMediaBlob('youtube_intro_video_blob'),
      loadMediaBlob('youtube_outro_video_blob'),
      loadMediaBlob('youtube_animated_logo_blob'),
      loadMediaBlob('youtube_lower_third_banner_blob'),
    ]);
    return {
      introVideoBlob: introBlob || undefined,
      outroVideoBlob: outroBlob || undefined,
      animatedLogoBlob: logoBlob || undefined,
      lowerThirdBannerBlob: lowerThirdBannerBlob || undefined,
    };
  }
}
