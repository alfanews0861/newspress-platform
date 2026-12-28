/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Editorial Headline Design Catalog & Context-Aware Style Matcher
 *
 * Provides 16 expressive newspaper headline designs (plus 8 classic broadsheet variants)
 * and selects the most appropriate design automatically based on story beat, tone,
 * priority, column span, and per-page editorial balance.
 *
 * All UI labels, descriptions, and metadata are strictly in English.
 */

export type HeadlineDesignVariant =
  // 8 Classic Broadsheet Variants
  | 'classic_editorial'
  | 'two_tone_ink'
  | 'top_double_rule'
  | 'left_accent_rule'
  | 'diamond_divider'
  | 'underline_focus'
  | 'framed_banner'
  | 'strap_punchline'
  // 8 Showcase Newspaper Designs (Sheet 1)
  | 'classic_banner_double_rule'
  | 'traditional_calligraphy'
  | 'reverse_ribbon_banner'
  | 'impact_3d_shadow'
  | 'dual_tone_contrast'
  | 'outlined_inline'
  | 'slanted_dynamic'
  | 'rounded_sunday_feature'
  // 8 Expressive Feature & Beat Designs (Sheet 2)
  | 'brush_crime'
  | 'metallic_cinema'
  | 'sports_action'
  | 'classic_editorial_vintage'
  | 'highlighter_marker'
  | 'modern_tech_neon'
  | 'festive_ornamental'
  | 'handwritten_script';

export type HeadlineFontRole =
  | 'heavy'
  | 'serif'
  | 'calligraphy'
  | 'rounded'
  | 'brush'
  | 'handwritten'
  | 'sports'
  | 'tech';

export type HeadlineStyleGroup = 'News' | 'Impact' | 'Beat' | 'Feature' | 'Editorial';

export interface HeadlineStylePresetMeta {
  id: HeadlineDesignVariant;
  label: string;
  shortLabel: string;
  group: HeadlineStyleGroup;
  description: string;
  bestFor: string[];
  accentColor: string;
  secondaryColor?: string;
  bgColor?: string;
  fontRole: HeadlineFontRole;
  isBoxed?: boolean;
  isSlanted?: boolean;
  isOrnamental?: boolean;
  isShowcase?: boolean;
  maxPerPage?: number;
  minCols?: number;
  defaultKicker?: string;
}

