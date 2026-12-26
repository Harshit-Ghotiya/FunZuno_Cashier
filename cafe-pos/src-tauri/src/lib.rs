use serde::Serialize;
use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

mod escpos;
mod printer;
#[cfg(desktop)]
mod updater;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub platform: String,
    pub arch: String,
    pub version: String,
    pub is_debug: bool,
}

#[tauri::command]
fn app_runtime_info(app: tauri::AppHandle) -> RuntimeInfo {
    RuntimeInfo {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        version: app.package_info().version.to_string(),
        is_debug: cfg!(debug_assertions),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let window_flags = StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED;

    let mut builder = tauri::Builder::default().plugin(
        tauri_plugin_window_state::Builder::new()
            .with_state_flags(window_flags)
            .build(),
    );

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
        .invoke_handler(tauri::generate_handler![
            app_runtime_info,
            #[cfg(desktop)]
            updater::app_check_update,
            #[cfg(desktop)]
            updater::app_install_update,
            printer::printer_list,
            printer::printer_print_receipt,
            printer::printer_test_print,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cafe POS application");
}
