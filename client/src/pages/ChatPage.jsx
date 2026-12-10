import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Brain,
  Paperclip,
  Send,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api, streamChatSSE } from '../services/api.js';
import { useChat } from '../context/ChatContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ChatMessageBubble from '../components/ChatMessageBubble.jsx';
import AudioRecorderButton from '../components/AudioRecorderButton.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function ChatPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshConversations, lastDeletedId } = useChat();
  const { setUsage, refreshMe } = useAuth();

  const [activeConvId, setActiveConvId] = useState(conversationId || null);
  const [conversationTitle, setConversationTitle] = useState('New Chat');
  const [memorySummary, setMemorySummary] = useState('');
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const abortControllerRef = useRef(null);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const initialPromptHandledRef = useRef(false);

  useEffect(() => {
    setActiveConvId(conversationId || null);
    if (!conversationId) {
      setMessages([]);
      setConversationTitle('New Chat');
      setMemorySummary('');
      return;
    }

    const loadConversation = async () => {
      setLoadingMessages(true);
      try {
        const { data } = await api.get(`/chat/conversations/${conversationId}`);
        setMessages(data.messages || []);
        setConversationTitle(data.conversation?.title || 'Conversation');
        setMemorySummary(data.conversation?.summary || '');
      } catch (err) {
        toast.error(err.friendlyMessage || 'Could not load conversation');
        navigate('/chat');
      } finally {
        setLoadingMessages(false);
      }
    };

    loadConversation();
  }, [conversationId, navigate]);

  useEffect(() => {
    if (lastDeletedId && activeConvId === lastDeletedId) {
      setActiveConvId(null);
      setMessages([]);
      setConversationTitle('New Chat');
      setMemorySummary('');
      setStreamingContent('');
      navigate('/chat', { replace: true });
    }
  }, [lastDeletedId, activeConvId, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  const sendMessage = async (textToSend) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || streaming) return;

    setInput('');
    const tempUserMsg = {
      _id: `temp-user-${Date.now()}`,
      role: 'user',
      content: clean,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setStreaming(true);
    setStreamingContent('');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    let resolvedConvId = activeConvId;

    try {
      await streamChatSSE({
        conversationId: activeConvId,
        message: clean,
        moduleType: 'general',
        signal: controller.signal,
        onMeta: (meta) => {
          if (meta.conversationId && !resolvedConvId) {
            resolvedConvId = meta.conversationId;
            setActiveConvId(meta.conversationId);
          }
        },
        onToken: (token) => {
          setStreamingContent((prev) => prev + token);
        },
        onDone: async (doneData) => {
          setStreaming(false);
          setStreamingContent('');
          setMessages((prev) => [
            ...prev.filter((m) => m._id !== tempUserMsg._id),
            doneData.userMessage,
            doneData.assistantMessage,
          ]);
          if (doneData.conversationTitle) setConversationTitle(doneData.conversationTitle);
          await refreshConversations();
          if (doneData.usage) {
            setUsage(doneData.usage);
          } else {
            refreshMe();
          }
          if (doneData.conversationId && !conversationId) {
            navigate(`/chat/${doneData.conversationId}`, { replace: true });
          }
        },
        onError: (err) => {
          throw err;
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        toast('Generation stopped');
        if (resolvedConvId) {
          await refreshConversations();
          refreshMe();
        }
      } else {
        toast.error(err.message || 'Failed to get AI response');
        setMessages((prev) => prev.filter((m) => m._id !== tempUserMsg._id));
      }
      setStreaming(false);
      setStreamingContent('');
    } finally {
      abortControllerRef.current = null;
    }
  };

  useEffect(() => {
    const initial = location.state?.initialPrompt;
    if (initial && !conversationId && !initialPromptHandledRef.current) {
      initialPromptHandledRef.current = true;
      sendMessage(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, conversationId]);

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleRegenerate = async () => {
    if (!activeConvId || regenerating || streaming) return;
    setRegenerating(true);
    try {
      const { data } = await api.post(`/chat/conversations/${activeConvId}/regenerate`);
      setMessages((prev) => {
        const withoutLast = prev.slice(0, -1);
        return [...withoutLast.slice(0, -1), data.userMessage, data.assistantMessage];
      });
    } catch (err) {
      toast.error(err.friendlyMessage || 'Could not regenerate response');
    } finally {
      setRegenerating(false);
    }
  };

  const handleClearHistory = async () => {
    if (!activeConvId) return;
    try {
      const { data } = await api.delete(`/chat/conversations/${activeConvId}/messages`);
      setMessages([]);
      setMemorySummary('');
      setClearModalOpen(false);
      await refreshConversations();
      if (data?.usage) {
        setUsage(data.usage);
      } else {
        await refreshMe();
      }
      toast.success('Conversation messages cleared');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to clear history');
    }
  };

  const handleVoiceInput = async (audioFile) => {
    setTranscribing(true);
    const formData = new FormData();
    formData.append('audio', audioFile);
    formData.append('languageCode', 'auto');

    try {
      const { data } = await api.post('/language/transcribe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setInput((prev) => (prev ? `${prev} ${data.text}` : data.text));
      toast.success('Voice transcribed into prompt');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Voice transcription failed');
    } finally {
      setTranscribing(false);
    }
  };

  const handleFileAttachment = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const ext = file.name.split('.').pop()?.toLowerCase();
    const docExts = ['pdf', 'docx', 'txt', 'md'];
    const codeExts = ['c', 'cpp', 'java', 'py', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'sql', 'php', 'go'];

    if (docExts.includes(ext)) {
      const formData = new FormData();
      formData.append('files', file);
      formData.append('action', 'summarize');
      const loadingToast = toast.loading(`Uploading & analyzing ${file.name}...`);
      try {
        const { data } = await api.post('/documents/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        toast.dismiss(loadingToast);
        toast.success(`Opened "${file.name}" in Document AI`);
        await refreshConversations();
        navigate(`/documents/${data.conversationId}`);
      } catch (err) {
        toast.dismiss(loadingToast);
        toast.error(err.friendlyMessage || 'Failed to process document');
      }
      return;
    }

    if (codeExts.includes(ext)) {
      const formData = new FormData();
      formData.append('file', file);
      const loadingToast = toast.loading(`Loading ${file.name} into Code Review...`);
      try {
        const { data } = await api.post('/code/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        toast.dismiss(loadingToast);
        navigate('/code', { state: { preloadedCode: data } });
      } catch (err) {
        toast.dismiss(loadingToast);
        toast.error(err.friendlyMessage || 'Failed to read code file');
      }
      return;
    }

    toast.error(`Unsupported attachment ".${ext}". Attach PDF, DOCX, TXT, or supported code files.`);
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-[#0B0D12]">
      {/* Chat Header */}
      <div className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Sparkles className="w-4 h-4 text-violet-500 shrink-0" />
          <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
            {conversationTitle}
          </h1>
          {memorySummary && (
            <span
              title={`Active rolling memory:\n${memorySummary}`}
              className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20"
            >
              <Brain className="w-3 h-3" />
              Memory Active
            </span>
          )}
        </div>

        {activeConvId && messages.length > 0 && (
          <button
            type="button"
            onClick={() => setClearModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-rose-500/10 hover:text-rose-500 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Chat</span>
          </button>
        )}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-4xl mx-auto space-y-6">
          {loadingMessages ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 rounded-2xl bg-slate-200/70 dark:bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : messages.length === 0 && !streaming ? (
            <div className="py-16 text-center max-w-lg mx-auto">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-violet-500/20 to-cyan-500/20 border border-violet-500/30 flex items-center justify-center mb-4">
                <Sparkles className="w-7 h-7 text-violet-500" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                How can Nexora AI help you today?
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Every message is saved to your private MongoDB workspace with intelligent rolling memory across sessions.
              </p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {[
                  'Explain microservices vs monoliths in simple terms',
                  'Help me design a REST API rate limiter in Node.js',
                  'Draft a concise technical project proposal outline',
                  'Compare PostgreSQL and MongoDB for AI chat history',
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => sendMessage(suggestion)}
                    className="p-3 rounded-xl text-xs sm:text-sm bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 hover:border-violet-500/50 text-slate-700 dark:text-slate-300 transition"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <ChatMessageBubble
                key={msg._id || idx}
                message={msg}
                isLastAssistant={
                  !streaming && idx === messages.length - 1 && msg.role === 'assistant'
                }
                onRegenerate={handleRegenerate}
                regenerating={regenerating}
              />
            ))
          )}

          {streaming && (
            <ChatMessageBubble
              message={{
                _id: 'streaming',
                role: 'assistant',
                content: streamingContent || 'Thinking...',
              }}
            />
          )}

          {streaming && !streamingContent && (
            <div className="flex items-center gap-1.5 pl-12">
              <span className="w-2 h-2 rounded-full bg-violet-500 typing-dot" />
              <span className="w-2 h-2 rounded-full bg-violet-500 typing-dot" />
              <span className="w-2 h-2 rounded-full bg-cyan-500 typing-dot" />
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Input Composer */}
      <div className="p-4 sm:px-6 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] shrink-0">
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-wrap items-end gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/15 focus-within:border-violet-500 transition">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.c,.cpp,.java,.py,.js,.jsx,.ts,.tsx,.html,.css,.sql,.php,.go"
              onChange={handleFileAttachment}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-xl text-slate-500 hover:text-violet-600 dark:text-slate-400 dark:hover:text-cyan-400 hover:bg-slate-200/60 dark:hover:bg-white/5 transition"
              title="Attach document or code file"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={transcribing ? 'Transcribing audio with Nexore...' : 'Message Nexora AI... (Shift+Enter for new line)'}
              className="flex-1 min-w-[180px] max-h-40 py-2 px-2 bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder-slate-400 resize-none focus:outline-none"
            />

            <AudioRecorderButton
              onRecordingComplete={handleVoiceInput}
              disabled={streaming || transcribing}
              label={transcribing ? 'Transcribing...' : 'Voice'}
            />

            {streaming ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-500 text-white transition"
                title="Stop generation"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => sendMessage()}
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 transition disabled:opacity-40"
                title="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={clearModalOpen}
        title="Clear Chat History"
        description="Clear all messages and rolling memory in this conversation? The conversation shell will remain empty."
        confirmLabel="Clear Messages"
        onConfirm={handleClearHistory}
        onCancel={() => setClearModalOpen(false)}
      />
    </div>
  );
}
