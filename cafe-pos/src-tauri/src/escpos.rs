use crate::receipt_rasters::{
    DEFAULT_CAFE_NAME, DEFAULT_CAFE_TAGLINE, DEFAULT_HEADER_LOGO_BITS_B64,
    DEFAULT_HEADER_LOGO_HEIGHT, DEFAULT_HEADER_LOGO_WIDTH, DEFAULT_RECEIPT_FOOTER,
};
use serde::Deserialize;

const COLS: usize = 48;
const PAPER_DOTS_72MM: usize = 576;
const MAX_RASTER_HEIGHT: usize = 2048;
/// Compact line spacing in dots (27 dots = ~3.38mm vs default 30 dots = 3.75mm on 203 DPI TVS).
/// Font A glyphs are 12x24 dots, so 27 dots keeps crisp 3-dot vertical breathing room without clipping.
const COMPACT_LINE_SPACING_DOTS: u8 = 27;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RasterBitmapPayload {
    pub width: u32,
    pub height: u32,
    pub bits_b64: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CafeReceiptLine {
    pub qty: u32,
    pub name: String,
    pub line_total_paise: i64,
    #[serde(default)]
    pub modifiers: Vec<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub discount_label: Option<String>,
    #[serde(default)]
    pub discount_paise: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CafePaymentLine {
    pub method_label: String,
    pub amount_paise: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KotLine {
    pub qty: u32,
    pub name: String,
    #[serde(default)]
    pub modifiers: Vec<String>,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KotPayload {
    pub order_number: String,
    pub service_label: String,
    pub date_text: String,
    #[serde(default)]
    pub operator_name: String,
    #[serde(default)]
    pub customer_name: Option<String>,
    #[serde(default)]
    pub prep_note: Option<String>,
    pub lines: Vec<KotLine>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CafeReceiptPayload {
    pub shop_name: String,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub firm_name: Option<String>,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub footer: String,
    #[serde(default)]
    pub header_logo_raster: Option<RasterBitmapPayload>,
    #[serde(default)]
    pub footer_banner_raster: Option<RasterBitmapPayload>,
    #[serde(default)]
    pub include_default_branding: Option<bool>,
    pub order_number: String,
    pub date_text: String,
    pub service_label: String,
    #[serde(default)]
    pub customer_name: Option<String>,
    #[serde(default)]
    pub operator_name: String,
    pub lines: Vec<CafeReceiptLine>,
    pub subtotal_paise: i64,
    #[serde(default)]
    pub discount_paise: i64,
    #[serde(default)]
    pub service_charge_paise: i64,
    #[serde(default)]
    pub service_charge_percent: f64,
    /// Accepted for backwards compatibility with legacy payloads, but Cafe POS is strictly non-GST
    /// so tax/GST lines are never printed on thermal receipts.
    #[serde(default)]
    #[allow(dead_code)]
    pub tax_paise: i64,
    /// Accepted for backwards compatibility with legacy payloads; never printed.
    #[serde(default)]
    #[allow(dead_code)]
    pub tax_rate_percent: f64,
    pub total_due_paise: i64,
    #[serde(default)]
    pub payments: Vec<CafePaymentLine>,
    #[serde(default)]
    pub cash_tendered_paise: Option<i64>,
    #[serde(default)]
    pub change_due_paise: Option<i64>,
    #[serde(default)]
    pub remaining_balance_paise: i64,
}

/// Convert UTF-8 strings (including Indian Rupee ₹, accented cafe letters like `é`,
/// and typographic punctuation) into crisp 7-bit ASCII safe for CP437/PC850 80mm thermal
/// printer ROMs (TVS RP 3200 Lite).
pub fn sanitize_ascii(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '₹' => out.push_str("Rs."),
            '–' | '—' | '−' => out.push('-'),
            '‘' | '’' => out.push('\''),
            '“' | '”' => out.push('"'),
            '•' | '·' | '✦' | '✧' | '★' => out.push('*'),
            '×' => out.push('x'),
            '→' => out.push_str("->"),
            '…' => out.push_str("..."),
            '\u{00A0}' => out.push(' '),
            'é' | 'è' | 'ê' | 'ë' => out.push('e'),
            'É' | 'È' | 'Ê' | 'Ë' => out.push('E'),
            'á' | 'à' | 'â' | 'ä' | 'ã' => out.push('a'),
            'Á' | 'À' | 'Â' | 'Ä' | 'Ã' => out.push('A'),
            'í' | 'ì' | 'î' | 'ï' => out.push('i'),
            'Í' | 'Ì' | 'Î' | 'Ï' => out.push('I'),
            'ó' | 'ò' | 'ô' | 'ö' | 'õ' => out.push('o'),
            'Ó' | 'Ò' | 'Ô' | 'Ö' | 'Õ' => out.push('O'),
            'ú' | 'ù' | 'û' | 'ü' => out.push('u'),
            'Ú' | 'Ù' | 'Û' | 'Ü' => out.push('U'),
            'ñ' => out.push('n'),
            'Ñ' => out.push('N'),
            'ç' => out.push('c'),
            'Ç' => out.push('C'),
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => {}
        }
    }
    out
}

fn format_indian_u64(value: u64) -> String {
    let s = value.to_string();
    if s.len() <= 3 {
        return s;
    }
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
}

/// Format paise in clean Indian currency (`Rs. 120`, `Rs. 1,250`, `Rs. 1,25,000`).
/// Omits `.00` for whole rupees; preserves `.50` when paise != 0.
pub fn format_rs(paise: i64) -> String {
    let neg = paise < 0;
    let abs = paise.unsigned_abs();
    let rupees = abs / 100;
    let frac = abs % 100;
    let grouped = format_indian_u64(rupees);
    let sign = if neg && abs > 0 { "-" } else { "" };
    if frac == 0 {
        format!("{sign}Rs. {grouped}")
    } else {
        format!("{sign}Rs. {grouped}.{frac:02}")
    }
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.is_empty() {
        return Ok(Vec::new());
    }
    if cleaned.len() % 4 != 0 {
        return Err("Base64 length must be a multiple of 4".to_string());
    }

    let mut out = Vec::with_capacity((cleaned.len() / 4) * 3);
    let total_chunks = cleaned.len() / 4;

    for (chunk_idx, chunk) in cleaned.chunks_exact(4).enumerate() {
        let is_last = chunk_idx + 1 == total_chunks;
        let mut vals = [0u8; 4];
        let mut pad = 0usize;

        for (i, &b) in chunk.iter().enumerate() {
            if b == b'=' {
                if !is_last || i < 2 {
                    return Err("Unexpected base64 padding character".to_string());
                }
                pad += 1;
                vals[i] = 0;
            } else {
                if pad > 0 {
                    return Err("Data found after base64 padding".to_string());
                }
                vals[i] = match b {
                    b'A'..=b'Z' => b - b'A',
                    b'a'..=b'z' => b - b'a' + 26,
                    b'0'..=b'9' => b - b'0' + 52,
                    b'+' => 62,
                    b'/' => 63,
                    _ => return Err(format!("Invalid base64 byte 0x{b:02x}")),
                };
            }
        }

        let triple = ((vals[0] as u32) << 18)
            | ((vals[1] as u32) << 12)
            | ((vals[2] as u32) << 6)
            | (vals[3] as u32);

        out.push(((triple >> 16) & 0xFF) as u8);
        if pad < 2 {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if pad == 0 {
            out.push((triple & 0xFF) as u8);
        }
    }

    Ok(out)
}

fn align_left(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x61, 0x00]);
}

fn align_center(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x61, 0x01]);
}

