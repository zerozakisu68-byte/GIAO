use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]

#[serde(rename_all = "camelCase")]

pub struct Substat {

    pub key: String,

    pub value: f32,

    pub initial_value: f32,

}

#[derive(Clone, Debug, Deserialize, Serialize)]

#[serde(rename_all = "camelCase")]

pub struct Artifact {

    pub game_id: String,

    pub roll_records: Vec<RollRecord>,

    pub set_key: String,

    pub slot_key: String,

    pub level: u32,

    pub rarity: u32,

    pub main_stat_key: String,

    pub location: String,

    pub lock: bool,

    pub substats: Vec<Substat>,

    // GOOD v3 fields.

    pub total_rolls: u32,

    pub astral_mark: bool,

    pub elixir_crafted: bool,

    pub unactivated_substats: Vec<Substat>,

}

#[derive(Clone, Debug, Deserialize, Serialize)]

#[serde(rename_all = "camelCase")]
pub struct Weapon {

    pub game_id: String,

    pub key: String,

    pub level: u32,

    pub ascension: u32,

    pub refinement: u32,

    pub location: String,

    pub lock: bool,

}

#[derive(Clone, Debug, Deserialize, Serialize)]

pub struct TalentLevel {

    pub auto: u32,

    pub skill: u32,

    pub burst: u32,

}

#[derive(Clone, Debug, Deserialize, Serialize)]

pub struct Character {

    pub key: String,

    pub level: u32,

    pub constellation: u32,

    pub ascension: u32,

    pub talent: TalentLevel,

}

#[derive(Clone, Debug, Deserialize, Serialize)]

pub struct Good {

    pub format: String,

    pub version: u32,

    pub source: String,

    pub characters: Vec<Character>,

    pub artifacts: Vec<Artifact>,

    pub weapons: Vec<Weapon>,

    pub materials: HashMap<String, u32>,

}

/// GOOD key for the Traveler before their element is appended.

pub const TRAVELER_KEY: &str = "Traveler";

pub fn to_good_key(value: &str) -> String {

    let mut result = String::new();

    let mut capitalize_next = true;

    for c in value.chars() {

        if c.is_ascii_alphanumeric() {

            if capitalize_next {

                result.extend(c.to_uppercase());

                capitalize_next = false;

            } else {

                result.push(c);

            }

        } else if c == ' ' {

            capitalize_next = true;

        }

    }

    result

}

pub fn fake_uninitialized_4th_line(artifacts: Vec<Artifact>) -> Vec<Artifact> {

    artifacts

        .into_iter()

        .map(|mut arti| {

            if arti.unactivated_substats.is_empty() || arti.rarity != 5 {

                return arti;

            }

            arti.substats.push(arti.unactivated_substats.pop().unwrap());

            Artifact {

                level: 4,

                total_rolls: 4,

                ..arti

            }

        })

        .collect()

}

#[derive(Clone, Debug, Deserialize, Serialize)]

#[serde(rename_all="camelCase")]

pub struct RollRecord { pub affix_id:u32, pub key:String, pub value:f64 }


/// Exercise the same serialization types that the packet conversion exports.
pub fn serialization_check() -> Good {
    Good {
        format: "GOOD".into(), version: 3, source: "GIAO Capture contract check".into(),
        characters: vec![Character { key:"HuTao".into(), level:90, ascension:6,
            constellation:0, talent:TalentLevel { auto:9,skill:9,burst:9 } }],
        weapons: vec![Weapon { game_id:"9007199254740995".into(), key:"StaffOfHoma".into(),
            level:90,ascension:6,refinement:1,location:"HuTao".into(),lock:false }],
        artifacts: vec![Artifact { game_id:"9007199254740993".into(),set_key:"GladiatorsFinale".into(),
            slot_key:"flower".into(),level:0,rarity:5,main_stat_key:"hp".into(),location:"HuTao".into(),lock:false,
            substats:vec![Substat {key:"critRate_".into(),value:3.9,initial_value:3.9},
                Substat {key:"critDMG_".into(),value:7.8,initial_value:7.8},
                Substat {key:"atk_".into(),value:5.8,initial_value:5.8}],
            roll_records:vec![RollRecord {affix_id:1,key:"critRate_".into(),value:3.889},
                RollRecord {affix_id:2,key:"critDMG_".into(),value:7.77},
                RollRecord {affix_id:3,key:"atk_".into(),value:5.83}],
            total_rolls:3,astral_mark:false,elixir_crafted:false,unactivated_substats:vec![] }],
        materials:HashMap::new()
    }
}
#[cfg(test)]
mod serialization_tests {
    #[test]
    fn equipment_ids_share_the_good_camel_case_contract() {
        let value=serde_json::to_value(super::serialization_check()).unwrap();
        assert_eq!(value["weapons"][0]["gameId"],"9007199254740995");
        assert_eq!(value["artifacts"][0]["gameId"],"9007199254740993");
        assert!(value["weapons"][0].get("game_id").is_none());
        assert_eq!(value["artifacts"][0]["rollRecords"][0]["affixId"],1);
    }
}
