import { normalizeTravelerKey } from './CharacterMechanics'
import type { ICharacter } from '@genshin-optimizer/gi/good'
import type { SavedTeamPreset, SavedTeamTeammate } from '../storage/FileDBStorage'

function legacyAscension(level: number): ICharacter['ascension'] {
  if (level > 80) return 6
  if (level > 70) return 5
  if (level > 60) return 4
  if (level > 50) return 3
  if (level > 40) return 2
  if (level > 20) return 1
  return 0
}

/** Stored character data is authoritative; old teams only supply defaults for missing records. */
export function resolveCharacterDefaults(key: string, characters: readonly ICharacter[], teams: readonly SavedTeamPreset[]): ICharacter | undefined {
  const stored = characters.find(c => normalizeTravelerKey(c.key) === normalizeTravelerKey(key))
  if (stored) return {...stored,key:normalizeTravelerKey(key) as ICharacter['key']}
  for (const team of [...teams].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))) {
    const member = [...(team.rosterSlots ?? []), ...team.teammates].find(m=>m && normalizeTravelerKey(m.charKey)===normalizeTravelerKey(key))
    if (member) return {key:key as ICharacter['key'],level:member.level,ascension:(member.ascension ?? legacyAscension(member.level)) as ICharacter['ascension'],constellation:member.constellation,talent:{auto:member.talentAuto??6,skill:member.talentSkill??9,burst:member.talentBurst}}
    if (normalizeTravelerKey(team.charKey)===normalizeTravelerKey(key)) return {key:key as ICharacter['key'],level:team.charLevel,ascension:(team.charAscension??legacyAscension(team.charLevel)) as ICharacter['ascension'],constellation:team.constellation,talent:{auto:team.talentAuto,skill:team.talentSkill,burst:team.talentBurst}}
  }
  return undefined
}

export function syncTeamCharacter(team: SavedTeamPreset, key: string, options: { profile?: ICharacter; equipped?: boolean }): SavedTeamPreset {
  const update = (m: SavedTeamTeammate | null): SavedTeamTeammate | null => {
    if(!m || normalizeTravelerKey(m.charKey)!==normalizeTravelerKey(key)) return m
    const p=options.profile
    return {...m,...(p?{level:p.level,ascension:p.ascension,constellation:p.constellation,talentAuto:p.talent.auto,talentSkill:p.talent.skill,talentBurst:p.talent.burst}:{}),
      ...(options.equipped?{set4:'',setMode:'equipped' as const,useDbEquipment:true,statOverrides:undefined}:{})}
  }
  const p=options.profile
  return {...team,
    ...(normalizeTravelerKey(team.charKey)===normalizeTravelerKey(key) && p?{charLevel:p.level,charAscension:p.ascension,constellation:p.constellation,talentAuto:p.talent.auto,talentSkill:p.talent.skill,talentBurst:p.talent.burst}:{}),
    ...(normalizeTravelerKey(team.charKey)===normalizeTravelerKey(key) && options.equipped?{slot0Set4:'',slot0SetMode:'equipped' as const,slot0UseDbEquipment:true,slot0StatOverrides:undefined}:{}),
    rosterSlots:team.rosterSlots?.map(update),teammates:team.teammates.map(update)}
}
