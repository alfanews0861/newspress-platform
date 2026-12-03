/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { useAuth } from '../hooks/useAuth';
import { getInitialsAvatarDataUrl } from '../utils/avatarFallback';
import { Check } from 'lucide-react';

export interface PersonaSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PersonaSwitcherModal: React.FC<PersonaSwitcherModalProps> = ({ isOpen, onClose }) => {
  const { user, currentMembership } = useAuth();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Account & Role"
      subtitle="Your authenticated workspace profile and permissions"
      maxWidth="lg"
      footer={
        <Button variant="secondary" size="sm" onClick={onClose} className="w-full sm:w-auto justify-center">
          Done
        </Button>
      }
    >
      <div className="space-y-3">
        {user ? (
          <div className="p-3.5 rounded-2xl border bg-[#e8f0fe] dark:bg-[#004a77]/30 border-[#1a73e8] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={user.avatarUrl || getInitialsAvatarDataUrl(user.displayName)}
                alt={user.displayName}
                className="w-10 h-10 rounded-full object-cover border border-[#dadce0] dark:border-[#444746] shrink-0"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-[#202124] dark:text-[#f2f2f2] font-sans">
                    {user.displayName}
                  </h4>
                  <Badge variant="primary" size="sm">
                    Active
                  </Badge>
                </div>
                <p className="text-xs text-[#5f6368] dark:text-[#8e918f] font-sans">{user.email}</p>
                <div className="flex items-center gap-2 mt-1">
                  {user.platformRole !== 'none' && (
                    <Badge variant="purple" size="sm">
                      Platform: {user.platformRole}
                    </Badge>
                  )}
                  {currentMembership && (
                    <Badge variant="blue" size="sm">
                      Org: {currentMembership.organizationRole}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <Check className="w-5 h-5 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
          </div>
        ) : (
          <p className="text-sm text-[#5f6368] dark:text-[#9aa0a6]">No active user session.</p>
        )}
      </div>
    </Modal>
  );
};
