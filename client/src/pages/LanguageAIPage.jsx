import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  AudioLines,
  Check,
  ChevronDown,
  Download,
  FileUp,
  Languages,
  Loader2,
  Search,
  Send,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api.js';
import { useChat } from '../context/ChatContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ChatMessageBubble from '../components/ChatMessageBubble.jsx';
import AudioRecorderButton from '../components/AudioRecorderButton.jsx';
import { copyText, downloadAudioFile, downloadTextFile } from '../utils/downloadUtils.js';

const LANGUAGES = [
  'English',
  'Telugu',
  'Hindi',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Bengali',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Chinese',
  'Arabic',
  'Portuguese',
  'Korean',
  'Italian',
  'Russian',
  'Marathi',
  'Urdu',
];

const LANGUAGE_MODES = [
  { id: 'translate', label: 'Translate' },
  { id: 'simplify', label: 'Explain in Simple English' },
  { id: 'summarize_simple', label: 'Summarize Simply' },
  { id: 'formal_to_casual', label: 'Formal → Conversational' },
  { id: 'casual_to_formal', label: 'Conversational → Professional' },
  { id: 'grammar', label: 'Fix Grammar & Spelling' },
  { id: 'rewrite', label: 'Rewrite (Keep Meaning)' },
  { id: 'explain_words', label: 'Explain Difficult Words' },
  { id: 'chat', label: 'Multilingual Chat' },
];

