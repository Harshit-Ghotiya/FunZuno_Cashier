use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
use zeroize::Zeroize;

const MAX_KEY_LEN: usize = 128;
const MAX_BACKUP_BYTES: usize = 10 * 1024 * 1024;
static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Default)]
pub struct VaultState(Mutex<()>);

impl VaultState {
    pub fn lock(&self) -> Result<MutexGuard<'_, ()>, String> {
        self.0
            .lock()
            .map_err(|_| "Vault lock poisoned; restart FunZuno POS safely".to_string())
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultLoadResult {
    pub entries: HashMap<String, String>,
    pub total_bytes: u64,
    pub vault_dir: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultBatchEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupPreview {
    pub format: String,
    pub exported_at: String,
    pub counts: Option<serde_json::Value>,
    pub is_encrypted: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupReadResult {
    pub filename: String,
    pub content: String,
    pub bytes: usize,
    pub preview: BackupPreview,
}

pub fn vault_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve OS app_data_dir: {e}"))?;
    let dir = base.join("vault");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create vault directory '{}': {e}", dir.display()))?;
    Ok(dir)
}

pub fn validate_key(key: &str) -> Result<(), String> {
    if key.is_empty() || key.len() > MAX_KEY_LEN {
        return Err(format!(
            "Invalid storage key length ({}); must be 1..={MAX_KEY_LEN}",
            key.len()
        ));
    }
    if !key
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        return Err(format!("Invalid storage key characters in '{key}'"));
    }
    let upper = key.to_ascii_uppercase();
    let is_reserved = matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if is_reserved {
        return Err(format!("Storage key '{key}' is a reserved OS device name"));
    }
    Ok(())
}

fn key_path(dir: &Path, key: &str) -> Result<PathBuf, String> {
    validate_key(key)?;
    Ok(dir.join(format!("{key}.dat")))
}

fn rename_with_retry(src: &Path, dst: &Path) -> std::io::Result<()> {
    #[cfg(target_os = "windows")]
    {
        let backoffs_ms = [15u64, 25, 35, 50, 50, 50];
        let mut last_err = None;
        for (attempt, delay) in std::iter::once(0u64)
            .chain(backoffs_ms.into_iter())
            .enumerate()
        {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(delay));
            }
            match fs::rename(src, dst) {
                Ok(()) => return Ok(()),
                Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
                    last_err = Some(e);
                }
                Err(e) => return Err(e),
            }
        }
        Err(last_err.unwrap_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::PermissionDenied, "rename failed")
        }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        fs::rename(src, dst)
    }
}

pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| format!("Target path '{}' has no parent directory", target.display()))?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create directory '{}': {e}", parent.display()))?;

    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| format!("Target path '{}' has invalid filename", target.display()))?;

    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let tmp_path = parent.join(format!(".{file_name}.tmp.{pid}.{seq}"));

    let write_res = (|| -> std::io::Result<()> {
        let mut opts = OpenOptions::new();
        opts.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts.open(&tmp_path)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        rename_with_retry(&tmp_path, target)?;
        #[cfg(unix)]
        {
            if let Ok(dir_handle) = File::open(parent) {
                let _ = dir_handle.sync_all();
            }
        }
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!(
            "Atomic write failed for '{}': {err}",
            target.display()
        ));
    }

    Ok(())
}

fn compute_dir_vault_bytes(dir: &Path) -> Result<u64, String> {
    let entries = fs::read_dir(dir)
        .map_err(|e| format!("Failed to read vault directory '{}': {e}", dir.display()))?;
    let mut total = 0u64;
    for entry in entries {
        let entry = entry.map_err(|e| format!("Vault directory entry error: {e}"))?;
        let path = entry.path();
        if path.is_file() && path.extension().and_then(|e| e.to_str()) == Some("dat") {
            let meta = entry
                .metadata()
                .map_err(|e| format!("Metadata error for '{}': {e}", path.display()))?;
            total = total.saturating_add(meta.len());
        }
    }
    Ok(total)
}

