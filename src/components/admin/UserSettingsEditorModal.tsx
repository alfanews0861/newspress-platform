/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Assisted User Settings Editor Modal
 * Allows authorized Platform Admins and Office Support Team staff to view and configure
 * a user's Profile, Organization, Newspaper Brand, Delivery Channels, and Broadcast Studio
 * preferences on their behalf with immutable audit logging.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  User as UserIcon,
  Building2,
  Newspaper,
  Send,
  Tv,
  History,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Upload,
  Image as ImageIcon,
  Video,
  Type,
  Sparkles,
  Play,
} from 'lucide-react';
import {
  UserSettingsAssistService,
  createBlankPublication,
  type AssistActorInfo,
  type EditableOrganizationSettings,
  type EditableProfileSettings,
  type EditablePublicationRecord,
  type PublicationMediaAssetKey,
  type UserSettingsBundle,
} from '../../services/userSettingsAssistService';
import {
  normalizeIndianPhoneClient,
  normalizeTelegramHandleClient,
} from '../../services/editionDeliveryService';
import {
  VOICE_ACTORS,
  type EmotionalNewsStyle,
  type SupportedIndianLanguage,
  type YouTubeChannelBrandingSettings,
} from '../../types/youtube';
import type { EditionDeliverySettings, TelegramTargetConfig } from '../../types/editionDelivery';

export interface AssistedTargetUser {
  uid: string;
  tenantId?: string;
  email?: string;
  displayName?: string;
}

interface UserSettingsEditorModalProps {
  isOpen: boolean;
  targetUser: AssistedTargetUser | null;
  actor: AssistActorInfo;
  onClose: () => void;
  onSaved?: (sectionLabel: string, targetUid: string) => void;
}

type EditorTab = 'profile' | 'organization' | 'publication' | 'delivery' | 'broadcast' | 'history';

const LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
  { code: 'ta', label: 'Tamil' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'or', label: 'Odia' },
  { code: 'mixed', label: 'Bilingual / Mixed' },
];

const BROADCAST_LANGUAGES: Array<{ code: SupportedIndianLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
  { code: 'ta', label: 'Tamil' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'pa', label: 'Punjabi' },
  { code: 'or', label: 'Odia' },
];

const PAPER_SIZES = [
  { id: 'broadsheet', label: 'Broadsheet (8-col standard)' },
  { id: 'tabloid', label: 'Tabloid (5-col compact)' },
  { id: 'berliner', label: 'Berliner (6-col)' },
  { id: 'a3', label: 'A3 Compact' },
  { id: 'a4', label: 'A4 Digital / Print' },
];

const FREQUENCIES = [
  { id: 'daily', label: 'Daily Morning' },
  { id: 'evening', label: 'Evening Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'biweekly', label: 'Fortnightly' },
  { id: 'monthly', label: 'Monthly' },
];

const TIMEZONES = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
  'UTC',
];

const inputClass =
  'w-full h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-xs text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:ring-1 focus:ring-[#1a73e8] focus:border-[#1a73e8]';

const labelClass = 'block text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1';

