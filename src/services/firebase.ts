/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { getStorage, FirebaseStorage } from 'firebase/storage';
import { Analytics, initializeAnalytics, isSupported } from 'firebase/analytics';
import { firebaseConfig, isFirebaseConfigured } from '../config/firebase';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;
let storage: FirebaseStorage;
let googleAuthProvider: GoogleAuthProvider;
let analytics: Analytics | null = null;
let lastTrackedPagePath: string | null = null;

if (typeof window !== 'undefined') {
  lastTrackedPagePath = `${window.location.pathname}${window.location.search}`;
}

export function trackPageView(path: string, title?: string): void {
  if (typeof window === 'undefined') return;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (normalized === lastTrackedPagePath) return;
  lastTrackedPagePath = normalized;

  if (typeof window.gtag === 'function') {
    window.gtag('event', 'page_view', {
      page_path: normalized,
      page_title: title || document.title,
      page_location: window.location.href,
    });
  }
}

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);

  const dbId = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? firebaseConfig.firestoreDatabaseId
    : undefined;

  db = dbId ? getFirestore(app, dbId) : getFirestore(app);

  const bucket = firebaseConfig.storageBucket || 'alfa-news-service-test-project.firebasestorage.app';
  storage = getStorage(app, bucket.startsWith('gs://') ? bucket : `gs://${bucket}`);

  googleAuthProvider = new GoogleAuthProvider();
  googleAuthProvider.setCustomParameters({
    prompt: 'select_account',
  });

  if (typeof window !== 'undefined' && firebaseConfig.measurementId) {
    isSupported()
      .then((supported) => {
        if (supported && !analytics) {
          // index.html already sends the initial page_view via gtag('config', ...)
          analytics = initializeAnalytics(app, {
            config: {
              send_page_view: false,
            },
          });
        }
      })
      .catch(() => {
        // Ignore analytics initialization errors in restricted browsers/ad-blockers
      });
  }
} else {
  console.warn('NewsPress: Firebase is not fully configured in environment. Operating in mock seed mode.');
}

export { app, auth, db, storage, googleAuthProvider, analytics };
