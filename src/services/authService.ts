/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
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
import {
  MOCK_USERS,
  MOCK_PERSONS,
  MOCK_TENANT_MEMBERS,
} from './mockDataService';

const PLATFORM_ADMIN_EMAILS = ['alfanewsservice@gmail.com', 'alfanews0861@gmail.com'];

function isPlatformAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return PLATFORM_ADMIN_EMAILS.includes(email.toLowerCase());
}

export class AuthService {
  /**
   * Listen to Firebase Auth state changes.
   */
  static onAuthStateChanged(callback: (user: FirebaseUser | null) => void): () => void {
    if (!isFirebaseConfigured || !auth) {
      // In offline/demo fallback mode, simulate an initial callback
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
      throw new AuthError('Firebase credentials not configured. Please supply keys in .env or choose a simulated demo role.');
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
      throw new AuthError('Firebase is not configured for registration.');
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
          activeTenantId: 'tenant-metro-chronicle',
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
   * Sign in with Google OAuth popup.
   */
  static async signInWithGoogle(): Promise<FirebaseUser | null> {
    if (!isFirebaseConfigured || !auth || !googleAuthProvider) {
      throw new AuthError('Google Sign-in is unavailable because Firebase is not configured.');
    }
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      return cred.user;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      throw new AuthError(message, 'GOOGLE_SIGN_IN_FAILED', {}, err);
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
   * Hydrates the complete UserSession including Person, Active Tenant Member,
   * all Organization Memberships, and dynamically resolved RBAC permissions.
   */
  static async hydrateSession(
    firebaseUser: FirebaseUser | null,
    activeTenantId: string,
    simulatedUserId?: string
  ): Promise<UserSession | null> {
    const targetUid = firebaseUser?.uid || simulatedUserId;

    if (!targetUid) {
      return null;
    }

    // 1. Try fetching from Firestore if live Firebase is active
    let user: User | null = null;
    let person: Person | null = null;
    let currentMembership: TenantMember | null = null;
    let allMemberships: TenantMember[] = [];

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

    // 2. If authenticated via Firebase Auth and no Firestore user doc exists yet, provision real profile
    if (!user && firebaseUser) {
      const now = new Date().toISOString();
      const email = firebaseUser.email || '';
      const displayName = firebaseUser.displayName || (email ? email.split('@')[0] : 'NewsPress User');
      const personId = `person_${firebaseUser.uid}`;
      const platformRole = isPlatformAdminEmail(email) ? 'super_admin' : 'none';

      user = {
        uid: firebaseUser.uid,
        personId,
        email,
        displayName,
        avatarUrl: firebaseUser.photoURL || undefined,
        platformRole,
        activeTenantId: activeTenantId || 'tenant-metro-chronicle',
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

    // 3. Fallback to mock persona ONLY when in offline/demo mode (no firebaseUser)
    if (!user && !firebaseUser) {
      user = MOCK_USERS.find((u) => u.uid === targetUid) || MOCK_USERS[0];
    }

    if (!user) {
      return null;
    }

    if (!person) {
      if (firebaseUser) {
        const now = new Date().toISOString();
        person = {
          personId: user.personId || `person_${firebaseUser.uid}`,
          legalName: user.displayName || firebaseUser.displayName || 'NewsPress User',
          email: user.email || firebaseUser.email || '',
          createdAt: now,
          updatedAt: now,
        };
      } else {
        person = MOCK_PERSONS.find((p) => p.personId === user?.personId) || MOCK_PERSONS[0];
      }
    }

    // Load memberships for this user
    allMemberships = MOCK_TENANT_MEMBERS.filter((m) => m.userId === user?.uid);
    if (allMemberships.length === 0 && (user.platformRole === 'super_admin' || user.platformRole === 'platform_admin')) {
      allMemberships = [
        {
          memberId: `mem_${user.uid}`,
          tenantId: activeTenantId || 'tenant-metro-chronicle',
          userId: user.uid,
          personId: user.personId,
          organizationRole: 'owner',
          reporterRole: 'staff_reporter',
          marketplaceRole: 'marketplace_both',
          status: 'active',
          joinedAt: user.createdAt || new Date().toISOString(),
          updatedAt: user.updatedAt || new Date().toISOString(),
        },
      ];
    }
    currentMembership = allMemberships.find((m) => m.tenantId === activeTenantId) || allMemberships[0] || null;

    // Resolve RBAC permissions
    const resolvedPermissions = RBACService.resolvePermissions(user, currentMembership);
    const isPlatformAdmin =
      user.platformRole === 'super_admin' ||
      user.platformRole === 'platform_admin' ||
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
