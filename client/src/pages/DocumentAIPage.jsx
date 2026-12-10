import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  FileText,
  GitCompare,
  HelpCircle,
  KeyRound,
  ListChecks,
  ListTree,
  Loader2,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api.js';
import { useChat } from '../context/ChatContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ChatMessageBubble from '../components/ChatMessageBubble.jsx';
import { formatFileSize } from '../utils/downloadUtils.js';

const DOCUMENT_ACTIONS = [
  { id: 'summarize', label: 'Summarize', icon: Sparkles },
  { id: 'analyze', label: 'Detailed Analysis', icon: FileText },
  { id: 'key_points', label: 'Important Points', icon: ListChecks },
  { id: 'keywords', label: 'Extract Keywords', icon: KeyRound },
  { id: 'simplify', label: 'Simple English', icon: HelpCircle },
  { id: 'qa', label: 'Generate Q&A', icon: HelpCircle },
  { id: 'entities', label: 'Dates & Entities', icon: UserCheck },
  { id: 'topic', label: 'Main Topic', icon: Tag },
  { id: 'outline', label: 'Structured Outline', icon: ListTree },
  { id: 'compare', label: 'Compare 2 Docs', icon: GitCompare },
];

export default function DocumentAIPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const { refreshConversations, lastDeletedId } = useChat();
  const { refreshMe } = useAuth();

  const [activeConvId, setActiveConvId] = useState(conversationId || null);
  const [indexedDocs, setIndexedDocs] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [pastedText, setPastedText] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);

  const [messages, setMessages] = useState([]);
  const [followUp, setFollowUp] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('');

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    setActiveConvId(conversationId || null);
    if (!conversationId) {
      setIndexedDocs([]);
      setMessages([]);
      return;
    }

    const loadConv = async () => {
      try {
        const { data } = await api.get(`/chat/conversations/${conversationId}`);
        setMessages(data.messages || []);
        setIndexedDocs(data.conversation?.activeDocumentContext?.documents || []);
      } catch (err) {
        toast.error(err.friendlyMessage || 'Could not load document session');
        navigate('/documents');
      }
    };

    loadConv();
  }, [conversationId, navigate]);

  useEffect(() => {
    if (lastDeletedId && activeConvId === lastDeletedId) {
      setActiveConvId(null);
      setIndexedDocs([]);
      setMessages([]);
      navigate('/documents', { replace: true });
    }
  }, [lastDeletedId, activeConvId, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, processing]);

  const handleFileChange = (e) => {
    const incoming = Array.from(e.target.files || []);
    if (!incoming.length) return;
    setSelectedFiles((prev) => [...prev, ...incoming].slice(0, 5));
    e.target.value = '';
  };

  const removePendingFile = (idx) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUploadAndRun = async (action = 'summarize', customQuestion = '') => {
    if (selectedFiles.length === 0 && !pastedText.trim()) {
      if (indexedDocs.length > 0) {
        return handleRunAction(action, customQuestion);
      }
      toast.error('Please upload a PDF, DOCX, TXT file or paste text first.');
      return;
    }

    setProcessing(true);
    setProcessingLabel(`Processing documents (${action.replace(/_/g, ' ')})...`);
    setUploadProgress(0);

    const formData = new FormData();
    selectedFiles.forEach((f) => formData.append('files', f));
    if (activeConvId) formData.append('conversationId', activeConvId);
    if (pastedText.trim()) {
      formData.append('pastedText', pastedText.trim());
      formData.append('pastedTitle', pastedTitle.trim() || 'Pasted Document');
    }
    formData.append('action', action);
    if (customQuestion) formData.append('customQuestion', customQuestion);

    try {
      const { data } = await api.post('/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        },
      });

      setSelectedFiles([]);
      setPastedText('');
      setPastedTitle('');
      setShowPasteBox(false);
      if (customQuestion) setFollowUp('');
      setIndexedDocs(data.documents || []);
      setActiveConvId(data.conversationId);

      if (data.userMessage && data.assistantMessage) {
        setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      } else {
        toast.success(data.message || 'Documents indexed');
      }

      await refreshConversations();
      refreshMe();
      if (!conversationId && data.conversationId) {
        navigate(`/documents/${data.conversationId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err.friendlyMessage || 'Document processing failed');
    } finally {
      setProcessing(false);
      setProcessingLabel('');
      setUploadProgress(0);
    }
  };

  const handleRunAction = async (actionId, customPrompt = '') => {
    if (selectedFiles.length > 0 || pastedText.trim()) {
      return handleUploadAndRun(actionId);
    }

    if (indexedDocs.length === 0) {
      toast.error('Upload or paste at least one document first.');
      return;
    }

    if (actionId === 'compare' && indexedDocs.length < 2) {
      toast.error('Upload or paste a second document to compare differences.');
      return;
    }

    setProcessing(true);
    setProcessingLabel(
      actionId === 'chat'
        ? 'Searching document context & generating answer...'
        : `Running ${actionId.replace(/_/g, ' ')}...`
    );

    try {
      const { data } = await api.post('/documents/action', {
        conversationId: activeConvId,
        action: actionId,
        prompt: customPrompt,
      });

      setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      if (actionId === 'chat') setFollowUp('');
      await refreshConversations();
      refreshMe();
    } catch (err) {
      toast.error(err.friendlyMessage || 'Document action failed');
    } finally {
      setProcessing(false);
      setProcessingLabel('');
    }
  };

  const handleRemoveIndexedDoc = async (docId) => {
    if (!activeConvId) return;
    try {
      const { data } = await api.delete(`/documents/${activeConvId}/docs/${docId}`);
      setIndexedDocs(data.documents || []);
      toast.success('Document removed');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Could not remove document');
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full bg-slate-50 dark:bg-[#0B0D12]">
      {/* Left Control Panel: Upload, Paste, Indexed Docs & 10 AI Actions */}
      <aside className="w-full lg:w-[380px] xl:w-[410px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] p-5 overflow-y-auto space-y-5">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-violet-500" />
            Document AI
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Upload PDF, DOCX, TXT, or paste content. Large files use hierarchical chunking.
          </p>
        </div>

        {/* Upload Zone */}
        <div
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-violet-500 bg-slate-50 dark:bg-[#0B0D12] p-5 text-center transition"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            onChange={handleFileChange}
            className="hidden"
          />
          <Upload className="w-7 h-7 text-violet-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Click to upload documents
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            PDF, DOCX, TXT, MD · Up to 5 files (10 MB each)
          </p>
        </div>

        {/* Pending files before upload */}
        {selectedFiles.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Ready to Upload ({selectedFiles.length})</span>
              <button
                type="button"
                onClick={() => handleUploadAndRun('upload_only')}
                disabled={processing}
                className="text-violet-600 dark:text-cyan-400 hover:underline"
              >
                Index Only
              </button>
            </div>
            {selectedFiles.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-violet-500/10 border border-violet-500/20 text-xs"
              >
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {file.name} ({formatFileSize(file.size)})
                </span>
                <button
                  type="button"
                  onClick={() => removePendingFile(idx)}
                  className="text-slate-400 hover:text-rose-500"
                  aria-label="Remove file"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {uploadProgress > 0 && uploadProgress < 100 && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Uploading...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-cyan-500 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Paste Content Toggle & Box */}
        <div>
          <button
            type="button"
            onClick={() => setShowPasteBox((v) => !v)}
            className="text-xs font-semibold text-violet-600 dark:text-cyan-400 hover:underline"
          >
            {showPasteBox ? 'Hide text paste editor' : '+ Or paste document content directly'}
          </button>

          {showPasteBox && (
            <div className="mt-2.5 space-y-2">
              <input
                type="text"
                value={pastedTitle}
                onChange={(e) => setPastedTitle(e.target.value)}
                placeholder="Document title (optional)"
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
              <textarea
                rows={4}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste article, contract, notes, or second document text here..."
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </div>
          )}
        </div>

        {/* Indexed Documents in Active Context */}
        {indexedDocs.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active Workspace Documents ({indexedDocs.length})
            </p>
            <div className="space-y-2">
              {indexedDocs.map((doc) => (
                <div
                  key={doc._id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#171D29] border border-slate-200 dark:border-white/10"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {doc.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatFileSize(doc.fileSize)} · {doc.wordCount?.toLocaleString()} words
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveIndexedDoc(doc._id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition"
                    title="Remove document"
                    aria-label="Remove document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 10 Document AI Actions */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
            AI Analysis Tools
          </p>
          <div className="grid grid-cols-2 gap-2">
            {DOCUMENT_ACTIONS.map((act) => {
              const Icon = act.icon;
              return (
                <button
                  key={act.id}
                  type="button"
                  disabled={processing}
                  onClick={() => handleRunAction(act.id)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#171D29] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-violet-500/50 hover:text-violet-600 dark:hover:text-cyan-400 transition disabled:opacity-50 text-left"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 text-violet-500" />
                  <span className="truncate">{act.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Results & Follow-up Workspace */}
      <section className="flex-1 flex flex-col min-w-0 h-full">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {messages.length === 0 && !processing ? (
              <div className="py-16 text-center max-w-md mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-violet-500/15 text-violet-500 flex items-center justify-center mx-auto mb-4">
                  <FileText className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Upload or Paste a Document to Begin
                </h2>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  Select an AI Analysis tool on the left or ask any custom question grounded directly in your uploaded files.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => <ChatMessageBubble key={msg._id || idx} message={msg} />)
            )}

            {processing && (
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#171D29] border border-violet-500/30 text-sm text-slate-700 dark:text-slate-200">
                <Loader2 className="w-4 h-4 text-violet-500 animate-spin shrink-0" />
                <span>{processingLabel || 'Analyzing document...'}</span>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Follow-up Question Bar */}
        <div className="p-4 sm:px-6 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!followUp.trim()) return;
              if (selectedFiles.length > 0 || pastedText.trim()) {
                handleUploadAndRun('analyze', followUp.trim());
              } else {
                handleRunAction('chat', followUp.trim());
              }
            }}
            className="max-w-4xl mx-auto flex items-center gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/15 focus-within:border-violet-500"
          >
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              disabled={processing}
              placeholder="Ask a follow-up question about your uploaded document..."
              className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={processing || !followUp.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 transition disabled:opacity-40"
            >
              <span>Ask</span>
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