export const HEADLINE_STYLE_PRESETS: HeadlineStylePresetMeta[] = [
  // --- 16 Featured Print & Magazine Headline Designs ---
  {
    id: 'classic_banner_double_rule',
    label: 'Classic Heavy Banner',
    shortLabel: 'Banner Rule',
    group: 'News',
    description: 'Authoritative heavy display headline with top strapline and double hairline underline.',
    bestFor: ['Lead Story', 'Elections', 'Historic'],
    accentColor: '#0f172a',
    secondaryColor: '#64748b',
    fontRole: 'heavy',
    isShowcase: true,
    minCols: 2,
  },
  {
    id: 'reverse_ribbon_banner',
    label: 'Reverse Ribbon Banner',
    shortLabel: 'Ribbon',
    group: 'Impact',
    description: 'Solid crimson ribbon band with angled amber breaking tag and crisp white typography.',
    bestFor: ['Breaking', 'Arrest', 'Urgent'],
    accentColor: '#8f1d1d',
    secondaryColor: '#facc15',
    bgColor: '#8f1d1d',
    fontRole: 'heavy',
    isBoxed: true,
    isShowcase: true,
    maxPerPage: 1,
    minCols: 2,
    defaultKicker: 'BREAKING',
  },
  {
    id: 'impact_3d_shadow',
    label: '3D Drop Shadow Impact',
    shortLabel: '3D Impact',
    group: 'Impact',
    description: 'Warm amber-to-crimson gradient lettering with crisp white rim and extruded maroon shadow.',
    bestFor: ['Showdown', 'Mega Rally', 'Verdict'],
    accentColor: '#b91c1c',
    secondaryColor: '#d97706',
    fontRole: 'heavy',
    isShowcase: true,
    maxPerPage: 1,
    minCols: 2,
  },
  {
    id: 'dual_tone_contrast',
    label: 'Dual-Tone Contrast',
    shortLabel: 'Dual-Tone',
    group: 'News',
    description: 'Deep navy opening phrase paired with vibrant crimson impact words for instant contrast.',
    bestFor: ['Policy', 'Contrast', 'Reversal'],
    accentColor: '#0f2b5b',
    secondaryColor: '#dc2626',
    fontRole: 'heavy',
    isShowcase: true,
  },
  {
    id: 'outlined_inline',
    label: 'Outlined Inline Display',
    shortLabel: 'Outlined',
    group: 'Impact',
    description: 'Hollow white poster lettering with bold dark stroke for urgent civic and weather alerts.',
    bestFor: ['Weather', 'Floods', 'Alert'],
    accentColor: '#0f172a',
    secondaryColor: '#475569',
    fontRole: 'heavy',
    isShowcase: true,
    maxPerPage: 1,
    minCols: 2,
  },
  {
    id: 'slanted_dynamic',
    label: 'Slanted Dynamic Impact',
    shortLabel: 'Dynamic',
    group: 'Impact',
    description: 'Forward-tilted heavy lettering accented with crisp horizontal speed lines.',
    bestFor: ['Protest', 'Surge', 'Action'],
    accentColor: '#0f172a',
    secondaryColor: '#334155',
    fontRole: 'heavy',
    isSlanted: true,
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'traditional_calligraphy',
    label: 'Traditional Calligraphy',
    shortLabel: 'Calligraphy',
    group: 'Feature',
    description: 'Expressive flowing script with a tapered charcoal ink brush underline.',
    bestFor: ['Tribute', 'Memorial', 'Heritage'],
    accentColor: '#111827',
    secondaryColor: '#4b5563',
    fontRole: 'calligraphy',
    isShowcase: true,
    maxPerPage: 2,
  },
  {
    id: 'rounded_sunday_feature',
    label: 'Rounded Sunday Feature',
    shortLabel: 'Sunday',
    group: 'Feature',
    description: 'Deep teal rounded lettering framed by symmetrical gold floral scroll ornaments.',
    bestFor: ['Sunday', 'Profile', 'Inspiration'],
    accentColor: '#0f5e5c',
    secondaryColor: '#c59b43',
    fontRole: 'rounded',
    isOrnamental: true,
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'brush_crime',
    label: 'Brush Stroke Crime',
    shortLabel: 'Crime Brush',
    group: 'Beat',
    description: 'Raw ink-brush headline accented with subtle crimson splatter marks for dark exposés.',
    bestFor: ['Crime', 'Mystery', 'Investigation'],
    accentColor: '#111827',
    secondaryColor: '#b91c1c',
    fontRole: 'brush',
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'metallic_cinema',
    label: 'Metallic Cinema Gold',
    shortLabel: 'Cinema',
    group: 'Beat',
    description: 'Glossy gold-to-bronze metallic typography with deep maroon rim and subtle sparkle glints.',
    bestFor: ['Cinema', 'Box Office', 'Awards'],
    accentColor: '#b45309',
    secondaryColor: '#7f1d1d',
    fontRole: 'heavy',
    isShowcase: true,
    maxPerPage: 1,
    minCols: 2,
  },
  {
    id: 'sports_action',
    label: 'Sports Action Impact',
    shortLabel: 'Sports',
    group: 'Beat',
    description: 'Dynamic slanted royal blue lettering slashed with sharp electric orange motion streaks.',
    bestFor: ['Cricket', 'Sports', 'Victory'],
    accentColor: '#1d4ed8',
    secondaryColor: '#f97316',
    fontRole: 'sports',
    isSlanted: true,
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'classic_editorial_vintage',
    label: 'Classic Editorial Vintage',
    shortLabel: 'Editorial',
    group: 'Editorial',
    description: 'Refined serif headline framed above and below by symmetrical vintage filigree rules.',
    bestFor: ['Editorial', 'Opinion', 'Governance'],
    accentColor: '#0f172a',
    secondaryColor: '#64748b',
    fontRole: 'serif',
    isOrnamental: true,
    isShowcase: true,
    maxPerPage: 2,
  },
  {
    id: 'highlighter_marker',
    label: 'Highlighter Marker',
    shortLabel: 'Marker',
    group: 'Beat',
    description: 'Bold dark headline over vivid hand-drawn yellow marker swipes for key consumer alerts.',
    bestFor: ['Prices', 'Inflation', 'Markets'],
    accentColor: '#111827',
    secondaryColor: '#fde047',
    bgColor: '#fef08a',
    fontRole: 'heavy',
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'modern_tech_neon',
    label: 'Modern Tech Slate',
    shortLabel: 'Tech Slate',
    group: 'Beat',
    description: 'Deep slate cyber frame with corner brackets, tick marks, and crisp cyan lettering.',
    bestFor: ['Tech', 'Digital', 'Science'],
    accentColor: '#22d3ee',
    secondaryColor: '#0b253a',
    bgColor: '#0b253a',
    fontRole: 'tech',
    isBoxed: true,
    isShowcase: true,
    maxPerPage: 1,
    minCols: 2,
  },
  {
    id: 'festive_ornamental',
    label: 'Festive Ornamental',
    shortLabel: 'Festive',
    group: 'Feature',
    description: 'Saffron-gold typography with crimson edge framed by lotus dividers and corner flourishes.',
    bestFor: ['Festival', 'Culture', 'Celebration'],
    accentColor: '#b91c1c',
    secondaryColor: '#d97706',
    fontRole: 'rounded',
    isOrnamental: true,
    isShowcase: true,
    maxPerPage: 1,
  },
  {
    id: 'handwritten_script',
    label: 'Handwritten Script',
    shortLabel: 'Script',
    group: 'Feature',
    description: 'Soft plum handwritten lettering with an intimate, reflective narrative tone.',
    bestFor: ['Memoir', 'Travel', 'Wellness'],
    accentColor: '#581c87',
    secondaryColor: '#9333ea',
    fontRole: 'handwritten',
    isShowcase: true,
    maxPerPage: 1,
  },

  // --- 8 Classic Broadsheet Variants ---
  {
    id: 'classic_editorial',
    label: 'Classic Broadsheet',
    shortLabel: 'Classic',
    group: 'Editorial',
    description: 'Clean unadorned broadsheet typography for standard news reports.',
    bestFor: ['General', 'Briefs'],
    accentColor: '#0f172a',
    fontRole: 'serif',
  },
  {
    id: 'top_double_rule',
    label: 'Top Double Rule',
    shortLabel: 'Double Rule',
    group: 'News',
    description: 'Crisp double rule anchor above the headline for structured hierarchy.',
    bestFor: ['Feature', 'Desk'],
    accentColor: '#991b1b',
    fontRole: 'heavy',
  },
  {
    id: 'left_accent_rule',
    label: 'Left Accent Bar',
    shortLabel: 'Left Bar',
    group: 'News',
    description: 'Left-aligned headline anchored by a vertical editorial bar.',
    bestFor: ['Briefs', 'Column'],
    accentColor: '#1e3a8a',
    fontRole: 'heavy',
  },
  {
    id: 'strap_punchline',
    label: 'Strapline & Punchline',
    shortLabel: 'Strapline',
    group: 'News',
    description: 'Compact upper context line paired with a larger lower punchline.',
    bestFor: ['Two-Line', 'Analysis'],
    accentColor: '#991b1b',
    secondaryColor: '#0f172a',
    fontRole: 'heavy',
  },
  {
    id: 'framed_banner',
    label: 'Solid Reverse Banner',
    shortLabel: 'Dark Banner',
    group: 'Impact',
    description: 'Full-width dark header band with bold reversed white typography.',
    bestFor: ['Lead', 'Anchor'],
    accentColor: '#1e293b',
    secondaryColor: '#fcd34d',
    bgColor: '#1e293b',
    fontRole: 'heavy',
    isBoxed: true,
    maxPerPage: 1,
    minCols: 3,
  },
  {
    id: 'two_tone_ink',
    label: 'Two-Tone Editorial Ink',
    shortLabel: 'Two-Tone',
    group: 'Editorial',
    description: 'Restrained charcoal and press-red split for balanced emphasis.',
    bestFor: ['News', 'State'],
    accentColor: '#0f172a',
    secondaryColor: '#991b1b',
    fontRole: 'serif',
  },
  {
    id: 'diamond_divider',
    label: 'Centered Rule Divider',
    shortLabel: 'Divider',
    group: 'Editorial',
    description: 'Clean centered heading finished with a minimal hairline rule.',
    bestFor: ['Box', 'Special'],
    accentColor: '#334155',
    fontRole: 'serif',
  },
  {
    id: 'underline_focus',
    label: 'Focus Underline',
    shortLabel: 'Underline',
    group: 'Editorial',
    description: 'Sharp baseline accent underneath key single-line reports.',
    bestFor: ['Brief', 'Update'],
    accentColor: '#0f172a',
    secondaryColor: '#991b1b',
    fontRole: 'heavy',
  },
];

