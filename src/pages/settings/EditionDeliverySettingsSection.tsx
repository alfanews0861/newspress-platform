/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Automated Edition PDF Delivery Settings Section
 * Allows publishers to configure WhatsApp (Primary) and Telegram Channels/Groups (Optional)
 * for instant PDF delivery whenever editions are published.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageCircle,
  Send,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
  Loader2,
  Clock,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { DataTable } from '../../components/ui/DataTable';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { brandManagementService } from '../../services/brandManagementService';
import {
  dispatchOnboardingCelebration,
  hasSeenDeliveryFirstSave,
  markDeliveryFirstSaveSeen,
} from '../../services/onboardingCelebrationService';
import {
  EditionDeliveryService,
  formatPhoneDisplay,
  normalizeIndianPhoneClient,
  normalizeTelegramHandleClient,
} from '../../services/editionDeliveryService';
import type {
  DeliveryServerStatus,
  EditionDeliveryLog,
  TelegramTargetConfig,
} from '../../types/editionDelivery';

const MAX_TARGETS = 15;

export const EditionDeliverySettingsSection: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // WhatsApp state
  const [waEnabled, setWaEnabled] = useState(false);
  const [waPhone, setWaPhone] = useState('');
  const [waConsent, setWaConsent] = useState(false);
  const [waTesting, setWaTesting] = useState(false);
  const [waTestNotice, setWaTestNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Telegram state
  const [tgEnabled, setTgEnabled] = useState(false);
  const [tgTargets, setTgTargets] = useState<TelegramTargetConfig[]>([]);
  const [newTgLabel, setNewTgLabel] = useState('');
  const [newTgChatId, setNewTgChatId] = useState('');
  const [newTgType, setNewTgType] = useState<'channel' | 'group'>('channel');
  const [tgTestingId, setTgTestingId] = useState<string | null>(null);
  const [tgTestNotice, setTgTestNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Automation trigger state
  const [onNightlyEdition, setOnNightlyEdition] = useState(true);
  const [onManualRegeneration, setOnManualRegeneration] = useState(true);

  // Delivery history & server readiness
  const [logs, setLogs] = useState<EditionDeliveryLog[]>([]);
  const [serverStatus, setServerStatus] = useState<DeliveryServerStatus>({
    whatsappConfigured: false,
    telegramConfigured: false,
    telegramBotUsername: '',
  });

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await EditionDeliveryService.loadSettings(currentTenant.tenantId);
      if (res.settings) {
        setWaEnabled(Boolean(res.settings.whatsapp?.enabled));
        setWaPhone(
          res.settings.whatsapp?.phoneNumber
            ? formatPhoneDisplay(res.settings.whatsapp.phoneNumber)
            : ''
        );
        setWaConsent(Boolean(res.settings.whatsapp?.consentGranted));
        setTgEnabled(Boolean(res.settings.telegram?.enabled));
        setTgTargets(Array.isArray(res.settings.telegram?.targets) ? res.settings.telegram.targets : []);
        setOnNightlyEdition(res.settings.triggers?.onNightlyEdition !== false);
        setOnManualRegeneration(res.settings.triggers?.onManualRegeneration !== false);
      }
      setLogs(res.logs || []);
      setServerStatus(res.serverStatus);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not load edition delivery settings.');
    } finally {
      setIsLoading(false);
    }
  }, [currentTenant.tenantId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, user?.uid]);

  const handleAddTelegramTarget = () => {
    setErrorMessage(null);
    setTgTestNotice(null);
    const normalized = normalizeTelegramHandleClient(newTgChatId);
    if (!normalized) {
      setErrorMessage('Enter a Telegram @channelusername or numeric group chat ID (e.g. -1001234567890).');
      return;
    }
    if (!/^@[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(normalized) && !/^-?\d{5,20}$/.test(normalized)) {
      setErrorMessage('Invalid Telegram format. Use @channelname or a numeric ID like -1001234567890.');
      return;
    }
    if (tgTargets.length >= MAX_TARGETS) {
      setErrorMessage(`You can add up to ${MAX_TARGETS} Telegram channels or groups.`);
      return;
    }
    if (tgTargets.some((t) => t.chatId.toLowerCase() === normalized.toLowerCase())) {
      setErrorMessage('This Telegram channel or group is already added.');
      return;
    }

    const nextTarget: TelegramTargetConfig = {
      id: `tg_${Date.now()}`,
      label: newTgLabel.trim() || normalized,
      chatId: normalized,
      type: newTgType,
    };
    setTgTargets((prev) => [...prev, nextTarget]);
    setTgEnabled(true);
    setNewTgLabel('');
    setNewTgChatId('');
  };

  const handleRemoveTelegramTarget = (id: string) => {
    setTgTargets((prev) => prev.filter((t) => t.id !== id));
  };

  const handleSave = async () => {
    setErrorMessage(null);
    setSaveMessage(null);

    const normalizedPhone = normalizeIndianPhoneClient(waPhone);
    if (waEnabled && (!normalizedPhone || normalizedPhone.length < 10 || normalizedPhone.length > 15)) {
      setErrorMessage('Please enter a valid WhatsApp mobile number (e.g. +91 98765 43210).');
      return;
    }
    if (waEnabled && !waConsent) {
      setErrorMessage('Please confirm opt-in consent to enable WhatsApp PDF delivery.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await EditionDeliveryService.saveSettings({
        tenantId: currentTenant.tenantId,
        whatsapp: {
          enabled: waEnabled,
          phoneNumber: normalizedPhone,
          consentGranted: waConsent,
        },
        telegram: {
          enabled: tgEnabled,
          targets: tgTargets,
        },
        triggers: {
          onNightlyEdition,
          onManualRegeneration,
        },
      });
      setServerStatus(saved.serverStatus);
      setSaveMessage('Edition delivery preferences saved. New editions will dispatch automatically.');
      setTimeout(() => setSaveMessage(null), 4000);

      if (user?.uid && !hasSeenDeliveryFirstSave(user.uid)) {
        markDeliveryFirstSaveSeen(user.uid);
        const activeBrand = brandManagementService.getActiveBrand();
        dispatchOnboardingCelebration({
          kind: 'delivery_saved',
          brandName: activeBrand?.name || currentTenant.organizationName,
          frequency: activeBrand?.frequency || currentTenant.publicationFrequency || 'daily',
          whatsappEnabled: Boolean(waEnabled && waConsent && normalizedPhone),
          telegramTargetsCount: tgEnabled ? tgTargets.length : 0,
          onNightlyEdition,
          onManualRegeneration,
        });
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save edition delivery settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setWaTestNotice(null);
    setErrorMessage(null);
    const normalizedPhone = normalizeIndianPhoneClient(waPhone);
    if (!normalizedPhone || normalizedPhone.length < 10) {
      setWaTestNotice({ ok: false, text: 'Enter a valid WhatsApp number before sending a test.' });
      return;
    }
    setWaTesting(true);
    try {
      const res = await EditionDeliveryService.sendTest({
        channel: 'whatsapp',
        phoneNumber: normalizedPhone,
        brandName: currentTenant.organizationName,
      });
      setWaTestNotice({ ok: res.success, text: res.message });
      if (res.log) {
        setLogs((prev) => [res.log!, ...prev].slice(0, 25));
      }
      setServerStatus(res.serverStatus);
    } catch (err: any) {
      setWaTestNotice({ ok: false, text: err?.message || 'WhatsApp test could not be sent.' });
    } finally {
      setWaTesting(false);
    }
  };

  const handleTestTelegram = async (target: TelegramTargetConfig) => {
    setTgTestNotice(null);
    setErrorMessage(null);
    setTgTestingId(target.id);
    try {
      const res = await EditionDeliveryService.sendTest({
        channel: 'telegram',
        chatId: target.chatId,
        label: target.label,
        brandName: currentTenant.organizationName,
      });
      setTgTestNotice({ ok: res.success, text: res.message });
      if (res.log) {
        setLogs((prev) => [res.log!, ...prev].slice(0, 25));
      }
      setServerStatus(res.serverStatus);
    } catch (err: any) {
      setTgTestNotice({ ok: false, text: err?.message || 'Telegram test could not be sent.' });
    } finally {
      setTgTestingId(null);
    }
  };

  if (isLoading) {
    return (
      <Card className="p-8 flex items-center justify-center gap-2 text-sm text-[#5f6368]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading delivery settings...</span>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {saveMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{saveMessage}</span>
        </div>
      )}

      {/* 1. Primary Channel: Official WhatsApp Business Delivery */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-emerald-600 text-white shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-black dark:text-white">
                  WhatsApp Delivery
                </h3>
                <Badge variant="emerald" className="text-[11px] font-semibold">
                  Primary
                </Badge>
                {waEnabled && waConsent && waPhone ? (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Active
                  </span>
                ) : (
                  <span className="text-xs text-[#5f6368]">Inactive</span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#bdc1c6] mt-0.5">
                Receive your finished newspaper PDF directly on your WhatsApp number right after publication. Forward it anytime to your reader groups.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-black dark:text-white cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={waEnabled}
              onChange={(e) => setWaEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-[#dadce0] text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <span>Enable WhatsApp</span>
          </label>
        </div>

        {!serverStatus.whatsappConfigured && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Your WhatsApp number can be saved now. Live dispatch activates automatically once your platform administrator completes WhatsApp Business verification.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-8">
            <Input
              label="Publisher WhatsApp Number"
              type="tel"
              placeholder="+91 98765 43210"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleTestWhatsApp}
              disabled={waTesting || !waPhone.trim()}
              className="w-full min-h-[40px]"
            >
              {waTesting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Sending...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 mr-1.5" /> Send Test
                </>
              )}
            </Button>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-[#3c4043] dark:text-[#bdc1c6] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={waConsent}
            onChange={(e) => setWaConsent(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-[#dadce0] text-emerald-600 focus:ring-emerald-500 cursor-pointer"
          />
          <span className="leading-relaxed">
            I consent to receive automated PDF edition deliveries and service alerts on this WhatsApp number. You can turn this off anytime.
          </span>
        </label>

        {waTestNotice && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              waTestNotice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200'
            }`}
          >
            {waTestNotice.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{waTestNotice.text}</span>
          </div>
        )}
      </Card>

      {/* 2. Optional Channel: Telegram Channels & Groups */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-[#1a73e8] text-white shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-black dark:text-white">
                  Telegram Channels &amp; Groups
                </h3>
                <Badge variant="default" className="text-[11px] font-semibold">
                  Optional
                </Badge>
                {tgEnabled && tgTargets.length > 0 ? (
                  <span className="text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] tabular-nums">
                    {tgTargets.length} {tgTargets.length === 1 ? 'target' : 'targets'} active
                  </span>
                ) : (
                  <span className="text-xs text-[#5f6368]">Inactive</span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#5f6368] dark:text-[#bdc1c6] mt-0.5">
                Automatically post every published edition PDF straight into your Telegram channels and reader groups with no per-message charges.
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-black dark:text-white cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={tgEnabled}
              onChange={(e) => setTgEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8] cursor-pointer"
            />
            <span>Enable Telegram</span>
          </label>
        </div>

        <div className="p-3.5 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#3c4043] dark:text-[#bdc1c6] space-y-1">
          <div className="font-semibold text-black dark:text-white">Quick 2-step setup</div>
          <p>
            1. Add{' '}
            <span className="font-mono font-semibold text-black dark:text-white">
              {serverStatus.telegramBotUsername ? `@${serverStatus.telegramBotUsername}` : 'our official publishing bot'}
            </span>{' '}
            as an Administrator with <strong>Post Messages</strong> permission in your Telegram channel or group.
          </p>
          <p>
            2. Enter your channel username (for example <span className="font-mono">@yourdailynews</span>) or group numeric chat ID (for example <span className="font-mono">-1001234567890</span>) below and click Add.
          </p>
        </div>

        {!serverStatus.telegramConfigured && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Your Telegram channels and groups can be saved now. Live posting activates once your platform administrator finishes connecting the publishing bot.
            </span>
          </div>
        )}

        {/* Add Telegram Target Row */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-4">
            <Input
              label="Label"
              placeholder="Morning Edition Channel"
              value={newTgLabel}
              onChange={(e) => setNewTgLabel(e.target.value)}
            />
          </div>
          <div className="sm:col-span-4">
            <Input
              label="Channel @Username or Chat ID"
              placeholder="@yourchannel or -100..."
              value={newTgChatId}
              onChange={(e) => setNewTgChatId(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#1f1f1f] dark:text-[#e8eaed] mb-1.5">
              Type
            </label>
            <select
              value={newTgType}
              onChange={(e) => setNewTgType(e.target.value as 'channel' | 'group')}
              className="w-full h-10 px-3 rounded-lg border border-[#dadce0] dark:border-[#5f6368] bg-white dark:bg-[#1a1c1e] text-xs font-medium text-black dark:text-white"
            >
              <option value="channel">Channel</option>
              <option value="group">Group</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleAddTelegramTarget}
              disabled={!newTgChatId.trim() || tgTargets.length >= MAX_TARGETS}
              className="w-full min-h-[40px]"
            >
              <Plus className="w-4 h-4 mr-1" /> Add
            </Button>
          </div>
        </div>

        {/* Configured Targets List */}
        {tgTargets.length > 0 ? (
          <div className="space-y-2">
            {tgTargets.map((target) => (
              <div
                key={target.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043] bg-white dark:bg-[#1f2124]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-black dark:text-white truncate">
                      {target.label}
                    </span>
                    <span className="text-[11px] uppercase tracking-wide text-[#5f6368] font-medium">
                      {target.type}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[#5f6368] dark:text-[#9aa0a6] truncate">
                    {target.chatId}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={tgTestingId === target.id}
                    onClick={() => handleTestTelegram(target)}
                  >
                    {tgTestingId === target.id ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5 mr-1" />
                    )}
                    Test
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleRemoveTelegramTarget(target.id)}
                    title="Remove destination"
                    className="p-2 rounded-lg text-[#5f6368] hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            No Telegram channels or groups added yet. You can add up to {MAX_TARGETS} destinations.
          </p>
        )}

        {tgTestNotice && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              tgTestNotice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200'
            }`}
          >
            {tgTestNotice.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{tgTestNotice.text}</span>
          </div>
        )}
      </Card>

      {/* 3. Automation Schedule Triggers & Save Footer */}
      <Card
        title="Delivery Schedule"
        footer={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-[#5f6368]">
              Changes apply to all future editions generated for your publication.
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Save className="w-4 h-4" />}
              isLoading={isSaving}
              onClick={handleSave}
              className="w-full sm:w-auto"
            >
              Save Delivery Settings
            </Button>
          </div>
        }
      >
        <div className="p-4 sm:p-6 space-y-3.5">
          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onNightlyEdition}
              onChange={(e) => setOnNightlyEdition(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
            />
            <div>
              <div className="text-xs sm:text-sm font-semibold text-black dark:text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#1a73e8]" />
                <span>Scheduled Edition Dispatch</span>
              </div>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                Deliver automatically at 5:00 AM IST for morning editions (overnight run) and 6:00 PM IST for evening editions (3:05 PM run).
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onManualRegeneration}
              onChange={(e) => setOnManualRegeneration(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
            />
            <div>
              <div className="text-xs sm:text-sm font-semibold text-black dark:text-white">
                Manual Edition Exports
              </div>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                Deliver automatically whenever you compile or regenerate an edition from Print Edition Desk.
              </p>
            </div>
          </label>
        </div>
      </Card>

      {/* 4. Recent Delivery Logs */}
      <Card
        title="Recent Deliveries"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAll()}
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
          </Button>
        }
      >
        {logs.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5f6368]">
            No delivery activity yet. Send a test message or generate an edition PDF to view status history here.
          </div>
        ) : (
          <DataTable
            data={logs}
            keyExtractor={(row) => row.id}
            columns={[
              {
                key: 'sentAt',
                header: 'Time',
                render: (row) => (
                  <span className="text-xs text-[#3c4043] dark:text-[#bdc1c6] whitespace-nowrap tabular-nums">
                    {new Date(row.sentAt).toLocaleString()}
                  </span>
                ),
              },
              {
                key: 'channel',
                header: 'Channel',
                render: (row) => (
                  <span className="text-xs font-semibold capitalize text-black dark:text-white whitespace-nowrap">
                    {row.channel}
                  </span>
                ),
              },
              {
                key: 'target',
                header: 'Destination',
                render: (row) => (
                  <div className="min-w-[140px]">
                    <div className="text-xs font-medium text-black dark:text-white truncate">
                      {row.targetLabel || row.target}
                    </div>
                    <div className="text-[11px] font-mono text-[#5f6368] truncate">{row.target}</div>
                  </div>
                ),
              },
              {
                key: 'edition',
                header: 'Edition',
                render: (row) => (
                  <div className="text-xs text-[#3c4043] dark:text-[#bdc1c6] whitespace-nowrap">
                    {row.brandName} · {row.editionDate}
                  </div>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                render: (row) => (
                  <div className="space-y-0.5">
                    <span
                      className={`text-xs font-bold ${
                        row.status === 'SENT'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : row.status === 'FAILED'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {row.status}
                    </span>
                    {row.errorMessage && (
                      <div className="text-[11px] text-[#5f6368] max-w-[220px] truncate" title={row.errorMessage}>
                        {row.errorMessage}
                      </div>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>
    </div>
  );
};
