/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { User, Person, TenantMember, UserSession } from '../../types/user';
import { AppPermission } from '../../types/rbac';
import { BillingInterval, PublishingPlanId } from '../../types/billing';
import { AuthService } from '../../services/authService';
import { RBACService } from '../../services/rbacService';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { isUnlimitedPdfAdmin } from '../../services/editionPdfQuotaService';
import { writeLocalString } from '../../utils/localStore';
import { authFetch } from '../../utils/authFetch';

const AUTH_SIMULATED_USER_KEY = 'newspress_active_user_id_v1';

export interface ClientEntitlementState {
  hasPaidAccess: boolean;
  isPlatformAdmin: boolean;
  status: 'ACTIVE' | 'TRIALING' | 'UNPAID' | 'EXPIRED' | 'CANCELLED' | 'SUSPENDED';
  planId: PublishingPlanId;
  planName: string;
  billingInterval: BillingInterval;
  source: 'PLATFORM_ADMIN' | 'FREE_TRIAL' | 'RAZORPAY_CHECKOUT' | 'RAZORPAY_WEBHOOK' | 'ADMIN_GRANT' | 'NONE';
  tenantId: string;
  uid: string;
  email: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  walletBalanceInr: number;
  usage: {
    editionsUsed: number;
    editionsLimit: number;
    videosUsed: number;
    videosLimit: number;
    deskOpsUsed: number;
    deskOpsLimit: number;
  };
  reason?: string;
}

export interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: User | null;
  person: Person | null;
  currentMembership: TenantMember | null;
  allMemberships: TenantMember[];
  permissions: Set<AppPermission>;
  isPlatformAdmin: boolean;
  isLoading: boolean;
  simulatedUserId: string;
  entitlement: ClientEntitlementState | null;
  hasPaidAccess: boolean;
  isEntitlementLoading: boolean;
  refreshEntitlement: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (email: string, pass: string, displayName: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  switchSimulatedPersona: (userId: string) => void;
  hasPermission: (permission: AppPermission) => boolean;
  hasAnyPermission: (permissions: AppPermission[]) => boolean;
  hasAllPermissions: (permissions: AppPermission[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode; activeTenantId: string }> = ({
  children,
  activeTenantId,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [simulatedUserId, setSimulatedUserId] = useState<string>('');
  const [session, setSession] = useState<UserSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [entitlement, setEntitlement] = useState<ClientEntitlementState | null>(null);
  const [isEntitlementLoading, setIsEntitlementLoading] = useState<boolean>(false);

  // Sync auth state on initial mount
  useEffect(() => {
    let mounted = true;
    AuthService.consumeRedirectResult().catch((err) => {
      console.warn('Google redirect sign-in check:', err);
    });

    const unsubscribe = AuthService.onAuthStateChanged(async (fbUser) => {
      if (!mounted) return;
      setFirebaseUser(fbUser);
      try {
        const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, simulatedUserId);
        if (mounted) {
          setSession(hyd);
        }
      } catch (err) {
        console.error('Failed to hydrate session:', err);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Re-hydrate if activeTenantId, simulatedUserId, or firebaseUser changes without unmounting LoginPage
  useEffect(() => {
    if (!firebaseUser) {
      setSession(null);
      return;
    }
    let isCurrent = true;

    AuthService.hydrateSession(firebaseUser, activeTenantId, simulatedUserId)
      .then((hyd) => {
        if (isCurrent) {
          setSession(hyd);
        }
      })
      .catch((err) => {
        console.error('Session update error:', err);
      });

    return () => {
      isCurrent = false;
    };
  }, [activeTenantId, simulatedUserId, firebaseUser]);

  const isAdminSession = Boolean(session?.isPlatformAdmin || isUnlimitedPdfAdmin(session?.user));

  useEffect(() => {
    SubscriptionEntitlementService.setPlatformAdminContext(isAdminSession);
    return () => {
      SubscriptionEntitlementService.setPlatformAdminContext(false);
    };
  }, [isAdminSession]);

  // Fetch authoritative commercial entitlement from server (verifies Firebase ID token + Razorpay/Firestore state)
  const refreshEntitlement = useCallback(async () => {
    if (!firebaseUser) {
      setEntitlement(null);
      setIsEntitlementLoading(false);
      return;
    }

    const resolvedTenantId =
      activeTenantId || session?.user?.activeTenantId || `tenant_${firebaseUser.uid}`;

    setIsEntitlementLoading(true);
    try {
      const resp = await authFetch(
        `/api/billing/entitlement-status?tenantId=${encodeURIComponent(resolvedTenantId)}`,
        { method: 'GET' }
      );
      if (resp.ok) {
        const data = await resp.json();
        const serverEnt: ClientEntitlementState | undefined = data?.entitlement;
        if (serverEnt) {
          setEntitlement(serverEnt);
          SubscriptionEntitlementService.syncFromServerEntitlement(resolvedTenantId, serverEnt);
          return;
        }
      }
      // Fail-closed for non-admins if server cannot verify active paid plan
      const fallback: ClientEntitlementState = {
        hasPaidAccess: isAdminSession,
        isPlatformAdmin: isAdminSession,
        status: isAdminSession ? 'ACTIVE' : 'UNPAID',
        planId: isAdminSession ? 'PREMIUM' : 'BASIC',
        planName: isAdminSession ? 'Platform Administrator (Unlimited)' : 'No Active Plan',
        billingInterval: 'MONTHLY',
        source: isAdminSession ? 'PLATFORM_ADMIN' : 'NONE',
        tenantId: resolvedTenantId,
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        walletBalanceInr: 0,
        usage: {
          editionsUsed: 0,
          editionsLimit: isAdminSession ? -1 : 0,
          videosUsed: 0,
          videosLimit: isAdminSession ? -1 : 0,
          deskOpsUsed: 0,
          deskOpsLimit: isAdminSession ? -1 : 0,
        },
        reason: isAdminSession
          ? undefined
          : 'An active paid subscription or Pay As You Go wallet balance is required to access publishing and broadcast tools.',
      };
      setEntitlement(fallback);
      SubscriptionEntitlementService.syncFromServerEntitlement(resolvedTenantId, fallback);
    } catch {
      // Fail-closed for non-admins on network errors
      const fallback: ClientEntitlementState = {
        hasPaidAccess: isAdminSession,
        isPlatformAdmin: isAdminSession,
        status: isAdminSession ? 'ACTIVE' : 'UNPAID',
        planId: isAdminSession ? 'PREMIUM' : 'BASIC',
        planName: isAdminSession ? 'Platform Administrator (Unlimited)' : 'No Active Plan',
        billingInterval: 'MONTHLY',
        source: isAdminSession ? 'PLATFORM_ADMIN' : 'NONE',
        tenantId: resolvedTenantId,
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        walletBalanceInr: 0,
        usage: {
          editionsUsed: 0,
          editionsLimit: isAdminSession ? -1 : 0,
          videosUsed: 0,
          videosLimit: isAdminSession ? -1 : 0,
          deskOpsUsed: 0,
          deskOpsLimit: isAdminSession ? -1 : 0,
        },
      };
      setEntitlement(fallback);
      SubscriptionEntitlementService.syncFromServerEntitlement(resolvedTenantId, fallback);
    } finally {
      setIsEntitlementLoading(false);
    }
  }, [firebaseUser, activeTenantId, session?.user?.activeTenantId, isAdminSession]);

  useEffect(() => {
    if (!isLoading) {
      refreshEntitlement();
    }
  }, [isLoading, refreshEntitlement]);

  const loginWithEmail = async (email: string, pass: string) => {
    const fbUser = await AuthService.signInWithEmail(email, pass);
    setSimulatedUserId('');
    writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    setFirebaseUser(fbUser);
    if (fbUser) {
      const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, '');
      setSession(hyd);
    }
  };

  const registerWithEmail = async (email: string, pass: string, displayName: string) => {
    const fbUser = await AuthService.signUpWithEmail(email, pass, displayName);
    setSimulatedUserId('');
    writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    setFirebaseUser(fbUser);
    if (fbUser) {
      const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, '');
      setSession(hyd);
    }
  };

  const loginWithGoogle = async () => {
    const fbUser = await AuthService.signInWithGoogle();
    if (!fbUser) return;
    setSimulatedUserId('');
    writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    setFirebaseUser(fbUser);
    const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, '');
    setSession(hyd);
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      await AuthService.signOut();
      setFirebaseUser(null);
      setSession(null);
      setEntitlement(null);
      setSimulatedUserId('');
      writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    } finally {
      setIsLoading(false);
    }
  };

  const switchSimulatedPersona = (userId: string) => {
    setSimulatedUserId(userId);
    writeLocalString(AUTH_SIMULATED_USER_KEY, userId);
  };

  const hasPermission = (permission: AppPermission) => {
    if (!session) return false;
    return RBACService.hasPermission(session.resolvedPermissions, permission);
  };

  const hasAnyPermission = (permissions: AppPermission[]) => {
    if (!session) return false;
    return RBACService.hasAnyPermission(session.resolvedPermissions, permissions);
  };

  const hasAllPermissions = (permissions: AppPermission[]) => {
    if (!session) return false;
    return RBACService.hasAllPermissions(session.resolvedPermissions, permissions);
  };

  const hasPaidAccess = Boolean(isAdminSession || entitlement?.hasPaidAccess);

  const value: AuthContextValue = {
    firebaseUser,
    user: session?.user || null,
    person: session?.person || null,
    currentMembership: session?.currentMembership || null,
    allMemberships: session?.allMemberships || [],
    permissions: session?.resolvedPermissions || new Set(),
    isPlatformAdmin: isAdminSession,
    isLoading,
    simulatedUserId,
    entitlement,
    hasPaidAccess,
    isEntitlementLoading,
    refreshEntitlement,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    logout,
    switchSimulatedPersona,
    hasPermission,
    hasAnyPermission,
    hasAllPermissions,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
