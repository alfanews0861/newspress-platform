/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Platform Admin Action Modals:
 * - PlanUpgradeModal (manual plan override / upgrade / extension)
 * - ManualCreditModal (dispute resolution & manual wallet/quota credits without online payment)
 * - AccountStatusModal (suspend, activate/restore, delete/purge confirmation)
 */

import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, CreditCard, Gift, CheckCircle2 } from 'lucide-react';
import type { AdminUserSummary } from '../../services/adminPanelService';
import type { BillingInterval, PublishingPlanId } from '../../types/billing';

interface BaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: AdminUserSummary | null;
}

export interface PlanUpgradeModalProps extends BaseModalProps {
  onSubmit: (payload: {
    uid: string;
    email: string;
    tenantId: string;
    planId: PublishingPlanId;
    billingInterval: BillingInterval;
    status: 'ACTIVE' | 'TRIALING' | 'CANCELLED' | 'SUSPENDED';
    durationDays: number;
    walletBalanceInr?: number;
    resetUsage: boolean;
    reason: string;
  }) => Promise<void>;
}

const PLAN_OPTIONS: Array<{ id: PublishingPlanId; label: string; summary: string }> = [
  { id: 'BASIC', label: 'Free Trial (BASIC)', summary: '2 editions · 2 videos · 20 ops' },
  { id: 'PAY_AS_YOU_GO', label: 'Pay As You Go', summary: 'Wallet metered (₹79/ed · ₹39/video)' },
  { id: 'STANDARD', label: 'Newsroom Pro (₹2,999/mo)', summary: '30 editions · 20 videos · 250 ops' },
  { id: 'BROADCAST_PRO', label: 'Broadcast Pro (₹5,999/mo)', summary: '60 editions · 50 videos · 500 ops' },
  { id: 'PREMIUM', label: 'Media House Max (₹11,999/mo)', summary: 'Unlimited editions · 150 videos · 1,200 ops' },
];

