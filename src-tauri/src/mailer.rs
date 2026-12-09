use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use lettre::message::{header::ContentType, Attachment, Mailbox, Message, MultiPart, SinglePart};
use lettre::transport::smtp::authentication::Credentials;
use lettre::{AsyncSmtpTransport, AsyncTransport, Tokio1Executor};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use zeroize::Zeroize;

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

fn build_mailer(smtp: &SmtpConfig) -> Result<AsyncSmtpTransport<Tokio1Executor>, String> {
    let user = smtp.username.trim();
    let pass = smtp.app_password.trim();
    if user.is_empty() || !user.contains('@') {
        return Err("Enter a valid sender email address (e.g. your Gmail address).".to_string());
    }
    if pass.is_empty() {
        return Err("Enter your 16-character Gmail App Password in Park & QR Setup.".to_string());
    }
    let host = validate_smtp_host(smtp.host.as_deref())?;
    let port = smtp.port.unwrap_or(587);
    let creds = Credentials::new(user.to_string(), pass.to_string());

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
    let from_name = smtp
        .from_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("FunZuno POS");
    let raw = format!("{from_name} <{user}>");
    raw.parse()
        .or_else(|_| user.parse())
        .map_err(|_| format!("Invalid sender email address '{user}'."))
}

#[tauri::command]
pub async fn email_test_smtp(mut req: EmailTestRequest) -> Result<EmailSendResult, String> {
    let recipients = validate_recipients(&req.recipients)?;
    let from = build_from_mailbox(&req.smtp)?;
    let mailer = build_mailer(&req.smtp)?;
    req.smtp.app_password.zeroize();

    let shop = req
        .shop_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("FunZuno POS");

    let mut builder = Message::builder()
        .from(from)
        .subject(format!("{shop} — Automated GST Email Test"));
    for rcpt in &recipients {
        builder = builder.to(rcpt.clone());
    }
    let email = builder
        .header(ContentType::TEXT_PLAIN)
        .body(format!(
            "This is a test email from {shop} Desktop POS.\n\nSMTP TLS configuration is verified and ready to deliver monthly zero-PII CA GST Excel (.xlsx) reports automatically."
        ))
        .map_err(|e| format!("Could not build test email: {e}"))?;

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

    let xlsx_ct = ContentType::parse(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    .map_err(|e| format!("Content-Type error: {e}"))?;
    let attachment = Attachment::new(filename.clone()).body(bytes.clone(), xlsx_ct);
    bytes.zeroize();

    let mut builder = Message::builder()
        .from(from)
        .subject(req.subject.trim().to_string());
    for rcpt in &recipients {
        builder = builder.to(rcpt.clone());
    }

    let email = builder
        .multipart(
            MultiPart::mixed()
                .singlepart(
                    SinglePart::builder()
                        .header(ContentType::TEXT_PLAIN)
                        .body(req.body_text),
                )
                .singlepart(attachment),
        )
        .map_err(|e| format!("Could not build GST report email: {e}"))?;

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
            app_password: "".into(),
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
            app_password: "abcdefghijklmnop".into(),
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
}
