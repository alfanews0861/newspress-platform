/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * NewsPress Feedback, Suggestions & Public Roadmap Service
 * Manages Product Suggestions and Feature Requests with upvoting, status tracking,
 * Firestore persistence, server sync, and strict PII isolation.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import {
  FeatureSuggestion,
  FeatureSuggestionImpact,
  FeatureSuggestionStatus,
  FeatureSuggestionType,
} from '../types/communication';
import { NotificationCenterService } from './notificationCenterService';
import { handleFirestoreError, OperationType } from '../utils/firestoreError';
import { readLocalJson, readLocalString, writeLocalJson, writeLocalString } from '../utils/localStore';

const LOCAL_ROADMAP_KEY = 'newspress_feature_roadmap_v1';
const LOCAL_VOTED_IDS_KEY = 'newspress_feature_voted_ids_v1';
const LOCAL_VOTER_KEY = 'newspress_feature_voter_token_v1';

export const ROADMAP_MODULES = [
  'Editorial & Story Desk',
  'Print Edition & Page Designer',
  'Broadcast Studio',
  'Wire Marketplace',
  'Internal Messaging & Alerts',
  'Mobile Field App',
  'Billing, GSTIN & Payouts',
  'Other Platform Area',
] as const;

const SEED_ROADMAP_ITEMS: FeatureSuggestion[] = [
  {
    requestId: 'fr_seed_multi_edition_diff',
    type: 'feature_request',
    module: 'Print Edition & Page Designer',
    impact: 'daily_workflow',
    title: 'Side-by-Side City Edition Page Comparison Before Press Lock',
    description:
      'Allow managing editors to compare Page 1 and Page 3 layouts across morning city editions side by side before triggering the final preflight PDF package.',
    status: 'planned',
    upvotesCount: 34,
    authorDisplayName: 'Siddharth Rao',
    authorOrganization: 'Bengaluru Metro Post',
    authorUserId: 'seed_publisher_1',
    officialResponse:
      'Scheduled for the upcoming Print Edition Desk release with synchronized column overlay highlights.',
    createdAt: '2026-11-18T09:30:00.000Z',
    updatedAt: '2026-11-26T14:15:00.000Z',
  },
  {
    requestId: 'fr_seed_desk_handover_digest',
    type: 'suggestion',
    module: 'Internal Messaging & Alerts',
    impact: 'daily_workflow',
    title: 'Shift Handover Summary in Editorial Desk Channels',
    description:
      'Provide a pinned daily handover note template inside desk channels so night-shift copy editors can hand off pending stories cleanly to the morning desk.',
    status: 'in_progress',
    upvotesCount: 27,
    authorDisplayName: 'Ananya Chatterjee',
    authorOrganization: 'Eastern Chronicle',
    authorUserId: 'seed_publisher_2',
    officialResponse:
      'Desk channel pinning and structured handover cards are currently in active engineering development.',
    createdAt: '2026-11-20T11:45:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
  },
  {
    requestId: 'fr_seed_regional_gst_ledger',
    type: 'feature_request',
    module: 'Billing, GSTIN & Payouts',
    impact: 'critical_blocker',
    title: 'Consolidated Monthly TDS & GST Summary CSV for Reporter Payouts',
    description:
      'Export a single monthly reconciliation CSV grouped by reporter PAN and HSN/SAC code for quarterly accounting filings.',
    status: 'shipped',
    upvotesCount: 41,
    authorDisplayName: 'Rajeshwari Kulkarni',
    authorOrganization: 'Pune Civic Times',
    authorUserId: 'seed_publisher_3',
    officialResponse:
      'Shipped in Finance & Payouts — available under Payouts > Export Monthly Settlement Ledger.',
    createdAt: '2026-11-04T08:10:00.000Z',
    updatedAt: '2026-11-24T17:20:00.000Z',
  },
  {
    requestId: 'fr_seed_offline_field_captions',
    type: 'suggestion',
    module: 'Mobile Field App',
    impact: 'nice_to_have',
    title: 'Batch Photo Caption Entry for Field Reporters',
    description:
      'Allow field correspondents uploading 4-5 event photographs at once to apply a shared location & credit tag before editing individual captions.',
    status: 'under_review',
    upvotesCount: 18,
    authorDisplayName: 'Harpreet Gill',
    authorOrganization: 'North India Dispatch',
    authorUserId: 'seed_publisher_4',
    createdAt: '2026-11-28T13:20:00.000Z',
    updatedAt: '2026-11-28T13:20:00.000Z',
  },
];

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `fr_${Date.now()}`;
}

