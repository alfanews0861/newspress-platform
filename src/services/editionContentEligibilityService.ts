/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Edition Content Eligibility & Legal Rights Verification Service
 * Guarantees that only organization-owned approved stories or actively licensed
 * marketplace news can be composed into a print newspaper edition.
 */

import { NewsArticle } from '../types/news';
import { NewsLicense } from '../types/marketplace';
import { NewspaperEdition, PublicationFrequency } from '../types/edition';

export interface EligibilityResult {
  isEligible: boolean;
  sourceType: 'IN_HOUSE_APPROVED' | 'MARKETPLACE_LICENSED' | 'INELIGIBLE';
  licenseId?: string;
  attributionRequired: boolean;
  requiredByline?: string;
  rejectionReason?: string;
}

export class EditionContentEligibilityService {
  /**
   * Validates legal entitlement and editorial readiness of a news article for newspaper placement.
   */
  public static checkArticleEligibility(
    targetTenantId: string,
    article: NewsArticle,
    existingLicenses: NewsLicense[] = []
  ): EligibilityResult {
    if (!targetTenantId || !article) {
      return {
        isEligible: false,
        sourceType: 'INELIGIBLE',
        attributionRequired: false,
        rejectionReason: 'Invalid tenant context or article reference.',
      };
    }

    // 1. IN-HOUSE ARTICLE CHECK
    if (article.tenantId === targetTenantId) {
      const isApprovedOrPublished =
        article.editorialStatus === 'approved' || article.editorialStatus === 'published';

      if (!isApprovedOrPublished) {
        return {
          isEligible: false,
          sourceType: 'INELIGIBLE',
          attributionRequired: false,
          rejectionReason: `Internal article is currently in "${article.editorialStatus}" status. Only approved or published articles may be placed in a print edition.`,
        };
      }

      return {
        isEligible: true,
        sourceType: 'IN_HOUSE_APPROVED',
        attributionRequired: false,
        requiredByline: article.byline,
      };
    }

    // 2. EXTERNAL / MARKETPLACE ARTICLE CHECK
    // Must hold an active, non-expired license for this newsId
    const activeLicense = existingLicenses.find(
      (lic) =>
        lic.buyerTenantId === targetTenantId &&
        lic.newsId === article.articleId &&
        lic.status === 'ACTIVE'
    );

    if (!activeLicense) {
      return {
        isEligible: false,
        sourceType: 'INELIGIBLE',
        attributionRequired: false,
        rejectionReason:
          'Unlicensed marketplace news: Publisher does not hold an active syndication license for this foreign article. Story cannot be placed in a print edition without licensing.',
      };
    }

    // Check expiration if set
    if (activeLicense.expiresAt) {
      const expirationDate = new Date(activeLicense.expiresAt);
      if (expirationDate.getTime() < Date.now()) {
        return {
          isEligible: false,
          sourceType: 'INELIGIBLE',
          attributionRequired: false,
          rejectionReason: `Syndication license expired on ${activeLicense.expiresAt}. Renew license to place in edition.`,
        };
      }
    }

    // Check print permission
    if (activeLicense.type === 'DIGITAL_ONLY') {
      return {
        isEligible: false,
        sourceType: 'INELIGIBLE',
        attributionRequired: false,
        rejectionReason: 'The held license is DIGITAL_ONLY and strictly prohibits print press reproduction.',
      };
    }

    return {
      isEligible: true,
      sourceType: 'MARKETPLACE_LICENSED',
      licenseId: activeLicense.licenseId,
      attributionRequired: activeLicense.attributionRequired ?? true,
      requiredByline: article.byline,
    };
  }

  /**
   * Batch filter a list of candidate news stories for a newspaper edition.
   */
  public static filterEligibleArticles(
    targetTenantId: string,
    articles: NewsArticle[],
    existingLicenses: NewsLicense[] = []
  ): { eligible: { article: NewsArticle; eligibility: EligibilityResult }[]; ineligible: { article: NewsArticle; eligibility: EligibilityResult }[] } {
    const eligible: { article: NewsArticle; eligibility: EligibilityResult }[] = [];
    const ineligible: { article: NewsArticle; eligibility: EligibilityResult }[] = [];

    for (const article of articles) {
      const eligibility = this.checkArticleEligibility(targetTenantId, article, existingLicenses);
      if (eligibility.isEligible) {
        eligible.push({ article, eligibility });
      } else {
        ineligible.push({ article, eligibility });
      }
    }

    return { eligible, ineligible };
  }

