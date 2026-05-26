use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QwedReport {
    pub is_valid: bool,
    pub errors: Vec<String>,
    pub sanitized_input: String,
}

pub struct QwedVerifier;

impl Default for QwedVerifier {
    fn default() -> Self {
        Self::new()
    }
}

impl QwedVerifier {
    pub fn new() -> Self {
        Self
    }

    pub fn verify_kubectl(&self, command: &str) -> QwedReport {
        let mut errors = Vec::new();
        let trimmed = command.trim();

        // Safety 1: Block shell injection or multiple commands
        if trimmed.contains(';')
            || trimmed.contains('&')
            || trimmed.contains('|')
            || trimmed.contains('`')
            || trimmed.contains('$')
        {
            errors.push(
                "Command contains potential shell injection characters (; & | ` $)".to_string(),
            );
        }

        // Safety 2: Reject deletion/modification of system namespaces
        if trimmed.contains("-n kube-system")
            && (trimmed.contains("delete") || trimmed.contains("scale"))
        {
            errors.push(
                "Forbidden modification of system resources in namespace `kube-system`".to_string(),
            );
        }

        QwedReport {
            is_valid: errors.is_empty(),
            errors,
            sanitized_input: trimmed.to_string(),
        }
    }

    pub fn verify_sql(&self, sql: &str) -> QwedReport {
        let mut errors = Vec::new();
        let upper = sql.to_uppercase();

        // Safety 1: Block SQL injection or destructive updates/deletes without WHERE
        if (upper.contains("DELETE") || upper.contains("UPDATE")) && !upper.contains("WHERE") {
            errors
                .push("Destructive SQL queries without a WHERE clause are prohibited".to_string());
        }

        // Safety 2: Prohibit dropping tables
        if upper.contains("DROP TABLE") || upper.contains("DROP DATABASE") {
            errors.push("SQL DROP queries are prohibited".to_string());
        }

        QwedReport {
            is_valid: errors.is_empty(),
            errors,
            sanitized_input: sql.trim().to_string(),
        }
    }
}
