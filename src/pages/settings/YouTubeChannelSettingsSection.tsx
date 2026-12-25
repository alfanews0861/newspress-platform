/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * YouTube Channel & Video Branding Settings Section
 * National standard edition: Professional English UI.
 * Connect authentic YouTube Channel via Google OAuth or Direct Access Token,
 * upload Channel Logo Watermark with precision layout controls,
 * configure opening Intro and closing Outro clips, and set editorial preferences.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Youtube,
  Upload,
  Video,
  CheckCircle2,
  Trash2,
  Globe,
  Sliders,
  Play,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Mic,
  Volume2,
  VolumeX,
  Sparkles,
  Radio,
  Zap,
  Check,
  Image as ImageIcon,
  Type,
  Loader2,
  RotateCw,
  Plus,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { YouTubeChannelPickerModal } from '../../components/editorial/YouTubeChannelPickerModal';
import { YouTubeService, YOUTUBE_ACCOUNT_UPDATED_EVENT } from '../../services/youtubeService';
import { AIVideoEditorialService } from '../../services/aiVideoEditorialService';
import { VideoCompositorService } from '../../services/videoCompositorService';
import { saveMediaBlob, loadMediaBlob, deleteMediaBlob } from '../../utils/mediaBlobStore';
import { getInitialsAvatarDataUrl } from '../../utils/avatarFallback';
import { useAuth } from '../../hooks/useAuth';
import {
  dispatchOnboardingCelebration,
  hasSeenYouTubeFirstSave,
  markYouTubeFirstSaveSeen,
} from '../../services/onboardingCelebrationService';
import {
  YouTubeChannelBrandingSettings,
  YouTubeConnectedAccount,
  YouTubeConnectDiscoveryResult,
  SUPPORTED_INDIAN_LANGUAGES,
  SupportedIndianLanguage,
  WatermarkPlacement,
  VOICE_ACTORS,
  VoiceActorProfile,
  EmotionalNewsStyle,
} from '../../types/youtube';

