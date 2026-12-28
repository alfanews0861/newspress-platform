/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Newspaper Page Designer & Layout Engine Interface
 * Full interactive visual newspaper editor supporting multi-column broadsheet and tabloid grids,
 * deterministic AUTO LAYOUT, locked elements, ad constraints, preflight diagnostics, and senior finalization.
 */

import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { navigateTo } from '../../utils/navigation';
import { authFetch } from '../../utils/authFetch';
import { getWireImageProxyUrl } from '../../utils/urlSafety';
import { saveMediaBlob } from '../../utils/mediaBlobStore';
import {
  analyzeImageFaceSafe,
  computeFaceSafeFrame,
  type FaceSafeImageAnalysis,
} from '../../utils/faceSafeImageFraming';
import { composeEditionLiveSequentialDtp } from '../../services/liveSequentialDtpEngine';
import {
  Lock,
  Unlock,
  Undo,
  Redo,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Info,
  Grid,
  Eye,
  Sliders,
  Layers,
  ChevronLeft,
  ChevronRight,
  Move,
  FileCheck,
  Sparkles,
  BookOpen,
  Image as ImageIcon,
  Columns,
  Type,
  LayoutGrid,
  ShieldCheck,
  History,
  CornerDownLeft,
  Download,
  Newspaper,
  Calendar,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Modal } from '../../components/ui/Modal';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { usePermission } from '../../hooks/usePermission';
import {
  NewspaperEdition,
  NewspaperTemplate,
  NewspaperBrand,
  NewspaperPage,
  ArticlePlacement,
  AdvertisementPlacement,
  StoryLayoutRole,
  PageGrid,
} from '../../types/edition';
import { NewsArticle } from '../../types/news';
import { NewsLicense } from '../../types/marketplace';
import {
  MOCK_BRANDS,
  MOCK_TEMPLATES,
  MOCK_CURRENT_EDITION,
  MOCK_NEWS_ARTICLES,
  TELUGU_NEWS_ARTICLES_100,
  TELUGU_NEWSPAPER_BRAND,
  TELUGU_NEWSPAPER_EDITION,
  TELUGU_PREPLANNED_PAGES
} from '../../services/mockDataService';
import { brandManagementService } from '../../services/brandManagementService';
import { NewspaperMastheadRenderer } from '../../components/newspaper/NewspaperMastheadRenderer';
import { GridCalculationService } from '../../services/gridCalculationService';
import { PagePlanningEngine, getSectionNameForPage } from '../../services/pagePlanningEngine';
import { PageBalanceService } from '../../services/pageBalanceService';
import { enforceEditionBottomFlush } from '../../services/bottomFlushSolver';
import { EditionPersistenceService } from '../../services/editionPersistenceService';
import { EditionContentEligibilityService } from '../../services/editionContentEligibilityService';
import { EditionPreflightService, PreflightCheckResult } from '../../services/editionPreflightService';
import { AdvertisementLayoutAdapter } from '../../services/advertisementLayoutAdapter';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { EditionAdvertisementService } from '../../services/editionAdvertisementService';
import { EditorialFillerService } from '../../services/editorialFillerService';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { marketplaceService } from '../../services/marketplaceService';
import { marketplaceContentWorkspaceService } from '../../services/marketplaceContentWorkspaceService';
import { wireFeedService } from '../../services/wireFeedService';
import { UserPortalService } from '../../services/userPortalService';
import { readLocalString, writeLocalString } from '../../utils/localStore';

const NEWSPAPER_PHOTO_FALLBACK =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450"><rect width="800" height="450" fill="#e2e8f0"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="22" font-weight="600">NewsPress Photo Archive</text></svg>'
  );
import {
  detectIndicScript,
  getHeadlineFontForScript,
  getBodyFontForScript,
  getLocalizedPrintLabels,
  computeBalancedHeadline,
  computeVariedHeadlineSize,
  getBlockHeadlineDesignVariant,
  getBlockSubheadlineVariant,
  getDynamicPhotoPlacement,
  allocatePageSpecialBlocks,
  resolveSingleTopAccentBlockId,
  getUniqueCompleteStorySentences,
  getRealStorySentences,
  getCategoryColorTheme,
  getLocalizedCategoryLabel,
  hyphenateTextForJustify,
  enrichPagePlacementTypography,
  filterAuthenticPhotoCaption,
  splitStoryIntoNewspaperParagraphs,
} from '../../utils/newspaperTypographyEngine';
import {
  allocatePageHeadlineVariants,
  computeEditionDaySeed,
  getDailyEditorialAccentPalette,
  getHeadlineFontForVariant,
  getHeadlineStylePreset,
  type HeadlineDesignVariant,
} from '../../utils/headlineStylePresets';
import {
  VintageFiligreeDivider,
  LotusOrnamentDivider,
  BrushUnderlineAccent,
  SundayScrollCorners,
  FestiveCornerFlourishes,
  CrimeSplatterOverlay,
  DynamicSpeedLines,
  SportsActionSwoosh,
  CinemaSparkleGlints,
  TechSlateFrameChrome,
  getHeadlineTextEffectStyle,
  splitHeadlineForDualTone,
} from '../../components/newspaper/StyledHeadlineDecor';

/**
 * Renders newspaper body copy as multi-paragraph print text inside a story text container
 * using safe DOM nodes: Paragraph 1 flows inline after the bold dateline (flush-left),
 * and Paragraphs 2+ begin on a new line with classic Indian broadsheet 1.15em first-line indent.
 */
function renderNewspaperParagraphsIntoElement(
  container: HTMLElement,
  rawText: string,
  indentFirstParagraph = false
): void {
  const paragraphs = splitStoryIntoNewspaperParagraphs(rawText, 3);
  container.textContent = '';
  if (paragraphs.length === 0) return;

  paragraphs.forEach((para, idx) => {
    if (idx === 0 && !indentFirstParagraph) {
      container.appendChild(document.createTextNode(para));
    } else {
      const pSpan = document.createElement('span');
      pSpan.style.display = 'block';
      pSpan.style.textIndent = '1.15em';
      pSpan.style.marginTop = idx === 0 ? '0px' : '2.5px';
      pSpan.textContent = para;
      container.appendChild(pSpan);
    }
  });
}
import {
  getLockedBodyTypography,
  getPaperFormatRule,
  getPhotoHeightBounds,
  HEADLINE_SIZE_RANGES,
  NEWSPAPER_DESIGN_RULES,
} from '../../config/newspaperDesignStandards';

/**
 * DOM-Calibrated Headline Line that awaits webfont loading and sizes strictly within safe inner padding
 * without horizontal stretching (>1.0 scaleX) or start/end character clipping across all Indic/Latin scripts.
 */
const AutoFitHeadlineLine: React.FC<{
  baseFontSizePx: number;
  lineHeight: string;
  isLeftAligned: boolean;
  isMainBottomLine: boolean;
  isSingleLine: boolean;
  textKey: string;
  children: React.ReactNode;
}> = ({
  baseFontSizePx,
  lineHeight,
  isLeftAligned,
  isMainBottomLine,
  isSingleLine,
  textKey,
  children,
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const spanRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const boxEl = boxRef.current;
    const spanEl = spanRef.current;
    if (!boxEl || !spanEl) return;

    const measureAndFit = () => {
      spanEl.style.transform = 'scaleX(1)';
      spanEl.style.fontSize = `${baseFontSizePx}px`;

      const boxW = boxEl.clientWidth;
      const naturalW = spanEl.scrollWidth || spanEl.offsetWidth;
      if (boxW <= 24 || naturalW <= 5) return;

      // 10px horizontal clearance prevents Telugu/Indic vowel swashes & overhanging matras from clipping
      const safeMaxW = Math.max(36, boxW - 10);
      let finalFontPx = baseFontSizePx;

      if (naturalW < safeMaxW * 0.94 && (isSingleLine || isMainBottomLine)) {
        const maxFontGrowFactor = isSingleLine ? 1.18 : 1.08;
        const neededFactor = (safeMaxW * 0.96) / naturalW;
        const fontGrow = Math.min(maxFontGrowFactor, neededFactor);
        finalFontPx = Math.round(baseFontSizePx * fontGrow * 10) / 10;
        spanEl.style.fontSize = `${finalFontPx}px`;
      }

      // Step down font size cleanly if natural width exceeds safeMaxW
      let currentW = spanEl.scrollWidth || spanEl.offsetWidth;
      if (currentW > safeMaxW) {
        const ratio = safeMaxW / currentW;
        finalFontPx = Math.max(11, Math.floor(finalFontPx * ratio * 10) / 10);
        spanEl.style.fontSize = `${finalFontPx}px`;
        currentW = spanEl.scrollWidth || spanEl.offsetWidth;
        // Fine step guard in case webfont glyph metrics round slightly wider
        while (currentW > safeMaxW && finalFontPx > 11) {
          finalFontPx = Math.max(11, Math.round((finalFontPx - 0.5) * 10) / 10);
          spanEl.style.fontSize = `${finalFontPx}px`;
          currentW = spanEl.scrollWidth || spanEl.offsetWidth;
        }
      }

      // Emergency scaleX clamp strictly <= 1.0 only if 11px is still slightly wider than narrow column
      if (currentW > safeMaxW && currentW > 5) {
        const clampScale = Math.max(0.72, Math.min(1.0, Math.floor((safeMaxW / currentW) * 1000) / 1000));
        spanEl.style.transform = `scaleX(${clampScale})`;
      } else {
        spanEl.style.transform = 'scaleX(1)';
      }

      spanEl.dataset.baseFontSize = String(finalFontPx);
      spanEl.dataset.boxWidth = String(boxW);
    };

    measureAndFit();

    const resizeObs =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measureAndFit()) : null;
    resizeObs?.observe(boxEl);

    let cancelled = false;
    const onFontsDone = () => {
      if (!cancelled) measureAndFit();
    };
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(onFontsDone).catch(() => {});
      document.fonts.addEventListener?.('loadingdone', onFontsDone);
    }

    return () => {
      cancelled = true;
      resizeObs?.disconnect();
      if (typeof document !== 'undefined' && document.fonts) {
        document.fonts.removeEventListener?.('loadingdone', onFontsDone);
      }
    };
  }, [baseFontSizePx, lineHeight, isLeftAligned, isMainBottomLine, isSingleLine, textKey]);

  return (
    <div
      ref={boxRef}
      className="w-full flex items-center"
      style={{
        overflow: 'visible',
        justifyContent: isLeftAligned ? 'flex-start' : 'center',
        padding: '2px 5px',
      }}
    >
      <span
        ref={spanRef}
        data-headline-line="true"
        className="inline-block whitespace-nowrap"
        style={{
          fontSize: `${baseFontSizePx}px`,
          lineHeight,
          letterSpacing: '0px',
          wordSpacing: 'normal',
          transformOrigin: isLeftAligned ? 'left center' : 'center center',
        }}
      >
        {children}
      </span>
    </div>
  );
};

/**
 * Grows headline font size inside a story block to consume remaining vertical whitespace
 * without EVER enlarging body text fontSize/lineHeight or clipping headline edges.
 */
function growHeadlineToFillWhitespace(
  blockRoot: HTMLElement | null,
  fitsCleanly: () => boolean,
  getRemainingSpacePx: () => number,
  resetTextFlow?: () => void
) {
  if (!blockRoot) return;
  const headlineSpans = Array.from(
    blockRoot.querySelectorAll('span[data-headline-line="true"]')
  ) as HTMLSpanElement[];
  if (headlineSpans.length === 0) return;

  const applyDelta = (deltaPx: number): boolean => {
    let fitsWidth = true;
    for (const sp of headlineSpans) {
      const basePx = parseFloat(sp.dataset.baseFontSize || sp.style.fontSize || '18');
      const boxW = parseFloat(sp.dataset.boxWidth || String(sp.parentElement?.clientWidth || 0));
      const safeMaxW = Math.max(36, boxW - 10);
      const nextPx = Math.round((basePx + deltaPx) * 10) / 10;
      sp.style.transform = 'scaleX(1)';
      sp.style.fontSize = `${nextPx}px`;
      if (boxW > 24) {
        const natW = sp.scrollWidth || sp.offsetWidth;
        if (natW > safeMaxW) {
          fitsWidth = false;
          if (deltaPx <= 0 && natW > 5) {
            const clampSx = Math.max(0.72, Math.min(1.0, Math.floor((safeMaxW / natW) * 1000) / 1000));
            sp.style.transform = `scaleX(${clampSx})`;
          }
        }
      }
    }
    if (resetTextFlow) resetTextFlow();
    return fitsWidth;
  };

  applyDelta(0);
  if (getRemainingSpacePx() <= 16) return;

  let bestDelta = 0;
  for (let d = 1.5; d <= 10.5; d += 1.5) {
    const fitsW = applyDelta(d);
    if (fitsW && fitsCleanly()) {
      bestDelta = d;
      if (getRemainingSpacePx() <= 14) break;
    } else {
      applyDelta(bestDelta);
      break;
    }
  }
}

/**
 * Gently compacts headline size (never below floor) when a story tightly overflows
 * even after shrinking its photo, so all body copy fits at locked body fontSize.
 */
function compactHeadlineToFit(
  blockRoot: HTMLElement | null,
  fitsCleanly: () => boolean,
  floorPx = 15,
  resetTextFlow?: () => void
): boolean {
  if (!blockRoot) return false;
  const headlineSpans = Array.from(
    blockRoot.querySelectorAll('span[data-headline-line="true"]')
  ) as HTMLSpanElement[];
  if (headlineSpans.length === 0) return false;

  const originals = headlineSpans.map((sp) => ({
    sp,
    basePx: parseFloat(sp.dataset.baseFontSize || sp.style.fontSize || '18'),
    origTransform: sp.style.transform || '',
  }));

  for (let delta = -1.5; delta >= -7.5; delta -= 1.5) {
    for (const item of originals) {
      const nextPx = Math.max(floorPx, Math.round((item.basePx + delta) * 10) / 10);
      item.sp.style.fontSize = `${nextPx}px`;
      const boxW = parseFloat(item.sp.dataset.boxWidth || String(item.sp.parentElement?.clientWidth || 0));
      const safeMaxW = Math.max(36, boxW - 10);
      item.sp.style.transform = 'scaleX(1)';
      if (boxW > 24) {
        const natW = item.sp.scrollWidth || item.sp.offsetWidth;
        if (natW > safeMaxW && natW > 5) {
          const clampSx = Math.max(0.72, Math.min(1.0, Math.floor((safeMaxW / natW) * 1000) / 1000));
          item.sp.style.transform = `scaleX(${clampSx})`;
        }
      }
    }
    if (resetTextFlow) resetTextFlow();
    if (fitsCleanly()) return true;
  }

  for (const item of originals) {
    item.sp.style.fontSize = `${item.basePx}px`;
    item.sp.style.transform = item.origTransform;
  }
  if (resetTextFlow) resetTextFlow();
  return false;
}

/**
 * Applies bidirectional aspect-safe framing and top-face focus on a story photo so
 * people's heads/faces and key subjects are NEVER sliced off in wide or tall slots.
 * - Bounds rendered aspect distortion strictly within [0.78x, 1.32x] of natural ratio.
 * - If a portrait/square photo lands in a wide horizontal slot where full width would
 *   slice vertically past 22%, matches container width to natural aspect ratio cleanly.
 * Uncropped Photo Sizing:
 * - Strictly preserves 100% of every image/logo at its exact natural aspect ratio (natW / natH).
 * - ZERO smart crop, ZERO object-fit: cover slicing, ZERO distortion, and ZERO white letterbox bars.
 */
function applyAspectSafePhotoHeight(
  photoImg: HTMLImageElement,
  targetMaxH: number,
  _maxWidthPct = 100,
  _allowFillGrowth = false
) {
  const natW = photoImg.naturalWidth || 0;
  const natH = photoImg.naturalHeight || 0;
  const figWrap = photoImg.closest('[data-story-photo-wrap="true"]') as HTMLElement | null;
  const hostW =
    figWrap?.parentElement?.clientWidth ||
    photoImg.parentElement?.clientWidth ||
    photoImg.clientWidth ||
    0;
  let resolvedH = Math.max(64, Math.round(targetMaxH));
  let constrainedFigW = 0;

  if (natW > 0 && natH > 0 && hostW > 40) {
    const natAspect = natW / natH;
    const naturalFullH = Math.round(hostW / natAspect);
    resolvedH = Math.max(64, Math.min(Math.round(targetMaxH), naturalFullH));
    const exactW = Math.min(hostW, Math.round(resolvedH * natAspect));
    if (exactW < hostW - 6 && exactW >= 72) {
      constrainedFigW = exactW;
    }
  }

  if (figWrap) {
    if (constrainedFigW > 0) {
      figWrap.style.width = `${constrainedFigW}px`;
      figWrap.style.marginLeft = 'auto';
      figWrap.style.marginRight = 'auto';
    } else {
      figWrap.style.width = '100%';
      figWrap.style.marginLeft = '0';
      figWrap.style.marginRight = '0';
    }
  }

  photoImg.style.width = '100%';
  photoImg.style.maxWidth = '100%';
  photoImg.style.marginLeft = '0';
  photoImg.style.marginRight = '0';
  photoImg.style.height = `${resolvedH}px`;
  photoImg.style.maxHeight = `${resolvedH}px`;
  photoImg.style.objectFit = 'contain';
  photoImg.style.backgroundColor = 'transparent';
  photoImg.style.objectPosition = '50% 50%';
}

/**
 * Collision-safe container growth: if authentic full story text slightly exceeds planned height,
 * expand ONLY into guaranteed empty canvas space directly below (never overlapping siblings/ads/imprint).
 */
function tryExpandBlockIntoSafeGap(blockRoot: HTMLElement | null, fitsCleanly: () => boolean): boolean {
  if (!blockRoot || !blockRoot.parentElement) return false;
  const origTop = blockRoot.offsetTop;
  const origLeft = blockRoot.offsetLeft;
  const origW = blockRoot.offsetWidth;
  const origH = blockRoot.offsetHeight;
  if (origW <= 0 || origH <= 0) return false;

  const sheetEl = blockRoot.parentElement;
  const pageH = sheetEl.offsetHeight || 2041;
  const bottomMarginPad = 36;
  let maxAllowedBottom = pageH - bottomMarginPad;

  const obstacles = Array.from(
    sheetEl.querySelectorAll('[data-story-block-root="true"], [data-ad-block="true"], [data-imprint-box="true"]')
  ) as HTMLElement[];

  for (const obs of obstacles) {
    if (obs === blockRoot) continue;
    const oLeft = obs.offsetLeft;
    const oRight = oLeft + obs.offsetWidth;
    const horizOverlap = !(origLeft + origW - 2 <= oLeft || origLeft + 2 >= oRight);
    if (horizOverlap && obs.offsetTop >= origTop + origH - 6) {
      maxAllowedBottom = Math.min(maxAllowedBottom, obs.offsetTop - 6);
    }
  }

  const maxExtraH = Math.max(0, maxAllowedBottom - (origTop + origH));
  if (maxExtraH < 6) return false;

  for (let extra = 8; extra <= maxExtraH; extra += 8) {
    blockRoot.style.height = `${origH + extra}px`;
    if (fitsCleanly()) {
      blockRoot.dataset.safeExpanded = 'true';
      return true;
    }
  }
  blockRoot.style.height = `${origH + maxExtraH}px`;
  if (fitsCleanly()) {
    blockRoot.dataset.safeExpanded = 'true';
    return true;
  }

  blockRoot.dataset.safeExpanded = '';
  blockRoot.style.height = `${origH}px`;
  return false;
}

/**
 * Returns the display transform scale of the fixed broadsheet sheet (e.g. 0.28 zoomed preview, 1.0 print)
 * by measuring the full broadsheet canvas container (`1366 x 2040px`) for sub-pixel exactness,
 * ensuring all text & photo fitting operates strictly in fixed unscaled broadsheet coordinates.
 */
function getElementZoomScale(el: HTMLElement | null): { scaleX: number; scaleY: number } {
  if (!el) return { scaleX: 1, scaleY: 1 };
  const refEl = (el.closest('.newspaper-canvas-sheet') as HTMLElement | null) || el;
  const rect = refEl.getBoundingClientRect();
  const sx = refEl.offsetWidth > 0 && rect.width > 0 ? rect.width / refEl.offsetWidth : 1;
  const sy = refEl.offsetHeight > 0 && rect.height > 0 ? rect.height / refEl.offsetHeight : 1;
  return {
    scaleX: sx > 0.05 && sx < 5 ? sx : 1,
    scaleY: sy > 0.05 && sy < 5 ? sy : 1,
  };
}

/**
 * DOM-Calibrated Multi-Column Story Flow (Single Unified Multi-Column Zone).
 * Enforces Standard Newspaper Design Rules:
 * 1. Lock body typography (`baseFontSizePx`, `baseLineHeight`).
 * 2. NEVER silently truncate authentic story sentences or slice bottom text lines (`+1px` strict overflow check).
 * 3. Fit box cleanly via Photo grow/shrink -> Headline grow/compact -> Safe non-overlapping vertical clearance.
 */
const FittedSingleZoneMultiColStory: React.FC<{
  sentences: string[];
  columnCount: number;
  columnGap?: string;
  baseFontSizePx: number;
  baseLineHeight: number;
  fontFamily: string;
  leadingElements?: React.ReactNode;
  datelineElement?: React.ReactNode;
  trailingElements?: React.ReactNode;
  pinnedBadge?: React.ReactNode;
  allowFullStoryFit?: boolean;
  layoutKey: string;
}> = ({
  sentences,
  columnCount,
  columnGap = '12px',
  baseFontSizePx,
  baseLineHeight,
  fontFamily,
  leadingElements,
  datelineElement,
  trailingElements,
  pinnedBadge,
  allowFullStoryFit = true,
  layoutKey,
}) => {
  const colRef = useRef<HTMLDivElement>(null);
  const textSpanRef = useRef<HTMLSpanElement>(null);
  const endMarkerRef = useRef<HTMLSpanElement>(null);
  const hyphenatedSentences = useMemo(
    () => sentences.map((s) => hyphenateTextForJustify(s)),
    [sentences]
  );

  useLayoutEffect(() => {
    const colEl = colRef.current;
    const textSpan = textSpanRef.current;
    const markerEl = endMarkerRef.current;
    if (!colEl || !textSpan || hyphenatedSentences.length === 0) return;

    const blockRoot = colEl.closest('[data-story-block-root="true"]') as HTMLElement | null;
    const photoImg = blockRoot?.querySelector('img[data-story-photo="true"]') as HTMLImageElement | null;
    const minBodyFourLinesH = Math.ceil(4 * baseFontSizePx * baseLineHeight);

    const runFit = () => {
      if (blockRoot && blockRoot.dataset.plannedH) {
        blockRoot.dataset.safeExpanded = '';
        blockRoot.style.height = `${blockRoot.dataset.plannedH}px`;
      }

      const rawBasePhotoH = photoImg
        ? parseFloat(photoImg.dataset.baseHeight || String(photoImg.offsetHeight || 130))
        : 0;
      const rawBaseMaxW = photoImg ? parseFloat(photoImg.dataset.baseMaxWidth || '100') : 100;

      // STRICT UNIFORM BROADSHEET COLUMN LAW: never collapse multi-column blocks into oversized wide columns!
      const enforcedInitialCols = Math.max(1, columnCount);

      // Lock uniform paper-wide body typography (NEVER alter body font size!)
      colEl.style.lineHeight = String(baseLineHeight);
      colEl.style.fontSize = `${baseFontSizePx}px`;
      colEl.style.columnFill = enforcedInitialCols > 1 ? 'balance' : 'auto';
      colEl.style.columnCount = String(enforcedInitialCols);
      // Clean gutter spacing between columns inside a story box (ZERO vertical divider lines inside stories)
      colEl.style.columnRule = 'none';

      if (colEl.clientWidth <= 10) {
        renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.join(' '), false);
        return;
      }
      // Headline-Only Strip Guard: if headline/photo chrome squeezed body area below 4 readable lines,
      // shrink photo & compact headline first so body text is ALWAYS clearly visible!
      if (colEl.clientHeight < minBodyFourLinesH && blockRoot) {
        if (photoImg && rawBasePhotoH > 88) {
          applyAspectSafePhotoHeight(photoImg, Math.max(84, Math.round(rawBasePhotoH * 0.65)), rawBaseMaxW);
        }
        if (colEl.clientHeight < minBodyFourLinesH) {
          compactHeadlineToFit(blockRoot, () => colEl.clientHeight >= minBodyFourLinesH, 13.5);
        }
        if (colEl.clientHeight <= 18) {
          tryExpandBlockIntoSafeGap(blockRoot, () => colEl.clientHeight >= minBodyFourLinesH);
        }
      }
      if (colEl.clientHeight <= 10) {
        renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.join(' '), false);
        return;
      }

      let effectiveBasePhotoH = rawBasePhotoH;
      const isPhotoInsideCol = Boolean(photoImg && colEl.contains(photoImg));
      const isPhotoTopBanner = Boolean(photoImg && blockRoot?.querySelector('[data-story-photo-top="true"]')?.contains(photoImg));
      const canResizePhoto = Boolean(photoImg && (isPhotoInsideCol || isPhotoTopBanner));

      if (canResizePhoto && photoImg && effectiveBasePhotoH > 0) {
        applyAspectSafePhotoHeight(photoImg, effectiveBasePhotoH, rawBaseMaxW);
        if (isPhotoInsideCol && photoImg.parentElement) {
          const parentBoxH = photoImg.parentElement.offsetHeight;
          const imgBoxH = photoImg.offsetHeight;
          const chromeH = Math.max(0, parentBoxH - imgBoxH);
          if (parentBoxH > colEl.clientHeight - 8) {
            effectiveBasePhotoH = Math.max(88, Math.floor(colEl.clientHeight - chromeH - 8));
            applyAspectSafePhotoHeight(photoImg, effectiveBasePhotoH, rawBaseMaxW);
          }
        }
      }

      // Zero bottom-line clipping: allow at most 1px subpixel rounding tolerance in BOTH axes
      const fitsCleanly = () => {
        const cW = colEl.clientWidth;
        const cH = colEl.clientHeight;
        if (cW <= 10 || cH <= 10) return false;
        const curCols = parseInt(colEl.style.columnCount || String(enforcedInitialCols), 10) || 1;
        if (curCols > 1) {
          return colEl.scrollWidth <= cW + 1 && colEl.scrollHeight <= cH + 1;
        }
        return colEl.scrollHeight <= cH + 1;
      };

      const getRemainingSpacePx = () => {
        if (!markerEl) return 0;
        const { scaleX, scaleY } = getElementZoomScale(colEl);
        const colRect = colEl.getBoundingClientRect();
        const markerRect = markerEl.getBoundingClientRect();
        if (colRect.width <= 0 || colRect.height <= 0) return 0;
        const curCols = parseInt(colEl.style.columnCount || String(enforcedInitialCols), 10) || 1;
        const unscaledW = colRect.width / scaleX;
        const unscaledH = colRect.height / scaleY;
        const colStep = unscaledW / Math.max(1, curCols);
        const relLeft = (markerRect.left - colRect.left) / scaleX;
        const markerColIdx = Math.min(
          Math.max(0, curCols - 1),
          Math.max(0, Math.floor((relLeft + 4) / colStep))
        );
        const emptyColsAfter = Math.max(0, curCols - 1 - markerColIdx);
        const remInMarkerCol = Math.max(0, (colRect.bottom - markerRect.bottom) / scaleY);
        return emptyColsAfter * unscaledH + remInMarkerCol;
      };

      const tryGrowPhotoToFill = (startPhotoH: number) => {
        if (!photoImg || !canResizePhoto || startPhotoH <= 0 || !markerEl) return;
        let remaining = getRemainingSpacePx();
        if (remaining <= 10) return;

        const blockH = blockRoot?.offsetHeight || colEl.clientHeight + startPhotoH;
        const capBounds = getPhotoHeightBounds(enforcedInitialCols);
        // Enlarge photo cleanly within natural aspect-ratio bounds to eliminate bottom whitespace
        // while always preserving >= 4 readable lines of story copy beneath
        const maxPhotoH = Math.min(
          Math.round(capBounds.maxH * 1.35),
          Math.max(startPhotoH, Math.round(blockH * 0.64))
        );

        let bestPhotoH = startPhotoH;
        let bestMaxW = rawBaseMaxW;
        for (let hTry = startPhotoH + 8; hTry <= maxPhotoH; hTry += 8) {
          const wTry = Math.min(100, Math.max(rawBaseMaxW, 96) + Math.round(((hTry - startPhotoH) / 8) * 2));
          applyAspectSafePhotoHeight(photoImg, hTry, wTry, true);
          if (fitsCleanly() && colEl.clientHeight >= minBodyFourLinesH) {
            bestPhotoH = hTry;
            bestMaxW = Math.min(100, wTry);
            remaining = getRemainingSpacePx();
            if (remaining <= 10) break;
          } else {
            applyAspectSafePhotoHeight(photoImg, bestPhotoH, bestMaxW, true);
            break;
          }
        }
      };

      const expandPhotoOrHeadlineAndBalance = () => {
        if (canResizePhoto) {
          tryGrowPhotoToFill(effectiveBasePhotoH);
        }
        if (getRemainingSpacePx() > 14) {
          growHeadlineToFillWhitespace(blockRoot, () => fitsCleanly() && colEl.clientHeight >= minBodyFourLinesH, getRemainingSpacePx);
        }
        // Preserve STRICT uniform broadsheet column width (NEVER step down columnCount into giant single columns!)
        // Re-try growing top-banner photo slightly if clean vertical room remains
        if (canResizePhoto && getRemainingSpacePx() > 24) {
          const curPhotoH = photoImg ? Math.round(photoImg.offsetHeight || effectiveBasePhotoH) : effectiveBasePhotoH;
          tryGrowPhotoToFill(curPhotoH);
        }
        // Strictly bounded subtle newspaper leading feathering (max +0.08) to absorb tiny residual vertical slack
        if (getRemainingSpacePx() > 16) {
          let bestLh = baseLineHeight;
          for (let step = 1; step <= 4; step++) {
            const tryLh = Math.round((baseLineHeight + step * 0.02) * 100) / 100;
            colEl.style.lineHeight = String(tryLh);
            if (fitsCleanly()) {
              bestLh = tryLh;
              if (getRemainingSpacePx() <= 14) break;
            } else {
              colEl.style.lineHeight = String(bestLh);
              break;
            }
          }
        }
        // Always balance multi-column text cleanly across all uniform columns when it fits so NO trailing column void appears!
        if (enforcedInitialCols > 1) {
          colEl.style.columnFill = 'balance';
          if (!fitsCleanly()) {
            colEl.style.columnFill = 'auto';
          }
        }
      };

      // Always begin with 100% of authentic story sentences formatted into classic indented paragraphs
      renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.join(' '), false);

      if (fitsCleanly()) {
        expandPhotoOrHeadlineAndBalance();
        return;
      }

      // 1. Shrink photo down cleanly within readable span floor before ever touching text
      if (canResizePhoto && photoImg && effectiveBasePhotoH > 84) {
        const spanMinH = Math.max(82, Math.round(getPhotoHeightBounds(enforcedInitialCols).minH * 0.72));
        const minPhotoH = Math.min(effectiveBasePhotoH, spanMinH);
        for (let hTry = effectiveBasePhotoH - 4; hTry >= minPhotoH; hTry -= 4) {
          applyAspectSafePhotoHeight(photoImg, hTry, rawBaseMaxW);
          if (fitsCleanly()) {
            if (getRemainingSpacePx() > 14) {
              growHeadlineToFillWhitespace(blockRoot, fitsCleanly, getRemainingSpacePx);
            }
            if (enforcedInitialCols > 1) {
              colEl.style.columnFill = 'balance';
              if (!fitsCleanly()) colEl.style.columnFill = 'auto';
            }
            return;
          }
        }
      }

      // 2. Compact headline slightly to absorb overflow while keeping 100% of body copy intact
      const minHeadlineFloor = enforcedInitialCols >= 5 ? 28 : enforcedInitialCols >= 3 ? 20 : 14;
      if (compactHeadlineToFit(blockRoot, fitsCleanly, minHeadlineFloor)) {
        if (enforcedInitialCols > 1) {
          colEl.style.columnFill = 'balance';
          if (!fitsCleanly()) colEl.style.columnFill = 'auto';
        }
        return;
      }

      // 3. Expand block vertically ONLY into collision-free gap below so 100% story renders with ZERO truncation & ZERO overlaps
      if (tryExpandBlockIntoSafeGap(blockRoot, fitsCleanly)) {
        if (enforcedInitialCols > 1) {
          colEl.style.columnFill = 'balance';
          if (!fitsCleanly()) colEl.style.columnFill = 'auto';
        }
        return;
      }

      // 4. Only if hard physical boundaries prevent expansion on a jump-enabled box, keep as many whole sentences as fit cleanly (never chop mid-sentence)
      if (!allowFullStoryFit) {
        let low = 1;
        let high = hyphenatedSentences.length;
        let bestK = 1;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.slice(0, mid).join(' '), false);
          if (fitsCleanly()) {
            bestK = mid;
            low = mid + 1;
          } else {
            high = mid - 1;
          }
        }
        renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.slice(0, bestK).join(' '), false);
        expandPhotoOrHeadlineAndBalance();
        return;
      }

      // Preserve 100% of real story copy when allowFullStoryFit is true (default)
      renderNewspaperParagraphsIntoElement(textSpan, hyphenatedSentences.join(' '), false);
    };

    let cancelled = false;
    const safeRunFit = () => {
      if (!cancelled) runFit();
    };

    safeRunFit();
    if (photoImg && !photoImg.complete) {
      photoImg.addEventListener('load', safeRunFit);
    }
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(safeRunFit).catch(() => {});
    }
    return () => {
      cancelled = true;
      if (photoImg) photoImg.removeEventListener('load', safeRunFit);
    };
  }, [hyphenatedSentences, columnCount, baseFontSizePx, baseLineHeight, allowFullStoryFit, layoutKey]);

  const isIndicContent = /[\u0900-\u0D7F]/.test(sentences[0] || '');

  return (
    <div
      className="text-slate-950 font-normal mt-0.5 flex-1 min-h-0 overflow-hidden flex flex-col justify-between relative w-full"
      style={{
        fontFamily,
        fontSize: `${baseFontSizePx}px`,
        lineHeight: String(baseLineHeight),
        letterSpacing: 'normal',
        overflowWrap: 'break-word',
        fontWeight: 400,
        fontSynthesis: 'none',
      }}
    >
      <div
        ref={colRef}
        data-story-col-flow="true"
        lang={isIndicContent ? 'te' : 'en'}
        className="overflow-hidden flex-1 min-h-0 relative w-full h-full"
        style={{
          position: 'absolute',
          inset: 0,
          columnCount,
          columnGap,
          columnRule: 'none',
          columnFill: 'auto',
          // Print-grade justified paragraphs with akshara-aware soft hyphenation (no wide word-river gaps)
          textAlign: 'justify',
          textAlignLast: 'left',
          textJustify: 'inter-word',
          wordSpacing: '0.01em',
          hyphens: 'manual',
          WebkitHyphens: 'manual',
          paddingBottom: pinnedBadge ? '18px' : '3px',
        }}
      >
        {leadingElements}
        {datelineElement}
        <span ref={textSpanRef} data-story-text-span="true">{hyphenatedSentences.join(' ')}</span>
        {trailingElements}
        <span ref={endMarkerRef} className="inline-block w-0 h-0 overflow-hidden" />
      </div>
      {pinnedBadge}
    </div>
  );
};

