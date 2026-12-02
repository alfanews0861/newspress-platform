/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Newsroom Reporters & Onboarding Hub
 * 4-Tab Workspace:
 *  1) My Newsroom Roster (with Quality-Parity Anti-Cherry-Picking Indicator, Click-to-Call & Release)
 *  2) Invite Links & Sent Invites (Print, YouTube & Hybrid Shareable Invite Links)
 *  3) Incoming Applications (Approve / Decline reporters applying to your media house)
 *  4) Apply to Media Houses (Pan-India directory for reporters to apply to Newspapers & YouTube Channels)
 */

import React, { useState, useMemo } from 'react';
import {
  Search,
  Users,
  Link2,
  Inbox,
  Building2,
  Phone,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  XCircle,
  UserMinus,
  Send,
  Star,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { InviteReporterModal } from '../../components/newsroom/InviteReporterModal';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import {
  MediaHouseDirectoryEntry,
  AffiliationEmploymentType,
  ReporterMediaFormat,
} from '../../types/reporter';
import { reporterEcosystemService } from '../../services/reporterEcosystemService';
import { formatDate } from '../../utils/formatters';
import { navigateTo } from '../../utils/navigation';

function sanitizeTelHref(phone?: string): string {
  if (!phone) return '';
  return `tel:${phone.replace(/[^+\d]/g, '')}`;
}

export const ReportersPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<'roster' | 'invites' | 'applications' | 'apply'>('roster');
  const [search, setSearch] = useState('');
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Apply to Media House Modal state
  const [selectedHouse, setSelectedHouse] = useState<MediaHouseDirectoryEntry | null>(null);
  const [applyRole, setApplyRole] = useState<AffiliationEmploymentType>('ACCREDITED_CORRESPONDENT');
  const [applyScope, setApplyScope] = useState<ReporterMediaFormat>('BOTH');
  const [applyBeats, setApplyBeats] = useState('District Desk, Civic Affairs');
  const [applyDistricts, setApplyDistricts] = useState('Regional');
  const [applyCoverNote, setApplyCoverNote] = useState('');

  const tenantId = currentTenant?.tenantId || 'tenant-metro-chronicle';
  const orgName = currentTenant?.organizationName || 'Metro Chronicle Daily';

  const currentUserProfile = useMemo(() => {
    void refreshTick;
    if (!user) return reporterEcosystemService.getAllReporters()[0];
    return reporterEcosystemService.getOrCreateProfileForUser({
      userId: user.uid,
      displayName: user.displayName || 'Correspondent',
      email: user.email,
      tenantId: 'freelance_open',
    });
  }, [user, refreshTick]);

  // Seeded + tenant affiliations (fall back to tenant-metro-chronicle demo roster if workspace is fresh so editors immediately see how Quality Parity works)
  const tenantAffiliations = useMemo(() => {
    void refreshTick;
    const direct = reporterEcosystemService.getAffiliationsForTenant(tenantId);
    if (direct.length > 0) return direct;
    return reporterEcosystemService.getAffiliationsForTenant('tenant-metro-chronicle');
  }, [tenantId, refreshTick]);

  const tenantInvites = useMemo(() => {
    void refreshTick;
    return reporterEcosystemService.getInvitesForTenant(tenantId);
  }, [tenantId, refreshTick]);

  const incomingApplications = useMemo(() => {
    void refreshTick;
    const direct = reporterEcosystemService.getApplicationsForTenant(tenantId);
    if (direct.length > 0) return direct;
    return reporterEcosystemService.getApplicationsForTenant('tenant-metro-chronicle');
  }, [tenantId, refreshTick]);

  const openMediaHouses = useMemo(
    () =>
      reporterEcosystemService.getOpenMediaHouses(
        currentTenant ? { tenantId: currentTenant.tenantId, organizationName: currentTenant.organizationName } : undefined
      ),
    [currentTenant]
  );

  const mySentApplications = useMemo(() => {
    void refreshTick;
    return reporterEcosystemService.getApplicationsForReporter(currentUserProfile.reporterId);
  }, [currentUserProfile.reporterId, refreshTick]);

  const filteredRoster = useMemo(() => {
    if (!search.trim()) return tenantAffiliations;
    const q = search.trim().toLowerCase();
    return tenantAffiliations.filter(
      (a) =>
        a.reporterName.toLowerCase().includes(q) ||
        a.assignedBeats.some((b) => b.toLowerCase().includes(q)) ||
        a.assignedDistricts.some((d) => d.toLowerCase().includes(q))
    );
  }, [tenantAffiliations, search]);

  const handleCopyInviteLink = async (token: string, id: string) => {
    const url = `${typeof window !== 'undefined' ? window.location.origin : 'https://newspress.in'}/invite?token=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleRevokeInvite = (inviteId: string) => {
    try {
      reporterEcosystemService.revokeInvite(inviteId, tenantId);
      setRefreshTick((t) => t + 1);
      setNotice({ type: 'success', text: 'Invitation link revoked.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to revoke invite.' });
    }
  };

  const handleReleaseReporter = (affiliationId: string, name: string) => {
    try {
      reporterEcosystemService.releaseAffiliation(affiliationId);
      setRefreshTick((t) => t + 1);
      setNotice({
        type: 'success',
        text: `${name} has been released from active newsroom accreditation.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to release affiliation.' });
    }
  };

  const handleReviewApplication = (applicationId: string, decision: 'APPROVED' | 'DECLINED') => {
    try {
      const updated = reporterEcosystemService.reviewApplication({
        applicationId,
        decision,
        reviewerName: user?.displayName || 'Managing Editor',
        arrangementType: 'ACCREDITATION_ID_ONLY',
      });
      setRefreshTick((t) => t + 1);
      setNotice({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `${updated.reporterName} approved and added to your active newsroom roster.`
            : `Application from ${updated.reporterName} declined.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to process application.' });
    }
  };

  const handleSubmitApplication = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHouse) return;
    setNotice(null);
    try {
      reporterEcosystemService.submitApplicationToMediaHouse({
        reporterId: currentUserProfile.reporterId,
        tenantId: selectedHouse.tenantId,
        organizationName: selectedHouse.organizationName,
        organizationType: selectedHouse.organizationType,
        requestedEmploymentType: applyRole,
        mediaScope: applyScope,
        proposedBeats: applyBeats.split(',').map((s) => s.trim()).filter(Boolean),
        proposedDistricts: applyDistricts.split(',').map((s) => s.trim()).filter(Boolean),
        coverNote: applyCoverNote || 'Interested in filing verified regional dispatches.',
      });
      setSelectedHouse(null);
      setApplyCoverNote('');
      setRefreshTick((t) => t + 1);
      setNotice({
        type: 'success',
        text: `Application submitted to ${selectedHouse.organizationName}.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Unable to submit application.' });
    }
  };

  const pendingAppsCount = incomingApplications.filter((a) => a.status === 'PENDING').length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Reporters & Onboarding"
        subtitle={`${orgName} · Manage accredited Print & YouTube correspondents, invite links, and incoming applications`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigateTo('/marketplace/reporters')}
            >
              Browse Talent Directory
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Link2 className="w-3.5 h-3.5" />}
              onClick={() => setIsInviteModalOpen(true)}
            >
              Generate Invite Link
            </Button>
          </div>
        }
      />

      {/* Payment Boundary Clarity Banner */}
      <div className="p-3.5 rounded-2xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start gap-2.5 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
        <ShieldCheck className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#202124] dark:text-[#e8eaed]">Zero Payment Friction for Your Own Reporters:</strong>{' '}
          Your newspaper or YouTube channel can issue official Press ID accreditation and receive unlimited dispatches
          with zero platform payout fees and zero KYC requirement. Payment protection and Razorpay Route auto-split
          apply strictly when a reporter sells a separate exclusive story on the open Marketplace.
        </p>
      </div>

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

      {/* 4-Tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {([
          { id: 'roster', label: `My Newsroom Roster (${tenantAffiliations.length})`, icon: Users },
          { id: 'invites', label: `Invite Links (${tenantInvites.length})`, icon: Link2 },
          { id: 'applications', label: `Incoming Applications (${pendingAppsCount})`, icon: Inbox },
          { id: 'apply', label: `Apply to Media Houses (${openMediaHouses.length})`, icon: Building2 },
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

      {/* TAB 1: My Newsroom Roster */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="w-full sm:w-80">
              <Input
                placeholder="Search accredited reporter, beat, or district..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="w-4 h-4" />}
              />
            </div>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              Quality-Parity monitors each reporter's Org Story Score vs Platform Average.
            </span>
          </div>

          {filteredRoster.length === 0 ? (
            <div className="text-center py-12 px-5 rounded-2xl border border-dashed border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] space-y-3">
              <Users className="w-9 h-9 mx-auto text-[#9aa0a6] stroke-1.5" />
              <p className="text-sm font-medium text-[#202124] dark:text-white">No accredited reporters yet</p>
              <Button size="sm" variant="primary" onClick={() => setIsInviteModalOpen(true)}>
                Generate Invite Link
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredRoster.map((aff) => {
                const prof = reporterEcosystemService.getReporterById(aff.reporterId);
                const parity = reporterEcosystemService.getQualityParityForAffiliation(aff);
                const telHref = sanitizeTelHref(prof?.publicPhone);

                return (
                  <article
                    key={aff.affiliationId}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={
                              prof?.avatarUrl ||
                              'https://ui-avatars.com/api/?name=' + encodeURIComponent(aff.reporterName)
                            }
                            alt={aff.reporterName}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-full object-cover object-top border border-[#e0e3e7] dark:border-[#3c4043] shrink-0"
                          />
                          <div className="min-w-0">
                            <h3
                              onClick={() => navigateTo(`/marketplace/reporter/${aff.reporterId}`)}
                              className="text-sm sm:text-base font-semibold text-[#202124] dark:text-white hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] cursor-pointer truncate"
                            >
                              {aff.reporterName}
                            </h3>
                            <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
                                {aff.employmentType.replace(/_/g, ' ')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{aff.mediaScope}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {aff.arrangementType === 'ACCREDITATION_ID_ONLY'
                                  ? 'Press ID Only'
                                  : aff.arrangementType === 'RETAINER_OFFLINE'
                                  ? 'Offline Retainer'
                                  : 'Open Freelance'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-sm font-bold text-[#137333] dark:text-[#81c995]">
                            {prof?.originalityScore || 92}%
                          </div>
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Originality</div>
                        </div>
                      </div>

                      {/* Beats, Districts & Press ID */}
                      <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] space-y-1 tabular-nums">
                        <div>
                          <span className="font-medium text-[#3c4043] dark:text-[#e8eaed]">Coverage:</span>{' '}
                          {aff.assignedDistricts.join(', ')} ·{' '}
                          <span className="font-medium text-[#3c4043] dark:text-[#e8eaed]">Beats:</span>{' '}
                          {aff.assignedBeats.join(', ')}
                        </div>
                        <div>
                          Press ID: <strong className="text-[#202124] dark:text-[#e8eaed]">{aff.pressCardNumber}</strong>{' '}
                          · {aff.storiesApprovedByOrg}/{aff.storiesSubmittedToOrg} dispatches approved
                        </div>
                      </div>

                      {/* Quality-Parity Anti-Cherry-Picking Indicator */}
                      <div
                        className={`p-3 rounded-xl border text-xs tabular-nums ${
                          parity.status === 'PARITY_HEALTHY'
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300'
                            : parity.status === 'MONITOR'
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300'
                            : 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-300'
                        }`}
                      >
                        <div className="flex items-center justify-between font-semibold">
                          <span>
                            Quality Parity:{' '}
                            {parity.status === 'PARITY_HEALTHY'
                              ? 'Healthy'
                              : parity.status === 'MONITOR'
                              ? 'Monitor'
                              : 'Quality Drop Alert'}
                          </span>
                          <span>
                            Desk Avg {parity.orgAvgScore} vs Platform {parity.platformAvgScore}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-90 mt-0.5">{parity.summary}</p>
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex items-center justify-between gap-2 flex-wrap">
                      {prof?.allowPublicCalls !== false && telHref ? (
                        <a
                          href={telHref}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#137333] dark:text-[#81c995] hover:underline tabular-nums"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{prof?.publicPhone}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">No public phone</span>
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigateTo(`/marketplace/reporter/${aff.reporterId}`)}
                          className="min-h-[34px] px-3 rounded-xl text-xs font-medium bg-[#f1f3f4] dark:bg-[#2f3136] text-[#3c4043] dark:text-[#e8eaed] hover:bg-[#e8eaed] dark:hover:bg-[#3c4043] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Profile</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReleaseReporter(aff.affiliationId, aff.reporterName)}
                          className="min-h-[34px] px-3 rounded-xl text-xs font-medium text-[#c5221f] dark:text-[#f28b82] hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          <span>Release</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Invite Links & Sent Invites */}
      {activeTab === 'invites' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
                Shareable Invite Links &amp; Direct Reporter Invitations
              </h3>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                Send links via WhatsApp or invite verified correspondents directly from the Marketplace Talent Directory.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Link2 className="w-3.5 h-3.5" />}
              onClick={() => setIsInviteModalOpen(true)}
            >
              Create New Invite Link
            </Button>
          </div>

          {tenantInvites.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6] space-y-2 border border-dashed border-[#dadce0] dark:border-[#3c4043] rounded-xl">
              <p>No active invite links created yet for {orgName}.</p>
              <Button size="sm" variant="secondary" onClick={() => setIsInviteModalOpen(true)}>
                Generate First Invite Link
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[#eceff1] dark:divide-[#3c4043]">
              {tenantInvites.map((inv) => (
                <div
                  key={inv.inviteId}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-sm font-semibold text-[#202124] dark:text-white">
                      <span>{inv.targetReporterName ? `Direct Invite: ${inv.targetReporterName}` : 'Open Shareable Link'}</span>
                      <span
                        className={`text-xs font-semibold ${
                          inv.status === 'ACCEPTED'
                            ? 'text-[#137333] dark:text-[#81c995]'
                            : inv.status === 'PENDING'
                            ? 'text-[#1a73e8] dark:text-[#8ab4f8]'
                            : 'text-[#5f6368] dark:text-[#9aa0a6]'
                        }`}
                      >
                        · {inv.status}
                      </span>
                    </div>
                    <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      {inv.employmentType.replace(/_/g, ' ')} · {inv.mediaScope} ·{' '}
                      {inv.arrangementType === 'ACCREDITATION_ID_ONLY'
                        ? 'Press ID Only'
                        : inv.arrangementType.replace(/_/g, ' ')}{' '}
                      · Created {formatDate(inv.createdAt)}
                    </div>
                    <div className="text-[11px] font-mono text-[#5f6368] dark:text-[#9aa0a6] truncate">
                      Token: {inv.token}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {inv.status === 'PENDING' && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={
                            copiedId === inv.inviteId ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )
                          }
                          onClick={() => handleCopyInviteLink(inv.token, inv.inviteId)}
                        >
                          {copiedId === inv.inviteId ? 'Copied' : 'Copy Link'}
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.inviteId)}
                          className="min-h-[34px] px-3 rounded-xl text-xs font-medium text-[#c5221f] dark:text-[#f28b82] hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Incoming Applications */}
      {activeTab === 'applications' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#202124] dark:text-white">
              Incoming Reporter Applications
            </h3>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
              Review originality scores, verified ratings, and coverage districts before accrediting a reporter.
            </p>
          </div>

          {incomingApplications.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              No incoming applications yet.
            </div>
          ) : (
            <div className="divide-y divide-[#eceff1] dark:divide-[#3c4043]">
              {incomingApplications.map((app) => (
                <div
                  key={app.applicationId}
                  className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => navigateTo(`/marketplace/reporter/${app.reporterId}`)}
                        className="text-sm font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer"
                      >
                        {app.reporterName}
                      </button>
                      <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                        · {app.reporterReputationTier} Tier · {app.reporterOriginalityScore}% Originality ·{' '}
                        <span className="inline-flex items-center gap-0.5 font-medium text-[#202124] dark:text-white">
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                          {app.reporterRating.toFixed(1)}
                        </span>
                      </span>
                    </div>
                    <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                      Requested: <strong className="text-[#202124] dark:text-[#e8eaed]">{app.requestedEmploymentType.replace(/_/g, ' ')}</strong> ({app.mediaScope}) · Districts: {app.proposedDistricts.join(', ')} · Beats: {app.proposedBeats.join(', ')}
                    </div>
                    <p className="text-xs text-[#3c4043] dark:text-[#bdc1c6] leading-relaxed">
                      "{app.coverNote}"
                    </p>
                    {app.reporterPhone && (
                      <a
                        href={sanitizeTelHref(app.reporterPhone)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#137333] dark:text-[#81c995] hover:underline tabular-nums"
                      >
                        <Phone className="w-3 h-3" />
                        <span>Call Applicant: {app.reporterPhone}</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {app.status === 'PENDING' ? (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                          onClick={() => handleReviewApplication(app.applicationId, 'APPROVED')}
                        >
                          Approve &amp; Accredit
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleReviewApplication(app.applicationId, 'DECLINED')}
                          className="min-h-[36px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#c5221f] dark:text-[#f28b82] hover:bg-rose-50 dark:hover:bg-rose-950/30 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Decline</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className={`text-xs font-semibold ${
                          app.status === 'APPROVED'
                            ? 'text-[#137333] dark:text-[#81c995]'
                            : 'text-[#c5221f] dark:text-[#f28b82]'
                        }`}
                      >
                        {app.status} {app.reviewedBy ? `by ${app.reviewedBy}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Apply to Media Houses (For Reporters) */}
      {activeTab === 'apply' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {openMediaHouses.map((house) => {
              const existingApp = mySentApplications.find((a) => a.tenantId === house.tenantId);
              return (
                <article
                  key={house.tenantId}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[#202124] dark:text-white">
                          {house.organizationName}
                        </h3>
                        <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">
                          <span className="font-medium text-[#1a73e8] dark:text-[#8ab4f8]">
                            {house.organizationType.replace(/_/g, ' ')}
                          </span>{' '}
                          · {house.state} · {house.languages.join(', ')}
                        </div>
                      </div>
                      {house.verified && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#137333] dark:text-[#81c995] shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
                      {house.description}
                    </p>

                    <div className="text-xs text-[#3c4043] dark:text-[#bdc1c6] space-y-1 pt-1">
                      <div>
                        <strong className="font-medium">Districts:</strong> {house.districtsCovered.join(', ')}
                      </div>
                      <div>
                        <strong className="font-medium">Arrangement:</strong> {house.arrangementSummary}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#eceff1] dark:border-[#3c4043] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                      Open: {house.openRoles.map((r) => r.replace(/_/g, ' ')).join(', ')}
                    </span>
                    {existingApp ? (
                      <span className="text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                        Applied ({existingApp.status})
                      </span>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<Send className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setSelectedHouse(house);
                          setApplyRole(house.openRoles[0] || 'ACCREDITED_CORRESPONDENT');
                          setApplyScope(
                            house.organizationType === 'NEWSPAPER'
                              ? 'PRINT'
                              : house.organizationType === 'YOUTUBE_CHANNEL'
                              ? 'YOUTUBE'
                              : 'BOTH'
                          );
                        }}
                      >
                        Apply Now
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Generate Invite Link Modal */}
      {currentTenant && user && (
        <InviteReporterModal
          isOpen={isInviteModalOpen}
          onClose={() => setIsInviteModalOpen(false)}
          tenantId={tenantId}
          organizationName={orgName}
          invitedByUserId={user.uid}
          invitedByName={user.displayName || 'Managing Editor'}
          onInviteCreated={() => {
            setRefreshTick((t) => t + 1);
          }}
        />
      )}

      {/* Apply to Media House Modal */}
      <Modal
        isOpen={Boolean(selectedHouse)}
        onClose={() => setSelectedHouse(null)}
        title={selectedHouse ? `Apply to ${selectedHouse.organizationName}` : 'Apply to Media House'}
        subtitle="Staff Reporters hold an exclusive 1-organization lock; Freelancers & Accredited Correspondents may work with multiple houses."
        maxWidth="md"
      >
        <form onSubmit={handleSubmitApplication} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
                Role Requested
              </label>
              <select
                value={applyRole}
                onChange={(e) => setApplyRole(e.target.value as AffiliationEmploymentType)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed]"
              >
                <option value="ACCREDITED_CORRESPONDENT">Accredited Correspondent</option>
                <option value="STRINGER">District Stringer</option>
                <option value="FREELANCE">Freelance Contributor</option>
                <option value="STAFF">Staff Reporter (1-Org Exclusive)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
                Media Format
              </label>
              <select
                value={applyScope}
                onChange={(e) => setApplyScope(e.target.value as ReporterMediaFormat)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed]"
              >
                <option value="PRINT">Print Stories &amp; Photos</option>
                <option value="YOUTUBE">YouTube Video Dispatches</option>
                <option value="BOTH">Both Print &amp; YouTube</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Your Coverage Districts"
              value={applyDistricts}
              onChange={(e) => setApplyDistricts(e.target.value)}
            />
            <Input
              label="Your Beats"
              value={applyBeats}
              onChange={(e) => setApplyBeats(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
              Brief Introduction Note *
            </label>
            <textarea
              rows={3}
              required
              value={applyCoverNote}
              onChange={(e) => setApplyCoverNote(e.target.value)}
              placeholder="Share your district reach, camera/video capabilities, and reporting background..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>

          <div className="pt-2 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedHouse(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Submit Application
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
