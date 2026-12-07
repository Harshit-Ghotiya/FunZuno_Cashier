use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Deserialize;

const DEFAULT_COLUMNS: usize = 48;
const PAPER_DOTS_72MM: usize = 576;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptLineItem {
    pub name: String,
    pub qty: u32,
    pub unit_price_paise: i64,
    pub line_total_paise: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptQrPayload {
    /// "raster" (default, GS v 0) or "native" (GS ( k Model 2)
    pub mode: Option<String>,
    pub upi_uri: Option<String>,
    pub matrix: Option<Vec<Vec<u8>>>,
    pub raster_width: Option<u32>,
    pub raster_height: Option<u32>,
    pub raster_bits_b64: Option<String>,
    pub caption: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptPrintPayload {
    pub title: String,
    pub shop_name: String,
    pub address: String,
    pub phone: Option<String>,
    pub gstin: Option<String>,
    pub date_text: String,
    pub receipt_no: String,
    pub cashier: String,
    pub customer_name: Option<String>,
    pub customer_phone: Option<String>,
    pub items: Vec<ReceiptLineItem>,
    pub subtotal_paise: Option<i64>,
    pub discount_label: Option<String>,
    pub discount_paise: Option<i64>,
    pub tax_label: Option<String>,
    pub tax_paise: Option<i64>,
    pub grand_total_paise: i64,
    pub payment_mode: String,
    pub split_cash_paise: Option<i64>,
    pub split_upi_paise: Option<i64>,
    pub payment_reference: Option<String>,
    pub comp_reason: Option<String>,
    pub cash_tendered_paise: Option<i64>,
    pub change_due_paise: Option<i64>,
    pub is_short_cash: Option<bool>,
    pub qr: Option<ReceiptQrPayload>,
    pub return_promo_line: Option<String>,
    pub barcode_value: String,
    pub paper_columns: Option<usize>,
    pub feed_lines_before_cut: Option<u8>,
    pub auto_cut: Option<bool>,
}

/// Convert UTF-8 strings (including Indian Rupee ₹ and typographic dashes/bullets)
/// into crisp 7-bit ASCII safe for CP437/PC850 80mm thermal printer ROMs.
pub fn sanitize_ascii(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '₹' => out.push_str("Rs."),
            '—' | '–' | '−' => out.push('-'),
            '•' | '✦' | '✧' | '★' => out.push('*'),
            '×' => out.push('x'),
            '→' => out.push_str("->"),
            '‘' | '’' => out.push('\''),
            '“' | '”' => out.push('"'),
            '\u{00A0}' => out.push(' '),
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => {}
        }
    }
    out
}

/// Format paise using Indian digit grouping (1,25,000.00) with ASCII "Rs." prefix.
pub fn format_inr_paise(paise: i64) -> String {
    let neg = paise < 0;
    let abs = paise.unsigned_abs();
    let rupees = abs / 100;
    let rem_paise = abs % 100;
    let s = rupees.to_string();
    let grouped = if s.len() <= 3 {
        s
    } else {
        let (head, tail) = s.split_at(s.len() - 3);
        let mut parts: Vec<&str> = Vec::new();
        let mut idx = head.len();
        while idx > 2 {
            parts.push(&head[idx - 2..idx]);
            idx -= 2;
        }
        if idx > 0 {
            parts.push(&head[..idx]);
        }
        parts.reverse();
        format!("{},{}", parts.join(","), tail)
    };
    if neg {
        format!("-Rs.{grouped}.{rem_paise:02}")
    } else {
        format!("Rs.{grouped}.{rem_paise:02}")
    }
}

