use crate::escpos::{build_receipt_escpos, build_test_receipt_escpos, CafeReceiptPayload};
use crate::receipt_rasters::DEFAULT_CAFE_NAME;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
    pub name: String,
    pub is_default: bool,
    pub status: String,
    pub is_ready: bool,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintResult {
    pub ok: bool,
    pub printer_name: String,
    pub bytes_written: usize,
    pub message: String,
}

#[cfg(target_os = "windows")]
mod os_impl {
    use super::*;
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_INSUFFICIENT_BUFFER, HANDLE};
    use windows_sys::Win32::Graphics::Printing::{
        ClosePrinter, EndDocPrinter, EndPagePrinter, EnumPrintersW, GetDefaultPrinterW,
        GetPrinterW, OpenPrinterW, StartDocPrinterW, StartPagePrinter, WritePrinter, DOC_INFO_1W,
        PRINTER_ATTRIBUTE_WORK_OFFLINE, PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL,
        PRINTER_INFO_2W, PRINTER_STATUS_DOOR_OPEN, PRINTER_STATUS_ERROR, PRINTER_STATUS_OFFLINE,
        PRINTER_STATUS_PAPER_JAM, PRINTER_STATUS_PAPER_OUT, PRINTER_STATUS_PAPER_PROBLEM,
        PRINTER_STATUS_PAUSED, PRINTER_STATUS_SERVER_OFFLINE, PRINTER_STATUS_USER_INTERVENTION,
    };

    struct PrinterHandle(HANDLE);

    impl Drop for PrinterHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    ClosePrinter(self.0);
                }
            }
        }
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    // SAFETY: Caller must provide either a null pointer or a valid NUL-terminated
    // UTF-16 buffer allocated by Win32 `EnumPrintersW` / `GetPrinterW`. Length is
    // bounded to MAX_PRINTER_NAME_UTF16 so a corrupted spooler buffer cannot walk
    // unbounded memory.
    unsafe fn pwstr_to_string(ptr: *const u16) -> String {
        const MAX_PRINTER_NAME_UTF16: usize = 1024;
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while len < MAX_PRINTER_NAME_UTF16 && *ptr.add(len) != 0 {
            len += 1;
        }
        OsString::from_wide(std::slice::from_raw_parts(ptr, len))
            .to_string_lossy()
            .into_owned()
    }

    fn decode_status(status: u32, attributes: u32) -> (String, bool, Option<String>) {
        if (status & PRINTER_STATUS_PAPER_OUT) != 0 {
            return (
                "PAPER_OUT".to_string(),
                false,
                Some("Thermal paper roll is out. Load 80mm paper and retry.".to_string()),
            );
        }
        if (status & PRINTER_STATUS_PAPER_JAM) != 0 {
            return (
                "PAPER_JAM".to_string(),
                false,
                Some("Paper jam detected in thermal printer.".to_string()),
            );
        }
        if (status & PRINTER_STATUS_DOOR_OPEN) != 0 {
            return (
                "DOOR_OPEN".to_string(),
                false,
                Some("Printer cover/lid is open. Close lid firmly and retry.".to_string()),
            );
        }
        if (status & (PRINTER_STATUS_OFFLINE | PRINTER_STATUS_SERVER_OFFLINE)) != 0
            || (attributes & PRINTER_ATTRIBUTE_WORK_OFFLINE) != 0
        {
            return (
                "OFFLINE".to_string(),
                false,
                Some("Printer is offline or USB cable is disconnected.".to_string()),
            );
        }
        if (status & PRINTER_STATUS_PAUSED) != 0 {
            return (
                "PAUSED".to_string(),
                false,
                Some(
                    "Windows print queue is paused. Resume printer in Devices & Printers."
                        .to_string(),
                ),
            );
        }
        if (status
            & (PRINTER_STATUS_ERROR
                | PRINTER_STATUS_PAPER_PROBLEM
                | PRINTER_STATUS_USER_INTERVENTION))
            != 0
        {
            return (
                "ERROR".to_string(),
                false,
                Some(
                    "Printer reported a hardware error. Check power and paper roll.".to_string(),
                ),
            );
        }
        ("READY".to_string(), true, None)
    }

    fn get_default_printer_name() -> Option<String> {
        let mut needed: u32 = 0;
        unsafe {
            GetDefaultPrinterW(std::ptr::null_mut(), &mut needed);
            if needed == 0 {
                return None;
            }
            let mut buf = vec![0u16; needed as usize];
            if GetDefaultPrinterW(buf.as_mut_ptr(), &mut needed) == 0 {
                return None;
            }
            let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            let name = OsString::from_wide(&buf[..end])
                .to_string_lossy()
                .trim()
                .to_string();
            if name.is_empty() {
                None
            } else {
                Some(name)
            }
        }
    }

    pub fn list_printers() -> Result<Vec<PrinterInfo>, String> {
        let default_name = get_default_printer_name();
        let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
        let mut needed: u32 = 0;
        let mut returned: u32 = 0;

        unsafe {
            EnumPrintersW(
                flags,
                std::ptr::null(),
                2,
                std::ptr::null_mut(),
                0,
                &mut needed,
                &mut returned,
            );
            if needed == 0 {
                return Ok(Vec::new());
            }

            let mut buf = vec![0u64; (needed as usize).div_ceil(8)];
            let buf_bytes = buf.len().saturating_mul(std::mem::size_of::<u64>());
            let ok = EnumPrintersW(
                flags,
                std::ptr::null(),
                2,
                buf.as_mut_ptr() as *mut u8,
                buf_bytes.min(u32::MAX as usize) as u32,
                &mut needed,
                &mut returned,
            );
            if ok == 0 {
                let err = GetLastError();
                if err == ERROR_INSUFFICIENT_BUFFER && needed > 0 {
                    buf.resize((needed as usize).div_ceil(8), 0);
                    let retry_bytes = buf.len().saturating_mul(std::mem::size_of::<u64>());
                    let ok2 = EnumPrintersW(
                        flags,
                        std::ptr::null(),
                        2,
                        buf.as_mut_ptr() as *mut u8,
                        retry_bytes.min(u32::MAX as usize) as u32,
                        &mut needed,
                        &mut returned,
                    );
                    if ok2 == 0 {
                        return Err(format!(
                            "EnumPrintersW failed (Win32 error {})",
                            GetLastError()
                        ));
                    }
                } else {
                    return Err(format!("EnumPrintersW failed (Win32 error {err})"));
                }
            }

            let actual_bytes = buf.len().saturating_mul(std::mem::size_of::<u64>());
            let struct_size = std::mem::size_of::<PRINTER_INFO_2W>();
            let max_entries = if struct_size > 0 {
                actual_bytes / struct_size
            } else {
                0
            };
            let count = (returned as usize).min(max_entries);
            let slice = std::slice::from_raw_parts(buf.as_ptr() as *const PRINTER_INFO_2W, count);

            let mut list: Vec<PrinterInfo> = slice
                .iter()
                .filter_map(|info| {
                    let name = pwstr_to_string(info.pPrinterName).trim().to_string();
                    if name.is_empty() {
                        return None;
                    }
                    let is_default = default_name
                        .as_deref()
                        .map(|d| d.eq_ignore_ascii_case(&name))
                        .unwrap_or(false);
                    let (status, is_ready, warning) = decode_status(info.Status, info.Attributes);
                    Some(PrinterInfo {
                        name,
                        is_default,
                        status,
                        is_ready,
                        warning,
                    })
                })
                .collect();

            list.sort_by(|a, b| {
                let a_tvs = a.name.to_ascii_lowercase().contains("tvs");
                let b_tvs = b.name.to_ascii_lowercase().contains("tvs");
                b_tvs
                    .cmp(&a_tvs)
                    .then(b.is_default.cmp(&a.is_default))
                    .then(a.name.cmp(&b.name))
            });

            Ok(list)
        }
    }

    pub fn send_raw(printer_name: Option<&str>, bytes: &[u8]) -> Result<PrintResult, String> {
        let target = match printer_name.map(str::trim).filter(|s| !s.is_empty()) {
            Some(name) => name.to_string(),
            None => get_default_printer_name().ok_or_else(|| {
                "No printer selected and no Windows default printer is configured. Choose your TVS printer in Settings.".to_string()
            })?,
        };

        let wide_name = to_wide_null(&target);
        let mut raw_handle: HANDLE = std::ptr::null_mut();
        unsafe {
            if OpenPrinterW(wide_name.as_ptr(), &mut raw_handle, std::ptr::null()) == 0
                || raw_handle.is_null()
            {
                return Err(format!(
                    "Could not open printer '{target}' (Win32 error {}). Verify printer name and USB connection.",
                    GetLastError()
                ));
            }
            let handle = PrinterHandle(raw_handle);

            let mut needed: u32 = 0;
            GetPrinterW(handle.0, 2, std::ptr::null_mut(), 0, &mut needed);
            if (needed as usize) >= std::mem::size_of::<PRINTER_INFO_2W>() {
                let mut info_buf = vec![0u64; (needed as usize).div_ceil(8)];
                let info_bytes = info_buf.len().saturating_mul(std::mem::size_of::<u64>());
                if GetPrinterW(
                    handle.0,
                    2,
                    info_buf.as_mut_ptr() as *mut u8,
                    info_bytes.min(u32::MAX as usize) as u32,
                    &mut needed,
                ) != 0
                    && info_bytes >= std::mem::size_of::<PRINTER_INFO_2W>()
                {
                    let info = &*(info_buf.as_ptr() as *const PRINTER_INFO_2W);
                    let (_status, is_ready, warning) = decode_status(info.Status, info.Attributes);
                    if !is_ready {
                        return Err(warning.unwrap_or_else(|| {
                            format!("Printer '{target}' is not ready.")
                        }));
                    }
                }
            }

            let mut doc_name = to_wide_null("Zuno Cafe POS Receipt");
            let mut datatype = to_wide_null("RAW");
            let doc_info = DOC_INFO_1W {
                pDocName: doc_name.as_mut_ptr(),
                pOutputFile: std::ptr::null_mut(),
                pDatatype: datatype.as_mut_ptr(),
            };

            let job_id = StartDocPrinterW(handle.0, 1, &doc_info);
            if job_id == 0 {
                return Err(format!(
                    "Printer '{target}' rejected raw ESC/POS job (Win32 error {}).",
                    GetLastError()
                ));
            }

            if StartPagePrinter(handle.0) == 0 {
                let err = GetLastError();
                EndDocPrinter(handle.0);
                return Err(format!(
                    "Failed starting print page on '{target}' (Win32 error {err})."
                ));
            }

            let mut written_total = 0usize;
            while written_total < bytes.len() {
                let remaining = &bytes[written_total..];
                let chunk_len = remaining.len().min(u32::MAX as usize) as u32;
                let mut written: u32 = 0;
                if WritePrinter(
                    handle.0,
                    remaining.as_ptr() as *const core::ffi::c_void,
                    chunk_len,
                    &mut written,
                ) == 0
                {
                    let err = GetLastError();
                    EndPagePrinter(handle.0);
                    EndDocPrinter(handle.0);
                    return Err(format!(
                        "Failed writing receipt bytes to '{target}' (Win32 error {err})."
                    ));
                }
                if written == 0 {
                    EndPagePrinter(handle.0);
                    EndDocPrinter(handle.0);
                    return Err(format!("Printer '{target}' accepted 0 bytes."));
                }
                written_total += written as usize;
            }

            EndPagePrinter(handle.0);
            EndDocPrinter(handle.0);

            // Keep wide_name alive until ClosePrinter drops
            let _ = &wide_name;

            Ok(PrintResult {
                ok: true,
                printer_name: target.clone(),
                bytes_written: written_total,
                message: format!("Printed silently to {target}"),
            })
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod os_impl {
    use super::*;
    use std::io::Write;
    use std::process::{Command, Stdio};

    pub fn list_printers() -> Result<Vec<PrinterInfo>, String> {
        let output = match Command::new("lpstat").args(["-p", "-d"]).output() {
            Ok(out) => out,
            Err(_) => return Ok(Vec::new()),
        };
        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut default_name: Option<String> = None;
        let mut list: Vec<PrinterInfo> = Vec::new();

        for line in stdout.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("system default destination:") {
                let def = rest.trim();
                if !def.is_empty() {
                    default_name = Some(def.to_string());
                }
            } else if let Some(rest) = trimmed.strip_prefix("printer ") {
                let mut parts = rest.split_whitespace();
                let Some(name) = parts.next() else {
                    continue;
                };
                let lower = trimmed.to_ascii_lowercase();
                let is_disabled = lower.contains("disabled") || lower.contains("offline");
                let (status, is_ready, warning) = if is_disabled {
                    (
                        "OFFLINE".to_string(),
                        false,
                        Some("Printer queue is disabled or offline in CUPS.".to_string()),
                    )
                } else {
                    ("READY".to_string(), true, None)
                };
                list.push(PrinterInfo {
                    name: name.to_string(),
                    is_default: false,
                    status,
                    is_ready,
                    warning,
                });
            }
        }

        if let Some(def) = default_name.as_deref() {
            for p in &mut list {
                if p.name == def {
                    p.is_default = true;
                }
            }
        }
        list.sort_by(|a, b| b.is_default.cmp(&a.is_default).then(a.name.cmp(&b.name)));
        Ok(list)
    }

    pub fn send_raw(printer_name: Option<&str>, bytes: &[u8]) -> Result<PrintResult, String> {
        let target = match printer_name.map(str::trim).filter(|s| !s.is_empty()) {
            Some(name) => name.to_string(),
            None => list_printers()?
                .into_iter()
                .find(|p| p.is_default)
                .map(|p| p.name)
                .ok_or_else(|| {
                    "No printer selected and no default CUPS printer is configured. Choose a printer in Settings.".to_string()
                })?,
        };

        let mut child = Command::new("lp")
            .args(["-d", &target, "-o", "raw", "-t", "Zuno Cafe POS Receipt"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed launching CUPS 'lp' command for '{target}': {e}"))?;

        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(bytes)
                .map_err(|e| format!("Failed piping ESC/POS bytes to '{target}': {e}"))?;
        }

        let output = child
            .wait_with_output()
            .map_err(|e| format!("Failed waiting for CUPS print job on '{target}': {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                format!("CUPS rejected print job for '{target}' (exit {}).", output.status)
            } else {
                format!("Printer '{target}' error: {stderr}")
            });
        }

        Ok(PrintResult {
            ok: true,
            printer_name: target.clone(),
            bytes_written: bytes.len(),
            message: format!("Printed silently to {target}"),
        })
    }
}

#[tauri::command]
pub async fn printer_list() -> Result<Vec<PrinterInfo>, String> {
    tauri::async_runtime::spawn_blocking(os_impl::list_printers)
        .await
        .map_err(|e| format!("Printer discovery task failed: {e}"))?
}

#[tauri::command]
pub async fn printer_print_receipt(
    printer_name: Option<String>,
    payload: CafeReceiptPayload,
) -> Result<PrintResult, String> {
    let bytes = build_receipt_escpos(&payload)?;
    tauri::async_runtime::spawn_blocking(move || os_impl::send_raw(printer_name.as_deref(), &bytes))
        .await
        .map_err(|e| format!("Print spooler task failed: {e}"))?
}

#[tauri::command]
pub async fn printer_test_print(
    printer_name: Option<String>,
    shop_name: Option<String>,
) -> Result<PrintResult, String> {
    let bytes = build_test_receipt_escpos(shop_name.as_deref().unwrap_or(DEFAULT_CAFE_NAME))?;
    tauri::async_runtime::spawn_blocking(move || os_impl::send_raw(printer_name.as_deref(), &bytes))
        .await
        .map_err(|e| format!("Test print task failed: {e}"))?
}
