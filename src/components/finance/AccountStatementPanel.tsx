import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileText,
  RefreshCw,
  RotateCcw,
  Wallet,
  Film,
  Newspaper,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { authFetch } from '../../utils/authFetch';

export interface AccountStatementSummary {
  uid: string;
  email: string;
  planId: string;
  planName: string;
  status: string;
  currentPeriodEnd: string | null;
  currentWalletBalanceInr: number;
  totalRechargedInr: number;
  totalGstPaidInr: number;
  totalPaidInr: number;
  totalUsageDebitedInr: number;
  totalAdjustmentsInr: number;
  totalVideos: number;
  totalEditions: number;
}

export interface AccountStatementEntry {
  id: string;
  timestamp: string;
  type: 'CREDIT' | 'DEBIT' | 'ADJUSTMENT' | 'INFO';
  category: string;
  title: string;
  description: string;
  amountInr: number;
  gstInr: number;
  totalPaidInr: number;
  balanceAfterInr: number | null;
  referenceId: string;
  status: string;
  source: string;
}

type FilterKey = 'ALL' | 'CREDIT' | 'DEBIT' | 'ADJUSTMENT';

interface AccountStatementPanelProps {
  /** Optional target UID when viewed by a Platform Administrator. */
  targetUid?: string;
  /** Increment to force a reload (e.g., right after a wallet top-up). */
  refreshKey?: number;
  /** Optional heading override. */
  heading?: string;
  /** Compact mode hides the 4 summary tiles when already shown above. */
  compact?: boolean;
}

