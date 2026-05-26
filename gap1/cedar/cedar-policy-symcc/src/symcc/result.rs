/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//! This module would more typically be called `err` or similar, but we call it
//! `result` to match the Lean

use cedar_policy::EntityTypeName;
use miette::Diagnostic;
use thiserror::Error;

use super::bitvec::BitVecError;
use super::ext::ExtError;
use super::extension_types::ipaddr::IPError;

/// Errors that can occur during symbolic compilation.
/// Corresponds to `Cedar.SymCC.Result.Error` in the Lean version.
#[derive(Debug, Diagnostic, Error)]
pub enum CompileError {
    /// Failed to find an entity type.
    #[error("entity type {0} does not exist")]
    NoSuchEntityType(EntityTypeName),
    /// Failed to find an attribute.
    #[error("attribute {0} does not exist")]
    NoSuchAttribute(String),
    /// Type error when constructing a [`super::term::Term`].
    #[error("term type error")]
    TypeError,
    /// Unsupported features.
    #[error("unsupported feature in SymCC: {0}")]
    UnsupportedFeature(String),
    /// Bit-vector error.
    #[error("bit-vector error: {0}")]
    BitVecError(#[from] BitVecError),
    /// IP address error.
    #[error("IP address error: {0}")]
    IPError(#[from] IPError),
    /// Context type is not a record.
    #[error("context type is not a record")]
    NonRecordContext,
    /// Extension error.
    #[error("extension error")]
    ExtError(#[from] ExtError),
}
