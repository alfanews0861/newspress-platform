/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side Newspaper Edition PDF Compiler
 * Compiles planned NewspaperPage geometries directly into a press-ready multi-page
 * binary PDF on the Node.js server with embedded multi-script typography, news photos,
 * masthead, multi-column rules, commercial advertisements, editorial fillers, and imprint.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import PDFDocument from 'pdfkit';
import type { NewspaperPage, ArticlePlacement, AdvertisementPlacement } from '../types/edition';

const MM_TO_PT = 2.8346456693;
const FONT_CACHE_DIR = path.join(os.tmpdir(), 'newspress-pdf-fonts-v1');

interface FontPair {
  regular: string;
  bold: string;
  serifBold: string;
}

type ScriptFamily = 'te' | 'hi' | 'ta' | 'kn' | 'ml' | 'bn' | 'gu' | 'pa' | 'en';

const GOOGLE_FONT_URLS: Record<ScriptFamily, { regular: string; bold: string }> = {
  te: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosanstelugu/NotoSansTelugu%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosanstelugu/NotoSansTelugu%5Bwdth%2Cwght%5D.ttf',
  },
  hi: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosansdevanagari/NotoSansDevanagari%5Bwdth%2Cwght%5D.ttf',
  },
  ta: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosanstamil/NotoSansTamil%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosanstamil/NotoSansTamil%5Bwdth%2Cwght%5D.ttf',
  },
  kn: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosanskannada/NotoSansKannada%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosanskannada/NotoSansKannada%5Bwdth%2Cwght%5D.ttf',
  },
  ml: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosansmalayalam/NotoSansMalayalam%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosansmalayalam/NotoSansMalayalam%5Bwdth%2Cwght%5D.ttf',
  },
  bn: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosansbengali/NotoSansBengali%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosansbengali/NotoSansBengali%5Bwdth%2Cwght%5D.ttf',
  },
  gu: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosansgujarati/NotoSansGujarati%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosansgujarati/NotoSansGujarati%5Bwdth%2Cwght%5D.ttf',
  },
  pa: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notosansgurmukhi/NotoSansGurmukhi%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notosansgurmukhi/NotoSansGurmukhi%5Bwdth%2Cwght%5D.ttf',
  },
  en: {
    regular: 'https://github.com/google/fonts/raw/main/ofl/notoserif/NotoSerif%5Bwdth%2Cwght%5D.ttf',
    bold: 'https://github.com/google/fonts/raw/main/ofl/notoserif/NotoSerif%5Bwdth%2Cwght%5D.ttf',
  },
};

// Static Noto TTF mirrors (PDFKit handles static TTFs more reliably than variable TTFs across all scripts)
const STATIC_FONT_MIRRORS: Record<ScriptFamily, { regular: string; bold: string }> = {
  te: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansTelugu/NotoSansTelugu-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansTelugu/NotoSansTelugu-Bold.ttf',
  },
  hi: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansDevanagari/NotoSansDevanagari-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansDevanagari/NotoSansDevanagari-Bold.ttf',
  },
  ta: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansTamil/NotoSansTamil-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansTamil/NotoSansTamil-Bold.ttf',
  },
  kn: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansKannada/NotoSansKannada-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansKannada/NotoSansKannada-Bold.ttf',
  },
  ml: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansMalayalam/NotoSansMalayalam-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansMalayalam/NotoSansMalayalam-Bold.ttf',
  },
  bn: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansBengali/NotoSansBengali-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansBengali/NotoSansBengali-Bold.ttf',
  },
  gu: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansGujarati/NotoSansGujarati-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansGujarati/NotoSansGujarati-Bold.ttf',
  },
  pa: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansGurmukhi/NotoSansGurmukhi-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansGurmukhi/NotoSansGurmukhi-Bold.ttf',
  },
  en: {
    regular: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSerif/NotoSerif-Regular.ttf',
    bold: 'https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSerif/NotoSerif-Bold.ttf',
  },
};