fn wrap_text(text: &str, width: usize) -> Vec<String> {
    let clean = sanitize_ascii(text);
    let trimmed = clean.trim();
    if trimmed.is_empty() || width == 0 {
        return Vec::new();
    }
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in trimmed.split_whitespace() {
        if word.len() > width {
            if !current.is_empty() {
                lines.push(std::mem::take(&mut current));
            }
            let mut rest = word;
            while rest.len() > width {
                lines.push(rest[..width].to_string());
                rest = &rest[width..];
            }
            if !rest.is_empty() {
                current = rest.to_string();
            }
        } else if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(std::mem::take(&mut current));
            current.push_str(word);
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

fn push_line(buf: &mut Vec<u8>, line: &str) {
    buf.extend_from_slice(sanitize_ascii(line).as_bytes());
    buf.push(b'\n');
}

fn push_kv_line(buf: &mut Vec<u8>, left: &str, right: &str, cols: usize) {
    let l = sanitize_ascii(left).trim().to_string();
    let r = sanitize_ascii(right).trim().to_string();
    if l.len() + r.len() + 1 <= cols {
        let gap = cols - l.len() - r.len();
        buf.extend_from_slice(l.as_bytes());
        for _ in 0..gap {
            buf.push(b' ');
        }
        buf.extend_from_slice(r.as_bytes());
        buf.push(b'\n');
    } else if r.len() >= cols {
        for line in wrap_text(&l, cols) {
            push_line(buf, &line);
        }
        push_line(buf, &r);
    } else {
        // Wrap left text cleanly so right value stays right-aligned on final line
        let max_left = cols.saturating_sub(r.len() + 1).max(8);
        let mut wrapped = wrap_text(&l, cols);
        if let Some(last) = wrapped.pop() {
            for prev in wrapped {
                push_line(buf, &prev);
            }
            if last.len() + r.len() + 1 <= cols {
                let gap = cols - last.len() - r.len();
                buf.extend_from_slice(last.as_bytes());
                for _ in 0..gap {
                    buf.push(b' ');
                }
                buf.extend_from_slice(r.as_bytes());
                buf.push(b'\n');
            } else {
                let truncated = &last[..last.len().min(max_left)];
                let gap = cols.saturating_sub(truncated.len() + r.len()).max(1);
                buf.extend_from_slice(truncated.as_bytes());
                for _ in 0..gap {
                    buf.push(b' ');
                }
                buf.extend_from_slice(r.as_bytes());
                buf.push(b'\n');
            }
        } else {
            push_line(buf, &r);
        }
    }
}

fn push_rule(buf: &mut Vec<u8>, ch: u8, cols: usize) {
    for _ in 0..cols {
        buf.push(ch);
    }
    buf.push(b'\n');
}

fn align_left(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x61, 0x00]);
}

fn align_center(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x61, 0x01]);
}

fn set_bold(buf: &mut Vec<u8>, on: bool) {
    buf.extend_from_slice(&[0x1B, 0x45, if on { 1 } else { 0 }]);
}

fn set_text_size(buf: &mut Vec<u8>, n: u8) {
    buf.extend_from_slice(&[0x1D, 0x21, n]);
}

fn push_raster_bitmap(buf: &mut Vec<u8>, width_px: usize, height_px: usize, row_bytes: &[u8]) -> Result<(), String> {
    if width_px == 0 || height_px == 0 {
        return Err("Raster bitmap has zero dimensions".to_string());
    }
    if width_px > PAPER_DOTS_72MM || height_px > 2048 {
        return Err(format!(
            "Raster bitmap {}x{} exceeds 72mm thermal limits ({}x2048)",
            width_px, height_px, PAPER_DOTS_72MM
        ));
    }
    let width_bytes = width_px.div_ceil(8);
    if row_bytes.len() != width_bytes * height_px {
        return Err(format!(
            "Raster bitmap size mismatch: got {} bytes, expected {}",
            row_bytes.len(),
            width_bytes * height_px
        ));
    }
    if width_bytes > u16::MAX as usize || height_px > u16::MAX as usize {
        return Err("Raster bitmap dimensions exceed ESC/POS GS v 0 limits".to_string());
    }
    let xl = (width_bytes & 0xff) as u8;
    let xh = ((width_bytes >> 8) & 0xff) as u8;
    let yl = (height_px & 0xff) as u8;
    let yh = ((height_px >> 8) & 0xff) as u8;
    align_center(buf);
    buf.extend_from_slice(&[0x1D, 0x76, 0x30, 0x00, xl, xh, yl, yh]);
    buf.extend_from_slice(row_bytes);
    buf.push(b'\n');
    Ok(())
}