fn set_bold(buf: &mut Vec<u8>, on: bool) {
    buf.extend_from_slice(&[0x1B, 0x45, u8::from(on)]);
}

fn set_text_size(buf: &mut Vec<u8>, n: u8) {
    buf.extend_from_slice(&[0x1D, 0x21, n]);
}

fn push_line(buf: &mut Vec<u8>, text: &str) {
    buf.extend_from_slice(sanitize_ascii(text).as_bytes());
    buf.push(b'\n');
}

fn push_divider(buf: &mut Vec<u8>, ch: u8) {
    for _ in 0..COLS {
        buf.push(ch);
    }
    buf.push(b'\n');
}

fn push_spaces(buf: &mut Vec<u8>, count: usize) {
    for _ in 0..count {
        buf.push(b' ');
    }
}

fn wrap_lines(text: &str, max_width: usize) -> Vec<String> {
    let clean = sanitize_ascii(text);
    let trimmed = clean.trim();
    if trimmed.is_empty() || max_width == 0 {
        return Vec::new();
    }
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in trimmed.split_whitespace() {
        if word.len() > max_width {
            if !current.is_empty() {
                lines.push(std::mem::take(&mut current));
            }
            let mut rest = word;
            while rest.len() > max_width {
                lines.push(rest[..max_width].to_string());
                rest = &rest[max_width..];
            }
            if !rest.is_empty() {
                current.push_str(rest);
            }
        } else if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= max_width {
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

fn push_kv(buf: &mut Vec<u8>, left: &str, right: &str) {
    let l = sanitize_ascii(left).trim().to_string();
    let r = sanitize_ascii(right).trim().to_string();
    if l.len() + r.len() < COLS {
        let pad = COLS - l.len() - r.len();
        buf.extend_from_slice(l.as_bytes());
        push_spaces(buf, pad);
        buf.extend_from_slice(r.as_bytes());
        buf.push(b'\n');
    } else if r.len() >= COLS {
        for line in wrap_lines(&l, COLS) {
            push_line(buf, &line);
        }
        push_line(buf, &r);
    } else {
        let max_left = COLS.saturating_sub(r.len() + 1).max(8);
        let mut wrapped = wrap_lines(&l, COLS);
        if let Some(last) = wrapped.pop() {
            for prev in wrapped {
                push_line(buf, &prev);
            }
            if last.len() + r.len() < COLS {
                let pad = COLS - last.len() - r.len();
                buf.extend_from_slice(last.as_bytes());
                push_spaces(buf, pad);
                buf.extend_from_slice(r.as_bytes());
                buf.push(b'\n');
            } else {
                let truncated = &last[..last.len().min(max_left)];
                let pad = COLS.saturating_sub(truncated.len() + r.len()).max(1);
                buf.extend_from_slice(truncated.as_bytes());
                push_spaces(buf, pad);
                buf.extend_from_slice(r.as_bytes());
                buf.push(b'\n');
            }
        } else {
            push_line(buf, &r);
        }
    }
}

fn push_raster_bitmap(
    buf: &mut Vec<u8>,
    width_px: usize,
    height_px: usize,
    row_bytes: &[u8],
) -> Result<(), String> {
    if width_px == 0 || height_px == 0 {
        return Err("Raster bitmap has zero dimensions".to_string());
    }
    if width_px > PAPER_DOTS_72MM || height_px > MAX_RASTER_HEIGHT {
        return Err(format!(
            "Raster bitmap {width_px}x{height_px} exceeds 72mm thermal limits ({PAPER_DOTS_72MM}x{MAX_RASTER_HEIGHT})"
        ));
    }
    let width_bytes = width_px.div_ceil(8);
    let expected = width_bytes
        .checked_mul(height_px)
        .ok_or_else(|| "Raster bitmap size overflow".to_string())?;
    if row_bytes.len() != expected {
        return Err(format!(
            "Raster bitmap size mismatch: got {} bytes, expected {expected}",
            row_bytes.len()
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
    // Tiny 1mm feed (8 dots) after raster instead of a full blank line to keep receipts compact.
    buf.extend_from_slice(&[0x1B, 0x4A, 0x08]);
    Ok(())
}

fn push_b64_raster(
    buf: &mut Vec<u8>,
    width: u32,
    height: u32,
    bits_b64: &str,
    label: &str,
) -> Result<(), String> {
    let raw = decode_base64(bits_b64).map_err(|e| format!("Invalid {label} raster base64: {e}"))?;
    push_raster_bitmap(buf, width as usize, height as usize, &raw)
}

fn set_compact_line_spacing(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x33, COMPACT_LINE_SPACING_DOTS]);
}

fn set_default_line_spacing(buf: &mut Vec<u8>) {
    buf.extend_from_slice(&[0x1B, 0x32]);
}

fn is_default_zuno_brand_name(name: &str) -> bool {
    let normalized = sanitize_ascii(name).trim().to_ascii_lowercase();
    normalized.is_empty() || normalized == "zuno star cafe" || normalized == "zuno cafe"
}

pub fn build_receipt_escpos(payload: &CafeReceiptPayload) -> Result<Vec<u8>, String> {
    let use_default_branding = payload.include_default_branding.unwrap_or(true);
    let mut out = Vec::with_capacity(12 * 1024);

    // ESC @ — Initialize printer; ESC M 0 — Standard Font A; ESC 3 27 — Compact line spacing
    out.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x4D, 0x00]);
    set_compact_line_spacing(&mut out);

    // Header: compact Zuno Star Cafe 1-bit monochrome logo (GS v 0)
    align_center(&mut out);
    let printed_logo = if let Some(logo) = &payload.header_logo_raster {
        push_b64_raster(&mut out, logo.width, logo.height, &logo.bits_b64, "header logo")?;
        true
    } else if use_default_branding {
        push_b64_raster(
            &mut out,
            DEFAULT_HEADER_LOGO_WIDTH,
            DEFAULT_HEADER_LOGO_HEIGHT,
            DEFAULT_HEADER_LOGO_BITS_B64,
            "default header logo",
        )?;
        true
    } else {
        false
    };

    // Cafe name: the Zuno Star Cafe logo already renders the brand name prominently, so only
    // print a text title when running text-only or when the owner set a custom shop name.
    let shop = if payload.shop_name.trim().is_empty() {
        DEFAULT_CAFE_NAME
    } else {
        payload.shop_name.trim()
    };
    if !printed_logo {
        set_default_line_spacing(&mut out);
        set_bold(&mut out, true);
        set_text_size(&mut out, 0x11); // Double width + height when text-only
        let dw_cols = (COLS / 2).max(16);
        for line in wrap_lines(shop, dw_cols) {
            push_line(&mut out, &line);
        }
        set_text_size(&mut out, 0x00);
        set_bold(&mut out, false);
        set_compact_line_spacing(&mut out);
    } else if !is_default_zuno_brand_name(shop) {
        set_bold(&mut out, true);
        for line in wrap_lines(shop, COLS) {
            push_line(&mut out, &line);
        }
        set_bold(&mut out, false);
    }

    let subtitle = payload
        .subtitle
        .as_deref()
        .map(str::trim)
        .unwrap_or(DEFAULT_CAFE_TAGLINE);
    if !subtitle.is_empty() {
        for line in wrap_lines(subtitle, COLS) {
            push_line(&mut out, &line);
        }
    }

    if let Some(firm) = payload
        .firm_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        for line in wrap_lines(firm, COLS) {
            push_line(&mut out, &line);
        }
    }

    let address = payload.address.trim();
    let phone = payload.phone.trim();
    if !address.is_empty() && !phone.is_empty() {
        let combined = format!("{address} | Ph: {phone}");
        if sanitize_ascii(&combined).len() <= COLS {
            push_line(&mut out, &combined);
        } else {
            for line in wrap_lines(address, COLS) {
                push_line(&mut out, &line);
            }
            push_line(&mut out, &format!("Ph: {phone}"));
        }
    } else if !address.is_empty() {
        for line in wrap_lines(address, COLS) {
            push_line(&mut out, &line);
        }
    } else if !phone.is_empty() {
        push_line(&mut out, &format!("Ph: {phone}"));
    }

    // Body (left aligned)
    align_left(&mut out);
    push_divider(&mut out, b'-');

    // Compact 2-line order metadata (saves 3 lines per receipt)
    let order_label = format!("Order: {}", payload.order_number.trim());
    push_kv(&mut out, &order_label, payload.date_text.trim());

    let service_text = payload.service_label.trim();
    let cashier_text = payload.operator_name.trim();
    if !cashier_text.is_empty() {
        push_kv(&mut out, service_text, &format!("Cashier: {cashier_text}"));
    } else if !service_text.is_empty() {
        push_line(&mut out, service_text);
    }

    if let Some(cust) = payload
        .customer_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        push_kv(&mut out, "Customer:", cust);
    }

    push_divider(&mut out, b'-');
    set_bold(&mut out, true);
    push_kv(&mut out, "ITEM", "AMOUNT");
    set_bold(&mut out, false);

    // Line items
    if payload.lines.is_empty() {
        push_line(&mut out, "[ No items ]");
    } else {
        for line in &payload.lines {
            let label = format!("{}x {}", line.qty, line.name.trim());
            let amt = format_rs(line.line_total_paise);
            push_kv(&mut out, &label, &amt);

            for m in &line.modifiers {
                let trimmed = m.trim();
                if !trimmed.is_empty() {
                    for wrapped in wrap_lines(&format!("+ {trimmed}"), COLS - 3) {
                        push_line(&mut out, &format!("   {wrapped}"));
                    }
                }
            }
            if let Some(note) = line.note.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                for wrapped in wrap_lines(&format!("\"{note}\""), COLS - 3) {
                    push_line(&mut out, &format!("   {wrapped}"));
                }
            }
            if line.discount_paise > 0 {
                let d_label = line
                    .discount_label
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .unwrap_or("Discount");
                push_kv(
                    &mut out,
                    &format!("   {d_label}"),
                    &format!("-{}", format_rs(line.discount_paise)),
                );
            }
        }
    }

    push_divider(&mut out, b'-');

    // Totals (strictly non-GST: omit redundant Subtotal line unless discount/service charge applies)
    let has_adjustments = payload.discount_paise > 0 || payload.service_charge_paise > 0;
    if has_adjustments {
        push_kv(&mut out, "Subtotal", &format_rs(payload.subtotal_paise));
    }
    if payload.discount_paise > 0 {
        push_kv(
            &mut out,
            "Discount",
            &format!("-{}", format_rs(payload.discount_paise)),
        );
    }
    if payload.service_charge_paise > 0 {
        let sc_label = if payload.service_charge_percent.is_finite()
            && payload.service_charge_percent > 0.0
        {
            format!("Service Charge ({:.1}%)", payload.service_charge_percent)
        } else {
            "Service Charge".to_string()
        };
        push_kv(&mut out, &sc_label, &format_rs(payload.service_charge_paise));
    }

    // Use default automatic line spacing around double-height TOTAL so glyphs never touch dividers.
    set_default_line_spacing(&mut out);
    set_bold(&mut out, true);
    set_text_size(&mut out, 0x01); // Double height
    push_kv(&mut out, "TOTAL", &format_rs(payload.total_due_paise));
    set_text_size(&mut out, 0x00);
    set_bold(&mut out, false);
    set_compact_line_spacing(&mut out);
    push_divider(&mut out, b'-');

    // Compact payments section (combines Tendered + Change on one line)
    for p in &payload.payments {
        push_kv(
            &mut out,
            &format!("Paid ({})", p.method_label),
            &format_rs(p.amount_paise),
        );
    }
    match (
        payload.cash_tendered_paise.filter(|&v| v > 0),
        payload.change_due_paise.filter(|&v| v > 0),
    ) {
        (Some(tendered), Some(change)) => {
            push_kv(
                &mut out,
                &format!("Tendered: {}", format_rs(tendered)),
                &format!("Change: {}", format_rs(change)),
            );
        }
        (Some(tendered), None) => {
            push_kv(&mut out, "Cash Tendered", &format_rs(tendered));
        }
        (None, Some(change)) => {
            push_kv(&mut out, "Change Returned", &format_rs(change));
        }
        (None, None) => {}
    }
    if payload.remaining_balance_paise > 0 {
        set_bold(&mut out, true);
        push_kv(
            &mut out,
            "Balance Due",
            &format_rs(payload.remaining_balance_paise),
        );
        set_bold(&mut out, false);
    }

    // Optional explicit footer banner (default compact receipts intentionally omit banners & barcodes)
    if let Some(banner) = &payload.footer_banner_raster {
        push_b64_raster(
            &mut out,
            banner.width,
            banner.height,
            &banner.bits_b64,
            "footer banner",
        )?;
    }

    // Single crisp footer line
    push_divider(&mut out, b'-');
    align_center(&mut out);
    let footer = if payload.footer.trim().is_empty() {
        DEFAULT_RECEIPT_FOOTER
    } else {
        payload.footer.trim()
    };
    for line in wrap_lines(footer, COLS) {
        push_line(&mut out, &line);
    }

    // Trim trailing blank feed to 3 lines & auto-cut (GS V 66 0 — TVS RP 3200 Lite partial cut)
    out.extend_from_slice(&[0x1B, 0x64, 0x03]);
    out.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);

    Ok(out)
}

