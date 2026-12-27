/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Real Browser DOM Layout Measurement Engine
 *
 * Eliminates blind TypeScript character-count height estimation by measuring
 * actual rendered Telugu / Indic / Latin typography (with loaded WebFonts such
 * as Mallanna, Ramabhadra, Anek Telugu, Noto Serif Telugu) in a single fast
 * offscreen DOM sandbox before the 2D skyline planner places articles.
 */

import { NewsArticle } from '../types/news';
import { PageGrid } from '../types/edition';
import {
  detectIndicScript,
  getBodyFontForScript,
  hyphenateTextForJustify,
  mergeLeadAndBodyWithoutDuplication,
} from '../utils/newspaperTypographyEngine';
import { getLockedBodyTypography } from '../config/newspaperDesignStandards';

export interface DomMeasuredSpanHeight {
  columnSpan: number;
  widthPx: number;
  internalCols: number;
  headlineHeightPx: number;
  subheadlineHeightPx: number;
  bulletsHeightPx: number;
  bodyHeightPx: number;
  totalTextOnlyHeightPx: number;
}

export interface DomStoryMeasurement {
  articleId: string;
  spans: Record<number, DomMeasuredSpanHeight>;
  naturalImageWidth?: number;
  naturalImageHeight?: number;
  naturalAspectRatio?: number;
}

export type DomMeasuredMetricsMap = Record<string, DomStoryMeasurement>;

function resolveStoryImageUrl(story: NewsArticle): string {
  const candidates = [
    (story as any).heroImageUrl,
    (story as any).coverImageUrl,
    (story as any).imageUrl,
    (story as any).thumbnailUrl,
    Array.isArray((story as any).mediaUrls) ? (story as any).mediaUrls[0] : undefined,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 4) return c.trim();
  }
  return '';
}

function escapeDomText(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatParagraphsForMeasurement(
  rawText: string,
  hasDateline: boolean,
  script = 'en'
): string {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  const datelineLabel = script === 'te' ? 'న్యూస్ డెస్క్:' : 'News Desk:';
  const datelinePrefix = hasDateline
    ? `<span style="font-weight:600;margin-right:4px;">${datelineLabel}</span>`
    : '';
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
      const esc = escapeDomText(hyphenateTextForJustify(p));
      if (idx === 0) return `${datelinePrefix}${esc}`;
      return `<span style="display:block;text-indent:1.15em;margin-top:2.5px;">${esc}</span>`;
    })
    .join('');
}

function resolveHeadlineFontPx(columnSpan: number, isLead: boolean): number {
  if (isLead) return columnSpan >= 5 ? 38 : 33;
  if (columnSpan >= 4) return 28;
  if (columnSpan === 3) return 26.5;
  if (columnSpan === 2) return 23.5;
  return 19;
}

function resolveInternalColsForSpan(columnSpan: number, widthPx: number, bodyLen: number): number {
  const minColsForMeasure = columnSpan >= 2 ? Math.max(1, Math.ceil((widthPx - 16) / 285)) : 1;
  if (columnSpan <= 1) return 1;
  if (columnSpan === 2 && bodyLen < 230 && widthPx <= 295) return 1;
  if (columnSpan === 3 && bodyLen < 520 && widthPx <= 560) return 2;
  if (columnSpan === 4 && bodyLen < 760) return Math.max(minColsForMeasure, 3);
  if (bodyLen < 260) return Math.min(columnSpan, Math.max(minColsForMeasure, 2));
  return Math.max(minColsForMeasure, columnSpan);
}

/**
 * Probes natural aspect ratios of already-cached or fast-loading story photos
 * in parallel with a strict timeout ceiling so PDF planning never stalls.
 */
async function probeImageAspectRatios(
  stories: NewsArticle[],
  timeoutMs = 700
): Promise<Map<string, { w: number; h: number; ratio: number }>> {
  const result = new Map<string, { w: number; h: number; ratio: number }>();
  if (typeof window === 'undefined' || typeof Image === 'undefined') return result;

  const uniqueUrls = new Set<string>();
  for (const s of stories) {
    const url = resolveStoryImageUrl(s);
    if (url && !url.startsWith('blob:')) uniqueUrls.add(url);
  }
  if (uniqueUrls.size === 0) return result;

  const probes = Array.from(uniqueUrls)
    .slice(0, 48)
    .map(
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
                result.set(url, {
                  w: img.naturalWidth,
                  h: img.naturalHeight,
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
              result.set(url, {
                w: img.naturalWidth,
                h: img.naturalHeight,
                ratio: img.naturalWidth / img.naturalHeight,
              });
              done();
            }
          } catch {
            window.clearTimeout(timer);
            done();
          }
        })
    );

  await Promise.all(probes);
  return result;
}

