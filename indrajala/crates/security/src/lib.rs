pub mod anti_debug;
pub mod crypto_token;
pub mod auth;
pub mod autonomy_policy;
pub mod compliance;
pub mod correlation;
pub mod keygen;
pub mod opa;
pub mod pki;
pub mod quantum_crypto;
pub mod rbac;
pub mod rego_policy;
pub mod risk_scorer;
pub mod safety_engine;
pub mod selfdestruct;
pub mod sso;
pub mod tee;
pub mod totp;
pub mod tpm;
pub mod vault;
pub mod policy;
pub mod approval;

pub use anti_debug::{debug_probe, DebugProbe};
pub use crypto_token::{CryptoPermissionToken, TokenBuilder, TokenClaims, TokenError, TokenKeyPair};
pub use auth::{AuthChallenge, AuthManager, SessionClaims};
pub use autonomy_policy::{CedarAuthorizer, CedarPrincipal, CedarResource};
pub use compliance::{
    evidence_artifact, ComplianceAssessment, ComplianceControl, ComplianceFramework,
    ComplianceState, ControlEvidence, EvidenceArtifact, EvidenceAutomationEngine, EvidencePack,
    EvidenceSourceKind,
};
pub use correlation::{correlate_security_events, SecurityCorrelation, SecuritySignal};
pub use keygen::MasterKey;
pub use opa::{OpaGatekeeper, OpaRequest};
pub use pki::{generate_self_signed, save_cert_bundle, CertBundle};
pub use quantum_crypto::{
    dilithium3_sign, dilithium3_verify, generate_dilithium3_keypair, generate_kyber768_keypair,
    kyber768_decapsulate, kyber768_encapsulate, DilithiumKeyPair, DilithiumSignature,
    HybridEnvelope, HybridKeyMaterial, KyberEncapsulation, KyberKeyPair, PostQuantumCryptoError,
    QuantumKeyRotationScheduler, RotatedKeyBundle, RotationPolicy,
};
pub use rbac::{AccessContext, AccessDecision, Permission, RbacEngine, Role};
pub use rego_policy::RegoPolicyEngine;
pub use risk_scorer::{RiskScoreInterval, RiskScorer};
pub use safety_engine::{SafetyEngine, AuditRecord, SignedAuditLog};
pub use selfdestruct::{
    check_integrity, compute_binary_hash, is_debugger_present, run_integrity_monitor, self_destruct,
    IpmiZeroizer, ZeroizeOutcome,
};
pub use sso::{SsoManager, SsoUser};
pub use tee::ConfidentialVm;
pub use totp::{TotpAlgorithm, TotpConfig};
pub use tpm::{HardwareAttestation, HardwareTrustState};
pub use vault::VaultStore;
pub use policy::{
    PolicyDecision, RiskLevel, Environment, AuditEntry, AuditResult,
    SafetyEngine as SafetyPolicyEngine, RedactionEngine,
};
pub use approval::{
    ApprovalRequest, ApprovalStatus, ApprovalStore, ApprovalEngine,
};

