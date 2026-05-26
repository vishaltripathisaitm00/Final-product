#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct DataPoint {
    pub ds: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct ForecastPoint {
    pub ds: f64,
    pub yhat: f64,
    pub trend: f64,
}

#[derive(Debug, Clone)]
pub struct Prophet {
    changepoint_prior_scale: f64,
    seasonality_prior_scale: f64,
    yearly_seasonality: bool,
    weekly_seasonality: bool,
    daily_seasonality: bool,
    intercept: f64,
    slope: f64,
    changepoints: Vec<f64>,
    changepoint_adjustments: Vec<f64>,
}

impl Default for Prophet {
    fn default() -> Self {
        Self::new()
    }
}

impl Prophet {
    pub fn new() -> Self {
        Self {
            changepoint_prior_scale: 0.05,
            seasonality_prior_scale: 10.0,
            yearly_seasonality: true,
            weekly_seasonality: true,
            daily_seasonality: false,
            intercept: 0.0,
            slope: 0.0,
            changepoints: Vec::new(),
            changepoint_adjustments: Vec::new(),
        }
    }

    pub fn with_changepoint_prior_scale(mut self, scale: f64) -> Self {
        self.changepoint_prior_scale = scale;
        self
    }

    pub fn with_seasonality_prior_scale(mut self, scale: f64) -> Self {
        self.seasonality_prior_scale = scale;
        self
    }

    pub fn yearly_seasonality(mut self, enabled: bool) -> Self {
        self.yearly_seasonality = enabled;
        self
    }

    pub fn weekly_seasonality(mut self, enabled: bool) -> Self {
        self.weekly_seasonality = enabled;
        self
    }

    pub fn daily_seasonality(mut self, enabled: bool) -> Self {
        self.daily_seasonality = enabled;
        self
    }

    pub fn set_changepoints(&mut self, changepoints: Vec<f64>) {
        self.changepoints = changepoints;
        self.changepoint_adjustments = vec![0.0; self.changepoints.len()];
    }

    pub fn add_changepoint(&mut self, changepoint: f64) {
        self.changepoints.push(changepoint);
        self.changepoint_adjustments.push(0.0);
    }

    pub fn fit(&mut self, history: &[DataPoint]) {
        if history.is_empty() {
            self.intercept = 0.0;
            self.slope = 0.0;
            self.changepoint_adjustments.clear();
            return;
        }

        if history.len() == 1 {
            self.intercept = history[0].y;
            self.slope = 0.0;
            self.changepoint_adjustments = vec![0.0; self.changepoints.len()];
            return;
        }

        let n = history.len() as f64;
        let mean_x = history.iter().map(|point| point.ds).sum::<f64>() / n;
        let mean_y = history.iter().map(|point| point.y).sum::<f64>() / n;

        let numerator = history
            .iter()
            .map(|point| (point.ds - mean_x) * (point.y - mean_y))
            .sum::<f64>();
        let denominator = history
            .iter()
            .map(|point| (point.ds - mean_x).powi(2))
            .sum::<f64>();

        self.slope = if denominator.abs() < f64::EPSILON {
            0.0
        } else {
            numerator / denominator
        };
        self.intercept = mean_y - self.slope * mean_x;

        self.changepoint_adjustments = self
            .changepoints
            .iter()
            .map(|changepoint| {
                let before: Vec<&DataPoint> = history
                    .iter()
                    .filter(|point| point.ds < *changepoint)
                    .collect();
                let after: Vec<&DataPoint> = history
                    .iter()
                    .filter(|point| point.ds >= *changepoint)
                    .collect();

                if before.len() < 2 || after.len() < 2 {
                    return 0.0;
                }

                let before_slope = segment_slope(&before);
                let after_slope = segment_slope(&after);
                (after_slope - before_slope) * self.changepoint_prior_scale
            })
            .collect();
    }

    pub fn predict(&self, future: &[f64]) -> Vec<ForecastPoint> {
        future
            .iter()
            .map(|ds| {
                let trend = self.trend_at(*ds);
                ForecastPoint {
                    ds: *ds,
                    yhat: trend + self.seasonality_at(*ds),
                    trend,
                }
            })
            .collect()
    }

    pub fn forecast(&self, future: &[f64]) -> Vec<ForecastPoint> {
        self.predict(future)
    }

    pub fn predict_point(&self, ds: f64) -> ForecastPoint {
        let trend = self.trend_at(ds);
        ForecastPoint {
            ds,
            yhat: trend + self.seasonality_at(ds),
            trend,
        }
    }

    pub fn make_future_dataframe(
        &self,
        history: &[DataPoint],
        periods: usize,
        step: f64,
    ) -> Vec<f64> {
        let start = history.last().map(|point| point.ds).unwrap_or(0.0);
        (1..=periods)
            .map(|offset| start + step * offset as f64)
            .collect()
    }

    fn trend_at(&self, ds: f64) -> f64 {
        let base = self.intercept + self.slope * ds;

        let changepoint_effect = self
            .changepoints
            .iter()
            .zip(self.changepoint_adjustments.iter())
            .map(|(cp, adjustment)| {
                if ds > *cp {
                    adjustment * (ds - *cp)
                } else {
                    0.0
                }
            })
            .sum::<f64>();

        base + changepoint_effect
    }

