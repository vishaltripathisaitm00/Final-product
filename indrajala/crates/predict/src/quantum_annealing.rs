use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuboProblem {
    pub linear: Vec<f64>,
    pub quadratic: Vec<Vec<f64>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnnealingConfig {
    pub iterations: usize,
    pub start_temperature: f64,
    pub end_temperature: f64,
}

impl Default for AnnealingConfig {
    fn default() -> Self {
        Self {
            iterations: 10_000,
            start_temperature: 5.0,
            end_temperature: 0.01,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnnealingSolution {
    pub assignment: Vec<bool>,
    pub energy: f64,
}

pub fn solve_qubo(problem: &QuboProblem, config: AnnealingConfig) -> AnnealingSolution {
    let n = problem.linear.len();
    if n == 0 {
        return AnnealingSolution {
            assignment: Vec::new(),
            energy: 0.0,
        };
    }

    let mut rng = XorShift64::new(0x9e37_79b9_7f4a_7c15 ^ n as u64);
    let mut current = (0..n)
        .map(|idx| problem.linear[idx] < 0.0)
        .collect::<Vec<_>>();
    let mut best = current.clone();
    let mut current_energy = energy(problem, &current);
    let mut best_energy = current_energy;
    let iterations = config.iterations.max(n * 8);
    let start = config
        .start_temperature
        .max(config.end_temperature.max(1e-9));
    let end = config.end_temperature.max(1e-9);

    for iter in 0..iterations {
        let progress = iter as f64 / iterations as f64;
        let temperature = start * (end / start).powf(progress);
        let bit = (rng.next_u64() as usize) % n;
        current[bit] = !current[bit];
        let next_energy = energy(problem, &current);
        let delta = next_energy - current_energy;
        let accept = delta <= 0.0 || rng.next_f64() < (-delta / temperature).exp();

        if accept {
            current_energy = next_energy;
            if current_energy < best_energy {
                best_energy = current_energy;
                best = current.clone();
            }
        } else {
            current[bit] = !current[bit];
        }
    }

    AnnealingSolution {
        assignment: best,
        energy: best_energy,
    }
}

pub fn energy(problem: &QuboProblem, assignment: &[bool]) -> f64 {
    let n = problem.linear.len().min(assignment.len());
    let mut total = 0.0;
    for i in 0..n {
        if assignment[i] {
            total += problem.linear[i];
        }
        for j in i + 1..n {
            if assignment[i] && assignment[j] {
                total += problem
                    .quadratic
                    .get(i)
                    .and_then(|row| row.get(j))
                    .copied()
                    .unwrap_or(0.0);
            }
        }
    }
    total
}

struct XorShift64 {
    state: u64,
}

impl XorShift64 {
    fn new(seed: u64) -> Self {
        Self { state: seed.max(1) }
    }

    fn next_u64(&mut self) -> u64 {
        let mut x = self.state;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.state = x;
        x
    }

    fn next_f64(&mut self) -> f64 {
        (self.next_u64() as f64 / u64::MAX as f64).clamp(0.0, 1.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_small_qubo() {
        let problem = QuboProblem {
            linear: vec![-1.0, -1.0],
            quadratic: vec![vec![0.0, 3.0], vec![0.0, 0.0]],
        };
        let solution = solve_qubo(
            &problem,
            AnnealingConfig {
                iterations: 200,
                ..Default::default()
            },
        );
        assert!(solution.energy <= -1.0);
    }
}
