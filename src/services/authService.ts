/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as fbSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, googleAuthProvider } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { User, Person, TenantMember, UserSession } from '../types/user';
import { RBACService } from './rbacService';
import { AuthError } from '../utils/errors';

const PLATFORM_ADMIN_EMAILS = ['alfanewsservice@gmail.com', 'alfanews0861@gmail.com'];

export function isPlatformAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return PLATFORM_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export class AuthService {
  /**
   * Listen to Firebase Auth state changes.
   */
  static onAuthStateChanged(callback: (user: FirebaseUser | null) => void): () => void {
    if (!isFirebaseConfigured || !auth) {
      callback(null);
      return () => {};
    }
    return onAuthStateChanged(auth, callback);
  }

  /**
   * Sign in with email and password.
   */
  static async signInWithEmail(email: string, pass: string): Promise<FirebaseUser | null> {
    if (!isFirebaseConfigured || !auth) {
      throw new AuthError('Authentication service is not configured.');
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      return cred.user;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Invalid credentials';
      throw new AuthError(message, 'SIGN_IN_FAILED', { email }, err);
    }
  }

  /**
   * Sign up with email and password.
   */
  static async signUpWithEmail(email: string, pass: string, displayName: string): Promise<FirebaseUser | null> {
    if (!isFirebaseConfigured || !auth) {
      throw new AuthError('Authentication service is not configured for registration.');
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const user = cred.user;

      // Create base Person and User records in Firestore
      if (db) {
        const personId = `person_${user.uid}`;
        const now = new Date().toISOString();

        const personDoc: Person = {
          personId,
          legalName: displayName,
          email,
          createdAt: now,
          updatedAt: now,
        };

        const userDoc: User = {
          uid: user.uid,
          personId,
          email,
          displayName,
          platformRole: isPlatformAdminEmail(email) ? 'super_admin' : 'none',
          activeTenantId: `tenant_${user.uid}`,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        };

        await setDoc(doc(db, 'persons', personId), personDoc);
        await setDoc(doc(db, 'users', user.uid), userDoc);
      }

      return user;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      throw new AuthError(message, 'SIGN_UP_FAILED', { email }, err);
    }
  }

  /**
   * Sign in with Google OAuth popup (falls back to redirect if popups are blocked).
   */
  static async signInWithGoogle(): Promise<FirebaseUser | null> {
    if (!isFirebaseConfigured || !auth || !googleAuthProvider) {
      throw new AuthError('Google Sign-in is unavailable because Firebase is not configured.');
    }
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      return cred.user;
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, googleAuthProvider);
        return null;
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new AuthError(
          'Google sign-in window was closed before completing login. Please try again.',
          'GOOGLE_SIGN_IN_CANCELLED',
          { code },
          err
        );
      }
      if (code === 'auth/unauthorized-domain') {
        throw new AuthError(
          'This domain is not authorized for Google Sign-In. Please verify Firebase Authorized Domains.',
          'GOOGLE_SIGN_IN_UNAUTHORIZED_DOMAIN',
          { code },
          err
        );
      }
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      throw new AuthError(message, 'GOOGLE_SIGN_IN_FAILED', { code }, err);
    }
  }

  /**
   * Consume a pending Google OAuth redirect result if signInWithRedirect was used.
   */
  static async consumeRedirectResult(): Promise<FirebaseUser | null> {
    if (!isFirebaseConfigured || !auth) {
      return null;
    }
    try {
      const result = await getRedirectResult(auth);
      return result?.user ?? null;
    } catch (err: unknown) {
      const code = (err as { code?: string } | null)?.code || '';
      const message = err instanceof Error ? err.message : 'Google redirect sign-in failed';
      throw new AuthError(message, 'GOOGLE_REDIRECT_FAILED', { code }, err);
    }
  }

  /**
   * Sign out current user.
   */
  static async signOut(): Promise<void> {
    if (auth) {
      await fbSignOut(auth);
    }
  }

  /**
   * Hydrates the complete UserSession strictly for real authenticated Firebase users.
   */
  static async hydrateSession(
    firebaseUser: FirebaseUser | null,
    activeTenantId: string,
    _simulatedUserId?: string
  ): Promise<UserSession | null> {
    if (!firebaseUser) {
      return null;
    }

    const targetUid = firebaseUser.uid;
    let user: User | null = null;
    let person: Person | null = null;

    if (isFirebaseConfigured && db) {
      try {
        const userDocSnap = await getDoc(doc(db, 'users', targetUid));
        if (userDocSnap.exists()) {
          user = userDocSnap.data() as User;
        }

        if (user?.personId) {
          const personSnap = await getDoc(doc(db, 'persons', user.personId));
          if (personSnap.exists()) {
            person = personSnap.data() as Person;
          }
        }
      } catch (err) {
        console.warn('Firestore session fetch error:', err);
      }
    }

    const now = new Date().toISOString();
    const resolvedTenantId = activeTenantId || user?.activeTenantId || `tenant_${firebaseUser.uid}`;

    if (!user) {
      const email = firebaseUser.email || '';
      const displayName = firebaseUser.displayName || (email ? email.split('@')[0] : 'Publisher');
      const personId = `person_${firebaseUser.uid}`;
      const platformRole = isPlatformAdminEmail(email) ? 'super_admin' : 'none';

      user = {
        uid: firebaseUser.uid,
        personId,
        email,
        displayName,
        avatarUrl: firebaseUser.photoURL || undefined,
        platformRole,
        activeTenantId: resolvedTenantId,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };

      person = {
        personId,
        legalName: displayName,
        email,
        createdAt: now,
        updatedAt: now,
      };

      if (isFirebaseConfigured && db) {
        try {
          await setDoc(doc(db, 'persons', personId), person, { merge: true });
          await setDoc(doc(db, 'users', firebaseUser.uid), user, { merge: true });
        } catch (err) {
          console.warn('Could not persist initial user profile to Firestore:', err);
        }
      }
    }

    if (!person) {
      person = {
        personId: user.personId || `person_${firebaseUser.uid}`,
        legalName: user.displayName || firebaseUser.displayName || 'Publisher',
        email: user.email || firebaseUser.email || '',
        createdAt: user.createdAt || now,
        updatedAt: now,
      };
    }

    const membership: TenantMember = {
      memberId: `mem_${user.uid}_${resolvedTenantId}`,
      tenantId: resolvedTenantId,
      userId: user.uid,
      personId: user.personId,
      organizationRole: 'owner',
      reporterRole: 'staff_reporter',
      marketplaceRole: 'marketplace_both',
      status: 'active',
      joinedAt: user.createdAt || now,
      updatedAt: user.updatedAt || now,
    };

    const allMemberships: TenantMember[] = [membership];
    const currentMembership: TenantMember = membership;

    if (user && isPlatformAdminEmail(user.email || firebaseUser.email) && user.platformRole === 'none') {
      user = { ...user, platformRole: 'super_admin' };
    }

    // Resolve RBAC permissions
    const resolvedPermissions = RBACService.resolvePermissions(user, currentMembership);
    const isPlatformAdmin =
      user.platformRole === 'super_admin' ||
      user.platformRole === 'platform_admin' ||
      user.platformRole === 'support_admin' ||
      isPlatformAdminEmail(user.email);

    return {
      user,
      person,
      currentMembership,
      allMemberships,
      resolvedPermissions,
      isPlatformAdmin,
    };
  }
}
