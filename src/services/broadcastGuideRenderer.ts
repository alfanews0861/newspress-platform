/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client-Side Broadcast Studio Tutorial Video Renderer
 * Renders crisp 16:9 (1280x720) and 9:16 (720x1280) HD editorial walkthrough videos
 * with English on-screen captions and synced Telugu / multi-language Indian narration audio.
 */

import { BroadcastGuideChapter, BroadcastGuideFormatConfig } from '../types/broadcastGuide';
import { SupportedIndianLanguage } from '../types/youtube';
import { formatGuideTimestamp, getLanguageMeta } from './broadcastGuideService';

export interface GuideNarrationAudioResult {
  audioBlob: Blob;
  audioBuffer: AudioBuffer;
  durationSec: number;
}

export interface RenderedGuideVideoResult {
  videoBlob: Blob;
  thumbnailBlob: Blob;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  filename: string;
}

export async function fetchChapterNarrationAudio(params: {
  text: string;
  language: SupportedIndianLanguage;
  voiceName?: string;
}): Promise<Blob> {
  const resp = await fetch('/api/guides/narration-tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: params.text,
      language: params.language,
      voiceName: params.voiceName || 'Kore',
    }),
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok || !payload?.audioBase64) {
    throw new Error(payload?.error || 'Could not load studio narration audio.');
  }
  const binary = atob(payload.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: payload.mimeType || 'audio/wav' });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawStudioMockupDiagram(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chapter: BroadcastGuideChapter,
  progressInChapter: number
) {
  ctx.save();
  // Frame shell
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = '#181c24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top studio chrome strip
  ctx.fillStyle = '#0f131a';
  drawRoundedRect(ctx, x + 2, y + 2, w - 4, 40, 16);
  ctx.fill();
  ctx.fillStyle = '#ea4335';
  ctx.fillRect(x + 20, y + 15, 14, 14);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('NewsPress Broadcast Studio', x + 44, y + 27);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 13px "Plus Jakarta Sans", system-ui, sans-serif';
  const stepWidth = ctx.measureText(chapter.studioStepLabel).width;
  ctx.fillText(chapter.studioStepLabel, x + w - stepWidth - 20, y + 26);

  const innerX = x + 22;
  const innerY = y + 58;
  const innerW = w - 44;
  const innerH = h - 80;

  const isWide = w > h * 1.1;
  const leftW = isWide ? innerW * 0.56 : innerW;
  const rightX = isWide ? innerX + leftW + 18 : innerX;
  const rightY = isWide ? innerY : innerY + innerH * 0.46;
  const rightW = isWide ? innerW - leftW - 18 : innerW;
  const leftH = isWide ? innerH : innerH * 0.42;
  const rightH = isWide ? innerH : innerH * 0.52;

  // Highlight pulse factor
  const glow = 0.65 + 0.35 * Math.sin(progressInChapter * Math.PI * 3);

  // Left: Monitor + Clip slots
  drawRoundedRect(ctx, innerX, innerY, leftW, leftH * 0.72, 12);
  ctx.fillStyle = '#0b1120';
  ctx.fill();
  if (chapter.highlightKey === 'clips' || chapter.highlightKey === 'connect') {
    ctx.strokeStyle = `rgba(234,67,53,${glow.toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Broadcast frame lower third preview inside monitor
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(innerX + 18, innerY + 18, 92, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CHANNEL BUG', innerX + 26, innerY + 33);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(innerX + 14, innerY + leftH * 0.72 - 38, leftW - 28, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('BREAKING  ·  LIVE TICKER HEADLINE', innerX + 24, innerY + leftH * 0.72 - 21);

  // Clip thumbnails
  const slotGap = 10;
  const slotW = (leftW - slotGap * 2) / 3;
  const slotY = innerY + leftH * 0.77;
  const slotH = Math.max(32, leftH * 0.21);
  for (let i = 0; i < 3; i++) {
    drawRoundedRect(ctx, innerX + i * (slotW + slotGap), slotY, slotW, slotH, 8);
    ctx.fillStyle = chapter.highlightKey === 'clips' ? '#1e293b' : '#141923';
    ctx.fill();
    ctx.strokeStyle =
      chapter.highlightKey === 'clips'
        ? `rgba(234,67,53,${(0.45 + 0.45 * (i === 0 ? glow : 0.4)).toFixed(2)})`
        : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = chapter.highlightKey === 'clips' ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Clip ${i + 1}`, innerX + i * (slotW + slotGap) + 12, slotY + slotH / 2 + 4);
  }

  // Right: Copy / Voice / Review / Publish stacked controls
  const rows = [
    { key: 'story', label: 'Story Manuscript & Location', detail: 'Regional copy · Breaking ticker' },
    { key: 'voice', label: 'Anchor Voice & Branding', detail: 'Language · Pace · Logo bug' },
    { key: 'review', label: 'Step 2 Script & Audio Audit', detail: '60–70w copy · Title · Cover' },
    { key: 'publish', label: 'Publish to YouTube / Queue', detail: 'Direct Public · P1/P2/P3' },
  ];
  const rowGap = 10;
  const rowH = (rightH - rowGap * 3) / 4;
  rows.forEach((row, idx) => {
    const ry = rightY + idx * (rowH + rowGap);
    const active = chapter.highlightKey === row.key || (chapter.highlightKey === 'connect' && idx === 0);
    drawRoundedRect(ctx, rightX, ry, rightW, rowH, 10);
    ctx.fillStyle = active ? '#251a1d' : '#131720';
    ctx.fill();
    ctx.strokeStyle = active ? `rgba(234,67,53,${glow.toFixed(2)})` : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = active ? 2.5 : 1;
    ctx.stroke();

    ctx.fillStyle = active ? '#ffffff' : '#cbd5e1';
    ctx.font = `${active ? '700' : '600'} 13px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(row.label, rightX + 14, ry + rowH * 0.44);

    ctx.fillStyle = active ? '#fca5a5' : '#64748b';
    ctx.font = '500 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(row.detail, rightX + 14, ry + rowH * 0.74);
  });

  ctx.restore();
}

export async function renderBroadcastGuideVideo(params: {
  formatConfig: BroadcastGuideFormatConfig;
  language: SupportedIndianLanguage;
  includeNarrationAudio?: boolean;
  onProgress?: (percent: number, stage: string) => void;
}): Promise<RenderedGuideVideoResult> {
  const { formatConfig, language, includeNarrationAudio = true, onProgress } = params;
  const isLandscape = formatConfig.format === '16:9';
  const width = isLandscape ? 1280 : 720;
  const height = isLandscape ? 720 : 1280;
  const langMeta = getLanguageMeta(language);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Video canvas renderer is not available in this browser.');
  }

  // Decode optional studio narration audio per chapter
  const audioCtx =
    includeNarrationAudio && typeof AudioContext !== 'undefined' ? new AudioContext() : null;
  const chapterBuffers: Array<{ chapter: BroadcastGuideChapter; buffer: AudioBuffer | null; durationSec: number }> = [];

  for (let i = 0; i < formatConfig.chapters.length; i++) {
    const ch = formatConfig.chapters[i];
    const baseDuration = Math.max(4, ch.endSec - ch.startSec);
    if (audioCtx) {
      onProgress?.(
        Math.round((i / formatConfig.chapters.length) * 35),
        `Preparing ${langMeta.name} narration (${i + 1}/${formatConfig.chapters.length})...`
      );
      try {
        const script = ch.narrationScripts[language] || ch.narrationScripts.te || ch.narrationScripts.en;
        const blob = await fetchChapterNarrationAudio({ text: script, language });
        const arrayBuf = await blob.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
        chapterBuffers.push({
          chapter: ch,
          buffer: decoded,
          durationSec: Math.max(baseDuration, decoded.duration + 0.8),
        });
      } catch {
        chapterBuffers.push({ chapter: ch, buffer: null, durationSec: baseDuration });
      }
    } else {
      chapterBuffers.push({ chapter: ch, buffer: null, durationSec: baseDuration });
    }
  }

  const totalDurationSec = chapterBuffers.reduce((acc, item) => acc + item.durationSec, 0);

  const canvasStream = canvas.captureStream(30);
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  if (audioCtx) {
    audioDest = audioCtx.createMediaStreamDestination();
    for (const track of audioDest.stream.getAudioTracks()) {
      canvasStream.addTrack(track);
    }
  }

  const preferredMimeTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime =
    preferredMimeTypes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ||
    'video/webm';

  const recorder = new MediaRecorder(canvasStream, {
    mimeType: chosenMime,
    videoBitsPerSecond: isLandscape ? 3_500_000 : 2_800_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let thumbnailBlob: Blob | null = null;

  const drawFrame = (
    chapter: BroadcastGuideChapter,
    chapterIdx: number,
    chapterCount: number,
    localProgress: number,
    globalElapsed: number
  ) => {
    // Background slate gradient
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#0b1120');
    bg.addColorStop(0.55, '#111827');
    bg.addColorStop(1, '#090d16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle top accent hairline
    ctx.fillStyle = '#ea4335';
    ctx.fillRect(0, 0, width, 5);

    const padX = isLandscape ? 56 : 38;
    const headerY = isLandscape ? 46 : 62;

    // Quiet top meta
    ctx.fillStyle = '#f87171';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      `BROADCAST STUDIO GUIDE  ·  CHAPTER ${chapterIdx + 1} OF ${chapterCount}`,
      padX,
      headerY
    );

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
    const metaRight = `${langMeta.name} Audio · English CC`;
    ctx.fillText(metaRight, width - padX - ctx.measureText(metaRight).width, headerY);

    // Title
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${isLandscape ? 38 : 34}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const titleLines = wrapLines(ctx, chapter.titleEn, width - padX * 2, 2);
    let ty = headerY + (isLandscape ? 48 : 48);
    for (const line of titleLines) {
      ctx.fillText(line, padX, ty);
      ty += isLandscape ? 44 : 40;
    }

    // Center studio diagram
    const diagramY = ty + (isLandscape ? 20 : 28);
    const captionBoxH = isLandscape ? 122 : 164;
    const diagramH = height - diagramY - captionBoxH - 42;
    drawStudioMockupDiagram(ctx, padX, diagramY, width - padX * 2, diagramH, chapter, localProgress);

    // English caption bar (burned-in for crisp visibility)
    const capY = height - captionBoxH - 28;
    drawRoundedRect(ctx, padX, capY, width - padX * 2, captionBoxH - 12, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = `500 ${isLandscape ? 20 : 22}px "Plus Jakarta Sans", system-ui, sans-serif`;
    const capLines = wrapLines(ctx, chapter.captionEn, width - padX * 2 - 48, 3);
    let cy = capY + 38;
    for (const line of capLines) {
      ctx.fillText(line, padX + 24, cy);
      cy += isLandscape ? 28 : 32;
    }

    // Progress bar at bottom edge
    const pct = Math.min(1, Math.max(0, globalElapsed / Math.max(1, totalDurationSec)));
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, height - 10, width, 10);
    ctx.fillStyle = '#ea4335';
    ctx.fillRect(0, height - 10, width * pct, 10);

    // Timestamp readout
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const stamp = `${formatGuideTimestamp(globalElapsed)} / ${formatGuideTimestamp(totalDurationSec)}`;
    ctx.fillText(stamp, width - padX - ctx.measureText(stamp).width, capY + captionBoxH - 24);
  };

  recorder.start(250);

  let elapsedSec = 0;
  for (let i = 0; i < chapterBuffers.length; i++) {
    const entry = chapterBuffers[i];
    onProgress?.(
      35 + Math.round((i / chapterBuffers.length) * 60),
      `Recording chapter ${i + 1} of ${chapterBuffers.length} (${formatConfig.format})...`
    );

    if (audioCtx && audioDest && entry.buffer) {
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      const source = audioCtx.createBufferSource();
      source.buffer = entry.buffer;
      source.connect(audioDest);
      source.start();
    }

    const chapterStartMs = performance.now();
    const durationMs = entry.durationSec * 1000;

    await new Promise<void>((resolve) => {
      const tick = () => {
        const localElapsedMs = performance.now() - chapterStartMs;
        const localProgress = Math.min(1, localElapsedMs / durationMs);
        drawFrame(
          entry.chapter,
          i,
          chapterBuffers.length,
          localProgress,
          elapsedSec + localElapsedMs / 1000
        );
        if (i === 0 && !thumbnailBlob && localElapsedMs > 180) {
          canvas.toBlob((b) => {
            if (b) thumbnailBlob = b;
          }, 'image/jpeg', 0.9);
        }
        if (localElapsedMs >= durationMs) {
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });

    elapsedSec += entry.durationSec;
  }

  const videoBlob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosenMime }));
    };
    recorder.stop();
  });

  if (audioCtx) {
    await audioCtx.close().catch(() => {});
  }

  if (!thumbnailBlob) {
    thumbnailBlob = await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b || new Blob([], { type: 'image/jpeg' })), 'image/jpeg', 0.9);
    });
  }

  onProgress?.(100, 'Video ready for download or YouTube publishing.');

  const safeFormat = isLandscape ? '16x9' : '9x16';
  return {
    videoBlob,
    thumbnailBlob,
    mimeType: chosenMime,
    durationSec: Math.round(totalDurationSec),
    width,
    height,
    filename: `newspress-broadcast-studio-guide-${safeFormat}-${language}.webm`,
  };
}
