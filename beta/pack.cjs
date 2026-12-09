var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// beta-src/index.ts
var index_exports = {};
__export(index_exports, {
  BETA_MANIFEST: () => BETA_MANIFEST,
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);

// beta-src/anastasya.ts
var TALENT_RATIO = [
  0,
  0.526,
  0.566,
  0.606,
  0.66,
  0.7,
  0.74,
  0.793,
  0.847,
  0.9437,
  1,
  1.059,
  1.118,
  1.1806,
  1.244,
  1.31
];
function scaleCurve(lv9, lv10, lv13) {
  const out = new Array(16).fill(0);
  for (let i = 1; i <= 15; i++) {
    if (i === 9) out[i] = lv9;
    else if (i === 10) out[i] = lv10;
    else if (i === 13) out[i] = lv13;
    else out[i] = Number((lv10 * TALENT_RATIO[i]).toFixed(4));
  }
  return out;
}
function interpolateStat(lvl, v10, v90, v100) {
  const clv = Math.max(1, Math.min(100, lvl));
  if (clv <= 10) return v10 * (0.45 + 0.55 * ((clv - 1) / 9));
  if (clv <= 90) return v10 + (v90 - v10) * (clv - 10) / 80;
  return v90 + (v100 - v90) * (clv - 90) / 10;
}
var ASC_RATIO = [0, 0, 0.25, 0.5, 0.5, 0.75, 1];
var ANASTASYA_SKILLS = {
  // Normal Attack
  na1: scaleCurve(0.7279, 0.7832, 0.949),
  na2: scaleCurve(0.7403, 0.7965, 0.9652),
  na3: scaleCurve(0.4638 * 2, 0.4991 * 2, 0.6048 * 2),
  na4: scaleCurve(0.3365 * 3, 0.3621 * 3, 0.4388 * 3),
  na5: scaleCurve(1.2073, 1.299, 1.5741),
  aimed: scaleCurve(0.8058, 0.867, 1.0506),
  charged: scaleCurve(2.108, 2.232, 2.635),
  plunge: scaleCurve(1.0441, 1.1234, 1.3612),
  plungeLow: scaleCurve(2.0877, 2.2462, 2.7219),
  plungeHigh: scaleCurve(2.6076, 2.8057, 3.3998),
  // Elemental Skill E
  skill_pressDmg: scaleCurve(2.0094, 2.1276, 2.5117),
  skill_holdDmg: scaleCurve(2.6792, 2.8368, 3.349),
  skill_crownCryoDmg: scaleCurve(1.088 * 2, 1.152 * 2, 1.36 * 2),
  skill_crownScDmg: scaleCurve(0.5712, 0.6048, 0.714),
  skill_crownSsDmg: scaleCurve(0.8568, 0.9072, 1.071),
  skill_lance1CryoDmg: scaleCurve(1.0659, 1.1286, 1.3323),
  skill_lance2CryoDmg: scaleCurve(0.5584 * 2, 0.5913 * 2, 0.698 * 2),
  skill_lance3CryoDmg: scaleCurve(1.3557, 1.4355, 1.6947),
  skill_lance4CryoDmg: scaleCurve(0.5001 * 3, 0.5295 * 3, 0.6251 * 3),
  skill_lance5CryoDmg: scaleCurve(0.6024 * 3, 0.6378 * 3, 0.7529 * 3),
  skill_lance1ScDmg: scaleCurve(0.7367, 0.7801, 0.9209),
  skill_lance1SsDmg: scaleCurve(1.1051, 1.1701, 1.3813),
  skill_lance2ScDmg: scaleCurve(0.772, 0.8174, 0.9649),
  skill_lance2SsDmg: scaleCurve(1.1579, 1.2261, 1.4474),
  skill_lance3ScDmg: scaleCurve(0.9371, 0.9922, 1.1713),
  skill_lance3SsDmg: scaleCurve(1.4056, 1.4883, 1.757),
  skill_lance4ScDmg: scaleCurve(1.071, 1.134, 1.3388),
  skill_lance4SsDmg: scaleCurve(1.6066, 1.7011, 2.0082),
  skill_lance5ScDmg: scaleCurve(1.3068, 1.3837, 1.6335),
  skill_lance5SsDmg: scaleCurve(1.9602, 2.0755, 2.4503),
  // Elemental Burst Q
  burst_newWorldDmg: scaleCurve(3.4068, 3.6072, 4.2585),
  burst_mercyStellarDmgBonus: scaleCurve(0.285, 0.3, 0.354),
  burst_crownExtraScDmg: scaleCurve(0.1904, 0.2016, 0.238),
  burst_crownExtraSsDmg: scaleCurve(0.2856, 0.3024, 0.357),
  burst_triumphScDmg: scaleCurve(3.7853, 4.008, 4.7317),
  burst_triumphSsDmg: scaleCurve(5.678, 6.012, 7.0975),
  burst_evernightScDmg: scaleCurve(5.2995, 5.6112, 6.6243),
  burst_evernightSsDmg: scaleCurve(7.9492, 8.4168, 9.9365),
  burst_verdict1CryoDmg: scaleCurve(0.4542 * 5, 0.481 * 5, 0.5678 * 5),
  burst_verdict1ScDmg: scaleCurve(1.1356, 1.2024, 1.4195),
  burst_verdict1SsDmg: scaleCurve(1.7034, 1.8036, 2.1293),
  burst_verdict2ScDmg: scaleCurve(1.8927, 2.004, 2.3658),
  burst_verdict2SsDmg: scaleCurve(2.839, 3.006, 3.5487),
  burst_verdict3ScDmg: scaleCurve(2.6497, 2.8056, 3.3122),
  burst_verdict3SsDmg: scaleCurve(3.9746, 4.2084, 4.9682)
};
var ANASTASYA_FORMULA_META = [
  { name: "normal_0", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E00\u6BB5\u4F24\u5BB3", en: "Normal 1-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_1", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E8C\u6BB5\u4F24\u5BB3", en: "Normal 2-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_2", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E09\u6BB5\u4F24\u5BB3", en: "Normal 3-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_3", chs: "\u666E\u901A\u653B\u51FB \xB7 \u56DB\u6BB5\u4F24\u5BB3", en: "Normal 4-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_4", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E94\u6BB5\u4F24\u5BB3", en: "Normal 5-Hit DMG", group: "normal", ele: "physical" },
  { name: "aimed_0", chs: "\u91CD\u51FB \xB7 \u7784\u51C6\u5C04\u51FB", en: "Aimed Shot", group: "charged", ele: "physical" },
  { name: "charged_0", chs: "\u91CD\u51FB \xB7 \u6EE1\u84C4\u529B\u7784\u51C6\u5C04\u51FB", en: "Fully-Charged Aimed Shot", group: "charged", ele: "cryo" },
  { name: "plunging_dmg", chs: "\u4E0B\u5760\u671F\u95F4\u4F24\u5BB3", en: "Plunge DMG", group: "plunging", ele: "physical" },
  { name: "plunging_low", chs: "\u4F4E\u7A7A\u5760\u5730\u51B2\u51FB\u4F24\u5BB3", en: "Low Plunge DMG", group: "plunging", ele: "physical" },
  { name: "plunging_high", chs: "\u9AD8\u7A7A\u5760\u5730\u51B2\u51FB\u4F24\u5BB3", en: "High Plunge DMG", group: "plunging", ele: "physical" },
  { name: "skill_pressDmg", chs: "\u6781\u661F\u5723\u88C1 \xB7 \u70B9\u6309\u6280\u80FD\u4F24\u5BB3", en: "Press Skill DMG", group: "skill", ele: "cryo" },
  { name: "skill_holdDmg", chs: "\u6781\u661F\u5723\u88C1 \xB7 \u957F\u6309\u6280\u80FD\u4F24\u5BB3", en: "Hold Skill DMG", group: "skill", ele: "cryo" },
  { name: "skill_crownCryoDmg", chs: "\u82CD\u661F\u5723\u5195 \xB7 \u51B0\u5143\u7D20\u4F24\u5BB3", en: "Pale Crown Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_crownScDmg", chs: "\u82CD\u661F\u5723\u5195 \xB7 \u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Pale Crown (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_crownSsDmg", chs: "\u82CD\u661F\u5723\u5195 \xB7 \u661F\u6269\u6563\u4F24\u5BB3", en: "Pale Crown (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "skill_lance1CryoDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E00\u6BB5\u51B0\u5143\u7D20\u4F24\u5BB3", en: "Lance 1-Hit Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_lance2CryoDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E8C\u6BB5\u51B0\u5143\u7D20\u4F24\u5BB3", en: "Lance 2-Hit Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_lance3CryoDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E09\u6BB5\u51B0\u5143\u7D20\u4F24\u5BB3", en: "Lance 3-Hit Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_lance4CryoDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u56DB\u6BB5\u51B0\u5143\u7D20\u4F24\u5BB3", en: "Lance 4-Hit Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_lance5CryoDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E94\u6BB5\u51B0\u5143\u7D20\u4F24\u5BB3", en: "Lance 5-Hit Cryo DMG", group: "skill", ele: "cryo" },
  { name: "skill_lance1ScDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E00\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Lance 1-Hit (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_lance1SsDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E00\u6BB5\u661F\u6269\u6563\u4F24\u5BB3", en: "Lance 1-Hit (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "skill_lance2ScDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E8C\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Lance 2-Hit (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_lance2SsDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E8C\u6BB5\u661F\u6269\u6563\u4F24\u5BB3", en: "Lance 2-Hit (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "skill_lance3ScDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E09\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Lance 3-Hit (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_lance3SsDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E09\u6BB5\u661F\u6269\u6563\u4F24\u5BB3", en: "Lance 3-Hit (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "skill_lance4ScDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u56DB\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Lance 4-Hit (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_lance4SsDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u56DB\u6BB5\u661F\u6269\u6563\u4F24\u5BB3", en: "Lance 4-Hit (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "skill_lance5ScDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E94\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Lance 5-Hit (Stellar-Conduct)", group: "skill", ele: "cryo", stellar: "stellarconduct" },
  { name: "skill_lance5SsDmg", chs: "\u5723\u4F51\u4E4B\u67AA \xB7 \u4E94\u6BB5\u661F\u6269\u6563\u4F24\u5BB3", en: "Lance 5-Hit (Stellar-Swirl)", group: "skill", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_newWorldDmg", chs: "\u81F4\u65B0\u4E16\u754C \xB7 \u6280\u80FD\u4F24\u5BB3", en: "To the New World DMG", group: "burst", ele: "cryo" },
  { name: "burst_crownExtraScDmg", chs: "\u82CD\u661F\u5723\u5195 \xB7 \u989D\u5916\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Crown Extra (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_crownExtraSsDmg", chs: "\u82CD\u661F\u5723\u5195 \xB7 \u989D\u5916\u661F\u6269\u6563\u4F24\u5BB3", en: "Crown Extra (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_triumphScDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u51EF\u65CB (\u661F\u8D85\u5BFC)", en: "Triumph (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_triumphSsDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u51EF\u65CB (\u661F\u6269\u6563)", en: "Triumph (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_evernightScDmg", chs: "\u6C38\u591C\u5C06\u660E \xB7 \u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Evernight (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_evernightSsDmg", chs: "\u6C38\u591C\u5C06\u660E \xB7 \u661F\u6269\u6563\u4F24\u5BB3", en: "Evernight (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_verdict1CryoDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E00\u6BB5\u51B0\u4F24", en: "Verdict 1-Hit Cryo DMG", group: "burst", ele: "cryo" },
  { name: "burst_verdict1ScDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E00\u6BB5\u661F\u8D85\u5BFC", en: "Verdict 1-Hit (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_verdict1SsDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E00\u6BB5\u661F\u6269\u6563", en: "Verdict 1-Hit (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_verdict2ScDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E8C\u6BB5\u661F\u8D85\u5BFC", en: "Verdict 2-Hit (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_verdict2SsDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E8C\u6BB5\u661F\u6269\u6563", en: "Verdict 2-Hit (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" },
  { name: "burst_verdict3ScDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E09\u6BB5\u661F\u8D85\u5BFC", en: "Verdict 3-Hit (Stellar-Conduct)", group: "burst", ele: "cryo", stellar: "stellarconduct" },
  { name: "burst_verdict3SsDmg", chs: "\u82CD\u661F\u5723\u6555\xB7\u88C1\u706D \u4E09\u6BB5\u661F\u6269\u6563", en: "Verdict 3-Hit (Stellar-Swirl)", group: "burst", ele: "cryo", stellar: "stellarswirl" }
];
function isCondOn(conds, src, name) {
  const v = conds.find((c) => c.src === src && c.sheet === "Anastasya" && c.name === name)?.value;
  return v !== void 0 && v !== 0 && v !== "" && v !== "none";
}
function getCondStr(conds, src, name, fallback = "") {
  const v = conds.find((c) => c.src === src && c.sheet === "Anastasya" && c.name === name)?.value;
  return v !== void 0 ? String(v) : fallback;
}
function resolveHonorStacks(anastasya, targetSrc, blessing, honorMode) {
  if (anastasya.character.ascension < 1 || honorMode === "none") return 0;
  if (honorMode !== "auto") {
    const parsed = Number(honorMode);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  const c1 = anastasya.character.constellation >= 1;
  if (blessing === "mercy") {
    if (targetSrc === anastasya.src) return 0;
    return c1 ? 2 : 4 / 3;
  }
  if (blessing === "glory") {
    return targetSrc === anastasya.src ? 4 : 0;
  }
  return 1;
}
function listAnastasyaFormulas() {
  return ANASTASYA_FORMULA_META.map((m) => ({
    id: `Anastasya:${m.name}:dmg`,
    sheet: "Anastasya",
    name: m.name,
    dim: "dmg",
    category: "character",
    group: m.group,
    element: m.ele,
    tag: { et: "own", sheet: "Anastasya", qt: "formula", q: "dmg", name: m.name }
  }));
}
function buildAnastasyaEntries(m, conditionals, sdk, charElements) {
  const { character } = m;
  const baseHp = interpolateStat(character.level, 1736, 12736, 13641);
  const baseAtk = interpolateStat(character.level, 49, 356, 437);
  const baseDef = interpolateStat(character.level, 106, 779, 834);
  const ascCd_ = 0.384 * (ASC_RATIO[Math.max(0, Math.min(6, character.ascension))] ?? 0);
  const out = [];
  const effBurst = Math.min(15, character.talent.burst + (character.constellation >= 3 ? 3 : 0));
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.base.hp.add(baseHp),
      sdk.ownBuff.base.atk.add(baseAtk),
      sdk.ownBuff.base.def.add(baseDef),
      sdk.ownBuff.premod.critDMG_.add(ascCd_),
      ...character.constellation >= 3 ? [sdk.ownBuff.char.burst.add(3)] : [],
      ...character.constellation >= 5 ? [sdk.ownBuff.char.skill.add(3)] : []
    )
  );
  const blessing = getCondStr(conditionals, m.src, "blessing", "none");
  const honorMode = getCondStr(conditionals, m.src, "honorMode", "auto");
  const qBuffActive = isCondOn(conditionals, m.src, "qBuffActive");
  const c4Mult = character.constellation >= 4 ? 1.3 : 1;
  for (const target of m.allMembers) {
    const stacks = resolveHonorStacks(m, target.src, blessing, honorMode);
    if (stacks <= 0) continue;
    const cdBonus = 0.12 * stacks * c4Mult;
    out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.critDMG_.add(cdBonus)));
    if (character.constellation >= 1) {
      const targetEle = charElements[target.character.key] ?? "cryo";
      if (targetEle === "cryo") {
        out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.atk_.add(0.15 * stacks * c4Mult)));
      } else {
        out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.eleMas.add(60 * stacks * c4Mult)));
      }
    }
  }
  if (blessing === "mercy" && qBuffActive) {
    const stellarDmg = ANASTASYA_SKILLS.burst_mercyStellarDmgBonus[effBurst] ?? 0.3;
    for (const target of m.allMembers) {
      out.push(
        ...sdk.withMember(
          target.src,
          sdk.ownBuff.premod.dmg_.stellarconduct.add(stellarDmg),
          sdk.ownBuff.premod.dmg_.stellarswirl.add(stellarDmg)
        )
      );
    }
  }
  if (blessing === "mercy" && character.constellation >= 2) {
    for (const target of m.allMembers) {
      out.push(
        ...sdk.withMember(
          target.src,
          sdk.ownBuff.premod.critDMG_.stellarconduct.add(0.5),
          sdk.ownBuff.premod.critDMG_.stellarswirl.add(0.5)
        )
      );
    }
  }
  return out;
}
function getAnastasyaStellarBuckets(m, _variant, conditionals, sdk) {
  const baseDmgNodes = [];
  const specialDmgNodes = [];
  const directDmgIncNodes = [];
  const anastasyaAtk = new sdk.Read({ et: "own", sheet: "agg", src: m.src, qt: "final", q: "atk" }, void 0);
  baseDmgNodes.push(sdk.min(sdk.prod(anastasyaAtk, 7e-5), sdk.percent(0.14)));
  const blessing = getCondStr(conditionals, m.src, "blessing", "none");
  if (m.character.constellation >= 2 && (blessing === "mercy" || blessing === "glory")) {
    specialDmgNodes.push(sdk.percent(0.05));
  }
  if (m.character.constellation >= 6) {
    if (blessing === "mercy") {
      specialDmgNodes.push(sdk.percent(0.1));
    } else if (blessing === "glory" && m.src === "0") {
      specialDmgNodes.push(sdk.percent(0.2));
    }
  }
  return { baseDmgNodes, specialDmgNodes, directDmgIncNodes };
}
function buildAnastasyaTargetNode(tag, member0, conditionals, sdk, presetOverride) {
  const name = tag.name ?? "";
  const preset = presetOverride ?? tag["preset"];
  const effAuto = Math.min(15, member0.character.talent.auto);
  const effSkill = Math.min(15, member0.character.talent.skill + (member0.character.constellation >= 5 ? 3 : 0));
  const effBurst = Math.min(15, member0.character.talent.burst + (member0.character.constellation >= 3 ? 3 : 0));
  const c2 = member0.character.constellation >= 2;
  const c6 = member0.character.constellation >= 6;
  const blessing = getCondStr(conditionals, "0", "blessing", "none");
  const honorMode = getCondStr(conditionals, "0", "honorMode", "auto");
  const isGloryC2 = c2 && blessing === "glory";
  const a4SwirlMult = member0.character.ascension >= 4 ? 1.1 : 1;
  const std = (mult, ele, move, multScaleVal) => sdk.buildStandardDmgNode({
    stat: "atk",
    mult,
    ele,
    move,
    multScale: multScaleVal && multScaleVal !== 1 ? sdk.constant(multScaleVal) : void 0,
    preset
  });
  const stellar = (variant, mult, multScaleVal = 1, extraCDVal = 0) => sdk.buildStellarDirectDmgNode({
    variant,
    resist: "cryo",
    stat: "atk",
    mult,
    reactionMult: variant === "stellarswirl" ? a4SwirlMult : 1,
    multScale: multScaleVal !== 1 ? sdk.constant(multScaleVal) : void 0,
    extraCritDMG_: extraCDVal > 0 ? sdk.percent(extraCDVal) : void 0,
    preset
  });
  const curStacks = resolveHonorStacks(member0, "0", blessing, honorMode);
  const c4Mult = member0.character.constellation >= 4 ? 1.3 : 1;
  const verdict3ExtraCD = c6 && curStacks < 4 ? (4 - curStacks) * 0.12 * c4Mult : 0;
  switch (name) {
    case "normal_0":
      return std(ANASTASYA_SKILLS.na1[effAuto], "physical", "normal", isGloryC2 ? 1.3 : 1);
    case "normal_1":
      return std(ANASTASYA_SKILLS.na2[effAuto], "physical", "normal", isGloryC2 ? 1.3 : 1);
    case "normal_2":
      return std(ANASTASYA_SKILLS.na3[effAuto], "physical", "normal", isGloryC2 ? 1.3 : 1);
    case "normal_3":
      return std(ANASTASYA_SKILLS.na4[effAuto], "physical", "normal", isGloryC2 ? 1.3 : 1);
    case "normal_4":
      return std(ANASTASYA_SKILLS.na5[effAuto], "physical", "normal", isGloryC2 ? 1.3 : 1);
    case "aimed_0":
      return std(ANASTASYA_SKILLS.aimed[effAuto], "physical", "charged");
    case "charged_0":
      return std(ANASTASYA_SKILLS.charged[effAuto], "cryo", "charged");
    case "plunging_dmg":
      return std(ANASTASYA_SKILLS.plunge[effAuto], "physical", "plunging");
    case "plunging_low":
      return std(ANASTASYA_SKILLS.plungeLow[effAuto], "physical", "plunging");
    case "plunging_high":
      return std(ANASTASYA_SKILLS.plungeHigh[effAuto], "physical", "plunging");
    case "skill_pressDmg":
      return std(ANASTASYA_SKILLS.skill_pressDmg[effSkill], "cryo", "skill");
    case "skill_holdDmg":
      return std(ANASTASYA_SKILLS.skill_holdDmg[effSkill], "cryo", "skill");
    case "skill_crownCryoDmg":
      return std(ANASTASYA_SKILLS.skill_crownCryoDmg[effSkill], "cryo", "skill");
    case "skill_crownScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_crownScDmg[effSkill]);
    case "skill_crownSsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_crownSsDmg[effSkill]);
    case "skill_lance1CryoDmg":
      return std(ANASTASYA_SKILLS.skill_lance1CryoDmg[effSkill], "cryo", "normal", isGloryC2 ? 1.3 : 1);
    case "skill_lance2CryoDmg":
      return std(ANASTASYA_SKILLS.skill_lance2CryoDmg[effSkill], "cryo", "normal", isGloryC2 ? 1.3 : 1);
    case "skill_lance3CryoDmg":
      return std(ANASTASYA_SKILLS.skill_lance3CryoDmg[effSkill], "cryo", "normal", isGloryC2 ? 1.3 : 1);
    case "skill_lance4CryoDmg":
      return std(ANASTASYA_SKILLS.skill_lance4CryoDmg[effSkill], "cryo", "normal", isGloryC2 ? 1.3 : 1);
    case "skill_lance5CryoDmg":
      return std(ANASTASYA_SKILLS.skill_lance5CryoDmg[effSkill], "cryo", "normal", isGloryC2 ? 1.3 : 1);
    case "skill_lance1ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_lance1ScDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance1SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_lance1SsDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance2ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_lance2ScDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance2SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_lance2SsDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance3ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_lance3ScDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance3SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_lance3SsDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance4ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_lance4ScDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance4SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_lance4SsDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance5ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.skill_lance5ScDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "skill_lance5SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.skill_lance5SsDmg[effSkill], isGloryC2 ? 1.3 : 1);
    case "burst_newWorldDmg":
      return std(ANASTASYA_SKILLS.burst_newWorldDmg[effBurst], "cryo", "burst");
    case "burst_crownExtraScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.burst_crownExtraScDmg[effBurst]);
    case "burst_crownExtraSsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.burst_crownExtraSsDmg[effBurst]);
    case "burst_triumphScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.burst_triumphScDmg[effBurst], c6 && blessing === "mercy" ? 2 : 1);
    case "burst_triumphSsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.burst_triumphSsDmg[effBurst], c6 && blessing === "mercy" ? 2 : 1);
    case "burst_evernightScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.burst_evernightScDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_evernightSsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.burst_evernightSsDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_verdict1CryoDmg":
      return std(ANASTASYA_SKILLS.burst_verdict1CryoDmg[effBurst], "cryo", "burst", isGloryC2 ? 1.3 : 1);
    case "burst_verdict1ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.burst_verdict1ScDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_verdict1SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.burst_verdict1SsDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_verdict2ScDmg":
      return stellar("stellarconduct", ANASTASYA_SKILLS.burst_verdict2ScDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_verdict2SsDmg":
      return stellar("stellarswirl", ANASTASYA_SKILLS.burst_verdict2SsDmg[effBurst], isGloryC2 ? 1.3 : 1);
    case "burst_verdict3ScDmg":
      return stellar(
        "stellarconduct",
        ANASTASYA_SKILLS.burst_verdict3ScDmg[effBurst],
        (isGloryC2 ? 1.3 : 1) * (c6 && blessing === "glory" ? 2.5 : 1),
        verdict3ExtraCD
      );
    case "burst_verdict3SsDmg":
      return stellar(
        "stellarswirl",
        ANASTASYA_SKILLS.burst_verdict3SsDmg[effBurst],
        (isGloryC2 ? 1.3 : 1) * (c6 && blessing === "glory" ? 2.5 : 1),
        verdict3ExtraCD
      );
    default:
      return null;
  }
}

