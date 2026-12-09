import { getGameNames, computeArtifactDiff, applyArtifactDiff, validateIncomingGOOD, type IArtifact, type IWeapon, type IGOOD, type ICachedArtifact, type ArtifactDiffSummary, type ArtifactDiffItem, type ApplyDiffOptions, type ArtCharDatabase, type FileDBStorage } from '@giao/go-bridge';
export interface CaptureRoll {
    affixId: number;
    key: string;
    value: number;
}
export interface CaptureArtifact {
    gameId: string;
    rollRecords: CaptureRoll[];
}
export interface CaptureBundle {
    accountKey: string;
    good: IGOOD;
    artifacts: CaptureArtifact[];
    weapons: string[];
    ignoredCharacterKeys?: string[];
}
export function filterCaptureBundle(bundle: CaptureBundle, minLevel: number): CaptureBundle {
    if (!Number.isInteger(minLevel) || minLevel < 0 || minLevel > 20) throw new Error('圣遗物最低等级需为 0–20');
    const indices = bundle.artifacts.map((_, i) => i).filter(i => bundle.good.artifacts![i]!.level >= minLevel);
    return {...bundle, good:{...bundle.good, artifacts:indices.map(i => bundle.good.artifacts![i]!)}, artifacts:indices.map(i => bundle.artifacts[i]!)};
}
interface ArtifactBinding {
    id: string;
    signature: string;
    records: CaptureRoll[];
}
interface CaptureMetadata {
    version: 1;
    accountKey: string;
    artifacts: Record<string, ArtifactBinding>;
    weapons: Record<string, string>;
}
const storageKey = 'giao_capture_v1';
export function artifactSignature(a: IArtifact): string {
    return JSON.stringify([a.setKey, a.slotKey, a.rarity, a.mainStatKey, a.level, a.substats.filter(s => s.key).map(s => [s.key, s.value]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
}
function readMetadata(storage: FileDBStorage): CaptureMetadata | undefined {
    const raw = storage.getString(storageKey);
    if (!raw)
        return;
    const data = JSON.parse(raw) as CaptureMetadata;
    if (data.version !== 1 || !data.accountKey || !data.artifacts || !data.weapons)
        throw new Error('抓包身份记录损坏，请恢复快照后重试');
    return data;
}
function gameId(entry: unknown, path: string): string {
    const record = entry as {gameId?:unknown; game_id?:unknown};
    const value = record.gameId ?? record.game_id;
    if(record.gameId!==undefined && record.game_id!==undefined && record.gameId!==record.game_id)
        throw new Error(`${path} 的 gameId 与 game_id 不一致，请重新采集`);
    if(typeof value!=='string' || !/^\d{1,20}$/.test(value) || BigInt(value)===0n || BigInt(value)>18446744073709551615n)
        throw new Error(`${path}.gameId 物品标识无效：${JSON.stringify(value)??'缺失'}（需要有效的 64 位十进制字符串）`);
    return value;
}
// These records are outside the ordinary Genshin build model. Keep their items in the backpack.
const previewCharacterKeys = new Set(['Manekin','Manekina','UGCOfficialMale','UGCOfficialFemale']);
function prepareCaptureGood(input: unknown): {good: unknown; ignoredCharacterKeys:string[]} {
    if(!input || typeof input!=='object' || Array.isArray(input))return {good:input,ignoredCharacterKeys:[]};
    const source=input as Record<string,unknown>;
    if(!Array.isArray(source.characters))return {good:input,ignoredCharacterKeys:[]};
    const ignoredCharacterKeys=source.characters.filter(c=>c&&previewCharacterKeys.has(c.key)).map(c=>String(c.key));
    const ignored=new Set(ignoredCharacterKeys);
    const equipment=(items:unknown)=>Array.isArray(items)?items.map(item=>item&&ignored.has(item.location)?{...item,location:''}:item):items;
    return {good:{...source,characters:source.characters.filter(c=>!c||!ignored.has(c.key)),
        weapons:equipment(source.weapons),artifacts:equipment(source.artifacts)},ignoredCharacterKeys};
}
function captureValidationDetail(good:unknown,errors:{path:string;message:string}[]):string {
    return errors.slice(0,5).map(error=>{
        const actual=error.path.split('.').reduce<unknown>((value,key)=>value&&typeof value==='object'?(value as Record<string,unknown>)[key]:undefined,good);
        const displayed=JSON.stringify(actual)??'缺失';
        const reason=error.message.startsWith('Invalid option')?'无法识别的名称或类型':error.message.slice(0,160);
        return `${error.path} = ${displayed.slice(0,140)}（${reason}）`;
    }).join('；');
}
export function parseCaptureBundle(raw: unknown): CaptureBundle {
    const value = raw as {
        accountKey?: unknown;
        good?: {
            artifacts?: unknown[];
            weapons?: unknown[];
        };
    };
    if (!value || typeof value.accountKey !== 'string' || !/^[a-f0-9]{64}$/.test(value.accountKey))
        throw new Error('未识别来源账号');
    const prepared=prepareCaptureGood(value.good);
    const validation = validateIncomingGOOD(prepared.good);
    if (!validation.valid || !validation.data)
        throw new Error('抓包数据与当前游戏资料不兼容：' + captureValidationDetail(prepared.good,validation.errors));
    const good = validation.data;
    const knownSets=getGameNames().artifactSets;
    const rawArtifacts=(prepared.good as {artifacts?:{setKey?:unknown}[]}).artifacts??[];
    const unknownSets=rawArtifacts.flatMap((artifact,index)=>typeof artifact.setKey==='string'&&Object.hasOwn(knownSets,artifact.setKey)&&good.artifacts?.[index]?.setKey===artifact.setKey?[]:[{path:`artifacts.${index}.setKey`,message:'当前引擎未收录此套装'}]);
    if(unknownSets.length)throw new Error('抓包套装名称不兼容：'+captureValidationDetail(prepared.good,unknownSets));
    if (!good.characters?.length || !good.artifacts?.length || !good.weapons?.length)
        throw new Error('角色或装备数据不完整，请重新登录后采集');
    const seen = new Set<string>();
    const artifacts = (value.good!.artifacts ?? []).map((entry, index) => {
        const record = entry as CaptureArtifact;
        const id = gameId(record, `artifacts.${index}`);
        if (seen.has(id))
            throw new Error('采集数据含重复物品标识');
        seen.add(id);
        if (!Array.isArray(record.rollRecords) || record.rollRecords.length > 9 || record.rollRecords.length < 1)
            throw new Error('缺少精确词条记录');
        const art = good.artifacts![index]!;
        const records = record.rollRecords.map(r => {
            if (!Number.isInteger(r.affixId) || r.affixId <= 0 || !Number.isFinite(r.value) || r.value <= 0 || !art.substats.some(s => s.key === r.key))
                throw new Error('词条档位记录无效');
            return { affixId: r.affixId, key: r.key, value: r.value };
        });
        for (const sub of art.substats) {
            const sum = records.filter(r => r.key === sub.key).reduce((n, r) => n + r.value, 0);
            if (Math.abs(sum - sub.value) > (sub.key.endsWith('_') ? 0.061 : 0.61))
                throw new Error('精确档位与面板数值不一致');
        }
        if (art.totalRolls !== undefined && art.totalRolls !== records.length)
            throw new Error('词条总次数与记录不一致');
        return { gameId: id, rollRecords: records };
    });
    const weapons = (value.good!.weapons ?? []).map((entry,index) => {
        const id = gameId(entry, `weapons.${index}`);
        if (seen.has(id))
            throw new Error('采集数据含重复物品标识');
        seen.add(id);
        return id;
    });
    return { accountKey: value.accountKey, good, artifacts, weapons, ignoredCharacterKeys:prepared.ignoredCharacterKeys };
}
export function computeCaptureDiff(existing: readonly ICachedArtifact[], storage: FileDBStorage, bundle: CaptureBundle): ArtifactDiffSummary {
    const metadata = readMetadata(storage);
    if (metadata && metadata.accountKey !== bundle.accountKey)
        throw new Error('采集账号与当前存档绑定账号不同，请新建或切换存档后重新导入');
    const boundIds = new Set(Object.values(metadata?.artifacts ?? {}).map(b => b.id));
    const known: ArtifactDiffItem[] = [];
    const pending: IArtifact[] = [];
    const indices: number[] = [];
    bundle.artifacts.forEach((record, index) => {
        const binding = metadata?.artifacts[record.gameId];
        const ex = binding ? existing.find(a => a.id === binding.id) : undefined;
        const inc = bundle.good.artifacts![index]!;
        if (!ex) {
            pending.push(inc);
            indices.push(index);
            return;
        }
        const single = computeArtifactDiff([ex], [inc]);
        const same = single.items.find(i => i.kind === 'unchanged');
        known.push(same ? { ...same, incomingIndex: index } : { diffId: '', kind: inc.level > ex.level ? 'upgraded' : 'state_changed', existingId: ex.id, existing: ex, incoming: inc, incomingIndex: index, changedFields: ['gameId 精确匹配', '装备数据'] });
    });
    // Already bound items can only match their own game ID. Old OCR entries remain available for first binding.
    const fallback = computeArtifactDiff(existing.filter(a => !boundIds.has(a.id)), pending);
    const items = [...known, ...fallback.items.map(i => ({ ...i, incomingIndex: i.incomingIndex === undefined ? undefined : indices[i.incomingIndex] }))];
    const used = new Set(known.map(i => i.existingId));
    for (const ex of existing)
        if (boundIds.has(ex.id) && !used.has(ex.id))
            items.push({ diffId: '', kind: 'missing', existingId: ex.id, existing: ex, changedFields: ['not_seen_in_capture'] });
    items.forEach((i, n) => i.diffId = `capture_${n}`);
    return { ...fallback, totalExisting: existing.length, totalIncoming: bundle.artifacts.length, items,
        unchangedCount: items.filter(i => i.kind === 'unchanged').length, stateChangedCount: items.filter(i => i.kind === 'state_changed').length,
        upgradedCount: items.filter(i => i.kind === 'upgraded').length, addedCount: items.filter(i => i.kind === 'added').length, missingCount: items.filter(i => i.kind === 'missing').length };
}
export function computeFilteredCaptureDiff(existing: readonly ICachedArtifact[], storage: FileDBStorage, original: CaptureBundle, minLevel:number) {
    const bundle=filterCaptureBundle(original,minLevel);
    const selected=new Set(bundle.artifacts.map(a=>a.gameId));
    const metadata=readMetadata(storage);
    const omittedLocal=new Set(original.artifacts.filter(a=>!selected.has(a.gameId)).map(a=>metadata?.artifacts[a.gameId]?.id).filter(Boolean));
    const diff=computeCaptureDiff(existing,storage,bundle);
    diff.items=diff.items.filter(item=>item.kind!=='missing'||(!omittedLocal.has(item.existingId)&&(item.existing?.level??20)>=minLevel));
    diff.missingCount=diff.items.filter(item=>item.kind==='missing').length;
    return {bundle,diff};
}
export function applyCaptureMerge(db: ArtCharDatabase, storage: FileDBStorage, diff: ArtifactDiffSummary, options: ApplyDiffOptions, bundle: CaptureBundle) {
    const metadata = readMetadata(storage) ?? { version: 1 as const, accountKey: bundle.accountKey, artifacts: {}, weapons: {} };
    if (metadata.accountKey !== bundle.accountKey)
        throw new Error('来源账号不匹配');
    const excluded = new Set(options.excludedDiffIds ?? []);
    const before = new Set(db.arts.values.map(a => a.id));
    const result = applyArtifactDiff(db, diff, options);
    const newArts = db.arts.values.filter(a => !before.has(a.id));
    const assigned = new Set<string>();
    for (const item of diff.items) {
        if (excluded.has(item.diffId) || item.incomingIndex === undefined)
            continue;
        const record = bundle.artifacts[item.incomingIndex];
        if (!record)
            continue;
        const binding = options.upgradeBindingsByDiffId?.[item.diffId];
        const id = item.existingId ?? binding ?? newArts.find(a => !assigned.has(a.id) && artifactSignature(a) === artifactSignature(item.incoming!))?.id;
        const art = id ? db.arts.get(id) : undefined;
        // Only attach exact records to an artifact whose applied values still match the capture.
        if (!art || artifactSignature(art) !== artifactSignature(bundle.good.artifacts![item.incomingIndex]!))
            continue;
        assigned.add(art.id);
        metadata.artifacts[record.gameId] = { id: art.id, signature: artifactSignature(art), records: record.rollRecords };
    }
    for (const character of bundle.good.characters ?? [])
        db.chars.set(character.key, character);
    const usedWeapons = new Set<string>();
    bundle.good.weapons!.forEach((weapon, index) => {
        const gid = bundle.weapons[index]!;
        const bound = metadata.weapons[gid];
        let id = bound && db.weapons.get(bound) ? bound : undefined;
        if (!id) {
            const known = new Set(Object.values(metadata.weapons));
            id = db.weapons.values.find(w => !known.has(w.id) && !usedWeapons.has(w.id) && weaponSignature(w) === weaponSignature(weapon))?.id;
        }
        if (id)
            db.weapons.set(id, weapon);
        else
            id = db.weapons.new(weapon);
        usedWeapons.add(id);
        metadata.weapons[gid] = id;
    });
    for (const weapon of db.weapons.values) {
        if (weapon.location && !usedWeapons.has(weapon.id) && bundle.good.weapons!.some(w => w.location === weapon.location))
            db.weapons.set(weapon.id, { ...weapon, location: '' });
    }
    storage.setString(storageKey, JSON.stringify(metadata));
    return result;
}
function weaponSignature(w: IWeapon) { return JSON.stringify([w.key, w.level, w.ascension, w.refinement]); }
export function withCaptureRecords(artifacts: readonly ICachedArtifact[], storage: FileDBStorage, onCorrupt?: (error: unknown) => void): ICachedArtifact[] {
    let metadata: CaptureMetadata | undefined;
    try {
        metadata = readMetadata(storage);
    } catch (error) {
        onCorrupt?.(error);
        return [...artifacts];
    }
    const byId = new Map(Object.values(metadata?.artifacts ?? {}).map(b => [b.id, b]));
    return artifacts.map(a => {
        const record = byId.get(a.id);
        if (!record || record.signature !== artifactSignature(a))
            return a;
        return { ...a, captureRollRecords: record.records, substats: a.substats.map(s => {
                const rolls = record.records.filter(r => r.key === s.key).map(r => r.value);
                return { ...s, rolls, accurateValue: rolls.reduce((n, v) => n + v, 0) };
            }) };
    });
}
