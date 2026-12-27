import { useCallback, useEffect, useState } from 'react';
import {
  apiLogin,
  apiLogout,
  apiRegister,
  apiResetPassword,
  apiSetupOwner,
  probeServerAuth,
  type AuthUser,
} from '../api/client';

export type AppMode = 'checking' | 'local' | 'server';

export interface PendingRecoveryCode {
  code: string;
  reason: 'setup' | 'register' | 'reset';
}

function clearInviteQueryParam(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite');
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', next);
    }
  } catch {
    // Игнорируем в средах без History API
  }
}

export function useAuth() {
  const [mode, setMode] = useState<AppMode>('checking');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pendingRecoveryCode, setPendingRecoveryCode] = useState<PendingRecoveryCode | null>(null);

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
    clearInviteQueryParam();
    setNeedsSetup(false);
    setUser(res.user);
    if (res.recoveryCode) {
      setPendingRecoveryCode({ code: res.recoveryCode, reason: 'setup' });
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await apiLogin(username, password);
    clearInviteQueryParam();
    setUser(res.user);
  }, []);

  const register = useCallback(async (username: string, password: string, inviteCode: string) => {
    const res = await apiRegister(username, password, inviteCode);
    clearInviteQueryParam();
    setUser(res.user);
    if (res.recoveryCode) {
      setPendingRecoveryCode({ code: res.recoveryCode, reason: 'register' });
    }
  }, []);

  const resetPassword = useCallback(
    async (username: string, recoveryCode: string, newPassword: string) => {
      const res = await apiResetPassword(username, recoveryCode, newPassword);
      clearInviteQueryParam();
      setUser(res.user);
      if (res.recoveryCode) {
        setPendingRecoveryCode({ code: res.recoveryCode, reason: 'reset' });
      }
    },
    [],
  );

  const dismissRecoveryCode = useCallback(() => {
    setPendingRecoveryCode(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setPendingRecoveryCode(null);
      setUser(null);
    }
  }, []);

  return {
    mode,
    needsSetup,
    user,
    pendingRecoveryCode,
    setupOwner,
    login,
    register,
    resetPassword,
    dismissRecoveryCode,
    logout,
    refreshStatus,
  };
}
