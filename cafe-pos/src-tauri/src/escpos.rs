use serde::Deserialize;

const COLS: usize = 48;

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
pub struct CafeReceiptPayload {
    pub shop_name: String,
    #[serde(default)]
    pub address: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub footer: String,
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
    #[serde(default)]
    pub tax_paise: i64,
    #[serde(default)]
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

/// Convert UTF-8 strings (including Indian Rupee ₹ and typographic punctuation)
/// into 7-bit ASCII safe for CP437/PC850 80mm thermal printer ROMs (TVS RP 3200 Lite).
pub fn sanitize_ascii(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '₹' => out.push_str("Rs."),
            '–' | '—' | '−' => out.push('-'),
            '‘' | '’' => out.push('\''),
            '“' | '”' => out.push('"'),
            '•' | '·' => out.push('*'),
            '…' => out.push_str("..."),
            '\u{00A0}' => out.push(' '),
            c if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => {}
        }
    }
    out
}

fn format_rs(paise: i64) -> String {
    let neg = paise < 0;
    let abs = paise.unsigned_abs();
    let rupees = abs / 100;
    let frac = abs % 100;
    if neg {
        format!("-Rs.{rupees}.{frac:02}")
    } else {
        format!("Rs.{rupees}.{frac:02}")
    }
}

fn push_line(buf: &mut Vec<u8>, text: &str) {
    buf.extend_from_slice(sanitize_ascii(text).as_bytes());
    buf.push(b'\n');
}

fn push_divider(buf: &mut Vec<u8>, ch: char) {
    let line: String = std::iter::repeat_n(ch, COLS).collect();
    buf.extend_from_slice(line.as_bytes());
    buf.push(b'\n');
}

fn push_kv(buf: &mut Vec<u8>, left: &str, right: &str) {
    let l = sanitize_ascii(left);
    let r = sanitize_ascii(right);
    if l.len() + r.len() + 1 <= COLS {
        let pad = COLS - l.len() - r.len();
        buf.extend_from_slice(l.as_bytes());
        buf.extend(std::iter::repeat_n(b' ', pad));
        buf.extend_from_slice(r.as_bytes());
        buf.push(b'\n');
    } else {
        let max_left = COLS.saturating_sub(r.len() + 1);
        if max_left > 3 {
            let truncated = &l[..max_left.min(l.len())];
            let pad = COLS.saturating_sub(truncated.len() + r.len());
            buf.extend_from_slice(truncated.as_bytes());
            buf.extend(std::iter::repeat_n(b' ', pad.max(1)));
            buf.extend_from_slice(r.as_bytes());
            buf.push(b'\n');
            if l.len() > max_left {
                let rest = l[max_left..].trim();
                if !rest.is_empty() {
                    push_line(buf, &format!("  {rest}"));
                }
            }
        } else {
            push_line(buf, &l);
            let pad = COLS.saturating_sub(r.len());
            buf.extend(std::iter::repeat_n(b' ', pad));
            buf.extend_from_slice(r.as_bytes());
            buf.push(b'\n');
        }
    }
}

