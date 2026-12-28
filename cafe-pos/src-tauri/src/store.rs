use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard};
use tauri::{Manager, State};

const KEY_PREFIX: &str = "cafe_pos_";
const MAX_KEY_LEN: usize = 128;
const MAX_VALUE_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_EXPORT_BYTES: usize = 32 * 1024 * 1024;
pub const DAILY_BACKUP_RETENTION: usize = 14;

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Default)]
pub struct StoreState(Mutex<()>);

impl StoreState {
    pub fn lock(&self) -> Result<MutexGuard<'_, ()>, String> {
        self.0
            .lock()
            .map_err(|_| "Desktop storage lock poisoned; please restart Zuno Star Cafe POS.".to_string())
    }
}

pub fn app_data_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve OS app_data_dir: {e}"))?;
    fs::create_dir_all(&base)
        .map_err(|e| format!("Could not create app data directory '{}': {e}", base.display()))?;
    Ok(base)
}

pub fn store_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app_data_root(app)?.join("store");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Could not create store directory '{}': {e}", dir.display()))?;
    Ok(dir)
}

pub fn is_windows_reserved_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or(name).trim();
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "CLOCK$"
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
    )
}

/// Enforce strict ASCII storage keys matching `^cafe_pos_[a-z0-9_]+$` (max 128 bytes)
/// and reject Windows reserved device names or path traversal tokens.
pub fn validate_key(key: &str) -> Result<(), String> {
    if key.len() <= KEY_PREFIX.len() || key.len() > MAX_KEY_LEN {
        return Err(format!(
            "Invalid storage key length ({}); must be {}..={MAX_KEY_LEN}",
            key.len(),
            KEY_PREFIX.len() + 1
        ));
    }
    if is_windows_reserved_name(key) {
        return Err(format!("Storage key '{key}' is a reserved Windows device name"));
    }
    if !key.starts_with(KEY_PREFIX) {
        return Err(format!(
            "Invalid storage key '{key}'; must start with '{KEY_PREFIX}'"
        ));
    }
    let suffix = &key[KEY_PREFIX.len()..];
    if suffix.is_empty()
        || !suffix
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
    {
        return Err(format!(
            "Invalid storage key '{key}'; allowed pattern is cafe_pos_[a-z0-9_]+"
        ));
    }
    if is_windows_reserved_name(suffix) {
        return Err(format!(
            "Storage key suffix in '{key}' is a reserved Windows device name"
        ));
    }
    Ok(())
}

fn key_path(dir: &Path, key: &str) -> Result<PathBuf, String> {
    validate_key(key)?;
    Ok(dir.join(format!("{key}.dat")))
}

pub fn rename_with_retry(src: &Path, dst: &Path) -> std::io::Result<()> {
    #[cfg(target_os = "windows")]
    {
        // Windows Defender / real-time AV or Search Indexer can briefly hold a handle
        // on freshly closed `.tmp` or target `.dat` files during atomic replacement.
        let backoffs_ms = [15u64, 25, 35, 50, 75, 100];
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
            std::io::Error::new(std::io::ErrorKind::PermissionDenied, "atomic rename failed")
        }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        fs::rename(src, dst)
    }
}

