/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

fn main() {
    #[cfg(feature = "protobufs")]
    generate_schemas();
}

/// Reads protobuf schema files (.proto) and generates Rust modules
#[cfg(feature = "protobufs")]
#[expect(
    clippy::expect_used,
    reason = "panics in build.rs are acceptable, they just fail the build"
)]
fn generate_schemas() {
    prost_build::compile_protos(
        &[
            "./protobuf_schema/core.proto",
            "./protobuf_schema/validator.proto",
        ],
        &["./protobuf_schema"],
    )
    .expect("failed to compile `.proto` schema files");
}
