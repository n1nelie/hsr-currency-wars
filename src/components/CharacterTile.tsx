import { useState } from 'react';
import { Coins } from 'lucide-react';
import type { BondInfo, CharacterInfo, Locale, PositionType } from '../types/tracker';

interface CharacterTileProps {
  character: CharacterInfo;
  locale: Locale;
  currentBondId?: number;
  bondsById: Record<number, BondInfo>;
  onJumpToBond?: (bondId: number) => void;
  // Пропсы для режима Планировщика забега
  overlapCount?: number;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (avatarId: number) => void;
}

const POSITION_LABELS: Record<PositionType, string> = {
  front: 'Поле',
  back: 'Вне поля',
  flex: 'Поле / Вне',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function CharacterTile({
  character,
  locale,
  currentBondId,
  bondsById,
  onJumpToBond,
  overlapCount,
  selectable = false,
  selected = false,
  onToggleSelect,
}: CharacterTileProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const displayName = character.name[locale] || character.name.ru;
  const secondaryName = locale === 'ru' ? character.name.en : character.name.ru;
  const showImage = character.hasLocalImage && !imgFailed;

  const otherBondIds = character.bondIds.filter((tid) => tid !== currentBondId);

  const handleTileClick = () => {
    if (selectable && onToggleSelect) {
      onToggleSelect(character.avatarId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (selectable && onToggleSelect && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onToggleSelect(character.avatarId);
    }
  };

  return (
    <div
      className={`char-tile ${selectable ? 'selectable' : ''} ${selected ? 'selected' : ''}`}
      data-cost={character.cost}
      role={selectable ? 'button' : undefined}
      tabIndex={selectable ? 0 : undefined}
      aria-pressed={selectable ? selected : undefined}
      onClick={handleTileClick}
      onKeyDown={handleKeyDown}
      title={`${displayName}${secondaryName && secondaryName !== displayName ? ` (${secondaryName})` : ''} • ${character.costLabel ?? character.cost} монет • ${POSITION_LABELS[character.position]}`}
    >
      <div className="char-avatar-box">
        {showImage ? (
          <img
            className="char-avatar-img"
            src={`./images/characters/${character.avatarId}.png`}
            alt={displayName}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="char-avatar-fallback" aria-label={displayName}>
            {getInitials(displayName)}
          </div>
        )}

        <span className="char-cost-badge" title="Стоимость в монетах">
          <Coins size={10} aria-hidden="true" />
          {character.costLabel ?? character.cost}
        </span>

        {overlapCount !== undefined && overlapCount >= 2 && (
          <span
            className="char-overlap-badge"
            title={`Закрывает сразу ${overlapCount} выбранные связи`}
          >
            ×{overlapCount}
          </span>
        )}

        <span className={`char-pos-badge ${character.position}`}>
          {POSITION_LABELS[character.position]}
        </span>
      </div>

      <div className="char-name">{displayName}</div>

      {(otherBondIds.length > 0 || character.extraBondNames.length > 0) && (
        <div className="char-tags">
          {otherBondIds.map((bid) => {
            const b = bondsById[bid];
            if (!b) return null;
            return (
              <button
                key={bid}
                type="button"
                className="bond-tag-btn"
                title={`Перейти к связи «${b.name[locale]}»`}
                onClick={(e) => {
                  e.stopPropagation();
                  onJumpToBond?.(bid);
                }}
              >
                {b.name[locale]}
              </button>
            );
          })}
          {character.extraBondNames.map((extra, idx) => (
            <span
              key={idx}
              className="bond-tag-btn static"
              title="Особая уникальная связь персонажа"
            >
              {extra[locale]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
