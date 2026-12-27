/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GCP_FIREBASE_CONFIG } from './gcpFirebaseConfig';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

const getEnvVar = (name: string): string => {
  if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[name]) {
    return import.meta.env[name];
  }
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    return process.env[name] as string;
  }
  return '';
};

const resolveAuthDomain = (): string => {
  const configured = getEnvVar('VITE_FIREBASE_AUTH_DOMAIN') || GCP_FIREBASE_CONFIG.authDomain || 'youpress.in';
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    if (host === 'youpress.in' || host === 'www.youpress.in') {
      return 'youpress.in';
    }
    if (
      host === 'alfa-news-service-test-project.web.app' ||
      host === 'alfa-news-service-test-project.firebaseapp.com'
    ) {
      return host;
    }
  }
  return configured;
};

const resolveFirestoreDatabaseId = (): string => {
  const raw = (getEnvVar('VITE_FIREBASE_FIRESTORE_DATABASE_ID') || GCP_FIREBASE_CONFIG.firestoreDatabaseId || '(default)').trim();
  // Never route back to a legacy AI Studio named database even if an external env injects one
  if (!raw || raw === '(default)' || /^ai-studio-/i.test(raw)) {
    return '(default)';
  }
  return raw;
};

export const firebaseConfig: FirebaseClientConfig = {
  apiKey: getEnvVar('VITE_FIREBASE_API_KEY') || '',
  authDomain: resolveAuthDomain(),
  projectId: getEnvVar('VITE_FIREBASE_PROJECT_ID') || GCP_FIREBASE_CONFIG.projectId,
  storageBucket: getEnvVar('VITE_FIREBASE_STORAGE_BUCKET') || GCP_FIREBASE_CONFIG.storageBucket,
  messagingSenderId: getEnvVar('VITE_FIREBASE_MESSAGING_SENDER_ID') || GCP_FIREBASE_CONFIG.messagingSenderId,
  appId: getEnvVar('VITE_FIREBASE_APP_ID') || GCP_FIREBASE_CONFIG.appId,
  measurementId: getEnvVar('VITE_FIREBASE_MEASUREMENT_ID') || GCP_FIREBASE_CONFIG.measurementId,
  firestoreDatabaseId: resolveFirestoreDatabaseId(),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.startsWith('YOUR_') &&
    !firebaseConfig.projectId.startsWith('YOUR_')
);
