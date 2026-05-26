use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MemberState {
    Alive,
    Suspect,
    Dead,
}

lazy_static::lazy_static! {
    static ref MEMBERSHIP: Mutex<HashMap<String, MemberState>> = Mutex::new(HashMap::new());
}

pub struct MemberList;

impl MemberList {
    pub fn update_member(node_id: &str, state: MemberState) {
        if let Ok(mut map) = MEMBERSHIP.lock() {
            map.insert(node_id.to_string(), state);
        }
    }

    pub fn get_member_state(node_id: &str) -> Option<MemberState> {
        if let Ok(map) = MEMBERSHIP.lock() {
            map.get(node_id).cloned()
        } else {
            None
        }
    }

    pub fn get_alive_members() -> Vec<String> {
        if let Ok(map) = MEMBERSHIP.lock() {
            map.iter()
                .filter(|(_, &state)| state == MemberState::Alive)
                .map(|(k, _)| k.clone())
                .collect()
        } else {
            vec![]
        }
    }

    pub fn gossip_tick() {
        // SWIM protocol cycle tick: pick random suspect nodes and update state.
        if let Ok(mut map) = MEMBERSHIP.lock() {
            for (_, state) in map.iter_mut() {
                if *state == MemberState::Suspect {
                    *state = MemberState::Dead;
                }
            }
        }
    }
}
