use std::collections::HashMap;

use anime_game_data::{AnimeGameData, Property, SkillType};

use anyhow::Result;

pub use auto_artifactarium::r#gen::protos::{AvatarInfo, Item};

use indexmap::IndexMap;

use serde::{Deserialize, Serialize};

use crate::good::{self, fake_uninitialized_4th_line};

#[derive(Clone, Debug, Deserialize, Serialize)]

pub struct ExportSettings {

    pub include_characters: bool,

    pub include_artifacts: bool,

    pub include_weapons: bool,

    pub include_materials: bool,

    pub fake_initialize_4th_line: bool,

    pub min_character_level: u32,

    pub min_character_ascension: u32,

    pub min_character_constellation: u32,

    pub min_artifact_level: u32,

    pub min_artifact_rarity: u32,

    pub min_weapon_level: u32,

    pub min_weapon_refinement: u32,

    pub min_weapon_ascension: u32,

    pub min_weapon_rarity: u32,

}

pub struct PlayerData {

    game_data: AnimeGameData,

    characters: Vec<AvatarInfo>,

    items: Vec<Item>,

    character_equip_guid_map: HashMap<u64, u32>,

}

impl PlayerData {

    pub fn validate_coverage(&self, good:&serde_json::Value)->Result<()> {
        let expected_artifacts=self.items.iter().filter(|i|i.has_equip()&&i.equip().has_reliquary()).count();
        let expected_weapons=self.items.iter().filter(|i|i.has_equip()&&i.equip().has_weapon()).count();
        if good["artifacts"].as_array().map(Vec::len)!=Some(expected_artifacts)
            || good["weapons"].as_array().map(Vec::len)!=Some(expected_weapons) {
            anyhow::bail!("当前游戏数据表未覆盖全部装备，请更新协议数据包后重试");
        }
        let tps=[self.game_data.get_tps_avatar_id_female().ok(),self.game_data.get_tps_avatar_id_male().ok()];
        let expected_characters=self.characters.iter().filter(|c|c.avatar_type==1&&!tps.contains(&Some(c.avatar_id))).count();
        if good["characters"].as_array().map(Vec::len)!=Some(expected_characters){
            anyhow::bail!("当前游戏数据表未覆盖全部角色，请更新协议数据包后重试");
        }
        Ok(())
    }

    pub fn account_key(&self) -> Result<String> {

        use sha2::{Digest,Sha256};

        let traveler=self.characters.iter().find(|c|c.avatar_id==10000005||c.avatar_id==10000007)

            .ok_or_else(||anyhow::anyhow!("未获取旅行者身份，请重新登录后采集"))?;

        Ok(format!("{:x}",Sha256::digest(format!("giao-account-v1:{}",traveler.guid))))

    }

    pub fn new(game_data: AnimeGameData) -> Self {

        Self {

            game_data,

            characters: Vec::new(),

            items: Vec::new(),

            character_equip_guid_map: HashMap::new(),

        }

    }

pub fn process_characters(&mut self, avatars: &[AvatarInfo]) {

        self.character_equip_guid_map.clear();

        for avatar in avatars {

            for guid in &avatar.equip_guid_list {

                self.character_equip_guid_map

                    .insert(*guid, avatar.avatar_id);

            }

        }

        self.characters = avatars.into();

    }

    pub fn process_items(&mut self, items: &[Item]) {

        self.items = items.into();

    }

    pub fn export_genshin_optimizer(&self, settings: &ExportSettings) -> Result<String> {

        let mut good = good::Good {

            format: "GOOD".to_string(),

            version: 3,

            source: "GIAO Capture".to_string(),

            characters: Vec::new(),

            artifacts: Vec::new(),

            weapons: Vec::new(),

            materials: HashMap::new(),

        };

        if settings.include_characters {

            good.characters = self.export_genshin_optimizer_characters(settings);

        }

        if settings.include_artifacts {

            good.artifacts = if settings.fake_initialize_4th_line {

                let artifacts = self.export_genshin_optimizer_artifacts(settings);

                fake_uninitialized_4th_line(artifacts)

            } else {

                self.export_genshin_optimizer_artifacts(settings)

            };

        }

        if settings.include_weapons {

            good.weapons = self.export_genshin_optimizer_weapons(settings);

        }

        if settings.include_materials {

            good.materials = self.export_genshin_optimizer_materials();

        }

        let json = serde_json::to_string(&good)?;

        Ok(json)

    }

