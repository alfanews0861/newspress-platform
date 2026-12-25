/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Server-Side e-Paper Portal, Custom Domain DNS Verification, Clip Caching & OpenGraph Engine.
 * Supports both GCP (default) Firestore via firebase-admin (when initialized) and local dev JSON store.
 * SERVER-ONLY MODULE: Never import from browser client bundles.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import {
  EpaperClip,
  EpaperEdition,
  EpaperPublication,
  PRIMARY_EPAPER_DOMAIN,
  buildPublicClipUrl,
  formatEditionDateLabel,
  getRetentionDaysForPlan,
  getTodayIsoInTimezone,
  isSafeHttpUrl,
  normalizeCustomDomain,
  resolveEpaperHostContext,
  sanitizeEpaperSlug,
  validateCustomDomain,
  validateEpaperSlug,
} from '../types/epaperPortal';
import type { AuthenticatedRequest } from './serverEntitlementGate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.resolve(WORKSPACE_ROOT, 'data');
const PUBLICATIONS_FILE = path.resolve(DATA_DIR, 'epaper_publications.json');
const EDITIONS_FILE = path.resolve(DATA_DIR, 'epaper_editions.json');
const CLIPS_FILE = path.resolve(DATA_DIR, 'epaper_clips.json');
const CLIP_CACHE_DIR = path.resolve(DATA_DIR, 'epaper_clip_images');

const CNAME_TARGET = process.env.EPAPER_CNAME_TARGET || `epaper-edge.${PRIMARY_EPAPER_DOMAIN}`;
const CLOUDFLARE_API_BASE = 'https://api.cloudflare.com/client/v4/zones';
const MAX_CLIP_PNG_BYTES = 4 * 1024 * 1024; // 4 MB safety cap per cached clip image
const clipUploadRateMap = new Map<string, { count: number; resetAt: number }>();

function getCloudflareConfig(): { configured: boolean; apiToken: string; zoneId: string } {
  const apiToken = String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const zoneId = String(process.env.CLOUDFLARE_ZONE_ID || '').trim();
  return {
    configured: Boolean(apiToken && /^[a-f0-9]{32}$/i.test(zoneId)),
    apiToken,
    zoneId,
  };
}

