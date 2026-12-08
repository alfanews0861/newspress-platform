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
    const teKeys = ['Ramabhadra'];
    const resolved = await Promise.all(
      teKeys.map(async (k) => {
        const spec = REMOTE_DISPLAY_FONTS[k];
        const file = await ensureCachedFont(spec.fileName, spec.urls);
        return [k, file] as const;
      })
    );
    for (const [k, file] of resolved) {
      if (file) displayMap[k] = file;
    }
    const localSerifBold = `${SYSTEM_NOTO_DIR}/NotoSerifTelugu-Bold.ttf`;
    const serifHead = fs.existsSync(localSerifBold) ? localSerifBold : localSerif;
    const bodyFont = localRegular;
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
      latinBold: sysFallback.bold,
    };
  }

  // Non-Telugu scripts: use regular-weight serif/sans to avoid Indic synthetic bold clumping,
  // and Serif Bold for English headlines & masthead.
  const enMasthead = fs.existsSync(`${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`)
    ? `${SYSTEM_NOTO_DIR}/NotoSerifDisplay-Bold.ttf`
    : sysFallback.serifBold;

  return {
    body: localRegular,
    headlineDefault: script === 'en' ? enMasthead : localSerif || localRegular,
    headlineVariants:
      script === 'en'
        ? [enMasthead, localBold]
        : [localSerif || localRegular, localRegular],
    displayMap,
    masthead: script === 'en' ? enMasthead : localSerif || localBold,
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
      const fetched = await safeFetch(trimmed);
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
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u00AD]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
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

