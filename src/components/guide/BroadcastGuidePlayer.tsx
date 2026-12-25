/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Reusable Broadcast Studio Video Guide Player
 * Zero-egress YouTube embed (16:9 full walkthrough + 9:16 short reel)
 * with Telugu primary narration, English captions, multi-language Indian selector,
 * and an interactive narrated chapter walkthrough fallback before YouTube links are saved.
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Subtitles,
  Download,
  Copy,
  Check,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Tv,
  Smartphone,
  Languages,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  BroadcastGuideChapter,
  BroadcastGuideConfig,
  BroadcastGuideFormatKey,
} from '../../types/broadcastGuide';
import { SUPPORTED_INDIAN_LANGUAGES, SupportedIndianLanguage } from '../../types/youtube';
import {
  BROADCAST_GUIDE_UPDATED_EVENT,
  BroadcastGuideService,
  buildYouTubeEmbedUrl,
  downloadTextFile,
  formatGuideTimestamp,
  generateEnglishSrt,
  getLanguageMeta,
  resolveYouTubeIdForLanguage,
} from '../../services/broadcastGuideService';
import { fetchChapterNarrationAudio } from '../../services/broadcastGuideRenderer';

export interface BroadcastGuidePlayerProps {
  initialFormat?: BroadcastGuideFormatKey;
  initialLanguage?: SupportedIndianLanguage;
  initialStartSec?: number;
  initialChapterId?: string;
  compact?: boolean;
  onOpenStudio?: () => void;
  showStudioCta?: boolean;
  className?: string;
}

const STUDIO_STAGE_STEPS: Array<{
  key: BroadcastGuideChapter['highlightKey'];
  label: string;
  detail: string;
}> = [
  { key: 'clips', label: '1–3 Field Clips', detail: 'Sequential footage & framing' },
  { key: 'story', label: 'Story & Ticker', detail: 'Regional copy · Location pin' },
  { key: 'voice', label: 'Voice & Branding', detail: 'Anchor tone · Logo · Banners' },
  { key: 'review', label: 'Step 2 Audit', detail: '60–70w script · Title · Cover' },
  { key: 'publish', label: 'YouTube Release', detail: 'Direct public or P1/P2/P3 queue' },
];