function SearchableLanguageSelect({ label, value, onChange, allowAuto = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const options = useMemo(() => {
    const base = allowAuto ? ['auto', ...LANGUAGES] : LANGUAGES;
    const q = query.trim().toLowerCase();
    if (!q) return base;
    return base.filter((lang) =>
      (lang === 'auto' ? 'auto detect' : lang.toLowerCase()).includes(q)
    );
  }, [allowAuto, query]);

  return (
    <div className="relative" ref={wrapperRef}>
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white hover:border-cyan-500/50 transition"
      >
        <span className="truncate">{value === 'auto' ? 'Auto Detect' : value}</span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-30 mt-1.5 w-full rounded-xl bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 shadow-xl p-2">
          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search language..."
              autoFocus
              className="w-full pl-8 pr-2 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {options.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => {
                  onChange(lang);
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-left transition ${
                  value === lang
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-semibold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <span>{lang === 'auto' ? 'Auto Detect' : lang}</span>
                {value === lang && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function LanguageAIPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const { refreshConversations, lastDeletedId } = useChat();
  const { user, integrations, refreshMe } = useAuth();

  const [activeConvId, setActiveConvId] = useState(conversationId || null);
  const [messages, setMessages] = useState([]);
  const [sourceLang, setSourceLang] = useState(user?.preferences?.defaultSourceLang || 'auto');
  const [targetLang, setTargetLang] = useState(user?.preferences?.defaultTargetLang || 'Spanish');
  const [mode, setMode] = useState('translate');

  const [textInput, setTextInput] = useState('');
  const [attachedDoc, setAttachedDoc] = useState(null);
  const [voices, setVoices] = useState([]);
  const [voiceId, setVoiceId] = useState(user?.preferences?.preferredVoiceId || 'en-US-natalie');
  const [autoSpeak, setAutoSpeak] = useState(Boolean(user?.preferences?.autoPlayAudio));

  const [processing, setProcessing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [synthesizing, setSynthesizing] = useState(false);
  const [speechPipelineMode, setSpeechPipelineMode] = useState(false);
  const [pipelineResult, setPipelineResult] = useState(null);
  const [generatedAudio, setGeneratedAudio] = useState(null);

  const docInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    setActiveConvId(conversationId || null);
    if (!conversationId) {
      setMessages([]);
      setPipelineResult(null);
      setGeneratedAudio(null);
      return;
    }

    const loadConv = async () => {
      try {
        const { data } = await api.get(`/chat/conversations/${conversationId}`);
        setMessages(data.messages || []);
        if (data.conversation?.languageContext) {
          setSourceLang(data.conversation.languageContext.sourceLang || 'auto');
          setTargetLang(data.conversation.languageContext.targetLang || 'Spanish');
        }
      } catch (err) {
        toast.error(err.friendlyMessage || 'Could not load language session');
        navigate('/language');
      }
    };

    loadConv();
  }, [conversationId, navigate]);

  useEffect(() => {
    if (lastDeletedId && activeConvId === lastDeletedId) {
      setActiveConvId(null);
      setMessages([]);
      setPipelineResult(null);
      setGeneratedAudio(null);
      navigate('/language', { replace: true });
    }
  }, [lastDeletedId, activeConvId, navigate]);

  useEffect(() => {
    if (!integrations?.murf) return;
    api
      .get('/language/voices')
      .then(({ data }) => {
        if (data.voices?.length) setVoices(data.voices);
      })
      .catch(() => {
        // Non-fatal fallback to default voiceId
      });
  }, [integrations?.murf]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pipelineResult]);

  const handleSwapLanguages = () => {
    if (sourceLang === 'auto') {
      setSourceLang(targetLang);
      setTargetLang('English');
    } else {
      const prevSrc = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(prevSrc);
    }
  };

  const handleProcessTextOrDoc = async (e) => {
    e?.preventDefault();
    if (!textInput.trim() && !attachedDoc) {
      toast.error('Enter text or upload a document to process.');
      return;
    }

    setProcessing(true);
    setPipelineResult(null);

    try {
      const formData = new FormData();
      if (activeConvId) formData.append('conversationId', activeConvId);
      formData.append('text', textInput.trim());
      formData.append('mode', mode);
      formData.append('sourceLang', sourceLang);
      formData.append('targetLang', targetLang);
      formData.append('generateAudio', String(autoSpeak));
      formData.append('voiceId', voiceId);
      if (attachedDoc) formData.append('file', attachedDoc);

      const { data } = await api.post('/language/process', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setActiveConvId(data.conversationId);
      setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      setTextInput('');
      setAttachedDoc(null);

      if (data.audio) {
        setGeneratedAudio(data.audio);
      }
      if (data.audioWarning) {
        toast.error(`Text processed, but TTS skipped: ${data.audioWarning}`);
      }

      await refreshConversations();
      refreshMe();
      if (!conversationId && data.conversationId) {
        navigate(`/language/${data.conversationId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err.friendlyMessage || 'Language processing failed');
    } finally {
      setProcessing(false);
    }
  };

  const handleAudioForTranscriptionOrPipeline = async (audioFile) => {
    if (speechPipelineMode) {
      setProcessing(true);
      setPipelineResult(null);
      const formData = new FormData();
      formData.append('audio', audioFile);
      if (activeConvId) formData.append('conversationId', activeConvId);
      formData.append('mode', mode === 'chat' ? 'translate' : mode);
      formData.append('sourceLang', sourceLang);
      formData.append('targetLang', targetLang);
      formData.append('voiceId', voiceId);

      try {
        const { data } = await api.post('/language/speech-to-speech', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setPipelineResult(data);
        setGeneratedAudio(data.audio);
        setActiveConvId(data.conversationId);
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
        await refreshConversations();
        refreshMe();
        toast.success('Speech-to-speech pipeline completed');
        if (!conversationId && data.conversationId) {
          navigate(`/language/${data.conversationId}`, { replace: true });
        }
      } catch (err) {
        toast.error(err.friendlyMessage || 'Speech-to-speech pipeline failed');
      } finally {
        setProcessing(false);
      }
      return;
    }

    setTranscribing(true);
    const formData = new FormData();
    formData.append('audio', audioFile);
    formData.append('languageCode', 'auto');

    try {
      const { data } = await api.post('/language/transcribe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setTextInput((prev) => (prev ? `${prev}\n${data.text}` : data.text));
      toast.success(
        `Transcribed${data.detectedLanguage ? ` (${data.detectedLanguage})` : ''}`
      );
    } catch (err) {
      toast.error(err.friendlyMessage || 'Transcription failed');
    } finally {
      setTranscribing(false);
    }
  };

  const handleSynthesizeLatest = async (textToSpeak) => {
    if (!textToSpeak?.trim()) return;
    setSynthesizing(true);
    try {
      const { data } = await api.post('/language/tts', {
        text: textToSpeak,
        voiceId,
        format: 'MP3',
      });
      setGeneratedAudio(data);
      toast.success('Voice audio generated with Nexore');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Text-to-speech failed');
    } finally {
      setSynthesizing(false);
    }
  };

  const lastAssistantMessage = [...messages].reverse().find((m) => m.role === 'assistant');

  return (
    <div className="flex flex-col lg:flex-row h-full bg-slate-50 dark:bg-[#0B0D12]">
      {/* Left Controls Panel */}
      <aside className="w-full lg:w-[390px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] p-5 overflow-y-auto space-y-5">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Languages className="w-5 h-5 text-cyan-500" />
            Language & Voice AI
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Multilingual translation, Simple English, Nexore STT, and Nexore TTS.
          </p>
        </div>

        {/* Source & Target Language Selectors */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <SearchableLanguageSelect
            label="Source"
            value={sourceLang}
            onChange={setSourceLang}
            allowAuto
          />
          <button
            type="button"
            onClick={handleSwapLanguages}
            className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D12] text-slate-500 hover:text-cyan-500 transition"
            title="Swap languages"
            aria-label="Swap languages"
          >
            <ArrowRightLeft className="w-4 h-4" />
          </button>
          <SearchableLanguageSelect
            label="Target"
            value={targetLang}
            onChange={setTargetLang}
          />
        </div>

        {/* Mode Selector */}
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Language Action
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
            {LANGUAGE_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`px-3 py-2 rounded-xl text-xs font-medium text-left transition border ${
                  mode === m.id
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-700 dark:text-cyan-300'
                    : 'bg-slate-50 dark:bg-[#171D29] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-cyan-500/30'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Voice & Speech-to-Speech Controls */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#171D29] border border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <AudioLines className="w-4 h-4 text-violet-500" />
              Voice & Speech-to-Speech
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={speechPipelineMode}
                onChange={(e) => setSpeechPipelineMode(e.target.checked)}
                className="rounded accent-cyan-500"
              />
              <span className="text-slate-600 dark:text-slate-300 font-medium">S2S Pipeline</span>
            </label>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {speechPipelineMode
              ? 'Pipeline active: Voice (Nexore) -> Process (Nexore) -> Spoken Output (Nexore).'
              : 'Record or upload audio to transcribe into the text box via Nexore.'}
          </p>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Nexore Voice
            </label>
            <select
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs bg-white dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none"
            >
              {voices.length > 0 ? (
                voices.slice(0, 60).map((v) => (
                  <option key={v.voiceId} value={v.voiceId}>
                    {v.displayName} ({v.locale} · {v.gender})
                  </option>
                ))
              ) : (
                <>
                  <option value="en-US-natalie">Natalie (en-US · Female)</option>
                  <option value="en-US-marcus">Marcus (en-US · Male)</option>
                  <option value="en-IN-priya">Priya (en-IN · Female)</option>
                  <option value="es-ES-enrique">Enrique (es-ES · Male)</option>
                  <option value="fr-FR-adélie">Adélie (fr-FR · Female)</option>
                </>
              )}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) => setAutoSpeak(e.target.checked)}
              className="rounded accent-violet-500"
            />
            <span>Auto-generate Nexore audio for responses</span>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <AudioRecorderButton
              onRecordingComplete={handleAudioForTranscriptionOrPipeline}
              disabled={processing || transcribing}
              label={speechPipelineMode ? 'Record & Speak Back' : 'Record Voice'}
            />

            <input
              ref={audioInputRef}
              type="file"
              accept=".mp3,.wav,.webm,.ogg,.m4a,.flac,.aac"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleAudioForTranscriptionOrPipeline(f);
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => audioInputRef.current?.click()}
              disabled={processing || transcribing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5 text-cyan-500" />
              <span>Upload Audio</span>
            </button>
          </div>

          {(!integrations?.assemblyai || !integrations?.murf) && (
            <p className="text-[11px] text-amber-600 dark:text-amber-300">
              {!integrations?.assemblyai && 'Nexore STT is not configured. '}
              {!integrations?.murf && 'Nexore TTS is not configured.'}
            </p>
          )}
        </div>
      </aside>

      {/* Right Workspace: Conversation, Pipeline Output, TTS Player & Input */}
      <section className="flex-1 flex flex-col min-w-0 h-full">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {pipelineResult && (
              <div className="rounded-2xl p-5 bg-gradient-to-br from-cyan-500/10 to-violet-500/10 border border-cyan-500/30 space-y-3 animate-message">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-cyan-600 dark:text-cyan-300">
                    Speech-to-Speech Result ({pipelineResult.pipeline})
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-white/60 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                    Detected: {pipelineResult.detectedLanguage} &rarr; {pipelineResult.targetLang}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-[#121722] border border-slate-200 dark:border-white/10">
                    <p className="text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Original Transcription
                    </p>
                    <p className="text-slate-800 dark:text-slate-200">{pipelineResult.originalTranscription}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-white/80 dark:bg-[#121722] border border-slate-200 dark:border-white/10">
                    <p className="text-[11px] font-semibold uppercase text-slate-400 mb-1">
                      Processed Output
                    </p>
                    <p className="text-slate-800 dark:text-slate-200">{pipelineResult.processedText}</p>
                  </div>
                </div>
              </div>
            )}

            {generatedAudio?.audioDataUrl && (
              <div className="rounded-2xl p-4 bg-white dark:bg-[#171D29] border border-violet-500/30 flex flex-wrap items-center gap-3">
                <Volume2 className="w-5 h-5 text-violet-500 shrink-0" />
                <audio controls src={generatedAudio.audioDataUrl} className="flex-1 h-9 min-w-[200px]" />
                <button
                  type="button"
                  onClick={() => downloadAudioFile('nexora-speech.mp3', generatedAudio.audioDataUrl)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-violet-600 hover:bg-violet-500 text-white transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Audio</span>
                </button>
              </div>
            )}

            {messages.length === 0 && !processing && !transcribing ? (
              <div className="py-14 text-center max-w-md mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 text-cyan-500 flex items-center justify-center mx-auto mb-4">
                  <Languages className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Multilingual & Voice Workspace
                </h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Translate text or full documents, simplify dense writing into Simple English, or use voice input & speech synthesis.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => <ChatMessageBubble key={msg._id || idx} message={msg} />)
            )}

            {(processing || transcribing) && (
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#171D29] border border-cyan-500/30 text-sm text-slate-700 dark:text-slate-200">
                <Loader2 className="w-4 h-4 text-cyan-500 animate-spin" />
                <span>
                  {transcribing
                    ? 'Transcribing speech with Nexore...'
                    : 'Processing language request...'}
                </span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Action Bar + Text / Document Input */}
        <div className="p-4 sm:px-6 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] shrink-0">
          <div className="max-w-4xl mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  ref={docInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) setAttachedDoc(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition"
                >
                  <FileUp className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Attach Document</span>
                </button>

                {attachedDoc && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
                    <span className="truncate max-w-[160px]">{attachedDoc.name}</span>
                    <button type="button" onClick={() => setAttachedDoc(null)} aria-label="Remove attachment">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
              </div>

              {lastAssistantMessage && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={synthesizing}
                    onClick={() => handleSynthesizeLatest(lastAssistantMessage.content)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-500/25 transition disabled:opacity-50"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{synthesizing ? 'Generating Voice...' : 'Listen with Nexore'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(lastAssistantMessage.content, 'Output copied')}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white px-2 py-1"
                  >
                    Copy Last
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('language-output.txt', lastAssistantMessage.content)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white px-2 py-1"
                  >
                    Download
                  </button>
                </div>
              )}
            </div>

            <form
              onSubmit={handleProcessTextOrDoc}
              className="flex items-end gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/15 focus-within:border-cyan-500"
            >
              <textarea
                rows={2}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleProcessTextOrDoc();
                  }
                }}
                placeholder={`Enter text to ${mode.replace(/_/g, ' ')}...`}
                className="flex-1 bg-transparent px-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 resize-none focus:outline-none"
              />
              <button
                type="submit"
                disabled={processing || (!textInput.trim() && !attachedDoc)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 transition disabled:opacity-40"
              >
                <Sparkles className="w-4 h-4" />
                <span>Process</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
