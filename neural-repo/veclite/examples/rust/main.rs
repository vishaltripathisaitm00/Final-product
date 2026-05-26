use serde_json::json;
use veclite_db::VecLite;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let db_path = "example_rust.vec";

    // Open database
    let mut db = VecLite::open(db_path)?;

    // Insert a vector
    let vec = vec![0.1, 0.5, 0.8];
    db.insert(
        "doc_1",
        vec.clone(),
        Some(json!({"type": "document", "content": "Rust example"})),
    )?;

    println!("Successfully inserted vector for doc_1.");

    // Perform a search
    let results = db.build_search(&vec).top_k(5).execute()?;

    println!("Search results:");
    for r in results {
        println!(" - Match: {} (Score: {:.4})", r.id, r.score);
    }

    Ok(())
}
