import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types/index';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<User>;
  logout: () => Promise<void>;
  hasRole: (roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Fast hydration from cached session to reduce visual delay while getMe verifies in background
  const [user, setUser] = useState<User | null>(() => {
    try {
      const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
      const cached = localStorage.getItem('logibill_user');
      if (token && cached) {
        return JSON.parse(cached);
      }
      return null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
      const cached = localStorage.getItem('logibill_user');
      return Boolean(token && !cached);
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('logibill_token');
      sessionStorage.removeItem('logibill_token');
      localStorage.removeItem('logibill_user');
      setUser(null);
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    const initAuth = async () => {
      try {
        const token = localStorage.getItem('logibill_token') || sessionStorage.getItem('logibill_token');
        if (token) {
          const res = await api.getMe();
          setUser(res.user);
          localStorage.setItem('logibill_user', JSON.stringify(res.user));
        } else {
          setUser(null);
          localStorage.removeItem('logibill_user');
        }
      } catch {
        // Fall back to clean unauthenticated state on token expiration or invalidity
        localStorage.removeItem('logibill_token');
        sessionStorage.removeItem('logibill_token');
        localStorage.removeItem('logibill_user');
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    initAuth();
  }, []);

  const login = async (email: string, pass: string): Promise<User> => {
    const res = await api.login(email, pass);
    localStorage.setItem('logibill_token', res.token);
    localStorage.setItem('logibill_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const logout = async (): Promise<void> => {
    try {
      await api.logout();
    } catch (err) {
      console.warn('Backend logout notification skipped or unreachable, proceeding with client cleanup:', err);
    } finally {
      localStorage.removeItem('logibill_token');
      sessionStorage.removeItem('logibill_token');
      localStorage.removeItem('logibill_user');
      setUser(null);
    }
  };

  const hasRole = (roles: UserRole[]): boolean => {
    if (!user) return false;
    if (user.role === 'ADMIN') return true;
    return roles.includes(user.role);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
