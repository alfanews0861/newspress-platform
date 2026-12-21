/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Wire Feed Sources & Live Marketplace Sync Service
 * Manages admin-configured RSS/Atom feeds and news website URLs in Firestore
 * (with local fallback when offline) and streams worker-published wire stories
 * into the Marketplace in real time.
 */

import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { hasLocalStorage, readLocalJson, writeLocalJson } from '../utils/localStore';
import { validateExternalFeedUrl, sanitizeImageUrl } from '../utils/urlSafety';
import {
  WireFeedSource,
  WireScraperRun,
  WireWorkerStatus,
  CreateWireFeedSourceInput,
  WireLanguageCode,
} from '../types/wireFeed';
import { MarketplaceListing } from '../types/marketplace';
import { NewsArticle } from '../types/news';

const SOURCES_STORAGE_KEY = 'newspress_wire_feed_sources_v1';
const RUNS_STORAGE_KEY = 'newspress_wire_scraper_runs_v1';

const COLLECTIONS = {
  sources: 'wireFeedSources',
  runs: 'wireScraperRuns',
  workerStatus: 'wireWorkerStatus',
  listings: 'marketplaceListings',
  news: 'news',
} as const;

function canUseLiveFirestore(): boolean {
  return Boolean(isFirebaseConfigured && db && auth?.currentUser);
}

export const DEFAULT_WIRE_BYLINE = 'Alfa News Service';

export function normalizeWireByline(raw?: string | null, isWireStory = false): string {
  const cleaned = (raw || '').replace(/\s*\([^)]*wire[^)]*\)/gi, '').trim();
  if (
    isWireStory ||
    !cleaned ||
    /ap7am|wire\s*desk|syndicat|newspress_syndication_wire|news bureau|rss|feed/i.test(cleaned)
  ) {
    return DEFAULT_WIRE_BYLINE;
  }
  return cleaned;
}

function makeSafeSourceId(name: string, language: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const rand = Math.random().toString(36).substring(2, 7);
  return `wire_${language}_${slug || 'feed'}_${rand}`;
}

const LIVE_LISTINGS_CACHE_KEY = 'newspress_live_wire_listings_cache_v2';
const LIVE_LISTINGS_TTL_MS = 15 * 60 * 1000;
const LIVE_LISTINGS_FULL_REFRESH_MS = 6 * 60 * 60 * 1000;
const LIVE_LISTINGS_POLL_INTERVAL_MS = 10 * 60 * 1000;
const LIVE_LISTINGS_DELTA_LIMIT = 60;
const LIVE_LISTINGS_QUOTA_BACKOFF_MS = 15 * 60 * 1000;
const ARTICLE_CACHE_TTL_MS = 15 * 60 * 1000;
const DEFAULT_WIRE_LISTINGS_LIMIT = 250;

interface CachedLiveListingsPayload {
  at: number;
  fullAt?: number;
  newestPublishedAt?: string;
  items: MarketplaceListing[];
}

class WireFeedService {
  private localSources: WireFeedSource[] = [];
  private localRuns: WireScraperRun[] = [];
  private sourceListeners: Set<(sources: WireFeedSource[]) => void> = new Set();
  private cachedLiveListings: MarketplaceListing[] | null = null;
  private cachedLiveListingsAt = 0;
  private cachedLiveFullAt = 0;
  private cachedNewestPublishedAt = '';
  private liveListingsBackoffUntil = 0;
  private liveListingsInFlight: Promise<MarketplaceListing[]> | null = null;
  private sharedListingListeners: Set<(listings: MarketplaceListing[]) => void> = new Set();
  private sharedListingPollTimer: number | null = null;
  private articleCache: Map<string, { at: number; data: NewsArticle | null }> = new Map();
  private articleInFlight: Map<string, Promise<NewsArticle | null>> = new Map();
  private listingCache: Map<string, { at: number; data: MarketplaceListing | null }> = new Map();
  private listingInFlight: Map<string, Promise<MarketplaceListing | null>> = new Map();

