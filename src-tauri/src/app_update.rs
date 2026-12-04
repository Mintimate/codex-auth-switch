use serde::{Deserialize, Serialize};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[cfg(target_os = "macos")]
use std::{
    ffi::OsString,
    io,
    path::Path,
    process::{Command, Stdio},
};
#[cfg(target_os = "macos")]
use tauri::Manager;

const GITHUB_UPDATE_ENDPOINT: &str =
    "https://github.com/Mintimate/codex-auth-switch/releases/latest/download/latest.json";
const CNB_UPDATE_ENDPOINT: &str = "https://cnb.cool/Mintimate/tool-forge/codex-auth-switch/-/releases/latest/download/latest.json";
const UPDATE_CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const UPDATE_DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(30 * 60);

#[derive(Debug, Clone, Copy, Deserialize)]
pub enum AppUpdateSource {
    #[serde(rename = "github")]
    GitHub,
    #[serde(rename = "cnb")]
    Cnb,
}

impl AppUpdateSource {
    fn endpoint(self) -> &'static str {
        match self {
            Self::GitHub => GITHUB_UPDATE_ENDPOINT,
            Self::Cnb => CNB_UPDATE_ENDPOINT,
        }
    }
}

pub struct AppUpdateState {
    pending: Mutex<Option<Update>>,
    operation_gate: tokio::sync::Mutex<()>,
    restart_required: AtomicBool,
}

impl Default for AppUpdateState {
    fn default() -> Self {
        Self {
            pending: Mutex::new(None),
            operation_gate: tokio::sync::Mutex::new(()),
            restart_required: AtomicBool::new(false),
        }
    }
}

impl AppUpdateState {
    fn clear_pending(&self) -> Result<(), String> {
        *self
            .pending
            .lock()
            .map_err(|error| format!("更新状态锁已失效: {error}"))? = None;
        Ok(())
    }

    fn store_pending(&self, update: Update) -> Result<(), String> {
        *self
            .pending
            .lock()
            .map_err(|error| format!("更新状态锁已失效: {error}"))? = Some(update);
        Ok(())
    }

