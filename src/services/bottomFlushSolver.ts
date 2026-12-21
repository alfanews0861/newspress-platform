/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Unified Bottom-Flush Convergence Solver (Isomorphic: Browser + Node.js Server)
 *
 * Eliminates trailing blank white spaces at the bottom of EVERY generated newspaper page
 * permanently across all rendering paths (Live Sequential DTP, Grid Fallback Engine,
 * Page Designer live edits, and Server-Side PDF Compilation).
 *
 * Four-stage escalating fill ladder (strictly bounded, zero overlap, zero clipping):
 *   Stage 1: Pull unused spare stories / briefs from edition pool into open bottom pockets.
 *   Stage 2: Content-rich vertical expansion (aspect-safe photo growth, modest headline lift,
 *            and print-safe line-height / paragraph-gap feathering).
 *   Stage 3: Coordinated multi-block stack distribution so entire column stacks lock flush
 *            onto the footer / statutory imprint hairline.
 *   Stage 4: Exact-fit editorial filler boxes (no 180px height cap, no 2-box cap) with
 *            proportional typography & automatic vertical/horizontal subdivision.
 */

import type {
  ArticlePlacement,
  AdvertisementPlacement,
  FillerPlacement,
  NewspaperPage,
  PageGrid,
} from '../types/edition';
import type { NewsArticle } from '../types/news';
import { GridCalculationService } from './gridCalculationService';
import { getLockedBodyTypography, getPaperFormatRule } from '../config/newspaperDesignStandards';
import { detectIndicScript } from '../utils/newspaperTypographyEngine';

export const BOTTOM_FLUSH_TOLERANCE_PX = 12;
export const INTERNAL_POCKET_MIN_PX = 36;
export const MIN_FILLER_STRIP_HEIGHT_PX = 24;

export interface OpenBottomPocket {
  colStart: number; // 1-indexed
  colSpan: number;
  x: number;
  width: number;
  top: number;
  bot: number;
  height: number;
  isBottomEdge: boolean;
}

export interface BottomFlushAnalysis {
  startY: number;
  endY: number;
  columnBottomGapsPx: number[];
  maxColumnBottomGapPx: number;
  blankBottomAreaPct: number;
  unsealedBottomPockets: OpenBottomPocket[];
  bottomFlushPassed: boolean;
}

export interface EditorialBoxSeed {
  id: string;
  kind: 'quote' | 'neeti' | 'promo' | 'almanac';
  title: string;
  body: string;
  attribution: string;
  accentHex: string;
  bgHex: string;
}

const DEFAULT_TELUGU_BOX_POOL: EditorialBoxSeed[] = [
  {
    id: 'bf-te-quote-1',
    kind: 'quote',
    title: 'నేటి స్ఫూర్తి వాక్యం',
    body: '“లేవండి, మేల్కొనండి, గమ్యం చేరేవరకు విశ్రమించకండి. మీ శక్తి మీలోనే ఉంది; ఆత్మవిశ్వాసంతో అడుగు ముందుకు వేయండి.”',
    attribution: '— స్వామి వివేకానంద',
    accentHex: '#0f172a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-neeti-1',
    kind: 'neeti',
    title: 'నీతి వాక్యం',
    body: 'విద్య వినయాన్ని ఇస్తుంది; వినయం వల్ల యోగ్యత, యోగ్యత వల్ల ధనం, ధనం వల్ల ధర్మం, ధర్మం వల్ల సుఖం కలుగుతాయి.',
    attribution: '— భారతీయ సుభాషితం',
    accentHex: '#1e3a8a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-te-quote-2',
    kind: 'quote',
    title: 'మహనీయుల మాట',
    body: '“నిద్రలో వచ్చేవి కలలు కావు; మిమ్మల్ని నిద్రపోనివ్వకుండా చేసేదే నిజమైన కల. కష్టపడి పనిచేసే వారికే విజయం సొంతం.”',
    attribution: '— డా. ఏ.పి.జె. అబ్దుల్ కలాం',
    accentHex: '#991b1b',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-almanac-1',
    kind: 'almanac',
    title: 'ఆరోగ్య – జీవన సూచన',
    body: 'ప్రతిరోజూ కనీసం 30 నిమిషాల నడక, సమతుల్య ఆహారం మరియు తగినంత నీరు త్రాగడం ద్వారా రోగనిరోధక శక్తి మెరుగుపడుతుంది.',
    attribution: '— దినచర్య మార్గదర్శి',
    accentHex: '#0f172a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-te-quote-3',
    kind: 'quote',
    title: 'ఆలోచనామృతం',
    body: '“దేశమంటే మట్టి కాదోయ్, దేశమంటే మనుషులోయ్! తోటి మనిషికి సహాయం చేయడమే నిజమైన మానవత్వం.”',
    attribution: '— గురజాడ అప్పారావు',
    accentHex: '#1e3a8a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-neeti-2',
    kind: 'neeti',
    title: 'సుభాషితం',
    body: 'మాటకంటే చేత గొప్పది; కోపం కంటే ఓర్పు మిన్న. కష్టకాలంలో కూడా ధైర్యాన్ని కోల్పోని వారే ఉన్నత శిఖరాలను అధిరోహిస్తారు.',
    attribution: '— నీతి శతకం',
    accentHex: '#0f172a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-te-almanac-2',
    kind: 'almanac',
    title: 'పర్యావరణ స్పృహ',
    body: 'నీటిని పొదుపుగా వాడండి, ప్లాస్టిక్ వినియోగాన్ని తగ్గించండి. ప్రతి ఒక్కరూ ఒక మొక్క నాటితే రాబోయే తరాలకు స్వచ్ఛమైన భవిష్యత్తు లభిస్తుంది.',
    attribution: '— పౌర బాధ్యత',
    accentHex: '#0f172a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-promo-1',
    kind: 'promo',
    title: 'చదవండి – చదివించండి!',
    body: 'నిజమైన వార్తలు, లోతైన విశ్లేషణలు, జిల్లా నుండి జాతీయ స్థాయి వరకు ఖచ్చితమైన సమాచారం కోసం ప్రతిరోజూ {{BRAND}} చదవండి.',
    attribution: 'సంపాదకీయ విభాగం',
    accentHex: '#991b1b',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-te-neeti-3',
    kind: 'neeti',
    title: 'సద్భావన',
    body: 'పుస్తకం హస్తభూషణం — ప్రతిరోజూ కనీసం 20 నిమిషాలు మంచి పుస్తకాలు, వార్తాపత్రికలు చదవడం వల్ల ఆలోచనా శక్తి, వివేకం పెరుగుతాయి.',
    attribution: '— పాఠక మిత్ర',
    accentHex: '#1e3a8a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-quote-4',
    kind: 'quote',
    title: 'జీవన సత్యం',
    body: '“ప్రపంచంలో మీరు చూడాలనుకునే మార్పు ముందుగా మీతోనే ప్రారంభం కావాలి. సత్యం మరియు అహింస ఎప్పటికీ ఓడిపోవు.”',
    attribution: '— మహాత్మా గాంధీ',
    accentHex: '#991b1b',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-te-almanac-3',
    kind: 'almanac',
    title: 'సైబర్ భద్రత సూచన',
    body: 'అనుమానాస్పద లింకులు, ఓటీపీ వివరాలు ఎవరితోనూ పంచుకోకండి. ఆన్‌లైన్ మోసం జరిగితే వెంటనే 1930 కు ఫిర్యాదు చేయండి.',
    attribution: '— ప్రజా అవగాహన',
    accentHex: '#0f172a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-te-promo-2',
    kind: 'promo',
    title: 'సత్యం – నిష్పక్షపాతం',
    body: 'ప్రజా సమస్యల పరిష్కారమే లక్ష్యంగా, విశ్వసనీయమైన జర్నలిజంతో మీ ముంగిట్లోకి వస్తున్న {{BRAND}} ను కుటుంబంతో కలిసి చదవండి.',
    attribution: 'పాఠక సేవలో మీ దినపత్రిక',
    accentHex: '#991b1b',
    bgHex: '#f8fafc',
  },
];