pub fn load_all_from_dir(dir: &Path) -> Result<VaultLoadResult, String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("Could not initialize vault dir '{}': {e}", dir.display()))?;
    let mut entries = HashMap::new();
    let mut total_bytes = 0u64;

    let read_dir = fs::read_dir(dir)
        .map_err(|e| format!("Failed to read vault directory '{}': {e}", dir.display()))?;

    for item in read_dir {
        let item = item.map_err(|e| format!("Vault read error: {e}"))?;
        let path = item.path();
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };

        // Remove leftover incomplete temp files from unexpected power cuts
        if fname.starts_with('.') && fname.contains(".tmp.") && path.is_file() {
            let _ = fs::remove_file(&path);
            continue;
        }

        if !path.is_file() || path.extension().and_then(|e| e.to_str()) != Some("dat") {
            continue;
        }

        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if validate_key(stem).is_err() {
            continue;
        }

        let text = fs::read_to_string(&path)
            .map_err(|e| format!("Failed reading vault key '{stem}': {e}"))?;
        total_bytes = total_bytes.saturating_add(text.len() as u64);
        entries.insert(stem.to_string(), text);
    }

    Ok(VaultLoadResult {
        entries,
        total_bytes,
        vault_dir: dir.to_string_lossy().to_string(),
    })
}

pub fn write_key_in_dir(dir: &Path, key: &str, value: &str) -> Result<u64, String> {
    let target = key_path(dir, key)?;
    atomic_write_bytes(&target, value.as_bytes())?;
    compute_dir_vault_bytes(dir)
}

pub fn write_batch_in_dir(
    dir: &Path,
    entries: &[VaultBatchEntry],
    remove_keys: &[String],
) -> Result<u64, String> {
    for entry in entries {
        validate_key(&entry.key)?;
    }
    for key in remove_keys {
        validate_key(key)?;
    }
    for entry in entries {
        let target = key_path(dir, &entry.key)?;
        atomic_write_bytes(&target, entry.value.as_bytes())?;
    }
    for key in remove_keys {
        let target = key_path(dir, key)?;
        match fs::remove_file(&target) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(format!("Failed removing vault key '{key}': {e}")),
        }
    }
    compute_dir_vault_bytes(dir)
}

pub fn remove_key_in_dir(dir: &Path, key: &str) -> Result<u64, String> {
    let target = key_path(dir, key)?;
    match fs::remove_file(&target) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Failed removing vault key '{key}': {e}")),
    }
    compute_dir_vault_bytes(dir)
}

pub fn inspect_backup_json(_filename: &str, raw: &str) -> Result<BackupPreview, String> {
    if raw.len() > MAX_BACKUP_BYTES {
        return Err("Backup file exceeds the 10 MB safety limit.".to_string());
    }
    let parsed: serde_json::Value =
        serde_json::from_str(raw).map_err(|e| format!("Backup file is not valid JSON: {e}"))?;

    let format = parsed
        .get("format")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let payload_is_str = parsed.get("payload").and_then(|v| v.as_str()).is_some();

    if format == "ENC_BACKUP_V2" && payload_is_str {
        let exported_at = parsed
            .get("exportedAt")
            .and_then(|v| v.as_str())
            .unwrap_or("--")
            .to_string();
        let counts = parsed.get("counts").cloned();
        return Ok(BackupPreview {
            format,
            exported_at,
            counts,
            is_encrypted: true,
        });
    }

    if parsed.get("vault").and_then(|v| v.as_object()).is_some() {
        let exported_at = parsed
            .get("exportedAt")
            .or_else(|| parsed.get("timestamp"))
            .and_then(|v| v.as_str())
            .unwrap_or("--")
            .to_string();
        return Ok(BackupPreview {
            format: "LEGACY_JSON_V1".to_string(),
            exported_at,
            counts: parsed.get("counts").cloned(),
            is_encrypted: false,
        });
    }

    Err("Selected JSON is not a valid FunZuno POS backup (ENC_BACKUP_V2 or legacy).".to_string())
}

