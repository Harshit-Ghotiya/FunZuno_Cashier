use crate::escpos::{
    build_kot_escpos, build_receipt_escpos, build_test_receipt_escpos, CafeReceiptPayload,
    KotPayload,
};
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

pub fn is_preferred_thermal_printer(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    lower.contains("tvs")
        || lower.contains("rp 3200")
        || lower.contains("rp3200")
        || lower.contains("rp-3200")
        || lower.contains("thermal")
        || lower.contains("escpos")
        || lower.contains("pos-")
        || lower.contains("pos ")
}

/// Detect Windows/OS virtual document printers (Microsoft Print to PDF, OneNote, XPS, Fax)
/// that reject or hang on raw ESC/POS byte streams, returning a clear operator guidance message.
pub fn detect_virtual_printer_warning(name: &str) -> Option<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    let is_virtual = lower.contains("print to pdf")
        || lower.contains("xps document writer")
        || lower.contains("onenote")
        || lower == "fax"
        || lower.contains("shared fax")
        || lower == "adobe pdf"
        || lower.contains("pdf printer");

    if is_virtual {
        Some(format!(
            "'{trimmed}' is a virtual document printer, not an 80mm thermal receipt printer. Select your TVS RP 3200 Lite USB printer in Settings -> TVS Thermal Printer."
        ))
    } else {
        None
    }
}

pub fn resolve_target_printer_name(
    requested: Option<&str>,
    default_printer: Option<String>,
) -> Result<String, String> {
    if let Some(explicit) = requested.map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(virtual_msg) = detect_virtual_printer_warning(explicit) {
            return Err(virtual_msg);
        }
        return Ok(explicit.to_string());
    }

    let Some(def) = default_printer
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
    else {
        return Err(
            "No printer selected and no system default printer is configured. Open Settings -> TVS Thermal Printer and select your TVS RP 3200 Lite printer.".to_string()
        );
    };

    if detect_virtual_printer_warning(&def).is_some() {
        return Err(format!(
            "Windows default printer is '{def}', which saves documents instead of printing 80mm thermal slips. Open Settings -> TVS Thermal Printer and select your TVS RP 3200 Lite USB printer."
        ));
    }

    Ok(def)
}

pub fn validate_printer_buffer_bounds(
    returned_bytes: usize,
    count: usize,
    struct_size: usize,
) -> Result<usize, String> {
    if count == 0 {
        return Ok(0);
    }
    if struct_size == 0 {
        return Err("Invalid Win32 PRINTER_INFO_2W struct size".to_string());
    }
    let required_bytes = count
        .checked_mul(struct_size)
        .ok_or_else(|| "Win32 printer enumeration buffer size overflow".to_string())?;
    if returned_bytes < required_bytes {
        return Err(format!(
            "Win32 printer spooler buffer too small ({returned_bytes} bytes < {required_bytes} required for {count} printers)"
        ));
    }
    Ok(count)
}

