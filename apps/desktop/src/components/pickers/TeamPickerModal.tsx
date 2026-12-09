import React, { useMemo, useState } from 'react'
import { Plus, Search, Trash2, Users, X } from 'lucide-react'
import type { CharacterKey, GameNamesBundle, SavedTeamPreset, UiLocale } from '@giao/go-bridge'
import { getCharName, safeCharIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { ELEMENT_META } from './CharacterPickerModal'

interface TeamPickerModalProps {
  isOpen: boolean
  teams: SavedTeamPreset[]
  activeTeamId: string
  gameNames: GameNamesBundle
  locale: UiLocale
  onSelectTeam: (teamId: string) => void
  onDeleteTeam: (teamId: string) => void
  onCreateBlankTeam: () => void
  onClose: () => void
}

export const TeamPickerModal: React.FC<TeamPickerModalProps> = ({
  isOpen,
  teams,
  activeTeamId,
  gameNames,
  locale,
  onSelectTeam,
  onDeleteTeam,
  onCreateBlankTeam,
  onClose,
}) => {
  const [search, setSearch] = useState('')

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return teams
    return teams.filter((team) => {
      if (team.name.toLowerCase().includes(q)) return true
      const slotKeys = [
        team.charKey,
        ...(team.teammates ?? []).map((m) => m?.charKey ?? ''),
      ].filter(Boolean)
      return slotKeys.some((ck) => {
        const meta = gameNames.characters[ck]
        return (
          ck.toLowerCase().includes(q) ||
          (meta?.chs.toLowerCase().includes(q) ?? false) ||
          (meta?.en.toLowerCase().includes(q) ?? false)
        )
      })
    })
  }, [teams, search, gameNames.characters])

  useEscapeClose(isOpen, onClose)

  if (!isOpen) return null

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="giao-modal-panel flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-giao-hairline-strong bg-giao-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-giao-hairline px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-giao-silver" />
            <h2 className="text-base font-semibold text-giao-text">
              {locale === 'chs' ? '选择队伍' : 'Select Team'}
            </h2>
            <span className="rounded-full bg-giao-card border border-giao-hairline px-2 py-0.5 text-xs giao-num tabular-nums text-giao-text-muted">
              {teams.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCreateBlankTeam()
                onClose()
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg amg-primary-btn px-3 text-xs transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {locale === 'chs' ? '新建空队伍' : 'New Empty Team'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={locale === 'chs' ? '关闭' : 'Close'}
              className="rounded-lg p-1.5 text-giao-text-muted transition-colors hover:bg-giao-card-hover hover:text-giao-text cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-giao-hairline bg-giao-panel px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-giao-text-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                locale === 'chs'
                  ? '搜索队伍名称或角色名...'
                  : 'Search team or character name...'
              }
              className="w-full rounded-lg border border-giao-hairline-strong bg-giao-input py-2 pr-3 pl-9 text-sm text-giao-text placeholder:text-giao-text-muted focus:border-giao-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {filteredTeams.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-giao-text-muted">
              {locale === 'chs' ? '没有匹配的队伍，点击右上角新建空队伍' : 'No matching teams'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filteredTeams.map((team) => {
                const isActive = team.id === activeTeamId
                const slots: Array<{ key: CharacterKey | null; label: string }> = [
                  { key: (team.charKey || null) as CharacterKey | null, label: '1P' },
                  { key: (team.teammates?.[0]?.charKey || null) as CharacterKey | null, label: '2P' },
                  { key: (team.teammates?.[1]?.charKey || null) as CharacterKey | null, label: '3P' },
                  { key: (team.teammates?.[2]?.charKey || null) as CharacterKey | null, label: '4P' },
                ]

                return (
                  <div
                    key={team.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      onSelectTeam(team.id)
                      onClose()
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectTeam(team.id)
                        onClose()
                      }
                    }}
                    className={`group flex cursor-pointer flex-col gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      isActive
                        ? 'border-giao-primary/75 bg-giao-primary/10 ring-1 ring-giao-primary/35'
                        : 'border-giao-hairline bg-giao-card hover:border-giao-hairline-strong hover:bg-giao-card-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-medium text-giao-text">
                          {team.name}
                        </span>
                        {isActive && (
                          <span className="shrink-0 rounded-full bg-giao-primary/15 border border-giao-primary/40 px-2 py-0.5 text-xs font-medium text-giao-primary">
                            {locale === 'chs' ? '当前' : 'Active'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onDeleteTeam(team.id)
                        }}
                        title={locale === 'chs' ? '删除队伍' : 'Delete team'}
                        className="rounded-md p-1 text-giao-text-muted transition-colors hover:bg-giao-negative/15 hover:text-giao-negative cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {slots.map((slot, i) => {
                        if (!slot.key) {
                          return (
                            <div
                              key={i}
                              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-giao-hairline-strong bg-giao-input py-2.5"
                            >
                              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-giao-hairline-strong text-xs font-semibold text-giao-text-muted">
                                {slot.label}
                              </div>
                              <span className="mt-1 text-xs text-giao-text-muted">
                                {locale === 'chs' ? '空位' : 'Empty'}
                              </span>
                            </div>
                          )
                        }
                        const meta = gameNames.characters[slot.key]
                        const eleStyle = meta ? ELEMENT_META[meta.element] : undefined
                        const charName = getCharName(gameNames, slot.key, locale)
                        return (
                          <div
                            key={i}
                            className="flex flex-col items-center rounded-lg border border-giao-hairline bg-giao-panel p-1.5"
                          >
                            <div
                              className={`relative h-11 w-11 overflow-hidden rounded-full border ${
                                eleStyle ? eleStyle.border : 'border-giao-hairline-strong'
                              } bg-giao-input`}
                            >
                              <img
                                src={safeCharIcon(slot.key)}
                                alt={charName}
                                className="h-full w-full object-cover"
                              />
                              <span className="absolute right-0 bottom-0 rounded-tl bg-giao-canvas/85 px-1 text-xs leading-tight giao-num font-medium text-giao-text-secondary">
                                {slot.label}
                              </span>
                            </div>
                            <span className="mt-1 w-full truncate text-center text-xs font-medium text-giao-text-secondary">
                              {charName}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
