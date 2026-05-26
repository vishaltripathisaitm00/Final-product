// crates/terminal/src/websocket/handler.rs — INDRAJĀLA
//! Browser ↔ SSH WebSocket bridge.
//!
//! Each connection opens a single SSH `channel_open_session` and requests a
//! PTY. Three async tasks run concurrently:
//!   * `pump_ws_to_ssh` — receives `WsMessage::Input` / `Resize` / `Close`
//!     from the browser and forwards to the channel.
//!   * `pump_ssh_to_ws` — drains `ChannelMsg::Data` / `ExtendedData` from the
//!     channel and sends `WsMessage::Output` to the browser; every chunk is
//!     also fed to the session recorder and (optionally) to a danger scanner
//!     callback.
//!   * `ws_recv` — listens for browser-side close/error to trigger teardown.
//!
//! Cancellation is cooperative: any branch failing aborts the other tasks via
//! `tokio::select!`.

use std::sync::Arc;

use axum::extract::ws::{Message, WebSocket};
use futures::{SinkExt, StreamExt};
use indrajala_core::IndrajalaError;
use russh::ChannelMsg;
use tokio::sync::Mutex;

use super::protocol::WsMessage;
use crate::session::manager::{SessionManager, SessionStatus, TerminalSession};
use crate::session::recorder::FrameDirection;

type DangerScanner = Arc<dyn Fn(uuid::Uuid, &[u8]) -> Option<String> + Send + Sync>;

/// Context that the Axum route assembles before upgrading the connection.
pub struct WsBridgeContext {
    pub session: Arc<TerminalSession>,
    pub manager: Arc<SessionManager>,
    /// Optional callback to scan output for dangerous patterns. Receives
    /// `(session_id, chunk)`; returning `Some(reason)` triggers a
    /// `DangerWarning` frame to the browser.
    pub danger_scanner: Option<DangerScanner>,
}

/// Drive the bridge to completion.
pub async fn terminal_ws_handler(socket: WebSocket, ctx: WsBridgeContext) {
    if let Err(e) = run_bridge(socket, ctx).await {
        tracing::warn!("terminal ws bridge error: {e}");
    }
}