pub fn build_test_receipt_escpos(shop_name: &str) -> Result<Vec<u8>, String> {
    let clean_shop = if shop_name.trim().is_empty() {
        DEFAULT_CAFE_NAME
    } else {
        shop_name.trim()
    };
    let mut out = Vec::with_capacity(12 * 1024);

    // Init + Font A + Compact line spacing
    out.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x4D, 0x00]);
    set_compact_line_spacing(&mut out);

    // Zuno Star Cafe compact header logo (GS v 0)
    push_b64_raster(
        &mut out,
        DEFAULT_HEADER_LOGO_WIDTH,
        DEFAULT_HEADER_LOGO_HEIGHT,
        DEFAULT_HEADER_LOGO_BITS_B64,
        "test header logo",
    )?;

    align_center(&mut out);
    if !is_default_zuno_brand_name(clean_shop) {
        set_bold(&mut out, true);
        for line in wrap_lines(clean_shop, COLS) {
            push_line(&mut out, &line);
        }
        set_bold(&mut out, false);
    }
    push_line(&mut out, DEFAULT_CAFE_TAGLINE);
    push_line(&mut out, "TVS 80mm Compact Thermal Test");

    // 48-column alignment ruler + checks
    align_left(&mut out);
    push_divider(&mut out, b'-');
    push_line(&mut out, "123456789012345678901234567890123456789012345678");
    push_divider(&mut out, b'-');
    push_kv(&mut out, "Width Check", "48 Columns / 72mm");
    push_kv(&mut out, "Currency Check", &format_rs(15000));
    push_kv(&mut out, "Status", "OK");
    push_divider(&mut out, b'-');

    align_center(&mut out);
    push_line(&mut out, DEFAULT_RECEIPT_FOOTER);
    out.extend_from_slice(&[0x1B, 0x64, 0x03]);
    out.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);
    Ok(out)
}

