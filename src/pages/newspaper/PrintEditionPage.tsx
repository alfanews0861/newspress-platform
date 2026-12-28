/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Print Edition Workspace (Server-Rendered PDF Only)
 * Composes and compiles the full multi-page newspaper strictly on the server,
 * provides one-click Download PDF, opens the prepared overnight edition from cloud archive first
 * (for both users and admins), and enforces 3 extra regenerations per calendar month for regular users
 * (daily overnight editions + 3 extra; unlimited regenerations for Platform Admins and Super Admins).
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Calendar,
  Download,
  RefreshCw,
  FileText,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Clock,
  Settings,
  Send,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import {
  NewspaperBrand,
  NewspaperEdition,
  NewspaperTemplate,
  AdvertisementPlacement,
} from '../../types/edition';
import { NewsArticle } from '../../types/news';
import { MarketplaceListing } from '../../types/marketplace';
import { brandManagementService } from '../../services/brandManagementService';
import { navigateTo } from '../../utils/navigation';
import { authFetch } from '../../utils/authFetch';
import { EditionDeliveryService } from '../../services/editionDeliveryService';
import { GridCalculationService } from '../../services/gridCalculationService';
import {
  extractHeadlineTopicTokens,
  areStoriesSameTopicCluster,
} from '../../services/pagePlanningEngine';
import { composeEditionLiveSequentialDtp } from '../../services/liveSequentialDtpEngine';
import { EditionContentEligibilityService } from '../../services/editionContentEligibilityService';
import { EditionAdvertisementService } from '../../services/editionAdvertisementService';
import { AdvertisementLayoutAdapter } from '../../services/advertisementLayoutAdapter';
import { EditorialFillerService } from '../../services/editorialFillerService';
import { enforceEditionBottomFlush } from '../../services/bottomFlushSolver';
import { autoExpandTrailingStoriesViaServer } from '../../services/storyFitClient';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { marketplaceService } from '../../services/marketplaceService';
import { marketplaceContentWorkspaceService } from '../../services/marketplaceContentWorkspaceService';
import { wireFeedService } from '../../services/wireFeedService';
import { UserPortalService } from '../../services/userPortalService';
import {
  MONTHLY_EXTRA_REGENERATION_LIMIT,
  EditionPdfQuotaService,
  EditionPdfQuotaStatus,
  formatNextMonthResetLabel,
  getCurrentMonthKey,
  getDaysInMonth,
  getMonthlyQuotaDateKey,
  getTodayDateKey,
  isUnlimitedPdfAdmin,
} from '../../services/editionPdfQuotaService';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { UsageMeteringService } from '../../services/usageMeteringService';
import { readLocalString, writeLocalString, removeLocalKey } from '../../utils/localStore';
import { loadMediaBlob, saveMediaBlob } from '../../utils/mediaBlobStore';
import { enrichPagePlacementTypography } from '../../utils/newspaperTypographyEngine';
import { formatIndianDate, formatIndianTime } from '../../utils/formatters';

const PENDING_ARCHIVE_HANDOFF_KEY = 'newspress_open_archive_paper_v1';

interface PendingArchivePaper {
  id?: string;
  editionId?: string;
  brandId?: string;
  editionDate?: string;
  editionTitle?: string;
  pdfDownloadUrl?: string;
  pdfBlobKey?: string;
  pageCount?: number;
  storyCount?: number;
  sizeKb?: number;
  generatedAt?: string;
  source?: 'nightly_auto' | 'manual';
  autoDownload?: boolean;
}

function readPendingArchiveHandoff(): PendingArchivePaper | null {
  try {
    const raw = readLocalString(PENDING_ARCHIVE_HANDOFF_KEY, '');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingArchivePaper;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

interface GeneratedPdfDocument {
  cacheKey: string;
  editionId: string;
  brandId: string;
  brandName: string;
  editionDate: string;
  blobUrl: string;
  pdfUrl?: string;
  fileName: string;
  pageCount: number;
  storyCount: number;
  sizeKb: number;
  generatedAt: string;
  source?: 'nightly_auto' | 'manual';
}

interface ProgressState {
  active: boolean;
  percent: number;
  stage: string;
}

// Session-level memory store so revisiting Print Edition displays the latest compiled PDF
// without spending a generation credit, while explicit regeneration always compiles fresh on server.
const SESSION_PDF_STORE = new Map<string, GeneratedPdfDocument>();

function cleanSyndicationBoilerplate(txt?: string): string {
  return (txt || '')
    .replace(/\[Full Syndicated Wire Dispatch:[\s\S]*?\]/gi, '')
    .replace(/Authorized for publication under[\s\S]*?terms\.?/gi, '')
    .trim();
}

function cleanWireByline(raw?: string): string {
  const cleaned = (raw || '').replace(/\s*\([^)]*wire[^)]*\)/gi, '').trim();
  if (!cleaned || /ap7am|wire\s*desk|syndicat|newspress_syndication_wire|rss|feed/i.test(cleaned)) {
    return 'Alfa News Service';
  }
  return cleaned;
}

function buildSafeFileName(brandName: string, editionDate: string): string {
  const base = (brandName || 'print-edition')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .trim();
  return `${base || 'print-edition'}-${editionDate}.pdf`;
}

const PRINT_EDITION_DATE_META_KEY = 'newspress_print_edition_date_meta_v1';

function resolveInitialPrintEditionDate(): string {
  const todayKey = getTodayDateKey();
  try {
    const rawMeta = readLocalString(PRINT_EDITION_DATE_META_KEY, '');
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as { date?: string; savedOn?: string };
      if (
        parsed?.savedOn === todayKey &&
        typeof parsed?.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
      ) {
        return parsed.date;
      }
    }
  } catch {
    // Ignore malformed metadata and fall back to today's date
  }
  return todayKey;
}

function sanitizePdfPayloadImageUrl(rawUrl?: string, maxDataUrlLength = 350000): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:')) {
    return trimmed.length <= maxDataUrlLength ? trimmed : undefined;
  }
  return trimmed;
}

