/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Live Sequential DTP Typesetting Engine (Manual-Style Incremental Skyline Composer)
 *
 * Instead of guessing fixed bounding-box rectangles upfront and pouring text into them later,
 * this engine works like a master newspaper DTP operator (InDesign / QuarkXPress):
 *
 *   1. Tracks the live 8-column skyline `colY[0..N-1]` on every page.
 *   2. Picks the lowest open skyline shelf `(colStart, colSpan)` above the footer / fixed ads.
 *   3. Places ONE story live in a 1:1 browser DOM stage with `height: auto`:
 *        Headline (auto-fitted) -> Photo (sized from REAL loaded aspect ratio) -> Wrapped Telugu Body
 *   4. Reads the EXACT rendered bottom pixel (`exactH`) from the live Chrome/HarfBuzz engine.
 *   5. Advances `colY[colStart..colEnd] = slotY + exactH` and immediately places the next story
 *      directly underneath with 0px dead internal air!
 *   6. Spills overflowing stories cleanly to the next page and pulls waiting stories into open pockets.
 *   7. Polishes only residual bottom-edge deltas cleanly via column step-down or safe aspect-preserving photo growth.
 */

import {
  ArticlePlacement,
  AdvertisementPlacement,
  NewspaperPage,
  PageGrid,
  StoryLayoutPriority,
  StoryLayoutRole,
} from '../types/edition';
import { NewsArticle } from '../types/news';
import { GridCalculationService } from './gridCalculationService';
import { PageBalanceService } from './pageBalanceService';
import {
  PagePlanningEngine,
  PagePlanningInput,
  PagePlanningOutput,
  extractHeadlineTopicTokens,
  areStoriesSameTopicCluster,
} from './pagePlanningEngine';
import { enforceEditionBottomFlush } from './bottomFlushSolver';
import { EditorialFillerService } from './editorialFillerService';
import { EditionContentEligibilityService } from './editionContentEligibilityService';
import { autoExpandTrailingStoriesViaServer } from './storyFitClient';
import {
  detectIndicScript,
  enrichPagePlacementTypography,
  filterAuthenticPhotoCaption,
  getBodyFontForScript,
  getHeadlineFontForScript,
  getLocalizedPrintLabels,
  hyphenateTextForJustify,
  mergeLeadAndBodyWithoutDuplication,
  splitStorySentencesForContinuation,
} from '../utils/newspaperTypographyEngine';
import { getLockedBodyTypography, getPaperFormatRule } from '../config/newspaperDesignStandards';

interface ProbedImageMeta {
  width: number;
  height: number;
  ratio: number;
}

interface LiveStoryItem {
  articleId: string;
  story: NewsArticle;
  role: StoryLayoutRole;
  preferredSpan: number;
  priority?: ArticlePlacement['priority'];
  imageUrl?: string;
  imageCaption?: string;
  continuedFromPage?: number;
  continuedOnPage?: number;
  originalPlacement?: ArticlePlacement;
  score: number;
}

interface LiveMeasuredRender {
  heightPx: number;
  internalCols: number;
  imagePlacement: ArticlePlacement['imagePlacement'];
  imageHeightPx: number;
  photoColumnSpan: number;
  headlineFontPx: number;
  portraitSideWrap: boolean;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveStoryImageUrl(story: NewsArticle, fallbackUrl?: string): string | undefined {
  const candidates = [
    fallbackUrl,
    story.heroImageUrl,
    (story as any).imageUrl,
    (story as any).coverImageUrl,
    (story as any).thumbnailUrl,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 4 && !c.startsWith('data:image/svg+xml')) {
      return c.trim();
    }
  }
  return undefined;
}

function formatParagraphsHtml(rawText: string, datelineText: string): string {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  const hasInlineDateline = /^[^:]{2,34}:/.test(normalized);
  const dlSpan =
    !hasInlineDateline && datelineText
      ? `<span style="font-weight:600;margin-right:4px;">${escapeHtml(datelineText)}</span>`
      : '';
  if (!normalized) return dlSpan;

  const explicit = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let paras = explicit;
  if (explicit.length <= 1) {
    const sentences = normalized
      .split(/(?<=[.!?।]["'”’)]*)\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length <= 3) {
      paras = [normalized.replace(/\s+/g, ' ').trim()];
    } else {
      paras = [];
      for (let i = 0; i < sentences.length; i += 3) {
        paras.push(sentences.slice(i, i + 3).join(' '));
      }
      if (paras.length > 1) {
        const last = paras[paras.length - 1];
        if (last.length < 130) {
          paras[paras.length - 2] = `${paras[paras.length - 2]} ${last}`;
          paras.pop();
        }
      }
    }
  }

  return paras
    .map((p, idx) => {
      const esc = escapeHtml(hyphenateTextForJustify(p));
      if (idx === 0) return `${dlSpan}${esc}`;
      return `<span style="display:block;text-indent:1.15em;margin-top:2.5px;">${esc}</span>`;
    })
    .join('');
}

async function probeImagesInBrowser(urls: string[], timeoutMs = 700): Promise<Map<string, ProbedImageMeta>> {
  const map = new Map<string, ProbedImageMeta>();
  if (typeof window === 'undefined' || typeof Image === 'undefined') return map;

  const unique = Array.from(new Set(urls.filter((u) => Boolean(u) && !u.startsWith('blob:')))).slice(0, 56);
  if (unique.length === 0) return map;

  await Promise.all(
    unique.map(
      (url) =>
        new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const timer = window.setTimeout(done, timeoutMs);
          try {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => {
              window.clearTimeout(timer);
              if (img.naturalWidth > 16 && img.naturalHeight > 16) {
                map.set(url, {
                  width: img.naturalWidth,
                  height: img.naturalHeight,
                  ratio: img.naturalWidth / img.naturalHeight,
                });
              }
              done();
            };
            img.onerror = () => {
              window.clearTimeout(timer);
              done();
            };
            img.src = url;
            if (img.complete && img.naturalWidth > 16 && img.naturalHeight > 16) {
              window.clearTimeout(timer);
              map.set(url, {
                width: img.naturalWidth,
                height: img.naturalHeight,
                ratio: img.naturalWidth / img.naturalHeight,
              });
              done();
            }
          } catch {
            window.clearTimeout(timer);
            done();
          }
        })
    )
  );

  return map;
}

function getHeadlinePxForRole(role: StoryLayoutRole, colSpan: number, pageNum: number): number {
  if (role === 'LEAD') {
    return pageNum === 1 ? (colSpan >= 5 ? 40 : 34) : colSpan >= 5 ? 35 : 31;
  }
  if (role === 'SECONDARY_LEAD') {
    return colSpan >= 4 ? 29 : colSpan === 3 ? 27 : 24;
  }
  if (role === 'FEATURE') {
    return colSpan >= 4 ? 28 : colSpan === 3 ? 26 : 23;
  }
  if (colSpan >= 4) return 26;
  if (colSpan === 3) return 24.5;
  if (colSpan === 2) return 22;
  return 18.5;
}

function chooseDefaultInternalCols(colSpan: number, _slotW: number, _bodyLen: number): number {
  // STRICT UNIFORM BROADSHEET COLUMN LAW: every K-column story ALWAYS flows in K equal broadsheet columns!
  return Math.max(1, colSpan);
}

