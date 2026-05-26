// crates/terminal/src/session/recorder.rs — INDRAJĀLA
//! Append-only session recording.
//!
//! Each frame captures `direction || timestamp || bytes`. Frames are buffered
//! in memory (lock-free push via mutex on a Vec; bounded by `max_frames`) and
//! flushed to LMDB on session close or every `flush_every_n` frames. Replay
//! reconstructs ordering from the persisted frames.

use std::sync::Arc;

use chrono::{DateTime, Utc};
use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use uuid::Uuid;

const LMDB_KEY_PREFIX: &str = "terminal_recording:";

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FrameDirection {
    Input,
    Output,
    Error,
    Meta,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RecordingFrame {
    pub direction: FrameDirection,
    pub timestamp: DateTime<Utc>,
    pub bytes: Vec<u8>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SessionRecording {
    pub session_id: Uuid,
    pub started_at: DateTime<Utc>,
    pub frames: Vec<RecordingFrame>,
}

pub struct SessionRecorder {
    session_id: Uuid,
    storage: Arc<IndrajalaStorage>,
    buffer: Mutex<Vec<RecordingFrame>>,
    started_at: DateTime<Utc>,
    flush_every_n: usize,
    max_frames: usize,
}

impl SessionRecorder {
    pub fn new(session_id: Uuid, storage: Arc<IndrajalaStorage>) -> Self {
        Self {
            session_id,
            storage,
            buffer: Mutex::new(Vec::with_capacity(1024)),
            started_at: Utc::now(),
            flush_every_n: 256,
            max_frames: 50_000,
        }
    }

    pub async fn push(
        &self,
        direction: FrameDirection,
        bytes: Vec<u8>,
    ) -> Result<(), IndrajalaError> {
        let frame = RecordingFrame {
            direction,
            timestamp: Utc::now(),
            bytes,
        };
        let mut buf = self.buffer.lock().await;
        if buf.len() >= self.max_frames {
            // Hard cap: drop the oldest 10% rather than failing the session.
            let drop_n = self.max_frames / 10;
            buf.drain(0..drop_n);
        }
        buf.push(frame);
        let len = buf.len();
        drop(buf);
        if len.is_multiple_of(self.flush_every_n) {
            self.flush().await?;
        }
        Ok(())
    }

    pub async fn flush(&self) -> Result<(), IndrajalaError> {
        let buf = self.buffer.lock().await.clone();
        let recording = SessionRecording {
            session_id: self.session_id,
            started_at: self.started_at,
            frames: buf,
        };
        let key = format!("{LMDB_KEY_PREFIX}{}", self.session_id);
        self.storage
            .lmdb
            .put_snapshot(&key, &recording)
            .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        Ok(())
    }

    pub async fn replay(&self) -> Result<SessionRecording, IndrajalaError> {
        let key = format!("{LMDB_KEY_PREFIX}{}", self.session_id);
        let raw: Option<SessionRecording> = self
            .storage
            .lmdb
            .get_snapshot(&key)
            .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        raw.ok_or_else(|| {
            IndrajalaError::Storage(format!("recording not found: {}", self.session_id))
        })
    }

    pub async fn snapshot(&self) -> SessionRecording {
        let buf = self.buffer.lock().await.clone();
        SessionRecording {
            session_id: self.session_id,
            started_at: self.started_at,
            frames: buf,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use indrajala_storage::IndrajalaStorage;

    use super::*;

    #[tokio::test]
    async fn recorder_snapshots_flushes_and_replays_frames() {
        let storage = Arc::new(IndrajalaStorage::new_temp().expect("temp storage"));
        let session_id = Uuid::new_v4();
        let recorder = SessionRecorder::new(session_id, storage);

        recorder
            .push(FrameDirection::Input, b"ls".to_vec())
            .await
            .expect("input frame");
        recorder
            .push(FrameDirection::Output, b"file.txt".to_vec())
            .await
            .expect("output frame");

        let snapshot = recorder.snapshot().await;
        assert_eq!(snapshot.session_id, session_id);
        assert_eq!(snapshot.frames.len(), 2);
        assert_eq!(snapshot.frames[0].direction, FrameDirection::Input);

        recorder.flush().await.expect("flush");
        let replayed = recorder.replay().await.expect("replay");
        assert_eq!(replayed.frames.len(), 2);
        assert_eq!(replayed.frames[1].bytes, b"file.txt");
    }
}
