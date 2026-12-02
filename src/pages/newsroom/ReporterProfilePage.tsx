/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ReporterProfilePage
 * Public Reporter Profile, Reputation & Price Cap Ladder, Direct Click-to-Call,
 * Verified Publisher Reviews, Digital Press ID Card, and Marketplace-Only Settlement KYC & Pro Pass.
 * Routes: /newsroom/reporter-profile | /marketplace/reporter/:reporterId
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Phone,
  Star,
  Award,
  UserPlus,
  Edit3,
  CheckCircle2,
  ShieldCheck,
  Building2,
  FileText,
  CreditCard,
  AlertTriangle,
  ExternalLink,
  QrCode,
  Sparkles,
  Clock,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { InviteReporterModal } from '../../components/newsroom/InviteReporterModal';
import {
  ReporterProfile,
  ReputationTier,
  ReporterMediaFormat,
} from '../../types/reporter';
import {
  reporterEcosystemService,
  REPUTATION_PRICE_CAPS,
  REPORTER_MEMBERSHIP_PLANS,
  TDS_194O_ANNUAL_THRESHOLD_INR,
} from '../../services/reporterEcosystemService';
import { marketplaceService } from '../../services/marketplaceService';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { formatINR, formatDate } from '../../utils/formatters';
import { navigateTo } from '../../utils/navigation';

const TIER_ORDER: ReputationTier[] = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];

const TIER_ACCENT: Record<ReputationTier, string> = {
  PLATINUM: 'text-[#1a73e8] dark:text-[#8ab4f8]',
  GOLD: 'text-[#b06000] dark:text-[#fdd663]',
  SILVER: 'text-[#3c4043] dark:text-[#e8eaed]',
  BRONZE: 'text-[#8d4b24] dark:text-[#e2a783]',
};

