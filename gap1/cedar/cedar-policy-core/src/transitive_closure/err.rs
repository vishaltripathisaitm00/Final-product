/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use miette::Diagnostic;
use std::fmt::Debug;
use std::fmt::Display;
use thiserror::Error;

/// Error type for errors raised during transitive closure computation. This
/// error type is parametrized by a type `K` which is the type of a unique
/// identifier for graph nodes and the type returned by `get_key` on the
/// `TCNode` trait.
#[derive(Debug, Diagnostic, Error, PartialEq, Eq)]
pub enum TcError<K: Debug + Display> {
    /// Error raised when `TCComputation::EnforceAlreadyComputed` finds that the
    /// TC was in fact not already computed
    #[error("expected all transitive edges to exist, but `{}` -> `{}` and `{}` -> `{}` exists, while `{}` -> `{}` does not", .0.child, .0.parent, .0.parent, .0.grandparent, .0.child, .0.grandparent)]
    MissingTcEdge(MissingTcEdge<K>),
    /// Error raised when enforce_dag finds that the graph is not a DAG
    #[error("input graph has a cycle containing vertex `{}`", .0.vertex_with_loop)]
    HasCycle(HasCycle<K>),
}

impl<K: Debug + Display> TcError<K> {
    pub(crate) fn missing_tc_edge(child: K, parent: K, grandparent: K) -> Self {
        Self::MissingTcEdge(MissingTcEdge {
            child,
            parent,
            grandparent,
        })
    }

    pub(crate) fn has_cycle(vertex_with_loop: K) -> Self {
        Self::HasCycle(HasCycle { vertex_with_loop })
    }
}

/// Error raised when `TCComputation::EnforceAlreadyComputed` finds that the
/// TC was in fact not already computed
#[derive(Debug, PartialEq, Eq)]
pub struct MissingTcEdge<K> {
    child: K,
    parent: K,
    grandparent: K,
}

/// Error raised when enforce_dag finds that the graph is not a DAG
#[derive(Debug, PartialEq, Eq)]
pub struct HasCycle<K> {
    /// Because DAG enforcement can only be called after compute_tc/enforce_tc, a cycle will manifest as a vertex with a loop
    vertex_with_loop: K,
}

impl<K> HasCycle<K> {
    /// Graph vertex that contained a loop
    pub fn vertex_with_loop(&self) -> &K {
        &self.vertex_with_loop
    }
}

/// Type alias for convenience
pub type Result<T, K> = std::result::Result<T, TcError<K>>;