fn encode_qr_matrix_to_raster(matrix: &[Vec<u8>]) -> Result<(usize, usize, Vec<u8>), String> {
    let n = matrix.len();
    if n == 0 || matrix.iter().any(|row| row.len() != n) {
        return Err("QR matrix must be non-empty and square".to_string());
    }
    let quiet = 4usize;
    let total_modules = n + quiet * 2;
    let target_dots = 312usize.min(PAPER_DOTS_72MM);
    let scale = (target_dots / total_modules).clamp(3, 8);
    let width_px = total_modules * scale;
    let height_px = width_px;
    let width_bytes = width_px.div_ceil(8);
    let mut out = vec![0u8; width_bytes * height_px];

    for mr in 0..n {
        for mc in 0..n {
            if matrix[mr][mc] == 0 {
                continue;
            }
            let y0 = (mr + quiet) * scale;
            let x0 = (mc + quiet) * scale;
            for dy in 0..scale {
                let row_offset = (y0 + dy) * width_bytes;
                for dx in 0..scale {
                    let px = x0 + dx;
                    out[row_offset + (px >> 3)] |= 0x80 >> (px & 7);
                }
            }
        }
    }
    Ok((width_px, height_px, out))
}

fn push_native_qr(buf: &mut Vec<u8>, upi_uri: &str) -> Result<(), String> {
    let bytes = upi_uri.as_bytes();
    if bytes.is_empty() || bytes.len() > 2000 {
        return Err("UPI QR payload length out of range".to_string());
    }
    align_center(buf);
    // Function 165: Select Model 2
    buf.extend_from_slice(&[0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]);
    // Function 167: Module size = 6 dots
    buf.extend_from_slice(&[0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, 0x06]);
    // Function 169: Error correction Level L (48 = 0x30)
    buf.extend_from_slice(&[0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x30]);
    // Function 180: Store data (pL, pH = len + 3)
    let store_len = bytes.len() + 3;
    let pl = (store_len & 0xff) as u8;
    let ph = ((store_len >> 8) & 0xff) as u8;
    buf.extend_from_slice(&[0x1D, 0x28, 0x6B, pl, ph, 0x31, 0x50, 0x30]);
    buf.extend_from_slice(bytes);
    // Function 181: Print symbol
    buf.extend_from_slice(&[0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]);
    buf.push(b'\n');
    Ok(())
}

fn sanitize_code39(code: &str) -> String {
    let mut cleaned: String = code
        .trim()
        .to_ascii_uppercase()
        .chars()
        .map(|c| {
            if c.is_ascii_digit()
                || c.is_ascii_uppercase()
                || matches!(c, '-' | '.' | ' ' | '$' | '/' | '+' | '%')
            {
                c
            } else {
                '-'
            }
        })
        .collect();
    if cleaned.is_empty() {
        cleaned = "FZ-1001".to_string();
    }
    if cleaned.len() > 24 {
        cleaned.truncate(24);
    }
    cleaned
}

fn push_code39_barcode(buf: &mut Vec<u8>, raw_code: &str) {
    let code = sanitize_code39(raw_code);
    align_center(buf);
    // Barcode height = 56 dots
    buf.extend_from_slice(&[0x1D, 0x68, 56]);
    // Barcode module width = 2
    buf.extend_from_slice(&[0x1D, 0x77, 2]);
    // HRI characters below barcode
    buf.extend_from_slice(&[0x1D, 0x48, 2]);
    // HRI font A
    buf.extend_from_slice(&[0x1D, 0x66, 0]);
    // GS k m=69 (Code 39), n=len, d1..dn
    buf.extend_from_slice(&[0x1D, 0x6B, 69, code.len() as u8]);
    buf.extend_from_slice(code.as_bytes());
    buf.push(b'\n');
}