    pub fn export_genshin_optimizer_characters(

        &self,

        settings: &ExportSettings,

    ) -> Vec<good::Character> {

        // TPS avatars are not normal characters and are excluded from export.

        let tps_avatar_ids: Vec<u32> = [

            self.game_data.get_tps_avatar_id_female(),

            self.game_data.get_tps_avatar_id_male(),

        ]

        .into_iter()

        .filter_map(Result::ok)

        .collect();

        self.characters

            .iter()

            .filter_map(|character| {

                if character.avatar_type != 1 || tps_avatar_ids.contains(&character.avatar_id) {

                    return None;

                }

                let name = self.game_data.get_character(character.avatar_id).ok()?;

                let level = character.prop_map.get(&4001).map(|prop| prop.val as u32)?;

                let ascension = character.prop_map.get(&1002).map(|prop| prop.val as u32)?;

                let constellation = character.talent_id_list.len() as u32;

                let mut auto = 1;

                let mut skill = 1;

                let mut burst = 1;

                let mut element = None;

                for (id, level) in &character.skill_level_map {

                    let Some(ty) = self.game_data.get_skill_type(*id).ok() else {

                        continue;

                    };

                    match ty {

                        SkillType::Auto => auto = *level,

                        SkillType::Skill => skill = *level,

                        SkillType::Burst => {

                            burst = *level;

                            element = self.game_data.get_skill_element(*id).ok().copied();

                        }

                    }

                }

                if level < settings.min_character_level

                    || ascension < settings.min_character_ascension

                    || constellation < settings.min_character_constellation

                {

                    return None;

                }

                // The Traveler is the only character that can change elements.

                // The GOOD format lets you optionally suffix the Traveler's

                // name with their element (e.g. `TravelerCryo`).

                let mut key = good::to_good_key(name);

                if key == good::TRAVELER_KEY

                    && let Some(element) = element

                {

                    key.push_str(element.as_ref());

                }

                Some(good::Character {

                    key,

                    level,

                    constellation,

                    ascension,

                    talent: good::TalentLevel { auto, skill, burst },

                })

            })

            .collect()

    }

    pub fn round(property: Property, value: f32) -> f32 {

        // The game rounds percentages to 0.1 and non percentages to whole numbers.

        if property.is_percentage() {

            (value * 10.).round() / 10.

        } else {

            value.round()

        }

    }

    pub fn export_genshin_optimizer_artifacts(

        &self,

        settings: &ExportSettings,

    ) -> Vec<good::Artifact> {

        self.items

            .iter()

            .filter_map(|item| {

                if !item.has_equip() {

                    return None;

                }

                let equip = item.equip();

                let location = self

                    .character_equip_guid_map

                    .get(&item.guid)

                    .and_then(|id| {

                        self.game_data

                            .get_character(*id)

                            .ok()

                            .map(|location| good::to_good_key(location).to_string())

                    })

                    .unwrap_or_default();

                if !equip.has_reliquary() {

                    return None;

                }

                let artifact_data = self.game_data.get_artifact(item.item_id).ok()?;

                let artifact = equip.reliquary();

                let mut substats: IndexMap<Property, (f32, f32)> = IndexMap::new();

                for substat_id in artifact.append_prop_id_list.iter() {

                    let Some(substat) = self.game_data.get_affix(*substat_id).ok() else {

                        continue;

                    };

                    let entry = substats

                        .entry(substat.property)

                        .or_insert((0., substat.value as f32));

                    entry.0 += substat.value as f32;

                }

                let substats = substats

                    .into_iter()

                    .map(|(property, (value, initial_value))| good::Substat {

                        key: property.good_name().to_string(),

                        value: Self::round(property, value),

                        initial_value: Self::round(property, initial_value),

                    })

                    .collect();

                let unactivated_substats = artifact

                    .unactivated_prop_id_list

                    .iter()

                    .filter_map(|substat_id| {

                        let substat = self.game_data.get_affix(*substat_id).ok()?;

                        Some(good::Substat {

                            key: substat.property.good_name().to_string(),

                            value: Self::round(substat.property, substat.value as f32),

                            initial_value: Self::round(substat.property, substat.value as f32),

                        })

                    })

                    .collect();

                let total_rolls = artifact.append_prop_id_list.len() as u32;

                let level = artifact.level - 1;

                let rarity = artifact_data.rarity;

                let astral_mark = artifact.starred;

                let elixir_crafted = !artifact.elixer_choices.is_empty();

                let main_stat_key = self

                    .game_data

                    .get_property(artifact.main_prop_id)

                    .ok()?

                    .good_name()

                    .to_string();

                if level < settings.min_artifact_level || rarity < settings.min_artifact_rarity {

                    return None;

                }

                Some(good::Artifact {

                    game_id: item.guid.to_string(),

                    roll_records: artifact.append_prop_id_list.iter().filter_map(|id| {

                        let affix=self.game_data.get_affix(*id).ok()?;

                        Some(good::RollRecord{affix_id:*id,key:affix.property.good_name().to_string(),value:affix.value as f64})

                    }).collect(),

                    set_key: good::to_good_key(&artifact_data.set),

                    slot_key: artifact_data.slot.good_name().to_string(),

                    level,

                    rarity,

                    main_stat_key,

                    location,

                    lock: equip.is_locked,

                    substats,

                    total_rolls,

                    astral_mark,

                    elixir_crafted,

                    unactivated_substats,

                })

            })

            .collect()

    }

