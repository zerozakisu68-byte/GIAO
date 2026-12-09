import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { ArtifactSlotKey, CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSetKeys, allCharacterKeys, allLocationCharacterKeys, allWeaponKeys, charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, type ICachedArtifact, type ICachedCharacter, type ICachedWeapon } from '@genshin-optimizer/gi/db'
import { resolveCharacterDefaults, syncTeamCharacter } from '../engine/CharacterDefaults'
import { mergeIncomingWeapons, validateIncomingGOOD } from '../good/diffMerge'
import type { IArtifact, ICharacter, IGOOD, IWeapon } from '@genshin-optimizer/gi/good'

export interface BetaSlotOverlay {
  artifacts: ICachedArtifact[]
  characters: ICachedCharacter[]
  weapons: ICachedWeapon[]
  /** Live artifact ID -> Beta character location (retained when the Beta pack is unavailable) */
  liveArtLocations: Record<string, string>
}

const LIVE_CHAR_SET = new Set<string>(allCharacterKeys)
const LIVE_WEAPON_SET = new Set<string>(allWeaponKeys)
const LIVE_ARTIFACT_SET_SET = new Set<string>(allArtifactSetKeys)
const LIVE_LOCATION_SET = new Set<string>(allLocationCharacterKeys)
const DUMMY_ONE_STAR_WEAPONS = new Set<string>([
  'DullBlade',
  'WasterGreatsword',
  'BeginnersProtector',
  'ApprenticesNotes',
  'HuntersBow',
])

function isDummyOneStarWeapon(w: IWeapon): boolean {
  return DUMMY_ONE_STAR_WEAPONS.has(w.key) && w.refinement === 1 && !w.lock
}

function inferWeaponAscension(level: number): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  if (level > 80) return 6
  if (level > 70) return 5
  if (level > 60) return 4
  if (level > 50) return 3
  if (level > 40) return 2
  if (level > 20) return 1
  return 0
}

export interface GiaoGoodExtension {
  version: 1
  slotName?: string
  teams: SavedTeamPreset[]
  builds: SavedCharacterBuild[]
  beta?: BetaSlotOverlay
}

export type ExportedGiaoGOOD = IGOOD & {
  giao?: GiaoGoodExtension
}

export interface ImportGoodNewSlotResult {
  slot: DatabaseSlotMeta
  artifactCount: number
  characterCount: number
  weaponCount: number
  teamCount: number
  buildCount: number
}

export function extractGiaoGoodExtension(raw: unknown): GiaoGoodExtension | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const ext = (raw as Record<string, unknown>).giao
  if (!ext || typeof ext !== 'object' || Array.isArray(ext)) return undefined
  const obj = ext as Record<string, unknown>
  if (obj.version !== 1) return undefined
  const teams = Array.isArray(obj.teams)
    ? (obj.teams.filter((t) => t && typeof t === 'object' && typeof (t as { name?: unknown }).name === 'string') as SavedTeamPreset[])
    : []
  const builds = Array.isArray(obj.builds)
    ? (obj.builds.filter((b) => b && typeof b === 'object' && typeof (b as { name?: unknown }).name === 'string') as SavedCharacterBuild[])
    : []
  let beta: BetaSlotOverlay | undefined
  if (obj.beta && typeof obj.beta === 'object' && !Array.isArray(obj.beta)) {
    const b = obj.beta as Partial<BetaSlotOverlay>
    if (
      Array.isArray(b.artifacts) &&
      Array.isArray(b.characters) &&
      Array.isArray(b.weapons) &&
      b.liveArtLocations &&
      typeof b.liveArtLocations === 'object' &&
      !Array.isArray(b.liveArtLocations)
    ) {
      beta = {
        artifacts: b.artifacts,
        characters: b.characters,
        weapons: b.weapons,
        liveArtLocations: b.liveArtLocations,
      }
    }
  }
  const slotName = typeof obj.slotName === 'string' && obj.slotName.trim() ? obj.slotName.trim() : undefined
  return { version: 1, ...(slotName ? { slotName } : {}), teams, builds, ...(beta ? { beta } : {}) }
}

/**
 * Result of a read-only check on a slot's inventory file.
 * - ok: the file parses, or it is absent and the index says the slot never held anything.
 * - corrupt: the file exists but cannot be read as a GIAO inventory.
 * - missing: the file is absent although the index records artifacts, characters or weapons for the slot.
 */
export interface SlotFileStatus {
  kind: 'ok' | 'corrupt' | 'missing'
  filePath: string
  message?: string
}

export interface FileStorageEnvelope {
  format: 'GIAO_STORAGE'
  version: 1
  updatedAt: string
  entries: Record<string, string>
  teams?: SavedTeamPreset[]
  builds?: SavedCharacterBuild[]
  beta?: BetaSlotOverlay
}

export interface SavedCharacterBuild {
  id: string
  name: string
  charKey: string
  weaponKey: string
  weaponLevel: number
  weaponAscension?: number
  refinement: number
  artifactIds: Record<ArtifactSlotKey, string>
  /** Cached stats snapshot so the build remains inspectable if any artifact is deleted */
  fallbackStats?: {
    atk?: number
    hp?: number
    def?: number
    eleMas?: number
    enerRech_?: number
    critRate_?: number
    critDMG_?: number
  }
  updatedAt: string
}

export interface SavedTeamTeammate {
  charKey: string
  level: number
  ascension?: number
  constellation: number
  talentAuto?: number
  talentSkill?: number
  talentBurst: number
  weaponKey: string
  weaponLevel?: number
  weaponAscension?: number
  refinement: number
  set4: string
  setMode?: 'equipped' | 'manual'
  useDbEquipment?: boolean
  statOverrides?: {
    baseAtk?: number
    hp?: number
    atk?: number
    def?: number
    eleMas?: number
    enerRech_?: number
  }
}

export interface SavedMultiOptFrame {
  id: string
  formulaId: string
  label: string
  multiplier: number
  reaction: 'none' | 'vaporize' | 'melt' | 'aggravate' | 'spread'
}

export interface SavedCustomConstraintRow {
  id: string
  formulaId: string
  label: string
  isPercentStat: boolean
  isMax: boolean
  valueStr: string
}

