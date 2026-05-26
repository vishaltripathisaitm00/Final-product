use serde::Serialize;
use simd_json::prelude::{ValueAsArray, ValueAsScalar, ValueObjectAccess};
use std::collections::VecDeque;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console)]
    fn log(s: &str);

    #[wasm_bindgen(js_namespace = Date)]
    fn now() -> f64;
}

#[wasm_bindgen(start)]
pub fn init() {
    set_panic_hook();
}

#[wasm_bindgen]
pub struct TimeSeriesAnalyzer {
    window_size: usize,
    buffer: VecDeque<f64>,
    sum: f64,
    sum_sq: f64,
}

#[wasm_bindgen]
impl TimeSeriesAnalyzer {
    #[wasm_bindgen(constructor)]
    pub fn new(window_size: usize) -> Self {
        Self {
            window_size,
            buffer: VecDeque::with_capacity(window_size),
            sum: 0.0,
            sum_sq: 0.0,
        }
    }

    pub fn push(&mut self, value: f64) {
        if self.buffer.len() >= self.window_size {
            if let Some(old) = self.buffer.pop_front() {
                self.sum -= old;
                self.sum_sq -= old * old;
            }
        }
        self.buffer.push_back(value);
        self.sum += value;
        self.sum_sq += value * value;
    }

    pub fn mean(&self) -> f64 {
        if self.buffer.is_empty() {
            0.0
        } else {
            self.sum / self.buffer.len() as f64
        }
    }

    pub fn variance(&self) -> f64 {
        let n = self.buffer.len() as f64;
        if n < 2.0 {
            0.0
        } else {
            let mean = self.mean();
            (self.sum_sq / n) - (mean * mean)
        }
    }

    pub fn std_dev(&self) -> f64 {
        self.variance().sqrt()
    }

    pub fn z_score(&self, value: f64) -> f64 {
        let mean = self.mean();
        let std = self.std_dev();
        if std == 0.0 {
            0.0
        } else {
            (value - mean) / std
        }
    }

    pub fn is_anomaly(&self, value: f64, threshold: f64) -> bool {
        self.z_score(value).abs() > threshold
    }

