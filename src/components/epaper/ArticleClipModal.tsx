/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Interactive Article Clip Zoom & Share Lightbox
 * Crops the selected broadsheet story region onto a branded high-resolution canvas
 * for reading zoom, direct PNG download, mobile Web Share, and WhatsApp/Facebook links.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import {
  EpaperClip,
  EpaperPageInfo,
  EpaperPublication,
  PRIMARY_EPAPER_DOMAIN,
  buildPublicClipUrl,
  formatEditionDateLabel,
} from '../../types/epaperPortal';
import { EpaperPortalService } from '../../services/epaperPortalService';

interface ArticleClipModalProps {
  publication: EpaperPublication;
  pageInfo: EpaperPageInfo;
  clip: EpaperClip;
  preferPathPreview: boolean;
  onClose: () => void;
}

export const ArticleClipModal: React.FC<ArticleClipModalProps> = ({
  publication,
  pageInfo,
  clip,
  preferPathPreview,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);
  const [croppedDataUrl, setCroppedDataUrl] = useState<string>('');
  const [cropError, setCropError] = useState<string>('');
  const [isCropping, setIsCropping] = useState(true);
  const cachedUploadRef = useRef(false);

  const shareUrl = useMemo(
    () => buildPublicClipUrl(publication, clip.editionDate, clip.clipId, preferPathPreview),
    [publication, clip.editionDate, clip.clipId, preferPathPreview]
  );

  const displayHost = useMemo(() => {
    if (publication.customDomain && publication.domainStatus === 'verified') {
      return publication.customDomain;
    }
    return `${publication.slug}.${PRIMARY_EPAPER_DOMAIN}`;
  }, [publication]);

  const dateLabel = useMemo(() => formatEditionDateLabel(clip.editionDate), [clip.editionDate]);

  const shareText = useMemo(
    () => `${clip.headline} — ${publication.brandName} (${dateLabel}, Page ${clip.pageNum})`,
    [clip.headline, publication.brandName, dateLabel, clip.pageNum]
  );

  // Close on Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))));
      if (e.key === '-') setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Render high-resolution branded clipping canvas
  useEffect(() => {
    let active = true;
    setIsCropping(true);
    setCropError('');
    setCroppedDataUrl('');

    if (!pageInfo?.imageUrl) {
      setIsCropping(false);
      setCropError('Page raster image is unavailable for direct clipping.');
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      if (!active) return;
      try {
        const natW = img.naturalWidth || pageInfo.width || 1200;
        const natH = img.naturalHeight || pageInfo.height || 1900;

        // Add subtle safety margin around the mapped article box
        const padPct = 0.6;
        const sxPct = Math.max(0, clip.bbox.xPct - padPct);
        const syPct = Math.max(0, clip.bbox.yPct - padPct);
        const swPct = Math.min(100 - sxPct, clip.bbox.wPct + padPct * 2);
        const shPct = Math.min(100 - syPct, clip.bbox.hPct + padPct * 2);

        const sx = Math.floor((sxPct / 100) * natW);
        const sy = Math.floor((syPct / 100) * natH);
        const sw = Math.max(80, Math.round((swPct / 100) * natW));
        const sh = Math.max(80, Math.round((shPct / 100) * natH));

        // Upscale narrow single-column clippings & enforce min width so masthead never overlaps date
        const scale = sw < 650 ? 2 : 1.25;
        const drawW = Math.min(1800, Math.max(520, Math.round(sw * scale)));
        const drawH = Math.round((sh / sw) * drawW);
        const padX = 28;
        const headerH = 54;
        const footerH = 44;

        const canvas = document.createElement('canvas');
        canvas.width = drawW + padX * 2;
        canvas.height = drawH + headerH + footerH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Canvas rendering unavailable.');
        }

        // Paper background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Branded top header rule
        ctx.fillStyle = publication.accentColor || '#1E3A8A';
        ctx.fillRect(0, 0, canvas.width, 5);

        ctx.fillStyle = '#57534E';
        ctx.font = '500 13px sans-serif';
        ctx.textBaseline = 'middle';
        const rightMeta = `${dateLabel}  ·  Page ${clip.pageNum}`;
        const metaW = ctx.measureText(rightMeta).width;
        ctx.fillText(rightMeta, canvas.width - padX - metaW, 30);

        ctx.fillStyle = '#1C1917';
        ctx.font = '700 22px Georgia, serif';
        const maxBrandW = Math.max(120, canvas.width - padX * 2 - metaW - 20);
        ctx.fillText(publication.brandName, padX, 29, maxBrandW);

        ctx.strokeStyle = '#D6D3D1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, headerH - 4);
        ctx.lineTo(canvas.width - padX, headerH - 4);
        ctx.stroke();

        // Draw cropped news story
        ctx.drawImage(img, sx, sy, sw, sh, padX, headerH + 2, drawW, drawH);

        // Subtle footer attribution strip
        const footTop = headerH + drawH + 8;
        ctx.strokeStyle = '#E7E5E4';
        ctx.beginPath();
        ctx.moveTo(padX, footTop);
        ctx.lineTo(canvas.width - padX, footTop);
        ctx.stroke();

        ctx.fillStyle = '#78716C';
        ctx.font = '500 12px sans-serif';
        const rightLabel = 'Digital Edition Clip';
        const rightW = ctx.measureText(rightLabel).width;
        ctx.fillText(rightLabel, canvas.width - padX - rightW, footTop + 20);
        ctx.fillText(displayHost, padX, footTop + 20, Math.max(120, canvas.width - padX * 2 - rightW - 16));

        const dataUrl = canvas.toDataURL('image/png');
        setCroppedDataUrl(dataUrl);
        setIsCropping(false);

        // Cache PNG on server once so WhatsApp/Facebook link previews get a crisp og:image
        if (!cachedUploadRef.current && !clip.clipImageUrl && dataUrl.length < 5_000_000) {
          cachedUploadRef.current = true;
          void EpaperPortalService.cacheClipImage({
            slug: publication.slug,
            editionDate: clip.editionDate,
            clipId: clip.clipId,
            imageDataUrl: dataUrl,
          });
        }
      } catch (err: any) {
        setIsCropping(false);
        setCropError(err?.message || 'Unable to crop article image directly.');
      }
    };

    img.onerror = () => {
      if (!active) return;
      setIsCropping(false);
      if (clip.clipImageUrl) {
        setCroppedDataUrl(clip.clipImageUrl);
      } else {
        setCropError('Showing headline summary directly from this edition.');
      }
    };

    img.src = pageInfo.imageUrl;

    return () => {
      active = false;
      img.onload = null;
      img.onerror = null;
      img.src = '';
    };
  }, [pageInfo, clip, publication, dateLabel, displayHost]);

  const handleDownloadPng = () => {
    if (!croppedDataUrl) return;
    const link = document.createElement('a');
    link.href = croppedDataUrl;
    link.download = `${publication.slug}-${clip.editionDate}-p${clip.pageNum}-${clip.clipId}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      await handleCopyLink();
      return;
    }
    try {
      if (croppedDataUrl && navigator.canShare) {
        const res = await fetch(croppedDataUrl);
        const blob = await res.blob();
        const file = new File([blob], `${publication.slug}-${clip.clipId}.png`, {
          type: 'image/png',
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: clip.headline,
            text: shareText,
            url: shareUrl,
            files: [file],
          });
          return;
        }
      }
      await navigator.share({ title: clip.headline, text: shareText, url: shareUrl });
    } catch {
      // User cancelled share dialog
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
  const facebookHref = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-stone-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={clip.headline}
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-4 border-b border-stone-800 bg-stone-950/95 px-4 py-3 text-stone-100 md:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="truncate font-serif text-base font-semibold text-white md:text-lg">
            {clip.headline}
          </p>
          <p className="mt-0.5 text-xs text-stone-400 tabular-nums">
            {publication.brandName} · {dateLabel} · Page {clip.pageNum}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            aria-label="Zoom out"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-700 text-stone-200 transition-colors hover:bg-stone-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-xs font-medium text-stone-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            aria-label="Zoom in"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-700 text-stone-200 transition-colors hover:bg-stone-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset zoom"
            className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-700 text-stone-200 transition-colors hover:bg-stone-800 sm:flex"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close clip viewer"
            className="ml-2 flex h-9 w-9 cursor-pointer items-center justify-center rounded-md bg-stone-800 text-white transition-colors hover:bg-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Zoomable Clip Stage */}
      <div
        className="flex-1 overflow-auto p-4 md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex min-h-full max-w-4xl items-start justify-center">
          {isCropping ? (
            <div className="mt-20 text-center text-sm text-stone-300">
              Preparing crisp article clip...
            </div>
          ) : croppedDataUrl ? (
            <div
              className="origin-top bg-white shadow-2xl transition-transform duration-150"
              style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            >
              <img
                src={croppedDataUrl}
                alt={clip.headline}
                className="block max-w-full"
              />
            </div>
          ) : (
            <div className="w-full max-w-2xl rounded-lg border border-stone-700 bg-white p-6 text-stone-900 shadow-2xl">
              <p className="text-xs text-stone-500">
                {publication.brandName} · {dateLabel} · Page {clip.pageNum}
              </p>
              <h2 className="mt-2 font-serif text-2xl font-bold leading-snug text-stone-900">
                {clip.headline}
              </h2>
              {clip.summary && (
                <p className="mt-3 text-sm leading-relaxed text-stone-700">{clip.summary}</p>
              )}
              {cropError && (
                <p className="mt-4 border-t border-stone-200 pt-3 text-xs text-stone-500">
                  {cropError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Share & Download Bar */}
      <div
        className="border-t border-stone-800 bg-stone-950/95 px-4 py-3 text-stone-100 md:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md bg-emerald-700 px-3.5 text-xs font-medium text-white transition-colors hover:bg-emerald-600"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            <a
              href={facebookHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md bg-blue-700 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-600"
            >
              Facebook
            </a>
            <a
              href={xHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md border border-stone-700 bg-stone-900 px-3.5 text-xs font-medium text-stone-100 transition-colors hover:bg-stone-800"
            >
              Post on X
            </a>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-stone-700 bg-stone-900 px-3.5 text-xs font-medium text-stone-100 transition-colors hover:bg-stone-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link Copied' : 'Copy Link'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-stone-700 bg-stone-900 px-3.5 text-xs font-medium text-stone-100 transition-colors hover:bg-stone-800"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!croppedDataUrl}
              className="inline-flex h-9 cursor-pointer items-center gap-2 whitespace-nowrap rounded-md bg-white px-4 text-xs font-semibold text-stone-950 transition-colors hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