const PRESET_MAP = new Map<HeadlineDesignVariant, HeadlineStylePresetMeta>(
  HEADLINE_STYLE_PRESETS.map((p) => [p.id, p])
);

export function getHeadlineStylePreset(
  variant: string | undefined | null
): HeadlineStylePresetMeta {
  if (variant && PRESET_MAP.has(variant as HeadlineDesignVariant)) {
    return PRESET_MAP.get(variant as HeadlineDesignVariant)!;
  }
  return PRESET_MAP.get('classic_editorial')!;
}

/**
 * Returns the script-specific font stack tailored to each headline design role
 * (heavy display, serif editorial, calligraphy, rounded feature, brush crime,
 * handwritten script, sports impact, modern tech).
 */
export function getHeadlineFontForVariant(
  script: string,
  variant: HeadlineDesignVariant | undefined,
  fallbackIndex = 0
): string {
  const preset = getHeadlineStylePreset(variant);
  const role = preset.fontRole;

  switch (script) {
    case 'te':
      switch (role) {
        case 'heavy':
        case 'sports':
          return "'Ramabhadra', 'Anek Telugu', 'Noto Sans Telugu', sans-serif";
        case 'tech':
          return "'Anek Telugu', 'Noto Sans Telugu', 'Ramabhadra', sans-serif";
        case 'serif':
          return "'Noto Serif Telugu', 'Suranna', 'Ramabhadra', serif";
        case 'calligraphy':
          return "'Tenali Ramakrishna', 'Sree Krushnadevaraya', 'Noto Serif Telugu', serif";
        case 'brush':
          return "'Akaya Telivigala', 'Ravi Prakash', 'Ramabhadra', cursive";
        case 'handwritten':
          return "'Akaya Telivigala', 'Tenali Ramakrishna', 'Mallanna', cursive";
        case 'rounded':
          return "'Ponnala', 'Anek Telugu', 'Timmana', 'Noto Sans Telugu', sans-serif";
        default:
          return fallbackIndex % 2 === 0
            ? "'Ramabhadra', 'Noto Sans Telugu', sans-serif"
            : "'Noto Serif Telugu', 'Ramabhadra', serif";
      }
    case 'hi':
      switch (role) {
        case 'heavy':
        case 'sports':
          return "'Rozha One', 'Khand', 'Noto Sans Devanagari', sans-serif";
        case 'tech':
          return "'Khand', 'Mukta', 'Noto Sans Devanagari', sans-serif";
        case 'calligraphy':
        case 'brush':
          return "'Yatra One', 'Rozha One', 'Noto Serif Devanagari', cursive";
        case 'handwritten':
          return "'Kalam', 'Baloo 2', 'Mukta', cursive";
        case 'rounded':
          return "'Baloo 2', 'Mukta', sans-serif";
        case 'serif':
        default:
          return "'Noto Serif Devanagari', 'Rozha One', serif";
      }
    case 'ta':
      switch (role) {
        case 'rounded':
        case 'handwritten':
          return "'Baloo Thambi 2', 'Catamaran', sans-serif";
        case 'serif':
        case 'calligraphy':
          return "'Noto Serif Tamil', 'Catamaran', serif";
        default:
          return "'Catamaran', 'Noto Sans Tamil', sans-serif";
      }
    case 'kn':
      return role === 'serif' || role === 'calligraphy'
        ? "'Noto Serif Kannada', 'Noto Sans Kannada', serif"
        : role === 'rounded' || role === 'handwritten'
        ? "'Baloo Tamma 2', 'Noto Sans Kannada', sans-serif"
        : "'Noto Sans Kannada', 'Noto Serif Kannada', sans-serif";
    case 'ml':
      return role === 'serif' || role === 'calligraphy'
        ? "'Noto Serif Malayalam', 'Manjari', serif"
        : role === 'rounded' || role === 'handwritten'
        ? "'Baloo Chettan 2', 'Chilanka', sans-serif"
        : "'Noto Sans Malayalam', 'Manjari', sans-serif";
    case 'bn':
      return role === 'serif' || role === 'calligraphy'
        ? "'Noto Serif Bengali', 'Hind Siliguri', serif"
        : role === 'rounded' || role === 'handwritten'
        ? "'Baloo Da 2', 'Hind Siliguri', sans-serif"
        : "'Hind Siliguri', 'Noto Sans Bengali', sans-serif";
    case 'gu':
      return role === 'serif' || role === 'calligraphy'
        ? "'Rasa', 'Noto Serif Gujarati', serif"
        : "'Baloo Bhai 2', 'Mukta Vaani', sans-serif";
    case 'pa':
      return role === 'serif' || role === 'calligraphy'
        ? "'Noto Serif Gurmukhi', 'Mukta Mahee', serif"
        : "'Baloo Paaji 2', 'Mukta Mahee', sans-serif";
    case 'or':
      return role === 'serif' || role === 'calligraphy'
        ? "'Noto Serif Oriya', 'Noto Sans Oriya', serif"
        : "'Baloo Bhaina 2', 'Noto Sans Oriya', sans-serif";
    case 'en':
    default:
      switch (role) {
        case 'heavy':
        case 'sports':
          return "'Oswald', 'Plus Jakarta Sans', 'DM Sans', sans-serif";
        case 'tech':
          return "'Plus Jakarta Sans', 'Oswald', 'Roboto Mono', sans-serif";
        case 'calligraphy':
        case 'handwritten':
          return "'Caveat', 'Playfair Display', cursive";
        case 'brush':
          return "'Oswald', 'Cinzel', sans-serif";
        case 'rounded':
          return "'Nunito', 'Varela Round', sans-serif";
        case 'serif':
        default:
          return "'Playfair Display', 'Newsreader', Georgia, serif";
      }
  }
}

