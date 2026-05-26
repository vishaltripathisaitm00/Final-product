#[derive(Debug, Clone)]
pub struct FixedRingBuffer<T, const N: usize> {
    data: [Option<T>; N],
    head: usize,
    tail: usize,
    len: usize,
}

impl<T, const N: usize> Default for FixedRingBuffer<T, N> {
    fn default() -> Self {
        Self::new()
    }
}

impl<T, const N: usize> FixedRingBuffer<T, N> {
    pub fn new() -> Self {
        assert!(N > 0, "ring buffer capacity must be greater than zero");
        Self {
            data: std::array::from_fn(|_| None),
            head: 0,
            tail: 0,
            len: 0,
        }
    }

    pub const fn capacity(&self) -> usize {
        N
    }

    pub const fn len(&self) -> usize {
        self.len
    }

    pub const fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub const fn is_full(&self) -> bool {
        self.len == N
    }

    pub fn push(&mut self, value: T) -> Result<(), T> {
        if self.is_full() {
            return Err(value);
        }

        self.data[self.head] = Some(value);
        self.head = (self.head + 1) % N;
        self.len += 1;
        Ok(())
    }

    pub fn pop(&mut self) -> Option<T> {
        if self.is_empty() {
            return None;
        }

        let value = self.data[self.tail].take();
        self.tail = (self.tail + 1) % N;
        self.len -= 1;
        value
    }

    pub fn peek(&self) -> Option<&T> {
        self.data[self.tail].as_ref()
    }

    pub fn clear(&mut self) {
        while self.pop().is_some() {}
    }
}

#[cfg(test)]
mod tests {
    use super::FixedRingBuffer;

    #[test]
    fn preserves_fifo_order() {
        let mut buf = FixedRingBuffer::<u32, 4>::new();
        buf.push(1).unwrap();
        buf.push(2).unwrap();
        buf.push(3).unwrap();

        assert_eq!(buf.pop(), Some(1));
        assert_eq!(buf.pop(), Some(2));
        assert_eq!(buf.pop(), Some(3));
        assert_eq!(buf.pop(), None);
    }

    #[test]
    fn wraps_correctly() {
        let mut buf = FixedRingBuffer::<u32, 3>::new();
        buf.push(10).unwrap();
        buf.push(20).unwrap();
        assert_eq!(buf.pop(), Some(10));
        buf.push(30).unwrap();
        buf.push(40).unwrap();

        assert_eq!(buf.pop(), Some(20));
        assert_eq!(buf.pop(), Some(30));
        assert_eq!(buf.pop(), Some(40));
    }
}

#[cfg(kani)]
mod verification {
    use super::FixedRingBuffer;

    #[kani::proof]
    fn proof_fifo_order_is_preserved() {
        let mut buf = FixedRingBuffer::<u8, 4>::new();

        assert!(buf.push(10).is_ok());
        assert!(buf.push(20).is_ok());
        assert_eq!(buf.pop(), Some(10));
        assert!(buf.push(30).is_ok());

        assert_eq!(buf.pop(), Some(20));
        assert_eq!(buf.pop(), Some(30));
        assert!(buf.len() <= buf.capacity());
    }
}