  constructor() {
    this.hydrateLocal();
  }

  private computeNewestPublishedAt(items: MarketplaceListing[]): string {
    let newest = '';
    for (const item of items) {
      const stamp = typeof item.publishedAt === 'string' ? item.publishedAt : '';
      if (stamp && stamp > newest) newest = stamp;
    }
    return newest;
  }

  private hydrateLocal() {
    if (!hasLocalStorage()) return;
    const savedSources = readLocalJson<WireFeedSource[] | null>(SOURCES_STORAGE_KEY, null);
    if (Array.isArray(savedSources)) {
      this.localSources = savedSources;
    }
    const savedRuns = readLocalJson<WireScraperRun[] | null>(RUNS_STORAGE_KEY, null);
    if (Array.isArray(savedRuns)) {
      this.localRuns = savedRuns;
    }
    const cachedListings = readLocalJson<CachedLiveListingsPayload | null>(
      LIVE_LISTINGS_CACHE_KEY,
      null
    );
    if (
      cachedListings &&
      typeof cachedListings.at === 'number' &&
      Array.isArray(cachedListings.items) &&
      cachedListings.items.length > 0
    ) {
      this.cachedLiveListings = cachedListings.items;
      this.cachedLiveListingsAt = cachedListings.at;
      this.cachedLiveFullAt =
        typeof cachedListings.fullAt === 'number' ? cachedListings.fullAt : cachedListings.at;
      this.cachedNewestPublishedAt =
        typeof cachedListings.newestPublishedAt === 'string' && cachedListings.newestPublishedAt
          ? cachedListings.newestPublishedAt
          : this.computeNewestPublishedAt(cachedListings.items);
    }
  }

  private cacheLiveListings(items: MarketplaceListing[], isFullRefresh: boolean) {
    const now = Date.now();
    this.cachedLiveListingsAt = now;
    if (isFullRefresh) this.cachedLiveFullAt = now;
    if (items.length === 0) return;

    const sorted = [...items]
      .sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')))
      .slice(0, DEFAULT_WIRE_LISTINGS_LIMIT);
    this.cachedLiveListings = sorted;
    this.cachedNewestPublishedAt = this.computeNewestPublishedAt(sorted);

    if (hasLocalStorage()) {
      // Progressively compact on QuotaExceededError so cache always survives page reloads
      const sizes = [DEFAULT_WIRE_LISTINGS_LIMIT, 150, 100, 60];
      for (const size of sizes) {
        const saved = writeLocalJson<CachedLiveListingsPayload>(LIVE_LISTINGS_CACHE_KEY, {
          at: this.cachedLiveListingsAt,
          fullAt: this.cachedLiveFullAt,
          newestPublishedAt: this.cachedNewestPublishedAt,
          items: sorted.slice(0, size),
        });
        if (saved) break;
      }
    }
  }

  private persistLocal() {
    if (!hasLocalStorage()) return;
    writeLocalJson(SOURCES_STORAGE_KEY, this.localSources);
    writeLocalJson(RUNS_STORAGE_KEY, this.localRuns);
  }

  private notifyLocalSourceListeners() {
    const snapshot = [...this.localSources].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    this.sourceListeners.forEach((cb) => cb(snapshot));
  }

