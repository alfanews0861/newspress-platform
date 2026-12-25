/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Send,
  RotateCcw,
  ArrowUpRight,
  MessageSquare,
  Loader2,
  ChevronRight,
  Mic,
  MicOff,
  Volume2,
  Square,
  Headphones,
  Globe,
} from 'lucide-react';
import { HelpAgentIcon } from './HelpAgentIcon';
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

const VOICE_LANGUAGES = [
  { code: 'te-IN', label: 'Telugu' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'en-IN', label: 'English' },
  { code: 'ta-IN', label: 'Tamil' },
  { code: 'kn-IN', label: 'Kannada' },
  { code: 'ml-IN', label: 'Malayalam' },
  { code: 'mr-IN', label: 'Marathi' },
  { code: 'bn-IN', label: 'Bengali' },
  { code: 'gu-IN', label: 'Gujarati' },
] as const;

const STUDIO_VOICES = [
  { id: 'Kore', label: 'Sunitha (Clear)' },
  { id: 'Zephyr', label: 'Priyanka (Warm)' },
  { id: 'Puck', label: 'Rajesh (Bright)' },
  { id: 'Fenrir', label: 'Ravi Shankar (Deep)' },
  { id: 'Charon', label: 'Krishna Murthy (Calm)' },
] as const;

