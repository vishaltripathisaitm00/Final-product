/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

fn main() {
    generate_parsers();
}

/// Reads parser grammar files (.lalrpop) and generates Rust modules
#[expect(
    clippy::expect_used,
    reason = "panics in build.rs are acceptable, they just fail the build"
)]
fn generate_parsers() {
    lalrpop::Configuration::new()
        .process_dir("src/parser/")
        .expect("failed to run lalrpop");

    lalrpop::Configuration::new()
        .process_dir("src/validator/cedar_schema/")
        .expect("failed to run lalrpop");
}
