// crates/terminal/src/lib.rs — INDRAJĀLA
//! Terminal crate: SSH transport, interactive session lifecycle, WebSocket
//! bridge, and the backup / rollback engine that gates every destructive
//! action.
//!
//! Every public entry-point is `async` and propagates [`indrajala_core::IndrajalaError`].
//! Secrets are wrapped in [`secrecy::SecretString`] and never logged.

pub mod backup;
pub mod session;
pub mod ssh;
pub mod websocket;

pub use backup::{
    rollback::{rollback_to, verify_rollback, RollbackResult, VerificationResult},
    snapshot::{
        BackupTrigger, FileEntry, FileSnapshot, PackageEntry, ServiceEntry, SnapshotMeta,
        SystemStateSnapshot,
    },
    store::{BackupStore, InMemoryBackupStore, LocalBackupStore},
};
pub use session::{
    manager::{SessionManager, SessionStatus, TerminalSession},
    recorder::{RecordingFrame, SessionRecorder, SessionRecording},
};
pub use ssh::{
    bastion::BastionChain,
    connection::{
        ConnectionTestResult, SshAuthMethod, SshConnection, SshSession, SshSessionHandle,
    },
    executor::{execute_command, CommandResult},
    store::{SshConnectionRecord, SshConnectionStore},
};
pub use websocket::{
    handler::{terminal_ws_handler, WsBridgeContext},
    protocol::{ScreenshotCapture, WsMessage},
};
