import { useEffect, useRef, useState } from 'react';
import { Copy, Download, RotateCcw, Upload, X } from 'lucide-react';

interface BackupDialogProps {
  open: boolean;
  seasonName: string;
  exportJson: () => string;
  onImportJson: (raw: string) => { ok: true } | { ok: false; error: string };
  onResetSeason: () => void;
  onClose: () => void;
}

export function BackupDialog({
  open,
  seasonName,
  exportJson,
  onImportJson,
  onResetSeason,
  onClose,
}: BackupDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Синхронизируем состояние открытия с нативным showModal()
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (open && !el.open) {
      setFeedback(null);
      setConfirmReset(false);
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // Фоллбэк click-outside для браузеров без поддержки атрибута closedby="any"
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

  const handleDownload = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hsr-currency-wars-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ kind: 'ok', text: 'Файл бэкапа успешно скачан.' });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportJson());
      setFeedback({ kind: 'ok', text: 'JSON скопирован в буфер обмена.' });
    } catch {
      setFeedback({ kind: 'err', text: 'Не удалось скопировать — используйте скачивание файла.' });
    }
  };

  const handleImportSubmit = () => {
    if (!importText.trim()) {
      setFeedback({ kind: 'err', text: 'Вставьте JSON-текст бэкапа или выберите файл.' });
      return;
    }
    const res = onImportJson(importText);
    if (res.ok) {
      setFeedback({ kind: 'ok', text: 'Прогресс успешно восстановлен из бэкапа!' });
      setImportText('');
    } else {
      setFeedback({ kind: 'err', text: res.error });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportJson(content);
      if (res.ok) {
        setFeedback({ kind: 'ok', text: `Бэкап «${file.name}» успешно загружен!` });
      } else {
        setFeedback({ kind: 'err', text: res.error });
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirmReset = () => {
    onResetSeason();
    setConfirmReset(false);
    setFeedback({ kind: 'ok', text: `Прогресс сезона «${seasonName}» сброшен.` });
  };

  return (
    <dialog
      ref={dialogRef}
      className="cw-dialog"
      aria-labelledby="backup-dialog-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner">
        <div className="dialog-header">
          <h1 id="backup-dialog-title" className="dialog-title">
            Резервная копия и сброс прогресса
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
          <h2>Экспорт прогресса</h2>
          <p className="panel-hint">
            Прогресс сохраняется автоматически в этом браузере. Скачайте JSON, чтобы перенести его
            на другой ПК или телефон.
          </p>
          <div className="dialog-row">
            <button type="button" className="icon-btn primary" onClick={handleDownload}>
              <Download size={15} />
              <span>Скачать JSON</span>
            </button>
            <button type="button" className="icon-btn" onClick={handleCopy}>
              <Copy size={15} />
              <span>Скопировать JSON</span>
            </button>
          </div>
        </section>

        <section className="dialog-section">
          <h2>Импорт прогресса</h2>
          <div className="dialog-row">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              <span>Загрузить JSON-файл</span>
            </button>
          </div>
          <textarea
            className="dialog-textarea"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Или вставьте сюда содержимое JSON-бэкапа..."
            aria-label="Текст JSON для импорта"
          />
          <div className="dialog-row">
            <button type="button" className="icon-btn primary" onClick={handleImportSubmit}>
              <span>Применить вставленный JSON</span>
            </button>
          </div>
        </section>

        <section className="dialog-section">
          <h2>Сброс текущего сезона</h2>
          <p className="panel-hint">
            Снимает все отметки чекбоксов в сезоне «{seasonName}».
          </p>
          <div className="dialog-row">
            {!confirmReset ? (
              <button
                type="button"
                className="icon-btn danger"
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw size={15} />
                <span>Сбросить прогресс сезона</span>
              </button>
            ) : (
              <>
                <button type="button" className="icon-btn danger" onClick={handleConfirmReset}>
                  <span>Да, точно сбросить всё</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  autoFocus
                  onClick={() => setConfirmReset(false)}
                >
                  <span>Отмена</span>
                </button>
              </>
            )}
          </div>
        </section>

        <div className="dialog-footer">
          <button
            type="button"
            className="icon-btn"
            onClick={() => dialogRef.current?.close()}
          >
            Закрыть
          </button>
        </div>
      </div>
    </dialog>
  );
}
