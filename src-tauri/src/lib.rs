use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, State, WindowEvent};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

mod escpos;
mod export;
mod mailer;
mod printer;
#[cfg(desktop)]
mod updater;
mod vault;

/// Clamp a window rectangle to fit cleanly inside a monitor's visible work area
/// (excluding macOS menu bar/Dock and Windows taskbar at any 100%/125%/150% DPI scaling).
fn clamp_window_to_work_area(
    pos: (i32, i32),
    size: (u32, u32),
    wa_pos: (i32, i32),
    wa_size: (u32, u32),
) -> ((i32, i32), (u32, u32)) {
    let (x, y) = pos;
    let (w, h) = size;
    let (wa_x, wa_y) = wa_pos;
    let (wa_w, wa_h) = wa_size;
    if wa_w == 0 || wa_h == 0 {
        return (pos, size);
    }
    let clamped_w = w.min(wa_w).max(1);
    let clamped_h = h.min(wa_h).max(1);
    let max_x = wa_x.saturating_add(wa_w.saturating_sub(clamped_w) as i32);
    let max_y = wa_y.saturating_add(wa_h.saturating_sub(clamped_h) as i32);
    let clamped_x = x.clamp(wa_x, max_x.max(wa_x));
    let clamped_y = y.clamp(wa_y, max_y.max(wa_y));
    ((clamped_x, clamped_y), (clamped_w, clamped_h))
}

fn clamp_main_window_on_startup(win: &tauri::WebviewWindow) {
    if win.is_fullscreen().unwrap_or(false) {
        return;
    }
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else {
        return;
    };
    let wa = monitor.work_area();
    let Ok(pos) = win.outer_position() else {
        return;
    };
    let Ok(size) = win.outer_size() else {
        return;
    };
    let ((nx, ny), (nw, nh)) = clamp_window_to_work_area(
        (pos.x, pos.y),
        (size.width, size.height),
        (wa.position.x, wa.position.y),
        (wa.size.width, wa.size.height),
    );
    if nw != size.width || nh != size.height {
        let _ = win.set_size(PhysicalSize::new(nw, nh));
    }
    if nx != pos.x || ny != pos.y {
        let _ = win.set_position(PhysicalPosition::new(nx, ny));
    }
}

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
        .setup(|app| {
            if let Some(win) = app.get_webview_window("main") {
                clamp_main_window_on_startup(&win);
            }
            Ok(())
        })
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
            vault::vault_save_weekly_backup,
            printer::printer_list,
            printer::printer_print_receipt,
            printer::printer_test_print,
            export::export_pick_folder,
            export::export_save_file,
            mailer::email_test_smtp,
            mailer::email_send_gst_report,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FunZuno POS");
}

#[cfg(test)]
mod tests {
    use super::clamp_window_to_work_area;

    #[test]
    fn window_state_clamps_oversized_and_offscreen_bounds_to_monitor_work_area() {
        // Oversized macOS Retina restored state (2880x1800 @ 0,0) vs 2880x1740 work area @ 0,60
        let (pos, size) = clamp_window_to_work_area((0, 0), (2880, 1800), (0, 60), (2880, 1740));
        assert_eq!(pos, (0, 60));
        assert_eq!(size, (2880, 1740));

        // Windows 1366x768 laptop (taskbar 40px -> work area 1366x728) restoring 1440x900 off-screen
        let (pos, size) =
            clamp_window_to_work_area((-200, 400), (1440, 900), (0, 0), (1366, 728));
        assert_eq!(pos, (0, 0));
        assert_eq!(size, (1366, 728));

        // Normal centered window stays untouched
        let (pos, size) = clamp_window_to_work_area((80, 70), (1280, 800), (0, 30), (1440, 870));
        assert_eq!(pos, (80, 70));
        assert_eq!(size, (1280, 800));
    }
}