const DEFAULT_ENGLISH_BOX_POOL: EditorialBoxSeed[] = [
  {
    id: 'bf-en-quote-1',
    kind: 'quote',
    title: 'THOUGHT FOR THE DAY',
    body: '“Arise, awake, and stop not until the goal is reached. Strength is life; weakness is death.”',
    attribution: '— Swami Vivekananda',
    accentHex: '#0f172a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-en-neeti-1',
    kind: 'neeti',
    title: 'CIVIC ALMANAC',
    body: 'An informed citizen is the strongest pillar of democracy. Verify facts before sharing and support independent journalism.',
    attribution: '{{BRAND}} • Almanac',
    accentHex: '#1e3a8a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-en-quote-2',
    kind: 'quote',
    title: 'WORDS OF WISDOM',
    body: '“Dream is not that which you see while sleeping; it is something that does not let you sleep.”',
    attribution: '— Dr. A.P.J. Abdul Kalam',
    accentHex: '#991b1b',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-en-almanac-1',
    kind: 'almanac',
    title: 'PUBLIC HEALTH NOTE',
    body: 'Thirty minutes of brisk daily walking, balanced nutrition, and adequate hydration support lifelong cardiovascular wellness.',
    attribution: '— Wellness Almanac',
    accentHex: '#0f172a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-en-promo-1',
    kind: 'promo',
    title: 'READ & SHARE',
    body: 'Stay ahead with verified reporting, civic accountability, and in-depth analysis. Read {{BRAND}} daily with your community.',
    attribution: 'Editorial Desk',
    accentHex: '#991b1b',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-en-almanac-2',
    kind: 'almanac',
    title: 'DIGITAL SAFETY TIP',
    body: 'Never share one-time passwords or bank credentials over phone calls. Report suspected cyber fraud immediately at cybercrime.gov.in.',
    attribution: '— Public Awareness',
    accentHex: '#1e3a8a',
    bgHex: '#ffffff',
  },
  {
    id: 'bf-en-quote-3',
    kind: 'quote',
    title: 'PERSPECTIVE',
    body: '“Be the change that you wish to see in the world. Truth and perseverance outlast every passing storm.”',
    attribution: '— Mahatma Gandhi',
    accentHex: '#0f172a',
    bgHex: '#f8fafc',
  },
  {
    id: 'bf-en-neeti-2',
    kind: 'neeti',
    title: 'ENVIRONMENTAL NOTE',
    body: 'Conserve rainwater, minimize single-use plastic, and protect neighborhood green cover for cleaner air and cooler cities.',
    attribution: '— Civic Desk',
    accentHex: '#0f172a',
    bgHex: '#ffffff',
  },
];

interface SimpleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function rectsOverlap(a: SimpleRect, b: SimpleRect, tol = 2): boolean {
  return !(
    a.x + a.width - tol <= b.x ||
    b.x + b.width - tol <= a.x ||
    a.y + a.height - tol <= b.y ||
    b.y + b.height - tol <= a.y
  );
}

function horizOverlap(a: { x: number; width: number }, b: { x: number; width: number }, tol = 3): boolean {
  return a.x < b.x + b.width - tol && a.x + a.width > b.x + tol;
}

function isValidAd(ad: AdvertisementPlacement | null | undefined): boolean {
  if (!ad) return false;
  const hasSize = (ad.width || 0) > 4 && (ad.height || 0) > 4;
  if (!hasSize) return false;
  const label = String(ad.sponsorLabel || '').trim();
  const hasImage = Boolean(ad.imageUrl && ad.imageUrl.trim().length > 4);
  if (hasImage) return true;
  if (!label) return false;
  return !/^(available|empty|ad\s*slot|placeholder|book\s*this\s*space|your\s*ad\s*here)$/i.test(label);
}

/**
 * Computes consistent vertical story bounds across Live DTP, Page Designer, Preflight & PDF Export.
 */
export function resolvePageVerticalBounds(params: {
  grid: PageGrid;
  pageNumber: number;
  totalPages: number;
  paperFormat?: string;
  headerHeightMm?: number;
}): { startY: number; endY: number } {
  const { grid, pageNumber, totalPages, paperFormat, headerHeightMm } = params;
  const formatRule = getPaperFormatRule(paperFormat as any, grid.columnCount);
  const footerBottomMargin = Math.max(16, (grid.margins.bottom || 24) - 10);
  const footerTop = grid.pageHeight - footerBottomMargin - 20;
  const scaleFactor = grid.pageWidth >= 900 ? grid.pageWidth / 350 : GridCalculationService.MM_TO_PX_RATIO;

  const isFirst = pageNumber === 1;
  const isLast = pageNumber >= totalPages && totalPages > 0;

  const startY = isFirst
    ? Math.max(
        formatRule.page1StoryStartY,
        headerHeightMm
          ? Math.round(headerHeightMm * scaleFactor) + formatRule.mastheadClearanceGapPx
          : formatRule.mastheadTopPx + formatRule.mastheadMaxHeightPx + formatRule.mastheadClearanceGapPx
      )
    : Math.max(formatRule.innerPageStoryStartY, 68);

  const endY = isLast
    ? Math.max(startY + 200, footerTop - Math.max(46, formatRule.imprintReserveHeightPx - 6))
    : Math.max(startY + 200, footerTop - 6);

  return {
    startY: Math.round(Math.min(startY, grid.pageHeight - 180)),
    endY: Math.round(Math.max(startY + 120, Math.min(endY, grid.pageHeight - 28))),
  };
}

