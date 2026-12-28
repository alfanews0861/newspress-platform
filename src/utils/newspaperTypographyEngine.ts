/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Multi-Language Indian & English Newspaper Typography & Dynamic Layout Variation Engine
 *
 * Handles:
 * 1. Script detection & non-bold (weight 400, font-synthesis: none) typography across
 *    all Indian scripts (Telugu, Devanagari/Hindi/Marathi, Tamil, Kannada, Malayalam,
 *    Bengali, Gujarati, Gurmukhi/Punjabi, Odia) and English.
 * 2. Akshara-aware multi-line headline balancing so 2-line and 3-line headings have
 *    balanced line lengths and NEVER leave a single trailing orphan word.
 * 3. Dynamic heading size hierarchy so neighboring blocks never share identical sizes.
 * 4. Varied heading & subheadline design patterns (no repetitive colored strips).
 * 5. Page-level Special Block Design allocator strictly capped at 15%–20% of each page's area,
 *    ensuring every page has 15–20% specially styled blocks with varied backgrounds,
 *    top/side solid lines, and borders.
 */

import { ArticlePlacement, NewspaperPage, PageGrid, SpecialBoxVariant } from '../types/edition';
import { getLockedBodyTypography } from '../config/newspaperDesignStandards';

export type IndicScriptCode =
  | 'te' // Telugu
  | 'hi' // Devanagari (Hindi, Marathi, Sanskrit, Nepali)
  | 'ta' // Tamil
  | 'kn' // Kannada
  | 'ml' // Malayalam
  | 'bn' // Bengali / Assamese
  | 'gu' // Gujarati
  | 'pa' // Gurmukhi (Punjabi)
  | 'or' // Odia
  | 'en'; // English / Latin

import {
  allocatePageHeadlineVariants,
  computeEditionDaySeed,
  getDailyEditorialAccentPalette,
  getHeadlineFontForVariant,
  selectSmartHeadlineVariant,
  type HeadlineDesignVariant,
} from './headlineStylePresets';
export type { HeadlineDesignVariant };

export type SubheadlineDesignVariant =
  | 'crimson_ink_deck'
  | 'navy_pointer_deck'
  | 'hairline_framed_deck'
  | 'left_rule_deck'
  | 'soft_tinted_deck';

export type PhotoLayoutArchetype =
  | 'lead_split'
  | 'top_banner_photo'
  | 'left_wrap_photo'
  | 'right_wrap_photo'
  | 'center_inset_photo';

export interface SpecialBlockTemplateStyle {
  templateId:
    | 'inverted_slate_banner'
    | 'soft_alabaster_card'
    | 'oxford_double_frame'
    | 'corner_bracket_modern'
    | 'magazine_rule_pullout'
    | 'floating_kicker_box';
  boxVariant: SpecialBoxVariant;
  backgroundColor: string;
  gradientBackground?: string;
  headerBannerBg?: string;
  headerBannerInk?: string;
  innerBorderColor?: string;
  borderTop?: string;
  borderBottom?: string;
  borderLeft?: string;
  borderRight?: string;
  border?: string;
  boxShadow?: string;
  topAccentBarColor?: string;
  cornerOrnamentColor?: string;
  headlineColor: string;
  subheadlineColor: string;
  accentRuleColor: string;
  columnRuleColor: string;
}

/**
 * Six genuinely distinct modern magazine-style structural box archetypes.
 * Each archetype differs in frame geometry, header architecture, and negative space
 * (zero thick left sidebar stripes, zero identical color-swapped gradient boxes).
 */
export const SPECIAL_BLOCK_TEMPLATES: SpecialBlockTemplateStyle[] = [
  {
    // 1. Classic Oxford Double-Rule Feature Box (clean white newsprint with crisp double perimeter)
    templateId: 'oxford_double_frame',
    boxVariant: 'double_oxford_frame',
    backgroundColor: '#ffffff',
    border: '1.25px solid #0f172a',
    innerBorderColor: '#94a3b8',
    topAccentBarColor: '#991b1b',
    headlineColor: '#0f172a',
    subheadlineColor: '#7f1d1d',
    accentRuleColor: '#991b1b',
    columnRuleColor: 'transparent',
  },
  {
    // 2. Classic Subtle Newsprint Tint Box (whisper-light flat tint, hairline perimeter, zero gradients)
    templateId: 'soft_alabaster_card',
    boxVariant: 'soft_editorial_card',
    backgroundColor: '#f8fafc',
    border: '1px solid #94a3b8',
    borderBottom: '1.5px solid #0f172a',
    topAccentBarColor: '#0f172a',
    headlineColor: '#0f172a',
    subheadlineColor: '#334155',
    accentRuleColor: '#991b1b',
    columnRuleColor: 'transparent',
  },
  {
    // 3. Top & Bottom Classic Heavy Press Rules (open sides, authoritative Eenadu/Sakshi pullout)
    templateId: 'magazine_rule_pullout',
    boxVariant: 'top_bottom_heavy_rules',
    backgroundColor: '#fffdf8',
    borderTop: '2.5px solid #0f172a',
    borderBottom: '1.5px solid #0f172a',
    topAccentBarColor: '#991b1b',
    headlineColor: '#991b1b',
    subheadlineColor: '#334155',
    accentRuleColor: '#991b1b',
    columnRuleColor: 'transparent',
  },
  {
    // 4. Classic Dark-Header Editorial Box (crisp charcoal header band, pure white print body)
    templateId: 'inverted_slate_banner',
    boxVariant: 'inverted_header_banner',
    backgroundColor: '#ffffff',
    headerBannerBg: '#0f172a',
    headerBannerInk: '#ffffff',
    border: '1px solid #334155',
    topAccentBarColor: '#0f172a',
    headlineColor: '#ffffff',
    subheadlineColor: '#334155',
    accentRuleColor: '#991b1b',
    columnRuleColor: 'transparent',
  },
  {
    // 5. Classic Navy-Rule Box (crisp hairline border with restrained navy top rule)
    templateId: 'floating_kicker_box',
    boxVariant: 'floating_kicker_frame',
    backgroundColor: '#ffffff',
    border: '1px solid #64748b',
    topAccentBarColor: '#1e3a8a',
    headlineColor: '#0f172a',
    subheadlineColor: '#1e3a8a',
    accentRuleColor: '#1e3a8a',
    columnRuleColor: 'transparent',
  },
];

/**
 * Detects the dominant Indian script or Latin script from text.
 */
export function detectIndicScript(text: string, fallbackLang?: string): IndicScriptCode {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';

  if (fallbackLang) {
    const clean = fallbackLang.toLowerCase().slice(0, 2);
    if (['te', 'hi', 'ta', 'kn', 'ml', 'bn', 'gu', 'pa', 'or'].includes(clean)) {
      return clean as IndicScriptCode;
    }
  }
  return 'en';
}

export interface LocalizedPrintLabels {
  continuedFrom: (pageNum: number) => string;
  continuedOn: (pageNum: number) => string;
  remainingPart: string;
  pageWord: string;
  bureauFallback: string;
  dailyEdition: string;
  photoCaptionSuffix: string;
}

/**
 * Returns authentic newspaper print terminology across all 10 supported scripts & languages,
 * ensuring any newspaper created in any language renders native folio & continuation labels.
 */
export function getLocalizedPrintLabels(script: IndicScriptCode): LocalizedPrintLabels {
  switch (script) {
    case 'te':
      return {
        continuedFrom: (n) => `${n}వ పేజీ తరువాయి`,
        continuedOn: (n) => `${n}వ పేజీలో...`,
        remainingPart: 'మిగిలిన భాగం',
        pageWord: 'పేజీ',
        bureauFallback: 'న్యూస్ డెస్క్',
        dailyEdition: 'ప్రధాన సంచిక • దినపత్రిక',
        photoCaptionSuffix: 'ప్రత్యేక చిత్రం.',
      };
    case 'hi':
      return {
        continuedFrom: (n) => `पृष्ठ ${n} से आगे`,
        continuedOn: (n) => `पृष्ठ ${n} पर...`,
        remainingPart: 'शेष समाचार',
        pageWord: 'पृष्ठ',
        bureauFallback: 'विशेष संवाददाता',
        dailyEdition: 'मुख्य संस्करण • दैनिक',
        photoCaptionSuffix: 'विशेष तस्वीर.',
      };
    case 'ta':
      return {
        continuedFrom: (n) => `பக்கம் ${n} தொடர்ச்சி`,
        continuedOn: (n) => `பக்கம் ${n}-ல்...`,
        remainingPart: 'தொடரும் செய்தி',
        pageWord: 'பக்கம்',
        bureauFallback: 'செய்திப் பிரிவு',
        dailyEdition: 'முதன்மை பதிப்பு • நாளிதழ்',
        photoCaptionSuffix: 'சிறப்புப் படம்.',
      };
    case 'kn':
      return {
        continuedFrom: (n) => `ಪುಟ ${n} ಮುಂದುವರಿಕೆ`,
        continuedOn: (n) => `ಪುಟ ${n} ರಲ್ಲಿ...`,
        remainingPart: 'ಉಳಿದ ವರದಿ',
        pageWord: 'ಪುಟ',
        bureauFallback: 'ಸುದ್ದಿ ವಿಭಾಗ',
        dailyEdition: 'ಮುಖ್ಯ ಆವೃತ್ತಿ • ದಿನಪತ್ರಿಕೆ',
        photoCaptionSuffix: 'ವಿಶೇಷ ಚಿತ್ರ.',
      };
    case 'ml':
      return {
        continuedFrom: (n) => `പേജ് ${n} തുടർച്ച`,
        continuedOn: (n) => `പേജ് ${n}-ൽ...`,
        remainingPart: 'ബാക്കി വാർത്ത',
        pageWord: 'പേജ്',
        bureauFallback: 'ന്യൂസ് ബ്യൂറോ',
        dailyEdition: 'പ്രധാന പതിപ്പ് • ദിനപത്രം',
        photoCaptionSuffix: 'പ്രത്യേക ചിത്രം.',
      };
    case 'bn':
      return {
        continuedFrom: (n) => `পৃষ্ঠা ${n} থেকে চলমান`,
        continuedOn: (n) => `পৃষ্ঠা ${n}-এ...`,
        remainingPart: 'অবশিষ্ট অংশ',
        pageWord: 'পৃষ্ঠা',
        bureauFallback: 'নিউজ ব্যুরো',
        dailyEdition: 'প্রধান সংস্করণ • দৈনিক',
        photoCaptionSuffix: 'বিশেষ চিত্র।',
      };
    case 'gu':
      return {
        continuedFrom: (n) => `પાનું ${n} થી આગળ`,
        continuedOn: (n) => `પાના ${n} પર...`,
        remainingPart: 'બાકીના સમાચાર',
        pageWord: 'પાનું',
        bureauFallback: 'ન્યૂઝ બ્યુરો',
        dailyEdition: 'મુખ્ય આવૃત્તિ • દૈનિક',
        photoCaptionSuffix: 'વિશેષ તસવીર.',
      };
    case 'pa':
      return {
        continuedFrom: (n) => `ਪੰਨਾ ${n} ਤੋਂ ਅੱਗੇ`,
        continuedOn: (n) => `ਪੰਨਾ ${n} ਉੱਤੇ...`,
        remainingPart: 'ਬਾਕੀ ਖ਼ਬਰ',
        pageWord: 'ਪੰਨਾ',
        bureauFallback: 'ਨਿਊਜ਼ ਬਿਊਰੋ',
        dailyEdition: 'ਮੁੱਖ ਐਡੀਸ਼ਨ • ਰੋਜ਼ਾਨਾ',
        photoCaptionSuffix: 'ਖ਼ਾਸ ਤਸવીਰ.',
      };
    case 'or':
      return {
        continuedFrom: (n) => `ପୃଷ୍ଠା ${n} ରୁ ଅବଶିଷ୍ଟ`,
        continuedOn: (n) => `ପୃଷ୍ଠା ${n} ରେ...`,
        remainingPart: 'ଅବଶିଷ୍ଟ ଖବର',
        pageWord: 'ପୃଷ୍ଠା',
        bureauFallback: 'ନ୍ୟୁଜ୍ ବ୍ୟୁରୋ',
        dailyEdition: 'ମୁଖ୍ୟ ସଂସ୍କରଣ • ଦୈନିକ',
        photoCaptionSuffix: 'ବିଶେଷ ଚିତ୍ର.',
      };
    case 'en':
    default:
      return {
        continuedFrom: (n) => `Continued from Page ${n}`,
        continuedOn: (n) => `Page ${n}`,
        remainingPart: 'Continued Report',
        pageWord: 'PAGE',
        bureauFallback: 'Staff Bureau',
        dailyEdition: 'DAILY MORNING EDITION',
        photoCaptionSuffix: 'Editorial Dispatch Photo.',
      };
  }
}

