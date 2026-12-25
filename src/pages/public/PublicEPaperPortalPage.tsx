/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Public Broadsheet e-Paper Reader Portal
 * Served on publisher subdomains (<slug>.youpress.in), verified custom domains,
 * and instant preview paths (/epaper/<slug>).
 *
 * Features:
 * - Today's edition loads first (with fallback notice if today is pending)
 * - Full-resolution page viewer with thumbnail rail & keyboard navigation
 * - Interactive article hotspot overlay mapped from rendered layout blocks
 * - Single-article zoom lightbox with branded PNG download & WhatsApp/FB sharing
 * - Calendar-driven date-wise archive browser
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EpaperClip,
  EpaperEdition,
  EpaperHostContext,
  EpaperPublication,
  PRIMARY_EPAPER_DOMAIN,
  formatEditionDateLabel,
  getTodayIsoInTimezone,
  isSafeHttpUrl,
} from '../../types/epaperPortal';
import { EpaperPortalService } from '../../services/epaperPortalService';
import { ArticleClipModal } from '../../components/epaper/ArticleClipModal';
import { ArchiveCalendarDrawer } from '../../components/epaper/ArchiveCalendarDrawer';

interface PublicEPaperPortalPageProps {
  hostContext: EpaperHostContext;
  onNavigate?: (path: string) => void;
}

