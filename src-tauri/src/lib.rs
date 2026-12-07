use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, State, WindowEvent};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

mod escpos;
mod export;
mod printer;
#[cfg(desktop)]
mod updater;
mod vault;

pub struct AppLifecycleState {
    pub allow_close: AtomicBool,
}

impl Default for AppLifecycleState {
    fn default() -> Self {
        Self {
            allow_close: AtomicBool::new(false),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub platform: String,
    pub arch: String,
    pub version: String,
    pub is_debug: bool,
    pub vault_dir: String,
}

#[tauri::command]
fn app_runtime_info(app: tauri::AppHandle) -> Result<RuntimeInfo, String> {
    let dir = vault::vault_dir(&app)?;
    Ok(RuntimeInfo {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        version: app.package_info().version.to_string(),
        is_debug: cfg!(debug_assertions),
        vault_dir: dir.to_string_lossy().to_string(),
    })
}

#[tauri::command]
async fn app_confirm_exit(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    lifecycle: State<'_, AppLifecycleState>,
    vault_state: State<'_, vault::VaultState>,
) -> Result<(), String> {
    // Wait for any in-flight encrypted vault commit to finish before closing.
    {
        let _guard = vault_state.lock()?;
    }
    let _ = app.save_window_state(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED);
    lifecycle.allow_close.store(true, Ordering::SeqCst);
    window.close().map_err(|e| format!("Failed to close window: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_flags = StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED;

    let mut builder = tauri::Builder::default()
        .manage(AppLifecycleState::default())
        .manage(vault::VaultState::default())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(window_flags)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    {
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }))
            .plugin(tauri_plugin_updater::Builder::new().build())
            .manage(updater::PendingUpdate::default());
    }

    builder
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                let lifecycle = window.app_handle().state::<AppLifecycleState>();
                if !lifecycle.allow_close.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.emit("funzuno://close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_runtime_info,
            app_confirm_exit,
            #[cfg(desktop)]
            updater::app_check_update,
            #[cfg(desktop)]
            updater::app_install_update,
            vault::vault_load_all,
            vault::vault_write_key,
            vault::vault_write_batch,
            vault::vault_remove_key,
            vault::vault_pick_backup_file,
            vault::vault_save_safety_backup,
            printer::printer_list,
            printer::printer_print_receipt,
            printer::printer_test_print,
            export::export_pick_folder,
            export::export_save_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FunZuno POS");
}
