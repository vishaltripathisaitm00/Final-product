use std::process::Command;
use std::env;
use std::path::PathBuf;

fn main() {
    let git_hash = Command::new("git")
        .args(&["rev-parse", "--short", "HEAD"])
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .unwrap_or_else(|_| "unknown".to_string());

    let git_branch = Command::new("git")
        .args(&["rev-parse", "--abbrev-ref", "HEAD"])
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .unwrap_or_else(|_| "unknown".to_string());

    let build_timestamp = chrono::Local::now().to_rfc3339();

    println!("cargo:rustc-env=INDRAJALA_GIT_HASH={}", git_hash);
    println!("cargo:rustc-env=INDRAJALA_GIT_BRANCH={}", git_branch);
    println!("cargo:rustc-env=INDRAJALA_BUILD_TIMESTAMP={}", build_timestamp);
    println!("cargo:rustc-env=INDRAJALA_VERSION={}", env!("CARGO_PKG_VERSION"));

    println!("cargo:rerun-if-changed=.git/HEAD");
    println!("cargo:rerun-if-changed=Cargo.toml");
    println!("cargo:rerun-if-changed=ui/aether/src");
    println!("cargo:rerun-if-changed=ui/aether-server/src");
}
