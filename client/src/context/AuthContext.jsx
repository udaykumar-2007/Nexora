import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useTheme } from './ThemeContext.jsx';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const { setTheme } = useTheme();
  const [user, setUser] = useState(null);
  const [usage, setUsage] = useState(null);
  const [integrations, setIntegrations] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/me');
      setUser(data.user);
      setUsage(data.usage);
      setIntegrations(data.integrations);
      if (data.user?.preferences?.theme) {
        setTheme(data.user.preferences.theme);
      }
      return data.user;
    } catch {
      setUser(null);
      setUsage(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [setTheme]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (credentials) => {
    const { data } = await api.post('/auth/login', credentials);
    setUser(data.user);
    await refreshMe();
    return data;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    return data;
  };

  const verifyOtp = async ({ email, otp }) => {
    const { data } = await api.post('/auth/verify-otp', { email, otp });
    setUser(data.user);
    await refreshMe();
    return data;
  };

  const resendOtp = async (email) => {
    const { data } = await api.post('/auth/resend-otp', { email });
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      setUsage(null);
    }
  };

  const updateProfile = async (payload) => {
    const { data } = await api.put('/auth/profile', payload);
    setUser(data.user);
    if (data.user?.preferences?.theme) {
      setTheme(data.user.preferences.theme);
    }
    return data;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        usage,
        setUsage,
        integrations,
        loading,
        refreshMe,
        login,
        register,
        verifyOtp,
        resendOtp,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
