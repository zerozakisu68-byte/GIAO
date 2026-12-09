import type { IArtifact } from '@genshin-optimizer/gi/good';
import { allStats } from '@genshin-optimizer/gi/stats';
import type { ArtifactMeta } from '@genshin-optimizer/gi/util';
/** A capture retains individual affix values, so count and tiers need no inference. */
export function applyCapturedRollMetadata(artifact: IArtifact, meta: ArtifactMeta): ArtifactMeta {
    const records = (artifact as IArtifact & {
        captureRollRecords?: {
            key: string;
            value: number;
        }[];
    }).captureRollRecords;
    if (!records?.length)
        return meta;
    const tiers = (allStats.art.sub as Record<string, Record<string, readonly number[]>>)['5'];
    return { ...meta, substats: meta.substats.map((sub, index) => {
            const key = artifact.substats[index]?.key;
            if (!key)
                return sub;
            const rolls = records.filter(r => r.key === key).map(r => r.value);
            const accurateValue = rolls.reduce((n, v) => n + v, 0);
            const max = (tiers?.[key]?.at(-1) ?? 0) * (key.endsWith('_') ? 100 : 1);
            if (!rolls.length || !max || Math.abs(accurateValue - artifact.substats[index]!.value) > (key.endsWith('_') ? 0.061 : 0.61))
                return sub;
            return { rolls, accurateValue, efficiency: accurateValue / max };
        }) };
}
