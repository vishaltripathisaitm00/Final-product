// crates/terminal/src/backup/checksum.rs — INDRAJĀLA
//! SHA-256 helpers for file content and small byte slices.

use sha2::{Digest, Sha256};

#[inline]
pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    hex::encode(digest)
}

/// Stream-friendly checksum builder for callers that want to accumulate
/// content over multiple chunks (O(n) total, O(1) state).
pub struct Sha256Stream {
    hasher: Sha256,
}

impl Sha256Stream {
    pub fn new() -> Self {
        Self {
            hasher: Sha256::new(),
        }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        self.hasher.update(chunk);
    }

    pub fn finalize_hex(self) -> String {
        hex::encode(self.hasher.finalize())
    }
}

impl Default for Sha256Stream {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streaming_hash_matches_single_slice_hash() {
        let mut stream = Sha256Stream::new();
        stream.update(b"indra");
        stream.update(b"jala");
        assert_eq!(stream.finalize_hex(), sha256_hex(b"indrajala"));
    }

    #[test]
    fn sha256_empty_vector_is_stable() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }
}