pub fn save_safety_backup_in_dir(
    dir: &Path,
    filename: &str,
    content: &str,
) -> Result<String, String> {
    let trimmed = filename.trim();
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") {
        return Err("Unsafe safety backup filename".to_string());
    }
    let base = Path::new(trimmed)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid safety backup filename".to_string())?;
    if base.is_empty()
        || !base.to_ascii_lowercase().ends_with(".json")
        || !base
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
    {
        return Err("Unsafe safety backup filename".to_string());
    }
    let safety_dir = dir.join("safety-backups");
    let mut target = safety_dir.join(base);
    if target.exists() {
        let stem = target
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("backup");
        let mut idx = 2u32;
        loop {
            let candidate = safety_dir.join(format!("{stem}_{idx}.json"));
            if !candidate.exists() {
                target = candidate;
                break;
            }
            idx = idx.saturating_add(1);
        }
    }
    atomic_write_bytes(&target, content.as_bytes())?;
    Ok(target.to_string_lossy().to_string())
}

pub fn save_weekly_gst_backup_in_dir(
    dir: &Path,
    filename: &str,
    content: &str,
    max_keep: usize,
) -> Result<String, String> {
    let trimmed = filename.trim();
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains("..") {
        return Err("Unsafe weekly backup filename".to_string());
    }
    let base = Path::new(trimmed)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid weekly backup filename".to_string())?;
    if base.is_empty()
        || !base.to_ascii_lowercase().ends_with(".json")
        || !base
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
    {
        return Err("Unsafe weekly backup filename".to_string());
    }
    let weekly_dir = dir.join("weekly-backups");
    let target = weekly_dir.join(base);
    atomic_write_bytes(&target, content.as_bytes())?;

    let keep = max_keep.max(1);
    if let Ok(entries) = fs::read_dir(&weekly_dir) {
        let mut json_files: Vec<(String, PathBuf)> = entries
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let path = e.path();
                let name = e.file_name().to_string_lossy().to_string();
                if path.is_file() && name.to_ascii_lowercase().ends_with(".json") {
                    Some((name, path))
                } else {
                    None
                }
            })
            .collect();
        json_files.sort_by(|a, b| a.0.cmp(&b.0));
        if json_files.len() > keep {
            let remove_count = json_files.len() - keep;
            for (_, old_path) in json_files.into_iter().take(remove_count) {
                let _ = fs::remove_file(old_path);
            }
        }
    }

    Ok(target.to_string_lossy().to_string())
}

fn sanitize_version_tag(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(24)
        .collect();
    if cleaned.is_empty() {
        "unknown".to_string()
    } else {
        cleaned
    }
}

pub fn snapshot_vault_before_update(
    dir: &Path,
    from_version: &str,
    to_version: &str,
) -> Result<PathBuf, String> {
    snapshot_vault_before_update_with_limit(dir, from_version, to_version, 5)
}

