/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * ReporterInvitationPage
 * Accepts organization invite tokens from Print Newspapers, YouTube Channels,
 * and Hybrid Media Houses (with Staff 1-Org Exclusive Lock enforcement)
 * while maintaining backward compatibility with legacy invite tokens.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Mail, CheckCircle2, AlertTriangle, Building2, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { ReporterInvitationService } from '../../services/reporterInvitationService';
import { reporterEcosystemService } from '../../services/reporterEcosystemService';
import { useAuth } from '../../hooks/useAuth';
import { navigateTo } from '../../utils/navigation';

export const ReporterInvitationPage: React.FC = () => {
  const { user } = useAuth();
  const [rawToken, setRawToken] = useState('');
  const [reporterNameInput, setReporterNameInput] = useState(user?.displayName || '');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [acceptedOrgName, setAcceptedOrgName] = useState<string | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const tokenFromUrl = urlParams.get('token');
    if (tokenFromUrl) {
      setRawToken(tokenFromUrl);
    }
  }, []);

  const previewInvite = useMemo(() => {
    if (!rawToken.trim()) return undefined;
    return reporterEcosystemService.getInviteByToken(rawToken.trim());
  }, [rawToken]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    const token = rawToken.trim();
    if (!token) {
      setStatusMsg({ type: 'error', text: 'Please paste a valid invitation token.' });
      return;
    }

    try {
      // 1. Try modern Reporter Ecosystem Invite first
      const ecoInvite = reporterEcosystemService.getInviteByToken(token);
      if (ecoInvite) {
        const profile = reporterEcosystemService.getOrCreateProfileForUser({
          userId: user?.uid || `user_invited_${Date.now()}`,
          displayName: reporterNameInput.trim() || user?.displayName || 'Accredited Reporter',
          email: user?.email,
          tenantId: ecoInvite.tenantId,
        });

        const { affiliation } = reporterEcosystemService.acceptInvite({
          tokenOrInviteId: token,
          reporterId: profile.reporterId,
        });

        setAcceptedOrgName(affiliation.organizationName);
        setStatusMsg({
          type: 'success',
          text: `Welcome to ${affiliation.organizationName}! Your official Press ID (${affiliation.pressCardNumber}) is now active.`,
        });
        return;
      }

      // 2. Fallback to legacy ReporterInvitationService
      await ReporterInvitationService.acceptInvitation({
        rawToken: token,
        userId: user?.uid || `user_invited_${Date.now()}`,
        personId: `person_${Date.now()}`,
        displayName: reporterNameInput.trim() || user?.displayName || 'Invited Journalist',
      });

      setStatusMsg({
        type: 'success',
        text: 'Invitation accepted successfully! You are now accredited to this news organization.',
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'Failed to accept invitation token.',
      });
    }
  };

  return (
    <div className="max-w-xl mx-auto py-10 px-4 space-y-5">
      <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#e8f0fe] dark:bg-[#173054] border border-[#dadce0] dark:border-[#3c4043] flex items-center justify-center text-[#1a73e8] dark:text-[#8ab4f8]">
            <Mail className="w-7 h-7" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#202124] dark:text-white">
            Newsroom Accreditation Invitation
          </h2>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            Join a Newspaper, YouTube News Channel, or Hybrid Media House with zero payment KYC required.
          </p>
        </div>

        {/* Live Invite Preview when Token Matches */}
        {previewInvite && (
          <div className="p-4 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#202124] dark:text-white text-sm">
              <Building2 className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
              <span>{previewInvite.organizationName}</span>
            </div>
            <div className="text-[#5f6368] dark:text-[#9aa0a6] flex flex-wrap gap-x-2 gap-y-1">
              <span>Role: <strong className="text-[#202124] dark:text-[#e8eaed]">{previewInvite.employmentType.replace(/_/g, ' ')}</strong></span>
              <span>·</span>
              <span>Format: <strong className="text-[#202124] dark:text-[#e8eaed]">{previewInvite.mediaScope}</strong></span>
              <span>·</span>
              <span>
                Arrangement:{' '}
                <strong className="text-[#202124] dark:text-[#e8eaed]">
                  {previewInvite.arrangementType === 'ACCREDITATION_ID_ONLY'
                    ? 'Press ID / Accreditation Only'
                    : previewInvite.arrangementType.replace(/_/g, ' ')}
                </strong>
              </span>
            </div>
            <div className="text-[#5f6368] dark:text-[#9aa0a6]">
              Beats: {previewInvite.beats.join(', ')} · Districts: {previewInvite.districts.join(', ')}
            </div>
            {previewInvite.message && (
              <p className="text-[#3c4043] dark:text-[#bdc1c6] italic pt-1 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                "{previewInvite.message}"
              </p>
            )}
          </div>
        )}

        {statusMsg && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              statusMsg.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
            }`}
          >
            {statusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-2">
              <p className="font-medium">{statusMsg.text}</p>
              {statusMsg.type === 'success' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Button size="sm" variant="primary" onClick={() => navigateTo('/newsroom/reporter-profile')}>
                    View My Press Card &amp; Profile
                  </Button>
                  {acceptedOrgName && (
                    <Button size="sm" variant="secondary" onClick={() => navigateTo('/marketplace/my-listings')}>
                      Sell Independent Exclusive
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleAccept} className="space-y-4">
          <Input
            label="Invitation Token *"
            required
            placeholder="Paste your invitation token (e.g. np_inv_...)"
            value={rawToken}
            onChange={(e) => setRawToken(e.target.value)}
          />

          {!user && (
            <Input
              label="Your Full Name / Byline *"
              required
              placeholder="e.g. Rohan Deshmukh"
              value={reporterNameInput}
              onChange={(e) => setReporterNameInput(e.target.value)}
            />
          )}

          <div className="p-3 rounded-xl bg-[#f8f9fa] dark:bg-[#1b1c1f] border border-[#e0e3e7] dark:border-[#3c4043] flex items-start gap-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
            <ShieldCheck className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0 mt-0.5" />
            <span>
              You can file unlimited dispatches directly to this organization with no KYC. You also retain the right to
              list separate original exclusives independently on the News Marketplace (duplicate story locks apply).
            </span>
          </div>

          <Button type="submit" variant="primary" className="w-full">
            Accept Invitation &amp; Activate Press Accreditation
          </Button>
        </form>
      </div>
    </div>
  );
};
