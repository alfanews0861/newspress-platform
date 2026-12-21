/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Phase 8 & 10 End-to-End 8-Page Telugu Broadsheet PDF Generation & Visual Quality Verification
 *
 * 1. Plans an 8-page 8-column Telugu broadsheet edition using the upgraded PagePlanningEngine
 *    and NewspaperLayoutOptimizer (including empty ad placeholder collapse verification).
 * 2. Compiles a print-ready 8-page binary PDF via compileEditionPagesToPdfBuffer.
 * 3. Renders all 8 pages of both the upgraded PDF and the reference baseline PDF via Ghostscript.
 * 4. Runs PdfVisualQualityInspector across all 8 pages and outputs a full per-page QA report.
 */

import fs from 'node:fs';
import path from 'node:path';
import { GridCalculationService } from '../services/gridCalculationService';
import { PagePlanningEngine } from '../services/pagePlanningEngine';
import { compileEditionPagesToPdfBuffer } from '../services/serverEditionPdfCompiler';
import { PdfVisualQualityInspector } from '../services/pdfVisualQualityInspector';
import { ImageLayoutEngine } from '../services/imageLayoutEngine';
import { isValidBookedAdvertisement } from '../services/newspaperLayoutOptimizer';
import type { NewspaperEdition, AdvertisementPlacement } from '../types/edition';
import type { NewsArticle } from '../types/news';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`QA ASSERTION FAILED: ${msg}`);
}

