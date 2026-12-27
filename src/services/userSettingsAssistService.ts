/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Assisted User Settings & Office Support Staff Management Service
 * Enables authorized Platform Admins and active Office Support Team staff
 * to inspect and configure publisher settings on a user's behalf with full immutable auditing.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { isFirebaseConfigured } from '../config/firebase';
import { sanitizeFirestore } from '../utils/sanitizeFirestore';
import {
  createEmptyDeliverySettings,
  normalizeIndianPhoneClient,
  normalizeTelegramHandleClient,
} from './editionDeliveryService';
import { DEFAULT_BRANDING_SETTINGS } from './youtubeService';
import type {
  EditionDeliveryLog,
  EditionDeliverySettings,
  TelegramTargetConfig,
} from '../types/editionDelivery';
import type { YouTubeChannelBrandingSettings } from '../types/youtube';

export type SupportStaffStatus = 'active' | 'inactive';

export interface SupportStaffMember {
  uid: string;
  email: string;
  displayName: string;
  role: 'support_staff';
  status: SupportStaffStatus;
  permissions: string[];
  notes?: string;
  addedByUid: string;
  addedByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssistActorInfo {
  uid: string;
  email: string;
  displayName: string;
  role: 'platform_admin' | 'support_staff';
}

export type SettingsSectionKey =
  | 'profile'
  | 'organization'
  | 'publication'
  | 'delivery'
  | 'broadcast';

export interface AssistedUserDirectoryItem {
  uid: string;
  tenantId: string;
  email: string;
  displayName: string;
  phoneNumber: string;
  organizationName: string;
  accountStatus: string;
  onboardingCompleted: boolean;
  publicationCount: number;
  primaryBrandName: string;
  hasPhone: boolean;
  hasOrganization: boolean;
  hasPublication: boolean;
  hasWhatsapp: boolean;
  hasTelegram: boolean;
  hasBroadcastSettings: boolean;
  completionScore: number; // 0 to 6
  updatedAt?: string;
}

export interface EditableProfileSettings {
  displayName: string;
  phoneNumber: string;
  onboardingCompleted: boolean;
  personId: string;
  legalName: string;
  penName: string;
  pressAccreditationId: string;
  bio: string;
}

export interface EditableOrganizationSettings {
  tenantId: string;
  organizationName: string;
  legalName: string;
  tagline: string;
  primaryTimezone: string;
  publicationFrequency: 'daily' | 'weekly' | 'digital_continuous';
  contactEmail: string;
  contactPhone: string;
  editorialDeskEmail: string;
  pressHotline: string;
  city: string;
  country: string;
}

export interface EditablePublicationRecord {
  pubId: string;
  uid: string;
  tenantId: string;
  brandId: string;
  brandName: string;
  code: string;
  language: string;
  frequency: string;
  paperSize: string;
  pageCount: number;
  defaultColumnCount: number;
  editionsList: string[];
  publisherName: string;
  rniNumber: string;
  autoGenerateEnabled: boolean;
  masthead: {
    title: string;
    subtitle: string;
    fontFamily: string;
    style: string;
    showDate: boolean;
    showEditionNumber: boolean;
    showPrice: boolean;
    priceText: string;
    borderColor: string;
    showLogo: boolean;
    logoPlacement: 'left' | 'center' | 'right' | 'full_banner';
    logoHeightPx: number;
    logoUrl?: string;
  };
  updatedAt?: string;
}

export interface SettingsAuditEntry {
  auditId: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  actorName?: string;
  action: string;
  targetUid: string;
  targetEmail?: string;
  tenantId?: string;
  section?: string;
  reason?: string;
  changedFields?: string[];
  timestamp: string;
}

export interface UserSettingsBundle {
  uid: string;
  email: string;
  tenantId: string;
  profile: EditableProfileSettings;
  organization: EditableOrganizationSettings;
  publications: EditablePublicationRecord[];
  delivery: EditionDeliverySettings;
  deliveryLogs: EditionDeliveryLog[];
  broadcast: YouTubeChannelBrandingSettings;
  auditHistory: SettingsAuditEntry[];
}

function sanitizeIdPart(raw: string, maxLen = 60): string {
  return (
    String(raw || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, maxLen) || 'default'
  );
}

function ensureDb() {
  if (!isFirebaseConfigured || !db) {
    throw new Error('Database service is not configured.');
  }
  return db;
}

function formatFirestoreError(err: any, fallback: string): Error {
  const code = String(err?.code || '');
  if (code === 'permission-denied') {
    return new Error(
      'Permission denied. Confirm your staff account is active and updated security rules are deployed.'
    );
  }
  return new Error(err?.message || fallback);
}

async function appendSettingsAuditLog(params: {
  actor: AssistActorInfo;
  action: string;
  targetUid: string;
  targetEmail: string;
  tenantId: string;
  section: string;
  reason: string;
  changedFields: string[];
}): Promise<void> {
  if (!isFirebaseConfigured || !db) return;
  const auditId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload = sanitizeFirestore({
    auditId,
    actorId: params.actor.uid,
    actorEmail: params.actor.email,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
    action: params.action,
    targetUid: params.targetUid,
    targetEmail: params.targetEmail,
    tenantId: params.tenantId || `tenant_${params.targetUid}`,
    section: params.section,
    reason: String(params.reason || 'Assisted configuration update by authorized team').slice(0, 400),
    changedFields: params.changedFields.slice(0, 40),
    timestamp: new Date().toISOString(),
  });
  try {
    await setDoc(doc(db, 'auditLogs', auditId), payload);
  } catch (err) {
    console.warn('[UserSettingsAssistService] Audit log write warning:', err);
  }
}

export function createBlankPublication(uid: string, tenantId: string): EditablePublicationRecord {
  const brandId = `brand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const pubId = `${sanitizeIdPart(uid, 60)}_${sanitizeIdPart(brandId, 60)}`;
  return {
    pubId,
    uid,
    tenantId: tenantId || `tenant_${uid}`,
    brandId,
    brandName: '',
    code: 'PUB',
    language: 'en',
    frequency: 'daily',
    paperSize: 'broadsheet',
    pageCount: 8,
    defaultColumnCount: 8,
    editionsList: ['Main Edition'],
    publisherName: '',
    rniNumber: '',
    autoGenerateEnabled: true,
    masthead: {
      title: '',
      subtitle: '',
      fontFamily: 'Cinzel, serif',
      style: 'classic_blackletter',
      showDate: true,
      showEditionNumber: true,
      showPrice: true,
      priceText: '₹5.00',
      borderColor: '#1a73e8',
      showLogo: true,
      logoPlacement: 'left',
      logoHeightPx: 58,
    },
  };
}

export const UserSettingsAssistService = {
  /**
   * Checks whether a given UID currently holds an active Office Support Team record.
   */
  async checkIsActiveSupportStaff(uid: string): Promise<boolean> {
    if (!uid || !isFirebaseConfigured || !db) return false;
    try {
      const snap = await getDoc(doc(db, 'supportStaff', uid));
      if (!snap.exists()) return false;
      const data = snap.data() as Record<string, any>;
      return data.status === 'active';
    } catch {
      return false;
    }
  },

  /**
   * Lists all Office Support Team staff accounts (Platform Admin only).
   */
  async listSupportStaff(): Promise<SupportStaffMember[]> {
    const database = ensureDb();
    try {
      const snap = await getDocs(query(collection(database, 'supportStaff'), limit(100)));
      return snap.docs
        .map((d) => {
          const data = d.data() as Record<string, any>;
          return {
            uid: String(data.uid || d.id),
            email: String(data.email || ''),
            displayName: String(data.displayName || data.email || d.id),
            role: 'support_staff' as const,
            status: (data.status === 'inactive' ? 'inactive' : 'active') as SupportStaffStatus,
            permissions: Array.isArray(data.permissions)
              ? data.permissions.map(String)
              : ['user_settings.manage', 'support.view', 'support.manage'],
            notes: data.notes ? String(data.notes) : '',
            addedByUid: String(data.addedByUid || ''),
            addedByEmail: String(data.addedByEmail || ''),
            createdAt: String(data.createdAt || ''),
            updatedAt: String(data.updatedAt || ''),
          };
        })
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
    } catch (err) {
      throw formatFirestoreError(err, 'Unable to load support team members.');
    }
  },

  /**
   * Grants Office Support Team access to a user account (Platform Admin only).
   * Requires a valid user UID (or resolves it by matching email in `users`).
   */
  async addOrUpdateSupportStaff(params: {
    uid?: string;
    email: string;
    displayName: string;
    notes?: string;
    actor: AssistActorInfo;
  }): Promise<SupportStaffMember> {
    const database = ensureDb();
    const cleanEmail = String(params.email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid staff email address.');
    }

    let resolvedUid = String(params.uid || '').trim();
    if (!resolvedUid) {
      const userSnap = await getDocs(
        query(collection(database, 'users'), where('email', '==', cleanEmail), limit(1))
      );
      if (userSnap.empty) {
        throw new Error(
          'No registered user account found with this email. Ask the staff member to sign in once first, or select them from the user dropdown.'
        );
      }
      resolvedUid = userSnap.docs[0].id;
    }

    const now = new Date().toISOString();
    const record: SupportStaffMember = {
      uid: resolvedUid,
      email: cleanEmail,
      displayName: String(params.displayName || cleanEmail.split('@')[0]).trim().slice(0, 120),
      role: 'support_staff',
      status: 'active',
      permissions: ['user_settings.manage', 'support.view', 'support.manage'],
      notes: String(params.notes || '').trim().slice(0, 300),
      addedByUid: params.actor.uid,
      addedByEmail: params.actor.email,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(database, 'supportStaff', resolvedUid), sanitizeFirestore(record), {
        merge: true,
      });
      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'GRANT_SUPPORT_STAFF',
        targetUid: resolvedUid,
        targetEmail: cleanEmail,
        tenantId: `tenant_${resolvedUid}`,
        section: 'support_team',
        reason: params.notes || 'Added Office Support Team member',
        changedFields: ['status', 'permissions', 'displayName'],
      });
      return record;
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save support staff record.');
    }
  },

  async setSupportStaffStatus(
    member: SupportStaffMember,
    status: SupportStaffStatus,
    actor: AssistActorInfo
  ): Promise<void> {
    const database = ensureDb();
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(database, 'supportStaff', member.uid), {
        status,
        updatedAt: now,
      });
      await appendSettingsAuditLog({
        actor,
        action: 'UPDATE_SUPPORT_STAFF_STATUS',
        targetUid: member.uid,
        targetEmail: member.email,
        tenantId: `tenant_${member.uid}`,
        section: 'support_team',
        reason: `Changed support access status to ${status}`,
        changedFields: ['status'],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to update support staff status.');
    }
  },

  async removeSupportStaff(member: SupportStaffMember, actor: AssistActorInfo): Promise<void> {
    const database = ensureDb();
    try {
      await deleteDoc(doc(database, 'supportStaff', member.uid));
      await appendSettingsAuditLog({
        actor,
        action: 'REVOKE_SUPPORT_STAFF',
        targetUid: member.uid,
        targetEmail: member.email,
        tenantId: `tenant_${member.uid}`,
        section: 'support_team',
        reason: 'Removed Office Support Team access',
        changedFields: ['supportStaff'],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to remove support staff access.');
    }
  },

  /**
   * Loads a bounded user directory with configuration-completeness flags
   * for Support Operations Desk triage.
   */
  async loadAssistedUsersDirectory(): Promise<AssistedUserDirectoryItem[]> {
    const database = ensureDb();
    try {
      const [usersSnap, tenantsSnap, pubsSnap, deliverySnap] = await Promise.all([
        getDocs(query(collection(database, 'users'), limit(300))),
        getDocs(query(collection(database, 'tenants'), limit(300))).catch(() => null),
        getDocs(query(collection(database, 'userPublications'), limit(500))).catch(() => null),
        getDocs(query(collection(database, 'editionDeliverySettings'), limit(300))).catch(() => null),
      ]);

      const tenantMap = new Map<string, Record<string, any>>();
      tenantsSnap?.docs.forEach((d) => tenantMap.set(d.id, d.data() as Record<string, any>));

      const pubsByUid = new Map<string, Array<Record<string, any>>>();
      pubsSnap?.docs.forEach((d) => {
        const data = d.data() as Record<string, any>;
        const uid = String(data.uid || '');
        if (!uid) return;
        const list = pubsByUid.get(uid) || [];
        list.push(data);
        pubsByUid.set(uid, list);
      });

      const deliveryByUid = new Map<string, Record<string, any>>();
      deliverySnap?.docs.forEach((d) => deliveryByUid.set(d.id, d.data() as Record<string, any>));

      const items: AssistedUserDirectoryItem[] = usersSnap.docs.map((d) => {
        const data = d.data() as Record<string, any>;
        const uid = String(data.uid || d.id);
        const tenantId = String(data.activeTenantId || `tenant_${uid}`);
        const tenant = tenantMap.get(tenantId);
        const pubs = pubsByUid.get(uid) || [];
        const delivery = deliveryByUid.get(uid);
        const phone = String(data.phoneNumber || tenant?.contact?.phone || '').trim();
        const orgName = String(tenant?.organizationName || '').trim();
        const yt = data.youtubeChannelSettings as Partial<YouTubeChannelBrandingSettings> | undefined;

        const hasPhone = phone.replace(/\D/g, '').length >= 10;
        const hasOrganization = orgName.length >= 2;
        const hasPublication = pubs.length > 0;
        const hasWhatsapp = Boolean(
          delivery?.whatsapp?.enabled &&
            delivery?.whatsapp?.consentGranted &&
            String(delivery?.whatsapp?.phoneNumber || '').trim().length >= 10
        );
        const hasTelegram = Boolean(
          delivery?.telegram?.enabled &&
            Array.isArray(delivery?.telegram?.targets) &&
            delivery.telegram.targets.length > 0
        );
        const hasBroadcastSettings = Boolean(
          yt && (yt.voiceActorId || yt.defaultLanguage || yt.watermark?.text)
        );

        const completionScore = [
          hasPhone,
          hasOrganization,
          hasPublication,
          hasWhatsapp,
          hasTelegram,
          hasBroadcastSettings,
        ].filter(Boolean).length;

        return {
          uid,
          tenantId,
          email: String(data.email || ''),
          displayName: String(data.displayName || data.email || 'Unnamed User'),
          phoneNumber: phone,
          organizationName: orgName || 'Not Configured',
          accountStatus: String(data.status || 'active'),
          onboardingCompleted: Boolean(data.onboardingCompleted),
          publicationCount: pubs.length,
          primaryBrandName: pubs[0]?.brandName ? String(pubs[0].brandName) : '',
          hasPhone,
          hasOrganization,
          hasPublication,
          hasWhatsapp,
          hasTelegram,
          hasBroadcastSettings,
          completionScore,
          updatedAt: String(data.updatedAt || data.createdAt || ''),
        };
      });

      return items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    } catch (err) {
      throw formatFirestoreError(err, 'Unable to load user directory.');
    }
  },

  /**
   * Loads the complete editable settings bundle for a specific user.
   */
  async loadUserSettingsBundle(params: {
    uid: string;
    tenantId?: string;
    email?: string;
    displayName?: string;
  }): Promise<UserSettingsBundle> {
    const database = ensureDb();
    const uid = params.uid.trim();
    const fallbackTenantId = params.tenantId?.trim() || `tenant_${uid}`;
    const personId = `person_${uid}`;

    try {
      const [userSnap, personSnap, tenantSnap, pubsSnap, deliverySnap, logsSnap, auditSnap] =
        await Promise.all([
          getDoc(doc(database, 'users', uid)),
          getDoc(doc(database, 'persons', personId)).catch(() => null),
          getDoc(doc(database, 'tenants', fallbackTenantId)).catch(() => null),
          getDocs(
            query(collection(database, 'userPublications'), where('uid', '==', uid), limit(25))
          ).catch(() => null),
          getDoc(doc(database, 'editionDeliverySettings', uid)).catch(() => null),
          getDocs(
            query(collection(database, 'editionDeliveryLogs'), where('uid', '==', uid), limit(20))
          ).catch(() => null),
          getDocs(
            query(
              collection(database, 'auditLogs'),
              where('targetUid', '==', uid),
              where('action', '==', 'UPDATE_USER_SETTINGS'),
              limit(30)
            )
          ).catch(() => null),
        ]);

      const userData = (userSnap.exists() ? userSnap.data() : {}) as Record<string, any>;
      const resolvedTenantId = String(userData.activeTenantId || fallbackTenantId);
      const effectiveTenantSnap =
        resolvedTenantId !== fallbackTenantId
          ? await getDoc(doc(database, 'tenants', resolvedTenantId)).catch(() => tenantSnap)
          : tenantSnap;

      const personData = (personSnap?.exists() ? personSnap.data() : {}) as Record<string, any>;
      const tenantData = (effectiveTenantSnap?.exists()
        ? effectiveTenantSnap.data()
        : {}) as Record<string, any>;
      const contactData = (tenantData.contact || {}) as Record<string, any>;

      const email = String(userData.email || params.email || personData.email || '');
      const displayName = String(
        userData.displayName || params.displayName || email.split('@')[0] || 'Publisher'
      );

      const profile: EditableProfileSettings = {
        displayName,
        phoneNumber: String(userData.phoneNumber || personData.phone || ''),
        onboardingCompleted: Boolean(userData.onboardingCompleted),
        personId: personSnap?.exists() ? personSnap.id : personId,
        legalName: String(personData.legalName || displayName),
        penName: String(personData.penName || ''),
        pressAccreditationId: String(personData.pressAccreditationId || ''),
        bio: String(personData.bio || ''),
      };

      const rawFreq = String(tenantData.publicationFrequency || 'daily');
      const publicationFrequency: EditableOrganizationSettings['publicationFrequency'] =
        rawFreq === 'weekly' || rawFreq === 'digital_continuous' ? rawFreq : 'daily';

      const organization: EditableOrganizationSettings = {
        tenantId: resolvedTenantId,
        organizationName: String(tenantData.organizationName || ''),
        legalName: String(tenantData.legalName || ''),
        tagline: String(tenantData.tagline || ''),
        primaryTimezone: String(tenantData.primaryTimezone || 'Asia/Kolkata'),
        publicationFrequency,
        contactEmail: String(contactData.email || email),
        contactPhone: String(contactData.phone || profile.phoneNumber || ''),
        editorialDeskEmail: String(contactData.editorialDeskEmail || ''),
        pressHotline: String(contactData.pressHotline || ''),
        city: String(contactData.city || ''),
        country: String(contactData.country || 'India'),
      };

      const publications: EditablePublicationRecord[] = (pubsSnap?.docs || []).map((docSnap) => {
        const d = docSnap.data() as Record<string, any>;
        const mh = (d.masthead || {}) as Record<string, any>;
        return {
          pubId: docSnap.id,
          uid: String(d.uid || uid),
          tenantId: String(d.tenantId || resolvedTenantId),
          brandId: String(d.brandId || docSnap.id),
          brandName: String(d.brandName || ''),
          code: String(d.code || 'PUB'),
          language: String(d.language || 'en'),
          frequency: String(d.frequency || 'daily'),
          paperSize: String(d.paperSize || 'broadsheet'),
          pageCount: Math.max(2, Math.min(32, Number(d.pageCount) || 8)),
          defaultColumnCount: Math.max(4, Math.min(12, Number(d.defaultColumnCount) || 8)),
          editionsList:
            Array.isArray(d.editionsList) && d.editionsList.length > 0
              ? d.editionsList.map(String)
              : ['Main Edition'],
          publisherName: String(d.publisherName || ''),
          rniNumber: String(d.rniNumber || ''),
          autoGenerateEnabled: d.autoGenerateEnabled !== false,
          masthead: {
            title: String(mh.title || d.brandName || ''),
            subtitle: String(mh.subtitle || ''),
            fontFamily: String(mh.fontFamily || 'Cinzel, serif'),
            style: String(mh.style || 'classic_blackletter'),
            showDate: mh.showDate !== false,
            showEditionNumber: mh.showEditionNumber !== false,
            showPrice: mh.showPrice !== false,
            priceText: String(mh.priceText || '₹5.00'),
            borderColor: String(mh.borderColor || '#1a73e8'),
            showLogo: mh.showLogo !== false,
            logoPlacement: (['left', 'center', 'right', 'full_banner'].includes(mh.logoPlacement)
              ? mh.logoPlacement
              : 'left') as EditablePublicationRecord['masthead']['logoPlacement'],
            logoHeightPx: Number(mh.logoHeightPx) || 58,
            ...(mh.logoUrl ? { logoUrl: String(mh.logoUrl) } : {}),
          },
          updatedAt: d.updatedAt ? String(d.updatedAt) : undefined,
        };
      });

      const emptyDelivery = createEmptyDeliverySettings(uid, resolvedTenantId);
      const deliveryRaw = deliverySnap?.exists()
        ? (deliverySnap.data() as Partial<EditionDeliverySettings>)
        : null;

      const delivery: EditionDeliverySettings = {
        uid,
        tenantId: deliveryRaw?.tenantId || resolvedTenantId,
        whatsapp: {
          ...emptyDelivery.whatsapp,
          ...(deliveryRaw?.whatsapp || {}),
        },
        telegram: {
          enabled: Boolean(deliveryRaw?.telegram?.enabled),
          targets: Array.isArray(deliveryRaw?.telegram?.targets)
            ? deliveryRaw!.telegram!.targets.slice(0, 15)
            : [],
        },
        triggers: {
          ...emptyDelivery.triggers,
          ...(deliveryRaw?.triggers || {}),
        },
        createdAt: deliveryRaw?.createdAt,
        updatedAt: deliveryRaw?.updatedAt,
      };

      const deliveryLogs: EditionDeliveryLog[] = (logsSnap?.docs || [])
        .map((d) => ({ ...(d.data() as EditionDeliveryLog), id: d.id }))
        .sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''));

      const ytRaw = (userData.youtubeChannelSettings || {}) as Partial<YouTubeChannelBrandingSettings>;
      const broadcast: YouTubeChannelBrandingSettings = {
        ...DEFAULT_BRANDING_SETTINGS,
        ...ytRaw,
        watermark: {
          ...DEFAULT_BRANDING_SETTINGS.watermark,
          ...(ytRaw.watermark || {}),
        },
        defaultTags: Array.isArray(ytRaw.defaultTags)
          ? ytRaw.defaultTags.map(String)
          : DEFAULT_BRANDING_SETTINGS.defaultTags,
      };

      const auditHistory: SettingsAuditEntry[] = (auditSnap?.docs || [])
        .map((d) => d.data() as SettingsAuditEntry)
        .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

      return {
        uid,
        email,
        tenantId: resolvedTenantId,
        profile,
        organization,
        publications,
        delivery,
        deliveryLogs,
        broadcast,
        auditHistory,
      };
    } catch (err) {
      throw formatFirestoreError(err, 'Unable to load user settings.');
    }
  },

  async saveUserProfileSettings(params: {
    targetUid: string;
    targetEmail: string;
    tenantId: string;
    profile: EditableProfileSettings;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<void> {
    const database = ensureDb();
    const now = new Date().toISOString();
    const cleanPhone = params.profile.phoneNumber.trim().slice(0, 30);
    const cleanDisplayName = params.profile.displayName.trim().slice(0, 120);

    try {
      await updateDoc(
        doc(database, 'users', params.targetUid),
        sanitizeFirestore({
          displayName: cleanDisplayName,
          phoneNumber: cleanPhone,
          onboardingCompleted: Boolean(params.profile.onboardingCompleted),
          updatedAt: now,
        })
      );

      await setDoc(
        doc(database, 'persons', params.profile.personId || `person_${params.targetUid}`),
        sanitizeFirestore({
          personId: params.profile.personId || `person_${params.targetUid}`,
          email: params.targetEmail,
          legalName: params.profile.legalName.trim().slice(0, 120) || cleanDisplayName,
          penName: params.profile.penName.trim().slice(0, 120),
          phone: cleanPhone,
          pressAccreditationId: params.profile.pressAccreditationId.trim().slice(0, 80),
          bio: params.profile.bio.trim().slice(0, 600),
          updatedAt: now,
        }),
        { merge: true }
      );

      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: params.tenantId,
        section: 'Profile & Contact',
        reason: params.reason,
        changedFields: [
          'displayName',
          'phoneNumber',
          'onboardingCompleted',
          'legalName',
          'penName',
          'pressAccreditationId',
          'bio',
        ],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save profile settings.');
    }
  },

  async saveUserOrganizationSettings(params: {
    targetUid: string;
    targetEmail: string;
    organization: EditableOrganizationSettings;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<void> {
    const database = ensureDb();
    const now = new Date().toISOString();
    const org = params.organization;
    const tenantRef = doc(database, 'tenants', org.tenantId);

    try {
      const existingSnap = await getDoc(tenantRef);
      const payload = sanitizeFirestore({
        organizationName: org.organizationName.trim().slice(0, 160),
        legalName: org.legalName.trim().slice(0, 160),
        tagline: org.tagline.trim().slice(0, 240),
        primaryTimezone: org.primaryTimezone.trim() || 'Asia/Kolkata',
        publicationFrequency: org.publicationFrequency,
        contact: {
          email: org.contactEmail.trim().slice(0, 160),
          phone: org.contactPhone.trim().slice(0, 30),
          editorialDeskEmail: org.editorialDeskEmail.trim().slice(0, 160),
          pressHotline: org.pressHotline.trim().slice(0, 30),
          city: org.city.trim().slice(0, 80),
          country: org.country.trim().slice(0, 80) || 'India',
        },
        updatedAt: now,
      });

      if (existingSnap.exists()) {
        await updateDoc(tenantRef, payload);
      } else {
        await setDoc(
          tenantRef,
          {
            tenantId: org.tenantId,
            status: 'active',
            subscriptionPlan: 'starter',
            defaultLocale: 'en-IN',
            createdAt: now,
            ...payload,
          },
          { merge: true }
        );
      }

      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: org.tenantId,
        section: 'Organization',
        reason: params.reason,
        changedFields: [
          'organizationName',
          'legalName',
          'tagline',
          'primaryTimezone',
          'publicationFrequency',
          'contact',
        ],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save organization settings.');
    }
  },

  async saveUserPublicationSettings(params: {
    targetUid: string;
    targetEmail: string;
    publication: EditablePublicationRecord;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<EditablePublicationRecord> {
    const database = ensureDb();
    const pub = params.publication;
    const cleanName = pub.brandName.trim().slice(0, 200);
    if (!cleanName) {
      throw new Error('Publication name is required.');
    }

    const now = new Date().toISOString();
    const safeBrandId = sanitizeIdPart(pub.brandId, 60);
    const pubId = pub.pubId || `${sanitizeIdPart(params.targetUid, 60)}_${safeBrandId}`;
    const safeLogo =
      pub.masthead.logoUrl && pub.masthead.logoUrl.startsWith('data:')
        ? pub.masthead.logoUrl.length <= 60000
          ? pub.masthead.logoUrl
          : undefined
        : pub.masthead.logoUrl?.slice(0, 1024);

    const record: EditablePublicationRecord = {
      ...pub,
      pubId,
      uid: params.targetUid,
      brandId: pub.brandId,
      brandName: cleanName,
      code: (pub.code.trim().toUpperCase() || cleanName.slice(0, 3).toUpperCase()).slice(0, 24),
      language: pub.language || 'en',
      frequency: pub.frequency || 'daily',
      paperSize: pub.paperSize || 'broadsheet',
      pageCount: Math.max(2, Math.min(32, Number(pub.pageCount) || 8)),
      defaultColumnCount: Math.max(4, Math.min(12, Number(pub.defaultColumnCount) || 8)),
      editionsList:
        pub.editionsList.map((e) => e.trim()).filter(Boolean).slice(0, 16).length > 0
          ? pub.editionsList.map((e) => e.trim()).filter(Boolean).slice(0, 16)
          : ['Main Edition'],
      publisherName: pub.publisherName.trim().slice(0, 160),
      rniNumber: pub.rniNumber.trim().slice(0, 80),
      autoGenerateEnabled: Boolean(pub.autoGenerateEnabled),
      masthead: {
        ...pub.masthead,
        title: (pub.masthead.title.trim() || cleanName).slice(0, 180),
        subtitle: pub.masthead.subtitle.trim().slice(0, 240),
        priceText: pub.masthead.priceText.trim().slice(0, 40),
        borderColor: pub.masthead.borderColor.trim().slice(0, 32) || '#1a73e8',
        logoHeightPx: Math.max(24, Math.min(160, Number(pub.masthead.logoHeightPx) || 58)),
        ...(safeLogo ? { logoUrl: safeLogo } : {}),
      },
      updatedAt: now,
    };

    try {
      await setDoc(doc(database, 'userPublications', pubId), sanitizeFirestore(record), {
        merge: true,
      });

      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: record.tenantId,
        section: `Paper & Brand (${cleanName})`,
        reason: params.reason,
        changedFields: [
          'brandName',
          'code',
          'language',
          'frequency',
          'paperSize',
          'pageCount',
          'defaultColumnCount',
          'editionsList',
          'masthead',
          'publisherName',
          'rniNumber',
        ],
      });

      return record;
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save publication settings.');
    }
  },

  async deleteUserPublication(params: {
    targetUid: string;
    targetEmail: string;
    tenantId: string;
    pubId: string;
    brandName: string;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<void> {
    const database = ensureDb();
    try {
      await deleteDoc(doc(database, 'userPublications', params.pubId));
      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: params.tenantId,
        section: `Paper & Brand (${params.brandName})`,
        reason: params.reason || 'Removed publication record during assisted setup',
        changedFields: ['deletedPublication'],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to delete publication record.');
    }
  },

  async saveUserDeliverySettings(params: {
    targetUid: string;
    targetEmail: string;
    tenantId: string;
    delivery: EditionDeliverySettings;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<EditionDeliverySettings> {
    const database = ensureDb();
    const now = new Date().toISOString();
    const normalizedPhone = normalizeIndianPhoneClient(params.delivery.whatsapp.phoneNumber).slice(
      0,
      20
    );

    if (params.delivery.whatsapp.enabled && normalizedPhone.length < 10) {
      throw new Error('Please enter a valid 10–15 digit WhatsApp number before enabling.');
    }
    if (params.delivery.whatsapp.enabled && !params.delivery.whatsapp.consentGranted) {
      throw new Error('WhatsApp consent confirmation must be checked before enabling.');
    }

    const sanitizedTargets: TelegramTargetConfig[] = (params.delivery.telegram.targets || [])
      .slice(0, 15)
      .map((t, idx) => ({
        id: String(t.id || `tg_${Date.now()}_${idx}`).slice(0, 48),
        label: String(t.label || 'Edition Channel').trim().slice(0, 60),
        chatId: normalizeTelegramHandleClient(t.chatId).slice(0, 100),
        type: (t.type === 'group' ? 'group' : 'channel') as TelegramTargetConfig['type'],
      }))
      .filter((t) => Boolean(t.chatId));

    const payload: EditionDeliverySettings = {
      uid: params.targetUid,
      tenantId: params.tenantId || `tenant_${params.targetUid}`,
      whatsapp: {
        enabled: Boolean(params.delivery.whatsapp.enabled),
        phoneNumber: normalizedPhone,
        consentGranted: Boolean(params.delivery.whatsapp.consentGranted),
        consentedAt: params.delivery.whatsapp.consentGranted
          ? params.delivery.whatsapp.consentedAt || now
          : undefined,
      },
      telegram: {
        enabled: Boolean(params.delivery.telegram.enabled),
        targets: sanitizedTargets,
      },
      triggers: {
        onNightlyEdition: params.delivery.triggers.onNightlyEdition !== false,
        onManualRegeneration: params.delivery.triggers.onManualRegeneration !== false,
      },
      updatedAt: now,
    };

    try {
      await setDoc(
        doc(database, 'editionDeliverySettings', params.targetUid),
        sanitizeFirestore(payload),
        { merge: true }
      );

      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: payload.tenantId,
        section: 'Delivery (WhatsApp & Telegram)',
        reason: params.reason,
        changedFields: ['whatsapp', 'telegram', 'triggers'],
      });

      return payload;
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save delivery settings.');
    }
  },

  async saveUserBroadcastSettings(params: {
    targetUid: string;
    targetEmail: string;
    tenantId: string;
    broadcast: YouTubeChannelBrandingSettings;
    actor: AssistActorInfo;
    reason: string;
  }): Promise<void> {
    const database = ensureDb();
    const now = new Date().toISOString();
    const b = params.broadcast;

    const sanitized: YouTubeChannelBrandingSettings = {
      ...DEFAULT_BRANDING_SETTINGS,
      ...b,
      speechRate: Math.max(0.8, Math.min(1.6, Number(b.speechRate) || 1.3)),
      defaultTags: Array.isArray(b.defaultTags)
        ? b.defaultTags
            .map((t) => String(t || '').trim().slice(0, 40))
            .filter(Boolean)
            .slice(0, 20)
        : DEFAULT_BRANDING_SETTINGS.defaultTags,
      descriptionTemplate: String(b.descriptionTemplate || '').slice(0, 2500),
      watermark: {
        ...DEFAULT_BRANDING_SETTINGS.watermark,
        ...b.watermark,
        text: String(b.watermark?.text || '').slice(0, 80),
        logoScalePercent: Math.max(5, Math.min(50, Number(b.watermark?.logoScalePercent) || 18)),
        logoOpacityPercent: Math.max(
          10,
          Math.min(100, Number(b.watermark?.logoOpacityPercent) || 90)
        ),
        logoXPercent: Math.max(0, Math.min(100, Number(b.watermark?.logoXPercent) ?? 88)),
        logoYPercent: Math.max(0, Math.min(100, Number(b.watermark?.logoYPercent) ?? 8)),
        scalePercent: Math.max(5, Math.min(50, Number(b.watermark?.scalePercent) || 18)),
        opacityPercent: Math.max(10, Math.min(100, Number(b.watermark?.opacityPercent) || 85)),
        xPercent: Math.max(0, Math.min(100, Number(b.watermark?.xPercent) ?? 50)),
        yPercent: Math.max(0, Math.min(100, Number(b.watermark?.yPercent) ?? 50)),
      },
    };

    try {
      await updateDoc(
        doc(database, 'users', params.targetUid),
        sanitizeFirestore({
          youtubeChannelSettings: sanitized,
          updatedAt: now,
        })
      );

      await appendSettingsAuditLog({
        actor: params.actor,
        action: 'UPDATE_USER_SETTINGS',
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        tenantId: params.tenantId,
        section: 'Broadcast Studio',
        reason: params.reason,
        changedFields: ['youtubeChannelSettings'],
      });
    } catch (err) {
      throw formatFirestoreError(err, 'Failed to save broadcast studio settings.');
    }
  },
};