fn snapshot_vault_before_update_with_limit(
    dir: &Path,
    from_version: &str,
    to_version: &str,
    max_keep: usize,
) -> Result<PathBuf, String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("Could not access vault dir '{}': {e}", dir.display()))?;
    let backups_root = dir.join("pre-update-backups");
    fs::create_dir_all(&backups_root)
        .map_err(|e| format!("Could not create pre-update-backups dir: {e}"))?;

    let epoch = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let snap_name = format!(
        "{epoch:012}_{seq:04}_v{}_to_v{}",
        sanitize_version_tag(from_version),
        sanitize_version_tag(to_version)
    );
    let snap_dir = backups_root.join(&snap_name);
    fs::create_dir_all(&snap_dir)
        .map_err(|e| format!("Could not create pre-update snapshot dir: {e}"))?;

    let entries = fs::read_dir(dir)
        .map_err(|e| format!("Could not read vault dir for pre-update snapshot: {e}"))?;
    for item in entries {
        let item = item.map_err(|e| format!("Vault snapshot entry error: {e}"))?;
        let path = item.path();
        if !path.is_file() || path.extension().and_then(|e| e.to_str()) != Some("dat") {
            continue;
        }
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let bytes = fs::read(&path)
            .map_err(|e| format!("Failed reading '{}' for pre-update snapshot: {e}", path.display()))?;
        atomic_write_bytes(&snap_dir.join(fname), &bytes)?;
    }

    let keep = max_keep.max(1);
    if let Ok(read_snaps) = fs::read_dir(&backups_root) {
        let mut dirs: Vec<(String, PathBuf)> = read_snaps
            .filter_map(|e| e.ok())
            .filter_map(|e| {
                let p = e.path();
                if p.is_dir() {
                    Some((e.file_name().to_string_lossy().to_string(), p))
                } else {
                    None
                }
            })
            .collect();
        dirs.sort_by(|a, b| a.0.cmp(&b.0));
        if dirs.len() > keep {
            let remove_count = dirs.len() - keep;
            for (_, old_dir) in dirs.into_iter().take(remove_count) {
                let _ = fs::remove_dir_all(old_dir);
            }
        }
    }

    Ok(snap_dir)
}

#[tauri::command]
pub fn vault_load_all(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
) -> Result<VaultLoadResult, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    load_all_from_dir(&dir)
}

#[tauri::command]
pub fn vault_write_key(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
    key: String,
    value: String,
) -> Result<u64, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    write_key_in_dir(&dir, &key, &value)
}

#[tauri::command]
pub fn vault_write_batch(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
    entries: Vec<VaultBatchEntry>,
    remove_keys: Vec<String>,
) -> Result<u64, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    write_batch_in_dir(&dir, &entries, &remove_keys)
}

#[tauri::command]
pub fn vault_remove_key(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
    key: String,
) -> Result<u64, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    remove_key_in_dir(&dir, &key)
}

#[tauri::command]
pub fn vault_save_safety_backup(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
    filename: String,
    mut content: String,
) -> Result<String, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    let res = save_safety_backup_in_dir(&dir, &filename, &content);
    content.zeroize();
    res
}

#[tauri::command]
pub async fn vault_pick_backup_file(
    app: tauri::AppHandle,
) -> Result<Option<BackupReadResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .set_title("Select FunZuno Encrypted Backup (.json)")
            .add_filter("FunZuno Backup JSON", &["json"])
            .blocking_pick_file();

        let Some(file_path) = picked else {
            return Ok(None);
        };

        let path_buf = file_path
            .into_path()
            .map_err(|e| format!("Selected backup path is unavailable: {e}"))?;

        let meta = fs::metadata(&path_buf)
            .map_err(|e| format!("Could not read backup file metadata: {e}"))?;
        if meta.len() > MAX_BACKUP_BYTES as u64 {
            return Err("Backup file exceeds the 10 MB safety limit.".to_string());
        }

        let content = fs::read_to_string(&path_buf)
            .map_err(|e| format!("Could not read backup file as UTF-8 text: {e}"))?;
        let filename = path_buf
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("backup.json")
            .to_string();

        let preview = inspect_backup_json(&filename, &content)?;
        let bytes = content.len();
        Ok(Some(BackupReadResult {
            filename,
            content,
            bytes,
            preview,
        }))
    })
    .await
    .map_err(|e| format!("Backup picker task failed: {e}"))?
}