export const BroadcastGuidePlayer: React.FC<BroadcastGuidePlayerProps> = ({
  initialFormat = '16:9',
  initialLanguage = 'te',
  initialStartSec = 0,
  initialChapterId,
  compact = false,
  onOpenStudio,
  showStudioCta = false,
  className = '',
}) => {
  const [config, setConfig] = useState<BroadcastGuideConfig>(() =>
    BroadcastGuideService.getInstantConfig()
  );
  const [format, setFormat] = useState<BroadcastGuideFormatKey>(initialFormat);
  const [language, setLanguage] = useState<SupportedIndianLanguage>(initialLanguage);
  const [activeChapterIdx, setActiveChapterIdx] = useState<number>(0);
  const [youtubeStartSec, setYoutubeStartSec] = useState<number>(initialStartSec);
  const [iframeKey, setIframeKey] = useState<number>(0);

  // Interactive fallback walkthrough state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedInChapter, setElapsedInChapter] = useState<number>(0);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [isNarrationLoading, setIsNarrationLoading] = useState<boolean>(false);
  const [narrationEnabled, setNarrationEnabled] = useState<boolean>(true);
  const [narrationNotice, setNarrationNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlCacheRef = useRef<Map<string, string>>(new Map());
  const activeFetchIdRef = useRef<number>(0);
  const serverTtsUnavailableRef = useRef<boolean>(false);

  useEffect(() => {
    let mounted = true;
    BroadcastGuideService.loadConfig()
      .then((loaded) => {
        if (mounted) setConfig(loaded);
      })
      .catch(() => {});

    const handleUpdated = (e: Event) => {
      const next = (e as CustomEvent<BroadcastGuideConfig>).detail;
      if (next && mounted) setConfig(next);
    };
    window.addEventListener(BROADCAST_GUIDE_UPDATED_EVENT, handleUpdated);
    return () => {
      mounted = false;
      window.removeEventListener(BROADCAST_GUIDE_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  useEffect(() => {
    setFormat(initialFormat);
  }, [initialFormat]);

  useEffect(() => {
    setLanguage(initialLanguage);
  }, [initialLanguage]);

  const formatConfig = config.formats[format];
  const chapters = formatConfig.chapters;
  const activeChapter = chapters[activeChapterIdx] || chapters[0];
  const langMeta = getLanguageMeta(language);

  useEffect(() => {
    if (!initialChapterId) return;
    const found = chapters.findIndex((c) => c.id === initialChapterId);
    if (found >= 0) {
      setActiveChapterIdx(found);
      setYoutubeStartSec(chapters[found].startSec);
    }
  }, [initialChapterId, chapters]);

  const resolvedYoutube = useMemo(
    () => resolveYouTubeIdForLanguage(formatConfig, language),
    [formatConfig, language]
  );

  const embedUrl = useMemo(() => {
    if (!resolvedYoutube.videoId) return '';
    return buildYouTubeEmbedUrl({
      videoId: resolvedYoutube.videoId,
      startSec: youtubeStartSec,
      language,
      autoplay: false,
    });
  }, [resolvedYoutube.videoId, youtubeStartSec, language]);

  const stopNarrationAudio = useCallback(() => {
    activeFetchIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel quirks
      }
    }
    setIsNarrationLoading(false);
  }, []);

  // Cleanup object URLs on unmount & preload browser voices for instant playback
  useEffect(() => {
    const cache = audioUrlCacheRef.current;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore browser voice enumeration errors
      }
    }
    return () => {
      stopNarrationAudio();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, [stopNarrationAudio]);

  const LANG_TO_BCP47: Record<SupportedIndianLanguage, string> = useMemo(
    () => ({
      te: 'te-IN',
      hi: 'hi-IN',
      ta: 'ta-IN',
      kn: 'kn-IN',
      ml: 'ml-IN',
      bn: 'bn-IN',
      mr: 'mr-IN',
      gu: 'gu-IN',
      pa: 'pa-IN',
      or: 'or-IN',
      en: 'en-IN',
    }),
    []
  );

  const advanceToNextChapter = useCallback(() => {
    setActiveChapterIdx((prev) => {
      if (prev + 1 < chapters.length) {
        setElapsedInChapter(0);
        return prev + 1;
      }
      setIsPlaying(false);
      return prev;
    });
  }, [chapters.length]);

  const speakWithBrowserFallback = useCallback(
    (
      chapter: BroadcastGuideChapter,
      targetLang: SupportedIndianLanguage,
      fetchId: number,
      reasonNotice?: string
    ) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setNarrationNotice(
          reasonNotice || 'Voice narration is unavailable on this browser. Follow the English captions below.'
        );
        return false;
      }
      const synth = window.speechSynthesis;
      const bcp47 = LANG_TO_BCP47[targetLang] || 'te-IN';
      const voices = synth.getVoices ? synth.getVoices() : [];
      const exactVoice =
        voices.find((v) => v.lang?.toLowerCase() === bcp47.toLowerCase()) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(targetLang.toLowerCase()));
      const enVoice =
        voices.find((v) => v.lang?.toLowerCase() === 'en-in') ||
        voices.find((v) => v.lang?.toLowerCase().startsWith('en'));

      // Prefer exact Indian language script voice; if device lacks that voice pack, speak clear English caption
      const textToSpeak = exactVoice
        ? chapter.narrationScripts[targetLang] || chapter.narrationScripts.te || chapter.captionEn
        : chapter.captionEn;

      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = exactVoice ? exactVoice.lang : enVoice?.lang || 'en-IN';
        if (exactVoice) utterance.voice = exactVoice;
        else if (enVoice) utterance.voice = enVoice;
        utterance.rate = 0.98;
        utterance.pitch = 1.0;

        utterance.onend = () => {
          if (fetchId !== activeFetchIdRef.current) return;
          advanceToNextChapter();
        };
        utterance.onerror = () => {
          if (fetchId !== activeFetchIdRef.current) return;
          setNarrationNotice('Device voice playback stopped. You can follow every step with English captions.');
        };

        setNarrationNotice(
          exactVoice
            ? `Playing device voice narration (${getLanguageMeta(targetLang).name}).`
            : `Playing English device voice readout (no ${getLanguageMeta(targetLang).name} voice pack installed on this device).`
        );
        synth.speak(utterance);
        return true;
      } catch {
        setNarrationNotice(
          reasonNotice || 'Voice narration is unavailable on this browser. Follow the English captions below.'
        );
        return false;
      }
    },
    [LANG_TO_BCP47, advanceToNextChapter]
  );

  const playChapterNarration = useCallback(
    async (chapter: BroadcastGuideChapter, targetLang: SupportedIndianLanguage) => {
      if (!narrationEnabled) return;
      stopNarrationAudio();
      setNarrationNotice(null);
      const fetchId = ++activeFetchIdRef.current;
      const script =
        chapter.narrationScripts[targetLang] ||
        chapter.narrationScripts.te ||
        chapter.narrationScripts.en;
      const cacheKey = `${targetLang}:${chapter.id}:${script.slice(0, 60)}`;
      let url = audioUrlCacheRef.current.get(cacheKey);

      if (!url && serverTtsUnavailableRef.current) {
        speakWithBrowserFallback(chapter, targetLang, fetchId);
        return;
      }

      try {
        if (!url) {
          setIsNarrationLoading(true);
          const blob = await fetchChapterNarrationAudio({ text: script, language: targetLang });
          if (fetchId !== activeFetchIdRef.current) return;
          url = URL.createObjectURL(blob);
          audioUrlCacheRef.current.set(cacheKey, url);
        }
        if (fetchId !== activeFetchIdRef.current) return;
        setIsNarrationLoading(false);
        const audio = audioRef.current || new Audio();
        audioRef.current = audio;
        audio.src = url;
        audio.onended = () => {
          if (fetchId !== activeFetchIdRef.current) return;
          advanceToNextChapter();
        };
        await audio.play();
      } catch (err: any) {
        if (fetchId !== activeFetchIdRef.current) return;
        setIsNarrationLoading(false);
        serverTtsUnavailableRef.current = true;
        speakWithBrowserFallback(
          chapter,
          targetLang,
          fetchId,
          err?.message || 'Voice narration is temporarily unavailable.'
        );
      }
    },
    [narrationEnabled, stopNarrationAudio, advanceToNextChapter, speakWithBrowserFallback]
  );

  // Trigger narration playback whenever playing state, chapter, or language changes in walkthrough mode
  useEffect(() => {
    if (resolvedYoutube.videoId) {
      stopNarrationAudio();
      setIsPlaying(false);
      return;
    }
    if (!isPlaying) {
      stopNarrationAudio();
      return;
    }
    if (narrationEnabled) {
      void playChapterNarration(activeChapter, language);
    }
  }, [
    isPlaying,
    activeChapter,
    language,
    resolvedYoutube.videoId,
    narrationEnabled,
    playChapterNarration,
    stopNarrationAudio,
  ]);

  // Smooth progress timer for interactive walkthrough mode
  useEffect(() => {
    if (resolvedYoutube.videoId || !isPlaying) return;
    const chapterDuration = Math.max(4, activeChapter.endSec - activeChapter.startSec);
    const interval = window.setInterval(() => {
      setElapsedInChapter((prev) => {
        const next = prev + 0.25;
        if (next >= chapterDuration && !narrationEnabled) {
          if (activeChapterIdx + 1 < chapters.length) {
            setActiveChapterIdx(activeChapterIdx + 1);
            return 0;
          }
          setIsPlaying(false);
          return chapterDuration;
        }
        return Math.min(next, chapterDuration);
      });
    }, 250);
    return () => window.clearInterval(interval);
  }, [
    isPlaying,
    resolvedYoutube.videoId,
    activeChapter,
    activeChapterIdx,
    chapters.length,
    narrationEnabled,
  ]);

  const handleSelectFormat = (next: BroadcastGuideFormatKey) => {
    stopNarrationAudio();
    setIsPlaying(false);
    setElapsedInChapter(0);
    setActiveChapterIdx(0);
    setYoutubeStartSec(0);
    setFormat(next);
    setIframeKey((k) => k + 1);
  };

  const handleSelectLanguage = (next: SupportedIndianLanguage) => {
    stopNarrationAudio();
    setNarrationNotice(null);
    setLanguage(next);
    setIframeKey((k) => k + 1);
  };

  const handleJumpChapter = (idx: number) => {
    const target = chapters[idx];
    if (!target) return;
    setActiveChapterIdx(idx);
    setElapsedInChapter(0);
    setNarrationNotice(null);
    if (resolvedYoutube.videoId) {
      setYoutubeStartSec(target.startSec);
      setIframeKey((k) => k + 1);
    } else if (!isPlaying) {
      setIsPlaying(true);
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateEnglishSrt(formatConfig);
    const suffix = format === '16:9' ? '16x9' : '9x16';
    downloadTextFile(`broadcast-studio-guide-${suffix}-en.srt`, srt, 'text/plain;charset=utf-8');
  };

  const handleCopyShareLink = async () => {
    const shareUrl = resolvedYoutube.videoId
      ? `https://youtu.be/${resolvedYoutube.videoId}${activeChapter.startSec > 0 ? `?t=${activeChapter.startSec}` : ''}`
      : `${window.location.origin}/help?guide=${encodeURIComponent(format)}&lang=${encodeURIComponent(language)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const chapterDuration = Math.max(4, activeChapter.endSec - activeChapter.startSec);
  const globalElapsed = activeChapter.startSec + elapsedInChapter;
  const totalProgressPct = Math.min(100, (globalElapsed / Math.max(1, formatConfig.durationSec)) * 100);
  const isVertical = format === '9:16';
  const activeNarrationText =
    activeChapter.narrationScripts[language] ||
    activeChapter.narrationScripts.te ||
    activeChapter.narrationScripts.en;

  return (
    <div
      className={`rounded-2xl border border-[#e0e3e7] dark:border-[#3c4043] bg-white dark:bg-[#1e2023] overflow-hidden ${className}`}
    >
      {/* Top Toolbar: Format Toggle + Multi-Language Selector */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <span className="font-semibold text-[#c5221f] dark:text-[#f28b82]">Broadcast Studio Guide</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatGuideTimestamp(formatConfig.durationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{chapters.length} Chapters</span>
            <span aria-hidden="true">·</span>
            <span>English Captions</span>
          </div>
          {!compact && (
            <h3 className="text-base sm:text-lg font-bold text-[#202124] dark:text-[#f8f9fa] tracking-tight mt-0.5 truncate">
              {config.title}
            </h3>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Format Switcher: 16:9 / 9:16 */}
          <div
            className="inline-flex items-center p-1 rounded-lg bg-[#f1f3f4] dark:bg-[#2a2d31]"
            role="tablist"
            aria-label="Video format"
          >
            <button
              type="button"
              role="tab"
              aria-selected={format === '16:9'}
              onClick={() => handleSelectFormat('16:9')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                format === '16:9'
                  ? 'bg-white dark:bg-[#1e2023] text-[#202124] dark:text-white shadow-xs'
                  : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5 shrink-0" />
              <span>16:9 Full</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={format === '9:16'}
              onClick={() => handleSelectFormat('9:16')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                format === '9:16'
                  ? 'bg-white dark:bg-[#1e2023] text-[#202124] dark:text-white shadow-xs'
                  : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>9:16 Short</span>
            </button>
          </div>

          {/* Language Selector (Telugu primary + 10 Indian languages) */}
          <label className="relative inline-flex items-center">
            <span className="sr-only">Audio narration language</span>
            <Languages className="w-3.5 h-3.5 text-[#5f6368] dark:text-[#9aa0a6] absolute left-2.5 pointer-events-none" />
            <select
              value={language}
              onChange={(e) => handleSelectLanguage(e.target.value as SupportedIndianLanguage)}
              className="min-h-[38px] pl-8 pr-7 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ea4335] cursor-pointer"
            >
              {SUPPORTED_INDIAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName}){lang.code === 'te' ? ' · Original' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Main Content Split: Video Stage + Chapter Index */}
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Video Stage (8 cols) */}
        <div className="lg:col-span-8 bg-[#0f172a] flex flex-col justify-between">
          <div className={`w-full flex items-center justify-center ${isVertical ? 'py-5 px-4' : ''}`}>
            <div
              className={`relative w-full overflow-hidden bg-[#0b1120] ${
                isVertical
                  ? resolvedYoutube.videoId
                    ? 'max-w-[300px] sm:max-w-[320px] aspect-[9/16] rounded-xl border border-white/10'
                    : 'max-w-[340px] min-h-[480px] rounded-xl border border-white/10 flex'
                  : resolvedYoutube.videoId
                  ? 'aspect-video'
                  : 'min-h-[390px] sm:min-h-[420px] flex'
              }`}
            >
              {resolvedYoutube.videoId ? (
                <iframe
                  key={`${iframeKey}-${resolvedYoutube.videoId}-${format}-${language}`}
                  src={embedUrl}
                  title={`${config.title} (${format} - ${langMeta.name})`}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              ) : (
                /* Interactive Studio Walkthrough Fallback (plays live narration + English captions) */
                <div className="w-full flex flex-col justify-between gap-4 p-4 sm:p-6 text-white select-none">
                  {/* Top Frame Metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-300">
                    <span className="font-semibold text-[#f87171] whitespace-nowrap">
                      Chapter {activeChapter.index} of {chapters.length} · {activeChapter.studioStepLabel}
                    </span>
                    <span className="tabular-nums text-slate-400 whitespace-nowrap">
                      {langMeta.name} Audio · EN Captions
                    </span>
                  </div>

                  {/* Center Visual Stage */}
                  <div className="space-y-3 sm:space-y-3.5">
                    <div className="space-y-1">
                      <h4 className="text-lg sm:text-2xl font-bold tracking-tight text-white leading-snug text-balance">
                        {activeChapter.titleEn}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-xl">
                        {activeChapter.summaryEn}
                      </p>
                    </div>

                    {/* Visual Newsroom Workflow Strip */}
                    <div
                      className={`grid gap-2 ${
                        isVertical ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-5'
                      }`}
                    >
                      {STUDIO_STAGE_STEPS.map((st) => {
                        const isActive =
                          activeChapter.highlightKey === st.key ||
                          (activeChapter.highlightKey === 'connect' && st.key === 'clips');
                        return (
                          <div
                            key={st.key}
                            className={`rounded-lg p-2.5 border transition-colors ${
                              isActive
                                ? 'bg-[#2a1518] border-[#ea4335] text-white'
                                : 'bg-white/[0.04] border-white/10 text-slate-400'
                            }`}
                          >
                            <div className="text-[11px] font-semibold leading-tight truncate">
                              {st.label}
                            </div>
                            {!isVertical && (
                              <div className="text-[10px] mt-0.5 text-slate-400 leading-tight">
                                {st.detail}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Primary Center Play / Pause Button */}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isPlaying) {
                            setNarrationNotice(null);
                            setIsPlaying(true);
                          } else {
                            setIsPlaying(false);
                          }
                        }}
                        className="min-h-[42px] px-5 rounded-lg bg-[#ea4335] hover:bg-[#d33426] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        {isNarrationLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : isPlaying ? (
                          <Pause className="w-4 h-4 shrink-0" />
                        ) : (
                          <Play className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {isNarrationLoading
                            ? 'Loading narration...'
                            : isPlaying
                            ? 'Pause Walkthrough'
                            : `Play in ${langMeta.name}`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          stopNarrationAudio();
                          setActiveChapterIdx(0);
                          setElapsedInChapter(0);
                          setNarrationNotice(null);
                          setIsPlaying(true);
                        }}
                        className="min-h-[42px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        <span>Restart</span>
                      </button>
                    </div>

                    {narrationNotice && (
                      <p className="text-[11px] text-slate-300 leading-snug">
                        {narrationNotice}
                      </p>
                    )}
                  </div>

                  {/* English Screen Captions Bar */}
                  <div className="space-y-2.5">
                    {showCaptions && (
                      <div className="rounded-lg bg-black/75 border border-white/15 px-3.5 py-2.5">
                        <p className="text-xs sm:text-[13px] font-medium text-white leading-relaxed">
                          {activeChapter.captionEn}
                        </p>
                      </div>
                    )}

                    {/* Playback Scrubber & Controls */}
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-[#ea4335] transition-all duration-200"
                          style={{ width: `${totalProgressPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleJumpChapter(Math.max(0, activeChapterIdx - 1))}
                            disabled={activeChapterIdx === 0}
                            className="p-1.5 rounded hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                            aria-label="Previous chapter"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="tabular-nums font-mono">
                            {formatGuideTimestamp(globalElapsed)} / {formatGuideTimestamp(formatConfig.durationSec)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleJumpChapter(Math.min(chapters.length - 1, activeChapterIdx + 1))}
                            disabled={activeChapterIdx >= chapters.length - 1}
                            className="p-1.5 rounded hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                            aria-label="Next chapter"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setNarrationEnabled((v) => !v);
                              if (narrationEnabled) stopNarrationAudio();
                            }}
                            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                              narrationEnabled ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/10'
                            }`}
                          >
                            {narrationEnabled ? (
                              <Volume2 className="w-3 h-3" />
                            ) : (
                              <VolumeX className="w-3 h-3" />
                            )}
                            <span>Voice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCaptions((v) => !v)}
                            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                              showCaptions ? 'bg-white/15 text-white' : 'text-slate-400 hover:bg-white/10'
                            }`}
                          >
                            <Subtitles className="w-3 h-3" />
                            <span>CC EN</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stage Footer Bar: Audio track hint + quick actions */}
          <div className="px-4 py-2.5 bg-[#0b1120] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <span>
              {resolvedYoutube.videoId
                ? resolvedYoutube.isDedicatedLanguageTrack
                  ? `Playing YouTube ${langMeta.name} edition with English captions enabled.`
                  : config.multiLanguageAudioEnabled
                  ? `Hosted on YouTube · Select "${langMeta.name}" under Settings > Audio Track & CC for dubbed playback.`
                  : 'Hosted on YouTube · English captions enabled by default.'
                : `Interactive walkthrough active (${langMeta.name} narration · English captions). Administrators can attach live YouTube links in Video Guides.`}
            </span>

            <div className="flex items-center gap-3 shrink-0">
              {resolvedYoutube.videoId && (
                <a
                  href={`https://youtu.be/${resolvedYoutube.videoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-slate-200 hover:text-white font-medium whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open on YouTube</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleDownloadSrt}
                className="inline-flex items-center gap-1 text-slate-200 hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>Captions (.srt)</span>
              </button>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1 text-slate-200 hover:text-white font-medium cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Chapter Index & Active Script Summary (4 cols) */}
        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#e0e3e7] dark:border-[#3c4043] flex flex-col">
          <div className="px-4 py-3 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
            <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
              Chapters · {formatConfig.labelEn}
            </span>
            <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
              {chapters.length} steps
            </span>
          </div>

          <div className="divide-y divide-[#f1f3f4] dark:divide-[#2e3135] max-h-[320px] lg:max-h-[360px] overflow-y-auto">
            {chapters.map((ch, idx) => {
              const isActive = idx === activeChapterIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleJumpChapter(idx)}
                  className={`w-full px-4 py-3 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#fce8e6]/60 dark:bg-[#ea4335]/15'
                      : 'hover:bg-[#f8f9fa] dark:hover:bg-[#2a2d31]'
                  }`}
                >
                  <span
                    className={`mt-0.5 text-xs font-mono tabular-nums shrink-0 ${
                      isActive
                        ? 'font-bold text-[#c5221f] dark:text-[#f28b82]'
                        : 'text-[#5f6368] dark:text-[#9aa0a6]'
                    }`}
                  >
                    {formatGuideTimestamp(ch.startSec)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs font-semibold leading-snug ${
                        isActive ? 'text-[#202124] dark:text-white' : 'text-[#3c4043] dark:text-[#dadce0]'
                      }`}
                    >
                      {ch.index}. {ch.titleEn}
                    </div>
                    <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] leading-snug mt-0.5 line-clamp-2">
                      {ch.summaryEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Chapter Transcript (Narration Content in Selected Language) */}
          <div className="mt-auto px-4 py-3 bg-[#f8f9fa] dark:bg-[#181a1d] border-t border-[#e0e3e7] dark:border-[#3c4043] space-y-2">
            <div className="text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6]">
              Narration Script ({langMeta.name}) · Chapter {activeChapter.index}
            </div>
            <p className="text-xs text-[#202124] dark:text-[#e8eaed] leading-relaxed line-clamp-3">
              {activeNarrationText}
            </p>
            {showStudioCta && onOpenStudio && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="w-full min-h-[38px] mt-1 px-4 rounded-lg bg-[#ea4335] hover:bg-[#d33426] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Open Broadcast Studio</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
