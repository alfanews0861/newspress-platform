/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Public e-Paper Portal, Custom Domain DNS Verification, Clip Caching,
 * OpenGraph Preview & Archive Cleanup Cloud Function (2nd Gen / asia-south1).
 *
 * Uses strictly the canonical GCP `(default)` Cloud Firestore database and
 * native Node/Firebase Functions HTTP handling (no express dependency).
 */

const crypto = require('crypto');
const dns = require('node:dns').promises;
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

const PRIMARY_EPAPER_DOMAIN = 'youpress.in';
const DEFAULT_STORAGE_BUCKET = 'alfa-news-service-test-project.firebasestorage.app';
const CNAME_TARGET = process.env.EPAPER_CNAME_TARGET || `epaper-edge.${PRIMARY_EPAPER_DOMAIN}`;
const MAX_CLIP_PNG_BYTES = 4 * 1024 * 1024; // 4 MB safety cap per clip PNG
const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024; // 8 MB JSON limit (for base64 PNG uploads)
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4/zones';

function getCloudflareConfig() {
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const zoneId = String(process.env.CLOUDFLARE_ZONE_ID || '').trim();
  const validZone = /^[a-f0-9]{32}$/i.test(zoneId);
  return {
    configured: Boolean(apiToken && validZone),
    apiToken,
    zoneId,
  };
}