export interface SmartHeadlineMatchInput {
  title?: string;
  subheadline?: string;
  category?: string;
  kicker?: string;
  layoutRole?: string;
  columnSpan?: number;
  blockIndex?: number;
  pageNumber?: number;
  isSpecialBlock?: boolean;
  editorialPriority?: number;
  overrideVariant?: string;
  isVariantOverridden?: boolean;
  daySeed?: number;
}

/**
 * Computes a stable, deterministic seed from an edition publicationDate (YYYY-MM-DD or ISO)
 * and optional publisherKey (brandId / tenantId).
 * - Same publisher + same day => identical layout & styling (stable across saves/reopens).
 * - Different publishers on the same day => distinct layouts, lead styles, and accent palettes.
 * - Same publisher across consecutive days => rotates cleanly day-to-day.
 */
export function computeEditionDaySeed(publicationDate?: string, publisherKey?: string): number {
  const raw = String(publicationDate || '').trim();
  let dayPart = 0;
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const utcDays = Math.floor(Date.UTC(year, month, day) / 86_400_000);
    if (Number.isFinite(utcDays)) dayPart = Math.abs(utcDays);
  } else if (raw) {
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = (hash * 31 + raw.charCodeAt(i)) | 0;
    }
    dayPart = Math.abs(hash);
  }

  const pubRaw = String(publisherKey || '').trim().toLowerCase();
  if (!pubRaw) return dayPart;

  // Stable FNV-1a 32-bit hash for clean distribution across all layout/style modulo sizes
  let pubHash = 2166136261;
  for (let i = 0; i < pubRaw.length; i++) {
    pubHash ^= pubRaw.charCodeAt(i);
    pubHash = Math.imul(pubHash, 16777619) >>> 0;
  }
  return ((dayPart + (pubHash % 997_003)) >>> 0);
}

export interface DailyEditorialAccentPalette {
  primary: string;
  secondary: string;
  contrastInk: string;
  label: string;
}

const DAILY_EDITORIAL_ACCENTS: DailyEditorialAccentPalette[] = [
  { primary: '#8b1d24', secondary: '#0f172a', contrastInk: '#991b1b', label: 'Editorial Crimson' },
  { primary: '#1e3a8a', secondary: '#0f172a', contrastInk: '#991b1b', label: 'Royal Navy' },
  { primary: '#0f172a', secondary: '#475569', contrastInk: '#b91c1c', label: 'Obsidian Slate' },
  { primary: '#065f46', secondary: '#0f172a', contrastInk: '#065f46', label: 'Heritage Forest' },
  { primary: '#7c2d12', secondary: '#1e293b', contrastInk: '#9a3412', label: 'Classic Sienna' },
];

export function getDailyEditorialAccentPalette(daySeed?: number): DailyEditorialAccentPalette {
  const safeSeed = Number.isFinite(daySeed) ? Math.abs(Math.trunc(daySeed as number)) : 0;
  return DAILY_EDITORIAL_ACCENTS[safeSeed % DAILY_EDITORIAL_ACCENTS.length];
}

