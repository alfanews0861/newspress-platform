/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Client Service for Public e-Paper Portals, Archives, Clipping & Publisher Domain Settings.
 * Connects to GCP (default) Firestore for fast public reads and server API routes for mutations.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { isFirebaseConfigured } from '../config/firebase';
import { auth, db } from './firebase';
import {
  EpaperClip,
  EpaperEdition,
  EpaperPublication,
  normalizeCustomDomain,
  sanitizeEpaperSlug,
} from '../types/epaperPortal';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth?.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Proceed without token so server responds with 401 cleanly
    }
  }
  return headers;
}

export class EpaperPortalService {
  /**
   * Public lookup of a published e-Paper portal by subdomain slug.
   */
  static async getPublicationBySlug(rawSlug: string): Promise<EpaperPublication | null> {
    const slug = sanitizeEpaperSlug(rawSlug);
    if (!slug) return null;

    if (isFirebaseConfigured && db) {
      try {
        const snap = await getDoc(doc(db, 'epaperPublications', slug));
        if (snap.exists()) {
          const data = snap.data() as EpaperPublication;
          if (data.published !== false) {
            return { ...data, id: snap.id };
          }
        }
      } catch (err) {
        console.warn('[EpaperPortalService] Firestore slug lookup fallback:', err);
      }
    }

    try {
      const resp = await fetch(`/api/epaper/public/publication?slug=${encodeURIComponent(slug)}`);
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.publication || null;
    } catch {
      return null;
    }
  }

  /**
   * Public lookup of a published e-Paper portal by verified custom domain.
   */
  static async getPublicationByCustomDomain(rawDomain: string): Promise<EpaperPublication | null> {
    const domain = normalizeCustomDomain(rawDomain);
    if (!domain) return null;

    if (isFirebaseConfigured && db) {
      try {
        const q = query(
          collection(db, 'epaperPublications'),
          where('customDomain', '==', domain),
          where('domainStatus', '==', 'verified'),
          where('published', '==', true),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const d = snap.docs[0];
          return { ...(d.data() as EpaperPublication), id: d.id };
        }
      } catch (err) {
        console.warn('[EpaperPortalService] Firestore domain lookup fallback:', err);
      }
    }

    try {
      const resp = await fetch(`/api/epaper/public/publication?domain=${encodeURIComponent(domain)}`);
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.publication || null;
    } catch {
      return null;
    }
  }

  /**
   * Loads published editions for a publication (newest first, up to retention cap).
   */
  static async listPublishedEditions(slug: string, maxItems = 120): Promise<EpaperEdition[]> {
    const cleanSlug = sanitizeEpaperSlug(slug);
    if (!cleanSlug) return [];

    if (isFirebaseConfigured && db) {
      try {
        const q = query(
          collection(db, 'epaperEditions'),
          where('slug', '==', cleanSlug),
          where('status', '==', 'published'),
          limit(maxItems)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          const items = snap.docs.map((d) => ({ ...(d.data() as EpaperEdition), id: d.id }));
          return items
            .filter((ed) => !ed.expiresAt || ed.expiresAt > new Date().toISOString())
            .sort((a, b) => {
              const dateDiff = (b.editionDate || '').localeCompare(a.editionDate || '');
              if (dateDiff !== 0) return dateDiff;
              return (b.publishedAt || '').localeCompare(a.publishedAt || '');
            });
        }
      } catch (err) {
        console.warn('[EpaperPortalService] Editions query fallback:', err);
      }
    }

    try {
      const resp = await fetch(`/api/epaper/public/editions?slug=${encodeURIComponent(cleanSlug)}`);
      if (!resp.ok) return [];
      const json = await resp.json();
      return Array.isArray(json?.editions) ? json.editions : [];
    } catch {
      return [];
    }
  }

  /**
   * Loads mapped clickable article clips for a given published edition.
   */
  static async listClipsForEdition(editionId: string): Promise<EpaperClip[]> {
    if (!editionId) return [];

    if (isFirebaseConfigured && db) {
      try {
        const q = query(
          collection(db, 'epaperClips'),
          where('editionId', '==', editionId),
          limit(400)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          return snap.docs
            .map((d) => ({ ...(d.data() as EpaperClip), id: d.id }))
            .sort((a, b) => a.pageNum - b.pageNum || a.bbox.yPct - b.bbox.yPct || a.bbox.xPct - b.bbox.xPct);
        }
      } catch (err) {
        console.warn('[EpaperPortalService] Clips query fallback:', err);
      }
    }

    try {
      const resp = await fetch(`/api/epaper/public/clips?editionId=${encodeURIComponent(editionId)}`);
      if (!resp.ok) return [];
      const json = await resp.json();
      return Array.isArray(json?.clips) ? json.clips : [];
    } catch {
      return [];
    }
  }

