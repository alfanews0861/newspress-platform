/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side Newspaper Edition PDF Compiler
 * Compiles planned NewspaperPage geometries directly into a press-ready multi-page
 * binary PDF on the Node.js server with embedded multi-script typography, varied
 * display fonts, two-tone balanced headlines, special highlight templates, L-wrap
 * photo scaling, commercial advertisements, and statutory imprint.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import PDFDocument from 'pdfkit';
import type { NewspaperPage, ArticlePlacement, AdvertisementPlacement } from '../types/edition';
import {
  filterAuthenticPhotoCaption,
  getLocalizedPrintLabels,
  mergeLeadAndBodyWithoutDuplication,
  resolveSingleTopAccentBlockId,
  sanitizeForeignScriptGlitches,
  splitIntoJournalisticSentences,
} from '../utils/newspaperTypographyEngine';
import { ImageLayoutEngine } from './imageLayoutEngine';
import { enforceEditionBottomFlush } from './bottomFlushSolver';
import type { PageGrid } from '../types/edition';

const MM_TO_PT = 2.8346456693;
const FONT_CACHE_DIR = path.join(os.tmpdir(), 'newspress-pdf-fonts-v2');
const SYSTEM_NOTO_DIR = '/usr/share/fonts/truetype/noto';

type ScriptFamily = 'te' | 'hi' | 'ta' | 'kn' | 'ml' | 'bn' | 'gu' | 'pa' | 'or' | 'en';

interface ScriptFontBundle {
  body: string;
  headlineDefault: string;
  headlineVariants: string[];
  displayMap: Record<string, string>;
  masthead: string;
  latinRegular: string;
  latinBold: string;
}

