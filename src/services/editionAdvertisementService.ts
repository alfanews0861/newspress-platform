/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * NewsPress Phase 9 — Edition Advertisement Reservation Service
 * Manages commercial advertising slots, page allocations, and commercial lock enforcement.
 */

import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { EditionAdvertisementReservation } from '../types/editionWorkflow';
import { AuditService } from './auditService';
import { NotificationService } from './notificationService';

export class EditionAdvertisementService {
  private static adReservations: Map<string, EditionAdvertisementReservation> = new Map();
  private static lastSyncedByTenant: Map<string, number> = new Map();
  private static syncInFlightByTenant: Map<string, Promise<EditionAdvertisementReservation[]>> = new Map();
  private static readonly SYNC_TTL_MS = 10 * 60 * 1000;

  private static persistReservationToFirestore(reservation: EditionAdvertisementReservation): void {
    if (!db) return;
    setDoc(doc(db, 'edition_ad_reservations', reservation.reservationId), reservation, { merge: true }).catch(
      (err) => console.warn('[EditionAdvertisementService] Firestore write warning:', err)
    );
  }

  public static async syncFromFirestore(
    tenantId?: string,
    force = false
  ): Promise<EditionAdvertisementReservation[]> {
    if (!db) return Array.from(this.adReservations.values());
    const key = tenantId || '__all__';
    const lastAt = this.lastSyncedByTenant.get(key) || 0;
    if (!force && lastAt > 0 && Date.now() - lastAt < this.SYNC_TTL_MS) {
      return Array.from(this.adReservations.values());
    }
    const existing = this.syncInFlightByTenant.get(key);
    if (existing) return existing;

    const task = (async () => {
      try {
        const colRef = collection(db, 'edition_ad_reservations');
        const q = tenantId ? query(colRef, where('tenantId', '==', tenantId)) : colRef;
        const snap = await getDocs(q);
        snap.forEach((d) => {
          const item = d.data() as EditionAdvertisementReservation;
          if (item?.reservationId) {
            this.adReservations.set(item.reservationId, item);
          }
        });
        this.lastSyncedByTenant.set(key, Date.now());
      } catch (err) {
        console.warn('[EditionAdvertisementService] Firestore sync skipped:', err);
      } finally {
        this.syncInFlightByTenant.delete(key);
      }
      return Array.from(this.adReservations.values());
    })();
    this.syncInFlightByTenant.set(key, task);
    return task;
  }

  public static resetStore(): void {
    this.adReservations.clear();
  }

  /**
   * Reserves an advertisement zone on a specific edition page.
   */
  public static reserveAdvertisement(data: {
    tenantId: string;
    editionId: string;
    advertisementId: string;
    pageNumber: number;
    zoneId: string;
    sponsorName: string;
    priority?: number;
    rateCents?: number;
    imageUrl?: string;
    sizePreset?: EditionAdvertisementReservation['sizePreset'];
    reservedBy: string;
    dimensions?: {
      columnStart: number;
      columnSpan: number;
      rowStart: number;
      rowSpan: number;
    };
  }): { success: boolean; reservation?: EditionAdvertisementReservation; error?: string } {
    const reservationId = `ad-res-${data.editionId}-p${data.pageNumber}-${data.zoneId}-${Date.now()}`;
    const now = new Date().toISOString();

    const reservation: EditionAdvertisementReservation = {
      reservationId,
      tenantId: data.tenantId,
      editionId: data.editionId,
      advertisementId: data.advertisementId,
      pageNumber: data.pageNumber,
      zoneId: data.zoneId,
      priority: data.priority ?? 10,
      reservedBy: data.reservedBy,
      sponsorName: data.sponsorName,
      rateCents: data.rateCents,
      imageUrl: data.imageUrl,
      sizePreset: data.sizePreset,
      dimensions: data.dimensions,
      isCommerciallyLocked: false,
      status: 'RESERVED',
      createdAt: now,
      updatedAt: now,
    };

    this.adReservations.set(reservationId, reservation);
    this.persistReservationToFirestore(reservation);

    AuditService.logEvent({
      tenantId: data.tenantId,
      actorId: data.reservedBy,
      actorName: 'Ad Desk',
      actorRole: 'editor',
      action: 'ADVERTISEMENT_RESERVED',
      entityType: 'EditionAdvertisementReservation',
      entityId: reservationId,
      details: {
        editionId: data.editionId,
        pageNumber: data.pageNumber,
        sponsor: data.sponsorName,
        zoneId: data.zoneId,
      },
    });

    return { success: true, reservation };
  }

