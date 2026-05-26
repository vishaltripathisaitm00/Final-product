## after reading this first create .md file and mentioned how can you achieved this to my product what are bestposible wyas and files repos and do you going to implement and modify do all anlysis what best suits to my indrajala esisting product  to completely achieve this using etailed which files and where do you gone changes and pick which repo from doc-repo folder and how you going to implement this in my product. then move to the implemenation.

## do think how can you bter achive this in my product use as refrance but you hav eto use repo listed below to acheive i have place all repo into my doc-repo for this prompt do this step by step and implement each feature in my product in better way which suits and help my product smooth and working. strctly followed the with no gap and error.




# INDRAJĀLA — AI-Driven Documentation & Report Generation Engine

## Master Consolidated Implementation Prompt (Zero‑Gap)

**You are a world‑class Rust systems architect and full‑stack AI engineer.**  
Your task is to implement a **fully autonomous, AI‑powered documentation and report generation engine** inside the INDRAJĀLA platform.

**Source Repositories Location:** All external dependencies are already cloned into the folder:

project-root/doc-repo/
├── lontar/ # Multi-format document engine (lib.rs)
├── ironpress/ # Pure Rust HTML/CSS/Markdown → PDF (GitHub: gastongouron/ironpress)
├── renderreport/ # Typst-based enterprise report engine (GitHub: casoon/renderreport)
├── office_oxide/ # Fastest DOCX/XLSX/PPTX I/O (GitHub: yfedoseev/office_oxide)
├── deepwiki-rs/ # AI-driven C4 architecture doc generator (GitHub: sopaco/deepwiki-rs)
├── likec4/ # Architecture-as-Code DSL + C4 diagrams (GitHub: likec4/likec4)
├── mermaid-rs/ # Pure Rust Mermaid → SVG renderer (GitHub: cmwright/mermaid-rs)
├── katana-canvas-forge/ # Diagram rendering + document export runtime (GitHub: HiroyukiFuruno/katana-canvas-forge)
├── ast-to-mermaid/ # Code → Mermaid diagram via Tree-sitter (GitHub: anatta-rs/ast-to-mermaid)
├── kreuzberg/ # Document intelligence — 88+ format ingestion (GitHub: nssuwan186-dev/kreuzberg)
├── react-print-pdf/ # React → PDF components (GitHub: OnedocLabs/react-print-pdf)
├── markdown-editor/ # React Markdown editor with live preview (GitHub: panukoss/markdown-editor)
├── readur/ # Document management UI (GitHub: readur/readur)
├── kroki/ # Unified diagram API — 20+ diagram types (GitHub: yuzutech/kroki)
└── papermake/ # Typst PDF generation (lib.rs)
text


**Target Product:** INDRAJĀLA (`project-root/indrajala/`) — a 45‑crate Rust workspace with a React/TypeScript frontend and Node.js BFF.

---

## 1. Capabilities to Implement

### 1.1 AI‑Triggered Document Generation

From the **Oracle Sidebar** (AI chat panel), users can request documents via natural language:

| User Says | What INDRAJĀLA Does |
|-----------|---------------------|
| *"Generate an HLD for my production cluster"* | Collects platform topology, generates C4 Context + Container diagrams, produces PDF with architecture overview |
| *"Create a compliance audit report for the last 24 hours"* | Gathers security-auditor findings, anomaly events, platform metrics; renders a structured audit PDF |
| *"Draw a C4 container diagram for the payment service"* | Analyzes codebase or platform topology for the payment service; generates C4 container diagram as SVG/PNG |
| *"Build a capacity planning report for the next 30 days"* | Runs `predict` crate forecasts; renders charts, tables, and recommendations via renderreport |
| *"Create an incident post-mortem for yesterday's outage"* | Fetches event logs, healing actions, timeline; generates structured post-mortem document |

### 1.2 Document Upload → AI Regeneration

Users upload any document (PDF, DOCX, XLSX, PPTX, MD, TXT, images via OCR) and:
1. INDRAJĀLA **extracts** full content, structure, and metadata.
2. The local LLM **understands** the document's purpose and content.
3. User provides an **instruction** (e.g., *"Summarize this into a one‑page PDF"*, *"Enrich with current cluster vulnerability data"*, *"Translate into a formal audit letter"*).
4. INDRAJĀLA **regenerates** a new document following the instruction, enhanced with live platform data, AI suggestions, and INDRAJĀLA branding (HoloNova theme).

### 1.3 Diagram Generation