fn remove_file_with_retry(target: &Path) -> std::io::Result<()> {
    #[cfg(target_os = "windows")]
    {
        let backoffs_ms = [15u64, 25, 50];
        let mut last_err = None;
        for (attempt, delay) in std::iter::once(0u64)
            .chain(backoffs_ms.into_iter())
            .enumerate()
        {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(delay));
            }
            match fs::remove_file(target) {
                Ok(()) => return Ok(()),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
                Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
                    last_err = Some(e);
                }
                Err(e) => return Err(e),
            }
        }
        Err(last_err.unwrap_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::PermissionDenied, "remove_file failed")
        }))
    }
    #[cfg(not(target_os = "windows"))]
    {
        match fs::remove_file(target) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e),
        }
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
            if let Ok(dir_handle) = fs::File::open(parent) {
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

fn is_orphan_temp_filename(fname: &str) -> bool {
    (fname.starts_with('.') && fname.contains(".tmp.")) || fname.ends_with(".tmp")
}

pub fn load_all_from_dir(dir: &Path) -> Result<HashMap<String, String>, String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("Could not initialize store directory '{}': {e}", dir.display()))?;

    let mut entries = HashMap::new();
    let read_dir = fs::read_dir(dir)
        .map_err(|e| format!("Failed reading store directory '{}': {e}", dir.display()))?;

    for item in read_dir {
        let item = item.map_err(|e| format!("Store directory entry error: {e}"))?;
        let path = item.path();
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };

        // Clean up orphan incomplete temporary files left behind by hard power loss.
        if is_orphan_temp_filename(fname) && path.is_file() {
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

        let raw_bytes =
            fs::read(&path).map_err(|e| format!("Failed reading store key '{stem}': {e}"))?;
        let text = match String::from_utf8(raw_bytes) {
            Ok(s) => s,
            Err(err) => String::from_utf8_lossy(err.as_bytes()).into_owned(),
        };
        entries.insert(stem.to_string(), text);
    }

    Ok(entries)
}

pub fn write_key_in_dir(dir: &Path, key: &str, value: &str) -> Result<(), String> {
    if value.len() > MAX_VALUE_BYTES {
        return Err(format!(
            "Value for '{key}' exceeds {} MB safety limit",
            MAX_VALUE_BYTES / (1024 * 1024)
        ));
    }
    let target = key_path(dir, key)?;
    atomic_write_bytes(&target, value.as_bytes())
}

pub fn write_batch_in_dir(dir: &Path, entries: &HashMap<String, String>) -> Result<(), String> {
    // Validate all keys and payload sizes before touching disk so invalid batches fail cleanly.
    let mut sorted_keys: Vec<&String> = entries.keys().collect();
    sorted_keys.sort();

    for key in &sorted_keys {
        validate_key(key)?;
        if let Some(val) = entries.get(*key) {
            if val.len() > MAX_VALUE_BYTES {
                return Err(format!(
                    "Value for '{key}' exceeds {} MB safety limit",
                    MAX_VALUE_BYTES / (1024 * 1024)
                ));
            }
        }
    }

    for key in sorted_keys {
        if let Some(val) = entries.get(key) {
            let target = key_path(dir, key)?;
            atomic_write_bytes(&target, val.as_bytes())?;
        }
    }

    Ok(())
}

pub fn remove_key_in_dir(dir: &Path, key: &str) -> Result<(), String> {
    let target = key_path(dir, key)?;
    remove_file_with_retry(&target)
        .map_err(|e| format!("Failed removing store key '{key}': {e}"))
}

/// Sanitize and validate an export filename:
/// - Rejects any path traversal (`..`, `/`, `\`, `:`, NUL)
/// - Allows `.csv` and `.json` extensions only (case-insensitive)
/// - Rejects empty stems and Windows reserved device names (`CON.csv`, `NUL.json`, etc.)
/// - Normalizes stem characters to clean ASCII `[A-Za-z0-9_.-]`
pub fn sanitize_export_filename(filename: &str) -> Result<(String, String), String> {
    let trimmed = filename.trim();
    if trimmed.is_empty() {
        return Err("Export filename cannot be empty".to_string());
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return Err("Unsafe export filename: path traversal or separator characters are not allowed".to_string());
    }

    let lower = trimmed.to_ascii_lowercase();
    let (raw_stem, ext) = if lower.ends_with(".csv") {
        (&trimmed[..trimmed.len() - 4], "csv")
    } else if lower.ends_with(".json") {
        (&trimmed[..trimmed.len() - 5], "json")
    } else {
        return Err("Unsupported export file extension; only .csv and .json are allowed".to_string());
    };

    let raw_stem_trimmed = raw_stem.trim().trim_matches('.');
    if raw_stem_trimmed.is_empty() {
        return Err("Export filename stem cannot be empty".to_string());
    }
    if is_windows_reserved_name(raw_stem_trimmed) {
        return Err(format!(
            "Export filename '{trimmed}' uses a reserved Windows device name"
        ));
    }

    let mut clean_stem = String::with_capacity(raw_stem_trimmed.len().min(120));
    let mut prev_underscore = false;
    for ch in raw_stem_trimmed.chars() {
        if clean_stem.len() >= 120 {
            break;
        }
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-' | '.') {
            clean_stem.push(ch);
            prev_underscore = ch == '_';
        } else if !prev_underscore {
            clean_stem.push('_');
            prev_underscore = true;
        }
    }

    let clean_stem = clean_stem.trim_matches(|c| c == '.' || c == '_').to_string();
    if clean_stem.is_empty() || clean_stem.contains("..") || is_windows_reserved_name(&clean_stem) {
        return Err(format!("Export filename '{trimmed}' is not valid on Windows"));
    }

    Ok((clean_stem, ext.to_string()))
}

