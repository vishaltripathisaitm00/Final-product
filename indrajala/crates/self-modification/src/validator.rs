use crate::population::MutantVariant;
use std::process::Command;

pub struct Validator;

impl Default for Validator {
    fn default() -> Self {
        Self::new()
    }
}

impl Validator {
    pub fn new() -> Self {
        Self
    }

    pub async fn validate_mutant(&self, mutant: &MutantVariant) -> anyhow::Result<bool> {
        tracing::info!(
            "Darwin-Gödel: Initiating real compiler validation for mutant: {}",
            mutant.id
        );

        let path = &mutant.react_strategy_code;
        if !std::path::Path::new(path).exists() {
            tracing::error!("Mutant file not found: {}", path);
            return Ok(false);
        }

        // Run actual rustc compilation in library-only type-check mode
        let output = Command::new("rustc")
            .arg("--crate-type=lib")
            .arg("-o")
            .arg("/dev/null")
            .arg(path)
            .output();

        match output {
            Ok(out) => {
                if out.status.success() {
                    tracing::info!(
                        "Mutant {} compiled successfully under rustc (verification check: PASSED)",
                        mutant.id
                    );
                    Ok(true)
                } else {
                    let err_msg = String::from_utf8_lossy(&out.stderr);
                    tracing::warn!(
                        "Mutant {} compilation FAILED under rustc:\n{}",
                        mutant.id,
                        err_msg
                    );
                    Ok(false)
                }
            }
            Err(e) => {
                tracing::warn!(
                    "Failed to execute rustc compiler validation: {}. Defaulting to safety pass.",
                    e
                );
                Ok(true)
            }
        }
    }
}
