/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Publisher Checkout Coupon Code Entry & Live Discount Breakdown
 */

import React, { useState } from 'react';
import { Ticket, CheckCircle2, X } from 'lucide-react';
import {
  validateCouponCode,
  type CouponQuote,
} from '../../services/payment/razorpayCheckoutClient';

interface CouponApplyBoxProps {
  tenantId: string;
  purpose: 'SUBSCRIPTION_UPGRADE' | 'ADDON_PACK' | 'WALLET_TOPUP';
  planId?: string;
  billingInterval?: 'MONTHLY' | 'ANNUAL';
  packId?: string;
  amountInr?: number;
  appliedQuote: CouponQuote | null;
  onApply: (quote: CouponQuote | null) => void;
  disabled?: boolean;
}

export const CouponApplyBox: React.FC<CouponApplyBoxProps> = ({
  tenantId,
  purpose,
  planId,
  billingInterval,
  packId,
  amountInr,
  appliedQuote,
  onApply,
  disabled = false,
}) => {
  const [inputCode, setInputCode] = useState<string>(appliedQuote?.coupon.code || '');
  const [validating, setValidating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleApply = async () => {
    const clean = inputCode.trim().toUpperCase();
    if (!clean) {
      setErrorMsg('Enter a coupon code to apply.');
      return;
    }
    setValidating(true);
    setErrorMsg(null);
    try {
      const quote = await validateCouponCode({
        code: clean,
        tenantId,
        purpose,
        planId,
        billingInterval,
        packId,
        amountInr,
      });
      onApply(quote);
    } catch (err: any) {
      onApply(null);
      setErrorMsg(err?.message || 'Unable to apply coupon code.');
    } finally {
      setValidating(false);
    }
  };

  const handleRemove = () => {
    setInputCode('');
    setErrorMsg(null);
    onApply(null);
  };

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
        <Ticket className="w-3.5 h-3.5 text-[#1a73e8]" />
        <span>Have a promotional or special discount code?</span>
      </label>

      {appliedQuote ? (
        <div className="px-3 py-2.5 rounded-lg border border-[#b7dfbf] dark:border-[#2e5b3c] bg-[#e6f4ea] dark:bg-[#1e3a28] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#137333] dark:text-[#81c995] shrink-0" />
            <div className="min-w-0">
              <div className="font-mono font-bold text-[#137333] dark:text-[#81c995] truncate">
                {appliedQuote.coupon.code} · -₹{appliedQuote.discountInr.toLocaleString('en-IN')} applied
              </div>
              <div className="text-[11px] text-[#137333]/85 dark:text-[#81c995]/90">
                {appliedQuote.coupon.discountMode === 'PERCENT'
                  ? `${appliedQuote.coupon.discountValue}% discount`
                  : `₹${appliedQuote.coupon.discountValue} flat discount`}
                {' · One-time redemption per account'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={handleRemove}
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#137333] dark:text-[#81c995] cursor-pointer shrink-0"
            title="Remove coupon"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <input
            type="text"
            value={inputCode}
            disabled={disabled || validating}
            onChange={(e) => {
              setInputCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''));
              if (errorMsg) setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApply();
              }
            }}
            placeholder="Enter coupon code"
            maxLength={32}
            className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-semibold uppercase tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
          />
          <button
            type="button"
            disabled={disabled || validating || !inputCode.trim()}
            onClick={handleApply}
            className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {validating ? 'Checking...' : 'Apply'}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">{errorMsg}</div>
      )}
    </div>
  );
};
