#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod good;
mod player_data;
use std::{collections::HashMap,ffi::{OsStr,c_void},fs,os::windows::ffi::OsStrExt,path::PathBuf,ptr,time::Duration};
use anyhow::{Context,Result,bail};
use base64::{Engine,prelude::BASE64_STANDARD};
use futures::StreamExt;
use pktmon::{Capture,filter::{PktMonFilter,TransportProtocol}};
use serde::Deserialize;
use serde_json::{json,Value};
use tokio::{io::{AsyncBufReadExt,AsyncWriteExt,BufReader},net::windows::named_pipe::ClientOptions};
use auto_artifactarium::{GameSniffer,GamePacket,matches_item_packet,matches_avatar_packet};
use player_data::{PlayerData,ExportSettings};

const SEE_MASK_NOCLOSEPROCESS: u32 = 0x0000_0040;
const SEE_MASK_NOASYNC: u32 = 0x0000_0100;
const SW_HIDE: i32 = 0;
const INFINITE: u32 = 0xFFFF_FFFF;
const ERROR_FILE_NOT_FOUND: u32 = 2;
const ERROR_PATH_NOT_FOUND: u32 = 3;
const ERROR_ACCESS_DENIED: u32 = 5;
const ERROR_CANCELLED: u32 = 1223;

#[repr(C)]
struct ShellExecuteInfoW {
    cb_size: u32,
    f_mask: u32,
    hwnd: *mut c_void,
    lp_verb: *const u16,
    lp_file: *const u16,
    lp_parameters: *const u16,
    lp_directory: *const u16,
    n_show: i32,
    h_inst_app: *mut c_void,
    lp_id_list: *mut c_void,
    lp_class: *const u16,
    hkey_class: *mut c_void,
    dw_hot_key: u32,
    h_icon_or_monitor: *mut c_void,
    h_process: *mut c_void,
}

#[link(name = "shell32")]
unsafe extern "system" {
    fn IsUserAnAdmin() -> i32;
    fn ShellExecuteExW(p_exec_info: *mut ShellExecuteInfoW) -> i32;
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetLastError() -> u32;
    fn WaitForSingleObject(h_handle: *mut c_void, dw_milliseconds: u32) -> u32;
    fn GetExitCodeProcess(h_process: *mut c_void, lp_exit_code: *mut u32) -> i32;
    fn CloseHandle(h_object: *mut c_void) -> i32;
}

fn to_wide(value: &str) -> Vec<u16> {
    OsStr::new(value).encode_wide().chain(std::iter::once(0)).collect()
}

fn quote_windows_arg(arg: &str) -> String {
    if !arg.is_empty() && !arg.chars().any(|c| c == ' ' || c == '\t' || c == '"' || c == '\n' || c == '\r') {
        return arg.to_string();
    }
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut backslashes = 0usize;
    for ch in arg.chars() {
        if ch == '\\' {
            backslashes += 1;
        } else if ch == '"' {
            for _ in 0..(backslashes * 2 + 1) {
                out.push('\\');
            }
            out.push('"');
            backslashes = 0;
        } else {
            for _ in 0..backslashes {
                out.push('\\');
            }
            backslashes = 0;
            out.push(ch);
        }
    }
    for _ in 0..(backslashes * 2) {
        out.push('\\');
    }
    out.push('"');
    out
}

fn format_elevation_error(err: u32) -> String {
    match err {
        ERROR_CANCELLED => "管理员授权已取消（Win32 错误码 1223）".to_string(),
        ERROR_ACCESS_DENIED => "系统拒绝提权启动（Win32 错误码 5），请检查安全软件拦截或右键以管理员身份运行 GIAO".to_string(),
        ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND => format!("未找到待启动程序或目录（Win32 错误码 {err}）"),
        _ => format!("管理员提权启动失败（Win32 错误码 {err}）"),
    }
}

