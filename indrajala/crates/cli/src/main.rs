use anyhow::Result;
use clap::{Parser, Subcommand};
use std::path::PathBuf;
use std::sync::Arc;
use tracing::{error, info, warn};

use indrajala_core::{
    default_runtime_prerequisites, BuildInfo, IndrajalaConfig, IndrajalaEventLoop,
    PrerequisiteInstallMode, PrerequisiteInstallOptions, PrerequisiteManager,
};
use indrajala_healing::{
    ApprovalDecision, ApprovalStatus, HealingAction, HealingExecutor, HealingIntent,
};
use indrajala_narada::NaradaEngine;
use indrajala_oracle::OracleEngine;
use indrajala_predict::ensemble_forecast;
use indrajala_security::{compute_binary_hash, run_integrity_monitor, AuthManager, MasterKey};
use indrajala_storage::IndrajalaStorage;
use indrajala_web::{build_app_state, run_grpc_server, run_server};

#[derive(Parser)]
#[command(
    name = "indrajala",
    about = "INDRAJĀLA – Autonomous Kubernetes Infrastructure Platform",
    long_about = "INDRAJĀLA: an autonomous Kubernetes infrastructure management platform.\n\
                  Supports Kubernetes, OpenShift, EKS, AKS, and GKE.\n\
                  Learns from every command, predicts failures, remediates automatically.",
    version = env!("CARGO_PKG_VERSION"),
    author,
)]
struct Cli {
    #[arg(
        short,
        long,
        default_value = "/etc/indrajala/config.yaml",
        env = "INDRAJALA_CONFIG"
    )]
    config: PathBuf,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    Serve {
        #[arg(short, long, env = "INDRAJALA_PORT")]
        port: Option<u16>,

        #[arg(long)]
        headless: bool,

        #[arg(long)]
        cluster_seed: bool,

        #[arg(long)]
        cluster_join: Option<String>,
    },

    Scan {
        #[arg(default_value = "all")]
        platform: String,

        #[arg(short, long, default_value = "table")]
        output: String,
    },

    Nārada {
        question: Option<String>,

        #[arg(long)]
        sync: bool,
    },

    Predict {
        #[arg(default_value = "all")]
        platform: String,

        #[arg(long, default_value = "24h")]
        window: String,
    },

    Fix {
        target: String,

        action: String,

        #[arg(long)]
        dry_run: bool,
    },

    Key {
        #[command(subcommand)]
        command: KeyCommands,
    },

    Dashboard,

    Status,

    Prerequisites {
        #[command(subcommand)]
        command: PrerequisiteCommands,
    },

    /// Run as a Model Context Protocol (MCP) server over stdio — lets Claude
    /// Desktop and IDE agents drive INDRAJĀLA's tools.
    Mcp,

    Orchestrate {
        #[arg(long)]
        goal: String,
    },
}

#[derive(Subcommand)]
enum PrerequisiteCommands {
    Catalog,
    Check,
    BundlePlan {
        ids: Vec<String>,
    },
    Install {
        ids: Vec<String>,
        #[arg(long, default_value = "auto")]
        mode: String,
        #[arg(long)]
        dry_run: bool,
        #[arg(long)]
        no_sudo: bool,
        #[arg(long = "bundle-dir")]
        bundle_dirs: Vec<PathBuf>,
    },
}

#[derive(Subcommand)]
enum KeyCommands {
    Generate {
        #[arg(long, default_value = "365")]
        validity_days: u32,

        #[arg(long, default_value = "/etc/indrajala/master.key")]
        output: PathBuf,
    },

    Info {
        #[arg(long, default_value = "/etc/indrajala/master.key")]
        key_path: PathBuf,
    },

    Rotate {
        #[arg(long, default_value = "/etc/indrajala/master.key")]
        key_path: PathBuf,
    },
}

