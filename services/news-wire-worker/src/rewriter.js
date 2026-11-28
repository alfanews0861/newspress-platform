/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Editorial Headline & Faithfulness-Preserving Rewriter for NewsPress Wire Worker.
 * Uses @google/genai free-tier high-quota light models (gemini-3.1-flash-lite ->
 * gemini-4-hydrogen) with multi-project API key rotation and structured JSON output.
 */

import { Type } from '@google/genai';
import { getKeyPool } from './keyPool.js';

const LANGUAGE_NAMES = {
  en: 'English',
  te: 'Telugu (తెలుగు)',
  hi: 'Hindi (हिन्दी)',
  ta: 'Tamil (தமிழ்)',
  kn: 'Kannada (ಕನ್ನಡ)',
  ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)',
  bn: 'Bengali (বাংলা)',
  gu: 'Gujarati (ગુજરાતી)',
  or: 'Odia (ଓଡ଼ିଆ)',
  pa: 'Punjabi (ਪੰਜਾਬੀ)',
};

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    headline: {
      type: Type.STRING,
      description: 'A punchy, authoritative, front-page newspaper headline in the target language.',
    },
    shortDescription: {
      type: Type.STRING,
      description: 'A crisp 1-2 sentence lead summary (140-260 characters) in the target language.',
    },
    bodyContent: {
      type: Type.STRING,
      description:
        'Complete multi-paragraph newspaper article rewrite in the target language separated by double newlines (\\n\\n). Preserves every fact, name, number, date, location, and quote accurately without inventing facts.',
    },
    district: {
      type: Type.STRING,
      description: 'Primary Indian city or district referenced in the story in English (or "Pan-India").',
    },
    state: {
      type: Type.STRING,
      description: 'Primary Indian state referenced in the story in English (or "India").',
    },
    storyType: {
      type: Type.STRING,
      description: 'One of: breaking, developing, exclusive, feature, routine.',
    },
    imageCaption: {
      type: Type.STRING,
      description: 'A concise editorial photograph caption in the target language (max 140 chars).',
    },
    newsScore: {
      type: Type.INTEGER,
      description:
        'Editorial importance score from 1 to 100 (85-100: major Front Page lead/breaking/statewide policy; 65-84: strong State/Politics/Development/Employment story; 45-64: District/Business/Tech; 1-44: routine brief).',
    },
    editorialCategory: {
      type: Type.STRING,
      description:
        'Best matching beat category from: Front Page (A1), Politics & Governance, Employment & Jobs, Development & Infrastructure, Welfare & Public Interest, Crime & Law, Business & Economy, Agriculture & Rural, Education & Health, Science & Tech, National & World, Cinema & Entertainment, Sports, District & Local, General.',
    },
    editorialStance: {
      type: Type.STRING,
      description:
        'Editorial framing/angle of the report: pro_government (highlights government achievements/schemes), anti_government (criticism/protest/allegations against ruling government), public_interest (jobs, civic problems, welfare, consumer alerts, health), opposition_voice (opposition party statements), or neutral.',
    },
    politicalParty: {
      type: Type.STRING,
      description:
        'Primary political party featured or named in the story (e.g., TDP, YSRCP, JSP, BRS, BJP, INC, CPI, CPM, AIMIM, AAP), or "None" if non-political.',
    },
    publicInterestScore: {
      type: Type.INTEGER,
      description:
        'How directly this news affects ordinary citizens (jobs, prices, welfare, health, education, civic amenities) from 1 to 100.',
    },
    targetPageHint: {
      type: Type.INTEGER,
      description:
        'Suggested page number (1 to 8) in an 8-page broadsheet: 1=Front Page Lead, 2=Politics & Governance, 3=National/World/Employment/Education, 4=Development/Economy/Welfare/Agriculture, 5-7=District/Local/Crime, 8=Cinema & Sports.',
    },
    editorialTags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '2 to 5 concise lowercase English classification tags (e.g., employment, development, welfare, pro_government, anti_government, public_interest, elections, farmers).',
    },
    isCleanEditorialPhoto: {
      type: Type.BOOLEAN,
      description:
        'True ONLY if the attached image is a clean editorial news photograph with NO overlaid channel/newspaper logos, watermarks, corner badges, designed text banners, baked-in headlines, promotional posters, or standalone emblems/logos. False if it has any logos or designed text.',
    },
  },
  required: [
    'headline',
    'shortDescription',
    'bodyContent',
    'district',
    'state',
    'storyType',
    'imageCaption',
    'newsScore',
    'editorialCategory',
    'editorialStance',
    'politicalParty',
    'publicInterestScore',
    'targetPageHint',
    'editorialTags',
    'isCleanEditorialPhoto',
  ],
};

