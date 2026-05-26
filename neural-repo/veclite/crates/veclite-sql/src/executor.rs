use crate::planner::LogicalPlan;
use veclite_core::VecLite;

#[derive(Debug, PartialEq)]
pub enum QueryResult {
    Inserted { id: String },
    Rows(Vec<(String, f32)>),
    Ok,
}

pub struct Executor;

impl Executor {
    pub fn execute(db: &mut VecLite, plan: LogicalPlan) -> Result<QueryResult, String> {
        match plan {
            LogicalPlan::Insert {
                table: _,
                id,
                vector,
                metadata,
            } => {
                let meta_val = match metadata {
                    Some(m) => serde_json::from_str(&m)
                        .map_err(|e| format!("Invalid metadata JSON: {}", e))?,
                    None => None,
                };

                db.insert(&id, vector, meta_val)
                    .map_err(|e| e.to_string())?;
                Ok(QueryResult::Inserted { id })
            }
            LogicalPlan::Search {
                table: _,
                query_vector,
                limit,
                filter: _,
            } => {
                let results = db.search(&query_vector, limit).map_err(|e| e.to_string())?;
                let rows = results.into_iter().map(|r| (r.id, r.score)).collect();
                Ok(QueryResult::Rows(rows))
            }
            LogicalPlan::CreateTable { name: _ } => {
                // Ignore CreateTable for now as VecLite is single-file
                Ok(QueryResult::Rows(vec![]))
            }
            LogicalPlan::Compact { table: _ } => {
                println!("Compaction skipped");
                Ok(QueryResult::Ok)
            }
            LogicalPlan::RetentionPolicy {
                table: _,
                interval: _,
            } => Ok(QueryResult::Ok),
        }
    }
}