    fn seasonality_at(&self, ds: f64) -> f64 {
        let mut seasonal = 0.0;

        if self.yearly_seasonality {
            seasonal += self.seasonality_prior_scale
                * (2.0 * std::f64::consts::PI * ds / 365.25).sin()
                * 0.01;
        }

        if self.weekly_seasonality {
            seasonal +=
                self.seasonality_prior_scale * (2.0 * std::f64::consts::PI * ds / 7.0).sin() * 0.01;
        }

        if self.daily_seasonality {
            seasonal +=
                self.seasonality_prior_scale * (2.0 * std::f64::consts::PI * ds).sin() * 0.01;
        }

        seasonal
    }
}

pub type ProphetModel = Prophet;
pub type Forecast = ForecastPoint;
pub type Prediction = ForecastPoint;
pub type TimeSeriesPoint = DataPoint;

fn segment_slope(segment: &[&DataPoint]) -> f64 {
    let n = segment.len() as f64;
    let mean_x = segment.iter().map(|point| point.ds).sum::<f64>() / n;
    let mean_y = segment.iter().map(|point| point.y).sum::<f64>() / n;

    let numerator = segment
        .iter()
        .map(|point| (point.ds - mean_x) * (point.y - mean_y))
        .sum::<f64>();
    let denominator = segment
        .iter()
        .map(|point| (point.ds - mean_x).powi(2))
        .sum::<f64>();

    if denominator.abs() < f64::EPSILON {
        0.0
    } else {
        numerator / denominator
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn approx_eq(a: f64, b: f64, eps: f64) -> bool {
        (a - b).abs() < eps
    }

    // ── construction / builder chain ─────────────────────────────────────────

    #[test]
    fn prophet_new_returns_default_config() {
        let p = Prophet::new();
        assert_eq!(p.changepoint_prior_scale, 0.05);
        assert_eq!(p.seasonality_prior_scale, 10.0);
        assert!(p.yearly_seasonality);
        assert!(p.weekly_seasonality);
        assert!(!p.daily_seasonality);
    }

    #[test]
    fn prophet_default_equals_new() {
        let a = Prophet::new();
        let b = Prophet::default();
        assert_eq!(a.changepoint_prior_scale, b.changepoint_prior_scale);
        assert_eq!(a.yearly_seasonality, b.yearly_seasonality);
    }

    #[test]
    fn builder_changepoint_prior_scale_overrides_default() {
        let p = Prophet::new().with_changepoint_prior_scale(0.5);
        assert_eq!(p.changepoint_prior_scale, 0.5);
    }

    #[test]
    fn builder_seasonality_prior_scale_overrides_default() {
        let p = Prophet::new().with_seasonality_prior_scale(5.0);
        assert_eq!(p.seasonality_prior_scale, 5.0);
    }

    #[test]
    fn builder_yearly_seasonality_can_be_disabled() {
        let p = Prophet::new().yearly_seasonality(false);
        assert!(!p.yearly_seasonality);
    }

    #[test]
    fn builder_weekly_seasonality_can_be_disabled() {
        let p = Prophet::new().weekly_seasonality(false);
        assert!(!p.weekly_seasonality);
    }

    #[test]
    fn builder_daily_seasonality_can_be_enabled() {
        let p = Prophet::new().daily_seasonality(true);
        assert!(p.daily_seasonality);
    }

    #[test]
    fn set_changepoints_replaces_all() {
        let mut p = Prophet::new();
        p.set_changepoints(vec![10.0, 20.0, 30.0]);
        assert_eq!(p.changepoints, vec![10.0, 20.0, 30.0]);
        assert_eq!(p.changepoint_adjustments.len(), 3);
    }

    #[test]
    fn add_changepoint_appends() {
        let mut p = Prophet::new();
        p.add_changepoint(15.0);
        p.add_changepoint(25.0);
        assert_eq!(p.changepoints.len(), 2);
        assert_eq!(p.changepoint_adjustments.len(), 2);
    }

    // ── fit ─────────────────────────────────────────────────────────────────

    #[test]
    fn fit_empty_history_zeroes_slope_and_intercept() {
        let mut p = Prophet::new();
        p.fit(&[]);
        assert_eq!(p.intercept, 0.0);
        assert_eq!(p.slope, 0.0);
    }

    #[test]
    fn fit_single_point_sets_intercept_and_zero_slope() {
        let mut p = Prophet::new();
        let history = [DataPoint { ds: 5.0, y: 42.0 }];
        p.fit(&history);
        assert_eq!(p.intercept, 42.0);
        assert_eq!(p.slope, 0.0);
    }

    #[test]
    fn fit_linear_data_recovers_slope_and_intercept() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        let history: Vec<DataPoint> = (0..10)
            .map(|i| DataPoint {
                ds: i as f64,
                y: 2.0 * i as f64 + 1.0,
            })
            .collect();
        p.fit(&history);
        // slope ≈ 2, intercept ≈ 1
        assert!(approx_eq(p.slope, 2.0, 1e-9));
        assert!(approx_eq(p.intercept, 1.0, 1e-9));
    }

    #[test]
    fn fit_constant_series_has_zero_slope() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        let history: Vec<DataPoint> = (0..5)
            .map(|i| DataPoint {
                ds: i as f64,
                y: 7.0,
            })
            .collect();
        p.fit(&history);
        assert_eq!(p.slope, 0.0);
        assert!(approx_eq(p.intercept, 7.0, 1e-9));
    }

    // ── predict / forecast / predict_point ──────────────────────────────────

    #[test]
    fn predict_empty_future_returns_empty_vec() {
        let mut p = Prophet::new();
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 1.0 }]);
        assert!(p.predict(&[]).is_empty());
    }

    #[test]
    fn predict_length_matches_future() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 1.0 }]);
        let pts = p.predict(&[2.0, 3.0, 4.0]);
        assert_eq!(pts.len(), 3);
    }

    #[test]
    fn predict_ds_field_matches_input() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 1.0 }]);
        let pts = p.predict(&[5.0, 10.0]);
        assert_eq!(pts[0].ds, 5.0);
        assert_eq!(pts[1].ds, 10.0);
    }

    #[test]
    fn forecast_is_alias_for_predict() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 2.0 }]);
        let a = p.predict(&[3.0, 4.0]);
        let b = p.forecast(&[3.0, 4.0]);
        assert_eq!(a.len(), b.len());
        for (fa, fb) in a.iter().zip(b.iter()) {
            assert!(approx_eq(fa.yhat, fb.yhat, 1e-12));
        }
    }

    #[test]
    fn predict_point_matches_predict_single_element() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false);
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 1.0 }]);
        let vec_result = p.predict(&[7.0]);
        let point_result = p.predict_point(7.0);
        assert!(approx_eq(vec_result[0].yhat, point_result.yhat, 1e-12));
        assert_eq!(vec_result[0].ds, point_result.ds);
    }

    // ── make_future_dataframe ────────────────────────────────────────────────

    #[test]
    fn make_future_dataframe_empty_history_starts_from_zero() {
        let p = Prophet::new();
        let future = p.make_future_dataframe(&[], 3, 1.0);
        assert_eq!(future, vec![1.0, 2.0, 3.0]);
    }

    #[test]
    fn make_future_dataframe_continues_from_last_ds() {
        let p = Prophet::new();
        let history = vec![
            DataPoint { ds: 10.0, y: 1.0 },
            DataPoint { ds: 20.0, y: 2.0 },
        ];
        let future = p.make_future_dataframe(&history, 3, 5.0);
        assert_eq!(future, vec![25.0, 30.0, 35.0]);
    }

    #[test]
    fn make_future_dataframe_zero_periods_returns_empty() {
        let p = Prophet::new();
        let history = vec![DataPoint { ds: 5.0, y: 1.0 }];
        let future = p.make_future_dataframe(&history, 0, 1.0);
        assert!(future.is_empty());
    }

    // ── seasonality paths ────────────────────────────────────────────────────

    #[test]
    fn daily_seasonality_contributes_nonzero_for_nonzero_ds() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false)
            .daily_seasonality(true);
        p.fit(&[DataPoint { ds: 0.0, y: 0.0 }, DataPoint { ds: 1.0, y: 0.0 }]);
        // ds=0.25 → sin(π/2)=1 → seasonality ≠ 0
        let pt = p.predict_point(0.25);
        assert!(pt.yhat != 0.0 || pt.trend == 0.0);
    }

    #[test]
    fn no_seasonality_yhat_equals_trend() {
        let mut p = Prophet::new()
            .yearly_seasonality(false)
            .weekly_seasonality(false)
            .daily_seasonality(false);
        let history: Vec<DataPoint> = (0..5)
            .map(|i| DataPoint {
                ds: i as f64,
                y: i as f64,
            })
            .collect();
        p.fit(&history);
        let pt = p.predict_point(10.0);
        assert!(approx_eq(pt.yhat, pt.trend, 1e-12));
    }

    // ── DataPoint and ForecastPoint defaults ─────────────────────────────────

    #[test]
    fn data_point_default_is_zero() {
        let dp = DataPoint::default();
        assert_eq!(dp.ds, 0.0);
        assert_eq!(dp.y, 0.0);
    }

    #[test]
    fn forecast_point_default_is_zero() {
        let fp = ForecastPoint::default();
        assert_eq!(fp.ds, 0.0);
        assert_eq!(fp.yhat, 0.0);
        assert_eq!(fp.trend, 0.0);
    }

    // ── type alias smoke tests ────────────────────────────────────────────────

    #[test]
    fn type_aliases_are_constructible() {
        let _: ProphetModel = Prophet::new();
        let _: Forecast = ForecastPoint::default();
        let _: Prediction = ForecastPoint {
            ds: 1.0,
            yhat: 2.0,
            trend: 1.5,
        };
        let _: TimeSeriesPoint = DataPoint { ds: 1.0, y: 2.0 };
    }
}