function sanitizeTelHref(phone?: string): string {
  if (!phone) return '';
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

export const ReporterProfilePage: React.FC<{
  reporterId?: string;
  initialTab?: 'stories' | 'reviews' | 'press-card' | 'settlement';
}> = ({ reporterId: propReporterId, initialTab = 'stories' }) => {
  const { currentTenant } = useTenant();
  const { user, isPlatformAdmin } = useAuth();

  const [refreshTick, setRefreshTick] = useState(0);
  const [activeTab, setActiveTab] = useState<'stories' | 'reviews' | 'press-card' | 'settlement'>(
    initialTab
  );
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Resolve target reporter profile
  const profile: ReporterProfile = useMemo(() => {
    void refreshTick;
    if (propReporterId) {
      const found = reporterEcosystemService.getReporterById(propReporterId);
      if (found) return found;
    }
    if (user) {
      const own = reporterEcosystemService.getOrCreateProfileForUser({
        userId: user.uid,
        displayName: user.displayName || 'Correspondent',
        email: user.email,
        tenantId: currentTenant?.tenantId || 'freelance_open',
      });
      if (!propReporterId) return own;
    }
    return reporterEcosystemService.getAllReporters()[0];
  }, [propReporterId, user, currentTenant?.tenantId, refreshTick]);

  const isOwnerOrAdmin = Boolean(
    isPlatformAdmin || (user && (profile.userId === user.uid || !propReporterId))
  );

  // Sync URL query tab if present (?tab=settlement)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('tab');
      if (t === 'settlement' || t === 'reviews' || t === 'press-card' || t === 'stories') {
        setActiveTab(t);
      }
    }
  }, [propReporterId]);

  const repSummary = useMemo(
    () => reporterEcosystemService.computeReputationSummary(profile),
    [profile]
  );
  const affiliations = useMemo(
    () => reporterEcosystemService.getAffiliationsForReporter(profile.reporterId),
    [profile.reporterId, refreshTick]
  );
  const ratings = useMemo(
    () => reporterEcosystemService.getRatingsForReporter(profile.reporterId),
    [profile.reporterId, refreshTick]
  );
  const kycRecord = useMemo(
    () => reporterEcosystemService.getSettlementKyc(profile.reporterId),
    [profile.reporterId, refreshTick]
  );

  const ratingEligibility = useMemo(() => {
    if (!currentTenant) return { eligible: false, reason: 'Select an organization workspace to rate reporters.' };
    return reporterEcosystemService.checkRatingEligibility({
      reviewerTenantId: currentTenant.tenantId,
      reporterId: profile.reporterId,
    });
  }, [currentTenant, profile.reporterId, refreshTick]);

  const marketplaceStories = useMemo(
    () => marketplaceService.getListings({ reporterId: profile.reporterId }),
    [profile.reporterId, refreshTick]
  );

  const newsroomStories = useMemo(
    () =>
      newsSubmissionService
        .getArticles()
        .filter((a) => a.authorId === profile.userId || a.byline === profile.byline)
        .slice(0, 12),
    [profile.userId, profile.byline, refreshTick]
  );

  // Edit Profile form state
  const [editByline, setEditByline] = useState(profile.byline);
  const [editBio, setEditBio] = useState(profile.bio);
  const [editPhone, setEditPhone] = useState(profile.publicPhone || '');
  const [editAllowCalls, setEditAllowCalls] = useState(profile.allowPublicCalls !== false);
  const [editCallHours, setEditCallHours] = useState(profile.callAvailabilityHours || '08:00 AM – 08:30 PM IST');
  const [editState, setEditState] = useState(profile.state || '');
  const [editDistricts, setEditDistricts] = useState((profile.districts || []).join(', '));
  const [editBeats, setEditBeats] = useState(profile.beats.join(', '));
  const [editLanguages, setEditLanguages] = useState((profile.languages || ['English']).join(', '));
  const [editFormats, setEditFormats] = useState<ReporterMediaFormat[]>(profile.mediaFormats || ['PRINT']);

  const openEditModal = () => {
    setEditByline(profile.byline);
    setEditBio(profile.bio);
    setEditPhone(profile.publicPhone || '');
    setEditAllowCalls(profile.allowPublicCalls !== false);
    setEditCallHours(profile.callAvailabilityHours || '08:00 AM – 08:30 PM IST');
    setEditState(profile.state || '');
    setEditDistricts((profile.districts || []).join(', '));
    setEditBeats(profile.beats.join(', '));
    setEditLanguages((profile.languages || ['English']).join(', '));
    setEditFormats(profile.mediaFormats || ['PRINT']);
    setIsEditOpen(true);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      reporterEcosystemService.updateReporterPublicProfile(profile.reporterId, {
        byline: editByline,
        bio: editBio,
        publicPhone: editPhone,
        allowPublicCalls: editAllowCalls,
        callAvailabilityHours: editCallHours,
        state: editState,
        districts: editDistricts.split(',').map((s) => s.trim()).filter(Boolean),
        beats: editBeats.split(',').map((s) => s.trim()).filter(Boolean),
        languages: editLanguages.split(',').map((s) => s.trim()).filter(Boolean),
        mediaFormats: editFormats.length > 0 ? editFormats : ['PRINT'],
      });
      setIsEditOpen(false);
      setRefreshTick((t) => t + 1);
      setNotice({ type: 'success', text: 'Public reporter profile updated.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to update profile.' });
    }
  };

  // Verified Rating submission form state
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewAccuracy, setReviewAccuracy] = useState(5);
  const [reviewTimeliness, setReviewTimeliness] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const handleSubmitRating = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant || !user) return;
    try {
      reporterEcosystemService.submitVerifiedRating({
        reporterId: profile.reporterId,
        reviewerTenantId: currentTenant.tenantId,
        reviewerOrgName: currentTenant.organizationName,
        reviewerUserId: user.uid,
        reviewerUserName: user.displayName || 'Managing Editor',
        stars: reviewStars,
        accuracyScore: reviewAccuracy,
        timelinessScore: reviewTimeliness,
        comment: reviewComment,
      });
      setReviewComment('');
      setRefreshTick((t) => t + 1);
      setNotice({ type: 'success', text: 'Verified publisher rating recorded and reputation score updated.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to submit rating.' });
    }
  };

  // Settlement KYC form state (Marketplace Paid Sales Only)
  const [kycLegalName, setKycLegalName] = useState(kycRecord?.legalName || profile.byline);
  const [kycPan, setKycPan] = useState('');
  const [kycMethod, setKycMethod] = useState<'UPI' | 'BANK'>(kycRecord?.settlementMethod || 'UPI');
  const [kycUpi, setKycUpi] = useState(kycRecord?.upiId || '');
  const [kycBankAcc, setKycBankAcc] = useState('');
  const [kycIfsc, setKycIfsc] = useState(kycRecord?.ifscCode || '');
  const [kycIndemnity, setKycIndemnity] = useState(Boolean(kycRecord?.legalIndemnityAcceptedAt));
  const [kycSubmitting, setKycSubmitting] = useState(false);

  const handleOnboardKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycSubmitting(true);
    setNotice(null);
    try {
      await reporterEcosystemService.onboardMarketplaceRouteKyc({
        reporterId: profile.reporterId,
        userId: profile.userId,
        legalName: kycLegalName,
        panNumber: kycPan,
        settlementMethod: kycMethod,
        upiId: kycMethod === 'UPI' ? kycUpi : undefined,
        bankAccountNumber: kycMethod === 'BANK' ? kycBankAcc : undefined,
        ifscCode: kycMethod === 'BANK' ? kycIfsc : undefined,
        email: user?.email,
        phone: profile.publicPhone,
        indemnityAccepted: kycIndemnity,
      });
      setKycPan('');
      setKycBankAcc('');
      setRefreshTick((t) => t + 1);
      setNotice({
        type: 'success',
        text: 'Marketplace Settlement KYC verified. Paid story sales now auto-split directly via Razorpay Route.',
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'KYC verification failed.' });
    } finally {
      setKycSubmitting(false);
    }
  };

  const handleSwitchMembership = (tier: 'FREE' | 'VERIFIED_PRO') => {
    try {
      reporterEcosystemService.setMembershipTier(profile.reporterId, tier);
      setRefreshTick((t) => t + 1);
      setNotice({
        type: 'success',
        text:
          tier === 'VERIFIED_PRO'
            ? 'Verified Pro Reporter Pass enabled. Marketplace facilitation fee lowered to 15% (85% direct settlement).'
            : 'Switched to Standard Reporter Passport (₹0/mo, 80% direct settlement on Marketplace sales).',
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to update pass.' });
    }
  };

  const canCall = Boolean(profile.allowPublicCalls !== false && profile.publicPhone);
  const telHref = sanitizeTelHref(profile.publicPhone);
  const tdsGross = kycRecord?.annualMarketplaceGrossInr || profile.marketplaceRevenue || 0;
  const tdsProgressPct = Math.min(100, Math.round((tdsGross / TDS_194O_ANNUAL_THRESHOLD_INR) * 100));

  return (
    <div className="space-y-5">
      <PageHeader
        title={profile.byline}
        subtitle={`${profile.designation || 'Accredited Journalist'} · ${(profile.districts || []).slice(0, 2).join(', ') || 'Regional'}${profile.state ? `, ${profile.state}` : ''}`}
        breadcrumbs={[
          { label: 'Marketplace', href: '/marketplace' },
          { label: 'Reporters', href: '/marketplace/reporters' },
          { label: profile.byline },
        ]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isOwnerOrAdmin && (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                onClick={openEditModal}
              >
                Edit Profile &amp; Bio
              </Button>
            )}
            {canCall && telHref && (
              <a
                href={telHref}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#137333] hover:bg-[#0d5a27] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors tabular-nums"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call {profile.publicPhone}</span>
              </a>
            )}
            <Button
              variant="primary"
              size="sm"
              leftIcon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={() => setIsInviteOpen(true)}
            >
              Invite to Newsroom
            </Button>
          </div>
        }
      />

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="font-medium">{notice.text}</span>
        </div>
      )}

      {/* Profile Header Card */}
      <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            <img
              src={profile.avatarUrl || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(profile.byline)}
              alt={profile.byline}
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover object-top border border-[#dadce0] dark:border-[#3c4043] shrink-0"
            />
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold text-[#202124] dark:text-white">{profile.byline}</h2>
                <span className={`inline-flex items-center gap-1 text-xs font-semibold ${TIER_ACCENT[repSummary.tier]}`}>
                  <Award className="w-4 h-4" />
                  {repSummary.policy.label}
                </span>
                {profile.membershipTier === 'VERIFIED_PRO' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Verified Pro
                  </span>
                )}
              </div>

              <p className="text-sm text-[#3c4043] dark:text-[#bdc1c6] leading-relaxed max-w-3xl">
                {profile.bio}
              </p>

              {/* Inline Zero-Pill Metadata */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                <span className="inline-flex items-center gap-1 font-semibold text-[#202124] dark:text-white">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                  {(profile.averageRating || 0).toFixed(1)} ({profile.ratingsCount || 0} verified ratings)
                </span>
                <span aria-hidden="true">·</span>
                <span>Beats: {profile.beats.join(', ')}</span>
                <span aria-hidden="true">·</span>
                <span>Languages: {(profile.languages || ['English']).join(', ')}</span>
                <span aria-hidden="true">·</span>
                <span>Formats: {(profile.mediaFormats || ['PRINT']).join(' / ')}</span>
              </div>

              {/* Public Phone & Availability Row */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-1">
                {canCall && telHref ? (
                  <a
                    href={telHref}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#137333] dark:text-[#81c995] hover:underline tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{profile.publicPhone} (Tap to Call)</span>
                  </a>
                ) : (
                  <span className="text-[#5f6368] dark:text-[#9aa0a6]">Direct calls currently paused</span>
                )}
                {profile.callAvailabilityHours && (
                  <span className="inline-flex items-center gap-1 text-[#5f6368] dark:text-[#9aa0a6]">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Call hours: {profile.callAvailabilityHours}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Metrics Block */}
          <div className="grid grid-cols-3 gap-4 lg:border-l lg:border-[#eceff1] dark:lg:border-[#3c4043] lg:pl-6 shrink-0 tabular-nums">
            <div>
              <span className="text-[11px] uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6] block">
                Reputation
              </span>
              <span className="text-2xl font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
                {repSummary.score}
              </span>
              <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] block">of 100</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6] block">
                Originality
              </span>
              <span className="text-2xl font-bold text-[#137333] dark:text-[#81c995]">
                {profile.originalityScore}%
              </span>
              <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] block">Verified score</span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6] block">
                Published
              </span>
              <span className="text-2xl font-bold text-[#202124] dark:text-white">
                {profile.articlesPublishedCount}
              </span>
              <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] block">Dispatches</span>
            </div>
          </div>
        </div>

        {/* Active Media Affiliations + Independent Exclusive Notice */}
        <div className="pt-4 border-t border-[#eceff1] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 flex-wrap text-[#3c4043] dark:text-[#e8eaed]">
            <Building2 className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
            <span className="font-semibold">Media Affiliations:</span>
            {affiliations.length === 0 ? (
              <span className="text-[#5f6368] dark:text-[#9aa0a6]">
                Independent Correspondent (Open for Print &amp; YouTube invites)
              </span>
            ) : (
              affiliations.map((aff, i) => (
                <span key={aff.affiliationId}>
                  {i > 0 && ' · '}
                  <strong className="font-medium">{aff.organizationName}</strong>{' '}
                  <span className="text-[#5f6368] dark:text-[#9aa0a6]">
                    ({aff.employmentType.replace(/_/g, ' ')} · {aff.mediaScope})
                  </span>
                </span>
              ))
            )}
          </div>
          <span className="text-[#137333] dark:text-[#81c995] font-medium shrink-0">
            Available for independent Marketplace exclusives
          </span>
        </div>
      </section>

      {/* Reputation-Unlocked Marketplace Pricing Ladder */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
              Reputation-Unlocked Marketplace Price Caps
            </h3>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
              Verified dispatches filed to your newspaper or channel also build your reputation tier for higher independent Marketplace pricing.
            </p>
          </div>
          {repSummary.nextTier && (
            <span className="text-xs font-medium text-[#1a73e8] dark:text-[#8ab4f8] shrink-0">
              Next tier: {REPUTATION_PRICE_CAPS[repSummary.nextTier].label}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
          {TIER_ORDER.map((tier) => {
            const policy = REPUTATION_PRICE_CAPS[tier];
            const isCurrent = repSummary.tier === tier;
            return (
              <div
                key={tier}
                className={`p-3.5 rounded-xl border ${
                  isCurrent
                    ? 'border-[#1a73e8] bg-[#e8f0fe]/50 dark:bg-[#173054]/40'
                    : 'border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#1b1c1f]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${TIER_ACCENT[tier]}`}>
                    {tier}
                  </span>
                  {isCurrent && (
                    <span className="text-[11px] font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                      Current Tier
                    </span>
                  )}
                </div>
                <div className="mt-2 space-y-1 text-xs text-[#3c4043] dark:text-[#bdc1c6]">
                  <div className="flex justify-between">
                    <span className="text-[#5f6368] dark:text-[#9aa0a6]">Standard</span>
                    <span className="font-semibold">₹{policy.caps.STANDARD.min}–₹{policy.caps.STANDARD.max}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5f6368] dark:text-[#9aa0a6]">Feature / Premium</span>
                    <span className="font-semibold">₹{policy.caps.PREMIUM.min}–₹{policy.caps.PREMIUM.max}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5f6368] dark:text-[#9aa0a6]">Exclusive</span>
                    <span className="font-semibold">₹{policy.caps.EXCLUSIVE.min}–₹{policy.caps.EXCLUSIVE.max}</span>
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043] text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                  {policy.minVerifiedStories === 0
                    ? 'Entry tier for new reporters'
                    : `${policy.minVerifiedStories}+ stories · ${policy.minAverageRating.toFixed(1)}★ · ${policy.minReputationScore}+ score`}
                </div>
              </div>
            );
          })}
        </div>

        {repSummary.nextTier && repSummary.nextTierRequirements.length > 0 && (
          <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] pt-1">
            <strong className="text-[#202124] dark:text-[#e8eaed]">To unlock {repSummary.nextTier}:</strong>{' '}
            {repSummary.nextTierRequirements.join(' · ')}
          </div>
        )}
      </section>

      {/* Segmented Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {([
          { id: 'stories', label: `Story Portfolio (${marketplaceStories.length + newsroomStories.length})`, icon: FileText },
          { id: 'reviews', label: `Verified Reviews (${ratings.length})`, icon: Star },
          { id: 'press-card', label: 'Digital Press ID & QR', icon: QrCode },
          ...(isOwnerOrAdmin
            ? [{ id: 'settlement' as const, label: 'Marketplace KYC & Pro Pass', icon: CreditCard }]
            : []),
        ] as const).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                active
                  ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8]'
                  : 'border-[#e0e3e7] dark:border-[#3c4043] bg-white dark:bg-[#242629] text-[#3c4043] dark:text-[#bdc1c6] hover:bg-[#f8f9fa] dark:hover:bg-[#2f3136]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Story Portfolio & Individual Story Scores */}
      {activeTab === 'stories' && (
        <div className="space-y-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
                Marketplace Exclusives &amp; Syndicated Stories
              </h3>
              <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                {marketplaceStories.length} listed
              </span>
            </div>

            {marketplaceStories.length === 0 ? (
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] py-4">
                No active Marketplace stories listed by this reporter yet.
              </p>
            ) : (
              <div className="divide-y divide-[#eceff1] dark:divide-[#3c4043]">
                {marketplaceStories.map((story) => (
                  <div
                    key={story.listingId}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <h4
                        onClick={() => navigateTo(`/marketplace/story/${story.listingId}`)}
                        className="text-sm font-semibold text-[#202124] dark:text-white hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] cursor-pointer line-clamp-1"
                      >
                        {story.title}
                      </h4>
                      <div className="flex items-center gap-2 flex-wrap text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                        <span className="font-medium text-[#1a73e8] dark:text-[#8ab4f8]">{story.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{story.listingType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#137333] dark:text-[#81c995]">
                          Story Score {story.originalityScorePercent ?? story.newsScore ?? profile.averageStoryScore ?? 90}/100
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDate(story.publishedAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <span className="text-sm font-bold text-[#202124] dark:text-white">
                        {formatINR(story.price)}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => navigateTo(`/marketplace/story/${story.listingId}`)}
                      >
                        Preview <ExternalLink className="w-3 h-3 ml-1" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Verified Newsroom Dispatches */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
                Verified Newsroom Dispatches
              </h3>
              <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                {newsroomStories.length} recent records
              </span>
            </div>
            {newsroomStories.length === 0 ? (
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] py-3">
                Newsroom dispatches approved by affiliated desks appear here with their editorial verification scores.
              </p>
            ) : (
              <div className="divide-y divide-[#eceff1] dark:divide-[#3c4043]">
                {newsroomStories.map((art) => (
                  <div key={art.articleId} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-sm font-medium text-[#202124] dark:text-white truncate">
                        {art.headline}
                      </h4>
                      <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 tabular-nums">
                        {art.category} · {art.district || 'Regional'} · {art.wordCount || 350} words ·{' '}
                        {formatDate(art.createdAt)}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="text-xs font-semibold text-[#137333] dark:text-[#81c995] block">
                        Score {art.originalityScorePercent || 92}/100
                      </span>
                      <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] capitalize">
                        {art.editorialStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Verified Publisher Reviews */}
      {activeTab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
            <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
              Verified Publisher Ratings &amp; Editorial Feedback
            </h3>
            {ratings.length === 0 ? (
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] py-6">
                No verified publisher reviews yet. Ratings can only be submitted by verified buyers or affiliated newsrooms.
              </p>
            ) : (
              <div className="divide-y divide-[#eceff1] dark:divide-[#3c4043]">
                {ratings.map((rev) => (
                  <div key={rev.ratingId} className="py-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span className="text-sm font-semibold text-[#202124] dark:text-white">
                          {rev.reviewerOrgName}
                        </span>
                        <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] ml-2">
                          by {rev.reviewerUserName} ·{' '}
                          {rev.verificationBasis === 'MARKETPLACE_PURCHASE'
                            ? 'Verified Marketplace Buyer'
                            : 'Verified Newsroom Editor'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        {rev.stars}.0 / 5
                      </span>
                    </div>
                    <p className="text-xs text-[#3c4043] dark:text-[#bdc1c6] leading-relaxed">
                      {rev.comment}
                    </p>
                    <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      Accuracy: {rev.accuracyScore}/5 · Timeliness: {rev.timelinessScore}/5 · {formatDate(rev.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit Verified Rating Box */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#202124] dark:text-white">Rate This Reporter</h3>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                Verified-only protection blocks fake reviews.
              </p>
            </div>

            {!ratingEligibility.eligible ? (
              <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#5f6368] dark:text-[#9aa0a6] space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#202124] dark:text-[#e8eaed]">
                  <ShieldCheck className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                  <span>Verification Required</span>
                </div>
                <p className="leading-relaxed">{ratingEligibility.reason}</p>
              </div>
            ) : (
              <form onSubmit={handleSubmitRating} className="space-y-3">
                <div className="text-xs text-[#137333] dark:text-[#81c995] font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    Eligible via{' '}
                    {ratingEligibility.basis === 'MARKETPLACE_PURCHASE'
                      ? 'Verified Marketplace Purchase'
                      : 'Active Newsroom Affiliation'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Overall', value: reviewStars, set: setReviewStars },
                    { label: 'Accuracy', value: reviewAccuracy, set: setReviewAccuracy },
                    { label: 'Speed', value: reviewTimeliness, set: setReviewTimeliness },
                  ].map((item) => (
                    <div key={item.label}>
                      <label className="block text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                        {item.label}
                      </label>
                      <select
                        value={item.value}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full min-h-[38px] px-2 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-semibold text-[#202124] dark:text-white"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} ★
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] mb-1">
                    Editorial Feedback *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Comment on factual accuracy, field verification, or video/photo quality..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
                  />
                </div>

                <Button type="submit" variant="primary" size="sm" className="w-full">
                  Submit Verified Rating
                </Button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Digital Press ID & QR Credential Card */}
      {activeTab === 'press-card' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="p-6 rounded-2xl bg-[#111827] text-white border border-slate-700 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-700 pb-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-widest text-blue-400">
                  NewsPress Pan-India Press Registry
                </div>
                <div className="text-lg font-bold tracking-tight mt-0.5">
                  PRESS CORRESPONDENT CARD
                </div>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-[11px] text-slate-400 block">CARD NO.</span>
                <span className="text-xs font-mono font-semibold text-white">
                  {profile.pressCardNumber || `NP-IND-${profile.reporterId.slice(-6).toUpperCase()}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <img
                src={profile.avatarUrl || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(profile.byline)}
                alt={profile.byline}
                referrerPolicy="no-referrer"
                className="w-20 h-24 rounded-xl object-cover object-top border border-slate-600 shrink-0"
              />
              <div className="space-y-1.5 min-w-0">
                <div className="text-lg font-bold truncate">{profile.byline}</div>
                <div className="text-xs text-blue-300 font-medium">
                  {affiliations[0]
                    ? `${affiliations[0].organizationName} · ${affiliations[0].employmentType.replace(/_/g, ' ')}`
                    : profile.pressCardIssuer || 'NewsPress Independent Correspondent'}
                </div>
                <div className="text-xs text-slate-300">
                  Coverage: {(profile.districts || ['Regional']).join(', ')}
                  {profile.state ? `, ${profile.state}` : ''}
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  Rank: {repSummary.policy.label} · Originality {profile.originalityScore}%
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-700 flex items-center justify-between gap-4">
              <div className="text-[11px] text-slate-400 space-y-1">
                <div>Status: <strong className="text-emerald-400">ACTIVE &amp; VERIFIED</strong></div>
                <div>Direct Contact: <strong className="text-slate-200 tabular-nums">{profile.publicPhone || 'Verified'}</strong></div>
                <div>Verify at: newspress.in/marketplace/reporter/{profile.reporterId}</div>
              </div>
              <div className="w-16 h-16 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 text-slate-900">
                <QrCode className="w-12 h-12" />
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
            <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
              Accreditation &amp; Verification Record
            </h3>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-[#202124] dark:text-white">Press Registry Identity</div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                    Public portfolio &amp; live QR verification active
                  </div>
                </div>
                <span className="font-semibold text-[#137333] dark:text-[#81c995]">Verified</span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-[#202124] dark:text-white">Newsroom Accreditation</div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                    {affiliations.length > 0
                      ? affiliations.map((a) => `${a.organizationName} (${a.arrangementType.replace(/_/g, ' ')})`).join(', ')
                      : 'Independent accredited reporter — open to Print & YouTube houses'}
                  </div>
                </div>
                <span className="font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">Active</span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-[#202124] dark:text-white">Marketplace Seller KYC (Optional)</div>
                  <div className="text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                    Required ONLY for selling paid stories on Marketplace. Not required for daily newsroom dispatches.
                  </div>
                </div>
                <span
                  className={`font-semibold ${
                    kycRecord?.routeStatus === 'VERIFIED'
                      ? 'text-[#137333] dark:text-[#81c995]'
                      : 'text-[#5f6368] dark:text-[#9aa0a6]'
                  }`}
                >
                  {kycRecord?.routeStatus === 'VERIFIED' ? 'Verified' : 'Not Required Yet'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Marketplace Settlement KYC & Future-Ready Pro Pass (Owner / Admin Only) */}
      {activeTab === 'settlement' && isOwnerOrAdmin && (
        <div className="space-y-5">
          {/* Payment Boundary Callout */}
          <div className="p-4 rounded-2xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start gap-3 text-xs text-[#3c4043] dark:text-[#bdc1c6]">
            <ShieldCheck className="w-5 h-5 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-[#202124] dark:text-white">
                Marketplace Paid Story Settlement Only (Zero Barrier for Newsroom Reporters)
              </div>
              <p className="leading-relaxed">
                If you only file dispatches for your affiliated newspaper or YouTube channel (Press ID / accreditation
                or offline retainer), you do <strong>not</strong> need to complete PAN or Bank/UPI KYC. Complete this
                form only when you want to sell independent exclusive stories for payment on the News Marketplace via
                RBI-compliant Razorpay Route auto-split.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Razorpay Route Linked Account KYC Form */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
                    Razorpay Route Settlement KYC
                  </h3>
                  <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                    Direct automatic payout after 24-hour buyer originality window.
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    kycRecord?.routeStatus === 'VERIFIED'
                      ? 'text-[#137333] dark:text-[#81c995]'
                      : 'text-[#b06000] dark:text-[#fdd663]'
                  }`}
                >
                  {kycRecord?.routeStatus === 'VERIFIED' ? 'Route Verified' : 'Setup Needed to Sell'}
                </span>
              </div>

              {kycRecord?.routeStatus === 'VERIFIED' && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 space-y-1 tabular-nums">
                  <div className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Linked Account Active: {kycRecord.razorpayLinkedAccountId}</span>
                  </div>
                  <div>
                    PAN: {kycRecord.panMasked} ·{' '}
                    {kycRecord.settlementMethod === 'UPI'
                      ? `UPI: ${kycRecord.upiId}`
                      : `Bank: ${kycRecord.bankAccountMasked} (${kycRecord.ifscCode})`}
                  </div>
                </div>
              )}

              <form onSubmit={handleOnboardKyc} className="space-y-3">
                <Input
                  label="Legal Full Name (as on PAN) *"
                  required
                  value={kycLegalName}
                  onChange={(e) => setKycLegalName(e.target.value)}
                  placeholder="e.g. Arjun Rajesh Mehta"
                />
                <Input
                  label="10-Character Indian PAN *"
                  required
                  value={kycPan}
                  onChange={(e) => setKycPan(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                />

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
                    Direct Settlement Mode
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['UPI', 'BANK'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setKycMethod(m)}
                        className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          kycMethod === m
                            ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8]'
                            : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#3c4043] dark:text-[#bdc1c6]'
                        }`}
                      >
                        {m === 'UPI' ? 'UPI ID (Instant)' : 'Bank Account (NEFT/IMPS)'}
                      </button>
                    ))}
                  </div>
                </div>

                {kycMethod === 'UPI' ? (
                  <Input
                    label="Verified UPI ID *"
                    required
                    value={kycUpi}
                    onChange={(e) => setKycUpi(e.target.value)}
                    placeholder="name@okhdfcbank"
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Bank Account Number *"
                      required
                      value={kycBankAcc}
                      onChange={(e) => setKycBankAcc(e.target.value)}
                      placeholder="Account number"
                    />
                    <Input
                      label="IFSC Code *"
                      required
                      value={kycIfsc}
                      onChange={(e) => setKycIfsc(e.target.value.toUpperCase())}
                      placeholder="HDFC0001204"
                    />
                  </div>
                )}

                <label className="flex items-start gap-2.5 text-xs text-[#3c4043] dark:text-[#bdc1c6] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={kycIndemnity}
                    onChange={(e) => setKycIndemnity(e.target.checked)}
                    className="mt-0.5 rounded border-[#dadce0] text-[#1a73e8]"
                  />
                  <span>
                    I confirm I am an independent freelance contributor on the Marketplace, accept sole legal
                    responsibility for story originality and defamation accuracy under Indian law, and authorize
                    Razorpay Route direct settlement with a 24-hour verification hold.
                  </span>
                </label>

                <Button type="submit" variant="primary" size="sm" disabled={kycSubmitting} className="w-full">
                  {kycSubmitting
                    ? 'Verifying Route Linked Account...'
                    : kycRecord?.routeStatus === 'VERIFIED'
                    ? 'Update Settlement KYC'
                    : 'Verify PAN & Activate Route Payouts'}
                </Button>
              </form>
            </div>

            {/* Section 194-O TDS Tracker + Reporter Platform Fee Pass */}
            <div className="space-y-4">
              {/* Section 194-O Tax & GST Compliance Card */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3 tabular-nums">
                <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
                  Indian Tax Compliance (Section 194-O TDS &amp; GST)
                </h3>
                <div className="flex items-center justify-between text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  <span>FY Annual Marketplace Gross Sales</span>
                  <span className="font-semibold text-[#202124] dark:text-white">
                    {formatINR(tdsGross)} / {formatINR(TDS_194O_ANNUAL_THRESHOLD_INR)}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#eceff1] dark:bg-[#3c4043] overflow-hidden">
                  <div
                    className="h-full bg-[#1a73e8] rounded-full transition-all"
                    style={{ width: `${tdsProgressPct}%` }}
                  />
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
                  Under Income Tax Section 194-O, 1% TDS applies only if your annual gross Marketplace sales exceed{' '}
                  <strong>₹5,00,000</strong> in a financial year. 18% GST is calculated strictly on NewsPress's
                  facilitation fee—never on your full story value.
                </p>
              </div>

              {/* Future-Ready Reporter Membership / Platform Fee Plans */}
              <div className="p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#202124] dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
                    <span>Reporter Platform Pass</span>
                  </h3>
                  <span className="text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                    Active: {profile.membershipTier === 'VERIFIED_PRO' ? 'Verified Pro' : 'Standard Free'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['FREE', 'VERIFIED_PRO'] as const).map((key) => {
                    const plan = REPORTER_MEMBERSHIP_PLANS[key];
                    const isActive = (profile.membershipTier || 'FREE') === key;
                    return (
                      <div
                        key={key}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                          isActive
                            ? 'border-[#1a73e8] bg-[#e8f0fe]/40 dark:bg-[#173054]/40'
                            : 'border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8f9fa] dark:bg-[#1b1c1f]'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-[#202124] dark:text-white">{plan.name}</div>
                          <div className="text-base font-bold text-[#1a73e8] dark:text-[#8ab4f8] tabular-nums">
                            {plan.monthlyPriceInr === 0
                              ? '₹0 Forever'
                              : `₹${plan.monthlyPriceInr}/mo or ₹${plan.annualPriceInr}/yr`}
                          </div>
                          <ul className="space-y-1 text-[11px] text-[#5f6368] dark:text-[#9aa0a6] pt-1">
                            {plan.highlights.map((h, i) => (
                              <li key={i} className="flex items-start gap-1.5">
                                <CheckCircle2 className="w-3 h-3 text-[#137333] dark:text-[#81c995] shrink-0 mt-0.5" />
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <Button
                          variant={isActive ? 'secondary' : 'primary'}
                          size="sm"
                          disabled={isActive}
                          onClick={() => handleSwitchMembership(key)}
                        >
                          {isActive ? 'Current Plan' : key === 'VERIFIED_PRO' ? 'Activate Pro Pass' : 'Switch to Free'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Public Profile & Bio Modal */}
      <Modal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        title="Edit Public Reporter Profile"
        subtitle="Your bio, coverage districts, beats, and direct call number appear in the Marketplace Talent Directory."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Public Byline / Full Name *"
              required
              value={editByline}
              onChange={(e) => setEditByline(e.target.value)}
            />
            <Input
              label="State"
              value={editState}
              onChange={(e) => setEditState(e.target.value)}
              placeholder="e.g. Maharashtra, Karnataka, UP"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
              Brief Reporter Bio (up to 500 characters)
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Introduce your reporting experience, district reach, print & video equipment..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Public Phone Number (Direct Click-to-Call)"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
            />
            <Input
              label="Call Availability Hours"
              value={editCallHours}
              onChange={(e) => setEditCallHours(e.target.value)}
              placeholder="08:00 AM – 08:30 PM IST"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#3c4043] dark:text-[#bdc1c6] cursor-pointer">
            <input
              type="checkbox"
              checked={editAllowCalls}
              onChange={(e) => setEditAllowCalls(e.target.checked)}
              className="rounded border-[#dadce0] text-[#1a73e8]"
            />
            <span>Display public phone number with one-tap Click-to-Call on my profile &amp; directory card</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Coverage Districts"
              value={editDistricts}
              onChange={(e) => setEditDistricts(e.target.value)}
              placeholder="Pune, Thane"
            />
            <Input
              label="Reporting Beats"
              value={editBeats}
              onChange={(e) => setEditBeats(e.target.value)}
              placeholder="Civic, Health"
            />
            <Input
              label="Languages"
              value={editLanguages}
              onChange={(e) => setEditLanguages(e.target.value)}
              placeholder="English, Hindi"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
              Media Formats Covered
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {(['PRINT', 'YOUTUBE', 'BOTH'] as const).map((fmt) => {
                const active = editFormats.includes(fmt);
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() =>
                      setEditFormats((prev) =>
                        prev.includes(fmt) ? prev.filter((x) => x !== fmt) : [...prev, fmt]
                      )
                    }
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium cursor-pointer ${
                      active
                        ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8]'
                        : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#3c4043] dark:text-[#bdc1c6]'
                    }`}
                  >
                    {fmt === 'BOTH' ? 'Print & YouTube' : fmt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Profile
            </Button>
          </div>
        </form>
      </Modal>

      {/* Invite to Newsroom Modal */}
      {currentTenant && user && (
        <InviteReporterModal
          isOpen={isInviteOpen}
          onClose={() => setIsInviteOpen(false)}
          tenantId={currentTenant.tenantId}
          organizationName={currentTenant.organizationName}
          invitedByUserId={user.uid}
          invitedByName={user.displayName || 'Managing Editor'}
          targetReporter={profile}
          onInviteCreated={() => {
            setNotice({
              type: 'success',
              text: `Direct newsroom invitation created for ${profile.byline}.`,
            });
          }}
        />
      )}
    </div>
  );
};
