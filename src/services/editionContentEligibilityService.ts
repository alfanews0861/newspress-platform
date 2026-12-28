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
   * Evaluates political stature (Ranks 1–5), political/governance priority, and breaking news status
   * across Telugu and English stories so front-page leadership hierarchy reflects authentic newsroom standards.
   */
  public static evaluateLeaderAndPoliticalPriority(article: NewsArticle): {
    leaderRank: number; // 1 (PM/President/CJI) to 5 (MP/MLA), 0 = none
    leaderBonus: number;
    matchedLeaderName?: string;
    isPolitical: boolean;
    politicalBonus: number;
    isBreakingCandidate: boolean;
  } {
    const headline = (article.headline || '').trim();
    const lead = (article.leadParagraph || '').slice(0, 220);
    const cat = `${article.category || ''} ${(article.tags || []).join(' ')} ${(article as any).printPageSection || ''}`;
    const hlLower = headline.toLowerCase();
    const combined = `${headline} ${lead}`.toLowerCase();
    const fullSignals = `${combined} ${cat.toLowerCase()}`;

    const rankRules: { rank: number; bonus: number; key: string; re: RegExp }[] = [
      // Rank 1: PM, President, CJI
      { rank: 1, bonus: 420, key: 'pm_modi', re: /నరేంద్ర\s*మోదీ|ప్రధాని\s*మోదీ|ప్రధాన\s*మంత్రి|ప్రధాని|narendra\s*modi|pm\s*modi|prime\s*minister/i },
      { rank: 1, bonus: 410, key: 'president', re: /రాష్ట్రపతి\s*ద్రౌపది|ద్రౌపది\s*ముర్ము|రాష్ట్రపతి|president\s*murmu|president\s*of\s*india/i },
      { rank: 1, bonus: 390, key: 'cji', re: /సుప్రీంకోర్టు\s*ప్రధాన\s*న్యాయమూర్తి|సీజేఐ|chief\s*justice\s*of\s*india|\bcji\b/i },

      // Rank 2: Sitting Chief Ministers
      { rank: 2, bonus: 365, key: 'cm_chandrababu', re: /సీఎం\s*చంద్రబాబు|చంద్రబాబు\s*నాయుడు|చంద్రబాబు|chandrababu\s*naidu|cm\s*chandrababu|chandrababu/i },
      { rank: 2, bonus: 365, key: 'cm_revanth', re: /సీఎం\s*రేవంత్|రేవంత్\s*రెడ్డి|రేవంత్|revanth\s*reddy|cm\s*revanth/i },
      { rank: 2, bonus: 350, key: 'sitting_cm', re: /ముఖ్యమంత్రి|chief\s*minister|cm\s*stalin|cm\s*yogi|cm\s*mamata|cm\s*siddaramaiah|cm\s*fadnavis|cm\s*nitish/i },

      // Rank 3: Deputy CM, Former CMs / Party Chiefs / Opposition Leaders, Senior Union Ministers
      { rank: 3, bonus: 315, key: 'dcm_pawan', re: /పవన్\s*కల్యాణ్|పవన్\s*కళ్యాణ్|డిప్యూటీ\s*సీఎం|ఉప\s*ముఖ్యమంత్రి|pawan\s*kalyan|deputy\s*cm|భట్టి\s*విక్రమార్క|bhatti\s*vikramarka/i },
      { rank: 3, bonus: 310, key: 'ex_cm_jagan', re: /వైఎస్\s*జగన్|జగన్‌మోహన్\s*రెడ్డి|జగన్\s*మోహన్|జగన్|ys\s*jagan|jagan\s*mohan\s*reddy|\bjagan\b/i },
      { rank: 3, bonus: 310, key: 'ex_cm_kcr', re: /కేసీఆర్|కల్వకుంట్ల\s*చంద్రశేఖర్|\bkcr\b/i },
      { rank: 3, bonus: 295, key: 'union_cabinet', re: /అమిత్\s*షా|నిర్మలా\s*సీతారామన్|రాజ్‌నాథ్\s*సింగ్|నితిన్\s*గడ్కరీ|జైశంకర్|అశ్విని\s*వైష్ణవ్|కేంద్ర\s*మంత్రి|amit\s*shah|nirmala\s*sitharaman|rajnath\s*singh|gadkari|jaishankar|union\s*minister/i },

      // Rank 4: Key State Cabinet Ministers & National Party Leadership
      { rank: 4, bonus: 240, key: 'minister_lokesh', re: /నారా\s*లోకేశ్|నారా\s*లోకేష్|లోకేశ్|లోకేష్|nara\s*lokesh/i },
      { rank: 4, bonus: 235, key: 'ktr_harish', re: /కేటీఆర్|హరీశ్\s*రావు|హరీష్\s*రావు|తారక\s*రామారావు|\bktr\b|harish\s*rao/i },
      { rank: 4, bonus: 235, key: 'national_leader', re: /రాహుల్\s*గాంధీ|మల్లికార్జున\s*ఖర్గే|ఖర్గే|ప్రియాంక\s*గాంధీ|శరద్\s*పవార్|నడ్డా|rahul\s*gandhi|kharge|priyanka\s*gandhi|sharad\s*pawar|jp\s*nadda/i },
      { rank: 4, bonus: 225, key: 'state_minister', re: /ఉత్తమ్\s*కుమార్|పొంగులేటి|కోమటిరెడ్డి|శ్రీధర్\s*బాబు|అచ్చెన్నాయుడు|పయ్యావుల|నారాయణ|రాష్ట్ర\s*మంత్రి|మంత్రులు|మంత్రి\s+/i },

      // Rank 5: MPs, MLAs, MLCs, Senior Ex-Ministers
      { rank: 5, bonus: 155, key: 'mp_mla', re: /ఎంపీ|ఎమ్మెల్యే|ఎమ్మెల్సీ|కవిత|వద్దిరాజు|బొత్స|పెద్దిరెడ్డి|లాలూ|తేజస్వి|ఒవైసీ|మాజీ\s*మంత్రి|\bmp\b|\bmla\b|\bmlc\b|owaisi|kavitha/i },
    ];

    let bestRank = 0;
    let bestBonus = 0;
    let matchedLeaderName: string | undefined;

    // Prefer headline match strongly; if only in lead, apply 80% weight
    for (const rule of rankRules) {
      if (rule.re.test(hlLower)) {
        bestRank = rule.rank;
        bestBonus = rule.bonus;
        matchedLeaderName = rule.key;
        break;
      }
    }
    if (bestRank === 0) {
      for (const rule of rankRules) {
        if (rule.re.test(combined)) {
          bestRank = rule.rank;
          bestBonus = Math.round(rule.bonus * 0.82);
          matchedLeaderName = rule.key;
          break;
        }
      }
    }

    const politicalRe =
      /రాజకీయ|ప్రభుత్వం|కేబినెట్|అసెంబ్లీ|పార్లమెంట్|లోక్‌సభ|రాజ్యసభ|ఎన్నిక|బీజేపీ|టీడీపీ|వైఎస్సార్సీపీ|వైసీపీ|బీఆర్ఎస్|కాంగ్రెస్|జనసేన|కూటమి|ప్రతిపక్ష|విపక్ష|డీలిమిటేషన్|రాష్ట్రపతి\s*పాలన|politic|parliament|assembly|cabinet|election|governance|manifesto|opposition/i;
    const isPolitical = bestRank > 0 || politicalRe.test(fullSignals);
    const politicalBonus = isPolitical ? 120 : 0;

    const breakingSignalRe =
      /బ్రేకింగ్|సంచలన|తుపాను|వరదలు|భూకంపం|భారీ\s*ప్రమాదం|అగ్నిప్రమాదం|సుప్రీంకోర్టు\s*సంచలన|హైకోర్టు\s*కీలక|ఇస్రో|ఉగ్రదాడి|ఎన్కౌంటర్|రెపో\s*రేటు|భారీ\s*కుంభకోణం|breaking|cyclone|earthquake|major\s*accident|landmark\s*verdict|supreme\s*court|isro\s*launch/i;
    const isBreakingCandidate =
      Boolean(article.isBreaking) ||
      article.category === 'Front Page (A1)' ||
      article.category === 'ముఖ్యాంశాలు' ||
      breakingSignalRe.test(hlLower);

    return {
      leaderRank: bestRank,
      leaderBonus: bestBonus,
      matchedLeaderName,
      isPolitical,
      politicalBonus,
      isBreakingCandidate,
    };
  }

  /**
   * Multi-signal weighted category-to-page classifier for 8-page broadsheet editions:
   * Page 1 (idx 0): Front Page (assigned separately by Leader Stature + 1-2 Breaking slots)
   * Page 2 (idx 1): National & Political Affairs
   * Page 3 (idx 2): State & Regional News
   * Page 4 (idx 3): Districts, Civic & Rural
   * Page 5 (idx 4): Business, Economy & Agriculture
   * Page 6 (idx 5): Crime, Law & Justice
   * Page 7 (idx 6): Education, Health, Science & Technology
   * Page 8 (idx 7): Sports, Cinema & Culture
   */
  public static classifyBroadsheetSection(
    story: NewsArticle,
    totalPages: number
  ): {
    targetPageIndex: number;
    sectionKey:
      | 'front_breaking'
      | 'politics'
      | 'state_regional'
      | 'districts'
      | 'business_agri'
      | 'crime_law'
      | 'edu_health_tech'
      | 'sports_cinema';
    isNativeMatch: boolean;
  } {
    if (totalPages <= 1) {
      return { targetPageIndex: 0, sectionKey: 'front_breaking', isNativeMatch: true };
    }

    const catText = `${story.category || ''} ${(story.tags || []).join(' ')} ${(story as any).printPageSection || ''}`.toLowerCase();
    const hlText = (story.headline || '').toLowerCase();
    const leadText = (story.leadParagraph || '').slice(0, 220).toLowerCase();
    const evalPol = this.evaluateLeaderAndPoliticalPriority(story);

    const scoreMatch = (catRe: RegExp, hlRe: RegExp, leadRe?: RegExp): number => {
      let s = 0;
      if (catRe.test(catText)) s += 45;
      if (hlRe.test(hlText)) s += 60;
      if ((leadRe || hlRe).test(leadText)) s += 20;
      return s;
    };

    const sportsCinemaScore = scoreMatch(
      /sport|cinema|entertain|cricket|movie|film|tollywood|bollywood|glamour|celebrity|lifestyle|fashion|viral|social\s*media|క్రీడ|సినిమా|వినోద|కళలు|గ్లామర్|సెలబ్రిటీ/,
      /క్రికెట్|సయ్యద్\s*ముస్తాక్|ముస్తాక్\s*అలీ|వన్డే|టీ20|టీమ్\s*ఇండియా|టెస్టు\s*మ్యాచ్|ఐపీఎల్|బుమ్రా|రోహిత్\s*శర్మ|కోహ్లీ|గిల్|సూర్యకుమార్|గంభీర్|గావస్కర్|శ్రీకాంత్|బీసీసీఐ|సూర్యవంశీ|వైభవ్\s*సూర్యవంశీ|గగన్\s*నారంగ్|ప్యూమా|పుమా|శ్రీలంక\s*సిరీస్|సిరీస్‌|బ్యాడ్మింటన్|సింధు|ఫుట్‌బాల్|ఒలింపిక్|కబడ్డీ|చెస్|సినిమా|రాజమౌళి|ప్రభాస్|మహేశ్\s*బాబు|అల్లు\s*అర్జున్|ఎన్టీఆర్|చిరంజీవి|బాలకృష్ణ|మోక్షజ్ఞ|నాగచైతన్య|నితిన్|మంచు\s*మనోజ్|కమల్\s*హాసన్\s*సినిమా|అలియాస్\s*రుక్మిణి|వృషకర్మ|ట్రైలర్|టీజర్|పాట\s*విడుదల|బాక్సాఫీస్|హీరోయిన్|హీరో|దర్శకుడు|నటుడు|నటి|ఓటీటీ|క్రీడ|స్పోర్ట్స్|సెలబ్రిటీ|గ్లామర్|గ్లామరస్|ట్రేడింగ్\s*ఫొటో|ట్రెండింగ్\s*ఫొటో|ఫొటోషూట్|ఫోటోషూట్|హాట్\s*ఫొటో|బోల్డ్\s*ఫొటో|విందు|సోషల్\s*మీడియా.*ఫొటో|వైరల్\s*(ఫొటో|వీడియో|రీల్)|రీల్స్|రీల్|స్టంట్|అనసూయ|ఇన్‌స్టా|సోషల్\s*మీడియాలో|sport|cricket|\bodi\b|\bt20\b|syed\s*mushtaq|bumrah|rohit\s*sharma|gambhir|gavaskar|bcci|puma|vaibhav|suryavanshi|\bipl\b|cinema|movie|film|trailer|box\s*office|rajamouli|tollywood|bollywood|celebrity|glamour|glamorous|photoshoot|trending\s*photo|viral\s*(photo|video|reel)|gossip|reels?|stunt|fashion|lifestyle|instagram/
    );

    const crimeLawScore = scoreMatch(
      /crime|law|court|police|justice|నేర|కోర్టు|న్యాయ/,
      /చోరీ|దొంగతనం|అదృశ్యం|మాయం|అపహరణ|హత్య|ఆత్మహత్య|కాల్పులు|హనీట్రాప్|అక్రమ\s*రవాణా|పోలీసుల\s*నిఘా|గంజాయి|డ్రగ్స్|సైబర్\s*క్రైమ్|సైబర్\s*మోసం|అరెస్ట్|అరెస్టు|రిమాండ్|ఎన్కౌంటర్|లైంగిక\s*దాడి|సుప్రీంకోర్టు|హైకోర్టు|కోర్టు\s*తీర్పు|బెయిల్|నేర|crime|murder|theft|arrest|drugs|cyber\s*crime|scam|fraud|court\s*verdict|bail|missing/
    );

    const businessAgriScore = scoreMatch(
      /business|econom|market|finance|agricult|farm|crypto|insurance|వ్యాపార|ఆర్థిక|వ్యవసాయ/,
      /ఆర్బీఐ|రెపో\s*రేటు|జీఎస్టీ|సెన్సెక్స్|నిఫ్టీ|స్టాక్\s*మార్కెట్|షేర్\s*మార్కెట్|ఐపీఓ|బిట్‌కాయిన్|బిట్కాయిన్|క్రిప్టో|వారెన్\s*బఫెట్|బెర్క్‌షైర్|బంగారం\s*ధర|వెండి\s*ధర|బీమా|ఇన్సూరెన్స్|పెట్టుబడుల|ఈ-వేలం|రియల్\s*ఎస్టేట్|బ్యాంక్|ఆర్థిక\s*వృద్ధి|వ్యాపార|వ్యవసాయ|వోల్టాస్|సోలార్|విద్యుత్\s*ప్రాజెక్ట్|ఎగుమతు|దిగుమతు|ద్రవ్యోల్బణం|రూపాయి\s*విలువ|ఓవర్సీస్\s*ఎంప్లాయ్|rbi|repo\s*rate|\bgst\b|sensex|nifty|economy|business|finance|stock\s*market|bitcoin|crypto|\bipo\b|warren\s*buffett|insurance|agriculture|solar|startup|voltas/
    );

    const eduHealthTechScore = scoreMatch(
      /tech|science|health|educat|medical|devotion|cultur|విద్య|ఆరోగ్య|వైద్య|ఆధ్యాత్మిక|టెక్నాలజీ/,
      /ఎగ్జామ్|ప్రిప్\s*కరో|విద్యార్థి|పరీక్షలు|పాఠశాల|కళాశాల|విశ్వవిద్యాలయ|యూనివర్సిటీ|స్కాలర్‌షిప్|వైద్య|ఆరోగ్య|ఆసుపత్రి|పిత్తాశయం|శస్త్రచికిత్స|డాక్టర్|వ్యాక్సిన్|క్యాన్సర్|ఓపెన్‌ఏఐ|చాట్‌జీపీటీ|యాపిల్|ఐఫోన్|బీఐఎస్|ఇన్‌స్టా\s*ఫర్\s*టీవీ|యాప్|స్మార్ట్‌ఫోన్|టెక్నాలజీ|శాస్త్ర|ఇస్రో|దీపోత్సవ|దేవాలయ|తిరుమల|టీటీడీ|శ్రీశైలం|ఇంద్రకీలాద్రి|education|exam|student|university|health|hospital|surgery|doctor|medical|openai|chatgpt|apple|iphone|tech|science|isro|smartphone/
    );

    const districtScore = scoreMatch(
      /district|mandal|rural|village|civic|జిల్లా|గ్రామ|మండల|పంచాయతీ|సర్పంచ్/,
      /జిల్లాలో|మండలం|పంచాయతీ|సర్పంచ్|ఏకగ్రీవ|కార్పొరేషన్\s*ఎన్నిక|బ్యాలెట్|వార్డు|కలెక్టర్|మున్సిపాలిటీ|తాగునీరు|వరంగల్|కరీంనగర్|ఖమ్మం|నిజామాబాద్|నల్గొండ|మహబూబ్‌నగర్|ఆదిలాబాద్|విజయవాడ|విశాఖ|గుంటూరు|తిరుపతి|నెల్లూరు|కర్నూలు|కడప|అనంతపురం|కాకినాడ|రాజమండ్రి|district|mandal|rural|panchayat|municipal|collector/
    );

    const stateRegionalScore = scoreMatch(
      /region|state|local|metro|రాష్ట్రీయ|ప్రాంతీయ/,
      /తెలంగాణ|ఆంధ్రప్రదేశ్|ఏపీలో|హైదరాబాద్|అమరావతి|సచివాలయం|ఇందిరమ్మ|రైతు\s*భరోసా|తల్లికి\s*వందనం|అన్నదాత\s*సుఖీభవ|రాష్ట్ర\s*ప్రభుత్వం|telangana|andhra\s*pradesh|hyderabad|amaravati/
    );

    const politicsNationalScore =
      scoreMatch(
        /politic|govern|national|international|world|parliament|assembly|రాజకీయ|జాతీ|అంతర్జాతీ/,
        /రాష్ట్రపతి\s*పాలన|డీలిమిటేషన్|లోక్‌సభ|రాజ్యసభ|పార్లమెంట్|అసెంబ్లీ|బీజేపీ|బీఆర్ఎస్|వైఎస్సార్సీపీ|వైసీపీ|టీడీపీ|జనసేన|కాంగ్రెస్|కూటమి|ప్రధాని\s*మోదీ|అమిత్\s*షా|రాహుల్\s*గాంధీ|చంద్రబాబు|రేవంత్|పవన్\s*కల్యాణ్|వైఎస్\s*జగన్|కేసీఆర్|కేటీఆర్|నారా\s*లోకేశ్|కమల్\s*హాసన్|సంజయ్\s*సింగ్|కిరణ్\s*రిజిజు|గవర్నర్|ఎన్నికల\s*సంఘం|డొనాల్డ్\s*ట్రంప్|ట్రంప్|షేక్\s*హసీనా|పుతిన్|జెలెన్‌స్కీ|బైడెన్|అమెరికా\s*అధ్యక్ష|వైమానిక\s*దాడి|ప్రతీకార\s*దాడు|బంకర్\s*బాంబు|గ్రెనేడ్\s*బాంబు|సుంకాలు|టారిఫ్|యుద్ధం|పీఎం\s*కిసాన్|ఉక్కు\s*కర్మాగారం|విశాఖ\s*ఉక్కు|political|parliament|assembly|cabinet|election|delhi|donald\s*trump|trump|sheikh\s*hasina|putin|airstrike|war|tariffs?|bunker\s*bomb|pentagon|white\s*house|united\s*nations/
      ) +
      (evalPol.leaderRank > 0 ? 45 : 0);

    // Political Disambiguation:
    // A senior political leader's speech/attack mentioning "రైతు/కోట్ల" or "కేసు/దాడి" belongs in Politics/State,
    // NOT misrouted into Business or Crime unless the headline is unmistakably non-political!
    const adjBusiness =
      evalPol.leaderRank > 0 && politicsNationalScore >= 60 && !/ఆర్బీఐ|రెపో\s*రేటు|సెన్సెక్స్|నిఫ్టీ|జీఎస్టీ|బంగారం\s*ధర/.test(hlText)
        ? Math.round(businessAgriScore * 0.4)
        : businessAgriScore;
    const adjCrime =
      evalPol.leaderRank > 0 && politicsNationalScore >= 60 && !/హత్య|చోరీ|దొంగతనం|గంజాయి|డ్రగ్స్|అపహరణ|హనీట్రాప్/.test(hlText)
        ? Math.round(crimeLawScore * 0.4)
        : crimeLawScore;

    const candidates: {
      sectionKey:
        | 'politics'
        | 'state_regional'
        | 'districts'
        | 'business_agri'
        | 'crime_law'
        | 'edu_health_tech'
        | 'sports_cinema';
      pageIndex: number;
      score: number;
    }[] = [
      { sectionKey: 'sports_cinema', pageIndex: totalPages >= 8 ? 7 : Math.min(3, totalPages - 1), score: sportsCinemaScore },
      { sectionKey: 'crime_law', pageIndex: totalPages >= 8 ? 5 : Math.min(2, totalPages - 1), score: adjCrime },
      { sectionKey: 'business_agri', pageIndex: totalPages >= 8 ? 4 : Math.min(3, totalPages - 1), score: adjBusiness },
      { sectionKey: 'edu_health_tech', pageIndex: totalPages >= 8 ? 6 : Math.min(2, totalPages - 1), score: eduHealthTechScore },
      { sectionKey: 'districts', pageIndex: totalPages >= 8 ? 3 : Math.min(2, totalPages - 1), score: districtScore },
      { sectionKey: 'politics', pageIndex: Math.min(1, totalPages - 1), score: politicsNationalScore },
      { sectionKey: 'state_regional', pageIndex: Math.min(2, totalPages - 1), score: stateRegionalScore },
    ];

    candidates.sort((a, b) => b.score - a.score);
    const top = candidates[0];
    if (top && top.score >= 35) {
      return { targetPageIndex: top.pageIndex, sectionKey: top.sectionKey, isNativeMatch: true };
    }

    const hint = typeof (story as any).targetPageHint === 'number' ? (story as any).targetPageHint : 0;
    if (hint >= 2 && hint <= totalPages) {
      return { targetPageIndex: hint - 1, sectionKey: 'state_regional', isNativeMatch: false };
    }

    // Neutral fallback routes to State & Regional (Page 3)
    return { targetPageIndex: Math.min(2, totalPages - 1), sectionKey: 'state_regional', isNativeMatch: false };
  }

  /**
   * Detects soft entertainment, celebrity glamour, viral photo/reel galleries, gossip,
   * and sports/cinema stories that belong on Page 8 and must NEVER hijack the Front Page #1 Lead.
   */
  public static isSoftEntertainmentOrGlamour(article: NewsArticle): boolean {
    const evalPol = this.evaluateLeaderAndPoliticalPriority(article);
    if (evalPol.leaderRank > 0) return false;
    const catText = `${article.category || ''} ${(article.tags || []).join(' ')} ${(article as any).printPageSection || ''}`.toLowerCase();
    const hlText = `${article.headline || ''} ${article.subheadline || ''}`.toLowerCase();
    const leadText = `${article.leadParagraph || ''}`.slice(0, 220).toLowerCase();

    const hardGeopoliticsRe = /డొనాల్డ్\s*ట్రంప్|ట్రంప్|ప్రధాని|ముఖ్యమంత్రి|సీఎం|సుప్రీంకోర్టు|హైకోర్టు|పార్లమెంట్|అసెంబ్లీ|యుద్ధం|వైమానిక\s*దాడి|బాంబు|సుంకాలు|పీఎం\s*కిసాన్|ఉక్కు\s*కర్మాగారం|trump|prime\s*minister|chief\s*minister|parliament|supreme\s*court|airstrike|war|tariff|disaster|earthquake/i;
    if (hardGeopoliticsRe.test(hlText)) return false;

    const glamourSoftRe = /సెలబ్రిటీ|గ్లామర్|గ్లామరస్|ట్రేడింగ్\s*ఫొటో|ట్రెండింగ్\s*ఫొటో|ఫొటోషూట్|ఫోటోషూట్|హాట్\s*ఫొటో|బోల్డ్\s*ఫొటో|గ్లామర్\s*విందు|సోషల్\s*మీడియాలో.*ఫొటో|వైరల్\s*(ఫొటో|వీడియో|రీల్)|రీల్\s*వీడియో|రీల్స్|స్టంట్\s*కోసం|అనసూయ|సినిమా\s*వార్త|హీరోయిన్|బాక్సాఫీస్|ట్రైలర్|టీజర్|ఓటీటీ|కలెక్షన్ల|celebrity|glamour|glamorous|photoshoot|trending\s*photo|viral\s*(photo|video|reel)|gossip|reels?|stunt|tollywood|bollywood|box\s*office|teaser|trailer/i;
    if (glamourSoftRe.test(hlText) || glamourSoftRe.test(catText)) return true;

    const catSoftRe = /\b(sport|cinema|entertain|movie|film|glamour|celebrity|lifestyle|fashion|viral)\b|క్రీడ|సినిమా|వినోద|గ్లామర్|సెలబ్రిటీ/i;
    if (catSoftRe.test(catText)) return true;

    const beat = this.classifyBroadsheetSection(article, 8);
    if (beat.sectionKey === 'sports_cinema' && beat.isNativeMatch) return true;
    return glamourSoftRe.test(leadText);
  }

  /**
   * Computes deterministic score for Tier 3 free app news so highest-scoring political,
   * leader-stature, and breaking stories lead appropriately across the edition.
   */
  public static computeFreeNewsScore(article: NewsArticle): number {
    const newsScore = typeof article.newsScore === 'number' ? article.newsScore : 50;
    const publicInterest = typeof article.publicInterestScore === 'number' ? article.publicInterestScore : 50;
    const evalPol = this.evaluateLeaderAndPoliticalPriority(article);
    const hlLower = `${article.headline || ''}`.toLowerCase();
    const majorGlobalBonus = /డొనాల్డ్\s*ట్రంప్|ట్రంప్|షేక్\s*హసీనా|పుతిన్|వైమానిక\s*దాడి|బంకర్\s*బాంబు|గ్రెనేడ్\s*బాంబు|సుంకాలు|టారిఫ్|ఉక్కు\s*కర్మాగారం|విశాఖ\s*ఉక్కు|పీఎం\s*కిసాన్|donald\s*trump|trump|airstrike|war|tariff|bunker\s*bomb|steel\s*plant|disaster/i.test(hlLower)
      ? 210
      : 0;
    const breakingBonus = article.isBreaking ? 190 : evalPol.isBreakingCandidate ? 120 : 0;
    const softPenalty = this.isSoftEntertainmentOrGlamour(article) ? -650 : 0;
    const hasImg = Boolean(article.heroImageUrl || article.imageUrl || article.coverImageUrl || article.hasPhotography);
    const imageBonus = hasImg ? 45 : 0;
    const bodyLen = `${article.leadParagraph || ''} ${article.bodyContent || ''}`.trim().length;
    const lengthBonus = bodyLen >= 800 ? 60 : bodyLen >= 400 ? 30 : 0;
    return (
      newsScore * 10 +
      publicInterest * 4 +
      evalPol.leaderBonus +
      evalPol.politicalBonus +
      majorGlobalBonus +
      breakingBonus +
      imageBonus +
      lengthBonus +
      softPenalty
    );
  }
}
