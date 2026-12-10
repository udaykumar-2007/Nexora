import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from './AuthContext.jsx';

const ChatContext = createContext(null);

export const ChatProvider = ({ children }) => {
  const { user, setUsage, refreshMe } = useAuth();
  const userId = user?.id || user?._id || null;
  const [conversations, setConversations] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [conversationsError, setConversationsError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [lastDeletedId, setLastDeletedId] = useState(null);

  const refreshConversations = useCallback(
    async (search = searchQuery, moduleType = '') => {
      if (!userId) {
        setConversations([]);
        setConversationsError(null);
        return [];
      }
      setLoadingConversations(true);
      setConversationsError(null);
      try {
        const params = {};
        if (search?.trim()) params.search = search.trim();
        if (moduleType) params.moduleType = moduleType;
        const { data } = await api.get('/chat/conversations', { params });
        setConversations(data.conversations || []);
        return data.conversations || [];
      } catch (err) {
        setConversationsError(err.friendlyMessage || 'Could not load conversations.');
        return [];
      } finally {
        setLoadingConversations(false);
      }
    },
    [userId, searchQuery]
  );

  useEffect(() => {
    if (userId) {
      refreshConversations(searchQuery);
    } else {
      setConversations([]);
    }
  }, [userId, searchQuery, refreshConversations]);

  const createConversation = async (moduleType = 'general', title = 'New Conversation') => {
    const { data } = await api.post('/chat/conversations', { moduleType, title });
    await refreshConversations();
    return data.conversation;
  };

  const renameConversation = async (id, title) => {
    const { data } = await api.patch(`/chat/conversations/${id}`, { title });
    setConversations((prev) => prev.map((c) => (c._id === id ? { ...c, title: data.conversation.title } : c)));
    return data.conversation;
  };

  const deleteConversation = async (id) => {
    const { data } = await api.delete(`/chat/conversations/${id}`);
    setConversations((prev) => prev.filter((c) => c._id !== id));
    setLastDeletedId(id);
    if (data?.usage) {
      setUsage(data.usage);
    } else {
      await refreshMe();
    }
  };

  const clearAllHistory = async () => {
    const { data } = await api.delete('/chat/history');
    setConversations([]);
    if (data?.usage) {
      setUsage(data.usage);
    } else {
      await refreshMe();
    }
  };

  return (
    <ChatContext.Provider
      value={{
        conversations,
        loadingConversations,
        conversationsError,
        searchQuery,
        setSearchQuery,
        lastDeletedId,
        refreshConversations,
        createConversation,
        renameConversation,
        deleteConversation,
        clearAllHistory,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within ChatProvider');
  return ctx;
};
