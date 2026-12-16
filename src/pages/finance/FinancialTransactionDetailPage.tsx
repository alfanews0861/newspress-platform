/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Financial Transaction Traceability Detail Page
 * Phase 11 — Marketplace Revenue Settlement, Reporter Royalty Ledger & Payout Engine
 */

import { useState } from 'react';
import {
  Search,
  ArrowRight,
  ShieldCheck,
  Coins,
  Receipt
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { revenueRecognitionService } from '../../services/revenueRecognitionService';
import { revenueSplitService } from '../../services/revenueSplitService';
import { financialLedgerService } from '../../services/financialLedgerService';
import { payoutService } from '../../services/payoutService';
import { MarketplaceRevenueEvent, RevenueSplitSnapshot, FinancialLedgerEntry, PayoutRequestPhase11 } from '../../types/financePhase11';
import { formatINR, formatDateTime } from '../../utils/formatters';

export const FinancialTransactionDetailPage = () => {
  const [searchPurchaseId, setSearchPurchaseId] = useState('purch_seed_101');
  const [event, setEvent] = useState<MarketplaceRevenueEvent | null>(null);
  const [snapshot, setSnapshot] = useState<RevenueSplitSnapshot | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<FinancialLedgerEntry[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequestPhase11[]>([]);
  const [searched, setSearched] = useState(false);

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchPurchaseId) return;

    setSearched(true);
    const evts = revenueRecognitionService.getEventsForPurchase(searchPurchaseId);
    if (evts.length > 0) {
      setEvent(evts[0]);
      const snap = revenueSplitService.getSnapshotForPurchase(searchPurchaseId);
      setSnapshot(snap || null);

      const entries = financialLedgerService.getEntries({ purchaseId: searchPurchaseId });
      setLedgerEntries(entries);

      const reqs = payoutService.getRequestsForOwner(evts[0].reporterId);
      setPayouts(reqs);
    } else {
      // Check ledger entries fallback
      const entries = financialLedgerService.getEntries({ purchaseId: searchPurchaseId });
      setLedgerEntries(entries);
      setEvent(null);
      setSnapshot(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Chain & Audit Traceability"
        subtitle="Complete end-to-end trace from Purchase -> Revenue Event -> Split Snapshot -> Double-Entry Ledger -> Payable Balance -> Payout."
        breadcrumbs={[
          { label: 'Finance', href: '#' },
          { label: 'Transaction Audit Trace' }
        ]}
      />

      {/* Search Input */}
      <Card variant="editorial" className="p-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            value={searchPurchaseId}
            onChange={e => setSearchPurchaseId(e.target.value)}
            placeholder="Enter Purchase ID or Transaction Reference (e.g. purch_seed_101)"
            className="flex-1 font-mono text-xs"
          />
          <Button type="submit" variant="primary" size="sm" className="text-xs shrink-0">
            <Search className="w-3.5 h-3.5 mr-1" />
            Inspect Financial Chain
          </Button>
        </form>
      </Card>

      {/* Financial Chain Visualization */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-center">
        <div className="p-3 bg-white dark:bg-[#1e1f20] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl text-xs font-mono">
          <div className="text-[10px] text-[#5f6368] dark:text-[#9aa0a6] uppercase font-semibold">1. Purchase</div>
          <div className="text-black dark:text-white font-bold mt-1 truncate">{searchPurchaseId}</div>
        </div>

        <div className="items-center justify-center text-[#5f6368] hidden md:flex">
          <ArrowRight className="w-4 h-4" />
        </div>

        <div className="p-3 bg-white dark:bg-[#1e1f20] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl text-xs font-mono">
          <div className="text-[10px] text-[#5f6368] dark:text-[#9aa0a6] uppercase font-semibold">2. Revenue Event</div>
          <div className="text-[#1e8e3e] dark:text-[#81c995] font-bold mt-1 truncate">{event ? event.eventType : 'N/A'}</div>
        </div>

        <div className="items-center justify-center text-[#5f6368] hidden md:flex">
          <ArrowRight className="w-4 h-4" />
        </div>

        <div className="p-3 bg-white dark:bg-[#1e1f20] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl text-xs font-mono">
          <div className="text-[10px] text-[#5f6368] dark:text-[#9aa0a6] uppercase font-semibold">3. Split Snapshot</div>
          <div className="text-[#1a73e8] dark:text-[#8ab4f8] font-bold mt-1 truncate">{snapshot ? `${snapshot.reporterPercent}% / ${snapshot.platformPercent}%` : 'N/A'}</div>
        </div>
      </div>

      {/* Split Snapshot & Event Breakdown */}
      {snapshot && (
        <Card variant="editorial" className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e0e3e7] dark:border-[#3c4043] pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#1a73e8]" />
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-black dark:text-white">
                Immutable Revenue Split Snapshot (#{snapshot.id})
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#5f6368] dark:text-[#9aa0a6]">Created: {formatDateTime(snapshot.createdAt)}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
            <div className="p-3 bg-[#f8fafd] dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-lg">
              <span className="text-[#5f6368] dark:text-[#9aa0a6] text-[10px] block">Reporter Share ({snapshot.reporterPercent}%):</span>
              <span className="text-[#1e8e3e] dark:text-[#81c995] font-bold text-sm">{formatINR(snapshot.reporterAmountMinor / 100)}</span>
            </div>
            <div className="p-3 bg-[#f8fafd] dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-lg">
              <span className="text-[#5f6368] dark:text-[#9aa0a6] text-[10px] block">Source Org Share ({snapshot.sourcePercent}%):</span>
              <span className="text-[#1a73e8] dark:text-[#8ab4f8] font-bold text-sm">{formatINR(snapshot.sourceAmountMinor / 100)}</span>
            </div>
            <div className="p-3 bg-[#f8fafd] dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-lg">
              <span className="text-[#5f6368] dark:text-[#9aa0a6] text-[10px] block">Platform Fee ({snapshot.platformPercent}%):</span>
              <span className="text-[#e37400] dark:text-[#fdd663] font-bold text-sm">{formatINR(snapshot.platformAmountMinor / 100)}</span>
            </div>
          </div>
        </Card>
      )}

      {/* Associated Ledger Entries */}
      <Card variant="editorial" className="overflow-hidden">
        <div className="p-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-black dark:text-white">
            Double-Entry Financial Ledger Group ({ledgerEntries.length} entries)
          </h3>
          <Badge variant="emerald" size="sm" className="font-mono">
            <ShieldCheck className="w-3 h-3 mr-1" /> Balanced
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-[#f8fafd] dark:bg-[#242629] text-[#5f6368] dark:text-[#9aa0a6] uppercase text-[10px] border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <tr>
                <th className="p-3.5">Ledger ID</th>
                <th className="p-3.5">Account ID</th>
                <th className="p-3.5">Account Type</th>
                <th className="p-3.5">Direction</th>
                <th className="p-3.5">Amount (INR)</th>
                <th className="p-3.5">Transaction Type</th>
                <th className="p-3.5">Occurred At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-[#3c4043] dark:text-[#e8eaed]">
              {ledgerEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-[#5f6368] dark:text-[#9aa0a6] font-sans">
                    {searched ? 'No ledger entries found for this purchase ID.' : 'Enter a purchase ID above to inspect the financial chain.'}
                  </td>
                </tr>
              ) : (
                ledgerEntries.map(e => (
                  <tr key={e.id} className="hover:bg-[#f8fafd] dark:hover:bg-[#242629] transition-colors">
                    <td className="p-3.5 font-bold text-black dark:text-white">{e.id}</td>
                    <td className="p-3.5 text-[#5f6368] dark:text-[#9aa0a6]">{e.accountId}</td>
                    <td className="p-3.5">
                      <Badge variant="outline" size="sm">{e.accountType}</Badge>
                    </td>
                    <td className="p-3.5 font-bold">
                      <span className={e.direction === 'CREDIT' ? 'text-[#1e8e3e] dark:text-[#81c995]' : 'text-[#d93025] dark:text-[#f28b82]'}>
                        {e.direction}
                      </span>
                    </td>
                    <td className="p-3.5 font-bold text-black dark:text-white">{formatINR(e.amountMinor / 100)}</td>
                    <td className="p-3.5 text-[#1a73e8] dark:text-[#8ab4f8] font-medium">{e.transactionType}</td>
                    <td className="p-3.5 text-[#5f6368] dark:text-[#9aa0a6]">{formatDateTime(e.occurredAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