// Multilingual content patterns (matching publisher story copy only — never used in UI chrome)
const BEAT_PATTERNS: Array<{
  variant: HeadlineDesignVariant;
  regex: RegExp;
  priority: number;
  requiresCols?: number;
  isHeavyBox?: boolean;
}> = [
  {
    variant: 'reverse_ribbon_banner',
    priority: 100,
    requiresCols: 2,
    isHeavyBox: true,
    regex:
      /\b(breaking|arrested|arrest|raids?|shock|sensation|urgent|flash|seized|suspended|earthquake|emergency|sacked|resigns?)\b|బ్రేకింగ్|సంచలనం|అరెస్ట్|అరెస్టు|షాక్|ఆకస్మిక|అత్యవసర|సస్పెండ్|దాడులు|राहत|ब्रेकिंग|गिरफ्तार|छापा|सनसनी|आपातकाल/i,
  },
  {
    variant: 'brush_crime',
    priority: 95,
    regex:
      /\b(crime|murder|killed|killer|homicide|scam|fraud|conspiracy|mafia|gang|smuggl|bribe|robbery|theft|accused|dark|mystery|cyber\s*crime|drug|racket|assault|missing)\b|హత్య|నేరం|చీకటి|స్కామ్|కుంభకోణం|మోసం|దొంగతనం|దోపిడీ|గ్యాంగ్|డ్రగ్స్|మాఫియా|కుట్ర|హత్యాచారం|అనుమానాస్పద|हत्या|अपराध|घोटाला|धोखाधड़ी|साजिश|डकैती|चोरी|माफिया/i,
  },
  {
    variant: 'metallic_cinema',
    priority: 92,
    regex:
      /\b(cinema|movie|film|box\s*office|teaser|trailer|blockbuster|actor|actress|director|ott|bollywood|tollywood|kollywood|sandalwood|award|oscar|superstar|release|collections?)\b|సినిమా|చిత్రం|బాక్సాఫీస్|హీరో|హీరోయిన్|టీజర్|ట్రైలర్|బ్లాక్‌బస్టర్|మూవీ|దర్శకుడు|నటుడు|కలెక్షన్|ఓటీటీ|టాలీవుడ్|అవార్డ్|सिनेमा|फिल्म|बॉक्स ऑफिस|अभिनेता|ट्रेलर|टीजर|पुरस्कार|ब्लॉकबस्टर/i,
  },
  {
    variant: 'sports_action',
    priority: 90,
    regex:
      /\b(cricket|sport|sports|match|ipl|world\s*cup|victory|wins?|win|champion|tournament|goal|century|wicket|medal|olympic|badminton|tennis|hockey|football|kabaddi|athlet|trophy|final|series)\b|క్రీడ|క్రికెట్|మ్యాచ్|విజయం|ఘన విజయం|ట్రోఫీ|ఛాంపియన్|పతకం|సెంచరీ|వికెట్|ఫైనల్|ఐపీఎల్|వరల్డ్\s*కప్|టెన్నిస్|బ్యాడ్మింటన్|హాకీ|ఫుట్‌బాల్|खेल|क्रिकेट|मैच|जीत|चैंपियन|ट्रॉफी|पदक|शतक|विश्व\s*कप|फाइनल/i,
  },
  {
    variant: 'modern_tech_neon',
    priority: 88,
    requiresCols: 2,
    isHeavyBox: true,
    regex:
      /\b(tech|technology|digital|software|cyber|startup|space|isro|satellite|rocket|5g|6g|chip|semiconductor|telecom|app|internet|smartphone|innovation|science|robotics|quantum|fintech|data|cloud)\b|డిజిటల్|టెక్నాలజీ|సాంకేతిక|శాస్త్ర|అంతరిక్ష|ఇస్రో|ఉపగ్రహం|స్టార్టప్|సైబర్|ఇంటర్నెట్|యాప్|స్మార్ట్‌ఫోన్|రోబోట్|విప్లవం|ఫిన్‌టెక్|तकनीक|डिजिटल|प्रौद्योगिकी|अंतरिक्ष|इसरो|उपग्रह|स्टार्टअप|साइबर|विज्ञान/i,
  },
  {
    variant: 'highlighter_marker',
    priority: 86,
    regex:
      /\b(price|prices|hike|inflation|petrol|diesel|gold|silver|fuel|lpg|cylinder|rate|rates|costly|expensive|tariff|gst|tax|fare|budget|emi|rupee|sensex|nifty|market\s*crash)\b|ధర|ధరల|మోత|పెరిగిన|పెరుగుదల|భారం|పెట్రోల్|డీజిల్|బంగారం|వెండి|గ్యాస్|సిలిండర్|పన్ను|జీఎస్టీ|బడ్జెట్|రూపాయి|మార్కెట్|సెన్సెక్స్|महंगाई|कीमत|दाम|पेट्रोल|डीजल|सोना|चांदी|जीएसटी|बजट|टैक्स|बाजार/i,
  },
  {
    variant: 'festive_ornamental',
    priority: 84,
    regex:
      /\b(festival|festive|sankranti|pongal|diwali|deepavali|ugadi|dasara|dussehra|eid|ramzan|christmas|ganesh|vinayaka|navratri|holi|onam|baisakhi|temple|brahmotsavam|celebration|carnival|jatara)\b|సంక్రాంతి|సంబరాలు|పండుగ|దీపావళి|ఉగాది|దసరా|వినాయక|బ్రహ్మోత్సవ|జాతర|రంజాన్|క్రిస్మస్|వేడుక|పండుగలు|ఉత్సవాలు|त्योहार|दीपावली|संक्रांति|दशहरा|होली|ईद|क्रिसमस|नवरात्रि|उत्सव|महोत्सव/i,
  },
  {
    variant: 'outlined_inline',
    priority: 82,
    requiresCols: 2,
    regex:
      /\b(flood|floods|cyclone|storm|heavy\s*rain|rain|monsoon|heatwave|drought|landslide|warning|red\s*alert|orange\s*alert|disaster|rescue|hazard|danger|threat|alert)\b|వాన|గండం|భారీ వర్ష|వరద|తుఫాను|వాయుగుండం|ఎండ|వడగాల్పు|ప్రమాదం|హెచ్చరిక|ప్రాణ|సంకటం|విపత్తు|వర్షాలు|రెడ్\s*అలర్ట్|बाढ़|तूफान|चक्रवात|भारी\s*बारिश|चेतावनी|अलर्ट|लू|आपदा|खतरा/i,
  },
  {
    variant: 'traditional_calligraphy',
    priority: 80,
    regex:
      /\b(tribute|memorial|condolence|farewell|passes\s*away|passed\s*away|death|demise|funeral|mourns?|grief|tears|tragedy|martyr|obituary|homage|legacy|classical|art|music|poetry)\b|కన్నీటి|వీడ్కోలు|మృతి|నివాళి|సంతాపం|విషాదం|కన్నుమూత|శ్రద్ధాంజలి|అమరుడు|అంతిమయాత్ర|సంగీతం|కళా|సాహిత్యం|శోకం|श्रद्धांजलि|निधन|विदाई|शोक|दुखद|आंसू|शहीद|स्मृति|संगीत/i,
  },
  {
    variant: 'slanted_dynamic',
    priority: 78,
    regex:
      /\b(protest|agitation|strike|bandh|march|uproar|roar|rally|revolt|rage|fury|clash|demand|dharna|boycott|blockade|surge|stormed)\b|గర్జించిన|గర్జన|ఆందోళన|ధర్నా|బంద్|నిరసన|ఉద్యమం|పోరు|సమ్మె|ర్యాలీ|ముట్టడి|ఉద్రిక్తత|आंदोलन|धरना|प्रदर्शन|हड़ताल|बंद|रैली|आक्रोश|विरोध|मांग/i,
  },
  {
    variant: 'impact_3d_shadow',
    priority: 76,
    requiresCols: 2,
    regex:
      /\b(battle|war|showdown|mahasangram|mega|historic\s*clash|election\s*battle|poll\s*heat|face[\s-]off|poll\s*war|titans|summit|blockbuster\s*verdict)\b|మహా సంగ్రామం|సంగ్రామం|యుద్ధం|పోటీ|ఎన్నికల వేడి|సవాల్|సమరం|రణరంగం|మహాసభ|ప్రతిష్ఠాత్మక|महामुकाबला|संग्राम|युद्ध|चुनावी\s*जंग|महासभा|टक्कर|चुनौती/i,
  },
  {
    variant: 'classic_editorial_vintage',
    priority: 72,
    regex:
      /\b(editorial|opinion|democracy|constitution|values|governance|history|heritage|essay|analysis|commentary|perspective|column|philosophy|judiciary|parliament|review|books?)\b|సంపాదకీయం|ప్రజాస్వామ్యం|విలువలు|రాజ్యాంగం|చరిత్ర|విశ్లేషణ|అభిప్రాయం|కాలమ్|న్యాయవ్యవస్థ|పార్లమెంట్|సంస్కృతి|సమీక్ష|संपादकीय|लोकतंत्र|संविधान|मूल्य|इतिहास|विश्लेषण|विचार|समीक्षा|संसद/i,
  },
  {
    variant: 'handwritten_script',
    priority: 70,
    regex:
      /\b(memoir|memories|nostalgia|travel|travelogue|diary|personal|journey|wellness|mindful|health\s*tips|yoga|family|parenting|love|friendship|poem|story)\b|జ్ఞాపకాలు|మధుర|కథానిక|యాత్ర|ప్రయాణం|అనుభవాలు|కుటుంబం|స్నేహం|ప్రేమ|ఆరోగ్యం|యోగా|జీవనశైలి|కవిత|डायरी|यादें|यात्रा|कहानी|परिवार|दोस्ती|सेहत|योग|प्रेम/i,
  },
  {
    variant: 'rounded_sunday_feature',
    priority: 68,
    regex:
      /\b(sunday|feature|profile|hero|heroes|inspiring|inspiration|achiever|achievement|success\s*story|rural|village|startup\s*story|youth|women\s*power|spotlight|magazine|gems?)\b|మట్టిలో మాణిక్యాలు|మాణిక్యాలు|ఆదివారం|ప్రత్యేక కథనం|స్ఫూర్తి|సాధన|విజయగాథ|గ్రామీణ|యువత|మహిళా|ప్రతిభ|ఆదర్శం|ప్రొఫైల్|रविवार|प्रेरणा|सफलता|कहानी|प्रतिभा|ग्रामीण|महिला|युवा|विशेष/i,
  },
  {
    variant: 'dual_tone_contrast',
    priority: 62,
    regex:
      /\b(dashed|collapse|disappoint|betray|reversal|blow|setback|denied|rejected|fails?|failed|crisis|controversy|versus|vs\.?|tussle)\b|ఆవిరి|ఆశలకు|దెబ్బ|నిరాశ|విఫలం|తిరస్కరణ|ఎదురుదెబ్బ|వివాదం|గందరగోళం|సంక్షోభం|నిరాకరణ|झटका|निराशा|विफल|विवाद|संकट|बनाम|टकराव/i,
  },
  {
    variant: 'classic_banner_double_rule',
    priority: 60,
    requiresCols: 2,
    regex:
      /\b(historic|landmark|election|results|verdict|mandate|victory|inaugurat|launches?|announces?|cabinet|assembly|parliament|major|scheme|manifesto)\b|చరిత్రాత్మక|ఎన్నికల|ఫలితాలు|తీర్పు|పతాక|ప్రారంభం|ప్రకటన|కేబినెట్|అసెంబ్లీ|పథకం|మేనిఫెస్టో|విజేత|ऐतिहासिक|चुनाव|नतीजे|फैसला|ऐलान|कैबिनेट|विधानसभा|योजना/i,
  },
];

