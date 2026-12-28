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
import { enforceEditionBottomFlush } from './bottomFlushSolver';
import {
  detectIndicScript,
  enrichPagePlacementTypography,
  filterAuthenticPhotoCaption,
  getLocalizedPrintLabels,
  IndicScriptCode,
  mergeLeadAndBodyWithoutDuplication,
  sanitizeForeignScriptGlitches,
  splitIntoJournalisticSentences,
  splitStorySentencesForContinuation,
} from '../utils/newspaperTypographyEngine';
import {
  getLockedBodyTypography,
  getPaperFormatRule,
  getPhotoHeightBounds,
  NEWSPAPER_DESIGN_RULES,
} from '../config/newspaperDesignStandards';

import { EditionContentEligibilityService } from './editionContentEligibilityService';
import {
  NewspaperLayoutOptimizer,
  countIndicVisualClusters,
  isValidBookedAdvertisement,
  EditionOptimizationReport,
} from './newspaperLayoutOptimizer';
import { computeEditionDaySeed } from '../utils/headlineStylePresets';
import type { DomMeasuredMetricsMap } from './domLayoutMeasurer';

let activeDomMeasurements: DomMeasuredMetricsMap | null = null;
let activeEditionDaySeed = 0;

export interface PagePlanningInput {
  edition: NewspaperEdition;
  template: NewspaperTemplate;
  stories: NewsArticle[];
  storyPriorities?: Record<string, Partial<StoryLayoutPriority>>;
  advertisements?: AdvertisementPlacement[];
  existingPlacements?: ArticlePlacement[];
  targetPageCount?: number;
  preserveLocks?: boolean;
  brandName?: string;
  measuredMetrics?: DomMeasuredMetricsMap;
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
    tierBreakdown?: {
      userOwnerPlaced: number;
      userOwnerTotal: number;
      marketplacePlaced: number;
      marketplaceTotal: number;
      freeAppPlaced: number;
      freeAppTotal: number;
    };
    unplacedMandatoryCount?: number;
    optimizationReport?: EditionOptimizationReport;
  };
}

interface ScoredStoryEntry {
  story: NewsArticle;
  priority: StoryLayoutPriority;
  score: number;
  tier: 1 | 2 | 3;
  storyOrigin: 'USER_OWNER' | 'MARKETPLACE_PURCHASED' | 'FREE_APP_NEWS';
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

function normalizePhotoUrlKey(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return '';
  // Unwrap internal/external image proxy URLs (e.g. /api/wireImage?url=https%3A%2F%2F...)
  // so distinct photos served through the same proxy route NEVER collapse to the same key!
  try {
    const parsed = trimmed.startsWith('/') ? new URL(trimmed, 'https://local.invalid') : new URL(trimmed);
    const proxiedTarget =
      parsed.searchParams.get('url') ||
      parsed.searchParams.get('src') ||
      parsed.searchParams.get('img') ||
      parsed.searchParams.get('image');
    if (proxiedTarget && /^https?:\/\//i.test(proxiedTarget)) {
      trimmed = proxiedTarget.trim();
    }
  } catch {
    // Keep original trimmed string if URL parsing fails
  }
  const lowerAll = trimmed.toLowerCase();
  // Never deduplicate on generic/fallback/logo/placeholder images or bare proxy paths
  if (
    lowerAll.includes('/api/wireimage') ||
    lowerAll.includes('placeholder') ||
    lowerAll.includes('default-news') ||
    lowerAll.includes('fallback') ||
    lowerAll.includes('no-image') ||
    lowerAll.includes('avatar') ||
    lowerAll.includes('logo')
  ) {
    return '';
  }
  try {
    const u = new URL(trimmed);
    const cleanPath = `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}`;
    // Preserve identifying query params (like Firebase/CMS id/f/img) if pathname is generic
    const idParam = u.searchParams.get('id') || u.searchParams.get('img') || u.searchParams.get('file') || '';
    const key = idParam ? `${cleanPath}?id=${idParam}` : cleanPath;
    return key.length >= 16 ? key : '';
  } catch {
    const clean = trimmed.split('?')[0].trim().toLowerCase();
    return clean.length >= 16 ? clean : '';
  }
}

type EditorialSectionBucket =
  | 'sports_cinema'
  | 'business_agri'
  | 'crime_law'
  | 'edu_health_tech'
  | 'national_world'
  | 'state_politics'
  | 'district_metro';

function classifyBlockIntoDynamicBucket(block: ArticlePlacement): EditorialSectionBucket {
  const cat = (block.category || '').trim().toLowerCase();
  // Inspect ONLY headline + subheadline (not boilerplate body sentences) for topical keyword override
  const headlineSample = `${block.articleTitle || ''} ${block.subheadline || ''}`.toLowerCase();

  // 1. Explicit Telugu / Hindi / English category checks first for high-signal specialized beats
  if (
    /sports|cricket|cinema|entertainment|movie|film|tollywood|bollywood|క్రీడ|సినిమా|వినోదం|खेल|सिनेमा/.test(cat) ||
    /క్రికెట్|ఐపీఎల్|ట్రోఫీ|ఫైనల్|బ్యాటింగ్|బౌలింగ్|మ్యాచ్|క్రీడ|అథ్లెట్|పతకాల|అర్జున\s*అవార్డు|గంభీర్|గావస్కర్|శ్రీకాంత్|బీసీసీఐ|సినిమా|చిత్రం|దర్శకుడు|నటి|నటుడు|హీరో|టాలీవుడ్|బాలీవుడ్|బాక్సాఫీస్|ipl|cricket|wicket|medal|olympic|movie|cinema|actor|actress|film/.test(
      headlineSample
    )
  ) {
    return 'sports_cinema';
  }
  if (
    /crime|law|court|legal|justice|police|నేర|చట్టం|కోర్టు|న్యాయం|अपराध|कानून/.test(cat) ||
    /హత్య|ఆత్మహత్య|బలవన్మరణం|దాడి|గ్యాంగ్\s?రేప్|అత్యాచారం|కిడ్నాప్|స్కాం|కుంభకోణం|దొంగనోట్లు|నకిలీ|హైకోర్టు|సుప్రీంకోర్టు|కోర్టు|తీర్పు|సస్పెన్షన్|పోలీసు|అరెస్ట్|రిమాండ్|చోరీ|దొంగతనం|murder|suicide|arrest|scam|court|verdict|crime|police|fraud/.test(
      headlineSample
    )
  ) {
    return 'crime_law';
  }
  if (
    /business|economy|finance|market|agri|agriculture|farm|crypto|insurance|వ్యాపార|ఆర్థిక|వ్యవసాయ|మార్కెట్|व्यापार|अर्थ|कृषि/.test(cat) ||
    /జీఎస్టీ|వ్యాపారం|ఆర్థిక|మార్కెట్|బంగారం|వెండి|సెన్సెక్స్|నిఫ్టీ|ఐపీఓ|క్రిప్టో|బ్యాంక్|ఆర్బీఐ|రెపో|పెట్టుబడు|గృహ\s*రుణ|ఫసల్\s*బీమా|పంట\s*నష్టపరిహారం|పసుపు\s*బోర్డు|మిర్చి|మామిడి|పత్తి|వ్యవసాయ|ధాన్యం|సాగు|gdp|sensex|nifty|rbi|gst|business|economy|farmer|crop|agriculture/.test(
      headlineSample
    )
  ) {
    return 'business_agri';
  }
  if (
    /education|health|medical|tech|science|campus|విద్య|వైద్య|ఆరోగ్య|టెక్నాలజీ|సైన్స్|शिक्षा|स्वास्थ्य|तकनीक/.test(cat) ||
    /విద్యార్థు|వర్సిటీ|యూనివర్సిటీ|పాఠశాల|కళాశాల|పరీక్ష|వైద్య|మెడికల్|ఆసుపత్రి|క్యాన్సర్|ఆరోగ్య|చికిత్స|టెక్నాలజీ|సాంకేతిక|సైన్స్|ఇస్రో|గగన్‌యాన్|ఉపగ్రహ|సెమీకండక్టర్|మైక్రోచిప్|5జీ|6జీ|ఏఐ\s*సిటీ|స్టార్టప్|యూనికార్న్|student|school|university|exam|hospital|medical|isro|nisar|5g|6g|semiconductor|startup/.test(
      headlineSample
    )
  ) {
    return 'edu_health_tech';
  }

  // 2. Explicit regional / national / state category tags (including Telugu & Hindi labels)
  if (/జిల్లా|నగర|ప్రాంతీయ|మండల|district|metro|local|city|civic|rural|जिला|शहर/.test(cat)) {
    return 'district_metro';
  }
  if (/జాతీయ|అంతర్జాతీయ|దేశం|ప్రపంచం|national|international|world|global|foreign|defence|देश|राष्ट्रीय|विदेश/.test(cat)) {
    return 'national_world';
  }
  if (/రాష్ట్రీయ|తెలంగాణ|ఆంధ్ర|రాజకీయ|state|politics|telangana|andhra|राज्य|प्रदेश/.test(cat)) {
    return 'state_politics';
  }

  // 3. Headline keyword fallback if category is missing/generic
  if (
    /ప్రధాని|మోదీ|కేంద్రం|కేంద్ర\s?ప్రభుత్వం|పార్లమెంట్|నౌకాదళ|యుద్ధ\s*విమాన|తేజస్|వందే\s*భారత్|విమానయాన|ఉడాన్|నీతి\s*ఆయోగ్|నమామి\s*గంగే|దిల్లీ|ఢిల్లీ|modi|parliament|national|world/.test(
      headlineSample
    )
  ) {
    return 'national_world';
  }
  if (
    /జిల్లా|మండలం|గ్రామం|నగరం|విజయవాడ|విశాఖ|తిరుపతి|వరంగల్|కరీంనగర్|నెల్లూరు|అనంతపురం|ఆదిలాబాద్|సిద్దిపేట|ఖమ్మం|జగిత్యాల|కాకినాడ|district|mandal|village|civic|municipal/.test(
      headlineSample
    )
  ) {
    return 'district_metro';
  }
  return 'state_politics';
}

function getDynamicSectionLabelForBuckets(
  primary: EditorialSectionBucket,
  secondary: EditorialSectionBucket | null,
  script: IndicScriptCode,
  usedHeaders: Set<string>,
  pageNumber: number
): string {
  const teMap: Record<EditorialSectionBucket, string[]> = {
    national_world: ['జాతీయం & అంతర్జాతీయం', 'దేశం - ప్రపంచం', 'జాతీయ వార్తలు', 'కేంద్రం & జాతీయం'],
    state_politics: ['రాష్ట్రీయం & రాజకీయం', 'రాష్ట్ర వార్తలు', 'తెలంగాణ & ఆంధ్రప్రదేశ్', 'రాష్ట్ర విశేషాలు'],
    district_metro: ['నగరం & జిల్లా వార్తలు', 'ప్రాంతీయం & జిల్లాలు', 'జిల్లా విశేషాలు', 'పట్టణం - గ్రామీణం'],
    business_agri: ['వ్యాపారం & ఆర్థికం', 'ఆర్థికం & వ్యవసాయం', 'పరిశ్రమలు & వాణిజ్యం', 'మార్కెట్ & రైతు వార్తలు'],
    crime_law: ['నేరాలు, చట్టం & న్యాయం', 'కోర్టులు & నేర వార్తలు', 'శాంతిభద్రతలు & చట్టం'],
    edu_health_tech: ['విద్య, వైద్యం & టెక్నాలజీ', 'సైన్స్, టెక్నాలజీ & ఆరోగ్యం', 'విద్య & ప్రజాసేవలు'],
    sports_cinema: ['క్రీడలు & సినిమా', 'క్రీడలు & వినోదం', 'కళలు, సినిమా & క్రీడలు'],
  };
  const hiMap: Record<EditorialSectionBucket, string[]> = {
    national_world: ['देश व विदेश', 'राष्ट्रीय समाचार', 'देश - दुनिया', 'राष्ट्रीय व राजनीति'],
    state_politics: ['राज्य व राजनीति', 'प्रदेश समाचार', 'राजनीति व शासन', 'राज्य विशेष'],
    district_metro: ['शहर व जिला समाचार', 'क्षेत्रीय व ग्रामीण', 'स्थानीय समाचार', 'महानगर विशेष'],
    business_agri: ['व्यापार व अर्थव्यवस्था', 'अर्थव्यवस्था व उद्योग', 'कृषि व बाजार'],
    crime_law: ['अपराध व कानून', 'अदालत व न्याय', 'कानून व्यवस्था'],
    edu_health_tech: ['शिक्षा, स्वास्थ्य व तकनीक', 'स्वास्थ्य व विज्ञान', 'शिक्षा व जनसेवा'],
    sports_cinema: ['खेल व मनोरंजन', 'सिनेमा व खेल', 'कला व खेल'],
  };
  const enMap: Record<EditorialSectionBucket, string[]> = {
    national_world: ['National & World', 'National Affairs', 'India & Global', 'National Desk'],
    state_politics: ['State & Politics', 'State Affairs', 'Governance & Policy', 'State Desk'],
    district_metro: ['Metro & Districts', 'Regional & Civic', 'City & Districts', 'Local Dispatch'],
    business_agri: ['Business & Economy', 'Economy & Industry', 'Markets & Agriculture'],
    crime_law: ['Crime, Law & Justice', 'Courts & Investigations', 'Law & Order'],
    edu_health_tech: ['Education, Health & Tech', 'Health & Science', 'Campus & Civic Care'],
    sports_cinema: ['Sports & Cinema', 'Entertainment & Sports', 'Culture & Sports'],
  };

  const pairLabelsTe: Record<string, string> = {
    'national_world+state_politics': 'జాతీయం & రాష్ట్రీయం',
    'state_politics+national_world': 'రాష్ట్రీయం & జాతీయం',
    'state_politics+district_metro': 'రాష్ట్రీయం & జిల్లా వార్తలు',
    'district_metro+state_politics': 'నగరం, జిల్లాలు & రాష్ట్రీయం',
    'state_politics+crime_law': 'రాష్ట్రీయం & నేర వార్తలు',
    'crime_law+state_politics': 'నేరాలు, చట్టం & రాష్ట్రీయం',
    'national_world+crime_law': 'జాతీయం & చట్టం - న్యాయం',
    'business_agri+state_politics': 'వ్యాపారం, వ్యవసాయం & రాష్ట్రీయం',
    'business_agri+national_world': 'వ్యాపారం, ఆర్థికం & జాతీయం',
    'national_world+business_agri': 'జాతీయం & ఆర్థికం',
    'edu_health_tech+state_politics': 'విద్య, వైద్యం & రాష్ట్రీయం',
    'edu_health_tech+national_world': 'విద్య, ఆరోగ్యం & జాతీయం',
    'edu_health_tech+district_metro': 'విద్య, వైద్యం & జిల్లాలు',
    'sports_cinema+national_world': 'క్రీడలు, సినిమా & జాతీయం',
    'sports_cinema+state_politics': 'క్రీడలు, సినిమా & రాష్ట్రీయం',
    'sports_cinema+edu_health_tech': 'క్రీడలు, సినిమా & జీవనశైలి',
    'crime_law+district_metro': 'నేరాలు & జిల్లా వార్తలు',
  };

  if (script === 'te' && secondary && secondary !== primary) {
    const comboKey = `${primary}+${secondary}`;
    if (pairLabelsTe[comboKey] && !usedHeaders.has(pairLabelsTe[comboKey])) {
      return pairLabelsTe[comboKey];
    }
  }

  const catalog = script === 'te' ? teMap : script === 'hi' ? hiMap : enMap;
  const options = catalog[primary] || [];
  for (const opt of options) {
    if (!usedHeaders.has(opt)) return opt;
  }
  if (secondary && secondary !== primary) {
    const secOptions = catalog[secondary] || [];
    for (const opt of secOptions) {
      if (!usedHeaders.has(opt)) return opt;
    }
  }
  // Guarantee uniqueness across all pages by picking an unused fallback section title
  const uniqueFallbackPool =
    script === 'te'
      ? ['ప్రత్యేక వార్తలు', 'సమాచారం & విశ్లేషణ', 'ప్రాంతీయ స్రవంతి', 'విశేష కథనాలు', 'సమకాలీనం']
      : script === 'hi'
      ? ['विशेष समाचार', 'विश्लेषण व संवाद', 'क्षेत्रीय विशेष', 'प्रमुख रिपोर्ट']
      : ['Special Reports', 'In-Depth & Analysis', 'Regional Round-Up', 'Feature Desk'];
  for (const fb of uniqueFallbackPool) {
    if (!usedHeaders.has(fb)) return fb;
  }
  return getSectionNameForPage(pageNumber, script, 8);
}

function deriveDynamicSectionNameForPage(
  page: NewspaperPage,
  script: IndicScriptCode,
  totalPages: number,
  usedHeaders: Set<string>
): string {
  if (page.pageNumber === 1) {
    return getSectionNameForPage(1, script, totalPages);
  }
  const primaryBlocks = (page.blocks || []).filter((b) => !b.continuedFromPage);
  const blocksToInspect = primaryBlocks.length > 0 ? primaryBlocks : page.blocks || [];
  if (blocksToInspect.length === 0) {
    return getSectionNameForPage(page.pageNumber, script, totalPages);
  }

  const weights = new Map<EditorialSectionBucket, number>();
  let totalWeight = 0;
  for (const blk of blocksToInspect) {
    const bucket = classifyBlockIntoDynamicBucket(blk);
    const weight = Math.max(1, (blk.columnSpan || 1) * Math.max(120, blk.height || 200));
    weights.set(bucket, (weights.get(bucket) || 0) + weight);
    totalWeight += weight;
  }

  const ranked = Array.from(weights.entries()).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) {
    return getSectionNameForPage(page.pageNumber, script, totalPages);
  }

  const [topBucket, topWeight] = ranked[0];
  const topShare = topWeight / Math.max(1, totalWeight);
  const second = ranked.length >= 2 && ranked[1][1] / Math.max(1, totalWeight) >= 0.24 ? ranked[1][0] : null;

  // Only promote a specialty bucket above the dominant bucket if it truly commands >= 50% of page weight,
  // preventing a 70%-politics page from being mislabeled as Sports & Cinema or Business.
  const specialtySet = new Set<EditorialSectionBucket>(['sports_cinema', 'business_agri', 'crime_law', 'edu_health_tech']);
  let chosenPrimary = topBucket;
  let chosenSecondary: EditorialSectionBucket | null = topShare < 0.68 ? second : null;
  if (!specialtySet.has(topBucket) && second && specialtySet.has(second) && ranked[1][1] / Math.max(1, totalWeight) >= 0.50) {
    chosenPrimary = second;
    chosenSecondary = topBucket;
  }

  const resolved = getDynamicSectionLabelForBuckets(
    chosenPrimary,
    chosenSecondary,
    script,
    usedHeaders,
    page.pageNumber
  );
  usedHeaders.add(resolved);
  return resolved;
}

export function getSectionNameForPage(pageNumber: number, script: IndicScriptCode, totalPages: number = 8): string {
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
  naturalBaseH: number;
  minRequiredHeight: number;
  role: StoryLayoutRole;
  headlineSizePt: number;
  imgPlacement: ArticlePlacement['imagePlacement'];
  imageHeightHint?: number;
  showBullets: boolean;
  continuedOnPage?: number;
  continuedFromPage?: number;
}

/**
 * Computes the EXACT natural height and non-clipping minimum height (in px) required by a story
 * at a given column span, based strictly on its headline, subheadline, photo, and full body text length.
 */