export interface SavedMemberOptConfig {
  targetMode: 'single' | 'multi'
  selectedFormulaId: string
  reaction: 'none' | 'vaporize' | 'melt' | 'aggravate' | 'spread'
  multiOptFrames: SavedMultiOptFrame[]
  setFilter4: string[]
  setFilter2: string[]
  allowRainbow: boolean
  allow2pc?: boolean
  allow4pc?: boolean
  allowRainbow3?: boolean
  allowRainbow5?: boolean
  sandsMains: string[]
  gobletMains: string[]
  circletMains: string[]
  minER: string
  minCR: string
  minEM: string
  customConstraints?: SavedCustomConstraintRow[]
}

export interface SavedTeamPreset {
  id: string
  name: string
  updatedAt: string
  charKey: string
  charLevel: number
  charAscension?: number
  constellation: number
  talentAuto: number
  talentSkill: number
  talentBurst: number
  weaponKey: string
  weaponLevel: number
  weaponAscension?: number
  refinement: number
  slot0Set4?: string
  slot0SetMode?: 'equipped' | 'manual'
  slot0UseDbEquipment?: boolean
  slot0StatOverrides?: SavedTeamTeammate['statOverrides']
  rosterSlots?: Array<SavedTeamTeammate | null>
  activeMember: '0' | '1' | '2' | '3'
  focusedSlot?: 0 | 1 | 2 | 3
  teammates: Array<SavedTeamTeammate | null>
  targetMode: 'single' | 'multi'
  selectedFormulaId: string
  reaction: 'none' | 'vaporize' | 'melt' | 'aggravate' | 'spread'
  multiOptFrames: SavedMultiOptFrame[]
  critMode: 'avg' | 'crit' | 'nonCrit'
  enemyLevel: number
  enemyRes: number
  enemyDefRed_?: number
  enemyDefIgn_?: number
  excludeTeammates?: boolean
  excludeOthers?: boolean
  excludeLocked?: boolean
  excludeArtifactIds?: string[]
  excludeCharKeys?: string[]
  memberOptConfigs?: Record<string, SavedMemberOptConfig>
  condValues: Record<string, number | string>
  customBuffs: Record<string, number | undefined>
}

export interface DatabaseSlotMeta {
  /** Characters whose defaults have been adopted into the shared character library. */
  sharedCharacterKeys?: string[]
  id: string
  name: string
  createdAt: string
  updatedAt: string
  artifactCount: number
  characterCount: number
  weaponCount: number
  sizeBytes: number
}

export interface SnapshotMeta {
  id: string
  slotId: string
  reason: string
  createdAt: string
  sizeBytes: number
  artifactCount: number
  characterCount: number
  weaponCount: number
}

interface RegistryIndex {
  version: 1
  activeSlotId: string
  slots: DatabaseSlotMeta[]
}

function atomicWriteFileSync(targetPath: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmpPath, data)
  fs.renameSync(tmpPath, targetPath)
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'slot'
}

/**
 * Local-disk implementation of GO's DBStorage interface.
 * Eliminates the 5 MB browser localStorage quota while staying 100% compatible
 * with ArtCharDatabase and GOOD v3 serialization.
 */
export class FileDBStorage extends SandboxStorage {
  readonly filePath: string
  private dirty = false

  constructor(filePath: string) {
    let initial: Record<string, string> = {}
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8')
      const parsed = JSON.parse(raw) as Partial<FileStorageEnvelope> & Record<string, unknown>
      if (parsed && parsed.format === 'GIAO_STORAGE' && parsed.entries && typeof parsed.entries === 'object') {
        initial = { ...parsed.entries }
      } else if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') initial[k] = v
        }
      }
    }
    super(initial, 'go')
    this.filePath = filePath
  }

  override set(key: string, value: unknown): void {
    super.set(key, value)
    this.dirty = true
  }

  override setString(key: string, value: string): void {
    super.setString(key, value)
    this.dirty = true
  }

  override remove(key: string): void {
    super.remove(key)
    this.dirty = true
  }

  override removeForKeys(shouldRemove: (key: string) => boolean): void {
    super.removeForKeys(shouldRemove)
    this.dirty = true
  }

  override clear(): void {
    super.clear()
    this.dirty = true
  }

  isDirty(): boolean {
    return this.dirty
  }

  flush(): number {
    const envelope: FileStorageEnvelope = {
      format: 'GIAO_STORAGE',
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: Object.fromEntries(this.entries),
    }
    const serialized = JSON.stringify(envelope)
    atomicWriteFileSync(this.filePath, serialized)
    this.dirty = false
    return Buffer.byteLength(serialized, 'utf-8')
  }

  toSnapshotBuffer(teams?: SavedTeamPreset[], builds?: SavedCharacterBuild[], beta?: BetaSlotOverlay): Buffer {
    const envelope: FileStorageEnvelope = {
      format: 'GIAO_STORAGE',
      version: 1,
      updatedAt: new Date().toISOString(),
      entries: Object.fromEntries(this.entries),
      ...(teams ? { teams } : {}),
      ...(builds ? { builds } : {}),
      ...(beta ? { beta } : {}),
    }
    return zlib.gzipSync(Buffer.from(JSON.stringify(envelope), 'utf-8'))
  }

  static parseSnapshotBuffer(gzBuffer: Buffer): FileStorageEnvelope {
    const json = zlib.gunzipSync(gzBuffer).toString('utf-8')
    const parsed = JSON.parse(json) as FileStorageEnvelope
    if (
      !parsed ||
      parsed.format !== 'GIAO_STORAGE' ||
      !parsed.entries ||
      typeof parsed.entries !== 'object' || Array.isArray(parsed.entries) ||
      Object.values(parsed.entries).some((v) => typeof v !== 'string')
    ) {
      throw new Error('Invalid GIAO snapshot format')
    }
    for (const key of ['teams', 'builds'] as const) {
      if (parsed[key] !== undefined && !Array.isArray(parsed[key])) throw new Error('快照列表格式损坏')
    }
    if (parsed.beta !== undefined) {
      const beta = parsed.beta
      if (!beta || !Array.isArray(beta.artifacts) || !Array.isArray(beta.characters) || !Array.isArray(beta.weapons) ||
          !beta.liveArtLocations || Array.isArray(beta.liveArtLocations) || typeof beta.liveArtLocations !== 'object' ||
          Object.values(beta.liveArtLocations).some((v) => typeof v !== 'string')) {
        throw new Error('快照 Beta 数据格式损坏')
      }
    }
    return parsed
  }

  loadFromSnapshotBuffer(gzBuffer: Buffer): {
    teams?: SavedTeamPreset[]
    builds?: SavedCharacterBuild[]
  } {
    const parsed = FileDBStorage.parseSnapshotBuffer(gzBuffer)
    this.clear()
    for (const [k, v] of Object.entries(parsed.entries)) {
      this.setString(k, v)
    }
    this.flush()
    return {
      teams: Array.isArray(parsed.teams) ? parsed.teams : undefined,
      builds: Array.isArray(parsed.builds) ? parsed.builds : [],
    }
  }
}