// Expressive / decorative designs used sparingly so pages stay calm, clean & authoritative
const EXPRESSIVE_STYLE_SET = new Set<HeadlineDesignVariant>([
  'reverse_ribbon_banner',
  'framed_banner',
  'impact_3d_shadow',
  'outlined_inline',
  'slanted_dynamic',
  'brush_crime',
  'metallic_cinema',
  'sports_action',
  'highlighter_marker',
  'modern_tech_neon',
  'festive_ornamental',
  'rounded_sunday_feature',
  'traditional_calligraphy',
  'classic_editorial_vintage',
  'handwritten_script',
]);

// High-impact / boxed designs strictly capped at max 1 per page (never crowding a page)
const HIGH_IMPACT_STYLE_SET = new Set<HeadlineDesignVariant>([
  'reverse_ribbon_banner',
  'framed_banner',
  'modern_tech_neon',
  'impact_3d_shadow',
  'outlined_inline',
  'highlighter_marker',
  'metallic_cinema',
  'sports_action',
  'festive_ornamental',
  'brush_crime',
  'slanted_dynamic',
]);

// Solid dark/maroon reverse banners are banned from Page 1 (inside pages Page 2+ only)
const PAGE1_BANNED_STYLE_SET = new Set<HeadlineDesignVariant>([
  'framed_banner',
  'reverse_ribbon_banner',
]);