function normalizeStoryType(val) {
  const allowed = new Set(['breaking', 'developing', 'exclusive', 'feature', 'routine']);
  const lower = String(val || 'routine').toLowerCase().trim();
  return allowed.has(lower) ? lower : 'routine';
}

function normalizeEditorialStance(val) {
  const allowed = new Set(['pro_government', 'anti_government', 'public_interest', 'opposition_voice', 'neutral']);
  const lower = String(val || 'neutral').toLowerCase().trim();
  return allowed.has(lower) ? lower : 'neutral';
}

function clampScore(val, fallback = 55) {
  const num = Number(val);
  if (Number.isNaN(num)) return fallback;
  return Math.max(1, Math.min(100, Math.round(num)));
}

function stripJsonCodeFence(raw) {
  return String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

/**
 * Rewrites a scraped story with a punchy newspaper headline and faithful full-body copy
 * strictly in the configured target language without altering factual meaning.
 * Automatically rotates across all configured free-tier project API keys and light models.
 */
export async function rewriteStoryForMarketplace({
  originalTitle,
  originalDescription,
  bodyText,
  languageCode,
  category,
  regionTag,
  sourceName,
  imageBase64,
  imageMimeType,
}) {
  const pool = getKeyPool();
  const targetLanguage = LANGUAGE_NAMES[languageCode] || 'English';
  const maxInputChars = Math.max(2500, Math.min(10000, Number(process.env.REWRITER_MAX_INPUT_CHARS || 7500)));

  const systemInstruction = [
    'You are a senior Chief Sub-Editor at a premier Indian national and regional newspaper wire desk.',
    `Your job is to rewrite incoming news reports strictly in ${targetLanguage} for print and digital newspaper syndication.`,
    'MANDATORY EDITORIAL RULES:',
    '1. PUNCHY HEADLINE: Craft an attention-grabbing, crisp, authoritative newspaper punch headline (max 110 characters) that captures the core news angle immediately.',
    '2. ZERO MEANING CHANGE: Preserve 100% of the factual meaning, names, designations, dates, numbers, amounts, locations, and attributions from the source text. Never fabricate quotes, statistics, or claims not present in the source.',
    '3. FRESH ORIGINAL PROSE: Completely rewrite the sentences in clean, natural journalistic inverted-pyramid newspaper style so it is never a verbatim copy.',
    '4. COMPLETE MULTI-PARAGRAPH BODY: Produce 3 to 6 well-structured paragraphs separated by blank lines (\\n\\n).',
    `5. STRICT LANGUAGE: Write headline, shortDescription, bodyContent, and imageCaption strictly in ${targetLanguage}. Write district and state in standard English.`,
    '6. NEUTRAL ATTRIBUTION: Do not mention AI, bots, scraping, or source website branding inside the rewritten copy.',
    '7. EDITORIAL CLASSIFICATION & SCORING: Accurately assign newsScore (1-100), editorialCategory (e.g. Employment & Jobs, Development & Infrastructure, Welfare & Public Interest, Politics & Governance, Crime & Law, Cinema & Entertainment, Sports, District & Local), editorialStance (pro_government, anti_government, public_interest, opposition_voice, neutral), politicalParty (exact party name or None), publicInterestScore (1-100), targetPageHint (1-8), and editorialTags.',
    '8. IMAGE LOGO/TEXT FILTER: If an image is attached, inspect it carefully. Set isCleanEditorialPhoto = false if the image has ANY overlaid channel/website/newspaper logos, watermarks, designed text banners, headlines/captions baked onto the image, promotional posters, or standalone emblems/logos. Set isCleanEditorialPhoto = true ONLY if it is a clean news photograph without overlaid logos or designed text (if no image is attached, set true).',
  ].join('\n');

  const userPrompt = [
    `Target Language: ${targetLanguage} (${languageCode})`,
    `Target Beat Category: ${category}`,
    `Default Region Tag: ${regionTag || 'Pan-India'}`,
    `Wire Source Reference: ${sourceName}`,
    '',
    '--- ORIGINAL HEADLINE ---',
    originalTitle,
    '',
    '--- ORIGINAL SUMMARY ---',
    originalDescription || '(none)',
    '',
    '--- ORIGINAL BODY ---',
    String(bodyText || '').slice(0, maxInputChars),
  ].join('\n');

  try {
    const { result: parsed, keyLabel, model } = await pool.executeWithRotation(
      async ({ client, model: activeModel, thinkingConfig }) => {
        const config = {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          ...(thinkingConfig ? { thinkingConfig } : {}),
        };

        const contents =
          imageBase64 && imageMimeType
            ? [
                {
                  role: 'user',
                  parts: [
                    { text: userPrompt },
                    { inlineData: { mimeType: imageMimeType, data: imageBase64 } },
                  ],
                },
              ]
            : userPrompt;

        const response = await client.models.generateContent({
          model: activeModel,
          contents,
          config,
        });

        const rawText = stripJsonCodeFence(response.text);
        if (!rawText) {
          throw new Error('Model returned empty response');
        }

        return JSON.parse(rawText);
      }
    );

    const headline = String(parsed.headline || originalTitle).trim().slice(0, 220);
    const shortDescription = String(parsed.shortDescription || originalDescription || headline)
      .trim()
      .slice(0, 500);
    const bodyContent = String(parsed.bodyContent || bodyText).trim().slice(0, 15000);
    const district = String(parsed.district || regionTag || 'Pan-India').trim().slice(0, 80);
    const state = String(parsed.state || 'India').trim().slice(0, 80);
    const storyType = normalizeStoryType(parsed.storyType);
    const imageCaption = String(parsed.imageCaption || headline).trim().slice(0, 200);
    const newsScore = clampScore(parsed.newsScore, storyType === 'breaking' ? 88 : 58);
    const publicInterestScore = clampScore(parsed.publicInterestScore, 60);
    const editorialCategory = String(parsed.editorialCategory || category || 'General').trim().slice(0, 80);
    const editorialStance = normalizeEditorialStance(parsed.editorialStance);
    const politicalParty = String(parsed.politicalParty || 'None').trim().slice(0, 40) || 'None';
    const rawPageHint = Number(parsed.targetPageHint);
    const targetPageHint = Number.isNaN(rawPageHint) ? 4 : Math.max(1, Math.min(8, Math.round(rawPageHint)));
    const editorialTags = Array.isArray(parsed.editorialTags)
      ? parsed.editorialTags.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 6)
      : [];
    const isCleanEditorialPhoto = parsed.isCleanEditorialPhoto !== false;

    const wordCount = Math.max(
      60,
      bodyContent
        .split(/\s+/)
        .filter(Boolean).length
    );

    return {
      headline,
      shortDescription,
      bodyContent,
      district,
      state,
      storyType,
      imageCaption,
      newsScore,
      publicInterestScore,
      editorialCategory,
      editorialStance,
      politicalParty,
      targetPageHint,
      editorialTags,
      isCleanEditorialPhoto,
      wordCount,
      _meta: {
        keyLabel,
        model,
      },
    };
  } catch (err) {
    const wrapped = new Error(`Editorial rewrite failed: ${err?.message || err}`);
    if (err?.code) {
      wrapped.code = err.code;
    }
    throw wrapped;
  }
}