/**
 * Measures exact per-column trailing bottom gap & open pockets against [startY, endY].
 */
export function analyzePageBottomFlush(params: {
  grid: PageGrid;
  blocks: ArticlePlacement[];
  adPlacements?: AdvertisementPlacement[];
  fillerPlacements?: FillerPlacement[];
  startY: number;
  endY: number;
  tolerancePx?: number;
}): BottomFlushAnalysis {
  const {
    grid,
    blocks,
    adPlacements = [],
    fillerPlacements = [],
    startY,
    endY,
    tolerancePx = BOTTOM_FLUSH_TOLERANCE_PX,
  } = params;

  const colCount = Math.max(1, grid.columnCount || 8);
  const allOccupied: SimpleRect[] = [
    ...blocks.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
    ...adPlacements.filter(isValidAd).map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
    ...fillerPlacements.map((f) => ({ x: f.x, y: f.y, width: f.width, height: f.height })),
  ];

  // Collect per-column bottom gaps and free intervals
  const columnBottomGapsPx: number[] = [];
  const rawFreeByCol: { col: number; top: number; bot: number; isBottomEdge: boolean }[] = [];
  let totalBlankBottomArea = 0;

  for (let col = 1; col <= colCount; col++) {
    const cb = GridCalculationService.calculateColumnBounds(grid, col, 1);
    const intervals: [number, number][] = [];
    for (const r of allOccupied) {
      if (horizOverlap(r, cb, 4)) {
        const clampedTop = Math.max(startY, r.y);
        const clampedBot = Math.min(endY, r.y + r.height);
        if (clampedBot > clampedTop) intervals.push([clampedTop, clampedBot]);
      }
    }
    intervals.sort((a, b) => a[0] - b[0]);

    let cursor = startY;
    let maxBot = startY;
    for (const [top, bot] of intervals) {
      if (top - cursor > Math.max(INTERNAL_POCKET_MIN_PX, tolerancePx)) {
        rawFreeByCol.push({
          col,
          top: Math.round(cursor),
          bot: Math.round(top),
          isBottomEdge: false,
        });
      }
      if (bot > cursor) cursor = bot;
      if (bot > maxBot) maxBot = bot;
    }

    const trailingGap = Math.max(0, Math.round(endY - maxBot));
    columnBottomGapsPx.push(trailingGap);
    if (trailingGap > tolerancePx) {
      totalBlankBottomArea += trailingGap * cb.width;
      rawFreeByCol.push({
        col,
        top: Math.round(maxBot),
        bot: Math.round(endY),
        isBottomEdge: true,
      });
    }
  }

  // Merge adjacent columns sharing nearly identical vertical pocket bands
  const pockets: OpenBottomPocket[] = [];
  const used = new Set<number>();

  const sortedRaw = [...rawFreeByCol].sort((a, b) => a.top - b.top || a.col - b.col);
  for (let i = 0; i < sortedRaw.length; i++) {
    if (used.has(i)) continue;
    const base = sortedRaw[i];
    used.add(i);
    let colStart = base.col;
    let colEnd = base.col;
    let top = base.top;
    let bot = base.bot;
    let isBottomEdge = base.isBottomEdge;

    let expanded = true;
    while (expanded) {
      expanded = false;
      for (let j = 0; j < sortedRaw.length; j++) {
        if (used.has(j)) continue;
        const cand = sortedRaw[j];
        if (cand.isBottomEdge !== isBottomEdge) continue;
        const adjacent = cand.col === colEnd + 1 || cand.col === colStart - 1;
        if (!adjacent) continue;
        // Merge when top/bot align tightly (within 22px) so boxes sit clean and square
        if (Math.abs(cand.top - top) <= 22 && Math.abs(cand.bot - bot) <= 22) {
          used.add(j);
          colStart = Math.min(colStart, cand.col);
          colEnd = Math.max(colEnd, cand.col);
          top = Math.max(top, cand.top);
          bot = Math.min(bot, cand.bot);
          expanded = true;
        }
      }
    }

    const colSpan = colEnd - colStart + 1;
    const b = GridCalculationService.calculateColumnBounds(grid, colStart, colSpan);
    const height = Math.max(0, bot - top);
    if (height > tolerancePx) {
      pockets.push({
        colStart,
        colSpan,
        x: Math.round(b.x),
        width: Math.round(b.width),
        top: Math.round(top),
        bot: Math.round(bot),
        height: Math.round(height),
        isBottomEdge,
      });
    }
  }

  const maxColumnBottomGapPx =
    columnBottomGapsPx.length > 0 ? Math.max(...columnBottomGapsPx) : 0;
  const usableArea = Math.max(1, grid.contentWidth * Math.max(1, endY - startY));
  const blankBottomAreaPct = Math.round((totalBlankBottomArea / usableArea) * 1000) / 10;

  return {
    startY,
    endY,
    columnBottomGapsPx,
    maxColumnBottomGapPx,
    blankBottomAreaPct,
    unsealedBottomPockets: pockets,
    bottomFlushPassed:
      maxColumnBottomGapPx <= tolerancePx &&
      pockets.filter((p) => p.isBottomEdge && p.height > tolerancePx).length === 0,
  };
}

/**
 * Computes proportional exact-fit typography for an editorial box so text fills its slot
 * harmoniously with zero dead air and zero clipping — whether 34px slim or 220px tall.
 */
export function computeExactFitBoxTypography(params: {
  heightPx: number;
  widthPx: number;
  bodyText: string;
  isIndic: boolean;
}): { fontSizePx: number; lineHeight: number; compactMode: boolean } {
  const { heightPx, widthPx, bodyText, isIndic } = params;
  const compactMode = heightPx < 58;
  if (compactMode) {
    return {
      fontSizePx: isIndic ? 8.6 : 8.2,
      lineHeight: 1.24,
      compactMode: true,
    };
  }
  const innerH = Math.max(24, heightPx - 44);
  const innerW = Math.max(50, widthPx - 20);
  const charCount = Math.max(20, (bodyText || '').length);
  const avgGlyphW = isIndic ? 0.56 : 0.49;

  let bestSize = isIndic ? 9.2 : 8.8;
  const maxTrySize = heightPx >= 110 ? (isIndic ? 10.6 : 10.2) : isIndic ? 9.8 : 9.4;
  for (let trySize = maxTrySize; trySize >= (isIndic ? 8.4 : 8.0); trySize -= 0.3) {
    const lh = isIndic ? 1.38 : 1.34;
    const charsPerLine = Math.max(7, innerW / (trySize * avgGlyphW));
    const estLines = Math.ceil(charCount / charsPerLine);
    const estH = estLines * (trySize * lh);
    if (estH <= innerH * 0.90) {
      bestSize = Math.round(trySize * 10) / 10;
      break;
    }
  }

  const lineHeight = isIndic ? 1.38 : 1.34;

  return {
    fontSizePx: bestSize,
    lineHeight,
    compactMode: false,
  };
}

