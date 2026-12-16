/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Developer Portal — API Applications Management
 * Phase 15 Implementation
 */

import React, { useState, useEffect } from 'react';
import {
  Shield,
  Key,
  Plus,
  ExternalLink,
  Layers,
  Globe,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { PageHeader } from '../../components/ui/PageHeader';
import { useTenant } from '../../hooks/useTenant';
import { apiCredentialService } from '../../services/apiCredentialService';
import { ApiApplication, ApiScope, ALL_API_SCOPES, RateLimitTier } from '../../types/enterpriseApi';

export const DeveloperAppsPage: React.FC = () => {
  const { currentTenant } = useTenant();
  const tenantId = currentTenant?.tenantId || 'tenant-metro-chronicle';

  const [apps, setApps] = useState<ApiApplication[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Form State
  const [appName, setAppName] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [appEnvironment, setAppEnvironment] = useState<'TEST' | 'LIVE'>('LIVE');
  const [selectedScopes, setSelectedScopes] = useState<ApiScope[]>([
    'news:read',
    'news:submit',
    'marketplace:listings:read',
    'licenses:read',
    'editions:read',
  ]);
  const [appTier, setAppTier] = useState<RateLimitTier>('PRO');
  const [formError, setFormError] = useState<string | null>(null);

  const loadApps = () => {
    const list = apiCredentialService.listApps(tenantId);
    setApps(list);
  };

  useEffect(() => {
    loadApps();
  }, [tenantId]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleScope = (scope: ApiScope) => {
    if (selectedScopes.includes(scope)) {
      setSelectedScopes(selectedScopes.filter((s) => s !== scope));
    } else {
      setSelectedScopes([...selectedScopes, scope]);
    }
  };

  const handleCreateApp = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!appName.trim()) {
      setFormError('Application name is required.');
      return;
    }

    if (selectedScopes.length === 0) {
      setFormError('Select at least one API scope.');
      return;
    }

    try {
      apiCredentialService.createApp({
        tenantId,
        name: appName.trim(),
        description: appDescription.trim(),
        environment: appEnvironment,
        allowedScopes: selectedScopes,
        rateLimitTier: appTier,
        createdBy: 'user-console-admin',
      });

      setIsCreateModalOpen(false);
      setAppName('');
      setAppDescription('');
      loadApps();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create application.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="API Applications & Integrations"
        subtitle="Manage authorized machine-to-machine clients, publisher syndication gateways, and external CMS connectors."
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button
              variant="outline"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('navigate', { detail: '/developer/docs' }));
              }}
            >
              <Terminal className="w-4 h-4 mr-2" />
              API Reference
            </Button>
            <Button variant="primary" onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Register API Application
            </Button>
          </div>
        }
      />

      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Total Applications</span>
            <Layers className="w-4 h-4 text-[#1a73e8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-black dark:text-white">{apps.length}</div>
          <p className="mt-1 text-xs text-[#5f6368] dark:text-[#9aa0a6]">Active machine-to-machine integrations</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Live Production Apps</span>
            <Shield className="w-4 h-4 text-[#1e8e3e]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#1e8e3e] dark:text-[#81c995]">
            {apps.filter((a) => a.environment === 'LIVE').length}
          </div>
          <p className="mt-1 text-xs text-[#5f6368] dark:text-[#9aa0a6]">Scoped to live tenant production</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Sandbox / Test Apps</span>
            <Globe className="w-4 h-4 text-[#e37400]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#e37400] dark:text-[#fdd663]">
            {apps.filter((a) => a.environment === 'TEST').length}
          </div>
          <p className="mt-1 text-xs text-[#5f6368] dark:text-[#9aa0a6]">Isolated testing sandbox</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-[#5f6368] dark:text-[#9aa0a6]">Gateway Base URL</span>
            <Terminal className="w-4 h-4 text-[#1a73e8]" />
          </div>
          <div className="mt-2 text-sm font-mono font-semibold text-black dark:text-white truncate">/api/v1</div>
          <p className="mt-1 text-xs text-[#5f6368] dark:text-[#9aa0a6]">Enforces scope & tenant boundaries</p>
        </Card>
      </div>

      {/* Applications List */}
      <div className="space-y-4">
        {apps.length === 0 ? (
          <Card className="p-8 sm:p-12 text-center bg-[#f8fafd] dark:bg-[#1e1f20]">
            <Layers className="w-12 h-12 text-[#80868b] mx-auto mb-3" />
            <h3 className="text-lg font-medium text-black dark:text-white">No API Applications Registered</h3>
            <p className="text-sm text-[#5f6368] dark:text-[#9aa0a6] max-w-md mx-auto mt-1 mb-4">
              Create an application to generate scoped API keys for external syndication or newsroom integrations.
            </p>
            <Button variant="primary" onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Register Your First App
            </Button>
          </Card>
        ) : (
          apps.map((app) => (
            <Card key={app.appId} className="p-5 sm:p-6 hover:border-[#1a73e8]/50 transition">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <h3 className="text-lg font-bold text-black dark:text-white tracking-tight">{app.name}</h3>
                    <Badge variant={app.environment === 'LIVE' ? 'emerald' : 'amber'}>
                      {app.environment}
                    </Badge>
                    <Badge variant={app.status === 'ACTIVE' ? 'blue' : 'rose'}>
                      {app.status}
                    </Badge>
                    <span className="text-xs font-mono text-[#3c4043] dark:text-[#e8eaed] bg-[#f1f3f4] dark:bg-[#242629] px-2 py-0.5 rounded border border-[#dadce0] dark:border-[#3c4043]">
                      Tier: {app.rateLimitTier}
                    </span>
                  </div>
                  {app.description && <p className="text-sm text-[#3c4043] dark:text-[#e8eaed]">{app.description}</p>}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6] pt-1">
                    <div className="flex items-center gap-1.5">
                      <span>App ID:</span>
                      <code className="text-black dark:text-white font-mono bg-[#f8fafd] dark:bg-[#242629] px-1.5 py-0.5 rounded border border-[#e0e3e7] dark:border-[#3c4043]">
                        {app.appId}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(app.appId, app.appId)}
                        className="text-[#5f6368] hover:text-black dark:hover:text-white transition cursor-pointer"
                        title="Copy App ID"
                      >
                        {copiedId === app.appId ? (
                          <Check className="w-3.5 h-3.5 text-[#1e8e3e]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <span>•</span>
                    <span>Created: {new Date(app.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>
                    <span>•</span>
                    <span>Tenant: {app.tenantId}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                  <Button
                    variant="outline"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('navigate', { detail: '/developer/api-keys' }));
                    }}
                  >
                    <Key className="w-4 h-4 mr-2" />
                    Manage Keys
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      window.dispatchEvent(new CustomEvent('navigate', { detail: '/developer/api-usage' }));
                    }}
                  >
                    <ExternalLink className="w-4 h-4 mr-2" />
                    Usage & Limits
                  </Button>
                </div>
              </div>

              {/* Granted Scopes Badge Container */}
              <div className="mt-4 pt-4 border-t border-[#e0e3e7] dark:border-[#3c4043]">
                <span className="text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6] uppercase tracking-wider block mb-2">
                  Granted Scopes ({app.allowedScopes.length}):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {app.allowedScopes.map((scope) => (
                    <span
                      key={scope}
                      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono bg-[#e8f0fe] dark:bg-[#1a73e8]/15 text-[#174ea6] dark:text-[#8ab4f8] border border-[#d2e3fc] dark:border-[#1a73e8]/30"
                    >
                      <CheckCircle2 className="w-3 h-3 text-[#1e8e3e] mr-1" />
                      {scope}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Modal: Register New Application */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Register Enterprise API Application"
      >
        <form onSubmit={handleCreateApp} className="space-y-4">
          {formError && (
            <div className="p-3 bg-[#fce8e6] dark:bg-red-950/40 border border-[#f6aea9] dark:border-red-800/60 rounded-lg text-sm text-[#c5221f] dark:text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#d93025] shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#3c4043] dark:text-[#e8eaed] mb-1">
              Application Name
            </label>
            <Input
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              placeholder="e.g. Metro Mobile News App Connector"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#3c4043] dark:text-[#e8eaed] mb-1">
              Description / Integration Purpose
            </label>
            <Input
              value={appDescription}
              onChange={(e) => setAppDescription(e.target.value)}
              placeholder="e.g. Ingests published wire dispatches into external native mobile client"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#3c4043] dark:text-[#e8eaed] mb-1">
                Environment
              </label>
              <select
                value={appEnvironment}
                onChange={(e) => setAppEnvironment(e.target.value as any)}
                className="w-full bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] rounded-lg py-2 px-3 text-sm text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              >
                <option value="LIVE">LIVE (Production Data)</option>
                <option value="TEST">TEST (Sandbox Testing)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#3c4043] dark:text-[#e8eaed] mb-1">
                Rate Limit Tier
              </label>
              <select
                value={appTier}
                onChange={(e) => setAppTier(e.target.value as any)}
                className="w-full bg-white dark:bg-[#242629] border border-[#dadce0] dark:border-[#3c4043] rounded-lg py-2 px-3 text-sm text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]"
              >
                <option value="STARTER">Starter (60 rpm / 5k rpd)</option>
                <option value="PRO">Pro (300 rpm / 50k rpd)</option>
                <option value="ENTERPRISE">Enterprise (1,200 rpm / 500k rpd)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#3c4043] dark:text-[#e8eaed] mb-2">
              Allowed API Scopes
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 bg-[#f8fafd] dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-lg">
              {ALL_API_SCOPES.map((scope) => {
                const checked = selectedScopes.includes(scope);
                return (
                  <label
                    key={scope}
                    className="flex items-center gap-2 p-1.5 rounded hover:bg-[#e8f0fe] dark:hover:bg-[#3c4043]/60 cursor-pointer text-xs font-mono text-[#3c4043] dark:text-[#e8eaed]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleScope(scope)}
                      className="rounded border-[#dadce0] text-[#1a73e8] focus:ring-[#1a73e8]"
                    />
                    <span>{scope}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] mt-1">
              Keys created under this app cannot exceed these assigned scopes.
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-[#e0e3e7] dark:border-[#3c4043]">
            <Button variant="outline" type="button" onClick={() => setIsCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              Register Application
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
