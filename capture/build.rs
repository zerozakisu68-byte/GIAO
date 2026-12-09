use std::{env,fs,path::Path};
#[tokio::main(flavor="current_thread")]
async fn main() -> Result<(),Box<dyn std::error::Error>> {
    eprintln!("Loading capture game data");
    let target=Path::new("protocol/game_data.gz");
    if !target.exists() {
        let cache=Path::new(&env::var("OUT_DIR")?).join("game_data.json");
        let mut db=anime_game_data::AnimeGameData::new_with_cache(&cache);
        eprintln!("Checking source");
        if db.needs_update().await? { db.update().await?; }
        let writer=flate2::write::GzEncoder::new(fs::File::create(target)?,flate2::Compression::best());
        db.save_to_writer(writer)?;
    }
    println!("cargo:rerun-if-changed=protocol/game_data.gz");
    Ok(())
}
