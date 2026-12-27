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
} from 'lucide-react';
import {
  UserSettingsAssistService,
  createBlankPublication,
  type AssistActorInfo,
  type EditableOrganizationSettings,
  type EditableProfileSettings,
  type EditablePublicationRecord,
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
      setDelivery(loaded.delivery);
      setBroadcast(loaded.broadcast);
      setTagsInput((loaded.broadcast.defaultTags || []).join(', '));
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
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleAddPublication = () => {
    if (!bundle) return;
    const blank = createBlankPublication(bundle.uid, bundle.tenantId);
    setPublications((prev) => [...prev, blank]);
    setSelectedPubId(blank.pubId);
    setEditionsInput('Main Edition');
    setSuccessMsg(null);
    setErrorMsg(null);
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
                            <option value="full_banner">Full Banner</option>
                          </select>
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
                          disabled={saving}
                          className="h-9 px-3 rounded-lg border border-[#f5c2c7] dark:border-[#692320] text-[#d93025] dark:text-[#f28b82] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Publication</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSavePublication}
                          disabled={saving}
                          className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{saving ? 'Saving...' : 'Save Publication'}</span>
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

                  {/* Watermark */}
                  <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl p-4 space-y-3">
                    <h3 className="font-bold text-sm text-[#202124] dark:text-[#f8f9fa]">
                      Watermark & Logo Overlay
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className={labelClass}>Watermark Text</label>
                        <input
                          type="text"
                          value={broadcast.watermark.text}
                          onChange={(e) =>
                            setBroadcast({
                              ...broadcast,
                              watermark: { ...broadcast.watermark, text: e.target.value },
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Logo Placement</label>
                        <select
                          value={broadcast.watermark.logoPlacement || 'top-right'}
                          onChange={(e) =>
                            setBroadcast({
                              ...broadcast,
                              watermark: {
                                ...broadcast.watermark,
                                logoPlacement: e.target.value as any,
                              },
                            })
                          }
                          className={inputClass}
                        >
                          <option value="top-left">Top Left</option>
                          <option value="top-right">Top Right</option>
                          <option value="bottom-left">Bottom Left</option>
                          <option value="bottom-right">Bottom Right</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>
                          Text Opacity ({broadcast.watermark.opacityPercent ?? 85}%)
                        </label>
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
                          className="w-full accent-[#1a73e8] mt-2"
                        />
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
                      disabled={saving}
                      className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Broadcast Settings'}</span>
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
