/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Phase 4 Layout Engine & Newspaper Page Designer Verification Suite
 * Tests 20 rigorous criteria covering:
 * 1. Page grid calculation
 * 2. Column width calculation
 * 3. Article placement
 * 4. No overlap
 * 5. No overflow
 * 6. Headline fitting
 * 7. Body text fitting
 * 8. Image placement
 * 9. Locked block preservation
 * 10. Advertisement collision prevention
 * 11. Page balance diagnostics
 * 12. Multi-page story assignment
 * 13. Editor override preservation
 * 14. Revision creation
 * 15. Autosave debounce
 * 16. Edition content license validation
 * 17. Cross-tenant isolation
 * 18. Unauthorized layout modification prevention
 * 19. Finalize permission validation
 * 20. AUTO LAYOUT deterministic behavior
 */

import { GridCalculationService } from '../services/gridCalculationService';
import { HeadlineFittingService } from '../services/headlineFittingService';
import { BodyTextFittingService } from '../services/bodyTextFittingService';
import { ImageLayoutEngine } from '../services/imageLayoutEngine';
import { PageBalanceService } from '../services/pageBalanceService';
import { PagePlanningEngine, measureStoryNaturalHeightPx } from '../services/pagePlanningEngine';
import { EditionContentEligibilityService } from '../services/editionContentEligibilityService';
import { EditionPersistenceService } from '../services/editionPersistenceService';
import { FontRegistryService } from '../services/fontRegistryService';
import {
  getRealStorySentences,
  getUniqueCompleteStorySentences,
} from '../utils/newspaperTypographyEngine';
import {
  PAPER_FORMAT_STANDARDS,
  NEWSPAPER_DESIGN_RULES,
  getLockedBodyTypography,
} from '../config/newspaperDesignStandards';
import {
  NewspaperEdition,
  NewspaperTemplate,
  NewspaperPage,
  ArticlePlacement,
  AdvertisementPlacement,
} from '../types/edition';
import { NewsArticle } from '../types/news';
import { NewsLicense } from '../types/marketplace';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function runLayoutEngineTests() {
  console.log('====================================================');
  console.log('STARTING PHASE 4 NEWSPAPER LAYOUT ENGINE TESTS');
  console.log('====================================================');

  const mockTemplate6Col: NewspaperTemplate = {
    templateId: 'tmpl-broadsheet-6col',
    tenantId: 'tenant-metro-chronicle',
    name: 'Broadsheet 6-Column Standard',
    description: 'Traditional 6-column broadsheet format',
    pageSize: 'Broadsheet',
    pageOrientation: 'portrait',
    pageWidthMm: 350,
    pageHeightMm: 540,
    pageMarginsMm: { top: 14, bottom: 14, left: 14, right: 14 },
    columnCount: 6,
    columnGutterMm: 4.2,
    baselineGridPt: 8,
    headerHeightMm: 32,
    footerHeightMm: 12,
    allowedModules: ['masthead', 'headline', 'subheadline', 'bodyText', 'image', 'advertisement'],
    defaultTypography: {
      headlineFont: 'Newsreader, serif',
      bodyFont: 'Inter, sans-serif',
      accentFont: 'Cinzel, serif',
      baseFontSizePt: 10,
      lineHeights: { headline: 1.15, body: 1.25, caption: 1.2 },
    },
    sectionStyles: {},
    advertisementZones: [],
    imageTreatmentRules: {
      maxHeroHeightPercent: 50,
      defaultAspectRatio: '16:9',
      allowGrayscale: true,
      borderStyle: 'thin_black',
    },
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  };

  const mockEdition: NewspaperEdition = {
    editionId: 'ed-oct-04-morning',
    tenantId: 'tenant-metro-chronicle',
    brandId: 'brand-metro-morning',
    brandName: 'The Metropolitan Chronicle',
    editionCode: 'MC-2026-10-04-MORN',
    issueNumber: 47822,
    volumeNumber: 132,
    publicationDate: '2026-10-04',
    status: 'DESIGNING',
    totalPages: 2,
    pageCount: 2,
    placedArticlesCount: 0,
    pages: [],
    printDeadline: '2026-10-03T22:30:00.000Z',
    pressSpecs: {
      format: 'broadsheet',
      colorMode: 'cmyk',
      bleedMm: 3.5,
      dpi: 300,
    },
    createdAt: '2026-10-03T00:00:00.000Z',
    updatedAt: '2026-10-03T00:00:00.000Z',
  };

  const mockArticles: NewsArticle[] = [
    {
      articleId: 'art-lead-01',
      tenantId: 'tenant-metro-chronicle',
      headline: 'Subway Automated Signaling Overhaul Reaches Final Phase Across 14 Arteries',
      subheadline: 'City transit authorities confirm Monday launch for new automated train tracking network.',
      slug: 'subway-automated-signaling-overhaul',
      leadParagraph: 'After three years of overnight engineering shutdowns and $2.4B in capital upgrades, track automation goes live.',
      bodyContent: 'Civil engineers, dispatch managers, and safety compliance directors concluded the final 72-hour stress test without incident. The new signaling network replaces mechanical relays laid in 1958 with computerized fiber-optic telemetry.',
      byline: 'Sofia Chen',
      authorId: 'user-sofia-chen',
      authorType: 'staff',
      category: 'Front Page (A1)',
      tags: ['transit', 'infrastructure'],
      editorialStatus: 'approved',
      originalityVerdict: 'verified_original',
      isMarketplaceListed: false,
      isMarketplaceEligible: false,
      wordCount: 1140,
      heroImageUrl: 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=800',
      createdAt: '2026-10-03T05:00:00.000Z',
      updatedAt: '2026-10-03T05:00:00.000Z',
    },
    {
      articleId: 'art-sec-02',
      tenantId: 'tenant-metro-chronicle',
      headline: 'Autonomous Green Cargo Crane Grid Unveiled at Harbor Terminal',
      subheadline: 'Zero-emission electric gantry cranes accelerate turnaround times.',
      slug: 'autonomous-green-cargo-crane-grid',
      leadParagraph: 'A cluster of electrified rail-mounted gantry cranes began commercial trials at the deepwater container hub today.',
      bodyContent: 'Port authority officials stood on the quay as automated carriers moved 40-foot containers with centimeter accuracy without diesel exhaust emissions.',
      byline: 'Marcus Sterling',
      authorId: 'user-marcus',
      authorType: 'staff',
      category: 'Commerce & Shipping',
      tags: ['port', 'shipping'],
      editorialStatus: 'approved',
      originalityVerdict: 'verified_original',
      isMarketplaceListed: false,
      isMarketplaceEligible: false,
      wordCount: 850,
      heroImageUrl: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800',
      createdAt: '2026-10-03T06:00:00.000Z',
      updatedAt: '2026-10-03T06:00:00.000Z',
    },
    {
      articleId: 'art-feature-03',
      tenantId: 'tenant-metro-chronicle',
      headline: 'City Council Approves $180M Affordable Housing Trust for Waterfront',
      slug: 'city-council-approves-housing-trust',
      leadParagraph: 'Municipal lawmakers voted 38 to 11 to establish deed-restricted inclusionary zoning for residential developers.',
      bodyContent: 'The measure establishes a dedicated revolving loan fund aimed at community land trusts and non-profit housing developers.',
      byline: 'Sofia Chen',
      authorId: 'user-sofia-chen',
      authorType: 'staff',
      category: 'City Hall',
      tags: ['housing', 'city'],
      editorialStatus: 'approved',
      originalityVerdict: 'verified_original',
      isMarketplaceListed: false,
      isMarketplaceEligible: false,
      wordCount: 780,
      createdAt: '2026-10-03T06:30:00.000Z',
      updatedAt: '2026-10-03T06:30:00.000Z',
    },
    {
      articleId: 'art-brief-04',
      tenantId: 'tenant-metro-chronicle',
      headline: 'Municipal Water Board Upgrades Filtration Plant in North Ward',
      slug: 'municipal-water-board-upgrades-filtration',
      leadParagraph: 'Water purity tests show 15% reduction in mineral sedimentation.',
      bodyContent: 'Upgraded sand filtration basins came online this morning following routine seasonal maintenance.',
      byline: 'David Okafor',
      authorId: 'user-david',
      authorType: 'freelance',
      category: 'Local Briefs',
      tags: ['water', 'environment'],
      editorialStatus: 'approved',
      originalityVerdict: 'verified_original',
      isMarketplaceListed: false,
      isMarketplaceEligible: false,
      wordCount: 320,
      createdAt: '2026-10-03T07:00:00.000Z',
      updatedAt: '2026-10-03T07:00:00.000Z',
    },
  ];

  // Test 1: Page Grid Calculation
  const grid = GridCalculationService.calculatePageGrid(mockTemplate6Col);
  assert(grid.pageWidth === 700, `Page width should be 700px (350mm * 2.0 ratio), got ${grid.pageWidth}`);
  assert(grid.pageHeight === 1080, `Page height should be 1080px (540mm * 2.0 ratio), got ${grid.pageHeight}`);
  assert(grid.contentWidth === 700 - 28 - 28, `Content width should subtract margins, got ${grid.contentWidth}`);
  console.log('✓ Test 1 Passed: Page grid calculation');

  // Test 2: Column Width Calculation
  assert(grid.columnCount === 6, `Column count must be 6, got ${grid.columnCount}`);
  assert(grid.columnWidth > 0, `Column width must be positive, got ${grid.columnWidth}`);
  const totalColsSpan = grid.columnCount * grid.columnWidth + (grid.columnCount - 1) * grid.gutterWidth;
  assert(Math.abs(totalColsSpan - grid.contentWidth) <= 5, 'Sum of columns and gutters must equal content width');
  console.log('✓ Test 2 Passed: Column width calculation');

  // Test 3: Article Placement Bounds
  const col1to4 = GridCalculationService.calculateColumnBounds(grid, 1, 4);
  assert(col1to4.x === grid.margins.left, `Column 1 start should align with left margin, got ${col1to4.x}`);
  assert(col1to4.width > grid.columnWidth * 3, '4-column span width must be wider than 3 single columns');
  console.log('✓ Test 3 Passed: Article placement');

  // Test 4: No Overlap Check
  const blockA = { x: 100, y: 100, width: 200, height: 150 };
  const blockB = { x: 310, y: 100, width: 200, height: 150 }; // Adjacent, no overlap
  const blockC = { x: 150, y: 120, width: 200, height: 150 }; // Overlaps A
  assert(!GridCalculationService.checkBlockOverlap(blockA, blockB), 'Adjacent blocks should not overlap');
  assert(GridCalculationService.checkBlockOverlap(blockA, blockC), 'Overlapping blocks must be detected');
  console.log('✓ Test 4 Passed: No overlap');

  // Test 5: No Overflow Check
  const validBounds = GridCalculationService.validatePlacementBounds({ columnStart: 1, columnSpan: 6 }, grid);
  assert(validBounds.valid, '6-column placement on 6-col grid must be valid');
  const invalidBounds = GridCalculationService.validatePlacementBounds({ columnStart: 5, columnSpan: 3 }, grid);
  assert(!invalidBounds.valid, 'Column start 5 + span 3 (ends at 7) must fail on 6-column grid');
  console.log('✓ Test 5 Passed: No overflow');

  // Test 6: Headline Fitting
  const headlineFit = HeadlineFittingService.fitHeadline({
    headlineText: 'Subway Automated Signaling Overhaul Reaches Final Phase Across 14 Arteries',
    availableWidthPx: col1to4.width,
    maxLines: 3,
    minFontSizePt: 16,
    maxFontSizePt: 36,
  });
  assert(headlineFit.lineCount <= 3, `Headline must fit within 3 lines, got ${headlineFit.lineCount}`);
  assert(headlineFit.fontSizePt >= 16 && headlineFit.fontSizePt <= 36, `Font size must be within bounds, got ${headlineFit.fontSizePt}`);
  assert(headlineFit.lines.join(' ').replace(/\s+/g, ' ').includes('Subway Automated'), 'Headline text must not be rewritten');
  console.log('✓ Test 6 Passed: Headline fitting');

  // Test 7: Body Text Fitting
  const bodyFit = BodyTextFittingService.fitBodyText({
    bodyText: mockArticles[0].bodyContent || '',
    columnWidthPx: grid.columnWidth,
    columnSpan: 4,
    availableHeightPx: 300,
    fontSizePt: 10,
  });
  assert(bodyFit.totalWords > 0, 'Word count must be calculated');
  assert(bodyFit.totalLinesCount > 0, 'Total line count must be calculated');
  console.log('✓ Test 7 Passed: Body text fitting');

  // Test 8: Image Placement & Crop
  const imgRank = ImageLayoutEngine.rankPhotos(
    [
      { photoId: 'p1', url: 'https://example.com/1.jpg', width: 1600, height: 900, orientation: 'landscape', relevanceScore: 90, qualityScore: 95 },
      { photoId: 'p2', url: 'https://example.com/2.jpg', width: 800, height: 800, orientation: 'square', relevanceScore: 70, qualityScore: 80 },
    ],
    'LEAD'
  );
  assert(imgRank[0].photo.photoId === 'p1', 'Landscape high-res image must rank first for LEAD story');
  const crop = ImageLayoutEngine.calculateCrop(imgRank[0].photo, 400, 225, 'cover');
  assert(crop.width > 0 && crop.height > 0, 'Crop dimensions must be calculated');
  console.log('✓ Test 8 Passed: Image placement');

  // Test 9: Locked Block Preservation
  const existingLockedPlacement: ArticlePlacement = {
    placementId: 'pl-locked-01',
    editionId: mockEdition.editionId,
    pageId: 'page-ed-oct-04-morning-1',
    tenantId: mockEdition.tenantId,
    newsId: 'art-lead-01',
    articleTitle: mockArticles[0].headline,
    x: 28,
    y: 100,
    width: 400,
    height: 300,
    columnStart: 1,
    columnSpan: 4,
    rowStart: 5,
    rowSpan: 20,
    headlineSize: 32,
    bodyFontSize: 10,
    imagePlacement: 'hero',
    priority: { editorialPriority: 10, breakingStatus: true, articleType: 'News', freshnessHours: 1, section: 'A1', wordCount: 1000, hasImage: true, publisherPriority: 10, calculatedScore: 200 },
    layoutRole: 'LEAD',
    status: 'locked',
    locked: true,
  };

  const planWithLocked = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    existingPlacements: [existingLockedPlacement],
    preserveLocks: true,
    targetPageCount: 2,
  });

  const preserved = planWithLocked.placements.find((p) => p.newsId === 'art-lead-01');
  assert(preserved !== undefined, 'Locked story must be present in output');
  assert(preserved?.columnStart === 1 && preserved?.columnSpan === 4, 'Locked story column start and span must be preserved verbatim');
  assert(preserved?.locked === true, 'Locked block must maintain locked status');
  console.log('✓ Test 9 Passed: Locked block preservation');

  // Test 10: Advertisement Collision Prevention
  const adBlock: AdvertisementPlacement = {
    placementId: 'ad-01',
    editionId: mockEdition.editionId,
    pageId: 'page-ed-oct-04-morning-1',
    tenantId: mockEdition.tenantId,
    x: 28,
    y: 800,
    width: grid.contentWidth,
    height: 100,
    columnStart: 1,
    columnSpan: 6,
    rowStart: 45,
    rowSpan: 10,
    sponsorLabel: 'Apex Bank',
    isLocked: true,
    priority: 1,
  };

  const planWithAd = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    advertisements: [adBlock],
    targetPageCount: 2,
  });

  // Verify no news story block overlaps with the ad's row range
  const page1Stories = planWithAd.pages[0].blocks;
  for (const s of page1Stories) {
    const storyRowEnd = s.rowStart + s.rowSpan - 1;
    const adRowEnd = adBlock.rowStart + adBlock.rowSpan - 1;
    const verticalOverlap = !(storyRowEnd < adBlock.rowStart || s.rowStart > adRowEnd);
    assert(!verticalOverlap, `Story ${s.articleTitle} must not vertically overlap ad rows ${adBlock.rowStart}..${adRowEnd}`);
  }
  console.log('✓ Test 10 Passed: Advertisement collision prevention');

  // Test 11: Page Balance Diagnostics
  const balance = PageBalanceService.evaluatePage(grid, planWithAd.pages[0].blocks, [adBlock]);
  assert(balance.occupiedAreaPercent > 0 && balance.occupiedAreaPercent <= 100, `Occupied percent should be valid, got ${balance.occupiedAreaPercent}`);
  assert(balance.visualWeight.topHalf >= 0 && balance.visualWeight.bottomHalf >= 0, 'Visual weight distribution calculated');
  console.log('✓ Test 11 Passed: Page balance diagnostics');

  // Test 12: Multi-Page Story Assignment
  const planMultiPage = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    targetPageCount: 2,
  });
  assert(planMultiPage.pages.length === 2, `Should produce 2 pages, got ${planMultiPage.pages.length}`);
  assert(planMultiPage.placements.length >= 3, `Should place at least 3 stories across pages, got ${planMultiPage.placements.length}`);
  console.log('✓ Test 12 Passed: Multi-page story assignment');

  // Test 13: Editor Override Preservation
  const overriddenPlacement: ArticlePlacement = {
    ...existingLockedPlacement,
    locked: false,
    editorOverride: {
      columnSpan: 3,
      headlineSize: 22,
      isOverridden: true,
    },
  };
  const planWithOverride = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    existingPlacements: [overriddenPlacement],
    targetPageCount: 2,
  });
  const overrideResult = planWithOverride.placements.find((p) => p.newsId === 'art-lead-01');
  assert(overrideResult?.columnSpan === 3, `Override column span (3) should be respected, got ${overrideResult?.columnSpan}`);
  console.log('✓ Test 13 Passed: Editor override preservation');

  // Test 14: Revision Creation
  EditionPersistenceService.resetMemoryStore();
  const saveRes = await EditionPersistenceService.saveEdition(
    mockEdition,
    planMultiPage.pages,
    'user-editor-01',
    'Initial layout save'
  );
  assert(saveRes.revision.version === 1, `First revision should be v1, got ${saveRes.revision.version}`);
  assert(saveRes.revision.createdBy === 'user-editor-01', 'Revision author recorded');
  const revs = await EditionPersistenceService.getRevisions(mockEdition.editionId);
  assert(revs.length === 1, `Should have 1 revision, got ${revs.length}`);
  console.log('✓ Test 14 Passed: Revision creation');

  // Test 15: Autosave Debounce
  let autosaveFired = false;
  EditionPersistenceService.scheduleAutosave(mockEdition, planMultiPage.pages, 'user-editor-01', () => {
    autosaveFired = true;
  }, 50);
  await new Promise((r) => setTimeout(r, 80));
  assert(autosaveFired, 'Autosave callback should fire after debounce duration');
  console.log('✓ Test 15 Passed: Autosave debounce');

  // Test 16: Edition Content License Validation
  const internalApprovedStory = mockArticles[0];
  const internalDraftStory: NewsArticle = { ...mockArticles[0], articleId: 'art-draft-99', editorialStatus: 'draft' };
  const foreignStory: NewsArticle = { ...mockArticles[0], articleId: 'art-foreign-01', tenantId: 'tenant-pacific-tribune' };

  const validInternal = EditionContentEligibilityService.checkArticleEligibility('tenant-metro-chronicle', internalApprovedStory);
  assert(validInternal.isEligible && validInternal.sourceType === 'IN_HOUSE_APPROVED', 'Internal approved story must be eligible');

  const invalidDraft = EditionContentEligibilityService.checkArticleEligibility('tenant-metro-chronicle', internalDraftStory);
  assert(!invalidDraft.isEligible, 'Internal unapproved draft story must NOT be eligible');

  const unlicensedForeign = EditionContentEligibilityService.checkArticleEligibility('tenant-metro-chronicle', foreignStory, []);
  assert(!unlicensedForeign.isEligible, 'Foreign marketplace story without license must NOT be eligible');

  const licensedForeign = EditionContentEligibilityService.checkArticleEligibility(
    'tenant-metro-chronicle',
    foreignStory,
    [
      {
        licenseId: 'lic-01',
        purchaseId: 'pur-01',
        listingId: 'mkt-01',
        newsId: 'art-foreign-01',
        articleTitle: 'Foreign Investigative Report',
        buyerTenantId: 'tenant-metro-chronicle',
        buyerUserId: 'user-01',
        sellerReporterId: 'rep-david',
        type: 'SINGLE_EDITION',
        scope: 'Single print edition',
        territory: 'National',
        durationDays: 30,
        allowedMedia: ['print'],
        allowedEditions: 1,
        exclusivity: false,
        resaleAllowed: false,
        derivativeEditingAllowed: true,
        attributionRequired: true,
        status: 'ACTIVE',
        grantedAt: new Date().toISOString(),
      },
    ]
  );
  assert(licensedForeign.isEligible && licensedForeign.sourceType === 'MARKETPLACE_LICENSED', 'Licensed foreign story must be eligible');
  console.log('✓ Test 16 Passed: Edition content license validation');

  // Test 17: Cross-Tenant Isolation
  const crossTenantCheck = await EditionPersistenceService.finalizeEdition(
    mockEdition.editionId,
    'tenant-pacific-tribune', // Wrong tenant!
    'user-editor-in-chief',
    'editor_in_chief',
    mockTemplate6Col
  );
  assert(!crossTenantCheck.success, 'Cross-tenant edition modification must be rejected');
  console.log('✓ Test 17 Passed: Cross-tenant isolation');

  // Test 18: Unauthorized Layout Modification Prevention
  const reporterAttempt = await EditionPersistenceService.finalizeEdition(
    mockEdition.editionId,
    'tenant-metro-chronicle',
    'user-reporter',
    'staff_reporter', // Reporter role lacks finalization rights
    mockTemplate6Col
  );
  assert(!reporterAttempt.success, 'Staff reporter must not be allowed to finalize editions');
  console.log('✓ Test 18 Passed: Unauthorized layout modification prevention');

  // Test 19: Finalize Permission Validation
  const editorInChiefFinalize = await EditionPersistenceService.finalizeEdition(
    mockEdition.editionId,
    'tenant-metro-chronicle',
    'user-editor-in-chief',
    'editor_in_chief',
    mockTemplate6Col
  );
  assert(editorInChiefFinalize.success, `Editor-in-Chief must be authorized to finalize edition: ${editorInChiefFinalize.errors?.join(', ')}`);
  assert(editorInChiefFinalize.edition?.status === 'FINALIZED', 'Edition status must transition to FINALIZED');
  console.log('✓ Test 19 Passed: Finalize permission validation');

  // Test 20: AUTO LAYOUT Deterministic Behavior
  const run1 = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    targetPageCount: 2,
  });
  const run2 = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: mockArticles,
    targetPageCount: 2,
  });
  assert(run1.placements.length === run2.placements.length, 'Deterministic runs must produce identical placement counts');
  assert(run1.placements[0].newsId === run2.placements[0].newsId, 'Deterministic runs must assign the exact same lead story');
  assert(run1.placements[0].x === run2.placements[0].x && run1.placements[0].y === run2.placements[0].y, 'Deterministic runs must produce identical coordinates');
  console.log('✓ Test 20 Passed: AUTO LAYOUT deterministic behavior');

  // Test 21: Frequency-based Story Date Filtering & Freshness Ordering
  const datedStories: NewsArticle[] = [
    { ...mockArticles[0], articleId: 'st-today-older', createdAt: '2026-11-25T08:00:00', publishedAt: '2026-11-25T08:00:00' },
    { ...mockArticles[0], articleId: 'st-today-freshest', createdAt: '2026-11-25T16:30:00', publishedAt: '2026-11-25T16:30:00' },
    { ...mockArticles[0], articleId: 'st-this-week', createdAt: '2026-11-21T10:00:00', publishedAt: '2026-11-21T10:00:00' },
    { ...mockArticles[0], articleId: 'st-this-month', createdAt: '2026-11-05T10:00:00', publishedAt: '2026-11-05T10:00:00' },
    { ...mockArticles[0], articleId: 'st-last-month', createdAt: '2026-10-15T10:00:00', publishedAt: '2026-10-15T10:00:00' },
  ];
  const dailyFiltered = EditionContentEligibilityService.filterStoriesByEditionFrequency(datedStories, 'daily', '2026-11-25');
  assert(dailyFiltered.length === 2, `Daily must only include same-day stories, got ${dailyFiltered.length}`);
  assert(dailyFiltered[0].articleId === 'st-today-freshest', 'Daily must sort freshest story first');

  const weeklyFiltered = EditionContentEligibilityService.filterStoriesByEditionFrequency(datedStories, 'weekly', '2026-11-25');
  assert(weeklyFiltered.length === 3, `Weekly must include stories from the 7-day week window, got ${weeklyFiltered.length}`);
  assert(weeklyFiltered[0].articleId === 'st-today-freshest', 'Weekly must sort freshest story first');

  const monthlyFiltered = EditionContentEligibilityService.filterStoriesByEditionFrequency(datedStories, 'monthly', '2026-11-25');
  assert(monthlyFiltered.length === 4, `Monthly must include all stories from that month, got ${monthlyFiltered.length}`);
  assert(monthlyFiltered[0].articleId === 'st-today-freshest', 'Monthly must sort freshest story first');
  console.log('✓ Test 21 Passed: Frequency-based date filtering & freshness ordering');

  // Test 22: Strict Category-to-Page Placement
  const categorizedStories: NewsArticle[] = [
    { ...mockArticles[0], articleId: 'cat-front', category: 'Front Page (A1)', printPageSection: undefined, tags: [], isBreaking: true },
    { ...mockArticles[0], articleId: 'cat-politics', category: 'Politics', printPageSection: undefined, tags: [], isBreaking: false },
    { ...mockArticles[0], articleId: 'cat-regional', category: 'Regional', printPageSection: undefined, tags: [], isBreaking: false },
    { ...mockArticles[0], articleId: 'cat-sports', category: 'Sports', printPageSection: undefined, tags: [], isBreaking: false },
  ];
  const catPlan = PagePlanningEngine.planEditionLayout({
    edition: mockEdition,
    template: mockTemplate6Col,
    stories: categorizedStories,
    targetPageCount: 4,
  });
  const pageFor = (newsId: string) =>
    catPlan.pages.findIndex((p) => (p.blocks || []).some((b) => b.newsId === newsId)) + 1;
  assert(pageFor('cat-front') === 1, `Front Page story must land on Page 1, got ${pageFor('cat-front')}`);
  assert(pageFor('cat-politics') === 2, `Politics story must land on Page 2, got ${pageFor('cat-politics')}`);
  assert(pageFor('cat-regional') === 3, `Regional story must land on Page 3, got ${pageFor('cat-regional')}`);
  assert(pageFor('cat-sports') === 4, `Sports story must land on Page 4, got ${pageFor('cat-sports')}`);
  console.log('✓ Test 22 Passed: Strict category-to-page placement');

  // Test 23: Zero Fake Boilerplate Padding (Standard Design Rule #1)
  const sampleTePlacement: ArticlePlacement = {
    placementId: 'pl-boilerplate-te',
    editionId: 'ed-test',
    pageId: 'page-1',
    tenantId: 't-1',
    newsId: 'n-te',
    articleTitle: 'రాష్ట్ర మౌలిక వసతుల అభివృద్ధిపై సమీక్ష',
    leadParagraph: 'ప్రధాన రహదారుల విస్తరణకు ప్రభుత్వం రూ. 500 కోట్లు విడుదల చేసింది.',
    bodyContent: 'రాబోయే ఆరు నెలల్లో నిర్మాణ పనులు పూర్తి చేయాలని అధికారులు ఆదేశాలు జారీ చేశారు.',
    x: 0,
    y: 0,
    width: 300,
    height: 300,
    columnStart: 1,
    columnSpan: 2,
    rowStart: 10,
    rowSpan: 20,
    headlineSize: 20,
    bodyFontSize: 10,
    imagePlacement: 'none',
    priority: {
      editorialPriority: 8,
      breakingStatus: false,
      articleType: 'State',
      freshnessHours: 2,
      section: 'Front Page',
      wordCount: 30,
      hasImage: false,
      publisherPriority: 5,
      calculatedScore: 80,
    },
    layoutRole: 'STANDARD',
    status: 'placed',
    locked: false,
  };
  const realSentences = getRealStorySentences(sampleTePlacement);
  const fullSentences = getUniqueCompleteStorySentences(sampleTePlacement, 0, 1);
  assert(
    fullSentences.length === realSentences.length &&
      fullSentences.every((s, idx) => s === realSentences[idx]),
    'getUniqueCompleteStorySentences must return ONLY authentic sentences without synthetic boilerplate pooling'
  );
  console.log('✓ Test 23 Passed: Zero fake boilerplate padding verified');

  // Test 24 & 25 & 26 & 27: 8-Page 8-Col Broadsheet Skyline Packing, Zero Blank Pages, Continuation Split, Uniform Body Typography & Imprint Clearance
  const broadsheet8Template = GridCalculationService.getTemplateForBrand({
    name: 'Standard Press',
    language: 'en',
    paperSize: 'broadsheet',
    defaultColumnCount: 8,
  });
  const broadsheetGrid = GridCalculationService.calculatePageGrid(broadsheet8Template);

  const longFrontLeadSentences = Array.from({ length: 12 }, (_, idx) =>
    `Union infrastructure ministry panel review session ${idx + 1} finalized multi-state expressway modernization milestones and transit funding mechanisms across major urban corridors.`
  ).join(' ');

  const full28Pool: NewsArticle[] = Array.from({ length: 28 }, (_, i) => {
    const categories = ['Front Page (A1)', 'Politics', 'National', 'Business', 'District', 'State', 'Sports', 'Cinema'];
    const cat = categories[i % categories.length];
    return {
      ...mockArticles[0],
      articleId: `broad-story-${i + 1}`,
      headline: i === 0 ? 'National Corridor Expansion Enters Phase Two Nationwide' : `Regional Development Report Dispatch ${i + 1}`,
      subheadline: `Verified desk report covering ${cat} initiatives across key corridors`,
      leadParagraph: `Senior correspondent update on ${cat} program progress with state coordination.`,
      bodyContent:
        i === 0
          ? longFrontLeadSentences
          : `Detailed reporting item ${i + 1} examines public sector execution, timelines, and citizen feedback across metropolitan districts. Officials confirmed transparent review schedules. Community stakeholders noted measurable gains in daily service delivery and logistics turnaround.`,
      category: cat,
      district: i % 8 === 4 ? `District-${i}` : 'Regional',
      isBreaking: i === 0,
      heroImageUrl: i % 2 === 0 ? 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=800' : undefined,
      wordCount: i === 0 ? 320 : 95,
      createdAt: `2026-11-26T0${(i % 9) + 1}:00:00Z`,
      publishedAt: `2026-11-26T0${(i % 9) + 1}:00:00Z`,
    };
  });

  const broadsheetPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 8, totalPages: 8, brandName: 'Standard Press' },
    template: broadsheet8Template,
    stories: full28Pool,
    targetPageCount: 8,
  });

  assert(broadsheetPlan.pages.length === 8, `Expected 8 planned pages, got ${broadsheetPlan.pages.length}`);
  for (const p of broadsheetPlan.pages) {
    assert((p.blocks || []).length >= 1, `Page ${p.pageNumber} must not be blank`);
    assert(
      !p.diagnostics || p.diagnostics.errors.length === 0,
      `Page ${p.pageNumber} must have zero layout overlaps/overflow errors, got: ${p.diagnostics?.errors.join('; ')}`
    );
  }
  console.log('✓ Test 24 Passed: Zero blank pages and zero overlaps across 8-page 8-column broadsheet');

  // Test 25: Continuation split preserves 100% sentences across Page 1 and Page 2
  const part1 = broadsheetPlan.pages[0].blocks.find((b) => b.newsId === 'broad-story-1' && b.continuedOnPage === 2);
  const part2 = broadsheetPlan.pages[1].blocks.find((b) => b.newsId === 'broad-story-1' && b.continuedFromPage === 1);
  assert(Boolean(part1 && part2), 'Oversized front-page story must split cleanly into Page 1 (continuedOnPage=2) and Page 2 (continuedFromPage=1)');
  const recombinedSentences = [
    ...getUniqueCompleteStorySentences(part1!),
    ...getUniqueCompleteStorySentences(part2!),
  ];
  assert(
    recombinedSentences.length >= 12,
    `Continuation split must preserve all original sentences cleanly, got ${recombinedSentences.length}`
  );
  console.log('✓ Test 25 Passed: Front-page to Page 2 sentence-boundary continuation preserves 100% story copy');

  // Test 26: Uniform locked body font size across all stories
  const lockedLatinPt = getLockedBodyTypography('en').fontSizePx;
  const nonOverriddenBodySizes = new Set(broadsheetPlan.placements.map((p) => p.bodyFontSize));
  assert(
    nonOverriddenBodySizes.size === 1 && nonOverriddenBodySizes.has(lockedLatinPt),
    `All stories must share immutable uniform body font size ${lockedLatinPt}px, got ${Array.from(nonOverriddenBodySizes).join(', ')}`
  );
  console.log('✓ Test 26 Passed: Immutable uniform body typography enforced across edition');

  // Test 27: Last page PRB imprint clearance
  const lastPage = broadsheetPlan.pages[broadsheetPlan.pages.length - 1];
  const footerTop8 = broadsheetGrid.pageHeight - Math.max(16, broadsheetGrid.margins.bottom - 10) - 20;
  const imprintTop8 = footerTop8 - 46;
  for (const b of lastPage.blocks) {
    assert(
      b.y + b.height <= imprintTop8 - 2,
      `Last page block "${b.articleTitle}" (${b.y + b.height}) must clear PRB Imprint top (${imprintTop8})`
    );
  }
  console.log('✓ Test 27 Passed: Final page blocks maintain safe clearance above statutory PRB Imprint');

  // Test 28: Design Standards Spec Integrity
  for (const [fmt, rule] of Object.entries(PAPER_FORMAT_STANDARDS)) {
    assert(
      rule.page1StoryStartY >= rule.mastheadTopPx + rule.mastheadMaxHeightPx + rule.mastheadClearanceGapPx,
      `Format ${fmt} page1StoryStartY must stay strictly below masthead zone`
    );
  }
  assert(NEWSPAPER_DESIGN_RULES.allowDummyBoilerplatePadding === false, 'Boilerplate padding must be banned in canonical config');
  assert(NEWSPAPER_DESIGN_RULES.allowSilentStoryTruncation === false, 'Silent story truncation must be banned in canonical config');
  console.log('✓ Test 28 Passed: Standard Newspaper Design Rules invariants verified across all paper formats');

  // Test 29: Even when only 8 stories exist on an 8-page broadsheet, ZERO pages remain blank and Page 1 gets Lead story
  const sparse8Plan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 8, totalPages: 8, brandName: 'Daily Press Dispatch' },
    template: broadsheet8Template,
    stories: full28Pool.slice(0, 8),
    targetPageCount: 8,
  });
  assert(
    sparse8Plan.pages[0].blocks.length >= 1,
    `Sparse 8-story broadsheet must populate Page 1 Front Page, got ${sparse8Plan.pages[0].blocks.length}`
  );
  for (const p of sparse8Plan.pages) {
    assert(
      p.blocks.length >= 1,
      `Sparse 8-story broadsheet must have ZERO blank pages, but Page ${p.pageNumber} had 0 blocks`
    );
  }
  console.log('✓ Test 29 Passed: Sparse 8-story 8-page broadsheet populates Page 1 & all 8 pages with 0 blank sheets');

  // Test 30: 8-Page Telugu Broadsheet Section Names (zero generic "విభాగం N" fallback labels)
  const teluguTemplate = GridCalculationService.getTemplateForBrand({
    name: 'తెలుగు దినపత్రిక',
    language: 'te',
    paperSize: 'broadsheet',
    defaultColumnCount: 8,
  });
  const tePool56: NewsArticle[] = Array.from({ length: 56 }, (_, i) => {
    const cats = [
      'Front Page (A1)',
      'Politics & Governance',
      'State & Regional',
      'District & Local',
      'Business & Economy',
      'Crime & Law',
      'Education & Health',
      'Sports',
    ];
    const cat = cats[i % cats.length];
    return {
      ...mockArticles[0],
      articleId: `te-pool-${i + 1}`,
      headline: `తెలుగు వార్త ${i + 1}: ${cat} పై సమగ్ర నివేదిక మరియు విశ్లేషణ`,
      subheadline: 'ప్రజా ప్రయోజనాల కోసం ప్రత్యేక కథనం',
      leadParagraph: 'రాష్ట్రవ్యాప్తంగా జరిగిన తాజా పరిణామాలపై ప్రత్యేక బ్యూరో నివేదిక.',
      bodyContent:
        'రాష్ట్రంలోని వివిధ జిల్లాల్లో చేపట్టిన అభివృద్ధి కార్యక్రమాలు మరియు ప్రజా సంక్షేమ పథకాల అమలు తీరుపై అధికారులు సమీక్ష నిర్వహించారు. క్షేత్రస్థాయిలో పనులు వేగవంతం చేయాలని ఉన్నతాధికారులు ఆదేశించారు. స్థానిక ప్రజాప్రతినిధులు మరియు పౌర సంఘాల నేతలు ఈ నిర్ణయాన్ని స్వాగతించారు.',
      category: cat,
      isBreaking: i < 2,
      heroImageUrl: i % 2 === 0 ? 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=800' : undefined,
      createdAt: `2026-11-28T0${(i % 9) + 1}:00:00Z`,
      publishedAt: `2026-11-28T0${(i % 9) + 1}:00:00Z`,
    };
  });

  const te8Plan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 8, totalPages: 8, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: tePool56,
    targetPageCount: 8,
  });

  for (const p of te8Plan.pages) {
    assert(
      Boolean(p.sectionName) && !/విభాగం\s*\d+|Edition Page/i.test(p.sectionName || ''),
      `Page ${p.pageNumber} must have an authentic editorial section name, got "${p.sectionName}"`
    );
  }
  console.log('✓ Test 30 Passed: 8-page Telugu broadsheet uses authentic editorial section names on all 8 pages');

  // Test 31: Area-based Packing, Sparse Page Rescue & Photo Quota across uneven 8-page pool
  const longTeBody =
    'రాష్ట్రంలోని వివిధ జిల్లాల్లో చేపట్టిన మౌలిక సదుపాయాల అభివృద్ధి కార్యక్రమాలు, రోడ్ల విస్తరణ మరియు ప్రజా సంక్షేమ పథకాల అమలు తీరుపై ఉన్నతాధికారులు సమగ్ర సమీక్ష నిర్వహించారు. క్షేత్రస్థాయిలో పనుల నాణ్యతను తనిఖీ చేసి వేగవంతం చేయాలని కలెక్టర్లకు ఆదేశాలు జారీ చేశారు. ' +
    'గ్రామీణ మరియు పట్టణ ప్రాంతాల్లో తాగునీరు, విద్యుత్, రహదారులు, పాఠశాల భవనాల ఆధునీకరణకు నిధులను సకాలంలో విడుదల చేస్తున్నట్లు సంబంధిత శాఖలు ప్రకటించాయి. స్థానిక ప్రజాప్రతినిధులు, రైతు సంఘాలు మరియు పౌర వేదికలు ఈ నిర్ణయాలను స్వాగతించాయి. ' +
    'ప్రతి నెల మొదటి వారంలో పురోగతి నివేదికలను సమర్పించాలని, లబ్ధిదారులకు పారదర్శకంగా ప్రయోజనాలు అందేలా చూడాలని ప్రభుత్వం స్పష్టం చేసింది. రానున్న త్రైమాసికంలో మరిన్ని కొత్త ప్రాజెక్టులకు శంకుస్థాపన చేయనున్నట్లు అధికార వర్గాలు వెల్లడించాయి. ' +
    'సాంకేతిక నిపుణుల బృందాలు ఎప్పటికప్పుడు పనుల నాణ్యతను పర్యవేక్షిస్తూ తగిన సూచనలు అందిస్తున్నాయి. పారిశ్రామిక మరియు వ్యవసాయ రంగాల మధ్య సమన్వయం పెంచడం ద్వారా స్థానిక యువతకు మరిన్ని ఉపాధి అవకాశాలు లభిస్తాయని ఆర్థిక విశ్లేషకులు అభిప్రాయపడ్డారు.';
  const unevenSubjects = [
    'రహదారుల విస్తరణ', 'తాగునీటి సరఫరా', 'విద్యుత్ సబ్సిడీ', 'పంటల బీమా', 'మెట్రో రైలు', 'ఆసుపత్రి ఆధునీకరణ',
    'నైపుణ్య శిక్షణ', 'డిజిటల్ పాఠశాల', 'పరిశ్రమల కారిడార్', 'సోలార్ ప్లాంట్', 'పోర్టు టెర్మినల్', 'రైల్వే లైన్',
    'పట్టణ గృహ నిర్మాణం', 'చెరువుల పునరుద్ధరణ', 'మహిళా స్వయం ఉపాధి', 'స్టార్టప్ హబ్', 'టెక్స్‌టైల్ పార్క్', 'బ్యాంకింగ్ సేవలు',
  ];
  const unevenPool: NewsArticle[] = Array.from({ length: 100 }, (_, idx) => {
    const cat =
      idx < 4
        ? 'Front Page (A1)'
        : idx < 34
        ? 'Politics & Governance'
        : idx < 62
        ? 'District & Local'
        : idx < 64
        ? 'State & Regional'
        : idx < 76
        ? 'Business & Economy'
        : idx < 86
        ? 'Crime & Law'
        : idx < 92
        ? 'Education & Health'
        : 'Sports';
    const subj = unevenSubjects[idx % unevenSubjects.length];
    return {
      ...mockArticles[0],
      articleId: `uneven-${idx + 1}`,
      headline: `${subj} అంశం-${idx + 1}: ${cat} పురోగతి`,
      subheadline: 'ప్రజా ప్రయోజనాల కోసం ప్రత్యేక కథనం మరియు క్షేత్రస్థాయి వివరాలు',
      leadParagraph: `వార్తా సంఖ్య ${idx + 1} పై ప్రత్యేక ప్రతినిధి అందించిన సమగ్ర వివరాలు.`,
      bodyContent: `${longTeBody} అదనపు వివరాలు అంశం ${idx + 1} ప్రకారం నమోదయ్యాయి.`,
      category: cat,
      isBreaking: idx < 3,
      heroImageUrl: idx < 45 ? 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800' : undefined,
      createdAt: `2026-11-28T0${(idx % 9) + 1}:00:00Z`,
      publishedAt: `2026-11-28T0${(idx % 9) + 1}:00:00Z`,
    };
  });
  const unevenPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 8, totalPages: 8, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: unevenPool,
    targetPageCount: 8,
  });
  for (const p of unevenPlan.pages) {
    assert(
      (p.occupiedArea || 0) >= 75,
      `Uneven pool rescue must keep Page ${p.pageNumber} well-filled (>=75% occupied), got ${p.occupiedArea}%`
    );
    const photoBlocks = (p.blocks || []).filter((b) => b.imageUrl && b.imagePlacement !== 'none');
    assert(
      photoBlocks.length >= 1,
      `Every page in photo-rich edition must have >= 1 photo (no grey walls), Page ${p.pageNumber} had 0`
    );
  }
  console.log('✓ Test 31 Passed: Sparse page rescue & minimum per-page photo quota verified');

  // Test 32: Topic Diversity Deduplication (prevents 3+ stories on the exact same player/topic crowding a page)
  const dupTopicStories: NewsArticle[] = [
    ...tePool56.slice(0, 20),
    ...[1, 2, 3, 4].map((k) => ({
      ...tePool56[0],
      articleId: `dup-bumrah-${k}`,
      headline: `బుమ్రా బౌలింగ్ వేగం ఐపీఎల్ ముంబై ఇండియన్స్ కెప్టెన్సీ చర్చ ${k}`,
      category: 'Sports',
      createdAt: `2026-11-28T10:0${k}:00Z`,
      publishedAt: `2026-11-28T10:0${k}:00Z`,
    })),
  ];
  const dupPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 4, totalPages: 4, brandName: 'తెలుగు దినపత్రిక' },
    template: teluguTemplate,
    stories: dupTopicStories,
    targetPageCount: 4,
  });
  const bumrahOnPage4 = (dupPlan.pages[3].blocks || []).filter((b) =>
    (b.articleTitle || '').includes('బుమ్రా బౌలింగ్ వేగం')
  );
  assert(
    bumrahOnPage4.length <= 2,
    `Topic deduplication must prevent >=3 near-identical stories crowding Page 4, got ${bumrahOnPage4.length}`
  );
  console.log('✓ Test 32 Passed: Topic diversity deduplication verified');

  // Test 33: Ad width and columnSpan synchronization
  const broad4ColWidth = GridCalculationService.calculateColumnBounds(broadsheetGrid, 5, 4).width;
  const mismatchedAd: AdvertisementPlacement = {
    placementId: 'ad-mismatch-test',
    editionId: mockEdition.editionId,
    pageId: `page-${mockEdition.editionId}-1`,
    tenantId: mockEdition.tenantId,
    x: GridCalculationService.calculateColumnBounds(broadsheetGrid, 5, 4).x,
    y: 1450,
    width: broad4ColWidth,
    height: 450,
    columnStart: 5,
    columnSpan: 2, // Stale mismatch vs 4-col width
    rowStart: 70,
    rowSpan: 22,
    sponsorLabel: 'Test Jewellers',
    isLocked: true,
    priority: 1,
  };
  const adSyncPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 2, totalPages: 2 },
    template: broadsheet8Template,
    stories: full28Pool.slice(0, 10),
    advertisements: [mismatchedAd],
    targetPageCount: 2,
  });
  assert(
    adSyncPlan.adPlacements[0].columnSpan === 4,
    `Ad columnSpan must sync with rendered 4-col width, got ${adSyncPlan.adPlacements[0].columnSpan}`
  );
  console.log('✓ Test 33 Passed: Advertisement columnSpan and width synchronization verified');

  // Test 34: Rolling freshness fallback when daily calendar day alone has too few stories
  const sparseTodayPool: NewsArticle[] = [
    ...Array.from({ length: 8 }, (_, i) => ({
      ...mockArticles[0],
      articleId: `today-${i}`,
      createdAt: `2026-11-28T0${i + 1}:00:00`,
      publishedAt: `2026-11-28T0${i + 1}:00:00`,
    })),
    ...Array.from({ length: 45 }, (_, i) => ({
      ...mockArticles[0],
      articleId: `yesterday-${i}`,
      createdAt: `2026-11-27T${String(10 + (i % 12)).padStart(2, '0')}:00:00`,
      publishedAt: `2026-11-27T${String(10 + (i % 12)).padStart(2, '0')}:00:00`,
    })),
  ];
  const supplemented = EditionContentEligibilityService.selectEditionStoriesWithFreshnessFallback(
    sparseTodayPool,
    'daily',
    '2026-11-28',
    48
  );
  assert(supplemented.length === 48, `Freshness fallback should supply 48 stories, got ${supplemented.length}`);
  assert(supplemented[0].articleId.startsWith('today-'), 'Today stories must still rank first');
  console.log('✓ Test 34 Passed: Rolling freshness fallback verified');

  // Test 35: Strict Zero-Clipping Height Invariant across 8-Page Broadsheet with Page 1 Ad
  const frontAdZone = teluguTemplate.advertisementZones![0];
  const frontAdBoundsX = GridCalculationService.calculateColumnBounds(
    broadsheetGrid,
    frontAdZone.columnStart,
    frontAdZone.columnSpan
  );
  const frontAdBoundsY = GridCalculationService.calculateBaselinePosition(
    broadsheetGrid,
    frontAdZone.rowStart,
    frontAdZone.rowSpan
  );
  const frontPageAd: AdvertisementPlacement = {
    placementId: 'ad-front-page-test',
    editionId: mockEdition.editionId,
    pageId: `page-${mockEdition.editionId}-1`,
    tenantId: mockEdition.tenantId,
    x: frontAdBoundsX.x,
    y: frontAdBoundsY.y,
    width: frontAdBoundsX.width,
    height: frontAdBoundsY.height,
    columnStart: frontAdZone.columnStart,
    columnSpan: frontAdZone.columnSpan,
    rowStart: frontAdZone.rowStart,
    rowSpan: frontAdZone.rowSpan,
    sponsorLabel: 'Manepally Jewellers',
    isLocked: true,
    priority: 1,
  };
  const zeroClipPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 8, totalPages: 8, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: unevenPool,
    advertisements: [frontPageAd],
    targetPageCount: 8,
  });

  const footerTopBroadsheet = broadsheetGrid.pageHeight - Math.max(16, broadsheetGrid.margins.bottom - 10) - 20;
  for (const p of zeroClipPlan.pages) {
    const endY = p.pageNumber === 8 ? footerTopBroadsheet - 58 : footerTopBroadsheet - 6;
    for (const b of p.blocks || []) {
      assert(
        b.height >= 105,
        `Zero-clipping failed: Page ${p.pageNumber} block "${b.articleTitle}" has sliver height ${b.height}px`
      );
      assert(
        b.y + b.height <= endY + 2,
        `Page boundary overflow: Page ${p.pageNumber} block "${b.articleTitle}" ends at ${b.y + b.height} > endY ${endY}`
      );
      const storyMatch = unevenPool.find((s) => s.articleId === b.newsId);
      if (storyMatch && !b.continuedFromPage && !b.continuedOnPage) {
        const measured = measureStoryNaturalHeightPx({
          story: storyMatch,
          columnSpan: b.columnSpan,
          widthPx: b.width,
          role: b.layoutRole,
          imgPlacement: b.imagePlacement,
          showBullets: Boolean(b.showBullets),
          pageNumber: p.pageNumber,
        });
        assert(
          b.height >= measured.minRequiredHeight - 2,
          `Zero-clipping failed on Page ${p.pageNumber} "${b.articleTitle}": planned height ${b.height}px < minRequiredHeight ${measured.minRequiredHeight}px`
        );
      }
    }
    // Check zero overlaps between blocks, ads, and fillers
    const allRects = [
      ...(p.blocks || []).map((b) => ({ id: b.placementId, x: b.x, y: b.y, width: b.width, height: b.height })),
      ...(p.adPlacements || []).map((a) => ({ id: a.placementId, x: a.x, y: a.y, width: a.width, height: a.height })),
      ...(p.fillerPlacements || []).map((f) => ({ id: f.fillerId, x: f.x, y: f.y, width: f.width, height: f.height })),
    ];
    for (let i = 0; i < allRects.length; i++) {
      for (let j = i + 1; j < allRects.length; j++) {
        assert(
          !GridCalculationService.checkBlockOverlap(allRects[i], allRects[j], 2),
          `Overlap detected on Page ${p.pageNumber} between ${allRects[i].id} and ${allRects[j].id}`
        );
      }
    }
  }
  console.log('✓ Test 35 Passed: Strict zero-clipping height & zero-overlap invariant verified across all 8 pages');

  // Test 36: Zero 1-Inch (>= 96px) Blank Column Voids across all 8 pages (including beside Page 1 Ad)
  for (const p of zeroClipPlan.pages) {
    const startY = p.pageNumber === 1 ? 210 : 74;
    const endY = p.pageNumber === 8 ? footerTopBroadsheet - 58 : footerTopBroadsheet - 6;
    const occupied = [
      ...(p.blocks || []),
      ...(p.adPlacements || []),
      ...(p.fillerPlacements || []),
    ];
    for (let col = 1; col <= broadsheetGrid.columnCount; col++) {
      const cb = GridCalculationService.calculateColumnBounds(broadsheetGrid, col, 1);
      const intervals: [number, number][] = [];
      for (const r of occupied) {
        if (r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4) {
          intervals.push([Math.max(startY, r.y), Math.min(endY, r.y + r.height)]);
        }
      }
      intervals.sort((a, b) => a[0] - b[0]);
      let cursor = startY;
      for (const [oTop, oBot] of intervals) {
        assert(
          oTop - cursor < 96,
          `Blank void >= 1 inch (${Math.round(oTop - cursor)}px) found on Page ${p.pageNumber} Col ${col} between y=${cursor}..${oTop}`
        );
        if (oBot > cursor) cursor = oBot;
      }
      assert(
        endY - cursor < 96,
        `Bottom blank void >= 1 inch (${Math.round(endY - cursor)}px) found on Page ${p.pageNumber} Col ${col} between y=${cursor}..${endY}`
      );
    }
  }
  console.log('✓ Test 36 Passed: Zero >= 96px (1-inch) blank column voids across all 8 pages & beside Page 1 Ad');

  // Test 37: Photo Growth Scaling when vertical slack is absorbed by bottom-flush justification
  const shortPhotoStories: NewsArticle[] = Array.from({ length: 6 }, (_, i) => ({
    ...mockArticles[0],
    articleId: `short-photo-${i + 1}`,
    headline: `సంక్షిప్త వార్త ${i + 1}: అభివృద్ధి ప్రాజెక్టు ప్రారంభం`,
    subheadline: 'జిల్లాలో నూతన కార్యక్రమం',
    leadParagraph: 'స్థానిక అభివృద్ధి కార్యక్రమాలను అధికారులు ప్రారంభించారు.',
    bodyContent: 'రాష్ట్ర ప్రభుత్వ ఆదేశాల మేరకు జిల్లాలో నూతన ప్రాజెక్టు పనులు ప్రారంభమయ్యాయి. ప్రజలు ఈ కార్యక్రమంపై హర్షం వ్యక్తం చేశారు.',
    category: 'State & Regional',
    heroImageUrl: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800',
    createdAt: `2026-11-28T0${i + 1}:00:00Z`,
    publishedAt: `2026-11-28T0${i + 1}:00:00Z`,
  }));
  const photoGrowPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 1, totalPages: 1, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: shortPhotoStories,
    targetPageCount: 1,
  });
  const grownPhotos = (photoGrowPlan.pages[0].blocks || []).filter(
    (b) => b.imagePlacement !== 'none' && (b.imageHeight || 0) >= 150
  );
  assert(
    grownPhotos.length >= 1,
    `Expected photo blocks absorbing vertical slack to scale up imageHeight >= 150px, got max ${Math.max(
      0,
      ...(photoGrowPlan.pages[0].blocks || []).map((b) => b.imageHeight || 0)
    )}px`
  );
  console.log('✓ Test 37 Passed: Photo height hints scale up when blocks absorb vertical slack');

  // Test 38: Odd-story-count 4-page edition (29 stories) — full-width bottom anchor expansion,
  // zero giant > 185px filler boxes, and zero runaway > 220px vertical stretching!
  const odd29Pool: NewsArticle[] = unevenPool.slice(0, 29);
  const odd4PagePlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 4, totalPages: 4, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: odd29Pool,
    advertisements: [frontPageAd],
    targetPageCount: 4,
  });
  for (const p of odd4PagePlan.pages) {
    for (const f of p.fillerPlacements || []) {
      assert(
        f.height <= 185,
        `Giant editorial filler box detected on Page ${p.pageNumber}: ${f.title} height=${f.height}px (> 185px)`
      );
    }
    const startY = p.pageNumber === 1 ? 210 : 74;
    const endY = p.pageNumber === 4 ? footerTopBroadsheet - 58 : footerTopBroadsheet - 6;
    const occupied = [
      ...(p.blocks || []),
      ...(p.adPlacements || []),
      ...(p.fillerPlacements || []),
    ];
    for (let col = 1; col <= broadsheetGrid.columnCount; col++) {
      const cb = GridCalculationService.calculateColumnBounds(broadsheetGrid, col, 1);
      const intervals: [number, number][] = [];
      for (const r of occupied) {
        if (r.x < cb.x + cb.width - 4 && r.x + r.width > cb.x + 4) {
          intervals.push([Math.max(startY, r.y), Math.min(endY, r.y + r.height)]);
        }
      }
      intervals.sort((a, b) => a[0] - b[0]);
      let cursor = startY;
      for (const [oTop, oBot] of intervals) {
        assert(
          oTop - cursor < 96,
          `Blank void >= 1 inch (${Math.round(oTop - cursor)}px) found on Page ${p.pageNumber} Col ${col}`
        );
        if (oBot > cursor) cursor = oBot;
      }
      assert(
        endY - cursor < 96,
        `Bottom blank void >= 1 inch (${Math.round(endY - cursor)}px) found on Page ${p.pageNumber} Col ${col}`
      );
    }
  }
  console.log('✓ Test 38 Passed: Odd-count 4-page edition expands partial decks cleanly with zero giant filler boxes');

  // Test 39: Short text-only continuation jump blocks are never over-stretched past healthy bounds
  const jumpCheckPlan = PagePlanningEngine.planEditionLayout({
    edition: { ...mockEdition, pageCount: 4, totalPages: 4, brandName: 'తెలుగు దినపత్రిక', language: 'te' } as any,
    template: teluguTemplate,
    stories: unevenPool.slice(0, 36),
    advertisements: [frontPageAd],
    targetPageCount: 4,
  });
  for (const p of jumpCheckPlan.pages) {
    for (const b of p.blocks) {
      if (b.continuedFromPage && b.imagePlacement === 'none') {
        assert(
          b.height <= 360,
          `Continuation block on Page ${p.pageNumber} over-stretched to ${b.height}px`
        );
      }
    }
  }
  console.log('✓ Test 39 Passed: Text-only continuation blocks stay compact with zero cavernous vertical stretch');

  // Test 40: Locked Mallanna Telugu body typography standard (11.2px / 1.36)
  const lockedIndic = getLockedBodyTypography('te');
  assert(
    lockedIndic.fontSizePx === 11.2 && lockedIndic.lineHeight === 1.36,
    `Expected Telugu locked body typography 11.2px / 1.36, got ${lockedIndic.fontSizePx}px / ${lockedIndic.lineHeight}`
  );
  const teHeights = measureStoryNaturalHeightPx({
    story: unevenPool[0],
    columnSpan: 2,
    widthPx: 300,
    role: 'STANDARD',
    imgPlacement: 'none',
    showBullets: false,
    pageNumber: 2,
  });
  assert(
    teHeights.naturalHeight >= 140 && teHeights.minRequiredHeight <= teHeights.naturalHeight,
    `Expected calibrated Mallanna 11.2px naturalHeight >= 140px, got ${teHeights.naturalHeight}px`
  );
  console.log('✓ Test 40 Passed: Locked Mallanna Telugu body typography (11.2px / 1.36) verified');

  // Test 41: Mallanna font registration in production font registry
  const mallannaCheck = FontRegistryService.validateFontForText('Mallanna', 'తెలుగు వార్తా పత్రిక ప్రధాన సంచిక');
  assert(
    mallannaCheck.isValid === true && mallannaCheck.font?.fontFamily === 'Mallanna',
    `Expected Mallanna to be registered and valid for Telugu text, got: ${mallannaCheck.reason || 'invalid'}`
  );
  console.log('✓ Test 41 Passed: Mallanna production font registration verified');

  console.log('====================================================');
  console.log('PHASE 4 TEST SUMMARY: 41 / 41 PASSED');
  console.log('====================================================');
}

runLayoutEngineTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Test run failed:', err);
    process.exit(1);
  });
