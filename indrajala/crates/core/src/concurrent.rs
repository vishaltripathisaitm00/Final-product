use crossbeam::epoch::{self, Atomic, Guard, Owned, Shared};
use std::marker::PhantomData;
use std::mem::MaybeUninit;
use std::sync::atomic::{AtomicU64, Ordering};

pub struct ConcurrentQueue<T> {
    head: Atomic<Node<T>>,
    tail: Atomic<Node<T>>,
    len: AtomicU64,
}

struct Node<T> {
    data: MaybeUninit<T>,
    next: Atomic<Node<T>>,
}

impl<T> ConcurrentQueue<T> {
    pub fn new() -> Self {
        let sentinel = Owned::new(Node {
            data: MaybeUninit::uninit(),
            next: Atomic::null(),
        });
        let sentinel_raw = Atomic::from(sentinel);

        Self {
            head: sentinel_raw.clone(),
            tail: sentinel_raw,
            len: AtomicU64::new(0),
        }
    }

    pub fn push(&self, value: T) {
        let guard = &epoch::pin();
        let new_node = Owned::new(Node {
            data: MaybeUninit::new(value),
            next: Atomic::null(),
        });

        let new_node_raw = Box::into_raw(new_node.into_box()) as *const Node<T>;

        loop {
            let tail = self.tail.load(Ordering::Acquire, guard);
            let tail_ref = unsafe { tail.deref() };
            let next = tail_ref.next.load(Ordering::Acquire, guard);

            if next.is_null() {
                if tail_ref
                    .next
                    .compare_exchange(
                        Shared::null(),
                        Shared::from(new_node_raw),
                        Ordering::Release,
                        Ordering::Relaxed,
                        guard,
                    )
                    .is_ok()
                {
                    let _ = self.tail.compare_exchange(
                        tail,
                        Shared::from(new_node_raw),
                        Ordering::Release,
                        Ordering::Relaxed,
                        guard,
                    );
                    self.len.fetch_add(1, Ordering::Relaxed);
                    return;
                }
            } else {
                let _ = self.tail.compare_exchange(
                    tail,
                    next,
                    Ordering::Release,
                    Ordering::Relaxed,
                    guard,
                );
            }
        }
    }

    pub fn pop(&self) -> Option<T> {
        let guard = &epoch::pin();

        loop {
            let head = self.head.load(Ordering::Acquire, guard);
            let head_ref = unsafe { head.deref() };
            let next = head_ref.next.load(Ordering::Acquire, guard);

            if next.is_null() {
                return None;
            }

            if self
                .head
                .compare_exchange(head, next, Ordering::Release, Ordering::Relaxed, guard)
                .is_ok()
            {
                self.len.fetch_sub(1, Ordering::Relaxed);
                let next_ref = unsafe { next.deref() };
                let data = unsafe { next_ref.data.assume_init_read() };

                unsafe {
                    guard.defer_destroy(head);
                }

                return Some(data);
            }
        }
    }

    pub fn len(&self) -> u64 {
        self.len.load(Ordering::Relaxed)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl<T> Default for ConcurrentQueue<T> {
    fn default() -> Self {
        Self::new()
    }
}

unsafe impl<T: Send> Send for ConcurrentQueue<T> {}
unsafe impl<T: Send> Sync for ConcurrentQueue<T> {}

pub struct ConcurrentHashMap<K, V, const BUCKETS: usize = 256> {
    buckets: Vec<Atomic<Bucket<K, V>>>,
    len: AtomicU64,
}

struct Bucket<K, V> {
    key: K,
    value: V,
    next: Atomic<Bucket<K, V>>,
    hash: u64,
}

impl<K: Eq + std::hash::Hash, V, const N: usize> ConcurrentHashMap<K, V, N> {
    pub fn new() -> Self {
        let mut buckets = Vec::with_capacity(N);
        for _ in 0..N {
            buckets.push(Atomic::null());
        }

        Self {
            buckets,
            len: AtomicU64::new(0),
        }
    }

    pub fn insert(&self, key: K, value: V) {
        let guard = &epoch::pin();
        let hash = self.hash(&key);
        let bucket_idx = (hash % N as u64) as usize;
        let mut key_slot = Some(key);
        let mut value_slot = Some(value);

        loop {
            let head = self.buckets[bucket_idx].load(Ordering::Acquire, guard);

            if self
                .find_in_bucket(
                    head.as_raw() as *mut _,
                    hash,
                    key_slot.as_ref().expect("key present"),
                    guard,
                )
                .is_some()
            {
                return;
            }

            let new_bucket = Owned::new(Bucket {
                key: key_slot.take().expect("key present"),
                value: value_slot.take().expect("value present"),
                next: Atomic::null(),
                hash,
            });
            let new_bucket_raw = Box::into_raw(new_bucket.into_box()) as *const Bucket<K, V>;

            unsafe {
                (*(new_bucket_raw as *mut Bucket<K, V>))
                    .next
                    .store(head, Ordering::Relaxed);
            }

            if self.buckets[bucket_idx]
                .compare_exchange(
                    head,
                    Shared::from(new_bucket_raw),
                    Ordering::Release,
                    Ordering::Relaxed,
                    guard,
                )
                .is_ok()
            {
                self.len.fetch_add(1, Ordering::Relaxed);
                return;
            } else {
                unsafe {
                    let boxed = Box::from_raw(new_bucket_raw as *mut Bucket<K, V>);
                    let Bucket { key, value, .. } = *boxed;
                    key_slot = Some(key);
                    value_slot = Some(value);
                }
            }
        }
    }

    pub fn get<'g>(&self, key: &K, guard: &'g Guard) -> Option<&'g V> {
        let hash = self.hash(key);
        let bucket_idx = (hash % N as u64) as usize;
        let head = self.buckets[bucket_idx].load(Ordering::Acquire, guard);

        self.find_in_bucket(head.as_raw() as *mut _, hash, key, guard)
            .map(|ptr| unsafe { &(*ptr).value })
    }

