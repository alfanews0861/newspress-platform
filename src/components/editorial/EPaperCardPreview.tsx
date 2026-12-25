/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ePaper Archive Card Front-Page Preview
 * Displays the real rendered newspaper front page (saved thumbnail image or live Page 1 PDF),
 * or an authentic broadsheet front-page miniature when no PDF file is attached yet.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { loadMediaBlob } from '../../utils/mediaBlobStore';
import { UserPortalService } from '../../services/userPortalService';
import type { DigitalEPaperItem } from '../../types/userPortal';

const LEGACY_TYPEWRITER_MARKER = 'photo-1585829365295-ab7cd400c167';

function isRealNewspaperThumbnail(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed === '#') return false;
  if (trimmed.includes(LEGACY_TYPEWRITER_MARKER)) return false;
  return /^(https:\/\/|data:image\/)/i.test(trimmed);
}

function extractPublicationName(title?: string): string {
  const raw = String(title || '').trim();
  if (!raw) return 'Daily Edition';
  const cleaned = raw.split(/\s+[—–-]\s+\d{2}[/-]\d{2}[/-]\d{4}|\s+[—–-]\s+\d{4}-\d{2}-\d{2}/)[0].trim();
  return cleaned || raw;
}

function formatShortDate(dateStr?: string): string {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(dateStr || '');
}

interface EPaperCardPreviewProps {
  paper: DigitalEPaperItem;
}