- **C4 Architecture Diagrams** (Context, Container, Component, Code) auto‑generated from:
  - INDRAJĀLA's own source code (via `deepwiki-rs` analyzer patterns).
  - Any connected platform's topology (via `state-observer` + `scanopy` data).
- **Mermaid diagrams** (flowcharts, sequence, ERD, class, state) rendered via `mermaid-rs` (pure Rust, air‑gapped safe).
- **Extended diagram types** (PlantUML, GraphViz, D2, BPMN, etc.) via `kroki` API when connected.
- Diagrams embedded into documents as SVG or PNG.

### 1.4 Multi‑Format Export & Import

| Direction | Supported Formats | Engine Used |
|-----------|-------------------|-------------|
| **Export** | PDF | `ironpress` (Markdown/HTML→PDF, pure Rust) + `renderreport` (data‑heavy Typst reports) |
| **Export** | DOCX | `lontar` DOCX writer + `office_oxide` for ultra‑fast generation |
| **Export** | XLSX | `lontar` XLSX writer + `office_oxide` |
| **Export** | PPTX | `lontar` PPTX writer |
| **Export** | HTML | `lontar` HTML writer (self‑contained, inline CSS) |
| **Export** | Markdown | Direct export from AST |
| **Export** | TXT | Plain text extraction |
| **Export** | PNG/SVG | `mermaid-rs`, `katana-canvas-forge` |
| **Import** | 88+ formats | `kreuzberg` extraction engine (PDF, DOCX, XLSX, PPTX, images+OCR, etc.) |

### 1.5 Enterprise‑Grade Report Components

Reports include (via `renderreport` component system):
- ScoreCards, Sparklines, Gauges, Crosstabs
- Bar/Pie/Line charts
- Barcodes (QR, Data Matrix, PDF417, Code128)
- Tables with sorting and pagination
- Findings with severity badges
- Headers, footers, page numbers, table of contents

---

## 2. Architecture Integration

### 2.1 New Rust Crate: `crates/documentation`

crates/documentation/
├── Cargo.toml
├── src/
│ ├── lib.rs # Public API, re-exports
│ ├── engine.rs # DocumentEngine: orchestrates generation & regeneration
│ ├── ai_pipeline.rs # AI‑driven workflows (triggered from ReAct agent)
│ ├── ingestion/
│ │ ├── mod.rs
│ │ ├── kreuzberg.rs # Multi‑format import wrapper
│ │ └── ocr.rs # OCR integration (optional, air‑gapped fallback)
│ ├── formats/
│ │ ├── mod.rs
│ │ ├── pdf.rs # ironpress + renderreport backends
│ │ ├── docx.rs # lontar + office_oxide backends
│ │ ├── xlsx.rs # lontar + office_oxide backends
│ │ ├── pptx.rs # lontar backend
│ │ ├── html.rs # lontar HTML writer
│ │ ├── markdown.rs # pulldown‑cmark processing
│ │ └── txt.rs # Plain text extractor
│ ├── diagrams/
│ │ ├── mod.rs
│ │ ├── mermaid.rs # mermaid-rs: Mermaid definition → SVG
│ │ ├── c4.rs # C4 model generator (deepwiki-rs logic ported)
│ │ ├── likec4.rs # LikeC4 DSL parser & interactive model builder
│ │ ├── kroki.rs # Kroki REST client (connected mode only)
│ │ └── canvas_forge.rs # katana-canvas-forge rendering runtime
│ ├── templates/
│ │ ├── mod.rs
│ │ ├── typst_templates/ # .typ files for renderreport
│ │ ├── html_templates/ # HTML/CSS templates for ironpress
│ │ └── tera_templates/ # Tera templates for lontar
│ ├── models/
│ │ ├── mod.rs
│ │ ├── document.rs # Unified Document AST
│ │ ├── section.rs # Section types (Heading, Paragraph, Table, Diagram, Chart, Barcode)
│ │ ├── diagram.rs # Diagram definition model
│ │ └── template.rs # Template metadata
│ └── storage/
│ ├── mod.rs
│ └── surrealdb.rs # CRUD for templates, documents, history
text


### 2.2 Dependencies (in `Cargo.toml`)