async function registerCloudflareCustomHostname(rawHostname) {
  const cfg = getCloudflareConfig();
  if (!cfg.configured) return { configured: false, ok: false };
  const check = validateCustomDomain(rawHostname);
  if (!check.valid || !check.domain) {
    return { configured: true, ok: false, error: 'Invalid hostname for Cloudflare registration.' };
  }
  const hostname = check.domain;
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    'Content-Type': 'application/json',
  };

  try {
    const createRes = await fetch(`${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        hostname,
        ssl: {
          method: 'http',
          type: 'dv',
          settings: {
            min_tls_version: '1.2',
            http2: 'on',
          },
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const createJson = await createRes.json().catch(() => null);
    if (createRes.ok && createJson && createJson.success && createJson.result) {
      return {
        configured: true,
        ok: true,
        id: String(createJson.result.id || ''),
        hostnameStatus: String(createJson.result.status || 'pending'),
        sslStatus: String((createJson.result.ssl && createJson.result.ssl.status) || 'initializing'),
        existing: false,
      };
    }

    // Handle already-registered hostname cleanly (code 1406) by looking up its current record
    const errors = (createJson && Array.isArray(createJson.errors) && createJson.errors) || [];
    const isDuplicate = errors.some((e) => Number(e && e.code) === 1406 || /already exists/i.test(String(e && e.message)));
    if (isDuplicate) {
      const lookupRes = await fetch(
        `${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames?hostname=${encodeURIComponent(hostname)}`,
        {
          method: 'GET',
          headers,
          signal: AbortSignal.timeout(10000),
        }
      );
      const lookupJson = await lookupRes.json().catch(() => null);
      const existing = lookupJson && Array.isArray(lookupJson.result) ? lookupJson.result[0] : null;
      if (existing && existing.id) {
        return {
          configured: true,
          ok: true,
          id: String(existing.id),
          hostnameStatus: String(existing.status || 'active'),
          sslStatus: String((existing.ssl && existing.ssl.status) || 'active'),
          existing: true,
        };
      }
    }

    const firstErr = (errors[0] && errors[0].message) || `HTTP ${createRes.status}`;
    return { configured: true, ok: false, error: String(firstErr).slice(0, 200) };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      error: String(err && err.message ? err.message : 'Cloudflare request failed.').slice(0, 200),
    };
  }
}

async function deleteCloudflareCustomHostname(hostnameId, rawHostname) {
  const cfg = getCloudflareConfig();
  if (!cfg.configured) return;
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    'Content-Type': 'application/json',
  };

  try {
    let targetId = String(hostnameId || '').trim();
    if (!/^[a-f0-9-]{8,64}$/i.test(targetId) && rawHostname) {
      const check = validateCustomDomain(rawHostname);
      if (check.valid && check.domain) {
        const lookupRes = await fetch(
          `${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames?hostname=${encodeURIComponent(check.domain)}`,
          { method: 'GET', headers, signal: AbortSignal.timeout(10000) }
        );
        const lookupJson = await lookupRes.json().catch(() => null);
        const found = lookupJson && Array.isArray(lookupJson.result) ? lookupJson.result[0] : null;
        if (found && found.id) targetId = String(found.id);
      }
    }
    if (!/^[a-f0-9-]{8,64}$/i.test(targetId)) return;
    await fetch(`${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames/${targetId}`, {
      method: 'DELETE',
      headers,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.warn('[epaperPortalApi] Cloudflare custom hostname cleanup warning:', err?.message || err);
  }
}

const ALLOWED_ADMIN_ORIGINS = new Set([
  'https://youpress.in',
  'https://www.youpress.in',
  'https://alfa-news-service-test-project.web.app',
  'https://alfa-news-service-test-project.firebaseapp.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

const RESERVED_EPAPER_SLUGS = new Set([
  'www', 'app', 'api', 'admin', 'mail', 'smtp', 'imap', 'pop', 'ftp',
  'cdn', 'static', 'assets', 'media', 'images', 'docs', 'help', 'support',
  'status', 'billing', 'payments', 'login', 'signin', 'signup', 'auth',
  'dashboard', 'studio', 'newsroom', 'wire', 'marketplace', 'epaper',
  'blog', 'legal', 'privacy', 'terms', 'youpress', 'alfanews', 'alfanewgen',
  'test', 'dev', 'staging', 'preview',
]);

// Best-effort in-memory per-IP rate limiter for unauthenticated clip PNG cache writes
const clipUploadRateMap = new Map();

function isClipUploadRateLimited(ip) {
  const now = Date.now();
  const entry = clipUploadRateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (clipUploadRateMap.size > 2000) clipUploadRateMap.clear();
    clipUploadRateMap.set(ip, { count: 1, resetAt: now + 60000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 30;
}

function getDbInstance(providedDb) {
  if (providedDb) return providedDb;
  return admin.firestore();
}

function getStorageBucket(providedBucket) {
  if (providedBucket) return providedBucket;
  return admin.storage().bucket(DEFAULT_STORAGE_BUCKET);
}

function sanitizeEpaperSlug(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 48);
}

function validateEpaperSlug(input) {
  const slug = sanitizeEpaperSlug(input);
  if (slug.length < 3) {
    return { valid: false, slug, error: 'Subdomain must be at least 3 characters long.' };
  }
  if (slug.length > 48) {
    return { valid: false, slug, error: 'Subdomain must be 48 characters or fewer.' };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) {
    return { valid: false, slug, error: 'Use only lowercase letters, numbers, and single hyphens.' };
  }
  if (RESERVED_EPAPER_SLUGS.has(slug)) {
    return { valid: false, slug, error: `"${slug}" is a reserved platform address. Choose another name.` };
  }
  return { valid: true, slug };
}

function normalizeCustomDomain(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
}

function validateCustomDomain(input) {
  const domain = normalizeCustomDomain(input);
  if (!domain) return { valid: true, domain: '' };
  if (domain.length > 253) return { valid: false, domain, error: 'Domain name is too long.' };
  if (domain === PRIMARY_EPAPER_DOMAIN || domain.endsWith(`.${PRIMARY_EPAPER_DOMAIN}`)) {
    return {
      valid: false,
      domain,
      error: `Use the Subdomain field for *.${PRIMARY_EPAPER_DOMAIN} addresses.`,
    };
  }
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain)) {
    return {
      valid: false,
      domain,
      error: 'Enter a valid domain such as epaper.example.in or news.example.com.',
    };
  }
  return { valid: true, domain };
}

function isSafeHttpUrl(raw, allowRelative = false) {
  const value = String(raw || '').trim();
  if (!value) return false;
  if (allowRelative && value.startsWith('/') && !value.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function safeUrlOrEmpty(raw, allowRelative = false) {
  const str = String(raw || '').trim();
  return isSafeHttpUrl(str, allowRelative) ? str : '';
}

function sanitizePathSegment(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function clampBbox(raw) {
  const xPct = Math.max(0, Math.min(99, Number(raw && raw.xPct) || 0));
  const yPct = Math.max(0, Math.min(99, Number(raw && raw.yPct) || 0));
  const wPct = Math.max(1, Math.min(100 - xPct, Number(raw && raw.wPct) || 10));
  const hPct = Math.max(1, Math.min(100 - yPct, Number(raw && raw.hPct) || 10));
  return {
    xPct: Number(xPct.toFixed(3)),
    yPct: Number(yPct.toFixed(3)),
    wPct: Number(wPct.toFixed(3)),
    hPct: Number(hPct.toFixed(3)),
  };
}

function getRetentionDaysForPlan(planTier) {
  const normalized = String(planTier || '').toLowerCase();
  if (
    normalized.includes('premium') ||
    normalized.includes('enterprise') ||
    normalized.includes('media_house') ||
    normalized.includes('max') ||
    normalized.includes('annual') ||
    normalized === '365'
  ) {
    return 365;
  }
  if (
    normalized.includes('standard') ||
    normalized.includes('pro') ||
    normalized.includes('growth') ||
    normalized.includes('newsroom') ||
    normalized === '90'
  ) {
    return 90;
  }
  return 30;
}

function getTodayIsoInTimezone(timezone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatEditionDateLabel(dateIso) {
  const match = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return String(dateIso || '');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return `${match[3]} ${months[monthIdx]} ${match[1]}`;
}

function escapeHtmlAttr(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildPublicClipUrl(pub, editionDate, clipId) {
  const customReady = pub.customDomain && pub.domainStatus === 'verified';
  const host = customReady ? pub.customDomain : `${pub.slug}.${PRIMARY_EPAPER_DOMAIN}`;
  return `https://${host}/clip/${encodeURIComponent(editionDate)}/${encodeURIComponent(clipId)}`;
}

function parsePortalRouteContext(hostnameRaw, pathnameRaw) {
  const hostname = String(hostnameRaw || '').toLowerCase().replace(/:\d+$/, '');
  let pathname = String(pathnameRaw || '/').split('?')[0] || '/';

  let slug = '';
  let customDomain = '';

  const pathSlugMatch = pathname.match(/^\/epaper\/([a-z0-9-]+)(\/.*)?$/i);
  if (pathSlugMatch) {
    const candidate = sanitizeEpaperSlug(pathSlugMatch[1]);
    if (candidate && !RESERVED_EPAPER_SLUGS.has(candidate)) {
      slug = candidate;
      pathname = pathSlugMatch[2] || '/';
    }
  } else if (hostname.endsWith(`.${PRIMARY_EPAPER_DOMAIN}`)) {
    const sub = hostname.slice(0, -(PRIMARY_EPAPER_DOMAIN.length + 1));
    if (sub && !sub.includes('.') && !RESERVED_EPAPER_SLUGS.has(sub)) {
      slug = sanitizeEpaperSlug(sub);
    }
  } else if (
    hostname &&
    hostname !== PRIMARY_EPAPER_DOMAIN &&
    hostname !== `www.${PRIMARY_EPAPER_DOMAIN}` &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    !hostname.endsWith('.web.app') &&
    !hostname.endsWith('.firebaseapp.com')
  ) {
    customDomain = normalizeCustomDomain(hostname);
  }

  let clipDate = '';
  let clipId = '';
  let editionDate = '';

  const clipMatch = pathname.match(/^\/clip\/(\d{4}-\d{2}-\d{2})\/([a-zA-Z0-9_-]+)/);
  if (clipMatch) {
    clipDate = clipMatch[1];
    clipId = clipMatch[2];
    editionDate = clipMatch[1];
  } else {
    const dateMatch = pathname.match(/^\/(\d{4}-\d{2}-\d{2})\/?$/);
    if (dateMatch) {
      editionDate = dateMatch[1];
    }
  }

  return {
    isPortalHost: Boolean(slug || customDomain),
    slug: slug || undefined,
    customDomain: customDomain || undefined,
    clipDate: clipDate || undefined,
    clipId: clipId || undefined,
    editionDate: editionDate || undefined,
  };
}

function stripUndefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function applyCors(req, res, isPublicRoute) {
  const origin = String(req.headers.origin || '').trim();
  res.setHeader('Vary', 'Origin');
  if (isPublicRoute) {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  } else if (origin) {
    let allowed = ALLOWED_ADMIN_ORIGINS.has(origin);
    if (!allowed) {
      try {
        const parsed = new URL(origin);
        if (parsed.protocol === 'https:' && parsed.hostname.endsWith(`.${PRIMARY_EPAPER_DOMAIN}`)) {
          allowed = true;
        }
      } catch {
        allowed = false;
      }
    }
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '3600');
}

function parseJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    if (req.body.byteLength > MAX_REQUEST_BODY_BYTES) {
      throw new Error('Request payload exceeds maximum allowed size.');
    }
    const text = req.body.toString('utf8');
    return text ? JSON.parse(text) : {};
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_REQUEST_BODY_BYTES) {
      throw new Error('Request payload exceeds maximum allowed size.');
    }
    return JSON.parse(req.body);
  }
  if (req.rawBody && Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.byteLength > MAX_REQUEST_BODY_BYTES) {
      throw new Error('Request payload exceeds maximum allowed size.');
    }
    const text = req.rawBody.toString('utf8');
    return text ? JSON.parse(text) : {};
  }
  return {};
}

async function recalculatePublicationStats(db, slug) {
  if (!slug) return { totalEditions: 0, latestEditionDate: null };
  const snap = await db
    .collection('epaperEditions')
    .where('slug', '==', slug)
    .where('status', '==', 'published')
    .limit(500)
    .get();
  const nowIso = new Date().toISOString();
  const active = snap.docs
    .map((d) => d.data() || {})
    .filter((ed) => !ed.expiresAt || ed.expiresAt > nowIso);
  const dates = active.map((ed) => String(ed.editionDate || '')).filter(Boolean).sort();
  const latestEditionDate = dates.length > 0 ? dates[dates.length - 1] : null;
  await db.collection('epaperPublications').doc(slug).set(
    {
      totalEditions: active.length,
      latestEditionDate,
      updatedAt: nowIso,
    },
    { merge: true }
  ).catch(() => {});
  return { totalEditions: active.length, latestEditionDate };
}

