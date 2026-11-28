/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Deterministic Newspaper Page Planning & Automated Layout Engine
 * Performs constraint-based page composition adhering to professional human newspaper design rules:
 * hierarchical headline scales, variable multi-column spans, locked block preservation,
 * advertisement zone respect, modular broadsheet/tabloid decks, and preflight balance verification.
 */

import {
  NewspaperEdition,
  NewspaperTemplate,
  NewspaperPage,
  ArticlePlacement,
  AdvertisementPlacement,
  StoryLayoutRole,
  StoryLayoutPriority,
  PageGrid,
} from '../types/edition';
import { NewsArticle } from '../types/news';
import { GridCalculationService } from './gridCalculationService';
import { HeadlineFittingService } from './headlineFittingService';
import { BodyTextFittingService } from './bodyTextFittingService';
import { ImageLayoutEngine } from './imageLayoutEngine';
import { PageBalanceService } from './pageBalanceService';
import { EditorialFillerService } from './editorialFillerService';
import {
  detectIndicScript,
  getLocalizedPrintLabels,
  IndicScriptCode,
  splitIntoJournalisticSentences,
  splitStorySentencesForContinuation,
} from '../utils/newspaperTypographyEngine';
import {
  getLockedBodyTypography,
  getPaperFormatRule,
  NEWSPAPER_DESIGN_RULES,
} from '../config/newspaperDesignStandards';

export interface PagePlanningInput {
  edition: NewspaperEdition;
  template: NewspaperTemplate;
  stories: NewsArticle[];
  storyPriorities?: Record<string, Partial<StoryLayoutPriority>>;
  advertisements?: AdvertisementPlacement[];
  existingPlacements?: ArticlePlacement[];
  targetPageCount?: number;
  preserveLocks?: boolean;
}

export interface PagePlanningOutput {
  pages: NewspaperPage[];
  placements: ArticlePlacement[];
  adPlacements: AdvertisementPlacement[];
  unplacedStories: { story: NewsArticle; reason: string }[];
  summary: {
    totalPages: number;
    placedCount: number;
    unplacedCount: number;
    lockedPreservedCount: number;
    leadStoryId?: string;
  };
}

interface ScoredStoryEntry {
  story: NewsArticle;
  priority: StoryLayoutPriority;
  score: number;
}

interface BatchItem extends ScoredStoryEntry {
  placementIdOverride?: string;
  continuedOnPage?: number;
  continuedFromPage?: number;
}

const ARCHIVE_PHOTO_FALLBACK_SVG =
  `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#f1f5f9"/><rect x="28" y="28" width="744" height="394" fill="none" stroke="#cbd5e1" stroke-width="2"/><text x="400" y="218" text-anchor="middle" fill="#64748b" font-family="serif" font-size="22" font-weight="600">NEWSPRESS ARCHIVE PHOTO</text><text x="400" y="250" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="14">Verified Editorial Dispatch</text></svg>'
  )}`;

function resolveArticleImage(story: NewsArticle): string | undefined {
  return story.heroImageUrl || (story as any).imageUrl || (story as any).coverImageUrl || undefined;
}

function getSectionNameForPage(pageNumber: number, script: IndicScriptCode, totalPages: number = 8): string {
  if (script === 'te') {
    if (pageNumber === 1) return 'ముఖ్యాంశాలు';
    if (pageNumber === 2) return 'జాతీయం & రాజకీయం';
    if (pageNumber === 3) return totalPages <= 4 ? 'రాష్ట్రీయం & జిల్లాలు' : 'రాష్ట్రీయం & ప్రాంతీయం';
    if (pageNumber === 4) return totalPages <= 4 ? 'వ్యాపారం, క్రీడలు & సినిమా' : 'జిల్లా వార్తలు & గ్రామీణం';
    if (pageNumber === 5) return 'వ్యాపారం, ఆర్థికం & వ్యవసాయం';
    if (pageNumber === 6) return 'నేరాలు, చట్టం & న్యాయం';
    if (pageNumber === 7) return 'విద్య, వైద్యం & టెక్నాలజీ';
    if (pageNumber === 8) return 'క్రీడలు & సినిమా';
    const extraTe = ['ప్రత్యేక కథనాలు', 'సంపాదకీయం & విశ్లేషణ', 'అంతర్జాతీయం', 'ప్రాంతీయ స్రవంతి'];
    return extraTe[(pageNumber - 9) % extraTe.length];
  }
  if (script === 'hi') {
    if (pageNumber === 1) return 'प्रमुख समाचार';
    if (pageNumber === 2) return 'देश व राजनीति';
    if (pageNumber === 3) return totalPages <= 4 ? 'राज्य व जिले' : 'राज्य व क्षेत्रीय';
    if (pageNumber === 4) return totalPages <= 4 ? 'व्यापार, खेल व संस्कृति' : 'जिला व ग्रामीण समाचार';
    if (pageNumber === 5) return 'व्यापार व अर्थव्यवस्था';
    if (pageNumber === 6) return 'अपराध व कानून';
    if (pageNumber === 7) return 'शिक्षा, स्वास्थ्य व तकनीक';
    if (pageNumber === 8) return 'खेल व मनोरंजन';
    const extraHi = ['विशेष रिपोर्ट', 'संपादकीय व विश्लेषण', 'अंतरराष्ट्रीय', 'क्षेत्रीय समाचार'];
    return extraHi[(pageNumber - 9) % extraHi.length];
  }
  const labels = getLocalizedPrintLabels(script);
  if (pageNumber === 1) return script === 'en' ? 'Front Page' : `${labels.pageWord} 1`;
  if (pageNumber === 2) return script === 'en' ? 'National & Politics' : `${labels.pageWord} 2`;
  if (pageNumber === 3) return script === 'en' ? (totalPages <= 4 ? 'Regional & Metro' : 'State & Regional') : `${labels.pageWord} 3`;
  if (pageNumber === 4) return script === 'en' ? (totalPages <= 4 ? 'Business, Sports & Culture' : 'Districts & Rural') : `${labels.pageWord} 4`;
  if (script === 'en') {
    if (pageNumber === 5) return 'Business & Economy';
    if (pageNumber === 6) return 'Crime & Justice';
    if (pageNumber === 7) return 'Education, Health & Tech';
    if (pageNumber === 8) return 'Sports & Cinema';
    const extraEn = ['Special Reports', 'Editorial & Opinion', 'World Affairs', 'Regional Roundup'];
    return extraEn[(pageNumber - 9) % extraEn.length];
  }
  return `${labels.pageWord} ${pageNumber}`;
}

function calculateBroadsheetFlushXBounds(
  grid: PageGrid,
  columnStart: number,
  columnSpan: number
): { x: number; width: number } {
  const clampedStart = Math.max(1, Math.min(columnStart, grid.columnCount));
  const clampedSpan = Math.max(1, Math.min(columnSpan, grid.columnCount - clampedStart + 1));
  const startPx = grid.margins.left + ((clampedStart - 1) / grid.columnCount) * grid.contentWidth;
  const endPx = grid.margins.left + ((clampedStart - 1 + clampedSpan) / grid.columnCount) * grid.contentWidth;
  const x = Math.round(startPx);
  const width = Math.max(40, Math.round(endPx) - x);
  return { x, width };
}

interface ColumnGroupSpec {
  columnStart: number;
  columnSpan: number;
  roleHint?: StoryLayoutRole;
  preferPhoto?: boolean;
  imgPlacement?: 'top' | 'left' | 'right' | 'none';
  showBullets?: boolean;
}

interface DynamicPlacedDraft {
  entry: BatchItem;
  placementIdOverride?: string;
  columnStart: number;
  columnSpan: number;
  x: number;
  width: number;
  y: number;
  height: number;
  role: StoryLayoutRole;
  headlineSizePt: number;
  imgPlacement: ArticlePlacement['imagePlacement'];
  imageHeightHint?: number;
  showBullets: boolean;
  continuedOnPage?: number;
  continuedFromPage?: number;
}

/**
 * Computes the EXACT natural height (in px) required by a story at a given column span,
 * based strictly on its own headline, subheadline, photo, and body text length.
 */
function measureStoryNaturalHeightPx(params: {
  story: NewsArticle;
  columnSpan: number;
  widthPx: number;
  role: StoryLayoutRole;
  imgPlacement: ArticlePlacement['imagePlacement'];
  showBullets: boolean;
  pageNumber: number;
}): { naturalHeight: number; headlineSizePt: number; recommendedPhotoH: number } {
  const { story, columnSpan, widthPx, role, imgPlacement, showBullets, pageNumber } = params;
  const headline = (story.headline || '').trim();
  const subheadline = (story.subheadline || '').trim();
  const fullBody = `${story.leadParagraph || ''} ${story.bodyContent || ''}`.trim();
  const isIndic = /[\u0900-\u0D7F]/.test(headline + fullBody);

  const headlineSizePt =
    role === 'LEAD'
      ? pageNumber === 1
        ? columnSpan >= 5
          ? 38
          : 32
        : 32
      : role === 'SECONDARY_LEAD'
      ? columnSpan >= 3
        ? 27
        : 23
      : role === 'FEATURE'
      ? columnSpan >= 3
        ? 25
        : 22
      : columnSpan >= 3
      ? 23
      : columnSpan === 2
      ? 20
      : 17;

  const unitPerChar = isIndic ? 0.58 : 0.52;
  const headlineUnits = Math.max(4, headline.length * unitPerChar);
  const lineCapUnits = Math.max(7, (widthPx - 16) / headlineSizePt);
  const headlineLines = Math.min(columnSpan === 1 ? 3 : 2, Math.max(1, Math.ceil(headlineUnits / lineCapUnits)));
  const headlineH = Math.round(headlineLines * headlineSizePt * (isIndic ? 1.25 : 1.15) + 12);

  const subheadH = subheadline
    ? Math.min(48, Math.max(18, Math.ceil((subheadline.length * 5.2) / Math.max(75, widthPx - 16)) * 13 + 8))
    : 0;
  const bulletsH = showBullets ? 42 : 0;

  const hasImg = Boolean(resolveArticleImage(story)) && imgPlacement !== 'none';
  const internalCols = fullBody.length < 340 ? 1 : Math.max(1, columnSpan);
  const innerColW = Math.max(85, (widthPx - 16 - Math.max(0, internalCols - 1) * 12) / internalCols);
  const charsPerLine = Math.max(13, Math.floor(innerColW / (isIndic ? 4.95 : 4.65)));
  const linePx = isIndic ? 14.0 : 12.7;
  const totalBodyLines = Math.max(2, Math.ceil(Math.max(40, fullBody.length) / charsPerLine));

  let bodyAndMediaH = 0;
  let recommendedPhotoH = 0;
  if (hasImg) {
    const bodyLen = fullBody.length;
    if (internalCols <= 2 || imgPlacement === 'top') {
      // Proportional photo height: short 1-2 sentence stories get compact thumbnails, longer stories get fuller editorial photos
      const imgH =
        bodyLen < 220
          ? internalCols === 1 ? 58 : 78
          : bodyLen < 480
          ? internalCols === 1 ? 82 : 112
          : internalCols === 1 ? 115 : 155;
      recommendedPhotoH = imgH;
      const captionH = 16;
      const linesPerCol = Math.ceil(totalBodyLines / internalCols);
      bodyAndMediaH = imgH + captionH + bulletsH + linesPerCol * linePx;
    } else {
      const underPhotoCols = internalCols >= 5 ? 3 : internalCols === 4 ? 2 : 1;
      const imgH =
        bodyLen < 240
          ? 110
          : internalCols >= 5 ? 235 : internalCols === 4 ? 205 : 175;
      recommendedPhotoH = imgH;
      const captionH = 18;
      const photoZoneH = imgH + captionH + bulletsH;
      const photoEquivLines = Math.ceil(photoZoneH / linePx) * underPhotoCols;
      const totalRows = Math.ceil((totalBodyLines + photoEquivLines) / internalCols);
      bodyAndMediaH = Math.max(photoZoneH + 36, totalRows * linePx);
    }
  } else {
    const linesPerCol = Math.ceil(totalBodyLines / internalCols);
    bodyAndMediaH = bulletsH + linesPerCol * linePx;
  }

  const totalH = Math.round(18 + headlineH + subheadH + bodyAndMediaH);
  const minH = internalCols === 1 ? 88 : 118;
  const maxH = internalCols >= 4 ? 620 : 520;
  return {
    naturalHeight: Math.max(minH, Math.min(maxH, totalH)),
    headlineSizePt,
    recommendedPhotoH,
  };
}