export const PlanUpgradeModal: React.FC<PlanUpgradeModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  onSubmit,
}) => {
  const [planId, setPlanId] = useState<PublishingPlanId>('STANDARD');
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('MONTHLY');
  const [status, setStatus] = useState<'ACTIVE' | 'TRIALING' | 'CANCELLED' | 'SUSPENDED'>('ACTIVE');
  const [durationDays, setDurationDays] = useState<number>(30);
  const [walletBalanceInput, setWalletBalanceInput] = useState<string>('');
  const [resetUsage, setResetUsage] = useState<boolean>(false);
  const [reason, setReason] = useState<string>('Manual commercial plan upgrade by Platform Admin');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && targetUser) {
      setPlanId(targetUser.planId === 'BASIC' ? 'STANDARD' : targetUser.planId);
      setBillingInterval(targetUser.billingInterval || 'MONTHLY');
      setStatus(targetUser.planId === 'BASIC' ? 'ACTIVE' : (targetUser.planStatus === 'EXPIRED' ? 'ACTIVE' : targetUser.planStatus === 'UNPAID' ? 'ACTIVE' : targetUser.planStatus));
      setDurationDays(targetUser.billingInterval === 'ANNUAL' ? 365 : 30);
      setWalletBalanceInput(String(targetUser.walletBalanceInr ?? 0));
      setResetUsage(false);
      setReason('Manual commercial plan upgrade by Platform Admin');
      setError(null);
    }
  }, [isOpen, targetUser]);

  if (!isOpen || !targetUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Audit reason is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const parsedWallet =
        walletBalanceInput.trim() !== '' ? Math.max(0, Number(walletBalanceInput) || 0) : undefined;
      await onSubmit({
        uid: targetUser.uid,
        email: targetUser.email,
        tenantId: targetUser.tenantId,
        planId,
        billingInterval,
        status,
        durationDays: Math.max(1, Number(durationDays) || 30),
        walletBalanceInr: parsedWallet,
        resetUsage,
        reason: reason.trim(),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update plan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <CreditCard className="w-4 h-4 text-[#1a73e8] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] truncate">
                Manual Plan Override & Upgrade
              </h3>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] truncate">
                {targetUser.displayName} ({targetUser.email || targetUser.uid})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-[#fce8e6] dark:bg-[#3c1816] text-[#d93025] dark:text-[#f28b82] font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
              Target Subscription Plan
            </label>
            <select
              value={planId}
              onChange={(e) => {
                const next = e.target.value as PublishingPlanId;
                setPlanId(next);
                if (next === 'BASIC') setStatus('TRIALING');
                else if (status === 'TRIALING') setStatus('ACTIVE');
              }}
              className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-medium text-[#202124] dark:text-[#f8f9fa]"
            >
              {PLAN_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.summary}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="TRIALING">TRIALING</option>
                <option value="SUSPENDED">SUSPENDED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
                Interval
              </label>
              <select
                value={billingInterval}
                onChange={(e) => {
                  const val = e.target.value as BillingInterval;
                  setBillingInterval(val);
                  if (val === 'ANNUAL' && durationDays < 360) setDurationDays(365);
                  if (val === 'MONTHLY' && durationDays >= 360) setDurationDays(30);
                }}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="MONTHLY">MONTHLY</option>
                <option value="ANNUAL">ANNUAL</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
                Validity (Days)
              </label>
              <input
                type="number"
                min={1}
                max={1825}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value) || 30)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: '7d Trial Ext', days: 7 },
              { label: '14d Trial Ext', days: 14 },
              { label: '30d Monthly', days: 30 },
              { label: '90d Quarter', days: 90 },
              { label: '365d Annual', days: 365 },
            ].map((preset) => (
              <button
                key={preset.days}
                type="button"
                onClick={() => {
                  setDurationDays(preset.days);
                  if (preset.days >= 360) setBillingInterval('ANNUAL');
                  else setBillingInterval('MONTHLY');
                }}
                className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-medium text-[#5f6368] dark:text-[#e8eaed] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
              Set Wallet Balance INR (Optional Override)
            </label>
            <input
              type="number"
              min={0}
              value={walletBalanceInput}
              onChange={(e) => setWalletBalanceInput(e.target.value)}
              placeholder="Leave unchanged or set exact wallet balance"
              className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#202124] dark:text-[#f8f9fa] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={resetUsage}
              onChange={(e) => setResetUsage(e.target.checked)}
              className="rounded border-[#dadce0]"
            />
            <span>Reset current cycle usage counters (Editions, Videos, Editorial Ops back to 0)</span>
          </label>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
              Audit Reason (Required)
            </label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Offline NEFT settlement #9482 / Enterprise upgrade"
              className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs text-[#202124] dark:text-[#f8f9fa]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Applying...' : 'Apply Plan Change'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface ManualCreditModalProps extends BaseModalProps {
  initialDisputeRef?: string;
  initialReason?: string;
  onSubmit: (payload: {
    uid: string;
    email: string;
    tenantId: string;
    walletDeltaInr: number;
    bonusEditionsDelta: number;
    bonusVideosDelta: number;
    bonusDeskOpsDelta: number;
    disputeRef?: string;
    reason: string;
  }) => Promise<void>;
}

export const ManualCreditModal: React.FC<ManualCreditModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  initialDisputeRef,
  initialReason,
  onSubmit,
}) => {
  const [walletDeltaInr, setWalletDeltaInr] = useState<number>(0);
  const [bonusEditionsDelta, setBonusEditionsDelta] = useState<number>(0);
  const [bonusVideosDelta, setBonusVideosDelta] = useState<number>(0);
  const [bonusDeskOpsDelta, setBonusDeskOpsDelta] = useState<number>(0);
  const [disputeRef, setDisputeRef] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && targetUser) {
      setWalletDeltaInr(0);
      setBonusEditionsDelta(0);
      setBonusVideosDelta(0);
      setBonusDeskOpsDelta(0);
      setDisputeRef(initialDisputeRef || '');
      setReason(initialReason || 'Dispute compensation / manual goodwill credit');
      setError(null);
    }
  }, [isOpen, targetUser, initialDisputeRef, initialReason]);

  if (!isOpen || !targetUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (walletDeltaInr <= 0 && bonusEditionsDelta <= 0 && bonusVideosDelta <= 0 && bonusDeskOpsDelta <= 0) {
      setError('Enter at least one positive credit value (Wallet INR, Editions, Videos, or Editorial Ops).');
      return;
    }
    if (!reason.trim()) {
      setError('A dispute or adjustment reason is mandatory.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        uid: targetUser.uid,
        email: targetUser.email,
        tenantId: targetUser.tenantId,
        walletDeltaInr,
        bonusEditionsDelta,
        bonusVideosDelta,
        bonusDeskOpsDelta,
        disputeRef: disputeRef.trim() || undefined,
        reason: reason.trim(),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to add manual credits.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <Gift className="w-4 h-4 text-[#137333] dark:text-[#81c995] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa] truncate">
                Manual Dispute & Goodwill Credits
              </h3>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] truncate">
                {targetUser.displayName} ({targetUser.email || targetUser.uid})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="px-3 py-2.5 rounded-lg bg-[#e6f4ea] dark:bg-[#1e3a28] text-[#137333] dark:text-[#81c995] leading-relaxed">
            Credits applied here work immediately for dispute resolution or offline settlement — even if the user has not completed an online payment. Adding Wallet INR automatically activates Pay As You Go if they have no active plan.
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-[#fce8e6] dark:bg-[#3c1816] text-[#d93025] dark:text-[#f28b82] font-medium">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setWalletDeltaInr(500);
                setReason('Dispute settlement — ₹500 Pay As You Go wallet credit');
              }}
              className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-medium hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              +₹500 Wallet
            </button>
            <button
              type="button"
              onClick={() => {
                setWalletDeltaInr(1000);
                setReason('Offline invoice settlement / Dispute credit ₹1,000');
              }}
              className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-medium hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              +₹1,000 Wallet
            </button>
            <button
              type="button"
              onClick={() => {
                setBonusVideosDelta(3);
                setBonusEditionsDelta(2);
                setReason('Failed render compensation — +3 Videos & +2 Editions');
              }}
              className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-medium hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              +3 Videos & +2 Editions
            </button>
            <button
              type="button"
              onClick={() => {
                setBonusVideosDelta(5);
                setBonusEditionsDelta(5);
                setBonusDeskOpsDelta(50);
                setReason('Goodwill publishing allowance boost');
              }}
              className="px-2.5 py-1 rounded-md border border-[#dadce0] dark:border-[#3c4043] text-[11px] font-medium hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              +5 Videos / +5 Editions / +50 Ops
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Add Wallet INR (₹)
              </label>
              <input
                type="number"
                min={0}
                value={walletDeltaInr}
                onChange={(e) => setWalletDeltaInr(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
              <span className="text-[10px] text-[#5f6368]">Current: ₹{targetUser.walletBalanceInr}</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Add Bonus Videos
              </label>
              <input
                type="number"
                min={0}
                value={bonusVideosDelta}
                onChange={(e) => setBonusVideosDelta(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
              <span className="text-[10px] text-[#5f6368]">Current Bonus: +{targetUser.bonusVideos}</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Add Bonus Editions
              </label>
              <input
                type="number"
                min={0}
                value={bonusEditionsDelta}
                onChange={(e) => setBonusEditionsDelta(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
              <span className="text-[10px] text-[#5f6368]">Current Bonus: +{targetUser.bonusEditions}</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Add Editorial Ops
              </label>
              <input
                type="number"
                min={0}
                value={bonusDeskOpsDelta}
                onChange={(e) => setBonusDeskOpsDelta(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
              <span className="text-[10px] text-[#5f6368]">Current Bonus: +{targetUser.bonusDeskOps}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Dispute / Ticket Ref
              </label>
              <input
                type="text"
                value={disputeRef}
                onChange={(e) => setDisputeRef(e.target.value)}
                placeholder="e.g. DISP-1042"
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Adjustment Reason (Required)
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain dispute or failure compensation..."
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-[#137333] hover:bg-[#0d5926] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Crediting...' : 'Issue Credits Now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface AccountStatusModalProps extends BaseModalProps {
  actionType: 'suspend' | 'activate' | 'delete';
  onSubmit: (payload: {
    uid: string;
    email: string;
    tenantId: string;
    status: 'active' | 'suspended' | 'deleted';
    reason: string;
    purgeSubscription: boolean;
  }) => Promise<void>;
}

export const AccountStatusModal: React.FC<AccountStatusModalProps> = ({
  isOpen,
  onClose,
  targetUser,
  actionType,
  onSubmit,
}) => {
  const [reason, setReason] = useState('');
  const [purgeSubscription, setPurgeSubscription] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && targetUser) {
      setReason(
        actionType === 'suspend'
          ? 'Account temporarily suspended pending verification / billing review'
          : actionType === 'activate'
          ? 'Account verified and restored to active standing'
          : 'Permanently deleted and purged by Platform Administrator'
      );
      setPurgeSubscription(actionType === 'delete');
      setError(null);
    }
  }, [isOpen, targetUser, actionType]);

  if (!isOpen || !targetUser) return null;

  const targetStatus: 'active' | 'suspended' | 'deleted' =
    actionType === 'suspend' ? 'suspended' : actionType === 'activate' ? 'active' : 'deleted';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('An audit reason is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        uid: targetUser.uid,
        email: targetUser.email,
        tenantId: targetUser.tenantId,
        status: targetStatus,
        reason: reason.trim(),
        purgeSubscription: actionType === 'delete' && purgeSubscription,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Unable to update account status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {actionType === 'activate' ? (
              <CheckCircle2 className="w-4 h-4 text-[#137333] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#d93025] shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
              {actionType === 'suspend'
                ? 'Suspend User Account'
                : actionType === 'activate'
                ? 'Activate / Restore User Account'
                : 'Delete / Deactivate User Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-lg border border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e]">
            <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">{targetUser.displayName}</div>
            <div className="text-[#5f6368] dark:text-[#9aa0a6]">{targetUser.email || targetUser.uid}</div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-[#fce8e6] dark:bg-[#3c1816] text-[#d93025] dark:text-[#f28b82] font-medium">
              {error}
            </div>
          )}

          {actionType === 'suspend' && (
            <p className="text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
              Suspending blocks login workspace access and all API routes for this account immediately while preserving existing editions, videos, and billing history.
            </p>
          )}

          {actionType === 'delete' && (
            <div className="space-y-2.5">
              <p className="text-[#d93025] dark:text-[#f28b82] leading-relaxed font-medium">
                Choose how to remove this account:
              </p>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                  purgeSubscription
                    ? 'border-[#d93025] bg-[#fce8e6]/60 dark:bg-[#3c1816]/60'
                    : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e]'
                }`}
              >
                <input
                  type="radio"
                  name="deleteMode"
                  checked={purgeSubscription}
                  onChange={() => setPurgeSubscription(true)}
                  className="mt-0.5 text-[#d93025]"
                />
                <div className="space-y-0.5">
                  <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    Permanent Delete &amp; Purge (Recommended)
                  </div>
                  <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
                    Completely erases profile, workspace records, account state, subscription data, and authentication login. Removes the entry from Deleted accounts and lets the user re-register with the same email as a brand-new account.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors ${
                  !purgeSubscription
                    ? 'border-[#1a73e8] bg-[#e8f0fe]/60 dark:bg-[#1e293b]/60'
                    : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e]'
                }`}
              >
                <input
                  type="radio"
                  name="deleteMode"
                  checked={!purgeSubscription}
                  onChange={() => setPurgeSubscription(false)}
                  className="mt-0.5 text-[#1a73e8]"
                />
                <div className="space-y-0.5">
                  <div className="font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    Deactivate Only (Soft Delete)
                  </div>
                  <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
                    Blocks login access and moves the account to the Deleted cohort for audit review or later reactivation.
                  </p>
                </div>
              </label>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
              Audit Reason (Required)
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] p-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#202124] dark:text-[#f8f9fa] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`h-9 px-4 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                actionType === 'activate'
                  ? 'bg-[#137333] hover:bg-[#0d5926]'
                  : 'bg-[#d93025] hover:bg-[#b3261e]'
              }`}
            >
              {submitting
                ? 'Processing...'
                : actionType === 'suspend'
                ? 'Confirm Suspend'
                : actionType === 'activate'
                ? 'Activate Account'
                : purgeSubscription
                ? 'Permanently Delete & Purge'
                : 'Deactivate Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
