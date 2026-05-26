use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum HardwareTrustState {
    Verified,
    Missing,
    Mismatch,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HardwareAttestation {
    pub device: String,
    pub state: HardwareTrustState,
    pub checked_at: DateTime<Utc>,
    pub fingerprint: Option<String>,
}

impl HardwareAttestation {
    pub fn software_only() -> Self {
        Self {
            device: "software".to_string(),
            state: HardwareTrustState::Missing,
            checked_at: Utc::now(),
            fingerprint: None,
        }
    }

    pub fn verify_expected(
        device: impl Into<String>,
        expected: &str,
        observed: Option<&str>,
    ) -> Self {
        let state = match observed {
            Some(value) if value == expected => HardwareTrustState::Verified,
            Some(_) => HardwareTrustState::Mismatch,
            None => HardwareTrustState::Missing,
        };
        Self {
            device: device.into(),
            state,
            checked_at: Utc::now(),
            fingerprint: observed.map(ToOwned::to_owned),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn software_only_attestation_is_missing_without_fingerprint() {
        let attestation = HardwareAttestation::software_only();
        assert_eq!(attestation.device, "software");
        assert_eq!(attestation.state, HardwareTrustState::Missing);
        assert!(attestation.fingerprint.is_none());
        assert!(attestation.checked_at <= Utc::now());
    }

    #[test]
    fn expected_fingerprint_verification_covers_all_states() {
        let verified = HardwareAttestation::verify_expected("tpm0", "abc", Some("abc"));
        assert_eq!(verified.state, HardwareTrustState::Verified);
        assert_eq!(verified.fingerprint.as_deref(), Some("abc"));

        let mismatch = HardwareAttestation::verify_expected("tpm0", "abc", Some("def"));
        assert_eq!(mismatch.state, HardwareTrustState::Mismatch);
        assert_eq!(mismatch.fingerprint.as_deref(), Some("def"));

        let missing = HardwareAttestation::verify_expected("tpm0", "abc", None);
        assert_eq!(missing.state, HardwareTrustState::Missing);
        assert!(missing.fingerprint.is_none());
    }
}
