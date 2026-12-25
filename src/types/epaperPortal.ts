/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Public e-Paper Portal, Subdomain, Custom Domain & Clipping Types
 * Strictly English UI/UX conventions — zero internal jargon.
 */

export type ArchiveRetentionDays = 30 | 90 | 365;

export type EpaperDomainStatus = 'unconfigured' | 'pending' | 'verified' | 'error';

export type EpaperEditionStatus = 'draft' | 'published' | 'archived';

export interface EpaperPublication {
  /** Primary document ID (matches canonical lowercase slug for instant lookup) */
  id: string;
  /** Unique subdomain slug: <slug>.youpress.in */
  slug: string;
  /** Owning publisher tenant ID */
  tenantId: string;
  /** Owning user UID */
  ownerUid: string;
  /** Display newspaper masthead title */
  brandName: string;
  /** Optional subtitle / tagline shown beneath masthead */
  tagline?: string;
  /** Publisher logo URL */
  logoUrl?: string;
  /** Primary broadsheet accent hex (defaults to Deep Ink #1E3A8A) */
  accentColor: string;
  /** Default edition region label (e.g., "Main Edition") */
  defaultEditionLabel: string;
  /** Publication primary language code */
  language: string;
  /** Timezone for daily edition resolution (default Asia/Kolkata) */
  timezone: string;
  /** Optional custom domain (e.g., epaper.dailyexample.in) */
  customDomain?: string;
  /** DNS verification token for custom domain TXT record */
  dnsVerifyToken?: string;
  /** Custom domain verification state */
  domainStatus: EpaperDomainStatus;
  /** Last DNS verification timestamp */
  domainVerifiedAt?: string;
  /** Last verification error message if any */
  domainLastError?: string;
  /** Cloudflare for SaaS custom hostname record ID (server-only) */
  cloudflareHostnameId?: string;
  /** Cloudflare SSL certificate status for custom domain */
  cloudflareSslStatus?: string;
  /** Subscription-derived archive retention window */
  retentionDays: ArchiveRetentionDays;
  /** Whether the public reader portal is live */
  published: boolean;
  /** Optional website back-link */
  websiteUrl?: string;
  /** Most recent published edition date (YYYY-MM-DD) */
  latestEditionDate?: string;
  /** Total published edition count */
  totalEditions?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EpaperPageInfo {
  pageNum: number;
  /** Section/page label (e.g., "Front Page", "Page 2") */
  label?: string;
  /** High-resolution public raster image URL (WebP/JPEG) for instant rendering & cropping */
  imageUrl: string;
  /** Natural pixel width of rendered page image */
  width: number;
  /** Natural pixel height of rendered page image */
  height: number;
  /** Number of interactive mapped article clips on this page */
  clipCount: number;
}

export interface EpaperEdition {
  id: string;
  publicationId: string;
  slug: string;
  tenantId: string;
  ownerUid?: string;
  /** Canonical publication date (YYYY-MM-DD) */
  editionDate: string;
  /** Edition label (e.g., "Main Edition", "Morning Edition") */
  editionLabel: string;
  /** Display title */
  editionTitle: string;
  /** Language code */
  language: string;
  /** Edition status */
  status: EpaperEditionStatus;
  /** Full public downloadable PDF URL */
  pdfUrl: string;
  /** Front-page thumbnail URL */
  thumbnailUrl?: string;
  /** File size in KB */
  sizeKb?: number;
  /** Ordered rendered page entries */
  pages: EpaperPageInfo[];
  pageCount: number;
  clipCount: number;
  source?: 'manual' | 'nightly_auto';
  publishedAt: string;
  /** ISO timestamp when this edition expires per plan retention policy */
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface EpaperClipBbox {
  /** Percentage offset from left edge of page (0–100) */
  xPct: number;
  /** Percentage offset from top edge of page (0–100) */
  yPct: number;
  /** Percentage width relative to page width (0–100) */
  wPct: number;
  /** Percentage height relative to page height (0–100) */
  hPct: number;
}

export interface EpaperClip {
  id: string;
  clipId: string;
  publicationId: string;
  slug: string;
  editionId: string;
  editionDate: string;
  pageNum: number;
  /** Story identifier from source layout */
  newsId?: string;
  headline: string;
  summary?: string;
  layoutRole?: string;
  isContinuation?: boolean;
  /** Normalized coordinates on its parent page image */
  bbox: EpaperClipBbox;
  /** Cached cropped & branded PNG image URL for instant OpenGraph & WhatsApp previews */
  clipImageUrl?: string;
  createdAt: string;
}

export const PRIMARY_EPAPER_DOMAIN = 'youpress.in';

export const RESERVED_EPAPER_SLUGS = new Set<string>([
  'www',
  'app',
  'api',
  'admin',
  'mail',
  'smtp',
  'imap',
  'pop',
  'ftp',
  'cdn',
  'static',
  'assets',
  'media',
  'images',
  'docs',
  'help',
  'support',
  'status',
  'billing',
  'payments',
  'login',
  'signin',
  'signup',
  'auth',
  'dashboard',
  'studio',
  'newsroom',
  'wire',
  'marketplace',
  'epaper',
  'blog',
  'legal',
  'privacy',
  'terms',
  'youpress',
  'alfanews',
  'alfanewgen',
  'test',
  'dev',
  'staging',
  'preview',
]);

export function sanitizeEpaperSlug(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 48);
}

export function validateEpaperSlug(input: string): { valid: boolean; slug: string; error?: string } {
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

export function normalizeCustomDomain(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
}

export function validateCustomDomain(input: string): { valid: boolean; domain: string; error?: string } {
  const domain = normalizeCustomDomain(input);
  if (!domain) {
    return { valid: true, domain: '' };
  }
  if (domain.length > 253) {
    return { valid: false, domain, error: 'Domain name is too long.' };
  }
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

export function getRetentionDaysForPlan(planTier?: string): ArchiveRetentionDays {
  const normalized = String(planTier || '').toLowerCase();
  if (
    normalized.includes('premium') ||
    normalized.includes('enterprise') ||
    normalized.includes('media_house') ||
    normalized.includes('max') ||
    normalized.includes('annual')
  ) {
    return 365;
  }
  if (
    normalized.includes('standard') ||
    normalized.includes('pro') ||
    normalized.includes('growth') ||
    normalized.includes('newsroom')
  ) {
    return 90;
  }
  return 30;
}

export function getTodayIsoInTimezone(timezone = 'Asia/Kolkata'): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export interface EpaperHostContext {
  isPortalHost: boolean;
  mode: 'none' | 'subdomain' | 'custom_domain' | 'path';
  slug?: string;
  customDomain?: string;
  clipDate?: string;
  clipId?: string;
  editionDate?: string;
}

/**
 * Resolves whether the current request belongs to a publisher's public e-Paper portal
 * (via wildcard subdomain <slug>.youpress.in, verified custom domain, or /epaper/:slug preview path).
 */
export function resolveEpaperHostContext(
  hostnameRaw?: string,
  pathnameRaw?: string
): EpaperHostContext {
  const hostname = String(
    hostnameRaw ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .toLowerCase()
    .replace(/:\d+$/, '');
  const pathname = String(
    pathnameRaw ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  );

  // Check path-based preview routing first: /epaper/:slug[/YYYY-MM-DD][/clip/:clipId]
  const pathClipMatch = pathname.match(/^\/epaper\/([a-z0-9-]+)\/clip\/(\d{4}-\d{2}-\d{2})\/([a-zA-Z0-9_-]+)\/?$/i);
  if (pathClipMatch) {
    return {
      isPortalHost: true,
      mode: 'path',
      slug: sanitizeEpaperSlug(pathClipMatch[1]),
      clipDate: pathClipMatch[2],
      clipId: pathClipMatch[3],
      editionDate: pathClipMatch[2],
    };
  }

  const pathDateMatch = pathname.match(/^\/epaper\/([a-z0-9-]+)\/(\d{4}-\d{2}-\d{2})\/?$/i);
  if (pathDateMatch) {
    return {
      isPortalHost: true,
      mode: 'path',
      slug: sanitizeEpaperSlug(pathDateMatch[1]),
      editionDate: pathDateMatch[2],
    };
  }

  const pathRootMatch = pathname.match(/^\/epaper\/([a-z0-9-]+)\/?$/i);
  if (pathRootMatch) {
    return {
      isPortalHost: true,
      mode: 'path',
      slug: sanitizeEpaperSlug(pathRootMatch[1]),
    };
  }

  // Known platform hosts never trigger hostname-based portal mode
  const isLocalOrPlatform =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === PRIMARY_EPAPER_DOMAIN ||
    hostname === `www.${PRIMARY_EPAPER_DOMAIN}` ||
    hostname.endsWith('.run.app') ||
    hostname.endsWith('.web.app') ||
    hostname.endsWith('.firebaseapp.com') ||
    hostname.endsWith('.appspot.com') ||
    hostname.endsWith('.googleusercontent.com');

  if (isLocalOrPlatform) {
    return { isPortalHost: false, mode: 'none' };
  }

  const clipSubMatch = pathname.match(/^\/clip\/(\d{4}-\d{2}-\d{2})\/([a-zA-Z0-9_-]+)\/?$/i);
  const dateSubMatch = pathname.match(/^\/(\d{4}-\d{2}-\d{2})\/?$/);

  const subSuffix = `.${PRIMARY_EPAPER_DOMAIN}`;
  if (hostname.endsWith(subSuffix)) {
    const sub = hostname.slice(0, -subSuffix.length);
    if (sub && !sub.includes('.') && !RESERVED_EPAPER_SLUGS.has(sub)) {
      return {
        isPortalHost: true,
        mode: 'subdomain',
        slug: sanitizeEpaperSlug(sub),
        clipDate: clipSubMatch?.[1],
        clipId: clipSubMatch?.[2],
        editionDate: clipSubMatch?.[1] || dateSubMatch?.[1],
      };
    }
    return { isPortalHost: false, mode: 'none' };
  }

  // External hostname -> Custom publisher domain lookup
  return {
    isPortalHost: true,
    mode: 'custom_domain',
    customDomain: hostname,
    clipDate: clipSubMatch?.[1],
    clipId: clipSubMatch?.[2],
    editionDate: clipSubMatch?.[1] || dateSubMatch?.[1],
  };
}

export function buildPublicEditionUrl(
  pub: Pick<EpaperPublication, 'slug' | 'customDomain' | 'domainStatus'>,
  editionDate?: string,
  preferPathPreview = false
): string {
  const safeSlug = sanitizeEpaperSlug(pub.slug);
  if (preferPathPreview) {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : `https://${PRIMARY_EPAPER_DOMAIN}`;
    return editionDate
      ? `${origin}/epaper/${safeSlug}/${editionDate}`
      : `${origin}/epaper/${safeSlug}`;
  }
  const host =
    pub.customDomain && pub.domainStatus === 'verified'
      ? pub.customDomain
      : `${safeSlug}.${PRIMARY_EPAPER_DOMAIN}`;
  return editionDate ? `https://${host}/${editionDate}` : `https://${host}`;
}

export function buildPublicClipUrl(
  pub: Pick<EpaperPublication, 'slug' | 'customDomain' | 'domainStatus'>,
  editionDate: string,
  clipId: string,
  preferPathPreview = false
): string {
  const safeSlug = sanitizeEpaperSlug(pub.slug);
  const safeClip = encodeURIComponent(clipId);
  if (preferPathPreview) {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : `https://${PRIMARY_EPAPER_DOMAIN}`;
    return `${origin}/epaper/${safeSlug}/clip/${editionDate}/${safeClip}`;
  }
  const host =
    pub.customDomain && pub.domainStatus === 'verified'
      ? pub.customDomain
      : `${safeSlug}.${PRIMARY_EPAPER_DOMAIN}`;
  return `https://${host}/clip/${editionDate}/${safeClip}`;
}

export function buildPortalPreviewUrl(slug: string, editionDate?: string): string {
  const safeSlug = sanitizeEpaperSlug(slug);
  const origin =
    typeof window !== 'undefined' ? window.location.origin : `https://${PRIMARY_EPAPER_DOMAIN}`;
  return editionDate
    ? `${origin}/epaper/${safeSlug}/${editionDate}`
    : `${origin}/epaper/${safeSlug}`;
}

export function formatEditionDateLabel(dateStr: string): string {
  const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function isSafeHttpUrl(raw?: string | null, allowRelative = false): boolean {
  const val = String(raw || '').trim();
  if (!val || val === '#') return false;
  if (allowRelative && val.startsWith('/') && !val.startsWith('//')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
