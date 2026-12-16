/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Marketplace Financial Settlement Dashboard
 * Phase 11 — Marketplace Revenue Settlement, Reporter Royalty Ledger & Payout Engine
 */

import React, { useState, useEffect } from 'react';
import {
  DollarSign,
  TrendingUp,
  PieChart,
  Coins,
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  ArrowUpRight,
  Filter,
  CheckCircle,
  FileSpreadsheet
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { revenueReportingService, PlatformFinancialReport } from '../../services/revenueReportingService';
import { financialLedgerService } from '../../services/financialLedgerService';
import { financialReconciliationService } from '../../services/financialReconciliationService';
import { FinancialLedgerEntry, FinancialReconciliationFinding } from '../../types/financePhase11';
import { formatINR, formatDateTime } from '../../utils/formatters';

export const MarketplaceFinanceDashboard: React.FC = () => {
  const [report, setReport] = useState<PlatformFinancialReport | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<FinancialLedgerEntry[]>([]);
  const [findings, setFindings] = useState<FinancialReconciliationFinding[]>([]);
  const [searchTerm, setSearchType] = useState('');
  const [filterAccountType, setFilterAccountType] = useState<string>('all');
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconNotice, setReconNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadDashboard = () => {
    const rep = revenueReportingService.generatePlatformReport();
    setReport(rep);

    const entries = financialLedgerService.getEntries();
    setLedgerEntries(entries.reverse());

    const recon = financialReconciliationService.getFindings();
    setFindings(recon);
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleRunReconciliation = async () => {
    setIsReconciling(true);
    setReconNotice(null);
    try {
      const res = await financialReconciliationService.reconcileAll();
      setFindings(res.findings);
      setReconNotice({ type: 'success', text: `Reconciliation scan complete. Total findings: ${res.totalFindings}` });
    } catch (err: any) {
      setReconNotice({ type: 'error', text: `Reconciliation error: ${err.message}` });
    } finally {
      setIsReconciling(false);
    }
  };

  const filteredEntries = ledgerEntries.filter(e => {
    if (filterAccountType !== 'all' && e.accountType !== filterAccountType) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return (
        e.id.toLowerCase().includes(q) ||
        e.accountId.toLowerCase().includes(q) ||
        e.referenceId.toLowerCase().includes(q) ||
        e.transactionType.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (!report) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace Revenue Settlement & Financial Ledger"
        subtitle="Server-authoritative append-only financial ledger, double-entry validation, revenue recognition, and settlement reconciliation."
        breadcrumbs={[
          { label: 'Finance', href: '#' },
          { label: 'Marketplace Settlement' }
        ]}
      />

      {reconNotice && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            reconNotice.type === 'error'
              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
              : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{reconNotice.text}</span>
          <button type="button" onClick={() => setReconNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Financial Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Gross Sales */}
        <Card variant="editorial" className="p-5">
          <div className="flex items-center justify-between text-[#5f6368] dark:text-[#9aa0a6] mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider font-semibold">Gross Volume</span>
            <DollarSign className="w-4 h-4 text-[#1e8e3e]" />
          </div>
          <div className="text-2xl font-mono font-bold text-black dark:text-white">
            {formatINR(report.grossMarketplaceSalesMinor / 100)}
          </div>
          <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
            Total sales volume captured via payment adapters
          </p>
        </Card>

        {/* Card 2: Net Platform Revenue */}
        <Card variant="editorial" className="p-5 border-[#fbbc04]/60">
          <div className="flex items-center justify-between text-[#5f6368] dark:text-[#9aa0a6] mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider font-semibold">Platform Fee (Commission)</span>
            <TrendingUp className="w-4 h-4 text-[#e37400]" />
          </div>
          <div className="text-2xl font-mono font-bold text-[#e37400] dark:text-[#fdd663]">
            {formatINR(report.platformRevenueMinor / 100)}
          </div>
          <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
            Platform share snapshot (20% default split)
          </p>
        </Card>

        {/* Card 3: Reporter Royalty Payable */}
        <Card variant="editorial" className="p-5">
          <div className="flex items-center justify-between text-[#5f6368] dark:text-[#9aa0a6] mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider font-semibold">Reporter Payable Pool</span>
            <Coins className="w-4 h-4 text-[#1a73e8]" />
          </div>
          <div className="text-2xl font-mono font-bold text-[#1a73e8] dark:text-[#8ab4f8]">
            {formatINR(report.reporterPayableMinor / 100)}
          </div>
          <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
            Accumulated reporter royalties in ledger
          </p>
        </Card>

        {/* Card 4: Source Org Payable */}
        <Card variant="editorial" className="p-5">
          <div className="flex items-center justify-between text-[#5f6368] dark:text-[#9aa0a6] mb-2">
            <span className="text-[11px] font-mono uppercase tracking-wider font-semibold">Source Org Shares</span>
            <PieChart className="w-4 h-4 text-[#d93025]" />
          </div>
          <div className="text-2xl font-mono font-bold text-[#1e8e3e] dark:text-[#81c995]">
            {formatINR(report.sourceOrgPayableMinor / 100)}
          </div>
          <p className="mt-2 text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
            Publishing house & source org syndication split
          </p>
        </Card>
      </div>

      {/* Reconciliation Action Bar */}
      <Card variant="editorial" className="p-4 bg-[#f8fafd] dark:bg-[#1e1f20] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-[#1e8e3e] shrink-0" />
          <div>
            <span className="text-xs font-bold text-black dark:text-white font-mono">Double-Entry Financial Integrity</span>
            <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
              Total Credits === Total Debits enforced on every settlement event. No floating point math.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRunReconciliation}
            disabled={isReconciling}
            className="text-xs font-mono"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isReconciling ? 'animate-spin' : ''}`} />
            Run Reconciliation Scan
          </Button>
        </div>
      </Card>

      {/* Reconciliation Findings Banner if any */}
      {findings.length > 0 && (
        <Card variant="editorial" className="p-4 bg-[#fef7e0] dark:bg-amber-950/40 border-[#fdd663] dark:border-amber-800 text-[#b06000] dark:text-amber-200 text-xs">
          <div className="flex items-center gap-2 font-mono font-bold mb-2">
            <AlertTriangle className="w-4 h-4 text-[#e37400]" />
            <span>Reconciliation Findings Detected ({findings.length})</span>
          </div>
          <ul className="space-y-1 font-mono text-[11px] list-disc list-inside">
            {findings.map(f => (
              <li key={f.id}>{f.description}</li>
            ))}
          </ul>
        </Card>
      )}

      {/* Ledger Transactions Table with Filters */}
      <Card variant="editorial" className="overflow-hidden">
        <div className="p-4 border-b border-[#e0e3e7] dark:border-[#3c4043] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#1e8e3e]" />
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-black dark:text-white">
              Append-Only Immutable Financial Ledger ({filteredEntries.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              value={filterAccountType}
              onChange={e => setFilterAccountType(e.target.value)}
              className="bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] rounded-lg text-xs px-2.5 py-1.5 text-black dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
            >
              <option value="all">All Accounts</option>
              <option value="PLATFORM">PLATFORM</option>
              <option value="REPORTER">REPORTER</option>
              <option value="SOURCE_ORGANIZATION">SOURCE_ORGANIZATION</option>
              <option value="PUBLISHER">PUBLISHER</option>
              <option value="REFUND_RESERVE">REFUND_RESERVE</option>
            </select>

            <Input
              type="text"
              placeholder="Filter ledger entries..."
              value={searchTerm}
              onChange={e => setSearchType(e.target.value)}
              className="w-full sm:w-48 text-xs py-1.5"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-[#f8fafd] dark:bg-[#242629] text-[#5f6368] dark:text-[#9aa0a6] uppercase text-[10px] border-b border-[#e0e3e7] dark:border-[#3c4043]">
              <tr>
                <th className="p-3.5">Entry ID</th>
                <th className="p-3.5">Account ID</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Direction</th>
                <th className="p-3.5">Amount (INR)</th>
                <th className="p-3.5">Txn Type</th>
                <th className="p-3.5">Reference ID</th>
                <th className="p-3.5">Occurred At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-[#3c4043] dark:text-[#e8eaed]">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-[#5f6368] dark:text-[#9aa0a6] font-sans">
                    No financial ledger entries match filters.
                  </td>
                </tr>
              ) : (
                filteredEntries.map(e => (
                  <tr key={e.id} className="hover:bg-[#f8fafd] dark:hover:bg-[#242629] transition-colors">
                    <td className="p-3.5 font-bold text-black dark:text-white">{e.id}</td>
                    <td className="p-3.5 text-[#5f6368] dark:text-[#9aa0a6]">{e.accountId}</td>
                    <td className="p-3.5">
                      <Badge variant="outline" size="sm">
                        {e.accountType}
                      </Badge>
                    </td>
                    <td className="p-3.5">
                      <span className={e.direction === 'CREDIT' ? 'text-[#1e8e3e] dark:text-[#81c995] font-bold' : 'text-[#d93025] dark:text-[#f28b82] font-bold'}>
                        {e.direction}
                      </span>
                    </td>
                    <td className="p-3.5 font-bold text-black dark:text-white">
                      {formatINR(e.amountMinor / 100)}
                    </td>
                    <td className="p-3.5 text-[#1a73e8] dark:text-[#8ab4f8] font-medium">{e.transactionType}</td>
                    <td className="p-3.5 text-[#5f6368] dark:text-[#9aa0a6]">{e.referenceId}</td>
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
