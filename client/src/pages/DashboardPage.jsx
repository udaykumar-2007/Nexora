import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Code2,
  FileText,
  Languages,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useChat } from '../context/ChatContext.jsx';

const FEATURE_CARDS = [
  {
    title: 'Analyze Documents',
    description:
      'Upload PDF, DOCX, or TXT files. Summarize, extract dates & entities, generate Q&A, compare two documents, and ask grounded follow-up questions.',
    icon: FileText,
    to: '/documents',
    accent: 'from-violet-500/20 to-indigo-500/10 border-violet-500/30 hover:border-violet-500/60',
    iconBg: 'bg-violet-500/15 text-violet-500',
    badge: 'PDF · DOCX · TXT',
  },
  {
    title: 'Translate & Simplify',
    description:
      'Translate text or full documents across 13+ languages, rewrite in Simple English, and run voice-to-voice pipelines with Nexore.',
    icon: Languages,
    to: '/language',
    accent: 'from-cyan-500/20 to-teal-500/10 border-cyan-500/30 hover:border-cyan-500/60',
    iconBg: 'bg-cyan-500/15 text-cyan-500',
    badge: 'Nexore',
  },
  {
    title: 'Review & Optimize Code',
    description:
      'Interactive Monaco code editor with bug detection, security auditing, Big-O complexity analysis, test generation, and side-by-side optimization.',
    icon: Code2,
    to: '/code',
    accent: 'from-emerald-500/20 to-cyan-500/10 border-emerald-500/30 hover:border-emerald-500/60',
    iconBg: 'bg-emerald-500/15 text-emerald-500',
    badge: 'Monaco · 11+ Languages',
  },
];

const MODULE_ROUTES = {
  general: '/chat',
  document: '/documents',
  language: '/language',
  code: '/code',
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, usage, refreshMe } = useAuth();
  const { conversations } = useChat();
  const [quickPrompt, setQuickPrompt] = useState('');

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const handleQuickPromptSubmit = (e) => {
    e.preventDefault();
    const text = quickPrompt.trim();
    if (!text) return;
    navigate('/chat', { state: { initialPrompt: text } });
  };

  const recentConversations = conversations.slice(0, 6);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-8">
      {/* Hero / Welcome + Prominent Prompt Input */}
      <section className="relative rounded-3xl p-6 sm:p-8 bg-white dark:bg-[#121722] border border-slate-200 dark:border-white/10 shadow-sm overflow-hidden">
        <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full bg-violet-600/15 blur-3xl pointer-events-none" />
        <div className="absolute -left-24 -bottom-24 w-72 h-72 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-xs font-medium text-violet-600 dark:text-violet-300 mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Nexora AI Workspace · Persistent Memory Enabled</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {greeting}, {user?.name?.split(' ')[0] || 'there'}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            Analyze complex documents, translate and speak across languages, or audit code in an
            intelligent workspace that remembers your context across sessions.
          </p>

          <form onSubmit={handleQuickPromptSubmit} className="mt-6">
            <div className="flex items-center gap-2 p-2 rounded-2xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/15 focus-within:border-violet-500 transition shadow-sm">
              <MessageSquare className="w-5 h-5 text-violet-500 ml-2.5 shrink-0" />
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Ask Nexora AI anything or start a contextual conversation..."
                className="flex-1 bg-transparent py-2 px-2 text-sm sm:text-base text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickPrompt.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 transition disabled:opacity-40"
              >
                <span>Ask AI</span>
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Quick Actions */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Quick actions:</span>
            <button
              type="button"
              onClick={() => navigate('/documents')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/5 hover:bg-violet-500/15 text-slate-700 dark:text-slate-300 transition"
            >
              <Upload className="w-3.5 h-3.5 text-violet-500" />
              Upload PDF / DOCX
            </button>
            <button
              type="button"
              onClick={() => navigate('/language')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/5 hover:bg-cyan-500/15 text-slate-700 dark:text-slate-300 transition"
            >
              <Mic className="w-3.5 h-3.5 text-cyan-500" />
              Voice Translate
            </button>
            <button
              type="button"
              onClick={() => navigate('/code')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/5 hover:bg-emerald-500/15 text-slate-700 dark:text-slate-300 transition"
            >
              <Zap className="w-3.5 h-3.5 text-emerald-500" />
              Audit Code
            </button>
          </div>
        </div>
      </section>

      {/* Three Core AI Modules */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">AI Workspaces</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Powered by Nexore</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.to}
                type="button"
                onClick={() => navigate(card.to)}
                className={`group text-left p-6 rounded-2xl bg-gradient-to-br ${card.accent} bg-white dark:bg-[#171D29] border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg flex flex-col justify-between`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      {card.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{card.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {card.description}
                  </p>
                </div>

                <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-violet-600 dark:text-cyan-400 group-hover:gap-2.5 transition-all">
                  <span>Open Workspace</span>
                  <ArrowRight className="w-4 h-4" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Usage Stats + Recent Conversations */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Usage Statistics */}
        <div className="rounded-2xl p-6 bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Workspace Activity</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#121722] border border-slate-200/60 dark:border-white/5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Conversations</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {usage?.totalConversations ?? conversations.length}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#121722] border border-slate-200/60 dark:border-white/5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Saved Messages</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {usage?.totalMessages ?? 0}
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1 text-xs">
            {[
              { label: 'AI Chat Threads', value: usage?.byModule?.general ?? 0, color: 'bg-indigo-500' },
              { label: 'Document Analyses', value: usage?.byModule?.document ?? 0, color: 'bg-violet-500' },
              { label: 'Language Sessions', value: usage?.byModule?.language ?? 0, color: 'bg-cyan-500' },
              { label: 'Code Reviews', value: usage?.byModule?.code ?? 0, color: 'bg-emerald-500' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-1">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className={`w-2 h-2 rounded-full ${row.color}`} />
                  {row.label}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">{row.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="lg:col-span-2 rounded-2xl p-6 bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Recent Conversations</h2>
            <button
              type="button"
              onClick={() => navigate('/chat')}
              className="text-xs font-semibold text-violet-600 dark:text-cyan-400 hover:underline"
            >
              Start New Chat
            </button>
          </div>

          {recentConversations.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No conversations yet. Ask a question above or launch one of the AI modules.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {recentConversations.map((conv) => (
                <button
                  key={conv._id}
                  type="button"
                  onClick={() => navigate(`${MODULE_ROUTES[conv.moduleType] || '/chat'}/${conv._id}`)}
                  className="text-left p-3.5 rounded-xl bg-slate-50 dark:bg-[#121722] border border-slate-200/70 dark:border-white/5 hover:border-violet-500/40 transition"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-violet-500/15 text-violet-600 dark:text-violet-300">
                      {conv.moduleType}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(conv.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {conv.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {conv.messageCount || 0} messages
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