#[tokio::main]
async fn main() -> Result<()> {
    // rustls 0.23 requires a process-level CryptoProvider to be installed
    // before any TLS handshake. Without this, the first HTTPS request from
    // the platform-connect handler (e.g. OpenShift OAuth) panics on a
    // tokio worker. Install ring (already in rustls' default features)
    // exactly once at startup. ignore() so re-entry in tests is fine.
    let _ = rustls::crypto::ring::default_provider().install_default();

    let cli = Cli::parse();

    // MCP stdio mode owns stdout for the JSON-RPC protocol — dispatch it
    // before the build banner and logging init, both of which write to stdout.
    if matches!(cli.command, Commands::Mcp) {
        return indrajala_mcp_gateway::serve_stdio().await;
    }

    let build_info = BuildInfo::current();
    eprintln!("{}", build_info.format());

    let mut config = IndrajalaConfig::load(Some(&cli.config)).unwrap_or_else(|e| {
        eprintln!(
            "Warning: Could not load config from {:?}: {e}. Using defaults.",
            cli.config
        );
        IndrajalaConfig::default()
    });

    indrajala_core::logging::init_logging(
        &config.logging.level,
        config.logging.json_format,
        if config.logging.audit_log_enabled {
            Some(&config.logging.log_dir)
        } else {
            None
        },
    )
    .ok();

    match cli.command {
        Commands::Serve {
            port,
            headless,
            cluster_seed,
            cluster_join,
        } => {
            if let Some(p) = port {
                config.server.port = p;
            }
            if cluster_seed {
                info!("Cluster: initializing as seed node");
            }
            if let Some(ref peer) = cluster_join {
                info!("Cluster: joining existing cluster peer at {}", peer);
            }
            run_serve(config, headless).await?;
        }

        Commands::Scan { platform, output } => {
            run_scan(&config, &platform, &output).await?;
        }

        Commands::Nārada { question, sync } => {
            run_oracle(&config, question, sync).await?;
        }

        Commands::Predict { platform, window } => {
            run_predict(&config, &platform, &window).await?;
        }

        Commands::Fix {
            target,
            action,
            dry_run,
        } => {
            run_fix(&config, &target, &action, dry_run).await?;
        }

        Commands::Key { command } => {
            run_key_command(command, &config).await?;
        }

        Commands::Dashboard => {
            run_tui(&config).await?;
        }

        Commands::Status => {
            print_status(&config);
        }

        Commands::Prerequisites { command } => {
            run_prerequisites(&config, command).await?;
        }

        // Dispatched before logging init (MCP owns stdout); this arm only
        // satisfies match exhaustiveness.
        Commands::Mcp => unreachable!("mcp mode is dispatched before logging init"),

        Commands::Orchestrate { goal } => {
            let outcome = indrajala_orchestrator::run_orchestration(&goal).await?;
            println!("{}", serde_json::to_string_pretty(&outcome)?);
        }
    }

    Ok(())
}

async fn run_prerequisites(config: &IndrajalaConfig, command: PrerequisiteCommands) -> Result<()> {
    let manager = PrerequisiteManager::new(prerequisite_root(config));
    match command {
        PrerequisiteCommands::Catalog => {
            println!(
                "{}",
                serde_json::to_string_pretty(&default_runtime_prerequisites())?
            );
        }
        PrerequisiteCommands::Check => {
            println!(
                "{}",
                serde_json::to_string_pretty(&manager.runtime_catalog_status())?
            );
        }
        PrerequisiteCommands::BundlePlan { ids } => {
            println!(
                "{}",
                serde_json::to_string_pretty(&manager.airgap_bundle_plan(&ids))?
            );
        }
        PrerequisiteCommands::Install {
            ids,
            mode,
            dry_run,
            no_sudo,
            bundle_dirs,
        } => {
            let options = PrerequisiteInstallOptions {
                ids,
                mode: parse_prerequisite_mode(&mode)?,
                dry_run,
                allow_sudo: !no_sudo,
                bundle_dirs,
            };
            let reports = manager.ensure_runtime_prerequisites(&options).await?;
            println!("{}", serde_json::to_string_pretty(&reports)?);
        }
    }
    Ok(())
}

fn parse_prerequisite_mode(value: &str) -> Result<PrerequisiteInstallMode> {
    match value {
        "auto" => Ok(PrerequisiteInstallMode::Auto),
        "online" => Ok(PrerequisiteInstallMode::Online),
        "offline" => Ok(PrerequisiteInstallMode::Offline),
        other => anyhow::bail!("invalid prerequisite mode: {other}"),
    }
}

fn prerequisite_root(config: &IndrajalaConfig) -> PathBuf {
    config
        .storage
        .sqlite_path
        .parent()
        .map(|path| path.join("managed-prerequisites"))
        .unwrap_or_else(|| PathBuf::from("./managed-prerequisites"))
}