function chooseCandidateSpans(item: LiveStoryItem, maxAvailSpan: number, pageNum: number, isTopOfPage: boolean): number[] {
  const bodyLen = ((item.story.leadParagraph || '') + ' ' + (item.story.bodyContent || '')).trim().length;
  const hasPhoto = Boolean(item.imageUrl);
  const candidates: number[] = [];

  const pushUnique = (s: number) => {
    const clamped = Math.max(1, Math.min(maxAvailSpan, s));
    if (!candidates.includes(clamped)) candidates.push(clamped);
  };

  if (item.continuedFromPage) {
    if (bodyLen >= 750) pushUnique(Math.min(4, maxAvailSpan));
    pushUnique(Math.min(3, maxAvailSpan));
    pushUnique(Math.min(2, maxAvailSpan));
    pushUnique(1);
    return candidates;
  }

  if (item.role === 'LEAD' && isTopOfPage) {
    pushUnique(Math.min(pageNum === 1 ? 5 : 4, maxAvailSpan));
    pushUnique(Math.min(4, maxAvailSpan));
    pushUnique(Math.min(3, maxAvailSpan));
  } else if (item.role === 'SECONDARY_LEAD') {
    pushUnique(Math.min(3, maxAvailSpan));
    pushUnique(Math.min(4, maxAvailSpan));
    pushUnique(Math.min(2, maxAvailSpan));
  } else if (hasPhoto && bodyLen >= 700) {
    pushUnique(Math.min(3, maxAvailSpan));
    pushUnique(Math.min(4, maxAvailSpan));
    pushUnique(Math.min(2, maxAvailSpan));
  } else if (hasPhoto && bodyLen >= 340) {
    pushUnique(Math.min(2, maxAvailSpan));
    pushUnique(Math.min(3, maxAvailSpan));
    pushUnique(1);
  } else if (bodyLen >= 680) {
    pushUnique(Math.min(3, maxAvailSpan));
    pushUnique(Math.min(2, maxAvailSpan));
    pushUnique(1);
  } else if (bodyLen >= 320) {
    pushUnique(Math.min(2, maxAvailSpan));
    pushUnique(1);
  } else {
    pushUnique(1);
    if (maxAvailSpan >= 2 && hasPhoto) pushUnique(2);
  }

  // Also keep exact span match if shelf is narrow (2-3 cols) so no awkward 1-col orphan remains
  if (maxAvailSpan <= 3 && !candidates.includes(maxAvailSpan)) {
    if (maxAvailSpan === 2 || bodyLen >= 280 || hasPhoto) {
      candidates.push(maxAvailSpan);
    }
  }
  return candidates;
}

/**
 * Live DOM Sandbox Typesetter:
 * Renders ONE article sequentially (Headline -> Real-Aspect Photo -> Wrapped Telugu Body)
 * with `height: auto` and measures its exact HarfBuzz/Chrome pixel footprint.
 */
class LiveDomArticleTypesetter {
  private sandbox: HTMLDivElement;
  private hlEl: HTMLDivElement;
  private subEl: HTMLDivElement;
  private bodyEl: HTMLDivElement;

  constructor() {
    this.sandbox = document.createElement('div');
    this.sandbox.setAttribute('aria-hidden', 'true');
    this.sandbox.style.cssText =
      'position:fixed;left:-14000px;top:0;width:1600px;visibility:hidden;pointer-events:none;z-index:-1;contain:layout style;';
    this.hlEl = document.createElement('div');
    this.subEl = document.createElement('div');
    this.bodyEl = document.createElement('div');
    this.sandbox.appendChild(this.hlEl);
    this.sandbox.appendChild(this.subEl);
    this.sandbox.appendChild(this.bodyEl);
    document.body.appendChild(this.sandbox);
  }

  public dispose() {
    if (this.sandbox.parentNode) {
      this.sandbox.parentNode.removeChild(this.sandbox);
    }
  }

  private measureMultiColTextHeight(
    html: string,
    innerW: number,
    cols: number,
    fontFamily: string,
    fontSizePx: number,
    lineHeight: number,
    script: string
  ): number {
    const gap = 12;
    const singleColW = Math.max(66, (innerW - Math.max(0, cols - 1) * gap) / Math.max(1, cols));
    this.bodyEl.style.cssText = [
      `width:${singleColW.toFixed(2)}px`,
      `font-family:${fontFamily}`,
      `font-size:${fontSizePx}px`,
      `line-height:${lineHeight}`,
      'font-weight:400',
      'font-synthesis:none',
      'text-align:justify',
      'text-align-last:left',
      'word-spacing:0.01em',
      '-webkit-hyphens:manual',
      'hyphens:manual',
      'overflow-wrap:break-word',
      'margin:0',
      'padding:0',
    ].join(';');
    this.bodyEl.lang = script;
    this.bodyEl.innerHTML = html;

    const singleH = Math.max(fontSizePx * lineHeight * 2, this.bodyEl.scrollHeight);
    if (cols <= 1) return Math.ceil(singleH);
    const lineStep = fontSizePx * lineHeight;
    const totalLines = Math.max(1, Math.ceil(singleH / lineStep));
    const linesPerCol = Math.ceil(totalLines / cols);
    return Math.ceil(linesPerCol * lineStep + 4);
  }

