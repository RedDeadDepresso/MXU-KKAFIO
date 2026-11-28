//! 系统相关命令
//!
//! 提供权限检查、系统信息查询、全局选项设置等功能

use super::types::{SystemInfo, WebView2DirInfo};
use log::info;
use tokio::time::sleep;
use std::time::Duration;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 检查当前进程是否以管理员权限运行
pub fn is_elevated() -> bool {
    #[cfg(windows)]
    {
        use winsafe::co::{TOKEN, TOKEN_INFORMATION_CLASS};
        use winsafe::{TokenInfo, HPROCESS};

        if let Ok(token_handle) = HPROCESS::GetCurrentProcess().OpenProcessToken(TOKEN::QUERY) {
            let result = token_handle.GetTokenInformation(TOKEN_INFORMATION_CLASS::Elevation);
            if let Ok(TokenInfo::Elevation(elevation)) = result {
                elevation.TokenIsElevated()
            } else {
                false
            }
        } else {
            false
        }
    }

    #[cfg(not(windows))]
    {
        unsafe { libc::geteuid() == 0 }
    }
}

/// 以管理员权限重启应用
pub fn restart_as_admin(app_handle: tauri::AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winsafe::co::{SEE_MASK, SW};
        use winsafe::{ShellExecuteEx, SHELLEXECUTEINFO};

        let exe_path = std::env::current_exe().map_err(|e| format!("获取程序路径失败: {}", e))?;
        let exe_path_str = exe_path.to_string_lossy().to_string();

        info!("restart_as_admin: restarting with admin privileges");

        let result = ShellExecuteEx(&SHELLEXECUTEINFO {
            file: &exe_path_str,
            verb: Option::from("runas"),
            show: SW::SHOWNORMAL,
            mask: SEE_MASK::NOASYNC | SEE_MASK::FLAG_NO_UI,
            ..Default::default()
        });

        if let Err(e) = result {
            Err(format!("以管理员身份启动失败: 错误码 {}", e.raw()))
        } else {
            info!("restart_as_admin: new process started, exiting current");
            app_handle.exit(0);
            Ok(())
        }
    }

    #[cfg(not(windows))]
    {
        let _ = app_handle;
        Err("此功能仅在 Windows 上可用".to_string())
    }
}

/// 打开文件（使用系统默认程序）
#[tauri::command]
pub async fn open_file(file_path: String) -> Result<(), String> {
    info!("open_file: {}", file_path);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        Command::new("cmd")
            .args(["/c", "start", "", &file_path])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open file: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        Command::new("open")
            .arg(&file_path)
            .spawn()
            .map_err(|e| format!("Failed to open file: {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        use std::process::Command;
        Command::new("xdg-open")
            .arg(&file_path)
            .spawn()
            .map_err(|e| format!("Failed to open file: {}", e))?;
    }

    Ok(())
}

/// 检查本次启动是否来自开机自启动
#[tauri::command]
pub fn is_autostart() -> bool {
    std::env::args().any(|arg| arg == "--autostart")
}

/// 检查命令行是否包含 -h/--help 参数
pub fn has_help_flag() -> bool {
    std::env::args()
        .skip(1)
        .any(|arg| arg == "-h" || arg == "--help")
}

/// 生成命令行帮助文本
pub fn get_cli_help_text() -> String {
    let exe_name = std::env::current_exe()
        .ok()
        .and_then(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        })
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "mxu".to_string());

    format!(
        "\
MXU 命令行参数

用法:
  {exe_name} [参数]

参数:
  -h, --help
      显示本帮助并退出

  --autostart
      以开机自启动模式运行
      通常由 MXU 创建的系统自启动任务自动传入

  -i, --instance <实例名>
      指定自动执行时使用的实例名
      仅在 --autostart 模式下生效

  -q, --quit-after-run
      当本次启动实际触发自动执行后，在任务完成时自动退出

示例:
  {exe_name} --autostart --instance \"日常任务\"
  {exe_name} --autostart -i \"日常任务\" --quit-after-run
"
    )
}

fn get_cli_arg_value(short: &str, long: &str) -> Option<String> {
    let short_eq = format!("{}=", short);
    let long_eq = format!("{}=", long);
    let args: Vec<String> = std::env::args().collect();
    let mut iter = args.iter();
    while let Some(arg) = iter.next() {
        if arg == short || arg == long {
            if let Some(value) = iter.next() {
                if !value.starts_with('-') {
                    return Some(value.clone());
                }
            }
            return None;
        }
        if let Some(value) = arg.strip_prefix(&short_eq) {
            return Some(value.to_string());
        }
        if let Some(value) = arg.strip_prefix(&long_eq) {
            return Some(value.to_string());
        }
    }
    None
}

#[tauri::command]
pub fn get_start_instance() -> Option<String> {
    get_cli_arg_value("-i", "--instance")
}

#[tauri::command]
pub fn has_quit_after_run_flag() -> bool {
    std::env::args().any(|arg| arg == "-q" || arg == "--quit-after-run")
}

