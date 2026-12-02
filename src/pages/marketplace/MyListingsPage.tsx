/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Reporter Marketplace Listings & Seller Workspace
 * Enables both affiliated newsroom reporters (selling separate exclusives) and
 * independent journalists to list original stories on the News Marketplace with:
 *  - Reputation-Unlocked Dynamic Price Caps (Bronze / Silver / Gold / Platinum)
 *  - Cross-Track Duplicate Story Lock (blocks reselling stories filed to affiliated newsrooms)
 *  - Mandatory Originality & Legal Liability Declaration
 *  - Razorpay Route Auto-Split Preview & Marketplace-Only KYC Readiness
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Edit2,
  FileCheck,
  PenTool,
  ExternalLink,
  Award,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useAuth } from '../../hooks/useAuth';
import { marketplaceService } from '../../services/marketplaceService';
import { marketplaceEligibilityService } from '../../services/marketplaceEligibilityService';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { reporterEcosystemService } from '../../services/reporterEcosystemService';
import { generateContentFingerprint } from '../../services/contentFingerprintService';
import { MarketplaceListing, ListingType, LicenseType } from '../../types/marketplace';
import { NewsArticle } from '../../types/news';
import { formatINR } from '../../utils/formatters';
import { navigateTo } from '../../utils/navigation';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Pan-India',
];

