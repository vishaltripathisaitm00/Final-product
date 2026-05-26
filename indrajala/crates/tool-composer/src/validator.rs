use crate::pipeline::ToolPipeline;
use std::collections::HashSet;

pub struct ToolValidator;

impl ToolValidator {
    pub fn validate(pipeline: &ToolPipeline) -> Result<(), String> {
        // 1. Dependency cycle validation (circular dependency check)
        let mut visited = HashSet::new();
        let mut rec_stack = HashSet::new();

        for step in &pipeline.steps {
            if Self::has_cycle(
                &step.sub_problem.id,
                pipeline,
                &mut visited,
                &mut rec_stack,
            ) {
                return Err(
                    "Circular dependency chain detected in tool execution graph!".to_string(),
                );
            }
        }

        // 2. Blast radius verification
        if pipeline.steps.len() > 10 {
            return Err(
                "Tool composition complexity exceeds maximum blast radius safety threshold."
                    .to_string(),
            );
        }

        Ok(())
    }

    fn has_cycle(
        node_id: &str,
        pipeline: &ToolPipeline,
        visited: &mut HashSet<String>,
        rec_stack: &mut HashSet<String>,
    ) -> bool {
        if rec_stack.contains(node_id) {
            return true;
        }
        if visited.contains(node_id) {
            return false;
        }

        visited.insert(node_id.to_string());
        rec_stack.insert(node_id.to_string());

        // Find downstream targets from data flow
        if let Some(step) = pipeline.steps.iter().find(|s| s.sub_problem.id == node_id) {
            for dep in &step.sub_problem.dependencies {
                if Self::has_cycle(dep, pipeline, visited, rec_stack) {
                    return true;
                }
            }
        }

        rec_stack.remove(node_id);
        false
    }
}
