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
    const teKeys = ['Ramabhadra', 'Ramaraja', 'Suranna', 'SreeKrushnadevaraya', 'Gidugu', 'Mallanna'];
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
    const bodyFont = displayMap.Mallanna || localRegular;
    const headlineDefault = displayMap.Ramabhadra || localSerif || localRegular;
    const headlineVariants = [
      displayMap.Ramabhadra,
      displayMap.Ramaraja,
      displayMap.Suranna,
      displayMap.SreeKrushnadevaraya,
      displayMap.Gidugu,
      localSerif,
      localRegular,
    ].filter((v): v is string => Boolean(v));

    return {
      body: bodyFont,
      headlineDefault,
      headlineVariants: headlineVariants.length > 0 ? headlineVariants : [localRegular],
      displayMap,
      masthead: displayMap.Ramaraja || displayMap.Ramabhadra || localSerif || localBold,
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
  if (lower.includes('ramaraja') && bundle.displayMap.Ramaraja) return bundle.displayMap.Ramaraja;
  if (lower.includes('suranna') && bundle.displayMap.Suranna) return bundle.displayMap.Suranna;
  if (lower.includes('krushna') && bundle.displayMap.SreeKrushnadevaraya) return bundle.displayMap.SreeKrushnadevaraya;
  if (lower.includes('gidugu') && bundle.displayMap.Gidugu) return bundle.displayMap.Gidugu;
  if (lower.includes('ramabhadra') && bundle.displayMap.Ramabhadra) return bundle.displayMap.Ramabhadra;
  if (lower.includes('mallanna') && bundle.displayMap.Mallanna) return bundle.displayMap.Mallanna;
  return bundle.headlineVariants[Math.abs(index) % bundle.headlineVariants.length] || bundle.headlineDefault;
}

