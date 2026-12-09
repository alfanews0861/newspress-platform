/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Constraint-Based Dynamic Newspaper Layout Optimizer
 *
 * Implements Phases 2, 4, 5 & 7 of the production newspaper layout engine:
 * - Builds explicit ArticleLayoutProfile constraints for every story
 *   (priority, importance, headline/text height, image dimensions & aspect ratio,
 *    preferred column span, min/max width & height, page constraints, continuation policy).
 * - Evaluates every page & multi-page edition via a weighted multi-objective score
 *   (whitespace, column-height balance, margins/gutters, overlaps, clipping risk,
 *    image framing distortion, visual hierarchy, composition balance, fragmentation,
 *    and cross-page density uniformity).
 * - Collapses unbooked/empty ad placeholders while preserving genuine booked ads.
 * - Executes a bounded iterative page rebalancing pass (max iterations) to improve
 *   page balance, eliminate hollow text cavities, and harmonize column heights.
 */

import {
  ArticlePlacement,
  AdvertisementPlacement,
  NewspaperPage,
  PageGrid,
  StoryLayoutRole,
} from '../types/edition';
import { NewsArticle } from '../types/news';
import { GridCalculationService } from './gridCalculationService';
import { ImageLayoutEngine } from './imageLayoutEngine';
import { detectIndicScript } from '../utils/newspaperTypographyEngine';

export interface ArticleImageDimensions {
  hasImage: boolean;
  url?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  aspectRatio?: number;
  orientation: 'landscape' | 'portrait' | 'square' | 'panoramic' | 'none';
  isGraphicOrLogo: boolean;
}

export interface ArticleLayoutProfile {
  articleId: string;
  priority: number;
  tier: 1 | 2 | 3;
  importance: StoryLayoutRole;
  script: 'te' | 'indic' | 'en';
  textLengthChars: number;
  sentenceCount: number;
  headlineHeightBySpan: Record<number, number>;
  textHeightBySpan: Record<number, number>;
  imageDimensions: ArticleImageDimensions;
  preferredColumnCount: number;
  minColumnSpan: number;
  maxColumnSpan: number;
  minWidthPx: number;
  maxWidthPx: number;
  minHeightPx: number;
  maxHeightPx: number;
  preferredPageIndex: number;
  allowPageMove: boolean;
  requiresContinuation: boolean;
  canSplitContinuation: boolean;
}

export interface PageOptimizationMetrics {
  pageNumber: number;
  totalScore: number; // 0 (worst) to 100 (production ideal)
  occupiedAreaPercent: number;
  effectiveWhitespacePercent: number;
  internalHollowCavityAreaPx: number;
  columnHeightVariancePx: number;
  maxColumnBottomDeltaPx: number;
  overlapCount: number;
  clippingRiskCount: number;
  marginViolationCount: number;
  imageDistortionCount: number;
  emptyAdPlaceholderCount: number;
  fillerBoxCount: number;
  continuationCount: number;
  visualBalanceScore: number;
  hierarchyScore: number;
  columnHeightsPx: number[];
  largeBlankVoids: { col: number; yStart: number; yEnd: number; heightPx: number }[];
}

export interface EditionOptimizationReport {
  overallScore: number;
  crossPageDensityStdDev: number;
  iterationsExecuted: number;
  movesCommitted: number;
  pages: PageOptimizationMetrics[];
}

export interface LayoutOptimizationWeights {
  whitespace: number;
  columnBalance: number;
  gutterAndMargins: number;
  overlapHardPenalty: number;
  clippingHardPenalty: number;
  imageDistortion: number;
  visualHierarchy: number;
  pageComposition: number;
  fragmentation: number;
  crossPageDistribution: number;
}

export const DEFAULT_LAYOUT_OPTIMIZATION_WEIGHTS: LayoutOptimizationWeights = {
  whitespace: 1.35,
  columnBalance: 1.25,
  gutterAndMargins: 1.15,
  overlapHardPenalty: 500,
  clippingHardPenalty: 350,
  imageDistortion: 1.10,
  visualHierarchy: 1.0,
  pageComposition: 1.0,
  fragmentation: 0.75,
  crossPageDistribution: 1.05,
};

/**
 * Counts effective Telugu/Indic akshara clusters so text height measurement matches
 * actual visual glyph advance rather than raw UTF-16 code units.
 */
