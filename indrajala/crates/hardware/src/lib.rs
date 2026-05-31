use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::env;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum HardwareKind {
    Tpm20,
    YubiKey,
    Bci,
    EyeTracking,
    Holographic,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum HardwareStatus {
    Ready,
    Detected,
    Missing,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HardwareDevice {
    pub kind: HardwareKind,
    pub status: HardwareStatus,
    pub name: String,
    pub fingerprint: Option<String>,
    pub transport: Option<String>,
    pub driver: Option<String>,
    pub detail: String,
    pub checked_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareInventory {
    pub checked_at: DateTime<Utc>,
    pub devices: Vec<HardwareDevice>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GazeSample {
    pub timestamp: DateTime<Utc>,
    pub x: f32,
    pub y: f32,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BciSample {
    pub timestamp: DateTime<Utc>,
    pub channel: String,
    pub microvolts: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HolographicRuntime {
    pub name: String,
    pub runtime_path: Option<String>,
    pub supports_openxr: bool,
}

#[derive(Debug, Clone, Default)]
pub struct HardwareIntegrationManager;

impl HardwareIntegrationManager {
    pub fn probe_all(&self) -> HardwareInventory {
        HardwareInventory {
            checked_at: Utc::now(),
            devices: vec![
                probe_tpm20(),
                probe_yubikey(),
                probe_bci_device(),
                probe_eye_tracker(),
                probe_holographic_runtime(),
            ],
        }
    }

    pub fn capture_gaze_sample(&self, raw: &str) -> Option<GazeSample> {
        parse_gaze_sample(raw)
    }

    pub fn capture_bci_samples(&self, raw: &str) -> Vec<BciSample> {
        parse_bci_samples(raw)
    }
}

pub fn probe_tpm20() -> HardwareDevice {
    let command = run_command("tpm2_getcap", &["properties-fixed"]);
    let tpm_device = ["/dev/tpmrm0", "/dev/tpm0"]
        .iter()
        .find(|path| Path::new(path).exists())
        .map(|path| (*path).to_string());

    match (command, tpm_device) {
        (Ok(output), device) if output.to_ascii_lowercase().contains("tpm2") => hardware_device(
            HardwareKind::Tpm20,
            HardwareStatus::Ready,
            "TPM 2.0",
            Some(fingerprint(&output)),
            device,
            Some("tpm2-tools".to_string()),
            first_non_empty_line(&output).unwrap_or("TPM 2.0 capability data returned"),
        ),
        (Ok(output), Some(device)) => hardware_device(
            HardwareKind::Tpm20,
            HardwareStatus::Detected,
            "TPM 2.0",
            Some(fingerprint(&output)),
            Some(device),
            Some("kernel".to_string()),
            "TPM device exists; install tpm2-tools for full attestation",
        ),
        (Err(_), Some(device)) => hardware_device(
            HardwareKind::Tpm20,
            HardwareStatus::Detected,
            "TPM 2.0",
            None,
            Some(device),
            Some("kernel".to_string()),
            "TPM device exists; tpm2_getcap was not available",
        ),
        (Ok(output), None) => hardware_device(
            HardwareKind::Tpm20,
            HardwareStatus::Detected,
            "TPM 2.0",
            Some(fingerprint(&output)),
            None,
            Some("tpm2-tools".to_string()),
            first_non_empty_line(&output).unwrap_or("TPM capability data returned"),
        ),
        (Err(error), None) => hardware_device(
            HardwareKind::Tpm20,
            HardwareStatus::Missing,
            "TPM 2.0",
            None,
            None,
            None,
            error.as_str(),
        ),
    }
}

pub fn probe_yubikey() -> HardwareDevice {
    if let Ok(output) = run_command("ykman", &["info"]) {
        return hardware_device(
            HardwareKind::YubiKey,
            HardwareStatus::Ready,
            parse_yubikey_name(&output).unwrap_or_else(|| "YubiKey".to_string()),
            parse_yubikey_serial(&output),
            Some("usb/nfc".to_string()),
            Some("ykman".to_string()),
            first_non_empty_line(&output).unwrap_or("YubiKey returned device information"),
        );
    }

    if let Ok(output) = run_command("ykman", &["list", "--serials"]) {
        let serial = first_non_empty_line(&output).map(ToOwned::to_owned);
        return hardware_device(
            HardwareKind::YubiKey,
            HardwareStatus::Ready,
            "YubiKey",
            serial,
            Some("usb/nfc".to_string()),
            Some("ykman".to_string()),
            "YubiKey serial list returned",
        );
    }

    hardware_device(
        HardwareKind::YubiKey,
        HardwareStatus::Missing,
        "YubiKey",
        None,
        Some("usb/nfc".to_string()),
        None,
        "ykman was not available or no YubiKey was detected",
    )
}

pub fn probe_bci_device() -> HardwareDevice {
    if let Ok(output) = run_command("brainflow-cli", &["--version"]) {
        return hardware_device(
            HardwareKind::Bci,
            HardwareStatus::Ready,
            "BrainFlow BCI",
            Some(fingerprint(&output)),
            Some("serial/bluetooth/wifi".to_string()),
            Some("brainflow-cli".to_string()),
            first_non_empty_line(&output).unwrap_or("BrainFlow CLI is available"),
        );
    }

    let ports = serial_candidates();
    if ports.is_empty() {
        hardware_device(
            HardwareKind::Bci,
            HardwareStatus::Missing,
            "BCI Device",
            None,
            Some("serial/bluetooth/wifi".to_string()),
            None,
            "No BrainFlow CLI or likely serial BCI device was detected",
        )
    } else {
        hardware_device(
            HardwareKind::Bci,
            HardwareStatus::Detected,
            "BCI Device",
            Some(fingerprint(&ports.join(","))),
            Some(ports.join(",")),
            Some("serial".to_string()),
            "Likely BCI serial transport detected; configure BrainFlow board metadata",
        )
    }
}

pub fn probe_eye_tracker() -> HardwareDevice {
    if let Ok(output) = run_command("tobii_research", &["--version"]) {
        return hardware_device(
            HardwareKind::EyeTracking,
            HardwareStatus::Ready,
            "Tobii Eye Tracker",
            Some(fingerprint(&output)),
            Some("usb".to_string()),
            Some("tobii_research".to_string()),
            first_non_empty_line(&output).unwrap_or("Tobii runtime is available"),
        );
    }

    match run_command("lsusb", &[]) {
        Ok(output) if output.to_ascii_lowercase().contains("tobii") => hardware_device(
            HardwareKind::EyeTracking,
            HardwareStatus::Detected,
            "Tobii Eye Tracker",
            Some(fingerprint(&output)),
            Some("usb".to_string()),
            Some("lsusb".to_string()),
            "Tobii USB device detected; install SDK runtime for gaze streaming",
        ),
        Ok(output) if output.to_ascii_lowercase().contains("pupil") => hardware_device(
            HardwareKind::EyeTracking,
            HardwareStatus::Detected,
            "Pupil Labs Eye Tracker",
            Some(fingerprint(&output)),
            Some("usb".to_string()),
            Some("lsusb".to_string()),
            "Pupil Labs USB device detected; configure capture bridge",
        ),
        _ => hardware_device(
            HardwareKind::EyeTracking,
            HardwareStatus::Missing,
            "Eye Tracker",
            None,
            Some("usb/camera".to_string()),
            None,
            "No Tobii or Pupil Labs runtime/device was detected",
        ),
    }
}

pub fn probe_holographic_runtime() -> HardwareDevice {
    if let Some(runtime) = openxr_runtime() {
        return hardware_device(
            HardwareKind::Holographic,
            HardwareStatus::Ready,
            runtime.name,
            runtime.runtime_path.clone().map(|path| fingerprint(&path)),
            runtime.runtime_path,
            Some("OpenXR".to_string()),
            "OpenXR runtime is configured",
        );
    }

    if let Ok(output) = run_command("LookingGlassBridge", &["--version"]) {
        return hardware_device(
            HardwareKind::Holographic,
            HardwareStatus::Ready,
            "Looking Glass",
            Some(fingerprint(&output)),
            Some("usb/display".to_string()),
            Some("LookingGlassBridge".to_string()),
            first_non_empty_line(&output).unwrap_or("Looking Glass Bridge is available"),
        );
    }

    hardware_device(
        HardwareKind::Holographic,
        HardwareStatus::Missing,
        "Holographic Runtime",
        None,
        Some("openxr/display".to_string()),
        None,
        "No OpenXR runtime or holographic bridge was detected",
    )
}

pub fn parse_gaze_sample(raw: &str) -> Option<GazeSample> {
    let values = raw
        .split(|ch: char| ch == ',' || ch == ';' || ch.is_whitespace())
        .filter(|part| !part.is_empty())
        .filter_map(|part| part.parse::<f32>().ok())
        .collect::<Vec<_>>();
    if values.len() < 2 {
        return None;
    }
    Some(GazeSample {
        timestamp: Utc::now(),
        x: values[0].clamp(0.0, 1.0),
        y: values[1].clamp(0.0, 1.0),
        confidence: values.get(2).copied().unwrap_or(1.0).clamp(0.0, 1.0),
    })
}

pub fn parse_bci_samples(raw: &str) -> Vec<BciSample> {
    raw.lines()
        .filter_map(|line| {
            let mut parts = line
                .split(|ch: char| ch == ',' || ch == ';' || ch.is_whitespace())
                .filter(|part| !part.is_empty());
            let channel = parts.next()?.to_string();
            let microvolts = parts.next()?.parse::<f32>().ok()?;
            Some(BciSample {
                timestamp: Utc::now(),
                channel,
                microvolts,
            })
        })
        .collect()
}

pub fn openxr_runtime() -> Option<HolographicRuntime> {
    let env_path = env::var("XR_RUNTIME_JSON")
        .ok()
        .filter(|path| !path.is_empty());
    if let Some(path) = env_path {
        return Some(HolographicRuntime {
            name: "OpenXR".to_string(),
            runtime_path: Some(path),
            supports_openxr: true,
        });
    }

    let candidates = [
        "/usr/share/openxr/1/openxr_monado.json",
        "/usr/share/openxr/1/openxr_steamvr.json",
        "/usr/local/share/openxr/1/openxr_monado.json",
    ];
    candidates
        .iter()
        .find(|path| Path::new(path).exists())
        .map(|path| HolographicRuntime {
            name: "OpenXR".to_string(),
            runtime_path: Some((*path).to_string()),
            supports_openxr: true,
        })
}

fn hardware_device(
    kind: HardwareKind,
    status: HardwareStatus,
    name: impl Into<String>,
    fingerprint: Option<String>,
    transport: Option<String>,
    driver: Option<String>,
    detail: impl Into<String>,
) -> HardwareDevice {
    HardwareDevice {
        kind,
        status,
        name: name.into(),
        fingerprint,
        transport,
        driver,
        detail: detail.into(),
        checked_at: Utc::now(),
    }
}

fn run_command(command: &str, args: &[&str]) -> Result<String, String> {
    if find_executable(command).is_none() {
        return Err(format!("{command} is not installed"));
    }
    let output = Command::new(command)
        .args(args)
        .output()
        .map_err(|err| err.to_string())?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            format!("{command} exited with {}", output.status)
        } else {
            stderr
        })
    }
}

fn find_executable(command: &str) -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    env::split_paths(&path)
        .map(|dir| dir.join(command))
        .find(|path| path.is_file())
}

fn first_non_empty_line(value: &str) -> Option<&str> {
    value.lines().map(str::trim).find(|line| !line.is_empty())
}

fn fingerprint(value: &str) -> String {
    blake3::hash(value.as_bytes()).to_hex().to_string()
}

fn parse_yubikey_name(output: &str) -> Option<String> {
    output
        .lines()
        .map(str::trim)
        .find_map(|line| line.strip_prefix("Device type:").map(str::trim))
        .map(ToOwned::to_owned)
}

fn parse_yubikey_serial(output: &str) -> Option<String> {
    output
        .lines()
        .map(str::trim)
        .find_map(|line| {
            line.strip_prefix("Serial number:")
                .or_else(|| line.strip_prefix("Serial:"))
                .map(str::trim)
        })
        .filter(|serial| !serial.is_empty())
        .map(ToOwned::to_owned)
}

fn serial_candidates() -> Vec<String> {
    [
        "/dev/ttyUSB0",
        "/dev/ttyUSB1",
        "/dev/ttyACM0",
        "/dev/rfcomm0",
    ]
    .iter()
    .filter(|path| Path::new(path).exists())
    .map(|path| (*path).to_string())
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_gaze_sample() {
        let sample = parse_gaze_sample("0.25,0.75,0.9").unwrap();
        assert_eq!(sample.x, 0.25);
        assert_eq!(sample.y, 0.75);
        assert_eq!(sample.confidence, 0.9);
    }

    #[test]
    fn parses_bci_samples() {
        let samples = parse_bci_samples("Fp1 12.5\nFp2 -3.25");
        assert_eq!(samples.len(), 2);
        assert_eq!(samples[0].channel, "Fp1");
    }

    #[test]
    fn gaze_values_are_clamped_to_unit_range() {
        let sample = parse_gaze_sample("2.5,-1.0,0.5").unwrap();
        assert_eq!(sample.x, 1.0);
        assert_eq!(sample.y, 0.0);
        assert_eq!(sample.confidence, 0.5);
    }

    #[test]
    fn gaze_with_one_value_returns_none() {
        assert!(parse_gaze_sample("0.5").is_none());
    }

    #[test]
    fn gaze_with_non_numeric_returns_none() {
        assert!(parse_gaze_sample("abc,def").is_none());
    }

    #[test]
    fn gaze_defaults_confidence_to_one() {
        let sample = parse_gaze_sample("0.1,0.2").unwrap();
        assert_eq!(sample.confidence, 1.0);
    }

    #[test]
    fn bci_ignores_malformed_lines() {
        let samples = parse_bci_samples("Fp1 10.0\nbad\nFp2 -5.5");
        assert_eq!(samples.len(), 2);
        assert_eq!(samples[1].channel, "Fp2");
        assert!((samples[1].microvolts - (-5.5)).abs() < 1e-4);
    }

    #[test]
    fn bci_returns_empty_for_blank_input() {
        assert!(parse_bci_samples("").is_empty());
    }

    #[test]
    fn parse_yubikey_serial_extracts_value() {
        let output = "Device type: YubiKey 5 NFC\nSerial number: 12345678\n";
        assert_eq!(
            parse_yubikey_serial(output),
            Some("12345678".to_string())
        );
    }

    #[test]
    fn parse_yubikey_name_extracts_device_type() {
        let output = "Device type: YubiKey 5C Nano\nSerial number: 99\n";
        assert_eq!(
            parse_yubikey_name(output),
            Some("YubiKey 5C Nano".to_string())
        );
    }

    #[test]
    fn probe_all_returns_five_device_entries() {
        let manager = HardwareIntegrationManager::default();
        let inventory = manager.probe_all();
        assert_eq!(inventory.devices.len(), 5);
    }

    #[test]
    fn openxr_runtime_reads_env_variable() {
        std::env::set_var("XR_RUNTIME_JSON", "/tmp/fake-runtime.json");
        let runtime = openxr_runtime().unwrap();
        assert!(runtime.supports_openxr);
        assert_eq!(runtime.runtime_path.unwrap(), "/tmp/fake-runtime.json");
        std::env::remove_var("XR_RUNTIME_JSON");
    }
}
