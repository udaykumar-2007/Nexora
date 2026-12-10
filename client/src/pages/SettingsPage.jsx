import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogOut,
  Moon,
  Save,
  Settings,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useChat } from '../context/ChatContext.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';

export default function SettingsPage() {
  const navigate = useNavigate();
  const { user, updateProfile, logout, refreshMe } = useAuth();
  const { theme, setTheme } = useTheme();
  const { clearAllHistory } = useChat();

  const [name, setName] = useState(user?.name || '');
  const [defaultTargetLang, setDefaultTargetLang] = useState(
    user?.preferences?.defaultTargetLang || 'Spanish'
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [clearHistoryModal, setClearHistoryModal] = useState(false);
  const [deleteAccountModal, setDeleteAccountModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        name: name.trim(),
        preferences: {
          theme,
          defaultTargetLang,
        },
      });
      toast.success('Profile and workspace preferences saved');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to save preferences');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleThemeSwitch = async (nextTheme) => {
    setTheme(nextTheme);
    try {
      await updateProfile({ preferences: { theme: nextTheme } });
    } catch {
      // Theme applied locally
    }
  };

  const handleClearAllHistory = async () => {
    try {
      await clearAllHistory();
      await refreshMe();
      setClearHistoryModal(false);
      toast.success('All conversations cleared');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Failed to clear conversations');
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      toast.error('Please enter your password to confirm.');
      return;
    }
    setDeletingAccount(true);
    try {
      await api.delete('/auth/account', { data: { password: deletePassword } });
      await logout();
      toast.success('Account permanently deleted');
      navigate('/register');
    } catch (err) {
      toast.error(err.friendlyMessage || 'Could not delete account');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-violet-500" />
            Settings & Profile
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage your account, appearance, language defaults, and conversation history.
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/login');
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-500 transition"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>

      {/* Profile & Preferences */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl p-6 bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 space-y-5"
      >
        <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <User className="w-5 h-5 text-violet-500" />
          <span>Profile & Preferences</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Verified Email
            </label>
            <input
              type="email"
              value={user?.email || ''}
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-[#121722] border border-slate-200 dark:border-white/10 text-slate-500 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Default Target Language
            </label>
            <input
              type="text"
              value={defaultTargetLang}
              onChange={(e) => setDefaultTargetLang(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Theme:</span>
            <button
              type="button"
              onClick={() => handleThemeSwitch('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                theme === 'dark'
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-slate-100 dark:bg-[#0B0D12] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => handleThemeSwitch('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                theme === 'light'
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-slate-100 dark:bg-[#0B0D12] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 transition disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{savingProfile ? 'Saving...' : 'Save Preferences'}</span>
        </button>
      </form>

      {/* Danger Zone: History & Account Deletion */}
      <div className="rounded-2xl p-6 bg-white dark:bg-[#171D29] border border-rose-500/25 space-y-4">
        <h2 className="text-base font-semibold text-rose-600 dark:text-rose-400">
          Data & Account Management
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/10">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              Clear All Conversation History
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Permanently deletes all your chats, document sessions, language history, and code reviews.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setClearHistoryModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All History</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">Delete Account</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Permanently delete your Nexora AI account and every associated record.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteAccountModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Account</span>
          </button>
        </div>
      </div>

      <ConfirmModal
        open={clearHistoryModal}
        title="Clear All Conversation History"
        description="This will permanently delete every saved conversation and message across Chat, Document AI, Language AI, and Code Review. Continue?"
        confirmLabel="Clear Everything"
        onConfirm={handleClearAllHistory}
        onCancel={() => setClearHistoryModal(false)}
      />

      {deleteAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#171D29] border border-rose-500/30 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Confirm Account Deletion
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Enter your current password to permanently delete your account and all data.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter password to confirm"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-rose-500"
            />
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteAccountModal(false);
                  setDeletePassword('');
                }}
                className="px-4 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={handleDeleteAccount}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