pub fn save_export_in_root(
    base_dir: &Path,
    filename: &str,
    content: &str,
) -> Result<PathBuf, String> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err("Export file exceeds the 32 MB safety limit".to_string());
    }
    let (stem, ext) = sanitize_export_filename(filename)?;
    let exports_dir = base_dir.join("Zuno_Cafe_Exports");
    fs::create_dir_all(&exports_dir).map_err(|e| {
        format!(
            "Could not create exports folder '{}': {e}",
            exports_dir.display()
        )
    })?;

    let mut target = exports_dir.join(format!("{stem}.{ext}"));
    if target.exists() {
        let mut idx = 2u32;
        loop {
            let candidate = exports_dir.join(format!("{stem}_{idx}.{ext}"));
            if !candidate.exists() {
                target = candidate;
                break;
            }
            idx = idx.saturating_add(1);
            if idx > 10_000 {
                return Err("Too many colliding export files in Zuno_Cafe_Exports".to_string());
            }
        }
    }

    atomic_write_bytes(&target, content.as_bytes())?;
    Ok(target)
}

pub fn validate_date_key(date_key: &str) -> Result<&str, String> {
    let trimmed = date_key.trim();
    let bytes = trimmed.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return Err(format!(
            "Invalid backup date key '{date_key}'; expected YYYY-MM-DD"
        ));
    }
    let digits_ok = bytes[0..4].iter().all(|b| b.is_ascii_digit())
        && bytes[5..7].iter().all(|b| b.is_ascii_digit())
        && bytes[8..10].iter().all(|b| b.is_ascii_digit());
    if !digits_ok {
        return Err(format!(
            "Invalid backup date key '{date_key}'; expected numeric YYYY-MM-DD"
        ));
    }
    let month: u32 = trimmed[5..7].parse().unwrap_or(0);
    let day: u32 = trimmed[8..10].parse().unwrap_or(0);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return Err(format!(
            "Out-of-range month or day in backup date key '{date_key}'"
        ));
    }
    Ok(trimmed)
}

