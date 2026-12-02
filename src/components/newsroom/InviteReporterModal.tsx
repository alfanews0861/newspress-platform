/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * InviteReporterModal
 * Supports both:
 *  1) Direct invitation to a specific reporter from the Marketplace Talent Directory
 *  2) Open shareable Invite Link generation (copy URL / WhatsApp share) for Newspapers, YouTube Channels & Hybrid Media Houses
 */

import React, { useState, useEffect } from 'react';
import {
  Link2,
  Copy,
  Check,
  UserPlus,
  ShieldCheck,
  Share2,
  Building2,
  Tv,
  Newspaper,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import {
  ReporterProfile,
  ReporterOrgInvite,
  AffiliationEmploymentType,
  NewsroomArrangementType,
  ReporterMediaFormat,
  MediaOrganizationType,
} from '../../types/reporter';
import { reporterEcosystemService } from '../../services/reporterEcosystemService';

interface InviteReporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  organizationName: string;
  invitedByUserId: string;
  invitedByName: string;
  targetReporter?: ReporterProfile | null;
  onInviteCreated?: (invite: ReporterOrgInvite) => void;
}

export const InviteReporterModal: React.FC<InviteReporterModalProps> = ({
  isOpen,
  onClose,
  tenantId,
  organizationName,
  invitedByUserId,
  invitedByName,
  targetReporter,
  onInviteCreated,
}) => {
  const [organizationType, setOrganizationType] = useState<MediaOrganizationType>('HYBRID');
  const [employmentType, setEmploymentType] = useState<AffiliationEmploymentType>(
    targetReporter?.exclusiveStaffTenantId ? 'FREELANCE' : 'ACCREDITED_CORRESPONDENT'
  );
  const [arrangementType, setArrangementType] = useState<NewsroomArrangementType>('ACCREDITATION_ID_ONLY');
  const [mediaScope, setMediaScope] = useState<ReporterMediaFormat>('BOTH');
  const [beatsInput, setBeatsInput] = useState(
    targetReporter?.beats?.slice(0, 3).join(', ') || 'District Desk, Civic Affairs'
  );
  const [districtsInput, setDistrictsInput] = useState(
    targetReporter?.districts?.slice(0, 3).join(', ') || 'Regional Desk'
  );
  const [message, setMessage] = useState('');
  const [createdInvite, setCreatedInvite] = useState<ReporterOrgInvite | null>(null);
  const [copiedKey, setCopiedKey] = useState<'link' | 'whatsapp' | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCreatedInvite(null);
      setCopiedKey(null);
      setEmploymentType(
        targetReporter?.exclusiveStaffTenantId ? 'FREELANCE' : 'ACCREDITED_CORRESPONDENT'
      );
      setBeatsInput(targetReporter?.beats?.slice(0, 3).join(', ') || 'District Desk, Civic Affairs');
      setDistrictsInput(targetReporter?.districts?.slice(0, 3).join(', ') || 'Regional Desk');
      setMessage(
        targetReporter
          ? `We reviewed your NewsPress portfolio and would like to invite you to file dispatches for ${organizationName}.`
          : ''
      );
    }
  }, [isOpen, targetReporter, organizationName]);

  const inviteUrl = createdInvite
    ? `${typeof window !== 'undefined' ? window.location.origin : 'https://newspress.in'}/invite?token=${encodeURIComponent(createdInvite.token)}`
    : '';

  const whatsappShareText = createdInvite
    ? `You are invited to join ${organizationName} as ${createdInvite.employmentType.replace(/_/g, ' ')} (${createdInvite.mediaScope}) on NewsPress. Accept your official press accreditation link: ${inviteUrl}`
    : '';

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    const beats = beatsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const districts = districtsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const invite = reporterEcosystemService.createOrgInvite({
      tenantId,
      organizationName,
      organizationType,
      targetReporterId: targetReporter?.reporterId,
      targetReporterName: targetReporter?.byline,
      employmentType,
      arrangementType,
      mediaScope,
      beats,
      districts,
      message: message.trim() || undefined,
      invitedByUserId,
      invitedByName,
    });

    setCreatedInvite(invite);
    if (onInviteCreated) onInviteCreated(invite);
  };

  const handleCopy = async (text: string, key: 'link' | 'whatsapp') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // Fallback ignored in sandboxed iframes
    }
  };

  const staffLockedElsewhere = Boolean(
    targetReporter?.exclusiveStaffTenantId && targetReporter.exclusiveStaffTenantId !== tenantId
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={targetReporter ? `Invite ${targetReporter.byline}` : 'Generate Reporter Invite Link'}
      subtitle={
        targetReporter
          ? `Send an official newsroom accreditation invite from ${organizationName}`
          : `Create a shareable onboarding link for ${organizationName} (Print, YouTube, or Hybrid)`
      }
      maxWidth="lg"
    >
      {createdInvite ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {targetReporter
                  ? `Direct Invitation Created for ${targetReporter.byline}`
                  : 'Shareable Reporter Invite Link Ready'}
              </span>
            </div>
            <p className="text-xs text-emerald-700/90 dark:text-emerald-300/90 leading-relaxed">
              Share this link via WhatsApp, SMS, or email. When the reporter opens it, they can join{' '}
              <strong>{organizationName}</strong> immediately without any payment KYC barrier.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6] block">
              Direct Accreditation Link
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] text-[#202124] dark:text-[#e8eaed] font-mono"
              />
              <Button
                variant="primary"
                size="sm"
                leftIcon={copiedKey === 'link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                onClick={() => handleCopy(inviteUrl, 'link')}
              >
                {copiedKey === 'link' ? 'Copied' : 'Copy Link'}
              </Button>
            </div>
            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] flex items-center gap-2 flex-wrap pt-1 tabular-nums">
              <span>Role: {createdInvite.employmentType.replace(/_/g, ' ')}</span>
              <span aria-hidden="true">·</span>
              <span>Scope: {createdInvite.mediaScope}</span>
              <span aria-hidden="true">·</span>
              <span>Expires in 14 days</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5f6368] dark:text-[#9aa0a6]">
                WhatsApp / SMS Share Message
              </span>
              <button
                type="button"
                onClick={() => handleCopy(whatsappShareText, 'whatsapp')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                {copiedKey === 'whatsapp' ? 'Message Copied' : 'Copy Message'}
              </button>
            </div>
            <p className="text-xs text-[#3c4043] dark:text-[#bdc1c6] leading-relaxed">
              {whatsappShareText}
            </p>
          </div>

          <div className="pt-2 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-2">
            <Button variant="primary" size="sm" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleGenerate} className="space-y-4">
          {targetReporter && (
            <div className="p-3.5 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#202124] dark:text-white truncate">
                  {targetReporter.byline}
                </div>
                <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 tabular-nums">
                  {targetReporter.reputationTier || 'BRONZE'} Tier · {targetReporter.originalityScore}% Originality ·{' '}
                  {targetReporter.state || 'Pan-India'}
                </div>
              </div>
              {staffLockedElsewhere && (
                <span className="text-[11px] font-medium text-[#b06000] dark:text-[#fdd663] shrink-0">
                  Staff at another house · Invite as Freelance/Stringer
                </span>
              )}
            </div>
          )}

          {/* Organization Channel Type */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
              Your Media House Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'NEWSPAPER', label: 'Newspaper', icon: Newspaper },
                { id: 'YOUTUBE_CHANNEL', label: 'YouTube Channel', icon: Tv },
                { id: 'HYBRID', label: 'Print + YouTube', icon: Building2 },
              ] as const).map((opt) => {
                const Icon = opt.icon;
                const active = organizationType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setOrganizationType(opt.id);
                      if (opt.id === 'NEWSPAPER') setMediaScope('PRINT');
                      if (opt.id === 'YOUTUBE_CHANNEL') setMediaScope('YOUTUBE');
                      if (opt.id === 'HYBRID') setMediaScope('BOTH');
                    }}
                    className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1a73e8] bg-[#e8f0fe] text-[#1a73e8] dark:bg-[#173054] dark:text-[#8ab4f8]'
                        : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#3c4043] dark:text-[#bdc1c6] hover:bg-[#f8f9fa] dark:hover:bg-[#2f3136]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
                Affiliation Role
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value as AffiliationEmploymentType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
              >
                <option value="ACCREDITED_CORRESPONDENT">Accredited Correspondent (Multi-Org Allowed)</option>
                <option value="STRINGER">District Stringer (Multi-Org Allowed)</option>
                <option value="FREELANCE">Freelance Contributor (Multi-Org Allowed)</option>
                <option value="STAFF" disabled={staffLockedElsewhere}>
                  Staff Reporter (1-Organization Exclusive Lock)
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
                Newsroom Arrangement
              </label>
              <select
                value={arrangementType}
                onChange={(e) => setArrangementType(e.target.value as NewsroomArrangementType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-xs font-medium text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
              >
                <option value="ACCREDITATION_ID_ONLY">Press ID / Accreditation Only (No Per-Story Pay)</option>
                <option value="RETAINER_OFFLINE">Direct Retainer / Salary (Settled Offline)</option>
                <option value="FREELANCE_OPEN">Open Freelance Contributor</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Assigned Beats (comma separated)"
              placeholder="e.g. Civic Affairs, Agriculture, Crime"
              value={beatsInput}
              onChange={(e) => setBeatsInput(e.target.value)}
            />
            <Input
              label="Coverage Districts / Mandals"
              placeholder="e.g. Pune, Satara, Regional"
              value={districtsInput}
              onChange={(e) => setDistrictsInput(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#3c4043] dark:text-[#e8eaed]">
              Personal Note (optional)
            </label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Share desk timing, edition focus, or video byte requirements..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1b1c1f] text-[#202124] dark:text-[#e8eaed] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>

          {/* Transparent Payment Boundary Note */}
          <div className="p-3 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start gap-2.5 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            <ShieldCheck className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-[#202124] dark:text-[#e8eaed]">Direct Newsroom Policy:</strong>{' '}
              Dispatches filed directly to your newsroom carry zero platform payment fees and require no bank KYC.
              Duplicate story locks automatically ensure stories filed to your desk cannot be resold on the Marketplace.
            </p>
          </div>

          <div className="pt-2 border-t border-[#eceff1] dark:border-[#3c4043] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              leftIcon={targetReporter ? <UserPlus className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
            >
              {targetReporter ? 'Send Direct Invite' : 'Create Shareable Link'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