    pub fn forecast_linear(&self, steps: usize) -> Box<[f64]> {
        let n = self.buffer.len() as f64;
        if n < 2.0 {
            return vec![self.mean(); steps].into_boxed_slice();
        }

        let mean_x = (n - 1.0) / 2.0;
        let mean_y = self.mean();

        let mut num = 0.0;
        let mut den = 0.0;

        for (i, &y) in self.buffer.iter().enumerate() {
            let x = i as f64;
            num += (x - mean_x) * (y - mean_y);
            den += (x - mean_x) * (x - mean_x);
        }

        let slope = if den > 0.0 { num / den } else { 0.0 };
        let intercept = mean_y - slope * mean_x;

        let last_x = self.buffer.len() as f64;
        (0..steps)
            .map(|i| intercept + slope * (last_x + i as f64))
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn exponential_smooth(&self, alpha: f64) -> Box<[f64]> {
        if self.buffer.is_empty() {
            return Box::new([]);
        }

        let mut result = Vec::with_capacity(self.buffer.len());
        let mut s = *self.buffer.front().unwrap();

        for &y in self.buffer.iter() {
            s = alpha * y + (1.0 - alpha) * s;
            result.push(s);
        }

        result.into_boxed_slice()
    }

    pub fn moving_average(&self, window: usize) -> Box<[f64]> {
        if window == 0 || self.buffer.len() < window {
            return Box::new([]);
        }

        let mut result = Vec::with_capacity(self.buffer.len() - window + 1);
        let buf: Vec<_> = self.buffer.iter().copied().collect();

        for i in window..=buf.len() {
            let sum: f64 = buf[i - window..i].iter().sum();
            result.push(sum / window as f64);
        }

        result.into_boxed_slice()
    }

    pub fn detect_change_point(&self, min_distance: usize) -> i32 {
        if self.buffer.len() < min_distance * 2 {
            return -1;
        }

        let buf: Vec<_> = self.buffer.iter().copied().collect();
        let mut max_diff = 0.0;
        let mut cp = -1i32;

        for i in min_distance..(buf.len() - min_distance) {
            let left_mean: f64 = buf[i - min_distance..i].iter().sum::<f64>() / min_distance as f64;
            let right_mean: f64 =
                buf[i..i + min_distance].iter().sum::<f64>() / min_distance as f64;
            let diff = (right_mean - left_mean).abs();

            if diff > max_diff {
                max_diff = diff;
                cp = i as i32;
            }
        }

        cp
    }
}

#[wasm_bindgen]
pub struct LinearRegression {
    coefficients: Vec<f64>,
    intercept: f64,
    r_squared: f64,
}

#[wasm_bindgen]
impl LinearRegression {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            coefficients: Vec::new(),
            intercept: 0.0,
            r_squared: 0.0,
        }
    }

    pub fn fit(&mut self, x_data: &[f64], y_data: &[f64], features: usize) {
        if x_data.len() != y_data.len() * features || y_data.is_empty() {
            return;
        }

        let n = y_data.len() as f64;
        let mut xtx = vec![0.0; (features + 1) * (features + 1)];
        let mut xty = vec![0.0; features + 1];

        for i in 0..y_data.len() {
            xtx[0] += 1.0;
            xty[0] += y_data[i];

            for j in 0..features {
                let x_ij = x_data[i * features + j];
                xtx[j + 1] += x_ij;
                xtx[(j + 1) * (features + 1)] += x_ij;
                xty[j + 1] += x_ij * y_data[i];

                for k in 0..features {
                    xtx[(j + 1) * (features + 1) + (k + 1)] += x_ij * x_data[i * features + k];
                }
            }
        }

        let solution = solve_linear_system(&xtx, &xty);
        self.intercept = solution[0];
        self.coefficients = solution[1..].to_vec();

        let y_mean = y_data.iter().sum::<f64>() / n;
        let mut ss_tot = 0.0;
        let mut ss_res = 0.0;

        for i in 0..y_data.len() {
            let y_pred = self.predict_one(&x_data[i * features..(i + 1) * features]);
            ss_tot += (y_data[i] - y_mean).powi(2);
            ss_res += (y_data[i] - y_pred).powi(2);
        }

        self.r_squared = if ss_tot > 0.0 {
            1.0 - (ss_res / ss_tot)
        } else {
            0.0
        };
    }

    fn predict_one(&self, x: &[f64]) -> f64 {
        let mut pred = self.intercept;
        for (i, &xi) in x.iter().enumerate() {
            if i < self.coefficients.len() {
                pred += self.coefficients[i] * xi;
            }
        }
        pred
    }

    pub fn predict(&self, x_data: &[f64], features: usize) -> Box<[f64]> {
        let samples = x_data.len() / features;
        (0..samples)
            .map(|i| self.predict_one(&x_data[i * features..(i + 1) * features]))
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn get_coefficients(&self) -> Box<[f64]> {
        self.coefficients.clone().into_boxed_slice()
    }

    pub fn get_intercept(&self) -> f64 {
        self.intercept
    }

    pub fn get_r_squared(&self) -> f64 {
        self.r_squared
    }
}

impl Default for LinearRegression {
    fn default() -> Self {
        Self::new()
    }
}

fn solve_linear_system(a: &[f64], b: &[f64]) -> Vec<f64> {
    let n = b.len();
    let mut aug: Vec<Vec<f64>> = (0..n)
        .map(|i| {
            let mut row = vec![0.0; n + 1];
            for j in 0..n {
                row[j] = a[i * n + j];
            }
            row[n] = b[i];
            row
        })
        .collect();

    for i in 0..n {
        let mut max_row = i;
        let mut max_val = aug[i][i].abs();

        for (k, row) in aug.iter().enumerate().take(n).skip(i + 1) {
            if row[i].abs() > max_val {
                max_val = row[i].abs();
                max_row = k;
            }
        }

        aug.swap(i, max_row);

        if aug[i][i].abs() < 1e-10 {
            continue;
        }

        let div = aug[i][i];
        for value in aug[i].iter_mut().take(n + 1).skip(i) {
            *value /= div;
        }

        let pivot_row = aug[i].clone();
        for (k, row) in aug.iter_mut().enumerate().take(n) {
            if k != i {
                let factor = row[i];
                for (j, value) in row.iter_mut().enumerate().take(n + 1).skip(i) {
                    *value -= factor * pivot_row[j];
                }
            }
        }
    }

    aug.iter().map(|row| row[n]).collect()
}

