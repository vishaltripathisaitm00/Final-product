/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

use crate::validator::{json_schema, RawName};
use cool_asserts::assert_matches;

fn schema_with_unspecified() -> &'static str {
    r#"
{
    "entityTypes": {
        "Entity": {
            "shape": {
                "type": "Record",
                "attributes": {
                    "name": { "type": "String" }
                }
            }
        }
    },
    "actions": {
        "act1": {
            "appliesTo": {
                "principalTypes": ["Entity"],
                "resourceTypes": null
            }
        },
        "act2": {
            "appliesTo": {
                "principalTypes": null,
                "resourceTypes": ["Entity"]
            }
        },
        "act3": {
            "appliesTo": null
        }
    }
}
    "#
}

#[test]
fn unspecified_does_not_parse() {
    assert_matches!(
        serde_json::from_str::<json_schema::NamespaceDefinition<RawName>>(schema_with_unspecified()),
        Err(_)
    );
}
