use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use lettre::message::{header::ContentType, Attachment, Mailbox, Message, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Tokio1Executor};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use zeroize::{Zeroize, Zeroizing};

const MAX_ATTACHMENT_BYTES: usize = 25 * 1024 * 1024;
const DEFAULT_SMTP_HOST: &str = "smtp.gmail.com";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtpConfig {
    pub host: Option<String>,
    pub port: Option<u16>,
    pub username: String,
    pub app_password: String,
    pub from_name: Option<String>,
}

impl Drop for SmtpConfig {
    fn drop(&mut self) {
        self.app_password.zeroize();
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailGstReportRequest {
    pub smtp: SmtpConfig,
    pub recipients: Vec<String>,
    pub subject: String,
    pub body_text: String,
    pub attachment_filename: String,
    pub attachment_base64: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailTestRequest {
    pub smtp: SmtpConfig,
    pub recipients: Vec<String>,
    pub shop_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmailSendResult {
    pub sent: bool,
    pub recipients_count: usize,
    pub message: String,
}

fn validate_recipients(raw: &[String]) -> Result<Vec<Mailbox>, String> {
    let mut out = Vec::new();
    for entry in raw {
        let trimmed = entry.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mbox: Mailbox = trimmed
            .parse()
            .map_err(|_| format!("Invalid recipient email address: '{trimmed}'"))?;
        out.push(mbox);
    }
    if out.is_empty() {
        return Err("At least one valid recipient email address is required.".to_string());
    }
    if out.len() > 10 {
        return Err("Too many recipients (max 10).".to_string());
    }
    Ok(out)
}

fn validate_attachment_filename(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || !trimmed.to_ascii_lowercase().ends_with(".xlsx")
    {
        return Err("Attachment filename must be a clean .xlsx filename.".to_string());
    }
    Ok(trimmed.to_string())
}

fn validate_smtp_host(raw: Option<&str>) -> Result<String, String> {
    let host = raw
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_SMTP_HOST)
        .to_ascii_lowercase();
    if host.is_empty()
        || host.len() > 128
        || !host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-'))
    {
        return Err("Invalid SMTP server hostname.".to_string());
    }
    Ok(host)
}

fn normalize_display_name(raw: Option<&str>) -> String {
    let trimmed = raw.map(str::trim).unwrap_or("");
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("FUNZUNO")
        || trimmed.eq_ignore_ascii_case("FUNZUNO POS")
    {
        return "FunZuno POS".to_string();
    }
    let has_ascii_alpha = trimmed.chars().any(|c| c.is_ascii_alphabetic());
    let is_all_caps = has_ascii_alpha
        && trimmed
            .chars()
            .filter(|c| c.is_ascii_alphabetic())
            .all(|c| c.is_ascii_uppercase());
    if is_all_caps {
        let mut out = String::with_capacity(trimmed.len());
        let mut start_word = true;
        for ch in trimmed.chars() {
            if ch.is_ascii_alphabetic() {
                if start_word {
                    out.push(ch.to_ascii_uppercase());
                    start_word = false;
                } else {
                    out.push(ch.to_ascii_lowercase());
                }
            } else {
                out.push(ch);
                start_word = !ch.is_ascii_alphanumeric();
            }
        }
        return out;
    }
    trimmed.to_string()
}

fn build_mailer(smtp: &SmtpConfig) -> Result<AsyncSmtpTransport<Tokio1Executor>, String> {
    let user = smtp.username.trim();
    let cleaned_pass = Zeroizing::new(
        smtp.app_password
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect::<String>(),
    );
    if user.is_empty() || !user.contains('@') {
        return Err("Enter a valid sender email address (e.g. your Gmail address).".to_string());
    }
    if cleaned_pass.is_empty() {
        return Err("Enter your 16-character Gmail App Password in Park & QR Setup.".to_string());
    }
    let host = validate_smtp_host(smtp.host.as_deref())?;
    let port = smtp.port.unwrap_or(587);
    let creds = Credentials::new(user.to_string(), cleaned_pass.to_string());

    let builder = if port == 465 {
        AsyncSmtpTransport::<Tokio1Executor>::relay(&host)
            .map_err(|e| format!("Could not configure SMTPS relay '{host}': {e}"))?
            .port(465)
    } else {
        AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&host)
            .map_err(|e| format!("Could not configure STARTTLS relay '{host}': {e}"))?
            .port(port)
    };

    Ok(builder
        .credentials(creds)
        .timeout(Some(Duration::from_secs(25)))
        .build())
}

fn build_from_mailbox(smtp: &SmtpConfig) -> Result<Mailbox, String> {
    let user = smtp.username.trim();
    let from_name = normalize_display_name(smtp.from_name.as_deref());
    let raw = format!("{from_name} <{user}>");
    raw.parse()
        .or_else(|_| user.parse())
        .map_err(|_| format!("Invalid sender email address '{user}'."))
}

fn build_test_email_message(
    from: &Mailbox,
    recipients: &[Mailbox],
    shop_name: Option<&str>,
) -> Result<Message, String> {
    let shop = normalize_display_name(shop_name);
    // In lettre 0.11, omitting `.message_id(...)` drops the Message-ID header so
    // Gmail SMTP stamps a verified relay Message-ID (calling `.message_id(None)`
    // would auto-generate a local `<random@localhost>` header).
    let mut builder = Message::builder()
        .from(from.clone())
        .reply_to(from.clone())
        .subject(format!("{shop} Monthly GST Report - Email Check"));
    for rcpt in recipients {
        builder = builder.to(rcpt.clone());
    }
    builder
        .header(ContentType::TEXT_PLAIN)
        .body(format!(
            "Hello,\n\nThis is a quick confirmation from {shop} that your email settings are working properly. Monthly GST summary workbooks (.xlsx) will be delivered to this address.\n\nRegards,\n{shop}"
        ))
        .map_err(|e| format!("Could not build test email: {e}"))
}

fn build_gst_report_email_message(
    from: &Mailbox,
    recipients: &[Mailbox],
    subject: &str,
    body_text: String,
    filename: &str,
    xlsx_bytes: Vec<u8>,
) -> Result<Message, String> {
    let xlsx_ct = ContentType::parse(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    .map_err(|e| format!("Content-Type error: {e}"))?;
    let attachment = Attachment::new(filename.to_string()).body(xlsx_bytes, xlsx_ct);

    // Omit `.message_id(...)` so Gmail SMTP assigns an authentic relay Message-ID.
    let mut builder = Message::builder()
        .from(from.clone())
        .reply_to(from.clone())
        .subject(subject.trim().to_string());
    for rcpt in recipients {
        builder = builder.to(rcpt.clone());
    }

    builder
        .multipart(
            MultiPart::mixed()
                .singlepart(
                    SinglePart::builder()
                        .header(ContentType::TEXT_PLAIN)
                        .body(body_text),
                )
                .singlepart(attachment),
        )
        .map_err(|e| format!("Could not build GST report email: {e}"))
}

#[tauri::command]
pub async fn email_test_smtp(mut req: EmailTestRequest) -> Result<EmailSendResult, String> {
    let recipients = validate_recipients(&req.recipients)?;
    let from = build_from_mailbox(&req.smtp)?;
    let mailer = build_mailer(&req.smtp)?;
    req.smtp.app_password.zeroize();

    let email = build_test_email_message(&from, &recipients, req.shop_name.as_deref())?;

    mailer
        .send(email)
        .await
        .map_err(|e| format!("SMTP test failed (check internet & Gmail App Password): {e}"))?;

    Ok(EmailSendResult {
        sent: true,
        recipients_count: recipients.len(),
        message: format!("Test email sent to {} recipient(s).", recipients.len()),
    })
}

#[tauri::command]
pub async fn email_send_gst_report(
    mut req: EmailGstReportRequest,
) -> Result<EmailSendResult, String> {
    let recipients = validate_recipients(&req.recipients)?;
    let filename = validate_attachment_filename(&req.attachment_filename)?;
    if req.attachment_base64.len() > MAX_ATTACHMENT_BYTES * 2 {
        req.smtp.app_password.zeroize();
        return Err("GST Excel attachment exceeds the 25 MB safety limit.".to_string());
    }
    let mut bytes = BASE64
        .decode(req.attachment_base64.as_bytes())
        .map_err(|e| format!("Invalid attachment payload: {e}"))?;
    req.attachment_base64.zeroize();
    if bytes.is_empty() || bytes.len() > MAX_ATTACHMENT_BYTES {
        bytes.zeroize();
        req.smtp.app_password.zeroize();
        return Err("GST Excel attachment size is out of range.".to_string());
    }

    let from = build_from_mailbox(&req.smtp)?;
    let mailer = build_mailer(&req.smtp)?;
    req.smtp.app_password.zeroize();

    let email = build_gst_report_email_message(
        &from,
        &recipients,
        &req.subject,
        req.body_text,
        &filename,
        bytes.clone(),
    )?;
    bytes.zeroize();

    mailer
        .send(email)
        .await
        .map_err(|e| format!("Could not send GST email via SMTP (will retry when online): {e}"))?;

    Ok(EmailSendResult {
        sent: true,
        recipients_count: recipients.len(),
        message: format!(
            "Sent {filename} to {} recipient(s).",
            recipients.len()
        ),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mailer_validation_checks_recipients_attachments_and_credentials() {
        let valid = validate_recipients(&[
            "ktsgst.kct@gmail.com".into(),
            "harshitghotiya3422@gmail.com".into(),
        ])
        .unwrap();
        assert_eq!(valid.len(), 2);

        assert!(validate_recipients(&[]).is_err());
        assert!(validate_recipients(&["not-an-email".into()]).is_err());

        assert!(validate_attachment_filename("FunZuno_GST_CA_Report_2026-11.xlsx").is_ok());
        assert!(validate_attachment_filename("../evil.xlsx").is_err());
        assert!(validate_attachment_filename("report.exe").is_err());

        let bad_smtp = SmtpConfig {
            host: None,
            port: Some(587),
            username: "sender@gmail.com".into(),
            app_password: "   ".into(),
            from_name: None,
        };
        assert!(build_mailer(&bad_smtp).is_err());

        let bad_host = SmtpConfig {
            host: Some("bad host/injection".into()),
            port: Some(587),
            username: "sender@gmail.com".into(),
            app_password: "abcdefghijklmnop".into(),
            from_name: None,
        };
        assert!(build_mailer(&bad_host).is_err());

        let ok_starttls = SmtpConfig {
            host: Some("smtp.gmail.com".into()),
            port: Some(587),
            username: "sender@gmail.com".into(),
            app_password: "abcd efgh ijkl mnop".into(),
            from_name: Some("FunZuno POS".into()),
        };
        assert!(build_mailer(&ok_starttls).is_ok());

        let ok_smtps = SmtpConfig {
            host: Some("smtp.gmail.com".into()),
            port: Some(465),
            username: "sender@gmail.com".into(),
            app_password: "abcdefghijklmnop".into(),
            from_name: None,
        };
        assert!(build_mailer(&ok_smtps).is_ok());
    }

    #[test]
    fn formatted_emails_avoid_local_message_id_all_caps_sender_and_spam_wording() {
        let smtp_all_caps = SmtpConfig {
            host: Some("smtp.gmail.com".into()),
            port: Some(587),
            username: "funzuno.billing@gmail.com".into(),
            app_password: "abcd efgh ijkl mnop".into(),
            from_name: Some("FUNZUNO".into()),
        };
        let from = build_from_mailbox(&smtp_all_caps).unwrap();
        assert_eq!(from.name.as_deref(), Some("FunZuno POS"));

        let smtp_mixed = SmtpConfig {
            host: Some("smtp.gmail.com".into()),
            port: Some(587),
            username: "funzuno.billing@gmail.com".into(),
            app_password: "abcd efgh ijkl mnop".into(),
            from_name: Some("FunZuno Park".into()),
        };
        assert_eq!(
            build_from_mailbox(&smtp_mixed).unwrap().name.as_deref(),
            Some("FunZuno Park")
        );

        let recipients = validate_recipients(&[
            "ktsgst.kct@gmail.com".into(),
            "harshitghotiya3422@gmail.com".into(),
        ])
        .unwrap();

        let test_msg = build_test_email_message(&from, &recipients, Some("FUNZUNO")).unwrap();
        let test_raw = String::from_utf8(test_msg.formatted()).unwrap();
        let test_headers = test_raw.split("\r\n\r\n").next().unwrap_or(&test_raw);
        let test_from_line = test_headers
            .lines()
            .find(|l| l.starts_with("From:"))
            .unwrap_or("");
        let test_reply_to_line = test_headers
            .lines()
            .find(|l| l.starts_with("Reply-To:"))
            .unwrap_or("");
        assert!(
            test_from_line.contains("FunZuno POS")
                && test_from_line.contains("<funzuno.billing@gmail.com>")
                && !test_from_line.contains("FUNZUNO"),
            "unexpected From header: {test_from_line}"
        );
        assert!(
            test_reply_to_line.contains("FunZuno POS")
                && test_reply_to_line.contains("<funzuno.billing@gmail.com>"),
            "unexpected Reply-To header: {test_reply_to_line}"
        );
        assert!(
            !test_headers.to_ascii_lowercase().contains("message-id:"),
            "unexpected Message-ID header in: {test_headers}"
        );
        assert!(!test_headers.to_ascii_lowercase().contains(".local"));
        assert!(!test_headers.to_ascii_lowercase().contains("localhost"));
        assert!(test_headers.contains("Subject: FunZuno POS Monthly GST Report - Email Check"));
        assert!(!test_raw.contains("Automated GST Email Test"));
        assert!(!test_raw.contains("SMTP TLS configuration"));

        let report_msg = build_gst_report_email_message(
            &from,
            &recipients,
            "FunZuno POS Monthly GST Report (2026-11)",
            "Hello,\n\nAttached is the monthly GST report.".into(),
            "FunZuno_GST_CA_Report_2026-11.xlsx",
            b"PK\x03\x04dummy-xlsx".to_vec(),
        )
        .unwrap();
        let report_raw = String::from_utf8(report_msg.formatted()).unwrap();
        let report_headers = report_raw.split("\r\n\r\n").next().unwrap_or(&report_raw);
        let report_from_line = report_headers
            .lines()
            .find(|l| l.starts_with("From:"))
            .unwrap_or("");
        let report_reply_to_line = report_headers
            .lines()
            .find(|l| l.starts_with("Reply-To:"))
            .unwrap_or("");
        assert!(
            report_from_line.contains("FunZuno POS")
                && report_from_line.contains("<funzuno.billing@gmail.com>")
                && !report_from_line.contains("FUNZUNO")
        );
        assert!(
            report_reply_to_line.contains("FunZuno POS")
                && report_reply_to_line.contains("<funzuno.billing@gmail.com>")
        );
        assert!(
            !report_headers.to_ascii_lowercase().contains("message-id:"),
            "unexpected Message-ID header in: {report_headers}"
        );
        assert!(!report_headers.to_ascii_lowercase().contains(".local"));
        assert!(!report_headers.to_ascii_lowercase().contains("localhost"));
    }
}