/**
 * Returns varied, regular-weight (400) display font stacks for headlines across all Indian scripts & English.
 * Using distinct native display fonts at weight 400 prevents browser synthetic-bold clumping.
 */
export function getHeadlineFontForScript(script: IndicScriptCode, variantIndex: number): string {
  const idx = Math.abs(variantIndex);
  switch (script) {
    case 'te': {
      // Prestigious 2-family Telugu broadsheet display pairing (matches server Chromium PDF compiler):
      // Ramabhadra (native heavy bold news display) + Noto Serif Telugu (classic editorial serif)
      const teFonts = [
        "'Ramabhadra', 'Noto Sans Telugu', sans-serif",
        "'Noto Serif Telugu', 'Ramabhadra', serif",
      ];
      return teFonts[idx % teFonts.length];
    }
    case 'hi': {
      const hiFonts = [
        "'Rozha One', 'Noto Serif Devanagari', serif",
        "'Khand', 'Noto Sans Devanagari', sans-serif",
        "'Noto Serif Devanagari', 'Mukta', serif",
        "'Yatra One', 'Noto Sans Devanagari', sans-serif",
      ];
      return hiFonts[idx % hiFonts.length];
    }
    case 'ta': {
      const taFonts = [
        "'Noto Serif Tamil', 'Catamaran', serif",
        "'Catamaran', 'Noto Sans Tamil', sans-serif",
        "'Pavanam', 'Noto Sans Tamil', sans-serif",
      ];
      return taFonts[idx % taFonts.length];
    }
    case 'kn':
      return idx % 2 === 0
        ? "'Noto Serif Kannada', 'Noto Sans Kannada', serif"
        : "'Noto Sans Kannada', sans-serif";
    case 'ml':
      return idx % 2 === 0
        ? "'Noto Serif Malayalam', 'Manjari', serif"
        : "'Noto Sans Malayalam', 'Chilanka', sans-serif";
    case 'bn':
      return idx % 2 === 0
        ? "'Noto Serif Bengali', 'Hind Siliguri', serif"
        : "'Hind Siliguri', 'Noto Sans Bengali', sans-serif";
    case 'gu':
      return idx % 2 === 0
        ? "'Rasa', 'Noto Serif Gujarati', serif"
        : "'Mukta Vaani', 'Noto Sans Gujarati', sans-serif";
    case 'pa':
      return "'Noto Serif Gurmukhi', 'Mukta Mahee', sans-serif";
    case 'or':
      return "'Noto Serif Oriya', 'Noto Sans Oriya', serif";
    case 'en':
    default: {
      const enFonts = [
        "'Playfair Display', 'Newsreader', Georgia, serif",
        "'Cinzel', 'Playfair Display', Georgia, serif",
        "'Newsreader', 'Playfair Display', Georgia, serif",
      ];
      return enFonts[idx % enFonts.length];
    }
  }
}

/**
 * Returns crisp, rounded/circular body prose font stacks for all Indian languages & English.
 * Strictly enforces Mallanna for Telugu body text and Baloo 2 / Nunito rounded families for other languages.
 */
export function getBodyFontForScript(script: IndicScriptCode): string {
  switch (script) {
    case 'te':
      return "'Mallanna', sans-serif";
    case 'hi':
      return "'Baloo 2', 'Mukta', sans-serif";
    case 'ta':
      return "'Baloo Thambi 2', 'Catamaran', sans-serif";
    case 'kn':
      return "'Baloo Tamma 2', 'Noto Sans Kannada', sans-serif";
    case 'ml':
      return "'Baloo Chettan 2', 'Manjari', sans-serif";
    case 'bn':
      return "'Baloo Da 2', 'Hind Siliguri', sans-serif";
    case 'gu':
      return "'Baloo Bhai 2', 'Mukta Vaani', sans-serif";
    case 'pa':
      return "'Baloo Paaji 2', 'Mukta Mahee', sans-serif";
    case 'or':
      return "'Baloo Bhaina 2', 'Noto Sans Oriya', sans-serif";
    case 'en':
    default:
      return "'Nunito', 'Varela Round', sans-serif";
  }
}

/**
 * Normalizes Unicode NFC and strips stray foreign-script glitches (e.g., leaked Kannada/CJK tokens
 * inside Telugu wire/rewrite copy) while preserving valid acronyms, numbers, and punctuation.
 */
export function sanitizeForeignScriptGlitches(rawText: string | undefined, targetScript: IndicScriptCode): string {
  let s = String(rawText || '')
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00AD\u200B\uFEFF]/g, '')
    .replace(/\u200C(?=\s|[.,!?;:)\]"']|$)/g, '')
    .replace(/(^|\s)\u200C+/g, '$1');

  if (targetScript === 'te') {
    // Fix common cross-script wire/translation leaks into Telugu
    s = s
      .replace(/ಹಾಗೂ/g, 'మరియు')
      .replace(/ಮುదిಗೆರೆ|ముదిಗೆರೆ|ಮುదిಗೆರೆ|ಮುದಿಗೆರೆ/g, 'ముదిగెరె')
      .replace(/以及/g, 'మరియు')
      .replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]+/g, ' ')
      .replace(/[\u0C80-\u0CFF]+/g, ' ') // stray Kannada characters
      .replace(/[\u0900-\u097F\u0980-\u09FF\u0A00-\u0B7F\u0B80-\u0BFF\u0D00-\u0D7F]+/g, ' ');
  } else if (targetScript !== 'en') {
    s = s.replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]+/g, ' ');
  }

  return s
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractBaseComparisonTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((tok) => tok.replace(/\p{M}+/gu, '').trim())
    .filter((tok) => tok.length >= 2);
}

/**
 * Merges leadParagraph and bodyContent without duplicating the opening summary sentences.
 * Many newsroom/wire stories store a 1-2 sentence summary in leadParagraph that is already
 * verbatim or heavily paraphrased at the start of bodyContent.
 */
export function mergeLeadAndBodyWithoutDuplication(
  rawLead: string | undefined,
  rawBody: string | undefined,
  targetScript?: IndicScriptCode
): { leadParagraph: string; bodyContent: string; mergedText: string } {
  const sample = `${rawLead || ''} ${rawBody || ''}`;
  const script = targetScript || detectIndicScript(sample);
  const lead = sanitizeForeignScriptGlitches(rawLead, script);
  const body = sanitizeForeignScriptGlitches(rawBody, script);

  if (!lead) {
    return { leadParagraph: '', bodyContent: body, mergedText: body };
  }
  if (!body) {
    return { leadParagraph: '', bodyContent: lead, mergedText: lead };
  }

  // Exact or near-exact prefix match
  const normLead = lead.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const normBodyPrefix = body.slice(0, Math.max(lead.length + 120, 320)).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (normLead.length >= 16 && normBodyPrefix.includes(normLead.slice(0, Math.min(normLead.length, 48)))) {
    return { leadParagraph: '', bodyContent: body, mergedText: body };
  }

  // Token overlap against the opening of bodyContent (catches paraphrased 1-2 sentence summaries)
  const leadTokens = Array.from(new Set(extractBaseComparisonTokens(lead)));
  const bodyOpeningTokens = new Set(extractBaseComparisonTokens(body.slice(0, Math.max(lead.length * 2.2, 340))));
  if (leadTokens.length >= 3 && bodyOpeningTokens.size >= 3) {
    let matches = 0;
    for (const lt of leadTokens) {
      if (bodyOpeningTokens.has(lt)) {
        matches++;
      } else if (lt.length >= 4) {
        const pref = lt.slice(0, 4);
        for (const bt of bodyOpeningTokens) {
          if (bt.startsWith(pref) || lt.startsWith(bt.slice(0, Math.min(4, bt.length)))) {
            matches++;
            break;
          }
        }
      }
    }
    const overlapRatio = matches / leadTokens.length;
    if (overlapRatio >= 0.45 || matches >= 5) {
      return { leadParagraph: '', bodyContent: body, mergedText: body };
    }
  }

  const merged = `${lead} ${body}`.replace(/\s{2,}/g, ' ').trim();
  return { leadParagraph: lead, bodyContent: body, mergedText: merged };
}

/**
 * Script-specific optimal line-height to prevent ascender (matra) and descender (vattu) clipping.
 */
export function getHeadlineLineHeight(script: IndicScriptCode, fontSizePx: number): string {
  if (script === 'en') {
    return fontSizePx >= 28 ? '1.12' : '1.16';
  }
  // Telugu, Kannada, Malayalam, Odia have deep subscript vattulu + tall top matras
  if (script === 'te' || script === 'kn' || script === 'ml' || script === 'or') {
    return fontSizePx >= 32 ? '1.22' : fontSizePx >= 24 ? '1.25' : '1.28';
  }
  // Devanagari, Bengali, Gujarati, Tamil, Gurmukhi
  return fontSizePx >= 30 ? '1.22' : '1.26';
}

let sharedMeasureCanvasCtx: CanvasRenderingContext2D | null = null;

function getMeasureCanvasCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!sharedMeasureCanvasCtx) {
    const canvas = document.createElement('canvas');
    sharedMeasureCanvasCtx = canvas.getContext('2d');
  }
  return sharedMeasureCanvasCtx;
}

/**
 * Estimates the horizontal visual width of a string in typographic em-units,
 * properly accounting for Indic akshara clusters (where matras and subscript vattulu
 * combine onto base consonants rather than adding full character width).
 */
export function estimateVisualWidthUnits(text: string, fontFamily?: string): number {
  if (!text) return 0;

  // In browser runtime, use exact HTML5 Canvas HarfBuzz text shaping measurement at 100px reference size!
  const ctx = getMeasureCanvasCtx();
  if (ctx) {
    const fontStack = fontFamily || "'Noto Serif Telugu', 'Ramabhadra', 'Noto Sans Telugu', sans-serif";
    const weight = /Ramabhadra|Akaya|Ponnala|Ravi Prakash|Tenali|Sree|Suranna|Chathura|Lakki|NTR|Mallanna|Dhurjati/i.test(fontStack) ? '400' : '700';
    ctx.font = `${weight} 100px ${fontStack}`;
    const measuredPx = ctx.measureText(text).width;
    if (measuredPx > 0) {
      // Account for 0.14em Indic word-spacing applied in print/PDF headlines
      const spaceCount = (text.match(/ /g) || []).length;
      const isIndicText = /[\u0900-\u0D7F]/.test(text);
      const wordSpaceExtra = isIndicText ? spaceCount * 0.15 : 0;
      return Math.max(0.5, (measuredPx / 100) * 1.04 + wordSpaceExtra);
    }
  }

  let units = 0;

  const zeroWidthCombiningRegex =
    /[\u200C\u200D\u0900-\u0902\u093A\u093C\u0941-\u0948\u094D\u0951-\u0957\u0962\u0963\u0981\u09BC\u09C1-\u09C4\u09CD\u09E2\u09E3\u0A01\u0A02\u0A3C\u0A41-\u0A4D\u0A51\u0A70\u0A71\u0A81\u0A82\u0ABC\u0AC1-\u0AC8\u0ACD\u0AE2\u0AE3\u0B01\u0B3C\u0B3F\u0B41-\u0B44\u0B4D\u0B55\u0B56\u0B62\u0B63\u0B82\u0BC0\u0BCD\u0C00\u0C3E-\u0C40\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C62\u0C63\u0C81\u0CBC\u0CBF\u0CC6\u0CCC\u0CCD\u0CE2\u0CE3\u0D00\u0D01\u0D3B\u0D3C\u0D41-\u0D44\u0D4D\u0D62\u0D63]/;

  const spacingMatraRegex =
    /[\u0903\u093E-\u0940\u0949-\u094C\u0982\u0983\u09BE-\u09C0\u09C7\u09C8\u09CB\u09CC\u09D7\u0A03\u0A3E-\u0A40\u0A83\u0ABE-\u0AC0\u0AC9\u0ACB\u0ACC\u0B02\u0B03\u0B3E\u0B40\u0B47\u0B48\u0B4B\u0B4C\u0B57\u0BBE\u0BBF\u0BC1\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCC\u0BD7\u0C01-\u0C03\u0C41-\u0C44\u0C82\u0C83\u0CBE\u0CC0-\u0CC4\u0CC7\u0CC8\u0CCA\u0CCB\u0CD5\u0CD6\u0D02\u0D03\u0D3E-\u0D40\u0D46-\u0D48\u0D4A-\u0D4C\u0D57]/;

  const viramaRegex = /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D]/;
  const hasIndic = /[\u0900-\u0D7F]/.test(text);

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const prev = i > 0 ? text[i - 1] : '';

    if (ch === '\u200C' || ch === '\u200D') {
      units += 0.02;
    } else if (ch === ' ') {
      // Include 0.14em word-spacing applied on Indic headlines
      units += hasIndic ? 0.44 : 0.30;
    } else if (/[.,:;!?'""''()[\]\-–—/]/.test(ch)) {
      units += 0.28;
    } else if (zeroWidthCombiningRegex.test(ch)) {
      units += 0.08;
    } else if (spacingMatraRegex.test(ch)) {
      units += 0.36;
    } else if (/[\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/.test(ch)) {
      // Dravidian wide-rounded scripts (Telugu, Kannada, Malayalam) in bold display faces
      if (viramaRegex.test(prev)) {
        units += 0.32;
      } else {
        units += 0.88;
      }
    } else if (/[\u0900-\u0D7F]/.test(ch)) {
      if (viramaRegex.test(prev)) {
        units += 0.28;
      } else {
        units += 0.76;
      }
    } else if (/[A-Z]/.test(ch)) {
      units += 0.68;
    } else if (/[0-9]/.test(ch)) {
      units += 0.56;
    } else {
      units += 0.52;
    }
  }

  return Math.max(0.5, units);
}