pub fn build_receipt_escpos(payload: &ReceiptPrintPayload) -> Result<Vec<u8>, String> {
    let cols = payload.paper_columns.unwrap_or(DEFAULT_COLUMNS).clamp(32, 64);
    let mut buf = Vec::with_capacity(4096);

    // ESC @ (Reset printer state)
    buf.extend_from_slice(&[0x1B, 0x40]);

    // Header
    align_center(&mut buf);
    set_bold(&mut buf, true);
    let title = sanitize_ascii(&payload.title);
    push_line(&mut buf, &format!("*** {} ***", title.trim()));
    set_text_size(&mut buf, 0x11); // Double height + width (cols / 2 printable chars)
    let dw_cols = (cols / 2).max(16);
    for line in wrap_text(payload.shop_name.trim(), dw_cols) {
        push_line(&mut buf, &line);
    }
    set_text_size(&mut buf, 0x00);
    set_bold(&mut buf, false);
    for line in wrap_text(&payload.address, cols) {
        push_line(&mut buf, &line);
    }
    if let Some(phone) = &payload.phone {
        if !phone.trim().is_empty() {
            push_line(&mut buf, phone.trim());
        }
    }
    if let Some(gstin) = &payload.gstin {
        if !gstin.trim().is_empty() {
            push_line(&mut buf, &format!("GSTIN: {}", gstin.trim()));
        }
    }

    // Metadata
    align_left(&mut buf);
    push_rule(&mut buf, b'-', cols);
    push_kv_line(&mut buf, "Date:", &payload.date_text, cols);
    push_kv_line(
        &mut buf,
        "Receipt No:",
        &format!("#{}", payload.receipt_no.trim().trim_start_matches('#')),
        cols,
    );
    push_kv_line(&mut buf, "Cashier:", &payload.cashier, cols);
    if let Some(name) = &payload.customer_name {
        if !name.trim().is_empty() {
            push_kv_line(&mut buf, "Customer:", name, cols);
        }
    }
    if let Some(phone) = &payload.customer_phone {
        if !phone.trim().is_empty() {
            push_kv_line(&mut buf, "Mobile:", phone, cols);
        }
    }

    // Column Header
    push_rule(&mut buf, b'-', cols);
    set_bold(&mut buf, true);
    push_kv_line(&mut buf, "Item Description", "Amount (INR)", cols);
    set_bold(&mut buf, false);
    push_rule(&mut buf, b'-', cols);

    // Items
    if payload.items.is_empty() {
        push_line(&mut buf, "[ No items ]");
    } else {
        for item in &payload.items {
            for line in wrap_text(&item.name, cols) {
                push_line(&mut buf, &line);
            }
            let qty_detail = format!(
                "  Qty: {} x {}",
                item.qty,
                format_inr_paise(item.unit_price_paise)
            );
            let total_str = format_inr_paise(item.line_total_paise);
            push_kv_line(&mut buf, &qty_detail, &total_str, cols);
        }
    }

    // Totals & Payment Breakdown
    push_rule(&mut buf, b'-', cols);
    if let Some(sub) = payload.subtotal_paise {
        if payload.discount_paise.unwrap_or(0) > 0 {
            push_kv_line(&mut buf, "Subtotal:", &format_inr_paise(sub), cols);
        }
    }
    if let Some(disc) = payload.discount_paise {
        if disc > 0 {
            let label = payload
                .discount_label
                .as_deref()
                .unwrap_or("Special Discount:");
            push_kv_line(&mut buf, label, &format!("-{}", format_inr_paise(disc)), cols);
        }
    }
    if let Some(tax) = payload.tax_paise {
        if tax > 0 {
            let label = payload.tax_label.as_deref().unwrap_or("GST:");
            push_kv_line(&mut buf, label, &format_inr_paise(tax), cols);
        }
    }

    set_bold(&mut buf, true);
    set_text_size(&mut buf, 0x01); // Double height for grand total
    push_kv_line(
        &mut buf,
        "TOTAL PAYMENT:",
        &format_inr_paise(payload.grand_total_paise),
        cols,
    );
    set_text_size(&mut buf, 0x00);
    set_bold(&mut buf, false);

    push_kv_line(&mut buf, "Payment Mode:", &payload.payment_mode, cols);
    if let (Some(cash_p), Some(upi_p)) = (payload.split_cash_paise, payload.split_upi_paise) {
        if payload.payment_mode.to_ascii_uppercase().contains("SPLIT") {
            push_kv_line(&mut buf, "Cash Paid:", &format_inr_paise(cash_p), cols);
            push_kv_line(&mut buf, "UPI Paid:", &format_inr_paise(upi_p), cols);
        }
    }
    if let Some(ref_no) = &payload.payment_reference {
        if !ref_no.trim().is_empty() {
            push_kv_line(&mut buf, "UPI Ref:", ref_no, cols);
        }
    }
    if let Some(comp) = &payload.comp_reason {
        if !comp.trim().is_empty() {
            push_kv_line(&mut buf, "Comp Note:", comp, cols);
        }
    }
    if let Some(tendered) = payload.cash_tendered_paise {
        if tendered > 0 {
            push_kv_line(&mut buf, "Cash Received:", &format_inr_paise(tendered), cols);
            let change = payload.change_due_paise.unwrap_or(0);
            let change_str = if payload.is_short_cash.unwrap_or(false) {
                format!("SHORT {}", format_inr_paise(change.abs()))
            } else {
                format_inr_paise(change)
            };
            push_kv_line(&mut buf, "Change Returned:", &change_str, cols);
        }
    }

    // Optional UPI QR Code
    if let Some(qr) = &payload.qr {
        push_rule(&mut buf, b'-', cols);
        align_center(&mut buf);
        set_bold(&mut buf, true);
        push_line(&mut buf, "SCAN & PAY VIA UPI");
        set_bold(&mut buf, false);

        let mode = qr.mode.as_deref().unwrap_or("raster");
        if mode == "native" {
            if let Some(uri) = qr.upi_uri.as_deref().filter(|s| !s.trim().is_empty()) {
                push_native_qr(&mut buf, uri)?;
            } else if let (Some(w), Some(h), Some(bits_b64)) =
                (qr.raster_width, qr.raster_height, qr.raster_bits_b64.as_deref())
            {
                let raw = BASE64
                    .decode(bits_b64)
                    .map_err(|e| format!("Invalid QR raster base64: {e}"))?;
                push_raster_bitmap(&mut buf, w as usize, h as usize, &raw)?;
            } else if let Some(mat) = &qr.matrix {
                let (w, h, raw) = encode_qr_matrix_to_raster(mat)?;
                push_raster_bitmap(&mut buf, w, h, &raw)?;
            }
        } else if let (Some(w), Some(h), Some(bits_b64)) =
            (qr.raster_width, qr.raster_height, qr.raster_bits_b64.as_deref())
        {
            let raw = BASE64
                .decode(bits_b64)
                .map_err(|e| format!("Invalid QR raster base64: {e}"))?;
            push_raster_bitmap(&mut buf, w as usize, h as usize, &raw)?;
        } else if let Some(mat) = &qr.matrix {
            let (w, h, raw) = encode_qr_matrix_to_raster(mat)?;
            push_raster_bitmap(&mut buf, w, h, &raw)?;
        } else if let Some(uri) = qr.upi_uri.as_deref().filter(|s| !s.trim().is_empty()) {
            push_native_qr(&mut buf, uri)?;
        }

        if let Some(caption) = &qr.caption {
            for line in wrap_text(caption, cols) {
                push_line(&mut buf, &line);
            }
        }
    }

    // Footer + Barcode
    align_left(&mut buf);
    push_rule(&mut buf, b'=', cols);
    align_center(&mut buf);
    set_bold(&mut buf, true);
    push_line(&mut buf, "* THANK YOU FOR VISITING! *");
    set_bold(&mut buf, false);
    push_line(&mut buf, "Jump * Play * Smile");

    align_left(&mut buf);
    push_line(&mut buf, "* Entry valid for session duration billed");
    push_line(&mut buf, "* Non-refundable ticket");
    if let Some(promo) = &payload.return_promo_line {
        for line in wrap_text(promo, cols) {
            push_line(&mut buf, &line);
        }
    }

    buf.push(b'\n');
    push_code39_barcode(&mut buf, &payload.barcode_value);

    // Feed and partial auto-cut
    let feed = payload.feed_lines_before_cut.unwrap_or(5).min(12);
    buf.extend_from_slice(&[0x1B, 0x64, feed]);
    if payload.auto_cut.unwrap_or(true) {
        buf.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);
    }

    Ok(buf)
}