    fn take_pending(&self) -> Result<Update, String> {
        self.pending
            .lock()
            .map_err(|error| format!("更新状态锁已失效: {error}"))?
            .take()
            .ok_or_else(|| "没有待安装的 Codex Auth Switch 更新，请先检查更新".to_string())
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AppUpdateStatus {
    Unsupported,
    UpToDate,
    Available,
    RestartRequired,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateCheckResult {
    pub status: AppUpdateStatus,
    pub current_version: String,
    pub version: Option<String>,
    pub body: Option<String>,
    pub date: Option<String>,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
enum AppUpdateEvent {
    #[serde(rename_all = "camelCase")]
    Started {
        content_length: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    Progress {
        chunk_length: usize,
    },
    Finished,
}

fn result(status: AppUpdateStatus, reason: Option<String>) -> AppUpdateCheckResult {
    AppUpdateCheckResult {
        status,
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        version: None,
        body: None,
        date: None,
        reason,
    }
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub async fn check_app_update(
    app: AppHandle,
    state: State<'_, AppUpdateState>,
    source: AppUpdateSource,
) -> Result<AppUpdateCheckResult, String> {
    let _guard = state.operation_gate.lock().await;

    if state.restart_required.load(Ordering::Relaxed) {
        return Ok(result(AppUpdateStatus::RestartRequired, None));
    }
    if tauri::is_dev() {
        state.clear_pending()?;
        return Ok(result(AppUpdateStatus::Unsupported, None));
    }

    let endpoint: tauri::Url = match source.endpoint().parse() {
        Ok(endpoint) => endpoint,
        Err(error) => {
            state.clear_pending()?;
            return Ok(result(AppUpdateStatus::Error, Some(error.to_string())));
        }
    };
    let updater = match app
        .updater_builder()
        .endpoints(vec![endpoint])
        .and_then(|builder| builder.timeout(UPDATE_CHECK_TIMEOUT).build())
    {
        Ok(updater) => updater,
        Err(error) => {
            state.clear_pending()?;
            return Ok(result(AppUpdateStatus::Error, Some(error.to_string())));
        }
    };

    let update = match updater.check().await {
        Ok(update) => update,
        Err(error) => {
            state.clear_pending()?;
            return Ok(result(AppUpdateStatus::Error, Some(error.to_string())));
        }
    };

    let Some(mut update) = update else {
        state.clear_pending()?;
        return Ok(result(AppUpdateStatus::UpToDate, None));
    };

    // GitHub Release assets can be much larger than the update manifest and may
    // be downloaded through a slower redirected CDN. Keep checks responsive,
    // but allow enough time for the signed application package itself.
    update.timeout = Some(UPDATE_DOWNLOAD_TIMEOUT);

    let check_result = AppUpdateCheckResult {
        status: AppUpdateStatus::Available,
        current_version: update.current_version.clone(),
        version: Some(update.version.clone()),
        body: update.body.clone(),
        date: update.date.as_ref().map(ToString::to_string),
        reason: None,
    };
    state.store_pending(update)?;
    Ok(check_result)
}

#[tauri::command]
pub async fn install_app_update(
    app: AppHandle,
    state: State<'_, AppUpdateState>,
) -> Result<bool, String> {
    let _guard = state.operation_gate.lock().await;
    let update = state.take_pending()?;
    let app_for_started = app.clone();
    let app_for_progress = app.clone();
    let app_for_finished = app.clone();
    let mut started = false;

    let download = update
        .download(
            move |chunk_length, content_length| {
                if !started {
                    let _ = app_for_started.emit(
                        "app-update-event",
                        AppUpdateEvent::Started { content_length },
                    );
                    started = true;
                }
                let _ = app_for_progress.emit(
                    "app-update-event",
                    AppUpdateEvent::Progress { chunk_length },
                );
            },
            move || {
                let _ = app_for_finished.emit("app-update-event", AppUpdateEvent::Finished);
            },
        )
        .await;

    let bytes = match download {
        Ok(bytes) => bytes,
        Err(error) => {
            state.store_pending(update)?;
            return Err(error.to_string());
        }
    };

    if let Err(error) = update.install(bytes) {
        state.store_pending(update)?;
        return Err(error.to_string());
    }
    state.restart_required.store(true, Ordering::Relaxed);
    // true 表示已安排重启，false 表示安装成功，需要手动重开。
    #[cfg(target_os = "macos")]
    let restart_scheduled = restart_after_update(&app).is_ok();
    #[cfg(not(target_os = "macos"))]
    let restart_scheduled = {
        app.request_restart();
        true
    };
    Ok(restart_scheduled)
}

#[cfg(target_os = "macos")]
fn restart_after_update(app: &AppHandle) -> io::Result<()> {
    let executable = tauri::process::current_binary(&app.env())?;
    let bundle = macos_app_bundle(&executable).ok_or(io::ErrorKind::InvalidInput)?;
    let mut command = command_after_exit(std::process::id());
    command.arg("/usr/bin/open").arg("-a").arg(bundle);
    // LaunchServices 可以改变工作目录，先按旧进程的工作目录解析相对路径。
    let working_dir = std::env::current_dir()?;
    for name in ["CODEX_HOME", "CODEX_BINARY", "PATH"] {
        if let Some(value) = std::env::var_os(name) {
            let value = match name {
                "CODEX_HOME" => working_dir.join(value).into_os_string(),
                "CODEX_BINARY" if value.as_encoded_bytes().contains(&b'/') => {
                    working_dir.join(value).into_os_string()
                }
                "PATH" => std::env::join_paths(
                    std::env::split_paths(&value).map(|path| working_dir.join(path)),
                )
                .map_err(io::Error::other)?,
                _ => value,
            };
            let mut assignment = OsString::from(name);
            assignment.push("=");
            assignment.push(value);
            command.arg("--env").arg(assignment);
        }
    }
    command.arg("--args").args(std::env::args_os().skip(1));
    command.spawn()?;
    app.exit(0);
    Ok(())
}

#[cfg(target_os = "macos")]
fn macos_app_bundle(executable: &Path) -> Option<&Path> {
    let macos = executable.parent()?;
    let contents = macos.parent()?;
    let bundle = contents.parent()?;
    (macos.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && bundle.extension()? == "app")
        .then_some(bundle)
}

#[cfg(target_os = "macos")]
fn command_after_exit(pid: u32) -> Command {
    // 最多等待约 30 秒，旧进程退出后交给 LaunchServices 启动新版。
    // 应用路径和启动参数不参与脚本解析。
    const WAIT_FOR_EXIT: &str = r#"
pid=$1
shift
attempts=0
while kill -0 "$pid" 2>/dev/null; do
    [ "$attempts" -lt 300 ] || exit 1
    attempts=$((attempts + 1))
    /bin/sleep 0.1
done
exec "$@"
"#;

    let mut command = Command::new("/bin/sh");
    command
        .args(["-p", "-c", WAIT_FOR_EXIT, "reopen-after-update"])
        .arg(pid.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    command
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn relaunch_waits_for_the_previous_process_to_exit() {
        let mut previous = Command::new("/bin/cat")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let bundle = "/Applications/Codex Auth Switch.app";
        let mut relaunch = command_after_exit(previous.id())
            .args(["/bin/echo", bundle])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();

        std::thread::sleep(Duration::from_millis(250));
        let early_exit = relaunch.try_wait().unwrap();
        assert!(previous.wait().unwrap().success());

        let output = relaunch.wait_with_output().unwrap();
        assert!(early_exit.is_none());
        assert!(output.status.success());
        assert_eq!(String::from_utf8(output.stdout).unwrap().trim_end(), bundle);
    }
}
