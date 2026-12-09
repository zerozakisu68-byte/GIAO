import React from 'react'
import { LockKeyhole, Package } from 'lucide-react'
import { charKeyToLocCharKey, type CharacterKey, type GameNamesBundle, type ICachedArtifact, type UiLocale } from '@giao/go-bridge'
import { formatStatValue, getCharName, getSetName, getShortStatName, getSlotName, getStatName, safeArtifactIcon, safeCharIcon } from '../../utils/gameDisplay'

function substatVisualTier(statKey: string): 'crit' | 'flat' | 'pct' {
  if (statKey === 'critRate_' || statKey === 'critDMG_') return 'crit'
  if (statKey === 'hp' || statKey === 'atk' || statKey === 'def') return 'flat'
  return 'pct'
}

export function ResultBuildArtifactCard({ artifact: art, charKey, gameNames, locale, onClick }: {
  artifact: ICachedArtifact; charKey: CharacterKey; gameNames: GameNamesBundle | null; locale: UiLocale; onClick: () => void
}) {
  const chs = locale === 'chs', owner = art.location ? getCharName(gameNames, art.location, locale) : (chs ? '背包未装备' : 'Unequipped')
  const slot = getSlotName(gameNames, art.slotKey, locale), setName = getSetName(gameNames, art.setKey, locale)
  const slotHeading = chs ? slot : ({ flower: 'Flower', plume: 'Plume', sands: 'Sands', goblet: 'Goblet', circlet: 'Circlet' } as const)[art.slotKey]
  return (
    <button
      type="button"
      className="result-artifact-card"
      data-slot={art.slotKey}
      aria-label={`${chs ? '查看圣遗物' : 'View artifact'} ${slot} ${setName}`}
      onClick={onClick}
    >
      <div className="result-artifact-heading">
        <img src={safeArtifactIcon(art.setKey, art.slotKey)} alt="" className="result-artifact-image" />
        <div className="min-w-0 flex-1">
          <div className="result-artifact-slot">
            <span title={slot}>{slotHeading}</span>
            <span className="giao-num result-artifact-level shrink-0">+{art.level}</span>
            {art.lock && <LockKeyhole className="w-3 h-3 text-giao-text-muted shrink-0" aria-label={chs ? '已锁定' : 'Locked'} />}
          </div>
          <div className="result-artifact-set" title={setName}>{setName}</div>
        </div>
        {art.location ? (
          <img
            src={safeCharIcon(art.location)}
            alt={owner}
            title={owner}
            className={`result-artifact-owner ${art.location === charKeyToLocCharKey(charKey) ? 'is-current' : ''}`}
          />
        ) : (
          <Package className="w-3.5 h-3.5 text-giao-text-muted shrink-0" aria-label={owner} />
        )}
      </div>
      <div className="result-artifact-main">
        <span className="truncate" title={getStatName(gameNames, art.mainStatKey, locale)}>
          {getShortStatName(gameNames, art.mainStatKey, locale)}
        </span>
        <strong className="giao-num shrink-0">{formatStatValue(art.mainStatKey, art.mainStatVal)}</strong>
      </div>
      <div className="result-artifact-substats">
        {art.substats.filter((s) => s.key).map((s, i) => (
          <div key={i} data-substat-tier={substatVisualTier(s.key)}>
            <span title={getStatName(gameNames, s.key, locale)}>{getShortStatName(gameNames, s.key, locale)}</span>
            <span className="giao-num shrink-0">+{formatStatValue(s.key, s.value)}</span>
          </div>
        ))}
      </div>
    </button>
  )
}