function detectScriptFromText(sample: string): ScriptFamily {
  if (/[\u0C00-\u0C7F]/.test(sample)) return 'te';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0B80-\u0BFF]/.test(sample)) return 'ta';
  if (/[\u0C80-\u0CFF]/.test(sample)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(sample)) return 'ml';
  if (/[\u0980-\u09FF]/.test(sample)) return 'bn';
  if (/[\u0A80-\u0AFF]/.test(sample)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(sample)) return 'pa';
  return 'en';
}

function getSystemFallbackFonts(): FontPair {
  const dejavuSerif = '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf';
  const dejavuSerifBold = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf';
  const dejavuSans = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  const dejavuSansBold = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';

  const regular = fs.existsSync(dejavuSans)
    ? dejavuSans
    : fs.existsSync(dejavuSerif)
      ? dejavuSerif
      : 'Helvetica';
  const bold = fs.existsSync(dejavuSansBold)
    ? dejavuSansBold
    : fs.existsSync(dejavuSerifBold)
      ? dejavuSerifBold
      : 'Helvetica-Bold';
  const serifBold = fs.existsSync(dejavuSerifBold) ? dejavuSerifBold : bold;

  return { regular, bold, serifBold };
}

async function ensureFontFile(cacheName: string, urls: string[]): Promise<string | null> {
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
        const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!resp.ok) continue;
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.byteLength < 12000) continue;
        // Verify TrueType/OpenType magic header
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
    // fallback handled by caller
  }
  return null;
}

async function resolveFontsForScript(script: ScriptFamily): Promise<FontPair> {
  const fallback = getSystemFallbackFonts();
  if (script === 'en') {
    const reg = await ensureFontFile('NotoSerif-Regular.ttf', [
      STATIC_FONT_MIRRORS.en.regular,
      GOOGLE_FONT_URLS.en.regular,
    ]);
    const bld = await ensureFontFile('NotoSerif-Bold.ttf', [
      STATIC_FONT_MIRRORS.en.bold,
      GOOGLE_FONT_URLS.en.bold,
    ]);
    return {
      regular: reg || fallback.regular,
      bold: bld || reg || fallback.bold,
      serifBold: bld || fallback.serifBold,
    };
  }

  const [reg, bld] = await Promise.all([
    ensureFontFile(`Noto-${script}-Regular.ttf`, [
      STATIC_FONT_MIRRORS[script].regular,
      GOOGLE_FONT_URLS[script].regular,
    ]),
    ensureFontFile(`Noto-${script}-Bold.ttf`, [
      STATIC_FONT_MIRRORS[script].bold,
      GOOGLE_FONT_URLS[script].bold,
    ]),
  ]);

  return {
    regular: reg || fallback.regular,
    bold: bld || reg || fallback.bold,
    serifBold: bld || reg || fallback.serifBold,
  };
}

