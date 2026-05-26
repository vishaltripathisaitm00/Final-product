pub struct Bulkhead {
    pub name: String,
    pub max_concurrency: usize,
    pub current_concurrency: usize,
}

impl Bulkhead {
    pub fn new(name: &str, max_concurrency: usize) -> Self {
        Self {
            name: name.to_string(),
            max_concurrency,
            current_concurrency: 0,
        }
    }

    pub fn acquire(&mut self) -> Result<(), String> {
        if self.current_concurrency < self.max_concurrency {
            self.current_concurrency += 1;
            Ok(())
        } else {
            Err(format!("Bulkhead '{}' is fully saturated.", self.name))
        }
    }

    pub fn release(&mut self) {
        if self.current_concurrency > 0 {
            self.current_concurrency -= 1;
        }
    }
}
