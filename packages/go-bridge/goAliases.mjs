import path from 'node:path'

/**
 * Shared alias map resolving @genshin-optimizer/* packages directly from the
 * read-only git submodule at vendor/genshin-optimizer without needing to install
 * the full upstream monorepo node_modules.
 */
export function createGoAliases(repoRoot) {
  const libs = path.resolve(repoRoot, 'vendor', 'genshin-optimizer', 'libs')
  return {
    '@genshin-optimizer/common/database': path.join(libs, 'common/database/src/index.ts'),
    '@genshin-optimizer/common/util': path.join(libs, 'common/util/src/index.ts'),
    '@genshin-optimizer/pando/engine': path.join(libs, 'pando/engine/src/index.ts'),
    '@genshin-optimizer/game-opt/engine': path.join(libs, 'game-opt/engine/src/index.ts'),
    '@genshin-optimizer/game-opt/formula': path.join(libs, 'game-opt/formula/src/index.ts'),
    '@genshin-optimizer/game-opt/solver/worker': path.join(libs, 'game-opt/solver/src/worker.ts'),
    '@genshin-optimizer/game-opt/solver': path.join(libs, 'game-opt/solver/src/index.ts'),
    '@genshin-optimizer/gi/consts': path.join(libs, 'gi/consts/src/index.ts'),
    '@genshin-optimizer/gi/stats': path.join(libs, 'gi/stats/src/index.ts'),
    '@genshin-optimizer/gi/schema': path.join(libs, 'gi/schema/src/index.ts'),
    '@genshin-optimizer/gi/good': path.join(libs, 'gi/good/src/index.ts'),
    '@genshin-optimizer/gi/db': path.join(libs, 'gi/db/src/index.ts'),
    '@genshin-optimizer/gi/formula': path.join(libs, 'gi/formula/src/index.ts'),
    '@genshin-optimizer/gi/pando-solver': path.join(libs, 'gi/pando-solver/src/index.ts'),
    '@genshin-optimizer/gi/util': path.join(libs, 'gi/util/src/index.ts'),
    '@genshin-optimizer/gi/assets': path.join(libs, 'gi/assets/src/index.ts'),
    '@genshin-optimizer/gi/assets-data': path.join(libs, 'gi/assets-data/src/index.ts'),
    '@genshin-optimizer/gi/char-cards': path.join(libs, 'gi/char-cards/src/index.ts'),
    '@genshin-optimizer/gi/keymap': path.join(libs, 'gi/keymap/src/index.ts'),
    '@genshin-optimizer/gi/wr-types': path.join(libs, 'gi/wr-types/src/index.ts'),
    '@genshin-optimizer/gi/wr': path.join(libs, 'gi/wr/src/index.ts'),
    '@genshin-optimizer/gi/uidata': path.join(libs, 'gi/uidata/src/index.ts'),
  }
}
