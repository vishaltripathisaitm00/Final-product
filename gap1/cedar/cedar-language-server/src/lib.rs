/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

#![warn(clippy::pedantic)]
#![allow(
    clippy::missing_errors_doc,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    clippy::cast_possible_wrap,
    reason = "existing code"
)]
#![cfg_attr(not(feature = "bin"), allow(dead_code, unused_imports))]

#[cfg(feature = "bin")]
pub mod document;
mod documentation;
mod entities;
mod lsp;
mod markdown;
pub mod policy;
pub mod schema;
#[cfg(feature = "bin")]
pub mod server;
mod utils;