export function getLocalVoterToken(): string {
  const existing = readLocalString(LOCAL_VOTER_KEY, '');
  if (existing) return existing;
  const generated = `v_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
  writeLocalString(LOCAL_VOTER_KEY, generated);
  return generated;
}

let memoryRoadmapCache: FeatureSuggestion[] | null = null;
let memoryVotedIdsCache: Set<string> | null = null;

export class FeedbackRoadmapService {
  private static loadLocalItems(): FeatureSuggestion[] {
    if (memoryRoadmapCache && memoryRoadmapCache.length > 0) {
      return [...memoryRoadmapCache];
    }
    const saved = readLocalJson<FeatureSuggestion[]>(LOCAL_ROADMAP_KEY, []);
    if (saved.length > 0) {
      memoryRoadmapCache = [...saved];
      return saved;
    }
    memoryRoadmapCache = [...SEED_ROADMAP_ITEMS];
    writeLocalJson(LOCAL_ROADMAP_KEY, SEED_ROADMAP_ITEMS);
    return [...SEED_ROADMAP_ITEMS];
  }

  private static saveLocalItems(items: FeatureSuggestion[]): void {
    memoryRoadmapCache = [...items];
    writeLocalJson(LOCAL_ROADMAP_KEY, items);
  }

  public static getVotedIds(): Set<string> {
    if (memoryVotedIdsCache) {
      return new Set(memoryVotedIdsCache);
    }
    const arr = readLocalJson<string[]>(LOCAL_VOTED_IDS_KEY, []);
    const next = new Set(Array.isArray(arr) ? arr : []);
    memoryVotedIdsCache = new Set(next);
    return next;
  }

  private static saveVotedIds(ids: Set<string>): void {
    memoryVotedIdsCache = new Set(ids);
    writeLocalJson(LOCAL_VOTED_IDS_KEY, Array.from(ids));
  }

  public static async listRoadmapItems(): Promise<{
    items: FeatureSuggestion[];
    votedIds: Set<string>;
  }> {
    const mergedMap = new Map<string, FeatureSuggestion>();
    this.loadLocalItems().forEach((item) => mergedMap.set(item.requestId, item));

    const votedIds = this.getVotedIds();

    // 1. Fetch from Express backend /api/roadmap
    try {
      const resp = await fetch('/api/roadmap');
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        const data = await resp.json();
        if (Array.isArray(data?.items)) {
          data.items.forEach((item: FeatureSuggestion) => {
            if (item?.requestId) {
              mergedMap.set(item.requestId, item);
            }
          });
        }
      }
    } catch {
      // Non-fatal on static preview
    }

    // 2. Fetch from Firestore when configured
    if (isFirebaseConfigured && db) {
      try {
        const q = query(
          collection(db, 'featureRequests'),
          orderBy('upvotesCount', 'desc'),
          limit(100)
        );
        const snap = await getDocs(q);
        snap.docs.forEach((d) => {
          const item = d.data() as FeatureSuggestion;
          if (item?.requestId) {
            mergedMap.set(item.requestId, item);
          }
        });

        if (auth?.currentUser?.uid) {
          const vq = query(
            collection(db, 'featureVotes'),
            where('voterId', '==', auth.currentUser.uid),
            limit(200)
          );
          const vsnap = await getDocs(vq);
          vsnap.docs.forEach((vd) => {
            const v = vd.data() as { requestId?: string };
            if (v?.requestId) votedIds.add(v.requestId);
          });
          this.saveVotedIds(votedIds);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.LIST, 'featureRequests');
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    const items = Array.from(mergedMap.values()).sort(
      (a, b) => b.upvotesCount - a.upvotesCount || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    this.saveLocalItems(items);
    return { items, votedIds };
  }

  public static async createRoadmapItem(input: {
    requestId?: string;
    type: FeatureSuggestionType;
    module: string;
    impact: FeatureSuggestionImpact;
    title: string;
    description: string;
    authorDisplayName: string;
    authorOrganization?: string;
    authorUserId?: string;
  }): Promise<FeatureSuggestion> {
    const now = new Date().toISOString();
    const requestId = sanitizeId(
      input.requestId || `fr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`
    );
    const activeUid = auth?.currentUser?.uid || input.authorUserId || 'guest';

    const record: FeatureSuggestion = {
      requestId,
      type: input.type,
      module: String(input.module || 'Editorial & Story Desk').slice(0, 80),
      impact: input.impact || 'daily_workflow',
      title: String(input.title || '').trim().slice(0, 180),
      description: String(input.description || '').trim().slice(0, 2400),
      status: 'under_review',
      upvotesCount: 1,
      authorDisplayName: String(input.authorDisplayName || 'Publisher').trim().slice(0, 100),
      authorOrganization: input.authorOrganization?.trim().slice(0, 120) || undefined,
      authorUserId: String(activeUid).slice(0, 128),
      createdAt: now,
      updatedAt: now,
    };

    const current = this.loadLocalItems();
    this.saveLocalItems([record, ...current.filter((i) => i.requestId !== requestId)]);
    const voted = this.getVotedIds();
    voted.add(requestId);
    this.saveVotedIds(voted);

    // Persist in Firestore when authenticated
    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      const docPath = `featureRequests/${requestId}`;
      try {
        const payload: Record<string, unknown> = {
          requestId: record.requestId,
          type: record.type,
          module: record.module,
          impact: record.impact,
          title: record.title,
          description: record.description,
          status: 'under_review',
          upvotesCount: 1,
          authorDisplayName: record.authorDisplayName,
          authorUserId: uid,
          createdAt: now,
          updatedAt: now,
        };
        if (record.authorOrganization) {
          payload.authorOrganization = record.authorOrganization;
        }
        await setDoc(doc(db, 'featureRequests', requestId), payload);

        const voteId = sanitizeId(`${requestId}_${uid}`);
        await setDoc(doc(db, 'featureVotes', voteId), {
          voteId,
          requestId,
          voterId: uid,
          createdAt: now,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.CREATE, docPath);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    return record;
  }

  public static async toggleUpvote(
    requestId: string,
    currentUserId?: string
  ): Promise<{ item: FeatureSuggestion; hasVoted: boolean }> {
    const items = this.loadLocalItems();
    const target = items.find((i) => i.requestId === requestId);
    if (!target) {
      throw new Error('Roadmap item not found.');
    }

    const votedIds = this.getVotedIds();
    const alreadyVoted = votedIds.has(requestId);
    const delta = alreadyVoted ? -1 : 1;
    const nextCount = Math.max(0, (target.upvotesCount || 0) + delta);
    const now = new Date().toISOString();

    const updated: FeatureSuggestion = {
      ...target,
      upvotesCount: nextCount,
      updatedAt: now,
    };

    if (alreadyVoted) {
      votedIds.delete(requestId);
    } else {
      votedIds.add(requestId);
    }
    this.saveVotedIds(votedIds);
    this.saveLocalItems(items.map((i) => (i.requestId === requestId ? updated : i)));

    // Sync with Express server endpoint
    const voterKey = auth?.currentUser?.uid || currentUserId || getLocalVoterToken();
    try {
      await fetch(`/api/roadmap/${encodeURIComponent(requestId)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voterKey, action: alreadyVoted ? 'remove' : 'add' }),
      });
    } catch {
      // Non-blocking on static preview
    }

    // Sync with Firestore when authenticated (for non-seed items or items stored in Firestore)
    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      const voteId = sanitizeId(`${requestId}_${uid}`);
      try {
        if (alreadyVoted) {
          await deleteDoc(doc(db, 'featureVotes', voteId));
        } else {
          await setDoc(doc(db, 'featureVotes', voteId), {
            voteId,
            requestId,
            voterId: uid,
            createdAt: now,
          });
        }
        await updateDoc(doc(db, 'featureRequests', requestId), {
          upvotesCount: nextCount,
          updatedAt: now,
        });
      } catch {
        // Seed items may only exist locally until created in Firestore
      }
    }

    return { item: updated, hasVoted: !alreadyVoted };
  }

  public static async updateStatus(input: {
    requestId: string;
    status: FeatureSuggestionStatus;
    officialResponse?: string;
    tenantId?: string;
    actorEmail?: string;
    platformRole?: string;
  }): Promise<FeatureSuggestion> {
    const items = this.loadLocalItems();
    const target = items.find((i) => i.requestId === input.requestId);
    if (!target) {
      throw new Error('Roadmap item not found.');
    }

    const now = new Date().toISOString();
    const cleanResponse = input.officialResponse?.trim().slice(0, 800);
    const updated: FeatureSuggestion = {
      ...target,
      status: input.status,
      officialResponse: cleanResponse !== undefined ? cleanResponse : target.officialResponse,
      updatedAt: now,
    };

    this.saveLocalItems(items.map((i) => (i.requestId === input.requestId ? updated : i)));

    try {
      await fetch(`/api/roadmap/${encodeURIComponent(input.requestId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: input.status,
          officialResponse: cleanResponse,
          actorEmail: input.actorEmail,
          platformRole: input.platformRole,
        }),
      });
    } catch {
      // Non-blocking
    }

    if (isFirebaseConfigured && db && auth?.currentUser?.uid) {
      try {
        const updatePayload: Record<string, unknown> = {
          status: input.status,
          updatedAt: now,
        };
        if (cleanResponse !== undefined) {
          updatePayload.officialResponse = cleanResponse;
        }
        await updateDoc(doc(db, 'featureRequests', input.requestId), updatePayload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, `featureRequests/${input.requestId}`);
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    // Notify submitter when a status update is published
    if (target.authorUserId && !target.authorUserId.startsWith('seed_') && target.authorUserId !== 'guest') {
      const label = input.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      await NotificationCenterService.dispatch({
        tenantId: input.tenantId || 'default',
        recipientUserId: target.authorUserId,
        category: 'feedback',
        type: 'FEATURE_REQUEST_UPDATED',
        title: `Roadmap Update: ${label}`,
        message: `Your ${target.type === 'feature_request' ? 'feature request' : 'suggestion'} "${target.title}" is now marked ${label}.`,
        actionUrl: '/contact?tab=roadmap',
        entityId: target.requestId,
      });
    }

    return updated;
  }
}
