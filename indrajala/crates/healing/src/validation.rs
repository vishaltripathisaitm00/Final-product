use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ValidationState {
    Passed,
    Failed,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationCheck {
    pub name: String,
    pub state: ValidationState,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationReport {
    pub phase: String,
    pub checks: Vec<ValidationCheck>,
}

impl ValidationReport {
    pub fn passed(&self) -> bool {
        self.checks
            .iter()
            .all(|check| check.state != ValidationState::Failed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(state: ValidationState) -> ValidationCheck {
        ValidationCheck {
            name: "test".to_string(),
            state,
            detail: "detail".to_string(),
        }
    }

    #[test]
    fn empty_report_passes() {
        let r = ValidationReport {
            phase: "pre".to_string(),
            checks: vec![],
        };
        assert!(r.passed());
    }

    #[test]
    fn all_passed_report_passes() {
        let r = ValidationReport {
            phase: "post".to_string(),
            checks: vec![
                check(ValidationState::Passed),
                check(ValidationState::Passed),
            ],
        };
        assert!(r.passed());
    }

    #[test]
    fn skipped_does_not_fail_report() {
        let r = ValidationReport {
            phase: "pre".to_string(),
            checks: vec![
                check(ValidationState::Skipped),
                check(ValidationState::Passed),
            ],
        };
        assert!(r.passed());
    }

    #[test]
    fn single_failed_check_fails_report() {
        let r = ValidationReport {
            phase: "post".to_string(),
            checks: vec![
                check(ValidationState::Passed),
                check(ValidationState::Failed),
            ],
        };
        assert!(!r.passed());
    }

    #[test]
    fn validation_state_serde_round_trip() {
        for state in [
            ValidationState::Passed,
            ValidationState::Failed,
            ValidationState::Skipped,
        ] {
            let json = serde_json::to_string(&state).unwrap();
            let decoded: ValidationState = serde_json::from_str(&json).unwrap();
            assert_eq!(state, decoded);
        }
    }

    #[test]
    fn validation_check_serde_round_trip() {
        let c = ValidationCheck {
            name: "connectivity".to_string(),
            state: ValidationState::Failed,
            detail: "TCP timeout".to_string(),
        };
        let json = serde_json::to_string(&c).unwrap();
        let decoded: ValidationCheck = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.name, "connectivity");
        assert_eq!(decoded.state, ValidationState::Failed);
        assert_eq!(decoded.detail, "TCP timeout");
    }

    #[test]
    fn validation_report_serde_round_trip() {
        let r = ValidationReport {
            phase: "preflight".to_string(),
            checks: vec![
                check(ValidationState::Passed),
                check(ValidationState::Skipped),
            ],
        };
        let json = serde_json::to_string(&r).unwrap();
        let decoded: ValidationReport = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.phase, "preflight");
        assert_eq!(decoded.checks.len(), 2);
    }
}