function resolveTargetPageIndexForStory(story: NewsArticle, totalPages: number): number {
  if (totalPages <= 1) return 0;
  const cat = `${story.category || ''} ${(story.tags || []).join(' ')} ${(story as any).printPageSection || ''}`.toLowerCase();
  const headlineText = `${story.headline || ''} ${(story.leadParagraph || '').slice(0, 140)}`.toLowerCase();
  const hint = typeof (story as any).targetPageHint === 'number' ? (story as any).targetPageHint : 0;

  if (story.isBreaking || /front|a1|lead|ముఖ్యాంశ/.test(cat)) return 0;

  // Check explicit category first, then strong headline/lead beat cues so mislabeled wire stories land in the right section
  if (
    /sport|cinema|entertain|cricket|movie|film|క్రీడ|సినిమా|వినోద/.test(cat) ||
    /క్రికెట్|టెస్టు|ఐపీఎల్|బుమ్రా|రోహిత్\s*శర్మ|కోహ్లీ|కివీస్|ట్రైలర్|పాట\s*విడుదల|సినిమా|నటుడు|హీరోయిన్|దర్శకుడు|bumrah|rohit\s*sharma|ipl\s*20|trailer|cinema/.test(
      headlineText
    )
  ) {
    return totalPages >= 8 ? 7 : Math.min(3, totalPages - 1);
  }

  if (
    /crime|law|court|police|నేర|కోర్టు/.test(cat) ||
    /చోరీ|అపహరణ|హత్య|ఆత్మహత్య|కాల్పు|హనీట్రాప్|అక్రమ\s*రవాణా|పోలీసుల\s*నిఘా|గంజాయి|డ్రగ్స్|arrest|murder|theft/.test(
      headlineText
    )
  ) {
    return totalPages >= 8 ? 5 : Math.min(2, totalPages - 1);
  }

  if (
    /business|econom|market|finance|agricult|farm|వ్యాపార|ఆర్థిక|వ్యవసాయ/.test(cat) ||
    /పెట్టుబడుల|ఈ-వేలం|రియల్\s*ఎస్టేట్|బ్యాంక్|ఆర్థిక|వ్యాపార|వ్యవసాయ|రైతు|ఓవర్సీస్\s*ఎంప్లాయ్|మార్కెట్|రూ\.\s*[0-9,]+\s*కోట్ల/.test(
      headlineText
    )
  ) {
    return totalPages >= 8 ? 4 : Math.min(3, totalPages - 1);
  }

  if (
    /tech|science|cultur|devotion|health|educat|విద్య|ఆరోగ్య|వైద్య|ఆధ్యాత్మిక|టెక్నాలజీ/.test(cat) ||
    /ఇన్‌స్టాగ్రామ్|ఇన్‌స్టా\s*ఫర్\s*టీవీ|యాప్|దీపోత్సవ|ఆసుపత్రి|వైద్య|విశ్వవిద్యాలయ|పాఠశాల|విద్యార్థి|టెక్నాలజీ|శాస్త్ర/.test(
      headlineText
    )
  ) {
    return totalPages >= 8 ? 6 : Math.min(2, totalPages - 1);
  }

  if (
    /district|mandal|rural|village|జిల్లా|గ్రామ|మండల|పంచాయతీ|సర్పంచ్/.test(cat) ||
    /జిల్లాలో|మండలం|పంచాయతీ|సర్పంచ్|ఏకగ్రీవ|కార్పొరేషన్\s*ఎన్నిక|బ్యాలెట్|వార్డు/.test(headlineText)
  ) {
    return totalPages >= 8 ? 3 : Math.min(2, totalPages - 1);
  }

  if (/region|state|local|metro|రాష్ట్రీయ|ప్రాంతీయ/.test(cat)) {
    return Math.min(2, totalPages - 1);
  }

  if (
    /politic|govern|national|parliament|assembly|రాజకీయ|జాతీ/.test(cat) ||
    /రాష్ట్రపతి\s*పాలన|డీలిమిటేషన్|లోక్‌సభ|పార్లమెంట్|అసెంబ్లీ|బీజేపీ|బీఆర్ఎస్|వైఎస్సార్సీపీ|టీడీపీ|జనసేన|కాంగ్రెస్|ప్రధాని\s*మోదీ|కేటీఆర్/.test(
      headlineText
    )
  ) {
    return Math.min(1, totalPages - 1);
  }

  if (/హైదరాబాద్|అమరావతి|తెలంగాణ|ఏపీలో|ఇందిరమ్మ/.test(headlineText)) {
    return Math.min(2, totalPages - 1);
  }

  if (hint >= 1 && hint <= totalPages) return hint - 1;
  return Math.min(3, totalPages - 1);
}

const TOPIC_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid', 'news', 'report', 'update', 'dispatch',
  'మరియు', 'నుంచి', 'నుండి', 'కోసం', 'మీద', 'ద్వారా', 'వద్ద', 'లో', 'పై', 'తో', 'కి', 'కు', 'గా', 'అని', 'ఉంది', 'చేశారు',
  'వ్యాఖ్యలు', 'సంచలన', 'ప్రకటన', 'విడుదల', 'ఏర్పాట్లు', 'విషయాలు', 'జిల్లాలో', 'రాష్ట్రంలో', 'భారీ', 'కొత్త', 'సమీక్ష',
  'నివేదిక', 'విశ్లేషణ', 'ప్రత్యేక', 'కథనం', 'వార్త', 'తెలుగు', 'సమాచారం', 'అధికారులు', 'ప్రభుత్వం',
]);

function extractHeadlineTopicTokens(story: NewsArticle): string[] {
  const raw = `${story.headline || ''}`
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !TOPIC_STOPWORDS.has(t));
  return Array.from(new Set(raw));
}

function areStoriesSameTopicCluster(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  let shared = 0;
  for (const t of tokensA) {
    if (setB.has(t)) shared++;
  }
  if (shared < 2) return false;
  const unionSize = new Set([...tokensA, ...tokensB]).size;
  const jaccard = shared / Math.max(1, unionSize);
  return jaccard >= 0.52 || (shared >= 3 && jaccard >= 0.38);
}

/**
 * Separates over-clustered stories on the exact same topic/subject so an edition doesn't
 * stack 3 near-identical reports on the same player, match, or political quote together.
 * Excess stories are kept in `deferred` as a last-resort reserve if pages still need content.
 */
function partitionByTopicDiversity(entries: ScoredStoryEntry[]): {
  primary: ScoredStoryEntry[];
  deferred: ScoredStoryEntry[];
} {
  const primary: ScoredStoryEntry[] = [];
  const deferred: ScoredStoryEntry[] = [];
  const clusters: { tokens: string[]; count: number }[] = [];

  for (const entry of entries) {
    const tokens = extractHeadlineTopicTokens(entry.story);
    const matchedCluster = clusters.find((c) => areStoriesSameTopicCluster(c.tokens, tokens));
    if (matchedCluster) {
      if (matchedCluster.count >= 2) {
        deferred.push(entry);
        continue;
      }
      matchedCluster.count += 1;
      primary.push(entry);
    } else {
      clusters.push({ tokens, count: 1 });
      primary.push(entry);
    }
  }

  return { primary, deferred };
}

/**
 * Chooses varied horizontal column partitions for each dynamic deck based on page column count,
 * deck index, and the remaining stories' lengths.
 */