function isSupportedPdfImageBuffer(buf: Buffer): boolean {
  if (buf.byteLength < 16) return false;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // PNG: 89 50 4E 47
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
    // 1. Inline data URL (jpeg / png)
    if (trimmed.startsWith('data:image/')) {
      const match = trimmed.match(/^data:image\/(jpeg|jpg|png);base64,(.+)$/i);
      if (!match) return null;
      const buf = Buffer.from(match[2], 'base64');
      return isSupportedPdfImageBuffer(buf) ? buf : null;
    }

    // 2. Local workspace asset (/assets/... or /src/assets/...)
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

    // 3. Remote HTTP(S) image via SSRF-guarded fetcher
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
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface CompileEditionPdfParams {
  editionId: string;
  brandName: string;
  brandLanguage?: string;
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
  const scaleFont = (px: number) => Math.max(6.5, px * ((sx + sy) / 2));

  // Detect primary script across brand name + headlines for authentic typography
  const textSample = [
    params.brandName,
    ...pages.flatMap((p) => (p.blocks || []).slice(0, 4).map((b) => `${b.articleTitle || ''} ${b.leadParagraph || ''}`)),
  ].join(' ');
  const detectedScript = detectScriptFromText(textSample);
  const fonts = await resolveFontsForScript(detectedScript);

  // Preload unique photos (bounded concurrency & cap to keep compilation snappy)
  const imageUrls = new Set<string>();
  for (const p of pages) {
    for (const b of p.blocks || []) {
      if (b.imageUrl && b.imagePlacement !== 'none') imageUrls.add(b.imageUrl);
    }
    for (const ad of p.adPlacements || []) {
      if (ad.imageUrl) imageUrls.add(ad.imageUrl);
    }
  }
  const imageBufferMap = new Map<string, Buffer>();
  const urlList = Array.from(imageUrls).slice(0, 32);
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

    const useRegular = () => doc.font(fonts.regular);
    const useBold = () => doc.font(fonts.bold);
    const useMasthead = () => doc.font(fonts.serifBold);

    const totalPages = pages.length;
    const marginX = 36 * sx;
    const contentW = pageWidthPt - marginX * 2;

    for (let idx = 0; idx < totalPages; idx++) {
      const page = pages[idx];
      const pNum = page.pageNumber || idx + 1;
      const isFirst = pNum === 1;
      const isLast = pNum === totalPages;
      const sectionLabel = cleanPdfText(page.sectionName || (isFirst ? 'Front Page' : `Page ${pNum}`));

      doc.addPage({
        size: [pageWidthPt, pageHeightPt],
        margin: 0,
      });

      // Crisp white newsprint background
      doc.rect(0, 0, pageWidthPt, pageHeightPt).fill('#ffffff');

      // 1. Masthead (Page 1) or Running Folio Header (Inner Pages)
      if (isFirst) {
        const mhTop = 20 * sy;
        const mhBottom = 142 * sy;
        useMasthead()
          .fillColor('#0f172a')
          .fontSize(scaleFont(42))
          .text(cleanPdfText(params.brandName), marginX, mhTop + 8 * sy, {
            width: contentW,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });

        // Double press rule beneath masthead
        const metaRuleY = mhBottom - 22 * sy;
        doc
          .moveTo(marginX, metaRuleY)
          .lineTo(pageWidthPt - marginX, metaRuleY)
          .lineWidth(0.9)
          .strokeColor('#334155')
          .stroke();

        useRegular()
          .fillColor('#1e293b')
          .fontSize(scaleFont(11))
          .text(cleanPdfText(params.editionDate), marginX, metaRuleY + 4 * sy, {
            width: contentW * 0.34,
            align: 'left',
            lineBreak: false,
          })
          .text(sectionLabel, marginX + contentW * 0.33, metaRuleY + 4 * sy, {
            width: contentW * 0.34,
            align: 'center',
            lineBreak: false,
          })
          .text(`Pages: ${totalPages}`, marginX + contentW * 0.66, metaRuleY + 4 * sy, {
            width: contentW * 0.34,
            align: 'right',
            lineBreak: false,
          });

        doc
          .moveTo(marginX, mhBottom - 3 * sy)
          .lineTo(pageWidthPt - marginX, mhBottom - 3 * sy)
          .lineWidth(1.8)
          .strokeColor('#0f172a')
          .stroke();
        doc
          .moveTo(marginX, mhBottom)
          .lineTo(pageWidthPt - marginX, mhBottom)
          .lineWidth(0.6)
          .strokeColor('#0f172a')
          .stroke();
      } else {
        const hdrTop = 20 * sy;
        const hdrHeight = 36 * sy;
        doc
          .moveTo(marginX, hdrTop)
          .lineTo(pageWidthPt - marginX, hdrTop)
          .lineWidth(1.6)
          .strokeColor('#0f172a')
          .stroke();
        doc
          .moveTo(marginX, hdrTop + hdrHeight)
          .lineTo(pageWidthPt - marginX, hdrTop + hdrHeight)
          .lineWidth(0.7)
          .strokeColor('#334155')
          .stroke();

        useBold()
          .fillColor('#0f172a')
          .fontSize(scaleFont(11.5))
          .text(cleanPdfText(params.brandName), marginX, hdrTop + 10 * sy, {
            width: contentW * 0.36,
            align: 'left',
            lineBreak: false,
            ellipsis: true,
          });

        const badgeW = Math.min(contentW * 0.32, 220 * sx);
        const badgeX = marginX + (contentW - badgeW) / 2;
        doc.rect(badgeX, hdrTop + 6 * sy, badgeW, hdrHeight - 12 * sy).fill('#0f172a');
        useBold()
          .fillColor('#ffffff')
          .fontSize(scaleFont(10))
          .text(sectionLabel, badgeX + 4, hdrTop + 10 * sy, {
            width: badgeW - 8,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });

        useBold()
          .fillColor('#0f172a')
          .fontSize(scaleFont(11))
          .text(`${cleanPdfText(params.editionDate)} · Page ${pNum}`, marginX + contentW * 0.64, hdrTop + 10 * sy, {
            width: contentW * 0.36,
            align: 'right',
            lineBreak: false,
          });
      }

      // 2. Story Blocks
      for (const b of (page.blocks || []) as ArticlePlacement[]) {
        const bx = (b.x || 0) * sx;
        const by = (b.y || 0) * sy;
        const bw = Math.max(30, (b.width || 180) * sx);
        const bh = Math.max(40, (b.height || 140) * sy);
        const pad = 4 * sx;

        doc.save();
        doc.rect(bx, by, bw, bh).clip();

        // Top crimson/ink accent rule & subtle bottom separator
        const isLead = b.layoutRole === 'LEAD' || (b.columnSpan || 1) >= 4;
        doc
          .moveTo(bx + pad, by + 1)
          .lineTo(bx + bw - pad, by + 1)
          .lineWidth(isLead ? 1.8 : 1.0)
          .strokeColor(isLead ? '#991b1b' : '#334155')
          .stroke();

        doc
          .moveTo(bx + pad, by + bh - 0.5)
          .lineTo(bx + bw - pad, by + bh - 0.5)
          .lineWidth(0.5)
          .strokeColor('#cbd5e1')
          .stroke();

        let cursorY = by + 5 * sy;
        const innerX = bx + pad;
        const innerW = Math.max(20, bw - pad * 2);
        const cols = Math.max(1, Math.min(6, b.columnSpan || 1));

        // Headline
        const headlineText = cleanPdfText(b.articleTitle || 'News Report');
        let hlFontPt = scaleFont(
          Math.max(14, Math.min(42, b.headlineSize || (cols >= 4 ? 30 : cols >= 3 ? 23 : cols === 2 ? 19 : 15)))
        );
        useBold().fontSize(hlFontPt);
        const maxHeadlineH = Math.min(bh * 0.34, hlFontPt * 3.4);
        while (
          hlFontPt > 9.5 &&
          doc.heightOfString(headlineText, { width: innerW, lineGap: 1.5 }) > maxHeadlineH
        ) {
          hlFontPt -= 1;
          useBold().fontSize(hlFontPt);
        }
        const hlH = doc.heightOfString(headlineText, { width: innerW, lineGap: 1.5 });
        useBold()
          .fillColor(isLead ? '#7f1d1d' : '#0f172a')
          .fontSize(hlFontPt)
          .text(headlineText, innerX, cursorY, {
            width: innerW,
            align: cols >= 2 ? 'center' : 'left',
            lineGap: 1.5,
          });
        cursorY += hlH + 3 * sy;

        // Subheadline (if present and fits)
        const subText = cleanPdfText(b.subheadline);
        if (subText && cursorY + 18 * sy < by + bh) {
          const subFontPt = scaleFont(10.2);
          useRegular().fontSize(subFontPt);
          const subH = Math.min(28 * sy, doc.heightOfString(subText, { width: innerW - 8 }));
          doc
            .moveTo(innerX + 1, cursorY)
            .lineTo(innerX + 1, cursorY + subH)
            .lineWidth(1.6)
            .strokeColor('#b91c1c')
            .stroke();
          useRegular()
            .fillColor('#7f1d1d')
            .fontSize(subFontPt)
            .text(subText, innerX + 6, cursorY, {
              width: innerW - 8,
              height: subH + 2,
              ellipsis: true,
            });
          cursorY += subH + 4 * sy;
        }

        // Optional Photo
        const photoBuf = b.imageUrl && b.imagePlacement !== 'none' ? imageBufferMap.get(b.imageUrl) : undefined;
        const remainingHBeforePhoto = by + bh - cursorY - 4 * sy;
        if (photoBuf && remainingHBeforePhoto > 65 * sy) {
          const photoH = Math.min(remainingHBeforePhoto * 0.48, 220 * sy);
          const photoW = innerW;
          try {
            doc.save();
            doc.rect(innerX, cursorY, photoW, photoH).clip();
            doc.image(photoBuf, innerX, cursorY, {
              cover: [photoW, photoH],
              align: 'center',
              valign: 'center',
            });
            doc.restore();
            doc.rect(innerX, cursorY, photoW, photoH).lineWidth(0.5).strokeColor('#cbd5e1').stroke();
            cursorY += photoH + 2 * sy;

            const caption = cleanPdfText(b.imageCaption);
            if (caption && cursorY + 14 * sy < by + bh) {
              const capFont = scaleFont(7.8);
              useRegular()
                .fillColor('#334155')
                .fontSize(capFont)
                .text(caption, innerX + 2, cursorY, {
                  width: innerW - 4,
                  height: 14 * sy,
                  ellipsis: true,
                });
              cursorY += 12 * sy;
            }
          } catch {
            // Skip unreadable photo cleanly
          }
        }

        // Multi-Column Body Copy
        const bodyAvailH = by + bh - cursorY - 4 * sy;
        const bylinePrefix = b.byline ? `${cleanPdfText(b.byline)}: ` : '';
        const fullBody = cleanPdfText(`${bylinePrefix}${b.leadParagraph || ''} ${b.bodyContent || ''}`);
        if (fullBody && bodyAvailH > 16) {
          const bodyFontPt = scaleFont(Math.max(9.8, Math.min(12.2, b.bodyFontSize || 10.8)));
          const colGap = 10 * sx;
          const colCount = Math.max(1, Math.min(cols, Math.floor(innerW / 70) || 1));

          useRegular()
            .fillColor('#111827')
            .fontSize(bodyFontPt)
            .text(fullBody, innerX, cursorY, {
              width: innerW,
              height: bodyAvailH,
              columns: colCount,
              columnGap: colGap,
              align: 'justify',
              lineGap: 1.6,
              ellipsis: true,
            });

          // Hairline vertical rules between body columns
          if (colCount >= 2) {
            const singleColW = (innerW - colGap * (colCount - 1)) / colCount;
            for (let c = 1; c < colCount; c++) {
              const ruleX = innerX + c * singleColW + (c - 0.5) * colGap;
              doc
                .moveTo(ruleX, cursorY)
                .lineTo(ruleX, cursorY + bodyAvailH)
                .lineWidth(0.45)
                .strokeColor('#cbd5e1')
                .stroke();
            }
          }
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
          useBold()
            .fillColor('#7f1d1d')
            .fontSize(scaleFont(14))
            .text(cleanPdfText(ad.sponsorLabel || 'Commercial Sponsor'), ax + 8, ay + (ah - footerH) * 0.35, {
              width: aw - 16,
              align: 'center',
            });
          useRegular()
            .fillColor('#475569')
            .fontSize(scaleFont(8.5))
            .text('DISPLAY ADVERTISEMENT', ax + 8, ay + (ah - footerH) * 0.58, {
              width: aw - 16,
              align: 'center',
            });
        }

        doc.rect(ax, ay + ah - footerH, aw, footerH).fill('#0f172a');
        useBold()
          .fillColor('#ffffff')
          .fontSize(scaleFont(8))
          .text(cleanPdfText(ad.sponsorLabel || 'Sponsor'), ax + 5, ay + ah - footerH + 3.5 * sy, {
            width: aw * 0.65,
            lineBreak: false,
            ellipsis: true,
          });
        useBold()
          .fillColor('#fcd34d')
          .fontSize(scaleFont(8))
          .text(`AD · ${ad.columnSpan || 2} COLS`, ax + aw * 0.62, ay + ah - footerH + 3.5 * sy, {
            width: aw * 0.35 - 4,
            align: 'right',
            lineBreak: false,
          });
        doc.restore();
      }

      // 4. Editorial Fillers (Quotes, Proverbs, Promos)
      for (const f of page.fillerPlacements || []) {
        const fx = (f.x || 0) * sx;
        const fy = (f.y || 0) * sy;
        const fw = Math.max(40, (f.width || 140) * sx);
        const fh = Math.max(32, (f.height || 70) * sy);
        const hdrBg =
          f.kind === 'promo'
            ? '#991b1b'
            : f.kind === 'quote'
              ? '#1e293b'
              : f.kind === 'neeti'
                ? '#92400e'
                : '#065f46';
        const hdrH = 14 * sy;

        doc.save();
        doc.rect(fx, fy, fw, fh).clip();
        doc.rect(fx, fy, fw, fh).fillAndStroke('#fffbeb', hdrBg);
        doc.rect(fx, fy, fw, hdrH).fill(hdrBg);
        useBold()
          .fillColor('#ffffff')
          .fontSize(scaleFont(8.5))
          .text(cleanPdfText(f.title || 'Editorial Note'), fx + 4, fy + 3 * sy, {
            width: fw - 8,
            align: 'center',
            lineBreak: false,
            ellipsis: true,
          });
        useRegular()
          .fillColor('#0f172a')
          .fontSize(scaleFont(fh >= 80 * sy ? 10.5 : 9.2))
          .text(cleanPdfText(f.body), fx + 6, fy + hdrH + 4 * sy, {
            width: fw - 12,
            height: Math.max(12, fh - hdrH - 10 * sy),
            align: 'center',
            ellipsis: true,
          });
        doc.restore();
      }

      // 5. Statutory Imprint (Last Page) + Running Footer
      const footerTop = (pxH - 36) * sy;
      if (isLast && params.imprintText) {
        const impY = footerTop - 36 * sy;
        doc
          .moveTo(marginX, impY)
          .lineTo(pageWidthPt - marginX, impY)
          .lineWidth(0.7)
          .strokeColor('#0f172a')
          .stroke();
        useRegular()
          .fillColor('#334155')
          .fontSize(scaleFont(8))
          .text(cleanPdfText(params.imprintText), marginX, impY + 5 * sy, {
            width: contentW,
            align: 'center',
            height: 28 * sy,
            ellipsis: true,
          });
      }

      doc
        .moveTo(marginX, footerTop)
        .lineTo(pageWidthPt - marginX, footerTop)
        .lineWidth(1.1)
        .strokeColor('#0f172a')
        .stroke();

      useRegular()
        .fillColor('#334155')
        .fontSize(scaleFont(8.8))
        .text(cleanPdfText(params.brandName), marginX, footerTop + 4 * sy, {
          width: contentW * 0.4,
          align: 'left',
          lineBreak: false,
          ellipsis: true,
        })
        .text(`Page ${pNum} / ${totalPages}`, marginX + contentW * 0.35, footerTop + 4 * sy, {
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
