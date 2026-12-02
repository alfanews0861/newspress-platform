/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * YouTube Channel Picker Modal
 * Clean, non-technical multi-channel checklist shown immediately after a publisher
 * signs in with Google so they can choose one or more YouTube channels to connect.
 */

import React, { useState, useEffect } from 'react';
import { Youtube, Check, ExternalLink, RotateCw } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { getInitialsAvatarDataUrl } from '../../utils/avatarFallback';
import { YouTubeDiscoveredChannel } from '../../types/youtube';

interface YouTubeChannelPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  channels: YouTubeDiscoveredChannel[];
  googleEmail?: string;
  alreadyConnectedIds?: string[];
  onConfirmSelection: (selectedChannelIds: string[]) => void;
  onTryAnotherAccount?: () => void;
  isSubmitting?: boolean;
}

export const YouTubeChannelPickerModal: React.FC<YouTubeChannelPickerModalProps> = ({
  isOpen,
  onClose,
  channels,
  googleEmail,
  alreadyConnectedIds = [],
  onConfirmSelection,
  onTryAnotherAccount,
  isSubmitting = false,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Reset selection whenever modal opens with newly discovered channels
  useEffect(() => {
    if (!isOpen) return;
    if (channels.length === 1) {
      setSelectedIds([channels[0].channelId]);
    } else if (channels.length > 1) {
      // Pre-select channels not yet connected, or all if all are already connected
      const unconnected = channels
        .filter((ch) => !alreadyConnectedIds.includes(ch.channelId))
        .map((ch) => ch.channelId);
      setSelectedIds(unconnected.length > 0 ? unconnected : channels.map((ch) => ch.channelId));
    } else {
      setSelectedIds([]);
    }
  }, [isOpen, channels, alreadyConnectedIds]);

  const toggleChannel = (channelId: string) => {
    setSelectedIds((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId]
    );
  };

  const allSelected = channels.length > 0 && selectedIds.length === channels.length;

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(channels.map((ch) => ch.channelId));
    }
  };

  const handleSubmit = () => {
    if (selectedIds.length === 0) return;
    onConfirmSelection(selectedIds);
  };

  const subtitle = googleEmail
    ? `Signed in as ${googleEmail} · Choose the channels you want to publish to.`
    : 'Choose one or more YouTube channels from your Google account.';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Select YouTube Channels"
      subtitle={subtitle}
      maxWidth="lg"
      footer={
        channels.length > 0 ? (
          <div className="flex items-center justify-between w-full gap-3">
            <span className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
              {selectedIds.length} of {channels.length} selected
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={isSubmitting}
                className="cursor-pointer whitespace-nowrap"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSubmit}
                disabled={selectedIds.length === 0 || isSubmitting}
                className="bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <RotateCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Connecting...
                  </>
                ) : selectedIds.length === 1 ? (
                  'Connect Selected Channel'
                ) : (
                  `Connect ${selectedIds.length} Channels`
                )}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="cursor-pointer whitespace-nowrap"
            >
              Close
            </Button>
            {onTryAnotherAccount && (
              <Button
                type="button"
                size="sm"
                onClick={onTryAnotherAccount}
                className="bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Try Another Google Account
              </Button>
            )}
          </div>
        )
      }
    >
      {channels.length === 0 ? (
        <div className="py-8 px-4 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 flex items-center justify-center mx-auto">
            <Youtube className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-bold text-neutral-900 dark:text-white">
              No YouTube Channel Found
            </h4>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
              This Google account does not have a YouTube channel yet. Create a channel on YouTube or sign in with a Google account that manages your news channel.
            </p>
          </div>
          <div className="pt-2">
            <a
              href="https://www.youtube.com/create_channel"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 dark:text-red-400 hover:underline"
            >
              <span>Create a YouTube Channel</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {channels.length > 1 && (
            <div className="flex items-center justify-between pb-2 border-b border-neutral-200 dark:border-neutral-800">
              <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 tabular-nums">
                {channels.length} channels found on this Google account
              </span>
              <button
                type="button"
                onClick={handleToggleAll}
                className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                {allSelected ? 'Clear Selection' : 'Select All'}
              </button>
            </div>
          )}

          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {channels.map((channel) => {
              const isChecked = selectedIds.includes(channel.channelId);
              const isAlreadyLinked = alreadyConnectedIds.includes(channel.channelId);
              const handleLabel = channel.channelCustomUrl
                ? channel.channelCustomUrl.startsWith('@')
                  ? channel.channelCustomUrl
                  : `@${channel.channelCustomUrl}`
                : null;

              return (
                <button
                  key={channel.channelId}
                  type="button"
                  onClick={() => toggleChannel(channel.channelId)}
                  aria-pressed={isChecked}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center gap-3.5 transition cursor-pointer ${
                    isChecked
                      ? 'bg-red-50/60 dark:bg-red-950/25 border-red-400 dark:border-red-700'
                      : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                  }`}
                >
                  {/* Custom accessible checkbox indicator */}
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                      isChecked
                        ? 'bg-red-600 border-red-600 text-white'
                        : 'bg-white dark:bg-neutral-800 border-neutral-300 dark:border-neutral-600'
                    }`}
                  >
                    {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>

                  {/* Channel Avatar */}
                  <img
                    src={channel.channelAvatar || getInitialsAvatarDataUrl(channel.channelTitle || 'YT')}
                    alt={channel.channelTitle}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.src = getInitialsAvatarDataUrl(channel.channelTitle || 'YT');
                    }}
                    className="w-11 h-11 rounded-full object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                  />

                  {/* Channel Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                        {channel.channelTitle}
                      </span>
                      {isAlreadyLinked && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          Already Connected
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-1.5 mt-0.5 tabular-nums">
                      {handleLabel && <span className="truncate">{handleLabel}</span>}
                      {handleLabel && <span aria-hidden="true">·</span>}
                      <span>{(channel.subscriberCount || 0).toLocaleString()} subscribers</span>
                      {typeof channel.videoCount === 'number' && channel.videoCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{channel.videoCount.toLocaleString()} videos</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
};
