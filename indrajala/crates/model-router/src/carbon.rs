//! # Carbon-Aware Model Router
//!
//! Evaluates grid carbon intensity (gCO2/kWh) and power draw (watts) across local and cloud providers.
//! Defer complex reasoning tasks to green zones or lower-capacity models during peak carbon intensity.

use prometheus::{register_counter, register_gauge_vec, Counter, GaugeVec};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tracing::warn;

lazy_static::lazy_static! {
    /// Tracks total carbon footprint of model inference runs: `indrajala_model_carbon_footprint_grams`
    pub static ref CARBON_FOOTPRINT: GaugeVec = register_gauge_vec!(
        "indrajala_model_carbon_footprint_grams",
        "Tracks the estimated carbon footprint of model execution in grams",
        &["model", "provider"]
    ).unwrap();

    /// Counts total complex tasks deferred to low carbon zones.
    pub static ref CARBON_DEFERRALS: Counter = register_counter!(
        "carbon_deferrals_total",
        "Total number of complex reasoning tasks deferred or routed to alternative lower-carbon zones"
    ).unwrap();
}

/// Dynamic carbon statistics for a datacenter zone.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZoneCarbonStat {
    pub zone_name: String,
    /// Carbon intensity of the grid in gCO2/kWh.
    pub carbon_intensity_g_co2_kwh: f64,
    /// Power usage effectiveness of the zone.
    pub pue: f64,
    /// Base cost index of executing models in this zone (scale 0.0 - 3.0)
    #[serde(default)]
    pub monetary_cost_index: f64,
    /// Base latency of the network interface in milliseconds
    #[serde(default)]
    pub base_latency_ms: f64,
}

/// Dynamic user-specified execution tradeoffs for multi-objective optimization.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InferenceRequirements {
    pub complexity: String,
    pub max_latency_ms: f64,
    pub carbon_weight: f64,
    pub cost_weight: f64,
    pub latency_weight: f64,
}

/// The Carbon-Aware routing decision model.
pub struct CarbonRouter {
    zone_stats: HashMap<String, ZoneCarbonStat>,
}

impl Default for CarbonRouter {
    fn default() -> Self {
        Self::new()
    }
}

impl CarbonRouter {
    /// Initialized with default cloud regions and local systems.
    pub fn new() -> Self {
        let mut stats = HashMap::new();
        stats.insert(
            "us-east-1".to_string(),
            ZoneCarbonStat {
                zone_name: "us-east-1".to_string(),
                carbon_intensity_g_co2_kwh: 415.0,
                pue: 1.2,
                monetary_cost_index: 2.5,
                base_latency_ms: 45.0,
            },
        );
        stats.insert(
            "eu-west-1".to_string(),
            ZoneCarbonStat {
                zone_name: "eu-west-1".to_string(),
                carbon_intensity_g_co2_kwh: 280.0,
                pue: 1.15,
                monetary_cost_index: 2.0,
                base_latency_ms: 120.0,
            },
        );
        stats.insert(
            "local-edge".to_string(),
            ZoneCarbonStat {
                zone_name: "local-edge".to_string(),
                carbon_intensity_g_co2_kwh: 120.0,
                pue: 1.05,
                monetary_cost_index: 0.5,
                base_latency_ms: 5.0,
            },
        );

        Self { zone_stats: stats }
    }

    /// Sets or updates grid intensity metrics dynamically.
    pub fn update_zone_stat(
        &mut self,
        zone: &str,
        intensity: f64,
        pue: f64,
        cost: f64,
        latency: f64,
    ) {
        self.zone_stats.insert(
            zone.to_string(),
            ZoneCarbonStat {
                zone_name: zone.to_string(),
                carbon_intensity_g_co2_kwh: intensity,
                pue,
                monetary_cost_index: cost,
                base_latency_ms: latency,
            },
        );
    }

    /// Computes carbon impact for an inference run.
    pub fn estimate_carbon_impact(
        &self,
        model: &str,
        provider: &str,
        watts: f64,
        duration_sec: f64,
        zone: &str,
    ) -> f64 {
        let stat = self
            .zone_stats
            .get(zone)
            .cloned()
            .unwrap_or(ZoneCarbonStat {
                zone_name: "unknown".to_string(),
                carbon_intensity_g_co2_kwh: 350.0,
                pue: 1.2,
                monetary_cost_index: 1.0,
                base_latency_ms: 10.0,
            });

        // Wh = watts * hours
        let energy_kwh = (watts * (duration_sec / 3600.0)) / 1000.0 * stat.pue;
        let g_co2 = energy_kwh * stat.carbon_intensity_g_co2_kwh;

        // Record metrics
        CARBON_FOOTPRINT
            .with_label_values(&[model, provider])
            .set(g_co2);

        g_co2
    }

    /// Evaluates if carbon intensity triggers routing changes.
    /// If carbon intensity > 400 gCO2/kWh: defer or shift complex tasks to green zones/simpler models.
    pub fn route_carbon_aware(
        &self,
        original_zone: &str,
        task_complexity: &str,
    ) -> (String, String) {
        let stat = self
            .zone_stats
            .get(original_zone)
            .cloned()
            .unwrap_or(ZoneCarbonStat {
                zone_name: "unknown".to_string(),
                carbon_intensity_g_co2_kwh: 350.0,
                pue: 1.2,
                monetary_cost_index: 1.0,
                base_latency_ms: 10.0,
            });

        if stat.carbon_intensity_g_co2_kwh > 400.0 && task_complexity == "complex" {
            CARBON_DEFERRALS.inc();
            warn!(
                "High grid carbon intensity in zone {} ({:.1} gCO2/kWh)! Rerouting complex task to low carbon local-edge.",
                original_zone, stat.carbon_intensity_g_co2_kwh
            );
            (
                "local-edge".to_string(),
                "Route deferred to solar green zone".to_string(),
            )
        } else {
            (
                original_zone.to_string(),
                "Route original zone maintained".to_string(),
            )
        }
    }

    /// Solves a dynamic multi-objective scalarization function to select the optimal
    /// zone matching the user's weighted carbon, cost, and latency constraints.
    pub fn route_multi_objective(&self, req: &InferenceRequirements) -> (String, f64) {
        let mut best_zone = "local-edge".to_string();
        let mut min_utility = f64::MAX;

        for (name, stat) in &self.zone_stats {
            // Latency hard constraint check
            if stat.base_latency_ms > req.max_latency_ms {
                continue;
            }

            // Normalize values to 0.0 - 1.0 scale to perform fair scalarization
            let norm_carbon = stat.carbon_intensity_g_co2_kwh / 500.0;
            let norm_cost = stat.monetary_cost_index / 3.0;
            let norm_latency = stat.base_latency_ms / 150.0;

            // Weighted sum utility (we want to minimize this score)
            let utility = (req.carbon_weight * norm_carbon)
                + (req.cost_weight * norm_cost)
                + (req.latency_weight * norm_latency);

            if utility < min_utility {
                min_utility = utility;
                best_zone = name.clone();
            }
        }

        (best_zone, min_utility)
    }
}
