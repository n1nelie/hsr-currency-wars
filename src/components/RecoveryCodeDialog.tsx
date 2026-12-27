import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ShieldAlert } from 'lucide-react';
import type { PendingRecoveryCode } from '../hooks/useAuth';

interface RecoveryCodeDialogProps {
  recovery: PendingRecoveryCode | null;
  onClose: () => void;
}

export function RecoveryCodeDialog({ recovery, onClose }: RecoveryCodeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (recovery && !el.open) {
      setCopied(false);
      el.showModal();
    } else if (!recovery && el.open) {
      el.close();
    }
  }, [recovery]);

  const handleCopy = async () => {
    if (!recovery) return;
    try {
      await navigator.clipboard.writeText(recovery.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const headingText =
    recovery?.reason === 'reset'
      ? 'Пароль обновлён — новый резервный код'
      : 'Сохраните резервный код';

  const subtitleText =
    recovery?.reason === 'reset'
      ? 'Предыдущий резервный код больше не действует. Сохраните новый код на случай потери пароля.'
      : 'Этот код позволит самостоятельно сбросить пароль, если вы его забудете. Вы всегда сможете посмотреть или обновить его позже в разделе «Аккаунт».';

  return (
    <dialog
      ref={dialogRef}
      className="cw-dialog"
      aria-labelledby="recovery-dialog-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="dialog-inner">
        <div className="dialog-header">
          <h1 id="recovery-dialog-title" className="dialog-title">
            <ShieldAlert
              size={18}
              style={{ verticalAlign: '-3px', marginInlineEnd: '0.4rem', color: 'var(--accent-gold-strong)' }}
            />
            {headingText}
          </h1>
        </div>

        <p className="panel-hint">{subtitleText}</p>

        {recovery && (
          <div className="recovery-code-box">
            <code className="recovery-code-value">{recovery.code}</code>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void handleCopy()}
              autoFocus
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Скопировано' : 'Скопировать'}</span>
            </button>
          </div>
        )}

        <div className="dialog-footer">
          <button
            type="button"
            className="icon-btn primary"
            onClick={() => dialogRef.current?.close()}
          >
            Я сохранил код
          </button>
        </div>
      </div>
    </dialog>
  );
}