pub fn save_rolling_backup_in_app_dir(
    app_data_dir: &Path,
    date_key: &str,
    content: &str,
    max_keep: usize,
) -> Result<PathBuf, String> {
    let clean_date = validate_date_key(date_key)?;
    if content.trim().is_empty() {
        return Err("Daily rolling backup content cannot be empty".to_string());
    }
    if content.len() > MAX_EXPORT_BYTES {
        return Err("Daily rolling backup exceeds the 32 MB safety limit".to_string());
    }
    let _: serde_json::Value = serde_json::from_str(content)
        .map_err(|e| format!("Daily rolling backup is not valid JSON: {e}"))?;

    let backups_dir = app_data_dir.join("backups");
    fs::create_dir_all(&backups_dir).map_err(|e| {
        format!(
            "Could not create backups directory '{}': {e}",
            backups_dir.display()
        )
    })?;

    let file_name = format!("zuno-cafe-daily-{clean_date}.json");
    let target = backups_dir.join(&file_name);

    // Clean orphan temp files and skip rewriting if today's valid backup already exists.
    let already_exists = target
        .metadata()
        .map(|m| m.is_file() && m.len() > 0)
        .unwrap_or(false);
    if !already_exists {
        atomic_write_bytes(&target, content.as_bytes())?;
    }

    let keep = max_keep.max(1);
    if let Ok(entries) = fs::read_dir(&backups_dir) {
        let mut daily_files: Vec<(String, PathBuf)> = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if is_orphan_temp_filename(name) && path.is_file() {
                let _ = fs::remove_file(&path);
                continue;
            }
            if path.is_file()
                && name.starts_with("zuno-cafe-daily-")
                && name.ends_with(".json")
                && name.len() == "zuno-cafe-daily-YYYY-MM-DD.json".len()
            {
                daily_files.push((name.to_string(), path));
            }
        }
        daily_files.sort_by(|a, b| a.0.cmp(&b.0));
        if daily_files.len() > keep {
            let remove_count = daily_files.len() - keep;
            for (_, old_path) in daily_files.into_iter().take(remove_count) {
                let _ = remove_file_with_retry(&old_path);
            }
        }
    }

    Ok(target)
}

#[tauri::command]
pub fn store_load_all(
    app: tauri::AppHandle,
    state: State<'_, StoreState>,
) -> Result<HashMap<String, String>, String> {
    let _guard = state.lock()?;
    let dir = store_dir(&app)?;
    load_all_from_dir(&dir)
}

#[tauri::command]
pub fn store_write_key(
    app: tauri::AppHandle,
    state: State<'_, StoreState>,
    key: String,
    value: String,
) -> Result<(), String> {
    let _guard = state.lock()?;
    let dir = store_dir(&app)?;
    write_key_in_dir(&dir, &key, &value)
}

#[tauri::command]
pub fn store_write_batch(
    app: tauri::AppHandle,
    state: State<'_, StoreState>,
    entries: HashMap<String, String>,
) -> Result<(), String> {
    let _guard = state.lock()?;
    let dir = store_dir(&app)?;
    write_batch_in_dir(&dir, &entries)
}

#[tauri::command]
pub fn store_remove_key(
    app: tauri::AppHandle,
    state: State<'_, StoreState>,
    key: String,
) -> Result<(), String> {
    let _guard = state.lock()?;
    let dir = store_dir(&app)?;
    remove_key_in_dir(&dir, &key)
}

