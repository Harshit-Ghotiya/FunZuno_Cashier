use crate::vault::atomic_write_bytes;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri_plugin_dialog::DialogExt;
use zeroize::{Zeroize, Zeroizing};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSaveRequest {
    pub filename: String,
    pub data_base64: String,
    pub configured_dir: Option<String>,
    pub prompt_save_as: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSaveResult {
    pub saved: bool,
    pub cancelled: bool,
    pub path: String,
}

const ALLOWED_EXTENSIONS: [&str; 4] = ["xlsx", "json", "html", "bat"];
const MAX_EXPORT_BYTES: usize = 50 * 1024 * 1024;
const MAX_EXPORT_BASE64_BYTES: usize = MAX_EXPORT_BYTES * 2;

pub fn sanitize_export_filename(filename: &str) -> Result<String, String> {
    let trimmed = filename.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.bytes().any(|b| b < 0x20)
    {
        return Err("Invalid export filename".to_string());
    }
    let ext = Path::new(trimmed)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !ALLOWED_EXTENSIONS.contains(&ext.as_str()) {
        return Err(format!("Disallowed export extension '.{ext}'"));
    }
    Ok(trimmed.to_string())
}

pub fn resolve_unique_path(dir: &Path, filename: &str) -> PathBuf {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return candidate;
    }
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("export");
    let ext = Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("dat");
    let mut idx = 2u32;
    loop {
        let next = dir.join(format!("{stem}_{idx}.{ext}"));
        if !next.exists() {
            return next;
        }
        idx = idx.saturating_add(1);
    }
}

fn filter_label_for_ext(ext: &str) -> (&'static str, [&'static str; 1]) {
    match ext {
        "xlsx" => ("Protected Excel Workbook", ["xlsx"]),
        "json" => ("FunZuno Encrypted Backup", ["json"]),
        "html" => ("FunZuno Standalone HTML", ["html"]),
        "bat" => ("Windows Batch Launcher", ["bat"]),
        _ => ("FunZuno Export", ["dat"]),
    }
}

pub fn save_bytes_to_dir(dir: &Path, filename: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let safe_name = sanitize_export_filename(filename)?;
    if !dir.is_dir() {
        return Err(format!(
            "Configured export directory '{}' does not exist",
            dir.display()
        ));
    }
    let target = resolve_unique_path(dir, &safe_name);
    atomic_write_bytes(&target, bytes)?;
    Ok(target)
}

#[tauri::command]
pub async fn export_pick_folder(
    app: tauri::AppHandle,
    current_dir: Option<String>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app
            .dialog()
            .file()
            .set_title("Choose FunZuno Exports & Backups Folder");
        if let Some(cur) = current_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let p = PathBuf::from(cur);
            if p.is_dir() {
                builder = builder.set_directory(p);
            }
        }
        let Some(picked) = builder.blocking_pick_folder() else {
            return Ok(None);
        };
        let path_buf = picked
            .into_path()
            .map_err(|e| format!("Selected export folder is invalid: {e}"))?;

        // Verify write permission with an atomic probe write & removal
        let probe = path_buf.join(format!(".funzuno_write_test_{}.tmp", std::process::id()));
        atomic_write_bytes(&probe, b"ok")?;
        let _ = fs::remove_file(&probe);

        Ok(Some(path_buf.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("Folder picker task failed: {e}"))?
}

#[tauri::command]
pub async fn export_save_file(
    app: tauri::AppHandle,
    mut req: ExportSaveRequest,
) -> Result<ExportSaveResult, String> {
    let safe_name = sanitize_export_filename(&req.filename)?;
    if req.data_base64.len() > MAX_EXPORT_BASE64_BYTES {
        req.data_base64.zeroize();
        return Err("Export payload exceeds 50 MB safety limit".to_string());
    }
    let decoded = BASE64.decode(req.data_base64.as_bytes());
    req.data_base64.zeroize();
    let bytes = Zeroizing::new(decoded.map_err(|e| format!("Invalid export binary payload: {e}"))?);
    if bytes.len() > MAX_EXPORT_BYTES {
        return Err("Export payload exceeds 50 MB safety limit".to_string());
    }

    let configured = req
        .configured_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);

    if !req.prompt_save_as.unwrap_or(false) {
        if let Some(dir) = configured.as_ref().filter(|p| p.is_dir()).cloned() {
            let file_name = safe_name.clone();
            let target = tauri::async_runtime::spawn_blocking(move || {
                save_bytes_to_dir(&dir, &file_name, &bytes)
            })
            .await
            .map_err(|e| format!("Export save task failed: {e}"))??;
            return Ok(ExportSaveResult {
                saved: true,
                cancelled: false,
                path: target.to_string_lossy().to_string(),
            });
        }
    }

    let ext = Path::new(&safe_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || {
        let (label, exts) = filter_label_for_ext(&ext);
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Save FunZuno Export")
            .set_file_name(&safe_name)
            .add_filter(label, &exts);
        if let Some(dir) = configured.as_ref().filter(|p| p.is_dir()) {
            dialog = dialog.set_directory(dir);
        }
        let Some(picked) = dialog.blocking_save_file() else {
            return Ok(ExportSaveResult {
                saved: false,
                cancelled: true,
                path: String::new(),
            });
        };
        let target = picked
            .into_path()
            .map_err(|e| format!("Selected save path is unavailable: {e}"))?;
        atomic_write_bytes(&target, &bytes)?;
        Ok(ExportSaveResult {
            saved: true,
            cancelled: false,
            path: target.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("Save file dialog task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filename_validation_enforces_safe_extensions_and_no_traversal() {
        assert!(sanitize_export_filename("FunZuno_Sales_Customer_Report_2026-12-07.xlsx").is_ok());
        assert!(sanitize_export_filename("FunZuno_Encrypted_Vault_Backup_2026-12-07.json").is_ok());
        assert!(sanitize_export_filename("FunZuno_POS.html").is_ok());
        assert!(sanitize_export_filename("Start_FunZuno_POS.bat").is_ok());

        for bad in [
            "",
            "../evil.xlsx",
            "dir/report.xlsx",
            "dir\\report.xlsx",
            "malware.exe",
            "script.ps1",
            "no_extension",
        ] {
            assert!(sanitize_export_filename(bad).is_err(), "must reject {bad}");
        }
    }

    #[test]
    fn collision_safe_export_saves_bytes_without_clobbering() {
        let dir = std::env::temp_dir().join(format!("funzuno_export_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let p1 = save_bytes_to_dir(&dir, "report.xlsx", b"PK-first").unwrap();
        let p2 = save_bytes_to_dir(&dir, "report.xlsx", b"PK-second").unwrap();
        assert_eq!(p1.file_name().unwrap().to_str().unwrap(), "report.xlsx");
        assert_eq!(p2.file_name().unwrap().to_str().unwrap(), "report_2.xlsx");
        assert_eq!(fs::read(&p1).unwrap(), b"PK-first");
        assert_eq!(fs::read(&p2).unwrap(), b"PK-second");

        let _ = fs::remove_dir_all(&dir);
    }
}
