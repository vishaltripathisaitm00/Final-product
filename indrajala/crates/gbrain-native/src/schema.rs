pub const MIGRATIONS: &[&str] = &[
    // 9 Core tables
    "DEFINE TABLE pages SCHEMAFULL;",
    "DEFINE FIELD source_id ON TABLE pages TYPE string;",
    "DEFINE FIELD slug ON TABLE pages TYPE string;",
    "DEFINE FIELD title ON TABLE pages TYPE string;",
    "DEFINE FIELD compiled_truth ON TABLE pages TYPE string;",
    "DEFINE FIELD timeline ON TABLE pages TYPE array;",
    "DEFINE FIELD frontmatter ON TABLE pages TYPE string;",
    "DEFINE FIELD emotional_weight ON TABLE pages TYPE decimal;",
    "DEFINE FIELD effective_date ON TABLE pages TYPE datetime;",
    "DEFINE TABLE content_chunks SCHEMAFULL;",
    "DEFINE FIELD page_id ON TABLE content_chunks TYPE string;",
    "DEFINE FIELD chunk_index ON TABLE content_chunks TYPE int;",
    "DEFINE FIELD chunk_text ON TABLE content_chunks TYPE string;",
    "DEFINE FIELD chunk_source ON TABLE content_chunks TYPE string;",
    "DEFINE TABLE links SCHEMAFULL;",
    "DEFINE FIELD from_page_id ON TABLE links TYPE string;",
    "DEFINE FIELD to_page_id ON TABLE links TYPE string;",
    "DEFINE FIELD link_type ON TABLE links TYPE string;",
    "DEFINE FIELD context ON TABLE links TYPE string;",
    "DEFINE FIELD link_source ON TABLE links TYPE string;",
    "DEFINE FIELD valid_from ON TABLE links TYPE datetime;",
    "DEFINE FIELD valid_until ON TABLE links TYPE option<datetime>;",
    "DEFINE TABLE timeline_entries SCHEMAFULL;",
    "DEFINE TABLE facts SCHEMAFULL;",
    "DEFINE TABLE code_edges SCHEMAFULL;",
    "DEFINE TABLE meetings SCHEMAFULL;",
    "DEFINE TABLE page_metadata SCHEMAFULL;",
    // 4 Enhancement tables
    "DEFINE TABLE concept_nodes SCHEMAFULL;",
    "DEFINE TABLE episodic_buffer SCHEMAFULL;",
    "DEFINE TABLE surfaced_intents SCHEMAFULL;",
    "DEFINE TABLE graph_versions SCHEMAFULL;",
];

pub fn get_migration_queries() -> Vec<String> {
    MIGRATIONS.iter().map(|q| q.to_string()).collect()
}
