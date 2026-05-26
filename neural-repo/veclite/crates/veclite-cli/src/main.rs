use anyhow::Result;
use clap::{Parser, Subcommand};
use veclite_db::VecLite;

#[derive(Parser)]
#[command(name = "veclite")]
#[command(about = "SQLite for vectors - Lightweight embedded vector database", long_about = None)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    Insert {
        db_path: String,
        id: String,
        vector: String,
        #[arg(short, long)]
        metadata: Option<String>,
    },
    Search {
        db_path: String,
        query: String,
        #[arg(short, long, default_value_t = 5)]
        k: usize,
    },
    Stats {
        db_path: String,
    },
    Serve {
        db_path: String,
        #[arg(short, long, default_value_t = 8080)]
        port: u16,
    },
    Sql {
        #[arg(long)]
        db: String,
        query: String,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();

    match &cli.command {
        Commands::Insert {
            db_path,
            id,
            vector,
            metadata,
        } => {
            let mut db = VecLite::open(db_path)?;
            let vec: Vec<f32> = serde_json::from_str(vector)?;
            let meta: Option<serde_json::Value> = match metadata {
                Some(s) => Some(serde_json::from_str(s)?),
                None => None,
            };
            db.insert(id, vec, meta)?;
            println!("Successfully inserted vector {}", id);
        }
        Commands::Search { db_path, query, k } => {
            let db = VecLite::open(db_path)?;
            let q_vec: Vec<f32> = serde_json::from_str(query)?;
            let results = db.search(&q_vec, *k)?;
            println!("Found {} results:", results.len());
            for r in results {
                let meta_str = match r.metadata {
                    Some(m) => m.to_string(),
                    None => "null".to_string(),
                };
                println!("- ID: {} (Score: {:.4}) Meta: {}", r.id, r.score, meta_str);
            }
        }
        Commands::Stats { db_path } => {
            let db = VecLite::open(db_path)?;
            let (num_records, file_size) = db.stats()?;
            println!("Database: {}", db_path);
            println!("Number of vectors: {}", num_records);
            println!("File size: {} bytes", file_size);
        }
        Commands::Serve { db_path, port } => {
            veclite_server::run_server(*port, db_path).await?;
        }
        Commands::Sql { db, query } => {
            let mut db_instance = VecLite::open(db)?;
            match veclite_sql::execute_query(&mut db_instance, query) {
                Ok(veclite_sql::QueryResult::Inserted { id }) => {
                    println!("Successfully inserted vector {}", id);
                }
                Ok(veclite_sql::QueryResult::Rows(rows)) => {
                    println!("Found {} results:", rows.len());
                    for (id, score) in rows {
                        println!("- ID: {} (Score: {:.4})", id, score);
                    }
                }
                Ok(veclite_sql::QueryResult::Ok) => {
                    println!("Ok");
                }
                Err(e) => {
                    eprintln!("Error executing query: {}", e);
                    std::process::exit(1);
                }
            }
        }
    }

    Ok(())
}