function drawVerticalColumnRules(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  colCount: number,
  colGap: number,
  strokeHex = '#cbd5e1'
) {
  if (colCount < 2 || h <= 6) return;
  const singleW = (w - colGap * (colCount - 1)) / colCount;
  for (let c = 1; c < colCount; c++) {
    const rx = x + c * singleW + (c - 0.5) * colGap;
    doc.moveTo(rx, y).lineTo(rx, y + h).lineWidth(0.45).strokeColor(strokeHex).stroke();
  }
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
  const colonIdx = trimmed.indexOf(':');
  const hasColonSplit = colonIdx > 1 && colonIdx < trimmed.length - 2;

  if (hasColonSplit) {
    const leadPart = trimmed.slice(0, colonIdx + 1);
    const tailPart = trimmed.slice(colonIdx + 1);
    const wLead = doc.widthOfString(leadPart);
    const wTail = doc.widthOfString(tailPart);
    const totalW = wLead + wTail;

    if (totalW <= width) {
      const startX = align === 'center' ? x + Math.max(0, (width - totalW) / 2) : x;
      doc.fillColor(contrastInk).text(leadPart, startX, y, { lineBreak: false });
      doc.fillColor(baseInk).text(tailPart, startX + wLead, y, { lineBreak: false });
      return lineH;
    }
  }

  const ink = isSecondLine ? contrastInk : baseInk;
  doc.fillColor(ink).text(trimmed, x, y, {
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

  return new Promise<CompiledEditionPdfResult>((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      compress: true,
      info: {
        Title: `${params.brandName} — ${params.editionDate}`,
        Author: params.brandName,
        Subject: `Print Edition (${params.editionDate})`,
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
          .text(cleanPdfText(params.editionDate), marginX, metaRuleY + 4.5 * sy, {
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
          .text(`${rniText}${pageWord}: ${totalPages}`, marginX + contentW * 0.70, metaRuleY + 4.5 * sy, {
            width: contentW * 0.30,
            align: 'right',
            lineBreak: false,
          });

        doc.moveTo(marginX, mhBottom - 3 * sy).lineTo(pageWidthPt - rightMarginX, mhBottom - 3 * sy).lineWidth(1.9).strokeColor(primaryColor).stroke();
        doc.moveTo(marginX, mhBottom).lineTo(pageWidthPt - rightMarginX, mhBottom).lineWidth(0.6).strokeColor(primaryColor).stroke();
      } else {
        const hdrTop = (params.gridMargins?.top ?? 20) * sy;
        const hdrHeight = 38 * sy;
        doc.moveTo(marginX, hdrTop).lineTo(pageWidthPt - rightMarginX, hdrTop).lineWidth(1.8).strokeColor(primaryColor).stroke();
        doc.moveTo(marginX, hdrTop + hdrHeight).lineTo(pageWidthPt - rightMarginX, hdrTop + hdrHeight).lineWidth(0.8).strokeColor('#334155').stroke();

        doc.font(fontBundle.masthead).fillColor(primaryColor).fontSize(scaleFont(12)).text(
          cleanPdfText(params.brandName),
          marginX,
          hdrTop + 11 * sy,
          { width: contentW * 0.35, align: 'left', lineBreak: false, ellipsis: true }
        );

        const badgeW = Math.min(contentW * 0.30, 220 * sx);
        const badgeX = marginX + (contentW - badgeW) / 2;
        doc.rect(badgeX, hdrTop + 6.5 * sy, badgeW, hdrHeight - 13 * sy).fill(primaryColor);
        doc.font(fontBundle.body).fillColor('#ffffff').fontSize(scaleFont(10)).text(
          sectionLabel,
          badgeX + 6,
          hdrTop + 11 * sy,
          { width: badgeW - 12, align: 'center', lineBreak: false, ellipsis: true }
        );

        doc.font(fontBundle.body).fillColor('#1e293b').fontSize(scaleFont(10.5)).text(
          `${cleanPdfText(params.editionDate)} · ${pageWord} ${pNum} / ${totalPages}`,
          marginX + contentW * 0.65,
          hdrTop + 11 * sy,
          { width: contentW * 0.35, align: 'right', lineBreak: false }
        );
      }

      // 2. Story Blocks
      const pageBlocks = (page.blocks || []) as ArticlePlacement[];
      for (let bIdx = 0; bIdx < pageBlocks.length; bIdx++) {
        const b = pageBlocks[bIdx];
        const bx = (b.x || 0) * sx;
        const by = (b.y || 0) * sy;
        const bw = Math.max(32, (b.width || 180) * sx);
        const bh = Math.max(42, (b.height || 140) * sy);
        const pad = (b.specialBlockStyle ? 7 : 4.5) * sx;

        doc.save();
        doc.rect(bx, by, bw, bh).clip();

        // Special Highlight Box Background & Frame OR Standard Editorial Rules
        const special = b.specialBlockStyle;
        const isLead = b.layoutRole === 'LEAD' || (b.columnSpan || 1) >= 4;
        const topAccent =
          special?.topAccentBarColor ||
          special?.accentRuleColor ||
          b.categoryAccentHex ||
          (isLead ? '#991b1b' : '#334155');
        const extractHex = (val: string | undefined, fb: string): string => {
          const m = String(val || '').match(/#[0-9a-fA-F]{3,8}/);
          return m ? m[0] : fb;
        };

        if (special) {
          doc.rect(bx, by, bw, bh).fill(special.backgroundColor || '#fef2f2');
          const borderHex = extractHex(special.border || special.borderBottom || special.borderLeft, '#e2e8f0');
          const topBorderHex = extractHex(special.borderTop, topAccent);
          doc.rect(bx + 0.6, by + 0.6, bw - 1.2, bh - 1.2)
            .lineWidth(0.85)
            .strokeColor(borderHex)
            .stroke();
          doc.moveTo(bx + 1, by + 1.5).lineTo(bx + bw - 1, by + 1.5).lineWidth(2.4).strokeColor(topBorderHex).stroke();
          if (special.cornerOrnamentColor) {
            doc.moveTo(bx + pad, by + 4.4 * sy).lineTo(bx + bw - pad, by + 4.4 * sy)
              .lineWidth(0.55).strokeColor(special.cornerOrnamentColor).stroke();
          }
        } else {
          doc.moveTo(bx + pad, by + 1).lineTo(bx + bw - pad, by + 1)
            .lineWidth(isLead ? 2.0 : 1.05).strokeColor(topAccent).stroke();
          doc.moveTo(bx + pad, by + bh - 0.5).lineTo(bx + bw - pad, by + bh - 0.5)
            .lineWidth(0.5).strokeColor('#cbd5e1').stroke();
        }

        let cursorY = by + (special ? 7 : 4.5) * sy;
        const innerX = bx + pad;
        const innerW = Math.max(20, bw - pad * 2);
        const cols = Math.max(1, Math.min(8, b.effectiveInternalCols || b.columnSpan || 1));
        const colSpan = Math.max(1, b.columnSpan || 1);

        // Continuation header bar ("Continued from Page X")
        if (b.continuedFromPage) {
          const contText = cleanPdfText(b.localizedLabels?.continuedFrom || `Continued from Page ${b.continuedFromPage}`);
          const barH = 14 * sy;
          doc.rect(innerX, cursorY, innerW, barH).fill('#eff6ff');
          doc.rect(innerX, cursorY, 2.5 * sx, barH).fill('#1e3a8a');
          doc.font(fontBundle.body).fillColor('#1e3a8a').fontSize(scaleFont(8.4)).text(
            contText,
            innerX + 6 * sx,
            cursorY + 2.5 * sy,
            { width: innerW - 10 * sx, lineBreak: false, ellipsis: true }
          );
          cursorY += barH + 3.5 * sy;
        }

        // Category kicker / Variant Header Ornament
        const hlVariant = b.headlineVariant || 'classic_editorial';
        if (b.category && (hlVariant === 'left_accent_rule' || hlVariant === 'framed_banner' || special)) {
          const kickerText = cleanPdfText(b.category).toUpperCase();
          if (kickerText) {
            const kH = 11.5 * sy;
            if (hlVariant === 'framed_banner' || special) {
              const kW = Math.min(innerW * 0.65, Math.max(46 * sx, kickerText.length * 5.6 * sx));
              doc.rect(innerX, cursorY, kW, kH).fill(topAccent);
              doc.font(fontBundle.body).fillColor('#ffffff').fontSize(scaleFont(7.5)).text(
                kickerText,
                innerX + 4 * sx,
                cursorY + 1.8 * sy,
                { width: kW - 8 * sx, lineBreak: false, ellipsis: true }
              );
            } else {
              doc.rect(innerX, cursorY + 1.5 * sy, 2.5 * sx, kH - 3 * sy).fill(topAccent);
              doc.font(fontBundle.body).fillColor(topAccent).fontSize(scaleFont(8)).text(
                kickerText,
                innerX + 5.5 * sx,
                cursorY + 1.2 * sy,
                { width: innerW - 8 * sx, lineBreak: false, ellipsis: true }
              );
            }
            cursorY += kH + 2 * sy;
          }
        }

        if (hlVariant === 'top_double_rule') {
          doc.moveTo(innerX, cursorY).lineTo(innerX + innerW, cursorY).lineWidth(1.2).strokeColor(topAccent).stroke();
          doc.moveTo(innerX, cursorY + 2.4 * sy).lineTo(innerX + innerW, cursorY + 2.4 * sy).lineWidth(0.45).strokeColor('#64748b').stroke();
          cursorY += 4.5 * sy;
        }

        // Varied Headline Lines with Two-Tone Editorial Ink
        const hlFontPath = pickHeadlineFontPath(fontBundle, b.headlineFontFamily, bIdx + pNum * 2);
        const hlAlign: 'left' | 'center' =
          colSpan >= 2 || hlVariant === 'diamond_divider' ? 'center' : 'left';
        const baseInk = b.headlineBaseInk || special?.headlineColor || '#0f172a';
        const contrastInk = b.headlineContrastInk || '#b91c1c';
        const lines =
          Array.isArray(b.headlineLines) && b.headlineLines.length > 0
            ? b.headlineLines.map((l) => cleanPdfText(l)).filter(Boolean)
            : [cleanPdfText(b.articleTitle || 'News Report')];

        const maxTotalHlH = Math.max(26 * sy, bh * (bh < 130 * sy ? 0.42 : 0.34));
        const hlStartY = cursorY;

        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          if (cursorY - hlStartY >= maxTotalHlH && lIdx > 0) break;
          const rawLineSize =
            b.headlineLineSizes?.[lIdx] ||
            b.headlineSize ||
            (colSpan >= 4 ? 28 : colSpan >= 3 ? 22 : colSpan === 2 ? 18 : 14.5);
          const linePt = scaleFont(Math.max(10.5, Math.min(44, rawLineSize)));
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
            lIdx === 1 && lines.length >= 2
          );
          cursorY += renderedH + 1 * sy;
        }
        if (hlVariant === 'underline_focus' || hlVariant === 'diamond_divider') {
          doc.moveTo(innerX + innerW * 0.25, cursorY + 1 * sy).lineTo(innerX + innerW * 0.75, cursorY + 1 * sy)
            .lineWidth(0.75).strokeColor(topAccent).stroke();
          cursorY += 2.5 * sy;
        }
        cursorY += 2.5 * sy;

        // Subheadline Deck Variant
        const subText = cleanPdfText(b.subheadline);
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
          Math.max(8.2, Math.min(11.8, b.bodyFontSize || (blockScript === 'en' ? 9.5 : 10.0)))
        );
        const targetBodyLH = b.bodyLineHeight || (blockScript === 'en' ? 1.35 : 1.40);
        const lineGap = Math.max(1.1, bodyFontPt * targetBodyLH - bodyFontPt);
        const colGap = 9 * sx;
        const renderCols = Math.max(1, Math.min(cols, Math.floor(innerW / (58 * sx)) || 1));

        const datelinePrefix = b.datelineText ? `${cleanPdfText(b.datelineText)} ` : '';
        const bylineFallback = !datelinePrefix && b.byline ? `${cleanPdfText(b.byline)}: ` : '';
        const fullBody = cleanPdfText(`${datelinePrefix || bylineFallback}${b.leadParagraph || ''} ${b.bodyContent || ''}`);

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

          const caption = cleanPdfText(b.imageCaption);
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
            const maxSafeH = Math.min(availH * 0.78, photoZoneW / (natRatio * 0.62));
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

            // Absorb empty box bottom by expanding photo height cleanly inside aspect bounds
            if (slack > 18 * sy && photoH < maxSafeH) {
              const targetPhotoH = Math.min(maxSafeH, photoH + slack * 0.85);
              if (targetPhotoH > photoH + 6 * sy) {
                photoH = targetPhotoH;
                splitIdx = computeSplitIdx(photoH + capH);
                bottomWords = words.slice(splitIdx).join(' ');
              }
            }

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
                    align: 'justify',
                    lineGap,
                    ellipsis: !bottomWords,
                  }
                );
                drawVerticalColumnRules(doc, sideX, cursorY, sideZoneW, sideZoneH, sideCols, colGap);
              }

              const belowY = cursorY + sideZoneH + 4 * sy;
              const belowH = Math.max(0, availH - sideZoneH - 4 * sy);
              if (bottomWords && belowH > 14) {
                doc.font(fontBundle.body).fillColor('#111827').fontSize(bodyFontPt).text(
                  bottomWords,
                  innerX,
                  belowY,
                  {
                    width: innerW,
                    height: belowH,
                    columns: renderCols,
                    columnGap: colGap,
                    align: 'justify',
                    lineGap,
                    ellipsis: true,
                  }
                );
                drawVerticalColumnRules(doc, innerX, belowY, innerW, belowH, renderCols, colGap);
              }
              drawnTwoZone = true;
            } catch {
              drawnTwoZone = false;
            }
          }

          // Mode B / C: Top Photo with dynamic slack growth
          if (!drawnTwoZone) {
            const photoW = innerW;
            doc.font(fontBundle.body).fontSize(bodyFontPt);
            const singleColW = (innerW - colGap * (renderCols - 1)) / renderCols;
            const estFullBodyH = fullBody
              ? doc.heightOfString(fullBody, { width: singleColW, lineGap }) / renderCols
              : 0;
            const minReadableBodyH = fullBody ? Math.min(availH * 0.44, (bodyFontPt + lineGap) * 4.2) : 0;
            const maxSafeH = Math.min(
              availH - minReadableBodyH - capH - 4 * sy,
              photoW / (natRatio * 0.62)
            );
            const basePhotoH = b.imageHeight ? b.imageHeight * sy : Math.min(availH * 0.44, photoW / natRatio);
            const spareH = Math.max(0, availH - estFullBodyH - capH - 6 * sy);
            const photoH = Math.max(
              40 * sy,
              Math.min(Math.max(40 * sy, maxSafeH), Math.max(basePhotoH, spareH))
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

        // Standard single-zone body text when Two-Zone L-wrap was not used
        if (!drawnTwoZone) {
          const bodyAvailH = by + bh - cursorY - jumpReserveH;
          if (fullBody && bodyAvailH > 14) {
            doc.font(fontBundle.body).fillColor('#111827').fontSize(bodyFontPt).text(
              fullBody,
              innerX,
              cursorY,
              {
                width: innerW,
                height: bodyAvailH,
                columns: renderCols,
                columnGap: colGap,
                align: 'justify',
                lineGap,
                ellipsis: true,
              }
            );
            drawVerticalColumnRules(doc, innerX, cursorY, innerW, bodyAvailH, renderCols, colGap);
          }
        }

        // Bottom-right continuation jump pill
        if (hasJumpBadge && b.continuedOnPage) {
          const jumpText = cleanPdfText(b.localizedLabels?.continuedOn || `Continued on Page ${b.continuedOnPage} →`);
          const pillW = Math.min(innerW * 0.78, Math.max(76 * sx, jumpText.length * 5.2 * sx));
          const pillH = 12 * sy;
          const pillX = innerX + innerW - pillW;
          const pillY = by + bh - pillH - 2 * sy;
          doc.rect(pillX, pillY, pillW, pillH).fillAndStroke('#fef2f2', '#fca5a5');
          doc.font(fontBundle.body).fillColor('#991b1b').fontSize(scaleFont(7.6)).text(
            jumpText,
            pillX + 3,
            pillY + 2 * sy,
            { width: pillW - 6, align: 'center', lineBreak: false, ellipsis: true }
          );
        }

        doc.restore();
      }

      // 3. Commercial Advertisement Blocks
      for (const ad of (page.adPlacements || []) as AdvertisementPlacement[]) {
        const ax = (ad.x || 0) * sx;
        const ay = (ad.y || 0) * sy;
        const aw = Math.max(40, (ad.width || 180) * sx);
        const ah = Math.max(40, (ad.height || 140) * sy);
        const footerH = 15 * sy;

        doc.save();
        doc.rect(ax, ay, aw, ah).fillAndStroke('#fffdf7', '#0f172a');

        const adBuf = ad.imageUrl ? imageBufferMap.get(ad.imageUrl) : undefined;
        if (adBuf) {
          try {
            doc.image(adBuf, ax + 2, ay + 2, {
              fit: [aw - 4, Math.max(16, ah - footerH - 4)],
              align: 'center',
              valign: 'center',
            });
          } catch {
            // fallback text card below
          }
        } else {
          doc.font(fontBundle.headlineDefault).fillColor('#7f1d1d').fontSize(scaleFont(14)).text(
            cleanPdfText(ad.sponsorLabel || 'Commercial Sponsor'),
            ax + 8,
            ay + (ah - footerH) * 0.35,
            { width: aw - 16, align: 'center' }
          );
          doc.font(fontBundle.body).fillColor('#475569').fontSize(scaleFont(8.5)).text(
            'DISPLAY ADVERTISEMENT',
            ax + 8,
            ay + (ah - footerH) * 0.58,
            { width: aw - 16, align: 'center' }
          );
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

      // 4. Editorial Fillers (Masthead/Promo items only — never generic clutter)
      for (const f of page.fillerPlacements || []) {
        const fx = (f.x || 0) * sx;
        const fy = (f.y || 0) * sy;
        const fw = Math.max(40, (f.width || 140) * sx);
        const fh = Math.max(32, (f.height || 70) * sy);
        const hdrBg = f.kind === 'promo' ? '#991b1b' : '#1e293b';
        const hdrH = 14 * sy;

        doc.save();
        doc.rect(fx, fy, fw, fh).clip();
        doc.rect(fx, fy, fw, fh).fillAndStroke('#f8fafc', hdrBg);
        doc.rect(fx, fy, fw, hdrH).fill(hdrBg);
        doc.font(fontBundle.body).fillColor('#ffffff').fontSize(scaleFont(8.5)).text(
          cleanPdfText(f.title || 'Edition Notice'),
          fx + 4,
          fy + 3 * sy,
          { width: fw - 8, align: 'center', lineBreak: false, ellipsis: true }
        );
        doc.font(fontBundle.body).fillColor('#0f172a').fontSize(scaleFont(fh >= 80 * sy ? 10 : 9)).text(
          cleanPdfText(f.body),
          fx + 6,
          fy + hdrH + 4 * sy,
          { width: fw - 12, height: Math.max(12, fh - hdrH - 10 * sy), align: 'center', ellipsis: true }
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
        .text(cleanPdfText(params.editionDate), marginX + contentW * 0.65, footerTop + 4 * sy, {
          width: contentW * 0.35,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.end();
  });
}
