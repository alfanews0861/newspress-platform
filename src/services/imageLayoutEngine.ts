/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Image Layout & Photo Priority Engine
 * Computes non-destructive crop geometries and multi-factor photo ranking.
 * Original reporter media is NEVER mutated.
 */

import { ImageCropConfig, StoryLayoutRole } from '../types/edition';

export interface CandidatePhoto {
  photoId: string;
  url: string;
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait' | 'square';
  isEditorialSelection?: boolean;
  relevanceScore: number; // 0 to 100
  qualityScore: number; // 0 to 100
  caption?: string;
  credit?: string;
  resolutionDpi?: number;
}

export interface PhotoRankingResult {
  photo: CandidatePhoto;
  rankScore: number;
  isEditorSelected: boolean;
  reasons: string[];
}

export interface ImageGeometryResult {
  x: number;
  y: number;
  width: number;
  height: number;
  crop: ImageCropConfig;
  placementMode: 'hero' | 'top' | 'left' | 'right' | 'bottom' | 'none';
  captionHeightPx: number;
}

export class ImageLayoutEngine {
  /**
   * Deterministically ranks candidate photos based on editorial suitability and quality.
   */
  public static rankPhotos(
    photos: CandidatePhoto[],
    targetRole: StoryLayoutRole,
    editorOverridePhotoId?: string
  ): PhotoRankingResult[] {
    if (!photos || photos.length === 0) return [];

    const scored = photos.map((p) => {
      let score = 0;
      const reasons: string[] = [];

      // 1. Editor Override has absolute priority
      if (editorOverridePhotoId && p.photoId === editorOverridePhotoId) {
        score += 10000;
        reasons.push('Selected by human editor override');
        return { photo: p, rankScore: score, isEditorSelected: true, reasons };
      }

      // 2. Editorial Desk Flag
      if (p.isEditorialSelection) {
        score += 300;
        reasons.push('Designated as primary photo by editorial desk');
      }

      // 3. Role-based orientation affinity
      const isLeadOrHero = targetRole === 'LEAD' || targetRole === 'BREAKING' || targetRole === 'PHOTO_STORY';
      if (isLeadOrHero) {
        if (p.orientation === 'landscape') {
          score += 150;
          reasons.push('Landscape orientation matches broadsheet lead banner');
        } else if (p.orientation === 'square') {
          score += 80;
        } else {
          score += 40;
        }
      } else if (targetRole === 'SIDEBAR' || targetRole === 'BRIEF') {
        if (p.orientation === 'portrait' || p.orientation === 'square') {
          score += 120;
          reasons.push('Compact orientation fits narrow column width');
        } else {
          score += 60;
        }
      } else {
        score += 100;
      }

      // 4. Quality & Relevance
      score += (p.qualityScore || 80) * 1.5;
      score += (p.relevanceScore || 80) * 1.2;

      // 5. Resolution check (at least 1200px wide preferred for print press)
      if (p.width >= 1200) {
        score += 80;
        reasons.push('High-resolution print asset (>= 1200px)');
      } else if (p.width < 600) {
        score -= 50;
        reasons.push('Low-resolution warning (< 600px)');
      }

      return {
        photo: p,
        rankScore: Math.round(score),
        isEditorSelected: false,
        reasons,
      };
    });

    return scored.sort((a, b) => b.rankScore - a.rankScore);
  }