    fn find_in_bucket(
        &self,
        head: *mut Bucket<K, V>,
        hash: u64,
        key: &K,
        guard: &Guard,
    ) -> Option<*mut Bucket<K, V>> {
        let mut current = head;

        while !current.is_null() {
            let bucket = unsafe { &*current };
            if bucket.hash == hash && bucket.key == *key {
                return Some(current);
            }
            current = bucket.next.load(Ordering::Acquire, guard).as_raw() as *mut _;
        }

        None
    }

    fn hash(&self, key: &K) -> u64 {
        use std::collections::hash_map::DefaultHasher;
        use std::hash::Hasher;

        let mut hasher = DefaultHasher::new();
        std::hash::Hash::hash(key, &mut hasher);
        hasher.finish()
    }

    pub fn len(&self) -> u64 {
        self.len.load(Ordering::Relaxed)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl<K: Eq + std::hash::Hash, V, const N: usize> Default for ConcurrentHashMap<K, V, N> {
    fn default() -> Self {
        Self::new()
    }
}

unsafe impl<K: Send, V: Send, const N: usize> Send for ConcurrentHashMap<K, V, N> {}
unsafe impl<K: Send + Sync, V: Send + Sync, const N: usize> Sync for ConcurrentHashMap<K, V, N> {}

pub struct ConcurrentStack<T> {
    head: Atomic<Node<T>>,
    len: AtomicU64,
}

impl<T> ConcurrentStack<T> {
    pub fn new() -> Self {
        Self {
            head: Atomic::null(),
            len: AtomicU64::new(0),
        }
    }

    pub fn push(&self, value: T) {
        let guard = &epoch::pin();
        let new_node = Owned::new(Node {
            data: MaybeUninit::new(value),
            next: Atomic::null(),
        });

        let new_node_raw = Box::into_raw(new_node.into_box()) as *const Node<T>;

        loop {
            let head = self.head.load(Ordering::Acquire, guard);
            unsafe {
                (*(new_node_raw as *mut Node<T>))
                    .next
                    .store(head, Ordering::Relaxed)
            };

            if self
                .head
                .compare_exchange(
                    head,
                    Shared::from(new_node_raw),
                    Ordering::Release,
                    Ordering::Relaxed,
                    guard,
                )
                .is_ok()
            {
                self.len.fetch_add(1, Ordering::Relaxed);
                return;
            }
        }
    }

    pub fn pop(&self) -> Option<T> {
        let guard = &epoch::pin();

        loop {
            let head = self.head.load(Ordering::Acquire, guard);
            if head.is_null() {
                return None;
            }

            let head_ref = unsafe { head.deref() };
            let next = head_ref.next.load(Ordering::Acquire, guard);

            if self
                .head
                .compare_exchange(head, next, Ordering::Release, Ordering::Relaxed, guard)
                .is_ok()
            {
                self.len.fetch_sub(1, Ordering::Relaxed);
                let data = unsafe { head_ref.data.assume_init_read() };
                unsafe {
                    guard.defer_destroy(head);
                }
                return Some(data);
            }
        }
    }

    pub fn len(&self) -> u64 {
        self.len.load(Ordering::Relaxed)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl<T> Default for ConcurrentStack<T> {
    fn default() -> Self {
        Self::new()
    }
}

unsafe impl<T: Send> Send for ConcurrentStack<T> {}
unsafe impl<T: Send> Sync for ConcurrentStack<T> {}

pub struct WorkStealingQueue<T> {
    local: crossbeam::deque::Worker<T>,
    stealer: crossbeam::deque::Stealer<T>,
}

impl<T> WorkStealingQueue<T> {
    pub fn new() -> Self {
        let local = crossbeam::deque::Worker::new_lifo();
        let stealer = local.stealer();

        Self { local, stealer }
    }

    pub fn push(&self, value: T) {
        self.local.push(value);
    }

    pub fn pop(&self) -> Option<T> {
        self.local.pop()
    }

    pub fn steal(&self) -> Option<T> {
        loop {
            match self.stealer.steal() {
                crossbeam::deque::Steal::Empty => return None,
                crossbeam::deque::Steal::Success(value) => return Some(value),
                crossbeam::deque::Steal::Retry => continue,
            }
        }
    }

    pub fn is_empty(&self) -> bool {
        self.local.is_empty()
    }
}

impl<T> Default for WorkStealingQueue<T> {
    fn default() -> Self {
        Self::new()
    }
}

pub struct AtomicCounter {
    value: AtomicU64,
}

impl AtomicCounter {
    pub fn new(initial: u64) -> Self {
        Self {
            value: AtomicU64::new(initial),
        }
    }

    pub fn increment(&self) -> u64 {
        self.value.fetch_add(1, Ordering::Relaxed)
    }

    pub fn add(&self, delta: u64) -> u64 {
        self.value.fetch_add(delta, Ordering::Relaxed)
    }

    pub fn get(&self) -> u64 {
        self.value.load(Ordering::Relaxed)
    }

    pub fn reset(&self) {
        self.value.store(0, Ordering::Relaxed);
    }
}

impl Default for AtomicCounter {
    fn default() -> Self {
        Self::new(0)
    }
}

pub struct StripedCounter {
    stripes: Vec<AtomicU64>,
    mask: usize,
}

impl StripedCounter {
    pub fn new(num_stripes: usize) -> Self {
        let stripes = (0..num_stripes)
            .map(|_| AtomicU64::new(0))
            .collect::<Vec<_>>();

        Self {
            mask: num_stripes - 1,
            stripes,
        }
    }

    pub fn increment(&self) {
        let thread_id = ThreadIdExt::as_u64(&std::thread::current().id()) as usize;
        let stripe = thread_id & self.mask;
        self.stripes[stripe].fetch_add(1, Ordering::Relaxed);
    }

    pub fn get(&self) -> u64 {
        self.stripes.iter().map(|s| s.load(Ordering::Relaxed)).sum()
    }
}

impl Default for StripedCounter {
    fn default() -> Self {
        Self::new(64)
    }
}

trait ThreadIdExt {
    fn as_u64(&self) -> u64;
}

impl ThreadIdExt for std::thread::ThreadId {
    fn as_u64(&self) -> u64 {
        unsafe { std::mem::transmute::<_, u64>(*self) }
    }
}

pub struct ConcurrentSkipList<K, V> {
    _phantom: PhantomData<(K, V)>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::thread;

    #[test]
    fn test_concurrent_queue() {
        let queue = Arc::new(ConcurrentQueue::new());

        queue.push(1);
        queue.push(2);

        assert_eq!(queue.pop(), Some(1));

        let queue2 = queue.clone();
        let handle = thread::spawn(move || {
            queue2.push(3);
            queue2.pop()
        });

        assert_eq!(handle.join().unwrap(), Some(2));
        assert_eq!(queue.pop(), Some(3));
    }

    #[test]
    fn test_concurrent_hashmap() {
        let map = Arc::new(ConcurrentHashMap::<String, i32, 16>::new());
        let guard = &epoch::pin();

        map.insert("key1".to_string(), 100);
        map.insert("key2".to_string(), 200);

        assert_eq!(map.get(&"key1".to_string(), guard), Some(&100));
        assert_eq!(map.get(&"key2".to_string(), guard), Some(&200));
    }

    #[test]
    fn test_atomic_counter() {
        let counter = AtomicCounter::new(0);

        for _ in 0..100 {
            counter.increment();
        }

        assert_eq!(counter.get(), 100);
    }

    #[test]
    fn test_work_stealing_queue() {
        let queue = WorkStealingQueue::new();

        queue.push(1);
        queue.push(2);
        queue.push(3);

        assert_eq!(queue.pop(), Some(3));
        assert_eq!(queue.steal(), Some(1));
        assert_eq!(queue.pop(), Some(2));
    }
}