export interface BalancedHeadlineResult {
  lines: string[];
  calibratedFontSizePx: number;
  lineFontSizesPx: number[];
  lineScaleX: number[];
  lineHeights: string[];
  lineHeight: string;
  coreLineIndex: number;
}

/**
 * Detects natural two-sentence / two-clause headline boundaries (e.g. ":", "..", "...", "?", "!", "–", "—", "|")
 * so a two-clause headline ALWAYS splits cleanly into two complete lines instead of breaking mid-sentence.
 */
function detectExplicitTwoClauseSplit(
  cleanText: string,
  measureLineEm: (str: string) => number
): [string, string] | null {
  const candidates: Array<{ l1: string; l2: string; score: number }> = [];
  const totalU = Math.max(1, measureLineEm(cleanText));

  // Match explicit clause delimiters separating two meaningful phrases/sentences
  const delimiterRegex = /(:\s+|\.\.\.?\s+|…\s+|[?!]\s+|\s+[–—|]\s+)/g;
  let match: RegExpExecArray | null;
  while ((match = delimiterRegex.exec(cleanText)) !== null) {
    const delim = match[0];
    const startIdx = match.index;
    const endIdx = startIdx + delim.length;
    const isStandaloneDash = /^\s+[–—|]\s+$/.test(delim);
    const l1 = (isStandaloneDash ? cleanText.slice(0, startIdx) : cleanText.slice(0, endIdx)).trim();
    const l2 = cleanText.slice(endIdx).trim();
    if (!l1 || !l2) continue;
    const w1 = l1.split(/\s+/).filter(Boolean).length;
    const w2 = l2.split(/\s+/).filter(Boolean).length;
    if (l1.length < 5 || l2.length < 5) continue;
    if (w1 < 1 || w2 < 1) continue;
    // Allow 1-word speaker attribution like "కేసీఆర్" or "మోదీ" after ":", otherwise prefer >= 2 words or >= 8 chars
    const validL1 = w1 >= 2 || l1.length >= 8;
    const validL2 = w2 >= 2 || l2.length >= 6;
    if (!validL1 || !validL2) continue;

    const u1 = measureLineEm(l1);
    const u2 = measureLineEm(l2);
    const r1 = u1 / totalU;
    const r2 = u2 / totalU;
    if (r1 < 0.16 || r2 < 0.16) continue;

    // Prefer splits that keep both clauses well-proportioned (ideally 28%-72%), prioritizing ":" and ".."
    const balanceDist = Math.abs(r1 - 0.50);
    const delimBonus = delim.includes(':') ? -0.14 : delim.includes('..') || delim.includes('…') ? -0.12 : -0.06;
    candidates.push({ l1, l2, score: balanceDist + delimBonus });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score);
  return [candidates[0].l1, candidates[0].l2];
}

/**
 * Determines which line (0 or 1) is the CORE punchline of a two-line newspaper headline
 * so the core line receives full end-to-end display emphasis and the companion line acts as kicker or attribution.
 */
function identifyCoreLineIndex(line1: string, line2: string, u1: number, u2: number): 0 | 1 {
  const l1 = line1.trim();
  const l2 = line2.trim();
  const w1 = l1.split(/\s+/).filter(Boolean).length;
  const w2 = l2.split(/\s+/).filter(Boolean).length;

  // Pattern A: Line 2 is speaker attribution / official source / short question tagline -> Line 1 is CORE
  const isL2Attribution =
    /[:]$/.test(l1) &&
    w2 <= 4 &&
    (u2 <= u1 * 0.78 ||
      /(సీఎం|ప్రధాని|మంత్రి|ఎమ్మెల్యే|ఎంపీ|కేంద్రమంత్రి|మాజీ|రాజకీయ|విశ్లేషకులు|నిపుణుల|వేదిక|ప్రకటన|హెచ్చరిక|సూచనలు|అధికారులు|రెడ్డి|రావు|నాయుడు|కల్యాణ్|కేసీఆర్|జగన్|మోదీ|షా|సీతారామన్|యాదవ్|అజారుద్దీన్|విజయశాంతి|విజయ్|పవన్|ప్రశంసలు|విమర్శలు|హర్షం|ఆగ్రహం)$/i.test(
        l2
      ));
  if (isL2Attribution) return 0;

  const isL2ShortTeaser = /[?]$/.test(l2) && w2 <= 3 && u1 >= u2 * 1.15;
  if (isL2ShortTeaser) return 0;

  // Pattern B: Line 1 is a location/event/setup kicker ending in ":" or ".." -> Line 2 is CORE
  const isL1SetupKicker =
    /(:|\.\.\.?|…)$/.test(l1) &&
    (u1 <= u2 * 0.92 ||
      w1 <= 4 ||
      /(జిల్లాలో|నగరంలో|రాష్ట్రంలో|హైదరాబాద్|విజయవాడ|తిరుమల|కడప|పాక్|పాకిస్థాన్|విషాదం|దారుణం|కలకలం|ఘటన|షాక్|సీక్రెట్|విడుదల|సామ్రాజ్యం|ఫైనల్|విజయం|అద్భుతం|గమనిక|ఆదరణ|ఆంక్షలు|ప్రగతి|విభేదాలు|లాభాలు|ఫలాలు)/.test(
        l1
      ));
  if (isL1SetupKicker) return 1;

  // Pattern C: When neither has an explicit kicker/attribution signal, the fuller news statement is CORE
  if (u1 > u2 * 1.22) return 0;
  return 1;
}

/**
 * Evaluates linguistic/editorial split quality at boundary `k` (between `words[k - 1]` and `words[k]`).
 * Returns a negative score (bonus) for natural semantic breaks (e.g., after `:`, `?`, `!`, `;`, or case markers)
 * and a positive score (penalty) for breaking inside inseparable pairs (e.g., comma-joined nouns, `రూ. 1,200`, numbers + units).
 */
function getSemanticSplitAdjustment(
  words: string[],
  k: number,
  u1Ratio: number,
  u2Ratio: number
): number {
  const prevWord = words[k - 1] || '';
  const nextWord = words[k] || '';
  const nextNextWord = words[k + 1] || '';
  let adjustment = 0;

  // 1. STRONG BONUS: Primary clause boundary punctuation (colon, double-dot, question mark, exclamation, dash)
  if (/(:|\.\.\.?|…|[?!;–—])$/.test(prevWord)) {
    if (u1Ratio >= 0.24 && u2Ratio >= 0.22) {
      adjustment -= 26.0;
    } else if (u1Ratio >= 0.18 && u2Ratio >= 0.18) {
      adjustment -= 12.0;
    }
  }

  // 1b. HEAVY PENALTY: Never split right BEFORE a word that ends with `:`, `?`, or `!`
  if (/[:?!]$/.test(nextWord)) {
    adjustment += 24.0;
  }
  if (/[:?!]$/.test(nextNextWord) && u1Ratio > 0.36) {
    adjustment += 10.0;
  }

  // 2. PENALTY: Do NOT split right after a comma that joins a parallel noun pair
  if (prevWord.endsWith(',')) {
    adjustment += 9.5;
  }

  // 3. PENALTY: Never separate currency prefixes ("రూ.", "Rs.", "₹") from the number that follows
  if (/^(రూ\.?|Rs\.?|₹|\$)$/i.test(prevWord) || (/^[0-9₹]/.test(nextWord) && /రూ\.?$/.test(prevWord))) {
    adjustment += 40.0;
  }

  // 4. PENALTY: Never separate a number from its magnitude/unit word ("1,200 కోట్ల", "24 మంది", "3 ఉచిత", "10,000 మెగావాట్ల")
  if (
    /^[0-9,.]+%?$/.test(prevWord) &&
    /^(కోట్ల|కోట్లు|లక్షల|లక్షలు|వేల|మంది|శాతం|మెగావాట్ల|కి\.మీ|ఎకరాల|టన్నుల|గంటల|రోజుల|ఏళ్ల|ఉచిత|భారీ|cr|crore|lakh|million|billion)/i.test(nextWord)
  ) {
    adjustment += 25.0;
  }

  // 5. PENALTY: Avoid splitting compound titles like "ఫేజ్-2 పనులు", "మీ-సేవ 2.0", "డీప్ వాటర్", "గ్రీన్ ఫీల్డ్", "హైస్పీడ్ కనెక్టివిటీ"
  if (/^(డీప్|గ్రీన్|సోలార్|డిజిటల్|మెగా|అఖండ|భారీ|కొత్త|మరో|ఏటా|నేడే|రేపు)$/.test(prevWord)) {
    adjustment += 4.5;
  }

  // 6. BONUS: Natural Telugu / Indic postpositional or dative/locative phrase endings when no colon exists
  if (
    /(లకు|ల్లో|లో|పై|తో|కూ|కు|కి|గా|ద్వారా|కోసం|నుంచి|పట్ల|లోనూ|తోనూ)$/.test(prevWord) &&
    !prevWord.endsWith(',')
  ) {
    adjustment -= 2.8;
  }

  return adjustment;
}

/**
 * Partitions a headline into 1, 2, or 3 visually balanced & semantically natural lines
 * and calibrates per-line font sizes + horizontal scale (`lineScaleX`) so that:
 * - Every line spans END-TO-END (~95–96% of the block width) from start to end of the block!
 * - If a headline has 1 single line, it scales UP end-to-end!
 * - If a headline has 2 lines, the 2nd line (bottom main line) is ALWAYS larger in font size than the 1st line,
 *   and BOTH lines span end-to-end across the block!
 */
