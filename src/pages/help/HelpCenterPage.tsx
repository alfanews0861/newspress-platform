/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Help & Support Center
 * Route: /help (and /support)
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  LifeBuoy,
  Search,
  MessageSquare,
  ChevronRight,
  ChevronDown,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  BookOpen,
  ArrowRight,
  Mail,
  Play,
} from 'lucide-react';
import { BroadcastGuidePlayer } from '../../components/guide/BroadcastGuidePlayer';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import {
  HELP_ARTICLES,
  HELP_CATEGORIES,
  HelpArticle,
} from '../../services/helpKnowledgeService';
import { CustomerSupportService } from '../../services/customerSupportService';
import {
  SupportCase,
  SupportCaseSeverity,
  SupportCategory,
} from '../../types/platformPhase17';

export interface HelpCenterPageProps {
  onNavigate?: (href: string) => void;
}

export const HelpCenterPage: React.FC<HelpCenterPageProps> = ({ onNavigate }) => {
  const { user, isPlatformAdmin } = useAuth();
  const { currentTenant } = useTenant();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(
    HELP_ARTICLES[0]?.id || null
  );

  // Quick-ask bar that launches the live Help Desk chat
  const [quickQuestion, setQuickQuestion] = useState('');

  // Support Tickets
  const [tickets, setTickets] = useState<SupportCase[]>([]);
  const [isNewTicketOpen, setIsNewTicketOpen] = useState(false);
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketCategory, setTicketCategory] =
    useState<SupportCategory>('GENERAL');
  const [ticketSeverity, setTicketSeverity] =
    useState<SupportCaseSeverity>('SEV3_MEDIUM');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketNotice, setTicketNotice] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const loadTickets = () => {
    if (!user) return;
    const list = CustomerSupportService.getCasesForUser({
      userId: user.uid,
      tenantId: currentTenant?.tenantId || 'tenant-metro-chronicle',
      isPlatformOrSupportAdmin: !!isPlatformAdmin,
    });
    setTickets(list);
  };

  useEffect(() => {
    loadTickets();
  }, [user, currentTenant]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HELP_ARTICLES.filter((article) => {
      if (selectedCategory !== 'ALL' && article.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        article.title.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q) ||
        article.keywords.some((k) => k.toLowerCase().includes(q)) ||
        article.steps.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory]);

  const openHelpChat = (prompt?: string) => {
    window.dispatchEvent(
      new CustomEvent('newspress_open_help_chat', {
        detail: prompt ? { prompt } : undefined,
      })
    );
  };

  const handleCreateTicket = (e: React.FormEvent) => {
    e.preventDefault();
    setTicketError(null);
    setTicketNotice(null);
    try {
      const created = CustomerSupportService.createCase({
        tenantId: currentTenant?.tenantId || 'tenant-metro-chronicle',
        tenantName: currentTenant?.organizationName || 'NewsPress Publisher',
        requesterUserId: user?.uid || 'user-editor',
        requesterEmail: user?.email || 'editor@newspress.in',
        requesterName: user?.displayName || 'Newsroom Editor',
        title: ticketTitle.trim(),
        category: ticketCategory,
        severity: ticketSeverity,
        initialMessage: ticketMessage.trim(),
      });
      setIsNewTicketOpen(false);
      setTicketTitle('');
      setTicketMessage('');
      setTicketNotice(`Support ticket #${created.caseId} has been created.`);
      loadTickets();
    } catch (err: any) {
      setTicketError(err?.message || 'Unable to create support ticket.');
    }
  };

  const navigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.dispatchEvent(new CustomEvent('navigate', { detail: path }));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1a73e8] to-[#1557b0] text-white p-6 sm:p-8 shadow-sm">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
            <LifeBuoy className="w-3.5 h-3.5" />
            <span>NewsPress Help &amp; Support Center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            How can we help your newsroom today?
          </h1>
          <p className="text-sm text-white/90">
            Search step-by-step editorial guides, ask the live Help Desk, or open a
            support ticket with our operations team.
          </p>

          {/* Search & Quick Ask Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5f6368] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search guides (e.g., 8-column layout, GSTIN, Broadcast Studio)..."
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-white text-[#202124] placeholder-[#5f6368] text-sm focus:outline-none focus:ring-2 focus:ring-white/60"
              />
            </div>
            <button
              type="button"
              onClick={() => openHelpChat(quickQuestion || searchQuery || undefined)}
              className="h-11 px-5 rounded-xl bg-[#202124] hover:bg-[#303134] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Ask Help Desk</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="h-11 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
            >
              <Mail className="w-4 h-4" />
              <span>Contact Us</span>
            </button>
          </div>
        </div>
      </div>

      {/* Featured Broadcast Studio Video Walkthrough */}
      <section aria-label="Broadcast Studio Video Walkthrough" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-2">
              <Play className="w-4 h-4 text-[#ea4335]" />
              <span>Video Walkthroughs</span>
            </h2>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              Hosted on YouTube in both 16:9 landscape and 9:16 short formats with Telugu narration, English captions, and Indian language options.
            </p>
          </div>
        </div>
        <BroadcastGuidePlayer
          initialFormat="16:9"
          initialLanguage="te"
          showStudioCta
          onOpenStudio={() => navigate('/newsroom/youtube-studio')}
        />
      </section>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory('ALL')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
            selectedCategory === 'ALL'
              ? 'bg-[#1a73e8] text-white'
              : 'bg-white dark:bg-[#242629] text-[#5f6368] dark:text-[#bdc1c6] border border-[#e0e3e7] dark:border-[#3c4043] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135]'
          }`}
        >
          All Topics ({HELP_ARTICLES.length})
        </button>
        {HELP_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setSelectedCategory(category)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategory === category
                ? 'bg-[#1a73e8] text-white'
                : 'bg-white dark:bg-[#242629] text-[#5f6368] dark:text-[#bdc1c6] border border-[#e0e3e7] dark:border-[#3c4043] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135]'
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Guides & FAQs */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#1a73e8]" />
              <span>Editorial &amp; Platform Guides</span>
            </h2>
            <span className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              {filteredArticles.length} guide{filteredArticles.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredArticles.length === 0 ? (
            <Card className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#202124] dark:text-[#f8f9fa]">
                No guides matched &ldquo;{searchQuery}&rdquo;.
              </p>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                Ask our live Help Desk for step-by-step assistance.
              </p>
              <div>
                <Button
                  size="sm"
                  onClick={() => openHelpChat(searchQuery)}
                  className="inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ask Help Desk</span>
                </Button>
              </div>
            </Card>
          ) : (
            filteredArticles.map((article: HelpArticle) => {
              const isExpanded = expandedArticleId === article.id;
              return (
                <Card
                  key={article.id}
                  className="overflow-hidden border border-[#e0e3e7] dark:border-[#3c4043]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedArticleId(isExpanded ? null : article.id)
                    }
                    className="w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-[#f8fafd] dark:hover:bg-[#2a2d31] transition-colors cursor-pointer"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="blue" className="text-[10px]">
                          {article.category}
                        </Badge>
                      </div>
                      <h3 className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                        {article.title}
                      </h3>
                      <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                        {article.summary}
                      </p>
                    </div>
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-[#5f6368] shrink-0 mt-1" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[#5f6368] shrink-0 mt-1" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1e2023] space-y-3">
                      <ol className="space-y-2 text-xs sm:text-[13px] text-[#3c4043] dark:text-[#dadce0] list-decimal list-inside">
                        {article.steps.map((step, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          size="sm"
                          onClick={() => navigate(article.routePath)}
                          className="inline-flex items-center gap-1.5"
                        >
                          <span>{article.routeLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openHelpChat(article.title)}
                          className="inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Ask about this</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })
          )}
        </div>

        {/* Right Column: Live Help Desk Card + Support Tickets */}
        <div className="space-y-4">
          {/* Interactive Quick-Ask Card */}
          <Card className="p-4 space-y-3 border border-[#e0e3e7] dark:border-[#3c4043]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                  Live Help Desk
                </h3>
                <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                  Instant answers &amp; workflow guidance
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                openHelpChat(quickQuestion || undefined);
              }}
              className="space-y-2"
            >
              <Input
                value={quickQuestion}
                onChange={(e) => setQuickQuestion(e.target.value)}
                placeholder="Type a question..."
              />
              <Button type="submit" className="w-full justify-center">
                Start Help Chat
              </Button>
            </form>
          </Card>

          {/* Support Tickets Card */}
          <Card className="p-4 space-y-3 border border-[#e0e3e7] dark:border-[#3c4043]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa]">
                  My Support Tickets
                </h3>
                <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                  Operations &amp; billing escalations
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setIsNewTicketOpen(true)}
                className="inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Ticket</span>
              </Button>
            </div>

            {ticketNotice && (
              <div className="p-2.5 rounded-xl bg-[#e6f4ea] dark:bg-[#13331c] text-[#137333] dark:text-[#81c995] text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{ticketNotice}</span>
              </div>
            )}

            {tickets.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                No support tickets yet for {currentTenant?.organizationName || 'your organization'}.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {tickets.slice(0, 6).map((c) => (
                  <div
                    key={c.caseId}
                    className="p-3 rounded-xl bg-[#f8fafd] dark:bg-[#1a1c1e] border border-[#e0e3e7] dark:border-[#3c4043] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-[#5f6368] dark:text-[#9aa0a6]">
                        #{c.caseId}
                      </span>
                      <Badge
                        variant={
                          c.status === 'RESOLVED' || c.status === 'CLOSED'
                            ? 'emerald'
                            : c.status === 'OPEN'
                            ? 'amber'
                            : 'blue'
                        }
                        className="text-[10px]"
                      >
                        {c.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <div className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa] line-clamp-2">
                      {c.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>SLA {c.slaHours}h</span>
                      </span>
                      <span>{c.messages.length} message{c.messages.length === 1 ? '' : 's'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isPlatformAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin/support')}
                className="w-full pt-2 border-t border-[#e0e3e7] dark:border-[#3c4043] text-xs font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>Open Support Operations Console</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </Card>
        </div>
      </div>

      {/* New Support Ticket Modal */}
      <Modal
        isOpen={isNewTicketOpen}
        onClose={() => setIsNewTicketOpen(false)}
        title="Open a Support Ticket"
      >
        <form onSubmit={handleCreateTicket} className="space-y-4">
          {ticketError && (
            <div className="p-3 rounded-xl bg-[#fce8e6] dark:bg-[#3c1816] text-[#c5221f] dark:text-[#f28b82] text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{ticketError}</span>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
              Subject
            </label>
            <Input
              required
              value={ticketTitle}
              onChange={(e) => setTicketTitle(e.target.value)}
              placeholder="Brief summary of the issue"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                Category
              </label>
              <Select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value as SupportCategory)}
                options={[
                  { value: 'GENERAL', label: 'General Editorial Help' },
                  { value: 'EDITION_PRODUCTION', label: 'Edition & Print Production' },
                  { value: 'BILLING_SUBSCRIPTION', label: 'Billing & Subscription' },
                  { value: 'MARKETPLACE_PAYOUT', label: 'Marketplace & Payouts' },
                  { value: 'API_WEBHOOK', label: 'API & Webhooks' },
                  { value: 'ACCESS_RBAC', label: 'Access & Permissions' },
                  { value: 'DATA_INTEGRITY', label: 'Data & Account Integrity' },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                Severity
              </label>
              <Select
                value={ticketSeverity}
                onChange={(e) =>
                  setTicketSeverity(e.target.value as SupportCaseSeverity)
                }
                options={[
                  { value: 'SEV4_LOW', label: 'Low (72h SLA)' },
                  { value: 'SEV3_MEDIUM', label: 'Medium (24h SLA)' },
                  { value: 'SEV2_HIGH', label: 'High (4h SLA)' },
                  { value: 'SEV1_CRITICAL', label: 'Critical (1h SLA)' },
                ]}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
              Details
            </label>
            <textarea
              required
              rows={4}
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              placeholder="Describe the steps, edition ID, or error details..."
              className="w-full rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 py-2 text-sm text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsNewTicketOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Submit Ticket</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