export function countIndicVisualClusters(text: string): number {
  if (!text) return 0;
  const nfc = text.normalize('NFC');
  let clusters = 0;
  for (let i = 0; i < nfc.length; i++) {
    const code = nfc.charCodeAt(i);
    // Telugu dependent vowel signs (0x0C3E-0x0C4C), virama (0x0C4D), length marks (0x0C55-0x0C56),
    // and general Indic combining marks attach to base consonant and contribute partial width
    const isTeluguMatraOrVirama =
      (code >= 0x0c3e && code <= 0x0c4d) ||
      code === 0x0c55 ||
      code === 0x0c56 ||
      code === 0x0c62 ||
      code === 0x0c63;
    const isGeneralCombining = code >= 0x0300 && code <= 0x036f;
    if (code === 0x0c4d) {
      // Halant joins next consonant into conjunct (vattu) -> minimal extra width
      clusters += 0.15;
    } else if (isTeluguMatraOrVirama) {
      // Top/right vowel matras add moderate overhang width
      clusters += 0.28;
    } else if (isGeneralCombining) {
      clusters += 0.1;
    } else if (code >= 0x0c00 && code <= 0x0c7f) {
      // Telugu base consonant or independent vowel
      clusters += 1.08;
    } else if (code === 0x20) {
      clusters += 0.34;
    } else {
      // Latin / digit / punctuation
      clusters += 0.64;
    }
  }
  return clusters;
}

/**
 * Determines whether an AdvertisementPlacement represents a genuine booked/reserved ad
 * or an empty placeholder that must be collapsed to reclaim whitespace (Phase 5).
 */
export function isValidBookedAdvertisement(ad: AdvertisementPlacement | null | undefined): boolean {
  if (!ad) return false;
  const ext = ad as AdvertisementPlacement & {
    status?: string;
    isPlaceholder?: boolean;
    isEmpty?: boolean;
    isReserved?: boolean;
    adName?: string;
  };
  if (ext.isPlaceholder === true || ext.isEmpty === true) return false;
  const statusStr = String(ext.status || '').trim().toLowerCase();
  if (statusStr === 'empty' || statusStr === 'available' || statusStr === 'placeholder' || statusStr === 'unbooked' || statusStr === 'cancelled') {
    return false;
  }
  const hasRealCreative = Boolean(ad.imageUrl && ad.imageUrl.trim().length > 4);
  const sponsorClean = String(ad.sponsorLabel || ext.adName || '').trim();
  const isGenericEmptyPrompt =
    !sponsorClean ||
    /^(available|empty|ad\s*slot|placeholder|book\s*this\s*space|your\s*ad\s*here|ప్రకటనల\s*కోసం\s*సంప్రదించండి)$/i.test(
      sponsorClean
    );
  const hasExplicitDimensions = (ad.width > 0 || ad.columnSpan > 0) && (ad.height > 0 || ad.rowSpan > 0);
  if (!hasExplicitDimensions) return false;
  if (hasRealCreative) return true;
  if (ext.isReserved === true && !isGenericEmptyPrompt) return true;
  if (ad.isLocked === true && !isGenericEmptyPrompt) return true;
  return !isGenericEmptyPrompt;
}