export const MyListingsPage: React.FC = () => {
  const { user } = useAuth();

  // Resolve verified ReporterProfile via reporterEcosystemService
  const reporterProfile = useMemo(() => {
    const uid = user?.uid || 'user-david-okafor';
    const name = user?.displayName || 'Independent Reporter';
    newsSubmissionService.getOrCreateReporterProfile({
      uid,
      displayName: name,
      email: user?.email,
      tenantId: 'freelance_open',
    });
    return reporterEcosystemService.getOrCreateProfileForUser({
      userId: uid,
      displayName: name,
      email: user?.email,
      tenantId: 'freelance_open',
    });
  }, [user]);

  const repSummary = useMemo(
    () => reporterEcosystemService.computeReputationSummary(reporterProfile),
    [reporterProfile]
  );

  const kycRecord = useMemo(
    () => reporterEcosystemService.getSettlementKyc(reporterProfile.reporterId),
    [reporterProfile.reporterId]
  );

  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createMode, setCreateMode] = useState<'write_new' | 'from_existing'>('write_new');
  const [isEditPriceModalOpen, setIsEditPriceModalOpen] = useState(false);
  const [selectedListingForEdit, setSelectedListingForEdit] = useState<MarketplaceListing | null>(null);
  const [newPrice, setNewPrice] = useState<number>(25);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Existing story selection state
  const [selectedArticleId, setSelectedArticleId] = useState('');

  // Quick 1-Step Independent Story Authoring state
  const [newHeadline, setNewHeadline] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newCategory, setNewCategory] = useState('Civic Affairs');
  const [newState, setNewState] = useState(reporterProfile.state || 'Maharashtra');
  const [newDistrict, setNewDistrict] = useState((reporterProfile.districts || [])[0] || 'Regional');

  // Shared pricing, license & liability state
  const [listingType, setListingType] = useState<ListingType>('STANDARD');
  const [price, setPrice] = useState<number>(25);
  const [selectedLicenses, setSelectedLicenses] = useState<LicenseType[]>(['DIGITAL_AND_PRINT', 'SINGLE_EDITION']);
  const [liabilityConfirmed, setLiabilityConfirmed] = useState(false);
  const [listingError, setListingError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentPriceCap = useMemo(
    () => reporterEcosystemService.getPriceCapForReporter(reporterProfile, listingType),
    [reporterProfile, listingType]
  );

  const liveSplit = useMemo(
    () =>
      reporterEcosystemService.calculateMarketplaceSplit({
        grossInr: price,
        reporterId: reporterProfile.reporterId,
      }),
    [price, reporterProfile.reporterId]
  );

  const refreshListings = () => {
    if (reporterProfile) {
      const items = marketplaceService.getListings({ reporterId: reporterProfile.reporterId });
      setListings(items);
    }
  };

  useEffect(() => {
    refreshListings();
  }, [reporterProfile]);

  const totalPurchases = listings.reduce((acc, l) => acc + (l.purchasesCount || 0), 0);
  const totalGrossRevenue = listings.reduce((acc, l) => acc + (l.grossRevenue || 0), 0);
  const totalNetRevenue = listings.reduce((acc, l) => acc + (l.netRevenue || 0), 0);

  // Candidate articles from live newsSubmissionService (only freelance/open or user's own approved stories)
  const candidateArticles = useMemo(() => {
    return newsSubmissionService
      .getArticles()
      .filter(
        (a) =>
          !a.isMarketplaceListed &&
          (a.authorId === user?.uid ||
            a.authorId === reporterProfile.userId ||
            a.editorialStatus === 'approved')
      )
      .slice(0, 40);
  }, [user?.uid, reporterProfile.userId, listings.length]);

  const selectedArticle = candidateArticles.find((a) => a.articleId === selectedArticleId);

  const eligibility =
    createMode === 'from_existing' && selectedArticle
      ? marketplaceEligibilityService.evaluateEligibility({
          article: selectedArticle,
          reporter: reporterProfile,
          listingParams: { price, listingType, licenseOptions: selectedLicenses },
        })
      : null;

  const handleListingTypeChange = (nextType: ListingType) => {
    setListingType(nextType);
    const cap = reporterEcosystemService.getPriceCapForReporter(reporterProfile, nextType);
    // Clamp price cleanly into allowed range
    setPrice((prev) => {
      if (prev < cap.min) return cap.min;
      if (prev > cap.max) return cap.max;
      return prev;
    });
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reporterProfile || !user) return;
    setListingError(null);

    // 1. Validate Reputation-Unlocked Price Cap
    const capCheck = reporterEcosystemService.validateMarketplacePriceCap(
      reporterProfile,
      listingType,
      price
    );
    if (!capCheck.valid) {
      setListingError(capCheck.error || 'Price exceeds your current Reputation Tier limit.');
      return;
    }

    if (selectedLicenses.length === 0) {
      setListingError('Please choose at least one license option.');
      return;
    }

    if (!liabilityConfirmed) {
      setListingError('Please confirm the Originality & Legal Responsibility Declaration before publishing.');
      return;
    }

    setIsSubmitting(true);

    try {
      let targetArticle: NewsArticle | undefined = selectedArticle;

      // 2. Run Cross-Track Duplicate Story Lock (blocks reselling stories filed to affiliated newsrooms)
      const headlineToCheck =
        createMode === 'write_new' ? newHeadline.trim() : targetArticle?.headline || '';
      const bodyToCheck =
        createMode === 'write_new'
          ? newBody.trim()
          : targetArticle?.bodyContent || targetArticle?.summary || '';

      if (!headlineToCheck || !bodyToCheck) {
        setListingError('Please enter both a story headline and full dispatch text.');
        setIsSubmitting(false);
        return;
      }

      const duplicateLock = reporterEcosystemService.checkCrossTrackDuplicateLock({
        headline: headlineToCheck,
        bodyContent: bodyToCheck,
        targetChannel: 'MARKETPLACE_LISTING',
        reporterId: reporterProfile.reporterId,
        excludeArticleId: createMode === 'from_existing' ? targetArticle?.articleId : undefined,
      });

      if (!duplicateLock.allowed) {
        setListingError(
          duplicateLock.reason ||
            'Duplicate Story Lock: This story matches an existing newsroom dispatch or Marketplace listing.'
        );
        setIsSubmitting(false);
        return;
      }

      if (createMode === 'write_new') {
        const now = new Date().toISOString();
        const articleId = `art_indep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const bodyClean = newBody.trim();
        const summaryClean = newSummary.trim() || bodyClean.slice(0, 180);

        const created: NewsArticle = {
          articleId,
          tenantId: 'freelance_open',
          headline: newHeadline.trim(),
          slug:
            newHeadline
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '') || articleId,
          summary: summaryClean,
          leadParagraph: summaryClean,
          bodyContent: bodyClean,
          authorId: user.uid,
          byline: user.displayName || reporterProfile.byline,
          authorType: 'freelance',
          category: newCategory.trim() || 'General',
          district: newDistrict.trim() || 'Regional',
          state: newState || 'Pan-India',
          location: newDistrict.trim() || 'Regional',
          editorialStatus: 'approved',
          originalityVerdict: 'verified_original',
          originalityStatus: 'VERIFIED_ORIGINAL',
          originalityScorePercent: 98,
          contentFingerprint: generateContentFingerprint(newHeadline, bodyClean),
          wordCount: bodyClean.split(/\s+/).filter(Boolean).length,
          isMarketplaceListed: false,
          isMarketplaceEligible: true,
          tags: [newCategory.trim() || 'General'],
          publishedAt: now,
          serverSubmittedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        targetArticle = newsSubmissionService.upsertVerifiedArticle(created);
      }

      if (!targetArticle) {
        setListingError('Please select a story first.');
        setIsSubmitting(false);
        return;
      }

      await marketplaceService.createListing({
        article: targetArticle,
        reporter: reporterProfile,
        listingType,
        price,
        licenseOptions: selectedLicenses,
        actorId: user.uid,
        actorName: user.displayName || 'Reporter',
      });

      setIsCreateModalOpen(false);
      setSelectedArticleId('');
      setNewHeadline('');
      setNewSummary('');
      setNewBody('');
      setLiabilityConfirmed(false);
      setStatusMessage(
        `"${targetArticle.headline}" is now live on the News Marketplace (${formatINR(price)} · Direct Route Settlement).`
      );
      refreshListings();
    } catch (err: any) {
      setListingError(err.message || 'Failed to create listing.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdatePrice = async () => {
    if (!selectedListingForEdit || !user) return;
    setPriceError(null);

    const capCheck = reporterEcosystemService.validateMarketplacePriceCap(
      reporterProfile,
      selectedListingForEdit.listingType,
      newPrice
    );
    if (!capCheck.valid) {
      setPriceError(capCheck.error || 'Price exceeds your current Reputation Tier limit.');
      return;
    }

    try {
      await marketplaceService.updateListingPrice(
        selectedListingForEdit.listingId,
        newPrice,
        user.uid,
        user.displayName || 'Reporter'
      );
      setIsEditPriceModalOpen(false);
      setSelectedListingForEdit(null);
      refreshListings();
    } catch (err: any) {
      setPriceError(err.message || 'Could not update price.');
    }
  };

  const editCap = selectedListingForEdit
    ? reporterEcosystemService.getPriceCapForReporter(
        reporterProfile,
        selectedListingForEdit.listingType
      )
    : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Marketplace Listings"
        subtitle={`Independent seller desk for ${reporterProfile.byline}. Even affiliated staff & accredited reporters may list separate original exclusives here.`}
        breadcrumbs={[
          { label: 'Marketplace', href: '/marketplace' },
          { label: 'My Listings' },
        ]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigateTo('/newsroom/reporter-profile?tab=settlement')}
            >
              Settlement KYC
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigateTo('/marketplace')}
            >
              <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Public Wire
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setCreateMode('write_new');
                setListingError(null);
                setLiabilityConfirmed(false);
                const cap = reporterEcosystemService.getPriceCapForReporter(reporterProfile, listingType);
                setPrice(Math.min(Math.max(price, cap.min), cap.max));
                setIsCreateModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Sell Story on Marketplace
            </Button>
          </div>
        }
      />

      {/* Reputation Tier Cap & Settlement KYC Readiness Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
              <Award className="w-4 h-4" />
              <span>
                {repSummary.policy.label} · Score {repSummary.score}/100
              </span>
            </div>
            <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
              Allowed Price Caps: Standard ₹{repSummary.policy.caps.STANDARD.min}–₹{repSummary.policy.caps.STANDARD.max} ·
              Premium ₹{repSummary.policy.caps.PREMIUM.min}–₹{repSummary.policy.caps.PREMIUM.max} ·
              Exclusive ₹{repSummary.policy.caps.EXCLUSIVE.min}–₹{repSummary.policy.caps.EXCLUSIVE.max}
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigateTo(`/marketplace/reporter/${reporterProfile.reporterId}`)}
            className="shrink-0"
          >
            Rank Ladder
          </Button>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#202124] dark:text-white">
              <ShieldCheck
                className={`w-4 h-4 ${
                  kycRecord?.routeStatus === 'VERIFIED'
                    ? 'text-[#137333] dark:text-[#81c995]'
                    : 'text-[#b06000] dark:text-[#fdd663]'
                }`}
              />
              <span>
                {kycRecord?.routeStatus === 'VERIFIED'
                  ? `Razorpay Route KYC Verified (${100 - liveSplit.platformFeePercent}% Direct Settlement)`
                  : 'Complete Marketplace PAN & UPI/Bank KYC for Direct Payouts'}
              </span>
            </div>
            <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              {kycRecord?.routeStatus === 'VERIFIED'
                ? `Auto-splits directly to ${kycRecord.settlementMethod === 'UPI' ? kycRecord.upiId : kycRecord.bankAccountMasked} after 24h verification window.`
                : 'Required only for paid Marketplace sales (daily newsroom dispatches need zero KYC).'}
            </div>
          </div>
          {kycRecord?.routeStatus !== 'VERIFIED' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => navigateTo('/newsroom/reporter-profile?tab=settlement')}
              className="shrink-0"
            >
              Setup KYC
            </Button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigateTo('/marketplace')}>
            See in Marketplace
          </Button>
        </div>
      )}

      {/* Seller Metrics Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-1">
          <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase tracking-wider block font-medium">
            Active Listings
          </span>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold text-[#202124] dark:text-white">{listings.length}</span>
            <FileCheck className="w-5 h-5 text-[#1a73e8] dark:text-[#8ab4f8]" />
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] block">Available to publishers</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-1">
          <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase tracking-wider block font-medium">
            Story Purchases
          </span>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold text-[#137333] dark:text-[#81c995]">{totalPurchases}</span>
            <ShoppingBag className="w-5 h-5 text-[#137333] dark:text-[#81c995]" />
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] block">Licenses granted</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-1">
          <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase tracking-wider block font-medium">
            Gross Wire Sales
          </span>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
              {formatINR(totalGrossRevenue)}
            </span>
            <TrendingUp className="w-5 h-5 text-[#1a73e8] dark:text-[#8ab4f8]" />
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] block">Before Route split</span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-1">
          <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] uppercase tracking-wider block font-medium">
            Net Reporter Payouts
          </span>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-bold text-[#137333] dark:text-[#81c995]">
              {formatINR(totalNetRevenue)}
            </span>
            <DollarSign className="w-5 h-5 text-[#137333] dark:text-[#81c995]" />
          </div>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] block">
            {100 - liveSplit.platformFeePercent}% direct settlement
          </span>
        </div>
      </div>

      {/* Listings Table */}
      <div className="rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] overflow-hidden">
        <div className="p-4 border-b border-[#eceff1] dark:border-[#3c4043] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
            My Published Marketplace Stories
          </h3>
          <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
            {listings.length} stories syndicated
          </span>
        </div>

        {listings.length === 0 ? (
          <div className="p-8 text-center text-[#5f6368] dark:text-[#9aa0a6] text-xs space-y-3">
            <p>
              You have not listed any stories yet. File an original story here to earn directly via Razorpay Route
              whenever publishers license it.
            </p>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setCreateMode('write_new');
                setIsCreateModalOpen(true);
              }}
            >
              <PenTool className="w-3.5 h-3.5 mr-1.5" /> Write &amp; List First Story
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-[#f8f9fa] dark:bg-[#1b1c1f] text-[#5f6368] dark:text-[#9aa0a6] font-semibold uppercase text-[11px] border-b border-[#eceff1] dark:border-[#3c4043]">
                <tr>
                  <th className="p-3.5">Headline &amp; Beat</th>
                  <th className="p-3.5">Tier</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Price</th>
                  <th className="p-3.5">Purchases</th>
                  <th className="p-3.5">Gross Sales</th>
                  <th className="p-3.5">Net Payout</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eceff1] dark:divide-[#3c4043] text-[#3c4043] dark:text-[#bdc1c6]">
                {listings.map((item) => (
                  <tr key={item.listingId} className="hover:bg-[#f8f9fa] dark:hover:bg-[#1b1c1f]/60 transition-colors">
                    <td className="p-3.5 max-w-xs">
                      <span className="font-medium text-[#202124] dark:text-white block truncate">
                        {item.title}
                      </span>
                      <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                        {item.category} · {item.district || 'Regional'}
                      </span>
                    </td>
                    <td className="p-3.5 font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                      {item.listingType}
                    </td>
                    <td className="p-3.5 font-medium text-[#137333] dark:text-[#81c995]">
                      {item.status}
                    </td>
                    <td className="p-3.5 font-bold text-[#202124] dark:text-white">
                      {formatINR(item.price)}
                    </td>
                    <td className="p-3.5 font-semibold text-[#137333] dark:text-[#81c995]">
                      {item.purchasesCount || 0}
                    </td>
                    <td className="p-3.5">{formatINR(item.grossRevenue || 0)}</td>
                    <td className="p-3.5 font-semibold text-[#137333] dark:text-[#81c995]">
                      {formatINR(item.netRevenue || 0)}
                    </td>
                    <td className="p-3.5 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSelectedListingForEdit(item);
                          setNewPrice(item.price);
                          setPriceError(null);
                          setIsEditPriceModalOpen(true);
                        }}
                      >
                        <Edit2 className="w-3.5 h-3.5 mr-1" />
                        Edit Price
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Listing Modal */}
      {isCreateModalOpen && (
        <Modal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          title="Sell Original Story on News Marketplace"
          subtitle="Protected by Cross-Track Duplicate Story Lock, Reputation Price Caps & Razorpay Route Auto-Split."
          maxWidth="lg"
        >
          <form onSubmit={handleCreateListing} className="space-y-4">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#f1f3f4] dark:bg-[#1b1c1f]">
              <button
                type="button"
                onClick={() => {
                  setCreateMode('write_new');
                  setListingError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  createMode === 'write_new'
                    ? 'bg-white dark:bg-[#242629] text-[#1a73e8] dark:text-[#8ab4f8]'
                    : 'text-[#5f6368] dark:text-[#9aa0a6]'
                }`}
              >
                Write Independent Story
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMode('from_existing');
                  setListingError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  createMode === 'from_existing'
                    ? 'bg-white dark:bg-[#242629] text-[#1a73e8] dark:text-[#8ab4f8]'
                    : 'text-[#5f6368] dark:text-[#9aa0a6]'
                }`}
              >
                Select Approved Draft ({candidateArticles.length})
              </button>
            </div>

            {listingError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{listingError}</span>
              </div>
            )}

            {createMode === 'write_new' ? (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                    Headline *
                  </label>
                  <Input
                    value={newHeadline}
                    onChange={(e) => setNewHeadline(e.target.value)}
                    placeholder="Enter breaking, regional, or exclusive story headline..."
                    required
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                      Category / Beat
                    </label>
                    <Input
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      placeholder="Civic Affairs, Health..."
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                      State
                    </label>
                    <select
                      value={newState}
                      onChange={(e) => setNewState(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed]"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                      District / City
                    </label>
                    <Input
                      value={newDistrict}
                      onChange={(e) => setNewDistrict(e.target.value)}
                      placeholder="Pune, Bengaluru, Lucknow..."
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                    Short Summary (Public Preview)
                  </label>
                  <Input
                    value={newSummary}
                    onChange={(e) => setNewSummary(e.target.value)}
                    placeholder="1–2 sentence public preview visible before licensing..."
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                    Full Story Content *
                  </label>
                  <textarea
                    rows={4}
                    value={newBody}
                    onChange={(e) => setNewBody(e.target.value)}
                    placeholder="Write complete verified field report (unlocked by buyers after licensing)..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
                    required
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs text-[#5f6368] dark:text-[#9aa0a6] block mb-1.5 uppercase font-medium">
                    Select Approved Independent Draft:
                  </label>
                  <Select
                    value={selectedArticleId}
                    onChange={(e) => setSelectedArticleId(e.target.value)}
                    options={[
                      { value: '', label: '-- Select a story to syndicate --' },
                      ...candidateArticles.map((a) => ({
                        value: a.articleId,
                        label: `${a.headline} (${a.editorialStatus.toUpperCase()})`,
                      })),
                    ]}
                  />
                </div>

                {selectedArticle && eligibility && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                      eligibility.eligible
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-rose-800 dark:text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {eligibility.eligible ? (
                        <>
                          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>Marketplace Eligibility Verified</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                          <span>Marketplace Listing Blocked</span>
                        </>
                      )}
                    </div>
                    {!eligibility.eligible && (
                      <ul className="list-disc pl-5 space-y-1 text-xs">
                        {eligibility.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Reputation-Unlocked Pricing & Type */}
            <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                <span className="font-semibold text-[#1a73e8] dark:text-[#8ab4f8] inline-flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" />
                  {currentPriceCap.tierLabel} Cap: ₹{currentPriceCap.min} – ₹{currentPriceCap.max}
                </span>
                {currentPriceCap.nextTier && currentPriceCap.nextTierMax && (
                  <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                    {currentPriceCap.nextTier} unlocks up to ₹{currentPriceCap.nextTierMax}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                    Listing Tier
                  </label>
                  <Select
                    value={listingType}
                    onChange={(e) => handleListingTypeChange(e.target.value as ListingType)}
                    options={[
                      { value: 'STANDARD', label: 'Standard Wire Dispatch' },
                      { value: 'PREMIUM', label: 'Feature / Premium Report' },
                      { value: 'EXCLUSIVE', label: 'Exclusive / Investigative Rights' },
                    ]}
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                    Your Price in INR (₹{currentPriceCap.min} – ₹{currentPriceCap.max})
                  </label>
                  <Input
                    type="number"
                    value={price}
                    min={currentPriceCap.min}
                    max={currentPriceCap.max}
                    onChange={(e) => setPrice(Number(e.target.value))}
                  />
                </div>
              </div>

              {/* Live Razorpay Route Auto-Split Preview */}
              <div className="pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                <span>
                  Direct Reporter Payout ({100 - liveSplit.platformFeePercent}% after 24h hold):{' '}
                  <strong className="text-[#137333] dark:text-[#81c995]">{formatINR(liveSplit.reporterNetInr)}</strong>
                </span>
                <span>
                  Platform Fee ({liveSplit.platformFeePercent}%, 18% GST on fee only):{' '}
                  <strong>{formatINR(liveSplit.platformFeeInr)}</strong>
                </span>
              </div>
            </div>

            {/* License Rights */}
            <div>
              <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1.5">
                Included License Rights
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {['DIGITAL_AND_PRINT', 'PRINT_ONLY', 'DIGITAL_ONLY', 'EXCLUSIVE'].map((lic) => {
                  const isChecked = selectedLicenses.includes(lic as LicenseType);
                  return (
                    <label
                      key={lic}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        isChecked
                          ? 'bg-[#e8f0fe] dark:bg-[#173054] border-[#1a73e8] text-[#1a73e8] dark:text-[#8ab4f8]'
                          : 'bg-white dark:bg-[#1b1c1f] border-[#dadce0] dark:border-[#3c4043] text-[#3c4043] dark:text-[#bdc1c6]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          if (isChecked) {
                            setSelectedLicenses(selectedLicenses.filter((l) => l !== lic));
                          } else {
                            setSelectedLicenses([...selectedLicenses, lic as LicenseType]);
                          }
                        }}
                        className="rounded border-[#dadce0] text-[#1a73e8] focus:ring-0"
                      />
                      <span className="font-medium">{lic.replace(/_/g, ' ')}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Mandatory Originality & Legal Liability Declaration */}
            <label className="p-3 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start gap-2.5 text-xs text-[#3c4043] dark:text-[#bdc1c6] cursor-pointer">
              <input
                type="checkbox"
                checked={liabilityConfirmed}
                onChange={(e) => setLiabilityConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-[#dadce0] text-[#1a73e8]"
              />
              <span className="leading-relaxed">
                <strong className="text-[#202124] dark:text-white inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Originality &amp; Legal Declaration:
                </strong>{' '}
                I confirm this story is my own verified original reporting, has NOT been submitted to an affiliated
                newspaper/channel, and I accept full legal responsibility for factual accuracy under Indian law.
              </span>
            </label>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setIsCreateModalOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={
                  isSubmitting ||
                  !liabilityConfirmed ||
                  (createMode === 'from_existing' && (!eligibility?.eligible || !selectedArticle)) ||
                  (createMode === 'write_new' && (!newHeadline.trim() || !newBody.trim()))
                }
              >
                {isSubmitting ? 'Publishing...' : 'Publish to Marketplace'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Price Modal */}
      {isEditPriceModalOpen && selectedListingForEdit && (
        <Modal
          isOpen={isEditPriceModalOpen}
          onClose={() => setIsEditPriceModalOpen(false)}
          title={`Edit Listing Price: ${selectedListingForEdit.title}`}
          subtitle="Price must stay within your Reputation Tier cap for this listing type."
          maxWidth="md"
        >
          <div className="space-y-4">
            {priceError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                {priceError}
              </div>
            )}
            {editCap && (
              <div className="p-3 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#3c4043] dark:text-[#bdc1c6] tabular-nums">
                Allowed range for <strong>{selectedListingForEdit.listingType}</strong> ({editCap.tierLabel}):{' '}
                <strong>
                  ₹{editCap.min} – ₹{editCap.max}
                </strong>
              </div>
            )}
            <div>
              <label className="text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] block mb-1">
                New Price in INR (₹)
              </label>
              <Input
                type="number"
                min={editCap?.min || 10}
                max={editCap?.max || 2500}
                value={newPrice}
                onChange={(e) => setNewPrice(Number(e.target.value))}
              />
              <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] block mt-1 tabular-nums">
                Current price: {formatINR(selectedListingForEdit.price)}
              </span>
            </div>

            <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setIsEditPriceModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleUpdatePrice}>
                Save Price
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