  public getLocalSources(): WireFeedSource[] {
    return [...this.localSources].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  public getLocalRuns(): WireScraperRun[] {
    return [...this.localRuns].sort(
      (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    );
  }

  /**
   * Subscribe to admin-configured wire feed sources.
   * Uses live Firestore onSnapshot when authenticated with Firebase, else local store.
   */
  public subscribeSources(
    onData: (sources: WireFeedSource[]) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!canUseLiveFirestore()) {
      this.sourceListeners.add(onData);
      onData(this.getLocalSources());
      return () => {
        this.sourceListeners.delete(onData);
      };
    }

    const q = query(collection(db, COLLECTIONS.sources), orderBy('updatedAt', 'desc'), limit(100));
    return onSnapshot(
      q,
      (snap) => {
        const items: WireFeedSource[] = snap.docs.map((d) => ({
          ...(d.data() as WireFeedSource),
          sourceId: d.id,
        }));
        this.localSources = items;
        this.persistLocal();
        onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, COLLECTIONS.sources);
        } catch (wrapped) {
          if (onError) onError(wrapped as Error);
        }
      }
    );
  }

  /**
   * Subscribe to recent GCE e2-micro worker ingestion run logs.
   */
  public subscribeRuns(
    onData: (runs: WireScraperRun[]) => void,
    onError?: (err: Error) => void,
    maxCount = 40
  ): Unsubscribe {
    if (!canUseLiveFirestore()) {
      onData(this.getLocalRuns().slice(0, maxCount));
      return () => {};
    }

    const q = query(
      collection(db, COLLECTIONS.runs),
      orderBy('startedAt', 'desc'),
      limit(maxCount)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: WireScraperRun[] = snap.docs.map((d) => ({
          ...(d.data() as WireScraperRun),
          runId: d.id,
        }));
        this.localRuns = items;
        this.persistLocal();
        onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, COLLECTIONS.runs);
        } catch (wrapped) {
          if (onError) onError(wrapped as Error);
        }
      }
    );
  }

  /**
   * Subscribe to the GCE e2-micro primary worker heartbeat document.
   */
  public subscribeWorkerStatus(
    onData: (status: WireWorkerStatus | null) => void,
    onError?: (err: Error) => void
  ): Unsubscribe {
    if (!canUseLiveFirestore()) {
      onData(null);
      return () => {};
    }

    const ref = doc(db, COLLECTIONS.workerStatus, 'primary');
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          onData(null);
          return;
        }
        onData(snap.data() as WireWorkerStatus);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.workerStatus}/primary`);
        } catch (wrapped) {
          if (onError) onError(wrapped as Error);
        }
      }
    );
  }

  /**
   * Create a new wire feed source with strict URL and payload boundary validation.
   */
  public async createSource(input: CreateWireFeedSourceInput): Promise<WireFeedSource> {
    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) {
      throw new Error('Source name is required.');
    }

    const urlCheck = validateExternalFeedUrl(input.url);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.error || 'Invalid source URL.');
    }

    const cleanCategory = input.category.trim().slice(0, 80);
    if (!cleanCategory) {
      throw new Error('Target category is required.');
    }

    const pollIntervalMinutes = Math.max(5, Math.min(1440, Math.round(input.pollIntervalMinutes || 30)));
    const maxItemsPerRun = Math.max(1, Math.min(20, Math.round(input.maxItemsPerRun || 5)));

    const now = new Date().toISOString();
    const sourceId = makeSafeSourceId(cleanName, input.language);

    const record: WireFeedSource = {
      sourceId,
      name: cleanName,
      url: urlCheck.normalizedUrl,
      feedType: input.feedType,
      language: input.language,
      category: cleanCategory,
      pollIntervalMinutes,
      maxItemsPerRun,
      enabled: Boolean(input.enabled),
      regionTag: input.regionTag?.trim().slice(0, 64) || 'Pan-India',
      lastStatus: 'idle',
      totalPublishedCount: 0,
      createdBy: input.createdBy.slice(0, 128),
      createdAt: now,
      updatedAt: now,
    };

    if (canUseLiveFirestore()) {
      const path = `${COLLECTIONS.sources}/${sourceId}`;
      try {
        await setDoc(doc(db, COLLECTIONS.sources, sourceId), record);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    } else {
      this.localSources = [record, ...this.localSources];
      this.persistLocal();
      this.notifyLocalSourceListeners();
    }

    return record;
  }

  /**
   * Update an existing wire feed source configuration.
   */
  public async updateSource(
    sourceId: string,
    updates: Partial<
      Pick<
        WireFeedSource,
        | 'name'
        | 'url'
        | 'feedType'
        | 'language'
        | 'category'
        | 'pollIntervalMinutes'
        | 'maxItemsPerRun'
        | 'enabled'
        | 'regionTag'
      >
    >
  ): Promise<void> {
    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (updates.name !== undefined) {
      const cleanName = updates.name.trim().slice(0, 120);
      if (!cleanName) throw new Error('Source name cannot be empty.');
      patch.name = cleanName;
    }

    if (updates.url !== undefined) {
      const urlCheck = validateExternalFeedUrl(updates.url);
      if (!urlCheck.valid || !urlCheck.normalizedUrl) {
        throw new Error(urlCheck.error || 'Invalid source URL.');
      }
      patch.url = urlCheck.normalizedUrl;
    }

    if (updates.feedType !== undefined) patch.feedType = updates.feedType;
    if (updates.language !== undefined) patch.language = updates.language as WireLanguageCode;
    if (updates.category !== undefined) patch.category = updates.category.trim().slice(0, 80);
    if (updates.pollIntervalMinutes !== undefined) {
      patch.pollIntervalMinutes = Math.max(5, Math.min(1440, Math.round(updates.pollIntervalMinutes)));
    }
    if (updates.maxItemsPerRun !== undefined) {
      patch.maxItemsPerRun = Math.max(1, Math.min(20, Math.round(updates.maxItemsPerRun)));
    }
    if (updates.enabled !== undefined) patch.enabled = Boolean(updates.enabled);
    if (updates.regionTag !== undefined) patch.regionTag = updates.regionTag.trim().slice(0, 64);

    if (canUseLiveFirestore()) {
      const path = `${COLLECTIONS.sources}/${sourceId}`;
      try {
        await updateDoc(doc(db, COLLECTIONS.sources, sourceId), patch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    } else {
      this.localSources = this.localSources.map((src) =>
        src.sourceId === sourceId ? ({ ...src, ...patch } as WireFeedSource) : src
      );
      this.persistLocal();
      this.notifyLocalSourceListeners();
    }
  }

  /**
   * Remove a wire feed source.
   */
  public async deleteSource(sourceId: string): Promise<void> {
    if (canUseLiveFirestore()) {
      const path = `${COLLECTIONS.sources}/${sourceId}`;
      try {
        await deleteDoc(doc(db, COLLECTIONS.sources, sourceId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    } else {
      this.localSources = this.localSources.filter((src) => src.sourceId !== sourceId);
      this.persistLocal();
      this.notifyLocalSourceListeners();
    }
  }

  private normalizeListingDoc(raw: MarketplaceListing, docId: string): MarketplaceListing {
    const safeImg = sanitizeImageUrl(raw.featuredImageUrl);
    const resolvedId = raw.listingId || docId;
    const isWire =
      raw.sourceType === 'WIRE_FEED' ||
      resolvedId.startsWith('lst_wire_') ||
      raw.sourceTenantId === 'newspress_syndication_wire';
    const normalizedByline = normalizeWireByline(
      raw.reporterByline || raw.reporterName,
      isWire
    );
    return {
      ...raw,
      listingId: resolvedId,
      reporterName: isWire ? DEFAULT_WIRE_BYLINE : normalizedByline,
      reporterByline: normalizedByline,
      featuredImageUrl: safeImg,
      hasPhotography: Boolean(safeImg || raw.hasPhotography),
      photoCount: safeImg ? Math.max(1, raw.photoCount || 1) : raw.photoCount || 0,
    };
  }

  /**
   * Fetch active Marketplace / Wire listings from Firestore using persistent localStorage caching
   * plus incremental `publishedAt > cursor` delta sync (avoids ~5,500-read-unit Listen spikes on
   * every page reload / tab switch).
   */
  public async fetchLiveWireListingsOnce(
    maxCount = DEFAULT_WIRE_LISTINGS_LIMIT,
    forceRefresh = false
  ): Promise<MarketplaceListing[]> {
    const safeLimit = Math.min(DEFAULT_WIRE_LISTINGS_LIMIT, Math.max(20, maxCount || DEFAULT_WIRE_LISTINGS_LIMIT));
    const now = Date.now();
    const hasCache = Boolean(this.cachedLiveListings && this.cachedLiveListings.length > 0);
    const cacheFresh = hasCache && now - this.cachedLiveListingsAt < LIVE_LISTINGS_TTL_MS;

    if (!forceRefresh && (cacheFresh || now < this.liveListingsBackoffUntil)) {
      return (this.cachedLiveListings || []).slice(0, safeLimit);
    }

    if (!canUseLiveFirestore()) {
      return hasCache ? this.cachedLiveListings!.slice(0, safeLimit) : [];
    }

    if (this.liveListingsInFlight) {
      const pending = await this.liveListingsInFlight;
      return pending.slice(0, safeLimit);
    }

    const canDeltaSync =
      !forceRefresh &&
      hasCache &&
      Boolean(this.cachedNewestPublishedAt) &&
      now - this.cachedLiveFullAt < LIVE_LISTINGS_FULL_REFRESH_MS;

    const q = canDeltaSync
      ? query(
          collection(db, COLLECTIONS.listings),
          where('publishedAt', '>', this.cachedNewestPublishedAt),
          orderBy('publishedAt', 'desc'),
          limit(LIVE_LISTINGS_DELTA_LIMIT)
        )
      : query(
          collection(db, COLLECTIONS.listings),
          orderBy('publishedAt', 'desc'),
          limit(safeLimit)
        );

    this.liveListingsInFlight = (async () => {
      try {
        const snap = await getDocs(q);
        const fetched = snap.docs
          .map((d) => this.normalizeListingDoc(d.data() as MarketplaceListing, d.id))
          .filter((item) => item.status === 'ACTIVE');

        if (canDeltaSync) {
          const mergedMap = new Map<string, MarketplaceListing>();
          for (const item of fetched) mergedMap.set(item.listingId, item);
          for (const item of this.cachedLiveListings || []) {
            if (!mergedMap.has(item.listingId)) mergedMap.set(item.listingId, item);
          }
          const merged = Array.from(mergedMap.values());
          this.cacheLiveListings(merged, false);
          return this.cachedLiveListings || merged;
        }

        if (fetched.length > 0) {
          this.cacheLiveListings(fetched, true);
        } else {
          // Stamp attempt time so empty results don't trigger repeated full scans
          this.cachedLiveListingsAt = Date.now();
          this.cachedLiveFullAt = this.cachedLiveListingsAt;
        }
        return fetched.length > 0 ? this.cachedLiveListings || fetched : this.cachedLiveListings || [];
      } catch (error) {
        const msg = String((error as any)?.message || error || '');
        if (/quota|resource_exhausted|429/i.test(msg)) {
          this.liveListingsBackoffUntil = Date.now() + LIVE_LISTINGS_QUOTA_BACKOFF_MS;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, COLLECTIONS.listings);
        } catch {
          return this.cachedLiveListings || [];
        }
        return this.cachedLiveListings || [];
      } finally {
        this.liveListingsInFlight = null;
      }
    })();

    const result = await this.liveListingsInFlight;
    this.sharedListingListeners.forEach((cb) => cb(result));
    return result.slice(0, safeLimit);
  }

  /**
   * Shared cached subscription to active Marketplace listings without keeping an expensive
   * persistent `Listen` streaming socket open on 250+ full-body documents.
   * Immediately hydrates from cache, runs one incremental delta sync if TTL elapsed, and
   * polls lightly every 10 minutes only while the browser tab is visible.
   */
  public subscribeLiveWireListings(
    onListings: (listings: MarketplaceListing[]) => void
  ): Unsubscribe {
    if (this.cachedLiveListings && this.cachedLiveListings.length > 0) {
      onListings(this.cachedLiveListings);
    }

    if (!canUseLiveFirestore()) {
      return () => {};
    }

    this.sharedListingListeners.add(onListings);

    const cacheFresh =
      this.cachedLiveListings &&
      this.cachedLiveListings.length > 0 &&
      Date.now() - this.cachedLiveListingsAt < LIVE_LISTINGS_TTL_MS;

    if (!cacheFresh && Date.now() >= this.liveListingsBackoffUntil) {
      void this.fetchLiveWireListingsOnce(DEFAULT_WIRE_LISTINGS_LIMIT, false);
    }

    if (!this.sharedListingPollTimer && typeof window !== 'undefined') {
      this.sharedListingPollTimer = window.setInterval(() => {
        if (this.sharedListingListeners.size === 0) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void this.fetchLiveWireListingsOnce(DEFAULT_WIRE_LISTINGS_LIMIT, false);
      }, LIVE_LISTINGS_POLL_INTERVAL_MS);
    }

    return () => {
      this.sharedListingListeners.delete(onListings);
      if (this.sharedListingListeners.size === 0 && this.sharedListingPollTimer) {
        clearInterval(this.sharedListingPollTimer);
        this.sharedListingPollTimer = null;
      }
    };
  }

  /**
   * Fetch a single marketplace listing document directly from Firestore (with TTL cache).
   */
  public async fetchListingFromFirestore(listingId: string): Promise<MarketplaceListing | null> {
    if (!canUseLiveFirestore() || !listingId) return null;
    const hit = this.listingCache.get(listingId);
    if (hit && Date.now() - hit.at < ARTICLE_CACHE_TTL_MS) return hit.data;
    const inflight = this.listingInFlight.get(listingId);
    if (inflight) return inflight;

    const path = `${COLLECTIONS.listings}/${listingId}`;
    const task = (async () => {
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.listings, listingId));
        const val = snap.exists()
          ? this.normalizeListingDoc(snap.data() as MarketplaceListing, snap.id)
          : null;
        this.listingCache.set(listingId, { at: Date.now(), data: val });
        return val;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch {
          return null;
        }
        return null;
      } finally {
        this.listingInFlight.delete(listingId);
      }
    })();
    this.listingInFlight.set(listingId, task);
    return task;
  }

  /**
   * Fetch full rewritten article body from Firestore /news/{newsId} (with TTL cache & dedup).
   */
  public async fetchArticleFromFirestore(newsId: string): Promise<NewsArticle | null> {
    if (!canUseLiveFirestore() || !newsId) return null;
    const hit = this.articleCache.get(newsId);
    if (hit && Date.now() - hit.at < ARTICLE_CACHE_TTL_MS) return hit.data;
    const inflight = this.articleInFlight.get(newsId);
    if (inflight) return inflight;

    const path = `${COLLECTIONS.news}/${newsId}`;
    const task = (async () => {
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.news, newsId));
        if (!snap.exists()) {
          this.articleCache.set(newsId, { at: Date.now(), data: null });
          return null;
        }
        const data = snap.data() as NewsArticle;
        const safeCover = sanitizeImageUrl(data.coverImageUrl || data.heroImageUrl || data.imageUrl);
        const resolvedId = data.articleId || snap.id;
        const isWire =
          (data as any).sourceType === 'WIRE_FEED' ||
          resolvedId.startsWith('news_wire_') ||
          data.tenantId === 'newspress_syndication_wire';
        const normalizedByline = normalizeWireByline(data.byline, isWire);
        const val: NewsArticle = {
          ...data,
          articleId: resolvedId,
          byline: normalizedByline,
          coverImageUrl: safeCover,
          heroImageUrl: safeCover,
          imageUrl: safeCover,
        };
        this.articleCache.set(newsId, { at: Date.now(), data: val });
        return val;
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch {
          return null;
        }
        return null;
      } finally {
        this.articleInFlight.delete(newsId);
      }
    })();
    this.articleInFlight.set(newsId, task);
    return task;
  }
}

export const wireFeedService = new WireFeedService();
