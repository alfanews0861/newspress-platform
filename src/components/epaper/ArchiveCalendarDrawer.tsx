/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Date-wise Archive Calendar Drawer for Published e-Paper Editions.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { EpaperEdition, formatEditionDateLabel } from '../../types/epaperPortal';

interface ArchiveCalendarDrawerProps {
  open: boolean;
  onClose: () => void;
  editions: EpaperEdition[];
  selectedDate: string;
  retentionDays: number;
  accentColor: string;
  onSelectDate: (date: string) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ArchiveCalendarDrawer: React.FC<ArchiveCalendarDrawerProps> = ({
  open,
  onClose,
  editions,
  selectedDate,
  retentionDays,
  accentColor,
  onSelectDate,
}) => {
  const initialDate = useMemo(() => {
    const match = String(selectedDate || '').match(/^(\d{4})-(\d{2})-/);
    if (match) return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }, [selectedDate]);

  const [viewMonth, setViewMonth] = useState<Date>(initialDate);

  useEffect(() => {
    if (open) {
      setViewMonth(initialDate);
    }
  }, [open, initialDate]);

  const editionsByDate = useMemo(() => {
    const map = new Map<string, EpaperEdition[]>();
    for (const ed of editions) {
      const list = map.get(ed.editionDate) || [];
      list.push(ed);
      map.set(ed.editionDate, list);
    }
    return map;
  }, [editions]);

  const year = viewMonth.getUTCFullYear();
  const month = viewMonth.getUTCMonth();
  const firstDayWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const monthLabel = viewMonth.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  if (!open) return null;

  const cells: Array<{ day: number | null; dateStr: string }> = [];
  for (let i = 0; i < firstDayWeekday; i++) {
    cells.push({ day: null, dateStr: '' });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, dateStr });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Edition Archive Calendar"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-sm flex-col border-l border-stone-300 bg-[#F7F4EE] text-stone-900 shadow-2xl dark:border-stone-800 dark:bg-stone-950 dark:text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-300 px-5 py-4 dark:border-stone-800">
          <div>
            <h2 className="font-serif text-lg font-semibold">Edition Archive</h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              {editionsByDate.size} published dates · {retentionDays}-day retention
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close archive calendar"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-stone-300 text-stone-700 hover:bg-stone-200 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Calendar Month Navigation */}
        <div className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewMonth(new Date(Date.UTC(year, month - 1, 1)))}
              aria-label="Previous month"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-stone-300 hover:bg-stone-200 dark:border-stone-700 dark:hover:bg-stone-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-serif text-sm font-semibold">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setViewMonth(new Date(Date.UTC(year, month + 1, 1)))}
              aria-label="Next month"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-stone-300 hover:bg-stone-200 dark:border-stone-700 dark:hover:bg-stone-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-stone-500 dark:text-stone-400">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-1.5">
                {wd}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell.day) {
                return <div key={`empty-${idx}`} className="h-10" />;
              }
              const hasEdition = editionsByDate.has(cell.dateStr);
              const isSelected = cell.dateStr === selectedDate;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={!hasEdition}
                  onClick={() => {
                    onSelectDate(cell.dateStr);
                    onClose();
                  }}
                  style={
                    isSelected
                      ? { backgroundColor: accentColor, color: '#ffffff' }
                      : undefined
                  }
                  className={`flex h-10 items-center justify-center rounded-md text-xs tabular-nums transition-colors ${
                    isSelected
                      ? 'cursor-pointer font-semibold'
                      : hasEdition
                        ? 'cursor-pointer border border-stone-300 bg-white font-semibold text-stone-900 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800'
                        : 'cursor-not-allowed text-stone-400 dark:text-stone-600'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>

        {/* Recent Published Editions List */}
        <div className="flex-1 overflow-y-auto border-t border-stone-300 px-5 py-4 dark:border-stone-800">
          <h3 className="text-xs font-semibold text-stone-600 dark:text-stone-400">
            Recent Issues
          </h3>
          {editions.length === 0 ? (
            <p className="mt-4 text-xs text-stone-500">No archived editions available yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-stone-200 dark:divide-stone-800">
              {editions.slice(0, 20).map((ed) => {
                const isActive = ed.editionDate === selectedDate;
                return (
                  <li key={ed.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDate(ed.editionDate);
                        onClose();
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between py-2.5 text-left transition-colors hover:text-stone-950 dark:hover:text-white ${
                        isActive
                          ? 'font-semibold text-stone-950 dark:text-white'
                          : 'text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      <span className="text-sm tabular-nums">
                        {formatEditionDateLabel(ed.editionDate)}
                      </span>
                      <span className="text-xs text-stone-500 tabular-nums dark:text-stone-400">
                        {ed.editionLabel} · {ed.pageCount} pp
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