fn run_elevate(args: &[String]) -> i32 {
    let mut exe: Option<String> = None;
    let mut cwd: Option<String> = None;
    let mut hwnd_val: usize = 0;
    let mut child_args: Vec<String> = Vec::new();
    let mut i = 1usize;
    while i < args.len() {
        match args[i].as_str() {
            "--elevate" => i += 1,
            "--exe" => {
                if i + 1 >= args.len() { eprintln!("缺少 --exe 参数"); return 2; }
                exe = Some(args[i + 1].clone());
                i += 2;
            }
            "--cwd" => {
                if i + 1 >= args.len() { eprintln!("缺少 --cwd 参数"); return 2; }
                cwd = Some(args[i + 1].clone());
                i += 2;
            }
            "--hwnd" => {
                if i + 1 >= args.len() { eprintln!("缺少 --hwnd 参数"); return 2; }
                hwnd_val = args[i + 1].parse::<usize>().unwrap_or(0);
                i += 2;
            }
            "--" => {
                child_args.extend_from_slice(&args[i + 1..]);
                break;
            }
            other => {
                eprintln!("未知提权参数: {other}");
                return 2;
            }
        }
    }
    let Some(exe) = exe else { eprintln!("缺少 --exe 参数"); return 2; };
    let verb_w = to_wide("runas");
    let exe_w = to_wide(&exe);
    let params_str = child_args.iter().map(|a| quote_windows_arg(a)).collect::<Vec<_>>().join(" ");
    let params_w = to_wide(&params_str);
    let cwd_w = cwd.as_deref().map(to_wide);

    let mut info = ShellExecuteInfoW {
        cb_size: std::mem::size_of::<ShellExecuteInfoW>() as u32,
        f_mask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        hwnd: hwnd_val as *mut c_void,
        lp_verb: verb_w.as_ptr(),
        lp_file: exe_w.as_ptr(),
        lp_parameters: if params_str.is_empty() { ptr::null() } else { params_w.as_ptr() },
        lp_directory: cwd_w.as_ref().map_or(ptr::null(), |v| v.as_ptr()),
        n_show: SW_HIDE,
        h_inst_app: ptr::null_mut(),
        lp_id_list: ptr::null_mut(),
        lp_class: ptr::null(),
        hkey_class: ptr::null_mut(),
        dw_hot_key: 0,
        h_icon_or_monitor: ptr::null_mut(),
        h_process: ptr::null_mut(),
    };

    let ok = unsafe { ShellExecuteExW(&mut info) };
    if ok == 0 {
        let err = unsafe { GetLastError() };
        eprintln!("{}", format_elevation_error(err));
        return if err == 0 { 1 } else { err as i32 };
    }
    if info.h_process.is_null() {
        return 0;
    }
    unsafe { WaitForSingleObject(info.h_process, INFINITE) };
    let mut exit_code: u32 = 0;
    unsafe {
        GetExitCodeProcess(info.h_process, &mut exit_code);
        CloseHandle(info.h_process);
    }
    exit_code as i32
}

#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Manifest { schema_version:u32, decoder_revision:String, ports:Vec<u16> }
fn argument(name:&str)->Result<String>{
    let args:Vec<String>=std::env::args().collect();
    let index=args.iter().position(|a|a==name).context(format!("Missing {name}"))?;
    args.get(index+1).cloned().context(format!("Missing value for {name}"))
}
fn load_protocol(protocol:&std::path::Path)->Result<(Manifest,HashMap<u16,Vec<u8>>,anime_game_data::AnimeGameData)> {
    let manifest:Manifest=serde_json::from_slice(&fs::read(protocol.join("manifest.json"))?)?;
    if manifest.schema_version!=1 || manifest.decoder_revision!="7dafbf0af0bfece23e46382dd3f991d39a5436ac" {
        bail!("协议包与采集程序不兼容，请一起更新");
    }
    let keys:HashMap<u16,String>=serde_json::from_slice(&fs::read(protocol.join("keys.json"))?)?;
    let keys=keys.into_iter().map(|(id,key)|Ok((id,BASE64_STANDARD.decode(key)?))).collect::<Result<HashMap<_,_>>>()?;
    let db=anime_game_data::AnimeGameData::new_from_reader(flate2::read::GzDecoder::new(fs::File::open(protocol.join("game_data.gz"))?))?;
    Ok((manifest,keys,db))
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--is-admin") {
        let is_admin = unsafe { IsUserAnAdmin() } != 0;
        println!("{}", json!({ "isAdmin": is_admin }));
        return Ok(());
    }
    if args.iter().any(|a| a == "--elevate") {
        std::process::exit(run_elevate(&args));
    }
    let rt = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    rt.block_on(async_main())
}