// beta-src/artifacts.ts
function isArtCondOn(conds, src, sheet, name) {
  const v = conds.find((c) => c.src === src && c.sheet === sheet && c.name === name)?.value;
  return v !== void 0 && v !== 0 && v !== "";
}
function buildBetaArtifactEntries(m, conditionals, sdk) {
  const out = [];
  const epochalCount = new sdk.Read(
    { et: "own", sheet: "EpochalAdvent", qt: "common", q: "count", src: m.src },
    void 0
  );
  const empyreanCount = new sdk.Read(
    { et: "own", sheet: "EmpyreanSojourn", qt: "common", q: "count", src: m.src },
    void 0
  );
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.premod.atk_.add(sdk.cmpGE(epochalCount, 2, sdk.percent(0.18)))
    )
  );
  if (isArtCondOn(conditionals, m.src, "EpochalAdvent", "starfireActive")) {
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.premod.critRate_.cryo.add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2))),
        sdk.ownBuff.premod.critRate_.cryo.with("trans", "stellarconduct").add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2))),
        sdk.ownBuff.premod.critRate_.cryo.with("trans", "stellarswirl").add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2)))
      )
    );
  }
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.premod.enerRech_.add(sdk.cmpGE(empyreanCount, 2, sdk.percent(0.2))),
      sdk.ownBuff.premod.dmg_.skill.add(sdk.cmpGE(empyreanCount, 4, sdk.percent(0.25))),
      sdk.ownBuff.premod.dmg_.burst.add(sdk.cmpGE(empyreanCount, 4, sdk.percent(0.25)))
    )
  );
  return out;
}