export class NewspaperLayoutOptimizer {
  /**
   * Builds a rich constraint profile for a candidate story so the placement engine
   * can make informed span, image-mode, and cross-page decisions.
   */
  public static buildArticleLayoutProfile(params: {
    story: NewsArticle;
    grid: PageGrid;
    priorityScore: number;
    tier: 1 | 2 | 3;
    preferredPageIndex: number;
    isLocked?: boolean;
    imageDims?: { width: number; height: number } | null;
    measureFn: (span: number, widthPx: number, imgPlacement: ArticlePlacement['imagePlacement']) => {
      headlineH: number;
      bodyTextH: number;
      naturalHeight: number;
      minRequiredHeight: number;
    };
  }): ArticleLayoutProfile {
    const { story, grid, priorityScore, tier, preferredPageIndex, isLocked = false, imageDims, measureFn } = params;
    const combinedText = `${story.leadParagraph || ''} ${story.bodyContent || ''}`.trim();
    const textLengthChars = combinedText.length;
    const sentenceCount = Math.max(1, combinedText.split(/[.!?।\n]+/).filter((s) => s.trim().length > 8).length);
    const scriptRaw = detectIndicScript(`${story.headline || ''} ${combinedText}`);
    const script: 'te' | 'indic' | 'en' = scriptRaw === 'te' ? 'te' : scriptRaw === 'en' ? 'en' : 'indic';

    const imgUrl = story.heroImageUrl || (story as any).imageUrl || (story as any).coverImageUrl;
    const hasImage = Boolean(imgUrl && String(imgUrl).trim().length > 4);
    const natW = imageDims?.width || (story as any).imageNaturalWidth;
    const natH = imageDims?.height || (story as any).imageNaturalHeight;
    const aspectRatio = natW && natH && natH > 0 ? natW / natH : undefined;
    const orientation: ArticleImageDimensions['orientation'] = !hasImage
      ? 'none'
      : !aspectRatio
      ? 'landscape'
      : aspectRatio >= 2.05
      ? 'panoramic'
      : aspectRatio >= 1.14
      ? 'landscape'
      : aspectRatio <= 0.88
      ? 'portrait'
      : 'square';

    const imageDimensions: ArticleImageDimensions = {
      hasImage,
      url: imgUrl,
      naturalWidth: natW,
      naturalHeight: natH,
      aspectRatio,
      orientation,
      isGraphicOrLogo: hasImage
        ? ImageLayoutEngine.isLikelyLogoOrGraphic(imgUrl, (story as any).imageCaption, aspectRatio)
        : false,
    };

    // Determine editorial importance & natural column-span envelope
    let importance: StoryLayoutRole = 'STANDARD';
    if (priorityScore >= 460 || story.isBreaking) importance = 'LEAD';
    else if (priorityScore >= 360) importance = 'SECONDARY_LEAD';
    else if (textLengthChars >= 780 || (hasImage && textLengthChars >= 520)) importance = 'FEATURE';
    else if (textLengthChars < 320 && !hasImage) importance = 'BRIEF';

    const maxGridSpan = Math.min(5, grid.columnCount);
    let preferredColumnCount = 2;
    let minColumnSpan = 1;
    let maxColumnSpan = Math.min(4, grid.columnCount);

    if (importance === 'LEAD') {
      preferredColumnCount = Math.min(grid.columnCount >= 8 ? 5 : 4, maxGridSpan);
      minColumnSpan = Math.min(3, grid.columnCount);
      maxColumnSpan = Math.min(5, grid.columnCount);
    } else if (importance === 'SECONDARY_LEAD') {
      preferredColumnCount = Math.min(grid.columnCount >= 8 ? 3 : 2, maxGridSpan);
      minColumnSpan = 2;
      maxColumnSpan = Math.min(4, grid.columnCount);
    } else if (importance === 'FEATURE') {
      preferredColumnCount = hasImage && orientation === 'portrait' ? 3 : Math.min(3, maxGridSpan);
      minColumnSpan = 2;
      maxColumnSpan = Math.min(4, grid.columnCount);
    } else if (importance === 'BRIEF') {
      preferredColumnCount = textLengthChars < 220 ? 1 : 2;
      minColumnSpan = 1;
      maxColumnSpan = 2;
    } else {
      preferredColumnCount = textLengthChars >= 620 ? 3 : 2;
      minColumnSpan = hasImage ? 2 : 1;
      maxColumnSpan = Math.min(3, grid.columnCount);
    }

    const headlineHeightBySpan: Record<number, number> = {};
    const textHeightBySpan: Record<number, number> = {};
    let minH = Infinity;
    let maxH = 0;

    for (let sp = 1; sp <= maxGridSpan; sp++) {
      const colW = GridCalculationService.calculateColumnBounds(grid, 1, sp).width;
      const imgMode: ArticlePlacement['imagePlacement'] = !hasImage
        ? 'none'
        : sp >= 3 && textLengthChars >= 700
        ? 'left'
        : 'top';
      const m = measureFn(sp, colW, imgMode);
      headlineHeightBySpan[sp] = m.headlineH;
      textHeightBySpan[sp] = m.bodyTextH;
      if (sp >= minColumnSpan && sp <= maxColumnSpan) {
        minH = Math.min(minH, m.minRequiredHeight);
        maxH = Math.max(maxH, m.naturalHeight);
      }
    }

    const minWidthPx = GridCalculationService.calculateColumnBounds(grid, 1, minColumnSpan).width;
    const maxWidthPx = GridCalculationService.calculateColumnBounds(grid, 1, maxColumnSpan).width;

    return {
      articleId: story.articleId,
      priority: priorityScore,
      tier,
      importance,
      script,
      textLengthChars,
      sentenceCount,
      headlineHeightBySpan,
      textHeightBySpan,
      imageDimensions,
      preferredColumnCount,
      minColumnSpan,
      maxColumnSpan,
      minWidthPx,
      maxWidthPx,
      minHeightPx: Number.isFinite(minH) ? minH : 130,
      maxHeightPx: Math.max(220, maxH),
      preferredPageIndex,
      allowPageMove: !isLocked && importance !== 'LEAD',
      requiresContinuation: textLengthChars >= 1250 && preferredPageIndex === 0,
      canSplitContinuation: sentenceCount >= 5 && textLengthChars >= 680,
    };
  }