function buildEditionForBrandAndDate(
  brand: NewspaperBrand,
  dateIso: string,
  tenantId: string
): NewspaperEdition {
  const nowIso = new Date().toISOString();
  const pageCount = brand.pageCount || 4;
  return {
    editionId: `ed-${brand.brandId}-${dateIso}`,
    tenantId,
    brandId: brand.brandId,
    brandName: brand.name,
    editionName: brand.editionsList?.[0] || 'Main Edition',
    editionCode: `${(brand.code || brand.name.slice(0, 3) || 'ED').toUpperCase()}-${dateIso}`,
    editionDate: dateIso,
    publicationDate: dateIso,
    editionType: brand.frequency || 'daily',
    issueNumber: Number(brand.issueNumber) || 1,
    volumeNumber: Number(brand.volumeNumber) || 1,
    status: 'DESIGNING',
    pageCount,
    totalPages: pageCount,
    placedArticlesCount: 0,
    printDeadline: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
    pressSpecs: {
      format: (brand.paperSize as any) || 'broadsheet',
      colorMode: 'cmyk',
      bleedMm: 3.5,
      dpi: 72,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function formatFrequencyLabel(freq?: string): string {
  switch ((freq || 'daily').toLowerCase()) {
    case 'weekly':
      return 'Weekly';
    case 'fortnightly':
      return 'Fortnightly';
    case 'monthly':
      return 'Monthly';
    default:
      return 'Daily';
  }
}

function formatTimeShort(iso?: string): string {
  if (!iso) return '';
  return formatIndianTime(iso);
}

export const PrintEditionPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user, refreshEntitlement } = useAuth();

  const pendingArchiveRef = useRef<PendingArchivePaper | null>(readPendingArchiveHandoff());

  const [brandsList, setBrandsList] = useState<NewspaperBrand[]>(() => {
    return brandManagementService.getBrands();
  });

  const [selectedBrand, setSelectedBrand] = useState<NewspaperBrand | null>(() => {
    const list = brandManagementService.getBrands();
    const handoffBrandId = pendingArchiveRef.current?.brandId;
    if (handoffBrandId) {
      const matched = list.find((b) => b.brandId === handoffBrandId);
      if (matched) return matched;
    }
    return brandManagementService.getActiveBrand();
  });

  const [editionDate, setEditionDate] = useState<string>(() => {
    const handoffDate = pendingArchiveRef.current?.editionDate;
    if (handoffDate && /^\d{4}-\d{2}-\d{2}$/.test(handoffDate)) {
      return handoffDate;
    }
    return resolveInitialPrintEditionDate();
  });
  const mountedDayKeyRef = useRef<string>(getTodayDateKey());
  const archiveHandoffKeyRef = useRef<string>(
    pendingArchiveRef.current?.editionDate && /^\d{4}-\d{2}-\d{2}$/.test(pendingArchiveRef.current.editionDate)
      ? `${pendingArchiveRef.current.brandId || selectedBrand?.brandId || ''}__${pendingArchiveRef.current.editionDate}`
      : ''
  );

  // Consume one-shot archive handoff once mounted so later normal sidebar clicks open today's edition
  useEffect(() => {
    if (pendingArchiveRef.current) {
      removeLocalKey(PENDING_ARCHIVE_HANDOFF_KEY);
    }
  }, []);

  // Ensure existing locally configured brands are synced to cloud for midnight auto-generation
  useEffect(() => {
    if (user?.uid) {
      void brandManagementService.syncAllBrandsToCloud(currentTenant?.tenantId);
    }
  }, [user?.uid, currentTenant?.tenantId]);

  const [quota, setQuota] = useState<EditionPdfQuotaStatus>(() => {
    const unlimited = isUnlimitedPdfAdmin(user);
    const monthKey = getCurrentMonthKey();
    const bucketDateKey = getMonthlyQuotaDateKey(monthKey);
    const daysInMonth = getDaysInMonth(monthKey);
    return {
      quotaId: `${user?.uid || 'guest'}_${bucketDateKey}`,
      userId: user?.uid || 'guest',
      monthKey,
      dateKey: bucketDateKey,
      daysInMonth,
      usedThisMonth: 0,
      monthlyExtraLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
      totalMonthlyAllowance: daysInMonth + MONTHLY_EXTRA_REGENERATION_LIMIT,
      usedToday: 0,
      dailyLimit: MONTHLY_EXTRA_REGENERATION_LIMIT,
      remaining: unlimited ? null : MONTHLY_EXTRA_REGENERATION_LIMIT,
      isUnlimitedAdmin: unlimited,
      canGenerate: true,
    };
  });
  const [quotaLoaded, setQuotaLoaded] = useState(false);

  const cacheKey = useMemo(
    () => (selectedBrand ? `${selectedBrand.brandId}__${editionDate}` : ''),
    [selectedBrand?.brandId, editionDate]
  );

  const [pdfDoc, setPdfDoc] = useState<GeneratedPdfDocument | null>(() =>
    selectedBrand ? SESSION_PDF_STORE.get(`${selectedBrand.brandId}__${editionDate}`) || null : null
  );

  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    percent: 0,
    stage: '',
  });
  const [isRegeneratingActive, setIsRegeneratingActive] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSendingDelivery, setIsSendingDelivery] = useState(false);
  const [missingArchiveDate, setMissingArchiveDate] = useState<string | null>(null);

  const activeRunIdRef = useRef<number>(0);
  const autoTriggeredKeyRef = useRef<string>('');
  const restoreRunIdRef = useRef<number>(0);

  // Keep brand list synced with Settings / Brand management
  useEffect(() => {
    const syncBrands = () => {
      const list = brandManagementService.getBrands();
      setBrandsList(list);
      if (list.length === 0) {
        setSelectedBrand(null);
        return;
      }
      const match = selectedBrand ? list.find((b) => b.brandId === selectedBrand.brandId) : null;
      setSelectedBrand(match || brandManagementService.getActiveBrand() || list[0]);
    };
    window.addEventListener('newspress_brands_updated', syncBrands);
    window.addEventListener('newspress:brands-updated', syncBrands);
    return () => {
      window.removeEventListener('newspress_brands_updated', syncBrands);
      window.removeEventListener('newspress:brands-updated', syncBrands);
    };
  }, [selectedBrand?.brandId]);

  // Automatically advance editionDate if the browser stays open across midnight into a new calendar day
  useEffect(() => {
    const checkDayRollover = () => {
      const latestToday = getTodayDateKey();
      if (latestToday !== mountedDayKeyRef.current) {
        const previousToday = mountedDayKeyRef.current;
        mountedDayKeyRef.current = latestToday;
        setEditionDate((prev) => (prev === previousToday ? latestToday : prev));
      }
    };
    window.addEventListener('focus', checkDayRollover);
    document.addEventListener('visibilitychange', checkDayRollover);
    return () => {
      window.removeEventListener('focus', checkDayRollover);
      document.removeEventListener('visibilitychange', checkDayRollover);
    };
  }, []);

  // Load authoritative daily generation quota for the active user
  useEffect(() => {
    let cancelled = false;
    setQuotaLoaded(false);
    EditionPdfQuotaService.getQuotaStatus(user)
      .then((status) => {
        if (!cancelled) {
          setQuota(status);
          setQuotaLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setQuotaLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.platformRole, user?.email]);

  /**
   * Collects the freshest stories across all 3 tiers (Owner -> Purchased -> Wire/Free)
   * right before sending to the server so newly arrived breaking news and typo fixes
   * are always reflected in every fresh generation.
   */
  const collectFreshStoriesForServer = useCallback(
    async (brand: NewspaperBrand, targetEdition: NewspaperEdition): Promise<NewsArticle[]> => {
      const tenantId = currentTenant?.tenantId || targetEdition.tenantId || 'tenant-demo';

      // Best-effort sync of latest newsroom stories, ads, and editorial fillers before composing
      await Promise.allSettled([
        newsSubmissionService.syncTenantArticlesFromFirestore(tenantId),
        EditorialFillerService.syncFromFirestore(),
        EditionAdvertisementService.syncFromFirestore(tenantId),
      ]);

      // Pull live scraped/wire listings using shared TTL cache (cap 300 to protect Firestore free-tier daily quota)
      try {
        const liveListings = await Promise.race<MarketplaceListing[]>([
          wireFeedService.fetchLiveWireListingsOnce(300),
          new Promise<MarketplaceListing[]>((resolve) =>
            window.setTimeout(() => resolve([]), 8000)
          ),
        ]);
        if (liveListings.length > 0) {
          marketplaceService.upsertLiveWireListings(liveListings);
        }
      } catch {
        // Fallback safely to any already-cached marketplace listings
      }

      // Tier 1: Owner / Newsroom approved & published stories
      const tier1UserStories: NewsArticle[] = newsSubmissionService
        .getArticles(tenantId)
        .filter(
          (a) =>
            !EditionContentEligibilityService.isArchiveSeedArticle(a) &&
            EditionContentEligibilityService.isApprovedOrPublishedArticle(a) &&
            a.authorType !== 'syndicated' &&
            !a.isMarketplaceSyndicated
        )
        .map((a) => ({
          ...a,
          publicationTier: 1 as const,
          storyOrigin: 'USER_OWNER' as const,
        }));

      // Tier 2: Active print-eligible purchased marketplace licenses
      const tenantLicenses = marketplaceService.getLicenses(tenantId);
      const tier2PurchasedStories: NewsArticle[] = [];
      const seenTier2Ids = new Set<string>();
      for (const lic of tenantLicenses) {
        const isNotExpired = !lic.expiresAt || Date.parse(lic.expiresAt) >= Date.now();
        if (
          lic.buyerTenantId === tenantId &&
          lic.status === 'ACTIVE' &&
          lic.type !== 'DIGITAL_ONLY' &&
          isNotExpired
        ) {
          const adapted = marketplaceContentWorkspaceService.adaptToNewsroomStory({
            licenseId: lic.licenseId,
            tenantId,
            userId: user?.uid || 'user-editor',
          });
          if (adapted.articleId && adapted.headline && !seenTier2Ids.has(adapted.articleId)) {
            seenTier2Ids.add(adapted.articleId);
            const cleanLead = cleanSyndicationBoilerplate(adapted.leadParagraph);
            const cleanBody = cleanSyndicationBoilerplate(adapted.bodyContent) || cleanLead;
            const imgUrl = adapted.coverImageUrl || adapted.heroImageUrl || adapted.imageUrl;

            tier2PurchasedStories.push({
              articleId: adapted.articleId,
              tenantId,
              headline: adapted.headline,
              slug: adapted.articleId,
              summary: cleanLead || adapted.headline,
              leadParagraph: cleanLead,
              bodyContent: cleanBody,
              authorId: lic.sellerReporterId || 'wire',
              byline: cleanWireByline(adapted.byline),
              authorType: 'syndicated',
              publicationTier: 2,
              storyOrigin: 'MARKETPLACE_PURCHASED',
              category: adapted.category || 'General',
              district: adapted.district || 'Regional',
              coverImageUrl: imgUrl,
              heroImageUrl: imgUrl,
              imageUrl: imgUrl,
              imageCaption: adapted.imageCaption,
              hasPhotography: Boolean(imgUrl),
              editorialStatus: 'approved',
              originalityVerdict: 'verified_original',
              originalityStatus: 'VERIFIED_ORIGINAL',
              wordCount: cleanBody.split(/\s+/).filter(Boolean).length || 300,
              tags: [adapted.category || 'Syndicated'],
              isMarketplaceListed: false,
              isMarketplaceEligible: false,
              publishedAt: lic.grantedAt,
              createdAt: adapted.createdAt || lic.grantedAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }

      // Tier 3: Active free/subscription wire stories ranked by editorial importance
      const mandatoryStories = [...tier1UserStories, ...tier2PurchasedStories];
      const existingHeadlines = new Set(
        mandatoryStories.map((s) => (s.headline || '').trim().toLowerCase())
      );
      const existingRawNewsIds = new Set(
        mandatoryStories.map((s) => s.articleId.replace(/^syndicated_/, ''))
      );

      const freeWireListings = marketplaceService
        .getListings({ status: 'ACTIVE' })
        .filter(
          (l) =>
            l.sourceType === 'WIRE_FEED' ||
            l.price === 0 ||
            Boolean(l.includedInSubscription)
        )
        .sort((a, b) => {
          const scoreA = (a.newsScore ?? 50) * 10 + (a.publicInterestScore ?? 50) * 4;
          const scoreB = (b.newsScore ?? 50) * 10 + (b.publicInterestScore ?? 50) * 4;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || '');
        });

      const freeWireArticles: NewsArticle[] = freeWireListings
        .filter(
          (l) =>
            !existingRawNewsIds.has(l.newsId) &&
            !existingHeadlines.has((l.title || '').trim().toLowerCase())
        )
        .map((l) => {
          const cached = marketplaceService.getWireArticle(l.newsId);
          const lead = cleanSyndicationBoilerplate(
            cached?.leadParagraph || (l as any).leadParagraph || l.shortDescription || l.title
          );
          const body = cleanSyndicationBoilerplate(
            cached?.bodyContent ||
              (l as any).bodyContent ||
              cached?.leadParagraph ||
              (l as any).leadParagraph ||
              l.shortDescription ||
              l.title
          );
          const imgUrl =
            cached?.coverImageUrl || cached?.heroImageUrl || cached?.imageUrl || l.featuredImageUrl;

          return {
            articleId: `free_wire_${l.newsId}`,
            tenantId,
            headline: cached?.headline || l.title,
            slug: `free_wire_${l.newsId}`,
            summary: lead,
            leadParagraph: lead,
            bodyContent: body,
            authorId: l.reporterId || 'wire',
            byline: cleanWireByline(cached?.byline || l.reporterByline || l.reporterName),
            authorType: 'syndicated',
            publicationTier: 3,
            storyOrigin: 'FREE_APP_NEWS',
            sourceType: 'WIRE_FEED',
            category: cached?.category || l.category || 'General',
            district: cached?.district || l.district || 'Regional',
            coverImageUrl: imgUrl,
            heroImageUrl: imgUrl,
            imageUrl: imgUrl,
            imageCaption: cached?.imageCaption || l.imageCaption,
            hasPhotography: Boolean(imgUrl),
            editorialStatus: 'approved',
            originalityVerdict: 'verified_original',
            originalityStatus: 'VERIFIED_ORIGINAL',
            wordCount: body.split(/\s+/).filter(Boolean).length || l.wordCount || 300,
            tags: [l.category || 'Wire'],
            newsScore: cached?.newsScore ?? l.newsScore,
            publicInterestScore: cached?.publicInterestScore ?? l.publicInterestScore,
            targetPageHint: cached?.targetPageHint ?? l.targetPageHint,
            editorialTags: cached?.editorialTags ?? l.editorialTags,
            isBreaking:
              cached?.isBreaking ??
              (typeof (cached?.newsScore ?? l.newsScore) === 'number'
                ? (cached?.newsScore ?? l.newsScore)! >= 85
                : false),
            isMarketplaceListed: false,
            isMarketplaceEligible: false,
            publishedAt: l.publishedAt || new Date().toISOString(),
            createdAt: l.publishedAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
        });

      const targetLang = (brand.language || 'en').toLowerCase().slice(0, 2);
      const isTeluguBrand =
        targetLang === 'te' ||
        Boolean(brand.name?.includes('తెలుగు')) ||
        Boolean(brand.name?.includes('ఆంధ్ర'));

      const pool: NewsArticle[] = [
        ...tier1UserStories,
        ...tier2PurchasedStories,
        ...freeWireArticles,
      ];

      // Filter Tier 3 stories to match publication script while preserving mandatory Tier 1/2
      const filterByLang = (list: NewsArticle[]) => {
        if (targetLang === 'mixed') return list;
        return list.filter((a) => {
          const sample = `${a.headline || ''} ${a.leadParagraph || ''}`;
          const hasTe = /[\u0C00-\u0C7F]/.test(sample);
          if (isTeluguBrand) return hasTe;
          if (targetLang === 'en') return !hasTe;
          return true;
        });
      };

      const freq = brand.frequency || 'daily';
      const refDate = EditionContentEligibilityService.resolveEditionReferenceDate(targetEdition);
      const minTargetCount = Math.max(48, (brand.pageCount || 4) * 18);

      const tier3Raw = pool.filter((s) => s.publicationTier === 3);
      const langTier3 = filterByLang(tier3Raw);
      const activeTier3 = langTier3.length > 0 ? langTier3 : tier3Raw;
      const freshTier3 = EditionContentEligibilityService.selectEditionStoriesWithFreshnessFallback(
        activeTier3,
        freq,
        refDate,
        minTargetCount
      );
      // If fewer than minTargetCount stories matched the 90-day lookback, supplement from remaining active wire stories
      const tier3Supplemented: NewsArticle[] = [...freshTier3];
      if (tier3Supplemented.length < Math.min(activeTier3.length, minTargetCount)) {
        const seenTier3 = new Set(tier3Supplemented.map((a) => a.articleId));
        const remainingPool = [...activeTier3]
          .filter((a) => !seenTier3.has(a.articleId))
          .sort((a, b) => {
            const timeDiff =
              EditionContentEligibilityService.getArticleTimestampMs(b) -
              EditionContentEligibilityService.getArticleTimestampMs(a);
            if (timeDiff !== 0) return timeDiff;
            return (
              EditionContentEligibilityService.computeFreeNewsScore(b) -
              EditionContentEligibilityService.computeFreeNewsScore(a)
            );
          });
        for (const extra of remainingPool) {
          if (tier3Supplemented.length >= minTargetCount) break;
          seenTier3.add(extra.articleId);
          tier3Supplemented.push(extra);
        }
      }

      const sortByLast24hAndScore = (list: NewsArticle[]) =>
        [...list].sort((a, b) => {
          const aRecent = EditionContentEligibilityService.isWithinLast24Hours(a, refDate) ? 1 : 0;
          const bRecent = EditionContentEligibilityService.isWithinLast24Hours(b, refDate) ? 1 : 0;
          if (bRecent !== aRecent) return bRecent - aRecent;
          const diff =
            EditionContentEligibilityService.computeFreeNewsScore(b) -
            EditionContentEligibilityService.computeFreeNewsScore(a);
          if (diff !== 0) return diff;
          return (
            EditionContentEligibilityService.getArticleTimestampMs(b) -
            EditionContentEligibilityService.getArticleTimestampMs(a)
          );
        });

      const finalTier3 = sortByLast24hAndScore(
        tier3Supplemented.length > 0 ? tier3Supplemented : activeTier3
      );
      const sortedTier1 = sortByLast24hAndScore(tier1UserStories);
      const sortedTier2 = sortByLast24hAndScore(tier2PurchasedStories);

      const seen = new Set<string>();
      const combined: NewsArticle[] = [];
      for (const s of [...sortedTier1, ...sortedTier2, ...finalTier3]) {
        if (!seen.has(s.articleId)) {
          seen.add(s.articleId);
          combined.push(s);
        }
        if (combined.length >= 160) break;
      }

      // Hydrate any Tier 3 wire stories whose full article body isn't cached yet
      const toHydrate = combined
        .filter(
          (s) =>
            s.publicationTier === 3 &&
            s.articleId.startsWith('free_wire_') &&
            (s.bodyContent || '').trim().length < 220
        )
        .slice(0, 110);

      if (toHydrate.length > 0) {
        await Promise.allSettled(
          toHydrate.map(async (art) => {
            const rawNewsId = art.articleId.replace(/^free_wire_/, '');
            const full = await wireFeedService.fetchArticleFromFirestore(rawNewsId);
            if (!full) return;
            marketplaceService.cacheWireArticle(full);
            const cleanLead = cleanSyndicationBoilerplate(full.leadParagraph || art.leadParagraph);
            const cleanBody = cleanSyndicationBoilerplate(full.bodyContent || full.leadParagraph || art.bodyContent);
            const img = full.coverImageUrl || full.heroImageUrl || full.imageUrl || art.imageUrl;
            if (cleanLead) {
              art.leadParagraph = cleanLead;
              art.summary = cleanLead;
            }
            if (cleanBody && cleanBody.length > (art.bodyContent || '').length) {
              art.bodyContent = cleanBody;
              art.wordCount = cleanBody.split(/\s+/).filter(Boolean).length || art.wordCount;
            }
            if (img) {
              art.coverImageUrl = img;
              art.heroImageUrl = img;
              art.imageUrl = img;
              art.hasPhotography = true;
            }
          })
        );
      }

      return combined;
    },
    [currentTenant?.tenantId, user?.uid]
  );

  const collectAdvertisementsForServer = useCallback(
    (
      brand: NewspaperBrand,
      targetEdition: NewspaperEdition,
      targetTemplate: NewspaperTemplate
    ): AdvertisementPlacement[] => {
      const targetGrid = GridCalculationService.calculatePageGrid(targetTemplate);
      const totalPages = Math.max(1, targetEdition.pageCount || brand.pageCount || 4);
      const tenantId = currentTenant?.tenantId || targetEdition.tenantId;
      const reservations = [
        ...EditionAdvertisementService.getAdvertisementsForEdition(targetEdition.editionId),
        ...EditionAdvertisementService.getAdvertisementsForTenant(tenantId),
      ];

      const collected: AdvertisementPlacement[] = [];
      const seenRes = new Set<string>();

      for (const res of reservations) {
        if (!res || res.status === 'CANCELLED' || seenRes.has(res.reservationId)) continue;
        // Only place real booked commercial advertisements that have an actual creative asset;
        // unbooked slots are left open for authentic news stories instead of empty DISPLAY ADVERTISEMENT placeholders.
        if (!res.imageUrl || !res.imageUrl.trim()) continue;
        seenRes.add(res.reservationId);
        const targetPNum = Math.max(1, Math.min(totalPages, res.pageNumber || 1));
        const pageId = `page-${targetEdition.editionId}-${targetPNum}`;
        if (res.sizePreset && res.sizePreset !== 'custom') {
          const geom = AdvertisementLayoutAdapter.calculateAdPlacement(
            targetGrid,
            {
              advertisementId: res.advertisementId,
              sponsorName: res.sponsorName,
              imageUrl: res.imageUrl,
              targetPage: targetPNum,
              sizePreset: res.sizePreset,
            },
            totalPages
          );
          collected.push({ ...geom.placement, editionId: targetEdition.editionId, pageId });
        } else {
          collected.push({
            placementId: `ad-${res.reservationId}`,
            editionId: targetEdition.editionId,
            pageId,
            tenantId,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            columnStart: res.dimensions?.columnStart || 1,
            columnSpan: res.dimensions?.columnSpan || Math.min(2, targetGrid.columnCount),
            rowStart: res.dimensions?.rowStart || 28,
            rowSpan: res.dimensions?.rowSpan || 10,
            sponsorLabel: res.sponsorName || 'Commercial Sponsor',
            imageUrl: res.imageUrl,
            isLocked: true,
            priority: res.priority || 1,
          });
        }
      }

      return collected;
    },
    [currentTenant?.tenantId]
  );

  /**
   * Executes the complete server-side newspaper composition and binary PDF compilation.
   * Always forces a fresh build (bypassing stale caches) so breaking news and typo corrections appear immediately.
   */
  const generateFreshPdfOnServer = useCallback(
    async (
      brand: NewspaperBrand,
      dateIso: string,
      options?: { isRegeneration?: boolean }
    ) => {
      const isRegeneration = options?.isRegeneration === true;
      const runId = ++activeRunIdRef.current;
      setErrorMessage(null);
      setStatusNotice(null);
      setIsRegeneratingActive(isRegeneration);

      // Step 1: Verify plan allowance (initial daily edition) or monthly 3-extra regeneration cap
      setProgress({
        active: true,
        percent: 12,
        stage: isRegeneration
          ? 'Checking monthly regeneration allowance...'
          : "Checking today's edition desk record...",
      });

      const activeTenantId = currentTenant?.tenantId || 'tenant-default';
      const activeSubInfo = SubscriptionEntitlementService.getOrCreateSubscription(activeTenantId);
      const activePlanId = activeSubInfo.subscription.planId;
      const isAdminUser = isUnlimitedPdfAdmin(user);

      if (!isAdminUser && !isRegeneration) {
        const planEditionCheck = SubscriptionEntitlementService.canCreateEdition(activeTenantId);
        if (!planEditionCheck.allowed) {
          setIsRegeneratingActive(false);
          setProgress({ active: false, percent: 0, stage: '' });
          setStatusNotice(
            planEditionCheck.reason ||
              'Free Trial limit of 2 newspaper editions reached. Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro in Billing.'
          );
          return;
        }
      }

      const currentQuota = await EditionPdfQuotaService.getQuotaStatus(user);
      if (runId !== activeRunIdRef.current) return;
      setQuota(currentQuota);

      if (isRegeneration && !currentQuota.isUnlimitedAdmin && !currentQuota.canGenerate) {
        setIsRegeneratingActive(false);
        setProgress({ active: false, percent: 0, stage: '' });
        const resetLabel = formatNextMonthResetLabel(currentQuota.monthKey);
        setStatusNotice(
          `Monthly extra regeneration limit reached (${currentQuota.monthlyExtraLimit} of ${currentQuota.monthlyExtraLimit} used this month). Your plan includes ${currentQuota.daysInMonth} daily overnight editions + ${currentQuota.monthlyExtraLimit} extra regenerations (${currentQuota.totalMonthlyAllowance} total) and resets on ${resetLabel}. You can still view and download your prepared PDF.`
        );
        return;
      }

      try {
        // Step 2: Gather freshest stories & ads
        setProgress({
          active: true,
          percent: 30,
          stage: isRegeneration
            ? 'Gathering the latest breaking stories from the newsroom...'
            : 'Locating the prepared edition from the editorial desk...',
        });

        const targetEdition = buildEditionForBrandAndDate(brand, dateIso, activeTenantId);
        const targetTemplate = GridCalculationService.getTemplateForBrand(brand);
        const targetGrid = GridCalculationService.calculatePageGrid(targetTemplate);
        const stories = await collectFreshStoriesForServer(brand, targetEdition);
        if (runId !== activeRunIdRef.current) return;

        if (stories.length === 0) {
          setIsRegeneratingActive(false);
          setProgress({ active: false, percent: 0, stage: '' });
          setStatusNotice(
            'No approved stories or live wire dispatches are available yet. Publish a story or open Marketplace Wire Feeds first.'
          );
          return;
        }

        const advertisements = collectAdvertisementsForServer(brand, targetEdition, targetTemplate);
        const widthMm = targetTemplate.pageWidthMm || 350;
        const heightMm = targetTemplate.pageHeightMm || 540;
        const publisherLabel = brand.imprint?.publisherName || (brand as any).publisherName || 'YouPress Media Network';
        const rawRniLabel = String(brand.imprint?.rniNumber || (brand as any).rniNumber || '').trim();
        const isPlaceholderRni = (val: string) =>
          !val || /^(rni\s*[-:#]?\s*)?0+$/i.test(val) || /^(tbd|n\/a|none|placeholder|-+|0{3,})$/i.test(val);
        const cleanRniLabel = isPlaceholderRni(rawRniLabel) ? '' : rawRniLabel;
        const imprintText = cleanRniLabel
          ? `${brand.name} • Printed & Published by ${publisherLabel} • RNI No: ${cleanRniLabel}`
          : `${brand.name} • Printed & Published by ${publisherLabel}`;

        // Step 3: Live Sequential DTP Typesetting (one story at a time into live 8-column skyline)
        setProgress({
          active: true,
          percent: 45,
          stage: 'Typesetting stories sequentially onto broadsheet columns...',
        });

        const planned = await composeEditionLiveSequentialDtp({
          edition: targetEdition,
          template: targetTemplate,
          stories,
          existingPlacements: [],
          advertisements,
          targetPageCount: brand.pageCount || 4,
          preserveLocks: false,
          brandName: brand.name || 'Daily Press Dispatch',
        });
        if (runId !== activeRunIdRef.current) return;

        const isHttpsOrigin =
          typeof window !== 'undefined' && window.location.origin.startsWith('https://');
        const resolveRemoteImageUrl = (rawUrl?: string): string | undefined => {
          const safe = sanitizePdfPayloadImageUrl(rawUrl, 350000);
          if (!safe) return undefined;
          if (safe.startsWith('/') && isHttpsOrigin) {
            return `${window.location.origin}${safe}`;
          }
          return safe;
        };

        const rawPreparedPages = (planned.pages || []).map((pg) => ({
          ...pg,
          blocks: (pg.blocks || []).map((b) => ({
            ...b,
            imageUrl: resolveRemoteImageUrl(b.imageUrl),
          })),
          adPlacements: (pg.adPlacements || []).map((ad) => ({
            ...ad,
            imageUrl: resolveRemoteImageUrl(ad.imageUrl),
          })),
        }));

        const enrichedPreparedPages = enrichPagePlacementTypography(
          rawPreparedPages,
          targetGrid,
          brand.language || 'en',
          targetEdition.publicationDate,
          targetEdition.brandId || targetEdition.tenantId
        );

        const expandedPrepared = await autoExpandTrailingStoriesViaServer({
          pages: enrichedPreparedPages,
          grid: targetGrid,
          brandLanguage: brand.language || 'en',
          paperFormat: targetTemplate.format || brand.paperSize || 'broadsheet',
          headerHeightMm: targetTemplate.headerHeightMm,
          maxStories: 14,
        });

        const preparedFlush = enforceEditionBottomFlush({
          pages: expandedPrepared.pages,
          grid: targetGrid,
          brandName: brand.name || 'Daily Press Dispatch',
          brandLanguage: brand.language || 'en',
          paperFormat: targetTemplate.format || brand.paperSize || 'broadsheet',
          headerHeightMm: targetTemplate.headerHeightMm,
          maxIterations: 6,
        });
        const preparedPages = preparedFlush.pages;

        if (preparedPages.length === 0) {
          throw new Error('Unable to compose print edition pages: no eligible stories available.');
        }

        // Build lightweight reserve pool (real short/unused stories) & concise micro-filler catalog (max 2cm x 1 col)
        const storyScriptSample = preparedPages
          .flatMap((pg) => pg.blocks || [])
          .slice(0, 12)
          .map((b) => `${b.articleTitle || ''} ${b.leadParagraph || ''} ${b.bodyContent || ''}`)
          .join(' ');
        const hasTeluguStories = /[\u0C00-\u0C7F]/.test(storyScriptSample);
        const isIndicBrand =
          hasTeluguStories || (brand.language || 'en').toLowerCase().slice(0, 2) !== 'en';
        const reserveBodyFont = isIndicBrand ? 11.2 : 9.6;
        const reserveBodyLh = isIndicBrand ? 1.36 : 1.33;
        const placedNewsIdSet = new Set(
          preparedPages.flatMap((pg) => (pg.blocks || []).map((b) => b.newsId)).filter(Boolean)
        );
        const editionTopicTokenSets: string[][] = preparedPages
          .flatMap((pg) => pg.blocks || [])
          .map((b) =>
            extractHeadlineTopicTokens({
              headline: b.articleTitle || '',
            } as NewsArticle)
          )
          .filter((t) => t.length >= 2);
        const rawReservePool = (planned.unplacedStories || [])
          .map((u) => u?.story)
          .filter((s): s is NewsArticle => Boolean(s?.articleId && !placedNewsIdSet.has(s.articleId)));
        // Balanced length mix: interleave micro briefs (80-450), short (450-850), medium (850-1500), and longer (1500-2800)
        // so Pass 2 can fit tight 1-col pockets AND tall multi-col bottom bands cleanly.
        const microBucket: NewsArticle[] = [];
        const shortBucket: NewsArticle[] = [];
        const medBucket: NewsArticle[] = [];
        const longBucket: NewsArticle[] = [];
        const otherBucket: NewsArticle[] = [];
        for (const s of rawReservePool) {
          const len = ((s.leadParagraph || '') + ' ' + (s.bodyContent || '')).trim().length;
          if (len >= 80 && len <= 450) microBucket.push(s);
          else if (len > 450 && len <= 850) shortBucket.push(s);
          else if (len > 850 && len <= 1500) medBucket.push(s);
          else if (len > 1500 && len <= 2800) longBucket.push(s);
          else if (len >= 60) otherBucket.push(s);
        }
        const byLenAsc = (a: NewsArticle, b: NewsArticle) =>
          ((a.leadParagraph || '') + ' ' + (a.bodyContent || '')).trim().length -
          ((b.leadParagraph || '') + ' ' + (b.bodyContent || '')).trim().length;
        microBucket.sort(byLenAsc);
        shortBucket.sort(byLenAsc);
        medBucket.sort(byLenAsc);
        longBucket.sort(byLenAsc);
        const reserveCandidates: NewsArticle[] = [];
        const maxBucket = Math.max(microBucket.length, shortBucket.length, medBucket.length, longBucket.length);
        for (let i = 0; i < maxBucket; i++) {
          if (microBucket[i]) reserveCandidates.push(microBucket[i]);
          if (shortBucket[i]) reserveCandidates.push(shortBucket[i]);
          if (medBucket[i]) reserveCandidates.push(medBucket[i]);
          if (longBucket[i]) reserveCandidates.push(longBucket[i]);
        }
        reserveCandidates.push(...otherBucket);
        const uniqueReserveStories: NewsArticle[] = [];
        for (const s of reserveCandidates) {
          const toks = extractHeadlineTopicTokens(s);
          if (
            toks.length >= 2 &&
            editionTopicTokenSets.some((existing) => areStoriesSameTopicCluster(existing, toks))
          ) {
            continue;
          }
          if (toks.length >= 2) editionTopicTokenSets.push(toks);
          uniqueReserveStories.push(s);
          if (uniqueReserveStories.length >= 80) break;
        }
        const reserveStories = uniqueReserveStories.map((s) => {
            const safeImg = resolveRemoteImageUrl(
              s.heroImageUrl || (s as any).imageUrl || (s as any).coverImageUrl
            );
            const rawTextLen = ((s.leadParagraph || '') + ' ' + (s.bodyContent || '')).trim().length;
            const defaultSpan =
              safeImg && rawTextLen >= 950 ? 3 : safeImg && rawTextLen >= 420 ? 2 : rawTextLen >= 720 ? 2 : 1;
            return {
              newsId: s.articleId,
              articleTitle: s.headline || '',
              subheadline: s.subheadline || '',
              leadParagraph: s.leadParagraph || '',
              bodyContent: s.bodyContent || '',
              category: s.category || 'General',
              byline: s.byline || '',
              imageUrl: safeImg,
              imageCaption: (s as any).imageCaption || '',
              columnSpan: defaultSpan,
              layoutRole: defaultSpan >= 2 ? 'STANDARD' : 'BRIEF',
              headlineSize: defaultSpan >= 3 ? 25 : defaultSpan >= 2 ? 22 : 18,
              bodyFontSize: reserveBodyFont,
              bodyLineHeight: reserveBodyLh,
              imagePlacement: safeImg && defaultSpan >= 2 ? 'top' : 'none',
              effectivePhotoPlacement: safeImg && defaultSpan >= 2 ? 'top' : 'none',
            };
          });

        const fillerLang: 'te' | 'en' =
          hasTeluguStories || (brand.language || 'en').toLowerCase().startsWith('te') ? 'te' : 'en';
        const resolvedBrandNameForFillers = (brand.name || 'Samhitha Publications').trim();
        const fillerCatalog = EditorialFillerService.getPool(fillerLang)
          .filter((f) => f.kind !== 'promo')
          .map((f) => ({
            id: f.id,
            kind: f.kind,
            title: f.title,
            body: (f.shortBody || f.body).replace(/\{\{BRAND\}\}/g, resolvedBrandNameForFillers),
            attribution: f.attribution || '',
            maxCols: 1,
            maxHeightPx: 76,
            accentHex: f.kind === 'quote' ? '#0f172a' : f.kind === 'neeti' ? '#1e3a8a' : '#334155',
            bgHex: f.kind === 'neeti' ? '#f8fafc' : '#ffffff',
          }));

        // Step 4: Retrieve press-ready edition PDF (/api/renderEditionPdf)
        setProgress({
          active: true,
          percent: 62,
          stage: 'Fetching the finished broadsheet edition from press desk...',
        });

        // Smooth stage transition while retrieving prepared sheets
        const progressTimer = window.setInterval(() => {
          setProgress((prev) => {
            if (!prev.active || prev.percent >= 88) return prev;
            const nextPct = Math.min(88, prev.percent + 4);
            return {
              active: true,
              percent: nextPct,
              stage:
                nextPct >= 76
                  ? 'Unboxing finalized edition pages prepared by the desk...'
                  : 'Fetching the finished broadsheet edition from press desk...',
            };
          });
        }, 450);

        const resolvedBrandTitle = (brand.name || 'Daily Press Dispatch').trim();
        const rawMastheadTitle = String((brand.masthead as any)?.title || '').trim();
        const isPartialMastheadTitle =
          !rawMastheadTitle ||
          rawMastheadTitle.length < 3 ||
          (resolvedBrandTitle.length > rawMastheadTitle.length &&
            resolvedBrandTitle.toLowerCase().startsWith(rawMastheadTitle.toLowerCase()));
        const safeMasthead = brand.masthead
          ? {
              ...brand.masthead,
              title: isPartialMastheadTitle ? resolvedBrandTitle : rawMastheadTitle,
              logoUrl: sanitizePdfPayloadImageUrl((brand.masthead as any).logoUrl, 120000),
              leftEarAd: brand.masthead.leftEarAd
                ? {
                    ...brand.masthead.leftEarAd,
                    imageUrl: sanitizePdfPayloadImageUrl(brand.masthead.leftEarAd.imageUrl, 120000),
                  }
                : undefined,
              rightEarAd: brand.masthead.rightEarAd
                ? {
                    ...brand.masthead.rightEarAd,
                    imageUrl: sanitizePdfPayloadImageUrl(brand.masthead.rightEarAd.imageUrl, 120000),
                  }
                : undefined,
            }
          : undefined;

        const basePayload = {
          userId: user?.uid || 'guest',
          userEmail: user?.email || '',
          platformRole: user?.platformRole || 'none',
          planId: activePlanId,
          dateKey: getTodayDateKey(),
          monthKey: getCurrentMonthKey(),
          isRegeneration,
          forceFresh: isRegeneration,
          editionId: targetEdition.editionId,
          brandId: brand.brandId,
          frequency: brand.frequency || 'daily',
          brandName: brand.name || 'Daily Press Dispatch',
          brandLanguage: brand.language || 'en',
          brandMasthead: safeMasthead,
          brandColors: brand.colors || undefined,
          editionsList: brand.editionsList || undefined,
          rniNumber: cleanRniLabel || undefined,
          paperFormat: targetTemplate.format || brand.paperSize || 'broadsheet',
          editionDate: dateIso,
          widthMm,
          heightMm,
          pageWidthPx: targetGrid.pageWidth,
          pageHeightPx: targetGrid.pageHeight,
          gridMargins: targetGrid.margins,
          gridContentWidth: targetGrid.contentWidth,
          gridColumnCount: targetGrid.columnCount,
          gridColumnWidth: targetGrid.columnWidth,
          gridGutterWidth: targetGrid.gutterWidth,
          dtpMode: 'live_sequential',
          targetPageCount: brand.pageCount || 4,
          pages: preparedPages,
          reserveStories,
          fillerCatalog,
          smartCropFocusMap: {},
          imprintText,
        };

        const sliceAtSentenceBoundary = (raw: unknown, maxLen: number) => {
          if (typeof raw !== 'string') return raw;
          if (raw.length <= maxLen) return raw;
          const head = raw.slice(0, maxLen);
          const lastEnd = Math.max(
            head.lastIndexOf('.'),
            head.lastIndexOf('!'),
            head.lastIndexOf('?'),
            head.lastIndexOf('।')
          );
          if (lastEnd >= Math.round(maxLen * 0.45)) {
            return head.slice(0, lastEnd + 1).trim();
          }
          const lastSpace = head.lastIndexOf(' ');
          return (lastSpace > 40 ? head.slice(0, lastSpace) : head).trim();
        };

        const buildCompactReserveForRetry = (items: typeof reserveStories) =>
          items.slice(0, 20).map((r) => ({
            ...r,
            bodyContent: sliceAtSentenceBoundary(r.bodyContent, 1400),
            leadParagraph: sliceAtSentenceBoundary(r.leadParagraph, 400),
            imageUrl:
              typeof r.imageUrl === 'string' && !r.imageUrl.startsWith('data:')
                ? r.imageUrl
                : undefined,
          }));

        const buildCompactPagesForRetry = (pagesToCompact: typeof preparedPages) =>
          pagesToCompact.map((pg) => ({
            ...pg,
            blocks: (pg.blocks || []).map((b) => ({
              ...b,
              bodyContent: sliceAtSentenceBoundary(b.bodyContent, 2400),
              leadParagraph: sliceAtSentenceBoundary(b.leadParagraph, 550),
              imageUrl:
                typeof b.imageUrl === 'string' && !b.imageUrl.startsWith('data:')
                  ? b.imageUrl
                  : undefined,
            })),
            adPlacements: (pg.adPlacements || []).map((ad) => ({
              ...ad,
              imageUrl:
                typeof ad.imageUrl === 'string' && !ad.imageUrl.startsWith('data:')
                  ? ad.imageUrl
                  : undefined,
            })),
          }));

        const postPdfRequest = async (endpoint: string, payload: Record<string, unknown>) => {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 85000);
          try {
            const response = await authFetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
              signal: controller.signal,
            });
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            const isJson = contentType.includes('application/json');
            if (isJson) {
              const parsed = await response.json().catch(() => ({}));
              return { response, isJson: true, data: parsed, rawText: '' };
            }
            const rawText = await response.text().catch(() => '');
            return { response, isJson: false, data: {}, rawText };
          } finally {
            window.clearTimeout(timeoutId);
          }
        };

        let result: { response: Response; isJson: boolean; data: any; rawText: string };
        try {
          result = await postPdfRequest('/api/renderEditionPdf', basePayload);

          const isSpaFallback =
            !result.isJson &&
            result.response.status === 200 &&
            /<!doctype html|<div id="root"/i.test(result.rawText || '');

          // If primary endpoint returned 404 or SPA HTML fallback, try legacy Express route
          if ((!result.isJson && isSpaFallback) || (!result.response.ok && result.response.status === 404)) {
            const fallbackResult = await postPdfRequest('/api/newspaper/generate-edition-pdf', {
              ...basePayload,
              edition: targetEdition,
              template: targetTemplate,
              stories: preparedPages.length === 0 ? stories : [],
              advertisements,
            });
            if (fallbackResult.isJson) {
              result = fallbackResult;
            }
          } else if (!result.isJson || result.response.status >= 502 || result.response.status === 413) {
            // If gateway/proxy returned 502/504/413 or non-JSON, retry once with compact payload & fastRender
            const compactResult = await postPdfRequest('/api/renderEditionPdf', {
              ...basePayload,
              fastRender: true,
              pages: buildCompactPagesForRetry(preparedPages),
              reserveStories: buildCompactReserveForRetry(reserveStories),
            });
            if (compactResult.isJson || compactResult.response.ok) {
              result = compactResult;
            }
          }
        } finally {
          window.clearInterval(progressTimer);
        }

        if (runId !== activeRunIdRef.current) return;

        const { response: resp, isJson, data } = result;

        if (
          resp.status === 429 ||
          data?.code === 'MONTHLY_REGEN_LIMIT_REACHED' ||
          data?.code === 'DAILY_LIMIT_REACHED' ||
          data?.code === 'TRIAL_EDITION_LIMIT_REACHED'
        ) {
          if (data?.quota) {
            setQuota(data.quota);
          }
          setIsRegeneratingActive(false);
          setProgress({ active: false, percent: 0, stage: '' });
          const resetLabel = formatNextMonthResetLabel(data?.quota?.monthKey);
          setStatusNotice(
            data?.error ||
              (data?.code === 'TRIAL_EDITION_LIMIT_REACHED'
                ? 'Free Trial limit reached (2 of 2 newspaper editions used). Upgrade to Newsroom Pro (₹2,999/mo) or recharge Pay As You Go (₹499) in Billing.'
                : `Monthly extra regeneration limit reached (${MONTHLY_EXTRA_REGENERATION_LIMIT}/${MONTHLY_EXTRA_REGENERATION_LIMIT} used). Resets on ${resetLabel}.`)
          );
          return;
        }

        if (!isJson) {
          const statusLabel = resp.status ? ` (HTTP ${resp.status})` : '';
          throw new Error(
            `Print PDF service endpoint did not return a valid PDF response${statusLabel}. Please refresh and try again.`
          );
        }

        if (!resp.ok || (!data?.pdfBase64 && !data?.pdfUrl)) {
          throw new Error(data?.error || `Server PDF generation failed (HTTP ${resp.status}).`);
        }

        // Step 5: Decode binary PDF and mount direct viewer
        setProgress({
          active: true,
          percent: 94,
          stage: 'Opening the finished newspaper pages to read...',
        });

        let blob: Blob | null = null;
        let byteLength = Number(data.sizeBytes) || 0;

        if (typeof data.pdfUrl === 'string' && /^https:\/\//i.test(data.pdfUrl)) {
          try {
            const pdfResp = await fetch(data.pdfUrl);
            if (pdfResp.ok) {
              blob = await pdfResp.blob();
              byteLength = byteLength || blob.size;
            }
          } catch {
            blob = null;
          }
        }
        if (!blob && typeof data.pdfBase64 === 'string' && data.pdfBase64.length > 0) {
          const bin = atob(data.pdfBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
          }
          blob = new Blob([bytes], { type: 'application/pdf' });
          byteLength = byteLength || bytes.length;
        }
        if (!blob) {
          throw new Error('Unable to download compiled PDF from server.');
        }

        const blobUrl = URL.createObjectURL(blob);

        const key = `${brand.brandId}__${dateIso}`;
        const previousDoc = SESSION_PDF_STORE.get(key);
        if (previousDoc?.blobUrl && previousDoc.blobUrl !== blobUrl) {
          URL.revokeObjectURL(previousDoc.blobUrl);
        }

        const compiledStoryCount = preparedPages.reduce(
          (sum, p) => sum + (Array.isArray(p.blocks) ? p.blocks.length : 0),
          0
        );

        const nextDoc: GeneratedPdfDocument = {
          cacheKey: key,
          editionId: data.editionId || targetEdition.editionId,
          brandId: brand.brandId,
          brandName: brand.name || 'Daily Press Dispatch',
          editionDate: dateIso,
          blobUrl,
          fileName: buildSafeFileName(brand.name || 'Print-Edition', dateIso),
          pageCount: Number(data.pageCount) || preparedPages.length || brand.pageCount || 4,
          storyCount: Number(data.storyCount) || compiledStoryCount || stories.length,
          sizeKb: Math.max(1, Math.round(byteLength / 1024)),
          generatedAt: data.generatedAt || new Date().toISOString(),
          source: 'manual',
        };

        const savedBlobKey = `edition_pdf_${brand.brandId}__${dateIso}`;
        void saveMediaBlob(savedBlobKey, blob);
        const savedPdfUrl =
          typeof data.pdfUrl === 'string' && /^https?:\/\//i.test(data.pdfUrl)
            ? data.pdfUrl
            : undefined;
        const savedThumbUrl =
          typeof data.thumbnailUrl === 'string' && /^https:\/\//i.test(data.thumbnailUrl)
            ? data.thumbnailUrl
            : undefined;
        if (savedPdfUrl) {
          nextDoc.pdfUrl = savedPdfUrl;
        }

        SESSION_PDF_STORE.set(key, nextDoc);
        setMissingArchiveDate(null);
        setPdfDoc(nextDoc);

        // Charge the 3-per-month extra regeneration cap strictly AFTER an explicit regeneration succeeds.
        // Initial daily editions (when no overnight edition existed yet) do not consume extra regenerations.
        if (isRegeneration) {
          const updatedQuota = await EditionPdfQuotaService.recordSuccessfulGeneration(user, {
            editionId: nextDoc.editionId,
            brandName: nextDoc.brandName,
            serverUsedThisMonth: data?.quota?.usedThisMonth ?? data?.quota?.usedToday,
            generatedAt: nextDoc.generatedAt,
          });
          if (runId !== activeRunIdRef.current) return;
          setQuota(updatedQuota);
        } else {
          UsageMeteringService.recordUsage({
            tenantId: activeTenantId,
            subscriptionId: activeSubInfo.subscription.subscriptionId,
            planId: activePlanId,
            metric: 'EDITION_CREATED',
            quantity: 1,
            unit: 'EDITIONS',
            sourceEntityType: 'NewspaperEdition',
            sourceEntityId: nextDoc.editionId,
          });
        }
        void refreshEntitlement();

        // Log edition in User Portal archive with real persistent PDF URL & local IndexedDB key
        UserPortalService.recordGeneratedPaper({
          editionId: nextDoc.editionId,
          brandId: brand.brandId,
          frequency: brand.frequency || 'daily',
          editionTitle: `${brand.name || 'Newspaper'} — ${formatIndianDate(dateIso)}`,
          editionDate: dateIso,
          language: (brand.language || 'en').toUpperCase(),
          pageCount: nextDoc.pageCount,
          storyCount: nextDoc.storyCount,
          pdfDownloadUrl: savedPdfUrl,
          pdfBlobKey: savedBlobKey,
          thumbnailUrl: savedThumbUrl,
          sizeKb: nextDoc.sizeKb,
          source: 'manual',
          isNightPressLocked: true,
          generatedAt: nextDoc.generatedAt,
        });

        setProgress({ active: true, percent: 100, stage: 'Edition ready to read' });
        window.setTimeout(() => {
          if (runId === activeRunIdRef.current) {
            setIsRegeneratingActive(false);
            setProgress({ active: false, percent: 100, stage: '' });
          }
        }, 180);
      } catch (err: any) {
        if (runId !== activeRunIdRef.current) return;
        const msg =
          err?.message || 'Unable to retrieve the prepared print edition right now. Please try again.';
        authFetch('/api/telemetry/failure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category: 'EDITION',
            operation: 'PRINT_EDITION_PDF_BUILD',
            entityId: cacheKey,
            title: `${brand.name || 'Print Edition'} (${dateIso})`,
            errorMessage: msg,
          }),
        }).catch(() => {});
        setIsRegeneratingActive(false);
        setProgress({ active: false, percent: 0, stage: '' });
        setErrorMessage(msg);
      }
    },
    [user, collectFreshStoriesForServer, collectAdvertisementsForServer]
  );

  // On page open or Brand/Date switch:
  // 1. Show existing in-memory session PDF if present.
  // 2. Otherwise check persisted archive PDF (IndexedDB blob or saved Firebase Storage URL).
  // 3. Only auto-generate a fresh PDF when opening today's edition with no saved PDF yet.
  //    Past dates & archive clicks NEVER silently regenerate a fresh paper.
  useEffect(() => {
    if (!quotaLoaded || !selectedBrand || !cacheKey) return;

    const existing = SESSION_PDF_STORE.get(cacheKey) || null;
    setErrorMessage(null);
    setMissingArchiveDate(null);

    if (existing) {
      setPdfDoc(existing);
      autoTriggeredKeyRef.current = cacheKey;
      setStatusNotice(null);
      return;
    }

    setPdfDoc(null);

    if (autoTriggeredKeyRef.current === cacheKey) return;
    autoTriggeredKeyRef.current = cacheKey;

    const restoreRunId = ++restoreRunIdRef.current;
    const isPastDate = editionDate < getTodayDateKey();
    const handoff = pendingArchiveRef.current;
    const matchesHandoff = Boolean(
      handoff &&
        handoff.editionDate === editionDate &&
        (!handoff.brandId || handoff.brandId === selectedBrand.brandId)
    );
    const isArchiveMode = isPastDate || matchesHandoff || archiveHandoffKeyRef.current === cacheKey;

    const savedMeta =
      (matchesHandoff ? handoff : null) ||
      UserPortalService.findSavedPaper({
        editionId: matchesHandoff ? handoff?.editionId : undefined,
        brandId: selectedBrand.brandId,
        editionDate,
      });

    const tryRestoreSavedAndProceed = async () => {
      setIsRegeneratingActive(false);
      setProgress({
        active: true,
        percent: 20,
        stage: isArchiveMode
          ? `Checking saved PDF archive for ${formatIndianDate(editionDate)}...`
          : `Checking today's prepared overnight edition (${formatIndianDate(editionDate)})...`,
      });

      let resolvedSavedMeta = savedMeta;

      // Always check cloud archive (Firestore userEpaperArchives) when we don't have a valid saved URL/blob locally,
      // so both users and admins opening in the morning immediately get the PDF generated after midnight.
      if (!resolvedSavedMeta?.pdfBlobKey && !UserPortalService.isValidSavedPdfUrl(resolvedSavedMeta?.pdfDownloadUrl)) {
        try {
          await Promise.race([
            UserPortalService.syncArchivesFromCloud(user?.uid),
            new Promise((resolve) => window.setTimeout(resolve, 6000)),
          ]);
        } catch {
          // Proceed gracefully to local IndexedDB / server fallback
        }
        if (restoreRunId !== restoreRunIdRef.current) return;
        resolvedSavedMeta =
          (matchesHandoff ? handoff : null) ||
          UserPortalService.findSavedPaper({
            editionId: matchesHandoff ? handoff?.editionId : undefined,
            brandId: selectedBrand.brandId,
            editionDate,
          });
      }

      let restoredBlob: Blob | null = null;
      const candidateKeys = [
        resolvedSavedMeta?.pdfBlobKey,
        `edition_pdf_${selectedBrand.brandId}__${editionDate}`,
        resolvedSavedMeta?.editionId ? `edition_pdf_${resolvedSavedMeta.editionId}` : '',
      ].filter(Boolean) as string[];

      for (const blobKey of candidateKeys) {
        const loaded = await loadMediaBlob(blobKey);
        if (restoreRunId !== restoreRunIdRef.current) return;
        if (loaded && loaded.size > 0) {
          restoredBlob = loaded;
          break;
        }
      }

      if (!restoredBlob && UserPortalService.isValidSavedPdfUrl(resolvedSavedMeta?.pdfDownloadUrl)) {
        try {
          const resp = await fetch(resolvedSavedMeta!.pdfDownloadUrl!.trim());
          if (restoreRunId !== restoreRunIdRef.current) return;
          if (resp.ok) {
            const downloaded = await resp.blob();
            if (downloaded && downloaded.size > 0) {
              restoredBlob = downloaded;
              void saveMediaBlob(`edition_pdf_${selectedBrand.brandId}__${editionDate}`, downloaded);
            }
          }
        } catch {
          // Remote fetch blocked or unavailable
        }
      }

      if (restoreRunId !== restoreRunIdRef.current) return;

      if (restoredBlob) {
        const blobUrl = URL.createObjectURL(restoredBlob);
        const restoredDoc: GeneratedPdfDocument = {
          cacheKey,
          editionId: resolvedSavedMeta?.editionId || `ed-${selectedBrand.brandId}-${editionDate}`,
          brandId: selectedBrand.brandId,
          brandName: selectedBrand.name || 'Daily Press Dispatch',
          editionDate,
          blobUrl,
          pdfUrl: UserPortalService.isValidSavedPdfUrl(resolvedSavedMeta?.pdfDownloadUrl)
            ? resolvedSavedMeta!.pdfDownloadUrl!.trim()
            : undefined,
          fileName: buildSafeFileName(selectedBrand.name || 'Print-Edition', editionDate),
          pageCount: resolvedSavedMeta?.pageCount || selectedBrand.pageCount || 4,
          storyCount: resolvedSavedMeta?.storyCount || 0,
          sizeKb: resolvedSavedMeta?.sizeKb || Math.max(1, Math.round(restoredBlob.size / 1024)),
          generatedAt: resolvedSavedMeta?.generatedAt || '',
          source: resolvedSavedMeta?.source,
        };
        SESSION_PDF_STORE.set(cacheKey, restoredDoc);
        setPdfDoc(restoredDoc);
        setStatusNotice(null);
        setMissingArchiveDate(null);
        setProgress({ active: false, percent: 100, stage: '' });

        if (matchesHandoff && handoff?.autoDownload) {
          pendingArchiveRef.current = { ...handoff, autoDownload: false };
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = restoredDoc.fileName;
          document.body.appendChild(link);
          link.click();
          link.remove();
        }
        return;
      }

      // No saved PDF found
      if (isArchiveMode) {
        setProgress({ active: false, percent: 0, stage: '' });
        setMissingArchiveDate(editionDate);
        setStatusNotice(null);
        return;
      }

      // Today's edition has not been prepared overnight yet — compile initial daily edition
      // without consuming any of the 3 monthly extra regenerations.
      void generateFreshPdfOnServer(selectedBrand, editionDate, { isRegeneration: false });
    };

    void tryRestoreSavedAndProceed();
  }, [cacheKey, quotaLoaded, selectedBrand, editionDate, user?.uid, generateFreshPdfOnServer]);

  const handleBrandChange = (brandId: string) => {
    const found = brandsList.find((b) => b.brandId === brandId);
    if (!found) return;
    brandManagementService.setActiveBrandId(found.brandId);
    setSelectedBrand(found);
  };

  const handleDateChange = (nextDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    writeLocalString(
      PRINT_EDITION_DATE_META_KEY,
      JSON.stringify({ date: nextDate, savedOn: getTodayDateKey() })
    );
    setEditionDate(nextDate);
  };

  const handleRegenerateFresh = () => {
    if (progress.active || !selectedBrand) return;
    setMissingArchiveDate(null);
    autoTriggeredKeyRef.current = cacheKey;
    void generateFreshPdfOnServer(selectedBrand, editionDate, { isRegeneration: true });
  };

  const handleDownloadPdf = () => {
    if (!pdfDoc?.blobUrl || !document.body) return;
    const link = document.createElement('a');
    link.href = pdfDoc.blobUrl;
    link.download = pdfDoc.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleSendEditionNow = async () => {
    if (!pdfDoc || isSendingDelivery) return;
    if (!pdfDoc.pdfUrl) {
      setStatusNotice('Configure WhatsApp or Telegram delivery in Settings → Delivery, then regenerate this edition to send the cloud PDF.');
      return;
    }
    setIsSendingDelivery(true);
    setStatusNotice(null);
    try {
      const res = await EditionDeliveryService.sendEditionNow({
        pdfUrl: pdfDoc.pdfUrl,
        brandId: pdfDoc.brandId,
        brandName: pdfDoc.brandName,
        editionDate: pdfDoc.editionDate,
        pageCount: pdfDoc.pageCount,
        storyCount: pdfDoc.storyCount,
      });
      const parts: string[] = [];
      if (res.summary.whatsapp.attempted) {
        parts.push(`WhatsApp: ${res.summary.whatsapp.status}`);
      }
      if (res.summary.telegram.attempted) {
        parts.push(
          `Telegram: ${res.summary.telegram.sent} sent` +
            (res.summary.telegram.failed ? `, ${res.summary.telegram.failed} failed` : '') +
            (res.summary.telegram.skipped ? `, ${res.summary.telegram.skipped} pending setup` : '')
        );
      }
      setStatusNotice(
        parts.length > 0
          ? `Edition dispatch completed (${parts.join(' · ')}).`
          : 'No active WhatsApp or Telegram destination is enabled. Visit Settings → Delivery to activate.'
      );
    } catch (err: any) {
      setStatusNotice(err?.message || 'Could not dispatch edition PDF. Check Settings → Delivery.');
    } finally {
      setIsSendingDelivery(false);
    }
  };

  // List of other PDFs already generated in this session so quota-capped users can still view/download them
  const sessionGeneratedList = useMemo(
    () => Array.from(SESSION_PDF_STORE.values()),
    [pdfDoc, progress.active]
  );

  const isLimitReached =
    !quota.isUnlimitedAdmin && quota.usedThisMonth >= quota.monthlyExtraLimit;
  const nextMonthResetLabel = formatNextMonthResetLabel(quota.monthKey);

  if (!selectedBrand) {
    return (
      <div className="flex flex-col h-full w-full min-h-0 bg-[#f8f9fa] dark:bg-[#151518] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e2023] border border-[#dadce0] dark:border-[#3c4043] p-6 text-center shadow-sm">
          <div className="w-11 h-11 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center mx-auto mb-3">
            <FileText className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-[#202124] dark:text-[#f8f9fa] mb-1.5">
            No Publication Configured Yet
          </h2>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mb-5 leading-relaxed">
            Create your newspaper publication title, language, and page count in Paper Setup before generating print editions.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('/settings?tab=paper')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Open Paper Setup</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[#e2e5eb] dark:bg-[#151518] overflow-hidden select-none">
      {/* Top Utility Bar — Single-line controls, clean unboxed metadata, primary Download PDF action */}
      <div className="bg-white dark:bg-[#1e2023] border-b border-[#dadce0] dark:border-[#3c4043] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 z-20">
        {/* Left Zone: Publication Brand & Edition Date */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#dc2626] text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>

          <select
            aria-label="Select Newspaper Brand"
            value={selectedBrand.brandId}
            onChange={(e) => handleBrandChange(e.target.value)}
            disabled={progress.active}
            className="h-9 max-w-[200px] sm:max-w-[260px] rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#282a2d] px-2.5 text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:ring-2 focus:ring-[#1a73e8] cursor-pointer disabled:opacity-60 truncate"
          >
            {brandsList.map((b) => (
              <option key={b.brandId} value={b.brandId}>
                {b.name}
              </option>
            ))}
          </select>

          <label className="relative h-9 inline-flex items-center gap-1.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#282a2d] px-2.5 text-xs font-medium text-[#202124] dark:text-[#f8f9fa] cursor-pointer shrink-0">
            <Calendar className="w-3.5 h-3.5 text-[#5f6368] dark:text-[#9aa0a6] shrink-0" />
            <span className="tabular-nums select-none">{formatIndianDate(editionDate)}</span>
            <input
              type="date"
              aria-label="Select Edition Date"
              value={editionDate}
              disabled={progress.active}
              onChange={(e) => handleDateChange(e.target.value)}
              onClick={(e) => {
                try {
                  (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                } catch {}
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
            />
          </label>

          <span className="hidden md:inline text-xs font-medium text-[#5f6368] dark:text-[#9aa0a6] whitespace-nowrap">
            {formatFrequencyLabel(selectedBrand.frequency)}
          </span>
        </div>

        {/* Center Zone: Clean Unboxed Edition & Daily Quota Metadata */}
        <div className="hidden xl:flex items-center gap-2 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums whitespace-nowrap">
          {pdfDoc && (
            <>
              <span>
                <strong className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  {pdfDoc.pageCount}
                </strong>{' '}
                pages
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  {pdfDoc.sizeKb} KB
                </strong>
              </span>
              {pdfDoc.source === 'nightly_auto' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Overnight edition</span>
                </>
              )}
              {pdfDoc.generatedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Updated {formatTimeShort(pdfDoc.generatedAt)}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
            </>
          )}

          {quota.isUnlimitedAdmin ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#1e40af] dark:text-[#93c5fd]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Unlimited · Admin</span>
            </span>
          ) : (
            <span
              title={`Includes ${quota.daysInMonth} daily overnight editions + ${quota.monthlyExtraLimit} extra regenerations for urgent news (${quota.totalMonthlyAllowance} total this month).`}
              className={
                isLimitReached
                  ? 'font-semibold text-[#dc2626] dark:text-[#f87171]'
                  : quota.remaining === 1
                    ? 'font-medium text-[#b45309] dark:text-[#fbbf24]'
                    : 'font-medium text-[#3c4043] dark:text-[#e8eaed]'
              }
            >
              {isLimitReached
                ? `0 of ${quota.monthlyExtraLimit} extra left · Resets ${nextMonthResetLabel}`
                : `${quota.remaining} of ${quota.monthlyExtraLimit} extra regenerations left this month`}
            </span>
          )}
        </div>

        {/* Right Zone: Fresh Regenerate + Primary Download PDF */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRegenerateFresh}
            disabled={progress.active || isLimitReached}
            title={
              isLimitReached
                ? `All ${quota.monthlyExtraLimit} extra regenerations used this month (${quota.daysInMonth}+${quota.monthlyExtraLimit} limit). Resets on ${nextMonthResetLabel}.`
                : quota.isUnlimitedAdmin
                  ? 'Regenerate a fresh edition with the latest news stories (unlimited for admins)'
                  : `Regenerate with urgent/breaking news (${quota.remaining} of ${quota.monthlyExtraLimit} extra regenerations left this month)`
            }
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#282a2d] hover:bg-[#f1f3f4] dark:hover:bg-[#333639] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${progress.active ? 'animate-spin' : ''}`} />
            <span>Regenerate Edition</span>
          </button>

          <button
            type="button"
            onClick={handleSendEditionNow}
            disabled={!pdfDoc?.pdfUrl || isSendingDelivery || progress.active}
            title={
              pdfDoc?.pdfUrl
                ? 'Send this PDF to your configured WhatsApp number and Telegram channels/groups'
                : 'Cloud PDF link is required to dispatch via WhatsApp or Telegram'
            }
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Send className={`w-3.5 h-3.5 shrink-0 ${isSendingDelivery ? 'animate-pulse' : ''}`} />
            <span className="hidden sm:inline">{isSendingDelivery ? 'Sending...' : 'Send PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!pdfDoc?.blobUrl || progress.active}
            title={
              pdfDoc
                ? `Download ${pdfDoc.fileName}`
                : 'Download will be enabled once the edition finishes opening'
            }
            className="h-9 inline-flex items-center gap-1.5 px-3.5 sm:px-4 rounded-lg bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {/* Compact Secondary Info Strip on Tablet/Mobile for Quota + Size visibility */}
      <div className="xl:hidden bg-[#f8f9fa] dark:bg-[#1a1c1e] border-b border-[#dadce0] dark:border-[#3c4043] px-3 sm:px-5 py-1.5 flex items-center justify-between gap-3 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums shrink-0">
        <div className="flex items-center gap-2 truncate">
          {pdfDoc ? (
            <>
              <span>{pdfDoc.pageCount} pages</span>
              <span aria-hidden="true">·</span>
              <span>{pdfDoc.sizeKb} KB</span>
            </>
          ) : (
            <span>{formatFrequencyLabel(selectedBrand.frequency)} Print Edition</span>
          )}
        </div>
        <div className="shrink-0 font-medium">
          {quota.isUnlimitedAdmin ? (
            <span className="text-[#1e40af] dark:text-[#93c5fd]">Unlimited · Admin</span>
          ) : isLimitReached ? (
            <span className="text-[#dc2626] dark:text-[#f87171]">
              0 / {quota.monthlyExtraLimit} extra left · Resets {nextMonthResetLabel}
            </span>
          ) : (
            <span className="text-[#202124] dark:text-[#e8eaed]">
              {quota.remaining} / {quota.monthlyExtraLimit} extra left this month
            </span>
          )}
        </div>
      </div>

      {/* Inline Status / Quota Warning Banner */}
      {statusNotice && !progress.active && (
        <div className="bg-[#fffbeb] dark:bg-[#2a2112] border-b border-[#fde68a] dark:border-[#78350f] px-4 py-2 text-xs text-[#92400e] dark:text-[#fde68a] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Viewport Stage — Strictly Progress Bar or Direct PDF Only (Zero Layout Canvas) */}
      <div className="flex-1 min-h-0 relative flex flex-col items-center justify-center overflow-hidden">
        {/* Generating Progress Bar State */}
        {progress.active && (
          <div className="w-full h-full flex items-center justify-center p-4 bg-[#e2e5eb] dark:bg-[#151518]">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e2023] border border-[#dadce0] dark:border-[#3c4043] p-6 shadow-sm">
              <div className="flex items-baseline justify-between gap-3 mb-2">
                <h2 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  {isRegeneratingActive ? 'Regenerating Print Edition' : 'Opening Prepared Print Edition'}
                </h2>
                <span className="text-xs font-mono font-semibold text-[#1a73e8] dark:text-[#8ab4f8] tabular-nums">
                  {progress.percent}%
                </span>
              </div>

              <div
                className="w-full h-2 bg-[#e8eaed] dark:bg-[#3c4043] rounded-full overflow-hidden mb-3"
                role="progressbar"
                aria-valuenow={progress.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-[#1a73e8] dark:bg-[#8ab4f8] rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">{progress.stage}</p>
              <p className="mt-3 pt-3 border-t border-[#e8eaed] dark:border-[#3c4043] text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                {selectedBrand.name} · {formatIndianDate(editionDate)}
              </p>
            </div>
          </div>
        )}

        {/* Error Recovery State (Does NOT consume daily quota) */}
        {!progress.active && errorMessage && !pdfDoc && (
          <div className="w-full h-full flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e2023] border border-[#dadce0] dark:border-[#3c4043] p-6 text-center">
              <div className="w-10 h-10 rounded-lg bg-[#fef2f2] dark:bg-[#3b1515] text-[#dc2626] dark:text-[#f87171] flex items-center justify-center mx-auto mb-3">
                <AlertCircle className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] mb-1.5">
                Unable to Open Prepared Edition
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mb-4 leading-relaxed">
                {errorMessage} No edition allowance was deducted.
              </p>
              <button
                type="button"
                onClick={handleRegenerateFresh}
                disabled={isLimitReached}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Opening Again</span>
              </button>
            </div>
          </div>
        )}

        {/* Missing Saved Archive PDF State (prevents silently regenerating past dates) */}
        {!progress.active && !errorMessage && !pdfDoc && missingArchiveDate && (
          <div className="w-full h-full flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e2023] border border-[#dadce0] dark:border-[#3c4043] p-6 text-center">
              <div className="w-10 h-10 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center mx-auto mb-3">
                <FileText className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] mb-1.5">
                No Saved PDF Found for {formatIndianDate(missingArchiveDate)}
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mb-4 leading-relaxed">
                This archive record does not have a saved PDF file attached. To avoid overwriting past editions or using your monthly extra regenerations automatically, nothing was regenerated.
              </p>
              <button
                type="button"
                onClick={handleRegenerateFresh}
                disabled={isLimitReached}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Compile Edition for This Date</span>
              </button>
            </div>
          </div>
        )}

        {/* Monthly Extra Regeneration Exhausted State */}
        {!progress.active && !errorMessage && !pdfDoc && !missingArchiveDate && isLimitReached && (
          <div className="w-full h-full flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#1e2023] border border-[#dadce0] dark:border-[#3c4043] p-6 text-center">
              <div className="w-10 h-10 rounded-lg bg-[#fffbeb] dark:bg-[#2a2112] text-[#d97706] dark:text-[#fbbf24] flex items-center justify-center mx-auto mb-3">
                <Clock className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] mb-1.5">
                Monthly Extra Regeneration Limit Reached
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed mb-4">
                You have used all {quota.monthlyExtraLimit} extra regenerations for this month ({quota.daysInMonth} daily overnight editions + {quota.monthlyExtraLimit} extra = {quota.totalMonthlyAllowance} total). Your extra regeneration allowance resets on {nextMonthResetLabel}.
              </p>
              {sessionGeneratedList.length > 0 && (
                <div className="border-t border-[#e8eaed] dark:border-[#3c4043] pt-4 text-left">
                  <div className="text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-2">
                    Open a previously viewed edition:
                  </div>
                  <div className="space-y-1.5">
                    {sessionGeneratedList.map((item) => (
                      <button
                        key={item.cacheKey}
                        type="button"
                        onClick={() => {
                          const b = brandsList.find((br) => br.brandId === item.brandId);
                          if (b) setSelectedBrand(b);
                          setEditionDate(item.editionDate);
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-[#dadce0] dark:border-[#3c4043] hover:bg-[#f8f9fa] dark:hover:bg-[#282a2d] flex items-center justify-between text-xs text-[#202124] dark:text-[#f8f9fa] cursor-pointer transition-colors"
                      >
                        <span className="truncate font-medium">
                          {item.brandName} · {formatIndianDate(item.editionDate)}
                        </span>
                        <span className="text-[#1a73e8] dark:text-[#8ab4f8] font-semibold shrink-0 ml-2">
                          View PDF
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Direct Server-Rendered PDF Viewer (ONLY the finished PDF is visible) */}
        {!progress.active && pdfDoc && (
          <div className="w-full h-full flex flex-col min-h-0">
            {errorMessage && (
              <div className="bg-[#fef2f2] dark:bg-[#3b1515] border-b border-[#fecaca] dark:border-[#7f1d1d] px-4 py-2 text-xs text-[#991b1b] dark:text-[#fecaca] flex items-center justify-between gap-3 shrink-0">
                <span>{errorMessage} Showing your last generated edition below.</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="font-semibold underline cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Mobile touch helper bar in case a mobile WebView restricts inline PDF iframe scrolling */}
            <div className="sm:hidden bg-white dark:bg-[#1e2023] border-b border-[#dadce0] dark:border-[#3c4043] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] truncate">
                {pdfDoc.fileName}
              </span>
              <a
                href={pdfDoc.blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] whitespace-nowrap shrink-0"
              >
                <span>Open Full Screen</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex-1 min-h-0 w-full bg-[#525659] dark:bg-[#151518]">
              <iframe
                key={pdfDoc.blobUrl}
                src={`${pdfDoc.blobUrl}#toolbar=1&navpanes=0&view=FitH`}
                title={`${pdfDoc.brandName} Print Edition PDF (${formatIndianDate(pdfDoc.editionDate)})`}
                className="w-full h-full border-0 block"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