#[cfg(windows)]
pub fn migrate_legacy_autostart() {
    if has_legacy_registry_autostart() {
        if create_schtask_autostart().is_ok() {
            remove_legacy_registry_autostart();
        }
    }
    if schtask_autostart_needs_refresh() {
        let _ = create_schtask_autostart();
    }
}

#[cfg(windows)]
fn create_schtask_autostart() -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let exe_path = std::env::current_exe().map_err(|e| format!("获取程序路径失败: {}", e))?;
    let exe = exe_path.to_string_lossy();
    let output = std::process::Command::new("schtasks")
        .args([
            "/create", "/tn", "MXU",
            "/tr", &format!("\"{}\" --autostart", exe),
            "/sc", "onlogon",
            "/delay", "0000:30",
            "/it", "/rl", "highest", "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("执行 schtasks 失败: {}", e))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("创建计划任务失败: {}", stderr));
    }
    Ok(())
}

#[cfg(windows)]
fn schtask_autostart_needs_refresh() -> bool {
    use regex::Regex;
    use std::os::windows::process::CommandExt;
    let output = match std::process::Command::new("schtasks")
        .args(["/query", "/tn", "MXU", "/xml"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        Ok(o) if o.status.success() => o,
        _ => return false,
    };
    let xml = String::from_utf8_lossy(&output.stdout);
    let tag_equals = |tag: &str, expected: &str| -> bool {
        let pattern = format!(
            r"(?is)<\s*{}\s*>\s*{}\s*<\s*/\s*{}\s*>",
            regex::escape(tag), regex::escape(expected), regex::escape(tag)
        );
        Regex::new(&pattern).map(|re| re.is_match(&xml)).unwrap_or(false)
    };
    if !tag_equals("Enabled", "true") { return false; }
    !(tag_equals("LogonType", "InteractiveToken") && tag_equals("Delay", "PT30S"))
}

#[cfg(windows)]
fn remove_legacy_registry_autostart() {
    use winsafe::co::{KEY, REG_OPTION};
    use winsafe::HKEY;
    let key_result = HKEY::CURRENT_USER.RegOpenKeyEx(
        Some(r"Software\Microsoft\Windows\CurrentVersion\Run"),
        REG_OPTION::NoValue,
        KEY::SET_VALUE | KEY::QUERY_VALUE,
    );
    if let Ok(key) = key_result {
        for name in &["mxu", "MXU"] {
            let _ = key.RegDeleteValue(Some(name));
        }
    }
}

#[cfg(windows)]
fn has_legacy_registry_autostart() -> bool {
    use winsafe::co::{KEY, REG_OPTION};
    use winsafe::HKEY;
    let key_result = HKEY::CURRENT_USER.RegOpenKeyEx(
        Some(r"Software\Microsoft\Windows\CurrentVersion\Run"),
        REG_OPTION::NoValue,
        KEY::QUERY_VALUE,
    );
    if let Ok(key) = key_result {
        ["mxu", "MXU"].iter().any(|name| key.RegQueryValueEx(Some(name)).is_ok())
    } else {
        false
    }
}

#[tauri::command]
pub fn autostart_enable() -> Result<(), String> {
    #[cfg(windows)]
    {
        create_schtask_autostart()?;
        remove_legacy_registry_autostart();
        Ok(())
    }
    #[cfg(not(windows))]
    Err("此功能仅在 Windows 上可用".to_string())
}

#[tauri::command]
pub fn autostart_disable() -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("schtasks")
            .args(["/delete", "/tn", "MXU", "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        remove_legacy_registry_autostart();
        Ok(())
    }
    #[cfg(not(windows))]
    Err("此功能仅在 Windows 上可用".to_string())
}

#[tauri::command]
pub fn autostart_is_enabled() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let schtask = std::process::Command::new("schtasks")
            .args(["/query", "/tn", "MXU"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        schtask || has_legacy_registry_autostart()
    }
    #[cfg(not(windows))]
    false
}

#[tauri::command]
pub fn get_os() -> String {
    std::env::consts::OS.to_string()
}

#[tauri::command]
pub fn get_system_info() -> SystemInfo {
    let os = std::env::consts::OS.to_string();
    let info = os_info::get();
    let os_version = format!("{} {}", info.os_type(), info.version());
    let arch = std::env::consts::ARCH.to_string();
    let tauri_version = tauri::VERSION.to_string();
    SystemInfo { os, os_version, arch, tauri_version }
}

/// 获取 Web 服务器实际监听端口
#[tauri::command]
pub async fn get_web_server_port() -> u16 {
    let port = crate::web_server::get_actual_port();
    if port != 0 { return port; }
    for _ in 0..50 {
        sleep(Duration::from_millis(100)).await;
        let port = crate::web_server::get_actual_port();
        if port != 0 { return port; }
    }
    0
}

/// 获取本机局域网 IP
#[tauri::command]
pub fn get_local_lan_ip() -> Option<String> {
    crate::web_server::get_local_ip().map(|s| s.to_string())
}

/// 获取当前使用的 WebView2 目录
#[tauri::command]
pub fn get_webview2_dir() -> WebView2DirInfo {
    if let Ok(folder) = std::env::var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER") {
        WebView2DirInfo { path: folder, system: false }
    } else {
        WebView2DirInfo { path: String::new(), system: true }
    }
}