  /**
   * Typesets one article live at `(colSpan, slotW)` and returns its EXACT rendered height (`height: auto`),
   * photo placement/height based on true loaded aspect ratio, and optimal internal column count.
   */
  public typeset(params: {
    item: LiveStoryItem;
    colSpan: number;
    slotW: number;
    pageNum: number;
    brandLanguage: string;
    imgMeta?: ProbedImageMeta;
    forcedInternalCols?: number;
    photoScaleFactor?: number;
  }): LiveMeasuredRender {
    const {
      item,
      colSpan,
      slotW,
      pageNum,
      brandLanguage,
      imgMeta,
      forcedInternalCols,
      photoScaleFactor = 1.0,
    } = params;
    const story = item.story;
    const headline = (story.headline || '').trim();
    const subheadline = item.continuedFromPage ? '' : (story.subheadline || '').trim();
    const sample = `${headline} ${story.leadParagraph || ''} ${story.bodyContent || ''}`;
    const script = detectIndicScript(sample, brandLanguage);
    const isIndic = script !== 'en';
    const labels = getLocalizedPrintLabels(script);
    const bodyTypo = getLockedBodyTypography(script);
    const bodyFontFam = getBodyFontForScript(script);
    const bodyFontPx = bodyTypo.fontSizePx;
    const bodyLh = bodyTypo.lineHeight;
    const hlFontFam = getHeadlineFontForScript(script, pageNum + colSpan);

    const merged = item.continuedFromPage
      ? { mergedText: (story.bodyContent || '').trim() }
      : mergeLeadAndBodyWithoutDuplication(story.leadParagraph, story.bodyContent, script);
    const fullBody = merged.mergedText;
    const bodyHtml = formatParagraphsHtml(fullBody, item.continuedFromPage ? '' : `${labels.bureauFallback}:`);
    const innerW = Math.max(78, slotW - 14);

    // 1. Measure Headline LIVE
    const headlineFontPx = item.continuedFromPage
      ? 14
      : getHeadlinePxForRole(item.role, colSpan, pageNum);
    const hlLh = isIndic ? 1.28 : 1.15;
    let headlineH = 26;
    if (item.continuedFromPage) {
      headlineH = 28;
    } else {
      this.hlEl.style.cssText = [
        `width:${innerW}px`,
        `font-family:${hlFontFam}`,
        `font-size:${headlineFontPx}px`,
        `line-height:${hlLh}`,
        `font-weight:${isIndic ? 400 : 700}`,
        'font-synthesis:none',
        `word-spacing:${isIndic ? '0.12em' : 'normal'}`,
        'overflow-wrap:break-word',
        'padding:2px 0 4px 0',
      ].join(';');
      this.hlEl.textContent = headline;
      const rawHlH = Math.ceil(this.hlEl.scrollHeight);
      const maxLines = colSpan === 1 ? 3 : 2;
      headlineH = Math.max(
        Math.ceil(headlineFontPx * hlLh + 6),
        Math.min(Math.ceil(maxLines * headlineFontPx * hlLh + 10), rawHlH + 4)
      );
    }

    // 2. Measure Subheadline LIVE
    let subheadH = 0;
    if (subheadline) {
      this.subEl.style.cssText = [
        `width:${innerW}px`,
        `font-family:${bodyFontFam}`,
        `font-size:${isIndic ? 10.3 : 10}px`,
        `line-height:${isIndic ? 1.30 : 1.24}`,
        'font-weight:400',
        'margin:0 0 4px 0',
      ].join(';');
      this.subEl.textContent = subheadline;
      subheadH = Math.min(52, Math.max(18, Math.ceil(this.subEl.scrollHeight) + 5));
    }

    // 3. Size Image from REAL loaded aspect ratio & Wrap Body LIVE
    const hasPhoto = Boolean(item.imageUrl) && !item.continuedFromPage;
    const natRatio = imgMeta?.ratio || 1.5; // standard news photo 3:2 fallback if CORS blocks probe
    const isPortraitOrSquare = natRatio < 1.15;
    const hasCaption = Boolean(filterAuthenticPhotoCaption(item.imageCaption || (story as any).imageCaption));
    const captionH = hasCaption ? 16 : 0;
    const internalCols = forcedInternalCols
      ? Math.max(1, Math.min(colSpan, forcedInternalCols))
      : chooseDefaultInternalCols(colSpan, slotW, fullBody.length);

    let mediaAndBodyH = 0;
    let imagePlacement: ArticlePlacement['imagePlacement'] = 'none';
    let imageHeightPx = 0;
    let photoColumnSpan = colSpan;
    let portraitSideWrap = false;

    if (!hasPhoto) {
      const bodyH = this.measureMultiColTextHeight(
        bodyHtml,
        innerW,
        internalCols,
        bodyFontFam,
        bodyFontPx,
        bodyLh,
        script
      );
      mediaAndBodyH = bodyH + 6;
    } else if (isPortraitOrSquare && colSpan >= 2) {
      // Portrait / square photo in >= 2 col wide slot: align strictly to 1 broadsheet col photo + (colSpan - 1) text cols!
      portraitSideWrap = true;
      imagePlacement = 'left';
      photoColumnSpan = 1;
      const singleColW = Math.max(96, Math.round((innerW - Math.max(0, colSpan - 1) * 12) / Math.max(1, colSpan)));
      const photoW = singleColW;
      const safeScale = Math.min(1.0, photoScaleFactor || 1.0);
      const naturalH = Math.round((photoW / Math.max(0.55, natRatio)) * safeScale);
      imageHeightPx = Math.max(96, Math.min(230, naturalH));
      const sideW = Math.max(100, innerW - photoW - 12);
      const sideCols = Math.max(1, colSpan - 1);
      const sideBodyH = this.measureMultiColTextHeight(
        bodyHtml,
        sideW,
        sideCols,
        bodyFontFam,
        bodyFontPx,
        bodyLh,
        script
      );
      mediaAndBodyH = Math.max(imageHeightPx + captionH + 4, sideBodyH) + 6;
    } else if (colSpan >= 3 && fullBody.length >= 680) {
      // Wide landscape story (3..5 cols) with substantial copy -> True Newspaper L-Wrap (Photo + Side + Under)
      imagePlacement = pageNum % 2 === 0 && colSpan <= 4 ? 'right' : 'left';
      photoColumnSpan = colSpan >= 5 ? 3 : colSpan === 4 ? 2 : 2;
      const sideCols = Math.max(1, internalCols - photoColumnSpan);
      const photoZoneW = Math.max(140, Math.round((innerW * photoColumnSpan) / Math.max(1, internalCols)) - 6);
      const safeScale = Math.min(1.0, photoScaleFactor || 1.0);
      const naturalH = Math.round((photoZoneW / Math.max(0.75, natRatio)) * safeScale);
      const minH = Math.min(naturalH, colSpan >= 5 ? 140 : 118);
      const maxH = colSpan >= 5 ? 255 : 225;
      imageHeightPx = Math.max(minH, Math.min(maxH, naturalH));
      const photoTotalH = imageHeightPx + captionH + 6;

      // Measure total single-column body height to compute exact L-wrap height with ZERO under-photo void
      const singleColW = Math.max(76, (innerW - Math.max(0, internalCols - 1) * 12) / Math.max(1, internalCols));
      const singleColTotalH = this.measureMultiColTextHeight(
        bodyHtml,
        singleColW,
        1,
        bodyFontFam,
        bodyFontPx,
        bodyLh,
        script
      );
      const sideCapacityH = photoTotalH * sideCols;
      const overflowH = Math.max(0, singleColTotalH - sideCapacityH);
      const underH = overflowH > 0 ? Math.ceil(overflowH / Math.max(1, internalCols)) + 6 : 0;
      mediaAndBodyH = photoTotalH + underH + 4;
    } else {
      // Standard Top-Banner / In-Column Landscape Photo + Balanced Body directly below (100% uncropped natural ratio)
      imagePlacement = 'top';
      photoColumnSpan = colSpan;
      const safeScale = Math.min(1.0, photoScaleFactor || 1.0);
      const naturalH = Math.round((innerW / Math.max(0.75, natRatio)) * safeScale);
      const minH = Math.min(naturalH, colSpan === 1 ? 76 : colSpan === 2 ? 102 : 122);
      const maxH = colSpan === 1 ? 154 : colSpan === 2 ? 195 : 225;
      imageHeightPx = Math.max(minH, Math.min(maxH, naturalH));
      const bodyH = this.measureMultiColTextHeight(
        bodyHtml,
        innerW,
        internalCols,
        bodyFontFam,
        bodyFontPx,
        bodyLh,
        script
      );
      mediaAndBodyH = imageHeightPx + captionH + 6 + bodyH + 6;
    }

    const jumpReserve = item.continuedOnPage ? 18 : 0;
    const totalH = Math.max(96, Math.ceil(12 + headlineH + subheadH + mediaAndBodyH + jumpReserve));

    return {
      heightPx: totalH,
      internalCols,
      imagePlacement,
      imageHeightPx,
      photoColumnSpan,
      headlineFontPx,
      portraitSideWrap,
    };
  }
}

/**
 * Composes the entire multi-page newspaper using TRUE Live Sequential DTP Typesetting
 * (one story at a time, live DOM `height: auto` measurement, 8-column skyline packing,
 * cross-page spillover & pullback, and bottom-flush alignment).
 */