#[wasm_bindgen]
pub struct AnomalyDetector {
    threshold: f64,
    min_samples: usize,
    samples: VecDeque<f64>,
    iqr_multiplier: f64,
}

#[wasm_bindgen]
impl AnomalyDetector {
    #[wasm_bindgen(constructor)]
    pub fn new(threshold: f64, min_samples: usize) -> Self {
        Self {
            threshold,
            min_samples,
            samples: VecDeque::with_capacity(min_samples * 2),
            iqr_multiplier: 1.5,
        }
    }

    pub fn set_iqr_multiplier(&mut self, multiplier: f64) {
        self.iqr_multiplier = multiplier;
    }

    pub fn add_sample(&mut self, value: f64) -> bool {
        self.samples.push_back(value);
        if self.samples.len() > self.min_samples * 2 {
            self.samples.pop_front();
        }

        if self.samples.len() < self.min_samples {
            return false;
        }

        self.is_anomaly(value)
    }

    pub fn is_anomaly(&self, value: f64) -> bool {
        if self.samples.len() < self.min_samples {
            return false;
        }

        let mut sorted: Vec<_> = self.samples.iter().copied().collect();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());

        let q1_idx = sorted.len() / 4;
        let q3_idx = sorted.len() * 3 / 4;
        let q1 = sorted[q1_idx];
        let q3 = sorted[q3_idx];
        let iqr = q3 - q1;

        let lower = q1 - self.iqr_multiplier * iqr;
        let upper = q3 + self.iqr_multiplier * iqr;

        value < lower || value > upper
    }

    pub fn detect_all(&self, values: &[f64]) -> Box<[u8]> {
        values
            .iter()
            .map(|&v| {
                let mut temp = self.clone();
                temp.add_sample(v);
                if temp.is_anomaly(v) {
                    1
                } else {
                    0
                }
            })
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn get_bounds(&self) -> Box<[f64]> {
        if self.samples.len() < self.min_samples {
            return vec![0.0, 0.0].into_boxed_slice();
        }

        let mut sorted: Vec<_> = self.samples.iter().copied().collect();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());

        let q1_idx = sorted.len() / 4;
        let q3_idx = sorted.len() * 3 / 4;
        let q1 = sorted[q1_idx];
        let q3 = sorted[q3_idx];
        let iqr = q3 - q1;

        vec![
            q1 - self.iqr_multiplier * iqr,
            q3 + self.iqr_multiplier * iqr,
        ]
        .into_boxed_slice()
    }
}

impl Clone for AnomalyDetector {
    fn clone(&self) -> Self {
        Self {
            threshold: self.threshold,
            min_samples: self.min_samples,
            samples: self.samples.clone(),
            iqr_multiplier: self.iqr_multiplier,
        }
    }
}

#[wasm_bindgen]
pub struct DataAggregator {
    buckets: Vec<Vec<f64>>,
    bucket_count: usize,
    time_window_ms: f64,
    last_flush: f64,
}

#[wasm_bindgen]
impl DataAggregator {
    #[wasm_bindgen(constructor)]
    pub fn new(bucket_count: usize, time_window_ms: f64) -> Self {
        Self {
            buckets: vec![Vec::new(); bucket_count],
            bucket_count,
            time_window_ms,
            last_flush: now(),
        }
    }

    pub fn add(&mut self, value: f64, bucket_index: usize) {
        if bucket_index < self.bucket_count {
            self.buckets[bucket_index].push(value);
        }
    }

