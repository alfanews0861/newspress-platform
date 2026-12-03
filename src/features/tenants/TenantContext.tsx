/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Tenant } from '../../types/tenant';
import { TenantService, createDefaultWorkspaceTenant } from '../../services/tenantService';
import { readLocalString, writeLocalString } from '../../utils/localStore';

const ACTIVE_TENANT_STORAGE_KEY = 'youpress_active_tenant_id_v2';

export interface TenantContextValue {
  currentTenant: Tenant;
  allTenants: Tenant[];
  isLoadingTenants: boolean;
  switchTenant: (tenantId: string) => void;
  updateCurrentTenant: (updates: Partial<Tenant>) => Promise<void>;
  refreshTenants: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const INITIAL_FALLBACK_TENANT = createDefaultWorkspaceTenant();

export const TenantProvider: React.FC<{
  children: (activeTenantId: string) => React.ReactNode;
}> = ({ children }) => {
  const [allTenants, setAllTenants] = useState<Tenant[]>([INITIAL_FALLBACK_TENANT]);
  const [currentTenantId, setCurrentTenantId] = useState<string>(() =>
    readLocalString(ACTIVE_TENANT_STORAGE_KEY, INITIAL_FALLBACK_TENANT.tenantId)
  );
  const [isLoadingTenants, setIsLoadingTenants] = useState<boolean>(false);

  const currentTenant =
    allTenants.find((t) => t.tenantId === currentTenantId) ||
    allTenants[0] ||
    INITIAL_FALLBACK_TENANT;

  const refreshTenants = useCallback(async () => {
    setIsLoadingTenants(true);
    try {
      const tenants = await TenantService.getAllTenants();
      if (tenants.length > 0) {
        setAllTenants(tenants);
      }
    } catch (err) {
      console.error('Error fetching tenants:', err);
    } finally {
      setIsLoadingTenants(false);
    }
  }, []);

  useEffect(() => {
    refreshTenants();
  }, [refreshTenants]);

  const switchTenant = (tenantId: string) => {
    const exists = allTenants.some((t) => t.tenantId === tenantId);
    if (exists) {
      setCurrentTenantId(tenantId);
      writeLocalString(ACTIVE_TENANT_STORAGE_KEY, tenantId);
    }
  };

  const updateCurrentTenant = async (updates: Partial<Tenant>) => {
    const updated = await TenantService.updateTenant(currentTenant.tenantId, updates);
    setAllTenants((prev) => prev.map((t) => (t.tenantId === updated.tenantId ? updated : t)));
  };

  const value: TenantContextValue = {
    currentTenant,
    allTenants,
    isLoadingTenants,
    switchTenant,
    updateCurrentTenant,
    refreshTenants,
  };

  return (
    <TenantContext.Provider value={value}>
      {children(currentTenant.tenantId)}
    </TenantContext.Provider>
  );
};

export const useTenant = (): TenantContextValue => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