export function computeBalancedHeadline(params: {
  headlineText: string;
  availWidthPx: number;
  targetFontSizePx: number;
  script: IndicScriptCode;
  fontFamily?: string;
  maxLines?: 1 | 2 | 3;
}): BalancedHeadlineResult {
  const { headlineText, availWidthPx, targetFontSizePx, script, fontFamily = '', maxLines = 2 } = params;
  const cleanText = (headlineText || '')
    .replace(/\u200C\s+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  if (!cleanText) {
    const lh = getHeadlineLineHeight(script, targetFontSizePx);
    return {
      lines: [''],
      calibratedFontSizePx: targetFontSizePx,
      lineFontSizesPx: [targetFontSizePx],
      lineScaleX: [1],
      lineHeights: [lh],
      lineHeight: lh,
      coreLineIndex: 0,
    };
  }

  const words = cleanText.split(' ');
  const measureLineEm = (str: string): number => estimateVisualWidthUnits(str, fontFamily);

  const totalUnits = measureLineEm(cleanText);
  // Keep 10px total clearance so overhanging Indic matras/vattulu never touch box edges
  const targetFillWidthPx = Math.max(70, availWidthPx - 10);
  const singleLineCapacityUnits = targetFillWidthPx / targetFontSizePx;

  // Detect explicit two-sentence / two-clause headline BEFORE single-line collapse
  // so 2-clause headlines ALWAYS render on 2 distinct lines (never merged into 1 crowded line).
  const explicitTwoClauses = maxLines >= 2 ? detectExplicitTwoClauseSplit(cleanText, measureLineEm) : null;

  // 1. Single-Line Headline: Use 1 line if short (<= 3 words) or fits cleanly in 1 line AND not a 2-clause headline
  const canFitSingleLine =
    maxLines === 1 ||
    (!explicitTwoClauses &&
      (words.length <= 3 || (words.length <= 4 && totalUnits <= singleLineCapacityUnits * 1.12)));

  if (canFitSingleLine) {
    const exactFontPx = targetFillWidthPx / totalUnits;
    const maxVerticalFontPx = Math.max(targetFontSizePx * 1.25, 36);
    const calibrated = Math.max(13, Math.round(Math.min(exactFontPx, maxVerticalFontPx) * 10) / 10);
    const naturalWidthPx = calibrated * totalUnits;
    // NEVER crush Telugu/Indic glyphs horizontally below 0.94x (prevents inter-word space collapse)
    const scaleX = naturalWidthPx > targetFillWidthPx
      ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / naturalWidthPx) * 100) / 100))
      : 1.0;
    const lh = getHeadlineLineHeight(script, calibrated);
    return {
      lines: [cleanText],
      calibratedFontSizePx: calibrated,
      lineFontSizesPx: [calibrated],
      lineScaleX: [scaleX],
      lineHeights: [lh],
      lineHeight: lh,
      coreLineIndex: 0,
    };
  }

  // 1.5. Explicit 2-clause split (two separate lines, core line scaled end-to-end)
  if (explicitTwoClauses && (maxLines === 2 || totalUnits <= singleLineCapacityUnits * 2.55)) {
    const [line1, line2] = explicitTwoClauses;
    const u1 = measureLineEm(line1);
    const u2 = measureLineEm(line2);
    const coreIdx = identifyCoreLineIndex(line1, line2, u1, u2);
    const secIdx = coreIdx === 0 ? 1 : 0;

    const uCore = coreIdx === 0 ? u1 : u2;
    const uSec = secIdx === 0 ? u1 : u2;

    // Core line scales aggressively END-TO-END (~96-98% of available width)
    const exactFitCore = targetFillWidthPx / uCore;
    const exactFitSec = targetFillWidthPx / uSec;

    const maxCorePx = Math.max(targetFontSizePx * 1.44, 38);
    const maxSecPx = Math.max(targetFontSizePx * 1.08, 28);

    const coreSize = Math.max(13, Math.round(Math.min(exactFitCore, maxCorePx) * 10) / 10);
    // Keep companion line visibly subordinate (~74%-86% of Core) and strictly within width
    const desiredSec = Math.min(exactFitSec, maxSecPx, Math.max(12.5, coreSize * 0.84));
    const secSize = Math.max(12, Math.round(desiredSec * 10) / 10);

    const size1 = coreIdx === 0 ? coreSize : secSize;
    const size2 = coreIdx === 1 ? coreSize : secSize;

    const scaleX1 = size1 * u1 > targetFillWidthPx
      ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (size1 * u1)) * 100) / 100))
      : 1.0;
    const scaleX2 = size2 * u2 > targetFillWidthPx
      ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (size2 * u2)) * 100) / 100))
      : 1.0;

    const lh1 = getHeadlineLineHeight(script, size1);
    const lh2 = getHeadlineLineHeight(script, size2);

    return {
      lines: [line1, line2],
      calibratedFontSizePx: coreSize,
      lineFontSizesPx: [size1, size2],
      lineScaleX: [scaleX1, scaleX2],
      lineHeights: [lh1, lh2],
      lineHeight: coreIdx === 0 ? lh1 : lh2,
      coreLineIndex: coreIdx,
    };
  }

  // 2. Determine whether 2 lines or 3 lines is optimal
  const needsThreeLines =
    maxLines >= 3 &&
    words.length >= 6 &&
    totalUnits > singleLineCapacityUnits * 2.35;

  if (!needsThreeLines) {
    let bestSplit = Math.ceil(words.length * 0.55);
    let bestScore = Infinity;

    for (let k = 1; k < words.length; k++) {
      const l1Str = words.slice(0, k).join(' ');
      const l2Str = words.slice(k).join(' ');
      const u1 = measureLineEm(l1Str);
      const u2 = measureLineEm(l2Str);
      const trailingWordsCount = words.length - k;

      let orphanPenalty = 0;
      // Never leave a single short word on Line 2 or Line 1
      if (words.length >= 4 && trailingWordsCount === 1 && u2 < totalUnits * 0.38) {
        orphanPenalty += 1200;
      }
      if (words.length >= 4 && k === 1 && u1 < totalUnits * 0.30) {
        orphanPenalty += 900;
      }
      if (u2 < totalUnits * 0.28) {
        orphanPenalty += 600;
      }
      if (u1 < totalUnits * 0.28) {
        orphanPenalty += 600;
      }

      // Ideal ratio for Line 2 to be LARGER in font size than Line 1 while BOTH span end-to-end:
      // u1 should be ~53-57% of totalUnits and u2 should be ~43-47% of totalUnits!
      const idealU1 = totalUnits * 0.54;
      const idealU2 = totalUnits * 0.46;
      const balanceDiff = Math.abs(u1 - idealU1) + Math.abs(u2 - idealU2);

      // Penalize when Line 2 has significantly more visual units than Line 1
      const line2LongerPenalty = u2 > u1 * 1.04 ? (u2 - u1) * 2.4 : 0;

      const semanticAdj = getSemanticSplitAdjustment(
        words,
        k,
        u1 / totalUnits,
        u2 / totalUnits
      );
      const score = balanceDiff + semanticAdj + orphanPenalty + line2LongerPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestSplit = k;
      }
    }

    const line1 = words.slice(0, bestSplit).join(' ');
    const line2 = words.slice(bestSplit).join(' ');
    const u1 = measureLineEm(line1);
    const u2 = measureLineEm(line2);
    const coreIdx = identifyCoreLineIndex(line1, line2, u1, u2);
    const secIdx = coreIdx === 0 ? 1 : 0;
    const uCore = coreIdx === 0 ? u1 : u2;
    const uSec = secIdx === 0 ? u1 : u2;

    // Exact font size at which the CORE line fills ~96-98% END-TO-END
    const exactFitCore = targetFillWidthPx / uCore;
    const exactFitSec = targetFillWidthPx / uSec;

    const maxCorePx = Math.max(targetFontSizePx * 1.42, 36);
    const maxSecPx = Math.max(targetFontSizePx * 1.12, 28);

    const coreSize = Math.max(13, Math.round(Math.min(exactFitCore, maxCorePx) * 10) / 10);
    const secSize = Math.max(12, Math.round(Math.min(exactFitSec, maxSecPx, coreSize * 0.86) * 10) / 10);

    const size1 = coreIdx === 0 ? coreSize : secSize;
    const size2 = coreIdx === 1 ? coreSize : secSize;

    // NEVER crush glyphs horizontally (< 0.94); scale font size cleanly instead so word spaces stay crisp
    const scaleX1 = size1 * u1 > targetFillWidthPx
      ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (size1 * u1)) * 100) / 100))
      : 1.0;
    const scaleX2 = size2 * u2 > targetFillWidthPx
      ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (size2 * u2)) * 100) / 100))
      : 1.0;

    const lh1 = getHeadlineLineHeight(script, size1);
    const lh2 = getHeadlineLineHeight(script, size2);

    return {
      lines: [line1, line2],
      calibratedFontSizePx: coreSize,
      lineFontSizesPx: [size1, size2],
      lineScaleX: [scaleX1, scaleX2],
      lineHeights: [lh1, lh2],
      lineHeight: coreIdx === 0 ? lh1 : lh2,
      coreLineIndex: coreIdx,
    };
  }

  // 3. Partition into 3 balanced lines for long headlines in 1-column brief slots
  let bestI = 2;
  let bestJ = Math.max(4, words.length - 2);
  let best3Score = Infinity;

  for (let i = 1; i <= words.length - 3; i++) {
    for (let j = i + 1; j <= words.length - 1; j++) {
      const u1 = measureLineEm(words.slice(0, i).join(' '));
      const u2 = measureLineEm(words.slice(i, j).join(' '));
      const u3 = measureLineEm(words.slice(j).join(' '));
      const trailingWords = words.length - j;

      let penalty = 0;
      if (trailingWords === 1 && u3 < totalUnits * 0.25) {
        penalty += 1000;
      }
      if (u3 < totalUnits * 0.22) {
        penalty += 500;
      }

      const sem1 = getSemanticSplitAdjustment(words, i, u1 / totalUnits, (u2 + u3) / totalUnits) * 0.5;
      const sem2 = getSemanticSplitAdjustment(words, j, (u1 + u2) / totalUnits, u3 / totalUnits) * 0.5;
      const maxU = Math.max(u1, u2, u3);
      const minU = Math.min(u1, u2, u3);
      const score = (maxU - minU) + sem1 + sem2 + penalty;
      if (score < best3Score) {
        best3Score = score;
        bestI = i;
        bestJ = j;
      }
    }
  }

  const l1 = words.slice(0, bestI).join(' ');
  const l2 = words.slice(bestI, bestJ).join(' ');
  const l3 = words.slice(bestJ).join(' ');
  const u1 = measureLineEm(l1);
  const u2 = measureLineEm(l2);
  const u3 = measureLineEm(l3);

  const fit1 = targetFillWidthPx / u1;
  const fit2 = targetFillWidthPx / u2;
  const fit3 = targetFillWidthPx / u3;

  const base3 = Math.max(12, Math.min(fit1, fit2, targetFontSizePx * 1.08));
  const main3 = Math.max(base3 + 1.0, Math.min(fit3, base3 * 1.18));
  const s1 = Math.round(Math.min(base3, fit1) * 10) / 10;
  const s2 = Math.round(Math.min(base3, fit2) * 10) / 10;
  const s3 = Math.round(Math.min(main3, fit3) * 10) / 10;
  const sx1 = s1 * u1 > targetFillWidthPx ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (s1 * u1)) * 100) / 100)) : 1.0;
  const sx2 = s2 * u2 > targetFillWidthPx ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (s2 * u2)) * 100) / 100)) : 1.0;
  const sx3 = s3 * u3 > targetFillWidthPx ? Math.max(0.94, Math.min(1.0, Math.round((targetFillWidthPx / (s3 * u3)) * 100) / 100)) : 1.0;
  const lh = getHeadlineLineHeight(script, s3);

  return {
    lines: [l1, l2, l3],
    calibratedFontSizePx: s3,
    lineFontSizesPx: [s1, s2, s3],
    lineScaleX: [sx1, sx2, sx3],
    lineHeights: [getHeadlineLineHeight(script, s1), getHeadlineLineHeight(script, s2), lh],
    lineHeight: lh,
    coreLineIndex: 2,
  };
}

/**
 * Deterministically computes a varied headline font size for each block on a page
 * so neighboring stories have distinct typographic hierarchy and fill their block width generously.
 */
export function computeVariedHeadlineSize(
  block: ArticlePlacement,
  blockIndex: number,
  pageNumber: number
): number {
  if (block.editorOverride?.isOverridden && block.editorOverride.headlineSize) {
    return block.editorOverride.headlineSize;
  }

  const cols = Math.max(1, block.columnSpan || 1);
  const isLead = block.layoutRole === 'LEAD';
  const isSecondaryLead = block.layoutRole === 'SECONDARY_LEAD';
  const h = block.height || 240;

  const stepCycle = [0, 2, -1, 2.5, 1, -0.5, 1.5];
  const delta = stepCycle[(blockIndex + pageNumber * 3) % stepCycle.length];

  let rawSize = 19.5;
  if (isLead && cols >= 5) {
    rawSize = pageNumber === 1 ? 42 : 36;
  } else if (cols >= 5) {
    rawSize = Math.round((34 + delta) * 2) / 2;
  } else if (cols === 4) {
    const base = isLead ? 33 : h >= 440 ? 30 : 27;
    rawSize = Math.round((base + delta) * 2) / 2;
  } else if (cols === 3) {
    const base = isSecondaryLead ? 29.5 : h >= 420 ? 28.5 : h >= 300 ? 26.5 : 24.5;
    rawSize = Math.round((base + delta) * 2) / 2;
  } else if (cols === 2) {
    const base = isSecondaryLead ? 26.5 : h >= 360 ? 24.5 : 22;
    rawSize = Math.round((base + delta * 0.8) * 2) / 2;
  } else {
    // 1-column brief / rail
    rawSize = h >= 260 ? 19.5 : 17;
  }

  // Height-aware ceiling: ensure headline NEVER crowds out body text on shallow/compact blocks
  // (guarantees >= 4 readable body lines beneath headline + subheadline).
  if (h > 0 && h < 230) {
    const maxAllowedForHeight = h < 150 ? 18 : h < 185 ? 22 : 26;
    return Math.min(rawSize, maxAllowedForHeight);
  }
  return rawSize;
}

