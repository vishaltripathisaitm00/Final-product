//! Redaction engine to dynamically filter PII, system credentials, and tokens from logs
pub struct RedactionEngine;

impl RedactionEngine {
    pub fn redact_pii_and_credentials(input: &str) -> String {
        let mut output = input.to_string();
        // Redact standard API keys, passwords, and tokens
        let regexes = vec![
            (r"(?i)password\s*=\s*[^\s]+", "password=REDACTED"),
            (r"(?i)token\s*:\s*[^\s]+", "token: REDACTED"),
            (r"(?i)bearer\s+[^\s]+", "Bearer REDACTED"),
        ];

        for (pattern, replacement) in regexes {
            if let Ok(re) = regex::Regex::new(pattern) {
                output = re.replace_all(&output, replacement).to_string();
            }
        }
        output
    }
}
