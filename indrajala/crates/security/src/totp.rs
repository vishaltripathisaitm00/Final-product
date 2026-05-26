use anyhow::Result;
use hmac::{Hmac, KeyInit, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use sha1::Sha1;
use sha2::{Sha256, Sha512};

type HmacSha1 = Hmac<Sha1>;
type HmacSha256 = Hmac<Sha256>;
type HmacSha512 = Hmac<Sha512>;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum TotpAlgorithm {
    Sha1,
    Sha256,
    Sha512,
}

#[derive(Debug, Clone)]
pub struct TotpConfig {
    pub secret: Vec<u8>,
    pub digits: u32,
    pub step: u64,
    pub algorithm: TotpAlgorithm,
    pub issuer: String,
    pub account: String,
}

impl TotpConfig {
    pub fn new(secret: Vec<u8>, issuer: &str, account: &str) -> Self {
        Self {
            secret,
            digits: 6,
            step: 30,
            algorithm: TotpAlgorithm::Sha1,
            issuer: issuer.to_string(),
            account: account.to_string(),
        }
    }

    pub fn generate_secret() -> Vec<u8> {
        let mut buf = vec![0u8; 20];
        OsRng.fill_bytes(&mut buf);
        buf
    }

    pub fn now(&self) -> Result<String> {
        let counter = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_secs()
            / self.step;
        self.hotp(counter)
    }

    pub fn at(&self, unix_ts: u64) -> Result<String> {
        self.hotp(unix_ts / self.step)
    }

    pub fn verify(&self, code: &str, window: u64) -> Result<bool> {
        let counter = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_secs()
            / self.step;
        for delta in 0..=window {
            if let Ok(expected) = self.hotp(counter + delta) {
                if constant_time_eq(expected.as_bytes(), code.as_bytes()) {
                    return Ok(true);
                }
            }
            if delta > 0 {
                if let Ok(expected) = self.hotp(counter - delta) {
                    if constant_time_eq(expected.as_bytes(), code.as_bytes()) {
                        return Ok(true);
                    }
                }
            }
        }
        Ok(false)
    }

    pub fn hotp(&self, counter: u64) -> Result<String> {
        let msg = counter.to_be_bytes();
        let hmac_bytes = match self.algorithm {
            TotpAlgorithm::Sha1 => {
                let mut mac = HmacSha1::new_from_slice(&self.secret)?;
                mac.update(&msg);
                mac.finalize().into_bytes().to_vec()
            }
            TotpAlgorithm::Sha256 => {
                let mut mac = HmacSha256::new_from_slice(&self.secret)?;
                mac.update(&msg);
                mac.finalize().into_bytes().to_vec()
            }
            TotpAlgorithm::Sha512 => {
                let mut mac = HmacSha512::new_from_slice(&self.secret)?;
                mac.update(&msg);
                mac.finalize().into_bytes().to_vec()
            }
        };
        let offset = (hmac_bytes.last().copied().unwrap_or(0) & 0x0f) as usize;
        let bytes = &hmac_bytes[offset..offset + 4];
        let code = u32::from_be_bytes([bytes[0] & 0x7f, bytes[1], bytes[2], bytes[3]]);
        let modulus = 10u32.pow(self.digits);
        Ok(format!(
            "{:0>width$}",
            code % modulus,
            width = self.digits as usize
        ))
    }

    pub fn otpauth_uri(&self) -> String {
        let secret_b32 = base32_encode(&self.secret);
        let algo = match self.algorithm {
            TotpAlgorithm::Sha1 => "SHA1",
            TotpAlgorithm::Sha256 => "SHA256",
            TotpAlgorithm::Sha512 => "SHA512",
        };
        format!(
            "otpauth://totp/{}:{}?secret={}&issuer={}&algorithm={}&digits={}&period={}",
            url_encode(&self.issuer),
            url_encode(&self.account),
            secret_b32,
            url_encode(&self.issuer),
            algo,
            self.digits,
            self.step
        )
    }
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn base32_encode(data: &[u8]) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut out = String::new();
    let mut buf = 0u32;
    let mut bits = 0u32;
    for &byte in data {
        buf = (buf << 8) | byte as u32;
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            out.push(ALPHABET[((buf >> bits) & 0x1f) as usize] as char);
        }
    }
    if bits > 0 {
        out.push(ALPHABET[((buf << (5 - bits)) & 0x1f) as usize] as char);
    }
    out
}

fn url_encode(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            ' ' => "%20".to_string(),
            ':' => "%3A".to_string(),
            '@' => "%40".to_string(),
            '+' => "%2B".to_string(),
            '/' => "%2F".to_string(),
            '?' => "%3F".to_string(),
            '&' => "%26".to_string(),
            '=' => "%3D".to_string(),
            _ => c.to_string(),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hotp_matches_rfc4226_sha1_vectors() {
        let config = TotpConfig::new(b"12345678901234567890".to_vec(), "INDRAJALA", "ops");
        let expected = [
            "755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583",
            "399871", "520489",
        ];
        for (counter, code) in expected.iter().enumerate() {
            assert_eq!(config.hotp(counter as u64).unwrap(), *code);
        }
    }

    #[test]
    fn totp_algorithms_uri_and_constant_time_checks_are_stable() {
        let mut config = TotpConfig::new(
            b"12345678901234567890123456789012".to_vec(),
            "INDRA JALA",
            "ops@example.test",
        );
        config.digits = 8;
        config.step = 60;
        config.algorithm = TotpAlgorithm::Sha256;

        let code = config.at(120).unwrap();
        assert_eq!(code.len(), 8);
        assert!(code.chars().all(|ch| ch.is_ascii_digit()));
        assert!(config.now().unwrap().chars().all(|ch| ch.is_ascii_digit()));

        let uri = config.otpauth_uri();
        assert!(uri.contains("INDRA%20JALA:ops%40example.test"));
        assert!(uri.contains("algorithm=SHA256"));
        assert!(uri.contains("digits=8"));
        assert!(uri.contains("period=60"));

        config.algorithm = TotpAlgorithm::Sha512;
        assert_eq!(config.at(120).unwrap().len(), 8);
        assert!(TotpConfig::generate_secret().len() >= 20);
        assert!(constant_time_eq(b"abcdef", b"abcdef"));
        assert!(!constant_time_eq(b"abcdef", b"abcdeg"));
        assert!(!constant_time_eq(b"abc", b"abcdef"));
        assert_eq!(base32_encode(b"foo"), "MZXW6");
        assert_eq!(
            url_encode("a b:c@d+e/f?g&h=i"),
            "a%20b%3Ac%40d%2Be%2Ff%3Fg%26h%3Di"
        );
    }
}