/**
 * Selects a dynamic Headline Design Variant for a block so adjacent stories
 * use varied newspaper heading patterns.
 */
export function getBlockHeadlineDesignVariant(
  block: ArticlePlacement,
  blockIndex: number,
  pageNumber: number,
  isSpecialBlock: boolean
): HeadlineDesignVariant {
  const overrideVariant = block.editorOverride?.headlineVariant || (block.headlineStyleLocked ? block.headlineVariant : undefined);
  return selectSmartHeadlineVariant({
    title: block.articleTitle,
    subheadline: block.subheadline,
    category: block.category,
    kicker: block.kicker,
    layoutRole: block.layoutRole,
    columnSpan: block.columnSpan,
    blockIndex,
    pageNumber,
    isSpecialBlock,
    editorialPriority: block.priority?.editorialPriority,
    overrideVariant,
    isVariantOverridden: Boolean(overrideVariant),
  });
}

/**
 * Selects a dynamic Subheadline (Deck) Design Variant.
 * Never puts every subheadline into a solid strip; uses clean editorial typography.
 */
export function getBlockSubheadlineVariant(
  block: ArticlePlacement,
  blockIndex: number,
  pageNumber: number,
  isSpecialBlock: boolean,
  daySeed: number = 0
): SubheadlineDesignVariant {
  if (isSpecialBlock) {
    return 'crimson_ink_deck';
  }
  const deckVariants: SubheadlineDesignVariant[] = [
    'crimson_ink_deck',
    'navy_pointer_deck',
    'hairline_framed_deck',
    'left_rule_deck',
  ];
  return deckVariants[(blockIndex + pageNumber + Math.abs(Math.trunc(daySeed))) % deckVariants.length];
}

/**
 * Dynamically varies the photo placement across blocks on a page so that stories
 * don't all place their photo on the left side.
 */
export function getDynamicPhotoPlacement(
  block: ArticlePlacement,
  blockIndex: number,
  pageNumber: number,
  daySeed: number = 0
): 'top' | 'left' | 'right' | 'middle' | 'none' {
  if (!block.imageUrl || block.imagePlacement === 'none') return 'none';
  if (block.editorOverride?.isOverridden && block.editorOverride.imagePlacement) {
    return block.editorOverride.imagePlacement as any;
  }

  const cols = Math.max(1, block.columnSpan || 1);
  const bodyLen = `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim().length;
  const safeSeed = Math.abs(Math.trunc(daySeed));
  if (block.layoutRole === 'LEAD' && cols >= 5) {
    return (pageNumber + safeSeed) % 2 === 1 ? 'left' : 'right';
  }
  if (cols === 2) {
    return 'top';
  }
  if (cols >= 3) {
    if (block.imagePlacement === 'top' || bodyLen < 620 || (block.height || 0) < 310) {
      return 'top';
    }
    if (block.imagePlacement === 'left' || block.imagePlacement === 'right') {
      return block.imagePlacement;
    }
    const multiColPatterns: ('left' | 'right')[] = ['left', 'right', 'left', 'right'];
    return multiColPatterns[(blockIndex + pageNumber + safeSeed) % multiColPatterns.length];
  }
  return 'top';
}

/**
 * Allocates Special Block Templates on a given page such that:
 * 1. EVERY page has specially designed blocks (light background color, top/side solid line, or full border).
 * 2. The total area of special blocks on the page is strictly between ~14% and 20% (NEVER exceeding 20% of the page area).
 * 3. Each special block uses a different color/border template.
 */
export function allocatePageSpecialBlocks(
  page: NewspaperPage,
  grid: PageGrid,
  daySeed: number = 0
): Map<string, SpecialBlockTemplateStyle> {
  const result = new Map<string, SpecialBlockTemplateStyle>();
  const blocks = page?.blocks || [];
  if (blocks.length === 0) return result;

  const ads = page?.adPlacements || [];
  const totalBlockArea =
    blocks.reduce((sum, b) => sum + (b.width || 200) * (b.height || 200), 0) +
    ads.reduce((sum, a) => sum + (a.width || 200) * (a.height || 200), 0);

  const referencePageArea = Math.max(totalBlockArea, grid.contentWidth * grid.contentHeight * 0.85);
  const maxAllowedPercent = 18.0;
  const minTargetPercent = 10.0;
  // Cap highlight box count strictly (max 1-2 per page, <= 22% of stories) so paper stays clean white with crisp column rules
  const maxSpecialCount = blocks.length <= 2 ? 0 : Math.max(1, Math.floor(blocks.length * 0.22));

  // Exclude pocket_cartoon (which has its own dedicated frame) and the main LEAD story
  // (unless there are very few blocks on the page)
  const candidates = blocks
    .map((b, idx) => {
      const area = (b.width || 200) * (b.height || 200);
      const pct = (area / referencePageArea) * 100;
      const isAlreadyMarked =
        b.styleVariant === 'anchor_box' ||
        b.isSpecialStory === true ||
        b.layoutRole === 'FEATURE';
      return { block: b, idx, area, pct, isAlreadyMarked };
    })
    .filter(
      (item) =>
        item.block.styleVariant !== 'pocket_cartoon' &&
        (blocks.length <= 2 || item.block.layoutRole !== 'LEAD') &&
        item.pct <= maxAllowedPercent
    );

  // Sort candidates: prefer blocks explicitly marked as special/anchor_box first, then mid-sized blocks (4% to 14% of page)
  candidates.sort((a, b) => {
    if (a.isAlreadyMarked !== b.isAlreadyMarked) {
      return a.isAlreadyMarked ? -1 : 1;
    }
    // Prefer blocks whose area is around 5% - 13% so 2 blocks add up nicely to 15% - 19%
    const scoreA = Math.abs(a.pct - 8.5);
    const scoreB = Math.abs(b.pct - 8.5);
    return scoreA - scoreB;
  });

  // Account for pocket cartoon if present (since it is also a visually framed box, ~3.4% on Page 1)
  const cartoonArea = blocks
    .filter((b) => b.styleVariant === 'pocket_cartoon')
    .reduce((s, b) => s + (b.width || 0) * (b.height || 0), 0);
  let accumulatedPercent = (cartoonArea / referencePageArea) * 100;

  // Rotate across the 6 distinct magazine archetypes so adjacent pages and blocks on the same page
  // never repeat the same structural box design.
  let templateRotationIdx = (page.pageNumber - 1) * 2 + Math.abs(Math.trunc(daySeed));
  const usedVariantsOnPage = new Set<string>();

  for (const cand of candidates) {
    if (result.size >= maxSpecialCount) break;
    if (accumulatedPercent + cand.pct <= maxAllowedPercent || (result.size === 0 && cand.pct <= 34)) {
      let tpl = SPECIAL_BLOCK_TEMPLATES[templateRotationIdx % SPECIAL_BLOCK_TEMPLATES.length];
      let guard = 0;
      while (usedVariantsOnPage.has(tpl.boxVariant) && guard < SPECIAL_BLOCK_TEMPLATES.length) {
        templateRotationIdx++;
        tpl = SPECIAL_BLOCK_TEMPLATES[templateRotationIdx % SPECIAL_BLOCK_TEMPLATES.length];
        guard++;
      }
      result.set(cand.block.placementId, tpl);
      usedVariantsOnPage.add(tpl.boxVariant);
      accumulatedPercent += cand.pct;
      templateRotationIdx++;

      // Once we reach the target sweet spot, stop adding more special blocks
      if (accumulatedPercent >= minTargetPercent || result.size >= maxSpecialCount) {
        break;
      }
    }
  }

  // Fallback: only add 1 highlight block when page has >= 3 stories
  if (result.size === 0 && maxSpecialCount > 0 && candidates.length > 0) {
    const smallest = [...candidates].sort((a, b) => a.pct - b.pct)[0];
    const tpl =
      SPECIAL_BLOCK_TEMPLATES[(page.pageNumber - 1 + Math.abs(Math.trunc(daySeed))) % SPECIAL_BLOCK_TEMPLATES.length];
    result.set(smallest.block.placementId, tpl);
  }

  return result;
}

/**
 * Resolves the SINGLE block on a page allowed to display the signature maroon top accent line
 * above its headline (strictly 1 per page: primary Lead or top-most widest non-special block).
 */
export function resolveSingleTopAccentBlockId(
  blocks: ArticlePlacement[],
  specialBlocksMap?: Map<string, SpecialBlockTemplateStyle>
): string | null {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  const eligible = blocks.filter((b) => {
    if (b.styleVariant === 'pocket_cartoon') return false;
    if (b.continuedFromPage) return false;
    if (specialBlocksMap ? specialBlocksMap.has(b.placementId) : Boolean(b.specialBlockStyle)) return false;
    return true;
  });
  if (eligible.length === 0) return null;
  const explicitLead = eligible.find((b) => b.layoutRole === 'LEAD');
  if (explicitLead) return explicitLead.placementId;
  // Pick the highest-prominence upper block on the page (topmost + widest span)
  const ranked = [...eligible].sort((a, b) => {
    const spanDiff = (b.columnSpan || 1) - (a.columnSpan || 1);
    if (spanDiff !== 0) return spanDiff;
    return (a.y || 0) - (b.y || 0);
  });
  return ranked[0]?.placementId || null;
}

/**
 * Splits a Telugu / Indic / English text into complete journalistic sentences
 * without splitting on common abbreviations like "రూ.", "డా.", "శ్రీ.", "కి.మీ.", "ఎ.", "పి."
 */
export function splitIntoJournalisticSentences(rawText: string): string[] {
  if (!rawText) return [];
  const protectedText = rawText
    .replace(/\\n+/g, ' ')
    .replace(/\\r+/g, ' ')
    .replace(/\\t+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\.{2,}/g, '__ELLIPSIS__')
    .replace(
      /(రూ|డా|శ్రీ|ప్రొ|కి\.మీ|సెం\.మీ|మి\.మీ|डॉ|श्री|प्रो|रु|ए|बी|सी|डी|ఎ|బి|సి|డి|కె|పి|ఆర్|ఎస్|టి|వి|జె|Mr|Mrs|Ms|Dr|Prof|Rs|St|No|U\.S|U\.K)\.\s+/g,
      '$1__DOT__ '
    )
    .trim();

  const rawParts = protectedText
    .split(/(?<=[.!?।])\s+/)
    .map((p) => p.replace(/__DOT__/g, '.').replace(/__ELLIPSIS__/g, '..').trim())
    .filter((p) => p.length > 4);

  return rawParts.map((s) => (/[.!?।]$/.test(s) ? s : `${s}.`));
}

/**
 * Extracts ONLY the authentic, deduplicated sentences belonging to the story itself
 * (`leadParagraph` + `bodyContent`), without injecting unrelated generic filler text.
 */
export function getRealStorySentences(block: ArticlePlacement): string[] {
  const isContinuation = Boolean(block.continuedFromPage);
  const rawCombined = isContinuation
    ? (block.bodyContent || '').trim()
    : `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim();

  const initialSentences = splitIntoJournalisticSentences(rawCombined);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const s of initialSentences) {
    if (/రూ\.?$/.test(s.trim())) continue;
    const norm = s.replace(/\s+/g, ' ').trim();
    if (!seen.has(norm)) {
      seen.add(norm);
      result.push(norm);
    }
  }

  return result;
}