// beta-src/danica.ts
var TALENT_RATIO2 = [
  0,
  0.526,
  0.566,
  0.606,
  0.66,
  0.7,
  0.74,
  0.793,
  0.847,
  0.9437,
  1,
  1.059,
  1.118,
  1.1806,
  1.244,
  1.31
];
function scaleCurve2(lv9, lv10, lv13) {
  const out = new Array(16).fill(0);
  for (let i = 1; i <= 15; i++) {
    if (i === 9) out[i] = lv9;
    else if (i === 10) out[i] = lv10;
    else if (i === 13) out[i] = lv13;
    else out[i] = Number((lv10 * TALENT_RATIO2[i]).toFixed(4));
  }
  return out;
}
function interpolateStat2(lvl, v10, v90, v100) {
  const clv = Math.max(1, Math.min(100, lvl));
  if (clv <= 10) {
    return v10 * (0.45 + 0.55 * ((clv - 1) / 9));
  }
  if (clv <= 90) {
    return v10 + (v90 - v10) * (clv - 10) / 80;
  }
  return v90 + (v100 - v90) * (clv - 90) / 10;
}
var ASC_RATIO2 = [0, 0, 0.25, 0.5, 0.5, 0.75, 1];
var DANICA_SKILLS = {
  // Normal Attack
  na1: scaleCurve2(1.1666, 1.2552, 1.5211),
  na2: scaleCurve2(1.0672, 1.1483, 1.3914),
  na3: scaleCurve2(0.696 * 2, 0.7488 * 2, 0.9074 * 2),
  na4: scaleCurve2(1.7055, 1.835, 2.2236),
  caSpin: scaleCurve2(1.1487, 1.2359, 1.4976),
  caFinal: scaleCurve2(2.0777, 2.2355, 2.7089),
  plunge: scaleCurve2(1.3703, 1.4744, 1.7866),
  plungeLow: scaleCurve2(2.7401, 2.9482, 3.5725),
  plungeHigh: scaleCurve2(3.4225, 3.6825, 4.4623),
  // Elemental Skill E
  skill_dmg: scaleCurve2(0.7268, 0.7695, 0.9085),
  skill_guardStellarDmg: scaleCurve2(1.1533, 1.2211, 1.4416),
  skill_sweepStellarDmg: scaleCurve2(1.3567, 1.4365, 1.6959),
  skill_coordDmg: scaleCurve2(0.6474, 0.6854, 0.8092),
  skill_na1Dmg: scaleCurve2(1.2524, 1.3261, 1.5655),
  skill_na2Dmg: scaleCurve2(1.1457, 1.2131, 1.4321),
  skill_na3Dmg: scaleCurve2(0.7471 * 2, 0.7911 * 2, 0.9339 * 2),
  skill_na4Dmg: scaleCurve2(1.8309, 1.9386, 2.2886),
  // Elemental Burst Q
  burst_hit1ElectroDmg: scaleCurve2(1.2713, 1.3461, 1.5892),
  burst_hit1StellarDmg: scaleCurve2(0.7517, 0.7959, 0.9396),
  burst_hit234ElectroDmg: scaleCurve2(0.2007, 0.2125, 0.2509),
  burst_hit5ElectroDmg: scaleCurve2(1.4721, 1.5587, 1.8401),
  burst_hit5StellarDmg: scaleCurve2(1.127, 1.1933, 1.4088),
  // Q Buffs
  qAtkRatio: scaleCurve2(0.095, 0.1, 0.118),
  qAtkCap: scaleCurve2(380, 400, 472),
  qSweepDmgBonus: scaleCurve2(0.6637, 0.7027, 0.8296)
};
var DANICA_FORMULA_META = [
  { name: "normal_0", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E00\u6BB5\u4F24\u5BB3", en: "Normal 1-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_1", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E8C\u6BB5\u4F24\u5BB3", en: "Normal 2-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_2", chs: "\u666E\u901A\u653B\u51FB \xB7 \u4E09\u6BB5\u4F24\u5BB3", en: "Normal 3-Hit DMG", group: "normal", ele: "physical" },
  { name: "normal_3", chs: "\u666E\u901A\u653B\u51FB \xB7 \u56DB\u6BB5\u4F24\u5BB3", en: "Normal 4-Hit DMG", group: "normal", ele: "physical" },
  { name: "charged_spin", chs: "\u91CD\u51FB\u5FAA\u73AF\u4F24\u5BB3", en: "Charged Attack Spinning DMG", group: "charged", ele: "physical" },
  { name: "charged_final", chs: "\u91CD\u51FB\u7EC8\u7ED3\u4F24\u5BB3", en: "Charged Attack Final DMG", group: "charged", ele: "physical" },
  { name: "plunging_dmg", chs: "\u4E0B\u5760\u671F\u95F4\u4F24\u5BB3", en: "Plunge DMG", group: "plunging", ele: "physical" },
  { name: "plunging_low", chs: "\u4F4E\u7A7A\u5760\u5730\u51B2\u51FB\u4F24\u5BB3", en: "Low Plunge DMG", group: "plunging", ele: "physical" },
  { name: "plunging_high", chs: "\u9AD8\u7A7A\u5760\u5730\u51B2\u51FB\u4F24\u5BB3", en: "High Plunge DMG", group: "plunging", ele: "physical" },
  { name: "skill_dmg", chs: "\u6DA4\u5C18\u51C6\u951A \xB7 \u6280\u80FD\u4F24\u5BB3", en: "Scouring Anchor DMG", group: "skill", ele: "electro" },
  { name: "skill_guardStellarDmg", chs: "\u62A4\u6301\u4E4B\u5FD7 \xB7 \u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Will of Guard (Stellar-Conduct)", group: "skill", ele: "electro", stellar: true },
  { name: "skill_sweepStellarDmg", chs: "\u8361\u9664\u4E4B\u5FD7 \xB7 \u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Will of Sweeping (Stellar-Conduct)", group: "skill", ele: "electro", stellar: true },
  { name: "skill_coordDmg", chs: "\u51C6\u96F7\u5B9A\u951A \xB7 \u534F\u540C\u653B\u51FB\u4F24\u5BB3", en: "Anchor Coordinated DMG", group: "skill", ele: "electro" },
  { name: "skill_na1Dmg", chs: "\u51C6\u96F7\u5B9A\u951A \xB7 \u666E\u653B\u4E00\u6BB5\u96F7\u4F24", en: "Anchor NA 1-Hit Electro DMG", group: "skill", ele: "electro" },
  { name: "skill_na2Dmg", chs: "\u51C6\u96F7\u5B9A\u951A \xB7 \u666E\u653B\u4E8C\u6BB5\u96F7\u4F24", en: "Anchor NA 2-Hit Electro DMG", group: "skill", ele: "electro" },
  { name: "skill_na3Dmg", chs: "\u51C6\u96F7\u5B9A\u951A \xB7 \u666E\u653B\u4E09\u6BB5\u96F7\u4F24", en: "Anchor NA 3-Hit Electro DMG", group: "skill", ele: "electro" },
  { name: "skill_na4Dmg", chs: "\u51C6\u96F7\u5B9A\u951A \xB7 \u666E\u653B\u56DB\u6BB5\u96F7\u4F24", en: "Anchor NA 4-Hit Electro DMG", group: "skill", ele: "electro" },
  { name: "burst_hit1ElectroDmg", chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u4E00\u6BB5\u96F7\u5143\u7D20\u4F24\u5BB3", en: "Burst 1-Hit Electro DMG", group: "burst", ele: "electro" },
  { name: "burst_hit1StellarDmg", chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u4E00\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Burst 1-Hit (Stellar-Conduct)", group: "burst", ele: "electro", stellar: true },
  { name: "burst_hit234ElectroDmg", chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u4E8C/\u4E09/\u56DB\u6BB5\u96F7\u4F24", en: "Burst 2/3/4-Hit Electro DMG", group: "burst", ele: "electro" },
  { name: "burst_hit5ElectroDmg", chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u4E94\u6BB5\u96F7\u5143\u7D20\u4F24\u5BB3", en: "Burst 5-Hit Electro DMG", group: "burst", ele: "electro" },
  { name: "burst_hit5StellarDmg", chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u4E94\u6BB5\u661F\u8D85\u5BFC\u4F24\u5BB3", en: "Burst 5-Hit (Stellar-Conduct)", group: "burst", ele: "electro", stellar: true }
];
function isCondOn2(conds, src, name) {
  const v = conds.find((c) => c.src === src && c.sheet === "Danica" && c.name === name)?.value;
  return v !== void 0 && v !== 0 && v !== "" && v !== "none";
}
function getCondStr2(conds, src, name, fallback = "") {
  const v = conds.find((c) => c.src === src && c.sheet === "Danica" && c.name === name)?.value;
  return v !== void 0 ? String(v) : fallback;
}
function listDanicaFormulas() {
  return DANICA_FORMULA_META.map((m) => ({
    id: `Danica:${m.name}:dmg`,
    sheet: "Danica",
    name: m.name,
    dim: "dmg",
    category: "character",
    group: m.group,
    element: m.ele,
    tag: { et: "own", sheet: "Danica", qt: "formula", q: "dmg", name: m.name }
  }));
}
function buildDanicaEntries(m, conditionals, sdk) {
  const { character } = m;
  const baseHp = interpolateStat2(character.level, 1778, 13042, 13969);
  const baseAtk = interpolateStat2(character.level, 46, 337, 413);
  const baseDef = interpolateStat2(character.level, 106, 776, 831);
  const ascAtk_ = 0.288 * (ASC_RATIO2[Math.max(0, Math.min(6, character.ascension))] ?? 0);
  const out = [];
  const effBurst = Math.min(15, character.talent.burst + (character.constellation >= 3 ? 3 : 0));
  const effSkill = Math.min(15, character.talent.skill + (character.constellation >= 5 ? 3 : 0));
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.base.hp.add(baseHp),
      sdk.ownBuff.base.atk.add(baseAtk),
      sdk.ownBuff.base.def.add(baseDef),
      sdk.ownBuff.premod.atk_.add(ascAtk_),
      ...character.constellation >= 3 ? [sdk.ownBuff.char.burst.add(3)] : [],
      ...character.constellation >= 5 ? [sdk.ownBuff.char.skill.add(3)] : []
    )
  );
  const anchorOn = isCondOn2(conditionals, m.src, "anchorActive");
  const gleamOn = isCondOn2(conditionals, m.src, "gleamStellarConduct");
  const form = getCondStr2(conditionals, m.src, "form", "none");
  const qEnhanced = isCondOn2(conditionals, m.src, "qEnhanced");
  if (anchorOn && character.ascension >= 1) {
    out.push(sdk.enemyDebuff.common.preRes.electro.add(-0.15));
    if (gleamOn) {
      out.push(
        sdk.enemyDebuff.common.preRes.electro.add(-0.15),
        sdk.enemyDebuff.common.preRes.cryo.add(-0.3)
      );
    }
  }
  if (form === "guard" && character.ascension >= 4) {
    out.push(...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(0.2)));
  }
  if (form === "guard" && qEnhanced) {
    const ratio = (DANICA_SKILLS.qAtkRatio[effBurst] ?? 0.1) * (character.constellation >= 1 ? 2 : 1);
    const cap = (DANICA_SKILLS.qAtkCap[effBurst] ?? 400) * (character.constellation >= 1 ? 2 : 1);
    const danicaAtk = new sdk.Read({ et: "own", sheet: "agg", src: m.src, qt: "premod", q: "atk" }, void 0);
    const bonusAtk = sdk.min(sdk.prod(danicaAtk, ratio), sdk.constant(cap));
    for (const target of m.allMembers) {
      out.push(...sdk.withMember(target.src, sdk.ownBuff.final.atk.add(bonusAtk)));
    }
  }
  if (form === "guard" && character.constellation >= 6) {
    const danicaAtk = new sdk.Read({ et: "own", sheet: "agg", src: m.src, qt: "final", q: "atk" }, void 0);
    const guardScDmg_ = sdk.min(sdk.prod(danicaAtk, 1e-4), sdk.percent(0.4));
    out.push(
      ...sdk.withMember(
        m.activeMember,
        sdk.ownBuff.premod.dmg_.stellarconduct.add(guardScDmg_)
      )
    );
  }
  void effSkill;
  return out;
}
function getDanicaStellarBuckets(m, variant, activeMember, conditionals, sdk) {
  const baseDmgNodes = [];
  const specialDmgNodes = [];
  const directDmgIncNodes = [];
  if (variant !== "stellarconduct") {
    return { baseDmgNodes, specialDmgNodes, directDmgIncNodes };
  }
  const danicaAtk = new sdk.Read({ et: "own", sheet: "agg", src: m.src, qt: "final", q: "atk" }, void 0);
  baseDmgNodes.push(sdk.min(sdk.prod(danicaAtk, 7e-5), sdk.percent(0.14)));
  if (m.character.constellation >= 6 && isCondOn2(conditionals, m.src, "anchorActive")) {
    specialDmgNodes.push(sdk.percent(0.15));
  }
  if (m.character.constellation >= 2 && isCondOn2(conditionals, m.src, "c2Hymn")) {
    const form = getCondStr2(conditionals, m.src, "form", "none");
    if (m.src === "0" && form === "sweeper") {
      directDmgIncNodes.push(sdk.prod(danicaAtk, 5));
    } else {
      directDmgIncNodes.push(sdk.prod(danicaAtk, 0.8));
    }
  }
  return { baseDmgNodes, specialDmgNodes, directDmgIncNodes };
}
function buildDanicaTargetNode(tag, member0, conditionals, sdk, presetOverride) {
  const name = tag.name ?? "";
  const preset = presetOverride ?? tag["preset"];
  const effAuto = Math.min(15, member0.character.talent.auto);
  const effSkill = Math.min(15, member0.character.talent.skill + (member0.character.constellation >= 5 ? 3 : 0));
  const effBurst = Math.min(15, member0.character.talent.burst + (member0.character.constellation >= 3 ? 3 : 0));
  const form = getCondStr2(conditionals, "0", "form", "none");
  const qEnhanced = isCondOn2(conditionals, "0", "qEnhanced");
  const c2HoldOrder = member0.character.constellation >= 2 && isCondOn2(conditionals, "0", "c2HoldOrder");
  const std = (mult, ele, move) => sdk.buildStandardDmgNode({
    stat: "atk",
    mult,
    ele,
    move,
    preset
  });
  switch (name) {
    case "normal_0":
      return std(DANICA_SKILLS.na1[effAuto], "physical", "normal");
    case "normal_1":
      return std(DANICA_SKILLS.na2[effAuto], "physical", "normal");
    case "normal_2":
      return std(DANICA_SKILLS.na3[effAuto], "physical", "normal");
    case "normal_3":
      return std(DANICA_SKILLS.na4[effAuto], "physical", "normal");
    case "charged_spin":
      return std(DANICA_SKILLS.caSpin[effAuto], "physical", "charged");
    case "charged_final":
      return std(DANICA_SKILLS.caFinal[effAuto], "physical", "charged");
    case "plunging_dmg":
      return std(DANICA_SKILLS.plunge[effAuto], "physical", "plunging");
    case "plunging_low":
      return std(DANICA_SKILLS.plungeLow[effAuto], "physical", "plunging");
    case "plunging_high":
      return std(DANICA_SKILLS.plungeHigh[effAuto], "physical", "plunging");
    case "skill_dmg":
      return std(DANICA_SKILLS.skill_dmg[effSkill], "electro", "skill");
    case "skill_coordDmg":
      return std(DANICA_SKILLS.skill_coordDmg[effSkill], "electro", "skill");
    case "skill_na1Dmg":
      return std(DANICA_SKILLS.skill_na1Dmg[effSkill], "electro", "normal");
    case "skill_na2Dmg":
      return std(DANICA_SKILLS.skill_na2Dmg[effSkill], "electro", "normal");
    case "skill_na3Dmg":
      return std(DANICA_SKILLS.skill_na3Dmg[effSkill], "electro", "normal");
    case "skill_na4Dmg":
      return std(DANICA_SKILLS.skill_na4Dmg[effSkill], "electro", "normal");
    case "skill_guardStellarDmg":
      return sdk.buildStellarDirectDmgNode({
        variant: "stellarconduct",
        resist: "electro",
        stat: "atk",
        mult: DANICA_SKILLS.skill_guardStellarDmg[effSkill],
        preset
      });
    case "skill_sweepStellarDmg": {
      const danicaAtk = new sdk.Read({ et: "own", sheet: "agg", src: "0", qt: "final", q: "atk" }, void 0);
      const qSweepBonus = form === "sweeper" && qEnhanced ? (DANICA_SKILLS.qSweepDmgBonus[effBurst] ?? 0.7027) * (member0.character.constellation >= 1 ? 2.2 : 1) : 0;
      const extraCR = form === "sweeper" && member0.character.constellation >= 6 ? sdk.min(sdk.prod(danicaAtk, 0.025 / 500), sdk.percent(0.1)) : void 0;
      const extraCD = form === "sweeper" && member0.character.constellation >= 6 ? sdk.min(sdk.prod(danicaAtk, 0.25 / 500), sdk.percent(1)) : void 0;
      return sdk.buildStellarDirectDmgNode({
        variant: "stellarconduct",
        resist: "electro",
        stat: "atk",
        mult: DANICA_SKILLS.skill_sweepStellarDmg[effSkill],
        multScale: c2HoldOrder ? sdk.constant(1.5) : void 0,
        extraVariantDmg_: qSweepBonus > 0 ? sdk.percent(qSweepBonus) : void 0,
        extraCritRate_: extraCR,
        extraCritDMG_: extraCD,
        preset
      });
    }
    case "burst_hit1ElectroDmg":
      return std(DANICA_SKILLS.burst_hit1ElectroDmg[effBurst], "electro", "burst");
    case "burst_hit234ElectroDmg":
      return std(DANICA_SKILLS.burst_hit234ElectroDmg[effBurst], "electro", "burst");
    case "burst_hit5ElectroDmg":
      return std(DANICA_SKILLS.burst_hit5ElectroDmg[effBurst], "electro", "burst");
    case "burst_hit1StellarDmg":
      return sdk.buildStellarDirectDmgNode({
        variant: "stellarconduct",
        resist: "electro",
        stat: "atk",
        mult: DANICA_SKILLS.burst_hit1StellarDmg[effBurst],
        preset
      });
    case "burst_hit5StellarDmg":
      return sdk.buildStellarDirectDmgNode({
        variant: "stellarconduct",
        resist: "electro",
        stat: "atk",
        mult: DANICA_SKILLS.burst_hit5StellarDmg[effBurst],
        preset
      });
    default:
      return null;
  }
}

// beta-src/weapons.ts
var ASC_BONUS_5 = [0, 31.1, 62.2, 93.4, 124.5, 155.6, 186.7];
var ASC_BONUS_4 = [0, 25.9, 51.9, 77.8, 103.8, 129.7, 155.6];
function interpolateWeaponAtk(lvl, ascension, v1, v90, rarity) {
  const clv = Math.max(1, Math.min(90, lvl));
  const asc = Math.max(0, Math.min(6, Math.round(ascension)));
  const ascTable = rarity === 5 ? ASC_BONUS_5 : ASC_BONUS_4;
  const maxAsc = ascTable[6];
  const v90NoAsc = v90 - maxAsc;
  const base = v1 + (v90NoAsc - v1) * (clv - 1) / 89;
  return base + (ascTable[asc] ?? 0);
}
function interpolateWeaponSub(lvl, maxSub) {
  const clv = Math.max(1, Math.min(90, lvl));
  const stepLvl = clv < 5 ? 1 : Math.floor(clv / 5) * 5;
  const ratio = 0.218 + 0.782 * ((stepLvl - 1) / 89);
  return maxSub * ratio;
}
function isWepCondOn(conds, src, sheet, name) {
  const v = conds.find((c) => c.src === src && c.sheet === sheet && c.name === name)?.value;
  return v !== void 0 && v !== 0 && v !== "";
}
function buildBetaWeaponEntries(m, conditionals, sdk) {
  const { weapon } = m;
  const ref = Math.max(1, Math.min(5, Math.round(weapon.refinement || 1)));
  const out = [];
  if (weapon.key === "TorrentsOfSpring") {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 49, 741, 5);
    const atk_ = interpolateWeaponSub(weapon.level, 0.165);
    const passiveAtk = [0, 0.16, 0.2, 0.24, 0.28, 0.32][ref];
    const teamScDmg = [0, 0.2, 0.25, 0.3, 0.35, 0.4][ref];
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.atk_.add(atk_ + passiveAtk)
      )
    );
    if (isWepCondOn(conditionals, m.src, "TorrentsOfSpring", "lawActive")) {
      out.push(
        ...sdk.withMember(
          m.activeMember,
          sdk.ownBuff.premod.dmg_.stellarconduct.add(teamScDmg)
        )
      );
      if (isWepCondOn(conditionals, m.src, "TorrentsOfSpring", "lawEnhanced")) {
        out.push(
          ...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(passiveAtk)),
          ...sdk.withMember(
            m.activeMember,
            sdk.ownBuff.premod.dmg_.stellarconduct.add(teamScDmg)
          )
        );
      }
    }
  } else if (weapon.key === "Silverdawn") {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 48, 674, 5);
    const cd_ = interpolateWeaponSub(weapon.level, 0.441);
    const buffVal = [0, 0.4, 0.52, 0.64, 0.76, 0.88][ref];
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.critDMG_.add(cd_)
      )
    );
    if (isWepCondOn(conditionals, m.src, "Silverdawn", "whiteCrown")) {
      out.push(
        ...sdk.withMember(
          m.src,
          sdk.ownBuff.premod.atk_.add(buffVal),
          sdk.ownBuff.premod.critDMG_.stellarconduct.add(buffVal),
          sdk.ownBuff.premod.critDMG_.stellarswirl.add(buffVal)
        )
      );
    }
  } else if (weapon.key === "BlazingLionfang") {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 42, 510, 4);
    const er_ = interpolateWeaponSub(weapon.level, 0.459);
    const atkBuff = [0, 0.2, 0.25, 0.3, 0.35, 0.4][ref];
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.enerRech_.add(er_)
      )
    );
    if (isWepCondOn(conditionals, m.src, "BlazingLionfang", "revivingSpark")) {
      out.push(...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(atkBuff)));
    }
  }
  return out;
}

