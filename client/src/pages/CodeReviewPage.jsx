import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Editor, { DiffEditor } from '@monaco-editor/react';
import {
  Bug,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  FileCode2,
  GitCompare,
  Loader2,
  Moon,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Upload,
  Zap,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import ChatMessageBubble from '../components/ChatMessageBubble.jsx';
import { copyText, downloadTextFile } from '../utils/downloadUtils.js';

const SUPPORTED_LANGUAGES = [
  { id: 'javascript', label: 'JavaScript', ext: 'js', sample: 'function findDuplicates(arr) {\n  const dupes = [];\n  for (let i = 0; i < arr.length; i++) {\n    for (let j = i + 1; j < arr.length; j++) {\n      if (arr[i] == arr[j] && !dupes.includes(arr[i])) {\n        dupes.push(arr[i]);\n      }\n    }\n  }\n  return dupes;\n}' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', sample: 'export function sumValues(items: any[]): number {\n  return items.reduce((acc, item) => acc + item.price, 0);\n}' },
  { id: 'python', label: 'Python', ext: 'py', sample: 'def get_user(users, target_id):\n    for i in range(len(users)):\n        if users[i]["id"] == target_id:\n            return users[i]\n    return None' },
  { id: 'java', label: 'Java', ext: 'java', sample: 'public class Main {\n    public static void main(String[] args) {\n        String s = null;\n        System.out.println(s.length());\n    }\n}' },
  { id: 'c', label: 'C', ext: 'c', sample: '#include <stdio.h>\nint main() {\n    char buf[8];\n    gets(buf);\n    printf("%s\\n", buf);\n    return 0;\n}' },
  { id: 'cpp', label: 'C++', ext: 'cpp', sample: '#include <iostream>\n#include <vector>\nusing namespace std;\nint main() {\n    vector<int> v = {1, 2, 3};\n    cout << v[3] << endl;\n    return 0;\n}' },
  { id: 'html', label: 'HTML', ext: 'html', sample: '<div onclick="handleClick()">Click me</div>' },
  { id: 'css', label: 'CSS', ext: 'css', sample: '.card { color: #fff; background: #111; }' },
  { id: 'sql', label: 'SQL', ext: 'sql', sample: 'SELECT * FROM users WHERE email = \'' + "' + userInput + '" + '\';' },
  { id: 'php', label: 'PHP', ext: 'php', sample: '<?php\n$id = $_GET["id"];\necho "User: " . $id;\n?>' },
  { id: 'go', label: 'Go', ext: 'go', sample: 'package main\nimport "fmt"\nfunc main() {\n\tfmt.Println("Hello, Nexora")\n}' },
];

const REVIEW_ACTIONS = [
  { id: 'full_review', label: 'Full Review', icon: Sparkles },
  { id: 'bugs', label: 'Detect Bugs', icon: Bug },
  { id: 'optimize', label: 'Optimize Code', icon: Zap },
  { id: 'security', label: 'Security Audit', icon: ShieldAlert },
  { id: 'explain_line_by_line', label: 'Line-by-Line', icon: Code2 },
  { id: 'explain_simple', label: 'Simple English', icon: FileCode2 },
  { id: 'test_cases', label: 'Test Cases', icon: Code2 },
];

function CollapsibleSection({ title, defaultOpen = true, badge = null, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171D29] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5 transition"
      >
        <div className="flex items-center gap-2">
          {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
          <span className="text-sm font-semibold text-slate-900 dark:text-white">{title}</span>
          {badge && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300">
              {badge}
            </span>
          )}
        </div>
      </button>
      {open && <div className="px-4 pb-4 pt-1 text-sm text-slate-700 dark:text-slate-300 border-t border-slate-100 dark:border-white/5">{children}</div>}
    </div>
  );
}

export default function CodeReviewPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme } = useTheme();
  const { refreshConversations, lastDeletedId } = useChat();
  const { refreshMe } = useAuth();

  const [activeConvId, setActiveConvId] = useState(conversationId || null);
  const [language, setLanguage] = useState('javascript');
  const [fileName, setFileName] = useState('snippet.js');
  const [code, setCode] = useState(SUPPORTED_LANGUAGES[0].sample);
  const [editorTheme, setEditorTheme] = useState(theme === 'dark' ? 'vs-dark' : 'light');

  const [structuredReview, setStructuredReview] = useState(null);
  const [showDiff, setShowDiff] = useState(false);
  const [messages, setMessages] = useState([]);
  const [followUp, setFollowUp] = useState('');
  const [processing, setProcessing] = useState(false);

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    setEditorTheme(theme === 'dark' ? 'vs-dark' : 'light');
  }, [theme]);

  useEffect(() => {
    const preloaded = location.state?.preloadedCode;
    if (preloaded && !conversationId) {
      setCode(preloaded.code || '');
      setLanguage(preloaded.language || 'javascript');
      setFileName(preloaded.fileName || 'uploaded-code');
    }
  }, [location.state, conversationId]);

  useEffect(() => {
    setActiveConvId(conversationId || null);
    if (!conversationId) {
      setMessages([]);
      setStructuredReview(null);
      setShowDiff(false);
      return;
    }

    const loadConv = async () => {
      try {
        const { data } = await api.get(`/chat/conversations/${conversationId}`);
        const conv = data.conversation;
        const msgs = data.messages || [];
        setMessages(msgs);

        if (conv?.activeCodeContext?.code) {
          setCode(conv.activeCodeContext.code);
          setLanguage(conv.activeCodeContext.language || 'javascript');
          setFileName(conv.activeCodeContext.fileName || 'snippet');
        }

        const lastStructured = [...msgs].reverse().find((m) => m.metadata?.structuredData);
        setStructuredReview(lastStructured?.metadata?.structuredData || null);
      } catch (err) {
        toast.error(err.friendlyMessage || 'Could not load code review session');
        navigate('/code');
      }
    };

    loadConv();
  }, [conversationId, navigate]);

  useEffect(() => {
    if (lastDeletedId && activeConvId === lastDeletedId) {
      setActiveConvId(null);
      setMessages([]);
      setStructuredReview(null);
      setShowDiff(false);
      navigate('/code', { replace: true });
    }
  }, [lastDeletedId, activeConvId, navigate]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, processing]);

  const handleLanguageChange = (newLang) => {
    setLanguage(newLang);
    const meta = SUPPORTED_LANGUAGES.find((l) => l.id === newLang);
    if (meta) {
      setFileName(`snippet.${meta.ext}`);
      if (!activeConvId) {
        setCode(meta.sample);
      }
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post('/code/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setCode(data.code);
      setLanguage(data.language === 'plaintext' ? 'javascript' : data.language);
      setFileName(data.fileName);
      toast.success(`Loaded ${data.fileName}`);
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to upload code file');
    }
  };

  const handleResetEditor = () => {
    const meta = SUPPORTED_LANGUAGES.find((l) => l.id === language);
    setCode(meta?.sample || '');
    setStructuredReview(null);
    setShowDiff(false);
    toast.success('Editor reset');
  };

  const runCodeAction = async (actionId, customPrompt = '') => {
    if (!code.trim()) {
      toast.error('Please enter or upload code in the editor first.');
      return;
    }

    setProcessing(true);
    try {
      const { data } = await api.post('/code/review', {
        conversationId: activeConvId,
        code,
        language,
        fileName,
        action: actionId,
        prompt: customPrompt,
      });

      setActiveConvId(data.conversationId);
      setMessages((prev) => [...prev, data.userMessage, data.assistantMessage]);
      if (data.structuredReview) {
        setStructuredReview(data.structuredReview);
      }
      if (actionId === 'chat') setFollowUp('');

      await refreshConversations();
      refreshMe();
      if (!conversationId && data.conversationId) {
        navigate(`/code/${data.conversationId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err.friendlyMessage || 'Code analysis failed');
    } finally {
      setProcessing(false);
    }
  };

  const buildExplanationText = (rev) => {
    if (!rev) return '';
    return [
      `# Code Review Report (${fileName})`,
      `\n## Overall Code Assessment\n${rev.overallAssessment || ''}`,
      `\n## Detected Bugs\n${(rev.detectedBugs || []).map((b) => `- ${b}`).join('\n') || 'None'}`,
      `\n## Error Explanation\n${rev.errorExplanation || ''}`,
      `\n## Why Problem Occurs\n${rev.whyItOccurs || ''}`,
      `\n## Suggested Solution\n${rev.suggestedSolution || ''}`,
      `\n## Time Complexity\n${rev.timeComplexity || ''}`,
      `\n## Space Complexity\n${rev.spaceComplexity || ''}`,
      `\n## Security Recommendations\n${(rev.securityRecommendations || []).map((s) => `- ${s}`).join('\n')}`,
      `\n## Test Cases\n${(rev.testCases || []).map((t) => `- ${t}`).join('\n')}`,
    ].join('\n');
  };

  const ext = SUPPORTED_LANGUAGES.find((l) => l.id === language)?.ext || 'txt';

  return (
    <div className="flex flex-col xl:flex-row h-full bg-slate-50 dark:bg-[#0B0D12]">
      {/* Left: Working Monaco Editor + Action Toolbar */}
      <section className="xl:w-1/2 flex flex-col border-b xl:border-b-0 xl:border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] min-h-[430px] xl:h-full">
        {/* Editor Toolbar */}
        <div className="p-3 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-emerald-500" />
            <select
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <span className="text-xs font-mono text-slate-400 hidden sm:inline">{fileName}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".c,.cpp,.cc,.h,.hpp,.java,.py,.js,.jsx,.ts,.tsx,.html,.css,.sql,.php,.go,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 transition"
              title="Upload code file"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>

            <button
              type="button"
              onClick={() => setEditorTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition"
              title="Switch editor theme"
              aria-label="Switch editor theme"
            >
              {editorTheme === 'vs-dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => copyText(code, 'Editor code copied')}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition"
              title="Copy code"
              aria-label="Copy code"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => downloadTextFile(fileName || `code.${ext}`, code)}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition"
              title="Download code"
              aria-label="Download code"
            >
              <Download className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleResetEditor}
              className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-rose-500/10 text-slate-600 dark:text-slate-300 hover:text-rose-500 transition"
              title="Reset editor"
              aria-label="Reset editor"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Monaco Code Editor or Original vs Optimized Diff */}
        <div className="flex-1 min-h-[280px]">
          {showDiff && structuredReview?.optimizedCode ? (
            <DiffEditor
              height="100%"
              language={language}
              theme={editorTheme}
              original={code}
              modified={structuredReview.optimizedCode}
              options={{
                readOnly: true,
                minimap: { enabled: false },
                fontSize: 13,
                renderSideBySide: true,
              }}
            />
          ) : (
            <Editor
              height="100%"
              language={language}
              theme={editorTheme}
              value={code}
              onChange={(val) => setCode(val ?? '')}
              options={{
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 2,
              }}
            />
          )}
        </div>

        {/* Review Action Buttons */}
        <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D12] flex flex-wrap gap-2 shrink-0">
          {REVIEW_ACTIONS.map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                disabled={processing}
                onClick={() => runCodeAction(act.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 hover:text-emerald-600 dark:hover:text-emerald-400 transition disabled:opacity-50"
              >
                <Icon className="w-3.5 h-3.5 text-emerald-500" />
                <span>{act.label}</span>
              </button>
            );
          })}

          {structuredReview?.optimizedCode && (
            <button
              type="button"
              onClick={() => setShowDiff((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                showDiff
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>{showDiff ? 'Exit Diff View' : 'Compare Original vs Optimized'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Right: Organized Code Review Output & Follow-Up Chat */}
      <section className="xl:w-1/2 flex flex-col h-full min-h-[420px]">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {structuredReview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Structured Code Review Report
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(buildExplanationText(structuredReview), 'Explanation copied')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 hover:border-violet-500/40"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Explanation</span>
                  </button>
                  {structuredReview.optimizedCode && (
                    <button
                      type="button"
                      onClick={() => downloadTextFile(`optimized-${fileName}`, structuredReview.optimizedCode)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Optimized</span>
                    </button>
                  )}
                </div>
              </div>

              <CollapsibleSection title="Overall Code Assessment">
                <p className="leading-relaxed">{structuredReview.overallAssessment}</p>
              </CollapsibleSection>

              <CollapsibleSection
                title="Detected Bugs & Issues"
                badge={`${structuredReview.detectedBugs?.length || 0} found`}
              >
                {structuredReview.detectedBugs?.length ? (
                  <ul className="list-disc pl-5 space-y-1">
                    {structuredReview.detectedBugs.map((bug, i) => (
                      <li key={i}>{bug}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-emerald-500">No bugs detected.</p>
                )}
              </CollapsibleSection>

              <CollapsibleSection title="Error Explanation & Why Problem Occurs" defaultOpen={false}>
                <div className="space-y-2">
                  <p>
                    <strong className="text-slate-900 dark:text-white">Explanation: </strong>
                    {structuredReview.errorExplanation}
                  </p>
                  <p>
                    <strong className="text-slate-900 dark:text-white">Root Cause: </strong>
                    {structuredReview.whyItOccurs}
                  </p>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Suggested Solution & Clean Practices">
                <p className="whitespace-pre-wrap leading-relaxed">{structuredReview.suggestedSolution}</p>
              </CollapsibleSection>

              {structuredReview.optimizedCode && (
                <CollapsibleSection title="Optimized Code">
                  <div className="flex items-center justify-end gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => copyText(structuredReview.optimizedCode, 'Optimized code copied')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15"
                    >
                      <Copy className="w-3 h-3" />
                      Copy Code
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCode(structuredReview.optimizedCode);
                        toast.success('Applied optimized code to editor');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-violet-600 text-white hover:bg-violet-500"
                    >
                      Apply to Editor
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-[#0d1117] text-slate-100 text-xs font-mono overflow-x-auto">
                    <code>{structuredReview.optimizedCode}</code>
                  </pre>
                </CollapsibleSection>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CollapsibleSection title="Time Complexity">
                  <p>{structuredReview.timeComplexity}</p>
                </CollapsibleSection>
                <CollapsibleSection title="Space Complexity">
                  <p>{structuredReview.spaceComplexity}</p>
                </CollapsibleSection>
              </div>

              <CollapsibleSection title="Security Recommendations & Edge Cases" defaultOpen={false}>
                <div className="space-y-3">
                  <div>
                    <p className="font-semibold text-xs uppercase text-slate-400 mb-1">Security</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {(structuredReview.securityRecommendations || []).map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-xs uppercase text-slate-400 mb-1">Edge Cases</p>
                    <ul className="list-disc pl-5 space-y-1">
                      {(structuredReview.edgeCases || []).map((e, i) => (
                        <li key={i}>{e}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </CollapsibleSection>

              <CollapsibleSection title="Generated Test Cases" defaultOpen={false}>
                <ul className="list-disc pl-5 space-y-1 font-mono text-xs">
                  {(structuredReview.testCases || []).map((tc, i) => (
                    <li key={i}>{tc}</li>
                  ))}
                </ul>
              </CollapsibleSection>
            </div>
          )}

          {/* Conversation History for follow-ups ("Can you optimize it?", "Explain the optimized version") */}
          {messages.length > 0 && (
            <div className="space-y-4 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Review Thread & Follow-ups
              </p>
              {messages.map((msg, idx) => (
                <ChatMessageBubble key={msg._id || idx} message={msg} />
              ))}
            </div>
          )}

          {!structuredReview && messages.length === 0 && !processing && (
            <div className="py-16 text-center max-w-md mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto mb-4">
                <Code2 className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                AI Code Review & Optimization
              </h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Edit or upload your code in the Monaco Editor, choose an action below the editor, and ask follow-up questions with persistent memory.
              </p>
            </div>
          )}

          {processing && (
            <div className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#171D29] border border-emerald-500/30 text-sm text-slate-700 dark:text-slate-200">
              <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
              <span>Analyzing code statically with Nexore...</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Follow-up Question Composer */}
        <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!followUp.trim()) return;
              runCodeAction('chat', followUp.trim());
            }}
            className="flex items-center gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/15 focus-within:border-emerald-500"
          >
            <input
              type="text"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              disabled={processing}
              placeholder='Ask follow-up (e.g., "Can you optimize it?", "Explain the optimized version")...'
              className="flex-1 bg-transparent px-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={processing || !followUp.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-500 transition disabled:opacity-40"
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