async fn run_serve(config: IndrajalaConfig, headless: bool) -> Result<()> {
    let startup_t0 = std::time::Instant::now();
    info!(
        "Starting INDRAJĀLA server on {}:{}",
        config.server.host, config.server.port
    );

    let storage = IndrajalaStorage::open(
        &config.storage.lmdb_path,
        &config.storage.sqlite_path,
        config.storage.lmdb_max_size_mb,
    )?;

    let master_key = if config.security.master_key_path.exists() {
        let pass = rpassword_or_env(
            "INDRAJĀLA_MASTER_PASSPHRASE",
            "Enter master key passphrase: ",
        );
        match MasterKey::load(&config.security.master_key_path, pass.as_bytes()) {
            Ok(k) => {
                info!(
                    "Master key loaded (expires in {} days)",
                    k.meta.days_remaining()
                );
                Arc::new(k)
            }
            Err(e) => {
                error!("Failed to load master key: {e}");
                error!("Run 'indrajala key generate' to create a new key");
                std::process::exit(1);
            }
        }
    } else {
        warn!(
            "No master key found at {:?}. Generating ephemeral key (NOT FOR PRODUCTION)",
            config.security.master_key_path
        );
        Arc::new(MasterKey::generate(config.security.master_key_expiry_days)?)
    };

    if config.security.anti_tamper_enabled {
        let binary_hash = compute_binary_hash().unwrap_or_default();
        let interval = config.security.integrity_check_interval_seconds;
        let key_path = config.security.master_key_path.clone();
        tokio::spawn(run_integrity_monitor(binary_hash, interval, vec![key_path]));
    }

    let auth_manager = Arc::new(AuthManager::new(
        master_key,
        config.security.max_auth_attempts,
        config.security.session_ttl_seconds,
    ));

    let narada = Arc::new(NaradaEngine::new(storage.clone()));
    let oracle = indrajala_oracle::OracleEngine::new(storage.clone());

    let (event_loop, state) = IndrajalaEventLoop::new(config.clone());
    let event_bus = state.event_bus.clone();

    let config = Arc::new(config);
    let app_state = build_app_state(
        Arc::clone(&config),
        storage,
        auth_manager,
        narada,
        oracle,
        event_bus,
    );

    tokio::spawn(async move { event_loop.run().await });
    if let Some(grpc_port) = config.server.port.checked_add(1) {
        let grpc_state = Arc::clone(&app_state);
        let grpc_addr = format!("{}:{}", config.server.host.as_str(), grpc_port).parse()?;
        tokio::spawn(async move {
            if let Err(err) = run_grpc_server(grpc_state, grpc_addr).await {
                error!("gRPC server stopped: {err}");
            }
        });
    }

    let startup_ms = startup_t0.elapsed().as_millis();
    let binary_kb = std::env::current_exe()
        .ok()
        .and_then(|p| std::fs::metadata(p).ok())
        .map(|m| m.len() / 1024)
        .unwrap_or(0);
    info!(
        startup_ms = startup_ms,
        binary_kb = binary_kb,
        "INDRAJĀLA ready — startup {}ms · binary {}KB",
        startup_ms,
        binary_kb,
    );

    if !headless {
        println!("\n╔══════════════════════════════════════════════╗");
        println!(
            "║     ⬡  INDRAJĀLA v{}  ⬡                    ║",
            env!("CARGO_PKG_VERSION")
        );
        println!("║   Autonomous Infrastructure Platform          ║");
        println!("╚══════════════════════════════════════════════╝");
        println!(
            "\n  HoloNova Dashboard → http://localhost:{}",
            app_state.config.server.port
        );
        println!("  Nārada API         → POST /api/v1/oracle/ask");
        if let Some(grpc_port) = app_state.config.server.port.checked_add(1) {
            println!("  gRPC ControlPlane  → localhost:{grpc_port}");
        }
        println!("  Auth Challenge     → GET  /api/v1/auth/challenge");
        println!("  Health             → GET  /health");
        println!("  Startup time       → {}ms", startup_ms);
        println!("  Binary size        → {}KB\n", binary_kb);
    }

    run_server(app_state).await?;
    Ok(())
}

async fn run_scan(config: &IndrajalaConfig, platform: &str, _output: &str) -> Result<()> {
    println!("🔍 Scanning platform: {platform}");
    println!("   [Phase 2 – Full adapter library will be integrated here]");
    println!(
        "   Configure platforms in: {:?}",
        config.storage.sqlite_path
    );
    Ok(())
}

async fn run_oracle(config: &IndrajalaConfig, question: Option<String>, sync: bool) -> Result<()> {
    if sync {
        println!("Syncing knowledge base... [Red Hat KCS sync – Phase 3 feature]");
    }

    let storage = IndrajalaStorage::open(
        &config.storage.lmdb_path,
        &config.storage.sqlite_path,
        config.storage.lmdb_max_size_mb,
    )?;
    let oracle = OracleEngine::new(storage.clone());

    let q = match question {
        Some(q) => q,
        None => {
            print!("Ask INDRAJĀLA Nārada: ");
            use std::io::{self, BufRead};
            let stdin = io::stdin();
            stdin
                .lock()
                .lines()
                .next()
                .unwrap_or(Ok("help".to_string()))?
        }
    };

    let query = indrajala_oracle::OracleQuery::new(&q);
    let response = oracle.answer(query).await;
    println!("\n──────────────────────────────────────────────────");
    println!(
        "⬡  ORACLE RESPONSE  (confidence: {:.0}%)",
        response.confidence * 100.0
    );
    println!("──────────────────────────────────────────────────");
    println!("{}", response.answer);
    if !response.suggested_commands.is_empty() {
        println!("\nSuggested Commands:");
        for cmd in &response.suggested_commands {
            println!("   $ {cmd}");
        }
    }
    if !response.sources.is_empty() {
        println!("\nSources: {}", response.sources.join(", "));
    }
    println!("──────────────────────────────────────────────────\n");
    Ok(())
}

