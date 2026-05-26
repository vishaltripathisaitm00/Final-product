use sha2::{Digest, Sha256};

pub struct MerkleTree {
    leaves: Vec<Vec<u8>>,
    layers: Vec<Vec<Vec<u8>>>,
    root: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct MerkleProof {
    pub leaf_index: usize,
    pub leaf_hash: Vec<u8>,
    pub sibling_hashes: Vec<(bool, Vec<u8>)>,
}

impl MerkleTree {
    pub fn new(data: Vec<Vec<u8>>) -> Self {
        if data.is_empty() {
            return Self {
                leaves: vec![],
                layers: vec![],
                root: vec![],
            };
        }

        let leaves: Vec<Vec<u8>> = data.iter().map(|d| Self::hash_leaf(d)).collect();

        let mut layers = vec![leaves.clone()];
        let mut current_layer = leaves.clone();

        while current_layer.len() > 1 {
            current_layer = Self::build_next_layer(&current_layer);
            layers.push(current_layer.clone());
        }

        let root = current_layer[0].clone();

        Self {
            leaves,
            layers,
            root,
        }
    }

    pub fn from_hashes(leaves: Vec<Vec<u8>>) -> Self {
        let mut layers = vec![leaves.clone()];
        let mut current_layer = leaves.clone();

        while current_layer.len() > 1 {
            current_layer = Self::build_next_layer(&current_layer);
            layers.push(current_layer.clone());
        }

        let root = current_layer.first().cloned().unwrap_or_default();

        Self {
            leaves,
            layers,
            root,
        }
    }

    pub fn root(&self) -> &[u8] {
        &self.root
    }

    pub fn get_proof(&self, index: usize) -> Option<MerkleProof> {
        if index >= self.leaves.len() {
            return None;
        }

        let mut sibling_hashes = Vec::new();
        let mut current_idx = index;

        for layer in &self.layers {
            if layer.len() <= 1 {
                break;
            }

            let sibling_idx = if current_idx.is_multiple_of(2) {
                current_idx + 1
            } else {
                current_idx - 1
            };

            if sibling_idx < layer.len() {
                let is_left = !current_idx.is_multiple_of(2);
                sibling_hashes.push((is_left, layer[sibling_idx].clone()));
            } else {
                sibling_hashes.push((!current_idx.is_multiple_of(2), layer[current_idx].clone()));
            }

            current_idx /= 2;
        }

        Some(MerkleProof {
            leaf_index: index,
            leaf_hash: self.leaves[index].clone(),
            sibling_hashes,
        })
    }

    pub fn verify_proof(&self, proof: &MerkleProof, data: &[u8]) -> bool {
        let leaf_hash = Self::hash_leaf(data);

        if leaf_hash != proof.leaf_hash {
            return false;
        }

        Self::verify_proof_against_root(&self.root, proof, data)
    }

    pub fn verify_proof_against_root(root: &[u8], proof: &MerkleProof, data: &[u8]) -> bool {
        let mut current_hash = Self::hash_leaf(data);

        for (is_left, sibling_hash) in &proof.sibling_hashes {
            current_hash = if *is_left {
                Self::hash_internal(sibling_hash, &current_hash)
            } else {
                Self::hash_internal(&current_hash, sibling_hash)
            };
        }

        current_hash.as_slice() == root
    }

    pub fn update_leaf(&mut self, index: usize, new_data: &[u8]) -> bool {
        if index >= self.leaves.len() {
            return false;
        }

        let new_hash = Self::hash_leaf(new_data);
        self.leaves[index] = new_hash.clone();

        let mut current_idx = index;
        let mut current_hash = new_hash;

        for layer_idx in 0..self.layers.len() - 1 {
            self.layers[layer_idx][current_idx] = current_hash.clone();

            let sibling_idx = if current_idx.is_multiple_of(2) {
                current_idx + 1
            } else {
                current_idx - 1
            };

            let sibling_hash = if sibling_idx < self.layers[layer_idx].len() {
                self.layers[layer_idx][sibling_idx].clone()
            } else {
                current_hash.clone()
            };

            current_hash = if current_idx.is_multiple_of(2) {
                Self::hash_internal(&current_hash, &sibling_hash)
            } else {
                Self::hash_internal(&sibling_hash, &current_hash)
            };

            current_idx /= 2;
        }

        self.root = current_hash;
        self.layers.last_mut().unwrap()[0] = self.root.clone();

        true
    }

    pub fn len(&self) -> usize {
        self.leaves.len()
    }

    pub fn is_empty(&self) -> bool {
        self.leaves.is_empty()
    }

    fn hash_leaf(data: &[u8]) -> Vec<u8> {
        let mut hasher = Sha256::new();
        hasher.update([0x00]);
        hasher.update(data);
        hasher.finalize().to_vec()
    }