async function deleteEditionResources(db, bucket, editionDocId, editionData) {
  const slug = sanitizeEpaperSlug(editionData && editionData.slug);
  const editionDate = String((editionData && editionData.editionDate) || '').replace(/[^0-9-]/g, '').slice(0, 10);

  // 1. Delete orphaned clip docs in batches of 400
  let deletedClips = 0;
  while (true) {
    const orphanSnap = await db.collection('epaperClips').where('editionId', '==', editionDocId).limit(400).get();
    if (orphanSnap.empty) break;
    const batch = db.batch();
    orphanSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    deletedClips += orphanSnap.size;
    if (orphanSnap.size < 400) break;
  }

  // 2. Delete edition document
  await db.collection('epaperEditions').doc(editionDocId).delete().catch(() => {});

  // 3. Delete rendered page rasters & cached PNG clips under isolated Storage prefix
  if (bucket && slug && /^\d{4}-\d{2}-\d{2}$/.test(editionDate) && editionDocId) {
    const safeEdId = sanitizePathSegment(editionDocId);
    if (safeEdId) {
      const prefix = `public_epapers/${slug}/${editionDate}/${safeEdId}/`;
      await bucket.deleteFiles({ prefix, force: true }).catch(() => {});
    }
  }

  return deletedClips;
}

// =============================================================================
// Shared Puppeteer Clip-Map Extraction & Auto-Publishing Helpers
// (Used by nightlyEpaperTaskWorker and optionally renderEditionPdf)
// =============================================================================

async function extractPageClipMapFromPage(page) {
  return page.evaluate(() => {
    const sheetEls = Array.from(document.querySelectorAll('.sheet[data-page-num]'));
    return sheetEls.map((sheetEl, sIdx) => {
      const pageNum = Number(sheetEl.getAttribute('data-page-num')) || sIdx + 1;
      const sRect = sheetEl.getBoundingClientRect();
      const sw = Math.max(1, sRect.width);
      const sh = Math.max(1, sRect.height);
      const blocks = Array.from(sheetEl.querySelectorAll('[data-server-block-root="true"]'));
      const clips = blocks
        .map((blk, bIdx) => {
          const r = blk.getBoundingClientRect();
          const x = r.left - sRect.left;
          const y = r.top - sRect.top;
          if (r.width < 32 || r.height < 32) return null;
          const hlSpans = Array.from(blk.querySelectorAll('[data-server-headline-line="true"]'))
            .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
            .filter(Boolean);
          const rawHeadline =
            blk.getAttribute('data-headline') ||
            (hlSpans.length > 0 ? hlSpans.join(' ') : '') ||
            (
              (blk.querySelector('[data-server-headline="true"], [data-cont-headline="true"], h1, h2, h3') || {})
                .textContent || ''
            ).trim() ||
            (blk.textContent || '').trim().split(/\n+/)[0] ||
            `Story ${bIdx + 1}`;
          const cleanHeadline = rawHeadline.replace(/\s+/g, ' ').trim().slice(0, 200);
          const rawNewsId = String(blk.getAttribute('data-news-id') || '').trim();
          const summaryText = (
            ((blk.querySelector('[data-server-subhead="true"]') || {}).textContent || '') ||
            ((blk.querySelector('[data-server-story-body="true"]') || {}).textContent || '')
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 280);
          const xPct = Math.max(0, Math.min(99, (x / sw) * 100));
          const yPct = Math.max(0, Math.min(99, (y / sh) * 100));
          const wPct = Math.max(1, Math.min(100 - xPct, (r.width / sw) * 100));
          const hPct = Math.max(1, Math.min(100 - yPct, (r.height / sh) * 100));
          return {
            clipId: `p${pageNum}-s${bIdx + 1}`,
            pageNum,
            newsId: rawNewsId || undefined,
            headline: cleanHeadline,
            summary: summaryText || undefined,
            layoutRole: blk.getAttribute('data-role') || 'STANDARD',
            isContinuation: blk.getAttribute('data-is-continuation') === 'true',
            bbox: {
              xPct: Number(xPct.toFixed(3)),
              yPct: Number(yPct.toFixed(3)),
              wPct: Number(wPct.toFixed(3)),
              hPct: Number(hPct.toFixed(3)),
            },
          };
        })
        .filter(Boolean);
      return {
        pageNum,
        width: Math.round(sw),
        height: Math.round(sh),
        clips,
      };
    });
  });
}

async function captureSheetBuffers(page, extractedPageClipMap) {
  const buffers = [];
  const sheetHandles = await page.$$('.sheet[data-page-num]');
  for (let i = 0; i < extractedPageClipMap.length; i += 1) {
    const handle = sheetHandles[i];
    if (!handle) {
      buffers.push(null);
      continue;
    }
    try {
      const shot = await handle.screenshot({ type: 'jpeg', quality: 82 });
      buffers.push(Buffer.from(shot));
    } catch (err) {
      console.warn(`[epaperPortal] Sheet ${i + 1} JPEG capture skipped:`, err?.message || err);
      buffers.push(null);
    }
  }
  return buffers;
}

async function findActivePublicationByOwner(db, ownerUid) {
  if (!ownerUid) return null;
  const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', ownerUid).limit(1).get();
  if (pubSnap.empty) return null;
  const pubDoc = pubSnap.docs[0];
  const pub = pubDoc.data() || {};
  const slug = sanitizeEpaperSlug(pub.slug || pubDoc.id);
  if (!slug || pub.published === false) return null;
  return { pubDoc, pub, slug };
}