pub fn build_test_receipt_escpos(shop_name: &str) -> Result<Vec<u8>, String> {
    let clean_shop = if shop_name.trim().is_empty() {
        "FUNZUNO"
    } else {
        shop_name.trim()
    };
    let payload = ReceiptPrintPayload {
        title: "TVS RP 3200 LITE TEST SLIP".to_string(),
        shop_name: clean_shop.to_string(),
        address: "80mm Roll * 72mm Printable * 48 Columns".to_string(),
        phone: None,
        gstin: None,
        date_text: "TEST PRINT".to_string(),
        receipt_no: "FZ-TEST".to_string(),
        cashier: "Owner Setup".to_string(),
        customer_name: Some("123456789012345678901234567890123456".to_string()),
        customer_phone: None,
        items: vec![ReceiptLineItem {
            name: "Trampoline Park (1 Hr) Alignment Check".to_string(),
            qty: 1,
            unit_price_paise: 50000,
            line_total_paise: 50000,
        }],
        subtotal_paise: Some(50000),
        discount_label: None,
        discount_paise: None,
        tax_label: None,
        tax_paise: None,
        grand_total_paise: 50000,
        payment_mode: "CASH".to_string(),
        split_cash_paise: None,
        split_upi_paise: None,
        payment_reference: None,
        comp_reason: None,
        cash_tendered_paise: Some(50000),
        change_due_paise: Some(0),
        is_short_cash: Some(false),
        qr: Some(ReceiptQrPayload {
            mode: Some("native".to_string()),
            upi_uri: Some("upi://pay?pa=funzuno@ybl&pn=FUNZUNO&cu=INR&am=1.00".to_string()),
            matrix: None,
            raster_width: None,
            raster_height: None,
            raster_bits_b64: None,
            caption: Some("Sample UPI QR Test".to_string()),
        }),
        return_promo_line: Some("* Return in 1-7d: 15% OFF | 8-30d: 10% OFF".to_string()),
        barcode_value: "FZ-TEST".to_string(),
        paper_columns: Some(DEFAULT_COLUMNS),
        feed_lines_before_cut: Some(5),
        auto_cut: Some(true),
    };
    build_receipt_escpos(&payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_payload(qr: Option<ReceiptQrPayload>) -> ReceiptPrintPayload {
        ReceiptPrintPayload {
            title: "SPLIT PAYMENT RECEIPT".into(),
            shop_name: "FUNZUNO".into(),
            address: "Trampoline Park & Soft Play Zone".into(),
            phone: Some("Ph: +91 9876543210".into()),
            gstin: Some("27AABCF1234A1Z5".into()),
            date_text: "07/12/2026 16:30".into(),
            receipt_no: "FZ-1042".into(),
            cashier: "Dinesh".into(),
            customer_name: Some("Aarav Sharma".into()),
            customer_phone: Some("9876543210".into()),
            items: vec![
                ReceiptLineItem {
                    name: "Trampoline Park (1 Hr) — Weekend Peak Pass".into(),
                    qty: 2,
                    unit_price_paise: 50000,
                    line_total_paise: 100000,
                },
                ReceiptLineItem {
                    name: "Car Racing Game".into(),
                    qty: 1,
                    unit_price_paise: 14900,
                    line_total_paise: 14900,
                },
            ],
            subtotal_paise: Some(114900),
            discount_label: Some("Return Discount (15% Admissions):".into()),
            discount_paise: Some(15000),
            tax_label: None,
            tax_paise: None,
            grand_total_paise: 99900,
            payment_mode: "SPLIT (CASH + UPI)".into(),
            split_cash_paise: Some(50000),
            split_upi_paise: Some(49900),
            payment_reference: Some("UTR445566".into()),
            comp_reason: None,
            cash_tendered_paise: Some(50000),
            change_due_paise: Some(0),
            is_short_cash: Some(false),
            qr,
            return_promo_line: Some("• Return in 1–7d: 15% OFF | 8–30d: 10% OFF".into()),
            barcode_value: "FZ-1042".into(),
            paper_columns: Some(48),
            feed_lines_before_cut: Some(5),
            auto_cut: Some(true),
        }
    }

    #[test]
    fn indian_currency_and_ascii_sanitization_never_emit_utf8_rupee() {
        assert_eq!(format_inr_paise(50000), "Rs.500.00");
        assert_eq!(format_inr_paise(12500000), "Rs.1,25,000.00");
        assert_eq!(format_inr_paise(-7500), "-Rs.75.00");
        assert_eq!(sanitize_ascii("₹500 — • × →"), "Rs.500 - * x ->");

        let bytes = build_receipt_escpos(&sample_payload(None)).unwrap();
        assert!(bytes.starts_with(&[0x1B, 0x40]), "must start with ESC @");
        assert!(bytes.ends_with(&[0x1B, 0x64, 5, 0x1D, 0x56, 0x42, 0x00]));
        assert!(
            !bytes.windows(3).any(|w| w == [0xE2, 0x82, 0xB9]),
            "must never emit raw UTF-8 ₹ symbol"
        );
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Rs.999.00"));
        assert!(text.contains("Cash Paid:"));
        assert!(text.contains("UPI Paid:"));
        assert!(text.contains("UTR445566"));
        // Verify Code 39 GS k 69 sequence
        assert!(bytes
            .windows(4 + 7)
            .any(|w| w == b"\x1d\x6b\x45\x07FZ-1042"));
    }

    #[test]
    fn raster_qr_and_native_qr_commands_match_escpos_spec() {
        let matrix = vec![vec![1u8; 21]; 21];
        let raster_payload = sample_payload(Some(ReceiptQrPayload {
            mode: Some("raster".into()),
            upi_uri: None,
            matrix: Some(matrix),
            raster_width: None,
            raster_height: None,
            raster_bits_b64: None,
            caption: Some("Pay Rs.499.00 to FUNZUNO".into()),
        }));
        let bytes = build_receipt_escpos(&raster_payload).unwrap();
        // Total modules = 21 + 8 = 29; scale = (312/29) = 10 -> clamped to 8 -> 232px -> 29 bytes/row
        assert!(bytes
            .windows(8)
            .any(|w| w == [0x1D, 0x76, 0x30, 0x00, 29, 0, 232, 0]));

        let native_payload = sample_payload(Some(ReceiptQrPayload {
            mode: Some("native".into()),
            upi_uri: Some("upi://pay?pa=9876543210@ybl&pn=FUNZUNO&cu=INR&am=499.00".into()),
            matrix: None,
            raster_width: None,
            raster_height: None,
            raster_bits_b64: None,
            caption: None,
        }));
        let native_bytes = build_receipt_escpos(&native_payload).unwrap();
        assert!(native_bytes
            .windows(8)
            .any(|w| w == [0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]));
    }

    #[test]
    fn double_width_shop_name_wraps_and_oversize_raster_is_rejected() {
        let mut p = sample_payload(None);
        p.shop_name = "FUNZUNO SUPER TRAMPOLINE & ADVENTURE PARK".into();
        let bytes = build_receipt_escpos(&p).unwrap();
        let dw_start = bytes
            .windows(3)
            .position(|w| w == [0x1D, 0x21, 0x11])
            .expect("must enable double-width+height");
        let dw_end = dw_start
            + 3
            + bytes[dw_start + 3..]
                .windows(3)
                .position(|w| w == [0x1D, 0x21, 0x00])
                .expect("must reset text size");
        let dw_section = String::from_utf8_lossy(&bytes[dw_start + 3..dw_end]);
        let dw_lines: Vec<&str> = dw_section.lines().collect();
        assert!(dw_lines.len() >= 2, "long shop name must wrap at 24 cols");
        assert!(
            dw_lines.iter().all(|line| line.len() <= 24),
            "every double-width line must fit within 24 columns"
        );

        let oversized_qr = sample_payload(Some(ReceiptQrPayload {
            mode: Some("raster".into()),
            upi_uri: None,
            matrix: None,
            raster_width: Some(584),
            raster_height: Some(8),
            raster_bits_b64: Some(BASE64.encode(vec![0u8; 73 * 8])),
            caption: None,
        }));
        assert!(
            build_receipt_escpos(&oversized_qr).is_err(),
            "raster width > 576 dots must be rejected"
        );
    }
}