// beta-src/index.ts
var BETA_MANIFEST = {
  packVersion: "7.2.54",
  gameBetaVersion: "7.3",
  characters: ["Danica", "Anastasya"],
  weapons: ["TorrentsOfSpring", "Silverdawn", "BlazingLionfang"],
  artifactSets: ["EpochalAdvent", "EmpyreanSojourn"],
  assets: {
    characters: {
      Danica: "UI_AvatarIcon_Danica.webp",
      Anastasya: "UI_AvatarIcon_Anastasya.webp"
    },
    weapons: {
      TorrentsOfSpring: "UI_EquipIcon_Claymore_Anchor_Awaken.webp",
      Silverdawn: "UI_EquipIcon_Bow_Ullr_Awaken.webp",
      BlazingLionfang: "UI_EquipIcon_Claymore_NatlanEventVennessa_Awaken.webp"
    },
    artifactSets: {
      EpochalAdvent: {
        flower: "UI_RelicIcon_15049_4.webp",
        plume: "UI_RelicIcon_15049_2.webp",
        sands: "UI_RelicIcon_15049_5.webp",
        goblet: "UI_RelicIcon_15049_1.webp",
        circlet: "UI_RelicIcon_15049_3.webp"
      },
      EmpyreanSojourn: {
        flower: "UI_RelicIcon_15050_4.webp",
        plume: "UI_RelicIcon_15050_2.webp",
        sands: "UI_RelicIcon_15050_5.webp",
        goblet: "UI_RelicIcon_15050_1.webp",
        circlet: "UI_RelicIcon_15050_3.webp"
      }
    }
  }
};
var CHAR_ELEMENTS = {
  Danica: "electro",
  Anastasya: "cryo"
};
var gameNamesPatch = {
  characters: {
    Danica: { chs: "\u8FBE\u59AE\u5361", en: "Danica", element: "electro", weaponType: "claymore", rarity: 5 },
    Anastasya: { chs: "\u5B89\u5A1C\u4E1D\u5854\u590F", en: "Anastasya", element: "cryo", weaponType: "bow", rarity: 5 }
  },
  weapons: {
    TorrentsOfSpring: { chs: "\u6625\u6F6E", en: "Torrents of Spring", weaponType: "claymore", rarity: 5 },
    Silverdawn: { chs: "\u94F6\u663C", en: "Silverdawn", weaponType: "bow", rarity: 5 },
    BlazingLionfang: { chs: "\u708E\u70C8\u72EE\u7259", en: "Blazing Lionfang", weaponType: "claymore", rarity: 4 }
  },
  artifactSets: {
    EpochalAdvent: {
      chs: "\u8087\u53F2\u4E4B\u9057",
      en: "Epochal Advent",
      rarity: 5,
      pieces: {
        flower: { chs: "\u6069\u5178\u4E4B\u534E", en: "Blossom of Grace" },
        plume: { chs: "\u627F\u547D\u4E4B\u7FCE", en: "Pinion of Ordained Duty" },
        sands: { chs: "\u542B\u4FE1\u4E4B\u6677", en: "Sundial of the Everfaithful" },
        goblet: { chs: "\u575A\u8D1E\u4E4B\u76CF", en: "Chalice of Steadfastness" },
        circlet: { chs: "\u516C\u4E49\u4E4B\u5195", en: "Crown of Righteousness" }
      }
    },
    EmpyreanSojourn: {
      chs: "\u9065\u5929\u5949\u7FE0\u534E\u5F15",
      en: "Empyrean Sojourn",
      rarity: 5,
      pieces: {
        flower: { chs: "\u5C18\u9732\u4E00\u637B", en: "Blossom of the Ephemeral Dawn" },
        plume: { chs: "\u6E05\u6EAA\u62FE\u7FBD", en: "Plume of the Crystal Rill" },
        sands: { chs: "\u7389\u6F0F\u7720\u8FDF", en: "Sundial of the Lingering Hours" },
        goblet: { chs: "\u97F6\u666F\u503E\u676F", en: "Goblet of Vernal Splendor" },
        circlet: { chs: "\u6674\u4E91\u9009\u51A0", en: "Circlet of the Sunlit Firmament" }
      }
    }
  }
};
var condCatalogPatch = {
  Danica: {
    anchorActive: {
      sheet: "Danica",
      name: "anchorActive",
      kind: "char",
      type: "bool",
      section: "skill",
      teamBuff: true,
      label: { chs: "\u51C6\u96F7\u5B9A\u951A\u5B58\u5728 (A1\u51CF\u96F7\u629715% / C6\u5168\u961F\u661F\u8D85\u5BFC\u64E2\u534715%)", en: "Anchor Active (-15% Electro RES / C6 +15% Elev.)" },
      sectionTitle: { chs: "\u5143\u7D20\u6218\u6280 \xB7 \u6DA4\u5C18\u51C6\u951A", en: "Elemental Skill \xB7 Scouring Anchor" }
    },
    gleamStellarConduct: {
      sheet: "Danica",
      name: "gleamStellarConduct",
      kind: "char",
      type: "bool",
      section: "passive1",
      teamBuff: true,
      minAscension: 1,
      label: { chs: "\u8F89\u6620\xB7\u661F\u8D85\u5BFC (A1\u989D\u5916\u51CF\u96F7\u629715% \xB7 \u51CF\u51B0\u629730%)", en: "Gleam: Stellar-Conduct (A1 -15% Electro / -30% Cryo RES)" },
      sectionTitle: { chs: "\u56FA\u6709\u5929\u8D4B1 \xB7 \u53E4\u6D77\u6D6A\u7684\u548F\u6B4C", en: "A1 Passive" }
    },
    form: {
      sheet: "Danica",
      name: "form",
      kind: "char",
      type: "list",
      list: ["none", "guard", "sweeper"],
      optionLabels: {
        none: { chs: "\u5E38\u89C4\u72B6\u6001", en: "None" },
        guard: { chs: "\u5973\u4EC6\xB7\u5FA1\u524D\u62A4\u536B (A4 +20%\u653B / Q\u5168\u961F\u52A0\u653B / C6\u573A\u4E0A\u661F\u8D85\u5BFC\u589E\u4F24)", en: "Guard Form" },
        sweeper: { chs: "\u5973\u4EC6\xB7\u6E05\u626B\u8005 (Q\u5F3A\u5316\u8361\u9664\u4E4B\u5FD7 / C2+500%\u653B\u7FBD\u6BDB / C6\u53CC\u66B4)", en: "Sweeper Form" }
      },
      section: "skill",
      teamBuff: true,
      label: { chs: "\u4F8D\u8005\u5F62\u6001", en: "Attendant Form" },
      sectionTitle: { chs: "\u7279\u6B8A\u5143\u7D20\u6218\u6280\u5F62\u6001", en: "Special Skill Form" }
    },
    qEnhanced: {
      sheet: "Danica",
      name: "qEnhanced",
      kind: "char",
      type: "bool",
      section: "burst",
      teamBuff: true,
      label: { chs: "\u65BD\u653E\u5143\u7D20\u7206\u53D1\u540E\u5F3A\u5316 (\u5FA1\u524D\u62A4\u536B\u52A0\u653B / \u6E05\u626B\u8005\u8361\u9664\u4E4B\u5FD7\u661F\u8D85\u5BFC\u589E\u4F24)", en: "Burst 20s Enhancement" },
      sectionTitle: { chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u51C0\u4E16\u536B\u4EEA", en: "Elemental Burst \xB7 Rite to Cleanse" }
    },
    c2HoldOrder: {
      sheet: "Danica",
      name: "c2HoldOrder",
      kind: "char",
      type: "bool",
      section: "constellation2",
      teamBuff: false,
      minConstellation: 2,
      label: { chs: "\u6E05\u626B\u5FA1\u4EE4 \xB7 \u957F\u6309\u666E\u653B\u8361\u9664\u4E4B\u5FD7 (\u72EC\u7ACB150%\u4F24\u5BB3)", en: "C2 Sweeping Order (150% DMG)" },
      sectionTitle: { chs: "2\u547D \xB7 \u70BD\u6D41\u7802\u7684\u9759\u5FC3", en: "C2" }
    },
    c2Hymn: {
      sheet: "Danica",
      name: "c2Hymn",
      kind: "char",
      type: "bool",
      section: "constellation2",
      teamBuff: true,
      minConstellation: 2,
      label: { chs: "\u795D\u6B4C\u7FBD\u6BDB (\u5168\u961F\u661F\u8D85\u5BFC+80%\u653B / \u81EA\u8EAB\u6E05\u626B\u8005+500%\u653B)", en: "C2 Hymn Feather (+80% / +500% ATK)" },
      sectionTitle: { chs: "2\u547D \xB7 \u70BD\u6D41\u7802\u7684\u9759\u5FC3", en: "C2" }
    }
  },
  Anastasya: {
    blessing: {
      sheet: "Anastasya",
      name: "blessing",
      kind: "char",
      type: "list",
      list: ["none", "mercy", "glory"],
      optionLabels: {
        none: { chs: "\u65E0\u52A0\u62A4", en: "None" },
        mercy: { chs: "\u6148\u7231\u52A0\u62A4 (\u540E\u53F0\u526FC / C2\u5168\u961F\u661F\u70C1\u66B4\u4F24+50% / C6\u51EF\u65CB\xD72+\u64E2\u534710%)", en: "Mercy Blessing" },
        glory: { chs: "\u8363\u8000\u52A0\u62A4 (\u7AD9\u573A\u67AA\u6280 / C2\u72EC\u7ACB\xD71.3 / C6\u88C1\u706D\u4E09\u6BB5\xD72.5+\u64E2\u534720%)", en: "Glory Blessing" }
      },
      section: "skill",
      teamBuff: true,
      label: { chs: "\u52A0\u62A4\u72B6\u6001", en: "Blessing State" },
      sectionTitle: { chs: "\u5143\u7D20\u6218\u6280 \xB7 \u6781\u661F\u5723\u88C1", en: "Elemental Skill" }
    },
    qBuffActive: {
      sheet: "Anastasya",
      name: "qBuffActive",
      kind: "char",
      type: "bool",
      section: "burst",
      teamBuff: true,
      label: { chs: "\u81F4\u65B0\u4E16\u754C \xB7 \u5168\u961F\u661F\u70C1\u53CD\u5E94\u589E\u4F24", en: "Burst: To the New World (Team Stellar DMG%)" },
      sectionTitle: { chs: "\u5143\u7D20\u7206\u53D1 \xB7 \u81F4\u65B0\u4E16\u754C", en: "Elemental Burst" }
    },
    honorMode: {
      sheet: "Anastasya",
      name: "honorMode",
      kind: "char",
      type: "list",
      list: ["auto", "none", "1", "1.33", "2", "3", "4"],
      optionLabels: {
        auto: { chs: "\u81EA\u52A8\u63094\u4EBA\u961F\u8BA1\u7B97 (\u6148\u72310\u547D4/3\u5C42\xB7C1=2\u5C42 / \u8363\u8000=4\u5C42)", en: "Auto (4-member team)" },
        none: { chs: "0 \u5C42", en: "0 Stacks" },
        "1": { chs: "1 \u5C42 (\u66B4\u4F24+12%)", en: "1 Stack" },
        "1.33": { chs: "4/3 \u5C42 (0\u547D\u6148\u7231\u5747\u5206)", en: "4/3 Stacks" },
        "2": { chs: "2 \u5C42 (C1\u6148\u7231\u5747\u5206)", en: "2 Stacks" },
        "3": { chs: "3 \u5C42", en: "3 Stacks" },
        "4": { chs: "4 \u5C42 (\u6EE1\u5C42)", en: "4 Stacks (Max)" }
      },
      section: "passive1",
      teamBuff: true,
      minAscension: 1,
      label: { chs: "\u8363\u52CB\u5C42\u6570 (A1\u66B4\u4F24 / C1\u51B0\u653B\u6216\u7CBE\u901A / C4\xD71.3)", en: "Honor Stacks" },
      sectionTitle: { chs: "\u56FA\u6709\u5929\u8D4B1 \xB7 \u714C\u591C\u7684\u660E\u5A01", en: "A1 Passive" }
    }
  },
  TorrentsOfSpring: {
    lawActive: {
      sheet: "TorrentsOfSpring",
      name: "lawActive",
      kind: "weapon",
      type: "bool",
      section: "passive",
      teamBuff: true,
      label: { chs: "\u4F8D\u8005\u7684\u5F8B\u51C6 (\u573A\u4E0A\u89D2\u8272\u661F\u8D85\u5BFC\u589E\u4F24 +20%~40%)", en: "Law of the Attendant (On-field Stellar-Conduct DMG%)" },
      sectionTitle: { chs: "\u7834\u6D6A\u7684\u96F7\u54CD", en: "Wavebreaking Thunder" }
    },
    lawEnhanced: {
      sheet: "TorrentsOfSpring",
      name: "lawEnhanced",
      kind: "weapon",
      type: "bool",
      section: "passive",
      teamBuff: true,
      label: { chs: "\u89E6\u53D1\u661F\u8D85\u5BFC\u540E\u5F3A\u5316 (\u88C5\u5907\u8005\u653B+16%~32% & \u661F\u8D85\u5BFC\u518D+20%~40%)", en: "Enhanced Law (+ATK% & +Stellar-Conduct DMG%)" },
      sectionTitle: { chs: "\u7834\u6D6A\u7684\u96F7\u54CD", en: "Wavebreaking Thunder" }
    }
  },
  Silverdawn: {
    whiteCrown: {
      sheet: "Silverdawn",
      name: "whiteCrown",
      kind: "weapon",
      type: "bool",
      section: "passive",
      teamBuff: false,
      label: { chs: "\u767D\u5195\u7684\u9057\u793C (\u653B\u51FB\u529B +40%~88% \xB7 \u661F\u70C1\u66B4\u4F24 +40%~88%)", en: "White Crown (+ATK% & +Stellar CRIT DMG)" },
      sectionTitle: { chs: "\u81F4\u767D\u661F\u7684\u5E8F\u793C", en: "White Star Overture" }
    }
  },
  BlazingLionfang: {
    revivingSpark: {
      sheet: "BlazingLionfang",
      name: "revivingSpark",
      kind: "weapon",
      type: "bool",
      section: "passive",
      teamBuff: false,
      label: { chs: "\u7115\u751F\u661F\u706B (\u540E\u53F05\u79D2\u540E\u653B\u51FB\u529B +20%~40%)", en: "Reviving Spark (+ATK%)" },
      sectionTitle: { chs: "\u5171\u613F\u7684\u76DF\u8A93\u4E4B\u6B4C", en: "Song of Our Covenant" }
    }
  },
  EpochalAdvent: {
    starfireActive: {
      sheet: "EpochalAdvent",
      name: "starfireActive",
      kind: "art",
      type: "bool",
      section: "set4",
      teamBuff: false,
      label: { chs: "4\u4EF6\u5957 \xB7 \u4E0D\u706D\u660E\u5149 (\u51B0\u4F24\u66B4\u51FB+20%\uFF0C\u51B0\u7CFB\u661F\u70C1\u518D+20%)", en: "4pc: Cryo CRIT Rate +20% (+20% Cryo Stellar)" },
      sectionTitle: { chs: "\u8087\u53F2\u4E4B\u9057 4\u4EF6\u5957", en: "Epochal Advent 4pc" }
    }
  }
};
var formulaNamesPatch = {
  Danica: Object.fromEntries(DANICA_FORMULA_META.map((m) => [m.name, { chs: m.chs, en: m.en }])),
  Anastasya: Object.fromEntries(ANASTASYA_FORMULA_META.map((m) => [m.name, { chs: m.chs, en: m.en }]))
};
var specialReactionMetaPatch = {
  ...Object.fromEntries(
    DANICA_FORMULA_META.filter((m) => m.stellar).map((m) => [
      `Danica:${m.name}`,
      { variant: "stellarconduct", resist: "electro", reactionMult: 1 }
    ])
  ),
  ...Object.fromEntries(
    ANASTASYA_FORMULA_META.filter((m) => m.stellar).map((m) => [
      `Anastasya:${m.name}`,
      { variant: m.stellar, resist: "cryo", reactionMult: 1 }
    ])
  )
};
var betaPackPlugin = {
  manifest: BETA_MANIFEST,
  gameNamesPatch,
  condCatalogPatch,
  formulaNamesPatch,
  specialReactionMetaPatch,
  listCharacterFormulas(charKey) {
    if (charKey === "Danica") return listDanicaFormulas();
    if (charKey === "Anastasya") return listAnastasyaFormulas();
    return [];
  },
  buildTeamEntries(ctx, sdk) {
    const out = [];
    for (const m of ctx.members) {
      if (m.character.key === "Danica") {
        out.push(...buildDanicaEntries(m, ctx.conditionals, sdk));
      } else if (m.character.key === "Anastasya") {
        out.push(...buildAnastasyaEntries(m, ctx.conditionals, sdk, CHAR_ELEMENTS));
      }
      out.push(...buildBetaWeaponEntries(m, ctx.conditionals, sdk));
      out.push(...buildBetaArtifactEntries(m, ctx.conditionals, sdk));
    }
    return out;
  },
  buildTargetNode(tag, ctx, sdk) {
    if (tag.sheet === "Danica") {
      return buildDanicaTargetNode(tag, ctx.member0, ctx.conditionals, sdk, ctx.preset);
    }
    if (tag.sheet === "Anastasya") {
      return buildAnastasyaTargetNode(tag, ctx.member0, ctx.conditionals, sdk, ctx.preset);
    }
    return null;
  },
  getStellarExtraBuckets(variant, ctx, sdk) {
    const baseDmgNodes = [];
    const specialDmgNodes = [];
    const directDmgIncNodes = [];
    for (const m of ctx.members) {
      if (m.character.key === "Danica") {
        const b = getDanicaStellarBuckets(m, variant, ctx.activeMember, ctx.conditionals, sdk);
        baseDmgNodes.push(...b.baseDmgNodes);
        specialDmgNodes.push(...b.specialDmgNodes);
        directDmgIncNodes.push(...b.directDmgIncNodes);
      } else if (m.character.key === "Anastasya") {
        const b = getAnastasyaStellarBuckets(m, variant, ctx.conditionals, sdk);
        baseDmgNodes.push(...b.baseDmgNodes);
        specialDmgNodes.push(...b.specialDmgNodes);
        directDmgIncNodes.push(...b.directDmgIncNodes);
      }
    }
    return { baseDmgNodes, specialDmgNodes, directDmgIncNodes };
  }
};
var index_default = betaPackPlugin;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  BETA_MANIFEST
});
