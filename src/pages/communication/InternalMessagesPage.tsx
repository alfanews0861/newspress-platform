/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Newsroom Internal Messaging Workspace (/messages)
 * Supports 1-to-1 Direct Messages and Editorial Desk Channels with Story/Edition links.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hash,
  MessageSquare,
  Plus,
  Search,
  Send,
  Users,
  BookOpen,
  Newspaper,
  X,
  Link2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenant } from '../../hooks/useTenant';
import { InternalMessagingService } from '../../services/internalMessagingService';
import {
  DeskChannelType,
  DirectMessageThread,
  DirectThreadMessage,
  InternalChannel,
  InternalChannelMessage,
  LinkedEntityType,
  NewsroomContactPerson,
} from '../../types/communication';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';

export interface InternalMessagesPageProps {
  onNavigate?: (path: string) => void;
}

type ActiveTarget =
  | { kind: 'channel'; id: string }
  | { kind: 'dm'; id: string };

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'NP'
  );
}

export const InternalMessagesPage: React.FC<InternalMessagesPageProps> = ({ onNavigate }) => {
  const { user, firebaseUser } = useAuth();
  const { currentTenant } = useTenant();

  const activeUserId = firebaseUser?.uid || user?.uid || 'guest';
  const activeUserName = user?.displayName || 'Newsroom Editor';
  const activeUserRole = user?.platformRole !== 'none' ? 'Platform Admin' : 'Editorial Staff';
  const activeTenantId =
    currentTenant?.tenantId &&
    currentTenant.tenantId !== 'tenant-primary' &&
    currentTenant.tenantId !== 'tenant_default'
      ? currentTenant.tenantId
      : activeUserId !== 'guest'
      ? `tenant_${activeUserId}`
      : 'default';

  const [, setRefreshTick] = useState(0);
  const [sidebarTab, setSidebarTab] = useState<'all' | 'channels' | 'direct'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTarget, setActiveTarget] = useState<ActiveTarget | null>(null);
  const [directoryContacts, setDirectoryContacts] = useState<NewsroomContactPerson[]>([]);

  const [composerText, setComposerText] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const [linkedType, setLinkedType] = useState<LinkedEntityType>('none');
  const [linkedTitle, setLinkedTitle] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [showNewChannelModal, setShowNewChannelModal] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [newChannelType, setNewChannelType] = useState<DeskChannelType>('editorial');

  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const navigate = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.dispatchEvent(new CustomEvent('navigate', { detail: path }));
    }
  };

  useEffect(() => {
    if (activeUserId === 'guest') return;
    const bump = () => setRefreshTick((t) => t + 1);
    bump();

    const unsubStore = InternalMessagingService.subscribe(bump);
    const unsubFs = InternalMessagingService.attachRealtimeListeners(
      firebaseUser?.uid,
      activeTenantId
    );

    let cancelled = false;
    InternalMessagingService.loadDirectoryContactsFromFirestore(activeTenantId, activeUserId).then(
      (contacts) => {
        if (!cancelled) setDirectoryContacts(contacts);
      }
    );

    return () => {
      cancelled = true;
      unsubStore();
      unsubFs();
    };
  }, [activeTenantId, activeUserId, activeUserName, firebaseUser?.uid]);

  const channels = InternalMessagingService.getChannels(activeTenantId, activeUserId);
  const directThreads = InternalMessagingService.getDirectThreads(activeTenantId, activeUserId);

  // Select ?thread= param or default first channel
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const threadParam = params.get('thread');
    if (threadParam) {
      if (directThreads.some((t) => t.threadId === threadParam)) {
        setActiveTarget({ kind: 'dm', id: threadParam });
        return;
      }
      if (channels.some((c) => c.channelId === threadParam)) {
        setActiveTarget({ kind: 'channel', id: threadParam });
        return;
      }
    }
    if (!activeTarget) {
      if (channels.length > 0) {
        setActiveTarget({ kind: 'channel', id: channels[0].channelId });
      } else if (directThreads.length > 0) {
        setActiveTarget({ kind: 'dm', id: directThreads[0].threadId });
      }
    }
  }, [channels.length, directThreads.length]);

  // Attach subcollection message listener for active conversation
  useEffect(() => {
    if (!activeTarget) return;
    if (activeTarget.kind === 'channel') {
      return InternalMessagingService.attachChannelMessagesListener(activeTarget.id);
    } else {
      void InternalMessagingService.markDirectThreadRead(activeTarget.id, activeUserId);
      return InternalMessagingService.attachDirectMessagesListener(activeTarget.id);
    }
  }, [activeTarget?.kind, activeTarget?.id, activeUserId]);

  const activeChannel: InternalChannel | undefined =
    activeTarget?.kind === 'channel'
      ? channels.find((c) => c.channelId === activeTarget.id)
      : undefined;

  const activeThread: DirectMessageThread | undefined =
    activeTarget?.kind === 'dm'
      ? directThreads.find((t) => t.threadId === activeTarget.id)
      : undefined;

  const activeMessages: Array<InternalChannelMessage | DirectThreadMessage> = useMemo(() => {
    if (!activeTarget) return [];
    if (activeTarget.kind === 'channel') {
      return InternalMessagingService.getChannelMessages(activeTarget.id);
    }
    return InternalMessagingService.getDirectMessages(activeTarget.id);
  }, [activeTarget, channels, directThreads]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeTarget?.id]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
    );
  }, [channels, searchQuery]);

  const getThreadPeer = (t: DirectMessageThread) => {
    const isA = t.participantA === activeUserId;
    return {
      peerId: isA ? t.participantB : t.participantA,
      peerName: isA ? t.participantBName : t.participantAName,
      peerRole: isA ? t.participantBRole || 'Newsroom Colleague' : t.participantARole || 'Newsroom Colleague',
      unread: isA ? t.unreadCountA || 0 : t.unreadCountB || 0,
    };
  };

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directThreads.filter((t) => {
      const peer = getThreadPeer(t);
      return !q || peer.peerName.toLowerCase().includes(q) || peer.peerRole.toLowerCase().includes(q);
    });
  }, [directThreads, searchQuery, activeUserId]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeTarget || !composerText.trim() || isSending) return;

    setIsSending(true);
    try {
      const cleanLinkedTitle = linkedTitle.trim();
      const linkedEntityType = linkedType !== 'none' && cleanLinkedTitle ? linkedType : 'none';
      const linkedEntityId =
        linkedEntityType !== 'none'
          ? `${linkedEntityType}_${Date.now().toString(36)}`
          : undefined;

      if (activeTarget.kind === 'channel') {
        await InternalMessagingService.sendChannelMessage({
          channelId: activeTarget.id,
          tenantId: activeTenantId,
          senderId: activeUserId,
          senderName: activeUserName,
          senderRole: activeUserRole,
          body: composerText,
          linkedEntityType,
          linkedEntityId,
          linkedEntityTitle: cleanLinkedTitle || undefined,
        });
      } else if (activeThread) {
        const peer = getThreadPeer(activeThread);
        await InternalMessagingService.sendDirectMessage({
          threadId: activeThread.threadId,
          tenantId: activeTenantId,
          senderId: activeUserId,
          senderName: activeUserName,
          recipientId: peer.peerId,
          body: composerText,
          linkedEntityType,
          linkedEntityId,
          linkedEntityTitle: cleanLinkedTitle || undefined,
        });
      }

      setComposerText('');
      setLinkedType('none');
      setLinkedTitle('');
      setAttachOpen(false);
    } finally {
      setIsSending(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    const created = await InternalMessagingService.createChannel({
      tenantId: activeTenantId,
      name: newChannelName,
      description: newChannelDesc,
      deskType: newChannelType,
      createdBy: activeUserId,
      memberIds: [activeUserId, ...directoryContacts.slice(0, 4).map((c) => c.userId)],
    });
    setNewChannelName('');
    setNewChannelDesc('');
    setShowNewChannelModal(false);
    setActiveTarget({ kind: 'channel', id: created.channelId });
  };

  const handleStartDirectMessage = async (contact: NewsroomContactPerson) => {
    const thread = await InternalMessagingService.getOrCreateDirectThread({
      tenantId: activeTenantId,
      currentUserId: activeUserId,
      currentUserName: activeUserName,
      currentUserRole: activeUserRole,
      peerUserId: contact.userId,
      peerUserName: contact.displayName,
      peerUserRole: contact.roleLabel,
    });
    setShowNewDmModal(false);
    setActiveTarget({ kind: 'dm', id: thread.threadId });
  };

  const activeHeaderTitle = activeChannel
    ? `# ${activeChannel.name}`
    : activeThread
    ? getThreadPeer(activeThread).peerName
    : 'Select a conversation';

  const activeHeaderSub = activeChannel
    ? activeChannel.description || 'Editorial Desk Channel'
    : activeThread
    ? `${getThreadPeer(activeThread).peerRole} · Direct Message`
    : 'Choose a desk channel or colleague on the left';

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#202124] dark:text-[#f8f9fa]">
            Internal Newsroom Messaging
          </h1>
          <p className="text-sm text-[#5f6368] dark:text-[#9aa0a6]">
            1-to-1 colleague conversations and editorial desk channels for {currentTenant.organizationName}.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            onClick={() => setShowNewChannelModal(true)}
            className="whitespace-nowrap"
          >
            <Hash className="w-4 h-4" />
            <span>New Channel</span>
          </Button>
          <Button onClick={() => setShowNewDmModal(true)} className="whitespace-nowrap">
            <Plus className="w-4 h-4" />
            <span>New Direct Message</span>
          </Button>
        </div>
      </div>

      {/* 2-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl overflow-hidden min-h-[600px] lg:h-[calc(100vh-220px)]">
        {/* Left Conversation Directory */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#e0e3e7] dark:border-[#3c4043] flex flex-col bg-[#f8fafd] dark:bg-[#1a1c1e] min-h-0">
          <div className="p-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search channels or colleagues..."
                className="pl-9"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#eef1f5] dark:bg-[#2e3135]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'channels', label: 'Desks' },
                  { id: 'direct', label: 'Direct' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSidebarTab(tab.id)}
                  className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    sidebarTab === tab.id
                      ? 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] shadow-xs'
                      : 'text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#202124] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
            {/* Desk Channels Section */}
            {(sidebarTab === 'all' || sidebarTab === 'channels') && (
              <div className="space-y-1">
                <div className="px-2.5 py-1 flex items-center justify-between text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6]">
                  <span>Editorial Desk Channels</span>
                  <span className="tabular-nums">{filteredChannels.length}</span>
                </div>
                {filteredChannels.map((ch) => {
                  const selected = activeTarget?.kind === 'channel' && activeTarget.id === ch.channelId;
                  return (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() => setActiveTarget({ kind: 'channel', id: ch.channelId })}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer flex items-start gap-2.5 ${
                        selected
                          ? 'bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8]'
                          : 'hover:bg-white dark:hover:bg-[#242629] text-[#202124] dark:text-[#e8eaed]'
                      }`}
                    >
                      <Hash className="w-4 h-4 mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">{ch.name}</div>
                        {ch.lastMessagePreview && (
                          <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate mt-0.5">
                            {ch.lastMessagePreview}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 1-to-1 Direct Messages Section */}
            {(sidebarTab === 'all' || sidebarTab === 'direct') && (
              <div className="space-y-1">
                <div className="px-2.5 py-1 flex items-center justify-between text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6]">
                  <span>Direct Messages</span>
                  <span className="tabular-nums">{filteredThreads.length}</span>
                </div>
                {filteredThreads.map((t) => {
                  const peer = getThreadPeer(t);
                  const selected = activeTarget?.kind === 'dm' && activeTarget.id === t.threadId;
                  return (
                    <button
                      key={t.threadId}
                      type="button"
                      onClick={() => setActiveTarget({ kind: 'dm', id: t.threadId })}
                      className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors cursor-pointer flex items-start gap-2.5 ${
                        selected
                          ? 'bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8]'
                          : 'hover:bg-white dark:hover:bg-[#242629] text-[#202124] dark:text-[#e8eaed]'
                      }`}
                    >
                      <div className="w-7 h-7 rounded-full bg-[#1a73e8]/15 text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center text-[11px] font-bold shrink-0">
                        {getInitials(peer.peerName)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{peer.peerName}</span>
                          {peer.unread > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#1a73e8] text-white text-[10px] font-bold tabular-nums leading-none">
                              {peer.unread}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate mt-0.5">
                          {t.lastMessagePreview || peer.peerRole}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Right Active Conversation Thread */}
        <section className="lg:col-span-8 flex flex-col min-h-[460px] min-w-0">
          {/* Thread Header */}
          <div className="px-5 py-3.5 border-b border-[#e0e3e7] dark:border-[#3c4043] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#202124] dark:text-[#f8f9fa] truncate">
                {activeHeaderTitle}
              </h2>
              <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] truncate">
                {activeHeaderSub}
              </p>
            </div>
            {activeChannel && (
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#5f6368] dark:text-[#9aa0a6] tabular-nums shrink-0">
                <Users className="w-3.5 h-3.5" />
                <span>{activeChannel.memberIds.length} members</span>
              </div>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!activeTarget ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                <MessageSquare className="w-8 h-8 text-[#5f6368]" />
                <p className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  Start a newsroom conversation
                </p>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6] max-w-sm">
                  Pick an editorial desk channel or start a 1-to-1 message with any reporter or editor.
                </p>
              </div>
            ) : activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
                <MessageSquare className="w-8 h-8 text-[#5f6368]" />
                <p className="text-sm font-semibold text-[#202124] dark:text-[#f8f9fa]">
                  No messages yet
                </p>
                <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
                  Send the first note below to kick off coordination.
                </p>
              </div>
            ) : (
              activeMessages.map((msg) => {
                const isSelf = msg.senderId === activeUserId;
                const senderRole = 'senderRole' in msg ? msg.senderRole : undefined;
                return (
                  <div
                    key={msg.messageId}
                    className={`flex items-start gap-3 ${isSelf ? 'flex-row-reverse' : ''}`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isSelf
                          ? 'bg-[#1a73e8] text-white'
                          : 'bg-[#f1f3f4] dark:bg-[#2e3135] text-[#202124] dark:text-[#f8f9fa]'
                      }`}
                    >
                      {getInitials(msg.senderName)}
                    </div>

                    <div className={`max-w-[78%] space-y-1 ${isSelf ? 'items-end text-right' : ''}`}>
                      <div
                        className={`flex items-center gap-1.5 text-[11px] text-[#5f6368] dark:text-[#9aa0a6] tabular-nums ${
                          isSelf ? 'justify-end' : ''
                        }`}
                      >
                        <span className="font-semibold text-[#202124] dark:text-[#e8eaed]">
                          {isSelf ? 'You' : msg.senderName}
                        </span>
                        {senderRole && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{senderRole}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatTime(msg.createdAt)}</span>
                      </div>

                      <div
                        className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed text-left ${
                          isSelf
                            ? 'bg-[#1a73e8] text-white'
                            : 'bg-[#f8fafd] dark:bg-[#1a1c1e] text-[#202124] dark:text-[#f8f9fa] border border-[#e0e3e7] dark:border-[#3c4043]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>

                        {msg.linkedEntityType &&
                          msg.linkedEntityType !== 'none' &&
                          msg.linkedEntityTitle && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  msg.linkedEntityType === 'edition'
                                    ? '/newspaper/editions'
                                    : '/newsroom/news'
                                )
                              }
                              className={`mt-2 w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer text-left ${
                                isSelf
                                  ? 'bg-white/15 hover:bg-white/25 text-white'
                                  : 'bg-white dark:bg-[#242629] hover:bg-[#e8f0fe] dark:hover:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] border border-[#e0e3e7] dark:border-[#3c4043]'
                              }`}
                            >
                              {msg.linkedEntityType === 'edition' ? (
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Newspaper className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">{msg.linkedEntityTitle}</span>
                            </button>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          {activeTarget && (
            <form
              onSubmit={handleSendMessage}
              className="p-3.5 border-t border-[#e0e3e7] dark:border-[#3c4043] bg-[#f8fafd] dark:bg-[#1a1c1e] space-y-2.5"
            >
              {attachOpen && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043]">
                  <select
                    value={linkedType}
                    onChange={(e) => setLinkedType(e.target.value as LinkedEntityType)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] text-xs text-[#202124] dark:text-[#f8f9fa]"
                  >
                    <option value="none">No reference</option>
                    <option value="story">Link Story</option>
                    <option value="edition">Link Print Edition</option>
                  </select>
                  <Input
                    value={linkedTitle}
                    onChange={(e) => setLinkedTitle(e.target.value)}
                    placeholder="Story headline or edition title (e.g., Morning Main Edition - Page 1)"
                    className="flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAttachOpen(false);
                      setLinkedType('none');
                      setLinkedTitle('');
                    }}
                    className="p-1.5 rounded-lg text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer self-end sm:self-auto"
                    aria-label="Remove reference"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAttachOpen((prev) => !prev);
                    if (linkedType === 'none') setLinkedType('story');
                  }}
                  title="Attach Story or Print Edition Reference"
                  aria-label="Attach Story or Print Edition Reference"
                  className={`min-h-[42px] min-w-[42px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    attachOpen
                      ? 'bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] border-[#1a73e8]/40'
                      : 'bg-white dark:bg-[#242629] text-[#5f6368] dark:text-[#bdc1c6] border-[#dadce0] dark:border-[#3c4043] hover:text-[#202124]'
                  }`}
                >
                  <Link2 className="w-4 h-4" />
                </button>

                <textarea
                  rows={1}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder={`Message ${activeHeaderTitle}...`}
                  className="flex-1 min-h-[42px] max-h-32 resize-y rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#242629] px-3.5 py-2.5 text-sm text-[#202124] dark:text-[#f8f9fa] focus:outline-none focus:border-[#1a73e8]"
                />

                <Button
                  type="submit"
                  disabled={!composerText.trim() || isSending}
                  className="min-h-[42px] whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </Button>
              </div>
            </form>
          )}
        </section>
      </div>

      {/* Create Desk Channel Modal */}
      {showNewChannelModal && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewChannelModal(false)}
        >
          <form
            onSubmit={handleCreateChannel}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                Create Editorial Desk Channel
              </h2>
              <button
                type="button"
                onClick={() => setShowNewChannelModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                  Channel Name *
                </label>
                <Input
                  required
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="e.g., Sunday Magazine Desk"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                  Desk Category
                </label>
                <select
                  value={newChannelType}
                  onChange={(e) => setNewChannelType(e.target.value as DeskChannelType)}
                  className="w-full rounded-xl border border-[#dadce0] dark:border-[#3c4043] bg-white dark:bg-[#1a1c1e] px-3 py-2 text-sm text-[#202124] dark:text-[#f8f9fa]"
                >
                  <option value="editorial">Editorial Desk</option>
                  <option value="production">Print Production</option>
                  <option value="city">City &amp; Bureau</option>
                  <option value="investigative">Special Investigations</option>
                  <option value="custom">Custom Working Group</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3c4043] dark:text-[#dadce0] mb-1">
                  Purpose / Description
                </label>
                <Input
                  value={newChannelDesc}
                  onChange={(e) => setNewChannelDesc(e.target.value)}
                  placeholder="Optional channel brief for team members"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setShowNewChannelModal(false)}>
                Cancel
              </Button>
              <Button type="submit">Create Channel</Button>
            </div>
          </form>
        </div>
      )}

      {/* Start 1-to-1 Direct Message Modal */}
      {showNewDmModal && (
        <div
          className="fixed inset-0 z-50 bg-[#202124]/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewDmModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#202124] dark:text-[#f8f9fa]">
                Start Direct Message
              </h2>
              <button
                type="button"
                onClick={() => setShowNewDmModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#5f6368] hover:bg-[#f1f3f4] dark:hover:bg-[#2e3135] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#5f6368] dark:text-[#9aa0a6]">
              Select a colleague in {currentTenant.organizationName} to message directly:
            </p>

            <div className="max-h-72 overflow-y-auto divide-y divide-[#e0e3e7] dark:divide-[#3c4043] border border-[#e0e3e7] dark:border-[#3c4043] rounded-xl">
              {directoryContacts.length === 0 ? (
                <div className="p-6 text-center space-y-2.5">
                  <Users className="w-7 h-7 text-[#5f6368] mx-auto" />
                  <p className="text-xs font-semibold text-[#202124] dark:text-[#f8f9fa]">
                    No newsroom colleagues added yet
                  </p>
                  <p className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6]">
                    Invite reporters or editors in Reporters &amp; Team to start real-time 1-to-1 messaging.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setShowNewDmModal(false);
                      navigate('/reporters');
                    }}
                  >
                    Manage Reporters &amp; Team
                  </Button>
                </div>
              ) : (
                directoryContacts.map((person) => (
                  <button
                    key={person.userId}
                    type="button"
                    onClick={() => void handleStartDirectMessage(person)}
                    className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-[#f8fafd] dark:hover:bg-[#2e3135] text-left transition-colors cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-full bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] flex items-center justify-center text-xs font-bold shrink-0">
                      {getInitials(person.displayName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[#202124] dark:text-[#f8f9fa] truncate">
                        {person.displayName}
                      </div>
                      <div className="text-[11px] text-[#5f6368] dark:text-[#9aa0a6] truncate">
                        {person.roleLabel} · {person.department}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