function countUsedInSet(
  pageUsage: Map<HeadlineDesignVariant, number> | undefined,
  set: Set<HeadlineDesignVariant>
): number {
  if (!pageUsage) return 0;
  let total = 0;
  for (const [k, v] of pageUsage.entries()) {
    if (set.has(k)) total += v;
  }
  return total;
}

/**
 * Selects a clean, story-appropriate headline design automatically.
 * - Never places solid reverse banners (framed_banner / reverse_ribbon_banner) on Page 1.
 * - Rotates classic broadsheet lead styles cleanly day-to-day using `daySeed`.
 * - Strictly limits expressive designs (max 2 per page; max 1 subtle on Page 1) and
 *   high-impact styles (max 1 per page) so newspapers stay clean and authoritative.
 */
export function selectSmartHeadlineVariant(
  input: SmartHeadlineMatchInput,
  pageUsage?: Map<HeadlineDesignVariant, number>
): HeadlineDesignVariant {
  const pageNumber = input.pageNumber ?? 1;
  const isFrontPage = pageNumber === 1;
  const daySeed = Number.isFinite(input.daySeed) ? Math.abs(Math.trunc(input.daySeed as number)) : 0;

  if (
    input.isVariantOverridden &&
    input.overrideVariant &&
    PRESET_MAP.has(input.overrideVariant as HeadlineDesignVariant)
  ) {
    const requested = input.overrideVariant as HeadlineDesignVariant;
    if (isFrontPage && PAGE1_BANNED_STYLE_SET.has(requested)) {
      return 'classic_banner_double_rule';
    }
    return requested;
  }

  const cols = Math.max(1, input.columnSpan || 1);
  const blockIndex = input.blockIndex ?? 0;
  const isSpecialBlock = Boolean(input.isSpecialBlock);
  const combinedText = `${input.category || ''} ${input.kicker || ''} ${input.title || ''} ${input.subheadline || ''}`.trim();

  const maxExpressiveForPage = isFrontPage ? 1 : 2;
  const maxHighImpactForPage = isFrontPage ? 0 : 1;

  const canUseVariant = (variant: HeadlineDesignVariant): boolean => {
    if (isFrontPage && PAGE1_BANNED_STYLE_SET.has(variant)) return false;
    const preset = getHeadlineStylePreset(variant);
    if (preset.minCols && cols < preset.minCols) return false;
    if (pageUsage) {
      if (preset.maxPerPage !== undefined) {
        const used = pageUsage.get(variant) || 0;
        if (used >= preset.maxPerPage) return false;
      }
      if (EXPRESSIVE_STYLE_SET.has(variant)) {
        if (countUsedInSet(pageUsage, EXPRESSIVE_STYLE_SET) >= maxExpressiveForPage) {
          return false;
        }
      }
      if (HIGH_IMPACT_STYLE_SET.has(variant)) {
        if (countUsedInSet(pageUsage, HIGH_IMPACT_STYLE_SET) >= maxHighImpactForPage) {
          return false;
        }
      }
    }
    return true;
  };

  // Match beat/tone patterns by priority — ONLY when page expressive budget allows!
  // For LEAD stories, skip the generic classic_banner_double_rule keyword rule so the lead
  // headline genuinely rotates day-to-day across authoritative broadsheet designs.
  for (const rule of BEAT_PATTERNS) {
    if (input.layoutRole === 'LEAD' && rule.variant === 'classic_banner_double_rule') continue;
    if (rule.requiresCols && cols < rule.requiresCols) continue;
    if (rule.regex.test(combinedText)) {
      if (canUseVariant(rule.variant)) {
        return rule.variant;
      }
    }
  }

  // Front-page lead -> Clean, open newsprint authority rotating across classic broadsheet designs by daySeed
  // (NEVER solid reverse dark/maroon banner on Page 1!)
  if (input.layoutRole === 'LEAD') {
    if (isFrontPage) {
      if (cols >= 3) {
        const leadRotation: HeadlineDesignVariant[] = [
          'classic_banner_double_rule',
          'top_double_rule',
          'dual_tone_contrast',
          'classic_editorial',
          'left_accent_rule',
        ];
        return leadRotation[daySeed % leadRotation.length];
      }
      return (input.title || '').includes(':') ? 'dual_tone_contrast' : (daySeed % 2 === 0 ? 'top_double_rule' : 'left_accent_rule');
    }
    if (!isSpecialBlock && cols >= 3) {
      const innerLeadRotation: HeadlineDesignVariant[] = [
        'classic_banner_double_rule',
        'top_double_rule',
        'dual_tone_contrast',
        'left_accent_rule',
      ];
      const pick = innerLeadRotation[(daySeed + pageNumber) % innerLeadRotation.length];
      if (canUseVariant(pick)) return pick;
    }
    return (input.title || '').includes(':') ? 'dual_tone_contrast' : 'top_double_rule';
  }

  // Special boxed blocks stay calm and editorial so box borders & headlines never clash
  if (isSpecialBlock) {
    const specialVariants: HeadlineDesignVariant[] = [
      'top_double_rule',
      'left_accent_rule',
      'classic_editorial',
    ];
    return specialVariants[(blockIndex + pageNumber + daySeed) % specialVariants.length];
  }

  // Features stay refined and uncluttered
  if (input.layoutRole === 'FEATURE') {
    if (canUseVariant('classic_editorial_vintage')) {
      return 'classic_editorial_vintage';
    }
    return 'top_double_rule';
  }

  // Colon headlines look crisp in Dual-Tone Contrast or Strapline
  if ((input.title || '').includes(':') && cols >= 2) {
    return (blockIndex + pageNumber + daySeed) % 2 === 0 ? 'dual_tone_contrast' : 'strap_punchline';
  }

  // Clean broadsheet rotation for the majority of stories (zero visual clutter)
  const cleanRotation: HeadlineDesignVariant[] = [
    'classic_editorial',
    'left_accent_rule',
    'top_double_rule',
    'classic_editorial',
    'strap_punchline',
    'dual_tone_contrast',
    'left_accent_rule',
    'classic_editorial',
  ];
  return cleanRotation[(blockIndex * 3 + pageNumber * 2 + daySeed) % cleanRotation.length];
}

