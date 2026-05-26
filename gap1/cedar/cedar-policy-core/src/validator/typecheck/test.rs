/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

#![cfg(test)]
#![expect(
    clippy::panic,
    clippy::indexing_slicing,
    clippy::cognitive_complexity,
    reason = "unit tests"
)]

pub(crate) mod test_utils;

mod expr;
mod extensions;
mod namespace;
mod optional_attributes;
#[cfg(feature = "partial-validate")]
mod partial;
mod policy;
mod strict;
mod tags;
mod type_annotation;
mod unspecified_entity;
