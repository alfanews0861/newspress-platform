/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * MarketplaceReporterDirectory
 * Pan-India Talent Showcase inside the News Marketplace.
 * Displays verified field reporters with Reputation Tiers, Story Scores,
 * Verified Publisher Ratings, Public Phone Click-to-Call, Profile View & Direct Invite.
 */

import React, { useState, useMemo } from 'react';
import {
  Search,
  Phone,
  Star,
  UserPlus,
  ExternalLink,
  RotateCcw,
  Award,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { InviteReporterModal } from '../newsroom/InviteReporterModal';
import { ReporterProfile, ReputationTier, ReporterMediaFormat } from '../../types/reporter';
import { reporterEcosystemService } from '../../services/reporterEcosystemService';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import { navigateTo } from '../../utils/navigation';

const TIER_TEXT_STYLES: Record<ReputationTier, string> = {
  PLATINUM: 'text-[#1a73e8] dark:text-[#8ab4f8]',
  GOLD: 'text-[#b06000] dark:text-[#fdd663]',
  SILVER: 'text-[#3c4043] dark:text-[#e8eaed]',
  BRONZE: 'text-[#8d4b24] dark:text-[#e2a783]',
};

const FORMAT_LABELS: Record<ReporterMediaFormat, string> = {
  PRINT: 'Print',
  YOUTUBE: 'YouTube Video',
  BOTH: 'Print & YouTube',
};

function sanitizeTelHref(phone?: string): string {
  if (!phone) return '';
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

export const MarketplaceReporterDirectory: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedState, setSelectedState] = useState('all');
  const [selectedLanguage, setSelectedLanguage] = useState('all');
  const [selectedFormat, setSelectedFormat] = useState<'all' | ReporterMediaFormat>('all');
  const [selectedTier, setSelectedTier] = useState<'all' | ReputationTier>('all');
  const [sortBy, setSortBy] = useState<'rank' | 'rating' | 'originality' | 'stories'>('rank');
  const [inviteTarget, setInviteTarget] = useState<ReporterProfile | null>(null);
  const [inviteSuccessBanner, setInviteSuccessBanner] = useState<string | null>(null);

  const allReporters = useMemo(() => reporterEcosystemService.getAllReporters(), []);

  const availableStates = useMemo(() => {
    const set = new Set<string>();
    allReporters.forEach((r) => {
      if (r.state) set.add(r.state);
    });
    return Array.from(set).sort();
  }, [allReporters]);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    allReporters.forEach((r) => {
      (r.languages || []).forEach((l) => set.add(l));
    });
    return Array.from(set).sort();
  }, [allReporters]);

  const filteredReporters = useMemo(() => {
    return allReporters
      .filter((r) => {
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const match =
            r.byline.toLowerCase().includes(q) ||
            (r.bio || '').toLowerCase().includes(q) ||
            (r.state || '').toLowerCase().includes(q) ||
            (r.districts || []).some((d) => d.toLowerCase().includes(q)) ||
            r.beats.some((b) => b.toLowerCase().includes(q));
          if (!match) return false;
        }
        if (selectedState !== 'all' && r.state !== selectedState) return false;
        if (
          selectedLanguage !== 'all' &&
          !(r.languages || []).some((l) => l.toLowerCase() === selectedLanguage.toLowerCase())
        ) {
          return false;
        }
        if (
          selectedFormat !== 'all' &&
          !(r.mediaFormats || []).includes(selectedFormat)
        ) {
          return false;
        }
        if (selectedTier !== 'all' && (r.reputationTier || 'BRONZE') !== selectedTier) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'rating') return (b.averageRating || 0) - (a.averageRating || 0);
        if (sortBy === 'originality') return (b.originalityScore || 0) - (a.originalityScore || 0);
        if (sortBy === 'stories') return (b.articlesPublishedCount || 0) - (a.articlesPublishedCount || 0);
        return (b.reputationScore || 0) - (a.reputationScore || 0);
      });
  }, [allReporters, searchQuery, selectedState, selectedLanguage, selectedFormat, selectedTier, sortBy]);

  const hasFilters =
    searchQuery.trim() !== '' ||
    selectedState !== 'all' ||
    selectedLanguage !== 'all' ||
    selectedFormat !== 'all' ||
    selectedTier !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedState('all');
    setSelectedLanguage('all');
    setSelectedFormat('all');
    setSelectedTier('all');
    setSortBy('rank');
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex-1">
            <Input
              placeholder="Search reporter name, district, state, or beat..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <select
              aria-label="Filter by state"
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8] cursor-pointer"
            >
              <option value="all">All States</option>
              {availableStates.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8] cursor-pointer"
            >
              <option value="all">All Languages</option>
              {availableLanguages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort reporters"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="col-span-2 sm:col-span-1 min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8] cursor-pointer"
            >
              <option value="rank">Top Ranked</option>
              <option value="rating">Highest Rated</option>
              <option value="originality">Originality Score</option>
              <option value="stories">Most Published</option>
            </select>
          </div>
        </div>

        {/* Media Format & Rank Tier Segmented Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {([
              { id: 'all', label: 'All Formats' },
              { id: 'PRINT', label: 'Print' },
              { id: 'YOUTUBE', label: 'YouTube' },
              { id: 'BOTH', label: 'Print & YouTube' },
            ] as const).map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                onClick={() => setSelectedFormat(fmt.id)}
                className={`min-h-[34px] px-3 text-xs rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  selectedFormat === fmt.id
                    ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8] dark:border-[#8ab4f8]/40 font-semibold'
                    : 'border-[#e0e3e7] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#3c4043] dark:text-[#bdc1c6] hover:bg-[#f8f9fa] dark:hover:bg-[#2f3136] font-medium'
                }`}
              >
                {fmt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {(['all', 'PLATINUM', 'GOLD', 'SILVER', 'BRONZE'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setSelectedTier(tier)}
                className={`min-h-[34px] px-3 text-xs rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedTier === tier
                    ? 'bg-[#1a73e8] text-white font-semibold'
                    : 'bg-[#f1f3f4] dark:bg-[#1b1c1f] text-[#3c4043] dark:text-[#bdc1c6] hover:bg-[#e8eaed] dark:hover:bg-[#2f3136] font-medium'
                }`}
              >
                {tier === 'all' ? 'All Tiers' : tier.charAt(0) + tier.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Summary Line */}
        <div className="pt-2.5 border-t border-[#eceff1] dark:border-[#3c4043] flex items-center justify-between gap-2 text-xs text-[#5f6368] dark:text-[#9aa0a6] flex-wrap">
          <div className="flex items-center gap-2 tabular-nums">
            <span>
              <strong className="text-[#202124] dark:text-white font-semibold">{filteredReporters.length}</strong>{' '}
              verified correspondents across India
            </span>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-[#1a73e8] dark:text-[#8ab4f8] font-medium hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
          <span>Click any reporter to inspect story scores, call directly, or invite to your newsroom.</span>
        </div>
      </div>

      {inviteSuccessBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="font-medium">{inviteSuccessBanner}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigateTo('/newsroom/reporters')}>
            Manage Invites
          </Button>
        </div>
      )}

      {/* Talent Grid */}
      {filteredReporters.length === 0 ? (
        <div className="text-center py-12 px-5 rounded-2xl border border-dashed border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629]">
          <Users className="w-9 h-9 mx-auto text-[#9aa0a6] mb-2.5 stroke-1.5" />
          <h4 className="text-sm font-semibold text-[#202124] dark:text-white">No reporters match your filters</h4>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1">
            Try clearing state, format, or reputation tier filters.
          </p>
          {hasFilters && (
            <div className="mt-4">
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                Clear Filters
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredReporters.map((rep) => {
            const tier = rep.reputationTier || 'BRONZE';
            const affiliations = reporterEcosystemService.getAffiliationsForReporter(rep.reporterId);
            const primaryFormat: ReporterMediaFormat = rep.mediaFormats?.includes('BOTH')
              ? 'BOTH'
              : rep.mediaFormats?.[0] || 'PRINT';
            const canCall = Boolean(rep.allowPublicCalls !== false && rep.publicPhone);
            const telHref = sanitizeTelHref(rep.publicPhone);

            return (
              <article
                key={rep.reporterId}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] hover:border-[#bdc1c6] dark:hover:border-[#5f6368] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Identity & Score */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <img
                        src={rep.avatarUrl || 'https://ui-avatars.com/api/?name=' + encodeURIComponent(rep.byline)}
                        alt={rep.byline}
                        referrerPolicy="no-referrer"
                        onClick={() => navigateTo(`/marketplace/reporter/${rep.reporterId}`)}
                        className="w-12 h-12 rounded-full object-cover object-top border border-[#e0e3e7] dark:border-[#3c4043] shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            onClick={() => navigateTo(`/marketplace/reporter/${rep.reporterId}`)}
                            className="text-base font-semibold text-[#202124] dark:text-white hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] cursor-pointer truncate"
                          >
                            {rep.byline}
                          </h3>
                          {rep.membershipTier === 'VERIFIED_PRO' && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Pro
                            </span>
                          )}
                        </div>

                        {/* Unboxed Metadata Line */}
                        <div className="flex items-center gap-1.5 flex-wrap text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 tabular-nums">
                          <span className={`font-semibold inline-flex items-center gap-1 ${TIER_TEXT_STYLES[tier]}`}>
                            <Award className="w-3.5 h-3.5" />
                            {tier.charAt(0) + tier.slice(1).toLowerCase()} ({rep.reputationScore || 0})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 font-medium text-[#202124] dark:text-[#e8eaed]">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                            {(rep.averageRating || 0).toFixed(1)}
                            <span className="text-[#5f6368] dark:text-[#9aa0a6] font-normal">
                              ({rep.ratingsCount || 0})
                            </span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{FORMAT_LABELS[primaryFormat]}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-bold text-[#137333] dark:text-[#81c995]">
                        {rep.originalityScore}%
                      </div>
                      <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Originality</div>
                    </div>
                  </div>

                  {/* Bio */}
                  <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed line-clamp-2">
                    {rep.bio}
                  </p>

                  {/* Location, Beats & Affiliation Metadata (Zero-Pill inline text) */}
                  <div className="space-y-1 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-medium text-[#3c4043] dark:text-[#e8eaed]">
                        {(rep.districts || []).slice(0, 3).join(', ') || 'Regional'}
                        {rep.state ? `, ${rep.state}` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{(rep.languages || ['English']).join(', ')}</span>
                    </div>
                    <div className="truncate">
                      <span className="font-medium text-[#3c4043] dark:text-[#e8eaed]">Beats:</span>{' '}
                      {rep.beats.join(', ')}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap tabular-nums pt-0.5">
                      <span>{rep.articlesPublishedCount} published</span>
                      <span aria-hidden="true">·</span>
                      <span>Avg Story Score {rep.averageStoryScore || rep.originalityScore}/100</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {affiliations.length > 0
                          ? `${affiliations[0].organizationName} (${affiliations[0].employmentType === 'STAFF' ? 'Staff' : 'Accredited'})`
                          : 'Independent Correspondent'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer: Public Direct Call + Profile + Invite */}
                <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  {canCall && telHref ? (
                    <a
                      href={telHref}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#137333] dark:text-[#81c995] hover:underline tabular-nums"
                      title={`Call ${rep.byline}${rep.callAvailabilityHours ? ` (${rep.callAvailabilityHours})` : ''}`}
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>{rep.publicPhone}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                      Direct calls paused by reporter
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateTo(`/marketplace/reporter/${rep.reporterId}`)}
                      className="min-h-[36px] px-3 text-xs font-medium text-[#3c4043] dark:text-[#e8eaed] bg-[#f1f3f4] hover:bg-[#e8eaed] dark:bg-[#2f3136] dark:hover:bg-[#3c4043] rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>View Profile</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setInviteTarget(rep)}
                      className="min-h-[36px] px-3.5 text-xs font-semibold text-white bg-[#1a73e8] hover:bg-[#1557b0] rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Invite</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Direct Invite Modal */}
      {currentTenant && user && (
        <InviteReporterModal
          isOpen={Boolean(inviteTarget)}
          onClose={() => setInviteTarget(null)}
          tenantId={currentTenant.tenantId}
          organizationName={currentTenant.organizationName}
          invitedByUserId={user.uid}
          invitedByName={user.displayName || 'Newsroom Editor'}
          targetReporter={inviteTarget}
          onInviteCreated={(inv) => {
            setInviteSuccessBanner(
              `Direct invitation sent to ${inv.targetReporterName || 'reporter'} for ${currentTenant.organizationName}.`
            );
          }}
        />
      )}
    </div>
  );
};