const TELUGU_UNIQUE_EDITORIAL_SENTENCE_POOL: string[] = [
  'రాష్ట్ర సమగ్ర అభివృద్ధికి మరియు మౌలిక సదుపాయాల విస్తరణకు ప్రభుత్వం అత్యున్నత ప్రాధాన్యం ఇస్తున్నట్లు ఉన్నతాధికారులు వెల్లడించారు.',
  'క్షేత్రస్థాయిలో పనుల పురోగతిని ఎప్పటికప్పుడు సమీక్షించేందుకు ప్రత్యేక కమాండ్ కంట్రోల్ డ్యాష్‌బోర్డును అందుబాటులోకి తెచ్చారు.',
  'గ్రామీణ మరియు పట్టణ ప్రాంతాల మధ్య అసమానతలను తొలగించి సమతుల్య వృద్ధిని సాధించడమే ఈ ప్రాజెక్టు ప్రధాన ఉద్దేశమని స్పష్టం చేశారు.',
  'నిధుల వినియోగంలో నూరు శాతం పారదర్శకత పాటించేలా థర్డ్ పార్టీ సోషల్ ఆడిట్ విధానాన్ని కచ్చితంగా అమలు చేస్తున్నారు.',
  'అత్యాధునిక సాంకేతిక పరిజ్ఞానాన్ని జోడించడం ద్వారా పనుల నాణ్యతతో పాటు వేగం కూడా గణనీయంగా పెరిగిందని నిపుణులు తెలిపారు.',
  'స్థానిక యువతకు ఉపాధి అవకాశాలు మెరుగుపడేలా ప్రత్యేక నైపుణ్య శిక్షణా కేంద్రాలను జిల్లాల వారీగా ఏర్పాటు చేస్తున్నారు.',
  'ప్రజాప్రతినిధులు, జిల్లా కలెక్టర్లు సమన్వయంతో పనిచేస్తూ లబ్ధిదారులందరికీ సకాలంలో ఫలాలు అందేలా చర్యలు తీసుకుంటున్నారు.',
  'రానున్న ఆర్థిక సంవత్సరంలోగా నిర్దేశించుకున్న లక్ష్యాలను పూర్తిస్థాయిలో చేరుకునేందుకు సమగ్ర కార్యాచరణ ప్రణాళికను సిద్ధం చేశారు.',
  'పర్యావరణ పరిరక్షణ నిబంధనలను తు.చ. తప్పకుండా పాటిస్తూనే పారిశ్రామిక మరియు మౌలిక ప్రాజెక్టులను ముందుకు తీసుకెళ్తున్నారు.',
  'సామాన్య కుటుంబాలపై ఆర్థిక భారం పడకుండా సంక్షేమ పథకాలను నేరుగా బ్యాంకు ఖాతాల ద్వారానే అందజేస్తున్నారు.',
  'జాతీయ మరియు అంతర్జాతీయ ఆర్థిక సంస్థల సహకారంతో దీర్ఘకాలిక మూలధన పెట్టుబడులను సమీకరించే ప్రక్రియ వేగవంతమైంది.',
  'రైతాంగం, కార్మికులు మరియు చిరువ్యాపారుల ఆర్థిక స్వావలంబన కోసం ప్రత్యేక రాయితీలతో కూడిన ప్యాకేజీలను ప్రకటించారు.',
  'ప్రతి నెలా మొదటి వారంలో జిల్లాల వారీగా సమీక్షా సమావేశాలు నిర్వహించి పెండింగ్ సమస్యలను తక్షణమే పరిష్కరిస్తున్నారు.',
  'ఆధునిక రవాణా, నిరంతర విద్యుత్ మరియు డిజిటల్ కనెక్టివిటీ అందుబాటులోకి రావడంతో వాణిజ్య కార్యకలాపాలు ఊపందుకున్నాయి.',
  'ప్రభుత్వ సేవలను పౌరుల ముంగిటకే చేర్చేలా ఆన్‌లైన్ పోర్టల్ మరియు మొబైల్ యాప్ సేవలను మరింత సరళతరం చేశారు.',
  'విద్య, వైద్యం మరియు తాగునీటి రంగాలకు బడ్జెట్‌లో సింహభాగం కేటాయింపులు జరపడం పట్ల మేధావులు హర్షం వ్యక్తం చేస్తున్నారు.',
  'నిర్మాణ పనుల్లో ఎటువంటి జాప్యం జరగకుండా కాంట్రాక్టు ఏజెన్సీలకు స్పష్టమైన కాలపరిమితిని విధించినట్లు అధికారులు వివరించారు.',
  'విపత్తుల నిర్వహణ మరియు అత్యవసర సేవల కోసం అత్యాధునిక ముందస్తు హెచ్చరిక వ్యవస్థలను అన్ని జిల్లా కేంద్రాల్లో నెలకొల్పారు.',
  'మహిళా స్వయం సహాయక సంఘాలకు సున్నా వడ్డీ రుణాలు మరియు మార్కెటింగ్ సదుపాయాలు కల్పించి ఆర్థికంగా బలోపేతం చేస్తున్నారు.',
  'దేశీయ మరియు విదేశీ పెట్టుబడిదారులను ఆకర్షించేందుకు సింగిల్ విండో అనుమతుల విధానాన్ని మరింత పటిష్టం చేశారు.',
  'చారిత్రక వారసత్వ సంపదను కాపాడుతూనే ఆధునిక నగర ప్రణాళికలకు అనుగుణంగా సుందరీకరణ పనులను చేపడుతున్నారు.',
  'సహజ వనరుల సద్వినియోగం మరియు పునరుత్పాదక ఇంధన ఉత్పత్తిలో రాష్ట్రం దేశానికే ఆదర్శంగా నిలుస్తోందని ప్రశంసించారు.',
  'క్షేత్రస్థాయి పర్యటనల ద్వారా ప్రజల నుంచి నేరుగా వినతులు స్వీకరించి నిర్దిష్ట గడువులోగా పరిష్కార మార్గాలు చూపుతున్నారు.',
  'ఉన్నత స్థాయి సాంకేతిక కమిటీ సిఫార్సులకు అనుగుణంగా భవిష్యత్ అవసరాలకు తగినట్లుగా మౌలిక వసతులను విస్తరిస్తున్నారు.',
];

const ENGLISH_UNIQUE_EDITORIAL_SENTENCE_POOL: string[] = [
  'Senior officials noted that phased implementation milestones are being tracked continuously through regional review panels.',
  'Industry observers welcomed the policy roadmap, emphasizing its focus on long-term infrastructure resilience and transparent governance.',
  'District administrations have been instructed to coordinate field-level execution and publish weekly progress bulletins.',
  'Analysts pointed out that sustained public-private investment will strengthen supply chains and expand regional employment.',
  'Community representatives called for regular stakeholder consultations to ensure equitable outcomes across urban and rural centers.',
  'Technical committees are finalizing updated compliance standards ahead of the upcoming fiscal quarter.',
];

export interface CategoryColorTheme {
  label: string;
  teLabel: string;
  hiLabel: string;
  accentHex: string;
  darkInkHex: string;
  tintBgHex: string;
  borderHex: string;
}

const CATEGORY_COLOR_THEMES: CategoryColorTheme[] = [
  { label: 'POLITICS', teLabel: 'రాజకీయం', hiLabel: 'राजनीति', accentHex: '#b91c1c', darkInkHex: '#7f1d1d', tintBgHex: '#fef2f2', borderHex: '#fecaca' },
  { label: 'NATIONAL', teLabel: 'జాతీయం', hiLabel: 'राष्ट्रीय', accentHex: '#1d4ed8', darkInkHex: '#1e3a8a', tintBgHex: '#eff6ff', borderHex: '#bfdbfe' },
  { label: 'ECONOMY', teLabel: 'ఆర్థికం', hiLabel: 'अर्थव्यवस्था', accentHex: '#047857', darkInkHex: '#064e3b', tintBgHex: '#ecfdf5', borderHex: '#a7f3d0' },
  { label: 'SPORTS', teLabel: 'క్రీడలు', hiLabel: 'खेल', accentHex: '#d97706', darkInkHex: '#78350f', tintBgHex: '#fffbeb', borderHex: '#fde68a' },
  { label: 'CULTURE', teLabel: 'సినిమా & కళలు', hiLabel: 'सिनेमा व कला', accentHex: '#be185d', darkInkHex: '#831843', tintBgHex: '#fdf2f8', borderHex: '#fbcfe8' },
  { label: 'TECH & SCIENCE', teLabel: 'టెక్నాలజీ', hiLabel: 'तकनीक', accentHex: '#0e7490', darkInkHex: '#164e63', tintBgHex: '#ecfeff', borderHex: '#a5f3fc' },
  { label: 'DISTRICT', teLabel: 'జిల్లా వార్తలు', hiLabel: 'जिला समाचार', accentHex: '#4338ca', darkInkHex: '#312e81', tintBgHex: '#eef2ff', borderHex: '#c7d2fe' },
];

export function getLocalizedCategoryLabel(
  theme: CategoryColorTheme,
  rawCategory: string | undefined,
  script: IndicScriptCode
): string {
  const raw = (rawCategory || '').trim();
  if (script === 'en') {
    return raw ? raw.slice(0, 18) : theme.label;
  }
  if (script === 'te') {
    // Only use raw category if it already contains Telugu characters and no ASCII letters
    if (raw && /[\u0C00-\u0C7F]/.test(raw) && !/[A-Za-z]/.test(raw)) {
      return raw.slice(0, 22);
    }
    return theme.teLabel;
  }
  if (script === 'hi') {
    if (raw && /[\u0900-\u097F]/.test(raw) && !/[A-Za-z]/.test(raw)) {
      return raw.slice(0, 22);
    }
    return theme.hiLabel;
  }
  if (raw && !/[A-Za-z]/.test(raw)) return raw.slice(0, 22);
  return getLocalizedPrintLabels(script).pageWord;
}

/**
 * Maps any story category/section to a vibrant, print-safe international newspaper color theme.
 */
export function getCategoryColorTheme(category?: string, fallbackIndex = 0): CategoryColorTheme {
  const cat = (category || '').toLowerCase();
  if (/politic|govern|parliam|elect|court|justice|crime|రాజకీయ|నేర/.test(cat)) return CATEGORY_COLOR_THEMES[0];
  if (/nation|world|internat|defen|front|breaking|a1|జాతీయ|అంతర్జాతీయ|ముఖ్యాంశాలు/.test(cat)) return CATEGORY_COLOR_THEMES[1];
  if (/business|econom|financ|market|agricult|farm|వ్యాపార|ఆర్థిక|వ్యవసాయ/.test(cat)) return CATEGORY_COLOR_THEMES[2];
  if (/sport|cricket|athlet|tourna|క్రీడ/.test(cat)) return CATEGORY_COLOR_THEMES[3];
  if (/cultur|cinema|film|movie|entertain|lifestyle|సినిమా|వినోద/.test(cat)) return CATEGORY_COLOR_THEMES[4];
  if (/tech|scien|educat|health|med|టెక్నాలజీ|విద్య|వైద్య/.test(cat)) return CATEGORY_COLOR_THEMES[5];
  if (/metro|city|state|region|district|civic|transit|రాష్ట్ర|జిల్లా|ప్రాంతీయ/.test(cat)) return CATEGORY_COLOR_THEMES[6];
  return CATEGORY_COLOR_THEMES[Math.abs(fallbackIndex) % CATEGORY_COLOR_THEMES.length];
}

/**
 * Splits story sentences cleanly into Page 1 (front) and Continuation (Page N)
 * at a strict sentence boundary so 100% of original story text is preserved.
 */
export function splitStorySentencesForContinuation(
  sentences: string[],
  frontCharBudget = 780
): { frontSentences: string[]; continuationSentences: string[] } {
  if (sentences.length <= 2) {
    return { frontSentences: sentences, continuationSentences: [] };
  }
  let acc = 0;
  let splitIdx = 0;
  for (let i = 0; i < sentences.length - 1; i++) {
    acc += sentences[i].length + 1;
    splitIdx = i + 1;
    if (acc >= frontCharBudget && i >= 1) {
      break;
    }
  }
  // Never leave fewer than 2 sentences for the continuation jump
  if (splitIdx >= sentences.length - 1 && sentences.length >= 4) {
    splitIdx = sentences.length - 2;
  }
  return {
    frontSentences: sentences.slice(0, splitIdx),
    continuationSentences: sentences.slice(splitIdx),
  };
}

const GENERIC_PLACEHOLDER_CAPTION_RE =
  /^(?:[^—–-]{1,40}\s*[—–-]\s*)?(?:ప్రత్యేక\s*చిత్రం|ఫైల్\s*ఫోటో|ప్రతినిధి\s*చిత్రం|विशेष\s*तस्वीर|फ़ाइल\s*फोटो|சிறப்புப்\s*படம்|ವಿಶೇಷ\s*ಚಿತ್ರ|പ്രത്യേക\s*ചിത്രം|বিশেষ\s*চিত্র|વિશેષ\s*તસવીર|ਖ਼ਾਸ\s*ਤਸਵੀਰ|ବିଶେଷ\s*ଚିତ୍ର|editorial\s*dispatch\s*photo|file\s*photo|representative\s*image|archive\s*photo)\.?\s*$/i;

/**
 * Returns true when a caption is a synthetic boilerplate fallback (e.g. "రాజకీయాలు — ప్రత్యేక చిత్రం.")
 * rather than genuine story-specific editorial caption prose.
 */
