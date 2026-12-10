/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Authenticated API Fetch Utility
 * Automatically attaches the signed-in Firebase user's ID token as a Bearer credential
 * for all protected server-side studio, newspaper, quota, and billing endpoints.
 */

import { auth } from '../services/firebase';

export async function getFirebaseBearerToken(forceRefresh = false): Promise<string | null> {
  try {
    const currentUser = auth?.currentUser;
    if (!currentUser) return null;
    const token = await currentUser.getIdToken(forceRefresh);
    return token || null;
  } catch {
    return null;
  }
}

export async function getAuthenticatedHeaders(
  extraHeaders?: Record<string, string>
): Promise<Record<string, string>> {
  const token = await getFirebaseBearerToken(false);
  return {
    ...(extraHeaders || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getFirebaseBearerToken(false);
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, {
    ...init,
    headers,
  });
}
