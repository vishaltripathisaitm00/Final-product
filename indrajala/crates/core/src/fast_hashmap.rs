use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

#[derive(Debug, Clone)]
struct Bucket<K, V> {
    hash: u64,
    key: K,
    value: V,
}

#[derive(Debug, Clone)]
pub struct FastHashMap<K, V, const N: usize> {
    buckets: [Option<Bucket<K, V>>; N],
    len: usize,
}

impl<K, V, const N: usize> Default for FastHashMap<K, V, N>
where
    K: Eq + Hash,
{
    fn default() -> Self {
        Self::new()
    }
}

impl<K, V, const N: usize> FastHashMap<K, V, N>
where
    K: Eq + Hash,
{
    pub fn new() -> Self {
        assert!(N > 0, "FastHashMap capacity must be greater than zero");
        Self {
            buckets: std::array::from_fn(|_| None),
            len: 0,
        }
    }

    pub const fn len(&self) -> usize {
        self.len
    }

    pub const fn capacity(&self) -> usize {
        N
    }

    pub const fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub const fn is_full(&self) -> bool {
        self.len == N
    }

    pub fn insert(&mut self, key: K, value: V) -> Result<Option<V>, (K, V)> {
        let hash = hash_key(&key);
        let mut index = (hash as usize) % N;

        for _ in 0..N {
            match &mut self.buckets[index] {
                Some(bucket) if bucket.hash == hash && bucket.key == key => {
                    let old = std::mem::replace(&mut bucket.value, value);
                    return Ok(Some(old));
                }
                None => {
                    self.buckets[index] = Some(Bucket { hash, key, value });
                    self.len += 1;
                    return Ok(None);
                }
                _ => index = (index + 1) % N,
            }
        }

        Err((key, value))
    }

    pub fn get(&self, key: &K) -> Option<&V> {
        let index = self.find_index(key)?;
        self.buckets[index].as_ref().map(|bucket| &bucket.value)
    }

    pub fn contains_key(&self, key: &K) -> bool {
        self.get(key).is_some()
    }

    pub fn remove(&mut self, key: &K) -> Option<V> {
        let index = self.find_index(key)?;
        let removed = self.buckets[index].take()?;
        self.len -= 1;
        self.rehash_from((index + 1) % N);
        Some(removed.value)
    }

    fn find_index(&self, key: &K) -> Option<usize> {
        let hash = hash_key(key);
        let mut index = (hash as usize) % N;

        for _ in 0..N {
            match &self.buckets[index] {
                Some(bucket) if bucket.hash == hash && &bucket.key == key => return Some(index),
                None => return None,
                _ => index = (index + 1) % N,
            }
        }

        None
    }

    fn rehash_from(&mut self, start: usize) {
        let mut index = start;
        for _ in 0..N {
            let Some(bucket) = self.buckets[index].take() else {
                return;
            };

            self.len -= 1;
            let _ = self.insert(bucket.key, bucket.value);
            index = (index + 1) % N;
        }
    }
}

fn hash_key<K: Hash>(key: &K) -> u64 {
    let mut hasher = DefaultHasher::new();
    key.hash(&mut hasher);
    hasher.finish()
}

#[cfg(test)]
mod tests {
    use super::FastHashMap;

    #[test]
    fn inserts_and_reads_values() {
        let mut map = FastHashMap::<&str, u32, 8>::new();
        assert_eq!(map.insert("cpu", 80), Ok(None));
        assert_eq!(map.insert("mem", 70), Ok(None));
        assert_eq!(map.get(&"cpu"), Some(&80));
        assert_eq!(map.get(&"mem"), Some(&70));
    }

    #[test]
    fn removes_and_rehashes_probe_chain() {
        let mut map = FastHashMap::<u32, u32, 4>::new();
        map.insert(1, 10).unwrap();
        map.insert(5, 50).unwrap();
        assert_eq!(map.remove(&1), Some(10));
        assert_eq!(map.get(&5), Some(&50));
    }

    #[test]
    fn empty_map_reports_correct_metadata() {
        let map = FastHashMap::<u32, u32, 8>::new();
        assert!(map.is_empty());
        assert_eq!(map.len(), 0);
        assert_eq!(map.capacity(), 8);
        assert!(!map.is_full());
    }

    #[test]
    fn default_creates_empty_map() {
        let map = FastHashMap::<u32, u32, 4>::default();
        assert!(map.is_empty());
    }

    #[test]
    fn is_full_after_filling_capacity() {
        let mut map = FastHashMap::<u32, u32, 2>::new();
        map.insert(1, 10).unwrap();
        map.insert(2, 20).unwrap();
        assert!(map.is_full());
    }

    #[test]
    fn insert_overwrites_duplicate_key() {
        let mut map = FastHashMap::<&str, u32, 8>::new();
        map.insert("key", 1).unwrap();
        let old = map.insert("key", 2).unwrap();
        assert_eq!(old, Some(1));
        assert_eq!(map.get(&"key"), Some(&2));
        assert_eq!(map.len(), 1);
    }

    #[test]
    fn insert_returns_err_when_full() {
        let mut map = FastHashMap::<u32, u32, 2>::new();
        map.insert(1, 10).unwrap();
        map.insert(2, 20).unwrap();
        let result = map.insert(3, 30);
        assert!(result.is_err());
    }

    #[test]
    fn get_missing_key_returns_none() {
        let map = FastHashMap::<u32, u32, 8>::new();
        assert_eq!(map.get(&99), None);
    }

    #[test]
    fn contains_key_works() {
        let mut map = FastHashMap::<&str, i32, 8>::new();
        map.insert("present", 1).unwrap();
        assert!(map.contains_key(&"present"));
        assert!(!map.contains_key(&"absent"));
    }

    #[test]
    fn remove_missing_key_returns_none() {
        let mut map = FastHashMap::<u32, u32, 8>::new();
        assert_eq!(map.remove(&0), None);
    }

    #[test]
    fn len_tracks_inserts_and_removes() {
        let mut map = FastHashMap::<u32, u32, 8>::new();
        map.insert(1, 1).unwrap();
        map.insert(2, 2).unwrap();
        assert_eq!(map.len(), 2);
        map.remove(&1);
        assert_eq!(map.len(), 1);
    }
}

#[cfg(kani)]
mod verification {
    use super::FastHashMap;

    #[kani::proof]
    fn proof_insert_remove_preserves_other_entries() {
        let mut map = FastHashMap::<u8, u8, 8>::new();

        assert_eq!(map.insert(1, 11), Ok(None));
        assert_eq!(map.insert(9, 99), Ok(None));
        assert_eq!(map.remove(&1), Some(11));
        assert_eq!(map.get(&9), Some(&99));
        assert!(map.len() <= map.capacity());
    }
}