export async function composeEditionLiveSequentialDtp(
  input: PagePlanningInput
): Promise<PagePlanningOutput> {
  // Fallback cleanly in Node/SSR environments where browser DOM is unavailable
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return PagePlanningEngine.planEditionLayout(input);
  }

  // Wait for loaded Telugu/Indic fonts (Mallanna, Ramabhadra, Anek Telugu) before HarfBuzz measurements
  try {
    if (document.fonts) {
      if (typeof document.fonts.load === 'function') {
        await Promise.race([
          Promise.all([
            document.fonts.load('400 11.2px "Mallanna"').catch(() => []),
            document.fonts.ready,
          ]),
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      } else if (document.fonts.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
      }
    }
  } catch {
    // Proceed with currently available fonts
  }

  // Step 1: Use PagePlanningEngine for editorial eligibility, category-to-page routing, ads, & locked blocks
  const basePlan = PagePlanningEngine.planEditionLayout(input);
  const grid: PageGrid = GridCalculationService.calculatePageGrid(input.template);
  const colCount = Math.max(1, grid.columnCount || 8);
  const totalPages = Math.max(1, basePlan.pages.length);
  const brandLanguage = (input.edition as any)?.language || 'en';
  const formatRule = getPaperFormatRule(input.template.format || (input.edition as any)?.paperSize || 'broadsheet');
  const scaleFactor =
    input.template.pageWidthMm > 0
      ? grid.pageWidth / input.template.pageWidthMm
      : GridCalculationService.MM_TO_PX_RATIO;
  const footerTop = grid.pageHeight - Math.max(26, grid.margins.bottom - 10) - 20;

  // Map original full NewsArticle objects by articleId so we preserve 100% of original copy
  const sourceStoryMap = new Map<string, NewsArticle>();
  for (const s of input.stories || []) {
    if (s?.articleId) sourceStoryMap.set(s.articleId, s);
  }

  // Probe natural aspect ratios of all story images in parallel (capped 700ms)
  const allImgUrls: string[] = [];
  for (const s of input.stories || []) {
    const u = resolveStoryImageUrl(s);
    if (u) allImgUrls.push(u);
  }
  for (const p of basePlan.pages) {
    for (const b of p.blocks || []) {
      if (b.imageUrl) allImgUrls.push(b.imageUrl);
    }
  }
  const imageMetaMap = await probeImagesInBrowser(allImgUrls, 700);

  // Build per-page routed editorial queues (strictly deduplicating story IDs & topic clusters across the edition!)
  const placedStoryIds = new Set<string>();
  const placedTopicTokens: string[][] = [];
  const pageQueues: LiveStoryItem[][] = [];

  for (let pIdx = 0; pIdx < totalPages; pIdx++) {
    const pg = basePlan.pages[pIdx];
    const queue: LiveStoryItem[] = [];
    const nonLockedBlocks = (pg.blocks || [])
      .filter((b) => !b.locked && !b.continuedFromPage)
      .sort((a, b) => {
        const roleRank = (r: StoryLayoutRole) =>
          r === 'LEAD' ? 0 : r === 'SECONDARY_LEAD' ? 1 : r === 'FEATURE' ? 2 : 3;
        const rr = roleRank(a.layoutRole) - roleRank(b.layoutRole);
        if (rr !== 0) return rr;
        return a.y - b.y || a.x - b.x;
      });

    for (const blk of nonLockedBlocks) {
      if (placedStoryIds.has(blk.newsId)) continue;
      const origStory = sourceStoryMap.get(blk.newsId) || ({
        articleId: blk.newsId,
        headline: blk.articleTitle,
        subheadline: blk.subheadline,
        leadParagraph: blk.leadParagraph || '',
        bodyContent: blk.bodyContent || '',
        heroImageUrl: blk.imageUrl,
        imageCaption: blk.imageCaption,
        category: (blk as any).category || 'General',
      } as NewsArticle);
      const blkTokens = extractHeadlineTopicTokens(origStory);
      if (
        blkTokens.length >= 2 &&
        placedTopicTokens.some((existing) => areStoriesSameTopicCluster(existing, blkTokens))
      ) {
        continue;
      }
      placedStoryIds.add(blk.newsId);
      if (blkTokens.length >= 2) placedTopicTokens.push(blkTokens);

      const resolvedImg = resolveStoryImageUrl(origStory, blk.imageUrl);
      queue.push({
        articleId: origStory.articleId,
        story: origStory,
        role: blk.layoutRole || 'STANDARD',
        preferredSpan: blk.columnSpan || 2,
        priority: blk.priority,
        imageUrl: resolvedImg,
        imageCaption: blk.imageCaption || (origStory as any).imageCaption,
        originalPlacement: blk,
        score: blk.priority?.calculatedScore || 50,
      });
    }
    // Front Page chief-editor rule: guarantee the Page 1 Top Lead slot showcases a strong photograph
    // ONLY by promoting genuine hard-news / political / national / breaking photo stories — NEVER glamour/cinema/viral fluff!
    if (pIdx === 0 && queue.length > 1 && !queue[0].imageUrl) {
      const photoIdx = queue.findIndex(
        (it, idx) =>
          idx > 0 &&
          Boolean(it.imageUrl) &&
          !EditionContentEligibilityService.isSoftEntertainmentOrGlamour(it.story)
      );
      if (photoIdx > 0) {
        const [promoted] = queue.splice(photoIdx, 1);
        const demoted = queue[0];
        promoted.role = 'LEAD';
        promoted.preferredSpan = Math.max(4, demoted.preferredSpan || 5);
        demoted.role = 'SECONDARY_LEAD';
        queue.unshift(promoted);
      }
    }
    pageQueues.push(queue);
  }

  // Pre-Composition Cross-Page Content Area Balancer so the final page (e.g. Page 8)
  // never starves with white space while earlier pages hold excess non-lead stories.
  if (totalPages >= 2) {
    const estItemLoad = (it: LiveStoryItem) => {
      const txtLen =
        (it.story?.headline || '').length * 2 +
        (it.story?.leadParagraph || '').length +
        (it.story?.bodyContent || '').length;
      const isIndicLoad = /[\u0900-\u0D7F]/.test(`${it.story?.headline || ''} ${it.story?.bodyContent || ''}`);
      return Math.max(240, Math.round(txtLen * (isIndicLoad ? 1.12 : 1.0)) + (it.imageUrl ? 440 : 0));
    };
    const pageTargetCap = (idx: number) => (idx === 0 ? 0.84 : idx === totalPages - 1 ? 0.96 : 1.0);
    for (let balIter = 0; balIter < 28; balIter++) {
      const ratios = pageQueues.map((q, idx) => {
        const sumLoad = q.reduce((acc, it) => acc + estItemLoad(it), 0);
        return sumLoad / pageTargetCap(idx);
      });
      let maxIdx = 0;
      let minIdx = 0;
      for (let i = 1; i < totalPages; i++) {
        if (ratios[i] > ratios[maxIdx]) maxIdx = i;
        if (ratios[i] < ratios[minIdx]) minIdx = i;
      }
      if (ratios[maxIdx] - ratios[minIdx] < 420 || pageQueues[maxIdx].length <= 5) break;
      const donorQ = pageQueues[maxIdx];
      let pickIdx = -1;
      for (let k = donorQ.length - 1; k >= 0; k--) {
        if (donorQ[k].role !== 'LEAD' && !donorQ[k].continuedFromPage) {
          pickIdx = k;
          break;
        }
      }
      if (pickIdx < 0) break;
      const [moved] = donorQ.splice(pickIdx, 1);
      pageQueues[minIdx].push(moved);
    }
  }

  // Reserve pool from unplaced unique stories so sparse pages pull REAL diverse news instead of duplicates or gaps!
  const globalReserve: LiveStoryItem[] = [];
  for (const u of basePlan.unplacedStories || []) {
    if (!u?.story?.articleId || placedStoryIds.has(u.story.articleId)) continue;
    const resTokens = extractHeadlineTopicTokens(u.story);
    if (
      resTokens.length >= 2 &&
      placedTopicTokens.some((existing) => areStoriesSameTopicCluster(existing, resTokens))
    ) {
      continue;
    }
    placedStoryIds.add(u.story.articleId);
    if (resTokens.length >= 2) placedTopicTokens.push(resTokens);
    const resolvedImg = resolveStoryImageUrl(u.story);
    globalReserve.push({
      articleId: u.story.articleId,
      story: u.story,
      role: 'STANDARD',
      preferredSpan: resolvedImg ? 2 : 1,
      imageUrl: resolvedImg,
      imageCaption: (u.story as any).imageCaption,
      score: 40,
    });
  }

  const typesetter = new LiveDomArticleTypesetter();
  const finalPages: NewspaperPage[] = [];
  const allFinalPlacements: ArticlePlacement[] = [];
  const allFinalAds: AdvertisementPlacement[] = [];
  const usedAcrossEdition = new Set<string>();
  let spilloverFromPrev: LiveStoryItem[] = [];
  let pendingContinuations: LiveStoryItem[] = [];

  try {
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const basePage = basePlan.pages[pIdx];
      const pNum = basePage.pageNumber;
      const isLastPage = pIdx === totalPages - 1;
      const startY =
        pNum === 1
          ? Math.max(
              formatRule.page1StoryStartY,
              Math.round((input.template.headerHeightMm || 42.3) * scaleFactor) + formatRule.mastheadClearanceGapPx
            )
          : Math.max(formatRule.innerPageStoryStartY, 72);
      const endY = isLastPage
        ? Math.max(startY + 240, footerTop - Math.max(58, formatRule.imprintReserveHeightPx - 8))
        : Math.max(startY + 240, footerTop - 6);

      // Keep real commercial ads & locked blocks as fixed immovable obstacles
      const pageAds = (basePage.adPlacements || []).filter((ad) => Boolean(ad.imageUrl && ad.imageUrl.trim()));
      const lockedBlocks = (basePage.blocks || []).filter((b) => Boolean(b.locked));
      allFinalAds.push(...pageAds);

      const obstacles: { x: number; y: number; width: number; height: number }[] = [
        ...pageAds.map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
        ...lockedBlocks.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
      ];

      // Initialize live 8-column skyline `colY[0..colCount-1]`
      const colY = new Array<number>(colCount).fill(startY);
      const colBoundsCache = Array.from({ length: colCount }, (_, c) =>
        GridCalculationService.calculateColumnBounds(grid, c + 1, 1)
      );

      const spanRect = (cStart0: number, span: number) => {
        const b = GridCalculationService.calculateColumnBounds(grid, cStart0 + 1, span);
        return { x: b.x, width: b.width };
      };

      // Returns exact vertical clearance before hitting footer or any fixed obstacle below `yTop`
      const getClearanceBottom = (cStart0: number, span: number, yTop: number): number => {
        const { x, width } = spanRect(cStart0, span);
        let limit = endY;
        for (const obs of obstacles) {
          if (obs.x < x + width - 3 && obs.x + obs.width > x + 3) {
            if (obs.y >= yTop - 4) {
              limit = Math.min(limit, obs.y - 4);
            } else if (obs.y + obs.height > yTop + 2) {
              // Currently overlapping obstacle -> cannot place at yTop!
              return yTop;
            }
          }
        }
        return limit;
      };

      // Advance any column whose current skyline sits inside a fixed obstacle
      const clearObstaclesAtSkyline = () => {
        for (let c = 0; c < colCount; c++) {
          const cb = colBoundsCache[c];
          let changed = true;
          while (changed) {
            changed = false;
            for (const obs of obstacles) {
              if (
                obs.x < cb.x + cb.width - 3 &&
                obs.x + obs.width > cb.x + 3 &&
                colY[c] >= obs.y - 4 &&
                colY[c] < obs.y + obs.height
              ) {
                colY[c] = Math.min(endY, Math.ceil(obs.y + obs.height + 4));
                changed = true;
              }
            }
          }
        }
      };

      // Assemble Page p's live sequential queue: Continuations -> Spillovers -> Routed Page Queue
      const activeQueue: LiveStoryItem[] = [
        ...pendingContinuations,
        ...spilloverFromPrev,
        ...pageQueues[pIdx],
      ];
      pendingContinuations = [];
      spilloverFromPrev = [];

      const pageBlocks: ArticlePlacement[] = [...lockedBlocks];
      let placementSeq = 0;

      // Helper to pull a donor story from reserve or a later over-stuffed page when open pockets remain
      const pullNextAvailableStory = (): LiveStoryItem | null => {
        if (globalReserve.length > 0) {
          return globalReserve.shift() || null;
        }
        // Pull a non-lead story ONLY from an over-populated later page (>= 7 stories) so Page 8 never starves
        let bestFutureIdx = -1;
        let bestFutureLen = 6; // Keep at least 6 stories on future pages
        for (let fIdx = pIdx + 1; fIdx < totalPages; fIdx++) {
          if (pageQueues[fIdx].length > bestFutureLen) {
            bestFutureLen = pageQueues[fIdx].length;
            bestFutureIdx = fIdx;
          }
        }
        if (bestFutureIdx >= 0) {
          const donorQ = pageQueues[bestFutureIdx];
          const pickIdx = donorQ.findIndex((it) => it.role !== 'LEAD');
          if (pickIdx >= 0) {
            return donorQ.splice(pickIdx, 1)[0];
          }
        }
        return null;
      };

      const commitBlock = (
        item: LiveStoryItem,
        cStart0: number,
        colSpan: number,
        slotY: number,
        rendered: LiveMeasuredRender,
        storyOverride?: NewsArticle,
        continuedOnPage?: number
      ) => {
        const useStory = storyOverride || item.story;
        const { x, width } = spanRect(cStart0, colSpan);
        const h = Math.round(rendered.heightPx);
        const baselineStep = grid.baselineGrid || 12;
        const rowStart = Math.max(1, Math.round((slotY - grid.margins.top) / baselineStep) + 1);
        const rowSpan = Math.max(2, Math.round(h / baselineStep));
        const mappedPhotoPlacement: ArticlePlacement['effectivePhotoPlacement'] =
          rendered.imagePlacement === 'hero'
            ? 'top'
            : rendered.imagePlacement === 'bottom'
            ? 'middle'
            : rendered.imagePlacement;
        const fallbackPriority: StoryLayoutPriority = {
          editorialPriority: 5,
          breakingStatus: false,
          articleType: item.role.toLowerCase(),
          freshnessHours: 1,
          section: String((useStory as any).category || 'General'),
          wordCount: (useStory.bodyContent || '').split(/\s+/).filter(Boolean).length,
          hasImage: Boolean(item.imageUrl && rendered.imagePlacement !== 'none'),
          publisherPriority: 5,
          calculatedScore: item.score || 50,
        };

        const placement: ArticlePlacement = {
          ...(item.originalPlacement || {}),
          placementId: `dtp-p${pNum}-${++placementSeq}-${item.articleId}`,
          editionId: input.edition.editionId,
          pageId: basePage.pageId,
          tenantId: input.edition.tenantId,
          newsId: item.articleId,
          articleTitle: useStory.headline || item.story.headline || '',
          subheadline: item.continuedFromPage ? undefined : useStory.subheadline,
          leadParagraph: item.continuedFromPage ? '' : useStory.leadParagraph || '',
          bodyContent: useStory.bodyContent || '',
          datelineText: item.originalPlacement?.datelineText,
          imageUrl: rendered.imagePlacement === 'none' ? undefined : item.imageUrl,
          imageCaption: rendered.imagePlacement === 'none' ? undefined : item.imageCaption,
          imagePlacement: rendered.imagePlacement,
          effectivePhotoPlacement: mappedPhotoPlacement,
          imageHeight: rendered.imageHeightPx > 0 ? rendered.imageHeightPx : undefined,
          photoColumnSpan: rendered.photoColumnSpan,
          effectiveInternalCols: rendered.internalCols,
          layoutRole: item.role,
          columnStart: cStart0 + 1,
          columnSpan: colSpan,
          rowStart,
          rowSpan,
          x: Math.round(x),
          y: Math.round(slotY),
          width: Math.round(width),
          height: h,
          headlineSize: rendered.headlineFontPx,
          bodyFontSize:
            item.originalPlacement?.bodyFontSize ??
            getLockedBodyTypography(
              detectIndicScript(`${useStory.headline || ''} ${useStory.bodyContent || ''}`, brandLanguage)
            ).fontSizePx,
          bodyLineHeight:
            item.originalPlacement?.bodyLineHeight ??
            getLockedBodyTypography(
              detectIndicScript(`${useStory.headline || ''} ${useStory.bodyContent || ''}`, brandLanguage)
            ).lineHeight,
          showBullets: false,
          continuedFromPage: item.continuedFromPage,
          continuedOnPage: continuedOnPage || item.continuedOnPage,
          priority: item.priority || fallbackPriority,
          locked: false,
          status: 'placed',
        };

        pageBlocks.push(placement);
        usedAcrossEdition.add(item.articleId);
        const newBottom = Math.round(slotY + h);
        for (let c = cStart0; c < cStart0 + colSpan; c++) {
          colY[c] = Math.max(colY[c], newBottom);
        }
      };

      // =========================================================================
      // MAIN LIVE SEQUENTIAL DTP LOOP (ONE STORY AT A TIME!)
      // =========================================================================
      const maxSteps = 48;
      for (let step = 0; step < maxSteps; step++) {
        clearObstaclesAtSkyline();

        // Find lowest open skyline column with >= 96px vertical clearance
        let bestCol = -1;
        let minOpenY = Infinity;
        for (let c = 0; c < colCount; c++) {
          const clr = getClearanceBottom(c, 1, colY[c]);
          if (clr - colY[c] >= 96 && colY[c] < minOpenY) {
            minOpenY = colY[c];
            bestCol = c;
          }
        }
        if (bestCol < 0) break; // Page is 100% full across all 8 columns!

        // Expand contiguous shelf around bestCol (columns within <= 14px height of minOpenY)
        let runStart = bestCol;
        let runEnd = bestCol;
        while (
          runStart > 0 &&
          colY[runStart - 1] <= minOpenY + 14 &&
          getClearanceBottom(runStart - 1, 1, Math.max(minOpenY, colY[runStart - 1])) - Math.max(minOpenY, colY[runStart - 1]) >= 96
        ) {
          runStart--;
        }
        while (
          runEnd < colCount - 1 &&
          colY[runEnd + 1] <= minOpenY + 14 &&
          getClearanceBottom(runEnd + 1, 1, Math.max(minOpenY, colY[runEnd + 1])) - Math.max(minOpenY, colY[runEnd + 1]) >= 96
        ) {
          runEnd++;
        }
        const runLen = runEnd - runStart + 1;
        const isTopOfPage = minOpenY <= startY + 24;

        // Ensure we have stories to try (pull from reserve if current page queue ran dry!)
        if (activeQueue.length === 0) {
          const pulled = pullNextAvailableStory();
          if (pulled) {
            activeQueue.push(pulled);
          } else {
            break;
          }
        }

        // Try top candidates from activeQueue to find the tightest, zero-clipping fit for this open shelf
        let placedThisStep = false;
        const scanLimit = Math.min(activeQueue.length, 8);

        let bestMatch: {
          qIdx: number;
          cStart0: number;
          colSpan: number;
          slotY: number;
          rendered: LiveMeasuredRender;
          score: number;
        } | null = null;

        for (let qi = 0; qi < scanLimit; qi++) {
          const item = activeQueue[qi];
          const spans = chooseCandidateSpans(item, Math.min(5, runLen), pNum, isTopOfPage);
          const imgMeta = item.imageUrl ? imageMetaMap.get(item.imageUrl) : undefined;

          for (const span of spans) {
            // Try placing at left edge of run (or right edge for visual variety when symmetric)
            const cStart0 = runStart;
            let slotY = colY[cStart0];
            for (let c = cStart0; c < cStart0 + span; c++) {
              if (colY[c] > slotY) slotY = colY[c];
            }
            const clearBot = getClearanceBottom(cStart0, span, slotY);
            const availH = clearBot - slotY;
            if (availH < 96) continue;

            const { width: slotW } = spanRect(cStart0, span);

            // Live DOM typeset at exact width with height: auto!
            let rendered = typesetter.typeset({
              item,
              colSpan: span,
              slotW,
              pageNum: pNum,
              brandLanguage,
              imgMeta,
            });

            // If slightly taller than availH, try compacting photo gently (84%) or stepping internalCols up
            if (rendered.heightPx > availH) {
              if (item.imageUrl) {
                const compact = typesetter.typeset({
                  item,
                  colSpan: span,
                  slotW,
                  pageNum: pNum,
                  brandLanguage,
                  imgMeta,
                  photoScaleFactor: 0.82,
                });
                if (compact.heightPx <= availH) {
                  rendered = compact;
                }
              }
            }
            if (rendered.heightPx > availH && rendered.internalCols < span) {
              const denser = typesetter.typeset({
                item,
                colSpan: span,
                slotW,
                pageNum: pNum,
                brandLanguage,
                imgMeta,
                forcedInternalCols: span,
                photoScaleFactor: 0.84,
              });
              if (denser.heightPx <= availH) {
                rendered = denser;
              }
            }

            if (rendered.heightPx <= availH) {
              // Score fit: reward editorial order, exact shelf coverage, zero outer-column chutes, and smooth alignment
              const leftover = availH - rendered.heightPx;
              let fitScore = 100 - qi * 9;
              if (qi === 0 && (item.role === 'LEAD' || item.continuedFromPage)) fitScore += 40;
              if (span === runLen) fitScore += 20; // cleanly fills whole open shelf without leaving a 1-col sliver
              // Penalize leaving an isolated 1-column vertical chute at Col 0 or Col 7
              if (cStart0 + span === runStart + runLen - 1 && runLen >= 2) fitScore -= 18;
              if (cStart0 === 0 && span === runLen) fitScore += 8;
              if (cStart0 + span === colCount) fitScore += 6;
              if (leftover <= 45) fitScore += 22; // lands right near footer / ad cleanly!
              else if (leftover >= 120) fitScore += 8; // leaves enough clean room for another real story below!
              else fitScore -= 10; // awkward 55..110px leftover sliver — prefer a slightly better span

              if (!bestMatch || fitScore > bestMatch.score) {
                bestMatch = { qIdx: qi, cStart0, colSpan: span, slotY, rendered, score: fitScore };
              }
            }
          }
          // If top-priority LEAD / Continuation found a clean fit, commit immediately!
          if (bestMatch && qi === 0 && (item.role === 'LEAD' || item.continuedFromPage)) {
            break;
          }
        }

        if (bestMatch) {
          const [picked] = activeQueue.splice(bestMatch.qIdx, 1);
          commitBlock(picked, bestMatch.cStart0, bestMatch.colSpan, bestMatch.slotY, bestMatch.rendered);
          placedThisStep = true;
        } else {
          // No queued story fit completely in this pocket — check if a long story can cleanly split across to next page
          const firstItem = activeQueue[0];
          const span = Math.min(runLen, firstItem.role === 'LEAD' ? 4 : 3);
          const cStart0 = runStart;
          let slotY = colY[cStart0];
          for (let c = cStart0; c < cStart0 + span; c++) {
            if (colY[c] > slotY) slotY = colY[c];
          }
          const availH = getClearanceBottom(cStart0, span, slotY) - slotY;
          const bodyText = ((firstItem.story.leadParagraph || '') + ' ' + (firstItem.story.bodyContent || '')).trim();

          if (
            !isLastPage &&
            !firstItem.continuedFromPage &&
            availH >= 190 &&
            bodyText.length >= 760
          ) {
            const rawSentences = bodyText
              .split(/(?<=[.!?।॥])\s+/)
              .map((s) => s.trim())
              .filter(Boolean);
            const splitRes = splitStorySentencesForContinuation(
              rawSentences,
              Math.max(260, Math.round(bodyText.length * 0.52))
            );
            const part1Body = splitRes.frontSentences.join(' ').trim();
            const part2Body = splitRes.continuationSentences.join(' ').trim();
            if (part1Body.length >= 220 && part2Body.length >= 160) {
              const part1Story: NewsArticle = {
                ...firstItem.story,
                leadParagraph: '',
                bodyContent: part1Body,
              };
              const part1Item: LiveStoryItem = {
                ...firstItem,
                story: part1Story,
                continuedOnPage: pNum + 1,
              };
              const { width: slotW } = spanRect(cStart0, span);
              const imgMeta = firstItem.imageUrl ? imageMetaMap.get(firstItem.imageUrl) : undefined;
              const part1Render = typesetter.typeset({
                item: part1Item,
                colSpan: span,
                slotW,
                pageNum: pNum,
                brandLanguage,
                imgMeta,
                photoScaleFactor: 0.86,
              });
              if (part1Render.heightPx <= availH) {
                activeQueue.shift();
                commitBlock(part1Item, cStart0, span, slotY, part1Render, part1Story, pNum + 1);
                pendingContinuations.push({
                  ...firstItem,
                  story: {
                    ...firstItem.story,
                    leadParagraph: '',
                    bodyContent: part2Body,
                  },
                  role: 'STANDARD',
                  imageUrl: undefined,
                  imageCaption: undefined,
                  continuedFromPage: pNum,
                  continuedOnPage: undefined,
                });
                placedThisStep = true;
              }
            }
          }

          if (!placedThisStep) {
            // Try pulling a short story from reserve that DOES fit this pocket before closing the pocket
            const shortIdx = globalReserve.findIndex((cand) => {
              const bLen = ((cand.story.leadParagraph || '') + ' ' + (cand.story.bodyContent || '')).length;
              return bLen <= 550;
            });
            if (shortIdx >= 0) {
              const shortItem = globalReserve.splice(shortIdx, 1)[0];
              const trySpan = Math.min(runLen, shortItem.imageUrl ? 2 : 1);
              const { width: slotW } = spanRect(cStart0, trySpan);
              const rShort = typesetter.typeset({
                item: shortItem,
                colSpan: trySpan,
                slotW,
                pageNum: pNum,
                brandLanguage,
                imgMeta: shortItem.imageUrl ? imageMetaMap.get(shortItem.imageUrl) : undefined,
                photoScaleFactor: 0.84,
              });
              if (rShort.heightPx <= availH) {
                commitBlock(shortItem, cStart0, trySpan, slotY, rShort);
                placedThisStep = true;
              } else {
                globalReserve.push(shortItem);
              }
            }
          }

          if (!placedThisStep) {
            // Close this shallow column pocket so the skyline loop inspects remaining open columns cleanly
            for (let c = runStart; c <= runEnd; c++) {
              colY[c] = endY;
            }
          }
        }
      }

      // Carry any remaining unplaced stories from Page p cleanly to Page p + 1!
      if (!isLastPage && activeQueue.length > 0) {
        spilloverFromPrev = activeQueue.filter((it) => !usedAcrossEdition.has(it.articleId));
      } else if (isLastPage && activeQueue.length > 0) {
        for (const leftover of activeQueue) {
          if (!usedAcrossEdition.has(leftover.articleId)) {
            globalReserve.push(leftover);
          }
        }
      }

      // =========================================================================
      // END-OF-PAGE BOTTOM-FLUSH DTP POLISH (HEADLINE GROWTH -> PHOTO -> FLUSH)
      // =========================================================================
      for (const blk of pageBlocks) {
        if (blk.locked) continue;
        const curBottom = blk.y + blk.height;
        let limitY = endY;
        for (const other of pageBlocks) {
          if (other === blk) continue;
          if (other.x < blk.x + blk.width - 3 && other.x + other.width > blk.x + 3 && other.y >= curBottom - 4) {
            limitY = Math.min(limitY, other.y);
          }
        }
        for (const obs of obstacles) {
          if (obs.x < blk.x + blk.width - 3 && obs.x + obs.width > blk.x + 3 && obs.y >= curBottom - 4) {
            limitY = Math.min(limitY, obs.y - 4);
          }
        }
        let gapBelow = Math.round(limitY - curBottom);
        if (gapBelow < 10 || gapBelow > 240) continue;

        // Priority 1: Safe headline growth to expand news naturally downward before touching photos/fillers
        const roleCap =
          blk.layoutRole === 'LEAD'
            ? pNum === 1
              ? 58
              : 48
            : blk.layoutRole === 'SECONDARY_LEAD'
            ? 42
            : blk.layoutRole === 'FEATURE'
            ? 34
            : blk.layoutRole === 'STANDARD'
            ? (blk.columnSpan || 1) >= 3
              ? 30
              : (blk.columnSpan || 1) === 2
              ? 27
              : 22
            : (blk.columnSpan || 1) >= 2
            ? 23
            : 19;
        const curHl = blk.headlineSize || 18;
        if (gapBelow >= 20 && curHl < roleCap) {
          const boost = Math.min(roleCap - curHl, gapBelow >= 56 ? 8 : 4);
          const estExtraH = Math.min(gapBelow, Math.round(boost * 2.2));
          blk.headlineSize = Math.round((curHl + boost) * 10) / 10;
          blk.height += estExtraH;
          gapBelow = Math.round(limitY - (blk.y + blk.height));
        }

        // Priority 2: Face-safe full-fill photo expansion (allows gentle cover growth without slicing faces)
        if (blk.imageUrl && blk.imagePlacement !== 'none' && gapBelow >= 10 && gapBelow <= 180) {
          const meta = imageMetaMap.get(blk.imageUrl);
          const natR = meta?.ratio || 1.5;
          const curImgH = blk.imageHeight || 140;
          const maxFaceSafeH = Math.min(
            (blk.columnSpan || 1) >= 3 ? 420 : 360,
            Math.round((blk.width / Math.max(0.55, natR)) * 1.28)
          );
          const addH = Math.min(gapBelow, Math.max(0, maxFaceSafeH - curImgH));
          if (addH >= 8) {
            blk.imageHeight = curImgH + addH;
            blk.height += addH;
          }
        }

        // Priority 3: Tight bottom-flush snap ONLY for small slivers (<= 24px) — never inject 165px hollow white gaps!
        const finalRem = Math.round(limitY - (blk.y + blk.height));
        if (finalRem > 0 && finalRem <= 24) {
          blk.height += finalRem;
        }
      }

      // Micro-fillers strictly capped to max 2 cm x 1 column (<= 76px x 1 col) — ZERO large/medium fillers!
      const MAX_MICRO_FILLER_H = 76;
      const pageFillers: NonNullable<NewspaperPage['fillerPlacements']> = [];
      const storyLangSample = [
        ...pageBlocks.slice(0, 8).map((b) => `${b.articleTitle || ''} ${b.bodyContent || ''}`),
        ...input.stories.slice(0, 6).map((s) => `${s.headline || ''} ${s.bodyContent || ''}`),
      ].join(' ');
      const fillerLang: 'te' | 'en' =
        /[\u0C00-\u0C7F]/.test(storyLangSample) || brandLanguage.toLowerCase().startsWith('te')
          ? 'te'
          : 'en';
      const usedFillerIds = new Set<string>();
      const allOccupied = [
        ...pageBlocks.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
        ...pageAds.map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
      ];
      const safePaperTitle = (input.brandName || input.edition.brandName || 'Samhitha Publications').trim();
      for (let c = 0; c < colCount; c++) {
        if (pageFillers.length >= 2) break;
        const cb = colBoundsCache[c];
        const occY: [number, number][] = [];
        for (const r of allOccupied) {
          if (r.x < cb.x + cb.width - 3 && r.x + r.width > cb.x + 3) {
            occY.push([Math.max(startY, r.y), Math.min(endY, r.y + r.height)]);
          }
        }
        occY.sort((a, b) => a[0] - b[0]);
        let cursor = startY;
        const microGaps: { top: number; bot: number }[] = [];
        for (const [oTop, oBot] of occY) {
          const gH = Math.round(oTop - cursor);
          if (gH >= 48 && gH <= 84) microGaps.push({ top: Math.round(cursor), bot: Math.round(oTop) });
          if (oBot > cursor) cursor = oBot;
        }
        const tailH = Math.round(endY - cursor);
        if (tailH >= 48 && tailH <= 84) microGaps.push({ top: Math.round(cursor), bot: Math.round(endY) });

        for (const mg of microGaps) {
          if (pageFillers.length >= 2) break;
          const fh = Math.min(MAX_MICRO_FILLER_H, mg.bot - mg.top);
          const fb = spanRect(c, 1);
          const picked = EditorialFillerService.pickFillerForSlot({
            widthCols: 1,
            availHeightPx: fh,
            language: fillerLang,
            brandName: safePaperTitle,
            usedIds: usedFillerIds,
            seed: pIdx * 3 + pageFillers.length,
            allowedKinds: ['quote', 'neeti', 'almanac'],
          });
          if (!picked) continue;
          const accentHex = picked.kind === 'quote' ? '#0f172a' : picked.kind === 'neeti' ? '#1e3a8a' : '#334155';
          const bgHex = picked.kind === 'neeti' ? '#f8fafc' : '#ffffff';
          pageFillers.push({
            fillerId: `filler-${input.edition.editionId}-p${pNum}-${pageFillers.length + 1}`,
            pageId: basePage.pageId,
            editionId: input.edition.editionId,
            kind: picked.kind,
            title: picked.title,
            body: picked.shortBody || picked.body,
            attribution: fh >= 70 ? picked.attribution : undefined,
            columnStart: c + 1,
            columnSpan: 1,
            x: fb.x,
            y: mg.top,
            width: fb.width,
            height: fh,
            accentHex,
            bgHex,
            paperName: safePaperTitle,
          });
        }
      }

      // Evaluate page balance diagnostics
      const diagnostics = PageBalanceService.evaluatePage(grid, pageBlocks, pageAds, pageFillers);
      finalPages.push({
        ...basePage,
        blocks: pageBlocks,
        adPlacements: pageAds,
        fillerPlacements: pageFillers,
        occupiedArea: diagnostics.occupiedAreaPercent,
        diagnostics,
      });
      allFinalPlacements.push(...pageBlocks);
    }
  } finally {
    typesetter.dispose();
  }

  // Enrich all live-typeset pages with two-tone headline splits, fonts, daily styling, and localized labels
  const dtpPublisherKey = input.edition?.brandId || input.edition?.tenantId;
  const preFlushEnrichedPages = enrichPagePlacementTypography(
    finalPages,
    grid,
    brandLanguage,
    input.edition?.publicationDate,
    dtpPublisherKey
  );

  // Automatic background step: expand short trailing stories above bottom gaps via server
  // strictly preserving source facts (fails open cleanly into deterministic bottom-flush solver)
  const serverFitRes = await autoExpandTrailingStoriesViaServer({
    pages: preFlushEnrichedPages,
    grid,
    brandLanguage,
    paperFormat: input.template.format || (input.edition as any)?.paperSize || 'broadsheet',
    headerHeightMm: input.template.headerHeightMm,
    maxStories: 6,
  });

  // Unified Bottom-Flush Convergence Stage (Stages 1..4: spare stories -> content growth -> stack distribute -> exact-fit boxes)
  const reserveArticlesForFlush = (input.stories || []).filter(
    (s) => s?.articleId && !usedAcrossEdition.has(s.articleId)
  );
  const customBoxSeeds = EditorialFillerService.getPool(
    String(brandLanguage).toLowerCase().startsWith('te') ? 'te' : 'en'
  ).map((it) => ({
    id: it.id,
    kind: it.kind,
    title: it.title,
    body: it.body,
    attribution: it.attribution || '',
    accentHex: it.kind === 'promo' ? '#991b1b' : '#0f172a',
    bgHex: it.kind === 'neeti' || it.kind === 'almanac' ? '#f8fafc' : '#ffffff',
  }));

  const flushResult = enforceEditionBottomFlush({
    pages: serverFitRes.pages,
    grid,
    brandName: input.brandName || input.edition.brandName || 'Daily Press Dispatch',
    brandLanguage,
    paperFormat: input.template.format || (input.edition as any)?.paperSize || 'broadsheet',
    headerHeightMm: input.template.headerHeightMm,
    reserveStories: reserveArticlesForFlush,
    customFillerPool: customBoxSeeds,
    maxIterations: 6,
  });

  // Track any newly pulled stories & re-enrich typography cleanly
  for (const pulledId of flushResult.pulledStoryIds) {
    usedAcrossEdition.add(pulledId);
  }
  const enrichedPages = flushResult.pulledStoryIds.length > 0
    ? enrichPagePlacementTypography(
        flushResult.pages,
        grid,
        brandLanguage,
        input.edition?.publicationDate,
        dtpPublisherKey
      )
    : flushResult.pages;
  const enrichedPlacements: ArticlePlacement[] = enrichedPages.flatMap((p) => p.blocks || []);

  // Re-evaluate final page diagnostics including exact per-column bottom-flush status
  for (const pg of enrichedPages) {
    pg.diagnostics = PageBalanceService.evaluatePage(
      grid,
      pg.blocks || [],
      pg.adPlacements || [],
      pg.fillerPlacements || [],
      {
        pageNumber: pg.pageNumber,
        totalPages: enrichedPages.length,
        paperFormat: input.template.format || (input.edition as any)?.paperSize || 'broadsheet',
        headerHeightMm: input.template.headerHeightMm,
      }
    );
    pg.occupiedArea = pg.diagnostics.occupiedAreaPercent;
  }

  // Recompute unplaced stories list accurately
  const unplacedStories = (input.stories || [])
    .filter((s) => s?.articleId && !usedAcrossEdition.has(s.articleId))
    .map((story) => ({
      story,
      reason: `Reserved in edition pool after live sequential DTP filled all ${totalPages} pages cleanly.`,
    }));

  return {
    pages: enrichedPages,
    placements: enrichedPlacements,
    adPlacements: allFinalAds,
    unplacedStories,
    summary: {
      ...basePlan.summary,
      totalPages: enrichedPages.length,
      placedCount: enrichedPlacements.length,
      unplacedCount: unplacedStories.length,
    },
  };
}