export const YouTubeChannelSettingsSection: React.FC = () => {
  const { user } = useAuth();
  const [settings, setSettings] = useState<YouTubeChannelBrandingSettings>(() => YouTubeService.getSettings());
  const settingsRef = useRef<YouTubeChannelBrandingSettings>(settings);
  settingsRef.current = settings;
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [account, setAccount] = useState<YouTubeConnectedAccount>(() => YouTubeService.getConnectedAccount());
  const [accountsList, setAccountsList] = useState<YouTubeConnectedAccount[]>(() => YouTubeService.getConnectedAccountsList());
  const [isConnecting, setIsConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [connectNotice, setConnectNotice] = useState<string | null>(null);
  const [pendingDiscovery, setPendingDiscovery] = useState<YouTubeConnectDiscoveryResult | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [confirmDisconnectAll, setConfirmDisconnectAll] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lowerThirdCycleSec, setLowerThirdCycleSec] = useState<number>(0);

  // File upload refs/states
  const [introFileName, setIntroFileName] = useState<string>(settings.introVideoFileName || '');
  const [outroFileName, setOutroFileName] = useState<string>(settings.outroVideoFileName || '');
  const [lowerThirdBannerFileName, setLowerThirdBannerFileName] = useState<string>(
    settings.lowerThirdBannerFileName || ''
  );
  const [playingSampleActorId, setPlayingSampleActorId] = useState<string | null>(null);
  const [loadingSampleActorId, setLoadingSampleActorId] = useState<string | null>(null);
  const [voiceSampleError, setVoiceSampleError] = useState<string | null>(null);
  const [brandingActiveTab, setBrandingActiveTab] = useState<'watermark' | 'logo'>('watermark');
  const [isGeneratingLogo, setIsGeneratingLogo] = useState(false);
  const audioSampleRef = useRef<HTMLAudioElement | null>(null);
  const activeSampleUrlRef = useRef<string | null>(null);
  const hydratedUrlsRef = useRef<string[]>([]);

  const updateAndPersistSettings = (
    updater:
      | YouTubeChannelBrandingSettings
      | ((prev: YouTubeChannelBrandingSettings) => YouTubeChannelBrandingSettings),
    options?: { immediate?: boolean }
  ) => {
    setSettings((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      settingsRef.current = next;
      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
      }
      if (options?.immediate) {
        YouTubeService.saveSettings(next);
      } else {
        saveDebounceRef.current = setTimeout(() => {
          saveDebounceRef.current = null;
          YouTubeService.saveSettings(settingsRef.current);
        }, 250);
      }
      return next;
    });
  };

  const stopActiveVoiceSample = () => {
    if (audioSampleRef.current) {
      audioSampleRef.current.pause();
      audioSampleRef.current.currentTime = 0;
      audioSampleRef.current = null;
    }
    if (activeSampleUrlRef.current) {
      URL.revokeObjectURL(activeSampleUrlRef.current);
      activeSampleUrlRef.current = null;
    }
    setPlayingSampleActorId(null);
  };

  // Cleanup active sample audio, flush pending saves, and revoke hydrated preview URLs on unmount
  useEffect(() => {
    return () => {
      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
        YouTubeService.saveSettings(settingsRef.current);
      }
      stopActiveVoiceSample();
      hydratedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      hydratedUrlsRef.current = [];
    };
  }, []);

  // Live 30s alternating preview timer when Lower-Third Sponsor Banner is configured (10s Banner / 20s Headlines)
  useEffect(() => {
    if (!settings.lowerThirdBannerUrl) {
      setLowerThirdCycleSec(0);
      return;
    }
    const timer = setInterval(() => {
      setLowerThirdCycleSec((prev) => (prev + 1) % 30);
    }, 1000);
    return () => clearInterval(timer);
  }, [settings.lowerThirdBannerUrl]);

  const handleTestVoiceSample = async (actor: VoiceActorProfile) => {
    if (typeof window === 'undefined') return;
    setVoiceSampleError(null);

    // Toggle off if already playing this anchor
    if (playingSampleActorId === actor.id) {
      stopActiveVoiceSample();
      return;
    }

    stopActiveVoiceSample();
    setLoadingSampleActorId(actor.id);

    try {
      const { audioUrl } = await AIVideoEditorialService.synthesizeVoiceSample({
        voiceActorId: actor.id,
        language: settings.defaultLanguage,
        emotionalStyle: settings.emotionalStyle || 'emotional_breaking',
        rate: settings.speechRate || 1.3,
      });

      const audio = new Audio(audioUrl);
      audioSampleRef.current = audio;
      activeSampleUrlRef.current = audioUrl;
      audio.playbackRate = settings.speechRate
        ? Math.max(0.85, Math.min(1.5, settings.speechRate))
        : 1.25;

      audio.onended = () => {
        stopActiveVoiceSample();
      };

      audio.onerror = () => {
        stopActiveVoiceSample();
        setVoiceSampleError('Could not play studio voice audition. Please try again.');
      };

      setLoadingSampleActorId(null);
      setPlayingSampleActorId(actor.id);
      await audio.play();
    } catch (err: any) {
      stopActiveVoiceSample();
      setLoadingSampleActorId(null);
      setVoiceSampleError(
        err?.message || 'Live studio voice preview is temporarily unavailable.'
      );
    }
  };

  // Keep connected channel state synchronized and proactively verify/refresh session on mount or user auth change
  useEffect(() => {
    const syncAccountState = () => {
      setAccount(YouTubeService.getConnectedAccount());
      setAccountsList(YouTubeService.getConnectedAccountsList());
    };
    syncAccountState();
    window.addEventListener(YOUTUBE_ACCOUNT_UPDATED_EVENT, syncAccountState);
    YouTubeService.syncConnectedChannelsFromServer()
      .then(() => YouTubeService.ensureFreshTokenSilently())
      .then(syncAccountState)
      .catch(() => {});
    return () => {
      window.removeEventListener(YOUTUBE_ACCOUNT_UPDATED_EVENT, syncAccountState);
    };
  }, [user?.uid]);

  // Rehydrate saved Intro, Outro, Logo, Banner blobs + cloud metadata whenever auth/user resolves
  useEffect(() => {
    let active = true;
    (async () => {
      const cloudOrLocal = await YouTubeService.loadSettingsFromCloud();
      const [introBlob, outroBlob, animatedLogoBlob, logoImageBlob, lowerThirdBannerBlob] = await Promise.all([
        loadMediaBlob('youtube_intro_video_blob'),
        loadMediaBlob('youtube_outro_video_blob'),
        loadMediaBlob('youtube_animated_logo_blob'),
        loadMediaBlob('youtube_logo_image_blob'),
        loadMediaBlob('youtube_lower_third_banner_blob'),
      ]);
      if (!active) return;

      hydratedUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      const createdUrls: string[] = [];
      const introUrl = introBlob ? URL.createObjectURL(introBlob) : undefined;
      const outroUrl = outroBlob ? URL.createObjectURL(outroBlob) : undefined;
      const logoVideoUrl = animatedLogoBlob ? URL.createObjectURL(animatedLogoBlob) : undefined;
      const lowerThirdBannerUrl = lowerThirdBannerBlob ? URL.createObjectURL(lowerThirdBannerBlob) : undefined;
      if (introUrl) createdUrls.push(introUrl);
      if (outroUrl) createdUrls.push(outroUrl);
      if (logoVideoUrl) createdUrls.push(logoVideoUrl);
      if (lowerThirdBannerUrl) createdUrls.push(lowerThirdBannerUrl);

      let hydratedLogoDataUrl = cloudOrLocal.watermark?.logoDataUrl;
      if (!hydratedLogoDataUrl && logoImageBlob && !animatedLogoBlob) {
        hydratedLogoDataUrl = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string) || undefined);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(logoImageBlob);
        });
      }

      hydratedUrlsRef.current = createdUrls;
      setIntroFileName(cloudOrLocal.introVideoFileName || '');
      setOutroFileName(cloudOrLocal.outroVideoFileName || '');
      setLowerThirdBannerFileName(cloudOrLocal.lowerThirdBannerFileName || '');

      const hydrated: YouTubeChannelBrandingSettings = {
        ...cloudOrLocal,
        introVideoUrl:
          cloudOrLocal.introVideoUrl && !cloudOrLocal.introVideoUrl.startsWith('blob:')
            ? cloudOrLocal.introVideoUrl
            : introUrl,
        outroVideoUrl:
          cloudOrLocal.outroVideoUrl && !cloudOrLocal.outroVideoUrl.startsWith('blob:')
            ? cloudOrLocal.outroVideoUrl
            : outroUrl,
        lowerThirdBannerUrl:
          cloudOrLocal.lowerThirdBannerUrl && !cloudOrLocal.lowerThirdBannerUrl.startsWith('blob:')
            ? cloudOrLocal.lowerThirdBannerUrl
            : lowerThirdBannerUrl,
        watermark: {
          ...cloudOrLocal.watermark,
          ...(cloudOrLocal.watermark?.logoFormat === 'video' &&
          ((cloudOrLocal.watermark?.logoVideoUrl && !cloudOrLocal.watermark.logoVideoUrl.startsWith('blob:')) ||
            (animatedLogoBlob && logoVideoUrl))
            ? {
                logoFormat: 'video' as const,
                isAnimatedLogo: true,
                logoVideoUrl:
                  cloudOrLocal.watermark?.logoVideoUrl && !cloudOrLocal.watermark.logoVideoUrl.startsWith('blob:')
                    ? cloudOrLocal.watermark.logoVideoUrl
                    : logoVideoUrl,
                ...(animatedLogoBlob ? { logoVideoBlob: animatedLogoBlob } : {}),
              }
            : hydratedLogoDataUrl || cloudOrLocal.watermark?.logoUrl
            ? {
                logoDataUrl: hydratedLogoDataUrl,
                logoUrl: cloudOrLocal.watermark?.logoUrl,
                logoVideoUrl: undefined,
                logoVideoBlob: undefined,
              }
            : {}),
        },
      };
      settingsRef.current = hydrated;
      setSettings(hydrated);
    })();
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const handleConnectChannel = async () => {
    setIsConnecting(true);
    setAuthError(null);
    setConnectNotice(null);
    setConfirmDisconnectAll(false);
    try {
      const discovery = await YouTubeService.discoverGoogleYouTubeChannels();
      setPendingDiscovery(discovery);
      setIsPickerOpen(true);
    } catch (err: any) {
      console.error('Failed to connect YouTube channel:', err);
      setAuthError(err?.message || 'Could not sign in to YouTube. Please try again.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleConfirmSelectedChannels = (selectedChannelIds: string[]) => {
    if (!pendingDiscovery) return;
    try {
      const active = YouTubeService.connectSelectedChannels(pendingDiscovery, selectedChannelIds);
      const updatedList = YouTubeService.getConnectedAccountsList();
      setAccount(active);
      setAccountsList(updatedList);
      setIsPickerOpen(false);
      setPendingDiscovery(null);
      setAuthError(null);
      setConnectNotice(
        selectedChannelIds.length === 1
          ? `Connected "${active.channelTitle || 'YouTube Channel'}" and ready for publishing.`
          : `Connected ${selectedChannelIds.length} YouTube channels. Active broadcast channel: "${active.channelTitle || 'YouTube Channel'}".`
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Please select at least one channel to connect.');
    }
  };

  const handleDisconnectChannel = (channelId?: string) => {
    YouTubeService.disconnectYouTubeChannel(channelId);
    setAccount(YouTubeService.getConnectedAccount());
    setAccountsList(YouTubeService.getConnectedAccountsList());
    setConfirmDisconnectAll(false);
    setAuthError(null);
    setConnectNotice(null);
  };

  const handleSwitchChannel = (channelId: string) => {
    const switched = YouTubeService.switchActiveChannel(channelId);
    if (switched) {
      setAccount(switched);
      setAccountsList(YouTubeService.getConnectedAccountsList());
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    const isVideo = file.type.startsWith('video/') || Boolean(file.name.match(/\.(mp4|webm|mov|m4v)$/i));
    const prevStoragePath = settingsRef.current.watermark?.logoStoragePath;

    if (isVideo) {
      setUploadingAsset('logo');
      await deleteMediaBlob('youtube_logo_image_blob');
      await saveMediaBlob('youtube_animated_logo_blob', file);
      const localPreviewUrl = URL.createObjectURL(file);
      hydratedUrlsRef.current.push(localPreviewUrl);
      let cloudUrl = localPreviewUrl;
      let cloudPath = prevStoragePath;
      try {
        const up = await YouTubeService.uploadBrandingAssetToCloud(file, 'logo_video', prevStoragePath);
        if (up.url) cloudUrl = up.url;
        if (up.storagePath) cloudPath = up.storagePath;
      } catch (err: any) {
        setUploadError(err?.message || 'Could not sync logo video to cloud storage.');
      } finally {
        setUploadingAsset(null);
      }
      updateAndPersistSettings(
        (prev) => ({
          ...prev,
          watermark: {
            ...prev.watermark,
            isAnimatedLogo: true,
            logoFormat: 'video',
            logoDataUrl: undefined,
            logoUrl: undefined,
            logoVideoUrl: cloudUrl,
            logoStoragePath: cloudPath,
            logoVideoBlob: file,
            logoFileName: file.name,
            logoPlacement: prev.watermark.logoPlacement || 'top-right',
            logoScalePercent: prev.watermark.logoScalePercent || 18,
            logoOpacityPercent: prev.watermark.logoOpacityPercent ?? 90,
            logoXPercent: prev.watermark.logoXPercent ?? 88,
            logoYPercent: prev.watermark.logoYPercent ?? 8,
          },
        }),
        { immediate: true }
      );
    } else {
      setUploadingAsset('logo');
      await deleteMediaBlob('youtube_animated_logo_blob');
      await saveMediaBlob('youtube_logo_image_blob', file);
      const dataUrl = await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = (event) => resolve((event.target?.result as string) || undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(file);
      });
      let cloudUrl: string | undefined;
      let cloudPath = prevStoragePath;
      try {
        const up = await YouTubeService.uploadBrandingAssetToCloud(file, 'logo_image', prevStoragePath);
        cloudUrl = up.url;
        if (up.storagePath) cloudPath = up.storagePath;
      } catch (err: any) {
        setUploadError(err?.message || 'Could not sync logo image to cloud storage.');
      } finally {
        setUploadingAsset(null);
      }
      const isGif = file.type.includes('gif') || file.name.endsWith('.gif');
      updateAndPersistSettings(
        (prev) => ({
          ...prev,
          watermark: {
            ...prev.watermark,
            logoDataUrl: dataUrl,
            logoUrl: cloudUrl,
            logoStoragePath: cloudPath,
            logoVideoUrl: undefined,
            logoVideoBlob: undefined,
            logoFileName: file.name,
            logoFormat: isGif ? 'gif' : 'image',
            isAnimatedLogo: isGif || prev.watermark.logoAnimationType !== 'none',
            logoPlacement: prev.watermark.logoPlacement || 'top-right',
            logoScalePercent: prev.watermark.logoScalePercent || 18,
            logoOpacityPercent: prev.watermark.logoOpacityPercent ?? 90,
            logoXPercent: prev.watermark.logoXPercent ?? 88,
            logoYPercent: prev.watermark.logoYPercent ?? 8,
          },
        }),
        { immediate: true }
      );
    }
  };

  const handleGenerateSampleAnimatedLogo = async () => {
    try {
      setIsGeneratingLogo(true);
      setUploadError(null);
      const res = await VideoCompositorService.createSampleAnimatedLogo({
        channelName: account.channelTitle || 'NewsPress 24x7',
      });
      await deleteMediaBlob('youtube_logo_image_blob');
      await saveMediaBlob('youtube_animated_logo_blob', res.blob);
      hydratedUrlsRef.current.push(res.url);
      const prevStoragePath = settingsRef.current.watermark?.logoStoragePath;
      let cloudUrl = res.url;
      let cloudPath = prevStoragePath;
      try {
        const up = await YouTubeService.uploadBrandingAssetToCloud(res.blob, 'logo_video', prevStoragePath);
        if (up.url) cloudUrl = up.url;
        if (up.storagePath) cloudPath = up.storagePath;
      } catch (err: any) {
        setUploadError(err?.message || 'Could not sync generated logo to cloud storage.');
      }
      updateAndPersistSettings(
        (prev) => ({
          ...prev,
          watermark: {
            ...prev.watermark,
            isAnimatedLogo: true,
            logoFormat: 'video',
            logoDataUrl: undefined,
            logoUrl: undefined,
            logoVideoUrl: cloudUrl,
            logoStoragePath: cloudPath,
            logoVideoBlob: res.blob,
            logoFileName: res.fileName,
            logoAnimationType: '3d_spin',
            logoPlacement: prev.watermark.logoPlacement || 'top-right',
            logoScalePercent: prev.watermark.logoScalePercent || 18,
            logoOpacityPercent: prev.watermark.logoOpacityPercent ?? 95,
            logoXPercent: prev.watermark.logoXPercent ?? 88,
            logoYPercent: prev.watermark.logoYPercent ?? 8,
          },
        }),
        { immediate: true }
      );
    } catch (err: any) {
      console.error('Failed to generate sample animated logo:', err);
      setUploadError(err?.message || 'Failed to generate sample animated logo.');
    } finally {
      setIsGeneratingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    const prevPath = settingsRef.current.watermark?.logoStoragePath;
    await Promise.all([
      deleteMediaBlob('youtube_animated_logo_blob'),
      deleteMediaBlob('youtube_logo_image_blob'),
      YouTubeService.deleteBrandingAssetFromCloud(prevPath),
    ]);
    updateAndPersistSettings(
      (prev) => ({
        ...prev,
        watermark: {
          ...prev.watermark,
          logoDataUrl: undefined,
          logoUrl: undefined,
          logoStoragePath: undefined,
          logoVideoUrl: undefined,
          logoVideoBlob: undefined,
          logoFileName: undefined,
          isAnimatedLogo: false,
          logoFormat: 'image',
        },
      }),
      { immediate: true }
    );
  };

  const handleIntroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadingAsset('intro');
    await saveMediaBlob('youtube_intro_video_blob', file);
    const localUrl = URL.createObjectURL(file);
    hydratedUrlsRef.current.push(localUrl);
    const prevPath = settingsRef.current.introVideoStoragePath;
    let cloudUrl = localUrl;
    let cloudPath = prevPath;
    try {
      const up = await YouTubeService.uploadBrandingAssetToCloud(file, 'intro_video', prevPath);
      if (up.url) cloudUrl = up.url;
      if (up.storagePath) cloudPath = up.storagePath;
    } catch (err: any) {
      setUploadError(err?.message || 'Could not sync intro video to cloud storage.');
    } finally {
      setUploadingAsset(null);
    }
    setIntroFileName(file.name);
    updateAndPersistSettings(
      (prev) => ({
        ...prev,
        introVideoUrl: cloudUrl,
        introVideoFileName: file.name,
        introVideoStoragePath: cloudPath,
      }),
      { immediate: true }
    );
  };

  const handleOutroUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadingAsset('outro');
    await saveMediaBlob('youtube_outro_video_blob', file);
    const localUrl = URL.createObjectURL(file);
    hydratedUrlsRef.current.push(localUrl);
    const prevPath = settingsRef.current.outroVideoStoragePath;
    let cloudUrl = localUrl;
    let cloudPath = prevPath;
    try {
      const up = await YouTubeService.uploadBrandingAssetToCloud(file, 'outro_video', prevPath);
      if (up.url) cloudUrl = up.url;
      if (up.storagePath) cloudPath = up.storagePath;
    } catch (err: any) {
      setUploadError(err?.message || 'Could not sync outro video to cloud storage.');
    } finally {
      setUploadingAsset(null);
    }
    setOutroFileName(file.name);
    updateAndPersistSettings(
      (prev) => ({
        ...prev,
        outroVideoUrl: cloudUrl,
        outroVideoFileName: file.name,
        outroVideoStoragePath: cloudPath,
      }),
      { immediate: true }
    );
  };

  const handleLowerThirdBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadingAsset('banner');
    await saveMediaBlob('youtube_lower_third_banner_blob', file);
    const localUrl = URL.createObjectURL(file);
    hydratedUrlsRef.current.push(localUrl);
    const prevPath = settingsRef.current.lowerThirdBannerStoragePath;
    let cloudUrl = localUrl;
    let cloudPath = prevPath;
    try {
      const up = await YouTubeService.uploadBrandingAssetToCloud(file, 'lower_third_banner', prevPath);
      if (up.url) cloudUrl = up.url;
      if (up.storagePath) cloudPath = up.storagePath;
    } catch (err: any) {
      setUploadError(err?.message || 'Could not sync lower-third banner to cloud storage.');
    } finally {
      setUploadingAsset(null);
    }
    setLowerThirdBannerFileName(file.name);
    updateAndPersistSettings(
      (prev) => ({
        ...prev,
        lowerThirdBannerUrl: cloudUrl,
        lowerThirdBannerFileName: file.name,
        lowerThirdBannerStoragePath: cloudPath,
      }),
      { immediate: true }
    );
  };

  const handleSave = async () => {
    if (saveDebounceRef.current) {
      clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = null;
    }
    setIsSaving(true);
    setUploadError(null);
    try {
      await YouTubeService.saveSettingsToCloud(settingsRef.current);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      if (user?.uid && !hasSeenYouTubeFirstSave(user.uid)) {
        markYouTubeFirstSaveSeen(user.uid);
        dispatchOnboardingCelebration({
          kind: 'youtube_saved',
          channelTitle: account.channelTitle || undefined,
        });
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Could not save settings to cloud.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. YouTube Channel Connection Card (Simple 1-Click Sign-In + Multi-Channel Picker) */}
      <Card className="p-6 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-red-600 text-white rounded-2xl shadow-lg shadow-red-600/20 shrink-0">
              <Youtube className="w-7 h-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-xl font-bold text-neutral-900 dark:text-white">
                  YouTube Channel Connection
                </h3>
                {account.isConnected ? (
                  account.needsReconnect ? (
                    <Badge variant="default" className="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-300 flex items-center gap-1 font-semibold">
                      <AlertCircle className="w-3.5 h-3.5" /> Reconnect Needed
                    </Badge>
                  ) : (
                    <Badge variant="emerald" className="flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                    </Badge>
                  )
                ) : (
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    Not Connected
                  </span>
                )}
              </div>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1 max-w-xl">
                Sign in with your Google account and select the YouTube channels you want to publish news videos to.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!account.isConnected ? (
              <Button
                type="button"
                onClick={handleConnectChannel}
                disabled={isConnecting}
                className="bg-red-600 hover:bg-red-700 text-white shadow-sm font-bold text-sm px-5 py-2.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <Youtube className="w-4 h-4 mr-2" />
                    Connect YouTube Channel
                  </>
                )}
              </Button>
            ) : (
              <>
                {account.needsReconnect && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleConnectChannel}
                    disabled={isConnecting}
                    className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <RotateCw className={`w-3.5 h-3.5 mr-1.5 ${isConnecting ? 'animate-spin' : ''}`} />
                    {isConnecting ? 'Reconnecting...' : 'Reconnect'}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleConnectChannel}
                  disabled={isConnecting}
                  className="text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  {isConnecting ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Add Channel
                </Button>
                {confirmDisconnectAll ? (
                  <div className="inline-flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleDisconnectChannel()}
                      className="bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Confirm Disconnect
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmDisconnectAll(false)}
                      className="text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmDisconnectAll(true)}
                    className="text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1" /> Disconnect All
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Reconnect Prompt (Only shown if Google authorization actually expired/revoked) */}
        {account.isConnected && account.needsReconnect && (
          <div className="mt-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">YouTube Sign-In Refresh Needed</p>
                <p className="leading-relaxed">
                  {account.reconnectReason ||
                    'Your YouTube sign-in expired. Click Reconnect to continue publishing videos.'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleConnectChannel}
              disabled={isConnecting}
              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className={`w-3.5 h-3.5 mr-1.5 ${isConnecting ? 'animate-spin' : ''}`} />
              {isConnecting ? 'Reconnecting...' : 'Reconnect'}
            </Button>
          </div>
        )}

        {/* Success Notice */}
        {connectNotice && (
          <div className="mt-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{connectNotice}</span>
          </div>
        )}

        {/* Friendly Error Notice */}
        {authError && (
          <div className="mt-4 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-900 dark:text-red-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{authError}</p>
          </div>
        )}

        {/* Active Broadcast Channel Summary */}
        {account.isConnected && (
          <div className="mt-6 pt-5 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={account.channelAvatar || getInitialsAvatarDataUrl(account.channelTitle || 'YT')}
                alt={account.channelTitle}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = getInitialsAvatarDataUrl(account.channelTitle || 'YT');
                }}
                className="w-12 h-12 rounded-full border-2 border-red-500 object-cover shrink-0"
              />
              <div className="min-w-0">
                <h4 className="font-bold text-neutral-900 dark:text-white flex items-center gap-1.5 truncate">
                  <span className="truncate">{account.channelTitle}</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                </h4>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 tabular-nums">
                  {account.channelCustomUrl && (
                    <span>
                      {account.channelCustomUrl.startsWith('@')
                        ? account.channelCustomUrl
                        : `@${account.channelCustomUrl}`}
                    </span>
                  )}
                  {account.channelCustomUrl && <span aria-hidden="true">·</span>}
                  <span>{(account.subscriberCount || 0).toLocaleString()} subscribers</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    Direct Public Broadcast
                  </span>
                </div>
                {account.googleEmail && (
                  <p className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    {account.googleEmail}
                  </p>
                )}
              </div>
            </div>

            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>Active Broadcast Channel</span>
            </div>
          </div>
        )}

        {/* Multi-Channel Switcher Grid */}
        {accountsList.length > 1 && (
          <div className="mt-5 pt-5 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div>
              <h5 className="text-xs font-bold uppercase tracking-wider text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5 tabular-nums">
                <Youtube className="w-4 h-4 text-red-600" />
                Connected Channels ({accountsList.length})
              </h5>
              <p className="text-xs text-neutral-500 mt-0.5">
                Select which channel receives your next broadcast upload.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {accountsList.map((ch) => {
                const isActive = ch.channelId === account.channelId;
                return (
                  <div
                    key={ch.channelId || ch.channelTitle}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition ${
                      isActive
                        ? 'bg-red-50/70 dark:bg-red-950/30 border-red-300 dark:border-red-800'
                        : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={ch.channelAvatar || getInitialsAvatarDataUrl(ch.channelTitle || 'YT')}
                        alt={ch.channelTitle}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = getInitialsAvatarDataUrl(ch.channelTitle || 'YT');
                        }}
                        className="w-9 h-9 rounded-full border border-neutral-200 dark:border-neutral-700 object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-neutral-900 dark:text-white truncate">
                          {ch.channelTitle}
                        </p>
                        <p className="text-[11px] text-neutral-500 truncate tabular-nums">
                          {(ch.subscriberCount || 0).toLocaleString()} subscribers
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isActive ? (
                        <span className="text-[11px] font-bold text-red-600 dark:text-red-400">
                          Active
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSwitchChannel(ch.channelId || '')}
                          className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 px-2.5 py-1 rounded-lg transition cursor-pointer whitespace-nowrap"
                        >
                          Use Channel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDisconnectChannel(ch.channelId)}
                        title="Remove this channel"
                        className="text-neutral-400 hover:text-red-500 p-1 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>

      {/* Multi-Channel Checklist Modal */}
      <YouTubeChannelPickerModal
        isOpen={isPickerOpen}
        onClose={() => {
          setIsPickerOpen(false);
          setPendingDiscovery(null);
        }}
        channels={pendingDiscovery?.channels || []}
        googleEmail={pendingDiscovery?.googleEmail}
        alreadyConnectedIds={accountsList.map((a) => a.channelId || '').filter(Boolean)}
        onConfirmSelection={handleConfirmSelectedChannels}
        onTryAnotherAccount={() => {
          setIsPickerOpen(false);
          setPendingDiscovery(null);
          handleConnectChannel();
        }}
      />

      {/* 2. Indian Language & Voice-Over Anchor Configuration */}
      <Card className="p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-red-100 dark:bg-red-900/40 text-red-600 rounded-xl">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                Voice-Over &amp; News Anchor Preferences
              </h3>
              <Badge className="bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-bold border-red-300 text-[10px]">
                5 Anchors &bull; 1.3x Default
              </Badge>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              Prime-Time 24kHz Television Studio Audio: Choose voiceover anchors, set default pacing, and delivery tone.
            </p>
          </div>
        </div>

        {/* Top Controls: Language, Pacing & Emotional Style */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-1">
          {/* Language Selector */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 mb-2">
              Default Broadcast Language
            </label>
            <select
              value={settings.defaultLanguage}
              onChange={(e) =>
                updateAndPersistSettings(
                  (prev) => ({ ...prev, defaultLanguage: e.target.value as SupportedIndianLanguage }),
                  { immediate: true }
                )
              }
              className="w-full px-3.5 py-2.5 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm font-medium focus:ring-2 focus:ring-red-500"
            >
              {SUPPORTED_INDIAN_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-neutral-500 mt-1">
              Supports English, Telugu, Hindi, and 10+ Indian languages.
            </p>
          </div>

          {/* Speech Reading Speed (Default: 1.3x) */}
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>Voice Pacing (Speech Rate)</span>
              </label>
              <div className="flex items-center gap-1.5">
                {Math.abs(settings.speechRate - 1.3) < 0.03 && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    Default (1.3x)
                  </span>
                )}
                <span className="text-xs font-mono font-bold text-red-600 dark:text-red-400">
                  {settings.speechRate.toFixed(2)}x
                </span>
              </div>
            </div>
            <input
              type="range"
              min="0.8"
              max="1.6"
              step="0.05"
              value={settings.speechRate}
              onChange={(e) =>
                updateAndPersistSettings((prev) => ({
                  ...prev,
                  speechRate: parseFloat(e.target.value),
                }))
              }
              className="w-full accent-red-600 cursor-pointer"
            />
            <div className="flex items-center justify-between gap-1 mt-1.5">
              {[
                { val: 1.0, label: '1.0x Normal' },
                { val: 1.2, label: '1.2x Brisk' },
                { val: 1.3, label: '1.3x Breaking' },
                { val: 1.45, label: '1.45x Fast' },
              ].map((p) => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() =>
                    updateAndPersistSettings(
                      (prev) => ({ ...prev, speechRate: p.val }),
                      { immediate: true }
                    )
                  }
                  className={`text-[10px] px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                    Math.abs(settings.speechRate - p.val) < 0.03
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Emotional Delivery Tone */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 mb-2">
              Emotional Delivery Tone
            </label>
            <select
              value={settings.emotionalStyle || 'emotional_breaking'}
              onChange={(e) =>
                updateAndPersistSettings(
                  (prev) => ({ ...prev, emotionalStyle: e.target.value as EmotionalNewsStyle }),
                  { immediate: true }
                )
              }
              className="w-full px-3.5 py-2.5 bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm font-medium focus:ring-2 focus:ring-red-500"
            >
              <option value="emotional_breaking">🔥 High-Impact Breaking News (Default)</option>
              <option value="dramatic_primetime">🎙️ Authoritative Prime-Time Analysis</option>
              <option value="urgent_investigative">🔍 Dramatic Investigative Pulse</option>
              <option value="speed_bulletin">⚡ Fast-Paced Speed Bulletin</option>
            </select>
            <p className="text-[11px] text-neutral-500 mt-1">
              Prime-time broadcast tone and dynamic news cadence.
            </p>
          </div>
        </div>

        {/* 5 Indian Voice Over Actors Selection Grid */}
        <div className="pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
            <div>
              <h4 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-red-600" />
                <span>Voice-Over Anchors</span>
              </h4>
              <p className="text-[11px] text-neutral-500">
                Select default voice anchor for broadcast narration. Click &quot;Test Voice&quot; to preview their authentic studio narration:
              </p>
            </div>
            <span className="text-[11px] font-semibold text-neutral-500">
              Active Anchor: <strong className="text-red-600 dark:text-red-400">
                {VOICE_ACTORS.find((a) => a.id === (settings.voiceActorId || 'ravi_shankar'))?.englishName || 'Ravi Shankar'}
              </strong>
            </span>
          </div>

          {voiceSampleError && (
            <div className="mb-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{voiceSampleError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {VOICE_ACTORS.map((actor) => {
              const isSelected = (settings.voiceActorId || 'ravi_shankar') === actor.id;
              const isPlaying = playingSampleActorId === actor.id;
              const isLoading = loadingSampleActorId === actor.id;

              return (
                <div
                  key={actor.id}
                  onClick={() =>
                    updateAndPersistSettings(
                      (prev) => ({
                        ...prev,
                        voiceActorId: actor.id,
                        voiceGender: actor.gender,
                      }),
                      { immediate: true }
                    )
                  }
                  className={`p-4 rounded-xl border transition-all cursor-pointer relative flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-red-600 bg-red-50/50 dark:bg-red-950/20 ring-1 ring-red-500'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="font-bold text-sm text-neutral-900 dark:text-white leading-tight">
                        {actor.englishName || actor.name}
                      </h5>
                      {isSelected && (
                        <span className="w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center text-xs shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug">
                      {actor.roleTitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTestVoiceSample(actor);
                    }}
                    className={`w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-60 ${
                      isPlaying
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Recording...</span>
                      </>
                    ) : isPlaying ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>Stop Voice</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Audition Voice</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* 3. Channel Logo & Watermark Studio */}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-100 dark:bg-blue-900/40 text-blue-600 rounded-xl">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">Channel Logo & Watermark Studio</h3>
              <p className="text-xs text-neutral-500">
                Precision 2-axis position sliders (Left to Right & Top to Bottom) for both Logo & Watermark with unified live preview.
              </p>
            </div>
          </div>

          {/* Tab Switcher */}
          <div className="inline-flex p-1 bg-neutral-100 dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setBrandingActiveTab('watermark')}
              className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                brandingActiveTab === 'watermark'
                  ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Watermark Text</span>
            </button>
            <button
              type="button"
              onClick={() => setBrandingActiveTab('logo')}
              className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer ${
                brandingActiveTab === 'logo'
                  ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Channel Logo</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Controls Column */}
          <div className="lg:col-span-6 space-y-5">
            {brandingActiveTab === 'watermark' ? (
              /* --- WATERMARK CONTROLS --- */
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Watermark Text (White Font)
                  </label>
                  <Input
                    type="text"
                    value={settings.watermark.text || ''}
                    onChange={(e) =>
                      updateAndPersistSettings((prev) => ({
                        ...prev,
                        watermark: { ...prev.watermark, text: e.target.value },
                      }))
                    }
                    placeholder="e.g. NEWS 24X7 or Channel Name"
                    className="font-semibold"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1">
                    Rendered in pure white with soft broadcast shadow for high visibility across video backgrounds.
                  </p>
                </div>

                {/* Quick Presets */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                      Quick Position Presets
                    </label>
                    <span className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">Click to snap</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { name: 'Center / Middle', x: 50, y: 50, recommended: true },
                      { name: 'Top Left', x: 8, y: 8 },
                      { name: 'Top Right', x: 88, y: 8 },
                      { name: 'Bottom Left', x: 8, y: 85 },
                      { name: 'Bottom Right', x: 88, y: 85 },
                      { name: 'Top Center', x: 50, y: 8 },
                    ].map((preset) => {
                      const isActive =
                        (settings.watermark.xPercent ?? 50) === preset.x &&
                        (settings.watermark.yPercent ?? 50) === preset.y;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            updateAndPersistSettings(
                              (prev) => ({
                                ...prev,
                                watermark: {
                                  ...prev.watermark,
                                  xPercent: preset.x,
                                  yPercent: preset.y,
                                },
                              }),
                              { immediate: true }
                            )
                          }
                          className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition cursor-pointer text-center ${
                            isActive
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold ring-1 ring-blue-500'
                              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {preset.name} {preset.recommended && '★'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Two Sliders: Left to Right & Top to Bottom */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700/60 space-y-4">
                  {/* Slider 1: Horizontal Position (Left to Right) */}
                  <div>
                    <div className="flex justify-between items-center text-xs font-semibold mb-1">
                      <span className="text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                        ↔ Horizontal Position (Left to Right)
                      </span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {settings.watermark.xPercent ?? 50}% {(settings.watermark.xPercent ?? 50) === 50 ? '(Center)' : (settings.watermark.xPercent ?? 50) < 50 ? '(Left)' : '(Right)'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.watermark.xPercent ?? 50}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: {
                            ...prev.watermark,
                            xPercent: parseInt(e.target.value, 10),
                          },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer h-2 bg-neutral-200 dark:bg-neutral-700 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                      <span>0% (Far Left)</span>
                      <span>50% (Middle)</span>
                      <span>100% (Far Right)</span>
                    </div>
                  </div>

                  {/* Slider 2: Vertical Position (Top to Bottom) */}
                  <div>
                    <div className="flex justify-between items-center text-xs font-semibold mb-1">
                      <span className="text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                        ↕ Vertical Position (Top to Bottom)
                      </span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {settings.watermark.yPercent ?? 50}% {(settings.watermark.yPercent ?? 50) === 50 ? '(Middle)' : (settings.watermark.yPercent ?? 50) < 50 ? '(Top)' : '(Bottom)'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.watermark.yPercent ?? 50}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: {
                            ...prev.watermark,
                            yPercent: parseInt(e.target.value, 10),
                          },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer h-2 bg-neutral-200 dark:bg-neutral-700 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                      <span>0% (Top)</span>
                      <span>50% (Middle)</span>
                      <span>100% (Bottom)</span>
                    </div>
                  </div>
                </div>

                {/* Text Size & Opacity */}
                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span>Font Size</span>
                      <span className="font-mono text-blue-600 dark:text-blue-400">
                        {settings.watermark.scalePercent || 18}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="35"
                      value={settings.watermark.scalePercent || 18}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: { ...prev.watermark, scalePercent: parseInt(e.target.value, 10) },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span>Text Opacity</span>
                      <span className="font-mono text-blue-600 dark:text-blue-400">
                        {settings.watermark.opacityPercent ?? 85}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      value={settings.watermark.opacityPercent ?? 85}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: { ...prev.watermark, opacityPercent: parseInt(e.target.value, 10) },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* --- LOGO CONTROLS (ANIMATED VIDEO BUG / GIF / 3D BROADCAST LOGO) --- */
              <div className="space-y-4">
                {/* Header: Title & Remove button */}
                <div className="flex justify-between items-center mb-1">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                      Channel Logo & TV Watermark Bug (Animated Logo)
                    </label>
                    <p className="text-[11px] text-neutral-500">
                      Supports Animated MP4/WebM video bug, Animated GIF, or transparent PNG with 3D effects
                    </p>
                  </div>
                  {(settings.watermark.logoDataUrl || settings.watermark.logoUrl || settings.watermark.logoVideoUrl) && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="text-[11px] text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Remove Logo</span>
                    </button>
                  )}
                </div>

                {/* Active Logo Status Card or Upload Area */}
                {(settings.watermark.logoDataUrl || settings.watermark.logoUrl || settings.watermark.logoVideoUrl) ? (
                  <div className="p-3.5 rounded-2xl bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-14 rounded-xl bg-neutral-900 border border-neutral-700 p-1.5 flex items-center justify-center shadow-inner overflow-hidden">
                          {settings.watermark.logoFormat === 'video' && settings.watermark.logoVideoUrl ? (
                            <video
                              src={settings.watermark.logoVideoUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="max-w-full max-h-full object-contain"
                            />
                          ) : (
                            <img
                              src={settings.watermark.logoDataUrl || settings.watermark.logoUrl}
                              alt="Channel Logo"
                              className={`max-w-full max-h-full object-contain ${
                                settings.watermark.logoAnimationType === '3d_spin'
                                  ? 'np-logo-anim-3d-spin'
                                  : settings.watermark.logoAnimationType === 'shimmer_shine'
                                  ? 'np-logo-anim-shimmer'
                                  : settings.watermark.logoAnimationType === 'pulse_glow'
                                  ? 'np-logo-anim-pulse'
                                  : ''
                              }`}
                            />
                          )}
                        </div>
                        <div>
                          <span className="text-xs font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>
                              {settings.watermark.logoFormat === 'video'
                                ? 'Animated MP4 Video Bug'
                                : settings.watermark.logoFormat === 'gif'
                                ? 'Animated GIF Logo'
                                : settings.watermark.logoAnimationType !== 'none'
                                ? '3D Broadcast Animated Logo'
                                : 'Transparent PNG Logo'}
                            </span>
                          </span>
                          <p className="text-[11px] text-neutral-500 font-mono mt-0.5">
                            {settings.watermark.logoFileName || 'channel_logo_broadcast'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-neutral-700 border border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-600 cursor-pointer shadow-xs transition flex items-center gap-1.5">
                          <Upload className="w-3.5 h-3.5 text-neutral-500" />
                          <span>Change</span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/*,image/gif,image/png,image/webp,image/svg+xml"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block p-5 border-2 border-dashed border-neutral-300 dark:border-neutral-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-2xl text-center cursor-pointer transition bg-neutral-50/50 dark:bg-neutral-900/50 group">
                      <Upload className="w-6 h-6 mx-auto mb-2 text-neutral-400 group-hover:text-blue-600 transition" />
                      <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 block">
                        Upload Channel Logo (Video / GIF / PNG)
                      </span>
                      <span className="text-[11px] text-neutral-500 block mt-0.5">
                        Supports Animated MP4/WebM TV Bug, Animated GIF, or transparent PNG/WebP
                      </span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/*,image/gif,image/png,image/webp,image/svg+xml"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {/* Instant ⚡ Generate Sample 3D Animated Logo Button */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>3D Animated News Logo Generator:</span>
                    </span>
                    <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                      Instantly generates a 3D rotating TV news emblem video bug with orbit rings and channel branding.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateSampleAnimatedLogo}
                    disabled={isGeneratingLogo}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-bold text-xs flex items-center gap-1.5 shadow-xs transition disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {isGeneratingLogo ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Generating 3D Logo...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>⚡ Generate Sample 3D Animated Logo</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Broadcast Animation Style Selector */}
                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700/60 space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>TV Broadcast Animation Effect:</span>
                    </label>
                    <span className="text-[10px] text-neutral-500 font-mono">
                      Active: {settings.watermark.logoAnimationType || '3d_spin'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: '3d_spin', label: '3D Emblem Spin', sub: 'TV9 / NTV Style' },
                      { id: 'shimmer_shine', label: 'Glossy Shimmer', sub: 'Lens Flare Sweep' },
                      { id: 'pulse_glow', label: 'Broadcast Pulse', sub: 'Beacon Flare' },
                      { id: 'none', label: 'Static Logo', sub: 'No Animation' },
                    ].map((effect) => {
                      const isActive = (settings.watermark.logoAnimationType || '3d_spin') === effect.id;
                      return (
                        <button
                          key={effect.id}
                          type="button"
                          onClick={() => {
                            updateAndPersistSettings(
                              (prev) => ({
                                ...prev,
                                watermark: {
                                  ...prev.watermark,
                                  logoAnimationType: effect.id as any,
                                  isAnimatedLogo:
                                    effect.id !== 'none' ||
                                    prev.watermark.logoFormat === 'video' ||
                                    prev.watermark.logoFormat === 'gif',
                                },
                              }),
                              { immediate: true }
                            );
                          }}
                          className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                            isActive
                              ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-200 ring-1 ring-blue-500 font-bold'
                              : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                          }`}
                        >
                          <div className="text-xs leading-tight">{effect.label}</div>
                          <div className="text-[10px] text-neutral-500 leading-tight mt-0.5">{effect.sub}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Presets for Logo */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                      Quick Position Presets
                    </label>
                    <span className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">Click to snap</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { name: 'Top Right', x: 88, y: 8, recommended: true },
                      { name: 'Top Left', x: 8, y: 8 },
                      { name: 'Center / Middle', x: 50, y: 50 },
                      { name: 'Bottom Right', x: 88, y: 85 },
                      { name: 'Bottom Left', x: 8, y: 85 },
                      { name: 'Top Center', x: 50, y: 8 },
                    ].map((preset) => {
                      const isActive =
                        (settings.watermark.logoXPercent ?? 88) === preset.x &&
                        (settings.watermark.logoYPercent ?? 8) === preset.y;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            updateAndPersistSettings(
                              (prev) => ({
                                ...prev,
                                watermark: {
                                  ...prev.watermark,
                                  logoXPercent: preset.x,
                                  logoYPercent: preset.y,
                                },
                              }),
                              { immediate: true }
                            )
                          }
                          className={`py-1.5 px-2 text-xs font-medium rounded-lg border transition cursor-pointer text-center ${
                            isActive
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 font-bold ring-1 ring-blue-500'
                              : 'border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {preset.name} {preset.recommended && '★'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Two Sliders for Logo: Left to Right & Top to Bottom */}
                <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/40 border border-neutral-200 dark:border-neutral-700/60 space-y-4">
                  {/* Slider 1: Horizontal Position (Left to Right) */}
                  <div>
                    <div className="flex justify-between items-center text-xs font-semibold mb-1">
                      <span className="text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                        ↔ Horizontal Position (Left to Right)
                      </span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {settings.watermark.logoXPercent ?? 88}% {(settings.watermark.logoXPercent ?? 88) === 50 ? '(Center)' : (settings.watermark.logoXPercent ?? 88) < 50 ? '(Left)' : '(Right)'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.watermark.logoXPercent ?? 88}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: {
                            ...prev.watermark,
                            logoXPercent: parseInt(e.target.value, 10),
                          },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer h-2 bg-neutral-200 dark:bg-neutral-700 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                      <span>0% (Far Left)</span>
                      <span>50% (Middle)</span>
                      <span>100% (Far Right)</span>
                    </div>
                  </div>

                  {/* Slider 2: Vertical Position (Top to Bottom) */}
                  <div>
                    <div className="flex justify-between items-center text-xs font-semibold mb-1">
                      <span className="text-neutral-700 dark:text-neutral-300 flex items-center gap-1">
                        ↕ Vertical Position (Top to Bottom)
                      </span>
                      <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                        {settings.watermark.logoYPercent ?? 8}% {(settings.watermark.logoYPercent ?? 8) === 50 ? '(Middle)' : (settings.watermark.logoYPercent ?? 8) < 50 ? '(Top)' : '(Bottom)'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={settings.watermark.logoYPercent ?? 8}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: {
                            ...prev.watermark,
                            logoYPercent: parseInt(e.target.value, 10),
                          },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer h-2 bg-neutral-200 dark:bg-neutral-700 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                      <span>0% (Top)</span>
                      <span>50% (Middle)</span>
                      <span>100% (Bottom)</span>
                    </div>
                  </div>
                </div>

                {/* Logo Size & Opacity */}
                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span>Logo Size</span>
                      <span className="font-mono text-blue-600 dark:text-blue-400">
                        {settings.watermark.logoScalePercent || 18}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="35"
                      value={settings.watermark.logoScalePercent || 18}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: { ...prev.watermark, logoScalePercent: parseInt(e.target.value, 10) },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span>Logo Opacity</span>
                      <span className="font-mono text-blue-600 dark:text-blue-400">
                        {settings.watermark.logoOpacityPercent ?? 90}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      value={settings.watermark.logoOpacityPercent ?? 90}
                      onChange={(e) =>
                        updateAndPersistSettings((prev) => ({
                          ...prev,
                          watermark: { ...prev.watermark, logoOpacityPercent: parseInt(e.target.value, 10) },
                        }))
                      }
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Unified 16:9 Frame Preview */}
          <div className="lg:col-span-6 space-y-2">
            <div className="flex justify-between items-center">
              <span className="block text-xs font-semibold uppercase tracking-wider text-neutral-500">
                Single Unified Live Preview (Logo + Watermark)
              </span>
              <span className="text-[11px] text-neutral-400 font-mono">16:9 Broadcast Aspect</span>
            </div>

            <div className="relative aspect-video bg-gradient-to-br from-neutral-950 via-neutral-900 to-neutral-950 rounded-2xl overflow-hidden border-2 border-neutral-700 shadow-2xl flex items-center justify-center select-none">
              {/* Subtle alignment grid & crosshairs */}
              <div className="absolute inset-0 pointer-events-none opacity-20">
                <div className="absolute top-1/2 left-0 right-0 border-t border-dashed border-neutral-400" />
                <div className="absolute left-1/2 top-0 bottom-0 border-l border-dashed border-neutral-400" />
              </div>

              <span className="text-neutral-600 text-xs font-semibold tracking-wider uppercase pointer-events-none">
                Main Video Footage Area
              </span>

              {/* Watermark Layer (Text) */}
              <div
                className="absolute pointer-events-none transition-all duration-75 text-center"
                style={{
                  left: `${settings.watermark.xPercent ?? 50}%`,
                  top: `${settings.watermark.yPercent ?? 50}%`,
                  transform: 'translate(-50%, -50%)',
                  opacity: (settings.watermark.opacityPercent ?? 85) / 100,
                  maxWidth: '85%',
                }}
              >
                <div
                  className="font-black tracking-wider text-white uppercase"
                  style={{
                    fontSize: `calc(10px + ${(settings.watermark.scalePercent || 18) * 0.7}px)`,
                    textShadow: '0 2px 6px rgba(0,0,0,0.9), 0 0 12px rgba(0,0,0,0.7)',
                    letterSpacing: '0.08em',
                  }}
                >
                  {settings.watermark.text || 'NEWS 24X7'}
                </div>
              </div>

              {/* Channel Logo Layer */}
              {(settings.watermark.logoVideoUrl || settings.watermark.logoDataUrl || settings.watermark.logoUrl) ? (
                <div
                  className="absolute pointer-events-none transition-all duration-75"
                  style={{
                    left: `${settings.watermark.logoXPercent ?? 88}%`,
                    top: `${settings.watermark.logoYPercent ?? 8}%`,
                    transform: 'translate(-50%, -50%)',
                    opacity: (settings.watermark.logoOpacityPercent ?? 90) / 100,
                    width: `${(settings.watermark.logoScalePercent || 18) * 1.5}%`,
                    maxWidth: '120px',
                  }}
                >
                  {settings.watermark.logoFormat === 'video' && settings.watermark.logoVideoUrl ? (
                    <video
                      src={settings.watermark.logoVideoUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-auto drop-shadow-xl object-contain"
                    />
                  ) : (
                    <img
                      src={settings.watermark.logoDataUrl || settings.watermark.logoUrl}
                      alt="Logo Preview"
                      className={`w-full h-auto drop-shadow-xl object-contain ${
                        settings.watermark.logoAnimationType === '3d_spin'
                          ? 'np-logo-anim-3d-spin'
                          : settings.watermark.logoAnimationType === 'shimmer_shine'
                          ? 'np-logo-anim-shimmer'
                          : settings.watermark.logoAnimationType === 'pulse_glow'
                          ? 'np-logo-anim-pulse'
                          : ''
                      }`}
                    />
                  )}
                </div>
              ) : (
                <div
                  className="absolute pointer-events-none border border-dashed border-neutral-600/60 rounded px-1.5 py-0.5 text-neutral-500 text-[10px]"
                  style={{
                    left: `${settings.watermark.logoXPercent ?? 88}%`,
                    top: `${settings.watermark.logoYPercent ?? 8}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                >
                  Logo Position
                </div>
              )}

              {/* Bottom 2-Tier Lower-Third Preview (10s Sponsor Banner / 20s Headlines repeating 30s cycle) */}
              <div className="absolute bottom-0 inset-x-0 pointer-events-none">
                <div className="bg-red-700/95 text-white text-[9px] font-bold py-0.5 px-3 flex items-center gap-2 border-t border-yellow-400/70">
                  <span className="px-1.5 py-0.5 rounded bg-white text-red-700 text-[8px] font-extrabold tracking-wider">
                    BREAKING NEWS
                  </span>
                  <span className="truncate">LIVE STUDIO FEED · 24X7 BROADCAST TICKER</span>
                </div>
                {settings.lowerThirdBannerUrl && lowerThirdCycleSec < 10 ? (
                  <div className="relative h-8 w-full bg-black overflow-hidden">
                    <img
                      src={settings.lowerThirdBannerUrl}
                      alt="Lower-Third Sponsor Banner"
                      className="w-full h-full object-fill"
                    />
                    <span className="absolute right-1.5 top-1 px-1.5 py-0.5 rounded bg-black/75 text-amber-300 text-[8px] font-bold tabular-nums">
                      Banner {10 - lowerThirdCycleSec}s
                    </span>
                  </div>
                ) : (
                  <div className="h-8 bg-blue-900/95 text-white text-[10px] font-bold px-3 flex items-center justify-between gap-2 border-t border-yellow-400/80">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-blue-950 text-[8px] font-extrabold tracking-wider shrink-0">
                        HEADLINES
                      </span>
                      <span className="truncate">TOP STORIES · NATIONAL &amp; REGIONAL UPDATES</span>
                    </div>
                    {settings.lowerThirdBannerUrl && (
                      <span className="text-[8px] text-sky-200 font-semibold tabular-nums shrink-0">
                        News {30 - lowerThirdCycleSec}s
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Position coordinate summary pills */}
            <div className="flex items-center justify-between text-[11px] text-neutral-500 bg-neutral-100 dark:bg-neutral-800/60 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                <strong>Watermark:</strong> X: {settings.watermark.xPercent ?? 50}%, Y: {settings.watermark.yPercent ?? 50}%
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <strong>Logo:</strong> X: {settings.watermark.logoXPercent ?? 88}%, Y: {settings.watermark.logoYPercent ?? 8}%
              </span>
            </div>
          </div>
        </div>
      </Card>



      {/* 5. Intro & Outro Video Clips */}
      <Card className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 rounded-xl">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">Channel Intro & Outro Video Clips</h3>
            <p className="text-xs text-neutral-500">
              The video engine prepends your Intro clip at the opening, and appends the Outro clip at the conclusion of every broadcast package.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Intro Clip Upload */}
          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/20">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Play className="w-4 h-4 text-emerald-600" /> Intro Clip (Opening 3–5s)
              </span>
              {settings.introVideoUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    const prevPath = settingsRef.current.introVideoStoragePath;
                    await Promise.all([
                      deleteMediaBlob('youtube_intro_video_blob'),
                      YouTubeService.deleteBrandingAssetFromCloud(prevPath),
                    ]);
                    setIntroFileName('');
                    updateAndPersistSettings(
                      (prev) => ({
                        ...prev,
                        introVideoUrl: undefined,
                        introVideoFileName: undefined,
                        introVideoStoragePath: undefined,
                      }),
                      { immediate: true }
                    );
                  }}
                  className="text-xs text-red-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            {settings.introVideoUrl ? (
              <video src={settings.introVideoUrl} controls className="w-full aspect-video rounded-lg bg-black" />
            ) : (
              <label className="aspect-video rounded-lg border-2 border-dashed border-neutral-300 dark:border-neutral-700 flex flex-col items-center justify-center cursor-pointer hover:border-emerald-500 p-4 transition">
                <Upload className="w-8 h-8 text-neutral-400 mb-2" />
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Upload Channel Intro (MP4)
                </span>
                <span className="text-[10px] text-neutral-400 mt-1">Recommended: 1080p, 3–5 seconds</span>
                <input type="file" accept="video/mp4,video/webm" onChange={handleIntroUpload} className="hidden" />
              </label>
            )}
            {introFileName && <p className="text-[11px] text-neutral-500 mt-2 font-mono truncate">{introFileName}</p>}
          </div>

          {/* Outro Clip Upload */}
          <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/20">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <Play className="w-4 h-4 text-emerald-600" /> Outro Clip (Closing / Call-to-Action)
              </span>
              {settings.outroVideoUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    const prevPath = settingsRef.current.outroVideoStoragePath;
                    await Promise.all([
                      deleteMediaBlob('youtube_outro_video_blob'),
                      YouTubeService.deleteBrandingAssetFromCloud(prevPath),
                    ]);
                    setOutroFileName('');
                    updateAndPersistSettings(
                      (prev) => ({
                        ...prev,
                        outroVideoUrl: undefined,
                        outroVideoFileName: undefined,
                        outroVideoStoragePath: undefined,
                      }),
                      { immediate: true }
                    );
                  }}
                  className="text-xs text-red-600 hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>

            {settings.outroVideoUrl ? (
              <video src={settings.outroVideoUrl} controls className="w-full aspect-video rounded-lg bg-black" />
            ) : (
              <label className="aspect-video rounded-lg border-2 border-dashed border-neutral-300 dark:border-neutral-700 flex flex-col items-center justify-center cursor-pointer hover:border-emerald-500 p-4 transition">
                <Upload className="w-8 h-8 text-neutral-400 mb-2" />
                <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Upload Channel Outro (MP4)
                </span>
                <span className="text-[10px] text-neutral-400 mt-1">Recommended: 1080p, 4–8 seconds</span>
                <input type="file" accept="video/mp4,video/webm" onChange={handleOutroUpload} className="hidden" />
              </label>
            )}
            {outroFileName && <p className="text-[11px] text-neutral-500 mt-2 font-mono truncate">{outroFileName}</p>}
          </div>
        </div>

        {/* Optional Lower-Third Sponsor Banner Ad */}
        <div className="mt-4 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/20">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
            <div>
              <span className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-amber-600" /> Lower-Third Sponsor Banner Ad (Optional)
              </span>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                Recommended Size: <strong>1920 × 148 px</strong> (16:9 Horizontal) or <strong>1080 × 148 px</strong> (9:16 Vertical). Any uploaded image size automatically stretches to fit 1920 × 148 px without changing the lower-third bar height.
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 font-medium">
                Schedule: Displays Banner Ad for 10 seconds, then Headlines for 20 seconds (30s repeating cycle). If left empty, Headlines run continuously.
              </p>
            </div>
            {settings.lowerThirdBannerUrl && (
              <button
                type="button"
                onClick={async () => {
                  const prevPath = settingsRef.current.lowerThirdBannerStoragePath;
                  await Promise.all([
                    deleteMediaBlob('youtube_lower_third_banner_blob'),
                    YouTubeService.deleteBrandingAssetFromCloud(prevPath),
                  ]);
                  setLowerThirdBannerFileName('');
                  updateAndPersistSettings(
                    (prev) => ({
                      ...prev,
                      lowerThirdBannerUrl: undefined,
                      lowerThirdBannerFileName: undefined,
                      lowerThirdBannerStoragePath: undefined,
                    }),
                    { immediate: true }
                  );
                }}
                className="text-xs text-red-600 hover:underline cursor-pointer font-semibold"
              >
                Remove Banner
              </button>
            )}
          </div>

          {settings.lowerThirdBannerUrl ? (
            <div className="space-y-1.5">
              <div className="w-full max-w-3xl h-[62px] rounded-lg overflow-hidden border border-neutral-300 dark:border-neutral-700 bg-black">
                <img
                  src={settings.lowerThirdBannerUrl}
                  alt="Lower-Third Sponsor Banner Preview"
                  className="w-full h-full object-fill"
                />
              </div>
              {lowerThirdBannerFileName && (
                <p className="text-[11px] text-neutral-500 font-mono truncate">{lowerThirdBannerFileName}</p>
              )}
            </div>
          ) : (
            <label className="h-24 rounded-lg border-2 border-dashed border-neutral-300 dark:border-neutral-700 flex flex-col items-center justify-center cursor-pointer hover:border-amber-500 p-3 transition">
              <Upload className="w-6 h-6 text-neutral-400 mb-1" />
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Upload Lower-Third Banner Ad (PNG, JPG, WEBP)
              </span>
              <span className="text-[10px] text-neutral-400 mt-0.5">
                Target Slot: 1920 × 148 px (auto-fits any uploaded size)
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleLowerThirdBannerUpload}
                className="hidden"
              />
            </label>
          )}
        </div>
      </Card>

      {/* Save Button Bar */}
      <div className="flex flex-col sm:flex-row sm:justify-end items-stretch sm:items-center gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
        {uploadingAsset && (
          <span className="text-xs font-semibold text-blue-600 flex items-center gap-1.5">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> Syncing branding asset to cloud storage...
          </span>
        )}
        {uploadError && (
          <span className="text-xs font-semibold text-red-600 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {uploadError}
          </span>
        )}
        {saveSuccess && (
          <span className="text-sm font-semibold text-emerald-600 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> YouTube Branding Settings Successfully Saved!
          </span>
        )}
        <Button onClick={handleSave} disabled={isSaving || Boolean(uploadingAsset)} className="w-full sm:w-auto bg-red-600 hover:bg-red-700 text-white font-bold px-8 cursor-pointer">
          {isSaving ? 'Saving...' : 'Save YouTube Channel Settings'}
        </Button>
      </div>
    </div>
  );
};