/// Fast (~0.5s) 48-column ESC/POS Kitchen Order Token (KOT) slip for TVS RP 3200 Lite.
/// Intentionally omits header/footer graphics, prices, and totals so kitchen/bar staff
/// get large, scannable preparation instructions immediately.
pub fn build_kot_escpos(payload: &KotPayload) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(2048);

    // ESC @ — Initialize printer; ESC M 0 — Standard Font A (48 columns)
    out.extend_from_slice(&[0x1B, 0x40, 0x1B, 0x4D, 0x00]);

    let dw_cols = (COLS / 2).max(16);
    let order_no = if payload.order_number.trim().is_empty() {
        "ZUNO-1"
    } else {
        payload.order_number.trim()
    };
    let service = if payload.service_label.trim().is_empty() {
        "COUNTER / TAKEAWAY"
    } else {
        payload.service_label.trim()
    };

    // Double-width + double-height header: KITCHEN TOKEN + Order Number
    align_center(&mut out);
    set_bold(&mut out, true);
    set_text_size(&mut out, 0x11);
    push_line(&mut out, "KITCHEN TOKEN");
    for line in wrap_lines(order_no, dw_cols) {
        push_line(&mut out, &line);
    }

    // Double-height service mode banner (COUNTER / TAKEAWAY or TABLE X)
    set_text_size(&mut out, 0x01);
    for line in wrap_lines(service, COLS) {
        push_line(&mut out, &line);
    }
    set_text_size(&mut out, 0x00);
    set_bold(&mut out, false);

    // Left-aligned ticket metadata
    align_left(&mut out);
    push_divider(&mut out, b'=');
    if !payload.date_text.trim().is_empty() {
        push_kv(&mut out, "Time:", payload.date_text.trim());
    }
    if !payload.operator_name.trim().is_empty() {
        push_kv(&mut out, "Operator:", payload.operator_name.trim());
    }
    if let Some(cust) = payload
        .customer_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        push_kv(&mut out, "Customer:", cust);
    }
    let total_qty: u32 = payload.lines.iter().map(|l| l.qty).sum();
    push_kv(&mut out, "Total Qty:", &total_qty.to_string());
    push_divider(&mut out, b'-');

    // Bold kitchen item lines + indented modifiers + line notes
    if payload.lines.is_empty() {
        push_line(&mut out, "[ No active kitchen items ]");
    } else {
        for line in &payload.lines {
            set_bold(&mut out, true);
            set_text_size(&mut out, 0x01);
            let headline = format!("{} x {}", line.qty, line.name.trim());
            for wrapped in wrap_lines(&headline, COLS) {
                push_line(&mut out, &wrapped);
            }
            set_text_size(&mut out, 0x00);
            set_bold(&mut out, false);

            for modifier in &line.modifiers {
                let m = modifier.trim();
                if !m.is_empty() {
                    for wrapped in wrap_lines(&format!("+ {m}"), COLS - 4) {
                        push_line(&mut out, &format!("    {wrapped}"));
                    }
                }
            }

            if let Some(note) = line.note.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                set_bold(&mut out, true);
                for wrapped in wrap_lines(&format!("* NOTE: {note}"), COLS - 4) {
                    push_line(&mut out, &format!("    {wrapped}"));
                }
                set_bold(&mut out, false);
            }
        }
    }

    // Order-level prep note
    if let Some(prep) = payload
        .prep_note
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        push_divider(&mut out, b'-');
        set_bold(&mut out, true);
        for wrapped in wrap_lines(&format!("ORDER NOTE: {prep}"), COLS) {
            push_line(&mut out, &wrapped);
        }
        set_bold(&mut out, false);
    }

    // Bottom rule + compact feed + partial cut (GS V 66 0)
    push_divider(&mut out, b'=');
    out.extend_from_slice(&[0x1B, 0x64, 0x03]);
    out.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_payload() -> CafeReceiptPayload {
        CafeReceiptPayload {
            shop_name: "Zuno Star Cafe".to_string(),
            subtitle: Some("Shakes, Coffee & More".to_string()),
            firm_name: None,
            address: "".to_string(),
            phone: "".to_string(),
            footer: "Thank you! Visit Zuno Star Cafe again.".to_string(),
            header_logo_raster: None,
            footer_banner_raster: None,
            include_default_branding: Some(true),
            order_number: "ZUNO-1042".to_string(),
            date_text: "28 Dec, 6:15 PM".to_string(),
            service_label: "Takeaway".to_string(),
            customer_name: Some("Aarav".to_string()),
            operator_name: "Counter".to_string(),
            lines: vec![
                CafeReceiptLine {
                    qty: 2,
                    name: "Cold Coffee".to_string(),
                    line_total_paise: 16000,
                    modifiers: vec!["Ice Cream Shake (+Rs. 30)".to_string()],
                    note: Some("Less ice".to_string()),
                    discount_label: None,
                    discount_paise: 0,
                },
                CafeReceiptLine {
                    qty: 1,
                    name: "Tandoori Pizza".to_string(),
                    line_total_paise: 23000,
                    modifiers: vec![],
                    note: None,
                    discount_label: None,
                    discount_paise: 0,
                },
            ],
            subtotal_paise: 39000,
            discount_paise: 0,
            service_charge_paise: 0,
            service_charge_percent: 0.0,
            tax_paise: 0,
            tax_rate_percent: 0.0,
            total_due_paise: 39000,
            payments: vec![CafePaymentLine {
                method_label: "Cash".to_string(),
                amount_paise: 39000,
            }],
            cash_tendered_paise: Some(50000),
            change_due_paise: Some(11000),
            remaining_balance_paise: 0,
        }
    }

    #[test]
    fn sanitize_handles_rupee_accents_and_punctuation() {
        assert_eq!(sanitize_ascii("Zuno Star Café — ₹120 • OK"), "Zuno Star Cafe - Rs.120 * OK");
        assert_eq!(sanitize_ascii("Café Frappé × 2 → Paid"), "Cafe Frappe x 2 -> Paid");
    }

    #[test]
    fn whole_rupee_indian_currency_formatting() {
        assert_eq!(format_rs(0), "Rs. 0");
        assert_eq!(format_rs(12000), "Rs. 120");
        assert_eq!(format_rs(125000), "Rs. 1,250");
        assert_eq!(format_rs(12_500_000), "Rs. 1,25,000");
        assert_eq!(format_rs(12050), "Rs. 120.50");
        assert_eq!(format_rs(-5000), "-Rs. 50");
        assert_eq!(format_rs(-50), "-Rs. 0.50");
    }

    #[test]
    fn base64_decoder_roundtrips_and_validates_default_header_raster() {
        assert_eq!(decode_base64("").unwrap(), b"");
        assert_eq!(decode_base64("YQ==").unwrap(), b"a");
        assert_eq!(decode_base64("YWI=").unwrap(), b"ab");
        assert_eq!(decode_base64("YWJj").unwrap(), b"abc");
        assert!(decode_base64("ABC").is_err());
        assert!(decode_base64("!!!!").is_err());

        let header = decode_base64(DEFAULT_HEADER_LOGO_BITS_B64).expect("valid header logo b64");
        assert_eq!(
            header.len(),
            (DEFAULT_HEADER_LOGO_WIDTH as usize).div_ceil(8) * (DEFAULT_HEADER_LOGO_HEIGHT as usize)
        );
    }

    #[test]
    fn compact_receipt_uses_zuno_star_logo_saves_paper_and_omits_barcode_bunny_and_tax() {
        let mut payload = sample_payload();
        // Even if legacy settings or an old payload passed non-zero tax, Cafe POS must omit tax/GST completely.
        payload.tax_paise = 1950;
        payload.tax_rate_percent = 5.0;

        let bytes = build_receipt_escpos(&payload).expect("escpos bytes");
        assert!(bytes.starts_with(&[0x1B, 0x40, 0x1B, 0x4D, 0x00, 0x1B, 0x33, 27]));
        assert!(bytes.ends_with(&[0x1B, 0x64, 0x03, 0x1D, 0x56, 0x42, 0x00]));
        assert!(
            !bytes.windows(3).any(|w| w == [0xE2, 0x82, 0xB9]),
            "must never emit raw UTF-8 ₹"
        );

        // Compact Zuno Star Cafe Option 1 header logo (368px = 46 bytes wide x 116px tall)
        assert!(bytes
            .windows(8)
            .any(|w| w == [0x1D, 0x76, 0x30, 0x00, 46, 0, 116, 0]));
        // Must NOT emit Code 39 barcode (GS k) or legacy Hops Bunny footer banner (68x146)
        assert!(!bytes.windows(3).any(|w| w == [0x1D, 0x6B, 69]));
        assert!(!bytes
            .windows(8)
            .any(|w| w == [0x1D, 0x76, 0x30, 0x00, 68, 0, 146, 0]));

        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Shakes, Coffee & More"));
        assert!(text.contains("Order: ZUNO-1042"));
        assert!(text.contains("28 Dec, 6:15 PM"));
        assert!(text.contains("Takeaway"));
        assert!(text.contains("Cashier: Counter"));
        assert!(text.contains("2x Cold Coffee"));
        assert!(text.contains("Rs. 160"));
        assert!(text.contains("Rs. 390"));
        assert!(text.contains("Tendered: Rs. 500"));
        assert!(text.contains("Change: Rs. 110"));
        assert!(text.contains("Thank you! Visit Zuno Star Cafe again."));
        assert!(!text.contains("Subtotal"), "omit redundant Subtotal when no discounts/charges");
        assert!(!text.contains("Kuchaman Indoor Gaming Zone"));
        assert!(!text.contains(".00"), "whole rupees must not print .00");
        assert!(!text.contains("Tax"), "non-GST cafe receipt must never print Tax");
        assert!(!text.contains("GST"), "non-GST cafe receipt must never print GST");
    }

    #[test]
    fn receipt_prints_subtotal_when_discounted_and_rejects_oversize_raster() {
        let mut payload = sample_payload();
        payload.discount_paise = 4000;
        payload.total_due_paise = 35000;
        payload.include_default_branding = Some(false);
        let bytes = build_receipt_escpos(&payload).expect("escpos bytes");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Zuno Star Cafe"));
        assert!(text.contains("Subtotal"));
        assert!(text.contains("Discount"));
        assert!(text.contains("-Rs. 40"));
        assert!(text.contains("Rs. 350"));

        let mut bad = sample_payload();
        bad.header_logo_raster = Some(RasterBitmapPayload {
            width: 584, // > 576 dots
            height: 2,
            bits_b64: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==".to_string(),
        });
        assert!(
            build_receipt_escpos(&bad).is_err(),
            "raster width > 576 dots must be rejected"
        );
    }

    #[test]
    fn test_receipt_includes_zuno_star_logo_ruler_footer_and_compact_cut() {
        let bytes = build_test_receipt_escpos("Zuno Star Cafe").expect("test receipt");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Shakes, Coffee & More"));
        assert!(text.contains("TVS 80mm Compact Thermal Test"));
        assert!(text.contains("123456789012345678901234567890123456789012345678"));
        assert!(text.contains("Rs. 150"));
        assert!(text.contains("Thank you! Visit Zuno Star Cafe again."));
        assert!(!text.contains(".00"));
        assert!(!text.contains("GST"));
        assert!(bytes
            .windows(8)
            .any(|w| w == [0x1D, 0x76, 0x30, 0x00, 46, 0, 116, 0]));
        assert!(!bytes.windows(3).any(|w| w == [0x1D, 0x6B, 69]));
        assert!(bytes.ends_with(&[0x1B, 0x64, 0x03, 0x1D, 0x56, 0x42, 0x00]));
    }

    #[test]
    fn kot_slip_encodes_double_size_header_items_modifiers_notes_cut_without_rasters_or_prices() {
        let kot = KotPayload {
            order_number: "ZUNO-42".to_string(),
            service_label: "COUNTER / TAKEAWAY".to_string(),
            date_text: "Dec 27, 4:45 PM".to_string(),
            operator_name: "Aarav".to_string(),
            customer_name: Some("Rohan".to_string()),
            prep_note: Some("Pack cold shakes separately".to_string()),
            lines: vec![
                KotLine {
                    qty: 2,
                    name: "Vanilla Shake".to_string(),
                    modifiers: vec!["Ice Cream Shake".to_string()],
                    note: Some("Less sugar".to_string()),
                },
                KotLine {
                    qty: 1,
                    name: "Margherita Pizza".to_string(),
                    modifiers: vec![],
                    note: None,
                },
            ],
        };

        let bytes = build_kot_escpos(&kot).expect("kot escpos bytes");
        assert!(bytes.starts_with(&[0x1B, 0x40, 0x1B, 0x4D, 0x00]));
        // Ends with compact feed + GS V 66 0 auto-cut
        assert!(bytes.ends_with(&[0x1B, 0x64, 0x03, 0x1D, 0x56, 0x42, 0x00]));
        // Double-width + double-height command GS ! 0x11 present
        assert!(bytes.windows(3).any(|w| w == [0x1D, 0x21, 0x11]));
        // Must NOT contain any GS v 0 raster graphics (fast <0.5s print)
        assert!(!bytes.windows(4).any(|w| w == [0x1D, 0x76, 0x30, 0x00]));

        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("KITCHEN TOKEN"));
        assert!(text.contains("ZUNO-42"));
        assert!(text.contains("COUNTER / TAKEAWAY"));
        assert!(text.contains("2 x Vanilla Shake"));
        assert!(text.contains("    + Ice Cream Shake"));
        assert!(text.contains("    * NOTE: Less sugar"));
        assert!(text.contains("1 x Margherita Pizza"));
        assert!(text.contains("ORDER NOTE: Pack cold shakes separately"));
        assert!(!text.contains("Rs."), "KOT must never print prices");
        assert!(!text.contains("TOTAL"), "KOT must never print billing totals");
    }
}