async fn async_main() -> Result<()> {
    if std::env::args().any(|a|a=="--check") {
        let (_,_,db)=load_protocol(&PathBuf::from(argument("--protocol")?))?;
        if std::env::args().any(|a|a=="--fixture") {
            println!("{}",json!({"accountKey":"a".repeat(64),"good":good::serialization_check()}));
        } else {
            println!("{}",json!({"version":env!("CARGO_PKG_VERSION"),"protocolReady":db.has_data()}));
        }
        return Ok(());
    }
    let pipe=argument("--pipe")?;let token=argument("--token")?;
    let protocol=PathBuf::from(argument("--protocol")?);
    let client=ClientOptions::new().open(&pipe).context("连接 GIAO 失败")?;
    let (reader,mut writer)=tokio::io::split(client);
    writer.write_all(format!("{}\n",json!({"token":token})).as_bytes()).await?;
    writer.flush().await?;
    send(&mut writer,json!({"type":"progress","message":"已获得管理员权限，正在初始化网络采集…","characters":false,"items":false})).await?;
    let result=run(protocol,BufReader::new(reader),&mut writer).await;
    if let Err(error)=result {
        let _=writer.write_all(format!("{}\n",json!({"type":"error","message":format!("{error:#}")})).as_bytes()).await;
    }
    writer.shutdown().await?;
    Ok(())
}
async fn send(writer:&mut (impl AsyncWriteExt+Unpin),value:Value)->Result<()> {
    writer.write_all(format!("{value}\n").as_bytes()).await?;writer.flush().await?;Ok(())
}
async fn run(protocol:PathBuf,mut reader:impl AsyncBufReadExt+Unpin,writer:&mut (impl AsyncWriteExt+Unpin))->Result<()> {
    let (manifest,keys,db)=load_protocol(&protocol)?;
    let mut data=PlayerData::new(db);let mut sniffer=GameSniffer::new().set_initial_keys(keys);
    let mut capture=Capture::new().context("无法启动 PktMon，请确认管理员授权且没有其他抓包任务")?;
    for (index,port) in manifest.ports.iter().enumerate(){
        capture.add_filter(PktMonFilter{name:format!("GIAO-{index}"),transport_protocol:Some(TransportProtocol::UDP),port:(*port).into(),..Default::default()})?;
    }
    let stream=capture.stream().context("无法启动捕获流")?;tokio::pin!(stream);
    send(writer,json!({"type":"progress","message":"采集已就绪，请从启动器启动原神并进入游戏","characters":false,"items":false})).await?;
    let timeout=tokio::time::sleep(Duration::from_secs(180));tokio::pin!(timeout);
    let(mut chars,mut items)=(false,false);let mut line=String::new();
    loop {
        tokio::select! {
            _=&mut timeout=>bail!("等待登录超时。请完全退出原神，重新开始采集，再从启动器启动游戏"),
            input=reader.read_line(&mut line)=>{
                let size=input?;
                if size==0 || line.contains("stop") {return Ok(());}
                line.clear();
            },
            packet=stream.next()=>{
                let packet=packet.context("捕获流已关闭")?;
                if let Some(GamePacket::Commands(commands))=sniffer.receive_packet(packet.payload.to_vec().clone()) {
                    for command in commands {
                        if let Some(avatars)=matches_avatar_packet(&command) {
                            data.process_characters(&avatars);chars=true;
                        }else if let Some(inventory)=matches_item_packet(&command) {
                            data.process_items(&inventory);items=true;
                        }
                    }
                    send(writer,json!({"type":"progress","message":"正在获取角色与背包数据","characters":chars,"items":items})).await?;
                    if chars&&items {
                        let settings=ExportSettings{include_characters:true,include_artifacts:true,include_weapons:true,include_materials:false,fake_initialize_4th_line:false,min_character_level:1,min_character_ascension:0,min_character_constellation:0,min_artifact_level:0,min_artifact_rarity:1,min_weapon_level:1,min_weapon_refinement:0,min_weapon_ascension:0,min_weapon_rarity:1};
                        let good:Value=serde_json::from_str(&data.export_genshin_optimizer(&settings)?)?;
                        data.validate_coverage(&good)?;
                        let account=data.account_key()?;
                        send(writer,json!({"type":"completed","accountKey":account,"good":good})).await?;
                        return Ok(());
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shellexecuteinfo_layout_matches_win64() {
        #[cfg(target_pointer_width = "64")]
        assert_eq!(std::mem::size_of::<ShellExecuteInfoW>(), 112);
    }

    #[test]
    fn quotes_windows_args_safely() {
        assert_eq!(quote_windows_arg("rpc"), "rpc");
        assert_eq!(quote_windows_arg("--pipe"), "--pipe");
        assert_eq!(quote_windows_arg(r"\\.\pipe\GIAO-scanner-123"), r"\\.\pipe\GIAO-scanner-123");
        assert_eq!(quote_windows_arg(r"D:\My Folder\giao capture"), r#""D:\My Folder\giao capture""#);
        assert_eq!(quote_windows_arg(r#"a"b\"#), r#""a\"b\\""#);
        assert_eq!(quote_windows_arg(""), r#""""#);
    }

    #[test]
    fn formats_cancel_and_access_errors() {
        assert!(format_elevation_error(ERROR_CANCELLED).contains("已取消"));
        assert!(format_elevation_error(ERROR_ACCESS_DENIED).contains("拒绝"));
    }
}
