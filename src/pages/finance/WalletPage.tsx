/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Reporter & Newsroom Wallet Page
 * Phase 11 — Marketplace Revenue Settlement, Reporter Royalty Ledger & Payout Engine
 */

import React from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { ReporterWalletUI } from '../../components/finance/ReporterWalletUI';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';

export const WalletPage: React.FC = () => {
  const { user } = useAuth();
  const { currentTenant } = useTenant();

  const reporterId = user?.uid || 'unassigned-reporter';
  const reporterName = user?.displayName || user?.email?.split('@')[0] || 'Publisher';
  const tenantId = currentTenant?.tenantId || 'tenant-default';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reporter Royalty Ledger & Settlement Wallet"
        subtitle={`Server-authoritative financial ledger, available payable balance, 7-day settlement hold, and payout eligibility for ${reporterName}.`}
        breadcrumbs={[
          { label: 'Finance', href: '#' },
          { label: 'Wallet' },
        ]}
      />

      <ReporterWalletUI
        reporterId={reporterId}
        reporterName={reporterName}
        tenantId={tenantId}
      />
    </div>
  );
};