export function measureStoryNaturalHeightPx(params: {
  story: NewsArticle;
  columnSpan: number;
  widthPx: number;
  role: StoryLayoutRole;
  imgPlacement: ArticlePlacement['imagePlacement'];
  showBullets: boolean;
  pageNumber: number;
}): {
  naturalHeight: number;
  minRequiredHeight: number;
  headlineSizePt: number;
  recommendedPhotoH: number;
  minPhotoH: number;
} {
  const { story, columnSpan, widthPx, role, imgPlacement, showBullets, pageNumber } = params;
  const headline = (story.headline || '').trim();
  const subheadline = (story.subheadline || '').trim();
  const scriptDetected = detectIndicScript(`${headline} ${story.leadParagraph || ''} ${story.bodyContent || ''}`);
  const merged = mergeLeadAndBodyWithoutDuplication(story.leadParagraph, story.bodyContent, scriptDetected);
  const fullBody = merged.mergedText;
  const isIndic = /[\u0900-\u0D7F]/.test(headline + fullBody);

  // Align headline estimate with computeVariedHeadlineSize() in newspaperTypographyEngine.ts
  const headlineSizePt =
    role === 'LEAD'
      ? pageNumber === 1
        ? columnSpan >= 5
          ? 42
          : 34
        : columnSpan >= 5
        ? 36
        : 33
      : role === 'SECONDARY_LEAD'
      ? columnSpan >= 4
        ? 30
        : columnSpan === 3
        ? 29.5
        : 26.5
      : role === 'FEATURE'
      ? columnSpan >= 4
        ? 30
        : columnSpan === 3
        ? 28.5
        : 24.5
      : columnSpan >= 4
      ? 28
      : columnSpan === 3
      ? 26.5
      : columnSpan === 2
      ? 23.5
      : 19;

  const domStory = activeDomMeasurements?.[story.articleId];
  const domSpan = domStory?.spans?.[columnSpan];
  const naturalImgRatio = domStory?.naturalAspectRatio;

  // Telugu/Indic vowel matras & viramas combine onto base consonants; compute both cluster & char width
  // with safe headline leading (1.28 for Telugu so tall matras & stacked vattulu NEVER clip vertically).
  const headlineClusters = isIndic ? countIndicVisualClusters(headline) : headline.length * 0.56;
  const headlineUnits = Math.max(4, isIndic ? headlineClusters * 0.72 : headline.length * 0.54);
  const lineCapUnits = Math.max(6.2, (widthPx - 20) / headlineSizePt);
  const headlineLines = Math.min(columnSpan === 1 ? 3 : 2, Math.max(1, Math.ceil(headlineUnits / lineCapUnits)));
  const headlineH = domSpan
    ? domSpan.headlineHeightPx
    : Math.round(headlineLines * headlineSizePt * (isIndic ? 1.28 : 1.16) + 10);

  const subheadH = domSpan
    ? domSpan.subheadlineHeightPx
    : subheadline
    ? Math.min(
        50,
        Math.max(
          18,
          Math.ceil((subheadline.length * (isIndic ? 3.8 : 5.0)) / Math.max(75, widthPx - 20)) *
            (isIndic ? 13.5 : 13.0) +
            6
        )
      )
    : 0;
  const bulletList = Array.isArray((story as any).bulletPoints) ? (story as any).bulletPoints : [];
  const bulletsH = showBullets && bulletList.length > 0
    ? (domSpan ? domSpan.bulletsHeightPx : Math.min(62, bulletList.length * 16 + 10))
    : 0;

  const hasImg = Boolean(resolveArticleImage(story)) && imgPlacement !== 'none';
  // STRICT UNIFORM BROADSHEET COLUMN LAW: every K-column story flows in K uniform broadsheet columns
  const internalCols = Math.max(1, columnSpan);
  const innerColW = Math.max(82, (widthPx - 16 - Math.max(0, internalCols - 1) * 13) / internalCols);
  const datelineChars = /^[^:]{3,38}:/.test(fullBody) ? 0 : 18;
  const effectiveBodyLen = Math.max(45, fullBody.length + datelineChars);
  // Real HarfBuzz/Chromium calibrated density for Mallanna 11.2px / 1.36 (Telugu) & Nunito 9.6px / 1.33 (Latin):
  // Scaled cleanly from 10.4px/1.30 (~5.84px/akshara cluster, ~3.68px/UTF-16 code unit, 15.23px line height).
  const charsPerLine = Math.max(11, Math.floor(innerColW / (isIndic ? 3.68 : 4.86)));
  const indicClusters = isIndic ? countIndicVisualClusters(fullBody) + datelineChars * 0.72 : 0;
  const clustersPerLine = Math.max(9.2, innerColW / 5.84);
  const wrapSlack = isIndic ? 1.04 : 1.03;
  const linePx = isIndic ? 15.23 : 12.78;
  const rawLineCount = isIndic
    ? (indicClusters / clustersPerLine) * 0.72 + (effectiveBodyLen / charsPerLine) * 0.28
    : effectiveBodyLen / charsPerLine;
  const calibratedTotalBodyLines = Math.max(4, Math.ceil(rawLineCount * wrapSlack));
  // When exact browser DOM measurement is available, derive totalBodyLines directly from actual Chrome-rendered body height!
  const totalBodyLines = domSpan
    ? Math.max(4, Math.ceil((domSpan.bodyHeightPx / linePx) * Math.max(1, domSpan.internalCols)))
    : calibratedTotalBodyLines;
  // Hard minimum 4 readable body lines per column so 2-3 line truncated stubs never form without bloating short briefs
  const minBodyClearanceH = Math.ceil(4 * linePx) + 6;

  let bodyAndMediaH = 0;
  let minBodyAndMediaH = 0;
  let recommendedPhotoH = 0;
  let minPhotoH = 0;

  const hasAuthenticCaption = Boolean(
    filterAuthenticPhotoCaption((story as any).imageCaption || (story as any).coverImageCaption)
  );
  const paragraphGapH = domSpan ? 0 : Math.max(0, Math.floor(totalBodyLines / 14)) * 2.5;

  if (hasImg) {
    const bodyLen = fullBody.length;
    // Only use two-zone L-wrap when story text is genuinely substantial enough to fill BOTH side columns
    // AND under-photo deck without leaving empty white cavities beside the photo (Phase 2 & 5).
    const minLenForTwoZone = internalCols >= 5 ? 920 : internalCols === 4 ? 820 : 780;
    const isTwoZoneWrap =
      (internalCols >= 6 && imgPlacement !== 'top' && bodyLen >= 680) ||
      (internalCols >= 3 && imgPlacement !== 'top' && bodyLen >= minLenForTwoZone);
    if (!isTwoZoneWrap) {
      // Crisp editorial photo sizing matched to actual copy volume & real photo aspect ratio (when probed)
      let imgH =
        bodyLen < 260
          ? internalCols === 1
            ? 96
            : internalCols === 2
            ? 118
            : 138
          : bodyLen < 520
          ? internalCols === 1
            ? 110
            : internalCols === 2
            ? 136
            : 158
          : internalCols === 1
          ? 124
          : internalCols === 2
          ? 152
          : 176;
      if (naturalImgRatio && naturalImgRatio > 0.35 && naturalImgRatio < 3.5) {
        const naturalFitH = Math.round((widthPx - 14) / naturalImgRatio);
        // Portrait photos in >=2 col slots will side-wrap in Chromium, so keep height compact & natural
        imgH = naturalImgRatio < 1.1 && columnSpan >= 2
          ? Math.max(108, Math.min(185, Math.round(naturalFitH * 0.48)))
          : Math.max(88, Math.min(220, Math.round(imgH * 0.45 + naturalFitH * 0.55)));
      }
      minPhotoH = internalCols === 1 ? 82 : internalCols === 2 ? 100 : 114;
      recommendedPhotoH = imgH;
      const captionH = hasAuthenticCaption ? (internalCols === 1 ? 18 : 15) : 0;
      const measuredBodyBlockH = domSpan
        ? domSpan.bodyHeightPx
        : Math.max(4, Math.ceil(totalBodyLines / internalCols)) * linePx + paragraphGapH;
      // If portrait photo will side-wrap beside text in >=2 cols, media and body share vertical height!
      if (naturalImgRatio && naturalImgRatio < 1.1 && columnSpan >= 2) {
        const sideTextH = Math.round(measuredBodyBlockH * (columnSpan === 2 ? 1.38 : 1.25));
        bodyAndMediaH = Math.max(imgH + captionH, bulletsH + sideTextH) + 6;
        minBodyAndMediaH = Math.max(minPhotoH + captionH, bulletsH + sideTextH) + 5;
      } else {
        bodyAndMediaH = imgH + captionH + bulletsH + measuredBodyBlockH + 6;
        minBodyAndMediaH = minPhotoH + captionH + bulletsH + measuredBodyBlockH + 5;
      }
    } else {
      const underPhotoCols =
        internalCols >= 8 && bodyLen < 1250
          ? 4
          : internalCols === 7 && bodyLen < 1100
          ? 4
          : internalCols >= 5
          ? 3
          : internalCols === 4
          ? 2
          : 1;
      let imgH = internalCols >= 6 ? 178 : internalCols === 5 ? 188 : internalCols === 4 ? 170 : 154;
      if (naturalImgRatio && naturalImgRatio > 0.4 && naturalImgRatio < 3.2) {
        const photoZoneW = Math.max(120, Math.round(((widthPx - 16) * underPhotoCols) / internalCols));
        const natPhotoH = Math.round(photoZoneW / naturalImgRatio);
        imgH = Math.max(115, Math.min(240, Math.round(imgH * 0.4 + natPhotoH * 0.6)));
      }
      minPhotoH = internalCols >= 6 ? 118 : internalCols === 5 ? 128 : internalCols === 4 ? 118 : 108;
      recommendedPhotoH = imgH;
      const captionH = hasAuthenticCaption ? 16 : 0;

      const photoZoneH = imgH + captionH + bulletsH + 4;
      const sideCols = Math.max(1, internalCols - underPhotoCols);
      const sideCapacityLines = Math.floor(photoZoneH / linePx) * sideCols;
      const overflowBodyLines = Math.max(0, totalBodyLines - sideCapacityLines);
      const realUnderH =
        overflowBodyLines <= 0
          ? 4
          : Math.max(Math.ceil(2.2 * linePx), Math.ceil(overflowBodyLines / internalCols) * linePx + paragraphGapH + 4);
      bodyAndMediaH = photoZoneH + realUnderH;

      const minPhotoZoneH = minPhotoH + captionH + bulletsH + 4;
      const minSideCapLines = Math.floor(minPhotoZoneH / linePx) * sideCols;
      const minOverflowLines = Math.max(0, totalBodyLines - minSideCapLines);
      const minUnderH =
        minOverflowLines <= 0
          ? 4
          : Math.max(Math.ceil(2 * linePx), Math.ceil(minOverflowLines / internalCols) * linePx + paragraphGapH + 4);
      minBodyAndMediaH = minPhotoZoneH + minUnderH;
    }
  } else {
    const measuredBodyBlockH = domSpan
      ? domSpan.bodyHeightPx
      : Math.max(4, Math.ceil(totalBodyLines / internalCols)) * linePx + paragraphGapH;
    bodyAndMediaH = Math.max(minBodyClearanceH, bulletsH + measuredBodyBlockH + 5);
    minBodyAndMediaH = Math.max(minBodyClearanceH, bulletsH + measuredBodyBlockH + 4);
  }

  const totalH = Math.round(8 + headlineH + subheadH + bodyAndMediaH);
  const rawMinH = Math.round(6 + headlineH + subheadH + minBodyAndMediaH);
  const minFloor = internalCols === 1 ? 98 : 108;
  const maxCap = internalCols >= 4 ? 860 : 720;
  const naturalHeight = Math.max(minFloor, Math.min(maxCap, totalH));
  const minRequiredHeight = Math.max(minFloor, Math.min(naturalHeight, rawMinH));

  return {
    naturalHeight,
    minRequiredHeight,
    headlineSizePt,
    recommendedPhotoH,
    minPhotoH,
  };
}

/**
 * Maximum healthy broadsheet column span allowed for a story based on its authentic text volume,
 * role, and page number — strictly prevents single stories or continuations from stretching
 * across 7–8 columns (especially on the final page).
 */
function getMaxHealthyColumnSpan(
  entry: BatchItem,
  role: StoryLayoutRole,
  gridColumns: number,
  isLastPage = false
): number {
  const len = `${entry.story.leadParagraph || ''} ${entry.story.bodyContent || ''}`.trim().length;
  if (entry.continuedFromPage) {
    return Math.min(gridColumns, len >= 750 ? 4 : len >= 420 ? 3 : 2);
  }
  const hardPageCap = isLastPage ? Math.min(gridColumns, 5) : Math.min(gridColumns, 6);
  if (role === 'LEAD') {
    return Math.min(hardPageCap, len >= 700 ? 6 : 5);
  }
  if (len < 360) return Math.min(hardPageCap, 3);
  if (len < 680) return Math.min(hardPageCap, 4);
  if (len < 1100) return Math.min(hardPageCap, 4);
  return Math.min(hardPageCap, 5);
}

function resolveTargetPageIndexForStory(story: NewsArticle, totalPages: number): number {
  return EditionContentEligibilityService.classifyBroadsheetSection(story, totalPages).targetPageIndex;
}

const TOPIC_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid', 'news', 'report', 'update', 'dispatch', 'state', 'india', 'govt', 'minister', 'chief', 'police', 'today', 'latest',
  'మరియు', 'నుంచి', 'నుండి', 'కోసం', 'మీద', 'ద్వారా', 'వద్ద', 'లో', 'పై', 'తో', 'కి', 'కు', 'గా', 'అని', 'ఉంది', 'చేశారు', 'అన్నారు', 'తెలిపారు', 'వెల్లడించారు', 'పేర్కొన్నారు', 'మాట్లాడుతూ',
  'వ్యాఖ్యలు', 'సంచలన', 'ప్రకటన', 'విడుదల', 'ఏర్పాట్లు', 'విషయాలు', 'జిల్లాలో', 'రాష్ట్రంలో', 'భారీ', 'కొత్త', 'సమీక్ష', 'ప్రభుత్వ', 'ప్రభుత్వం', 'అధికారులు', 'నాయకులు', 'మంత్రులు', 'పోలీసులు',
  'నివేదిక', 'విశ్లేషణ', 'ప్రత్యేక', 'కథనం', 'వార్త', 'తెలుగు', 'సమాచారం', 'కేసు', 'ఘటన', 'ఆందోళన', 'సమావేశం', 'కార్యక్రమం', 'విమర్శలు', 'ఆరోపణలు', 'నిర్ణయం',
  'తెలంగాణ', 'ఆంధ్రప్రదేశ్', 'హైదరాబాద్', 'విజయవాడ', 'అమరావతి', 'తిరుపతి', 'విశాఖపట్నం', 'విశాఖ', 'గుంటూరు', 'వరంగల్', 'కడప', 'నెల్లూరు', 'కర్నూలు', 'అనంతపురం',
  'సీఎం', 'డిప్యూటీ', 'మంత్రి', 'ఎమ్మెల్యే', 'ఎంపీ', 'ప్రధాని', 'కేంద్ర', 'రాష్ట్ర',
]);

function stripIndicCombiningMarks(token: string): string {
  return token.replace(/\p{M}+/gu, '');
}

const CROSS_SCRIPT_ACRONYM_MAP: Record<string, string> = {
  'బీసీసీఐ': 'bcci',
  'ఐపీఎల్': 'ipl',
  'ఏపీఎస్ఆర్టీసీ': 'apsrtc',
  'ఆర్టీసీ': 'apsrtc',
  'ఏపీపీఎస్సీ': 'appsc',
  'డీఎస్సీ': 'dsc',
  'టీడీపీ': 'tdp',
  'వైఎస్సార్సీపీ': 'ysrcp',
  'వైఎస్ఆర్సీపీ': 'ysrcp',
  'బీఆర్ఎస్': 'brs',
  'బీజేపీ': 'bjp',
  'ఆర్బీఐ': 'rbi',
  'సెబీ': 'sebi',
  'ఇస్రో': 'isro',
  'జీఎస్టీ': 'gst',
  'యూపీఐ': 'upi',
  'ఎన్టీఆర్': 'ntr',
  'సీబీఐ': 'cbi',
  'ఎన్ఐఏ': 'nia',
  'ఓటీటీ': 'ott',
  'ఎన్సీపీసీఆర్': 'ncpcr',
  'ఐవీఎఫ్': 'ivf',
};

export function extractHeadlineTopicTokens(story: NewsArticle): string[] {
  // Use HEADLINE ONLY so common body reporting vocabulary never causes false-positive story deletion.
  // Include \p{M} (Unicode Combining Marks) so Telugu/Indic matras stay attached to base consonants.
  const normalized = `${story.headline || ''}`
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ');
  const raw = normalized
    .split(/\s+/)
    .map((t) => {
      const trimmed = t.trim();
      return CROSS_SCRIPT_ACRONYM_MAP[trimmed] || trimmed;
    })
    .filter((t) => {
      if (!t || TOPIC_STOPWORDS.has(t)) return false;
      const baseLen = stripIndicCombiningMarks(t).length;
      return (t.length >= 3 && baseLen >= 2) || /^\d{2,}$/.test(t);
    });
  return Array.from(new Set(raw));
}

function normalizeIndicConsonantSkeleton(token: string): string {
  // Strip vowel matras, anusvara/visarga, virama+ya conjunct glides, and fold Telugu phonetic equivalents
  return token
    .replace(/\p{M}+/gu, '')
    .replace(/[\u0C00-\u0C04\u0C3E-\u0C56\u0C62\u0C63\u0900-\u0903\u093A-\u094F]/g, '')
    .replace(/ష/g, 'శ')
    .replace(/ణ/g, 'న')
    .replace(/ళ/g, 'ల')
    .replace(/ఖ/g, 'క')
    .replace(/ఘ/g, 'గ')
    .replace(/ఛ/g, 'చ')
    .replace(/ఝ/g, 'జ')
    .replace(/ఠ/g, 'ట')
    .replace(/ఢ/g, 'డ')
    .replace(/థ/g, 'త')
    .replace(/ధ/g, 'ద')
    .replace(/ఫ/g, 'ప')
    .replace(/భ/g, 'బ')
    .replace(/య(?=[మనరలవ])/g, '');
}

function topicTokensFuzzyMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const isIndicA = /[\u0900-\u0D7F]/.test(a);
  const isIndicB = /[\u0900-\u0D7F]/.test(b);
  if (isIndicA && isIndicB) {
    const baseA = stripIndicCombiningMarks(a);
    const baseB = stripIndicCombiningMarks(b);
    const minBase = Math.min(baseA.length, baseB.length);
    const maxBase = Math.max(baseA.length, baseB.length);
    if (minBase >= 3) {
      if (baseA === baseB) return true;
      // Handle Indic case/inflection suffixes (e.g. జగన్ vs జగన్‌పై, సూర్యవంశీ vs సూర్యవంశీకి, పుమా vs పుమాతో)
      if (minBase >= 3 && maxBase - minBase <= 3 && (a.startsWith(b) || b.startsWith(a) || baseA.startsWith(baseB) || baseB.startsWith(baseA))) {
        return true;
      }
    }
    const skelA = normalizeIndicConsonantSkeleton(a);
    const skelB = normalizeIndicConsonantSkeleton(b);
    const minSkel = Math.min(skelA.length, skelB.length);
    const maxSkel = Math.max(skelA.length, skelB.length);
    if (
      minSkel >= 2 &&
      maxSkel - minSkel <= 2 &&
      (skelA === skelB || (minSkel >= 3 && (skelA.startsWith(skelB) || skelB.startsWith(skelA))))
    ) {
      return true;
    }
    // Telugu derivational stem match (e.g. స్పష్టత vs స్పష్టీకరణ -> సపశట)
    if (minSkel >= 4 && skelA.slice(0, 4) === skelB.slice(0, 4)) {
      return true;
    }
    return false;
  }
  const minL = Math.min(a.length, b.length);
  if (minL < 5) return false;
  const prefixLen = minL >= 6 ? 5 : minL;
  return a.slice(0, prefixLen) === b.slice(0, prefixLen);
}

export function hasSharedHeadlineAnchor(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  return tokensA.some((ta) => {
    const baseLen = stripIndicCombiningMarks(ta).length;
    if (baseLen < 3 && !/^\d{2,}$/.test(ta)) return false;
    return tokensB.some((tb) => topicTokensFuzzyMatch(ta, tb));
  });
}

function buildCompoundBigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    out.push(tokens[i] + tokens[i + 1]);
  }
  return out;
}

const CANONICAL_ACRONYM_TOKENS = new Set(Object.values(CROSS_SCRIPT_ACRONYM_MAP));

export function areStoriesSameTopicCluster(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length < 2 || tokensB.length < 2) return false;
  const expA = [...tokensA, ...buildCompoundBigrams(tokensA)];
  const expB = [...tokensB, ...buildCompoundBigrams(tokensB)];
  let shared = 0;
  let longShared = 0;
  let numericShared = 0;
  let acronymShared = 0;
  for (const ta of tokensA) {
    if (expB.some((tb) => topicTokensFuzzyMatch(ta, tb))) {
      shared++;
      if (/^\d{2,}$/.test(ta)) numericShared++;
      const isAcronym = CANONICAL_ACRONYM_TOKENS.has(ta);
      if (isAcronym) acronymShared++;
      const baseLen = stripIndicCombiningMarks(ta).length;
      if (ta.length >= 5 || isAcronym || (/[\u0900-\u0D7F]/.test(ta) && baseLen >= 3)) {
        longShared++;
      }
    }
  }
  // Catch compound-vs-spaced duplicates not counted in tokensA (e.g. కోడి + పందేలు vs కోడిపందాలు)
  if (shared < 2) {
    for (const bg of buildCompoundBigrams(tokensA)) {
      if (tokensB.some((tb) => topicTokensFuzzyMatch(bg, tb))) {
        shared += 2;
        longShared += 1;
        break;
      }
    }
  }
  void expA;
  if (shared < 2) return false;
  const minLen = Math.min(tokensA.length, tokensB.length);
  const overlapRatio = shared / Math.max(1, minLen);
  const approxUnion = Math.max(1, tokensA.length + tokensB.length - shared);
  const jaccard = shared / approxUnion;
  return (
    (jaccard >= 0.25 && shared >= 2 && longShared >= 2) ||
    shared >= 3 ||
    (shared >= 2 && longShared >= 2 && overlapRatio >= 0.36) ||
    (shared >= 2 && numericShared >= 1 && longShared >= 1) ||
    (acronymShared >= 1 && shared >= 2)
  );
}

/**
 * Deduplicates near-identical news events across the edition using strict headline similarity
 * or exact unwrapped photo URL + shared headline anchor, without starving distinct news stories.
 */