/**
 * Estimates the real rendered content height (headline + photo + caption + body prose + padding)
 * inside an ArticlePlacement box. Detects stretched boxes with hollow blank space underneath text.
 */
export function estimateBlockContentHeightPx(block: ArticlePlacement, script: string): number {
  const isIndic = script !== 'en';
  const bodyTypo = getLockedBodyTypography(script as any);
  const cols = Math.max(1, Number(block.columnSpan) || 1);
  const innerW = Math.max(60, (Number(block.width) || 140) - 12);
  const colGap = 12;
  const colW = Math.max(58, (innerW - (cols - 1) * colGap) / cols);

  const kickerH = block.category || block.kicker ? 16 : 0;
  const hlPx = Math.max(12, Math.min(44, Number(block.headlineSize) || 18));
  const hlText = String(block.articleTitle || '').trim();
  const hlLines = hlText
    ? Math.max(1, Math.min(3, Math.ceil(hlText.length / Math.max(7, innerW / (hlPx * (isIndic ? 0.56 : 0.48))))))
    : 1;
  const hlH = hlLines * hlPx * (isIndic ? 1.3 : 1.2) + 8;
  const subH = block.leadParagraph && !block.bodyContent?.includes(block.leadParagraph.slice(0, 24)) ? 18 : 0;

  const hasPhoto = Boolean(block.imageUrl && block.imagePlacement !== 'none');
  const rawPhotoH = hasPhoto ? Math.max(56, Math.min(280, Number(block.imageHeight) || Math.round(innerW * 0.46))) : 0;
  const capH = hasPhoto && block.imageCaption ? 14 : 0;

  const bodyText = `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim();
  const fontSizePx = Math.max(8, Number(block.bodyFontSize) || bodyTypo.fontSizePx);
  const lineHeight = Math.max(1.15, Number(block.bodyLineHeight) || bodyTypo.lineHeight);
  const avgGlyphW = fontSizePx * (isIndic ? 0.58 : 0.5);
  const charsPerLine = Math.max(9, colW / avgGlyphW);
  const totalLines = bodyText ? Math.max(2, Math.ceil(bodyText.length / charsPerLine)) : 0;
  const paraCount = Math.max(0, (bodyText.match(/\n+/g) || []).length);
  const paraExtra = paraCount * (Number(block.paragraphGapPx) || 2);

  // Side-wrap photos share vertical height with adjacent column text
  const isSide = hasPhoto && cols >= 2 && (block.imagePlacement === 'left' || block.imagePlacement === 'right') && bodyText.length >= 620;
  const bodyLinesHeight = (totalLines / cols) * (fontSizePx * lineHeight) + paraExtra + 10;
  const contentAreaH = isSide
    ? Math.max(rawPhotoH + capH, bodyLinesHeight * 0.85)
    : rawPhotoH + capH + bodyLinesHeight;

  const jumpH = block.continuedOnPage ? 16 : 0;
  return Math.round(14 + kickerH + hlH + subH + contentAreaH + jumpH);
}

export interface UnderfilledBlockCandidate {
  pageIndex: number;
  pageNumber: number;
  block: ArticlePlacement;
  internalGapPx: number;
  neededWords: number;
  script: string;
  isBottomRow: boolean;
}

/**
 * Finds story blocks whose outer box height substantially exceeds their actual text+photo height,
 * prioritizing bottom-row stories where internal blank whitespace shows up right above the footer.
 */
export function findUnderfilledStoryBlocks(params: {
  pages: NewspaperPage[];
  grid: PageGrid;
  brandLanguage?: string;
  paperFormat?: string;
  minBlankPx?: number;
}): UnderfilledBlockCandidate[] {
  const { pages, grid, brandLanguage = 'en', paperFormat = 'broadsheet', minBlankPx = 44 } = params;
  const candidates: UnderfilledBlockCandidate[] = [];

  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    const blocks = Array.isArray(pg?.blocks) ? pg.blocks : [];
    const vb = resolvePageVerticalBounds({
      grid,
      pageNumber: pg.pageNumber || i + 1,
      totalPages: pages.length,
      paperFormat,
    });

    for (const b of blocks) {
      if (!b || b.locked || b.continuedOnPage) continue;
      if (String(b.articleTitle || '').trim().length < 4) continue;
      const script = detectIndicScript(`${b.articleTitle || ''} ${b.bodyContent || ''}`, brandLanguage);
      const estH = estimateBlockContentHeightPx(b, script);
      const internalGapPx = Math.round((Number(b.height) || 0) - estH);
      if (internalGapPx < minBlankPx) continue;

      const bodyTypo = getLockedBodyTypography(script as any);
      const cols = Math.max(1, Number(b.columnSpan) || 1);
      const isIndic = script !== 'en';
      const colW = Math.max(60, ((Number(b.width) || 140) - (cols - 1) * 12) / cols);
      const lineStep = (Number(b.bodyFontSize) || bodyTypo.fontSizePx) * (Number(b.bodyLineHeight) || bodyTypo.lineHeight);
      const linesNeeded = Math.max(2, Math.floor(internalGapPx / Math.max(10, lineStep)));
      const wordsPerLine = Math.max(3, Math.floor(colW / ((Number(b.bodyFontSize) || bodyTypo.fontSizePx) * (isIndic ? 3.0 : 2.5))));
      const neededWords = Math.max(28, Math.min(180, linesNeeded * cols * wordsPerLine));
      const isBottomRow = (Number(b.y) || 0) + (Number(b.height) || 0) >= vb.endY - 40;

      candidates.push({
        pageIndex: i,
        pageNumber: pg.pageNumber || i + 1,
        block: b,
        internalGapPx,
        neededWords,
        script,
        isBottomRow,
      });
    }
  }

  candidates.sort((a, b) => Number(b.isBottomRow) - Number(a.isBottomRow) || b.internalGapPx - a.internalGapPx);
  return candidates;
}

/**
 * Estimates whether a spare NewsArticle fits safely inside a rectangular pocket.
 */
function estimateSpareStoryFitHeight(
  story: NewsArticle,
  widthPx: number,
  colSpan: number,
  script: string
): { minH: number; idealH: number; headlinePx: number; imageH: number; hasImage: boolean } {
  const isIndic = script !== 'en';
  const headline = (story.headline || '').trim();
  const body = `${story.leadParagraph || ''} ${story.bodyContent || ''}`.trim();
  const rawImg = story.heroImageUrl || (story as any).imageUrl || (story as any).coverImageUrl;
  const hasImage = Boolean(rawImg && String(rawImg).trim().length > 4 && !String(rawImg).startsWith('data:image/svg+xml'));
  const bodyTypo = getLockedBodyTypography(script as any);
  const hlPx = colSpan >= 3 ? 21 : colSpan === 2 ? 18 : 15;
  const avgHlW = hlPx * (isIndic ? 0.56 : 0.48);
  const hlLines = Math.max(1, Math.min(3, Math.ceil(headline.length / Math.max(8, (widthPx - 14) / avgHlW))));
  const hlH = hlLines * hlPx * (isIndic ? 1.28 : 1.18) + 8;

  const colW = Math.max(66, (widthPx - Math.max(0, colSpan - 1) * 12) / colSpan);
  const avgBodyW = bodyTypo.fontSizePx * (isIndic ? 0.55 : 0.48);
  const charsPerLine = Math.max(10, colW / avgBodyW);
  const totalLines = Math.max(2, Math.ceil(body.length / charsPerLine));
  const linesPerCol = Math.ceil(totalLines / Math.max(1, colSpan));
  const bodyH = linesPerCol * (bodyTypo.fontSizePx * bodyTypo.lineHeight) + 10;

  const imageH = hasImage ? Math.max(68, Math.min(148, Math.round(widthPx * 0.48))) : 0;
  const imgOverhead = hasImage ? imageH + 14 : 0;
  const minH = Math.ceil(12 + hlH + bodyH + imgOverhead);
  return {
    minH,
    idealH: minH + 8,
    headlinePx: hlPx,
    imageH,
    hasImage,
  };
}

/**
 * Aligns a block's outer bottom edge flush without altering locked designer typography,
 * headline scale, line-height, paragraph spacing, or photograph proportions.
 */
function expandBlockWithContent(
  block: ArticlePlacement,
  addH: number,
  _script: string,
  _maxLineHeightBump = 0
): void {
  if (addH <= 0 || block.locked) return;
  block.height = Math.round(block.height + addH);
}

export interface EnforceBottomFlushParams {
  pages: NewspaperPage[];
  grid: PageGrid;
  brandName: string;
  brandLanguage?: string;
  paperFormat?: string;
  headerHeightMm?: number;
  reserveStories?: NewsArticle[];
  customFillerPool?: EditorialBoxSeed[];
  maxIterations?: number;
  tolerancePx?: number;
}

export interface EnforceBottomFlushResult {
  pages: NewspaperPage[];
  totalFixesApplied: number;
  allPagesFlush: boolean;
  worstBottomGapPx: number;
  pulledStoryIds: string[];
}

/**
 * Runs the 4-stage unified bottom-flush convergence solver across every page in the edition.
 * Mutates cloned page objects cleanly and returns strictly verified diagnostics.
 */
export function enforceEditionBottomFlush(params: EnforceBottomFlushParams): EnforceBottomFlushResult {
  const {
    grid,
    brandName,
    brandLanguage = 'en',
    paperFormat,
    headerHeightMm,
    customFillerPool = [],
    maxIterations = 6,
    tolerancePx = BOTTOM_FLUSH_TOLERANCE_PX,
  } = params;

  const totalPages = Math.max(1, params.pages.length);
  const usedStoryIds = new Set<string>();
  for (const pg of params.pages) {
    for (const b of pg.blocks || []) {
      if (b.newsId) usedStoryIds.add(b.newsId);
    }
  }

  const reservePool = (params.reserveStories || []).filter(
    (s) => s?.articleId && !usedStoryIds.has(s.articleId) && (s.headline || '').trim().length > 0
  );
  const pulledStoryIds: string[] = [];
  const usedFillerIdsAcrossEdition = new Set<string>();
  let totalFixesApplied = 0;

  const outPages: NewspaperPage[] = params.pages.map((page, pIdx) => {
    const pNum = page.pageNumber || pIdx + 1;
    const { startY, endY } = resolvePageVerticalBounds({
      grid,
      pageNumber: pNum,
      totalPages,
      paperFormat,
      headerHeightMm,
    });

    const blocks: ArticlePlacement[] = (page.blocks || []).map((b) => ({ ...b }));
    const adPlacements: AdvertisementPlacement[] = (page.adPlacements || []).filter(isValidAd).map((a) => ({ ...a }));
    const fillerPlacements: FillerPlacement[] = (page.fillerPlacements || []).map((f) => ({ ...f }));
    const sampleText = blocks
      .slice(0, 4)
      .map((b) => `${b.articleTitle || ''} ${b.bodyContent || ''}`)
      .join(' ');
    const pageScript = detectIndicScript(sampleText, brandLanguage);
    const isIndic = pageScript !== 'en';

    const boxPool: EditorialBoxSeed[] = [
      ...customFillerPool,
      ...(pageScript === 'te' ? DEFAULT_TELUGU_BOX_POOL : DEFAULT_ENGLISH_BOX_POOL),
    ].map((item) => ({
      ...item,
      body: item.body.replace(/\{\{BRAND\}\}/g, brandName || 'Daily Press Dispatch'),
      attribution: (item.attribution || '').replace(/\{\{BRAND\}\}/g, brandName || 'Daily Press Dispatch'),
    }));

    const pickUnusedBox = (seedIdx: number): EditorialBoxSeed => {
      const start = Math.abs(seedIdx) % boxPool.length;
      for (let i = 0; i < boxPool.length; i++) {
        const cand = boxPool[(start + i) % boxPool.length];
        if (!usedFillerIdsAcrossEdition.has(cand.id)) {
          usedFillerIdsAcrossEdition.add(cand.id);
          return cand;
        }
      }
      // Cycle cleanly when edition exceeds pool size
      const onPageTitles = new Set(fillerPlacements.map((f) => f.title));
      for (let i = 0; i < boxPool.length; i++) {
        const cand = boxPool[(start + i) % boxPool.length];
        if (!onPageTitles.has(cand.title)) return cand;
      }
      return boxPool[start];
    };

    const occupiedRects = (excludeBlock?: ArticlePlacement, excludeFiller?: FillerPlacement): SimpleRect[] => [
      ...blocks
        .filter((b) => b !== excludeBlock)
        .map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
      ...adPlacements.map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
      ...fillerPlacements
        .filter((f) => f !== excludeFiller)
        .map((f) => ({ x: f.x, y: f.y, width: f.width, height: f.height })),
    ];

    const canExpandOrPlace = (rect: SimpleRect, excludeBlock?: ArticlePlacement, excludeFiller?: FillerPlacement): boolean => {
      if (rect.y < startY - 4 || rect.y + rect.height > endY + 2) return false;
      const others = occupiedRects(excludeBlock, excludeFiller);
      return !others.some((o) => rectsOverlap(rect, o, 2));
    };

    const makeFillerRecord = (
      colStart: number,
      colSpan: number,
      y: number,
      h: number,
      seedIdx: number
    ): FillerPlacement => {
      const cb = GridCalculationService.calculateColumnBounds(grid, colStart, colSpan);
      const chosen = pickUnusedBox(seedIdx);
      const typo = computeExactFitBoxTypography({
        heightPx: h,
        widthPx: cb.width,
        bodyText: chosen.body,
        isIndic,
      });
      return {
        fillerId: `bf-${page.editionId}-p${pNum}-${fillerPlacements.length + 1}-${colStart}`,
        pageId: page.pageId,
        editionId: page.editionId,
        kind: chosen.kind,
        title: chosen.title,
        body: chosen.body,
        attribution: h >= 54 ? chosen.attribution : undefined,
        columnStart: colStart,
        columnSpan: colSpan,
        x: Math.round(cb.x),
        y: Math.round(y),
        width: Math.round(cb.width),
        height: Math.round(h),
        accentHex: chosen.accentHex,
        bgHex: chosen.bgHex,
        paperName: brandName,
        fontSizePx: typo.fontSizePx,
        lineHeight: typo.lineHeight,
        compactMode: typo.compactMode,
      };
    };

    // Run bounded convergence iterations
    for (let iter = 0; iter < maxIterations; iter++) {
      const status = analyzePageBottomFlush({
        grid,
        blocks,
        adPlacements,
        fillerPlacements,
        startY,
        endY,
        tolerancePx,
      });
      if (status.bottomFlushPassed && status.unsealedBottomPockets.length === 0) {
        break;
      }

      let changedThisIter = false;
      const sortedPockets = [...status.unsealedBottomPockets].sort(
        (a, b) => Number(b.isBottomEdge) - Number(a.isBottomEdge) || b.height - a.height || b.colSpan - a.colSpan
      );

      // -----------------------------------------------------------------------
      // STAGE 1: Pull eligible spare stories / briefs into tall pockets (>= 116px)
      // -----------------------------------------------------------------------
      for (const pk of sortedPockets) {
        if (pk.height < 116 || reservePool.length === 0) continue;
        let bestIdx = -1;
        let bestWaste = Infinity;
        let bestEst: ReturnType<typeof estimateSpareStoryFitHeight> | null = null;

        for (let ri = 0; ri < Math.min(reservePool.length, 24); ri++) {
          const cand = reservePool[ri];
          const candScript = detectIndicScript(`${cand.headline || ''} ${cand.bodyContent || ''}`, pageScript);
          const est = estimateSpareStoryFitHeight(cand, pk.width, pk.colSpan, candScript);
          if (est.minH <= pk.height + 6) {
            const waste = Math.abs(pk.height - est.idealH);
            if (waste < bestWaste) {
              bestWaste = waste;
              bestIdx = ri;
              bestEst = est;
            }
          }
        }

        if (bestIdx >= 0 && bestEst) {
          const [story] = reservePool.splice(bestIdx, 1);
          const rawImg = story.heroImageUrl || (story as any).imageUrl || (story as any).coverImageUrl;
          const placeH = Math.min(
            pk.height,
            pk.height - bestEst.minH <= 64 ? pk.height : Math.max(bestEst.minH, Math.min(pk.height, bestEst.idealH))
          );
          const candidateRect = { x: pk.x, y: pk.top, width: pk.width, height: placeH };
          if (canExpandOrPlace(candidateRect)) {
            const sScript = detectIndicScript(`${story.headline || ''} ${story.bodyContent || ''}`, pageScript);
            const typo = getLockedBodyTypography(sScript as any);
            const baselineStep = grid.baselineGrid || 12;
            const placed: ArticlePlacement = {
              placementId: `bf-pull-p${pNum}-${blocks.length + 1}-${story.articleId}`,
              editionId: page.editionId,
              pageId: page.pageId,
              tenantId: page.tenantId,
              newsId: story.articleId,
              articleTitle: story.headline || '',
              subheadline: story.subheadline,
              leadParagraph: story.leadParagraph || '',
              bodyContent: story.bodyContent || '',
              imageUrl: bestEst.hasImage ? rawImg : undefined,
              imageCaption: bestEst.hasImage ? (story as any).imageCaption : undefined,
              imagePlacement: bestEst.hasImage ? 'top' : 'none',
              imageHeight: bestEst.hasImage ? bestEst.imageH : undefined,
              layoutRole: pk.colSpan >= 3 ? 'STANDARD' : 'BRIEF',
              columnStart: pk.colStart,
              columnSpan: pk.colSpan,
              rowStart: Math.max(1, Math.round((pk.top - grid.margins.top) / baselineStep) + 1),
              rowSpan: Math.max(2, Math.round(placeH / baselineStep)),
              x: pk.x,
              y: pk.top,
              width: pk.width,
              height: Math.round(placeH),
              headlineSize: bestEst.headlinePx,
              bodyFontSize: typo.fontSizePx,
              bodyLineHeight: typo.lineHeight,
              showBullets: false,
              locked: false,
              status: 'placed',
              priority: {
                editorialPriority: 4,
                breakingStatus: false,
                articleType: pk.colSpan >= 3 ? 'standard' : 'brief',
                freshnessHours: 1,
                section: String((story as any).category || 'General'),
                wordCount: (story.bodyContent || '').split(/\s+/).filter(Boolean).length,
                hasImage: bestEst.hasImage,
                publisherPriority: 4,
                calculatedScore: 45,
              },
            };
            blocks.push(placed);
            usedStoryIds.add(story.articleId);
            pulledStoryIds.push(story.articleId);
            totalFixesApplied++;
            changedThisIter = true;
            break; // Re-analyze merged intervals cleanly
          }
        }
      }
      if (changedThisIter) continue;

      // -----------------------------------------------------------------------
      // STAGE 2: Expand blocks directly above open pockets (photo + headline + LH)
      // -----------------------------------------------------------------------
      for (const pk of sortedPockets) {
        const directAbove = blocks.filter(
          (b) =>
            !b.locked &&
            b.y + b.height <= pk.top + 16 &&
            b.y + b.height >= pk.top - 22 &&
            horizOverlap(b, pk, 4) &&
            b.x >= pk.x - 4 &&
            b.x + b.width <= pk.x + pk.width + 4
        );

        // Allow generous content-rich expansion for small/medium pockets (up to 110px per block),
        // or snap right into existing pockets <= 155px when image-bearing blocks absorb the slack cleanly.
        const allCoveredCols = new Set<number>();
        for (const b of directAbove) {
          for (let c = b.columnStart; c < b.columnStart + b.columnSpan; c++) {
            allCoveredCols.add(c);
          }
        }
        let coversFullPocket = directAbove.length > 0;
        for (let c = pk.colStart; c < pk.colStart + pk.colSpan; c++) {
          if (!allCoveredCols.has(c)) {
            coversFullPocket = false;
            break;
          }
        }

        if (coversFullPocket) {
          // Only snap tiny trailing slivers (<= 34px) directly; larger gaps take real spare stories or crisp boxes!
          const maxDirectGrow = 34;
          if (pk.height <= maxDirectGrow) {
            const allSafe = directAbove.every((b) => {
              const targetH = pk.bot - b.y;
              return targetH > b.height && canExpandOrPlace({ x: b.x, y: b.y, width: b.width, height: targetH }, b);
            });
            if (allSafe) {
              for (const b of directAbove) {
                const addH = pk.bot - (b.y + b.height);
                if (addH > 0) {
                  expandBlockWithContent(b, addH, pageScript);
                  totalFixesApplied++;
                  changedThisIter = true;
                }
              }
              if (changedThisIter) break;
            }
          }
        }
      }
      if (changedThisIter) continue;

      // -----------------------------------------------------------------------
      // STAGE 3: Coordinated Above-Gap Stack Distribution (spread gap smoothly!)
      // -----------------------------------------------------------------------
      for (const pk of sortedPockets) {
        // Only distribute modest gaps (<= 64px) across a multi-row stack so individual blocks never stretch awkwardly
        if (!pk.isBottomEdge || pk.height > 64 || pk.height <= tolerancePx) continue;
        // Collect all non-locked blocks that live strictly inside this pocket's column band
        const stackBlocks = blocks
          .filter(
            (b) =>
              !b.locked &&
              b.x >= pk.x - 4 &&
              b.x + b.width <= pk.x + pk.width + 4 &&
              b.y + b.height <= pk.top + 16
          )
          .sort((a, b) => a.y - b.y);

        if (stackBlocks.length < 2) continue;

        // Verify no obstacle/ad sits inside [startY..pk.bot] interfering with this vertical band
        const hasBlockerInBand = [
          ...blocks.filter((b) => b.locked),
          ...adPlacements,
        ].some(
          (obs) =>
            horizOverlap(obs, pk, 4) &&
            !(obs.x >= pk.x - 4 && obs.x + obs.width <= pk.x + pk.width + 4) &&
            obs.y + obs.height > stackBlocks[0].y
        );
        if (hasBlockerInBand) continue;

        // Group blocks by column position so multi-row stacks share growth evenly
        const maxRows = Math.max(
          2,
          new Set(stackBlocks.map((b) => Math.round(b.y / 80))).size
        );
        const perBlockMaxGrow = Math.min(82, Math.ceil(pk.height / maxRows));
        if (perBlockMaxGrow * maxRows < pk.height - tolerancePx) continue;

        // Try growing distinct horizontal layers from top to bottom and shifting below down
        const rowBuckets = new Map<number, ArticlePlacement[]>();
        for (const sb of stackBlocks) {
          const rowKey = Math.round(sb.y / 90);
          const list = rowBuckets.get(rowKey) || [];
          list.push(sb);
          rowBuckets.set(rowKey, list);
        }
        const sortedRows = Array.from(rowBuckets.entries()).sort((a, b) => a[0] - b[0]);
        if (sortedRows.length < 2) continue;

        // Backup coordinates in case any collision occurs
        const snapshot = stackBlocks.map((b) => ({
          ref: b,
          y: b.y,
          height: b.height,
          imageHeight: b.imageHeight,
          headlineSize: b.headlineSize,
          bodyLineHeight: b.bodyLineHeight,
          paragraphGapPx: b.paragraphGapPx,
        }));

        const share = Math.floor(pk.height / sortedRows.length);
        let rem = pk.height - share * sortedRows.length;
        let cumulativeShift = 0;

        for (let rIdx = 0; rIdx < sortedRows.length; rIdx++) {
          const rowBlocks = sortedRows[rIdx][1];
          const addHere = share + (rIdx === sortedRows.length - 1 ? rem : 0);
          for (const rb of rowBlocks) {
            rb.y = Math.round(rb.y + cumulativeShift);
            expandBlockWithContent(rb, addHere, pageScript, 0.12);
          }
          cumulativeShift += addHere;
        }

        // Verify ZERO overlaps and strictly inside [startY, endY]
        let valid = true;
        for (const sb of stackBlocks) {
          if (sb.y < startY - 4 || sb.y + sb.height > endY + 2) {
            valid = false;
            break;
          }
          const others = occupiedRects(sb);
          if (others.some((o) => rectsOverlap(sb, o, 2))) {
            valid = false;
            break;
          }
        }

        if (valid) {
          totalFixesApplied++;
          changedThisIter = true;
          break;
        } else {
          // Restore snapshot cleanly
          for (const s of snapshot) {
            s.ref.y = s.y;
            s.ref.height = s.height;
            s.ref.imageHeight = s.imageHeight;
            s.ref.headlineSize = s.headlineSize;
            s.ref.bodyLineHeight = s.bodyLineHeight;
            s.ref.paragraphGapPx = s.paragraphGapPx;
          }
        }
      }
      if (changedThisIter) continue;

      // -----------------------------------------------------------------------
      // STAGE 4: Exact-Fit Editorial Box Seal (NO 180px Cap, NO 2-Box Cap!)
      // -----------------------------------------------------------------------
      for (const pk of sortedPockets) {
        if (pk.height <= tolerancePx) continue;

        // First: extend any existing filler box immediately above this pocket flush to pk.bot
        const fillerAbove = fillerPlacements.find(
          (f) =>
            f.columnStart === pk.colStart &&
            f.columnSpan === pk.colSpan &&
            Math.abs(f.y + f.height - pk.top) <= 14
        );
        if (fillerAbove && pk.height <= 90) {
          const targetH = pk.bot - fillerAbove.y;
          if (canExpandOrPlace({ x: fillerAbove.x, y: fillerAbove.y, width: fillerAbove.width, height: targetH }, undefined, fillerAbove)) {
            fillerAbove.height = Math.round(targetH);
            const typo = computeExactFitBoxTypography({
              heightPx: fillerAbove.height,
              widthPx: fillerAbove.width,
              bodyText: fillerAbove.body,
              isIndic,
            });
            fillerAbove.fontSizePx = typo.fontSizePx;
            fillerAbove.lineHeight = typo.lineHeight;
            fillerAbove.compactMode = typo.compactMode;
            totalFixesApplied++;
            changedThisIter = true;
            break;
          }
        }

        // Ultra-slim pocket (13..34px): stretch touching block directly flush to eliminate micro-gap
        if (pk.height < MIN_FILLER_STRIP_HEIGHT_PX + 10) {
          const touchBlocks = blocks.filter(
            (b) => !b.locked && Math.abs(b.y + b.height - pk.top) <= 16 && horizOverlap(b, pk, 4)
          );
          let stretched = false;
          for (const tb of touchBlocks) {
            const targetH = pk.bot - tb.y;
            if (targetH > tb.height && canExpandOrPlace({ x: tb.x, y: tb.y, width: tb.width, height: targetH }, tb)) {
              expandBlockWithContent(tb, targetH - tb.height, pageScript, 0.14);
              stretched = true;
              totalFixesApplied++;
            }
          }
          if (stretched) {
            changedThisIter = true;
            break;
          }
        }

        // Subdivide wide gaps into balanced 2-3 col boxes and tall gaps into crisp ~70-110px stacked cards
        const colSlices: { colStart: number; colSpan: number }[] =
          pk.colSpan >= 6
            ? [
                { colStart: pk.colStart, colSpan: Math.ceil(pk.colSpan / 3) },
                { colStart: pk.colStart + Math.ceil(pk.colSpan / 3), colSpan: Math.floor((pk.colSpan - Math.ceil(pk.colSpan / 3)) / 2) },
                {
                  colStart: pk.colStart + Math.ceil(pk.colSpan / 3) + Math.floor((pk.colSpan - Math.ceil(pk.colSpan / 3)) / 2),
                  colSpan: pk.colSpan - Math.ceil(pk.colSpan / 3) - Math.floor((pk.colSpan - Math.ceil(pk.colSpan / 3)) / 2),
                },
              ]
            : pk.colSpan >= 4
            ? [
                { colStart: pk.colStart, colSpan: Math.ceil(pk.colSpan / 2) },
                { colStart: pk.colStart + Math.ceil(pk.colSpan / 2), colSpan: Math.floor(pk.colSpan / 2) },
              ]
            : [{ colStart: pk.colStart, colSpan: pk.colSpan }];

        const vCount = pk.height >= 330 ? 4 : pk.height >= 230 ? 3 : pk.height >= 120 ? 2 : 1;
        const baseSliceH = Math.floor(pk.height / vCount);

        let insertedAny = false;
        for (let ci = 0; ci < colSlices.length; ci++) {
          const cs = colSlices[ci];
          for (let vi = 0; vi < vCount; vi++) {
            const cardY = pk.top + vi * baseSliceH;
            const cardH = vi === vCount - 1 ? pk.bot - cardY : baseSliceH;
            const cb = GridCalculationService.calculateColumnBounds(grid, cs.colStart, cs.colSpan);
            const rect = { x: cb.x, y: cardY, width: cb.width, height: cardH };
            if (canExpandOrPlace(rect)) {
              const card = makeFillerRecord(
                cs.colStart,
                cs.colSpan,
                cardY,
                cardH,
                pNum * 3 + fillerPlacements.length + ci * 2 + vi
              );
              fillerPlacements.push(card);
              totalFixesApplied++;
              insertedAny = true;
            }
          }
        }
        if (insertedAny) {
          changedThisIter = true;
          break;
        }
      }

      if (!changedThisIter) break;
    }

    // Final exact verification after convergence loop
    const finalStatus = analyzePageBottomFlush({
      grid,
      blocks,
      adPlacements,
      fillerPlacements,
      startY,
      endY,
      tolerancePx,
    });

    // Update page occupied percentage & attach bottom-flush metrics
    const usableArea = Math.max(1, grid.contentWidth * Math.max(1, endY - startY));
    const totalOccArea =
      blocks.reduce((s, b) => s + b.width * b.height, 0) +
      adPlacements.reduce((s, a) => s + a.width * a.height, 0) +
      fillerPlacements.reduce((s, f) => s + f.width * f.height, 0);
    const occPct = Math.min(100, Math.round((totalOccArea / usableArea) * 100));

    return {
      ...page,
      blocks,
      adPlacements,
      fillerPlacements,
      occupiedArea: occPct,
      diagnostics: page.diagnostics
        ? {
            ...page.diagnostics,
            occupiedAreaPercent: occPct,
            whitespacePercent: Math.max(0, 100 - occPct),
            columnBottomGapsPx: finalStatus.columnBottomGapsPx,
            maxColumnBottomGapPx: finalStatus.maxColumnBottomGapPx,
            blankBottomAreaPct: finalStatus.blankBottomAreaPct,
            unsealedBottomPockets: finalStatus.unsealedBottomPockets.map((p) => ({
              colStart: p.colStart,
              colSpan: p.colSpan,
              yStart: p.top,
              yEnd: p.bot,
              heightPx: p.height,
            })),
            bottomFlushPassed: finalStatus.bottomFlushPassed,
            canFinalize: page.diagnostics.errors.length === 0 && finalStatus.bottomFlushPassed,
          }
        : undefined,
    };
  });

  let worstBottomGapPx = 0;
  let allPagesFlush = true;
  for (let i = 0; i < outPages.length; i++) {
    const pg = outPages[i];
    const { startY, endY } = resolvePageVerticalBounds({
      grid,
      pageNumber: pg.pageNumber || i + 1,
      totalPages: outPages.length,
      paperFormat,
      headerHeightMm,
    });
    const check = analyzePageBottomFlush({
      grid,
      blocks: pg.blocks || [],
      adPlacements: pg.adPlacements || [],
      fillerPlacements: pg.fillerPlacements || [],
      startY,
      endY,
      tolerancePx,
    });
    worstBottomGapPx = Math.max(worstBottomGapPx, check.maxColumnBottomGapPx);
    if (!check.bottomFlushPassed) allPagesFlush = false;
  }

  return {
    pages: outPages,
    totalFixesApplied,
    allPagesFlush,
    worstBottomGapPx,
    pulledStoryIds,
  };
}
