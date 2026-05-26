use std::collections::HashMap;

pub struct PatriciaTrie<V> {
    root: Node<V>,
    size: usize,
}

struct Node<V> {
    prefix: String,
    value: Option<V>,
    children: HashMap<char, Node<V>>,
    is_terminal: bool,
}

impl<V> Node<V> {
    fn new(prefix: String) -> Self {
        Self {
            prefix,
            value: None,
            children: HashMap::new(),
            is_terminal: false,
        }
    }
}

impl<V> PatriciaTrie<V> {
    pub fn new() -> Self {
        Self {
            root: Node::new(String::new()),
            size: 0,
        }
    }

    pub fn insert(&mut self, key: &str, value: V) {
        if key.is_empty() {
            return;
        }

        let is_new = self.get(key).is_none();
        Self::insert_inner(&mut self.root, key, value);
        if is_new {
            self.size += 1;
        }
    }

    pub fn get(&self, key: &str) -> Option<&V> {
        let mut current = &self.root;
        let mut key_remaining = key;

        while !key_remaining.is_empty() {
            let first_char = key_remaining.chars().next()?;

            let child = current.children.get(&first_char)?;

            if !key_remaining.starts_with(&child.prefix) {
                return None;
            }

            key_remaining = &key_remaining[child.prefix.len()..];
            current = child;
        }

        if current.is_terminal {
            current.value.as_ref()
        } else {
            None
        }
    }

    pub fn prefix_search(&self, prefix: &str) -> Vec<(String, &V)> {
        let mut results = Vec::new();
        let mut current = &self.root;
        let mut remaining = prefix;
        let mut built_prefix = String::new();

        while !remaining.is_empty() {
            let first_char = match remaining.chars().next() {
                Some(c) => c,
                None => return results,
            };

            match current.children.get(&first_char) {
                Some(child) => {
                    let common_len = Self::common_prefix_len(&child.prefix, remaining);
                    if common_len == 0 {
                        return results;
                    }

                    if common_len < remaining.len() && common_len < child.prefix.len() {
                        return results;
                    }

                    if common_len == remaining.len() && common_len < child.prefix.len() {
                        let mut full_edge = built_prefix.clone();
                        full_edge.push_str(&child.prefix);
                        self.collect_results(child, full_edge, &mut results);
                        return results;
                    }

                    built_prefix.push_str(&child.prefix[..common_len]);
                    remaining = &remaining[common_len..];
                    current = child;
                }
                None => return results,
            }
        }

        self.collect_results(current, built_prefix, &mut results);
        results
    }

    pub fn longest_common_prefix(&self) -> String {
        let mut current = &self.root;
        let mut prefix = String::new();

        while current.children.len() == 1 && !current.is_terminal {
            let (char_key, child) = current.children.iter().next().unwrap();
            prefix.push(*char_key);
            prefix.push_str(&child.prefix[1..]);
            current = child;
        }

        prefix
    }

    pub fn len(&self) -> usize {
        self.size
    }

    pub fn is_empty(&self) -> bool {
        self.size == 0
    }

    fn common_prefix_len(a: &str, b: &str) -> usize {
        let mut matched_bytes = 0;
        for ((ia, ca), (ib, cb)) in a.char_indices().zip(b.char_indices()) {
            if ca != cb {
                break;
            }
            let _ = ib;
            matched_bytes = ia + ca.len_utf8();
        }
        matched_bytes
    }

    fn collect_results<'a>(
        &'a self,
        node: &'a Node<V>,
        prefix: String,
        results: &mut Vec<(String, &'a V)>,
    ) {
        if node.is_terminal {
            if let Some(ref value) = node.value {
                results.push((prefix.clone(), value));
            }
        }

        for child in node.children.values() {
            let mut new_prefix = prefix.clone();
            new_prefix.push_str(&child.prefix);
            self.collect_results(child, new_prefix, results);
        }
    }

    fn insert_inner(current: &mut Node<V>, key_remaining: &str, value: V) {
        if key_remaining.is_empty() {
            current.value = Some(value);
            current.is_terminal = true;
            return;
        }

        let first_char = key_remaining.chars().next().expect("key is not empty");
        if let Some(mut child) = current.children.remove(&first_char) {
            let common_len = Self::common_prefix_len(&child.prefix, key_remaining);

            if common_len == child.prefix.len() {
                if common_len == key_remaining.len() {
                    child.value = Some(value);
                    child.is_terminal = true;
                } else {
                    let suffix = &key_remaining[common_len..];
                    Self::insert_inner(&mut child, suffix, value);
                }
                current.children.insert(first_char, child);
                return;
            }

            let old_prefix = std::mem::take(&mut child.prefix);
            let old_value = child.value.take();
            let old_is_terminal = child.is_terminal;
            let old_children = std::mem::take(&mut child.children);
            let old_suffix = old_prefix[common_len..].to_string();

            child.prefix = old_prefix[..common_len].to_string();
            child.value = None;
            child.is_terminal = false;

            let mut old_branch = Node::new(old_suffix);
            old_branch.value = old_value;
            old_branch.is_terminal = old_is_terminal;
            old_branch.children = old_children;
            let old_branch_key = old_branch
                .prefix
                .chars()
                .next()
                .expect("split branch must be non-empty");
            child.children.insert(old_branch_key, old_branch);

            if common_len == key_remaining.len() {
                child.value = Some(value);
                child.is_terminal = true;
            } else {
                let new_suffix = key_remaining[common_len..].to_string();
                let mut new_branch = Node::new(new_suffix);
                new_branch.value = Some(value);
                new_branch.is_terminal = true;
                let new_branch_key = new_branch
                    .prefix
                    .chars()
                    .next()
                    .expect("new branch must be non-empty");
                child.children.insert(new_branch_key, new_branch);
            }

            current.children.insert(first_char, child);
            return;
        }

        let mut new_node = Node::new(key_remaining.to_string());
        new_node.value = Some(value);
        new_node.is_terminal = true;
        current.children.insert(first_char, new_node);
    }
}

impl<V> Default for PatriciaTrie<V> {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_insert_and_get() {
        let mut trie = PatriciaTrie::new();
        trie.insert("hello", 1);
        trie.insert("world", 2);

        assert_eq!(trie.get("hello"), Some(&1));
        assert_eq!(trie.get("world"), Some(&2));
        assert_eq!(trie.get("missing"), None);
    }

    #[test]
    fn test_prefix_search() {
        let mut trie = PatriciaTrie::new();
        trie.insert("hello", 1);
        trie.insert("help", 2);
        trie.insert("hell", 3);
        trie.insert("world", 4);

        let results = trie.prefix_search("hel");
        assert_eq!(results.len(), 3);
    }

    #[test]
    fn test_longest_common_prefix() {
        let mut trie = PatriciaTrie::new();
        trie.insert("romane", 1);
        trie.insert("romulus", 2);
        trie.insert("rubens", 3);
        trie.insert("rubicon", 4);

        assert_eq!(trie.longest_common_prefix(), "r");
    }
}