async function runBroadsheetQualityVerification() {
  const workspaceRoot = process.cwd();
  const dumpPath = path.resolve(workspaceRoot, 'src/data/telugu_news_database_dump.json');
  const dumpRaw = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
  const rawArticles: NewsArticle[] = Array.isArray(dumpRaw.articles) ? dumpRaw.articles : [];
  assert(rawArticles.length >= 40, `Expected >= 40 Telugu articles in dump, got ${rawArticles.length}`);

  // Collect real local high-res photographs for deterministic offline/online print embedding
  const localImgDir = path.resolve(workspaceRoot, 'public/assets/images');
  const localImages = fs
    .readdirSync(localImgDir)
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort()
    .map((f) => `/assets/images/${f}`);
  assert(localImages.length >= 4, 'Expected local print photographs in public/assets/images');

  // Verify Phase 3 binary image dimension inspector works on real JPEG assets
  const sampleBuf = fs.readFileSync(path.resolve(workspaceRoot, 'public', localImages[0].replace(/^\/+/, '')));
  const probed = ImageLayoutEngine.inspectImageDimensionsFromBuffer(sampleBuf);
  assert(Boolean(probed && probed.width > 100 && probed.height > 100), 'Binary image dimension inspection failed');
  console.log(`✓ Smart Image Probe: ${localImages[0]} -> ${probed!.width}x${probed!.height} (${probed!.orientation}, ratio=${probed!.aspectRatio.toFixed(2)})`);

  // Verify smart cover vs contain decision on a wide logo/wordmark (e.g. ANTHROPIC 3.2:1 banner)
  const logoFrame = ImageLayoutEngine.computeSmartImageFraming({
    naturalWidth: 1200,
    naturalHeight: 360,
    frameWidthPx: 260,
    minHeightPx: 90,
    maxHeightPx: 180,
    targetHeightPx: 145,
    url: 'https://cdn.example.com/anthropic-logo-banner.png',
    caption: 'Anthropic brand wordmark',
  });
  assert(logoFrame.fitMode === 'contain', `Expected 'contain' for logo/wordmark, got '${logoFrame.fitMode}'`);
  console.log(`✓ Logo Protection Verified: wide wordmark automatically uses fitMode='${logoFrame.fitMode}' (zero cropped letters)`);

  // Verify portrait headshot preserves headroom & avoids extreme horizontal crop
  const portraitFrame = ImageLayoutEngine.computeSmartImageFraming({
    naturalWidth: 720,
    naturalHeight: 1080,
    frameWidthPx: 320,
    minHeightPx: 110,
    maxHeightPx: 180,
    targetHeightPx: 160,
  });
  assert(portraitFrame.focalY <= 18, `Portrait focalY must preserve upper headroom (<= 18%), got ${portraitFrame.focalY}%`);
  console.log(`✓ Portrait Headroom Verified: focalY=${portraitFrame.focalY}%, fitMode='${portraitFrame.fitMode}', frame=${portraitFrame.frameWidthPx}x${portraitFrame.frameHeightPx}`);

  // Prepare full 100-story authentic Telugu dataset with distinct image URLs so duplicate-photo suppression
  // never hides distinct stories, while safeImageFetcher maps reliably to local high-res newsroom JPEGs!
  const localImgBuffers = localImages.map((rel) =>
    fs.readFileSync(path.resolve(workspaceRoot, 'public', rel.replace(/^\/+/, '')))
  );
  const stories: NewsArticle[] = rawArticles.map((a, idx) => {
    const imgUrl =
      idx % 3 === 2
        ? undefined
        : `https://images.samhitha.local/news/${a.articleId}-${idx}.jpg`;
    return {
      ...a,
      editorialStatus: 'approved',
      heroImageUrl: imgUrl,
      imageUrl: imgUrl,
    };
  });

  const template = GridCalculationService.getTemplateForBrand({
    name: 'Samhitha Publications',
    language: 'te',
    paperSize: 'broadsheet',
    defaultColumnCount: 8,
  });
  const grid = GridCalculationService.calculatePageGrid(template);

  const edition: NewspaperEdition = {
    editionId: 'ed-samhitha-2026-12-09',
    tenantId: 'tenant-metro-chronicle',
    brandId: 'brand-samhitha',
    brandName: 'Samhitha Publications',
    editionCode: 'SP-2026-12-09',
    issueNumber: 1209,
    volumeNumber: 12,
    publicationDate: '2026-12-09',
    status: 'DESIGNING',
    totalPages: 8,
    pageCount: 8,
    placedArticlesCount: 0,
    pages: [],
    printDeadline: '2026-12-09T02:00:00.000Z',
    pressSpecs: {
      format: 'broadsheet',
      colorMode: 'cmyk',
      bleedMm: 3.5,
      dpi: 300,
    },
    createdAt: '2026-12-09T00:00:00.000Z',
    updatedAt: '2026-12-09T00:00:00.000Z',
    language: 'te',
  } as any;

  // Include an EMPTY unbooked ad placeholder to prove Phase 5 collapses it completely!
  const emptyAdPlaceholder: AdvertisementPlacement = {
    placementId: 'ad-empty-placeholder-p4',
    editionId: edition.editionId,
    pageId: `page-${edition.editionId}-4`,
    tenantId: edition.tenantId,
    x: 600,
    y: 1200,
    width: 480,
    height: 360,
    columnStart: 5,
    columnSpan: 4,
    rowStart: 60,
    rowSpan: 24,
    sponsorLabel: 'Available',
    isLocked: false,
    priority: 1,
  };
  assert(!isValidBookedAdvertisement(emptyAdPlaceholder), 'Empty ad placeholder must be identified as invalid/unbooked');

  const planned = PagePlanningEngine.planEditionLayout({
    edition,
    template,
    stories,
    advertisements: [emptyAdPlaceholder],
    targetPageCount: 8,
    brandName: 'Samhitha Publications',
  });

  assert(planned.pages.length === 8, `Expected 8 pages, got ${planned.pages.length}`);
  assert(planned.adPlacements.length === 0, `Empty ad placeholder should have collapsed, got ${planned.adPlacements.length} ads`);
  console.log(
    `✓ 8-Page Broadsheet Planned: ${planned.placements.length} placed blocks across 8 pages | Optimizer score=${planned.summary.optimizationReport?.overallScore}/100 (iterations=${planned.summary.optimizationReport?.iterationsExecuted}, moves=${planned.summary.optimizationReport?.movesCommitted}, densityStdDev=${planned.summary.optimizationReport?.crossPageDensityStdDev}%)`
  );

  // Compile print-ready 8-page binary PDF
  const compiled = await compileEditionPagesToPdfBuffer({
    editionId: edition.editionId,
    brandName: 'Samhitha Publications',
    brandLanguage: 'te',
    brandMasthead: {
      title: 'Samhitha Publications',
      subtitle: 'నిజమైన వార్తలు • నిష్పక్షపాత విశ్లేషణ • జాతీయ, రాష్ట్ర, జిల్లా సమగ్ర సంచిక',
    },
    brandColors: {
      primary: '#991b1b',
      accent: '#0f172a',
    },
    editionsList: ['హైదరాబాద్', 'విజయవాడ', 'విశాఖపట్నం', 'తిరుపతి', 'వరంగల్'],
    rniNumber: 'RNI-REGD-AP-TEL-2026',
    paperFormat: 'broadsheet',
    gridMargins: grid.margins,
    editionDate: '2026-12-09',
    widthMm: template.pageWidthMm,
    heightMm: template.pageHeightMm,
    pageWidthPx: grid.pageWidth,
    pageHeightPx: grid.pageHeight,
    pages: planned.pages,
    imprintText: 'Printed, Published and Edited on behalf of Samhitha Publications • All Rights Reserved.',
    workspaceRoot,
    safeImageFetcher: async (rawUrl: string) => {
      const m = rawUrl.match(/-(\d+)\.jpg$/);
      const idx = m ? Number(m[1]) : 0;
      return {
        contentType: 'image/jpeg',
        buffer: localImgBuffers[idx % localImgBuffers.length],
      };
    },
  });

  const outPdfPath = path.resolve(workspaceRoot, '.qa_tmp/Samhitha-Publications-2026-12-09-upgraded.pdf');
  fs.mkdirSync(path.dirname(outPdfPath), { recursive: true });
  fs.writeFileSync(outPdfPath, compiled.pdfBuffer);
  console.log(`✓ Generated 8-page PDF: ${outPdfPath} (${(compiled.sizeBytes / 1024).toFixed(1)} KB, ${compiled.pageCount} pages)`);

  // Phase 8 Automated Visual Quality Control Inspection
  const upgradedPngDir = path.resolve(workspaceRoot, '.qa_tmp/upgraded');
  const report = PdfVisualQualityInspector.inspectEdition({
    editionId: edition.editionId,
    pages: planned.pages,
    grid,
    sourceStories: stories,
    pdfPath: outPdfPath,
    renderPngDir: upgradedPngDir,
    dpi: 120,
  });

  // Also analyze the original reference PDF pixels for direct page-by-page comparison
  const refPdfPath = path.resolve(workspaceRoot, 'src/tests/fixtures/Samhitha-Publications-2026-12-09_fb1cabc3.pdf');
  let refVisualMetrics: ReturnType<typeof PdfVisualQualityInspector.analyzeRenderedPngs> = [];
  if (fs.existsSync(refPdfPath)) {
    const refPngs = PdfVisualQualityInspector.renderPdfPagesToPng({
      pdfPath: refPdfPath,
      outputDir: path.resolve(workspaceRoot, '.qa_tmp/reference'),
      dpi: 100,
      prefix: 'ref',
    });
    refVisualMetrics = PdfVisualQualityInspector.analyzeRenderedPngs(refPngs);
  }

  console.log('\n====================================================================');
  console.log('PHASE 8 & 10 AUTOMATED VISUAL QUALITY REPORT (8-PAGE BROADSHEET)');
  console.log('====================================================================');
  console.log(
    `Overall Status: ${report.overallStatus} | Overall Score: ${report.overallScore}/100 | Errors: ${report.totalErrors} | Warnings: ${report.totalWarnings} | Source Preservation: ${report.sourceArticlePreservationRate}%`
  );
  console.log('--------------------------------------------------------------------');
  for (const p of report.pages) {
    const ref = refVisualMetrics[p.pageNumber - 1];
    const vm = p.visualMetrics;
    const refStr = ref ? `Ref Ink=${ref.inkCoveragePercent}% (BlankBands=${ref.largeBlankBands.length})` : 'N/A';
    const newStr = vm ? `New Ink=${vm.inkCoveragePercent}% (Top=${vm.topHalfInkPercent}%/Bot=${vm.bottomHalfInkPercent}%, BlankBands=${vm.largeBlankBands.length})` : 'N/A';
    console.log(
      `Page ${p.pageNumber} [${p.status}] Score=${p.score}/100 | Stories=${p.articleCount} Photos=${p.photoCount} Fillers=${p.fillerCount} | Occ=${p.occupiedAreaPercent}% ColDelta=${p.columnBottomDeltaPx}px`
    );
    console.log(`   Visual: ${newStr}  vs  ${refStr}`);
    for (const d of p.defects) {
      console.log(`   [${d.severity.toUpperCase()}][${d.category}] ${d.message}`);
    }
  }
  console.log('====================================================================');
  console.log('Rendered upgraded PNGs:', report.renderedPngPaths.join(', '));
}

runBroadsheetQualityVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Broadsheet verification failed:', err);
    process.exit(1);
  });