function renderTwoToneHeadlineLine(
  doc: PDFKit.PDFDocument,
  line: string,
  x: number,
  y: number,
  width: number,
  fontPath: string,
  fontPt: number,
  align: 'left' | 'center',
  baseInk: string,
  contrastInk: string,
  isSecondLine: boolean
): number {
  const trimmed = cleanPdfText(line);
  if (!trimmed) return 0;

  // Shrink slightly only when width exceeds box inner width
  let effPt = fontPt;
  doc.font(fontPath).fontSize(effPt);
  while (effPt > 8.5 && doc.widthOfString(trimmed) > width - 2) {
    effPt -= 0.6;
    doc.fontSize(effPt);
  }

  const lineH = Math.max(effPt * 1.24, doc.heightOfString(trimmed, { width, lineGap: 1.2 }));
  const safeContrast =
    contrastInk.toLowerCase() === baseInk.toLowerCase()
      ? (baseInk.toLowerCase() === '#b91c1c' || baseInk.toLowerCase() === '#991b1b' ? '#0f172a' : '#b91c1c')
      : contrastInk;

  // Only split color mid-line on single-line headlines; multi-line headlines get one clean color per line
  if (!isSecondLine) {
    const ink = baseInk;
    doc.fillColor(ink).text(trimmed, x, y, {
      width,
      align,
      lineGap: 1.2,
    });
    return lineH;
  }

  doc.fillColor(safeContrast).text(trimmed, x, y, {
    width,
    align,
    lineGap: 1.2,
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
  const pages = Array.isArray(params.pages) ? params.pages : [];
  if (pages.length === 0) {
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
  const urlList = Array.from(imageUrls).slice(0, 56);
  await Promise.all(
    urlList.map(async (url) => {
      const buf = await loadImageBufferForPdf(url, params.workspaceRoot, params.safeImageFetcher);
      if (buf) imageBufferMap.set(url, buf);
    })
  );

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

    for (let idx = 0; idx < totalPages; idx++) {
      const page = pages[idx];
      const pNum = page.pageNumber || idx + 1;
      const isFirst = pNum === 1;
      const isLast = pNum === totalPages;
      const sectionLabel = cleanPdfText(page.sectionName || (isFirst ? 'Front Page' : `Page ${pNum}`));
      const pageWord = page.localizedPageLabels?.pageWord || 'Page';
      const dailyEditionLabel = page.localizedPageLabels?.dailyEdition || 'Daily Edition';

      doc.addPage({
        size: [pageWidthPt, pageHeightPt],
        margin: 0,
      });

      // Crisp newsprint background
      doc.rect(0, 0, pageWidthPt, pageHeightPt).fill('#ffffff');

      // 1. Broadsheet Masthead (Page 1) or Colored Folio Header (Inner Pages)
      if (isFirst) {
        const mhTop = (params.gridMargins?.top ?? 22) * sy;
        const mhBottom = mhTop + 150 * sy;
        const hasEars = Boolean(params.brandMasthead?.leftEar || params.brandMasthead?.rightEar);
        const earW = hasEars ? contentW * 0.165 : 0;
        const titleBoxX = marginX + (hasEars ? earW + 10 * sx : 0);
        const titleBoxW = contentW - (hasEars ? (earW + 10 * sx) * 2 : 0);

        // Top broadsheet press rules
        doc.moveTo(marginX, mhTop).lineTo(pageWidthPt - rightMarginX, mhTop).lineWidth(2.4).strokeColor(primaryColor).stroke();
        doc.moveTo(marginX, mhTop + 3.5 * sy).lineTo(pageWidthPt - rightMarginX, mhTop + 3.5 * sy).lineWidth(0.7).strokeColor(accentColor).stroke();

        if (hasEars) {
          const earH = 74 * sy;
          const earY = mhTop + 10 * sy;
          if (params.brandMasthead?.leftEar) {
            doc.rect(marginX, earY, earW, earH).fillAndStroke('#f8fafc', '#cbd5e1');
            doc.font(fontBundle.body).fillColor('#1e293b').fontSize(scaleFont(8.8)).text(
              cleanPdfText(params.brandMasthead.leftEar),
              marginX + 6 * sx,
              earY + 10 * sy,
              { width: earW - 12 * sx, height: earH - 16 * sy, align: 'center', ellipsis: true }
            );
          }
          if (params.brandMasthead?.rightEar) {
            const rx = pageWidthPt - rightMarginX - earW;
            doc.rect(rx, earY, earW, earH).fillAndStroke('#f8fafc', '#cbd5e1');
            doc.font(fontBundle.body).fillColor('#1e293b').fontSize(scaleFont(8.8)).text(
              cleanPdfText(params.brandMasthead.rightEar),
              rx + 6 * sx,
              earY + 10 * sy,
              { width: earW - 12 * sx, height: earH - 16 * sy, align: 'center', ellipsis: true }
            );
          }
        }

        const mastheadText = cleanPdfText(params.brandMasthead?.title || params.brandName);
        let mhFontPt = scaleFont(Math.max(30, Math.min(54, params.brandMasthead?.fontSize || 46)));
        doc.font(fontBundle.masthead).fontSize(mhFontPt);
        while (mhFontPt > scaleFont(22) && doc.widthOfString(mastheadText) > titleBoxW - 8) {
          mhFontPt -= 1.5;
          doc.fontSize(mhFontPt);
        }
        doc.fillColor(primaryColor).text(mastheadText, titleBoxX, mhTop + 14 * sy, {
          width: titleBoxW,
          align: 'center',
          lineBreak: false,
          ellipsis: true,
        });

        const tagline = cleanPdfText(params.brandMasthead?.tagline || params.brandMasthead?.subtitle || dailyEditionLabel);
        if (tagline) {
          doc.font(fontBundle.body).fillColor(accentColor).fontSize(scaleFont(10.5)).text(
            tagline,
            titleBoxX,
            mhTop + 82 * sy,
            { width: titleBoxW, align: 'center', lineBreak: false, ellipsis: true }
          );
        }

        // Metadata bar + double press rule
        const metaRuleY = mhBottom - 24 * sy;
        doc.moveTo(marginX, metaRuleY).lineTo(pageWidthPt - rightMarginX, metaRuleY).lineWidth(0.9).strokeColor('#334155').stroke();

        const editionsText =
          params.editionsList && params.editionsList.length > 0
            ? params.editionsList.slice(0, 3).join(' • ')
            : sectionLabel;
        const rniText = params.rniNumber ? `RNI: ${cleanPdfText(params.rniNumber)} · ` : '';

        doc.font(fontBundle.body).fillColor('#1e293b').fontSize(scaleFont(10.2))
          .text(cleanPdfText(displayEditionDate), marginX, metaRuleY + 4.5 * sy, {
            width: contentW * 0.30,
            align: 'left',
            lineBreak: false,
          })
          .text(cleanPdfText(editionsText), marginX + contentW * 0.30, metaRuleY + 4.5 * sy, {
            width: contentW * 0.40,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          })
          .text(`${rniText}${pageWord} 1 / ${totalPages}`, marginX + contentW * 0.70, metaRuleY + 4.5 * sy, {
            width: contentW * 0.30,
            align: 'right',
            lineBreak: false,
          });

        doc.moveTo(marginX, mhBottom - 3 * sy).lineTo(pageWidthPt - rightMarginX, mhBottom - 3 * sy).lineWidth(1.9).strokeColor(primaryColor).stroke();
        doc.moveTo(marginX, mhBottom).lineTo(pageWidthPt - rightMarginX, mhBottom).lineWidth(0.6).strokeColor(primaryColor).stroke();
      } else {
        const hdrTop = (params.gridMargins?.top ?? 20) * sy;
        const hdrHeight = 38 * sy;
        doc.moveTo(marginX, hdrTop).lineTo(pageWidthPt - rightMarginX, hdrTop).lineWidth(2.0).strokeColor('#0f172a').stroke();
        doc.moveTo(marginX, hdrTop + 2.8 * sy).lineTo(pageWidthPt - rightMarginX, hdrTop + 2.8 * sy).lineWidth(0.7).strokeColor('#991b1b').stroke();
        doc.moveTo(marginX, hdrTop + hdrHeight).lineTo(pageWidthPt - rightMarginX, hdrTop + hdrHeight).lineWidth(1.1).strokeColor('#0f172a').stroke();

        doc.font(fontBundle.masthead).fillColor('#0f172a').fontSize(scaleFont(12)).text(
          cleanPdfText(params.brandName),
          marginX,
          hdrTop + 11 * sy,
          { width: contentW * 0.35, align: 'left', lineBreak: false, ellipsis: true }
        );

        const badgeW = Math.min(contentW * 0.30, 220 * sx);
        const badgeX = marginX + (contentW - badgeW) / 2;
        doc.font(fontBundle.body).fillColor('#991b1b').fontSize(scaleFont(11)).text(
          sectionLabel,
          badgeX + 6,
          hdrTop + 10.5 * sy,
          { width: badgeW - 12, align: 'center', lineBreak: false, ellipsis: true }
        );
        doc.moveTo(badgeX + 18 * sx, hdrTop + hdrHeight - 7 * sy)
          .lineTo(badgeX + badgeW - 18 * sx, hdrTop + hdrHeight - 7 * sy)
          .lineWidth(1.0)
          .strokeColor('#991b1b')
          .stroke();

        doc.font(fontBundle.body).fillColor('#0f172a').fontSize(scaleFont(10.5)).text(
          `${cleanPdfText(displayEditionDate)} | ${pageWord} ${pNum}`,
          marginX + contentW * 0.65,
          hdrTop + 11 * sy,
          { width: contentW * 0.35, align: 'right', lineBreak: false }
        );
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
          // Standard editorial block: strictly 1 maroon top accent line per page (Lead only)
          if (allowTopMaroonAccent) {
            doc.moveTo(bx + pad, by + 1.2).lineTo(bx + bw - pad, by + 1.2)
              .lineWidth(2.2).strokeColor('#8b1d24').stroke();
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
        const cols = Math.max(1, Math.min(8, b.effectiveInternalCols || b.columnSpan || 1));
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
        const hlVariant = b.headlineVariant || 'classic_editorial';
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
        if (isInvertedBannerBox) {
          let estBannerH = 7 * sy;
          for (let lIdx = 0; lIdx < lines.length; lIdx++) {
            const rawLineSize =
              b.headlineLineSizes?.[lIdx] ||
              b.headlineSize ||
              (colSpan >= 4 ? 28 : colSpan >= 3 ? 22 : colSpan === 2 ? 18 : 14.5);
            const linePt = scaleFont(Math.max(10.5, Math.min(44, rawLineSize)));
            estBannerH += linePt * 1.24 + 1 * sy;
          }
          const bannerH = Math.min(maxTotalHlH + 8 * sy, estBannerH);
          doc.rect(bx + 0.5, by + 0.5, bw - 1, bannerH).fill(special?.headerBannerBg || '#1e293b');
          doc.moveTo(bx + 0.5, by + bannerH).lineTo(bx + bw - 0.5, by + bannerH)
            .lineWidth(1.6).strokeColor(special?.accentRuleColor || '#b45309').stroke();
          cursorY = by + 3.5 * sy;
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
            linePt,
            hlAlign,
            baseInk,
            contrastInk,
            useContrastForLine
          );
          cursorY += renderedH + 1 * sy;
        }
        if (isInvertedBannerBox) {
          cursorY += 4.5 * sy;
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
            doc.fillColor('#334155').text(subText, innerX + 2, cursorY + 2 * sy, {
              width: innerW - 4,
              height: subH + 2,
              align: hlAlign,
              ellipsis: true,
            });
            doc.moveTo(innerX, cursorY + subH + 3 * sy).lineTo(innerX + innerW, cursorY + subH + 3 * sy).lineWidth(0.5).strokeColor('#94a3b8').stroke();
            cursorY += subH + 6 * sy;
          } else if (subVar === 'crimson_ink_deck') {
            doc.fillColor('#991b1b').text(subText, innerX + 2, cursorY, {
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
            doc.fillColor(textHex).text(subText, innerX + 6 * sx, cursorY + 1.5 * sy, {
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
              Math.min(24 * sy, doc.heightOfString(`▪ ${bt}`, { width: bColW }))
            );
            const stripH = useTwoColBullets
              ? Math.max(rowHeights[0] || 12, rowHeights[1] || 12) + (bullets[2] ? rowHeights[2] + 3 * sy : 0) + 6 * sy
              : rowHeights.reduce((a, c) => a + c + 2 * sy, 0) + 5 * sy;

            if (cursorY + stripH + 24 * sy < by + bh) {
              doc.rect(innerX, cursorY, innerW, stripH).fill('#f8fafc');
              doc.moveTo(innerX, cursorY).lineTo(innerX, cursorY + stripH).lineWidth(1.6).strokeColor(topAccent).stroke();
              let byOff = cursorY + 3 * sy;
              if (useTwoColBullets) {
                doc.fillColor('#1e293b').text(`▪ ${bullets[0]}`, innerX + 6 * sx, byOff, { width: bColW, height: rowHeights[0] + 2, ellipsis: true });
                doc.fillColor('#1e293b').text(`▪ ${bullets[1]}`, innerX + 10 * sx + bColW, byOff, { width: bColW, height: rowHeights[1] + 2, ellipsis: true });
                if (bullets[2]) {
                  byOff += Math.max(rowHeights[0], rowHeights[1]) + 2.5 * sy;
                  doc.fillColor('#1e293b').text(`▪ ${bullets[2]}`, innerX + 6 * sx, byOff, { width: innerW - 10 * sx, height: rowHeights[2] + 2, ellipsis: true });
                }
              } else {
                for (let bi = 0; bi < bullets.length; bi++) {
                  doc.fillColor('#1e293b').text(`▪ ${bullets[bi]}`, innerX + 6 * sx, byOff, { width: bColW, height: rowHeights[bi] + 2, ellipsis: true });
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

        // Typography metrics locked for paper-wide consistency
        const blockScript = detectedScript;
        const bodyFontPt = scaleFont(
          Math.max(8.2, Math.min(11.8, b.bodyFontSize || (blockScript === 'en' ? 9.5 : 9.4)))
        );
        const targetBodyLH = b.bodyLineHeight || (blockScript === 'en' ? 1.35 : 1.34);
        const lineGap = Math.max(1.1, bodyFontPt * targetBodyLH - bodyFontPt);
        const colGap = 9 * sx;
        const renderCols = Math.max(1, Math.min(cols, Math.floor(innerW / (58 * sx)) || 1));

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
        const singleColCheckW = (innerW - colGap * (renderCols - 1)) / renderCols;
        const bodyTextAlign: 'left' | 'justify' =
          blockScript !== 'en' && (renderCols === 1 || singleColCheckW < 120) ? 'left' : 'justify';

        // Photo & Body Layout (Mode A Two-Zone L-Wrap vs Mode B/C Top/In-Col + Slack Growth)
        const photoPlacement = b.effectivePhotoPlacement || b.imagePlacement || (renderCols >= 2 ? 'left' : 'top');
        const photoBuf =
          b.imageUrl && photoPlacement !== 'none' && b.imagePlacement !== 'none'
            ? imageBufferMap.get(b.imageUrl)
            : undefined;

        let drawnTwoZone = false;
        if (photoBuf && availH > 46 * sy) {
          let natRatio = 1.48;
          try {
            const imgMeta = (doc as any).openImage(photoBuf);
            if (imgMeta?.width && imgMeta?.height) {
              natRatio = Math.max(0.58, Math.min(2.2, imgMeta.width / imgMeta.height));
            }
          } catch {
            // keep default landscape ratio
          }

          const caption = cleanPdfText(filterAuthenticPhotoCaption(b.imageCaption));
          const capFontPt = scaleFont(7.6);
          const capH = caption ? 12.5 * sy : 0;

          // Mode A: Two-Zone L-Wrap when multi-column and placement is left or right
          if (renderCols >= 2 && (photoPlacement === 'left' || photoPlacement === 'right')) {
            const photoCols = Math.max(1, Math.min(renderCols - 1, b.photoColumnSpan || (renderCols >= 4 ? 2 : 1)));
            const sideCols = renderCols - photoCols;
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const photoZoneW = photoCols * singleColW + (photoCols - 1) * colGap;
            const sideZoneW = sideCols * singleColW + (sideCols - 1) * colGap;

            const minSafeH = Math.min(availH * 0.56, photoZoneW / (natRatio * 1.48));
            const maxSafeH = Math.min(availH * 0.84, photoZoneW / (natRatio * 0.56));
            let photoH = Math.max(
              minSafeH,
              Math.min(maxSafeH, b.imageHeight ? b.imageHeight * sy : photoZoneW / natRatio)
            );

            // Compute optimal word split using actual measured body font height
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const words = fullBody ? fullBody.split(/\s+/) : [];
            const sideSingleColW = (sideZoneW - colGap * (sideCols - 1)) / sideCols;

            const computeSplitIdx = (targetSideH: number): number => {
              if (words.length === 0) return 0;
              let lo = 0;
              let hi = words.length;
              let best = 0;
              while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const cand = words.slice(0, mid).join(' ');
                const hMeasured = cand
                  ? doc.heightOfString(cand, { width: sideSingleColW, lineGap }) / sideCols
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

            let splitIdx = computeSplitIdx(photoH + capH);
            let bottomWords = words.slice(splitIdx).join(' ');
            const fullSingleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const estBottomH = bottomWords
              ? doc.heightOfString(bottomWords, { width: fullSingleColW, lineGap }) / renderCols
              : 0;
            const bottomAvail = Math.max(0, availH - (photoH + capH + 4 * sy));
            const slack = bottomAvail - estBottomH;

            // Absorb empty box bottom aggressively by expanding photo height cleanly inside aspect bounds
            if (slack > 10 * sy && photoH < maxSafeH) {
              const targetPhotoH = Math.min(maxSafeH, photoH + slack * 0.92);
              if (targetPhotoH > photoH + 4 * sy) {
                photoH = targetPhotoH;
                splitIdx = computeSplitIdx(photoH + capH);
                bottomWords = words.slice(splitIdx).join(' ');
              }
            }

            // If 3-col side-wrap STILL leaves a large bottom void under the photo, promote cleanly to Mode B top panoramic banner
            const postBottomH = bottomWords
              ? doc.heightOfString(bottomWords, { width: fullSingleColW, lineGap }) / renderCols
              : 0;
            const postSlack = Math.max(0, availH - (photoH + capH + 4 * sy)) - postBottomH;
            const shouldPromoteToTopBanner = renderCols === 3 && postSlack > 36 * sy;

            if (!shouldPromoteToTopBanner) {
              const sideWords = words.slice(0, splitIdx).join(' ');
              const isLeftPhoto = photoPlacement === 'left';
              const photoX = isLeftPhoto ? innerX : innerX + sideZoneW + colGap;
              const sideX = isLeftPhoto ? innerX + photoZoneW + colGap : innerX;

              try {
                doc.save();
                doc.rect(photoX, cursorY, photoZoneW, photoH).clip();
                doc.image(photoBuf, photoX, cursorY, {
                  cover: [photoZoneW, photoH],
                  align: 'center',
                  valign: 'center',
                });
                doc.restore();
                doc.rect(photoX, cursorY, photoZoneW, photoH).lineWidth(0.55).strokeColor('#cbd5e1').stroke();

                if (caption) {
                  doc.font(fontBundle.body).fillColor('#334155').fontSize(capFontPt).text(
                    caption,
                    photoX + 2,
                    cursorY + photoH + 1.5 * sy,
                    { width: photoZoneW - 4, height: capH, ellipsis: true }
                  );
                }

                const sideZoneH = Math.min(availH, photoH + capH);
                const sideAlign: 'left' | 'justify' =
                  blockScript !== 'en' && (sideCols === 1 || sideSingleColW < 120) ? 'left' : bodyTextAlign;
                if (sideWords && sideZoneH > 14) {
                  doc.font(fontBundle.body).fillColor('#111827').fontSize(bodyFontPt).text(
                    sideWords,
                    sideX,
                    cursorY,
                    {
                      width: sideZoneW,
                      height: sideZoneH,
                      columns: sideCols,
                      columnGap: colGap,
                      align: sideAlign,
                      lineGap,
                    }
                  );
                }

                const belowY = cursorY + sideZoneH + 4 * sy;
                const belowH = Math.max(0, availH - sideZoneH - 4 * sy);
                if (bottomWords && belowH > 14) {
                  doc.font(fontBundle.body).fontSize(bodyFontPt);
                  const fittedBottom = fitTextToCompleteSentencesForPdfKit(
                    doc,
                    bottomWords,
                    fullSingleColW,
                    renderCols,
                    belowH,
                    lineGap
                  );
                  if (renderCols > 1) {
                    for (let c = 1; c < renderCols; c++) {
                      const ruleX = innerX + c * fullSingleColW + (c - 0.5) * colGap;
                      doc.moveTo(ruleX, belowY + 1).lineTo(ruleX, belowY + belowH - 2).lineWidth(0.45).strokeColor('#cbd5e1').stroke();
                    }
                  }
                  doc.fillColor('#111827').text(
                    fittedBottom,
                    innerX,
                    belowY,
                    {
                      width: innerW,
                      height: belowH,
                      columns: renderCols,
                      columnGap: colGap,
                      align: bodyTextAlign,
                      lineGap,
                    }
                  );
                }
                drawnTwoZone = true;
              } catch {
                drawnTwoZone = false;
              }
            }
          }

          // Mode B / C: Top Photo with aggressive aspect-safe slack growth to eliminate bottom whitespace
          if (!drawnTwoZone) {
            const photoW = innerW;
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const estFullBodyH = fullBody
              ? doc.heightOfString(fullBody, { width: singleColW, lineGap }) / renderCols
              : 0;
            const minReadableBodyH = fullBody ? Math.min(availH * 0.40, (bodyFontPt + lineGap) * 4.0) : 0;
            const maxSafeH = Math.min(
              availH - minReadableBodyH - capH - 3 * sy,
              photoW / (natRatio * 0.54)
            );
            const basePhotoH = b.imageHeight ? b.imageHeight * sy : Math.min(availH * 0.48, photoW / natRatio);
            const spareH = Math.max(0, availH - estFullBodyH - capH - 4 * sy);
            const photoH = Math.max(
              44 * sy,
              Math.min(Math.max(44 * sy, maxSafeH), Math.max(basePhotoH, spareH * 0.94))
            );

            try {
              doc.save();
              doc.rect(innerX, cursorY, photoW, photoH).clip();
              doc.image(photoBuf, innerX, cursorY, {
                cover: [photoW, photoH],
                align: 'center',
                valign: 'center',
              });
              doc.restore();
              doc.rect(innerX, cursorY, photoW, photoH).lineWidth(0.55).strokeColor('#cbd5e1').stroke();
              cursorY += photoH + 2 * sy;

              if (caption && cursorY + capH < by + bh - jumpReserveH) {
                doc.font(fontBundle.body).fillColor('#334155').fontSize(capFontPt).text(
                  caption,
                  innerX + 2,
                  cursorY,
                  { width: innerW - 4, height: capH, ellipsis: true }
                );
                cursorY += capH;
              }
            } catch {
              // skip corrupted image buffer cleanly
            }
          }
        }

        // Standard single-zone body text with classic 0.45pt hairline column rules between multi-column text streams
        if (!drawnTwoZone) {
          const bodyAvailH = by + bh - cursorY - jumpReserveH;
          if (fullBody && bodyAvailH > 14) {
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const fittedBody = fitTextToCompleteSentencesForPdfKit(
              doc,
              fullBody,
              singleColW,
              renderCols,
              bodyAvailH,
              lineGap
            );
            if (renderCols > 1) {
              for (let c = 1; c < renderCols; c++) {
                const ruleX = innerX + c * singleColW + (c - 0.5) * colGap;
                doc.moveTo(ruleX, cursorY + 1).lineTo(ruleX, cursorY + bodyAvailH - 2).lineWidth(0.45).strokeColor('#cbd5e1').stroke();
              }
            }
            doc.fillColor('#111827').text(
              fittedBody,
              innerX,
              cursorY,
              {
                width: innerW,
                height: bodyAvailH,
                columns: renderCols,
                columnGap: colGap,
                align: bodyTextAlign,
                lineGap,
              }
            );
          }
        }

        // Understated classic broadsheet continuation jump indicator
        if (hasJumpBadge && b.continuedOnPage) {
          const jumpText = cleanPdfText(b.localizedLabels?.continuedOn || `Continued on Page ${b.continuedOnPage} ▸`);
          const pillW = Math.min(innerW * 0.78, Math.max(76 * sx, jumpText.length * 5.2 * sx));
          const pillH = 12 * sy;
          const pillX = innerX + innerW - pillW;
          const pillY = by + bh - pillH - 2 * sy;
          doc.rect(pillX, pillY, pillW, pillH).fill('#ffffff');
          doc.font(fontBundle.body).fillColor('#991b1b').fontSize(scaleFont(7.6)).text(
            jumpText,
            pillX + 3,
            pillY + 2 * sy,
            { width: pillW - 6, align: 'right', lineBreak: false, ellipsis: true }
          );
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
        doc.font(fontBundle.body).fillColor('#ffffff').fontSize(scaleFont(8)).text(
          cleanPdfText(ad.sponsorLabel || 'Sponsor'),
          ax + 5,
          ay + ah - footerH + 3.5 * sy,
          { width: aw * 0.65, lineBreak: false, ellipsis: true }
        );
        doc.font(fontBundle.body).fillColor('#fcd34d').fontSize(scaleFont(8)).text(
          `AD · ${ad.columnSpan || 2} COLS`,
          ax + aw * 0.62,
          ay + ah - footerH + 3.5 * sy,
          { width: aw * 0.35 - 4, align: 'right', lineBreak: false }
        );
        doc.restore();
      }

      // 4. Classic Print Editorial Fillers (Sharp 0pt Corners, Flat Newsprint, Oxford Rules)
      for (const f of page.fillerPlacements || []) {
        const fx = (f.x || 0) * sx;
        const fy = (f.y || 0) * sy;
        const fw = Math.max(40, (f.width || 140) * sx);
        const fh = Math.max(32, (f.height || 70) * sy);
        const accent = f.kind === 'promo' ? '#991b1b' : '#0f172a';
        const bgFill = f.bgHex === '#f8fafc' ? '#f8fafc' : '#ffffff';
        const hdrH = 15 * sy;

        doc.save();
        doc.rect(fx, fy, fw, fh).clip();
        doc.rect(fx, fy, fw, fh).lineWidth(0.9).fillAndStroke(bgFill, '#0f172a');
        doc.moveTo(fx, fy + 1).lineTo(fx + fw, fy + 1).lineWidth(2.0).strokeColor(accent).stroke();
        doc.moveTo(fx, fy + hdrH).lineTo(fx + fw, fy + hdrH).lineWidth(0.6).strokeColor('#cbd5e1').stroke();
        doc.font(fontBundle.body).fillColor(accent).fontSize(scaleFont(8.8)).text(
          cleanPdfText(f.title || 'Edition Notice'),
          fx + 4,
          fy + 3.5 * sy,
          { width: fw - 8, align: 'center', lineBreak: false, ellipsis: true }
        );
        doc.font(fontBundle.body).fillColor('#0f172a').fontSize(scaleFont(fh >= 80 * sy ? 10.2 : 9.2)).text(
          cleanPdfText(f.body),
          fx + 6,
          fy + hdrH + 4 * sy,
          { width: fw - 12, height: Math.max(12, fh - hdrH - 12 * sy), align: 'center', ellipsis: true }
        );
        doc.restore();
      }

      // 5. Statutory Imprint (Last Page) + Running Footer
      const footerTop = (pxH - 36) * sy;
      if (isLast && params.imprintText) {
        const impY = footerTop - 36 * sy;
        doc.moveTo(marginX, impY).lineTo(pageWidthPt - rightMarginX, impY).lineWidth(0.7).strokeColor('#0f172a').stroke();
        doc.font(fontBundle.body).fillColor('#334155').fontSize(scaleFont(8)).text(
          cleanPdfText(params.imprintText),
          marginX,
          impY + 5 * sy,
          { width: contentW, align: 'center', height: 28 * sy, ellipsis: true }
        );
      }

      doc.moveTo(marginX, footerTop).lineTo(pageWidthPt - rightMarginX, footerTop).lineWidth(1.1).strokeColor('#0f172a').stroke();
      doc.font(fontBundle.body).fillColor('#334155').fontSize(scaleFont(8.8))
        .text(cleanPdfText(params.brandName), marginX, footerTop + 4 * sy, {
          width: contentW * 0.4,
          align: 'left',
          lineBreak: false,
          ellipsis: true,
        })
        .text(`${pageWord} ${pNum} / ${totalPages}`, marginX + contentW * 0.35, footerTop + 4 * sy, {
          width: contentW * 0.3,
          align: 'center',
          lineBreak: false,
        })
        .text(cleanPdfText(displayEditionDate), marginX + contentW * 0.65, footerTop + 4 * sy, {
          width: contentW * 0.35,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.end();
  });
}
