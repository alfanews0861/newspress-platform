/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Automated Edition PDF Delivery Engine (WhatsApp Cloud API + Telegram Bot API)
 *
 * - Primary channel: Official Meta WhatsApp Business Cloud API (utility document template)
 * - Secondary channel: Official Telegram Bot API (channels & groups, unlimited size up to 50MB URL / 20MB direct)
 * - Uses strict server-side env vars (never exposed to browser clients)
 * - Never throws or blocks PDF generation pipelines
 */

const crypto = require('crypto');
const { onRequest } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });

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

function getDeliveryDb(providedDb) {
  if (providedDb) return providedDb;
  return admin.firestore();
}

function getWhatsAppConfig() {
  const accessToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const apiVersion = String(process.env.WHATSAPP_API_VERSION || 'v22.0').trim().replace(/[^a-zA-Z0-9.]/g, '') || 'v22.0';
  const templateName = String(process.env.WHATSAPP_TEMPLATE_NAME || 'edition_pdf_delivery').trim();
  const templateLanguage = String(process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en').trim() || 'en';
  const configured = Boolean(accessToken && phoneNumberId && templateName);
  return {
    configured,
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

/**
 * Normalizes a phone number into digits-only E.164 format (defaulting 10-digit numbers to India +91).
 * Returns null if invalid.
 */
function normalizeWhatsappNumber(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let digits = String(raw).replace(/\D+/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    digits = `91${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function maskPhoneNumber(digits) {
  const clean = String(digits || '').replace(/\D+/g, '');
  if (clean.length < 6) return clean;
  const country = clean.length > 10 ? `+${clean.slice(0, clean.length - 10)} ` : '';
  const tail = clean.slice(-4);
  return `${country}••••• ${tail}`;
}

/**
 * Validates and normalizes a Telegram channel username (@mychannel) or numeric group/channel chat ID (-100...).
 */
function normalizeTelegramChatId(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let val = String(raw).trim();
  if (!val) return null;

  // Support pasting t.me/channelname links cleanly
  const tmeMatch = val.match(/^https?:\/\/(?:www\.)?t\.me\/([a-zA-Z0-9_]{4,64})\/?$/i);
  if (tmeMatch) {
    val = `@${tmeMatch[1]}`;
  }

  if (val.startsWith('@')) {
    if (!/^@[a-zA-Z][a-zA-Z0-9_]{3,63}$/.test(val)) return null;
    return val;
  }

  if (/^-?\d{5,20}$/.test(val)) {
    return val;
  }

  return null;
}

function isAllowedPdfUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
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

function formatTelegramError(rawDesc) {
  const desc = String(rawDesc || '').trim();
  const lower = desc.toLowerCase();
  if (lower.includes('chat not found')) {
    return 'Telegram channel/group not found. Double-check the @username or numeric chat ID and make sure the bot was added.';
  }
  if (lower.includes('not enough rights') || lower.includes('forbidden') || lower.includes('kicked')) {
    return 'The publishing bot needs Admin permission with Post Messages enabled in this Telegram channel/group.';
  }
  if (lower.includes('failed to get http url content') || lower.includes('wrong file identifier')) {
    return 'Telegram could not fetch this PDF URL (file may exceed Telegram\'s 20 MB URL fetch limit).';
  }
  return sanitizeShortText(desc || 'Telegram delivery failed.', 300);
}

function sanitizeShortText(raw, maxLen = 120) {
  return String(raw || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function buildSafePdfFilename(brandName, editionDate) {
  const safeBrand = String(brandName || 'Edition')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'Edition';
  const safeDate = String(editionDate || '').replace(/[^0-9-]/g, '').slice(0, 12) || new Date().toISOString().slice(0, 10);
  return `${safeBrand}-${safeDate}.pdf`;
}

function sanitizeDeliverySettingsPayload(raw, existing) {
  const nowIso = new Date().toISOString();
  const body = raw && typeof raw === 'object' ? raw : {};
  const waIn = body.whatsapp && typeof body.whatsapp === 'object' ? body.whatsapp : {};
  const tgIn = body.telegram && typeof body.telegram === 'object' ? body.telegram : {};
  const trIn = body.triggers && typeof body.triggers === 'object' ? body.triggers : {};

  let phoneNumber = '';
  if (typeof waIn.phoneNumber === 'string' && waIn.phoneNumber.trim()) {
    const normalized = normalizeWhatsappNumber(waIn.phoneNumber);
    if (!normalized) {
      return { error: 'Please enter a valid WhatsApp mobile number (e.g. +91 98765 43210).' };
    }
    phoneNumber = normalized;
  }

  const waEnabled = Boolean(waIn.enabled);
  const waConsentGranted = Boolean(waIn.consentGranted);
  if (waEnabled && !phoneNumber) {
    return { error: 'WhatsApp number is required when WhatsApp delivery is enabled.' };
  }
  if (waEnabled && !waConsentGranted) {
    return { error: 'Please confirm opt-in consent before enabling automatic WhatsApp delivery.' };
  }

  const rawTargets = Array.isArray(tgIn.targets) ? tgIn.targets : [];
  if (rawTargets.length > MAX_TELEGRAM_TARGETS) {
    return { error: `You can configure up to ${MAX_TELEGRAM_TARGETS} Telegram channels or groups.` };
  }

  const targets = [];
  const seenChatIds = new Set();
  for (let i = 0; i < rawTargets.length; i += 1) {
    const item = rawTargets[i];
    if (!item || typeof item !== 'object') continue;
    const rawChat = String(item.chatId || '').trim();
    if (!rawChat) continue;
    const normalizedChat = normalizeTelegramChatId(rawChat);
    if (!normalizedChat) {
      return {
        error: `Invalid Telegram handle or chat ID: "${sanitizeShortText(rawChat, 64)}". Use @channelname or a numeric ID like -1001234567890.`,
      };
    }
    const dedupeKey = normalizedChat.toLowerCase();
    if (seenChatIds.has(dedupeKey)) continue;
    seenChatIds.add(dedupeKey);

    const safeType = item.type === 'group' ? 'group' : 'channel';
    const rawId = typeof item.id === 'string' ? item.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
    targets.push({
      id: rawId || `tg_${crypto.randomBytes(6).toString('hex')}`,
      label: sanitizeShortText(item.label || normalizedChat, 80) || normalizedChat,
      chatId: normalizedChat,
      type: safeType,
    });
  }

  const tgEnabled = Boolean(tgIn.enabled);
  const existingConsentedAt = existing?.whatsapp?.consentedAt;
  const consentedAt = waConsentGranted
    ? (existingConsentedAt || nowIso)
    : undefined;

  return {
    data: {
      whatsapp: {
        enabled: waEnabled,
        phoneNumber,
        consentGranted: waConsentGranted,
        ...(consentedAt ? { consentedAt } : {}),
      },
      telegram: {
        enabled: tgEnabled,
        targets,
      },
      triggers: {
        onNightlyEdition: trIn.onNightlyEdition !== false,
        onManualRegeneration: trIn.onManualRegeneration !== false,
      },
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    },
  };
}

/**
 * Sends a single edition PDF (or text test) through the official Meta WhatsApp Business Cloud API.
 */
async function sendWhatsAppDocument({
  phoneNumber,
  pdfUrl,
  brandName,
  editionDate,
  pageCount,
  isTest = false,
}) {
  const cfg = getWhatsAppConfig();
  if (!cfg.configured) {
    return {
      status: 'SKIPPED',
      errorMessage: 'WhatsApp Cloud API credentials are not configured on the server yet.',
    };
  }

  const toDigits = normalizeWhatsappNumber(phoneNumber);
  if (!toDigits) {
    return {
      status: 'FAILED',
      errorMessage: 'Invalid recipient WhatsApp number.',
    };
  }

  const safeBrand = sanitizeShortText(brandName || 'Your Newspaper', 80);
  const safeDate = sanitizeShortText(editionDate || new Date().toISOString().slice(0, 10), 24);
  const endpoint = `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;

  let payload;
  if (isTest || !pdfUrl) {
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
    if (!isAllowedPdfUrl(pdfUrl)) {
      return {
        status: 'FAILED',
        errorMessage: 'Blocked invalid PDF URL host for WhatsApp delivery.',
      };
    }
    const fileName = buildSafePdfFilename(safeBrand, safeDate);
    const metaLabel = pageCount ? `${safeDate} (${Number(pageCount)} pages)` : safeDate;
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
                  link: pdfUrl,
                  filename: fileName,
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

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const apiErr = json?.error?.message || `Meta Graph API returned HTTP ${resp.status}`;
      return {
        status: 'FAILED',
        errorMessage: sanitizeShortText(apiErr, 300),
      };
    }

    const messageId = json?.messages?.[0]?.id || '';
    return {
      status: 'SENT',
      providerMessageId: String(messageId).slice(0, 128),
    };
  } catch (err) {
    return {
      status: 'FAILED',
      errorMessage: sanitizeShortText(err?.message || 'WhatsApp API request failed.', 300),
    };
  }
}

/**
 * Sends a single edition PDF (or text test) through the official Telegram Bot API.
 */
async function sendTelegramDocument({
  chatId,
  pdfUrl,
  brandName,
  editionDate,
  pageCount,
  storyCount,
  isTest = false,
}) {
  const cfg = getTelegramConfig();
  if (!cfg.configured) {
    return {
      status: 'SKIPPED',
      errorMessage: 'Telegram Bot token is not configured on the server yet.',
    };
  }

  const normalizedChat = normalizeTelegramChatId(chatId);
  if (!normalizedChat) {
    return {
      status: 'FAILED',
      errorMessage: 'Invalid Telegram channel username or chat ID.',
    };
  }

  const safeBrand = sanitizeShortText(brandName || 'Newspaper Edition', 80);
  const safeDate = sanitizeShortText(editionDate || new Date().toISOString().slice(0, 10), 24);
  const details = [
    safeBrand,
    `Date: ${safeDate}`,
    pageCount ? `${Number(pageCount)} pages` : '',
    storyCount ? `${Number(storyCount)} stories` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const method = isTest || !pdfUrl ? 'sendMessage' : 'sendDocument';
  const endpoint = `https://api.telegram.org/bot${cfg.botToken}/${method}`;

  let payload;
  if (method === 'sendMessage') {
    payload = {
      chat_id: normalizedChat,
      text: `YouPress Edition Delivery Test\n${safeBrand} is connected and ready to receive automated PDF editions in this channel/group.`,
      disable_web_page_preview: true,
    };
  } else {
    if (!isAllowedPdfUrl(pdfUrl)) {
      return {
        status: 'FAILED',
        errorMessage: 'Blocked invalid PDF URL host for Telegram delivery.',
      };
    }
    payload = {
      chat_id: normalizedChat,
      document: pdfUrl,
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

    const json = await resp.json().catch(() => ({}));
    if (!resp.ok || !json?.ok) {
      const apiErr = json?.description || `Telegram API returned HTTP ${resp.status}`;
      return {
        status: 'FAILED',
        errorMessage: formatTelegramError(apiErr),
      };
    }

    return {
      status: 'SENT',
      providerMessageId: json?.result?.message_id != null ? String(json.result.message_id) : '',
    };
  } catch (err) {
    return {
      status: 'FAILED',
      errorMessage: sanitizeShortText(err?.message || 'Telegram API request failed.', 300),
    };
  }
}

async function writeDeliveryLog(db, entry) {
  try {
    const logId = `dlv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const docData = {
      id: logId,
      uid: String(entry.uid || ''),
      tenantId: String(entry.tenantId || `tenant_${entry.uid}`),
      brandId: sanitizeShortText(entry.brandId || 'default', 80),
      brandName: sanitizeShortText(entry.brandName || 'Newspaper', 120),
      editionDate: sanitizeShortText(entry.editionDate || new Date().toISOString().slice(0, 10), 20),
      source: entry.source === 'nightly_auto' || entry.source === 'test' ? entry.source : 'manual',
      channel: entry.channel === 'telegram' ? 'telegram' : 'whatsapp',
      target: sanitizeShortText(entry.target || '', 100),
      ...(entry.targetLabel ? { targetLabel: sanitizeShortText(entry.targetLabel, 80) } : {}),
      status: entry.status === 'SENT' || entry.status === 'FAILED' ? entry.status : 'SKIPPED',
      ...(entry.providerMessageId ? { providerMessageId: sanitizeShortText(entry.providerMessageId, 128) } : {}),
      ...(entry.errorMessage ? { errorMessage: sanitizeShortText(entry.errorMessage, 320) } : {}),
      ...(entry.pdfUrl && isAllowedPdfUrl(entry.pdfUrl) ? { pdfUrl: entry.pdfUrl } : {}),
      sentAt: new Date().toISOString(),
    };
    await db.collection('editionDeliveryLogs').doc(logId).set(docData);
    return docData;
  } catch (err) {
    console.warn('[editionDelivery] Failed to write delivery log:', err?.message || err);
    return null;
  }
}

/**
 * Main non-blocking dispatcher invoked automatically after PDF generation
 * (both manual renderEditionPdf and overnight processNightlyEpaperJob).
 */
async function dispatchEditionDeliveries({
  db: providedDb,
  uid,
  tenantId,
  brandId,
  brandName,
  editionDate,
  pdfUrl,
  pageCount,
  storyCount,
  source = 'manual',
  forceSend = false,
  skipWhatsapp = false,
  skipTelegramChatIds = [],
}) {
  const skipTgSet = new Set(
    (Array.isArray(skipTelegramChatIds) ? skipTelegramChatIds : []).map((id) => String(id || '').toLowerCase())
  );
  const summary = {
    whatsapp: { attempted: false, status: skipWhatsapp ? 'SENT' : 'SKIPPED' },
    telegram: {
      attempted: false,
      sent: 0,
      failed: 0,
      skipped: 0,
      sentTargets: Array.from(skipTgSet),
    },
  };

  if (!uid || !pdfUrl) return summary;

  try {
    const db = getDeliveryDb(providedDb);
    const snap = await db.collection('editionDeliverySettings').doc(String(uid)).get();
    if (!snap.exists) return summary;

    const settings = snap.data() || {};
    const triggers = settings.triggers || {};
    if (!forceSend) {
      if (source === 'nightly_auto' && triggers.onNightlyEdition === false) return summary;
      if (source === 'manual' && triggers.onManualRegeneration === false) return summary;
    }

    const tasks = [];

    // 1. Primary: Official Meta WhatsApp Cloud API -> 1 message to publisher's opted-in number
    const wa = settings.whatsapp || {};
    if (!skipWhatsapp && wa.enabled && wa.consentGranted && wa.phoneNumber) {
      summary.whatsapp.attempted = true;
      tasks.push(
        (async () => {
          const result = await sendWhatsAppDocument({
            phoneNumber: wa.phoneNumber,
            pdfUrl,
            brandName,
            editionDate,
            pageCount,
            isTest: false,
          });
          summary.whatsapp.status = result.status;
          await writeDeliveryLog(db, {
            uid,
            tenantId: tenantId || settings.tenantId,
            brandId,
            brandName,
            editionDate,
            source,
            channel: 'whatsapp',
            target: maskPhoneNumber(wa.phoneNumber),
            targetLabel: 'Publisher WhatsApp',
            status: result.status,
            providerMessageId: result.providerMessageId,
            errorMessage: result.errorMessage,
            pdfUrl,
          });
        })()
      );
    }

    // 2. Secondary: Official Telegram Bot API -> 1 PDF post per configured channel/group
    const tg = settings.telegram || {};
    const tgTargets = Array.isArray(tg.targets) ? tg.targets.slice(0, MAX_TELEGRAM_TARGETS) : [];
    if (tg.enabled && tgTargets.length > 0) {
      for (const target of tgTargets) {
        const lowerChat = String(target.chatId || '').toLowerCase();
        if (skipTgSet.has(lowerChat)) {
          continue;
        }
        summary.telegram.attempted = true;
        tasks.push(
          (async () => {
            const result = await sendTelegramDocument({
              chatId: target.chatId,
              pdfUrl,
              brandName,
              editionDate,
              pageCount,
              storyCount,
              isTest: false,
            });
            if (result.status === 'SENT') {
              summary.telegram.sent += 1;
              if (lowerChat && !summary.telegram.sentTargets.includes(lowerChat)) {
                summary.telegram.sentTargets.push(lowerChat);
              }
            } else if (result.status === 'FAILED') {
              summary.telegram.failed += 1;
            } else {
              summary.telegram.skipped += 1;
            }

            await writeDeliveryLog(db, {
              uid,
              tenantId: tenantId || settings.tenantId,
              brandId,
              brandName,
              editionDate,
              source,
              channel: 'telegram',
              target: target.chatId,
              targetLabel: target.label || target.chatId,
              status: result.status,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
              pdfUrl,
            });
          })()
        );
      }
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
    }
  } catch (err) {
    console.warn('[editionDelivery] Non-fatal dispatch error:', err?.message || err);
  }

  return summary;
}

function createEditionDeliveryApi({ verifyCallerIdentity, getDb }) {
  return onRequest(
    {
      region: 'asia-south1',
      timeoutSeconds: 60,
      memory: '256MiB',
      cors: true,
      invoker: 'public',
    },
    (req, res) => {
      cors(req, res, async () => {
        try {
          const caller = await verifyCallerIdentity(req);
          if (!caller || !caller.uid) {
            return res.status(401).json({ error: 'Authentication required.' });
          }

          const db = getDeliveryDb(typeof getDb === 'function' ? getDb() : null);
          const rawPath = String(req.path || req.url || '').split('?')[0].replace(/\/+$/, '');
          const waCfg = getWhatsAppConfig();
          const tgCfg = getTelegramConfig();
          const serverStatus = {
            whatsappConfigured: waCfg.configured,
            telegramConfigured: tgCfg.configured,
            telegramBotUsername: tgCfg.botUsername,
          };

          // GET /api/delivery/settings
          if (req.method === 'GET' && rawPath.endsWith('/settings')) {
            const settingsSnap = await db.collection('editionDeliverySettings').doc(caller.uid).get();
            const logsSnap = await db
              .collection('editionDeliveryLogs')
              .where('uid', '==', caller.uid)
              .limit(40)
              .get();
            const logs = logsSnap.docs
              .map((d) => d.data())
              .sort((a, b) => String(b.sentAt || '').localeCompare(String(a.sentAt || '')))
              .slice(0, 25);

            return res.json({
              success: true,
              settings: settingsSnap.exists ? settingsSnap.data() : null,
              logs,
              serverStatus,
            });
          }

          // POST /api/delivery/settings
          if (req.method === 'POST' && rawPath.endsWith('/settings')) {
            const docRef = db.collection('editionDeliverySettings').doc(caller.uid);
            const existingSnap = await docRef.get();
            const existing = existingSnap.exists ? existingSnap.data() : null;
            const parsed = sanitizeDeliverySettingsPayload(req.body, existing);
            if (parsed.error) {
              return res.status(400).json({ error: parsed.error });
            }

            const record = {
              uid: caller.uid,
              tenantId: sanitizeShortText(req.body?.tenantId || existing?.tenantId || `tenant_${caller.uid}`, 80),
              ...parsed.data,
              ...(existing?.lastTestAt ? { lastTestAt: existing.lastTestAt } : {}),
            };
            await docRef.set(record);

            return res.json({
              success: true,
              settings: record,
              serverStatus,
            });
          }

          // POST /api/delivery/test
          if (req.method === 'POST' && rawPath.endsWith('/test')) {
            const channel = req.body?.channel === 'telegram' ? 'telegram' : 'whatsapp';
            const docRef = db.collection('editionDeliverySettings').doc(caller.uid);
            const snap = await docRef.get();
            const settings = snap.exists ? snap.data() : {};

            // Validate input BEFORE enforcing/recording cooldown so typos don't lock the user out
            let validatedPhone = '';
            let validatedChat = '';
            if (channel === 'whatsapp') {
              const phoneInput = req.body?.phoneNumber || settings?.whatsapp?.phoneNumber || '';
              validatedPhone = normalizeWhatsappNumber(phoneInput) || '';
              if (!validatedPhone) {
                return res.status(400).json({ error: 'Please enter a valid WhatsApp number first.' });
              }
            } else {
              const targetInput = req.body?.chatId || '';
              validatedChat = normalizeTelegramChatId(targetInput) || '';
              if (!validatedChat) {
                return res.status(400).json({ error: 'Please provide a valid Telegram @channelname or numeric chat ID.' });
              }
            }

            // Basic per-user cooldown against spam
            const lastTestAt = settings?.lastTestAt ? Date.parse(settings.lastTestAt) : 0;
            if (lastTestAt && Date.now() - lastTestAt < TEST_COOLDOWN_MS) {
              return res.status(429).json({
                error: 'Please wait a few seconds before sending another test message.',
              });
            }

            await docRef.set({ uid: caller.uid, lastTestAt: new Date().toISOString() }, { merge: true });

            if (channel === 'whatsapp') {
              const normalized = validatedPhone;
              const result = await sendWhatsAppDocument({
                phoneNumber: normalized,
                brandName: sanitizeShortText(req.body?.brandName || 'Your Publication', 80),
                isTest: true,
              });
              const log = await writeDeliveryLog(db, {
                uid: caller.uid,
                tenantId: settings?.tenantId || `tenant_${caller.uid}`,
                brandId: 'test',
                brandName: sanitizeShortText(req.body?.brandName || 'Connection Test', 80),
                editionDate: new Date().toISOString().slice(0, 10),
                source: 'test',
                channel: 'whatsapp',
                target: maskPhoneNumber(normalized),
                targetLabel: 'WhatsApp Test',
                status: result.status,
                providerMessageId: result.providerMessageId,
                errorMessage: result.errorMessage,
              });
              return res.status(result.status === 'FAILED' ? 502 : 200).json({
                success: result.status === 'SENT',
                status: result.status,
                message:
                  result.status === 'SENT'
                    ? 'Test message sent to your WhatsApp number.'
                    : result.errorMessage || 'WhatsApp test skipped.',
                log,
                serverStatus,
              });
            }

            const normalizedChat = validatedChat;
            const result = await sendTelegramDocument({
              chatId: normalizedChat,
              brandName: sanitizeShortText(req.body?.brandName || 'Your Publication', 80),
              isTest: true,
            });
            const log = await writeDeliveryLog(db, {
              uid: caller.uid,
              tenantId: settings?.tenantId || `tenant_${caller.uid}`,
              brandId: 'test',
              brandName: sanitizeShortText(req.body?.brandName || 'Connection Test', 80),
              editionDate: new Date().toISOString().slice(0, 10),
              source: 'test',
              channel: 'telegram',
              target: normalizedChat,
              targetLabel: sanitizeShortText(req.body?.label || normalizedChat, 80),
              status: result.status,
              providerMessageId: result.providerMessageId,
              errorMessage: result.errorMessage,
            });
            return res.status(result.status === 'FAILED' ? 502 : 200).json({
              success: result.status === 'SENT',
              status: result.status,
              message:
                result.status === 'SENT'
                  ? `Test message posted to ${normalizedChat}.`
                  : result.errorMessage || 'Telegram test skipped.',
              log,
              serverStatus,
            });
          }

          // POST /api/delivery/send-now
          if (req.method === 'POST' && rawPath.endsWith('/send-now')) {
            const rawArchiveId = String(req.body?.archiveId || '').trim();
            const rawPdfUrl = String(req.body?.pdfUrl || '').trim();
            let pdfUrl = '';
            let brandId = sanitizeShortText(req.body?.brandId || 'default', 80);
            let brandName = sanitizeShortText(req.body?.brandName || 'Newspaper Edition', 120);
            let editionDate = sanitizeShortText(req.body?.editionDate || new Date().toISOString().slice(0, 10), 20);
            let pageCount = Number(req.body?.pageCount) || undefined;
            let storyCount = Number(req.body?.storyCount) || undefined;
            let tenantId = `tenant_${caller.uid}`;

            if (rawArchiveId && /^[a-zA-Z0-9_-]{1,128}$/.test(rawArchiveId)) {
              const archSnap = await db.collection('userEpaperArchives').doc(rawArchiveId).get();
              if (!archSnap.exists) {
                return res.status(404).json({ error: 'Edition archive record not found.' });
              }
              const arch = archSnap.data() || {};
              if (arch.uid !== caller.uid && !caller.isPlatformAdmin) {
                return res.status(403).json({ error: 'You do not have permission to dispatch this edition.' });
              }
              pdfUrl = String(arch.pdfDownloadUrl || '');
              brandId = arch.brandId || brandId;
              brandName = arch.brandName || brandName;
              editionDate = arch.editionDate || editionDate;
              pageCount = arch.pageCount || pageCount;
              storyCount = arch.storyCount || storyCount;
              tenantId = arch.tenantId || tenantId;
            } else if (isAllowedPdfUrl(rawPdfUrl)) {
              pdfUrl = rawPdfUrl;
            }

            if (!pdfUrl || !isAllowedPdfUrl(pdfUrl)) {
              return res.status(400).json({ error: 'No valid cloud PDF URL is available for dispatch.' });
            }

            const summary = await dispatchEditionDeliveries({
              db,
              uid: caller.uid,
              tenantId,
              brandId,
              brandName,
              editionDate,
              pdfUrl,
              pageCount,
              storyCount,
              source: 'manual',
              forceSend: true,
            });

            return res.json({
              success: true,
              summary,
              serverStatus,
            });
          }

          return res.status(404).json({ error: 'Delivery endpoint not found.' });
        } catch (err) {
          console.error('[editionDeliveryApi] Error:', err?.message || err);
          return res.status(500).json({ error: err?.message || 'Internal delivery service error.' });
        }
      });
    }
  );
}

const STALE_SENDING_LOCK_MS = 10 * 60 * 1000;
const BATCH_MAX_RUN_MS = 450 * 1000; // 7.5 min safety ceiling inside 540s Cloud Function timeout

/**
 * Lightweight batched morning delivery dispatcher run at 5:00 AM IST (and 5:10 AM retry).
 * Reads completed overnight PDF jobs for the date, atomically claims each job to avoid
 * duplicate WhatsApp charges, and dispatches in controlled parallel batches (default: 12).
 */
async function dispatchMorningEditionsBatch({
  db: providedDb,
  editionDate,
  batchSize = 12,
  triggeredBy = 'morning_5am_ist_scheduler',
  isRetry = false,
  editionSlot = 'morning',
}) {
  const db = getDeliveryDb(providedDb);
  const startMs = Date.now();
  const safeDate = String(editionDate || '').replace(/[^0-9-]/g, '').slice(0, 12);
  if (!safeDate) {
    throw new Error('editionDate (YYYY-MM-DD) is required for scheduled delivery batch.');
  }
  const targetSlot = editionSlot === 'evening' ? 'evening' : 'morning';
  const runDocId = targetSlot === 'evening' ? `${safeDate}_evening` : safeDate;

  const safeBatchSize = Math.max(1, Math.min(20, Math.round(Number(batchSize) || 12)));
  const runSummary = {
    editionDate: safeDate,
    editionSlot: targetSlot,
    triggeredBy,
    isRetry,
    batchSize: safeBatchSize,
    scannedCompleted: 0,
    claimed: 0,
    delivered: 0,
    failedFinal: 0,
    noTarget: 0,
    skippedUnconfigured: 0,
    retryPending: 0,
    alreadyHandled: 0,
    timedOutRemaining: 0,
    whatsappSent: 0,
    whatsappFailed: 0,
    telegramSent: 0,
    telegramFailed: 0,
    startedAt: new Date(startMs).toISOString(),
  };

  // Paginated single-field query avoids composite index requirement and scales beyond 2,000 publications
  const eligibleDocs = [];
  let lastDoc = null;
  const pageSize = 500;
  for (let page = 0; page < 20; page += 1) {
    let q = db
      .collection('nightlyEpaperQueue')
      .where('editionDate', '==', safeDate)
      .limit(pageSize);
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      const jobSlot = String(
        data.editionSlot || (String(data.frequency || '').toLowerCase() === 'evening' ? 'evening' : 'morning')
      );
      if (jobSlot !== targetSlot) {
        continue;
      }
      if (data.status !== 'COMPLETED' || !data.pdfUrl || !isAllowedPdfUrl(String(data.pdfUrl))) {
        continue;
      }
      runSummary.scannedCompleted += 1;
      const dlvStatus = String(data.deliveryStatus || 'PENDING');
      if (
        dlvStatus === 'DONE' ||
        dlvStatus === 'FAILED' ||
        dlvStatus === 'NO_TARGET' ||
        dlvStatus === 'SKIPPED_UNCONFIGURED'
      ) {
        runSummary.alreadyHandled += 1;
        continue;
      }
      if (dlvStatus === 'SENDING') {
        const claimedMs = data.deliveryClaimedAt ? Date.parse(data.deliveryClaimedAt) : 0;
        if (claimedMs && Date.now() - claimedMs < STALE_SENDING_LOCK_MS) {
          runSummary.alreadyHandled += 1;
          continue;
        }
      }
      eligibleDocs.push(docSnap);
    }

    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  if (runSummary.scannedCompleted === 0 && eligibleDocs.length === 0) {
    runSummary.finishedAt = new Date().toISOString();
    runSummary.durationSeconds = Math.round((Date.now() - startMs) / 1000);
    await db.collection('nightlyDeliveryRuns').doc(runDocId).set(runSummary, { merge: true }).catch(() => {});
    return runSummary;
  }

  const processOneJob = async (docSnap) => {
    const jobRef = docSnap.ref;
    const claimed = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(jobRef);
      if (!fresh.exists) return null;
      const d = fresh.data() || {};
      if (d.status !== 'COMPLETED' || !d.pdfUrl || !isAllowedPdfUrl(String(d.pdfUrl))) return null;
      const statusNow = String(d.deliveryStatus || 'PENDING');
      if (
        statusNow === 'DONE' ||
        statusNow === 'FAILED' ||
        statusNow === 'NO_TARGET' ||
        statusNow === 'SKIPPED_UNCONFIGURED'
      ) {
        return null;
      }
      if (statusNow === 'SENDING') {
        const claimedMs = d.deliveryClaimedAt ? Date.parse(d.deliveryClaimedAt) : 0;
        if (claimedMs && Date.now() - claimedMs < STALE_SENDING_LOCK_MS) {
          return null;
        }
      }
      tx.update(jobRef, {
        deliveryStatus: 'SENDING',
        deliveryClaimedAt: new Date().toISOString(),
        deliveryAttempts: Number(d.deliveryAttempts || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
      return d;
    });

    if (!claimed) {
      runSummary.alreadyHandled += 1;
      return;
    }

    runSummary.claimed += 1;
    try {
      const prevSummary = claimed.deliverySummary || {};
      const alreadySentWa = prevSummary?.whatsapp?.status === 'SENT';
      const alreadySentTg = Array.isArray(prevSummary?.telegram?.sentTargets)
        ? prevSummary.telegram.sentTargets
        : [];

      const result = await dispatchEditionDeliveries({
        db,
        uid: String(claimed.uid || ''),
        tenantId: claimed.tenantId || `tenant_${claimed.uid}`,
        brandId: String(claimed.brandId || 'default'),
        brandName: String(claimed.brandName || 'Newspaper'),
        editionDate: safeDate,
        pdfUrl: String(claimed.pdfUrl),
        pageCount: claimed.pageCount,
        storyCount: claimed.storyCount,
        source: 'nightly_auto',
        skipWhatsapp: alreadySentWa,
        skipTelegramChatIds: alreadySentTg,
      });

      const attemptedAny =
        result.whatsapp.attempted ||
        result.telegram.attempted ||
        alreadySentWa ||
        alreadySentTg.length > 0;
      if (result.whatsapp.attempted) {
        if (result.whatsapp.status === 'SENT') runSummary.whatsappSent += 1;
        else if (result.whatsapp.status === 'FAILED') runSummary.whatsappFailed += 1;
      }
      runSummary.telegramSent += result.telegram.sent;
      runSummary.telegramFailed += result.telegram.failed;

      const hasFailure =
        (result.whatsapp.attempted && result.whatsapp.status === 'FAILED') ||
        result.telegram.failed > 0;
      const allSkipped =
        attemptedAny &&
        !alreadySentWa &&
        alreadySentTg.length === 0 &&
        (!result.whatsapp.attempted || result.whatsapp.status === 'SKIPPED') &&
        result.telegram.sent === 0 &&
        result.telegram.failed === 0;

      const nowIso = new Date().toISOString();
      if (!attemptedAny) {
        runSummary.noTarget += 1;
        await jobRef.update({
          deliveryStatus: 'NO_TARGET',
          deliveredAt: nowIso,
          deliverySummary: result,
          updatedAt: nowIso,
        });
      } else if (allSkipped) {
        runSummary.skippedUnconfigured += 1;
        await jobRef.update({
          deliveryStatus: 'SKIPPED_UNCONFIGURED',
          deliverySummary: result,
          updatedAt: nowIso,
        });
      } else if (hasFailure) {
        if (isRetry) {
          runSummary.failedFinal += 1;
          await jobRef.update({
            deliveryStatus: 'FAILED',
            deliverySummary: result,
            updatedAt: nowIso,
          });
        } else {
          runSummary.retryPending += 1;
          await jobRef.update({
            deliveryStatus: 'RETRY_PENDING',
            deliverySummary: result,
            updatedAt: nowIso,
          });
        }
      } else {
        runSummary.delivered += 1;
        await jobRef.update({
          deliveryStatus: 'DONE',
          deliveredAt: nowIso,
          deliverySummary: result,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      if (isRetry) runSummary.failedFinal += 1;
      else runSummary.retryPending += 1;
      await jobRef
        .update({
          deliveryStatus: isRetry ? 'FAILED' : 'RETRY_PENDING',
          deliveryError: sanitizeShortText(err?.message || 'Batch dispatch error', 300),
          updatedAt: new Date().toISOString(),
        })
        .catch(() => {});
    }
  };

  for (let i = 0; i < eligibleDocs.length; i += safeBatchSize) {
    if (Date.now() - startMs >= BATCH_MAX_RUN_MS) {
      runSummary.timedOutRemaining = eligibleDocs.length - i;
      break;
    }
    const chunk = eligibleDocs.slice(i, i + safeBatchSize);
    await Promise.allSettled(chunk.map((docSnap) => processOneJob(docSnap)));
  }

  runSummary.finishedAt = new Date().toISOString();
  runSummary.durationSeconds = Math.round((Date.now() - startMs) / 1000);
  await db
    .collection('nightlyDeliveryRuns')
    .doc(runDocId)
    .set(runSummary, { merge: true })
    .catch((err) => {
      console.warn(`[${targetSlot}Delivery] Could not persist run summary:`, err?.message || err);
    });

  console.log(
    `[${targetSlot}Delivery] ${safeDate} (${triggeredBy}): claimed=${runSummary.claimed}, delivered=${runSummary.delivered}, waSent=${runSummary.whatsappSent}, tgSent=${runSummary.telegramSent}, retryPending=${runSummary.retryPending}, duration=${runSummary.durationSeconds}s`
  );
  return runSummary;
}

module.exports = {
  normalizeWhatsappNumber,
  maskPhoneNumber,
  normalizeTelegramChatId,
  isAllowedPdfUrl,
  sanitizeDeliverySettingsPayload,
  getWhatsAppConfig,
  getTelegramConfig,
  sendWhatsAppDocument,
  sendTelegramDocument,
  dispatchEditionDeliveries,
  dispatchMorningEditionsBatch,
  createEditionDeliveryApi,
};
