import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  Code2,
  FileText,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/chat', label: 'AI Chat', icon: MessageSquare },
  { to: '/documents', label: 'Document AI', icon: FileText },
  { to: '/language', label: 'Language AI', icon: Languages },
  { to: '/code', label: 'Code Review', icon: Code2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MODULE_ROUTE_MAP = {
  general: '/chat',
  document: '/documents',
  language: '/language',
  code: '/code',
};

const MODULE_ICON_MAP = {
  general: MessageSquare,
  document: FileText,
  language: Languages,
  code: Code2,
};

const formatActivityTime = (dateValue) => {
  if (!dateValue) return '';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString();
};

export default function AppLayout() {
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const { user, integrations, logout, updateProfile } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    conversations,
    loadingConversations,
    conversationsError,
    searchQuery,
    setSearchQuery,
    refreshConversations,
    renameConversation,
    deleteConversation,
  } = useChat();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleToggleTheme = async () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    try {
      await updateProfile({ preferences: { theme: nextTheme } });
    } catch {
      // Theme still switched locally
    }
  };

  const handleNewChat = () => {
    setMobileMenuOpen(false);
    navigate('/chat');
  };

  const handleOpenConversation = (conv) => {
    const baseRoute = MODULE_ROUTE_MAP[conv.moduleType] || '/chat';
    setMobileMenuOpen(false);
    navigate(`${baseRoute}/${conv._id}`);
  };

  const handleStartRename = (e, conv) => {
    e.stopPropagation();
    setEditingId(conv._id);
    setEditingTitle(conv.title);
  };

  const handleSaveRename = async (e, id) => {
    e?.stopPropagation();
    const clean = editingTitle.trim();
    if (!clean) {
      setEditingId(null);
      return;
    }
    try {
      await renameConversation(id, clean);
      toast.success('Conversation renamed');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to rename conversation');
    } finally {
      setEditingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteConversation(deleteTarget._id);
      toast.success('Conversation deleted');
      if (conversationId === deleteTarget._id) {
        const baseRoute = MODULE_ROUTE_MAP[deleteTarget.moduleType] || '/chat';
        navigate(baseRoute);
      }
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to delete conversation');
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Logged out');
    navigate('/login');
  };

  const SERVICE_DISPLAY_NAMES = {
    groq: 'Nexore',
    assemblyai: 'Nexore STT',
    murf: 'Nexore TTS',
  };
  const missingServices = integrations
    ? ['groq', 'assemblyai', 'murf']
        .filter((k) => !integrations[k])
        .map((k) => SERVICE_DISPLAY_NAMES[k])
    : [];

  const renderSidebarContent = (isMobile = false) => {
    const collapsed = !isMobile && sidebarCollapsed;

    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#121722] border-r border-slate-200 dark:border-white/10 select-none">
        {/* Top Brand + Collapse */}
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-200 dark:border-white/10 shrink-0">
          <Link
            to="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-glow shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            {!collapsed && (
              <div className="truncate">
                <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                  Nexora
                </span>
                <span className="ml-1 text-xs font-semibold px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300">
                  AI
                </span>
              </div>
            )}
          </Link>

          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition"
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* New Chat Button */}
        <div className="p-3 shrink-0">
          <button
            type="button"
            onClick={handleNewChat}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-medium text-sm bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-sm transition ${
              collapsed ? 'px-0' : ''
            }`}
            title="New Chat"
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!collapsed && <span>New Chat</span>}
          </button>
        </div>

        {/* Main Navigation */}
        <nav className="px-3 space-y-1 shrink-0">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/20'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Recent Conversations */}
        {!collapsed && (
          <div className="mt-5 flex-1 min-h-0 flex flex-col px-3">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Recent Conversations
              </span>
              <span className="text-[11px] text-slate-400">{conversations.length}</span>
            </div>

            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search history..."
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-violet-500/50"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 pr-1 pb-2">
              {loadingConversations && conversations.length === 0 ? (
                <div className="space-y-2 py-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-8 rounded-lg bg-slate-100 dark:bg-white/5 animate-pulse" />
                  ))}
                </div>
              ) : conversationsError && conversations.length === 0 ? (
                <div className="px-2 py-4 text-center space-y-2">
                  <p className="text-xs text-rose-500">{conversationsError}</p>
                  <button
                    type="button"
                    onClick={() => refreshConversations()}
                    className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    Retry
                  </button>
                </div>
              ) : conversations.length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500 px-2 py-4 text-center">
                  {searchQuery ? 'No matching conversations' : 'No saved conversations yet'}
                </p>
              ) : (
                conversations.map((conv) => {
                  const ModIcon = MODULE_ICON_MAP[conv.moduleType] || MessageSquare;
                  const isActive = conversationId === conv._id;
                  const isEditing = editingId === conv._id;

                  return (
                    <div
                      key={conv._id}
                      onClick={() => !isEditing && handleOpenConversation(conv)}
                      className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs cursor-pointer transition ${
                        isActive
                          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-200 border border-violet-500/25'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                      }`}
                    >
                      <ModIcon className="w-3.5 h-3.5 shrink-0 opacity-75" />

                      {isEditing ? (
                        <div className="flex-1 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(e, conv._id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="w-full px-1.5 py-0.5 rounded bg-white dark:bg-[#0B0D12] border border-violet-500 text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={(e) => handleSaveRename(e, conv._id)}
                            className="p-1 text-emerald-500 hover:bg-emerald-500/10 rounded"
                            aria-label="Save title"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex-1 min-w-0">
                            <p className="truncate font-medium">{conv.title}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                              {formatActivityTime(conv.updatedAt || conv.createdAt)}
                            </p>
                          </div>
                          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handleStartRename(e, conv)}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                              title="Rename conversation"
                              aria-label="Rename conversation"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTarget(conv);
                              }}
                              className="p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-500"
                              title="Delete conversation"
                              aria-label="Delete conversation"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {collapsed && <div className="flex-1" />}

        {/* Bottom User Profile & Quick Controls */}
        <div className="p-3 border-t border-slate-200 dark:border-white/10 space-y-2 shrink-0">
          {!collapsed && missingServices.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full text-left px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-600 dark:text-amber-300 hover:bg-amber-500/15 transition"
            >
              Setup needed: {missingServices.join(', ')} API key
            </button>
          )}

          <div className={`flex items-center gap-2 ${collapsed ? 'flex-col' : 'justify-between'}`}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate('/settings');
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5 transition text-left"
              title="Profile & Settings"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500/25 to-cyan-500/25 border border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-300 shrink-0">
                <User className="w-4 h-4" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user?.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user?.email}
                  </p>
                </div>
              )}
            </button>

            <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white transition"
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-screen w-full flex overflow-hidden bg-slate-50 dark:bg-[#0B0D12]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-72'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="md:hidden h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#121722] shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link to="/dashboard" className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Sparkles className="w-4 h-4 text-violet-500" />
            <span>Nexora AI</span>
          </Link>

          <button
            type="button"
            onClick={handleToggleTheme}
            className="p-2 -mr-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto">
          <Outlet />
        </main>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Conversation"
        description={`Are you sure you want to permanently delete "${deleteTarget?.title || 'this conversation'}" and all its messages? This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