export function isGenericPlaceholderCaption(caption?: string): boolean {
  const cleaned = String(caption || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length < 4) return true;
  return GENERIC_PLACEHOLDER_CAPTION_RE.test(cleaned);
}

/**
 * Preserves only authentic editorial photo captions and omits generic boilerplate fallbacks.
 */
export function filterAuthenticPhotoCaption(caption?: string): string | undefined {
  const cleaned = String(caption || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || isGenericPlaceholderCaption(cleaned)) return undefined;
  return cleaned;
}

/**
 * Formats story body text into authentic classic broadsheet paragraphs (2–3 sentences per paragraph)
 * while preserving any explicit reporter paragraph breaks. Used for classic first-line indentation.
 */
export function splitStoryIntoNewspaperParagraphs(
  rawText: string,
  sentencesPerParagraph = 3
): string[] {
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const explicitParas = normalized
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  if (explicitParas.length >= 2) {
    return explicitParas;
  }

  const singleBlock = explicitParas[0] || normalized.replace(/\s+/g, ' ').trim();
  const sentences = singleBlock
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 3) {
    return [singleBlock];
  }

  const perPara = Math.max(2, Math.min(4, sentencesPerParagraph));
  const result: string[] = [];
  let current: string[] = [];
  let currentChars = 0;

  for (let i = 0; i < sentences.length; i++) {
    current.push(sentences[i]);
    currentChars += sentences[i].length;
    const remaining = sentences.length - 1 - i;
    const reachedTarget =
      (current.length >= perPara && currentChars >= 165) ||
      (current.length >= 2 && currentChars >= 270);
    if (reachedTarget && remaining >= 2) {
      result.push(current.join(' '));
      current = [];
      currentChars = 0;
    }
  }
  if (current.length > 0) {
    result.push(current.join(' '));
  }
  return result.length > 0 ? result : [singleBlock];
}

/**
 * Returns ONLY the authentic, deduplicated sentences belonging to the story itself.
 * Generic synthetic filler pools are strictly banned (Standard Newspaper Design Rule #1).
 */
export function getUniqueCompleteStorySentences(
  block: ArticlePlacement,
  _blockIndex = 0,
  _pageNumber = 1
): string[] {
  const realSentences = getRealStorySentences(block);
  if (realSentences.length > 0) {
    return realSentences;
  }
  const fallback = (block.articleTitle || '').trim();
  return fallback ? [/[.!?।]$/.test(fallback) ? fallback : `${fallback}.`] : [];
}

const INDIC_VIRAMA_RE = /^[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D]$/;
const INDIC_COMBINING_TAIL_RE =
  /^[\u200C\u200D\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962\u0963\u0981-\u0983\u09BC\u09BE-\u09CC\u09D7\u09E2\u09E3\u0A01-\u0A03\u0A3C\u0A3E-\u0A4C\u0A51\u0A70\u0A71\u0A81-\u0A83\u0ABC\u0ABE-\u0ACC\u0AE2\u0AE3\u0B01-\u0B03\u0B3C\u0B3E-\u0B4C\u0B55-\u0B57\u0B62\u0B63\u0B82\u0B83\u0BBE-\u0BCC\u0BD7\u0C00-\u0C04\u0C3C\u0C3E-\u0C4C\u0C55\u0C56\u0C62\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CCC\u0CD5\u0CD6\u0CE2\u0CE3\u0D00-\u0D03\u0D3B\u0D3C\u0D3E-\u0D4C\u0D57\u0D62\u0D63]$/;
const INDIC_LETTER_RE = /^[\u0900-\u0D7F]$/;

/**
 * Segments an Indic word into intact orthographic aksharas (syllable clusters) so that
 * base consonants, virama conjuncts (vattulu/samyuktaksharalu), vowel matras, and anusvara
 * are NEVER torn apart during hyphenated line-wrapping.
 */
export function segmentIndicAksharas(word: string): string[] {
  const clusters: string[] = [];
  let i = 0;
  const n = word.length;
  while (i < n) {
    let cluster = word[i];
    i++;
    if (INDIC_LETTER_RE.test(cluster)) {
      // Absorb virama + conjunct consonant sequences (e.g. క్ష, స్త, ర్థ, ప్త)
      while (i < n) {
        if (INDIC_VIRAMA_RE.test(word[i])) {
          cluster += word[i];
          i++;
          // Optional ZWNJ/ZWJ after virama
          if (i < n && (word[i] === '\u200C' || word[i] === '\u200D')) {
            cluster += word[i];
            i++;
            // Explicit ZWNJ ends conjunct formation (pollu / half-consonant coda like ట్‌ in బడ్జెట్‌లో)
            if (word[i - 1] === '\u200C') {
              break;
            }
          }
          // If followed by another Indic consonant, bind into the same akshara
          if (i < n && INDIC_LETTER_RE.test(word[i]) && !INDIC_COMBINING_TAIL_RE.test(word[i]) && !INDIC_VIRAMA_RE.test(word[i])) {
            cluster += word[i];
            i++;
            continue;
          }
          break;
        }
        if (INDIC_COMBINING_TAIL_RE.test(word[i])) {
          cluster += word[i];
          i++;
          continue;
        }
        break;
      }
    }
    // Attach a pure half-consonant coda (ends with virama + optional ZWNJ/ZWJ, e.g. ట్‌, ప్‌, న్)
    // onto the preceding syllable so a wrapped line NEVER starts with a broken half-consonant.
    const isPureHalantCoda =
      clusters.length > 0 && /[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D][\u200C\u200D]?$/.test(cluster);
    if (isPureHalantCoda) {
      clusters[clusters.length - 1] += cluster;
    } else {
      clusters.push(cluster);
    }
  }
  return clusters;
}

const LATIN_ONSET_CLUSTERS = new Set([
  'ch', 'sh', 'th', 'ph', 'wh', 'gh', 'qu', 'ck',
  'tr', 'pr', 'br', 'cr', 'dr', 'fr', 'gr',
  'pl', 'bl', 'cl', 'fl', 'gl', 'sl', 'sp', 'st', 'sk', 'sm', 'sn', 'sw',
]);

function hyphenateLatinWord(core: string): string {
  if (core.length < 7 || !/^[A-Za-z]+$/.test(core)) return core;
  // Find vowel nuclei positions
  const lower = core.toLowerCase();
  const nuclei: Array<{ start: number; end: number }> = [];
  let i = 0;
  while (i < lower.length) {
    if (/[aeiouy]/.test(lower[i])) {
      const start = i;
      while (i < lower.length && /[aeiouy]/.test(lower[i])) i++;
      nuclei.push({ start, end: i });
    } else {
      i++;
    }
  }
  if (nuclei.length < 2) return core;

  const breaks = new Set<number>();
  const minEdge = core.length >= 9 ? 3 : 2;
  for (let k = 0; k < nuclei.length - 1; k++) {
    const gapStart = nuclei[k].end;
    const gapEnd = nuclei[k + 1].start;
    const gapLen = gapEnd - gapStart;
    let cut = gapStart;
    if (gapLen === 1) {
      cut = gapStart; // V-CV
    } else if (gapLen === 2) {
      const pair = lower.slice(gapStart, gapEnd);
      cut = LATIN_ONSET_CLUSTERS.has(pair) ? gapStart : gapStart + 1;
    } else if (gapLen >= 3) {
      const lastTwo = lower.slice(gapEnd - 2, gapEnd);
      cut = LATIN_ONSET_CLUSTERS.has(lastTwo) ? gapEnd - 2 : gapStart + 1;
    }
    if (cut >= minEdge && cut <= core.length - minEdge) {
      breaks.add(cut);
    }
  }
  if (breaks.size === 0) return core;

  let out = '';
  for (let idx = 0; idx < core.length; idx++) {
    if (breaks.has(idx)) out += '\u00AD';
    out += core[idx];
  }
  return out;
}

/**
 * Inserts invisible soft hyphens (\u00AD) at linguistically valid akshara boundaries inside
 * long Telugu/Indic words (and long Latin words) so justified narrow newspaper columns break
 * cleanly with a crisp '-' hyphen instead of stretching huge gaps between words.
 */
