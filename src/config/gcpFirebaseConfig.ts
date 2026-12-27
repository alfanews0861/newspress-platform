/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Pure Google Cloud Platform (GCP) Firebase client & server defaults.
 * Always targets the project's `(default)` Cloud Firestore database.
 */

export const GCP_FIREBASE_CONFIG = {
  projectId: 'alfa-news-service-test-project',
  appId: '1:970306052942:web:0ac1abf5337eb4a422b41f',
  authDomain: 'youpress.in',
  firestoreDatabaseId: '(default)',
  storageBucket: 'alfa-news-service-test-project.firebasestorage.app',
  messagingSenderId: '970306052942',
  measurementId: 'G-534J8MHTSJ',
  oAuthClientId: '970306052942-v8nui4keia6k8kvvntgh02hset1qcqi8.apps.googleusercontent.com',
} as const;
