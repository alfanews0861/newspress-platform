/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { User, Person, TenantMember, UserSession } from '../../types/user';
import { AppPermission } from '../../types/rbac';
import { BillingInterval, PublishingPlanId } from '../../types/billing';
import { auth } from '../../services/firebase';
import { AuthService, isPlatformAdminEmail } from '../../services/authService';
import { UserPortalService } from '../../services/userPortalService';
import { MarketingConsentService } from '../../services/marketingConsentService';
import { EditionDeliveryService } from '../../services/editionDeliveryService';
import { RBACService } from '../../services/rbacService';
import { SubscriptionEntitlementService } from '../../services/subscriptionEntitlementService';
import { UserSettingsAssistService } from '../../services/userSettingsAssistService';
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
  isSupportStaff: boolean;
  isLoading: boolean;
  simulatedUserId: string;
  entitlement: ClientEntitlementState | null;
  hasPaidAccess: boolean;
  isAccountBlocked: boolean;
  accountBlockedStatus?: 'suspended' | 'deleted';
  accountBlockedReason?: string;
  isEntitlementLoading: boolean;
  refreshEntitlement: () => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    pass: string,
    displayName: string,
    marketingOptIn?: boolean,
    phoneNumber?: string
  ) => Promise<void>;
  updateContactProfile: (displayName: string, phoneNumber: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: (options?: {
    passwordForReauth?: string;
    reauthenticateGoogle?: boolean;
    keepMarketingEmail?: boolean;
  }) => Promise<void>;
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
  const [isSupportStaff, setIsSupportStaff] = useState<boolean>(false);
  const isDeletingAccountRef = useRef<boolean>(false);

  // Sync auth state on initial mount
  useEffect(() => {
    let mounted = true;
    AuthService.consumeRedirectResult().catch((err) => {
      console.warn('Google redirect sign-in check:', err);
    });

    const unsubscribe = AuthService.onAuthStateChanged(async (fbUser) => {
      if (!mounted || isDeletingAccountRef.current) return;
      setFirebaseUser(fbUser);
      try {
        const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, simulatedUserId);
        if (mounted && !isDeletingAccountRef.current) {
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
    if (!firebaseUser || isDeletingAccountRef.current) {
      if (!firebaseUser) {
        setSession(null);
      }
      return;
    }
    let isCurrent = true;

    AuthService.hydrateSession(firebaseUser, activeTenantId, simulatedUserId)
      .then((hyd) => {
        if (isCurrent && !isDeletingAccountRef.current) {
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

  const isAdminSession = Boolean(
    session?.isPlatformAdmin &&
      isPlatformAdminEmail(firebaseUser?.email || session?.user?.email) &&
      firebaseUser?.emailVerified !== false
  );

  // Check least-privilege Office Support Team membership for non-admin verified accounts
  useEffect(() => {
    if (!firebaseUser || isAdminSession || firebaseUser.emailVerified === false) {
      setIsSupportStaff(false);
      return;
    }
    let active = true;
    UserSettingsAssistService.checkIsActiveSupportStaff(firebaseUser.uid)
      .then((allowed) => {
        if (active) setIsSupportStaff(allowed);
      })
      .catch(() => {
        if (active) setIsSupportStaff(false);
      });
    return () => {
      active = false;
    };
  }, [firebaseUser?.uid, firebaseUser?.emailVerified, isAdminSession]);

  useEffect(() => {
    SubscriptionEntitlementService.setPlatformAdminContext(isAdminSession);
    return () => {
      SubscriptionEntitlementService.setPlatformAdminContext(false);
    };
  }, [isAdminSession]);

  // Record login/session heartbeat on server for admin activity tracking
  useEffect(() => {
    if (!firebaseUser || isLoading) return;
    const resolvedTenantId =
      activeTenantId || session?.user?.activeTenantId || `tenant_${firebaseUser.uid}`;
    authFetch('/api/user/heartbeat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'LOGIN', tenantId: resolvedTenantId }),
    }).catch(() => {});
  }, [firebaseUser?.uid, isLoading]);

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

  const registerWithEmail = async (
    email: string,
    pass: string,
    displayName: string,
    marketingOptIn = false,
    phoneNumber?: string
  ) => {
    const cleanedPhone = (phoneNumber || '').trim();
    const fbUser = await AuthService.signUpWithEmail(email, pass, displayName, cleanedPhone);
    setSimulatedUserId('');
    writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    setFirebaseUser(fbUser);
    if (fbUser) {
      const hyd = await AuthService.hydrateSession(fbUser, activeTenantId, '');
      setSession(hyd);
      if (cleanedPhone) {
        UserPortalService.completeOnboarding({
          displayName: displayName.trim(),
          email: fbUser.email || email,
          phoneNumber: cleanedPhone,
          isPhoneVerified: false,
          hasAcceptedLegalAgreements: true,
          agreementsAcceptedAt: new Date().toISOString(),
          agreementsVersion: 'YouPress-v3.0-2026',
        });
        void EditionDeliveryService.ensureDefaultSubscription(
          cleanedPhone,
          hyd?.user?.activeTenantId || `tenant_${fbUser.uid}`
        ).catch(() => {});
      }
      if (marketingOptIn) {
        await MarketingConsentService.saveMarketingPreference({
          email: fbUser.email || email,
          consentGranted: true,
          consentSource: 'signup',
        }).catch(() => {});
      }
    }
  };

  const updateContactProfile = async (displayName: string, phoneNumber: string) => {
    const currentUser = auth?.currentUser || firebaseUser;
    const cleanedName = displayName.trim();
    const cleanedPhone = phoneNumber.trim();
    if (!currentUser) return;

    await AuthService.saveContactPhone({
      uid: currentUser.uid,
      personId: session?.person?.personId || `person_${currentUser.uid}`,
      email: currentUser.email || session?.user?.email || '',
      displayName: cleanedName,
      phoneNumber: cleanedPhone,
    });

    void EditionDeliveryService.ensureDefaultSubscription(
      cleanedPhone,
      session?.user?.activeTenantId || `tenant_${currentUser.uid}`
    ).catch(() => {});

    setSession((prev) => {
      if (!prev) return prev;
      const now = new Date().toISOString();
      return {
        ...prev,
        user: {
          ...prev.user,
          displayName: cleanedName || prev.user.displayName,
          phoneNumber: cleanedPhone,
          onboardingCompleted: true,
          updatedAt: now,
        },
        person: {
          ...prev.person,
          legalName: cleanedName || prev.person.legalName,
          phone: cleanedPhone,
          updatedAt: now,
        },
      };
    });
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

  const deleteAccount = async (options?: {
    passwordForReauth?: string;
    reauthenticateGoogle?: boolean;
    keepMarketingEmail?: boolean;
  }) => {
    const currentUser = auth?.currentUser || firebaseUser;
    if (!currentUser) {
      UserPortalService.clearLocalAccountData();
      setFirebaseUser(null);
      setSession(null);
      setEntitlement(null);
      setSimulatedUserId('');
      writeLocalString(AUTH_SIMULATED_USER_KEY, '');
      return;
    }

    // 1. Ensure fresh authentication BEFORE purging Firestore/server records
    if (options?.reauthenticateGoogle) {
      await AuthService.reauthenticateWithGoogle();
    } else if (options?.passwordForReauth) {
      await AuthService.reauthenticateWithPassword(options.passwordForReauth);
    } else {
      const recent = await AuthService.hasRecentAuthSession();
      if (!recent) {
        const err = new Error(
          'For security, please verify your login again before permanently deleting your account.'
        ) as Error & { code?: string };
        err.code = 'REQUIRES_RECENT_LOGIN';
        throw err;
      }
    }

    isDeletingAccountRef.current = true;
    try {
      const uid = currentUser.uid;
      const email = currentUser.email || '';
      const idToken = await currentUser.getIdToken(true);

      // Persist explicit post-deletion marketing opt-in BEFORE purging PII and deleting Auth
      if (email) {
        if (options?.keepMarketingEmail) {
          await MarketingConsentService.saveMarketingPreference({
            email,
            consentGranted: true,
            consentSource: 'account_deletion_opt_in',
          }).catch(() => {});
        } else {
          await MarketingConsentService.deleteMarketingPreferenceForEmail(email).catch(() => {});
        }
      }

      await UserPortalService.purgeAllAccountData(uid, email, idToken, activeTenantId);
      await AuthService.deleteFirebaseAuthUser();
      await AuthService.signOut().catch(() => {});

      setFirebaseUser(null);
      setSession(null);
      setEntitlement(null);
      setSimulatedUserId('');
      writeLocalString(AUTH_SIMULATED_USER_KEY, '');
    } finally {
      isDeletingAccountRef.current = false;
    }
  };

  const switchSimulatedPersona = (userId: string) => {
    setSimulatedUserId(userId);
    writeLocalString(AUTH_SIMULATED_USER_KEY, userId);
  };

  const resolvedPermissionsWithSupport = React.useMemo(() => {
    const base = new Set<AppPermission>(session?.resolvedPermissions || []);
    if (isSupportStaff && !isAdminSession) {
      base.add('platform.support.view');
      base.add('platform.support.manage');
      base.add('platform.onboarding.view');
      base.add('users.read');
      base.add('tenant.read');
    }
    return base;
  }, [session?.resolvedPermissions, isSupportStaff, isAdminSession]);

  const hasPermission = (permission: AppPermission) => {
    if (!session) return false;
    return RBACService.hasPermission(resolvedPermissionsWithSupport, permission);
  };

  const hasAnyPermission = (permissions: AppPermission[]) => {
    if (!session) return false;
    return RBACService.hasAnyPermission(resolvedPermissionsWithSupport, permissions);
  };

  const hasAllPermissions = (permissions: AppPermission[]) => {
    if (!session) return false;
    return RBACService.hasAllPermissions(resolvedPermissionsWithSupport, permissions);
  };

  const hasPaidAccess = Boolean(isAdminSession || entitlement?.hasPaidAccess);
  const isSuspendedUser =
    !isAdminSession && (session?.user?.status === 'suspended' || entitlement?.status === 'SUSPENDED');
  const isAccountBlocked = Boolean(isSuspendedUser);
  const accountBlockedStatus: 'suspended' | 'deleted' | undefined = isSuspendedUser
    ? 'suspended'
    : undefined;
  const accountBlockedReason = isSuspendedUser
    ? session?.user?.suspendedReason ||
      entitlement?.reason ||
      'Your account access has been temporarily suspended by a platform administrator.'
    : undefined;

  const value: AuthContextValue = {
    firebaseUser,
    user: session?.user || null,
    person: session?.person || null,
    currentMembership: session?.currentMembership || null,
    allMemberships: session?.allMemberships || [],
    permissions: resolvedPermissionsWithSupport,
    isPlatformAdmin: isAdminSession,
    isSupportStaff: Boolean(isSupportStaff && !isAdminSession),
    isLoading,
    simulatedUserId,
    entitlement,
    hasPaidAccess,
    isAccountBlocked,
    accountBlockedStatus,
    accountBlockedReason,
    isEntitlementLoading,
    refreshEntitlement,
    loginWithEmail,
    registerWithEmail,
    updateContactProfile,
    loginWithGoogle,
    logout,
    deleteAccount,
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