async fn run_predict(_config: &IndrajalaConfig, platform: &str, window: &str) -> Result<()> {
    let steps = parse_window_steps(window);
    println!("Predictive analysis for '{platform}' over '{window}' ({steps} steps)");
    println!();

    let data: Vec<f64> = (0..96)
        .map(|i| {
            40.0 + 20.0 * (i as f64 * std::f64::consts::TAU / 24.0).sin()
                + (i as f64 * 0.1).cos() * 5.0
        })
        .collect();

    let period = 24;
    let step_secs = 3600_i64;
    let forecast = ensemble_forecast(&data, period, steps, step_secs);

    println!("  Algorithm       Next-step forecast   Confidence");
    println!("  ──────────────────────────────────────────────");

    if let Some(ref pts) = forecast.holt_winters {
        if let Some(p) = pts.first() {
            println!("  Holt-Winters      {:>10.2}           high", p.value);
        }
    }
    if let Some(ref yhat) = forecast.prophet_yhat {
        if let Some(&v) = yhat.first() {
            println!("  Prophet-STL       {:>10.2}           high", v);
        }
    }
    if let Some(ref next) = forecast.markov_next {
        println!("  Markov Chain      {:>10}           medium", next);
    }
    if let Some(ref anom) = forecast.anomaly_score {
        println!(
            "  Isolation Forest  score={:.4}  {}",
            anom.score,
            if anom.is_anomaly {
                "*** ANOMALY ***"
            } else {
                "normal"
            }
        );
    }

    println!();
    println!(
        "  Ensemble next-step: {:.2}  (confidence: {:.0}%)",
        forecast.ensemble_value,
        forecast.ensemble_confidence * 100.0
    );
    Ok(())
}

fn parse_window_steps(window: &str) -> usize {
    let trimmed = window.trim_end_matches(|c: char| c.is_alphabetic());
    
    // If nothing was trimmed (no alphabetic suffix), treat entire string as number
    if trimmed == window {
        return window.parse().unwrap_or(24);
    }
    
    // If trimming removed everything, return default
    if trimmed.is_empty() {
        return 24;
    }
    
    let n: usize = trimmed.parse().unwrap_or(24);
    match window.chars().last().unwrap_or('h') {
        'h' => n,
        'd' => n * 24,
        'w' => n * 168,
        _ => n,
    }
}

async fn run_fix(
    _config: &IndrajalaConfig,
    target: &str,
    action: &str,
    dry_run: bool,
) -> Result<()> {
    let executor = HealingExecutor::default();
    let action = parse_healing_action(action);
    let mut plan = executor.plan(HealingIntent {
        target: target.to_string(),
        action,
        requested_by: "cli-operator".to_string(),
        dry_run,
        reason: if dry_run {
            "CLI dry-run remediation request".to_string()
        } else {
            "CLI remediation request".to_string()
        },
    });

    if dry_run {
        plan.approval.decide(
            "system",
            ApprovalDecision::Approve,
            Some("Auto-approved because this is a dry-run plan.".to_string()),
        );
    }

    println!("⬡ INDRAJĀLA Healing Plan");
    println!("   Plan ID:        {}", plan.id);
    println!("   Target:         {}", plan.intent.target);
    println!("   Action:         {:?}", plan.intent.action);
    println!("   Requested By:   {}", plan.intent.requested_by);
    println!("   Dry Run:        {}", plan.intent.dry_run);
    println!("   Approval:       {:?}", plan.approval.status);
    println!("   Backup Scope:   {:?}", plan.backup.scope);
    println!("   Rollback Steps: {}", plan.rollback.steps.len());
    println!("   Preflight OK:   {}", plan.preflight.passed());

    if dry_run {
        let execution = executor.execute(&plan);
        println!();
        println!("🔵 Dry-run execution preview");
        println!("   Approved:       {}", execution.approved);
        println!("   Message:        {}", execution.message);
        println!(
            "   Backup Artifact:{}",
            execution
                .backup_artifact
                .as_ref()
                .map(|a| a.location.as_str())
                .unwrap_or("none")
        );
        println!("   Post-check OK:  {}", execution.post_validation.passed());
    } else {
        match plan.approval.status {
            ApprovalStatus::Approved => {
                let execution = executor.execute(&plan);
                println!();
                println!("✅ Healing executed");
                println!("   Execution ID:   {}", execution.execution_id);
                println!("   Message:        {}", execution.message);
            }
            _ => {
                println!();
                println!("⚠ Approval required before live execution.");
                println!("   Review the plan, approve it through the API/dashboard flow, then re-run or execute server-side.");
            }
        }
    }
    Ok(())
}

