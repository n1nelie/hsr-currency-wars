import { useState } from 'react';
import { KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { ApiError } from '../api/client';

interface AuthScreenProps {
  needsSetup: boolean;
  onSetupOwner: (username: string, password: string) => Promise<void>;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, inviteCode: string) => Promise<void>;
}

export function AuthScreen({ needsSetup, onSetupOwner, onLogin, onRegister }: AuthScreenProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    if ((needsSetup || tab === 'register') && password !== confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }
    if (!needsSetup && tab === 'register' && inviteCode.trim().length < 4) {
      setError('Укажите инвайт-код, выданный владельцем сервера.');
      return;
    }

    setBusy(true);
    try {
      if (needsSetup) {
        await onSetupOwner(cleanUser, password);
      } else if (tab === 'login') {
        await onLogin(cleanUser, password);
      } else {
        await onRegister(cleanUser, password, inviteCode.trim());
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
              : 'Приватный трекер «Соединений связи» Honkai: Star Rail'}
          </p>
        </div>

        {!needsSetup && (
          <div className="segmented-control auth-tabs" role="tablist" aria-label="Способ входа">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              className={`seg-btn ${tab === 'login' ? 'active' : ''}`}
              onClick={() => {
                setTab('login');
                setError(null);
              }}
            >
              <LogIn size={15} />
              <span>Вход</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              className={`seg-btn ${tab === 'register' ? 'active' : ''}`}
              onClick={() => {
                setTab('register');
                setError(null);
              }}
            >
              <UserPlus size={15} />
              <span>По инвайт-коду</span>
            </button>
          </div>
        )}

        {error && (
          <div className="dialog-msg err" role="alert">
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field-label">
            <span>Логин</span>
            <input
              type="text"
              className="text-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="например, n1nelie"
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
            />
          </label>

          <label className="field-label">
            <span>Пароль</span>
            <input
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="минимум 6 символов"
              autoComplete={needsSetup || tab === 'register' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              maxLength={128}
            />
          </label>

          {(needsSetup || tab === 'register') && (
            <label className="field-label">
              <span>Повторите пароль</span>
              <input
                type="password"
                className="text-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="повторите пароль"
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={128}
              />
            </label>
          )}

          {!needsSetup && tab === 'register' && (
            <label className="field-label">
              <span>Инвайт-код</span>
              <input
                type="text"
                className="text-input mono"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="HSR-XXXX-XXXX"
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
            ) : (
              <>
                <UserPlus size={16} />
                <span>{busy ? 'Регистрация...' : 'Зарегистрироваться'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