/**
 * Measures real rendered pixel heights of every story across candidate broadsheet
 * column spans (1..5) using the actual browser font engine (Chrome / HarfBuzz).
 * Safe no-op (returns {}) when invoked in Node/SSR without DOM.
 */
export async function measureStoriesInBrowserDom(
  stories: NewsArticle[],
  grid: PageGrid,
  brandLanguage = 'en'
): Promise<DomMeasuredMetricsMap> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
    return {};
  }
  if (!Array.isArray(stories) || stories.length === 0) {
    return {};
  }

  // Wait for Telugu/Indic web fonts (Mallanna, Ramabhadra, Anek Telugu) to finish loading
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
    // Continue with current fonts if FontFaceSet check fails
  }

  // Probe real image aspect ratios concurrently (bounded 650ms)
  const imageMetricsPromise = probeImageAspectRatios(stories, 650);

  const metricsMap: DomMeasuredMetricsMap = {};
  const maxSpan = Math.min(5, Math.max(1, grid.columnCount || 8));
  const candidateSpans: number[] = [];
  for (let s = 1; s <= maxSpan; s++) candidateSpans.push(s);

  const spanWidths = new Map<number, number>();
  for (const s of candidateSpans) {
    const w = Math.round(s * grid.columnWidth + Math.max(0, s - 1) * grid.gutterWidth);
    spanWidths.set(s, Math.max(96, w));
  }

  const sandbox = document.createElement('div');
  sandbox.setAttribute('aria-hidden', 'true');
  sandbox.style.cssText =
    'position:fixed;left:-12000px;top:0;width:1600px;visibility:hidden;pointer-events:none;z-index:-1;contain:layout style;';
  document.body.appendChild(sandbox);

  const measureBodyMultiColHeight = (
    hostEl: HTMLDivElement,
    bodyHtml: string,
    innerW: number,
    internalCols: number,
    fontFamily: string,
    fontSizePx: number,
    lineHeight: number,
    scriptCode: string
  ): number => {
    const colGap = 12;
    const singleColW = Math.max(68, (innerW - Math.max(0, internalCols - 1) * colGap) / internalCols);
    // Measure exact single-column rendered height of the formatted paragraphs, then divide across
    // balanced columns with real line-snapping (matches Chromium's column-fill: balance accurately & 10x faster!)
    hostEl.style.cssText = [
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
      'box-sizing:border-box',
      'padding:0',
      'margin:0',
    ].join(';');
    hostEl.lang = scriptCode;
    hostEl.innerHTML = bodyHtml;

    const singleHeight = Math.max(fontSizePx * lineHeight * 2, hostEl.scrollHeight);
    if (internalCols <= 1) {
      return Math.ceil(singleHeight);
    }

    const lineStepPx = fontSizePx * lineHeight;
    const totalRenderedLines = Math.max(1, Math.ceil(singleHeight / lineStepPx));
    const linesPerCol = Math.ceil(totalRenderedLines / internalCols);
    // Add 1 small vertical cushion (+4px) for paragraph indent / balance variance across columns
    return Math.ceil(linesPerCol * lineStepPx + 4);
  };

  try {
    const hlBox = document.createElement('div');
    const subBox = document.createElement('div');
    const bodyBox = document.createElement('div');
    sandbox.appendChild(hlBox);
    sandbox.appendChild(subBox);
    sandbox.appendChild(bodyBox);

    const imageRatios = await imageMetricsPromise;

    for (const story of stories) {
      if (!story || !story.articleId) continue;
      const headline = (story.headline || '').trim();
      const subheadline = (story.subheadline || '').trim();
      const script = detectIndicScript(
        `${headline} ${story.leadParagraph || ''} ${story.bodyContent || ''}`,
        brandLanguage
      );
      const isIndic = script !== 'en';
      const lockedTypo = getLockedBodyTypography(script);
      const bodyFontFam = getBodyFontForScript(script);
      const bodyFontPx = lockedTypo.fontSizePx;
      const bodyLh = lockedTypo.lineHeight;
      const hlFontFam = isIndic
        ? "'Ramabhadra', 'Anek Telugu', 'Noto Serif Telugu', sans-serif"
        : "'Playfair Display', Georgia, serif";

      const merged = mergeLeadAndBodyWithoutDuplication(story.leadParagraph, story.bodyContent, script);
      const fullBody = merged.mergedText;
      const hasInlineDateline = /^[^:]{2,34}:/.test(fullBody);
      const bodyHtml = formatParagraphsForMeasurement(fullBody, !hasInlineDateline, script);
      const bulletList = Array.isArray((story as any).bulletPoints) ? (story as any).bulletPoints : [];
      const bulletsHeightPx = bulletList.length > 0 ? Math.min(62, bulletList.length * 16 + 10) : 0;

      const spans: Record<number, DomMeasuredSpanHeight> = {};
      for (const span of candidateSpans) {
        const widthPx = spanWidths.get(span) || 150;
        const innerW = Math.max(76, widthPx - 16);
        const internalCols = resolveInternalColsForSpan(span, widthPx, fullBody.length);
        const hlPx = resolveHeadlineFontPx(span, span >= 4);
        const hlLh = isIndic ? 1.28 : 1.15;

        // Measure actual wrapped headline height
        hlBox.style.cssText = [
          `width:${innerW}px`,
          `font-family:${hlFontFam}`,
          `font-size:${hlPx}px`,
          `line-height:${hlLh}`,
          `font-weight:${isIndic ? 400 : 700}`,
          'font-synthesis:none',
          `word-spacing:${isIndic ? '0.12em' : 'normal'}`,
          'overflow-wrap:break-word',
          'padding:2px 0 4px 0',
        ].join(';');
        hlBox.textContent = headline;
        const rawHlH = Math.ceil(hlBox.scrollHeight);
        // Clamp extreme headline wrap to match Chromium's single-line auto-fit shrink (max 2 lines for >=2 cols, 3 lines for 1 col)
        const maxHlLines = span === 1 ? 3 : 2;
        const maxHlH = Math.ceil(maxHlLines * hlPx * hlLh + 10);
        const headlineHeightPx = Math.max(Math.ceil(hlPx * hlLh + 6), Math.min(maxHlH, rawHlH + 4));

        // Measure actual subheadline height
        let subheadlineHeightPx = 0;
        if (subheadline) {
          const subPx = isIndic ? 10.3 : 10;
          subBox.style.cssText = [
            `width:${innerW}px`,
            `font-family:${bodyFontFam}`,
            `font-size:${subPx}px`,
            `line-height:${isIndic ? 1.34 : 1.24}`,
            'font-weight:400',
            'margin:0 0 4px 0',
          ].join(';');
          subBox.textContent = subheadline;
          subheadlineHeightPx = Math.min(54, Math.max(18, Math.ceil(subBox.scrollHeight) + 5));
        }

        // Measure actual Telugu/Latin multi-column body height
        const bodyHeightPx = measureBodyMultiColHeight(
          bodyBox,
          bodyHtml,
          innerW,
          internalCols,
          bodyFontFam,
          bodyFontPx,
          bodyLh,
          script
        );

        const totalTextOnlyHeightPx = Math.ceil(12 + headlineHeightPx + subheadlineHeightPx + bodyHeightPx);
        spans[span] = {
          columnSpan: span,
          widthPx,
          internalCols,
          headlineHeightPx,
          subheadlineHeightPx,
          bulletsHeightPx,
          bodyHeightPx,
          totalTextOnlyHeightPx,
        };
      }

      const imgUrl = resolveStoryImageUrl(story);
      const imgMeta = imgUrl ? imageRatios.get(imgUrl) : undefined;
      metricsMap[story.articleId] = {
        articleId: story.articleId,
        spans,
        naturalImageWidth: imgMeta?.w,
        naturalImageHeight: imgMeta?.h,
        naturalAspectRatio: imgMeta?.ratio,
      };
    }
  } finally {
    if (sandbox.parentNode) {
      sandbox.parentNode.removeChild(sandbox);
    }
  }

  return metricsMap;
}