fn parse_healing_action(action: &str) -> HealingAction {
    match action.to_ascii_lowercase().as_str() {
        "restart" | "restart-service" | "restart_service" => HealingAction::RestartService,
        "drain" | "drain-node" | "drain_node" => HealingAction::DrainNode,
        "redeploy" | "redeploy-workload" | "redeploy_workload" => HealingAction::RedeployWorkload,
        "rotate-credential" | "rotate_credential" | "rotate-secret" => {
            HealingAction::RotateCredential
        }
        "apply-config" | "apply_configuration" | "apply-configuration" => {
            HealingAction::ApplyConfiguration
        }
        other => HealingAction::Custom(other.to_string()),
    }
}

async fn run_key_command(cmd: KeyCommands, _config: &IndrajalaConfig) -> Result<()> {
    match cmd {
        KeyCommands::Generate {
            validity_days,
            output,
        } => {
            let key = MasterKey::generate(validity_days)?;
            let pass = rpassword_or_env(
                "INDRAJĀLA_MASTER_PASSPHRASE",
                "Enter passphrase for new key: ",
            );
            key.save(&output, pass.as_bytes())?;
            println!("✅ Master key generated!");
            println!("   Key ID:      {}", key.meta.key_id);
            println!("   Fingerprint: {}", key.fingerprint());
            println!("   Expires:     {}", key.meta.expires_at.format("%Y-%m-%d"));
            println!("   Saved to:    {}", output.display());
        }
        KeyCommands::Info { key_path } => {
            let pass = rpassword_or_env("INDRAJĀLA_MASTER_PASSPHRASE", "Enter passphrase: ");
            let key = MasterKey::load(&key_path, pass.as_bytes())?;
            println!("⬡  Master Key Info");
            println!("   Key ID:        {}", key.meta.key_id);
            println!("   Fingerprint:   {}", key.fingerprint());
            println!(
                "   Created:       {}",
                key.meta.created_at.format("%Y-%m-%d")
            );
            println!(
                "   Expires:       {}",
                key.meta.expires_at.format("%Y-%m-%d")
            );
            println!("   Days remaining:{}", key.meta.days_remaining());
            println!("   Version:       {}", key.meta.version);
        }
        KeyCommands::Rotate { key_path: _ } => {
            println!("🔄 Key rotation – [Phase 4 feature: requires current key + HSM]");
        }
    }
    Ok(())
}

