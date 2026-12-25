/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side Edition Delivery Engine for Local/Preview Express Server (server.ts)
 * Mirrors functions/editionDelivery.js behavior for /api/delivery/* endpoints.
 * SERVER-ONLY MODULE: Never import from browser client bundles.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import type {
  DeliveryServerStatus,
  EditionDeliveryLog,
  EditionDeliverySettings,
  TelegramTargetConfig,
} from '../types/editionDelivery';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');
const SETTINGS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'edition_delivery_settings.json');
const LOGS_FILE = path.resolve(WORKSPACE_ROOT, 'data', 'edition_delivery_logs.json');

const ALLOWED_PDF_HOSTS = new Set([
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
]);
const ALLOWED_STORAGE_BUCKETS = new Set([
  'alfa-news-service-test-project.firebasestorage.app',
  'alfa-news-service-test-project.appspot.com',
]);

const MAX_TELEGRAM_TARGETS = 15;
const TEST_COOLDOWN_MS = 10 * 1000;
const testCooldownMap = new Map<string, number>();

function ensureDataDir(): void {
  const dir = path.dirname(SETTINGS_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function readSettingsMap(): Record<string, EditionDeliverySettings> {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSettingsMap(map: Record<string, EditionDeliverySettings>): void {
  ensureDataDir();
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function readLogsList(): EditionDeliveryLog[] {
  try {
    if (!fs.existsSync(LOGS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(LOGS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function appendLog(entry: Omit<EditionDeliveryLog, 'id' | 'sentAt'>): EditionDeliveryLog {
  const log: EditionDeliveryLog = {
    ...entry,
    id: `dlv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    sentAt: new Date().toISOString(),
  };
  const next = [log, ...readLogsList()].slice(0, 500);
  ensureDataDir();
  fs.writeFileSync(LOGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return log;
}

function getWhatsAppConfig() {
  const accessToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const apiVersion =
    String(process.env.WHATSAPP_API_VERSION || 'v22.0')
      .trim()
      .replace(/[^a-zA-Z0-9.]/g, '') || 'v22.0';
  const templateName = String(process.env.WHATSAPP_TEMPLATE_NAME || 'edition_pdf_delivery').trim();
  const templateLanguage = String(process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en').trim() || 'en';
  return {
    configured: Boolean(accessToken && phoneNumberId && templateName),
    accessToken,
    phoneNumberId,
    apiVersion,
    templateName,
    templateLanguage,
  };
}

function getTelegramConfig() {
  const botToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const rawUsername = String(process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@+/, '');
  const botUsername = /^[a-zA-Z0-9_]{3,64}$/.test(rawUsername) ? rawUsername : '';
  return {
    configured: Boolean(botToken),
    botToken,
    botUsername,
  };
}

export function getDeliveryServerStatus(): DeliveryServerStatus {
  const wa = getWhatsAppConfig();
  const tg = getTelegramConfig();
  return {
    whatsappConfigured: wa.configured,
    telegramConfigured: tg.configured,
    telegramBotUsername: tg.botUsername,
  };
}

function sanitizeShortText(raw: unknown, maxLen = 120): string {
  return String(raw || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeWhatsappNumber(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 && /^[6-9]/.test(digits)) digits = `91${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function maskPhoneNumber(digits: string): string {
  const clean = String(digits || '').replace(/\D+/g, '');
  if (clean.length < 6) return clean;
  const country = clean.length > 10 ? `+${clean.slice(0, clean.length - 10)} ` : '';
  return `${country}••••• ${clean.slice(-4)}`;
}

function normalizeTelegramChatId(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let val = String(raw).trim();
  if (!val) return null;
  const tmeMatch = val.match(/^https?:\/\/(?:www\.)?t\.me\/([a-zA-Z0-9_]{4,64})\/?$/i);
  if (tmeMatch) val = `@${tmeMatch[1]}`;
  if (val.startsWith('@')) {
    return /^@[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(val) ? val : null;
  }
  return /^-?\d{5,20}$/.test(val) ? val : null;
}

function isAllowedPdfUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_PDF_HOSTS.has(host)) return false;
    const pathName = parsed.pathname || '';
    if (host === 'firebasestorage.googleapis.com') {
      const m = pathName.match(/^\/v0\/b\/([^/]+)\/o\//);
      return Boolean(m && ALLOWED_STORAGE_BUCKETS.has(decodeURIComponent(m[1])));
    }
    if (host === 'storage.googleapis.com') {
      const parts = pathName.split('/').filter(Boolean);
      return Boolean(parts[0] && ALLOWED_STORAGE_BUCKETS.has(decodeURIComponent(parts[0])));
    }
    return false;
  } catch {
    return false;
  }
}

function formatTelegramError(rawDesc: string): string {
  const lower = String(rawDesc || '').toLowerCase();
  if (lower.includes('chat not found')) {
    return 'Telegram channel/group not found. Double-check the @username or numeric chat ID and make sure the bot was added.';
  }
  if (lower.includes('not enough rights') || lower.includes('forbidden') || lower.includes('kicked')) {
    return 'The publishing bot needs Admin permission with Post Messages enabled in this Telegram channel/group.';
  }
  if (lower.includes('failed to get http url content') || lower.includes('wrong file identifier')) {
    return "Telegram could not fetch this PDF URL (file may exceed Telegram's 20 MB URL fetch limit).";
  }
  return sanitizeShortText(rawDesc || 'Telegram delivery failed.', 300);
}

function buildSafePdfFilename(brandName: string, editionDate: string): string {
  const safeBrand =
    String(brandName || 'Edition')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'Edition';
  const safeDate =
    String(editionDate || '').replace(/[^0-9-]/g, '').slice(0, 12) || new Date().toISOString().slice(0, 10);
  return `${safeBrand}-${safeDate}.pdf`;
}

async function sendWhatsAppMessage(params: {
  phoneNumber: string;
  pdfUrl?: string;
  brandName: string;
  editionDate?: string;
  pageCount?: number;
  isTest?: boolean;
}): Promise<{ status: 'SENT' | 'SKIPPED' | 'FAILED'; providerMessageId?: string; errorMessage?: string }> {
  const cfg = getWhatsAppConfig();
  if (!cfg.configured) {
    return {
      status: 'SKIPPED',
      errorMessage: 'WhatsApp Cloud API credentials are not configured on the server yet.',
    };
  }
  const toDigits = normalizeWhatsappNumber(params.phoneNumber);
  if (!toDigits) {
    return { status: 'FAILED', errorMessage: 'Invalid recipient WhatsApp number.' };
  }
  const safeBrand = sanitizeShortText(params.brandName || 'Your Newspaper', 80);
  const safeDate = sanitizeShortText(params.editionDate || new Date().toISOString().slice(0, 10), 24);
  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;

  let payload: Record<string, unknown>;
  if (params.isTest || !params.pdfUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'text',
      text: {
        preview_url: false,
        body: `YouPress Edition Delivery Test: Your WhatsApp number is connected and ready to receive automated PDF editions for ${safeBrand}.`,
      },
    };
  } else {
    if (!isAllowedPdfUrl(params.pdfUrl)) {
      return { status: 'FAILED', errorMessage: 'Blocked invalid PDF URL host for WhatsApp delivery.' };
    }
    const metaLabel = params.pageCount ? `${safeDate} (${Number(params.pageCount)} pages)` : safeDate;
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'template',
      template: {
        name: cfg.templateName,
        language: { code: cfg.templateLanguage },
        components: [
          {
            type: 'header',
            parameters: [
              {
                type: 'document',
                document: {
                  link: params.pdfUrl,
                  filename: buildSafePdfFilename(safeBrand, safeDate),
                },
              },
            ],
          },
          {
            type: 'body',
            parameters: [
              { type: 'text', text: safeBrand },
              { type: 'text', text: metaLabel },
            ],
          },
        ],
      },
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const json = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok) {
      return {
        status: 'FAILED',
        errorMessage: sanitizeShortText(json?.error?.message || `Meta Graph API returned HTTP ${resp.status}`, 300),
      };
    }
    return {
      status: 'SENT',
      providerMessageId: String(json?.messages?.[0]?.id || '').slice(0, 128),
    };
  } catch (err: any) {
    return {
      status: 'FAILED',
      errorMessage: sanitizeShortText(err?.message || 'WhatsApp API request failed.', 300),
    };
  }
}

async function sendTelegramMessage(params: {
  chatId: string;
  pdfUrl?: string;
  brandName: string;
  editionDate?: string;
  pageCount?: number;
  storyCount?: number;
  isTest?: boolean;
}): Promise<{ status: 'SENT' | 'SKIPPED' | 'FAILED'; providerMessageId?: string; errorMessage?: string }> {
  const cfg = getTelegramConfig();
  if (!cfg.configured) {
    return {
      status: 'SKIPPED',
      errorMessage: 'Telegram Bot token is not configured on the server yet.',
    };
  }
  const normalizedChat = normalizeTelegramChatId(params.chatId);
  if (!normalizedChat) {
    return { status: 'FAILED', errorMessage: 'Invalid Telegram channel username or chat ID.' };
  }
  const safeBrand = sanitizeShortText(params.brandName || 'Newspaper Edition', 80);
  const safeDate = sanitizeShortText(params.editionDate || new Date().toISOString().slice(0, 10), 24);
  const method = params.isTest || !params.pdfUrl ? 'sendMessage' : 'sendDocument';
  const endpoint = `https://api.telegram.org/bot${cfg.botToken}/${method}`;

  let payload: Record<string, unknown>;
  if (method === 'sendMessage') {
    payload = {
      chat_id: normalizedChat,
      text: `YouPress Edition Delivery Test\n${safeBrand} is connected and ready to receive automated PDF editions in this channel/group.`,
      disable_web_page_preview: true,
    };
  } else {
    if (!params.pdfUrl || !isAllowedPdfUrl(params.pdfUrl)) {
      return { status: 'FAILED', errorMessage: 'Blocked invalid PDF URL host for Telegram delivery.' };
    }
    const details = [
      safeBrand,
      `Date: ${safeDate}`,
      params.pageCount ? `${Number(params.pageCount)} pages` : '',
      params.storyCount ? `${Number(params.storyCount)} stories` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    payload = {
      chat_id: normalizedChat,
      document: params.pdfUrl,
      caption: `${details}\nPublished via YouPress`,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const json = (await resp.json().catch(() => ({}))) as any;
    if (!resp.ok || !json?.ok) {
      return {
        status: 'FAILED',
        errorMessage: formatTelegramError(json?.description || `Telegram API returned HTTP ${resp.status}`),
      };
    }
    return {
      status: 'SENT',
      providerMessageId: json?.result?.message_id != null ? String(json.result.message_id) : '',
    };
  } catch (err: any) {
    return {
      status: 'FAILED',
      errorMessage: sanitizeShortText(err?.message || 'Telegram API request failed.', 300),
    };
  }
}

export function handleGetDeliverySettings(req: Request & { verifiedCaller?: { uid: string } }, res: Response) {
  const uid = req.verifiedCaller?.uid;
  if (!uid) return res.status(401).json({ error: 'Authentication required.' });
  const map = readSettingsMap();
  const logs = readLogsList()
    .filter((l) => l.uid === uid)
    .slice(0, 25);
  return res.json({
    success: true,
    settings: map[uid] || null,
    logs,
    serverStatus: getDeliveryServerStatus(),
  });
}

export function handleSaveDeliverySettings(req: Request & { verifiedCaller?: { uid: string } }, res: Response) {
  const uid = req.verifiedCaller?.uid;
  if (!uid) return res.status(401).json({ error: 'Authentication required.' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const waIn = body.whatsapp && typeof body.whatsapp === 'object' ? body.whatsapp : {};
  const tgIn = body.telegram && typeof body.telegram === 'object' ? body.telegram : {};
  const trIn = body.triggers && typeof body.triggers === 'object' ? body.triggers : {};

  const map = readSettingsMap();
  const existing = map[uid] || null;

  let phoneNumber = '';
  if (typeof waIn.phoneNumber === 'string' && waIn.phoneNumber.trim()) {
    const normalized = normalizeWhatsappNumber(waIn.phoneNumber);
    if (!normalized) {
      return res.status(400).json({ error: 'Please enter a valid WhatsApp mobile number (e.g. +91 98765 43210).' });
    }
    phoneNumber = normalized;
  }

  const waEnabled = Boolean(waIn.enabled);
  const waConsentGranted = Boolean(waIn.consentGranted);
  if (waEnabled && !phoneNumber) {
    return res.status(400).json({ error: 'WhatsApp number is required when WhatsApp delivery is enabled.' });
  }
  if (waEnabled && !waConsentGranted) {
    return res.status(400).json({ error: 'Please confirm opt-in consent before enabling automatic WhatsApp delivery.' });
  }

  const rawTargets = Array.isArray(tgIn.targets) ? tgIn.targets : [];
  if (rawTargets.length > MAX_TELEGRAM_TARGETS) {
    return res.status(400).json({ error: `You can configure up to ${MAX_TELEGRAM_TARGETS} Telegram channels or groups.` });
  }

  const targets: TelegramTargetConfig[] = [];
  const seen = new Set<string>();
  for (const item of rawTargets) {
    if (!item || typeof item !== 'object') continue;
    const rawChat = String(item.chatId || '').trim();
    if (!rawChat) continue;
    const normalizedChat = normalizeTelegramChatId(rawChat);
    if (!normalizedChat) {
      return res.status(400).json({
        error: `Invalid Telegram handle or chat ID: "${sanitizeShortText(rawChat, 64)}". Use @channelname or a numeric ID like -1001234567890.`,
      });
    }
    const key = normalizedChat.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rawId = typeof item.id === 'string' ? item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
    targets.push({
      id: rawId || `tg_${crypto.randomBytes(6).toString('hex')}`,
      label: sanitizeShortText(item.label || normalizedChat, 80) || normalizedChat,
      chatId: normalizedChat,
      type: item.type === 'group' ? 'group' : 'channel',
    });
  }

  const nowIso = new Date().toISOString();
  const record: EditionDeliverySettings = {
    uid,
    tenantId: sanitizeShortText(body.tenantId || existing?.tenantId || `tenant_${uid}`, 80),
    whatsapp: {
      enabled: waEnabled,
      phoneNumber,
      consentGranted: waConsentGranted,
      ...(waConsentGranted ? { consentedAt: existing?.whatsapp?.consentedAt || nowIso } : {}),
    },
    telegram: {
      enabled: Boolean(tgIn.enabled),
      targets,
    },
    triggers: {
      onNightlyEdition: trIn.onNightlyEdition !== false,
      onManualRegeneration: trIn.onManualRegeneration !== false,
    },
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  map[uid] = record;
  writeSettingsMap(map);

  return res.json({
    success: true,
    settings: record,
    serverStatus: getDeliveryServerStatus(),
  });
}

export async function handleTestDelivery(req: Request & { verifiedCaller?: { uid: string } }, res: Response) {
  const uid = req.verifiedCaller?.uid;
  if (!uid) return res.status(401).json({ error: 'Authentication required.' });

  const map = readSettingsMap();
  const settings = map[uid];
  const channel = req.body?.channel === 'telegram' ? 'telegram' : 'whatsapp';
  const brandName = sanitizeShortText(req.body?.brandName || 'Your Publication', 80);

  let validatedPhone = '';
  let validatedChat = '';
  if (channel === 'whatsapp') {
    validatedPhone = normalizeWhatsappNumber(req.body?.phoneNumber || settings?.whatsapp?.phoneNumber || '') || '';
    if (!validatedPhone) {
      return res.status(400).json({ error: 'Please enter a valid WhatsApp number first.' });
    }
  } else {
    validatedChat = normalizeTelegramChatId(req.body?.chatId || '') || '';
    if (!validatedChat) {
      return res.status(400).json({ error: 'Please provide a valid Telegram @channelname or numeric chat ID.' });
    }
  }

  const lastTs = testCooldownMap.get(uid) || 0;
  if (Date.now() - lastTs < TEST_COOLDOWN_MS) {
    return res.status(429).json({ error: 'Please wait a few seconds before sending another test message.' });
  }
  testCooldownMap.set(uid, Date.now());

  if (channel === 'whatsapp') {
    const normalized = validatedPhone;
    const result = await sendWhatsAppMessage({
      phoneNumber: normalized,
      brandName,
      isTest: true,
    });
    const log = appendLog({
      uid,
      tenantId: settings?.tenantId || `tenant_${uid}`,
      brandId: 'test',
      brandName,
      editionDate: new Date().toISOString().slice(0, 10),
      source: 'test',
      channel: 'whatsapp',
      target: maskPhoneNumber(normalized),
      targetLabel: 'WhatsApp Test',
      status: result.status,
      ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}),
      ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}),
    });
    return res.status(result.status === 'FAILED' ? 502 : 200).json({
      success: result.status === 'SENT',
      status: result.status,
      message:
        result.status === 'SENT'
          ? 'Test message sent to your WhatsApp number.'
          : result.errorMessage || 'WhatsApp test skipped.',
      log,
      serverStatus: getDeliveryServerStatus(),
    });
  }

  const normalizedChat = validatedChat;
  const result = await sendTelegramMessage({
    chatId: normalizedChat,
    brandName,
    isTest: true,
  });
  const log = appendLog({
    uid,
    tenantId: settings?.tenantId || `tenant_${uid}`,
    brandId: 'test',
    brandName,
    editionDate: new Date().toISOString().slice(0, 10),
    source: 'test',
    channel: 'telegram',
    target: normalizedChat,
    targetLabel: sanitizeShortText(req.body?.label || normalizedChat, 80),
    status: result.status,
    ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}),
    ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}),
  });
  return res.status(result.status === 'FAILED' ? 502 : 200).json({
    success: result.status === 'SENT',
    status: result.status,
    message:
      result.status === 'SENT'
        ? `Test message posted to ${normalizedChat}.`
        : result.errorMessage || 'Telegram test skipped.',
    log,
    serverStatus: getDeliveryServerStatus(),
  });
}

export async function handleManualDispatch(req: Request & { verifiedCaller?: { uid: string } }, res: Response) {
  const uid = req.verifiedCaller?.uid;
  if (!uid) return res.status(401).json({ error: 'Authentication required.' });

  const pdfUrl = String(req.body?.pdfUrl || '').trim();
  if (!pdfUrl || !isAllowedPdfUrl(pdfUrl)) {
    return res.status(400).json({ error: 'No valid cloud PDF URL is available for dispatch.' });
  }

  const map = readSettingsMap();
  const settings = map[uid];
  if (!settings) {
    return res.status(400).json({ error: 'Configure WhatsApp or Telegram delivery in Settings first.' });
  }

  const brandId = sanitizeShortText(req.body?.brandId || 'default', 80);
  const brandName = sanitizeShortText(req.body?.brandName || 'Newspaper Edition', 120);
  const editionDate = sanitizeShortText(req.body?.editionDate || new Date().toISOString().slice(0, 10), 20);
  const pageCount = Number(req.body?.pageCount) || undefined;
  const storyCount = Number(req.body?.storyCount) || undefined;

  const summary = {
    whatsapp: { attempted: false, status: 'SKIPPED' as 'SENT' | 'SKIPPED' | 'FAILED' },
    telegram: { attempted: false, sent: 0, failed: 0, skipped: 0 },
  };

  const tasks: Promise<void>[] = [];

  if (settings.whatsapp?.enabled && settings.whatsapp?.consentGranted && settings.whatsapp?.phoneNumber) {
    summary.whatsapp.attempted = true;
    tasks.push(
      (async () => {
        const result = await sendWhatsAppMessage({
          phoneNumber: settings.whatsapp.phoneNumber,
          pdfUrl,
          brandName,
          editionDate,
          pageCount,
          isTest: false,
        });
        summary.whatsapp.status = result.status;
        appendLog({
          uid,
          tenantId: settings.tenantId || `tenant_${uid}`,
          brandId,
          brandName,
          editionDate,
          source: 'manual',
          channel: 'whatsapp',
          target: maskPhoneNumber(settings.whatsapp.phoneNumber),
          targetLabel: 'Publisher WhatsApp',
          status: result.status,
          pdfUrl,
          ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}),
          ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}),
        });
      })()
    );
  }

  if (settings.telegram?.enabled && Array.isArray(settings.telegram.targets) && settings.telegram.targets.length > 0) {
    summary.telegram.attempted = true;
    for (const target of settings.telegram.targets.slice(0, MAX_TELEGRAM_TARGETS)) {
      tasks.push(
        (async () => {
          const result = await sendTelegramMessage({
            chatId: target.chatId,
            pdfUrl,
            brandName,
            editionDate,
            pageCount,
            storyCount,
            isTest: false,
          });
          if (result.status === 'SENT') summary.telegram.sent += 1;
          else if (result.status === 'FAILED') summary.telegram.failed += 1;
          else summary.telegram.skipped += 1;
          appendLog({
            uid,
            tenantId: settings.tenantId || `tenant_${uid}`,
            brandId,
            brandName,
            editionDate,
            source: 'manual',
            channel: 'telegram',
            target: target.chatId,
            targetLabel: target.label || target.chatId,
            status: result.status,
            pdfUrl,
            ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}),
            ...(result.errorMessage ? { errorMessage: result.errorMessage } : {}),
          });
        })()
      );
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }

  return res.json({
    success: true,
    summary,
    serverStatus: getDeliveryServerStatus(),
  });
}
