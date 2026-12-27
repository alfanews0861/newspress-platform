/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * MarketplaceStoryDetailPage Component
 * Route: /marketplace/story/:listingId
 * Phase 12 — Public Marketplace, Publisher Acquisition Portal & Licensed Content Workspace
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Camera,
  Lock,
  CheckCircle,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  Newspaper,
  Plus,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { LicenseComparisonPanel } from '../../components/marketplace/LicenseComparisonPanel';
import { MarketplacePurchaseModal } from '../../components/marketplace/MarketplacePurchaseModal';
import { WireImage } from '../../components/marketplace/WireImage';
import { marketplacePurchaseFlowService } from '../../services/marketplacePurchaseFlowService';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { marketplaceService } from '../../services/marketplaceService';
import { wireFeedService } from '../../services/wireFeedService';
import { MarketplaceListing, LicenseType } from '../../types/marketplace';
import { getWireLanguageLabel } from '../../types/wireFeed';
import { sanitizeImageUrl } from '../../utils/urlSafety';
import { formatINR, formatDate } from '../../utils/formatters';
import { navigateTo } from '../../utils/navigation';

function checkIsFreeWire(item?: MarketplaceListing | null): boolean {
  return Boolean(
    item &&
      (item.sourceType === 'WIRE_FEED' ||
        item.price === 0 ||
        item.includedInSubscription)
  );
}

