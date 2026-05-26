// Simplified Insurance Claims Workflow Tasks
pub mod apartment_insurance_details;
pub mod car_insurance_details;
pub mod final_summary;
pub mod initial_claim_query;
pub mod insurance_type_classifier;
pub mod smart_claim_validator;

// Shared modules
pub mod types;
pub mod utils;

// Re-export task implementations
pub use apartment_insurance_details::ApartmentInsuranceDetailsTask;
pub use car_insurance_details::CarInsuranceDetailsTask;
pub use final_summary::FinalSummaryTask;
pub use initial_claim_query::InitialClaimQueryTask;
pub use insurance_type_classifier::InsuranceTypeClassifierTask;
pub use smart_claim_validator::SmartClaimValidatorTask;

// Re-export session keys
pub use types::session_keys;
