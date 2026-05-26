#[allow(unused_imports)]
use std::cmp::Ordering;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BoundingBox {
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
}

impl BoundingBox {
    pub fn new(min_x: f64, min_y: f64, max_x: f64, max_y: f64) -> Self {
        Self {
            min_x,
            min_y,
            max_x,
            max_y,
        }
    }

    pub fn from_point(x: f64, y: f64) -> Self {
        Self {
            min_x: x,
            min_y: y,
            max_x: x,
            max_y: y,
        }
    }

    pub fn area(&self) -> f64 {
        (self.max_x - self.min_x) * (self.max_y - self.min_y)
    }

    pub fn contains(&self, other: &BoundingBox) -> bool {
        self.min_x <= other.min_x
            && self.min_y <= other.min_y
            && self.max_x >= other.max_x
            && self.max_y >= other.max_y
    }

    pub fn intersects(&self, other: &BoundingBox) -> bool {
        self.min_x <= other.max_x
            && self.max_x >= other.min_x
            && self.min_y <= other.max_y
            && self.max_y >= other.min_y
    }

    pub fn merge(&self, other: &BoundingBox) -> Self {
        Self {
            min_x: self.min_x.min(other.min_x),
            min_y: self.min_y.min(other.min_y),
            max_x: self.max_x.max(other.max_x),
            max_y: self.max_y.max(other.max_y),
        }
    }

    pub fn expanded_area(&self, other: &BoundingBox) -> f64 {
        let expanded = self.merge(other);
        expanded.area()
    }

    pub fn center_distance(&self, other: &BoundingBox) -> f64 {
        let cx1 = (self.min_x + self.max_x) / 2.0;
        let cy1 = (self.min_y + self.max_y) / 2.0;
        let cx2 = (other.min_x + other.max_x) / 2.0;
        let cy2 = (other.min_y + other.max_y) / 2.0;

        ((cx1 - cx2).powi(2) + (cy1 - cy2).powi(2)).sqrt()
    }
}

pub struct RTree<T> {
    root: Option<Box<Node<T>>>,
    max_entries: usize,
    min_entries: usize,
    size: usize,
}

struct Node<T> {
    bbox: BoundingBox,
    entries: Vec<Entry<T>>,
    is_leaf: bool,
}

enum Entry<T> {
    Leaf {
        bbox: BoundingBox,
        data: T,
    },
    Internal {
        bbox: BoundingBox,
        child: Box<Node<T>>,
    },
}

impl<T> RTree<T> {
    pub fn new() -> Self {
        Self::with_capacity(8)
    }

    pub fn with_capacity(max_entries: usize) -> Self {
        let max = max_entries.max(2);
        let min = max.div_ceil(2);

        Self {
            root: None,
            max_entries: max,
            min_entries: min,
            size: 0,
        }
    }

    pub fn insert(&mut self, bbox: BoundingBox, data: T) {
        let entry = Entry::Leaf { bbox, data };

        if self.root.is_none() {
            self.root = Some(Box::new(Node {
                bbox,
                entries: vec![entry],
                is_leaf: true,
            }));
            self.size = 1;
            return;
        }

        let root = self.root.take().unwrap();
        let (new_root, split_node) = self.insert_recursive(root, entry);

        if let Some(split) = split_node {
            let old_root = new_root;
            let split_bbox = split.bbox;

            let new_root_node = Node {
                bbox: old_root.bbox.merge(&split_bbox),
                entries: vec![
                    Entry::Internal {
                        bbox: old_root.bbox,
                        child: old_root,
                    },
                    Entry::Internal {
                        bbox: split_bbox,
                        child: split,
                    },
                ],
                is_leaf: false,
            };

            self.root = Some(Box::new(new_root_node));
        } else {
            self.root = Some(new_root);
        }

        self.size += 1;
    }

    pub fn search(&self, bbox: &BoundingBox) -> Vec<&T> {
        let mut results = Vec::new();

        if let Some(ref root) = self.root {
            self.search_recursive(root, bbox, &mut results);
        }

        results
    }

    pub fn nearest_neighbor(&self, point: (f64, f64)) -> Option<&T> {
        let point_bbox = BoundingBox::from_point(point.0, point.1);
        let mut best: Option<(f64, &T)> = None;

        if let Some(ref root) = self.root {
            self.nearest_recursive(root, &point_bbox, &mut best);
        }

        best.map(|(_, data)| data)
    }