const fmtDateTime = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const UserSettingsEditorModal: React.FC<UserSettingsEditorModalProps> = ({
  isOpen,
  targetUser,
  actor,
  onClose,
  onSaved,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('profile');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [auditReason, setAuditReason] = useState('Assisted setup requested by user');

  const [bundle, setBundle] = useState<UserSettingsBundle | null>(null);
  const [profile, setProfile] = useState<EditableProfileSettings | null>(null);
  const [org, setOrg] = useState<EditableOrganizationSettings | null>(null);
  const [publications, setPublications] = useState<EditablePublicationRecord[]>([]);
  const [selectedPubId, setSelectedPubId] = useState<string>('');
  const [editionsInput, setEditionsInput] = useState<string>('Main Edition');
  const [delivery, setDelivery] = useState<EditionDeliverySettings | null>(null);
  const [broadcast, setBroadcast] = useState<YouTubeChannelBrandingSettings | null>(null);
  const [tagsInput, setTagsInput] = useState<string>('');

  // Telegram quick-add state
  const [newTgLabel, setNewTgLabel] = useState('');
  const [newTgChatId, setNewTgChatId] = useState('');
  const [newTgType, setNewTgType] = useState<'channel' | 'group'>('channel');

  // Media upload & preview state
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [pubMediaDirty, setPubMediaDirty] = useState(false);
  const [broadcastMediaDirty, setBroadcastMediaDirty] = useState(false);
  const [broadcastOverlayTab, setBroadcastOverlayTab] = useState<'logo' | 'watermark'>('logo');
  const [pendingPubDeletes, setPendingPubDeletes] = useState<string[]>([]);
  const [pendingBroadcastDeletes, setPendingBroadcastDeletes] = useState<string[]>([]);
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [broadcastLogoUrlInput, setBroadcastLogoUrlInput] = useState('');
  const [introUrlInput, setIntroUrlInput] = useState('');
  const [outroUrlInput, setOutroUrlInput] = useState('');
  const [lowerThirdUrlInput, setLowerThirdUrlInput] = useState('');

  const loadBundle = useCallback(async () => {
    if (!isOpen || !targetUser?.uid) return;
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const loaded = await UserSettingsAssistService.loadUserSettingsBundle({
        uid: targetUser.uid,
        tenantId: targetUser.tenantId,
        email: targetUser.email,
        displayName: targetUser.displayName,
      });
      setBundle(loaded);
      setProfile(loaded.profile);
      setOrg(loaded.organization);
      setPublications(loaded.publications);
      const firstPub = loaded.publications[0];
      setSelectedPubId(firstPub?.pubId || '');
      setEditionsInput((firstPub?.editionsList || ['Main Edition']).join(', '));
      setLogoUrlInput(firstPub?.masthead.logoUrl || '');
      setBannerUrlInput(firstPub?.masthead.bannerImageUrl || '');
      setDelivery(loaded.delivery);
      setBroadcast(loaded.broadcast);
      setTagsInput((loaded.broadcast.defaultTags || []).join(', '));
      setBroadcastLogoUrlInput(
        loaded.broadcast.watermark.logoVideoUrl || loaded.broadcast.watermark.logoUrl || ''
      );
      setIntroUrlInput(loaded.broadcast.introVideoUrl || '');
      setOutroUrlInput(loaded.broadcast.outroVideoUrl || '');
      setLowerThirdUrlInput(loaded.broadcast.lowerThirdBannerUrl || '');
      setPubMediaDirty(false);
      setBroadcastMediaDirty(false);
      setPendingPubDeletes([]);
      setPendingBroadcastDeletes([]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load user settings.');
    } finally {
      setLoading(false);
    }
  }, [isOpen, targetUser?.uid, targetUser?.tenantId, targetUser?.email, targetUser?.displayName]);

  useEffect(() => {
    if (isOpen && targetUser?.uid) {
      setActiveTab('profile');
      setAuditReason('Assisted setup requested by user');
      void loadBundle();
    }
  }, [isOpen, targetUser?.uid, loadBundle]);

  if (!isOpen || !targetUser) return null;

  const selectedPublication =
    publications.find((p) => p.pubId === selectedPubId) || publications[0] || null;

  const updateSelectedPublication = (
    updater: (prev: EditablePublicationRecord) => EditablePublicationRecord
  ) => {
    if (!selectedPublication) return;
    setPublications((prev) =>
      prev.map((p) => (p.pubId === selectedPublication.pubId ? updater(p) : p))
    );
  };

  const handleSelectPublication = (pub: EditablePublicationRecord) => {
    setSelectedPubId(pub.pubId);
    setEditionsInput((pub.editionsList || ['Main Edition']).join(', '));
    setLogoUrlInput(pub.masthead.logoUrl || '');
    setBannerUrlInput(pub.masthead.bannerImageUrl || '');
    setPubMediaDirty(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleAddPublication = () => {
    if (!bundle) return;
    const blank = createBlankPublication(bundle.uid, bundle.tenantId);
    setPublications((prev) => [...prev, blank]);
    setSelectedPubId(blank.pubId);
    setEditionsInput('Main Edition');
    setLogoUrlInput('');
    setBannerUrlInput('');
    setPubMediaDirty(false);
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const handlePublicationMediaUpload = async (
    assetKey: PublicationMediaAssetKey,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !bundle || !selectedPublication) return;

    setUploadingKey(`pub_${assetKey}`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const uploaded = await UserSettingsAssistService.uploadUserPublicationAsset({
        targetUid: bundle.uid,
        brandId: selectedPublication.brandId,
        blob: file,
        assetKey,
      });

      const oldPath =
        assetKey === 'masthead_logo'
          ? selectedPublication.masthead.logoStoragePath
          : assetKey === 'masthead_banner'
          ? selectedPublication.masthead.bannerStoragePath
          : assetKey === 'left_ear_ad'
          ? selectedPublication.masthead.leftEarAd?.storagePath
          : selectedPublication.masthead.rightEarAd?.storagePath;
      if (oldPath && oldPath !== uploaded.storagePath) {
        setPendingPubDeletes((prev) => [...prev, oldPath]);
      }

      updateSelectedPublication((p) => {
        if (assetKey === 'masthead_logo') {
          setLogoUrlInput(uploaded.url);
          return {
            ...p,
            masthead: {
              ...p.masthead,
              logoUrl: uploaded.url,
              logoStoragePath: uploaded.storagePath,
              showLogo: true,
            },
          };
        }
        if (assetKey === 'masthead_banner') {
          setBannerUrlInput(uploaded.url);
          return {
            ...p,
            masthead: {
              ...p.masthead,
              bannerImageUrl: uploaded.url,
              bannerStoragePath: uploaded.storagePath,
              showLogo: true,
            },
          };
        }
        if (assetKey === 'left_ear_ad') {
          return {
            ...p,
            masthead: {
              ...p.masthead,
              leftEarAd: {
                ...(p.masthead.leftEarAd || {}),
                imageUrl: uploaded.url,
                storagePath: uploaded.storagePath,
              },
            },
          };
        }
        return {
          ...p,
          masthead: {
            ...p.masthead,
            rightEarAd: {
              ...(p.masthead.rightEarAd || {}),
              imageUrl: uploaded.url,
              storagePath: uploaded.storagePath,
            },
          },
        };
      });
      setPubMediaDirty(true);
      setSuccessMsg('Media uploaded. Click "Save Publication" to apply changes.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload publication media.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleRemovePublicationMedia = (assetKey: PublicationMediaAssetKey) => {
    if (!selectedPublication) return;
    const oldPath =
      assetKey === 'masthead_logo'
        ? selectedPublication.masthead.logoStoragePath
        : assetKey === 'masthead_banner'
        ? selectedPublication.masthead.bannerStoragePath
        : assetKey === 'left_ear_ad'
        ? selectedPublication.masthead.leftEarAd?.storagePath
        : selectedPublication.masthead.rightEarAd?.storagePath;
    if (oldPath) {
      setPendingPubDeletes((prev) => [...prev, oldPath]);
    }
    updateSelectedPublication((p) => {
      if (assetKey === 'masthead_logo') {
        setLogoUrlInput('');
        return { ...p, masthead: { ...p.masthead, logoUrl: '', logoStoragePath: '' } };
      }
      if (assetKey === 'masthead_banner') {
        setBannerUrlInput('');
        return {
          ...p,
          masthead: { ...p.masthead, bannerImageUrl: '', bannerStoragePath: '' },
        };
      }
      if (assetKey === 'left_ear_ad') {
        return {
          ...p,
          masthead: {
            ...p.masthead,
            leftEarAd: { ...(p.masthead.leftEarAd || {}), imageUrl: '', storagePath: '' },
          },
        };
      }
      return {
        ...p,
        masthead: {
          ...p.masthead,
          rightEarAd: { ...(p.masthead.rightEarAd || {}), imageUrl: '', storagePath: '' },
        },
      };
    });
    setPubMediaDirty(true);
  };

  const handleBroadcastLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !bundle || !broadcast) return;

    const isVideo =
      file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
    const isGif = file.type.includes('gif') || /\.gif$/i.test(file.name);
    const assetKey = isVideo ? 'logo_video' : 'logo_image';

    setUploadingKey('yt_logo');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const uploaded = await UserSettingsAssistService.uploadUserBroadcastAsset({
        targetUid: bundle.uid,
        blob: file,
        assetKey,
      });
      const oldPath = broadcast.watermark.logoStoragePath;
      if (oldPath && oldPath !== uploaded.storagePath) {
        setPendingBroadcastDeletes((prev) => [...prev, oldPath]);
      }
      setBroadcastLogoUrlInput(uploaded.url);
      setBroadcast({
        ...broadcast,
        watermark: {
          ...broadcast.watermark,
          logoUrl: isVideo ? undefined : uploaded.url,
          logoVideoUrl: isVideo ? uploaded.url : undefined,
          logoDataUrl: undefined,
          logoVideoBlob: undefined,
          logoStoragePath: uploaded.storagePath,
          logoFileName: uploaded.fileName,
          logoFormat: isVideo ? 'video' : isGif ? 'gif' : 'image',
          isAnimatedLogo:
            isVideo || isGif || broadcast.watermark.logoAnimationType !== 'none',
          logoPlacement: broadcast.watermark.logoPlacement || 'top-right',
          logoScalePercent: broadcast.watermark.logoScalePercent || 18,
          logoOpacityPercent: broadcast.watermark.logoOpacityPercent ?? 90,
          logoXPercent: broadcast.watermark.logoXPercent ?? 88,
          logoYPercent: broadcast.watermark.logoYPercent ?? 8,
        },
      });
      setBroadcastMediaDirty(true);
      setSuccessMsg('Channel logo uploaded. Click "Save Broadcast Settings" to apply changes.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload channel logo.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleBroadcastClipUpload = async (
    assetKey: 'intro_video' | 'outro_video' | 'lower_third_banner',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !bundle || !broadcast) return;

    setUploadingKey(`yt_${assetKey}`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const uploaded = await UserSettingsAssistService.uploadUserBroadcastAsset({
        targetUid: bundle.uid,
        blob: file,
        assetKey,
      });

      const oldPath =
        assetKey === 'intro_video'
          ? broadcast.introVideoStoragePath
          : assetKey === 'outro_video'
          ? broadcast.outroVideoStoragePath
          : broadcast.lowerThirdBannerStoragePath;
      if (oldPath && oldPath !== uploaded.storagePath) {
        setPendingBroadcastDeletes((prev) => [...prev, oldPath]);
      }

      if (assetKey === 'intro_video') {
        setIntroUrlInput(uploaded.url);
        setBroadcast({
          ...broadcast,
          introVideoUrl: uploaded.url,
          introVideoFileName: uploaded.fileName,
          introVideoStoragePath: uploaded.storagePath,
        });
      } else if (assetKey === 'outro_video') {
        setOutroUrlInput(uploaded.url);
        setBroadcast({
          ...broadcast,
          outroVideoUrl: uploaded.url,
          outroVideoFileName: uploaded.fileName,
          outroVideoStoragePath: uploaded.storagePath,
        });
      } else {
        setLowerThirdUrlInput(uploaded.url);
        setBroadcast({
          ...broadcast,
          lowerThirdBannerUrl: uploaded.url,
          lowerThirdBannerFileName: uploaded.fileName,
          lowerThirdBannerStoragePath: uploaded.storagePath,
        });
      }
      setBroadcastMediaDirty(true);
      setSuccessMsg('Broadcast media uploaded. Click "Save Broadcast Settings" to apply changes.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to upload broadcast media.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleRemoveBroadcastMedia = (
    assetKey: 'logo' | 'intro_video' | 'outro_video' | 'lower_third_banner'
  ) => {
    if (!broadcast) return;
    if (assetKey === 'logo') {
      if (broadcast.watermark.logoStoragePath) {
        setPendingBroadcastDeletes((prev) => [...prev, broadcast.watermark.logoStoragePath!]);
      }
      setBroadcastLogoUrlInput('');
      setBroadcast({
        ...broadcast,
        watermark: {
          ...broadcast.watermark,
          logoUrl: undefined,
          logoVideoUrl: undefined,
          logoDataUrl: undefined,
          logoVideoBlob: undefined,
          logoStoragePath: undefined,
          logoFileName: undefined,
          isAnimatedLogo: false,
          logoFormat: 'image',
        },
      });
    } else if (assetKey === 'intro_video') {
      if (broadcast.introVideoStoragePath) {
        setPendingBroadcastDeletes((prev) => [...prev, broadcast.introVideoStoragePath!]);
      }
      setIntroUrlInput('');
      setBroadcast({
        ...broadcast,
        introVideoUrl: undefined,
        introVideoFileName: undefined,
        introVideoStoragePath: undefined,
      });
    } else if (assetKey === 'outro_video') {
      if (broadcast.outroVideoStoragePath) {
        setPendingBroadcastDeletes((prev) => [...prev, broadcast.outroVideoStoragePath!]);
      }
      setOutroUrlInput('');
      setBroadcast({
        ...broadcast,
        outroVideoUrl: undefined,
        outroVideoFileName: undefined,
        outroVideoStoragePath: undefined,
      });
    } else {
      if (broadcast.lowerThirdBannerStoragePath) {
        setPendingBroadcastDeletes((prev) => [...prev, broadcast.lowerThirdBannerStoragePath!]);
      }
      setLowerThirdUrlInput('');
      setBroadcast({
        ...broadcast,
        lowerThirdBannerUrl: undefined,
        lowerThirdBannerFileName: undefined,
        lowerThirdBannerStoragePath: undefined,
      });
    }
    setBroadcastMediaDirty(true);
  };

  const notifySaved = async (sectionLabel: string) => {
    setSuccessMsg(`${sectionLabel} saved and logged for ${bundle?.email || targetUser.uid}.`);
    onSaved?.(sectionLabel, targetUser.uid);
    // Refresh audit trail silently
    try {
      const refreshed = await UserSettingsAssistService.loadUserSettingsBundle({
        uid: targetUser.uid,
        tenantId: bundle?.tenantId || targetUser.tenantId,
        email: bundle?.email || targetUser.email,
        displayName: profile?.displayName || targetUser.displayName,
      });
      setBundle((prev) =>
        prev ? { ...prev, auditHistory: refreshed.auditHistory } : refreshed
      );
    } catch {
      // Non-fatal
    }
  };

  const handleSaveProfile = async () => {
    if (!bundle || !profile) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await UserSettingsAssistService.saveUserProfileSettings({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        tenantId: bundle.tenantId,
        profile,
        actor,
        reason: auditReason,
      });
      await notifySaved('Profile & Contact settings');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save profile settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOrganization = async () => {
    if (!bundle || !org) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await UserSettingsAssistService.saveUserOrganizationSettings({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        organization: org,
        actor,
        reason: auditReason,
      });
      await notifySaved('Organization settings');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save organization settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePublication = async () => {
    if (!bundle || !selectedPublication) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const parsedEditions = editionsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const saved = await UserSettingsAssistService.saveUserPublicationSettings({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        publication: {
          ...selectedPublication,
          editionsList: parsedEditions.length > 0 ? parsedEditions : ['Main Edition'],
        },
        actor,
        reason: auditReason,
      });
      if (pendingPubDeletes.length > 0) {
        const toDelete = Array.from(new Set(pendingPubDeletes)).filter(
          (p) =>
            p !== saved.masthead.logoStoragePath &&
            p !== saved.masthead.bannerStoragePath &&
            p !== saved.masthead.leftEarAd?.storagePath &&
            p !== saved.masthead.rightEarAd?.storagePath
        );
        await Promise.allSettled(
          toDelete.map((p) =>
            UserSettingsAssistService.deleteUserMediaAsset(bundle.uid, p, 'publication_branding')
          )
        );
        setPendingPubDeletes([]);
      }
      setPubMediaDirty(false);
      setPublications((prev) => prev.map((p) => (p.pubId === saved.pubId ? saved : p)));
      await notifySaved(`Publication "${saved.brandName}"`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save publication settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePublication = async (pub: EditablePublicationRecord) => {
    if (!bundle) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await UserSettingsAssistService.deleteUserPublication({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        tenantId: bundle.tenantId,
        pubId: pub.pubId,
        brandName: pub.brandName || 'Untitled Publication',
        actor,
        reason: auditReason,
      });
      const remaining = publications.filter((p) => p.pubId !== pub.pubId);
      setPublications(remaining);
      const nextPub = remaining[0];
      setSelectedPubId(nextPub?.pubId || '');
      setEditionsInput((nextPub?.editionsList || ['Main Edition']).join(', '));
      await notifySaved(`Removed publication "${pub.brandName || 'Untitled'}"`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to remove publication.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTelegramTarget = () => {
    if (!delivery) return;
    const chatId = normalizeTelegramHandleClient(newTgChatId);
    if (!chatId) {
      setErrorMsg('Enter a valid Telegram @channel handle, t.me link, or numeric chat ID.');
      return;
    }
    if (delivery.telegram.targets.length >= 15) {
      setErrorMsg('A maximum of 15 Telegram targets can be configured per account.');
      return;
    }
    const target: TelegramTargetConfig = {
      id: `tg_${Date.now()}`,
      label: newTgLabel.trim() || chatId,
      chatId,
      type: newTgType,
    };
    setDelivery({
      ...delivery,
      telegram: {
        ...delivery.telegram,
        targets: [...delivery.telegram.targets, target],
      },
    });
    setNewTgLabel('');
    setNewTgChatId('');
    setErrorMsg(null);
  };

  const handleRemoveTelegramTarget = (id: string) => {
    if (!delivery) return;
    setDelivery({
      ...delivery,
      telegram: {
        ...delivery.telegram,
        targets: delivery.telegram.targets.filter((t) => t.id !== id),
      },
    });
  };

  const handleSaveDelivery = async () => {
    if (!bundle || !delivery) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const saved = await UserSettingsAssistService.saveUserDeliverySettings({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        tenantId: bundle.tenantId,
        delivery,
        actor,
        reason: auditReason,
      });
      setDelivery(saved);
      await notifySaved('Delivery channel settings');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save delivery settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBroadcast = async () => {
    if (!bundle || !broadcast) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const updatedBroadcast: YouTubeChannelBrandingSettings = {
        ...broadcast,
        defaultTags: parsedTags,
      };
      await UserSettingsAssistService.saveUserBroadcastSettings({
        targetUid: bundle.uid,
        targetEmail: bundle.email,
        tenantId: bundle.tenantId,
        broadcast: updatedBroadcast,
        actor,
        reason: auditReason,
      });
      if (pendingBroadcastDeletes.length > 0) {
        const toDelete = Array.from(new Set(pendingBroadcastDeletes)).filter(
          (p) =>
            p !== updatedBroadcast.watermark.logoStoragePath &&
            p !== updatedBroadcast.introVideoStoragePath &&
            p !== updatedBroadcast.outroVideoStoragePath &&
            p !== updatedBroadcast.lowerThirdBannerStoragePath
        );
        await Promise.allSettled(
          toDelete.map((p) =>
            UserSettingsAssistService.deleteUserMediaAsset(bundle.uid, p, 'youtube_branding')
          )
        );
        setPendingBroadcastDeletes([]);
      }
      setBroadcastMediaDirty(false);
      setBroadcast(updatedBroadcast);
      await notifySaved('Broadcast Studio preferences');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save broadcast studio settings.');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: EditorTab; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'Profile & Contact', icon: <UserIcon className="w-3.5 h-3.5" /> },
    { id: 'organization', label: 'Organization', icon: <Building2 className="w-3.5 h-3.5" /> },
    {
      id: 'publication',
      label: `Paper & Brand (${publications.length})`,
      icon: <Newspaper className="w-3.5 h-3.5" />,
    },
    { id: 'delivery', label: 'Delivery', icon: <Send className="w-3.5 h-3.5" /> },
    { id: 'broadcast', label: 'Broadcast Studio', icon: <Tv className="w-3.5 h-3.5" /> },
    {
      id: 'history',
      label: `History (${bundle?.auditHistory.length ?? 0})`,
      icon: <History className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-[#202124] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1a73e8] shrink-0" />
              <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa] truncate">
                Assisted User Settings
              </h2>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8]">
                {actor.role === 'platform_admin' ? 'Platform Admin' : 'Office Support Staff'}
              </span>
            </div>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 truncate">
              Editing on behalf of{' '}
              <strong className="text-[#202124] dark:text-[#f8f9fa]">
                {profile?.displayName || targetUser.displayName || 'Publisher'}
              </strong>{' '}
              ({bundle?.email || targetUser.email || targetUser.uid})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
            aria-label="Close settings editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Assisted Mode Banner + Audit Note */}
        <div className="px-5 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
          <label className="text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6] whitespace-nowrap">
            Support Audit Note:
          </label>
          <input
            type="text"
            value={auditReason}
            onChange={(e) => setAuditReason(e.target.value)}
            placeholder="Reason for updating settings (logged permanently)"
            maxLength={300}
            className="flex-1 h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-xs text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:ring-1 focus:ring-[#1a73e8]"
          />
        </div>

        {/* Tab Navigation */}
        <div className="px-5 flex items-center gap-1 overflow-x-auto border-b border-[#e0e3e7] dark:border-[#3c4043] shrink-0 bg-white dark:bg-[#202124]">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`px-3 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8]'
                    : 'border-transparent text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#202124] dark:hover:text-[#f8f9fa]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status Feedback */}
        {(successMsg || errorMsg) && (
          <div className="px-5 pt-3 shrink-0">
            {successMsg && (
              <div className="px-3.5 py-2 rounded-lg border border-[#b7dfbf] dark:border-[#2e5b3c] bg-[#e6f4ea] dark:bg-[#1e3a28] text-xs text-[#137333] dark:text-[#81c995] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
            {errorMsg && (
              <div className="px-3.5 py-2 rounded-lg border border-[#f5c2c7] dark:border-[#692320] bg-[#fce8e6] dark:bg-[#3c1816] text-xs text-[#d93025] dark:text-[#f28b82] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#5f6368]">
              <Loader2 className="w-6 h-6 animate-spin text-[#1a73e8]" />
              <span>Loading user configuration...</span>
            </div>
          ) : (
            <>
              {/* TAB 1: PROFILE & CONTACT */}
              {activeTab === 'profile' && profile && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Display Name</label>
                      <input
                        type="text"
                        value={profile.displayName}
                        onChange={(e) =>
                          setProfile({ ...profile, displayName: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Contact Phone Number</label>
                      <input
                        type="tel"
                        value={profile.phoneNumber}
                        onChange={(e) =>
                          setProfile({ ...profile, phoneNumber: e.target.value })
                        }
                        placeholder="+91 98765 43210"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Legal Name (Press Record)</label>
                      <input
                        type="text"
                        value={profile.legalName}
                        onChange={(e) =>
                          setProfile({ ...profile, legalName: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Pen Name / Byline</label>
                      <input
                        type="text"
                        value={profile.penName}
                        onChange={(e) =>
                          setProfile({ ...profile, penName: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Press Accreditation ID</label>
                      <input
                        type="text"
                        value={profile.pressAccreditationId}
                        onChange={(e) =>
                          setProfile({ ...profile, pressAccreditationId: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={profile.onboardingCompleted}
                          onChange={(e) =>
                            setProfile({ ...profile, onboardingCompleted: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#1a73e8]"
                        />
                        <span className="text-xs font-medium text-[#202124] dark:text-[#f8f9fa]">
                          Mark Account Onboarding Completed
                        </span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Editorial Bio</label>
                    <textarea
                      rows={3}
                      value={profile.bio}
                      onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-xs text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:ring-1 focus:ring-[#1a73e8]"
                      placeholder="Short editorial biography or role description..."
                    />
                  </div>
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleSaveProfile}
                      disabled={saving}
                      className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Profile Settings'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: ORGANIZATION */}
              {activeTab === 'organization' && org && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Organization / Media House Name</label>
                      <input
                        type="text"
                        value={org.organizationName}
                        onChange={(e) =>
                          setOrg({ ...org, organizationName: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Registered Legal Name</label>
                      <input
                        type="text"
                        value={org.legalName}
                        onChange={(e) => setOrg({ ...org, legalName: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Publication Tagline</label>
                      <input
                        type="text"
                        value={org.tagline}
                        onChange={(e) => setOrg({ ...org, tagline: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Primary Contact Email</label>
                      <input
                        type="email"
                        value={org.contactEmail}
                        onChange={(e) => setOrg({ ...org, contactEmail: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Primary Contact Phone</label>
                      <input
                        type="tel"
                        value={org.contactPhone}
                        onChange={(e) => setOrg({ ...org, contactPhone: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Editorial Desk Email</label>
                      <input
                        type="email"
                        value={org.editorialDeskEmail}
                        onChange={(e) =>
                          setOrg({ ...org, editorialDeskEmail: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Press Hotline</label>
                      <input
                        type="tel"
                        value={org.pressHotline}
                        onChange={(e) => setOrg({ ...org, pressHotline: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>City</label>
                      <input
                        type="text"
                        value={org.city}
                        onChange={(e) => setOrg({ ...org, city: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Country</label>
                      <input
                        type="text"
                        value={org.country}
                        onChange={(e) => setOrg({ ...org, country: e.target.value })}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Primary Timezone</label>
                      <select
                        value={org.primaryTimezone}
                        onChange={(e) =>
                          setOrg({ ...org, primaryTimezone: e.target.value })
                        }
                        className={inputClass}
                      >
                        {TIMEZONES.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Publication Frequency</label>
                      <select
                        value={org.publicationFrequency}
                        onChange={(e) =>
                          setOrg({
                            ...org,
                            publicationFrequency: e.target
                              .value as EditableOrganizationSettings['publicationFrequency'],
                          })
                        }
                        className={inputClass}
                      >
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="digital_continuous">Digital Continuous</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleSaveOrganization}
                      disabled={saving}
                      className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Organization Settings'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: PAPER & BRAND */}
              {activeTab === 'publication' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {publications.map((pub) => {
                        const selected = selectedPublication?.pubId === pub.pubId;
                        return (
                          <button
                            key={pub.pubId}
                            type="button"
                            onClick={() => handleSelectPublication(pub)}
                            className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                              selected
                                ? 'bg-[#e8f0fe] dark:bg-[#1e293b] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8]'
                                : 'bg-white dark:bg-[#242629] border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#e8eaed]'
                            }`}
                          >
                            {pub.brandName || 'New Publication'}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddPublication}
                      className="h-8 px-3 rounded-lg border border-[#1a73e8] text-[#1a73e8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Publication</span>
                    </button>
                  </div>

                  {!selectedPublication ? (
                    <div className="p-8 text-center rounded-xl border border-dashed border-[#dadce0] dark:border-[#3c4043] text-[#5f6368]">
                      No newspaper publication is configured for this account yet. Click{' '}
                      <strong>Add Publication</strong> to set one up.
                    </div>
                  ) : (
                    <div className="space-y-4 border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="sm:col-span-2">
                          <label className={labelClass}>Publication / Brand Name</label>
                          <input
                            type="text"
                            value={selectedPublication.brandName}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                brandName: e.target.value,
                                masthead: {
                                  ...p.masthead,
                                  title: p.masthead.title || e.target.value,
                                },
                              }))
                            }
                            placeholder="e.g. National Morning Chronicle"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Short Code</label>
                          <input
                            type="text"
                            value={selectedPublication.code}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                code: e.target.value.toUpperCase(),
                              }))
                            }
                            maxLength={24}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Edition Language</label>
                          <select
                            value={selectedPublication.language}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                language: e.target.value,
                              }))
                            }
                            className={inputClass}
                          >
                            {LANGUAGES.map((l) => (
                              <option key={l.code} value={l.code}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Frequency</label>
                          <select
                            value={selectedPublication.frequency}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                frequency: e.target.value,
                              }))
                            }
                            className={inputClass}
                          >
                            {FREQUENCIES.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Paper Size</label>
                          <select
                            value={selectedPublication.paperSize}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                paperSize: e.target.value,
                              }))
                            }
                            className={inputClass}
                          >
                            {PAPER_SIZES.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={labelClass}>Page Count (2–32)</label>
                          <input
                            type="number"
                            min={2}
                            max={32}
                            value={selectedPublication.pageCount}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                pageCount: Number(e.target.value) || 8,
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Column Grid (4–12)</label>
                          <input
                            type="number"
                            min={4}
                            max={12}
                            value={selectedPublication.defaultColumnCount}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                defaultColumnCount: Number(e.target.value) || 8,
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Price Text</label>
                          <input
                            type="text"
                            value={selectedPublication.masthead.priceText}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, priceText: e.target.value },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label className={labelClass}>
                          Editions List (comma separated, e.g. Main Edition, City Edition)
                        </label>
                        <input
                          type="text"
                          value={editionsInput}
                          onChange={(e) => setEditionsInput(e.target.value)}
                          className={inputClass}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                        <div>
                          <label className={labelClass}>Masthead Display Title</label>
                          <input
                            type="text"
                            value={selectedPublication.masthead.title}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, title: e.target.value },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Masthead Subtitle</label>
                          <input
                            type="text"
                            value={selectedPublication.masthead.subtitle}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, subtitle: e.target.value },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Statutory Publisher Name</label>
                          <input
                            type="text"
                            value={selectedPublication.publisherName}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                publisherName: e.target.value,
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>RNI Registration Number</label>
                          <input
                            type="text"
                            value={selectedPublication.rniNumber}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                rniNumber: e.target.value,
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Masthead Border Color</label>
                          <input
                            type="color"
                            value={selectedPublication.masthead.borderColor || '#1a73e8'}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, borderColor: e.target.value },
                              }))
                            }
                            className="h-9 w-24 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] cursor-pointer"
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Logo Placement</label>
                          <select
                            value={selectedPublication.masthead.logoPlacement}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: {
                                  ...p.masthead,
                                  logoPlacement: e.target
                                    .value as EditablePublicationRecord['masthead']['logoPlacement'],
                                },
                              }))
                            }
                            className={inputClass}
                          >
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                            <option value="full">Full Banner</option>
                          </select>
                        </div>
                      </div>

                      {/* Newspaper Masthead Media & Branding */}
                      <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-4 bg-[#f8fafd]/60 dark:bg-[#1a1c1e]/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-[#1a73e8]" />
                            <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                              Newspaper Masthead Media &amp; Logos
                            </h3>
                          </div>
                          {pubMediaDirty && (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Unsaved media changes — click Save Publication
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Masthead Logo */}
                          <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#202124] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                                Publication Logo Artwork
                              </span>
                              {selectedPublication.masthead.logoUrl && (
                                <button
                                  type="button"
                                  onClick={() => handleRemovePublicationMedia('masthead_logo')}
                                  className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>

                            <div className="h-20 rounded-lg border border-dashed border-[#dadce0] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#1a1c1e] flex items-center justify-center overflow-hidden p-2">
                              {selectedPublication.masthead.logoUrl ? (
                                <img
                                  src={selectedPublication.masthead.logoUrl}
                                  alt="Publication Logo"
                                  className="max-h-full max-w-full object-contain"
                                />
                              ) : (
                                <span className="text-[11px] text-[#5f6368]">No logo uploaded</span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                                {uploadingKey === 'pub_masthead_logo' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {uploadingKey === 'pub_masthead_logo'
                                    ? 'Uploading...'
                                    : selectedPublication.masthead.logoUrl
                                    ? 'Replace Logo'
                                    : 'Upload Logo'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                                  onChange={(e) => handlePublicationMediaUpload('masthead_logo', e)}
                                  disabled={Boolean(uploadingKey)}
                                  className="hidden"
                                />
                              </label>
                              <span className="text-[10px] text-[#5f6368]">
                                PNG, JPG, WebP, SVG · Max 15 MB
                              </span>
                            </div>

                            <div className="flex gap-1.5">
                              <input
                                type="url"
                                value={logoUrlInput}
                                onChange={(e) => setLogoUrlInput(e.target.value)}
                                placeholder="Or paste HTTPS logo URL"
                                className={inputClass}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const cleaned = logoUrlInput.trim();
                                  if (!cleaned) {
                                    handleRemovePublicationMedia('masthead_logo');
                                    return;
                                  }
                                  if (!/^https?:\/\//i.test(cleaned)) {
                                    setErrorMsg('Enter a valid http:// or https:// image URL.');
                                    return;
                                  }
                                  updateSelectedPublication((p) => ({
                                    ...p,
                                    masthead: {
                                      ...p.masthead,
                                      logoUrl: cleaned,
                                      logoStoragePath: '',
                                      showLogo: true,
                                    },
                                  }));
                                  setPubMediaDirty(true);
                                  setErrorMsg(null);
                                }}
                                className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                              >
                                Apply
                              </button>
                            </div>

                            <div>
                              <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                <span>Logo Height</span>
                                <span className="font-mono">
                                  {selectedPublication.masthead.logoHeightPx || 58}px
                                </span>
                              </div>
                              <input
                                type="range"
                                min={30}
                                max={120}
                                step={2}
                                value={selectedPublication.masthead.logoHeightPx || 58}
                                onChange={(e) =>
                                  updateSelectedPublication((p) => ({
                                    ...p,
                                    masthead: {
                                      ...p.masthead,
                                      logoHeightPx: Number(e.target.value),
                                    },
                                  }))
                                }
                                className="w-full accent-[#1a73e8]"
                              />
                            </div>
                          </div>

                          {/* Full Header Banner Artwork */}
                          <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#202124] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                                Full Header Banner Artwork
                              </span>
                              {selectedPublication.masthead.bannerImageUrl && (
                                <button
                                  type="button"
                                  onClick={() => handleRemovePublicationMedia('masthead_banner')}
                                  className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>

                            <div className="h-20 rounded-lg border border-dashed border-[#dadce0] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#1a1c1e] flex items-center justify-center overflow-hidden p-2">
                              {selectedPublication.masthead.bannerImageUrl ? (
                                <img
                                  src={selectedPublication.masthead.bannerImageUrl}
                                  alt="Masthead Full Banner"
                                  className="max-h-full max-w-full object-contain"
                                />
                              ) : (
                                <span className="text-[11px] text-[#5f6368] text-center">
                                  Optional full-width banner image (best with Full Banner placement)
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                                {uploadingKey === 'pub_masthead_banner' ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {uploadingKey === 'pub_masthead_banner'
                                    ? 'Uploading...'
                                    : selectedPublication.masthead.bannerImageUrl
                                    ? 'Replace Banner'
                                    : 'Upload Banner'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                                  onChange={(e) => handlePublicationMediaUpload('masthead_banner', e)}
                                  disabled={Boolean(uploadingKey)}
                                  className="hidden"
                                />
                              </label>
                              <span className="text-[10px] text-[#5f6368]">
                                PNG, JPG, WebP, SVG · Max 15 MB
                              </span>
                            </div>

                            <div className="flex gap-1.5">
                              <input
                                type="url"
                                value={bannerUrlInput}
                                onChange={(e) => setBannerUrlInput(e.target.value)}
                                placeholder="Or paste HTTPS banner URL"
                                className={inputClass}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const cleaned = bannerUrlInput.trim();
                                  if (!cleaned) {
                                    handleRemovePublicationMedia('masthead_banner');
                                    return;
                                  }
                                  if (!/^https?:\/\//i.test(cleaned)) {
                                    setErrorMsg('Enter a valid http:// or https:// image URL.');
                                    return;
                                  }
                                  updateSelectedPublication((p) => ({
                                    ...p,
                                    masthead: {
                                      ...p.masthead,
                                      bannerImageUrl: cleaned,
                                      bannerStoragePath: '',
                                      showLogo: true,
                                    },
                                  }));
                                  setPubMediaDirty(true);
                                  setErrorMsg(null);
                                }}
                                className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                              >
                                Apply
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Ear Panel Ads */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {(['left_ear_ad', 'right_ear_ad'] as const).map((sideKey) => {
                            const isLeft = sideKey === 'left_ear_ad';
                            const ad = isLeft
                              ? selectedPublication.masthead.leftEarAd
                              : selectedPublication.masthead.rightEarAd;
                            return (
                              <div
                                key={sideKey}
                                className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#202124] flex items-center gap-3"
                              >
                                <div className="w-14 h-14 rounded-lg border border-dashed border-[#dadce0] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#1a1c1e] flex items-center justify-center overflow-hidden shrink-0">
                                  {ad?.imageUrl ? (
                                    <img
                                      src={ad.imageUrl}
                                      alt={isLeft ? 'Left Ear Ad' : 'Right Ear Ad'}
                                      className="w-full h-full object-contain"
                                    />
                                  ) : (
                                    <ImageIcon className="w-4 h-4 text-[#9aa0a6]" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[#202124] dark:text-[#f8f9fa]">
                                      {isLeft ? 'Left Ear Panel Ad' : 'Right Ear Panel Ad'}
                                    </span>
                                    {ad?.imageUrl && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePublicationMedia(sideKey)}
                                        className="text-[11px] text-[#d93025] hover:underline cursor-pointer"
                                      >
                                        Remove
                                      </button>
                                    )}
                                  </div>
                                  <label className="h-7 px-2.5 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135]">
                                    {uploadingKey === `pub_${sideKey}` ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Upload className="w-3 h-3" />
                                    )}
                                    <span>
                                      {uploadingKey === `pub_${sideKey}`
                                        ? 'Uploading...'
                                        : ad?.imageUrl
                                        ? 'Replace Image'
                                        : 'Upload Image'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp,image/gif"
                                      onChange={(e) => handlePublicationMediaUpload(sideKey, e)}
                                      disabled={Boolean(uploadingKey)}
                                      className="hidden"
                                    />
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4 pt-1">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.masthead.showDate}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, showDate: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Show Date</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.masthead.showEditionNumber}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: {
                                  ...p.masthead,
                                  showEditionNumber: e.target.checked,
                                },
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Show Issue No.</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.masthead.showPrice}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, showPrice: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Show Price</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.masthead.showLogo}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, showLogo: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Show Logo</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.masthead.showTitleText !== false}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                masthead: { ...p.masthead, showTitleText: e.target.checked },
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Show Masthead Text with Logo</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPublication.autoGenerateEnabled}
                            onChange={(e) =>
                              updateSelectedPublication((p) => ({
                                ...p,
                                autoGenerateEnabled: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-[#1a73e8]"
                          />
                          <span>Include in Nightly Edition Schedule</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                        <button
                          type="button"
                          onClick={() => handleDeletePublication(selectedPublication)}
                          disabled={saving || Boolean(uploadingKey)}
                          className="h-9 px-3 rounded-lg border border-[#f5c2c7] dark:border-[#692320] text-[#d93025] dark:text-[#f28b82] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Publication</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSavePublication}
                          disabled={saving || Boolean(uploadingKey)}
                          className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>
                            {uploadingKey
                              ? 'Uploading media...'
                              : saving
                              ? 'Saving...'
                              : 'Save Publication'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: DELIVERY (WHATSAPP & TELEGRAM) */}
              {activeTab === 'delivery' && delivery && (
                <div className="space-y-5">
                  {/* WhatsApp */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                        WhatsApp Edition PDF Delivery
                      </h3>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={delivery.whatsapp.enabled}
                          onChange={(e) =>
                            setDelivery({
                              ...delivery,
                              whatsapp: { ...delivery.whatsapp, enabled: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-[#137333]"
                        />
                        <span className="font-semibold">Enabled</span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>WhatsApp Number (with country code)</label>
                        <input
                          type="tel"
                          value={delivery.whatsapp.phoneNumber}
                          onChange={(e) =>
                            setDelivery({
                              ...delivery,
                              whatsapp: { ...delivery.whatsapp, phoneNumber: e.target.value },
                            })
                          }
                          onBlur={() => {
                            const normalized = normalizeIndianPhoneClient(
                              delivery.whatsapp.phoneNumber
                            );
                            if (normalized) {
                              setDelivery({
                                ...delivery,
                                whatsapp: { ...delivery.whatsapp, phoneNumber: normalized },
                              });
                            }
                          }}
                          placeholder="919876543210"
                          className={inputClass}
                        />
                      </div>
                      <div className="flex items-end pb-1">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={delivery.whatsapp.consentGranted}
                            onChange={(e) =>
                              setDelivery({
                                ...delivery,
                                whatsapp: {
                                  ...delivery.whatsapp,
                                  consentGranted: e.target.checked,
                                },
                              })
                            }
                            className="w-4 h-4 accent-[#137333]"
                          />
                          <span>Publisher confirmed WhatsApp delivery consent</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Telegram */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                        Telegram Channels & Groups ({delivery.telegram.targets.length}/15)
                      </h3>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={delivery.telegram.enabled}
                          onChange={(e) =>
                            setDelivery({
                              ...delivery,
                              telegram: { ...delivery.telegram, enabled: e.target.checked },
                            })
                          }
                          className="w-4 h-4 accent-[#1a73e8]"
                        />
                        <span className="font-semibold">Enabled</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={newTgLabel}
                        onChange={(e) => setNewTgLabel(e.target.value)}
                        placeholder="Label (e.g. Readers Channel)"
                        className={`${inputClass} sm:col-span-4`}
                      />
                      <input
                        type="text"
                        value={newTgChatId}
                        onChange={(e) => setNewTgChatId(e.target.value)}
                        placeholder="@channel or -1001234567890"
                        className={`${inputClass} sm:col-span-4`}
                      />
                      <select
                        value={newTgType}
                        onChange={(e) =>
                          setNewTgType(e.target.value as 'channel' | 'group')
                        }
                        className={`${inputClass} sm:col-span-2`}
                      >
                        <option value="channel">Channel</option>
                        <option value="group">Group</option>
                      </select>
                      <button
                        type="button"
                        onClick={handleAddTelegramTarget}
                        className="h-9 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] font-semibold text-xs cursor-pointer sm:col-span-2"
                      >
                        + Add
                      </button>
                    </div>

                    {delivery.telegram.targets.length > 0 && (
                      <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] border border-[#e0e3e7] dark:border-[#3c4043] rounded-lg">
                        {delivery.telegram.targets.map((t) => (
                          <div
                            key={t.id}
                            className="px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                                {t.label}
                              </span>{' '}
                              <span className="font-mono text-[11px] text-[#5f6368]">
                                {t.chatId} · {t.type}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveTelegramTarget(t.id)}
                              className="text-[#d93025] hover:underline text-xs cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Triggers */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 flex flex-wrap gap-6">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={delivery.triggers.onNightlyEdition}
                        onChange={(e) =>
                          setDelivery({
                            ...delivery,
                            triggers: {
                              ...delivery.triggers,
                              onNightlyEdition: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 accent-[#1a73e8]"
                      />
                      <span>Send on Nightly Edition Schedule</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={delivery.triggers.onManualRegeneration}
                        onChange={(e) =>
                          setDelivery({
                            ...delivery,
                            triggers: {
                              ...delivery.triggers,
                              onManualRegeneration: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 accent-[#1a73e8]"
                      />
                      <span>Send on Manual Edition Export</span>
                    </label>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveDelivery}
                      disabled={saving}
                      className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Delivery Settings'}</span>
                    </button>
                  </div>

                  {bundle && bundle.deliveryLogs.length > 0 && (
                    <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
                      <div className="px-4 py-2 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] font-semibold">
                        Recent Delivery Logs ({bundle.deliveryLogs.length})
                      </div>
                      <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] max-h-40 overflow-y-auto">
                        {bundle.deliveryLogs.slice(0, 10).map((log) => (
                          <div
                            key={log.id}
                            className="px-4 py-2 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-semibold uppercase">{log.channel}</span> ·{' '}
                              {log.target} · {log.brandName}
                            </div>
                            <span className="font-mono shrink-0 text-[#5f6368]">
                              {log.status} · {fmtDateTime(log.sentAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: BROADCAST STUDIO */}
              {activeTab === 'broadcast' && broadcast && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelClass}>Default Broadcast Language</label>
                      <select
                        value={broadcast.defaultLanguage}
                        onChange={(e) =>
                          setBroadcast({
                            ...broadcast,
                            defaultLanguage: e.target.value as SupportedIndianLanguage,
                          })
                        }
                        className={inputClass}
                      >
                        {BROADCAST_LANGUAGES.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Anchor Voice Presenter</label>
                      <select
                        value={broadcast.voiceActorId || 'ravi_shankar'}
                        onChange={(e) => {
                          const actorMatch = VOICE_ACTORS.find((v) => v.id === e.target.value);
                          setBroadcast({
                            ...broadcast,
                            voiceActorId: e.target.value,
                            voiceGender: actorMatch?.gender || broadcast.voiceGender,
                          });
                        }}
                        className={inputClass}
                      >
                        {VOICE_ACTORS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.englishName} — {v.roleTitle}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Presentation Style</label>
                      <select
                        value={broadcast.emotionalStyle || 'emotional_breaking'}
                        onChange={(e) =>
                          setBroadcast({
                            ...broadcast,
                            emotionalStyle: e.target.value as EmotionalNewsStyle,
                          })
                        }
                        className={inputClass}
                      >
                        <option value="emotional_breaking">High-Impact Breaking News</option>
                        <option value="dramatic_primetime">Prime-Time Broadcast</option>
                        <option value="urgent_investigative">Investigative Report</option>
                        <option value="speed_bulletin">Speed Bulletin</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Upload Privacy Status</label>
                      <select
                        value={broadcast.privacyStatus}
                        onChange={(e) =>
                          setBroadcast({
                            ...broadcast,
                            privacyStatus: e.target
                              .value as YouTubeChannelBrandingSettings['privacyStatus'],
                          })
                        }
                        className={inputClass}
                      >
                        <option value="public">Public</option>
                        <option value="unlisted">Unlisted</option>
                        <option value="private">Private</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Voice Pace: <strong>{Number(broadcast.speechRate || 1.3).toFixed(2)}x</strong>
                      </label>
                      <input
                        type="range"
                        min={0.8}
                        max={1.6}
                        step={0.05}
                        value={broadcast.speechRate || 1.3}
                        onChange={(e) =>
                          setBroadcast({
                            ...broadcast,
                            speechRate: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#1a73e8]"
                      />
                    </div>
                  </div>

                  {/* Channel Logo, Watermark & Live Preview */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                          Channel Logo &amp; Watermark Overlay
                        </h3>
                        {broadcastMediaDirty && (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Unsaved media changes — click Save Broadcast Settings
                          </span>
                        )}
                      </div>
                      <div className="inline-flex p-0.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f1f3f4] dark:bg-[#1a1c1e]">
                        <button
                          type="button"
                          onClick={() => setBroadcastOverlayTab('logo')}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            broadcastOverlayTab === 'logo'
                              ? 'bg-white dark:bg-[#242629] text-[#1a73e8] dark:text-[#8ab4f8] shadow-xs'
                              : 'text-[#5f6368] dark:text-[#9aa0a6]'
                          }`}
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>Channel Logo</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setBroadcastOverlayTab('watermark')}
                          className={`px-3 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            broadcastOverlayTab === 'watermark'
                              ? 'bg-white dark:bg-[#242629] text-[#1a73e8] dark:text-[#8ab4f8] shadow-xs'
                              : 'text-[#5f6368] dark:text-[#9aa0a6]'
                          }`}
                        >
                          <Type className="w-3 h-3" />
                          <span>Watermark Text</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                      {/* Controls */}
                      <div className="lg:col-span-7 space-y-3">
                        {broadcastOverlayTab === 'logo' ? (
                          <>
                            <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8fafd]/60 dark:bg-[#1a1c1e]/60 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                                  Logo Image, GIF, or Animated Video Bug
                                </span>
                                {(broadcast.watermark.logoUrl ||
                                  broadcast.watermark.logoVideoUrl) && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveBroadcastMedia('logo')}
                                    className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                                  >
                                    Remove Logo
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3">
                                <div className="w-16 h-14 rounded-lg bg-[#0f172a] border border-[#3c4043] flex items-center justify-center overflow-hidden p-1 shrink-0">
                                  {broadcast.watermark.logoFormat === 'video' &&
                                  broadcast.watermark.logoVideoUrl ? (
                                    <video
                                      src={broadcast.watermark.logoVideoUrl}
                                      autoPlay
                                      loop
                                      muted
                                      playsInline
                                      className="max-w-full max-h-full object-contain"
                                    />
                                  ) : broadcast.watermark.logoUrl ? (
                                    <img
                                      src={broadcast.watermark.logoUrl}
                                      alt="Channel Logo"
                                      className="max-w-full max-h-full object-contain"
                                    />
                                  ) : (
                                    <ImageIcon className="w-5 h-5 text-[#64748b]" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                                    {uploadingKey === 'yt_logo' ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Upload className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {uploadingKey === 'yt_logo'
                                        ? 'Uploading...'
                                        : broadcast.watermark.logoUrl ||
                                          broadcast.watermark.logoVideoUrl
                                        ? 'Replace Logo / Bug'
                                        : 'Upload Logo / Bug'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm,video/quicktime"
                                      onChange={handleBroadcastLogoUpload}
                                      disabled={Boolean(uploadingKey)}
                                      className="hidden"
                                    />
                                  </label>
                                  <div className="text-[10px] text-[#5f6368] truncate">
                                    {broadcast.watermark.logoFileName ||
                                      'PNG, GIF, WebP, SVG (15 MB) or MP4/WebM/MOV (100 MB)'}
                                  </div>
                                </div>
                              </div>

                              <div className="flex gap-1.5">
                                <input
                                  type="url"
                                  value={broadcastLogoUrlInput}
                                  onChange={(e) => setBroadcastLogoUrlInput(e.target.value)}
                                  placeholder="Or paste HTTPS logo image or MP4 URL"
                                  className={inputClass}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const cleaned = broadcastLogoUrlInput.trim();
                                    if (!cleaned) {
                                      handleRemoveBroadcastMedia('logo');
                                      return;
                                    }
                                    if (!/^https?:\/\//i.test(cleaned)) {
                                      setErrorMsg('Enter a valid http:// or https:// media URL.');
                                      return;
                                    }
                                    const isVid = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(cleaned);
                                    const isGif = /\.gif(\?|$)/i.test(cleaned);
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoUrl: isVid ? undefined : cleaned,
                                        logoVideoUrl: isVid ? cleaned : undefined,
                                        logoStoragePath: undefined,
                                        logoFormat: isVid ? 'video' : isGif ? 'gif' : 'image',
                                        isAnimatedLogo:
                                          isVid ||
                                          isGif ||
                                          broadcast.watermark.logoAnimationType !== 'none',
                                      },
                                    });
                                    setBroadcastMediaDirty(true);
                                    setErrorMsg(null);
                                  }}
                                  className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                                >
                                  Apply
                                </button>
                              </div>
                            </div>

                            {/* Animation Style & Corner Placement */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className={labelClass}>
                                  <span className="inline-flex items-center gap-1">
                                    <Sparkles className="w-3 h-3 text-[#1a73e8]" />
                                    Broadcast Animation Effect
                                  </span>
                                </label>
                                <select
                                  value={broadcast.watermark.logoAnimationType || '3d_spin'}
                                  onChange={(e) => {
                                    const val = e.target.value as
                                      | '3d_spin'
                                      | 'shimmer_shine'
                                      | 'pulse_glow'
                                      | 'none';
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoAnimationType: val,
                                        isAnimatedLogo:
                                          val !== 'none' ||
                                          broadcast.watermark.logoFormat === 'video' ||
                                          broadcast.watermark.logoFormat === 'gif',
                                      },
                                    });
                                  }}
                                  className={inputClass}
                                >
                                  <option value="3d_spin">3D Emblem Spin</option>
                                  <option value="shimmer_shine">Glossy Shimmer</option>
                                  <option value="pulse_glow">Broadcast Pulse</option>
                                  <option value="none">Static Logo</option>
                                </select>
                              </div>
                              <div>
                                <label className={labelClass}>Corner Preset</label>
                                <select
                                  value={broadcast.watermark.logoPlacement || 'top-right'}
                                  onChange={(e) => {
                                    const corner = e.target.value as
                                      | 'top-left'
                                      | 'top-right'
                                      | 'bottom-left'
                                      | 'bottom-right';
                                    const coords =
                                      corner === 'top-left'
                                        ? { x: 8, y: 8 }
                                        : corner === 'bottom-left'
                                        ? { x: 8, y: 82 }
                                        : corner === 'bottom-right'
                                        ? { x: 88, y: 82 }
                                        : { x: 88, y: 8 };
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoPlacement: corner,
                                        logoXPercent: coords.x,
                                        logoYPercent: coords.y,
                                      },
                                    });
                                  }}
                                  className={inputClass}
                                >
                                  <option value="top-right">Top Right</option>
                                  <option value="top-left">Top Left</option>
                                  <option value="bottom-right">Bottom Right</option>
                                  <option value="bottom-left">Bottom Left</option>
                                </select>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Horizontal X</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.logoXPercent ?? 88}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={broadcast.watermark.logoXPercent ?? 88}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoXPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Vertical Y</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.logoYPercent ?? 8}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={broadcast.watermark.logoYPercent ?? 8}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoYPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Logo Size</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.logoScalePercent || 18}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={35}
                                  value={broadcast.watermark.logoScalePercent || 18}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoScalePercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Logo Opacity</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.logoOpacityPercent ?? 90}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={100}
                                  value={broadcast.watermark.logoOpacityPercent ?? 90}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        logoOpacityPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <label className={labelClass}>Watermark Text</label>
                              <input
                                type="text"
                                value={broadcast.watermark.text || ''}
                                onChange={(e) =>
                                  setBroadcast({
                                    ...broadcast,
                                    watermark: { ...broadcast.watermark, text: e.target.value },
                                  })
                                }
                                placeholder="e.g. Channel Name"
                                className={inputClass}
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {[
                                { label: 'Center', x: 50, y: 50 },
                                { label: 'Top Left', x: 10, y: 10 },
                                { label: 'Top Right', x: 88, y: 10 },
                                { label: 'Bottom Left', x: 10, y: 80 },
                                { label: 'Bottom Right', x: 88, y: 80 },
                                { label: 'Top Center', x: 50, y: 10 },
                              ].map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        xPercent: preset.x,
                                        yPercent: preset.y,
                                      },
                                    })
                                  }
                                  className={`h-7 px-2 rounded-md border text-[11px] font-medium cursor-pointer ${
                                    (broadcast.watermark.xPercent ?? 50) === preset.x &&
                                    (broadcast.watermark.yPercent ?? 50) === preset.y
                                      ? 'border-[#1a73e8] bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8]'
                                      : 'border-[#dadce0] dark:border-[#3c4043] text-[#5f6368] dark:text-[#9aa0a6]'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Horizontal X</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.xPercent ?? 50}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={broadcast.watermark.xPercent ?? 50}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        xPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Vertical Y</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.yPercent ?? 50}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={broadcast.watermark.yPercent ?? 50}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        yPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Font Size</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.scalePercent || 18}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={35}
                                  value={broadcast.watermark.scalePercent || 18}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        scalePercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[11px] font-semibold text-[#5f6368] mb-1">
                                  <span>Text Opacity</span>
                                  <span className="font-mono">
                                    {broadcast.watermark.opacityPercent ?? 85}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={100}
                                  value={broadcast.watermark.opacityPercent ?? 85}
                                  onChange={(e) =>
                                    setBroadcast({
                                      ...broadcast,
                                      watermark: {
                                        ...broadcast.watermark,
                                        opacityPercent: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full accent-[#1a73e8]"
                                />
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Unified 16:9 Live Preview */}
                      <div className="lg:col-span-5 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-[#5f6368]">
                          <span className="font-semibold">Live 16:9 Broadcast Preview</span>
                          <span className="font-mono">1920×1080</span>
                        </div>
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#0f172a] border border-[#3c4043] flex items-center justify-center select-none">
                          <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-500">
                            Broadcast Frame
                          </span>

                          {/* Watermark Text */}
                          {broadcast.watermark.text && (
                            <div
                              className="absolute pointer-events-none text-center font-black uppercase text-white"
                              style={{
                                left: `${broadcast.watermark.xPercent ?? 50}%`,
                                top: `${broadcast.watermark.yPercent ?? 50}%`,
                                transform: 'translate(-50%, -50%)',
                                opacity: (broadcast.watermark.opacityPercent ?? 85) / 100,
                                fontSize: `${Math.max(9, Math.round(7 + (broadcast.watermark.scalePercent || 18) * 0.42))}px`,
                                textShadow: '0 2px 6px rgba(0,0,0,0.9)',
                                maxWidth: '80%',
                              }}
                            >
                              {broadcast.watermark.text}
                            </div>
                          )}

                          {/* Logo Bug */}
                          {(broadcast.watermark.logoVideoUrl || broadcast.watermark.logoUrl) && (
                            <div
                              className="absolute pointer-events-none"
                              style={{
                                left: `${broadcast.watermark.logoXPercent ?? 88}%`,
                                top: `${broadcast.watermark.logoYPercent ?? 8}%`,
                                transform: 'translate(-50%, -50%)',
                                opacity: (broadcast.watermark.logoOpacityPercent ?? 90) / 100,
                                width: `${Math.min(30, (broadcast.watermark.logoScalePercent || 18) * 1.1)}%`,
                              }}
                            >
                              {broadcast.watermark.logoFormat === 'video' &&
                              broadcast.watermark.logoVideoUrl ? (
                                <video
                                  src={broadcast.watermark.logoVideoUrl}
                                  autoPlay
                                  loop
                                  muted
                                  playsInline
                                  className="w-full h-auto object-contain"
                                />
                              ) : (
                                <img
                                  src={broadcast.watermark.logoUrl}
                                  alt="Logo Preview"
                                  className={`w-full h-auto object-contain ${
                                    broadcast.watermark.logoAnimationType === '3d_spin'
                                      ? 'np-logo-anim-3d-spin'
                                      : broadcast.watermark.logoAnimationType === 'shimmer_shine'
                                      ? 'np-logo-anim-shimmer'
                                      : broadcast.watermark.logoAnimationType === 'pulse_glow'
                                      ? 'np-logo-anim-pulse'
                                      : ''
                                  }`}
                                />
                              )}
                            </div>
                          )}

                          {/* Lower-Third Preview */}
                          <div className="absolute bottom-0 inset-x-0 pointer-events-none">
                            <div className="bg-red-700/95 text-white text-[8px] font-bold px-2 py-0.5 truncate">
                              BREAKING NEWS · LIVE BULLETIN
                            </div>
                            {broadcast.lowerThirdBannerUrl ? (
                              <img
                                src={broadcast.lowerThirdBannerUrl}
                                alt="Lower-Third Banner"
                                className="w-full h-5 object-fill bg-black"
                              />
                            ) : (
                              <div className="h-5 bg-blue-950/95 text-white text-[8px] font-semibold px-2 flex items-center truncate border-t border-amber-400/70">
                                HEADLINES · NATIONAL &amp; REGIONAL UPDATES
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Intro, Outro & Lower-Third Media Clips */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-4">
                    <div className="flex items-center gap-2">
                      <Video className="w-4 h-4 text-[#1a73e8]" />
                      <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                        Channel Intro, Outro &amp; Lower-Third Media
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Intro Video */}
                      <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8fafd]/60 dark:bg-[#1a1c1e]/60 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa] inline-flex items-center gap-1.5">
                            <Play className="w-3.5 h-3.5 text-[#137333]" />
                            <span>Intro Video (Opening 3–5s)</span>
                          </span>
                          {broadcast.introVideoUrl && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBroadcastMedia('intro_video')}
                              className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {broadcast.introVideoUrl ? (
                          <video
                            src={broadcast.introVideoUrl}
                            controls
                            className="w-full aspect-video rounded-lg bg-black"
                          />
                        ) : (
                          <div className="w-full aspect-video rounded-lg border border-dashed border-[#dadce0] dark:border-[#3c4043] flex flex-col items-center justify-center text-[#5f6368] text-[11px] gap-1 bg-white dark:bg-[#202124]">
                            <Video className="w-5 h-5 text-[#9aa0a6]" />
                            <span>No intro clip uploaded</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                            {uploadingKey === 'yt_intro_video' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {uploadingKey === 'yt_intro_video'
                                ? 'Uploading...'
                                : broadcast.introVideoUrl
                                ? 'Replace Intro'
                                : 'Upload Intro'}
                            </span>
                            <input
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime"
                              onChange={(e) => handleBroadcastClipUpload('intro_video', e)}
                              disabled={Boolean(uploadingKey)}
                              className="hidden"
                            />
                          </label>
                          <span className="text-[10px] text-[#5f6368] truncate font-mono">
                            {broadcast.introVideoFileName || 'MP4/WebM/MOV · Max 100 MB'}
                          </span>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            value={introUrlInput}
                            onChange={(e) => setIntroUrlInput(e.target.value)}
                            placeholder="Or paste HTTPS intro video URL"
                            className={inputClass}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = introUrlInput.trim();
                              if (!cleaned) {
                                handleRemoveBroadcastMedia('intro_video');
                                return;
                              }
                              if (!/^https?:\/\//i.test(cleaned)) {
                                setErrorMsg('Enter a valid http:// or https:// video URL.');
                                return;
                              }
                              setBroadcast({
                                ...broadcast,
                                introVideoUrl: cleaned,
                                introVideoStoragePath: undefined,
                                introVideoFileName: cleaned.split('/').pop()?.split('?')[0] || 'intro.mp4',
                              });
                              setBroadcastMediaDirty(true);
                              setErrorMsg(null);
                            }}
                            className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                          >
                            Apply
                          </button>
                        </div>
                      </div>

                      {/* Outro Video */}
                      <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8fafd]/60 dark:bg-[#1a1c1e]/60 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa] inline-flex items-center gap-1.5">
                            <Play className="w-3.5 h-3.5 text-[#137333]" />
                            <span>Outro Video (Closing / CTA)</span>
                          </span>
                          {broadcast.outroVideoUrl && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBroadcastMedia('outro_video')}
                              className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {broadcast.outroVideoUrl ? (
                          <video
                            src={broadcast.outroVideoUrl}
                            controls
                            className="w-full aspect-video rounded-lg bg-black"
                          />
                        ) : (
                          <div className="w-full aspect-video rounded-lg border border-dashed border-[#dadce0] dark:border-[#3c4043] flex flex-col items-center justify-center text-[#5f6368] text-[11px] gap-1 bg-white dark:bg-[#202124]">
                            <Video className="w-5 h-5 text-[#9aa0a6]" />
                            <span>No outro clip uploaded</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2">
                          <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                            {uploadingKey === 'yt_outro_video' ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {uploadingKey === 'yt_outro_video'
                                ? 'Uploading...'
                                : broadcast.outroVideoUrl
                                ? 'Replace Outro'
                                : 'Upload Outro'}
                            </span>
                            <input
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime"
                              onChange={(e) => handleBroadcastClipUpload('outro_video', e)}
                              disabled={Boolean(uploadingKey)}
                              className="hidden"
                            />
                          </label>
                          <span className="text-[10px] text-[#5f6368] truncate font-mono">
                            {broadcast.outroVideoFileName || 'MP4/WebM/MOV · Max 100 MB'}
                          </span>
                        </div>
                        <div className="flex gap-1.5">
                          <input
                            type="url"
                            value={outroUrlInput}
                            onChange={(e) => setOutroUrlInput(e.target.value)}
                            placeholder="Or paste HTTPS outro video URL"
                            className={inputClass}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = outroUrlInput.trim();
                              if (!cleaned) {
                                handleRemoveBroadcastMedia('outro_video');
                                return;
                              }
                              if (!/^https?:\/\//i.test(cleaned)) {
                                setErrorMsg('Enter a valid http:// or https:// video URL.');
                                return;
                              }
                              setBroadcast({
                                ...broadcast,
                                outroVideoUrl: cleaned,
                                outroVideoStoragePath: undefined,
                                outroVideoFileName: cleaned.split('/').pop()?.split('?')[0] || 'outro.mp4',
                              });
                              setBroadcastMediaDirty(true);
                              setErrorMsg(null);
                            }}
                            className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Lower-Third Sponsor Banner */}
                    <div className="p-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-[#f8fafd]/60 dark:bg-[#1a1c1e]/60 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                            Lower-Third Sponsor Banner (Optional · 1920 × 148 px)
                          </span>
                          <p className="text-[10px] text-[#5f6368]">
                            Displays for 10s, then headlines for 20s in a repeating 30s cycle.
                          </p>
                        </div>
                        {broadcast.lowerThirdBannerUrl && (
                          <button
                            type="button"
                            onClick={() => handleRemoveBroadcastMedia('lower_third_banner')}
                            className="text-[11px] font-semibold text-[#d93025] hover:underline cursor-pointer"
                          >
                            Remove Banner
                          </button>
                        )}
                      </div>
                      {broadcast.lowerThirdBannerUrl ? (
                        <div className="h-14 w-full rounded-lg overflow-hidden border border-[#dadce0] dark:border-[#3c4043] bg-black">
                          <img
                            src={broadcast.lowerThirdBannerUrl}
                            alt="Lower-Third Sponsor Banner"
                            className="w-full h-full object-fill"
                          />
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="h-8 px-3 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8] dark:text-[#8ab4f8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90">
                          {uploadingKey === 'yt_lower_third_banner' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {uploadingKey === 'yt_lower_third_banner'
                              ? 'Uploading...'
                              : broadcast.lowerThirdBannerUrl
                              ? 'Replace Banner'
                              : 'Upload Banner'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={(e) => handleBroadcastClipUpload('lower_third_banner', e)}
                            disabled={Boolean(uploadingKey)}
                            className="hidden"
                          />
                        </label>
                        <div className="flex gap-1.5 flex-1 min-w-[200px]">
                          <input
                            type="url"
                            value={lowerThirdUrlInput}
                            onChange={(e) => setLowerThirdUrlInput(e.target.value)}
                            placeholder="Or paste HTTPS banner URL"
                            className={inputClass}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = lowerThirdUrlInput.trim();
                              if (!cleaned) {
                                handleRemoveBroadcastMedia('lower_third_banner');
                                return;
                              }
                              if (!/^https?:\/\//i.test(cleaned)) {
                                setErrorMsg('Enter a valid http:// or https:// image URL.');
                                return;
                              }
                              setBroadcast({
                                ...broadcast,
                                lowerThirdBannerUrl: cleaned,
                                lowerThirdBannerStoragePath: undefined,
                                lowerThirdBannerFileName:
                                  cleaned.split('/').pop()?.split('?')[0] || 'banner.png',
                              });
                              setBroadcastMediaDirty(true);
                              setErrorMsg(null);
                            }}
                            className="h-9 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-semibold hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Default Video Tags (comma separated)</label>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Default Description Template</label>
                    <textarea
                      rows={4}
                      value={broadcast.descriptionTemplate}
                      onChange={(e) =>
                        setBroadcast({
                          ...broadcast,
                          descriptionTemplate: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-xs text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:ring-1 focus:ring-[#1a73e8]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveBroadcast}
                      disabled={saving || Boolean(uploadingKey)}
                      className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {uploadingKey
                          ? 'Uploading media...'
                          : saving
                          ? 'Saving...'
                          : 'Save Broadcast Settings'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 6: AUDIT HISTORY */}
              {activeTab === 'history' && (
                <div className="space-y-3">
                  {!bundle || bundle.auditHistory.length === 0 ? (
                    <div className="p-8 text-center rounded-xl border border-[#e0e3e7] dark:border-[#3c4043] text-[#5f6368]">
                      No assisted configuration changes recorded for this user yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
                      {bundle.auditHistory.map((entry) => (
                        <div key={entry.auditId} className="p-3.5 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                              {entry.section || 'Settings Update'}
                            </span>
                            <span className="font-mono text-[11px] text-[#5f6368]">
                              {fmtDateTime(entry.timestamp)}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                            By <strong>{entry.actorName || entry.actorEmail}</strong> (
                            {entry.actorEmail} ·{' '}
                            {entry.actorRole === 'platform_admin'
                              ? 'Platform Admin'
                              : 'Support Staff'}
                            )
                          </div>
                          {entry.reason && (
                            <div className="text-xs text-[#202124] dark:text-[#e8eaed]">
                              Note: {entry.reason}
                            </div>
                          )}
                          {entry.changedFields && entry.changedFields.length > 0 && (
                            <div className="text-[11px] font-mono text-[#5f6368]">
                              Fields: {entry.changedFields.join(', ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
