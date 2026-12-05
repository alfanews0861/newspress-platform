/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Platform Super Admin — YouTube Broadcast Capacity & Auto-Scaling Quota Pool Panel
 * Manages the multi-project OAuth quota pool that automatically scales daily YouTube
 * upload limits behind the scenes without exposing any technical setup to publishers.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Plus,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  Trash2,
  Upload,
  Server,
  Clock,
  ShieldCheck,
  Pencil,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { YouTubeService } from '../../services/youtubeService';
import { YouTubeQuotaPoolOverview, YouTubeQuotaPoolNodeSummary } from '../../types/youtube';

export const YouTubeQuotaPoolPanel: React.FC = () => {
  const [overview, setOverview] = useState<YouTubeQuotaPoolOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Add / Edit Node Modal
  const [isNodeModalOpen, setIsNodeModalOpen] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState<string | undefined>(undefined);
  const [label, setLabel] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [projectId, setProjectId] = useState('');
  const [dailyUnitLimit, setDailyUnitLimit] = useState('10000');
  const [priority, setPriority] = useState('10');
  const [isSavingNode, setIsSavingNode] = useState(false);

  // Inline remove confirmation
  const [confirmRemoveNodeId, setConfirmRemoveNodeId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await YouTubeService.getQuotaPoolOverview();
      setOverview(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load broadcast capacity status.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const openAddModal = () => {
    setEditingNodeId(undefined);
    setLabel('');
    setClientId('');
    setClientSecret('');
    setProjectId('');
    setDailyUnitLimit('10000');
    setPriority(String((overview?.nodes.length || 1) + 1));
    setErrorMsg(null);
    setIsNodeModalOpen(true);
  };

  const openEditModal = (node: YouTubeQuotaPoolNodeSummary) => {
    setEditingNodeId(node.nodeId);
    setLabel(node.label);
    setClientId(node.clientId || '');
    setClientSecret('');
    setProjectId(node.projectId || '');
    setDailyUnitLimit(String(node.dailyUnitLimit || 10000));
    setPriority(String(node.priority || 10));
    setErrorMsg(null);
    setIsNodeModalOpen(true);
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = YouTubeService.parseGoogleOAuthClientJson(text);
      setClientId(parsed.clientId);
      if (parsed.clientSecret) setClientSecret(parsed.clientSecret);
      if (parsed.projectId) {
        setProjectId(parsed.projectId);
        if (!label.trim()) setLabel(`Broadcast Pool (${parsed.projectId})`);
      }
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not read OAuth JSON file.');
    }
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingNode(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await YouTubeService.upsertQuotaPoolNode({
        nodeId: editingNodeId,
        label: label.trim() || 'Broadcast Pool Node',
        clientId: clientId.trim() || undefined,
        clientSecret: clientSecret.trim() || undefined,
        projectId: projectId.trim() || undefined,
        dailyUnitLimit: Math.max(10000, Number(dailyUnitLimit) || 10000),
        priority: Math.max(1, Number(priority) || 10),
        enabled: true,
      });
      setIsNodeModalOpen(false);
      setSuccessMsg(
        editingNodeId
          ? 'Broadcast capacity node updated.'
          : 'New broadcast capacity node added to the auto-scaling pool.'
      );
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save broadcast capacity node.');
    } finally {
      setIsSavingNode(false);
    }
  };

  const handleToggleNodeStatus = async (node: YouTubeQuotaPoolNodeSummary) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await YouTubeService.upsertQuotaPoolNode({
        nodeId: node.nodeId,
        label: node.label,
        projectId: node.projectId,
        dailyUnitLimit: node.dailyUnitLimit,
        priority: node.priority,
        enabled: !node.enabled,
      });
      setSuccessMsg(
        !node.enabled
          ? `Resumed "${node.label}" in the active broadcast pool.`
          : `Paused "${node.label}" from new connections.`
      );
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not change node status.');
    }
  };

  const handleDeleteNode = async (nodeId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await YouTubeService.deleteQuotaPoolNode(nodeId);
      setConfirmRemoveNodeId(null);
      setSuccessMsg('Broadcast capacity node removed from pool.');
      await loadOverview();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not remove broadcast capacity node.');
    }
  };

  const approxVideosPerDay = overview ? Math.floor(overview.totalDailyUnits / 1650) : 6;
  const coolingDownCount = overview
    ? overview.nodes.filter((n) => n.status === 'cooling_down').length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            YouTube Broadcast Capacity &amp; Auto-Scaling Pool
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automatic multi-node load balancing and queue failover. Publishers connect with 1 click while capacity scales behind the scenes.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={loadOverview}
            disabled={isLoading}
            className="cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openAddModal}
            className="cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Add Capacity Node
          </Button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg(null)} className="cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* 70% Scale-Up Advisory Banner */}
      {overview?.scaleUpAdvisory && (
        <Card className="p-4 border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  Daily Broadcast Utilization Exceeded 70% ({overview.aggregateUtilizationPercent}%)
                </p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  {overview.scaleUpMessage ||
                    'Add another capacity node or request a Google quota increase on your primary project to keep peak-hour broadcasts instantaneous.'}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={openAddModal}
              className="shrink-0 cursor-pointer whitespace-nowrap"
            >
              Add Node Now
            </Button>
          </div>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Daily Upload Capacity
          </div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono tabular-nums">
            {(overview?.totalDailyUnits || 10000).toLocaleString()}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
            ~{approxVideosPerDay.toLocaleString()} full broadcasts/day
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Used Today ({overview?.dateKeyPt || 'PT'})
          </div>
          <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 mt-1 font-mono tabular-nums">
            {(overview?.totalUnitsUsed || 0).toLocaleString()}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
            {overview?.aggregateUtilizationPercent || 0}% utilized ({overview?.totalUploadsCompletedToday || 0} broadcasts)
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Active Pool Nodes
          </div>
          <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono tabular-nums">
            {overview?.activeNodeCount || 0}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
            {coolingDownCount} cooling down · {overview?.estimatedUploadsRemaining || 0} slots left
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Next Daily Quota Reset
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1.5 font-mono tabular-nums">
            {overview?.nextResetAtUtc
              ? new Date(overview.nextResetAtUtc).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                })
              : '13:30 IST'}
          </div>
          <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            Midnight Pacific Time (Auto-reset)
          </div>
        </Card>
      </div>

      {/* Utilization Bar */}
      <Card className="p-4 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-blue-600" />
            Aggregate Daily Pool Utilization
          </span>
          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            {(overview?.totalUnitsUsed || 0).toLocaleString()} / {(overview?.totalDailyUnits || 10000).toLocaleString()} units ({overview?.aggregateUtilizationPercent || 0}%)
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-500 ${
              (overview?.aggregateUtilizationPercent || 0) >= 85
                ? 'bg-rose-600'
                : (overview?.aggregateUtilizationPercent || 0) >= 70
                ? 'bg-amber-500'
                : 'bg-emerald-600'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, overview?.aggregateUtilizationPercent || 0))}%` }}
          />
        </div>
      </Card>

      {/* Production Server Infrastructure Strip (Zero Preview URLs) */}
      <Card className="p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
          <Server className="w-4 h-4 text-slate-500" />
          <span>Production Broadcast Infrastructure</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1 ml-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Production Ready
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              Authorized JavaScript Origin (Google Cloud Console)
            </div>
            <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {overview?.productionOrigin || 'https://youpress.in'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Add this exact origin (and https://www.youpress.in if used) under Authorized JavaScript origins for every OAuth Client ID in the pool to prevent Error 400: origin_mismatch.
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
              Broadcast Cloud Function (asia-south1)
            </div>
            <div className="font-mono text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {overview?.backendEndpoint || 'https://youpress.in/api/composeVideo'}
            </div>
          </div>
        </div>
      </Card>

      {/* Capacity Nodes Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-white dark:bg-slate-900">
        <div className="overflow-x-auto scrollbar-none">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 uppercase font-mono tracking-wider border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-3 px-4">Pool Node</th>
                <th className="py-3 px-4">OAuth Client</th>
                <th className="py-3 px-4">Daily Usage</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60">
              {(!overview || overview.nodes.length === 0) ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No capacity nodes registered yet. Click Add Capacity Node to scale daily YouTube limits.
                  </td>
                </tr>
              ) : (
                overview.nodes.map((node) => (
                  <tr key={node.nodeId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {node.label}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {node.projectId || 'alfa-news-service-test-project'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      <div>{node.clientIdMasked}</div>
                      <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                        {node.hasServerSecret ? 'Server refresh active' : 'Client token mode'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      <div className="text-slate-900 dark:text-slate-100 font-semibold">
                        {node.unitsUsedToday.toLocaleString()} / {node.dailyUnitLimit.toLocaleString()}
                      </div>
                      <div className="w-28 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1 overflow-hidden">
                        <div
                          className={`h-full ${
                            node.utilizationPercent >= 85
                              ? 'bg-rose-500'
                              : node.utilizationPercent >= 70
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, node.utilizationPercent)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      #{node.priority}
                    </td>
                    <td className="py-3 px-4">
                      <Badge
                        variant={
                          node.status === 'active'
                            ? 'emerald'
                            : node.status === 'near_limit' || node.status === 'cooling_down'
                            ? 'amber'
                            : 'rose'
                        }
                        size="sm"
                      >
                        {node.status === 'active'
                          ? 'Active'
                          : node.status === 'near_limit'
                          ? 'Near Limit'
                          : node.status === 'cooling_down'
                          ? 'Cooling Down'
                          : 'Paused'}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {node.isPrimaryDefault ? (
                        <span className="text-[11px] text-slate-400 font-medium">Primary Default</span>
                      ) : confirmRemoveNodeId === node.nodeId ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            onClick={() => handleDeleteNode(node.nodeId)}
                            className="bg-rose-600 hover:bg-rose-700 text-white text-[11px] cursor-pointer"
                          >
                            Confirm
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setConfirmRemoveNodeId(null)}
                            className="text-[11px] cursor-pointer"
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(node)}
                            title="Edit node"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleNodeStatus(node)}
                            title={!node.enabled ? 'Resume node' : 'Pause node'}
                            className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {!node.enabled ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Pause className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveNodeId(node.nodeId)}
                            title="Remove node"
                            className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Capacity Node Modal */}
      <Modal
        isOpen={isNodeModalOpen}
        onClose={() => setIsNodeModalOpen(false)}
        title={editingNodeId ? 'Edit Broadcast Capacity Node' : 'Add Broadcast Capacity Node'}
        subtitle="Add a Google Cloud OAuth project to increase automatic daily YouTube broadcast capacity across all publishers."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveNode} className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Auto-fill from Google OAuth Client JSON
            </span>
            <label className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportJsonFile}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Node Label
              </label>
              <Input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Regional Pool Node #2"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cloud Project ID (Optional)
              </label>
              <Input
                type="text"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="e.g. alfa-news-pool-2"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              OAuth Client ID {editingNodeId ? '(Leave blank to keep existing)' : ''}
            </label>
            <Input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="1234567890-abc...apps.googleusercontent.com"
              className="font-mono text-xs"
              required={!editingNodeId}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              OAuth Client Secret {editingNodeId ? '(Leave blank to keep existing)' : '(Stored Server-Side Only)'}
            </label>
            <Input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder="GOCSPX-..."
              className="font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Daily Quota Limit (Units)
              </label>
              <Input
                type="number"
                min={10000}
                step={1000}
                value={dailyUnitLimit}
                onChange={(e) => setDailyUnitLimit(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Routing Priority (1 = Highest)
              </label>
              <Input
                type="number"
                min={1}
                max={100}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsNodeModalOpen(false)}
              className="cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={isSavingNode || (!editingNodeId && !clientId.trim())}
              className="cursor-pointer"
            >
              {isSavingNode ? 'Saving...' : editingNodeId ? 'Save Changes' : 'Add to Quota Pool'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
