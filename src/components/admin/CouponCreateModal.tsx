/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Admin Promotional & Special Single-Use Coupon Creation Modal
 * Strictly English UI/UX. Zero telemetry or placeholder branding.
 */

import React, { useEffect, useState } from 'react';
import { X, Ticket, Sparkles } from 'lucide-react';
import type {
  CouponDiscountMode,
  CouponScope,
  CouponTargetAudience,
  CouponType,
} from '../../services/adminPanelService';

export interface CouponCreatePrefill {
  type?: CouponType;
  targetAudience?: CouponTargetAudience;
  targetEmail?: string;
  discountMode?: CouponDiscountMode;
  discountValue?: number;
  validityMonths?: number;
  description?: string;
}

interface CouponCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: CouponCreatePrefill | null;
  onSubmit: (payload: {
    code: string;
    type: CouponType;
    discountMode: CouponDiscountMode;
    discountValue: number;
    maxDiscountInr?: number;
    minOrderInr?: number;
    applicableScope: CouponScope;
    targetAudience: CouponTargetAudience;
    targetEmail?: string;
    inactivityDaysThreshold?: number;
    validityMonths: number;
    maxGlobalRedemptions?: number | null;
    description?: string;
  }) => Promise<void>;
}

function generateCouponCode(prefix: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${rand}`;
}

export const CouponCreateModal: React.FC<CouponCreateModalProps> = ({
  isOpen,
  onClose,
  prefill,
  onSubmit,
}) => {
  const [type, setType] = useState<CouponType>('CAMPAIGN_MULTI_USER');
  const [code, setCode] = useState<string>('NEWS20');
  const [discountMode, setDiscountMode] = useState<CouponDiscountMode>('PERCENT');
  const [discountValue, setDiscountValue] = useState<number>(20);
  const [maxDiscountInr, setMaxDiscountInr] = useState<string>('');
  const [minOrderInr, setMinOrderInr] = useState<string>('');
  const [applicableScope, setApplicableScope] = useState<CouponScope>('ALL');
  const [targetAudience, setTargetAudience] = useState<CouponTargetAudience>('ALL_USERS');
  const [targetEmail, setTargetEmail] = useState<string>('');
  const [inactivityDaysThreshold, setInactivityDaysThreshold] = useState<number>(14);
  const [validityMonths, setValidityMonths] = useState<number>(3);
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const nextType: CouponType = prefill?.type || 'CAMPAIGN_MULTI_USER';
    const nextAudience: CouponTargetAudience =
      prefill?.targetAudience ||
      (prefill?.targetEmail ? 'SPECIFIC_EMAIL' : 'ALL_USERS');
    setType(nextType);
    setTargetAudience(nextAudience);
    setTargetEmail(prefill?.targetEmail || '');
    setDiscountMode(prefill?.discountMode || 'PERCENT');
    setDiscountValue(prefill?.discountValue ?? 20);
    setMaxDiscountInr('');
    setMinOrderInr('');
    setApplicableScope('ALL');
    setInactivityDaysThreshold(14);
    setValidityMonths(prefill?.validityMonths ?? (nextType === 'SPECIAL_SINGLE_USE' ? 1 : 3));
    setDescription(
      prefill?.description ||
        (nextType === 'SPECIAL_SINGLE_USE'
          ? 'Special single-use publisher discount'
          : 'Multi-month promotional campaign discount')
    );
    setCode(
      generateCouponCode(
        nextType === 'SPECIAL_SINGLE_USE'
          ? 'VIP'
          : nextAudience === 'INACTIVE_USERS'
          ? 'WINBACK'
          : 'NEWS20'
      )
    );
    setError(null);
  }, [isOpen, prefill]);

  if (!isOpen) return null;

  const handleTypeSelect = (nextType: CouponType) => {
    setType(nextType);
    if (nextType === 'SPECIAL_SINGLE_USE') {
      setCode(generateCouponCode('VIP'));
      if (validityMonths > 6) setValidityMonths(1);
    } else {
      setCode(generateCouponCode(targetAudience === 'INACTIVE_USERS' ? 'WINBACK' : 'NEWS20'));
      if (validityMonths < 2) setValidityMonths(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanCode = code.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(cleanCode)) {
      setError('Coupon code must be 3–32 characters (letters, numbers, hyphens, underscores).');
      return;
    }
    if (discountValue <= 0) {
      setError('Discount value must be greater than zero.');
      return;
    }
    if (discountMode === 'PERCENT' && discountValue > 100) {
      setError('Percentage discount cannot exceed 100%.');
      return;
    }
    if (targetAudience === 'SPECIFIC_EMAIL' && (!targetEmail.trim() || !targetEmail.includes('@'))) {
      setError('Enter a valid publisher email address for email-locked coupons.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        code: cleanCode,
        type,
        discountMode,
        discountValue: Number(discountValue),
        maxDiscountInr: maxDiscountInr.trim() ? Number(maxDiscountInr) : undefined,
        minOrderInr: minOrderInr.trim() ? Number(minOrderInr) : undefined,
        applicableScope,
        targetAudience,
        targetEmail: targetAudience === 'SPECIFIC_EMAIL' ? targetEmail.trim().toLowerCase() : undefined,
        inactivityDaysThreshold: targetAudience === 'INACTIVE_USERS' ? inactivityDaysThreshold : undefined,
        validityMonths,
        maxGlobalRedemptions: type === 'SPECIAL_SINGLE_USE' ? 1 : null,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Unable to create coupon code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-xl bg-white dark:bg-[#202124] border border-[#dadce0] dark:border-[#3c4043] shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#e8f0fe] dark:bg-[#1e293b] text-[#1a73e8]">
              <Ticket className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                Create Discount Coupon Code
              </h3>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                Enforced strictly once per user account on checkout & activation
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-sm overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg border border-[#f5c2c7] bg-[#fce8e6] text-[#d93025] text-xs font-medium">
              {error}
            </div>
          )}

          {/* Coupon Type Selector */}
          <div>
            <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1.5">
              Coupon Lifecycle Type
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleTypeSelect('CAMPAIGN_MULTI_USER')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  type === 'CAMPAIGN_MULTI_USER'
                    ? 'border-[#1a73e8] bg-[#e8f0fe]/60 dark:bg-[#1e293b]'
                    : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629]'
                }`}
              >
                <div className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Multi-Month Campaign Code
                </div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 leading-snug">
                  Works for any eligible publisher during the multi-month window, strictly once per account.
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleTypeSelect('SPECIAL_SINGLE_USE')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  type === 'SPECIAL_SINGLE_USE'
                    ? 'border-[#b45309] bg-[#fef3c7]/70 dark:bg-[#3a2a12]'
                    : 'border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629]'
                }`}
              >
                <div className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Special Single-Use Global Code
                </div>
                <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] mt-0.5 leading-snug">
                  Valid for exactly ONE redemption globally. Permanently burns after first use by anyone.
                </div>
              </button>
            </div>
          </div>

          {/* Code & Discount Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Coupon Code
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                  placeholder="e.g. WINBACK20"
                  maxLength={32}
                  className="flex-1 h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono font-bold tracking-wider uppercase text-[#202124] dark:text-[#f8f9fa]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setCode(
                      generateCouponCode(
                        type === 'SPECIAL_SINGLE_USE'
                          ? 'VIP'
                          : targetAudience === 'INACTIVE_USERS'
                          ? 'WINBACK'
                          : 'NEWS'
                      )
                    )
                  }
                  className="h-9 px-2.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] text-xs font-medium text-[#1a73e8] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  title="Generate new code"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Auto
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Discount Value
              </label>
              <div className="flex gap-1.5">
                <select
                  value={discountMode}
                  onChange={(e) => setDiscountMode(e.target.value as CouponDiscountMode)}
                  className="h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]"
                >
                  <option value="PERCENT">% OFF</option>
                  <option value="FIXED_INR">₹ Flat OFF</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={discountMode === 'PERCENT' ? 100 : 250000}
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value) || 0))}
                  className="flex-1 h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono font-semibold text-[#202124] dark:text-[#f8f9fa]"
                />
              </div>
            </div>
          </div>

          {/* Target Audience & Scope */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Target Eligibility
              </label>
              <select
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as CouponTargetAudience)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="ALL_USERS">All Publisher Accounts (1x per user)</option>
                <option value="INACTIVE_USERS">Inactive Users & Unpaid Trials</option>
                <option value="FIRST_PAID_ONLY">First-Time Paid Subscribers Only</option>
                <option value="SPECIFIC_EMAIL">Locked to Specific Email Account</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Checkout Scope
              </label>
              <select
                value={applicableScope}
                onChange={(e) => setApplicableScope(e.target.value as CouponScope)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value="ALL">All Checkouts (Plans, Packs & Wallet)</option>
                <option value="SUBSCRIPTION_UPGRADE">Subscription Plans Only</option>
                <option value="ADDON_PACK">Quota Add-On Packs Only</option>
                <option value="WALLET_TOPUP">Pay-As-You-Go Wallet Top-Ups Only</option>
              </select>
            </div>
          </div>

          {targetAudience === 'SPECIFIC_EMAIL' && (
            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Locked Publisher Email
              </label>
              <input
                type="email"
                required
                value={targetEmail}
                onChange={(e) => setTargetEmail(e.target.value)}
                placeholder="publisher@example.com"
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          )}

          {targetAudience === 'INACTIVE_USERS' && (
            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Inactivity Qualification Window
              </label>
              <select
                value={inactivityDaysThreshold}
                onChange={(e) => setInactivityDaysThreshold(Number(e.target.value) || 14)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value={7}>Inactive 7+ days or expired/unpaid trial</option>
                <option value={14}>Inactive 14+ days or expired/unpaid trial</option>
                <option value={30}>Inactive 30+ days or expired/unpaid trial</option>
              </select>
            </div>
          )}

          {/* Validity Months, Optional Cap & Min Order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Validity Window
              </label>
              <select
                value={validityMonths}
                onChange={(e) => setValidityMonths(Number(e.target.value) || 3)}
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-2.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
              >
                <option value={1}>1 Month</option>
                <option value={2}>2 Months</option>
                <option value={3}>3 Months</option>
                <option value={6}>6 Months</option>
                <option value={12}>12 Months</option>
                <option value={24}>24 Months</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Max Discount Cap (₹)
              </label>
              <input
                type="number"
                min={0}
                value={maxDiscountInr}
                onChange={(e) => setMaxDiscountInr(e.target.value)}
                placeholder="No cap"
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Min Subtotal (₹)
              </label>
              <input
                type="number"
                min={0}
                value={minOrderInr}
                onChange={(e) => setMinOrderInr(e.target.value)}
                placeholder="None"
                className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs font-mono text-[#202124] dark:text-[#f8f9fa]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] mb-1">
              Campaign / Approval Note (Optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Q2 win-back offer for lapsed trial publishers"
              className="w-full h-9 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 text-xs text-[#202124] dark:text-[#f8f9fa]"
            />
          </div>

          <div className="p-3 rounded-lg bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#5f6368] dark:text-[#9aa0a6] leading-relaxed">
            {type === 'SPECIAL_SINGLE_USE' ? (
              <span>
                <strong className="text-[#b45309] dark:text-[#fbbf24]">Permanent Single-Use Rule:</strong> Once any publisher completes checkout with{' '}
                <strong className="font-mono text-[#202124] dark:text-[#f8f9fa]">{code || 'THIS CODE'}</strong>, it immediately burns permanently and cannot be redeemed by any other account.
              </span>
            ) : (
              <span>
                <strong className="text-[#1a73e8] dark:text-[#8ab4f8]">Campaign Policy:</strong> Multiple publishers may redeem{' '}
                <strong className="font-mono text-[#202124] dark:text-[#f8f9fa]">{code || 'THIS CODE'}</strong> for{' '}
                <strong>{validityMonths} month{validityMonths > 1 ? 's' : ''}</strong>, strictly limited to <strong>1 redemption per user account</strong>.
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-[#dadce0] dark:border-[#3c4043] text-xs font-medium text-[#5f6368] dark:text-[#e8eaed] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Creating Coupon...' : 'Publish Coupon Code'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
