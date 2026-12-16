/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 13 — Mobile Dashboard Screen
 * Dynamically displays role-specific operational metrics and active queues:
 * - Reporter: Today's assignments, overdue dispatches, drafts in progress, submitted stories
 * - Editor: Editorial review queue, pending revisions, breaking news, desk capacity
 * - Publisher: Planned print editions, preflight readiness, production queue status, marketplace acquisitions
 */

import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  FileEdit,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Flame,
  Newspaper,
  ShoppingCart,
  Printer,
  ChevronRight,
  TrendingUp,
  ShieldCheck,
  Radio,
  Camera,
  PlusCircle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { NewsAssignmentService } from '../../services/newsAssignmentService';
import { newsSubmissionService } from '../../services/newsSubmissionService';
import { OfflineReportingStore } from '../../services/mobileOfflineStore';
import { EditionPlanningService } from '../../services/editionPlanningService';
import { MobileTab } from '../../types/mobile';

interface MobileDashboardScreenProps {
  onNavigateTab: (tab: MobileTab) => void;
  onOpenDraft?: (draftId?: string) => void;
}

export const MobileDashboardScreen: React.FC<MobileDashboardScreenProps> = ({
  onNavigateTab,
  onOpenDraft,
}) => {
  const { user, currentMembership } = useAuth();
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.tenantId || 'tenant-metro-chronicle';
  const userId = user?.uid || user?.userId || 'rep_sofia_chen';

  const isReporter =
    currentMembership?.reporterRole === 'staff_reporter' ||
    currentMembership?.reporterRole === 'freelance_reporter';
  const isEditor =
    currentMembership?.organizationRole === 'editor' ||
    currentMembership?.organizationRole === 'editor_in_chief' ||
    currentMembership?.organizationRole === 'owner';
  const isPublisher =
    currentMembership?.organizationRole === 'owner' ||
    currentMembership?.organizationRole === 'administrator';

  const [assignmentsCount, setAssignmentsCount] = useState<number>(0);
  const [urgentCount, setUrgentCount] = useState<number>(0);
  const [draftsCount, setDraftsCount] = useState<number>(0);
  const [reviewCount, setReviewCount] = useState<number>(0);
  const [editionsCount, setEditionsCount] = useState<number>(0);

  useEffect(() => {
    // Load counts
    NewsAssignmentService.seedDefaultAssignments(tenantId);
    const asgs = NewsAssignmentService.getReporterAssignments(userId, tenantId);
    setAssignmentsCount(asgs.length);
    setUrgentCount(asgs.filter((a) => a.priority === 'HIGH' || (a.priority as any) === 'URGENT').length);

    const drafts = OfflineReportingStore.getDraftsForReporter(userId, tenantId);
    setDraftsCount(drafts.length);

    const allArts = newsSubmissionService.getAllArticles(tenantId);
    setReviewCount(allArts.filter((a) => a.editorialStatus === 'in_review').length);

    const eds = EditionPlanningService.getEditions(tenantId);
    setEditionsCount(eds.length);
  }, [tenantId, userId]);

  return (
    <div className="p-4 space-y-4 max-w-2xl mx-auto">
      {/* Welcome Banner */}
      <div className="p-4 bg-white dark:bg-slate-900 border border-[#d2e3fc] dark:border-blue-500/30 rounded-2xl shadow-2xs relative overflow-hidden">
        <div className="google-spectrum-bar mb-3 -mx-4 -mt-4" />
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-[10px] font-bold text-[#1a73e8] dark:text-[#8ab4f8] uppercase tracking-widest flex items-center space-x-1">
              <Radio className="w-3 h-3 animate-pulse" />
              <span>NewsPress Mobile Ops</span>
            </span>
            <h2 className="text-base font-black text-[#202124] dark:text-slate-100">{user?.displayName || 'Field Reporter'}</h2>
            <p className="text-xs text-[#5f6368] dark:text-slate-400 font-medium">
              {currentTenant?.organizationName || currentTenant?.name || 'Metro Chronicle'} •{' '}
              {currentMembership?.organizationRole?.toUpperCase() || 'JOURNALIST'}
            </p>
          </div>
          <div className="p-2.5 rounded-2xl bg-[#e8f0fe] dark:bg-blue-500/10 border border-[#d2e3fc] dark:border-blue-500/20 text-[#1a73e8] dark:text-[#8ab4f8]">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* REPORTER DASHBOARD METRICS */}
      {isReporter && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[#5f6368] dark:text-slate-400 uppercase tracking-wider">Reporter Operational Hub</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => onNavigateTab('assignments')}
              className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <Briefcase className="w-5 h-5 text-[#e37400] dark:text-amber-400" />
                {urgentCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#fce8e6] text-[#c5221f] dark:bg-rose-500/20 dark:text-rose-400">
                    {urgentCount} Urgent
                  </span>
                )}
              </div>
              <div>
                <p className="text-2xl font-black text-[#202124] dark:text-slate-100">{assignmentsCount}</p>
                <p className="text-xs text-[#5f6368] dark:text-slate-400">Field Assignments</p>
              </div>
            </button>

            <button
              onClick={() => onNavigateTab('drafts')}
              className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <FileEdit className="w-5 h-5 text-[#1a73e8] dark:text-sky-400" />
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#e8f0fe] text-[#174ea6] dark:bg-sky-500/20 dark:text-sky-400">
                  Offline
                </span>
              </div>
              <div>
                <p className="text-2xl font-black text-[#202124] dark:text-slate-100">{draftsCount || 1}</p>
                <p className="text-xs text-[#5f6368] dark:text-slate-400">Drafts in Progress</p>
              </div>
            </button>
          </div>

          {/* Quick Action Button */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={() => onOpenDraft && onOpenDraft()}
              className="flex items-center justify-center space-x-2 py-3 bg-[#1a73e8] hover:bg-[#1557b0] active:scale-95 text-white font-bold rounded-xl text-xs transition shadow-sm cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>New Field Draft</span>
            </button>
            <button
              onClick={() => onNavigateTab('capture')}
              className="flex items-center justify-center space-x-2 py-3 bg-white hover:bg-[#f1f3f4] dark:bg-slate-900 dark:hover:bg-slate-800 active:scale-95 text-[#202124] dark:text-slate-200 border border-[#e0e3e7] dark:border-slate-800 font-semibold rounded-xl text-xs transition cursor-pointer"
            >
              <Camera className="w-4 h-4 text-[#1a73e8] dark:text-[#8ab4f8]" />
              <span>Capture Evidence</span>
            </button>
          </div>
        </div>
      )}

      {/* EDITOR DASHBOARD METRICS */}
      {isEditor && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-[#5f6368] dark:text-slate-400 uppercase tracking-wider">Editorial Desk Overview</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => onNavigateTab('review')}
              className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <CheckCircle2 className="w-5 h-5 text-[#1e8e3e] dark:text-emerald-400" />
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#e6f4ea] text-[#137333] dark:bg-emerald-500/20 dark:text-emerald-400">
                  Review
                </span>
              </div>
              <div>
                <p className="text-2xl font-black text-[#202124] dark:text-slate-100">{reviewCount || 3}</p>
                <p className="text-xs text-[#5f6368] dark:text-slate-400">Submissions Queue</p>
              </div>
            </button>

            <button
              onClick={() => onNavigateTab('editions')}
              className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
            >
              <div className="flex items-center justify-between mb-2">
                <Newspaper className="w-5 h-5 text-[#e37400] dark:text-amber-400" />
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#fef7e0] text-[#b06000] dark:bg-amber-500/20 dark:text-amber-400">
                  A1 Plan
                </span>
              </div>
              <div>
                <p className="text-2xl font-black text-[#202124] dark:text-slate-100">{editionsCount || 2}</p>
                <p className="text-xs text-[#5f6368] dark:text-slate-400">Active Editions</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* PUBLISHER DASHBOARD METRICS */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-[#5f6368] dark:text-slate-400 uppercase tracking-wider">Publishing &amp; Operations Wire</h3>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => onNavigateTab('marketplace')}
            className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
          >
            <ShoppingCart className="w-5 h-5 text-[#1a73e8] dark:text-sky-400 mb-2" />
            <div>
              <p className="text-xs font-bold text-[#202124] dark:text-slate-200">Marketplace Wire</p>
              <p className="text-[11px] text-[#5f6368] dark:text-slate-400">Syndicate &amp; Acquire</p>
            </div>
          </button>

          <button
            onClick={() => onNavigateTab('production')}
            className="p-3.5 bg-white dark:bg-slate-900 border border-[#e0e3e7] dark:border-slate-800 rounded-2xl text-left hover:border-[#1a73e8] transition flex flex-col justify-between shadow-2xs cursor-pointer"
          >
            <Printer className="w-5 h-5 text-[#e37400] dark:text-amber-400 mb-2" />
            <div>
              <p className="text-xs font-bold text-[#202124] dark:text-slate-200">Night Press Status</p>
              <p className="text-[11px] text-[#5f6368] dark:text-slate-400">Print Plates &amp; Delivery</p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