  /**
   * Generates independent crop coordinates preserving original image integrity.
   */
  public static calculateCrop(
    photo: CandidatePhoto,
    targetWidthPx: number,
    targetHeightPx: number,
    mode: 'cover' | 'contain' | 'smart' | 'face' = 'cover'
  ): ImageCropConfig {
    const targetAspect = targetWidthPx / Math.max(1, targetHeightPx);
    const sourceAspect = photo.width / Math.max(1, photo.height);

    let cropWidth = photo.width;
    let cropHeight = photo.height;
    let cropX = 0;
    let cropY = 0;

    if (mode === 'cover' || mode === 'smart') {
      if (sourceAspect > targetAspect) {
        // Source is wider than target frame: crop sides
        cropWidth = Math.round(photo.height * targetAspect);
        cropHeight = photo.height;
        cropX = Math.round((photo.width - cropWidth) / 2);
        cropY = 0;
      } else {
        // Source is taller than target frame: crop top/bottom
        cropWidth = photo.width;
        cropHeight = Math.round(photo.width / targetAspect);
        cropX = 0;
        // In photojournalism, smart crop preserves upper third (faces/action)
        cropY = Math.round((photo.height - cropHeight) * 0.25);
      }
    } else if (mode === 'face') {
      // Face-aware abstraction: centers on upper center quadrant
      cropWidth = Math.round(Math.min(photo.width, photo.height * targetAspect));
      cropHeight = Math.round(cropWidth / targetAspect);
      cropX = Math.round((photo.width - cropWidth) / 2);
      cropY = Math.round(photo.height * 0.15);
    }

    return {
      x: Math.max(0, cropX),
      y: Math.max(0, cropY),
      width: Math.min(photo.width, cropWidth),
      height: Math.min(photo.height, cropHeight),
      scale: 1.0,
      mode,
    };
  }

  /**
   * Calculates image dimensions and placement within a story block.
   */
  public static computeImageGeometry(
    storyWidthPx: number,
    availableHeightPx: number,
    layoutRole: StoryLayoutRole,
    hasImage: boolean
  ): ImageGeometryResult | null {
    if (!hasImage) return null;

    let placementMode: 'hero' | 'top' | 'left' | 'right' | 'bottom' | 'none' = 'top';
    let width = storyWidthPx;
    let height = 0;

    switch (layoutRole) {
      case 'LEAD':
      case 'BREAKING':
      case 'PHOTO_STORY':
        placementMode = 'hero';
        width = storyWidthPx;
        // Large, commanding editorial lead photo budget (up to 72% of block height)
        height = Math.min(Math.round(storyWidthPx * 0.62), Math.round(availableHeightPx * 0.72));
        break;

      case 'SECONDARY_LEAD':
      case 'FEATURE':
        placementMode = 'top';
        width = storyWidthPx;
        height = Math.min(Math.round(storyWidthPx * 0.52), Math.round(availableHeightPx * 0.60));
        break;

      case 'STANDARD':
        placementMode = 'top';
        width = storyWidthPx;
        height = Math.min(Math.round(storyWidthPx * 0.48), Math.round(availableHeightPx * 0.55));
        break;

      case 'SIDEBAR':
      case 'BRIEF':
        placementMode = 'top';
        width = storyWidthPx;
        height = Math.min(Math.round(storyWidthPx * 0.65), 180);
        break;

      case 'BOTTOM_STRIP':
        placementMode = 'left';
        width = Math.round(storyWidthPx * 0.45);
        height = Math.min(availableHeightPx - 10, 200);
        break;

      default:
        placementMode = 'top';
        width = storyWidthPx;
        height = Math.min(Math.round(storyWidthPx * 0.5), 200);
        break;
    }

    height = Math.max(60, height);

    const crop: ImageCropConfig = {
      x: 0,
      y: 0,
      width,
      height,
      scale: 1.0,
      mode: 'cover',
    };

    return {
      x: 0,
      y: 0,
      width,
      height,
      crop,
      placementMode,
      captionHeightPx: 20,
    };
  }

