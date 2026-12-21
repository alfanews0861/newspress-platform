/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress AI Photo & Layout Space Optimizer Service
 * Leverages Google Gemini AI to:
 * 1. Intelligently analyze photo dimensions and column geometries to eliminate blank space.
 * 2. Dynamically expand news stories with authentic journalistic Telugu/English continuation
 *    to perfectly fill newspaper column centimeters down to the photo baseline.
 * 3. Provide dual-key high availability (Free tier testing key with automatic failover to paid key).
 */

import { ArticlePlacement } from '../types/edition';
import { requestFactPreservingStoryExpansion } from './storyFitClient';

export interface AIPhotoLayoutOptimizationResult {
  placementId: string;
  originalWordCount: number;
  addedSentences: string[];
  recommendedPlacement: 'top' | 'left' | 'right';
  targetPhotoHeightPx: number;
  isAiGenerated: boolean;
}

export class AIPhotoLayoutService {
  /**
   * Expands a news story cleanly via the server-side editorial endpoint
   * without altering or inventing any facts so columns fill down to the baseline.
   */
  public static async expandStoryContentWithGemini(
    block: ArticlePlacement,
    neededWordCount = 120,
    language = 'te'
  ): Promise<string[]> {
    return requestFactPreservingStoryExpansion({
      headline: block.articleTitle || '',
      leadParagraph: block.leadParagraph || '',
      bodyContent: block.bodyContent || '',
      neededWords: neededWordCount,
      language,
    });
  }

  /**
   * Evaluates a story block with a photo and calculates the optimal photo frame
   * and text budget so that zero blank space exists anywhere beside or under the photo.
   */
  public static calculateOptimalPhotoBudget(params: {
    blockWidth: number;
    blockHeight: number;
    columnSpan: number;
    hasImage: boolean;
    placement: 'top' | 'left' | 'right';
  }): {
    targetPhotoHeightPx: number;
    photoZoneWidthPct: number;
    photoCoverMode: 'cover' | 'contain';
  } {
    const { blockWidth, blockHeight, columnSpan, placement } = params;

    if (placement === 'top') {
      // Top banner photo fills 100% width, height tuned to leave 55-60% for text
      const targetPhotoHeightPx = Math.min(
        Math.round(blockHeight * 0.42),
        Math.round(blockWidth * 0.5)
      );
      return {
        targetPhotoHeightPx: Math.max(120, targetPhotoHeightPx),
        photoZoneWidthPct: 100,
        photoCoverMode: 'cover',
      };
    }

    // Side placement (left or right):
    // Integer column partition
    let underCols = 1;
    if (columnSpan >= 5) underCols = 3;
    else if (columnSpan >= 3) underCols = 1.5;
    else underCols = 1;

    const photoZoneWidthPct = Math.min(65, Math.max(35, Math.round((underCols / columnSpan) * 100)));
    // In side mode, photo height should command 65-75% of block height or full height
    const targetPhotoHeightPx = Math.min(
      Math.max(140, Math.round(blockHeight * 0.72)),
      blockHeight - 40
    );

    return {
      targetPhotoHeightPx,
      photoZoneWidthPct,
      photoCoverMode: 'cover',
    };
  }
}