async fn run_bridge(socket: WebSocket, ctx: WsBridgeContext) -> Result<(), IndrajalaError> {
    let (ws_tx, ws_rx) = socket.split();
    let ws_tx = Arc::new(Mutex::new(ws_tx));
    let ws_rx = Arc::new(Mutex::new(ws_rx));

    // Open SSH channel + request PTY.
    let handle = ctx.session.ssh.handle();
    let guard = handle.lock().await;
    let channel = guard
        .channel_open_session()
        .await
        .map_err(|e| IndrajalaError::Ssh {
            node: ctx.session.node_id.clone(),
            detail: format!("open session: {e}"),
        })?;
    channel
        .request_pty(true, "xterm-256color", 80, 24, 0, 0, &[])
        .await
        .map_err(|e| IndrajalaError::Ssh {
            node: ctx.session.node_id.clone(),
            detail: format!("request pty: {e}"),
        })?;
    channel
        .request_shell(true)
        .await
        .map_err(|e| IndrajalaError::Ssh {
            node: ctx.session.node_id.clone(),
            detail: format!("request shell: {e}"),
        })?;
    drop(guard); // release handle lock while we run the channel loop

    let channel = Arc::new(Mutex::new(channel));
    let session = ctx.session.clone();
    let scanner = ctx.danger_scanner.clone();

    // ssh → ws
    let to_ws = {
        let channel = channel.clone();
        let ws_tx = ws_tx.clone();
        let session = session.clone();
        async move {
            loop {
                let msg_opt = {
                    let mut chan = channel.lock().await;
                    chan.wait().await
                };
                let Some(msg) = msg_opt else {
                    break;
                };
                match msg {
                    ChannelMsg::Data { data } => {
                        let _ = session
                            .recorder
                            .push(FrameDirection::Output, data.to_vec())
                            .await;
                        if let Some(scan) = scanner.as_ref() {
                            if let Some(reason) = (scan)(session.id, &data) {
                                let warn = WsMessage::DangerWarning {
                                    level: "high".into(),
                                    reason,
                                    approval_id: String::new(),
                                };
                                send_json(&ws_tx, &warn).await.ok();
                            }
                        }
                        let payload = WsMessage::Output {
                            data: String::from_utf8_lossy(&data).into_owned(),
                        };
                        if send_json(&ws_tx, &payload).await.is_err() {
                            break;
                        }
                    }
                    ChannelMsg::ExtendedData { data, .. } => {
                        let _ = session
                            .recorder
                            .push(FrameDirection::Error, data.to_vec())
                            .await;
                        let payload = WsMessage::Output {
                            data: String::from_utf8_lossy(&data).into_owned(),
                        };
                        if send_json(&ws_tx, &payload).await.is_err() {
                            break;
                        }
                    }
                    ChannelMsg::ExitStatus { exit_status } => {
                        let n = WsMessage::Notice {
                            source: "ssh".into(),
                            message: format!("remote exited with status {exit_status}"),
                        };
                        let _ = send_json(&ws_tx, &n).await;
                    }
                    ChannelMsg::Eof | ChannelMsg::Close => break,
                    _ => {}
                }
            }
            Ok::<(), IndrajalaError>(())
        }
    };

    // ws → ssh
    let to_ssh = {
        let channel = channel.clone();
        let session = session.clone();
        let ws_rx = ws_rx.clone();
        async move {
            let mut rx = ws_rx.lock().await;
            while let Some(frame) = rx.next().await {
                let frame = frame.map_err(|e| IndrajalaError::Http(e.to_string()))?;
                match frame {
                    Message::Text(t) => {
                        let parsed: Result<WsMessage, _> = serde_json::from_str(&t);
                        match parsed {
                            Ok(WsMessage::Input { data }) => {
                                let _ = session
                                    .recorder
                                    .push(FrameDirection::Input, data.clone().into_bytes())
                                    .await;
                                let chan = channel.lock().await;
                                if chan.data(data.as_bytes()).await.is_err() {
                                    break;
                                }
                            }
                            Ok(WsMessage::Resize { cols, rows }) => {
                                let chan = channel.lock().await;
                                let _ = chan.window_change(cols as u32, rows as u32, 0, 0).await;
                            }
                            Ok(WsMessage::Close) => break,
                            Ok(WsMessage::ScreenshotData { .. }) => {
                                // forwarded out-of-band; no SSH action
                            }
                            Ok(_) => {}
                            Err(_) => {}
                        }
                    }
                    Message::Binary(b) => {
                        let _ = session
                            .recorder
                            .push(FrameDirection::Input, b.to_vec())
                            .await;
                        let chan = channel.lock().await;
                        if chan.data(b.as_ref()).await.is_err() {
                            break;
                        }
                    }
                    Message::Close(_) => break,
                    _ => {}
                }
            }
            Ok::<(), IndrajalaError>(())
        }
    };

    let _ = tokio::select! {
        r = to_ws  => r,
        r = to_ssh => r,
    };

    session.set_status(SessionStatus::Closed).await;
    let _ = session.recorder.flush().await;
    let _ = ctx.manager.close(session.id).await;
    Ok(())
}

