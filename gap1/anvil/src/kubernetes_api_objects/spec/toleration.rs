use vstd::prelude::*;

verus! {

// TolerationView is the ghost type of Toleration.


pub struct TolerationView {}

impl TolerationView {
    pub open spec fn default() -> TolerationView {
        TolerationView {}
    }
}

}