/**
 * Manages unlimited local database slots, gzipped snapshots, rollback, saved Team Presets,
 * and GOOD v3 I/O rooted at a configurable directory (e.g. %APPDATA%/GIAO).
 */
export class DatabaseRegistry {
  readonly rootDir: string
  readonly databasesDir: string
  readonly snapshotsDir: string
  readonly indexPath: string
  private maxSnapshotsPerSlot: number

  constructor(rootDir: string, options?: { maxSnapshotsPerSlot?: number }) {
    this.rootDir = rootDir
    this.databasesDir = path.join(rootDir, 'databases')
    this.snapshotsDir = path.join(rootDir, 'snapshots')
    this.indexPath = path.join(this.databasesDir, 'index.json')
    this.maxSnapshotsPerSlot = options?.maxSnapshotsPerSlot ?? 50
    fs.mkdirSync(this.databasesDir, { recursive: true })
    fs.mkdirSync(this.snapshotsDir, { recursive: true })
    this.ensureInitialized()
  }

  private ensureInitialized(): void {
    if (!fs.existsSync(this.indexPath)) {
      const now = new Date().toISOString()
      const defaultSlot: DatabaseSlotMeta = {
        id: 'default',
        name: '主账号存档',
        createdAt: now,
        updatedAt: now,
        artifactCount: 0,
        characterCount: 0,
        weaponCount: 0,
        sizeBytes: 0,
      }
      const index: RegistryIndex = {
        version: 1,
        activeSlotId: defaultSlot.id,
        slots: [defaultSlot],
      }
      this.writeIndex(index)
      const storage = new FileDBStorage(this.slotFilePath(defaultSlot.id))
      const db = new ArtCharDatabase(1, storage)
      db.saveStorage()
      const sizeBytes = storage.flush()
      defaultSlot.sizeBytes = sizeBytes
      this.writeIndex(index)
    }
  }

  private readIndex(): RegistryIndex {
    return JSON.parse(fs.readFileSync(this.indexPath, 'utf-8')) as RegistryIndex
  }

  private writeIndex(index: RegistryIndex): void {
    atomicWriteFileSync(this.indexPath, JSON.stringify(index, null, 2))
  }

  slotFilePath(slotId: string): string {
    return path.join(this.databasesDir, `${sanitizeId(slotId)}.json`)
  }