    pub fn len(&self) -> usize {
        self.size
    }

    pub fn is_empty(&self) -> bool {
        self.size == 0
    }

    fn insert_recursive(
        &mut self,
        mut node: Box<Node<T>>,
        entry: Entry<T>,
    ) -> (Box<Node<T>>, Option<Box<Node<T>>>) {
        let entry_bbox = match &entry {
            Entry::Leaf { bbox, .. } => *bbox,
            Entry::Internal { bbox, .. } => *bbox,
        };

        if node.is_leaf {
            node.bbox = node.bbox.merge(&entry_bbox);
            node.entries.push(entry);

            if node.entries.len() <= self.max_entries {
                return (node, None);
            }

            return self.split_node(node);
        }

        let best_idx = self.choose_subtree(&node, &entry_bbox);

        let current_entry = node.entries.remove(best_idx);
        if let Entry::Internal { child, .. } = current_entry {
            let (new_child, split_child) = self.insert_recursive(child, entry);
            let updated_child_bbox = new_child.bbox;
            node.entries.insert(
                best_idx,
                Entry::Internal {
                    bbox: updated_child_bbox,
                    child: new_child,
                },
            );

            if let Some(split) = split_child {
                let split_bbox = split.bbox;
                node.entries.push(Entry::Internal {
                    bbox: split_bbox,
                    child: split,
                });

                if node.entries.len() > self.max_entries {
                    return self.split_node(node);
                }
            }
            node.bbox = self.compute_bbox(&node.entries);
        } else {
            node.entries.insert(best_idx, current_entry);
        }

        (node, None)
    }

    fn choose_subtree(&self, node: &Node<T>, entry_bbox: &BoundingBox) -> usize {
        let mut best_idx = 0;
        let mut min_enlargement = f64::INFINITY;

        for (i, entry) in node.entries.iter().enumerate() {
            let entry_area = match entry {
                Entry::Leaf { bbox, .. } => bbox,
                Entry::Internal { bbox, .. } => bbox,
            };

            let enlargement = entry_area.expanded_area(entry_bbox) - entry_area.area();

            if enlargement < min_enlargement {
                min_enlargement = enlargement;
                best_idx = i;
            }
        }

        best_idx
    }

    fn split_node(&mut self, mut node: Box<Node<T>>) -> (Box<Node<T>>, Option<Box<Node<T>>>) {
        let (group1, group2) = self.quadratic_split(&mut node.entries);

        let mut node2_bbox = group2[0].bbox();
        for entry in &group2[1..] {
            node2_bbox = node2_bbox.merge(&entry.bbox());
        }

        let node2 = Box::new(Node {
            bbox: node2_bbox,
            entries: group2,
            is_leaf: node.is_leaf,
        });

        let mut new_bbox = group1[0].bbox();
        for entry in &group1[1..] {
            new_bbox = new_bbox.merge(&entry.bbox());
        }

        node.bbox = new_bbox;
        node.entries = group1;

        (node, Some(node2))
    }

    #[allow(clippy::extend_with_drain)]
    fn quadratic_split(&self, entries: &mut Vec<Entry<T>>) -> (Vec<Entry<T>>, Vec<Entry<T>>) {
        let (seed1, seed2) = self.pick_seeds(entries);

        let mut group1 = vec![entries.remove(seed1.max(seed2))];
        let mut group2 = vec![entries.remove(seed1.min(seed2))];

        let mut bbox1 = group1[0].bbox();
        let mut bbox2 = group2[0].bbox();

        while !entries.is_empty() {
            if group1.len() + entries.len() == self.min_entries {
                group1.extend(entries.drain(..));
                break;
            }

            if group2.len() + entries.len() == self.min_entries {
                group2.extend(entries.drain(..));
                break;
            }

            let (idx, to_group1) = self.pick_next(entries, &bbox1, &bbox2);
            let entry = entries.remove(idx);

            if to_group1 {
                bbox1 = bbox1.merge(&entry.bbox());
                group1.push(entry);
            } else {
                bbox2 = bbox2.merge(&entry.bbox());
                group2.push(entry);
            }
        }

        (group1, group2)
    }

    fn pick_seeds(&self, entries: &[Entry<T>]) -> (usize, usize) {
        let mut max_waste = 0.0;
        let mut seeds = (0, 1);

        for i in 0..entries.len() {
            for j in (i + 1)..entries.len() {
                let bbox_i = entries[i].bbox();
                let bbox_j = entries[j].bbox();
                let merged = bbox_i.merge(&bbox_j);
                let waste = merged.area() - bbox_i.area() - bbox_j.area();

                if waste > max_waste {
                    max_waste = waste;
                    seeds = (i, j);
                }
            }
        }

        seeds
    }

