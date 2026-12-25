/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Publisher e-Paper Portal & Custom Domain Management Console.
 * Allows every publisher to configure their unique <slug>.youpress.in subdomain,
 * connect and verify a custom domain via DNS CNAME/TXT, inspect archive retention,
 * preview their public reader portal, and manage published issues.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ArchiveRetentionDays,
  EpaperEdition,
  EpaperPublication,
  PRIMARY_EPAPER_DOMAIN,
  buildPortalPreviewUrl,
  formatEditionDateLabel,
  isSafeHttpUrl,
  sanitizeEpaperSlug,
  validateCustomDomain,
  validateEpaperSlug,
} from '../../types/epaperPortal';
import { EpaperPortalService } from '../../services/epaperPortalService';
import { UserPortalService } from '../../services/userPortalService';

interface EPaperPortalSettingsPageProps {
  onNavigate?: (path: string) => void;
}

const ACCENT_PRESETS = [
  { label: 'Deep Ink', value: '#1E3A8A' },
  { label: 'Editorial Crimson', value: '#991B1B' },
  { label: 'Forest Press', value: '#14532D' },
  { label: 'Charcoal', value: '#1C1917' },
  { label: 'Terracotta', value: '#9A3412' },
];

export const EPaperPortalSettingsPage: React.FC<EPaperPortalSettingsPageProps> = ({
  onNavigate,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publication, setPublication] = useState<EpaperPublication | null>(null);
  const [editions, setEditions] = useState<EpaperEdition[]>([]);
  const [retentionDays, setRetentionDays] = useState<ArchiveRetentionDays>(30);
  const [cnameTarget, setCnameTarget] = useState(`epaper-edge.${PRIMARY_EPAPER_DOMAIN}`);

  // Editable form state
  const [slug, setSlug] = useState('');
  const [brandName, setBrandName] = useState('');
  const [tagline, setTagline] = useState('');
  const [accentColor, setAccentColor] = useState('#1E3A8A');
  const [defaultEditionLabel, setDefaultEditionLabel] = useState('Main Edition');
  const [language, setLanguage] = useState('en');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [customDomain, setCustomDomain] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [published, setPublished] = useState(true);

  const [slugStatus, setSlugStatus] = useState<{
    checked: boolean;
    available: boolean;
    message: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const slugCheckSeqRef = useRef(0);

  const localArchivePapers = UserPortalService.getDigitalEPapers().filter((p) =>
    UserPortalService.isValidSavedPdfUrl(p.pdfDownloadUrl)
  );

  const hydrateFromPub = (pub: EpaperPublication | null) => {
    setPublication(pub);
    if (!pub) return;
    setSlug(pub.slug || '');
    setBrandName(pub.brandName || '');
    setTagline(pub.tagline || '');
    setAccentColor(pub.accentColor || '#1E3A8A');
    setDefaultEditionLabel(pub.defaultEditionLabel || 'Main Edition');
    setLanguage(pub.language || 'en');
    setTimezone(pub.timezone || 'Asia/Kolkata');
    setCustomDomain(pub.customDomain || '');
    setWebsiteUrl(pub.websiteUrl || '');
    setPublished(pub.published !== false);
  };

  const loadSettings = async () => {
    setLoading(true);
    try {
      const data = await EpaperPortalService.getMyPortalSettings();
      hydrateFromPub(data.publication);
      setEditions(data.editions);
      setRetentionDays(data.retentionDays);
      setCnameTarget(data.cnameTarget);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Unable to load portal settings.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleCheckSlug = async () => {
    const seq = ++slugCheckSeqRef.current;
    const localCheck = validateEpaperSlug(slug);
    if (!localCheck.valid) {
      setSlugStatus({ checked: true, available: false, message: localCheck.error || 'Invalid subdomain.' });
      return;
    }
    const result = await EpaperPortalService.checkSlugAvailability(localCheck.slug);
    if (seq !== slugCheckSeqRef.current) return;
    setSlug(result.slug);
    setSlugStatus({
      checked: true,
      available: result.available,
      message: result.available
        ? `${result.slug}.${PRIMARY_EPAPER_DOMAIN} is available.`
        : result.reason || 'Subdomain is unavailable.',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const slugCheck = validateEpaperSlug(slug);
    if (!slugCheck.valid) {
      setFeedback({ type: 'error', text: slugCheck.error || 'Invalid subdomain.' });
      return;
    }

    const domainCheck = validateCustomDomain(customDomain);
    if (!domainCheck.valid) {
      setFeedback({ type: 'error', text: domainCheck.error || 'Invalid custom domain.' });
      return;
    }

    if (websiteUrl.trim() && !isSafeHttpUrl(websiteUrl.trim(), false)) {
      setFeedback({ type: 'error', text: 'Main Website URL must start with https:// or http://.' });
      return;
    }

    if (!brandName.trim()) {
      setFeedback({ type: 'error', text: 'Enter a publication masthead name.' });
      return;
    }

    setSaving(true);
    try {
      const saved = await EpaperPortalService.saveMyPortalSettings({
        slug: slugCheck.slug,
        brandName: brandName.trim(),
        tagline: tagline.trim(),
        accentColor,
        defaultEditionLabel: defaultEditionLabel.trim() || 'Main Edition',
        language,
        timezone,
        customDomain: domainCheck.domain,
        websiteUrl: websiteUrl.trim(),
        published,
      });
      hydrateFromPub(saved);
      setSlugStatus(null);
      setFeedback({
        type: 'success',
        text: `Portal saved. Live preview ready at /epaper/${saved.slug}.`,
      });
      await loadSettings();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to save portal settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyDomain = async () => {
    setVerifying(true);
    setFeedback(null);
    try {
      const res = await EpaperPortalService.verifyCustomDomain();
      if (res.publication) hydrateFromPub(res.publication);
      setFeedback({
        type: res.verified ? 'success' : 'error',
        text: res.message,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'DNS verification failed.' });
    } finally {
      setVerifying(false);
    }
  };

  const handleRemoveDomain = async () => {
    setFeedback(null);
    try {
      const updated = await EpaperPortalService.removeCustomDomain();
      hydrateFromPub(updated);
      setFeedback({ type: 'success', text: 'Custom domain removed from your portal.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not remove custom domain.' });
    }
  };

  const handlePublishSavedPaper = async (paper: (typeof localArchivePapers)[number]) => {
    if (!publication) {
      setFeedback({ type: 'error', text: 'Save your subdomain settings first before publishing an edition.' });
      return;
    }
    setPublishingId(paper.id);
    setFeedback(null);
    try {
      await EpaperPortalService.publishEditionFromArchive({
        editionId: paper.editionId || paper.id,
        editionDate: paper.editionDate,
        editionLabel: paper.district || publication.defaultEditionLabel,
        editionTitle: paper.editionTitle,
        pdfUrl: paper.pdfDownloadUrl || '',
        thumbnailUrl: paper.thumbnailUrl,
        pageCount: paper.pageCount,
        sizeKb: paper.sizeKb,
        language: paper.language?.toLowerCase() || publication.language,
      });
      setFeedback({
        type: 'success',
        text: `Published ${formatEditionDateLabel(paper.editionDate)} edition to your portal.`,
      });
      await loadSettings();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not publish edition.' });
    } finally {
      setPublishingId(null);
    }
  };

  const handleDeleteEdition = async (editionId: string) => {
    if (confirmDeleteId !== editionId) {
      setConfirmDeleteId(editionId);
      return;
    }
    try {
      await EpaperPortalService.unpublishEdition(editionId);
      setEditions((prev) => prev.filter((e) => e.id !== editionId));
      setConfirmDeleteId(null);
      setFeedback({ type: 'success', text: 'Edition removed from the public portal.' });
    } catch (err: any) {
      setConfirmDeleteId(null);
      setFeedback({ type: 'error', text: err?.message || 'Could not remove edition.' });
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl p-6 text-sm text-slate-600 dark:text-slate-400">
        Loading e-Paper portal settings...
      </div>
    );
  }

  const previewUrl = publication ? buildPortalPreviewUrl(publication.slug) : '';

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            e-Paper Portal &amp; Domains
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Launch your branded broadsheet reader on a dedicated subdomain and optional custom domain with click-to-zoom article clippings and daily archives.
          </p>
        </div>

        {publication && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.(`/epaper/${publication.slug}`)}
              className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Live Preview
            </button>
          </div>
        )}
      </div>

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Portal Identity & Subdomain Form */}
      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Publication Identity &amp; Subdomain
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Plan Archive Window: {retentionDays} days · Daily edition auto-publishes with mapped story clippings
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Portal Online
          </label>
        </div>

        {/* Subdomain Row */}
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Subdomain Address
            </label>
            <div className="mt-1.5 flex items-stretch gap-2">
              <div className="flex flex-1 overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:focus-within:border-slate-300">
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlug(sanitizeEpaperSlug(e.target.value));
                    setSlugStatus(null);
                  }}
                  placeholder="yourpaper"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 outline-none dark:text-slate-100"
                />
                <span className="flex items-center border-l border-slate-200 bg-slate-50 px-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  .{PRIMARY_EPAPER_DOMAIN}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCheckSlug()}
                className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Check
              </button>
            </div>
            {slugStatus && (
              <p
                className={`mt-1.5 text-xs ${
                  slugStatus.available
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {slugStatus.message}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Masthead Name
            </label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g., National Herald Daily"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Default Edition Label
            </label>
            <input
              type="text"
              value={defaultEditionLabel}
              onChange={(e) => setDefaultEditionLabel(e.target.value)}
              placeholder="Main Edition"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Primary Content Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="te">Telugu</option>
              <option value="ta">Tamil</option>
              <option value="kn">Kannada</option>
              <option value="ml">Malayalam</option>
              <option value="mr">Marathi</option>
              <option value="bn">Bengali</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="Asia/Kolkata">India Standard Time (IST)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tagline (Optional)
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Independent morning daily across India"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Main Website URL (Optional)
            </label>
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://example.in"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Accent Color Presets */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Reader Accent Color
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => setAccentColor(preset.value)}
                className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  accentColor === preset.value
                    ? 'border-slate-900 bg-slate-100 text-slate-900 dark:border-white dark:bg-slate-800 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-sm border border-black/10"
                  style={{ backgroundColor: preset.value }}
                />
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Domain Section */}
        <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Custom Domain (Optional)
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Connect your own address such as <code className="font-mono">epaper.yourpaper.in</code> alongside your <code className="font-mono">.{PRIMARY_EPAPER_DOMAIN}</code> subdomain.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              placeholder="epaper.yourpaper.in"
              className="h-10 min-w-[260px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {publication?.customDomain && (
              <button
                type="button"
                onClick={() => void handleRemoveDomain()}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-red-300 px-3.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          {/* DNS Verification Instructions */}
          {publication?.customDomain && (
            <div className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Domain Status:{' '}
                  <strong
                    className={
                      publication.domainStatus === 'verified'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {publication.domainStatus === 'verified' ? 'Verified' : 'Pending DNS Verification'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => void handleVerifyDomain()}
                  disabled={verifying}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
                >
                  <RefreshCw className={`h-3 w-3 ${verifying ? 'animate-spin' : ''}`} />
                  {verifying ? 'Checking DNS...' : 'Verify Domain'}
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                  <div className="font-mono text-slate-700 dark:text-slate-300">
                    CNAME · <strong>{publication.customDomain}</strong> → <strong>{cnameTarget}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('cname', cnameTarget)}
                    className="inline-flex cursor-pointer items-center gap-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    {copiedKey === 'cname' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy
                  </button>
                </div>

                {publication.dnsVerifyToken && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
                    <div className="break-all font-mono text-slate-700 dark:text-slate-300">
                      TXT · <strong>_youpress-verify.{publication.customDomain}</strong> →{' '}
                      <strong>{publication.dnsVerifyToken}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText('txt', publication.dnsVerifyToken || '')}
                      className="inline-flex cursor-pointer items-center gap-1 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      {copiedKey === 'txt' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy
                    </button>
                  </div>
                )}
              </div>

              {publication.domainLastError && publication.domainStatus !== 'verified' && (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  {publication.domainLastError}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          {previewUrl ? (
            <button
              type="button"
              onClick={() => void copyText('preview', previewUrl)}
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              {copiedKey === 'preview' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedKey === 'preview' ? 'Preview Link Copied' : previewUrl}
            </button>
          ) : (
            <span className="text-xs text-slate-500">Save your settings to activate your reader address.</span>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-slate-900 px-5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {saving ? 'Saving...' : 'Save Portal Settings'}
          </button>
        </div>
      </form>

      {/* Published Editions Archive Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Published Portal Editions
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {editions.length} live editions · Retained for {retentionDays} days based on your active plan
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('/newspaper/print-edition')}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Create New Edition
          </button>
        </div>

        {editions.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No editions are published on your portal yet. Every new edition compiled in Print Edition will appear here automatically with mapped clickable stories.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-2 w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-3 pr-4 font-medium">Date</th>
                  <th className="py-3 pr-4 font-medium">Edition</th>
                  <th className="py-3 pr-4 font-medium">Pages</th>
                  <th className="py-3 pr-4 font-medium">Mapped Clips</th>
                  <th className="py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {editions.map((ed) => (
                  <tr key={ed.id} className="text-slate-800 dark:text-slate-200">
                    <td className="py-3 pr-4 font-medium tabular-nums">
                      {formatEditionDateLabel(ed.editionDate)}
                    </td>
                    <td className="py-3 pr-4">{ed.editionLabel}</td>
                    <td className="py-3 pr-4 tabular-nums">{ed.pageCount}</td>
                    <td className="py-3 pr-4 tabular-nums">{ed.clipCount || 0}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate?.(`/epaper/${ed.slug}/${ed.editionDate}`)}
                          className="cursor-pointer font-medium text-blue-700 hover:underline dark:text-blue-400"
                        >
                          View
                        </button>
                        {confirmDeleteId === ed.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteEdition(ed.id)}
                              className="cursor-pointer font-semibold text-red-700 hover:underline dark:text-red-400"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="cursor-pointer text-slate-500 hover:underline dark:text-slate-400"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteEdition(ed.id)}
                            className="cursor-pointer font-medium text-red-700 hover:underline dark:text-red-400"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Quick Publish Existing Saved PDF Archives */}
      {localArchivePapers.length > 0 && publication && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Publish From Saved PDF Archive
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Push previously rendered editions directly to your public portal archive.
            </p>
          </div>

          <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
            {localArchivePapers.slice(0, 10).map((paper) => {
              const alreadyLive = editions.some(
                (ed) => ed.editionDate === paper.editionDate
              );
              return (
                <li
                  key={paper.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {paper.editionTitle}
                    </p>
                    <p className="mt-0.5 text-slate-500 tabular-nums dark:text-slate-400">
                      {formatEditionDateLabel(paper.editionDate)} · {paper.pageCount} pages
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={publishingId === paper.id}
                    onClick={() => void handlePublishSavedPaper(paper)}
                    className="inline-flex h-8 cursor-pointer items-center rounded-md border border-slate-300 bg-white px-3 font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {publishingId === paper.id
                      ? 'Publishing...'
                      : alreadyLive
                        ? 'Republish'
                        : 'Publish to Portal'}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};
