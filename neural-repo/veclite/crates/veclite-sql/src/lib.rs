pub mod executor;
pub mod parser;
pub mod planner;

pub use executor::{Executor, QueryResult};
pub use parser::parse_sql;
pub use planner::{LogicalPlan, PlanBuilder};

pub fn execute_query(db: &mut veclite_core::VecLite, query: &str) -> Result<QueryResult, String> {
    let plan = PlanBuilder::build_from_sql(query)?;
    Executor::execute(db, plan)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_insert() {
        let sql = "INSERT INTO memory VALUES ('doc_1', '[0.1, 0.2, 0.3]', '{\"tag\":\"note\"}')";
        let ast = parse_sql(sql).unwrap();
        let plan = PlanBuilder::build(ast[0].clone()).unwrap();

        assert_eq!(
            plan,
            LogicalPlan::Insert {
                table: "memory".to_string(),
                id: "doc_1".to_string(),
                vector: vec![0.1, 0.2, 0.3],
                metadata: Some("{\"tag\":\"note\"}".to_string()),
            }
        );
    }

    #[test]
    fn test_parse_search() {
        let sql = "SELECT * FROM memory ORDER BY vector <=> '[0.1, 0.2, 0.3]' LIMIT 5";
        let ast = parse_sql(sql).unwrap();
        let plan = PlanBuilder::build(ast[0].clone()).unwrap();

        assert_eq!(
            plan,
            LogicalPlan::Search {
                table: "memory".to_string(),
                query_vector: vec![0.1, 0.2, 0.3],
                limit: 5,
                filter: None,
            }
        );
    }

    #[test]
    fn test_parse_search_array() {
        let sql = "SELECT * FROM memory ORDER BY vector <=> ARRAY[0.1, 0.2, 0.3] LIMIT 5";
        let ast = parse_sql(sql).unwrap();
        let plan = PlanBuilder::build(ast[0].clone()).unwrap();

        assert_eq!(
            plan,
            LogicalPlan::Search {
                table: "memory".to_string(),
                query_vector: vec![0.1, 0.2, 0.3],
                limit: 5,
                filter: None,
            }
        );
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use tempfile::NamedTempFile;

    #[test]
    fn test_execute_query_integration() {
        let temp_file = NamedTempFile::new().unwrap();
        let path = temp_file.path();

        let mut db = veclite_core::VecLite::open(path).unwrap();

        // 1. Create table (should be ignored, returning empty Rows)
        let create_res = execute_query(
            &mut db,
            "CREATE TABLE memory (id VARCHAR, vector VECTOR(3))",
        )
        .unwrap();
        assert_eq!(create_res, QueryResult::Rows(vec![]));

        // 2. Insert vectors
        let insert_res1 = execute_query(
            &mut db,
            "INSERT INTO memory VALUES ('doc_1', '[0.1, 0.2, 0.3]')",
        )
        .unwrap();
        assert_eq!(
            insert_res1,
            QueryResult::Inserted {
                id: "doc_1".to_string()
            }
        );

        let insert_res2 = execute_query(
            &mut db,
            "INSERT INTO memory VALUES ('doc_2', '[0.9, 0.8, 0.7]', '{\"tag\":\"important\"}')",
        )
        .unwrap();
        assert_eq!(
            insert_res2,
            QueryResult::Inserted {
                id: "doc_2".to_string()
            }
        );

        // 3. Search
        let search_res = execute_query(
            &mut db,
            "SELECT * FROM memory ORDER BY vector <=> '[0.1, 0.25, 0.3]' LIMIT 1",
        )
        .unwrap();

        if let QueryResult::Rows(rows) = search_res {
            assert_eq!(rows.len(), 1);
            assert_eq!(rows[0].0, "doc_1"); // doc_1 is closer to [0.1, 0.25, 0.3]
        } else {
            panic!("Expected Rows result");
        }
    }
}