function pickDynamicDeckGroups(
  columnCount: number,
  pageNumber: number,
  deckIndex: number,
  remainingPool: ScoredStoryEntry[]
): ColumnGroupSpec[] {
  const avgChars =
    remainingPool.length > 0
      ? remainingPool.slice(0, 8).reduce((s, e) => s + (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).length, 0) /
        Math.min(8, remainingPool.length)
      : 700;

  if (columnCount >= 8) {
    if (deckIndex === 0) {
      if (pageNumber === 1) {
        return [
          { columnStart: 1, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
          { columnStart: 2, columnSpan: 5, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 7, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
        ];
      }
      if (pageNumber % 3 === 2) {
        return [
          { columnStart: 1, columnSpan: 4, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 5, columnSpan: 4, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'right' },
        ];
      }
      if (pageNumber % 3 === 0) {
        return [
          { columnStart: 1, columnSpan: 5, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 6, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
        ];
      }
      return [
        { columnStart: 1, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 4, columnSpan: 5, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
      ];
    }

    const widePatterns: ColumnGroupSpec[][] = [
      [
        { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 3, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 6, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'right', showBullets: true },
      ],
      [
        { columnStart: 1, columnSpan: 4, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left', showBullets: true },
        { columnStart: 5, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 7, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
      ],
      [
        { columnStart: 1, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 4, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'right' },
        { columnStart: 7, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
      ],
      [
        { columnStart: 1, columnSpan: 5, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left', showBullets: true },
        { columnStart: 6, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'right' },
      ],
    ];
    const compactPatterns: ColumnGroupSpec[][] = [
      [
        { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 3, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 5, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 7, columnSpan: 2, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
      ],
      [
        { columnStart: 1, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 4, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 6, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 8, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
      ],
    ];
    const shortCount = remainingPool.filter(
      (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length < 380
    ).length;
    const longCount = remainingPool.filter(
      (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length >= 460
    ).length;
    if (remainingPool.length <= 5 && longCount >= 2) {
      const sparseWide: ColumnGroupSpec[][] = [
        [
          { columnStart: 1, columnSpan: 5, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 6, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'right' },
        ],
        [
          { columnStart: 1, columnSpan: 4, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
          { columnStart: 5, columnSpan: 4, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'right' },
        ],
      ];
      return sparseWide[(deckIndex + pageNumber) % sparseWide.length];
    }
    const useCompact = avgChars < 600 || (shortCount > longCount && shortCount >= 2);
    const bank = useCompact ? compactPatterns : widePatterns;
    return bank[(deckIndex + pageNumber) % bank.length];
  }

  if (columnCount >= 6) {
    if (deckIndex === 0) {
      return [
        { columnStart: 1, columnSpan: 4, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
        { columnStart: 5, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
      ];
    }
    const patterns6: ColumnGroupSpec[][] = [
      [
        { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: false, imgPlacement: 'none' },
        { columnStart: 3, columnSpan: 2, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 5, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
      ],
      [
        { columnStart: 1, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 4, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: false, imgPlacement: 'none' },
      ],
    ];
    return patterns6[(deckIndex + pageNumber) % patterns6.length];
  }

  if (columnCount === 5) {
    if (deckIndex === 0) {
      return [
        { columnStart: 1, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'top', showBullets: true },
        { columnStart: 4, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
      ];
    }
    return deckIndex % 2 === 1
      ? [
          { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: false, imgPlacement: 'none' },
          { columnStart: 3, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
        ]
      : [
          { columnStart: 1, columnSpan: 3, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'left' },
          { columnStart: 4, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: false, imgPlacement: 'none' },
        ];
  }

  // 4-Column A4
  if (deckIndex === 0) {
    return [
      { columnStart: 1, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
      { columnStart: 4, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
    ];
  }
  return [
    { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
    { columnStart: 3, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: false, imgPlacement: 'none' },
  ];
}

export class PagePlanningEngine {
  /**
   * Pre-computes compact layout metrics (character count, photo aspect/height hints)
   * for incoming stories so PageDesignerPage can backfill Firestore cleanly.
   */
  public static computeStoryLayoutMetrics(story: NewsArticle, grid: PageGrid) {
    const fullBody = `${story.leadParagraph || ''} ${story.bodyContent || ''}`.trim();
    const hasImage = Boolean(resolveArticleImage(story));
    const singleColMeasure = Math.max(100, (grid.contentWidth || 1040) / Math.max(1, grid.columnCount || 8));
    const scriptRaw = detectIndicScript(`${story.headline || ''} ${fullBody}`);
    const script: 'en' | 'indic' | 'te' = scriptRaw === 'te' ? 'te' : scriptRaw === 'en' ? 'en' : 'indic';
    const est1 = measureStoryNaturalHeightPx({ story, columnSpan: 1, widthPx: singleColMeasure, role: 'STANDARD', imgPlacement: hasImage ? 'top' : 'none', showBullets: false, pageNumber: 1 });
    const est2 = measureStoryNaturalHeightPx({ story, columnSpan: 2, widthPx: singleColMeasure * 2, role: 'STANDARD', imgPlacement: hasImage ? 'top' : 'none', showBullets: false, pageNumber: 1 });
    const est3 = measureStoryNaturalHeightPx({ story, columnSpan: 3, widthPx: singleColMeasure * 3, role: 'FEATURE', imgPlacement: hasImage ? 'left' : 'none', showBullets: false, pageNumber: 1 });
    const est4 = measureStoryNaturalHeightPx({ story, columnSpan: 4, widthPx: singleColMeasure * 4, role: 'LEAD', imgPlacement: hasImage ? 'left' : 'none', showBullets: false, pageNumber: 1 });
    return {
      computedAt: new Date().toISOString(),
      script,
      charCount: fullBody.length,
      hasImage,
      recommendedHeadlinePx: {
        col1: est1.headlineSizePt,
        col2: est2.headlineSizePt,
        col3: est3.headlineSizePt,
        col4: est4.headlineSizePt,
      },
      estimatedHeightPx: {
        col1: est1.naturalHeight,
        col2: est2.naturalHeight,
        col3: est3.naturalHeight,
        col4: est4.naturalHeight,
      },
      photoBoundsPx: {
        minH: 58,
        defaultH: est2.recommendedPhotoH || 96,
        maxH: est4.recommendedPhotoH || 235,
      },
    };
  }

  /**
   * Deterministically plans and composes a complete multi-page newspaper layout.
   */
  public static planEditionLayout(input: PagePlanningInput): PagePlanningOutput {
    const {
      edition,
      template,
      stories,
      storyPriorities = {},
      advertisements = [],
      existingPlacements = [],
      targetPageCount,
      preserveLocks = true,
    } = input;

    const grid = GridCalculationService.calculatePageGrid(template);
    const totalPages = Math.max(1, targetPageCount || edition.pageCount || edition.totalPages || 2);
    const scale = template.pageWidthMm > 0 ? grid.pageWidth / template.pageWidthMm : GridCalculationService.MM_TO_PX_RATIO;
    const editionScript = detectIndicScript(
      (stories || []).slice(0, 5).map((s) => `${s.headline || ''} ${s.bodyContent || ''}`).join(' ') || edition.brandName || '',
      (edition as any).language
    );

    // 1. Initialize page structures
    const pages: NewspaperPage[] = [];
    for (let pNum = 1; pNum <= totalPages; pNum++) {
      const pageId = `page-${edition.editionId}-${pNum}`;
      pages.push({
        pageId,
        editionId: edition.editionId,
        tenantId: edition.tenantId,
        pageNumber: pNum,
        sectionName: getSectionNameForPage(pNum, editionScript, totalPages),
        templateId: template.templateId,
        layoutVersion: 1,
        blocks: [],
        adPlacements: [],
        occupiedArea: 0,
        diagnostics: {
          status: 'balanced',
          occupiedAreaPercent: 0,
          whitespacePercent: 100,
          visualWeight: { topHalf: 0, bottomHalf: 0, leftHalf: 0, rightHalf: 0 },
          headlineHierarchy: { leadFound: false, leadFontSize: 0, secondaryLeadFound: false, ratio: 1, verdict: 'Empty' },
          imageBalance: { imageAreaPercent: 0, count: 0 },
          errors: [],
          warnings: [],
          info: [],
          canFinalize: false,
        },
        status: 'auto_planned',
      });
    }

    // Track occupied logical grid slots per page
    const pageOccupiedSlots: Map<string, { columnStart: number; columnSpan: number; rowStart: number; rowSpan: number }[]> =
      new Map();
    pages.forEach((p) => {
      const initialSlots: { columnStart: number; columnSpan: number; rowStart: number; rowSpan: number }[] = [];
      if (p.pageNumber === 1 && (!template.allowedModules || template.allowedModules.includes('masthead'))) {
        const requiredTopPx =
          scale >= 3.0
            ? Math.max(196, Math.round((template.headerHeightMm || 42.3) * scale) + 12)
            : (template.headerHeightMm * GridCalculationService.MM_TO_PX_RATIO || 68) + grid.margins.top;
        const mastheadRows = Math.max(1, Math.ceil((requiredTopPx - grid.margins.top) / grid.baselineGrid));
        initialSlots.push({
          columnStart: 1,
          columnSpan: grid.columnCount,
          rowStart: 0,
          rowSpan: mastheadRows,
        });
      } else if (p.pageNumber > 1 && scale >= 3.0) {
        // Inner page folio header (top: 22px, height: 40px -> ends 62px; stories start >= 74px)
        const folioRows = Math.max(1, Math.ceil((74 - grid.margins.top) / grid.baselineGrid));
        initialSlots.push({
          columnStart: 1,
          columnSpan: grid.columnCount,
          rowStart: 0,
          rowSpan: folioRows,
        });
      }
      pageOccupiedSlots.set(p.pageId, initialSlots);
    });

    const finalPlacements: ArticlePlacement[] = [];
    const finalAdPlacements: AdvertisementPlacement[] = [];
    let lockedPreservedCount = 0;

    // 2. Place Advertisements first as immovable hard constraints
    for (const ad of advertisements) {
      const targetPage = pages.find((p) => p.pageId === ad.pageId) || pages[0];
      const pageAds = targetPage.adPlacements || [];

      const colBounds = GridCalculationService.calculateColumnBounds(grid, ad.columnStart, ad.columnSpan);
      const rowBounds = GridCalculationService.calculateBaselinePosition(grid, ad.rowStart, ad.rowSpan);
      const resolvedWidth = ad.width && ad.width > 0 ? ad.width : colBounds.width;
      const syncedColSpan =
        ad.width && ad.width > 0
          ? Math.max(
              1,
              Math.min(
                grid.columnCount,
                Math.round((resolvedWidth + grid.gutterWidth) / (grid.columnWidth + grid.gutterWidth))
              )
            )
          : ad.columnSpan;

      const placedAd: AdvertisementPlacement = {
        ...ad,
        columnSpan: syncedColSpan,
        x: ad.x && ad.x > 0 ? ad.x : colBounds.x,
        y: ad.y && ad.y > 0 ? ad.y : rowBounds.y,
        width: resolvedWidth,
        height: ad.height && ad.height > 0 ? ad.height : rowBounds.height,
      };

      pageAds.push(placedAd);
      targetPage.adPlacements = pageAds;
      finalAdPlacements.push(placedAd);

      const slots = pageOccupiedSlots.get(targetPage.pageId) || [];
      slots.push({
        columnStart: ad.columnStart,
        columnSpan: ad.columnSpan,
        rowStart: ad.rowStart,
        rowSpan: ad.rowSpan,
      });
    }

    // 3. Preserve Editor Locked Blocks
    const lockedStoryIds = new Set<string>();
    if (preserveLocks && existingPlacements.length > 0) {
      for (const existing of existingPlacements) {
        if (existing.locked === true) {
          lockedStoryIds.add(existing.newsId);
          lockedPreservedCount++;

          const targetPage = pages.find((p) => p.pageId === existing.pageId) || pages[0];
          targetPage.blocks.push(existing);
          finalPlacements.push(existing);

          const slots = pageOccupiedSlots.get(targetPage.pageId) || [];
          slots.push({
            columnStart: existing.columnStart,
            columnSpan: existing.columnSpan,
            rowStart: existing.rowStart,
            rowSpan: existing.rowSpan,
          });
        }
      }
    }

    // 4. Rank Candidate Stories by Editorial Importance
    const candidates = stories.filter((s) => !lockedStoryIds.has(s.articleId));
    const scoredStories: ScoredStoryEntry[] = candidates.map((story) => {
      const pOverride = storyPriorities[story.articleId];
      const editorialPriority = pOverride?.editorialPriority ?? (story.editorialStatus === 'approved' ? 8 : 6);
      const isBreaking =
        pOverride?.breakingStatus ??
        (story.isBreaking === true ||
          story.category === 'Front Page (A1)' ||
          story.category === 'ముఖ్యాంశాలు' ||
          story.headline.toLowerCase().includes('breaking'));
      const resolvedImg = resolveArticleImage(story);
      const hasImage = !!resolvedImg;
      const wordCount = story.wordCount || 800;

      const fullBodyLen = `${story.leadParagraph || ''} ${story.bodyContent || ''}`.trim().length;
      const headlineAndLead = `${story.headline || ''} ${story.leadParagraph || ''} ${story.category || ''}`;
      const isMajorLeaderOrPolicy =
        /మోదీ|modi|చంద్రబాబు|chandrababu|రేవంత్|revanth|పవన్|pawan|జగన్|jagan|కేసీఆర్|kcr|కేటీఆర్|ktr|కేబినెట్|cabinet|సుప్రీంకోర్టు|supreme court|హైకోర్టు|high court|పార్లమెంట్|parliament|అసెంబ్లీ|assembly|బడ్జెట్|budget|పథకం|scheme|విధానం|policy/i.test(
          headlineAndLead
        );

      let score = editorialPriority * 15;
      score += typeof (story as any).newsScore === 'number' ? (story as any).newsScore * 4 : 200;
      score += typeof (story as any).publicInterestScore === 'number' ? (story as any).publicInterestScore * 2 : 100;
      if (isBreaking) score += 220;
      if (isMajorLeaderOrPolicy) score += 180;
      if (fullBodyLen >= 900) score += 140;
      else if (fullBodyLen >= 500) score += 80;
      else if (fullBodyLen < 240) score -= 120;
      if (story.authorType === 'syndicated') score += 45;
      if (hasImage) score += 40;
      if (story.category === 'Front Page (A1)' || story.category === 'ముఖ్యాంశాలు') score += 120;
      if (pOverride?.publisherPriority) score += pOverride.publisherPriority * 10;
      if (pOverride?.editorOverridePriority) score += pOverride.editorOverridePriority * 25;

      const priority: StoryLayoutPriority = {
        editorialPriority,
        breakingStatus: isBreaking,
        articleType: story.category || 'General News',
        freshnessHours: 2,
        section: story.printPageSection || 'Front Page',
        wordCount,
        hasImage,
        publisherPriority: pOverride?.publisherPriority ?? 5,
        editorOverridePriority: pOverride?.editorOverridePriority,
        calculatedScore: score,
      };

      return { story, priority, score };
    });

    // Deterministic sort: highest score first; break ties by articleId
    scoredStories.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.story.articleId.localeCompare(b.story.articleId);
    });

    const unplacedStories: { story: NewsArticle; reason: string }[] = [];
    let leadStoryId: string | undefined;

    // 5A. Modular Multi-Page Broadsheet / Tabloid / A4 Composer for all standard scale >= 3 editions
    if (scoredStories.length >= 1 && scale >= 3.0) {
      return this.composeModularMultiPageLayout({
        edition,
        template,
        grid,
        pages,
        scoredStories,
        existingPlacements,
        finalPlacements,
        finalAdPlacements,
        lockedPreservedCount,
        totalPages,
      });
    }

    // 5B. Compact Sequential Grid Composer (preserves 100% compatibility for small story sets <= 8 or compact templates)
    const maxRowsPerPage = Math.max(25, Math.floor(grid.contentHeight / grid.baselineGrid) - 3);

    for (let i = 0; i < scoredStories.length; i++) {
      const { story, priority } = scoredStories[i];
      let role: StoryLayoutRole = 'STANDARD';
      let targetColSpan = 2;
      let targetRowSpan = 14;
      let headlineSizePt = 16;
      let bodyFontSizePt = 9.5;
      let imagePlacement: 'top' | 'left' | 'right' | 'bottom' | 'hero' | 'none' = priority.hasImage ? 'top' : 'none';

      if (i === 0 && !leadStoryId) {
        role = 'LEAD';
        leadStoryId = story.articleId;
        targetColSpan = grid.columnCount >= 8 ? 5 : grid.columnCount >= 6 ? 4 : 3;
        targetRowSpan = Math.min(maxRowsPerPage - 6, 26);
        headlineSizePt = 36;
        bodyFontSizePt = 10;
        imagePlacement = priority.hasImage ? 'hero' : 'none';
      } else if (i === 1) {
        role = 'SECONDARY_LEAD';
        targetColSpan = grid.columnCount >= 8 ? 3 : 2;
        targetRowSpan = Math.min(maxRowsPerPage - 10, 18);
        headlineSizePt = 24;
        imagePlacement = priority.hasImage ? 'top' : 'none';
      } else if (i < 4) {
        role = 'FEATURE';
        targetColSpan = grid.columnCount >= 8 ? 3 : 2;
        targetRowSpan = 15;
        headlineSizePt = 20;
      } else if (i < 8) {
        role = 'STANDARD';
        targetColSpan = 2;
        targetRowSpan = 12;
        headlineSizePt = 16;
      } else {
        role = 'BRIEF';
        targetColSpan = 1;
        targetRowSpan = 8;
        headlineSizePt = 13;
        imagePlacement = 'none';
      }

      const textFitting = BodyTextFittingService.fitBodyText({
        bodyText: (story as any).bodyText || story.content || story.summary || '',
        columnWidthPx: grid.columnWidth,
        columnSpan: targetColSpan,
        availableHeightPx: 1200,
        fontSizePt: bodyFontSizePt,
      });
      const estimatedHeadlineH = headlineSizePt > 30 ? 65 : headlineSizePt > 20 ? 45 : 32;
      const estimatedImgH = imagePlacement !== 'none' ? (role === 'LEAD' ? 165 : 105) : 0;
      const contentNeededHeight = estimatedHeadlineH + estimatedImgH + textFitting.requiredHeightPx + 40;
      const dynamicRowSpan = Math.max(6, Math.ceil(contentNeededHeight / grid.baselineGrid));

      if (role === 'LEAD') {
        targetRowSpan = Math.min(maxRowsPerPage - 6, Math.max(18, dynamicRowSpan));
      } else if (role === 'SECONDARY_LEAD') {
        targetRowSpan = Math.min(maxRowsPerPage - 10, Math.max(12, dynamicRowSpan));
      } else {
        targetRowSpan = Math.min(maxRowsPerPage - 12, dynamicRowSpan);
      }

      const prevDraft = existingPlacements.find((p) => p.newsId === story.articleId);
      if (prevDraft && prevDraft.editorOverride?.isOverridden) {
        if (prevDraft.editorOverride.columnSpan) targetColSpan = prevDraft.editorOverride.columnSpan;
        if (prevDraft.editorOverride.layoutRole) role = prevDraft.editorOverride.layoutRole;
        if (prevDraft.editorOverride.headlineSize) headlineSizePt = prevDraft.editorOverride.headlineSize;
        if (prevDraft.editorOverride.bodyFontSize) bodyFontSizePt = prevDraft.editorOverride.bodyFontSize;
        if (prevDraft.editorOverride.imagePlacement && prevDraft.editorOverride.imagePlacement !== 'middle') {
          imagePlacement = prevDraft.editorOverride.imagePlacement;
        }
      }

      let placed = false;
      const preferredPageIdx = resolveTargetPageIndexForStory(story, pages.length);
      const orderedPages =
        pages.length > 1
          ? [pages[preferredPageIdx], ...pages.filter((_, idx) => idx !== preferredPageIdx)]
          : pages;
      for (const page of orderedPages) {
        const slots = pageOccupiedSlots.get(page.pageId) || [];
        let slot = GridCalculationService.findNextAvailableSlot(
          grid,
          targetColSpan,
          targetRowSpan,
          slots,
          maxRowsPerPage
        );

        if (!slot && targetColSpan > 2 && role !== 'LEAD') {
          targetColSpan -= 1;
          slot = GridCalculationService.findNextAvailableSlot(
            grid,
            targetColSpan,
            targetRowSpan,
            slots,
            maxRowsPerPage
          );
        }
        if (!slot && targetColSpan > 1 && role !== 'LEAD') {
          targetColSpan -= 1;
          slot = GridCalculationService.findNextAvailableSlot(
            grid,
            targetColSpan,
            targetRowSpan,
            slots,
            maxRowsPerPage
          );
        }
        if (!slot && role !== 'LEAD') {
          const reducedRows = Math.max(8, targetRowSpan - 6);
          slot = GridCalculationService.findNextAvailableSlot(
            grid,
            targetColSpan,
            reducedRows,
            slots,
            maxRowsPerPage
          );
          if (slot) {
            targetRowSpan = reducedRows;
          }
        }

        if (slot) {
          const colBounds = GridCalculationService.calculateColumnBounds(grid, slot.columnStart, targetColSpan);
          const rowBounds = GridCalculationService.calculateBaselinePosition(grid, slot.rowStart, targetRowSpan);

          const headlineFit = HeadlineFittingService.fitHeadline({
            headlineText: story.headline,
            availableWidthPx: colBounds.width,
            maxLines: role === 'LEAD' ? 3 : 2,
            minFontSizePt: Math.max(12, headlineSizePt - 6),
            maxFontSizePt: headlineSizePt,
          });

          const bodyFit = BodyTextFittingService.fitBodyText({
            bodyText: story.bodyContent || story.leadParagraph || '',
            columnWidthPx: grid.columnWidth,
            columnSpan: targetColSpan,
            availableHeightPx: Math.max(40, rowBounds.height - headlineFit.estimatedHeightPx - 30),
            fontSizePt: bodyFontSizePt,
          });

          const imgGeometry = ImageLayoutEngine.computeImageGeometry(
            colBounds.width,
            rowBounds.height,
            role,
            priority.hasImage
          );

          const placementRecord: ArticlePlacement = {
            placementId: `pl-${edition.editionId}-${story.articleId}`,
            editionId: edition.editionId,
            pageId: page.pageId,
            tenantId: edition.tenantId,
            newsId: story.articleId,
            articleTitle: story.headline,
            headlineHighlight: (story as any).headlineHighlight,
            subheadline: story.subheadline,
            byline: story.byline,
            category: story.category,
            leadParagraph: story.leadParagraph,
            bodyContent: story.bodyContent,
            x: colBounds.x,
            y: rowBounds.y,
            width: colBounds.width,
            height: rowBounds.height,
            columnStart: slot.columnStart,
            columnSpan: targetColSpan,
            rowStart: slot.rowStart,
            rowSpan: targetRowSpan,
            headlineSize: headlineFit.fontSizePt,
            bodyFontSize: bodyFontSizePt,
            imagePlacement,
            imageCrop: imgGeometry?.crop,
            imageUrl: resolveArticleImage(story) || ARCHIVE_PHOTO_FALLBACK_SVG,
            imageCaption: (story as any).imageCaption || `Staff report dispatch on ${story.category || 'news beat'}.`,
            priority,
            layoutRole: role,
            status: 'placed',
            locked: false,
            editorOverride: prevDraft?.editorOverride,
            generatedValue: {
              columnStart: slot.columnStart,
              columnSpan: targetColSpan,
              headlineSize: headlineFit.fontSizePt,
              bodyFontSize: bodyFontSizePt,
              layoutRole: role,
              pageId: page.pageId,
            },
            finalValue: {
              columnStart: slot.columnStart,
              columnSpan: targetColSpan,
              headlineSize: headlineFit.fontSizePt,
              bodyFontSize: bodyFontSizePt,
              layoutRole: role,
              pageId: page.pageId,
            },
            diagnostics: {
              headlineFits: headlineFit.fitStatus !== 'needs_editorial_shortening',
              bodyFits: bodyFit.fitsWithinBlock,
              imageFits: true,
              overflowWords: bodyFit.overflowWordsEstimate,
              warnings: bodyFit.isOverflow ? [bodyFit.continuationNote || 'Body text overflows block.'] : [],
            },
          };

          slots.push({
            columnStart: slot.columnStart,
            columnSpan: targetColSpan,
            rowStart: slot.rowStart,
            rowSpan: targetRowSpan,
          });

          page.blocks.push(placementRecord);
          finalPlacements.push(placementRecord);
          placed = true;
          break;
        }
      }

      if (!placed) {
        unplacedStories.push({
          story,
          reason: `Insufficient remaining column space across all ${totalPages} pages for ${targetColSpan}-column ${role} block.`,
        });
      }
    }

    // 6. Run page balance diagnostics for each page
    for (const page of pages) {
      const pagePlacements = finalPlacements.filter((p) => p.pageId === page.pageId);
      const pageAds = finalAdPlacements.filter((ad) => ad.pageId === page.pageId);
      const diagnostics = PageBalanceService.evaluatePage(grid, pagePlacements, pageAds);

      page.blocks = pagePlacements;
      page.occupiedArea = diagnostics.occupiedAreaPercent;
      page.diagnostics = diagnostics;
    }

    return {
      pages,
      placements: finalPlacements,
      adPlacements: finalAdPlacements,
      unplacedStories,
      summary: {
        totalPages: pages.length,
        placedCount: finalPlacements.length,
        unplacedCount: unplacedStories.length,
        lockedPreservedCount,
        leadStoryId,
      },
    };
  }

  /**
   * Composes balanced, editorial-grade broadsheet / tabloid / A4 newspaper pages
   * with multi-column hierarchy, photo diversity, subheadlines, zero masthead/folio overlaps,
   * zero text walls, and even story distribution across every page.
   */
  private static composeModularMultiPageLayout(params: {
    edition: NewspaperEdition;
    template: NewspaperTemplate;
    grid: PageGrid;
    pages: NewspaperPage[];
    scoredStories: ScoredStoryEntry[];
    existingPlacements: ArticlePlacement[];
    finalPlacements: ArticlePlacement[];
    finalAdPlacements: AdvertisementPlacement[];
    lockedPreservedCount: number;
    totalPages: number;
  }): PagePlanningOutput {
    const {
      edition,
      template,
      grid,
      pages,
      scoredStories,
      existingPlacements,
      finalPlacements,
      finalAdPlacements,
      lockedPreservedCount,
      totalPages,
    } = params;

    const placedNewsIds = new Set<string>(finalPlacements.map((p) => p.newsId));
    const availablePool = scoredStories.filter((e) => !placedNewsIds.has(e.story.articleId));
    const unplacedStories: { story: NewsArticle; reason: string }[] = [];

    const formatRule = getPaperFormatRule(template.format, grid.columnCount);
    const scaleFactor = template.pageWidthMm > 0 ? grid.pageWidth / template.pageWidthMm : GridCalculationService.MM_TO_PX_RATIO;
    const editionScript = detectIndicScript(
      (availablePool || []).slice(0, 5).map((s) => `${s.story.headline || ''} ${s.story.bodyContent || ''}`).join(' ') || edition.brandName || '',
      (edition as any).language
    );
    const lockedBodyFontPx = getLockedBodyTypography(editionScript).fontSizePx;
    const maxPerPage = grid.columnCount >= 8 ? 24 : grid.columnCount >= 6 ? 14 : grid.columnCount === 5 ? 10 : 8;

    const storyTextLen = (s: ScoredStoryEntry) =>
      ((s.story.leadParagraph || '') + ' ' + (s.story.bodyContent || '')).trim().length;

    const estimateStoryAreaPx = (entry: ScoredStoryEntry): number => {
      const len = storyTextLen(entry);
      const span = len >= 850 ? Math.min(4, grid.columnCount) : len >= 420 ? Math.min(3, grid.columnCount) : Math.min(2, grid.columnCount);
      const colW = calculateBroadsheetFlushXBounds(grid, 1, span).width;
      const m = measureStoryNaturalHeightPx({
        story: entry.story,
        columnSpan: span,
        widthPx: colW,
        role: len >= 850 ? 'FEATURE' : 'STANDARD',
        imgPlacement: entry.priority.hasImage ? (span >= 3 ? 'left' : 'top') : 'none',
        showBullets: false,
        pageNumber: 2,
      });
      return colW * m.naturalHeight;
    };

    // Enforce topic diversity so 3+ reports on the exact same player/match/event don't crowd a page;
    // keep deferred duplicates in reserve only if pages still need extra stories to avoid blanks.
    const { primary: diversePrimary, deferred: deferredTopicPool } = partitionByTopicDiversity(availablePool);
    const primaryPool: ScoredStoryEntry[] =
      diversePrimary.length >= totalPages ? diversePrimary : [...diversePrimary, ...deferredTopicPool];
    const reserveFromTopics: ScoredStoryEntry[] =
      diversePrimary.length >= totalPages ? deferredTopicPool : [];

    // Category-to-Page Routing + Area-Budgeted Distribution + Zero-Blank-Page Guarantee
    const pageStoryBatches: BatchItem[][] = Array.from({ length: totalPages }, () => []);
    const pageBatchEstArea: number[] = Array.from({ length: totalPages }, () => 0);
    const assignedIds = new Set<string>();

    const footerBottomMargin = Math.max(16, grid.margins.bottom - 10);
    const footerHeight = 20;
    const footerTop = grid.pageHeight - footerBottomMargin - footerHeight;
    const pageUsableAreaBudget = pages.map((p) => {
      const sY =
        p.pageNumber === 1
          ? Math.max(
              formatRule.page1StoryStartY,
              Math.round((template.headerHeightMm || 42.3) * scaleFactor) + formatRule.mastheadClearanceGapPx
            )
          : Math.max(formatRule.innerPageStoryStartY, 72);
      const eY =
        p.pageNumber === totalPages
          ? Math.max(sY + 200, footerTop - Math.max(58, formatRule.imprintReserveHeightPx - 8))
          : Math.max(sY + 200, footerTop - 6);
      const adArea = (p.adPlacements || []).reduce((sum, ad) => sum + ad.width * ad.height, 0);
      return Math.max(grid.contentWidth * 400, (grid.contentWidth * (eY - sY) - adArea) * 0.96);
    });

    const assignToPage = (pIdx: number, entry: ScoredStoryEntry) => {
      if (assignedIds.has(entry.story.articleId)) return false;
      assignedIds.add(entry.story.articleId);
      pageStoryBatches[pIdx].push({ ...entry });
      pageBatchEstArea[pIdx] += estimateStoryAreaPx(entry);
      return true;
    };

    const overflowEntries: ScoredStoryEntry[] = [];
    for (const entry of primaryPool) {
      const targetIdx = resolveTargetPageIndexForStory(entry.story, totalPages);
      const underArea = pageBatchEstArea[targetIdx] < pageUsableAreaBudget[targetIdx];
      if (pageStoryBatches[targetIdx].length < maxPerPage && (underArea || pageStoryBatches[targetIdx].length < 4)) {
        assignToPage(targetIdx, entry);
      } else if (
        targetIdx === 0 &&
        totalPages >= 2 &&
        pageStoryBatches[1].length < maxPerPage &&
        pageBatchEstArea[1] < pageUsableAreaBudget[1]
      ) {
        assignToPage(1, entry);
      } else {
        overflowEntries.push(entry);
      }
    }

    // Ensure Page 1 has lead & top stories without stealing dedicated inner-page stories when pool is small
    const minFrontPageStories =
      primaryPool.length <= totalPages
        ? 1
        : primaryPool.length >= totalPages * 5 && grid.columnCount >= 8
        ? 7
        : Math.min(4, Math.max(1, primaryPool.length - (totalPages - 1)));
    if (pageStoryBatches[0].length < minFrontPageStories) {
      const needed = minFrontPageStories - pageStoryBatches[0].length;
      const promotable = primaryPool
        .filter((e) => !pageStoryBatches[0].some((f) => f.story.articleId === e.story.articleId))
        .filter((e) => {
          const tIdx = resolveTargetPageIndexForStory(e.story, totalPages);
          return tIdx === 0 || pageStoryBatches[tIdx].length > 3 || primaryPool.length <= totalPages * 2;
        })
        .slice(0, needed);
      for (const entry of promotable) {
        for (let pIdx = 1; pIdx < totalPages; pIdx++) {
          const idxInBatch = pageStoryBatches[pIdx].findIndex((x) => x.story.articleId === entry.story.articleId);
          if (idxInBatch !== -1) {
            pageStoryBatches[pIdx].splice(idxInBatch, 1);
            pageBatchEstArea[pIdx] = Math.max(0, pageBatchEstArea[pIdx] - estimateStoryAreaPx(entry));
            break;
          }
        }
        assignedIds.add(entry.story.articleId);
        pageStoryBatches[0].push({ ...entry });
        pageBatchEstArea[0] += estimateStoryAreaPx(entry);
      }
    }

    // Spill category overflow onto pages with lowest estimated area fill ratio (so sparse pages like Page 3 get filled!)
    const remainingOverflow: ScoredStoryEntry[] = [];
    for (const entry of overflowEntries) {
      const preferredIdx = resolveTargetPageIndexForStory(entry.story, totalPages);
      let bestPageIdx = -1;
      let lowestRatio = Infinity;
      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        if (pageStoryBatches[pIdx].length >= maxPerPage) continue;
        const ratio = pageBatchEstArea[pIdx] / Math.max(1, pageUsableAreaBudget[pIdx]);
        if (ratio >= 1.15 && pageStoryBatches[pIdx].length >= 4) continue;
        // Slight preference for same/adjacent section when fill ratios are close
        const sectionDistPenalty = Math.abs(pIdx - preferredIdx) * 0.04;
        const scoreRatio = ratio + sectionDistPenalty;
        if (scoreRatio < lowestRatio) {
          lowestRatio = scoreRatio;
          bestPageIdx = pIdx;
        }
      }
      if (bestPageIdx !== -1) {
        assignToPage(bestPageIdx, entry);
      } else {
        remainingOverflow.push(entry);
      }
    }

    // Zero-Blank-Page Guarantee across all pages when pool >= totalPages
    const minFrontKeep = Math.min(4, Math.max(1, primaryPool.length - Math.max(0, totalPages - 1)));
    const targetFloorStep1 = primaryPool.length >= totalPages ? 1 : 0;
    const targetFloorStep2 = primaryPool.length >= totalPages * 2 ? 2 : targetFloorStep1;
    const targetFloorStep3 = Math.min(maxPerPage, Math.max(targetFloorStep2, Math.floor(primaryPool.length / totalPages)));

    for (const floorGoal of [targetFloorStep1, targetFloorStep2, targetFloorStep3]) {
      if (floorGoal <= 0) continue;
      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        while (pageStoryBatches[pIdx].length < floorGoal) {
          let donorIdx = -1;
          let maxLen = floorGoal;
          for (let dIdx = 0; dIdx < totalPages; dIdx++) {
            const len = pageStoryBatches[dIdx].length;
            const minReserve = dIdx === 0 ? Math.max(2, minFrontKeep) : 2;
            if (dIdx !== pIdx && len > maxLen && len > minReserve - 1) {
              maxLen = len;
              donorIdx = dIdx;
            }
          }
          if (donorIdx === -1) break;
          const moved = pageStoryBatches[donorIdx].pop();
          if (moved) {
            pageBatchEstArea[donorIdx] = Math.max(0, pageBatchEstArea[donorIdx] - estimateStoryAreaPx(moved));
            pageStoryBatches[pIdx].push(moved);
            pageBatchEstArea[pIdx] += estimateStoryAreaPx(moved);
          } else break;
        }
      }
    }

    // Ensure every page gets >= 2 photo stories when enough photos exist (runs AFTER floor balancing so photos aren't popped away!)
    const totalPhotoCount = primaryPool.filter((e) => e.priority.hasImage).length;
    const minPhotosPerPage =
      totalPhotoCount >= totalPages * 2 ? 2 : totalPhotoCount >= totalPages ? 1 : 0;
    if (minPhotosPerPage > 0) {
      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        let currentPhotos = pageStoryBatches[pIdx].filter((b) => b.priority.hasImage).length;
        while (currentPhotos < minPhotosPerPage) {
          // 1. Check remainingOverflow for an unassigned photo story
          const ovIdx = remainingOverflow.findIndex((e) => e.priority.hasImage && !assignedIds.has(e.story.articleId));
          if (ovIdx !== -1) {
            const [picked] = remainingOverflow.splice(ovIdx, 1);
            assignToPage(pIdx, picked);
            currentPhotos++;
            continue;
          }
          // 2. Borrow a surplus photo story from a page with > minPhotosPerPage (keeping Page 1 >= 3 photos)
          let donorPageIdx = -1;
          let donorPhotosMax = 0;
          for (let dIdx = 0; dIdx < totalPages; dIdx++) {
            if (dIdx === pIdx) continue;
            const dPhotos = pageStoryBatches[dIdx].filter((b) => b.priority.hasImage).length;
            const minKeepPhotos = dIdx === 0 ? Math.max(3, minPhotosPerPage) : minPhotosPerPage;
            if (dPhotos > minKeepPhotos && dPhotos > donorPhotosMax) {
              donorPhotosMax = dPhotos;
              donorPageIdx = dIdx;
            }
          }
          if (donorPageIdx === -1) break;
          const donorItemIdx = pageStoryBatches[donorPageIdx].findIndex((b, idx) => idx > 0 && b.priority.hasImage);
          if (donorItemIdx === -1) break;
          const [movedPhoto] = pageStoryBatches[donorPageIdx].splice(donorItemIdx, 1);
          pageBatchEstArea[donorPageIdx] = Math.max(0, pageBatchEstArea[donorPageIdx] - estimateStoryAreaPx(movedPhoto));
          pageStoryBatches[pIdx].unshift(movedPhoto);
          pageBatchEstArea[pIdx] += estimateStoryAreaPx(movedPhoto);
          currentPhotos++;

          // Balance donor back with a non-photo item from pIdx if pIdx already has enough stories
          const nonPhotoIdx = pageStoryBatches[pIdx].findIndex((b) => !b.priority.hasImage && !b.continuedFromPage);
          if (nonPhotoIdx !== -1 && pageStoryBatches[pIdx].length > 5) {
            const [swapBack] = pageStoryBatches[pIdx].splice(nonPhotoIdx, 1);
            pageStoryBatches[donorPageIdx].push(swapBack);
          }
        }
      }
    }

    // Sentence-Boundary Front-Page Continuation Split -> Zero Truncation
    if (totalPages >= 2 && NEWSPAPER_DESIGN_RULES.autoSplitFrontPageContinuation) {
      let splitCount = 0;
      for (let i = 0; i < pageStoryBatches[0].length && splitCount < 2; i++) {
        const item = pageStoryBatches[0][i];
        const rawFull = `${item.story.leadParagraph || ''} ${item.story.bodyContent || ''}`.trim();
        if (rawFull.length < NEWSPAPER_DESIGN_RULES.frontPageSplitThresholdChars) continue;
        const sentences = splitIntoJournalisticSentences(rawFull);
        if (sentences.length < 6) continue;
        const { frontSentences, continuationSentences } = splitStorySentencesForContinuation(
          sentences,
          NEWSPAPER_DESIGN_RULES.frontPageKeepChars
        );
        if (continuationSentences.length < 2) continue;

        pageStoryBatches[0][i] = {
          ...item,
          continuedOnPage: 2,
          story: {
            ...item.story,
            leadParagraph: frontSentences[0] || item.story.leadParagraph,
            bodyContent: frontSentences.slice(1).join(' '),
          },
        };
        pageStoryBatches[1].unshift({
          ...item,
          placementIdOverride: `pl-${edition.editionId}-${item.story.articleId}-cont`,
          continuedFromPage: 1,
          priority: { ...item.priority, hasImage: false },
          story: {
            ...item.story,
            leadParagraph: '',
            bodyContent: continuationSentences.join(' '),
            heroImageUrl: undefined,
            imageUrl: undefined,
            coverImageUrl: undefined,
          },
        });
        splitCount++;
      }
    }

    let leadStoryId: string | undefined;

    interface PageComposerState {
      page: NewspaperPage;
      startY: number;
      endY: number;
      curY: number;
      deckIndex: number;
      obstacleRects: { x: number; y: number; width: number; height: number }[];
      pageDrafts: DynamicPlacedDraft[];
      usedOnPage: Set<string>;
      fillerPlacements: NonNullable<NewspaperPage['fillerPlacements']>;
    }

    const pageStates: PageComposerState[] = [];
    const globalUsedStoryIds = new Set<string>(placedNewsIds);

    const runDecksForPage = (
      state: PageComposerState,
      candidatePool: BatchItem[],
      stopAtTargetRatio?: number
    ) => {
      const { page, endY, obstacleRects, pageDrafts, usedOnPage } = state;

      const overlapsObstacle = (rect: { x: number; y: number; width: number; height: number }) =>
        obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(rect, r, 2));

      const takeStoryForGroup = (group: ColumnGroupSpec): BatchItem | null => {
        const candidatesLeft = candidatePool.filter((s) => !usedOnPage.has(s.story.articleId));
        if (candidatesLeft.length === 0) return null;

        let pool = candidatesLeft;
        // Wide multi-column tracks (3+ cols) must strongly prefer substantial stories (>= 420 chars)
        if (group.columnSpan >= 3) {
          const longMatches = pool.filter((s) => storyTextLen(s) >= 420 || s.continuedFromPage);
          if (longMatches.length > 0) pool = longMatches;
        }
        if (group.preferPhoto) {
          const photoMatches = pool.filter((s) => s.priority.hasImage);
          if (photoMatches.length > 0) pool = photoMatches;
        } else if (group.columnSpan === 1) {
          const plainMatches = pool.filter((s) => !s.priority.hasImage);
          if (plainMatches.length > 0) pool = plainMatches;
        }

        const sorted = [...pool].sort((a, b) =>
          group.columnSpan >= 3
            ? storyTextLen(b) - storyTextLen(a)
            : group.columnSpan === 1
            ? storyTextLen(a) - storyTextLen(b)
            : storyTextLen(b) - storyTextLen(a)
        );
        const picked = sorted[0];
        if (!picked) return null;
        usedOnPage.add(picked.story.articleId);
        return picked;
      };

      const resolveUnblockedGroups = (rawGroups: ColumnGroupSpec[], yCur: number, probeH: number): ColumnGroupSpec[] => {
        const result: ColumnGroupSpec[] = [];
        for (const g of rawGroups) {
          const bounds = calculateBroadsheetFlushXBounds(grid, g.columnStart, g.columnSpan);
          if (!overlapsObstacle({ x: bounds.x, y: yCur, width: bounds.width, height: probeH })) {
            result.push(g);
            continue;
          }
          let runStart = -1;
          let runLen = 0;
          for (let c = g.columnStart; c < g.columnStart + g.columnSpan; c++) {
            const cBounds = calculateBroadsheetFlushXBounds(grid, c, 1);
            const colBlocked = overlapsObstacle({ x: cBounds.x, y: yCur, width: cBounds.width, height: probeH });
            if (!colBlocked) {
              if (runStart === -1) {
                runStart = c;
                runLen = 1;
              } else {
                runLen++;
              }
            } else {
              if (runStart !== -1 && runLen >= 1) {
                result.push({
                  columnStart: runStart,
                  columnSpan: runLen,
                  roleHint: runLen >= 3 ? g.roleHint || 'FEATURE' : 'STANDARD',
                  preferPhoto: runLen >= 2 ? g.preferPhoto : false,
                  imgPlacement: runLen >= 3 ? g.imgPlacement || 'left' : runLen === 2 ? 'top' : 'none',
                });
              }
              runStart = -1;
              runLen = 0;
            }
          }
          if (runStart !== -1 && runLen >= 1) {
            result.push({
              columnStart: runStart,
              columnSpan: runLen,
              roleHint: runLen >= 3 ? g.roleHint || 'FEATURE' : 'STANDARD',
              preferPhoto: runLen >= 2 ? g.preferPhoto : false,
              imgPlacement: runLen >= 3 ? g.imgPlacement || 'left' : runLen === 2 ? 'top' : 'none',
            });
          }
        }
        return result;
      };

      while (state.curY < endY - 95) {
        if (stopAtTargetRatio !== undefined) {
          const spanRatio = (state.curY - state.startY) / Math.max(1, endY - state.startY);
          if (spanRatio >= stopAtTargetRatio) break;
        }
        const remainingPoolForPage = candidatePool.filter((s) => !usedOnPage.has(s.story.articleId));
        if (remainingPoolForPage.length === 0) break;

        const remY = endY - state.curY;
        const shortStoriesLeft = remainingPoolForPage.filter((s) => storyTextLen(s) < 520).length;
        if (pageDrafts.length > 0 && remY < 125 && shortStoriesLeft < 1) {
          break;
        }

        const rawGroups = pickDynamicDeckGroups(grid.columnCount, page.pageNumber, state.deckIndex, remainingPoolForPage);
        const activeGroups = resolveUnblockedGroups(rawGroups, state.curY, Math.min(115, remY));
        if (activeGroups.length === 0) {
          const blockersHere = obstacleRects.filter((r) => state.curY >= r.y - 2 && state.curY < r.y + r.height);
          if (blockersHere.length > 0) {
            const nextClearY = Math.max(...blockersHere.map((r) => r.y + r.height)) + 4;
            if (nextClearY > state.curY) {
              state.curY = nextClearY;
              state.deckIndex++;
              continue;
            }
          }
          break;
        }

        const orderedGroups = [...activeGroups].sort((a, b) => b.columnSpan - a.columnSpan);
        const tracks: { group: ColumnGroupSpec; items: DynamicPlacedDraft[]; totalH: number; maxTrackY: number }[] = [];

        for (const group of orderedGroups) {
          const entry = takeStoryForGroup(group);
          if (!entry) continue;

          const { x, width } = calculateBroadsheetFlushXBounds(grid, group.columnStart, group.columnSpan);
          const obsBelow = obstacleRects
            .filter((r) => r.y > state.curY + 20 && r.x < x + width - 2 && r.x + r.width > x + 2)
            .map((r) => r.y - 4);
          const trackBottomLimit = Math.min(endY, ...obsBelow);
          const trackAvailH = trackBottomLimit - state.curY;
          if (trackAvailH < 105) {
            usedOnPage.delete(entry.story.articleId);
            continue;
          }

          const resolvedRole: StoryLayoutRole =
            group.roleHint ||
            (group.columnSpan >= 4 ? 'FEATURE' : group.columnSpan === 1 ? 'BRIEF' : 'STANDARD');
          const imgPlace: ArticlePlacement['imagePlacement'] = entry.priority.hasImage
            ? group.columnSpan >= 3
              ? group.imgPlacement === 'right'
                ? 'right'
                : 'left'
              : group.preferPhoto !== false
              ? 'top'
              : 'none'
            : 'none';

          const measured = measureStoryNaturalHeightPx({
            story: entry.story,
            columnSpan: group.columnSpan,
            widthPx: width,
            role: resolvedRole,
            imgPlacement: imgPlace,
            showBullets: Boolean(group.showBullets),
            pageNumber: page.pageNumber,
          });

          const jumpExtra = entry.continuedOnPage ? 18 : 0;
          const firstH = Math.min(trackAvailH, measured.naturalHeight + jumpExtra);
          const firstDraft: DynamicPlacedDraft = {
            entry,
            placementIdOverride: entry.placementIdOverride,
            columnStart: group.columnStart,
            columnSpan: group.columnSpan,
            x,
            width,
            y: state.curY,
            height: firstH,
            role: resolvedRole,
            headlineSizePt: measured.headlineSizePt,
            imgPlacement: imgPlace,
            imageHeightHint: measured.recommendedPhotoH,
            showBullets: Boolean(group.showBullets) && !entry.continuedFromPage,
            continuedOnPage: entry.continuedOnPage,
            continuedFromPage: entry.continuedFromPage,
          };
          tracks.push({ group, items: [firstDraft], totalH: firstH, maxTrackY: trackBottomLimit });
        }

        if (tracks.length === 0) break;

        let deckTargetH = Math.min(remY, Math.max(...tracks.map((t) => Math.min(t.totalH, t.maxTrackY - state.curY))));

        for (const tr of tracks) {
          const trackCapH = Math.min(deckTargetH, tr.maxTrackY - state.curY);
          while (tr.items.length < 3 && trackCapH - tr.totalH >= 122) {
            const subCandidates = candidatePool.filter((s) => !usedOnPage.has(s.story.articleId));
            if (subCandidates.length === 0) break;

            const subRole: StoryLayoutRole = tr.group.columnSpan >= 3 ? 'STANDARD' : 'BRIEF';
            const remTrackH = trackCapH - tr.totalH;
            let bestCand: BatchItem | null = null;
            let bestDiff = Infinity;
            let bestMeasured = { naturalHeight: 150, headlineSizePt: 18, recommendedPhotoH: 96 };
            let bestImgPlace: ArticlePlacement['imagePlacement'] = 'none';

            for (const cand of subCandidates.slice(0, 14)) {
              const candImgPlace: ArticlePlacement['imagePlacement'] =
                cand.priority.hasImage && !cand.continuedFromPage && remTrackH >= 135
                  ? tr.group.columnSpan >= 3
                    ? 'right'
                    : 'top'
                  : 'none';
              const m = measureStoryNaturalHeightPx({
                story: cand.story,
                columnSpan: tr.group.columnSpan,
                widthPx: tr.items[0].width,
                role: subRole,
                imgPlacement: candImgPlace,
                showBullets: false,
                pageNumber: page.pageNumber,
              });
              const diff = Math.abs(m.naturalHeight - remTrackH) + (m.naturalHeight > remTrackH + 45 ? 140 : 0);
              if (diff < bestDiff) {
                bestDiff = diff;
                bestCand = cand;
                bestMeasured = m;
                bestImgPlace = candImgPlace;
              }
            }

            if (!bestCand) break;
            usedOnPage.add(bestCand.story.articleId);
            const stackedH = Math.min(remTrackH, bestMeasured.naturalHeight + (bestCand.continuedOnPage ? 16 : 0));
            tr.items.push({
              entry: bestCand,
              placementIdOverride: bestCand.placementIdOverride,
              columnStart: tr.group.columnStart,
              columnSpan: tr.group.columnSpan,
              x: tr.items[0].x,
              width: tr.items[0].width,
              y: state.curY + tr.totalH,
              height: stackedH,
              role: subRole,
              headlineSizePt: bestMeasured.headlineSizePt,
              imgPlacement: bestImgPlace,
              imageHeightHint: bestMeasured.recommendedPhotoH,
              showBullets: false,
              continuedOnPage: bestCand.continuedOnPage,
              continuedFromPage: bestCand.continuedFromPage,
            });
            tr.totalH += stackedH;
          }
        }

        const maxStackedH = Math.max(...tracks.map((t) => Math.min(t.totalH, t.maxTrackY - state.curY)));
        deckTargetH = Math.min(remY, Math.max(120, maxStackedH));

        for (const tr of tracks) {
          const trackFinalH = Math.min(deckTargetH, tr.maxTrackY - state.curY);
          const sumH = tr.items.reduce((s, it) => s + it.height, 0);
          if (sumH > 0 && trackFinalH > 0) {
            let runningY = state.curY;
            for (let idx = 0; idx < tr.items.length; idx++) {
              const it = tr.items[idx];
              it.y = Math.round(runningY);
              if (idx === tr.items.length - 1) {
                it.height = Math.max(90, Math.round(state.curY + trackFinalH) - it.y);
              } else {
                const scaled = Math.max(90, Math.round((it.height / sumH) * trackFinalH));
                it.height = scaled;
                runningY += scaled;
              }
              pageDrafts.push(it);
              if (!it.continuedFromPage) {
                globalUsedStoryIds.add(it.entry.story.articleId);
              }
            }
          }
        }

        state.curY += deckTargetH;
        state.deckIndex++;
      }
    };

    // Pass A: Compose primary category-routed decks on each page
    const unplacedPoolEntries: BatchItem[] = [...remainingOverflow.map((e) => ({ ...e }))];
    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const page = pages[pIdx];
      const batch = pageStoryBatches[pIdx];
      const startY =
        page.pageNumber === 1
          ? Math.max(
              formatRule.page1StoryStartY,
              Math.round((template.headerHeightMm || 42.3) * scaleFactor) + formatRule.mastheadClearanceGapPx
            )
          : Math.max(formatRule.innerPageStoryStartY, 72);
      const isFinalPage = page.pageNumber === totalPages;
      const endY = isFinalPage
        ? Math.max(startY + 200, footerTop - Math.max(58, formatRule.imprintReserveHeightPx - 8))
        : Math.max(startY + 200, footerTop - 6);

      const pageAds = page.adPlacements || [];
      const existingOnPage = [...page.blocks];
      const obstacleRects = [
        ...existingOnPage.map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
        ...pageAds.map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height })),
      ];

      const state: PageComposerState = {
        page,
        startY,
        endY,
        curY: startY,
        deckIndex: 0,
        obstacleRects,
        pageDrafts: [],
        usedOnPage: new Set<string>(),
        fillerPlacements: [],
      };
      pageStates.push(state);

      if (batch.length > 0) {
        runDecksForPage(state, batch);
        for (const item of batch) {
          if (!state.usedOnPage.has(item.story.articleId) && !item.continuedFromPage && !item.continuedOnPage) {
            unplacedPoolEntries.push(item);
          }
        }
      }
    }

    // Pass B: Sparse Page Rescue Backfill — first ensure any photo-starved page gets photo stories, then fill occupancy
    const globalReserveQueue: BatchItem[] = [
      ...unplacedPoolEntries.filter((e) => !globalUsedStoryIds.has(e.story.articleId)),
      ...reserveFromTopics.filter((e) => !globalUsedStoryIds.has(e.story.articleId)).map((e) => ({ ...e })),
    ];

    // B1: Ensure no page stays a text-only grey wall if photo stories remain in reserve
    for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
      const state = pageStates[pIdx];
      const currentPhotos = state.pageDrafts.filter((d) => d.imgPlacement !== 'none').length;
      if (currentPhotos === 0 && state.curY < state.endY - 135) {
        const photoReserve = globalReserveQueue
          .filter((e) => !globalUsedStoryIds.has(e.story.articleId) && e.priority.hasImage)
          .sort(
            (a, b) =>
              Math.abs(resolveTargetPageIndexForStory(a.story, totalPages) - pIdx) -
              Math.abs(resolveTargetPageIndexForStory(b.story, totalPages) - pIdx)
          );
        if (photoReserve.length > 0) {
          runDecksForPage(state, photoReserve.slice(0, 2), 0.96);
        }
      }
    }

    // B2: Fair two-round water-filling rescue so every page reaches >= 82% before earlier pages absorb remaining reserve up to 96%
    for (const roundTargetRatio of [Math.max(0.82, formatRule.minOccupancyPercent / 100), 0.96]) {
      for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
        const state = pageStates[pIdx];
        const totalSpan = Math.max(1, state.endY - state.startY);
        const currentPhotos = state.pageDrafts.filter((d) => d.imgPlacement !== 'none').length;
        const usedRatio = (state.curY - state.startY) / totalSpan;

        if (usedRatio < roundTargetRatio && state.curY < state.endY - 125 && globalReserveQueue.length > 0) {
          const availableReserve = globalReserveQueue.filter((e) => !globalUsedStoryIds.has(e.story.articleId));
          if (availableReserve.length === 0) continue;

          // Sort reserve prioritizing: photo stories if page needs photos, closest section match, and high score
          const sortedForPage = [...availableReserve].sort((a, b) => {
            const needPhotoBoostA = currentPhotos < 2 && a.priority.hasImage ? 350 : 0;
            const needPhotoBoostB = currentPhotos < 2 && b.priority.hasImage ? 350 : 0;
            const distA = Math.abs(resolveTargetPageIndexForStory(a.story, totalPages) - pIdx) * 90;
            const distB = Math.abs(resolveTargetPageIndexForStory(b.story, totalPages) - pIdx) * 90;
            return (b.score + needPhotoBoostB - distB) - (a.score + needPhotoBoostA - distA);
          });

          runDecksForPage(state, sortedForPage, roundTargetRatio);
        }
      }
    }

    // Pass C: Editorial Filler Boxes for remaining pockets + Gentle Bottom-Flush Justification
    const usedFillerIds = new Set<string>();
    const fillerLang: 'te' | 'en' = editionScript === 'te' ? 'te' : 'en';

    for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
      const state = pageStates[pIdx];
      const remY = state.endY - state.curY;
      const overlapsStateObstacle = (rect: { x: number; y: number; width: number; height: number }) =>
        state.obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(rect, r, 2)) ||
        state.fillerPlacements.some((f) => GridCalculationService.checkBlockOverlap(rect, f, 2));

      if (state.pageDrafts.length > 0 && remY >= 68 && remY <= 136) {
        const fillerSlices =
          grid.columnCount >= 8
            ? [
                { colStart: 1, colSpan: 3 },
                { colStart: 4, colSpan: 3 },
                { colStart: 7, colSpan: 2 },
              ]
            : grid.columnCount >= 6
            ? [
                { colStart: 1, colSpan: 2 },
                { colStart: 3, colSpan: 2 },
                { colStart: 5, colSpan: 2 },
              ]
            : grid.columnCount === 5
            ? [
                { colStart: 1, colSpan: 3 },
                { colStart: 4, colSpan: 2 },
              ]
            : [
                { colStart: 1, colSpan: 2 },
                { colStart: 3, colSpan: 2 },
              ];

        const fillerH = Math.min(118, Math.max(66, remY - 4));
        let placedAnyFiller = false;
        fillerSlices.forEach((sl, sIdx) => {
          const bounds = calculateBroadsheetFlushXBounds(grid, sl.colStart, sl.colSpan);
          const candidateRect = { x: bounds.x, y: state.curY + 2, width: bounds.width, height: fillerH };
          if (candidateRect.y + candidateRect.height > state.endY) return;
          if (overlapsStateObstacle(candidateRect)) return;

          const pickedFiller = EditorialFillerService.pickFillerForSlot({
            widthCols: sl.colSpan,
            availHeightPx: fillerH,
            language: fillerLang,
            brandName: edition.brandName || 'Daily Press Dispatch',
            usedIds: usedFillerIds,
            seed: pIdx * 11 + sIdx + 1,
          });
          if (pickedFiller) {
            state.fillerPlacements.push({
              fillerId: `${pickedFiller.id}-p${state.page.pageNumber}-${sIdx}`,
              pageId: state.page.pageId,
              editionId: edition.editionId,
              kind: pickedFiller.kind,
              title: pickedFiller.title,
              body: pickedFiller.body,
              attribution: pickedFiller.attribution,
              columnStart: sl.colStart,
              columnSpan: sl.colSpan,
              x: candidateRect.x,
              y: candidateRect.y,
              width: candidateRect.width,
              height: candidateRect.height,
            });
            placedAnyFiller = true;
          }
        });
        if (placedAnyFiller) {
          state.curY += fillerH + 4;
        }
      }

      // Gentle flush justification down to endY when bottom gap is moderate (<= 1.24x)
      if (state.pageDrafts.length > 0 && state.curY < state.endY - 4 && state.curY > state.startY + 120) {
        const usedSpan = state.curY - state.startY;
        const targetSpan = state.endY - state.startY;
        const scaleY = targetSpan / usedSpan;
        const canScaleCleanly =
          state.fillerPlacements.length === 0 &&
          state.pageDrafts.every((d) => {
            const sy = Math.round(state.startY + (d.y - state.startY) * scaleY);
            const sh = Math.round(d.height * scaleY);
            return !overlapsStateObstacle({ x: d.x, y: sy, width: d.width, height: sh });
          });
        if (canScaleCleanly && scaleY <= 1.24) {
          for (const d of state.pageDrafts) {
            const nextTop = Math.round(state.startY + (d.y - state.startY) * scaleY);
            const nextBot = Math.round(state.startY + (d.y + d.height - state.startY) * scaleY);
            d.y = nextTop;
            d.height = Math.max(90, nextBot - nextTop);
          }
        }
      }

      state.page.fillerPlacements = state.fillerPlacements;

      // Emit final ArticlePlacement records for this page
      for (const draft of state.pageDrafts) {
        const { entry } = draft;
        const { story, priority } = entry;
        const prevDraft = existingPlacements.find((p) => p.newsId === story.articleId);

        let effectiveRole: StoryLayoutRole = draft.role;
        let effectiveHeadlineSize = draft.headlineSizePt;
        let effectiveImgPlacement: ArticlePlacement['imagePlacement'] = draft.imgPlacement;
        let bodyFontSizePt: number = lockedBodyFontPx;

        if (prevDraft && prevDraft.editorOverride?.isOverridden) {
          if (prevDraft.editorOverride.layoutRole) effectiveRole = prevDraft.editorOverride.layoutRole;
          if (prevDraft.editorOverride.headlineSize) effectiveHeadlineSize = prevDraft.editorOverride.headlineSize;
          if (prevDraft.editorOverride.bodyFontSize) bodyFontSizePt = prevDraft.editorOverride.bodyFontSize;
          if (prevDraft.editorOverride.imagePlacement && prevDraft.editorOverride.imagePlacement !== 'middle') {
            effectiveImgPlacement = prevDraft.editorOverride.imagePlacement;
          }
        }

        if (state.page.pageNumber === 1 && effectiveRole === 'LEAD' && !leadStoryId) {
          leadStoryId = story.articleId;
        }

        const rowStart = Math.max(1, Math.round((draft.y - grid.margins.top) / grid.baselineGrid));
        const rowSpan = Math.max(2, Math.round(draft.height / grid.baselineGrid));

        const resolvedImg = resolveArticleImage(story);
        const headlineFit = HeadlineFittingService.fitHeadline({
          headlineText: story.headline,
          availableWidthPx: draft.width,
          maxLines: effectiveRole === 'LEAD' ? 3 : 2,
          minFontSizePt: Math.max(13, effectiveHeadlineSize - 4),
          maxFontSizePt: effectiveHeadlineSize,
        });

        const placementRecord: ArticlePlacement = {
          placementId: draft.placementIdOverride || `pl-${edition.editionId}-${story.articleId}`,
          editionId: edition.editionId,
          pageId: state.page.pageId,
          tenantId: edition.tenantId,
          newsId: story.articleId,
          articleTitle: story.headline,
          headlineHighlight: (story as any).headlineHighlight,
          subheadline: story.subheadline,
          byline: story.byline,
          category: story.category,
          leadParagraph: story.leadParagraph,
          bodyContent: story.bodyContent,
          x: draft.x,
          y: draft.y,
          width: draft.width,
          height: draft.height,
          columnStart: draft.columnStart,
          columnSpan: draft.columnSpan,
          rowStart,
          rowSpan,
          headlineSize: effectiveHeadlineSize,
          bodyFontSize: bodyFontSizePt,
          imagePlacement: effectiveImgPlacement,
          imageHeight: draft.imageHeightHint,
          continuedOnPage: draft.continuedOnPage,
          continuedFromPage: draft.continuedFromPage,
          imageUrl: effectiveImgPlacement !== 'none' ? resolvedImg || ARCHIVE_PHOTO_FALLBACK_SVG : undefined,
          imageCaption:
            (story as any).imageCaption ||
            (story as any).coverImageCaption ||
            `${story.category ? `${story.category} — ` : ''}${getLocalizedPrintLabels(detectIndicScript(`${story.headline || ''} ${story.bodyContent || ''}`)).photoCaptionSuffix}`,
          showBullets: draft.showBullets,
          priority,
          layoutRole: effectiveRole,
          status: 'placed',
          locked: false,
          editorOverride: prevDraft?.editorOverride,
          generatedValue: {
            columnStart: draft.columnStart,
            columnSpan: draft.columnSpan,
            headlineSize: effectiveHeadlineSize,
            bodyFontSize: bodyFontSizePt,
            layoutRole: effectiveRole,
            pageId: state.page.pageId,
          },
          finalValue: {
            columnStart: draft.columnStart,
            columnSpan: draft.columnSpan,
            headlineSize: effectiveHeadlineSize,
            bodyFontSize: bodyFontSizePt,
            layoutRole: effectiveRole,
            pageId: state.page.pageId,
          },
          diagnostics: {
            headlineFits: headlineFit.fitStatus !== 'needs_editorial_shortening',
            bodyFits: true,
            imageFits: true,
            overflowWords: 0,
            warnings: [],
          },
        };

        state.page.blocks.push(placementRecord);
        finalPlacements.push(placementRecord);
      }
    }

    // Track remaining stories beyond totalPages modular capacity
    for (const entry of availablePool) {
      if (!globalUsedStoryIds.has(entry.story.articleId)) {
        unplacedStories.push({
          story: entry.story,
          reason: `Additional story reserved in edition pool after filling all ${totalPages} pages cleanly.`,
        });
      }
    }

    // Run balance diagnostics per page (including placements, ads, and editorial filler boxes)
    for (const page of pages) {
      const pagePlacements = finalPlacements.filter((p) => p.pageId === page.pageId);
      const pageAds = finalAdPlacements.filter((ad) => ad.pageId === page.pageId);
      const pageFillers = page.fillerPlacements || [];
      const diagnostics = PageBalanceService.evaluatePage(grid, pagePlacements, pageAds, pageFillers);

      page.blocks = pagePlacements;
      page.occupiedArea = diagnostics.occupiedAreaPercent;
      page.diagnostics = diagnostics;
    }

    return {
      pages,
      placements: finalPlacements,
      adPlacements: finalAdPlacements,
      unplacedStories,
      summary: {
        totalPages: pages.length,
        placedCount: finalPlacements.length,
        unplacedCount: unplacedStories.length,
        lockedPreservedCount,
        leadStoryId: leadStoryId || finalPlacements[0]?.newsId,
      },
    };
  }
}