/**
 * Page-aware smart allocator: keeps every page clean, calm, and broadsheet-grade.
 * Expressive designs are applied sparingly (max 1 subtle on Page 1, max 2 on inside pages)
 * and solid reverse banners are strictly reserved for inside pages (Page 2+).
 */
export function allocatePageHeadlineVariants(
  blocks: Array<SmartHeadlineMatchInput & { placementId?: string; continuedFromPage?: number; styleVariant?: string }>,
  pageNumber: number,
  daySeed?: number
): Map<number, HeadlineDesignVariant> {
  const result = new Map<number, HeadlineDesignVariant>();
  const usage = new Map<HeadlineDesignVariant, number>();
  const isFrontPage = pageNumber === 1;

  // Pass 1: honor explicit locked overrides (still enforcing Page 1 solid banner ban)
  blocks.forEach((b, idx) => {
    if (b.continuedFromPage || b.styleVariant === 'pocket_cartoon') return;
    if (b.isVariantOverridden && b.overrideVariant && PRESET_MAP.has(b.overrideVariant as HeadlineDesignVariant)) {
      let v = b.overrideVariant as HeadlineDesignVariant;
      if (isFrontPage && PAGE1_BANNED_STYLE_SET.has(v)) {
        v = 'classic_banner_double_rule';
      }
      result.set(idx, v);
      usage.set(v, (usage.get(v) || 0) + 1);
    }
  });

  // Pass 2: assign LEAD & high-priority blocks first so key stories receive clean hierarchy
  const indices = blocks
    .map((b, idx) => ({
      idx,
      score:
        (b.layoutRole === 'LEAD' ? 1000 : b.layoutRole === 'SECONDARY_LEAD' ? 700 : b.layoutRole === 'FEATURE' ? 500 : 100) +
        (b.columnSpan || 1) * 40 +
        (b.editorialPriority || 0) * 10 -
        idx,
    }))
    .sort((a, b) => b.score - a.score);

  for (const { idx } of indices) {
    if (result.has(idx)) continue;
    const b = blocks[idx];
    if (!b || b.continuedFromPage || b.styleVariant === 'pocket_cartoon') continue;
    const chosen = selectSmartHeadlineVariant(
      { ...b, blockIndex: idx, pageNumber, daySeed: b.daySeed ?? daySeed },
      usage
    );
    result.set(idx, chosen);
    usage.set(chosen, (usage.get(chosen) || 0) + 1);
  }

  return result;
}