const SYSTEM_SCRIPT_FONTS: Record<ScriptFamily, { regular: string; bold: string; serif?: string }> = {
  te: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansTelugu-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansTelugu-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifTelugu-Regular.ttf`,
  },
  hi: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansDevanagari-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansDevanagari-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifDevanagari-Regular.ttf`,
  },
  ta: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansTamil-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansTamil-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifTamil-Regular.ttf`,
  },
  kn: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansKannada-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansKannada-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifKannada-Regular.ttf`,
  },
  ml: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansMalayalam-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansMalayalam-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifMalayalam-Regular.ttf`,
  },
  bn: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansBengali-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansBengali-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifBengali-Regular.ttf`,
  },
  gu: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansGujarati-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansGujarati-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifGujarati-Regular.ttf`,
  },
  pa: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansGurmukhi-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansGurmukhi-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifGurmukhi-Regular.ttf`,
  },
  or: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSansOriya-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSansOriya-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSansOriya-Regular.ttf`,
  },
  en: {
    regular: `${SYSTEM_NOTO_DIR}/NotoSerif-Regular.ttf`,
    bold: `${SYSTEM_NOTO_DIR}/NotoSerif-Bold.ttf`,
    serif: `${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`,
  },
};

const REMOTE_DISPLAY_FONTS: Record<string, { fileName: string; urls: string[] }> = {
  Ramabhadra: {
    fileName: 'Ramabhadra-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/ramabhadra/Ramabhadra-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ramabhadra/Ramabhadra-Regular.ttf',
    ],
  },
  Ramaraja: {
    fileName: 'Ramaraja-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/ramaraja/Ramaraja-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/ramaraja/Ramaraja-Regular.ttf',
    ],
  },
  Suranna: {
    fileName: 'Suranna-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/suranna/Suranna-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/suranna/Suranna-Regular.ttf',
    ],
  },
  SreeKrushnadevaraya: {
    fileName: 'SreeKrushnadevaraya-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/sreekrushnadevaraya/SreeKrushnadevaraya-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/sreekrushnadevaraya/SreeKrushnadevaraya-Regular.ttf',
    ],
  },
  Gidugu: {
    fileName: 'Gidugu-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/gidugu/Gidugu-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/gidugu/Gidugu-Regular.ttf',
    ],
  },
  Mallanna: {
    fileName: 'Mallanna-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/mallanna/Mallanna-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/mallanna/Mallanna-Regular.ttf',
    ],
  },
  VarelaRound: {
    fileName: 'VarelaRound-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/varelaround/VarelaRound-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/varelaround/VarelaRound-Regular.ttf',
    ],
  },
  Baloo2: {
    fileName: 'Baloo2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloo2/static/Baloo2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloo2/static/Baloo2-Regular.ttf',
    ],
  },
  BalooThambi2: {
    fileName: 'BalooThambi2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloothambi2/static/BalooThambi2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloothambi2/static/BalooThambi2-Regular.ttf',
    ],
  },
  BalooTamma2: {
    fileName: 'BalooTamma2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/balootamma2/static/BalooTamma2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/balootamma2/static/BalooTamma2-Regular.ttf',
    ],
  },
  BalooChettan2: {
    fileName: 'BalooChettan2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloochettan2/static/BalooChettan2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloochettan2/static/BalooChettan2-Regular.ttf',
    ],
  },
  BalooDa2: {
    fileName: 'BalooDa2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/balooda2/static/BalooDa2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/balooda2/static/BalooDa2-Regular.ttf',
    ],
  },
  BalooBhai2: {
    fileName: 'BalooBhai2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloobhai2/static/BalooBhai2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloobhai2/static/BalooBhai2-Regular.ttf',
    ],
  },
  BalooPaaji2: {
    fileName: 'BalooPaaji2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloopaaji2/static/BalooPaaji2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloopaaji2/static/BalooPaaji2-Regular.ttf',
    ],
  },
  BalooBhaina2: {
    fileName: 'BalooBhaina2-Regular.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/baloobhaina2/static/BalooBhaina2-Regular.ttf',
      'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/baloobhaina2/static/BalooBhaina2-Regular.ttf',
    ],
  },
  PlayfairDisplay: {
    fileName: 'PlayfairDisplay-Bold.ttf',
    urls: [
      'https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf',
      'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSerifDisplay/NotoSerifDisplay-Bold.ttf',
    ],
  },
};

function detectScriptFromText(sample: string, hintLang?: string): ScriptFamily {
  if (/[\u0C00-\u0C7F]/.test(sample)) return 'te';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(sample)) return 'ta';
  if (/[\u0C80-\u0CFF]/.test(sample)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(sample)) return 'ml';
  if (/[\u0980-\u09FF]/.test(sample)) return 'bn';
  if (/[\u0A80-\u0AFF]/.test(sample)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(sample)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(sample)) return 'or';
  const normalized = String(hintLang || '').toLowerCase().slice(0, 2);
  if (
    normalized === 'te' ||
    normalized === 'hi' ||
    normalized === 'ta' ||
    normalized === 'kn' ||
    normalized === 'ml' ||
    normalized === 'bn' ||
    normalized === 'gu' ||
    normalized === 'pa' ||
    normalized === 'or'
  ) {
    return normalized as ScriptFamily;
  }
  return 'en';
}

function getSystemFallbackPair(): { regular: string; bold: string; serifBold: string } {
  const candidates = [
    `${SYSTEM_NOTO_DIR}/NotoSerif-Regular.ttf`,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ];
  const boldCandidates = [
    `${SYSTEM_NOTO_DIR}/NotoSerif-Bold.ttf`,
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  ];
  const serifCandidates = [
    `${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`,
    `${SYSTEM_NOTO_DIR}/NotoSerif-Bold.ttf`,
    '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
  ];
  const regular = candidates.find((p) => fs.existsSync(p)) || 'Helvetica';
  const bold = boldCandidates.find((p) => fs.existsSync(p)) || 'Helvetica-Bold';
  const serifBold = serifCandidates.find((p) => fs.existsSync(p)) || bold;
  return { regular, bold, serifBold };
}

async function ensureCachedFont(cacheName: string, urls: string[], timeoutMs = 4500): Promise<string | null> {
  try {
    if (!fs.existsSync(FONT_CACHE_DIR)) {
      fs.mkdirSync(FONT_CACHE_DIR, { recursive: true });
    }
    const targetPath = path.join(FONT_CACHE_DIR, cacheName);
    if (fs.existsSync(targetPath) && fs.statSync(targetPath).size > 12000) {
      return targetPath;
    }

    for (const url of urls) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!resp.ok) continue;
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.byteLength < 12000) continue;
        const sig = buf.subarray(0, 4).toString('hex');
        if (sig === '00010000' || sig === '4f54544f' || sig === '74727565') {
          fs.writeFileSync(targetPath, buf);
          return targetPath;
        }
      } catch {
        // try next mirror
      }
    }
  } catch {
    // non-fatal; caller falls back to bundled system TTF
  }
  return null;
}

async function resolveScriptFontBundle(script: ScriptFamily): Promise<ScriptFontBundle> {
  const sysFallback = getSystemFallbackPair();
  const sysSpec = SYSTEM_SCRIPT_FONTS[script] || SYSTEM_SCRIPT_FONTS.en;

  const localRegular = fs.existsSync(sysSpec.regular) ? sysSpec.regular : sysFallback.regular;
  const localSerif = sysSpec.serif && fs.existsSync(sysSpec.serif) ? sysSpec.serif : localRegular;
  const localBold = fs.existsSync(sysSpec.bold) ? sysSpec.bold : sysFallback.bold;

  const displayMap: Record<string, string> = {};

  if (script === 'te') {
    const teKeys = ['Ramabhadra', 'Mallanna', 'VarelaRound'];
    const resolved = await Promise.all(
      teKeys.map(async (k) => {
        const spec = REMOTE_DISPLAY_FONTS[k];
        const file = spec ? await ensureCachedFont(spec.fileName, spec.urls) : null;
        return [k, file] as const;
      })
    );
    for (const [k, file] of resolved) {
      if (file) displayMap[k] = file;
    }
    const localSerifBold = `${SYSTEM_NOTO_DIR}/NotoSerifTelugu-Bold.ttf`;
    const serifHead = fs.existsSync(localSerifBold) ? localSerifBold : localSerif;
    // Strictly Mallanna for Telugu body text
    const bodyFont = displayMap.Mallanna || localRegular;
    const headlineDefault = serifHead || localBold || displayMap.Ramabhadra || localRegular;
    const headlineVariants = [
      serifHead,
      localBold,
      displayMap.Ramabhadra,
      localRegular,
    ].filter((v): v is string => Boolean(v));

    return {
      body: bodyFont,
      headlineDefault,
      headlineVariants: headlineVariants.length > 0 ? headlineVariants : [localRegular],
      displayMap,
      masthead: serifHead || localBold || displayMap.Ramabhadra || localRegular,
      latinRegular: displayMap.VarelaRound || sysFallback.regular,
      latinBold: sysFallback.bold,
    };
  }

  // Non-Telugu scripts: use rounded body TTFs (Baloo 2 suite for Indic scripts, VarelaRound for Latin)
  const roundedKeyByScript: Record<Exclude<ScriptFamily, 'te'>, string> = {
    hi: 'Baloo2',
    ta: 'BalooThambi2',
    kn: 'BalooTamma2',
    ml: 'BalooChettan2',
    bn: 'BalooDa2',
    gu: 'BalooBhai2',
    pa: 'BalooPaaji2',
    or: 'BalooBhaina2',
    en: 'VarelaRound',
  };
  const bodyKey = roundedKeyByScript[script] || 'VarelaRound';
  const [roundedBodyFile, roundedLatinFile] = await Promise.all([
    REMOTE_DISPLAY_FONTS[bodyKey]
      ? ensureCachedFont(REMOTE_DISPLAY_FONTS[bodyKey].fileName, REMOTE_DISPLAY_FONTS[bodyKey].urls)
      : Promise.resolve(null),
    bodyKey !== 'VarelaRound' && REMOTE_DISPLAY_FONTS.VarelaRound
      ? ensureCachedFont(REMOTE_DISPLAY_FONTS.VarelaRound.fileName, REMOTE_DISPLAY_FONTS.VarelaRound.urls)
      : Promise.resolve(null),
  ]);
  const enMasthead = fs.existsSync(`${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`)
    ? `${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`
    : sysFallback.serifBold;

  return {
    body: roundedBodyFile || localRegular,
    headlineDefault: script === 'en' ? enMasthead : localSerif || localRegular,
    headlineVariants:
      script === 'en'
        ? [enMasthead, localBold]
        : [localSerif || localRegular, localRegular],
    displayMap,
    masthead: script === 'en' ? enMasthead : localSerif || localBold,
    latinRegular: roundedLatinFile || (script === 'en' ? roundedBodyFile : null) || sysFallback.regular,
    latinBold: sysFallback.bold,
  };
}

function isSupportedPdfImageBuffer(buf: Buffer): boolean {
  if (buf.byteLength < 16) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  return false;
}

async function loadImageBufferForPdf(
  imgUrl: string | undefined,
  workspaceRoot: string,
  safeFetch?: (rawUrl: string) => Promise<{ contentType: string; buffer: Buffer }>
): Promise<Buffer | null> {
  if (!imgUrl || typeof imgUrl !== 'string') return null;
  const trimmed = imgUrl.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('data:image/')) {
      const match = trimmed.match(/^data:image\/(jpeg|jpg|png);base64,(.+)$/i);
      if (!match) return null;
      const buf = Buffer.from(match[2], 'base64');
      return isSupportedPdfImageBuffer(buf) ? buf : null;
    }

    if (trimmed.startsWith('/') && !trimmed.startsWith('/api/')) {
      const normalizedRoot = path.resolve(workspaceRoot);
      const candidates = [
        path.resolve(normalizedRoot, 'public', trimmed.replace(/^\/+/, '')),
        path.resolve(normalizedRoot, trimmed.replace(/^\/+/, '')),
      ];
      for (const candidate of candidates) {
        if (!candidate.startsWith(normalizedRoot + path.sep)) continue;
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          const buf = fs.readFileSync(candidate);
          if (isSupportedPdfImageBuffer(buf)) return buf;
        }
      }
      return null;
    }

    if (/^https?:\/\//i.test(trimmed) && safeFetch) {
      let fetchUrl = trimmed;
      try {
        const parsed = new URL(trimmed);
        if (parsed.searchParams.get('auto') === 'format') {
          parsed.searchParams.delete('auto');
          if (!parsed.searchParams.has('fm')) parsed.searchParams.set('fm', 'jpg');
          fetchUrl = parsed.toString();
        }
      } catch {
        // keep original URL
      }
      const fetched = await safeFetch(fetchUrl);
      if (isSupportedPdfImageBuffer(fetched.buffer)) {
        return fetched.buffer;
      }
    }
  } catch {
    // Graceful skip if image cannot be embedded
  }
  return null;
}

function cleanPdfText(raw?: string): string {
  return String(raw || '')
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00AD\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * NotoSansTelugu / Indic TTFs do NOT include Latin A-Z, '&', '•', '·', '▸', '▪', or '₹' glyphs.
 * When rendering with PDFKit in an Indic TTF, any unsupported glyph renders as an empty square (□).
 * This helper splits text into Indic vs Latin/Symbol runs and switches fonts seamlessly via PDFKit
 * `{ continued: true }`, guaranteeing ZERO tofu boxes (□) anywhere in generated PDFs!
 */
const LATIN_OR_SYMBOL_RUN_RE = /([A-Za-z&•·▸▪₹|–—@%+*=<>]+)/g;

function splitScriptRuns(text: string, isIndicScript: boolean): Array<{ text: string; isLatin: boolean }> {
  if (!isIndicScript) return [{ text, isLatin: false }];
  // Normalize special arrows/bullets to clean Latin glyphs supported by NotoSerif/Helvetica
  const normalized = text
    .replace(/▸/g, '>')
    .replace(/▪/g, '•');
  const parts = normalized.split(LATIN_OR_SYMBOL_RUN_RE).filter((p) => p.length > 0);
  const runs: Array<{ text: string; isLatin: boolean }> = [];
  for (const part of parts) {
    const isLatin = /^[A-Za-z&•·|–—@%+*=<>]+$/.test(part) || /[A-Za-z&•·₹]/.test(part);
    if (runs.length > 0 && runs[runs.length - 1].isLatin === isLatin) {
      runs[runs.length - 1].text += part;
    } else {
      runs.push({ text: part, isLatin });
    }
  }
  return runs.length > 0 ? runs : [{ text: normalized, isLatin: false }];
}

function measureMixedWidth(
  doc: PDFKit.PDFDocument,
  text: string,
  indicFont: string,
  latinFont: string,
  fontPt: number,
  isIndicScript: boolean
): number {
  const runs = splitScriptRuns(text, isIndicScript);
  let total = 0;
  for (const r of runs) {
    doc.font(r.isLatin ? latinFont : indicFont).fontSize(r.isLatin ? fontPt * 0.92 : fontPt);
    total += doc.widthOfString(r.text);
  }
  return total;
}

function drawMixedText(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  indicFont: string,
  latinFont: string,
  fontPt: number,
  color: string,
  isIndicScript: boolean,
  options: PDFKit.Mixins.TextOptions = {}
): void {
  const cleaned = cleanPdfText(text);
  if (!cleaned) return;
  const runs = splitScriptRuns(cleaned, isIndicScript);
  doc.fillColor(color);
  if (runs.length === 1) {
    const r = runs[0];
    doc.font(r.isLatin ? latinFont : indicFont).fontSize(r.isLatin ? fontPt * 0.92 : fontPt).text(r.text, x, y, options);
    return;
  }

  // PDFKit's `{ continued: true }` collides horizontally when combined with `align: 'center' | 'right'`
  // or `lineBreak: false`. When the mixed-script string fits on a single line (or `lineBreak: false`),
  // compute exact per-run widths and place each run sequentially left-to-right at exact coordinates!
  const boxW = typeof options.width === 'number' ? options.width : 0;
  const totalW = measureMixedWidth(doc, cleaned, indicFont, latinFont, fontPt, isIndicScript);
  const canPlaceSingleLine =
    options.lineBreak === false ||
    (!options.columns && boxW > 0 && totalW <= boxW + 2);

  if (canPlaceSingleLine) {
    let curX = x;
    if (boxW > 0) {
      if (options.align === 'center') {
        curX = x + Math.max(0, (boxW - totalW) / 2);
      } else if (options.align === 'right') {
        curX = x + Math.max(0, boxW - totalW);
      }
    }
    const maxRight = boxW > 0 ? x + boxW : Infinity;
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      const sz = r.isLatin ? fontPt * 0.92 : fontPt;
      doc.font(r.isLatin ? latinFont : indicFont).fontSize(sz);
      const rw = doc.widthOfString(r.text);
      if (curX >= maxRight - 1) break;
      const avail = Number.isFinite(maxRight) ? Math.max(2, maxRight - curX) : undefined;
      const yOffset = r.isLatin ? fontPt * 0.11 : 0;
      doc.text(r.text, curX, y + yOffset, {
        width: avail,
        lineBreak: false,
        ellipsis: avail !== undefined && rw > avail,
      });
      curX += rw;
    }
    return;
  }

  // Multi-line / multi-column flow: use `continued: true` with left/justify alignment (safe in PDFKit)
  const safeMultiOpts: PDFKit.Mixins.TextOptions = {
    ...options,
    align: options.align === 'center' || options.align === 'right' ? 'left' : options.align,
  };
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    const isFirst = i === 0;
    const isLast = i === runs.length - 1;
    doc.font(r.isLatin ? latinFont : indicFont).fontSize(r.isLatin ? fontPt * 0.92 : fontPt);
    if (isFirst) {
      doc.text(r.text, x, y, { ...safeMultiOpts, continued: !isLast });
    } else {
      doc.text(r.text, { ...safeMultiOpts, continued: !isLast });
    }
  }
}

function pickHeadlineFontPath(bundle: ScriptFontBundle, hint: string | undefined, index: number): string {
  const lower = String(hint || '').toLowerCase();
  if (lower.includes('ramabhadra') && bundle.displayMap.Ramabhadra) return bundle.displayMap.Ramabhadra;
  return bundle.headlineVariants[Math.abs(index) % bundle.headlineVariants.length] || bundle.headlineDefault;
}

function fitTextToCompleteSentencesForPdfKit(
  doc: PDFKit.PDFDocument,
  rawText: string,
  colWidth: number,
  columns: number,
  maxHeight: number,
  lineGap: number
): string {
  const cleaned = cleanPdfText(rawText);
  if (!cleaned) return '';
  const safeCols = Math.max(1, columns);
  const fits = (candidate: string) =>
    doc.heightOfString(candidate, { width: colWidth, lineGap }) / safeCols <= maxHeight * 0.98;
  if (fits(cleaned)) return cleaned;

  const sentences = splitIntoJournalisticSentences(cleaned);
  if (sentences.length > 1) {
    let lo = 1;
    let hi = sentences.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const cand = sentences.slice(0, mid).join(' ');
      if (fits(cand)) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best >= 1) {
      return sentences.slice(0, best).join(' ');
    }
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  let lo = 4;
  let hi = words.length - 1;
  let bestW = Math.min(4, words.length);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cand = words.slice(0, mid).join(' ').replace(/[,;:\-]+$/, '') + '.';
    if (fits(cand)) {
      bestW = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return words.slice(0, bestW).join(' ').replace(/[,;:\-]+$/, '') + '.';
}

const PDFKIT_AKSHARA_RE =
  /(?:[\u0900-\u0D7F](?:[\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D4D][\u0900-\u0D7F])*[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962-\u0963\u0981-\u0983\u09BC\u09BE-\u09CC\u09D7\u0A01-\u0A03\u0A3C\u0A3E-\u0A4C\u0A70-\u0A71\u0A81-\u0A83\u0ABC\u0ABE-\u0ACC\u0B01-\u0B03\u0B3C\u0B3E-\u0B4C\u0B56-\u0B57\u0B82\u0BBE-\u0BCC\u0BD7\u0C00-\u0C04\u0C3E-\u0C4C\u0C55-\u0C56\u0C62-\u0C63\u0C81-\u0C83\u0CBC\u0CBE-\u0CCC\u0CD5-\u0CD6\u0D00-\u0D03\u0D3E-\u0D4C\u0D57]*)/gu;

/**
 * Splits long Indic & Latin words with a visible '-' at safe akshara/syllable boundaries
 * whenever a word overflows a justified PDFKit column and would otherwise create wide word rivers.
 */
function hyphenateForPdfKitJustify(
  doc: PDFKit.PDFDocument,
  rawText: string,
  colWidth: number,
  fontPath: string,
  fontPt: number
): string {
  const cleaned = cleanPdfText(rawText);
  if (!cleaned || colWidth < 40) return cleaned;

  doc.font(fontPath).fontSize(fontPt);
  const spaceW = doc.widthOfString(' ');
  const hyphenW = doc.widthOfString('-');

  const splitWordCandidates = (token: string): string[] => {
    const m = token.match(/^([^\p{L}\p{M}]*)([\p{L}\p{M}]+)([^\p{L}\p{M}]*)$/u);
    if (!m) return [];
    const [, lead, core, trail] = m;
    if (/[\u0900-\u0D7F]/.test(core)) {
      const aksharas = core.match(PDFKIT_AKSHARA_RE);
      if (!aksharas || aksharas.length < 4) return [];
      const splits: string[] = [];
      for (let i = 2; i <= aksharas.length - 2; i++) {
        splits.push(`${lead}${aksharas.slice(0, i).join('')}- ${aksharas.slice(i).join('')}${trail}`);
      }
      return splits;
    }
    if (/^[A-Za-z]{7,}$/.test(core)) {
      const splits: string[] = [];
      for (let i = 3; i <= core.length - 3; i++) {
        splits.push(`${lead}${core.slice(0, i)}- ${core.slice(i)}${trail}`);
      }
      return splits;
    }
    return [];
  };

  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const safeColW = colWidth * 0.91;

  const processPara = (para: string): string => {
    const tokens = para.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let lineW = 0;

    for (let idx = 0; idx < tokens.length; idx++) {
      const tok = tokens[idx];
      const w = doc.widthOfString(tok);
      const needed = lineW === 0 ? w : lineW + spaceW + w;
      if (needed <= safeColW) {
        out.push(tok);
        lineW = needed;
        continue;
      }

      const avail = lineW === 0 ? safeColW : safeColW - lineW - spaceW;
      // Only break genuinely long words (> 42% of column width) when substantial line space remains
      // so PDFKit's internal line wrapper never drifts and renders literal '- ' mid-line!
      if (w > safeColW * 0.42 && avail > Math.max(safeColW * 0.28, hyphenW * 4)) {
        const cands = splitWordCandidates(tok);
        let bestPair: [string, string] | null = null;
        for (const pairStr of cands) {
          const sp = pairStr.indexOf(' ');
          const firstPart = pairStr.slice(0, sp);
          const secondPart = pairStr.slice(sp + 1);
          const fw = doc.widthOfString(firstPart);
          if (fw <= avail * 0.88) {
            bestPair = [firstPart, secondPart];
          } else {
            break;
          }
        }
        if (bestPair) {
          out.push(bestPair[0]);
          out.push(bestPair[1]);
          lineW = doc.widthOfString(bestPair[1]);
          continue;
        }
      }

      out.push(tok);
      lineW = w;
    }

    return out.join(' ');
  };

  return paragraphs.map(processPara).join('\n');
}

function renderTwoToneHeadlineLine(
  doc: PDFKit.PDFDocument,
  line: string,
  x: number,
  y: number,
  width: number,
  fontPath: string,
  latinBoldPath: string,
  fontPt: number,
  align: 'left' | 'center',
  baseInk: string,
  contrastInk: string,
  isSecondLine: boolean,
  isIndicScript: boolean
): number {
  const trimmed = cleanPdfText(line);
  if (!trimmed) return 0;

  let effPt = fontPt;
  while (effPt > 8.5 && measureMixedWidth(doc, trimmed, fontPath, latinBoldPath, effPt, isIndicScript) > width - 4) {
    effPt -= 0.5;
  }

  doc.font(fontPath).fontSize(effPt);
  const leadingRatio = isIndicScript ? 1.28 : 1.18;
  const lineH = Math.max(effPt * leadingRatio, doc.heightOfString(trimmed, { width, lineGap: isIndicScript ? 1.6 : 1.2 }));
  const safeContrast =
    contrastInk.toLowerCase() === baseInk.toLowerCase()
      ? (baseInk.toLowerCase() === '#b91c1c' || baseInk.toLowerCase() === '#991b1b' ? '#0f172a' : '#b91c1c')
      : contrastInk;

  const ink = isSecondLine ? safeContrast : baseInk;
  drawMixedText(doc, trimmed, x, y, fontPath, latinBoldPath, effPt, ink, isIndicScript, {
    width,
    align,
    lineGap: isIndicScript ? 1.6 : 1.2,
  });
  return lineH;
}

export interface CompileEditionPdfParams {
  editionId: string;
  brandName: string;
  brandLanguage?: string;
  brandMasthead?: {
    title?: string;
    tagline?: string;
    subtitle?: string;
    leftEar?: string;
    rightEar?: string;
    fontSize?: number;
    accentColor?: string;
  };
  brandColors?: {
    primary?: string;
    accent?: string;
  };
  editionsList?: string[];
  rniNumber?: string;
  paperFormat?: string;
  gridMargins?: { top: number; bottom: number; left: number; right: number };
  editionDate: string;
  widthMm: number;
  heightMm: number;
  pageWidthPx: number;
  pageHeightPx: number;
  pages: NewspaperPage[];
  imprintText?: string;
  workspaceRoot: string;
  safeImageFetcher?: (rawUrl: string) => Promise<{ contentType: string; buffer: Buffer }>;
}

export interface CompiledEditionPdfResult {
  pdfBuffer: Buffer;
  sizeBytes: number;
  pageCount: number;
}

export async function compileEditionPagesToPdfBuffer(
  params: CompileEditionPdfParams
): Promise<CompiledEditionPdfResult> {
  const rawPages = Array.isArray(params.pages) ? params.pages : [];
  if (rawPages.length === 0) {
    throw new Error('Cannot compile PDF: no planned pages provided.');
  }

  const widthMm = Math.max(180, Math.min(600, Number(params.widthMm) || 350));
  const heightMm = Math.max(240, Math.min(800, Number(params.heightMm) || 540));
  const pageWidthPt = widthMm * MM_TO_PT;
  const pageHeightPt = heightMm * MM_TO_PT;
  const pxW = Math.max(600, Number(params.pageWidthPx) || 1323);
  const pxH = Math.max(800, Number(params.pageHeightPx) || 2041);
  const sx = pageWidthPt / pxW;
  const sy = pageHeightPt / pxH;
  const scaleFont = (px: number) => Math.max(6.2, px * ((sx + sy) / 2));

  // Final server-side bottom-flush safety seal so even cached/legacy payloads export with zero blank bottom gaps
  const colCount = params.paperFormat === 'tabloid' ? 5 : 8;
  const mTop = params.gridMargins?.top ?? 24;
  const mBottom = params.gridMargins?.bottom ?? 24;
  const mLeft = params.gridMargins?.left ?? 22;
  const mRight = params.gridMargins?.right ?? 22;
  const contentWpx = Math.max(200, pxW - mLeft - mRight);
  const gutterPx = 10;
  const serverGrid: PageGrid = {
    pageWidth: pxW,
    pageHeight: pxH,
    margins: { top: mTop, right: mRight, bottom: mBottom, left: mLeft },
    contentWidth: contentWpx,
    contentHeight: Math.max(300, pxH - mTop - mBottom),
    columnCount: colCount,
    columnWidth: (contentWpx - gutterPx * (colCount - 1)) / colCount,
    gutterWidth: gutterPx,
    baselineGrid: 12,
  };
  const sealedResult = enforceEditionBottomFlush({
    pages: rawPages,
    grid: serverGrid,
    brandName: params.brandName || 'Daily Press Dispatch',
    brandLanguage: params.brandLanguage || 'en',
    paperFormat: params.paperFormat || 'broadsheet',
    maxIterations: 6,
  });
  const pages = sealedResult.pages;

  // Resolve primary script font bundle (with static Indic display TTFs)
  const textSample = [
    params.brandName,
    ...pages.flatMap((p) => (p.blocks || []).slice(0, 6).map((b) => `${b.articleTitle || ''} ${b.leadParagraph || ''}`)),
  ].join(' ');
  const detectedScript = detectScriptFromText(textSample, params.brandLanguage);
  const fontBundle = await resolveScriptFontBundle(detectedScript);

  // Preload unique photos (cap increased so extra gap-filled stories also retain photos)
  const imageUrls = new Set<string>();
  for (const p of pages) {
    for (const b of p.blocks || []) {
      if (b.imageUrl && b.imagePlacement !== 'none' && b.effectivePhotoPlacement !== 'none') {
        imageUrls.add(b.imageUrl);
      }
    }
    for (const ad of p.adPlacements || []) {
      if (ad.imageUrl) imageUrls.add(ad.imageUrl);
    }
  }
  const imageBufferMap = new Map<string, Buffer>();
  const urlList = Array.from(imageUrls).slice(0, 240);
  // Load in bounded concurrent batches of 16 so every story across all pages (including pages 6-8+) gets its photograph
  const BATCH_SIZE = 16;
  for (let i = 0; i < urlList.length; i += BATCH_SIZE) {
    const batch = urlList.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (url) => {
        const buf = await loadImageBufferForPdf(url, params.workspaceRoot, params.safeImageFetcher);
        if (buf) imageBufferMap.set(url, buf);
      })
    );
  }

  const formatIndianEditionDate = (rawDate: string): string => {
    const trimmed = String(rawDate || '').trim();
    const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    try {
      const d = new Date(trimmed);
      if (!Number.isNaN(d.getTime())) {
        return new Intl.DateTimeFormat('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }).format(d);
      }
    } catch {}
    return trimmed;
  };
  const displayEditionDate = formatIndianEditionDate(params.editionDate);

  return new Promise<CompiledEditionPdfResult>((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      compress: true,
      info: {
        Title: `${params.brandName} — ${displayEditionDate}`,
        Author: params.brandName,
        Subject: `Print Edition (${displayEditionDate})`,
        Creator: 'YouPress Print Edition Server',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('error', (err) => reject(err));
    doc.on('end', () => {
      const pdfBuffer = Buffer.concat(chunks);
      resolve({
        pdfBuffer,
        sizeBytes: pdfBuffer.byteLength,
        pageCount: pages.length,
      });
    });

    const totalPages = pages.length;
    const marginX = (params.gridMargins?.left ?? 36) * sx;
    const rightMarginX = (params.gridMargins?.right ?? 36) * sx;
    const contentW = pageWidthPt - marginX - rightMarginX;
    const primaryColor = params.brandColors?.primary || '#0f172a';
    const accentColor = params.brandMasthead?.accentColor || params.brandColors?.accent || '#b91c1c';

    const isIndicDoc = detectedScript !== 'en';

    const formatLocalizedEditionDate = (rawDate: string): string => {
      const trimmed = String(rawDate || '').trim();
      let d: Date | null = null;
      const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) {
        d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      } else {
        const parsed = new Date(trimmed);
        if (!Number.isNaN(parsed.getTime())) d = parsed;
      }
      if (d && !Number.isNaN(d.getTime())) {
        if (detectedScript === 'te') {
          const daysTe = ['ఆదివారం', 'సోమవారం', 'మంగళవారం', 'బుధవారం', 'గురువారం', 'శుక్రవారం', 'శనివారం'];
          const monthsTe = [
            'జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్',
            'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్',
          ];
          return `${daysTe[d.getDay()]}, ${d.getDate()} ${monthsTe[d.getMonth()]} ${d.getFullYear()}`;
        }
        return displayEditionDate;
      }
      return displayEditionDate;
    };
    const localizedDateStr = formatLocalizedEditionDate(params.editionDate);

    for (let idx = 0; idx < totalPages; idx++) {
      const page = pages[idx];
      const pNum = page.pageNumber || idx + 1;
      const isFirst = pNum === 1;
      const isLast = pNum === totalPages;
      const sectionLabel = cleanPdfText(page.sectionName || (isFirst ? 'Front Page' : `Page ${pNum}`));
      const pageWord = page.localizedPageLabels?.pageWord || 'Page';
      const dailyEditionLabel = page.localizedPageLabels?.dailyEdition || 'Daily Edition';
      const cleanBrandLabel = isIndicDoc
        ? cleanPdfText(params.brandMasthead?.title || params.brandName.replace(/\s*\([A-Za-z0-9\s-]+\)/g, ''))
        : cleanPdfText(params.brandMasthead?.title || params.brandName);

      doc.addPage({
        size: [pageWidthPt, pageHeightPt],
        margin: 0,
      });

      // Crisp newsprint background
      doc.rect(0, 0, pageWidthPt, pageHeightPt).fill('#ffffff');

      // 1. Broadsheet Masthead (Page 1) with Classic Flat-Print Ear Panels or Oxford Folio Header (Inner Pages)
      if (isFirst) {
        const mhTop = (params.gridMargins?.top ?? 18) * sy;
        const mhBottom = mhTop + 154 * sy;
        const earW = contentW * 0.17;
        const earH = 104 * sy;
        const earY = mhTop + 6 * sy;
        const titleBoxX = marginX + earW + 10 * sx;
        const titleBoxW = contentW - (earW + 10 * sx) * 2;

        // Left Ear Box (Booked Ear Ad if present -> else Classic Edition Box)
        doc.rect(marginX, earY, earW, earH).lineWidth(0.85).fillAndStroke('#ffffff', '#0f172a');
        doc.moveTo(marginX + 6 * sx, earY + 18 * sy).lineTo(marginX + earW - 6 * sx, earY + 18 * sy).lineWidth(1.2).strokeColor('#991b1b').stroke();
        drawMixedText(
          doc,
          detectedScript === 'te' ? 'దినపత్రిక ప్రధాన సంచిక' : 'DAILY EDITION',
          marginX + 6 * sx,
          earY + 5 * sy,
          fontBundle.body,
          fontBundle.latinBold,
          scaleFont(8.2),
          '#991b1b',
          isIndicDoc,
          { width: earW - 12 * sx, lineBreak: false, ellipsis: true }
        );
        drawMixedText(
          doc,
          params.brandMasthead?.leftEar || dailyEditionLabel,
          marginX + 6 * sx,
          earY + 28 * sy,
          fontBundle.body,
          fontBundle.latinRegular,
          scaleFont(9.6),
          '#0f172a',
          isIndicDoc,
          { width: earW - 12 * sx, height: earH - 50 * sy, align: 'left', ellipsis: true }
        );
        doc.moveTo(marginX + 6 * sx, earY + earH - 18 * sy).lineTo(marginX + earW - 6 * sx, earY + earH - 18 * sy).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
        drawMixedText(
          doc,
          `${detectedScript === 'te' ? 'బ్రాడ్‌షీట్' : 'Broadsheet'}  |  ${totalPages} ${detectedScript === 'te' ? 'పేజీలు' : 'Pages'}`,
          marginX + 6 * sx,
          earY + earH - 14 * sy,
          fontBundle.body,
          fontBundle.latinRegular,
          scaleFont(7.6),
          '#334155',
          isIndicDoc,
          { width: earW - 12 * sx, lineBreak: false, ellipsis: true }
        );

        // Right Ear Box (Booked Ear Ad if present -> else Classic Gold/Silver Bullion Box)
        const rx = pageWidthPt - rightMarginX - earW;
        doc.rect(rx, earY, earW, earH).lineWidth(0.85).fillAndStroke('#ffffff', '#0f172a');
        doc.moveTo(rx + 6 * sx, earY + 18 * sy).lineTo(rx + earW - 6 * sx, earY + 18 * sy).lineWidth(1.2).strokeColor('#991b1b').stroke();
        drawMixedText(
          doc,
          detectedScript === 'te' ? 'బంగారం • వెండి ధరలు' : 'GOLD • SILVER RATES',
          rx + 6 * sx,
          earY + 5 * sy,
          fontBundle.body,
          fontBundle.latinBold,
          scaleFont(8.2),
          '#991b1b',
          isIndicDoc,
          { width: earW - 12 * sx, lineBreak: false, ellipsis: true }
        );
        const bullionLines =
          detectedScript === 'te'
            ? [
                ['24K బంగారం (10గ్రా)', 'Rs.81,450'],
                ['22K బంగారం (10గ్రా)', 'Rs.74,650'],
                ['వెండి (1 కిలో)', 'Rs.96,200'],
              ]
            : [
                ['24K Gold (10g)', 'Rs.81,450'],
                ['22K Gold (10g)', 'Rs.74,650'],
                ['Silver (1kg)', 'Rs.96,200'],
              ];
        bullionLines.forEach(([lbl, val], bi) => {
          const rowY = earY + (25 + bi * 19) * sy;
          drawMixedText(doc, lbl, rx + 6 * sx, rowY, fontBundle.body, fontBundle.latinRegular, scaleFont(7.8), '#0f172a', isIndicDoc, {
            width: earW * 0.58,
            lineBreak: false,
            ellipsis: true,
          });
          drawMixedText(doc, val, rx + earW * 0.55, rowY, fontBundle.body, fontBundle.latinBold, scaleFont(7.8), '#0f172a', isIndicDoc, {
            width: earW * 0.41,
            align: 'right',
            lineBreak: false,
          });
        });
        doc.moveTo(rx + 6 * sx, earY + earH - 18 * sy).lineTo(rx + earW - 6 * sx, earY + earH - 18 * sy).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
        drawMixedText(
          doc,
          detectedScript === 'te' ? 'సూచిక ధరలు (GST అదనం)' : 'Indicative Spot Rates (INR)',
          rx + 6 * sx,
          earY + earH - 14 * sy,
          fontBundle.body,
          fontBundle.latinRegular,
          scaleFont(7.2),
          '#475569',
          isIndicDoc,
          { width: earW - 12 * sx, lineBreak: false, ellipsis: true }
        );

        // Center Masthead Motto + Commanding Title
        drawMixedText(
          doc,
          detectedScript === 'te' ? 'సత్యమేవ జయతే   |   విశ్వసనీయ దినపత్రిక   |   నిజమే మా బలం' : 'ESTD. JOURNALISM  |  INDEPENDENT DAILY CHRONICLE',
          titleBoxX,
          earY + 2 * sy,
          fontBundle.body,
          fontBundle.latinRegular,
          scaleFont(8.4),
          '#334155',
          isIndicDoc,
          { width: titleBoxW, align: 'center', lineBreak: false, ellipsis: true }
        );
        doc.moveTo(titleBoxX, earY + 15 * sy).lineTo(titleBoxX + titleBoxW, earY + 15 * sy).lineWidth(0.6).strokeColor('#cbd5e1').stroke();

        const mastheadText = cleanBrandLabel;
        let mhFontPt = scaleFont(Math.max(46, Math.min(72, params.brandMasthead?.fontSize || 62)));
        while (mhFontPt > scaleFont(24) && measureMixedWidth(doc, mastheadText, fontBundle.masthead, fontBundle.latinBold, mhFontPt, isIndicDoc) > titleBoxW - 10) {
          mhFontPt -= 1.5;
        }
        drawMixedText(
          doc,
          mastheadText,
          titleBoxX,
          earY + 24 * sy,
          fontBundle.masthead,
          fontBundle.latinBold,
          mhFontPt,
          primaryColor === '#0f172a' && isIndicDoc ? '#991b1b' : primaryColor,
          isIndicDoc,
          { width: titleBoxW, align: 'center', lineBreak: false, ellipsis: true }
        );

        // Metadata bar + Oxford Double Press Rule
        const metaRuleY = mhBottom - 36 * sy;
        doc.moveTo(marginX, metaRuleY).lineTo(pageWidthPt - rightMarginX, metaRuleY).lineWidth(1.8).strokeColor('#0f172a').stroke();

        const editionsText =
          params.editionsList && params.editionsList.length > 0
            ? params.editionsList
                .map((ed) => (isIndicDoc ? String(ed).replace(/\s*\([A-Za-z0-9\s-]+\)/g, '').trim() : String(ed).trim()))
                .filter(Boolean)
                .slice(0, 6)
                .join(' • ')
            : sectionLabel;
        const rawRniClean = cleanPdfText(params.rniNumber || '').replace(/^RNI\s*No\.?:?\s*/i, '').trim();
        const rniText = rawRniClean ? `RNI No: ${rawRniClean}` : '';

        drawMixedText(doc, editionsText, marginX + 2, metaRuleY + 4 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8.4), '#1e293b', isIndicDoc, {
          width: contentW * 0.72,
          align: 'left',
          lineBreak: false,
          ellipsis: true,
        });
        if (rniText) {
          drawMixedText(doc, rniText, marginX + contentW * 0.72, metaRuleY + 4 * sy, fontBundle.body, fontBundle.latinBold, scaleFont(8.0), '#0f172a', isIndicDoc, {
            width: contentW * 0.28 - 2,
            align: 'right',
            lineBreak: false,
          });
        }
        doc.moveTo(marginX, metaRuleY + 17 * sy).lineTo(pageWidthPt - rightMarginX, metaRuleY + 17 * sy).lineWidth(0.55).strokeColor('#cbd5e1').stroke();

        drawMixedText(doc, dailyEditionLabel, marginX + 2, metaRuleY + 20 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8.8), '#991b1b', isIndicDoc, {
          width: contentW * 0.30,
          align: 'left',
          lineBreak: false,
        });
        drawMixedText(doc, localizedDateStr, marginX + contentW * 0.30, metaRuleY + 20 * sy, fontBundle.body, fontBundle.latinBold, scaleFont(9.2), '#0f172a', isIndicDoc, {
          width: contentW * 0.40,
          align: 'center',
          lineBreak: false,
        });
        drawMixedText(doc, `${pageWord} 1 / ${totalPages}`, marginX + contentW * 0.70, metaRuleY + 20 * sy, fontBundle.body, fontBundle.latinBold, scaleFont(8.8), '#0f172a', isIndicDoc, {
          width: contentW * 0.30 - 2,
          align: 'right',
          lineBreak: false,
        });

        doc.moveTo(marginX, mhBottom - 2 * sy).lineTo(pageWidthPt - rightMarginX, mhBottom - 2 * sy).lineWidth(1.8).strokeColor('#0f172a').stroke();
        doc.moveTo(marginX, mhBottom + 0.5 * sy).lineTo(pageWidthPt - rightMarginX, mhBottom + 0.5 * sy).lineWidth(0.6).strokeColor('#991b1b').stroke();
      } else {
        const hdrTop = (params.gridMargins?.top ?? 20) * sy;
        const hdrHeight = 38 * sy;
        doc.moveTo(marginX, hdrTop).lineTo(pageWidthPt - rightMarginX, hdrTop).lineWidth(2.0).strokeColor('#0f172a').stroke();
        doc.moveTo(marginX, hdrTop + 2.8 * sy).lineTo(pageWidthPt - rightMarginX, hdrTop + 2.8 * sy).lineWidth(0.7).strokeColor('#991b1b').stroke();
        doc.moveTo(marginX, hdrTop + hdrHeight).lineTo(pageWidthPt - rightMarginX, hdrTop + hdrHeight).lineWidth(1.1).strokeColor('#0f172a').stroke();

        drawMixedText(doc, cleanBrandLabel, marginX, hdrTop + 11 * sy, fontBundle.masthead, fontBundle.latinBold, scaleFont(13), '#0f172a', isIndicDoc, {
          width: contentW * 0.35,
          align: 'left',
          lineBreak: false,
          ellipsis: true,
        });

        const badgeW = Math.min(contentW * 0.36, 260 * sx);
        const badgeX = marginX + (contentW - badgeW) / 2;
        drawMixedText(doc, sectionLabel, badgeX + 6, hdrTop + 10.5 * sy, fontBundle.body, fontBundle.latinBold, scaleFont(11.2), '#991b1b', isIndicDoc, {
          width: badgeW - 12,
          align: 'center',
          lineBreak: false,
          ellipsis: true,
        });
        doc.moveTo(badgeX + 18 * sx, hdrTop + hdrHeight - 7 * sy)
          .lineTo(badgeX + badgeW - 18 * sx, hdrTop + hdrHeight - 7 * sy)
          .lineWidth(1.0)
          .strokeColor('#991b1b')
          .stroke();

        drawMixedText(doc, `${localizedDateStr} | ${pageWord} ${pNum}`, marginX + contentW * 0.65, hdrTop + 11 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(9.8), '#0f172a', isIndicDoc, {
          width: contentW * 0.35,
          align: 'right',
          lineBreak: false,
        });
      }

      // 2. Story Blocks
      const pageBlocks = (page.blocks || []) as ArticlePlacement[];
      const singleTopAccentBlockId = resolveSingleTopAccentBlockId(pageBlocks);
      for (let bIdx = 0; bIdx < pageBlocks.length; bIdx++) {
        const b = pageBlocks[bIdx];
        const bx = (b.x || 0) * sx;
        const by = (b.y || 0) * sy;
        const bw = Math.max(32, (b.width || 180) * sx);
        const bh = Math.max(42, (b.height || 140) * sy);
        const special = b.specialBlockStyle;
        const boxVariant = special?.boxVariant || (special ? 'soft_editorial_card' : undefined);
        const isInvertedBannerBox = Boolean(special && boxVariant === 'inverted_header_banner');
        const pad = (special ? (boxVariant === 'double_oxford_frame' || boxVariant === 'corner_bracket_feature' ? 8.5 : 7) : 4.5) * sx;

        doc.save();
        doc.rect(bx, by, bw, bh).clip();

        // Special Modern Magazine Box Geometries OR Crisp Clean Editorial Rules
        const isLead = b.layoutRole === 'LEAD' || (b.columnSpan || 1) >= 4;
        const allowTopMaroonAccent =
          !special &&
          !b.continuedFromPage &&
          (typeof b.showTopAccentRule === 'boolean'
            ? b.showTopAccentRule
            : b.placementId === singleTopAccentBlockId);

        const topAccent =
          special?.accentRuleColor ||
          special?.topAccentBarColor ||
          b.categoryAccentHex ||
          '#8b1d24';
        const extractHex = (val: string | undefined, fb: string): string => {
          const m = String(val || '').match(/#[0-9a-fA-F]{3,8}/);
          return m ? m[0] : fb;
        };

        const hasRightNeighbor = (b.x || 0) + (b.width || 0) < pxW - 22;
        const hasBottomNeighbor = (b.y || 0) + (b.height || 0) < pxH - 28;

        if (special) {
          // Fill box background surface
          doc.rect(bx, by, bw, bh).fill(special.backgroundColor || '#ffffff');

          switch (boxVariant) {
            case 'inverted_header_banner': {
              doc.rect(bx + 0.5, by + 0.5, bw - 1, bh - 1)
                .lineWidth(0.75)
                .strokeColor(extractHex(special.border, '#cbd5e1'))
                .stroke();
              break;
            }
            case 'soft_editorial_card': {
              // Borderless warm alabaster surface, open sides, clean bottom anchor hairline
              doc.moveTo(bx + 1, by + bh - 0.8)
                .lineTo(bx + bw - 1, by + bh - 0.8)
                .lineWidth(1.2)
                .strokeColor(extractHex(special.borderBottom, '#94a3b8'))
                .stroke();
              if (hasRightNeighbor) {
                doc.moveTo(bx + bw - 0.4, by + 2).lineTo(bx + bw - 0.4, by + bh - 2)
                  .lineWidth(0.45).strokeColor('#e2e8f0').stroke();
              }
              break;
            }
            case 'double_oxford_frame': {
              // Outer 0.9pt dark slate frame + inset 0.45pt hairline offset by 3.2pt
              doc.rect(bx + 0.6, by + 0.6, bw - 1.2, bh - 1.2)
                .lineWidth(0.9)
                .strokeColor(extractHex(special.border, '#334155'))
                .stroke();
              const inset = 3.2 * sx;
              doc.rect(bx + inset, by + inset, bw - inset * 2, bh - inset * 2)
                .lineWidth(0.45)
                .strokeColor(special.innerBorderColor || '#94a3b8')
                .stroke();
              break;
            }
            case 'corner_bracket_feature': {
              // Open white surface anchored strictly by 4 precision L-shaped corner brackets
              const bCol = special.cornerOrnamentColor || '#1e3a8a';
              const arm = Math.min(13 * sx, bw * 0.16, bh * 0.16);
              const off = 2.5 * sx;
              doc.lineWidth(1.5).strokeColor(bCol);
              // Top-left
              doc.moveTo(bx + off, by + off + arm).lineTo(bx + off, by + off).lineTo(bx + off + arm, by + off).stroke();
              // Top-right
              doc.moveTo(bx + bw - off - arm, by + off).lineTo(bx + bw - off, by + off).lineTo(bx + bw - off, by + off + arm).stroke();
              // Bottom-left
              doc.moveTo(bx + off, by + bh - off - arm).lineTo(bx + off, by + bh - off).lineTo(bx + off + arm, by + bh - off).stroke();
              // Bottom-right
              doc.moveTo(bx + bw - off - arm, by + bh - off).lineTo(bx + bw - off, by + bh - off).lineTo(bx + bw - off, by + bh - off - arm).stroke();
              break;
            }
            case 'top_bottom_heavy_rules': {
              // Open left/right sides with refined heavy upper & lower editorial anchor rules
              const ruleCol = extractHex(special.borderTop, '#0f766e');
              doc.moveTo(bx + 1, by + 1.2).lineTo(bx + bw - 1, by + 1.2).lineWidth(2.1).strokeColor(ruleCol).stroke();
              doc.moveTo(bx + 1, by + bh - 1.0).lineTo(bx + bw - 1, by + bh - 1.0).lineWidth(1.25).strokeColor(ruleCol).stroke();
              break;
            }
            case 'floating_kicker_frame': {
              // Clean structural editorial box: 1pt perimeter border + bold left accent stripe (no stray category badge)
              doc.rect(bx + 0.6, by + 0.6, bw - 1.2, bh - 1.2)
                .lineWidth(0.75)
                .strokeColor(extractHex(special.border, '#cbd5e1'))
                .stroke();
              doc.rect(bx + 0.6, by + 0.6, 3.2 * sx, bh - 1.2)
                .fill(special.accentRuleColor || '#4c1d95');
              break;
            }
            default: {
              doc.rect(bx + 0.6, by + 0.6, bw - 1.2, bh - 1.2)
                .lineWidth(0.8)
                .strokeColor(extractHex(special.border, '#cbd5e1'))
                .stroke();
            }
          }
        } else {
          // Standard editorial block: strictly 1 daily editorial top accent line per page (Lead only)
          if (allowTopMaroonAccent) {
            const safeAccentHex =
              typeof b.topAccentRuleColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(b.topAccentRuleColor.trim())
                ? b.topAccentRuleColor.trim()
                : '#8b1d24';
            doc.moveTo(bx + pad, by + 1.2).lineTo(bx + bw - pad, by + 1.2)
              .lineWidth(2.2).strokeColor(safeAccentHex).stroke();
          } else if (b.continuedFromPage) {
            doc.moveTo(bx + pad, by + 0.8).lineTo(bx + bw - pad, by + 0.8)
              .lineWidth(0.9).strokeColor('#64748b').stroke();
          }
          // Subtle inter-story outer boundary dividers (strictly BETWEEN separate blocks, never inside a story)
          if (hasRightNeighbor) {
            doc.moveTo(bx + bw - 0.35, by + 2).lineTo(bx + bw - 0.35, by + bh - 2)
              .lineWidth(0.45).strokeColor('#cbd5e1').stroke();
          }
          if (hasBottomNeighbor) {
            doc.moveTo(bx + pad, by + bh - 0.45).lineTo(bx + bw - pad, by + bh - 0.45)
              .lineWidth(0.5).strokeColor('#cbd5e1').stroke();
          }
        }

        let cursorY = by + (
          boxVariant === 'inverted_header_banner'
            ? 0
            : special
            ? 7.5
            : allowTopMaroonAccent
            ? 5.5
            : 4.0
        ) * sy;
        const innerX = bx + pad;
        const innerW = Math.max(20, bw - pad * 2);
        const cols = Math.max(1, Math.min(8, b.columnSpan || b.effectiveInternalCols || 1));
        const colSpan = Math.max(1, b.columnSpan || 1);

        // Continuation header bar ("Continued from Page X")
        if (b.continuedFromPage) {
          const contText = cleanPdfText(b.localizedLabels?.continuedFrom || `Continued from Page ${b.continuedFromPage}`);
          const barH = 14 * sy;
          doc.rect(innerX, cursorY, innerW, barH).fill('#f8fafc');
          doc.rect(innerX, cursorY, 2.2 * sx, barH).fill('#8b1d24');
          doc.font(fontBundle.body).fillColor('#7f1d1d').fontSize(scaleFont(8.4)).text(
            contText,
            innerX + 6 * sx,
            cursorY + 2.5 * sy,
            { width: innerW - 10 * sx, lineBreak: false, ellipsis: true }
          );
          cursorY += barH + 3.5 * sy;
        }

        // Varied Headline Lines with Two-Tone Editorial Ink (and Inverted Dark Banner Strip when boxVariant === 'inverted_header_banner')
        const rawHlVariant = b.headlineVariant || 'classic_editorial';
        const hlVariant =
          pNum === 1 && (rawHlVariant === 'framed_banner' || rawHlVariant === 'reverse_ribbon_banner')
            ? 'classic_banner_double_rule'
            : rawHlVariant;
        const hlFontPath = pickHeadlineFontPath(fontBundle, b.headlineFontFamily, bIdx + pNum * 2);
        const hlAlign: 'left' | 'center' =
          colSpan >= 2 || hlVariant === 'diamond_divider' ? 'center' : 'left';
        const baseInk = isInvertedBannerBox
          ? special?.headerBannerInk || '#ffffff'
          : b.headlineBaseInk || special?.headlineColor || '#0f172a';
        const contrastInk = isInvertedBannerBox
          ? '#fcd34d'
          : b.headlineContrastInk || '#b91c1c';
        const lines =
          Array.isArray(b.headlineLines) && b.headlineLines.length > 0
            ? b.headlineLines.map((l) => cleanPdfText(sanitizeForeignScriptGlitches(l, detectedScript))).filter(Boolean)
            : [cleanPdfText(sanitizeForeignScriptGlitches(b.articleTitle || 'News Report', detectedScript))];

        const maxTotalHlH = Math.max(26 * sy, bh * (bh < 130 * sy ? 0.42 : 0.34));

        // Pre-fill full-bleed dark header banner background for inverted_header_banner boxes
        let computedBannerBottomY = 0;
        if (isInvertedBannerBox) {
          let estBannerH = 9 * sy;
          for (let lIdx = 0; lIdx < lines.length; lIdx++) {
            const rawLineSize =
              b.headlineLineSizes?.[lIdx] ||
              b.headlineSize ||
              (colSpan >= 4 ? 28 : colSpan >= 3 ? 22 : colSpan === 2 ? 18 : 14.5);
            const linePt = scaleFont(Math.max(10.5, Math.min(44, rawLineSize)));
            doc.font(hlFontPath).fontSize(linePt);
            const measuredLineH = doc.heightOfString(lines[lIdx], { width: innerW });
            estBannerH += Math.max(measuredLineH, linePt * (isIndicDoc ? 1.32 : 1.24)) + 1.5 * sy;
          }
          const bannerH = Math.min(maxTotalHlH + 16 * sy, estBannerH);
          computedBannerBottomY = by + bannerH;
          doc.rect(bx + 0.5, by + 0.5, bw - 1, bannerH).fill(special?.headerBannerBg || '#1e293b');
          doc.moveTo(bx + 0.5, by + bannerH).lineTo(bx + bw - 0.5, by + bannerH)
            .lineWidth(1.6).strokeColor(special?.accentRuleColor || '#b45309').stroke();
          cursorY = by + 4 * sy;
        }

        const hlStartY = cursorY;

        const coreLineIdx =
          typeof b.headlineCoreLineIndex === 'number' &&
          b.headlineCoreLineIndex >= 0 &&
          b.headlineCoreLineIndex < lines.length
            ? b.headlineCoreLineIndex
            : lines.length - 1;

        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          if (cursorY - hlStartY >= maxTotalHlH && lIdx > 0) break;
          const rawLineSize =
            b.headlineLineSizes?.[lIdx] ||
            b.headlineSize ||
            (colSpan >= 4 ? 28 : colSpan >= 3 ? 22 : colSpan === 2 ? 18 : 14.5);
          const linePt = scaleFont(Math.max(10.5, Math.min(44, rawLineSize)));
          const useContrastForLine = lines.length >= 2 && lIdx !== coreLineIdx;
          const renderedH = renderTwoToneHeadlineLine(
            doc,
            lines[lIdx],
            innerX,
            cursorY,
            innerW,
            hlFontPath,
            fontBundle.latinBold,
            linePt,
            hlAlign,
            baseInk,
            contrastInk,
            useContrastForLine,
            isIndicDoc
          );
          cursorY += renderedH + 1 * sy;
        }
        if (isInvertedBannerBox) {
          cursorY = Math.max(cursorY + 4.5 * sy, computedBannerBottomY + 4 * sy);
        } else if (hlVariant === 'diamond_divider' && !b.subheadline) {
          doc.moveTo(innerX + innerW * 0.35, cursorY + 1 * sy).lineTo(innerX + innerW * 0.65, cursorY + 1 * sy)
            .lineWidth(0.55).strokeColor('#cbd5e1').stroke();
          cursorY += 2.5 * sy;
        }
        cursorY += 2.2 * sy;

        // Subheadline Deck Variant
        const subText = cleanPdfText(sanitizeForeignScriptGlitches(b.subheadline || '', detectedScript));
        if (subText && cursorY + 20 * sy < by + bh - 18 * sy) {
          const subFontPt = scaleFont(9.6);
          const subVar = b.subheadlineVariant || 'left_rule_deck';
          doc.font(fontBundle.body).fontSize(subFontPt);
          const subH = Math.min(28 * sy, doc.heightOfString(subText, { width: innerW - 10 * sx }));

          if (subVar === 'hairline_framed_deck') {
            doc.moveTo(innerX, cursorY).lineTo(innerX + innerW, cursorY).lineWidth(0.5).strokeColor('#94a3b8').stroke();
            drawMixedText(doc, subText, innerX + 2, cursorY + 2 * sy, fontBundle.body, fontBundle.latinRegular, subFontPt, '#334155', isIndicDoc, {
              width: innerW - 4,
              height: subH + 2,
              align: hlAlign,
              ellipsis: true,
            });
            doc.moveTo(innerX, cursorY + subH + 3 * sy).lineTo(innerX + innerW, cursorY + subH + 3 * sy).lineWidth(0.5).strokeColor('#94a3b8').stroke();
            cursorY += subH + 6 * sy;
          } else if (subVar === 'crimson_ink_deck') {
            drawMixedText(doc, subText, innerX + 2, cursorY, fontBundle.body, fontBundle.latinRegular, subFontPt, '#991b1b', isIndicDoc, {
              width: innerW - 4,
              height: subH + 2,
              align: hlAlign,
              ellipsis: true,
            });
            cursorY += subH + 4 * sy;
          } else {
            const barHex = subVar === 'navy_pointer_deck' ? '#1e3a8a' : '#b91c1c';
            const textHex = subVar === 'navy_pointer_deck' ? '#1e293b' : '#7f1d1d';
            doc.rect(innerX, cursorY, innerW, subH + 3 * sy).fill(subVar === 'navy_pointer_deck' ? '#f8fafc' : '#fff8f8');
            doc.moveTo(innerX + 1, cursorY).lineTo(innerX + 1, cursorY + subH + 3 * sy).lineWidth(1.8).strokeColor(barHex).stroke();
            drawMixedText(doc, subText, innerX + 6 * sx, cursorY + 1.5 * sy, fontBundle.body, fontBundle.latinRegular, subFontPt, textHex, isIndicDoc, {
              width: innerW - 8 * sx,
              height: subH + 2,
              ellipsis: true,
            });
            cursorY += subH + 5.5 * sy;
          }
        }

        // Bullet Deck (Highlights Strip)
        if (b.showBullets && Array.isArray(b.bulletPoints) && b.bulletPoints.length > 0 && cursorY + 28 * sy < by + bh - 40 * sy) {
          const bullets = b.bulletPoints.map((pt) => cleanPdfText(pt)).filter(Boolean).slice(0, 3);
          if (bullets.length > 0) {
            const bFontPt = scaleFont(8.4);
            doc.font(fontBundle.body).fontSize(bFontPt);
            const useTwoColBullets = cols >= 2 && innerW >= 220 * sx && bullets.length >= 2;
            const bColW = useTwoColBullets ? (innerW - 14 * sx) / 2 : innerW - 10 * sx;
            const rowHeights = bullets.map((bt) =>
              Math.min(24 * sy, doc.heightOfString(`• ${bt}`, { width: bColW }))
            );
            const stripH = useTwoColBullets
              ? Math.max(rowHeights[0] || 12, rowHeights[1] || 12) + (bullets[2] ? rowHeights[2] + 3 * sy : 0) + 6 * sy
              : rowHeights.reduce((a, c) => a + c + 2 * sy, 0) + 5 * sy;

            if (cursorY + stripH + 24 * sy < by + bh) {
              doc.rect(innerX, cursorY, innerW, stripH).fill('#f8fafc');
              doc.moveTo(innerX, cursorY).lineTo(innerX, cursorY + stripH).lineWidth(1.6).strokeColor(topAccent).stroke();
              let byOff = cursorY + 3 * sy;
              if (useTwoColBullets) {
                drawMixedText(doc, `• ${bullets[0]}`, innerX + 6 * sx, byOff, fontBundle.body, fontBundle.latinRegular, bFontPt, '#1e293b', isIndicDoc, { width: bColW, height: rowHeights[0] + 2, ellipsis: true });
                drawMixedText(doc, `• ${bullets[1]}`, innerX + 10 * sx + bColW, byOff, fontBundle.body, fontBundle.latinRegular, bFontPt, '#1e293b', isIndicDoc, { width: bColW, height: rowHeights[1] + 2, ellipsis: true });
                if (bullets[2]) {
                  byOff += Math.max(rowHeights[0], rowHeights[1]) + 2.5 * sy;
                  drawMixedText(doc, `• ${bullets[2]}`, innerX + 6 * sx, byOff, fontBundle.body, fontBundle.latinRegular, bFontPt, '#1e293b', isIndicDoc, { width: innerW - 10 * sx, height: rowHeights[2] + 2, ellipsis: true });
                }
              } else {
                for (let bi = 0; bi < bullets.length; bi++) {
                  drawMixedText(doc, `• ${bullets[bi]}`, innerX + 6 * sx, byOff, fontBundle.body, fontBundle.latinRegular, bFontPt, '#1e293b', isIndicDoc, { width: bColW, height: rowHeights[bi] + 2, ellipsis: true });
                  byOff += rowHeights[bi] + 2 * sy;
                }
              }
              cursorY += stripH + 4 * sy;
            }
          }
        }

        // Bottom Jump Badge Reservation ("Continued on Page Y →")
        const hasJumpBadge = Boolean(b.continuedOnPage);
        const jumpReserveH = hasJumpBadge ? 15 * sy : 3 * sy;
        const availH = Math.max(0, by + bh - cursorY - jumpReserveH);

        // Typography metrics locked for paper-wide consistency (Mallanna 11.2px/1.36 / Nunito 9.6px/1.33 calibration)
        const blockScript = detectedScript;
        const bodyFontPt = scaleFont(
          Math.max(8.6, Math.min(12.0, b.bodyFontSize || (blockScript === 'en' ? 9.6 : 11.2)))
        );
        // Generous Telugu line-height (1.36) prevents stacked vattulu & vowel signs from colliding or clipping
        const targetBodyLH = b.bodyLineHeight || (blockScript === 'en' ? 1.33 : 1.36);
        const lineGap = Math.max(1.1, bodyFontPt * targetBodyLH - bodyFontPt);
        const colGap = 9 * sx;
        const mergedCopy = b.continuedFromPage
          ? { mergedText: sanitizeForeignScriptGlitches(b.bodyContent || '', blockScript) }
          : mergeLeadAndBodyWithoutDuplication(b.leadParagraph, b.bodyContent, blockScript);
        const coreBodyText = cleanPdfText(mergedCopy.mergedText);
        const bodyHasInlineDateline = /^[^:]{2,34}:/.test(coreBodyText);
        const resolvedDateline = (() => {
          if (b.continuedFromPage || bodyHasInlineDateline) return '';
          const rawDl = cleanPdfText(sanitizeForeignScriptGlitches(b.datelineText || '', blockScript));
          if (rawDl) {
            if (blockScript === 'te' && /^[A-Za-z0-9\s.,:&-]+$/.test(rawDl)) {
              return `${getLocalizedPrintLabels('te').bureauFallback}: `;
            }
            return `${rawDl} `;
          }
          if (b.byline) {
            const cleanedByline = cleanPdfText(sanitizeForeignScriptGlitches(b.byline, blockScript));
            if (blockScript === 'te' && /^[A-Za-z0-9\s.,:&-]+$/.test(cleanedByline)) {
              return `${getLocalizedPrintLabels('te').bureauFallback}: `;
            }
            return `${cleanedByline}: `;
          }
          return '';
        })();
        const fullBody = cleanPdfText(`${resolvedDateline}${coreBodyText}`);
        const baseRenderCols = Math.max(1, Math.min(cols, Math.floor(innerW / (108 * sx)) || 1));
        const renderCols =
          baseRenderCols === 3 && fullBody.length < 440 && innerW <= 420 * sx ? 2 : baseRenderCols;

        // Photo & Body Layout (Phase 3 Smart Image Framing + Zero Silent Text Deletion)
        const photoPlacement = b.effectivePhotoPlacement || b.imagePlacement || (renderCols >= 2 ? 'left' : 'top');
        const photoBuf =
          b.imageUrl && photoPlacement !== 'none' && b.imagePlacement !== 'none'
            ? imageBufferMap.get(b.imageUrl)
            : undefined;

        // Helper: renders a photo 100% uncropped at its exact natural aspect ratio (ZERO smart-crop cover slicing!)
        const renderSmartPhotoInFrame = (
          buf: Buffer,
          frameX: number,
          frameY: number,
          frameW: number,
          frameH: number,
          natW: number,
          natH: number,
          _fitMode: 'cover' | 'contain',
          _orientation: 'landscape' | 'portrait' | 'square' | 'panoramic'
        ) => {
          const safeRatio = Math.max(0.25, Math.min(4.5, natW / Math.max(1, natH)));
          let drawW = frameW;
          let drawH = drawW / safeRatio;
          if (drawH > frameH) {
            drawH = frameH;
            drawW = drawH * safeRatio;
          }
          const drawX = frameX + (frameW - drawW) / 2;
          const drawY = frameY + (frameH - drawH) / 2;
          doc.save();
          doc.rect(drawX, drawY, drawW, drawH).clip();
          doc.image(buf, drawX, drawY, {
            fit: [Math.max(10, drawW), Math.max(10, drawH)],
            align: 'center',
            valign: 'center',
          });
          doc.restore();
          doc.rect(drawX, drawY, drawW, drawH).lineWidth(0.55).strokeColor('#cbd5e1').stroke();
        };

        let drawnTwoZone = false;
        if (photoBuf && availH > 46 * sy) {
          // Inspect exact natural image dimensions from binary header (or PDFKit openImage fallback)
          const probedDims = ImageLayoutEngine.inspectImageDimensionsFromBuffer(photoBuf);
          let natW = probedDims?.width || 1600;
          let natH = probedDims?.height || 1000;
          if (!probedDims) {
            try {
              const imgMeta = (doc as any).openImage(photoBuf);
              if (imgMeta?.width && imgMeta?.height) {
                natW = imgMeta.width;
                natH = imgMeta.height;
              }
            } catch {
              // keep default 16:10 dimensions
            }
          }
          const natRatio = natW / Math.max(1, natH);

          const caption = cleanPdfText(filterAuthenticPhotoCaption(b.imageCaption));
          const capFontPt = scaleFont(7.6);
          const capGap = 2.5 * sy;
          const capH = caption ? 12.5 * sy : 0;

          // Column width threshold for clean justification: Telugu words are long, so narrow ~110pt broadsheet
          // columns MUST be left-aligned to avoid stretched rivers of whitespace between words.
          const justifyMinColW = isIndicDoc ? 155 : 112;
          const isLogoGraphic = ImageLayoutEngine.isLikelyLogoOrGraphic(b.imageUrl, caption, natRatio);

          // Check whether a full-width top banner would create an extreme wide letterbox strip (e.g. 3.3:1 on a 4-5 col story)
          doc.font(fontBundle.body).fontSize(bodyFontPt);
          const fullSingleColWCheck = (innerW - colGap * (renderCols - 1)) / renderCols;
          const estTopBodyHCheck = fullBody
            ? (doc.heightOfString(fullBody, { width: fullSingleColWCheck, lineGap }) / renderCols) * 1.15 + bodyFontPt * 1.4
            : 0;
          const estTopAvailPhotoH = Math.max(44 * sy, Math.min(availH * 0.58, availH - estTopBodyHCheck - capH - capGap - 5 * sy));
          const wouldBeExtremeWideTopStrip =
            renderCols >= 3 &&
            !isLogoGraphic &&
            fullBody.length >= 140 &&
            innerW / Math.max(1, estTopAvailPhotoH) > natRatio * 1.28;

          // Mode A: Side-by-Side Broadsheet Photo + Text Flow (used for L-wrap stories AND automatically
          // promoted whenever a wide 3-5 col story would otherwise create a letterboxed 3:1 top banner!)
          const minBodyCharsForTwoZone = renderCols >= 5 ? 820 : renderCols === 4 ? 700 : 620;
          const useSideWrapMode =
            renderCols >= 2 &&
            (wouldBeExtremeWideTopStrip ||
              (fullBody.length >= minBodyCharsForTwoZone &&
                (photoPlacement === 'left' || photoPlacement === 'right')));

          if (useSideWrapMode) {
            const effectiveSidePlacement: 'left' | 'right' =
              photoPlacement === 'right' ? 'right' : 'left';
            const defaultPhotoCols =
              renderCols >= 5
                ? 3
                : renderCols === 4
                ? 2
                : renderCols === 3
                ? 2
                : 1;
            const photoCols = Math.max(
              1,
              Math.min(renderCols - 1, b.photoColumnSpan || defaultPhotoCols)
            );
            const sideCols = renderCols - photoCols;
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const photoZoneW = photoCols * singleColW + (photoCols - 1) * colGap;
            const sideZoneW = sideCols * singleColW + (sideCols - 1) * colGap;
            const sideSingleColW = (sideZoneW - colGap * (sideCols - 1)) / sideCols;
            const fullSingleColW = (innerW - colGap * (renderCols - 1)) / renderCols;

            // Natural photo height fitted cleanly to photoZoneW (zero side letterbox margins!)
            const naturalSideH = photoZoneW / Math.max(0.65, natRatio);
            const maxSideH = Math.min(
              availH - capH - capGap - 4 * sy,
              availH * 0.90,
              photoZoneW / (natRatio * 0.80)
            );
            const smartSideFrame = ImageLayoutEngine.computeSmartImageFraming({
              naturalWidth: natW,
              naturalHeight: natH,
              frameWidthPx: photoZoneW,
              minHeightPx: Math.min(maxSideH, Math.max(46 * sy, photoZoneW / (natRatio * 1.24))),
              maxHeightPx: Math.max(46 * sy, maxSideH),
              targetHeightPx: Math.min(maxSideH, b.imageHeight ? Math.max(b.imageHeight * sy, naturalSideH * 0.92) : naturalSideH),
              url: b.imageUrl,
              caption,
              hasCaption: Boolean(caption),
              role: b.layoutRole,
            });
            let photoH = smartSideFrame.frameHeightPx;

            // Compute optimal word split using actual measured body font height
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const words = fullBody ? fullBody.split(/\s+/) : [];

            const computeSplitIdx = (targetSideH: number): number => {
              if (words.length === 0) return 0;
              let lo = 0;
              let hi = words.length;
              let best = 0;
              while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const cand = words.slice(0, mid).join(' ');
                const hMeasured = cand
                  ? (doc.heightOfString(cand, { width: sideSingleColW, lineGap }) / sideCols) * (sideCols > 1 ? 1.12 : 1.03)
                  : 0;
                if (hMeasured <= targetSideH * 0.96) {
                  best = mid;
                  lo = mid + 1;
                } else {
                  hi = mid - 1;
                }
              }
              return best;
            };

            let splitIdx = computeSplitIdx(photoH + capH + capGap);
            let bottomWords = words.slice(splitIdx).join(' ');
            let estBottomH = bottomWords
              ? (doc.heightOfString(bottomWords, { width: fullSingleColW, lineGap }) / renderCols) * 1.15 + bodyFontPt * 1.2
              : 0;
            let bottomAvail = Math.max(0, availH - (photoH + capH + capGap + 4 * sy));

            // If full text overflows bottomAvail, shrink photoH within aspect-safe bounds first so 100% of text fits!
            if (bottomWords && estBottomH > bottomAvail * 0.96) {
              const minSafePhotoH = Math.max(48 * sy, photoZoneW / (natRatio * 1.26));
              const neededReduction = estBottomH - bottomAvail + 6 * sy;
              if (photoH - neededReduction >= minSafePhotoH) {
                photoH = Math.max(minSafePhotoH, photoH - neededReduction);
                splitIdx = computeSplitIdx(photoH + capH + capGap);
                bottomWords = words.slice(splitIdx).join(' ');
                estBottomH = bottomWords
                  ? (doc.heightOfString(bottomWords, { width: fullSingleColW, lineGap }) / renderCols) * 1.15 + bodyFontPt * 1.2
                  : 0;
                bottomAvail = Math.max(0, availH - (photoH + capH + capGap + 4 * sy));
              }
            }

            // Only fall back to Mode B when we were NOT fixing an extreme-wide top strip AND Mode A overflows/leaves void
            const sideWordsPreview = words.slice(0, splitIdx).join(' ');
            const sideActualH = sideWordsPreview
              ? doc.heightOfString(sideWordsPreview, { width: sideSingleColW, lineGap }) / sideCols
              : 0;
            const sideHasVoid = !wouldBeExtremeWideTopStrip && photoH - sideActualH > 38 * sy;
            const bottomOverflows = Boolean(bottomWords && estBottomH > bottomAvail * 1.04);
            const estFullBodyHForModeB = fullBody
              ? (doc.heightOfString(fullBody, { width: fullSingleColW, lineGap }) / renderCols) * 1.15 + bodyFontPt * 1.2
              : 0;
            const modeBFitsCleanly = !wouldBeExtremeWideTopStrip && estFullBodyHForModeB + 54 * sy + capH <= availH;
            const shouldPromoteToTopBanner =
              renderCols >= 2 && modeBFitsCleanly && (sideHasVoid || bottomOverflows);

            if (!shouldPromoteToTopBanner) {
              // If all body text fits beside the photo in fewer side columns, step down side columns cleanly so text fills side zone evenly!
              let effSideCols = sideCols;
              if (splitIdx === words.length && effSideCols > 1) {
                while (effSideCols > 1) {
                  const fewer = effSideCols - 1;
                  const fewerW = (sideZoneW - colGap * (fewer - 1)) / fewer;
                  const fewerH = doc.heightOfString(fullBody, { width: fewerW, lineGap }) / fewer;
                  if (fewerH <= photoH + capH + capGap) {
                    effSideCols = fewer;
                  } else {
                    break;
                  }
                }
              }

              const finalSideFrame = ImageLayoutEngine.computeSmartImageFraming({
                naturalWidth: natW,
                naturalHeight: natH,
                frameWidthPx: photoZoneW,
                minHeightPx: Math.max(44 * sy, photoH * 0.92),
                maxHeightPx: photoH,
                targetHeightPx: photoH,
                url: b.imageUrl,
                caption,
                hasCaption: Boolean(caption),
                role: b.layoutRole,
              });
              const sideWords = words.slice(0, splitIdx).join(' ');
              const isLeftPhoto = effectiveSidePlacement === 'left';
              const photoX = isLeftPhoto ? innerX : innerX + sideZoneW + colGap;
              const sideX = isLeftPhoto ? innerX + photoZoneW + colGap : innerX;

              try {
                const drawPhotoW = finalSideFrame.frameWidthPx;
                const drawPhotoX = photoX + (photoZoneW - drawPhotoW) / 2;
                renderSmartPhotoInFrame(
                  photoBuf,
                  drawPhotoX,
                  cursorY,
                  drawPhotoW,
                  photoH,
                  natW,
                  natH,
                  finalSideFrame.fitMode,
                  finalSideFrame.orientation
                );

                if (caption) {
                  drawMixedText(doc, caption, drawPhotoX + 2, cursorY + photoH + capGap, fontBundle.body, fontBundle.latinRegular, capFontPt, '#334155', isIndicDoc, {
                    width: drawPhotoW - 4,
                    height: capH,
                    ellipsis: true,
                  });
                }

                const sideZoneH = Math.min(availH, photoH + capH + capGap);
                const effSideSingleColW = (sideZoneW - colGap * (effSideCols - 1)) / effSideCols;
                const sideAlign: 'justify' | 'left' = effSideSingleColW >= justifyMinColW ? 'justify' : 'left';
                if (sideWords && sideZoneH > 14) {
                  const formattedSide =
                    sideAlign === 'justify'
                      ? hyphenateForPdfKitJustify(doc, sideWords, effSideSingleColW, fontBundle.body, bodyFontPt)
                      : sideWords;
                  const estSideTotalH = doc.heightOfString(formattedSide, { width: effSideSingleColW, lineGap });
                  const balancedSideH =
                    effSideCols > 1
                      ? Math.min(sideZoneH, Math.max((estSideTotalH / effSideCols) * 1.15 + bodyFontPt * 1.35, bodyFontPt * 4.0))
                      : sideZoneH;
                  drawMixedText(doc, formattedSide, sideX, cursorY, fontBundle.body, fontBundle.latinRegular, bodyFontPt, '#111827', isIndicDoc, {
                    width: sideZoneW,
                    height: balancedSideH,
                    columns: effSideCols,
                    columnGap: colGap,
                    align: sideAlign,
                    lineGap,
                  });
                }

                const belowY = cursorY + sideZoneH + 4 * sy;
                const belowH = Math.max(0, availH - sideZoneH - 4 * sy);
                if (bottomWords && belowH > 16) {
                  doc.font(fontBundle.body).fontSize(bodyFontPt);
                  // Preserve 100% of remaining story text (NEVER drop trailing sentences!)
                  let effLineGap = lineGap;
                  const botAlign: 'justify' | 'left' = fullSingleColW >= justifyMinColW ? 'justify' : 'left';
                  const formattedBottom =
                    botAlign === 'justify'
                      ? hyphenateForPdfKitJustify(doc, bottomWords, fullSingleColW, fontBundle.body, bodyFontPt)
                      : bottomWords;
                  let estBotTotalH = doc.heightOfString(formattedBottom, { width: fullSingleColW, lineGap: effLineGap });
                  if (estBotTotalH / renderCols > belowH * 0.96) {
                    effLineGap = Math.max(0.7, bodyFontPt * 0.22);
                    estBotTotalH = doc.heightOfString(formattedBottom, { width: fullSingleColW, lineGap: effLineGap });
                  }
                  const balancedBotH =
                    renderCols > 1
                      ? Math.min(belowH, Math.max((estBotTotalH / renderCols) * 1.16 + bodyFontPt * 1.4, bodyFontPt * 3.5))
                      : belowH;
                  drawMixedText(doc, formattedBottom, innerX, belowY, fontBundle.body, fontBundle.latinRegular, bodyFontPt, '#111827', isIndicDoc, {
                    width: innerW,
                    height: balancedBotH,
                    columns: renderCols,
                    columnGap: colGap,
                    align: botAlign,
                    lineGap: effLineGap,
                  });
                }
                drawnTwoZone = true;
              } catch {
                drawnTwoZone = false;
              }
            }
          }

          // Mode B / C: Top Photo with Phase 3 Smart Aspect Framing + Guaranteed 100% Body Text Clearance
          if (!drawnTwoZone) {
            const photoW = innerW;
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const estFullBodyH = fullBody
              ? (doc.heightOfString(fullBody, { width: singleColW, lineGap }) / renderCols) * (renderCols > 1 ? 1.16 : 1.06) + bodyFontPt * 1.6
              : 0;
            // Guarantee generous room for ALL body text so the last sentence NEVER clips at the card bottom!
            const minReadableBodyH = fullBody
              ? Math.min(availH * 0.74, Math.max((bodyFontPt + lineGap) * 4.0, estFullBodyH))
              : 0;
            const maxSafeH = Math.max(
              44 * sy,
              Math.min(
                availH - minReadableBodyH - capH - capGap - 4 * sy,
                availH * 0.62,
                photoW / (natRatio * 0.78)
              )
            );
            const basePhotoH = b.imageHeight ? Math.min(maxSafeH, b.imageHeight * sy) : Math.min(maxSafeH, photoW / natRatio);
            const spareH = Math.max(44 * sy, availH - estFullBodyH - capH - capGap - 5 * sy);
            const targetTopH = Math.min(maxSafeH, Math.max(basePhotoH, Math.min(spareH, photoW / natRatio)));

            const topFraming = ImageLayoutEngine.computeSmartImageFraming({
              naturalWidth: natW,
              naturalHeight: natH,
              frameWidthPx: photoW,
              minHeightPx: Math.min(44 * sy, maxSafeH),
              maxHeightPx: maxSafeH,
              targetHeightPx: targetTopH,
              url: b.imageUrl,
              caption,
              hasCaption: Boolean(caption),
              role: b.layoutRole,
            });
            const photoH = topFraming.frameHeightPx;
            const drawW = Math.min(photoW, topFraming.frameWidthPx);
            const drawX = innerX + (photoW - drawW) / 2;

            try {
              renderSmartPhotoInFrame(
                photoBuf,
                drawX,
                cursorY,
                drawW,
                photoH,
                natW,
                natH,
                topFraming.fitMode,
                topFraming.orientation
              );
              cursorY += photoH + capGap;

              if (caption && cursorY + capH < by + bh - jumpReserveH) {
                drawMixedText(doc, caption, drawX + 2, cursorY, fontBundle.body, fontBundle.latinRegular, capFontPt, '#334155', isIndicDoc, {
                  width: drawW - 4,
                  height: capH,
                  ellipsis: true,
                });
                cursorY += capH + 1.5 * sy;
              } else {
                cursorY += 1.5 * sy;
              }
            } catch {
              // skip corrupted image buffer cleanly
            }
          }
        }

        // Standard single-zone body text — clean gutters (zero vertical divider lines), 100% text preserved
        if (!drawnTwoZone) {
          const bodyAvailH = by + bh - cursorY - jumpReserveH;
          if (fullBody && bodyAvailH > 14) {
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            // Step down column count if spare vertical room would leave empty trailing columns
            let effRenderCols = renderCols;
            while (effRenderCols > 1) {
              const testSingleW = (innerW - colGap * (effRenderCols - 1)) / effRenderCols;
              const testTotalH = doc.heightOfString(fullBody, { width: testSingleW, lineGap });
              const fewerCols = effRenderCols - 1;
              const fewerSingleW = (innerW - colGap * (fewerCols - 1)) / fewerCols;
              const fewerH = doc.heightOfString(fullBody, { width: fewerSingleW, lineGap }) / fewerCols;
              if (testTotalH / effRenderCols < bodyAvailH * 0.72 && fewerH <= bodyAvailH * 0.92) {
                effRenderCols = fewerCols;
              } else {
                break;
              }
            }
            const singleColW = (innerW - colGap * (effRenderCols - 1)) / effRenderCols;
            const justifyMinColW = isIndicDoc ? 155 : 112;
            // Use crisp left alignment on narrow Telugu broadsheet columns so words NEVER stretch apart!
            const singleZoneAlign: 'justify' | 'left' = singleColW >= justifyMinColW ? 'justify' : 'left';
            const formattedBody =
              singleZoneAlign === 'justify'
                ? hyphenateForPdfKitJustify(doc, fullBody, singleColW, fontBundle.body, bodyFontPt)
                : fullBody;
            let effLineGap = lineGap;
            let estSingleColTotalH = doc.heightOfString(formattedBody, { width: singleColW, lineGap: effLineGap });
            if (estSingleColTotalH / effRenderCols > bodyAvailH * 0.96) {
              effLineGap = Math.max(0.7, bodyFontPt * 0.22);
              estSingleColTotalH = doc.heightOfString(formattedBody, { width: singleColW, lineGap: effLineGap });
            }
            const balancedBoxH =
              effRenderCols > 1
                ? Math.min(bodyAvailH, Math.max((estSingleColTotalH / effRenderCols) * 1.18 + bodyFontPt * 1.6, bodyFontPt * 4.2))
                : bodyAvailH;
            drawMixedText(
              doc,
              formattedBody,
              innerX,
              cursorY,
              fontBundle.body,
              fontBundle.latinRegular,
              bodyFontPt,
              '#111827',
              isIndicDoc,
              {
                width: innerW,
                height: balancedBoxH,
                columns: effRenderCols,
                columnGap: colGap,
                align: singleZoneAlign,
                lineGap: effLineGap,
              }
            );
          }
        }

        // Understated classic broadsheet continuation jump indicator
        if (hasJumpBadge && b.continuedOnPage) {
          const jumpText = cleanPdfText(b.localizedLabels?.continuedOn || `Continued on Page ${b.continuedOnPage} >`);
          const pillW = Math.min(innerW * 0.78, Math.max(76 * sx, jumpText.length * 5.2 * sx));
          const pillH = 12 * sy;
          const pillX = innerX + innerW - pillW;
          const pillY = by + bh - pillH - 2 * sy;
          doc.rect(pillX, pillY, pillW, pillH).fill('#ffffff');
          drawMixedText(doc, jumpText, pillX + 3, pillY + 2 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(7.6), '#991b1b', isIndicDoc, {
            width: pillW - 6,
            align: 'right',
            lineBreak: false,
            ellipsis: true,
          });
        }

        doc.restore();
      }

      // 3. Commercial Advertisement Blocks (strictly real booked creatives; skip empty placeholders)
      for (const ad of (page.adPlacements || []) as AdvertisementPlacement[]) {
        const adBuf = ad.imageUrl ? imageBufferMap.get(ad.imageUrl) : undefined;
        if (!adBuf) continue;
        const ax = (ad.x || 0) * sx;
        const ay = (ad.y || 0) * sy;
        const aw = Math.max(40, (ad.width || 180) * sx);
        const ah = Math.max(40, (ad.height || 140) * sy);
        const footerH = 15 * sy;

        doc.save();
        doc.rect(ax, ay, aw, ah).fillAndStroke('#fffdf7', '#0f172a');
        try {
          doc.image(adBuf, ax + 2, ay + 2, {
            fit: [aw - 4, Math.max(16, ah - footerH - 4)],
            align: 'center',
            valign: 'center',
          });
        } catch {
          doc.restore();
          continue;
        }

        doc.rect(ax, ay + ah - footerH, aw, footerH).fill('#0f172a');
        drawMixedText(doc, ad.sponsorLabel || 'Sponsor', ax + 5, ay + ah - footerH + 3.5 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8), '#ffffff', isIndicDoc, {
          width: aw * 0.65,
          lineBreak: false,
          ellipsis: true,
        });
        drawMixedText(doc, `AD · ${ad.columnSpan || 2} COLS`, ax + aw * 0.62, ay + ah - footerH + 3.5 * sy, fontBundle.body, fontBundle.latinBold, scaleFont(8), '#fcd34d', isIndicDoc, {
          width: aw * 0.35 - 4,
          align: 'right',
          lineBreak: false,
        });
        doc.restore();
      }

      // 4. Exact-Fit Print Editorial Fillers (Proportional Typography, Ribbon Strips & Oxford Rules)
      for (const f of page.fillerPlacements || []) {
        const fx = (f.x || 0) * sx;
        const fy = (f.y || 0) * sy;
        const fw = Math.max(40, (f.width || 140) * sx);
        const fh = Math.max(22, (f.height || 70) * sy);
        const accent =
          f.accentHex && /^#(0f172a|991b1b|1e3a8a|334155|7f1d1d)$/i.test(f.accentHex)
            ? f.accentHex
            : f.kind === 'promo'
            ? '#991b1b'
            : '#0f172a';
        const bgFill = f.bgHex === '#f8fafc' ? '#f8fafc' : '#ffffff';
        const isCompact = Boolean(f.compactMode) || (f.height || 70) < 58;

        doc.save();
        doc.rect(fx, fy, fw, fh).clip();
        doc.rect(fx, fy, fw, fh).lineWidth(0.9).fillAndStroke(bgFill, '#0f172a');
        doc.moveTo(fx, fy + 1).lineTo(fx + fw, fy + 1).lineWidth(2.0).strokeColor(accent).stroke();

        if (isCompact) {
          const compactFont = scaleFont(f.fontSizePx || 8.4);
          const ribbonText = `${f.title || 'Editorial Note'}: ${f.body || ''}`.trim();
          drawMixedText(
            doc,
            ribbonText,
            fx + 6,
            fy + Math.max(4, (fh - compactFont * 1.4) / 2),
            fontBundle.body,
            fontBundle.latinRegular,
            compactFont,
            '#0f172a',
            isIndicDoc,
            {
              width: Math.max(20, fw - 12),
              height: Math.max(10, fh - 4),
              align: 'center',
              ellipsis: true,
            }
          );
        } else {
          const hdrH = Math.min(20 * sy, Math.max(14 * sy, fh * 0.19));
          const hasAttr = Boolean(f.attribution) && (f.height || 70) >= 54;
          const attrH = hasAttr ? Math.min(15 * sy, Math.max(11 * sy, fh * 0.13)) : 0;
          const bodyFontPx = Math.min(10.8, f.fontSizePx || ((f.height || 70) >= 120 ? 10.2 : (f.height || 70) >= 85 ? 9.6 : 9.0));
          const scaledBodyPt = scaleFont(bodyFontPx);
          const targetBodyLineGap = Math.max(1.2, scaledBodyPt * Math.min(1.42, f.lineHeight || 1.38) - scaledBodyPt);
          const bodyZoneTop = fy + hdrH + 3 * sy;
          const bodyZoneH = Math.max(14, fh - hdrH - attrH - 6 * sy);
          doc.font(fontBundle.body).fontSize(scaledBodyPt);
          const bodyTextClean = cleanPdfText(f.body || '');
          const measuredBodyH = bodyTextClean
            ? doc.heightOfString(bodyTextClean, { width: Math.max(20, fw - 14), lineGap: targetBodyLineGap, align: 'center' })
            : 0;
          const centeredBodyY = bodyZoneTop + Math.max(0, (bodyZoneH - Math.min(bodyZoneH, measuredBodyH)) / 2);

          doc.moveTo(fx, fy + hdrH).lineTo(fx + fw, fy + hdrH).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
          drawMixedText(doc, f.title || 'Edition Notice', fx + 4, fy + Math.max(2.5, (hdrH - scaleFont(8.8)) / 2), fontBundle.body, fontBundle.latinBold, scaleFont(8.8), accent, isIndicDoc, {
            width: fw - 8,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });
          drawMixedText(doc, bodyTextClean, fx + 7, centeredBodyY, fontBundle.body, fontBundle.latinRegular, scaledBodyPt, '#0f172a', isIndicDoc, {
            width: Math.max(20, fw - 14),
            height: bodyZoneH,
            align: 'center',
            lineGap: targetBodyLineGap,
            ellipsis: true,
          });
          if (hasAttr && f.attribution) {
            doc.moveTo(fx, fy + fh - attrH).lineTo(fx + fw, fy + fh - attrH).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
            drawMixedText(doc, f.attribution, fx + 6, fy + fh - attrH + 2.5 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(7.5), '#334155', isIndicDoc, {
              width: fw - 12,
              align: 'right',
              lineBreak: false,
              ellipsis: true,
            });
          }
        }
        doc.restore();
      }

      // 5. Statutory Imprint (Last Page) + Running Footer
      const footerTop = (pxH - 36) * sy;
      if (isLast && params.imprintText) {
        const impY = footerTop - 36 * sy;
        doc.moveTo(marginX, impY).lineTo(pageWidthPt - rightMarginX, impY).lineWidth(0.7).strokeColor('#0f172a').stroke();
        drawMixedText(
          doc,
          params.imprintText,
          marginX,
          impY + 5 * sy,
          fontBundle.body,
          fontBundle.latinRegular,
          scaleFont(8),
          '#334155',
          isIndicDoc,
          { width: contentW, align: 'center', height: 28 * sy, ellipsis: true }
        );
      }

      doc.moveTo(marginX, footerTop).lineTo(pageWidthPt - rightMarginX, footerTop).lineWidth(1.1).strokeColor('#0f172a').stroke();
      drawMixedText(doc, cleanBrandLabel, marginX, footerTop + 4 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8.8), '#334155', isIndicDoc, {
        width: contentW * 0.4,
        align: 'left',
        lineBreak: false,
        ellipsis: true,
      });
      drawMixedText(doc, `${pageWord} ${pNum} / ${totalPages}`, marginX + contentW * 0.35, footerTop + 4 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8.8), '#334155', isIndicDoc, {
        width: contentW * 0.3,
        align: 'center',
        lineBreak: false,
      });
      drawMixedText(doc, localizedDateStr, marginX + contentW * 0.65, footerTop + 4 * sy, fontBundle.body, fontBundle.latinRegular, scaleFont(8.8), '#334155', isIndicDoc, {
        width: contentW * 0.35,
        align: 'right',
        lineBreak: false,
      });
    }

    doc.end();
  });
}