export const EPaperCardPreview: React.FC<EPaperCardPreviewProps> = ({ paper }) => {
  const hasRealThumb = useMemo(() => isRealNewspaperThumbnail(paper.thumbnailUrl), [paper.thumbnailUrl]);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [localPdfBlobUrl, setLocalPdfBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    setThumbFailed(false);
  }, [paper.thumbnailUrl]);

  useEffect(() => {
    if (hasRealThumb && !thumbFailed) return;
    let active = true;
    let createdUrl: string | null = null;

    const loadLocalPdfPreview = async () => {
      const candidateKeys = [
        paper.pdfBlobKey,
        paper.brandId && paper.editionDate ? `edition_pdf_${paper.brandId}__${paper.editionDate}` : '',
        paper.editionId ? `edition_pdf_${paper.editionId}` : '',
      ].filter(Boolean) as string[];

      for (const key of candidateKeys) {
        const blob = await loadMediaBlob(key);
        if (!active) return;
        if (blob && blob.size > 0) {
          createdUrl = URL.createObjectURL(blob);
          setLocalPdfBlobUrl(createdUrl);
          return;
        }
      }
      if (active) setLocalPdfBlobUrl(null);
    };

    void loadLocalPdfPreview();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [hasRealThumb, thumbFailed, paper.pdfBlobKey, paper.brandId, paper.editionDate, paper.editionId]);

  const remotePdfUrl = useMemo(
    () => (UserPortalService.isValidSavedPdfUrl(paper.pdfDownloadUrl) ? paper.pdfDownloadUrl!.trim() : null),
    [paper.pdfDownloadUrl]
  );

  const livePdfPreviewUrl = localPdfBlobUrl || remotePdfUrl;
  const pubName = useMemo(() => extractPublicationName(paper.editionTitle), [paper.editionTitle]);
  const dateLabel = useMemo(() => formatShortDate(paper.editionDate), [paper.editionDate]);

  // 1. Best: Real captured Page 1 front-page image thumbnail
  if (hasRealThumb && !thumbFailed) {
    return (
      <img
        src={paper.thumbnailUrl}
        alt={`${pubName} front page preview`}
        onError={() => setThumbFailed(true)}
        className="w-full h-full object-cover object-top bg-[#faf8f3] group-hover:scale-[1.03] transition-transform duration-300"
      />
    );
  }

  // 2. Live actual PDF Page 1 embedded preview (toolbar/scrollbar hidden, non-interactive)
  if (livePdfPreviewUrl) {
    return (
      <div className="w-full h-full bg-[#faf8f3] overflow-hidden relative">
        <iframe
          src={`${livePdfPreviewUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
          title={`${pubName} front page`}
          tabIndex={-1}
          loading="lazy"
          className="w-full h-[290px] border-0 pointer-events-none select-none bg-white"
        />
        <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white/85 dark:from-slate-900/85 to-transparent pointer-events-none" />
      </div>
    );
  }

  // 3. Authentic broadsheet front-page miniature preview (never shows a typewriter stock photo)
  return (
    <div className="w-full h-full bg-[#f7f4ec] dark:bg-[#1e1f23] p-3 flex items-stretch justify-center overflow-hidden">
      <div className="w-full h-full bg-[#fffdf8] border border-[#d6d0c4] shadow-sm rounded-sm px-3 pt-2.5 pb-2 flex flex-col overflow-hidden text-[#1f2328] select-none">
        {/* Top edition folio bar */}
        <div className="flex items-center justify-between text-[7px] font-semibold uppercase tracking-wider text-[#5a554c] border-b border-[#1f2328]/70 pb-0.5">
          <span>{paper.frequency || 'DAILY'}</span>
          <span className="tabular-nums">{dateLabel}</span>
          <span>{paper.pageCount || 8}P</span>
        </div>

        {/* Classic bold newspaper masthead */}
        <div className="py-1.5 border-b-2 border-[#991b1b] text-center">
          <div className="font-serif text-[13px] leading-tight font-extrabold tracking-tight text-[#991b1b] truncate">
            {pubName}
          </div>
          <div className="mt-0.5 border-t border-[#1f2328]/40 pt-0.5 flex items-center justify-between text-[6px] uppercase tracking-widest text-[#6b655c]">
            <span>Print Edition</span>
            <span>{(paper.language || 'EN').toUpperCase()}</span>
          </div>
        </div>

        {/* Miniature broadsheet front-page layout */}
        <div className="flex-1 pt-2 grid grid-cols-12 gap-2 overflow-hidden">
          {/* Left main lead story */}
          <div className="col-span-7 flex flex-col gap-1 border-r border-[#dfd9cc] pr-2">
            <div className="h-2.5 w-11/12 bg-[#1f2328] rounded-[1px]" />
            <div className="h-2 w-8/12 bg-[#1f2328]/85 rounded-[1px]" />
            <div className="flex-1 mt-0.5 rounded-[1px] bg-[#ebe5d8] border border-[#d6d0c4] flex flex-col justify-end p-1 min-h-[34px]">
              <div className="h-1 w-full bg-[#b8b0a0]/70 rounded-[1px] mb-0.5" />
              <div className="h-1 w-3/4 bg-[#b8b0a0]/55 rounded-[1px]" />
            </div>
            <div className="space-y-[3px] mt-0.5">
              <div className="h-[2.5px] w-full bg-[#6f6a61]/45 rounded-full" />
              <div className="h-[2.5px] w-11/12 bg-[#6f6a61]/40 rounded-full" />
              <div className="h-[2.5px] w-10/12 bg-[#6f6a61]/35 rounded-full" />
            </div>
          </div>

          {/* Right secondary column stories */}
          <div className="col-span-5 flex flex-col gap-1.5 overflow-hidden">
            <div className="space-y-1 border-b border-[#dfd9cc] pb-1.5">
              <div className="h-2 w-full bg-[#991b1b]/90 rounded-[1px]" />
              <div className="space-y-[3px]">
                <div className="h-[2.5px] w-full bg-[#6f6a61]/45 rounded-full" />
                <div className="h-[2.5px] w-5/6 bg-[#6f6a61]/40 rounded-full" />
                <div className="h-[2.5px] w-4/5 bg-[#6f6a61]/35 rounded-full" />
              </div>
            </div>
            <div className="space-y-1">
              <div className="h-2 w-10/12 bg-[#1f2328]/80 rounded-[1px]" />
              <div className="space-y-[3px]">
                <div className="h-[2.5px] w-full bg-[#6f6a61]/45 rounded-full" />
                <div className="h-[2.5px] w-11/12 bg-[#6f6a61]/40 rounded-full" />
                <div className="h-[2.5px] w-3/4 bg-[#6f6a61]/35 rounded-full" />
                <div className="h-[2.5px] w-5/6 bg-[#6f6a61]/30 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
