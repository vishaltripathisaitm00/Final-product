// crates/security/src/safety_engine.rs — INDRAJĀLA Safety Engine
use crate::quantum_crypto::{dilithium3_sign, DilithiumSignature};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditRecord {
    pub tool_name: String,
    pub status: String,
    pub duration_ms: u64,
    pub risk_level: String,
    pub approval_metadata: serde_json::Value,
    pub timestamp: DateTime<Utc>,
    pub exit_code: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedAuditLog {
    pub record: AuditRecord,
    pub signature: DilithiumSignature,
}

#[derive(Debug, Clone, Default)]
pub struct SafetyEngine;

impl SafetyEngine {
    pub fn new() -> Self {
        Self
    }

    /// Forbidden command blocker: blocks mutating commands with delete/remove/destroy in prod
    pub fn check_forbidden_command(
        &self,
        environment: &str,
        command: &str,
        approved: bool,
    ) -> Result<(), String> {
        let env_lower = environment.to_ascii_lowercase();
        let cmd_lower = command.to_ascii_lowercase();
        if (env_lower.contains("prod") || env_lower == "production") && !approved {
            for term in &["delete", "remove", "destroy", "purge", "terminate"] {
                if cmd_lower.contains(term) {
                    return Err(format!(
                        "Forbidden command blocked: destructive term `{}` detected in production without human approval.",
                        term
                    ));
                }
            }
        }
        Ok(())
    }

    /// Policy checker: integrates with RBAC / autonomy level gates
    pub fn check_policy(
        &self,
        tool_name: &str,
        risk: &str,
        autonomy_level: u32,
        blast_radius: f64,
    ) -> Result<(), String> {
        // High blast radius (>= 15.0%) or high risk on low autonomy level (< 4) requires blocking
        if blast_radius >= 15.0 && autonomy_level < 5 {
            return Err(format!(
                "Policy Violation: blast radius {:.2}% exceeds safety limits for current autonomy level {}.",
                blast_radius, autonomy_level
            ));
        }
        if (risk.eq_ignore_ascii_case("destructive") || tool_name.contains("delete")) && autonomy_level < 4 {
            return Err(format!(
                "Policy Violation: destructive tool `{}` requires autonomy level >= 4 (current: {}).",
                tool_name, autonomy_level
            ));
        }
        Ok(())
    }

    /// Redaction engine: filters credentials, tokens, passwords from tool output
    pub fn redact_secrets(&self, text: &str) -> String {
        let mut text_str = text.to_string();

        // 1. Redact Notion keys (ntn_...)
        text_str = self.redact_prefixed_token(&text_str, "ntn_", 24, "[REDACTED_NOTION_KEY]");

        // 2. Redact GitHub tokens (ghp_, gho_, ghu_, ghs_, ghr_)
        for prefix in &["ghp_", "gho_", "ghu_", "ghs_", "ghr_"] {
            text_str = self.redact_prefixed_token(&text_str, prefix, 24, "[REDACTED_GITHUB_TOKEN]");
        }

        // 3. Redact OpenAI keys (sk-...)
        text_str = self.redact_prefixed_token(&text_str, "sk-", 23, "[REDACTED_OPENAI_KEY]");

        // 4. Redact OpenRouter keys (sk-or-v1-)
        text_str = self.redact_prefixed_token(&text_str, "sk-or-v1-", 32, "[REDACTED_OPENROUTER_KEY]");

        // 5. Redact JWTs (eyJ...)
        text_str = self.redact_prefixed_token(&text_str, "eyJ", 45, "[REDACTED_JWT]");

        // 6. Redact generic assignment patterns like token = ..., key = ..., password = ...
        text_str = self.redact_generic_assignments(&text_str);

        text_str
    }

    fn redact_prefixed_token(&self, text: &str, prefix: &str, min_len: usize, replacement: &str) -> String {
        let lower = text.to_ascii_lowercase();
        let mut ranges = Vec::new();
        let mut search_from = 0;
        
        while let Some(rel) = lower[search_from..].find(prefix) {
            let start = search_from + rel;
            let before = text[..start].chars().next_back();
            if !self.is_boundary(before) {
                search_from = start + prefix.len();
                continue;
            }
            let end = self.token_end(text, start);
            let after = text[end..].chars().next();
            if end - start >= min_len && self.is_boundary(after) {
                ranges.push((start, end));
            }
            search_from = end.max(start + prefix.len());
        }
        
        self.replace_ranges(text, &ranges, replacement)
    }

    fn redact_generic_assignments(&self, text: &str) -> String {
        let bytes = text.as_bytes();
        let mut ranges = Vec::new();
        let mut i = 0;
        
        while i < bytes.len() {
            if !bytes[i].is_ascii_alphabetic() {
                i += 1;
                continue;
            }
            let name_start = i;
            while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || bytes[i] == b'_' || bytes[i] == b'-') {
                i += 1;
            }
            let name = &text[name_start..i];
            let normalized_name = name.to_ascii_uppercase().replace('-', "_");
            if !(normalized_name.contains("KEY")
                || normalized_name.contains("TOKEN")
                || normalized_name.contains("SECRET")
                || normalized_name.contains("PASSWORD")
                || normalized_name.contains("PASSWD"))
            {
                continue;
            }
            let mut j = i;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j >= bytes.len() || !(bytes[j] == b'=' || bytes[j] == b':') {
                continue;
            }
            j += 1;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            let value_start = j;
            while j < bytes.len() && !self.is_secret_value_delimiter(bytes[j] as char) {
                j += 1;
            }
            if j > value_start {
                ranges.push((value_start, j));
            }
            i = j;
        }
        
        self.replace_ranges(text, &ranges, "[REDACTED_SECRET_VALUE]")
    }

    fn is_boundary(&self, c: Option<char>) -> bool {
        c.map(|ch| !(ch.is_ascii_alphanumeric() || ch == '_' || ch == '-'))
            .unwrap_or(true)
    }

    fn is_secret_value_delimiter(&self, ch: char) -> bool {
        ch.is_whitespace() || matches!(ch, ',' | ';')
    }

    fn token_end(&self, text: &str, start: usize) -> usize {
        let mut end = start;
        for (offset, ch) in text[start..].char_indices() {
            if self.is_secret_value_delimiter(ch) {
                break;
            }
            end = start + offset + ch.len_utf8();
        }
        end
    }

    fn replace_ranges(&self, text: &str, ranges: &[(usize, usize)], replacement: &str) -> String {
        if ranges.is_empty() {
            return text.to_string();
        }
        let mut merged = ranges.to_vec();
        merged.sort_by_key(|item| item.0);
        let mut out = String::with_capacity(text.len());
        let mut cursor = 0;
        for (start, end) in merged {
            if start < cursor || start > text.len() || end > text.len() || start > end {
                continue;
            }
            out.push_str(&text[cursor..start]);
            out.push_str(replacement);
            cursor = end;
        }
        out.push_str(&text[cursor..]);
        out
    }

    /// Audit logger: logs every attempt with status, duration, risk, and approval metadata signed with Dilithium keys
    pub fn log_and_sign_execution(
        &self,
        record: AuditRecord,
        secret_key_b64: &str,
    ) -> Result<SignedAuditLog, String> {
        let serialized = serde_json::to_string(&record)
            .map_err(|e| format!("Serialization error: {}", e))?;
        
        let signature = dilithium3_sign(serialized.as_bytes(), secret_key_b64)
            .map_err(|e| format!("Quantum signature error: {:?}", e))?;
        
        Ok(SignedAuditLog {
            record,
            signature,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::quantum_crypto::{generate_dilithium3_keypair, dilithium3_verify};

    #[test]
    fn test_forbidden_command_block_prod() {
        let engine = SafetyEngine::new();
        assert!(engine.check_forbidden_command("production", "kubectl delete pods", false).is_err());
        assert!(engine.check_forbidden_command("prod-billing", "kubectl remove pod api", false).is_err());
        assert!(engine.check_forbidden_command("production", "kubectl get pods", false).is_ok());
        assert!(engine.check_forbidden_command("dev", "kubectl delete pods", false).is_ok());
        assert!(engine.check_forbidden_command("production", "kubectl delete pods", true).is_ok());
    }

    #[test]
    fn test_policy_checker() {
        let engine = SafetyEngine::new();
        assert!(engine.check_policy("kubectl_delete", "destructive", 3, 5.0).is_err());
        assert!(engine.check_policy("kubectl_get", "read-only", 3, 20.0).is_err()); // blast radius >= 15% with low autonomy
        assert!(engine.check_policy("kubectl_delete", "destructive", 4, 5.0).is_ok());
    }

    #[test]
    fn test_redact_secrets() {
        let engine = SafetyEngine::new();
        let source = "notion: ntn_123456789012345678901234, token = secretpass";
        let redacted = engine.redact_secrets(source);
        assert!(redacted.contains("[REDACTED_NOTION_KEY]"));
        assert!(redacted.contains("[REDACTED_SECRET_VALUE]"));
    }

    #[test]
    fn test_log_and_sign_execution() {
        let engine = SafetyEngine::new();
        let keypair = generate_dilithium3_keypair();
        let record = AuditRecord {
            tool_name: "kubectl_get_pods".to_string(),
            status: "success".to_string(),
            duration_ms: 120,
            risk_level: "low".to_string(),
            approval_metadata: serde_json::json!({}),
            timestamp: Utc::now(),
            exit_code: Some(0),
        };
        let signed = engine.log_and_sign_execution(record, &keypair.secret_key).unwrap();
        
        let serialized = serde_json::to_string(&signed.record).unwrap();
        assert!(dilithium3_verify(
            serialized.as_bytes(),
            &signed.signature.signature,
            &keypair.public_key
        ).is_ok());
    }
}