    fn hash_internal(left: &[u8], right: &[u8]) -> Vec<u8> {
        let mut hasher = Sha256::new();
        hasher.update([0x01]);
        hasher.update(left);
        hasher.update(right);
        hasher.finalize().to_vec()
    }

    fn build_next_layer(current: &[Vec<u8>]) -> Vec<Vec<u8>> {
        let mut next = Vec::new();
        let mut i = 0;

        while i < current.len() {
            let left = &current[i];
            let right = if i + 1 < current.len() {
                &current[i + 1]
            } else {
                left
            };

            next.push(Self::hash_internal(left, right));
            i += 2;
        }

        next
    }
}

pub struct IncrementalMerkleTree {
    tree: MerkleTree,
    #[allow(dead_code)]
    zero_hash: Vec<u8>,
    depth: usize,
}

impl IncrementalMerkleTree {
    pub fn new(depth: usize) -> Self {
        let zero_hash = MerkleTree::new(vec![vec![]]).root().to_vec();
        let tree = MerkleTree::from_hashes(vec![zero_hash.clone(); 1 << depth]);

        Self {
            tree,
            zero_hash,
            depth,
        }
    }

    pub fn insert(&mut self, index: usize, data: &[u8]) -> bool {
        if index >= (1 << self.depth) {
            return false;
        }

        self.tree.update_leaf(index, data)
    }

    pub fn root(&self) -> &[u8] {
        self.tree.root()
    }

    pub fn verify(&self, _index: usize, data: &[u8], proof: &MerkleProof) -> bool {
        MerkleTree::verify_proof_against_root(self.tree.root(), proof, data)
    }
}

pub struct SparseMerkleTree {
    root: Vec<u8>,
    depth: usize,
    cache: std::collections::HashMap<usize, Vec<u8>>,
}

impl SparseMerkleTree {
    pub fn new(depth: usize) -> Self {
        let empty_hash = MerkleTree::new(vec![vec![]]).root().to_vec();
        let mut current = empty_hash.clone();

        for _ in 0..depth {
            let mut hasher = Sha256::new();
            hasher.update([0x01]);
            hasher.update(&current);
            hasher.update(&current);
            current = hasher.finalize().to_vec();
        }

        Self {
            root: current,
            depth,
            cache: std::collections::HashMap::new(),
        }
    }

    pub fn update(&mut self, index: usize, data: &[u8]) {
        if index >= (1 << self.depth) {
            return;
        }

        let leaf_hash = MerkleTree::new(vec![data.to_vec()]).root().to_vec();
        self.cache.insert(index, leaf_hash);
        self.recompute_root();
    }

    pub fn get(&self, index: usize) -> Option<&Vec<u8>> {
        self.cache.get(&index)
    }

    fn recompute_root(&mut self) {
        self.root = self.compute_subtree_root(0, 0);
    }

    fn compute_subtree_root(&self, level: usize, index: usize) -> Vec<u8> {
        if level == self.depth {
            return self
                .cache
                .get(&index)
                .cloned()
                .unwrap_or_else(|| MerkleTree::new(vec![vec![]]).root().to_vec());
        }

        let left = self.compute_subtree_root(level + 1, index * 2);
        let right = self.compute_subtree_root(level + 1, index * 2 + 1);

        let mut hasher = Sha256::new();
        hasher.update([0x01]);
        hasher.update(&left);
        hasher.update(&right);
        hasher.finalize().to_vec()
    }

    pub fn root(&self) -> &[u8] {
        &self.root
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_merkle_tree_basic() {
        let data = vec![
            vec![1, 2, 3],
            vec![4, 5, 6],
            vec![7, 8, 9],
            vec![10, 11, 12],
        ];

        let tree = MerkleTree::new(data.clone());

        assert!(!tree.root().is_empty());
        assert_eq!(tree.len(), 4);
    }

    #[test]
    fn test_merkle_proof() {
        let data = vec![
            vec![1, 2, 3],
            vec![4, 5, 6],
            vec![7, 8, 9],
            vec![10, 11, 12],
        ];

        let tree = MerkleTree::new(data.clone());
        let proof = tree.get_proof(0).unwrap();

        assert!(tree.verify_proof(&proof, &data[0]));
        assert!(!tree.verify_proof(&proof, &data[1]));
    }

    #[test]
    fn test_update_leaf() {
        let data = vec![vec![1, 2, 3], vec![4, 5, 6]];

        let mut tree = MerkleTree::new(data);
        let old_root = tree.root().to_vec();

        tree.update_leaf(0, &[7, 8, 9]);

        assert_ne!(tree.root(), old_root.as_slice());
    }
}