const WELCOME_MESSAGE: HelpChatMessage = {
  id: 'help-welcome',
  role: 'assistant',
  content:
    'Welcome to the YouPress Help Desk. Type or use Voice Chat in English, Telugu, Hindi, Tamil, Kannada, Marathi, Bengali, or any Indian language — replies will match the language you use.',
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
  const [isVoiceChatMode, setIsVoiceChatMode] = useState(false);
  const [voiceLang, setVoiceLang] = useState<string>('te-IN');
  const [selectedVoice, setSelectedVoice] = useState<string>('Kore');
  const [isListening, setIsListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingAudioMsgId, setLoadingAudioMsgId] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const voiceChatModeRef = useRef<boolean>(false);
  const transcriptRef = useRef<string>('');
  const messagesRef = useRef<HelpChatMessage[]>(messages);

  useEffect(() => {
    voiceChatModeRef.current = isVoiceChatMode;
  }, [isVoiceChatMode]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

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
      const custom = e as CustomEvent<{ prompt?: string; voiceMode?: boolean }>;
      setIsVoiceChatMode(custom.detail?.voiceMode !== false);
      if (custom.detail?.prompt) {
        setInputValue(custom.detail.prompt);
      }
      setTimeout(() => inputRef.current?.focus(), 120);
    };

    const handleToggleEvent = (e: Event) => {
      const custom = e as CustomEvent<{ prompt?: string; voiceMode?: boolean }>;
      setIsOpen((prev) => {
        const next = !prev;
        if (next) {
          setIsVoiceChatMode(custom.detail?.voiceMode !== false);
          if (custom.detail?.prompt) {
            setInputValue(custom.detail.prompt);
          }
          setTimeout(() => inputRef.current?.focus(), 120);
        } else {
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
            audioRef.current = null;
          }
          setSpeakingMsgId(null);
          if (recognitionRef.current) {
            try {
              recognitionRef.current.onend = null;
              recognitionRef.current.stop();
            } catch {
              // Ignore stop error
            }
            recognitionRef.current = null;
          }
          setIsListening(false);
          setLiveTranscript('');
        }
        return next;
      });
    };

    window.addEventListener('newspress_open_help_chat', handleOpenEvent);
    window.addEventListener('newspress_toggle_help_chat', handleToggleEvent);
    return () => {
      window.removeEventListener('newspress_open_help_chat', handleOpenEvent);
      window.removeEventListener('newspress_toggle_help_chat', handleToggleEvent);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('newspress_help_chat_state', { detail: { isOpen } })
    );
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending, liveTranscript]);

  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setSpeakingMsgId(null);
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop error
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setLiveTranscript('');
  }, []);

  const playMessageVoice = useCallback(
    async (msg: HelpChatMessage) => {
      stopAudioPlayback();
      setVoiceNotice(null);

      const cacheKey = `${selectedVoice}:${msg.id}`;
      const cachedSrc = audioCacheRef.current.get(cacheKey);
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
          body: JSON.stringify({
            text: msg.content,
            voiceName: selectedVoice,
          }),
        });
        if (!resp.ok || !(resp.headers.get('content-type') || '').includes('application/json')) {
          setVoiceNotice('Voice playback is temporarily unavailable.');
          return;
        }
        const data = await resp.json();
        if (data?.audioBase64) {
          const src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          audioCacheRef.current.set(cacheKey, src);
          const audio = new Audio(src);
          audioRef.current = audio;
          setSpeakingMsgId(msg.id);
          audio.onended = () => setSpeakingMsgId(null);
          audio.onerror = () => setSpeakingMsgId(null);
          await audio.play().catch(() => setSpeakingMsgId(null));
        } else {
          setVoiceNotice('Voice playback is temporarily unavailable.');
        }
      } catch {
        setVoiceNotice('Unable to reach voice desk right now.');
      } finally {
        setLoadingAudioMsgId(null);
      }
    },
    [selectedVoice, stopAudioPlayback]
  );

  const handleSend = useCallback(
    async (overrideText?: string, autoSpeakReply = false) => {
      const text = (overrideText ?? inputValue).trim();
      if (!text || isSending) return;

      stopAudioPlayback();
      setVoiceNotice(null);

      const userMsg: HelpChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
      };

      const nextHistory = [...messagesRef.current, userMsg];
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

        if (autoSpeakReply || voiceChatModeRef.current) {
          void playMessageVoice(assistantMsg);
        }
      } finally {
        setIsSending(false);
      }
    },
    [currentPath, currentTenant?.organizationName, inputValue, isSending, playMessageVoice, stopAudioPlayback, user?.platformRole]
  );

  const handleToggleListen = async (msg: HelpChatMessage) => {
    if (speakingMsgId === msg.id) {
      stopAudioPlayback();
      return;
    }
    await playMessageVoice(msg);
  };

  const handleToggleMic = useCallback(
    (autoSendOnFinish = false) => {
      if (!isSpeechSupported) {
        setVoiceNotice('Voice input requires Chrome, Edge, or Safari with microphone access.');
        return;
      }
      if (isSending) return;

      if (isListening) {
        stopListening();
        const spoken = transcriptRef.current.trim();
        transcriptRef.current = '';
        if (autoSendOnFinish && spoken) {
          void handleSend(spoken, true);
        }
        return;
      }

      stopAudioPlayback();
      setVoiceNotice(null);
      transcriptRef.current = '';
      setLiveTranscript('');

      const SpeechRecognitionCtor =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognitionCtor) return;

      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = voiceLang || navigator.language || 'en-IN';

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0]?.transcript || '';
        }
        const cleaned = transcript.trim();
        transcriptRef.current = cleaned;
        if (cleaned) {
          setLiveTranscript(cleaned);
          if (!autoSendOnFinish) {
            setInputValue(cleaned);
          }
        }
      };

      recognition.onerror = (evt: any) => {
        setIsListening(false);
        setLiveTranscript('');
        if (evt?.error === 'not-allowed') {
          setVoiceNotice('Microphone permission was blocked. Please allow microphone access.');
        } else if (evt?.error !== 'aborted' && evt?.error !== 'no-speech') {
          setVoiceNotice('Could not hear clearly. Tap the microphone and try again.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const finalSpoken = transcriptRef.current.trim();
        transcriptRef.current = '';
        setLiveTranscript('');
        if ((autoSendOnFinish || voiceChatModeRef.current) && finalSpoken) {
          void handleSend(finalSpoken, true);
        } else {
          inputRef.current?.focus();
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      try {
        recognition.start();
      } catch {
        setIsListening(false);
      }
    },
    [handleSend, isListening, isSending, isSpeechSupported, stopAudioPlayback, stopListening, voiceLang]
  );

  const handleReset = () => {
    stopAudioPlayback();
    stopListening();
    setVoiceNotice(null);
    setMessages([
      {
        ...WELCOME_MESSAGE,
        createdAt: new Date().toISOString(),
      },
    ]);
    setInputValue('');
  };

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      stopListening();
    };
  }, [stopAudioPlayback, stopListening]);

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
      {/* Persistent Floating Voice Chat Launcher (Desktop; on mobile it lives in the bottom footer) */}
      {!isOpen && (
        <div className="hidden lg:block fixed bottom-6 right-6 z-40">
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
              setIsVoiceChatMode(true);
              setTimeout(() => inputRef.current?.focus(), 120);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-lg shadow-[#1a73e8]/30 border border-white/15 transition-all cursor-pointer"
            title="Voice Chat"
            aria-label="Open Voice Chat"
          >
            <HelpAgentIcon className="w-5 h-5 shrink-0" />
            <span>Voice Chat</span>
          </button>
        </div>
      )}

      {/* Expandable Voice Chat & Support Drawer */}
      {isOpen && (
        <div
          className="fixed bottom-20 lg:bottom-6 right-3 sm:right-6 z-50 w-[calc(100vw-1.5rem)] sm:w-[410px] h-[min(590px,calc(100dvh-7rem))] bg-white dark:bg-[#242629] border border-[#e0e3e7] dark:border-[#3c4043] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          role="dialog"
          aria-label="YouPress Voice Chat"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-[#1a73e8] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <HelpAgentIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold leading-tight truncate">
                  YouPress Help Desk
                </div>
                <div className="text-[11px] text-white/85 truncate">
                  {isVoiceChatMode ? 'Live Voice Conversation Active' : 'Multilingual Text & Voice Support'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !isVoiceChatMode;
                  setIsVoiceChatMode(next);
                  if (!next) {
                    stopListening();
                    stopAudioPlayback();
                  }
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  isVoiceChatMode
                    ? 'bg-white text-[#1a73e8]'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                title={isVoiceChatMode ? 'Exit Voice Chat Mode' : 'Switch to Voice Chat Mode'}
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onNavigate('/help');
                }}
                className="p-1.5 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                title="Open full Help Center"
                aria-label="Open full Help Center"
              >
                <ArrowUpRight className="w-4 h-4" />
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
                  stopListening();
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

          {/* Live Voice Chat Controls Panel */}
          {isVoiceChatMode && (
            <div className="px-3.5 py-3 bg-[#eef4ff] dark:bg-[#17263d] border-b border-[#d2e3fc] dark:border-[#2a3f5f] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0" />
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value)}
                    aria-label="Spoken language"
                    className="text-xs font-medium bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] border border-[#d2e3fc] dark:border-[#3c4043] rounded-lg px-2 py-1 focus:outline-none"
                  >
                    {VOICE_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        Speak: {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <select
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value)}
                  aria-label="Reply voice"
                  className="text-xs font-medium bg-white dark:bg-[#242629] text-[#202124] dark:text-[#f8f9fa] border border-[#d2e3fc] dark:border-[#3c4043] rounded-lg px-2 py-1 focus:outline-none"
                >
                  {STUDIO_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      Voice: {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleToggleMic(true)}
                  disabled={isSending}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                    isListening
                      ? 'bg-[#ea4335] text-white shadow-md animate-pulse'
                      : 'bg-[#1a73e8] hover:bg-[#1557b0] text-white shadow-sm'
                  }`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>
                    {isListening
                      ? 'Listening... Tap to Send'
                      : isSending
                      ? 'Preparing spoken reply...'
                      : speakingMsgId
                      ? 'Tap to Interrupt & Speak'
                      : 'Tap to Speak Question'}
                  </span>
                </button>

                {speakingMsgId && (
                  <button
                    type="button"
                    onClick={stopAudioPlayback}
                    className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#242629] border border-[#d2e3fc] dark:border-[#3c4043] text-xs font-semibold text-[#d93025] dark:text-[#f28b82] hover:bg-[#fce8e6] transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {liveTranscript && (
                <div className="text-xs text-[#174ea6] dark:text-[#aecbfa] bg-white/80 dark:bg-[#242629]/80 rounded-lg px-2.5 py-1.5 border border-[#d2e3fc] dark:border-[#3c4043]">
                  “{liveTranscript}”
                </div>
              )}

              {voiceNotice && (
                <div className="text-[11px] text-[#b3261e] dark:text-[#f28b82]">{voiceNotice}</div>
              )}
            </div>
          )}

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
                            ? 'Generating voice...'
                            : speakingMsgId === msg.id
                            ? 'Stop Voice'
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
                onClick={() => handleToggleMic(isVoiceChatMode)}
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
              placeholder={isListening ? 'Listening...' : 'Ask in English, Telugu, Hindi, or any language...'}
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