  /** Read-only: never creates, rewrites or moves the file. */
  inspectSlotFile(slotId: string): SlotFileStatus {
    const filePath = this.slotFilePath(slotId)
    if (!fs.existsSync(filePath)) {
      const meta = this.readIndex().slots.find((s) => s.id === slotId)
      const hadData = !!meta && ((meta.artifactCount ?? 0) > 0 || (meta.characterCount ?? 0) > 0 || (meta.weaponCount ?? 0) > 0)
      return hadData ? { kind: 'missing', filePath, message: 'Inventory file not found' } : { kind: 'ok', filePath }
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
    } catch (e) {
      return { kind: 'corrupt', filePath, message: e instanceof Error ? e.message : String(e) }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { kind: 'corrupt', filePath, message: 'Inventory file is not a JSON object' }
    }
    const obj = parsed as Record<string, unknown>
    if (obj.format === 'GIAO_STORAGE') {
      const entries = obj.entries
      if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.values(entries).some((v) => typeof v !== 'string')) {
        return { kind: 'corrupt', filePath, message: 'Inventory file has invalid entries' }
      }
    }
    return { kind: 'ok', filePath }
  }

  teamsFilePath(slotId: string): string {
    return path.join(this.databasesDir, `teams_${sanitizeId(slotId)}.json`)
  }

  buildsFilePath(slotId: string): string {
    return path.join(this.databasesDir, `builds_${sanitizeId(slotId)}.json`)
  }

  private slotSnapshotsDir(slotId: string): string {
    return path.join(this.snapshotsDir, sanitizeId(slotId))
  }

  getActiveSlotId(): string {
    return this.readIndex().activeSlotId
  }

  setActiveSlotId(slotId: string): void {
    const index = this.readIndex()
    if (!index.slots.some((s) => s.id === slotId)) {
      throw new Error(`Database slot not found: ${slotId}`)
    }
    index.activeSlotId = slotId
    this.writeIndex(index)
  }

  listSlots(): DatabaseSlotMeta[] {
    return this.readIndex().slots
  }

  createSlot(name: string): DatabaseSlotMeta {
    const index = this.readIndex()
    const id = `slot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const now = new Date().toISOString()
    const storage = new FileDBStorage(this.slotFilePath(id))
    const db = new ArtCharDatabase(1, storage)
    db.saveStorage()
    const sizeBytes = storage.flush()
    const meta: DatabaseSlotMeta = {
      id,
      name: name.trim() || '新建存档',
      createdAt: now,
      updatedAt: now,
      artifactCount: 0,
      characterCount: 0,
      weaponCount: 0,
      sizeBytes,
    }
    index.slots.push(meta)
    this.writeIndex(index)
    return meta
  }

  renameSlot(slotId: string, newName: string): DatabaseSlotMeta {
    const index = this.readIndex()
    const slot = index.slots.find((s) => s.id === slotId)
    if (!slot) throw new Error(`Database slot not found: ${slotId}`)
    slot.name = newName.trim() || slot.name
    slot.updatedAt = new Date().toISOString()
    this.writeIndex(index)
    return slot
  }

  deleteSlot(slotId: string): void {
    const index = this.readIndex()
    if (index.slots.length <= 1) {
      throw new Error('Cannot delete the last remaining database slot')
    }
    const idx = index.slots.findIndex((s) => s.id === slotId)
    if (idx < 0) throw new Error(`Database slot not found: ${slotId}`)
    index.slots.splice(idx, 1)
    if (index.activeSlotId === slotId) {
      index.activeSlotId = index.slots[0]!.id
    }
    this.writeIndex(index)
    const file = this.slotFilePath(slotId)
    if (fs.existsSync(file)) fs.unlinkSync(file)
    const teamsFile = this.teamsFilePath(slotId)
    if (fs.existsSync(teamsFile)) fs.unlinkSync(teamsFile)
    const buildsFile = this.buildsFilePath(slotId)
    if (fs.existsSync(buildsFile)) fs.unlinkSync(buildsFile)
  }

  openSlot(slotId?: string): { slotId: string; db: ArtCharDatabase; storage: FileDBStorage } {
    const targetId = slotId ?? this.getActiveSlotId()
    const index = this.readIndex()
    if (!index.slots.some((s) => s.id === targetId)) {
      throw new Error(`Database slot not found: ${targetId}`)
    }
    const storage = new FileDBStorage(this.slotFilePath(targetId))
    const db = new ArtCharDatabase(1, storage)
    return { slotId: targetId, db, storage }
  }

  saveSlot(slotId: string, db: ArtCharDatabase, storage: FileDBStorage): DatabaseSlotMeta {
    db.saveStorage()
    const sizeBytes = storage.flush()
    const index = this.readIndex()
    const slot = index.slots.find((s) => s.id === slotId)
    if (!slot) throw new Error(`Database slot not found: ${slotId}`)
    slot.updatedAt = new Date().toISOString()
    slot.artifactCount = db.arts.values.length
    slot.characterCount = db.chars.values.length
    slot.weaponCount = db.weapons.values.length
    slot.sizeBytes = sizeBytes
    this.writeIndex(index)
    return slot
  }

  listTeams(slotId?: string): SavedTeamPreset[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const file = this.teamsFilePath(targetId)
    if (!fs.existsSync(file)) return []
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown
      if (!Array.isArray(parsed) || parsed.some(t => !t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.name !== 'string')) {
        throw new Error('配队列表结构无效')
      }
      return parsed as SavedTeamPreset[]
    } catch (error) {
      throw new Error(`配队文件读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：${file}（${String(error)}）`)
    }
  }

  private writeTeams(slotId: string, teams: SavedTeamPreset[]): void {
    atomicWriteFileSync(this.teamsFilePath(slotId), JSON.stringify(teams, null, 2))
  }

  saveTeam(preset: Omit<SavedTeamPreset, 'id' | 'updatedAt'> & { id?: string }, slotId?: string): SavedTeamPreset[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const teams = this.listTeams(targetId)
    const now = new Date().toISOString()
    const id = preset.id || `team_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const full: SavedTeamPreset = {
      ...preset,
      id,
      name: preset.name.trim() || '未命名配队',
      updatedAt: now,
    }
    const idx = teams.findIndex((t) => t.id === id)
    if (idx >= 0) {
      teams[idx] = full
    } else {
      teams.unshift(full)
    }
    this.writeTeams(targetId, teams)
    return teams
  }

  syncCharacterTeams(slotId: string, key: string, options: { profile?: ICharacter; equipped?: boolean }): void {
    this.writeTeams(slotId, this.listTeams(slotId).map(t => syncTeamCharacter(t, key, options)))
    if(options.profile) {
      const index=this.readIndex(),slot=index.slots.find(s=>s.id===slotId)!
      slot.sharedCharacterKeys=[...new Set([...(slot.sharedCharacterKeys??[]),key])]
      this.writeIndex(index)
    }
  }

  /** One-time adoption of previously team-local profiles, protected by a full snapshot. */
  adoptSharedCharacterDefaults(slotId: string, knownKeys: ReadonlySet<string>): void {
    const teams=this.listTeams(slotId)
    const done=new Set(this.readIndex().slots.find(s=>s.id===slotId)?.sharedCharacterKeys??[])
    const keys=new Set(teams.flatMap(t=>[t.charKey,...t.teammates.map(m=>m?.charKey),...(t.rosterSlots??[]).map(m=>m?.charKey)]).filter((k):k is string=>!!k))
    const profiles=[...keys].filter(k=>knownKeys.has(k)&&!done.has(k)).map(k=>resolveCharacterDefaults(k,[],teams)).filter((p):p is ICharacter=>!!p)
    if(!profiles.length)return
    this.createSnapshot(slotId,'pre_shared_character_defaults')
    const {db,storage}=this.openSlot(slotId)
    let updatedTeams=teams
    for(const profile of profiles) {
      if(LIVE_CHAR_SET.has(profile.key))db.chars.set(profile.key,profile)
      else this.upsertBetaCharacter(slotId,profile as ICachedCharacter)
      updatedTeams=updatedTeams.map(t=>syncTeamCharacter(t,profile.key,{profile}))
    }
    this.saveSlot(slotId,db,storage)
    this.writeTeams(slotId,updatedTeams)
    const index=this.readIndex(),slot=index.slots.find(s=>s.id===slotId)!
    slot.sharedCharacterKeys=[...new Set([...(slot.sharedCharacterKeys??[]),...profiles.map(p=>p.key)])]
    this.writeIndex(index)
  }

  deleteTeam(teamId: string, slotId?: string): SavedTeamPreset[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const teams = this.listTeams(targetId).filter((t) => t.id !== teamId)
    this.writeTeams(targetId, teams)
    return teams
  }

  listBuilds(slotId?: string): SavedCharacterBuild[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const file = this.buildsFilePath(targetId)
    if (!fs.existsSync(file)) return []
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as unknown
      if (!Array.isArray(parsed) || parsed.some(b => !b || typeof b !== 'object' || typeof b.id !== 'string' || typeof b.name !== 'string' || !b.artifactIds || typeof b.artifactIds !== 'object')) throw new Error('配装方案列表结构无效')
      return parsed as SavedCharacterBuild[]
    } catch (error) {
      throw new Error(`配装方案文件读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：${file}（${String(error)}）`)
    }
  }

  private writeBuilds(slotId: string, builds: SavedCharacterBuild[]): void {
    atomicWriteFileSync(this.buildsFilePath(slotId), JSON.stringify(builds, null, 2))
  }

  saveBuild(
    build: Omit<SavedCharacterBuild, 'id' | 'updatedAt'> & { id?: string },
    slotId?: string
  ): SavedCharacterBuild[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const builds = this.listBuilds(targetId)
    const now = new Date().toISOString()
    const id = build.id || `build_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
    const full: SavedCharacterBuild = {
      ...build,
      id,
      name: build.name.trim() || '未命名方案',
      updatedAt: now,
    }
    const idx = builds.findIndex((b) => b.id === id)
    if (idx >= 0) {
      builds[idx] = full
    } else {
      builds.unshift(full)
    }
    this.writeBuilds(targetId, builds)
    return builds
  }

  deleteBuild(buildId: string, slotId?: string): SavedCharacterBuild[] {
    const targetId = slotId ?? this.getActiveSlotId()
    const builds = this.listBuilds(targetId).filter((b) => b.id !== buildId)
    this.writeBuilds(targetId, builds)
    return builds
  }

  createSnapshot(
    slotId: string,
    reason = 'manual',
    protectedSnapshotIds?: ReadonlySet<string>,
    preserveDamagedTeams = false
  ): SnapshotMeta {
    const { db, storage } = this.openSlot(slotId)
    let teams: SavedTeamPreset[]
    try { teams = this.listTeams(slotId) } catch(error) {
      if (!preserveDamagedTeams) throw error
      const source = this.teamsFilePath(slotId)
      fs.copyFileSync(source, `${source}.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}.bak`, fs.constants.COPYFILE_EXCL)
      teams = []
    }
    const preserve = <T>(load: () => T, source: string, empty: T): T => {
      try { return load() } catch (error) {
        if (!preserveDamagedTeams) throw error
        fs.copyFileSync(source, `${source}.corrupt-${Date.now()}-${Math.random().toString(36).slice(2)}.bak`, fs.constants.COPYFILE_EXCL)
        return empty
      }
    }
    const builds = preserve(() => this.listBuilds(slotId), this.buildsFilePath(slotId), [])
    const beta = preserve(() => this.getSlotBetaOverlay(slotId), this.betaOverlayFilePath(slotId), { artifacts: [], characters: [], weapons: [], liveArtLocations: {} })
    const dir = this.slotSnapshotsDir(slotId)
    fs.mkdirSync(dir, { recursive: true })
    const now = new Date()
    const stamp = now.toISOString().replace(/[:.]/g, '-')
    const safeReason = sanitizeId(reason)
    const id = `${stamp}_${safeReason}`
    const gzPath = path.join(dir, `${id}.json.gz`)
    const metaPath = path.join(dir, `${id}.meta.json`)
    const buf = storage.toSnapshotBuffer(teams, builds, beta)
    atomicWriteFileSync(gzPath, buf)
    const meta: SnapshotMeta = {
      id,
      slotId,
      reason,
      createdAt: now.toISOString(),
      sizeBytes: buf.byteLength,
      artifactCount: db.arts.values.length,
      characterCount: db.chars.values.length,
      weaponCount: db.weapons.values.length,
    }
    atomicWriteFileSync(metaPath, JSON.stringify(meta, null, 2))
    this.pruneOldSnapshots(slotId, protectedSnapshotIds)
    return meta
  }

  listSnapshots(slotId: string): SnapshotMeta[] {
    const dir = this.slotSnapshotsDir(slotId)
    if (!fs.existsSync(dir)) return []
    const metas: SnapshotMeta[] = []
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.meta.json')) continue
      try {
        metas.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8')) as SnapshotMeta)
      } catch {
        // Ignore corrupted sidecar metadata
      }
    }
    return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  restoreSnapshot(
    slotId: string,
    snapshotId: string
  ): { safetySnapshot: SnapshotMeta | null; restoredSlot: DatabaseSlotMeta; betaRestored: boolean; preservedDamagedFile?: string } {
    const dir = this.slotSnapshotsDir(slotId)
    const gzPath = path.join(dir, `${snapshotId}.json.gz`)
    if (!fs.existsSync(gzPath)) {
      throw new Error(`Snapshot not found: ${snapshotId}`)
    }
    const targetBuf = fs.readFileSync(gzPath)
    // Validate snapshot integrity BEFORE creating pre_rollback or mutating slot storage
    const validated = FileDBStorage.parseSnapshotBuffer(targetBuf)

    // A readable slot gets its pre_rollback safety snapshot as always. A damaged slot cannot be snapshotted:
    // a corrupt file is moved aside byte-for-byte (never deleted), and a missing one has nothing to keep.
    const status = this.inspectSlotFile(slotId)
    let safetySnapshot: SnapshotMeta | null = null
    let preservedDamagedFile: string | undefined
    if (status.kind === 'ok') {
      safetySnapshot = this.createSnapshot(slotId, 'pre_rollback', new Set([snapshotId]), true)
    } else if (status.kind === 'corrupt') {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      preservedDamagedFile = `${status.filePath}.corrupt-${stamp}-${Math.random().toString(36).slice(2, 8)}.bak`
      fs.renameSync(status.filePath, preservedDamagedFile)
    }
    const storage = new FileDBStorage(this.slotFilePath(slotId))
    const { teams, builds } = storage.loadFromSnapshotBuffer(targetBuf)
    if (teams !== undefined) {
      this.writeTeams(slotId, teams)
    }
    if (builds !== undefined) {
      this.writeBuilds(slotId, builds)
    }
    if (validated.beta !== undefined) this.saveSlotBetaOverlay(slotId, validated.beta)
    const db = new ArtCharDatabase(1, storage)
    const restoredSlot = this.saveSlot(slotId, db, storage)
    return { safetySnapshot, restoredSlot, betaRestored: validated.beta !== undefined, ...(preservedDamagedFile ? { preservedDamagedFile } : {}) }
  }

  exportGOOD(slotId?: string): ExportedGiaoGOOD {
    const targetId = slotId ?? this.getActiveSlotId()
    const { db } = this.openSlot(targetId)
    const base = db.exportGOOD()
    const teams = this.listTeams(targetId)
    const builds = this.listBuilds(targetId)
    const beta = this.getSlotBetaOverlay(targetId)
    const slotMeta = this.listSlots().find((s) => s.id === targetId)

    // Synthesize real equipped weapons from saved teams when the underlying DB only holds 1-star placeholders.
    const teamWeaponByLoc = new Map<string, IWeapon>()
    const recordMemberWeapon = (
      charKey: string | undefined,
      weaponKey: string | undefined,
      weaponLevel: number | undefined,
      refinement: number | undefined,
      weaponAscension?: number
    ) => {
      if (!charKey || !weaponKey) return
      if (!LIVE_CHAR_SET.has(charKey) || !LIVE_WEAPON_SET.has(weaponKey)) return
      if (DUMMY_ONE_STAR_WEAPONS.has(weaponKey)) return
      const loc = charKeyToLocCharKey(charKey as CharacterKey)
      if (teamWeaponByLoc.has(loc)) return
      const level = Math.max(1, Math.min(90, Math.round(weaponLevel ?? 90)))
      const ref = Math.max(1, Math.min(5, Math.round(refinement ?? 1))) as 1 | 2 | 3 | 4 | 5
      teamWeaponByLoc.set(loc, {
        key: weaponKey as WeaponKey,
        level,
        ascension: !Number.isFinite(weaponAscension) ? inferWeaponAscension(level) : Math.max(inferWeaponAscension(level), Math.min(level >= 80 ? 6 : level >= 70 ? 5 : level >= 60 ? 4 : level >= 50 ? 3 : level >= 40 ? 2 : level >= 20 ? 1 : 0, Math.floor(weaponAscension!))) as IWeapon['ascension'],
        refinement: ref,
        location: loc,
        lock: false,
      })
    }

    for (const t of teams) {
      if (Array.isArray(t.rosterSlots) && t.rosterSlots.length > 0) {
        for (const rs of t.rosterSlots) {
          if (rs) recordMemberWeapon(rs.charKey, rs.weaponKey, rs.weaponLevel, rs.refinement, rs.weaponAscension)
        }
      } else {
        recordMemberWeapon(t.charKey, t.weaponKey, t.weaponLevel, t.refinement, t.weaponAscension)
        for (const mate of t.teammates ?? []) {
          if (mate) recordMemberWeapon(mate.charKey, mate.weaponKey, mate.weaponLevel, mate.refinement, mate.weaponAscension)
        }
      }
    }

    const baseWeapons = base.weapons ?? []
    const realWeaponLocs = new Set<string>()
    for (const w of baseWeapons) {
      if (w.location && !isDummyOneStarWeapon(w)) {
        realWeaponLocs.add(w.location)
      }
    }
    const enrichedWeapons: IWeapon[] = baseWeapons.filter(
      (w) => !(w.location && isDummyOneStarWeapon(w) && teamWeaponByLoc.has(w.location))
    )
    for (const [loc, wep] of teamWeaponByLoc.entries()) {
      if (!realWeaponLocs.has(loc)) {
        enrichedWeapons.push(wep)
      }
    }

    const hasBeta =
      beta.artifacts.length > 0 ||
      beta.characters.length > 0 ||
      beta.weapons.length > 0 ||
      Object.keys(beta.liveArtLocations).length > 0

    const giao: GiaoGoodExtension = {
      version: 1,
      ...(slotMeta?.name ? { slotName: slotMeta.name } : {}),
      teams,
      builds,
      ...(hasBeta ? { beta } : {}),
    }

    return {
      ...base,
      weapons: enrichedWeapons,
      giao,
    }
  }

  importGOODIntoNewSlot(rawPayload: unknown, slotName?: string): ImportGoodNewSlotResult {
    const validation = validateIncomingGOOD(rawPayload)
    if (!validation.valid || !validation.data) {
      const detail = validation.errors.slice(0, 3).map((e) => `${e.path}: ${e.message}`).join('; ')
      throw new Error(`不是合法的 GOOD 格式文件: ${detail}`)
    }
    const good = validation.data
    const giao = extractGiaoGoodExtension(rawPayload)
    const targetName = slotName?.trim() || giao?.slotName?.trim() || '导入存档'
    const previousActiveId = this.getActiveSlotId()
    const createdSlot = this.createSlot(targetName)
    try {
      const { db, storage } = this.openSlot(createdSlot.id)
      const artifactIds = new Map<string, string>()
      const rawArts = (rawPayload as { artifacts?: Array<{ id?: unknown }> }).artifacts ?? []
      for (const [index, art] of (good.artifacts ?? []).entries()) {
        const oldId = rawArts[index]?.id
        if (typeof oldId === 'string' && artifactIds.has(oldId)) throw new Error('导入数据存在重复的圣遗物编号')
        const id = db.arts.new(art)
        if (typeof oldId === 'string') artifactIds.set(oldId, id)
      }
      for (const ch of good.characters ?? []) {
        db.chars.set(ch.key, ch)
      }
      if (good.weapons?.length) {
        mergeIncomingWeapons(db, good.weapons)
      }
      const updatedSlot = this.saveSlot(createdSlot.id, db, storage)
      const teams = giao?.teams ?? []
      const betaIds = new Set(giao?.beta?.artifacts.map(a => a.id) ?? [])
      const remapId = (id: string) => artifactIds.get(id) ?? (betaIds.has(id) ? id : '')
      const builds = (giao?.builds ?? []).map(b => ({ ...b, artifactIds: Object.fromEntries(
        Object.entries(b.artifactIds ?? {}).map(([slot, id]) => [slot, remapId(id)])
      ) as SavedCharacterBuild['artifactIds'] }))
      if (teams.length > 0) this.writeTeams(createdSlot.id, teams)
      if (builds.length > 0) this.writeBuilds(createdSlot.id, builds)
      if (giao?.beta) this.saveSlotBetaOverlay(createdSlot.id, { ...giao.beta, liveArtLocations: Object.fromEntries(
        Object.entries(giao.beta.liveArtLocations).flatMap(([oldId, loc]) => artifactIds.has(oldId) ? [[artifactIds.get(oldId)!, loc]] : [])
      ) })
      this.setActiveSlotId(createdSlot.id)
      return {
        slot: updatedSlot,
        artifactCount: good.artifacts?.length ?? 0,
        characterCount: good.characters?.length ?? 0,
        weaponCount: db.weapons.values.length,
        teamCount: teams.length,
        buildCount: builds.length,
      }
    } catch (error) {
      try {
        this.setActiveSlotId(previousActiveId)
        this.deleteSlot(createdSlot.id)
      } catch {
        // ignore rollback cleanup failure
      }
      throw error
    }
  }

  betaOverlayFilePath(slotId: string): string {
    return path.join(this.databasesDir, `beta_${sanitizeId(slotId)}.json`)
  }

  getSlotBetaOverlay(slotId?: string): BetaSlotOverlay {
    const id = slotId ?? this.getActiveSlotId()
    const filePath = this.betaOverlayFilePath(id)
    if (!fs.existsSync(filePath)) {
      return { artifacts: [], characters: [], weapons: [], liveArtLocations: {} }
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<BetaSlotOverlay>
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.artifacts) || !Array.isArray(parsed.characters) || !Array.isArray(parsed.weapons) ||
          !parsed.liveArtLocations || typeof parsed.liveArtLocations !== 'object' || Array.isArray(parsed.liveArtLocations) ||
          parsed.artifacts.some(a => !a || typeof a.id !== 'string' || typeof a.setKey !== 'string') ||
          parsed.characters.some(c => !c || typeof c.key !== 'string') || parsed.weapons.some(w => !w || typeof w.id !== 'string' || typeof w.key !== 'string') ||
          Object.values(parsed.liveArtLocations).some(loc => typeof loc !== 'string')) throw new Error('Beta 库存结构无效')
      return {
        artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
        characters: Array.isArray(parsed.characters) ? parsed.characters : [],
        weapons: Array.isArray(parsed.weapons) ? parsed.weapons : [],
        liveArtLocations:
          parsed.liveArtLocations && typeof parsed.liveArtLocations === 'object'
            ? parsed.liveArtLocations
            : {},
      }
    } catch (error) {
      throw new Error(`Beta 数据读取失败，已阻止覆盖保存，请从快照恢复。原文件已保留：${filePath}（${String(error)}）`)
    }
  }

  saveSlotBetaOverlay(slotId: string, overlay: BetaSlotOverlay): void {
    const filePath = this.betaOverlayFilePath(slotId)
    const isEmpty =
      overlay.artifacts.length === 0 &&
      overlay.characters.length === 0 &&
      overlay.weapons.length === 0 &&
      Object.keys(overlay.liveArtLocations).length === 0
    if (isEmpty) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
      return
    }
    atomicWriteFileSync(filePath, JSON.stringify(overlay, null, 2))
  }

  upsertBetaArtifact(slotId: string, art: ICachedArtifact): void {
    const ov = this.getSlotBetaOverlay(slotId)
    const idx = ov.artifacts.findIndex((a) => a.id === art.id)
    if (idx >= 0) ov.artifacts[idx] = art
    else ov.artifacts.push(art)
    this.saveSlotBetaOverlay(slotId, ov)
  }

  deleteBetaArtifact(slotId: string, id: string): boolean {
    const ov = this.getSlotBetaOverlay(slotId)
    const next = ov.artifacts.filter((a) => a.id !== id)
    if (next.length === ov.artifacts.length) return false
    ov.artifacts = next
    this.saveSlotBetaOverlay(slotId, ov)
    return true
  }

  upsertBetaCharacter(slotId: string, char: ICachedCharacter): void {
    const ov = this.getSlotBetaOverlay(slotId)
    const idx = ov.characters.findIndex((c) => c.key === char.key)
    if (idx >= 0) ov.characters[idx] = char
    else ov.characters.push(char)
    this.saveSlotBetaOverlay(slotId, ov)
  }

  upsertBetaWeapon(slotId: string, wep: ICachedWeapon): void {
    const ov = this.getSlotBetaOverlay(slotId)
    const idx = ov.weapons.findIndex((w) => w.id === wep.id)
    if (idx >= 0) ov.weapons[idx] = wep
    else ov.weapons.push(wep)
    this.saveSlotBetaOverlay(slotId, ov)
  }

  setLiveArtBetaLocation(slotId: string, artId: string, betaCharLoc: string): void {
    const ov = this.getSlotBetaOverlay(slotId)
    if (betaCharLoc) {
      ov.liveArtLocations[artId] = betaCharLoc
    } else {
      delete ov.liveArtLocations[artId]
    }
    this.saveSlotBetaOverlay(slotId, ov)
  }

  /**
   * Hands built-in content back to GO once GO officially supports it. Every overlay entry whose key GO
   * now knows (character / weapon / artifact set) and the built-in content no longer claims is moved into
   * the slot's main database; artifact IDs change, so saved builds and team exclusions are remapped. A
   * `pre_content_handover` snapshot is taken first. Entries GO does not know stay in the overlay. Returns
   * null when the slot has nothing to hand over (or cannot be read safely; it is then left untouched).
   */
  handOverOfficialContent(
    slotId: string,
    activeKeys: { characters: ReadonlySet<string>; weapons: ReadonlySet<string>; artifactSets: ReadonlySet<string> } | null
  ): { characters: number; weapons: number; artifacts: number; equipped: number } | null {
    const retiredChar = (key: string) => LIVE_CHAR_SET.has(key) && !activeKeys?.characters.has(key)
    const retiredWeapon = (key: string) => LIVE_WEAPON_SET.has(key) && !activeKeys?.weapons.has(key)
    const retiredSet = (key: string) => LIVE_ARTIFACT_SET_SET.has(key) && !activeKeys?.artifactSets.has(key)
    const goLocation = (loc: string | undefined) => !!loc && LIVE_LOCATION_SET.has(loc)
    let ov: BetaSlotOverlay
    try {
      if (this.inspectSlotFile(slotId).kind !== 'ok') return null
      ov = this.getSlotBetaOverlay(slotId)
    } catch {
      return null
    }
    const chars = ov.characters.filter((c) => retiredChar(c.key))
    const weps = ov.weapons.filter((w) => retiredWeapon(w.key))
    const arts = ov.artifacts.filter((a) => retiredSet(a.setKey))
    const equipped = Object.entries(ov.liveArtLocations).filter(([, loc]) => goLocation(loc))
    if (chars.length + weps.length + arts.length + equipped.length === 0) return null

    const { db, storage } = this.openSlot(slotId)
    const strip = <T extends { id?: string }>(item: T): Omit<T, 'id'> => {
      const { id: _id, ...rest } = item
      return rest
    }
    // Only what GO accepts leaves the overlay; anything its validation rejects stays where it was.
    const handedChars = new Set<string>()
    for (const c of chars) {
      if (!db.chars.get(c.key as CharacterKey)) db.chars.set(c.key as CharacterKey, c as unknown as ICharacter)
      if (db.chars.get(c.key as CharacterKey)) handedChars.add(c.key)
    }
    const handedWepIds = new Set<string>()
    for (const w of weps) {
      const location = goLocation(w.location) ? w.location : ''
      const newId = db.weapons.new({ ...strip(w), location } as unknown as IWeapon)
      if (newId && db.weapons.get(newId)) handedWepIds.add(w.id)
    }
    const idMap = new Map<string, string>()
    const nextLiveLocations: Record<string, string> = {}
    for (const a of arts) {
      const stillBeta = !!a.location && !goLocation(a.location)
      const newId = db.arts.new({ ...strip(a), location: stillBeta ? '' : a.location } as unknown as IArtifact)
      if (!newId || !db.arts.get(newId)) continue
      idMap.set(a.id, newId)
      if (stillBeta) nextLiveLocations[newId] = a.location
    }
    for (const [artId, loc] of equipped) {
      const live = db.arts.get(artId)
      if (live) db.arts.set(artId, { ...live, location: loc as IArtifact['location'] })
    }
    if (handedChars.size + handedWepIds.size + idMap.size + equipped.length === 0) return null
    // The slot file on disk is still untouched here, so this snapshot is the pre-handover state.
    this.createSnapshot(slotId, 'pre_content_handover')
    this.saveSlot(slotId, db, storage)

    const handedArtIds = new Set(idMap.keys())
    this.saveSlotBetaOverlay(slotId, {
      characters: ov.characters.filter((c) => !handedChars.has(c.key)),
      weapons: ov.weapons.filter((w) => !handedWepIds.has(w.id)),
      artifacts: ov.artifacts.filter((a) => !handedArtIds.has(a.id)),
      liveArtLocations: {
        ...Object.fromEntries(Object.entries(ov.liveArtLocations).filter(([, loc]) => !goLocation(loc))),
        ...nextLiveLocations,
      },
    })

    if (idMap.size > 0) {
      const remap = (id: string) => idMap.get(id) ?? id
      try {
        const builds = this.listBuilds(slotId)
        if (builds.some((b) => Object.values(b.artifactIds ?? {}).some((id) => idMap.has(id)))) {
          this.writeBuilds(slotId, builds.map((b) => ({
            ...b,
            artifactIds: Object.fromEntries(Object.entries(b.artifactIds ?? {}).map(([slot, id]) => [slot, remap(id)])) as SavedCharacterBuild['artifactIds'],
          })))
        }
      } catch {
        // A damaged builds file is left for the user to restore from the snapshot above.
      }
      try {
        const teams = this.listTeams(slotId)
        if (teams.some((t) => t.excludeArtifactIds?.some((id) => idMap.has(id)))) {
          this.writeTeams(slotId, teams.map((t) => (t.excludeArtifactIds ? { ...t, excludeArtifactIds: t.excludeArtifactIds.map(remap) } : t)))
        }
      } catch {
        // Same as above.
      }
    }
    return { characters: handedChars.size, weapons: handedWepIds.size, artifacts: idMap.size, equipped: equipped.length }
  }

  /**
   * When `activeBetaKeys` is null (no `beta/` folder), removes all Beta overlay files
   * and prunes saved teams referencing non-live characters/weapons, while leaving all
   * live artifacts in `ArtCharDatabase` completely intact.
   */
  cleanupBetaResidueIfNoPack(
    activeBetaKeys: {
      characters: ReadonlySet<string>
      weapons: ReadonlySet<string>
      artifactSets: ReadonlySet<string>
    } | null,
    explicitSlotId?: string
  ): void {
    if (activeBetaKeys !== null) return
    for (const slot of this.listSlots().filter((s) => !explicitSlotId || s.id === explicitSlotId)) {
      const ovPath = this.betaOverlayFilePath(slot.id)
      if (fs.existsSync(ovPath)) {
        fs.unlinkSync(ovPath)
      }
      const teamsPath = this.teamsFilePath(slot.id)
      if (fs.existsSync(teamsPath)) {
        try {
          const teams = JSON.parse(fs.readFileSync(teamsPath, 'utf-8')) as SavedTeamPreset[]
          if (Array.isArray(teams)) {
            const isValidTeam = (t: SavedTeamPreset) => {
              if (!LIVE_CHAR_SET.has(t.charKey) || !LIVE_WEAPON_SET.has(t.weaponKey)) return false
              for (const mate of t.teammates ?? []) {
                if (!mate) continue
                if (!LIVE_CHAR_SET.has(mate.charKey) || !LIVE_WEAPON_SET.has(mate.weaponKey)) {
                  return false
                }
              }
              for (const rs of t.rosterSlots ?? []) {
                if (!rs) continue
                if (!LIVE_CHAR_SET.has(rs.charKey) || !LIVE_WEAPON_SET.has(rs.weaponKey)) {
                  return false
                }
              }
              return true
            }
            const filtered = teams.filter(isValidTeam)
            if (filtered.length !== teams.length) {
              atomicWriteFileSync(teamsPath, JSON.stringify(filtered, null, 2))
            }
          }
        } catch {
          // Ignore malformed teams file
        }
      }
      const buildsPath = this.buildsFilePath(slot.id)
      if (fs.existsSync(buildsPath)) {
        try {
          const builds = JSON.parse(fs.readFileSync(buildsPath, 'utf-8')) as SavedCharacterBuild[]
          if (Array.isArray(builds)) {
            const filteredBuilds = builds.filter((b) => {
              if (!LIVE_CHAR_SET.has(b.charKey) || !LIVE_WEAPON_SET.has(b.weaponKey)) return false
              return !Object.values(b.artifactIds ?? {}).some((aid) => aid.startsWith('beta_art_'))
            })
            if (filteredBuilds.length !== builds.length) {
              atomicWriteFileSync(buildsPath, JSON.stringify(filteredBuilds, null, 2))
            }
          }
        } catch {
          // Ignore malformed builds file
        }
      }
    }
  }

  private pruneOldSnapshots(slotId: string, protectedSnapshotIds?: ReadonlySet<string>): void {
    const snaps = this.listSnapshots(slotId)
    if (snaps.length <= this.maxSnapshotsPerSlot) return
    const dir = this.slotSnapshotsDir(slotId)
    let excess = snaps.length - this.maxSnapshotsPerSlot
    // Remove oldest non-protected snapshots first (listSnapshots is sorted newest -> oldest)
    for (let i = snaps.length - 1; i >= 0 && excess > 0; i--) {
      const old = snaps[i]!
      if (protectedSnapshotIds?.has(old.id)) continue
      const gz = path.join(dir, `${old.id}.json.gz`)
      const meta = path.join(dir, `${old.id}.meta.json`)
      if (fs.existsSync(gz)) fs.unlinkSync(gz)
      if (fs.existsSync(meta)) fs.unlinkSync(meta)
      excess--
    }
  }
}