    pub fn export_genshin_optimizer_weapons(&self, settings: &ExportSettings) -> Vec<good::Weapon> {

        self.items

            .iter()

            .filter_map(|item| {

                if !item.has_equip() {

                    return None;

                }

                let equip = item.equip();

                let location = self

                    .character_equip_guid_map

                    .get(&item.guid)

                    .and_then(|id| {

                        self.game_data

                            .get_character(*id)

                            .ok()

                            .map(|location| good::to_good_key(location).to_string())

                    })

                    .unwrap_or_default();

                if !equip.has_weapon() {

                    return None;

                }

                let weapon_data = self.game_data.get_weapon(item.item_id).ok()?;

                let weapon = equip.weapon();

                let refinement = weapon

                    .affix_map

                    .values()

                    .cloned()

                    .next()

                    .unwrap_or_default()

                    + 1;

                let level = weapon.level;

                let ascension = weapon.promote_level;

                if level < settings.min_weapon_level

                    || refinement < settings.min_weapon_refinement

                    || ascension < settings.min_weapon_ascension

                    || weapon_data.rarity < settings.min_weapon_rarity

                {

                    return None;

                }

                Some(good::Weapon {

                    game_id:item.guid.to_string(),

                    key: good::to_good_key(&weapon_data.name),

                    level,

                    ascension,

                    refinement,

                    location,

                    lock: equip.is_locked,

                })

            })

            .collect()

    }

    pub fn export_genshin_optimizer_materials(&self) -> HashMap<String, u32> {

        self.items

            .iter()

            .filter_map(|item| {

                if !item.has_material() {

                    return None;

                }

                let material = item.material();

                let name = self.game_data.get_material(item.item_id).ok()?;

                Some((good::to_good_key(name), material.count))

            })

            .collect()

    }

}

#[cfg(test)]
mod tests {
    use super::*;
    fn database()->AnimeGameData {
        let bytes=include_bytes!("../protocol/game_data.gz");
        AnimeGameData::new_from_reader(flate2::read::GzDecoder::new(&bytes[..])).unwrap()
    }
    #[test]
    fn account_identity_requires_traveler_and_preserves_large_guid() {
        let mut data=PlayerData::new(database());
        assert!(data.account_key().is_err());
        let mut traveler=AvatarInfo::new();traveler.avatar_id=10000005;traveler.guid=9007199254740993;
        data.process_characters(&[traveler.clone()]);let first=data.account_key().unwrap();
        assert_eq!(first.len(),64);
        traveler.guid+=1;data.process_characters(&[traveler]);assert_ne!(first,data.account_key().unwrap());
    }
    #[test]
    fn game_data_can_resolve_hutao_and_homa() {
        let db=database();assert_eq!(good::to_good_key(db.get_character(10000046).unwrap()),"HuTao");
        assert_eq!(good::to_good_key(&db.get_weapon(13501).unwrap().name),"StaffOfHoma");
    }
}
