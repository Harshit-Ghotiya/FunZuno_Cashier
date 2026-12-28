use crate::store::{atomic_write_bytes, load_all_from_dir, store_dir, StoreState};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

const MAX_PRE_UPDATE_BACKUP_BYTES: usize = 64 * 1024 * 1024;
const PRE_UPDATE_BACKUP_RETENTION: usize = 5;

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub available: bool,
    pub current_version: String,
    pub version: Option<String>,
    pub date: Option<String>,
    pub body: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressEvent {
    pub stage: String,
    pub downloaded: u64,
    pub total: Option<u64>,
    pub percent: Option<u8>,
}

fn sanitize_version_token(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .take(32)
        .collect();
    if cleaned.is_empty() {
        "unknown".to_string()
    } else {
        cleaned
    }
}

fn write_pre_update_backup_in_dir(
    backup_dir: &Path,
    from_version: &str,
    to_version: &str,
    backup_json: &str,
) -> Result<PathBuf, String> {
    if backup_json.len() > MAX_PRE_UPDATE_BACKUP_BYTES {
        return Err("Pre-update backup payload exceeds 64 MB limit".to_string());
    }
    fs::create_dir_all(backup_dir)
        .map_err(|e| format!("Could not create pre-update backup folder: {e}"))?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let file_name = format!(
        "cafe-pos-backup-v{}-to-v{}-{}.json",
        sanitize_version_token(from_version),
        sanitize_version_token(to_version),
        ts
    );
    let final_path = backup_dir.join(&file_name);

    atomic_write_bytes(&final_path, backup_json.as_bytes())
        .map_err(|e| format!("Could not finalize pre-update backup: {e}"))?;

    // Prune older snapshots, retaining the most recent PRE_UPDATE_BACKUP_RETENTION files.
    if let Ok(entries) = fs::read_dir(backup_dir) {
        let mut backups: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| {
                p.is_file()
                    && p.extension().and_then(|ext| ext.to_str()) == Some("json")
                    && p.file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.starts_with("cafe-pos-backup-"))
                        .unwrap_or(false)
            })
            .collect();
        backups.sort();
        if backups.len() > PRE_UPDATE_BACKUP_RETENTION {
            let remove_count = backups.len() - PRE_UPDATE_BACKUP_RETENTION;
            for old in backups.into_iter().take(remove_count) {
                let _ = fs::remove_file(old);
            }
        }
    }

    Ok(final_path)
}

fn build_disk_store_backup_json(
    app: &tauri::AppHandle,
    store_state: &State<'_, StoreState>,
) -> Result<Option<String>, String> {
    let _guard = store_state.lock()?;
    let dir = store_dir(app)?;
    let keys = load_all_from_dir(&dir)?;
    if keys.is_empty() {
        return Ok(None);
    }
    let exported_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let payload = serde_json::json!({
        "schema": "cafe_pos_backup_v1",
        "exportedAtEpochSecs": exported_at,
        "keys": keys,
    });
    serde_json::to_string(&payload)
        .map(Some)
        .map_err(|e| format!("Could not serialize pre-update disk store snapshot: {e}"))
}

#[tauri::command]
pub async fn app_check_update(
    app: tauri::AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<UpdateCheckResult, String> {
    let current_version = app.package_info().version.to_string();
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| format!("Could not initialize updater: {e}"))?;

    let check_res = updater.check().await.map_err(|e| {
        format!(
            "Could not reach GitHub Releases. Connect this PC to the internet and try again. ({e})"
        )
    })?;

    let result = match check_res.as_ref() {
        Some(update) => UpdateCheckResult {
            available: true,
            current_version: update.current_version.clone(),
            version: Some(update.version.clone()),
            date: update.date.as_ref().map(|d| d.to_string()),
            body: update.body.clone(),
        },
        None => UpdateCheckResult {
            available: false,
            current_version,
            version: None,
            date: None,
            body: None,
        },
    };

    let mut guard = pending
        .0
        .lock()
        .map_err(|_| "Updater state lock poisoned; restart Cafe POS".to_string())?;
    *guard = check_res;

    Ok(result)
}