export const PublicEPaperPortalPage: React.FC<PublicEPaperPortalPageProps> = ({
  hostContext,
  onNavigate,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [publication, setPublication] = useState<EpaperPublication | null>(null);
  const [editions, setEditions] = useState<EpaperEdition[]>([]);
  const [selectedEdition, setSelectedEdition] = useState<EpaperEdition | null>(null);
  const [selectedPageNum, setSelectedPageNum] = useState<number>(1);
  const [clips, setClips] = useState<EpaperClip[]>([]);
  const [activeClip, setActiveClip] = useState<EpaperClip | null>(null);
  const [hoveredClipId, setHoveredClipId] = useState<string | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [pageZoom, setPageZoom] = useState(1);
  const [showHotspots, setShowHotspots] = useState(true);
  const [userPickedDate, setUserPickedDate] = useState(false);
  const deepLinkConsumedRef = useRef<string>('');

  const preferPathPreview = hostContext.mode === 'path';

  // Load publication + published archive editions
  useEffect(() => {
    let cancelled = false;
    async function loadPortal() {
      setLoading(true);
      setError('');
      try {
        const pub = hostContext.slug
          ? await EpaperPortalService.getPublicationBySlug(hostContext.slug)
          : hostContext.customDomain
            ? await EpaperPortalService.getPublicationByCustomDomain(hostContext.customDomain)
            : null;

        if (!pub) {
          if (!cancelled) {
            setError('This e-Paper publication could not be found or is currently offline.');
            setLoading(false);
          }
          return;
        }

        const list = await EpaperPortalService.listPublishedEditions(pub.slug, 150);
        if (cancelled) return;

        setPublication(pub);
        setEditions(list);

        if (list.length > 0) {
          const requestedDate = hostContext.editionDate || hostContext.clipDate;
          const matched = requestedDate
            ? list.find((e) => e.editionDate === requestedDate)
            : list[0];
          const chosen = matched || list[0];
          setSelectedEdition(chosen);
          setSelectedPageNum(chosen.pages?.[0]?.pageNum || 1);
        } else {
          setSelectedEdition(null);
        }

        document.title = `${pub.brandName} — Digital e-Paper`;
        setLoading(false);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Unable to load e-Paper portal right now.');
          setLoading(false);
        }
      }
    }
    void loadPortal();
    return () => {
      cancelled = true;
    };
  }, [hostContext.slug, hostContext.customDomain, hostContext.editionDate, hostContext.clipDate]);

  // Load mapped clickable article clips for active edition
  useEffect(() => {
    if (!selectedEdition?.id) {
      setClips([]);
      return;
    }
    let cancelled = false;
    void EpaperPortalService.listClipsForEdition(selectedEdition.id).then((list) => {
      if (cancelled) return;
      setClips(list);
      // Only auto-open a shared clip deep link ONCE so closing it never re-opens on page switch
      if (hostContext.clipId) {
        const key = `${selectedEdition.id}__${hostContext.clipId}`;
        if (deepLinkConsumedRef.current !== key) {
          const target = list.find((c) => c.clipId === hostContext.clipId);
          if (target) {
            deepLinkConsumedRef.current = key;
            setSelectedPageNum(target.pageNum);
            setActiveClip(target);
          }
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedEdition?.id, hostContext.clipId]);

  const pages = useMemo(() => {
    if (!selectedEdition) return [];
    if (Array.isArray(selectedEdition.pages) && selectedEdition.pages.length > 0) {
      return [...selectedEdition.pages].sort((a, b) => a.pageNum - b.pageNum);
    }
    if (selectedEdition.thumbnailUrl) {
      return [
        {
          pageNum: 1,
          label: 'Front Page',
          imageUrl: selectedEdition.thumbnailUrl,
          width: 1200,
          height: 1900,
          clipCount: 0,
        },
      ];
    }
    return [];
  }, [selectedEdition]);

  const currentPage = useMemo(
    () => pages.find((p) => p.pageNum === selectedPageNum) || pages[0] || null,
    [pages, selectedPageNum]
  );

  const pageClips = useMemo(
    () => clips.filter((c) => c.pageNum === (currentPage?.pageNum || 1)),
    [clips, currentPage?.pageNum]
  );

  const editionsForSelectedDate = useMemo(() => {
    if (!selectedEdition) return [];
    return editions.filter((e) => e.editionDate === selectedEdition.editionDate);
  }, [editions, selectedEdition]);

  const isLatestFallback = useMemo(() => {
    if (!publication || !selectedEdition) return false;
    const todayIso = getTodayIsoInTimezone(publication.timezone);
    return !userPickedDate && !hostContext.editionDate && selectedEdition.editionDate !== todayIso;
  }, [publication, selectedEdition, hostContext.editionDate, userPickedDate]);

  // Keyboard page flipping when clip modal is closed
  useEffect(() => {
    if (activeClip || archiveOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        const idx = pages.findIndex((p) => p.pageNum === selectedPageNum);
        if (idx >= 0 && idx < pages.length - 1) setSelectedPageNum(pages[idx + 1].pageNum);
      } else if (e.key === 'ArrowLeft') {
        const idx = pages.findIndex((p) => p.pageNum === selectedPageNum);
        if (idx > 0) setSelectedPageNum(pages[idx - 1].pageNum);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeClip, archiveOpen, pages, selectedPageNum]);

  const handleSelectDate = (dateStr: string) => {
    const match = editions.find((e) => e.editionDate === dateStr);
    if (!match) return;
    setUserPickedDate(true);
    setSelectedEdition(match);
    setSelectedPageNum(match.pages?.[0]?.pageNum || 1);
    setActiveClip(null);
    setHoveredClipId(null);
    setPageZoom(1);
    const nextUrl = preferPathPreview
      ? `/epaper/${publication?.slug}/${dateStr}`
      : `/${dateStr}`;
    try {
      window.history.pushState({}, '', nextUrl);
    } catch {
      // Ignore sandbox history restrictions
    }
  };

  const handleOpenClip = (clip: EpaperClip) => {
    setActiveClip(clip);
    if (publication) {
      const nextUrl = preferPathPreview
        ? `/epaper/${publication.slug}/clip/${clip.editionDate}/${encodeURIComponent(clip.clipId)}`
        : `/clip/${clip.editionDate}/${encodeURIComponent(clip.clipId)}`;
      try {
        window.history.pushState({}, '', nextUrl);
      } catch {
        // Ignore sandbox history restrictions
      }
    }
  };

  const handleCloseClip = () => {
    setActiveClip(null);
    if (publication && selectedEdition) {
      const nextUrl = preferPathPreview
        ? `/epaper/${publication.slug}/${selectedEdition.editionDate}`
        : `/${selectedEdition.editionDate}`;
      try {
        window.history.replaceState({}, '', nextUrl);
      } catch {
        // Ignore sandbox history restrictions
      }
    }
  };

  const handleJumpToday = () => {
    if (editions.length > 0) {
      handleSelectDate(editions[0].editionDate);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] text-stone-700 dark:bg-stone-950 dark:text-stone-300">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-stone-800 dark:border-stone-700 dark:border-t-stone-200" />
          <p className="mt-3 text-sm">Loading edition...</p>
        </div>
      </div>
    );
  }

  if (error || !publication) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] p-6 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
        <div className="max-w-md border border-stone-300 bg-white p-8 text-center dark:border-stone-800 dark:bg-stone-900">
          <h1 className="font-serif text-2xl font-semibold">Publication Not Found</h1>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            {error || 'Check the publication web address and try again.'}
          </p>
          {preferPathPreview && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="mt-5 inline-flex h-10 cursor-pointer items-center justify-center bg-stone-900 px-5 text-xs font-semibold text-white transition-colors hover:bg-stone-700 dark:bg-white dark:text-stone-900"
            >
              Return Home
            </button>
          )}
        </div>
      </div>
    );
  }

  const accent = publication.accentColor || '#1E3A8A';
  const currentIdx = pages.findIndex((p) => p.pageNum === (currentPage?.pageNum || 1));

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      {/* Top Bar — Strict 3-Zone Editorial Contract */}
      <header className="sticky top-0 z-30 border-b border-stone-300 bg-[#F7F4EE]/95 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-4 md:px-6">
          {/* Zone 1: Single-element publication wordmark */}
          <button
            type="button"
            onClick={handleJumpToday}
            className="shrink-0 cursor-pointer whitespace-nowrap font-serif text-lg font-bold tracking-tight text-stone-900 md:text-xl dark:text-white"
            style={{ borderBottom: `2px solid ${accent}` }}
          >
            {publication.brandName}
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden items-center gap-6 text-sm font-medium text-stone-600 md:flex dark:text-stone-400">
            <button
              type="button"
              onClick={handleJumpToday}
              className="shrink-0 cursor-pointer whitespace-nowrap transition-colors hover:text-stone-950 dark:hover:text-white"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setArchiveOpen(true)}
              className="shrink-0 cursor-pointer whitespace-nowrap transition-colors hover:text-stone-950 dark:hover:text-white"
            >
              Archive
            </button>
            <button
              type="button"
              onClick={() => setShowHotspots((v) => !v)}
              className="shrink-0 cursor-pointer whitespace-nowrap transition-colors hover:text-stone-950 dark:hover:text-white"
            >
              {showHotspots ? 'Clip Mode On' : 'Clip Mode Off'}
            </button>
            {publication.websiteUrl && isSafeHttpUrl(publication.websiteUrl, false) && (
              <a
                href={publication.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 whitespace-nowrap transition-colors hover:text-stone-950 dark:hover:text-white"
              >
                Website
              </a>
            )}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setArchiveOpen(true)}
              aria-label="Open archive calendar"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-300 text-stone-700 md:hidden dark:border-stone-700 dark:text-stone-200"
            >
              <Calendar className="h-4 w-4" />
            </button>
            {selectedEdition?.pdfUrl && isSafeHttpUrl(selectedEdition.pdfUrl, false) && (
              <a
                href={selectedEdition.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: accent }}
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Secondary Reading Toolbar */}
      {selectedEdition && (
        <div className="border-b border-stone-300 bg-[#EBE6DF] dark:border-stone-800 dark:bg-stone-900">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-6">
            {/* Unboxed editorial metadata */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-700 tabular-nums dark:text-stone-300">
              <span className="font-semibold text-stone-900 dark:text-white">
                {formatEditionDateLabel(selectedEdition.editionDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{selectedEdition.editionLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                Page {currentPage?.pageNum || 1} of {selectedEdition.pageCount || pages.length || 1}
              </span>
              {pageClips.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Click any article to zoom and share</span>
                </>
              )}
              {isLatestFallback && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-stone-600 dark:text-stone-400">
                    Showing latest published issue
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {editionsForSelectedDate.length > 1 && (
                <select
                  aria-label="Select regional edition"
                  value={selectedEdition.id}
                  onChange={(e) => {
                    const next = editionsForSelectedDate.find((item) => item.id === e.target.value);
                    if (next) {
                      setSelectedEdition(next);
                      setSelectedPageNum(next.pages?.[0]?.pageNum || 1);
                    }
                  }}
                  className="h-8 rounded border border-stone-300 bg-white px-2.5 text-xs text-stone-800 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                >
                  {editionsForSelectedDate.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.editionLabel}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setArchiveOpen(true)}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100 dark:hover:bg-stone-800"
              >
                <Calendar className="h-3.5 w-3.5" />
                {formatEditionDateLabel(selectedEdition.editionDate)}
              </button>

              <div className="hidden items-center gap-1 sm:flex">
                <button
                  type="button"
                  onClick={() => setPageZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out page"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-11 text-center text-xs font-medium tabular-nums text-stone-700 dark:text-stone-300">
                  {Math.round(pageZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setPageZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in page"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Reader Body */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-6">
        {!selectedEdition ? (
          <div className="mx-auto max-w-lg border border-stone-300 bg-white p-12 text-center dark:border-stone-800 dark:bg-stone-900">
            <h1 className="font-serif text-2xl font-semibold text-stone-900 dark:text-white">
              No Editions Published Yet
            </h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
              {publication.brandName} has not published its first digital broadsheet edition yet. Please check back soon.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row">
            {/* Desktop Page Thumbnails Rail */}
            {pages.length > 1 && (
              <aside className="hidden w-36 shrink-0 lg:block">
                <div className="sticky top-28 space-y-3">
                  <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Pages ({pages.length})
                  </p>
                  <div className="max-h-[calc(100vh-12rem)] space-y-2.5 overflow-y-auto pr-1">
                    {pages.map((pg) => {
                      const active = pg.pageNum === (currentPage?.pageNum || 1);
                      return (
                        <button
                          key={pg.pageNum}
                          type="button"
                          onClick={() => setSelectedPageNum(pg.pageNum)}
                          className={`group block w-full cursor-pointer text-left transition-opacity ${
                            active ? 'opacity-100' : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          <div
                            className="overflow-hidden border bg-white"
                            style={{
                              borderColor: active ? accent : '#D6D3D1',
                              borderWidth: active ? '2px' : '1px',
                            }}
                          >
                            {pg.imageUrl ? (
                              <img
                                src={pg.imageUrl}
                                alt={pg.label || `Page ${pg.pageNum}`}
                                referrerPolicy="no-referrer"
                                className="block aspect-[3/4] w-full object-cover object-top"
                              />
                            ) : (
                              <div className="flex aspect-[3/4] items-center justify-center bg-stone-100 text-xs text-stone-500">
                                Page {pg.pageNum}
                              </div>
                            )}
                          </div>
                          <span className="mt-1 block text-center text-[11px] font-medium tabular-nums text-stone-600 dark:text-stone-400">
                            Page {pg.pageNum}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>
            )}

            {/* Central Broadsheet Canvas with Interactive Article Clip Overlays */}
            <div className="min-w-0 flex-1">
              <div className="overflow-auto rounded border border-stone-300 bg-[#EBE6DF] p-3 md:p-6 dark:border-stone-800 dark:bg-stone-900">
                {currentPage?.imageUrl ? (
                  <div
                    className="relative mx-auto origin-top bg-white shadow-xl transition-transform duration-150"
                    style={{
                      width: `${Math.round(pageZoom * 100)}%`,
                      maxWidth: pageZoom === 1 ? '920px' : 'none',
                    }}
                  >
                    <img
                      src={currentPage.imageUrl}
                      alt={`${publication.brandName} Page ${currentPage.pageNum}`}
                      referrerPolicy="no-referrer"
                      crossOrigin="anonymous"
                      className="block h-auto w-full select-none"
                    />

                    {/* Mapped Clickable Story Regions */}
                    {showHotspots &&
                      pageClips.map((clip) => {
                        const isHovered = hoveredClipId === clip.id;
                        return (
                          <button
                            key={clip.id}
                            type="button"
                            onClick={() => handleOpenClip(clip)}
                            onMouseEnter={() => setHoveredClipId(clip.id)}
                            onMouseLeave={() => setHoveredClipId(null)}
                            onFocus={() => setHoveredClipId(clip.id)}
                            onBlur={() => setHoveredClipId(null)}
                            aria-label={`Zoom article: ${clip.headline}`}
                            style={{
                              left: `${clip.bbox.xPct}%`,
                              top: `${clip.bbox.yPct}%`,
                              width: `${clip.bbox.wPct}%`,
                              height: `${clip.bbox.hPct}%`,
                              borderColor: isHovered ? accent : 'transparent',
                              backgroundColor: isHovered ? `${accent}18` : 'transparent',
                            }}
                            className="group absolute cursor-zoom-in border-2 transition-colors duration-150 focus-visible:outline-none"
                          >
                            {isHovered && (
                              <span
                                className="pointer-events-none absolute left-1 top-1 z-10 max-w-[92%] truncate rounded px-2 py-0.5 text-left text-[11px] font-medium text-white shadow"
                                style={{ backgroundColor: accent }}
                              >
                                {clip.headline}
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                ) : (
                  <div className="mx-auto max-w-xl bg-white p-10 text-center dark:bg-stone-950">
                    <p className="font-serif text-lg font-semibold text-stone-900 dark:text-white">
                      Full PDF Edition Ready
                    </p>
                    <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
                      Open or download the complete broadsheet PDF for {formatEditionDateLabel(selectedEdition.editionDate)}.
                    </p>
                    {selectedEdition.pdfUrl && selectedEdition.pdfUrl !== '#' && (
                      <a
                        href={selectedEdition.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-5 inline-flex h-10 items-center gap-2 rounded px-5 text-xs font-semibold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Full PDF
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* Prev / Next Page Navigation */}
              {pages.length > 1 && (
                <div className="mt-4 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    disabled={currentIdx <= 0}
                    onClick={() => setSelectedPageNum(pages[currentIdx - 1].pageNum)}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded border border-stone-300 bg-white px-4 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous Page
                  </button>

                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {pages.map((pg) => {
                      const active = pg.pageNum === (currentPage?.pageNum || 1);
                      return (
                        <button
                          key={pg.pageNum}
                          type="button"
                          onClick={() => setSelectedPageNum(pg.pageNum)}
                          style={active ? { backgroundColor: accent, color: '#fff' } : undefined}
                          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded text-xs font-medium tabular-nums transition-colors ${
                            active
                              ? 'font-semibold'
                              : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300'
                          }`}
                        >
                          {pg.pageNum}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={currentIdx < 0 || currentIdx >= pages.length - 1}
                    onClick={() => setSelectedPageNum(pages[currentIdx + 1].pageNum)}
                    className="inline-flex h-10 cursor-pointer items-center gap-2 rounded border border-stone-300 bg-white px-4 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    Next Page
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Compact Index of Clippable Stories on This Page */}
              {pageClips.length > 0 && (
                <section className="mt-8 border-t border-stone-300 pt-6 dark:border-stone-800">
                  <h2 className="font-serif text-lg font-semibold text-stone-900 dark:text-white">
                    Stories on Page {currentPage?.pageNum || 1}
                  </h2>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    Select any headline below to open its zoomable clip and sharing card.
                  </p>
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {pageClips.map((clip, i) => (
                      <li key={clip.id}>
                        <button
                          type="button"
                          onClick={() => handleOpenClip(clip)}
                          className="w-full cursor-pointer border-b border-stone-300 pb-3 text-left transition-colors hover:border-stone-600 dark:border-stone-800 dark:hover:border-stone-500"
                        >
                          <span className="text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                            {String(i + 1).padStart(2, '0')} · Page {clip.pageNum}
                          </span>
                          <p className="mt-1 line-clamp-2 font-serif text-sm font-semibold text-stone-900 dark:text-stone-100">
                            {clip.headline}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="mt-10 border-t border-stone-300 px-4 py-6 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <span>
            © {new Date().getFullYear()} {publication.brandName} · Digital Broadsheet Archive
          </span>
          <span>
            {publication.customDomain && publication.domainStatus === 'verified'
              ? publication.customDomain
              : `${publication.slug}.${PRIMARY_EPAPER_DOMAIN}`}
          </span>
        </div>
      </footer>

      {/* Archive Calendar Drawer */}
      <ArchiveCalendarDrawer
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        editions={editions}
        selectedDate={selectedEdition?.editionDate || ''}
        retentionDays={publication.retentionDays || 30}
        accentColor={accent}
        onSelectDate={handleSelectDate}
      />

      {/* Single-Article Zoom & Share Lightbox */}
      {activeClip && (() => {
        const clipPage = pages.find((p) => p.pageNum === activeClip.pageNum) || currentPage;
        if (!clipPage) return null;
        return (
          <ArticleClipModal
            publication={publication}
            pageInfo={clipPage}
            clip={activeClip}
            preferPathPreview={preferPathPreview}
            onClose={handleCloseClip}
          />
        );
      })()}
    </div>
  );
};
