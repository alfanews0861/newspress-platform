/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Publishing Plan & Billing Management Section (Settings -> Team & Plan)
 * Delegates directly to the authoritative Razorpay-enforced PublisherBillingPage
 * so unpaid users can never switch plans without verified server-side payment.
 */

import React from 'react';
import { PublisherBillingPage } from '../finance/PublisherBillingPage';

export const PublishingPlanSection: React.FC = () => {
  return <PublisherBillingPage embedded />;
};
