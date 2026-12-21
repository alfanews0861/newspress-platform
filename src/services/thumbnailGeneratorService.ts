/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Broadcast YouTube Thumbnail Studio Service
 * Creates high-impact 1280x720 broadcast graphics with HD video keyframe extraction,
 * cinematic newsroom framing, and authentic native typography across all Indian languages.
 */

import { SupportedIndianLanguage } from '../types/youtube';
import { AIVideoEditorialService } from './aiVideoEditorialService';

export interface ThumbnailRenderOptions {
  videoElement?: HTMLVideoElement;
  keyframeImageUrl?: string;
  headlineText: string;
  badgeText?: string;
  curiosityLine?: string;
  logoDataUrl?: string;
  themeColor?: 'fire_red' | 'electric_yellow' | 'shock_blue' | 'crimson_dark' | string;
  channelName?: string;
  language?: SupportedIndianLanguage | string;
  preferGeminiImageModel?: boolean;
}

export interface ThumbnailGenerationResult {
  dataUrl: string;
  blob: Blob;
  modelUsed: string;
  source: 'gemini-image-model' | 'broadcast-canvas';
  error?: string;
}

const LANGUAGE_CONFIG: Record<string, { name: string; nativeName: string; font: string }> = {
  te: { name: 'Telugu', nativeName: 'తెలుగు', font: '"Ramabhadra", "Noto Sans Telugu", sans-serif' },
  hi: { name: 'Hindi', nativeName: 'हिन्दी', font: '"Khand", "Mukta", "Noto Sans Devanagari", sans-serif' },
  ta: { name: 'Tamil', nativeName: 'தமிழ்', font: '"Catamaran", "Noto Sans Tamil", sans-serif' },
  kn: { name: 'Kannada', nativeName: 'ಕನ್ನಡ', font: '"Noto Sans Kannada", sans-serif' },
  ml: { name: 'Malayalam', nativeName: 'മലയാളം', font: '"Manjari", "Noto Sans Malayalam", sans-serif' },
  bn: { name: 'Bengali', nativeName: 'বাংলা', font: '"Hind Siliguri", "Noto Sans Bengali", sans-serif' },
  mr: { name: 'Marathi', nativeName: 'मराठी', font: '"Khand", "Mukta", "Noto Sans Devanagari", sans-serif' },
  gu: { name: 'Gujarati', nativeName: 'ગુજરાતી', font: '"Mukta Vaani", "Noto Sans Gujarati", sans-serif' },
  pa: { name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', font: '"Mukta Mahee", "Noto Sans Gurmukhi", sans-serif' },
  or: { name: 'Odia', nativeName: 'ଓଡ଼ିଆ', font: '"Noto Sans Oriya", sans-serif' },
  en: { name: 'English', nativeName: 'English', font: '"Plus Jakarta Sans", "Roboto", sans-serif' },
};

export class ThumbnailGeneratorService {
  /**
   * Extracts a video frame into a 1280x720 base64 JPEG.
   */
  static extractFrameFromVideo(videoElement: HTMLVideoElement, _atTimeSec: number = 2): Promise<string> {
    return new Promise((resolve) => {
      try {
        if (!videoElement || videoElement.videoWidth === 0) {
          resolve('');
          return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }

        ctx.drawImage(videoElement, 0, 0, 1280, 720);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      } catch (e) {
        console.warn('[ThumbnailStudio] Frame extraction notice:', e);
        resolve('');
      }
    });
  }

  /**
   * Extracts a keyframe at a specific timestamp by temporarily seeking the video element.
   */
  static async extractFrameAtTimestamp(videoElement: HTMLVideoElement, targetTimeSec: number): Promise<string> {
    return new Promise((resolve) => {
      if (!videoElement || isNaN(videoElement.duration) || videoElement.videoWidth === 0) {
        resolve('');
        return;
      }

      const originalTime = videoElement.currentTime;
      const safeTime = Math.min(Math.max(0.5, targetTimeSec), Math.max(0.5, videoElement.duration - 0.5));
      let settled = false;

      const finish = (dataUrl: string) => {
        if (settled) return;
        settled = true;
        resolve(dataUrl);
      };

      const onSeeked = () => {
        videoElement.removeEventListener('seeked', onSeeked);
        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(videoElement, 0, 0, 1280, 720);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          videoElement.currentTime = originalTime;
          finish(dataUrl);
        } else {
          videoElement.currentTime = originalTime;
          finish('');
        }
      };

      videoElement.addEventListener('seeked', onSeeked, { once: true });
      videoElement.currentTime = safeTime;

      setTimeout(() => {
        videoElement.removeEventListener('seeked', onSeeked);
        this.extractFrameFromVideo(videoElement, safeTime).then(finish);
      }, 1200);
    });
  }

  /**
   * Computes a lightweight sharpness (gradient variance) + exposure quality score for a video frame.
   * Runs purely on a small 160x90 offscreen canvas (zero API cost).
   */
  private static scoreVideoFrame(videoElement: HTMLVideoElement): number {
    try {
      const sampleW = 160;
      const sampleH = 90;
      const canvas = document.createElement('canvas');
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return 0;

      ctx.drawImage(videoElement, 0, 0, sampleW, sampleH);
      const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
      const pixelCount = sampleW * sampleH;
      const gray = new Float32Array(pixelCount);

      let sumLuma = 0;
      for (let i = 0; i < pixelCount; i++) {
        const idx = i * 4;
        const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        gray[i] = luma;
        sumLuma += luma;
      }

      const meanLuma = sumLuma / pixelCount;
      // Penalize very dark (<35) or blown-out overexposed (>225) frames
      let exposureFactor = 1.0;
      if (meanLuma < 35) exposureFactor = Math.max(0.15, meanLuma / 35);
      else if (meanLuma > 225) exposureFactor = Math.max(0.15, (255 - meanLuma) / 30);

      // Compute Laplacian edge variance as sharpness proxy
      let lapSum = 0;
      let lapSqSum = 0;
      let samples = 0;
      for (let y = 1; y < sampleH - 1; y++) {
        const row = y * sampleW;
        for (let x = 1; x < sampleW - 1; x++) {
          const i = row + x;
          const lap =
            gray[i - sampleW] +
            gray[i + sampleW] +
            gray[i - 1] +
            gray[i + 1] -
            4 * gray[i];
          lapSum += lap;
          lapSqSum += lap * lap;
          samples++;
        }
      }

      const meanLap = samples > 0 ? lapSum / samples : 0;
      const sharpnessVariance = samples > 0 ? (lapSqSum / samples) - meanLap * meanLap : 0;
      return Math.max(0, sharpnessVariance) * exposureFactor;
    } catch {
      return 0;
    }
  }

  /**
   * Extracts the sharpest, best-exposed keyframe from the video across candidate timestamps.
   */
  static async extractBestFaceKeyframe(
    videoElement: HTMLVideoElement,
    candidateTimestamps: number[] = [1.0, 2.5, 4.0, 6.0]
  ): Promise<string> {
    if (!videoElement || videoElement.videoWidth === 0) {
      return '';
    }

    let bestFrame = '';
    let bestScore = -1;
    const originalTime = videoElement.currentTime;

    try {
      for (const t of candidateTimestamps) {
        if (videoElement.duration && t <= videoElement.duration) {
          const frame = await this.extractFrameAtTimestamp(videoElement, t);
          if (!frame) continue;
          const score = this.scoreVideoFrame(videoElement);
          if (score > bestScore) {
            bestScore = score;
            bestFrame = frame;
          }
        }
      }
      if (Number.isFinite(originalTime)) {
        try { videoElement.currentTime = originalTime; } catch {}
      }
      if (bestFrame) return bestFrame;
    } catch (e) {
      console.warn('[ThumbnailStudio] Multi-frame extraction notice:', e);
    }

    return this.extractFrameFromVideo(videoElement, 2);
  }

  /**
   * Renders a high-impact 1280x720 Broadcast News Thumbnail using HD Footage Keyframe
   * + Studio Graphics Canvas Engine with native language typography.
   */
  static async generateAIThumbnail(options: ThumbnailRenderOptions): Promise<ThumbnailGenerationResult> {
    const lang = (options.language || 'en') as SupportedIndianLanguage;
    const defaults = AIVideoEditorialService.getLocalizedDefaultHooks(lang);

    let keyframeUrl = options.keyframeImageUrl || '';
    if (!keyframeUrl && options.videoElement && options.videoElement.videoWidth > 0) {
      keyframeUrl = await this.extractFrameFromVideo(options.videoElement, 2);
    }

    const canvasResult = await this.renderBroadcastCanvasThumbnail({
      ...options,
      language: lang,
      headlineText: options.headlineText?.trim() || defaults.headline,
      badgeText: options.badgeText?.trim() || defaults.badge,
      curiosityLine: options.curiosityLine?.trim() || defaults.curiosity,
      keyframeImageUrl: keyframeUrl,
    });

    return {
      dataUrl: canvasResult.dataUrl,
      blob: canvasResult.blob,
      modelUsed: 'Broadcast News Graphics Engine (1280x720 HD Studio Canvas)',
      source: 'broadcast-canvas',
    };
  }

  /**
   * Backwards-compatible renderThumbnail helper.
   */
  static async renderThumbnail(options: ThumbnailRenderOptions): Promise<{ dataUrl: string; blob: Blob }> {
    const result = await this.generateAIThumbnail(options);
    return {
      dataUrl: result.dataUrl,
      blob: result.blob,
    };
  }

  /**
   * Renders the complete 1280x720 Broadcast YouTube Thumbnail onto an offscreen HTML5 Canvas
   * with high-contrast newsroom framing, lower-third badge, and native language display typography.
   */
  static async renderBroadcastCanvasThumbnail(options: ThumbnailRenderOptions): Promise<{ dataUrl: string; blob: Blob }> {
    const lang = (options.language || 'en') as SupportedIndianLanguage;
    const defaults = AIVideoEditorialService.getLocalizedDefaultHooks(lang);

    const {
      videoElement,
      keyframeImageUrl,
      headlineText = defaults.headline,
      badgeText = defaults.badge,
      curiosityLine,
      logoDataUrl,
      themeColor = 'fire_red',
      channelName = 'NEWSPRESS 24x7',
    } = options;

    if (typeof document === 'undefined') {
      const mockStr = 'mock-1280x720-jpeg-data';
      const b64 = typeof Buffer !== 'undefined' ? Buffer.from(mockStr).toString('base64') : btoa(mockStr);
      return {
        dataUrl: `data:image/jpeg;base64,${b64}`,
        blob: new Blob([mockStr], { type: 'image/jpeg' }),
      };
    }

    const width = 1280;
    const height = 720;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;

    const langConf = LANGUAGE_CONFIG[lang] || LANGUAGE_CONFIG.en;

    // 1. Background: Crisp, High-Contrast Extracted Video Frame (Aspect-ratio Cover Fit)
    let imageLoaded = false;
    const drawCoverImage = (img: CanvasImageSource, iw: number, ih: number) => {
      const scale = Math.max(width / iw, height / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (width - dw) / 2;
      const dy = (height - dh) / 2;
      ctx.save();
      ctx.filter = 'contrast(1.12) saturate(1.18) brightness(1.04)';
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    };

    if (keyframeImageUrl) {
      try {
        const bgImg = await this.loadImage(keyframeImageUrl);
        drawCoverImage(bgImg, bgImg.naturalWidth || bgImg.width || width, bgImg.naturalHeight || bgImg.height || height);
        imageLoaded = true;
      } catch (err) {
        console.warn('[ThumbnailStudio] Background frame load notice:', err);
      }
    } else if (videoElement && videoElement.videoWidth > 0) {
      drawCoverImage(videoElement, videoElement.videoWidth, videoElement.videoHeight);
      imageLoaded = true;
    }

    if (!imageLoaded) {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#1e1b4b');
      grad.addColorStop(0.5, '#7f1d1d');
      grad.addColorStop(1, '#09090b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    // 2. Bottom-only Dramatic Gradient (keeps faces & video subject bright and clear on top!)
    const bottomGrad = ctx.createLinearGradient(0, height * 0.42, 0, height);
    bottomGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    bottomGrad.addColorStop(0.4, 'rgba(10, 10, 14, 0.72)');
    bottomGrad.addColorStop(1, 'rgba(0, 0, 0, 0.96)');
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle YouTube Feed Frame Border (Red + Gold)
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    // 3. Top-Left High-CTR Clickbait Hook Ribbon (Badge + Curiosity Hook)
    const hookText = (curiosityLine || badgeText || defaults.curiosity).trim();
    const stampText = (badgeText || defaults.badge).trim();

    ctx.save();
    ctx.font = lang === 'te' ? `normal 28px ${langConf.font}` : `900 26px ${langConf.font}`;
    const stampW = Math.max(170, Math.min(360, ctx.measureText(stampText).width + 48));
    const stampGrad = ctx.createLinearGradient(32, 28, 32 + stampW, 82);
    stampGrad.addColorStop(0, '#dc2626');
    stampGrad.addColorStop(1, '#991b1b');
    ctx.fillStyle = stampGrad;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(32, 28);
    ctx.lineTo(32 + stampW, 28);
    ctx.lineTo(32 + stampW - 14, 82);
    ctx.lineTo(32, 82);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(stampText, 48, 56);
    ctx.restore();

    // 4. Channel Logo Bug (Top-Right)
    if (logoDataUrl) {
      try {
        const logoImg = await this.loadImage(logoDataUrl);
        const logoW = 150;
        const logoH = (logoImg.height / logoImg.width) * logoW;
        ctx.drawImage(logoImg, width - logoW - 36, 28, logoW, Math.min(logoH, 86));
      } catch (e) {
        console.warn('[ThumbnailStudio] Logo draw notice:', e);
      }
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(width - 256, 30, 220, 44, 6);
      } else {
        ctx.fillRect(width - 256, 30, 220, 44);
      }
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(channelName.slice(0, 18), width - 146, 58);
    }

    // 5. Clickbait Curiosity Pill above Headline (Bright Yellow on Black/Red)
    if (hookText) {
      ctx.save();
      ctx.font = lang === 'te' ? `normal 34px ${langConf.font}` : `900 32px ${langConf.font}`;
      const pillW = Math.min(width - 88, ctx.measureText(hookText).width + 56);
      const pillY = height - 295;

      ctx.fillStyle = '#facc15';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 16;
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(44, pillY, pillW, 54, 8);
      } else {
        ctx.fillRect(44, pillY, pillW, 54);
      }
      ctx.fill();

      ctx.fillStyle = '#111827';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hookText, 68, pillY + 28);
      ctx.restore();
    }

    // 6. Massive Punchy Clickbait Headline (Split Yellow + White, Heavy Outline)
    ctx.save();
    const headlineFontSize = lang === 'te' ? 68 : 64;
    ctx.font = lang === 'te' ? `normal ${headlineFontSize}px ${langConf.font}` : `900 ${headlineFontSize}px ${langConf.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeStyle = '#000000';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = 14;

    const maxTextWidth = width - 88;
    const headlineLines = this.wrapText(ctx, headlineText, maxTextWidth).slice(0, 2);

    let startY = headlineLines.length > 1 ? height - 135 : height - 72;
    for (let i = 0; i < headlineLines.length; i++) {
      const lineText = headlineLines[i];
      const y = startY + i * (headlineFontSize + 18);
      ctx.fillStyle = i === 0 ? '#fde047' : '#ffffff';
      ctx.strokeText(lineText, 44, y);
      ctx.fillText(lineText, 44, y);
    }
    ctx.restore();

    // 8. Bottom Broadcast Accent Bar
    ctx.save();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, height - 10, width, 10);
    ctx.fillStyle = '#fde047';
    for (let x = 0; x < width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, height);
      ctx.lineTo(x + 15, height - 10);
      ctx.lineTo(x + 30, height - 10);
      ctx.lineTo(x + 15, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b || new Blob()), 'image/jpeg', 0.94));

    return { dataUrl, blob };
  }

  private static loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  private static wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
  }
}
