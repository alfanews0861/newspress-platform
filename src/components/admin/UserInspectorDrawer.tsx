/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * User 360° Inspector Drawer
 * Displays complete account status, plan & wallet breakdown, generated videos & failures,
 * newspaper print editions & failures, activity recency, and direct admin controls.
 */

import React from 'react';
import {
  X,
  CreditCard,
  Gift,
  UserCheck,
  UserX,
  Trash2,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Video,
  FileText,
  Ticket,
  Settings,
} from 'lucide-react';
import type { AdminFailureRecord, AdminUserSummary } from '../../services/adminPanelService';

interface UserInspectorDrawerProps {
  user: AdminUserSummary | null;
  onClose: () => void;
  onOpenPlanModal: (u: AdminUserSummary) => void;
  onOpenCreditModal: (u: AdminUserSummary, prefill?: { disputeRef?: string; reason?: string }) => void;
  onOpenCouponModal?: (u: AdminUserSummary) => void;
  onOpenSettingsModal?: (u: AdminUserSummary) => void;
  onOpenStatusModal: (u: AdminUserSummary, action: 'suspend' | 'activate' | 'delete') => void;
  onResolveFailure: (failure: AdminFailureRecord) => Promise<void>;
}

const fmtDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const UserInspectorDrawer: React.FC<UserInspectorDrawerProps> = ({
  user,
  onClose,
  onOpenPlanModal,
  onOpenCreditModal,
  onOpenCouponModal,
  onOpenSettingsModal,
  onOpenStatusModal,
  onResolveFailure,
}) => {
  if (!user) return null;

  const statusDotClass =
    user.accountStatus === 'active'
      ? 'bg-[#137333]'
      : user.accountStatus === 'suspended'
      ? 'bg-[#d97706]'
      : 'bg-[#d93025]';

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/40 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-[#202124] border-l border-[#e0e3e7] dark:border-[#3c4043] h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
              <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa] truncate">
                {user.displayName}
              </h2>
              {user.isAdminAccount && (
                <span className="text-[11px] font-semibold text-[#1a73e8] dark:text-[#8ab4f8]">
                  · Platform Admin
                </span>
              )}
            </div>
            <div className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 truncate font-mono">
              {user.email || 'No email'} · {user.uid}
            </div>
            <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-1">
              Org: <strong className="text-[#202124] dark:text-[#e8eaed]">{user.organizationName}</strong> · Tenant:{' '}
              <span className="font-mono">{user.tenantId}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer shrink-0"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        {!user.isAdminAccount && (
          <div className="px-6 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenPlanModal(user)}
              className="h-8 px-3 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Upgrade / Change Plan</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCreditModal(user)}
              className="h-8 px-3 rounded-lg bg-[#137333] hover:bg-[#0d5926] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Gift className="w-3.5 h-3.5" />
              <span>Add Credits / Dispute</span>
            </button>
            {onOpenCouponModal && (
              <button
                type="button"
                onClick={() => onOpenCouponModal(user)}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#e8f0fe] dark:hover:bg-[#1e293b] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Ticket className="w-3.5 h-3.5" />
                <span>Issue Coupon</span>
              </button>
            )}
            {onOpenSettingsModal && (
              <button
                type="button"
                onClick={() => onOpenSettingsModal(user)}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Edit Settings</span>
              </button>
            )}
            {user.accountStatus === 'active' ? (
              <button
                type="button"
                onClick={() => onOpenStatusModal(user, 'suspend')}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-[#d97706] dark:text-[#fbbf24] hover:bg-[#fef3c7] dark:hover:bg-[#3a2a12] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Suspend</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenStatusModal(user, 'activate')}
                className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-[#137333] dark:text-[#81c995] hover:bg-[#e6f4ea] dark:hover:bg-[#1e3a28] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Activate</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenStatusModal(user, 'delete')}
              className="h-8 px-3 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-[#d93025] dark:text-[#f28b82] hover:bg-[#fce8e6] dark:hover:bg-[#3c1816] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {user.accountStatus !== 'active' && user.accountStatusReason && (
            <div className="p-3 rounded-lg border border-[#f5c2c7] dark:border-[#692320] bg-[#fce8e6] dark:bg-[#3c1816] text-[#d93025] dark:text-[#f28b82]">
              <strong className="uppercase">{user.accountStatus}</strong>: {user.accountStatusReason}
            </div>
          )}

          {/* Plan & Commercial Summary */}
          <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] font-semibold text-[#202124] dark:text-[#f8f9fa]">
              Subscription, Wallet & Activity
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 p-4">
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Current Plan</div>
                <div className="font-semibold text-[#202124] dark:text-[#f8f9fa] mt-0.5">{user.planName}</div>
                <div className="text-[11px] text-[#5f6368] font-mono">
                  {user.planStatus} · {user.billingInterval}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Valid Until</div>
                <div className="font-semibold font-mono text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                  {fmtDate(user.currentPeriodEnd)}
                </div>
                <div className="text-[11px] text-[#5f6368]">Source: {user.planSource}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Last Active</div>
                <div className="font-semibold font-mono text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                  {fmtDate(user.lastActivityAt)}
                </div>
                <div className="text-[11px] text-[#5f6368]">
                  {user.daysSinceActive !== null ? `${user.daysSinceActive}d ago` : 'No activity'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Wallet Balance</div>
                <div className="font-semibold font-mono tabular-nums text-[#137333] dark:text-[#81c995] mt-0.5">
                  ₹{user.walletBalanceInr.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#5f6368] font-mono">
                  Manual Credited: ₹{user.manualCreditsInr.toLocaleString('en-IN')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Gateway Revenue Paid</div>
                <div className="font-semibold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                  ₹{user.amountPaidInr.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#5f6368] font-mono">{user.paymentCount} tx</div>
              </div>
              <div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Bonus Credits</div>
                <div className="font-semibold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                  +{user.bonusVideos} vid · +{user.bonusEditions} ed
                </div>
                <div className="text-[11px] text-[#5f6368] font-mono">+{user.bonusDeskOps} ops</div>
              </div>
            </div>
            {(user.planReason || user.grantedBy) && (
              <div className="px-4 py-2 border-t border-[#e0e3e7] dark:border-[#3c4043] text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                Note: {user.planReason || '—'} {user.grantedBy ? `(by ${user.grantedBy})` : ''}
              </div>
            )}
          </div>

          {/* Usage Counters Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Broadcast Videos</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                {user.videosCreatedCount}{' '}
                <span className="text-xs font-normal text-[#5f6368]">
                  / {user.videosLimit === -1 ? '∞' : user.videosLimit}
                </span>
              </div>
              <div className="text-[11px] text-[#d93025] dark:text-[#f28b82] font-mono mt-0.5">
                {user.videosFailedCount} failed
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Paper Editions</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                {user.editionsCreatedCount}{' '}
                <span className="text-xs font-normal text-[#5f6368]">
                  / {user.editionsLimit === -1 ? '∞' : user.editionsLimit}
                </span>
              </div>
              <div className="text-[11px] text-[#d93025] dark:text-[#f28b82] font-mono mt-0.5">
                {user.editionsFailedCount} failed
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-[#e0e3e7] dark:border-[#3c4043]">
              <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">Editorial Ops</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#202124] dark:text-[#f8f9fa] mt-0.5">
                {user.deskOpsUsed}{' '}
                <span className="text-xs font-normal text-[#5f6368]">
                  / {user.deskOpsLimit === -1 ? '∞' : user.deskOpsLimit}
                </span>
              </div>
              <div className="text-[11px] text-[#5f6368] font-mono mt-0.5">
                {user.openSupportCasesCount} open tickets
              </div>
            </div>
          </div>

          {/* User Failures & Compensations */}
          <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
              <span className="font-semibold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#d93025]" />
                Failures & Error Diagnostics ({user.failures.length})
              </span>
            </div>
            {user.failures.length === 0 ? (
              <div className="p-4 text-[#5f6368] dark:text-[#9aa0a6]">
                No video, edition, or payment failures recorded for this account.
              </div>
            ) : (
              <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] max-h-60 overflow-y-auto">
                {user.failures.map((f) => (
                  <div key={f.failureId} className="p-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                        {f.category} · {f.title || f.operation}
                      </div>
                      <div className="text-[#d93025] dark:text-[#f28b82] break-words">
                        {f.errorMessage}
                      </div>
                      <div className="text-[11px] text-[#5f6368] font-mono">
                        {fmtDate(f.createdAt)} · {f.resolved ? `Resolved by ${f.resolvedBy}` : 'Unresolved'}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenCreditModal(user, {
                            disputeRef: f.entityId || f.failureId,
                            reason: `Compensation for ${f.category} failure: ${f.title || f.operation}`,
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-[#e6f4ea] dark:bg-[#1e3a28] text-[#137333] dark:text-[#81c995] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        + Credit
                      </button>
                      {!f.resolved && f.source === 'server' && (
                        <button
                          type="button"
                          onClick={() => onResolveFailure(f)}
                          className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[#202124] dark:text-[#f8f9fa] font-medium cursor-pointer whitespace-nowrap"
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Videos List */}
          <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] font-semibold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-[#1a73e8]" />
              Broadcast Videos ({user.videoItems.length})
            </div>
            {user.videoItems.length === 0 ? (
              <div className="p-4 text-[#5f6368] dark:text-[#9aa0a6]">No broadcast videos found.</div>
            ) : (
              <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] max-h-56 overflow-y-auto">
                {user.videoItems.slice(0, 25).map((v) => (
                  <div key={`${v.source}_${v.id}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#202124] dark:text-[#f8f9fa] truncate">{v.title}</div>
                      <div className="text-[11px] text-[#5f6368] font-mono">
                        {v.status} · {fmtDate(v.timestamp)}
                        {v.error ? ` · ${v.error}` : ''}
                      </div>
                    </div>
                    {v.youtubeUrl && (
                      <a
                        href={v.youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1a73e8] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Watch</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Paper Editions List */}
          <div className="border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f8fafd] dark:bg-[#1a1c1e] border-b border-[#e0e3e7] dark:border-[#3c4043] font-semibold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#1a73e8]" />
              Print Newspaper Editions ({user.editionItems.length})
            </div>
            {user.editionItems.length === 0 ? (
              <div className="p-4 text-[#5f6368] dark:text-[#9aa0a6]">No newspaper editions found.</div>
            ) : (
              <div className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] max-h-56 overflow-y-auto">
                {user.editionItems.slice(0, 25).map((ed) => (
                  <div key={ed.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-[#202124] dark:text-[#f8f9fa] truncate">{ed.title}</div>
                      <div className="text-[11px] text-[#5f6368] font-mono">
                        {ed.status} {ed.pageCount ? `· ${ed.pageCount} pages` : ''} · {ed.dateKey || fmtDate(ed.timestamp)}
                      </div>
                    </div>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#137333] shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