/**
 * DOM-Calibrated Broadsheet Column-Continuous Photo-Wrap Story:
 * Partitions `totalCols` into two exact-grid column groups (`photoCols` + `sideCols === totalCols`)
 * so EVERY column across the entire story has the EXACT same pixel width and aligned 1px column rules.
 * Reading order flows strictly left-to-right, top-to-bottom across all columns with zero horizontal jumps:
 * - Photo on Left:  Col 1..photoCols (below photo) -> Col photoCols+1..totalCols (full height)
 * - Photo on Right: Col 1..sideCols (full height)   -> Col sideCols+1..totalCols (below photo)
 */
const FittedTwoZonePhotoStory: React.FC<{
  sentences: string[];
  isPhotoRight: boolean;
  totalCols: number;
  photoCols: number;
  sideCols: number;
  baseFontSizePx: number;
  baseLineHeight: number;
  fontFamily: string;
  photoHeaderElements: React.ReactNode;
  datelineElement?: React.ReactNode;
  leadingElements?: React.ReactNode;
  trailingElements?: React.ReactNode;
  pinnedBadge?: React.ReactNode;
  allowFullStoryFit?: boolean;
  layoutKey: string;
}> = ({
  sentences,
  isPhotoRight,
  totalCols,
  photoCols,
  sideCols,
  baseFontSizePx,
  baseLineHeight,
  fontFamily,
  photoHeaderElements,
  datelineElement,
  leadingElements,
  trailingElements,
  pinnedBadge,
  allowFullStoryFit = true,
  layoutKey,
}) => {
  const photoGroupRef = useRef<HTMLDivElement>(null);
  const firstColRef = useRef<HTMLDivElement>(null);
  const firstTextSpanRef = useRef<HTMLSpanElement>(null);
  const firstEndMarkerRef = useRef<HTMLSpanElement>(null);
  const secondColRef = useRef<HTMLDivElement>(null);
  const secondTextSpanRef = useRef<HTMLSpanElement>(null);
  const secondEndMarkerRef = useRef<HTMLSpanElement>(null);
  const [flushLeftPhotoMode, setFlushLeftPhotoMode] = useState(false);
  const [extraPhotoCols, setExtraPhotoCols] = useState(0);
  const flushRejectedRef = useRef(false);
  const adaptiveTransitionsRef = useRef(0);

  const activePhotoCols = Math.min(Math.max(1, totalCols - 1), photoCols + extraPhotoCols);
  const activeSideCols = Math.max(1, totalCols - activePhotoCols);
  const hyphenatedSentences = useMemo(
    () => sentences.map((s) => hyphenateTextForJustify(s)),
    [sentences]
  );
  const sentencesFingerprint = `${hyphenatedSentences.length}:${(hyphenatedSentences[0] || '').slice(0, 24)}:${(hyphenatedSentences[hyphenatedSentences.length - 1] || '').slice(-24)}`;

  // Reset adaptive state cleanly whenever the story layout changes
  useLayoutEffect(() => {
    flushRejectedRef.current = false;
    adaptiveTransitionsRef.current = 0;
    setFlushLeftPhotoMode(false);
    setExtraPhotoCols(0);
  }, [layoutKey, isPhotoRight, photoCols, sideCols]);

  useLayoutEffect(() => {
    const photoGroupEl = photoGroupRef.current;
    const firstEl = firstColRef.current;
    const firstSpan = firstTextSpanRef.current;
    const firstMarker = firstEndMarkerRef.current;
    const secondEl = secondColRef.current;
    const secondSpan = secondTextSpanRef.current;
    const secondMarker = secondEndMarkerRef.current;
    if (!photoGroupEl || hyphenatedSentences.length === 0) return;

    const blockRoot = photoGroupEl.closest('[data-story-block-root="true"]') as HTMLElement | null;
    const photoImg = photoGroupEl.querySelector('img[data-story-photo="true"]') as HTMLImageElement | null;

    // Flush-Bottom Left-Photo Mode: full-height editorial photo on left + balanced full-height text columns on right
    if (flushLeftPhotoMode && !isPhotoRight) {
      if (!secondEl || !secondSpan) return;
      const runFlushLeftFit = () => {
        if (blockRoot && blockRoot.dataset.plannedH) {
          blockRoot.dataset.safeExpanded = '';
          blockRoot.style.height = `${blockRoot.dataset.plannedH}px`;
        }
        const captionEl = photoGroupEl.querySelector('figcaption') as HTMLElement | null;
        const captionChromeH = (captionEl?.offsetHeight || 22) + 8;
        const groupH = photoGroupEl.clientHeight || 320;
        const flushH = Math.max(120, groupH - captionChromeH - 4);
        if (photoImg) {
          applyAspectSafePhotoHeight(photoImg, flushH, 100, true);
        }
        secondEl.style.fontSize = `${baseFontSizePx}px`;
        secondEl.style.lineHeight = String(baseLineHeight);
        secondEl.style.columnFill = 'auto';
        renderNewspaperParagraphsIntoElement(secondSpan, hyphenatedSentences.join(' '), false);
        const fits =
          secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
          secondEl.scrollHeight <= secondEl.clientHeight + 1;
        if (!fits) {
          // Story needs the under-photo columns too — permanently block re-entering flush mode for this layout to prevent render loops
          flushRejectedRef.current = true;
          setFlushLeftPhotoMode(false);
          return;
        }
        // Grow headline gently if right-hand column still has vertical slack (re-flushing left photo after header adjusts)
        const { scaleY } = getElementZoomScale(secondEl);
        const getSideRem = () => {
          if (!secondMarker) return 0;
          const r = secondEl.getBoundingClientRect();
          const m = secondMarker.getBoundingClientRect();
          return Math.max(0, (r.bottom - m.bottom) / scaleY);
        };
        const checkFlushSideFits = () => {
          const curGroupH = photoGroupEl.clientHeight || 320;
          const curFlushH = Math.max(120, curGroupH - captionChromeH - 4);
          if (photoImg) {
            applyAspectSafePhotoHeight(photoImg, curFlushH, 100, true);
          }
          return (
            secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
            secondEl.scrollHeight <= secondEl.clientHeight + 1
          );
        };
        if (getSideRem() > 26) {
          growHeadlineToFillWhitespace(
            blockRoot,
            checkFlushSideFits,
            getSideRem,
            () => {
              checkFlushSideFits();
            }
          );
        }
        // Strictly bounded subtle leading feathering (max +0.06) to maintain uniform paper-wide rhythm
        if (getSideRem() > 16) {
          let bestLh = baseLineHeight;
          for (let step = 1; step <= 3; step++) {
            const tryLh = Math.round((baseLineHeight + step * 0.02) * 100) / 100;
            secondEl.style.lineHeight = String(tryLh);
            if (
              secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
              secondEl.scrollHeight <= secondEl.clientHeight + 1
            ) {
              bestLh = tryLh;
              if (getSideRem() <= 14) break;
            } else {
              secondEl.style.lineHeight = String(bestLh);
              break;
            }
          }
        }
        if (activeSideCols > 1) {
          secondEl.style.columnFill = 'balance';
          if (
            secondEl.scrollWidth > secondEl.clientWidth + 1 ||
            secondEl.scrollHeight > secondEl.clientHeight + 1
          ) {
            secondEl.style.columnFill = 'auto';
          }
        }
        // If even after flush-left photo + leading feathering, side columns STILL have > 82px vertical void
        // AND we have >= 2 side columns, widen the side photo by +1 column to absorb the gap cleanly!
        if (
          activeSideCols >= 2 &&
          activePhotoCols < totalCols - 1 &&
          adaptiveTransitionsRef.current < 2 &&
          getSideRem() > 82
        ) {
          adaptiveTransitionsRef.current += 1;
          flushRejectedRef.current = false;
          setFlushLeftPhotoMode(false);
          setExtraPhotoCols((prev) => Math.min(totalCols - 1 - photoCols, prev + 1));
          return;
        }
      };
      let flushCancelled = false;
      const safeRunFlushLeftFit = () => {
        if (!flushCancelled) runFlushLeftFit();
      };
      safeRunFlushLeftFit();
      if (photoImg && !photoImg.complete) {
        photoImg.addEventListener('load', safeRunFlushLeftFit);
      }
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        document.fonts.ready.then(safeRunFlushLeftFit).catch(() => {});
      }
      return () => {
        flushCancelled = true;
        if (photoImg) photoImg.removeEventListener('load', safeRunFlushLeftFit);
      };
    }

    if (!firstEl || !firstSpan || !secondEl || !secondSpan) return;

    const firstColCount = isPhotoRight ? activeSideCols : activePhotoCols;
    const secondColCount = isPhotoRight ? activePhotoCols : activeSideCols;

    const runFit = () => {
      if (blockRoot && blockRoot.dataset.plannedH) {
        blockRoot.dataset.safeExpanded = '';
        blockRoot.style.height = `${blockRoot.dataset.plannedH}px`;
      }

      const captionEl = photoGroupEl.querySelector('figcaption') as HTMLElement | null;
      const captionChromeH = (captionEl?.offsetHeight || 22) + 10;
      const photoGroupTotalH = photoGroupEl.clientHeight || (blockRoot?.offsetHeight ? blockRoot.offsetHeight - 110 : 320);
      // STRICT MINIMUM 4 LINES UNDER PHOTO RULE:
      // Any text zone beneath a photo must hold >= 4 full lines (~60-64px) per column;
      // NEVER leave a 1-line or 2-line orphan strip under a photo!
      const singleLinePx = baseFontSizePx * baseLineHeight;
      const minFourLinesUnderPhotoH = Math.ceil(4 * singleLinePx) + 6;
      const minUnderPhotoFloorH = minFourLinesUnderPhotoH;
      const hardPhotoCeilingH = Math.max(88, photoGroupTotalH - captionChromeH - minUnderPhotoFloorH);

      const basePhotoH = photoImg
        ? Math.min(
            isPhotoRight ? Math.max(88, photoGroupTotalH - captionChromeH - 4) : hardPhotoCeilingH,
            parseFloat(photoImg.dataset.baseHeight || String(photoImg.offsetHeight || 175))
          )
        : 0;
      const baseMaxW = photoImg ? parseFloat(photoImg.dataset.baseMaxWidth || '100') : 100;
      if (photoImg && basePhotoH > 0) {
        applyAspectSafePhotoHeight(photoImg, basePhotoH, baseMaxW, true);
      }

      const fullText = hyphenatedSentences.join(' ');
      const allWords = fullText.split(' ');

      const fitContinuousColumns = (): {
        splitIdx: number;
        allFit: boolean;
        hasSecond: boolean;
      } => {
        firstEl.style.fontSize = `${baseFontSizePx}px`;
        firstEl.style.lineHeight = String(baseLineHeight);
        firstEl.style.columnFill = 'auto';
        secondEl.style.fontSize = `${baseFontSizePx}px`;
        secondEl.style.lineHeight = String(baseLineHeight);
        secondEl.style.columnFill = 'auto';
        if (secondEl.parentElement) {
          secondEl.parentElement.style.display = '';
        }

        const firstW = firstEl.clientWidth;
        const firstH = firstEl.clientHeight;

        let splitWordIdx = 0;
        if (firstW > 15 && firstH > 22) {
          let wLow = 1;
          let wHigh = allWords.length;
          let bestW = 0;
          while (wLow <= wHigh) {
            const wMid = Math.floor((wLow + wHigh) / 2);
            renderNewspaperParagraphsIntoElement(firstSpan, allWords.slice(0, wMid).join(' '), false);
            const overflows = firstEl.scrollWidth > firstW + 1 || firstEl.scrollHeight > firstH + 1;
            if (!overflows) {
              bestW = wMid;
              wLow = wMid + 1;
            } else {
              wHigh = wMid - 1;
            }
          }
          splitWordIdx = bestW;
          if (splitWordIdx > 0) {
            renderNewspaperParagraphsIntoElement(firstSpan, allWords.slice(0, splitWordIdx).join(' '), false);
          } else {
            firstSpan.textContent = '';
          }
        } else {
          firstSpan.textContent = '';
        }

        const remainingText = allWords.slice(splitWordIdx).join(' ').trim();
        if (!remainingText) {
          secondSpan.textContent = '';
          return { splitIdx: splitWordIdx, allFit: firstEl.scrollHeight <= firstEl.clientHeight + 1, hasSecond: false };
        }

        const firstEndedSentence = splitWordIdx > 0 && /[.!?।]["'”’)]*$/.test(allWords[splitWordIdx - 1] || '');
        const secondW = secondEl.clientWidth;
        const secondH = secondEl.clientHeight;
        const minLineH = Math.ceil(baseFontSizePx * baseLineHeight * 1.15);

        if (secondW <= 12 || secondH < minLineH) {
          renderNewspaperParagraphsIntoElement(secondSpan, remainingText, firstEndedSentence);
          return { splitIdx: splitWordIdx, allFit: false, hasSecond: true };
        }

        renderNewspaperParagraphsIntoElement(secondSpan, remainingText, firstEndedSentence);
        const fitsSecond =
          firstEl.scrollWidth <= firstEl.clientWidth + 1 &&
          firstEl.scrollHeight <= firstEl.clientHeight + 1 &&
          secondEl.scrollWidth <= secondW + 1 &&
          secondEl.scrollHeight <= secondH + 1;
        return { splitIdx: splitWordIdx, allFit: fitsSecond, hasSecond: true };
      };

      const getRemainingSpacePx = (hasSecond: boolean) => {
        if (hasSecond && secondMarker && secondSpan.textContent) {
          const { scaleX, scaleY } = getElementZoomScale(secondEl);
          const rect = secondEl.getBoundingClientRect();
          const mRect = secondMarker.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return 0;
          const unscaledW = rect.width / scaleX;
          const unscaledH = rect.height / scaleY;
          const colStep = unscaledW / Math.max(1, secondColCount);
          const relLeft = (mRect.left - rect.left) / scaleX;
          const colIdx = Math.min(
            Math.max(0, secondColCount - 1),
            Math.max(0, Math.floor((relLeft + 4) / colStep))
          );
          const emptyCols = Math.max(0, secondColCount - 1 - colIdx);
          const remInCol = Math.max(0, (rect.bottom - mRect.bottom) / scaleY);
          return emptyCols * unscaledH + remInCol;
        }
        if (firstMarker && firstSpan.textContent) {
          const { scaleX, scaleY } = getElementZoomScale(firstEl);
          const fRect = firstEl.getBoundingClientRect();
          const mRect = firstMarker.getBoundingClientRect();
          const sRect = secondEl.getBoundingClientRect();
          const unscaledW = fRect.width / scaleX;
          const unscaledH = fRect.height / scaleY;
          const colStep = unscaledW / Math.max(1, firstColCount);
          const relLeft = (mRect.left - fRect.left) / scaleX;
          const colIdx = Math.min(
            Math.max(0, firstColCount - 1),
            Math.max(0, Math.floor((relLeft + 4) / colStep))
          );
          const emptyFirstCols = Math.max(0, firstColCount - 1 - colIdx);
          const remFirst = emptyFirstCols * unscaledH + Math.max(0, (fRect.bottom - mRect.bottom) / scaleY);
          return remFirst + sRect.height / scaleY;
        }
        return 0;
      };

      let result = fitContinuousColumns();
      let activePhotoH = basePhotoH;

      // 1. Shrink photo height cleanly if needed (NEVER shrink body font size or alter column width!)
      if (!result.allFit && photoImg && basePhotoH > 86) {
        const minPhotoH = Math.max(84, Math.round(basePhotoH * 0.52));
        for (let hTry = basePhotoH - 6; hTry >= minPhotoH; hTry -= 6) {
          applyAspectSafePhotoHeight(photoImg, hTry, baseMaxW);
          const attempt = fitContinuousColumns();
          if (attempt.allFit) {
            result = attempt;
            activePhotoH = hTry;
            break;
          }
        }
        if (!result.allFit) {
          applyAspectSafePhotoHeight(photoImg, basePhotoH, baseMaxW);
          result = fitContinuousColumns();
        }
      }

      // 2. Compact headline slightly if still tightly overflowing
      if (!result.allFit) {
        compactHeadlineToFit(
          blockRoot,
          () => {
            const check = fitContinuousColumns();
            if (check.allFit) {
              result = check;
              return true;
            }
            return false;
          },
          totalCols >= 5 ? 34 : 21,
          () => {
            result = fitContinuousColumns();
          }
        );
      }

      // 3. Safe collision-free height expansion if 100% authentic copy still needs more vertical space
      if (!result.allFit) {
        tryExpandBlockIntoSafeGap(blockRoot, () => {
          const check = fitContinuousColumns();
          if (check.allFit) {
            result = check;
            return true;
          }
          return false;
        });
      }

      // 4. Grow photo height smoothly (strictly respecting >= 4 full lines under photo AND natural aspect bounds!)
      if (photoImg && activePhotoH > 0 && result.allFit) {
        const refreshedGroupH = photoGroupEl.clientHeight || photoGroupTotalH;
        const effectiveFloorH = isPhotoRight && !result.hasSecond ? 4 : minUnderPhotoFloorH;
        const maxAllowedByGroup = Math.max(
          activePhotoH,
          refreshedGroupH - captionChromeH - effectiveFloorH
        );
        const maxPhotoH = maxAllowedByGroup;
        const remaining = getRemainingSpacePx(result.hasSecond);

        if ((remaining > 12 || (isPhotoRight && !result.hasSecond)) && maxPhotoH > activePhotoH + 4) {
          let bestPhotoH = activePhotoH;
          for (let hTry = activePhotoH + 8; hTry <= maxPhotoH; hTry += 8) {
            applyAspectSafePhotoHeight(photoImg, hTry, baseMaxW, true);
            const attempt = fitContinuousColumns();
            const underFlowEl = isPhotoRight ? secondEl : firstEl;
            const underMarker = isPhotoRight ? secondMarker : firstMarker;
            const underSpan = isPhotoRight ? secondSpan : firstSpan;
            const { scaleY: uScaleY } = getElementZoomScale(underFlowEl);
            const uRect = underFlowEl.getBoundingClientRect();
            const uBot = underMarker && underSpan.textContent?.trim()
              ? underMarker.getBoundingClientRect().bottom
              : uRect.top;
            const uFilledH = Math.max(0, (uBot - uRect.top) / uScaleY);
            const minFilledUnderH = Math.ceil(3.4 * singleLinePx);
            const underZoneSafe =
              (!isPhotoRight &&
                underFlowEl.clientHeight >= minFourLinesUnderPhotoH - 4 &&
                uFilledH >= minFilledUnderH) ||
              (isPhotoRight &&
                (!attempt.hasSecond ||
                  (underFlowEl.clientHeight >= minFourLinesUnderPhotoH - 4 && uFilledH >= minFilledUnderH)));
            if (attempt.allFit && underZoneSafe) {
              bestPhotoH = hTry;
              result = attempt;
              if (attempt.hasSecond && getRemainingSpacePx(attempt.hasSecond) <= 12) break;
            } else {
              applyAspectSafePhotoHeight(photoImg, bestPhotoH, baseMaxW, true);
              result = fitContinuousColumns();
              break;
            }
          }
          activePhotoH = bestPhotoH;
        }
      }

      // 5. Grow headline size gently if bottom whitespace still remains
      if (result.allFit && getRemainingSpacePx(result.hasSecond) > 16) {
        growHeadlineToFillWhitespace(
          blockRoot,
          () => fitContinuousColumns().allFit,
          () => getRemainingSpacePx(result.hasSecond),
          () => {
            result = fitContinuousColumns();
          }
        );
      }

      // 5b. Subtle leading feathering if bottom-flush block still has vertical whitespace
      if (result.allFit && getRemainingSpacePx(result.hasSecond) > 20) {
        let bestLh = baseLineHeight;
        for (let step = 1; step <= 12; step++) {
          const tryLh = Math.round((baseLineHeight + step * 0.02) * 100) / 100;
          firstEl.style.lineHeight = String(tryLh);
          secondEl.style.lineHeight = String(tryLh);
          const attempt = fitContinuousColumns();
          if (attempt.allFit) {
            bestLh = tryLh;
            result = attempt;
            if (getRemainingSpacePx(attempt.hasSecond) <= 14) break;
          } else {
            firstEl.style.lineHeight = String(bestLh);
            secondEl.style.lineHeight = String(bestLh);
            result = fitContinuousColumns();
            break;
          }
        }
      }

      // 5c. Balanced Bottom-Baseline Word Split (100% zoom-scale normalized!):
      // If Zone 1 packed to the floor while Zone 2 stayed empty or much shorter, move words
      // smoothly from Zone 1 into Zone 2 so BOTH zones finish at the SAME crisp visual baseline
      // and right-hand side columns on left-photo stories NEVER remain empty!
      if (result.allFit && allWords.length >= 16 && firstEl.clientHeight >= 48 && secondEl.clientHeight >= 48) {
        const { scaleY } = getElementZoomScale(firstEl);
        const measureBottomGapDiff = (): { valid: boolean; diff: number; firstRem: number; secondRem: number; filledFirstH: number } => {
          const valid =
            firstEl.scrollWidth <= firstEl.clientWidth + 1 &&
            firstEl.scrollHeight <= firstEl.clientHeight + 1 &&
            secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
            secondEl.scrollHeight <= secondEl.clientHeight + 1;
          if (!valid) return { valid: false, diff: Infinity, firstRem: 0, secondRem: 0, filledFirstH: 0 };
          const fRect = firstEl.getBoundingClientRect();
          const sRect = secondEl.getBoundingClientRect();
          const fBot = firstMarker && firstSpan.textContent ? firstMarker.getBoundingClientRect().bottom : fRect.top;
          const sBot = secondMarker && secondSpan.textContent ? secondMarker.getBoundingClientRect().bottom : sRect.top;
          const firstRem = Math.max(0, (fRect.bottom - fBot) / scaleY);
          const secondRem = Math.max(0, (sRect.bottom - sBot) / scaleY);
          const filledFirstH = Math.max(0, (fBot - fRect.top) / scaleY);
          return { valid: true, diff: Math.abs(fBot - sBot) / scaleY, firstRem, secondRem, filledFirstH };
        };

        const initialMetric = measureBottomGapDiff();
        const needsLeftPhotoSideFill = !isPhotoRight && !secondSpan.textContent.trim();
        if (
          initialMetric.valid &&
          (needsLeftPhotoSideFill || initialMetric.secondRem > initialMetric.firstRem + 18)
        ) {
          const maxSplit = result.splitIdx;
          let bestBalancedSplit = maxSplit;
          let bestDiff = needsLeftPhotoSideFill ? Infinity : initialMetric.diff;

          if (firstColCount > 1) firstEl.style.columnFill = 'balance';
          if (secondColCount > 1) secondEl.style.columnFill = 'balance';

          const step = Math.max(1, Math.floor(maxSplit / 26));
          // On left-photo stories, keep a clean 3+ line opening block beneath the photo while ensuring Zone 2 fills evenly
          const minLeftWords = !isPhotoRight
            ? Math.min(Math.max(6, Math.floor(allWords.length * 0.22)), Math.max(10, firstColCount * 8))
            : 4;
          for (let trySplit = Math.max(minLeftWords, maxSplit - step); trySplit >= minLeftWords; trySplit -= step) {
            firstSpan.textContent = allWords.slice(0, trySplit).join(' ');
            secondSpan.textContent = allWords.slice(trySplit).join(' ').trim();
            const m = measureBottomGapDiff();
            if (!m.valid) break;
            if (!isPhotoRight && m.filledFirstH < 38 && !needsLeftPhotoSideFill) break;
            if (m.diff < bestDiff) {
              bestDiff = m.diff;
              bestBalancedSplit = trySplit;
            }
            if (!needsLeftPhotoSideFill && m.firstRem >= m.secondRem) break;
          }

          firstSpan.textContent = allWords.slice(0, bestBalancedSplit).join(' ');
          secondSpan.textContent = allWords.slice(bestBalancedSplit).join(' ').trim();
          result = {
            splitIdx: bestBalancedSplit,
            allFit: true,
            hasSecond: Boolean(secondSpan.textContent),
          };
          if (firstEl.scrollWidth > firstEl.clientWidth + 1 || firstEl.scrollHeight > firstEl.clientHeight + 1) {
            firstEl.style.columnFill = 'auto';
          }
          if (secondEl.scrollWidth > secondEl.clientWidth + 1 || secondEl.scrollHeight > secondEl.clientHeight + 1) {
            secondEl.style.columnFill = 'auto';
          }
        }
      }

      // 5d. Flush-Bottom Left-Photo Rescue: if a left-photo story STILL has a noticeable void (> 56px)
      // in its right-hand side columns even after maximizing photo height, check if 100% of the story
      // fits cleanly inside the right-hand side columns alone so the left photo can run flush top-to-bottom!
      if (
        !isPhotoRight &&
        !flushRejectedRef.current &&
        adaptiveTransitionsRef.current < 2 &&
        result.allFit &&
        photoImg
      ) {
        const sideRemAfterWrap = getRemainingSpacePx(result.hasSecond);
        const { scaleY } = getElementZoomScale(secondEl);
        const sRect = secondEl.getBoundingClientRect();
        const sBot = secondMarker && secondSpan.textContent ? secondMarker.getBoundingClientRect().bottom : sRect.top;
        const directSideVoid = Math.max(0, (sRect.bottom - sBot) / scaleY);
        if (sideRemAfterWrap > 64 || directSideVoid > 58) {
          const prevFirst = firstSpan.textContent;
          const prevSecond = secondSpan.textContent;
          const prevSecondFill = secondEl.style.columnFill;
          secondEl.style.columnFill = 'auto';
          secondSpan.textContent = fullText;
          // Reserve headroom for datelineElement/leadingElements that will relocate into secondEl in flush mode
          const leadReservePx = (datelineElement ? 24 : 0) + (leadingElements ? 36 : 0);
          const fitsInSideAlone =
            secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
            secondEl.scrollHeight <= Math.max(40, secondEl.clientHeight - leadReservePx) + 1;
          secondSpan.textContent = prevSecond;
          firstSpan.textContent = prevFirst;
          secondEl.style.columnFill = prevSecondFill;
          if (fitsInSideAlone) {
            adaptiveTransitionsRef.current += 1;
            setFlushLeftPhotoMode(true);
            return;
          } else {
            flushRejectedRef.current = true;
          }
        }
      }

      // 5e. Automatic +1 Photo Column Widening if a significant gap (> 88px) STILL remains
      // and we have >= 2 side columns available (e.g. 3-col right-photo or 4-5 col stories with excess height)
      if (
        result.allFit &&
        photoImg &&
        activeSideCols >= 2 &&
        activePhotoCols < totalCols - 1 &&
        adaptiveTransitionsRef.current < 2
      ) {
        const { scaleY } = getElementZoomScale(firstEl);
        const fRect = firstEl.getBoundingClientRect();
        const fBot = firstMarker && firstSpan.textContent ? firstMarker.getBoundingClientRect().bottom : fRect.top;
        const firstDirectGap = Math.max(0, (fRect.bottom - fBot) / scaleY);
        const sRect = secondEl.getBoundingClientRect();
        const sBot = secondMarker && secondSpan.textContent ? secondMarker.getBoundingClientRect().bottom : sRect.top;
        const secondDirectGap = secondSpan.textContent?.trim()
          ? Math.max(0, (sRect.bottom - sBot) / scaleY)
          : 0;
        const maxDirectGap = Math.max(firstDirectGap, secondDirectGap);
        if (maxDirectGap > 88 || getRemainingSpacePx(result.hasSecond) > 105) {
          adaptiveTransitionsRef.current += 1;
          setExtraPhotoCols((prev) => Math.min(totalCols - 1 - photoCols, prev + 1));
          return;
        }
      }

      // 5f. STRICT ANTI-ORPHAN UNDER-PHOTO GUARD (Fixes 1-2 line stubs under Page 1 Modi & Jurel Test photos!):
      // If text rendered under the photo has > 0 text but fewer than 3.4 lines (~48px),
      // either relocate all copy cleanly into the adjacent side columns (flush photo = 0 lines beneath),
      // OR shrink the photo height slightly so at least 4 crisp lines appear under the photo!
      if (result.allFit && photoImg) {
        const underEl = isPhotoRight ? secondEl : firstEl;
        const underSpan = isPhotoRight ? secondSpan : firstSpan;
        const underMarker = isPhotoRight ? secondMarker : firstMarker;
        const hasUnderText = Boolean(underSpan.textContent?.trim());
        if (hasUnderText && underMarker) {
          const { scaleY: uScaleY } = getElementZoomScale(underEl);
          const uRect = underEl.getBoundingClientRect();
          const uBot = underMarker.getBoundingClientRect().bottom;
          const underFilledH = Math.max(0, (uBot - uRect.top) / uScaleY);
          const minHealthyUnderH = Math.ceil(3.4 * singleLinePx);

          if (underFilledH < minHealthyUnderH || underEl.clientHeight < minFourLinesUnderPhotoH - 4) {
            // Option A1 (Left photo): if 100% of story fits inside right-hand side columns alone, move stray lines there!
            if (!isPhotoRight && !flushRejectedRef.current && adaptiveTransitionsRef.current < 2) {
              const prevFirst = firstSpan.textContent;
              const prevSecond = secondSpan.textContent;
              const prevSecondFill = secondEl.style.columnFill;
              secondEl.style.columnFill = 'auto';
              secondSpan.textContent = fullText;
              const leadReservePx = (datelineElement ? 24 : 0) + (leadingElements ? 36 : 0);
              const fitsInSideAlone =
                secondEl.scrollWidth <= secondEl.clientWidth + 1 &&
                secondEl.scrollHeight <= Math.max(40, secondEl.clientHeight - leadReservePx) + 1;
              secondSpan.textContent = prevSecond;
              firstSpan.textContent = prevFirst;
              secondEl.style.columnFill = prevSecondFill;
              if (fitsInSideAlone) {
                adaptiveTransitionsRef.current += 1;
                setFlushLeftPhotoMode(true);
                return;
              }
            }

            // Option A2 (Right photo): if only 1-2 stray lines spilled beneath the right-side photo,
            // first try gently pulling those stray lines into the left full-height columns (via tiny leading tuck)
            // so the right photo runs cleanly flush with 0 orphan lines beneath it!
            let resolvedOrphan = false;
            if (isPhotoRight) {
              const prevLh = firstEl.style.lineHeight || String(baseLineHeight);
              const minTuckLh = Math.max(1.24, Math.round((baseLineHeight - 0.12) * 100) / 100);
              for (let tryLh = baseLineHeight - 0.02; tryLh >= minTuckLh; tryLh = Math.round((tryLh - 0.02) * 100) / 100) {
                firstEl.style.lineHeight = String(tryLh);
                firstSpan.textContent = fullText;
                const fitsLeftAlone =
                  firstEl.scrollWidth <= firstEl.clientWidth + 1 &&
                  firstEl.scrollHeight <= firstEl.clientHeight + 1;
                if (fitsLeftAlone) {
                  secondSpan.textContent = '';
                  secondEl.style.lineHeight = String(tryLh);
                  result = { splitIdx: allWords.length, allFit: true, hasSecond: false };
                  // Let right photo expand gently into the freed space while staying aspect-safe
                  const refreshedGroupH = photoGroupEl.clientHeight || photoGroupTotalH;
                  const flushRightH = Math.max(activePhotoH, refreshedGroupH - captionChromeH - 6);
                  applyAspectSafePhotoHeight(photoImg, flushRightH, baseMaxW, true);
                  resolvedOrphan = true;
                  break;
                }
              }
              if (!resolvedOrphan) {
                firstEl.style.lineHeight = prevLh;
                result = fitContinuousColumns();
              }
            }

            // Option B: Shrink photo height in 6px steps until >= 3.5-4 crisp lines sit under the photo!
            if (!resolvedOrphan) {
              const currentPhotoH = photoImg.offsetHeight || activePhotoH;
              const shrinkFloorH = Math.max(88, Math.round(currentPhotoH * 0.54));
              let bestUnderH = underFilledH;
              let bestPhotoH = currentPhotoH;
              for (let hTry = currentPhotoH - 6; hTry >= shrinkFloorH; hTry -= 6) {
                applyAspectSafePhotoHeight(photoImg, hTry, baseMaxW, false);
                const attempt = fitContinuousColumns();
                const nextRect = underEl.getBoundingClientRect();
                const nextBot = underMarker && underSpan.textContent?.trim()
                  ? underMarker.getBoundingClientRect().bottom
                  : nextRect.top;
                const nextFilledH = Math.max(0, (nextBot - nextRect.top) / uScaleY);
                if (attempt.allFit && nextFilledH > bestUnderH) {
                  bestUnderH = nextFilledH;
                  bestPhotoH = hTry;
                  result = attempt;
                  activePhotoH = hTry;
                }
                if (attempt.allFit && underEl.clientHeight >= minFourLinesUnderPhotoH - 4 && nextFilledH >= minHealthyUnderH) {
                  result = attempt;
                  activePhotoH = hTry;
                  resolvedOrphan = true;
                  break;
                }
              }
              if (!resolvedOrphan) {
                applyAspectSafePhotoHeight(photoImg, bestPhotoH, baseMaxW, false);
                result = fitContinuousColumns();
              }
            }
          }
        }
      }

      // If right-side photo absorbed all vertical space and secondSpan is completely empty, let photo fill cleanly & hide empty wrapper
      if (isPhotoRight && !secondSpan.textContent.trim() && secondEl.parentElement) {
        secondEl.parentElement.style.display = 'none';
      }

      // 6. Balance columns in the final zone only if balanced state stays within strict bounds
      if (result.hasSecond && secondColCount > 1 && getRemainingSpacePx(true) > 6) {
        secondEl.style.columnFill = 'balance';
        if (secondEl.scrollWidth > secondEl.clientWidth + 1 || secondEl.scrollHeight > secondEl.clientHeight + 1) {
          secondEl.style.columnFill = 'auto';
        }
      } else if (!result.hasSecond && firstColCount > 1) {
        firstEl.style.columnFill = 'balance';
        if (firstEl.scrollWidth > firstEl.clientWidth + 1 || firstEl.scrollHeight > firstEl.clientHeight + 1) {
          firstEl.style.columnFill = 'auto';
        }
      }
    };

    let cancelled = false;
    const safeRunFit = () => {
      if (!cancelled) runFit();
    };

    safeRunFit();
    if (photoImg && !photoImg.complete) {
      photoImg.addEventListener('load', safeRunFit);
    }
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(safeRunFit).catch(() => {});
    }
    return () => {
      cancelled = true;
      if (photoImg) photoImg.removeEventListener('load', safeRunFit);
    };
  }, [sentencesFingerprint, isPhotoRight, totalCols, photoCols, sideCols, activePhotoCols, activeSideCols, baseFontSizePx, baseLineHeight, allowFullStoryFit, layoutKey, flushLeftPhotoMode]);

  const gapPx = 13;
  const totalGapsPx = Math.max(0, totalCols - 1) * gapPx;
  const photoGroupWidthCss = `calc((100% - ${totalGapsPx}px) * ${activePhotoCols / totalCols} + ${Math.max(0, activePhotoCols - 1) * gapPx}px)`;
  const sideGroupWidthCss = `calc((100% - ${totalGapsPx}px) * ${activeSideCols / totalCols} + ${Math.max(0, activeSideCols - 1) * gapPx}px)`;

  const firstColCount = isPhotoRight ? activeSideCols : activePhotoCols;
  const secondColCount = isPhotoRight ? activePhotoCols : activeSideCols;
  const isIndicContent = /[\u0900-\u0D7F]/.test(sentences[0] || '');

  const firstColFlow = (
    <div className="flex-1 min-h-0 relative overflow-hidden w-full">
      <div
        ref={firstColRef}
        data-story-col-flow="true"
        lang={isIndicContent ? 'te' : 'en'}
        className="overflow-hidden w-full h-full"
        style={{
          position: 'absolute',
          inset: 0,
          columnCount: firstColCount,
          columnGap: `${gapPx}px`,
          columnRule: 'none',
          columnFill: 'auto',
          textAlign: 'justify',
          textAlignLast: 'left',
          textJustify: 'inter-word',
          wordSpacing: '0.01em',
          hyphens: 'manual',
          WebkitHyphens: 'manual',
          paddingBottom: '3px',
        }}
      >
        {datelineElement}
        {leadingElements}
        <span ref={firstTextSpanRef} data-story-text-span="true">{hyphenatedSentences.slice(0, 3).join(' ')}</span>
        <span ref={firstEndMarkerRef} className="inline-block w-0 h-0 overflow-hidden" />
      </div>
    </div>
  );

  const secondColFlow = (
    <div className="flex-1 min-h-0 relative overflow-hidden w-full">
      <div
        ref={secondColRef}
        data-story-col-flow="true"
        lang={isIndicContent ? 'te' : 'en'}
        className="overflow-hidden w-full h-full"
        style={{
          position: 'absolute',
          inset: 0,
          columnCount: secondColCount,
          columnGap: `${gapPx}px`,
          columnRule: 'none',
          columnFill: 'auto',
          textAlign: 'justify',
          textAlignLast: 'left',
          textJustify: 'inter-word',
          wordSpacing: '0.01em',
          hyphens: 'manual',
          WebkitHyphens: 'manual',
          paddingBottom: pinnedBadge ? '18px' : '3px',
        }}
      >
        {flushLeftPhotoMode && !isPhotoRight && datelineElement}
        {flushLeftPhotoMode && !isPhotoRight && leadingElements}
        <span ref={secondTextSpanRef} data-two-zone-second="true" data-story-text-span="true">
          {flushLeftPhotoMode && !isPhotoRight ? hyphenatedSentences.join(' ') : hyphenatedSentences.slice(3).join(' ')}
        </span>
        {trailingElements}
        <span ref={secondEndMarkerRef} className="inline-block w-0 h-0 overflow-hidden" />
      </div>
    </div>
  );

  const photoColumnGroup = (
    <div
      ref={photoGroupRef}
      data-photo-zone="true"
      className="shrink-0 flex flex-col overflow-hidden h-full"
      style={{ width: photoGroupWidthCss }}
    >
      <div className={flushLeftPhotoMode && !isPhotoRight ? 'flex-1 min-h-0 flex flex-col justify-start' : 'shrink-0 mb-1.5'}>
        {photoHeaderElements}
      </div>
      {!(flushLeftPhotoMode && !isPhotoRight) && (isPhotoRight ? secondColFlow : firstColFlow)}
    </div>
  );

  const sideColumnGroup = (
    <div
      className="shrink-0 flex flex-col overflow-hidden h-full"
      style={{ width: sideGroupWidthCss }}
    >
      {isPhotoRight ? firstColFlow : secondColFlow}
    </div>
  );

  return (
    <div
      className="text-slate-950 font-normal mt-0.5 flex-1 min-h-0 overflow-hidden flex flex-row items-stretch relative w-full"
      style={{
        fontFamily,
        fontSize: `${baseFontSizePx}px`,
        lineHeight: String(baseLineHeight),
        textAlign: 'justify',
        textJustify: 'inter-word',
        fontWeight: 400,
        fontSynthesis: 'none',
      }}
    >
      {isPhotoRight ? sideColumnGroup : photoColumnGroup}
      {/* Clean whitespace gutter between photo and text columns inside a story box (no vertical line) */}
      <div className="shrink-0 h-full" style={{ width: `${gapPx}px` }} />
      {isPhotoRight ? photoColumnGroup : sideColumnGroup}
      {pinnedBadge}
    </div>
  );
};