#[tauri::command]
pub fn store_save_export(
    app: tauri::AppHandle,
    filename: String,
    content: String,
) -> Result<String, String> {
    // Prefer OS Downloads/Zuno_Cafe_Exports; fall back to app_data_dir()/Zuno_Cafe_Exports
    // if Downloads is unavailable or blocked by Windows Controlled Folder Access.
    if let Ok(dl_dir) = app.path().download_dir() {
        if let Ok(saved) = save_export_in_root(&dl_dir, &filename, &content) {
            return Ok(saved.to_string_lossy().to_string());
        }
    }
    let fallback_root = app_data_root(&app)?;
    let saved = save_export_in_root(&fallback_root, &filename, &content)?;
    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
pub fn store_save_rolling_backup(
    app: tauri::AppHandle,
    state: State<'_, StoreState>,
    date_key: String,
    content: String,
) -> Result<String, String> {
    let _guard = state.lock()?;
    let root = app_data_root(&app)?;
    let saved =
        save_rolling_backup_in_app_dir(&root, &date_key, &content, DAILY_BACKUP_RETENTION)?;
    Ok(saved.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_dir(tag: &str) -> PathBuf {
        let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "zuno_cafe_store_test_{tag}_{}_{}",
            std::process::id(),
            seq
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn key_validation_enforces_cafe_pos_prefix_ascii_and_rejects_traversal_or_reserved() {
        for valid in [
            "cafe_pos_settings_v1",
            "cafe_pos_orders_v1",
            "cafe_pos_order_history_v1",
            "cafe_pos_menu_items_v1",
            "cafe_pos_current_reg_order_id_v1",
            "cafe_pos_last_daily_backup_2026_12_27",
        ] {
            assert!(validate_key(valid).is_ok(), "expected valid key: {valid}");
        }

        for invalid in [
            "",
            "cafe_pos_",
            "settings_v1",
            "counter_pos_orders_v1",
            "cafe_pos_UPPERCASE",
            "cafe_pos_with-hyphen",
            "cafe_pos_with.dot",
            "cafe_pos_../evil",
            "../cafe_pos_orders_v1",
            "cafe_pos_a/b",
            "cafe_pos_a\\b",
            "cafe_pos_null\0key",
            "CON",
            "nul",
            "COM1",
            "LPT9",
            "cafe_pos_con",
            "cafe_pos_nul",
            &format!("cafe_pos_{}", "a".repeat(125)),
        ] {
            assert!(
                validate_key(invalid).is_err(),
                "expected invalid key rejected: {invalid}"
            );
        }
    }

    #[test]
    fn atomic_batch_read_write_remove_and_orphan_temp_cleanup() {
        let dir = temp_test_dir("batch_rw");

        // Simulate orphan crash artifacts and non-POS files in store dir
        fs::write(dir.join(".cafe_pos_orders_v1.dat.tmp.4242.1"), "partial_crash").unwrap();
        fs::write(dir.join("orphan.tmp"), "stale_tmp").unwrap();
        fs::write(dir.join("not_a_cafe_key.dat"), "ignored").unwrap();

        let mut batch = HashMap::new();
        batch.insert(
            "cafe_pos_settings_v1".to_string(),
            r#"{"name":"Zuno Café","currency":"INR"}"#.to_string(),
        );
        batch.insert(
            "cafe_pos_orders_v1".to_string(),
            r#"[{"id":"ord-1","orderNumber":"ZUNO-1","totalDueCents":27000}]"#.to_string(),
        );
        write_batch_in_dir(&dir, &batch).expect("valid batch write should succeed");

        // An invalid key inside a batch must abort without corrupting existing keys
        let mut bad_batch = HashMap::new();
        bad_batch.insert("cafe_pos_settings_v1".to_string(), "OVERWRITTEN".to_string());
        bad_batch.insert("../evil".to_string(), "pwn".to_string());
        assert!(write_batch_in_dir(&dir, &bad_batch).is_err());

        // Single key atomic overwrite + remove
        write_key_in_dir(&dir, "cafe_pos_active_operator_id_v1", "op-1").unwrap();
        write_key_in_dir(&dir, "cafe_pos_active_operator_id_v1", "op-2").unwrap();

        let loaded = load_all_from_dir(&dir).expect("load_all should succeed");
        assert_eq!(loaded.len(), 3);
        assert_eq!(
            loaded.get("cafe_pos_settings_v1").map(String::as_str),
            Some(r#"{"name":"Zuno Café","currency":"INR"}"#)
        );
        assert_eq!(
            loaded
                .get("cafe_pos_active_operator_id_v1")
                .map(String::as_str),
            Some("op-2")
        );
        assert!(!dir.join(".cafe_pos_orders_v1.dat.tmp.4242.1").exists());
        assert!(!dir.join("orphan.tmp").exists());

        remove_key_in_dir(&dir, "cafe_pos_active_operator_id_v1").unwrap();
        // Removing a non-existent key is idempotent
        remove_key_in_dir(&dir, "cafe_pos_active_operator_id_v1").unwrap();

        let after_remove = load_all_from_dir(&dir).unwrap();
        assert_eq!(after_remove.len(), 2);
        assert!(!after_remove.contains_key("cafe_pos_active_operator_id_v1"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_rejects_traversal_bad_extensions_and_auto_increments_collisions() {
        let dir = temp_test_dir("exports");

        for unsafe_name in [
            "",
            ".csv",
            ".json",
            "../orders.csv",
            "..\\backup.json",
            "sub/orders.csv",
            "sub\\orders.csv",
            "C:orders.csv",
            "orders.csv:ads",
            "CON.csv",
            "nul.json",
            "COM1.csv",
            "malware.exe",
            "script.bat",
            "notes.txt",
        ] {
            assert!(
                save_export_in_root(&dir, unsafe_name, "a,b\n1,2").is_err(),
                "expected export filename rejected: {unsafe_name}"
            );
        }

        let csv_bom = "\u{FEFF}Order,Amount\nZUNO-1,₹270\n";
        let p1 = save_export_in_root(&dir, "zuno_cafe_orders_2026-12-27.csv", csv_bom).unwrap();
        let p2 = save_export_in_root(&dir, "zuno_cafe_orders_2026-12-27.csv", "second").unwrap();
        let p3 = save_export_in_root(&dir, "zuno_cafe_orders_2026-12-27.csv", "third").unwrap();
        let p_json = save_export_in_root(
            &dir,
            "Zuno Cafe Backup (Today).JSON",
            r#"{"schema":"cafe_pos_backup_v1"}"#,
        )
        .unwrap();

        assert_eq!(
            p1.file_name().and_then(|s| s.to_str()),
            Some("zuno_cafe_orders_2026-12-27.csv")
        );
        assert_eq!(
            p2.file_name().and_then(|s| s.to_str()),
            Some("zuno_cafe_orders_2026-12-27_2.csv")
        );
        assert_eq!(
            p3.file_name().and_then(|s| s.to_str()),
            Some("zuno_cafe_orders_2026-12-27_3.csv")
        );
        assert_eq!(
            p_json.file_name().and_then(|s| s.to_str()),
            Some("Zuno_Cafe_Backup_Today.json")
        );
        assert_eq!(fs::read_to_string(&p1).unwrap(), csv_bom);
        assert_eq!(fs::read_to_string(&p2).unwrap(), "second");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rolling_daily_backup_skips_same_day_overwrite_and_prunes_to_14_most_recent() {
        let dir = temp_test_dir("rolling_backups");

        assert!(
            save_rolling_backup_in_app_dir(&dir, "../2026-12-27", "{}", DAILY_BACKUP_RETENTION)
                .is_err()
        );
        assert!(
            save_rolling_backup_in_app_dir(&dir, "2026-13-01", "{}", DAILY_BACKUP_RETENTION)
                .is_err()
        );
        assert!(
            save_rolling_backup_in_app_dir(&dir, "2026-12-27", "not json", DAILY_BACKUP_RETENTION)
                .is_err()
        );

        // Write 17 daily backups (days 01..=17)
        for day in 1..=17u32 {
            let date_key = format!("2026-12-{day:02}");
            let payload = format!(r#"{{"schema":"cafe_pos_backup_v1","day":{day}}}"#);
            let saved =
                save_rolling_backup_in_app_dir(&dir, &date_key, &payload, DAILY_BACKUP_RETENTION)
                    .unwrap();
            assert!(saved.exists());
        }

        // Calling again on day 17 must skip overwriting existing day-17 file
        let day17_path = save_rolling_backup_in_app_dir(
            &dir,
            "2026-12-17",
            r#"{"schema":"cafe_pos_backup_v1","day":999}"#,
            DAILY_BACKUP_RETENTION,
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(&day17_path).unwrap(),
            r#"{"schema":"cafe_pos_backup_v1","day":17}"#
        );

        let backups_dir = dir.join("backups");
        let mut names: Vec<String> = fs::read_dir(&backups_dir)
            .unwrap()
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .collect();
        names.sort();

        assert_eq!(names.len(), DAILY_BACKUP_RETENTION);
        assert_eq!(names.first().unwrap(), "zuno-cafe-daily-2026-12-04.json");
        assert_eq!(names.last().unwrap(), "zuno-cafe-daily-2026-12-17.json");

        let _ = fs::remove_dir_all(&dir);
    }
}