function formatDateTimeIst(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function formatCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const AccountStatementPanel: React.FC<AccountStatementPanelProps> = ({
  targetUid,
  refreshKey = 0,
  heading = 'Account Statement & Wallet Ledger',
  compact = false,
}) => {
  const [summary, setSummary] = useState<AccountStatementSummary | null>(null);
  const [entries, setEntries] = useState<AccountStatementEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>('ALL');

  const loadStatement = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = targetUid ? `?uid=${encodeURIComponent(targetUid)}` : '';
      const resp = await authFetch(`/api/billing/statement${qs}`);
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data?.error || `Failed to load statement (HTTP ${resp.status})`);
      }
      const data = await resp.json();
      setSummary(data.summary || null);
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load account statement right now.');
    } finally {
      setLoading(false);
    }
  }, [targetUid]);

  useEffect(() => {
    void loadStatement();
  }, [loadStatement, refreshKey]);

  const filteredEntries = useMemo(() => {
    if (filter === 'ALL') return entries;
    return entries.filter((e) => e.type === filter);
  }, [entries, filter]);

  const counts = useMemo(() => {
    const c = { ALL: entries.length, CREDIT: 0, DEBIT: 0, ADJUSTMENT: 0 };
    for (const e of entries) {
      if (e.type === 'CREDIT') c.CREDIT++;
      else if (e.type === 'DEBIT') c.DEBIT++;
      else if (e.type === 'ADJUSTMENT') c.ADJUSTMENT++;
    }
    return c;
  }, [entries]);

  const handleExportCsv = () => {
    const headers = [
      'Date (IST)',
      'Type',
      'Category',
      'Title',
      'Description',
      'Reference ID',
      'Credit/Debit (INR)',
      'GST (INR)',
      'Total Paid (INR)',
      'Balance After (INR)',
      'Status',
    ];
    const rows = filteredEntries.map((e) => [
      formatDateTimeIst(e.timestamp),
      e.type,
      e.category,
      e.title,
      e.description,
      e.referenceId,
      e.type === 'DEBIT' ? -e.amountInr : e.amountInr,
      e.gstInr || 0,
      e.totalPaidInr || 0,
      e.balanceAfterInr !== null ? e.balanceAfterInr : '',
      e.status,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(formatCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `account-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderCategoryIcon = (entry: AccountStatementEntry) => {
    if (entry.type === 'CREDIT') return <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />;
    if (entry.type === 'ADJUSTMENT') return <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />;
    if (entry.category === 'BROADCAST_VIDEO' || entry.category === 'FREE_TRIAL') {
      return <Film className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />;
    }
    if (entry.category === 'EDITION_PDF') {
      return <Newspaper className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />;
    }
    return <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />;
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#1a73e8] dark:text-blue-400" />
            {heading}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Complete record of verified wallet recharges, usage charges, free trial items, and billing adjustments.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadStatement()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      {/* Summary Tiles */}
      {!compact && summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50">
            <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300 flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5" />
              Available Balance
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              ₹{summary.currentWalletBalanceInr.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {summary.planName} · {summary.status}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              Total Wallet Credited
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              ₹{summary.totalRechargedInr.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Excl. GST{summary.totalGstPaidInr > 0 ? ` (+₹${summary.totalGstPaidInr} GST)` : ''}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70">
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Total Usage Debited
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              ₹{summary.totalUsageDebitedInr.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {summary.totalVideos} videos · {summary.totalEditions} editions
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70">
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Total Paid (incl. GST)
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              ₹{summary.totalPaidInr.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Verified via Razorpay
            </div>
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: 'ALL', label: `All (${counts.ALL})` },
            { key: 'CREDIT', label: `Credits (${counts.CREDIT})` },
            { key: 'DEBIT', label: `Usage Debits (${counts.DEBIT})` },
            { key: 'ADJUSTMENT', label: `Adjustments (${counts.ADJUSTMENT})` },
          ] as { key: FilterKey; label: string }[]
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1a73e8] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && entries.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Loading account statement...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          No transactions found for the selected filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="pb-2.5 pr-3 font-semibold">Date &amp; Time (IST)</th>
                <th className="pb-2.5 pr-3 font-semibold">Transaction</th>
                <th className="pb-2.5 pr-3 font-semibold">Reference</th>
                <th className="pb-2.5 pr-3 font-semibold text-right">Amount</th>
                <th className="pb-2.5 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredEntries.map((entry) => {
                const isCredit = entry.type === 'CREDIT';
                const isDebit = entry.type === 'DEBIT';
                const isAdj = entry.type === 'ADJUSTMENT';
                return (
                  <tr
                    key={entry.id}
                    className="text-slate-700 dark:text-slate-300 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 pr-3 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 align-top">
                      {formatDateTimeIst(entry.timestamp)}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <div className="flex items-start gap-2">
                        <span className="mt-0.5 shrink-0 p-1 rounded-md bg-slate-100 dark:bg-slate-800">
                          {renderCategoryIcon(entry)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white">{entry.title}</div>
                          {entry.description && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words max-w-[360px]">
                              {entry.description}
                            </div>
                          )}
                          {isCredit && entry.totalPaidInr > 0 && entry.gstInr > 0 && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 font-mono tabular-nums">
                              Paid ₹{entry.totalPaidInr.toLocaleString('en-IN')} (₹{entry.amountInr.toLocaleString('en-IN')} + ₹{entry.gstInr.toLocaleString('en-IN')} GST)
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 align-top font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {entry.referenceId || '—'}
                    </td>
                    <td className="py-3 pr-3 align-top text-right whitespace-nowrap">
                      <div
                        className={`font-mono tabular-nums font-semibold ${
                          isCredit
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isAdj
                            ? 'text-amber-700 dark:text-amber-400'
                            : isDebit
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isCredit || isAdj
                          ? `+₹${entry.amountInr.toLocaleString('en-IN')}`
                          : isDebit
                          ? `-₹${entry.amountInr.toLocaleString('en-IN')}`
                          : '₹0'}
                      </div>
                      {entry.balanceAfterInr !== null && (
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono tabular-nums mt-0.5">
                          Bal: ₹{entry.balanceAfterInr.toLocaleString('en-IN')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 align-top text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                          entry.status === 'VERIFIED' || entry.status === 'CREDITED'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : entry.status === 'DEBITED'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                            : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                        }`}
                      >
                        {(entry.status === 'VERIFIED' || entry.status === 'CREDITED') && (
                          <CheckCircle2 className="w-2.5 h-2.5" />
                        )}
                        {entry.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
