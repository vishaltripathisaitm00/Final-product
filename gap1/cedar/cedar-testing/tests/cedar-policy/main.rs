/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

#![cfg(feature = "integration-testing")]
#![allow(clippy::expect_used, clippy::panic, reason = "tests")]

mod corpus_tests;
#[cfg(feature = "decimal")]
mod decimal;
mod example_use_cases;
#[cfg(feature = "ipaddr")]
mod ip;
mod multi;
