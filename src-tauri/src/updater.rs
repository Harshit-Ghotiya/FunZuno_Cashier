use serde::Serialize;
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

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
        .map_err(|_| "Updater state lock poisoned; restart FunZuno POS".to_string())?;
    *guard = check_res;

    Ok(result)
}

#[tauri::command]
pub async fn app_install_update(
    app: tauri::AppHandle,
    pending: State<'_, PendingUpdate>,
    lifecycle: State<'_, crate::AppLifecycleState>,
    vault_state: State<'_, crate::vault::VaultState>,
) -> Result<(), String> {
    let update = {
        let mut guard = pending
            .0
            .lock()
            .map_err(|_| "Updater state lock poisoned; restart FunZuno POS".to_string())?;
        guard
            .take()
            .ok_or_else(|| "No pending update found. Click Check for Updates first.".to_string())?
    };

    let _ = app.emit(
        "funzuno://update-progress",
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
                        "funzuno://update-progress",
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
                    "funzuno://update-progress",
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

    // Wait for any in-flight encrypted vault commit to finish and take a full
    // pre-update vault snapshot before launching the installer.
    {
        let _vault_guard = vault_state.lock()?;
        let vdir = crate::vault::vault_dir(&app)?;
        crate::vault::snapshot_vault_before_update(&vdir, &update.current_version, &update.version)
            .map_err(|e| format!("Pre-update vault backup failed; update aborted safely: {e}"))?;
    }

    let _ = app.save_window_state(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);
    lifecycle.allow_close.store(true, Ordering::SeqCst);

    let _ = app.emit(
        "funzuno://update-progress",
        UpdateProgressEvent {
            stage: "restarting".to_string(),
            downloaded: bytes.len() as u64,
            total: Some(bytes.len() as u64),
            percent: Some(100),
        },
    );

    if let Err(err) = update.install(&bytes) {
        lifecycle.allow_close.store(false, Ordering::SeqCst);
        return Err(format!("Update installation failed: {err}"));
    }

    #[cfg(not(target_os = "windows"))]
    app.restart();

    #[cfg(target_os = "windows")]
    Ok(())
}