  /**
   * Inspects exact natural pixel dimensions directly from raw JPEG, PNG, GIF, or WebP bytes
   * without requiring native image libraries.
   */
  public static inspectImageDimensionsFromBuffer(
    buf: Uint8Array | Buffer | null | undefined
  ): {
    width: number;
    height: number;
    aspectRatio: number;
    orientation: 'landscape' | 'portrait' | 'square' | 'panoramic';
  } | null {
    if (!buf || buf.length < 24) return null;

    let width = 0;
    let height = 0;

    // 1. PNG (89 50 4E 47 0D 0A 1A 0A -> IHDR width@16, height@20)
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      width = ((buf[16] << 24) | (buf[17] << 16) | (buf[18] << 8) | buf[19]) >>> 0;
      height = ((buf[20] << 24) | (buf[21] << 16) | (buf[22] << 8) | buf[23]) >>> 0;
    }
    // 2. GIF (GIF87a / GIF89a)
    else if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
      width = buf[6] | (buf[7] << 8);
      height = buf[8] | (buf[9] << 8);
    }
    // 3. WebP (RIFF....WEBP)
    else if (
      buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
    ) {
      const chunk = String.fromCharCode(buf[12], buf[13], buf[14], buf[15]);
      if (chunk === 'VP8X' && buf.length >= 30) {
        width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      } else if (chunk === 'VP8 ' && buf.length >= 30) {
        width = (buf[26] | (buf[27] << 8)) & 0x3fff;
        height = (buf[28] | (buf[29] << 8)) & 0x3fff;
      } else if (chunk === 'VP8L' && buf.length >= 25) {
        const b0 = buf[21];
        const b1 = buf[22];
        const b2 = buf[23];
        const b3 = buf[24];
        width = 1 + (((b1 & 0x3f) << 8) | b0);
        height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      }
    }
    // 4. JPEG (FF D8 ... SOF0/SOF1/SOF2/SOF3/SOF5..SOF15)
    else if (buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset++;
          continue;
        }
        while (offset < buf.length && buf[offset] === 0xff) offset++;
        if (offset >= buf.length) break;
        const marker = buf[offset++];
        // Standalone markers without length
        if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
          continue;
        }
        if (offset + 2 > buf.length) break;
        const segLen = (buf[offset] << 8) | buf[offset + 1];
        if (segLen < 2 || offset + segLen > buf.length) break;
        const isSof =
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf);
        if (isSof && offset + 7 < buf.length) {
          height = (buf[offset + 3] << 8) | buf[offset + 4];
          width = (buf[offset + 5] << 8) | buf[offset + 6];
          break;
        }
        offset += segLen;
      }
    }

    if (width <= 8 || height <= 8 || width > 20000 || height > 20000) return null;
    const aspectRatio = width / height;
    const orientation: 'landscape' | 'portrait' | 'square' | 'panoramic' =
      aspectRatio >= 2.05
        ? 'panoramic'
        : aspectRatio >= 1.14
        ? 'landscape'
        : aspectRatio <= 0.88
        ? 'portrait'
        : 'square';

    return { width, height, aspectRatio, orientation };
  }

  /**
   * Detects images that likely contain logos, brand wordmarks, charts, infographics,
   * or text-bearing graphics where edge cropping (`cover`) would slice text or emblems.
   */
  public static isLikelyLogoOrGraphic(
    url?: string,
    caption?: string,
    aspectRatio?: number
  ): boolean {
    const combined = `${url || ''} ${caption || ''}`.toLowerCase();
    if (
      /\b(logo|wordmark|infographic|chart|graph|diagram|map|banner|poster|badge|emblem|brand|icon|vaccine|bottle|vial|packshot|screenshot)\b/.test(
        combined
      )
    ) {
      return true;
    }
    if (typeof aspectRatio === 'number' && aspectRatio > 0) {
      if (aspectRatio >= 2.45 || aspectRatio <= 0.48) return true;
    }
    return false;
  }

  /**
   * Phase 3 Smart Image Framing:
   * - Preserves original aspect ratio (NEVER stretches).
   * - Adapts frame height to natural aspect ratio inside safe column bounds first.
   * - Uses `cover` ONLY when cropping is safe (aspect mismatch <= 1.28x, non-graphic, face-safe headroom).
   * - Automatically switches to `contain` when cropping would slice text, logos, or faces.
   * - Enforces consistent image-caption spacing.
   */
  public static computeSmartImageFraming(input: {
    naturalWidth?: number;
    naturalHeight?: number;
    frameWidthPx: number;
    minHeightPx: number;
    maxHeightPx: number;
    targetHeightPx?: number;
    url?: string;
    caption?: string;
    hasCaption?: boolean;
    focalX?: number;
    focalY?: number;
    role?: StoryLayoutRole;
  }): {
    frameWidthPx: number;
    frameHeightPx: number;
    fitMode: 'cover' | 'contain';
    focalX: number;
    focalY: number;
    objectPosition: string;
    aspectMismatch: number;
    isGraphicOrLogo: boolean;
    orientation: 'landscape' | 'portrait' | 'square' | 'panoramic';
    captionGapPx: number;
    captionReservePx: number;
  } {
    const safeFrameW = Math.max(48, Math.round(input.frameWidthPx));
    const safeMinH = Math.max(54, Math.round(input.minHeightPx));
    const safeMaxH = Math.max(safeMinH, Math.round(input.maxHeightPx));
    const hasDims = Boolean(input.naturalWidth && input.naturalHeight && input.naturalWidth > 8 && input.naturalHeight > 8);
    const natW = hasDims ? input.naturalWidth! : 16;
    const natH = hasDims ? input.naturalHeight! : 10;
    const natRatio = natW / natH;

    const orientation: 'landscape' | 'portrait' | 'square' | 'panoramic' =
      natRatio >= 2.05
        ? 'panoramic'
        : natRatio >= 1.14
        ? 'landscape'
        : natRatio <= 0.88
        ? 'portrait'
        : 'square';

    const isGraphicOrLogo = this.isLikelyLogoOrGraphic(input.url, input.caption, hasDims ? natRatio : undefined);

    // 1. Ideal height matching the exact natural aspect ratio at safeFrameW
    const idealAspectH = Math.round(safeFrameW / natRatio);
    const targetH = input.targetHeightPx ? Math.round(input.targetHeightPx) : idealAspectH;

    // 2. Allow automatic frame resizing toward the natural aspect ratio within [safeMinH, safeMaxH]
    //    so photos aren't forced into mismatched boxes that cause heavy cropping.
    let frameHeightPx: number;
    if (hasDims) {
      // Blend toward idealAspectH (strongly favoring natural aspect ratio over arbitrary hints)
      const clampedIdeal = Math.max(safeMinH, Math.min(safeMaxH, idealAspectH));
      const minAspectSafeH = Math.max(safeMinH, Math.round(clampedIdeal * 0.84));
      const maxAspectSafeH = Math.min(safeMaxH, Math.round(clampedIdeal * 1.18));
      frameHeightPx = Math.max(minAspectSafeH, Math.min(maxAspectSafeH, targetH));
    } else {
      frameHeightPx = Math.max(safeMinH, Math.min(safeMaxH, targetH));
    }

    // 3. For portraits placed inside wide horizontal slots, avoid creating a wide head-chopping slit:
    //    proportionally cap rendered width or switch cleanly to contain.
    let frameWidthPx = safeFrameW;
    let frameRatio = frameWidthPx / Math.max(1, frameHeightPx);
    let aspectMismatch = Math.max(frameRatio / natRatio, natRatio / frameRatio);

    if (hasDims && orientation === 'portrait' && frameRatio > natRatio * 1.38) {
      const idealPortraitW = Math.round(frameHeightPx * natRatio * 1.15);
      if (idealPortraitW >= 96 && idealPortraitW < safeFrameW - 14) {
        frameWidthPx = idealPortraitW;
        frameRatio = frameWidthPx / Math.max(1, frameHeightPx);
        aspectMismatch = Math.max(frameRatio / natRatio, natRatio / frameRatio);
      }
    }

    // 4. Safe cover vs contain decision:
    //    NEVER use cover if it would crop > 28% of either axis or slice logos/graphics/portraits.
    const maxSafeCoverMismatch = orientation === 'portrait' ? 1.22 : 1.28;
    const fitMode: 'cover' | 'contain' =
      !isGraphicOrLogo && aspectMismatch <= maxSafeCoverMismatch ? 'cover' : 'contain';

    // 5. Subject-aware / headroom focal coordinates (upper-third bias for portraits & people)
    const defaultFocalY = orientation === 'portrait' ? 14 : orientation === 'square' ? 18 : 22;
    const focalX = Math.max(12, Math.min(88, Math.round(input.focalX ?? 50)));
    const focalY = Math.max(8, Math.min(78, Math.round(input.focalY ?? defaultFocalY)));
    const objectPosition = `${focalX}% ${focalY}%`;

    const captionGapPx = 4;
    const captionReservePx = input.hasCaption ? 18 : 0;

    return {
      frameWidthPx,
      frameHeightPx,
      fitMode,
      focalX,
      focalY,
      objectPosition,
      aspectMismatch: Math.round(aspectMismatch * 100) / 100,
      isGraphicOrLogo,
      orientation,
      captionGapPx,
      captionReservePx,
    };
  }
}

