import { useCallback, useEffect, useState } from 'react';
import {
  apiLogin,
  apiLogout,
  apiRegister,
  apiSetupOwner,
  probeServerAuth,
  type AuthUser,
} from '../api/client';

export type AppMode = 'checking' | 'local' | 'server';

export function useAuth() {
  const [mode, setMode] = useState<AppMode>('checking');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const refreshStatus = useCallback(async () => {
    const status = await probeServerAuth();
    if (!status) {
      setMode('local');
      setNeedsSetup(false);
      setUser(null);
      return;
    }
    setMode('server');
    setNeedsSetup(status.needsSetup);
    setUser(status.user);
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const setupOwner = useCallback(async (username: string, password: string) => {
    const res = await apiSetupOwner(username, password);
    setNeedsSetup(false);
    setUser(res.user);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await apiLogin(username, password);
    setUser(res.user);
  }, []);

  const register = useCallback(async (username: string, password: string, inviteCode: string) => {
    const res = await apiRegister(username, password, inviteCode);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
    }
  }, []);

  return {
    mode,
    needsSetup,
    user,
    setupOwner,
    login,
    register,
    logout,
    refreshStatus,
  };
}