export function hyphenateWordForJustify(word: string): string {
  if (!word || word.length < 4 || word.includes('\u00AD')) return word;
  // Skip URLs, numbers, currency/alphanumeric tokens (e.g. రూ.2400, 2026లో), or email/handles
  if (/[0-9@]|^https?:\/\//i.test(word)) return word;

  // Indic scripts (Telugu, Hindi, Tamil, Kannada, Malayalam, etc.):
  // NEVER inject soft hyphens (\u00AD) — splitting Telugu/Indic words with hyphens breaks readability
  // and violates authentic broadsheet print typesetting. Wrap whole words naturally instead.
  if (/[\u0900-\u0D7F]/.test(word)) {
    return word;
  }

  // Also soft-hyphenate long English/Latin words (>= 7 letters) so English words inside
  // Telugu/Indic or English columns (where CSS hyphens: manual is active) break cleanly with '-'.
  const latinMatch = word.match(/^([^A-Za-z]*)([A-Za-z]{7,})([^A-Za-z]*)$/);
  if (latinMatch) {
    const [, leadPunct, core, trailPunct] = latinMatch;
    return `${leadPunct}${hyphenateLatinWord(core)}${trailPunct}`;
  }

  return word;
}

/**
 * Applies akshara-aware soft-hyphenation across all words in a paragraph/sentence stream
 * for tight, print-grade justified newspaper columns.
 */
export function hyphenateTextForJustify(text: string): string {
  if (!text) return '';
  return text
    .split(/(\s+)/)
    .map((token) => (token.trim().length >= 4 ? hyphenateWordForJustify(token) : token))
    .join('');
}

/**
 * Computes and attaches all authoritative Page Designer typographic rules,
 * varied display fonts, balanced 1/2/3-line splits, two-tone headline inks,
 * subheadline deck variants, 15-20% special highlight block styling, 2D photo/column
 * partitioning, and localized continuation labels onto every block of every page.
 * Ensures Server PDF (Cloud Function & local PDFKit) matches PageDesignerPage 1:1.
 */
export function enrichPagePlacementTypography(
  pages: NewspaperPage[],
  grid: PageGrid,
  brandLanguage?: string,
  publicationDate?: string,
  publisherKey?: string
): NewspaperPage[] {
  if (!Array.isArray(pages) || pages.length === 0) return pages;

  const brandLangTrimmed = (brandLanguage || '').toLowerCase().slice(0, 2);
  const resolvedPublisherKey = publisherKey || pages[0]?.tenantId;
  const daySeed = computeEditionDaySeed(publicationDate, resolvedPublisherKey);
  const dailyAccent = getDailyEditorialAccentPalette(daySeed);

  return pages.map((page) => {
    const blocks = page.blocks || [];
    const pageSampleText = blocks
      .slice(0, 4)
      .map((b) => `${b.articleTitle || ''} ${b.bodyContent || ''}`)
      .join(' ');
    const pageScript: IndicScriptCode =
      brandLangTrimmed && brandLangTrimmed !== 'mi'
        ? detectIndicScript('', brandLanguage)
        : detectIndicScript(pageSampleText, brandLanguage);
    const pageLabels = getLocalizedPrintLabels(pageScript);
    const pageSpecialBlocksMap = allocatePageSpecialBlocks(page, grid, daySeed);
    const singleTopAccentBlockId = resolveSingleTopAccentBlockId(blocks, pageSpecialBlocksMap);
    const pageHeadlineVariantMap = allocatePageHeadlineVariants(
      blocks.map((block, blockIndex) => {
        const overrideVariant =
          block.editorOverride?.headlineVariant ||
          (block.headlineStyleLocked ? block.headlineVariant : undefined);
        return {
          placementId: block.placementId,
          continuedFromPage: block.continuedFromPage,
          styleVariant: block.styleVariant,
          title: block.articleTitle,
          subheadline: block.subheadline,
          category: block.category,
          kicker: block.kicker,
          layoutRole: block.layoutRole,
          columnSpan: block.columnSpan,
          blockIndex,
          pageNumber: page.pageNumber,
          isSpecialBlock: !block.continuedFromPage && pageSpecialBlocksMap.has(block.placementId),
          editorialPriority: block.priority?.editorialPriority,
          overrideVariant,
          isVariantOverridden: Boolean(overrideVariant),
          daySeed,
        };
      }),
      page.pageNumber,
      daySeed
    );

    const enrichedBlocks: ArticlePlacement[] = blocks.map((block, blockIndex) => {
      if (block.styleVariant === 'pocket_cartoon') {
        return {
          ...block,
          showTopAccentRule: false,
          headlineFontFamily: getHeadlineFontForScript(pageScript, 0),
          bodyFontFamily: getBodyFontForScript(pageScript),
        };
      }

      const isContinuationBlock = Boolean(block.continuedFromPage);
      const specialTemplate = !isContinuationBlock
        ? pageSpecialBlocksMap.get(block.placementId)
        : undefined;
      const isSpecialBlock = Boolean(specialTemplate);

      const blockScript = detectIndicScript(
        `${block.articleTitle || ''} ${block.subheadline || ''} ${block.bodyContent || ''}`,
        brandLanguage
      );
      const isIndicScript = blockScript !== 'en';
      const effectiveTypoScript =
        blockScript === 'en' && pageScript !== 'en' ? pageScript : blockScript;
      const lockedTypo = getLockedBodyTypography(effectiveTypoScript);

      const allocatedHeadlineVariant = isContinuationBlock
        ? 'classic_editorial'
        : pageHeadlineVariantMap.get(blockIndex) ||
          getBlockHeadlineDesignVariant(block, blockIndex, page.pageNumber, isSpecialBlock);
      const headlineFontFamily = isContinuationBlock
        ? getHeadlineFontForScript(blockScript, blockIndex + page.pageNumber * 2)
        : getHeadlineFontForVariant(
            blockScript,
            allocatedHeadlineVariant,
            blockIndex + page.pageNumber * 2
          );
      const bodyFontFamily = getBodyFontForScript(effectiveTypoScript);
      const blockLabels = getLocalizedPrintLabels(blockScript);
      const categoryTheme = getCategoryColorTheme(
        block.category,
        blockIndex + page.pageNumber
      );

      const effectiveColumnCount = Math.max(1, block.columnSpan || 1);
      const fullBlockTextLen = `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim().length;
      const effectiveBlockWidth = Math.max(110, block.width || 160);
      const effectiveBlockHeight = Math.max(84, block.height || 220);

      const minColsForMeasure =
        effectiveColumnCount >= 2
          ? Math.max(2, Math.ceil((effectiveBlockWidth - 16) / 255))
          : 1;
      const effectiveInternalCols =
        effectiveColumnCount <= 1
          ? 1
          : fullBlockTextLen < 240
          ? Math.min(effectiveColumnCount, Math.max(minColsForMeasure, 2))
          : isSpecialBlock && effectiveColumnCount === 3
          ? 2
          : Math.max(minColsForMeasure, effectiveColumnCount);

      const effectivePhotoPlacement = isContinuationBlock
        ? 'none'
        : getDynamicPhotoPlacement(block, blockIndex, page.pageNumber, daySeed);

      // Compute 2D photoColumnSpan matching FittedTwoZonePhotoStory if not explicitly overridden
      let computedPhotoCols = block.photoColumnSpan;
      if (!computedPhotoCols && effectivePhotoPlacement !== 'none' && block.imageUrl) {
        const singleColW = Math.max(
          100,
          (effectiveBlockWidth - 16 - Math.max(0, effectiveInternalCols - 1) * 13) /
            Math.max(1, effectiveInternalCols)
        );
        const estChromeH = block.layoutRole === 'LEAD' ? 124 : effectiveColumnCount >= 4 ? 104 : 88;
        const estBodyAvailH = Math.max(130, effectiveBlockHeight - estChromeH);
        const estCharsPerLine = isIndicScript
          ? Math.max(11, (singleColW - 4) / 3.68)
          : Math.max(18, (singleColW - 4) / 4.75);
        const estLineH = lockedTypo.fontSizePx * lockedTypo.lineHeight;
        const estTextColPx =
          (Math.ceil(fullBlockTextLen / estCharsPerLine) +
            1 +
            (block.bulletPoints?.length ? block.bulletPoints.length * 2.2 : 0)) *
          estLineH;
        const targetPhotoColPx = Math.max(0, effectiveInternalCols * estBodyAvailH - estTextColPx);

        if (effectiveInternalCols <= 2) computedPhotoCols = 1;
        else if (effectiveInternalCols === 3) {
          computedPhotoCols =
            targetPhotoColPx > estBodyAvailH * 0.88 ||
            ((block.priority?.editorialPriority ?? 0) >= 9 && effectiveBlockHeight >= 420)
              ? 2
              : 1;
        } else if (effectiveInternalCols === 4) {
          computedPhotoCols =
            targetPhotoColPx > estBodyAvailH * 1.92 && estTextColPx < estBodyAvailH * 1.95 ? 3 : 2;
        } else if (effectiveInternalCols === 5) {
          computedPhotoCols =
            targetPhotoColPx > estBodyAvailH * 2.95 && estTextColPx < estBodyAvailH * 1.85 ? 4 : 3;
        } else if (effectiveInternalCols === 6) {
          computedPhotoCols = targetPhotoColPx > estBodyAvailH * 2.95 ? 4 : 3;
        } else if (effectiveInternalCols >= 8 && fullBlockTextLen < 1250) {
          computedPhotoCols = 4;
        } else if (effectiveInternalCols === 7 && fullBlockTextLen < 1100) {
          computedPhotoCols = 4;
        } else {
          computedPhotoCols = 3;
        }
      }

      const effectiveTitleText =
        block.placementId === 'pl-p1-lead' && block.articleTitle === 'భారత్ సమ్మిట్‌కు: మోకాలడ్డు'
          ? 'హైదరాబాద్ భారత్ సమ్మిట్‌కు: కేంద్రం మోకాలడ్డు!'
          : block.articleTitle || '';

      const effectiveHeadlineSize = isContinuationBlock
        ? 14.5
        : computeVariedHeadlineSize(block, blockIndex, page.pageNumber);

      const balanced = isContinuationBlock
        ? {
            lines: [effectiveTitleText],
            calibratedFontSizePx: 14.5,
            lineFontSizesPx: [14.5],
            lineScaleX: [1],
            lineHeights: ['1.25'],
            lineHeight: '1.25',
            coreLineIndex: 0,
          }
        : computeBalancedHeadline({
            headlineText: effectiveTitleText,
            availWidthPx: Math.max(100, effectiveBlockWidth - 14),
            targetFontSizePx: effectiveHeadlineSize,
            script: blockScript,
            fontFamily: headlineFontFamily,
            maxLines: effectiveColumnCount <= 2 && effectiveTitleText.length >= 44 ? 3 : effectiveColumnCount === 1 ? 3 : 2,
          });

      const headlineVariant = allocatedHeadlineVariant;
      const subheadlineVariant = getBlockSubheadlineVariant(
        block,
        blockIndex,
        page.pageNumber,
        isSpecialBlock,
        daySeed
      );

      // Authoritative classic broadsheet ink hierarchy: deep charcoal + editorial crimson + restrained navy.
      // Rotates subtly by daySeed so consecutive daily editions look fresh yet print-press authoritative.
      const editorialInkPairs: Array<[string, string]> = [
        ['#0f172a', '#991b1b'], // Deep Charcoal + Editorial Crimson
        ['#0f172a', '#b91c1c'], // Deep Charcoal + Press Red
        ['#991b1b', '#0f172a'], // Editorial Crimson + Deep Charcoal
        ['#1e3a8a', '#991b1b'], // Classic Navy + Editorial Crimson
        ['#0f172a', '#1e3a8a'], // Deep Charcoal + Classic Navy
      ];
      const pair = editorialInkPairs[(blockIndex + page.pageNumber + daySeed) % editorialInkPairs.length];
      const baseInk =
        isSpecialBlock && specialTemplate
          ? specialTemplate.headlineColor
          : block.layoutRole === 'LEAD'
          ? dailyAccent.secondary
          : pair[0];
      const contrastInk =
        isSpecialBlock && specialTemplate
          ? (specialTemplate.headlineColor === '#991b1b' ||
             specialTemplate.headlineColor === '#881337' ||
             specialTemplate.headlineColor === '#b91c1c' ||
             specialTemplate.headlineColor === '#7f1d1d'
              ? '#0f172a'
              : '#991b1b')
          : block.layoutRole === 'LEAD'
          ? dailyAccent.contrastInk
          : pair[1];

      const normalizeColonSpacing = (txt: string) =>
        txt.replace(/([?:!])(?=\S)/g, '$1 ').replace(/\s{2,}/g, ' ').trim();
      const sanitizedTitle = normalizeColonSpacing(sanitizeForeignScriptGlitches(effectiveTitleText, blockScript));
      const sanitizedSubhead = block.subheadline
        ? normalizeColonSpacing(sanitizeForeignScriptGlitches(block.subheadline, blockScript))
        : undefined;
      const sanitizedCaption = filterAuthenticPhotoCaption(
        block.imageCaption ? sanitizeForeignScriptGlitches(block.imageCaption, blockScript) : undefined
      );
      const mergedCopy = isContinuationBlock
        ? {
            leadParagraph: '',
            bodyContent: sanitizeForeignScriptGlitches(block.bodyContent, blockScript),
            mergedText: sanitizeForeignScriptGlitches(block.bodyContent, blockScript),
          }
        : mergeLeadAndBodyWithoutDuplication(block.leadParagraph, block.bodyContent, blockScript);

      const firstText = mergedCopy.mergedText;
      let datelineText: string | undefined;
      if (!isContinuationBlock && !/^[^:]{2,34}:/.test(firstText)) {
        const cleanedByline = sanitizeForeignScriptGlitches(
          (block.byline || '').replace(/\s*\([^)]*wire[^)]*\)/gi, '').trim(),
          blockScript
        );
        const isGenericOrEnglishWire =
          !cleanedByline ||
          /alfa\s*news|ap7am|wire\s*desk|syndicat|newspress_syndication_wire|news bureau|rss|feed|staff\s*bureau|editorial\s*desk/i.test(
            cleanedByline
          ) ||
          (blockScript !== 'en' && /^[A-Za-z0-9\s.,&-]+$/.test(cleanedByline));
        const rawByline = isGenericOrEnglishWire
          ? blockScript === 'en'
            ? 'Alfa News Service'
            : blockLabels.bureauFallback
          : cleanedByline;
        datelineText = rawByline.endsWith(':') ? rawByline : `${rawByline}:`;
      }

      const showBullets =
        !isContinuationBlock &&
        Boolean(block.bulletPoints && block.bulletPoints.length > 0) &&
        (block.layoutRole === 'LEAD' ||
          isSpecialBlock ||
          Boolean(block.showBullets) ||
          effectiveColumnCount >= 3);

      return {
        ...block,
        articleTitle: sanitizedTitle,
        subheadline: sanitizedSubhead,
        imageCaption: sanitizedCaption,
        leadParagraph: mergedCopy.leadParagraph,
        bodyContent: mergedCopy.bodyContent,
        headlineSize: balanced.calibratedFontSizePx,
        bodyFontSize: lockedTypo.fontSizePx,
        bodyLineHeight: lockedTypo.lineHeight,
        isSpecialStory: isSpecialBlock || block.isSpecialStory,
        showBullets,
        photoColumnSpan: computedPhotoCols,
        effectiveInternalCols,
        effectivePhotoPlacement,
        headlineLines: balanced.lines.map((ln) => sanitizeForeignScriptGlitches(ln, blockScript)),
        headlineLineSizes: balanced.lineFontSizesPx,
        headlineLineHeights: balanced.lineHeights,
        headlineLineScaleX: balanced.lineScaleX,
        headlineCoreLineIndex: balanced.coreLineIndex,
        headlineVariant,
        subheadlineVariant,
        headlineFontFamily,
        bodyFontFamily,
        headlineBaseInk: baseInk,
        headlineContrastInk: contrastInk,
        categoryAccentHex: categoryTheme.accentHex,
        categoryTintHex: categoryTheme.tintBgHex,
        showTopAccentRule: !isContinuationBlock && !isSpecialBlock && block.placementId === singleTopAccentBlockId,
        topAccentRuleColor: dailyAccent.primary,
        specialBlockStyle: specialTemplate ? { ...specialTemplate } : undefined,
        datelineText,
        localizedLabels: {
          continuedFrom: block.continuedFromPage
            ? blockLabels.continuedFrom(block.continuedFromPage)
            : undefined,
          continuedOn: block.continuedOnPage
            ? blockLabels.continuedOn(block.continuedOnPage)
            : undefined,
          remainingPart: blockLabels.remainingPart,
          pageWord: blockLabels.pageWord,
        },
      };
    });

    return {
      ...page,
      scriptCode: pageScript,
      localizedPageLabels: {
        pageWord: pageLabels.pageWord,
        dailyEdition: pageLabels.dailyEdition,
      },
      blocks: enrichedBlocks,
    };
  });
}