async function registerCloudflareCustomHostname(rawHostname: string): Promise<{
  configured: boolean;
  ok: boolean;
  id?: string;
  sslStatus?: string;
  error?: string;
}> {
  const cfg = getCloudflareConfig();
  if (!cfg.configured) return { configured: false, ok: false };
  const check = validateCustomDomain(rawHostname);
  if (!check.valid || !check.domain) {
    return { configured: true, ok: false, error: 'Invalid hostname.' };
  }
  const headers = {
    Authorization: `Bearer ${cfg.apiToken}`,
    'Content-Type': 'application/json',
  };
  try {
    const createRes = await fetch(`${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        hostname: check.domain,
        ssl: {
          method: 'http',
          type: 'dv',
          settings: { min_tls_version: '1.2', http2: 'on' },
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const createJson: any = await createRes.json().catch(() => null);
    if (createRes.ok && createJson?.success && createJson?.result) {
      return {
        configured: true,
        ok: true,
        id: String(createJson.result.id || ''),
        sslStatus: String(createJson.result.ssl?.status || 'initializing'),
      };
    }
    const errors: any[] = Array.isArray(createJson?.errors) ? createJson.errors : [];
    const isDuplicate = errors.some((e) => Number(e?.code) === 1406 || /already exists/i.test(String(e?.message || '')));
    if (isDuplicate) {
      const lookupRes = await fetch(
        `${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames?hostname=${encodeURIComponent(check.domain)}`,
        { method: 'GET', headers, signal: AbortSignal.timeout(10000) }
      );
      const lookupJson: any = await lookupRes.json().catch(() => null);
      const existing = Array.isArray(lookupJson?.result) ? lookupJson.result[0] : null;
      if (existing?.id) {
        return {
          configured: true,
          ok: true,
          id: String(existing.id),
          sslStatus: String(existing.ssl?.status || 'active'),
        };
      }
    }
    return { configured: true, ok: false, error: String(errors[0]?.message || `HTTP ${createRes.status}`).slice(0, 200) };
  } catch (err: any) {
    return { configured: true, ok: false, error: String(err?.message || 'Cloudflare request failed.').slice(0, 200) };
  }
}

async function deleteCloudflareCustomHostname(hostnameId?: string, rawHostname?: string): Promise<void> {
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
        const lookupJson: any = await lookupRes.json().catch(() => null);
        const found = Array.isArray(lookupJson?.result) ? lookupJson.result[0] : null;
        if (found?.id) targetId = String(found.id);
      }
    }
    if (!/^[a-f0-9-]{8,64}$/i.test(targetId)) return;
    await fetch(`${CLOUDFLARE_API_BASE}/${cfg.zoneId}/custom_hostnames/${targetId}`, {
      method: 'DELETE',
      headers,
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // Non-fatal cleanup
  }
}

function isClipUploadRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = clipUploadRateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    if (clipUploadRateMap.size > 2000) clipUploadRateMap.clear();
    clipUploadRateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 30;
}

function safeUrlOrEmpty(raw: unknown, allowRelative = false): string {
  const str = String(raw || '').trim();
  return isSafeHttpUrl(str, allowRelative) ? str : '';
}

function clampBbox(raw: any): { xPct: number; yPct: number; wPct: number; hPct: number } {
  const xPct = Math.max(0, Math.min(99, Number(raw?.xPct) || 0));
  const yPct = Math.max(0, Math.min(99, Number(raw?.yPct) || 0));
  const wPct = Math.max(1, Math.min(100 - xPct, Number(raw?.wPct) || 10));
  const hPct = Math.max(1, Math.min(100 - yPct, Number(raw?.hPct) || 10));
  return {
    xPct: Number(xPct.toFixed(3)),
    yPct: Number(yPct.toFixed(3)),
    wPct: Number(wPct.toFixed(3)),
    hPct: Number(hPct.toFixed(3)),
  };
}

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(CLIP_CACHE_DIR)) fs.mkdirSync(CLIP_CACHE_DIR, { recursive: true });
}

function readJsonMap<T>(filePath: string): Record<string, T> {
  try {
    if (!fs.existsSync(filePath)) return {};
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(filePath: string, data: Record<string, T>): void {
  ensureDirs();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function escapeHtmlAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizePathSegment(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

/**
 * Lazy accessor for GCP (default) Firestore Admin instance if configured in runtime.
 */
async function tryGetAdminFirestore(): Promise<any | null> {
  try {
    const { getApps } = await import('firebase-admin/app');
    if (getApps().length === 0) return null;
    const { getFirestore } = await import('firebase-admin/firestore');
    return getFirestore();
  } catch {
    return null;
  }
}

/**
 * Removes editions & clips whose plan-based retention window has elapsed.
 */
function pruneExpiredRecords(editionsMap: Record<string, EpaperEdition>, clipsMap: Record<string, EpaperClip>): boolean {
  const nowIso = new Date().toISOString();
  const expiredEditionIds = new Set<string>();
  let changed = false;

  for (const [id, ed] of Object.entries(editionsMap)) {
    if (ed.expiresAt && ed.expiresAt < nowIso) {
      expiredEditionIds.add(id);
      delete editionsMap[id];
      changed = true;
    }
  }

  if (expiredEditionIds.size > 0) {
    for (const [cId, clip] of Object.entries(clipsMap)) {
      if (expiredEditionIds.has(clip.editionId)) {
        delete clipsMap[cId];
        changed = true;
      }
    }
  }

  return changed;
}

function findPublicationByOwner(uid: string): EpaperPublication | null {
  const map = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  return Object.values(map).find((p) => p.ownerUid === uid) || null;
}

function findPublicationBySlug(rawSlug: string): EpaperPublication | null {
  const slug = sanitizeEpaperSlug(rawSlug);
  if (!slug) return null;
  const map = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  return map[slug] || null;
}

function findPublicationByCustomDomain(rawDomain: string): EpaperPublication | null {
  const domain = normalizeCustomDomain(rawDomain);
  if (!domain) return null;
  const map = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  return (
    Object.values(map).find(
      (p) => p.customDomain === domain && p.domainStatus === 'verified' && p.published !== false
    ) || null
  );
}

// =============================================================================
// Public Reader Endpoints (Zero Auth Required — Published Data Only)
// =============================================================================

export async function handleGetPublicPublication(req: Request, res: Response): Promise<void> {
  const rawSlug = String(req.query.slug || '').trim();
  const rawDomain = String(req.query.domain || '').trim();

  let pub: EpaperPublication | null = null;
  if (rawSlug) {
    const candidate = findPublicationBySlug(rawSlug);
    if (candidate && candidate.published !== false) pub = candidate;
    if (!pub) {
      const db = await tryGetAdminFirestore();
      if (db) {
        const snap = await db.collection('epaperPublications').doc(sanitizeEpaperSlug(rawSlug)).get();
        if (snap.exists && snap.data()?.published !== false) {
          pub = { ...(snap.data() as EpaperPublication), id: snap.id };
        }
      }
    }
  } else if (rawDomain) {
    pub = findPublicationByCustomDomain(rawDomain);
    if (!pub) {
      const db = await tryGetAdminFirestore();
      if (db) {
        const snap = await db
          .collection('epaperPublications')
          .where('customDomain', '==', normalizeCustomDomain(rawDomain))
          .where('domainStatus', '==', 'verified')
          .where('published', '==', true)
          .limit(1)
          .get();
        if (!snap.empty) {
          const d = snap.docs[0];
          pub = { ...(d.data() as EpaperPublication), id: d.id };
        }
      }
    }
  }

  if (!pub) {
    res.status(404).json({ error: 'Publication not found.' });
    return;
  }

  // Strip internal verification secrets from public payload
  const { dnsVerifyToken: _token, domainLastError: _err, cloudflareHostnameId: _cf, ...publicView } = pub;
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ publication: publicView });
}

export async function handleListPublicEditions(req: Request, res: Response): Promise<void> {
  const slug = sanitizeEpaperSlug(String(req.query.slug || ''));
  if (!slug) {
    res.status(400).json({ error: 'Missing slug parameter.' });
    return;
  }

  const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
  const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
  if (pruneExpiredRecords(editionsMap, clipsMap)) {
    writeJsonMap(EDITIONS_FILE, editionsMap);
    writeJsonMap(CLIPS_FILE, clipsMap);
  }

  const nowIso = new Date().toISOString();
  let editions = Object.values(editionsMap)
    .filter((ed) => ed.slug === slug && ed.status === 'published' && (!ed.expiresAt || ed.expiresAt > nowIso))
    .sort((a, b) => (b.editionDate || '').localeCompare(a.editionDate || '') || (b.publishedAt || '').localeCompare(a.publishedAt || ''));

  if (editions.length === 0) {
    const db = await tryGetAdminFirestore();
    if (db) {
      const snap = await db
        .collection('epaperEditions')
        .where('slug', '==', slug)
        .where('status', '==', 'published')
        .limit(120)
        .get();
      editions = snap.docs
        .map((d: any) => ({ ...(d.data() as EpaperEdition), id: d.id }))
        .filter((ed: EpaperEdition) => !ed.expiresAt || ed.expiresAt > nowIso)
        .sort((a: EpaperEdition, b: EpaperEdition) => (b.editionDate || '').localeCompare(a.editionDate || ''));
    }
  }

  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json({ editions });
}

export async function handleListPublicClips(req: Request, res: Response): Promise<void> {
  const editionId = String(req.query.editionId || '').trim();
  if (!editionId) {
    res.status(400).json({ error: 'Missing editionId parameter.' });
    return;
  }

  const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
  let clips = Object.values(clipsMap)
    .filter((c) => c.editionId === editionId)
    .sort((a, b) => a.pageNum - b.pageNum || a.bbox.yPct - b.bbox.yPct || a.bbox.xPct - b.bbox.xPct);

  if (clips.length === 0) {
    const db = await tryGetAdminFirestore();
    if (db) {
      const snap = await db.collection('epaperClips').where('editionId', '==', editionId).limit(400).get();
      clips = snap.docs
        .map((d: any) => ({ ...(d.data() as EpaperClip), id: d.id }))
        .sort((a: EpaperClip, b: EpaperClip) => a.pageNum - b.pageNum || a.bbox.yPct - b.bbox.yPct);
    }
  }

  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({ clips });
}

export async function handleCacheClipImage(req: Request, res: Response): Promise<void> {
  try {
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
    if (isClipUploadRateLimited(clientIp)) {
      res.status(429).json({ error: 'Too many clip cache requests. Please wait a moment.' });
      return;
    }

    const slug = sanitizeEpaperSlug(String(req.body?.slug || ''));
    const editionDate = String(req.body?.editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10);
    const clipId = sanitizePathSegment(String(req.body?.clipId || ''));
    const imageDataUrl = String(req.body?.imageDataUrl || '');

    if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(editionDate) || !clipId || !imageDataUrl.startsWith('data:image/png;base64,')) {
      res.status(400).json({ error: 'Invalid clip image payload.' });
      return;
    }

    // Verify that this clip actually belongs to a published edition before writing to disk
    const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
    let matchedClipKey = Object.keys(clipsMap).find((key) => {
      const item = clipsMap[key];
      return item.slug === slug && item.editionDate === editionDate && item.clipId === clipId;
    });
    let matchedFirestoreDoc: any = null;
    const db = await tryGetAdminFirestore();

    if (!matchedClipKey && db) {
      const snap = await db
        .collection('epaperClips')
        .where('slug', '==', slug)
        .where('editionDate', '==', editionDate)
        .where('clipId', '==', clipId)
        .limit(1)
        .get();
      if (!snap.empty) {
        matchedFirestoreDoc = snap.docs[0];
      }
    }

    if (!matchedClipKey && !matchedFirestoreDoc) {
      res.status(404).json({ error: 'Referenced clip does not exist.' });
      return;
    }

    // Preserve already-cached immutable PNG clip image (prevent overwrite abuse)
    const existingUrl = matchedClipKey
      ? clipsMap[matchedClipKey]?.clipImageUrl
      : matchedFirestoreDoc?.data()?.clipImageUrl;
    if (existingUrl && isSafeHttpUrl(existingUrl, true)) {
      res.json({ clipImageUrl: existingUrl, cached: true });
      return;
    }

    const base64Part = imageDataUrl.slice('data:image/png;base64,'.length);
    const imgBuffer = Buffer.from(base64Part, 'base64');
    // Verify genuine PNG magic signature (89 50 4E 47 0D 0A 1A 0A)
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

    ensureDirs();
    const targetDir = path.resolve(CLIP_CACHE_DIR, slug, editionDate);
    if (!targetDir.startsWith(CLIP_CACHE_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid path.' });
      return;
    }
    fs.mkdirSync(targetDir, { recursive: true });
    const fileName = `${clipId}.png`;
    const filePath = path.resolve(targetDir, fileName);
    if (!filePath.startsWith(targetDir + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    fs.writeFileSync(filePath, imgBuffer);

    const clipImageUrl = `/api/epaper/public/clip-file/${encodeURIComponent(slug)}/${encodeURIComponent(editionDate)}/${encodeURIComponent(fileName)}`;

    if (matchedClipKey) {
      clipsMap[matchedClipKey] = { ...clipsMap[matchedClipKey], clipImageUrl };
      writeJsonMap(CLIPS_FILE, clipsMap);
    }

    if (matchedFirestoreDoc) {
      await matchedFirestoreDoc.ref.set({ clipImageUrl }, { merge: true });
    } else if (db && matchedClipKey) {
      await db.collection('epaperClips').doc(matchedClipKey).set({ clipImageUrl }, { merge: true }).catch(() => {});
    }

    res.json({ clipImageUrl });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to cache clip image.' });
  }
}

export function handleServeCachedClipImage(req: Request, res: Response): void {
  const slug = sanitizeEpaperSlug(String(req.params.slug || ''));
  const editionDate = String(req.params.editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10);
  const rawFile = String(req.params.filename || '').replace(/[^a-zA-Z0-9_.-]/g, '');

  if (!slug || !/^\d{4}-\d{2}-\d{2}$/.test(editionDate) || !rawFile.endsWith('.png') || rawFile.includes('..')) {
    res.status(404).end();
    return;
  }

  const filePath = path.resolve(CLIP_CACHE_DIR, slug, editionDate, rawFile);
  if (!filePath.startsWith(CLIP_CACHE_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.sendFile(filePath);
}

// =============================================================================
// Authenticated Publisher Portal & Domain Management Endpoints
// =============================================================================

export async function handleGetMyPortalSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const retentionDays = getRetentionDaysForPlan(req.resolvedEntitlement?.planId);
  let publication = findPublicationByOwner(caller.uid);
  const db = await tryGetAdminFirestore();

  if (!publication && db) {
    const pubSnap = await db.collection('epaperPublications').where('ownerUid', '==', caller.uid).limit(1).get();
    if (!pubSnap.empty) {
      const d = pubSnap.docs[0];
      publication = { ...(d.data() as EpaperPublication), id: d.id };
    }
  }

  const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
  let editions = publication
    ? Object.values(editionsMap)
        .filter((e) => e.slug === publication!.slug)
        .sort((a, b) => (b.editionDate || '').localeCompare(a.editionDate || ''))
    : [];

  if (publication && editions.length === 0 && db) {
    const edSnap = await db
      .collection('epaperEditions')
      .where('slug', '==', publication.slug)
      .limit(150)
      .get();
    editions = edSnap.docs
      .map((d: any) => ({ ...(d.data() as EpaperEdition), id: d.id }))
      .sort((a: EpaperEdition, b: EpaperEdition) => (b.editionDate || '').localeCompare(a.editionDate || ''));
  }

  res.json({
    publication,
    editions,
    retentionDays,
    cnameTarget: CNAME_TARGET,
  });
}

export async function handleCheckSlugAvailability(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const check = validateEpaperSlug(String(req.query.slug || ''));
  if (!check.valid) {
    res.json({ available: false, slug: check.slug, reason: check.error });
    return;
  }

  const existing = findPublicationBySlug(check.slug);
  if (existing && existing.ownerUid !== caller.uid) {
    res.json({ available: false, slug: check.slug, reason: 'This subdomain is already taken by another publisher.' });
    return;
  }

  const db = await tryGetAdminFirestore();
  if (db) {
    const snap = await db.collection('epaperPublications').doc(check.slug).get();
    if (snap.exists && snap.data()?.ownerUid !== caller.uid) {
      res.json({ available: false, slug: check.slug, reason: 'This subdomain is already taken by another publisher.' });
      return;
    }
  }

  res.json({ available: true, slug: check.slug });
}

export async function handleSaveMyPortalSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const slugCheck = validateEpaperSlug(String(req.body?.slug || ''));
  if (!slugCheck.valid) {
    res.status(400).json({ error: slugCheck.error });
    return;
  }

  const domainCheck = validateCustomDomain(String(req.body?.customDomain || ''));
  if (!domainCheck.valid) {
    res.status(400).json({ error: domainCheck.error });
    return;
  }

  const rawWebsiteUrl = String(req.body?.websiteUrl || '').trim();
  if (rawWebsiteUrl && !isSafeHttpUrl(rawWebsiteUrl, false)) {
    res.status(400).json({ error: 'Main Website URL must start with https:// or http://.' });
    return;
  }

  const rawLogoUrl = String(req.body?.logoUrl || '').trim();
  if (rawLogoUrl && !isSafeHttpUrl(rawLogoUrl, false)) {
    res.status(400).json({ error: 'Logo URL must start with https:// or http://.' });
    return;
  }

  const brandName = String(req.body?.brandName || '').trim().slice(0, 120);
  if (!brandName) {
    res.status(400).json({ error: 'Publication name is required.' });
    return;
  }

  const pubMap = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  const existingBySlug = pubMap[slugCheck.slug];
  if (existingBySlug && existingBySlug.ownerUid !== caller.uid) {
    res.status(409).json({ error: 'This subdomain is already claimed by another publisher.' });
    return;
  }

  const db = await tryGetAdminFirestore();
  if (db) {
    const slugDoc = await db.collection('epaperPublications').doc(slugCheck.slug).get();
    if (slugDoc.exists && slugDoc.data()?.ownerUid !== caller.uid) {
      res.status(409).json({ error: 'This subdomain is already claimed by another publisher.' });
      return;
    }
    if (domainCheck.domain) {
      const domSnap = await db
        .collection('epaperPublications')
        .where('customDomain', '==', domainCheck.domain)
        .limit(1)
        .get();
      if (!domSnap.empty && domSnap.docs[0].data()?.ownerUid !== caller.uid) {
        res.status(409).json({ error: 'This custom domain is already linked to another account.' });
        return;
      }
    }
  }

  if (domainCheck.domain) {
    const existingByDomain = Object.values(pubMap).find(
      (p) => p.customDomain === domainCheck.domain && p.ownerUid !== caller.uid
    );
    if (existingByDomain) {
      res.status(409).json({ error: 'This custom domain is already linked to another account.' });
      return;
    }
  }

  const previous = findPublicationByOwner(caller.uid);
  const nowIso = new Date().toISOString();
  const retentionDays = getRetentionDaysForPlan(req.resolvedEntitlement?.planId);
  const isSameDomain = previous?.customDomain && previous.customDomain === domainCheck.domain;
  const accentRaw = String(req.body?.accentColor || previous?.accentColor || '#1E3A8A').trim();
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(accentRaw) ? accentRaw : '#1E3A8A';

  const updated: EpaperPublication = {
    id: slugCheck.slug,
    slug: slugCheck.slug,
    tenantId: req.resolvedEntitlement?.tenantId || `tenant_${caller.uid}`,
    ownerUid: caller.uid,
    brandName,
    tagline: String(req.body?.tagline || '').trim().slice(0, 160),
    logoUrl: rawLogoUrl.slice(0, 500),
    accentColor,
    defaultEditionLabel: String(req.body?.defaultEditionLabel || 'Main Edition').trim().slice(0, 60),
    language: String(req.body?.language || 'en').trim().slice(0, 12),
    timezone: String(req.body?.timezone || 'Asia/Kolkata').trim().slice(0, 48),
    customDomain: domainCheck.domain || undefined,
    dnsVerifyToken: domainCheck.domain
      ? isSameDomain && previous?.dnsVerifyToken
        ? previous.dnsVerifyToken
        : `youpress-verify=${crypto.randomBytes(12).toString('hex')}`
      : undefined,
    domainStatus: !domainCheck.domain
      ? 'unconfigured'
      : isSameDomain
        ? previous.domainStatus
        : 'pending',
    domainVerifiedAt: isSameDomain ? previous?.domainVerifiedAt : undefined,
    domainLastError: isSameDomain ? previous?.domainLastError : undefined,
    cloudflareHostnameId: isSameDomain ? previous?.cloudflareHostnameId : undefined,
    cloudflareSslStatus: isSameDomain ? previous?.cloudflareSslStatus : undefined,
    retentionDays,
    published: req.body?.published !== false,
    websiteUrl: rawWebsiteUrl.slice(0, 300),
    latestEditionDate: previous?.latestEditionDate,
    totalEditions: previous?.totalEditions || 0,
    createdAt: previous?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (previous?.customDomain && previous.customDomain !== domainCheck.domain) {
    await deleteCloudflareCustomHostname(previous.cloudflareHostnameId, previous.customDomain);
  }

  // If slug changed, migrate editions & clips to new slug cleanly
  if (previous && previous.slug !== slugCheck.slug) {
    delete pubMap[previous.slug];
    const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
    for (const [eId, ed] of Object.entries(editionsMap)) {
      if (ed.slug === previous.slug) {
        editionsMap[eId] = { ...ed, slug: slugCheck.slug, publicationId: slugCheck.slug };
      }
    }
    writeJsonMap(EDITIONS_FILE, editionsMap);

    const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
    for (const [cId, cl] of Object.entries(clipsMap)) {
      if (cl.slug === previous.slug) {
        clipsMap[cId] = { ...cl, slug: slugCheck.slug, publicationId: slugCheck.slug };
      }
    }
    writeJsonMap(CLIPS_FILE, clipsMap);
  }

  pubMap[slugCheck.slug] = updated;
  writeJsonMap(PUBLICATIONS_FILE, pubMap);

  // Sync to GCP (default) Firestore when Admin SDK is available (reusing db handle)
  if (db) {
    await db.collection('epaperPublications').doc(slugCheck.slug).set(updated, { merge: true });
    if (previous && previous.slug !== slugCheck.slug) {
      await db.collection('epaperPublications').doc(previous.slug).delete().catch(() => {});
    }
  }

  res.json({ publication: updated });
}

export async function handleVerifyCustomDomain(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const pubMap = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  const pub = findPublicationByOwner(caller.uid);
  if (!pub || !pub.customDomain) {
    res.status(400).json({ error: 'Add and save a custom domain first.' });
    return;
  }

  const domain = pub.customDomain;
  const expectedToken = pub.dnsVerifyToken || '';
  const txtHost = `_youpress-verify.${domain}`;
  let txtMatched = false;
  let cnameMatched = false;

  try {
    const txtRecords = await dns.resolveTxt(txtHost);
    const flat = txtRecords.map((parts) => parts.join('')).map((s) => s.trim());
    txtMatched = flat.some((val) => val === expectedToken);
  } catch {
    txtMatched = false;
  }

  try {
    const cnames = await dns.resolveCname(domain);
    const normalizedTarget = CNAME_TARGET.toLowerCase().replace(/\.$/, '');
    cnameMatched = cnames.some(
      (c) => c.toLowerCase().replace(/\.$/, '') === normalizedTarget || c.toLowerCase().endsWith(`.${PRIMARY_EPAPER_DOMAIN}`)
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

  let cloudflareHostnameId = pub.cloudflareHostnameId;
  let cloudflareSslStatus = pub.cloudflareSslStatus;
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
        message = `${domain} DNS verified, but automatic SSL provisioning returned an error. Please retry in a minute.`;
      }
    }
  }

  const updated: EpaperPublication = {
    ...pub,
    domainStatus: verified ? 'verified' : 'pending',
    domainVerifiedAt: verified ? nowIso : pub.domainVerifiedAt,
    domainLastError: verified ? undefined : message,
    cloudflareHostnameId,
    cloudflareSslStatus,
    updatedAt: nowIso,
  };
  pubMap[pub.slug] = updated;
  writeJsonMap(PUBLICATIONS_FILE, pubMap);

  const db = await tryGetAdminFirestore();
  if (db) {
    await db.collection('epaperPublications').doc(pub.slug).set(updated, { merge: true });
  }

  res.json({
    verified,
    edgeProvisioned,
    sslStatus: cloudflareSslStatus,
    status: updated.domainStatus,
    message,
    publication: updated,
  });
}

export async function handleRemoveCustomDomain(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const pubMap = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  const pub = findPublicationByOwner(caller.uid);
  if (!pub) {
    res.status(404).json({ error: 'Portal not configured yet.' });
    return;
  }

  if (pub.customDomain || pub.cloudflareHostnameId) {
    await deleteCloudflareCustomHostname(pub.cloudflareHostnameId, pub.customDomain);
  }

  const updated: EpaperPublication = {
    ...pub,
    customDomain: undefined,
    dnsVerifyToken: undefined,
    domainStatus: 'unconfigured',
    domainVerifiedAt: undefined,
    domainLastError: undefined,
    cloudflareHostnameId: undefined,
    cloudflareSslStatus: undefined,
    updatedAt: new Date().toISOString(),
  };
  pubMap[pub.slug] = updated;
  writeJsonMap(PUBLICATIONS_FILE, pubMap);

  const db = await tryGetAdminFirestore();
  if (db) {
    await db.collection('epaperPublications').doc(pub.slug).set(updated, { merge: true });
  }

  res.json({ publication: updated });
}

export async function handlePublishEdition(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const pubMap = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  const pub = findPublicationByOwner(caller.uid);
  if (!pub) {
    res.status(400).json({ error: 'Set up your e-Paper subdomain in Portal Settings before publishing.' });
    return;
  }

  const editionDate = String(req.body?.editionDate || '').replace(/[^0-9-]/g, '').slice(0, 10) || getTodayIsoInTimezone(pub.timezone);
  const rawEditionId = String(req.body?.editionId || `${pub.slug}-${editionDate}`);
  const editionId = sanitizePathSegment(rawEditionId) || `${pub.slug}_${editionDate}`;
  const pdfUrl = safeUrlOrEmpty(req.body?.pdfUrl, false);
  if (!pdfUrl) {
    res.status(400).json({ error: 'A valid https:// or http:// PDF URL is required to publish an edition.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const retentionDays = getRetentionDaysForPlan(req.resolvedEntitlement?.planId || String(pub.retentionDays));
  const expiresAt = new Date(Date.now() + retentionDays * 86400_000).toISOString();

  const rawPages = Array.isArray(req.body?.pages) ? req.body.pages : [];
  const pages = rawPages.map((p: any, idx: number) => ({
    pageNum: Number(p?.pageNum) || idx + 1,
    label: String(p?.label || `Page ${Number(p?.pageNum) || idx + 1}`).slice(0, 60),
    imageUrl: safeUrlOrEmpty(p?.imageUrl, true),
    width: Math.max(100, Number(p?.width) || 1200),
    height: Math.max(100, Number(p?.height) || 1900),
    clipCount: Math.max(0, Number(p?.clipCount) || 0),
  }));

  const rawClips = Array.isArray(req.body?.clips) ? req.body.clips : [];
  const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
  // Remove previous clips for this editionId before replacing
  for (const key of Object.keys(clipsMap)) {
    if (clipsMap[key].editionId === editionId) delete clipsMap[key];
  }

  const clipsToPersist: EpaperClip[] = [];
  for (const rc of rawClips.slice(0, 400)) {
    const clipId = sanitizePathSegment(String(rc?.clipId || `p${rc?.pageNum || 1}-c${clipsToPersist.length + 1}`));
    const clip: EpaperClip = {
      id: `${editionId}__${clipId}`,
      clipId,
      publicationId: pub.slug,
      slug: pub.slug,
      editionId,
      editionDate,
      pageNum: Number(rc?.pageNum) || 1,
      newsId: rc?.newsId ? String(rc.newsId).slice(0, 120) : undefined,
      headline: String(rc?.headline || 'Editorial Story').trim().slice(0, 220),
      summary: rc?.summary ? String(rc.summary).trim().slice(0, 320) : undefined,
      layoutRole: rc?.layoutRole ? String(rc.layoutRole).slice(0, 40) : undefined,
      isContinuation: Boolean(rc?.isContinuation),
      bbox: clampBbox(rc?.bbox),
      clipImageUrl: safeUrlOrEmpty(rc?.clipImageUrl, true) || undefined,
      createdAt: nowIso,
    };
    clipsMap[clip.id] = clip;
    clipsToPersist.push(clip);
  }

  const edition: EpaperEdition = {
    id: editionId,
    publicationId: pub.slug,
    slug: pub.slug,
    tenantId: pub.tenantId,
    ownerUid: caller.uid,
    editionDate,
    editionLabel: String(req.body?.editionLabel || pub.defaultEditionLabel || 'Main Edition').slice(0, 60),
    editionTitle: String(req.body?.editionTitle || `${pub.brandName} — ${formatEditionDateLabel(editionDate)}`).slice(0, 160),
    language: String(req.body?.language || pub.language || 'en').slice(0, 16),
    status: 'published',
    pdfUrl,
    thumbnailUrl: safeUrlOrEmpty(req.body?.thumbnailUrl, true) || pages[0]?.imageUrl || undefined,
    sizeKb: Number(req.body?.sizeKb) || undefined,
    pages,
    pageCount: pages.length || Number(req.body?.pageCount) || 1,
    clipCount: clipsToPersist.length,
    source: req.body?.source === 'nightly_auto' ? 'nightly_auto' : 'manual',
    publishedAt: nowIso,
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
  editionsMap[editionId] = edition;
  pruneExpiredRecords(editionsMap, clipsMap);

  const pubEditions = Object.values(editionsMap).filter((e) => e.slug === pub.slug && e.status === 'published');
  const latestDate = pubEditions
    .map((e) => e.editionDate)
    .sort()
    .pop();

  pubMap[pub.slug] = {
    ...pub,
    latestEditionDate: latestDate || editionDate,
    totalEditions: pubEditions.length,
    retentionDays,
    updatedAt: nowIso,
  };

  writeJsonMap(EDITIONS_FILE, editionsMap);
  writeJsonMap(CLIPS_FILE, clipsMap);
  writeJsonMap(PUBLICATIONS_FILE, pubMap);

  const db = await tryGetAdminFirestore();
  if (db) {
    await db.collection('epaperEditions').doc(editionId).set(edition, { merge: true });
    const batch = db.batch();
    for (const c of clipsToPersist) {
      batch.set(db.collection('epaperClips').doc(c.id), c, { merge: true });
    }
    await batch.commit();
    await db.collection('epaperPublications').doc(pub.slug).set(
      {
        latestEditionDate: latestDate || editionDate,
        totalEditions: pubEditions.length,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  }

  const host =
    pub.customDomain && pub.domainStatus === 'verified'
      ? pub.customDomain
      : `${pub.slug}.${PRIMARY_EPAPER_DOMAIN}`;

  res.json({
    edition,
    clipCount: clipsToPersist.length,
    portalUrl: `https://${host}/${editionDate}`,
  });
}

export async function handleDeleteEdition(req: AuthenticatedRequest, res: Response): Promise<void> {
  const caller = req.verifiedCaller;
  if (!caller?.uid) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const editionId = String(req.params.editionId || '').trim();
  const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
  let existing: EpaperEdition | undefined = editionsMap[editionId];
  const db = await tryGetAdminFirestore();

  if (!existing && db) {
    const snap = await db.collection('epaperEditions').doc(editionId).get();
    if (snap.exists) existing = { ...(snap.data() as EpaperEdition), id: snap.id };
  }

  if (!existing) {
    res.status(404).json({ error: 'Edition not found.' });
    return;
  }
  if (existing.ownerUid !== caller.uid && !caller.isPlatformAdmin) {
    res.status(403).json({ error: 'You do not have permission to remove this edition.' });
    return;
  }

  const slug = existing.slug;
  delete editionsMap[editionId];
  const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
  for (const key of Object.keys(clipsMap)) {
    if (clipsMap[key].editionId === editionId) delete clipsMap[key];
  }
  writeJsonMap(EDITIONS_FILE, editionsMap);
  writeJsonMap(CLIPS_FILE, clipsMap);

  // Recalculate publication totalEditions & latestEditionDate cleanly
  const pubMap = readJsonMap<EpaperPublication>(PUBLICATIONS_FILE);
  const remainingEditions = Object.values(editionsMap).filter(
    (e) => e.slug === slug && e.status === 'published'
  );
  const nextLatestDate = remainingEditions.map((e) => e.editionDate).sort().pop();
  if (pubMap[slug]) {
    pubMap[slug] = {
      ...pubMap[slug],
      latestEditionDate: nextLatestDate,
      totalEditions: remainingEditions.length,
      updatedAt: new Date().toISOString(),
    };
    writeJsonMap(PUBLICATIONS_FILE, pubMap);
  }

  if (db) {
    await db.collection('epaperEditions').doc(editionId).delete().catch(() => {});
    // Clean up orphaned clip documents in batches
    const orphanSnap = await db.collection('epaperClips').where('editionId', '==', editionId).limit(450).get();
    if (!orphanSnap.empty) {
      const batch = db.batch();
      orphanSnap.docs.forEach((docSnap: any) => batch.delete(docSnap.ref));
      await batch.commit().catch(() => {});
    }
    await db.collection('epaperPublications').doc(slug).set(
      {
        latestEditionDate: nextLatestDate || null,
        totalEditions: remainingEditions.length,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    ).catch(() => {});
  }

  res.json({ deleted: true, editionId });
}

// =============================================================================
// Dynamic OpenGraph Injection for WhatsApp / Facebook / X Clip Sharing
// =============================================================================

export async function injectEpaperOpenGraphHtml(
  rawHtml: string,
  hostnameRaw: string,
  reqPath: string,
  originUrl?: string
): Promise<string | null> {
  const ctx = resolveEpaperHostContext(hostnameRaw, reqPath);
  if (!ctx.isPortalHost) return null;

  const db = await tryGetAdminFirestore();
  let pub: EpaperPublication | null = null;
  if (ctx.slug) {
    pub = findPublicationBySlug(ctx.slug);
    if (!pub && db) {
      const snap = await db.collection('epaperPublications').doc(ctx.slug).get();
      if (snap.exists && snap.data()?.published !== false) {
        pub = { ...(snap.data() as EpaperPublication), id: snap.id };
      }
    }
  } else if (ctx.customDomain) {
    pub = findPublicationByCustomDomain(ctx.customDomain);
    if (!pub && db) {
      const snap = await db
        .collection('epaperPublications')
        .where('customDomain', '==', normalizeCustomDomain(ctx.customDomain))
        .where('domainStatus', '==', 'verified')
        .where('published', '==', true)
        .limit(1)
        .get();
      if (!snap.empty) {
        pub = { ...(snap.docs[0].data() as EpaperPublication), id: snap.docs[0].id };
      }
    }
  }
  if (!pub || pub.published === false) return null;

  let title = `${pub.brandName} — Digital e-Paper`;
  let description = pub.tagline || `Read the daily broadsheet edition and archives of ${pub.brandName}.`;
  let imageUrl = pub.logoUrl || '';
  let canonicalUrl =
    originUrl ||
    `https://${pub.customDomain && pub.domainStatus === 'verified' ? pub.customDomain : `${pub.slug}.${PRIMARY_EPAPER_DOMAIN}`}${reqPath}`;

  if (ctx.clipDate && ctx.clipId) {
    const clipsMap = readJsonMap<EpaperClip>(CLIPS_FILE);
    let clip: EpaperClip | undefined = Object.values(clipsMap).find(
      (c) => c.slug === pub!.slug && c.editionDate === ctx.clipDate && c.clipId === ctx.clipId
    );
    if (!clip && db) {
      const snap = await db
        .collection('epaperClips')
        .where('slug', '==', pub.slug)
        .where('editionDate', '==', ctx.clipDate)
        .where('clipId', '==', ctx.clipId)
        .limit(1)
        .get();
      if (!snap.empty) {
        clip = { ...(snap.docs[0].data() as EpaperClip), id: snap.docs[0].id };
      }
    }
    if (clip) {
      title = `${clip.headline} | ${pub.brandName}`;
      description =
        clip.summary ||
        `Read this clipped article from ${pub.brandName} (${formatEditionDateLabel(clip.editionDate)}, Page ${clip.pageNum}).`;
      if (clip.clipImageUrl && isSafeHttpUrl(clip.clipImageUrl, true)) {
        imageUrl = clip.clipImageUrl.startsWith('http')
          ? clip.clipImageUrl
          : `${originUrl ? new URL(originUrl).origin : `https://${PRIMARY_EPAPER_DOMAIN}`}${clip.clipImageUrl}`;
      }
      canonicalUrl = buildPublicClipUrl(pub, clip.editionDate, clip.clipId);
    }
  } else {
    const targetDate = ctx.editionDate || pub.latestEditionDate;
    if (targetDate) {
      const editionsMap = readJsonMap<EpaperEdition>(EDITIONS_FILE);
      let ed: EpaperEdition | undefined = Object.values(editionsMap).find(
        (e) => e.slug === pub!.slug && e.editionDate === targetDate && e.status === 'published'
      );
      if (!ed && db) {
        const snap = await db
          .collection('epaperEditions')
          .where('slug', '==', pub.slug)
          .where('editionDate', '==', targetDate)
          .where('status', '==', 'published')
          .limit(1)
          .get();
        if (!snap.empty) {
          ed = { ...(snap.docs[0].data() as EpaperEdition), id: snap.docs[0].id };
        }
      }
      if (ed) {
        if (ctx.editionDate) {
          title = `${pub.brandName} — ${formatEditionDateLabel(ed.editionDate)} Edition`;
        }
        if (ed.thumbnailUrl && isSafeHttpUrl(ed.thumbnailUrl, true)) imageUrl = ed.thumbnailUrl;
      }
    }
  }

  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);
  const safeUrl = escapeHtmlAttr(canonicalUrl);
  const safeSite = escapeHtmlAttr(pub.brandName);
  const imageTag = imageUrl
    ? `\n  <meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />\n  <meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`
    : '';

  const ogBlock = `<title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <link rel="canonical" href="${safeUrl}" />
  <meta property="og:type" content="${ctx.clipId ? 'article' : 'website'}" />
  <meta property="og:site_name" content="${safeSite}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeUrl}" />${imageTag}
  <meta name="twitter:card" content="${imageUrl ? 'summary_large_image' : 'summary'}" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />`;

  // Replace default <title> and inject fresh OG tags before </head>
  let result = rawHtml.replace(/<title>[\s\S]*?<\/title>/i, '');
  result = result.replace(/<meta[^>]+(?:property="og:|name="twitter:|name="description")[^>]*>/gi, '');
  result = result.replace(/<\/head>/i, `  ${ogBlock}\n</head>`);
  return result;
}
