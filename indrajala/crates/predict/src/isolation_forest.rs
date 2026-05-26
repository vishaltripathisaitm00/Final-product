use rand::seq::SliceRandom;
use rand::Rng;

const EULER_GAMMA: f64 = 0.577_215_664_901_532_9;

#[derive(Debug, Clone)]
enum IsolationTree {
    External {
        size: usize,
    },
    Internal {
        feature: usize,
        split: f64,
        left: Box<IsolationTree>,
        right: Box<IsolationTree>,
    },
}

#[derive(Debug, Clone)]
pub struct IsolationForest {
    trees: Vec<IsolationTree>,
    n_trees: usize,
    sample_size: usize,
}

impl Default for IsolationForest {
    fn default() -> Self {
        Self::new(100, 256)
    }
}

impl IsolationForest {
    pub fn new(n_trees: usize, sample_size: usize) -> Self {
        Self {
            trees: Vec::new(),
            n_trees,
            sample_size: sample_size.max(1),
        }
    }

    pub fn fit(&mut self, data: &[Vec<f64>]) {
        self.trees.clear();

        if data.is_empty() {
            return;
        }

        let mut rng = rand::thread_rng();
        let sample_size = self.sample_size.min(data.len()).max(1);
        let max_depth = (sample_size as f64).log2().ceil().max(1.0) as usize;

        for _ in 0..self.n_trees {
            let sample: Vec<Vec<f64>> = if sample_size >= data.len() {
                data.to_vec()
            } else {
                data.choose_multiple(&mut rng, sample_size)
                    .cloned()
                    .collect()
            };

            self.trees.push(build_tree(&sample, 0, max_depth, &mut rng));
        }
    }

    pub fn score(&self, point: &[f64]) -> f64 {
        self.anomaly_score(point)
    }

    pub fn anomaly_score(&self, point: &[f64]) -> f64 {
        if self.trees.is_empty() {
            return 0.0;
        }

        let avg_path_length = self
            .trees
            .iter()
            .map(|tree| path_length(tree, point, 0))
            .sum::<f64>()
            / self.trees.len() as f64;

        let normalizer = average_path_length(self.sample_size.max(2));
        if normalizer <= 0.0 {
            0.0
        } else {
            2.0_f64.powf(-avg_path_length / normalizer)
        }
    }

    pub fn score_samples(&self, data: &[Vec<f64>]) -> Vec<f64> {
        data.iter().map(|row| self.anomaly_score(row)).collect()
    }

    pub fn predict(&self, point: &[f64], threshold: f64) -> bool {
        self.anomaly_score(point) >= threshold
    }

    pub fn predict_batch(&self, data: &[Vec<f64>], threshold: f64) -> Vec<bool> {
        data.iter()
            .map(|row| self.predict(row, threshold))
            .collect()
    }

    pub fn trees(&self) -> usize {
        self.trees.len()
    }

    pub fn sample_size(&self) -> usize {
        self.sample_size
    }
}

pub type IsolationForestModel = IsolationForest;

fn build_tree(
    data: &[Vec<f64>],
    depth: usize,
    max_depth: usize,
    rng: &mut impl Rng,
) -> IsolationTree {
    if data.is_empty() || depth >= max_depth || data.len() <= 1 {
        return IsolationTree::External { size: data.len() };
    }

    let dimensions = data[0].len();
    if dimensions == 0 {
        return IsolationTree::External { size: data.len() };
    }

    let feature = rng.gen_range(0..dimensions);

    let mut min_value = f64::INFINITY;
    let mut max_value = f64::NEG_INFINITY;
    for row in data {
        let value = row[feature];
        min_value = min_value.min(value);
        max_value = max_value.max(value);
    }

    if !min_value.is_finite() || !max_value.is_finite() || min_value == max_value {
        return IsolationTree::External { size: data.len() };
    }

    let split = rng.gen_range(min_value..max_value);

    let left_data: Vec<Vec<f64>> = data
        .iter()
        .filter(|row| row[feature] < split)
        .cloned()
        .collect();
    let right_data: Vec<Vec<f64>> = data
        .iter()
        .filter(|row| row[feature] >= split)
        .cloned()
        .collect();

    if left_data.is_empty() || right_data.is_empty() {
        return IsolationTree::External { size: data.len() };
    }

    IsolationTree::Internal {
        feature,
        split,
        left: Box::new(build_tree(&left_data, depth + 1, max_depth, rng)),
        right: Box::new(build_tree(&right_data, depth + 1, max_depth, rng)),
    }
}

fn path_length(tree: &IsolationTree, point: &[f64], depth: usize) -> f64 {
    match tree {
        IsolationTree::External { size } => depth as f64 + average_path_length(*size),
        IsolationTree::Internal {
            feature,
            split,
            left,
            right,
        } => {
            if point.get(*feature).copied().unwrap_or_default() < *split {
                path_length(left, point, depth + 1)
            } else {
                path_length(right, point, depth + 1)
            }
        }
    }
}

fn average_path_length(n: usize) -> f64 {
    match n {
        0 | 1 => 0.0,
        2 => 1.0,
        _ => {
            let n = n as f64;
            2.0 * (n - 1.0).ln() + 2.0 * EULER_GAMMA - 2.0 * (n - 1.0) / n
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn isolation_forest_scores_batches_and_handles_empty_inputs() {
        let mut forest = IsolationForest::new(12, 8);
        assert_eq!(forest.sample_size(), 8);
        assert_eq!(forest.score(&[1.0]), 0.0);
        forest.fit(&[]);
        assert_eq!(forest.trees(), 0);

        let data = vec![
            vec![0.0, 0.0],
            vec![0.1, 0.0],
            vec![0.0, 0.1],
            vec![0.2, 0.1],
            vec![0.1, 0.2],
            vec![10.0, 10.0],
        ];
        forest.fit(&data);
        assert_eq!(forest.trees(), 12);
        let normal = forest.anomaly_score(&[0.1, 0.1]);
        let outlier = forest.anomaly_score(&[10.0, 10.0]);
        assert!(normal.is_finite());
        assert!(outlier.is_finite());
        assert!(outlier >= normal * 0.75);
        assert_eq!(forest.score_samples(&data).len(), data.len());
        assert_eq!(forest.predict_batch(&data, 0.0), vec![true; data.len()]);

        let mut constant = IsolationForest::default();
        constant.fit(&[vec![1.0], vec![1.0], vec![1.0]]);
        assert_eq!(constant.trees(), 100);
        assert!(constant.anomaly_score(&[1.0]).is_finite());
        assert_eq!(average_path_length(0), 0.0);
        assert_eq!(average_path_length(1), 0.0);
        assert_eq!(average_path_length(2), 1.0);
        assert!(average_path_length(8) > 1.0);
    }
}
