/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { Tenant } from '../types/tenant';
import { TenantNotFoundError, FirestoreOperationError } from '../utils/errors';
import { readLocalJson, writeLocalJson } from '../utils/localStore';

const TENANTS_STORAGE_KEY = 'youpress_tenants_v2';

export function createDefaultWorkspaceTenant(
  tenantId = 'tenant-primary',
  organizationName = 'My Newsroom',
  email = ''
): Tenant {
  const now = new Date().toISOString();
  return {
    tenantId,
    organizationName,
    name: organizationName,
    legalName: organizationName,
    tagline: 'Digital & Print Publishing Workspace',
    contact: {
      email,
      city: 'India',
      country: 'India',
    },
    subscriptionPlan: 'free_starter',
    status: 'active',
    primaryTimezone: 'Asia/Kolkata',
    publicationFrequency: 'daily',
    newspaperBrandsCount: 0,
    activeStaffCount: 1,
    createdAt: now,
    updatedAt: now,
  };
}

function loadStoredTenants(): Tenant[] {
  const saved = readLocalJson<Tenant[] | null>(TENANTS_STORAGE_KEY, null);
  if (Array.isArray(saved) && saved.length > 0) {
    return saved;
  }
  const initial = [createDefaultWorkspaceTenant()];
  writeLocalJson(TENANTS_STORAGE_KEY, initial);
  return initial;
}

function saveStoredTenants(tenants: Tenant[]): void {
  writeLocalJson(TENANTS_STORAGE_KEY, tenants);
}

export class TenantService {
  /**
   * Retrieves all real user-owned news organization tenants.
   */
  static async getAllTenants(): Promise<Tenant[]> {
    const stored = loadStoredTenants();
    if (isFirebaseConfigured && db && auth?.currentUser) {
      const uidTenantId = `tenant_${auth.currentUser.uid}`;
      try {
        const snap = await getDoc(doc(db, 'tenants', uidTenantId));
        if (snap.exists()) {
          const remote = snap.data() as Tenant;
          const merged = stored.some((t) => t.tenantId === remote.tenantId)
            ? stored.map((t) => (t.tenantId === remote.tenantId ? remote : t))
            : [remote, ...stored.filter((t) => t.tenantId !== 'tenant-primary')];
          saveStoredTenants(merged);
          return merged;
        }
      } catch (err) {
        console.warn('Unable to fetch remote tenant record:', err);
      }
    }
    return stored;
  }

  /**
   * Retrieves a single tenant by tenantId.
   */
  static async getTenantById(tenantId: string): Promise<Tenant> {
    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const snap = await getDoc(doc(db, 'tenants', tenantId));
        if (snap.exists()) {
          return snap.data() as Tenant;
        }
      } catch (err) {
        console.warn('Falling back to local tenant store:', err);
      }
    }

    const tenants = loadStoredTenants();
    const tenant = tenants.find((t) => t.tenantId === tenantId);
    if (!tenant) {
      throw new TenantNotFoundError(tenantId);
    }
    return tenant;
  }

  /**
   * Updates an existing tenant organization details.
   */
  static async updateTenant(tenantId: string, updates: Partial<Tenant>): Promise<Tenant> {
    const tenants = loadStoredTenants();
    const index = tenants.findIndex((t) => t.tenantId === tenantId);
    const existing = index >= 0 ? tenants[index] : createDefaultWorkspaceTenant(tenantId);
    const updated: Tenant = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const ref = doc(db, 'tenants', tenantId);
        await setDoc(ref, updated, { merge: true });
      } catch (err) {
        try {
          await updateDoc(doc(db, 'tenants', tenantId), {
            ...updates,
            updatedAt: updated.updatedAt,
          });
        } catch (updateErr) {
          throw new FirestoreOperationError('updateTenant', 'tenants', updateErr || err);
        }
      }
    }

    const next =
      index >= 0
        ? tenants.map((t, i) => (i === index ? updated : t))
        : [...tenants, updated];
    saveStoredTenants(next);

    return updated;
  }

  /**
   * Creates a new tenant organization.
   */
  static async createTenant(tenantData: Omit<Tenant, 'createdAt' | 'updatedAt'>): Promise<Tenant> {
    const now = new Date().toISOString();
    const newTenant: Tenant = {
      ...tenantData,
      createdAt: now,
      updatedAt: now,
    };

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await setDoc(doc(db, 'tenants', newTenant.tenantId), newTenant);
      } catch (err) {
        throw new FirestoreOperationError('createTenant', 'tenants', err);
      }
    }

    const tenants = loadStoredTenants();
    const next = [...tenants.filter((t) => t.tenantId !== newTenant.tenantId), newTenant];
    saveStoredTenants(next);
    return newTenant;
  }
}