async function publishExtractedPortalEdition({
  db,
  bucket,
  ownerUid,
  tenantId,
  editionId,
  editionDate,
  brandName,
  language,
  pdfUrl,
  thumbnailUrl,
  sizeKb,
  extractedPageClipMap,
  pageBuffers,
  source = 'nightly_auto',
  activePubEntry = null,
}) {
  const fsDb = getDbInstance(db);
  const storageBucket = getStorageBucket(bucket);
  const entry = activePubEntry || (await findActivePublicationByOwner(fsDb, ownerUid));
  if (!entry || !Array.isArray(extractedPageClipMap) || extractedPageClipMap.length === 0) {
    return null;
  }

  const { pub, slug } = entry;
  const safeDateForPortal =
    String(editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10) ||
    getTodayIsoInTimezone(pub.timezone || 'Asia/Kolkata');
  const safeSourceEditionId = sanitizePathSegment(editionId || 'ed');
  const portalEditionId = `${slug}_${safeDateForPortal}_${safeSourceEditionId}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);

  const generatedAt = new Date().toISOString();
  const renderedPages = [];
  const allClips = [];

  for (let i = 0; i < extractedPageClipMap.length; i += 1) {
    const pInfo = extractedPageClipMap[i];
    let pageImgUrl = thumbnailUrl && i === 0 ? thumbnailUrl : '';
    const pageBuf = Array.isArray(pageBuffers) ? pageBuffers[i] : null;
    if (pageBuf && pageBuf.byteLength > 0) {
      try {
        const pageStoragePath = `public_epapers/${slug}/${safeDateForPortal}/${portalEditionId}/pages/p${pInfo.pageNum}.jpg`;
        const pageFile = storageBucket.file(pageStoragePath);
        const pageToken = crypto.randomUUID();
        await pageFile.save(pageBuf, {
          contentType: 'image/jpeg',
          metadata: {
            cacheControl: 'public, max-age=604800, immutable',
            metadata: { firebaseStorageDownloadTokens: pageToken },
          },
        });
        pageImgUrl = `https://firebasestorage.googleapis.com/v0/b/${storageBucket.name}/o/${encodeURIComponent(pageStoragePath)}?alt=media&token=${pageToken}`;
      } catch (uploadErr) {
        console.warn(`[epaperPortal] Page ${pInfo.pageNum} upload skipped:`, uploadErr?.message || uploadErr);
      }
    }

    renderedPages.push({
      pageNum: pInfo.pageNum,
      label: pInfo.pageNum === 1 ? 'Front Page' : `Page ${pInfo.pageNum}`,
      imageUrl: pageImgUrl,
      width: pInfo.width,
      height: pInfo.height,
      clipCount: Array.isArray(pInfo.clips) ? pInfo.clips.length : 0,
    });

    for (const c of pInfo.clips || []) {
      const clipDocId = `${portalEditionId}__${c.clipId}`.slice(0, 128);
      allClips.push(
        stripUndefined({
          id: clipDocId,
          clipId: c.clipId,
          publicationId: slug,
          slug,
          editionId: portalEditionId,
          editionDate: safeDateForPortal,
          pageNum: c.pageNum,
          newsId: c.newsId || undefined,
          headline: c.headline,
          summary: c.summary || undefined,
          layoutRole: c.layoutRole || 'STANDARD',
          isContinuation: Boolean(c.isContinuation),
          bbox: clampBbox(c.bbox),
          createdAt: generatedAt,
        })
      );
    }
  }

  const retentionDays = getRetentionDaysForPlan(String(pub.retentionDays || '30'));
  const expiresAt = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

  await fsDb.collection('epaperEditions').doc(portalEditionId).set(
    stripUndefined({
      id: portalEditionId,
      publicationId: slug,
      slug,
      tenantId: tenantId || pub.tenantId || `tenant_${ownerUid}`,
      ownerUid,
      editionDate: safeDateForPortal,
      editionLabel: String(pub.defaultEditionLabel || 'Main Edition').slice(0, 60),
      editionTitle: `${String(pub.brandName || brandName || 'Newspaper').slice(0, 120)} — ${formatEditionDateLabel(safeDateForPortal)}`,
      language: String(language || pub.language || 'en').slice(0, 16),
      status: 'published',
      pdfUrl,
      thumbnailUrl: (renderedPages[0] && renderedPages[0].imageUrl) || thumbnailUrl || '',
      sizeKb: Number(sizeKb) || undefined,
      pages: renderedPages,
      pageCount: renderedPages.length,
      clipCount: allClips.length,
      source: source === 'nightly_auto' ? 'nightly_auto' : 'manual',
      publishedAt: generatedAt,
      expiresAt,
      createdAt: generatedAt,
      updatedAt: generatedAt,
    }),
    { merge: true }
  );

  // Batch-write mapped clip hotspot documents (chunks of 400)
  for (let offset = 0; offset < allClips.length; offset += 400) {
    const chunk = allClips.slice(offset, offset + 400);
    const batch = fsDb.batch();
    for (const clipObj of chunk) {
      batch.set(fsDb.collection('epaperClips').doc(clipObj.id), clipObj, { merge: true });
    }
    await batch.commit();
  }

  // Recalculate exact totalEditions and latestEditionDate (never downgrades on back-dated re-renders)
  await recalculatePublicationStats(fsDb, slug);

  const portalHost =
    pub.customDomain && pub.domainStatus === 'verified'
      ? pub.customDomain
      : `${slug}.${PRIMARY_EPAPER_DOMAIN}`;

  return {
    epaperPortalPublished: true,
    portalEditionId,
    mappedClipCount: allClips.length,
    portalUrl: `https://${portalHost}/${safeDateForPortal}`,
  };
}

// =============================================================================
// HTTP Cloud Function: epaperPortalApi (/api/epaper/**)
// =============================================================================