  /**
   * Commercially locks an advertisement so layout algorithms cannot overwrite or remove it.
   */
  public static lockAdvertisement(
    tenantId: string,
    reservationId: string,
    lockedBy: string
  ): { success: boolean; error?: string } {
    const ad = this.adReservations.get(reservationId);
    if (!ad) return { success: false, error: 'Advertisement reservation not found.' };
    if (ad.tenantId !== tenantId) return { success: false, error: 'Cross-tenant security violation.' };

    ad.isCommerciallyLocked = true;
    ad.lockedBy = lockedBy;
    ad.lockedAt = new Date().toISOString();
    ad.updatedAt = ad.lockedAt;
    this.adReservations.set(reservationId, ad);

    AuditService.logEvent({
      tenantId,
      actorId: lockedBy,
      actorName: 'Commercial Director',
      actorRole: 'editor',
      action: 'ADVERTISEMENT_LOCKED',
      entityType: 'EditionAdvertisementReservation',
      entityId: reservationId,
      details: {
        editionId: ad.editionId,
        pageNumber: ad.pageNumber,
        sponsor: ad.sponsorName,
      },
    });

    NotificationService.send({
      tenantId,
      recipientId: 'production_desk',
      title: 'Advertisement Commercially Locked',
      body: `Ad for "${ad.sponsorName}" on page ${ad.pageNumber} is commercially locked.`,
      type: 'ADVERTISEMENT_LOCKED',
      metadata: { editionId: ad.editionId, pageNumber: ad.pageNumber, sponsor: ad.sponsorName },
    });

    return { success: true };
  }

  /**
   * Unlocks an advertisement.
   */
  public static unlockAdvertisement(
    tenantId: string,
    reservationId: string,
    unlockedBy: string
  ): { success: boolean; error?: string } {
    const ad = this.adReservations.get(reservationId);
    if (!ad) return { success: false, error: 'Advertisement reservation not found.' };
    if (ad.tenantId !== tenantId) return { success: false, error: 'Cross-tenant security violation.' };

    ad.isCommerciallyLocked = false;
    ad.lockedBy = undefined;
    ad.lockedAt = undefined;
    ad.updatedAt = new Date().toISOString();
    this.adReservations.set(reservationId, ad);

    return { success: true };
  }

  /**
   * Returns advertisements for an edition.
   */
  public static getAdvertisementsForEdition(editionId: string): EditionAdvertisementReservation[] {
    const list: EditionAdvertisementReservation[] = [];
    for (const ad of this.adReservations.values()) {
      if (ad.editionId === editionId && ad.status !== 'CANCELLED') {
        list.push(ad);
      }
    }
    return list;
  }

  /**
   * Returns all active advertisements for a tenant.
   */
  public static getAdvertisementsForTenant(tenantId: string): EditionAdvertisementReservation[] {
    const list: EditionAdvertisementReservation[] = [];
    for (const ad of this.adReservations.values()) {
      if (ad.tenantId === tenantId && ad.status !== 'CANCELLED') {
        list.push(ad);
      }
    }
    return list;
  }

  /**
   * Cancels/deletes an advertisement reservation.
   */
  public static cancelAdvertisement(reservationId: string): boolean {
    const ad = this.adReservations.get(reservationId);
    if (!ad) return false;
    ad.status = 'CANCELLED';
    ad.updatedAt = new Date().toISOString();
    this.adReservations.set(reservationId, ad);
    this.persistReservationToFirestore(ad);
    return true;
  }
}
