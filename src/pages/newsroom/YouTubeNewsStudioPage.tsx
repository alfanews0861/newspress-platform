/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress YouTube News Video Studio
 * Two-step editorial broadcast production suite:
 *   Step 1: Story & Footage Setup (3-clip sequencing, WYSIWYG overlay monitor, anchor & cover controls)
 *   Step 2: Pre-Broadcast Review & Publish Desk (editable 60–70w script, 24kHz audio audition + re-record,
 *           YouTube metadata editor, cover preview, Direct Public Publish OR Broadcast Queue P1/P2/P3)
 * Plus integrated Broadcast Queue Monitor Drawer & Persistent Broadcast History Archive.
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Youtube,
  Upload,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Languages,
  RotateCw,
  Rocket,
  ShieldCheck,
  Video,
  FileText,
  Settings,
  Clock,
  Trash2,
  ArrowUp,
  ArrowDown,
  Layers,
  Film,
  MapPin,
  Tv,
  Zap,
  Download,
  Loader2,
  Image as ImageIcon,
  Mic,
  Volume2,
  ArrowLeft,
  ArrowRight,
  Copy,
  Check,
  History,
  Share2,
  BookOpen,
  Flame,
  Sliders,
  Play,
} from 'lucide-react';
import { openBroadcastGuide } from '../../services/broadcastGuideService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { YouTubeQueueDrawer } from '../../components/editorial/YouTubeQueueDrawer';
import { BroadcastHistoryPanel } from '../../components/editorial/BroadcastHistoryPanel';
import {
  YouTubeService,
  YOUTUBE_ACCOUNT_UPDATED_EVENT,
  YOUTUBE_SETTINGS_UPDATED_EVENT,
} from '../../services/youtubeService';
import {
  AIVideoEditorialService,
  PolicyComplianceResult,
} from '../../services/aiVideoEditorialService';
import { ThumbnailGeneratorService } from '../../services/thumbnailGeneratorService';
import { authFetch } from '../../utils/authFetch';
import {
  isWithinFullHd1080p,
  isWithinMaxBroadcastDuration,
  isWithinMaxBroadcastSize,
  formatMegabytes,
  MAX_BROADCAST_VIDEO_DURATION_SEC,
  MAX_BROADCAST_VIDEO_SIZE_BYTES,
  MAX_BROADCAST_VIDEO_SIZE_MB,
  getDefaultPlatformYouTubeClientId,
} from '../../config/videoServiceConfig';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { isUnlimitedPdfAdmin } from '../../services/editionPdfQuotaService';
import { VideoCompositorService } from '../../services/videoCompositorService';
import { YouTubeQueueService } from '../../services/youtubeQueueService';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { marketplaceService } from '../../services/marketplaceService';
import { wireFeedService } from '../../services/wireFeedService';
import { loadMediaBlob } from '../../utils/mediaBlobStore';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import {
  YouTubeConnectedAccount,
  YouTubeChannelBrandingSettings,
  SUPPORTED_INDIAN_LANGUAGES,
  SupportedIndianLanguage,
  YouTubePublishResult,
  YouTubeBroadcastRecord,
  NewsVideoClipItem,
  VOICE_ACTORS,
  EmotionalNewsStyle,
} from '../../types/youtube';
import { YouTubeVideoPriority, PRIORITY_CONFIG } from '../../types/youtubeQueue';
import { navigateTo } from '../../utils/navigation';

/**
 * Authentic Broadcast Navigation Map Pointer Icon:
 * Circular top with hollow center hole and sharp bottom pointer.
 */
export const MapLocationPointerIcon: React.FC<{ className?: string; size?: number }> = ({
  className = 'w-4 h-4',
  size = 20,
}) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="currentColor"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C7.58 2 4 5.58 4 10C4 15.25 12 22 12 22C12 22 20 15.25 20 10C20 5.58 16.42 2 12 2ZM12 13C10.34 13 9 11.66 9 10C9 8.34 10.34 7 12 7C13.66 7 15 8.34 15 10C15 11.66 13.66 13 12 13Z"
    />
  </svg>
);

/**
 * Resolves the ideal broadcast display font style for news ticker crawls across Indian scripts.
 */
export const getBroadcastTickerFont = (
  text: string,
  language?: string
): { fontFamily: string; fontWeight: number; fontLabel: string; isTelugu: boolean } => {
  const content = text || '';
  const isTelugu = /[\u0C00-\u0C7F]/.test(content) || language === 'te';
  if (isTelugu) {
    return {
      fontFamily: '"Ramabhadra", "Noto Sans Telugu", sans-serif',
      fontWeight: 400,
      fontLabel: 'Ramabhadra • Telugu',
      isTelugu: true,
    };
  }
  const isDevanagari = /[\u0900-\u097F]/.test(content) || language === 'hi' || language === 'mr';
  if (isDevanagari) {
    return {
      fontFamily: '"Khand", "Mukta", "Noto Sans Devanagari", sans-serif',
      fontWeight: 600,
      fontLabel: 'Khand • Devanagari',
      isTelugu: false,
    };
  }
  const isTamil = /[\u0B80-\u0BFF]/.test(content) || language === 'ta';
  if (isTamil) {
    return {
      fontFamily: '"Catamaran", "Pavanam", "Noto Sans Tamil", sans-serif',
      fontWeight: 600,
      fontLabel: 'Catamaran • Tamil',
      isTelugu: false,
    };
  }
  const isKannada = /[\u0C80-\u0CFF]/.test(content) || language === 'kn';
  if (isKannada) {
    return {
      fontFamily: '"Noto Sans Kannada", sans-serif',
      fontWeight: 600,
      fontLabel: 'Noto Sans • Kannada',
      isTelugu: false,
    };
  }
  const isMalayalam = /[\u0D00-\u0D7F]/.test(content) || language === 'ml';
  if (isMalayalam) {
    return {
      fontFamily: '"Manjari", "Chilanka", "Noto Sans Malayalam", sans-serif',
      fontWeight: 600,
      fontLabel: 'Manjari • Malayalam',
      isTelugu: false,
    };
  }
  const isBengali = /[\u0980-\u09FF]/.test(content) || language === 'bn';
  if (isBengali) {
    return {
      fontFamily: '"Hind Siliguri", "Noto Sans Bengali", sans-serif',
      fontWeight: 600,
      fontLabel: 'Hind Siliguri • Bengali',
      isTelugu: false,
    };
  }
  const isGujarati = /[\u0A80-\u0AFF]/.test(content) || language === 'gu';
  if (isGujarati) {
    return {
      fontFamily: '"Mukta Vaani", "Noto Sans Gujarati", sans-serif',
      fontWeight: 600,
      fontLabel: 'Mukta Vaani • Gujarati',
      isTelugu: false,
    };
  }
  const isPunjabi = /[\u0A00-\u0A7F]/.test(content) || language === 'pa';
  if (isPunjabi) {
    return {
      fontFamily: '"Mukta Mahee", "Noto Serif Gurmukhi", sans-serif',
      fontWeight: 600,
      fontLabel: 'Mukta Mahee • Punjabi',
      isTelugu: false,
    };
  }
  const isOdia = /[\u0B00-\u0B7F]/.test(content) || language === 'or';
  if (isOdia) {
    return {
      fontFamily: '"Noto Sans Oriya", "Noto Serif Oriya", sans-serif',
      fontWeight: 600,
      fontLabel: 'Noto Sans • Odia',
      isTelugu: false,
    };
  }

  return {
    fontFamily: '"Khand", "Cinzel", "Roboto", "Segoe UI", sans-serif',
    fontWeight: 600,
    fontLabel: 'Khand • Broadcast Display',
    isTelugu: false,
  };
};

interface PreparedBroadcastPackage {
  compliance: PolicyComplianceResult;
  overrideCompliance: boolean;
  voiceOverScript: string;
  youtubeTitle: string;
  youtubeDescription: string;
  youtubeTagsText: string;
  audioBlob: Blob;
  audioUrl: string;
  audioDurationSec: number;
  thumbnailBlob: Blob;
  thumbnailDataUrl: string;
}

interface NewsroomQuickStory {
  id: string;
  headline: string;
  body: string;
  location?: string;
}

const PAN_INDIA_LOCATIONS = [
  'New Delhi',
  'Mumbai',
  'Bengaluru',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Pune',
  'Ahmedabad',
  'Jaipur',
  'Lucknow',
];

const BADGE_PRESETS = [
  'BREAKING!',
  'EXCLUSIVE',
  'TOP STORY',
  'SPECIAL REPORT',
  'HIGH ALERT',
  'LIVE UPDATE',
];

const THEME_OPTIONS: Array<{
  id: 'fire_red' | 'electric_yellow' | 'shock_blue' | 'crimson_dark';
  label: string;
  swatch: string;
}> = [
  { id: 'fire_red', label: 'Breaking Red', swatch: 'bg-red-600' },
  { id: 'electric_yellow', label: 'Headline Gold', swatch: 'bg-amber-400' },
  { id: 'shock_blue', label: 'Broadcast Blue', swatch: 'bg-blue-600' },
  { id: 'crimson_dark', label: 'Prime Crimson', swatch: 'bg-rose-900' },
];