#[tauri::command]
pub fn vault_save_weekly_backup(
    app: tauri::AppHandle,
    state: State<'_, VaultState>,
    filename: String,
    mut content: String,
) -> Result<String, String> {
    let _guard = state.lock()?;
    let dir = vault_dir(&app)?;
    let res = save_weekly_gst_backup_in_dir(&dir, &filename, &content, 12);
    content.zeroize();
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "funzuno_vault_test_{tag}_{}_{}",
            std::process::id(),
            seq
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn key_validation_accepts_schema_v3_keys_and_blocks_traversal() {
        for valid in [
            "funzuno_auth_envelope_v1",
            "funzuno_encrypted_vault_v1",
            "funzuno_live_sessions_v1",
            "funzuno_customers_v1",
            "funzuno_park_config_v2",
            "funzuno_receipt_seq_v1",
            "funzuno_auth_verifier_v1",
            "funzuno_pending_commit_v1",
            "funzuno_archive_v1_2026-12",
            "funzuno_quarantine_v1_encrypted_vault_v1_1700000000",
        ] {
            assert!(validate_key(valid).is_ok(), "expected valid key: {valid}");
        }

        for invalid in [
            "",
            ".",
            "..",
            "../secret",
            "a/b",
            "a\\b",
            "key.json",
            "key\0null",
            "CON",
            "nul",
            "COM1",
            "LPT9",
            &"a".repeat(129),
        ] {
            assert!(
                validate_key(invalid).is_err(),
                "expected invalid key rejected: {invalid}"
            );
        }
    }

    #[test]
    fn atomic_write_overwrites_cleanly_and_leaves_no_temp_files() {
        let dir = temp_test_dir("atomic");
        let b1 = write_key_in_dir(&dir, "funzuno_encrypted_vault_v1", "ENC_V1:s1:i1:c1").unwrap();
        assert_eq!(b1, "ENC_V1:s1:i1:c1".len() as u64);

        let b2 = write_key_in_dir(&dir, "funzuno_encrypted_vault_v1", "ENC_V1:s2:i2:c2_longer")
            .unwrap();
        assert_eq!(b2, "ENC_V1:s2:i2:c2_longer".len() as u64);

        let loaded = load_all_from_dir(&dir).unwrap();
        assert_eq!(
            loaded.entries.get("funzuno_encrypted_vault_v1").map(String::as_str),
            Some("ENC_V1:s2:i2:c2_longer")
        );

        let leftover_temps: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| {
                e.file_name()
                    .to_str()
                    .map(|n| n.contains(".tmp."))
                    .unwrap_or(false)
            })
            .collect();
        assert!(leftover_temps.is_empty(), "must leave zero .tmp files");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn batch_write_commits_all_keys_cleans_journal_and_prunes_orphan_temps() {
        let dir = temp_test_dir("batch");
        fs::write(dir.join(".funzuno_encrypted_vault_v1.dat.tmp.99.1"), "crash").unwrap();

        write_key_in_dir(&dir, "funzuno_pending_commit_v1", "ENC_V1:pending").unwrap();
        let entries = vec![
            VaultBatchEntry {
                key: "funzuno_encrypted_vault_v1".into(),
                value: "ENC_V1:vault".into(),
            },
            VaultBatchEntry {
                key: "funzuno_customers_v1".into(),
                value: "ENC_V1:cust".into(),
            },
        ];
        write_batch_in_dir(&dir, &entries, &["funzuno_pending_commit_v1".into()]).unwrap();

        let loaded = load_all_from_dir(&dir).unwrap();
        assert_eq!(loaded.entries.len(), 2);
        assert!(!loaded.entries.contains_key("funzuno_pending_commit_v1"));
        assert_eq!(
            loaded.entries.get("funzuno_customers_v1").map(String::as_str),
            Some("ENC_V1:cust")
        );
        assert!(!dir
            .join(".funzuno_encrypted_vault_v1.dat.tmp.99.1")
            .exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_inspection_validates_enc_backup_v2_and_rejects_oversize_or_invalid() {
        let valid_v2 = r#"{
            "app": "FunZuno POS",
            "format": "ENC_BACKUP_V2",
            "version": 3,
            "exportedAt": "2026-12-07T10:00:00.000Z",
            "counts": { "dates": 2, "receipts": 14, "sessions": 1, "customers": 8, "sequence": 1015 },
            "payload": "ENC_V1:AAAA:BBBB:CCCC"
        }"#;
        let preview = inspect_backup_json("backup.json", valid_v2).unwrap();
        assert_eq!(preview.format, "ENC_BACKUP_V2");
        assert!(preview.is_encrypted);

        assert!(inspect_backup_json("bad.json", "{not json").is_err());
        assert!(inspect_backup_json("wrong.json", r#"{"hello":"world"}"#).is_err());

        let huge = "x".repeat(MAX_BACKUP_BYTES + 1);
        assert!(inspect_backup_json("huge.json", &huge).is_err());
    }

    #[test]
    fn weekly_gst_backup_saves_atomically_and_prunes_oldest_beyond_retention() {
        let dir = temp_test_dir("weekly_gst");
        assert!(save_weekly_gst_backup_in_dir(&dir, "../evil.json", "{}", 3).is_err());
        assert!(save_weekly_gst_backup_in_dir(&dir, "bad.txt", "{}", 3).is_err());

        for name in [
            "FunZuno_GST_Weekly_Backup_2026-10-01.json",
            "FunZuno_GST_Weekly_Backup_2026-10-08.json",
            "FunZuno_GST_Weekly_Backup_2026-10-15.json",
            "FunZuno_GST_Weekly_Backup_2026-10-22.json",
        ] {
            let saved = save_weekly_gst_backup_in_dir(&dir, name, r#"{"format":"ENC_BACKUP_V2"}"#, 3).unwrap();
            assert!(Path::new(&saved).exists());
        }

        let weekly_dir = dir.join("weekly-backups");
        let mut remaining: Vec<String> = fs::read_dir(&weekly_dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        remaining.sort();
        assert_eq!(
            remaining,
            vec![
                "FunZuno_GST_Weekly_Backup_2026-10-08.json",
                "FunZuno_GST_Weekly_Backup_2026-10-15.json",
                "FunZuno_GST_Weekly_Backup_2026-10-22.json",
            ]
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn safety_backup_rejects_path_traversal_and_subdirectories() {
        let dir = temp_test_dir("safety_traversal");
        assert!(save_safety_backup_in_dir(&dir, "../evil.json", "{}").is_err());
        assert!(save_safety_backup_in_dir(&dir, "dir/evil.json", "{}").is_err());
        assert!(save_safety_backup_in_dir(&dir, "dir\\evil.json", "{}").is_err());
        let saved = save_safety_backup_in_dir(&dir, "pre_restore_2026-12-09.json", "{}").unwrap();
        assert!(Path::new(&saved).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn pre_update_snapshot_copies_all_dat_files_and_prunes_oldest() {
        let dir = temp_test_dir("pre_update_snap");
        write_key_in_dir(&dir, "funzuno_auth_envelope_v1", r#"{"enc":"auth"}"#).unwrap();
        write_key_in_dir(&dir, "funzuno_encrypted_vault_v1", "ENC_V1:s:i:c").unwrap();
        write_key_in_dir(&dir, "funzuno_customers_v1", "ENC_V1:s:i:cust").unwrap();

        let mut last_snap = PathBuf::new();
        for idx in 1..=7 {
            last_snap = snapshot_vault_before_update_with_limit(
                &dir,
                "0.4.0",
                &format!("0.4.{idx}"),
                5,
            )
            .unwrap();
        }
        assert!(last_snap.join("funzuno_auth_envelope_v1.dat").exists());
        assert_eq!(
            fs::read_to_string(last_snap.join("funzuno_customers_v1.dat")).unwrap(),
            "ENC_V1:s:i:cust"
        );

        let backups_root = dir.join("pre-update-backups");
        let count = fs::read_dir(&backups_root)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.path().is_dir())
            .count();
        assert_eq!(count, 5, "must retain only the latest 5 pre-update snapshots");
        let _ = fs::remove_dir_all(&dir);
    }
}