#[tauri::command]
pub async fn app_install_update(
    app: tauri::AppHandle,
    pending: State<'_, PendingUpdate>,
    store_state: State<'_, StoreState>,
    backup_json: Option<String>,
) -> Result<(), String> {
    let update = {
        let mut guard = pending
            .0
            .lock()
            .map_err(|_| "Updater state lock poisoned; restart Cafe POS".to_string())?;
        guard
            .take()
            .ok_or_else(|| "No pending update found. Click Check for Updates first.".to_string())?
    };

    let _ = app.emit(
        "cafe-pos://update-progress",
        UpdateProgressEvent {
            stage: "downloading".to_string(),
            downloaded: 0,
            total: None,
            percent: Some(0),
        },
    );

    let mut downloaded: u64 = 0;
    let mut last_percent: Option<u8> = Some(0);
    let mut last_emit_bytes: u64 = 0;
    let app_for_progress = app.clone();
    let app_for_finish = app.clone();

    let bytes = update
        .download(
            move |chunk_length, content_length| {
                downloaded = downloaded.saturating_add(chunk_length as u64);
                let pct = content_length
                    .filter(|&tot| tot > 0)
                    .map(|tot| ((downloaded.saturating_mul(100)) / tot).min(100) as u8);
                let should_emit = match (pct, last_percent) {
                    (Some(p), Some(prev)) => p != prev,
                    (Some(_), None) => true,
                    (None, _) => downloaded.saturating_sub(last_emit_bytes) >= 131_072,
                };
                if should_emit {
                    last_percent = pct;
                    last_emit_bytes = downloaded;
                    let _ = app_for_progress.emit(
                        "cafe-pos://update-progress",
                        UpdateProgressEvent {
                            stage: "downloading".to_string(),
                            downloaded,
                            total: content_length,
                            percent: pct,
                        },
                    );
                }
            },
            move || {
                let _ = app_for_finish.emit(
                    "cafe-pos://update-progress",
                    UpdateProgressEvent {
                        stage: "installing".to_string(),
                        downloaded: 0,
                        total: None,
                        percent: Some(100),
                    },
                );
            },
        )
        .await
        .map_err(|e| format!("Update download or signature verification failed: {e}"))?;

    let effective_backup = match backup_json.filter(|s| !s.trim().is_empty()) {
        Some(provided) => Some(provided),
        None => build_disk_store_backup_json(&app, &store_state)?,
    };

    if let Some(payload) = effective_backup {
        let backup_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Could not resolve app data directory: {e}"))?
            .join("pre-update-backups");
        write_pre_update_backup_in_dir(
            &backup_dir,
            &update.current_version,
            &update.version,
            &payload,
        )
        .map_err(|e| format!("Pre-update safety backup failed; update aborted safely: {e}"))?;
    }

    let _ = app.save_window_state(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);

    let _ = app.emit(
        "cafe-pos://update-progress",
        UpdateProgressEvent {
            stage: "restarting".to_string(),
            downloaded: bytes.len() as u64,
            total: Some(bytes.len() as u64),
            percent: Some(100),
        },
    );

    update
        .install(&bytes)
        .map_err(|err| format!("Update installation failed: {err}"))?;

    #[cfg(not(target_os = "windows"))]
    app.restart();

    #[cfg(target_os = "windows")]
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        sanitize_version_token, write_pre_update_backup_in_dir, MAX_PRE_UPDATE_BACKUP_BYTES,
        PRE_UPDATE_BACKUP_RETENTION,
    };
    use std::fs;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn sanitize_version_token_strips_path_traversal_and_specials() {
        assert_eq!(sanitize_version_token("../0.2.0/..\\evil"), "..0.2.0..evil");
        assert_eq!(sanitize_version_token("0.1.0-beta_1"), "0.1.0-beta_1");
        assert_eq!(sanitize_version_token("///"), "unknown");
    }

    #[test]
    fn pre_update_backup_writes_atomically_and_prunes_old_snapshots() {
        let dir = std::env::temp_dir().join(format!(
            "cafe_pos_updater_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);

        for idx in 0..7 {
            let path = write_pre_update_backup_in_dir(
                &dir,
                "0.1.1",
                &format!("0.2.{idx}"),
                &format!(r#"{{"index":{idx}}}"#),
            )
            .expect("backup should succeed");
            assert!(path.exists());
            thread::sleep(Duration::from_millis(5));
        }

        let files: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .flatten()
            .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("json"))
            .collect();
        assert_eq!(files.len(), PRE_UPDATE_BACKUP_RETENTION);

        let oversized = "x".repeat(MAX_PRE_UPDATE_BACKUP_BYTES + 1);
        assert!(write_pre_update_backup_in_dir(&dir, "0.1.1", "0.2.0", &oversized).is_err());

        let _ = fs::remove_dir_all(&dir);
    }
}
