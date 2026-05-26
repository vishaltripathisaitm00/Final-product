/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//! The integer types we use (both internally and for parsing).
//! By default this is i64, but you may change to some suitable Integer type.
//! If you do change this, some tests for over/underflow will need to change as well.

/// The integer type we use internally
pub type Integer = i64;

/// The integer type we use when parsing input
pub type InputInteger = i64;
