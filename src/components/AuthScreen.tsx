import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  LogIn,
  RotateCcw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { ApiError } from '../api/client';

interface AuthScreenProps {
  needsSetup: boolean;
  onSetupOwner: (username: string, password: string) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, inviteCode: string) => Promise<void>;
  onResetPassword: (username: string, recoveryCode: string, newPassword: string) => Promise<void>;
}

function readInviteFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('invite');
    return raw ? raw.trim().toUpperCase().slice(0, 32) : '';
  } catch {
    return '';
  }
}

export function AuthScreen({
  needsSetup,
  onSetupOwner,
  onLogin,
  onRegister,
  onResetPassword,
}: AuthScreenProps) {
  const initialInvite = readInviteFromUrl();

  const [tab, setTab] = useState<'login' | 'register' | 'reset'>(() =>
    !needsSetup && initialInvite ? 'register' : 'login',
  );
  const [fromInviteLink, setFromInviteLink] = useState(() => Boolean(!needsSetup && initialInvite));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!needsSetup && initialInvite) {
      setTab('register');
      setInviteCode(initialInvite);
      setFromInviteLink(true);
    }
  }, [needsSetup, initialInvite]);

  const switchTab = (next: 'login' | 'register' | 'reset') => {
    setTab(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      setError('Логин должен быть не короче 3 символов.');
      return;
    }
    if (password.length < 6) {
      setError('Пароль должен быть не короче 6 символов.');
      return;
    }
    if ((needsSetup || tab === 'register' || tab === 'reset') && password !== confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }
    if (!needsSetup && tab === 'register' && inviteCode.trim().length < 4) {
      setError('Укажите инвайт-код, выданный владельцем сервера.');
      return;
    }
    if (!needsSetup && tab === 'reset' && recoveryCode.trim().length < 8) {
      setError('Укажите резервный код восстановления (формата REC-XXXX-XXXX-XXXX).');
      return;
    }

    setBusy(true);
    try {
      if (needsSetup) {
        await onSetupOwner(cleanUser, password);
      } else if (tab === 'login') {
        await onLogin(cleanUser, password);
      } else if (tab === 'register') {
        await onRegister(cleanUser, password, inviteCode.trim());
      } else {
        await onResetPassword(cleanUser, recoveryCode.trim(), password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Не удалось связаться с сервером.');
      }
    } finally {
      setBusy(false);
    }
  };

  const isCreatingPassword = needsSetup || tab === 'register' || tab === 'reset';

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <img
            src="./favicon.png"
            alt="HSR Currency Wars Tracker"
            className="auth-logo"
            width={72}
            height={72}
          />
          <h1 className="auth-title">Валютные войны — Трекер</h1>
          <p className="auth-subtitle">
            {needsSetup
              ? 'Первичная настройка: создайте аккаунт владельца'
              : tab === 'reset'
                ? 'Восстановление доступа по резервному коду'
                : 'Приватный трекер «Соединений связи» Honkai: Star Rail'}
          </p>
        </div>

        {!needsSetup && tab !== 'reset' && (
          <div className="segmented-control auth-tabs" role="tablist" aria-label="Способ входа">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              className={`seg-btn ${tab === 'login' ? 'active' : ''}`}
              onClick={() => switchTab('login')}
            >
              <LogIn size={15} />
              <span>Вход</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              className={`seg-btn ${tab === 'register' ? 'active' : ''}`}
              onClick={() => switchTab('register')}
            >
              <UserPlus size={15} />
              <span>По инвайт-коду</span>
            </button>
          </div>
        )}

        {!needsSetup && tab === 'register' && fromInviteLink && (
          <div className="dialog-msg info" role="status">
            <Link2 size={14} style={{ verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} />
            Вы перешли по пригласительной ссылке — инвайт-код уже подставлен, осталось придумать логин и пароль.
          </div>
        )}

        {error && (
          <div className="dialog-msg err" role="alert">
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field-label" htmlFor="auth-username">
            <span>Логин</span>
            <input
              id="auth-username"
              name="username"
              type="text"
              className="text-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="например, n1nelie"
              autoComplete="username"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              enterKeyHint="next"
              required
              minLength={3}
              maxLength={32}
            />
          </label>

          {!needsSetup && tab === 'reset' && (
            <label className="field-label" htmlFor="auth-recovery-code">
              <span>Резервный код</span>
              <input
                id="auth-recovery-code"
                name="recoveryCode"
                type="text"
                className="text-input mono"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                placeholder="REC-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="characters"
                enterKeyHint="next"
                required
                minLength={8}
                maxLength={64}
              />
            </label>
          )}

          <label className="field-label" htmlFor="auth-password">
            <span>{tab === 'reset' ? 'Новый пароль' : 'Пароль'}</span>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                name={isCreatingPassword ? 'new-password' : 'password'}
                type={showPassword ? 'text' : 'password'}
                className="text-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="минимум 6 символов"
                autoComplete={isCreatingPassword ? 'new-password' : 'current-password'}
                enterKeyHint={isCreatingPassword ? 'next' : 'done'}
                required
                minLength={6}
                maxLength={128}
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </label>

          {isCreatingPassword && (
            <label className="field-label" htmlFor="auth-confirm-password">
              <span>{tab === 'reset' ? 'Повторите новый пароль' : 'Повторите пароль'}</span>
              <input
                id="auth-confirm-password"
                name="confirm-password"
                type={showPassword ? 'text' : 'password'}
                className="text-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="повторите пароль"
                autoComplete="new-password"
                enterKeyHint={!needsSetup && tab === 'register' ? 'next' : 'done'}
                required
                minLength={6}
                maxLength={128}
              />
            </label>
          )}

          {!needsSetup && tab === 'register' && (
            <label className="field-label" htmlFor="auth-invite-code">
              <span>Инвайт-код</span>
              <input
                id="auth-invite-code"
                name="inviteCode"
                type="text"
                className="text-input mono"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value.toUpperCase());
                  setFromInviteLink(false);
                }}
                placeholder="HSR-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="characters"
                enterKeyHint="done"
                required
                minLength={4}
                maxLength={32}
              />
            </label>
          )}

          <button type="submit" className="icon-btn primary auth-submit" disabled={busy}>
            {needsSetup ? (
              <>
                <ShieldCheck size={16} />
                <span>{busy ? 'Создаю аккаунт...' : 'Создать аккаунт владельца'}</span>
              </>
            ) : tab === 'login' ? (
              <>
                <KeyRound size={16} />
                <span>{busy ? 'Вход...' : 'Войти'}</span>
              </>
            ) : tab === 'register' ? (
              <>
                <UserPlus size={16} />
                <span>{busy ? 'Регистрация...' : 'Зарегистрироваться'}</span>
              </>
            ) : (
              <>
                <RotateCcw size={16} />
                <span>{busy ? 'Сбрасываю пароль...' : 'Сбросить пароль и войти'}</span>
              </>
            )}
          </button>
        </form>

        {!needsSetup && tab === 'login' && (
          <div className="auth-footer-links">
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => switchTab('reset')}
            >
              Забыли пароль? Восстановить по резервному коду
            </button>
          </div>
        )}

        {!needsSetup && tab === 'reset' && (
          <div className="auth-footer-links">
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => switchTab('login')}
            >
              <ArrowLeft size={13} />
              <span>Вернуться ко входу</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
