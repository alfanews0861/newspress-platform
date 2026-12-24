/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Platform Super Admin — Broadcast Studio Video Guide Manager
 * Link YouTube Video IDs (16:9 & 9:16 + per-language dubbed overrides),
 * render HD tutorial videos with studio narration & English captions,
 * export .srt subtitles, and publish directly to the connected YouTube channel.
 */

import React, { useState, useEffect } from 'react';
import {
  Youtube,
  Save,
  CheckCircle2,
  AlertCircle,
  Download,
  Film,
  Upload,
  Loader2,
  Tv,
  Smartphone,
  Eye,
  Languages,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { BroadcastGuideConfig, BroadcastGuideFormatKey } from '../../types/broadcastGuide';
import { SUPPORTED_INDIAN_LANGUAGES, SupportedIndianLanguage } from '../../types/youtube';
import {
  BroadcastGuideService,
  downloadTextFile,
  extractYouTubeVideoId,
  formatGuideTimestamp,
  generateEnglishSrt,
  getLanguageMeta,
  openBroadcastGuide,
} from '../../services/broadcastGuideService';
import {
  renderBroadcastGuideVideo,
  RenderedGuideVideoResult,
} from '../../services/broadcastGuideRenderer';
import { YouTubeService } from '../../services/youtubeService';
import { Button } from '../ui/Button';

export const VideoGuideManagerPanel: React.FC = () => {
  const { user } = useAuth();
  const [config, setConfig] = useState<BroadcastGuideConfig>(() =>
    BroadcastGuideService.getInstantConfig()
  );
  const [activeFormat, setActiveFormat] = useState<BroadcastGuideFormatKey>('16:9');
  const [selectedLang, setSelectedLang] = useState<SupportedIndianLanguage>('te');
  const [masterInput, setMasterInput] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Rendering & direct YouTube publishing state
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderProgress, setRenderProgress] = useState<number>(0);
  const [renderStage, setRenderStage] = useState<string>('');
  const [lastRendered, setLastRendered] = useState<RenderedGuideVideoResult | null>(null);
  const [isUploadingYt, setIsUploadingYt] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStage, setUploadStage] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    BroadcastGuideService.loadConfig({ forceRefresh: true })
      .then((loaded) => {
        if (!mounted) return;
        setConfig(loaded);
        setMasterInput(loaded.formats['16:9'].masterYoutubeId || '');
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setMasterInput(config.formats[activeFormat].masterYoutubeId || '');
    setLastRendered(null);
  }, [activeFormat]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeFormatConfig = config.formats[activeFormat];
  const ytAccount = YouTubeService.getConnectedAccount();
  const activeLangMeta = getLanguageMeta(selectedLang);

  const updateFormatField = (patch: Partial<BroadcastGuideConfig['formats']['16:9']>) => {
    setConfig((prev) => ({
      ...prev,
      formats: {
        ...prev.formats,
        [activeFormat]: {
          ...prev.formats[activeFormat],
          ...patch,
        },
      },
    }));
  };

  const handleMasterInputChange = (val: string) => {
    setMasterInput(val);
    const parsed = extractYouTubeVideoId(val);
    updateFormatField({ masterYoutubeId: parsed });
  };

  const handleLanguageOverrideChange = (lang: SupportedIndianLanguage, raw: string) => {
    const parsed = extractYouTubeVideoId(raw);
    setConfig((prev) => {
      const currentOverrides = { ...(prev.formats[activeFormat].languageYoutubeIds || {}) };
      if (parsed) {
        currentOverrides[lang] = parsed;
      } else {
        delete currentOverrides[lang];
      }
      return {
        ...prev,
        formats: {
          ...prev.formats,
          [activeFormat]: {
            ...prev.formats[activeFormat],
            languageYoutubeIds: currentOverrides,
          },
        },
      };
    });
  };

  const handleChapterScriptChange = (
    chapterId: string,
    field: 'titleEn' | 'captionEn' | 'narration',
    value: string
  ) => {
    setConfig((prev) => ({
      ...prev,
      formats: {
        ...prev.formats,
        [activeFormat]: {
          ...prev.formats[activeFormat],
          chapters: prev.formats[activeFormat].chapters.map((ch) => {
            if (ch.id !== chapterId) return ch;
            if (field === 'narration') {
              return {
                ...ch,
                narrationScripts: {
                  ...ch.narrationScripts,
                  [selectedLang]: value,
                },
              };
            }
            return { ...ch, [field]: value };
          }),
        },
      },
    }));
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSaveNotice(null);
    if (masterInput.trim() && !extractYouTubeVideoId(masterInput)) {
      setErrorMsg('Please enter a valid YouTube URL or 11-character Video ID for the master video.');
      return;
    }
    setIsSaving(true);
    try {
      const saved = await BroadcastGuideService.saveConfig(config, user?.email || undefined);
      setConfig(saved);
      setSaveNotice(
        'Video Guide links saved live. Landing Page, Dashboard, Help Center, Broadcast Studio, and User Portal are now synced.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save video guide settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRenderVideo = async () => {
    setErrorMsg(null);
    setSaveNotice(null);
    setIsRendering(true);
    setRenderProgress(0);
    setRenderStage('Initializing HD studio renderer...');
    try {
      const result = await renderBroadcastGuideVideo({
        formatConfig: activeFormatConfig,
        language: selectedLang,
        includeNarrationAudio: true,
        onProgress: (pct, stage) => {
          setRenderProgress(pct);
          setRenderStage(stage);
        },
      });
      setLastRendered(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Video rendering failed in this browser.');
    } finally {
      setIsRendering(false);
    }
  };

  const handleDownloadRendered = () => {
    if (!lastRendered) return;
    const url = URL.createObjectURL(lastRendered.videoBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = lastRendered.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadSrt = () => {
    const srt = generateEnglishSrt(activeFormatConfig);
    const suffix = activeFormat === '16:9' ? '16x9' : '9x16';
    downloadTextFile(`broadcast-studio-guide-${suffix}-en.srt`, srt);
  };

  const handleUploadToYouTube = async () => {
    if (!lastRendered) {
      setErrorMsg('Please render the video first before uploading to YouTube.');
      return;
    }
    if (!ytAccount.isConnected) {
      setErrorMsg('Connect your official YouTube channel in Channel Settings first, then upload.');
      return;
    }
    setErrorMsg(null);
    setSaveNotice(null);
    setIsUploadingYt(true);
    setUploadProgress(5);
    setUploadStage('Preparing YouTube upload...');

    try {
      const chaptersList = activeFormatConfig.chapters
        .map((c) => `${formatGuideTimestamp(c.startSec)} ${c.titleEn}`)
        .join('\n');
      const titleSuffix = activeFormat === '9:16' ? '#Shorts ' : '';
      const result = await YouTubeService.uploadVideoAndThumbnail({
        videoBlob: lastRendered.videoBlob,
        thumbnailBlob: lastRendered.thumbnailBlob,
        title: `${titleSuffix}How to Publish News in Broadcast Studio (${activeLangMeta.name} Audio · English CC)`,
        description: `Step-by-step walkthrough of NewsPress Broadcast Studio.\n\nChapters:\n${chaptersList}\n\nAudio: ${activeLangMeta.name} · Captions: English`,
        tags: ['NewsPress', 'BroadcastStudio', 'Journalism', 'Newsroom', activeLangMeta.name],
        categoryId: '27', // Education
        privacyStatus: 'unlisted',
        language: selectedLang,
        captionsSrt: generateEnglishSrt(activeFormatConfig),
        onProgress: (pct, msg) => {
          setUploadProgress(pct);
          setUploadStage(msg);
        },
      });

      const uploadedId = extractYouTubeVideoId(result.videoId || result.youtubeUrl);
      if (uploadedId) {
        if (selectedLang === config.primaryLanguage || !activeFormatConfig.masterYoutubeId) {
          setMasterInput(uploadedId);
          updateFormatField({ masterYoutubeId: uploadedId });
        } else {
          handleLanguageOverrideChange(selectedLang, uploadedId);
        }
        setSaveNotice(
          `Uploaded to YouTube (Unlisted) as ${uploadedId}. Review in YouTube Studio, add dubbed audio tracks if desired, then click Save Live Links.`
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Direct YouTube upload failed. Download the rendered video and upload manually.');
    } finally {
      setIsUploadingYt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Broadcast Studio Video Guides
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Host walkthrough videos on YouTube for zero server egress. Updates reflect across Landing Page, Dashboard, Help Center, Broadcast Studio, and User Portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openBroadcastGuide({ format: activeFormat, language: selectedLang })}
            className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Player</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Live Links</span>
          </Button>
        </div>
      </div>

      {saveNotice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{saveNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Format & Narration Language Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActiveFormat('16:9')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeFormat === '16:9'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>16:9 Full Walkthrough</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveFormat('9:16')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              activeFormat === '9:16'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>9:16 Quick Short</span>
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Languages className="w-4 h-4 text-slate-500" />
          <span className="font-medium">Working Language:</span>
          <select
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value as SupportedIndianLanguage)}
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
          >
            {SUPPORTED_INDIAN_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.nativeName}){l.code === 'te' ? ' · Original' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Section 1: Master YouTube Video Link & Multi-Language Audio Setting */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center gap-2">
            <Youtube className="w-4 h-4 text-red-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              YouTube Video Source ({activeFormat})
            </h3>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Master YouTube URL or Video ID (Telugu primary + multi-language audio)
            </label>
            <input
              type="text"
              value={masterInput}
              onChange={(e) => handleMasterInputChange(e.target.value)}
              placeholder="e.g. https://youtu.be/dQw4w9WgXcQ or 11-character ID"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeFormatConfig.masterYoutubeId
                ? `Linked Video ID: ${activeFormatConfig.masterYoutubeId}`
                : 'Not linked yet — viewers see the playable narrated walkthrough until a YouTube ID is saved.'}
            </p>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={config.multiLanguageAudioEnabled}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, multiLanguageAudioEnabled: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              <strong className="block text-slate-900 dark:text-white">
                YouTube Multi-Language Audio &amp; Dubbed Track Hints
              </strong>
              Guides viewers to select their regional language under YouTube player Settings &gt; Audio Track when a dedicated language video ID is not supplied below.
            </span>
          </label>
        </div>

        {/* Section 2: Render & Direct YouTube Upload */}
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Render &amp; Publish ({activeFormat} · {activeLangMeta.name})
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {activeFormat === '16:9' ? '1280×720 HD' : '720×1280 Vertical'}
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Compiles all {activeFormatConfig.chapters.length} storyboard chapters with English lower-third captions and studio-mastered {activeLangMeta.name} narration into a downloadable WebM video ready for YouTube.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={handleRenderVideo}
              disabled={isRendering || isUploadingYt}
              className="inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isRendering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              <span>{isRendering ? 'Rendering...' : 'Render HD Video'}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadSrt}
              className="inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download English .srt</span>
            </Button>
          </div>

          {isRendering && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400">
                <span>{renderStage}</span>
                <span className="font-mono tabular-nums">{renderProgress}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-blue-600 transition-all" style={{ width: `${renderProgress}%` }} />
              </div>
            </div>
          )}

          {lastRendered && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Rendered · {formatGuideTimestamp(lastRendered.durationSec)} · {(lastRendered.videoBlob.size / (1024 * 1024)).toFixed(1)} MB
                </span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {lastRendered.width}×{lastRendered.height}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={handleDownloadRendered} className="cursor-pointer">
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  Download Video (.webm)
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleUploadToYouTube}
                  disabled={isUploadingYt}
                  className="bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                >
                  {isUploadingYt ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  <span>{isUploadingYt ? `Uploading ${uploadProgress}%` : 'Upload Unlisted to YouTube'}</span>
                </Button>
              </div>
              {isUploadingYt && <p className="text-[11px] text-slate-500">{uploadStage}</p>}
              {!ytAccount.isConnected && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Tip: Connect your official YouTube channel in Settings to publish directly from here, or download the video and upload via YouTube Studio.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Per-Language Dedicated YouTube ID Overrides */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Optional Dedicated Language Video IDs ({activeFormat})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Leave blank to use the master video with YouTube Multi-Language Audio. Fill any row if you upload a separate dubbed video for that Indian language.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[560px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-semibold">Language</th>
                <th className="py-2 pr-4 font-semibold">Role</th>
                <th className="py-2 font-semibold">YouTube URL / Video ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {SUPPORTED_INDIAN_LANGUAGES.map((lang) => (
                <tr key={lang.code} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="py-2 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {lang.name} <span className="text-slate-500">({lang.nativeName})</span>
                  </td>
                  <td className="py-2 pr-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {lang.code === 'te' ? 'Primary Voiceover' : 'Dubbed Track'}
                  </td>
                  <td className="py-1.5">
                    <input
                      type="text"
                      value={activeFormatConfig.languageYoutubeIds?.[lang.code] || ''}
                      onChange={(e) => handleLanguageOverrideChange(lang.code, e.target.value)}
                      placeholder="Uses master video when blank"
                      className="w-full max-w-sm h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 4: Storyboard Script Editor */}
      <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Storyboard Captions &amp; Narration Scripts ({activeFormat} · {activeLangMeta.name})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Edit English on-screen captions and the {activeLangMeta.name} presenter voiceover copy used for rendering and interactive playback.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {activeFormatConfig.chapters.map((ch) => (
            <div key={ch.id} className="py-4 first:pt-0 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-3 space-y-1">
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {formatGuideTimestamp(ch.startSec)} – {formatGuideTimestamp(ch.endSec)}
                </div>
                <input
                  type="text"
                  value={ch.titleEn}
                  onChange={(e) => handleChapterScriptChange(ch.id, 'titleEn', e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-4 space-y-1">
                <label className="text-[11px] font-medium text-slate-500">English Screen Caption</label>
                <textarea
                  rows={2}
                  value={ch.captionEn}
                  onChange={(e) => handleChapterScriptChange(ch.id, 'captionEn', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="lg:col-span-5 space-y-1">
                <label className="text-[11px] font-medium text-slate-500">
                  Narration Script ({activeLangMeta.name})
                </label>
                <textarea
                  rows={2}
                  value={ch.narrationScripts[selectedLang] || ''}
                  onChange={(e) => handleChapterScriptChange(ch.id, 'narration', e.target.value)}
                  placeholder={`Enter ${activeLangMeta.name} narration line...`}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