```toml
[package]
name = "documentation"
version = "0.1.0"
edition = "2024"

[dependencies]
# Multi-format document engine (write once, render everywhere)
lontar = { version = "0.1", features = ["docx", "pdf", "html", "md", "txt", "template", "xlsx", "pptx"] }

# Pure Rust Markdown/HTML → PDF (air-gapped, no browser, 4000x faster than Chrome)
ironpress = "1.4"

# Data-driven enterprise report engine (Typst-based)
renderreport = "0.1"

# Fastest Office document I/O (100x faster than python-docx/openpyxl)
office_oxide = "0.1"

# Pure Rust Mermaid → SVG (air-gapped safe)
mermaid-rs = "0.1"

# Markdown parser
pulldown-cmark = "0.12"

# Template engine (for lontar Tera templates)
tera = "1"

# Diagram rendering runtime
katana-canvas-forge = "0.1"

# Existing INDRAJĀLA dependencies
tokio = "1"
axum = "0.8"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
heed = "0.20"
surrealdb = "2"
tracing = "0.1"
uuid = { version = "1", features = ["v4"] }
thiserror = "2"

2.3 AI Integration Points (Modifications to Existing Crates)
Existing Crate	New Functionality
crates/agents/src/tools.rs	Add GenerateDocumentTool and RegenerateDocumentTool — the ReAct loop calls these when user requests documents
crates/narada/src/intents.rs	Add intent classifications: GenerateHLD, GenerateLLD, GenerateReport, GenerateDiagram, RegenerateDocument, ImportDocument
crates/orchestrator/src/domain_agents/	Create DocumentGenerationAgent as a domain agent; handles multi‑step document creation (fetch data → build AST → render → store)
crates/oracle/src/streaming.rs	Stream document generation progress via SSE: "Collecting platform topology…", "Generating C4 diagram…", "Assembling PDF…", "Done"
crates/model-router/src/router.rs	When document regeneration requires LLM enhancement, route to best available model (local GGUF or cloud)
crates/storage/	SurrealDB tables for templates, generated documents, and regeneration history
crates/web/src/routes/	New REST endpoints for document generation, upload/regenerate, import, export, download
3. REST API Design

All endpoints under /api/docs.
Method	Endpoint	Purpose
POST	/api/docs/generate	Generate document from template + parameters. Body: {template: String, format: String, params: Object}
POST	/api/docs/generate-from-chat	Internal — called by the agent. Body: {goal: String, chat_context: Object} → returns async job ID
POST	/api/docs/upload-and-regenerate	Multipart upload + JSON {instruction: String, output_format: String} → regenerated doc
GET	/api/docs/jobs/:id	Job status (with optional SSE stream for progress)
GET	/api/docs/jobs/:id/stream	SSE endpoint for live generation progress
GET	/api/docs/templates	List available templates
POST	/api/docs/templates	Upload custom template
POST	/api/docs/import	Import document for extraction only (returns extracted content as JSON)
POST	/api/docs/export	Export an existing Document AST to specified format
GET	/api/docs/:id/download	Download generated document file
GET	/api/docs/:id/preview	Inline preview (HTML or first page PNG)
GET	/api/docs/history	Paginated list of generated documents
DELETE	/api/docs/:id	Delete document
POST	/api/diagrams/render	Render diagram (Mermaid/PlantUML/C4 → SVG/PNG). Body: {source: String, type: String, format: String}
4. Frontend Components (React)
text

ui/aether/src/components/documentation/
├── DocGenerator.tsx              # Main trigger page: select template, configure, generate
├── DocEditor.tsx                 # Rich Markdown editor with live preview (from markdown-editor)
├── DiagramCanvas.tsx             # Interactive C4 diagram viewer (LikeC4 React components)
├── LivePreview.tsx               # Browser‑side PDF preview (ironpress WASM if available)
├── ExportPanel.tsx               # Format selector + download button
├── UploadRegenerator.tsx         # Drag‑drop upload → AI instruction → regenerated doc download
├── TemplateBrowser.tsx           # Browse & select document templates
├── ArchDocGenerator.tsx          # One‑click C4 generation from codebase/platform
├── DocHistory.tsx                # Table of past documents with preview, download, delete
└── DocChatIntegration.tsx        # Oracle Sidebar extension: natural language doc triggers

5. Data Flow for Key Scenarios
Scenario A: User asks Oracle to generate an HLD
text

User types: "Generate HLD for the production cluster"
  │
  ▼
narada classifies intent → GenerateHLD
  │
  ▼
ReAct loop spawns DocumentGenerationAgent
  │
  ▼
Agent collects data:
  - Platform topology (nodes, pods, services, mesh) via state-observer
  - Cluster metrics snapshot via predict crate
  │
  ▼
Agent converts topology to C4 model:
  - Uses deepwiki-rs analysis logic (ported into diagrams/c4.rs)
  - Builds LikeC4 DSL from topology
  │
  ▼
Agent selects "HLD" template from SurrealDB
  │
  ▼
Builds Document AST:
  - Section: Overview
  - Section: Context Diagram (C4 Level 1) → rendered via mermaid-rs → SVG
  - Section: Container Diagram (C4 Level 2) → rendered via mermaid-rs → SVG
  - Section: Key Metrics (tables + sparklines via renderreport)
  │
  ▼
Exports to PDF via ironpress (Markdown→PDF pipeline)
  │
  ▼
Saves document to SurrealDB, streams progress to UI
  │
  ▼
Oracle Sidebar displays download link

Scenario B: User uploads PDF + asks for regeneration
text

User drags PDF into UploadRegenerator.tsx
User writes: "Add a risk assessment section based on current cluster vulnerabilities"
  │
  ▼
Frontend sends: POST /api/docs/upload-and-regenerate
  Body: {file: multipart, instruction: "...", output_format: "pdf"}
  │
  ▼
Backend receives file → kreuzberg extracts:
  - Full text, structure, tables, metadata
  │
  ▼
Extracted content + user instruction → fed to local LLM (braincore)
  LLM prompt: "Original document: {content}\n\nInstruction: {instruction}
              \n\nProduce an improved document with the following structure..."
  │
  ▼
LLM generates updated content (JSON matching Document AST)
  Includes:
  - Original content restructured
  - New risk assessment section with live vulnerability scan results
  - Risk scores, remediation suggestions from security-auditor
  │
  ▼
Document AST → rendered to PDF (ironpress for text, renderreport for data sections)
  │
  ▼
Saved to SurrealDB, returned for download

Scenario C: Scheduled report generation
text

User defines cron via Automation Panel:
  "Every Monday 8am, generate capacity report for all clusters, email to ops@company.com"
  │
  ▼
turnkeeper triggers the job
  │
  ▼
Agent runs report pipeline:
  1. Collects metrics from all connected platforms
  2. Runs predictive analytics (forecast next 30 days)
  3. Builds Document AST with charts, tables, recommendations
  4. Exports to PDF
  5. Emails via BFF SMTP module
  │
  ▼
Report saved to document history

6. Database Schema (SurrealDB)
sql

-- Document templates
DEFINE TABLE templates SCHEMAFULL;
DEFINE FIELD name ON templates TYPE string;
DEFINE FIELD category ON templates TYPE string;    -- "hld", "lld", "audit", "report", "diagram"
DEFINE FIELD engine ON templates TYPE string;       -- "typst", "tera", "markdown", "html"
DEFINE FIELD source ON templates TYPE string;       -- template content
DEFINE FIELD description ON templates TYPE string;
DEFINE FIELD created_at ON templates TYPE datetime DEFAULT time::now();
DEFINE FIELD updated_at ON templates TYPE datetime;

-- Generated documents
DEFINE TABLE documents SCHEMAFULL;
DEFINE FIELD title ON documents TYPE string;
DEFINE FIELD template_id ON documents TYPE record(templates) DEFAULT NULL;
DEFINE FIELD format ON documents TYPE string;       -- "pdf", "docx", "html", "md", "txt", "pptx", "xlsx"
DEFINE FIELD status ON documents TYPE string;       -- "draft", "generating", "ready", "error"
DEFINE FIELD file_path ON documents TYPE string;    -- path in doc store
DEFINE FIELD file_size ON documents TYPE int;
DEFINE FIELD pages ON documents TYPE int DEFAULT 0;
DEFINE FIELD document_ast ON documents TYPE object; -- full AST for re-export
DEFINE FIELD generated_by ON documents TYPE string; -- "user", "agent", "scheduled"
DEFINE FIELD created_by ON documents TYPE string;
DEFINE FIELD created_at ON documents TYPE datetime DEFAULT time::now();

-- Document regeneration history
DEFINE TABLE doc_regenerations SCHEMAFULL;
DEFINE FIELD original_doc_id ON doc_regenerations TYPE record(documents);
DEFINE FIELD regenerated_doc_id ON doc_regenerations TYPE record(documents);
DEFINE FIELD instruction ON doc_regenerations TYPE string;
DEFINE FIELD extraction_result ON doc_regenerations TYPE object;
DEFINE FIELD created_at ON doc_regenerations TYPE datetime DEFAULT time::now();

-- Generation jobs (async queue)
DEFINE TABLE doc_jobs SCHEMAFULL;
DEFINE FIELD job_type ON doc_jobs TYPE string;       -- "generate", "regenerate", "import"
DEFINE FIELD status ON doc_jobs TYPE string;         -- "queued", "running", "completed", "failed"
DEFINE FIELD progress ON doc_jobs TYPE int DEFAULT 0; -- 0-100
DEFINE FIELD current_step ON doc_jobs TYPE string;
DEFINE FIELD result_doc_id ON doc_jobs TYPE record(documents) DEFAULT NULL;
DEFINE FIELD error_message ON doc_jobs TYPE string DEFAULT NULL;
DEFINE FIELD created_at ON doc_jobs TYPE datetime DEFAULT time::now();
DEFINE FIELD updated_at ON doc_jobs TYPE datetime;

7. Implementation Steps (In Order)
Step 1: Add Dependencies

    Open indrajala/Cargo.toml (workspace root).

    Add crates/documentation to the workspace members list.

    Create crates/documentation/Cargo.toml with the dependencies listed in Section 2.2.

    Run cargo check to ensure all dependencies resolve. Fix any version conflicts.

Step 2: Build the Document AST

    Create crates/documentation/src/models/mod.rs with module declarations.

    Create crates/documentation/src/models/document.rs:

        Define the Document struct (title, metadata, sections, template_id, format).

        Define the Section enum: Heading, Paragraph, Table, Diagram, Chart, Barcode, PageBreak, TableOfContents.

        Implement Serialize/Deserialize for all types.

        Implement DocumentBuilder with a fluent API.

    Create crates/documentation/src/models/diagram.rs:

        Define DiagramType enum: C4Context, C4Container, C4Component, Mermaid, PlantUML, DrawIO.

        Define Diagram struct: type, source (DSL text), rendered_svg (optional), options.

    Create crates/documentation/src/models/template.rs:

        Define Template struct matching the SurrealDB schema.

Step 3: Implement Format Backends

3a. PDF Backend (crates/documentation/src/formats/pdf.rs):

    Function render_to_pdf(doc: &Document, template: &Template) -> Result<Vec<u8>>:

        Convert Document AST to Markdown (via models → Markdown helper).

        Pass Markdown to ironpress → produces PDF bytes.

        For data‑heavy sections (charts, tables, barcodes), use renderreport:

            Build a renderreport::Report from the Document's data sections.

            Compile Typst template with data → PDF bytes.

            Merge PDFs if needed.

3b. DOCX Backend (crates/documentation/src/formats/docx.rs):

    Function render_to_docx(doc: &Document) -> Result<Vec<u8>>:

        Use lontar DOCX writer: convert Document AST → lontar Document → .docx bytes.

        For ultra‑fast generation of simple documents, use office_oxide directly.

3c. HTML Backend (crates/documentation/src/formats/html.rs):

    Function render_to_html(doc: &Document) -> Result<String>:

        Use lontar HTML writer: produces self‑contained HTML with inline CSS.

        Apply INDRAJĀLA HoloNova theme (cyan #00f5ff, amber #ff9500, dark backgrounds).

3d. Markdown Backend (crates/documentation/src/formats/markdown.rs):

    Function document_to_markdown(doc: &Document) -> Result<String>:

        Walk sections and convert each to Markdown.

        Diagrams become fenced code blocks: ```mermaid ... ```.

3e. XLSX/PPTX Backends:

    Use lontar XLSX and PPTX writers, or office_oxide for performance.

Step 4: Implement Diagram Generation

4a. Mermaid Rendering (crates/documentation/src/diagrams/mermaid.rs):

    Function render_mermaid(source: &str) -> Result<Vec<u8>>:

        Call mermaid_rs::render(source) → returns SVG bytes.

        This works fully air‑gapped (pure Rust, no browser).

4b. C4 Model Generator (crates/documentation/src/diagrams/c4.rs):

    Port the C4 analysis logic from deepwiki-rs (study doc-repo/deepwiki-rs/src/):

        Analyze codebase or platform topology.

        Build C4 model: Context → Container → Component → Code.

        Output LikeC4 DSL or Mermaid definitions.

    The analyzer works for INDRAJĀLA's own codebase (Rust crates) AND connected platforms (topology data from state-observer).

4c. LikeC4 Integration (crates/documentation/src/diagrams/likec4.rs):

    Parse LikeC4 DSL (.c4 files) into a structured model.

    For frontend: export model as JSON for LikeC4Diagram React component.

    For documents: render diagrams via mermaid-rs (or likec4 CLI if available).

4d. Kroki Client (crates/documentation/src/diagrams/kroki.rs):

    HTTP client to https://kroki.io API (only active when connected).

    Supports 20+ diagram types: PlantUML, GraphViz, D2, BPMN, Excalidraw, etc.

    Function render_kroki(source: &str, diagram_type: &str, output_format: &str) -> Result<Vec<u8>>.

4e. Katana Canvas Forge (crates/documentation/src/diagrams/canvas_forge.rs):

    Integrate katana-canvas-forge for versioned diagram rendering.

    Supports Mermaid + Draw.io rendering, HTML/PDF/PNG/JPEG export.

Step 5: Implement Ingestion (Document Import)

    Create crates/documentation/src/ingestion/kreuzberg.rs:

        Wrap kreuzberg library calls (available as Rust crate or via CLI subprocess).

        Function extract_content(file_bytes: &[u8], mime_type: &str) -> Result<ExtractedDocument>:

            Returns: text, structure (sections, headings, tables), metadata, detected language.

        For air‑gapped: kreuzberg's core extraction runs locally without cloud APIs.

        For images: OCR extraction via kreuzberg's built-in OCR backends.

    Create ExtractedDocument struct:
    rust

    struct ExtractedDocument {
        full_text: String,
        sections: Vec<ExtractedSection>,
        tables: Vec<ExtractedTable>,
        metadata: HashMap<String, String>,
        mime_type: String,
        page_count: u32,
    }

Step 6: Implement the AI Regeneration Pipeline

    Create crates/documentation/src/ai_pipeline.rs:
    rust

    pub async fn regenerate_document(
        original_bytes: &[u8],
        mime_type: &str,
        user_instruction: &str,
        llm: &dyn LlmProvider,
        platform_data: &PlatformContext,
    ) -> Result<Document> {
        // 1. Extract content
        let extracted = ingestion::extract_content(original_bytes, mime_type)?;

        // 2. Build LLM prompt
        let prompt = build_regeneration_prompt(&extracted, user_instruction, platform_data);

        // 3. Call LLM (local GGUF or cloud)
        let response = llm.generate(&prompt).await?;

        // 4. Parse LLM output into Document AST
        let doc = parse_llm_output_to_document(&response)?;

        // 5. Enhance with live data (metrics, predictions, scan results)
        let enhanced_doc = enhance_with_platform_data(doc, platform_data)?;

        Ok(enhanced_doc)
    }

    The LLM prompt structure:
    text

    You are INDRAJĀLA's document intelligence engine.

    ORIGINAL DOCUMENT:
    {extracted_content}

    USER INSTRUCTION:
    {user_instruction}

    AVAILABLE PLATFORM DATA:
    - Connected clusters: {cluster_count}
    - Recent anomalies: {anomaly_summary}
    - Security findings: {vulnerability_summary}
    - Predictions: {prediction_summary}

    TASK: Produce an improved document following the user's instruction, enriched with relevant platform data.
    Output as structured JSON matching this schema:
    {document_schema}

Step 7: Build the Document Engine

Create crates/documentation/src/engine.rs:
rust

pub struct DocumentEngine {
    template_store: TemplateStore,     // SurrealDB-backed
    llm_provider: Arc<dyn LlmProvider>,
    platform_context: PlatformContext,
}

impl DocumentEngine {
    pub fn new(db: Surreal<Client>, llm: Arc<dyn LlmProvider>, ctx: PlatformContext) -> Self;

    /// Generate a document from a template + parameters
    pub async fn generate(&self, template_name: &str, format: OutputFormat, params: Value) -> Result<Vec<u8>>;

    /// Regenerate an uploaded document
    pub async fn regenerate(&self, file: &[u8], mime: &str, instruction: &str, format: OutputFormat) -> Result<Vec<u8>>;

    /// Import a document (extract only)
    pub async fn import(&self, file: &[u8], mime: &str) -> Result<ExtractedDocument>;

    /// Export an existing Document AST to a format
    pub async fn export(&self, doc: &Document, format: OutputFormat) -> Result<Vec<u8>>;

    /// Generate C4 architecture diagrams from codebase or platform
    pub async fn generate_c4(&self, target: C4Target) -> Result<Vec<Diagram>>;

    /// Render a diagram to SVG/PNG
    pub async fn render_diagram(&self, source: &str, diagram_type: DiagramType, format: ImageFormat) -> Result<Vec<u8>>;
}

Step 8: Integrate with ReAct Agent

    In crates/agents/src/tools.rs, add two new tool implementations:
    rust

    // Tool: generate_document
    // Description: Generate a document from a template. Use when user asks for HLD, LLD,
    //   audit report, capacity report, or any structured document.
    // Parameters: template (string), format (string), params (object)
    async fn generate_document_tool(params: GenerateDocumentParams) -> ToolResult;

    // Tool: regenerate_document
    // Description: Upload a document and regenerate it following user instructions.
    //   Use when user uploads a file and wants it enhanced, summarized, or reformatted.
    // Parameters: file_path (string), instruction (string), output_format (string)
    async fn regenerate_document_tool(params: RegenerateDocumentParams) -> ToolResult;

    Register these tools in the agent's tool pool (alongside existing tools like web_search, sandbox_exec, etc.).

Step 9: Implement REST Endpoints

Create crates/web/src/routes/documentation.rs:
Endpoint	Handler Function	Description
POST /api/docs/generate	handle_generate	Validate input, create job, spawn async generation
POST /api/docs/generate-from-chat	handle_generate_from_chat	Called by agent; parses natural language goal
POST /api/docs/upload-and-regenerate	handle_upload_regenerate	Multipart handler, save file, trigger regeneration
GET /api/docs/jobs/:id	handle_job_status	Return job status + progress
GET /api/docs/jobs/:id/stream	handle_job_stream	SSE stream for live progress
GET /api/docs/templates	handle_list_templates	Query SurrealDB for all templates
POST /api/docs/templates	handle_create_template	Insert new template
GET /api/docs/:id/download	handle_download	Stream file bytes with correct Content-Type
GET /api/docs/history	handle_history	Paginated query of documents table
Step 10: Build Frontend Components

10a. DocEditor.tsx — Adapt from doc-repo/markdown-editor/:

    Copy the core editor and preview components.

    Integrate with INDRAJĀLA's Tailwind CSS v4 HoloNova theme.

    Add export buttons (PDF, DOCX, HTML, MD) that call the REST API.

    Add a "Send to Oracle" button that sends the content to the AI chat for enhancement.

10b. DiagramCanvas.tsx — Integrate LikeC4 React components:
typescript

import { LikeC4Diagram, LikeC4Model } from '@likec4/react';

function DiagramCanvas({ c4Model }: { c4Model: LikeC4Model }) {
  return (
    <LikeC4Diagram
      model={c4Model}
      interactive={true}
      theme="dark"
      className="w-full h-[600px]"
    />
  );
}

10c. UploadRegenerator.tsx:

    Drag‑drop zone (using react-dropzone).

    Instruction input (textarea).

    Output format selector (PDF, DOCX, MD, HTML).

    "Regenerate" button → POST multipart → download link appears.

    Progress bar during generation.

10d. LivePreview.tsx:

    For HTML/Markdown: render inline with dangerouslySetInnerHTML (sanitized).

    For PDF: if ironpress WASM is bundled, render preview client‑side. Otherwise, show a "loading" state and render server‑side preview image.

10e. DocChatIntegration.tsx:

    Extend OracleSidebar.tsx with quick‑action buttons:

        "Generate HLD"

        "Generate Audit Report"

        "Generate Capacity Report"

    Or detect document‑related intents from user messages and auto‑trigger.

Step 11: Template System

    Create default templates in crates/documentation/src/templates/:

        hld_typst.typ — High‑Level Design template (renderreport/Typst)

        lld_typst.typ — Low‑Level Design template

        audit_typst.typ — Audit report template

        capacity_typst.typ — Capacity planning report template

        incident_typst.typ — Incident post‑mortem template

        general_markdown.md — General Markdown template (ironpress)

        general_html.html — General HTML template (ironpress)

    Each template includes:

        INDRAJĀLA branding (logo, colors, fonts).

        Placeholders for dynamic data: {{title}}, {{date}}, {{cluster_name}}, {{diagram_svg}}, etc.

        Pre‑defined sections that the DocumentEngine populates.

    Seed templates into SurrealDB on first startup (migration).

Step 12: Security & Air‑Gap Hardening

    Air‑gapped rendering: All core rendering engines (ironpress, mermaid-rs, lontar) are pure Rust — zero external dependencies. Confirm no subprocess calls to Chrome, Node.js, or similar.

    Kroki fallback: The Kroki client must gracefully degrade to mermaid-rs when the network is unavailable.

    Upload scanning: Uploaded documents must be processed in a read‑only sandbox (WASM or microVM) before full extraction.

    Sensitive data: Generated documents containing cluster topology or vulnerability data must be stored encrypted at rest (SurrealDB encryption or file‑level via PQC vault).

    Audit trail: Every document generation and regeneration is logged in the cryptographic audit ledger (crates/evidence).

Step 13: Testing

    Unit tests:

        Document AST → Markdown conversion.

        Document AST → ironpress PDF (verify output is valid PDF).

        Mermaid source → SVG (via mermaid-rs).

        LLM output parsing → Document AST.

        kreuzberg extraction on sample PDF/DOCX/MD files.

    Integration tests:

        POST /api/docs/generate with HLD template → verify PDF contains C4 diagram + metrics.

        POST /api/docs/upload-and-regenerate with a sample PDF → verify regenerated PDF contains new sections.

        Oracle Sidebar: type "Generate HLD" → verify agent spawns, document appears in history.

    Air‑gapped tests:

        Disconnect network → verify ironpress and mermaid-rs still produce valid output.

        Verify Kroki calls return graceful errors.

8. Folder Work Summary
Folder	What You Do There
doc-repo/lontar/	Study only. Learn the unified Document model and format writer APIs. Port concepts, not code.
doc-repo/ironpress/	Study + use as dependency. Already on crates.io. Add to Cargo.toml.
doc-repo/renderreport/	Study + use as dependency. Clone the repo, study its Typst template system and component model.
doc-repo/office_oxide/	Study + use as dependency. Learn the fast DOCX/XLSX generation patterns.
doc-repo/deepwiki-rs/	Study deeply. The C4 model generation logic is the reference for crates/documentation/src/diagrams/c4.rs. Port the analysis algorithms.
doc-repo/likec4/	Study + integrate frontend. Use @likec4/react npm package. Study DSL format for the backend parser.
doc-repo/mermaid-rs/	Study + use as dependency. Pure Rust Mermaid renderer — add to Cargo.toml.
doc-repo/katana-canvas-forge/	Study + use as dependency. Versioned diagram rendering runtime.
doc-repo/ast-to-mermaid/	Study. Tree-sitter-based code→Mermaid — useful for C4 code‑level diagrams.
doc-repo/kreuzberg/	Study + use. Document intelligence engine. Available as Rust crate, CLI, or REST API.
doc-repo/react-print-pdf/	Study + adapt. React components for PDF design. Copy patterns into LivePreview.tsx.
doc-repo/markdown-editor/	Study + adapt. Copy editor components into DocEditor.tsx.
doc-repo/readur/	Study. Document management UI patterns. Adapt drag‑drop and OCR workflow.
doc-repo/kroki/	Study. Unified diagram API. Implement a lightweight Rust HTTP client for it.
indrajala/crates/documentation/	BUILD HERE. All new Rust code goes here.
indrajala/ui/aether/src/components/documentation/	BUILD HERE. All new React components go here.
indrajala/crates/agents/src/tools.rs	MODIFY. Add GenerateDocument and RegenerateDocument tools.
indrajala/crates/web/src/routes/	ADD. New documentation.rs route module.
9. Final Deliverables Checklist

    crates/documentation crate compiles without errors.

    All format backends (PDF, DOCX, HTML, MD, TXT, XLSX, PPTX) produce valid output.

    Mermaid diagrams render to SVG in air‑gapped mode.

    C4 diagrams auto‑generated from platform topology.

    kreuzberg extracts content from PDF, DOCX, MD files.

    AI regeneration pipeline: upload → extract → LLM enhance → new document.

    REST endpoints return correct responses and stream progress via SSE.

    Oracle Sidebar triggers document generation via natural language.

    UploadRegenerator.tsx accepts drag‑drop files and shows progress.

    DocEditor.tsx provides live Markdown preview with export options.

    Templates seeded in SurrealDB on first startup.

    All rendering works fully air‑gapped (ironpress + mermaid-rs + lontar).

    Security: uploaded documents sandboxed, generated docs encrypted, audit trail logged.

    Performance: 50‑page report with 10 diagrams renders in < 15 seconds.

    cargo test -p documentation passes all tests.

    cargo build --release produces a single static binary with the documentation engine embedded.

Proceed step‑by‑step. Commit after each step. This is the complete, zero‑gap blueprint for INDRAJĀLA's documentation intelligence engine.
text