export const YouTubeNewsStudioPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user, isPlatformAdmin, refreshEntitlement } = useAuth();
  const resolvedTenantId =
    currentTenant?.tenantId && currentTenant.tenantId !== 'tenant_default'
      ? currentTenant.tenantId
      : user?.uid
      ? `tenant_${user.uid}`
      : '';

  // Studio top-level navigation & queue drawer
  const [activeView, setActiveView] = useState<'studio' | 'history'>('studio');
  const [studioStep, setStudioStep] = useState<1 | 2>(1);
  const [isQueueDrawerOpen, setIsQueueDrawerOpen] = useState<boolean>(false);
  const [queuePendingCount, setQueuePendingCount] = useState<number>(0);
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [historyRefreshSignal, setHistoryRefreshSignal] = useState<number>(0);

  // Synced settings & connected channel
  const [settings, setSettings] = useState<YouTubeChannelBrandingSettings>(() =>
    YouTubeService.getSettings()
  );
  const [account, setAccount] = useState<YouTubeConnectedAccount>(() =>
    YouTubeService.getConnectedAccount()
  );
  const [hydratedAnimatedLogoUrl, setHydratedAnimatedLogoUrl] = useState<string | null>(null);
  const animatedLogoUrlRef = useRef<string | null>(null);
  const [hydratedLowerThirdBannerUrl, setHydratedLowerThirdBannerUrl] = useState<string | null>(null);
  const lowerThirdBannerUrlRef = useRef<string | null>(null);
  const [hydratedLogoDataUrl, setHydratedLogoDataUrl] = useState<string | null>(null);
  const [lowerThirdCycleSec, setLowerThirdCycleSec] = useState<number>(0);

  // Quick Studio Overrides (initialized from Channel Settings)
  const [selectedLanguage, setSelectedLanguage] = useState<SupportedIndianLanguage>(
    settings.defaultLanguage || 'en'
  );
  const [voiceActorId, setVoiceActorId] = useState<string>(
    settings.voiceActorId || 'ravi_shankar'
  );
  const [speechRate, setSpeechRate] = useState<number>(settings.speechRate || 1.3);
  const [emotionalStyle, setEmotionalStyle] = useState<EmotionalNewsStyle>(
    settings.emotionalStyle || 'emotional_breaking'
  );
  const [clipDurationMode, setClipDurationMode] = useState<
    'bulletin' | '60s' | '120s' | '300s' | 'full'
  >('full');

  // Step 1 Inputs: 3 Sequential Clip Slots + Manuscript + Location + Ticker
  const [clips, setClips] = useState<(NewsVideoClipItem | null)[]>([null, null, null]);
  const clipsRef = useRef<(NewsVideoClipItem | null)[]>([null, null, null]);
  clipsRef.current = clips;

  const [newsText, setNewsText] = useState<string>('');
  const [newsLocation, setNewsLocation] = useState<string>('');
  const [tickerText, setTickerText] = useState<string>('');
  const [isExtractingStory, setIsExtractingStory] = useState<boolean>(false);
  const [isGeneratingDemoVideo, setIsGeneratingDemoVideo] = useState<boolean>(false);

  // Newsroom Story Loader
  const [newsroomStories, setNewsroomStories] = useState<NewsroomQuickStory[]>([]);
  const [showStoryPicker, setShowStoryPicker] = useState<boolean>(false);

  // Cover Thumbnail Studio State
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState<string>('');
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null);
  const [isCustomThumbnailUploaded, setIsCustomThumbnailUploaded] = useState<boolean>(false);
  const [customThumbnailFileName, setCustomThumbnailFileName] = useState<string>('');
  const [thumbnailHeadline, setThumbnailHeadline] = useState<string>('');
  const [thumbnailBadge, setThumbnailBadge] = useState<string>('BREAKING!');
  const [thumbnailCuriosity, setThumbnailCuriosity] = useState<string>('Full Ground Report');
  const [thumbnailThemeColor, setThumbnailThemeColor] = useState<
    'fire_red' | 'electric_yellow' | 'shock_blue' | 'crimson_dark'
  >('fire_red');
  const [thumbnailKeyframeTimeSec, setThumbnailKeyframeTimeSec] = useState<number>(2.0);
  const [isGeneratingThumbnail, setIsGeneratingThumbnail] = useState<boolean>(false);

  // Step 1 -> Step 2 Preparation State
  const [isPreparingPreview, setIsPreparingPreview] = useState<boolean>(false);
  const [prepareStageMessage, setPrepareStageMessage] = useState<string>('');
  const [prepareProgress, setPrepareProgress] = useState<number>(0);
  const [preparedPackage, setPreparedPackage] = useState<PreparedBroadcastPackage | null>(null);
  const preparedAudioUrlRef = useRef<string | null>(null);

  // Step 2 Publish / Queue State
  const [selectedQueuePriority, setSelectedQueuePriority] =
    useState<YouTubeVideoPriority>('P2_PRIMETIME_BULLETIN');
  const [isEnqueueing, setIsEnqueueing] = useState<boolean>(false);
  const [queueSuccessNotice, setQueueSuccessNotice] = useState<string | null>(null);

  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishStage, setPublishStage] = useState<string>('');
  const publishStageRef = useRef<string>('');
  const updatePublishStage = useCallback((stage: string) => {
    publishStageRef.current = stage;
    setPublishStage(stage);
  }, []);
  const [publishProgress, setPublishProgress] = useState<number>(0);
  const [footageValidationError, setFootageValidationError] = useState<string | null>(null);
  const [publishedResult, setPublishedResult] = useState<YouTubePublishResult | null>(null);
  const [youtubeProcessingState, setYoutubeProcessingState] = useState<
    'idle' | 'checking' | 'processing' | 'processed' | 'background'
  >('idle');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [isReconnectingChannel, setIsReconnectingChannel] = useState<boolean>(false);
  const [headlinePreviewIdx, setHeadlinePreviewIdx] = useState<number>(0);
  const [wireFeedTick, setWireFeedTick] = useState<number>(0);
  const [queuedJobNotice, setQueuedJobNotice] = useState<{ jobId: string; title: string } | null>(null);
  const [etaModal, setEtaModal] = useState<{
    jobId: string;
    title: string;
    queuePosition: number;
    estimatedMinutes: number;
    targetTimeMs: number;
  } | null>(null);
  const [etaRemainingSec, setEtaRemainingSec] = useState<number>(0);

  useEffect(() => {
    if (!etaModal) {
      setEtaRemainingSec(0);
      return;
    }
    const updateRemaining = () => {
      const secs = Math.max(0, Math.ceil((etaModal.targetTimeMs - Date.now()) / 1000));
      setEtaRemainingSec(secs);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [etaModal]);
  const [jobActionBusyId, setJobActionBusyId] = useState<string | null>(null);
  const [copiedJobId, setCopiedJobId] = useState<string | null>(null);
  const [serverQueueJobs, setServerQueueJobs] = useState<Array<{
    jobId: string;
    tenantId?: string;
    userId?: string;
    title: string;
    channelTitle?: string;
    status:
      | 'QUEUED'
      | 'CHECKING_CONTENT'
      | 'NEEDS_REVIEW'
      | 'PROCEED_APPROVED'
      | 'PREPARING_STORY'
      | 'PROCESSING'
      | 'PUBLISHED'
      | 'CANCELLED'
      | 'FAILED';
    progress: number;
    stageMessage: string;
    videoId?: string | null;
    youtubeUrl?: string | null;
    sdReady?: boolean;
    complianceMessage?: string | null;
    complianceScore?: number | null;
    needsReview?: boolean;
    error?: string | null;
    retryExpiresAt?: string | null;
    retryCount?: number;
    createdAt: string;
    completedAt?: string | null;
  }>>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refreshServerQueue = useCallback(async () => {
    const jobs = await VideoCompositorService.fetchServerQueueJobs(resolvedTenantId || undefined);
    // Keep existing visible queue rows on transient network/auth errors so items never disappear
    if (jobs === null) {
      return null;
    }

    setServerQueueJobs((prev) => {
      const serverIds = new Set(jobs.map((j) => j.jobId));
      const now = Date.now();
      const recentOptimistic = prev.filter((p) => {
        if (serverIds.has(p.jobId)) return false;
        const ts = new Date(p.createdAt || 0).getTime();
        return Number.isFinite(ts) && now - ts < 60_000;
      });
      return [...recentOptimistic, ...jobs];
    });

    // Sync any newly published server queue jobs owned by the active user into local Broadcast History
    let addedNew = false;
    const existing = YouTubeService.getStoredBroadcastRecords({
      tenantId: resolvedTenantId || undefined,
      userId: user?.uid,
      isPlatformAdmin,
    });
    const existingIds = new Set(existing.map((r) => r.videoId));
    for (const j of jobs) {
      const isOwnedByCurrentUser = Boolean(user?.uid && (!j.userId || j.userId === user.uid));
      if (j.status === 'PUBLISHED' && j.videoId && !existingIds.has(j.videoId) && isOwnedByCurrentUser) {
        await YouTubeService.saveBroadcastRecord({
          videoId: j.videoId,
          tenantId: (j.tenantId && j.tenantId !== 'tenant_default' ? j.tenantId : resolvedTenantId) || '',
          createdBy: j.userId || user?.uid || '',
          youtubeUrl: j.youtubeUrl || `https://www.youtube.com/watch?v=${j.videoId}`,
          embedUrl: `https://www.youtube.com/embed/${j.videoId}`,
          title: j.title,
          publishedAt: j.completedAt || j.createdAt || new Date().toISOString(),
          privacyStatus: 'public',
          thumbnailUrl: `https://img.youtube.com/vi/${j.videoId}/hqdefault.jpg`,
          channelTitle: j.channelTitle || account.channelTitle || 'Connected Channel',
          tags: [],
          status: 'published',
          isSdReady: true,
        });
        addedNew = true;
      }
    }
    if (addedNew) {
      setHistoryRefreshSignal((n) => n + 1);
    }
    return jobs;
  }, [resolvedTenantId, user?.uid, isPlatformAdmin, account.channelTitle]);

  const handleProceedJob = async (jobId: string) => {
    setJobActionBusyId(jobId);
    try {
      const res = await VideoCompositorService.proceedServerQueueJob(jobId);
      if (!res.ok) {
        setErrorMessage(res.error || 'Could not continue this broadcast.');
        return;
      }
      setServerQueueJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
                ...j,
                status: 'PROCEED_APPROVED',
                progress: 30,
                needsReview: false,
                stageMessage: 'Confirmed by publisher. Preparing full news report and studio voiceover...',
              }
            : j
        )
      );
      setTimeout(() => void refreshServerQueue(), 1500);
    } finally {
      setJobActionBusyId(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setJobActionBusyId(jobId);
    setErrorMessage(null);
    try {
      const res = await VideoCompositorService.retryServerQueueJob(jobId);
      if (!res.ok) {
        setErrorMessage(res.error || 'Could not retry this broadcast.');
        return;
      }
      setServerQueueJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
                ...j,
                status: 'PROCEED_APPROVED',
                progress: 20,
                error: null,
                completedAt: null,
                stageMessage: 'Retrying broadcast job...',
              }
            : j
        )
      );
      setTimeout(() => void refreshServerQueue(), 1500);
    } finally {
      setJobActionBusyId(null);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setJobActionBusyId(jobId);
    try {
      const res = await VideoCompositorService.cancelServerQueueJob(jobId);
      if (!res.ok) {
        setErrorMessage(res.error || 'Could not cancel this broadcast.');
        return;
      }
      setServerQueueJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
                ...j,
                status: 'CANCELLED',
                progress: 0,
                needsReview: false,
                stageMessage: 'Cancelled by publisher.',
              }
            : j
        )
      );
      setTimeout(() => void refreshServerQueue(), 1500);
    } finally {
      setJobActionBusyId(null);
    }
  };

  const handleShareJob = async (job: { jobId: string; title: string; youtubeUrl?: string | null }) => {
    if (!job.youtubeUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: job.title, text: job.title, url: job.youtubeUrl });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(job.youtubeUrl);
      setCopiedJobId(job.jobId);
      setTimeout(() => setCopiedJobId(null), 2000);
    } catch {}
  };

  const getFriendlyJobStatusLabel = (job: { status: string; youtubeUrl?: string | null; sdReady?: boolean }): string => {
    switch (job.status) {
      case 'QUEUED':
        return 'Uploaded to Server';
      case 'CHECKING_CONTENT':
        return 'Checking Content';
      case 'NEEDS_REVIEW':
        return 'Review Needed';
      case 'PROCEED_APPROVED':
        return 'Approved';
      case 'PREPARING_STORY':
        return 'Preparing Story & Voice';
      case 'PROCESSING':
        return job.youtubeUrl ? 'Uploaded · SD Finishing' : 'Publishing to YouTube';
      case 'PUBLISHED':
        return job.sdReady ? 'Live on YouTube (SD Ready)' : 'Live on YouTube';
      case 'CANCELLED':
        return 'Cancelled';
      case 'FAILED':
        return 'Needs Attention';
      default:
        return 'In Progress';
    }
  };

  useEffect(() => {
    refreshServerQueue();
  }, [refreshServerQueue]);

  // Subscribe to live Firestore Marketplace wire feed so lower-third headlines always stay up-to-date in real time
  useEffect(() => {
    const unsubscribe = wireFeedService.subscribeLiveWireListings((liveListings) => {
      if (liveListings.length > 0) {
        marketplaceService.upsertLiveWireListings(liveListings);
        setWireFeedTick((n) => n + 1);
      }
    });
    return () => unsubscribe();
  }, []);

  // Poll queue status while any job is actively running on the server (auto-stops when idle)
  useEffect(() => {
    const hasActive = serverQueueJobs.some(
      (j) =>
        j.status === 'QUEUED' ||
        j.status === 'CHECKING_CONTENT' ||
        j.status === 'PROCEED_APPROVED' ||
        j.status === 'PREPARING_STORY' ||
        j.status === 'PROCESSING'
    );
    if (!hasActive) return;
    const timer = setInterval(async () => {
      await refreshServerQueue();
    }, 10000);
    return () => clearInterval(timer);
  }, [serverQueueJobs, refreshServerQueue]);

  // Sync Channel Settings & Connected Account on mount, auth resolution, and throttled window focus
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const lastFocusSyncAtRef = useRef<number>(0);

  const rehydrateBrandingBlobs = useCallback(async (latestSettings: YouTubeChannelBrandingSettings) => {
    try {
      const [animatedBlob, logoImageBlob, lowerThirdBannerBlob] = await Promise.all([
        loadMediaBlob('youtube_animated_logo_blob'),
        loadMediaBlob('youtube_logo_image_blob'),
        loadMediaBlob('youtube_lower_third_banner_blob'),
      ]);

      if (animatedLogoUrlRef.current) {
        URL.revokeObjectURL(animatedLogoUrlRef.current);
        animatedLogoUrlRef.current = null;
      }
      if (animatedBlob) {
        const url = URL.createObjectURL(animatedBlob);
        animatedLogoUrlRef.current = url;
        setHydratedAnimatedLogoUrl(url);
      } else {
        setHydratedAnimatedLogoUrl(null);
      }

      if (lowerThirdBannerUrlRef.current) {
        URL.revokeObjectURL(lowerThirdBannerUrlRef.current);
        lowerThirdBannerUrlRef.current = null;
      }
      if (lowerThirdBannerBlob) {
        const bannerUrl = URL.createObjectURL(lowerThirdBannerBlob);
        lowerThirdBannerUrlRef.current = bannerUrl;
        setHydratedLowerThirdBannerUrl(bannerUrl);
      } else {
        setHydratedLowerThirdBannerUrl(null);
      }

      if (!latestSettings.watermark?.logoDataUrl && logoImageBlob && !animatedBlob) {
        const reader = new FileReader();
        reader.onload = () => {
          setHydratedLogoDataUrl((reader.result as string) || null);
        };
        reader.readAsDataURL(logoImageBlob);
      } else {
        setHydratedLogoDataUrl(latestSettings.watermark?.logoDataUrl || null);
      }
    } catch {
      // Ignore IndexedDB unavailability
    }
  }, []);

  const syncChannelSettings = useCallback(async (options?: { forceChannels?: boolean }) => {
    if (syncInFlightRef.current) return syncInFlightRef.current;
    const run = (async () => {
      try {
        const latestSettings = await YouTubeService.loadSettingsFromCloud();
        await YouTubeService.syncConnectedChannelsFromServer({ force: options?.forceChannels }).catch(() => {});
        const latestAccount = await YouTubeService.ensureFreshTokenSilently();
        setSettings(latestSettings);
        setAccount(latestAccount);
        await rehydrateBrandingBlobs(latestSettings);
      } finally {
        syncInFlightRef.current = null;
      }
    })();
    syncInFlightRef.current = run;
    return run;
  }, [rehydrateBrandingBlobs]);

  useEffect(() => {
    lastFocusSyncAtRef.current = Date.now();
    syncChannelSettings();
    const handleFocus = () => {
      // Throttle window focus refreshes so switching tabs never triggers rapid Cloud Run/Firestore reads
      if (Date.now() - lastFocusSyncAtRef.current < 30_000) return;
      lastFocusSyncAtRef.current = Date.now();
      syncChannelSettings();
    };
    const handleAccountUpdated = () => {
      setAccount(YouTubeService.getConnectedAccount());
    };
    const handleSettingsUpdated = () => {
      // Read local cache directly — NEVER call loadSettingsFromCloud() here or it creates a feedback loop
      const latestLocal = YouTubeService.getSettings();
      setSettings(latestLocal);
      void rehydrateBrandingBlobs(latestLocal);
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener(YOUTUBE_ACCOUNT_UPDATED_EVENT, handleAccountUpdated);
    window.addEventListener(YOUTUBE_SETTINGS_UPDATED_EVENT, handleSettingsUpdated);
    const keepWarmTimer = setInterval(() => {
      YouTubeService.ensureFreshTokenSilently()
        .then((acc) => setAccount(acc))
        .catch(() => {});
    }, 10 * 60 * 1000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener(YOUTUBE_ACCOUNT_UPDATED_EVENT, handleAccountUpdated);
      window.removeEventListener(YOUTUBE_SETTINGS_UPDATED_EVENT, handleSettingsUpdated);
      clearInterval(keepWarmTimer);
    };
  }, [syncChannelSettings, rehydrateBrandingBlobs, user?.uid]);

  const handleQuickReconnectChannel = async () => {
    setIsReconnectingChannel(true);
    try {
      const reconnected = await YouTubeService.connectGoogleYouTubeChannel();
      setAccount(reconnected);
      setErrorMessage(null);
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Could not reconnect YouTube channel. Please try again in Channel Settings.'
      );
    } finally {
      setIsReconnectingChannel(false);
    }
  };

  // Subscribe to Broadcast Queue counts & fetch Broadcast History count
  useEffect(() => {
    const unsubscribe = YouTubeQueueService.subscribe(() => {
      const stats = YouTubeQueueService.getQueueStats(resolvedTenantId || undefined);
      setQueuePendingCount(stats.queuedCount + (stats.scheduledCount || 0) + stats.processingCount);
      if (stats.publishedCount > 0) {
        setHistoryRefreshSignal((n) => n + 1);
      }
    });
    return () => unsubscribe();
  }, [resolvedTenantId]);

  useEffect(() => {
    YouTubeService.getAllBroadcastRecords({
      tenantId: resolvedTenantId || undefined,
      userId: user?.uid,
      isPlatformAdmin,
    })
      .then((list) => setHistoryCount(list.length))
      .catch(() => {});
  }, [resolvedTenantId, user?.uid, isPlatformAdmin, historyRefreshSignal]);

  // Load recent newsroom / marketplace stories for quick pick
  useEffect(() => {
    let active = true;
    const gathered: NewsroomQuickStory[] = [];
    try {
      const subs = newsSubmissionService.getAllArticles(resolvedTenantId || '');
      for (const item of (subs || []).slice(0, 8)) {
        gathered.push({
          id: item.articleId,
          headline: item.headline,
          body: [item.headline, item.leadParagraph, item.bodyContent]
            .filter(Boolean)
            .join('\n\n'),
          location: item.district || item.state || '',
        });
      }
    } catch {
      // Optional story feed
    }
    if (gathered.length < 4) {
      try {
        const listings = marketplaceService.getListings();
        for (const listing of (listings || []).slice(0, 6)) {
          if (!gathered.some((g) => g.headline === listing.title)) {
            gathered.push({
              id: listing.listingId,
              headline: listing.title,
              body: `${listing.title}\n\n${listing.shortDescription || ''}`,
              location: listing.district || listing.state || '',
            });
          }
        }
      } catch {
        // Optional marketplace feed
      }
    }
    if (active) setNewsroomStories(gathered);
    return () => {
      active = false;
    };
  }, [currentTenant?.tenantId]);

  // Cleanup all created object URLs and any unconsumed temporary Storage uploads on unmount
  useEffect(() => {
    return () => {
      clipsRef.current.forEach((c) => {
        if (c?.previewUrl) URL.revokeObjectURL(c.previewUrl);
      });
      if (preparedAudioUrlRef.current) {
        URL.revokeObjectURL(preparedAudioUrlRef.current);
      }
      if (animatedLogoUrlRef.current) {
        URL.revokeObjectURL(animatedLogoUrlRef.current);
      }
      if (lowerThirdBannerUrlRef.current) {
        URL.revokeObjectURL(lowerThirdBannerUrlRef.current);
      }
      VideoCompositorService.cleanupUnconsumedUploads().catch(() => {});
    };
  }, []);

  const activeClips = clips.filter((c): c is NewsVideoClipItem => c !== null);
  const totalFootageDuration = activeClips.reduce((acc, c) => acc + (c.durationSec || 0), 0);
  const totalFootageBytes = activeClips.reduce((acc, c) => acc + (c.sizeBytes || 0), 0);
  const formatDurationMmSs = (sec: number) => {
    const safe = Math.max(0, Math.round(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}m ${s.toString().padStart(2, '0')}s`;
  };
  const activeVoiceActor =
    VOICE_ACTORS.find((a) => a.id === voiceActorId) || VOICE_ACTORS[0];

  // Re-evaluated whenever wireFeedTick updates from live Firestore Marketplace feed
  const marketplaceLatest15 = wireFeedTick >= 0 ? marketplaceService.getLatestHeadlines(15) : [];
  const marketplaceTop10 = wireFeedTick >= 0 ? marketplaceService.getTop24hImportantHeadlines(20) : [];

  const displayTickerText =
    tickerText.trim() ||
    (marketplaceLatest15.length > 0
      ? marketplaceLatest15.join(' ✦ ')
      : newsSubmissionService.getStateLevelHeadlines(undefined, 15).join(' ✦ ')) ||
    'BREAKING NEWS BULLETIN // LIVE GROUND REPORT';

  const displayTickerHeadlineSet = new Set(
    displayTickerText
      .split('✦')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const rawTopCandidates = [
    ...marketplaceTop10,
    ...newsSubmissionService.getStateLevelHeadlines(undefined, 20),
  ];
  const dedupedTopCandidates = [...new Set(rawTopCandidates.map((h) => h.trim()).filter(Boolean))];
  const distinctTopHeadlines = dedupedTopCandidates.filter(
    (h) => !displayTickerHeadlineSet.has(h.toLowerCase())
  );
  const resolvedTop10Headlines = (
    distinctTopHeadlines.length > 0 ? distinctTopHeadlines : dedupedTopCandidates
  ).slice(0, 10);

  const displayHeadlinesList =
    resolvedTop10Headlines.length > 0 ? resolvedTop10Headlines : [displayTickerText];

  const activeHeadlinePreview =
    displayHeadlinesList[headlinePreviewIdx % displayHeadlinesList.length] || displayTickerText;

  // Cycle Mukhyamsaalu preview headlines one-by-one every 5 seconds
  useEffect(() => {
    if (displayHeadlinesList.length <= 1) return;
    const timer = setInterval(() => {
      setHeadlinePreviewIdx((prev) => (prev + 1) % displayHeadlinesList.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [displayHeadlinesList.length]);

  const activeLowerThirdBannerUrl =
    hydratedLowerThirdBannerUrl ||
    (settings.lowerThirdBannerUrl && !settings.lowerThirdBannerUrl.startsWith('blob:')
      ? settings.lowerThirdBannerUrl
      : undefined);

  // Live 30s repeating Lower-Third cycle preview: 10s Banner Ad -> 20s Headlines
  useEffect(() => {
    if (!activeLowerThirdBannerUrl) {
      setLowerThirdCycleSec(0);
      return;
    }
    const timer = setInterval(() => {
      setLowerThirdCycleSec((prev) => (prev + 1) % 30);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeLowerThirdBannerUrl]);

  const tickerFont = getBroadcastTickerFont(displayTickerText, selectedLanguage);

  // Measure video duration & natural dimensions cleanly with temporary metadata element
  const measureVideoMetadata = (
    objectUrl: string
  ): Promise<{ durationSec: number; width: number; height: number; isVertical: boolean }> => {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => {
        const durationSec = Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration) : 30;
        const width = v.videoWidth || 1920;
        const height = v.videoHeight || 1080;
        v.src = '';
        resolve({ durationSec, width, height, isVertical: height > width });
      };
      v.onerror = () => resolve({ durationSec: 30, width: 1920, height: 1080, isVertical: false });
      v.src = objectUrl;
    });
  };

  // Generate 1280x720 Broadcast Cover cleanly (no stale closure reads)
  const renderBroadcastCover = useCallback(
    async (opts?: {
      clipFile?: File | null;
      headlineOverride?: string;
      badgeOverride?: string;
      curiosityOverride?: string;
      themeOverride?: 'fire_red' | 'electric_yellow' | 'shock_blue' | 'crimson_dark';
      keyframeSecOverride?: number;
      languageOverride?: SupportedIndianLanguage;
    }): Promise<{ blob: Blob; dataUrl: string } | null> => {
      const targetClipFile =
        opts?.clipFile !== undefined ? opts.clipFile : clipsRef.current[0]?.file || activeClips[0]?.file || null;
      const lang = opts?.languageOverride || selectedLanguage;
      const defaults = AIVideoEditorialService.getLocalizedDefaultHooks(lang);

      const resolvedHeadline =
        (opts?.headlineOverride ?? thumbnailHeadline).trim() ||
        newsText
          .split(/[\n.!?।]+/)
          .map((s) => s.trim())
          .find((s) => s.length > 5)
          ?.slice(0, 68) ||
        defaults.headline;

      const resolvedBadge = (opts?.badgeOverride ?? thumbnailBadge).trim() || defaults.badge;
      const resolvedCuriosity =
        (opts?.curiosityOverride ?? thumbnailCuriosity).trim() || defaults.curiosity;
      const resolvedTheme = opts?.themeOverride || thumbnailThemeColor;
      const resolvedTime = opts?.keyframeSecOverride ?? thumbnailKeyframeTimeSec;

      setIsGeneratingThumbnail(true);
      try {
        let keyframeImageUrl: string | undefined;
        if (targetClipFile) {
          const tempUrl = URL.createObjectURL(targetClipFile);
          try {
            const videoEl = document.createElement('video');
            videoEl.muted = true;
            videoEl.playsInline = true;
            videoEl.preload = 'auto';
            await new Promise<void>((resolve, reject) => {
              const timeout = setTimeout(() => reject(new Error('Keyframe decode timeout')), 5000);
              videoEl.onloadeddata = () => {
                clearTimeout(timeout);
                resolve();
              };
              videoEl.onerror = () => {
                clearTimeout(timeout);
                reject(new Error('Could not decode video keyframe'));
              };
              videoEl.src = tempUrl;
            });
            keyframeImageUrl = await ThumbnailGeneratorService.extractFrameAtTimestamp(
              videoEl,
              resolvedTime
            );
            videoEl.src = '';
          } catch {
            // Fall back to studio backdrop gradient
          } finally {
            URL.revokeObjectURL(tempUrl);
          }
        }

        const result = await ThumbnailGeneratorService.renderThumbnail({
          keyframeImageUrl,
          headlineText: resolvedHeadline,
          badgeText: resolvedBadge,
          curiosityLine: resolvedCuriosity,
          themeColor: resolvedTheme,
          logoDataUrl: settings.watermark.logoDataUrl,
          channelName: account.channelTitle || settings.watermark.text || 'NEWS 24X7',
          language: lang,
        });

        setThumbnailPreviewUrl(result.dataUrl);
        setThumbnailBlob(result.blob);
        setIsCustomThumbnailUploaded(false);
        setCustomThumbnailFileName('');
        return result;
      } catch (err: any) {
        console.error('[Studio] Cover render error:', err);
        setErrorMessage(err?.message || 'Could not render broadcast cover image.');
        return null;
      } finally {
        setIsGeneratingThumbnail(false);
      }
    },
    [
      activeClips,
      account.channelTitle,
      newsText,
      selectedLanguage,
      settings.watermark.logoDataUrl,
      settings.watermark.text,
      thumbnailBadge,
      thumbnailCuriosity,
      thumbnailHeadline,
      thumbnailKeyframeTimeSec,
      thumbnailThemeColor,
    ]
  );

  // Upload footage into Slot 0, 1, or 2 (strictly capped at Full HD 1080p, 10 minutes, and 100 MB combined)
  const handleClipUpload = async (
    slotIndex: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const rejectSelection = (msg: string) => {
      setFootageValidationError(msg);
      setErrorMessage(msg);
    };

    setErrorMessage(null);
    setFootageValidationError(null);
    setQueuedJobNotice(null);

    // Immediate file-size guard before decoding video metadata
    if (!isWithinMaxBroadcastSize(file.size)) {
      rejectSelection(
        `Clip "${file.name}" (${formatMegabytes(file.size)}) exceeds the ${MAX_BROADCAST_VIDEO_SIZE_MB} MB maximum size limit. Please compress or trim the video under ${MAX_BROADCAST_VIDEO_SIZE_MB} MB.`
      );
      return;
    }

    const otherClipsBytes = clipsRef.current.reduce((sum, clip, idx) => {
      if (idx === slotIndex || !clip) return sum;
      return sum + (clip.sizeBytes || 0);
    }, 0);
    const combinedBytes = otherClipsBytes + file.size;
    if (!isWithinMaxBroadcastSize(combinedBytes)) {
      rejectSelection(
        `Adding "${file.name}" (${formatMegabytes(file.size)}) brings the combined size of your clips to ${formatMegabytes(combinedBytes)}, exceeding the ${MAX_BROADCAST_VIDEO_SIZE_MB} MB maximum limit. Please keep all 3 clips within ${MAX_BROADCAST_VIDEO_SIZE_MB} MB total.`
      );
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const meta = await measureVideoMetadata(previewUrl);

    if (!isWithinFullHd1080p(meta.width, meta.height)) {
      URL.revokeObjectURL(previewUrl);
      rejectSelection(
        `Clip "${file.name}" (${meta.width}×${meta.height}) exceeds the maximum supported Full HD 1080p resolution (1920×1080 landscape or 1080×1920 vertical). Please record or export footage at 1080p or 720p before uploading.`
      );
      return;
    }

    if (!isWithinMaxBroadcastDuration(meta.durationSec)) {
      URL.revokeObjectURL(previewUrl);
      rejectSelection(
        `Clip "${file.name}" (${formatDurationMmSs(meta.durationSec)}) exceeds the maximum allowed 10-minute (${MAX_BROADCAST_VIDEO_DURATION_SEC}s) broadcast duration. Videos longer than 10 minutes are not accepted.`
      );
      return;
    }

    const otherClipsDuration = clipsRef.current.reduce((sum, clip, idx) => {
      if (idx === slotIndex || !clip) return sum;
      return sum + (clip.durationSec || 0);
    }, 0);
    const combinedDuration = otherClipsDuration + meta.durationSec;
    if (!isWithinMaxBroadcastDuration(combinedDuration)) {
      URL.revokeObjectURL(previewUrl);
      rejectSelection(
        `Adding "${file.name}" (${formatDurationMmSs(meta.durationSec)}) brings combined footage to ${formatDurationMmSs(combinedDuration)}, exceeding the 10-minute (${MAX_BROADCAST_VIDEO_DURATION_SEC}s) maximum limit across all 3 clips.`
      );
      return;
    }

    if (clipsRef.current[slotIndex]) {
      VideoCompositorService.cleanupUnconsumedUploads().catch(() => {});
    }

    setClips((prev) => {
      const next = [...prev];
      const existing = next[slotIndex];
      if (existing?.previewUrl) {
        URL.revokeObjectURL(existing.previewUrl);
      }
      next[slotIndex] = {
        id: `clip_${Date.now()}_${slotIndex}`,
        file,
        previewUrl,
        durationSec: meta.durationSec,
        sizeBytes: file.size,
        name: file.name,
        width: meta.width,
        height: meta.height,
        isVertical: meta.isVertical,
      };
      return next;
    });
  };

  const handleRemoveClip = (slotIndex: number) => {
    setFootageValidationError(null);
    VideoCompositorService.cleanupUnconsumedUploads().catch(() => {});
    setClips((prev) => {
      const next = [...prev];
      const existing = next[slotIndex];
      if (existing?.previewUrl) {
        URL.revokeObjectURL(existing.previewUrl);
      }
      next[slotIndex] = null;
      return next;
    });
  };

  const handleMoveClip = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex > 2) return;
    setClips((prev) => {
      const next = [...prev];
      const temp = next[fromIndex];
      next[fromIndex] = next[toIndex];
      next[toIndex] = temp;
      return next;
    });
  };

  const handleGenerateDemoFootage = async () => {
    setIsGeneratingDemoVideo(true);
    setErrorMessage(null);
    try {
      const demo = await VideoCompositorService.createSampleLeaderboardVideo('channel', {
        title: account.channelTitle || settings.watermark.text || 'NewsPress 24x7',
      });
      const demoFile = new File([demo.blob], demo.fileName, {
        type: demo.blob.type || 'video/webm',
      });
      const demoDuration = (await measureVideoMetadata(demo.url)).durationSec;
      setClips((prev) => {
        const next = [...prev];
        if (next[0]?.previewUrl) URL.revokeObjectURL(next[0].previewUrl);
        next[0] = {
          id: `clip_demo_${Date.now()}`,
          file: demoFile,
          previewUrl: demo.url,
          durationSec: demoDuration,
          sizeBytes: demoFile.size,
          name: demo.fileName,
        };
        return next;
      });
      if (!isCustomThumbnailUploaded) {
        await renderBroadcastCover({ clipFile: demoFile });
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not generate sample studio footage.');
    } finally {
      setIsGeneratingDemoVideo(false);
    }
  };

  // Draft story directly from uploaded video clip
  const handleDraftStoryFromFootage = async () => {
    const primaryClip = clips[0] || activeClips[0];
    if (!primaryClip) {
      setErrorMessage('Upload at least one video clip before drafting a story from footage.');
      return;
    }

    setIsExtractingStory(true);
    setErrorMessage(null);
    try {
      const result = await AIVideoEditorialService.draftStoryFromVideo(
        primaryClip.file,
        selectedLanguage
      );
      if (result.story) {
        setNewsText(result.story);
      }
      if (result.location && !newsLocation.trim()) {
        setNewsLocation(result.location);
      }
      if (result.headline) {
        if (!tickerText.trim()) setTickerText(result.headline);
        if (!thumbnailHeadline.trim()) setThumbnailHeadline(result.headline);
      }
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Could not analyze the uploaded footage. You can type the news story directly.'
      );
    } finally {
      setIsExtractingStory(false);
    }
  };

  const handleCustomThumbnailUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setThumbnailPreviewUrl(dataUrl);
      setThumbnailBlob(file);
      setIsCustomThumbnailUploaded(true);
      setCustomThumbnailFileName(file.name);
      if (preparedPackage) {
        setPreparedPackage({
          ...preparedPackage,
          thumbnailBlob: file,
          thumbnailDataUrl: dataUrl,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadThumbnail = () => {
    const url = preparedPackage?.thumbnailDataUrl || thumbnailPreviewUrl;
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `broadcast_cover_${Date.now()}.jpg`;
    a.click();
  };

  // STEP 1 -> STEP 2: Generate Script, Real 24kHz Anchor Narration Audio, Metadata, and Cover
  const handlePrepareBroadcastPreview = async () => {
    if (activeClips.length === 0) {
      setErrorMessage('Please upload at least one field footage clip in Slot 1.');
      return;
    }
    if (!isWithinMaxBroadcastDuration(totalFootageDuration)) {
      setErrorMessage(
        `Total uploaded footage (${formatDurationMmSs(totalFootageDuration)}) exceeds the 10-minute (${MAX_BROADCAST_VIDEO_DURATION_SEC}s) maximum limit. Please trim or remove clips before continuing.`
      );
      return;
    }
    if (!isWithinMaxBroadcastSize(totalFootageBytes)) {
      setErrorMessage(
        `Total uploaded footage (${formatMegabytes(totalFootageBytes)}) exceeds the ${MAX_BROADCAST_VIDEO_SIZE_MB} MB maximum limit. Please compress or remove clips before continuing.`
      );
      return;
    }
    if (!newsText.trim() || newsText.trim().length < 15) {
      setErrorMessage('Please enter a news story manuscript (at least 15 characters).');
      return;
    }

    const activeTenantId = currentTenant?.tenantId || 'tenant-default';
    if (!isUnlimitedPdfAdmin(user)) {
      const videoCheck = SubscriptionEntitlementService.canGenerateVideo(activeTenantId);
      if (!videoCheck.allowed) {
        setErrorMessage(
          videoCheck.reason ||
            'Free Trial limit reached (2 of 2 YouTube broadcast videos used). Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro in Billing.'
        );
        return;
      }
    }

    setErrorMessage(null);
    setQueueSuccessNotice(null);
    setQueuedJobNotice(null);
    setPublishedResult(null);
    setIsPreparingPreview(true);
    setPrepareProgress(10);
    setPrepareStageMessage('Verifying broadcast editorial standards...');

    try {
      // 1. Editorial compliance check
      const compliance = await AIVideoEditorialService.verifyEditorialCompliance(newsText);

      setPrepareProgress(32);
      setPrepareStageMessage('Writing 60–70 word anchor script and YouTube broadcast metadata...');

      // 2. Generate anchor script & metadata
      const broadcastPkg = await AIVideoEditorialService.generateBroadcastPackage({
        newsText,
        language: selectedLanguage,
        channelName: account.channelTitle || settings.watermark.text || 'NewsPress 24x7',
        videoClips: activeClips.map((c) => c.file),
      });

      // Keep cover inputs synchronized with generated hooks if user didn't customize them
      const coverHeadline = thumbnailHeadline.trim() || broadcastPkg.thumbnailHeadline;
      const coverBadge = thumbnailBadge.trim() || broadcastPkg.thumbnailBadge;
      const coverCuriosity = thumbnailCuriosity.trim() || broadcastPkg.thumbnailCuriosityLine;
      setThumbnailHeadline(coverHeadline);
      setThumbnailBadge(coverBadge);
      setThumbnailCuriosity(coverCuriosity);

      setPrepareProgress(60);
      setPrepareStageMessage(
        `Recording 24kHz studio narration with ${activeVoiceActor.englishName || activeVoiceActor.name}...`
      );

      // 3. Synthesize real 24kHz anchor WAV narration
      const voiceOver = await AIVideoEditorialService.synthesizeVoiceOver({
        scriptText: broadcastPkg.scriptText,
        language: selectedLanguage,
        rate: speechRate,
        gender: activeVoiceActor.gender,
        voiceActorId: activeVoiceActor.id,
        emotionalStyle,
      });

      // 4. Prepare or reuse 1280x720 cover thumbnail
      setPrepareProgress(84);
      setPrepareStageMessage('Rendering 1280×720 HD Broadcast Cover...');
      let finalThumbBlob = thumbnailBlob;
      let finalThumbUrl = thumbnailPreviewUrl;

      if (!isCustomThumbnailUploaded || !finalThumbBlob || !finalThumbUrl) {
        const rendered = await renderBroadcastCover({
          clipFile: activeClips[0].file,
          headlineOverride: coverHeadline,
          badgeOverride: coverBadge,
          curiosityOverride: coverCuriosity,
          themeOverride: broadcastPkg.thumbnailColorTheme || thumbnailThemeColor,
          languageOverride: selectedLanguage,
        });
        if (rendered) {
          finalThumbBlob = rendered.blob;
          finalThumbUrl = rendered.dataUrl;
        }
      }

      if (!finalThumbBlob || !finalThumbUrl) {
        throw new Error('Could not prepare the 1280×720 broadcast cover thumbnail.');
      }

      // Revoke any previous prepared audio URL
      if (preparedAudioUrlRef.current) {
        URL.revokeObjectURL(preparedAudioUrlRef.current);
      }
      const audioUrl = URL.createObjectURL(voiceOver.audioBlob);
      preparedAudioUrlRef.current = audioUrl;

      setPreparedPackage({
        compliance,
        overrideCompliance: compliance.isCompliant,
        voiceOverScript: broadcastPkg.scriptText,
        youtubeTitle: broadcastPkg.headlineTitle,
        youtubeDescription: broadcastPkg.youtubeDescription,
        youtubeTagsText: (broadcastPkg.tags || []).join(', '),
        audioBlob: voiceOver.audioBlob,
        audioUrl,
        audioDurationSec: voiceOver.durationEstimateSec,
        thumbnailBlob: finalThumbBlob,
        thumbnailDataUrl: finalThumbUrl,
      });

      setPrepareProgress(100);
      setPrepareStageMessage('Broadcast package ready for review.');
      setStudioStep(2);
    } catch (err: any) {
      VideoCompositorService.reportClientError(`prepare_preview:${prepareStageMessage || 'unknown'}`, err, {
        source: 'youtube_studio_prepare',
        tenantId: currentTenant?.tenantId,
        userId: user?.uid,
        language: selectedLanguage,
        clipCount: activeClips.length,
        totalBytes: activeClips.reduce((sum, c) => sum + (c.sizeBytes || 0), 0),
      });
      setErrorMessage(
        err?.message || 'Failed to prepare broadcast preview. Please check your connection and try again.'
      );
    } finally {
      setIsPreparingPreview(false);
    }
  };

  const parseTagsArray = (tagsText: string): string[] =>
    tagsText
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 20);

  // STEP 2 ACTION A: Add Reviewed Broadcast to Background Queue
  const handleAddToQueue = async () => {
    if (!preparedPackage || activeClips.length === 0) return;
    if (!isWithinMaxBroadcastDuration(totalFootageDuration)) {
      setErrorMessage(
        `Total uploaded footage (${formatDurationMmSs(totalFootageDuration)}) exceeds the 10-minute (${MAX_BROADCAST_VIDEO_DURATION_SEC}s) maximum limit. Videos longer than 10 minutes are not accepted.`
      );
      return;
    }
    if (!isWithinMaxBroadcastSize(totalFootageBytes)) {
      setErrorMessage(
        `Total uploaded footage (${formatMegabytes(totalFootageBytes)}) exceeds the ${MAX_BROADCAST_VIDEO_SIZE_MB} MB maximum limit. Videos over ${MAX_BROADCAST_VIDEO_SIZE_MB} MB are not accepted.`
      );
      return;
    }
    if (!account.isConnected) {
      setErrorMessage('Please connect your YouTube Channel in Channel Settings before queueing broadcasts.');
      return;
    }
    if (!preparedPackage.compliance.isCompliant && !preparedPackage.overrideCompliance) {
      setErrorMessage('Please review and confirm the Editorial Advisory before queueing.');
      return;
    }

    const activeTenantId = currentTenant?.tenantId || 'tenant-default';
    const isAdminUser = isUnlimitedPdfAdmin(user);
    const activePlanId = SubscriptionEntitlementService.getOrCreateSubscription(activeTenantId).subscription.planId;

    if (!isAdminUser) {
      const videoCheck = SubscriptionEntitlementService.canGenerateVideo(activeTenantId);
      if (!videoCheck.allowed) {
        setErrorMessage(
          videoCheck.reason ||
            'Free Trial limit reached (2 of 2 YouTube broadcast videos used). Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro in Billing.'
        );
        return;
      }
    }

    setErrorMessage(null);
    setIsEnqueueing(true);
    try {
      if (!isAdminUser) {
        const trialResp = await authFetch('/api/trial-quota/consume-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: user?.uid || 'studio_editor',
            userEmail: user?.email || '',
            platformRole: user?.platformRole || 'none',
            planId: activePlanId,
          }),
        });
        if (trialResp.status === 402 || trialResp.status === 429) {
          const tData = await trialResp.json().catch(() => ({}));
          setErrorMessage(
            tData?.error ||
              'An active paid plan or wallet balance is required to publish broadcast videos. Upgrade in Billing.'
          );
          return;
        }
      }

      const tags = parseTagsArray(preparedPackage.youtubeTagsText);
      const job = await YouTubeQueueService.enqueueJob({
        tenantId: activeTenantId,
        userId: user?.uid || 'studio_editor',
        userName: user?.displayName || account.channelTitle || 'Broadcast Desk',
        title: preparedPackage.youtubeTitle.trim() || 'Breaking News Broadcast',
        priority: selectedQueuePriority,
        payload: {
          newsText,
          newsLocation: newsLocation.trim(),
          tickerText: tickerText.trim(),
          language: selectedLanguage,
          clipDurationMode,
          selectedVoiceActorId: activeVoiceActor.id,
          speechRate,
          emotionalStyle,
          activeClipsMeta: activeClips.map((c) => ({ name: c.name, size: c.sizeBytes })),
          thumbnailTheme: thumbnailThemeColor,
          reviewedPackage: {
            headlineTitle: preparedPackage.youtubeTitle.trim(),
            scriptText: preparedPackage.voiceOverScript.trim(),
            youtubeDescription: preparedPackage.youtubeDescription.trim(),
            tags,
            thumbnailHeadline,
            thumbnailBadge,
            thumbnailCuriosityLine: thumbnailCuriosity,
            thumbnailDataUrl: preparedPackage.thumbnailDataUrl,
          },
        },
        activeClipsFiles: activeClips.map((c) => c.file),
        thumbnailBlob: preparedPackage.thumbnailBlob,
        voiceOverBlob: preparedPackage.audioBlob,
      });

      SubscriptionEntitlementService.recordVideoGeneration(activeTenantId, job.jobId);
      void refreshEntitlement();

      setQueueSuccessNotice(
        `"${job.title}" added to the Broadcast Queue (${PRIORITY_CONFIG[selectedQueuePriority].labelEnglish}).`
      );
      setIsQueueDrawerOpen(true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to add broadcast to the queue.');
    } finally {
      setIsEnqueueing(false);
    }
  };

  // SINGLE-CLICK PUBLISH TO YOUTUBE:
  // Automatically verifies standards, drafts/formats broadcast script & metadata,
  // records studio anchor narration, renders 1280x720 cover (unless custom uploaded),
  // composites 1080p video, publishes Public to YouTube, and clears the form.
  const handlePublishPublicNow = async () => {
    if (activeClips.length === 0) {
      setErrorMessage('Please upload at least one field footage clip in Slot 1.');
      return;
    }
    if (!isWithinMaxBroadcastDuration(totalFootageDuration)) {
      setErrorMessage(
        `Total uploaded footage (${formatDurationMmSs(totalFootageDuration)}) exceeds the 10-minute (${MAX_BROADCAST_VIDEO_DURATION_SEC}s) maximum limit. Videos longer than 10 minutes are not accepted.`
      );
      return;
    }
    if (!isWithinMaxBroadcastSize(totalFootageBytes)) {
      setErrorMessage(
        `Total uploaded footage (${formatMegabytes(totalFootageBytes)}) exceeds the ${MAX_BROADCAST_VIDEO_SIZE_MB} MB maximum limit. Videos over ${MAX_BROADCAST_VIDEO_SIZE_MB} MB are not accepted.`
      );
      return;
    }
    if (!account.isConnected) {
      setErrorMessage('Please connect your YouTube Channel in Channel Settings before publishing.');
      return;
    }

    const activeTenantId = currentTenant?.tenantId || 'tenant-default';
    const isAdminUser = isUnlimitedPdfAdmin(user);
    const activePlanId = SubscriptionEntitlementService.getOrCreateSubscription(activeTenantId).subscription.planId;

    if (!isAdminUser) {
      const videoCheck = SubscriptionEntitlementService.canGenerateVideo(activeTenantId);
      if (!videoCheck.allowed) {
        setErrorMessage(
          videoCheck.reason ||
            'Free Trial limit reached (2 of 2 YouTube broadcast videos used). Recharge Pay As You Go (₹499) or upgrade to Newsroom Pro in Billing.'
        );
        return;
      }
      if (activePlanId === 'BASIC') {
        try {
          const checkResp = await authFetch(
            `/api/trial-quota?userId=${encodeURIComponent(user?.uid || 'studio_user')}&platformRole=${encodeURIComponent(user?.platformRole || 'none')}&email=${encodeURIComponent(user?.email || '')}`
          );
          if (checkResp.ok) {
            const tInfo = await checkResp.json();
            if (tInfo && tInfo.canGenerateTrialVideo === false) {
              setErrorMessage(
                'An active paid plan or wallet balance is required to publish broadcast videos. Upgrade in Billing.'
              );
              return;
            }
          }
        } catch {
          // non-fatal; client entitlement check still applies
        }
      }
    }

    setErrorMessage(null);
    setFootageValidationError(null);
    setQueueSuccessNotice(null);
    setQueuedJobNotice(null);
    setPublishedResult(null);
    setIsPublishing(true);
    setPublishProgress(6);
    updatePublishStage('Validating YouTube broadcast authorization...');

    try {
      const activeAccessToken = await YouTubeService.getValidAccessToken();
      if (!activeAccessToken) {
        throw new Error(
          'Your YouTube authorization session expired. Please reconnect your channel in Channel Settings.'
        );
      }
      const latestAccount = YouTubeService.getConnectedAccount();
      setAccount(latestAccount);

      const rawStoryText = newsText.trim();
      const effectiveLocation = newsLocation.trim();
      const draftTitle =
        (rawStoryText.split(/[\n.।!?]+/)[0] || '').trim().slice(0, 72) ||
        activeClips[0].name.replace(/\.[^.]+$/, '') ||
        'News Broadcast';

      // Upload raw footage immediately to our server — content verification,
      // audio+text story drafting, and studio voiceover ALL run in the background
      // on the server so the user can submit another video right away!
      setPublishProgress(28);
      updatePublishStage('Uploading your video and channel branding to the broadcast server...');
      const { introVideoBlob, outroVideoBlob, animatedLogoBlob, logoImageBlob, lowerThirdBannerBlob } =
        await YouTubeService.getHydratedIntroOutroBlobs();

      let resolvedLogoDataUrl = settings.watermark.logoDataUrl || hydratedLogoDataUrl || undefined;
      if (!resolvedLogoDataUrl && logoImageBlob && !animatedLogoBlob) {
        resolvedLogoDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string) || undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(logoImageBlob);
        });
      }

      const hydratedWatermark = {
        ...settings.watermark,
        ...(resolvedLogoDataUrl ? { logoDataUrl: resolvedLogoDataUrl } : {}),
        ...(animatedLogoBlob ? { logoVideoBlob: animatedLogoBlob } : {}),
      };

      const clientId = getDefaultPlatformYouTubeClientId();
      const resolvedTicker = tickerText.trim() || displayTickerText;
      const top10Headlines =
        resolvedTop10Headlines.length > 0
          ? resolvedTop10Headlines
          : newsSubmissionService.getStateLevelHeadlines(undefined, 10);

      const primaryClip = activeClips[0];
      const targetOrientation = primaryClip?.isVertical ? 'vertical' : 'horizontal';
      const customThumbBlob = isCustomThumbnailUploaded ? thumbnailBlob : null;

      const queuedJob = await VideoCompositorService.enqueueBroadcastToServerQueue({
        tenantId: resolvedTenantId,
        userId: user?.uid || '',
        videoClips: activeClips.map((c) => c.file),
        mainVideoBlob: activeClips[0].file,
        targetOrientation,
        introVideoUrl:
          settings.introVideoUrl && !settings.introVideoUrl.startsWith('blob:')
            ? settings.introVideoUrl
            : undefined,
        outroVideoUrl:
          settings.outroVideoUrl && !settings.outroVideoUrl.startsWith('blob:')
            ? settings.outroVideoUrl
            : undefined,
        lowerThirdBannerUrl:
          settings.lowerThirdBannerUrl && !settings.lowerThirdBannerUrl.startsWith('blob:')
            ? settings.lowerThirdBannerUrl
            : undefined,
        introVideoBlob,
        outroVideoBlob,
        lowerThirdBannerBlob,
        rawNewsText: rawStoryText,
        serverSideEditorial: true,
        voiceScriptText: rawStoryText,
        language: selectedLanguage,
        watermarkSettings: hydratedWatermark,
        newsLocation: effectiveLocation,
        tickerText: resolvedTicker,
        broadcastBannerSettings: {
          enabled: true,
          headlineBanner: {
            enabled: true,
            headlines: top10Headlines.length > 0 ? top10Headlines : [draftTitle],
          },
        },
        clipDurationMode,
        sourceDuration: totalFootageDuration || 30,
        speechRate,
        voiceActorId: activeVoiceActor.id,
        voiceActorGoogleVoice: activeVoiceActor.googleOriginalVoice,
        emotionalStyle,
        thumbnailBlob: customThumbBlob || undefined,
        youtubeTitle: draftTitle,
        youtubeDescription: rawStoryText || draftTitle,
        youtubeTags: [],
        youtubePrivacyStatus: 'public',
        youtubeAccessToken: activeAccessToken,
        youtubeRefreshToken: latestAccount.refreshToken,
        youtubeClientId: latestAccount.clientId || clientId,
        youtubeChannelId: latestAccount.channelId,
        channelTitle: latestAccount.channelTitle || settings.watermark.text || 'News Channel',
        onProgress: (pct, msg) => {
          setPublishProgress((prev) => Math.max(prev, Math.min(96, Math.max(30, pct))));
          if (msg) updatePublishStage(msg);
        },
      });

      // Record broadcast video usage locally; server already deducted quota/wallet once inside enqueue_broadcast
      SubscriptionEntitlementService.recordVideoGeneration(activeTenantId, queuedJob?.jobId);
      if (!isAdminUser) {
        void refreshEntitlement();
      }

      // Immediately clear the studio form so the user can upload another video right away!
      clipsRef.current.forEach((c) => {
        if (c?.previewUrl) URL.revokeObjectURL(c.previewUrl);
      });
      if (preparedAudioUrlRef.current) {
        URL.revokeObjectURL(preparedAudioUrlRef.current);
        preparedAudioUrlRef.current = null;
      }
      setClips([null, null, null]);
      setNewsText('');
      setNewsLocation('');
      setTickerText('');
      setThumbnailPreviewUrl('');
      setThumbnailBlob(null);
      setIsCustomThumbnailUploaded(false);
      setCustomThumbnailFileName('');
      setThumbnailHeadline('');
      setPreparedPackage(null);

      // Optimistically show the uploaded video in Live Broadcast Queue & Video Log right away
      setServerQueueJobs((prev) => [
        {
          jobId: queuedJob.jobId,
          tenantId: resolvedTenantId,
          userId: user?.uid || '',
          title: queuedJob.title,
          channelTitle: latestAccount.channelTitle || settings.watermark.text || 'News Channel',
          status: 'QUEUED',
          progress: 12,
          stageMessage: 'Video uploaded to server. Ready for content verification.',
          createdAt: queuedJob.createdAt || new Date().toISOString(),
        },
        ...prev.filter((j) => j.jobId !== queuedJob.jobId),
      ]);

      setPublishProgress(100);
      const estSeconds = Math.max(60, queuedJob.estimatedSeconds || 120);
      const estMinutes = Math.max(1, queuedJob.estimatedMinutes || Math.ceil(estSeconds / 60));
      const qPos = Math.max(1, queuedJob.queuePosition || 1);
      setQueuedJobNotice({
        jobId: queuedJob.jobId,
        title: queuedJob.title,
      });
      setEtaModal({
        jobId: queuedJob.jobId,
        title: queuedJob.title,
        queuePosition: qPos,
        estimatedMinutes: estMinutes,
        targetTimeMs: Date.now() + estSeconds * 1000,
      });
      await refreshServerQueue();
    } catch (err: any) {
      VideoCompositorService.reportClientError(`publish_public:${publishStageRef.current || 'unknown'}`, err, {
        source: 'youtube_studio_publish',
        tenantId: currentTenant?.tenantId,
        userId: user?.uid,
        language: selectedLanguage,
        clipCount: activeClips.length,
        totalBytes: activeClips.reduce((sum, c) => sum + (c.sizeBytes || 0), 0),
      });
      setErrorMessage(
        err?.message || 'Broadcast upload failed. Verify your YouTube connection and try again.'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleResetStudio = () => {
    VideoCompositorService.cleanupUnconsumedUploads().catch(() => {});
    clipsRef.current.forEach((c) => {
      if (c?.previewUrl) URL.revokeObjectURL(c.previewUrl);
    });
    if (preparedAudioUrlRef.current) {
      URL.revokeObjectURL(preparedAudioUrlRef.current);
      preparedAudioUrlRef.current = null;
    }
    setClips([null, null, null]);
    setNewsText('');
    setNewsLocation('');
    setTickerText('');
    setThumbnailPreviewUrl('');
    setThumbnailBlob(null);
    setIsCustomThumbnailUploaded(false);
    setCustomThumbnailFileName('');
    setThumbnailHeadline('');
    setPreparedPackage(null);
    setPublishedResult(null);
    setYoutubeProcessingState('idle');
    setQueueSuccessNotice(null);
    setErrorMessage(null);
    setFootageValidationError(null);
    setStudioStep(1);
  };

  const handleCopyPublishedUrl = async () => {
    if (!publishedResult?.youtubeUrl) return;
    try {
      await navigator.clipboard.writeText(publishedResult.youtubeUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const scriptWordCount = (preparedPackage?.voiceOverScript || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const estimatedAudioSeconds = Math.max(
    12,
    Math.round((scriptWordCount / Math.max(0.8, speechRate)) * 0.48)
  );

  const activeLogoVideoUrl =
    (settings.watermark.logoVideoUrl && !settings.watermark.logoVideoUrl.startsWith('blob:')
      ? settings.watermark.logoVideoUrl
      : undefined) ||
    hydratedAnimatedLogoUrl ||
    settings.watermark.logoVideoUrl;
  const activeLogoDataUrl = hydratedLogoDataUrl || settings.watermark.logoDataUrl || settings.watermark.logoUrl;
  const hasLogoVisual = Boolean(activeLogoVideoUrl || activeLogoDataUrl);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Studio Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <Youtube className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
                YouTube News Video Studio
              </h1>
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                {(() => {
                  if (isUnlimitedPdfAdmin(user)) return 'Unlimited · Admin';
                  const tid = currentTenant?.tenantId || 'tenant-default';
                  const stats = SubscriptionEntitlementService.getRemainingUsage(tid, 'YOUTUBE_VIDEO_GENERATED');
                  if (stats.limit === -1) return 'Pay As You Go · ₹39 / bulletin';
                  return stats.isLifetimeCap
                    ? `Free Trial · ${stats.remaining} of ${stats.limit} bulletins left`
                    : `Plan Allowance · ${stats.remaining} of ${stats.limit} bulletins left`;
                })()}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
              Upload your news footage, enter the story, and publish 1080p bulletins directly to YouTube in one click.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Primary View Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveView('studio')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                activeView === 'studio'
                  ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5 text-red-600" />
              <span>Production Desk</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('history')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                activeView === 'history'
                  ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Broadcast History</span>
              <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-[10px] tabular-nums">
                {historyCount}
              </span>
            </button>
          </div>

          {/* Watch Video Guide (Non-destructive modal) */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => openBroadcastGuide({ format: '16:9', language: 'te' })}
            className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>Watch Guide</span>
          </Button>

          {/* Channel Settings Link */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigateTo('/settings?tab=youtube')}
            className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Channel Settings</span>
          </Button>
        </div>
      </div>

      {/* Connected Channel Status Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-900/60 text-xs">
        {account.isConnected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="flex flex-wrap items-center gap-3">
              {account.needsReconnect ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-red-700 dark:text-red-400">
                  <AlertCircle className="w-4 h-4" />
                  <span>Session Expired:</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Connected Channel:</span>
                </span>
              )}
              <span className="font-bold text-neutral-900 dark:text-white">
                {account.channelTitle}
              </span>
              <span className="text-neutral-400">|</span>
              <span className="text-neutral-600 dark:text-neutral-400">
                Default Anchor: <strong>{activeVoiceActor.englishName || activeVoiceActor.name}</strong> ({speechRate.toFixed(2)}x)
              </span>
              <span className="text-neutral-400">|</span>
              <span className="text-neutral-600 dark:text-neutral-400">
                Visibility: <strong className="text-emerald-600 dark:text-emerald-400">Direct Public</strong>
              </span>
            </div>
            {(account.needsReconnect || (!account.refreshToken && !account.hasRefreshToken)) && (
              <Button
                size="sm"
                onClick={handleQuickReconnectChannel}
                disabled={isReconnectingChannel}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <RotateCw className={`w-3.5 h-3.5 mr-1.5 ${isReconnectingChannel ? 'animate-spin' : ''}`} />
                {isReconnectingChannel ? 'Reconnecting...' : 'Reconnect YouTube Channel'}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                No YouTube channel connected yet. You can prepare and preview broadcasts now, then connect your channel to publish.
              </span>
            </div>
            <Button
              size="sm"
              onClick={() => navigateTo('/settings?tab=youtube')}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
            >
              Connect Channel
            </Button>
          </div>
        )}
      </div>

      {/* Global Error / Notice Banners */}
      {errorMessage && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-xs text-red-900 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed font-medium">{errorMessage}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/reconnect|expired|session/i.test(errorMessage) && (
              <Button
                size="sm"
                onClick={handleQuickReconnectChannel}
                disabled={isReconnectingChannel}
                className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                <RotateCw className={`w-3.5 h-3.5 mr-1.5 ${isReconnectingChannel ? 'animate-spin' : ''}`} />
                {isReconnectingChannel ? 'Reconnecting...' : 'Reconnect YouTube Channel'}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-red-500 hover:text-red-700 text-xs font-bold cursor-pointer px-2 py-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {queuedJobNotice && (() => {
        const liveJob = serverQueueJobs.find((j) => j.jobId === queuedJobNotice.jobId);
        const isDone = liveJob?.status === 'PUBLISHED' && liveJob.youtubeUrl;
        const isFailed = liveJob?.status === 'FAILED';
        if (isFailed) return null;

        return (
          <div className="p-4 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-100 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-sm text-emerald-900 dark:text-emerald-100">
                  {isDone ? 'Video Published Public on YouTube' : 'Video Queued & Processing in Background'}
                </p>
                {isDone ? (
                  <p className="leading-relaxed">
                    <strong>&ldquo;{queuedJobNotice.title}&rdquo;</strong> is now live on YouTube!{' '}
                    <a
                      href={liveJob!.youtubeUrl!}
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-bold text-red-700 dark:text-red-400"
                    >
                      Watch on YouTube
                    </a>{' '}
                    or view it in your Video Log below.
                  </p>
                ) : (
                  <p className="leading-relaxed">
                    <strong>&ldquo;{queuedJobNotice.title}&rdquo;</strong> is currently processing on our broadcast servers and will continue uninterrupted even if you close your browser. You can upload another video right now or wait here. Once finished, you can watch it directly on YouTube or check its status in your Video Log below.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setQueuedJobNotice(null)}
              className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 text-xs font-bold cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        );
      })()}

      {queueSuccessNotice && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-300 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="font-semibold">{queueSuccessNotice}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsQueueDrawerOpen(true)}
            className="text-xs cursor-pointer"
          >
            Open Queue Monitor
          </Button>
        </div>
      )}

      {/* MAIN VIEW: BROADCAST HISTORY OR SINGLE-CLICK PRODUCTION DESK */}
      {activeView === 'history' ? (
        <BroadcastHistoryPanel
          tenantId={currentTenant?.tenantId}
          refreshSignal={historyRefreshSignal}
          onCreateNew={() => {
            setPublishedResult(null);
            setActiveView('studio');
          }}
        />
      ) : publishedResult ? (
        <div className="space-y-6">
          {/* Clean Post-Publish Confirmation Card */}
          <Card className="p-6 border border-emerald-400/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
                    Broadcast Published Public on YouTube
                  </h2>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
                    {publishedResult.title} &bull; Channel: {account.channelTitle || 'Connected Channel'}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-semibold">
                      Visibility: Public
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 font-mono text-neutral-700 dark:text-neutral-300">
                      ID: {publishedResult.videoId}
                    </span>
                    <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                      {youtubeProcessingState === 'processed'
                        ? 'YouTube SD/HD playback ready'
                        : youtubeProcessingState === 'checking' ||
                          youtubeProcessingState === 'processing'
                        ? 'YouTube encoding in progress...'
                        : 'Saved to Broadcast History'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleCopyPublishedUrl}
                  className="text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </Button>

                <a
                  href={publishedResult.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <span>Watch on YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <Button
                  size="sm"
                  onClick={handleResetStudio}
                  className="bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold cursor-pointer"
                >
                  New Broadcast
                </Button>
              </div>
            </div>
          </Card>

          {/* Past Videos History */}
          <BroadcastHistoryPanel
            tenantId={currentTenant?.tenantId}
            refreshSignal={historyRefreshSignal}
            onCreateNew={handleResetStudio}
          />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column (7 cols): Footage Monitor + 3 Clip Slots + Simple Cover Studio */}
            <div className="lg:col-span-7 space-y-6">
              {/* 1A. Live 16:9 Broadcast Monitor & 3-Slot Footage Sequence */}
              <Card className="p-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600">
                      <Film className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                        Broadcast Monitor &amp; Footage Sequence
                      </h2>
                      <p className="text-[11px] text-neutral-500">
                        Up to 3 sequential clips · Max 10 min (600s) &amp; {MAX_BROADCAST_VIDEO_SIZE_MB} MB combined · Max Full HD 1080p (1920×1080 or 1080×1920).
                      </p>
                    </div>
                  </div>
                  {activeClips.length > 0 && (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
                      {formatMegabytes(totalFootageBytes)} / {MAX_BROADCAST_VIDEO_SIZE_MB} MB · {formatDurationMmSs(totalFootageDuration)} / 10m 00s
                    </span>
                  )}
                </div>

                  {/* Accurate WYSIWYG Broadcast Frame (Adapts to Horizontal 16:9 or Vertical 9:16 based on Slot 1 clip) */}
                  {(() => {
                    const isVerticalPreview = Boolean(activeClips[0]?.isVertical);
                    const adaptYPercentForVertical = (yPct: number) => {
                      const clamped = Math.max(0, Math.min(100, yPct));
                      const ratio = 1080 / 1920;
                      if (clamped <= 35) return Math.max(3.5, Math.min(100, clamped * ratio));
                      if (clamped >= 65) return Math.max(0, Math.min(96.5, 100 - (100 - clamped) * ratio));
                      const topEdge = 35 * ratio;
                      const bottomEdge = 100 - 35 * ratio;
                      return topEdge + ((clamped - 35) / 30) * (bottomEdge - topEdge);
                    };
                    const rawWmY = settings.watermark.yPercent ?? 50;
                    const effWmY = isVerticalPreview ? adaptYPercentForVertical(rawWmY) : rawWmY;
                    const rawLogoY = settings.watermark.logoYPercent ?? 8;
                    const effLogoY = isVerticalPreview ? adaptYPercentForVertical(rawLogoY) : rawLogoY;
                    const rawLogoScale = settings.watermark.logoScalePercent || 18;
                    const effLogoWidthPct = isVerticalPreview
                      ? Math.min(34, Math.max(10, rawLogoScale * 1.35))
                      : rawLogoScale * 1.3;
                    return (
                  <div
                    className={`relative rounded-xl overflow-hidden bg-neutral-950 border border-neutral-800 select-none ${
                      isVerticalPreview
                        ? 'aspect-[9/16] max-w-[340px] mx-auto'
                        : 'aspect-video'
                    }`}
                  >
                    {clips[0] ? (
                      <video
                        key={clips[0].previewUrl}
                        src={clips[0].previewUrl}
                        controls
                        muted
                        playsInline
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <label className="w-full h-full flex flex-col items-center justify-center gap-2 cursor-pointer text-neutral-400 hover:text-white transition p-6 text-center">
                        <Upload className="w-8 h-8 text-red-500" />
                        <span className="text-sm font-bold text-neutral-200">
                          Upload Primary Field Footage (Slot 1)
                        </span>
                        <span className="text-xs text-neutral-400">
                          MP4, MOV, or WebM &bull; Max 10 min (600s) &bull; Max {MAX_BROADCAST_VIDEO_SIZE_MB} MB combined &bull; Max Full HD 1080p
                        </span>
                        <input
                          type="file"
                          accept="video/*"
                          onChange={(e) => handleClipUpload(0, e)}
                          className="hidden"
                        />
                      </label>
                    )}

                    {/* WYSIWYG Watermark Text Overlay (Matches exact Channel Settings X/Y/Scale/Opacity, adapted for 9:16) */}
                    {settings.watermark.text && (
                      <div
                        className="absolute pointer-events-none text-center"
                        style={{
                          left: `${settings.watermark.xPercent ?? 50}%`,
                          top: `${effWmY}%`,
                          transform: 'translate(-50%, -50%)',
                          opacity: (settings.watermark.opacityPercent ?? 85) / 100,
                          maxWidth: '80%',
                        }}
                      >
                        <div
                          className="font-black tracking-wider text-white uppercase"
                          style={{
                            fontSize: `calc(9px + ${(settings.watermark.scalePercent || 18) * (isVerticalPreview ? 0.48 : 0.55)}px)`,
                            textShadow: '0 2px 6px rgba(0,0,0,0.9), 0 0 10px rgba(0,0,0,0.6)',
                          }}
                        >
                          {settings.watermark.text}
                        </div>
                      </div>
                    )}

                    {/* WYSIWYG Channel Logo Overlay (Matches Channel Settings, adapted for 9:16 vertical aspect) */}
                    {hasLogoVisual && (
                      <div
                        className="absolute pointer-events-none"
                        style={{
                          left: `${settings.watermark.logoXPercent ?? 88}%`,
                          top: `${effLogoY}%`,
                          transform: 'translate(-50%, -50%)',
                          opacity: (settings.watermark.logoOpacityPercent ?? 90) / 100,
                          width: `${effLogoWidthPct}%`,
                          maxWidth: isVerticalPreview ? '116px' : '96px',
                        }}
                      >
                        {settings.watermark.logoFormat === 'video' && activeLogoVideoUrl ? (
                          <video
                            src={activeLogoVideoUrl}
                            autoPlay
                            loop
                            muted
                            playsInline
                            className="w-full h-auto object-contain drop-shadow-lg"
                          />
                        ) : (
                          <img
                            src={activeLogoDataUrl}
                            alt="Channel Logo"
                            className="w-full h-auto object-contain drop-shadow-lg"
                          />
                        )}
                      </div>
                    )}

                    {/* Reporting Location Badge */}
                    {newsLocation.trim() && (
                      <div className="absolute top-3 left-3 pointer-events-none inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-600/95 text-white text-[11px] font-bold shadow-md">
                        <MapLocationPointerIcon className="w-3.5 h-3.5 text-white" size={14} />
                        <span className="uppercase tracking-wide">{newsLocation.trim()}</span>
                      </div>
                    )}

                    {/* Bottom 2-Tier News Ticker Preview: Taajaa Vaarthalu (slim, top) + Mukhyamsaalu (taller, bottom one-by-one) */}
                    <div className="absolute bottom-0 inset-x-0 pointer-events-none">
                      <div className="bg-red-700/95 text-white px-2.5 py-1 flex items-center gap-2 border-t border-yellow-400/70">
                        <span className="px-1.5 py-0.5 rounded bg-white text-red-700 text-[9px] font-black tracking-wider shrink-0">
                          LATEST NEWS
                        </span>
                        <span
                          className="text-[11px] sm:text-xs truncate"
                          style={{
                            fontFamily: tickerFont.fontFamily,
                            fontWeight: tickerFont.fontWeight,
                          }}
                        >
                          {displayTickerText}
                        </span>
                      </div>
                      {activeLowerThirdBannerUrl && lowerThirdCycleSec < 10 ? (
                        <div className={`relative w-full bg-black border-t border-yellow-400/80 overflow-hidden ${isVerticalPreview ? 'h-12' : 'h-11 sm:h-12'}`}>
                          <img
                            src={activeLowerThirdBannerUrl}
                            alt="Lower-Third Sponsor Banner"
                            className="w-full h-full object-fill"
                          />
                          <span className="absolute right-2 top-1 px-1.5 py-0.5 rounded bg-black/75 text-amber-300 text-[9px] font-bold tabular-nums">
                            Banner {10 - lowerThirdCycleSec}s
                          </span>
                        </div>
                      ) : (
                        <div className={`bg-blue-900/95 text-white px-2.5 flex items-center gap-2 border-t border-yellow-400/80 overflow-hidden ${isVerticalPreview ? 'py-2 min-h-[48px]' : 'py-2.5'}`}>
                          <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-blue-950 text-[9px] font-black tracking-wider shrink-0">
                            HEADLINES
                          </span>
                          <span
                            key={headlinePreviewIdx}
                            className={`${isVerticalPreview ? 'text-xs leading-snug line-clamp-2' : 'text-sm sm:text-base leading-tight truncate'} flex-1 text-center animate-[pulse_0.45s_ease-out_1]`}
                            style={{
                              fontFamily:
                                selectedLanguage === 'te' || /[\u0C00-\u0C7F]/.test(activeHeadlinePreview)
                                  ? '"Ramaraja", "Noto Serif Telugu", serif'
                                  : '"Cinzel", "Playfair Display", serif',
                              fontWeight: selectedLanguage === 'te' ? 400 : 700,
                            }}
                          >
                            {activeHeadlinePreview}
                          </span>
                          {activeLowerThirdBannerUrl && (
                            <span className="text-[9px] text-sky-200 font-semibold tabular-nums shrink-0">
                              News {30 - lowerThirdCycleSec}s
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                    );
                  })()}

                  {footageValidationError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 text-xs text-red-900 dark:text-red-200 flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        <span className="font-medium leading-relaxed">{footageValidationError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFootageValidationError(null)}
                        className="text-red-500 hover:text-red-700 font-bold shrink-0 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* 3 Sequential Footage Clip Slots */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { index: 0, title: 'Slot 1 • Opening Clip', required: true },
                      { index: 1, title: 'Slot 2 • Main Visuals', required: false },
                      { index: 2, title: 'Slot 3 • Closing Shot', required: false },
                    ].map((slot) => {
                      const clip = clips[slot.index];
                      return (
                        <div
                          key={slot.index}
                          className={`p-3 rounded-xl border text-xs space-y-2 ${
                            clip
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-950/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-neutral-800 dark:text-neutral-200 truncate">
                              {slot.title}
                            </span>
                            {slot.required && (
                              <span className="text-[10px] font-semibold text-red-600">Required</span>
                            )}
                          </div>

                          {clip ? (
                            <div className="space-y-2">
                              <div className="text-[11px] text-neutral-600 dark:text-neutral-300 font-mono truncate">
                                {clip.name}
                              </div>
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  {clip.durationSec}s · {formatMegabytes(clip.sizeBytes)}
                                  {clip.width && clip.height ? ` · ${clip.width}×${clip.height}` : ''}
                                </span>
                                <div className="flex items-center gap-1">
                                  {slot.index > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleMoveClip(slot.index, slot.index - 1)}
                                      className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer"
                                      title="Move Earlier"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                  )}
                                  {slot.index < 2 && (
                                    <button
                                      type="button"
                                      onClick={() => handleMoveClip(slot.index, slot.index + 1)}
                                      className="p-1 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-500 cursor-pointer"
                                      title="Move Later"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveClip(slot.index)}
                                    className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-red-500 cursor-pointer"
                                    title="Remove Clip"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <label className="block py-2.5 px-2 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 hover:border-red-500 text-center cursor-pointer transition text-[11px] font-semibold text-neutral-600 dark:text-neutral-400">
                              <Upload className="w-3.5 h-3.5 mx-auto mb-1 text-neutral-400" />
                              <span>Select Video</span>
                              <input
                                type="file"
                                accept="video/*"
                                onChange={(e) => handleClipUpload(slot.index, e)}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>

                {/* 1B. Broadcast Cover Studio (1280x720 Thumbnail) */}
                <Card className="p-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                          1280×720 Broadcast Cover Studio
                        </h2>
                        <p className="text-[11px] text-neutral-500">
                          Generated automatically from your story &amp; footage, or upload your own custom cover image.
                        </p>
                      </div>
                    </div>

                    <label className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 cursor-pointer inline-flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Custom Image</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleCustomThumbnailUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <div className="aspect-video rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-950 flex items-center justify-center relative">
                      {isCustomThumbnailUploaded && thumbnailPreviewUrl ? (
                        <img
                          src={thumbnailPreviewUrl}
                          alt="Custom Broadcast Cover Preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center p-4 text-neutral-400 space-y-1">
                          <ImageIcon className="w-7 h-7 mx-auto opacity-50" />
                          <p className="text-xs font-medium">
                            Optional: Upload your own 1280×720 cover image, or leave blank to generate one automatically from your video &amp; headline during publishing.
                          </p>
                        </div>
                      )}
                    </div>
                    {customThumbnailFileName && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium truncate">
                        Custom Cover Active: {customThumbnailFileName}
                      </p>
                    )}
                  </div>
                </Card>
              </div>

              {/* Right Column (5 cols): News Story Manuscript + Anchor Selection + Publish CTA */}
              <div className="lg:col-span-5 space-y-6">
                {/* 1C. News Story Manuscript */}
                <Card className="p-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-red-600" />
                    <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                      News Story Manuscript
                    </h2>
                  </div>

                  {/* Broadcast Language Selector */}
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5 flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5 text-red-600" />
                      <span>Broadcast Language</span>
                    </label>
                    <select
                      value={selectedLanguage}
                      onChange={(e) =>
                        setSelectedLanguage(e.target.value as SupportedIndianLanguage)
                      }
                      className="w-full px-3 py-2 text-sm font-medium bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/40"
                    >
                      {SUPPORTED_INDIAN_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Story Textarea */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Report Facts &amp; Story Copy
                      </label>
                      <span className="text-[11px] text-neutral-400 tabular-nums">
                        {newsText.trim().split(/\s+/).filter(Boolean).length} words
                      </span>
                    </div>
                    <textarea
                      rows={6}
                      value={newsText}
                      onChange={(e) => setNewsText(e.target.value)}
                      placeholder="Paste or type your reporter dispatch in English or any Indian regional language. The editorial desk will format it into a crisp 60–70 word anchor bulletin for your review in Step 2."
                      className="w-full px-3 py-2.5 text-sm bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/40 resize-y"
                    />
                  </div>

                  {/* Reporting Location & Scrolling Ticker */}
                  <div className="grid grid-cols-1 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-red-600" />
                        <span>Reporting Dateline / Location Badge</span>
                      </label>
                      <input
                        type="text"
                        value={newsLocation}
                        onChange={(e) => setNewsLocation(e.target.value)}
                        placeholder="e.g. New Delhi, Mumbai, Hyderabad, Bengaluru..."
                        className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {PAN_INDIA_LOCATIONS.slice(0, 6).map((city) => (
                          <button
                            key={city}
                            type="button"
                            onClick={() => setNewsLocation(city)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border transition cursor-pointer ${
                              newsLocation === city
                                ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                                : 'border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                            }`}
                          >
                            {city}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                        Bottom News Ticker Text (Optional)
                      </label>
                      <input
                        type="text"
                        value={tickerText}
                        onChange={(e) => setTickerText(e.target.value)}
                        placeholder="Prepared from your headline if left empty"
                        className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg"
                      />
                    </div>
                  </div>
                </Card>

                {/* 1D. Anchor Selection (Simple Voice Anchor Name Only) */}
                <Card className="p-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Mic className="w-4 h-4 text-red-600" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800 dark:text-neutral-200">
                        Broadcast Anchor
                      </h3>
                    </div>
                    <span className="text-[11px] text-neutral-500">Synced with Settings</span>
                  </div>

                  <div className="text-xs">
                    <label className="block font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
                      Voice Anchor
                    </label>
                    <select
                      value={voiceActorId}
                      onChange={(e) => setVoiceActorId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800"
                    >
                      {VOICE_ACTORS.map((actor) => (
                        <option key={actor.id} value={actor.id}>
                          {actor.englishName || actor.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </Card>

                {/* Single-Click Publish CTA */}
                <Card className="p-5 border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-900 space-y-3">
                  {isPublishing ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="flex items-center gap-2 text-neutral-800 dark:text-neutral-200">
                          <Loader2 className="w-4 h-4 animate-spin text-red-600 shrink-0" />
                          <span>{publishStage}</span>
                        </span>
                        <span className="font-mono text-red-600 tabular-nums">
                          {publishProgress}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full bg-red-600 transition-all duration-300"
                          style={{ width: `${publishProgress}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <Button
                      onClick={handlePublishPublicNow}
                      disabled={activeClips.length === 0 || !account.isConnected}
                      className="w-full bg-red-600 hover:bg-red-700 text-white font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
                    >
                      <Rocket className="w-4 h-4" />
                      <span>Publish to YouTube</span>
                    </Button>
                  )}
                  <p className="text-[11px] text-neutral-500 text-center">
                    {account.isConnected
                      ? 'Adds your video to the background broadcast queue and publishes Public to YouTube even if you close this tab.'
                      : 'Connect your YouTube Channel in Channel Settings to publish.'}
                  </p>
                </Card>
              </div>
            </div>

          {/* Live Broadcast Queue & Video Log (Bottom of Studio) */}
          {serverQueueJobs.length > 0 && (
            <Card className="p-4 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-red-600" />
                  <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
                    Live Broadcast Queue &amp; Video Log
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => refreshServerQueue()}
                  className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {serverQueueJobs.slice(0, 8).map((job) => {
                  const isActiveStep =
                    job.status === 'QUEUED' ||
                    job.status === 'CHECKING_CONTENT' ||
                    job.status === 'PROCEED_APPROVED' ||
                    job.status === 'PREPARING_STORY' ||
                    job.status === 'PROCESSING';
                  const hasShareLink = Boolean(job.youtubeUrl);

                  return (
                    <div key={job.jobId} className="py-3 space-y-2 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase tracking-wide ${
                                job.status === 'PUBLISHED'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : job.status === 'NEEDS_REVIEW'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : job.status === 'FAILED' || job.status === 'CANCELLED'
                                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                                  : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              }`}
                            >
                              {getFriendlyJobStatusLabel(job)}
                            </span>
                            <span className="font-bold text-neutral-900 dark:text-white truncate">
                              {job.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {job.stageMessage || 'Working on your broadcast in the background...'}
                          </p>
                          {isActiveStep && (
                            <div className="w-full max-w-md h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 transition-all duration-500"
                                style={{ width: `${Math.max(8, Math.min(100, job.progress || 10))}%` }}
                              />
                            </div>
                          )}
                        </div>

                        {job.status === 'NEEDS_REVIEW' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={jobActionBusyId === job.jobId}
                              onClick={() => handleProceedJob(job.jobId)}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Proceed Anyway
                            </button>
                            <button
                              type="button"
                              disabled={jobActionBusyId === job.jobId}
                              onClick={() => handleCancelJob(job.jobId)}
                              className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {job.status === 'FAILED' && (() => {
                          const expiryMs = job.retryExpiresAt ? new Date(job.retryExpiresAt).getTime() : NaN;
                          const isExpired = Number.isFinite(expiryMs) && Date.now() > expiryMs;
                          const canRetry = Boolean(job.retryExpiresAt) && !isExpired;
                          return (
                            <div className="flex items-center gap-2 shrink-0">
                              {canRetry ? (
                                <button
                                  type="button"
                                  disabled={jobActionBusyId === job.jobId}
                                  onClick={() => handleRetryJob(job.jobId)}
                                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>Retry</span>
                                </button>
                              ) : (
                                <span className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 text-[10px] font-semibold">
                                  Expired · Re-upload
                                </span>
                              )}
                            </div>
                          );
                        })()}

                        {hasShareLink && job.youtubeUrl && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <a
                              href={job.youtubeUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                            >
                              <span>Watch on YouTube</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleShareJob(job)}
                              className="px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>{copiedJobId === job.jobId ? 'Copied!' : 'Share'}</span>
                            </button>
                            <a
                              href={`https://wa.me/?text=${encodeURIComponent(`${job.title}\n${job.youtubeUrl}`)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                              title="Share on WhatsApp"
                            >
                              <Share2 className="w-3 h-3" />
                              <span>WhatsApp</span>
                            </a>
                          </div>
                        )}
                      </div>

                      {job.status === 'NEEDS_REVIEW' && job.complianceMessage && (
                        <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                          <strong>Content Advisory:</strong> {job.complianceMessage}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Broadcast Scheduled ETA Countdown Modal */}
      {etaModal && (() => {
        const mins = Math.floor(etaRemainingSec / 60);
        const secs = etaRemainingSec % 60;
        const formattedCountdown = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        const liveJob = serverQueueJobs.find((j) => j.jobId === etaModal.jobId);
        const isLiveNow = liveJob?.status === 'PUBLISHED' && Boolean(liveJob.youtubeUrl);

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="broadcast-eta-modal-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-2xl p-6 text-center space-y-5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>

              <div className="space-y-1.5">
                <h2
                  id="broadcast-eta-modal-title"
                  className="text-lg font-bold text-neutral-900 dark:text-white"
                >
                  {isLiveNow ? 'Video Is Live on YouTube!' : 'Broadcast Scheduled'}
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  {isLiveNow ? (
                    <>Your video is ready to watch and share right now.</>
                  ) : (
                    <>
                      Your video will be live on YouTube in approximately{' '}
                      <strong className="text-neutral-900 dark:text-white">
                        {etaModal.estimatedMinutes}{' '}
                        {etaModal.estimatedMinutes === 1 ? 'minute' : 'minutes'}
                      </strong>
                      .
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 px-4 py-4 space-y-2">
                <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
                  <Clock className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  <span>{isLiveNow ? 'Completed' : 'Estimated Time Remaining'}</span>
                </div>
                <div className="text-4xl font-extrabold font-mono tabular-nums tracking-tight text-neutral-900 dark:text-white">
                  {isLiveNow ? '00:00' : formattedCountdown}
                </div>
                {!isLiveNow && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <span className="inline-flex items-center rounded-full bg-red-100 dark:bg-red-950/60 px-2.5 py-0.5 text-[11px] font-bold text-red-700 dark:text-red-300">
                      {etaModal.queuePosition === 1
                        ? 'Processing Next'
                        : `Queue Position #${etaModal.queuePosition}`}
                    </span>
                  </div>
                )}
                {!isLiveNow && etaRemainingSec === 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">
                    Finishing final processing — check the Broadcast Queue below for live status.
                  </p>
                )}
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                Click <strong>OK</strong> to close this window and upload another video right away.
                This video will continue processing in the background even if you close your browser.
              </p>

              <button
                type="button"
                onClick={() => setEtaModal(null)}
                className="w-full rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm py-3 px-4 transition-colors cursor-pointer"
              >
                OK
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
