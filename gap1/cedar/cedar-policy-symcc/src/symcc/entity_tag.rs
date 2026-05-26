/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */
use std::{collections::BTreeMap, ops::Deref};

use smol_str::SmolStr;

pub struct EntityTag<T>(pub BTreeMap<SmolStr, T>);

impl<T> Deref for EntityTag<T> {
    type Target = BTreeMap<SmolStr, T>;
    fn deref(&self) -> &Self::Target {
        &self.0
    }
}

impl<T> EntityTag<T> {
    pub fn mk(entity: T, tag: T) -> Self {
        Self(
            [("entity".into(), entity), ("tag".into(), tag)]
                .into_iter()
                .collect(),
        )
    }
}