function createEpaperPortalApi({ verifyCallerIdentity, resolveEntitlementForCaller, getDb }) {
  return onRequest(
    {
      region: 'asia-south1',
      timeoutSeconds: 60,
      memory: '512MiB',
      cors: false,
    },
    async (req, res) => {
      const fullPath = String(req.path || '/').replace(/\/+$/, '') || '/';
      const route = fullPath.replace(/^\/api\/epaper/, '') || '/';
      const method = String(req.method || 'GET').toUpperCase();
      const isPublicRoute = route.startsWith('/public/');

      applyCors(req, res, isPublicRoute);

      if (method === 'OPTIONS') {
        res.status(204).end();
        return;
      }

      const db = getDbInstance(typeof getDb === 'function' ? getDb() : null);
      const bucket = getStorageBucket();

      try {
        // ---------------------------------------------------------------------
        // PUBLIC ROUTES (Zero Auth Required — Published Read-Only Data)
        // ---------------------------------------------------------------------

        if (method === 'GET' && route === '/public/publication') {
          const rawSlug = String(req.query.slug || '').trim();
          const rawDomain = String(req.query.domain || '').trim();
          let pub = null;

          if (rawSlug) {
            const slug = sanitizeEpaperSlug(rawSlug);
            if (slug) {
              const snap = await db.collection('epaperPublications').doc(slug).get();
              if (snap.exists && snap.data().published !== false) {
                pub = { ...snap.data(), id: snap.id };
              }
            }
          } else if (rawDomain) {
            const domain = normalizeCustomDomain(rawDomain);
            if (domain) {
              const snap = await db
                .collection('epaperPublications')
                .where('customDomain', '==', domain)
                .where('domainStatus', '==', 'verified')
                .where('published', '==', true)
                .limit(1)
                .get();
              if (!snap.empty) {
                pub = { ...snap.docs[0].data(), id: snap.docs[0].id };
              }
            }
          }

          if (!pub) {
            res.status(404).json({ error: 'Publication not found.' });
            return;
          }

          const { dnsVerifyToken: _t, domainLastError: _e, cloudflareHostnameId: _cf, ...publicView } = pub;
          res.setHeader('Cache-Control', 'public, max-age=60');
          res.status(200).json({ publication: publicView });
          return;
        }

        if (method === 'GET' && route === '/public/editions') {
          const slug = sanitizeEpaperSlug(String(req.query.slug || ''));
          if (!slug) {
            res.status(400).json({ error: 'Missing slug parameter.' });
            return;
          }
          const nowIso = new Date().toISOString();
          const snap = await db
            .collection('epaperEditions')
            .where('slug', '==', slug)
            .where('status', '==', 'published')
            .limit(120)
            .get();
          const editions = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .filter((ed) => !ed.expiresAt || ed.expiresAt > nowIso)
            .sort(
              (a, b) =>
                String(b.editionDate || '').localeCompare(String(a.editionDate || '')) ||
                String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))
            );
          res.setHeader('Cache-Control', 'public, max-age=60');
          res.status(200).json({ editions });
          return;
        }

        if (method === 'GET' && route === '/public/clips') {
          const editionId = String(req.query.editionId || '').trim();
          if (!editionId) {
            res.status(400).json({ error: 'Missing editionId parameter.' });
            return;
          }
          const snap = await db.collection('epaperClips').where('editionId', '==', editionId).limit(400).get();
          const clips = snap.docs
            .map((d) => ({ ...d.data(), id: d.id }))
            .sort(
              (a, b) =>
                (Number(a.pageNum) || 0) - (Number(b.pageNum) || 0) ||
                ((a.bbox && a.bbox.yPct) || 0) - ((b.bbox && b.bbox.yPct) || 0) ||
                ((a.bbox && a.bbox.xPct) || 0) - ((b.bbox && b.bbox.xPct) || 0)
            );
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.status(200).json({ clips });
          return;
        }

        if (method === 'POST' && route === '/public/clip-image') {
          const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
            .split(',')[0]
            .trim();
          if (isClipUploadRateLimited(clientIp)) {
            res.status(429).json({ error: 'Too many clip cache requests. Please wait a moment.' });
            return;
          }

          let body;
          try {
            body = parseJsonBody(req);
          } catch (e) {
            res.status(400).json({ error: e.message || 'Invalid JSON payload.' });
            return;
          }

          const slug = sanitizeEpaperSlug(String(body.slug || ''));
          const editionDate = String(body.editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10);
          const clipId = sanitizePathSegment(String(body.clipId || ''));
          const imageDataUrl = String(body.imageDataUrl || '');

          if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(editionDate) || !clipId || !imageDataUrl.startsWith('data:image/png;base64,')) {
            res.status(400).json({ error: 'Invalid clip image payload.' });
            return;
          }

          const clipSnap = await db
            .collection('epaperClips')
            .where('slug', '==', slug)
            .where('editionDate', '==', editionDate)
            .where('clipId', '==', clipId)
            .limit(1)
            .get();

          if (clipSnap.empty) {
            res.status(404).json({ error: 'Referenced clip does not exist.' });
            return;
          }

          const docSnap = clipSnap.docs[0];
          const clipData = docSnap.data() || {};
          if (clipData.clipImageUrl && isSafeHttpUrl(clipData.clipImageUrl, true)) {
            res.status(200).json({ clipImageUrl: clipData.clipImageUrl, cached: true });
            return;
          }

          const base64Part = imageDataUrl.slice('data:image/png;base64,'.length);
          const imgBuffer = Buffer.from(base64Part, 'base64');
          const isPngHeader =
            imgBuffer.byteLength >= 8 &&
            imgBuffer[0] === 0x89 &&
            imgBuffer[1] === 0x50 &&
            imgBuffer[2] === 0x4e &&
            imgBuffer[3] === 0x47;
          if (!isPngHeader || imgBuffer.byteLength > MAX_CLIP_PNG_BYTES) {
            res.status(400).json({ error: 'Invalid or oversized PNG image data.' });
            return;
          }

          const safeEditionId = sanitizePathSegment(clipData.editionId || `${slug}_${editionDate}`);
          const storagePath = `public_epapers/${slug}/${editionDate}/${safeEditionId}/clips/${clipId}.png`;
          const file = bucket.file(storagePath);
          const token = crypto.randomUUID();
          await file.save(imgBuffer, {
            contentType: 'image/png',
            metadata: {
              cacheControl: 'public, max-age=604800, immutable',
              metadata: { firebaseStorageDownloadTokens: token },
            },
          });

          const clipImageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(storagePath)}?alt=media&token=${token}`;
          await docSnap.ref.set({ clipImageUrl }, { merge: true });
          res.status(200).json({ clipImageUrl });
          return;
        }

        if (method === 'GET' && route === '/public/og') {
          const hostRaw = String(req.query.host || req.headers['x-forwarded-host'] || '').trim();
          const pathRaw = String(req.query.path || '/').replace(/[\r\n\0]/g, '').trim().slice(0, 200) || '/';
          const safeCanonicalPath = pathRaw.startsWith('/') && !pathRaw.startsWith('//') ? pathRaw : '/';
          const ctx = parsePortalRouteContext(hostRaw, safeCanonicalPath);
          if (!ctx.isPortalHost) {
            res.status(404).send('<!doctype html><html><head><title>Not Found</title></head><body></body></html>');
            return;
          }

          let pub = null;
          if (ctx.slug) {
            const snap = await db.collection('epaperPublications').doc(ctx.slug).get();
            if (snap.exists && snap.data().published !== false) {
              pub = { ...snap.data(), id: snap.id };
            }
          } else if (ctx.customDomain) {
            const snap = await db
              .collection('epaperPublications')
              .where('customDomain', '==', ctx.customDomain)
              .where('domainStatus', '==', 'verified')
              .where('published', '==', true)
              .limit(1)
              .get();
            if (!snap.empty) {
              pub = { ...snap.docs[0].data(), id: snap.docs[0].id };
            }
          }

          if (!pub) {
            res.status(404).send('<!doctype html><html><head><title>Publication Not Found</title></head><body></body></html>');
            return;
          }

          let title = `${pub.brandName} — Digital e-Paper`;
          let description = pub.tagline || `Read the daily broadsheet edition and archives of ${pub.brandName}.`;
          let imageUrl = safeUrlOrEmpty(pub.logoUrl, false);
          const host = pub.customDomain && pub.domainStatus === 'verified'
            ? pub.customDomain
            : `${pub.slug}.${PRIMARY_EPAPER_DOMAIN}`;
          let canonicalUrl = `https://${host}${safeCanonicalPath}`;

          if (ctx.clipDate && ctx.clipId) {
            const clipSnap = await db
              .collection('epaperClips')
              .where('slug', '==', pub.slug)
              .where('editionDate', '==', ctx.clipDate)
              .where('clipId', '==', ctx.clipId)
              .limit(1)
              .get();
            if (!clipSnap.empty) {
              const clip = clipSnap.docs[0].data() || {};
              title = `${clip.headline || 'Clipped Article'} | ${pub.brandName}`;
              description =
                clip.summary ||
                `Read this clipped article from ${pub.brandName} (${formatEditionDateLabel(clip.editionDate)}, Page ${clip.pageNum || 1}).`;
              if (clip.clipImageUrl && isSafeHttpUrl(clip.clipImageUrl, false)) {
                imageUrl = clip.clipImageUrl;
              }
              canonicalUrl = buildPublicClipUrl(pub, clip.editionDate, clip.clipId);
            }
          } else {
            const targetDate = ctx.editionDate || pub.latestEditionDate;
            if (targetDate) {
              const edSnap = await db
                .collection('epaperEditions')
                .where('slug', '==', pub.slug)
                .where('editionDate', '==', targetDate)
                .where('status', '==', 'published')
                .limit(1)
                .get();
              if (!edSnap.empty) {
                const ed = edSnap.docs[0].data() || {};
                if (ctx.editionDate) {
                  title = `${pub.brandName} — ${formatEditionDateLabel(ed.editionDate)} Edition`;
                }
                if (ed.thumbnailUrl && isSafeHttpUrl(ed.thumbnailUrl, false)) {
                  imageUrl = ed.thumbnailUrl;
                }
              }
            }
          }

          const safeTitle = escapeHtmlAttr(title);
          const safeDesc = escapeHtmlAttr(description);
          const safeUrl = escapeHtmlAttr(canonicalUrl);
          const safeSite = escapeHtmlAttr(pub.brandName);
          const imgMeta = imageUrl
            ? `\n  <meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />\n  <meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`
            : '';

          const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <link rel="canonical" href="${safeUrl}" />
  <meta property="og:type" content="${ctx.clipId ? 'article' : 'website'}" />
  <meta property="og:site_name" content="${safeSite}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeUrl}" />${imgMeta}
  <meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
</head>
<body>
  <p><a href="${safeUrl}">${safeTitle}</a></p>
</body>
</html>`;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.status(200).send(html);
          return;
        }

        // ---------------------------------------------------------------------
        // AUTHENTICATED PUBLISHER ROUTES (Verified Firebase ID Token Required)
        // ---------------------------------------------------------------------

        const caller = typeof verifyCallerIdentity === 'function' ? await verifyCallerIdentity(req) : null;
        if (!caller || !caller.uid) {
          res.status(401).json({ error: 'Authentication required.' });
          return;
        }

        const entitlement =
          typeof resolveEntitlementForCaller === 'function'
            ? await resolveEntitlementForCaller(caller).catch(() => null)
            : null;
        const planRetentionDays = getRetentionDaysForPlan(entitlement && entitlement.planId);

        if (method === 'GET' && route === '/settings') {
          const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
          let publication = null;
          let editions = [];
          if (!pubSnap.empty) {
            const d = pubSnap.docs[0];
            publication = { ...d.data(), id: d.id };
            const edSnap = await db
              .collection('epaperEditions')
              .where('slug', '==', publication.slug)
              .limit(150)
              .get();
            editions = edSnap.docs
              .map((docSnap) => ({ ...docSnap.data(), id: docSnap.id }))
              .sort((a, b) => String(b.editionDate || '').localeCompare(String(a.editionDate || '')));
          }

          res.status(200).json({
            publication,
            editions,
            retentionDays: planRetentionDays,
            cnameTarget: CNAME_TARGET,
          });
          return;
        }

        if (method === 'GET' && route === '/check-slug') {
          const check = validateEpaperSlug(String(req.query.slug || ''));
          if (!check.valid) {
            res.status(200).json({ available: false, slug: check.slug, reason: check.error });
            return;
          }
          const snap = await db.collection('epaperPublications').doc(check.slug).get();
          if (snap.exists && snap.data().ownerUid !== caller.uid) {
            res.status(200).json({
              available: false,
              slug: check.slug,
              reason: 'This subdomain is already taken by another publisher.',
            });
            return;
          }
          res.status(200).json({ available: true, slug: check.slug });
          return;
        }

        if (method === 'PUT' && route === '/settings') {
          let body;
          try {
            body = parseJsonBody(req);
          } catch (e) {
            res.status(400).json({ error: e.message || 'Invalid JSON payload.' });
            return;
          }

          const slugCheck = validateEpaperSlug(String(body.slug || ''));
          if (!slugCheck.valid) {
            res.status(400).json({ error: slugCheck.error });
            return;
          }

          const domainCheck = validateCustomDomain(String(body.customDomain || ''));
          if (!domainCheck.valid) {
            res.status(400).json({ error: domainCheck.error });
            return;
          }

          const rawWebsiteUrl = String(body.websiteUrl || '').trim();
          if (rawWebsiteUrl && !isSafeHttpUrl(rawWebsiteUrl, false)) {
            res.status(400).json({ error: 'Main Website URL must start with https:// or http://.' });
            return;
          }

          const rawLogoUrl = String(body.logoUrl || '').trim();
          if (rawLogoUrl && !isSafeHttpUrl(rawLogoUrl, false)) {
            res.status(400).json({ error: 'Logo URL must start with https:// or http://.' });
            return;
          }

          const brandName = String(body.brandName || '').trim().slice(0, 120);
          if (!brandName) {
            res.status(400).json({ error: 'Publication name is required.' });
            return;
          }

          const slugDoc = await db.collection('epaperPublications').doc(slugCheck.slug).get();
          if (slugDoc.exists && slugDoc.data().ownerUid !== caller.uid) {
            res.status(409).json({ error: 'This subdomain is already claimed by another publisher.' });
            return;
          }

          if (domainCheck.domain) {
            const domSnap = await db
              .collection('epaperPublications')
              .where('customDomain', '==', domainCheck.domain)
              .limit(1)
              .get();
            if (!domSnap.empty && domSnap.docs[0].data().ownerUid !== caller.uid) {
              res.status(409).json({ error: 'This custom domain is already linked to another account.' });
              return;
            }
          }

          const prevSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
          const previous = prevSnap.empty ? null : { ...prevSnap.docs[0].data(), id: prevSnap.docs[0].id };
          const nowIso = new Date().toISOString();
          const isSameDomain = previous && previous.customDomain && previous.customDomain === domainCheck.domain;
          const accentRaw = String(body.accentColor || (previous && previous.accentColor) || '#1E3A8A').trim();
          const accentColor = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : '#1E3A8A';

          const updated = {
            id: slugCheck.slug,
            slug: slugCheck.slug,
            tenantId: (entitlement && entitlement.tenantId) || (previous && previous.tenantId) || `tenant_${caller.uid}`,
            ownerUid: caller.uid,
            brandName,
            tagline: String(body.tagline || '').trim().slice(0, 160),
            logoUrl: rawLogoUrl.slice(0, 500),
            accentColor,
            defaultEditionLabel: String(body.defaultEditionLabel || 'Main Edition').trim().slice(0, 60),
            language: String(body.language || 'en').trim().slice(0, 12),
            timezone: String(body.timezone || 'Asia/Kolkata').trim().slice(0, 48),
            customDomain: domainCheck.domain || admin.firestore.FieldValue.delete(),
            dnsVerifyToken: domainCheck.domain
              ? isSameDomain && previous.dnsVerifyToken
                ? previous.dnsVerifyToken
                : `youpress-verify=${crypto.randomBytes(12).toString('hex')}`
              : admin.firestore.FieldValue.delete(),
            domainStatus: !domainCheck.domain
              ? 'unconfigured'
              : isSameDomain
                ? previous.domainStatus
                : 'pending',
            domainVerifiedAt: isSameDomain && previous.domainVerifiedAt
              ? previous.domainVerifiedAt
              : admin.firestore.FieldValue.delete(),
            domainLastError: isSameDomain && previous.domainLastError
              ? previous.domainLastError
              : admin.firestore.FieldValue.delete(),
            cloudflareHostnameId: isSameDomain && previous.cloudflareHostnameId
              ? previous.cloudflareHostnameId
              : admin.firestore.FieldValue.delete(),
            cloudflareSslStatus: isSameDomain && previous.cloudflareSslStatus
              ? previous.cloudflareSslStatus
              : admin.firestore.FieldValue.delete(),
            retentionDays: planRetentionDays,
            published: body.published !== false,
            websiteUrl: rawWebsiteUrl.slice(0, 300),
            latestEditionDate: (previous && previous.latestEditionDate) || null,
            totalEditions: (previous && previous.totalEditions) || 0,
            createdAt: (previous && previous.createdAt) || nowIso,
            updatedAt: nowIso,
          };

          // Clean up previous Cloudflare custom hostname if publisher changed or cleared their domain
          if (previous && previous.customDomain && previous.customDomain !== domainCheck.domain) {
            await deleteCloudflareCustomHostname(previous.cloudflareHostnameId, previous.customDomain);
          }

          await db.collection('epaperPublications').doc(slugCheck.slug).set(updated, { merge: true });

          // If slug changed, migrate edition & clip documents to the new slug cleanly
          if (previous && previous.slug && previous.slug !== slugCheck.slug) {
            const oldSlug = previous.slug;
            while (true) {
              const edSnap = await db.collection('epaperEditions').where('slug', '==', oldSlug).limit(400).get();
              if (edSnap.empty) break;
              const batch = db.batch();
              edSnap.docs.forEach((d) => batch.update(d.ref, { slug: slugCheck.slug, publicationId: slugCheck.slug }));
              await batch.commit();
              if (edSnap.size < 400) break;
            }
            while (true) {
              const clipSnap = await db.collection('epaperClips').where('slug', '==', oldSlug).limit(400).get();
              if (clipSnap.empty) break;
              const batch = db.batch();
              clipSnap.docs.forEach((d) => batch.update(d.ref, { slug: slugCheck.slug, publicationId: slugCheck.slug }));
              await batch.commit();
              if (clipSnap.size < 400) break;
            }
            await db.collection('epaperPublications').doc(oldSlug).delete().catch(() => {});
          }

          const finalSnap = await db.collection('epaperPublications').doc(slugCheck.slug).get();
          res.status(200).json({ publication: { ...finalSnap.data(), id: finalSnap.id } });
          return;
        }

        if (method === 'POST' && route === '/verify-domain') {
          const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
          if (pubSnap.empty || !pubSnap.docs[0].data().customDomain) {
            res.status(400).json({ error: 'Add and save a custom domain first.' });
            return;
          }

          const pubDoc = pubSnap.docs[0];
          const pub = pubDoc.data() || {};
          const domain = pub.customDomain;
          const expectedToken = pub.dnsVerifyToken || '';
          const txtHost = `_youpress-verify.${domain}`;
          let txtMatched = false;
          let cnameMatched = false;

          try {
            const txtRecords = await dns.resolveTxt(txtHost);
            const flat = txtRecords.map((parts) => parts.join('').trim());
            txtMatched = Boolean(expectedToken) && flat.some((val) => val === expectedToken);
          } catch {
            txtMatched = false;
          }

          try {
            const cnames = await dns.resolveCname(domain);
            const normalizedTarget = CNAME_TARGET.toLowerCase().replace(/\.$/, '');
            cnameMatched = cnames.some(
              (c) =>
                c.toLowerCase().replace(/\.$/, '') === normalizedTarget ||
                c.toLowerCase().replace(/\.$/, '').endsWith(`.${PRIMARY_EPAPER_DOMAIN}`)
            );
          } catch {
            cnameMatched = false;
          }

          const nowIso = new Date().toISOString();
          const verified = txtMatched && cnameMatched;
          let message = verified
            ? `${domain} is verified and ready to serve your e-Paper portal.`
            : !txtMatched && !cnameMatched
              ? `Neither the TXT record (${txtHost}) nor CNAME (${CNAME_TARGET}) was found yet. DNS changes can take up to 30 minutes.`
              : !txtMatched
                ? `CNAME matched, but TXT record at ${txtHost} did not match the verification token.`
                : `TXT ownership verified, but CNAME for ${domain} must point to ${CNAME_TARGET}.`;

          let cloudflareHostnameId = pub.cloudflareHostnameId || null;
          let cloudflareSslStatus = pub.cloudflareSslStatus || null;
          let edgeProvisioned = false;

          if (verified) {
            const cfResult = await registerCloudflareCustomHostname(domain);
            if (cfResult.configured) {
              if (cfResult.ok) {
                cloudflareHostnameId = cfResult.id || cloudflareHostnameId;
                cloudflareSslStatus = cfResult.sslStatus || 'initializing';
                edgeProvisioned = true;
                message =
                  cloudflareSslStatus === 'active'
                    ? `${domain} is verified and live with HTTPS.`
                    : `${domain} is verified and registered automatically. HTTPS certificate will activate within 1–2 minutes.`;
              } else {
                console.warn('[epaperPortalApi] Cloudflare registration failed:', cfResult.error);
                message = `${domain} DNS verified, but automatic SSL provisioning returned an error. Please retry in a minute.`;
              }
            }
          }

          await pubDoc.ref.set(
            {
              domainStatus: verified ? 'verified' : 'pending',
              domainVerifiedAt: verified ? nowIso : pub.domainVerifiedAt || admin.firestore.FieldValue.delete(),
              domainLastError: verified ? admin.firestore.FieldValue.delete() : message,
              cloudflareHostnameId: cloudflareHostnameId || admin.firestore.FieldValue.delete(),
              cloudflareSslStatus: cloudflareSslStatus || admin.firestore.FieldValue.delete(),
              updatedAt: nowIso,
            },
            { merge: true }
          );

          const refreshed = await pubDoc.ref.get();
          res.status(200).json({
            verified,
            edgeProvisioned,
            sslStatus: cloudflareSslStatus || undefined,
            status: verified ? 'verified' : 'pending',
            message,
            publication: { ...refreshed.data(), id: refreshed.id },
          });
          return;
        }

        if (method === 'DELETE' && route === '/custom-domain') {
          const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
          if (pubSnap.empty) {
            res.status(404).json({ error: 'Portal not configured yet.' });
            return;
          }
          const pubDoc = pubSnap.docs[0];
          const prevData = pubDoc.data() || {};
          if (prevData.customDomain || prevData.cloudflareHostnameId) {
            await deleteCloudflareCustomHostname(prevData.cloudflareHostnameId, prevData.customDomain);
          }
          await pubDoc.ref.set(
            {
              customDomain: admin.firestore.FieldValue.delete(),
              dnsVerifyToken: admin.firestore.FieldValue.delete(),
              domainStatus: 'unconfigured',
              domainVerifiedAt: admin.firestore.FieldValue.delete(),
              domainLastError: admin.firestore.FieldValue.delete(),
              cloudflareHostnameId: admin.firestore.FieldValue.delete(),
              cloudflareSslStatus: admin.firestore.FieldValue.delete(),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          const refreshed = await pubDoc.ref.get();
          res.status(200).json({ publication: { ...refreshed.data(), id: refreshed.id } });
          return;
        }

        if (method === 'POST' && route === '/publish-edition') {
          const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
          if (pubSnap.empty) {
            res.status(400).json({ error: 'Set up your e-Paper subdomain in Portal Settings before publishing.' });
            return;
          }
          const pub = { ...pubSnap.docs[0].data(), id: pubSnap.docs[0].id };

          let body;
          try {
            body = parseJsonBody(req);
          } catch (e) {
            res.status(400).json({ error: e.message || 'Invalid JSON payload.' });
            return;
          }

          const editionDate =
            String(body.editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10) ||
            getTodayIsoInTimezone(pub.timezone || 'Asia/Kolkata');
          const editionId = sanitizePathSegment(String(body.editionId || `${pub.slug}_${editionDate}`)) || `${pub.slug}_${editionDate}`;
          const pdfUrl = safeUrlOrEmpty(body.pdfUrl, false);
          if (!pdfUrl) {
            res.status(400).json({ error: 'A valid https:// or http:// PDF URL is required to publish an edition.' });
            return;
          }

          const nowIso = new Date().toISOString();
          const retentionDays = getRetentionDaysForPlan((entitlement && entitlement.planId) || String(pub.retentionDays || '30'));
          const expiresAt = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

          const rawPages = Array.isArray(body.pages) ? body.pages : [];
          const pages = rawPages.map((p, idx) => ({
            pageNum: Number(p && p.pageNum) || idx + 1,
            label: String((p && p.label) || `Page ${(p && p.pageNum) || idx + 1}`).slice(0, 60),
            imageUrl: safeUrlOrEmpty(p && p.imageUrl, true),
            width: Math.max(100, Number(p && p.width) || 1200),
            height: Math.max(100, Number(p && p.height) || 1900),
            clipCount: Math.max(0, Number(p && p.clipCount) || 0),
          }));

          // Clean previous clips for this editionId before replacing
          while (true) {
            const oldClips = await db.collection('epaperClips').where('editionId', '==', editionId).limit(400).get();
            if (oldClips.empty) break;
            const batch = db.batch();
            oldClips.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
            if (oldClips.size < 400) break;
          }

          const rawClips = Array.isArray(body.clips) ? body.clips : [];
          const clipsToPersist = [];
          for (const rc of rawClips.slice(0, 400)) {
            const clipId = sanitizePathSegment(String((rc && rc.clipId) || `p${(rc && rc.pageNum) || 1}-c${clipsToPersist.length + 1}`));
            clipsToPersist.push(
              stripUndefined({
                id: `${editionId}__${clipId}`,
                clipId,
                publicationId: pub.slug,
                slug: pub.slug,
                editionId,
                editionDate,
                pageNum: Number(rc && rc.pageNum) || 1,
                newsId: rc && rc.newsId ? String(rc.newsId).slice(0, 120) : undefined,
                headline: String((rc && rc.headline) || 'Editorial Story').trim().slice(0, 220),
                summary: rc && rc.summary ? String(rc.summary).trim().slice(0, 320) : undefined,
                layoutRole: rc && rc.layoutRole ? String(rc.layoutRole).slice(0, 40) : undefined,
                isContinuation: Boolean(rc && rc.isContinuation),
                bbox: clampBbox(rc && rc.bbox),
                clipImageUrl: safeUrlOrEmpty(rc && rc.clipImageUrl, true) || undefined,
                createdAt: nowIso,
              })
            );
          }

          const edition = stripUndefined({
            id: editionId,
            publicationId: pub.slug,
            slug: pub.slug,
            tenantId: pub.tenantId,
            ownerUid: caller.uid,
            editionDate,
            editionLabel: String(body.editionLabel || pub.defaultEditionLabel || 'Main Edition').slice(0, 60),
            editionTitle: String(body.editionTitle || `${pub.brandName} — ${formatEditionDateLabel(editionDate)}`).slice(0, 160),
            language: String(body.language || pub.language || 'en').slice(0, 16),
            status: 'published',
            pdfUrl,
            thumbnailUrl: safeUrlOrEmpty(body.thumbnailUrl, true) || (pages[0] && pages[0].imageUrl) || undefined,
            sizeKb: Number(body.sizeKb) || undefined,
            pages,
            pageCount: pages.length || Number(body.pageCount) || 1,
            clipCount: clipsToPersist.length,
            source: body.source === 'nightly_auto' ? 'nightly_auto' : 'manual',
            publishedAt: nowIso,
            expiresAt,
            createdAt: nowIso,
            updatedAt: nowIso,
          });

          await db.collection('epaperEditions').doc(editionId).set(edition, { merge: true });
          if (clipsToPersist.length > 0) {
            const batch = db.batch();
            for (const c of clipsToPersist) {
              batch.set(db.collection('epaperClips').doc(c.id), c, { merge: true });
            }
            await batch.commit();
          }

          await recalculatePublicationStats(db, pub.slug);

          const host =
            pub.customDomain && pub.domainStatus === 'verified'
              ? pub.customDomain
              : `${pub.slug}.${PRIMARY_EPAPER_DOMAIN}`;

          res.status(200).json({
            edition,
            clipCount: clipsToPersist.length,
            portalUrl: `https://${host}/${editionDate}`,
          });
          return;
        }

        const deleteMatch = route.match(/^\/editions\/([^/]+)$/);
        if (method === 'DELETE' && deleteMatch) {
          const editionId = decodeURIComponent(deleteMatch[1]).trim();
          const edRef = db.collection('epaperEditions').doc(editionId);
          const edSnap = await edRef.get();
          if (!edSnap.exists) {
            res.status(404).json({ error: 'Edition not found.' });
            return;
          }
          const existing = edSnap.data() || {};
          if (existing.ownerUid !== caller.uid && !caller.isPlatformAdmin) {
            res.status(403).json({ error: 'You do not have permission to remove this edition.' });
            return;
          }

          await deleteEditionResources(db, bucket, editionId, existing);
          if (existing.slug) {
            await recalculatePublicationStats(db, existing.slug);
          }

          res.status(200).json({ deleted: true, editionId });
          return;
        }

        res.status(404).json({ error: 'Endpoint not found.' });
      } catch (err) {
        console.error('[epaperPortalApi] Unhandled error:', err?.message || err);
        res.status(500).json({ error: 'Internal e-Paper portal error.' });
      }
    }
  );
}

