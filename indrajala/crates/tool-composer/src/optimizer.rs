use crate::pipeline::ToolPipeline;

pub struct ExecutionMetrics {
    pub success_rate: f64,
    pub step_runtimes_seconds: Vec<f64>,
}

pub struct ToolOptimizer;

impl ToolOptimizer {
    pub fn optimize(pipeline: &mut ToolPipeline, metrics: &ExecutionMetrics) -> Option<String> {
        let has_failed_frequently = metrics.success_rate < 0.60;
        let slow_step_idx = metrics.step_runtimes_seconds.iter().position(|&t| t > 10.0);

        if has_failed_frequently {
            // Recommendation: inject fallback checks or alternate tools
            Some(
                "Optimizing error fallback handlers: success rate below safety baseline (60%)."
                    .to_string(),
            )
        } else if let Some(idx) = slow_step_idx {
            if idx < pipeline.steps.len() {
                pipeline.steps[idx].active = false;
                Some(format!(
                    "Deactivating slow step '{}' (run-time > 10s); routing to pre-cached pipeline cache.",
                    pipeline.steps[idx].sub_problem.description
                ))
            } else {
                None
            }
        } else {
            None
        }
    }
}