  /**
   * Fetches the authenticated publisher's own e-Paper portal configuration.
   */
  static async getMyPortalSettings(): Promise<{
    publication: EpaperPublication | null;
    editions: EpaperEdition[];
    retentionDays: 30 | 90 | 365;
    cnameTarget: string;
  }> {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/epaper/settings', { headers });
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.error || 'Could not load portal settings.');
    }
    return {
      publication: json.publication || null,
      editions: Array.isArray(json.editions) ? json.editions : [],
      retentionDays: json.retentionDays || 30,
      cnameTarget: json.cnameTarget || 'epaper-edge.youpress.in',
    };
  }

  /**
   * Checks whether a subdomain slug is available.
   */
  static async checkSlugAvailability(slug: string): Promise<{
    available: boolean;
    slug: string;
    reason?: string;
  }> {
    const headers = await getAuthHeaders();
    const resp = await fetch(`/api/epaper/check-slug?slug=${encodeURIComponent(slug)}`, { headers });
    const json = await resp.json();
    if (!resp.ok) {
      return { available: false, slug: sanitizeEpaperSlug(slug), reason: json?.error || 'Check failed.' };
    }
    return json;
  }

  /**
   * Saves publisher portal identity, subdomain slug, and optional custom domain.
   */
  static async saveMyPortalSettings(payload: {
    slug: string;
    brandName: string;
    tagline?: string;
    logoUrl?: string;
    accentColor?: string;
    defaultEditionLabel?: string;
    language?: string;
    timezone?: string;
    customDomain?: string;
    websiteUrl?: string;
    published?: boolean;
  }): Promise<EpaperPublication> {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/epaper/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.error || 'Failed to save portal settings.');
    }
    return json.publication as EpaperPublication;
  }

  /**
   * Runs a real server-side DNS lookup to verify CNAME/TXT ownership of a custom domain.
   */
  static async verifyCustomDomain(): Promise<{
    verified: boolean;
    status: 'verified' | 'pending' | 'error';
    message: string;
    publication?: EpaperPublication;
  }> {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/epaper/verify-domain', {
      method: 'POST',
      headers,
    });
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.error || 'Domain verification failed.');
    }
    return json;
  }

  /**
   * Removes an existing custom domain from the publisher's portal.
   */
  static async removeCustomDomain(): Promise<EpaperPublication> {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/epaper/custom-domain', {
      method: 'DELETE',
      headers,
    });
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.error || 'Could not remove custom domain.');
    }
    return json.publication as EpaperPublication;
  }

  /**
   * Uploads a client-cropped branded PNG clip so WhatsApp/Facebook previews load fast.
   */
  static async cacheClipImage(params: {
    slug: string;
    editionDate: string;
    clipId: string;
    imageDataUrl: string;
  }): Promise<string | null> {
    try {
      const resp = await fetch('/api/epaper/public/clip-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      return json?.clipImageUrl || null;
    } catch {
      return null;
    }
  }

  /**
   * Publishes or unpublishes an existing edition record on the portal.
   */
  static async publishEditionFromArchive(payload: {
    editionId: string;
    editionDate: string;
    editionLabel?: string;
    editionTitle?: string;
    pdfUrl: string;
    thumbnailUrl?: string;
    pageCount?: number;
    sizeKb?: number;
    language?: string;
    pages?: Array<{
      pageNum: number;
      label?: string;
      imageUrl: string;
      width: number;
      height: number;
      clipCount?: number;
    }>;
    clips?: Array<{
      clipId: string;
      pageNum: number;
      newsId?: string;
      headline: string;
      summary?: string;
      layoutRole?: string;
      bbox: { xPct: number; yPct: number; wPct: number; hPct: number };
    }>;
  }): Promise<{ edition: EpaperEdition; clipCount: number; portalUrl: string }> {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/epaper/publish-edition', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(json?.error || 'Could not publish edition to portal.');
    }
    return json;
  }

  /**
   * Deletes an edition from the public portal.
   */
  static async unpublishEdition(editionId: string): Promise<void> {
    const headers = await getAuthHeaders();
    const resp = await fetch(`/api/epaper/editions/${encodeURIComponent(editionId)}`, {
      method: 'DELETE',
      headers,
    });
    if (!resp.ok) {
      const json = await resp.json().catch(() => ({}));
      throw new Error(json?.error || 'Failed to remove edition from portal.');
    }
  }
}