// =============================================================================
// Daily Archive Retention Cleanup Scheduler (3:15 AM IST)
// Removes expired editions, orphan clips & Storage rasters per plan retention
// =============================================================================

const cleanupExpiredEpaperArchives = onSchedule(
  {
    region: 'asia-south1',
    schedule: '15 3 * * *',
    timeZone: 'Asia/Kolkata',
    memory: '512MiB',
    timeoutSeconds: 300,
  },
  async () => {
    const db = getDbInstance();
    const bucket = getStorageBucket();
    const nowIso = new Date().toISOString();

    const expiredSnap = await db
      .collection('epaperEditions')
      .where('expiresAt', '<', nowIso)
      .limit(200)
      .get();

    if (expiredSnap.empty) {
      console.log('[cleanupExpiredEpaperArchives] No expired editions found.');
      return;
    }

    const affectedSlugs = new Set();
    let deletedEditions = 0;
    let deletedClips = 0;

    for (const docSnap of expiredSnap.docs) {
      const data = docSnap.data() || {};
      if (!data.expiresAt || data.expiresAt >= nowIso) continue;
      try {
        const clipsRemoved = await deleteEditionResources(db, bucket, docSnap.id, data);
        deletedEditions += 1;
        deletedClips += clipsRemoved;
        if (data.slug) affectedSlugs.add(sanitizeEpaperSlug(data.slug));
      } catch (err) {
        console.warn(`[cleanupExpiredEpaperArchives] Failed cleanup for ${docSnap.id}:`, err?.message || err);
      }
    }

    for (const slug of affectedSlugs) {
      await recalculatePublicationStats(db, slug).catch(() => {});
    }

    console.log(
      `[cleanupExpiredEpaperArchives] Removed ${deletedEditions} expired editions and ${deletedClips} clip records across ${affectedSlugs.size} publications.`
    );
  }
);

module.exports = {
  createEpaperPortalApi,
  cleanupExpiredEpaperArchives,
  extractPageClipMapFromPage,
  captureSheetBuffers,
  findActivePublicationByOwner,
  publishExtractedPortalEdition,
};
