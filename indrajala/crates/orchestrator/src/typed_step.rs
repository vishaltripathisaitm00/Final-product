//! Type-safe step composition for agent planning and execution.
//!
//! Enforces type safety during graph composition so that invalid wiring
//! between agent inputs and outputs fails at compile time.

use async_trait::async_trait;

/// A type-safe step in an agent execution pipeline.
#[async_trait]
pub trait TypedStep<I, O> {
    type Error;
    async fn execute(&self, input: I) -> Result<O, Self::Error>;
}

/// Composes two typed steps together, feeding the output of the first into the second.
pub struct ComposeStep<A, B, I, M, O>
where
    A: TypedStep<I, M>,
    B: TypedStep<M, O>,
{
    pub first: A,
    pub second: B,
    _marker: std::marker::PhantomData<(I, M, O)>,
}

impl<A, B, I, M, O> ComposeStep<A, B, I, M, O>
where
    A: TypedStep<I, M>,
    B: TypedStep<M, O>,
{
    pub fn new(first: A, second: B) -> Self {
        Self {
            first,
            second,
            _marker: std::marker::PhantomData,
        }
    }
}

#[async_trait]
impl<A, B, I, M, O> TypedStep<I, O> for ComposeStep<A, B, I, M, O>
where
    A: TypedStep<I, M> + Send + Sync,
    B: TypedStep<M, O> + Send + Sync,
    I: Send + Sync + 'static,
    M: Send + Sync + 'static,
    O: Send + Sync + 'static,
    A::Error: Send + 'static,
    B::Error: Send + From<A::Error> + 'static,
{
    type Error = B::Error;

    async fn execute(&self, input: I) -> Result<O, Self::Error> {
        let mid = self.first.execute(input).await?;
        self.second.execute(mid).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct AddOne;

    #[async_trait]
    impl TypedStep<i32, i32> for AddOne {
        type Error = String;
        async fn execute(&self, input: i32) -> Result<i32, Self::Error> {
            Ok(input + 1)
        }
    }

    struct DoubleNum;

    #[async_trait]
    impl TypedStep<i32, i32> for DoubleNum {
        type Error = String;
        async fn execute(&self, input: i32) -> Result<i32, Self::Error> {
            Ok(input * 2)
        }
    }

    #[tokio::test]
    async fn test_typed_composition() {
        let add = AddOne;
        let dub = DoubleNum;
        let pipeline = ComposeStep::new(add, dub);
        let result = pipeline.execute(5).await.unwrap();
        assert_eq!(result, 12); // (5 + 1) * 2 = 12
    }
}