function partitionByTopicDiversity(entries: ScoredStoryEntry[]): {
  primary: ScoredStoryEntry[];
  deferred: ScoredStoryEntry[];
} {
  const primary: ScoredStoryEntry[] = [];
  const deferred: ScoredStoryEntry[] = [];
  const clusters: { tokens: string[]; photoKey: string; count: number }[] = [];

  for (const entry of entries) {
    const tokens = extractHeadlineTopicTokens(entry.story);
    const photoKey = normalizePhotoUrlKey(resolveArticleImage(entry.story));
    const matchedCluster = clusters.find(
      (c) =>
        areStoriesSameTopicCluster(c.tokens, tokens) ||
        (Boolean(photoKey && c.photoKey && photoKey === c.photoKey) && hasSharedHeadlineAnchor(c.tokens, tokens))
    );
    if (matchedCluster) {
      if (matchedCluster.count >= 1) {
        deferred.push(entry);
        continue;
      }
      matchedCluster.count += 1;
      primary.push(entry);
    } else {
      clusters.push({ tokens, photoKey, count: 1 });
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
  remainingPool: ScoredStoryEntry[],
  daySeed: number = activeEditionDaySeed
): ColumnGroupSpec[] {
  const storyLens = remainingPool
    .slice(0, 8)
    .map((e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length);
  const avgChars =
    storyLens.length > 0
      ? storyLens.reduce((s, n) => s + n, 0) / storyLens.length
      : 700;
  const maxTopLen = storyLens.length > 0 ? Math.max(...storyLens.slice(0, 3)) : 700;
  const minTopLen = storyLens.length > 1 ? Math.min(...storyLens.slice(0, 3)) : 700;
  const safeDaySeed = Number.isFinite(daySeed) ? Math.abs(Math.trunc(daySeed)) : 0;

  if (columnCount >= 8) {
    if (deckIndex === 0) {
      if (pageNumber === 1) {
        const sparsePage = remainingPool.length <= 5;
        const hasTrueBriefForCol1 =
          remainingPool.length >= 6 &&
          remainingPool.some(
            (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length < 520
          );
        const leadImgSide: 'left' | 'right' = safeDaySeed % 2 === 0 ? 'left' : 'right';
        const altLeadImgSide: 'left' | 'right' = leadImgSide === 'left' ? 'right' : 'left';
        const useLeadTop = sparsePage || maxTopLen < 880;
        const hasCompactForTwoCol =
          remainingPool.length >= 6 &&
          remainingPool.filter(
            (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length <= 820
          ).length >= 2;
        const hasBalancedTwinStories =
          remainingPool.length >= 4 &&
          (sparsePage || (maxTopLen / Math.max(240, minTopLen) <= 2.25));
        const hasLongLeadFor6 =
          remainingPool.length >= 5 &&
          maxTopLen >= 920 &&
          remainingPool.some(
            (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length <= 680
          );

        const frontPageCandidates: ColumnGroupSpec[][] = [
          // 1. Classic 5+3 (Lead Left, Secondary Right)
          [
            {
              columnStart: 1,
              columnSpan: 5,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : leadImgSide,
              showBullets: true,
            },
            { columnStart: 6, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          ],
          // 2. Mirrored Asymmetric 3+5 (Secondary Left, Lead Right)
          [
            { columnStart: 1, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
            {
              columnStart: 4,
              columnSpan: 5,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : altLeadImgSide,
              showBullets: true,
            },
          ],
        ];

        // 3. Balanced Twin Hero 4+4 (only when top stories have comparable depth — zero blank voids)
        if (hasBalancedTwinStories) {
          frontPageCandidates.push([
            {
              columnStart: 1,
              columnSpan: 4,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : leadImgSide,
              showBullets: true,
            },
            {
              columnStart: 5,
              columnSpan: 4,
              roleHint: 'SECONDARY_LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : altLeadImgSide,
            },
          ]);
        }

        // 4. Classic Broadsheet 1+5+2 (Left Brief Rail) & 2+5+1 (Right Brief Rail) — ONLY with true short brief
        if (hasTrueBriefForCol1) {
          frontPageCandidates.push([
            { columnStart: 1, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
            {
              columnStart: 2,
              columnSpan: 5,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : leadImgSide,
              showBullets: true,
            },
            { columnStart: 7, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          ]);
          frontPageCandidates.push([
            { columnStart: 1, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
            {
              columnStart: 3,
              columnSpan: 5,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: useLeadTop ? 'top' : altLeadImgSide,
              showBullets: true,
            },
            { columnStart: 8, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
          ]);
        }

        // 5. Centerpiece 2+4+2 Broadsheet Anchor (only when two compact flanks exist so no skyscraper stretching)
        if (hasCompactForTwoCol && avgChars <= 960) {
          frontPageCandidates.push([
            { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
            {
              columnStart: 3,
              columnSpan: 4,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: maxTopLen >= 860 && !sparsePage ? leadImgSide : 'top',
              showBullets: true,
            },
            { columnStart: 7, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          ]);
        }

        // 6. Panoramic Command Lead 6+2 (only when lead is substantial and a compact side story balances it)
        if (hasLongLeadFor6) {
          frontPageCandidates.push([
            {
              columnStart: 1,
              columnSpan: 6,
              roleHint: 'LEAD',
              preferPhoto: true,
              imgPlacement: leadImgSide,
              showBullets: true,
            },
            { columnStart: 7, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          ]);
        }

        return frontPageCandidates[safeDaySeed % frontPageCandidates.length];
      }

      const sparseInnerPage = remainingPool.length <= 5;
      const innerSide: 'left' | 'right' = (safeDaySeed + pageNumber) % 2 === 0 ? 'left' : 'right';
      const innerAltSide: 'left' | 'right' = innerSide === 'left' ? 'right' : 'left';
      const innerTopCandidates: ColumnGroupSpec[][] = [
        [
          { columnStart: 1, columnSpan: 4, roleHint: 'LEAD', preferPhoto: true, imgPlacement: sparseInnerPage ? 'top' : innerSide, showBullets: true },
          { columnStart: 5, columnSpan: 4, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: sparseInnerPage ? 'top' : innerAltSide },
        ],
        [
          { columnStart: 1, columnSpan: 5, roleHint: 'LEAD', preferPhoto: true, imgPlacement: sparseInnerPage ? 'top' : innerSide, showBullets: true },
          { columnStart: 6, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
        ],
        [
          { columnStart: 1, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: sparseInnerPage ? 'top' : innerSide },
          { columnStart: 4, columnSpan: 5, roleHint: 'LEAD', preferPhoto: true, imgPlacement: sparseInnerPage ? 'top' : innerAltSide, showBullets: true },
        ],
      ];
      return innerTopCandidates[(pageNumber + safeDaySeed) % innerTopCandidates.length];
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
      [
        { columnStart: 1, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'left' },
        { columnStart: 4, columnSpan: 5, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: 'right', showBullets: true },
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
      [
        { columnStart: 1, columnSpan: 2, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
        { columnStart: 3, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 5, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 7, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
      ],
    ];
    const shortCount = remainingPool.filter(
      (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length < 380
    ).length;
    const longCount = remainingPool.filter(
      (e) => (`${e.story.leadParagraph || ''} ${e.story.bodyContent || ''}`).trim().length >= 460
    ).length;
    // When 3 stories remain on a lower deck (e.g., 3 sports/district stories at bottom of Page 4),
    // ALWAYS lay them out side-by-side horizontally (3+2+3, 3+3+2, or 2+3+3) rather than stacking wide single rows!
    if (remainingPool.length === 3) {
      const tripleRowPatterns: ColumnGroupSpec[][] = [
        [
          { columnStart: 1, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 4, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 6, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        ],
        [
          { columnStart: 1, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 4, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 7, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        ],
        [
          { columnStart: 1, columnSpan: 2, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 3, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 6, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        ],
      ];
      return tripleRowPatterns[(deckIndex + pageNumber + safeDaySeed) % tripleRowPatterns.length];
    }
    if (remainingPool.length === 2) {
      return [
        { columnStart: 1, columnSpan: 4, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
        { columnStart: 5, columnSpan: 4, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: 'top' },
      ];
    }
    if (remainingPool.length <= 5 && longCount >= 2) {
      const useTopBannerOnSparse = deckIndex <= 1 && remainingPool.length <= 3;
      const sparseWide: ColumnGroupSpec[][] = [
        [
          { columnStart: 1, columnSpan: 4, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'left', showBullets: true },
          { columnStart: 5, columnSpan: 4, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'right' },
        ],
        [
          { columnStart: 1, columnSpan: 5, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'left', showBullets: true },
          { columnStart: 6, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'right' },
        ],
        [
          { columnStart: 1, columnSpan: 3, roleHint: 'STANDARD', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'left' },
          { columnStart: 4, columnSpan: 5, roleHint: 'FEATURE', preferPhoto: true, imgPlacement: useTopBannerOnSparse ? 'top' : 'right', showBullets: true },
        ],
      ];
      return sparseWide[(deckIndex + pageNumber + safeDaySeed) % sparseWide.length];
    }
    const useCompact = avgChars < 600 || (shortCount > longCount && shortCount >= 2);
    const bank = useCompact ? compactPatterns : widePatterns;
    return bank[(deckIndex + pageNumber + safeDaySeed) % bank.length];
  }

  if (columnCount >= 6) {
    if (deckIndex === 0) {
      const sixTop: ColumnGroupSpec[][] = [
        [
          { columnStart: 1, columnSpan: 4, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 5, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
        ],
        [
          { columnStart: 1, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          { columnStart: 3, columnSpan: 4, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'right', showBullets: true },
        ],
        [
          { columnStart: 1, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'top', showBullets: true },
          { columnStart: 4, columnSpan: 3, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
        ],
      ];
      return sixTop[(pageNumber + safeDaySeed) % sixTop.length];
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
    return patterns6[(deckIndex + pageNumber + safeDaySeed) % patterns6.length];
  }

  if (columnCount === 5) {
    if (deckIndex === 0) {
      return (pageNumber + safeDaySeed) % 2 === 0
        ? [
            { columnStart: 1, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'top', showBullets: true },
            { columnStart: 4, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
          ]
        : [
            { columnStart: 1, columnSpan: 2, roleHint: 'SECONDARY_LEAD', preferPhoto: true, imgPlacement: 'top' },
            { columnStart: 3, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'top', showBullets: true },
          ];
    }
    return (deckIndex + safeDaySeed) % 2 === 1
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
    return (pageNumber + safeDaySeed) % 2 === 0
      ? [
          { columnStart: 1, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'left', showBullets: true },
          { columnStart: 4, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
        ]
      : [
          { columnStart: 1, columnSpan: 1, roleHint: 'BRIEF', preferPhoto: false, imgPlacement: 'none' },
          { columnStart: 2, columnSpan: 3, roleHint: 'LEAD', preferPhoto: true, imgPlacement: 'right', showBullets: true },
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
    activeDomMeasurements = input.measuredMetrics || null;
    activeEditionDaySeed = computeEditionDaySeed(
      input.edition?.publicationDate,
      input.edition?.brandId || input.edition?.tenantId
    );
    try {
      return PagePlanningEngine.planEditionLayoutInternal(input);
    } finally {
      activeDomMeasurements = null;
      activeEditionDaySeed = 0;
    }
  }

  private static planEditionLayoutInternal(input: PagePlanningInput): PagePlanningOutput {
    const {
      edition,
      template,
      stories: rawStories,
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
      (rawStories || []).slice(0, 5).map((s) => `${s.headline || ''} ${s.bodyContent || ''}`).join(' ') || edition.brandName || '',
      (edition as any).language
    );

    // Upfront foreign-script sanitization & lead/body deduplication on every incoming story so
    // ALL downstream height measurements, sentence-boundary jumps, and final placements are clean.
    const stories: NewsArticle[] = (rawStories || []).map((s) => {
      const storyScript = detectIndicScript(`${s.headline || ''} ${s.bodyContent || ''}`, editionScript);
      const merged = mergeLeadAndBodyWithoutDuplication(s.leadParagraph, s.bodyContent, storyScript);
      return {
        ...s,
        headline: sanitizeForeignScriptGlitches(s.headline || '', storyScript),
        subheadline: s.subheadline ? sanitizeForeignScriptGlitches(s.subheadline, storyScript) : s.subheadline,
        leadParagraph: merged.leadParagraph,
        bodyContent: merged.bodyContent,
        imageCaption: (s as any).imageCaption
          ? sanitizeForeignScriptGlitches((s as any).imageCaption, storyScript)
          : (s as any).imageCaption,
      };
    });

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

    // 2. Place Genuine Booked Advertisements first as immovable hard constraints.
    //    Phase 5: Automatically collapse unbooked / empty advertisement placeholders so they never leave blank boxes!
    const validBookedAds = advertisements.filter((ad) => isValidBookedAdvertisement(ad));
    for (const ad of validBookedAds) {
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

    // 4. Classify into Strict 3 Tiers & Rank Candidate Stories
    // Tier 1: User / Paper Owner (approved & published) -> Mandatory First
    // Tier 2: Marketplace Purchased -> Mandatory Second
    // Tier 3: Free App News -> Fill remaining space strictly by score
    const candidates = stories.filter((s) => !lockedStoryIds.has(s.articleId));
    const scoredStories: ScoredStoryEntry[] = candidates.map((story) => {
      const classification = EditionContentEligibilityService.classifyStoryTier(story, edition.tenantId);
      const tier = classification.publicationTier;
      const storyOrigin = classification.storyOrigin;

      const pOverride = storyPriorities[story.articleId];
      const editorialPriority = pOverride?.editorialPriority ?? (story.editorialStatus === 'approved' || story.editorialStatus === 'published' ? 8 : 6);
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
      const evalPol = EditionContentEligibilityService.evaluateLeaderAndPoliticalPriority(story);
      const beatInfo = EditionContentEligibilityService.classifyBroadsheetSection(story, totalPages);

      let score: number;
      if (tier === 3) {
        // Tier 3 (Free App News): ranked by score + Leader Stature Hierarchy + Political Priority
        score = EditionContentEligibilityService.computeFreeNewsScore(story);
        if (pOverride?.publisherPriority) score += pOverride.publisherPriority * 10;
        if (pOverride?.editorOverridePriority) score += pOverride.editorOverridePriority * 25;
      } else {
        score = editorialPriority * 15;
        score += typeof (story as any).newsScore === 'number' ? (story as any).newsScore * 4 : 200;
        score += typeof (story as any).publicInterestScore === 'number' ? (story as any).publicInterestScore * 2 : 100;
        score += evalPol.leaderBonus + evalPol.politicalBonus;
        if (isBreaking) score += 220;
        else if (evalPol.isBreakingCandidate) score += 120;
        if (fullBodyLen >= 900) score += 140;
        else if (fullBodyLen >= 500) score += 80;
        else if (fullBodyLen < 240) score -= 120;
        if (hasImage) score += 45;
        if (story.category === 'Front Page (A1)' || story.category === 'ముఖ్యాంశాలు') score += 120;
        if (pOverride?.publisherPriority) score += pOverride.publisherPriority * 10;
        if (pOverride?.editorOverridePriority) score += pOverride.editorOverridePriority * 25;
      }

      const priority: StoryLayoutPriority = {
        editorialPriority,
        breakingStatus: isBreaking || evalPol.isBreakingCandidate,
        articleType: story.category || 'General News',
        freshnessHours: 2,
        section: story.printPageSection || 'Front Page',
        wordCount,
        hasImage,
        publisherPriority: pOverride?.publisherPriority ?? 5,
        editorOverridePriority: pOverride?.editorOverridePriority,
        calculatedScore: score,
        publicationTier: tier,
        storyOrigin,
        leaderRank: evalPol.leaderRank,
        matchedLeaderName: evalPol.matchedLeaderName,
        editorialSection: beatInfo.sectionKey,
        isBreakingCandidate: isBreaking || evalPol.isBreakingCandidate,
      };

      return { story, priority, score, tier, storyOrigin };
    });

    // Strict deterministic sort: Tier 1 first, then Tier 2, then Tier 3; within each tier, highest score first
    scoredStories.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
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
        brandName: input.brandName,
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
      const preferredPageIdx = role === 'LEAD' ? 0 : resolveTargetPageIndexForStory(story, pages.length);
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
        tierBreakdown: {
          userOwnerPlaced: new Set(finalPlacements.filter((p) => p.priority?.publicationTier === 1).map((p) => p.newsId)).size,
          userOwnerTotal: scoredStories.filter((s) => s.tier === 1).length,
          marketplacePlaced: new Set(finalPlacements.filter((p) => p.priority?.publicationTier === 2).map((p) => p.newsId)).size,
          marketplaceTotal: scoredStories.filter((s) => s.tier === 2).length,
          freeAppPlaced: new Set(finalPlacements.filter((p) => (p.priority?.publicationTier ?? 3) === 3).map((p) => p.newsId)).size,
          freeAppTotal: scoredStories.filter((s) => s.tier === 3).length,
        },
        unplacedMandatoryCount: unplacedStories.filter(
          (u) => EditionContentEligibilityService.classifyStoryTier(u.story, edition.tenantId).publicationTier <= 2
        ).length,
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
    brandName?: string;
  }): PagePlanningOutput {
    const {
      edition,
      template,
      grid,
      pages,
      scoredStories,
      existingPlacements,
      brandName,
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

    // Strictly deduplicate near-identical wire/duplicate stories across the edition:
    // Keep mandatory Tier 1/2 stories intact, permanently suppress duplicate Tier 3 items
    // so the same event NEVER repeats 2-3 times across Pages 6-8.
    const { primary: dedupedMandatory, deferred: mandatoryDupReserve } = partitionByTopicDiversity(
      availablePool.filter((e) => e.tier <= 2)
    );
    const mandatoryPool = dedupedMandatory;
    const tier3RawPool = availablePool.filter((e) => e.tier === 3);
    const mandatorySignatures = mandatoryPool.map((e) => ({
      tokens: extractHeadlineTopicTokens(e.story),
      photoKey: normalizePhotoUrlKey(resolveArticleImage(e.story)),
    }));
    const tier3NonDupOfMandatory: ScoredStoryEntry[] = [];
    const tier3DupReserve: ScoredStoryEntry[] = [];
    for (const entry of tier3RawPool) {
      const tok = extractHeadlineTopicTokens(entry.story);
      const photoKey = normalizePhotoUrlKey(resolveArticleImage(entry.story));
      const isDupOfMandatory = mandatorySignatures.some(
        (ms) =>
          areStoriesSameTopicCluster(ms.tokens, tok) ||
          (Boolean(photoKey && ms.photoKey && photoKey === ms.photoKey) && hasSharedHeadlineAnchor(ms.tokens, tok))
      );
      if (isDupOfMandatory) {
        tier3DupReserve.push(entry);
      } else {
        tier3NonDupOfMandatory.push(entry);
      }
    }
    const { primary: diverseTier3, deferred: deferredTopicPool } = partitionByTopicDiversity(tier3NonDupOfMandatory);
    const allDeferredDups = [...mandatoryDupReserve, ...deferredTopicPool, ...tier3DupReserve];
    // Always keep unique stories strictly ahead of duplicates, and permanently suppress near-duplicate wire copies
    // whenever we have enough unique stories to fill the edition (>= 3.5 stories/page or >= 14 total).
    const minDenseStoriesFloor = Math.max(Math.ceil(totalPages * 3.5), 14);
    const hasEnoughUniqueStories = mandatoryPool.length + diverseTier3.length >= minDenseStoriesFloor;
    const primaryPool: ScoredStoryEntry[] = hasEnoughUniqueStories
      ? [...mandatoryPool, ...diverseTier3]
      : [...mandatoryPool, ...diverseTier3, ...allDeferredDups];
    const suppressedDuplicateIds = new Set<string>(
      hasEnoughUniqueStories ? allDeferredDups.map((e) => e.story.articleId) : []
    );
    const reserveFromTopics: ScoredStoryEntry[] = [];

    // Category-to-Page Routing + Leader Stature Front Page Mix + Sparse Section State/Regional Fallback
    const pageStoryBatches: BatchItem[][] = Array.from({ length: totalPages }, () => []);
    const pageBatchEstArea: number[] = Array.from({ length: totalPages }, () => 0);
    const assignedIds = new Set<string>();
    const nativeAssignedPageMap = new Map<string, number>();

    const footerBottomMargin = Math.max(26, grid.margins.bottom - 10);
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

    const assignToPage = (
      pIdx: number,
      entry: ScoredStoryEntry,
      frontPriority = false,
      isNativeSection = false
    ) => {
      if (assignedIds.has(entry.story.articleId)) return false;
      assignedIds.add(entry.story.articleId);
      if (isNativeSection) {
        nativeAssignedPageMap.set(entry.story.articleId, pIdx);
      }
      if (frontPriority) {
        pageStoryBatches[pIdx].unshift({ ...entry });
      } else {
        pageStoryBatches[pIdx].push({ ...entry });
      }
      pageBatchEstArea[pIdx] += estimateStoryAreaPx(entry);
      return true;
    };

    const countSameTopicOnPage = (pIdx: number, story: NewsArticle): number => {
      const toks = extractHeadlineTopicTokens(story);
      if (toks.length < 2) return 0;
      let count = 0;
      for (const existing of pageStoryBatches[pIdx]) {
        if (areStoriesSameTopicCluster(extractHeadlineTopicTokens(existing.story), toks)) {
          count++;
        }
      }
      return count;
    };

    const pickSparsestPageIdx = (
      preferredIdx: number,
      allowOverBudget: boolean,
      storyForGuard?: NewsArticle
    ): number => {
      const isSoft =
        storyForGuard && totalPages >= 4
          ? EditionContentEligibilityService.isSoftEntertainmentOrGlamour(storyForGuard)
          : false;
      const findBest = (strictTopicCap: boolean, forbidFrontForSoft: boolean): number => {
        let bestPageIdx = -1;
        let lowestRatio = Infinity;
        for (let pIdx = 0; pIdx < totalPages; pIdx++) {
          if (forbidFrontForSoft && pIdx === 0) continue;
          if (pageStoryBatches[pIdx].length >= maxPerPage) continue;
          if (strictTopicCap && storyForGuard && countSameTopicOnPage(pIdx, storyForGuard) >= 2) continue;
          const ratio = pageBatchEstArea[pIdx] / Math.max(1, pageUsableAreaBudget[pIdx]);
          if (!allowOverBudget && ratio >= 1.15 && pageStoryBatches[pIdx].length >= 4) continue;
          const sectionDistPenalty = Math.abs(pIdx - preferredIdx) * 0.04;
          const scoreRatio = ratio + sectionDistPenalty;
          if (scoreRatio < lowestRatio) {
            lowestRatio = scoreRatio;
            bestPageIdx = pIdx;
          }
        }
        return bestPageIdx;
      };
      if (isSoft) {
        const safe = findBest(true, true);
        if (safe !== -1) return safe;
        const softSpread = findBest(false, true);
        if (softSpread !== -1) return softSpread;
      }
      const topicSafe = findBest(true, false);
      if (topicSafe !== -1) return topicSafe;
      return findBest(false, false);
    };

    // =========================================================================
    // STAGE 1: FRONT PAGE (Page 1) ALLOCATOR
    // Top Leader Stature Hierarchy (PM -> CM -> DCM/Ex-CM/Union -> Ministers)
    // + 1–2 Reserved Front Page Slots for High-Impact Breaking / Public-Interest News
    // =========================================================================
    const frontPageTargetCount =
      primaryPool.length <= totalPages
        ? 1
        : primaryPool.length >= totalPages * 5 && grid.columnCount >= 8
        ? 8
        : Math.min(5, Math.max(2, primaryPool.length - (totalPages - 1)));

    const frontLeaderUsageCount = new Map<string, number>();

    // Helper: sort candidates by Tier first, then Leader Stature Rank (1 best -> 5), then Score descending
    const sortByLeaderHierarchy = (a: ScoredStoryEntry, b: ScoredStoryEntry) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      const rA = a.priority.leaderRank && a.priority.leaderRank > 0 ? a.priority.leaderRank : 99;
      const rB = b.priority.leaderRank && b.priority.leaderRank > 0 ? b.priority.leaderRank : 99;
      if (rA !== rB) return rA - rB;
      return b.score - a.score;
    };

    // 1A. Reserve 1–2 Front Page slots for top non-leader Breaking / Major Public-Interest stories
    const breakingSlotQuota = frontPageTargetCount >= 6 ? 2 : frontPageTargetCount >= 3 ? 1 : 0;
    const breakingCandidates = primaryPool
      .filter(
        (e) =>
          e.priority.isBreakingCandidate &&
          (!e.priority.leaderRank || e.priority.leaderRank === 0) &&
          !EditionContentEligibilityService.isSoftEntertainmentOrGlamour(e.story)
      )
      .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));

    const pickedBreakingForFront: ScoredStoryEntry[] = [];
    for (const bc of breakingCandidates) {
      if (pickedBreakingForFront.length >= breakingSlotQuota) break;
      pickedBreakingForFront.push(bc);
    }

    // 1B. Select Top Leader-Ranked Political Stories for Front Page (max 2 per single leader on P1 for diversity)
    const leaderSlotsTarget = Math.max(1, frontPageTargetCount - pickedBreakingForFront.length);
    const leaderCandidates = primaryPool
      .filter((e) => (e.priority.leaderRank || 0) >= 1 && !pickedBreakingForFront.some((b) => b.story.articleId === e.story.articleId))
      .sort(sortByLeaderHierarchy);

    for (const entry of leaderCandidates) {
      if (pageStoryBatches[0].length >= leaderSlotsTarget) break;
      if (pageBatchEstArea[0] >= pageUsableAreaBudget[0] * 1.12 && pageStoryBatches[0].length >= 5) break;
      const leaderKey = entry.priority.matchedLeaderName || 'other';
      const usedForLeader = frontLeaderUsageCount.get(leaderKey) || 0;
      if (usedForLeader >= 2 && leaderCandidates.length > leaderSlotsTarget) continue;
      if (assignToPage(0, entry, false, true)) {
        frontLeaderUsageCount.set(leaderKey, usedForLeader + 1);
      }
    }

    // 1C. Place the 1–2 reserved Breaking / Public-Interest stories onto Front Page
    for (const bc of pickedBreakingForFront) {
      if (pageStoryBatches[0].length < maxPerPage) {
        assignToPage(0, bc, false, true);
      }
    }

    // =========================================================================
    // STAGE 2: NATIVE CATEGORY ROUTING FOR ALL INNER & SPECIALTY PAGES (Pages 2–8)
    // Native category matches ALWAYS claim the top/lead slots on their dedicated page!
    // =========================================================================
    const overflowEntries: ScoredStoryEntry[] = [];
    const tier1And2Unassigned = primaryPool.filter((e) => e.tier <= 2 && !assignedIds.has(e.story.articleId));
    const tier3Unassigned = primaryPool.filter((e) => e.tier === 3 && !assignedIds.has(e.story.articleId));

    const routeNativeBatch = (entries: ScoredStoryEntry[], isMandatory: boolean) => {
      for (const entry of entries) {
        if (assignedIds.has(entry.story.articleId)) continue;
        const beat = EditionContentEligibilityService.classifyBroadsheetSection(entry.story, totalPages);
        const targetIdx = beat.targetPageIndex;
        const underArea = pageBatchEstArea[targetIdx] < pageUsableAreaBudget[targetIdx] * 1.05;
        const sameTopicOnTarget = countSameTopicOnPage(targetIdx, entry.story);
        if (sameTopicOnTarget >= 2 && totalPages > 1) {
          overflowEntries.push(entry);
        } else if (pageStoryBatches[targetIdx].length < maxPerPage && (underArea || pageStoryBatches[targetIdx].length < 4)) {
          assignToPage(targetIdx, entry, false, beat.isNativeMatch);
        } else if (
          targetIdx === 0 &&
          totalPages >= 2 &&
          pageStoryBatches[1].length < maxPerPage &&
          pageBatchEstArea[1] < pageUsableAreaBudget[1] * 1.05
        ) {
          assignToPage(1, entry, false, true);
        } else if (isMandatory) {
          const spillIdx = pickSparsestPageIdx(targetIdx, true, entry.story);
          if (spillIdx !== -1) {
            assignToPage(spillIdx, entry, false, false);
          } else {
            overflowEntries.push(entry);
          }
        } else {
          overflowEntries.push(entry);
        }
      }
    };

    routeNativeBatch(tier1And2Unassigned, true);
    routeNativeBatch(tier3Unassigned, false);

    // Ensure Page 1 meets minimum healthy front-page count (promoting highest-scoring Political/Breaking stories first)
    if (pageStoryBatches[0].length < Math.min(frontPageTargetCount, 6)) {
      const needed = Math.min(frontPageTargetCount, 6) - pageStoryBatches[0].length;
      const promotable = primaryPool
        .filter((e) => !pageStoryBatches[0].some((f) => f.story.articleId === e.story.articleId))
        .filter((e) => {
          if (totalPages >= 4 && EditionContentEligibilityService.isSoftEntertainmentOrGlamour(e.story)) {
            return false;
          }
          const tIdx = resolveTargetPageIndexForStory(e.story, totalPages);
          return tIdx <= 2 || pageStoryBatches[tIdx].length > 3 || primaryPool.length <= totalPages * 2;
        })
        .sort(sortByLeaderHierarchy)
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
        nativeAssignedPageMap.set(entry.story.articleId, 0);
        pageStoryBatches[0].push({ ...entry });
        pageBatchEstArea[0] += estimateStoryAreaPx(entry);
      }
    }

    // =========================================================================
    // STAGE 3: SPARSE CATEGORY PAGE FALLBACK -> RELEVANT STATE / REGIONAL NEWS
    // When Business (P5), Crime (P6), Edu/Health/Tech (P7), or Sports/Cinema (P8)
    // has insufficient native stories, supplement remaining space with relevant
    // State/Regional news from overflow BEFORE touching generic overflow!
    // =========================================================================
    const isStateRegionalFallbackEligible = (e: ScoredStoryEntry) => {
      const sec = e.priority.editorialSection;
      return sec === 'state_regional' || sec === 'districts' || sec === 'politics';
    };

    // Sort overflow so State/Regional stories are picked first for sparse specialty pages
    const stateRegionalOverflow: ScoredStoryEntry[] = [];
    const otherOverflow: ScoredStoryEntry[] = [];
    for (const entry of overflowEntries) {
      if (isStateRegionalFallbackEligible(entry)) {
        stateRegionalOverflow.push(entry);
      } else {
        otherOverflow.push(entry);
      }
    }

    // First supplement sparse specialty pages (Pages 4..8) with State/Regional overflow
    const remainingOverflow: ScoredStoryEntry[] = [];
    for (const entry of stateRegionalOverflow) {
      let sparseTarget = -1;
      let lowestFill = 0.92;
      for (let pIdx = 2; pIdx < totalPages; pIdx++) {
        if (pageStoryBatches[pIdx].length >= maxPerPage) continue;
        const fill = pageBatchEstArea[pIdx] / Math.max(1, pageUsableAreaBudget[pIdx]);
        if (fill < lowestFill) {
          lowestFill = fill;
          sparseTarget = pIdx;
        }
      }
      if (sparseTarget !== -1) {
        assignToPage(sparseTarget, entry, false, false);
      } else {
        const bestPageIdx = pickSparsestPageIdx(resolveTargetPageIndexForStory(entry.story, totalPages), entry.tier <= 2, entry.story);
        if (bestPageIdx !== -1) {
          assignToPage(bestPageIdx, entry, false, false);
        } else {
          remainingOverflow.push(entry);
        }
      }
    }

    for (const entry of otherOverflow) {
      const preferredIdx = resolveTargetPageIndexForStory(entry.story, totalPages);
      const bestPageIdx = pickSparsestPageIdx(preferredIdx, entry.tier <= 2, entry.story);
      if (bestPageIdx !== -1) {
        assignToPage(bestPageIdx, entry, false, false);
      } else {
        remainingOverflow.push(entry);
      }
    }

    // Re-sort every page batch:
    // - Page 1: Tier -> Leader Stature Rank (PM -> CM -> DCM/Ex-CM -> Ministers) -> Breaking -> Score
    // - Pages 2–8: Native-category stories FIRST (so Sports/Cinema leads Page 8, Business leads Page 5!),
    //   then Tier -> Score descending!
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      if (pIdx === 0) {
        pageStoryBatches[0].sort((a, b) => {
          const softA = EditionContentEligibilityService.isSoftEntertainmentOrGlamour(a.story) ? 1 : 0;
          const softB = EditionContentEligibilityService.isSoftEntertainmentOrGlamour(b.story) ? 1 : 0;
          if (softA !== softB) return softA - softB;
          if (a.tier !== b.tier) return a.tier - b.tier;
          const rA = a.priority.leaderRank && a.priority.leaderRank > 0 ? a.priority.leaderRank : 99;
          const rB = b.priority.leaderRank && b.priority.leaderRank > 0 ? b.priority.leaderRank : 99;
          if (rA !== rB) return rA - rB;
          return b.score - a.score;
        });
      } else {
        pageStoryBatches[pIdx].sort((a, b) => {
          const nativeA = nativeAssignedPageMap.get(a.story.articleId) === pIdx ? 0 : 1;
          const nativeB = nativeAssignedPageMap.get(b.story.articleId) === pIdx ? 0 : 1;
          if (nativeA !== nativeB) return nativeA - nativeB;
          if (a.tier !== b.tier) return a.tier - b.tier;
          return b.score - a.score;
        });
      }
    }

    // Zero-Blank-Page Guarantee across all pages when pool >= totalPages (donate lowest-tier items first)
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
          // Pop from the tail (lowest tier / lowest score) so Tier 1 Page 1 lead is preserved
          const moved = pageStoryBatches[donorIdx].pop();
          if (moved) {
            pageBatchEstArea[donorIdx] = Math.max(0, pageBatchEstArea[donorIdx] - estimateStoryAreaPx(moved));
            pageStoryBatches[pIdx].push(moved);
            pageBatchEstArea[pIdx] += estimateStoryAreaPx(moved);
          } else break;
        }
      }
    }

    // Stage 3.5: Global Page-to-Page Area Equilibration
    // Prevents any single inner page (e.g. Page 4) from starving at 68-75% area while sibling pages overflow at 110%+.
    if (totalPages >= 2 && primaryPool.length >= totalPages * 3) {
      for (let eqPass = 0; eqPass < totalPages * 3; eqPass++) {
        let sparsestIdx = -1;
        let minRatio = Infinity;
        let fullestIdx = -1;
        let maxRatio = -Infinity;
        for (let pIdx = 0; pIdx < totalPages; pIdx++) {
          const r = pageBatchEstArea[pIdx] / Math.max(1, pageUsableAreaBudget[pIdx]);
          if (r < minRatio && pageStoryBatches[pIdx].length < maxPerPage) {
            minRatio = r;
            sparsestIdx = pIdx;
          }
          const minKeepOnDonor = 4;
          if (pIdx > 0 && r > maxRatio && pageStoryBatches[pIdx].length > minKeepOnDonor) {
            maxRatio = r;
            fullestIdx = pIdx;
          }
        }
        if (sparsestIdx === -1 || fullestIdx === -1 || sparsestIdx === fullestIdx) break;
        if (minRatio >= 0.96 || maxRatio - minRatio < 0.14) break;

        // Donate the tail-most non-native (or lowest-priority tail) story from fullestIdx to sparsestIdx
        const donorBatch = pageStoryBatches[fullestIdx];
        let donateIdx = -1;
        for (let k = donorBatch.length - 1; k >= 1; k--) {
          const cand = donorBatch[k];
          if (cand.continuedFromPage || cand.continuedOnPage) continue;
          if (nativeAssignedPageMap.get(cand.story.articleId) !== fullestIdx) {
            donateIdx = k;
            break;
          }
        }
        if (donateIdx === -1 && donorBatch.length > (fullestIdx === 0 ? 6 : 5)) {
          for (let k = donorBatch.length - 1; k >= 2; k--) {
            if (!donorBatch[k].continuedFromPage && !donorBatch[k].continuedOnPage) {
              donateIdx = k;
              break;
            }
          }
        }
        if (donateIdx === -1) break;
        const [donated] = donorBatch.splice(donateIdx, 1);
        const areaDelta = estimateStoryAreaPx(donated);
        pageBatchEstArea[fullestIdx] = Math.max(0, pageBatchEstArea[fullestIdx] - areaDelta);
        pageStoryBatches[sparsestIdx].push(donated);
        pageBatchEstArea[sparsestIdx] += areaDelta;
      }

      // Story-count skew guard: prevent any inner page from sitting at <= 5 stories (creating tall white voids)
      // while sibling inner pages hold >= 8 stories on dense editions. Prefer donating non-photo tail stories
      // so donor pages never lose photo density or spawn filler boxes.
      if (primaryPool.length >= totalPages * 6) {
        for (let cntPass = 0; cntPass < totalPages; cntPass++) {
          let minCntIdx = -1;
          let minCnt = Infinity;
          let maxCntIdx = -1;
          let maxCnt = -Infinity;
          for (let pIdx = 1; pIdx < totalPages; pIdx++) {
            const c = pageStoryBatches[pIdx].length;
            if (c < minCnt && c < maxPerPage) {
              minCnt = c;
              minCntIdx = pIdx;
            }
            if (c > maxCnt) {
              maxCnt = c;
              maxCntIdx = pIdx;
            }
          }
          if (minCntIdx === -1 || maxCntIdx === -1 || minCntIdx === maxCntIdx) break;
          if (minCnt >= 6 || maxCnt - minCnt < 3) break;
          const donorBatch = pageStoryBatches[maxCntIdx];
          let donateIdx = -1;
          // Pass 1: strongly prefer donating a non-photo tail story so donor keeps all its photos
          for (let k = donorBatch.length - 1; k >= 2; k--) {
            const cand = donorBatch[k];
            if (!cand.continuedFromPage && !cand.continuedOnPage && !cand.priority.hasImage) {
              donateIdx = k;
              break;
            }
          }
          // Pass 2: fallback to a photo story only if donor still keeps >= 4 photos
          if (donateIdx === -1 && donorBatch.filter((b) => b.priority.hasImage).length >= 5) {
            for (let k = donorBatch.length - 1; k >= 2; k--) {
              const cand = donorBatch[k];
              if (!cand.continuedFromPage && !cand.continuedOnPage) {
                donateIdx = k;
                break;
              }
            }
          }
          if (donateIdx === -1) break;
          const [donated] = donorBatch.splice(donateIdx, 1);
          const areaDelta = estimateStoryAreaPx(donated);
          pageBatchEstArea[maxCntIdx] = Math.max(0, pageBatchEstArea[maxCntIdx] - areaDelta);
          pageStoryBatches[minCntIdx].push(donated);
          pageBatchEstArea[minCntIdx] += areaDelta;
        }
      }
    }

    // Ensure every page gets >= 2 photo stories when enough photos exist (runs AFTER floor balancing)
    const totalPhotoCount = primaryPool.filter((e) => e.priority.hasImage).length;
    const minPhotosPerPage =
      totalPhotoCount >= totalPages * 2 ? 2 : totalPhotoCount >= totalPages ? 1 : 0;
    if (minPhotosPerPage > 0) {
      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        let currentPhotos = pageStoryBatches[pIdx].filter((b) => b.priority.hasImage).length;
        while (currentPhotos < minPhotosPerPage) {
          const ovIdx = remainingOverflow.findIndex((e) => e.priority.hasImage && !assignedIds.has(e.story.articleId));
          if (ovIdx !== -1) {
            const [picked] = remainingOverflow.splice(ovIdx, 1);
            assignToPage(pIdx, picked);
            currentPhotos++;
            continue;
          }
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
          // Prefer donating Tier 3 photo story before Tier 2 or Tier 1
          let donorItemIdx = -1;
          for (const targetTier of [3, 2, 1]) {
            donorItemIdx = pageStoryBatches[donorPageIdx].findIndex(
              (b, idx) => idx > 0 && b.priority.hasImage && b.tier === targetTier
            );
            if (donorItemIdx !== -1) break;
          }
          if (donorItemIdx === -1) break;
          const [movedPhoto] = pageStoryBatches[donorPageIdx].splice(donorItemIdx, 1);
          pageBatchEstArea[donorPageIdx] = Math.max(0, pageBatchEstArea[donorPageIdx] - estimateStoryAreaPx(movedPhoto));
          pageStoryBatches[pIdx].push(movedPhoto);
          pageStoryBatches[pIdx].sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));
          pageBatchEstArea[pIdx] += estimateStoryAreaPx(movedPhoto);
          currentPhotos++;

          const nonPhotoIdx = pageStoryBatches[pIdx].findIndex(
            (b) => !b.priority.hasImage && !b.continuedFromPage && b.tier === 3
          );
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
    const placedTopicEntries: { tokens: string[]; photoKey: string }[] = existingPlacements.map((p) => ({
      tokens: extractHeadlineTopicTokens({
        articleId: p.newsId,
        headline: p.articleTitle,
        leadParagraph: p.leadParagraph || '',
        bodyContent: p.bodyContent || '',
      } as NewsArticle),
      photoKey: normalizePhotoUrlKey(p.imageUrl),
    }));
    const activeRebalanceStoryIds = new Set<string>();
    const isDuplicateTopicAlreadyPlaced = (item: BatchItem): boolean => {
      if (item.continuedFromPage) return false;
      if (activeRebalanceStoryIds.has(item.story.articleId)) return false;
      if (!hasEnoughUniqueStories) return false;
      if (suppressedDuplicateIds.has(item.story.articleId)) return true;
      const photoKey = normalizePhotoUrlKey(resolveArticleImage(item.story));
      const toks = extractHeadlineTopicTokens(item.story);
      if (toks.length < 2) return false;
      return placedTopicEntries.some(
        (existing) =>
          areStoriesSameTopicCluster(existing.tokens, toks) ||
          (Boolean(photoKey && existing.photoKey && photoKey === existing.photoKey) &&
            hasSharedHeadlineAnchor(existing.tokens, toks))
      );
    };
    const recordPlacedStoryTopic = (item: BatchItem) => {
      if (item.continuedFromPage) return;
      const photoKey = normalizePhotoUrlKey(resolveArticleImage(item.story));
      const toks = extractHeadlineTopicTokens(item.story);
      if (toks.length >= 2 || photoKey) {
        placedTopicEntries.push({ tokens: toks, photoKey });
      }
    };

    const runDecksForPage = (
      state: PageComposerState,
      candidatePool: BatchItem[],
      stopAtTargetRatio?: number,
      maxDecksToPlace?: number
    ) => {
      const { page, endY, obstacleRects, pageDrafts, usedOnPage } = state;
      let decksPlacedThisCall = 0;

      const overlapsObstacle = (rect: { x: number; y: number; width: number; height: number }) =>
        obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(rect, r, 2));

      const resolveStoryImagePlacement = (
        entry: BatchItem,
        group: ColumnGroupSpec,
        trackAvailH: number
      ): ArticlePlacement['imagePlacement'] => {
        if (!entry.priority.hasImage || entry.continuedFromPage) return 'none';
        const len = storyTextLen(entry);
        if (group.columnSpan >= 3) {
          if (group.imgPlacement === 'top') return 'top';
          // Only use two-zone side photo wrap on genuinely substantial stories with enough vertical room;
          // medium 3-5 col stories use panoramic 'top' banner so side columns NEVER finish early into white cavities!
          const minTwoZoneChars = group.columnSpan >= 5 ? 880 : group.columnSpan === 4 ? 760 : 720;
          if (len >= minTwoZoneChars && trackAvailH >= 325) {
            return group.imgPlacement === 'right' ? 'right' : 'left';
          }
          return 'top';
        }
        if (group.columnSpan === 2) {
          return group.preferPhoto !== false ? 'top' : 'none';
        }
        return group.preferPhoto && trackAvailH >= 240 ? 'top' : 'none';
      };

      const pickFittingStoryForGroup = (
        group: ColumnGroupSpec,
        trackAvailH: number,
        widthPx: number,
        resolvedRole: StoryLayoutRole
      ): {
        entry: BatchItem;
        imgPlace: ArticlePlacement['imagePlacement'];
        measured: ReturnType<typeof measureStoryNaturalHeightPx>;
      } | null => {
        const candidatesLeft = candidatePool.filter(
          (s) =>
            !usedOnPage.has(s.story.articleId) &&
            (s.continuedFromPage || !globalUsedStoryIds.has(s.story.articleId)) &&
            !isDuplicateTopicAlreadyPlaced(s)
        );
        if (candidatesLeft.length === 0) return null;

        let pool = candidatesLeft;
        const hasHigherTierWaiting = candidatesLeft.some((s) => s.tier <= 2);
        if (group.columnSpan >= 3 && !hasHigherTierWaiting) {
          const longMatches = pool.filter((s) => storyTextLen(s) >= 420 || s.continuedFromPage);
          if (longMatches.length > 0) pool = longMatches;
        }

        const preferShort = trackAvailH < 270 || group.columnSpan === 1;
        const isLeadDeckSlot =
          resolvedRole === 'LEAD' || resolvedRole === 'SECONDARY_LEAD' || state.deckIndex === 0;
        const orderedPool = [...pool].sort((a, b) => {
          // Continuations from previous page MUST be placed first so jump links never orphan!
          const aCont = a.continuedFromPage ? 1 : 0;
          const bCont = b.continuedFromPage ? 1 : 0;
          if (aCont !== bCont) return bCont - aCont;
          // Strict Tier Priority ALWAYS wins first: Tier 1 (Owner) -> Tier 2 (Purchased) -> Tier 3 (Free)
          if (a.tier !== b.tier) return a.tier - b.tier;
          // Front Page above-the-fold LEAD / SECONDARY_LEAD MUST prioritize photo-bearing stories
          // so the top banner never prints as a photo-less wall of text when photo stories exist!
          if (page.pageNumber === 1 && isLeadDeckSlot && group.preferPhoto && a.priority.hasImage !== b.priority.hasImage) {
            return a.priority.hasImage ? -1 : 1;
          }
          // Within Tier 3 (Free App News) or inner-page Lead slots, strict score ordering dominates
          if (a.tier === 3 || isLeadDeckSlot) {
            if (b.score !== a.score) return b.score - a.score;
          }
          if (group.preferPhoto && a.priority.hasImage !== b.priority.hasImage) {
            return a.priority.hasImage ? -1 : 1;
          }
          if (!group.preferPhoto && group.columnSpan === 1 && a.priority.hasImage !== b.priority.hasImage) {
            return a.priority.hasImage ? 1 : -1;
          }
          if (b.score !== a.score) return b.score - a.score;
          return preferShort ? storyTextLen(a) - storyTextLen(b) : storyTextLen(b) - storyTextLen(a);
        });

        // Fallback list includes remaining candidates if the preferred subset didn't fit cleanly
        const fullSearchList =
          orderedPool.length === candidatesLeft.length
            ? orderedPool
            : [
                ...orderedPool,
                ...candidatesLeft
                  .filter((c) => !orderedPool.includes(c))
                  .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score)),
              ];

        let bestFallbackNoPhoto: {
          entry: BatchItem;
          imgPlace: ArticlePlacement['imagePlacement'];
          measured: ReturnType<typeof measureStoryNaturalHeightPx>;
        } | null = null;

        for (const cand of fullSearchList) {
          const jumpExtra = cand.continuedOnPage ? 18 : 0;
          const preferredImgPlace = resolveStoryImagePlacement(cand, group, trackAvailH);
          const measured = measureStoryNaturalHeightPx({
            story: cand.story,
            columnSpan: group.columnSpan,
            widthPx,
            role: resolvedRole,
            imgPlacement: preferredImgPlace,
            showBullets: Boolean(group.showBullets) && !cand.continuedFromPage,
            pageNumber: page.pageNumber,
          });

          // STRICT ZERO-CLIPPING RULE: never accept a story whose minimum non-clipping height exceeds trackAvailH!
          if (measured.minRequiredHeight + jumpExtra <= trackAvailH) {
            usedOnPage.add(cand.story.articleId);
            return { entry: cand, imgPlace: preferredImgPlace, measured };
          }

          // For compact bottom tracks (< 250px), allow clean text-only fallback if a story's body fits cleanly without photo
          if (!bestFallbackNoPhoto && preferredImgPlace !== 'none' && trackAvailH < 250) {
            const noPhotoMeasured = measureStoryNaturalHeightPx({
              story: cand.story,
              columnSpan: group.columnSpan,
              widthPx,
              role: resolvedRole,
              imgPlacement: 'none',
              showBullets: false,
              pageNumber: page.pageNumber,
            });
            if (noPhotoMeasured.minRequiredHeight + jumpExtra <= trackAvailH) {
              bestFallbackNoPhoto = { entry: cand, imgPlace: 'none', measured: noPhotoMeasured };
            }
          }

          // OVERFLOW-AWARE AUTO-CONTINUATION (Confirmed Editorial Policy):
          // If an authentic story on Page 1..N-1 exceeds trackAvailH and can cleanly jump to Page N+1,
          // split at an exact sentence boundary instead of clipping or rejecting it!
          if (
            page.pageNumber < totalPages &&
            pageStates.length <= page.pageNumber &&
            !cand.continuedFromPage &&
            !cand.continuedOnPage &&
            trackAvailH >= 158
          ) {
            const rawCombined = `${cand.story.leadParagraph || ''} ${cand.story.bodyContent || ''}`.trim();
            const allSentences = splitIntoJournalisticSentences(rawCombined);
            if (allSentences.length >= 5) {
              let bestKeep = 0;
              let bestSplitMeasured: ReturnType<typeof measureStoryNaturalHeightPx> | null = null;
              let bestSplitImg: ArticlePlacement['imagePlacement'] = preferredImgPlace;
              const tryImgs: ArticlePlacement['imagePlacement'][] =
                preferredImgPlace !== 'none' ? [preferredImgPlace, 'none'] : ['none'];

              for (const tryImg of tryImgs) {
                for (let k = allSentences.length - 2; k >= 3; k--) {
                  const keptText = allSentences.slice(0, k).join(' ');
                  const contText = allSentences.slice(k).join(' ');
                  if (keptText.length < 220 || contText.length < 150) continue;
                  const partialStory: NewsArticle = {
                    ...cand.story,
                    leadParagraph: allSentences[0],
                    bodyContent: allSentences.slice(1, k).join(' '),
                  };
                  const pm = measureStoryNaturalHeightPx({
                    story: partialStory,
                    columnSpan: group.columnSpan,
                    widthPx,
                    role: resolvedRole,
                    imgPlacement: tryImg,
                    showBullets: false,
                    pageNumber: page.pageNumber,
                  });
                  if (pm.minRequiredHeight + 20 <= trackAvailH) {
                    bestKeep = k;
                    bestSplitMeasured = pm;
                    bestSplitImg = tryImg;
                    break;
                  }
                }
                if (bestKeep >= 3) break;
              }

              if (bestKeep >= 2 && bestSplitMeasured) {
                const nextPageIdx = page.pageNumber; // 0-indexed next page
                const frontEntry: BatchItem = {
                  ...cand,
                  continuedOnPage: page.pageNumber + 1,
                  story: {
                    ...cand.story,
                    leadParagraph: allSentences[0],
                    bodyContent: allSentences.slice(1, bestKeep).join(' '),
                  },
                };
                const contEntry: BatchItem = {
                  ...cand,
                  placementIdOverride: `pl-${edition.editionId}-${cand.story.articleId}-cont-p${page.pageNumber + 1}`,
                  continuedFromPage: page.pageNumber,
                  priority: { ...cand.priority, hasImage: false },
                  story: {
                    ...cand.story,
                    leadParagraph: '',
                    bodyContent: allSentences.slice(bestKeep).join(' '),
                    heroImageUrl: undefined,
                    imageUrl: undefined,
                    coverImageUrl: undefined,
                  },
                };
                if (pageStoryBatches[nextPageIdx]) {
                  pageStoryBatches[nextPageIdx].push(contEntry);
                }
                usedOnPage.add(cand.story.articleId);
                return { entry: frontEntry, imgPlace: bestSplitImg, measured: bestSplitMeasured };
              }
            }
          }
        }

        if (bestFallbackNoPhoto) {
          usedOnPage.add(bestFallbackNoPhoto.entry.story.articleId);
          return bestFallbackNoPhoto;
        }
        return null;
      };

      const getColumnBottomLimit = (colIdx: number, yCur: number): number => {
        const cBounds = calculateBroadsheetFlushXBounds(grid, colIdx, 1);
        const obsBelow = obstacleRects
          .filter((r) => r.y > yCur + 12 && r.x < cBounds.x + cBounds.width - 2 && r.x + r.width > cBounds.x + 2)
          .map((r) => r.y - 4);
        return Math.min(endY, ...obsBelow);
      };

      const resolveUnblockedGroups = (rawGroups: ColumnGroupSpec[], yCur: number, probeH: number): ColumnGroupSpec[] => {
        const result: ColumnGroupSpec[] = [];
        for (const g of rawGroups) {
          // Check each column individually for BOTH immediate overlap at yCur AND differing obstacle ceilings below
          // so a partial-width ad (e.g. cols 7-8 on Page 1) never forces adjacent col 6 into an empty void!
          let runStart = -1;
          let runLen = 0;
          let runBottomCap = -1;

          const flushRun = () => {
            if (runStart !== -1 && runLen >= 1) {
              const isFullOriginal = runStart === g.columnStart && runLen === g.columnSpan;
              result.push(
                isFullOriginal
                  ? g
                  : {
                      columnStart: runStart,
                      columnSpan: runLen,
                      roleHint: runLen >= 3 ? g.roleHint || 'FEATURE' : 'STANDARD',
                      preferPhoto: runLen >= 2 ? g.preferPhoto !== false : false,
                      imgPlacement: runLen >= 3 ? g.imgPlacement || 'left' : runLen === 2 ? 'top' : 'none',
                      showBullets: runLen >= 3 ? g.showBullets : false,
                    }
              );
            }
            runStart = -1;
            runLen = 0;
            runBottomCap = -1;
          };

          for (let c = g.columnStart; c < g.columnStart + g.columnSpan; c++) {
            const cBounds = calculateBroadsheetFlushXBounds(grid, c, 1);
            const colBlockedNow = overlapsObstacle({ x: cBounds.x, y: yCur, width: cBounds.width, height: probeH });
            if (colBlockedNow) {
              flushRun();
              continue;
            }
            const colLimit = getColumnBottomLimit(c, yCur);
            // Bucket bottom limits by whether an obstacle cuts this column within the next 440px
            const effectiveBucket = colLimit < endY - 12 && colLimit - yCur < 440 ? Math.round(colLimit / 20) * 20 : endY;
            if (runStart === -1) {
              runStart = c;
              runLen = 1;
              runBottomCap = effectiveBucket;
            } else if (Math.abs(effectiveBucket - runBottomCap) <= 24) {
              runLen++;
            } else {
              flushRun();
              runStart = c;
              runLen = 1;
              runBottomCap = effectiveBucket;
            }
          }
          flushRun();
        }
        return result;
      };

      while (state.curY < endY - 115) {
        if (maxDecksToPlace !== undefined && decksPlacedThisCall >= maxDecksToPlace) {
          break;
        }
        if (stopAtTargetRatio !== undefined) {
          const spanRatio = (state.curY - state.startY) / Math.max(1, endY - state.startY);
          if (spanRatio >= stopAtTargetRatio) break;
        }
        const remainingPoolForPage = candidatePool.filter((s) => !usedOnPage.has(s.story.articleId));
        if (remainingPoolForPage.length === 0) break;

        const remY = endY - state.curY;
        const shortStoriesLeft = remainingPoolForPage.filter((s) => storyTextLen(s) < 520).length;
        if (pageDrafts.length > 0 && remY < 130 && shortStoriesLeft < 1) {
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
          const { x, width } = calculateBroadsheetFlushXBounds(grid, group.columnStart, group.columnSpan);
          const obsBelow = obstacleRects
            .filter((r) => r.y > state.curY + 12 && r.x < x + width - 2 && r.x + r.width > x + 2)
            .map((r) => r.y - 4);
          const trackBottomLimit = Math.min(endY, ...obsBelow);
          const trackAvailH = trackBottomLimit - state.curY;
          if (trackAvailH < 115) {
            continue;
          }

          const resolvedRole: StoryLayoutRole =
            group.roleHint ||
            (group.columnSpan >= 4 ? 'FEATURE' : group.columnSpan === 1 ? 'BRIEF' : 'STANDARD');

          const picked = pickFittingStoryForGroup(group, trackAvailH, width, resolvedRole);
          if (!picked) continue;

          const { entry, imgPlace, measured } = picked;
          const jumpExtra = entry.continuedOnPage ? 18 : 0;
          const minNeededH = measured.minRequiredHeight + jumpExtra;
          const firstH = Math.min(trackAvailH, Math.max(minNeededH, measured.naturalHeight + jumpExtra));
          const firstDraft: DynamicPlacedDraft = {
            entry,
            placementIdOverride: entry.placementIdOverride,
            columnStart: group.columnStart,
            columnSpan: group.columnSpan,
            x,
            width,
            y: state.curY,
            height: firstH,
            naturalBaseH: measured.naturalHeight + jumpExtra,
            minRequiredHeight: minNeededH,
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

        if (tracks.length === 0 && remainingPoolForPage.length > 0 && remY >= 135) {
          // Try the widest contiguous unblocked column run at state.curY (e.g., cols 1..6 beside a cols 7..8 ad)
          // STRICT BROADSHEET BAN ON 6–8 COLUMN RIBBON STORIES:
          // Whenever an open run is >= 6 columns wide (e.g. 8 cols on Page 8), ALWAYS split into
          // 2 balanced side-by-side groups (8->4+4, 7->4+3, 6->3+3) so no single story spans all 8 columns!
          let bestRunStart = -1;
          let bestRunLen = 0;
          let curStart = -1;
          let curLen = 0;
          const probeH = Math.min(115, remY);
          for (let c = 1; c <= grid.columnCount; c++) {
            const cb = calculateBroadsheetFlushXBounds(grid, c, 1);
            const blocked = overlapsObstacle({ x: cb.x, y: state.curY, width: cb.width, height: probeH });
            if (!blocked) {
              if (curStart === -1) curStart = c;
              curLen++;
              if (curLen > bestRunLen) {
                bestRunStart = curStart;
                bestRunLen = curLen;
              }
            } else {
              curStart = -1;
              curLen = 0;
            }
          }
          if (bestRunStart !== -1 && bestRunLen >= 3) {
            const fallbackSubGroups: { start: number; span: number }[] = [];
            if (bestRunLen >= 6) {
              const firstSpan = Math.ceil(bestRunLen / 2);
              const secondSpan = bestRunLen - firstSpan;
              fallbackSubGroups.push({ start: bestRunStart, span: firstSpan });
              fallbackSubGroups.push({ start: bestRunStart + firstSpan, span: secondSpan });
            } else {
              const cappedSpan = page.pageNumber === totalPages ? Math.min(5, bestRunLen) : bestRunLen;
              fallbackSubGroups.push({ start: bestRunStart, span: cappedSpan });
            }

            for (const fg of fallbackSubGroups) {
              const { x, width } = calculateBroadsheetFlushXBounds(grid, fg.start, fg.span);
              const obsBelow = obstacleRects
                .filter((r) => r.y > state.curY + 12 && r.x < x + width - 2 && r.x + r.width > x + 2)
                .map((r) => r.y - 4);
              const trackBottomLimit = Math.min(endY, ...obsBelow);
              const trackAvailH = trackBottomLimit - state.curY;
              if (trackAvailH < 135) continue;

              const subGroup: ColumnGroupSpec = {
                columnStart: fg.start,
                columnSpan: fg.span,
                roleHint: fg.span >= 4 ? 'FEATURE' : 'STANDARD',
                preferPhoto: trackAvailH >= 200,
                imgPlacement: fg.span >= 4 ? 'left' : 'top',
                showBullets: false,
              };
              const picked = pickFittingStoryForGroup(subGroup, trackAvailH, width, subGroup.roleHint || 'STANDARD');
              if (picked) {
                const { entry, imgPlace, measured } = picked;
                const jumpExtra = entry.continuedOnPage ? 18 : 0;
                const minNeededH = measured.minRequiredHeight + jumpExtra;
                const firstH = Math.min(trackAvailH, Math.max(minNeededH, measured.naturalHeight + jumpExtra));
                tracks.push({
                  group: subGroup,
                  items: [
                    {
                      entry,
                      placementIdOverride: entry.placementIdOverride,
                      columnStart: subGroup.columnStart,
                      columnSpan: subGroup.columnSpan,
                      x,
                      width,
                      y: state.curY,
                      height: firstH,
                      naturalBaseH: measured.naturalHeight + jumpExtra,
                      minRequiredHeight: minNeededH,
                      role: subGroup.roleHint || 'STANDARD',
                      headlineSizePt: measured.headlineSizePt,
                      imgPlacement: imgPlace,
                      imageHeightHint: measured.recommendedPhotoH,
                      showBullets: false,
                      continuedOnPage: entry.continuedOnPage,
                      continuedFromPage: entry.continuedFromPage,
                    },
                  ],
                  totalH: firstH,
                  maxTrackY: trackBottomLimit,
                });
              }
            }
          }
        }

        if (tracks.length === 0) break;

        // Full-Width Partial-Deck Horizontal Expansion:
        // If a deck only had enough remaining stories to populate part of the row (e.g., 1 story in cols 1..5
        // while cols 6..8 are completely unobstructed), expand the placed track(s) horizontally to claim
        // all adjacent unobstructed columns so we NEVER leave half-empty bottom corners or giant quote boxes!
        {
          tracks.sort((a, b) => a.group.columnStart - b.group.columnStart);
          const isColOpenAtCurY = (colIdx: number, minLimitY: number): boolean => {
            if (colIdx < 1 || colIdx > grid.columnCount) return false;
            const cb = calculateBroadsheetFlushXBounds(grid, colIdx, 1);
            if (overlapsObstacle({ x: cb.x, y: state.curY, width: cb.width, height: Math.min(115, remY) })) {
              return false;
            }
            return getColumnBottomLimit(colIdx, state.curY) >= minLimitY;
          };

          // Balanced Multi-Track Full-Row Redistribution:
          // If 2+ tracks only partially fill an unobstructed 8-col row (e.g. cols 1..3 + cols 4..6 leaving cols 7..8 empty),
          // share the remaining columns proportionally across ALL tracks (e.g. 4+4 or 3+3+2) instead of leaving a dead hole
          // or letting a single track stretch into an 8-column strip!
          const minSafeLimitY = state.curY + 115;
          const totalCoveredCols = tracks.reduce((s, t) => s + t.group.columnSpan, 0);
          const allRowOpen = Array.from({ length: grid.columnCount }, (_, idx) => idx + 1).every((c) =>
            isColOpenAtCurY(c, minSafeLimitY)
          );
          const redistributedRanges: { start: number; end: number }[] | null =
            tracks.length >= 2 && totalCoveredCols < grid.columnCount && allRowOpen
              ? (() => {
                  const spans = tracks.map((t) => t.group.columnSpan);
                  let leftover = grid.columnCount - totalCoveredCols;
                  // Distribute leftover columns to tracks with the longest text first (keeping spans balanced <= 5)
                  const priorityOrder = tracks
                    .map((t, idx) => ({ idx, len: storyTextLen(t.items[0].entry), span: t.group.columnSpan }))
                    .sort((a, b) => a.span - b.span || b.len - a.len);
                  let guard = 0;
                  while (leftover > 0 && guard < 16) {
                    guard++;
                    let gave = false;
                    for (const item of priorityOrder) {
                      if (leftover <= 0) break;
                      const maxHealthy = Math.max(
                        Math.ceil(grid.columnCount / tracks.length),
                        getMaxHealthyColumnSpan(
                          tracks[item.idx].items[0].entry,
                          tracks[item.idx].items[0].role,
                          grid.columnCount,
                          page.pageNumber === totalPages
                        )
                      );
                      if (spans[item.idx] < maxHealthy) {
                        spans[item.idx] += 1;
                        leftover -= 1;
                        gave = true;
                      }
                    }
                    if (!gave) {
                      // Evenly distribute any residual column while strictly keeping continuations <= 4 cols
                      for (const item of priorityOrder) {
                        if (leftover <= 0) break;
                        const capHard = tracks[item.idx].items[0].continuedFromPage ? 4 : Math.min(grid.columnCount, 5);
                        if (spans[item.idx] < capHard) {
                          spans[item.idx] += 1;
                          leftover -= 1;
                        }
                      }
                      break;
                    }
                  }
                  const ranges: { start: number; end: number }[] = [];
                  let cCursor = 1;
                  for (const sp of spans) {
                    ranges.push({ start: cCursor, end: cCursor + sp - 1 });
                    cCursor += sp;
                  }
                  return ranges;
                })()
              : null;

          // Validate redistributedRanges atomically so a failed shrink on track[ti] NEVER causes track[ti+1] to overlap it!
          const validatedRedistributedRanges = (() => {
            if (!redistributedRanges) return null;
            for (let ti = 0; ti < tracks.length; ti++) {
              const tr = tracks[ti];
              const rng = redistributedRanges[ti];
              const rngSpan = rng.end - rng.start + 1;
              if (rngSpan < 1) return null;
              if (ti > 0 && rng.start <= redistributedRanges[ti - 1].end) return null;
              const draft = tr.items[0];
              if (rng.start === tr.group.columnStart && rngSpan === tr.group.columnSpan) continue;
              const testBounds = calculateBroadsheetFlushXBounds(grid, rng.start, rngSpan);
              const testObsBelow = obstacleRects
                .filter(
                  (r) =>
                    r.y > state.curY + 12 &&
                    r.x < testBounds.x + testBounds.width - 2 &&
                    r.x + r.width > testBounds.x + 2
                )
                .map((r) => r.y - 4);
              const testAvailH = Math.min(endY, ...testObsBelow) - state.curY;
              const testRole: StoryLayoutRole = rngSpan >= 5 ? 'FEATURE' : draft.role;
              const testImgPlace: ArticlePlacement['imagePlacement'] =
                draft.entry.priority.hasImage && !draft.continuedFromPage
                  ? rngSpan >= 6
                    ? 'right'
                    : rngSpan >= 3 && storyTextLen(draft.entry) >= 620 && testAvailH >= 310
                    ? draft.imgPlacement === 'right'
                      ? 'right'
                      : 'left'
                    : 'top'
                  : 'none';
              const testMeasured = measureStoryNaturalHeightPx({
                story: draft.entry.story,
                columnSpan: rngSpan,
                widthPx: testBounds.width,
                role: testRole,
                imgPlacement: testImgPlace,
                showBullets: draft.showBullets,
                pageNumber: page.pageNumber,
              });
              const jumpExtra = draft.continuedOnPage ? 18 : 0;
              if (testMeasured.minRequiredHeight + jumpExtra > testAvailH) {
                return null;
              }
            }
            return redistributedRanges;
          })();

          for (let ti = 0; ti < tracks.length; ti++) {
            const tr = tracks[ti];
            const prevEnd = ti > 0 ? tracks[ti - 1].group.columnStart + tracks[ti - 1].group.columnSpan - 1 : 0;
            const nextStart =
              ti < tracks.length - 1 ? tracks[ti + 1].group.columnStart : grid.columnCount + 1;

            let newStart = validatedRedistributedRanges ? validatedRedistributedRanges[ti].start : tr.group.columnStart;
            let newEnd = validatedRedistributedRanges ? validatedRedistributedRanges[ti].end : tr.group.columnStart + tr.group.columnSpan - 1;

            const draft = tr.items[0];
            if (!validatedRedistributedRanges) {
              // Strictly cap horizontal span based on story length, continuation status, and last-page ban on 7-8 col strips!
              const isLastPg = page.pageNumber === totalPages;
              const healthyCap = getMaxHealthyColumnSpan(draft.entry, draft.role, grid.columnCount, isLastPg);
              const maxSpanAllowed = Math.max(
                tr.group.columnSpan,
                draft.continuedFromPage
                  ? Math.min(4, healthyCap)
                  : isLastPg
                  ? Math.min(5, healthyCap)
                  : Math.min(6, healthyCap)
              );

              // Expand left into uncovered unobstructed columns up to healthy span cap
              while (
                newStart - 1 > prevEnd &&
                newEnd - (newStart - 1) + 1 <= maxSpanAllowed &&
                isColOpenAtCurY(newStart - 1, minSafeLimitY)
              ) {
                newStart--;
              }
              // Expand right into uncovered unobstructed columns up to healthy span cap
              while (
                newEnd + 1 < nextStart &&
                newEnd + 1 - newStart + 1 <= maxSpanAllowed &&
                isColOpenAtCurY(newEnd + 1, minSafeLimitY)
              ) {
                newEnd++;
              }
            } else {
              // Double-guard against ever crossing an already-placed left sibling track
              newStart = Math.max(newStart, prevEnd + 1);
            }

            const newSpan = newEnd - newStart + 1;
            if (newSpan >= 1 && (newStart !== tr.group.columnStart || newSpan !== tr.group.columnSpan)) {
              const expBounds = calculateBroadsheetFlushXBounds(grid, newStart, newSpan);
              const expObsBelow = obstacleRects
                .filter(
                  (r) =>
                    r.y > state.curY + 12 &&
                    r.x < expBounds.x + expBounds.width - 2 &&
                    r.x + r.width > expBounds.x + 2
                )
                .map((r) => r.y - 4);
              const expBottomLimit = Math.min(endY, ...expObsBelow);
              const expAvailH = expBottomLimit - state.curY;
              const expandedRole: StoryLayoutRole = newSpan >= 5 ? 'FEATURE' : draft.role;
              const expandedImgPlace: ArticlePlacement['imagePlacement'] =
                draft.entry.priority.hasImage && !draft.entry.continuedFromPage
                  ? newSpan >= 6
                    ? 'right'
                    : newSpan >= 3 && storyTextLen(draft.entry) >= 620 && expAvailH >= 310
                    ? draft.imgPlacement === 'right'
                      ? 'right'
                      : 'left'
                    : 'top'
                  : 'none';
              const expMeasured = measureStoryNaturalHeightPx({
                story: draft.entry.story,
                columnSpan: newSpan,
                widthPx: expBounds.width,
                role: expandedRole,
                imgPlacement: expandedImgPlace,
                showBullets: draft.showBullets,
                pageNumber: page.pageNumber,
              });
              const jumpExtra = draft.continuedOnPage ? 18 : 0;
              const minNeed = expMeasured.minRequiredHeight + jumpExtra;
              if (minNeed <= expAvailH) {
                const nextH = Math.min(expAvailH, Math.max(minNeed, expMeasured.naturalHeight + jumpExtra));
                tr.group = { ...tr.group, columnStart: newStart, columnSpan: newSpan };
                draft.columnStart = newStart;
                draft.columnSpan = newSpan;
                draft.x = expBounds.x;
                draft.width = expBounds.width;
                draft.height = nextH;
                draft.naturalBaseH = expMeasured.naturalHeight + jumpExtra;
                draft.minRequiredHeight = minNeed;
                draft.role = expandedRole;
                draft.headlineSizePt = expMeasured.headlineSizePt;
                draft.imgPlacement = expandedImgPlace;
                draft.imageHeightHint = expMeasured.recommendedPhotoH;
                tr.totalH = nextH;
                tr.maxTrackY = expBottomLimit;
              }
            }
          }
        }

        // Deck height is driven by the tallest track (clamped cleanly to remY)
        let deckTargetH = Math.min(
          remY,
          Math.max(...tracks.map((t) => Math.min(t.totalH, t.maxTrackY - state.curY)))
        );

        for (const tr of tracks) {
          const trackCapH = Math.min(deckTargetH, tr.maxTrackY - state.curY);
          while (tr.items.length < 3 && trackCapH - tr.totalH >= 132) {
            const subCandidates = candidatePool
              .filter(
                (s) =>
                  !usedOnPage.has(s.story.articleId) &&
                  (s.continuedFromPage || !globalUsedStoryIds.has(s.story.articleId)) &&
                  !isDuplicateTopicAlreadyPlaced(s)
              )
              .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));
            if (subCandidates.length === 0) break;

            const subRole: StoryLayoutRole = tr.group.columnSpan >= 3 ? 'STANDARD' : 'BRIEF';
            const remTrackH = trackCapH - tr.totalH;
            let bestCand: BatchItem | null = null;
            let bestDiff = Infinity;
            let bestTier = 4;
            let bestMeasured: ReturnType<typeof measureStoryNaturalHeightPx> | null = null;
            let bestImgPlace: ArticlePlacement['imagePlacement'] = 'none';

            for (const cand of subCandidates.slice(0, 24)) {
              const jumpExtra = cand.continuedOnPage ? 16 : 0;
              const candLen = storyTextLen(cand);
              const primaryImgPlace: ArticlePlacement['imagePlacement'] =
                cand.priority.hasImage && !cand.continuedFromPage && remTrackH >= 185
                  ? tr.group.columnSpan >= 3 && candLen >= 620 && remTrackH >= 310
                    ? 'right'
                    : 'top'
                  : 'none';

              const tryPlacements: ArticlePlacement['imagePlacement'][] =
                primaryImgPlace !== 'none' ? [primaryImgPlace, 'none'] : ['none'];

              for (const tryImg of tryPlacements) {
                const m = measureStoryNaturalHeightPx({
                  story: cand.story,
                  columnSpan: tr.group.columnSpan,
                  widthPx: tr.items[0].width,
                  role: subRole,
                  imgPlacement: tryImg,
                  showBullets: false,
                  pageNumber: page.pageNumber,
                });
                // STRICT ZERO-CLIPPING: never stack a story whose minRequiredHeight exceeds remTrackH
                if (m.minRequiredHeight + jumpExtra > remTrackH) continue;
                const photoBonus = tryImg !== 'none' ? -24 : 0;
                const diff = Math.abs(m.naturalHeight + jumpExtra - remTrackH) + photoBonus;
                if (cand.tier < bestTier || (cand.tier === bestTier && diff < bestDiff)) {
                  bestTier = cand.tier;
                  bestDiff = diff;
                  bestCand = cand;
                  bestMeasured = m;
                  bestImgPlace = tryImg;
                }
                break; // Prefer photo placement if it already fits cleanly
              }
            }

            if (!bestCand || !bestMeasured) break;
            usedOnPage.add(bestCand.story.articleId);
            const jumpExtra = bestCand.continuedOnPage ? 16 : 0;
            const minNeed = bestMeasured.minRequiredHeight + jumpExtra;
            const stackedH = Math.min(remTrackH, Math.max(minNeed, bestMeasured.naturalHeight + jumpExtra));
            tr.items.push({
              entry: bestCand,
              placementIdOverride: bestCand.placementIdOverride,
              columnStart: tr.group.columnStart,
              columnSpan: tr.group.columnSpan,
              x: tr.items[0].x,
              width: tr.items[0].width,
              y: state.curY + tr.totalH,
              height: stackedH,
              naturalBaseH: bestMeasured.naturalHeight + jumpExtra,
              minRequiredHeight: minNeed,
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

        const maxStackedH = Math.max(
          ...tracks.map((t) =>
            Math.min(
              Math.max(
                t.totalH,
                t.items.reduce((s, it) => s + it.minRequiredHeight, 0)
              ),
              t.maxTrackY - state.curY
            )
          )
        );
        deckTargetH = Math.min(remY, Math.max(120, maxStackedH));

        for (const tr of tracks) {
          const trackFinalH = Math.min(deckTargetH, tr.maxTrackY - state.curY);
          const sumMinH = tr.items.reduce((s, it) => s + it.minRequiredHeight, 0);
          const sumNatH = tr.items.reduce((s, it) => s + it.height, 0);
          if (sumNatH > 0 && trackFinalH > 0) {
            let runningY = state.curY;
            const extraAboveMin = Math.max(0, trackFinalH - sumMinH);
            const weights = tr.items.map((it) =>
              Math.max(12, it.height - it.minRequiredHeight + (it.imgPlacement !== 'none' ? 56 : 18))
            );
            const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

            for (let idx = 0; idx < tr.items.length; idx++) {
              const it = tr.items[idx];
              it.y = Math.round(runningY);
              let finalItemH: number;
              if (idx === tr.items.length - 1) {
                finalItemH = Math.max(it.minRequiredHeight, Math.round(state.curY + trackFinalH) - it.y);
                // Guard against exceeding track's physical ceiling
                finalItemH = Math.min(finalItemH, Math.max(it.minRequiredHeight, Math.round(tr.maxTrackY) - it.y));
                // Never over-stretch ANY track-end story (text-only OR photo) into a cavernous empty box:
                // cap tightly near its natural height when >= 68px remains so Pass C3 packs a crisp
                // second story/brief underneath instead of creating a huge blank void inside the box!
                const maxHealthyTrackH =
                  it.imgPlacement === 'none'
                    ? Math.max(it.minRequiredHeight + 10, Math.round(it.naturalBaseH * 1.08))
                    : Math.max(it.minRequiredHeight + 20, Math.round(it.naturalBaseH * 1.18));
                if (finalItemH - maxHealthyTrackH >= 68) {
                  finalItemH = maxHealthyTrackH;
                }
              } else {
                const share = Math.round((weights[idx] / totalWeight) * extraAboveMin);
                finalItemH = it.minRequiredHeight + share;
                runningY += finalItemH;
              }
              it.height = finalItemH;
              if (it.imgPlacement !== 'none' && finalItemH > it.naturalBaseH) {
                const gained = finalItemH - it.naturalBaseH;
                const bounds = getPhotoHeightBounds(it.columnSpan);
                const maxForBox =
                  it.imgPlacement === 'left' || it.imgPlacement === 'right'
                    ? Math.min(Math.round(bounds.maxH * 1.25), Math.round(finalItemH * 0.64))
                    : Math.min(Math.round(bounds.maxH * 1.25), Math.round(finalItemH * 0.58));
                const baseHint = it.imageHeightHint || bounds.defaultH;
                it.imageHeightHint = Math.max(
                  baseHint,
                  Math.min(maxForBox, Math.round(baseHint + gained * 0.78))
                );
              }
              pageDrafts.push(it);
              if (!it.continuedFromPage) {
                globalUsedStoryIds.add(it.entry.story.articleId);
                recordPlacedStoryTopic(it.entry);
              }
            }
          }
        }

        state.curY += deckTargetH;
        state.deckIndex++;
        decksPlacedThisCall++;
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

    // Pass B: Mandatory Tier 1 (User/Owner) & Tier 2 (Marketplace Purchased) Rescue BEFORE Free News Fill
    const globalReserveQueue: BatchItem[] = [
      ...unplacedPoolEntries.filter((e) => !globalUsedStoryIds.has(e.story.articleId)),
      ...reserveFromTopics.filter((e) => !globalUsedStoryIds.has(e.story.articleId)).map((e) => ({ ...e })),
    ].sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));

    // M1: First place any unplaced Tier 1 or Tier 2 story into remaining open decks across sparsest pages
    for (let iter = 0; iter < pageStates.length * 4; iter++) {
      const mandatoryReserve = globalReserveQueue
        .filter((e) => e.tier <= 2 && !globalUsedStoryIds.has(e.story.articleId))
        .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));
      if (mandatoryReserve.length === 0) break;

      const openPages = pageStates
        .map((st, idx) => ({
          idx,
          state: st,
          ratio: (st.curY - st.startY) / Math.max(1, st.endY - st.startY),
        }))
        .filter((p) => p.state.curY < p.state.endY - 120)
        .sort((a, b) => a.ratio - b.ratio || a.idx - b.idx);

      if (openPages.length === 0) break;

      let placedMandatory = false;
      for (const { state } of openPages) {
        const prevLen = state.pageDrafts.length;
        runDecksForPage(state, mandatoryReserve, 0.99, 1);
        if (state.pageDrafts.length > prevLen) {
          placedMandatory = true;
          break;
        }
      }
      if (!placedMandatory) break;
    }

    // M2: Guarantee Displacement — If ANY Tier 1 or Tier 2 story is STILL unplaced while a Tier 3 Free story occupies space,
    // displace the lowest-scored Tier 3 draft and place the mandatory story in its slot!
    const stillUnplacedMandatory = primaryPool
      .filter(
        (e) =>
          e.tier <= 2 &&
          !globalUsedStoryIds.has(e.story.articleId) &&
          !suppressedDuplicateIds.has(e.story.articleId) &&
          !isDuplicateTopicAlreadyPlaced({ ...e })
      )
      .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));

    for (const mand of stillUnplacedMandatory) {
      if (globalUsedStoryIds.has(mand.story.articleId) || isDuplicateTopicAlreadyPlaced({ ...mand })) continue;

      const tier3Candidates: {
        state: PageComposerState;
        draft: DynamicPlacedDraft;
        draftIdx: number;
      }[] = [];

      for (const st of pageStates) {
        st.pageDrafts.forEach((d, idx) => {
          if (d.entry.tier === 3 && !d.continuedFromPage) {
            tier3Candidates.push({ state: st, draft: d, draftIdx: idx });
          }
        });
      }

      // Prefer replacing lowest-score Tier 3 drafts with sufficient height/width
      tier3Candidates.sort((a, b) => a.draft.entry.score - b.draft.entry.score);

      let swapped = false;
      for (const target of tier3Candidates) {
        const { state, draft } = target;
        const tryPlacements: ArticlePlacement['imagePlacement'][] =
          mand.priority.hasImage
            ? [draft.columnSpan >= 3 ? 'left' : 'top', 'top', 'none']
            : ['none'];

        for (const imgPlace of tryPlacements) {
          const m = measureStoryNaturalHeightPx({
            story: mand.story,
            columnSpan: draft.columnSpan,
            widthPx: draft.width,
            role: draft.role,
            imgPlacement: imgPlace,
            showBullets: false,
            pageNumber: state.page.pageNumber,
          });
          if (m.minRequiredHeight <= draft.height + 6) {
            const replacedTier3 = draft.entry;
            globalUsedStoryIds.delete(replacedTier3.story.articleId);
            state.usedOnPage.delete(replacedTier3.story.articleId);

            draft.entry = { ...mand };
            draft.placementIdOverride = undefined;
            draft.naturalBaseH = m.naturalHeight;
            draft.minRequiredHeight = m.minRequiredHeight;
            draft.headlineSizePt = m.headlineSizePt;
            draft.imgPlacement = imgPlace;
            draft.imageHeightHint = m.recommendedPhotoH;
            draft.showBullets = false;
            draft.continuedOnPage = undefined;
            draft.continuedFromPage = undefined;

            globalUsedStoryIds.add(mand.story.articleId);
            state.usedOnPage.add(mand.story.articleId);
            recordPlacedStoryTopic({ ...mand });
            if (!globalReserveQueue.some((g) => g.story.articleId === replacedTier3.story.articleId)) {
              globalReserveQueue.push({ ...replacedTier3 });
            }
            swapped = true;
            break;
          }
        }
        if (swapped) break;
      }
    }

    // B1: Ensure no page stays a text-only grey wall if photo stories remain in reserve
    for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
      const state = pageStates[pIdx];
      const currentPhotos = state.pageDrafts.filter((d) => d.imgPlacement !== 'none').length;
      if (currentPhotos === 0 && state.curY < state.endY - 135) {
        const photoReserve = globalReserveQueue
          .filter((e) => !globalUsedStoryIds.has(e.story.articleId) && e.priority.hasImage)
          .sort((a, b) => {
            if (a.tier !== b.tier) return a.tier - b.tier;
            if (b.score !== a.score) return b.score - a.score;
            return (
              Math.abs(resolveTargetPageIndexForStory(a.story, totalPages) - pIdx) -
              Math.abs(resolveTargetPageIndexForStory(b.story, totalPages) - pIdx)
            );
          });
        if (photoReserve.length > 0) {
          runDecksForPage(state, photoReserve.slice(0, 2), 0.96);
        }
      }
    }

    // B2: True one-deck-at-a-time water-filling rescue sorted by lowest occupancy first,
    // filling remaining space strictly by Tier 1 -> Tier 2 -> Tier 3 score descending.
    const maxWaterFillIterations = pageStates.length * 10;
    for (let iter = 0; iter < maxWaterFillIterations; iter++) {
      const availableReserve = globalReserveQueue.filter((e) => !globalUsedStoryIds.has(e.story.articleId));
      if (availableReserve.length === 0) break;

      const candidatePages = pageStates
        .map((st, idx) => ({
          idx,
          state: st,
          ratio: (st.curY - st.startY) / Math.max(1, st.endY - st.startY),
        }))
        .filter((p) => p.ratio < 0.98 && p.state.curY < p.state.endY - 82)
        .sort((a, b) => a.ratio - b.ratio || a.idx - b.idx);

      if (candidatePages.length === 0) break;

      let placedAnyThisIter = false;
      for (const { idx: pIdx, state } of candidatePages) {
        const freshReserve = globalReserveQueue.filter((e) => !globalUsedStoryIds.has(e.story.articleId));
        if (freshReserve.length === 0) break;
        const currentPhotos = state.pageDrafts.filter((d) => d.imgPlacement !== 'none').length;
        const sortedForPage = [...freshReserve].sort((a, b) => {
          if (a.tier !== b.tier) return a.tier - b.tier;
          const needPhotoBoostA = currentPhotos < 2 && a.priority.hasImage ? 120 : 0;
          const needPhotoBoostB = currentPhotos < 2 && b.priority.hasImage ? 120 : 0;
          const distA = Math.abs(resolveTargetPageIndexForStory(a.story, totalPages) - pIdx) * 30;
          const distB = Math.abs(resolveTargetPageIndexForStory(b.story, totalPages) - pIdx) * 30;
          return (b.score + needPhotoBoostB - distB) - (a.score + needPhotoBoostA - distA);
        });
        const prevCount = state.pageDrafts.length;
        runDecksForPage(state, sortedForPage, 0.96, 1);
        if (state.pageDrafts.length > prevCount) {
          placedAnyThisIter = true;
          break;
        }
      }
      if (!placedAnyThisIter) break;
    }

    // B3: Cross-Page Sparse-Page Rebalancer — if ANY page (including Front Page) has > 105px empty bottom space while
    // an inner page is densely packed (>= 5 stories and > 82% full), donate lowest-row stories cleanly
    // so NO page finishes with a bottom blank void (e.g. Page 1 or Page 4).
    for (let pass = 0; pass < 5; pass++) {
      let movedAny = false;
      for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
        const sparse = pageStates[pIdx];
        const sparseMaxBot =
          sparse.pageDrafts.length > 0
            ? Math.max(...sparse.pageDrafts.map((d) => d.y + d.height))
            : sparse.startY;
        let maxUnblockedColVoid = sparse.endY - sparseMaxBot;
        for (let c = 1; c <= grid.columnCount; c++) {
          const cb = calculateBroadsheetFlushXBounds(grid, c, 1);
          const colRects = [
            ...sparse.pageDrafts.filter((d) => d.x < cb.x + cb.width - 4 && d.x + d.width > cb.x + 4),
            ...sparse.obstacleRects.filter((r) => r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4),
          ];
          const colBot = colRects.length > 0 ? Math.max(...colRects.map((r) => r.y + r.height)) : sparse.startY;
          if (sparse.endY - colBot > maxUnblockedColVoid) {
            maxUnblockedColVoid = sparse.endY - colBot;
          }
        }
        const sparseVoid = maxUnblockedColVoid;
        if (sparseVoid < 105) continue;

        // Find the densest donor page (prefer inner pages with >= 5 stories; allow >= 0.65 fill when
        // sparse has a severe >= 200px void because single-story neighbor absorption preserves 100% of donor height!)
        const minDonorFillThreshold = sparseVoid >= 200 ? 0.65 : 0.80;
        const donorCandidates = pageStates
          .map((st, idx) => ({
            idx,
            state: st,
            count: st.pageDrafts.length,
            fill:
              st.pageDrafts.length > 0
                ? (Math.max(...st.pageDrafts.map((d) => d.y + d.height)) - st.startY) /
                  Math.max(1, st.endY - st.startY)
                : 0,
          }))
          .filter((d) => d.idx !== pIdx && d.idx > 0 && d.count >= 5 && d.fill >= minDonorFillThreshold)
          .sort((a, b) => b.count - a.count || b.fill - a.fill);

        for (const donor of donorCandidates) {
          const donorState = donor.state;
          // Pick bottom-most non-continuation, non-lead drafts from donor that sit in the final horizontal band
          const donorMaxBot = Math.max(...donorState.pageDrafts.map((d) => d.y + d.height));
          const bottomRowDrafts = donorState.pageDrafts.filter(
            (d) =>
              !d.continuedFromPage &&
              !d.continuedOnPage &&
              d.role !== 'LEAD' &&
              d.y + d.height >= donorMaxBot - 18 &&
              d.height <= sparseVoid + 120
          );
          if (bottomRowDrafts.length === 0) continue;

          // Decide whether to donate the entire bottom row (when donor stays >= 68% filled, or >= 58% if
          // donor is obstacle-free and sparse page has a severe >= 240px void) OR donate 1 story cleanly
          // (zero height loss on donor because adjacent bottom-row neighbor absorbs its columns)!
          let toDonate: DynamicPlacedDraft[] = bottomRowDrafts;
          let expandedNeighborBackup: {
            draft: DynamicPlacedDraft;
            columnStart: number;
            columnSpan: number;
            x: number;
            width: number;
          } | null = null;

          const remainingAllRow = donorState.pageDrafts.filter((d) => !bottomRowDrafts.includes(d));
          const remAllBot = remainingAllRow.length > 0 ? Math.max(...remainingAllRow.map((d) => d.y + d.height)) : donorState.startY;
          const remAllFill = (remAllBot - donorState.startY) / Math.max(1, donorState.endY - donorState.startY);
          const hasExhaustedReserve = !globalReserveQueue.some(
            (e) => !globalUsedStoryIds.has(e.story.articleId)
          );
          const minAllowedDonorFill =
            hasExhaustedReserve &&
            sparseVoid >= 240 &&
            donorState.obstacleRects.length === 0 &&
            remainingAllRow.length >= 4
              ? 0.58
              : 0.68;

          if (remainingAllRow.length < 3 || remAllFill < minAllowedDonorFill || donor.fill < 0.80) {
            // Try donating 1 story from the bottom row whose adjacent bottom-row neighbor can absorb its columns cleanly
            if (bottomRowDrafts.length < 2) continue;
            const sortedBottom = [...bottomRowDrafts].sort((a, b) => a.columnSpan - b.columnSpan || a.entry.score - b.entry.score);
            let pickedSingle: DynamicPlacedDraft | null = null;
            let pickedNeighbor: DynamicPlacedDraft | null = null;
            for (const cand of sortedBottom) {
              const adj = donorState.pageDrafts.find((n) => {
                if (
                  n === cand ||
                  n.continuedFromPage ||
                  Math.abs(n.y - cand.y) > 18 ||
                  Math.abs(n.y + n.height - (cand.y + cand.height)) > 24 ||
                  !(n.columnStart + n.columnSpan === cand.columnStart || cand.columnStart + cand.columnSpan === n.columnStart) ||
                  n.columnSpan + cand.columnSpan > 6
                ) {
                  return false;
                }
                const mStart = Math.min(n.columnStart, cand.columnStart);
                const mSpan = n.columnSpan + cand.columnSpan;
                const mBounds = calculateBroadsheetFlushXBounds(grid, mStart, mSpan);
                const mCheck = measureStoryNaturalHeightPx({
                  story: n.entry.story,
                  columnSpan: mSpan,
                  widthPx: mBounds.width,
                  role: n.role,
                  imgPlacement: n.imgPlacement,
                  showBullets: n.showBullets,
                  pageNumber: donorState.page.pageNumber,
                });
                return mCheck.minRequiredHeight + (n.continuedOnPage ? 18 : 0) <= n.height;
              });
              if (adj) {
                pickedSingle = cand;
                pickedNeighbor = adj;
                break;
              }
            }
            if (!pickedSingle || !pickedNeighbor) continue;
            toDonate = [pickedSingle];
            expandedNeighborBackup = {
              draft: pickedNeighbor,
              columnStart: pickedNeighbor.columnStart,
              columnSpan: pickedNeighbor.columnSpan,
              x: pickedNeighbor.x,
              width: pickedNeighbor.width,
            };
          }

          // Reclaim selected stories from donor and place them cleanly onto sparse page via runDecksForPage
          const donatedItems: BatchItem[] = [];
          for (const rd of toDonate) {
            const idxInDonor = donorState.pageDrafts.indexOf(rd);
            if (idxInDonor !== -1) {
              donorState.pageDrafts.splice(idxInDonor, 1);
            }
            donorState.usedOnPage.delete(rd.entry.story.articleId);
            globalUsedStoryIds.delete(rd.entry.story.articleId);
            activeRebalanceStoryIds.add(rd.entry.story.articleId);
            donatedItems.push({ ...rd.entry });
          }

          if (expandedNeighborBackup) {
            const rd = toDonate[0];
            const nb = expandedNeighborBackup.draft;
            const mergedStart = Math.min(nb.columnStart, rd.columnStart);
            const mergedSpan = nb.columnSpan + rd.columnSpan;
            const mergedBounds = calculateBroadsheetFlushXBounds(grid, mergedStart, mergedSpan);
            nb.columnStart = mergedStart;
            nb.columnSpan = mergedSpan;
            nb.x = mergedBounds.x;
            nb.width = mergedBounds.width;
          } else {
            donorState.curY = remAllBot;
          }

          const prevSparseLen = sparse.pageDrafts.length;
          const prevSparseCurY = sparse.curY;

          // If sparse page has a tall unoccupied pocket beside a taller sidebar/ad (e.g. Cols 1..6 beside a Col 7..8 ad),
          // place donated stories directly into that pocket first so real news fills beside the ad cleanly!
          const sparseColBots: number[] = [];
          for (let c = 1; c <= grid.columnCount; c++) {
            const cb = calculateBroadsheetFlushXBounds(grid, c, 1);
            const colRects = [
              ...sparse.pageDrafts.filter((d) => d.x < cb.x + cb.width - 4 && d.x + d.width > cb.x + 4),
              ...sparse.obstacleRects.filter((r) => r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4),
            ];
            sparseColBots.push(
              colRects.length > 0 ? Math.max(...colRects.map((r) => r.y + r.height)) : sparse.startY
            );
          }
          let bestSidePocket: { colStart: number; colSpan: number; top: number; bot: number } | null = null;
          for (let c = 1; c <= grid.columnCount; c++) {
            const topY = Math.round(sparseColBots[c - 1]);
            if (sparse.endY - topY < 110) continue;
            let endC = c;
            let maxTop = topY;
            while (
              endC < grid.columnCount &&
              Math.abs(sparseColBots[endC] - topY) <= 14 &&
              sparse.endY - sparseColBots[endC] >= 110
            ) {
              maxTop = Math.max(maxTop, Math.round(sparseColBots[endC]));
              endC++;
            }
            const span = endC - c + 1;
            const area = span * (sparse.endY - maxTop);
            if (!bestSidePocket || area > bestSidePocket.colSpan * (bestSidePocket.bot - bestSidePocket.top)) {
              bestSidePocket = { colStart: c, colSpan: span, top: maxTop, bot: sparse.endY };
            }
            c = endC;
          }

          const sparseOverlaps = (rect: { x: number; y: number; width: number; height: number }) =>
            sparse.obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(rect, r, 2)) ||
            sparse.pageDrafts.some((d) => GridCalculationService.checkBlockOverlap(rect, d, 2));

          if (bestSidePocket && bestSidePocket.top < sparseMaxBot - 24 && bestSidePocket.colSpan >= 2) {
            const pH = bestSidePocket.bot - bestSidePocket.top;
            const subSlots: { colStart: number; colSpan: number }[] =
              bestSidePocket.colSpan >= 5 && donatedItems.length >= 2
                ? [
                    { colStart: bestSidePocket.colStart, colSpan: Math.ceil(bestSidePocket.colSpan / 2) },
                    {
                      colStart: bestSidePocket.colStart + Math.ceil(bestSidePocket.colSpan / 2),
                      colSpan: Math.floor(bestSidePocket.colSpan / 2),
                    },
                  ]
                : [{ colStart: bestSidePocket.colStart, colSpan: bestSidePocket.colSpan }];

            for (const sub of subSlots) {
              const sb = calculateBroadsheetFlushXBounds(grid, sub.colStart, sub.colSpan);
              const availDonated = donatedItems.filter(
                (di) => !globalUsedStoryIds.has(di.story.articleId) && !sparse.usedOnPage.has(di.story.articleId)
              );
              for (const cand of availDonated) {
                const roleForSub: StoryLayoutRole = sub.colSpan >= 4 ? 'FEATURE' : 'STANDARD';
                const imgList: ArticlePlacement['imagePlacement'][] =
                  cand.priority.hasImage && pH >= 200
                    ? [sub.colSpan >= 4 ? 'left' : 'top', 'none']
                    : ['none'];
                let placed = false;
                for (const tryImg of imgList) {
                  const m = measureStoryNaturalHeightPx({
                    story: cand.story,
                    columnSpan: sub.colSpan,
                    widthPx: sb.width,
                    role: roleForSub,
                    imgPlacement: tryImg,
                    showBullets: false,
                    pageNumber: sparse.page.pageNumber,
                  });
                  if (m.minRequiredHeight <= pH) {
                    const useH = Math.min(pH, Math.max(m.naturalHeight, Math.min(pH, Math.round(pH * 0.94))));
                    const rect = { x: sb.x, y: bestSidePocket.top, width: sb.width, height: useH };
                    if (!sparseOverlaps(rect)) {
                      const bnds = getPhotoHeightBounds(sub.colSpan);
                      const extraH = Math.max(0, useH - m.naturalHeight);
                      const maxP = Math.min(Math.round(bnds.maxH * 1.25), Math.round(useH * 0.58));
                      sparse.usedOnPage.add(cand.story.articleId);
                      globalUsedStoryIds.add(cand.story.articleId);
                      sparse.pageDrafts.push({
                        entry: cand,
                        placementIdOverride: cand.placementIdOverride,
                        columnStart: sub.colStart,
                        columnSpan: sub.colSpan,
                        x: sb.x,
                        y: bestSidePocket.top,
                        width: sb.width,
                        height: useH,
                        naturalBaseH: m.naturalHeight,
                        minRequiredHeight: m.minRequiredHeight,
                        role: roleForSub,
                        headlineSizePt: m.headlineSizePt,
                        imgPlacement: tryImg,
                        imageHeightHint:
                          tryImg !== 'none'
                            ? Math.min(maxP, Math.round(m.recommendedPhotoH + extraH * 0.76))
                            : undefined,
                        showBullets: false,
                      });
                      placed = true;
                      break;
                    }
                  }
                }
                if (placed) break;
              }
            }
          }

          if (sparse.pageDrafts.length === prevSparseLen) {
            sparse.curY = sparseMaxBot;
            runDecksForPage(sparse, donatedItems, 0.96, 2);
          }
          for (const rd of toDonate) {
            activeRebalanceStoryIds.delete(rd.entry.story.articleId);
          }
          if (sparse.pageDrafts.length > prevSparseLen) {
            movedAny = true;
            // Any donated item that didn't fit on sparse goes back into globalReserveQueue
            for (const di of donatedItems) {
              if (!globalUsedStoryIds.has(di.story.articleId) && !globalReserveQueue.some((g) => g.story.articleId === di.story.articleId)) {
                globalReserveQueue.push(di);
              }
            }
            break;
          } else {
            // Rollback if nothing could be placed
            sparse.curY = prevSparseCurY;
            if (expandedNeighborBackup) {
              expandedNeighborBackup.draft.columnStart = expandedNeighborBackup.columnStart;
              expandedNeighborBackup.draft.columnSpan = expandedNeighborBackup.columnSpan;
              expandedNeighborBackup.draft.x = expandedNeighborBackup.x;
              expandedNeighborBackup.draft.width = expandedNeighborBackup.width;
            }
            for (const rd of toDonate) {
              donorState.pageDrafts.push(rd);
              donorState.usedOnPage.add(rd.entry.story.articleId);
              globalUsedStoryIds.add(rd.entry.story.articleId);
            }
            donorState.curY = donorMaxBot;
          }
        }
      }
      if (!movedAny) break;
    }

    // Pass C: Zero-Blank-Space Photo-First Bottom-Flush Justification + 2D Pocket Hunter
    for (let pIdx = 0; pIdx < pageStates.length; pIdx++) {
      const state = pageStates[pIdx];
      const overlapsStaticObstacle = (rect: { x: number; y: number; width: number; height: number }) =>
        state.obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(rect, r, 2)) ||
        state.fillerPlacements.some((f) => GridCalculationService.checkBlockOverlap(rect, f, 2));

      const overlapsAnyOccupied = (
        rect: { x: number; y: number; width: number; height: number },
        ignoreDraft?: DynamicPlacedDraft
      ) =>
        overlapsStaticObstacle(rect) ||
        state.pageDrafts.some(
          (d) => d !== ignoreDraft && GridCalculationService.checkBlockOverlap(rect, d, 2)
        );

      const tryPromotePhotoSafely = (draft: DynamicPlacedDraft, addedPx: number): boolean => {
        if (draft.imgPlacement !== 'none' || !draft.entry.priority.hasImage || draft.continuedFromPage) return false;
        if (addedPx < 76) return false;
        const checkM = measureStoryNaturalHeightPx({
          story: draft.entry.story,
          columnSpan: draft.columnSpan,
          widthPx: draft.width,
          role: draft.role,
          imgPlacement: 'top',
          showBullets: draft.showBullets,
          pageNumber: state.page.pageNumber,
        });
        if (checkM.minRequiredHeight + (draft.continuedOnPage ? 18 : 0) > draft.height) return false;
        draft.imgPlacement = 'top';
        draft.minRequiredHeight = checkM.minRequiredHeight;
        const bnds = getPhotoHeightBounds(draft.columnSpan);
        draft.imageHeightHint = Math.min(Math.round(bnds.maxH * 1.25), Math.max(bnds.minH, Math.round(addedPx * 0.9)));
        return true;
      };

      // Step C1: Gentle proportional photo-first flush stretch ONLY when remaining bottom gap is too small
      // Helper: Photo-Weighted Vertical Band Scaling — partitions the page into non-overlapping horizontal bands
      // and allocates 80%+ of vertical slack to photo-bearing rows (which absorb it effortlessly into richer photos)
      // while capping text-only rows so text-only bottom rows NEVER develop hollow 150px empty voids!
      const applyPhotoWeightedVerticalFlush = (
        maxBot: number,
        desiredTargetSpan: number,
        maxUniformCap: number
      ): boolean => {
        const usedSpan = maxBot - state.startY;
        if (usedSpan <= 140 || desiredTargetSpan <= usedSpan + 4) return false;
        const maxAllowedSpan = Math.round(usedSpan * maxUniformCap);
        const totalAdd = Math.min(desiredTargetSpan - usedSpan, maxAllowedSpan - usedSpan);
        if (totalAdd <= 4) return false;

        // Group drafts into contiguous vertical bands (merging any vertically overlapping drafts into the same band)
        const sortedByTop = [...state.pageDrafts].sort((a, b) => a.y - b.y || a.x - b.x);
        const bands: { top: number; bot: number; drafts: DynamicPlacedDraft[]; hasPhoto: boolean }[] = [];
        for (const d of sortedByTop) {
          const dTop = d.y;
          const dBot = d.y + d.height;
          const prev = bands[bands.length - 1];
          if (prev && dTop < prev.bot - 6) {
            prev.bot = Math.max(prev.bot, dBot);
            prev.drafts.push(d);
            if (d.imgPlacement !== 'none' || (d.entry.priority.hasImage && !d.continuedFromPage)) {
              prev.hasPhoto = true;
            }
          } else {
            bands.push({
              top: dTop,
              bot: dBot,
              drafts: [d],
              hasPhoto: d.imgPlacement !== 'none' || (d.entry.priority.hasImage && !d.continuedFromPage),
            });
          }
        }
        if (bands.length === 0) return false;

        const hasAnyPhotoBand = bands.some((b) => b.hasPhoto);
        const rawWeights = bands.map((b) => {
          const h = Math.max(60, b.bot - b.top);
          if (!hasAnyPhotoBand) return h;
          return b.hasPhoto ? h * 1.85 : h * 0.22;
        });
        const bandCaps = bands.map((b) => {
          const h = Math.max(60, b.bot - b.top);
          if (b.hasPhoto) return Math.round(h * 0.44);
          return hasAnyPhotoBand ? Math.min(34, Math.round(h * 0.14)) : Math.round(h * 0.26);
        });

        // Distribute totalAdd across bands respecting caps (iterative water-filling)
        const adds = new Array(bands.length).fill(0);
        let rem = totalAdd;
        for (let pass = 0; pass < 4 && rem > 0; pass++) {
          let activeW = 0;
          for (let i = 0; i < bands.length; i++) {
            if (adds[i] < bandCaps[i]) activeW += rawWeights[i];
          }
          if (activeW <= 0) break;
          let addedThisPass = 0;
          for (let i = 0; i < bands.length && rem > 0; i++) {
            const room = bandCaps[i] - adds[i];
            if (room <= 0) continue;
            const share = Math.min(room, Math.max(1, Math.round((rawWeights[i] / activeW) * rem)));
            adds[i] += share;
            rem -= share;
            addedThisPass += share;
          }
          if (addedThisPass === 0) break;
        }
        // If capped photo bands still left tiny residual slack, top up photo bands slightly or fall back uniformly
        if (rem > 0) {
          for (let i = 0; i < bands.length && rem > 0; i++) {
            const extraCap = bands[i].hasPhoto ? Math.round((bands[i].bot - bands[i].top) * 0.18) : Math.round((bands[i].bot - bands[i].top) * 0.14);
            const give = Math.min(rem, extraCap);
            adds[i] += give;
            rem -= give;
          }
        }
        if (adds.reduce((s, v) => s + v, 0) <= 4) return false;

        // Compute proposed y/height for every draft inside its band
        const proposals = new Map<DynamicPlacedDraft, { y: number; height: number }>();
        let shiftY = 0;
        for (let i = 0; i < bands.length; i++) {
          const b = bands[i];
          const bandH = Math.max(1, b.bot - b.top);
          const nextBandH = bandH + adds[i];
          const bandScale = nextBandH / bandH;
          const nextBandTop = Math.round(b.top + shiftY);
          const nextBandBot = Math.min(state.endY, Math.round(nextBandTop + nextBandH));
          for (const d of b.drafts) {
            const relTop = (d.y - b.top) * bandScale;
            const relBot = (d.y + d.height - b.top) * bandScale;
            const ny = Math.round(nextBandTop + relTop);
            const nb = Math.min(nextBandBot, Math.round(nextBandTop + relBot));
            const nh = Math.max(d.minRequiredHeight, nb - ny);
            proposals.set(d, { y: ny, height: nh });
          }
          shiftY += adds[i];
        }

        // Verify zero obstacle collision & zero overflow across all drafts
        for (const [d, prop] of proposals.entries()) {
          if (
            prop.y + prop.height > state.endY + 1 ||
            overlapsStaticObstacle({ x: d.x, y: prop.y, width: d.width, height: prop.height })
          ) {
            return false;
          }
        }
        // Verify zero draft-to-draft overlap
        const propEntries = Array.from(proposals.entries());
        for (let i = 0; i < propEntries.length; i++) {
          const [da, pa] = propEntries[i];
          for (let j = i + 1; j < propEntries.length; j++) {
            const [db, pb] = propEntries[j];
            if (
              GridCalculationService.checkBlockOverlap(
                { x: da.x, y: pa.y, width: da.width, height: pa.height },
                { x: db.x, y: pb.y, width: db.width, height: pb.height },
                2
              )
            ) {
              return false;
            }
          }
        }

        // Commit cleanly and let photos absorb the vertical growth
        let newMaxBot = state.startY;
        for (const [d, prop] of propEntries) {
          const oldH = d.height;
          d.y = prop.y;
          d.height = prop.height;
          if (d.y + d.height > newMaxBot) newMaxBot = d.y + d.height;
          if (d.imgPlacement === 'none') {
            tryPromotePhotoSafely(d, d.height - oldH);
          } else if (d.height > oldH) {
            const bounds = getPhotoHeightBounds(d.columnSpan);
            const maxForBox =
              d.imgPlacement === 'left' || d.imgPlacement === 'right'
                ? Math.min(Math.round(bounds.maxH * 1.42), Math.round(d.height * 0.68))
                : Math.min(Math.round(bounds.maxH * 1.42), Math.round(d.height * 0.64));
            const baseH = d.imageHeightHint || bounds.defaultH;
            d.imageHeightHint = Math.max(
              baseH,
              Math.min(maxForBox, Math.round(baseH + (d.height - oldH) * 0.85))
            );
          }
          if (
            !d.showBullets &&
            !d.continuedFromPage &&
            d.imgPlacement !== 'none' &&
            d.columnSpan >= 3 &&
            d.height >= 390 &&
            (state.pageDrafts.length <= 7 || d.height - d.naturalBaseH >= 48) &&
            Array.isArray((d.entry.story as { bulletPoints?: unknown[] }).bulletPoints) &&
            ((d.entry.story as { bulletPoints?: unknown[] }).bulletPoints?.length || 0) > 0
          ) {
            const bCheck = measureStoryNaturalHeightPx({
              story: d.entry.story,
              columnSpan: d.columnSpan,
              widthPx: d.width,
              role: d.role,
              imgPlacement: d.imgPlacement,
              showBullets: true,
              pageNumber: state.page.pageNumber,
            });
            if (bCheck.minRequiredHeight + (d.continuedOnPage ? 18 : 0) <= d.height) {
              d.showBullets = true;
              d.minRequiredHeight = bCheck.minRequiredHeight;
            }
          }
        }
        state.curY = Math.min(state.endY, newMaxBot);
        return true;
      };

      // Step C1: Photo-Weighted Vertical Page Flush — runs BEFORE Step C3 ONLY when there is NOT enough vertical space
      // for another real story deck (< 115px) OR when all reserve stories are already exhausted!
      const maxDraftBottom =
        state.pageDrafts.length > 0
          ? Math.max(...state.pageDrafts.map((d) => d.y + d.height))
          : state.startY;
      if (state.pageDrafts.length > 0 && maxDraftBottom < state.endY - 4 && maxDraftBottom > state.startY + 140) {
        const usedSpan = maxDraftBottom - state.startY;
        const targetSpan = state.endY - state.startY;
        const rawScaleY = targetSpan / usedSpan;
        const hasPhotoDrafts = state.pageDrafts.some((d) => d.imgPlacement !== 'none');
        const photoCapableCount = state.pageDrafts.filter(
          (d) => d.imgPlacement !== 'none' || (d.entry.priority.hasImage && !d.continuedFromPage)
        ).length;
        const hasPendingContinuationForPage = globalReserveQueue.some(
          (e) => e.continuedFromPage === state.page.pageNumber - 1 && !state.usedOnPage.has(e.story.articleId)
        );
        const hasUnusedReserve =
          hasPendingContinuationForPage ||
          globalReserveQueue.some((e) => !globalUsedStoryIds.has(e.story.articleId)) ||
          availablePool.some((e) => !globalUsedStoryIds.has(e.story.articleId));
        const shouldSkipForPocketPacking =
          hasPendingContinuationForPage || (hasUnusedReserve && targetSpan - usedSpan >= 115);
        const shouldReserveSmallPromoBand =
          !hasUnusedReserve &&
          state.pageDrafts.length <= 4 &&
          targetSpan - usedSpan >= 260 &&
          (rawScaleY > 1.35 || photoCapableCount < 2);
        const desiredTargetSpan = shouldReserveSmallPromoBand ? Math.max(usedSpan, targetSpan - 98) : targetSpan;
        const maxScaleCap = hasUnusedReserve
          ? hasPhotoDrafts ? 1.08 : 1.05
          : hasPhotoDrafts ? 1.34 : 1.22;

        if (!shouldSkipForPocketPacking && state.fillerPlacements.length === 0) {
          applyPhotoWeightedVerticalFlush(maxDraftBottom, desiredTargetSpan, maxScaleCap);
        }
      }

      // Step C2: Per-draft downward flush extension ONLY for small gaps (< 88px if unused stories remain!)
      // Larger pockets (>= 88px) are left cleanly open so Step C3 packs real unused stories instead of hollow voids.
      const draftsBottomUp = [...state.pageDrafts].sort((a, b) => b.y + b.height - (a.y + a.height));
      for (const d of draftsBottomUp) {
        const curBottom = d.y + d.height;
        if (curBottom >= state.endY - 2) continue;

        let limitY = state.endY;
        for (const r of state.obstacleRects) {
          if (r.y >= curBottom - 2 && r.x < d.x + d.width - 2 && r.x + r.width > d.x + 2) {
            limitY = Math.min(limitY, r.y - 4);
          }
        }
        for (const other of state.pageDrafts) {
          if (other === d) continue;
          if (other.y >= curBottom - 2 && other.x < d.x + d.width - 2 && other.x + other.width > d.x + 2) {
            limitY = Math.min(limitY, other.y);
          }
        }
        const availGap = Math.round(limitY - curBottom);
        const editionHasUnusedStories =
          globalReserveQueue.some((e) => !globalUsedStoryIds.has(e.story.articleId)) ||
          availablePool.some((e) => !globalUsedStoryIds.has(e.story.articleId));
        if (editionHasUnusedStories && availGap >= 76) continue;
        const hasOrCanPromotePhoto =
          d.imgPlacement !== 'none' || (d.entry.priority.hasImage && !d.continuedFromPage);
        const maxComfortableExtend = hasOrCanPromotePhoto
          ? Math.max(76, Math.min(115, Math.round(d.height * 0.27)))
          : Math.min(34, Math.round(d.height * 0.12));
        const canAbsorbExhaustedGap =
          !editionHasUnusedStories &&
          !d.continuedFromPage &&
          (hasOrCanPromotePhoto || d.columnSpan >= 2) &&
          availGap > maxComfortableExtend &&
          availGap <= 230;

        const scalePhotoForGap = (draft: DynamicPlacedDraft, addedPx: number) => {
          const bounds = getPhotoHeightBounds(draft.columnSpan);
          const maxForBox =
            draft.imgPlacement === 'left' || draft.imgPlacement === 'right'
              ? Math.min(Math.round(bounds.maxH * 1.42), Math.round(draft.height * 0.68))
              : Math.min(Math.round(bounds.maxH * 1.42), Math.round(draft.height * 0.64));
          const baseH = draft.imageHeightHint || bounds.defaultH;
          draft.imageHeightHint = Math.max(
            baseH,
            Math.min(maxForBox, Math.round(baseH + addedPx * 0.85))
          );
        };

        if (availGap >= 4 && availGap <= maxComfortableExtend) {
          const testRect = { x: d.x, y: d.y, width: d.width, height: d.height + availGap };
          if (!overlapsAnyOccupied(testRect, d)) {
            d.height += availGap;
            if (d.imgPlacement !== 'none') {
              scalePhotoForGap(d, availGap);
            }
          }
        } else if (canAbsorbExhaustedGap) {
          // Try sharing the gap 50/50 with an exact-span block directly above so neither block over-stretches
          const parentAbove = state.pageDrafts.find(
            (p) =>
              p !== d &&
              p.columnStart === d.columnStart &&
              p.columnSpan === d.columnSpan &&
              Math.abs(p.y + p.height - d.y) <= 6 &&
              !p.continuedFromPage
          );
          if (parentAbove) {
            const halfGap = Math.round(availGap * 0.48);
            const remGap = availGap - halfGap;
            const testParent = { x: parentAbove.x, y: parentAbove.y, width: parentAbove.width, height: parentAbove.height + halfGap };
            const testChild = { x: d.x, y: d.y + halfGap, width: d.width, height: d.height + remGap };
            const parentOk = !state.obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(testParent, r, 2)) &&
              !state.pageDrafts.some((o) => o !== parentAbove && o !== d && GridCalculationService.checkBlockOverlap(testParent, o, 2));
            const childOk = !state.obstacleRects.some((r) => GridCalculationService.checkBlockOverlap(testChild, r, 2)) &&
              !state.pageDrafts.some((o) => o !== parentAbove && o !== d && GridCalculationService.checkBlockOverlap(testChild, o, 2));
            if (parentOk && childOk) {
              parentAbove.height += halfGap;
              if (parentAbove.imgPlacement !== 'none') {
                scalePhotoForGap(parentAbove, halfGap);
              }
              d.y += halfGap;
              d.height += remGap;
              if (d.imgPlacement === 'none') {
                tryPromotePhotoSafely(d, remGap);
              } else {
                scalePhotoForGap(d, remGap);
              }
              continue;
            }
          }
          const testRect = { x: d.x, y: d.y, width: d.width, height: d.height + availGap };
          if (!overlapsAnyOccupied(testRect, d)) {
            d.height += availGap;
            if (d.imgPlacement === 'none') {
              tryPromotePhotoSafely(d, availGap);
            } else {
              scalePhotoForGap(d, availGap);
            }
            if (
              !d.showBullets &&
              d.columnSpan >= 3 &&
              Array.isArray((d.entry.story as { bulletPoints?: unknown[] }).bulletPoints) &&
              ((d.entry.story as { bulletPoints?: unknown[] }).bulletPoints?.length || 0) > 0
            ) {
              const bCheck = measureStoryNaturalHeightPx({
                story: d.entry.story,
                columnSpan: d.columnSpan,
                widthPx: d.width,
                role: d.role,
                imgPlacement: d.imgPlacement,
                showBullets: true,
                pageNumber: state.page.pageNumber,
              });
              if (bCheck.minRequiredHeight + (d.continuedOnPage ? 18 : 0) <= d.height) {
                d.showBullets = true;
                d.minRequiredHeight = bCheck.minRequiredHeight;
              }
            }
          }
        }
      }

      // Step C3: 2D Column-Pocket Hunter — detect ANY remaining unoccupied rectangular void (>= 64px tall)
      // across columns 1..grid.columnCount (e.g., beside ads or under short tracks) and eliminate it!
      const collectFreeColumnIntervals = (): { col: number; top: number; bot: number }[] => {
        const free: { col: number; top: number; bot: number }[] = [];
        for (let c = 1; c <= grid.columnCount; c++) {
          const cb = calculateBroadsheetFlushXBounds(grid, c, 1);
          const occupiedY: [number, number][] = [];
          const pushIfColOverlap = (r: { x: number; y: number; width: number; height: number }) => {
            if (r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4) {
              occupiedY.push([Math.max(state.startY, r.y), Math.min(state.endY, r.y + r.height)]);
            }
          };
          state.pageDrafts.forEach(pushIfColOverlap);
          state.obstacleRects.forEach(pushIfColOverlap);
          state.fillerPlacements.forEach(pushIfColOverlap);

          occupiedY.sort((a, b) => a[0] - b[0]);
          let cursor = state.startY;
          for (const [oTop, oBot] of occupiedY) {
            if (oTop - cursor >= 64) {
              free.push({ col: c, top: Math.round(cursor), bot: Math.round(oTop) });
            }
            if (oBot > cursor) cursor = oBot;
          }
          if (state.endY - cursor >= 64) {
            free.push({ col: c, top: Math.round(cursor), bot: Math.round(state.endY) });
          }
        }
        return free;
      };

      const mergePockets = (intervals: { col: number; top: number; bot: number }[]) => {
        const pockets: { colStart: number; colSpan: number; top: number; bot: number }[] = [];
        const sorted = [...intervals].sort((a, b) => a.top - b.top || a.col - b.col);
        const used = new Array(sorted.length).fill(false);

        for (let i = 0; i < sorted.length; i++) {
          if (used[i]) continue;
          used[i] = true;
          let colStart = sorted[i].col;
          let colEnd = sorted[i].col;
          let top = sorted[i].top;
          let bot = sorted[i].bot;

          let extended = true;
          while (extended) {
            extended = false;
            for (let j = 0; j < sorted.length; j++) {
              if (used[j]) continue;
              if (
                sorted[j].col === colEnd + 1 &&
                Math.abs(sorted[j].top - top) <= 10 &&
                Math.abs(sorted[j].bot - bot) <= 10
              ) {
                used[j] = true;
                colEnd = sorted[j].col;
                top = Math.max(top, sorted[j].top);
                bot = Math.min(bot, sorted[j].bot);
                extended = true;
              }
            }
          }
          if (bot - top >= 64) {
            pockets.push({ colStart, colSpan: colEnd - colStart + 1, top, bot });
          }
        }
        return pockets;
      };

      const runPocketHunterPass = () => {
        const pockets = mergePockets(collectFreeColumnIntervals());
        for (const pocket of pockets) {
          const pocketH = pocket.bot - pocket.top;
          if (pocketH < 64) continue;

          // Option 1: Always prioritize placing real short news briefs into leftover corner/bottom pockets
          let filledByStory = false;
          if (pocketH >= 88) {
            const allUnusedStories: BatchItem[] = [
              ...globalReserveQueue.filter(
                (e) =>
                  (e.continuedFromPage === state.page.pageNumber - 1 || !globalUsedStoryIds.has(e.story.articleId)) &&
                  !state.usedOnPage.has(e.story.articleId) &&
                  !isDuplicateTopicAlreadyPlaced(e)
              ),
              ...primaryPool
                .filter(
                  (e) =>
                    !globalUsedStoryIds.has(e.story.articleId) &&
                    !state.usedOnPage.has(e.story.articleId) &&
                    !suppressedDuplicateIds.has(e.story.articleId) &&
                    !globalReserveQueue.some((g) => g.story.articleId === e.story.articleId) &&
                    !isDuplicateTopicAlreadyPlaced(e)
                )
                .map((e): BatchItem => ({ ...e })),
            ].sort((a: BatchItem, b: BatchItem) => {
              const aCont = a.continuedFromPage === state.page.pageNumber - 1 ? 1 : 0;
              const bCont = b.continuedFromPage === state.page.pageNumber - 1 ? 1 : 0;
              if (aCont !== bCont) return bCont - aCont;
              if (a.tier !== b.tier) return a.tier - b.tier;
              if (b.score !== a.score) return b.score - a.score;
              return storyTextLen(a) - storyTextLen(b);
            });

            // ALWAYS split wide pockets (>= 5 cols) into balanced multi-story sub-slots
            // so a single story or continuation can NEVER stretch across 7–8 columns!
            const pocketSubSlots: { colStart: number; colSpan: number }[] = [];
            if (pocket.colSpan >= 5 || (pocket.colSpan === 4 && pocketH >= 135 && allUnusedStories.length >= 2)) {
              let cCur = pocket.colStart;
              let remC = pocket.colSpan;
              while (remC > 0) {
                const take = remC === 8 ? 4 : remC === 7 ? 4 : remC === 6 ? 3 : remC === 5 ? 3 : remC === 4 ? 2 : remC;
                pocketSubSlots.push({ colStart: cCur, colSpan: take });
                cCur += take;
                remC -= take;
              }
            } else {
              pocketSubSlots.push({ colStart: pocket.colStart, colSpan: pocket.colSpan });
            }

            let placedInPocket = 0;
            for (const subSlot of pocketSubSlots) {
              const sb = calculateBroadsheetFlushXBounds(grid, subSlot.colStart, subSlot.colSpan);
              const roleForPocket: StoryLayoutRole = subSlot.colSpan >= 3 ? 'STANDARD' : 'BRIEF';
              const remainingForSlot = allUnusedStories.filter(
                (e) =>
                  (e.continuedFromPage === state.page.pageNumber - 1 || !globalUsedStoryIds.has(e.story.articleId)) &&
                  !state.usedOnPage.has(e.story.articleId)
              );
              let slotFilled = false;

              for (const cand of remainingForSlot) {
                // Respect healthy column span cap for continuations & short briefs inside pockets
                const maxAllowedForCand = getMaxHealthyColumnSpan(
                  cand,
                  roleForPocket,
                  grid.columnCount,
                  state.page.pageNumber === totalPages
                );
                if (subSlot.colSpan > Math.max(4, maxAllowedForCand)) continue;

                const tryImgList: ArticlePlacement['imagePlacement'][] =
                  cand.priority.hasImage && pocketH >= 185
                    ? [subSlot.colSpan >= 3 && storyTextLen(cand) >= 620 && pocketH >= 310 ? 'left' : 'top', 'none']
                    : ['none'];

                for (const tryImg of tryImgList) {
                  const m = measureStoryNaturalHeightPx({
                    story: cand.story,
                    columnSpan: subSlot.colSpan,
                    widthPx: sb.width,
                    role: roleForPocket,
                    imgPlacement: tryImg,
                    showBullets: false,
                    pageNumber: state.page.pageNumber,
                  });
                  if (m.minRequiredHeight <= pocketH) {
                    const candidateRect = { x: sb.x, y: pocket.top, width: sb.width, height: pocketH };
                    if (!overlapsAnyOccupied(candidateRect)) {
                      const extraH = Math.max(0, pocketH - m.naturalHeight);
                      const bounds = getPhotoHeightBounds(subSlot.colSpan);
                      const maxForBox =
                        tryImg === 'left' || tryImg === 'right'
                          ? Math.min(Math.round(bounds.maxH * 1.25), Math.round(pocketH * 0.64))
                          : Math.min(Math.round(bounds.maxH * 1.25), Math.round(pocketH * 0.58));
                      state.usedOnPage.add(cand.story.articleId);
                      globalUsedStoryIds.add(cand.story.articleId);
                      recordPlacedStoryTopic(cand);
                      state.pageDrafts.push({
                        entry: cand,
                        placementIdOverride: cand.placementIdOverride,
                        columnStart: subSlot.colStart,
                        columnSpan: subSlot.colSpan,
                        x: sb.x,
                        y: pocket.top,
                        width: sb.width,
                        height: pocketH,
                        naturalBaseH: m.naturalHeight,
                        minRequiredHeight: m.minRequiredHeight,
                        role: roleForPocket,
                        headlineSizePt: m.headlineSizePt,
                        imgPlacement: tryImg,
                        imageHeightHint:
                          tryImg !== 'none'
                            ? Math.min(maxForBox, Math.round(m.recommendedPhotoH + extraH * 0.76))
                            : undefined,
                        showBullets: false,
                      });
                      slotFilled = true;
                      placedInPocket++;
                      break;
                    }
                  }
                }
                if (slotFilled) break;
              }

              // Note: Never perform speculative continuation splits inside late Step C3 pocket sealing,
              // because next pages are already composed and orphaned continuations risk text clipping.
            }

            if (placedInPocket === pocketSubSlots.length && placedInPocket > 0) {
              filledByStory = true;
            }
          }
          if (filledByStory) continue;

          // Option 1.5: Horizontal Neighbor Expansion (Strictly obeys healthy column-span ceiling;
          // NEVER merges a continuation or last-page story into a 7- or 8-column full-width strip!)
          const isLastPgPocket = state.page.pageNumber === totalPages;
          const sideNeighborHealthy = state.pageDrafts.find((d) => {
            const mergedSpan = d.columnSpan + pocket.colSpan;
            const healthyLimit = getMaxHealthyColumnSpan(d.entry, d.role, grid.columnCount, isLastPgPocket);
            if (d.continuedFromPage && mergedSpan > 4) return false;
            if (mergedSpan >= 7 || (isLastPgPocket && mergedSpan > 5)) return false;
            const effectiveLimit =
              pocket.colSpan === 1 && pocketH >= 150 ? Math.min(6, Math.max(healthyLimit, 5)) : healthyLimit;
            const sameRowTop = Math.abs(d.y - pocket.top) <= 12;
            const compatibleBottom =
              Math.abs(d.y + d.height - pocket.bot) <= 16 ||
              (d.y + d.height <= pocket.bot + 16 &&
                d.y + d.height >= pocket.top + Math.round(pocketH * 0.72) &&
                pocket.bot - (d.y + d.height) <= 95);
            return (
              sameRowTop &&
              compatibleBottom &&
              (d.columnStart + d.columnSpan === pocket.colStart ||
                pocket.colStart + pocket.colSpan === d.columnStart) &&
              mergedSpan <= effectiveLimit
            );
          });
          if (sideNeighborHealthy) {
            const sideNeighbor = sideNeighborHealthy;
            const mergedStart = Math.min(sideNeighbor.columnStart, pocket.colStart);
            const mergedSpan = sideNeighbor.columnSpan + pocket.colSpan;
            const mergedBounds = calculateBroadsheetFlushXBounds(grid, mergedStart, mergedSpan);
            const targetMergedH =
              pocket.bot > sideNeighbor.y + sideNeighbor.height &&
              pocket.bot - (sideNeighbor.y + sideNeighbor.height) <= 68
                ? pocket.bot - sideNeighbor.y
                : sideNeighbor.height;
            const testMerged = {
              x: mergedBounds.x,
              y: sideNeighbor.y,
              width: mergedBounds.width,
              height: targetMergedH,
            };
            if (!overlapsAnyOccupied(testMerged, sideNeighbor)) {
              const nextImgPlace =
                mergedSpan >= 5 && sideNeighbor.imgPlacement !== 'none'
                  ? 'right'
                  : sideNeighbor.imgPlacement;
              const checkMergedM = measureStoryNaturalHeightPx({
                story: sideNeighbor.entry.story,
                columnSpan: mergedSpan,
                widthPx: mergedBounds.width,
                role: sideNeighbor.role,
                imgPlacement: nextImgPlace,
                showBullets: sideNeighbor.showBullets,
                pageNumber: state.page.pageNumber,
              });
              if (checkMergedM.minRequiredHeight + (sideNeighbor.continuedOnPage ? 18 : 0) <= targetMergedH) {
                sideNeighbor.columnStart = mergedStart;
                sideNeighbor.columnSpan = mergedSpan;
                sideNeighbor.x = mergedBounds.x;
                sideNeighbor.width = mergedBounds.width;
                sideNeighbor.height = targetMergedH;
                sideNeighbor.imgPlacement = nextImgPlace;
                sideNeighbor.minRequiredHeight = checkMergedM.minRequiredHeight;
                continue;
              }
            }
          }

          // Option 2: Extend a matching-span draft immediately above to seal inter-deck or corner voids cleanly.
          const aboveMatch = state.pageDrafts.find(
            (d) =>
              d.columnStart === pocket.colStart &&
              d.columnSpan === pocket.colSpan &&
              Math.abs(d.y + d.height - pocket.top) <= 12
          );
          if (aboveMatch) {
            const addedH = pocket.bot - (aboveMatch.y + aboveMatch.height);
            const isInterDeckHole = pocket.bot < state.endY - 8;
            const canPromotePhoto =
              aboveMatch.imgPlacement === 'none' &&
              aboveMatch.entry.priority.hasImage &&
              !aboveMatch.continuedFromPage &&
              addedH >= 80;
            const maxContinuationAdd =
              aboveMatch.continuedFromPage && aboveMatch.imgPlacement === 'none'
                ? Math.max(0, 360 - aboveMatch.height)
                : Infinity;
            const maxAboveExtend = Math.min(
              maxContinuationAdd,
              isInterDeckHole
                ? aboveMatch.imgPlacement !== 'none' || canPromotePhoto
                  ? Math.max(210, Math.round(aboveMatch.height * 0.55))
                  : Math.min(54, Math.round(aboveMatch.height * 0.18))
                : canPromotePhoto
                ? Math.max(200, Math.round(aboveMatch.height * 0.52))
                : aboveMatch.imgPlacement !== 'none'
                ? Math.min(200, Math.round(aboveMatch.height * 0.48))
                : Math.min(46, Math.round(aboveMatch.height * 0.16))
            );
            if (addedH <= maxAboveExtend) {
              const testRect = {
                x: aboveMatch.x,
                y: aboveMatch.y,
                width: aboveMatch.width,
                height: pocket.bot - aboveMatch.y,
              };
              if (!overlapsAnyOccupied(testRect, aboveMatch)) {
                aboveMatch.height += addedH;
                const bounds = getPhotoHeightBounds(aboveMatch.columnSpan);
                if (canPromotePhoto) {
                  tryPromotePhotoSafely(aboveMatch, addedH);
                } else if (aboveMatch.imgPlacement !== 'none') {
                  const maxForBox =
                    aboveMatch.imgPlacement === 'left' || aboveMatch.imgPlacement === 'right'
                      ? Math.min(Math.round(bounds.maxH * 1.25), Math.round(aboveMatch.height * 0.64))
                      : Math.min(Math.round(bounds.maxH * 1.25), Math.round(aboveMatch.height * 0.58));
                  const baseHint = aboveMatch.imageHeightHint || bounds.defaultH;
                  aboveMatch.imageHeightHint = Math.max(
                    baseHint,
                    Math.min(maxForBox, Math.round(baseHint + addedH * 0.78))
                  );
                }
                continue;
              }
            }
          }
        }
      };

      // Run Step C3 twice so sub-pockets exposed from partial multi-slot fills are immediately resolved
      runPocketHunterPass();
      runPocketHunterPass();

      // Step C3b: Post-Pocket-Hunter Photo-Weighted Flush Scaling — if Step C1 deferred to Step C3 for unused reserve
      // stories but no remaining story fit the bottom gap, flush the page cleanly with photo rows absorbing the slack!
      const postC3MaxBot =
        state.pageDrafts.length > 0
          ? Math.max(...state.pageDrafts.map((d) => d.y + d.height))
          : state.startY;
      if (
        state.pageDrafts.length > 0 &&
        state.fillerPlacements.length === 0 &&
        postC3MaxBot < state.endY - 8 &&
        postC3MaxBot > state.startY + 180
      ) {
        const targetSpanPost = state.endY - state.startY;
        const hasPhotoPost = state.pageDrafts.some((d) => d.imgPlacement !== 'none');
        const maxPostScale = hasPhotoPost ? 1.34 : 1.24;
        applyPhotoWeightedVerticalFlush(postC3MaxBot, targetSpanPost, maxPostScale);
      }

      // Step C4: Residual Gap Sealer (runs AFTER C3 has exhausted all pocket brief & continuation candidates)
      const residualDraftsBottomUp = [...state.pageDrafts].sort((a, b) => b.y + b.height - (a.y + a.height));
      for (const d of residualDraftsBottomUp) {
        const curBottom = d.y + d.height;
        if (curBottom >= state.endY - 4) continue;
        let limitY = state.endY;
        for (const r of state.obstacleRects) {
          if (r.y >= curBottom - 2 && r.x < d.x + d.width - 2 && r.x + r.width > d.x + 2) {
            limitY = Math.min(limitY, r.y - 4);
          }
        }
        for (const other of state.pageDrafts) {
          if (other === d) continue;
          if (other.y >= curBottom - 2 && other.x < d.x + d.width - 2 && other.x + other.width > d.x + 2) {
            limitY = Math.min(limitY, other.y);
          }
        }
        const availGap = Math.round(limitY - curBottom);
        const maxContResidual =
          d.continuedFromPage && d.imgPlacement === 'none'
            ? Math.max(0, 360 - d.height)
            : Infinity;
        const canAbsorbWithPhoto =
          d.imgPlacement !== 'none' || (d.entry.priority.hasImage && !d.continuedFromPage);
        const maxResidualSeal = Math.min(
          maxContResidual,
          canAbsorbWithPhoto ? 200 : Math.min(46, Math.round(d.height * 0.16))
        );
        if (availGap >= 6 && availGap <= maxResidualSeal) {
          const parentAbove = state.pageDrafts.find(
            (p) =>
              p !== d &&
              p.columnStart === d.columnStart &&
              p.columnSpan === d.columnSpan &&
              Math.abs(p.y + p.height - d.y) <= 6 &&
              !p.continuedFromPage
          );
          if (parentAbove && availGap >= 64) {
            const halfGap = Math.round(availGap * 0.45);
            const remGap = availGap - halfGap;
            const testParent = { x: parentAbove.x, y: parentAbove.y, width: parentAbove.width, height: parentAbove.height + halfGap };
            const testChild = { x: d.x, y: d.y + halfGap, width: d.width, height: d.height + remGap };
            if (!overlapsAnyOccupied(testParent, parentAbove) && !overlapsAnyOccupied(testChild, d)) {
              parentAbove.height += halfGap;
              if (parentAbove.imgPlacement !== 'none') {
                const bnds = getPhotoHeightBounds(parentAbove.columnSpan);
                const maxP = Math.min(Math.round(bnds.maxH * 1.25), Math.round(parentAbove.height * 0.58));
                parentAbove.imageHeightHint = Math.max(parentAbove.imageHeightHint || bnds.defaultH, Math.min(maxP, Math.round((parentAbove.imageHeightHint || bnds.defaultH) + halfGap * 0.74)));
              }
              d.y += halfGap;
              d.height += remGap;
              if (d.imgPlacement === 'none') {
                tryPromotePhotoSafely(d, remGap);
              } else {
                const bnds = getPhotoHeightBounds(d.columnSpan);
                const maxC = Math.min(Math.round(bnds.maxH * 1.25), Math.round(d.height * 0.58));
                d.imageHeightHint = Math.max(d.imageHeightHint || bnds.defaultH, Math.min(maxC, Math.round((d.imageHeightHint || bnds.defaultH) + remGap * 0.74)));
              }
              continue;
            }
          }
          const testRect = { x: d.x, y: d.y, width: d.width, height: d.height + availGap };
          if (!overlapsAnyOccupied(testRect, d)) {
            d.height += availGap;
            const bnds = getPhotoHeightBounds(d.columnSpan);
            if (d.imgPlacement === 'none') {
              tryPromotePhotoSafely(d, availGap);
            } else {
              const maxForBox =
                d.imgPlacement === 'left' || d.imgPlacement === 'right'
                  ? Math.min(Math.round(bnds.maxH * 1.25), Math.round(d.height * 0.64))
                  : Math.min(Math.round(bnds.maxH * 1.25), Math.round(d.height * 0.58));
              const baseH = d.imageHeightHint || bnds.defaultH;
              d.imageHeightHint = Math.max(baseH, Math.min(maxForBox, Math.round(baseH + availGap * 0.76)));
            }
          }
        }
      }

      // Step C4b: Vertical Stack-Distributed Column Sealer — if ANY exact column span still ends
      // above state.endY (or an obstacle) because a single text-only block couldn't absorb the
      // full gap alone, distribute the gap proportionally across ALL contiguous same-span blocks in that stack!
      const stackBottomUp = [...state.pageDrafts].sort((a, b) => b.y + b.height - (a.y + a.height));
      for (const bottomDraft of stackBottomUp) {
        const curBottom = bottomDraft.y + bottomDraft.height;
        if (curBottom >= state.endY - 6) continue;
        let limitY = state.endY;
        for (const r of state.obstacleRects) {
          if (r.y >= curBottom - 2 && r.x < bottomDraft.x + bottomDraft.width - 2 && r.x + r.width > bottomDraft.x + 2) {
            limitY = Math.min(limitY, r.y - 4);
          }
        }
        for (const other of state.pageDrafts) {
          if (other === bottomDraft) continue;
          if (other.y >= curBottom - 2 && other.x < bottomDraft.x + bottomDraft.width - 2 && other.x + other.width > bottomDraft.x + 2) {
            limitY = Math.min(limitY, other.y);
          }
        }
        const availGap = Math.round(limitY - curBottom);
        if (availGap < 12 || availGap > 460) continue;

        const stack: DynamicPlacedDraft[] = [bottomDraft];
        let cursorTop = bottomDraft.y;
        while (true) {
          const above = state.pageDrafts.find(
            (p) =>
              !stack.includes(p) &&
              p.columnStart === bottomDraft.columnStart &&
              p.columnSpan === bottomDraft.columnSpan &&
              Math.abs(p.y + p.height - cursorTop) <= 8
          );
          if (!above) break;
          stack.unshift(above);
          cursorTop = above.y;
        }

        const capacities = stack.map((blk) => {
          if (blk.continuedFromPage && blk.imgPlacement === 'none') {
            return Math.max(0, Math.min(48, 355 - blk.height));
          }
          const hasPhoto = blk.imgPlacement !== 'none' || (blk.entry.priority.hasImage && !blk.continuedFromPage);
          return hasPhoto
            ? Math.max(85, Math.min(195, Math.round(blk.height * 0.46)))
            : Math.max(48, Math.min(140, Math.round(blk.height * 0.38)));
        });
        const totalCap = capacities.reduce((s, c) => s + c, 0);
        // Either close the full gap directly, OR close enough of a tall gap (when blocked from uniform scaling
        // by a partial-width ad) so the remaining bottom pocket is <= 190px and Step C5 seals it flush!
        const targetClose =
          totalCap >= availGap
            ? availGap
            : availGap - totalCap <= 190 && totalCap >= 24
            ? totalCap
            : 0;
        if (targetClose <= 0) continue;

        const deltas = capacities.map((cap) => Math.floor((targetClose * cap) / Math.max(1, totalCap)));
        let rem = targetClose - deltas.reduce((s, v) => s + v, 0);
        for (let i = deltas.length - 1; i >= 0 && rem > 0; i--) {
          if (deltas[i] < capacities[i]) {
            deltas[i]++;
            rem--;
          }
        }
        let runningShift = 0;
        let allSafe = true;
        const proposed = stack.map((blk, i) => {
          const ny = blk.y + runningShift;
          const nh = blk.height + deltas[i];
          runningShift += deltas[i];
          return { blk, ny, nh, delta: deltas[i] };
        });
        for (const prop of proposed) {
          const hitsOther =
            state.obstacleRects.some((r) =>
              GridCalculationService.checkBlockOverlap({ x: prop.blk.x, y: prop.ny, width: prop.blk.width, height: prop.nh }, r, 2)
            ) ||
            state.pageDrafts.some(
              (other) =>
                !stack.includes(other) &&
                GridCalculationService.checkBlockOverlap({ x: prop.blk.x, y: prop.ny, width: prop.blk.width, height: prop.nh }, other, 2)
            );
          if (hitsOther || prop.ny + prop.nh > state.endY + 1) {
            allSafe = false;
            break;
          }
        }
        if (allSafe) {
          for (const prop of proposed) {
            prop.blk.y = prop.ny;
            prop.blk.height = prop.nh;
            if (prop.delta > 0) {
              const bnds = getPhotoHeightBounds(prop.blk.columnSpan);
              if (prop.blk.imgPlacement === 'none') {
                tryPromotePhotoSafely(prop.blk, prop.delta);
              } else {
                const maxP = Math.min(Math.round(bnds.maxH * 1.25), Math.round(prop.blk.height * 0.60));
                const baseH = prop.blk.imageHeightHint || bnds.defaultH;
                prop.blk.imageHeightHint = Math.max(baseH, Math.min(maxP, Math.round(baseH + prop.delta * 0.78)));
              }
            }
          }
        }
      }

      // Step C5: Phase 5 Intelligent White Space Resolution (Real Stories First -> Zero Ad-Solicitation Placeholders)
      // 1) First attempt to place a fitting unplaced REAL news article into any >= 96px residual pocket
      //    so editorial journalism replaces artificial promo boxes wherever stories exist.
      // 2) Only if no real story fits an unfillable bottom pocket (>= 88px), seal it with at most 2 compact
      //    editorial almanac/wisdom briefs (NEVER fake "Contact for Ads" or "Subscription" placeholder boxes!).
      const pageSampleForFiller = state.pageDrafts
        .slice(0, 4)
        .map((d) => `${d.entry.story.headline || ''} ${d.entry.story.leadParagraph || ''}`)
        .join(' ');
      const isTeluguPage = /[\u0C00-\u0C7F]/.test(pageSampleForFiller);
      const safePaperTitle = (brandName || '').trim() || 'Samhitha Publications';

      // Attempt real-story rescue into any residual >= 112px pocket BEFORE touching editorial fillers
      const initialResidualPockets = mergePockets(collectFreeColumnIntervals())
        .filter((pk) => pk.bot - pk.top >= 112 && pk.colSpan >= 1)
        .sort((a, b) => (b.bot - b.top) * b.colSpan - (a.bot - a.top) * a.colSpan);

      for (const pk of initialResidualPockets) {
        const pkH = pk.bot - pk.top;
        const fb = calculateBroadsheetFlushXBounds(grid, pk.colStart, pk.colSpan);
        const testRect = { x: fb.x, y: pk.top, width: fb.width, height: pkH };
        if (overlapsAnyOccupied(testRect)) continue;

        const spareCandidates = availablePool
          .filter(
            (e) =>
              !globalUsedStoryIds.has(e.story.articleId) &&
              !state.usedOnPage.has(e.story.articleId) &&
              !isDuplicateTopicAlreadyPlaced({ ...e })
          )
          .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.score - a.score));

        let pickedReal: {
          entry: ScoredStoryEntry;
          imgPlace: ArticlePlacement['imagePlacement'];
          measured: ReturnType<typeof measureStoryNaturalHeightPx>;
        } | null = null;

        for (const cand of spareCandidates) {
          const tryModes: ArticlePlacement['imagePlacement'][] =
            cand.priority.hasImage && pk.colSpan >= 2 && pkH >= 205 ? ['top', 'none'] : ['none'];
          for (const mode of tryModes) {
            const m = measureStoryNaturalHeightPx({
              story: cand.story,
              columnSpan: pk.colSpan,
              widthPx: fb.width,
              role: pk.colSpan >= 3 ? 'STANDARD' : 'BRIEF',
              imgPlacement: mode,
              showBullets: false,
              pageNumber: state.page.pageNumber,
            });
            if (m.minRequiredHeight <= pkH) {
              pickedReal = { entry: cand, imgPlace: mode, measured: m };
              break;
            }
          }
          if (pickedReal) break;
        }

        if (pickedReal) {
          const { entry, imgPlace, measured } = pickedReal;
          globalUsedStoryIds.add(entry.story.articleId);
          state.usedOnPage.add(entry.story.articleId);
          recordPlacedStoryTopic({ ...entry });
          const placeH = Math.min(pkH, Math.max(measured.minRequiredHeight, pkH - measured.minRequiredHeight <= 60 ? pkH : measured.naturalHeight));
          state.pageDrafts.push({
            entry: { ...entry },
            x: fb.x,
            y: pk.top,
            width: fb.width,
            height: placeH,
            columnStart: pk.colStart,
            columnSpan: pk.colSpan,
            role: pk.colSpan >= 3 ? 'STANDARD' : 'BRIEF',
            headlineSizePt: measured.headlineSizePt,
            imgPlacement: imgPlace,
            imageHeightHint: imgPlace !== 'none' ? measured.recommendedPhotoH : undefined,
            naturalBaseH: measured.naturalHeight,
            minRequiredHeight: measured.minRequiredHeight,
            showBullets: false,
          });
          state.obstacleRects.push({ x: fb.x, y: pk.top, width: fb.width, height: placeH });
        }
      }

      // Authentic editorial almanac & wisdom snippets ONLY (ZERO "Contact for Ads" or empty ad-solicitation boxes!)
      const brandedFillerCatalog: Array<{
        kind: 'quote' | 'neeti' | 'almanac';
        title: string;
        body: string;
        attribution: string;
        accentHex: string;
        bgHex: string;
      }> = isTeluguPage
        ? [
            {
              kind: 'quote',
              title: 'నేటి స్ఫూర్తి వాక్యం',
              body: '“లేవండి, మేల్కొనండి, గమ్యం చేరేవరకు విశ్రమించకండి. మీ శక్తి మీలోనే ఉంది; ఆత్మవిశ్వాసంతో అడుగు ముందుకు వేయండి.”',
              attribution: '— స్వామి వివేకానంద',
              accentHex: '#0f172a',
              bgHex: '#ffffff',
            },
            {
              kind: 'neeti',
              title: 'నీతి వాక్యం',
              body: 'విద్య వినయాన్ని ఇస్తుంది; వినయం వల్ల యోగ్యత, యోగ్యత వల్ల ధనం, ధనం వల్ల ధర్మం, ధర్మం వల్ల సుఖం కలుగుతాయి.',
              attribution: '— భారతీయ సుభాషితం',
              accentHex: '#1e3a8a',
              bgHex: '#f8fafc',
            },
            {
              kind: 'quote',
              title: 'మహనీయుల మాట',
              body: '“నిద్రలో వచ్చేవి కలలు కావు; మిమ్మల్ని నిద్రపోనివ్వకుండా చేసేదే నిజమైన కల. కష్టపడి పనిచేసే వారికే విజయం సొంతం.”',
              attribution: '— డా. ఏ.పి.జె. అబ్దుల్ కలాం',
              accentHex: '#991b1b',
              bgHex: '#ffffff',
            },
            {
              kind: 'almanac',
              title: 'ఆరోగ్య – జీవన సూచన',
              body: 'ప్రతిరోజూ కనీసం 30 నిమిషాల నడక, సమతుల్య ఆహారం మరియు తగినంత నీరు త్రాగడం ద్వారా రోగనిరోధక శక్తి మెరుగుపడుతుంది.',
              attribution: '— దినచర్య మార్గదర్శి',
              accentHex: '#0f172a',
              bgHex: '#f8fafc',
            },
            {
              kind: 'quote',
              title: 'ఆలోచనామృతం',
              body: '“దేశమంటే మట్టి కాదోయ్, దేశమంటే మనుషులోయ్! తోటి మనిషికి సహాయం చేయడమే నిజమైన మానవత్వం.”',
              attribution: '— గురజాడ అప్పారావు',
              accentHex: '#1e3a8a',
              bgHex: '#ffffff',
            },
            {
              kind: 'neeti',
              title: 'సుభాషితం',
              body: 'మాటకంటే చేత గొప్పది; కోపం కంటే ఓర్పు మిన్న. కష్టకాలంలో కూడా ధైర్యాన్ని కోల్పోని వారే ఉన్నత శిఖరాలను అధిరోహిస్తారు.',
              attribution: '— నీతి శతకం',
              accentHex: '#0f172a',
              bgHex: '#f8fafc',
            },
          ]
        : [
            {
              kind: 'quote',
              title: 'THOUGHT FOR THE DAY',
              body: '“Arise, awake, and stop not until the goal is reached. Strength is life; weakness is death.”',
              attribution: '— Swami Vivekananda',
              accentHex: '#0f172a',
              bgHex: '#ffffff',
            },
            {
              kind: 'neeti',
              title: 'CIVIC ALMANAC',
              body: 'An informed citizen is the strongest pillar of democracy. Verify facts and value independent reporting.',
              attribution: `${safePaperTitle} • Almanac`,
              accentHex: '#1e3a8a',
              bgHex: '#f8fafc',
            },
            {
              kind: 'quote',
              title: 'WORDS OF WISDOM',
              body: '“Dream is not that which you see while sleeping; it is something that does not let you sleep.”',
              attribution: '— Dr. A.P.J. Abdul Kalam',
              accentHex: '#991b1b',
              bgHex: '#ffffff',
            },
          ];

      // Residual trailing pockets are handled solely by enforceEditionBottomFlush() after typography enrichment
      // so stories preserve their locked natural typography/photo sizes and never receive duplicate 180px filler boxes.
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
          imageCaption: filterAuthenticPhotoCaption(
            (story as any).imageCaption || (story as any).coverImageCaption
          ),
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

    // Track remaining unique (non-duplicate) stories beyond totalPages modular capacity
    for (const entry of availablePool) {
      if (
        !globalUsedStoryIds.has(entry.story.articleId) &&
        !suppressedDuplicateIds.has(entry.story.articleId)
      ) {
        unplacedStories.push({
          story: entry.story,
          reason: `Additional story reserved in edition pool after filling all ${totalPages} pages cleanly.`,
        });
      }
    }

    // Jump-link integrity pass: NEVER leave an orphan "Continued on Page X" badge if the continuation
    // block was not actually placed on Page X! Restore full source body when clearing orphan jump links.
    const pageNumByPageId = new Map<string, number>();
    for (const page of pages) pageNumByPageId.set(page.pageId, page.pageNumber);
    const placedContinuations = new Set<string>();
    for (const blk of finalPlacements) {
      if (blk.continuedFromPage) {
        const pNum = pageNumByPageId.get(blk.pageId);
        if (pNum) placedContinuations.add(`${pNum}::${blk.newsId}`);
      }
    }
    const sourceStoryById = new Map<string, NewsArticle>();
    for (const entry of availablePool) sourceStoryById.set(entry.story.articleId, entry.story);
    for (const blk of finalPlacements) {
      if (blk.continuedOnPage) {
        const key = `${blk.continuedOnPage}::${blk.newsId}`;
        if (!placedContinuations.has(key)) {
          blk.continuedOnPage = undefined;
          const orig = sourceStoryById.get(blk.newsId);
          if (orig?.bodyContent && orig.bodyContent.length > (blk.bodyContent || '').length) {
            blk.bodyContent = orig.bodyContent;
          }
        }
      }
    }

    // Phase 7: Bounded Iterative Automatic Page Rebalancing & Visual Refinement (max 6 passes)
    // Eliminates asymmetric L-wrap cavities, oversized image frames, and column-bottom stair-steps
    // while strictly preserving zero overlaps, zero clipping, and exact target page count.
    const pageBoundsByNum = new Map<number, { startY: number; endY: number }>();
    for (const st of pageStates) {
      pageBoundsByNum.set(st.page.pageNumber, { startY: st.startY, endY: st.endY });
    }
    const optimizationReport = NewspaperLayoutOptimizer.runBoundedPageRefinement({
      pages,
      grid,
      getPageBounds: (pNum) =>
        pageBoundsByNum.get(pNum) || {
          startY: pNum === 1 ? 210 : 74,
          endY: pNum === totalPages ? footerTop - 58 : footerTop - 6,
        },
      measureMinHeightFn: (blk) => {
        const m = measureStoryNaturalHeightPx({
          story: {
            articleId: blk.newsId,
            headline: blk.articleTitle,
            subheadline: blk.subheadline,
            leadParagraph: blk.leadParagraph || '',
            bodyContent: blk.bodyContent || '',
            heroImageUrl: blk.imageUrl,
            imageCaption: blk.imageCaption,
          } as NewsArticle,
          columnSpan: blk.columnSpan,
          widthPx: blk.width,
          role: blk.layoutRole,
          imgPlacement: blk.imagePlacement,
          showBullets: Boolean(blk.showBullets),
          pageNumber: pageNumByPageId.get(blk.pageId) || 1,
        });
        return m.minRequiredHeight;
      },
      maxIterations: 6,
    });

    // Run balance diagnostics per page and dynamically derive each inner page's section header
    // from the ACTUAL dominant stories placed on that page so headers never mismatch content!
    const usedDynamicSectionHeaders = new Set<string>();
    for (const page of pages) {
      const pagePlacements = finalPlacements.filter((p) => p.pageId === page.pageId);
      const pageAds = finalAdPlacements.filter((ad) => ad.pageId === page.pageId);
      const pageFillers = page.fillerPlacements || [];
      const diagnostics = PageBalanceService.evaluatePage(grid, pagePlacements, pageAds, pageFillers);

      page.blocks = pagePlacements;
      page.occupiedArea = diagnostics.occupiedAreaPercent;
      page.diagnostics = diagnostics;
      page.sectionName = deriveDynamicSectionNameForPage(
        page,
        editionScript,
        totalPages,
        usedDynamicSectionHeaders
      );
    }

    // Enrich all placed pages with authoritative Page Designer typography, balanced headline splits,
    // two-tone editorial inks, 15-20% special highlight blocks, 2D photo partition, and localized labels.
    const editionPublisherKey = edition.brandId || edition.tenantId;
    const preFlushEnrichedPages = enrichPagePlacementTypography(
      pages,
      grid,
      (edition as any).language || editionScript,
      edition.publicationDate,
      editionPublisherKey
    );

    // Unified Bottom-Flush Convergence Stage (zero trailing blank white space on every generated page)
    const flushReserveStories = availablePool
      .filter((entry) => !globalUsedStoryIds.has(entry.story.articleId))
      .map((entry) => entry.story);

    const flushResult = enforceEditionBottomFlush({
      pages: preFlushEnrichedPages,
      grid,
      brandName: brandName || edition.brandName || 'Daily Press Dispatch',
      brandLanguage: (edition as any).language || editionScript,
      paperFormat: template.format || (edition as any)?.paperSize || 'broadsheet',
      headerHeightMm: template.headerHeightMm,
      reserveStories: flushReserveStories,
      maxIterations: 6,
    });

    for (const pulledId of flushResult.pulledStoryIds) {
      globalUsedStoryIds.add(pulledId);
    }

    const enrichedPages =
      flushResult.pulledStoryIds.length > 0
        ? enrichPagePlacementTypography(
            flushResult.pages,
            grid,
            (edition as any).language || editionScript,
            edition.publicationDate,
            editionPublisherKey
          )
        : flushResult.pages;
    const enrichedPlacements: ArticlePlacement[] = enrichedPages.flatMap((p) => p.blocks || []);

    // Recompute final diagnostics including strict per-column bottom-flush verification
    for (const pg of enrichedPages) {
      pg.diagnostics = PageBalanceService.evaluatePage(
        grid,
        pg.blocks || [],
        pg.adPlacements || [],
        pg.fillerPlacements || [],
        {
          pageNumber: pg.pageNumber,
          totalPages: enrichedPages.length,
          paperFormat: template.format || (edition as any)?.paperSize || 'broadsheet',
          headerHeightMm: template.headerHeightMm,
        }
      );
      pg.occupiedArea = pg.diagnostics.occupiedAreaPercent;
    }

    // Reconcile unplaced stories after bottom-flush pullback
    const remainingUnplaced = availablePool
      .filter((entry) => !globalUsedStoryIds.has(entry.story.articleId))
      .map((entry) => ({
        story: entry.story,
        reason: `Additional story reserved in edition pool after filling all ${totalPages} pages cleanly.`,
      }));

    return {
      pages: enrichedPages,
      placements: enrichedPlacements,
      adPlacements: finalAdPlacements,
      unplacedStories: remainingUnplaced,
      summary: {
        totalPages: enrichedPages.length,
        placedCount: enrichedPlacements.length,
        unplacedCount: remainingUnplaced.length,
        lockedPreservedCount,
        leadStoryId: leadStoryId || enrichedPlacements[0]?.newsId,
        tierBreakdown: {
          userOwnerPlaced: new Set(enrichedPlacements.filter((p) => p.priority?.publicationTier === 1).map((p) => p.newsId)).size,
          userOwnerTotal: scoredStories.filter((s) => s.tier === 1).length,
          marketplacePlaced: new Set(enrichedPlacements.filter((p) => p.priority?.publicationTier === 2).map((p) => p.newsId)).size,
          marketplaceTotal: scoredStories.filter((s) => s.tier === 2).length,
          freeAppPlaced: new Set(enrichedPlacements.filter((p) => (p.priority?.publicationTier ?? 3) === 3).map((p) => p.newsId)).size,
          freeAppTotal: scoredStories.filter((s) => s.tier === 3).length,
        },
        unplacedMandatoryCount: remainingUnplaced.filter(
          (u) => EditionContentEligibilityService.classifyStoryTier(u.story, edition.tenantId).publicationTier <= 2
        ).length,
        optimizationReport,
      },
    };
  }
}
