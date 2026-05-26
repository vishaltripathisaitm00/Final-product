//! Stateful property test of the ReAct agent loop (Neural.md Phase 10).
//!
//! Built on the vendored `proptest-stateful` crate. The agent's behaviour is
//! modelled as a state machine — step count, per-tool call counts, and
//! working-context size — and `proptest-stateful` generates random operation
//! sequences, shrinks failures, and checks the blueprint's invariants after
//! every step:
//!
//! - no tool may be called more than `MAX_TOOL_REPEATS` times;
//! - the working context never exceeds `MAX_CONTEXT_CHARS`;
//! - every tool call produces a result.
//!
//! Context compaction (an operation that summarises history back down to a
//! small footprint) keeps the agent able to make progress indefinitely.

use std::collections::BTreeMap;
use std::time::Duration;

use async_trait::async_trait;
use proptest::prelude::*;
use proptest_stateful::{ModelState, ProptestStatefulConfig};

/// Invariant ceiling on the agent's working context.
const MAX_CONTEXT_CHARS: usize = 1_000;
/// A tool may not be called more than this many times in one run.
const MAX_TOOL_REPEATS: u32 = 3;
/// Characters a tool result contributes to the context.
const TOOL_RESULT_CHARS: usize = 100;
/// Characters a reasoning step contributes to the context.
const THINK_CHARS: usize = 40;
/// Context size a compaction step summarises history down to.
const COMPACT_TARGET: usize = 200;
/// The fixed tool set the agent may call.
const TOOLS: [&str; 3] = ["kubectl", "logs", "search"];

/// One step the agent can take.
#[derive(Clone, Debug)]
enum AgentOp {
    /// Call a named tool — appends a result to the context.
    CallTool(&'static str),
    /// A reasoning step — appends a short note to the context.
    Think,
    /// Summarise history, shrinking the context back down.
    Compact,
}

/// The runtime system-under-test: a simulated ReAct agent loop.
struct AgentLoop {
    context_chars: usize,
    tool_calls: BTreeMap<&'static str, u32>,
    results: usize,
}

impl AgentLoop {
    fn total_tool_calls(&self) -> usize {
        self.tool_calls.values().map(|count| *count as usize).sum()
    }
}

/// The model used for generation, shrinking, and postcondition checks.
#[derive(Clone, Debug, Default)]
struct AgentModel {
    context_chars: usize,
    tool_calls: BTreeMap<&'static str, u32>,
}

impl AgentModel {
    /// Projected context size after applying `op`.
    fn projected_context(&self, op: &AgentOp) -> usize {
        match op {
            AgentOp::CallTool(_) => self.context_chars + TOOL_RESULT_CHARS,
            AgentOp::Think => self.context_chars + THINK_CHARS,
            AgentOp::Compact => COMPACT_TARGET,
        }
    }

    fn tool_uses(&self, tool: &str) -> u32 {
        self.tool_calls.get(tool).copied().unwrap_or(0)
    }
}

#[async_trait(?Send)]
impl ModelState for AgentModel {
    type Operation = AgentOp;
    type RunContext = AgentLoop;

    fn op_generators<'a>(&self) -> Vec<impl Strategy<Value = Self::Operation> + use<'a>> {
        let mut ops = Vec::new();
        if self.context_chars + THINK_CHARS <= MAX_CONTEXT_CHARS {
            ops.push(Just(AgentOp::Think).boxed());
        }
        for tool in TOOLS {
            if self.tool_uses(tool) < MAX_TOOL_REPEATS
                && self.context_chars + TOOL_RESULT_CHARS <= MAX_CONTEXT_CHARS
            {
                ops.push(Just(AgentOp::CallTool(tool)).boxed());
            }
        }
        // Compaction is available whenever there is history to summarise; this
        // guarantees the generator is never empty even at a full context.
        if self.context_chars > COMPACT_TARGET {
            ops.push(Just(AgentOp::Compact).boxed());
        }
        ops
    }

    fn preconditions_met(&self, op: &Self::Operation) -> bool {
        if self.projected_context(op) > MAX_CONTEXT_CHARS {
            return false;
        }
        match op {
            AgentOp::Think => true,
            AgentOp::Compact => self.context_chars > COMPACT_TARGET,
            AgentOp::CallTool(tool) => self.tool_uses(tool) < MAX_TOOL_REPEATS,
        }
    }

    fn next_state(&mut self, op: &Self::Operation) {
        match op {
            AgentOp::Think => self.context_chars += THINK_CHARS,
            AgentOp::Compact => self.context_chars = COMPACT_TARGET,
            AgentOp::CallTool(tool) => {
                self.context_chars += TOOL_RESULT_CHARS;
                *self.tool_calls.entry(tool).or_insert(0) += 1;
            }
        }
    }

    async fn init_test_run(&self) -> Self::RunContext {
        AgentLoop {
            context_chars: 0,
            tool_calls: BTreeMap::new(),
            results: 0,
        }
    }

    async fn run_op(&self, op: &Self::Operation, ctxt: &mut Self::RunContext) {
        match op {
            AgentOp::Think => ctxt.context_chars += THINK_CHARS,
            AgentOp::Compact => ctxt.context_chars = COMPACT_TARGET,
            AgentOp::CallTool(tool) => {
                *ctxt.tool_calls.entry(tool).or_insert(0) += 1;
                ctxt.context_chars += TOOL_RESULT_CHARS;
                // Every tool call produces a result.
                ctxt.results += 1;
            }
        }
    }

    async fn check_postconditions(&self, ctxt: &mut Self::RunContext) {
        // Invariant 1: the working context never exceeds the ceiling.
        assert!(
            ctxt.context_chars <= MAX_CONTEXT_CHARS,
            "context overflowed: {} > {MAX_CONTEXT_CHARS}",
            ctxt.context_chars
        );
        // Invariant 2: no tool is called more than MAX_TOOL_REPEATS times.
        for (tool, count) in &ctxt.tool_calls {
            assert!(
                *count <= MAX_TOOL_REPEATS,
                "tool {tool} was called {count} times (limit {MAX_TOOL_REPEATS})"
            );
        }
        // Invariant 3: every tool call produced a result.
        assert_eq!(
            ctxt.results,
            ctxt.total_tool_calls(),
            "a tool call did not produce a result"
        );
        // The system-under-test tracks the model exactly.
        assert_eq!(ctxt.context_chars, self.context_chars);
        assert_eq!(ctxt.tool_calls, self.tool_calls);
    }

    async fn clean_up_test_run(&self, _ctxt: &mut Self::RunContext) {}
}

#[test]
fn react_agent_invariants_hold() {
    let config = ProptestStatefulConfig {
        min_ops: 5,
        max_ops: 30,
        test_case_timeout: Duration::from_secs(60),
        proptest_config: ProptestConfig::default(),
    };
    proptest_stateful::test::<AgentModel>(config);
}
