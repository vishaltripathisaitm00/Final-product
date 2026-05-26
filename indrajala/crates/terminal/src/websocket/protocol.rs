// crates/terminal/src/websocket/protocol.rs — INDRAJĀLA
//! WebSocket wire protocol between the browser terminal and the backend
//! bridge. All messages are JSON-serialised via serde's
//! `tag = "type", content = "data"` representation when payload is small,
//! and as a flat object when payload has multiple fields.

use serde::{Deserialize, Serialize};

/// Payload for browser-originated screenshot replies.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ScreenshotCapture {
    pub label: String,
    /// Base-64 encoded PNG (no `data:image/png;base64,` prefix).
    pub png_b64: String,
}

/// Bidirectional terminal protocol.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WsMessage {
    /// browser → server: keystrokes / paste / control sequences.
    Input { data: String },
    /// server → browser: stdout/stderr stream.
    Output { data: String },
    /// browser → server: pty resize.
    Resize { cols: u16, rows: u16 },
    /// server → browser: ask the UI to capture a screenshot of the terminal.
    CaptureScreenshot { label: String },
    /// browser → server: screenshot data (base-64 PNG).
    ScreenshotData { png_b64: String, label: String },
    /// server → browser: NĀRADA suggested next commands.
    NaradaSuggestion { commands: Vec<String> },
    /// server → browser: a dangerous command has been intercepted; approval needed.
    DangerWarning {
        level: String,
        reason: String,
        approval_id: String,
    },
    /// server → browser: NĀRADA explanation / system notice.
    Notice { source: String, message: String },
    /// either side: cleanly tear down the session.
    Close,
}