    pub fn aggregate_mean(&self) -> Box<[f64]> {
        self.buckets
            .iter()
            .map(|b| {
                if b.is_empty() {
                    0.0
                } else {
                    b.iter().sum::<f64>() / b.len() as f64
                }
            })
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn aggregate_sum(&self) -> Box<[f64]> {
        self.buckets
            .iter()
            .map(|b| b.iter().sum())
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn aggregate_count(&self) -> Box<[u32]> {
        self.buckets
            .iter()
            .map(|b| b.len() as u32)
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn aggregate_percentile(&self, p: f64) -> Box<[f64]> {
        self.buckets
            .iter()
            .map(|b| {
                if b.is_empty() {
                    return 0.0;
                }
                let mut sorted = b.clone();
                sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
                let idx = ((sorted.len() as f64 - 1.0) * p / 100.0) as usize;
                sorted[idx.min(sorted.len() - 1)]
            })
            .collect::<Vec<_>>()
            .into_boxed_slice()
    }

    pub fn should_flush(&self) -> bool {
        now() - self.last_flush > self.time_window_ms
    }

    pub fn flush(&mut self) -> Result<JsValue, JsValue> {
        let result = self.buckets.clone();
        for b in &mut self.buckets {
            b.clear();
        }
        self.last_flush = now();
        serde_wasm_bindgen::to_value(&result)
            .map_err(|e| JsValue::from_str(&format!("Serialize error: {:?}", e)))
    }
}

#[wasm_bindgen]
pub struct JsonAnalytics;

#[wasm_bindgen]
impl JsonAnalytics {
    pub fn parse_metrics(json_str: &str) -> Result<JsValue, JsValue> {
        let mut buffer = json_str.as_bytes().to_vec();
        buffer.extend_from_slice(&[0u8; 64]);

        let value = simd_json::to_owned_value(&mut buffer)
            .map_err(|e| JsValue::from_str(&format!("Parse error: {:?}", e)))?;

        let metrics = MetricsResult {
            cpu: value.get("cpu").and_then(|v| v.as_f64()).unwrap_or(0.0),
            memory: value.get("memory").and_then(|v| v.as_f64()).unwrap_or(0.0),
            disk: value.get("disk").and_then(|v| v.as_f64()).unwrap_or(0.0),
            network_rx: value
                .get("network")
                .and_then(|v| v.get("rx"))
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
            network_tx: value
                .get("network")
                .and_then(|v| v.get("tx"))
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0),
        };

        serde_wasm_bindgen::to_value(&metrics)
            .map_err(|e| JsValue::from_str(&format!("Serialize error: {:?}", e)))
    }

    pub fn parse_time_series(json_str: &str, field: &str) -> Result<Box<[f64]>, JsValue> {
        let mut buffer = json_str.as_bytes().to_vec();
        buffer.extend_from_slice(&[0u8; 64]);

        let value = simd_json::to_owned_value(&mut buffer)
            .map_err(|e| JsValue::from_str(&format!("Parse error: {:?}", e)))?;

        let data = value
            .get("data")
            .and_then(|v| v.as_array())
            .ok_or_else(|| JsValue::from_str("No data array"))?;

        let values: Vec<f64> = data
            .iter()
            .filter_map(|item| item.get(field).and_then(|v| v.as_f64()))
            .collect();

        Ok(values.into_boxed_slice())
    }
}

#[derive(Serialize)]
struct MetricsResult {
    cpu: f64,
    memory: f64,
    disk: f64,
    network_rx: f64,
    network_tx: f64,
}

#[wasm_bindgen]
pub fn version() -> String {
    "0.1.0".to_string()
}

fn set_panic_hook() {
    #[cfg(feature = "console_error_panic_hook")]
    {
        use std::panic;
        panic::set_hook(Box::new(|info| {
            log(&format!("Panic: {:?}", info));
        }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_close(actual: f64, expected: f64) {
        assert!(
            (actual - expected).abs() < 1e-6,
            "expected {expected}, got {actual}"
        );
    }

    #[test]
    fn time_series_window_statistics_forecasts_and_change_points_are_stable() {
        let mut analyzer = TimeSeriesAnalyzer::new(4);
        assert_eq!(analyzer.mean(), 0.0);
        assert_eq!(analyzer.variance(), 0.0);
        assert_eq!(analyzer.z_score(10.0), 0.0);
        assert_eq!(analyzer.moving_average(2).len(), 0);

        for value in [1.0, 2.0, 3.0, 4.0, 5.0] {
            analyzer.push(value);
        }

        assert_close(analyzer.mean(), 3.5);
        assert_close(analyzer.variance(), 1.25);
        assert_close(analyzer.std_dev(), 1.25_f64.sqrt());
        assert!(analyzer.is_anomaly(8.0, 2.0));

        let forecast = analyzer.forecast_linear(3);
        assert_eq!(forecast.len(), 3);
        assert_close(forecast[0], 6.0);
        assert_close(forecast[2], 8.0);

        let smoothed = analyzer.exponential_smooth(0.5);
        assert_eq!(smoothed.len(), 4);
        assert_close(smoothed[0], 2.0);
        assert!(smoothed[3] > smoothed[0]);

        let moving = analyzer.moving_average(2);
        assert_eq!(&moving[..], &[2.5, 3.5, 4.5]);
        assert_eq!(analyzer.moving_average(0).len(), 0);

        let mut change = TimeSeriesAnalyzer::new(8);
        for value in [1.0, 1.1, 0.9, 1.0, 10.0, 10.2, 9.8, 10.1] {
            change.push(value);
        }
        assert_eq!(change.detect_change_point(2), 4);

        let mut flat = TimeSeriesAnalyzer::new(1);
        flat.push(42.0);
        assert_eq!(&flat.forecast_linear(2)[..], &[42.0, 42.0]);
        assert_eq!(flat.detect_change_point(2), -1);
    }

    #[test]
    fn linear_regression_fits_predicts_and_ignores_invalid_shapes() {
        let mut invalid = LinearRegression::new();
        invalid.fit(&[1.0, 2.0, 3.0], &[1.0, 2.0], 2);
        assert_eq!(invalid.get_coefficients().len(), 0);
        assert_eq!(invalid.predict(&[1.0, 2.0], 1).len(), 2);

        let mut regression = LinearRegression::new();
        let x = [0.0, 1.0, 2.0, 3.0];
        let y = [1.0, 3.0, 5.0, 7.0];
        regression.fit(&x, &y, 1);
        assert_close(regression.get_intercept(), 1.0);
        assert_close(regression.get_coefficients()[0], 2.0);
        assert!(regression.get_r_squared() > 0.999);

        let predicted = regression.predict(&[4.0, 5.0], 1);
        assert_close(predicted[0], 9.0);
        assert_close(predicted[1], 11.0);

        let mut multi = LinearRegression::default();
        let x = [1.0, 0.0, 0.0, 1.0, 2.0, 1.0, 3.0, 2.0];
        let y = [3.0, 4.0, 8.0, 12.0];
        multi.fit(&x, &y, 2);
        let predicted = multi.predict(&[4.0, 3.0], 2);
        assert!(predicted[0].is_finite());
    }

    #[test]
    fn anomaly_detector_reports_iqr_bounds_and_bulk_detection() {
        let mut detector = AnomalyDetector::new(2.0, 4);
        assert!(!detector.is_anomaly(100.0));
        assert_eq!(&detector.get_bounds()[..], &[0.0, 0.0]);

        for value in [10.0, 11.0, 10.5, 10.8] {
            assert!(!detector.add_sample(value));
        }
        let bounds = detector.get_bounds();
        assert!(bounds[0] < 10.0);
        assert!(bounds[1] > 11.0);

        assert!(detector.is_anomaly(30.0));
        detector.set_iqr_multiplier(3.0);
        assert!(!detector.is_anomaly(12.0));

        let flags = detector.detect_all(&[10.2, 9.8, 50.0]);
        assert_eq!(flags.len(), 3);
        assert_eq!(flags[2], 1);
    }

    // ── TimeSeriesAnalyzer: additional branch coverage ──────────────────────

    #[test]
    fn time_series_single_element_variance_is_zero() {
        let mut a = TimeSeriesAnalyzer::new(10);
        a.push(5.0);
        assert_close(a.variance(), 0.0);
        assert_close(a.std_dev(), 0.0);
    }

    #[test]
    fn time_series_z_score_zero_std_returns_zero() {
        // All identical values → std=0 → z_score must be 0 not NaN/inf.
        let mut a = TimeSeriesAnalyzer::new(4);
        for _ in 0..4 {
            a.push(7.0);
        }
        assert_close(a.z_score(7.0), 0.0);
        assert_close(a.z_score(100.0), 0.0);
    }

    #[test]
    fn time_series_is_anomaly_with_zero_std_always_false() {
        let mut a = TimeSeriesAnalyzer::new(4);
        for _ in 0..4 {
            a.push(3.0);
        }
        assert!(!a.is_anomaly(1000.0, 2.0));
    }

    #[test]
    fn time_series_window_evicts_oldest_value() {
        let mut a = TimeSeriesAnalyzer::new(3);
        a.push(1.0);
        a.push(2.0);
        a.push(3.0);
        // Push a fourth value: 1.0 should be evicted.
        a.push(9.0);
        assert_close(a.mean(), (2.0 + 3.0 + 9.0) / 3.0);
    }

    #[test]
    fn time_series_moving_average_window_larger_than_buffer_returns_empty() {
        let mut a = TimeSeriesAnalyzer::new(5);
        a.push(1.0);
        a.push(2.0);
        // Window (5) > buffer len (2) → empty result.
        assert_eq!(a.moving_average(5).len(), 0);
    }

    #[test]
    fn time_series_moving_average_window_equals_buffer_len_returns_one() {
        let mut a = TimeSeriesAnalyzer::new(4);
        for v in [2.0, 4.0, 6.0] {
            a.push(v);
        }
        let ma = a.moving_average(3);
        assert_eq!(ma.len(), 1);
        assert_close(ma[0], 4.0);
    }

    #[test]
    fn time_series_exponential_smooth_single_element() {
        let mut a = TimeSeriesAnalyzer::new(5);
        a.push(10.0);
        let smoothed = a.exponential_smooth(0.8);
        assert_eq!(smoothed.len(), 1);
        assert_close(smoothed[0], 10.0);
    }

    #[test]
    fn time_series_exponential_smooth_alpha_zero_preserves_initial() {
        let mut a = TimeSeriesAnalyzer::new(4);
        for v in [1.0, 2.0, 3.0, 4.0] {
            a.push(v);
        }
        let smoothed = a.exponential_smooth(0.0);
        // alpha=0: s_t = 0*y + 1*s_{t-1} → all equal to first value.
        for &s in smoothed.iter() {
            assert_close(s, 1.0);
        }
    }

    #[test]
    fn time_series_detect_change_point_insufficient_data() {
        let mut a = TimeSeriesAnalyzer::new(4);
        for v in [1.0, 2.0] {
            a.push(v);
        }
        assert_eq!(a.detect_change_point(2), -1);
    }

    #[test]
    fn time_series_forecast_zero_steps_returns_empty() {
        let mut a = TimeSeriesAnalyzer::new(4);
        for v in [1.0, 2.0, 3.0] {
            a.push(v);
        }
        let forecast = a.forecast_linear(0);
        assert_eq!(forecast.len(), 0);
    }

    #[test]
    fn time_series_forecast_with_zero_denominator_uses_mean() {
        // Single point → den=0 → slope=0 → all forecasts equal mean.
        let mut a = TimeSeriesAnalyzer::new(2);
        a.push(5.0);
        let forecast = a.forecast_linear(3);
        for &v in forecast.iter() {
            assert_close(v, 5.0);
        }
    }

    // ── LinearRegression: additional branch coverage ────────────────────────

    #[test]
    fn linear_regression_empty_y_data_is_no_op() {
        let mut reg = LinearRegression::new();
        reg.fit(&[], &[], 1);
        assert_eq!(reg.get_coefficients().len(), 0);
        assert_close(reg.get_intercept(), 0.0);
        assert_close(reg.get_r_squared(), 0.0);
    }

    #[test]
    fn linear_regression_constant_y_has_zero_r_squared() {
        let mut reg = LinearRegression::new();
        // y is constant → ss_tot=0 → r_squared branch returns 0.0.
        let x = [0.0, 1.0, 2.0, 3.0];
        let y = [5.0, 5.0, 5.0, 5.0];
        reg.fit(&x, &y, 1);
        assert_close(reg.get_r_squared(), 0.0);
    }

    #[test]
    fn linear_regression_predict_zero_samples_returns_empty() {
        let reg = LinearRegression::new();
        let result = reg.predict(&[], 1);
        assert_eq!(result.len(), 0);
    }

    #[test]
    fn linear_regression_get_coefficients_is_initially_empty() {
        let reg = LinearRegression::new();
        assert_eq!(reg.get_coefficients().len(), 0);
        assert_close(reg.get_intercept(), 0.0);
        assert_close(reg.get_r_squared(), 0.0);
    }

    #[test]
    fn linear_regression_predict_before_fit_uses_zero_intercept() {
        let reg = LinearRegression::new();
        let predictions = reg.predict(&[1.0, 2.0, 3.0], 1);
        // All predictions should be intercept (0.0) since no coefficients.
        for &p in predictions.iter() {
            assert_close(p, 0.0);
        }
    }

    // ── solve_linear_system: degenerate cases ───────────────────────────────

    #[test]
    fn solve_linear_system_singular_does_not_panic() {
        // All-zero matrix — pivot skipping path is exercised.
        let a = vec![0.0, 0.0, 0.0, 0.0];
        let b = vec![0.0, 0.0];
        let result = solve_linear_system(&a, &b);
        assert_eq!(result.len(), 2);
        // Results may be any finite values (or 0); just must not panic.
    }

    #[test]
    fn solve_linear_system_identity_returns_rhs() {
        // Identity matrix → solution equals b.
        let a = vec![1.0, 0.0, 0.0, 1.0];
        let b = vec![3.0, 7.0];
        let result = solve_linear_system(&a, &b);
        assert_close(result[0], 3.0);
        assert_close(result[1], 7.0);
    }

    // ── AnomalyDetector: additional branch coverage ─────────────────────────

    #[test]
    fn anomaly_detector_add_sample_below_min_samples_returns_false() {
        let mut det = AnomalyDetector::new(2.0, 5);
        for v in [1.0, 2.0, 3.0] {
            // Only 3 samples < min_samples(5) → add_sample returns false.
            assert!(!det.add_sample(v));
        }
    }

    #[test]
    fn anomaly_detector_buffer_capped_at_2x_min_samples() {
        let mut det = AnomalyDetector::new(2.0, 3);
        // Push 7 samples; buffer should cap at 2*3=6.
        for v in 0..7 {
            det.add_sample(v as f64);
        }
        assert_eq!(det.samples.len(), 6);
    }

    #[test]
    fn anomaly_detector_get_bounds_returns_two_elements() {
        let mut det = AnomalyDetector::new(2.0, 3);
        for v in [10.0, 20.0, 30.0] {
            det.add_sample(v);
        }
        let bounds = det.get_bounds();
        assert_eq!(bounds.len(), 2);
        assert!(bounds[0] <= bounds[1]);
    }

    #[test]
    fn anomaly_detector_detect_all_empty_input() {
        let det = AnomalyDetector::new(2.0, 4);
        let flags = det.detect_all(&[]);
        assert_eq!(flags.len(), 0);
    }

    #[test]
    fn anomaly_detector_clone_is_independent() {
        let mut det = AnomalyDetector::new(2.0, 4);
        for v in [1.0, 2.0, 3.0, 4.0] {
            det.add_sample(v);
        }
        let cloned = det.clone();
        det.set_iqr_multiplier(0.1);
        // Cloned should still have original multiplier of 1.5.
        assert!((cloned.iqr_multiplier - 1.5).abs() < 1e-9);
    }

    #[test]
    fn anomaly_detector_non_anomaly_within_iqr_bounds() {
        let mut det = AnomalyDetector::new(2.0, 4);
        for v in [10.0, 10.1, 10.2, 10.3] {
            det.add_sample(v);
        }
        // A value well within IQR bounds should not be anomaly.
        assert!(!det.is_anomaly(10.15));
    }
}