  /**
   * Resolves the authoritative reference Date for an edition.
   */
  public static resolveEditionReferenceDate(
    edition?: Partial<NewspaperEdition>,
    fallbackDate: Date = new Date()
  ): Date {
    const candidates = [edition?.editionDate, edition?.publicationDate, edition?.printDeadline];
    for (const raw of candidates) {
      if (!raw || typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      // Handle YYYY-MM-DD directly as local calendar date to avoid UTC off-by-one shifts
      const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (isoDateMatch) {
        const year = Number(isoDateMatch[1]);
        const month = Number(isoDateMatch[2]) - 1;
        const day = Number(isoDateMatch[3]);
        const localDate = new Date(year, month, day, 12, 0, 0, 0);
        if (!Number.isNaN(localDate.getTime())) return localDate;
      }
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed);
      }
    }
    return fallbackDate;
  }

  /**
   * Returns the authoritative timestamp (ms) for an article, preferring publication/submission time.
   */
  public static getArticleTimestampMs(article: NewsArticle): number {
    const raw = article.publishedAt || article.serverSubmittedAt || article.createdAt || article.updatedAt;
    if (!raw) return 0;
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? 0 : ms;
  }

  /**
   * Computes the inclusive [start, end] date window for a publication frequency.
   * - daily / evening: that single calendar day
   * - weekly: 7-day window ending on referenceDate
   * - biweekly: 14-day window ending on referenceDate
   * - monthly: full calendar month of referenceDate
   */
  public static getFrequencyDateWindow(
    frequency: PublicationFrequency = 'daily',
    referenceDate: Date = new Date()
  ): { start: Date; end: Date; label: string } {
    const year = referenceDate.getFullYear();
    const month = referenceDate.getMonth();
    const day = referenceDate.getDate();

    if (frequency === 'monthly') {
      return {
        start: new Date(year, month, 1, 0, 0, 0, 0),
        end: new Date(year, month + 1, 0, 23, 59, 59, 999),
        label: 'Monthly',
      };
    }

    if (frequency === 'weekly') {
      return {
        start: new Date(year, month, day - 6, 0, 0, 0, 0),
        end: new Date(year, month, day, 23, 59, 59, 999),
        label: 'Weekly',
      };
    }

    if (frequency === 'biweekly') {
      return {
        start: new Date(year, month, day - 13, 0, 0, 0, 0),
        end: new Date(year, month, day, 23, 59, 59, 999),
        label: 'Fortnightly',
      };
    }

    return {
      start: new Date(year, month, day, 0, 0, 0, 0),
      end: new Date(year, month, day, 23, 59, 59, 999),
      label: frequency === 'evening' ? 'Evening Daily' : 'Daily',
    };
  }

  /**
   * Resolves the rolling 24-hour anchor window [startMs, endMs] for an edition.
   * When referenceDate is today's local calendar date, endMs is the current timestamp (Date.now())
   * so morning editions capture all stories from the past 24 hours up to right now.
   */
  public static getLast24HoursWindowMs(referenceDateInput?: string | Date): { startMs: number; endMs: number } {
    let refDate: Date;
    if (referenceDateInput instanceof Date && !Number.isNaN(referenceDateInput.getTime())) {
      refDate = referenceDateInput;
    } else if (typeof referenceDateInput === 'string' && referenceDateInput.trim()) {
      refDate = this.resolveEditionReferenceDate({ publicationDate: referenceDateInput });
    } else {
      refDate = new Date();
    }

    const now = new Date();
    const isToday =
      refDate.getFullYear() === now.getFullYear() &&
      refDate.getMonth() === now.getMonth() &&
      refDate.getDate() === now.getDate();

    const endMs = isToday
      ? now.getTime()
      : new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 23, 59, 59, 999).getTime();
    const startMs = endMs - 24 * 60 * 60 * 1000;
    return { startMs, endMs };
  }

  /**
   * Returns true if the article was published/created within the rolling 24-hour window of the edition.
   */
  public static isWithinLast24Hours(
    article: NewsArticle,
    referenceDateInput?: string | Date
  ): boolean {
    const ts = this.getArticleTimestampMs(article);
    if (!ts) return false;
    const { startMs, endMs } = this.getLast24HoursWindowMs(referenceDateInput);
    return ts >= startMs && ts <= endMs;
  }

  /**
   * Filters stories to the publication frequency's date window and sorts newest/freshest first.
   */
  public static filterStoriesByEditionFrequency(
    articles: NewsArticle[],
    frequency: PublicationFrequency = 'daily',
    referenceDateInput?: string | Date
  ): NewsArticle[] {
    let refDate: Date;
    if (referenceDateInput instanceof Date && !Number.isNaN(referenceDateInput.getTime())) {
      refDate = referenceDateInput;
    } else if (typeof referenceDateInput === 'string' && referenceDateInput.trim()) {
      refDate = this.resolveEditionReferenceDate({ publicationDate: referenceDateInput });
    } else {
      refDate = new Date();
    }

    const { start, end } = this.getFrequencyDateWindow(frequency, refDate);
    const startMs = start.getTime();
    const endMs = end.getTime();

    return articles
      .filter((article) => {
        const ts = this.getArticleTimestampMs(article);
        return ts >= startMs && ts <= endMs;
      })
      .sort((a, b) => {
        const timeDiff = this.getArticleTimestampMs(b) - this.getArticleTimestampMs(a);
        if (timeDiff !== 0) return timeDiff;
        if (Boolean(b.isBreaking) !== Boolean(a.isBreaking)) return b.isBreaking ? 1 : -1;
        return a.articleId.localeCompare(b.articleId);
      });
  }

  /**
   * Selects stories for an edition using the frequency window first, then the rolling 24-hour
   * news window (crucial for morning editions pulling the past 24 hours' dispatches), and finally
   * multi-day fallback windows (2, 7, 30, 90 days) only if needed to fill multi-page papers.
   */
  public static selectEditionStoriesWithFreshnessFallback(
    articles: NewsArticle[],
    frequency: PublicationFrequency = 'daily',
    referenceDateInput?: string | Date,
    minTargetCount: number = 48
  ): NewsArticle[] {
    const primary = this.filterStoriesByEditionFrequency(articles, frequency, referenceDateInput);
    if (primary.length >= minTargetCount || (frequency !== 'daily' && frequency !== 'evening')) {
      return primary;
    }

    let refDate: Date;
    if (referenceDateInput instanceof Date && !Number.isNaN(referenceDateInput.getTime())) {
      refDate = referenceDateInput;
    } else if (typeof referenceDateInput === 'string' && referenceDateInput.trim()) {
      refDate = this.resolveEditionReferenceDate({ publicationDate: referenceDateInput });
    } else {
      refDate = new Date();
    }

    const { end } = this.getFrequencyDateWindow(frequency, refDate);
    const endMs = end.getTime();
    const seenIds = new Set(primary.map((a) => a.articleId));
    const result = [...primary];

    const sortByFreshness = (list: NewsArticle[]) =>
      [...list].sort((a, b) => {
        const timeDiff = this.getArticleTimestampMs(b) - this.getArticleTimestampMs(a);
        if (timeDiff !== 0) return timeDiff;
        if (Boolean(b.isBreaking) !== Boolean(a.isBreaking)) return b.isBreaking ? 1 : -1;
        return a.articleId.localeCompare(b.articleId);
      });

    // Step 1: Rolling 24-hour window (captures previous day's afternoon/night news for morning editions)
    const { startMs: last24StartMs, endMs: last24EndMs } = this.getLast24HoursWindowMs(refDate);
    const last24Extra = sortByFreshness(
      articles.filter((a) => {
        if (seenIds.has(a.articleId)) return false;
        const ts = this.getArticleTimestampMs(a);
        return ts >= last24StartMs && ts <= Math.max(endMs, last24EndMs);
      })
    );
    for (const item of last24Extra) {
      if (result.length >= minTargetCount) break;
      seenIds.add(item.articleId);
      result.push(item);
    }

    for (const lookbackDays of [2, 7, 30, 90]) {
      if (result.length >= minTargetCount) break;
      const startMs = new Date(
        refDate.getFullYear(),
        refDate.getMonth(),
        refDate.getDate() - lookbackDays,
        0,
        0,
        0,
        0
      ).getTime();

      const extra = sortByFreshness(
        articles.filter((a) => {
          if (seenIds.has(a.articleId)) return false;
          const ts = this.getArticleTimestampMs(a);
          return ts >= startMs && ts <= endMs;
        })
      );

      for (const item of extra) {
        if (result.length >= minTargetCount) break;
        seenIds.add(item.articleId);
        result.push(item);
      }
    }

    return result;
  }

  /**
   * Identifies built-in static archive/sample articles so they are never treated as live user/owner submissions.
   */
  public static isArchiveSeedArticle(article: Pick<NewsArticle, 'articleId'>): boolean {
    const id = article?.articleId || '';
    return (
      id.startsWith('art-te-') ||
      id.startsWith('mock-') ||
      id.startsWith('telugu-') ||
      id === 'art-001' ||
      id === 'art-002' ||
      id === 'art-003' ||
      id === 'art-004'
    );
  }

  /**
   * Checks whether an article has an approved or published editorial status eligible for print.
   */
  public static isApprovedOrPublishedArticle(article: Pick<NewsArticle, 'editorialStatus'>): boolean {
    return (
      article.editorialStatus === 'approved' ||
      article.editorialStatus === 'published' ||
      article.editorialStatus === 'marketplace_listed'
    );
  }

  /**
   * Resolves the strict 3-tier priority for newspaper design:
   * Tier 1 (USER_OWNER): Approved/published user or paper-owner newsroom stories.
   * Tier 2 (MARKETPLACE_PURCHASED): Purchased/licensed marketplace stories for the tenant.
   * Tier 3 (FREE_APP_NEWS): Free app/wire news and archive fallback stories.
   */
  public static classifyStoryTier(
    article: NewsArticle,
    tenantId?: string,
    licenses: NewsLicense[] = []
  ): {
    publicationTier: 1 | 2 | 3;
    storyOrigin: 'USER_OWNER' | 'MARKETPLACE_PURCHASED' | 'FREE_APP_NEWS';
  } {
    if (article.publicationTier && article.storyOrigin) {
      return {
        publicationTier: article.publicationTier,
        storyOrigin: article.storyOrigin,
      };
    }

    const id = article.articleId || '';
    if (
      id.startsWith('free_wire_') ||
      article.sourceType === 'WIRE_FEED' ||
      this.isArchiveSeedArticle(article)
    ) {
      return { publicationTier: 3, storyOrigin: 'FREE_APP_NEWS' };
    }

    const hasActiveLicense = licenses.some(
      (lic) =>
        lic.newsId === id &&
        lic.status === 'ACTIVE' &&
        (!tenantId || lic.buyerTenantId === tenantId) &&
        lic.type !== 'DIGITAL_ONLY' &&
        (!lic.expiresAt || Date.parse(lic.expiresAt) >= Date.now())
    );

    if (
      id.startsWith('syndicated_') ||
      article.isMarketplaceSyndicated ||
      article.authorType === 'syndicated' ||
      hasActiveLicense
    ) {
      return { publicationTier: 2, storyOrigin: 'MARKETPLACE_PURCHASED' };
    }

    if ((!tenantId || article.tenantId === tenantId) && this.isApprovedOrPublishedArticle(article)) {
      return { publicationTier: 1, storyOrigin: 'USER_OWNER' };
    }

    return { publicationTier: 3, storyOrigin: 'FREE_APP_NEWS' };
  }

  /**
   * Computes deterministic score for Tier 3 free app news so highest-scoring free stories fill remaining space first.
   */
  public static computeFreeNewsScore(article: NewsArticle): number {
    const newsScore = typeof article.newsScore === 'number' ? article.newsScore : 50;
    const publicInterest = typeof article.publicInterestScore === 'number' ? article.publicInterestScore : 50;
    const breakingBonus = article.isBreaking ? 150 : 0;
    const hasImg = Boolean(article.heroImageUrl || article.imageUrl || article.coverImageUrl || article.hasPhotography);
    const imageBonus = hasImg ? 40 : 0;
    const bodyLen = `${article.leadParagraph || ''} ${article.bodyContent || ''}`.trim().length;
    const lengthBonus = bodyLen >= 800 ? 60 : bodyLen >= 400 ? 30 : 0;
    return newsScore * 10 + publicInterest * 4 + breakingBonus + imageBonus + lengthBonus;
  }
}