    fn pick_next(
        &self,
        entries: &[Entry<T>],
        bbox1: &BoundingBox,
        bbox2: &BoundingBox,
    ) -> (usize, bool) {
        let mut max_diff = 0.0;
        let mut best_idx = 0;
        let mut to_group1 = true;

        for (i, entry) in entries.iter().enumerate() {
            let entry_bbox = entry.bbox();
            let d1 = bbox1.expanded_area(&entry_bbox) - bbox1.area();
            let d2 = bbox2.expanded_area(&entry_bbox) - bbox2.area();
            let diff = (d1 - d2).abs();

            if diff > max_diff {
                max_diff = diff;
                best_idx = i;
                to_group1 = d1 < d2;
            }
        }

        (best_idx, to_group1)
    }

    fn compute_bbox(&self, entries: &[Entry<T>]) -> BoundingBox {
        let mut bbox = entries[0].bbox();
        for entry in &entries[1..] {
            bbox = bbox.merge(&entry.bbox());
        }
        bbox
    }

    fn search_recursive<'a>(
        &'a self,
        node: &'a Node<T>,
        bbox: &BoundingBox,
        results: &mut Vec<&'a T>,
    ) {
        for entry in &node.entries {
            let entry_bbox = match entry {
                Entry::Leaf { bbox, .. } => bbox,
                Entry::Internal { bbox, .. } => bbox,
            };

            if entry_bbox.intersects(bbox) {
                match entry {
                    Entry::Leaf { data, .. } => {
                        results.push(data);
                    }
                    Entry::Internal { child, .. } => {
                        self.search_recursive(child, bbox, results);
                    }
                }
            }
        }
    }

    fn nearest_recursive<'a>(
        &'a self,
        node: &'a Node<T>,
        point: &BoundingBox,
        best: &mut Option<(f64, &'a T)>,
    ) {
        for entry in &node.entries {
            let entry_bbox = match entry {
                Entry::Leaf { bbox, .. } => bbox,
                Entry::Internal { bbox, .. } => bbox,
            };

            let dist = entry_bbox.center_distance(point);

            if let Some((best_dist, _)) = best {
                if dist > *best_dist {
                    continue;
                }
            }

            match entry {
                Entry::Leaf { data, .. } => {
                    if best.is_none() || dist < best.unwrap().0 {
                        *best = Some((dist, data));
                    }
                }
                Entry::Internal { child, .. } => {
                    self.nearest_recursive(child, point, best);
                }
            }
        }
    }
}

impl<T> Entry<T> {
    fn bbox(&self) -> BoundingBox {
        match self {
            Entry::Leaf { bbox, .. } => *bbox,
            Entry::Internal { bbox, .. } => *bbox,
        }
    }
}

impl<T> Default for RTree<T> {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_r_tree_insert_and_search() {
        let mut tree = RTree::new();

        tree.insert(BoundingBox::new(0.0, 0.0, 1.0, 1.0), "A");
        tree.insert(BoundingBox::new(2.0, 2.0, 3.0, 3.0), "B");
        tree.insert(BoundingBox::new(0.5, 0.5, 1.5, 1.5), "C");

        let results = tree.search(&BoundingBox::new(0.0, 0.0, 1.0, 1.0));
        assert!(!results.is_empty());
        assert!(results.contains(&&"A"));
    }

    #[test]
    fn test_r_tree_nearest_neighbor() {
        let mut tree = RTree::new();

        tree.insert(BoundingBox::new(0.0, 0.0, 1.0, 1.0), "A");
        tree.insert(BoundingBox::new(10.0, 10.0, 11.0, 11.0), "B");

        let nearest = tree.nearest_neighbor((0.5, 0.5));
        assert_eq!(nearest, Some(&"A"));
    }

    #[test]
    fn test_bounding_box_intersection() {
        let a = BoundingBox::new(0.0, 0.0, 2.0, 2.0);
        let b = BoundingBox::new(1.0, 1.0, 3.0, 3.0);
        let c = BoundingBox::new(5.0, 5.0, 6.0, 6.0);

        assert!(a.intersects(&b));
        assert!(!a.intersects(&c));
    }
}