fn wrap_lines(text: &str, max_width: usize) -> Vec<String> {
    let clean = sanitize_ascii(text);
    let mut lines = Vec::new();
    let mut current = String::new();
    for word in clean.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= max_width {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_string();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

pub fn build_receipt_escpos(payload: &CafeReceiptPayload) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(2048);

    // ESC @ — Initialize printer
    out.extend_from_slice(&[0x1B, 0x40]);
    // Standard Font A
    out.extend_from_slice(&[0x1B, 0x4D, 0x00]);

    // Centered shop header
    out.extend_from_slice(&[0x1B, 0x61, 0x01]); // ESC a 1 (center)
    out.extend_from_slice(&[0x1B, 0x45, 0x01]); // Bold ON
    out.extend_from_slice(&[0x1D, 0x21, 0x11]); // Double width & height
    let shop = if payload.shop_name.trim().is_empty() {
        "CAFE POS"
    } else {
        payload.shop_name.trim()
    };
    push_line(&mut out, shop);
    out.extend_from_slice(&[0x1D, 0x21, 0x00]); // Normal size
    out.extend_from_slice(&[0x1B, 0x45, 0x00]); // Bold OFF

    if !payload.address.trim().is_empty() {
        for line in wrap_lines(payload.address.trim(), COLS) {
            push_line(&mut out, &line);
        }
    }
    if !payload.phone.trim().is_empty() {
        push_line(&mut out, &format!("Ph: {}", payload.phone.trim()));
    }

    // Left align for body
    out.extend_from_slice(&[0x1B, 0x61, 0x00]);
    push_divider(&mut out, '-');

    // Order meta
    push_kv(&mut out, "Order:", &payload.order_number);
    push_kv(&mut out, "Date:", &payload.date_text);
    push_kv(&mut out, "Service:", &payload.service_label);
    if let Some(cust) = payload.customer_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        push_kv(&mut out, "Customer:", cust);
    }
    if !payload.operator_name.trim().is_empty() {
        push_kv(&mut out, "Cashier:", payload.operator_name.trim());
    }

    push_divider(&mut out, '-');
    out.extend_from_slice(&[0x1B, 0x45, 0x01]);
    push_kv(&mut out, "ITEM", "AMOUNT");
    out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    push_divider(&mut out, '-');

    // Line items
    for line in &payload.lines {
        let label = format!("{}x {}", line.qty, line.name.trim());
        let amt = format_rs(line.line_total_paise);
        push_kv(&mut out, &label, &amt);

        for m in &line.modifiers {
            if !m.trim().is_empty() {
                push_line(&mut out, &format!("   + {}", m.trim()));
            }
        }
        if let Some(note) = line.note.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            push_line(&mut out, &format!("   \"{}\"", note));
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

    push_divider(&mut out, '-');

    // Totals
    push_kv(&mut out, "Subtotal", &format_rs(payload.subtotal_paise));
    if payload.discount_paise > 0 {
        push_kv(
            &mut out,
            "Discount",
            &format!("-{}", format_rs(payload.discount_paise)),
        );
    }
    if payload.service_charge_paise > 0 {
        push_kv(
            &mut out,
            &format!("Service Charge ({:.1}%)", payload.service_charge_percent),
            &format_rs(payload.service_charge_paise),
        );
    }
    if payload.tax_paise > 0 {
        push_kv(
            &mut out,
            &format!("Tax ({:.2}%)", payload.tax_rate_percent),
            &format_rs(payload.tax_paise),
        );
    }

    push_divider(&mut out, '=');
    out.extend_from_slice(&[0x1B, 0x45, 0x01]); // Bold ON
    out.extend_from_slice(&[0x1D, 0x21, 0x01]); // Double height
    push_kv(&mut out, "TOTAL", &format_rs(payload.total_due_paise));
    out.extend_from_slice(&[0x1D, 0x21, 0x00]); // Normal size
    out.extend_from_slice(&[0x1B, 0x45, 0x00]); // Bold OFF
    push_divider(&mut out, '=');

    // Payments
    for p in &payload.payments {
        push_kv(
            &mut out,
            &format!("Paid ({})", p.method_label),
            &format_rs(p.amount_paise),
        );
    }
    if let Some(tendered) = payload.cash_tendered_paise.filter(|&v| v > 0) {
        push_kv(&mut out, "Cash Tendered", &format_rs(tendered));
    }
    if let Some(change) = payload.change_due_paise.filter(|&v| v > 0) {
        push_kv(&mut out, "Change Returned", &format_rs(change));
    }
    if payload.remaining_balance_paise > 0 {
        out.extend_from_slice(&[0x1B, 0x45, 0x01]);
        push_kv(
            &mut out,
            "Balance Due",
            &format_rs(payload.remaining_balance_paise),
        );
        out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    }

    // Footer
    out.push(b'\n');
    out.extend_from_slice(&[0x1B, 0x61, 0x01]); // Center
    let footer = if payload.footer.trim().is_empty() {
        "Thank you! Please visit again."
    } else {
        payload.footer.trim()
    };
    for line in wrap_lines(footer, COLS) {
        push_line(&mut out, &line);
    }

    // Feed 4 lines & auto-cut (GS V 66 0 — standard TVS RP 3200 Lite partial cut)
    out.extend_from_slice(b"\n\n\n\n");
    out.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);

    Ok(out)
}