export const PageDesignerPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();
  const { can } = usePermission();

  // Active Edition, Brand & Template State derived dynamically from Paper Settings
  const [brandsList, setBrandsList] = useState<NewspaperBrand[]>(() => {
    const list = brandManagementService.getBrands();
    return list.length > 0 ? list : MOCK_BRANDS;
  });
  const [selectedBrand, setSelectedBrand] = useState<NewspaperBrand>(() => {
    const active = brandManagementService.getActiveBrand();
    return active || TELUGU_NEWSPAPER_BRAND || MOCK_BRANDS[0];
  });
  const [selectedTemplate, setSelectedTemplate] = useState<NewspaperTemplate>(() => {
    const active = brandManagementService.getActiveBrand() || TELUGU_NEWSPAPER_BRAND || MOCK_BRANDS[0];
    return GridCalculationService.getTemplateForBrand(active);
  });
  const [edition, setEdition] = useState<NewspaperEdition>(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const active = brandManagementService.getActiveBrand() || TELUGU_NEWSPAPER_BRAND || MOCK_BRANDS[0];
    const savedId = readLocalString('newspress_active_edition_id_v1', '');
    const openingFromArchive = readLocalString('newspress_autopdf_on_open_v1', '') === '1';

    if (savedId) {
      const found = EditionPersistenceService.getAllEditions().find((e) => e.editionId === savedId);
      const foundDate = found?.editionDate || found?.publicationDate;
      if (found && (openingFromArchive || foundDate === todayIso || savedId === `ed-${active.brandId}-${todayIso}`)) {
        return found;
      }
    }

    const isTe = (active.language || 'en').toLowerCase().slice(0, 2) === 'te' || Boolean(active.name?.includes('తెలుగు'));
    const baseEdition = isTe ? TELUGU_NEWSPAPER_EDITION : MOCK_CURRENT_EDITION;
    return {
      ...baseEdition,
      editionId: `ed-${active.brandId}-${todayIso}`,
      brandId: active.brandId,
      brandName: active.name,
      editionDate: todayIso,
      publicationDate: todayIso,
      editionType: active.frequency || 'daily',
      pageCount: active.pageCount || 4,
      totalPages: active.pageCount || 4,
    };
  });

  // Multi-page layout state (never allow 0-page empty state)
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);
  const [pages, setPages] = useState<NewspaperPage[]>(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const active = brandManagementService.getActiveBrand() || TELUGU_NEWSPAPER_BRAND || MOCK_BRANDS[0];
    const savedId = readLocalString('newspress_active_edition_id_v1', '');
    const openingFromArchive = readLocalString('newspress_autopdf_on_open_v1', '') === '1';

    if (savedId && (openingFromArchive || savedId === `ed-${active.brandId}-${todayIso}`)) {
      const savedPages = EditionPersistenceService.getPagesForEdition(savedId);
      if (savedPages && savedPages.length > 0 && savedPages.some((p) => (p.blocks?.length || 0) > 0)) {
        return savedPages;
      }
    }
    return [];
  });
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [designerNotice, setDesignerNotice] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());
  const [proxiedImageUrls, setProxiedImageUrls] = useState<Set<string>>(() => new Set());
  const markImageFailed = useCallback((url?: string) => {
    if (!url) return;
    setFailedImageUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);
  const handleDesignerImageError = useCallback((url?: string) => {
    if (!url) return;
    setProxiedImageUrls((prev) => {
      if (prev.has(url)) {
        markImageFailed(url);
        return prev;
      }
      const proxy = getWireImageProxyUrl(url);
      if (!proxy || proxy === url) {
        markImageFailed(url);
        return prev;
      }
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, [markImageFailed]);


  // Compute Active Grid (Must be declared before zoom and layout hooks)
  const grid: PageGrid = useMemo(() => {
    return GridCalculationService.calculatePageGrid(selectedTemplate);
  }, [selectedTemplate]);

  // Scroll ref to ensure page view always starts at top on page switch
  const canvasScrollRef = React.useRef<HTMLDivElement>(null);
  const interactiveSheetRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (canvasScrollRef.current) {
      canvasScrollRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [currentPageIndex]);

  // ARCHITECTURAL RULE / NOTE (DO NOT REMOVE OR REVERT IN FUTURE UPDATES):
  // 1. The sub-header must strictly contain ONLY:
  //    - Newspaper Brand dropdown (patrika peru)
  //    - Date (publication date)
  //    - Page Switcher (1/4)
  //    - Single "Download PDF" button (prints exact configured paper size)
  // 2. DO NOT restore "ముఖ్యాంశాలు (Front Page)" or section badges in the sub-header.
  // 3. DO NOT restore manual zoom buttons, presets (Fit, 55%, 75%, 100%), or +/- buttons.
  //    Canvas sizing is 100% automated & responsive based on available viewport space.
  // 4. DO NOT restore "Auto Layout" or "Saved" buttons in the sub-header.
  // 5. DO NOT restore separate dual download buttons. Keep only the single "Download PDF" button.

  // Editor Viewport & 100% Width Canvas Sizing
  // The canvas fills 100% of available container width, with proportional height enabling natural vertical scrolling.
  const [zoomLevel, setZoomLevel] = useState<number>(0.75);
  const [isManualZoom, setIsManualZoom] = useState<boolean>(false);

  const handleZoomIn = () => {
    setIsManualZoom(true);
    setZoomLevel((z) => Math.min(2.5, Number((z + 0.2).toFixed(2))));
  };

  const handleZoomOut = () => {
    setIsManualZoom(true);
    setZoomLevel((z) => Math.max(0.2, Number((z - 0.2).toFixed(2))));
  };

  const handleZoomFit = () => {
    setIsManualZoom(false);
    const container = canvasScrollRef.current;
    if (container && grid.pageWidth > 0) {
      const padding = 24;
      const availW = Math.max(240, container.clientWidth - padding);
      const scaleW = availW / grid.pageWidth;
      setZoomLevel(Math.max(0.25, Math.min(Number(scaleW.toFixed(3)), 3.0)));
    }
  };

  // Automated 100% Width Responsive Canvas Fitting:
  // Automatically scales the newspaper canvas to fill 100% of the available width.
  // Users scroll vertically (up and down) to view the entire authentic newspaper page.
  useEffect(() => {
    const container = canvasScrollRef.current;
    if (!container) return;

    const updateFit = () => {
      if (isManualZoom) return;
      const padding = 24;
      const availW = Math.max(240, container.clientWidth - padding);

      if (grid.pageWidth > 0) {
        const scaleW = availW / grid.pageWidth;
        const clampedScale = Math.max(0.25, Math.min(Number(scaleW.toFixed(3)), 3.0));
        setZoomLevel(clampedScale);
      }
    };

    updateFit();

    const observer = new ResizeObserver(() => {
      updateFit();
    });
    observer.observe(container);

    window.addEventListener('resize', updateFit);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateFit);
    };
  }, [grid.pageWidth, isManualZoom]);

  // Synchronize exact planned coordinates so blocks NEVER overlap or drift when switching pages
  useLayoutEffect(() => {
    const sheetEl = interactiveSheetRef.current;
    if (!sheetEl) return;
    const blockEls = Array.from(
      sheetEl.querySelectorAll('[data-story-block-root="true"]')
    ) as HTMLElement[];
    for (const el of blockEls) {
      if (el.dataset.safeExpanded === 'true') continue;
      const py = parseFloat(el.dataset.plannedY || '0');
      const ph = parseFloat(el.dataset.plannedH || '0');
      if (py > 0) el.style.top = `${py}px`;
      if (ph > 0) el.style.height = `${ph}px`;
    }
  }, [currentPageIndex, pages, selectedBrand.brandId, failedImageUrls]);

  const [showGridLines, setShowGridLines] = useState<boolean>(true);
  const [showGuides, setShowGuides] = useState<boolean>(true);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [lastSavedTime, setLastSavedTime] = useState<string>('Just now');
  const [activeTab, setActiveTab] = useState<'content' | 'inspector' | 'diagnostics' | 'revisions'>('inspector');
  const [storySearchQuery, setStorySearchQuery] = useState<string>('');
  const [storyCategoryFilter, setStoryCategoryFilter] = useState<string>('all');
  const [imageAspectMap, setImageAspectMap] = useState<Record<string, number>>({});
  const [imageAnalysisMap, setImageAnalysisMap] = useState<Record<string, FaceSafeImageAnalysis>>({});
  const handleDesignerImageLoad = useCallback((url: string | undefined, imgEl: HTMLImageElement) => {
    if (!url || !imgEl) return;
    const nw = imgEl.naturalWidth;
    const nh = imgEl.naturalHeight;
    if (nw > 16 && nh > 16) {
      const ratio = Number((nw / nh).toFixed(3));
      setImageAspectMap((prev) => (prev[url] ? prev : { ...prev, [url]: ratio }));
      void analyzeImageFaceSafe(imgEl).then((analysis) => {
        setImageAnalysisMap((prev) => (prev[url] ? prev : { ...prev, [url]: analysis }));
      });
    }
  }, []);
  const [serverPdfState, setServerPdfState] = useState<{
    viewPdf: boolean;
    url: string | null;
    sizeKb: number;
    cached: boolean;
  }>({ viewPdf: false, url: null, sizeKb: 0, cached: false });
  const [layoutPrepState, setLayoutPrepState] = useState<{
    active: boolean;
    progress: number;
    stage: string;
  }>({ active: false, progress: 100, stage: '' });

  // History for Undo/Redo
  const [history, setHistory] = useState<NewspaperPage[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // Dialogs & Notifications
  const [showFinalizeDialog, setShowFinalizeDialog] = useState<boolean>(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [finalizeSuccess, setFinalizeSuccess] = useState<boolean>(false);
  const [revisionsList, setRevisionsList] = useState<any[]>([]);
  const [preflightSummary, setPreflightSummary] = useState<PreflightCheckResult | null>(null);
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState<boolean>(false);
  const [showCorrectionModal, setShowCorrectionModal] = useState<boolean>(false);
  const [correctionReason, setCorrectionReason] = useState<string>('');
  const [isFinalizing, setIsFinalizing] = useState<boolean>(false);

  // Available candidate news stories (Tier 1: Approved/published owner stories, Tier 2: Purchased marketplace, Tier 3: Free wire fill)
  const [availableStories, setAvailableStories] = useState<NewsArticle[]>(() => {
    const ownLive = newsSubmissionService
      .getArticles()
      .filter(
        (a) =>
          !EditionContentEligibilityService.isArchiveSeedArticle(a) &&
          EditionContentEligibilityService.isApprovedOrPublishedArticle(a) &&
          a.authorType !== 'syndicated' &&
          !a.isMarketplaceSyndicated
      )
      .map((a) => ({
        ...a,
        publicationTier: 1 as const,
        storyOrigin: 'USER_OWNER' as const,
      }));
    if (ownLive.length >= 12) return ownLive;
    const archiveFallback = MOCK_NEWS_ARTICLES.map((a) => ({
      ...a,
      publicationTier: 3 as const,
      storyOrigin: 'FREE_APP_NEWS' as const,
    }));
    return [...ownLive, ...archiveFallback];
  });
  const [licenses, setLicenses] = useState<NewsLicense[]>(() => marketplaceService.getLicenses());
  const [adsSyncTick, setAdsSyncTick] = useState<number>(0);
  const hydratedWireIdsRef = useRef<Set<string>>(new Set());

  const buildMandatoryOverflowNotice = useCallback(
    (summary: ReturnType<typeof PagePlanningEngine.planEditionLayout>['summary'] | undefined, pageCount: number): string | null => {
      const unplacedMandatory = summary?.unplacedMandatoryCount || 0;
      if (unplacedMandatory <= 0) return null;
      return `${unplacedMandatory} approved user or purchased marketplace ${
        unplacedMandatory === 1 ? 'story' : 'stories'
      } could not fit inside ${pageCount} pages. Increase page count or condense copy to publish all mandatory stories.`;
    },
    []
  );

  // Purge stale browser localStorage caches so old layouts/stories/ads never interfere with live Firestore data
  useEffect(() => {
    try {
      const purgeFlag = 'newspress_cache_purged_v20261129_zclip9';
      if (typeof window !== 'undefined' && window.localStorage && !window.localStorage.getItem(purgeFlag)) {
        const keysToRemove: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (!k) continue;
          if (
            k.startsWith('newspress_active_edition') ||
            k.startsWith('newspress_edition') ||
            k.startsWith('newspress_page') ||
            k.startsWith('newspress_ad') ||
            k.startsWith('newspress_marketplace')
          ) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => window.localStorage.removeItem(k));
        window.localStorage.setItem(purgeFlag, '1');
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const getLocalIsoDate = (d: Date = new Date()): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const selectFreshStoriesForEdition = useCallback(
    (pool: NewsArticle[], brand: NewspaperBrand, targetEdition: NewspaperEdition): NewsArticle[] => {
      const freq = brand.frequency || 'daily';
      const refDate = EditionContentEligibilityService.resolveEditionReferenceDate(targetEdition);
      const targetPagesCount = Math.max(1, targetEdition.pageCount || brand.pageCount || 4);
      const minTargetCount = targetPagesCount * 10;

      const brandLang = (brand.language || 'en').toLowerCase().slice(0, 2);
      const isMixed = brandLang === 'mixed';
      const isTe = brandLang === 'te' || Boolean(brand.name?.includes('తెలుగు')) || Boolean(brand.name?.includes('ఆంధ్ర'));
      const isHi = brandLang === 'hi';

      const filterByLang = (list: NewsArticle[]) =>
        isMixed
          ? list
          : list.filter((s) => {
              const txt = `${s.headline || ''} ${s.bodyContent || ''} ${s.leadParagraph || ''}`;
              if (isTe) return /[\u0C00-\u0C7F]/.test(txt);
              if (isHi) return /[\u0900-\u097F]/.test(txt);
              return !/[\u0C00-\u0C7F\u0900-\u097F\u0B80-\u0BFF\u0C80-\u0CFF\u0D00-\u0D7F]/.test(txt);
            });

      // Partition into strict 3 tiers:
      // Tier 1 (USER_OWNER) and Tier 2 (MARKETPLACE_PURCHASED) are NEVER dropped by freshness window or language filter.
      // Tier 3 (FREE_APP_NEWS) fills all remaining space strictly ranked by score.
      const tier1Stories: NewsArticle[] = [];
      const tier2Stories: NewsArticle[] = [];
      const tier3Raw: NewsArticle[] = [];

      for (const s of pool) {
        const { publicationTier, storyOrigin } = EditionContentEligibilityService.classifyStoryTier(
          s,
          targetEdition.tenantId
        );
        const tagged: NewsArticle =
          s.publicationTier === publicationTier && s.storyOrigin === storyOrigin
            ? s
            : { ...s, publicationTier, storyOrigin };
        if (publicationTier === 1) {
          tier1Stories.push(tagged);
        } else if (publicationTier === 2) {
          tier2Stories.push(tagged);
        } else {
          tier3Raw.push(tagged);
        }
      }

      const sortMandatory = (list: NewsArticle[]) =>
        [...list].sort((a, b) => {
          const scoreDiff =
            EditionContentEligibilityService.computeFreeNewsScore(b) -
            EditionContentEligibilityService.computeFreeNewsScore(a);
          const timeDiff =
            EditionContentEligibilityService.getArticleTimestampMs(b) -
            EditionContentEligibilityService.getArticleTimestampMs(a);
          if (Boolean(b.isBreaking) !== Boolean(a.isBreaking)) return b.isBreaking ? 1 : -1;
          if (scoreDiff !== 0) return scoreDiff;
          return timeDiff;
        });

      const langTier3 = filterByLang(tier3Raw);
      const activeTier3Pool = langTier3.length > 0 ? langTier3 : tier3Raw;
      const freshTier3 = EditionContentEligibilityService.selectEditionStoriesWithFreshnessFallback(
        activeTier3Pool,
        freq,
        refDate,
        minTargetCount
      );
      const tier3Pool = freshTier3.length > 0 ? freshTier3 : activeTier3Pool;
      const sortedTier3 = [...tier3Pool].sort((a, b) => {
        const aRecent = EditionContentEligibilityService.isWithinLast24Hours(a, refDate) ? 1 : 0;
        const bRecent = EditionContentEligibilityService.isWithinLast24Hours(b, refDate) ? 1 : 0;
        if (bRecent !== aRecent) return bRecent - aRecent;
        const diff =
          EditionContentEligibilityService.computeFreeNewsScore(b) -
          EditionContentEligibilityService.computeFreeNewsScore(a);
        if (diff !== 0) return diff;
        return (
          EditionContentEligibilityService.getArticleTimestampMs(b) -
          EditionContentEligibilityService.getArticleTimestampMs(a)
        );
      });

      const seenIds = new Set<string>();
      const combined: NewsArticle[] = [];
      for (const s of [...sortMandatory(tier1Stories), ...sortMandatory(tier2Stories), ...sortedTier3]) {
        if (!seenIds.has(s.articleId)) {
          seenIds.add(s.articleId);
          combined.push(s);
        }
      }
      return combined;
    },
    []
  );

  const frequencyFilteredStories = useMemo(() => {
    return selectFreshStoriesForEdition(availableStories, selectedBrand, edition);
  }, [availableStories, selectedBrand, edition, selectFreshStoriesForEdition]);

  const editionFrequencyLabel = useMemo(() => {
    const refDate = EditionContentEligibilityService.resolveEditionReferenceDate(edition);
    return EditionContentEligibilityService.getFrequencyDateWindow(selectedBrand.frequency || 'daily', refDate).label;
  }, [selectedBrand.frequency, edition]);

  const editionIsoDateValue = useMemo(() => {
    return getLocalIsoDate(EditionContentEligibilityService.resolveEditionReferenceDate(edition));
  }, [edition]);

  const collectEditionAdvertisements = useCallback(
    (
      targetEdition: NewspaperEdition,
      targetTemplate: NewspaperTemplate,
      currentPages: NewspaperPage[]
    ): AdvertisementPlacement[] => {
      const targetGrid = GridCalculationService.calculatePageGrid(targetTemplate);
      const totalPages = Math.max(1, targetEdition.pageCount || currentPages.length || 4);
      const collected: AdvertisementPlacement[] = [];
      const seenKeys = new Set<string>();

      const pushUnique = (ad: AdvertisementPlacement) => {
        const key = `${ad.pageId}::${ad.placementId || ad.sponsorLabel}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        collected.push(ad);
      };

      // 1. Preserve any ads already placed on the current pages
      for (const p of currentPages) {
        for (const ad of p.adPlacements || []) {
          pushUnique({
            ...ad,
            editionId: targetEdition.editionId,
          });
        }
      }

      // 2. Include active reservations from EditionAdvertisementService (edition-specific + tenant-wide)
      const editionReservations = EditionAdvertisementService.getAdvertisementsForEdition(targetEdition.editionId);
      const tenantReservations = EditionAdvertisementService.getAdvertisementsForTenant(
        currentTenant?.tenantId || targetEdition.tenantId
      );
      const allReservations = [...editionReservations, ...tenantReservations];
      const seenResIds = new Set<string>();

      for (const res of allReservations) {
        if (!res || res.status === 'CANCELLED' || seenResIds.has(res.reservationId)) continue;
        seenResIds.add(res.reservationId);

        const targetPNum = Math.max(1, Math.min(totalPages, res.pageNumber || 1));
        const matchedPage = currentPages.find((p) => p.pageNumber === targetPNum);
        const pageId = matchedPage?.pageId || `page-${targetEdition.editionId}-${targetPNum}`;

        // Skip if already present from currentPages
        if (collected.some((a) => a.pageId === pageId && a.placementId.includes(res.advertisementId))) {
          continue;
        }

        if (res.sizePreset && res.sizePreset !== 'custom') {
          const geom = AdvertisementLayoutAdapter.calculateAdPlacement(
            targetGrid,
            {
              advertisementId: res.advertisementId,
              sponsorName: res.sponsorName,
              imageUrl: res.imageUrl,
              targetPage: targetPNum,
              sizePreset: res.sizePreset,
            },
            totalPages
          );
          pushUnique({
            ...geom.placement,
            editionId: targetEdition.editionId,
            pageId,
          });
        } else {
          pushUnique({
            placementId: `ad-${res.reservationId}`,
            editionId: targetEdition.editionId,
            pageId,
            tenantId: targetEdition.tenantId,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            columnStart: res.dimensions?.columnStart || 1,
            columnSpan: res.dimensions?.columnSpan || Math.min(2, targetGrid.columnCount),
            rowStart: res.dimensions?.rowStart || 28,
            rowSpan: res.dimensions?.rowSpan || 10,
            sponsorLabel: res.sponsorName || 'Commercial Sponsor',
            imageUrl: res.imageUrl,
            isLocked: true,
            priority: res.priority || 1,
          });
        }
      }

      // 3. Include template default advertisement zones if not already covered
      if (collected.length === 0) {
        const brandLangAd = (selectedBrand.language || 'en').toLowerCase().slice(0, 2);
        const isTeluguAdBrand =
          brandLangAd === 'te' ||
          Boolean(selectedBrand.name?.includes('తెలుగు')) ||
          Boolean(selectedBrand.name?.includes('ఆంధ్ర'));

        (targetTemplate.advertisementZones || []).forEach((z, idx) => {
          const rawSponsor = z.sponsor || 'Official Sponsor';
          const safeSponsor =
            !isTeluguAdBrand && /[\u0C00-\u0C7F]/.test(rawSponsor)
              ? 'Manepally Jewellers & Bullion'
              : rawSponsor;
          pushUnique({
            placementId: `ad-pl-${idx}`,
            editionId: targetEdition.editionId,
            pageId: `page-${targetEdition.editionId}-1`,
            tenantId: targetEdition.tenantId,
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            columnStart: z.columnStart,
            columnSpan: z.columnSpan,
            rowStart: z.rowStart,
            rowSpan: z.rowSpan,
            sponsorLabel: safeSponsor,
            isLocked: true,
            priority: 1,
          });
        });
      }

      // Normalize any legacy cached Telugu sponsor labels when running a non-Telugu edition
      const brandLangFinal = (selectedBrand.language || 'en').toLowerCase().slice(0, 2);
      const isTeluguFinal =
        brandLangFinal === 'te' ||
        Boolean(selectedBrand.name?.includes('తెలుగు')) ||
        Boolean(selectedBrand.name?.includes('ఆంధ్ర'));
      if (!isTeluguFinal) {
        for (const ad of collected) {
          if (ad.sponsorLabel && /[\u0C00-\u0C7F]/.test(ad.sponsorLabel)) {
            ad.sponsorLabel = 'Manepally Jewellers & Bullion';
          }
        }
      }

      return collected;
    },
    [currentTenant?.tenantId]
  );

  useEffect(() => {
    const tenantId = currentTenant?.tenantId;
    if (!tenantId) return;

    void EditorialFillerService.syncFromFirestore();
    void EditionAdvertisementService.syncFromFirestore(tenantId).then(() => {
      setAdsSyncTick((t) => t + 1);
    });

    const cleanText = (txt?: string) =>
      (txt || '')
        .replace(/\[Full Syndicated Wire Dispatch:[\s\S]*?\]/gi, '')
        .replace(/Authorized for publication under[\s\S]*?terms\.?/gi, '')
        .trim();

    const cleanWireByline = (raw?: string) => {
      const cleaned = (raw || '').replace(/\s*\([^)]*wire[^)]*\)/gi, '').trim();
      if (!cleaned || /ap7am|wire\s*desk|syndicat|newspress_syndication_wire|news bureau|rss|feed/i.test(cleaned)) {
        return 'Alfa News Service';
      }
      return cleaned;
    };

    const syncStoriesForDesigner = () => {
      // Tier 1: Approved and published user/paper-owner newsroom stories (never archive stubs or drafts/rejected)
      const tier1UserStories: NewsArticle[] = newsSubmissionService
        .getArticles(tenantId)
        .filter(
          (a) =>
            !EditionContentEligibilityService.isArchiveSeedArticle(a) &&
            EditionContentEligibilityService.isApprovedOrPublishedArticle(a) &&
            a.authorType !== 'syndicated' &&
            !a.isMarketplaceSyndicated
        )
        .map((a) => ({
          ...a,
          publicationTier: 1 as const,
          storyOrigin: 'USER_OWNER' as const,
        }));

      // Tier 2: Active print-eligible purchased marketplace stories for this tenant
      const tenantLicenses = marketplaceService.getLicenses(tenantId);
      setLicenses(tenantLicenses);
      const tier2PurchasedStories: NewsArticle[] = [];
      const seenTier2Ids = new Set<string>();
      for (const lic of tenantLicenses) {
        const isNotExpired = !lic.expiresAt || Date.parse(lic.expiresAt) >= Date.now();
        if (
          lic.buyerTenantId === tenantId &&
          lic.status === 'ACTIVE' &&
          lic.type !== 'DIGITAL_ONLY' &&
          isNotExpired
        ) {
          const adapted = marketplaceContentWorkspaceService.adaptToNewsroomStory({
            licenseId: lic.licenseId,
            tenantId,
            userId: user?.uid || 'user-editor',
          });
          if (adapted.articleId && adapted.headline && !seenTier2Ids.has(adapted.articleId)) {
            seenTier2Ids.add(adapted.articleId);
            const cleanLead = cleanText(adapted.leadParagraph);
            const cleanBody = cleanText(adapted.bodyContent) || cleanLead;
            const imgUrl = adapted.coverImageUrl || adapted.heroImageUrl || adapted.imageUrl;

            tier2PurchasedStories.push({
              articleId: adapted.articleId,
              tenantId,
              headline: adapted.headline,
              slug: adapted.articleId,
              summary: cleanLead || adapted.headline,
              leadParagraph: cleanLead,
              bodyContent: cleanBody,
              authorId: lic.sellerReporterId || 'wire',
              byline: cleanWireByline(adapted.byline),
              authorType: 'syndicated',
              publicationTier: 2,
              storyOrigin: 'MARKETPLACE_PURCHASED',
              category: adapted.category || 'General',
              district: adapted.district || 'Regional',
              coverImageUrl: imgUrl,
              heroImageUrl: imgUrl,
              imageUrl: imgUrl,
              imageCaption: adapted.imageCaption,
              hasPhotography: Boolean(imgUrl),
              editorialStatus: 'approved',
              originalityVerdict: 'verified_original',
              originalityStatus: 'VERIFIED_ORIGINAL',
              wordCount: cleanBody.split(/\s+/).filter(Boolean).length || 300,
              tags: [adapted.category || 'Syndicated'],
              isMarketplaceListed: false,
              isMarketplaceEligible: false,
              publishedAt: lic.grantedAt,
              createdAt: adapted.createdAt || lic.grantedAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }

      // Tier 3: Free app/wire news — ALWAYS kept available to fill remaining empty space strictly by score
      const mandatoryStories = [...tier1UserStories, ...tier2PurchasedStories];
      const existingHeadlines = new Set(
        mandatoryStories.map((s) => (s.headline || '').trim().toLowerCase())
      );
      const existingRawNewsIds = new Set(
        mandatoryStories.map((s) => s.articleId.replace(/^syndicated_/, ''))
      );

      const freeWireListings = marketplaceService
        .getListings({ status: 'ACTIVE' })
        .filter(
          (l) =>
            l.sourceType === 'WIRE_FEED' ||
            l.price === 0 ||
            Boolean(l.includedInSubscription)
        )
        .sort((a, b) => {
          const scoreA = (a.newsScore ?? 50) * 10 + (a.publicInterestScore ?? 50) * 4;
          const scoreB = (b.newsScore ?? 50) * 10 + (b.publicInterestScore ?? 50) * 4;
          if (scoreB !== scoreA) return scoreB - scoreA;
          return Date.parse(b.publishedAt || '') - Date.parse(a.publishedAt || '');
        });

      const targetBrandLang = (selectedBrand.language || 'en').toLowerCase().slice(0, 2);
      const allowMixedLang = targetBrandLang === 'mixed';
      const isTeluguBrand =
        targetBrandLang === 'te' ||
        Boolean(selectedBrand.name?.includes('తెలుగు')) ||
        Boolean(selectedBrand.name?.includes('ఆంధ్ర'));

      const freeWireArticles: NewsArticle[] = freeWireListings
        .filter(
          (l) =>
            !existingRawNewsIds.has(l.newsId) &&
            !existingHeadlines.has((l.title || '').trim().toLowerCase())
        )
        .map((l) => {
          const cached = marketplaceService.getWireArticle(l.newsId);
          const lead = cleanText(cached?.leadParagraph || (l as any).leadParagraph || l.shortDescription || l.title);
          const body = cleanText(cached?.bodyContent || (l as any).bodyContent || cached?.leadParagraph || (l as any).leadParagraph || l.shortDescription || l.title);
          const imgUrl = cached?.coverImageUrl || cached?.heroImageUrl || cached?.imageUrl || l.featuredImageUrl;

          return {
            articleId: `free_wire_${l.newsId}`,
            tenantId,
            headline: cached?.headline || l.title,
            slug: `free_wire_${l.newsId}`,
            summary: lead,
            leadParagraph: lead,
            bodyContent: body,
            authorId: l.reporterId || 'wire',
            byline: cleanWireByline(cached?.byline || l.reporterByline || l.reporterName),
            authorType: 'syndicated',
            publicationTier: 3,
            storyOrigin: 'FREE_APP_NEWS',
            sourceType: 'WIRE_FEED',
            category: cached?.category || l.category || 'General',
            district: cached?.district || l.district || 'Regional',
            coverImageUrl: imgUrl,
            heroImageUrl: imgUrl,
            imageUrl: imgUrl,
            imageCaption: cached?.imageCaption || l.imageCaption,
            hasPhotography: Boolean(imgUrl),
            editorialStatus: 'approved',
            originalityVerdict: 'verified_original',
            originalityStatus: 'VERIFIED_ORIGINAL',
            wordCount: body.split(/\s+/).filter(Boolean).length || l.wordCount || 300,
            tags: [l.category || 'Wire', ...((cached?.editorialTags || l.editorialTags || []) as string[])],
            newsScore: cached?.newsScore ?? l.newsScore,
            publicInterestScore: cached?.publicInterestScore ?? l.publicInterestScore,
            editorialStance: cached?.editorialStance ?? l.editorialStance,
            politicalParty: cached?.politicalParty ?? l.politicalParty,
            targetPageHint: cached?.targetPageHint ?? l.targetPageHint,
            editorialTags: cached?.editorialTags ?? l.editorialTags,
            isBreaking: cached?.isBreaking ?? (typeof (cached?.newsScore ?? l.newsScore) === 'number' ? (cached?.newsScore ?? l.newsScore)! >= 85 : false),
            isMarketplaceListed: false,
            isMarketplaceEligible: false,
            publishedAt: l.publishedAt || new Date().toISOString(),
            createdAt: l.publishedAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
        });

      const langMatchedWire = allowMixedLang
        ? freeWireArticles
        : freeWireArticles.filter((art) => {
            const txt = `${art.headline || ''} ${art.bodyContent || ''} ${art.leadParagraph || ''}`;
            const hasIndic = /[\u0C00-\u0C7F\u0900-\u097F\u0B80-\u0BFF\u0C80-\u0CFF\u0D00-\u0D7F]/.test(txt);
            if (isTeluguBrand) return /[\u0C00-\u0C7F]/.test(txt);
            if (targetBrandLang === 'hi') return /[\u0900-\u097F]/.test(txt);
            return !hasIndic;
          });

      const finalWirePool = (langMatchedWire.length > 0 ? langMatchedWire : freeWireArticles).sort(
        (a, b) =>
          EditionContentEligibilityService.computeFreeNewsScore(b) -
          EditionContentEligibilityService.computeFreeNewsScore(a)
      );

      const enrichedPool: NewsArticle[] = [...mandatoryStories, ...finalWirePool];

      // Only append static archive filler as Tier 3 when total story supply is small (< 24)
      if (enrichedPool.length < 24 && targetBrandLang !== 'hi') {
        const usedTitles = new Set(enrichedPool.map((s) => (s.headline || '').trim().toLowerCase()));
        const archiveSource = isTeluguBrand ? TELUGU_NEWS_ARTICLES_100 : MOCK_NEWS_ARTICLES;
        for (const mockArt of archiveSource) {
          if (!usedTitles.has((mockArt.headline || '').trim().toLowerCase())) {
            enrichedPool.push({
              ...mockArt,
              publicationTier: 3,
              storyOrigin: 'FREE_APP_NEWS',
            });
          }
        }
      }

      if (enrichedPool.length > 0) {
        const metricsGrid = GridCalculationService.calculatePageGrid(selectedTemplate);
        for (const st of enrichedPool) {
          if (!st.layoutMetrics) {
            st.layoutMetrics = PagePlanningEngine.computeStoryLayoutMetrics(st, metricsGrid);
            if (
              db &&
              st.articleId &&
              !EditionContentEligibilityService.isArchiveSeedArticle(st)
            ) {
              try {
                const fsId = st.articleId.replace(/^(free_wire_|syndicated_)/, '');
                const cleanMetrics = JSON.parse(JSON.stringify(st.layoutMetrics));
                setDoc(doc(db, 'news', fsId), { layoutMetrics: cleanMetrics }, { merge: true }).catch(() => {});
              } catch {
                // Ignore non-fatal Firestore metric backfill errors
              }
            }
          }
        }
      }

      // Hydrate full rewritten article body from Firestore /news/{newsId}
      const prioritizedNewsIds = new Set(
        finalWirePool.map((art) => art.articleId.replace(/^free_wire_/, ''))
      );
      const needsBodyHydration = (l: any) =>
        Boolean(l.newsId) &&
        !marketplaceService.getWireArticle(l.newsId) &&
        (!l.bodyContent || String(l.bodyContent).trim().length < 260);
      const uncachedWire = [
        ...freeWireListings.filter(
          (l) => prioritizedNewsIds.has(l.newsId) && needsBodyHydration(l)
        ),
        ...freeWireListings.filter(
          (l) => !prioritizedNewsIds.has(l.newsId) && needsBodyHydration(l)
        ),
      ];

      const needsPrioritizedHydration =
        Boolean(user?.uid) &&
        uncachedWire.some((l) => l.newsId && prioritizedNewsIds.has(l.newsId));

      if (user?.uid && uncachedWire.length > 0 && !hydratedWireIdsRef.current.has('__batch_running')) {
        const toFetch = uncachedWire.filter((l) => !hydratedWireIdsRef.current.has(l.newsId)).slice(0, 400);
        if (toFetch.length > 0) {
          hydratedWireIdsRef.current.add('__batch_running');
          Promise.all(
            toFetch.map(async (l) => {
              try {
                const full = await wireFeedService.fetchArticleFromFirestore(l.newsId);
                if (full && (full.bodyContent || full.leadParagraph)) {
                  hydratedWireIdsRef.current.add(l.newsId);
                  marketplaceService.cacheWireArticle(full);
                  return true;
                }
              } catch {
                // Offline fallback uses listing shortDescription safely
              }
              return false;
            })
          )
            .then((results) => {
              hydratedWireIdsRef.current.delete('__batch_running');
              if (results.some(Boolean)) {
                syncStoriesForDesigner();
              } else if (enrichedPool.length > 0) {
                setAvailableStories(enrichedPool);
              }
            })
            .catch(() => {
              hydratedWireIdsRef.current.delete('__batch_running');
              if (enrichedPool.length > 0) {
                setAvailableStories(enrichedPool);
              }
            });

          if (needsPrioritizedHydration && mandatoryStories.length === 0) {
            return;
          }
        }
      }

      if (enrichedPool.length > 0) {
        setAvailableStories(enrichedPool);
      }
    };

    syncStoriesForDesigner();

    if (user?.uid) {
      void newsSubmissionService.syncTenantArticlesFromFirestore(tenantId).then((loadedCount) => {
        if (loadedCount > 0) {
          syncStoriesForDesigner();
        }
      });
    }

    const unsubscribe = wireFeedService.subscribeLiveWireListings((liveListings) => {
      if (liveListings.length > 0) {
        marketplaceService.upsertLiveWireListings(liveListings);
        syncStoriesForDesigner();
      }
    });

    return () => unsubscribe();
  }, [currentTenant?.tenantId, user?.uid, selectedBrand.brandId, selectedBrand.language, selectedBrand.frequency, selectedBrand.pageCount, edition.editionDate, edition.publicationDate]);

  // Automatically re-plan today's layout whenever mandatory Tier 1/2 stories arrive,
  // tier ordering is stale, or open capacity exists for score-ranked Tier 3 free news.
  useEffect(() => {
    if (isDirty || frequencyFilteredStories.length === 0) return;

    const placedBlocks = pages.flatMap((p) => p.blocks || []);
    const placedIds = new Set(placedBlocks.map((b) => b.newsId).filter(Boolean));
    const hasUnplacedMandatoryStories = frequencyFilteredStories.some(
      (s) => (s.publicationTier === 1 || s.publicationTier === 2) && !placedIds.has(s.articleId)
    );
    const hasPlacedTier3 = placedBlocks.some((b) => (b.priority?.publicationTier ?? 3) === 3);
    const hasTierOrderViolation = hasUnplacedMandatoryStories && hasPlacedTier3;
    const hasMissingTierMetadata = placedBlocks.some((b) => !b.priority?.publicationTier);
    const hasEmptySpaceForFreeFill =
      pages.some((p) => (p.occupiedArea ?? 100) < 72) &&
      frequencyFilteredStories.some((s) => !placedIds.has(s.articleId));
    const hasStaleWireArtifacts = pages.some((p) =>
      (p.blocks || []).some((b) => {
        const txt = `${b.leadParagraph || ''} ${b.bodyContent || ''} ${b.byline || ''}`;
        if (/Full Syndicated Wire Dispatch|Authorized for publication under|newspress_syndication_wire/i.test(txt)) {
          return true;
        }
        const matchedStory = frequencyFilteredStories.find((s) => s.articleId === b.newsId);
        const storyImg = matchedStory?.coverImageUrl || matchedStory?.heroImageUrl || matchedStory?.imageUrl;
        return Boolean(storyImg && !b.imageUrl);
      })
    );
    const hasHydratedLongerBody = pages.some((p) =>
      (p.blocks || []).some((b) => {
        const matchedStory = frequencyFilteredStories.find((s) => s.articleId === b.newsId);
        return Boolean(
          matchedStory &&
            (matchedStory.bodyContent?.length || 0) > (b.bodyContent?.length || 0) + 60
        );
      })
    );
    const hasEmptyPagesDespiteStories =
      (pages[0]?.blocks?.length || 0) === 0 ||
      (frequencyFilteredStories.length >= pages.length && pages.some((p) => (p.blocks?.length || 0) === 0));

    if (
      !hasUnplacedMandatoryStories &&
      !hasTierOrderViolation &&
      !hasMissingTierMetadata &&
      !hasEmptySpaceForFreeFill &&
      !hasStaleWireArtifacts &&
      !hasHydratedLongerBody &&
      !hasEmptyPagesDespiteStories &&
      pages.some((p) => (p.blocks?.length || 0) > 0)
    ) {
      return;
    }

    const syncInput = {
      edition,
      template: selectedTemplate,
      stories: frequencyFilteredStories,
      advertisements: collectEditionAdvertisements(edition, selectedTemplate, pages),
      targetPageCount: selectedBrand.pageCount || pages.length || 4,
      brandName: selectedBrand.name || 'Daily Press Dispatch',
    };
    const updatedPlan = PagePlanningEngine.planEditionLayout(syncInput);

    setPages(updatedPlan.pages);
    setHistory([JSON.parse(JSON.stringify(updatedPlan.pages))]);
    setHistoryIndex(0);
    if (updatedPlan.pages[0]?.blocks?.[0]) {
      setSelectedBlockId(updatedPlan.pages[0].blocks[0].placementId);
    }
    setDesignerNotice(buildMandatoryOverflowNotice(updatedPlan.summary, updatedPlan.pages.length));
    writeLocalString('newspress_active_edition_id_v1', edition.editionId);
    EditionPersistenceService.saveEdition(
      edition,
      updatedPlan.pages,
      user?.uid || 'system',
      `Synced ${frequencyFilteredStories.length} prioritized stories for ${editionIsoDateValue}`
    );
    UserPortalService.recordGeneratedPaper({
      editionId: edition.editionId,
      brandId: selectedBrand.brandId,
      frequency: selectedBrand.frequency || 'daily',
      editionTitle: `${selectedBrand.name} — ${editionIsoDateValue}`,
      editionDate: editionIsoDateValue,
      language: (selectedBrand.language || 'en').toUpperCase(),
      pageCount: updatedPlan.pages.length,
      storyCount: updatedPlan.placements.length,
      isNightPressLocked: false,
    });

    // Refine preview with Live Sequential DTP Typesetting once Telugu fonts & images are ready
    let cancelled = false;
    void composeEditionLiveSequentialDtp(syncInput)
      .then((livePlan) => {
        if (cancelled || !livePlan?.pages?.length) return;
        setPages(livePlan.pages);
        setHistory([JSON.parse(JSON.stringify(livePlan.pages))]);
        setHistoryIndex(0);
        setDesignerNotice(buildMandatoryOverflowNotice(livePlan.summary, livePlan.pages.length));
      })
      .catch(() => {
        // Keep immediate baseline layout if live browser refinement is interrupted
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frequencyFilteredStories, edition.editionId, adsSyncTick]);


  // Push new state to undo/redo history & trigger autosave
  const pushHistoryState = useCallback((newPages: NewspaperPage[]) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      return [...sliced, JSON.parse(JSON.stringify(newPages))];
    });
    setHistoryIndex((prev) => prev + 1);
    setIsDirty(true);
    EditionPersistenceService.scheduleAutosave(edition, newPages, user?.uid || 'user-editor');
  }, [historyIndex, edition, user?.uid]);

  // Brand updates & advertisement placement listeners
  useEffect(() => {
    const handleUpdate = () => {
      const refreshed = brandManagementService.getBrands();
      setBrandsList(refreshed);
      const active = brandManagementService.getActiveBrand();
      if (active) {
        setSelectedBrand(active);
        const nextTemplate = GridCalculationService.getTemplateForBrand(active);
        setSelectedTemplate(nextTemplate);

        // Adapt layout dynamically across any brand, frequency, paper size, language, or column count
        const brandFreq = active.frequency || 'daily';
        if (
          active.paperSize !== 'broadsheet' ||
          (active.defaultColumnCount && active.defaultColumnCount !== 8) ||
          brandFreq !== 'daily' ||
          (active.brandId !== TELUGU_NEWSPAPER_BRAND.brandId && active.brandId !== 'brand-andhra-prabha')
        ) {
          const brandLang = (active.language || 'en').toLowerCase().slice(0, 2);
          const isTe = brandLang === 'te' || Boolean(active.name?.includes('తెలుగు'));
          const combinedPool = availableStories.length > 0 ? availableStories : MOCK_NEWS_ARTICLES;
          const todayIso = getLocalIsoDate();
          const dynamicEdition: NewspaperEdition = {
            ...(isTe ? TELUGU_NEWSPAPER_EDITION : MOCK_CURRENT_EDITION),
            editionId: `ed-${active.brandId}-active`,
            brandId: active.brandId,
            brandName: active.name,
            editionDate: todayIso,
            publicationDate: todayIso,
            editionType: brandFreq,
            pageCount: active.pageCount || 4,
            totalPages: active.pageCount || 4,
          };
          const relevantStories = selectFreshStoriesForEdition(combinedPool, active, dynamicEdition);
          const adaptedPlan = PagePlanningEngine.planEditionLayout({
            edition: dynamicEdition,
            template: nextTemplate,
            stories: relevantStories,
            advertisements: collectEditionAdvertisements(dynamicEdition, nextTemplate, pages),
            targetPageCount: active.pageCount || 4,
          });
          setEdition(dynamicEdition);
          setPages(adaptedPlan.pages);
          pushHistoryState(adaptedPlan.pages);
          setDesignerNotice(buildMandatoryOverflowNotice(adaptedPlan.summary, adaptedPlan.pages.length));
        }
      }
    };

    // Listen for custom commercial advertisement events
    const handleAdPlaced = (e: any) => {
      const { reservation, targetPage, sizePreset } = e.detail;
      const targetPNum = typeof targetPage === 'number' ? targetPage : targetPage === 'front_page' ? 1 : 4;

      const adGeom = e.detail?.adResult || AdvertisementLayoutAdapter.calculateAdPlacement(
        grid,
        {
          advertisementId: reservation.advertisementId,
          sponsorName: reservation.sponsorName,
          imageUrl: reservation.imageUrl,
          targetPage: targetPNum,
          sizePreset: sizePreset || '2col_10cm',
        },
        pages.length
      );

      setPages((prevPages) => {
        const nextPages = AdvertisementLayoutAdapter.injectAdIntoPages(prevPages, grid, adGeom);
        pushHistoryState(nextPages);
        return nextPages;
      });

      // Switch to the target page index so user immediately sees their advertisement!
      setCurrentPageIndex(Math.max(0, targetPNum - 1));
      setIsDirty(true);
    };

    const handleAdRemoved = (e: any) => {
      const { reservationId } = e.detail;
      setPages((prevPages) => {
        return prevPages.map((p) => ({
          ...p,
          adPlacements: (p.adPlacements || []).filter((ad) => !ad.placementId.includes(reservationId)),
        }));
      });
      setIsDirty(true);
    };

    window.addEventListener('newspress:brands-updated', handleUpdate);
    window.addEventListener('newspress:advertisement-placed', handleAdPlaced);
    window.addEventListener('newspress:advertisement-removed', handleAdRemoved);

    return () => {
      window.removeEventListener('newspress:brands-updated', handleUpdate);
      window.removeEventListener('newspress:advertisement-placed', handleAdPlaced);
      window.removeEventListener('newspress:advertisement-removed', handleAdRemoved);
    };
  }, [grid, pages.length, availableStories, pushHistoryState]);

  // Initial Plan / Load on mount with automatic recovery from stale/degenerate cached layouts
  useEffect(() => {
    const isDegenerateLayout = (pgs: NewspaperPage[]): boolean => {
      if (!pgs || pgs.length === 0) return true;
      if (pgs.every((p) => (p.blocks?.length || 0) === 0)) return true;
      if ((pgs[0]?.blocks?.length || 0) === 0) return true;
      if (pgs.length >= 2 && pgs.some((p) => (p.blocks?.length || 0) === 0)) return true;
      if (pgs.some((p) => (p.blocks?.length || 0) > 24)) return true;
      if (
        grid.pageWidth >= 1000 &&
        (pgs[0]?.blocks || []).some((b) => b.y < 185 && b.y !== 154)
      ) {
        return true;
      }
      if (pgs.length > 1 && (pgs[1]?.blocks || []).some((b) => b.y < 66)) {
        return true;
      }
      // Reject legacy cached layouts with generic section labels (e.g. "విభాగం 5", "Edition Page 5")
      if (
        pgs.some((p) =>
          /^(విభాగం\s*\d+|Edition Page\s*\d+|Section\s*[A-Z0-9]+)$/i.test((p.sectionName || '').trim())
        )
      ) {
        return true;
      }
      // Reject legacy cached layouts with clipped sliver blocks (< 105px tall) or over-stretched cavernous blocks (> 780px tall)
      if (pgs.some((p) => (p.blocks || []).some((b) => (b.height || 0) < 105 || (b.height || 0) > 780))) {
        return true;
      }
      // Also repair previously cached sparse broadsheet builds where short sample/stub articles sit inside tall multi-col boxes
      const sparseTallBlocks = pgs
        .flatMap((p) => p.blocks || [])
        .filter(
          (b) =>
            (b.columnSpan || 1) >= 2 &&
            (b.height || 0) >= 240 &&
            (`${b.leadParagraph || ''} ${b.bodyContent || ''}`.trim().length < 520)
        );
      if (sparseTallBlocks.length >= 3) {
        return true;
      }
      return false;
    };

    const savedId = readLocalString('newspress_active_edition_id_v1', '');
    const openingFromArchive = readLocalString('newspress_autopdf_on_open_v1', '') === '1';
    if (savedId && (openingFromArchive || savedId === edition.editionId)) {
      const savedPages = EditionPersistenceService.getPagesForEdition(savedId);
      if (savedPages && savedPages.length > 0 && !isDegenerateLayout(savedPages)) {
        setPages(savedPages);
        setHistory([JSON.parse(JSON.stringify(savedPages))]);
        setHistoryIndex(0);
        if (savedPages[0]?.blocks?.[0]) {
          setSelectedBlockId(savedPages[0].blocks[0].placementId);
        }
        if (openingFromArchive) {
          writeLocalString('newspress_autopdf_on_open_v1', '');
          setTimeout(() => handlePrintPdf(), 400);
        }
        return;
      }
    }

    // Generate today's fresh layout using frequency-filtered latest stories
    const freshStories = selectFreshStoriesForEdition(availableStories, selectedBrand, edition);
    if (freshStories.length === 0) {
      setDesignerNotice(
        `No fresh stories found for today's ${editionFrequencyLabel} edition (${editionIsoDateValue}). Approve or submit stories for this period in the Editorial Queue.`
      );
    } else {
      setDesignerNotice(null);
    }

    const initialInput = {
      edition,
      template: selectedTemplate,
      stories: freshStories,
      advertisements: collectEditionAdvertisements(edition, selectedTemplate, pages),
      targetPageCount: selectedBrand.pageCount || 4,
      brandName: selectedBrand.name || 'Daily Press Dispatch',
    };
    const initialPlan = PagePlanningEngine.planEditionLayout(initialInput);

    setPages(initialPlan.pages);
    setHistory([JSON.parse(JSON.stringify(initialPlan.pages))]);
    setHistoryIndex(0);
    if (initialPlan.pages[0]?.blocks?.[0]) {
      setSelectedBlockId(initialPlan.pages[0].blocks[0].placementId);
    }
    const initialOverflowMsg = buildMandatoryOverflowNotice(initialPlan.summary, initialPlan.pages.length);
    if (initialOverflowMsg) {
      setDesignerNotice(initialOverflowMsg);
    }
    writeLocalString('newspress_active_edition_id_v1', edition.editionId);
    EditionPersistenceService.saveEdition(
      edition,
      initialPlan.pages,
      user?.uid || 'system',
      `Planned ${editionFrequencyLabel} edition for ${editionIsoDateValue}`
    );
    UserPortalService.recordGeneratedPaper({
      editionId: edition.editionId,
      brandId: selectedBrand.brandId,
      frequency: selectedBrand.frequency || 'daily',
      editionTitle: `${selectedBrand.name} — ${editionIsoDateValue}`,
      editionDate: editionIsoDateValue,
      language: (selectedBrand.language || 'en').toUpperCase(),
      pageCount: initialPlan.pages.length,
      storyCount: initialPlan.placements.length,
      isNightPressLocked: false,
    });

    // Refine initial preview via Live Sequential DTP Typesetting
    let cancelledInit = false;
    void composeEditionLiveSequentialDtp(initialInput)
      .then((liveInitPlan) => {
        if (cancelledInit || !liveInitPlan?.pages?.length) return;
        setPages(liveInitPlan.pages);
        setHistory([JSON.parse(JSON.stringify(liveInitPlan.pages))]);
        setHistoryIndex(0);
        const liveOverflow = buildMandatoryOverflowNotice(liveInitPlan.summary, liveInitPlan.pages.length);
        if (liveOverflow) setDesignerNotice(liveOverflow);
      })
      .catch(() => {
        // Keep initial layout if interrupted
      });
    return () => {
      cancelledInit = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentPage = pages[currentPageIndex] || pages[0];

  // Undo Handler
  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setPages(JSON.parse(JSON.stringify(history[prevIndex])));
      setIsDirty(true);
    }
  };

  // Redo Handler
  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      setPages(JSON.parse(JSON.stringify(history[nextIndex])));
      setIsDirty(true);
    }
  };

  // Server-First Async Layout Pipeline (displays progress bar & reveals only the final version)
  const runServerBackedLayout = useCallback(
    async (params: {
      targetEdition: NewspaperEdition;
      targetTemplate: NewspaperTemplate;
      stories: NewsArticle[];
      existingPlacements: ArticlePlacement[];
      advertisements: AdvertisementPlacement[];
      targetPageCount: number;
      preserveLocks: boolean;
    }) => {
      setLayoutPrepState({
        active: true,
        progress: 24,
        stage: 'Typesetting stories sequentially onto broadsheet columns...',
      });
      await new Promise((r) => setTimeout(r, 20));

      let plannedPages: NewspaperPage[] | null = null;
      let planSummary: ReturnType<typeof PagePlanningEngine.planEditionLayout>['summary'] | undefined;

      try {
        setLayoutPrepState({
          active: true,
          progress: 55,
          stage: 'Wrapping headlines, photographs & body copy live...',
        });
        const liveOutput = await composeEditionLiveSequentialDtp({
          edition: params.targetEdition,
          template: params.targetTemplate,
          stories: params.stories,
          existingPlacements: params.existingPlacements,
          advertisements: params.advertisements,
          targetPageCount: params.targetPageCount,
          preserveLocks: params.preserveLocks,
          brandName: selectedBrand.name || 'Daily Press Dispatch',
        });
        plannedPages = liveOutput.pages;
        planSummary = liveOutput.summary;
      } catch {
        const output = PagePlanningEngine.planEditionLayout({
          edition: params.targetEdition,
          template: params.targetTemplate,
          stories: params.stories,
          existingPlacements: params.existingPlacements,
          advertisements: params.advertisements,
          targetPageCount: params.targetPageCount,
          preserveLocks: params.preserveLocks,
          brandName: selectedBrand.name || 'Daily Press Dispatch',
        });
        plannedPages = output.pages;
        planSummary = output.summary;
      }

      setLayoutPrepState({
        active: true,
        progress: 88,
        stage: 'Verifying bottom-flush justification & print readiness...',
      });
      await new Promise((r) => setTimeout(r, 25));

      setPages(plannedPages);
      pushHistoryState(plannedPages);
      setIsDirty(true);
      const overflowMsg = buildMandatoryOverflowNotice(planSummary, plannedPages.length);
      if (overflowMsg) {
        setDesignerNotice(overflowMsg);
      }

      setLayoutPrepState({
        active: true,
        progress: 100,
        stage: 'Edition ready',
      });
      setTimeout(() => {
        setLayoutPrepState({ active: false, progress: 100, stage: '' });
      }, 160);
    },
    [buildMandatoryOverflowNotice, pushHistoryState]
  );

  // Deterministic AUTO LAYOUT Action (Server-First with Progress Bar)
  const handleRunAutoLayout = () => {
    const brandFreq = selectedBrand.frequency || 'daily';
    if (
      selectedBrand.brandId === TELUGU_NEWSPAPER_BRAND.brandId &&
      brandFreq === 'daily' &&
      frequencyFilteredStories.length === 0
    ) {
      setPages(JSON.parse(JSON.stringify(TELUGU_PREPLANNED_PAGES)));
      pushHistoryState(TELUGU_PREPLANNED_PAGES);
      setIsDirty(true);
      return;
    }

    if (frequencyFilteredStories.length === 0) {
      setDesignerNotice(
        `No fresh stories found for this ${editionFrequencyLabel} edition (${editionIsoDateValue}). Approve or submit stories for this period in the Editorial Queue.`
      );
    } else {
      setDesignerNotice(null);
    }

    const currentPlacements: ArticlePlacement[] = [];
    pages.forEach((p) => {
      if (p.blocks) currentPlacements.push(...p.blocks);
    });
    const currentAds = collectEditionAdvertisements(edition, selectedTemplate, pages);

    void runServerBackedLayout({
      targetEdition: edition,
      targetTemplate: selectedTemplate,
      stories: frequencyFilteredStories,
      existingPlacements: currentPlacements,
      advertisements: currentAds,
      targetPageCount: pages.length,
      preserveLocks: true,
    });
  };

  // Synchronize @page print dimensions at top-level so both "Download PDF" and Ctrl+P print at exact 1:1 paper size
  const syncPrintPageStyleSheet = useCallback(() => {
    const activeBrand = brandManagementService.getActiveBrand() || selectedBrand;
    const template = GridCalculationService.getTemplateForBrand(activeBrand);
    const paperFormat = activeBrand.paperSize || template.format || 'broadsheet';
    const widthMm = template.pageWidthMm || (paperFormat === 'tabloid' ? 280 : paperFormat === 'a4' ? 210 : paperFormat === 'a3' ? 297 : paperFormat === 'berliner' ? 315 : 350);
    const heightMm = template.pageHeightMm || (paperFormat === 'tabloid' ? 380 : paperFormat === 'a4' ? 297 : paperFormat === 'a3' ? 420 : paperFormat === 'berliner' ? 470 : 540);

    document.documentElement.setAttribute('data-print-format', paperFormat);

    let styleEl = document.getElementById('newspaper-dynamic-print-page-style') as HTMLStyleElement | null;
    if (!styleEl) {
      const head = document.head || document.getElementsByTagName('head')[0];
      if (head) {
        styleEl = document.createElement('style');
        styleEl.id = 'newspaper-dynamic-print-page-style';
        head.appendChild(styleEl);
      }
    }
    if (styleEl) {
      styleEl.textContent = `
      @page {
        size: ${widthMm}mm ${heightMm}mm;
        margin: 0mm !important;
      }
      @media print {
        html, body {
          width: ${widthMm}mm !important;
          min-height: ${heightMm}mm !important;
          height: auto !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: visible !important;
          background: #ffffff !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        #root {
          display: none !important;
        }
        .print-newspaper-export-container {
          display: block !important;
          position: static !important;
          left: 0 !important;
          top: 0 !important;
          opacity: 1 !important;
          visibility: visible !important;
          width: ${widthMm}mm !important;
          margin: 0 !important;
          padding: 0 !important;
          background: #ffffff !important;
        }
        .print-page-sheet {
          display: block !important;
          width: ${widthMm}mm !important;
          height: ${heightMm}mm !important;
          margin: 0 !important;
          padding: 0 !important;
          page-break-after: always !important;
          break-after: page !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          overflow: hidden !important;
          position: relative !important;
          background: #ffffff !important;
        }
        .print-page-sheet:last-child {
          page-break-after: auto !important;
          break-after: auto !important;
        }
        .print-page-inner {
          position: relative !important;
          top: 0 !important;
          left: 0 !important;
          margin: 0 !important;
          padding: 0 !important;
          transform-origin: top left !important;
        }
      }
    `;
    }
    return { activeBrand, paperFormat, widthMm, heightMm };
  }, [selectedBrand]);

  useEffect(() => {
    syncPrintPageStyleSheet();
  }, [syncPrintPageStyleSheet, selectedTemplate]);

  // Server-Side Compressed PDF Generation & Direct Viewer
  const handleGenerateAndViewServerPdf = async () => {
    if (serverPdfState.viewPdf && serverPdfState.url) {
      setServerPdfState((prev) => ({ ...prev, viewPdf: false }));
      return;
    }

    setLayoutPrepState({
      active: true,
      progress: 22,
      stage: 'Sending finalized layout to server print engine...',
    });

    try {
      const { activeBrand } = syncPrintPageStyleSheet();
      const template = GridCalculationService.getTemplateForBrand(activeBrand);
      const widthMm = template.pageWidthMm || 350;
      const heightMm = template.pageHeightMm || 540;
      const resolvedPublisher =
        activeBrand.imprint?.publisherName ||
        (activeBrand as any).publisherName ||
        'NewsPress Media Network';
      const resolvedRni = String(
        activeBrand.imprint?.rniNumber ||
        (activeBrand as any).rniNumber ||
        'DELENG/2001/23451'
      ).replace(/^RNI\s*No\.?:?\s*/i, '').trim();
      const imprintText = `${activeBrand.name || 'Daily Press Dispatch'} • Printed & Published by ${resolvedPublisher} • RNI No: ${resolvedRni}`;

      setLayoutPrepState({
        active: true,
        progress: 58,
        stage: 'Rendering compact print-ready PDF on server...',
      });

      const preEnrichedPages = enrichPagePlacementTypography(
        pages,
        grid,
        activeBrand.language || 'en',
        edition.publicationDate,
        edition.brandId || edition.tenantId
      );
      const flushResult = enforceEditionBottomFlush({
        pages: preEnrichedPages,
        grid,
        brandName: activeBrand.name || 'Daily Press Dispatch',
        brandLanguage: activeBrand.language || 'en',
        paperFormat: template.format || activeBrand.paperSize || 'broadsheet',
        headerHeightMm: template.headerHeightMm,
        reserveStories: availableStories,
        maxIterations: 6,
      });
      const enrichedPages = flushResult.pages;
      if (flushResult.totalFixesApplied > 0) {
        setPages(enrichedPages);
      }

      const resp = await authFetch('/api/renderEditionPdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editionId: edition.editionId,
          brandName: activeBrand.name || 'Daily Press Dispatch',
          brandLanguage: activeBrand.language || 'en',
          brandMasthead: activeBrand.masthead || undefined,
          brandColors: activeBrand.colors || undefined,
          editionsList: activeBrand.editionsList || undefined,
          rniNumber: (activeBrand as any).rniNumber || activeBrand.imprint?.rniNumber || undefined,
          paperFormat: template.format || activeBrand.paperSize || 'broadsheet',
          gridMargins: grid.margins,
          gridContentWidth: grid.contentWidth,
          gridColumnCount: grid.columnCount,
          gridColumnWidth: grid.columnWidth,
          gridGutterWidth: grid.gutterWidth,
          dtpMode: 'live_sequential',
          forceFresh: false,
          editionDate: editionIsoDateValue,
          widthMm,
          heightMm,
          pageWidthPx: grid.pageWidth,
          pageHeightPx: grid.pageHeight,
          pages: enrichedPages,
          smartCropFocusMap: Object.fromEntries(
            Object.entries(imageAnalysisMap).map(([url, meta]) => [
              url,
              `${meta.defaultFocusX}% ${meta.defaultFocusY}%`,
            ])
          ),
          imprintText,
        }),
      });

      if (!resp.ok) {
        throw new Error(`Server PDF HTTP ${resp.status}`);
      }
      const data = await resp.json();
      if (!data?.pdfBase64 && !data?.pdfUrl) {
        throw new Error('Empty PDF payload');
      }

      setLayoutPrepState({
        active: true,
        progress: 92,
        stage: 'Preparing direct PDF viewer...',
      });

      let blob: Blob | null = null;
      let byteLength = Number(data.sizeBytes) || 0;
      if (typeof data.pdfUrl === 'string' && /^https:\/\//i.test(data.pdfUrl)) {
        try {
          const pdfResp = await fetch(data.pdfUrl);
          if (pdfResp.ok) {
            blob = await pdfResp.blob();
            byteLength = byteLength || blob.size;
          }
        } catch {
          blob = null;
        }
      }
      if (!blob && typeof data.pdfBase64 === 'string' && data.pdfBase64.length > 0) {
        const bin = atob(data.pdfBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        blob = new Blob([bytes], { type: 'application/pdf' });
        byteLength = byteLength || bytes.length;
      }
      if (!blob) {
        throw new Error('Unable to download compiled PDF');
      }
      const blobUrl = URL.createObjectURL(blob);

      if (serverPdfState.url) {
        URL.revokeObjectURL(serverPdfState.url);
      }

      const savedBlobKey = `edition_pdf_${selectedBrand.brandId}__${editionIsoDateValue}`;
      void saveMediaBlob(savedBlobKey, blob);
      const savedPdfUrl =
        typeof data.pdfUrl === 'string' && /^https?:\/\//i.test(data.pdfUrl)
          ? data.pdfUrl
          : undefined;
      UserPortalService.recordGeneratedPaper({
        editionId: data.editionId || edition.editionId,
        brandId: selectedBrand.brandId,
        frequency: selectedBrand.frequency || 'daily',
        editionTitle: `${selectedBrand.name || 'Newspaper'} — ${(() => { const m = String(editionIsoDateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : editionIsoDateValue; })()}`,
        editionDate: editionIsoDateValue,
        language: (selectedBrand.language || 'en').toUpperCase(),
        pageCount: Number(data.pageCount) || pages.length,
        storyCount: Number(data.storyCount) || pages.reduce((acc, p) => acc + (p.blocks?.length || 0), 0),
        pdfDownloadUrl: savedPdfUrl,
        pdfBlobKey: savedBlobKey,
        thumbnailUrl:
          typeof data.thumbnailUrl === 'string' && /^https:\/\//i.test(data.thumbnailUrl)
            ? data.thumbnailUrl
            : undefined,
        sizeKb: Math.max(1, Math.round(byteLength / 1024)),
        isNightPressLocked: true,
        generatedAt: data.generatedAt || new Date().toISOString(),
      });

      setServerPdfState({
        viewPdf: true,
        url: blobUrl,
        sizeKb: Math.round(byteLength / 1024),
        cached: Boolean(data.cached),
      });
      setLayoutPrepState({ active: false, progress: 100, stage: '' });
    } catch (err: any) {
      setLayoutPrepState({ active: false, progress: 100, stage: '' });
      setDesignerNotice(
        `Server PDF renderer unavailable (${err?.message || 'network'}). Using browser print preview.`
      );
      handlePrintPdf();
    }
  };

  // Print & PDF Export Handler: Downloads cached server PDF if ready, or prints exact configured paper size
  const handlePrintPdf = () => {
    if (serverPdfState.url) {
      const a = document.createElement('a');
      a.href = serverPdfState.url;
      a.download = `${(selectedBrand.name || 'newspaper').replace(/\s+/g, '-')}-${editionIsoDateValue}.pdf`;
      a.click();
      return;
    }
    const { activeBrand, paperFormat } = syncPrintPageStyleSheet();

    UserPortalService.recordGeneratedPaper({
      editionId: edition.editionId,
      brandId: activeBrand.brandId,
      frequency: activeBrand.frequency || 'daily',
      editionTitle: `${activeBrand.name || 'Newspaper'} — ${editionIsoDateValue}`,
      editionDate: editionIsoDateValue,
      language: (activeBrand.language || 'en').toUpperCase(),
      pageCount: pages.length,
      storyCount: pages.reduce((acc, p) => acc + (p.blocks?.length || 0), 0),
      isNightPressLocked: false,
    });

    const originalTitle = document.title;
    document.title = `${activeBrand.name || 'Newspaper'} - ${edition.publicationDate || 'Edition'} (${paperFormat.toUpperCase()})`;

    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = originalTitle;
      }, 1000);
    }, 150);
  };

  // Explicit Save Action
  const handleSaveLayout = async () => {
    try {
      const res = await EditionPersistenceService.saveEdition(
        edition,
        pages,
        user?.uid || 'user-editor',
        'Manual layout checkpoint'
      );
      setEdition(res.edition);
      setIsDirty(false);
      setLastSavedTime(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
      UserPortalService.recordGeneratedPaper({
        editionId: res.edition.editionId,
        brandId: selectedBrand.brandId,
        frequency: selectedBrand.frequency || 'daily',
        editionTitle: `${selectedBrand.name || 'Newspaper'} — ${(() => { const m = String(editionIsoDateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : editionIsoDateValue; })()}`,
        editionDate: editionIsoDateValue,
        language: (selectedBrand.language || 'en').toUpperCase(),
        pageCount: pages.length,
        storyCount: pages.reduce((acc, p) => acc + (p.blocks?.length || 0), 0),
        isNightPressLocked: false,
      });
      const revs = await EditionPersistenceService.getRevisions(edition.editionId);
      setRevisionsList(revs);
    } catch (err) {
      console.error('Save failed:', err);
    }
  };

  // Add Page
  const handleAddPage = () => {
    const newPageNum = pages.length + 1;
    const newPageId = `page-${edition.editionId}-${newPageNum}`;
    const newPage: NewspaperPage = {
      pageId: newPageId,
      editionId: edition.editionId,
      tenantId: edition.tenantId,
      pageNumber: newPageNum,
      sectionName: `Section ${String.fromCharCode(64 + newPageNum)}`,
      templateId: selectedTemplate.templateId,
      layoutVersion: 1,
      blocks: [],
      adPlacements: [],
      occupiedArea: 0,
      diagnostics: {
        status: 'slightly_sparse',
        occupiedAreaPercent: 0,
        whitespacePercent: 100,
        visualWeight: { topHalf: 0, bottomHalf: 0, leftHalf: 0, rightHalf: 0 },
        headlineHierarchy: { leadFound: false, leadFontSize: 0, secondaryLeadFound: false, ratio: 1, verdict: 'Empty' },
        imageBalance: { imageAreaPercent: 0, count: 0 },
        errors: ['Empty page requires content before finalization.'],
        warnings: ['Empty page.'],
        info: [],
        canFinalize: false,
      },
      status: 'draft',
    };

    const nextPages = [...pages, newPage];
    setPages(nextPages);
    setCurrentPageIndex(nextPages.length - 1);
    pushHistoryState(nextPages);
  };

  // Select Block
  const handleSelectBlock = (blockId: string) => {
    setSelectedBlockId(blockId);
    setActiveTab('inspector');
  };

  // Toggle Block Lock
  const handleToggleLock = (blockId: string) => {
    const nextPages = pages.map((p) => {
      const nextBlocks = (p.blocks || []).map((b) => {
        if (b.placementId === blockId) {
          return { ...b, locked: !b.locked, status: !b.locked ? 'locked' : 'placed' } as ArticlePlacement;
        }
        return b;
      });
      return { ...p, blocks: nextBlocks };
    });
    setPages(nextPages);
    pushHistoryState(nextPages);
  };

  // Update Block Property (Editor Override)
  const handleUpdatePlacement = (
    blockId: string,
    updates: Partial<ArticlePlacement> & { editorOverride?: any }
  ) => {
    const nextPages = pages.map((p) => {
      const nextBlocks = (p.blocks || []).map((b) => {
        if (b.placementId === blockId) {
          const colSpan = updates.columnSpan ?? b.columnSpan;
          const colStart = updates.columnStart ?? b.columnStart;
          const colBounds = GridCalculationService.calculateColumnBounds(grid, colStart, colSpan);
          const rowBounds = GridCalculationService.calculateBaselinePosition(grid, updates.rowStart ?? b.rowStart, updates.rowSpan ?? b.rowSpan);

          return {
            ...b,
            ...updates,
            x: colBounds.x,
            width: colBounds.width,
            y: rowBounds.y,
            height: rowBounds.height,
            editorOverride: {
              ...b.editorOverride,
              ...updates.editorOverride,
              isOverridden: true,
            },
            finalValue: {
              ...b.finalValue,
              columnStart: colStart,
              columnSpan: colSpan,
              headlineSize: updates.headlineSize ?? b.headlineSize,
              bodyFontSize: updates.bodyFontSize ?? b.bodyFontSize,
              layoutRole: updates.layoutRole ?? b.layoutRole,
              pageId: b.pageId,
            },
          } as ArticlePlacement;
        }
        return b;
      });

      const updatedPage = { ...p, blocks: nextBlocks };
      const diag = PageBalanceService.evaluatePage(grid, nextBlocks, p.adPlacements || []);
      updatedPage.diagnostics = diag;
      updatedPage.occupiedArea = diag.occupiedAreaPercent;
      return updatedPage;
    });

    setPages(nextPages);
    pushHistoryState(nextPages);
  };

  // Remove block from page
  const handleRemoveBlock = (blockId: string) => {
    const nextPages = pages.map((p) => {
      const nextBlocks = (p.blocks || []).filter((b) => b.placementId !== blockId);
      const updatedPage = { ...p, blocks: nextBlocks };
      const diag = PageBalanceService.evaluatePage(grid, nextBlocks, p.adPlacements || []);
      updatedPage.diagnostics = diag;
      updatedPage.occupiedArea = diag.occupiedAreaPercent;
      return updatedPage;
    });

    setPages(nextPages);
    setSelectedBlockId(null);
    pushHistoryState(nextPages);
  };

  // Place Story onto current page
  const handlePlaceStory = (story: NewsArticle) => {
    if (!currentPage) return;

    // Validate eligibility
    const eligibility = EditionContentEligibilityService.checkArticleEligibility(
      currentTenant.tenantId,
      story,
      licenses
    );

    if (!eligibility.isEligible) {
      setDesignerNotice(`Cannot place story: ${eligibility.rejectionReason}`);
      return;
    }

    const targetColSpan = Math.min(3, grid.columnCount);
    const targetRowSpan = 14;

    const occupied = [
      ...(currentPage.blocks || []).map((b) => ({
        columnStart: b.columnStart,
        columnSpan: b.columnSpan,
        rowStart: b.rowStart,
        rowSpan: b.rowSpan,
      })),
      ...(currentPage.adPlacements || []).map((a) => ({
        columnStart: a.columnStart,
        columnSpan: a.columnSpan,
        rowStart: a.rowStart,
        rowSpan: a.rowSpan,
      })),
    ];

    if (currentPage.pageNumber === 1 && (!selectedTemplate.allowedModules || selectedTemplate.allowedModules.includes('masthead'))) {
      const headerMm = selectedTemplate.headerHeightMm || 42.3;
      const mastheadHeightPx = Math.round(headerMm * (grid.pageWidth / selectedTemplate.pageWidthMm));
      const mastheadRows = Math.ceil(mastheadHeightPx / grid.baselineGrid);
      occupied.push({
        columnStart: 1,
        columnSpan: grid.columnCount,
        rowStart: 0,
        rowSpan: mastheadRows,
      });
    }

    const slot = GridCalculationService.findNextAvailableSlot(grid, targetColSpan, targetRowSpan, occupied);
    if (!slot) {
      setDesignerNotice('No available column slot on current page. Try adding a new page or moving existing stories.');
      return;
    }

    const colBounds = GridCalculationService.calculateColumnBounds(grid, slot.columnStart, targetColSpan);
    const rowBounds = GridCalculationService.calculateBaselinePosition(grid, slot.rowStart, targetRowSpan);

    const newPlacement: ArticlePlacement = {
      placementId: `pl-${edition.editionId}-${story.articleId}-${Date.now()}`,
      editionId: edition.editionId,
      pageId: currentPage.pageId,
      tenantId: edition.tenantId,
      newsId: story.articleId,
      articleTitle: story.headline,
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
      headlineSize: 20,
      bodyFontSize: 9.5,
      imagePlacement: 'top',
      imageUrl: story.heroImageUrl || (story as any).imageUrl || 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=600&auto=format&fit=crop&q=80',
      priority: {
        editorialPriority: 7,
        breakingStatus: false,
        articleType: story.category || 'General',
        freshnessHours: 1,
        section: story.printPageSection || 'Front Page',
        wordCount: story.wordCount || 800,
        hasImage: true,
        publisherPriority: 5,
        calculatedScore: 100,
      },
      layoutRole: 'STANDARD',
      status: 'placed',
      locked: false,
    };

    const nextPages = pages.map((p, idx) => {
      if (idx === currentPageIndex) {
        const nextBlocks = [...(p.blocks || []), newPlacement];
        const diag = PageBalanceService.evaluatePage(grid, nextBlocks, p.adPlacements || []);
        return { ...p, blocks: nextBlocks, diagnostics: diag, occupiedArea: diag.occupiedAreaPercent };
      }
      return p;
    });

    setPages(nextPages);
    setSelectedBlockId(newPlacement.placementId);
    pushHistoryState(nextPages);
  };

  // Open Finalize Dialog with Auto-Flush + Blocking Preflight Run
  const handleOpenFinalizeDialog = () => {
    setFinalizeError(null);
    setAcknowledgeWarnings(false);

    const flushRes = enforceEditionBottomFlush({
      pages,
      grid,
      brandName: selectedBrand.name || 'Daily Press Dispatch',
      brandLanguage: selectedBrand.language || 'en',
      paperFormat: selectedTemplate?.format || selectedBrand.paperSize || 'broadsheet',
      headerHeightMm: selectedTemplate?.headerHeightMm,
      reserveStories: availableStories,
      maxIterations: 6,
    });
    const candidatePages = flushRes.pages;
    if (flushRes.totalFixesApplied > 0) {
      setPages(candidatePages);
    }

    const summary = EditionPreflightService.validateForFinalization({
      edition,
      pages: candidatePages,
      template: selectedTemplate,
      brand: selectedBrand,
      articles: availableStories,
      licenses,
    });

    setPreflightSummary(summary);
    setShowFinalizeDialog(true);
  };

  // Finalize Gatekeeper Check & Snapshot Freeze (auto-flushes first, blocks if unflushable)
  const handleAttemptFinalize = async () => {
    setFinalizeError(null);
    setIsFinalizing(true);

    try {
      const flushRes = enforceEditionBottomFlush({
        pages,
        grid,
        brandName: selectedBrand.name || 'Daily Press Dispatch',
        brandLanguage: selectedBrand.language || 'en',
        paperFormat: selectedTemplate?.format || selectedBrand.paperSize || 'broadsheet',
        headerHeightMm: selectedTemplate?.headerHeightMm,
        reserveStories: availableStories,
        maxIterations: 6,
      });
      if (flushRes.totalFixesApplied > 0) {
        setPages(flushRes.pages);
        await EditionPersistenceService.saveEdition(
          edition,
          flushRes.pages,
          user?.uid || 'user-editor-in-chief',
          'Auto-reflow bottom-flush verification before finalization'
        );
      }

      const gateCheck = EditionPreflightService.validateForFinalization({
        edition,
        pages: flushRes.pages,
        template: selectedTemplate,
        brand: selectedBrand,
        articles: availableStories,
        licenses,
      });
      if (!gateCheck.canFinalize) {
        setPreflightSummary(gateCheck);
        setFinalizeError(
          gateCheck.hardErrors.join('\n') || 'Finalization blocked until all columns are flush to the bottom margin.'
        );
        return;
      }

      const res = await EditionPersistenceService.finalizeEdition(
        edition.editionId,
        currentTenant.tenantId,
        user?.uid || 'user-editor-in-chief',
        can('editions.finalize') ? 'editor_in_chief' : 'editor',
        selectedTemplate,
        selectedBrand,
        availableStories,
        licenses,
        {
          userDisplayName: user?.displayName || 'Editor-in-Chief',
          priority: 5,
        }
      );

      if (!res.success) {
        setFinalizeError(res.errors?.join('\n') || 'Finalization rejected by preflight validation.');
      } else {
        setEdition(res.edition!);
        setFinalizeSuccess(true);
        setShowFinalizeDialog(false);
      }
    } catch (err: any) {
      setFinalizeError(`System error during finalization: ${err.message}`);
    } finally {
      setIsFinalizing(false);
    }
  };

  // Create Correction Revision post-finalization
  const handleCreateCorrectionRevision = async () => {
    try {
      const res = await EditionPersistenceService.createCorrectionRevision(
        edition.editionId,
        currentTenant.tenantId,
        user?.uid || 'user-editor',
        can('editions.finalize') ? 'editor_in_chief' : 'editor',
        correctionReason || 'Post-finalization layout adjustment'
      );

      if (res.success && res.edition) {
        setEdition(res.edition);
        setShowCorrectionModal(false);
        setFinalizeSuccess(false);
        const revs = await EditionPersistenceService.getRevisions(edition.editionId);
        setRevisionsList(revs);
      } else {
        setDesignerNotice(res.errors?.join(' ') || 'Failed to create correction revision.');
      }
    } catch (err: any) {
      setDesignerNotice(`Correction error: ${err.message}`);
    }
  };

  // Filtered stories in content library (scoped to edition frequency & freshest first)
  const filteredStories = useMemo(() => {
    return frequencyFilteredStories.filter((s) => {
      const matchesSearch = s.headline.toLowerCase().includes(storySearchQuery.toLowerCase()) ||
        s.byline.toLowerCase().includes(storySearchQuery.toLowerCase());
      const matchesCat = storyCategoryFilter === 'all' || s.category === storyCategoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [frequencyFilteredStories, storySearchQuery, storyCategoryFilter]);

  // Tier placement coverage readout for the active edition
  const tierCoverageSummary = useMemo(() => {
    const placedIds = new Set(
      pages.flatMap((p) => (p.blocks || []).map((b) => b.newsId)).filter(Boolean)
    );
    let ownerTotal = 0;
    let ownerPlaced = 0;
    let purchasedTotal = 0;
    let purchasedPlaced = 0;
    let freePlaced = 0;

    for (const st of frequencyFilteredStories) {
      const tier = st.publicationTier ?? 3;
      const isPlaced = placedIds.has(st.articleId);
      if (tier === 1) {
        ownerTotal++;
        if (isPlaced) ownerPlaced++;
      } else if (tier === 2) {
        purchasedTotal++;
        if (isPlaced) purchasedPlaced++;
      } else if (isPlaced) {
        freePlaced++;
      }
    }

    return { ownerTotal, ownerPlaced, purchasedTotal, purchasedPlaced, freePlaced };
  }, [pages, frequencyFilteredStories]);

  // Selected block reference
  const selectedBlock = useMemo(() => {
    if (!selectedBlockId || !currentPage) return null;
    return (currentPage.blocks || []).find((b) => b.placementId === selectedBlockId);
  }, [selectedBlockId, currentPage]);

  // Current page diagnostics
  const pageDiagnostics = currentPage?.diagnostics || {
    status: 'balanced',
    occupiedAreaPercent: 0,
    whitespacePercent: 100,
    visualWeight: { topHalf: 50, bottomHalf: 50, leftHalf: 50, rightHalf: 50 },
    headlineHierarchy: { leadFound: true, leadFontSize: 36, secondaryLeadFound: true, ratio: 1.5, verdict: 'Optimal' },
    imageBalance: { imageAreaPercent: 20, count: 2 },
    errors: [],
    warnings: [],
    info: ['Grid calibrated.'],
    canFinalize: false,
  };

  // Render Page Content Elements (used for interactive canvas and print export)
  const renderPageCanvasElements = (pageToRender: NewspaperPage, isInteractive: boolean) => {
    if (!pageToRender) return null;
    const pageSampleText = (pageToRender.blocks || [])
      .slice(0, 4)
      .map((b) => `${b.articleTitle || ''} ${b.bodyContent || ''}`)
      .join(' ');
    const brandPrimaryLang = (selectedBrand.language || '').toLowerCase().slice(0, 2);
    const pageScript =
      brandPrimaryLang && brandPrimaryLang !== 'mi'
        ? detectIndicScript('', selectedBrand.language)
        : detectIndicScript(pageSampleText, selectedBrand.language);
    const pageLabels = getLocalizedPrintLabels(pageScript);
    const formatRule = getPaperFormatRule(selectedTemplate?.format, grid.columnCount);
    const isTelugu =
      pageScript === 'te' ||
      selectedBrand.language === 'te' ||
      selectedBrand.brandId === TELUGU_NEWSPAPER_BRAND.brandId ||
      selectedBrand.brandId === 'brand-andhra-prabha' ||
      edition.brandId === TELUGU_NEWSPAPER_BRAND.brandId ||
      edition.brandId === 'ed-andhra-prabha-today';
    const folioHeaderFont = getHeadlineFontForScript(pageScript, 0);

    // Deterministic daily editorial seed per publisher (stable for same publisher/day, unique across publishers & days)
    const editionDaySeed = computeEditionDaySeed(
      edition.publicationDate,
      edition.brandId || edition.tenantId
    );
    const dailyAccentPalette = getDailyEditorialAccentPalette(editionDaySeed);

    // Allocate 15% - 20% Special Block Templates for this page (guarantees every page has special blocks <= 20% area)
    const pageSpecialBlocksMap = allocatePageSpecialBlocks(pageToRender, grid, editionDaySeed);
    // Smart per-page headline style allocator (matches story beat/tone & caps heavy boxes per page)
    const pageHeadlineVariantMap = allocatePageHeadlineVariants(
      (pageToRender.blocks || []).map((b, bIdx) => {
        const overrideVariant =
          b.editorOverride?.headlineVariant ||
          (b.headlineStyleLocked ? b.headlineVariant : undefined);
        return {
          placementId: b.placementId,
          continuedFromPage: b.continuedFromPage,
          styleVariant: b.styleVariant,
          title: b.articleTitle,
          subheadline: b.subheadline,
          category: b.category,
          kicker: b.kicker,
          layoutRole: b.layoutRole,
          columnSpan: b.columnSpan,
          blockIndex: bIdx,
          pageNumber: pageToRender.pageNumber,
          isSpecialBlock: !b.continuedFromPage && pageSpecialBlocksMap.has(b.placementId),
          editorialPriority: b.priority?.editorialPriority,
          overrideVariant,
          isVariantOverridden: Boolean(overrideVariant),
          daySeed: editionDaySeed,
        };
      }),
      pageToRender.pageNumber,
      editionDaySeed
    );

    const footerBottomMargin = grid.margins.bottom - 10;
    const footerHeight = 20;
    const footerTop = grid.pageHeight - footerBottomMargin - footerHeight;

    return (
      <>
        {/* 1. PRINT MASTHEAD (Page 1 Only) - Strictly bounded inside format mastheadMaxHeightPx; zero overlap with stories below */}
        {pageToRender.pageNumber === 1 && (
          <div
            data-masthead-zone="true"
            className="absolute z-10 overflow-hidden"
            style={{
              top: `${formatRule.mastheadTopPx}px`,
              left: `${grid.margins.left}px`,
              width: `${grid.contentWidth}px`,
              height: `${formatRule.mastheadMaxHeightPx}px`,
            }}
          >
            <NewspaperMastheadRenderer
              brand={selectedBrand}
              publicationDate={edition.publicationDate || new Date().toISOString().slice(0, 10)}
              editionName={selectedBrand.editionsList?.[0] || pageLabels.dailyEdition}
              pageCount={pages.length}
              paperFormat={selectedTemplate?.format}
              pageAds={pageToRender.adPlacements}
            />
          </div>
        )}

        {/* 1.5. INNER PAGE FOLIO HEADER (Pages > 1) - Classic Eenadu/Sakshi Oxford Double-Rule Running Head */}
        {pageToRender.pageNumber > 1 && (() => {
          const rawEditionLabel = selectedBrand.editionsList?.[0] || '';
          const safeEditionLabel =
            pageScript === 'en' || !/[A-Za-z]/.test(rawEditionLabel)
              ? rawEditionLabel || pageLabels.dailyEdition
              : pageLabels.dailyEdition;
          const resolvedSectionTitle = (() => {
            const rawSec = (pageToRender.sectionName || '').trim();
            if (!rawSec || /^(విభాగం\s*\d+|Edition Page\s*\d+|Section\s*[A-Z0-9]+)$/i.test(rawSec)) {
              return getSectionNameForPage(pageToRender.pageNumber, pageScript, pages.length);
            }
            return rawSec;
          })();
          return (
          <div
            className={`absolute bg-white z-10 overflow-hidden flex items-center justify-between px-2 ${pageScript !== 'en' ? 'newspaper-telugu-content' : ''}`}
            style={{
              top: '22px',
              left: `${grid.margins.left}px`,
              width: `${grid.contentWidth}px`,
              height: '40px',
              borderTop: '2.5px solid #0f172a',
              borderBottom: '1.5px solid #0f172a',
              boxShadow: 'inset 0 2px 0 0 #ffffff, inset 0 3px 0 0 #991b1b',
              fontWeight: 400,
              fontSynthesis: 'none',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                style={{
                  fontFamily: folioHeaderFont,
                  letterSpacing: 'normal',
                  fontWeight: 400,
                  fontSynthesis: 'none',
                  color: '#0f172a',
                }}
                className="font-normal text-[20px] leading-none truncate"
              >
                {selectedBrand.masthead?.title?.trim() || selectedBrand.name}
              </span>
              <span className="text-slate-400">|</span>
              <span className="text-[9.5px] text-slate-700 font-normal truncate" style={{ letterSpacing: 'normal' }}>
                {safeEditionLabel}
              </span>
            </div>

            <div
              style={{
                fontFamily: folioHeaderFont,
                letterSpacing: 'normal',
                fontWeight: 600,
                fontSynthesis: 'none',
                color: '#991b1b',
                borderBottom: '1.5px solid #991b1b',
              }}
              className="text-[13px] px-3 py-0.5 leading-none shrink-0"
            >
              {resolvedSectionTitle}
            </div>

            <div className="text-[10px] font-normal text-slate-800 flex items-center gap-2 shrink-0">
              <span style={{ letterSpacing: 'normal' }}>{edition.publicationDate || 'Friday, 30 October 2026'}</span>
              <span className="text-slate-400">|</span>
              <span className="font-bold text-slate-950 text-[11px]" style={{ letterSpacing: 'normal' }}>
                {`${pageLabels.pageWord} ${pageToRender.pageNumber}`}
              </span>
            </div>
          </div>
          );
        })()}

        {/* 2. PLACED STORY BLOCKS (Broadsheet Multi-Column Architecture - Dynamic Variations & Pan-Indic Typography) */}
        {(() => {
          const pageBlocksList = pageToRender.blocks || [];
          const singleTopAccentBlockId = resolveSingleTopAccentBlockId(pageBlocksList, pageSpecialBlocksMap);
          return pageBlocksList.map((block, blockIndex) => {
          const isSelected = isInteractive && block.placementId === selectedBlockId;
          const isLead = block.layoutRole === 'LEAD';
          const isCartoon = block.styleVariant === 'pocket_cartoon';
          const isContinuationBlock = Boolean(block.continuedFromPage);
          const specialTemplate = pageSpecialBlocksMap.get(block.placementId);
          const isSpecialBlock = Boolean(specialTemplate) && !isContinuationBlock;
          const allowTopMaroonAccent =
            !isSpecialBlock &&
            !isContinuationBlock &&
            (typeof block.showTopAccentRule === 'boolean'
              ? block.showTopAccentRule
              : block.placementId === singleTopAccentBlockId);

          // Normalize legacy cached Page 1 coordinates cleanly without shifting planned blocks into lower rows
          const effectiveBlockY =
            pageToRender.pageNumber === 1 && block.y === 154
              ? 214
              : pageToRender.pageNumber === 1 && block.y === 382 && block.height === 228
              ? 410
              : block.y;

          const effectiveBlockHeight =
            pageToRender.pageNumber === 1 && block.y === 154 && block.height === 456
              ? 392
              : pageToRender.pageNumber === 1 && (block.y === 154 || block.y === 382) && block.height === 228
              ? 196
              : block.height;

          const blockScript = detectIndicScript(
            `${block.articleTitle || ''} ${block.subheadline || ''} ${block.bodyContent || ''}`,
            selectedBrand.language
          );
          const isIndicScript = blockScript !== 'en';

          // Dynamic photo placement variation across blocks
          const effectiveImgPlacement = isContinuationBlock
            ? 'none'
            : getDynamicPhotoPlacement(block, blockIndex, pageToRender.pageNumber);
          const hasValidImageUrl = Boolean(block.imageUrl && !failedImageUrls.has(block.imageUrl));
          const hasImage = !isContinuationBlock && hasValidImageUrl && effectiveImgPlacement !== 'none';
          const hasBullets = !isContinuationBlock && !!block.bulletPoints && block.bulletPoints.length > 0;

          // Smart per-page headline style & matching display font stack
          const resolvedBlockHeadlineVariant: HeadlineDesignVariant = isContinuationBlock
            ? 'classic_editorial'
            : pageHeadlineVariantMap.get(blockIndex) ||
              getBlockHeadlineDesignVariant(block, blockIndex, pageToRender.pageNumber, isSpecialBlock);
          const headlineFontFamily = isContinuationBlock
            ? getHeadlineFontForScript(blockScript, blockIndex + pageToRender.pageNumber * 2)
            : getHeadlineFontForVariant(
                blockScript,
                resolvedBlockHeadlineVariant,
                blockIndex + pageToRender.pageNumber * 2
              );
          const editionBodyScript = detectIndicScript(selectedBrand.name || '', selectedBrand.language);
          const bodyFontFamily =
            blockScript === 'te' || editionBodyScript === 'te'
              ? getBodyFontForScript('te')
              : getBodyFontForScript(blockScript !== 'en' ? blockScript : editionBodyScript);
          const subheadFontFamily = bodyFontFamily;

          // Dedicated Pocket Cartoon Renderer
          if (isCartoon) {
            return (
              <div
                key={block.placementId}
                onClick={(e) => {
                  if (!isInteractive) return;
                  e.stopPropagation();
                  handleSelectBlock(block.placementId);
                }}
                data-lang={blockScript}
                className={`absolute flex flex-col transition-all overflow-hidden border-[1.5px] border-slate-800 bg-[#fefce8]/85 p-2 select-none ${
                  isInteractive ? 'cursor-pointer group' : ''
                } ${isSelected ? 'ring-2 ring-blue-600 shadow-md z-10' : ''} font-telugu newspaper-canvas-sheet`}
                style={{
                  top: `${effectiveBlockY}px`,
                  left: `${block.x}px`,
                  width: `${block.width}px`,
                  height: `${effectiveBlockHeight}px`,
                  boxSizing: 'border-box',
                  fontWeight: 400,
                  fontSynthesis: 'none',
                }}
              >
                {/* Cartoon Title Header */}
                <div className="flex items-center justify-between border-b border-slate-800 pb-1 mb-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="bg-red-800 text-white font-normal text-xs px-2 py-0.5 rounded-none shadow-2xs">
                      {block.cartoon?.title || 'EDITORIAL TOON'}
                    </span>
                    <span className="text-[8.5px] font-normal text-slate-800">
                      {block.cartoon?.subtitle || 'Daily Satirical Sketch'}
                    </span>
                  </div>
                  <span className="text-[8px] font-normal bg-slate-900 text-amber-300 px-1.5 py-0.5 rounded-xs">
                    {block.cartoon?.cartoonist || 'Shekhar'}
                  </span>
                </div>

                {/* Cartoon Drawing Frame - Fills 100% of available height */}
                <div className="flex-1 w-full bg-white border border-slate-300 p-1.5 flex flex-col justify-between overflow-hidden relative rounded-xs">
                  {block.imageUrl ? (
                    <img
                      src={block.imageUrl}
                      alt="Pocket Cartoon"
                      className="w-full flex-1 object-contain"
                    />
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-between p-1 text-center bg-amber-50/30 w-full h-full">
                      <svg viewBox="0 0 220 95" className="w-full flex-1 max-h-[125px]" preserveAspectRatio="xMidYMid meet">
                        <rect x="4" y="4" width="212" height="87" rx="4" fill="#fffbeb" stroke="#cbd5e1" strokeWidth="1" />
                        <line x1="4" y1="76" x2="216" y2="76" stroke="#94a3b8" strokeWidth="1.5" />
                        {/* Left Politician */}
                        <circle cx="62" cy="34" r="15" fill="#fed7aa" stroke="#0f172a" strokeWidth="1.8" />
                        <circle cx="57" cy="31" r="2" fill="#0f172a" />
                        <circle cx="67" cy="31" r="2" fill="#0f172a" />
                        <path d="M56,41 Q62,46 68,41" stroke="#b91c1c" strokeWidth="1.8" fill="none" />
                        <rect x="46" y="49" width="32" height="27" rx="3" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.8" />
                        <line x1="78" y1="56" x2="98" y2="48" stroke="#0f172a" strokeWidth="2" />
                        {/* Center Podium / Files */}
                        <rect x="98" y="44" width="24" height="32" fill="#fde68a" stroke="#0f172a" strokeWidth="1.5" />
                        <text x="110" y="62" fontSize="7" fontWeight="normal" textAnchor="middle" fill="#991b1b">2047</text>
                        {/* Right Citizen / Leader */}
                        <circle cx="158" cy="34" r="15" fill="#fed7aa" stroke="#0f172a" strokeWidth="1.8" />
                        <circle cx="153" cy="31" r="2" fill="#0f172a" />
                        <circle cx="163" cy="31" r="2" fill="#0f172a" />
                        <path d="M153,42 Q158,38 163,42" stroke="#0f172a" strokeWidth="1.8" fill="none" />
                        <rect x="142" y="49" width="32" height="27" rx="3" fill="#fecaca" stroke="#0f172a" strokeWidth="1.8" />
                      </svg>
                      <div className="w-full bg-slate-900 text-white text-[8.5px] px-2 py-1 rounded shadow-xs leading-snug shrink-0 font-normal">
                        💬 "{block.cartoon?.dialogue || 'Policy reforms underway: Balancing the national roadmap towards 2047!'}"
                      </div>
                    </div>
                  )}
                </div>

                <div className="text-[7.5px] text-slate-700 flex items-center justify-between font-normal mt-0.5 shrink-0">
                  <span>Contemporary Political & Social Satire</span>
                  <span className="italic">- Editorial Sketch</span>
                </div>
              </div>
            );
          }

          // Compute block container borders & background across 6 structurally distinct modern magazine box archetypes
          const hasRightNeighbor = block.x + block.width < grid.pageWidth - grid.margins.right - 2;
          const hasBottomNeighbor = effectiveBlockY + effectiveBlockHeight < grid.pageHeight - grid.margins.bottom - 10;
          const boxVariant = specialTemplate?.boxVariant || 'soft_editorial_card';

          const blockContainerStyle: React.CSSProperties = isSpecialBlock && specialTemplate
            ? (() => {
                const baseGeo: React.CSSProperties = {
                  top: `${effectiveBlockY}px`,
                  left: `${block.x}px`,
                  width: `${block.width}px`,
                  height: `${effectiveBlockHeight}px`,
                  backgroundColor: specialTemplate.backgroundColor,
                  boxSizing: 'border-box',
                  fontWeight: 400,
                  fontSynthesis: 'none',
                };
                switch (boxVariant) {
                  case 'inverted_header_banner':
                    return {
                      ...baseGeo,
                      border: specialTemplate.border || '1px solid #cbd5e1',
                      padding: '0 9px 6px 9px',
                    };
                  case 'soft_editorial_card':
                    return {
                      ...baseGeo,
                      borderRight: hasRightNeighbor ? '1px solid #e2e8f0' : undefined,
                      borderBottom: specialTemplate.borderBottom || '1.5px solid #94a3b8',
                      padding: '8px 10px',
                    };
                  case 'double_oxford_frame':
                    return {
                      ...baseGeo,
                      border: specialTemplate.border || '1px solid #334155',
                      padding: '9px 11px',
                    };
                  case 'corner_bracket_feature':
                    return {
                      ...baseGeo,
                      borderRight: hasRightNeighbor ? '1px solid #e2e8f0' : undefined,
                      borderBottom: hasBottomNeighbor ? '1px solid #e2e8f0' : undefined,
                      padding: '9px 11px',
                    };
                  case 'top_bottom_heavy_rules':
                    return {
                      ...baseGeo,
                      borderTop: specialTemplate.borderTop || '2.5px solid #0f766e',
                      borderBottom: specialTemplate.borderBottom || '1.5px solid #0f766e',
                      borderRight: hasRightNeighbor ? '1px solid #e2e8f0' : undefined,
                      padding: '7px 9px',
                    };
                  case 'floating_kicker_frame':
                    return {
                      ...baseGeo,
                      border: specialTemplate.border || '1px solid #cbd5e1',
                      borderLeft: `3.5px solid ${specialTemplate.accentRuleColor || '#4c1d95'}`,
                      padding: '7px 10px 6px 11px',
                    };
                  default:
                    return {
                      ...baseGeo,
                      border: specialTemplate.border,
                      padding: '7px 9px',
                    };
                }
              })()
            : isContinuationBlock
            ? {
                top: `${effectiveBlockY}px`,
                left: `${block.x}px`,
                width: `${block.width}px`,
                height: `${effectiveBlockHeight}px`,
                backgroundColor: '#fafafa',
                borderTop: '1px solid #64748b',
                borderRight: hasRightNeighbor ? '1px solid #cbd5e1' : undefined,
                borderBottom: hasBottomNeighbor ? '1px solid #94a3b8' : undefined,
                padding: '5px 8px',
                boxSizing: 'border-box',
                fontWeight: 400,
                fontSynthesis: 'none',
              }
            : {
                top: `${effectiveBlockY}px`,
                left: `${block.x}px`,
                width: `${block.width}px`,
                height: `${effectiveBlockHeight}px`,
                backgroundColor: '#ffffff',
                borderRight: hasRightNeighbor ? '1px solid #cbd5e1' : undefined,
                borderBottom: hasBottomNeighbor ? '1px solid #94a3b8' : undefined,
                padding: '5px 7px',
                boxSizing: 'border-box',
                fontWeight: 400,
                fontSynthesis: 'none',
              };

          return (
            <div
              key={block.placementId}
              onClick={(e) => {
                if (!isInteractive) return;
                e.stopPropagation();
                handleSelectBlock(block.placementId);
              }}
              data-lang={blockScript}
              data-story-block-root="true"
              data-planned-x={block.x}
              data-planned-y={effectiveBlockY}
              data-planned-w={block.width}
              data-planned-h={effectiveBlockHeight}
              className={`absolute flex flex-col transition-all overflow-hidden newspaper-canvas-sheet ${
                isInteractive ? 'cursor-pointer group' : ''
              } ${
                isSelected ? 'ring-2 ring-blue-600 shadow-md z-10' : ''
              } ${isIndicScript ? 'font-telugu newspaper-telugu-content' : ''}`}
              style={blockContainerStyle}
            >
              {/* Structural Frame Overlays for Modern Magazine Box Archetypes */}
              {isSpecialBlock && specialTemplate && boxVariant === 'double_oxford_frame' && (
                <div
                  className="absolute inset-[4px] pointer-events-none"
                  style={{ border: `0.75px solid ${specialTemplate.innerBorderColor || '#94a3b8'}` }}
                />
              )}

              {isSpecialBlock && specialTemplate && boxVariant === 'corner_bracket_feature' && (() => {
                const bracketColor = specialTemplate.cornerOrnamentColor || '#1e3a8a';
                return (
                  <>
                    <div className="absolute top-[3px] left-[3px] w-[14px] h-[14px] pointer-events-none" style={{ borderTop: `2px solid ${bracketColor}`, borderLeft: `2px solid ${bracketColor}` }} />
                    <div className="absolute top-[3px] right-[3px] w-[14px] h-[14px] pointer-events-none" style={{ borderTop: `2px solid ${bracketColor}`, borderRight: `2px solid ${bracketColor}` }} />
                    <div className="absolute bottom-[3px] left-[3px] w-[14px] h-[14px] pointer-events-none" style={{ borderBottom: `2px solid ${bracketColor}`, borderLeft: `2px solid ${bracketColor}` }} />
                    <div className="absolute bottom-[3px] right-[3px] w-[14px] h-[14px] pointer-events-none" style={{ borderBottom: `2px solid ${bracketColor}`, borderRight: `2px solid ${bracketColor}` }} />
                  </>
                );
              })()}


              {/* Lock Indicator - only visible when specifically selected in editor */}
              {isInteractive && block.locked && isSelected && (
                <div className="absolute top-1 right-1 bg-blue-600 text-white p-0.5 rounded shadow-xs z-10" title="Locked block">
                  <Lock className="w-2.5 h-2.5" />
                </div>
              )}

              {/* Dynamic Varied Headline, Balanced Multi-Line Wrapping, Non-Strip Subheadline & Multi-Column Flow */}
              {(() => {
                const effectiveColumnCount = Math.max(1, block.columnSpan || 1);
                const fullBlockTextLen = `${block.leadParagraph || ''} ${block.bodyContent || ''}`.trim().length;

                // STRICT UNIFORM BROADSHEET COLUMN LAW: every K-column story ALWAYS flows in K uniform broadsheet columns!
                const effectiveInternalCols = effectiveColumnCount;

                // Authentic full-sentence stream (zero filler boilerplate, zero silent clipping)
                const uniqueStorySentences = getUniqueCompleteStorySentences(block, blockIndex, pageToRender.pageNumber);
                const allowFullStoryFit = true;

                // Paper-wide body typography with bounded print-safe bottom-flush leading feathering
                const lockedBodyTypography = getLockedBodyTypography(editionBodyScript);
                const uniformBodyFontPx = lockedBodyTypography.fontSizePx;
                const uniformBodyLineHeight = block.bodyLineHeight
                  ? Math.max(
                      lockedBodyTypography.lineHeight,
                      Math.min(
                        Math.round((lockedBodyTypography.lineHeight + 0.16) * 100) / 100,
                        block.bodyLineHeight
                      )
                    )
                  : lockedBodyTypography.lineHeight;

                const blockLabels = getLocalizedPrintLabels(blockScript);

                // =========================================================================
                // DEDICATED CONTINUATION STORY RENDERER
                // Renders ONLY the compact continuation header + the remaining part of the story!
                // =========================================================================
                if (isContinuationBlock) {
                  return (
                    <div className="w-full h-full flex flex-col justify-between overflow-hidden">
                      {/* Compact Continuation Header Bar */}
                      <div className="flex items-center justify-between border-b border-slate-300 pb-1 mb-1 shrink-0 gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="bg-red-800 text-white text-[9.5px] px-2 py-0.5 shrink-0 leading-none">
                            {blockLabels.continuedFrom(block.continuedFromPage || 1)}
                          </span>
                          <span
                            className="text-[14.5px] text-slate-950 line-clamp-2 leading-snug"
                            style={{ fontFamily: headlineFontFamily }}
                          >
                            {block.articleTitle === 'భారత్ సమ్మిట్‌కు: మోకాలడ్డు'
                              ? 'హైదరాబాద్ భారత్ సమ్మిట్‌కు: కేంద్రం మోకాలడ్డు!'
                              : block.articleTitle}
                          </span>
                        </div>
                        <span className="text-[8.5px] text-red-800 shrink-0">
                          {blockLabels.remainingPart}
                        </span>
                      </div>

                      {/* Remaining Story Body in DOM-Calibrated Multi-Column Flow */}
                      <FittedSingleZoneMultiColStory
                        sentences={uniqueStorySentences}
                        columnCount={effectiveInternalCols}
                        columnGap="14px"
                        baseFontSizePx={uniformBodyFontPx}
                        baseLineHeight={uniformBodyLineHeight}
                        fontFamily={bodyFontFamily}
                        allowFullStoryFit={true}
                        datelineElement={
                          <span className="text-red-800 mr-1">
                            【{blockLabels.continuedFrom(block.continuedFromPage || 1)}】
                          </span>
                        }
                        layoutKey={`${block.placementId}-${effectiveBlockHeight}-${block.width}`}
                      />
                    </div>
                  );
                }

                // 1. Varied Headline Size across blocks on the page
                const effectiveHeadlineSize = computeVariedHeadlineSize(
                  block,
                  blockIndex,
                  pageToRender.pageNumber
                );

                // 2. Dynamic Headline & Subheadline Design Variants
                const headlineDesignVariant = resolvedBlockHeadlineVariant;
                const subheadlineVariant = getBlockSubheadlineVariant(
                  block,
                  blockIndex,
                  pageToRender.pageNumber,
                  isSpecialBlock,
                  editionDaySeed
                );

                // Show bullet points when present on lead, special blocks, or 3+ col featured stories
                const shouldShowBullets = hasBullets && (
                  isLead ||
                  isSpecialBlock ||
                  (block as any).showBullets ||
                  effectiveColumnCount >= 3
                );

                // Authentic Inline Dateline (Colored ink at Regular weight 400 — NO synthetic bold clumping)
                const categoryTheme = getCategoryColorTheme(block.category, blockIndex + pageToRender.pageNumber);
                const formattedDateline = (() => {
                  const firstText = (block.leadParagraph || block.bodyContent || '').trim();
                  if (/^[^:]{3,38}:/.test(firstText)) return null;
                  const cleanedByline = (block.byline || '')
                    .replace(/\s*\([^)]*wire[^)]*\)/gi, '')
                    .trim();
                  const isTechnicalWire =
                    !cleanedByline ||
                    /ap7am|wire\s*desk|syndicat|newspress_syndication_wire|news bureau|rss|feed/i.test(cleanedByline);
                  const rawByline = isTechnicalWire ? 'Alfa News Service' : cleanedByline;
                  return (
                    <span
                      className="font-normal mr-1 inline"
                      style={{
                        color: isSpecialBlock && specialTemplate ? specialTemplate.headlineColor : categoryTheme.accentHex,
                        fontWeight: 400,
                        fontSynthesis: 'none',
                      }}
                    >
                      {rawByline.endsWith(':') ? rawByline : `${rawByline}:`}{' '}
                    </span>
                  );
                })();

                // Single pinned continuation badge at bottom-right avoids duplicating the badge inline and pinned
                const inlineContinuedOn: React.ReactNode = null;

                const pinnedContinuedOnBadge = block.continuedOnPage ? (
                  <div
                    className="absolute bottom-0 right-0 z-20 pl-5 pr-1 py-0.5 font-semibold italic text-[#991b1b] text-[9px] select-none pointer-events-none flex items-center"
                    style={{
                      lineHeight: '1.25',
                      fontFamily: bodyFontFamily,
                      background: isSpecialBlock && specialTemplate
                        ? `linear-gradient(to left, ${specialTemplate.backgroundColor} 86%, transparent)`
                        : 'linear-gradient(to left, #ffffff 86%, transparent)',
                    }}
                  >
                    <span>{blockLabels.continuedOn(block.continuedOnPage)} ▸</span>
                  </div>
                ) : null;

                // Inline floated Cutout Portrait & Stat Callout Box
                const inlineCalloutElements = (
                  <>
                    {block.cutoutImage && (
                      <div
                        className={`float-right ml-1.5 mb-0.5 p-0.5 bg-white border border-slate-300 shadow-2xs text-center shrink-0 ${
                          effectiveColumnCount === 1 ? 'w-11' : 'w-14'
                        }`}
                        style={{ breakInside: 'avoid' }}
                      >
                        <img
                          src={block.cutoutImage.url}
                          alt={block.cutoutImage.name || 'Portrait'}
                          className={`w-full h-auto object-contain mx-auto bg-white block ${
                            effectiveColumnCount === 1 ? 'max-h-11' : 'max-h-14'
                          }`}
                        />
                        {block.cutoutImage.name && (
                          <div className="text-[6.8px] font-normal text-slate-900 mt-0.5 leading-none font-telugu">
                            {block.cutoutImage.name}
                          </div>
                        )}
                      </div>
                    )}
                    {block.statCallout && (
                      <div
                        className="float-right ml-2 mb-1 px-2 py-1 bg-[#334155] text-white flex items-center gap-1.5 shrink-0 shadow-2xs"
                        style={{ breakInside: 'avoid' }}
                      >
                        <div className="text-lg font-normal text-amber-300 leading-none font-sans tracking-tight">
                          {block.statCallout.number}
                        </div>
                        <div className="flex flex-col text-left">
                          <div className="text-[8px] font-normal text-white leading-tight font-telugu">
                            {block.statCallout.label}
                          </div>
                          {block.statCallout.unit && (
                            <div className="text-[6.5px] text-slate-200 font-normal font-telugu leading-none mt-0.5">
                              {block.statCallout.unit}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );

                // Deliver uncropped high-resolution photos at their natural aspect ratio (NEVER fit=crop!)
                const getOptimizedPhotoUrl = (rawUrl: string | undefined, widthPx: number): string => {
                  if (!rawUrl) return '';
                  if (proxiedImageUrls.has(rawUrl) || rawUrl.startsWith('http://')) {
                    return getWireImageProxyUrl(rawUrl) || rawUrl;
                  }
                  if (rawUrl.includes('images.unsplash.com')) {
                    const baseUrl = rawUrl.split('?')[0];
                    const w = Math.max(480, Math.min(1200, Math.round(widthPx * 2)));
                    return `${baseUrl}?w=${w}&auto=format&fit=max&q=85`;
                  }
                  return rawUrl;
                };

                // Normalize legacy short lead title if cached in localStorage
                const effectiveTitleText =
                  block.placementId === 'pl-p1-lead' && block.articleTitle === 'భారత్ సమ్మిట్‌కు: మోకాలడ్డు'
                    ? 'హైదరాబాద్ భారత్ సమ్మిట్‌కు: కేంద్రం మోకాలడ్డు!'
                    : block.articleTitle || '';

                // Render Balanced Multi-Line Headline with DOM-Verified End-to-End Scaling:
                // - Every line stretches END-TO-END (~96% of the block width) from start to end of the block!
                // - Single-line headings scale UP end-to-end!
                // - Two-line headings render Line 2 (the bottom main punchline) LARGER than Line 1 while BOTH span end-to-end!
                const renderHeadlineElement = (
                  customSizePx?: number,
                  forceAlignLeft?: boolean,
                  customAvailWidthPx?: number
                ) => {
                  const targetSizePx = customSizePx || effectiveHeadlineSize;
                  const availWidth = customAvailWidthPx || Math.max(100, block.width - 14);

                  const isLeftAligned =
                    forceAlignLeft !== undefined
                      ? forceAlignLeft
                      : headlineDesignVariant === 'left_accent_rule' ||
                        (headlineDesignVariant === 'classic_editorial' && effectiveColumnCount === 1);

                  const balanced = computeBalancedHeadline({
                    headlineText: effectiveTitleText,
                    availWidthPx: availWidth,
                    targetFontSizePx: targetSizePx,
                    script: blockScript,
                    fontFamily: headlineFontFamily,
                    maxLines: effectiveColumnCount === 1 ? 3 : 2,
                  });

                  const isInvertedBannerBox =
                    isSpecialBlock && specialTemplate && boxVariant === 'inverted_header_banner';
                  const hlVariant = headlineDesignVariant;
                  const hlPreset = getHeadlineStylePreset(hlVariant);
                  const isReverseRibbon = !isInvertedBannerBox && hlVariant === 'reverse_ribbon_banner';
                  const isTechSlate = !isInvertedBannerBox && hlVariant === 'modern_tech_neon';
                  const isFramedBanner = !isInvertedBannerBox && hlVariant === 'framed_banner';
                  const isHighlighter = !isInvertedBannerBox && hlVariant === 'highlighter_marker';
                  const isDualTone = !isInvertedBannerBox && hlVariant === 'dual_tone_contrast';
                  const isVintageEditorial = !isInvertedBannerBox && hlVariant === 'classic_editorial_vintage';
                  const isClassicBannerRule = !isInvertedBannerBox && hlVariant === 'classic_banner_double_rule';
                  const isTraditionalCalligraphy = !isInvertedBannerBox && hlVariant === 'traditional_calligraphy';
                  const isSundayFeature = !isInvertedBannerBox && hlVariant === 'rounded_sunday_feature';
                  const isFestive = !isInvertedBannerBox && hlVariant === 'festive_ornamental';
                  const isBrushCrime = !isInvertedBannerBox && hlVariant === 'brush_crime';
                  const isCinemaGold = !isInvertedBannerBox && hlVariant === 'metallic_cinema';
                  const isSportsAction = !isInvertedBannerBox && hlVariant === 'sports_action';
                  const isSlantedDynamic = !isInvertedBannerBox && hlVariant === 'slanted_dynamic';
                  const is3DImpact = !isInvertedBannerBox && hlVariant === 'impact_3d_shadow';
                  const isOutlined = !isInvertedBannerBox && hlVariant === 'outlined_inline';
                  const isHandwritten = !isInvertedBannerBox && hlVariant === 'handwritten_script';
                  const hasSpecialTextEffect =
                    is3DImpact ||
                    isCinemaGold ||
                    isOutlined ||
                    isFestive ||
                    isTechSlate ||
                    isSlantedDynamic ||
                    isSportsAction ||
                    isBrushCrime ||
                    isHandwritten ||
                    isSundayFeature ||
                    isTraditionalCalligraphy;

                  // Varied editorial ink palette
                  const editorialInks = ['#0f172a', '#881337', '#1e3a8a', '#0f172a', '#064e3b', '#7c2d12'];
                  const baseInk = isInvertedBannerBox
                    ? specialTemplate.headerBannerInk || '#ffffff'
                    : isReverseRibbon || isFramedBanner
                    ? '#ffffff'
                    : isTechSlate
                    ? '#22d3ee'
                    : isDualTone
                    ? '#0f2b5b'
                    : isHighlighter || isTraditionalCalligraphy || isBrushCrime
                    ? '#111827'
                    : isSundayFeature
                    ? '#0f5e5c'
                    : isHandwritten
                    ? '#581c87'
                    : isSportsAction
                    ? '#1d4ed8'
                    : isSpecialBlock && specialTemplate
                    ? specialTemplate.headlineColor
                    : isLead
                    ? '#0f172a'
                    : editorialInks[(blockIndex + pageToRender.pageNumber) % editorialInks.length];

                  const contrastInk = isInvertedBannerBox
                    ? '#fcd34d'
                    : isReverseRibbon
                    ? '#fef08a'
                    : isFramedBanner
                    ? '#fde68a'
                    : isDualTone
                    ? '#dc2626'
                    : baseInk === '#881337' || baseInk === '#b91c1c' || baseInk === '#7c2d12'
                    ? '#0f172a'
                    : '#b91c1c';

                  const colonLineIdx = balanced.lines.findIndex((l) => /[:?!]/.test(l));
                  const textEffectStyle = getHeadlineTextEffectStyle(hlVariant);
                  const usesGradientText = is3DImpact || isCinemaGold || isFestive;

                  const renderBalancedLineContent = (lineText: string, lineIdx: number, totalLines: number) => {
                    if (usesGradientText || isOutlined || isTechSlate || isSportsAction || isSundayFeature || isHandwritten || isTraditionalCalligraphy || isBrushCrime || isSlantedDynamic) {
                      return <span style={textEffectStyle}>{lineText}</span>;
                    }
                    if (isHighlighter) {
                      const tilt = lineIdx % 2 === 0 ? '-0.6deg' : '0.4deg';
                      return (
                        <span
                          style={{
                            color: '#111827',
                            background: 'linear-gradient(104deg, rgba(254,240,138,0) 0.9%, rgba(253,224,71,0.92) 2.4%, rgba(254,240,138,0.88) 97%, rgba(254,240,138,0) 99%)',
                            padding: '1px 7px',
                            display: 'inline-block',
                            transform: `rotate(${tilt})`,
                          }}
                        >
                          {lineText}
                        </span>
                      );
                    }
                    if (isDualTone) {
                      if (lineText.includes(':')) {
                        const colonIdx = lineText.indexOf(':');
                        return (
                          <>
                            <span style={{ color: '#0f2b5b' }}>{lineText.slice(0, colonIdx + 1)}</span>
                            <span style={{ color: '#dc2626' }}>{lineText.slice(colonIdx + 1)}</span>
                          </>
                        );
                      }
                      if (totalLines >= 2) {
                        return (
                          <span style={{ color: lineIdx === totalLines - 1 ? '#dc2626' : '#0f2b5b' }}>
                            {lineText}
                          </span>
                        );
                      }
                      const [firstHalf, secondHalf] = splitHeadlineForDualTone(lineText);
                      return (
                        <>
                          <span style={{ color: '#0f2b5b' }}>{firstHalf}</span>
                          {secondHalf && <span style={{ color: '#dc2626' }}>{secondHalf}</span>}
                        </>
                      );
                    }
                    if (lineText.includes(':')) {
                      const colonIdx = lineText.indexOf(':');
                      const beforeColon = lineText.slice(0, colonIdx + 1);
                      const afterColon = lineText.slice(colonIdx + 1);
                      return (
                        <>
                          <span style={{ color: baseInk }}>{beforeColon}</span>
                          {afterColon && <span style={{ color: contrastInk }}>{afterColon}</span>}
                        </>
                      );
                    }
                    if ((colonLineIdx !== -1 && lineIdx > colonLineIdx) || (totalLines === 2 && lineIdx === 1)) {
                      return <span style={{ color: contrastInk }}>{lineText}</span>;
                    }
                    return <span style={{ color: baseInk }}>{lineText}</span>;
                  };

                  const kickerText = (block.kicker || '').trim() || (isReverseRibbon ? hlPreset.defaultKicker : '');
                  const fontWeightValue =
                    /Ramabhadra|Akaya|Ponnala|Ravi Prakash|Tenali|Suranna|Chathura|Lakki|NTR|Mallanna|Dhurjati|Sree/i.test(
                      headlineFontFamily
                    )
                      ? 400
                      : isTraditionalCalligraphy || isHandwritten
                      ? 500
                      : 700;

                  const containerStyle: React.CSSProperties = isInvertedBannerBox
                    ? {
                        backgroundColor: specialTemplate.headerBannerBg || '#1e293b',
                        borderBottom: `2px solid ${specialTemplate.accentRuleColor || '#b45309'}`,
                      }
                    : isReverseRibbon
                    ? {
                        backgroundColor: '#8f1d1d',
                        borderTop: '1px solid #fca5a5',
                        borderBottom: '2.5px solid #facc15',
                        boxShadow: 'inset 0 0 0 2px rgba(254, 240, 138, 0.25)',
                        padding: '10px 10px 7px 10px',
                        position: 'relative',
                      }
                    : isFramedBanner
                    ? {
                        backgroundColor: pageToRender.pageNumber % 2 === 1 ? '#7f1d1d' : '#1e293b',
                        borderBottom: `2.5px solid ${pageToRender.pageNumber % 2 === 1 ? '#d97706' : '#b91c1c'}`,
                        padding: '6px 10px',
                      }
                    : isTechSlate
                    ? {
                        backgroundColor: '#0b253a',
                        border: '1px solid rgba(34, 211, 238, 0.45)',
                        padding: '7px 12px',
                        position: 'relative',
                      }
                    : isClassicBannerRule
                    ? {
                        borderBottom: '3px double #64748b',
                        paddingTop: '2px',
                        paddingBottom: '5px',
                      }
                    : isFestive
                    ? {
                        paddingLeft: '18px',
                        paddingRight: '18px',
                        paddingTop: '2px',
                        paddingBottom: '2px',
                        position: 'relative',
                      }
                    : isSundayFeature
                    ? {
                        paddingLeft: '16px',
                        paddingRight: '16px',
                        paddingTop: '2px',
                        paddingBottom: '2px',
                        position: 'relative',
                      }
                    : hlVariant === 'left_accent_rule'
                    ? {
                        borderLeft: `${effectiveColumnCount <= 1 ? '2.5px' : '3.5px'} solid ${isSpecialBlock && specialTemplate ? specialTemplate.accentRuleColor : (block.topAccentRuleColor || dailyAccentPalette.primary)}`,
                        paddingLeft: effectiveColumnCount <= 1 ? '5px' : '8px',
                        paddingTop: '1px',
                        paddingBottom: '2px',
                      }
                    : hlVariant === 'top_double_rule'
                    ? {
                        borderTop: `3px double ${isSpecialBlock && specialTemplate ? specialTemplate.accentRuleColor : (block.topAccentRuleColor || dailyAccentPalette.primary)}`,
                        paddingTop: '4px',
                        paddingBottom: '2px',
                      }
                    : {
                        borderTop: allowTopMaroonAccent ? `2.5px solid ${block.topAccentRuleColor || dailyAccentPalette.primary}` : undefined,
                        paddingTop: allowTopMaroonAccent ? '4px' : '2px',
                        paddingBottom: '2px',
                        position: 'relative',
                      };

                  return (
                    <div
                      data-story-headline="true"
                      data-hl-variant={hlVariant}
                      className={`mb-1 shrink-0 relative ${
                        isInvertedBannerBox ? '-mx-[9px] px-2.5 py-1.5 mb-1.5' : 'w-full'
                      } ${isLeftAligned && !isReverseRibbon && !isTechSlate && !isFestive && !isSundayFeature ? 'text-left' : 'text-center mx-auto'}`}
                      style={containerStyle}
                    >
                      {/* Reverse Ribbon Breaking Kicker Tag */}
                      {isReverseRibbon && kickerText && (
                        <span
                          className="inline-block absolute -top-2 left-2 px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-wider text-[#111827] bg-[#facc15] shadow-2xs"
                          style={{ transform: 'skewX(-10deg)', fontFamily: bodyFontFamily }}
                        >
                          {kickerText}
                        </span>
                      )}

                      {/* Top Decorative Flourishes */}
                      {isVintageEditorial && <VintageFiligreeDivider color="#64748b" className="mb-0.5" />}
                      {isFestive && <LotusOrnamentDivider color="#d97706" accent="#b91c1c" className="mb-0.5" />}
                      {isClassicBannerRule && block.kicker && (
                        <div
                          className="text-[9.5px] font-semibold tracking-wide text-slate-700 mb-0.5"
                          style={{ fontFamily: bodyFontFamily }}
                        >
                          {block.kicker}
                        </div>
                      )}

                      {/* Ambient Overlay Graphics */}
                      {isTechSlate && <TechSlateFrameChrome />}
                      {isBrushCrime && <CrimeSplatterOverlay />}
                      {isSlantedDynamic && <DynamicSpeedLines color="#0f172a" />}
                      {isSportsAction && <SportsActionSwoosh />}
                      {isCinemaGold && <CinemaSparkleGlints />}
                      {isSundayFeature && <SundayScrollCorners color="#c59b43" />}
                      {isFestive && <FestiveCornerFlourishes color="#d97706" />}

                      <h2
                        className={`w-full relative z-10 ${isLeftAligned && !isReverseRibbon && !isTechSlate && !isFestive && !isSundayFeature ? 'text-left' : 'text-center mx-auto'}`}
                        style={{
                          fontFamily: headlineFontFamily,
                          color: hasSpecialTextEffect ? undefined : baseInk,
                          fontWeight: fontWeightValue,
                          fontSynthesis: 'none',
                          letterSpacing: 'normal',
                          wordSpacing: 'normal',
                        }}
                      >
                        {balanced.lines.map((lineStr, idx) => {
                          const lineFontPx = balanced.lineFontSizesPx?.[idx] || balanced.calibratedFontSizePx;
                          const lineLh = balanced.lineHeights?.[idx] || balanced.lineHeight;
                          const isSingle = balanced.lines.length === 1;
                          const isBottomMain = balanced.lines.length >= 2 && idx === balanced.lines.length - 1;
                          return (
                            <AutoFitHeadlineLine
                              key={idx}
                              baseFontSizePx={lineFontPx}
                              lineHeight={lineLh}
                              isLeftAligned={isLeftAligned && !isReverseRibbon && !isTechSlate && !isFestive && !isSundayFeature}
                              isMainBottomLine={isBottomMain}
                              isSingleLine={isSingle}
                              textKey={`${block.placementId}-${hlVariant}-${idx}-${lineStr}-${availWidth}`}
                            >
                              {renderBalancedLineContent(lineStr, idx, balanced.lines.length)}
                            </AutoFitHeadlineLine>
                          );
                        })}
                      </h2>

                      {/* Bottom Decorative Accents */}
                      {isTraditionalCalligraphy && <BrushUnderlineAccent color="#111827" className="mt-0.5" />}
                      {isVintageEditorial && <VintageFiligreeDivider color="#64748b" className="mt-0.5" />}
                      {isSundayFeature && <LotusOrnamentDivider color="#c59b43" accent="#b45309" className="mt-0.5" />}
                      {isFestive && <LotusOrnamentDivider color="#d97706" accent="#b91c1c" className="mt-0.5" />}
                      {hlVariant === 'underline_focus' && (
                        <div className="h-[2.5px] w-20 bg-red-800 mx-auto mt-1" />
                      )}
                      {hlVariant === 'diamond_divider' && !block.subheadline && (
                        <div className="h-[1px] w-16 bg-slate-300 mx-auto mt-1" />
                      )}
                    </div>
                  );
                };

                // Render Subheadline (Deck) Helper — Clean unboxed editorial decks
                const renderSubheadlineElement = () => {
                  if (!block.subheadline) return null;

                  const isCompactBrief = effectiveColumnCount === 1 && effectiveBlockHeight <= 230;
                  const subFontSize = isIndicScript
                    ? isCompactBrief
                      ? '9.2px'
                      : isLead
                      ? '11.2px'
                      : '10.3px'
                    : '10px';
                  const subLineHeight = isIndicScript ? (isCompactBrief ? '1.20' : '1.30') : '1.24';
                  const deckMargin = isCompactBrief ? 'mb-0.5' : 'mb-1';
                  const cleanSubhead = block.subheadline.replace(/\u200C\s+/g, ' ').trim();

                  if (subheadlineVariant === 'left_rule_deck') {
                    return (
                      <p
                        data-story-subhead="true"
                        className={`font-normal ${deckMargin} pl-2 text-left shrink-0 w-full`}
                        style={{
                          fontFamily: subheadFontFamily,
                          fontSize: subFontSize,
                          color: isSpecialBlock && specialTemplate ? specialTemplate.subheadlineColor : '#7f1d1d',
                          lineHeight: subLineHeight,
                          borderLeft: `2.5px solid ${isSpecialBlock && specialTemplate ? specialTemplate.accentRuleColor : '#b91c1c'}`,
                          fontWeight: 400,
                          fontSynthesis: 'none',
                        }}
                      >
                        {cleanSubhead}
                      </p>
                    );
                  }

                  if (subheadlineVariant === 'hairline_framed_deck') {
                    return (
                      <p
                        data-story-subhead="true"
                        className={`font-normal ${deckMargin} py-0.5 text-center shrink-0 px-1 mx-auto w-full border-y border-slate-200`}
                        style={{
                          fontFamily: subheadFontFamily,
                          fontSize: subFontSize,
                          color: '#1e293b',
                          lineHeight: subLineHeight,
                          fontWeight: 400,
                          fontSynthesis: 'none',
                        }}
                      >
                        {cleanSubhead}
                      </p>
                    );
                  }

                  if (subheadlineVariant === 'navy_pointer_deck') {
                    return (
                      <p
                        data-story-subhead="true"
                        className={`font-normal ${deckMargin} pb-0.5 text-center shrink-0 px-0.5 mx-auto w-full border-b border-slate-200/80`}
                        style={{
                          fontFamily: subheadFontFamily,
                          fontSize: subFontSize,
                          color: '#1e3a8a',
                          lineHeight: subLineHeight,
                          fontWeight: 400,
                          fontSynthesis: 'none',
                        }}
                      >
                        <span className="text-red-700 mr-1 text-[9px]">▸</span>
                        {cleanSubhead}
                      </p>
                    );
                  }

                  return (
                    <p
                      data-story-subhead="true"
                      className={`font-normal ${deckMargin} pb-0.5 text-center shrink-0 px-0.5 mx-auto w-full border-b border-slate-200/70`}
                      style={{
                        fontFamily: subheadFontFamily,
                        fontSize: subFontSize,
                        color: isSpecialBlock && specialTemplate ? specialTemplate.subheadlineColor : '#b91c1c',
                        lineHeight: subLineHeight,
                        fontWeight: 400,
                        fontSynthesis: 'none',
                      }}
                    >
                      {cleanSubhead}
                    </p>
                  );
                };

                // Render Editorial Bullet Deck
                const renderBulletDeck = () => {
                  if (!shouldShowBullets || !block.bulletPoints?.length) return null;
                  const bulletsToShow = isLead && effectiveBlockHeight < 430
                    ? block.bulletPoints.slice(0, 2)
                    : block.bulletPoints;
                  return (
                    <div
                      className="mb-1 px-1.5 py-1 text-slate-900 shrink-0"
                      style={{
                        fontFamily: bodyFontFamily,
                        fontSize: isIndicScript ? (isLead ? '10px' : '9.4px') : '9px',
                        lineHeight: '1.32',
                        breakInside: 'avoid',
                        fontWeight: 400,
                        fontSynthesis: 'none',
                        backgroundColor: isSpecialBlock && specialTemplate ? 'rgba(255,255,255,0.65)' : categoryTheme.tintBgHex,
                        borderLeft: `2.5px solid ${isSpecialBlock && specialTemplate ? specialTemplate.accentRuleColor : categoryTheme.accentHex}`,
                      }}
                    >
                      <ul className="space-y-0.5">
                        {bulletsToShow.map((bp, i) => (
                          <li key={i} className="flex items-start font-normal text-slate-900">
                            <span
                              className="mr-1 text-[8.5px] leading-snug select-none font-normal"
                              style={{ color: isSpecialBlock && specialTemplate ? specialTemplate.accentRuleColor : categoryTheme.accentHex }}
                            >
                              ◆
                            </span>
                            <span>{bp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                };

                const isTwoColTopPhotoArchetype =
                  hasImage &&
                  effectiveColumnCount === 2 &&
                  effectiveImgPlacement === 'top' &&
                  effectiveBlockHeight >= 240;

                // Use Split Lead Archetype ONLY on Page 1 Lead story (and always with Photo+Headline on the left)
                const isSplitLeadArchetype =
                  hasImage &&
                  isLead &&
                  pageToRender.pageNumber === 1 &&
                  effectiveColumnCount >= 5 &&
                  effectiveImgPlacement !== 'top' &&
                  effectiveImgPlacement !== 'middle';

                // 2D Area-Conservation Integer Column Partitioning (`photoCols + sideCols === effectiveInternalCols`):
                // Dynamically selects photoCols directly from fixed broadsheet geometry vs. story text volume so
                // the side photo absorbs exact excess area instead of leaving half-empty columns or bottom voids!
                const singleColWidthPx = Math.max(
                  100,
                  (block.width - 16 - Math.max(0, effectiveInternalCols - 1) * 13) / Math.max(1, effectiveInternalCols)
                );
                const estHeaderChromeH = isLead ? 124 : effectiveColumnCount >= 4 ? 104 : 88;
                const estBodyAvailH = Math.max(130, effectiveBlockHeight - estHeaderChromeH);
                const estCharsPerLine = isIndicScript
                  ? Math.max(11, (singleColWidthPx - 4) / 7.55)
                  : Math.max(18, (singleColWidthPx - 4) / 4.75);
                const estLineHeightPx = uniformBodyFontPx * uniformBodyLineHeight;
                const estTextColPx =
                  (Math.ceil(fullBlockTextLen / estCharsPerLine) +
                    (formattedDateline ? 1 : 0) +
                    (shouldShowBullets && block.bulletPoints?.length ? block.bulletPoints.length * 2.2 : 0)) *
                  estLineHeightPx;
                const totalBodyColPx = effectiveInternalCols * estBodyAvailH;
                const targetPhotoColPx = Math.max(0, totalBodyColPx - estTextColPx);

                const underPhotoCols = (() => {
                  if (effectiveInternalCols <= 2) return 1;
                  if (effectiveInternalCols === 3) {
                    // Upgrade 3-col stories from 1-col sliver to 2-col editorial side photo whenever 1 col
                    // cannot absorb the vertical slack (prevents bottom-left white voids on 3-col stories!)
                    if (targetPhotoColPx > estBodyAvailH * 0.88) return 2;
                    return (block.priority?.editorialPriority ?? 0) >= 9 && effectiveBlockHeight >= 420 ? 2 : 1;
                  }
                  if (effectiveInternalCols === 4) {
                    if (targetPhotoColPx > estBodyAvailH * 1.92 && estTextColPx < estBodyAvailH * 1.95) return 3;
                    return 2;
                  }
                  if (effectiveInternalCols === 5) {
                    // If even a full-height 3-col photo leaves significant empty space in the 2 right columns,
                    // widen side photo to 4 cols (leaving 1 crisp side col + balanced wrap beneath)
                    if (targetPhotoColPx > estBodyAvailH * 2.95 && estTextColPx < estBodyAvailH * 1.85) return 4;
                    return 3;
                  }
                  if (effectiveInternalCols === 6) {
                    return targetPhotoColPx > estBodyAvailH * 2.95 ? 4 : 3;
                  }
                  if (effectiveInternalCols >= 8 && fullBlockTextLen < 1250) return 4;
                  if (effectiveInternalCols === 7 && fullBlockTextLen < 1100) return 4;
                  return 3;
                })();
                const sideCols = Math.max(1, effectiveInternalCols - underPhotoCols);

                const photoZoneWidthPx = Math.round(
                  ((block.width - 16) * underPhotoCols) / Math.max(1, effectiveInternalCols)
                );

                const topPhotoWidthPx = Math.max(140, block.width - 16);
                const topPhotoImgH =
                  effectiveColumnCount >= 2
                    ? effectiveBlockHeight >= 400
                      ? 310
                      : effectiveBlockHeight >= 310
                      ? 260
                      : 220
                    : effectiveBlockHeight >= 260
                    ? 205
                    : 165;

                const isTopBanner =
                  hasImage &&
                  (effectiveImgPlacement === 'top' ||
                    isTwoColTopPhotoArchetype ||
                    effectiveColumnCount <= 3 ||
                    sideCols < 2);

                // =========================================================================
                // VARIED BROADSHEET PHOTO LAYOUT MODES (Matching Real Paper Composition):
                // - 3+ Col Left/Right Wrap or Split Lead -> FittedTwoZonePhotoStory (photo beside text + multi-col deck below)
                // - 2+ Col Panoramic Banner -> Top Banner Photo + Unified Multi-Column Stream
                // - 1 Col Standard/Brief -> Aspect-Safe In-Column Top Photo + Single Column Flow
                // =========================================================================
                const useTwoZonePhotoWrap =
                  hasImage &&
                  effectiveColumnCount >= 3 &&
                  effectiveBlockHeight >= (effectiveColumnCount >= 6 ? 200 : 310) &&
                  fullBlockTextLen >= (effectiveColumnCount >= 6 ? 480 : 620) &&
                  (effectiveImgPlacement === 'left' ||
                    effectiveImgPlacement === 'right' ||
                    isSplitLeadArchetype);
                const useTopHeroBanner = hasImage && !useTwoZonePhotoWrap && effectiveColumnCount >= 2;
                const useInColumnFloatPhoto = hasImage && !useTwoZonePhotoWrap && !useTopHeroBanner;
                const spanPhotoBounds = getPhotoHeightBounds(effectiveColumnCount);
                const maxSafePhotoRoom = Math.max(92, effectiveBlockHeight - 98);
                const rawBannerPhotoH = block.imageHeight
                  ? Math.min(maxSafePhotoRoom, Math.round(spanPhotoBounds.maxH * 1.30), Math.max(96, block.imageHeight))
                  : isLead
                  ? Math.min(maxSafePhotoRoom, Math.round(spanPhotoBounds.maxH * 1.25), Math.max(spanPhotoBounds.defaultH, Math.round(effectiveBlockHeight * 0.54)))
                  : Math.min(maxSafePhotoRoom, Math.round(spanPhotoBounds.maxH * 1.25), Math.max(Math.min(spanPhotoBounds.minH, maxSafePhotoRoom), Math.round(effectiveBlockHeight * 0.50)));
                const bannerPhotoH = rawBannerPhotoH;
                const inColPhotoH = block.imageHeight
                  ? Math.min(maxSafePhotoRoom, 270, Math.max(94, block.imageHeight))
                  : Math.min(maxSafePhotoRoom, 240, Math.max(94, Math.round(effectiveBlockHeight * 0.48)));

                const authenticImageCaption = filterAuthenticPhotoCaption(block.imageCaption);
                const blockImgAnalysis = block.imageUrl ? imageAnalysisMap[block.imageUrl] : undefined;
                const inColPhotoW = Math.max(96, Math.round(block.width / Math.max(1, effectiveInternalCols)));
                const inColFrame = blockImgAnalysis
                  ? computeFaceSafeFrame(blockImgAnalysis, inColPhotoW, inColPhotoH, 84, Math.max(inColPhotoH, 240))
                  : null;
                const inColFinalH = inColFrame ? inColFrame.safeHeightPx : inColPhotoH;
                const inColPhotoFigure = useInColumnFloatPhoto ? (
                  <figure
                    data-story-photo-wrap="true"
                    className="w-full mb-1.5 overflow-hidden border border-slate-400/80 bg-white"
                    style={{ breakInside: 'avoid' }}
                  >
                    <img
                      data-story-photo="true"
                      data-base-height={inColFinalH}
                      data-base-max-width="100"
                      src={getOptimizedPhotoUrl(block.imageUrl, inColPhotoW)}
                      alt={effectiveTitleText}
                      loading="eager"
                      crossOrigin={proxiedImageUrls.has(block.imageUrl || '') || (block.imageUrl || '').startsWith('data:') || (block.imageUrl || '').includes('firebasestorage.googleapis.com') ? 'anonymous' : undefined}
                      referrerPolicy="no-referrer"
                      onLoad={(e) => {
                        handleDesignerImageLoad(block.imageUrl, e.currentTarget);
                      }}
                      onError={() => {
                        handleDesignerImageError(block.imageUrl);
                      }}
                      style={{
                        width: '100%',
                        maxWidth: '100%',
                        height: `${inColFinalH}px`,
                        maxHeight: `${inColFinalH}px`,
                        objectFit: inColFrame ? inColFrame.objectFit : 'cover',
                        objectPosition: inColFrame ? inColFrame.objectPosition : '50% 18%',
                      }}
                      className="w-full block"
                    />
                    {authenticImageCaption && (
                      <figcaption
                        className="w-full text-[7.5px] text-slate-700 italic px-1.5 py-0.5 leading-tight font-normal text-left bg-white border-t border-slate-200"
                        style={{ fontFamily: bodyFontFamily }}
                      >
                        {authenticImageCaption}
                      </figcaption>
                    )}
                  </figure>
                ) : null;

                if (useTwoZonePhotoWrap) {
                  // Compute 2D area-targeted initial photo height directly from fixed broadsheet geometry
                  const areaTargetPhotoH =
                    underPhotoCols > 0 ? Math.round(targetPhotoColPx / underPhotoCols) - 24 : 180;
                  const maxTwoZoneStartH = Math.max(spanPhotoBounds.minH, Math.round(estBodyAvailH - 64));
                  const twoZonePhotoH = Math.min(
                    maxTwoZoneStartH,
                    Math.max(
                      spanPhotoBounds.minH,
                      Math.max(
                        block.imageHeight || Math.round(effectiveBlockHeight * 0.45),
                        Math.min(maxTwoZoneStartH, areaTargetPhotoH)
                      )
                    )
                  );
                  const twoZoneFrame = blockImgAnalysis
                    ? computeFaceSafeFrame(blockImgAnalysis, photoZoneWidthPx, twoZonePhotoH, 96, Math.max(twoZonePhotoH, maxTwoZoneStartH))
                    : null;
                  const twoZoneFinalH = twoZoneFrame ? twoZoneFrame.safeHeightPx : twoZonePhotoH;
                  const twoZonePhotoFigure = (
                    <figure
                      data-story-photo-wrap="true"
                      className="w-full overflow-hidden border border-slate-400/80 bg-white flex flex-col"
                    >
                      <img
                        data-story-photo="true"
                        data-base-height={twoZoneFinalH}
                        data-base-max-width="100"
                        src={getOptimizedPhotoUrl(block.imageUrl, photoZoneWidthPx)}
                        alt={effectiveTitleText}
                        loading="eager"
                        crossOrigin={proxiedImageUrls.has(block.imageUrl || '') || (block.imageUrl || '').startsWith('data:') || (block.imageUrl || '').includes('firebasestorage.googleapis.com') ? 'anonymous' : undefined}
                        referrerPolicy="no-referrer"
                        onLoad={(e) => {
                          handleDesignerImageLoad(block.imageUrl, e.currentTarget);
                        }}
                        onError={() => {
                          handleDesignerImageError(block.imageUrl);
                        }}
                        style={{
                          width: '100%',
                          maxWidth: '100%',
                          height: `${twoZoneFinalH}px`,
                          maxHeight: `${twoZoneFinalH}px`,
                          objectFit: twoZoneFrame ? twoZoneFrame.objectFit : 'cover',
                          objectPosition: twoZoneFrame ? twoZoneFrame.objectPosition : '50% 18%',
                        }}
                        className="w-full block"
                      />
                      {authenticImageCaption && (
                        <figcaption
                          className="w-full text-[7.5px] text-slate-700 italic px-1.5 py-0.5 leading-tight font-normal text-left bg-white border-t border-slate-200"
                          style={{ fontFamily: bodyFontFamily }}
                        >
                          {authenticImageCaption}
                        </figcaption>
                      )}
                    </figure>
                  );

                  return (
                    <>
                      {renderHeadlineElement()}
                      {renderSubheadlineElement()}
                      <FittedTwoZonePhotoStory
                        sentences={uniqueStorySentences}
                        isPhotoRight={effectiveImgPlacement === 'right'}
                        totalCols={effectiveInternalCols}
                        photoCols={underPhotoCols}
                        sideCols={sideCols}
                        baseFontSizePx={uniformBodyFontPx}
                        baseLineHeight={uniformBodyLineHeight}
                        fontFamily={bodyFontFamily}
                        photoHeaderElements={twoZonePhotoFigure}
                        leadingElements={
                          <>
                            {inlineCalloutElements}
                            {renderBulletDeck()}
                          </>
                        }
                        datelineElement={formattedDateline}
                        trailingElements={inlineContinuedOn}
                        pinnedBadge={pinnedContinuedOnBadge}
                        allowFullStoryFit={allowFullStoryFit}
                        layoutKey={`${block.placementId}-${effectiveBlockHeight}-${block.width}`}
                      />
                    </>
                  );
                }

                const detectedAspect =
                  (block.imageUrl ? imageAspectMap[block.imageUrl] : undefined) ||
                  (typeof (block as any).imageAspectRatio === 'number' ? (block as any).imageAspectRatio : undefined);
                const usePortraitSidePreview = Boolean(
                  useTopHeroBanner &&
                    block.width >= 260 &&
                    typeof detectedAspect === 'number' &&
                    detectedAspect < 1.15 &&
                    uniqueStorySentences.length > 0
                );
                const portraitSideImgH = Math.max(
                  115,
                  Math.min(
                    Math.max(150, effectiveBlockHeight - 78),
                    Math.round((block.width * 0.42) / Math.max(0.55, detectedAspect || 0.85))
                  )
                );

                return (
                  <>
                    {/* 1. Multi-Line Main Headline (ALWAYS FIRST!) */}
                    {renderHeadlineElement()}

                    {/* 2. Clean Unboxed Subheadline Deck */}
                    {renderSubheadlineElement()}

                    {usePortraitSidePreview ? (
                      /* 3A. Portrait / Square Photo Side-by-Side Row (matches Chromium PDF 1:1 with zero white sidebars!) */
                      <div className="flex-1 min-h-0 flex gap-2.5 items-stretch">
                        <div
                          data-story-photo-wrap="true"
                          className="shrink-0 overflow-hidden flex flex-col border border-slate-400/80 bg-white self-start"
                          style={{
                            width: `calc(${(100 / Math.max(2, effectiveColumnCount)).toFixed(2)}% - 6px)`,
                            breakInside: 'avoid',
                          }}
                        >
                          <img
                            data-story-photo="true"
                            data-base-height={portraitSideImgH}
                            src={getOptimizedPhotoUrl(block.imageUrl, Math.round(block.width / Math.max(2, effectiveColumnCount)))}
                            alt={effectiveTitleText}
                            loading="eager"
                            crossOrigin={proxiedImageUrls.has(block.imageUrl || '') || (block.imageUrl || '').startsWith('data:') || (block.imageUrl || '').includes('firebasestorage.googleapis.com') ? 'anonymous' : undefined}
                            referrerPolicy="no-referrer"
                            onLoad={(e) => {
                              handleDesignerImageLoad(block.imageUrl, e.currentTarget);
                            }}
                            onError={() => {
                              handleDesignerImageError(block.imageUrl);
                            }}
                            style={(() => {
                              const pW = Math.max(92, Math.round(block.width / Math.max(2, effectiveColumnCount)) - 8);
                              const pFrame = blockImgAnalysis
                                ? computeFaceSafeFrame(blockImgAnalysis, pW, portraitSideImgH, 96, Math.max(portraitSideImgH, 240))
                                : null;
                              const pH = pFrame ? pFrame.safeHeightPx : portraitSideImgH;
                              return {
                                width: '100%',
                                height: `${pH}px`,
                                maxHeight: `${pH}px`,
                                objectFit: pFrame ? pFrame.objectFit : 'cover',
                                objectPosition: pFrame ? pFrame.objectPosition : '50% 16%',
                              };
                            })()}
                            className="w-full block"
                          />
                          {authenticImageCaption && (
                            <div
                              className="w-full text-[7.5px] text-slate-700 italic px-1.5 py-0.5 leading-tight font-normal text-left shrink-0 bg-white border-t border-slate-200"
                              style={{ fontFamily: bodyFontFamily }}
                            >
                              {authenticImageCaption}
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                          <FittedSingleZoneMultiColStory
                            sentences={uniqueStorySentences}
                            columnCount={Math.max(1, effectiveColumnCount - 1)}
                            columnGap="12px"
                            baseFontSizePx={uniformBodyFontPx}
                            baseLineHeight={uniformBodyLineHeight}
                            fontFamily={bodyFontFamily}
                            allowFullStoryFit={allowFullStoryFit}
                            leadingElements={
                              <>
                                {inlineCalloutElements}
                                {renderBulletDeck()}
                              </>
                            }
                            datelineElement={formattedDateline}
                            trailingElements={inlineContinuedOn}
                            pinnedBadge={pinnedContinuedOnBadge}
                            layoutKey={`${block.placementId}-pside-${effectiveBlockHeight}-${block.width}`}
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* 3B. Lead / Wide Story Photo Banner (Below Headline & Subheadline) */}
                        {useTopHeroBanner && (
                          <div
                            data-story-photo-wrap="true"
                            data-story-photo-top="true"
                            className="mb-1.5 w-full overflow-hidden shrink-0 flex flex-col border border-slate-400/80 bg-white"
                            style={{ breakInside: 'avoid' }}
                          >
                            <img
                              data-story-photo="true"
                              data-base-height={bannerPhotoH}
                              data-base-max-width="100"
                              src={getOptimizedPhotoUrl(block.imageUrl, topPhotoWidthPx)}
                              alt={effectiveTitleText}
                              loading="eager"
                              crossOrigin={proxiedImageUrls.has(block.imageUrl || '') || (block.imageUrl || '').startsWith('data:') || (block.imageUrl || '').includes('firebasestorage.googleapis.com') ? 'anonymous' : undefined}
                              referrerPolicy="no-referrer"
                              onLoad={(e) => {
                                handleDesignerImageLoad(block.imageUrl, e.currentTarget);
                              }}
                              onError={() => {
                                handleDesignerImageError(block.imageUrl);
                              }}
                              style={(() => {
                                const bFrame = blockImgAnalysis
                                  ? computeFaceSafeFrame(blockImgAnalysis, topPhotoWidthPx, bannerPhotoH, 84, Math.max(bannerPhotoH, maxSafePhotoRoom))
                                  : null;
                                const bH = bFrame ? bFrame.safeHeightPx : bannerPhotoH;
                                return {
                                  width: '100%',
                                  maxWidth: '100%',
                                  height: `${bH}px`,
                                  maxHeight: `${bH}px`,
                                  objectFit: bFrame ? bFrame.objectFit : 'cover',
                                  objectPosition: bFrame ? bFrame.objectPosition : '50% 18%',
                                };
                              })()}
                              className="w-full block"
                            />
                            {authenticImageCaption && (
                              <div
                                className="w-full text-[7.5px] text-slate-700 italic px-1.5 py-0.5 leading-tight font-normal text-left shrink-0 bg-white border-t border-slate-200"
                                style={{ fontFamily: bodyFontFamily }}
                              >
                                {authenticImageCaption}
                              </div>
                            )}
                          </div>
                        )}

                        {/* 4. SINGLE UNIFIED MULTI-COLUMN STREAM across all columns */}
                        <FittedSingleZoneMultiColStory
                          sentences={uniqueStorySentences}
                          columnCount={effectiveInternalCols}
                          columnGap="13px"
                          baseFontSizePx={uniformBodyFontPx}
                          baseLineHeight={uniformBodyLineHeight}
                          fontFamily={bodyFontFamily}
                          allowFullStoryFit={allowFullStoryFit}
                          leadingElements={
                            <>
                              {inColPhotoFigure}
                              {inlineCalloutElements}
                              {renderBulletDeck()}
                            </>
                          }
                          datelineElement={formattedDateline}
                          trailingElements={inlineContinuedOn}
                          pinnedBadge={pinnedContinuedOnBadge}
                          layoutKey={`${block.placementId}-${effectiveBlockHeight}-${block.width}`}
                        />
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          );
          });
        })()}

        {/* 3. REALISTIC PRINT ADVERTISEMENTS (Half-Page, Quarter-Page & Column-Centimeter Display Ads; skip Page 1 ear ads rendered inside masthead) */}
        {(pageToRender.adPlacements || [])
          .filter((ad) => {
            if (pageToRender.pageNumber !== 1) return true;
            const ext = ad as AdvertisementPlacement & { slotType?: string; position?: string; adName?: string };
            const desc = `${ad.placementId || ''} ${ext.slotType || ''} ${ext.position || ''} ${ad.sponsorLabel || ''} ${ext.adName || ''}`;
            const isEarSlot =
              /ear|masthead/i.test(desc) ||
              (typeof ad.y === 'number' && ad.y < 180 && typeof ad.height === 'number' && ad.height <= 165);
            return !isEarSlot;
          })
          .map((ad) => {
          const isHalfPageAd = ad.columnSpan >= 6 || ad.placementId.includes('half-page');
          const isQuarterPageAd = (ad.columnSpan === 4 && ad.height >= 400) || ad.placementId.includes('quarter-page');
          const isJewelAd = ad.placementId.includes('jewel');
          const isAutoAd = ad.placementId.includes('auto');
          const isCmrAd = ad.placementId.includes('cmr');

          return (
            <div
              key={ad.placementId}
              data-ad-block="true"
              className="absolute bg-white border-2 border-slate-900 overflow-hidden z-10 newspaper-canvas-sheet font-telugu select-none"
              style={{
                top: `${ad.y}px`,
                left: `${ad.x}px`,
                width: `${ad.width}px`,
                height: `${ad.height}px`,
                boxSizing: 'border-box',
                fontWeight: 400,
                fontSynthesis: 'none',
              }}
            >
              {/* A. HALF-PAGE MEGA DISPLAY AD (Page 3: 8 Columns × 25cm Luxury Real Estate / Villa Project Ad) */}
              {isHalfPageAd ? (
                <div className="w-full h-full flex flex-col justify-between bg-gradient-to-r from-[#0f172a] via-[#1e293b] to-[#0f172a] text-white relative overflow-hidden">
                  {/* Top Sponsor Header Ribbon */}
                  <div className="bg-amber-400 text-slate-950 px-4 py-1.5 flex items-center justify-between border-b-2 border-amber-600 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="bg-red-800 text-white text-[10px] px-2 py-0.5">★ APARNA LUXURY REALTY ★</span>
                      <span className="text-[13px] text-slate-950">Aparna Constructions — 28 Years of Building Trust & Excellence</span>
                    </div>
                    <span className="text-[9.5px] bg-slate-950 text-amber-300 px-2.5 py-0.5">
                      HALF-PAGE DISPLAY AD (8 COLS × 25 CM)
                    </span>
                  </div>

                  {/* Main Split Content: Left Marketing Copy & Pricing + Right Full-Bleed Architectural Photography */}
                  <div className="flex-1 min-h-0 grid grid-cols-12 gap-4 p-4 items-stretch">
                    <div className="col-span-6 flex flex-col justify-between bg-slate-900/90 border border-amber-400/50 p-4">
                      <div>
                        <div className="inline-block bg-red-700 text-amber-200 text-[11px] px-2.5 py-0.5 mb-2 font-semibold">
                          MEGA LAUNCH AT FINANCIAL DISTRICT & PRIME BOULEVARD!
                        </div>
                        <h3
                          className="text-[30px] text-amber-300 leading-tight mb-2 font-bold"
                          style={{ fontFamily: "'Cinzel', serif" }}
                        >
                          Aparna Sun-Stone Luxury Gated Community Villas & Smart Homes
                        </h3>
                        <p className="text-[13px] text-slate-200 leading-relaxed mb-3">
                          Sprawling over 100 acres of lush greenery with Olympic-class clubhouse, swimming pools, indoor sports arena, solar power, and 24x7 5-tier security in 3 & 4 BHK luxury residences.
                        </p>

                        <div className="grid grid-cols-2 gap-2.5 text-[11.5px] text-amber-100 border-t border-slate-700 pt-2.5">
                          <div>✦ RERA Approved & 100% Clear Titles</div>
                          <div>✦ 80% Open Green Landscaped Gardens</div>
                          <div>✦ Direct 3-minute access to Express Highway</div>
                          <div>✦ 90% Pre-approved Home Loans Available</div>
                        </div>
                      </div>

                      <div className="bg-amber-400 text-slate-950 p-2.5 flex items-center justify-between mt-3">
                        <div>
                          <div className="text-[10px] text-red-900 font-semibold">Starting Price:</div>
                          <div className="text-[22px] text-slate-950 leading-none font-bold">₹ 1.45 Cr* <span className="text-[11px] font-normal">onwards</span></div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-slate-800 font-semibold">Book Site Visit Today:</div>
                          <div className="text-[18px] font-mono text-red-900 leading-none font-bold">📞 1800-4455-8899 / 91000 22334</div>
                        </div>
                      </div>
                    </div>

                    <div className="col-span-6 h-full flex flex-col gap-2 overflow-hidden">
                      <div className="flex-1 min-h-0 relative border-2 border-amber-400/70 overflow-hidden">
                        <img
                          src={ad.imageUrl || NEWSPAPER_PHOTO_FALLBACK}
                          alt={ad.sponsorLabel}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-2 right-2 bg-slate-950/85 text-amber-300 text-[10px] px-2.5 py-1 border border-amber-400">
                          RERA Regd. No: P02400004891 • www.aparnaconstructions.com
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Address & Offer Footer */}
                  <div className="bg-red-900 text-white px-4 py-1.5 text-[10.5px] flex items-center justify-between shrink-0">
                    <span>Corporate Office: Astral Heights, Road No. 1, Banjara Hills, Hyderabad - 500034</span>
                    <span className="text-amber-300 font-semibold">★ Special Launch Benefit: Gold Coin on Spot Booking & Zero Registration Fee ★</span>
                  </div>
                </div>
              ) : isQuarterPageAd ? (
                /* B. QUARTER-PAGE DISPLAY AD (Page 2: 4 Columns × 24cm State Bank of India Retail Banking Ad) */
                <div className="w-full h-full flex flex-col justify-between bg-[#f0f9ff] border border-sky-800 text-slate-950 overflow-hidden">
                  <div className="bg-[#0369a1] text-white px-3 py-1.5 flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-white text-[#0369a1] flex items-center justify-center text-[11px]">●</span>
                      <span className="text-[13px] font-bold">STATE BANK OF INDIA (SBI)</span>
                    </div>
                    <span className="text-[8.5px] bg-amber-300 text-slate-950 px-2 py-0.5 font-bold">
                      QUARTER-PAGE AD (4 COLS × 24 CM)
                    </span>
                  </div>

                  <div className="p-3 flex-1 min-h-0 flex flex-col justify-between">
                    <div className="text-center border-b border-sky-200 pb-2">
                      <div className="text-[10.5px] text-red-800 font-semibold">The Banker to Every Indian — Making Dreams Come True</div>
                      <h3 className="text-[24px] text-[#0c4a6e] leading-tight mt-0.5 font-bold" style={{ fontFamily: "'Cinzel', serif" }}>
                        SBI Festive Utsav — Grand Carnival for Home, Auto & Gold Loans
                      </h3>
                    </div>

                    <div className="grid grid-cols-12 gap-3 my-2 flex-1 min-h-0 items-center">
                      <div className="col-span-6 h-full max-h-[210px] border border-sky-300 overflow-hidden bg-white">
                        <img
                          src={ad.imageUrl || NEWSPAPER_PHOTO_FALLBACK}
                          alt="SBI Home Loan Ad"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="col-span-6 flex flex-col justify-between space-y-2 text-left">
                        <div className="bg-white border-l-4 border-red-700 p-2 shadow-2xs">
                          <div className="text-[10px] text-slate-600 font-semibold">SBI Home Loan Interest Rate:</div>
                          <div className="text-[20px] text-red-800 leading-none font-bold">8.35% p.a.* <span className="text-[9.5px] text-slate-700 font-normal">onwards</span></div>
                        </div>
                        <div className="bg-white border-l-4 border-[#0369a1] p-2 shadow-2xs">
                          <div className="text-[10px] text-slate-600 font-semibold">Car & EV Vehicle Loans:</div>
                          <div className="text-[18px] text-[#0369a1] leading-none font-bold">8.65% p.a.* • 100% Processing Fee Waiver!</div>
                        </div>
                        <div className="bg-amber-100 border border-amber-400 p-1.5 text-[10px] text-slate-900 font-medium">
                          ✦ In-principle loan approval within 15 minutes via YONO SBI App!
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#0c4a6e] text-white px-3 py-1.5 flex items-center justify-between text-[10px]">
                      <span>Visit your nearest SBI branch • Toll Free: 1800 1234 / 1800 2100</span>
                      <span className="text-amber-300 font-mono font-bold">bank.sbi</span>
                    </div>
                  </div>
                </div>
              ) : isJewelAd ? (
                /* C. COLUMN-CENTIMETER SOLUS AD 1 (Page 1: 3 Cols × 15cm Lalitha Jewellery Ad) */
                <div className="w-full h-full flex flex-col justify-between bg-[#fffbeb] border border-amber-600 text-slate-950 overflow-hidden">
                  <div className="bg-red-800 text-white px-2.5 py-1 flex items-center justify-between shrink-0">
                    <span className="text-[11px] font-bold">★ LALITHA JEWELLERY MART</span>
                    <span className="text-[8px] bg-amber-300 text-slate-950 px-1.5 py-0.2 font-bold">3 COL × 15 CM AD</span>
                  </div>
                  <div className="p-2 flex-1 min-h-0 flex gap-2.5 items-center">
                    <img
                      src={ad.imageUrl}
                      alt={ad.sponsorLabel}
                      className="w-[46%] h-full max-h-[210px] object-cover border border-amber-500 shrink-0"
                    />
                    <div className="flex-1 flex flex-col justify-between h-full py-0.5 text-left">
                      <div>
                        <div className="bg-amber-300 text-red-950 text-[9.5px] px-1.5 py-0.5 inline-block mb-1 font-bold">
                          BIS 916 Hallmark Jewellery Grand Festival
                        </div>
                        <h4 className="text-[18px] text-red-900 leading-tight mb-1 font-bold">
                          Special 4% Making Charges (VA) on Certified Gold Jewellery!
                        </h4>
                        <p className="text-[9.5px] text-slate-800 leading-snug">
                          Special ₹50/g extra exchange bonus on old gold. Flat ₹15,000/- off per carat on certified diamonds!
                        </p>
                      </div>
                      <div className="bg-red-900 text-amber-200 px-2 py-1 text-[9px] leading-tight">
                        <div>Central Plaza • Metro Towers • City Center • Prime Boulevard</div>
                        <div className="text-white font-mono mt-0.5">📞 040-2331 1166 • www.lalithajewellery.com</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : isAutoAd ? (
                /* D. COLUMN-CENTIMETER AD 2 (Page 4: 2 Cols × 18cm Tata Motors EV / SUV Ad) */
                <div className="w-full h-full flex flex-col justify-between bg-slate-950 text-white overflow-hidden">
                  <div className="bg-sky-700 text-white px-2.5 py-1 flex items-center justify-between text-[9.5px] shrink-0 font-bold">
                    <span>TATA MOTORS • CONNECTING ASPIRATIONS</span>
                    <span className="bg-amber-300 text-slate-950 px-1 py-0.2 text-[7.5px]">2 COL × 18 CM AD</span>
                  </div>
                  <div className="relative h-[155px] w-full shrink-0 overflow-hidden border-b border-sky-800">
                    <img
                      src={ad.imageUrl}
                      alt={ad.sponsorLabel}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-1.5 left-1.5 bg-red-700 text-white text-[8.5px] px-2 py-0.5 font-bold">
                      5-Star Bharat NCAP Safety Rating
                    </div>
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between text-center">
                    <div>
                      <h4 className="text-[19px] text-amber-300 leading-tight font-bold">
                        The All-New TATA CURVV EV & NEXON
                      </h4>
                      <p className="text-[9.5px] text-slate-300 mt-1 leading-snug">
                        Up to 502 km* certified range on a single charge! Festive exchange benefits up to ₹65,000 + Complimentary Home Wallbox Charger.
                      </p>
                    </div>
                    <div className="bg-amber-400 text-slate-950 py-1 px-2 text-[11px] font-bold">
                      Starting Price: ₹ 12.49 Lakh* (Ex-Showroom)
                    </div>
                    <div className="text-[8.5px] text-sky-200 border-t border-slate-800 pt-1 font-mono">
                      Authorized Dealerships Nationwide • 📞 1800 209 8282
                    </div>
                  </div>
                </div>
              ) : isCmrAd ? (
                /* E. COLUMN-CENTIMETER AD 3 (Page 4: 2 Cols × 18cm CMR Shopping Mall Wedding & Silk Ad) */
                <div className="w-full h-full flex flex-col justify-between bg-[#fff1f2] text-slate-950 overflow-hidden">
                  <div className="bg-rose-900 text-amber-200 px-2.5 py-1 flex items-center justify-between text-[9.5px] shrink-0 font-bold">
                    <span>★ CMR SHOPPING MALL & SILKS</span>
                    <span className="bg-white text-rose-950 px-1 py-0.2 text-[7.5px]">2 COL × 18 CM AD</span>
                  </div>
                  <div className="relative h-[155px] w-full shrink-0 overflow-hidden border-b border-rose-300">
                    <img
                      src={ad.imageUrl}
                      alt={ad.sponsorLabel}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-1.5 right-1.5 bg-amber-300 text-rose-950 text-[8.5px] px-2 py-0.5 font-bold">
                      Annual Festive Mega Sale
                    </div>
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between text-center">
                    <div>
                      <h4 className="text-[19px] text-rose-900 leading-tight font-bold">
                        Pure Kanchipuram Silks, Wedding Lehengas & Ethnic Wear
                      </h4>
                      <p className="text-[9.5px] text-slate-800 mt-1 leading-snug">
                        Flat 35% discount on Bridal Kanjeevaram Sarees, Designer Lehengas, Men's Sherwanis, and Kids Festive Wear!
                      </p>
                    </div>
                    <div className="bg-rose-800 text-white py-1 px-2 text-[10.5px] font-bold">
                      Free Pure Silver Coin on purchases above ₹10,000!
                    </div>
                    <div className="text-[8.5px] text-rose-950 border-t border-rose-200 pt-1 font-mono">
                      Flagship Stores Across Major Cities • 📞 1800 425 6677
                    </div>
                  </div>
                </div>
              ) : (() => {
                const displayAdSponsor =
                  !isTelugu && /[\u0C00-\u0C7F]/.test(ad.sponsorLabel || '')
                    ? 'Manepally Jewellers & Bullion'
                    : ad.sponsorLabel || (isTelugu ? 'వాణిజ్య ప్రకటన' : 'Commercial Advertisement');
                const computedAdCols = Math.max(
                  1,
                  Math.min(
                    grid.columnCount,
                    Math.round((ad.width + grid.gutterWidth) / (grid.columnWidth + grid.gutterWidth))
                  )
                );
                const displayAdCols = ad.width > 0 ? computedAdCols : Math.max(1, ad.columnSpan || 2);
                return (
                /* F. CUSTOM UPLOADED OR STRUCTURED PRINT DISPLAY AD (Never render empty dark bar!) */
                <div className="w-full h-full relative flex flex-col justify-between bg-[#fffdf7] border border-amber-700/70 text-slate-950 overflow-hidden">
                  {ad.imageUrl ? (
                    <img
                      src={ad.imageUrl}
                      alt={displayAdSponsor}
                      className="w-full flex-1 min-h-0 object-contain bg-white"
                    />
                  ) : (
                    <div className="flex-1 min-h-0 flex flex-col justify-between p-3 text-center bg-gradient-to-b from-[#fffbeb] via-white to-[#fef3c7]/50">
                      <div className="text-[8.5px] font-bold uppercase tracking-widest text-amber-800 border-b border-amber-300 pb-1">
                        {isTelugu ? 'ప్రకటన • ప్రత్యేక వాణిజ్య స్లాట్' : 'DISPLAY ADVERTISEMENT'}
                      </div>
                      <div className="my-auto py-1.5 flex flex-col items-center gap-1.5">
                        <div className="text-[17px] font-bold text-red-900 leading-snug">
                          {displayAdSponsor}
                        </div>
                        <div className="text-[10px] text-slate-700 max-w-[92%] leading-snug">
                          {isTelugu
                            ? 'బ్రాండ్ ప్రచారం, పండుగ ప్రత్యేక ఆఫర్లు మరియు స్థానిక వ్యాపార ప్రకటనల కోసం సంప్రదించండి.'
                            : 'Prime print showcase space reserved for display campaigns and regional retail editions.'}
                        </div>
                      </div>
                      <div className="bg-amber-200/80 text-red-950 text-[9px] font-semibold px-2.5 py-1 border border-amber-400">
                        {isTelugu ? '916 హాల్‌మార్క్ & ప్రత్యేక శ్రేణి' : 'Booking Desk • 1800-425-NEWS'}
                      </div>
                    </div>
                  )}
                  <div className="bg-slate-900 text-white text-[8.5px] px-2 py-1 flex items-center justify-between shrink-0">
                    <span className="truncate font-semibold">{displayAdSponsor}</span>
                    <span className="text-amber-300 text-[7.5px] ml-2 shrink-0">AD • {displayAdCols} COLS</span>
                  </div>
                </div>
                );
              })()}
            </div>
          );
        })}

        {/* 3B. EXACT-FIT PRINT EDITORIAL FILLER BOXES (Proportional Typography, Ribbon Strips & Oxford Rules) */}
        {(pageToRender.fillerPlacements || []).map((filler) => {
          const isPromo = filler.kind === 'promo';
          const accent =
            filler.accentHex && /^#(0f172a|991b1b|1e3a8a|334155|7f1d1d)$/i.test(filler.accentHex)
              ? filler.accentHex
              : isPromo
              ? '#991b1b'
              : '#0f172a';
          const bgSurface = filler.bgHex === '#f8fafc' ? '#f8fafc' : '#ffffff';
          const isCompact = Boolean(filler.compactMode) || filler.height < 58;
          const bodyFontPx =
            filler.fontSizePx ||
            (isCompact ? 8.5 : filler.height >= 130 ? 11.6 : filler.height >= 100 ? 10.6 : 9.6);
          const bodyLineHeight = filler.lineHeight || (isCompact ? 1.24 : filler.height >= 130 ? 1.48 : 1.38);

          if (isCompact) {
            return (
              <div
                key={filler.fillerId}
                data-filler-block="true"
                className="absolute overflow-hidden z-10 flex items-center justify-center px-2.5 select-none"
                style={{
                  top: `${filler.y}px`,
                  left: `${filler.x}px`,
                  width: `${filler.width}px`,
                  height: `${filler.height}px`,
                  boxSizing: 'border-box',
                  border: '1px solid #0f172a',
                  borderTop: `2.5px solid ${accent}`,
                  backgroundColor: bgSurface,
                  fontFamily: isTelugu ? "'Mallanna', sans-serif" : "'Nunito', sans-serif",
                }}
              >
                <p
                  className="text-slate-900 font-normal truncate text-center"
                  style={{ fontSize: `${bodyFontPx}px`, lineHeight: String(bodyLineHeight) }}
                >
                  <span className="font-bold mr-1.5" style={{ color: accent }}>
                    {filler.title}:
                  </span>
                  {filler.body}
                </p>
              </div>
            );
          }

          return (
            <div
              key={filler.fillerId}
              data-filler-block="true"
              className="absolute overflow-hidden z-10 flex flex-col justify-between select-none"
              style={{
                top: `${filler.y}px`,
                left: `${filler.x}px`,
                width: `${filler.width}px`,
                height: `${filler.height}px`,
                boxSizing: 'border-box',
                border: '1px solid #0f172a',
                borderTop: `2.5px solid ${accent}`,
                backgroundColor: bgSurface,
                fontFamily: isTelugu ? "'Mallanna', sans-serif" : "'Nunito', sans-serif",
              }}
            >
              <div
                className="px-2.5 py-1 text-[10.5px] font-bold tracking-wide text-center shrink-0 truncate border-b border-slate-300"
                style={{ color: accent, backgroundColor: '#ffffff' }}
              >
                {filler.title}
              </div>
              <div className="flex-1 min-h-0 px-3 py-1.5 flex flex-col items-center justify-center text-center overflow-hidden">
                <p
                  className="text-slate-900 font-normal"
                  style={{
                    fontSize: `${bodyFontPx}px`,
                    lineHeight: String(bodyLineHeight),
                  }}
                >
                  {filler.body}
                </p>
              </div>
              {filler.attribution && filler.height >= 54 && (
                <div
                  className="px-2.5 py-0.5 border-t border-slate-200 text-[8px] text-right shrink-0 truncate text-slate-700"
                >
                  {filler.attribution}
                </div>
              )}
            </div>
          );
        })}

        {/* 3.5. STATUTORY PRB ACT IMPRINT BOX ON THE LAST PAGE (Final Page Only) */}
        {pageToRender.pageNumber === pages.length && (() => {
          const imp = selectedBrand.imprint;
          const ownerName = imp?.ownerName || selectedBrand.name || 'NewsPress Media Network';
          const publisherName = imp?.publisherName || imp?.editorName || 'Chief Publisher';
          const editorName = imp?.editorName || 'Managing Editor';
          const rniLabel = imp?.rniNumber || 'RNI Pending Verification';
          const titleCode = imp?.titleCode || selectedBrand.code || 'NP001';
          const pressName = imp?.printingPressName || 'Central High-Speed Rotary Press';
          const pressAddr = imp?.printingPressAddress || imp?.placeOfPublication || 'India';
          const pubAddr = imp?.publishedAtAddress || imp?.placeOfPublication || 'Editorial Headquarters';
          const jurisdiction = imp?.legalJurisdiction || (imp?.placeOfPublication ? `Courts of ${imp.placeOfPublication} Only` : 'Jurisdiction: Subject to Local High Court');
          const contactEmail = imp?.contactEmail || 'desk@newspress.in';
          return (
          <div
            data-imprint-box="true"
            className="absolute bg-[#f8fafc] border border-slate-800 px-3 py-1 text-[8.5px] leading-tight text-slate-900 text-center z-10 flex flex-col items-center justify-center overflow-hidden newspaper-canvas-sheet font-telugu"
            style={{
              top: `${footerTop - 46}px`,
              left: `${grid.margins.left}px`,
              width: `${grid.contentWidth}px`,
              height: '42px',
              boxSizing: 'border-box',
              fontWeight: 400,
              fontSynthesis: 'none',
            }}
          >
            <div className="w-full flex items-center justify-center gap-2 border-b border-slate-300 pb-0.5 text-[8.5px] text-center whitespace-nowrap overflow-hidden">
              <span className="truncate">
                <span className="text-red-800">Imprint (PRB Act):</span>{' '}
                Printed & Published on behalf of {ownerName} by {publisherName} •{' '}
                <span className="text-red-800">Editor:</span> {editorName}* (*Responsible for selection of news under PRB Act) •{' '}
                <span className="font-mono text-[8px] text-slate-950">
                  {rniLabel} • Title Code: {titleCode}
                </span>
              </span>
            </div>
            <div className="w-full flex items-center justify-center gap-2 pt-0.5 text-[8px] text-slate-800 text-center whitespace-nowrap overflow-hidden">
              <span className="truncate">
                <span className="text-red-800">Printing Press:</span> {pressName}, {pressAddr} •{' '}
                <span className="text-red-800">Publishing Office:</span> {pubAddr} •{' '}
                <span className="text-slate-950">
                  <span className="text-red-800">Jurisdiction:</span> {jurisdiction} • ✉ {contactEmail}
                </span>
              </span>
            </div>
          </div>
          );
        })()}

        {/* 4. FOOTER (Page Numbering, Imprint & Authentic CMYK Print Calibration Strip) */}
        <div
          className="absolute border-t-2 border-slate-500 pt-1 text-[9px] font-sans text-slate-800 flex items-center justify-between px-2 bg-white z-10 newspaper-canvas-sheet"
          style={{
            top: `${footerTop}px`,
            left: `${grid.margins.left}px`,
            width: `${grid.contentWidth}px`,
            height: `${footerHeight}px`,
            fontWeight: 400,
            fontSynthesis: 'none',
          }}
        >
          {/* Left: Brand Name & CMYK Calibration Dots */}
          <div className="flex items-center gap-3">
            <span className="font-normal text-red-900" style={{ letterSpacing: 'normal' }}>
              {selectedBrand.name}
            </span>
            <div className="flex items-center gap-1.5" title="Press Registration & CMYK Calibration">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 inline-block border border-slate-400 shadow-2xs" title="Cyan"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block border border-slate-400 shadow-2xs" title="Magenta"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block border border-slate-400 shadow-2xs" title="Yellow"></span>
              <span className="w-2.5 h-2.5 rounded-full bg-slate-950 inline-block border border-slate-400 shadow-2xs" title="Key/Black"></span>
              <span className="text-[7px] font-mono text-slate-500 uppercase tracking-widest pl-1 font-normal">CMYK</span>
            </div>
          </div>

          {/* Center: Page Numbering */}
          <span className="font-normal text-slate-900" style={{ letterSpacing: 'normal' }}>
            {selectedBrand.headerFooterRules?.pageNumberFormat && !isTelugu
              ? selectedBrand.headerFooterRules.pageNumberFormat
                  .replace('{n}', String(pageToRender.pageNumber))
                  .replace('{total}', String(pages.length))
              : `${pageLabels.pageWord} ${pageToRender.pageNumber} / ${pages.length}`}
          </span>

          {/* Right: Imprint / Date */}
          <div className="flex items-center gap-2">
            <span className="text-[7.5px] font-mono text-slate-600 font-normal">
              {selectedBrand.imprint?.rniNumber || (isTelugu ? 'RNI: TELTEL/2014/56891' : `PRESS ID: ${(selectedBrand.name?.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'NP').toUpperCase()}`)}
            </span>
            <span>•</span>
            <span className="font-normal" style={{ letterSpacing: 'normal' }}>
              {(() => { const raw = edition.editionDate || edition.publicationDate || new Date().toISOString().slice(0, 10); const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : raw; })()}
            </span>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#f8fafd] dark:bg-[#202124] text-[#202124] dark:text-slate-100 overflow-hidden select-none font-sans">
      {/* 1. NEWSPAPER PREVIEW & PDF DOWNLOAD TOPBAR */}
      <div className="py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 z-20 shrink-0 shadow-xs print:hidden">
        {/* Left: Newspaper Brand & Publication Date */}
        <div className="flex items-center space-x-2 sm:space-x-3">
          <div className="flex items-center space-x-1.5 sm:space-x-2">
            <span className="p-1.5 rounded-lg bg-red-600 text-white shadow-xs shrink-0">
              <Newspaper className="w-4 h-4" />
            </span>
            <select
              value={selectedBrand.brandId}
              onChange={(e) => {
                const nextBrand = brandsList.find((b) => b.brandId === e.target.value) || brandsList[0];
                setSelectedBrand(nextBrand);
                brandManagementService.setActiveBrandId(nextBrand.brandId);
                const nextTemplate = GridCalculationService.getTemplateForBrand(nextBrand);
                setSelectedTemplate(nextTemplate);

                const brandFreq = nextBrand.frequency || 'daily';
                const hasLiveOrMandatoryStories = availableStories.some(
                  (s) => (s.publicationTier ?? 3) <= 2 || !EditionContentEligibilityService.isArchiveSeedArticle(s)
                );
                const isBuiltInTeluguSample =
                  !hasLiveOrMandatoryStories &&
                  nextBrand.paperSize === 'broadsheet' &&
                  brandFreq === 'daily' &&
                  (nextBrand.brandId === TELUGU_NEWSPAPER_BRAND.brandId || nextBrand.brandId === 'brand-andhra-prabha');

                if (isBuiltInTeluguSample) {
                  writeLocalString('newspress_active_edition_id_v1', TELUGU_NEWSPAPER_EDITION.editionId);
                  setEdition(TELUGU_NEWSPAPER_EDITION);
                  setPages(TELUGU_PREPLANNED_PAGES);
                  setCurrentPageIndex(0);
                  setDesignerNotice(null);
                } else {
                  const brandLang = (nextBrand.language || 'en').toLowerCase().slice(0, 2);
                  const isTe = brandLang === 'te' || Boolean(nextBrand.name?.includes('తెలుగు'));
                  const combinedPool = availableStories.length > 0 ? availableStories : MOCK_NEWS_ARTICLES;
                  const todayIso = getLocalIsoDate();
                  const targetEd: NewspaperEdition = {
                    ...(isTe ? TELUGU_NEWSPAPER_EDITION : MOCK_CURRENT_EDITION),
                    editionId: `ed-${nextBrand.brandId}-active`,
                    brandId: nextBrand.brandId,
                    brandName: nextBrand.name,
                    editionDate: todayIso,
                    publicationDate: todayIso,
                    editionType: brandFreq,
                    pageCount: nextBrand.pageCount || 4,
                    totalPages: nextBrand.pageCount || 4,
                  };
                  const relevantStories = selectFreshStoriesForEdition(combinedPool, nextBrand, targetEd);
                  const dynamicPlan = PagePlanningEngine.planEditionLayout({
                    edition: targetEd,
                    template: nextTemplate,
                    stories: relevantStories,
                    advertisements: collectEditionAdvertisements(targetEd, nextTemplate, pages),
                    targetPageCount: nextBrand.pageCount || 4,
                  });
                  if (relevantStories.length === 0) {
                    const winLabel = EditionContentEligibilityService.getFrequencyDateWindow(
                      brandFreq,
                      EditionContentEligibilityService.resolveEditionReferenceDate(targetEd)
                    ).label;
                    setDesignerNotice(
                      `No fresh stories found for this ${winLabel} edition (${todayIso}). Approve or submit stories for this period in the Editorial Queue.`
                    );
                  } else {
                    setDesignerNotice(buildMandatoryOverflowNotice(dynamicPlan.summary, dynamicPlan.pages.length));
                  }
                  writeLocalString('newspress_active_edition_id_v1', targetEd.editionId);
                  setEdition(targetEd);
                  setPages(dynamicPlan.pages);
                  setCurrentPageIndex(0);
                  EditionPersistenceService.scheduleAutosave(targetEd, dynamicPlan.pages, user?.uid || 'user-editor');
                }
              }}
              className="font-sans font-medium text-xs sm:text-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md px-2 py-1.5 min-h-[36px] max-w-[140px] xs:max-w-[180px] sm:max-w-none leading-normal text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
            >
              {brandsList.map((b) => (
                <option key={b.brandId} value={b.brandId}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden sm:block h-4 w-px bg-slate-200 dark:bg-slate-700" />

          {/* Frequency Badge, Edition Date & Tier Coverage */}
          <div className="hidden md:flex items-center space-x-2">
            <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-semibold uppercase tracking-wide bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 whitespace-nowrap">
              {editionFrequencyLabel}
            </span>
            <label className="relative flex items-center space-x-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md whitespace-nowrap cursor-pointer">
              <Calendar className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span className="tabular-nums select-none">
                {(() => { const m = String(editionIsoDateValue || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : editionIsoDateValue; })()}
              </span>
              <input
                type="date"
                aria-label="Edition Date"
                value={editionIsoDateValue}
                onClick={(e) => {
                  try {
                    (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                  } catch {}
                }}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (!nextDate) return;
                  const updatedEdition: NewspaperEdition = {
                    ...edition,
                    editionDate: nextDate,
                    publicationDate: nextDate,
                  };
                  setEdition(updatedEdition);
                  const combinedPool = availableStories.length > 0 ? availableStories : MOCK_NEWS_ARTICLES;
                  const relevantStories = selectFreshStoriesForEdition(combinedPool, selectedBrand, updatedEdition);
                  const updatedPlan = PagePlanningEngine.planEditionLayout({
                    edition: updatedEdition,
                    template: selectedTemplate,
                    stories: relevantStories,
                    advertisements: collectEditionAdvertisements(updatedEdition, selectedTemplate, pages),
                    targetPageCount: pages.length || selectedBrand.pageCount || 4,
                  });
                  if (relevantStories.length === 0) {
                    setDesignerNotice(
                      `No fresh stories found for this ${editionFrequencyLabel} edition (${nextDate}). Approve or submit stories for this period in the Editorial Queue.`
                    );
                  } else {
                    setDesignerNotice(buildMandatoryOverflowNotice(updatedPlan.summary, updatedPlan.pages.length));
                  }
                  setPages(updatedPlan.pages);
                  pushHistoryState(updatedPlan.pages);
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>
            <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap pl-1">
              <span>
                Owner <strong className="text-slate-900 dark:text-white">{tierCoverageSummary.ownerPlaced}/{tierCoverageSummary.ownerTotal}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Purchased <strong className="text-blue-700 dark:text-blue-300">{tierCoverageSummary.purchasedPlaced}/{tierCoverageSummary.purchasedTotal}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Free Fill <strong className="text-slate-900 dark:text-white">{tierCoverageSummary.freePlaced}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Center: Page Switcher (Pure 1 / 4) */}
        <div className="flex items-center">
          <div className="flex items-center space-x-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 sm:p-1 shadow-2xs">
            <button
              onClick={() => setCurrentPageIndex((prev) => Math.max(0, prev - 1))}
              disabled={currentPageIndex === 0}
              className="p-1 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 rounded cursor-pointer transition-colors"
              title="Previous Page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 sm:px-3 font-medium text-xs text-slate-800 dark:text-slate-100 font-mono tracking-wide">
              {currentPageIndex + 1} / {pages.length}
            </span>
            <button
              onClick={() => setCurrentPageIndex((prev) => Math.min(pages.length - 1, prev + 1))}
              disabled={currentPageIndex === pages.length - 1}
              className="p-1 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 rounded cursor-pointer transition-colors"
              title="Next Page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Server PDF Preview Toggle + Single Download PDF Button */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleGenerateAndViewServerPdf}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border transition-colors shrink-0 ${
              serverPdfState.viewPdf
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-50'
            }`}
            title="Render compact PDF on server and display directly"
          >
            {serverPdfState.viewPdf ? 'Layout Editor' : 'Server PDF View'}
          </button>
          <button
            onClick={handlePrintPdf}
            className="flex items-center space-x-1.5 px-3 sm:px-4 py-1.5 sm:py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium cursor-pointer shadow-xs transition-colors shrink-0"
            title={`Download PDF in ${selectedBrand.paperSize?.toUpperCase() || 'BROADSHEET'} format`}
          >
            <Download className="w-4 h-4" />
            <span><span className="hidden xs:inline">Download </span>PDF</span>
          </button>
        </div>
      </div>

      {designerNotice && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between print:hidden">
          <span>{designerNotice}</span>
          <button
            type="button"
            onClick={() => setDesignerNotice(null)}
            className="font-semibold underline ml-3 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* NEWSPAPER PAGE PREVIEW CANVAS - 100% WIDTH WITH NATURAL VERTICAL SCROLL */}
      <div
        ref={canvasScrollRef}
        className="flex-1 min-h-0 bg-[#d5d8de] dark:bg-[#151518] overflow-y-auto overflow-x-hidden p-3 flex flex-col items-center justify-start print:hidden relative"
      >
        {/* Edition Layout Preparation Progress Overlay (Hides intermediate states until final version is ready) */}
        {layoutPrepState.active && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#d5d8de]/90 dark:bg-[#151518]/90 backdrop-blur-sm">
            <div className="w-full max-w-md mx-4 rounded-2xl bg-white dark:bg-[#202124] border border-[#dadce0] dark:border-[#3c4043] shadow-2xl p-6">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-[#202124] dark:text-[#e8eaed]">
                  Preparing Print Edition
                </span>
                <span className="text-xs font-mono font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                  {layoutPrepState.progress}%
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#e8eaed] dark:bg-[#3c4043] rounded-full overflow-hidden mb-3">
                <div
                  className="h-full bg-[#1a73e8] dark:bg-[#8ab4f8] transition-all duration-200 ease-out rounded-full"
                  style={{ width: `${layoutPrepState.progress}%` }}
                />
              </div>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                {layoutPrepState.stage}
              </p>
            </div>
          </div>
        )}

        {/* Direct Server-Rendered PDF Viewer (Minimal Egress & Zero Browser Layout Shift) */}
        {serverPdfState.viewPdf && serverPdfState.url && !layoutPrepState.active ? (
          <div className="w-full h-full flex flex-col max-w-6xl mx-auto bg-white dark:bg-[#202124] rounded-xl shadow-2xl border border-slate-300 dark:border-slate-700 overflow-hidden">
            <div className="px-4 py-2 bg-slate-900 text-white text-xs flex items-center justify-between shrink-0">
              <span>
                Print-Ready PDF ({pages.length} Pages • {serverPdfState.sizeKb} KB
                {serverPdfState.cached ? ' • Cached' : ''})
              </span>
              <button
                type="button"
                onClick={() => setServerPdfState((prev) => ({ ...prev, viewPdf: false }))}
                className="underline text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                Switch to Layout Editor
              </button>
            </div>
            <iframe
              src={serverPdfState.url}
              title="Newspaper Print PDF"
              className="w-full flex-1 min-h-[75vh] border-0"
            />
          </div>
        ) : (
          /* 100% Width Responsive Centered Canvas Sheet Container */
          <div
            className={`shrink-0 relative transition-all duration-100 shadow-2xl mx-auto my-3 ${
              layoutPrepState.active ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
            style={{
              width: `${Math.round(grid.pageWidth * zoomLevel)}px`,
              height: `${Math.round(grid.pageHeight * zoomLevel)}px`,
            }}
          >
            <div
              ref={interactiveSheetRef}
              className="bg-white text-slate-950 shadow-2xl border border-slate-300 dark:border-slate-800 absolute top-0 left-0 newspaper-canvas-sheet"
              style={{
                width: `${grid.pageWidth}px`,
                height: `${grid.pageHeight}px`,
                transform: `scale(${zoomLevel})`,
                transformOrigin: 'top left',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
                fontWeight: 400,
                fontSynthesis: 'none',
              }}
            >
              {/* Page Elements (Masthead/Folio, Placed Stories, Ads, Footer) - Interactive Canvas */}
              {currentPage && renderPageCanvasElements(currentPage, true)}
            </div>
          </div>
        )}

        {/* Floating Mobile Reading Zoom Dock */}
        <div className="fixed bottom-20 right-3 z-30 lg:hidden flex items-center gap-1 bg-white/95 dark:bg-[#28292a]/95 backdrop-blur-md rounded-full shadow-xl border border-[#dadce0] dark:border-[#444746] p-1 text-xs select-none">
          <button
            onClick={handleZoomOut}
            className="p-1.5 rounded-full hover:bg-[#f1f3f4] dark:hover:bg-[#333537] text-[#5f6368] dark:text-[#c4c7c5] cursor-pointer"
            title="Zoom Out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            onClick={handleZoomFit}
            className="px-2 py-0.5 rounded-full text-[11px] font-bold text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#e8f0fe] dark:hover:bg-[#004a77] cursor-pointer"
            title="Reset to 100% Width Fit"
            aria-label="Reset zoom"
          >
            {Math.round(zoomLevel * 100)}%
          </button>
          <button
            onClick={handleZoomIn}
            className="p-1.5 rounded-full hover:bg-[#f1f3f4] dark:hover:bg-[#333537] text-[#5f6368] dark:text-[#c4c7c5] cursor-pointer"
            title="Zoom In"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4. FULL PRINT EDITION RENDER VIA DOCUMENT.BODY PORTAL (Guarantees 1:1 Original Size Print With Zero App Shell Offset or Clipping) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="print-newspaper-export-container font-sans bg-white text-black" aria-hidden="true">
            {pages.map((p) => {
              const activeBrand = brandManagementService.getActiveBrand() || selectedBrand;
              const template = GridCalculationService.getTemplateForBrand(activeBrand);
              const paperFormat = activeBrand.paperSize || template.format || 'broadsheet';
              const widthMm = template.pageWidthMm || (paperFormat === 'tabloid' ? 280 : paperFormat === 'a4' ? 210 : paperFormat === 'a3' ? 297 : paperFormat === 'berliner' ? 315 : 350);
              const heightMm = template.pageHeightMm || (paperFormat === 'tabloid' ? 380 : paperFormat === 'a4' ? 297 : paperFormat === 'a3' ? 420 : paperFormat === 'berliner' ? 470 : 540);
              const targetPxWidth = widthMm * 3.779527559;
              const targetPxHeight = heightMm * 3.779527559;
              const printScaleX = grid.pageWidth > 0 ? (targetPxWidth / grid.pageWidth) : 1;
              const printScaleY = grid.pageHeight > 0 ? (targetPxHeight / grid.pageHeight) : 1;
              const printScale = Math.min(printScaleX, printScaleY);

              return (
                <div
                  key={`print-${p.pageId}`}
                  className="print-page-sheet bg-white text-slate-950 newspaper-canvas-sheet"
                  style={{
                    width: `${widthMm}mm`,
                    height: `${heightMm}mm`,
                    fontWeight: 400,
                    fontSynthesis: 'none',
                  }}
                >
                  <div
                    className="print-page-inner newspaper-canvas-sheet"
                    style={{
                      width: `${grid.pageWidth}px`,
                      height: `${grid.pageHeight}px`,
                      transform: `scale(${printScale})`,
                      transformOrigin: 'top left',
                      fontWeight: 400,
                      fontSynthesis: 'none',
                    }}
                  >
                    {renderPageCanvasElements(p, false)}
                  </div>
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
