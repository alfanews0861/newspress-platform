/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Developer Portal — Webhook Delivery Logs & Replay Console
 * Phase 15 Implementation
 */

import React, { useState, useEffect } from 'react';
import {
  Activity,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  AlertOctagon,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { useTenant } from '../../hooks/useTenant';
import { webhookDispatcherService } from '../../services/webhookDispatcherService';
import { WebhookDelivery } from '../../types/enterpriseApi';

export const WebhookDeliveriesPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.tenantId || 'tenant-metro-chronicle';

  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [inspectingDelivery, setInspectingDelivery] = useState<WebhookDelivery | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replaySuccessMessage, setReplaySuccessMessage] = useState<string | null>(null);

  const loadDeliveries = () => {
    const list = webhookDispatcherService.listDeliveries(tenantId, 100);
    setDeliveries(list);
  };

  useEffect(() => {
    loadDeliveries();
  }, [tenantId]);

  const handleReplay = (deliveryId: string) => {
    setIsReplaying(true);
    setReplaySuccessMessage(null);
    try {
      const replayed = webhookDispatcherService.replayDelivery(
        deliveryId,
        tenantId,
        'user-console-admin'
      );
      setReplaySuccessMessage(`Replay delivery queued successfully (ID: ${replayed.deliveryId})`);
      loadDeliveries();
      setTimeout(() => setReplaySuccessMessage(null), 4000);
    } catch (err: any) {
      setReplaySuccessMessage(err.message || 'Failed to replay webhook delivery.');
    } finally {
      setIsReplaying(false);
    }
  };

  const getStatusBadge = (status: WebhookDelivery['status']) => {
    switch (status) {
      case 'DELIVERED':
        return (
          <Badge variant="emerald">
            <CheckCircle2 className="w-3 h-3 mr-1 inline" />
            DELIVERED
          </Badge>
        );
      case 'RETRY_SCHEDULED':
        return (
          <Badge variant="amber">
            <Clock className="w-3 h-3 mr-1 inline" />
            RETRY_SCHEDULED
          </Badge>
        );
      case 'DEAD_LETTER':
        return (
          <Badge variant="rose">
            <AlertOctagon className="w-3 h-3 mr-1 inline" />
            DEAD_LETTER
          </Badge>
        );
      case 'FAILED':
        return (
          <Badge variant="rose">
            <XCircle className="w-3 h-3 mr-1 inline" />
            FAILED
          </Badge>
        );
      default:
        return <Badge variant="blue">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Webhook Delivery History & Event Replay"
        subtitle="Inspect outbound HTTP response codes, latency diagnostics, retry schedules, and dead-letter event queues."
        actions={
          <Button variant="outline" onClick={loadDeliveries}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh Log
          </Button>
        }
      />

      {replaySuccessMessage && (
        <div className="p-3 bg-[#e6f4ea] dark:bg-emerald-950/50 border border-[#a8dab5] dark:border-emerald-800 rounded-xl text-sm text-[#137333] dark:text-emerald-200 flex items-center justify-between">
          <span>{replaySuccessMessage}</span>
        </div>
      )}

      {/* Deliveries Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-[#e0e3e7] dark:divide-[#3c4043]">
            <thead className="bg-[#f8fafd] dark:bg-[#242629]">
              <tr>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Delivery ID & Event</th>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Destination URL</th>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Status</th>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">HTTP Status</th>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Attempts</th>
                <th className="px-6 py-3.5 text-left text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Timestamp</th>
                <th className="px-6 py-3.5 text-right text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e0e3e7] dark:divide-[#3c4043] text-sm">
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-[#5f6368] dark:text-[#9aa0a6]">
                    <Activity className="w-8 h-8 mx-auto mb-2 text-[#80868b]" />
                    No webhook deliveries have been dispatched yet. Send a test ping from Webhooks page.
                  </td>
                </tr>
              ) : (
                deliveries.map((del) => (
                  <tr key={del.deliveryId} className="hover:bg-[#f8fafd] dark:hover:bg-[#242629] transition">
                    <td className="px-6 py-4">
                      <div className="font-mono text-xs text-[#1a73e8] dark:text-[#8ab4f8] font-bold">{del.eventType}</div>
                      <div className="font-mono text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-0.5">{del.deliveryId}</div>
                      {del.isReplay && (
                        <span className="text-[10px] bg-[#e8f0fe] dark:bg-[#1a73e8]/20 text-[#174ea6] dark:text-[#8ab4f8] border border-[#d2e3fc] dark:border-[#1a73e8]/40 px-1.5 py-0.5 rounded font-mono mt-1 inline-block">
                          REPLAY
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <div className="text-xs font-mono text-black dark:text-white truncate max-w-xs" title={del.destinationUrl}>
                        {del.destinationUrl}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      {getStatusBadge(del.status)}
                    </td>

                    <td className="px-6 py-4">
                      {del.responseStatusCode ? (
                        <span
                          className={`font-mono text-xs font-bold ${
                            del.responseStatusCode >= 200 && del.responseStatusCode < 300
                              ? 'text-[#1e8e3e] dark:text-[#81c995]'
                              : 'text-[#d93025] dark:text-[#f28b82]'
                          }`}
                        >
                          {del.responseStatusCode}
                        </span>
                      ) : (
                        <span className="text-xs text-[#5f6368]">—</span>
                      )}
                    </td>

                    <td className="px-6 py-4 font-mono text-xs text-[#3c4043] dark:text-[#e8eaed]">
                      {del.attemptNumber} / {del.maxAttempts}
                    </td>

                    <td className="px-6 py-4 text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                      {new Date(del.requestTimestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
                    </td>

                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setInspectingDelivery(del)}
                          title="Inspect Payload & Response"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Inspect
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isReplaying}
                          onClick={() => handleReplay(del.deliveryId)}
                          title="Replay Event Dispatch"
                        >
                          <RotateCcw className="w-3.5 h-3.5 mr-1" />
                          Replay
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal: Inspect Delivery Payload & Response */}
      <Modal
        isOpen={Boolean(inspectingDelivery)}
        onClose={() => setInspectingDelivery(null)}
        title={`Inspect Delivery — ${inspectingDelivery?.deliveryId}`}
      >
        {inspectingDelivery && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#f8fafd] dark:bg-[#242629] p-3 rounded-lg border border-[#e0e3e7] dark:border-[#3c4043]">
              <div>
                <span className="text-[#5f6368] dark:text-[#9aa0a6] block">Event Type:</span>
                <span className="font-mono text-black dark:text-white font-bold">{inspectingDelivery.eventType}</span>
              </div>
              <div>
                <span className="text-[#5f6368] dark:text-[#9aa0a6] block">Destination:</span>
                <span className="font-mono text-[#3c4043] dark:text-[#e8eaed] truncate block">{inspectingDelivery.destinationUrl}</span>
              </div>
              <div>
                <span className="text-[#5f6368] dark:text-[#9aa0a6] block">HTTP Response:</span>
                <span className="font-mono font-bold text-black dark:text-white">
                  {inspectingDelivery.responseStatusCode || 'None (Connection Error)'}
                </span>
              </div>
              <div>
                <span className="text-[#5f6368] dark:text-[#9aa0a6] block">Status:</span>
                <span className="font-mono text-black dark:text-white">{inspectingDelivery.status}</span>
              </div>
            </div>

            {inspectingDelivery.errorDetails && (
              <div className="p-3 bg-[#fce8e6] dark:bg-red-950/40 border border-[#f6aea9] dark:border-red-800/70 rounded-lg text-xs text-[#c5221f] dark:text-red-200 font-mono">
                Error: {inspectingDelivery.errorDetails}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#5f6368] dark:text-[#9aa0a6] mb-1">
                Response Body Preview
              </label>
              <pre className="p-3 bg-[#202124] rounded-lg border border-[#3c4043] text-xs font-mono text-[#e8eaed] max-h-40 overflow-y-auto">
                {inspectingDelivery.responseBody || '(No response body returned)'}
              </pre>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043]">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  handleReplay(inspectingDelivery.deliveryId);
                  setInspectingDelivery(null);
                }}
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                Replay This Delivery
              </Button>
              <Button variant="primary" onClick={() => setInspectingDelivery(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
