/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Public Suggestions & Feature Requests Roadmap Board
 * Embedded on ContactPage (/contact?tab=roadmap) with filtering, upvoting, and admin triage.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowBigUp,
  CheckCircle2,
  Clock,
  Hammer,
  Lightbulb,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import {
  FeedbackRoadmapService,
  ROADMAP_MODULES,
} from '../../services/feedbackRoadmapService';
import {
  FeatureSuggestion,
  FeatureSuggestionStatus,
  FeatureSuggestionType,
} from '../../types/communication';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export interface FeedbackRoadmapBoardProps {
  onRequestNewIdea: (defaultType: 'Product Suggestion' | 'Feature Request') => void;
  refreshSignal?: number;
}

const STATUS_META: Record<
  FeatureSuggestionStatus,
  { label: string; colorClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  under_review: {
    label: 'Under Review',
    colorClass: 'text-[#5f6368] dark:text-[#bdc1c6]',
    icon: Clock,
  },
  planned: {
    label: 'Planned',
    colorClass: 'text-[#1a73e8] dark:text-[#8ab4f8]',
    icon: Sparkles,
  },
  in_progress: {
    label: 'In Progress',
    colorClass: 'text-[#b06000] dark:text-[#fdd663]',
    icon: Hammer,
  },
  shipped: {
    label: 'Shipped',
    colorClass: 'text-[#137333] dark:text-[#81c995]',
    icon: CheckCircle2,
  },
  declined: {
    label: 'Archived',
    colorClass: 'text-[#c5221f] dark:text-[#f28b82]',
    icon: XCircle,
  },
};

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const FeedbackRoadmapBoard: React.FC<FeedbackRoadmapBoardProps> = ({
  onRequestNewIdea,
  refreshSignal = 0,
}) => {
  const { user, firebaseUser, isPlatformAdmin } = useAuth();
  const { currentTenant } = useTenant();

  const [items, setItems] = useState<FeatureSuggestion[]>([]);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  const [typeFilter, setTypeFilter] = useState<'all' | FeatureSuggestionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeatureSuggestionStatus>('all');
  const [moduleFilter, setModuleFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'votes' | 'newest'>('votes');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [adminStatus, setAdminStatus] = useState<FeatureSuggestionStatus>('planned');
  const [adminResponse, setAdminResponse] = useState('');

  const loadItems = async () => {
    setIsLoading(true);
    try {
      const res = await FeedbackRoadmapService.listRoadmapItems();
      setItems(res.items);
      setVotedIds(res.votedIds);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadItems();
  }, [refreshSignal, firebaseUser?.uid]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (moduleFilter !== 'all' && item.module !== moduleFilter) return false;
        if (q) {
          return (
            item.title.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.module.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return (
          b.upvotesCount - a.upvotesCount ||
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
  }, [items, typeFilter, statusFilter, moduleFilter, sortBy, searchQuery]);

  const handleToggleVote = async (requestId: string) => {
    const res = await FeedbackRoadmapService.toggleUpvote(
      requestId,
      firebaseUser?.uid || user?.uid
    );
    setItems((prev) => prev.map((i) => (i.requestId === requestId ? res.item : i)));
    setVotedIds((prev) => {
      const next = new Set(prev);
      if (res.hasVoted) next.add(requestId);
      else next.delete(requestId);
      return next;
    });
  };

  const handleSaveAdminTriage = async (item: FeatureSuggestion) => {
    const updated = await FeedbackRoadmapService.updateStatus({
      requestId: item.requestId,
      status: adminStatus,
      officialResponse: adminResponse,
      tenantId: currentTenant?.tenantId,
      actorEmail: user?.email,
      platformRole: user?.platformRole,
    });
    setItems((prev) => prev.map((i) => (i.requestId === item.requestId ? updated : i)));
    setEditingId(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-[#202124] dark:text-[#f8f9fa]">
            Product Suggestions &amp; Feature Roadmap
          </h2>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            Browse publisher ideas, upvote priorities for upcoming releases, or propose a new capability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            onClick={() => onRequestNewIdea('Product Suggestion')}
            className="whitespace-nowrap"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Submit Suggestion</span>
          </Button>
          <Button
            onClick={() => onRequestNewIdea('Feature Request')}
            className="whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Request Feature</span>
          </Button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search feature requests, suggestions, or modules..."
              className="pl-9"
            />
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 py-2 text-xs font-medium text-[#202124] dark:text-[#f8f9fa]"
          >
            <option value="all">All Platform Modules</option>
            {ROADMAP_MODULES.map((mod) => (
              <option key={mod} value={mod}>
                {mod}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'votes' | 'newest')}
            className="rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 py-2 text-xs font-medium text-[#202124] dark:text-[#f8f9fa]"
          >
            <option value="votes">Sort: Top Voted</option>
            <option value="newest">Sort: Newest First</option>
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#f1f3f4] dark:bg-[#1a1c1e]">
            {(
              [
                { id: 'all', label: 'All Types' },
                { id: 'feature_request', label: 'Feature Requests' },
                { id: 'suggestion', label: 'Suggestions' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t.id
                    ? 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                    : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#f1f3f4] dark:bg-[#1a1c1e]">
            {(
              [
                { id: 'all', label: 'All Statuses' },
                { id: 'under_review', label: 'Under Review' },
                { id: 'planned', label: 'Planned' },
                { id: 'in_progress', label: 'In Progress' },
                { id: 'shipped', label: 'Shipped' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStatusFilter(s.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === s.id
                    ? 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                    : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Roadmap Items List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-28 rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] animate-pulse"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-10 text-center space-y-2.5">
          <p className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
            No suggestions or feature requests match your filter
          </p>
          <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
            Clear your filters or share a new workflow idea with the YouPress engineering team.
          </p>
          <div className="pt-2">
            <Button onClick={() => onRequestNewIdea('Feature Request')}>
              Submit Feature Request
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const hasVoted = votedIds.has(item.requestId);
            const meta = STATUS_META[item.status] || STATUS_META.under_review;
            const StatusIcon = meta.icon;
            const isEditing = editingId === item.requestId;

            return (
              <div
                key={item.requestId}
                className="bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl p-4 sm:p-5 flex items-start gap-4"
              >
                {/* Upvote Control */}
                <button
                  type="button"
                  onClick={() => void handleToggleVote(item.requestId)}
                  aria-pressed={hasVoted}
                  aria-label={hasVoted ? `Remove upvote (${item.upvotesCount})` : `Upvote (${item.upvotesCount})`}
                  className={`min-w-[56px] py-2 px-2.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer shrink-0 ${
                    hasVoted
                      ? 'bg-[#e8f0fe] dark:bg-[#173054] border-[#1a73e8] dark:border-[#8ab4f8] text-[#1a73e8] dark:text-[#8ab4f8]'
                      : 'bg-[#f8fafd] dark:bg-[#1a1c1e] border-[#dadce0] dark:border-[#3c4043] text-[#3c4043] dark:text-[#dadce0] hover:border-[#1a73e8]'
                  }`}
                >
                  <ArrowBigUp className={`w-5 h-5 ${hasVoted ? 'fill-current' : ''}`} />
                  <span className="text-xs font-bold tabular-nums">{item.upvotesCount}</span>
                </button>

                {/* Main Content */}
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums">
                      <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
                        {item.type === 'feature_request' ? 'Feature Request' : 'Suggestion'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.module}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatShortDate(item.createdAt)}</span>
                      {item.authorOrganization && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.authorOrganization}</span>
                        </>
                      )}
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${meta.colorClass}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      <span>{meta.label}</span>
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                    {item.title}
                  </h3>

                  <p className="text-sm text-[#3c4043] dark:text-[#dadce0] leading-relaxed">
                    {item.description}
                  </p>

                  {item.officialResponse && !isEditing && (
                    <div className="p-3 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] text-xs space-y-1">
                      <div className="font-semibold text-[#1a73e8] dark:text-[#8ab4f8] flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Product Desk Update</span>
                      </div>
                      <p className="text-[#3c4043] dark:text-[#dadce0]">{item.officialResponse}</p>
                    </div>
                  )}

                  {isPlatformAdmin && (
                    <div className="pt-1">
                      {isEditing ? (
                        <div className="p-3 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] space-y-2.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={adminStatus}
                              onChange={(e) =>
                                setAdminStatus(e.target.value as FeatureSuggestionStatus)
                              }
                              className="rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] px-2.5 py-1.5 text-xs text-[#202124] dark:text-[#f8f9fa]"
                            >
                              <option value="under_review">Under Review</option>
                              <option value="planned">Planned</option>
                              <option value="in_progress">In Progress</option>
                              <option value="shipped">Shipped</option>
                              <option value="declined">Archived</option>
                            </select>
                            <Input
                              value={adminResponse}
                              onChange={(e) => setAdminResponse(e.target.value)}
                              placeholder="Official product desk response..."
                              className="sm:col-span-2"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="secondary"
                              type="button"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              onClick={() => void handleSaveAdminTriage(item)}
                            >
                              Save Status
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.requestId);
                            setAdminStatus(item.status);
                            setAdminResponse(item.officialResponse || '');
                          }}
                          className="text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline cursor-pointer"
                        >
                          Update Status &amp; Response
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