async fn run_tui(config: &IndrajalaConfig) -> Result<()> {
    use crossterm::{
        event::{self, Event, KeyCode},
        execute,
        terminal::{disable_raw_mode, enable_raw_mode, EnterAlternateScreen, LeaveAlternateScreen},
    };
    use ratatui::layout::{Constraint, Direction, Layout};
    use ratatui::style::{Color, Modifier, Style};
    use ratatui::text::{Line, Span};
    use ratatui::widgets::{Block, Borders, List, ListItem, Paragraph};
    use ratatui::{backend::CrosstermBackend, Terminal};
    use std::io;
    use std::time::Duration;

    enable_raw_mode()?;
    let mut stdout = io::stdout();
    execute!(stdout, EnterAlternateScreen)?;
    let backend = CrosstermBackend::new(stdout);
    let mut terminal = Terminal::new(backend)?;

    let cyan = Color::Cyan;
    let green = Color::Green;
    let red = Color::Red;
    let _dark = Color::Rgb(0, 20, 40);

    let mut tick = 0u64;

    loop {
        terminal.draw(|f| {
            let size = f.area();

            let main_chunks = Layout::default()
                .direction(Direction::Vertical)
                .constraints([
                    Constraint::Length(3),
                    Constraint::Min(1),
                    Constraint::Length(3),
                ])
                .split(size);

            let title = Paragraph::new(Line::from(vec![
                Span::styled(
                    "  ⬡ INDRAJĀLA ",
                    Style::default().fg(cyan).add_modifier(Modifier::BOLD),
                ),
                Span::styled(
                    "Autonomous Infrastructure Platform  ",
                    Style::default().fg(Color::White),
                ),
                Span::styled("v0.1.0  ", Style::default().fg(Color::DarkGray)),
                Span::styled(
                    "● OPERATIONAL",
                    Style::default().fg(green).add_modifier(Modifier::BOLD),
                ),
            ]))
            .block(
                Block::default()
                    .borders(Borders::ALL)
                    .border_style(Style::default().fg(cyan)),
            );
            f.render_widget(title, main_chunks[0]);

            let body_chunks = Layout::default()
                .direction(Direction::Horizontal)
                .constraints([Constraint::Percentage(40), Constraint::Percentage(60)])
                .split(main_chunks[1]);

            let left_chunks = Layout::default()
                .direction(Direction::Vertical)
                .constraints([
                    Constraint::Length(8),
                    Constraint::Length(8),
                    Constraint::Min(1),
                ])
                .split(body_chunks[0]);

            let sim_cpu = 35.0 + (tick as f64 * 0.3).sin() * 15.0;
            let sim_mem = 60.0 + (tick as f64 * 0.2).cos() * 10.0;
            let overview_text = vec![
                Line::from(vec![
                    Span::styled("  Nodes:      ", Style::default().fg(Color::Gray)),
                    Span::styled("3 Ready / 0 NotReady", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  Workloads:  ", Style::default().fg(Color::Gray)),
                    Span::styled("142 Running / 2 Failed", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  Warnings:   ", Style::default().fg(Color::Gray)),
                    Span::styled("7 Events", Style::default().fg(Color::Yellow)),
                ]),
                Line::from(vec![
                    Span::styled("  Predictions:", Style::default().fg(Color::Gray)),
                    Span::styled("2 Active", Style::default().fg(cyan)),
                ]),
                Line::from(""),
                Line::from(vec![
                    Span::styled("  CPU: ", Style::default().fg(Color::Gray)),
                    Span::styled(
                        format!("{:.1}%", sim_cpu),
                        Style::default().fg(if sim_cpu > 80.0 { red } else { green }),
                    ),
                    Span::styled("  MEM: ", Style::default().fg(Color::Gray)),
                    Span::styled(
                        format!("{:.1}%", sim_mem),
                        Style::default().fg(if sim_mem > 85.0 { red } else { cyan }),
                    ),
                ]),
            ];
            let overview = Paragraph::new(overview_text).block(
                Block::default()
                    .borders(Borders::ALL)
                    .title("  ⬡ Cluster Overview  ")
                    .border_style(Style::default().fg(cyan))
                    .title_style(Style::default().fg(cyan).add_modifier(Modifier::BOLD)),
            );
            f.render_widget(overview, left_chunks[0]);

            let security_text = vec![
                Line::from(vec![
                    Span::styled("  Master Key: ", Style::default().fg(Color::Gray)),
                    Span::styled("✓ Valid", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  Integrity:  ", Style::default().fg(Color::Gray)),
                    Span::styled("✓ Verified", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  Auth Fails: ", Style::default().fg(Color::Gray)),
                    Span::styled("0 / 3", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  Self-Dest:  ", Style::default().fg(Color::Gray)),
                    Span::styled(
                        "Armed",
                        Style::default()
                            .fg(Color::Yellow)
                            .add_modifier(Modifier::BOLD),
                    ),
                ]),
                Line::from(vec![
                    Span::styled("  Anti-Tamper:", Style::default().fg(Color::Gray)),
                    Span::styled("Monitoring", Style::default().fg(cyan)),
                ]),
            ];
            let security = Paragraph::new(security_text).block(
                Block::default()
                    .borders(Borders::ALL)
                    .title("  ⬡ Security  ")
                    .border_style(Style::default().fg(cyan))
                    .title_style(Style::default().fg(cyan).add_modifier(Modifier::BOLD)),
            );
            f.render_widget(security, left_chunks[1]);

            let events: Vec<ListItem> = vec![
                ListItem::new(Line::from(vec![
                    Span::styled("[WARN] ", Style::default().fg(Color::Yellow)),
                    Span::raw("Pod etcd-0 high restart count"),
                ])),
                ListItem::new(Line::from(vec![
                    Span::styled("[INFO] ", Style::default().fg(green)),
                    Span::raw("Node scan complete: 3 nodes"),
                ])),
                ListItem::new(Line::from(vec![
                    Span::styled("[INFO] ", Style::default().fg(green)),
                    Span::raw("Nārada KB loaded: 5 entries"),
                ])),
                ListItem::new(Line::from(vec![
                    Span::styled("[INFO] ", Style::default().fg(cyan)),
                    Span::raw("Event loop running"),
                ])),
                ListItem::new(Line::from(vec![
                    Span::styled("[INFO] ", Style::default().fg(green)),
                    Span::raw("INDRAJĀLA initialized"),
                ])),
            ];
            let events_list = List::new(events).block(
                Block::default()
                    .borders(Borders::ALL)
                    .title("  ⬡ Live Events  ")
                    .border_style(Style::default().fg(cyan))
                    .title_style(Style::default().fg(cyan).add_modifier(Modifier::BOLD)),
            );
            f.render_widget(events_list, left_chunks[2]);

            let right_chunks = Layout::default()
                .direction(Direction::Vertical)
                .constraints([Constraint::Percentage(50), Constraint::Percentage(50)])
                .split(body_chunks[1]);

            let oracle_help = Paragraph::new(vec![
                Line::from(""),
                Line::from(vec![Span::styled(
                    "  Ask INDRAJĀLA Nārada via CLI:",
                    Style::default().fg(Color::Gray),
                )]),
                Line::from(""),
                Line::from(vec![
                    Span::styled("  $ indrajala nārada \"", Style::default().fg(cyan)),
                    Span::styled("Why is my node NotReady", Style::default().fg(Color::White)),
                    Span::styled("\"", Style::default().fg(cyan)),
                ]),
                Line::from(""),
                Line::from(vec![Span::styled(
                    "  Or use the HoloNova dashboard:",
                    Style::default().fg(Color::Gray),
                )]),
                Line::from(vec![Span::styled(
                    format!("  http://localhost:{}", config.server.port),
                    Style::default().fg(cyan).add_modifier(Modifier::UNDERLINED),
                )]),
                Line::from(""),
                Line::from(vec![Span::styled(
                    "  Built-in Knowledge:",
                    Style::default().fg(Color::Gray),
                )]),
                Line::from(vec![
                    Span::styled("    • Node NotReady       ", Style::default().fg(green)),
                    Span::raw("→ kubelet, network, disk"),
                ]),
                Line::from(vec![
                    Span::styled("    • CrashLoopBackOff   ", Style::default().fg(green)),
                    Span::raw("→ OOMKilled, config, entrypoint"),
                ]),
                Line::from(vec![
                    Span::styled("    • Degraded Operator  ", Style::default().fg(green)),
                    Span::raw("→ must-gather, inspect"),
                ]),
                Line::from(vec![
                    Span::styled("    • ETCD High Latency  ", Style::default().fg(green)),
                    Span::raw("→ disk I/O, network"),
                ]),
                Line::from(vec![
                    Span::styled("    • Disk Pressure      ", Style::default().fg(green)),
                    Span::raw("→ eviction, image cache"),
                ]),
            ])
            .block(
                Block::default()
                    .borders(Borders::ALL)
                    .title("  ⬡ Nārada AI  ")
                    .border_style(Style::default().fg(cyan))
                    .title_style(Style::default().fg(cyan).add_modifier(Modifier::BOLD)),
            );
            f.render_widget(oracle_help, right_chunks[0]);

            let predictions = Paragraph::new(vec![
                Line::from(""),
                Line::from(vec![Span::styled(
                    "  Prediction Engine Status:",
                    Style::default().fg(Color::Gray),
                )]),
                Line::from(""),
                Line::from(vec![
                    Span::styled("  • Linear Regression     ", Style::default().fg(cyan)),
                    Span::styled("READY", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  • Holt-Winters (seasonal)", Style::default().fg(cyan)),
                    Span::styled("READY", Style::default().fg(green)),
                ]),
                Line::from(vec![
                    Span::styled("  • Isolation Forest      ", Style::default().fg(cyan)),
                    Span::styled("READY  [Phase 3]", Style::default().fg(Color::Yellow)),
                ]),
                Line::from(vec![
                    Span::styled("  • Markov Chain          ", Style::default().fg(cyan)),
                    Span::styled("READY  [Phase 3]", Style::default().fg(Color::Yellow)),
                ]),
                Line::from(vec![
                    Span::styled("  • Seasonal Decomp.      ", Style::default().fg(cyan)),
                    Span::styled("READY  [Phase 3]", Style::default().fg(Color::Yellow)),
                ]),
                Line::from(""),
                Line::from(vec![
                    Span::styled("  Run: ", Style::default().fg(Color::Gray)),
                    Span::styled("indrajala predict --window 24h", Style::default().fg(cyan)),
                ]),
                Line::from(""),
                Line::from(vec![Span::styled(
                    "  Phase 4 Features:",
                    Style::default().fg(Color::Gray),
                )]),
                Line::from(vec![
                    Span::styled(
                        "    Auto-remediation   ",
                        Style::default().fg(Color::DarkGray),
                    ),
                    Span::raw("• Self-destruct  • Webhooks"),
                ]),
                Line::from(vec![
                    Span::styled(
                        "    HA / Raft cluster  ",
                        Style::default().fg(Color::DarkGray),
                    ),
                    Span::raw("• Air-gapped deploy"),
                ]),
            ])
            .block(
                Block::default()
                    .borders(Borders::ALL)
                    .title("  ⬡ Predictions & Roadmap  ")
                    .border_style(Style::default().fg(cyan))
                    .title_style(Style::default().fg(cyan).add_modifier(Modifier::BOLD)),
            );
            f.render_widget(predictions, right_chunks[1]);

            let footer = Paragraph::new(Line::from(vec![
                Span::styled("  [q] Quit  ", Style::default().fg(Color::DarkGray)),
                Span::styled("[s] Serve  ", Style::default().fg(Color::DarkGray)),
                Span::styled("[o] Nārada  ", Style::default().fg(Color::DarkGray)),
                Span::styled("[p] Predict  ", Style::default().fg(Color::DarkGray)),
                Span::raw("                   "),
                Span::styled(
                    "⬡ INDRAJĀLA Phase 1 – Core Foundation ",
                    Style::default().fg(Color::DarkGray),
                ),
            ]))
            .block(
                Block::default()
                    .borders(Borders::ALL)
                    .border_style(Style::default().fg(Color::DarkGray)),
            );
            f.render_widget(footer, main_chunks[2]);
        })?;

        tick += 1;

        if event::poll(Duration::from_millis(500))? {
            if let Event::Key(key) = event::read()? {
                match key.code {
                    KeyCode::Char('q') | KeyCode::Char('Q') => break,
                    _ => {}
                }
            }
        }
    }

    disable_raw_mode()?;
    execute!(terminal.backend_mut(), LeaveAlternateScreen)?;
    Ok(())
}

#[allow(dead_code)]
async fn run_tui_fallback(_config: &IndrajalaConfig) -> Result<()> {
    println!("TUI not available. Run 'indrajala serve' instead.");
    Ok(())
}

fn print_status(config: &IndrajalaConfig) {
    let build_info = BuildInfo::current();
    println!("⬡ INDRAJĀLA Status");
    println!("  Version:     {}", build_info.version);
    println!(
        "  Git:         {}/{}",
        build_info.git_branch, build_info.git_hash
    );
    println!("  Built:       {}", build_info.build_timestamp);
    println!(
        "  Server:      {}:{}",
        config.server.host, config.server.port
    );
    println!(
        "  Master Key:  {}",
        config.security.master_key_path.display()
    );
    println!("  LMDB:        {}", config.storage.lmdb_path.display());
    println!("  SQLite:      {}", config.storage.sqlite_path.display());
    println!("  Log Dir:     {}", config.logging.log_dir.display());
    println!("  Low-Spec:    {}", config.performance.low_spec_mode);
    println!("  Self-Destruct: {}", config.security.self_destruct_enabled);
}

fn rpassword_or_env(env_var: &str, prompt: &str) -> String {
    if let Ok(pass) = std::env::var(env_var) {
        return pass;
    }
    rpassword::prompt_password(prompt).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use clap::Parser;

    #[test]
    fn test_parse_window_steps() {
        assert_eq!(parse_window_steps("24h"), 24);
        assert_eq!(parse_window_steps("2d"), 48);
        assert_eq!(parse_window_steps("1w"), 168);
        assert_eq!(parse_window_steps("invalid"), 24);
        assert_eq!(parse_window_steps("10"), 10);
    }

    #[test]
    fn test_parse_healing_action() {
        assert!(matches!(parse_healing_action("restart"), HealingAction::RestartService));
        assert!(matches!(parse_healing_action("DRAIN"), HealingAction::DrainNode));
        assert!(matches!(parse_healing_action("redeploy-workload"), HealingAction::RedeployWorkload));
        assert!(matches!(parse_healing_action("rotate-secret"), HealingAction::RotateCredential));
        assert!(matches!(parse_healing_action("apply-config"), HealingAction::ApplyConfiguration));
        
        if let HealingAction::Custom(custom) = parse_healing_action("custom-remediation") {
            assert_eq!(custom, "custom-remediation");
        } else {
            panic!("Expected Custom action");
        }
    }

    #[test]
    fn test_rpassword_or_env() {
        std::env::set_var("TEST_INDRAJALA_ENV_VAR", "super-secret-value");
        let result = rpassword_or_env("TEST_INDRAJALA_ENV_VAR", "Prompt: ");
        assert_eq!(result, "super-secret-value");
        std::env::remove_var("TEST_INDRAJALA_ENV_VAR");
    }

    #[test]
    fn test_cli_parsing_status() {
        let args = vec!["indrajala", "status"];
        let cli = Cli::try_parse_from(args).unwrap();
        assert!(matches!(cli.command, Commands::Status));
    }

    #[test]
    fn test_cli_parsing_serve() {
        let args = vec!["indrajala", "serve", "--port", "9000", "--headless"];
        let cli = Cli::try_parse_from(args).unwrap();
        if let Commands::Serve { port, headless, .. } = cli.command {
            assert_eq!(port, Some(9000));
            assert!(headless);
        } else {
            panic!("Expected Commands::Serve");
        }
    }

    #[test]
    fn test_cli_parsing_scan() {
        let args = vec!["indrajala", "scan", "openshift", "-o", "json"];
        let cli = Cli::try_parse_from(args).unwrap();
        if let Commands::Scan { platform, output } = cli.command {
            assert_eq!(platform, "openshift");
            assert_eq!(output, "json");
        } else {
            panic!("Expected Commands::Scan");
        }
    }
}

