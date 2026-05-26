use sqlparser::ast::{Expr, Query, SetExpr, Statement, Value};

#[derive(Debug, PartialEq)]
pub enum LogicalPlan {
    CreateTable {
        name: String,
    },
    Insert {
        table: String,
        id: String,
        vector: Vec<f32>,
        metadata: Option<String>,
    },
    Search {
        table: String,
        query_vector: Vec<f32>,
        limit: usize,
        filter: Option<String>,
    },
    Compact {
        table: String,
    },
    RetentionPolicy {
        table: String,
        interval: String,
    },
}

pub struct PlanBuilder;

impl PlanBuilder {
    pub fn build_from_sql(query: &str) -> Result<LogicalPlan, String> {
        let q = query.trim();
        let upper = q.to_uppercase();
        if upper.starts_with("VACUUM") || upper.starts_with("COMPACT") {
            let parts: Vec<&str> = q.split_whitespace().collect();
            if parts.len() >= 2 {
                let table = parts[1].trim_end_matches(';').to_string();
                return Ok(LogicalPlan::Compact { table });
            }
        }

        let stmts = crate::parser::parse_sql(query)?;
        if stmts.is_empty() {
            return Err("No statements found".to_string());
        }
        Self::build(stmts[0].clone())
    }

    pub fn build(stmt: Statement) -> Result<LogicalPlan, String> {
        match stmt {
            Statement::CreateTable { name, .. } => {
                let table_name = name.to_string();
                Ok(LogicalPlan::CreateTable { name: table_name })
            }
            Statement::Insert {
                table_name, source, ..
            } => {
                let table = table_name.to_string();
                let body = match source.as_ref().map(|s| &*s.body) {
                    Some(SetExpr::Values(values)) => values,
                    _ => return Err("Only VALUES inserts are supported".to_string()),
                };

                if body.rows.len() != 1 {
                    return Err("Only single row inserts are supported".to_string());
                }

                let row = &body.rows[0];
                if row.len() < 2 {
                    return Err("Insert requires at least id and vector".to_string());
                }

                let id = Self::extract_string(&row[0])?;
                let vector = Self::extract_vector(&row[1])?;
                let metadata = if row.len() > 2 {
                    Some(Self::extract_string(&row[2])?)
                } else {
                    None
                };

                Ok(LogicalPlan::Insert {
                    table,
                    id,
                    vector,
                    metadata,
                })
            }
            Statement::Query(query) => Self::build_query(*query),
            _ => Err(format!("Unsupported statement: {:?}", stmt)),
        }
    }

    fn build_query(query: Query) -> Result<LogicalPlan, String> {
        let select = match *query.body {
            SetExpr::Select(s) => s,
            _ => return Err("Only SELECT queries are supported".to_string()),
        };

        if select.from.is_empty() {
            return Err("FROM clause is required".to_string());
        }

        let table = select.from[0].relation.to_string();

        let limit = match query.limit {
            Some(Expr::Value(Value::Number(n, _))) => n.parse::<usize>().unwrap_or(10),
            _ => 10,
        };

        let mut query_vector = vec![];

        if !query.order_by.is_empty() {
            let order_expr = &query.order_by[0];
            match &order_expr.expr {
                Expr::BinaryOp { left: _, op, right } => {
                    let op_str = op.to_string();
                    // Some parser versions might format differently, check for basic pgvector ops
                    if op_str.contains("<->") || op_str.contains("<=>") || op_str.contains("<#>") {
                        query_vector = Self::extract_vector(right)?;
                    } else {
                        return Err(format!("Unsupported order by operator: {}", op_str));
                    }
                }
                _ => return Err("Unsupported ORDER BY expression".to_string()),
            }
        } else {
            return Err("ORDER BY vector distance is required for Search".to_string());
        }

        Ok(LogicalPlan::Search {
            table,
            query_vector,
            limit,
            filter: None,
        })
    }

    fn extract_string(expr: &Expr) -> Result<String, String> {
        match expr {
            Expr::Value(Value::SingleQuotedString(s)) => Ok(s.clone()),
            Expr::Value(Value::DoubleQuotedString(s)) => Ok(s.clone()),
            _ => Err("Expected string value".to_string()),
        }
    }

    fn extract_vector(expr: &Expr) -> Result<Vec<f32>, String> {
        match expr {
            Expr::Value(Value::SingleQuotedString(s))
            | Expr::Value(Value::DoubleQuotedString(s)) => {
                let trimmed = s.trim_matches(|c| c == '[' || c == ']');
                let mut vec = Vec::new();
                if trimmed.is_empty() {
                    return Ok(vec);
                }
                for part in trimmed.split(',') {
                    let val: f32 = part
                        .trim()
                        .parse()
                        .map_err(|_| format!("Invalid number in vector: {}", part))?;
                    vec.push(val);
                }
                Ok(vec)
            }
            Expr::Array(sqlparser::ast::Array { elem, .. }) => {
                let mut vec = Vec::new();
                for e in elem {
                    match e {
                        Expr::Value(Value::Number(n, _)) => {
                            let val: f32 = n
                                .parse()
                                .map_err(|_| format!("Invalid number in array: {}", n))?;
                            vec.push(val);
                        }
                        _ => return Err("Expected numbers in array".to_string()),
                    }
                }
                Ok(vec)
            }
            _ => Err(format!("Expected vector string or array, got {:?}", expr)),
        }
    }
}
