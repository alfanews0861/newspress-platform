/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Automated Edition PDF Delivery Types (WhatsApp Cloud API + Telegram Bot API)
 */

export type DeliveryChannel = 'whatsapp' | 'telegram';
export type DeliverySource = 'nightly_auto' | 'manual' | 'test';
export type DeliveryStatus = 'SENT' | 'SKIPPED' | 'FAILED';

export interface TelegramTargetConfig {
  id: string;
  label: string;
  chatId: string;
  type: 'channel' | 'group';
}

export interface WhatsAppDeliveryConfig {
  enabled: boolean;
  phoneNumber: string;
  consentGranted: boolean;
  consentedAt?: string;
}

export interface TelegramDeliveryConfig {
  enabled: boolean;
  targets: TelegramTargetConfig[];
}

export interface DeliveryTriggerConfig {
  onNightlyEdition: boolean;
  onManualRegeneration: boolean;
}

export interface EditionDeliverySettings {
  uid: string;
  tenantId: string;
  whatsapp: WhatsAppDeliveryConfig;
  telegram: TelegramDeliveryConfig;
  triggers: DeliveryTriggerConfig;
  createdAt?: string;
  updatedAt?: string;
}

export interface EditionDeliveryLog {
  id: string;
  uid: string;
  tenantId: string;
  brandId: string;
  brandName: string;
  editionDate: string;
  source: DeliverySource;
  channel: DeliveryChannel;
  target: string;
  targetLabel?: string;
  status: DeliveryStatus;
  providerMessageId?: string;
  errorMessage?: string;
  pdfUrl?: string;
  sentAt: string;
}

export interface DeliveryServerStatus {
  whatsappConfigured: boolean;
  telegramConfigured: boolean;
  telegramBotUsername: string;
}

export interface DeliverySettingsResponse {
  success: boolean;
  settings: EditionDeliverySettings | null;
  logs: EditionDeliveryLog[];
  serverStatus: DeliveryServerStatus;
}

export interface DeliveryTestResponse {
  success: boolean;
  status: DeliveryStatus;
  message: string;
  log?: EditionDeliveryLog | null;
  serverStatus: DeliveryServerStatus;
}

export interface DeliveryDispatchSummary {
  whatsapp: { attempted: boolean; status: DeliveryStatus };
  telegram: { attempted: boolean; sent: number; failed: number; skipped: number };
}
