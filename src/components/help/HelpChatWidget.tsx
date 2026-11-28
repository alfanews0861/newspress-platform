/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  HelpCircle,
  X,
  Send,
  RotateCcw,
  ArrowUpRight,
  LifeBuoy,
  MessageSquare,
  Loader2,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  Square,
} from 'lucide-react';
import { useTenant } from '../../hooks/useTenant';
import { useAuth } from '../../hooks/useAuth';
import {
  HelpChatMessage,
  getContextualQuickPrompts,
  sendHelpChatMessage,
  recordHelpDiagnosticError,
  getRecentHelpDiagnostics,
} from '../../services/helpKnowledgeService';

export interface HelpChatWidgetProps {
  currentPath: string;
  onNavigate: (href: string) => void;
}

const WELCOME_MESSAGE: HelpChatMessage = {
  id: 'help-welcome',
  role: 'assistant',
  content:
    'Welcome to the NewsPress Help Desk. Ask any question about writing stories, the 8-Column Page Designer, Broadcast Studio, Wire Marketplace, billing, or account settings.',
  suggestedLinks: [{ label: 'Browse Help Center', path: '/help' }],
  createdAt: new Date().toISOString(),
};

export const HelpChatWidget: React.FC<HelpChatWidgetProps> = ({
  currentPath,
  onNavigate,
}) => {
  const { currentTenant } = useTenant();
  const { user } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<HelpChatMessage[]>([WELCOME_MESSAGE]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());

  const isSpeechSupported =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  useEffect(() => {
    const onWindowError = (event: ErrorEvent) => {
      if (event?.message) recordHelpDiagnosticError(event.message);
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason =
        typeof event?.reason === 'string'
          ? event.reason
          : event?.reason?.message || '';
      if (reason) recordHelpDiagnosticError(reason);
    };

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  useEffect(() => {
    const handleOpenEvent = (e: Event) => {
      setIsOpen(true);
      const custom = e as CustomEvent<{ prompt?: string }>;
      if (custom.detail?.prompt) {
        setInputValue(custom.detail.prompt);
      }
      setTimeout(() => inputRef.current?.focus(), 120);
    };

    window.addEventListener('newspress_open_help_chat', handleOpenEvent);
    return () => window.removeEventListener('newspress_open_help_chat', handleOpenEvent);
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending]);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? inputValue).trim();
    if (!text || isSending) return;

    const userMsg: HelpChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInputValue('');
    setIsSending(true);

    try {
      const result = await sendHelpChatMessage({
        message: text,
        history: nextHistory.filter((m) => m.id !== 'help-welcome'),
        context: {
          currentPath,
          pageTitle: typeof document !== 'undefined' ? document.title : undefined,
          tenantName: currentTenant?.organizationName,
          userRole: user?.platformRole || 'Editor',
          recentDiagnostics: getRecentHelpDiagnostics(),
        },
      });

      const assistantMsg: HelpChatMessage = {
        id: `desk-${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        suggestedLinks: result.suggestedLinks,
        followUpQuestions: result.followUpQuestions,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setSpeakingMsgId(null);
  };

  const handleToggleListen = async (msg: HelpChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopAudioPlayback();
      return;
    }

    stopAudioPlayback();

    const cachedSrc = audioCacheRef.current.get(msg.id);
    if (cachedSrc) {
      const audio = new Audio(cachedSrc);
      audioRef.current = audio;
      setSpeakingMsgId(msg.id);
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      audio.play().catch(() => setSpeakingMsgId(null));
      return;
    }

    setLoadingAudioMsgId(msg.id);
    try {
      const resp = await fetch('/api/help/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg.content }),
      });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data?.audioBase64) {
        const src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
        audioCacheRef.current.set(msg.id, src);
        const audio = new Audio(src);
        audioRef.current = audio;
        setSpeakingMsgId(msg.id);
        audio.onended = () => setSpeakingMsgId(null);
        audio.onerror = () => setSpeakingMsgId(null);
        await audio.play().catch(() => setSpeakingMsgId(null));
      }
    } finally {
      setLoadingAudioMsgId(null);
    }
  };

  const handleToggleMic = () => {
    if (!isSpeechSupported || isSending) return;

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognitionCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;

    const recognition = new SpeechRecognitionCtor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-IN';

    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript || '';
      }
      if (transcript.trim()) {
        setInputValue(transcript.trim());
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      inputRef.current?.focus();
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const handleReset = () => {
    stopAudioPlayback();
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    setMessages([
      {
        ...WELCOME_MESSAGE,
        createdAt: new Date().toISOString(),
      },
    ]);
    setInputValue('');
  };

  const quickPrompts = getContextualQuickPrompts(currentPath);
  const showQuickPrompts = messages.length <= 1 && !isSending;

  const renderFormattedText = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={idx} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <>
      {/* Floating Help Desk Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setTimeout(() => inputRef.current?.focus(), 120);
          }}
          className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-40 h-12 px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white shadow-lg hover:shadow-xl transition-all flex items-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer"
          aria-label="Open NewsPress Help Desk"
          title="Help Desk & Support"
        >
          <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
          <span className="hidden sm:inline">Help Desk</span>
        </button>
      )}

      {/* Expandable Help Desk Chat Drawer */}
      {isOpen && (
        <div
          className="fixed bottom-20 lg:bottom-6 right-3 sm:right-6 z-50 w-[calc(100vw-1.5rem)] sm:w-[400px] h-[min(560px,calc(100dvh-7rem))] bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="NewsPress Help Desk Chat"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#1a73e8] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <LifeBuoy className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight truncate">
                  NewsPress Help Desk
                </div>
                <div className="text-[11px] text-white/85 truncate">
                  Editorial &amp; Publishing Support
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onNavigate('/help');
                }}
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                title="Open full Help Center"
              >
                <span>Help Center</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                title="Start new conversation"
                aria-label="Reset conversation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAudioPlayback();
                  setIsOpen(false);
                }}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                title="Close Help Desk"
                aria-label="Close Help Desk"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#f8fafd] dark:bg-[#1a1c1e]">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-line ${
                      isUser
                        ? 'bg-[#1a73e8] text-white rounded-br-sm'
                        : 'bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] border border-[#e0e3e7] dark:border-[#3c4043] rounded-bl-sm shadow-2xs'
                    }`}
                  >
                    {isUser ? msg.content : renderFormattedText(msg.content)}
                  </div>

                  {!isUser && (
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleListen(msg)}
                        disabled={loadingAudioMsgId === msg.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-[#5f6368] dark:text-[#9aa0a6] hover:text-[#1a73e8] dark:hover:text-[#8ab4f8] hover:bg-[#e8f0fe]/60 dark:hover:bg-[#173054]/60 transition-colors cursor-pointer disabled:opacity-50"
                        title={speakingMsgId === msg.id ? 'Stop audio' : 'Listen to response'}
                      >
                        {loadingAudioMsgId === msg.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : speakingMsgId === msg.id ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>
                          {loadingAudioMsgId === msg.id
                            ? 'Loading voice...'
                            : speakingMsgId === msg.id
                            ? 'Stop'
                            : 'Listen'}
                        </span>
                      </button>
                    </div>
                  )}

                  {!isUser && msg.suggestedLinks && msg.suggestedLinks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[90%]">
                      {msg.suggestedLinks.map((link) => (
                        <button
                          key={`${msg.id}-${link.path}`}
                          type="button"
                          onClick={() => {
                            onNavigate(link.path);
                            if (window.innerWidth < 640) setIsOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e8f0fe] dark:bg-[#173054] text-[#1a73e8] dark:text-[#8ab4f8] hover:bg-[#d2e3fc] dark:hover:bg-[#1e3d6b] text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          <span>{link.label}</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}

                  {!isUser &&
                    msg.followUpQuestions &&
                    msg.followUpQuestions.length > 0 &&
                    msg.id === messages[messages.length - 1]?.id &&
                    !isSending && (
                      <div className="flex flex-col gap-1 mt-2 max-w-[90%]">
                        {msg.followUpQuestions.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            onClick={() => handleSend(fq)}
                            className="text-left px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] hover:border-[#1a73e8] dark:hover:border-[#8ab4f8] text-[11px] text-[#3c4043] dark:text-[#dadce0] transition-colors cursor-pointer"
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {showQuickPrompts && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[11px] font-semibold text-[#5f6368] dark:text-[#9aa0a6] px-1">
                  Suggested questions
                </div>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="text-left px-3 py-2 rounded-xl bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] hover:border-[#1a73e8] dark:hover:border-[#8ab4f8] text-xs text-[#3c4043] dark:text-[#e8eaed] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#1a73e8] shrink-0" />
                        <span>{prompt}</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#5f6368] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isSending && (
              <div className="flex items-start">
                <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] text-xs text-[#5f6368] dark:text-[#9aa0a6] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1a73e8]" />
                  <span>Checking editorial guide...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 bg-white dark:bg-[#242629] border-t border-[#e0e3e7] dark:border-[#3c4043] flex items-center gap-2 shrink-0"
          >
            {isSpeechSupported && (
              <button
                type="button"
                onClick={handleToggleMic}
                disabled={isSending}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isListening
                    ? 'bg-[#ea4335] text-white animate-pulse'
                    : 'bg-[#f1f3f4] dark:bg-[#1a1c1e] text-[#5f6368] dark:text-[#bdc1c6] hover:text-[#1a73e8] dark:hover:text-[#8ab4f8]'
                }`}
                title={isListening ? 'Stop listening' : 'Speak your question'}
                aria-label={isListening ? 'Stop listening' : 'Speak your question'}
              >
                {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={isListening ? 'Listening...' : 'Ask how to use NewsPress...'}
              disabled={isSending}
              className="flex-1 min-w-0 h-9 px-3 rounded-full bg-[#f1f3f4] dark:bg-[#1a1c1e] border border-transparent focus:border-[#1a73e8] text-xs sm:text-sm text-[#202124] dark:text-[#f8f9fa] placeholder-[#5f6368] dark:placeholder-[#9aa0a6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputValue.trim() || isSending}
              className="w-9 h-9 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