function splitStoryParagraphs(text?: string): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export const MarketplaceStoryDetailPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const getListingIdFromUrl = (): string => {
    const raw = window.location.hash.includes('/marketplace/story/')
      ? window.location.hash
      : window.location.pathname;
    const parts = raw.split('/marketplace/story/');
    const segment = parts[1] ? parts[1].split('?')[0].split('/')[0] : '';
    if (!segment) return '';
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  };

  const listingId = getListingIdFromUrl();
  const [listing, setListing] = useState<MarketplaceListing | undefined>(() =>
    listingId ? marketplaceService.getListingById(listingId) : undefined
  );
  const [selectedLicense, setSelectedLicense] = useState<LicenseType>('DIGITAL_AND_PRINT');
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [heroImageFailed, setHeroImageFailed] = useState<boolean>(false);
  const [isLoadingArticle, setIsLoadingArticle] = useState<boolean>(false);
  const [isAddingToPaper, setIsAddingToPaper] = useState<boolean>(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [articleSyncTick, setArticleSyncTick] = useState<number>(0);

  useEffect(() => {
    let active = true;
    setHeroImageFailed(false);
    setAddError(null);
    setCopied(false);

    if (!listingId) {
      setListing(undefined);
      return;
    }

    const applyListing = (item: MarketplaceListing | undefined) => {
      if (!active) return;
      setListing(item);
      if (item && Array.isArray(item.licenseOptions) && item.licenseOptions.length > 0) {
        setSelectedLicense(item.licenseOptions[0]);
      }
      if (item) {
        document.title = `${item.title} | Alfa News Service`;
      }
    };

    const existing = marketplaceService.getListingById(listingId);
    applyListing(existing);

    // Fetch exact listing doc directly in case it lies outside the 150-item snapshot window
    wireFeedService.fetchListingFromFirestore(listingId).then((fetched) => {
      if (!active || !fetched) return;
      marketplaceService.upsertLiveWireListings([fetched]);
      applyListing(marketplaceService.getListingById(listingId) || fetched);
      setArticleSyncTick((t) => t + 1);
    });

    // Always keep live wire listings hydrated for fresh metadata & Previous/Next snippets
    const unsubscribe = wireFeedService.subscribeLiveWireListings((liveListings) => {
      if (!active) return;
      if (liveListings.length > 0) {
        marketplaceService.upsertLiveWireListings(liveListings);
        const found = marketplaceService.getListingById(listingId);
        if (found) {
          applyListing(found);
        }
        setArticleSyncTick((t) => t + 1);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [listingId, user?.uid]);

  useEffect(() => {
    let active = true;
    if (!listing?.newsId || !user?.uid) return;

    const shouldFetchFull =
      checkIsFreeWire(listing) ||
      Boolean(
        currentTenant &&
          marketplaceService
            .getLicenses(currentTenant.tenantId)
            .some((lic) => lic.newsId === listing.newsId && lic.status === 'ACTIVE')
      );

    if (!shouldFetchFull) return;

    const cached = marketplaceService.getWireArticle(listing.newsId);
    if (cached?.bodyContent) return;

    setIsLoadingArticle(true);
    wireFeedService
      .fetchArticleFromFirestore(listing.newsId)
      .then((article) => {
        if (!active || !article) return;
        marketplaceService.cacheWireArticle(article);
        setArticleSyncTick((t) => t + 1);
      })
      .finally(() => {
        if (active) setIsLoadingArticle(false);
      });

    return () => {
      active = false;
    };
  }, [listing?.newsId, listing?.sourceType, listing?.price, listing?.includedInSubscription, currentTenant?.tenantId, user?.uid]);

  const adjacent = useMemo(() => {
    void articleSyncTick;
    return listingId
      ? marketplaceService.getAdjacentListings(listingId)
      : { previous: undefined, next: undefined, index: -1, total: 0 };
  }, [listingId, articleSyncTick]);

  const ownedListingIds = useMemo(() => {
    void articleSyncTick;
    if (!currentTenant) return new Set<string>();
    return new Set(
      marketplaceService
        .getLicenses(currentTenant.tenantId)
        .filter((lic) => lic.status === 'ACTIVE')
        .map((lic) => lic.listingId)
        .filter((id): id is string => Boolean(id))
    );
  }, [currentTenant?.tenantId, articleSyncTick]);

  if (!listing) {
    return (
      <div className="p-12 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-serif">Marketplace Dispatch Not Found</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">The requested listing ID may have been withdrawn or archived.</p>
        <Button variant="secondary" size="sm" onClick={() => navigateTo('/marketplace')}>
          Return to Marketplace Wire
        </Button>
      </div>
    );
  }

  const isFreeWire = checkIsFreeWire(listing);

  const handlePrimaryAcquire = async () => {
    if (isFreeWire && currentTenant && user) {
      setIsAddingToPaper(true);
      setAddError(null);
      try {
        await marketplacePurchaseFlowService.addFreeStoryToPaper({
          listingId: listing.listingId,
          buyerTenantId: currentTenant.tenantId,
          buyerTenantName: currentTenant.organizationName,
          buyerUserId: user.uid,
          buyerUserName: user.displayName,
        });
        setArticleSyncTick((t) => t + 1);
      } catch (err: any) {
        setAddError(err?.message || 'Could not add this story to your paper.');
      } finally {
        setIsAddingToPaper(false);
      }
      return;
    }
    setIsPurchaseModalOpen(true);
  };

  void articleSyncTick;
  const cachedWireArticle = marketplaceService.getWireArticle(listing.newsId);
  const authorizedContent =
    currentTenant && user
      ? marketplaceService.getAuthorizedStoryContent({
          newsId: listing.newsId,
          requestingTenantId: currentTenant.tenantId,
          requestingUserId: user.uid,
        })
      : null;

  const hasFullAccess = Boolean(authorizedContent?.hasFullAccess || isFreeWire);
  const isAddedToPaper = Boolean(
    authorizedContent?.hasActiveLicense ||
      authorizedContent?.license ||
      ownedListingIds.has(listing.listingId)
  );

  const rawBodyContent =
    authorizedContent?.bodyContent ||
    (isFreeWire ? (listing as any).bodyContent || cachedWireArticle?.bodyContent || cachedWireArticle?.content : undefined);

  const safeHeroImage = sanitizeImageUrl(
    authorizedContent?.featuredImageUrl ||
      cachedWireArticle?.coverImageUrl ||
      cachedWireArticle?.heroImageUrl ||
      cachedWireArticle?.imageUrl ||
      listing.featuredImageUrl
  );
  const heroCaption =
    authorizedContent?.imageCaption ||
    cachedWireArticle?.imageCaption ||
    cachedWireArticle?.coverImageCaption ||
    listing.imageCaption;
  const sourceUrl = authorizedContent?.sourceUrl || cachedWireArticle?.sourceUrl;

  const leadText = (listing.shortDescription || '').trim();
  const bodyParagraphs = splitStoryParagraphs(rawBodyContent).filter((p, idx) => {
    if (idx === 0 && leadText && p === leadText) return false;
    return true;
  });

  const isWireDispatch =
    listing.sourceType === 'WIRE_FEED' ||
    listing.listingId.startsWith('lst_wire_') ||
    listing.sourceTenantId === 'newspress_syndication_wire';
  const rawDisplayByline = (listing.reporterByline || listing.reporterName || '').trim();
  const displayByline =
    isWireDispatch ||
    !rawDisplayByline ||
    /ap7am|wire\s*desk|syndicat|newspress_syndication_wire|rss|feed/i.test(rawDisplayByline)
      ? 'Alfa News Service'
      : rawDisplayByline;

  const handleCopyByline = () => {
    navigator.clipboard.writeText(`By ${displayByline}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderSnippetCard = (
    target: MarketplaceListing | undefined,
    direction: 'previous' | 'next'
  ) => {
    const isPrev = direction === 'previous';
    if (!target) {
      return (
        <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-col justify-center min-h-[116px]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 font-sans">
            {isPrev && <ChevronLeft className="w-3.5 h-3.5" />}
            <span>{isPrev ? 'Previous Dispatch' : 'Next Dispatch'}</span>
            {!isPrev && <ChevronRight className="w-3.5 h-3.5" />}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 font-sans">
            {isPrev ? 'You are reading the newest dispatch in this feed.' : 'You have reached the end of the current feed.'}
          </p>
        </div>
      );
    }

    const adjFree = checkIsFreeWire(target);
    const adjAdded = ownedListingIds.has(target.listingId);
    const adjImg = sanitizeImageUrl(target.featuredImageUrl);

    return (
      <button
        type="button"
        onClick={() => navigateTo(`/marketplace/story/${target.listingId}`)}
        className="w-full text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#242629] hover:border-blue-400 dark:hover:border-blue-500 hover:bg-slate-50/70 dark:hover:bg-[#2b2e33] transition-colors flex flex-col justify-between gap-3 cursor-pointer group"
      >
        <div className="space-y-2.5 w-full">
          <div className="flex items-center justify-between gap-2 text-[11px] font-sans">
            <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              {isPrev && <ChevronLeft className="w-3.5 h-3.5" />}
              <span>{isPrev ? 'Previous Dispatch' : 'Next Dispatch'}</span>
              {!isPrev && <ChevronRight className="w-3.5 h-3.5" />}
            </span>
            <span
              className={`font-semibold px-2 py-0.5 rounded-full ${
                adjAdded
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : adjFree
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {adjAdded ? 'Added' : adjFree ? 'Free' : formatINR(target.price)}
            </span>
          </div>

          <div className="flex items-start gap-3">
            {adjImg && (
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                <WireImage
                  key={adjImg}
                  src={adjImg}
                  alt={target.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                  fallback={
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <Newspaper className="w-4 h-4" />
                    </div>
                  }
                />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-sans truncate">
                {target.category} · {target.wordCount || 300} words
              </div>
              <h5 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                {target.title}
              </h5>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 font-sans">
            {target.shortDescription}
          </p>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 font-sans w-full">
          <span className="truncate">{target.district || target.state || 'Pan-India'}</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400 shrink-0">
            Read Full Story
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => navigateTo('/marketplace')}
        >
          <ChevronLeft className="w-4 h-4 mr-1" /> Back to Wire
        </Button>

        <div className="flex items-center gap-2 flex-wrap">
          {adjacent.total > 1 && (
            <div className="inline-flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                disabled={!adjacent.previous}
                onClick={() => adjacent.previous && navigateTo(`/marketplace/story/${adjacent.previous.listingId}`)}
              >
                <ChevronLeft className="w-4 h-4 mr-0.5" /> Prev
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!adjacent.next}
                onClick={() => adjacent.next && navigateTo(`/marketplace/story/${adjacent.next.listingId}`)}
              >
                Next <ChevronRight className="w-4 h-4 ml-0.5" />
              </Button>
            </div>
          )}

          <Button variant="secondary" size="sm" onClick={handleCopyByline}>
            {copied ? <Check className="w-4 h-4 mr-1 text-emerald-500" /> : <Copy className="w-4 h-4 mr-1" />}
            {copied ? 'Byline Copied' : 'Copy Byline'}
          </Button>
        </div>
      </div>

      <PageHeader
        title={listing.title}
        subtitle={`Syndication Listing • Byline: ${displayByline} • ${listing.district || 'Pan-India'}, ${listing.state || 'India'}`}
        breadcrumbs={[
          { label: 'Marketplace', href: '#/marketplace' },
          { label: listing.category },
          { label: 'Dispatch Detail' }
        ]}
      />

      {/* Primary Overview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Story Reading Card */}
          <Card variant="editorial" className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-sans">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {getWireLanguageLabel(listing.language)} · {listing.category} · Published {formatDate(listing.publishedAt)}
                </span>
                {isFreeWire && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Free Wire
                  </span>
                )}
              </div>
              <span className="tabular-nums">{listing.wordCount || 500} words</span>
            </div>

            {/* Lead Photograph */}
            {safeHeroImage && !heroImageFailed ? (
              <figure className="space-y-2">
                <div className="aspect-[16/9] w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-800">
                  <WireImage
                    key={`${listing.listingId}-${safeHeroImage}`}
                    src={safeHeroImage}
                    sourceUrl={sourceUrl}
                    alt={listing.title}
                    loading="eager"
                    onFinalError={() => setHeroImageFailed(true)}
                    className="w-full h-full object-cover"
                  />
                </div>
                {heroCaption && (
                  <figcaption className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-sans">
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span>{heroCaption}</span>
                  </figcaption>
                )}
              </figure>
            ) : (safeHeroImage || listing.hasPhotography) ? (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs font-sans">
                <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300 min-w-0">
                  <Camera className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">
                    {heroCaption || 'Lead photograph included with this dispatch (preview blocked by source host).'}
                  </span>
                </div>
                {safeHeroImage && (
                  <a
                    href={safeHeroImage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Open Photo <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            ) : null}

            {/* Lead Summary */}
            {leadText && (
              <p className="text-base font-medium text-slate-800 dark:text-slate-100 leading-relaxed font-sans">
                {leadText}
              </p>
            )}

            {/* Full Story Body for Free Wire & Licensed Stories */}
            {hasFullAccess ? (
              <div className="space-y-5">
                {isLoadingArticle && bodyParagraphs.length === 0 ? (
                  <div className="space-y-2.5 pt-2">
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-full" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-11/12" />
                    <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-4/5" />
                  </div>
                ) : bodyParagraphs.length > 0 ? (
                  <div className="text-[15px] text-slate-800 dark:text-slate-200 leading-7 font-sans space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    {bodyParagraphs.map((p, idx) => (
                      <p key={idx}>{p}</p>
                    ))}
                  </div>
                ) : null}

                {addError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-sans">
                    {addError}
                  </div>
                )}

                {/* Action Footer after reading full story & inspecting photo */}
                {isFreeWire ? (
                  isAddedToPaper ? (
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-semibold font-sans">
                        <CheckCircle className="w-4 h-4 shrink-0" />
                        <span>Added to Paper — Ready for Newspaper Layout</span>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => navigateTo('/newspaper/print-edition')}
                      >
                        Open Print Edition
                      </Button>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5 font-sans">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          Ready to publish in your edition?
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Free wire dispatch — single click adds full copy and photo to your paper.
                        </p>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isAddingToPaper}
                        onClick={handlePrimaryAcquire}
                      >
                        <Plus className="w-4 h-4 mr-1" />
                        {isAddingToPaper ? 'Adding...' : 'Add to Paper'}
                      </Button>
                    </div>
                  )
                ) : (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-semibold font-sans">
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <span>Licensed Entitlement Active — Full Story Unlocked</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-900/40 border border-blue-200 dark:border-blue-800 flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
                  <Lock className="w-5 h-5" />
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white font-sans">
                  Commercial Preview Protection Active
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto font-sans leading-relaxed">
                  To protect investigative value and reporter royalties, full body text and high-resolution photo downloads require an authorized license purchase.
                </p>
                <Button variant="primary" size="sm" onClick={handlePrimaryAcquire}>
                  Acquire Rights for {formatINR(listing.price)}
                </Button>
              </div>
            )}
          </Card>

          {/* Previous & Next Story Snippets */}
          {adjacent.total > 1 && (
            <section className="space-y-3" aria-label="Previous and next dispatches">
              <div className="flex items-center justify-between gap-2 text-xs font-sans">
                <h3 className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Previous & Next Dispatches
                </h3>
                {adjacent.index >= 0 && (
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    Story {adjacent.index + 1} of {adjacent.total}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {renderSnippetCard(adjacent.previous, 'previous')}
                {renderSnippetCard(adjacent.next, 'next')}
              </div>
            </section>
          )}

          {/* License Options Comparison Panel (paid stories only) */}
          {!isFreeWire && (
            <LicenseComparisonPanel
              availableLicenses={listing.licenseOptions}
              basePrice={listing.price}
              selectedLicense={selectedLicense}
              onSelectLicense={setSelectedLicense}
            />
          )}
        </div>

        {/* Sidebar Specifications */}
        <div className="space-y-6">
          <Card variant="bordered" className="p-5 space-y-4">
            <h4 className="text-xs uppercase font-sans tracking-wider text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 pb-2">
              Commercial & Rights Specs
            </h4>

            <div className="space-y-3 text-xs font-sans">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Language:</span>
                <span className="text-slate-900 dark:text-white font-semibold">{getWireLanguageLabel(listing.language)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Listing Category:</span>
                <span className="text-slate-900 dark:text-white font-semibold">
                  {isFreeWire ? 'FREE WIRE' : listing.listingType}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Access Tier:</span>
                {isFreeWire ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">Free</span>
                ) : (
                  <span className="text-blue-600 dark:text-blue-400 font-bold tabular-nums">{formatINR(listing.price)}</span>
                )}
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Beat Section:</span>
                <span className="text-slate-700 dark:text-slate-300">{listing.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Location:</span>
                <span className="text-slate-700 dark:text-slate-300">{listing.district || listing.state || 'Pan-India'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Editorial Status:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {listing.originalityStatus?.replace(/_/g, ' ') || 'VERIFIED'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Photography:</span>
                <span className="text-slate-700 dark:text-slate-300">
                  {safeHeroImage || listing.hasPhotography ? `Included (${Math.max(1, listing.photoCount || 1)})` : 'Text Only'}
                </span>
              </div>
            </div>

            <Button
              variant="primary"
              className="w-full mt-2"
              disabled={isAddingToPaper}
              onClick={
                isFreeWire
                  ? isAddedToPaper
                    ? () => navigateTo('/newspaper/print-edition')
                    : handlePrimaryAcquire
                  : handlePrimaryAcquire
              }
            >
              {isFreeWire
                ? isAddedToPaper
                  ? 'Open Print Edition'
                  : isAddingToPaper
                  ? 'Adding...'
                  : 'Add to Paper'
                : isAddedToPaper
                ? 'View / Renew Rights'
                : `Acquire Rights (${formatINR(listing.price)})`}
            </Button>
          </Card>

          {/* Reporter & Source Attribution Card */}
          <Card variant="bordered" className="p-5 space-y-3">
            <h4 className="text-xs uppercase font-sans tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
              Source Attribution & Credit
            </h4>
            <div className="space-y-1">
              <span className="text-sm font-semibold text-slate-900 dark:text-white block font-sans">
                {displayByline}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-sans block">
                Source Desk: {isWireDispatch ? 'Alfa News Service' : (listing.sourceTenantId || 'Alfa News Service')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-2 font-sans">
              Mandatory credit: <em>"{displayByline}"</em> must accompany any print broadsheet or web publication.
            </p>
          </Card>
        </div>
      </div>

      {/* Interactive Purchase Modal */}
      {isPurchaseModalOpen && currentTenant && user && (
        <MarketplacePurchaseModal
          isOpen={isPurchaseModalOpen}
          onClose={() => setIsPurchaseModalOpen(false)}
          listing={listing}
          buyerTenantId={currentTenant.tenantId}
          buyerTenantName={currentTenant.organizationName}
          buyerUserId={user.uid}
          buyerUserName={user.displayName}
          onSuccess={() => {
            setIsPurchaseModalOpen(false);
            navigateTo('/marketplace/licensed');
          }}
        />
      )}
    </div>
  );
};