async fn send_json(
    ws_tx: &Arc<Mutex<futures::stream::SplitSink<WebSocket, Message>>>,
    msg: &WsMessage,
) -> Result<(), IndrajalaError> {
    let body =
        serde_json::to_string(msg).map_err(|e| IndrajalaError::Serialization(e.to_string()))?;
    let mut guard = ws_tx.lock().await;
    guard
        .send(Message::Text(body.into()))
        .await
        .map_err(|e| IndrajalaError::Http(e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::websocket::protocol::WsMessage;

    fn ws_message_to_json(msg: &WsMessage) -> Result<String, IndrajalaError> {
        serde_json::to_string(msg).map_err(|e| IndrajalaError::Serialization(e.to_string()))
    }

    // ── WsMessage wire format (serde round-trips) ────────────────────────

    #[test]
    fn ws_message_input_serde() {
        let msg = WsMessage::Input {
            data: "ls -la\r".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"input\""));
        assert!(json.contains("ls -la"));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::Input { data } = decoded {
            assert_eq!(data, "ls -la\r");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_output_serde() {
        let msg = WsMessage::Output {
            data: "total 64\ndrwxr-xr-x 2 root root".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"output\""));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::Output { data } = decoded {
            assert!(data.contains("total 64"));
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_resize_serde() {
        let msg = WsMessage::Resize {
            cols: 220,
            rows: 50,
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"resize\""));
        assert!(json.contains("\"cols\":220"));
        assert!(json.contains("\"rows\":50"));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::Resize { cols, rows } = decoded {
            assert_eq!(cols, 220);
            assert_eq!(rows, 50);
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_close_serde() {
        let msg = WsMessage::Close;
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"close\""));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(decoded, WsMessage::Close));
    }

    #[test]
    fn ws_message_notice_serde() {
        let msg = WsMessage::Notice {
            source: "ssh".to_string(),
            message: "remote exited with status 0".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"notice\""));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::Notice { source, message } = decoded {
            assert_eq!(source, "ssh");
            assert!(message.contains("exited with status 0"));
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_danger_warning_serde() {
        let msg = WsMessage::DangerWarning {
            level: "high".to_string(),
            reason: "rm -rf / detected".to_string(),
            approval_id: "appr-001".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"danger_warning\""));
        assert!(json.contains("rm -rf /"));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::DangerWarning {
            level,
            reason,
            approval_id,
        } = decoded
        {
            assert_eq!(level, "high");
            assert!(reason.contains("rm -rf /"));
            assert_eq!(approval_id, "appr-001");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_narada_suggestion_serde() {
        let msg = WsMessage::NaradaSuggestion {
            commands: vec![
                "kubectl get pods".to_string(),
                "kubectl logs -f pod".to_string(),
            ],
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"narada_suggestion\""));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::NaradaSuggestion { commands } = decoded {
            assert_eq!(commands.len(), 2);
            assert_eq!(commands[0], "kubectl get pods");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_capture_screenshot_serde() {
        let msg = WsMessage::CaptureScreenshot {
            label: "pre-command-001".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"capture_screenshot\""));
        assert!(json.contains("pre-command-001"));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::CaptureScreenshot { label } = decoded {
            assert_eq!(label, "pre-command-001");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn ws_message_screenshot_data_serde() {
        let msg = WsMessage::ScreenshotData {
            png_b64: "iVBORw0KGgo=".to_string(),
            label: "snap-1".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        assert!(json.contains("\"type\":\"screenshot_data\""));
        assert!(json.contains("iVBORw0KGgo="));
        let decoded: WsMessage = serde_json::from_str(&json).unwrap();
        if let WsMessage::ScreenshotData { png_b64, label } = decoded {
            assert_eq!(png_b64, "iVBORw0KGgo=");
            assert_eq!(label, "snap-1");
        } else {
            panic!("wrong variant");
        }
    }

    // ── ws_message_to_json helper ────────────────────────────────────────

    #[test]
    fn ws_message_to_json_returns_valid_json() {
        let msg = WsMessage::Output {
            data: "hello".to_string(),
        };
        let result = ws_message_to_json(&msg);
        assert!(result.is_ok());
        let json = result.unwrap();
        assert!(json.starts_with('{'));
        assert!(json.ends_with('}'));
    }

    // ── WsBridgeContext fields are accessible ────────────────────────────

    #[test]
    fn ws_bridge_context_danger_scanner_none_by_default() {
        // Verify Option<DangerScanner> can be set to None without type errors.
        let scanner: Option<DangerScanner> = None;
        assert!(scanner.is_none());
    }

    #[test]
    fn danger_scanner_closure_is_callable() {
        let scanner: DangerScanner = Arc::new(|_session_id, data| {
            if data.windows(6).any(|w| w == b"rm -rf") {
                Some("destructive command".to_string())
            } else {
                None
            }
        });
        let id = uuid::Uuid::new_v4();
        assert_eq!(
            (scanner)(id, b"rm -rf /"),
            Some("destructive command".to_string())
        );
        assert_eq!((scanner)(id, b"ls -la"), None);
    }

    // ── SessionStatus is accessible through manager ──────────────────────

    #[test]
    fn session_status_closed_is_used_in_handler() {
        // handler.rs explicitly sets SessionStatus::Closed — verify the
        // variant exists and serialises correctly.
        use crate::session::manager::SessionStatus;
        let s = SessionStatus::Closed;
        assert_eq!(serde_json::to_string(&s).unwrap(), "\"closed\"");
    }
}
