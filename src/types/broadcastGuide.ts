/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Broadcast Studio Tutorial Video Guide Types
 * Supports zero-egress YouTube embeds (16:9 full walkthrough + 9:16 short reel)
 * with primary Telugu narration, English on-screen captions, and multi-language Indian audio.
 */

import { SupportedIndianLanguage } from './youtube';

export type BroadcastGuideFormatKey = '16:9' | '9:16';

export interface BroadcastGuideChapter {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  titleEn: string;
  summaryEn: string;
  captionEn: string;
  studioStepLabel: string;
  highlightKey:
    | 'connect'
    | 'clips'
    | 'story'
    | 'voice'
    | 'review'
    | 'publish';
  narrationScripts: Partial<Record<SupportedIndianLanguage, string>> & {
    te: string;
    en: string;
  };
}

export interface BroadcastGuideFormatConfig {
  format: BroadcastGuideFormatKey;
  labelEn: string;
  descriptionEn: string;
  durationSec: number;
  masterYoutubeId: string;
  languageYoutubeIds: Partial<Record<SupportedIndianLanguage, string>>;
  chapters: BroadcastGuideChapter[];
}

export interface BroadcastGuideConfig {
  guideId: string;
  title: string;
  subtitle: string;
  primaryLanguage: SupportedIndianLanguage;
  captionLanguage: 'en';
  multiLanguageAudioEnabled: boolean;
  updatedAt: string;
  updatedByEmail?: string;
  formats: {
    '16:9': BroadcastGuideFormatConfig;
    '9:16': BroadcastGuideFormatConfig;
  };
}

export interface OpenBroadcastGuideDetail {
  format?: BroadcastGuideFormatKey;
  language?: SupportedIndianLanguage;
  chapterId?: string;
  startSec?: number;
}