  /**
   * Scores a candidate single-page layout against all 10 newspaper production quality criteria.
   */
  public static evaluatePageLayoutScore(params: {
    page: NewspaperPage;
    grid: PageGrid;
    startY: number;
    endY: number;
    measureMinHeightFn?: (block: ArticlePlacement) => number;
    weights?: Partial<LayoutOptimizationWeights>;
  }): PageOptimizationMetrics {
    const { page, grid, startY, endY, measureMinHeightFn } = params;
    const w = { ...DEFAULT_LAYOUT_OPTIMIZATION_WEIGHTS, ...(params.weights || {}) };
    const blocks = page.blocks || [];
    const ads = page.adPlacements || [];
    const fillers = page.fillerPlacements || [];

    const usableHeight = Math.max(100, endY - startY);
    const totalUsableArea = Math.max(1, grid.contentWidth * usableHeight);

    const allRects = [
      ...blocks.map((b) => ({ kind: 'story' as const, id: b.placementId, x: b.x, y: b.y, width: b.width, height: b.height })),
      ...ads.map((a) => ({ kind: 'ad' as const, id: a.placementId, x: a.x, y: a.y, width: a.width, height: a.height })),
      ...fillers.map((f) => ({ kind: 'filler' as const, id: f.fillerId, x: f.x, y: f.y, width: f.width, height: f.height })),
    ];

    // 1. Overlaps (hard constraint)
    let overlapCount = 0;
    for (let i = 0; i < allRects.length; i++) {
      for (let j = i + 1; j < allRects.length; j++) {
        if (GridCalculationService.checkBlockOverlap(allRects[i], allRects[j], 2)) {
          overlapCount++;
        }
      }
    }

    // 2. Margin/boundary violations, clipping risk, internal hollow cavities, image framing
    let marginViolationCount = 0;
    let clippingRiskCount = 0;
    let internalHollowCavityAreaPx = 0;
    let imageDistortionCount = 0;
    let continuationCount = 0;

    const minX = grid.margins.left - 3;
    const maxX = grid.margins.left + grid.contentWidth + 3;

    for (const b of blocks) {
      if (b.x < minX || b.x + b.width > maxX || b.y < startY - 6 || b.y + b.height > endY + 4) {
        marginViolationCount++;
      }
      if (b.continuedOnPage || b.continuedFromPage) {
        continuationCount++;
      }
      if (measureMinHeightFn) {
        const minReq = measureMinHeightFn(b);
        if (b.height < minReq - 4) {
          clippingRiskCount++;
        }
        // Detect internal hollow cavities (especially text-only blocks stretched far beyond natural content)
        const excessH = b.height - minReq;
        const maxHealthySlack = b.imagePlacement !== 'none' ? 110 : 54;
        if (excessH > maxHealthySlack) {
          internalHollowCavityAreaPx += (excessH - maxHealthySlack) * b.width;
        }
      }
      if (b.imagePlacement !== 'none' && b.imageUrl && b.imageHeight) {
        const photoW =
          b.imagePlacement === 'left' || b.imagePlacement === 'right'
            ? b.width * (b.columnSpan >= 5 ? 0.56 : 0.48)
            : b.width;
        const frameRatio = photoW / Math.max(1, b.imageHeight);
        // Flag extreme slits (> 2.9:1) or tall narrow pillars (< 0.55:1)
        if (frameRatio > 2.9 || frameRatio < 0.52) {
          imageDistortionCount++;
        }
      }
    }

    const emptyAdPlaceholderCount = ads.filter((a) => !isValidBookedAdvertisement(a)).length;

    // 3. Per-column occupancy, bottom alignment, and blank void detection
    const columnHeightsPx: number[] = [];
    const columnBottomsPx: number[] = [];
    const largeBlankVoids: { col: number; yStart: number; yEnd: number; heightPx: number }[] = [];

    for (let col = 1; col <= grid.columnCount; col++) {
      const cb = GridCalculationService.calculateColumnBounds(grid, col, 1);
      const intervals: [number, number][] = [];
      for (const r of allRects) {
        if (r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4) {
          intervals.push([Math.max(startY, r.y), Math.min(endY, r.y + r.height)]);
        }
      }
      intervals.sort((a, b) => a[0] - b[0]);
      let cursor = startY;
      let filledH = 0;
      let maxBot = startY;
      for (const [top, bot] of intervals) {
        if (top - cursor >= 72) {
          largeBlankVoids.push({ col, yStart: Math.round(cursor), yEnd: Math.round(top), heightPx: Math.round(top - cursor) });
        }
        const effTop = Math.max(top, cursor);
        if (bot > effTop) {
          filledH += bot - effTop;
        }
        if (bot > cursor) cursor = bot;
        if (bot > maxBot) maxBot = bot;
      }
      if (endY - cursor >= 72) {
        largeBlankVoids.push({ col, yStart: Math.round(cursor), yEnd: Math.round(endY), heightPx: Math.round(endY - cursor) });
      }
      columnHeightsPx.push(Math.round(filledH));
      columnBottomsPx.push(Math.round(maxBot));
    }

    const meanColH = columnHeightsPx.reduce((s, v) => s + v, 0) / Math.max(1, columnHeightsPx.length);
    const colVar =
      columnHeightsPx.reduce((s, v) => s + Math.pow(v - meanColH, 2), 0) / Math.max(1, columnHeightsPx.length);
    const columnHeightVariancePx = Math.round(Math.sqrt(colVar));
    const maxColumnBottomDeltaPx =
      columnBottomsPx.length > 0 ? Math.max(...columnBottomsPx) - Math.min(...columnBottomsPx) : 0;

    // 4. Effective occupied area (discounting hollow internal cavities and promo filler crutches)
    const rawOccupiedArea = allRects.reduce((sum, r) => sum + r.width * r.height, 0);
    const fillerArea = fillers.reduce((sum, f) => sum + f.width * f.height, 0);
    const occupiedAreaPercent = Math.min(100, Math.round((rawOccupiedArea / totalUsableArea) * 100));
    const effectiveContentArea = Math.max(0, rawOccupiedArea - internalHollowCavityAreaPx - fillerArea * 0.55);
    const effectiveWhitespacePercent = Math.max(
      0,
      Math.min(100, Math.round((1 - effectiveContentArea / totalUsableArea) * 100))
    );

    // 5. Visual hierarchy & quadrant composition balance
    const midY = startY + usableHeight / 2;
    const midX = grid.margins.left + grid.contentWidth / 2;
    let topW = 0;
    let botW = 0;
    let leftW = 0;
    let rightW = 0;
    let maxHeadline = 0;
    let minHeadline = Infinity;

    for (const b of blocks) {
      const weight = b.width * b.height * (b.imagePlacement !== 'none' ? 1.25 : 1.0);
      if (b.y + b.height / 2 < midY) topW += weight;
      else botW += weight;
      if (b.x + b.width / 2 < midX) leftW += weight;
      else rightW += weight;
      if (b.headlineSize > maxHeadline) maxHeadline = b.headlineSize;
      if (b.headlineSize < minHeadline) minHeadline = b.headlineSize;
    }

    const vSkew = Math.abs(topW - botW) / Math.max(1, topW + botW);
    const hSkew = Math.abs(leftW - rightW) / Math.max(1, leftW + rightW);
    const visualBalanceScore = Math.max(0, Math.round(100 - (vSkew * 45 + hSkew * 55)));

    const headlineSpread = Number.isFinite(minHeadline) && minHeadline > 0 ? maxHeadline / minHeadline : 1;
    const hierarchyScore =
      blocks.length <= 1 ? 85 : headlineSpread >= 1.45 ? 100 : headlineSpread >= 1.2 ? 85 : 65;

    // 6. Compute weighted composite score (0..100)
    let penalty = 0;
    penalty += overlapCount * w.overlapHardPenalty;
    penalty += clippingRiskCount * w.clippingHardPenalty;
    penalty += marginViolationCount * 22 * w.gutterAndMargins;
    penalty += emptyAdPlaceholderCount * 18 * w.whitespace;
    penalty += imageDistortionCount * 10 * w.imageDistortion;
    penalty += Math.max(0, effectiveWhitespacePercent - 12) * 1.05 * w.whitespace;
    penalty += largeBlankVoids.reduce((s, v) => s + (v.heightPx >= 96 ? 9 : 3.5), 0) * w.whitespace;
    penalty += (columnHeightVariancePx / 26) * w.columnBalance;
    penalty += (maxColumnBottomDeltaPx / 45) * w.columnBalance;
    penalty += fillers.length * 4.5 * w.whitespace;
    penalty += Math.max(0, continuationCount - 2) * 3.5 * w.fragmentation;
    penalty += ((100 - visualBalanceScore) * 0.14) * w.pageComposition;
    penalty += ((100 - hierarchyScore) * 0.12) * w.visualHierarchy;

    const totalScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));

    return {
      pageNumber: page.pageNumber,
      totalScore,
      occupiedAreaPercent,
      effectiveWhitespacePercent,
      internalHollowCavityAreaPx: Math.round(internalHollowCavityAreaPx),
      columnHeightVariancePx,
      maxColumnBottomDeltaPx,
      overlapCount,
      clippingRiskCount,
      marginViolationCount,
      imageDistortionCount,
      emptyAdPlaceholderCount,
      fillerBoxCount: fillers.length,
      continuationCount,
      visualBalanceScore,
      hierarchyScore,
      columnHeightsPx,
      largeBlankVoids,
    };
  }

  /**
   * Evaluates full multi-page edition quality including cross-page density uniformity.
   */
  public static evaluateEditionLayoutScore(params: {
    pages: NewspaperPage[];
    grid: PageGrid;
    getPageBounds: (pageNumber: number) => { startY: number; endY: number };
    measureMinHeightFn?: (block: ArticlePlacement) => number;
    iterationsExecuted?: number;
    movesCommitted?: number;
  }): EditionOptimizationReport {
    const { pages, grid, getPageBounds, measureMinHeightFn, iterationsExecuted = 0, movesCommitted = 0 } = params;
    const pageMetrics = pages.map((page) => {
      const { startY, endY } = getPageBounds(page.pageNumber);
      return this.evaluatePageLayoutScore({ page, grid, startY, endY, measureMinHeightFn });
    });

    const meanOcc =
      pageMetrics.reduce((s, m) => s + m.occupiedAreaPercent, 0) / Math.max(1, pageMetrics.length);
    const densityVar =
      pageMetrics.reduce((s, m) => s + Math.pow(m.occupiedAreaPercent - meanOcc, 2), 0) /
      Math.max(1, pageMetrics.length);
    const crossPageDensityStdDev = Math.round(Math.sqrt(densityVar) * 10) / 10;

    const avgPageScore =
      pageMetrics.reduce((s, m) => s + m.totalScore, 0) / Math.max(1, pageMetrics.length);
    const overallScore = Math.max(
      0,
      Math.min(100, Math.round(avgPageScore - Math.max(0, crossPageDensityStdDev - 4) * 0.8))
    );

    return {
      overallScore,
      crossPageDensityStdDev,
      iterationsExecuted,
      movesCommitted,
      pages: pageMetrics,
    };
  }

  /**
   * Phase 7: Bounded iterative post-placement layout refinement.
   * Evaluates each page for:
   * - Hollow text-only blocks that were stretched too tall (clamps excess slack and shifts stacked below blocks up)
   * - Two-zone L-wrap blocks whose side-column text is too short (flips to clean panoramic 'top' banner)
   * - Oversized image frames that leave disproportionate voids or aspect distortion (re-normalizes imageHeight)
   * - Column-bottom stair-stepping on shared deck rows (harmonizes row heights safely without clipping)
   * Runs bounded passes (maxIterations) and only commits strictly score-improving moves.
   */
  public static runBoundedPageRefinement(params: {
    pages: NewspaperPage[];
    grid: PageGrid;
    getPageBounds: (pageNumber: number) => { startY: number; endY: number };
    measureMinHeightFn: (block: ArticlePlacement) => number;
    maxIterations?: number;
  }): EditionOptimizationReport {
    const { pages, grid, getPageBounds, measureMinHeightFn, maxIterations = 6 } = params;
    let iterationsExecuted = 0;
    let movesCommitted = 0;

    for (let iter = 0; iter < maxIterations; iter++) {
      iterationsExecuted++;
      let improvedThisIter = false;

      for (const page of pages) {
        const { startY, endY } = getPageBounds(page.pageNumber);
        const blocks = page.blocks || [];
        if (blocks.length === 0) continue;

        const baseMetrics = this.evaluatePageLayoutScore({
          page,
          grid,
          startY,
          endY,
          measureMinHeightFn,
        });

        // Candidate Move 1: Balance wide photo framing — avoid BOTH asymmetric empty L-wraps AND extreme >2.45:1 wide top strips
        for (const block of blocks) {
          if (block.locked || !block.imageUrl || block.imagePlacement === 'none') continue;
          const fullLen = `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim().length;

          // Case 1A: Wide 4+ col story currently using 'top' with an extreme wide banner ratio (> 2.45:1) -> switch to side-wrapped frame!
          if (
            block.imagePlacement === 'top' &&
            block.columnSpan >= 4 &&
            block.imageHeight &&
            block.width / Math.max(1, block.imageHeight) > 2.45 &&
            fullLen >= 180
          ) {
            const photoCols = block.columnSpan >= 5 ? 3 : 2;
            const sidePhotoW = block.width * (photoCols / block.columnSpan);
            const naturalSideH = Math.max(
              110,
              Math.min(Math.round(sidePhotoW / 1.65), Math.round(block.height * 0.62))
            );
            const prevPlacement = block.imagePlacement;
            const prevImgH = block.imageHeight;
            const prevPhotoSpan = block.photoColumnSpan;
            block.imagePlacement = 'left';
            block.photoColumnSpan = photoCols;
            block.imageHeight = naturalSideH;

            const newMinH = measureMinHeightFn(block);
            if (block.height >= newMinH - 4) {
              movesCommitted++;
              improvedThisIter = true;
            } else {
              block.imagePlacement = prevPlacement;
              block.imageHeight = prevImgH;
              block.photoColumnSpan = prevPhotoSpan;
            }
            continue;
          }

          // Case 1B: 2-3 col story with 'left'/'right' photo but insufficient text -> switch to clean 'top' banner (only when ratio <= 2.35!)
          if (
            (block.imagePlacement === 'left' || block.imagePlacement === 'right') &&
            block.columnSpan <= 3
          ) {
            const minTextForLWrap = block.columnSpan === 3 ? 660 : 560;
            if (fullLen < minTextForLWrap || block.height < 325) {
              const maxTopH = Math.max(96, Math.min(Math.round(block.width * 0.56), Math.round(block.height * 0.48)));
              const topRatio = block.width / Math.max(1, maxTopH);
              if (topRatio <= 2.35) {
                const prevPlacement = block.imagePlacement;
                const prevImgH = block.imageHeight;
                block.imagePlacement = 'top';
                block.imageHeight = prevImgH ? Math.min(prevImgH, maxTopH) : maxTopH;

                const newMinH = measureMinHeightFn(block);
                const nextMetrics = this.evaluatePageLayoutScore({
                  page,
                  grid,
                  startY,
                  endY,
                  measureMinHeightFn,
                });
                if (
                  block.height >= newMinH - 2 &&
                  nextMetrics.overlapCount <= baseMetrics.overlapCount &&
                  nextMetrics.clippingRiskCount <= baseMetrics.clippingRiskCount
                ) {
                  movesCommitted++;
                  improvedThisIter = true;
                } else {
                  block.imagePlacement = prevPlacement;
                  block.imageHeight = prevImgH;
                }
              }
            }
          }
        }

        // Candidate Move 2: Clamp oversized/distorted photo heights so photo frames stay natural & never squeeze body copy
        for (const block of blocks) {
          if (block.locked || block.imagePlacement === 'none' || !block.imageUrl || !block.imageHeight) continue;
          const photoW =
            block.imagePlacement === 'left' || block.imagePlacement === 'right'
              ? block.width * ((block.photoColumnSpan || (block.columnSpan >= 5 ? 3 : 2)) / Math.max(1, block.columnSpan))
              : block.width;
          // Aspect-safe ceiling: photo height shouldn't exceed 0.88 * photoW for landscape/default,
          // and must leave at least 110px for headline + readable body text inside the block.
          const maxBalancedPhotoH = Math.max(
            84,
            Math.min(Math.round(photoW * 0.88), Math.round(block.height - 110))
          );
          if (block.imageHeight > maxBalancedPhotoH + 6) {
            const prevH = block.imageHeight;
            block.imageHeight = maxBalancedPhotoH;
            const nextMinH = measureMinHeightFn(block);
            if (block.height >= nextMinH - 2) {
              movesCommitted++;
              improvedThisIter = true;
            } else {
              block.imageHeight = prevH;
            }
          }
        }

        // Candidate Move 3: Harmonize subtle column-bottom stair-stepping on bottom-most blocks
        // If a bottom-most block ends slightly above endY (12..58px gap) and has no obstacle below,
        // expand it flush to endY ONLY if it won't create a hollow text-only cavity.
        const obstacles = [
          ...(page.adPlacements || []).map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
          ...(page.fillerPlacements || []).map((f) => ({ x: f.x, y: f.y, width: f.width, height: f.height })),
        ];
        for (const block of blocks) {
          if (block.locked) continue;
          const bBottom = block.y + block.height;
          if (bBottom >= endY - 4) continue;

          // Find nearest obstacle or sibling block directly beneath this block
          let floorLimit = endY;
          for (const other of blocks) {
            if (other.placementId === block.placementId) continue;
            const horizOverlap = !(block.x + block.width - 3 <= other.x || block.x + 3 >= other.x + other.width);
            if (horizOverlap && other.y >= bBottom - 4) {
              floorLimit = Math.min(floorLimit, other.y - 6);
            }
          }
          for (const obs of obstacles) {
            const horizOverlap = !(block.x + block.width - 3 <= obs.x || block.x + 3 >= obs.x + obs.width);
            if (horizOverlap && obs.y >= bBottom - 4) {
              floorLimit = Math.min(floorLimit, obs.y - 6);
            }
          }

          const gapBelow = floorLimit - bBottom;
          const minReq = measureMinHeightFn(block);
          const currentSlack = block.height - minReq;
          const maxTotalSlack = block.imagePlacement !== 'none' ? 115 : 52;

          if (gapBelow >= 6 && gapBelow <= 68 && currentSlack + gapBelow <= maxTotalSlack) {
            const prevH = block.height;
            const prevRowSpan = block.rowSpan;
            const prevImgH = block.imageHeight;

            block.height = Math.round(prevH + gapBelow);
            block.rowSpan = Math.max(4, Math.round(block.height / grid.baselineGrid));
            if (block.imagePlacement !== 'none' && block.imageUrl && block.imageHeight) {
              const photoW =
                block.imagePlacement === 'left' || block.imagePlacement === 'right'
                  ? block.width * (block.columnSpan >= 5 ? 0.56 : 0.48)
                  : block.width;
              const aspectCap = Math.round(photoW * 0.85);
              block.imageHeight = Math.min(aspectCap, Math.round(block.imageHeight + gapBelow * 0.55));
            }

            const afterMetrics = this.evaluatePageLayoutScore({
              page,
              grid,
              startY,
              endY,
              measureMinHeightFn,
            });
            if (afterMetrics.overlapCount === 0 && afterMetrics.totalScore >= baseMetrics.totalScore) {
              movesCommitted++;
              improvedThisIter = true;
            } else {
              block.height = prevH;
              block.rowSpan = prevRowSpan;
              block.imageHeight = prevImgH;
            }
          }
        }
      }

      if (!improvedThisIter) break;
    }

    return this.evaluateEditionLayoutScore({
      pages,
      grid,
      getPageBounds,
      measureMinHeightFn,
      iterationsExecuted,
      movesCommitted,
    });
  }
}