pub fn sort_printer_list(list: &mut [PrinterInfo]) {
    list.sort_by(|a, b| {
        let a_virtual = a.status == "VIRTUAL_PRINTER";
        let b_virtual = b.status == "VIRTUAL_PRINTER";
        let a_tvs = is_preferred_thermal_printer(&a.name);
        let b_tvs = is_preferred_thermal_printer(&b.name);
        a_virtual
            .cmp(&b_virtual)
            .then(b_tvs.cmp(&a_tvs))
            .then(b.is_ready.cmp(&a.is_ready))
            .then(b.is_default.cmp(&a.is_default))
            .then(a.name.cmp(&b.name))
    });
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

    const _: () = assert!(std::mem::align_of::<u64>() >= std::mem::align_of::<PRINTER_INFO_2W>());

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
    // strictly bounded to MAX_PWSTR_UTF16_UNITS (4096) so a corrupted spooler buffer
    // can never trigger an unbounded memory scan.
    unsafe fn pwstr_to_string(ptr: *const u16) -> String {
        const MAX_PWSTR_UTF16_UNITS: usize = 4096;
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while len < MAX_PWSTR_UTF16_UNITS && *ptr.add(len) != 0 {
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
                    "Windows print queue is paused. Resume printer in Printers & Scanners."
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
            if needed == 0 || needed > 4096 {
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

            let returned_bytes = buf.len().saturating_mul(std::mem::size_of::<u64>());
            let struct_size = std::mem::size_of::<PRINTER_INFO_2W>();
            let count =
                validate_printer_buffer_bounds(returned_bytes, returned as usize, struct_size)?;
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
                    let (status, is_ready, warning) =
                        if let Some(virtual_warn) = detect_virtual_printer_warning(&name) {
                            ("VIRTUAL_PRINTER".to_string(), false, Some(virtual_warn))
                        } else {
                            decode_status(info.Status, info.Attributes)
                        };
                    Some(PrinterInfo {
                        name,
                        is_default,
                        status,
                        is_ready,
                        warning,
                    })
                })
                .collect();

            sort_printer_list(&mut list);
            Ok(list)
        }
    }

    pub fn send_raw(printer_name: Option<&str>, bytes: &[u8]) -> Result<PrintResult, String> {
        let target = resolve_target_printer_name(printer_name, get_default_printer_name())?;

        let wide_name = to_wide_null(&target);
        let mut raw_handle: HANDLE = std::ptr::null_mut();
        unsafe {
            if OpenPrinterW(wide_name.as_ptr(), &mut raw_handle, std::ptr::null()) == 0
                || raw_handle.is_null()
            {
                return Err(format!(
                    "Could not open printer '{target}' (Win32 error {}). Verify your TVS RP 3200 Lite USB connection and printer selection in Settings.",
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
                    && validate_printer_buffer_bounds(
                        info_bytes,
                        1,
                        std::mem::size_of::<PRINTER_INFO_2W>(),
                    )
                    .is_ok()
                {
                    let info = &*(info_buf.as_ptr() as *const PRINTER_INFO_2W);
                    let (_status, is_ready, warning) = decode_status(info.Status, info.Attributes);
                    if !is_ready {
                        return Err(warning
                            .unwrap_or_else(|| format!("Printer '{target}' is not ready.")));
                    }
                }
            }

            let mut doc_name = to_wide_null("Zuno Star Cafe POS Slip");
            let mut datatype = to_wide_null("RAW");
            let doc_info = DOC_INFO_1W {
                pDocName: doc_name.as_mut_ptr(),
                pOutputFile: std::ptr::null_mut(),
                pDatatype: datatype.as_mut_ptr(),
            };

            let job_id = StartDocPrinterW(handle.0, 1, &doc_info);
            if job_id == 0 {
                return Err(format!(
                    "Printer '{target}' rejected raw ESC/POS data (Win32 error {}). Select your TVS RP 3200 Lite thermal printer in Settings.",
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
                        "Failed writing thermal slip bytes to '{target}' (Win32 error {err})."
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
                let (status, is_ready, warning) =
                    if let Some(virtual_warn) = detect_virtual_printer_warning(name) {
                        ("VIRTUAL_PRINTER".to_string(), false, Some(virtual_warn))
                    } else if is_disabled {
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
        sort_printer_list(&mut list);
        Ok(list)
    }

    pub fn send_raw(printer_name: Option<&str>, bytes: &[u8]) -> Result<PrintResult, String> {
        let default_cups = list_printers()?
            .into_iter()
            .find(|p| p.is_default)
            .map(|p| p.name);
        let target = resolve_target_printer_name(printer_name, default_cups)?;
        let _ = validate_printer_buffer_bounds(bytes.len(), 1, 1)?;

        let mut child = Command::new("lp")
            .args(["-d", &target, "-o", "raw", "-t", "Zuno Star Cafe POS Slip"])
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
                format!(
                    "CUPS rejected print job for '{target}' (exit {}).",
                    output.status
                )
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
pub async fn printer_print_kot(
    printer_name: Option<String>,
    payload: KotPayload,
) -> Result<PrintResult, String> {
    let bytes = build_kot_escpos(&payload)?;
    tauri::async_runtime::spawn_blocking(move || os_impl::send_raw(printer_name.as_deref(), &bytes))
        .await
        .map_err(|e| format!("KOT print spooler task failed: {e}"))?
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_windows_virtual_document_printers_and_guides_to_tvs_rp_3200() {
        for virtual_name in [
            "Microsoft Print to PDF",
            "Microsoft XPS Document Writer",
            "OneNote for Windows 10",
            "OneNote (Desktop)",
            "Send To OneNote 2016",
            "Fax",
        ] {
            let warn = detect_virtual_printer_warning(virtual_name)
                .unwrap_or_else(|| panic!("expected virtual warning for {virtual_name}"));
            assert!(warn.contains("TVS RP 3200 Lite"));

            // Both explicit selection and OS default fallback must reject virtual printers cleanly
            assert!(resolve_target_printer_name(Some(virtual_name), None).is_err());
            let def_err =
                resolve_target_printer_name(None, Some(virtual_name.to_string())).unwrap_err();
            assert!(def_err.contains("TVS RP 3200 Lite"));
        }

        assert!(detect_virtual_printer_warning("TVS RP 3200 Lite").is_none());
        assert_eq!(
            resolve_target_printer_name(None, Some("TVS RP 3200 Lite".to_string())).unwrap(),
            "TVS RP 3200 Lite"
        );
    }

    #[test]
    fn printer_buffer_bounds_rejects_truncated_or_overflowing_win32_buffers() {
        assert_eq!(validate_printer_buffer_bounds(0, 0, 168).unwrap(), 0);
        assert_eq!(validate_printer_buffer_bounds(336, 2, 168).unwrap(), 2);
        assert!(validate_printer_buffer_bounds(335, 2, 168).is_err());
        assert!(validate_printer_buffer_bounds(128, 1, 0).is_err());
        assert!(validate_printer_buffer_bounds(1024, usize::MAX, 168).is_err());
    }

    #[test]
    fn printer_sorting_prioritizes_tvs_thermal_above_virtual_default_printers() {
        let mut printers = vec![
            PrinterInfo {
                name: "Microsoft Print to PDF".to_string(),
                is_default: true,
                status: "VIRTUAL_PRINTER".to_string(),
                is_ready: false,
                warning: detect_virtual_printer_warning("Microsoft Print to PDF"),
            },
            PrinterInfo {
                name: "HP LaserJet".to_string(),
                is_default: false,
                status: "READY".to_string(),
                is_ready: true,
                warning: None,
            },
            PrinterInfo {
                name: "TVS RP 3200 Lite".to_string(),
                is_default: false,
                status: "READY".to_string(),
                is_ready: true,
                warning: None,
            },
        ];
        sort_printer_list(&mut printers);
        assert_eq!(printers[0].name, "TVS RP 3200 Lite");
        assert_eq!(printers[1].name, "HP LaserJet");
        assert_eq!(printers[2].name, "Microsoft Print to PDF");
    }
}
