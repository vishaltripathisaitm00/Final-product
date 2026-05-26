use std::collections::VecDeque;
use std::sync::Arc;
use tokio::sync::Mutex;

pub struct EpisodicBuffer {
    max_capacity: usize,
    buffer: Arc<Mutex<VecDeque<String>>>,
}

impl EpisodicBuffer {
    pub fn new(max_capacity: usize) -> Self {
        Self {
            max_capacity,
            buffer: Arc::new(Mutex::new(VecDeque::new())),
        }
    }

    pub async fn push_episode(&self, episode: String) -> anyhow::Result<()> {
        let mut b = self.buffer.lock().await;
        b.push_back(episode);
        if b.len() > self.max_capacity {
            b.pop_front();
        }
        Ok(())
    }
}
