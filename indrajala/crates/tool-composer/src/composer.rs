use crate::decomposer::SubProblem;
use crate::pipeline::ToolPipeline;

pub struct ToolComposer;

impl ToolComposer {
    pub fn compose(name: &str, sub_problems: &[SubProblem]) -> Result<ToolPipeline, String> {
        if sub_problems.is_empty() {
            return Err("Cannot compose empty sub-problems list.".to_string());
        }

        let mut pipeline = ToolPipeline::new(name, sub_problems.to_vec());

        // Setup dependency links
        for step in sub_problems {
            for dep in &step.dependencies {
                pipeline.data_flow.insert(dep.clone(), step.id.clone());
            }
        }

        // Generate matching rollbacks
        pipeline.rollback_steps = sub_problems
            .iter()
            .rev()
            .map(|s| format!("rollback_{}", s.target_tool))
            .collect();

        Ok(pipeline)
    }
}
