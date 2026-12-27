import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ApiError,
  apiChangePassword,
  apiCreateInvite,
  apiDeleteUser,
  apiGetRecoveryCode,
  apiListInvites,
  apiListUsers,
  apiRegenerateRecoveryCode,
  apiRevokeInvite,
  type AdminUserRecord,
  type AuthUser,
  type InviteRecord,
} from '../api/client';

interface AccountDialogProps {
  open: boolean;
  user: AuthUser;
  onLogout: () => Promise<void>;
  onClose: () => void;
}

function buildInviteUrl(code: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('invite', code);
  return url.toString();
}

export function AccountDialog({ open, user, onLogout, onClose }: AccountDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Резервный код восстановления
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [recoveryDecryptable, setRecoveryDecryptable] = useState(true);
  const [recoveryVisible, setRecoveryVisible] = useState(false);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);

  // Админ-панель: инвайты и пользователи
  const [invites, setInvites] = useState<InviteRecord[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [inviteNote, setInviteNote] = useState('');
  const [inviteMaxUses, setInviteMaxUses] = useState(1);
  const [inviteDays, setInviteDays] = useState(7);

  const loadRecoveryCode = useCallback(async () => {
    setRecoveryLoading(true);
    try {
      const res = await apiGetRecoveryCode();
      setRecoveryCode(res.recoveryCode);
      setRecoveryDecryptable(res.decryptable);
    } catch {
      setRecoveryCode(null);
    } finally {
      setRecoveryLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!user.isAdmin) return;
    try {
      const [invRes, usrRes] = await Promise.all([apiListInvites(), apiListUsers()]);
      setInvites(invRes.invites);
      setUsers(usrRes.users);
    } catch {
      // Игнорируем ошибку при закрытии
    }
  }, [user.isAdmin]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (open && !el.open) {
      setFeedback(null);
      setCurrentPassword('');
      setNewPassword('');
      setRecoveryVisible(false);
      setConfirmRegen(false);
      el.showModal();
      void loadRecoveryCode();
      void loadAdminData();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open, loadRecoveryCode, loadAdminData]);

  // Фоллбэк click-outside для браузеров без closedby="any"
  useEffect(() => {
    const el = dialogRef.current;
    if (!el || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) el.close();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ kind: 'err', text: 'Новый пароль должен быть не короче 6 символов.' });
      return;
    }
    try {
      await apiChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setFeedback({ kind: 'ok', text: 'Пароль обновлён, остальные сессии сброшены.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Ошибка смены пароля.',
      });
    }
  };

  const handleCopyRecoveryCode = async () => {
    if (!recoveryCode) return;
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setFeedback({ kind: 'ok', text: 'Резервный код скопирован в буфер.' });
    } catch {
      setFeedback({ kind: 'err', text: 'Не удалось скопировать резервный код.' });
    }
  };

  const handleRegenerateRecoveryCode = async () => {
    setFeedback(null);
    setRecoveryLoading(true);
    try {
      const res = await apiRegenerateRecoveryCode();
      setRecoveryCode(res.recoveryCode);
      setRecoveryDecryptable(res.decryptable);
      setRecoveryVisible(true);
      setConfirmRegen(false);
      setFeedback({
        kind: 'ok',
        text: 'Выпущен новый резервный код. Предыдущий код больше не действует.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Не удалось обновить резервный код.',
      });
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiCreateInvite({
        maxUses: inviteMaxUses,
        expiresInDays: inviteDays > 0 ? inviteDays : null,
        note: inviteNote,
      });
      setInviteNote('');
      setInvites((prev) => [res.invite, ...prev]);
      setFeedback({
        kind: 'ok',
        text: `Инвайт ${res.invite.code} создан — скопируйте ссылку или код ниже.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Не удалось создать инвайт.',
      });
    }
  };

  const handleCopyInviteLink = async (code: string) => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(code));
      setFeedback({ kind: 'ok', text: `Ссылка-приглашение для ${code} скопирована в буфер.` });
    } catch {
      setFeedback({ kind: 'err', text: 'Не удалось скопировать ссылку.' });
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setFeedback({ kind: 'ok', text: `Инвайт-код ${code} скопирован в буфер.` });
    } catch {
      setFeedback({ kind: 'err', text: 'Не удалось скопировать код.' });
    }
  };

  const handleRevokeInvite = async (code: string) => {
    try {
      await apiRevokeInvite(code);
      setInvites((prev) => prev.map((i) => (i.code === code ? { ...i, revoked: true } : i)));
    } catch {
      setFeedback({ kind: 'err', text: 'Не удалось отозвать инвайт.' });
    }
  };

  const handleDeleteUser = async (target: AdminUserRecord) => {
    try {
      await apiDeleteUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setFeedback({ kind: 'ok', text: `Пользователь ${target.username} удалён.` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiError ? err.message : 'Не удалось удалить пользователя.',
      });
    }
  };

  const handleLogoutClick = async () => {
    dialogRef.current?.close();
    await onLogout();
  };

  return (
    <dialog
      ref={dialogRef}
      className="cw-dialog cw-dialog-wide"
      aria-labelledby="account-dialog-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner">
        <div className="dialog-header">
          <h1 id="account-dialog-title" className="dialog-title">
            Аккаунт: {user.username}{' '}
            {user.isAdmin && (
              <span className="season-badge" style={{ marginInlineStart: '0.35rem' }}>
                <Crown size={12} /> Владелец
              </span>
            )}
          </h1>
          <button
            type="button"
            className="icon-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="Закрыть окно"
          >
            <X size={16} />
          </button>
        </div>

        {feedback && (
          <div className={`dialog-msg ${feedback.kind}`} role="status">
            {feedback.text}
          </div>
        )}

        <section className="dialog-section">
          <h2>Смена пароля</h2>
          <form className="inline-form" onSubmit={handlePasswordChange}>
            <input
              type="password"
              className="text-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Текущий пароль"
              autoComplete="current-password"
              required
            />
            <input
              type="password"
              className="text-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Новый пароль (от 6 симв.)"
              autoComplete="new-password"
              minLength={6}
              required
            />
            <button type="submit" className="icon-btn primary">
              <KeyRound size={14} />
              <span>Обновить</span>
            </button>
          </form>
        </section>

        <section className="dialog-section">
          <h2>
            <ShieldCheck size={15} style={{ verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} />
            Резервный код для сброса пароля
          </h2>
          <p className="panel-hint">
            Если забудете пароль, введите этот код на экране входа — пароль сбросится, а код автоматически обновится.
          </p>

          {recoveryLoading ? (
            <div className="panel-hint">Загрузка резервного кода...</div>
          ) : !recoveryDecryptable ? (
            <div className="dialog-row">
              <span className="panel-hint">
                Текущий код недоступен для просмотра (изменился ключ шифрования сервера).
              </span>
              <button
                type="button"
                className="icon-btn primary"
                onClick={() => void handleRegenerateRecoveryCode()}
              >
                <RefreshCw size={14} />
                <span>Выпустить новый код</span>
              </button>
            </div>
          ) : (
            <>
              <div className="recovery-code-box">
                <code className="recovery-code-value">
                  {recoveryVisible && recoveryCode ? recoveryCode : 'REC-••••-••••-••••'}
                </code>
                <div className="dialog-row">
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() => setRecoveryVisible((v) => !v)}
                    disabled={!recoveryCode}
                  >
                    {recoveryVisible ? <EyeOff size={12} /> : <Eye size={12} />}
                    <span>{recoveryVisible ? 'Скрыть' : 'Показать'}</span>
                  </button>
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() => void handleCopyRecoveryCode()}
                    disabled={!recoveryCode}
                  >
                    <Copy size={12} />
                    <span>Копировать</span>
                  </button>
                  {!confirmRegen && (
                    <button
                      type="button"
                      className="mini-action-btn"
                      onClick={() => setConfirmRegen(true)}
                      title="Перевыпустить резервный код"
                    >
                      <RefreshCw size={12} />
                      <span>Обновить</span>
                    </button>
                  )}
                </div>
              </div>

              {confirmRegen && (
                <div className="dialog-row" role="alert">
                  <span className="panel-hint">Старый резервный код перестанет работать. Выпустить новый?</span>
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() => setConfirmRegen(false)}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    className="mini-action-btn active-gold"
                    onClick={() => void handleRegenerateRecoveryCode()}
                  >
                    Да, обновить
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {user.isAdmin && (
          <>
            <section className="dialog-section">
              <h2>Приглашения для друзей</h2>
              <p className="panel-hint">
                Регистрация закрыта без инвайта. Поделитесь готовой ссылкой или самим кодом.
              </p>
              <form className="inline-form" onSubmit={handleCreateInvite}>
                <input
                  type="text"
                  className="text-input"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  placeholder="Пометка (например, для друга)"
                  maxLength={80}
                />
                <label className="compact-num">
                  <span>Лимит:</span>
                  <input
                    type="number"
                    className="text-input num-input"
                    min={1}
                    max={50}
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="compact-num">
                  <span>Дней:</span>
                  <input
                    type="number"
                    className="text-input num-input"
                    min={1}
                    max={365}
                    value={inviteDays}
                    onChange={(e) => setInviteDays(Number(e.target.value) || 7)}
                  />
                </label>
                <button type="submit" className="icon-btn primary">
                  <Plus size={14} />
                  <span>Создать</span>
                </button>
              </form>

              {invites.length > 0 && (
                <div className="admin-list">
                  {invites.map((inv) => {
                    const exhausted = inv.usesCount >= inv.maxUses;
                    const expired = Boolean(inv.expiresAt && inv.expiresAt < new Date().toISOString());
                    const active = !inv.revoked && !exhausted && !expired;
                    return (
                      <div key={inv.code} className={`admin-row ${!active ? 'muted' : ''}`}>
                        <div className="admin-row-main">
                          <code className="invite-code">{inv.code}</code>
                          {inv.note && <span className="panel-hint">({inv.note})</span>}
                          <span className="panel-hint">
                            • {inv.usesCount}/{inv.maxUses}
                            {inv.revoked
                              ? ' • отозван'
                              : exhausted
                                ? ' • использован'
                                : expired
                                  ? ' • истёк'
                                  : ' • активен'}
                          </span>
                        </div>
                        <div className="dialog-row">
                          {active && (
                            <>
                              <button
                                type="button"
                                className="mini-action-btn active-gold"
                                onClick={() => void handleCopyInviteLink(inv.code)}
                                title="Скопировать ссылку-приглашение"
                              >
                                <Link2 size={12} />
                                <span>Ссылка</span>
                              </button>
                              <button
                                type="button"
                                className="mini-action-btn"
                                onClick={() => void handleCopyInviteCode(inv.code)}
                                title="Скопировать только инвайт-код"
                              >
                                <Copy size={12} />
                                <span>Код</span>
                              </button>
                              <button
                                type="button"
                                className="mini-action-btn"
                                onClick={() => void handleRevokeInvite(inv.code)}
                                title="Отозвать инвайт"
                              >
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="dialog-section">
              <h2>
                <Users size={15} style={{ verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} />
                Пользователи ({users.length})
              </h2>
              <div className="admin-list">
                {users.map((u) => (
                  <div key={u.id} className="admin-row">
                    <div className="admin-row-main">
                      <strong>{u.username}</strong>
                      {u.isAdmin && <span className="cat-badge faction">Владелец</span>}
                      <span className="panel-hint">
                        {u.lastSyncAt
                          ? `синхр. ${new Date(u.lastSyncAt).toLocaleString('ru-RU')}`
                          : 'ещё не сохранял прогресс'}
                      </span>
                    </div>
                    {!u.isAdmin && (
                      <button
                        type="button"
                        className="mini-action-btn"
                        onClick={() => void handleDeleteUser(u)}
                        title={`Удалить пользователя ${u.username}`}
                      >
                        <Trash2 size={12} />
                        <span>Удалить</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        <div className="dialog-footer" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="icon-btn danger" onClick={() => void handleLogoutClick()}>
            <LogOut size={15} />
            <span>Выйти из аккаунта</span>
          </button>
          <button type="button" className="icon-btn" onClick={() => dialogRef.current?.close()}>
            Закрыть
          </button>
        </div>
      </div>
    </dialog>
  );
}
