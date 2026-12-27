import type { TrackerState } from '../types/tracker';

export interface AuthUser {
  id: number;
  username: string;
  isAdmin: boolean;
  createdAt: string;
}

export interface AuthStatusResponse {
  mode: 'server';
  needsSetup: boolean;
  user: AuthUser | null;
}

export interface InviteRecord {
  code: string;
  note: string;
  maxUses: number;
  usesCount: number;
  createdAt: string;
  expiresAt: string | null;
  revoked: boolean;
}

export interface AdminUserRecord {
  id: number;
  username: string;
  isAdmin: boolean;
  createdAt: string;
  lastSyncAt: string | null;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const body = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof body.detail === 'string'
        ? body.detail
        : `Ошибка сервера (HTTP ${res.status})`;
    throw new ApiError(res.status, detail);
  }

  return body as T;
}

/**
 * Проверяет доступность серверного API. Возвращает null, если приложение работает как статика без бэкенда.
 */
export async function probeServerAuth(): Promise<AuthStatusResponse | null> {
  try {
    const res = await fetch('./api/auth/status', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return null;
    const data = (await res.json()) as Partial<AuthStatusResponse>;
    if (data.mode !== 'server') return null;
    return {
      mode: 'server',
      needsSetup: Boolean(data.needsSetup),
      user: data.user ?? null,
    };
  } catch {
    return null;
  }
}

export interface AuthWithRecoveryResponse {
  user: AuthUser;
  recoveryCode: string;
}

export interface RecoveryCodeResponse {
  recoveryCode: string | null;
  decryptable: boolean;
}

export function apiSetupOwner(username: string, password: string): Promise<AuthWithRecoveryResponse> {
  return apiRequest('./api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function apiLogin(username: string, password: string): Promise<{ user: AuthUser }> {
  return apiRequest('./api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function apiRegister(
  username: string,
  password: string,
  inviteCode: string,
): Promise<AuthWithRecoveryResponse> {
  return apiRequest('./api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, inviteCode }),
  });
}

export function apiLogout(): Promise<{ ok: boolean }> {
  return apiRequest('./api/auth/logout', { method: 'POST' });
}

export function apiChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return apiRequest('./api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function apiGetRecoveryCode(): Promise<RecoveryCodeResponse> {
  return apiRequest('./api/auth/recovery-code');
}

export function apiRegenerateRecoveryCode(): Promise<RecoveryCodeResponse> {
  return apiRequest('./api/auth/recovery-code/regenerate', {
    method: 'POST',
  });
}

export function apiResetPassword(
  username: string,
  recoveryCode: string,
  newPassword: string,
): Promise<AuthWithRecoveryResponse> {
  return apiRequest('./api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ username, recoveryCode, newPassword }),
  });
}

export function apiFetchState(): Promise<{ state: TrackerState | null; updatedAt: string | null }> {
  return apiRequest('./api/state');
}

export function apiSaveState(state: TrackerState): Promise<{ ok: boolean; updatedAt: string }> {
  return apiRequest('./api/state', {
    method: 'PUT',
    body: JSON.stringify({ state }),
  });
}

export function apiListInvites(): Promise<{ invites: InviteRecord[] }> {
  return apiRequest('./api/admin/invites');
}

export function apiCreateInvite(payload: {
  maxUses: number;
  expiresInDays: number | null;
  note: string;
}): Promise<{ invite: InviteRecord }> {
  return apiRequest('./api/admin/invites', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function apiRevokeInvite(code: string): Promise<{ ok: boolean }> {
  return apiRequest(`./api/admin/invites/${encodeURIComponent(code)}`, { method: 'DELETE' });
}

export function apiListUsers(): Promise<{ users: AdminUserRecord[] }> {
  return apiRequest('./api/admin/users');
}

export function apiDeleteUser(userId: number): Promise<{ ok: boolean }> {
  return apiRequest(`./api/admin/users/${userId}`, { method: 'DELETE' });
}