pub fn build_test_receipt_escpos(shop_name: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(512);
    out.extend_from_slice(&[0x1B, 0x40]); // Init
    out.extend_from_slice(&[0x1B, 0x61, 0x01]); // Center
    out.extend_from_slice(&[0x1B, 0x45, 0x01]);
    out.extend_from_slice(&[0x1D, 0x21, 0x11]);
    push_line(&mut out, shop_name);
    out.extend_from_slice(&[0x1D, 0x21, 0x00]);
    out.extend_from_slice(&[0x1B, 0x45, 0x00]);
    push_line(&mut out, "TVS 80mm Thermal Printer Test");
    out.extend_from_slice(&[0x1B, 0x61, 0x00]); // Left
    push_divider(&mut out, '-');
    push_kv(&mut out, "Width Check", "48 Columns / 72mm");
    push_kv(&mut out, "Currency Check", "₹150.00");
    push_kv(&mut out, "Status", "OK");
    push_divider(&mut out, '-');
    out.extend_from_slice(&[0x1B, 0x61, 0x01]);
    push_line(&mut out, "Auto-cutter test below");
    out.extend_from_slice(b"\n\n\n\n");
    out.extend_from_slice(&[0x1D, 0x56, 0x42, 0x00]);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_replaces_rupee_and_dashes() {
        assert_eq!(sanitize_ascii("₹120.00 — Paid • OK"), "Rs.120.00 - Paid * OK");
    }

    #[test]
    fn receipt_omits_tax_when_zero_and_ends_with_cut() {
        let payload = CafeReceiptPayload {
            shop_name: "Cafe POS".to_string(),
            address: "Main Counter".to_string(),
            phone: "9876543210".to_string(),
            footer: "Thank you!".to_string(),
            order_number: "CAFE-1".to_string(),
            date_text: "15 Dec 2026, 4:30 PM".to_string(),
            service_label: "Takeaway".to_string(),
            customer_name: None,
            operator_name: "Counter".to_string(),
            lines: vec![CafeReceiptLine {
                qty: 2,
                name: "Masala Chai".to_string(),
                line_total_paise: 6000,
                modifiers: vec!["Less Sugar".to_string()],
                note: None,
                discount_label: None,
                discount_paise: 0,
            }],
            subtotal_paise: 6000,
            discount_paise: 0,
            service_charge_paise: 0,
            service_charge_percent: 0.0,
            tax_paise: 0,
            tax_rate_percent: 0.0,
            total_due_paise: 6000,
            payments: vec![CafePaymentLine {
                method_label: "Cash".to_string(),
                amount_paise: 6000,
            }],
            cash_tendered_paise: Some(10000),
            change_due_paise: Some(4000),
            remaining_balance_paise: 0,
        };

        let bytes = build_receipt_escpos(&payload).expect("escpos bytes");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Cafe POS"));
        assert!(text.contains("2x Masala Chai"));
        assert!(text.contains("Rs.60.00"));
        assert!(text.contains("Change Returned"));
        assert!(!text.contains("Tax ("));
        assert!(!text.contains("GST"));
        assert!(bytes.ends_with(&[0x1D, 0x56, 0x42, 0x00]));
    }

    #[test]
    fn test_receipt_converts_rupee_symbol() {
        let bytes = build_test_receipt_escpos("Cafe POS").expect("test receipt");
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Rs.150.00"));
        assert!(bytes.ends_with(&[0x1D, 0x56, 0x42, 0x00]));
    }
}
