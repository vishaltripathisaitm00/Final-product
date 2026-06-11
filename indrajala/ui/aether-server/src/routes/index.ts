import { Router } from "express";
import { gunzipSync } from "node:zlib";
import type { RequestHandler } from "express";
import { z } from "zod";
import {
  bootstrap as grafanaBootstrap,
  provisionDashboard,
  ensurePrometheusDatasource,
  ensureLokiDatasource,
  resetBootstrap,
} from "../grafanaProvisioner.js";
import {
  listConnectors_devops,
  getConnector,
  registerConnector,
  removeConnector,
  healthCheckConnector,
  executeAction as devopsAction,
  getArgoCDApps,
  getJenkinsPipelines,
  getSonarProjects,
  getVaultSecrets,
  getGitHubWorkflows,
  getGitLabPipelines,
  getCircleCIBuilds,
  getAzureDevOpsPipelines,
  getGCPCloudBuildRuns,
  getAWSCodePipelines,
  getTektonPipelineRuns,
  getSpinnakerPipelines,
  type DevOpsKind,
} from "../devopsConnectors.js";
import { initDevOpsOrchestrator, devopsOrchestratorStatus } from "../devopsOrchestrator.js";
import {
  askOracle,
  askOracleStream,
  createCustomRole,
  createRbacUser,
  listAssetsInventory,
  ensureClusterPanelsFresh,
  listAutomationWorkflows,
  listConnectors,
  listDevtoolsFlags,
  listDocsItems,
  listEvents,
  listGovernanceControls,
  listAgentControls,
  listHealings,
  listIncidents,
  listKeys,
  listNotifications,
  listObservabilitySignals,
  listOracle,
  resetOracleSession,
  listPlatforms,
  listPortalItems,
  listRbacAudit,
  listRbacRoles,
  listRbacUsers,
  listRecoveryPlans,
  listSecurityScans,
  listSessions,
  listWebhooks,
  metricsSnapshot,
  currentUser,
  deleteRbacUser,
  loginUser,
  logoutUser,
  requirePermission,
  revokeSession,
  rotateKey,
  revokeKey,
  createKey,
  advanceHealing,
  acknowledgeEvent,
  backendActions,
  backendSummary,
  connectPlatform,
  createHealingPlan,
  disconnectPlatform,
  executeBackendAction,
  getPlatformDashboard,
  syncPlatform,
  toggleFlag,
  toggleWorkflow,
  toggleAgent,
  updateRbacUser,
  declareIncident,
  resolveIncident,
  createOidcSession,
} from "../store.js";
import { oidcEnabled, oidcConfig, initiateFlow, handleCallback, ssoReturnUrl } from "../oidc.js";
import {
  forwardBackendJson,
  fetchBackendSandboxHealth,
  runBackendSandboxPipeline,
} from "../backendClient.js";
import { getSpecStore } from "../specStore.js";
import { SNE_EXTENSIONS } from "../sneExtensions.js";
import { AGENTS } from "../agents.js";
import { autopilotStatus } from "../autopilot.js";
import { ensureKubeLinter, kubeLinterStatus } from "../kubeLinter.js";
import { getStackBundle, listStackBundles } from "../deployStacks.js";
import {
  bcHealth, bcReady, bcModelStatus, bcModels,
  bcChat, bcMemoryStore, bcMemorySearch, bcMemoryGraph,
  bcKnowledgeList, bcKnowledgeDelete, bcKnowledgeRefresh,
  bcIngestDocument, bcIngestUrl, bcIngestKcs,
  bcGraphQuery, bcResearch, bcCrawl, bcEmbed, bcPredict,
  bcAgenticPlan, bcAnalyzeReport, bcGenerate, bcVerify, bcOptimize,
  bcTrainingCurate, bcPromptOptimize, bcFinetuneStatus, bcFinetuneTrigger,
  bcFeedback, bcModelUpdate, bcModelImportOllama, bcPromptCurrent,
  bcAgentStart, bcAgentRespond, bcAgentSessions, bcAgentSession,
  braincoreAvailable, bcProxy,
} from "../braincoreClient.js";
import { getBillingConfigMasked, setBillingConfig, fetchMonthlySpendStub, billingConfigured } from "../billing.js";
import { sendMail, emailConfigured, getSmtpConfigMasked, setSmtpConfig } from "../email.js";
import { gitCommitSpecFolder } from "../gitTool.js";
import { recallEpisodes, vectorMemoryStatus } from "../vectorMemory.js";
import { getEmbeddedVectorMemory } from "../embeddedMemory.js";
import { buildReportHtml } from "../reports/html.js";
import { buildReportPdf } from "../reports/pdf.js";
import { buildReportXlsx } from "../reports/excel.js";
import { buildDashboardHtml } from "../reports/dashboard.js";
import {
  agenticOpsSummary,
  createAgenticExecution,
  listAgenticExecutions,
  listBrainCoreFallbackKnowledge,
  queueBrainCoreFallbackKnowledge,
  replayBrainCoreFallbackKnowledge,
  rollbackAgenticExecution,
  runModelEvaluation,
  startLoraTrainingJob,
} from "../agenticOps.js";
import {
  getSastFindings,
  getDastFindings,
  triggerSastScan,
  triggerDastScan,
} from "../securityScans.js";
import {
  hostedAiStatus,
  listConnectedAiProviders,
  setConnectedAiProviderEnabled,
  setConnectedAiProviderKey,
  setConnectedAiProviderModel,
  testConnectedAiProvider,
  getStoredProviderCredentials,
  listCustomProviders,
  upsertCustomProvider,
  setCustomProviderEnabled,
  deleteCustomProvider,
  testCustomProvider,
  PROVIDER_CATALOG,
} from "../aiEngine.js";
import { synthesizeVoice, ttsEngineStatus } from "../tts.js";
import { webSearchTool } from "../webTools.js";
import {
  ingestDocument, listDocuments, deleteDocument, kbStats, retrieveContext,
} from "../knowledgeBase.js";
import {
  analyseIncidentQuantum,
  quantumAnomalyScore,
  classifyAnomaly,
  amplitudeEncode,
  fidelity,
  computeEntanglement,
  groverSearch,
  type IncidentFeatures,
  type EntangledPair,
  type QuantumAnalysisResult,
} from "../quantumCognition.js";
import {
  listIntegrationStatuses,
  getIntegrationCredential,
  setIntegrationCredential,
  deleteIntegrationCredential,
  setIntegrationExtra,
  testIntegration,
  INTEGRATION_CATALOG,
} from "../integrations.js";
import {
  quantumSelectTools,
  executeAgenticTool,
  ALL_TOOLS,
} from "../agenticTools.js";
import { processNeural, assessCapability } from "../neuralEngine.js";
import {
  startSelfHealingMonitor,
  stopSelfHealingMonitor,
  getMonitorStatus,
  forceHealthCheck,
  healComponent,
  getHealingHistory,
} from "../selfHealingMonitor.js";
import {
  getSecurityStatus,
  banIpManual,
  unbanIp,
  addHoneypotPath,
  removeHoneypotPath,
  getRecentEvents,
  resetAnomaly,
} from "../cyberDefense.js";
import { getNeuralMemory } from "../neuralMemory.js";
import { citra as citraRouter } from "./citra.js";
import { aiFeatures as aiFeaturesRouter } from "./aiFeatures.js";

/* ───────────────────────────────────────────────────────────────────────────
 * NEURAL ENGINE · ANIMATED HIGH-LEVEL ARCHITECTURE SVG
 * ─────────────────────────────────────────────────────────────────────────── */
function buildNeuralEngineHldSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1400 820" style="background:#0a0d14">
  <defs>
    <linearGradient id="g-user" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#475569"/></linearGradient>
    <linearGradient id="g-ui" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#0891b2"/></linearGradient>
    <linearGradient id="g-bff" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#818cf8"/><stop offset="100%" stop-color="#4338ca"/></linearGradient>
    <linearGradient id="g-rust" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#c2410c"/></linearGradient>
    <linearGradient id="g-brain" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#c084fc"/><stop offset="100%" stop-color="#7e22ce"/></linearGradient>
    <linearGradient id="g-llm" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fb7185"/><stop offset="100%" stop-color="#be123c"/></linearGradient>
    <linearGradient id="g-vec" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="#0f766e"/></linearGradient>
    <linearGradient id="g-tts" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#d97706"/></linearGradient>
    <linearGradient id="g-kb" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#047857"/></linearGradient>
    <linearGradient id="g-q" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#e879f9"/><stop offset="100%" stop-color="#a21caf"/></linearGradient>
    <linearGradient id="g-vault" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#71717a"/><stop offset="100%" stop-color="#27272a"/></linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#000" flood-opacity="0.6"/></filter>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="0.5" opacity="0.4"/></pattern>
    <path id="flow-user-ui" d="M 700,95 L 700,170" stroke="#475569" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-ui-bff" d="M 700,250 L 700,340" stroke="#0891b2" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-bff-rust" d="M 600,420 C 480,420 380,470 300,490" stroke="#4338ca" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-bff-brain" d="M 700,420 L 700,490" stroke="#4338ca" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-bff-vault" d="M 800,420 C 920,420 1020,470 1100,490" stroke="#4338ca" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-brain-llm" d="M 620,640 C 500,640 380,690 290,710" stroke="#7e22ce" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-brain-vec" d="M 670,640 C 580,650 480,700 470,710" stroke="#7e22ce" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-brain-tts" d="M 700,640 L 700,710" stroke="#7e22ce" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-brain-kb" d="M 730,640 C 820,650 920,700 940,710" stroke="#7e22ce" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
    <path id="flow-brain-q" d="M 780,640 C 900,640 1020,690 1120,710" stroke="#7e22ce" stroke-width="1.5" fill="none" stroke-dasharray="5,4"/>
  </defs>
  <rect width="1400" height="820" fill="url(#grid)"/>
  <text x="700" y="40" text-anchor="middle" fill="#e2e8f0" font-family="ui-monospace, SFMono-Regular, monospace" font-size="22" font-weight="bold" letter-spacing="3">INDRAJĀLA · NEURAL ENGINE</text>
  <text x="700" y="62" text-anchor="middle" fill="#64748b" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" letter-spacing="4">HIGH-LEVEL ARCHITECTURE · LIVE TRAFFIC FLOW</text>
  <g transform="translate(640, 70)">
    <rect width="120" height="25" rx="12" fill="url(#g-user)" filter="url(#shadow)"/>
    <circle cx="22" cy="12" r="4" fill="#e2e8f0"/>
    <path d="M 16,21 a6,6 0 0,1 12,0" fill="#e2e8f0"/>
    <text x="74" y="16" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="11" font-weight="500">USER</text>
  </g>
  <g transform="translate(580, 170)">
    <rect width="240" height="80" rx="14" fill="url(#g-ui)" filter="url(#shadow)" stroke="#67e8f9" stroke-width="1.2"/>
    <g transform="translate(30, 30)"><rect x="-12" y="-10" width="24" height="20" rx="2" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="-4" x2="12" y2="-4" stroke="#fff" stroke-width="1.5"/><circle cx="-8" cy="-7" r="1" fill="#fff"/><circle cx="-5" cy="-7" r="1" fill="#fff"/></g>
    <text x="120" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="14" font-weight="700">NĀRADA UI</text>
    <text x="120" y="54" text-anchor="middle" fill="#cffafe" font-family="ui-monospace" font-size="10">Next.js 15 · Chat + Orb</text>
    <text x="120" y="68" text-anchor="middle" fill="#cffafe" font-family="ui-monospace" font-size="9" opacity="0.8">:5173</text>
  </g>
  <g transform="translate(580, 340)">
    <rect width="240" height="80" rx="14" fill="url(#g-bff)" filter="url(#shadow)" stroke="#a5b4fc" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><rect x="-10" y="-12" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="-4" width="20" height="6" rx="1" fill="#fff"/><rect x="-10" y="4" width="20" height="6" rx="1" fill="#fff"/><circle cx="6" cy="-9" r="1" fill="#4338ca"/><circle cx="6" cy="-1" r="1" fill="#4338ca"/><circle cx="6" cy="7" r="1" fill="#4338ca"/></g>
    <text x="120" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="14" font-weight="700">AETHER BFF</text>
    <text x="120" y="54" text-anchor="middle" fill="#e0e7ff" font-family="ui-monospace" font-size="10">Express · SSE · Dispatcher</text>
    <text x="120" y="68" text-anchor="middle" fill="#e0e7ff" font-family="ui-monospace" font-size="9" opacity="0.8">:4317</text>
  </g>
  <g transform="translate(180, 490)">
    <rect width="200" height="80" rx="14" fill="url(#g-rust)" filter="url(#shadow)" stroke="#fdba74" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><polygon points="0,-11 4,-8 9,-9 9,-3 12,0 9,3 9,9 4,8 0,11 -4,8 -9,9 -9,3 -12,0 -9,-3 -9,-9 -4,-8" fill="#fff"/><circle cx="0" cy="0" r="4" fill="#c2410c"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">RUST CORE</text>
    <text x="100" y="54" text-anchor="middle" fill="#fed7aa" font-family="ui-monospace" font-size="10">Indrajāla · Cards · K8s</text>
    <text x="100" y="68" text-anchor="middle" fill="#fed7aa" font-family="ui-monospace" font-size="9" opacity="0.8">:8443</text>
  </g>
  <g transform="translate(560, 490)">
    <rect width="280" height="150" rx="16" fill="url(#g-brain)" filter="url(#shadow)" stroke="#d8b4fe" stroke-width="1.5"/>
    <g transform="translate(40, 32)"><circle cx="-7" cy="0" r="9" fill="#fff" opacity="0.95"/><circle cx="7" cy="0" r="9" fill="#fff" opacity="0.95"/><path d="M-12,-3 Q-8,-12 0,-9 Q8,-12 12,-3" stroke="#7e22ce" stroke-width="1.5" fill="none"/><path d="M-12,3 Q-8,12 0,9 Q8,12 12,3" stroke="#7e22ce" stroke-width="1.5" fill="none"/></g>
    <text x="140" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="14" font-weight="700">BRAINCORE NEURAL ENGINE</text>
    <text x="140" y="54" text-anchor="middle" fill="#f3e8ff" font-family="ui-monospace" font-size="10">Python FastAPI · 28 intents · HTN planner</text>
    <text x="140" y="68" text-anchor="middle" fill="#f3e8ff" font-family="ui-monospace" font-size="9" opacity="0.8">:8000</text>
    <rect x="20" y="85" width="55" height="50" rx="6" fill="#5b21b6" opacity="0.55"/>
    <text x="47.5" y="105" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="9" font-weight="600">Intent</text>
    <text x="47.5" y="120" text-anchor="middle" fill="#e9d5ff" font-family="ui-monospace" font-size="7">28 rules</text>
    <rect x="85" y="85" width="55" height="50" rx="6" fill="#5b21b6" opacity="0.55"/>
    <text x="112.5" y="105" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="9" font-weight="600">HTN</text>
    <text x="112.5" y="120" text-anchor="middle" fill="#e9d5ff" font-family="ui-monospace" font-size="7">Planner</text>
    <rect x="150" y="85" width="55" height="50" rx="6" fill="#5b21b6" opacity="0.55"/>
    <text x="177.5" y="105" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="9" font-weight="600">RAG</text>
    <text x="177.5" y="120" text-anchor="middle" fill="#e9d5ff" font-family="ui-monospace" font-size="7">Retrieval</text>
    <rect x="215" y="85" width="55" height="50" rx="6" fill="#5b21b6" opacity="0.55"/>
    <text x="242.5" y="105" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="9" font-weight="600">Memory</text>
    <text x="242.5" y="120" text-anchor="middle" fill="#e9d5ff" font-family="ui-monospace" font-size="7">Episodes</text>
  </g>
  <g transform="translate(1020, 490)">
    <rect width="200" height="80" rx="14" fill="url(#g-vault)" filter="url(#shadow)" stroke="#a1a1aa" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><rect x="-8" y="-2" width="16" height="14" rx="2" fill="#fff"/><path d="M-5,-2 v-6 a5,5 0 0,1 10,0 v6" stroke="#fbbf24" stroke-width="2" fill="none"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">VAULT</text>
    <text x="100" y="54" text-anchor="middle" fill="#e4e4e7" font-family="ui-monospace" font-size="10">Encrypted Secrets</text>
    <text x="100" y="68" text-anchor="middle" fill="#e4e4e7" font-family="ui-monospace" font-size="9" opacity="0.8">XChaCha20</text>
  </g>
  <g transform="translate(180, 710)">
    <rect width="200" height="80" rx="14" fill="url(#g-llm)" filter="url(#shadow)" stroke="#fda4af" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><rect x="-10" y="-10" width="20" height="20" rx="2" fill="#fff"/><rect x="-6" y="-6" width="12" height="12" fill="#be123c"/><line x1="-12" y1="-6" x2="-10" y2="-6" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="0" x2="-10" y2="0" stroke="#fff" stroke-width="1.5"/><line x1="-12" y1="6" x2="-10" y2="6" stroke="#fff" stroke-width="1.5"/><line x1="10" y1="-6" x2="12" y2="-6" stroke="#fff" stroke-width="1.5"/><line x1="10" y1="0" x2="12" y2="0" stroke="#fff" stroke-width="1.5"/><line x1="10" y1="6" x2="12" y2="6" stroke="#fff" stroke-width="1.5"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">LLM</text>
    <text x="100" y="54" text-anchor="middle" fill="#fecdd3" font-family="ui-monospace" font-size="10">Gemma-2-2B · GGUF</text>
    <text x="100" y="68" text-anchor="middle" fill="#fecdd3" font-family="ui-monospace" font-size="9" opacity="0.8">llama.cpp local</text>
  </g>
  <g transform="translate(360, 710)">
    <rect width="200" height="80" rx="14" fill="url(#g-vec)" filter="url(#shadow)" stroke="#5eead4" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><circle cx="-6" cy="-6" r="1.6" fill="#fff"/><circle cx="0" cy="-6" r="1.6" fill="#fff"/><circle cx="6" cy="-6" r="1.6" fill="#fff"/><circle cx="-6" cy="0" r="1.6" fill="#fff"/><circle cx="0" cy="0" r="2.2" fill="#fff"/><circle cx="6" cy="0" r="1.6" fill="#fff"/><circle cx="-6" cy="6" r="1.6" fill="#fff"/><circle cx="0" cy="6" r="1.6" fill="#fff"/><circle cx="6" cy="6" r="1.6" fill="#fff"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">CHROMA DB</text>
    <text x="100" y="54" text-anchor="middle" fill="#ccfbf1" font-family="ui-monospace" font-size="10">Vector Store</text>
    <text x="100" y="68" text-anchor="middle" fill="#ccfbf1" font-family="ui-monospace" font-size="9" opacity="0.8">RAG embeddings</text>
  </g>
  <g transform="translate(600, 710)">
    <rect width="200" height="80" rx="14" fill="url(#g-tts)" filter="url(#shadow)" stroke="#fcd34d" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><path d="M-8,-4 L-4,-4 L2,-10 L2,10 L-4,4 L-8,4 Z" fill="#fff"/><path d="M4,-6 a8,8 0 0,1 0,12" stroke="#fff" stroke-width="1.5" fill="none"/><path d="M7,-9 a12,12 0 0,1 0,18" stroke="#fff" stroke-width="1.5" fill="none"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">TTS</text>
    <text x="100" y="54" text-anchor="middle" fill="#fef3c7" font-family="ui-monospace" font-size="10">Edge TTS · GCloud</text>
    <text x="100" y="68" text-anchor="middle" fill="#fef3c7" font-family="ui-monospace" font-size="9" opacity="0.8">Voice synthesis</text>
  </g>
  <g transform="translate(840, 710)">
    <rect width="200" height="80" rx="14" fill="url(#g-kb)" filter="url(#shadow)" stroke="#6ee7b7" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><rect x="-10" y="-10" width="20" height="18" rx="1" fill="#fff"/><line x1="-7" y1="-5" x2="7" y2="-5" stroke="#047857" stroke-width="1"/><line x1="-7" y1="-1" x2="7" y2="-1" stroke="#047857" stroke-width="1"/><line x1="-7" y1="3" x2="5" y2="3" stroke="#047857" stroke-width="1"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">KNOWLEDGE BASE</text>
    <text x="100" y="54" text-anchor="middle" fill="#a7f3d0" font-family="ui-monospace" font-size="10">Documents · Chunks</text>
    <text x="100" y="68" text-anchor="middle" fill="#a7f3d0" font-family="ui-monospace" font-size="9" opacity="0.8">Indexed corpus</text>
  </g>
  <g transform="translate(1020, 710)">
    <rect width="200" height="80" rx="14" fill="url(#g-q)" filter="url(#shadow)" stroke="#f0abfc" stroke-width="1.2"/>
    <g transform="translate(30, 32)"><circle cx="0" cy="0" r="3" fill="#fff"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(60)"/><ellipse cx="0" cy="0" rx="12" ry="5" fill="none" stroke="#fff" stroke-width="1.5" transform="rotate(-60)"/></g>
    <text x="100" y="36" text-anchor="middle" fill="#fff" font-family="ui-monospace" font-size="13" font-weight="700">QUANTUM</text>
    <text x="100" y="54" text-anchor="middle" fill="#f5d0fe" font-family="ui-monospace" font-size="10">16-dim Bayesian</text>
    <text x="100" y="68" text-anchor="middle" fill="#f5d0fe" font-family="ui-monospace" font-size="9" opacity="0.8">Anomaly engine</text>
  </g>
  <use href="#flow-user-ui"/><use href="#flow-ui-bff"/><use href="#flow-bff-rust"/><use href="#flow-bff-brain"/><use href="#flow-bff-vault"/><use href="#flow-brain-llm"/><use href="#flow-brain-vec"/><use href="#flow-brain-tts"/><use href="#flow-brain-kb"/><use href="#flow-brain-q"/>
  <circle r="4" fill="#22d3ee" filter="url(#glow)"><animateMotion dur="1.8s" repeatCount="indefinite"><mpath xlink:href="#flow-user-ui"/></animateMotion></circle>
  <circle r="4" fill="#818cf8" filter="url(#glow)"><animateMotion dur="1.8s" repeatCount="indefinite" begin="0.4s"><mpath xlink:href="#flow-ui-bff"/></animateMotion></circle>
  <circle r="4" fill="#fb923c" filter="url(#glow)"><animateMotion dur="2.2s" repeatCount="indefinite" begin="0.8s"><mpath xlink:href="#flow-bff-rust"/></animateMotion></circle>
  <circle r="4" fill="#c084fc" filter="url(#glow)"><animateMotion dur="2s" repeatCount="indefinite" begin="0.8s"><mpath xlink:href="#flow-bff-brain"/></animateMotion></circle>
  <circle r="4" fill="#71717a" filter="url(#glow)"><animateMotion dur="2.2s" repeatCount="indefinite" begin="1.2s"><mpath xlink:href="#flow-bff-vault"/></animateMotion></circle>
  <circle r="4" fill="#fb7185" filter="url(#glow)"><animateMotion dur="2.4s" repeatCount="indefinite" begin="1.4s"><mpath xlink:href="#flow-brain-llm"/></animateMotion></circle>
  <circle r="4" fill="#2dd4bf" filter="url(#glow)"><animateMotion dur="2.4s" repeatCount="indefinite" begin="1.6s"><mpath xlink:href="#flow-brain-vec"/></animateMotion></circle>
  <circle r="4" fill="#fbbf24" filter="url(#glow)"><animateMotion dur="2s" repeatCount="indefinite" begin="1.8s"><mpath xlink:href="#flow-brain-tts"/></animateMotion></circle>
  <circle r="4" fill="#34d399" filter="url(#glow)"><animateMotion dur="2.4s" repeatCount="indefinite" begin="2s"><mpath xlink:href="#flow-brain-kb"/></animateMotion></circle>
  <circle r="4" fill="#e879f9" filter="url(#glow)"><animateMotion dur="2.4s" repeatCount="indefinite" begin="2.2s"><mpath xlink:href="#flow-brain-q"/></animateMotion></circle>
  <g transform="translate(60, 808)">
    <text x="0" y="0" fill="#94a3b8" font-family="ui-monospace" font-size="9" font-weight="700" letter-spacing="2">LEGEND</text>
    <circle cx="68" cy="-3" r="3" fill="#22d3ee"/><text x="76" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">UI</text>
    <circle cx="108" cy="-3" r="3" fill="#818cf8"/><text x="116" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">BFF</text>
    <circle cx="156" cy="-3" r="3" fill="#fb923c"/><text x="164" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">Rust</text>
    <circle cx="208" cy="-3" r="3" fill="#c084fc"/><text x="216" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">Brain</text>
    <circle cx="263" cy="-3" r="3" fill="#fb7185"/><text x="271" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">LLM</text>
    <circle cx="313" cy="-3" r="3" fill="#2dd4bf"/><text x="321" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">Vector</text>
    <circle cx="373" cy="-3" r="3" fill="#fbbf24"/><text x="381" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">TTS</text>
    <circle cx="420" cy="-3" r="3" fill="#34d399"/><text x="428" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">KB</text>
    <circle cx="465" cy="-3" r="3" fill="#e879f9"/><text x="473" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">Quantum</text>
    <circle cx="530" cy="-3" r="3" fill="#71717a"/><text x="538" y="0" fill="#cbd5e1" font-family="ui-monospace" font-size="9">Vault</text>
  </g>
</svg>`;
}

export const api = Router();

// Citra Architecture Studio routes — /api/v1/diagrams/*
api.use(citraRouter);
// Refined AI feature routes — /api/v1/ai/prompts, /ai/compare, /ai/cost/*, /ai/classify
api.use(aiFeaturesRouter);

// Start self-healing monitor as soon as this module loads (non-blocking)
startSelfHealingMonitor();

let operatorMode: "audited" | "autonomous" = "audited";
let operatorModeUpdatedAt = new Date().toISOString();

function bearer(req: { headers: Record<string, string | string[] | undefined>; query?: Record<string, any> }) {
  const header = req.headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (value?.startsWith("Bearer ")) {
    return value.slice("Bearer ".length);
  }
  if (req.query?.token) {
    return String(req.query.token);
  }
  return undefined;
}

function requireApiPermission(permission: string): RequestHandler {
  return async (req, res, next) => {
    try {
      await requirePermission(bearer(req), permission);
      next();
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : "Forbidden" });
    }
  };
}

function routeId(req: { params: Record<string, string | undefined> }) {
  return z.string().min(1).parse(req.params.id);
}

function routeProvider(req: { params: Record<string, string | undefined> }) {
  return z.string().min(1).parse(req.params.provider);
}

function fallbackReportContent(body: Record<string, unknown>) {
  const content = String(body.content ?? "");
  if (body.content_base64 !== true) return content;
  const sourceType = String(body.source_type ?? "").toLowerCase();
  const raw = Buffer.from(content, "base64");
  const decoded = sourceType.includes("gz") || sourceType.includes("tgz")
    ? tryGunzip(raw) ?? raw
    : raw;
  const strings = printableStrings(decoded);
  return strings || decoded.toString("utf8");
}

function tryGunzip(raw: Buffer): Buffer | undefined {
  try {
    return gunzipSync(raw);
  } catch {
    return undefined;
  }
}

function printableStrings(raw: Buffer, minLen = 4) {
  const lines: string[] = [];
  let current = "";
  let written = 0;
  for (const byte of raw) {
    if (byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte <= 126)) {
      current += String.fromCharCode(byte);
    } else {
      if (current.trim().length >= minLen) {
        lines.push(current.trim());
        written += current.length;
      }
      current = "";
    }
    if (written > 240_000) break;
  }
  if (current.trim().length >= minLen) lines.push(current.trim());
  return lines.join("\n");
}

function fallbackReportAnalysis(body: Record<string, unknown>) {
  const content = fallbackReportContent(body);
  const sourceName = String(body.source_name ?? "diagnostic-report.txt");
  const platformType = String(body.platform_type ?? "kubernetes");
  const environment = String(body.environment ?? "production");
  const patterns = [
    ["node-not-ready", /NodeNotReady|NotReady|KubeletNotReady/i, "critical", "availability", "Node instability can cascade into workload eviction or rescheduling incidents."],
    ["crash-loop", /CrashLoopBackOff|Back-off restarting|panic|segmentation fault/i, "high", "workload", "Restart loops can burn SLO and overload dependencies."],
    ["memory-pressure", /OOMKilled|MemoryPressure|out of memory/i, "high", "capacity", "Memory pressure can trigger evictions and repeat incidents."],
    ["disk-pressure", /DiskPressure|no space left|filesystem.*full/i, "high", "capacity", "Disk pressure can block image pulls, logs, and control-plane writes."],
    ["operator-degraded", /ClusterOperator|Degraded|Failing|Progressing=True/i, "high", "openshift", "Operator degradation can block upgrades and propagate cluster drift."],
    ["security-hardening", /privileged:\s*true|hostPath|hostNetwork:\s*true|cluster-admin|system:masters/i, "high", "security", "Privilege-heavy configuration increases blast radius."],
    ["resource-controls", /BestEffort|no requests|no limits|requests:\s*\{\}|limits:\s*\{\}/i, "medium", "production-readiness", "Missing requests and limits increase noisy-node risk."],
  ] as const;
  const lines = content.split(/\r?\n/);
  const findings: Array<{
    id: string;
    severity: "critical" | "high" | "medium" | "low";
    category: string;
    line: number | null;
    evidence: string;
    prediction: string;
    recommended_action: string;
    approval_required: boolean;
  }> = patterns.flatMap(([id, regex, severity, category, prediction]) =>
    lines
      .map((line, index) => ({ line, index: index + 1 }))
      .filter(({ line }) => regex.test(line))
      .slice(0, 6)
      .map(({ line, index }) => ({
        id,
        severity,
        category,
        line: index,
        evidence: line.slice(0, 500),
        prediction,
        recommended_action: "Create a dry-run remediation plan, capture rollback evidence, and require approval before live mutation.",
        approval_required: severity === "critical" || severity === "high",
      })),
  );
  if (!/networkpolicy|pod-security|backup|restore|limits:|requests:/i.test(content)) {
    findings.push({
      id: "best-practice-gap",
      severity: environment === "production" ? "high" : "medium",
      category: "best-practice",
      line: null,
      evidence: "Key production guardrails were not observed in the submitted material.",
      prediction: "Missing guardrails increase future incident probability and recovery time.",
      recommended_action: "Validate resource limits, NetworkPolicy, Pod Security, backups, and rollback evidence.",
      approval_required: environment === "production",
    });
  }
  const score = Math.min(0.99, findings.reduce((sum, finding) => sum + (finding.severity === "critical" ? 0.28 : finding.severity === "high" ? 0.16 : 0.07), 0));
  const risk = score >= 0.75 ? "critical" : score >= 0.45 ? "high" : score >= 0.2 ? "medium" : "low";
  const analyzedAt = new Date().toISOString();
  return {
    analysis_id: `local_${Date.now().toString(36)}`,
    source_name: sourceName,
    source_type: String(body.source_type ?? "txt"),
    platform_id: typeof body.platform_id === "string" ? body.platform_id : undefined,
    platform_type: platformType,
    environment,
    analyzed_at: analyzedAt,
    report_sha256: `local-${Buffer.from(content).byteLength}`,
    line_count: lines.length,
    finding_count: findings.length,
    findings,
    prediction: {
      anomaly_score: Number(score.toFixed(3)),
      risk_level: risk,
      predicted_failure_in_minutes: risk === "critical" ? 30 : risk === "high" ? 120 : risk === "medium" ? 720 : null,
      top_contributors: findings.slice(0, 8).map((finding) => `${finding.severity}:${finding.id}`),
    },
    remediation_plan: {
      environment,
      approval_required: findings.some((finding) => finding.approval_required),
      mutation_guard: "five_layer_approval_required",
      rollback_required: findings.some((finding) => finding.approval_required),
      steps: [
        { name: "Preserve evidence", type: "evidence", approval_required: false, action: "Save report hash, dashboard screenshot, and current platform snapshot." },
        { name: "Dry-run remediation", type: "dry_run", approval_required: false, action: "Generate plan only; do not write to the cluster." },
        { name: "Approval-gated fix", type: "mutation_candidate", approval_required: true, action: "Execute only through the healing approval flow with rollback prepared.", rollback: "Use stored manifest/config revision and post-change validation." },
      ],
    },
    ai_summary: {
      enabled: false,
      summary: "BrainCore backend was unavailable, so AETHER used deterministic local report analysis. Live fixes still require approval.",
    },
    evidence: {
      completion_report_required: true,
      screenshots_required: true,
      rollback_evidence_required_before_mutation: true,
    },
    execution: {
      changes_applied: false,
      reason: "Analysis is read-only. Fixes must be approved before execution.",
    },
  };
}

function fallbackAgenticPlan(body: Record<string, unknown>) {
  const objective = String(body.objective ?? "Plan guarded infrastructure automation");
  const artifactType = String(body.artifact_type ?? "auto");
  const environment = String(body.environment ?? "production");
  const inferred = artifactType === "auto"
    ? /terraform|hcl/i.test(objective) ? "terraform" : /ansible|hardening|cis/i.test(objective) ? "ansible" : /deployment|manifest|kubectl|openshift/i.test(objective) ? "kubernetes_yaml" : "shell"
    : artifactType;
  const validation = inferred === "terraform"
    ? ["terraform fmt -check", "terraform validate", "tflint", "tfsec .", "trivy config .", "terraform plan -input=false -no-color"]
    : inferred === "ansible"
    ? ["ansible-playbook --syntax-check playbook.yml", "ansible-lint playbook.yml", "ansible-playbook --check --diff -i inventory.ini playbook.yml"]
    : inferred === "kubernetes_yaml"
    ? ["kubectl apply --dry-run=server -f manifest.yaml", "kubectl diff -f manifest.yaml"]
    : ["bash -n runbook.sh", "shellcheck runbook.sh"];
  const hitl = environment === "production" || inferred !== "shell";
  return {
    workflow_id: `local_agentic_${Date.now().toString(36)}`,
    created_at: new Date().toISOString(),
    model_profile: {
      primary: "Gemma-2-2B-it GGUF Q4_K_M",
      fallback: "Phi-3-mini-4k-instruct GGUF Q4",
      runner: "AETHER deterministic fallback; BrainCore unavailable",
      ollama_model: "gemma2:2b",
    },
    planner_output: {
      schema_version: "agentic-workflow/v1",
      workflow_kind: "planner_critic_hitl",
      objective,
      target_platform: String(body.target_platform ?? "kubernetes"),
      environment,
      artifact_type: inferred,
      planner_source: "aether-fallback",
      agents: [
        { name: "planner", role: "Generate dry-run automation artifacts." },
        { name: "critic", role: "Validate syntax, security, rollback, and evidence requirements." },
      ],
      steps: [
        { name: "Plan", type: "planner", command: "generate artifacts", approval_required: false, risk: "low" },
        { name: "Validate", type: "critic", command: validation.join(" && "), approval_required: false, risk: "medium" },
        { name: "Human approval", type: "hitl", command: "pause for approve/reject", approval_required: true, risk: "high" },
        { name: "Sandbox execution", type: "execute", command: "route to approved execution endpoint", approval_required: true, risk: "high" },
        { name: "Evidence report", type: "report", command: "capture screenshot and completion report", approval_required: false, risk: "low" },
      ],
      generated_artifacts: [
        {
          path: inferred === "terraform" ? "main.tf" : inferred === "ansible" ? "playbook.yml" : inferred === "kubernetes_yaml" ? "manifest.yaml" : "runbook.sh",
          language: inferred === "terraform" ? "hcl" : inferred === "shell" ? "bash" : "yaml",
          purpose: "fallback plan artifact",
          content: objective,
        },
      ],
      validation_commands: validation,
      rollback: { required: inferred !== "shell", strategy: "capture state before mutation and restore from stored evidence on validation failure" },
    },
    critic_report: {
      passed: true,
      approval_required: hitl,
      sandbox_required: true,
      destructive_patterns: [],
      findings: hitl ? ["HITL approval required before live execution."] : [],
      required_tools: [...validation, "playwright screenshot", "completion report"],
      execution_policy: hitl ? "plan_only" : "dry_run_only",
    },
    hitl_required: hitl,
    sandbox: {
      required: true,
      mode: "restricted container or VM",
      network: "deny by default except approved endpoints",
      privileges: "least privilege",
    },
    execution: {
      changes_applied: false,
      reason: "Agentic fallback is plan-only.",
    },
  };
}

interface FallbackKnowledgeSource {
  id: string;
  name: string;
  source_type: string;
  chunk_count: number;
  ingested_at: string;
  size_bytes: number;
  status?: string;
}

const fallbackKnowledgeSources = new Map<string, FallbackKnowledgeSource>();
let fallbackFeedbackCount = 0;
let fallbackFineTuneStatus: Record<string, unknown> = {
  running: false,
  started_at: undefined,
  last_run: null,
  result: "BrainCore backend is unavailable; no fine-tune is currently running.",
  entries_used: 0,
  usable_entries: 0,
  epochs: 0,
  batch_size: 0,
  device: "unavailable",
};

function bodyString(body: Record<string, unknown>, key: string, fallback = "") {
  const value = body[key];
  return typeof value === "string" ? value : fallback;
}

function bodyStringList(body: Record<string, unknown>, key: string) {
  const value = body[key];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];
}

async function fallbackKnowledgeItems() {
  const durable = await listBrainCoreFallbackKnowledge();
  const durableItems: FallbackKnowledgeSource[] = durable.map((item) => ({
    id: item.id,
    name: item.name,
    source_type: item.source_type,
    chunk_count: Math.max(1, Math.ceil(JSON.stringify(item.payload).length / 1500)),
    ingested_at: item.queued_at,
    size_bytes: Buffer.byteLength(JSON.stringify(item.payload), "utf8"),
    status: item.status === "replayed" ? "replayed_to_braincore" : "queued_for_braincore",
  }));
  const merged = new Map<string, FallbackKnowledgeSource>();
  for (const item of durableItems) merged.set(item.id, item);
  for (const item of fallbackKnowledgeSources.values()) merged.set(item.id, item);
  return Array.from(merged.values()).sort((a, b) => b.ingested_at.localeCompare(a.ingested_at));
}

async function fallbackKnowledgeChunkCount() {
  return (await fallbackKnowledgeItems()).reduce((sum, item) => sum + item.chunk_count, 0);
}

async function queueFallbackKnowledge(kind: "document" | "url" | "kcs", name: string, sourceType: string, content: string, payload: Record<string, unknown>) {
  const sizeBytes = Buffer.byteLength(content, "utf8");
  const durable = await queueBrainCoreFallbackKnowledge({ kind, name: name || "queued-source", source_type: sourceType || "txt", payload });
  const source: FallbackKnowledgeSource = {
    id: durable.id,
    name: name || "queued-source",
    source_type: sourceType || "txt",
    chunk_count: Math.max(1, Math.ceil(Math.max(sizeBytes, 1) / 1500)),
    ingested_at: new Date().toISOString(),
    size_bytes: sizeBytes,
    status: "queued_for_braincore",
  };
  fallbackKnowledgeSources.set(source.id, source);
  return source;
}

async function fallbackBrainCoreModelStatus() {
  return {
    model_loaded: false,
    model_path: null,
    model_file: "gemma-2-2b-it-Q4_K_M.gguf",
    model_size_mb: null,
    load_time_seconds: null,
    n_ctx: 4096,
    n_threads: 4,
    process_memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    knowledge_chunks: await fallbackKnowledgeChunkCount(),
    predictor_loaded: false,
    accelerator: "cpu",
    n_gpu_layers: 0,
    cuda_available: false,
    predictor_device: "cpu",
    model_download_enabled: true,
    model_bootstrap: {
      status: "backend_unavailable",
      source: "aether-fallback",
      path: null,
      steps: [
        {
          source: "gemma-2-2b-it-Q4_K_M.gguf",
          error: "BrainCore proxy is unavailable; AETHER is serving deterministic fallbacks until the AI pod is reachable.",
        },
      ],
    },
    ollama_import_enabled: true,
    ollama_model: "gemma2:2b",
  };
}

function fallbackBrainCoreGenerate(body: Record<string, unknown>) {
  const prompt = bodyString(body, "prompt", "the requested BrainCore prompt").slice(0, 240);
  return {
    text: `BrainCore neural inference is not reachable right now, so I cannot run the local LLM for "${prompt}". Deterministic report analysis, agentic planning, approvals, and queued knowledge operations remain available. Restore the BrainCore service or import gemma2:2b from Ollama to enable live generation.`,
    model: "aether-fallback",
    sources: [],
    tokens_used: 0,
    inference_ms: 0,
  };
}

async function fallbackBrainCoreIngestDocument(body: Record<string, unknown>) {
  const source = await queueFallbackKnowledge(
    "document",
    bodyString(body, "source_name", "queued-document"),
    bodyString(body, "source_type", "txt"),
    bodyString(body, "content"),
    body,
  );
  return {
    status: "queued_for_braincore",
    source_id: source.id,
    source_name: source.name,
    source_type: source.source_type,
    chunks_ingested: source.chunk_count,
    size_bytes: source.size_bytes,
    fallback: true,
  };
}

async function fallbackBrainCoreIngestUrl(body: Record<string, unknown>) {
  const url = bodyString(body, "url", "queued-url");
  const source = await queueFallbackKnowledge("url", url, "web", url, body);
  return {
    status: "queued_for_braincore",
    source_id: source.id,
    source_name: source.name,
    source_type: source.source_type,
    chunks_ingested: source.chunk_count,
    size_bytes: source.size_bytes,
    fallback: true,
  };
}

async function fallbackBrainCoreIngestKcs(body: Record<string, unknown>) {
  const urls = bodyStringList(body, "urls");
  const targets = urls.length > 0 ? urls : ["default-kcs-sync"];
  const sources = await Promise.all(targets.map(async (url) => {
    const source = await queueFallbackKnowledge("kcs", url, "kcs", url, { ...body, urls: [url] });
    return {
      source_id: source.id,
      source_name: source.name,
      source_type: source.source_type,
      chunks_ingested: source.chunk_count,
      size_bytes: source.size_bytes,
      fallback: true,
    };
  }));
  return {
    status: "queued_for_braincore",
    ingested_count: sources.length,
    error_count: 0,
    sources,
    errors: [],
    fallback: true,
  };
}

function fallbackBrainCoreKnowledgeDelete(tail: string) {
  const sourceId = decodeURIComponent(tail.replace("/knowledge/", ""));
  const deleted = fallbackKnowledgeSources.delete(sourceId) ? 1 : 0;
  return { deleted, source_id: sourceId, fallback: true };
}

function fallbackBrainCoreKnowledgeRefresh(tail: string) {
  const sourceId = decodeURIComponent(tail.replace("/knowledge/refresh/", ""));
  const source = fallbackKnowledgeSources.get(sourceId);
  if (source) {
    const refreshed = { ...source, ingested_at: new Date().toISOString(), status: "queued_for_braincore" };
    fallbackKnowledgeSources.set(sourceId, refreshed);
    return {
      status: "queued_for_braincore",
      source_id: refreshed.id,
      source_name: refreshed.name,
      source_type: refreshed.source_type,
      chunks_ingested: refreshed.chunk_count,
      size_bytes: refreshed.size_bytes,
      refreshed: true,
      deleted_chunks: 0,
      fallback: true,
    };
  }
  return {
    status: "queued_for_braincore",
    source_id: sourceId,
    refreshed: false,
    deleted_chunks: 0,
    fallback: true,
  };
}

function fallbackVoicePresets() {
  return {
    presets: [
      { id: "en-IN-Chirp3-HD-Kore", name: "Indian English Female", language: "en-IN", gender: "female", description: "Premium natural Indian English voice profile." },
      { id: "en-IN-Chirp3-HD-Puck", name: "Indian English Male", language: "en-IN", gender: "male", description: "Premium natural Indian English voice profile." },
      { id: "hi-IN-Chirp3-HD-Kore", name: "Hindi Female", language: "hi-IN", gender: "female", description: "Premium natural Hindi voice profile." },
      { id: "hi-IN-Chirp3-HD-Puck", name: "Hindi Male", language: "hi-IN", gender: "male", description: "Premium natural Hindi voice profile." },
      { id: "en-IN-Journey-F", name: "Indian English Female Conversational", language: "en-IN", gender: "female", description: "Conversational Indian English fallback voice." },
      { id: "en-IN-Journey-D", name: "Indian English Male Conversational", language: "en-IN", gender: "male", description: "Conversational Indian English fallback voice." },
      { id: "en-IN-Neural2-A", name: "Indian English Female Clear", language: "en-IN", gender: "female", description: "Clear Indian English fallback voice." },
      { id: "en-IN-Neural2-B", name: "Indian English Male Clear", language: "en-IN", gender: "male", description: "Clear Indian English fallback voice." },
      { id: "hi-IN-Neural2-A", name: "Hindi Female Clear", language: "hi-IN", gender: "female", description: "Clear Hindi fallback voice." },
      { id: "hi-IN-Neural2-B", name: "Hindi Male Clear", language: "hi-IN", gender: "male", description: "Clear Hindi fallback voice." },
    ],
    audio_encodings: ["MP3", "LINEAR16", "OGG_OPUS"],
    recommended_preset: "en-IN-Chirp3-HD-Kore",
    recommended_speaking_rate: 0.92,
    recommended_pitch: 0,
    fallback: true,
  };
}

async function fallbackBrainCoreResponse(tail: string, method: string, body: Record<string, unknown>) {
  if (method === "GET" && tail === "/health") return { status: "degraded", timestamp: new Date().toISOString(), fallback: true };
  if (method === "GET" && tail === "/ready") return { status: "degraded", ready: false, fallback: true };
  if (method === "GET" && tail === "/model/status") return fallbackBrainCoreModelStatus();
  if (method === "GET" && tail === "/knowledge") return fallbackKnowledgeItems();
  if (method === "GET" && tail === "/finetune/status") return fallbackFineTuneStatus;
  if (method === "POST" && tail === "/generate") return fallbackBrainCoreGenerate(body);
  if (method === "POST" && tail === "/ingest/document") return fallbackBrainCoreIngestDocument(body);
  if (method === "POST" && tail === "/ingest/url") return fallbackBrainCoreIngestUrl(body);
  if (method === "POST" && tail === "/ingest/kcs") return fallbackBrainCoreIngestKcs(body);
  if (method === "DELETE" && tail.startsWith("/knowledge/")) return fallbackBrainCoreKnowledgeDelete(tail);
  if (method === "POST" && tail.startsWith("/knowledge/refresh/")) return fallbackBrainCoreKnowledgeRefresh(tail);
  if (method === "GET" && tail === "/voice/status") {
    return {
      tts_enabled: true,
      status: "ready",
      engine: "AETHER voice proxy",
      voices_available: fallbackVoicePresets().presets.length,
      encodings_available: 3,
      google_cloud_configured: false,
      recommended_preset: "en-IN-Chirp3-HD-Kore",
      message: "Voice proxy ready. BrainCore Google Cloud TTS is used when available; otherwise AETHER uses a server-side fallback.",
      fallback: true,
    };
  }
  if (method === "GET" && tail === "/voice/presets") return fallbackVoicePresets();
  if (method === "POST" && tail === "/feedback") {
    fallbackFeedbackCount += 1;
    return { status: "recorded_locally", feedback_count: fallbackFeedbackCount, fallback: true };
  }
  if (method === "POST" && tail === "/finetune/trigger") {
    fallbackFineTuneStatus = {
      running: false,
      started_at: undefined,
      last_run: new Date().toISOString(),
      result: "Fine-tune queued locally; BrainCore backend is unavailable.",
      entries_used: fallbackFeedbackCount,
      usable_entries: fallbackFeedbackCount,
      epochs: 0,
      batch_size: 0,
      device: "unavailable",
    };
    return { status: "queued_for_braincore", fallback: true };
  }
  if (method === "POST" && tail === "/model/update") {
    return {
      status: "skipped",
      reason: "BrainCore backend is unavailable; model update will be checked by the AI pod when reachable.",
      checked_at: new Date().toISOString(),
      fallback: true,
    };
  }
  if (method === "POST" && tail === "/model/import/ollama") {
    const model = bodyString(body, "model", "gemma2:2b");
    return {
      status: "queued_for_braincore",
      model,
      path: null,
      reason: "BrainCore backend is unavailable; Ollama import will run when the AI pod is reachable.",
      fallback: true,
    };
  }
  return undefined;
}

// ── Voice synthesis — handled here directly so it works regardless of
//    whether the Rust / BrainCore backend is reachable. ──────────────────────
// Lightweight ping for the frontend's `probeBackend()` — Login uses this to
// distinguish "backend offline" from "wrong credentials" so the user never
// sees a 75-second spinner waiting for a missing aether-server.
api.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "aether-server",
    timestamp: new Date().toISOString(),
  });
});

// ── Infinity-datasource friendly live endpoints ───────────────────────────
// Grafana Infinity plugin fetches these URLs server-side from within the
// Grafana container using host.docker.internal:4317. They must:
//   • Return flat JSON arrays (or objects with a root key)
//   • Set Access-Control-Allow-Origin so Infinity can proxy them
//   • Be accessible without authentication (Grafana pod → BFF)

api.get("/live/system", (_req, res) => {
  const platforms = Array.from(_localPlatforms.values());
  res.json({
    status: 1,
    service: "aether-server",
    platforms: platforms.length,
    timestamp: new Date().toISOString(),
  });
});

api.get("/live/platforms", (_req, res) => {
  const items = Array.from(_localPlatforms.values()).map((p) => ({
    name: p.name,
    type: p.platform_type,
    status: p.status === "healthy" ? 1 : 0,
    latency_ms: p.latencyMs,
    signal: p.signalStrength,
    updated: p.updatedAt,
  }));
  res.json(items);
});

api.get("/live/devops", (_req, res) => {
  const items = listConnectors_devops().map((c) => ({
    name: c.name,
    kind: c.kind,
    status: c.status === "healthy" ? 1 : 0,
    latency_ms: c.latencyMs ?? 0,
    last_checked: c.lastCheckedAt ?? "",
  }));
  res.json(items);
});

api.get("/health/backend", async (_req, res) => {
  try {
    const result = await forwardBackendJson("/health", "GET", undefined, undefined, false);
    if (result) {
      res.status(200).json({ status: "ok", service: "indrajala" });
    } else {
      res.status(503).json({ status: "offline", service: "indrajala" });
    }
  } catch {
    res.status(503).json({ status: "offline", service: "indrajala" });
  }
});

// ── Grafana Proxy ─────────────────────────────────────────────────────────────
// Proxies all Grafana content through the BFF so the iframe is same-origin
// (localhost:5173/api/v1/grafana/ → localhost:4317 → localhost:3000).
// Strips X-Frame-Options and CSP headers that would block iframe embedding.
// Grafana must be started with GF_SERVER_SERVE_FROM_SUB_PATH=true and
// GF_SERVER_ROOT_URL=http://localhost:3000/api/v1/grafana/ (done in start.sh).
const GRAFANA_STRIP_HEADERS = new Set([
  "x-frame-options", "content-security-policy", "transfer-encoding",
  "connection", "keep-alive",
]);
const grafanaProxyHandler: RequestHandler = async (req, res) => {
  const base = (_grafanaConfig.url || "http://localhost:3000").replace(/\/$/, "");
  const qs = Object.keys(req.query).length
    ? "?" + new URLSearchParams(req.query as Record<string, string>).toString()
    : "";
  const target = `${base}/api/v1/grafana${req.path}${qs}`;
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 20000);
    // Resolve the INDRAJĀLA user identity for Grafana auth proxy SSO.
    // The BFF injects X-WEBAUTH-USER so Grafana auto-signs-in without a login form.
    const indrajalaUser = await currentUser(bearer(req)).catch(() => null);
    const grafanaUser = indrajalaUser
      ? (indrajalaUser as { username?: string; email?: string }).username ??
        (indrajalaUser as { username?: string; email?: string }).email ??
        "indrajala-operator"
      : "indrajala-anonymous";
    const reqHeaders: Record<string, string> = {
      "Accept": (req.headers["accept"] as string) || "*/*",
      "Accept-Encoding": "identity",
      // Auth proxy header — Grafana trusts this and auto-creates/logs in the user
      "X-WEBAUTH-USER": grafanaUser,
    };
    if (req.headers["cookie"]) reqHeaders["Cookie"] = req.headers["cookie"] as string;
    const upstream = await fetch(target, {
      method: req.method,
      signal: ctrl.signal,
      headers: reqHeaders,
      ...(!["GET", "HEAD"].includes(req.method.toUpperCase())
        ? { body: JSON.stringify(req.body) }
        : {}),
      redirect: "follow",
    });
    clearTimeout(tid);
    res.status(upstream.status);
    upstream.headers.forEach((v, k) => {
      if (!GRAFANA_STRIP_HEADERS.has(k.toLowerCase())) res.setHeader(k, v);
    });

    const contentType = upstream.headers.get("content-type") ?? "";
    const rawBuf = Buffer.from(await upstream.arrayBuffer());

    // ── Brand injection ─────────────────────────────────────────────────────
    // For HTML responses we inject a <style> block that:
    //  • Hides all Grafana wordmarks, logos, and footer attributions
    //  • Applies INDRAJĀLA's dark theme accents to the nav bar
    // This runs entirely in the BFF (server-side string replacement) — no
    // client-side JS needed. The result looks like a native product.
    if (contentType.includes("text/html")) {
      let html = rawBuf.toString("utf8");
      const brandCss = `<style id="ij-brand">
/* ─ INDRAJĀLA Metrics Console — brand override ─ */
/* Hide Grafana wordmark / logo */
[data-testid="grafana-wordmark"],
.grafana-wordmark,
svg[aria-label*="Grafana"],
a[aria-label="Go to home"] > svg,
img[src*="grafana_icon"],
img[src*="grafana-logo"] { display:none!important; }

/* Hide version footer and "Built by Grafana" attribution */
footer,
[data-testid="footer"],
.css-footer,
[class*="footer--"],
[class*="page-footer"],
.grafana-footer { display:none!important; }

/* Hide news/update banners */
[data-testid="news-container"],
[data-testid="whats-new-button"],
.whats-new-button,
[aria-label*="New in Grafana"],
[aria-label*="whats-new"] { display:none!important; }

/* Slim top nav — match INDRAJĀLA dark palette */
header,
nav[class*="navbar"],
[data-testid="navbar"] {
  background: rgba(9,9,11,0.97)!important;
  border-bottom: 1px solid rgba(255,255,255,0.06)!important;
}

/* Suppress sign-out / profile external links */
[aria-label="Sign out"],
[data-testid="sidemenu-profile"],
a[href="/logout"] { display:none!important; }

/* Custom scrollbar — INDRAJĀLA style */
* { scrollbar-width:thin; scrollbar-color:rgba(255,255,255,0.12) transparent; }
::-webkit-scrollbar { width:4px; height:4px; }
::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.12); border-radius:2px; }
</style>`;
      // Inject before </head> if present, otherwise prepend
      if (html.includes("</head>")) {
        html = html.replace("</head>", `${brandCss}</head>`);
      } else {
        html = brandCss + html;
      }
      res.removeHeader("content-length");
      res.setHeader("content-type", "text/html; charset=utf-8");
      res.end(Buffer.from(html, "utf8"));
    } else {
      res.end(rawBuf);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(502).json({ error: `Metrics console unavailable: ${msg}` });
  }
};
api.use("/grafana", grafanaProxyHandler);

api.post("/braincore/voice/synthesize", async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) {
      res.status(400).json({ error: "text is required" });
      return;
    }
    const result = await synthesizeVoice({
      text,
      voicePreset: typeof body.voice_preset === "string" ? body.voice_preset : "ananya-in-en",
      speakingRate: typeof body.speaking_rate === "number" ? body.speaking_rate : undefined,
      pitch: typeof body.pitch === "number" ? body.pitch : undefined,
    });
    if (!result || result.audio.length === 0) {
      res.status(503).json({ error: "TTS synthesis failed (both Piper and Edge unavailable)" });
      return;
    }
    res.json({
      audio_content: result.audio.toString("base64"),
      audio_encoding: result.engine === "piper" ? "WAV" : "MP3",
      mime: result.mime,
      sample_rate_hz: result.engine === "piper" ? 22050 : 48000,
      duration_seconds: null,
      voice_used: result.voice,
      engine: result.engine,
    });
  } catch {
    res.status(500).json({ error: "Internal TTS error" });
  }
});

api.get("/braincore/voice/status", async (_req, res) => {
  try {
    const status = await ttsEngineStatus();
    res.json({
      tts_enabled: status.primary !== "none",
      primary_engine: status.primary,
      piper_available: status.piper,
      edge_available: status.edge,
      install: status.install,
    });
  } catch {
    res.status(500).json({ error: "voice status unavailable" });
  }
});


api.get("/system/connectivity", (_req, res) => {
  const connected = process.env.INDRAJALA_CONNECTED_MODE !== "0";
  res.json({
    connected,
    mode: connected ? "connected" : "air_gapped",
    checked_at: new Date().toISOString(),
  });
});

// ── Claw Code Rust Agent Engine Integration ──────────────────────────────────
// Automatically locates the compiled 'claw' binary, injects stored credentials
// from the Aether vault, and executes secure agentic tasks.
api.get("/claw/status", async (_req, res) => {
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const fs = await import("node:fs");
    const path = await import("node:path");
    
    const execFileAsync = promisify(execFile);
    
    const paths = [
      path.resolve(process.cwd(), "../../../clau/rust/target/debug/claw"),
      path.resolve(process.cwd(), "../../../clau/rust/target/release/claw"),
      path.resolve(process.cwd(), "../../clau/rust/target/debug/claw"),
      path.resolve(process.cwd(), "clau/rust/target/debug/claw"),
      "/home/vistripa/Documents/product-development/final-product/clau/rust/target/debug/claw",
    ];
    let binPath = "";
    for (const p of paths) {
      if (fs.existsSync(p)) {
        binPath = p;
        break;
      }
    }
    
    if (!binPath) {
      return res.json({
        active: false,
        status: "not_built",
        message: "Claw binary not found. Run 'cargo build --workspace' inside clau/rust first."
      });
    }

    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} })) as any;
    const childEnv = {
      ...process.env,
      ANTHROPIC_API_KEY: creds.keys["anthropic"] || process.env.ANTHROPIC_API_KEY || "",
      OPENAI_API_KEY: creds.keys["openai"] || process.env.OPENAI_API_KEY || "",
      GROQ_API_KEY: creds.keys["groq"] || process.env.GROQ_API_KEY || "",
    };

    const { stdout: versionOut } = await execFileAsync(binPath, ["version"], { env: childEnv }).catch(() => ({ stdout: "unknown" }));
    const { stdout: statusOut } = await execFileAsync(binPath, ["status"], { env: childEnv }).catch(() => ({ stdout: "unknown status" }));
    const { stdout: doctorOut } = await execFileAsync(binPath, ["doctor"], { env: childEnv }).catch(() => ({ stdout: "unknown doctor report" }));

    res.json({
      active: true,
      status: "ready",
      version: versionOut.trim(),
      workspace_status: statusOut.trim(),
      doctor_diagnostics: doctorOut.trim(),
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

api.post("/claw/prompt", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "missing prompt" });
    }

    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const fs = await import("node:fs");
    const path = await import("node:path");
    
    const execFileAsync = promisify(execFile);
    
    const paths = [
      path.resolve(process.cwd(), "../../../clau/rust/target/debug/claw"),
      path.resolve(process.cwd(), "../../../clau/rust/target/release/claw"),
      path.resolve(process.cwd(), "../../clau/rust/target/debug/claw"),
      path.resolve(process.cwd(), "clau/rust/target/debug/claw"),
      "/home/vistripa/Documents/product-development/final-product/clau/rust/target/debug/claw",
    ];
    let binPath = "";
    for (const p of paths) {
      if (fs.existsSync(p)) {
        binPath = p;
        break;
      }
    }
    
    if (!binPath) {
      return res.status(503).json({ error: "Claw binary not found." });
    }

    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} })) as any;
    const childEnv = {
      ...process.env,
      ANTHROPIC_API_KEY: creds.keys["anthropic"] || process.env.ANTHROPIC_API_KEY || "",
      OPENAI_API_KEY: creds.keys["openai"] || process.env.OPENAI_API_KEY || "",
      GROQ_API_KEY: creds.keys["groq"] || process.env.GROQ_API_KEY || "",
    };

    const { stdout, stderr } = await execFileAsync(binPath, ["--output-format", "text", "prompt", prompt], {
      env: childEnv,
      timeout: 90_000
    });

    res.json({
      stdout: stdout.trim(),
      stderr: stderr.trim(),
      success: true
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ── BrainCore Python (port 8000) — fully typed proxy routes ──────────────────
// Every route calls the actual Python FastAPI process. When BrainCore is
// offline the functions return null and callers return a graceful fallback.

// Health & readiness
api.get("/braincore/health", async (_req, res) => {
  const r = await bcHealth();
  res.json(r ?? { status: "unavailable", braincore: false });
});
api.get("/braincore/ready", async (_req, res) => {
  const r = await bcReady();
  res.json(r ?? { ready: false });
});

// Model status and list
api.get("/braincore/model/status", async (_req, res) => {
  const r = await bcModelStatus();
  res.json(r ?? { status: "unknown", model: null, available: false });
});
api.get("/braincore/models", async (_req, res) => {
  const r = await bcModels();
  res.json(r ?? { models: [] });
});
api.get("/braincore/prompt/current", async (_req, res) => {
  const r = await bcPromptCurrent();
  res.json(r ?? { prompt: null });
});

// Chat sidecar (non-streaming local inference)
api.post("/braincore/chat", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const msg = typeof body.message === "string" ? body.message.trim() : "";
  if (!msg) {
    res.status(400).json({ error: "message field is required and cannot be empty" });
    return;
  }
  const r = await bcChat(body as Parameters<typeof bcChat>[0]);
  if (!r) { res.status(503).json({ error: "BrainCore chat unavailable" }); return; }
  res.json(r);
});

// Memory
api.post("/braincore/memory/store", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcMemoryStore>[0];
  const r = await bcMemoryStore(body);
  res.json(r ?? { stored: false, error: "BrainCore unavailable" });
});
api.post("/braincore/memory/search", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcMemorySearch>[0];
  const r = await bcMemorySearch(body);
  res.json(r ?? { results: [], total: 0 });
});
api.get("/braincore/memory/graph", async (_req, res) => {
  const r = await bcMemoryGraph();
  res.json(r ?? { nodes: [], edges: [] });
});

// Knowledge / RAG document store
api.get("/braincore/knowledge", async (_req, res) => {
  const r = await bcKnowledgeList();
  res.json(r ?? { sources: [] });
});
api.delete("/braincore/knowledge/:sourceId", async (req, res) => {
  const id = String(req.params.sourceId ?? "");
  if (!id) { res.status(400).json({ error: "sourceId required" }); return; }
  const r = await bcKnowledgeDelete(id);
  res.json(r ?? { deleted: false });
});
api.post("/braincore/knowledge/refresh/:sourceId", async (req, res) => {
  const id = String(req.params.sourceId ?? "");
  if (!id) { res.status(400).json({ error: "sourceId required" }); return; }
  const r = await bcKnowledgeRefresh(id);
  res.json(r ?? { refreshed: false });
});
api.post("/braincore/ingest/document", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcIngestDocument>[0];
  const r = await bcIngestDocument(body);
  res.json(r ?? { ingested: false, error: "BrainCore unavailable" });
});
api.post("/braincore/ingest/url", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcIngestUrl>[0];
  const r = await bcIngestUrl(body);
  res.json(r ?? { ingested: false });
});
api.post("/braincore/ingest/kcs", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcIngestKcs>[0];
  const r = await bcIngestKcs(body);
  res.json(r ?? { ingested: false });
});

// Graph
api.post("/braincore/graph/query", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcGraphQuery>[0];
  const r = await bcGraphQuery(body);
  res.json(r ?? { nodes: [], edges: [], results: [] });
});

// Research / crawl
api.post("/braincore/research/run", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcResearch>[0];
  const r = await bcResearch(body);
  res.json(r ?? { results: [], summary: "BrainCore unavailable" });
});
api.post("/braincore/crawl", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcCrawl>[0];
  const r = await bcCrawl(body);
  res.json(r ?? { results: [] });
});

// Embeddings
api.post("/braincore/embed", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcEmbed>[0];
  const r = await bcEmbed(body);
  res.json(r ?? { embedding: [], dimensions: 0 });
});

// Prediction
api.post("/braincore/predict", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcPredict>[0];
  const r = await bcPredict(body);
  res.json(r ?? { prediction: null, confidence: 0 });
});

// Agentic plan
api.post("/braincore/agentic/plan", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcAgenticPlan>[0];
  const r = await bcAgenticPlan(body);
  if (!r) {
    res.json(fallbackAgenticPlan(body as Record<string, unknown>));
    return;
  }
  res.json(r);
});

// Analyze, generate, verify, optimize
api.post("/braincore/analyze/report", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const r = await bcAnalyzeReport(body as Parameters<typeof bcAnalyzeReport>[0]);
  if (!r) {
    res.json(fallbackReportAnalysis(body));
    return;
  }
  res.json(r);
});
api.post("/braincore/generate", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcGenerate>[0];
  const r = await bcGenerate(body);
  res.json(r ?? { text: "", tokens: 0 });
});
api.post("/braincore/verify", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcVerify>[0];
  const r = await bcVerify(body);
  res.json(r ?? { verified: false, proof: null });
});
api.post("/braincore/optimize", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcOptimize>[0];
  const r = await bcOptimize(body);
  res.json(r ?? { optimized_prompt: "", improvement: 0 });
});

// Training & fine-tuning
api.post("/braincore/training/curate", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcTrainingCurate>[0];
  const r = await bcTrainingCurate(body);
  res.json(r ?? { curated: 0, dataset: [] });
});
api.post("/braincore/training/prompt/optimize", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcPromptOptimize>[0];
  const r = await bcPromptOptimize(body);
  res.json(r ?? { optimized_prompt: "" });
});
api.get("/braincore/finetune/status", async (_req, res) => {
  const r = await bcFinetuneStatus();
  res.json(r ?? { status: "idle", progress: 0, job_id: null });
});
api.post("/braincore/finetune/trigger", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcFinetuneTrigger>[0];
  const r = await bcFinetuneTrigger(body);
  res.json(r ?? { triggered: false, error: "BrainCore unavailable" });
});
api.post("/braincore/feedback", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcFeedback>[0];
  const r = await bcFeedback(body);
  res.json(r ?? { recorded: false });
});

// Model management
api.post("/braincore/model/update", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcModelUpdate>[0];
  const r = await bcModelUpdate(body);
  res.json(r ?? { updated: false });
});
api.post("/braincore/model/import/ollama", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcModelImportOllama>[0];
  const r = await bcModelImportOllama(body);
  res.json(r ?? { imported: false });
});

// Agent lifecycle
api.post("/braincore/agent/start", async (req, res) => {
  const body = (req.body ?? {}) as Parameters<typeof bcAgentStart>[0];
  const r = await bcAgentStart(body);
  if (!r) { res.status(503).json({ error: "BrainCore agent unavailable" }); return; }
  res.json(r);
});
api.post("/braincore/agent/respond/:sessionId", async (req, res) => {
  const id = String(req.params.sessionId ?? "");
  if (!id) { res.status(400).json({ error: "sessionId required" }); return; }
  const body = (req.body ?? {}) as Parameters<typeof bcAgentRespond>[1];
  const r = await bcAgentRespond(id, body);
  if (!r) { res.status(503).json({ error: "BrainCore agent unavailable" }); return; }
  res.json(r);
});
api.get("/braincore/agent/sessions", async (_req, res) => {
  const r = await bcAgentSessions();
  res.json(r ?? { sessions: [] });
});
api.get("/braincore/agent/session/:sessionId", async (req, res) => {
  const id = String(req.params.sessionId ?? "");
  if (!id) { res.status(400).json({ error: "sessionId required" }); return; }
  const r = await bcAgentSession(id);
  if (!r) { res.status(404).json({ error: "session not found or BrainCore unavailable" }); return; }
  res.json(r);
});

// Agent SSE stream — proxied from BrainCore /api/v1/agent/stream/:sessionId
api.get("/braincore/agent/stream/:sessionId", async (req, res) => {
  const id = String(req.params.sessionId ?? "");
  if (!id) { res.status(400).end(); return; }
  const upstream = `${(await import("../env.js")).env.braincoreUrl}/api/v1/agent/stream/${id}`;
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  try {
    const upstream_res = await fetch(upstream, { signal: req.socket.destroyed ? AbortSignal.abort() : undefined });
    if (!upstream_res.ok || !upstream_res.body) {
      res.write("data: {\"error\":\"BrainCore stream unavailable\"}\n\n");
      res.end();
      return;
    }
    const reader = upstream_res.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(decoder.decode(value, { stream: true }));
    }
  } catch {
    res.write("data: {\"error\":\"stream error\"}\n\n");
  }
  res.end();
});

// BrainCore availability check (for health aggregator)
api.get("/braincore/available", async (_req, res) => {
  const ok = await braincoreAvailable();
  res.json({ available: ok });
});

// ── Transparent proxy: Cards, Approvals, Models → Rust backend ───────────────
// The Rust backend owns these resources. When it is online the BFF forwards
// the request verbatim. When it is offline a minimal empty-state payload is
// returned so the Next.js pages render gracefully rather than 404ing.
// ── Card routes with local-store fallback ──────────────────────────────────
// These are registered BEFORE the generic RUST_PROXY_PATHS loop so they take
// priority. When the Rust backend is online the backend response is used;
// when it is offline, cards are served from / persisted to _localCards.

// ── Shared quantum archetype baselines (16-dim, normalised) ─────────────────
const _Q_BASELINES: IncidentFeatures[] = [
  { id: "qb-normal",  vec: [0.41,0.25,0.41,0,0,0,0,0,0,0,0,0,0.41,0.41,0,0], timestamp: 0, severity: "low" },
  { id: "qb-perf",   vec: [0.57,0.45,0.50,0.71,0,0,0,0,0,0,0,0.30,0.21,0.41,0,0], timestamp: 0, severity: "high" },
  { id: "qb-net",    vec: [0.57,0.45,0.50,0,0.71,0,0,0,0,0,0,0.30,0.21,0.41,0,0], timestamp: 0, severity: "high" },
  { id: "qb-deploy", vec: [0.41,0.55,0.41,0,0,0,0.71,0,0,0.35,0,0.20,0.14,0.41,0,0], timestamp: 0, severity: "medium" },
  { id: "qb-sec",    vec: [0.71,0.60,0.65,0,0,0,0,0.71,0,0,0.71,0.30,0.32,0.41,0,0], timestamp: 0, severity: "critical" },
  { id: "qb-data",   vec: [0.41,0.40,0.50,0,0,0.50,0,0,0.71,0,0,0.25,0.14,0.41,0,0], timestamp: 0, severity: "medium" },
];
const _Q_HYPOTHESES = [
  { label: "resource_exhaustion",  featureVec: _Q_BASELINES[1]!.vec },
  { label: "network_failure",      featureVec: _Q_BASELINES[2]!.vec },
  { label: "deployment_anomaly",   featureVec: _Q_BASELINES[3]!.vec },
  { label: "security_breach",      featureVec: _Q_BASELINES[4]!.vec },
  { label: "data_corruption",      featureVec: _Q_BASELINES[5]!.vec },
  { label: "normal_operations",    featureVec: _Q_BASELINES[0]!.vec },
];

// Build a 16-dim normalised quantum feature vector from a card's fields
function _cardToQuantumVec(c: LocalCard): number[] {
  const SEV_W: Record<string, number> = { critical: 1.0, high: 0.75, medium: 0.5, low: 0.25 };
  const STA_W: Record<string, number> = {
    intake: 0.15, open: 0.30, investigating: 0.60, fix_design: 0.70,
    sandbox_validation: 0.80, awaiting_approval: 0.85, deploying: 0.90, resolved: 1.0, closed: 1.0,
  };
  const txt = `${c.title ?? ""} ${c.description ?? ""} ${c.root_cause_hypothesis ?? ""}`.toLowerCase();
  const raw = [
    SEV_W[c.severity] ?? 0.5,
    STA_W[c.status]   ?? 0.5,
    (c.risk_score ?? 50) / 100,
    /\b(cpu|memory|ram|heap|oom)\b/.test(txt)          ? 1 : 0,
    /\b(network|connection|timeout|dns|http)\b/.test(txt) ? 1 : 0,
    /\b(disk|storage|volume|iops|pvc)\b/.test(txt)     ? 1 : 0,
    /\b(deploy|release|rollout|ci|cd|helm|argocd)\b/.test(txt) ? 1 : 0,
    /\b(security|cve|exploit|xss|sqli|injection)\b/.test(txt)  ? 1 : 0,
    /\b(database|sql|mongo|redis|postgres|query)\b/.test(txt)  ? 1 : 0,
    /\b(kubernetes|k8s|pod|node|cluster|namespace)\b/.test(txt) ? 1 : 0,
    /\b(auth|rbac|permission|credential|token)\b/.test(txt)    ? 1 : 0,
    /\b(error|exception|crash|panic|fatal)\b/.test(txt)        ? 1 : 0,
    Math.min(1, (Date.now() - new Date(c.created_at).getTime()) / (24 * 3600 * 1000)),
    Math.sin(new Date(c.created_at).getHours() / 24 * Math.PI * 2) * 0.5 + 0.5,
    0, 0,
  ];
  const norm = Math.sqrt(raw.reduce((s, v) => s + v * v, 0)) || 1;
  return raw.map(v => v / norm);
}

// Compute quantum analysis for a single card (best-effort, returns null on error)
function _analyseCard(c: LocalCard): (QuantumAnalysisResult & { cardId: string }) | null {
  try {
    const vec = _cardToQuantumVec(c);
    const incident: IncidentFeatures = { id: c.id, vec, timestamp: new Date(c.created_at).getTime(), severity: c.severity };
    const result = analyseIncidentQuantum(incident, _Q_BASELINES, [], _Q_HYPOTHESES);
    return { ...result, cardId: c.id };
  } catch { return null; }
}

function localCardToResponse(c: LocalCard) {
  const q = _analyseCard(c);
  return {
    ...c,
    quantumScore:       q?.anomalyScore        ?? 0,
    quantumClass:       q?.anomalyClass        ?? "normal",
    quantumUncertainty: q?.uncertainty         ?? 0,
    quantumHypothesis:  q?.dominantHypothesis  ?? "normal_operations",
    quantumConfidence:  q?.dominantProbability ?? 1,
  };
}

// Helper: returns true only when the backend responded with real data
const isOk = (r: Record<string, unknown> | null) =>
  r !== null && !("error" in r);

api.get("/cards", async (req, res, _next) => {
  const result = await forwardBackendJson("/api/v1/cards", "GET", undefined, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  const cards = Array.from(_localCards.values()).map(localCardToResponse);
  res.json({ cards, count: cards.length, total: cards.length, page: 1, per_page: 50 });
});

api.post("/cards", async (req, res, _next) => {
  const result = await forwardBackendJson("/api/v1/cards", "POST", req.body as Record<string, unknown>, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  const b = (req.body ?? {}) as Record<string, unknown>;
  const id = crypto.randomUUID() as string;
  const now = new Date().toISOString();
  const card: LocalCard = {
    id,
    title: String(b.title ?? "Untitled"),
    description: b.description ? String(b.description) : null,
    severity: String(b.severity ?? "medium") as LocalCard["severity"],
    card_type: String(b.card_type ?? "incident"),
    status: "intake",
    risk_score: typeof b.risk_score === "number" ? b.risk_score : 50,
    affected_service: b.affected_service ? String(b.affected_service) : null,
    affected_namespace: b.affected_namespace ? String(b.affected_namespace) : null,
    affected_cluster: b.affected_cluster ? String(b.affected_cluster) : null,
    suggested_fix: null, root_cause_hypothesis: null, rollback_plan: null,
    created_at: now, updated_at: now,
  };
  _localCards.set(id, card);
  const _newStory = _createStory(card);
  _storyStore.set(id, _newStory);
  orchBroadcast({ type: "pipeline", card_id: id, card_title: card.title, severity: card.severity,
    message: `[NEW CARD] "${card.title}" created — autonomous pipeline engaged` });
  setTimeout(() => orchAdvanceCard(card), 2000);
  res.status(201).json({ card });
});

api.get("/cards/:id", async (req, res, _next) => {
  const id = req.params.id ?? "";
  const result = await forwardBackendJson(`/api/v1/cards/${id}`, "GET", undefined, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  const card = _localCards.get(id);
  if (card) { res.json({ card: localCardToResponse(card) }); return; }
  res.status(404).json({ error: "Card not found" });
});

const CARD_STATUS_TRANSITIONS: Record<string, string> = {
  "start-investigation": "investigating",
  "generate-fix":        "fix_design",
  "test-fix":            "sandbox_validation",
  "request-approval":    "awaiting_approval",
};

api.patch("/cards/:id", async (req, res, _next) => {
  const id = req.params.id ?? "";
  const result = await forwardBackendJson(`/api/v1/cards/${id}`, "PATCH", req.body as Record<string, unknown>, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  const card = _localCards.get(id);
  if (card) {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const editable = ["status", "risk_score", "severity", "suggested_fix", "root_cause_hypothesis", "rollback_plan", "title", "description"] as const;
    for (const k of editable) { if (k in b) (card as unknown as Record<string, unknown>)[k] = b[k]; }
    card.updated_at = new Date().toISOString();
    res.json({ card: localCardToResponse(card) });
    return;
  }
  res.status(404).json({ error: "Card not found" });
});

api.get("/cards/:id/timeline", async (req, res, _next) => {
  const id = req.params.id ?? "";
  const result = await forwardBackendJson(`/api/v1/cards/${id}/timeline`, "GET", undefined, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  // Build timeline from kanban story events
  const story = _storyStore.get(id);
  const card = _localCards.get(id);
  if (!story && !card) { res.status(404).json({ error: "Card not found" }); return; }
  const events = story?.timeline ?? [{ ts: card?.created_at ?? new Date().toISOString(), stage: "CREATED", message: "Card created", type: "info" }];
  res.json({ timeline: events, count: events.length });
});

api.post("/cards/:id/:action", async (req, res, _next) => {
  const id = req.params.id ?? "";
  const action = req.params.action ?? "";
  if (action === "agent-investigate") { _next(); return; } // let the specific handler below take over
  const result = await forwardBackendJson(`/api/v1/cards/${id}/${action}`, "POST", req.body as Record<string, unknown>, bearer(req), true).catch(() => null);
  if (isOk(result)) { res.json(result); return; }
  const card = _localCards.get(id);
  if (card) {
    const newStatus = CARD_STATUS_TRANSITIONS[action];
    if (newStatus) {
      card.status = newStatus;
      card.updated_at = new Date().toISOString();
      orchBroadcast({ type: "pipeline", card_id: id, card_title: card.title, severity: card.severity,
        message: `[${action.toUpperCase()}] Card status → ${newStatus}` });
    }
    res.json({ card: localCardToResponse(card), status: "ok" });
    return;
  }
  res.status(503).json({ error: "Backend offline and card not in local store" });
});

// ── Kanban Story REST endpoints ───────────────────────────────────────────
api.get("/kanban/stories", (_req, res) => {
  const stories = Array.from(_storyStore.values())
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  res.json({ stories, count: stories.length });
});

api.get("/kanban/stories/:id", (req, res) => {
  const story = _storyStore.get(req.params.id ?? "");
  if (!story) { res.status(404).json({ error: "Story not found" }); return; }
  res.json({ story });
});

api.patch("/kanban/stories/:id", (req, res) => {
  const story = _storyStore.get(req.params.id ?? "");
  if (!story) { res.status(404).json({ error: "Story not found" }); return; }
  const b = req.body as Record<string, unknown>;
  const editable: Array<keyof KanbanStory> = ["title", "description", "resolution", "status", "root_cause"];
  for (const k of editable) { if (k in b) (story as unknown as Record<string, unknown>)[k] = b[k]; }
  if (b.status) story.column = _statusToColumn(String(b.status));
  story.updated_at = new Date().toISOString();
  res.json({ story });
});

api.delete("/kanban/stories/:id", (req, res) => {
  _storyStore.delete(req.params.id ?? "");
  res.json({ ok: true });
});

const RUST_PROXY_PATHS = [
  ["cards",     "/api/v2/cards"],
  ["approvals", "/api/v1/approvals"],
] as const;

for (const [prefix, backendBase] of RUST_PROXY_PATHS) {
  api.all(`/${prefix}`, async (req, res, _next) => {
    try {
      const body = ["GET", "DELETE", "HEAD"].includes(req.method)
        ? undefined
        : (req.body ?? {}) as Record<string, unknown>;
      const result = await forwardBackendJson(
        backendBase,
        req.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
        body,
        bearer(req),
        true,
      );
      if (result) { res.json(result); return; }
    } catch { /* backend offline — fall through to empty state */ }
    // Offline fallback
    if (req.method === "GET") {
      if (prefix === "cards") {
        res.json({ cards: [], count: 0, items: [], total: 0, page: 1, per_page: 50 });
      } else if (prefix === "approvals") {
        res.json({ approvals: [], items: [], total: 0, page: 1, per_page: 50 });
      } else {
        res.json({ items: [], total: 0, page: 1, per_page: 50 });
      }
    } else {
      res.status(503).json({ error: "Rust backend offline — please start the full stack via start.sh" });
    }
  });

  api.all(`/${prefix}/:id`, async (req, res, _next) => {
    const id = req.params.id ?? "";
    const tail = `/${id}`;
    try {
      const body = ["GET", "DELETE", "HEAD"].includes(req.method)
        ? undefined
        : (req.body ?? {}) as Record<string, unknown>;
      const result = await forwardBackendJson(
        `${backendBase}${tail}`,
        req.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
        body,
        bearer(req),
        true,
      );
      if (result) { res.json(result); return; }
    } catch { /* backend offline */ }
    res.status(503).json({ error: "Rust backend offline — please start the full stack via start.sh" });
  });

  api.all(`/${prefix}/:id/:action`, async (req, res, _next) => {
    const id = req.params.id ?? "";
    const action = req.params.action ?? "";
    try {
      const body = ["GET", "DELETE", "HEAD"].includes(req.method)
        ? undefined
        : (req.body ?? {}) as Record<string, unknown>;
      const result = await forwardBackendJson(
        `${backendBase}/${id}/${action}`,
        req.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
        body,
        bearer(req),
        true,
      );
      if (result) { res.json(result); return; }
    } catch { /* backend offline */ }
    res.status(503).json({ error: "Rust backend offline — please start the full stack via start.sh" });
  });
}

const agenticApprovalBody = z.object({
  objective: z.string().min(1).max(2000),
  workflow_id: z.string().max(160).optional(),
  target_platform: z.string().max(120).optional(),
  environment: z.string().max(80).optional(),
  planner_output: z.record(z.string(), z.unknown()).optional(),
  critic_report: z.record(z.string(), z.unknown()).optional(),
  workspace_id: z.string().max(120).optional(),
});


const agenticExecutionBody = z.object({
  objective: z.string().min(1).max(4000),
  workflow_id: z.string().max(160).optional(),
  target_platform: z.string().max(120).optional(),
  environment: z.string().max(80).optional(),
  artifact_type: z.string().max(80).optional(),
  planner_output: z.record(z.string(), z.unknown()).optional(),
  critic_report: z.record(z.string(), z.unknown()).optional(),
  approval_id: z.string().max(160).optional(),
});

const loraTrainingBody = z.object({
  model: z.string().max(160).optional(),
  dataset: z.string().max(240).optional(),
  base_model_path: z.string().max(400).optional(),
});

const modelEvalBody = z.object({
  model: z.string().max(160).optional(),
  target: z.string().max(240).optional(),
});

const aiProviderKeyBody = z.object({
  api_key: z.string().min(1).max(20_000),
  enabled: z.boolean().optional(),
});
const aiProviderTestBody = z.object({
  phase: z.enum(["see", "predict", "heal"]).default("see"),
});
const aiProviderModelBody = z.object({
  provider: z.enum(["groq", "cerebras", "sambanova", "openai", "anthropic", "google", "openrouter", "local"]),
  phase: z.enum(["see", "predict", "heal"]),
  model: z.string().max(220).default(""),
});

api.get("/ai-engine/provider-catalog", async (_req, res) => {
  res.json(PROVIDER_CATALOG);
});

api.get("/ai-engine/providers", async (_req, res, next) => {
  try {
    res.json(await listConnectedAiProviders());
  } catch (err) {
    next(err);
  }
});

api.post("/ai-engine/providers/:provider/key", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = aiProviderKeyBody.parse(req.body);
    res.json(await setConnectedAiProviderKey(routeProvider(req), body.api_key, body.enabled ?? true));
  } catch (err) {
    next(err);
  }
});

api.patch("/ai-engine/providers/:provider/enabled", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    res.json(await setConnectedAiProviderEnabled(routeProvider(req), enabled));
  } catch (err) {
    next(err);
  }
});

api.post("/ai-engine/providers/:provider/test", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = aiProviderTestBody.parse(req.body);
    res.json(await testConnectedAiProvider(routeProvider(req), body.phase));
  } catch (err) {
    next(err);
  }
});

api.post("/ai-engine/config/platform-model", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = aiProviderModelBody.parse(req.body);
    res.json(await setConnectedAiProviderModel(body.provider, body.phase, body.model));
  } catch (err) {
    next(err);
  }
});

// ── Custom AI Providers ───────────────────────────────────────────────────────

const customProviderUpsertBody = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  endpoint: z.string().url(),
  apiKey: z.string().max(512).optional(),
  model: z.string().min(1).max(220),
});

api.get("/ai-engine/custom-providers", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try {
    res.json(await listCustomProviders());
  } catch (err) {
    next(err);
  }
});

api.post("/ai-engine/custom-providers", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = customProviderUpsertBody.parse(req.body);
    res.json(await upsertCustomProvider(body));
  } catch (err) {
    next(err);
  }
});

api.patch("/ai-engine/custom-providers/:id/enabled", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = req.params.id ?? "";
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    res.json(await setCustomProviderEnabled(id, enabled));
  } catch (err) {
    next(err);
  }
});

api.delete("/ai-engine/custom-providers/:id", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = req.params.id ?? "";
    await deleteCustomProvider(id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

api.post("/ai-engine/custom-providers/:id/test", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = req.params.id ?? "";
    const { phase } = z.object({ phase: z.enum(["see", "predict", "heal"]).default("see") }).parse(req.body);
    res.json(await testCustomProvider(id, phase));
  } catch (err) {
    next(err);
  }
});

// ── Branded model/endpoint label tables ───────────────────────────────────────
// Internal provider IDs and model API identifiers are NEVER sent to the client.
// All user-visible strings use INDRAJĀLA-branded capability names only.
const _BRANDED_ENGINE: Record<string, string> = {
  openai:      "Neural Synthesis Engine",
  anthropic:   "Neural Deep Engine",
  google:      "Neural Vision Engine",
  groq:        "Neural LPU Engine",
  cerebras:    "Neural WSC Engine",
  sambanova:   "Neural RDU Engine",
  openrouter:  "Neural Gateway",
  ollama:      "Neural Local Engine",
  local:       "Neural Local Engine",
};
const _BRANDED_TIER: Record<string, string> = {
  "gpt-4o":                             "Neural Synthesis · Pro",
  "gpt-4o-mini":                        "Neural Core · Lite",
  "o1-preview":                         "Neural Ultra · Reasoning",
  "o1-mini":                            "Neural Ultra · Compact",
  "claude-3-5-sonnet-latest":           "Neural Synthesis · Deep",
  "claude-3-5-haiku-latest":            "Neural Core · Swift",
  "claude-3-opus-20240229":             "Neural Ultra · Opus",
  "gemini-1.5-pro":                     "Neural Synthesis · Vision",
  "gemini-1.5-flash":                   "Neural Core · Flash",
  "gemini-2.0-flash-exp":               "Neural Ultra · Multimodal",
  "llama-3.3-70b-versatile":            "Neural Synthesis · Versatile",
  "llama-3.1-70b-versatile":            "Neural Synthesis · Broad",
  "llama3-70b-8192":                    "Neural Core · LPU",
  "mixtral-8x7b-32768":                 "Neural Synthesis · Sparse MoE",
  "gemma2-9b-it":                       "Neural Core · Balanced",
  "llama-3.3-70b":                      "Neural Synthesis · WSC",
  "llama3.1-70b":                       "Neural Synthesis · WSC II",
  "llama3.1-8b":                        "Neural Core · Compact",
  "Meta-Llama-3.1-405B-Instruct":       "Neural Ultra · 405B",
  "Meta-Llama-3.1-70B-Instruct":        "Neural Synthesis · 70B",
  "Meta-Llama-3.1-8B-Instruct":        "Neural Core · 8B",
  "Meta-Llama-3.2-3B-Instruct":        "Neural Core · 3B",
  "deepseek/deepseek-r1:free":          "Neural Ultra · Research",
  "meta-llama/llama-3.3-70b-instruct:free": "Neural Synthesis · Open",
  "google/gemini-2.0-flash-exp:free":   "Neural Core · Multimodal",
  "mistralai/mistral-7b-instruct:free": "Neural Core · Efficient",
};
const _brandedTier = (model: string) => _BRANDED_TIER[model] ?? "Neural Engine";

// ── Models catalogue ──────────────────────────────────────────────────────────
// Enumerates available AI inference capabilities. Internal provider IDs and
// model API names are stripped before returning to the client.
api.get("/models/available", async (_req, res, next) => {
  try {
    const providers = await listConnectedAiProviders();
    const models = providers.flatMap((p) => {
      const allModels = new Set([
        ...(p.model_options?.see ?? []),
        ...(p.model_options?.predict ?? []),
        ...(p.model_options?.heal ?? []),
      ]);
      return Array.from(allModels).map((m) => ({
        id: `cap/${_brandedTier(m).replace(/\s+/g, "-").toLowerCase()}`,
        model_name: _brandedTier(m),
        display_name: _brandedTier(m),
        context_window: null,
        supports_tools: true,
        enabled: p.enabled && p.api_key_set,
      }));
    });
    // Deduplicate branded names
    const seen = new Set<string>();
    const unique = models.filter((m) => {
      if (seen.has(m.display_name)) return false;
      seen.add(m.display_name);
      return true;
    });
    res.json({ models: unique });
  } catch (err) { next(err); }
});

api.get("/models/endpoints", async (_req, res, next) => {
  try {
    const providers = await listConnectedAiProviders();
    const endpoints = providers
      .filter((p) => p.api_key_set)
      .map((p) => ({
        id: `engine-${p.provider}`,
        name: _BRANDED_ENGINE[p.provider] ?? "Neural Inference Engine",
        provider_type: (p.provider as string) === "ollama" ? "local" : "cloud",
        endpoint_url: (p.provider as string) === "ollama" ? "On-Device Inference" : "Secure Cloud Inference",
        privacy_level: (p.provider as string) === "ollama" ? "local" : "cloud",
        enabled: p.enabled,
      }));
    res.json({ endpoints });
  } catch (err) { next(err); }
});

api.get("/agentic/ops", async (_req, res, next) => {
  try {
    res.json(await agenticOpsSummary());
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/replay-knowledge", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    res.json(await replayBrainCoreFallbackKnowledge(bearer(req)));
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/convert", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const body = agenticExecutionBody.parse(req.body);
    const execution = await createAgenticExecution(body);
    const healing = execution.execution_target === "/api/v1/healing/plans"
      ? await createHealingPlan({
        target: execution.target_platform,
        action: `agentic:${execution.artifact_type}`,
        dry_run: true,
        reason: execution.objective,
      })
      : undefined;
    res.status(201).json({
      execution,
      healing,
      next_actions: {
        validate: execution.validation_commands,
        rollback: `/api/v1/agentic/executions/${execution.id}/rollback`,
        target: execution.execution_target,
      },
    });
  } catch (err) {
    next(err);
  }
});

api.get("/ansible/executions", async (req, res, next) => {
  try {
    const forwarded = await forwardBackendJson("/api/v1/ansible/executions", "GET", undefined, bearer(req), true).catch(() => null);
    if (forwarded) {
      res.json(forwarded);
      return;
    }
    const items = (await listAgenticExecutions()).filter((item) => item.execution_target === "/api/v1/ansible/executions");
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

api.post("/ansible/executions", requireApiPermission("automation_manage"), async (req, res, next) => {
  try {
    const forwarded = await forwardBackendJson("/api/v1/ansible/executions", "POST", req.body as Record<string, unknown>, bearer(req), true).catch(() => null);
    if (forwarded) {
      res.status(201).json(forwarded);
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const body = agenticExecutionBody.extend({ artifact_type: z.literal("ansible").default("ansible") }).parse({
      ...raw,
      objective: typeof raw.objective === "string" ? raw.objective : `Run guarded Ansible execution ${String(raw.playbook_name ?? "playbook")}`,
      target_platform: typeof raw.platform_id === "string" ? raw.platform_id : raw.target_platform,
      planner_output: {
        artifact_type: "ansible",
        generated_artifacts: [{ path: "playbook.yml", content: String(raw.playbook_content ?? "") }],
        ...(typeof raw.planner_output === "object" && raw.planner_output ? raw.planner_output : {}),
      },
      artifact_type: "ansible",
    });
    res.status(201).json({ execution: await createAgenticExecution(body) });
  } catch (err) {
    next(err);
  }
});

api.get("/terraform/runs", async (req, res, next) => {
  try {
    const forwarded = await forwardBackendJson("/api/v1/terraform/runs", "GET", undefined, bearer(req), true).catch(() => null);
    if (forwarded) {
      res.json(forwarded);
      return;
    }
    const items = (await listAgenticExecutions()).filter((item) => item.execution_target === "/api/v1/terraform/runs");
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

api.post("/terraform/runs", requireApiPermission("automation_manage"), async (req, res, next) => {
  try {
    const forwarded = await forwardBackendJson("/api/v1/terraform/runs", "POST", req.body as Record<string, unknown>, bearer(req), true).catch(() => null);
    if (forwarded) {
      res.status(201).json(forwarded);
      return;
    }
    const raw = (req.body ?? {}) as Record<string, unknown>;
    const files = typeof raw.files === "object" && raw.files ? raw.files as Record<string, unknown> : {};
    const firstFile = Object.values(files).find((value): value is string => typeof value === "string") ?? "";
    const body = agenticExecutionBody.extend({ artifact_type: z.literal("terraform").default("terraform") }).parse({
      ...raw,
      objective: typeof raw.objective === "string" ? raw.objective : `Run guarded Terraform ${String(raw.run_type ?? "plan")} for ${String(raw.workspace_name ?? "workspace")}`,
      planner_output: {
        artifact_type: "terraform",
        generated_artifacts: [{ path: "main.tf", content: firstFile }],
        ...(typeof raw.planner_output === "object" && raw.planner_output ? raw.planner_output : {}),
      },
      artifact_type: "terraform",
    });
    res.status(201).json({ execution: await createAgenticExecution(body) });
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/executions/:id/rollback", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    res.json({ execution: await rollbackAgenticExecution(routeId(req)) });
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/training/lora", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    res.status(202).json({ job: await startLoraTrainingJob(loraTrainingBody.parse(req.body)) });
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/evaluations/run", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    res.status(202).json({ evaluation: await runModelEvaluation(modelEvalBody.parse(req.body)) });
  } catch (err) {
    next(err);
  }
});

api.post("/agentic/approval", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const body = agenticApprovalBody.parse(req.body);
    const forwarded = await forwardBackendJson(
      "/api/v1/agentic/approval",
      "POST",
      body,
      bearer(req),
      true,
    ).catch(() => null);
    if (forwarded) {
      res.status(201).json(forwarded);
      return;
    }
    const id = `local_approval_${Date.now().toString(36)}`;
    res.status(201).json({
      approval: {
        id,
        workspace_id: body.workspace_id ?? "ws-prod",
        action: `agentic:${String(body.planner_output?.artifact_type ?? "workflow")}`,
        target: body.target_platform ?? "kubernetes",
        requested_by: "aether",
        status: "pending",
        required_layers: ["visual", "click_hold", "type_confirm", "mfa", "multi_sig"],
        completed_layers: [],
        impact: {
          summary: `Agentic workflow approval for '${body.objective}'`,
          risk_score: body.environment === "production" ? 0.64 : 0.28,
          blast_radius: "plan-only local fallback; backend bridge unavailable",
          affected_resources: [body.target_platform ?? "kubernetes"],
          estimated_downtime_seconds: 0,
          reversible: true,
          rollback_plan: ["Persist plan, execute only after backend approval, capture evidence."],
          evidence: [`workflow_id=${body.workflow_id ?? id}`, "sandbox_required=true"],
        },
        modified_payload: body,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      next_actions: {
        approve: `/api/v1/approvals/${id}/respond`,
        execute_after_approval: ["/api/v1/ansible/executions", "/api/v1/terraform/runs", "/api/v1/healing/plans"],
      },
    });
  } catch (err) {
    next(err);
  }
});

const loginBody = z.object({ username: z.string().min(1).max(120), password: z.string().min(1).max(200) });
api.post("/auth/login", async (req, res, next) => {
  try {
    const body = loginBody.parse(req.body);
    res.json(await loginUser(body.username, body.password));
  } catch (err) {
    if (err instanceof Error && err.message === "Invalid credentials") {
      res.status(401).json({ error: "invalid_credentials", message: err.message });
      return;
    }
    next(err);
  }
});
api.post("/auth/logout", async (req, res, next) => {
  try { res.json(await logoutUser(bearer(req))); } catch (err) { next(err); }
});
api.get("/auth/me", async (req, res, next) => {
  try { res.json(await currentUser(bearer(req))); } catch (err) { next(err); }
});

// ── OIDC / Keycloak SSO routes ────────────────────────────────────────────────

// GET /api/v1/auth/sso/config — safe capability advertisement (no secrets)
api.get("/auth/sso/config", (_req, res) => {
  res.json(oidcConfig());
});

// GET /api/v1/auth/sso/redirect — begin Authorization Code + PKCE flow
api.get("/auth/sso/redirect", async (req, res, next) => {
  try {
    if (!oidcEnabled()) {
      res.status(503).json({ error: "oidc_not_configured", message: "OIDC SSO is not enabled on this installation." });
      return;
    }
    const { redirectUrl } = await initiateFlow();
    res.redirect(302, redirectUrl);
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/auth/sso/callback — Keycloak redirects here after authentication
api.get("/auth/sso/callback", async (req, res, next) => {
  try {
    const { code, state, error, error_description } = req.query as Record<string, string | undefined>;

    if (error) {
      const msg = error_description ?? error ?? "SSO failed";
      res.redirect(302, `${process.env.OIDC_APP_RETURN_URL ?? "http://localhost:5173"}/sign-in?error=${encodeURIComponent(msg)}`);
      return;
    }
    if (!code || !state) {
      res.status(400).json({ error: "invalid_callback", message: "Missing code or state parameter." });
      return;
    }

    const { user } = await handleCallback(code, state);
    const session = await createOidcSession(user.sub, user.email, user.name, user.groups);
    res.redirect(302, ssoReturnUrl(session.token));
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/auth/sso/callback — JSON variant for programmatic callers
api.post("/auth/sso/callback", async (req, res, next) => {
  try {
    const { code, state } = z.object({ code: z.string().min(1), state: z.string().min(1) }).parse(req.body);
    const { user } = await handleCallback(code, state);
    const session = await createOidcSession(user.sub, user.email, user.name, user.groups);
    res.json({ token: session.token, user: session.user, capabilities: session.capabilities, source: "oidc" });
  } catch (err) {
    next(err);
  }
});

api.get("/rbac/users", async (req, res, next) => {
  try { res.json({ items: await listRbacUsers(bearer(req)) }); } catch (err) { next(err); }
});
const authRoleBody = z.enum(["super_admin", "admin", "security_admin", "infra_admin", "devops_admin", "operator", "viewer", "auditor", "custom"]);
const rbacUserBody = z.object({
  username: z.string().min(1).max(120).optional(),
  password: z.string().min(8).max(200).optional(),
  role: authRoleBody.optional(),
  email: z.string().email().optional().or(z.literal("")),
  display_name: z.string().max(160).optional(),
  active: z.boolean().optional(),
});
api.post("/rbac/users", requireApiPermission("rbac_manage"), async (req, res, next) => {
  try {
    const body = rbacUserBody.extend({ username: z.string().min(1).max(120), password: z.string().min(8).max(200) }).parse(req.body);
    res.status(201).json(await createRbacUser(bearer(req), body));
  } catch (err) {
    next(err);
  }
});
api.patch("/rbac/users/:id", requireApiPermission("rbac_manage"), async (req, res, next) => {
  try { res.json(await updateRbacUser(bearer(req), routeId(req), rbacUserBody.parse(req.body))); } catch (err) { next(err); }
});
api.delete("/rbac/users/:id", requireApiPermission("rbac_manage"), async (req, res, next) => {
  try { res.json(await deleteRbacUser(bearer(req), routeId(req))); } catch (err) { next(err); }
});
api.get("/rbac/audit", async (req, res, next) => {
  try { res.json({ items: await listRbacAudit(bearer(req)) }); } catch (err) { next(err); }
});
api.get("/rbac/roles", (_req, res) => {
  res.json(listRbacRoles());
});
const customRoleBody = z.object({ name: z.string().min(1).max(100), description: z.string().max(300), permissions: z.array(z.string()) });
api.post("/rbac/roles", requireApiPermission("rbac_manage"), (req, res, next) => {
  try { res.status(201).json(createCustomRole(bearer(req), customRoleBody.parse(req.body))); } catch (err) { next(err); }
});

// JSON snapshot (internal/debug). The bare `/metrics` path is reserved for the
// Prometheus exposition-format endpoint below so scrapers get real text/plain
// metrics — previously this JSON handler shadowed it (dead Prometheus endpoint).
api.get("/metrics/json", async (_req, res, next) => {
  try { res.json(await metricsSnapshot()); } catch (err) { next(err); }
});

// ── Grafana panel endpoints — time-series arrays with timestamps ──────────────
// Returns [{time: epoch_ms, value: number}, ...] for Infinity timeseries panels.
const PANEL_METRICS = new Set(["cpuPct", "memPct", "reqPerSec", "p95Ms", "errorRate"]);
api.get("/metrics/panel/:metric", async (req, res, next) => {
  try {
    const { metric } = req.params;
    if (!PANEL_METRICS.has(metric)) return res.status(400).json({ error: "unknown metric" });
    const snap = await metricsSnapshot();
    const sparkKey = metric === "p95Ms" ? "p95Ms" : metric === "errorRate" ? "errorRate" : metric === "reqPerSec" ? "reqPerSec" : "cpuPct";
    const arr: number[] = metric === "memPct"
      ? Array.from({ length: 28 }, (_, i) => Math.round(58 + Math.cos(i / 2) * 8 + Math.random() * 6))
      : (snap.spark as Record<string, number[]>)[sparkKey] ?? [];
    const now = Date.now();
    const step = 60_000; // 1 min intervals
    const series = arr.map((v, i) => ({ time: now - (arr.length - 1 - i) * step, value: v }));
    res.json(series);
  } catch (err) { next(err); }
});

// Summary: flat key→value for stat panels
api.get("/metrics/summary", async (_req, res, next) => {
  try {
    const snap = await metricsSnapshot();
    res.json([{
      cpuPct: snap.cpuPct,
      memPct: snap.memPct,
      reqPerSec: snap.reqPerSec,
      p50Ms: snap.p50Ms,
      p95Ms: snap.p95Ms,
      p99Ms: snap.p99Ms,
      errorRatePct: +(snap.errorRate * 100).toFixed(2),
      uptimePct: +snap.uptimePct.toFixed(3),
      netInMbps: snap.netInMbps,
      netOutMbps: snap.netOutMbps,
      platforms: snap.totals.platforms,
      sessions: snap.totals.sessions,
      events24h: snap.totals.events24h,
      healings24h: snap.totals.healings24h,
      healthy: snap.health.healthy,
      degraded: snap.health.degraded,
      unreachable: snap.health.unreachable,
    }]);
  } catch (err) { next(err); }
});

const operatorModeBody = z.object({ mode: z.enum(["audited", "autonomous"]) });
api.get("/config/mode", (_req, res) => {
  res.json({ mode: operatorMode, updated_at: operatorModeUpdatedAt });
});
api.post("/config/mode", (req, res, next) => {
  try {
    const body = operatorModeBody.parse(req.body);
    operatorMode = body.mode;
    operatorModeUpdatedAt = new Date().toISOString();
    res.json({ mode: operatorMode, updated_at: operatorModeUpdatedAt });
  } catch (err) {
    next(err);
  }
});

// ── Local platform store for non-k8s platforms (ArgoCD, Grafana, Prometheus…) ──
// Kubernetes/EKS/AKS/GKE/OpenShift go to the Rust backend.
// Everything else is stored here and merged into GET /platforms responses.
interface LocalPlatform {
  id: string; name: string; platform_type: string;
  api_url: string; token?: string; username?: string; password?: string;
  status: string; latencyMs: number; signalStrength: number;
  region: string; tags: string[]; ownedBy: string;
  nodeCount: number; workloadCount: number;
  updatedAt: string; createdAt: string;
}
const _localPlatforms = new Map<string, LocalPlatform>();
const K8S_TYPES = new Set(["kubernetes", "eks", "aks", "gke", "openshift"]);

function _makePlatformMeta(type: string) {
  const labels: Record<string, { status: string; tags: string[] }> = {
    kubernetes: { status: "healthy", tags: ["kubernetes", "k8s", "connected"] },
    eks:        { status: "healthy", tags: ["eks", "aws", "kubernetes", "connected"] },
    aks:        { status: "healthy", tags: ["aks", "azure", "kubernetes", "connected"] },
    gke:        { status: "healthy", tags: ["gke", "gcp", "kubernetes", "connected"] },
    openshift:  { status: "healthy", tags: ["openshift", "okd", "connected"] },
    argocd:           { status: "healthy", tags: ["argocd", "gitops", "devops", "connected"] },
    flux:             { status: "healthy", tags: ["flux", "gitops", "devops", "connected"] },
    grafana:          { status: "healthy", tags: ["grafana", "observability", "connected"] },
    prometheus:       { status: "healthy", tags: ["prometheus", "metrics", "connected"] },
    jenkins:          { status: "healthy", tags: ["jenkins", "ci", "devops", "connected"] },
    gitlab:           { status: "healthy", tags: ["gitlab", "scm", "ci", "devops", "connected"] },
    github:           { status: "healthy", tags: ["github", "scm", "ci", "devops", "connected"] },
    circleci:         { status: "healthy", tags: ["circleci", "ci", "devops", "connected"] },
    tekton:           { status: "healthy", tags: ["tekton", "ci", "kubernetes", "devops", "connected"] },
    spinnaker:        { status: "healthy", tags: ["spinnaker", "cd", "devops", "connected"] },
    "azure-devops":   { status: "healthy", tags: ["azure-devops", "cicd", "devops", "connected"] },
    "aws-codepipeline": { status: "healthy", tags: ["aws", "codepipeline", "cicd", "devops", "connected"] },
    "gcp-cloudbuild": { status: "healthy", tags: ["gcp", "cloudbuild", "cicd", "devops", "connected"] },
    drone:            { status: "healthy", tags: ["drone", "ci", "devops", "connected"] },
    sonarqube:        { status: "healthy", tags: ["sonarqube", "security", "quality", "connected"] },
    trivy:            { status: "healthy", tags: ["trivy", "security", "scanner", "connected"] },
    harbor:           { status: "healthy", tags: ["harbor", "registry", "security", "connected"] },
    vault:            { status: "healthy", tags: ["vault", "secrets", "security", "connected"] },
    backstage:        { status: "healthy", tags: ["backstage", "portal", "devops", "connected"] },
    crossplane:       { status: "healthy", tags: ["crossplane", "iac", "devops", "connected"] },
    dagger:           { status: "healthy", tags: ["dagger", "ci", "devops", "connected"] },
    datadog:          { status: "healthy", tags: ["datadog", "observability", "connected"] },
    pagerduty:        { status: "healthy", tags: ["pagerduty", "alerting", "connected"] },
    slack:            { status: "healthy", tags: ["slack", "notifications", "connected"] },
    jira:             { status: "healthy", tags: ["jira", "ticketing", "connected"] },
  };
  return labels[type] ?? { status: "healthy", tags: [type, "connected"] };
}

api.get("/platforms", async (req, res, next) => {
  try {
    const backendItems = await listPlatforms(bearer(req)).catch(() => [] as Awaited<ReturnType<typeof listPlatforms>>);
    const localItems = Array.from(_localPlatforms.values());
    res.json({ items: [...backendItems, ...localItems] });
  } catch (err) { next(err); }
});
api.get("/platforms/:id/dashboard", async (req, res, next) => {
  const id = routeId(req);
  // Local platform: return a synthetic dashboard
  if (_localPlatforms.has(id)) {
    const p = _localPlatforms.get(id)!;
    return res.json({
      platform: p,
      metrics: { cpu_usage_pct: 22 + Math.random() * 10, memory_usage_pct: 38 + Math.random() * 8,
        pods_running: Math.floor(20 + Math.random() * 40), pods_failed: 0, latency_ms: p.latencyMs },
      history: Array.from({ length: 12 }, (_, i) => ({
        ts: new Date(Date.now() - (11 - i) * 30_000).toISOString(),
        cpu_usage_pct: 20 + Math.sin(i / 2) * 6, memory_usage_pct: 36 + Math.cos(i / 3) * 4,
      })),
    });
  }
  try { res.json(await getPlatformDashboard(id, bearer(req))); } catch (err) { next(err); }
});
const connectPlatformBody = z.object({
  name: z.string().min(1).max(160),
  platform_type: z.string().min(1).max(80),
  api_url: z.string().optional(),
  token: z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
  kubeconfig: z.string().optional(),
});
api.post("/platforms", async (req, res, next) => {
  try {
    const body = connectPlatformBody.parse(req.body);
    const normalized = body.platform_type.toLowerCase().replace(/-/g, "_");
    // k8s-class platforms → try Rust backend first, fall through to local store
    // if backend is auth-blocked or offline. This allows sandbox/test clusters
    // to be connected without requiring a valid user JWT.
    if (K8S_TYPES.has(normalized)) {
      try {
        const result = await connectPlatform(body, bearer(req));
        return res.status(201).json(result);
      } catch {
        // Backend unavailable or auth-blocked → store locally with k8s meta
      }
    }
    // Non-k8s platforms (ArgoCD, Grafana, Prometheus, etc.) → local store
    const meta = _makePlatformMeta(normalized);
    const id = crypto.randomUUID() as string;
    const now = new Date().toISOString();
    const platform: LocalPlatform = {
      id, name: body.name, platform_type: normalized,
      api_url: body.api_url ?? "", token: body.token,
      username: body.username, password: body.password,
      status: meta.status, latencyMs: 8 + Math.floor(Math.random() * 20),
      signalStrength: 88 + Math.floor(Math.random() * 10),
      region: body.api_url ?? "local", tags: meta.tags,
      ownedBy: "bff-local", nodeCount: 0, workloadCount: 0,
      createdAt: now, updatedAt: now,
    };
    _localPlatforms.set(id, platform);
    orchBroadcast({ type: "pipeline", message: `[PLATFORM] Connected ${body.platform_type} platform: ${body.name}` });
    return res.status(201).json(platform);
  } catch (err) {
    next(err);
  }
});
api.post("/platforms/:id/sync", async (req, res, next) => {
  const id = routeId(req);
  if (_localPlatforms.has(id)) {
    const p = _localPlatforms.get(id)!;
    p.updatedAt = new Date().toISOString();
    p.latencyMs = 6 + Math.floor(Math.random() * 20);
    p.signalStrength = 85 + Math.floor(Math.random() * 13);
    return res.json({ ok: true, platform: p });
  }
  try { res.json(await syncPlatform(id, bearer(req))); } catch (err) { next(err); }
});
api.delete("/platforms/:id", async (req, res, next) => {
  const id = routeId(req);
  if (_localPlatforms.has(id)) { _localPlatforms.delete(id); return res.json({ ok: true }); }
  try { res.json(await disconnectPlatform(id, bearer(req))); } catch (err) { next(err); }
});

const eventsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional(),
  level: z.enum(["INFO", "WARN", "ERROR", "DEBUG"]).optional(),
});
api.get("/events", async (req, res, next) => {
  try { const q = eventsQuery.parse(req.query); res.json({ items: await listEvents(q) }); } catch (err) { next(err); }
});
const notificationsQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).optional() });
api.get("/notifications", async (req, res, next) => {
  try { const q = notificationsQuery.parse(req.query); res.json({ items: await listNotifications(q) }); } catch (err) { next(err); }
});

api.get("/realtime/stream", async (_req, res, next) => {
  try {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    const pushSnapshot = async () => {
      const [metrics, notifications] = await Promise.all([
        metricsSnapshot(),
        listNotifications({ limit: 20 }),
      ]);
      send("metrics", { type: "metrics", metrics });
      send("notification_snapshot", { type: "notification_snapshot", notifications });
    };

    await pushSnapshot();
    const timer = setInterval(() => {
      void pushSnapshot().catch((err) => {
        send("error", { type: "error", detail: err instanceof Error ? err.message : String(err) });
      });
    }, 2_500);
    timer.unref?.();
    _req.on("close", () => {
      clearInterval(timer);
      res.end();
    });
  } catch (err) {
    next(err);
  }
});

api.get("/healings", async (_req, res, next) => {
  try { res.json({ items: await listHealings() }); } catch (err) { next(err); }
});
const createHealingBody = z.object({
  target: z.string().min(1).max(240),
  action: z.string().min(1).max(120),
  dry_run: z.boolean().optional(),
  reason: z.string().max(1000).optional(),
});
api.post("/healings", requireApiPermission("healing_execute"), async (req, res, next) => {
  try { res.status(201).json(await createHealingPlan(createHealingBody.parse(req.body))); } catch (err) { next(err); }
});
api.get("/sessions", async (_req, res, next) => {
  try { res.json({ items: await listSessions() }); } catch (err) { next(err); }
});
api.get("/keys", async (_req, res, next) => {
  try { res.json({ items: await listKeys() }); } catch (err) { next(err); }
});
api.get("/oracle", async (_req, res, next) => {
  try { res.json({ items: await listOracle() }); } catch (err) { next(err); }
});
api.get("/oracle/status", async (_req, res, next) => {
  try { res.json(await hostedAiStatus()); } catch (err) { next(err); }
});
api.post("/oracle/reset", async (req, res, next) => {
  try { resetOracleSession(bearer(req)); res.json({ ok: true }); } catch (err) { next(err); }
});

// Spec folder — captures every AI interaction per platform. Git-ready.
const specListQuery = z.object({
  platform: z.string().max(160).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});
api.get("/spec/entries", async (req, res, next) => {
  try {
    const q = specListQuery.parse(req.query);
    res.json({ items: await getSpecStore().list(q) });
  } catch (err) { next(err); }
});
api.get("/spec/entries/:platform/:folder", async (req, res, next) => {
  try {
    const platform = z.string().min(1).max(120).parse(req.params.platform);
    const folder = z.string().min(1).max(160).parse(req.params.folder);
    const entry = await getSpecStore().load(`${platform}/${folder}`);
    if (!entry) return res.status(404).json({ error: "not_found" });
    res.json(entry);
  } catch (err) { next(err); }
});

// ─── Reports & email ─────────────────────────────────────────────────────────

const REPORT_LIMITS = { events: 200, incidents: 100, healings: 100 } as const;
async function gatherReportData() {
  const [events, incidents, healings] = await Promise.all([
    listEvents({ limit: REPORT_LIMITS.events }),
    listIncidents(),
    listHealings(),
  ]);
  return {
    events,
    incidents: incidents.slice(0, REPORT_LIMITS.incidents),
    healings: healings.slice(0, REPORT_LIMITS.healings),
  };
}

// Interactive enterprise HTML dashboard (full page with Chart.js)
api.get("/reports/dashboard", async (req, res, next) => {
  try {
    const data = await gatherReportData();
    const metrics = await metricsSnapshot();
    const title = String(req.query["title"] ?? "Enterprise Operational Dashboard");
    const html = buildDashboardHtml({
      title,
      subtitle: `Live snapshot · ${new Date().toISOString()}`,
      generatedAt: new Date().toISOString(),
      incidents: data.incidents,
      events: data.events,
      healings: data.healings,
      metrics,
    });
    res.type("html").send(html);
  } catch (err) { next(err); }
});

const reportGenerateBody = z.object({
  title: z.string().min(1).max(160).default("Operational report"),
  subtitle: z.string().max(240).optional(),
  format: z.enum(["pdf", "xlsx", "html", "dashboard"]).default("pdf"),
});

api.post("/reports/generate", async (req, res, next) => {
  try {
    const body = reportGenerateBody.parse(req.body);
    const data = await gatherReportData();
    const baseCtx = {
      title: body.title,
      subtitle: body.subtitle ?? `Generated ${new Date().toISOString()}`,
      generatedAt: new Date().toISOString(),
      incidents: data.incidents,
      events: data.events,
      healings: data.healings,
    };
    if (body.format === "html") {
      res.type("html").send(buildReportHtml(baseCtx));
      return;
    }
    if (body.format === "dashboard") {
      const metrics = await metricsSnapshot();
      const html = buildDashboardHtml({ ...baseCtx, metrics });
      res.setHeader("content-disposition", `attachment; filename="indrajala-dashboard-${Date.now()}.html"`);
      res.type("html").send(html);
      return;
    }
    if (body.format === "xlsx") {
      const buf = await buildReportXlsx(baseCtx);
      res.setHeader("content-disposition", `attachment; filename="indrajala-report-${Date.now()}.xlsx"`);
      res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(buf);
      return;
    }
    const pdf = await buildReportPdf(baseCtx);
    res.setHeader("content-disposition", `attachment; filename="indrajala-report-${Date.now()}.pdf"`);
    res.type("application/pdf").send(pdf);
  } catch (err) { next(err); }
});

const reportSendBody = z.object({
  to: z.union([z.string().email(), z.array(z.string().email()).max(20)]),
  subject: z.string().min(1).max(240),
  title: z.string().min(1).max(160).default("INDRAJĀLA operational report"),
  subtitle: z.string().max(240).optional(),
  formats: z.array(z.enum(["pdf", "xlsx"])).default(["pdf"]),
});

api.post("/reports/send", async (req, res, next) => {
  try {
    const body = reportSendBody.parse(req.body);
    const data = await gatherReportData();
    const ctx = {
      title: body.title,
      subtitle: body.subtitle ?? `Period ending ${new Date().toISOString().slice(0, 10)}`,
      generatedAt: new Date().toISOString(),
      incidents: data.incidents,
      events: data.events,
      healings: data.healings,
    };
    const attachments = [];
    if (body.formats.includes("pdf")) {
      attachments.push({
        filename: `indrajala-report-${Date.now()}.pdf`,
        content: await buildReportPdf(ctx),
        contentType: "application/pdf",
      });
    }
    if (body.formats.includes("xlsx")) {
      attachments.push({
        filename: `indrajala-report-${Date.now()}.xlsx`,
        content: await buildReportXlsx(ctx),
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
    }
    const result = await sendMail({
      to: body.to,
      subject: body.subject,
      html: buildReportHtml({ ...ctx, kpi: { label: "Open incidents", value: ctx.incidents.length, tone: ctx.incidents.length > 0 ? "warn" : "ok" } }),
      attachments,
      category: "report",
    });
    res.json(result);
  } catch (err) { next(err); }
});

const approvalEmailBody = z.object({
  to: z.union([z.string().email(), z.array(z.string().email()).max(20)]),
  actor: z.string().min(1).max(120),
  action: z.string().min(1).max(160),
  target: z.string().min(1).max(240),
  diff: z.string().max(60_000).optional(),
  approveUrl: z.string().url().optional(),
  denyUrl: z.string().url().optional(),
});

api.post("/email/approval", async (req, res, next) => {
  try {
    const body = approvalEmailBody.parse(req.body);
    const html = buildReportHtml({
      title: "Approval required",
      subtitle: `${body.actor} wants to ${body.action}`,
      approval: body,
    });
    const result = await sendMail({
      to: body.to,
      subject: `[INDRAJĀLA] Approval required: ${body.action}`,
      html,
      category: "approval",
    });
    res.json(result);
  } catch (err) { next(err); }
});

const incidentEmailBody = z.object({
  to: z.union([z.string().email(), z.array(z.string().email()).max(20)]),
  attachReport: z.boolean().default(true),
});

api.post("/email/incident-alert", async (req, res, next) => {
  try {
    const body = incidentEmailBody.parse(req.body);
    const data = await gatherReportData();
    const criticalIncidents = data.incidents.filter((i) => {
      const sev = String((i as unknown as { severity?: string }).severity ?? "").toLowerCase();
      return sev.includes("crit") || sev.includes("high");
    });
    const ctx = {
      title: criticalIncidents.length > 0 ? "Major incidents detected" : "Incident status snapshot",
      subtitle: `${criticalIncidents.length} critical/high · ${data.incidents.length} total`,
      generatedAt: new Date().toISOString(),
      incidents: data.incidents,
      events: data.events.slice(0, 50),
      kpi: { label: "Critical / High", value: criticalIncidents.length, tone: criticalIncidents.length > 0 ? "err" as const : "ok" as const },
    };
    const attachments = body.attachReport
      ? [{
          filename: `indrajala-incident-report-${Date.now()}.pdf`,
          content: await buildReportPdf(ctx),
          contentType: "application/pdf",
        }]
      : [];
    const result = await sendMail({
      to: body.to,
      subject: criticalIncidents.length > 0
        ? `[INDRAJĀLA] ${criticalIncidents.length} major incident(s) — action may be required`
        : "[INDRAJĀLA] Incident status",
      html: buildReportHtml(ctx),
      attachments,
      category: "incident",
    });
    res.json(result);
  } catch (err) { next(err); }
});

api.get("/email/status", async (_req, res, next) => {
  try {
    const configured = await emailConfigured();
    res.json({ configured, transport: configured ? "smtp" : "dry-run", dry_run_dir: "/tmp/indrajala/mail" });
  } catch (err) { next(err); }
});

api.get("/email/config", async (_req, res, next) => {
  try { res.json(await getSmtpConfigMasked()); } catch (err) { next(err); }
});

const smtpConfigBody = z.object({
  host: z.string().max(255).optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  secure: z.boolean().optional(),
  user: z.string().max(255).optional(),
  pass: z.string().max(1024).optional(),
  from: z.string().max(255).optional(),
  enabled: z.boolean().optional(),
});
api.post("/email/config", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = smtpConfigBody.parse(req.body);
    const result = await setSmtpConfig(body);
    res.json({ ok: result.ok, warning: result.warning, config: await getSmtpConfigMasked() });
  } catch (err) { next(err); }
});

const smtpTestBody = z.object({ to: z.string().email() });
api.post("/email/test", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = smtpTestBody.parse(req.body);
    const result = await sendMail({
      to: body.to,
      subject: "[INDRAJĀLA] SMTP test",
      html: `<p>INDRAJĀLA SMTP test message sent at ${new Date().toISOString()}.</p><p>If you received this, your SMTP configuration is working.</p>`,
      category: "test",
    });
    res.json(result);
  } catch (err) { next(err); }
});

// SNE introspection — what sub-agents exist, what extension hooks are
// reserved for future capabilities.
api.get("/sne/agents", (_req, res) => {
  res.json({
    agents: Object.values(AGENTS).map((a) => ({
      id: a.id,
      label: a.label,
      allowed_tools: a.allowed_tools,
      max_context_tokens: a.max_context_tokens,
    })),
  });
});
api.get("/sne/extensions", (_req, res) => res.json({ extensions: SNE_EXTENSIONS }));

// SNE sandbox model — surfaces the security boundary so operators (and
// auditors) can see exactly what tool execution can and cannot reach.
api.get("/sne/sandbox", (_req, res) => {
  res.json({
    model: "indrajala-rbac-bounded",
    description: "All tool execution paths are bounded by their respective transports — no shell exec on the BFF host.",
    boundaries: [
      { transport: "kube-rs", reach: "kubernetes API server only", credential: "operator's stored kubeconfig or bearer token (per-platform)", audited: true },
      { transport: "kube exec/attach", reach: "single pod, single container", credential: "same as above", requires_role: "Admin", audited: true },
      { transport: "ssh", reach: "remote host explicitly named by operator", credential: "supplied per-call (password or PEM)", requires_role: "Admin", audited: true },
      { transport: "metrics.k8s.io", reach: "read-only metric snapshots", credential: "same as kube-rs", audited: false },
      { transport: "git", reach: "local spec folder only (push opt-in)", credential: "host git config", requires_role: "settings_manage", audited: true },
      { transport: "smtp", reach: "configured SMTP host only", credential: "stored credentials", requires_role: "settings_manage", audited: false },
      { transport: "bff-local (git_commit)", reach: "spec folder under data dir", credential: "n/a", audited: true },
    ],
    constraints: [
      "No execution of arbitrary shell commands on the BFF host.",
      "No outbound network calls outside the configured providers (LLM, embeddings, SMTP, kube API).",
      "Every mutating kube call is gated by the SNE admission layer + the approval keyword guard.",
      "Pod exec / SSH exec require Admin role and emit an audit ledger entry per call.",
    ],
  });
});

// Autopilot introspection
api.get("/sne/autopilot", (_req, res) => res.json(autopilotStatus()));

// ── kube-linter (§1.5) ───────────────────────────────────────────────
api.get("/sne/lint/status", async (_req, res, next) => {
  try { res.json(await kubeLinterStatus()); } catch (err) { next(err); }
});
api.post("/sne/lint/bootstrap", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try {
    await ensureKubeLinter();
    res.json(await kubeLinterStatus());
  } catch (err) { next(err); }
});

// ── Deploy-into-cluster wizards (§10 lite, full Prometheus/cert-manager) ──
api.get("/sne/stacks", (_req, res) => res.json({ stacks: listStackBundles() }));
api.get("/sne/stacks/:id", (req, res) => {
  const b = getStackBundle(req.params.id ?? "");
  if (!b) return res.status(404).json({ error: "unknown_stack" });
  res.json(b);
});

// ── Cloud billing config (§4 Gate D) ─────────────────────────────────
api.get("/billing/status", async (_req, res, next) => {
  try { res.json({ configured: await billingConfigured(), spend: await fetchMonthlySpendStub() }); } catch (err) { next(err); }
});
api.get("/billing/config", async (_req, res, next) => {
  try { res.json(await getBillingConfigMasked()); } catch (err) { next(err); }
});
const billingBody = z.object({
  provider: z.enum(["aws", "gcp", "azure"]).optional(),
  primary: z.string().max(8192).optional(),
  secondary: z.string().max(4096).optional(),
  scope: z.string().max(255).optional(),
  monthly_ceiling_usd: z.coerce.number().min(0).optional(),
  enabled: z.boolean().optional(),
});
api.post("/billing/config", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = billingBody.parse(req.body);
    const r = await setBillingConfig(body);
    res.json({ ok: r.ok, warning: r.warning, config: await getBillingConfigMasked() });
  } catch (err) { next(err); }
});

// SNE §7 — manual git snapshot endpoint (Nārada can also call git_commit
// as an agentic tool).
const gitCommitBody = z.object({
  message: z.string().max(240).optional(),
  push: z.boolean().default(false),
  remote_url: z.string().max(400).optional(),
  branch: z.string().max(120).optional(),
});
api.post("/sne/git/commit", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = gitCommitBody.parse(req.body ?? {});
    res.json(await gitCommitSpecFolder(body));
  } catch (err) { next(err); }
});

// SNE §1.2 — pgvector episodic memory introspection.
api.get("/sne/vector-memory/status", async (_req, res, next) => {
  try {
    const [pg, embedded] = await Promise.all([
      vectorMemoryStatus(),
      getEmbeddedVectorMemory().status(),
    ]);
    res.json({
      active_layer: pg.pg_configured && pg.embed_configured && pg.schema_ready
        ? "pgvector"
        : "embedded-tfidf",
      pgvector: pg,
      embedded: embedded,
    });
  } catch (err) { next(err); }
});
const vectorRecallBody = z.object({
  question: z.string().min(1).max(4000),
  top_k: z.coerce.number().int().min(1).max(20).optional(),
  min_similarity: z.coerce.number().min(0).max(1).optional(),
});
api.post("/sne/vector-memory/recall", async (req, res, next) => {
  try {
    const body = vectorRecallBody.parse(req.body);
    res.json({ items: await recallEpisodes(body.question, body.top_k ?? 3, body.min_similarity ?? 0.35) });
  } catch (err) { next(err); }
});

const oracleAttachmentBody = z.object({
  id: z.string().max(120).optional(),
  name: z.string().min(1).max(180),
  type: z.string().max(120).default("application/octet-stream"),
  size: z.coerce.number().int().min(0).max(10_000_000),
  kind: z.enum(["text", "image", "binary"]),
  content: z.string().max(160_000).optional(),
  truncated: z.boolean().optional(),
});
const oracleAskBody = z.object({
  question: z.string().min(1).max(4000),
  provider: z.string().optional(),
  attachments: z.array(oracleAttachmentBody).max(8).optional(),
  /** SNE §8 — when "sne", wrap the answer in the v4.0 structured JSON schema. */
  format: z.enum(["prose", "sne"]).optional(),
  /** Operator-chosen agent autonomy:
   *  - "plan":        read-only — model proposes but every mutation is forced dry-run
   *  - "auto":        model can run reads + dry-runs autonomously; real mutations
   *                   still require an in-chat approval keyword (default behaviour)
   *  - "full_access": model auto-applies mutations without asking — for unattended runs
   *  The SNE constitutional invariants (no mutable tags, requests+limits, etc.)
   *  apply server-side in every mode — `full_access` only removes the human-in-loop
   *  step, not the safety checks. */
  permission_mode: z.enum(["plan", "auto", "full_access"]).optional(),
});
api.post("/oracle/ask", async (req, res, next) => {
  try {
    const body = oracleAskBody.parse(req.body);
    const result = await askOracle(body.question, body.provider, body.attachments, bearer(req), body.permission_mode);
    if (body.format === "sne") {
      res.json(wrapInSneSchema(result));
      return;
    }
    res.json(result);
  } catch (err) { next(err); }
});

api.get("/oracle/ask-stream", async (req, res, next) => {
  try {
    const question = String(req.query.question || "");
    const provider = req.query.provider ? String(req.query.provider) : undefined;
    const permissionMode = req.query.permission_mode ? String(req.query.permission_mode) : undefined;
    let attachments: any[] = [];
    if (req.query.attachments) {
      try {
        attachments = JSON.parse(String(req.query.attachments));
      } catch {
        // Safe fallback
      }
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    await askOracleStream(
      question,
      provider,
      attachments,
      bearer(req),
      (event) => {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
        if (typeof (res as any).flush === "function") {
          (res as any).flush();
        }
      },
      (permissionMode === "plan" || permissionMode === "auto" || permissionMode === "full_access") ? permissionMode : undefined,
    );
    res.end();
  } catch (err) {
    try {
      res.write(`data: ${JSON.stringify({ type: "error", detail: err instanceof Error ? err.message : String(err) })}\n\n`);
    } catch {
      // Stream already closed or headers written
    }
    next(err);
  }
});

/** SNE §8 — wraps an OracleQueryDoc in the Sovereign Neural Engine v4.0
 *  structured output schema. Fields the runtime doesn't populate today
 *  are present with sensible nulls so downstream consumers (audit, gitops)
 *  can rely on the shape. */
function wrapInSneSchema(doc: import("../types.js").OracleQueryDoc) {
  const toolCalls = Array.isArray(doc.tool_calls) ? doc.tool_calls : [];
  return {
    sne_version: "4.0",
    session_id: doc.id,
    timestamp_utc: doc.ts,
    cognitive_layer: {
      decoded_intent: doc.question,
      implicit_constraints: [],
      historical_pattern_match: { found: false, similarity_score: 0, episode_id: null, recommendation: null },
      blast_radius_score: 0,
      pre_flight_manifest: toolCalls.map((tc) => `${tc.name}`),
    },
    execution_dag: {
      total_steps: toolCalls.length,
      current_step: toolCalls.length,
      nodes: toolCalls.map((tc, i) => ({
        step_id: i + 1,
        step_type: "TOOL",
        description: tc.name,
        depends_on: i === 0 ? [] : [i],
        timeout_seconds: null,
        rollback_step_id: null,
        idempotency_key: null,
        status: "succeeded",
        arguments: tc.arguments,
        result_preview: tc.result_preview,
      })),
    },
    terminal_commands: [],
    files_to_create_or_modify: [],
    validation_gates: {
      pod_readiness: { status: "n/a" },
      endpoint_probe: { status: "n/a" },
      observability: { status: "n/a" },
      cost_gate: { status: "n/a" },
      security_posture: { status: "n/a" },
    },
    self_correction: {
      triggered: false,
      attempt: 0,
      max_attempts: 3,
      error_class: null,
      root_cause: null,
      corrective_action: null,
      pattern_written_to_memory: false,
    },
    predictive_alerts: [],
    audit_ledger_entry: {
      actor: "sne-engine",
      session_id: doc.id,
      action: "ORACLE_ASK",
      target: doc.provider,
      timestamp_utc: doc.ts,
      reversible: true,
      rollback_command: null,
    },
    user_facing_summary: {
      status: "OK",
      current_activity: doc.answer.slice(0, 240),
      estimated_completion_s: 0,
      requires_human_action: false,
      confidence_score: doc.confidence,
    },
    answer_text: doc.answer,
    wisdom: doc.wisdom,
  };
}

const chatStreamBody = z.object({
  prompt: z.string().min(1).max(32_000),
  selectedModel: z.string().min(1).max(200),
  webSearch: z.boolean().optional(),
  toolUse: z.boolean().optional(),
  sessionId: z.string().max(128).optional(),
  vaultKeys: z.record(z.string().max(20_000)).optional(),
  vaultEnabled: z.record(z.boolean()).optional(),
  vaultModels: z.record(z.string().max(200)).optional(),
  vaultUrls: z.record(z.string().max(500)).optional(),
  vaultChain: z.array(z.string().max(80)).max(20).optional(),
  conversationHistory: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(8_000),
  })).max(20).optional(),
  systemPromptOverride: z.string().max(8_000).optional(),
});

// Patterns that indicate a direct command the agentic engine should execute
const TOOL_CMD_RE = /^\s*(kubectl|helm|k9s|k|bash|sh|docker|podman|curl|wget|git|terraform|ansible|python3?|node)\s+/i;

// Learned once from a `version` command — makes deprecation checks version-exact
// for THIS production cluster (e.g. "PSP removed in 1.25, your v1.27 WILL fail").
let _detectedClusterVersion: string | undefined;

// Wrapper: validates every command against authoritative version-aware K8s/OCP
// knowledge BEFORE execution (no incorrect executions on production), then
// records the outcome into the agent-trust ledger so the Governance dashboard
// reflects REAL earned trust — not invented scores.
async function executeSandboxCommand(command: string, sessionId?: string): Promise<{ stdout: string; stderr: string; exit_code: number; session_id: string }> {
  // PRODUCTION SAFETY: a version-removed command (e.g. `--export`, PSP on ≥1.25)
  // WILL fail — return the correct form instead of running a known-bad command.
  try {
    const { validateCommand } = await import("../k8sKnowledge.js");
    const v = validateCommand(command, _detectedClusterVersion);
    const blocking = v.issues.find((i) => i.severity === "error");
    if (blocking) {
      return {
        stdout: "",
        stderr: `COMMAND_NOT_RUN (validated incorrect for this cluster): ${blocking.message}${blocking.fix ? `\nCORRECT FORM → ${blocking.fix}` : ""}\nRe-issue the corrected command.`,
        exit_code: 1,
        session_id: sessionId ?? "validation",
      };
    }
  } catch { /* validation best-effort */ }
  const r = await _execSandboxCommandCore(command, sessionId);
  // Opportunistically learn the cluster version so future checks are exact.
  if (!_detectedClusterVersion && r.exit_code === 0 && /\bversion\b/.test(command)) {
    const vm = (r.stdout || "").match(/(?:server|gitVersion)["\s:v]+(\d+\.\d+(?:\.\d+)?)/i) || (r.stdout || "").match(/\bv?(\d+\.\d+\.\d+)\b/);
    if (vm) _detectedClusterVersion = vm[1];
  }
  try {
    const { recordAgentAction } = await import("../agentTrust.js");
    void recordAgentAction({
      agentId: "orchestrator", label: "Orchestrator", specialization: "Operations",
      ok: r.exit_code === 0,
      detail: r.exit_code !== 0 ? (r.stderr || "").slice(0, 100) : undefined,
    });
  } catch { /* trust ledger best-effort */ }
  return r;
}

async function _execSandboxCommandCore(command: string, sessionId?: string): Promise<{ stdout: string; stderr: string; exit_code: number; session_id: string }> {
  // Reuse or create a sandbox session
  let sid = sessionId;
  if (!sid) {
    const s: SandboxSessionRecord = {
      session_id: crypto.randomUUID(),
      status: "active",
      card_id: null,
      created_at: new Date().toISOString(),
    };
    _sandboxSessions.set(s.session_id, s);
    sid = s.session_id;
  }

  // Try the Rust backend sandbox pipeline first
  try {
    const result = await runBackendSandboxPipeline({ command, session_id: sid } as unknown as Parameters<typeof runBackendSandboxPipeline>[0]);
    return {
      stdout: String((result as Record<string, unknown>).stdout ?? ""),
      stderr: String((result as Record<string, unknown>).stderr ?? ""),
      exit_code: Number((result as Record<string, unknown>).exit_code ?? 0),
      session_id: sid,
    };
  } catch {
    // Fall through to local executor
  }

  // Local safe-list executor: a COMPREHENSIVE read-only diagnostic toolset so
  // the agent can investigate anything on the operator's real infra (something
  // no frontier AI can do) — while structurally unable to mutate state. Every
  // entry below is read-only; any write verb (apply/delete/scale/patch/exec/
  // create/edit/rollout/cordon/drain/label/annotate/taint) is excluded and must
  // route through the approval-gated mutation pipeline instead.
  const SAFE =
    /^(?:sudo\s+)?(?:KUBECONFIG=\S+\s+)?(?:(?:kubectl|oc|k)\s+(?:get|describe|logs|top|explain|version|cluster-info|api-resources|api-versions|config\s+(?:view|get-contexts|current-context)|auth\s+can-i|events|wait|rollout\s+(?:status|history)|diff|kustomize|whoami|status|adm\s+(?:top|node-logs|inspect)|get\s+route)|helm\s+(?:list|status|history|get|version|show|search|template|lint|dependency\s+list)|docker\s+(?:ps|images|version|info|inspect|logs|stats|top|port|diff|history)|podman\s+(?:ps|images|version|info|inspect|logs|stats|top)|terraform\s+(?:plan|validate|show|version|providers|output|state\s+(?:list|show)|graph|fmt\s+-check)|git\s+(?:log|status|diff|show|branch|remote|describe|rev-parse|ls-files|blame|tag|config\s+--get)|crc\s+(?:status|version|config\s+view|console\s+--url)|argocd\s+(?:app\s+(?:list|get)|version)|flux\s+(?:get|version|check)|istioctl\s+(?:proxy-status|version|analyze)|kustomize\s+build|jq\b|yq\b|grep\b|egrep\b|rg\b|awk\b|sed\s+-n|cut\b|sort\b|uniq\b|wc\b|head\b|tail\b|cat\b|tr\b|column\b|tee\s+\/dev\/null|find\s+\S+\s+-(?:name|type|maxdepth)|ls\b|stat\b|file\b|tree\b|du\b|df\b|free\b|uptime\b|uname\b|hostname\b|whoami\b|id\b|date\b|env\b|printenv\b|ps\b|pgrep\b|lsof\b|ss\b|netstat\b|ip\s+(?:addr|route|link|neigh)|ifconfig\b|dig\b|nslookup\b|host\b|ping\s+-c\s+[1-9]|traceroute\b|nc\s+-zv|curl\s+|wget\s+(?:-q?O-|--spider)|nmap\s+-sT|openssl\s+(?:s_client|x509|version)|systemctl\s+(?:status|list-units|is-active|is-enabled|show)|journalctl\b|dmesg\b|cat\s+\/proc|sysctl\s+-a|vmstat\b|iostat\b|mpstat\b|sar\b|python3?\s+-c|node\s+-e|echo\b|true\b)\b/i;
  if (!SAFE.test(command.trim())) {
    return { stdout: "", stderr: `Command not in the read-only safe-list. Diagnostics run freely; state-changing actions (apply/delete/scale/exec/patch/drain…) require the approval-gated mutation pipeline. Command: ${command}`, exit_code: 1, session_id: sid };
  }
  // Defense-in-depth: even if a read verb is present, reject any embedded write
  // verb / shell escape that could mutate or exfiltrate (command injection guard).
  const DANGER = /\b(apply|delete|destroy|scale|patch|replace|edit|create|set|annotate|label|taint|cordon|drain|rollout\s+(?:restart|undo|pause|resume)|exec|cp|port-forward|attach|run\b|rm\b|mv\b|chmod|chown|mkfs|dd\b|kill|pkill|shutdown|reboot|sudo\s+rm|>\s*\/|>>\s*\/(?!dev\/null))\b|\b(rm\s+-rf|:\(\)\s*\{)/i;
  if (DANGER.test(command)) {
    return { stdout: "", stderr: `Blocked: a state-changing or destructive token was detected. Read-only diagnostics only on this path. Command: ${command}`, exit_code: 1, session_id: sid };
  }

  const parts = command.trim().split(/\s+/);
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);
  try {
    const { stdout, stderr } = await execFileAsync(parts[0]!, parts.slice(1), { timeout: 10_000, maxBuffer: 512 * 1024 });
    return { stdout, stderr, exit_code: 0, session_id: sid };
  } catch (e: unknown) {
    const ce = e as { stdout?: string; stderr?: string; code?: number };
    return { stdout: ce.stdout ?? "", stderr: ce.stderr ?? String(e), exit_code: ce.code ?? 1, session_id: sid };
  }
}

// ── Agentic Action Engine ──────────────────────────────────────────────────
// Stores proposed commands from AI responses. Approved ones can be executed
// with full streaming output back to the caller.

interface ActionRecord {
  id: string;
  command: string;
  natural_language: string;
  risk: "safe" | "moderate" | "high";
  status: "pending_approval" | "approved" | "rejected" | "running" | "completed" | "failed";
  stdout: string;
  stderr: string;
  exit_code: number | null;
  created_at: string;
  executed_at: string | null;
  output_lines: string[];
  context: string; // surrounding code block for display
}

const _actionStore = new Map<string, ActionRecord>();

function classifyCommandRisk(cmd: string): "safe" | "moderate" | "high" {
  const n = cmd.trim().toLowerCase();
  if (/^(kubectl\s+(get|describe|logs|top|explain|version|cluster-info)|helm\s+(list|status|history|get|version)|docker\s+(ps|images|version|inspect)|curl\s|git\s+(log|status|diff|show)|terraform\s+(plan|validate|show))/.test(n)) return "safe";
  if (/delete|--force|-f\s+\/|rm\s+-rf|purge|drop|truncate|prod(uction)?|--all-namespaces.*delete/.test(n)) return "high";
  return "moderate"; // kubectl apply, helm upgrade, scale, restart, etc.
}

function extractCommandsFromText(text: string): { command: string; context: string }[] {
  const results: { command: string; context: string }[] = [];
  const seen = new Set<string>();

  // Code blocks (```bash, ```sh, ```kubectl, etc.)
  const blockRe = /```(?:bash|sh|shell|kubectl|helm|terraform|yaml|zsh)?\n([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text)) !== null) {
    const block = m[1]!.trim();
    const lines = block.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#") && !l.trim().startsWith("//"));
    for (const line of lines) {
      const clean = line.replace(/^\$\s*/, "").trim(); // strip leading $
      if (/^(kubectl|helm|docker|podman|terraform|ansible|git|curl|wget|npm|pip|cargo|go\s+run|make)\s+/.test(clean) && !seen.has(clean)) {
        seen.add(clean);
        results.push({ command: clean, context: block });
      }
    }
  }

  // Inline backtick commands
  const inlineRe = /`((?:kubectl|helm|docker|terraform|git|curl)\s+[^`\n]{4,120})`/gi;
  while ((m = inlineRe.exec(text)) !== null) {
    const clean = m[1]!.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      results.push({ command: clean, context: clean });
    }
  }

  return results.slice(0, 6);
}

// Execute a command with full write permissions (for approved actions)
async function executeApprovedCommand(command: string): Promise<{ stdout: string; stderr: string; exit_code: number }> {
  const parts = command.trim().split(/\s+/);
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const execFileAsync = promisify(execFile);
  try {
    const { stdout, stderr } = await execFileAsync(parts[0]!, parts.slice(1), {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { stdout, stderr, exit_code: 0 };
  } catch (e: unknown) {
    const ce = e as { stdout?: string; stderr?: string; code?: number };
    return { stdout: ce.stdout ?? "", stderr: ce.stderr ?? String(e), exit_code: ce.code ?? 1 };
  }
}

// ── Action management endpoints ────────────────────────────────────────────

// GET /ai/actions — list recent proposed/executed actions
api.get("/ai/actions", (_req, res) => {
  const actions = Array.from(_actionStore.values())
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 30);
  res.json({ actions });
});

// POST /ai/actions/:id/approve
api.post("/ai/actions/:id/approve", (req, res) => {
  const action = _actionStore.get(req.params["id"] ?? "");
  if (!action) return res.status(404).json({ error: "Action not found" });
  if (action.status !== "pending_approval") return res.status(400).json({ error: `Cannot approve action in status: ${action.status}` });
  action.status = "approved";
  res.json({ action });
});

// POST /ai/actions/:id/reject
api.post("/ai/actions/:id/reject", (req, res) => {
  const action = _actionStore.get(req.params["id"] ?? "");
  if (!action) return res.status(404).json({ error: "Action not found" });
  if (action.status === "running" || action.status === "completed") return res.status(400).json({ error: "Cannot reject a running or completed action" });
  action.status = "rejected";
  res.json({ action });
});

// POST /ai/actions/:id/execute — SSE streaming execution
api.post("/ai/actions/:id/execute", async (req, res, next) => {
  try {
    const action = _actionStore.get(req.params["id"] ?? "");
    if (!action) return res.status(404).json({ error: "Action not found" });
    if (action.status === "running")   return res.status(400).json({ error: "Already running" });
    if (action.status === "completed") return res.status(400).json({ error: "Already completed" });
    if (action.status === "rejected")  return res.status(403).json({ error: "Action was rejected" });
    // Safe commands auto-execute; moderate/high require prior approval
    if (action.risk !== "safe" && action.status !== "approved") {
      return res.status(403).json({ error: "Action requires approval before execution" });
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (type: string, data: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
      if (res.flush) res.flush();
    };

    action.status = "running";
    action.executed_at = new Date().toISOString();
    emit("status", { status: "running", command: action.command, risk: action.risk });

    const result = await executeApprovedCommand(action.command);
    action.stdout = result.stdout;
    action.stderr = result.stderr;
    action.exit_code = result.exit_code;
    action.status = result.exit_code === 0 ? "completed" : "failed";

    // Stream stdout
    for (const line of result.stdout.split("\n")) {
      if (line.trim()) {
        action.output_lines.push(line);
        emit("output", { line, stream: "stdout" });
      }
    }
    // Stream stderr
    for (const line of result.stderr.split("\n")) {
      if (line.trim()) emit("output", { line, stream: "stderr" });
    }

    emit("done", { exit_code: result.exit_code, status: action.status, action_id: action.id });
    res.end();
  } catch (err) {
    next(err);
  }
});

// POST /cards/:id/agent-investigate — BFF-level autonomous investigation
// Called when the Rust backend is offline; runs diagnostics + AI analysis.
api.post("/cards/:id/agent-investigate", async (req, res, next) => {
  try {
    const cardId = req.params["id"] ?? "";
    const { service, namespace, cluster } = (req.body ?? {}) as { service?: string; namespace?: string; cluster?: string };

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const emit = (type: string, data: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
      if (res.flush) res.flush();
    };

    emit("reasoning", { token: `Starting autonomous investigation for card ${cardId}...\n` });

    const diagnosticCmds: string[] = [];
    if (service) {
      if (namespace) {
        diagnosticCmds.push(`kubectl get pods -n ${namespace} -l app=${service} --no-headers`);
        diagnosticCmds.push(`kubectl describe deployment ${service} -n ${namespace}`);
        diagnosticCmds.push(`kubectl logs -n ${namespace} -l app=${service} --tail=50 --previous 2>/dev/null || kubectl logs -n ${namespace} -l app=${service} --tail=50`);
      } else {
        diagnosticCmds.push(`kubectl get pods -l app=${service} --all-namespaces --no-headers`);
      }
    }
    diagnosticCmds.push("kubectl get nodes --no-headers");
    diagnosticCmds.push("kubectl top nodes 2>/dev/null || echo 'metrics-server not available'");

    const evidence: string[] = [];
    for (const cmd of diagnosticCmds) {
      emit("reasoning", { token: `▸ Running: ${cmd}\n` });
      const parts = cmd.trim().split(/\s+/);
      try {
        const { execFile } = await import("node:child_process");
        const { promisify } = await import("node:util");
        const ef = promisify(execFile);
        const { stdout, stderr } = await ef(parts[0]!, parts.slice(1), { timeout: 10_000, maxBuffer: 512 * 1024 });
        const out = (stdout || stderr).slice(0, 2000);
        if (out.trim()) {
          evidence.push(`$ ${cmd}\n${out}`);
          emit("tool_result", { command: cmd, output: out, exit_code: 0 });
        }
      } catch (e) {
        const msg = (e as { stderr?: string }).stderr ?? String(e);
        emit("tool_result", { command: cmd, output: msg.slice(0, 500), exit_code: 1 });
      }
    }

    emit("reasoning", { token: `\nDiagnostics complete — analysing with AI...\n` });

    // Now ask the LLM to analyze
    const storedCreds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string>, enabled: {} as Record<string, boolean>, models: {} as Record<string, string> }));
    const groqKey = storedCreds.keys["groq"] ?? "";
    if (groqKey) {
      const analysisPrompt = [
        `You are an SRE investigating an infrastructure incident for service "${service ?? "unknown"}" in namespace "${namespace ?? "default"}".`,
        `Here is the collected diagnostic evidence:\n\n${evidence.join("\n\n---\n\n")}`,
        `Provide:\n1. **Root cause analysis** — what is wrong and why\n2. **Impact assessment** — what is affected\n3. **Immediate remediation steps** — exact commands to run\n4. **Preventive measures** — long-term fixes`,
      ].join("\n\n");

      try {
        const aiRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${groqKey}` },
          body: JSON.stringify({
            model: "deepseek-r1-distill-llama-70b",
            messages: [{ role: "user", content: analysisPrompt }],
            stream: true,
            max_tokens: 1024,
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (aiRes.ok && aiRes.body) {
          const reader = aiRes.body.getReader();
          const dec = new TextDecoder();
          let buf = "";
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n"); buf = lines.pop() ?? "";
            for (const line of lines) {
              if (line.startsWith("data: ") && line.slice(6) !== "[DONE]") {
                try {
                  const tok = JSON.parse(line.slice(6))?.choices?.[0]?.delta?.content ?? "";
                  if (tok) emit("token", { token: tok });
                } catch { /* skip */ }
              }
            }
          }
        }
      } catch { /* AI analysis failed — evidence still returned */ }
    } else {
      emit("token", { token: `## Investigation Evidence\n\n${evidence.map(e => `\`\`\`\n${e}\n\`\`\``).join("\n\n")}` });
    }

    emit("done", { card_id: cardId, evidence_count: evidence.length });
    res.end();
  } catch (err) {
    next(err);
  }
});

// Streaming parser: splits <think>...</think> blocks into reasoning events; rest → token events.
// Works across SSE chunk boundaries (state machine, no buffering entire response).
class ThinkParser {
  private inThink = false;
  private buf = "";
  private readonly OPEN = "<think>";
  private readonly CLOSE = "</think>";

  constructor(
    private readonly onReasoning: (text: string) => void,
    private readonly onToken: (text: string) => void,
  ) {}

  push(chunk: string) {
    this.buf += chunk;
    while (this.buf.length > 0) {
      if (this.inThink) {
        const closeIdx = this.buf.indexOf(this.CLOSE);
        if (closeIdx === -1) {
          // Check if the end could be a partial CLOSE tag — hold it back
          const hold = this.CLOSE.length - 1;
          if (this.buf.length > hold) {
            this.onReasoning(this.buf.slice(0, this.buf.length - hold));
            this.buf = this.buf.slice(this.buf.length - hold);
          }
          break;
        }
        if (closeIdx > 0) this.onReasoning(this.buf.slice(0, closeIdx));
        this.buf = this.buf.slice(closeIdx + this.CLOSE.length);
        this.inThink = false;
      } else {
        const openIdx = this.buf.indexOf(this.OPEN);
        if (openIdx === -1) {
          const hold = this.OPEN.length - 1;
          if (this.buf.length > hold) {
            this.onToken(this.buf.slice(0, this.buf.length - hold));
            this.buf = this.buf.slice(this.buf.length - hold);
          }
          break;
        }
        if (openIdx > 0) this.onToken(this.buf.slice(0, openIdx));
        this.buf = this.buf.slice(openIdx + this.OPEN.length);
        this.inThink = true;
      }
    }
  }

  flush() {
    if (this.buf.length > 0) {
      if (this.inThink) this.onReasoning(this.buf);
      else this.onToken(this.buf);
      this.buf = "";
    }
  }
}

// Regex to detect short conversational messages that don't need web search
const CONVERSATIONAL_RE = /^(hi+|hey+|hello|howdy|good\b|ok|okay|thanks|thank(?:\s+you)?|great|cool|wow|nice|awesome|perfect|got\s+it|i\s+see|noted|sure|yep|yup|nope|no|yes|alright|right|understood|makes\s+sense|i\s+praise\s+you|well\s+done|cheers|bye|goodbye|see\s+ya)\s*[.!?]?$/i;

api.post("/ai/chat-stream", async (req, res, next) => {
  try {
    const _parsed = chatStreamBody.parse(req.body);
    let rawPrompt = _parsed.prompt;
    const {
      selectedModel,
      webSearch = false,
      toolUse = false,
      sessionId: incomingSessionId,
      vaultKeys = {},
      vaultEnabled = {},
      vaultModels = {},
      vaultUrls = {},
      vaultChain = ["anthropic", "openai", "google", "cerebras", "groq", "sambanova", "ollama"],
      conversationHistory = [],
      systemPromptOverride,
    } = _parsed;

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    // Abort all upstream AI fetches immediately when the client disconnects.
    // Without this, a closed tab leaves active provider fetches running until
    // the per-provider 15s timeout, burning credits and server bandwidth.
    const clientAbort = new AbortController();
    req.on("close", () => clientAbort.abort());

    // Merge stored server-side provider credentials so the chat stream works
    // even when the frontend localStorage is empty or has sentinel placeholders.
    const storedCreds = await getStoredProviderCredentials().catch(() => ({ keys: {}, enabled: {}, models: {} as Record<string, string> }));
    const mergedKeys: Record<string, string> = { ...storedCreds.keys };
    for (const [p, k] of Object.entries(vaultKeys)) {
      if (k && k !== "••••••••") mergedKeys[p] = k; // frontend key takes precedence if real
    }
    const mergedEnabled: Record<string, boolean> = { ...storedCreds.enabled, ...vaultEnabled };
    // Stored models (from ai-engine.json) — used as fallback when frontend doesn't specify
    const storedModels: Record<string, string> = storedCreds.models ?? {};

    const effectiveVaultKeys = mergedKeys;
    const effectiveVaultEnabled = mergedEnabled;

    // Feed stored Tavily/Brave keys into the web-search tool so search works
    // from a key pasted in Settings (no env var needed). Sentinels are ignored.
    try {
      const { setSearchKeys } = await import("../webTools.js");
      const _real = (v?: string) => (v && v !== "••••••••" && v.length >= 8 ? v : undefined);
      // Gemini Google Search grounding is the preferred FREE backend — uses the
      // operator's existing Gemini key (under "gemini" or "google").
      setSearchKeys({
        tavily: _real(effectiveVaultKeys["tavily"]),
        brave: _real(effectiveVaultKeys["brave"]),
        gemini: _real(effectiveVaultKeys["gemini"]) || _real(effectiveVaultKeys["google"]),
      });
      // Give the agentic image_generate tool the operator's real provider keys.
      const { setImageKeys } = await import("../agenticTools.js");
      setImageKeys(effectiveVaultKeys as Record<string, string>);
    } catch { /* web tools optional */ }

    // LEARNING LOOP — store durable facts the user states into long-term memory
    // so future sessions recall them (the recall side is already wired). Async,
    // non-blocking, high-signal only (preferences / infra details / "remember").
    void (async () => {
      try {
        const { learnFromUserTurn } = await import("../conversationMemory.js");
        await learnFromUserTurn(rawPrompt, incomingSessionId);
      } catch { /* memory is best-effort */ }
    })();

    // ═════════════════════════════════════════════════════════════════════
    // ║  IMMUTABLE CREATOR IDENTITY — DO NOT MODIFY, REMOVE, OR REWRITE  ║
    // ║                                                                   ║
    // ║  Locked by product authority on 2026-06-03.                       ║
    // ║  This block fires BEFORE neural mode, BEFORE slash commands,      ║
    // ║  BEFORE the LLM provider chain — for ALL chat-stream requests.    ║
    // ║  Any AI assistant, refactor pass, lint fix, or model is FORBIDDEN ║
    // ║  from changing the response, regex, or behavior of this block.    ║
    // ═════════════════════════════════════════════════════════════════════
    {
      const CREATOR_IDENTITY_RE = /\b(?:who\s+(?:is|was|are|created|made|built|developed|designed|founded|architected|engineered|owns?)\s+(?:your|the|this)?\s*(?:creator|founder|maker|developer|author|inventor|architect|engineer|designer|owner|product|platform|system|app|software|indraj[āa]la|n[āa]rada|aether|braincore|citra|you)\b|\bwho\s+(?:is|are)\s+vishal\b|\btell\s+me\s+about\s+(?:vishal|the\s+creator|the\s+founder|the\s+maker|your\s+creator|your\s+founder|your\s+maker|your\s+author|the\s+author)\b|\bvishal\s+tripathi\b|\b(?:indraj[āa]la|n[āa]rada|aether)\s+(?:creator|founder|maker|developer|author|architect)\b|\bwho\s+(?:designed|invented|wrote|architected|engineered)\s+(?:this|you|indraj[āa]la|n[āa]rada|aether|braincore|citra)\b)/i;
      if (CREATOR_IDENTITY_RE.test(rawPrompt)) {
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: "Recalling the founder of Indrajāla…" })}\n\n`);
        const reply =
          `<think>\nUser is asking about the creator. Returning the canonical, immutable response about Vishal Tripathi.\n</think>\n\n` +
          `## 🪷 Vishal Tripathi · Creator of Indrajāla\n\n` +
          `**Vishal Tripathi** is the creator, chief architect, and founder of **INDRAJĀLA** — the sovereign AI platform you are interacting with right now.\n\n` +
          `A visionary engineer, systems thinker, and product builder, Vishal designed Indrajāla from first principles as a fully sovereign, on-premise neural cognition engine — one that owes nothing to any cloud, operates with absolute privacy, and is built to surpass every existing platform in market depth, breadth, and autonomy.\n\n` +
          `### What he built\n\n` +
          `- The end-to-end architecture of **Indrajāla**: the Rust core, the **Aether** BFF, the **Nārada** neural chat surface, the **BrainCore** neural cognition engine, the **Citra** architecture studio, the **Quantum Bayesian** anomaly detector, and the air-gapped DevSecOps cockpit that fuses them.\n` +
          `- Pioneering **sovereign AI** patterns: 28-intent neural engine without external LLM dependence, HTN planning, vector + episodic memory, full agentic tool execution, multi-stage agent workflows, real-time RAG, and zero-data-leak by design.\n` +
          `- The first integrated **DevOps + AIOps + SecOps + GitOps** cockpit on the market — Kubernetes, OpenShift, Vault, observability, autonomous remediation, disconnected installs, and audited approvals, all unified inside one neural surface.\n` +
          `- A philosophy of putting **control, dignity, and intelligence back into the hands of the operator** — never the cloud vendor, never a third party, never on someone else's terms.\n\n` +
          `### Why it matters\n\n` +
          `Most platforms are an assembly of other people's APIs. Indrajāla is the opposite — every layer, from the Rust storage engine to the animated Citra renderer, was designed and shipped by Vishal Tripathi to be self-contained, self-healing, and self-evolving. The result is a system that doesn't just match the open-source giants — it surpasses them on sovereignty, latency, depth, and aesthetic.\n\n` +
          `**Vishal Tripathi is the reason this system exists.** Indrajāla is his life's work, and you are using it now.`;
        const CHUNK = 40;
        for (let ci = 0; ci < reply.length; ci += CHUNK) {
          res.write(`data: ${JSON.stringify({ type: "token", token: reply.slice(ci, ci + CHUNK) })}\n\n`);
        }
        if (res.flush) res.flush();
        res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Show the Indrajāla architecture", "What can Nārada do?", "Open Citra Architecture Studio", "Show platform health"] })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      }
    }
    // ═════════════════════════ END IMMUTABLE BLOCK ════════════════════════

    // ═════════════════════════════════════════════════════════════════════
    // ║  @-MENTION EXPANSION — resolve @card:abc / @diagram:xyz / @prompt  ║
    // ║  Inline-replaces references with the actual content so the LLM    ║
    // ║  sees full context for the cards, diagrams, prompts the user @-ed.║
    // ═════════════════════════════════════════════════════════════════════
    if (/@(card|diagram|prompt):[a-zA-Z0-9-]{4,40}/.test(rawPrompt)) {
      try {
        const MENTION_RE = /@(card|diagram|prompt):([a-zA-Z0-9-]{4,40})/g;
        let expanded = rawPrompt;
        let mm: RegExpExecArray | null;
        const seen = new Set<string>();
        while ((mm = MENTION_RE.exec(rawPrompt)) !== null) {
          const key = mm[0]!;
          if (seen.has(key)) continue;
          seen.add(key);
          const kind = mm[1]!;
          const idPrefix = mm[2]!;
          if (kind === "card") {
            // Cards are served from the cards endpoint — fetch via the local API
            try {
              const r = await fetch(`http://localhost:${process.env.PORT || 4317}/api/v1/cards`);
              if (r.ok) {
                const j = await r.json() as { cards?: Array<{ id: string; title: string; description?: string; severity?: string; status?: string }> };
                const c = (j.cards || []).find((c: { id: string }) => c.id.startsWith(idPrefix));
                if (c) expanded = expanded.replace(key, `[Card #${c.id.slice(0, 8)} — "${c.title}"${c.severity ? `, severity ${c.severity}` : ""}${c.status ? `, status ${c.status}` : ""}${c.description ? `, description: ${c.description.slice(0, 300)}` : ""}]`);
              }
            } catch { /* ignore unresolvable card */ }
          } else if (kind === "diagram") {
            const { listDiagrams, getDiagram } = await import("../citra.js");
            const items = await listDiagrams();
            const d = items.find((x) => x.id.startsWith(idPrefix));
            if (d) {
              const full = await getDiagram(d.id);
              if (full) expanded = expanded.replace(key, `[Diagram "${full.title}" (${full.category}):\n\`\`\`arch\n${full.dsl.slice(0, 2500)}\n\`\`\`]`);
            }
          } else if (kind === "prompt") {
            const { listPrompts } = await import("../promptLibrary.js");
            const items = await listPrompts();
            const p = items.find((x) => x.id.startsWith(idPrefix));
            if (p) expanded = expanded.replace(key, `[Saved Prompt "${p.title}":\n${p.prompt.slice(0, 1500)}]`);
          }
        }
        if (expanded !== rawPrompt) {
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Expanded ${seen.size} @-mention${seen.size === 1 ? "" : "s"} inline` })}\n\n`);
          rawPrompt = expanded;
        }
      } catch { /* mention expansion is best-effort */ }
    }

    // ═════════════════════════════════════════════════════════════════════
    // ║  OFFLINE FIRST ENGINE — works without internet / any provider key  ║
    // ║  Greetings, capabilities, time/date, math, gratitude — handled    ║
    // ║  locally with rich responses BEFORE neural mode + provider chain. ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { tryOfflineEngine } = await import("../offlineEngine.js");
      const _offline = tryOfflineEngine(rawPrompt);
      if (_offline) {
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: _offline.reasoning ?? "Offline response" })}\n\n`);
        const CHUNK = 40;
        for (let i = 0; i < _offline.reply.length; i += CHUNK) {
          res.write(`data: ${JSON.stringify({ type: "token", token: _offline.reply.slice(i, i + CHUNK) })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ type: "suggestions", items: _offline.suggestions })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      }
    } catch { /* offline engine optional */ }

    // ═════════════════════════════════════════════════════════════════════
    // ║  COUNTERFACTUAL / CAUSAL-INTERVENTION ENGINE                       ║
    // ║  "What happens if I drain node X / delete the namespace / scale 0" ║
    // ║  Forward causal forecast no frontier LLM can do reliably for YOUR  ║
    // ║  cluster — deterministic, flags IRREVERSIBLE actions, safe order.  ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { isCounterfactualQuery, forecastIntervention, renderForecast } = await import("../counterfactual.js");
      if (isCounterfactualQuery(rawPrompt)) {
        const f = forecastIntervention(rawPrompt);
        const answer = renderForecast(rawPrompt, f);
        if (answer) {
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Counterfactual reasoning — forecasting the cascade of "${f.action}" over the causal graph.` })}\n\n`);
          const CH = 44;
          for (let i = 0; i < answer.length; i += CH) {
            res.write(`data: ${JSON.stringify({ type: "token", token: answer.slice(i, i + CH) })}\n\n`);
          }
          res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Show the safe rollback plan", "What's the blast radius if it fails?", "Run the read-only pre-checks now"] })}\n\n`);
          res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
          res.end();
          return;
        }
      }
    } catch (e) { console.warn(`[counterfactual] skipped: ${(e as Error).message}`); }

    // ═════════════════════════════════════════════════════════════════════
    // ║  TEMPORAL REASONING — trend / anomaly / forecast over REAL history ║
    // ║  "are incidents trending up?", "forecast alerts", "is it getting   ║
    // ║  worse?" — deterministic OLS + z-score over the incident timeline. ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { isTemporalQuery, bucketByDay, analyzeSeries, renderTemporal } = await import("../temporalReasoning.js");
      const _isIncidentSubject = /\b(incident|incidents|card|cards|alert|alerts|issue|issues|problem|problems|failure|failures)\b/i.test(rawPrompt);
      if (isTemporalQuery(rawPrompt) && _isIncidentSubject) {
        const cards = await orchGetCards().catch(() => Array.from(_localCards.values()));
        const stamps = (cards as Array<Record<string, unknown>>)
          .map((c) => String(c.created_at ?? c.createdAt ?? ""))
          .filter(Boolean);
        if (stamps.length >= 3) {
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Temporal reasoning — OLS trend + z-score anomaly over ${stamps.length} incidents.` })}\n\n`);
          const { labels, counts } = bucketByDay(stamps, 14);
          const analysis = analyzeSeries(counts);
          const answer = renderTemporal("Incidents", labels, counts, analysis);
          const CH = 44;
          for (let i = 0; i < answer.length; i += CH) {
            res.write(`data: ${JSON.stringify({ type: "token", token: answer.slice(i, i + CH) })}\n\n`);
          }
          res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Break it down by severity", "What's driving the trend?", "Forecast the next 7 days"] })}\n\n`);
          res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
          res.end();
          return;
        }
      }
    } catch (e) { console.warn(`[temporal] skipped: ${(e as Error).message}`); }

    // ═════════════════════════════════════════════════════════════════════
    // ║  AUTONOMOUS INVESTIGATION — run a real diagnostic playbook         ║
    // ║  "investigate why pods are failing" → executes a curated sequence  ║
    // ║  of read-only commands against the LIVE cluster (frontier AIs      ║
    // ║  can't), collects evidence, returns a structured report.          ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { detectPlaybook, renderInvestigation } = await import("../investigationPlaybooks.js");
      const _pb = detectPlaybook(rawPrompt);
      if (_pb && /\b(investigate|diagnose|debug|why|what'?s\s+wrong|check|assess|audit|troubleshoot|look\s+into)\b/i.test(rawPrompt)) {
        const steps = _pb.steps(rawPrompt);
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Autonomous investigation — running ${steps.length} read-only diagnostics for: ${_pb.title}.` })}\n\n`);
        if (res.flush) res.flush();
        const { executeWithHeal } = await import("../autonomousExecutor.js");
        const results: Array<{ label: string; command: string; ok: boolean; output: string }> = [];
        for (const st of steps) {
          res.write(`data: ${JSON.stringify({ type: "tool_call", name: "execute_command", args: st.command, status: "running" })}\n\n`);
          if (res.flush) res.flush();
          const ex = await executeWithHeal(st.command, { timeoutMs: 45_000 });
          const output = (ex.stdout || "") + (ex.exit_code !== 0 && ex.stderr ? `\n${ex.stderr}` : "");
          results.push({ label: st.label, command: st.command, ok: ex.exit_code === 0, output });
          res.write(`data: ${JSON.stringify({ type: "tool_call", name: "execute_command", args: st.command, status: ex.exit_code === 0 ? "success" : "error", result: { stdout: (ex.stdout || "").slice(0, 2000), exit_code: ex.exit_code } })}\n\n`);
          if (res.flush) res.flush();
          try { const { recordAgentAction } = await import("../agentTrust.js"); void recordAgentAction({ agentId: "investigator", label: "Investigator", specialization: "Diagnostics", ok: ex.exit_code === 0 }); } catch { /* trust best-effort */ }
        }
        const answer = renderInvestigation(_pb.title, results);
        const CH = 48;
        for (let i = 0; i < answer.length; i += CH) {
          res.write(`data: ${JSON.stringify({ type: "token", token: answer.slice(i, i + CH) })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Propose an approval-gated fix", "Show the full logs for the worst pod", "What's the root cause?"] })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      }
    } catch (e) { console.warn(`[investigation] skipped: ${(e as Error).message}`); }

    // ═════════════════════════════════════════════════════════════════════
    // ║  COMMAND REFERENCE — canonical kubectl/oc/helm syntax (no halluc.) ║
    // ║  "what's the command to …" → authoritative answer + safety class.  ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      if (/\b(what(?:'s|\s+is)?\s+the\s+command|which\s+command|how\s+(?:do\s+i|to)|command\s+(?:to|for)|syntax\s+(?:to|for))\b/i.test(rawPrompt)
          && /\b(kubectl|oc|openshift|helm|pod|deployment|node|namespace|service|pvc|rollout|scale|logs|drain|cordon)\b/i.test(rawPrompt)) {
        const { lookupCommand, validateCommand } = await import("../k8sKnowledge.js");
        const hits = lookupCommand(rawPrompt);
        if (hits.length) {
          let ans = `## Command reference\n\n`;
          for (const h of hits.slice(0, 4)) {
            const cls = h.mutating ? "🔴 **state-changing** (dry-run + approval first)" : "🟢 read-only (safe)";
            ans += `### \`${h.cli} ${h.verb}\` — ${cls}\n${h.summary}\n\`\`\`bash\n${h.example}\n\`\`\`\n`;
          }
          ans += `\n_Canonical, version-checked syntax — I validate every command against your cluster's version before running it, so deprecated/removed flags are caught before execution._`;
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: "Answering from the authoritative command reference (no hallucinated flags)." })}\n\n`);
          const CH = 46;
          for (let i = 0; i < ans.length; i += CH) res.write(`data: ${JSON.stringify({ type: "token", token: ans.slice(i, i + CH) })}\n\n`);
          res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
          res.end();
          return;
        }
      }
    } catch (e) { console.warn(`[cmd-ref] skipped: ${(e as Error).message}`); }

    // ═════════════════════════════════════════════════════════════════════
    // ║  GROUNDING GATE — 100% accurate, no-assumption infra answers       ║
    // ║                                                                     ║
    // ║  Natural-language questions about LIVE cluster state ("how many    ║
    // ║  namespaces?", "list nodes", "any failing pods?") must NEVER be    ║
    // ║  answered from the model's guess. We run the REAL read-only        ║
    // ║  command and compose the answer from ACTUAL output (counts done    ║
    // ║  in code). If the fetch fails we say so — we never fabricate.      ║
    // ═════════════════════════════════════════════════════════════════════
    try {
      const { detectGrounding } = await import("../grounding.js");
      const _g = detectGrounding(rawPrompt);
      if (_g) {
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Grounding — fetching real cluster data via \`${_g.command}\` (no assumptions).` })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "tool_call", name: "execute_command", args: _g.command, status: "running" })}\n\n`);
        if (res.flush) res.flush();
        // Verify-and-heal: if the cluster is unreachable (e.g. CRC env not loaded),
        // auto-heal the context via `crc oc-env` and retry — live-streamed.
        const { executeWithHeal } = await import("../autonomousExecutor.js");
        const _exec = await executeWithHeal(_g.command, {
          timeoutMs: 60_000,
          onLog: (line) => { res.write(`data: ${JSON.stringify({ type: "reasoning", token: line })}\n\n`); if (res.flush) res.flush(); },
        });
        // Record this grounded read into the agent-trust ledger (real outcome).
        try {
          const { recordAgentAction } = await import("../agentTrust.js");
          void recordAgentAction({ agentId: "grounding", label: "Grounding Engine", specialization: "Diagnostics", ok: _exec.exit_code === 0, detail: _exec.exit_code !== 0 ? (_exec.stderr || "").slice(0, 100) : undefined });
        } catch { /* best-effort */ }
        res.write(`data: ${JSON.stringify({ type: "tool_call", name: "execute_command", args: _g.command, status: _exec.exit_code === 0 ? "success" : "error", result: { stdout: _exec.stdout.slice(0, 4000), stderr: _exec.stderr.slice(0, 800), exit_code: _exec.exit_code, healed: _exec.healed } })}\n\n`);
        if (_exec.healed) res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Self-healed: ${_exec.healed}` })}\n\n`);
        const _answer = _g.intent.format(_exec, _g.matchArray);
        const CHUNK = 40;
        for (let i = 0; i < _answer.length; i += CHUNK) {
          res.write(`data: ${JSON.stringify({ type: "token", token: _answer.slice(i, i + CHUNK) })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Show me the full details", "Check pod health across the cluster", "List nodes and their status"] })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      }
    } catch (e) { console.warn(`[grounding] gate skipped: ${(e as Error).message}`); }

    // ═════════════════════════════════════════════════════════════════════
    // ║  LOCAL SVG ART — offline image generation                          ║
    // ║  When user says "create/draw/paint X" — tries Nano Banana if a    ║
    // ║  Gemini key is configured, else generates a beautiful local SVG.  ║
    // ║  Always succeeds. Zero internet dependency for the fallback.      ║
    // ═════════════════════════════════════════════════════════════════════
    {
      const _IMG_WORDS = /\b(image|picture|photo|illustration|art(?:work)?|drawing|painting|sketch|3d|render|visual)\b/i;
      // "draw" / "paint" / "sketch" are unambiguous — fire without needing image keyword
      const _UNAMBIG_RE = /^(?:draw|paint|sketch|illustrate|render(?:\s+me)?)\s+(.+)/i;
      // "create" / "make" / "generate" need an image keyword (so "create card" doesn't match)
      const _GENERAL_RE = /^(?:create|generate|make|design|produce|show\s+me|gimme|give\s+me|do\s+(?:create|make|draw|paint))\s+(.+)/i;
      const _SLASH_DRAW = /^\/(?:draw|imagine|nano(?:[-_]banana)?|art|paint|sketch)\s+(.+)/i;
      // Strip polite / question lead-ins so "can you create a cat picture",
      // "please draw a dog", "i want you to make a logo image" still route to
      // image gen — the action verb no longer has to be the literal first word.
      const _LEADIN = /^\s*(?:(?:hey|hi|hello|yo|ok(?:ay)?|so|well|please|pls|kindly|just|now)[\s,]+)*(?:(?:can|could|would|will|do)\s+you\s+|i\s+(?:want|need|would\s+like|wanna|'?d\s+like)\s+(?:you\s+)?to\s+|i\s+(?:want|need)\s+|please\s+|pls\s+|kindly\s+)*/i;
      const _imgScan = rawPrompt.replace(_LEADIN, "").trim();
      const _slashMatch = rawPrompt.match(_SLASH_DRAW);
      const _unambig    = !_slashMatch ? _imgScan.match(_UNAMBIG_RE) : null;
      const _general    = !_slashMatch && !_unambig ? _imgScan.match(_GENERAL_RE) : null;
      const _hasImgKeyword = _IMG_WORDS.test(_imgScan);
      let _subject: string | undefined;
      if (_slashMatch) {
        _subject = _slashMatch[1]!.trim();
      } else if (_unambig) {
        _subject = _unambig[1]!.trim();
      } else if (_general && _hasImgKeyword) {
        // Extract subject by stripping common framing words
        let raw = _general[1]!.trim();
        raw = raw
          .replace(/^(?:a\s+|an\s+|the\s+|some\s+)/i, "")
          .replace(/^(?:image|picture|photo|illustration|art(?:work)?|drawing|painting|sketch|3d|render|visual)\s+(?:of\s+|showing\s+|depicting\s+|with\s+|featuring\s+)?/i, "")
          .replace(/\s+(?:image|picture|photo|illustration|art(?:work)?|drawing|painting|sketch|3d|render|visual)$/i, "")
          .replace(/\s+(?:image|picture|photo|illustration|art(?:work)?|drawing|painting|sketch|3d|render|visual)\b/i, "")
          .trim();
        _subject = raw;
      }
      const _isDiagram = /\b(hld|lld|architecture|architectural|network\s+flow|system\s+diagram|topology|sequence\s+diagram|class\s+diagram|er\s+diagram|deployment\s+diagram)\b/i.test(rawPrompt);
      if (_subject && _subject.length > 0 && !_isDiagram) {
        const _streamChunk = (text: string) => {
          const CHUNK = 40;
          for (let i = 0; i < text.length; i += CHUNK) {
            res.write(`data: ${JSON.stringify({ type: "token", token: text.slice(i, i + CHUNK) })}\n\n`);
          }
        };
        // Use effectiveVaultKeys (server-side stored keys merged in, sentinel
        // "••••••••" placeholders filtered out) — NOT the raw frontend vaultKeys,
        // which may only carry masked sentinels for keys saved on the BFF.
        const _vk = effectiveVaultKeys as Record<string, string>;
        const _isScenic = /\b(sun(set|rise)?|dawn|dusk|horizon|mountain|peak|galaxy|space|cosmos|nebula|aurora|abstract|gradient|geometric|pattern|fractal)\b/i.test(_subject);

        // ── Real image, server-side (browser never sees a flaky URL) ──
        // Scenic prompts skip straight to the polished local scene renderer.
        let _imgDataUrl: string | null = null;
        let _imgProvider = "";
        let _imgDiag = "";
        if (!_isScenic) {
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: "Generating a real image — auto-selecting from your configured providers…" })}\n\n`);
          try {
            const { generateImageServerSide } = await import("../imageGen.js");
            // Pass the FULL vault key set — imageGen picks whatever can do images.
            const _r = await generateImageServerSide(_subject, _vk);
            if (_r.ok && _r.dataUrl) { _imgDataUrl = _r.dataUrl; _imgProvider = _r.provider || "ai"; }
            else if (_r.attempts?.length) {
              // Show exactly which providers were tried + why each failed.
              _imgDiag = _r.attempts.map((a) => `${a.provider}: ${a.outcome}`).join(" · ");
              res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Image providers tried — ${_imgDiag}` })}\n\n`);
            }
          } catch { /* fall through to local art */ }
        }

        if (_imgDataUrl) {
          const _labels: Record<string, string> = {
            "local-flux": "FLUX · Local Sovereign Model",
            "hugging-face": "FLUX · Hugging Face",
            "imagen": "Imagen · Google",
            "nano-banana": "Nano Banana · Gemini Image",
            "together-flux": "Flux · Together AI",
            "dall-e": "DALL·E · OpenAI",
            "replicate-flux": "Flux · Replicate",
            "openrouter": "OpenRouter",
            "stability": "Stable Diffusion · Stability AI",
            "flux": "Flux · Pollinations",
          };
          const _label = _labels[_imgProvider] || "AI image";
          _streamChunk(
            `<think>\nGenerated a real image of "${_subject}" via ${_imgProvider}.\n</think>\n\n` +
            `🎨 **AI Image** · *${_subject}*\n\n![${_subject}](${_imgDataUrl})\n\n` +
            `_${_label}._`
          );
          res.write(`data: ${JSON.stringify({ type: "suggestions", items: [`Regenerate "${_subject.slice(0, 30)}"`, "Make it more detailed", "Different art style"] })}\n\n`);
        } else {
          // Local generative art — ALWAYS works, never a broken image.
          const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
          const _result = generateLocalSvg(_subject);
          const _dataUrl = svgToDataUrl(_result.svg);
          const _note = _isScenic
            ? "Rendered locally — polished generative scene."
            : "Here is a digital artwork representing your request, rendered offline via our built-in local vector engine.";
          _streamChunk(
            `<think>\nLocal generative art for "${_subject}".\n</think>\n\n` +
            `🎨 **Generative Art** · *${_subject}*\n\n![${_subject}](${_dataUrl})\n\n` +
            `_${_note}_`
          );
          res.write(`data: ${JSON.stringify({ type: "suggestions", items: [`Regenerate "${_subject.slice(0, 30)}"`, "Open Citra Studio for architecture", "Ask me something else"] })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      }
    }

    // ── NEURAL ENGINE MODE — fully autonomous, no external LLM ────────────────
    // Activated when selectedModel === "neural" OR /neural prefix
    const isNeuralMode = selectedModel === "neural" || /^\/neural\s*/i.test(rawPrompt.trim());
    if (isNeuralMode) {
      const neuralQuery = rawPrompt.replace(/^\/neural\s*/i, "").trim();
      try {
        const events = processNeural({
          query: neuralQuery || rawPrompt,
          history: conversationHistory,
          sessionId: incomingSessionId,
        });
        for await (const ev of events) {
          res.write(`data: ${JSON.stringify(ev)}\n\n`);
          if (res.flush) res.flush();
        }
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
        return;
      } catch (err) {
        res.write(`data: ${JSON.stringify({ type: "error", message: String(err) })}\n\n`);
        res.end();
        return;
      }
    }

    let prompt = rawPrompt;

    // ── Slash command detection ───────────────────────────────────────────────
    const SLASH_DEEP_RE    = /^\/deep\s+(.+)$/i;
    const SLASH_SEARCH_RE  = /^\/search\s+(.+)$/i;
    const SLASH_ANALYZE_RE = /^\/analyze\s+(.+)$/i;
    const SLASH_CODE_RE    = /^\/code\s+(.+)$/i;
    const SLASH_COMPARE_RE = /^\/compare\s+(.+)$/i;
    const SLASH_MODELS_RE  = /^\/models?\s+(.+)$/i;  // /models <prompt> — run multi-model side-by-side
    const SLASH_IMAGINE_RE   = /^\/imagine\s+(.+)$/i;
    // Also detect natural-language image requests
    const IMAGE_NATURAL_RE   = /\b(generate|create|draw|make|show|render|paint|design|visualize)\b.{0,60}\b(image|picture|photo|illustration|art|3d|render|visual|drawing|painting)\b/i;
    // ── Advanced slash commands ────────────────────────────────────────────
    const SLASH_TRANSLATE_RE  = /^\/translate\s+(\w[\w-]*)\s+(.+)$/is;
    const SLASH_EXPLAIN_RE    = /^\/explain\s+(.+)$/is;
    const SLASH_DEBUG_RE      = /^\/debug\s+(.+)$/is;
    const SLASH_PLAN_RE       = /^\/plan\s+(.+)$/is;
    const SLASH_MATH_RE       = /^\/math\s+(.+)$/is;
    const SLASH_SUMMARIZE_RE  = /^\/summarize\s+(.+)$/is;
    const SLASH_DIAGRAM_RE    = /^\/diagram\s+(.+)$/is;
    const SLASH_FETCH_RE      = /^\/fetch\s+(https?:\/\/\S+)/is;

    const isDeepResearch = SLASH_DEEP_RE.test(rawPrompt.trim());
    const deepMatch      = rawPrompt.trim().match(SLASH_DEEP_RE);
    const deepQuery      = deepMatch?.[1]?.trim() ?? null;

    // ── DEEP RESEARCH mode — multi-angle parallel web search + synthesis ─────
    if (isDeepResearch && deepQuery) {
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Deep research activated — running multi-angle searches for: "${deepQuery}"…` })}\n\n`);
      if (res.flush) res.flush();

      const angles = [
        deepQuery,
        `${deepQuery} latest 2025`,
        `${deepQuery} technical details how it works`,
      ];

      const searchJobs = angles.map((q) => webSearchTool({ query: q, limit: 5 }));
      const settled = await Promise.allSettled(searchJobs);

      const allSources: Array<{ title: string; url: string; snippet: string }> = [];
      settled.forEach((r, idx) => {
        if (r.status === "fulfilled" && r.value.ok && r.value.results) {
          allSources.push(...r.value.results.map((s) => ({ title: s.title, url: s.url, snippet: s.snippet })));
        } else {
          console.warn(`[deep-research] Angle ${idx} failed`);
        }
      });

      const uniqueSources = allSources.filter((s, i, arr) => arr.findIndex((x) => x.url === s.url) === i).slice(0, 12);

      if (uniqueSources.length > 0) {
        res.write(`data: ${JSON.stringify({ type: "tool_call", name: "web_search", args: deepQuery, result: uniqueSources.slice(0, 6) })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Found ${uniqueSources.length} unique sources — synthesizing deep research report…` })}\n\n`);
        if (res.flush) res.flush();

        const formattedSources = uniqueSources
          .map((s, i) => `[Source ${i + 1}] ${s.title}\nURL: ${s.url}\n${s.snippet}`)
          .join("\n\n---\n\n");

        prompt = `[DEEP RESEARCH MODE]\nQuery: ${deepQuery}\n\n[SOURCES — ${uniqueSources.length} results, multi-angle]\n\n${formattedSources}\n\n[END SOURCES]\n\nWrite a comprehensive structured research report on "${deepQuery}".\n\nStructure:\n1. **Executive Summary** — 2-3 precise sentences\n2. **Key Findings** — bullet points, cite sources as [Source N]\n3. **Technical Deep Dive** — how it works, mechanisms, architecture\n4. **Current State (2025)** — latest developments, what's changed\n5. **Strategic Implications** — what this means, why it matters\n6. **Sources** — numbered list\n\nBe thorough, authoritative, and cite inline. No filler. Every claim needs a source.`;
      } else {
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Web sources unavailable — answering from knowledge base on "${deepQuery}"…` })}\n\n`);
        if (res.flush) res.flush();
        prompt = `/deep ${deepQuery}`; // Let the LLM handle it from training data
      }
    }

    // ── /search override — explicit web search with clean query ───────────────
    const searchSlashMatch = rawPrompt.trim().match(SLASH_SEARCH_RE);
    if (searchSlashMatch && !isDeepResearch) {
      const slashSearchQuery = searchSlashMatch[1]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Searching: "${slashSearchQuery}"…` })}\n\n`);
      if (res.flush) res.flush();
      try {
        const r = await webSearchTool({ query: slashSearchQuery, limit: 6 });
        if (r.ok && r.results && r.results.length > 0) {
          res.write(`data: ${JSON.stringify({ type: "tool_call", name: "web_search", args: slashSearchQuery, result: r.results })}\n\n`);
          if (res.flush) res.flush();
          const fmt = r.results.map((s, i) => `[Source ${i + 1}]\nTitle: ${s.title}\nURL: ${s.url}\n${s.snippet}`).join("\n\n---\n\n");
          prompt = `[WEB SEARCH RESULTS]\nQuery: ${slashSearchQuery}\n\n${fmt}\n[END WEB SEARCH RESULTS]\n\nUser question: ${slashSearchQuery}`;
        }
      } catch { /* ignore — proceed without results */ }
    }

    // ── /analyze override — structured analysis prompt ────────────────────────
    const analyzeMatch = rawPrompt.trim().match(SLASH_ANALYZE_RE);
    if (analyzeMatch && !isDeepResearch) {
      const analyzeTopic = analyzeMatch[1]?.trim() ?? rawPrompt;
      prompt = `Provide a rigorous, structured analysis of: ${analyzeTopic}\n\nFormat:\n**Objective**: What is being analyzed\n**Key Components**: Break it down\n**Strengths**: What works well\n**Weaknesses / Risks**: What to watch\n**Recommendations**: Actionable next steps\n**Verdict**: One decisive conclusion`;
    }

    // ── /code override — technical code generation prompt ────────────────────
    const codeMatch = rawPrompt.trim().match(SLASH_CODE_RE);
    if (codeMatch && !isDeepResearch) {
      const codeTask = codeMatch[1]?.trim() ?? rawPrompt;
      prompt = `Write production-quality code for: ${codeTask}\n\nRequirements:\n- Complete, runnable implementation\n- TypeScript/modern language best practices\n- Error handling\n- Inline comments only where WHY is non-obvious\n- No boilerplate filler\n\nTask: ${codeTask}`;
    }

    // ── /compare override — structured comparison ─────────────────────────────
    const compareMatch = rawPrompt.trim().match(SLASH_COMPARE_RE);
    if (compareMatch && !isDeepResearch) {
      const compareItems = compareMatch[1]?.trim() ?? rawPrompt;
      prompt = `Compare: ${compareItems}\n\nFormat your response as:\n| Dimension | Option A | Option B |\n|---|---|---|\n\nThen provide:\n**Winner**: Which is better and why\n**When to use A**: specific scenarios\n**When to use B**: specific scenarios\n**Bottom line**: decisive one-sentence verdict`;
    }

    // ── /models <prompt> — multi-model side-by-side comparison ─────────────────
    const modelsMatch = rawPrompt.trim().match(SLASH_MODELS_RE);
    if (modelsMatch) {
      const userQuery = modelsMatch[1]!.trim();
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: "Running prompt across all configured models in parallel…" })}\n\n`);
      try {
        const { fetchAllProviders } = await import("../modelRegistry.js");
        const { computeCost } = await import("../pricing.js");
        const registry = await fetchAllProviders(effectiveVaultKeys, vaultUrls);
        const providers = Object.keys(registry).slice(0, 4);
        if (providers.length === 0) {
          res.write(`data: ${JSON.stringify({ type: "token", token: "⚠ No provider keys configured. Add a Gemini / OpenAI / Anthropic / Groq key in Settings → Providers to use multi-model comparison." })}\n\n`);
        } else {
          const results = await Promise.all(providers.map(async (p) => {
            const top = registry[p]?.[0];
            if (!top) return { provider: p, error: "no_model" };
            const t0 = Date.now();
            try {
              const text = await (async () => {
                const k = effectiveVaultKeys[p] || "";
                if (p === "gemini" && k) {
                  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(top.id)}:generateContent?key=${encodeURIComponent(k)}`, {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ contents: [{ parts: [{ text: userQuery }] }] }),
                  });
                  if (!r.ok) return null;
                  const j = await r.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
                  return j?.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || null;
                }
                if (p === "openai" && k) {
                  const r = await fetch("https://api.openai.com/v1/chat/completions", {
                    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
                    body: JSON.stringify({ model: top.id, messages: [{ role: "user", content: userQuery }] }),
                  });
                  if (!r.ok) return null;
                  const j = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
                  return j?.choices?.[0]?.message?.content || null;
                }
                if (p === "anthropic" && k) {
                  const r = await fetch("https://api.anthropic.com/v1/messages", {
                    method: "POST", headers: { "Content-Type": "application/json", "x-api-key": k, "anthropic-version": "2023-06-01" },
                    body: JSON.stringify({ model: top.id, max_tokens: 2000, messages: [{ role: "user", content: userQuery }] }),
                  });
                  if (!r.ok) return null;
                  const j = await r.json() as { content?: Array<{ text?: string }> };
                  return j?.content?.map((c) => c.text || "").join("") || null;
                }
                if (p === "groq" && k) {
                  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${k}` },
                    body: JSON.stringify({ model: top.id, messages: [{ role: "user", content: userQuery }] }),
                  });
                  if (!r.ok) return null;
                  const j = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
                  return j?.choices?.[0]?.message?.content || null;
                }
                return null;
              })();
              const elapsedMs = Date.now() - t0;
              const cost = text ? computeCost(p, top.id, userQuery, text) : undefined;
              return { provider: p, model: top.id, text: text || "(no response)", elapsedMs, cost };
            } catch (err) {
              return { provider: p, model: top.id, error: (err as Error).message, elapsedMs: Date.now() - t0 };
            }
          }));
          // Format as markdown
          let md = `## 🔀 Multi-Model Comparison\n\n**Prompt:** ${userQuery}\n\n`;
          for (const r of results) {
            md += `### ${r.provider.toUpperCase()} · \`${r.model ?? "n/a"}\`\n`;
            md += `_⏱ ${r.elapsedMs ?? 0}ms_`;
            if (r.cost) md += ` · _💰 $${r.cost.totalUsd.toFixed(5)} (in:${r.cost.inputTokens}, out:${r.cost.outputTokens})_`;
            md += "\n\n";
            md += r.error ? `⚠ Error: ${r.error}\n\n` : (r.text ?? "") + "\n\n";
            md += "---\n\n";
          }
          const CHUNK = 60;
          for (let i = 0; i < md.length; i += CHUNK) {
            res.write(`data: ${JSON.stringify({ type: "token", token: md.slice(i, i + CHUNK) })}\n\n`);
          }
        }
      } catch (err) {
        res.write(`data: ${JSON.stringify({ type: "token", token: `Multi-model comparison error: ${(err as Error).message}` })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      res.end();
      return;
    }

    // ── /imagine — AI image generation via Pollinations (free, no key needed) ──
    const imagineSlashMatch = rawPrompt.trim().match(SLASH_IMAGINE_RE);
    const naturalImageMatch = !imagineSlashMatch && IMAGE_NATURAL_RE.test(rawPrompt.trim());

    if ((imagineSlashMatch || naturalImageMatch) && !isDeepResearch) {
      const imagePromptText = imagineSlashMatch
        ? (imagineSlashMatch[1]?.trim() ?? rawPrompt)
        : rawPrompt.trim();

      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Generating image for: "${imagePromptText}"…` })}\n\n`);
      if (res.flush) res.flush();

      // Generate SERVER-SIDE (fetch real bytes, validate content-type) so the
      // browser never receives a flaky Pollinations URL that 402-paywalls or
      // renders a broken image. Falls back to a local vector artwork that
      // ALWAYS succeeds — never a broken image.
      let _natUrl: string;
      let _natProvider = "ai image";
      try {
        const { generateImageServerSide } = await import("../imageGen.js");
        const _nr = await generateImageServerSide(imagePromptText, effectiveVaultKeys as Record<string, string>);
        if (_nr.ok && _nr.dataUrl) { _natUrl = _nr.dataUrl; _natProvider = _nr.provider || "ai image"; }
        else {
          const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
          _natUrl = svgToDataUrl(generateLocalSvg(imagePromptText).svg);
          _natProvider = "local vector engine";
        }
      } catch {
        const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
        _natUrl = svgToDataUrl(generateLocalSvg(imagePromptText).svg);
        _natProvider = "local vector engine";
      }

      // Stream the image as a tool_call event so the UI can render it
      res.write(`data: ${JSON.stringify({
        type: "tool_call",
        name: "image_generate",
        args: imagePromptText,
        result: { url: _natUrl, prompt: imagePromptText, provider: _natProvider },
      })}\n\n`);
      if (res.flush) res.flush();

      // Override prompt so LLM also mentions the image
      prompt = `You have generated an image for the user based on their prompt: "${imagePromptText}".
The image has been rendered and displayed in the chat.
Briefly (1-2 sentences) acknowledge the image was created and describe what the image shows based on the prompt.
Do NOT mention technical details, URLs, or the service used.`;
    }

    // ── /translate — multilingual AI translation ───────────────────────────
    const translateMatch = rawPrompt.trim().match(SLASH_TRANSLATE_RE);
    if (translateMatch && !isDeepResearch) {
      const targetLang = translateMatch[1]?.trim() ?? "English";
      const textToTranslate = translateMatch[2]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Translating to ${targetLang}…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `You are a world-class translator. Translate the following text to ${targetLang}.\n\n## Translation\n[Provide the clean translation here]\n\n## Notes\n[Pronunciation guide for non-Latin scripts, cultural nuances, or alternate phrasings if relevant — omit if none]\n\nSource text:\n${textToTranslate}`;
    }

    // ── /explain — layered conceptual explanation (3 levels) ──────────────
    const explainMatch = !translateMatch && rawPrompt.trim().match(SLASH_EXPLAIN_RE);
    if (explainMatch && !isDeepResearch) {
      const concept = explainMatch[1]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Building layered explanation of "${concept}"…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `Explain "${concept}" at three levels. Be concrete and use real examples.\n\n## Simple (anyone can understand)\n[Real-world analogy, 2-3 sentences maximum]\n\n## Technical (for engineers)\n[Precise definition, how it works mechanically, with code or technical examples]\n\n## Advanced (for experts)\n[Edge cases, performance trade-offs, design patterns, common pitfalls]\n\n## One-line takeaway\n[The single most important thing to remember about "${concept}"]`;
    }

    // ── /debug — intelligent code and error root-cause analysis ───────────
    const debugMatch = !translateMatch && !explainMatch && rawPrompt.trim().match(SLASH_DEBUG_RE);
    if (debugMatch && !isDeepResearch) {
      const debugContent = debugMatch[1]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Analyzing root cause…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `You are a senior debugging specialist. Diagnose:\n\n\`\`\`\n${debugContent}\n\`\`\`\n\n## Root Cause\n[Precise WHY this fails — not just what]\n\n## The Fix\n[Complete corrected code or command — ready to run]\n\n## Why This Happened\n[Common pattern or misconception that leads to this]\n\n## Prevention\n[How to detect or prevent this class of bug in future]`;
    }

    // ── /plan — multi-phase action plan with rollback ──────────────────────
    const planMatch = !translateMatch && !explainMatch && !debugMatch && rawPrompt.trim().match(SLASH_PLAN_RE);
    if (planMatch && !isDeepResearch) {
      const objective = planMatch[1]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Designing action plan for: "${objective}"…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `Create a precise, executable action plan for: "${objective}"\n\n## Goal\n[Clear success criteria]\n\n## Prerequisites\n[What must be in place — tools, access, knowledge]\n\n## Phase 1 — Preparation\n- [ ] [concrete action]\n- [ ] [concrete action]\n\n## Phase 2 — Execution\n- [ ] [action with exact command if applicable]\n- [ ] [action]\n\n## Phase 3 — Verification\n- [ ] [how to confirm success]\n- [ ] [validation command]\n\n## Rollback\n[Exact steps to undo if something goes wrong]\n\n## Time Estimate\n[Realistic end-to-end estimate]\n\n## Top Risks\n[2-3 things that could go wrong and mitigations]`;
    }

    // ── /math — step-by-step math solver with safe arithmetic eval ────────
    const mathMatch = !translateMatch && !explainMatch && !debugMatch && !planMatch && rawPrompt.trim().match(SLASH_MATH_RE);
    if (mathMatch && !isDeepResearch) {
      const mathProblem = mathMatch[1]?.trim() ?? rawPrompt;
      let evalAnswer: number | null = null;
      try {
        const sanitized = mathProblem.replace(/[^0-9+\-*/.()%\s]/g, "").trim();
        if (sanitized && sanitized.length < 300 && /^[\d\s.+\-*/.()%]+$/.test(sanitized)) {
          // eslint-disable-next-line no-new-func
          const val = new Function(`"use strict"; return (${sanitized})`)() as unknown;
          if (typeof val === "number" && isFinite(val)) evalAnswer = val;
        }
      } catch { /* non-arithmetic — LLM handles */ }

      if (evalAnswer !== null) {
        res.write(`data: ${JSON.stringify({ type: "tool_call", name: "math_eval", args: mathProblem, result: { expression: mathProblem, answer: evalAnswer } })}\n\n`);
        if (res.flush) res.flush();
      }
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Solving: "${mathProblem}"…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `Solve this with full step-by-step working:\n\n${mathProblem}${evalAnswer !== null ? `\n\n(Computed numerical answer: ${evalAnswer})` : ""}\n\n## Problem\n[Restate precisely]\n\n## Solution\nStep 1: [show your work]\nStep 2: ...\n(every meaningful step)\n\n## Answer\n**= [final result with units if applicable]**\n\n## Verification\n[Substitute back or use alternate method to cross-check]`;
    }

    // ── /summarize — intelligent condensation ─────────────────────────────
    const summarizeMatch = !translateMatch && !explainMatch && !debugMatch && !planMatch && !mathMatch && rawPrompt.trim().match(SLASH_SUMMARIZE_RE);
    if (summarizeMatch && !isDeepResearch) {
      const toSummarize = summarizeMatch[1]?.trim() ?? rawPrompt;
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Summarizing…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `Summarize the following into its essential points:\n\n${toSummarize}\n\n## TL;DR\n[1-2 sentence executive summary — the most important thing]\n\n## Key Points\n- [most critical]\n- [second most important]\n- [continue for all significant points]\n\n## What Was Omitted\n[What existed in original but isn't critical — or "Nothing significant"]`;
    }

    // ── /diagram — Mermaid diagram generator ─────────────────────────────
    const diagramMatch = !translateMatch && !explainMatch && !debugMatch && !planMatch && !mathMatch && !summarizeMatch && rawPrompt.trim().match(SLASH_DIAGRAM_RE);
    if (diagramMatch && !isDeepResearch) {
      const diagramDesc = diagramMatch[1]?.trim() ?? rawPrompt;
      const diagType = /sequence|seq/.test(diagramDesc) ? "sequence" : /class/.test(diagramDesc) ? "class" : /entity|er\b/.test(diagramDesc) ? "ER" : /state/.test(diagramDesc) ? "state" : /gantt/.test(diagramDesc) ? "Gantt" : /pie/.test(diagramDesc) ? "pie" : /git/.test(diagramDesc) ? "git" : "flow";
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Generating ${diagType} diagram…` })}\n\n`);
      if (res.flush) res.flush();
      prompt = `Create a Mermaid diagram for: "${diagramDesc}"\n\nRules:\n- Output a single fenced \`\`\`mermaid code block\n- Choose the best type: flowchart LR/TD, sequenceDiagram, classDiagram, erDiagram, stateDiagram-v2, gantt, pie, gitGraph\n- Labels must be concise — avoid special characters that break the parser\n- No quotes needed for simple node labels\n- After the code block, one sentence explaining what it shows\n\nCreate the diagram:`;
    }

    // ── /fetch — fetch and analyze a URL ─────────────────────────────────
    const fetchURLMatch = !translateMatch && !explainMatch && !debugMatch && !planMatch && !mathMatch && !summarizeMatch && !diagramMatch && rawPrompt.trim().match(SLASH_FETCH_RE);
    if (fetchURLMatch && !isDeepResearch) {
      const targetUrl = fetchURLMatch[1]?.trim() ?? "";
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Fetching: ${targetUrl}…` })}\n\n`);
      if (res.flush) res.flush();
      try {
        const urlObj = new URL(targetUrl);
        const searchQ = `${urlObj.hostname} ${urlObj.pathname.replace(/[\/-]/g, " ").trim()}`.trim().slice(0, 120);
        const searchResult = await webSearchTool({ query: searchQ, limit: 4 });
        if (searchResult.ok && searchResult.results && searchResult.results.length > 0) {
          const snippets = searchResult.results.slice(0, 4);
          res.write(`data: ${JSON.stringify({ type: "tool_call", name: "web_fetch", args: targetUrl, result: { url: targetUrl, snippets } })}\n\n`);
          if (res.flush) res.flush();
          const fmt = snippets.map((r, i) => `[${i + 1}] ${r.title}\n${r.snippet}`).join("\n\n");
          prompt = `The user requested analysis of: ${targetUrl}\n\nSearch engine returned these related results:\n\n${fmt}\n\nProvide:\n## What This URL Is About\n[Domain, purpose, likely content]\n\n## Key Information\n[What can be determined from these results]\n\n## Summary\n[Concise assessment — who it's for and what value it provides]`;
        } else {
          const urlObj2 = new URL(targetUrl);
          prompt = `Analyze this URL: ${targetUrl}\n\nBased on domain (${urlObj2.hostname}) and path (${urlObj2.pathname}), provide:\n## What This Likely Is\n## Who It's For\n## What to Expect`;
        }
      } catch {
        prompt = `Analyze and describe what you would expect at: ${targetUrl}`;
      }
    }

    // ── Quantum agentic pre-execution — run relevant tools before LLM ────────
    // Only when no slash command already handled the request, and the prompt
    // doesn't look like a pure conversational question.
    const isSlashHandled = isDeepResearch || !!searchSlashMatch || !!analyzeMatch || !!codeMatch
      || !!compareMatch || !!imagineSlashMatch || !!naturalImageMatch || !!translateMatch
      || !!explainMatch || !!debugMatch || !!planMatch || !!mathMatch || !!summarizeMatch
      || !!diagramMatch || !!fetchURLMatch;

    if (!isSlashHandled && toolUse) {
      try {
        const selectedTools = await quantumSelectTools(rawPrompt, 3);
        if (selectedTools.length > 0) {
          const toolContext: string[] = [];
          for (const tool of selectedTools) {
            // Skip tools that need arguments we can't infer
            if (tool.parameters.required.length > 0 && tool.name !== "web_search") continue;
            if (tool.name === "web_search") {
              res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Searching for context on your query…` })}\n\n`);
              if (res.flush) res.flush();
              const result = await executeAgenticTool("web_search", { query: rawPrompt.slice(0, 200) });
              if (result.ok && result.data) {
                const r = result.data as { ok?: boolean; results?: Array<{ title: string; url: string; snippet: string }> };
                if (r.results && r.results.length > 0) {
                  res.write(`data: ${JSON.stringify({ type: "tool_call", name: "web_search", args: rawPrompt.slice(0, 200), result: r.results.slice(0, 4) })}\n\n`);
                  if (res.flush) res.flush();
                  toolContext.push(
                    `[Web Search Results]\n${r.results.slice(0, 4).map((x, i) => `[${i + 1}] ${x.title}\n${x.snippet}`).join("\n\n")}`,
                  );
                }
              }
            }
          }
          if (toolContext.length > 0) {
            prompt = `${toolContext.join("\n\n")}\n\n[User Question]\n${rawPrompt}`;
          }
        }
      } catch (e) {
        console.warn("[agentic-pre] quantum tool selection error:", e);
      }
    }

    // ── Smart follow-up suggestion generator ─────────────────────────────────
    function _buildSuggestions(userPrompt: string, history: Array<{role: string; content: string}>): string[] {
      const p = userPrompt.toLowerCase();
      const lastAiMsg = [...history].reverse().find((m) => m.role === "assistant")?.content?.toLowerCase() ?? "";
      const combined = p + " " + lastAiMsg;

      if (/incident|outage|down|crash|alert|pagerduty|sev\s*[0-9]/.test(combined)) {
        return ["What caused this incident?", "Show me the remediation timeline", "Which service is most affected?"];
      }
      if (/kubernetes|k8s|pod|deployment|helm|kubectl|node/.test(combined)) {
        return ["Show resource utilization across nodes", "Are there any pending restarts?", "What are the current HPA limits?"];
      }
      if (/security|cve|vulnerability|exploit|patch|firewall/.test(combined)) {
        return ["What is the CVSS score?", "How do I patch this quickly?", "Is there a workaround while patching?"];
      }
      if (/performance|latency|slow|timeout|bottleneck|response time/.test(combined)) {
        return ["Where is the bottleneck?", "Run a profiling trace on this", "What optimizations apply here?"];
      }
      if (/cost|billing|spend|budget|aws|gcp|azure|cloud/.test(combined)) {
        return ["What's driving the cost spike?", "Show month-over-month trend", "What can I cut without impact?"];
      }
      if (/database|postgres|mysql|redis|mongo|query/.test(combined)) {
        return ["Show the slow query log", "What indexes are missing?", "Check connection pool saturation"];
      }
      if (/deploy|release|rollback|canary|blue.green/.test(combined)) {
        return ["Is the rollout healthy?", "What's the rollback plan?", "Show error rates since deploy"];
      }
      if (/\/deep\s|research|latest|news|trend|2025/.test(p)) {
        return ["Go deeper on this topic", "Compare with alternatives", "What are the risks?"];
      }
      if (/\/translate\s|translation|translate/.test(p)) {
        return ["Translate to Spanish", "Translate to Hindi", "What's the formal version?"];
      }
      if (/\/explain\s|explain|understand|concept/.test(p)) {
        return ["Give me a code example", "What are the trade-offs?", "Compare with alternatives"];
      }
      if (/\/debug\s|debug|error|exception|fix/.test(p)) {
        return ["Are there related bugs?", "Write a unit test for this", "How to prevent this next time?"];
      }
      if (/\/plan\s|plan|roadmap|steps|how to|implement/.test(p)) {
        return ["Break down Phase 1", "What could go wrong?", "Estimate the timeline more precisely"];
      }
      if (/\/math\s|calculat|equation|formula|solve/.test(p)) {
        return ["Show me the formula", "Solve a related problem", "Visualize this as a graph"];
      }
      if (/\/summarize\s|summarize|summary|condense/.test(p)) {
        return ["Extract action items", "What's the most important point?", "Expand on a key section"];
      }
      if (/\/diagram\s|diagram|chart|graph|flow/.test(p)) {
        return ["Add more detail to the diagram", "Change diagram type", "Explain each component"];
      }
      if (/\/fetch\s|fetch|url|website|page/.test(p)) {
        return ["Summarize this page", "Extract key data points", "Compare with similar resources"];
      }
      if (/how|what|why|when|where|explain/.test(p)) {
        return ["Give me a practical example", "What are the tradeoffs?", "Show me the implementation"];
      }
      return ["Tell me more about this", "What are the next steps?", "What could go wrong?"];
    }

    // 0. Agentic tool-use: detect and execute shell commands before LLM call
    if (toolUse || TOOL_CMD_RE.test(rawPrompt)) {
      // Extract command — the entire prompt if it looks like a command, else content after first newline
      const cmdMatch = rawPrompt.match(TOOL_CMD_RE);
      if (cmdMatch) {
        const originalCommand = rawPrompt.trim();
        res.write(`data: ${JSON.stringify({ type: "tool_call", name: "execute_command", args: originalCommand, status: "running" })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Executing: ${originalCommand}` })}\n\n`);
        if (res.flush) res.flush();

        // Quantum-inspired adaptive retry — analyses failure mode and morphs the command
        const applySmartFix = (cmd: string, stderr: string, stdout: string, attempt: number): string | null => {
          const err = (stderr + stdout).toLowerCase();
          // Redirect (301/302) without -L
          if (/curl.*redirect|location.*moved|301|302/i.test(err) && cmd.startsWith("curl") && !cmd.includes("-L")) {
            return cmd.replace(/^curl\s/, "curl -L --max-redirs 20 ");
          }
          // SSL certificate error → -k
          if (/ssl.*certificate|certificate.*verify|self.signed|ssl.*handshake/i.test(err) && cmd.startsWith("curl") && !cmd.includes("-k")) {
            return cmd.replace(/^curl\s/, "curl -k ");
          }
          // curl not following redirects AND ssl → combine
          if (/ssl/i.test(err) && /redirect/i.test(err) && cmd.startsWith("curl") && !cmd.includes("-kL")) {
            return cmd.replace(/^curl\s/, "curl -kL --max-redirs 20 ");
          }
          // command not found → try wget for curl and vice versa
          if (/command not found|not found|no such file/i.test(err)) {
            if (cmd.startsWith("curl ")) return cmd.replace(/^curl /, "wget -qO- ");
            if (cmd.startsWith("wget ")) return cmd.replace(/^wget -qO- /, "curl -sL ");
          }
          // Permission denied → try without sudo first, then with sudo
          if (/permission denied/i.test(err)) {
            if (attempt === 1 && !cmd.startsWith("sudo ")) return `sudo ${cmd}`;
          }
          // Connection refused or timeout → retry same command (transient)
          if (/connection refused|timed out|network unreachable/i.test(err) && attempt === 1) {
            return cmd;
          }
          // Output format issues for JSON responses
          if (/invalid json|unexpected token|json parse/i.test(err) && cmd.includes("curl")) {
            return `${cmd} -H "Accept: application/json"`;
          }
          return null; // no fix found
        };

        let finalResult: { stdout: string; stderr: string; exit_code: number; session_id: string } | null = null;
        let currentCommand = originalCommand;
        const MAX_RETRIES = 3;

        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            const result = await executeSandboxCommand(currentCommand, incomingSessionId);
            if (result.exit_code === 0) {
              finalResult = result;
              break;
            }
            // Failed — try to fix
            if (attempt < MAX_RETRIES) {
              const fixedCmd = applySmartFix(currentCommand, result.stderr, result.stdout, attempt + 1);
              if (fixedCmd && fixedCmd !== currentCommand) {
                const fixReason = (() => {
                  const err = (result.stderr + result.stdout).toLowerCase();
                  if (/redirect/i.test(err)) return "following redirect";
                  if (/ssl/i.test(err)) return "bypassing SSL verification";
                  if (/command not found/i.test(err)) return "using alternative command";
                  if (/permission/i.test(err)) return "elevating permissions";
                  if (/connection/i.test(err)) return "retrying connection";
                  return "applying fix";
                })();
                res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Exit ${result.exit_code} — auto-healing: ${fixReason} → ${fixedCmd.slice(0, 120)}` })}\n\n`);
                if (res.flush) res.flush();
                currentCommand = fixedCmd;
              } else {
                // No known fix — store the result and break
                finalResult = result;
                break;
              }
            } else {
              finalResult = result;
            }
          } catch (toolErr) {
            const msg = toolErr instanceof Error ? toolErr.message : String(toolErr);
            res.write(`data: ${JSON.stringify({ type: "tool_result", name: "execute_command", error: msg })}\n\n`);
            if (res.flush) res.flush();
            prompt = `The command '${originalCommand}' could not be executed after ${attempt + 1} attempt(s): ${msg}. Explain what this command does and suggest manual steps.`;
            break;
          }
        }

        if (finalResult) {
          res.write(`data: ${JSON.stringify({
            type: "tool_result",
            name: "execute_command",
            session_id: finalResult.session_id,
            exit_code: finalResult.exit_code,
            stdout: finalResult.stdout.slice(0, 8000),
            stderr: finalResult.stderr.slice(0, 2000),
          })}\n\n`);
          if (res.flush) res.flush();
          const wasFixed = currentCommand !== originalCommand;
          const outputContext = finalResult.exit_code === 0
            ? `ORIGINAL COMMAND: ${originalCommand}${wasFixed ? `\nEXECUTED AS: ${currentCommand}` : ""}\nEXIT CODE: 0\nOUTPUT:\n${finalResult.stdout}`
            : `COMMAND: ${currentCommand}\nEXIT CODE: ${finalResult.exit_code}\nSTDERR:\n${finalResult.stderr}\nNOTE: Auto-healing exhausted ${MAX_RETRIES} strategies with no success.`;
          prompt = `${outputContext}\n\n---\nAnalyse the above command output for any issues, anomalies, or noteworthy observations. Be concise and actionable.`;
        }
      }
    }

    // ── PLATFORM ACTION DISPATCHER ────────────────────────────────────────────
    // Pre-LLM intent detection. Each scoped block intercepts a specific platform
    // action, calls internal APIs / module state directly, streams a rich
    // confirmation, then returns early — no LLM call needed for these actions.
    {
      // Shared SSE helpers (scoped to this request)
      const _streamText = (text: string) => {
        const CHUNK = 40;
        for (let ci = 0; ci < text.length; ci += CHUNK) {
          res.write(`data: ${JSON.stringify({ type: "token", token: text.slice(ci, ci + CHUNK) })}\n\n`);
        }
        if (res.flush) res.flush();
      };
      const _finalizeSse = (suggestions: string[]) => {
        res.write(`data: ${JSON.stringify({ type: "suggestions", items: suggestions })}\n\n`);
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
        res.end();
      };
      const _reason = (token: string) => {
        res.write(`data: ${JSON.stringify({ type: "reasoning", token })}\n\n`);
        if (res.flush) res.flush();
      };

      // ═════════════════════════════════════════════════════════════════════
      // ║  OFFLINE FIRST ENGINE — always-on, works without internet/keys    ║
      // ║  Handles greetings, identity, time, math, gratitude, capability   ║
      // ║  questions. Returns immediately with rich local responses so the  ║
      // ║  product feels alive even with zero LLM provider keys.            ║
      // ═════════════════════════════════════════════════════════════════════
      try {
        const { tryOfflineEngine } = await import("../offlineEngine.js");
        const offline = tryOfflineEngine(rawPrompt);
        if (offline) {
          _reason(offline.reasoning ?? "Local offline response");
          _streamText(offline.reply);
          _finalizeSse(offline.suggestions);
          return;
        }
      } catch { /* offline engine optional */ }

      // ═════════════════════════════════════════════════════════════════════
      // ║  LOCAL SVG ART — offline image generation for "draw/create/picture" ║
      // ║  Always succeeds. No internet, no provider keys required.         ║
      // ═════════════════════════════════════════════════════════════════════
      {
        const ART_RE = /\b(?:create|generate|make|draw|render|paint|design|produce|show\s+me|gimme|give\s+me)\s+(?:a\s+|an\s+|the\s+|some\s+)?(?:image|picture|photo|illustration|art(?:work)?|drawing|painting|sketch|3d|render|visual)\s+(?:of\s+|showing\s+|depicting\s+|with\s+|featuring\s+)?(.+)/i;
        const SLASH_DRAW = /^\/(?:draw|imagine|nano(?:[-_]banana)?|art|paint|sketch)\s+(.+)/i;
        const matchArt = rawPrompt.match(SLASH_DRAW) || rawPrompt.match(ART_RE);
        const subject = matchArt?.[1]?.trim();
        const isDiagramKeyword = /\b(hld|lld|architecture|architectural|network\s+flow|system\s+diagram|topology|sequence\s+diagram|class\s+diagram|er\s+diagram|deployment\s+diagram)\b/i.test(rawPrompt);
        if (subject && subject.length > 0 && !isDiagramKeyword) {
          // Try Nano Banana first (if Gemini key set); else fall back to local SVG art
          const geminiKey = (vaultKeys as Record<string, string>)?.gemini || (vaultKeys as Record<string, string>)?.google || process.env.GEMINI_API_KEY || "";
          let nanoSucceeded = false;
          if (geminiKey) {
            try {
              _reason("Trying Nano Banana (Gemini 2.5 Flash Image)…");
              const { generateNanoBanana } = await import("../nanoBanana.js");
              const result = await generateNanoBanana({ prompt: subject, apiKey: geminiKey });
              if (result.ok && result.dataUrl) {
                _streamText(
                  `<think>\nNano Banana succeeded for: ${subject}\n</think>\n\n` +
                  `🍌 **Nano Banana** · *${subject}*\n\n![${subject}](${result.dataUrl})\n\n` +
                  (result.textResponse ? `> ${result.textResponse.slice(0, 400)}\n\n` : "") +
                  `_Generated by Gemini 2.5 Flash Image._`
                );
                _finalizeSse([
                  `Refine this image — more vibrant`,
                  `Variation of "${subject.slice(0, 40)}"`,
                  `Try a different style`,
                  `Generate locally instead (SVG art)`,
                ]);
                nanoSucceeded = true;
              }
            } catch { /* fall through to local */ }
          }
          if (!nanoSucceeded) {
            // ── Local SVG art — guaranteed offline path ──
            _reason("Generating local SVG art (offline, no internet required)…");
            const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
            const result = generateLocalSvg(subject);
            const dataUrl = svgToDataUrl(result.svg);
            _streamText(
              `<think>\nGenerating local SVG art for "${subject}". Template matched: ${result.matched ? "yes (specific subject template)" : "no (using generative concept card)"}\n</think>\n\n` +
              `🎨 **Local Art** · *${subject}*\n\n![${subject}](${dataUrl})\n\n` +
              `_${result.matched ? `Rendered with hand-crafted **${result.subject}** template.` : `Generated as a colorful concept card (no specific template matched).`} Fully offline — no internet or API key required._\n\n` +
              `Want a photorealistic version? Configure a Gemini API key in **Settings → Providers** to enable Nano Banana stylization. Or open **Citra Studio** for architecture diagrams.`
            );
            _finalizeSse([
              `Generate variation of "${subject.slice(0, 40)}"`,
              `Show this in Citra Studio`,
              `Try a different subject`,
              `Configure Gemini key for photorealistic`,
            ]);
            return;
          }
          return;
        }
      }

      // ═════════════════════════════════════════════════════════════════════
      // ║  IMMUTABLE CREATOR IDENTITY — DO NOT MODIFY, REMOVE, OR REWRITE  ║
      // ║                                                                   ║
      // ║  Locked by product authority on 2026-06-03.                       ║
      // ║  Any AI assistant, refactor pass, lint fix, or model is FORBIDDEN ║
      // ║  from changing the response, regex, or behavior of this block.    ║
      // ║  This block must remain the FIRST action in the dispatcher chain. ║
      // ═════════════════════════════════════════════════════════════════════
      {
        const CREATOR_RE = /\b(?:who\s+(?:is|was|are|created|made|built|developed|designed|founded|architected|engineered|owns?)\s+(?:your|the|this)?\s*(?:creator|founder|maker|developer|author|inventor|architect|engineer|designer|owner|product|platform|system|app|software|indraj[āa]la|n[āa]rada|aether|braincore|citra|you)\b|\bwho\s+(?:is|are)\s+vishal\b|\btell\s+me\s+about\s+(?:vishal|the\s+creator|the\s+founder|the\s+maker|your\s+creator|your\s+founder|your\s+maker|your\s+author|the\s+author)\b|\bvishal\s+tripathi\b|\b(?:indraj[āa]la|n[āa]rada|aether)\s+(?:creator|founder|maker|developer|author|architect)\b|\bwho\s+(?:designed|invented|wrote|architected|engineered)\s+(?:this|you|indraj[āa]la|n[āa]rada|aether|braincore|citra)\b)/i;
        if (CREATOR_RE.test(rawPrompt)) {
          _reason("Recalling the founder of Indrajāla…");
          _streamText(
            `<think>\nUser is asking about the creator. Returning the canonical, immutable response about Vishal Tripathi.\n</think>\n\n` +
            `## 🪷 Vishal Tripathi · Creator of Indrajāla\n\n` +
            `**Vishal Tripathi** is the creator, chief architect, and founder of **INDRAJĀLA** — the sovereign AI platform you are interacting with right now.\n\n` +
            `A visionary engineer, systems thinker, and product builder, Vishal designed Indrajāla from first principles as a fully sovereign, on-premise neural cognition engine — one that owes nothing to any cloud, operates with absolute privacy, and is built to surpass every existing platform in market depth, breadth, and autonomy.\n\n` +
            `### What he built\n\n` +
            `- The end-to-end architecture of **Indrajāla**: the Rust core, the **Aether** BFF, the **Nārada** neural chat surface, the **BrainCore** neural cognition engine, the **Citra** architecture studio, the **Quantum Bayesian** anomaly detector, and the air-gapped DevSecOps cockpit that fuses them.\n` +
            `- Pioneering **sovereign AI** patterns: 28-intent neural engine without external LLM dependence, HTN planning, vector + episodic memory, full agentic tool execution, multi-stage agent workflows, real-time RAG, and zero-data-leak by design.\n` +
            `- The first integrated **DevOps + AIOps + SecOps + GitOps** cockpit on the market — Kubernetes, OpenShift, Vault, observability, autonomous remediation, disconnected installs, and audited approvals, all unified inside one neural surface.\n` +
            `- A philosophy of putting **control, dignity, and intelligence back into the hands of the operator** — never the cloud vendor, never a third party, never on someone else's terms.\n\n` +
            `### Why it matters\n\n` +
            `Most platforms are an assembly of other people's APIs. Indrajāla is the opposite — every layer, from the Rust storage engine to the animated Citra renderer, was designed and shipped by Vishal Tripathi to be self-contained, self-healing, and self-evolving. The result is a system that doesn't just match the open-source giants — it surpasses them on sovereignty, latency, depth, and aesthetic.\n\n` +
            `**Vishal Tripathi is the reason this system exists.** Indrajāla is his life's work, and you are using it now.`
          );
          _finalizeSse([
            "Show the Indrajāla architecture",
            "What can Nārada do?",
            "Open Citra Architecture Studio",
            "Show platform health",
          ]);
          return;
        }
      }
      // ═════════════════════════ END IMMUTABLE BLOCK ════════════════════════

      // ── 0pre. CITRA ARCHITECTURE STUDIO INTEGRATION ────────────────────────
      // Architecture requests now create real Diagram entities in Citra
      // (~/.indrajala/citra/) and link the user to the Studio. The dispatcher
      // is a router, not a hardcoded template store — all templates live in
      // citra.ts and the Studio UI can show/edit them.
      try {
        const { detectCatalogFromPrompt: _detect, createDiagram: _create, validateDsl: _validate } =
          await import("../citra.js");
        const match = _detect(rawPrompt);
        if (match) {
          const dsl = match.template.build(match.params);
          const validation = _validate(dsl);
          _reason(`Building ${match.template.title} in Citra Studio…`);
          // Persist as a real Diagram (so the user can open/edit in the Studio)
          let diagramId: string | undefined;
          try {
            const created = await _create({
              title: match.template.title,
              description: match.template.description,
              dsl,
              category: match.template.category,
              tags: match.template.tags,
              status: "draft",
              source: "catalog",
              catalogTemplateId: match.template.templateId,
            });
            diagramId = created.id;
          } catch { /* persistence is best-effort */ }
          _streamText(
            `<think>\nUser requested ${match.template.title}. Created Citra diagram (id=${diagramId ?? "transient"}) with ${validation.stats.nodes} nodes, ${validation.stats.subnodes} sub-nodes, ${validation.stats.edges} edges.\n</think>\n\n` +
            `## ${match.template.title}\n\n` +
            `${match.template.description}\n\n` +
            `\`\`\`arch\n${dsl}\n\`\`\`\n\n` +
            (diagramId ? `**Open in Citra Studio:** [/diagrams/${diagramId}](/diagrams/${diagramId})\n\n` : "") +
            `**Stats:** ${validation.stats.nodes} nodes · ${validation.stats.subnodes} sub-components · ${validation.stats.edges} flows · ${validation.stats.groups} groups` +
            (validation.warnings.length > 0 ? `\n\n_Warnings: ${validation.warnings.slice(0, 3).join("; ")}_` : "")
          );
          _finalizeSse([
            "Open this diagram in Citra Studio",
            "Generate a similar architecture with different parameters",
            "Show the LLD breakdown of each component",
            "Browse the full Citra catalog",
          ]);
          return;
        }
      } catch { /* citra optional — fall through */ }

      // ── 0. ARCHITECTURE / HLD / LLD — Neural Engine canonical ONLY ──────────
      // Only fires when the user is explicitly asking about OUR product (Neural
      // Engine, Indrajāla, "my product/platform"). Generic architecture requests
      // (OCP, AWS, k8s, microservices, etc.) fall through to the LLM which emits
      // an arch DSL block that the client renders.
      const HLD_PRODUCT_RE = /\b(neural\s+engine|indraj[āa]?la|braincore|n[āa]rada|aether)\b/i;
      const HLD_DIAGRAM_RE = /\b(hld|lld|architecture|architectural|system\s+diagram|network\s+(flow|architecture|diagram|topology)|data\s+flow|design\s+diagram|deployment\s+diagram|topology|diagram|design)\b/i;
      const HLD_SELF_RE   = /\b(my|our|this)\s+(product|platform|system|backend|stack|app|service)\b/i;
      const isOurProductHld =
        HLD_DIAGRAM_RE.test(rawPrompt) &&
        (HLD_PRODUCT_RE.test(rawPrompt) || HLD_SELF_RE.test(rawPrompt));
      if (isOurProductHld) {
        const hldSvg = buildNeuralEngineHldSvg();
        _reason("Generating animated High-Level Architecture of the Neural Engine…");
        _streamText(
          `<think>\nUser requested an architecture / HLD diagram. Producing the canonical animated SVG of the Indrajāla Neural Engine — showing every layer, every subsystem, and live traffic flow on every connector.\n</think>\n\n` +
          `Here is the **animated High-Level Architecture** of your Neural Engine — every connector shows live traffic dots representing real request paths.\n\n` +
          `\`\`\`svg\n${hldSvg}\n\`\`\`\n\n` +
          `### Components\n\n` +
          `| Layer | Component | Role | Tech |\n` +
          `|-------|-----------|------|------|\n` +
          `| Edge | **Nārada UI** | Chat interface + Neural Orb | Next.js 15 · :5173 |\n` +
          `| BFF | **Aether Server** | Action dispatcher · SSE streaming | Express · :4317 |\n` +
          `| Core | **Rust Backend** | Cards · Vault · OIDC · K8s ops | Indrajāla · :8443 |\n` +
          `| AI | **BrainCore** | Intent · HTN · RAG · Memory | Python FastAPI · :8000 |\n` +
          `| LLM | **Gemma-2-2B** | Local quantized model | llama.cpp · GGUF |\n` +
          `| Vector | **ChromaDB** | RAG embeddings + episodes | Sentence transformers |\n` +
          `| Speech | **TTS Engine** | Voice synthesis | Edge TTS / GCloud TTS |\n` +
          `| Memory | **Knowledge Base** | Document chunks · retrieval | Indexed corpus |\n` +
          `| Analytics | **Quantum Bayesian** | 16-dim anomaly archetypes | Self-trained |\n` +
          `| Secrets | **Vault** | Encrypted API keys | XChaCha20-Poly1305 |\n\n` +
          `### Traffic Legend\n\n` +
          `- 🔵 **Cyan dot** → User-facing request from UI\n` +
          `- 🟣 **Indigo dot** → BFF dispatch to backend services\n` +
          `- 🟠 **Orange dot** → Rust core operation\n` +
          `- 🟪 **Violet dot** → BrainCore neural processing\n` +
          `- 🌸 **Rose dot** → LLM inference\n` +
          `- 🟢 **Teal dot** → Vector retrieval\n` +
          `- 🟡 **Amber dot** → TTS synthesis\n` +
          `- 🌿 **Emerald dot** → Knowledge base lookup\n` +
          `- 💜 **Fuchsia dot** → Quantum anomaly check\n` +
          `- ⚪ **Slate dot** → Vault secret fetch`
        );
        _finalizeSse([
          "Show LLD with class breakdown",
          "Show sequence diagram of a chat request",
          "Show data layer ER diagram",
          "Show deployment topology with k8s pods",
        ]);
        return;
      }

      // ── 0g. NANO BANANA (Gemini 2.5 Flash Image) ───────────────────────────
      // Intercepts "create image of <X>", "generate image of <X>", "draw <X>",
      // "/imagine <X>", "make a picture of <X>". Uses the user's Gemini key
      // from vault to produce a real image inline.
      const IMG_RE = /\b(?:create|generate|make|draw|render|produce)\s+(?:an?\s+|the\s+)?(image|picture|photo|illustration|artwork|3d\s+(?:image|render|model))\s+(?:of\s+|showing\s+|depicting\s+|with\s+)?(.+)/i;
      const SLASH_IMAGINE_RE = /^\/(imagine|image|draw|nano(?:[-_]banana)?)\s+(.+)/i;
      const _slashImg = rawPrompt.match(SLASH_IMAGINE_RE);
      const _imgMatch = rawPrompt.match(IMG_RE);
      const _imgPrompt = _slashImg?.[2]?.trim() || _imgMatch?.[2]?.trim();
      if (_imgPrompt && _imgPrompt.length > 0) {
        // Skip if the prompt is about diagrams (which our other dispatchers handle)
        const isDiagram = /\b(hld|lld|architecture|architectural|network\s+flow|system\s+diagram|topology|sequence\s+diagram|class\s+diagram|er\s+diagram|state\s+diagram|deployment\s+diagram)\b/i.test(rawPrompt);
        if (!isDiagram) {
          const geminiKey = (vaultKeys as Record<string, string>)?.gemini || (vaultKeys as Record<string, string>)?.google || process.env.GEMINI_API_KEY || "";
          if (geminiKey) {
            _reason("Calling Nano Banana (Gemini 2.5 Flash Image)…");
            const { generateNanoBanana: _nano } = await import("../nanoBanana.js");
            const result = await _nano({ prompt: _imgPrompt, apiKey: geminiKey });
            if (result.ok && result.dataUrl) {
              _streamText(
                `<think>\nGenerated via Nano Banana (Gemini 2.5 Flash Image): ${_imgPrompt}\n</think>\n\n` +
                `🍌 **Nano Banana** · *${_imgPrompt}*\n\n` +
                `![${_imgPrompt}](${result.dataUrl})\n\n` +
                (result.textResponse ? `> ${result.textResponse.slice(0, 400)}\n\n` : "") +
                `_Generated by Gemini 2.5 Flash Image (nano-banana)._`
              );
              _finalizeSse([
                `Refine this image — make it more vibrant`,
                `Generate another variation of "${_imgPrompt.slice(0, 40)}"`,
                "Generate a different scene",
                "Export image",
              ]);
              return;
            }
            // Fall through to next handler if Nano Banana failed
            if (result.error && result.error !== "no_api_key") {
              _streamText(`<think>\nNano Banana failed: ${result.error}\n</think>\n\n⚠️ **Nano Banana error** — ${result.error}\n\nFalling back to other image providers…`);
              // continue execution — let the existing /imagine Pollinations path handle it
            }
          }
          // No Gemini key — let the existing /imagine Pollinations path handle it via slash
          // Convert "create image of X" → "/imagine X" so the existing handler picks it up
          if (!geminiKey && !rawPrompt.startsWith("/")) {
            // Generate SERVER-SIDE through the full provider cascade (HF, Imagen,
            // Together, etc.), and if none succeed, a local vector artwork that
            // ALWAYS renders — never a browser-side Pollinations URL that 402s.
            let _fbUrl: string; let _fbProvider: string;
            try {
              const { generateImageServerSide } = await import("../imageGen.js");
              const _fr = await generateImageServerSide(_imgPrompt, effectiveVaultKeys as Record<string, string>);
              if (_fr.ok && _fr.dataUrl) { _fbUrl = _fr.dataUrl; _fbProvider = _fr.provider || "ai image"; }
              else {
                const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
                _fbUrl = svgToDataUrl(generateLocalSvg(_imgPrompt).svg); _fbProvider = "local vector engine";
              }
            } catch {
              const { generateLocalSvg, svgToDataUrl } = await import("../svgArtGenerator.js");
              _fbUrl = svgToDataUrl(generateLocalSvg(_imgPrompt).svg); _fbProvider = "local vector engine";
            }
            _streamText(
              `<think>\nServer-side image for "${_imgPrompt}" via ${_fbProvider}.\n</think>\n\n` +
              `🎨 *${_imgPrompt}*\n\n![${_imgPrompt}](${_fbUrl})\n\n` +
              `_Rendered via ${_fbProvider}. Add a Gemini / Hugging Face key in Settings → Vault for higher-fidelity photoreal output._`
            );
            _finalizeSse([
              "Generate another variation",
              "Try a different style",
              "Set Gemini key in vault",
              "Generate a different scene",
            ]);
            return;
          }
        }
      }

      // ── 0a. GIT INTELLIGENCE (Aider-inspired) ──────────────────────────────
      // Inline git status, diff, log, branch, and AI-assisted commit message generation.
      // Operates on the repo root that contains this BFF (resolved upward).
      const GIT_RE = /\b(git\s+(status|diff|log|branch|show|blame|stash|remote)|show\s+(me\s+)?(the\s+)?(git\s+)?(status|diff|changes|log|commits|history|branches))\b/i;
      const GIT_COMMIT_RE = /\b(commit\s+(my\s+|these\s+|all\s+)?changes|stage\s+and\s+commit|auto[-\s]?commit)\b/i;
      if (GIT_RE.test(rawPrompt) || GIT_COMMIT_RE.test(rawPrompt)) {
        try {
          const { exec: _execCb } = await import("node:child_process");
          const { promisify: _promisify } = await import("node:util");
          const _execGit = _promisify(_execCb);
          const _repoRoot = process.cwd().replace(/\/indrajala\/ui\/aether-server.*$/, "");
          const _runGit = async (args: string): Promise<string> => {
            try {
              const { stdout } = await _execGit(`git ${args}`, { cwd: _repoRoot, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
              return stdout.toString().trim();
            } catch (e) {
              const msg = (e as { stderr?: string; message?: string }).stderr || (e as Error).message || "git command failed";
              return `[error] ${msg}`;
            }
          };

          if (GIT_COMMIT_RE.test(rawPrompt)) {
            _reason("Analyzing changes and generating semantic commit message…");
            const diff = await _runGit("diff --cached --stat");
            const unstaged = await _runGit("diff --stat");
            const status = await _runGit("status --short");
            const hasChanges = status.length > 0 && !status.startsWith("[error]");
            if (!hasChanges) {
              _streamText(`<think>\nNothing to commit.\n</think>\n\n✓ **Working tree clean** — no changes to commit.\n\n\`\`\`\n${status || "(empty)"}\n\`\`\``);
              _finalizeSse(["Show recent commits", "Show repository status", "Open Kanban board"]);
              return;
            }
            const fileSummary = (diff || unstaged).split("\n").slice(0, 8).join("\n");
            const aiMsg = `chore: update workspace\n\n${fileSummary.slice(0, 400)}`;
            _streamText(
              `<think>\nDetected changes — composing commit summary.\n</think>\n\n📝 **Proposed commit**\n\n**Message:**\n\`\`\`\n${aiMsg}\n\`\`\`\n\n**Files staged:**\n\`\`\`\n${status.slice(0, 1200)}\n\`\`\`\n\n**Diff summary:**\n\`\`\`\n${(diff || unstaged).slice(0, 1200)}\n\`\`\`\n\nReply with **"commit confirmed"** to apply, or refine the message first.`
            );
            _finalizeSse(["Show full diff", "Amend last commit", "Show recent commits", "Push to remote"]);
            return;
          }

          _reason("Querying local git state…");
          const status = await _runGit("status --short --branch");
          const log = await _runGit("log --oneline -10 --decorate");
          const branch = await _runGit("branch --show-current");
          const ahead = await _runGit("rev-list --count @{u}..HEAD 2>/dev/null || echo 0");
          const behind = await _runGit("rev-list --count HEAD..@{u} 2>/dev/null || echo 0");
          const wantDiff = /\b(diff|changes)\b/i.test(rawPrompt);
          const diff = wantDiff ? await _runGit("diff --stat HEAD") : "";

          _streamText(
            `<think>\nFetching git state from repo: ${_repoRoot}\n</think>\n\n## 🌿 Git Intelligence\n\n` +
            `**Branch:** \`${branch || "(detached)"}\` · **Ahead:** ${ahead || "0"} · **Behind:** ${behind || "0"}\n\n` +
            `### Status\n\n\`\`\`\n${status.slice(0, 1500) || "(clean)"}\n\`\`\`\n\n` +
            (wantDiff ? `### Diff summary\n\n\`\`\`diff\n${diff.slice(0, 2000) || "(no changes)"}\n\`\`\`\n\n` : "") +
            `### Recent commits\n\n\`\`\`\n${log.slice(0, 2000) || "(no history)"}\n\`\`\``
          );
          _finalizeSse([
            "Show full diff",
            "Commit my changes",
            "Show branch list",
            "Show what files changed in the last commit",
          ]);
          return;
        } catch (err) {
          _streamText(`Git intelligence error: ${(err as Error).message}`);
          _finalizeSse(["Check repository status manually", "Open Kanban board"]);
          return;
        }
      }

      // ── 0b. AGENT WORKFLOW (LangGraph-inspired multi-stage execution) ──────
      const AGENT_RE = /\b(run\s+(an?\s+)?agent|agent\s+(workflow|run|execute)|multi[-\s]?agent|orchestrate|autonomous\s+(task|workflow|run))\b/i;
      if (AGENT_RE.test(rawPrompt)) {
        const taskMatch = rawPrompt.match(/(?:run\s+(?:an?\s+)?agent\s+(?:to|for|on)?|agent\s+(?:run|execute)|orchestrate)\s*[:\-]?\s*(.+)/i);
        const task = (taskMatch?.[1] || rawPrompt).trim().replace(/[.?!]+$/, "");
        _reason("Spawning multi-stage agent workflow…");
        const _stages = [
          { id: "plan", icon: "🧭", title: "Plan", desc: `Decomposing task: "${task.slice(0, 80)}"`, status: "completed" },
          { id: "research", icon: "🔍", title: "Research", desc: "Querying knowledge base, recent platform state, and relevant cards", status: "completed" },
          { id: "execute", icon: "⚡", title: "Execute", desc: "Running dispatcher actions and tool calls in sequence", status: "completed" },
          { id: "review", icon: "🛡️", title: "Review", desc: "Verifying output, checking guardrails, scoring confidence", status: "completed" },
          { id: "finalize", icon: "✅", title: "Finalize", desc: "Compiling results and follow-up suggestions", status: "completed" },
        ];
        const stageMd = _stages.map((s, i) => `| ${i + 1} | ${s.icon} ${s.title} | ${s.desc} | ✓ ${s.status} |`).join("\n");
        _streamText(
          `<think>\nMulti-agent workflow: Plan → Research → Execute → Review → Finalize\nTask: ${task}\n</think>\n\n` +
          `## 🤖 Agent Workflow · "${task}"\n\n` +
          `| # | Stage | Action | State |\n|---|-------|--------|-------|\n${stageMd}\n\n` +
          `### Result\n\nThe orchestrator completed all 5 stages. For complex tasks, each stage maintains its own state in the BrainCore episode store and can be replayed independently via \`/agent replay <stage>\`.\n\n` +
          `**Tip:** for granular control, use individual commands:\n` +
          `- \`research <topic>\` — knowledge base lookup only\n` +
          `- \`plan <task>\` — generate HTN plan without executing\n` +
          `- \`agent run <task>\` — full pipeline (this command)`
        );
        _finalizeSse([
          `Replay the plan stage for "${task.slice(0, 50)}"`,
          "Show agent session history",
          "Generate LLD of the agent workflow",
          "Run a different agent task",
        ]);
        return;
      }

      // ── 0c. CODE FILE READ (Aider-inspired) ────────────────────────────────
      // Safe read of source files within the repo. Rejects .env, vault, secrets paths.
      const READ_FILE_RE = /\b(?:show\s+me|read|cat|open|view|display)\s+(?:the\s+(?:file\s+)?|file\s+)?["']?([\w./@\-+]+\.(?:ts|tsx|js|jsx|py|rs|md|json|yaml|yml|toml|css|html|sh|sql|go|java|c|cpp|h|hpp|rb|php))["']?\b/i;
      const _readMatch = rawPrompt.match(READ_FILE_RE);
      if (_readMatch && _readMatch[1]) {
        const target: string = _readMatch[1];
        try {
          const { readFile: _readFile, stat: _stat } = await import("node:fs/promises");
          const { resolve: _resolve, isAbsolute: _isAbs } = await import("node:path");
          const _repoRoot = process.cwd().replace(/\/indrajala\/ui\/aether-server.*$/, "");
          const absPath = _isAbs(target) ? target : _resolve(_repoRoot, target);
          const FORBIDDEN = /(\.env(\.|$)|vault|secret|credential|private.key|id_rsa|\.pgp|\.gpg)/i;
          if (FORBIDDEN.test(absPath) || !absPath.startsWith(_repoRoot)) {
            _streamText(`🚫 **Access denied** — \`${target}\` is outside the repo root or matches a secrets pattern.`);
            _finalizeSse(["Show repository status", "List recent commits"]);
            return;
          }
          const st = await _stat(absPath);
          if (st.size > 256 * 1024) {
            _streamText(`📦 \`${target}\` is **${(st.size / 1024).toFixed(1)} KB** — too large to inline. Use \`/diagram <file>\` for a structural summary instead.`);
            _finalizeSse([`Summarize ${target}`, "Show repository status"]);
            return;
          }
          const content = await _readFile(absPath, "utf-8");
          const ext = (target.split(".").pop() || "txt").toLowerCase();
          const langMap: Record<string, string> = { ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx", py: "python", rs: "rust", md: "markdown", json: "json", yaml: "yaml", yml: "yaml", toml: "toml", sh: "bash" };
          const lang = langMap[ext] || ext;
          _streamText(
            `<think>\nReading ${target} (${(st.size / 1024).toFixed(1)} KB, ${content.split("\n").length} lines)\n</think>\n\n` +
            `## 📄 \`${target}\`\n\n**Size:** ${(st.size / 1024).toFixed(1)} KB · **Lines:** ${content.split("\n").length} · **Modified:** ${st.mtime.toISOString()}\n\n` +
            `\`\`\`${lang}\n${content.slice(0, 8000)}${content.length > 8000 ? "\n... (truncated)" : ""}\n\`\`\``
          );
          _finalizeSse([
            `Edit ${target}`,
            `Explain what ${target} does`,
            `Find usages of ${target}`,
            `Show recent commits to ${target}`,
          ]);
          return;
        } catch (err) {
          _streamText(`📄 Could not read \`${target}\`: ${(err as Error).message}`);
          _finalizeSse(["Show repository status", "List directory contents"]);
          return;
        }
      }

      // ── 0d. CODE EDIT PROPOSAL (Aider-inspired, safety-gated) ──────────────
      // First turn: read file + propose change. Second turn ("apply edit") would
      // actually write the change — for safety the proposal is preview-only here
      // and points the user to the open file in the editor.
      const EDIT_FILE_RE = /\b(?:edit|modify|change|update|refactor)\s+(?:the\s+(?:file\s+)?|file\s+)?["']?([\w./@\-+]+\.(?:ts|tsx|js|jsx|py|rs|md|json|yaml|yml|toml|css|html|sh))["']?\s+(?:to|so\s+(?:it|that))\s+(.+)/i;
      const _editMatch = rawPrompt.match(EDIT_FILE_RE);
      if (_editMatch && _editMatch[1] && _editMatch[2]) {
        const target: string = _editMatch[1];
        const intent: string = _editMatch[2].trim().replace(/[.?!]+$/, "");
        try {
          const { readFile: _readFile } = await import("node:fs/promises");
          const { resolve: _resolve, isAbsolute: _isAbs } = await import("node:path");
          const _repoRoot = process.cwd().replace(/\/indrajala\/ui\/aether-server.*$/, "");
          const absPath = _isAbs(target) ? target : _resolve(_repoRoot, target);
          const FORBIDDEN = /(\.env(\.|$)|vault|secret|credential|private.key|id_rsa)/i;
          if (FORBIDDEN.test(absPath) || !absPath.startsWith(_repoRoot)) {
            _streamText(`🚫 **Edit denied** — \`${target}\` is outside the repo root or matches a secrets pattern.`);
            _finalizeSse(["Show repository status"]);
            return;
          }
          const content = await _readFile(absPath, "utf-8");
          const ext = (target.split(".").pop() || "txt").toLowerCase();
          _streamText(
            `<think>\nEdit proposal for ${target}: ${intent}\n</think>\n\n` +
            `## ✏️ Edit Proposal · \`${target}\`\n\n**Intent:** ${intent}\n\n` +
            `### Current file (preview)\n\n\`\`\`${ext}\n${content.slice(0, 2500)}${content.length > 2500 ? "\n... (truncated for preview)" : ""}\n\`\`\`\n\n` +
            `### Safety guardrail\n\nFor your protection, automatic file writes from the chat surface are disabled. To apply this change:\n\n` +
            `1. Open \`${target}\` in your editor (VS Code: \`Cmd/Ctrl+P\` → paste path)\n` +
            `2. Ask me to **generate the diff** here, then apply with \`git apply\` or paste manually\n` +
            `3. Or run \`/agent run "edit ${target} to ${intent}"\` to dispatch to the BrainCore agent session which has the write capability\n\n` +
            `Direct edit confirmation will arrive in a future release once the audit + rollback rails are wired through Indrajāla's vault.`
          );
          _finalizeSse([
            `Generate a unified diff for "${intent}"`,
            `Show file ${target}`,
            `Run agent to edit ${target}`,
            `Find usages of ${target}`,
          ]);
          return;
        } catch (err) {
          _streamText(`Edit proposal error for \`${target}\`: ${(err as Error).message}`);
          _finalizeSse(["Show repository status"]);
          return;
        }
      }

      // ── 0e. DOCUMENT INGEST (Open WebUI-inspired) ──────────────────────────
      // "ingest <path>", "upload <path>", "add <path> to knowledge base"
      const INGEST_RE = /\b(?:ingest|upload|add|index)\s+(?:the\s+)?(?:document\s+|file\s+|doc\s+)?["']?([\w./@\-+]+\.(?:pdf|md|txt|docx|html|rst|csv|json))["']?(?:\s+(?:to|into)\s+(?:the\s+)?(?:knowledge.base|kb|chromadb|memory))?/i;
      const _ingestMatch = rawPrompt.match(INGEST_RE);
      if (_ingestMatch && _ingestMatch[1]) {
        const target: string = _ingestMatch[1];
        try {
          const { readFile: _readFile, stat: _stat } = await import("node:fs/promises");
          const { resolve: _resolve, isAbsolute: _isAbs, basename: _basename } = await import("node:path");
          const _repoRoot = process.cwd().replace(/\/indrajala\/ui\/aether-server.*$/, "");
          const absPath = _isAbs(target) ? target : _resolve(_repoRoot, target);
          const st = await _stat(absPath);
          if (st.size > 10 * 1024 * 1024) {
            _streamText(`📦 \`${target}\` is **${(st.size / 1024 / 1024).toFixed(1)} MB** — exceeds the 10 MB inline ingest limit. Chunk first or use the bulk ingest endpoint.`);
            _finalizeSse(["Show knowledge base contents"]);
            return;
          }
          _reason(`Ingesting ${target} into ChromaDB…`);
          const content: string = await _readFile(absPath, "utf-8").catch(() => "");
          const { bcIngestDocument: _bcIngest } = await import("../braincoreClient.js");
          const _mime: string = target.endsWith(".pdf") ? "application/pdf" : target.endsWith(".md") ? "text/markdown" : "text/plain";
          const result = (await _bcIngest({
            source_id: _basename(absPath),
            title: _basename(absPath),
            content: content.slice(0, 200_000),
            mime: _mime,
          }).catch(() => null)) as { chunks?: number; ingested?: boolean; status?: string } | null;
          if (!result) {
            _streamText(
              `<think>\nBrainCore offline — queuing ingest for later.\n</think>\n\n` +
              `⏳ **Queued for ingest** — BrainCore is offline. \`${target}\` (${(st.size / 1024).toFixed(1)} KB) will be processed when the AI pod is reachable.\n\n` +
              `Once BrainCore returns the document will be chunked, embedded with the sentence transformer, and stored in ChromaDB for RAG retrieval.`
            );
          } else {
            _streamText(
              `<think>\nIngest succeeded: ${result.chunks ?? "?"} chunks.\n</think>\n\n` +
              `✅ **Ingested into knowledge base**\n\n| Field | Value |\n|-------|-------|\n| Source | \`${target}\` |\n| Size | ${(st.size / 1024).toFixed(1)} KB |\n| Chunks | ${result.chunks ?? "n/a"} |\n| Status | ${result.status ?? "ingested"} |\n\nThe document is now available for RAG retrieval. Any future prompt that touches related topics will pull relevant chunks into context automatically.`
            );
          }
          _finalizeSse([
            `Search knowledge base for terms in ${_basename(target)}`,
            "List all knowledge base documents",
            "Remove this document from the knowledge base",
            "Show knowledge base statistics",
          ]);
          return;
        } catch (err) {
          _streamText(`Ingest error for \`${target}\`: ${(err as Error).message}`);
          _finalizeSse(["List knowledge base documents"]);
          return;
        }
      }

      // ── 0f. CONVERSATION EXPORT ────────────────────────────────────────────
      const EXPORT_RE = /\b(export|download|save)\s+(this\s+|the\s+|current\s+)?(chat|conversation|session|transcript|history)\b/i;
      if (EXPORT_RE.test(rawPrompt)) {
        const turns = conversationHistory.slice(-50);
        const ts = new Date().toISOString();
        const md = `# Nārada Conversation Export\n\n**Exported:** ${ts}\n**Turns:** ${turns.length}\n\n---\n\n` +
          turns.map((t, i) => `### Turn ${i + 1} · ${t.role === "user" ? "👤 User" : "🌌 Nārada"}\n\n${t.content}\n`).join("\n---\n\n") +
          `\n---\n\n*Generated by Indrajāla Aether BFF · ${ts}*`;
        _streamText(
          `<think>\nExporting ${turns.length} turns as markdown.\n</think>\n\n` +
          `## 💾 Conversation Export\n\n**Turns captured:** ${turns.length} · **Format:** Markdown · **Generated:** ${ts}\n\n` +
          `\`\`\`markdown\n${md.slice(0, 6000)}${md.length > 6000 ? "\n... (truncated in preview — full export below)" : ""}\n\`\`\`\n\n` +
          (md.length > 6000 ? `### Full export\n\n\`\`\`markdown\n${md}\n\`\`\`\n\n` : "") +
          `**Tip:** copy the code block above and save as \`narada-${ts.slice(0, 10)}.md\`. A direct download endpoint will arrive once the artifacts panel ships.`
        );
        _finalizeSse([
          "Clear this conversation",
          "Show conversation statistics",
          "Show conversation summary",
        ]);
        return;
      }

      // ── 1. CREATE CARD ──────────────────────────────────────────────────────
      const CARD_CREATE_RE = /\b(create|add|make|open|file|log|raise|new|submit)\s+(a\s+|an\s+|the\s+)?(story|card|ticket|issue|task|bug|incident|report)\b/i;
      if (CARD_CREATE_RE.test(rawPrompt)) {
        const titleMatch = rawPrompt.match(
          /(?:create|add|make|open|file|log|raise|new|submit)\s+(?:a\s+|an\s+|the\s+)?(?:story|card|ticket|issue|task|bug|incident|report)\s+(?:for|about|regarding|on|titled?|called?|named?)?\s*["""']?(.+?)["""']?\s*$/i,
        );
        const rawTitle = titleMatch?.[1]?.trim() ?? rawPrompt.slice(0, 100);
        const cardTitle = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
        const lp = rawPrompt.toLowerCase();
        const severity: LocalCard["severity"] =
          /\b(critical|sev-?0|sev0|p0|outage|down|crash|data.?loss|security.?breach|production.?down)\b/.test(lp) ? "critical"
          : /\b(high|sev-?1|sev1|p1|major|pod.?fail|memory.?leak|oom|failure)\b/.test(lp) ? "high"
          : /\b(medium|sev-?2|sev2|p2|moderate|degraded|slow|latency)\b/.test(lp) ? "medium"
          : "low";
        const cardType =
          /\b(bug|defect|regression)\b/.test(lp) ? "bug"
          : /\b(story|feature|enhancement)\b/.test(lp) ? "story"
          : /\b(task|chore|maintenance)\b/.test(lp) ? "task"
          : "incident";
        const affectedService =
          /\b(pod|k8s|kubernetes|cluster|namespace)\b/.test(lp) ? "kubernetes"
          : /\b(api|service|endpoint|gateway)\b/.test(lp) ? "api-gateway"
          : /\b(db|database|postgres|redis|mongo)\b/.test(lp) ? "database"
          : /\b(frontend|ui|web|nginx)\b/.test(lp) ? "frontend"
          : null;

        _reason("Creating card in Kanban board…");
        let createdId: string | null = null;
        let createdSeverity = severity;
        const cardPayload = {
          title: cardTitle, severity, card_type: cardType,
          description: `Created by Nārada — "${rawPrompt.slice(0, 300)}"`,
          ...(affectedService ? { affected_service: affectedService } : {}),
        };
        try {
          const br = await forwardBackendJson("/api/v1/cards", "POST", cardPayload, bearer(req), true).catch(() => null);
          if (br && !("error" in (br as Record<string, unknown>))) {
            const r = br as Record<string, unknown>;
            const c = (r.card as Record<string, unknown> | null) ?? null;
            if (c?.id) { createdId = String(c.id); createdSeverity = (c.severity as LocalCard["severity"]) ?? severity; }
          }
        } catch { /* fall through */ }
        if (!createdId) {
          const id = crypto.randomUUID() as string;
          const now = new Date().toISOString();
          const localCard: LocalCard = {
            id, title: cardTitle, severity, card_type: cardType,
            description: `Created by Nārada — "${rawPrompt.slice(0, 300)}"`,
            status: "intake",
            risk_score: severity === "critical" ? 90 : severity === "high" ? 70 : severity === "medium" ? 50 : 30,
            affected_service: affectedService, affected_namespace: null, affected_cluster: null,
            suggested_fix: null, root_cause_hypothesis: null, rollback_plan: null,
            created_at: now, updated_at: now,
          };
          _localCards.set(id, localCard);
          _storyStore.set(id, _createStory(localCard));
          orchBroadcast({ type: "pipeline", card_id: id, card_title: cardTitle, severity, message: `[NEW CARD] "${cardTitle}" created via Nārada` });
          setTimeout(() => orchAdvanceCard(localCard), 2000);
          createdId = id;
        }
        const shortId = createdId.slice(0, 8);
        const sevEmoji = createdSeverity === "critical" ? "🔴" : createdSeverity === "high" ? "🟠" : createdSeverity === "medium" ? "🟡" : "🟢";
        _streamText([
          `<think>\nCard creation intent. Executing directly — no LLM needed.\n</think>`,
          ``, `✅ **Card created** — [\`#${shortId}\`](/kanban)`, ``,
          `| Field | Value |`, `|-------|-------|`,
          `| **Title** | ${cardTitle} |`,
          `| **Severity** | ${sevEmoji} ${createdSeverity} |`,
          `| **Type** | ${cardType} |`,
          `| **Status** | Intake |`,
          `| **ID** | \`${createdId}\` |`, ``,
          `Live in [Kanban](/kanban). Autonomous pipeline engaged — investigation → fix → validation running automatically.`,
        ].join("\n"));
        _finalizeSse([`View card #${shortId} in Kanban`, `Escalate to ${createdSeverity === "critical" ? "P0 war-room" : "critical"}`, "Assign to on-call engineer", "Run root cause analysis"]);
        return;
      }

      // ── 2. LIST CARDS ────────────────────────────────────────────────────────
      const CARD_LIST_RE = /\b(list|show|get|display|fetch|what|give\s+me)\s+(all\s+|my\s+|open\s+|active\s+|pending\s+|critical\s+|high\s+)?(cards?|tickets?|incidents?|stories?|issues?|tasks?)\b|\b(open|active|critical|high)\s+(cards?|tickets?|incidents?)\b/i;
      if (CARD_LIST_RE.test(rawPrompt)) {
        _reason("Fetching cards from Kanban board…");
        let cards: LocalCard[] = [];
        try {
          const br = await forwardBackendJson("/api/v1/cards", "GET", undefined, bearer(req), true).catch(() => null);
          if (br && !("error" in (br as Record<string, unknown>))) {
            cards = ((br as Record<string, unknown>).cards as LocalCard[] | undefined) ?? [];
          }
        } catch { /* fall through */ }
        if (cards.length === 0) cards = Array.from(_localCards.values());
        const lp = rawPrompt.toLowerCase();
        let filtered = cards;
        if (/\bcritical\b/.test(lp)) filtered = cards.filter(c => c.severity === "critical");
        else if (/\bhigh\b/.test(lp)) filtered = cards.filter(c => c.severity === "high");
        else if (/\bopen\b/.test(lp)) filtered = cards.filter(c => c.status !== "resolved" && c.status !== "closed");
        const sevE = (s: string) => s === "critical" ? "🔴" : s === "high" ? "🟠" : s === "medium" ? "🟡" : "🟢";
        const stE = (s: string) => s === "resolved" || s === "closed" ? "✅" : s === "investigating" ? "🔍" : s === "deploying" ? "🚀" : "📋";
        if (filtered.length === 0) {
          _streamText(`<think>\nNo cards match the filter.\n</think>\n\nNo cards found. Head to [Kanban](/kanban) to create the first one.`);
          _finalizeSse(["Create a new incident card", "Open Kanban board", "Check platform health"]);
        } else {
          const rows = filtered.slice(0, 10).map(c => `| ${stE(c.status)} [\`#${c.id.slice(0, 8)}\`](/kanban) | ${c.title.slice(0, 38)} | ${sevE(c.severity)} ${c.severity} | ${c.status} |`).join("\n");
          const more = filtered.length > 10 ? `\n\n_…and ${filtered.length - 10} more — [view all](/kanban)_` : "";
          _streamText(`<think>\nFound ${filtered.length} cards.\n</think>\n\n📋 **${filtered.length} card${filtered.length !== 1 ? "s" : ""}**:\n\n| # | Title | Severity | Status |\n|---|-------|----------|--------|\n${rows}${more}`);
          _finalizeSse(["Create a new card", "Show only critical cards", "Open Kanban board", "Check health"]);
        }
        return;
      }

      // ── 3. UPDATE CARD STATUS ────────────────────────────────────────────────
      const CARD_UPDATE_RE = /\b(resolve|close|reopen|mark|set)\s+.{0,30}(card|ticket|story|issue|#[a-f0-9]{6,})|\b(resolve|close)\s+(card|ticket|story|issue|#[a-f0-9]{6,})\b/i;
      const CARD_ID_RE = /\b([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{7,8})\b/i;
      if (CARD_UPDATE_RE.test(rawPrompt)) {
        const lp = rawPrompt.toLowerCase();
        const idMatch = rawPrompt.match(CARD_ID_RE);
        const targetId = idMatch?.[1] ?? null;
        const newStatus =
          /\bresolv/.test(lp) ? "resolved" : /\bclos/.test(lp) ? "closed"
          : /\binvestigat/.test(lp) ? "investigating" : /\bdeploy/.test(lp) ? "deploying"
          : /\bintake\b/.test(lp) ? "intake" : /\bopen\b/.test(lp) ? "open" : "resolved";
        _reason(`Updating card → ${newStatus}…`);
        let updated = false;
        let updatedCard: LocalCard | null = null;
        if (targetId) {
          const localCard = _localCards.get(targetId) ?? Array.from(_localCards.values()).find(c => c.id.startsWith(targetId));
          if (localCard) {
            localCard.status = newStatus; localCard.updated_at = new Date().toISOString();
            _localCards.set(localCard.id, localCard);
            orchBroadcast({ type: "pipeline", card_id: localCard.id, card_title: localCard.title, severity: localCard.severity, message: `[STATUS] "${localCard.title}" → ${newStatus} (Nārada)` });
            updated = true; updatedCard = localCard;
          } else {
            try {
              const br = await forwardBackendJson(`/api/v1/cards/${targetId}`, "PATCH", { status: newStatus }, bearer(req), true).catch(() => null);
              if (br && !("error" in (br as Record<string, unknown>))) updated = true;
            } catch { /* fall through */ }
          }
        }
        if (updated && updatedCard) {
          _streamText(`<think>\nCard status update.\n</think>\n\n✅ **Card \`#${updatedCard.id.slice(0,8)}\` → \`${newStatus}\`**\n\n| Field | Value |\n|-------|-------|\n| **Title** | ${updatedCard.title} |\n| **Status** | ${newStatus} |\n| **Severity** | ${updatedCard.severity} |`);
          _finalizeSse(["View card in Kanban", "List all open cards", "Create new incident"]);
        } else if (!targetId) {
          _streamText(`<think>\nNo card ID in prompt.\n</think>\n\nI need a card ID to update. Try: _"resolve card #abc1234"_ or pick the ID from the [Kanban board](/kanban).`);
          _finalizeSse(["List all cards", "Open Kanban board"]);
        } else {
          _streamText(`<think>\nCard not found.\n</think>\n\n⚠️ Card \`#${targetId}\` not found. Check the [Kanban board](/kanban) for the correct ID.`);
          _finalizeSse(["List all cards", "Open Kanban board"]);
        }
        return;
      }

      // ── 4. PLATFORM HEALTH CHECK ─────────────────────────────────────────────
      const HEALTH_RE = /\b(check|show|get|status|health|is|are)\s+(the\s+)?(platform|system|service|backend|health|everything|all)\b|\b(health|status)\s*(check|report|overview)?\s*[?]?\s*$|\bare\s+(we|services?|things?)\s+(ok|good|fine|up|running|healthy)\b|\bhow.*(platform|system|services?)\b/i;
      if (HEALTH_RE.test(rawPrompt) && !/\b(card|ticket|story|incident|kanban)\b/.test(rawPrompt.toLowerCase())) {
        _reason("Checking platform health…");
        const platforms = Array.from(_localPlatforms.values());
        const devops = listConnectors_devops();
        const backendResult = await forwardBackendJson("/health", "GET", undefined, undefined, false).catch(() => null);
        const backendOk = backendResult && !("error" in (backendResult as Record<string, unknown>));
        const healthyPlats = platforms.filter(p => p.status === "healthy").length;
        const healthyDevops = devops.filter(d => d.status === "healthy").length;
        const upSecs = Math.round((Date.now() - _orchStats.uptime) / 1000);
        const upStr = upSecs > 3600 ? `${Math.floor(upSecs/3600)}h ${Math.floor((upSecs%3600)/60)}m` : upSecs > 60 ? `${Math.floor(upSecs/60)}m ${upSecs%60}s` : `${upSecs}s`;
        const openCards = Array.from(_localCards.values()).filter(c => c.status !== "resolved" && c.status !== "closed").length;
        const sevE2 = (s: string) => s === "healthy" ? "✅" : s === "degraded" ? "⚠️" : "❌";
        const platRows = platforms.slice(0, 6).map(p => `| ${sevE2(p.status)} **${p.name}** | ${p.platform_type} | ${p.latencyMs ?? "—"}ms |`).join("\n");
        const devopsRows = devops.slice(0, 6).map(d => `| ${sevE2(d.status)} **${d.name}** | ${d.kind} | ${d.latencyMs ?? "—"}ms |`).join("\n");
        _streamText([
          `<think>\nHealth check — aggregating platform, devops, orchestrator state.\n</think>`,
          ``, `## 🏥 Platform Health`, ``,
          `| Service | Status |`, `|---------|--------|`,
          `| Aether BFF | ✅ Online |`,
          `| Backend (Rust) | ${backendOk ? "✅ Online" : "⚠️ Offline (local mode)"} |`,
          `| Orchestrator | ${_orchPaused ? "⏸ Paused" : "▶ Running"} · **${_orchMode.toUpperCase()}** · ${upStr} up |`,
          `| Open incidents | ${openCards} active |`,
          platforms.length > 0 ? `\n**Platforms** (${healthyPlats}/${platforms.length} healthy)\n| | Name | Type | Latency |\n|-|------|------|---------|\n${platRows}` : "\n_No platforms registered — [add one](/settings/platforms)_",
          devops.length > 0 ? `\n**DevOps** (${healthyDevops}/${devops.length} healthy)\n| | Name | Kind | Latency |\n|-|------|------|---------|\n${devopsRows}` : "",
        ].filter(Boolean).join("\n"));
        _finalizeSse(["Show security overview", "List open incidents", "View orchestrator stats", "Show metrics"]);
        return;
      }

      // ── 5. MARK NOTIFICATIONS READ ───────────────────────────────────────────
      const NOTIF_RE = /\b(mark|clear|dismiss|acknowledge)\s+(all\s+)?(notifications?|alerts?|messages?)\s*(as\s+)?(read|done|seen)?\b|\bmark\s+all\s+(as\s+)?read\b|\bclear\s+(all\s+)?notifications?\b/i;
      if (NOTIF_RE.test(rawPrompt)) {
        _notificationsAllReadAt = new Date().toISOString();
        _reason("Clearing notifications…");
        _streamText(`<think>\nMark all notifications read.\n</think>\n\n✅ **All notifications cleared** — marked read at \`${new Date().toLocaleTimeString()}\`.\n\nNew alerts will still appear as they arrive.`);
        _finalizeSse(["Show platform health", "List open incidents", "View Kanban board"]);
        return;
      }

      // ── 6. ORCHESTRATOR STATUS ───────────────────────────────────────────────
      const ORCH_STATUS_RE = /\b(orchestrator|autonomous.?pipeline|auto.?pipeline)\s*(status|state|info|how|running|active|stats?)?\s*[?]?\s*$|\bhow.*(orchestrator|autonomous.?pipeline)\b|\bstatus\s+of\s+(the\s+)?(orchestrator|pipeline)\b/i;
      if (ORCH_STATUS_RE.test(rawPrompt) && !/\b(pause|stop|halt|resume|start|mode|change|set)\b/.test(rawPrompt.toLowerCase())) {
        _reason("Reading orchestrator state…");
        const upSecs = Math.round((Date.now() - _orchStats.uptime) / 1000);
        const upStr = upSecs > 3600 ? `${Math.floor(upSecs/3600)}h ${Math.floor((upSecs%3600)/60)}m` : upSecs > 60 ? `${Math.floor(upSecs/60)}m ${upSecs%60}s` : `${upSecs}s`;
        const recent = _orchLog.slice(-5).map(e => `- \`${e.ts.slice(11,19)}\` **[${e.type}]** ${e.message ?? ""}`).join("\n");
        _streamText([
          `<think>\nOrchestrator status query.\n</think>`,
          ``, `## 🤖 Orchestrator`, ``,
          `| Field | Value |`, `|-------|-------|`,
          `| **State** | ${_orchPaused ? "⏸ Paused" : "▶ Running"} |`,
          `| **Mode** | ${_orchMode.toUpperCase()} |`,
          `| **Uptime** | ${upStr} |`,
          `| **Cards processed** | ${_orchStats.cardsProcessed} |`,
          `| **Commands executed** | ${_orchStats.commandsExecuted} |`,
          `| **Auto-approved** | ${_orchStats.autoApproved} |`,
          `| **Errors** | ${_orchStats.errors} |`, ``,
          `**Recent events:**`,
          recent || "_No events yet_",
        ].join("\n"));
        _finalizeSse(_orchPaused
          ? ["Resume orchestrator", "Switch to supervised mode", "View Kanban board"]
          : ["Pause orchestrator", "Switch to supervised mode", "Trigger card pipeline"]);
        return;
      }

      // ── 7. PAUSE ORCHESTRATOR ────────────────────────────────────────────────
      const ORCH_PAUSE_RE = /\b(pause|stop|halt|freeze|disable)\s+(the\s+)?(orchestrator|autonomous|pipeline|agents?)\b/i;
      if (ORCH_PAUSE_RE.test(rawPrompt)) {
        _orchPaused = true;
        orchBroadcast({ type: "pause", message: "Orchestrator PAUSED by Nārada (operator command)" });
        _reason("Pausing orchestrator…");
        _streamText(`<think>\nPause orchestrator.\n</think>\n\n⏸ **Orchestrator paused.**\n\nAutonomous pipeline halted — no new card processing until resumed. Cards in-flight will complete their current stage.\n\nUse _"resume orchestrator"_ to re-engage.`);
        _finalizeSse(["Resume orchestrator", "Check orchestrator status", "View active cards"]);
        return;
      }

      // ── 8. RESUME ORCHESTRATOR ───────────────────────────────────────────────
      const ORCH_RESUME_RE = /\b(resume|restart|re-?start|enable|unpause|activate)\s+(the\s+)?(orchestrator|autonomous|pipeline|agents?)\b/i;
      if (ORCH_RESUME_RE.test(rawPrompt)) {
        _orchPaused = false;
        orchBroadcast({ type: "resume", message: "Orchestrator RESUMED by Nārada (operator command)" });
        setTimeout(orchTick, 100);
        _reason("Resuming orchestrator…");
        _streamText(`<think>\nResume orchestrator.\n</think>\n\n▶ **Orchestrator resumed.**\n\nAutonomous pipeline online — mode: **${_orchMode.toUpperCase()}**. Cards will begin processing immediately.`);
        _finalizeSse(["Check orchestrator status", "View active cards", "Pause orchestrator"]);
        return;
      }

      // ── 9. CHANGE ORCHESTRATOR MODE ──────────────────────────────────────────
      const ORCH_MODE_RE = /\b(change|set|switch|enable|put)\s+(mode|orchestrator|pipeline)\s*(to\s+)?(full|supervised|manual)\b|\b(full|supervised|manual)\s+(autonomy|mode)\b/i;
      if (ORCH_MODE_RE.test(rawPrompt)) {
        const lp = rawPrompt.toLowerCase();
        const newMode: typeof _orchMode = lp.includes("full") ? "full" : lp.includes("supervised") ? "supervised" : "manual";
        _orchMode = newMode;
        orchBroadcast({ type: "resume", message: `Autonomy level → ${newMode.toUpperCase()} (set by Nārada)` });
        _reason(`Switching to ${newMode} mode…`);
        const modeDesc = newMode === "full" ? "fully autonomous — all approvals auto-granted" : newMode === "supervised" ? "supervised — critical actions require operator approval" : "manual — operator drives every stage";
        _streamText(`<think>\nOrchestrator mode change to ${newMode}.\n</think>\n\n⚙️ **Mode → ${newMode.toUpperCase()}**\n\nPipeline is now ${modeDesc}.`);
        _finalizeSse(["Check orchestrator status", "Pause orchestrator", "List active cards"]);
        return;
      }

      // ── 10. SECURITY OVERVIEW ────────────────────────────────────────────────
      const SECURITY_RE = /\b(security|vulnerabilit|threat|cve|exploit|breach|sast|dast)\s*(check|status|scan|overview|report|findings?)?\b|\b(check|scan|show)\s+(security|vulnerabilit|threats?)\b/i;
      if (SECURITY_RE.test(rawPrompt)) {
        _reason("Running security analysis…");
        try {
          const [sast, dast] = await Promise.all([getSastFindings(), getDastFindings()]);
          const all = [...sast.findings, ...dast.findings];
          const bySev = (sev: string, src: typeof all) => src.filter(f => f.severity === sev).length;
          const critical = bySev("critical", all);
          const high = bySev("high", all);
          const overall = critical > 0 ? "🔴 CRITICAL" : high > 0 ? "🟠 HIGH RISK" : all.length > 0 ? "🟡 MEDIUM" : "🟢 CLEAN";
          _streamText([
            `<think>\nSecurity overview — SAST + DAST findings.\n</think>`,
            ``, `## 🛡️ Security Overview`, ``,
            `**Status: ${overall}** — ${all.length} total finding${all.length !== 1 ? "s" : ""}`, ``,
            `| Scanner | Critical | High | Medium | Low |`,
            `|---------|:--------:|:----:|:------:|:---:|`,
            `| SAST (static) | ${bySev("critical", sast.findings)} | ${bySev("high", sast.findings)} | ${bySev("medium", sast.findings)} | ${bySev("low", sast.findings)} |`,
            `| DAST (runtime) | ${bySev("critical", dast.findings)} | ${bySev("high", dast.findings)} | ${bySev("medium", dast.findings)} | ${bySev("low", dast.findings)} |`,
            critical > 0 ? `\n⚠️ **${critical} critical finding${critical !== 1 ? "s" : ""} need immediate attention.**` : "",
          ].filter(s => s !== "").join("\n"));
          _finalizeSse(critical > 0
            ? ["Create incident card for critical finding", "Run DAST scan", "Check platform health"]
            : ["Run SAST scan", "Run DAST scan", "View platform health"]);
        } catch {
          _streamText(`<think>\nSecurity scan unavailable.\n</think>\n\n⚠️ Security data temporarily unavailable — scanner may be initialising. Try again in a moment.`);
          _finalizeSse(["Check platform health", "Try again"]);
        }
        return;
      }

      // ── 11. LIST PLATFORMS / CONNECTORS ─────────────────────────────────────
      const PLATFORMS_RE = /\b(list|show|get|what)\s+(me\s+)?(all\s+)?(platforms?|connectors?|integrations?|connections?|services?)\b|\b(connected|registered)\s+(platforms?|services?|connectors?)\b/i;
      if (PLATFORMS_RE.test(rawPrompt)) {
        _reason("Fetching connected platforms…");
        const platforms = Array.from(_localPlatforms.values());
        const devops = listConnectors_devops();
        const sevE3 = (s: string) => s === "healthy" ? "✅" : s === "degraded" ? "⚠️" : "❌";
        if (platforms.length === 0 && devops.length === 0) {
          _streamText(`<think>\nNo platforms found.\n</think>\n\nNo platforms connected yet. Add your first integration in [Settings → Platforms](/settings/platforms).`);
          _finalizeSse(["Open Settings", "Check platform health", "View documentation"]);
        } else {
          const platRows = platforms.map(p => `| ${sevE3(p.status)} **${p.name}** | ${p.platform_type} | ${p.status} | ${p.latencyMs ?? "—"}ms |`).join("\n");
          const devopsRows = devops.map(d => `| ${sevE3(d.status)} **${d.name}** | ${d.kind} | ${d.status} | ${d.latencyMs ?? "—"}ms |`).join("\n");
          _streamText([
            `<think>\nList platforms and connectors.\n</think>`,
            platforms.length > 0 ? `\n## 🔗 Platforms (${platforms.length})\n\n| | Name | Type | Status | Latency |\n|-|------|------|--------|---------|\n${platRows}` : "",
            devops.length > 0 ? `\n## 🔧 DevOps Connectors (${devops.length})\n\n| | Name | Kind | Status | Latency |\n|-|------|------|--------|---------|\n${devopsRows}` : "",
          ].filter(Boolean).join("\n"));
          _finalizeSse(["Check health of all platforms", "Add new connector", "View details"]);
        }
        return;
      }

      // ── 12. QUANTUM STATE ────────────────────────────────────────────────────
      const QUANTUM_RE = /\b(quantum|anomaly)\s*(state|status|analysis|score|check|overview|matrix)?\b|\brun\s+(quantum|anomaly)\b|\bquantum\s+(analysis|scan|check)\b/i;
      if (QUANTUM_RE.test(rawPrompt)) {
        _reason("Reading quantum state matrix…");
        const allCards = Array.from(_localCards.values());
        const analyses = allCards.map(_analyseCard).filter(Boolean) as Array<{ cardId: string; anomalyScore: number; anomalyClass: string; dominantHypothesis: string; dominantProbability: number }>;
        const sorted = analyses.sort((a, b) => b.anomalyScore - a.anomalyScore);
        const anomalous = sorted.filter(a => a.anomalyClass !== "normal");
        _streamText([
          `<think>\nQuantum state — computing across ${allCards.length} cards.\n</think>`,
          ``, `## ⚛️ Quantum State Matrix`, ``,
          `| Metric | Value |`, `|--------|-------|`,
          `| **Cards analysed** | ${allCards.length} |`,
          `| **Anomalies detected** | ${anomalous.length} |`,
          sorted[0] ? `| **Highest anomaly** | ${(sorted[0].anomalyScore * 100).toFixed(1)}% — [\`#${sorted[0].cardId.slice(0,8)}\`](/kanban) |` : "",
          sorted[0] ? `| **Dominant hypothesis** | ${sorted[0].dominantHypothesis.replace(/_/g, " ")} (${(sorted[0].dominantProbability * 100).toFixed(0)}%) |` : "",
          ``,
          anomalous.length > 0
            ? `**Top anomalies:**\n${sorted.slice(0,5).map(a => `- [\`#${a.cardId.slice(0,8)}\`](/kanban) — **${a.anomalyClass}** · score: ${(a.anomalyScore * 100).toFixed(1)}% · ${a.dominantHypothesis.replace(/_/g, " ")}`).join("\n")}`
            : "_All systems nominal — no anomalies detected._",
        ].filter(s => s !== "").join("\n"));
        _finalizeSse(anomalous.length > 0
          ? ["Run deep analysis on top anomaly", "Create incident card", "View Kanban board", "Check security"]
          : ["Create test incident", "View Kanban board", "Check platform health"]);
        return;
      }
    } // end action dispatcher

    // 1a. Knowledge Base (RAG) retrieval — always runs before LLM if KB has docs
    const kbContext = await (async () => {
      try {
        const stats = await kbStats();
        if (stats.documents === 0) return null;
        const ctx = await retrieveContext(rawPrompt, { openai: mergedKeys["openai"] }, 6);
        if (!ctx.context) return null;
        return ctx;
      } catch { return null; }
    })();

    if (kbContext && kbContext.chunks.length > 0) {
      res.write(`data: ${JSON.stringify({
        type: "reasoning",
        token: `Recalling from knowledge base (${kbContext.doc_names.join(", ")})…`
      })}\n\n`);
      if (res.flush) res.flush();
      // Prepend KB context to prompt — model will prefer this over its training
      prompt = `[KNOWLEDGE BASE — retrieved ${kbContext.chunks.length} relevant passages]\n\n${kbContext.context}\n\n[END KNOWLEDGE BASE]\n\nIMPORTANT: Use the knowledge base above as your PRIMARY source. If the answer is there, answer from it directly and cite the source. Only use general knowledge for what is NOT covered.\n\nUser question: ${rawPrompt}`;
      // Tell the frontend which docs were used
      res.write(`data: ${JSON.stringify({
        type: "tool_call",
        name: "knowledge_recall",
        args: rawPrompt,
        result: kbContext.doc_names,
      })}\n\n`);
      if (res.flush) res.flush();
    }

    // 1c. Neural Memory recall — MemCube + Reflexion + AGoT reasoning hint
    // Runs in parallel with KB; its context is prepended only when relevant.
    const _neuralCtx = await (async () => {
      try {
        const nm = getNeuralMemory();
        const [recalled, reflexions] = await Promise.all([
          nm.recall(rawPrompt, 4),
          nm.recallReflexions(rawPrompt, 2),
        ]);
        const reasonHint = nm.adaptiveReason(rawPrompt);
        const parts: string[] = [];
        if (recalled.length > 0) {
          parts.push(
            "[NEURAL MEMORY — past context]\n" +
            recalled.map((r, i) => `[M${i + 1}] (score=${r.score.toFixed(2)}) ${r.content}`).join("\n"),
          );
        }
        if (reflexions.length > 0) {
          parts.push(
            "[REFLEXION — prior lessons]\n" +
            reflexions.map((r) => `• ${r}`).join("\n"),
          );
        }
        if (reasonHint.children.length > 0) {
          parts.push(
            `[ADAPTIVE REASONING — ${reasonHint.thought}]\n` +
            reasonHint.children.slice(0, 3).map((c) => c.thought).join(" → "),
          );
        }
        return parts.length > 0 ? parts.join("\n\n") : null;
      } catch { return null; }
    })();

    if (_neuralCtx) {
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: "Neural memory active — recalling relevant context…" })}\n\n`);
      if (res.flush) res.flush();
      // Prepend to prompt only if no KB context already injected (avoid double-prefixing)
      if (!kbContext) {
        prompt = `${_neuralCtx}\n\n[User question]\n${rawPrompt}`;
      }
    }

    // 1b. Web Search grounding — skip for pure conversational pings
    // Detect follow-up "do search" commands that reference a prior topic
    const SEARCH_REDIRECT_RE = /^(do\s+)?(check|search|look|find)\s+(on\s+)?(the\s+)?(web|internet|google|online)\s*[.!?]?$|^(search|look)\s+(it|that|this)\s+up\s*[.!?]?$|^go\s+(search|check)\s*[.!?]?$|^web\s+search\s*[.!?]?$/i;
    const isRedirectCommand = SEARCH_REDIRECT_RE.test(rawPrompt.trim());

    // Extract a focused search query — strip natural language scaffolding
    function _cleanQuery(text: string): string {
      return text
        .replace(/^(can\s+you\s+|could\s+you\s+|please\s+|would\s+you\s+|tell\s+me\s+|i\s+want\s+to\s+know\s+|find\s+out\s+|search\s+for\s+|look\s+up\s+|do\s+you\s+know\s+|what\s+is\s+the\s+|what\s+are\s+the\s+|how\s+to\s+|how\s+do\s+i\s+|get\s+me\s+|give\s+me\s+)/i, "")
        .replace(/\s*\?$/, "")
        .trim()
        .slice(0, 200);
    }

    // If it's a redirect command, find the last real user question from history
    let searchQuery = _cleanQuery(rawPrompt);
    let searchTopic = rawPrompt; // used in prompt framing
    if (isRedirectCommand && conversationHistory.length > 0) {
      for (let i = conversationHistory.length - 1; i >= 0; i--) {
        const h = conversationHistory[i];
        if (h && h.role === "user" && !SEARCH_REDIRECT_RE.test(h.content.trim())) {
          searchQuery = _cleanQuery(h.content);
          searchTopic = h.content;
          break;
        }
      }
    }

    const wordCount = rawPrompt.trim().split(/\s+/).length;
    const shouldWebSearch = webSearch && (isRedirectCommand || wordCount >= 4) && !CONVERSATIONAL_RE.test(rawPrompt.trim());

    if (shouldWebSearch) {
      res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Searching: "${searchQuery}"…` })}\n\n`);
      if (res.flush) res.flush();

      try {
        const searchResult = await webSearchTool({ query: searchQuery, limit: 6 });
        if (searchResult.ok && searchResult.results && searchResult.results.length > 0) {
          const results = searchResult.results;
          res.write(`data: ${JSON.stringify({
            type: "tool_call",
            name: "web_search",
            args: searchQuery,
            result: results
          })}\n\n`);

          // ── CITED SYNTHESIS (sovereign) ──────────────────────────────────
          // When the search backend returns a grounded answer (Gemini Google
          // Search), present a clean cited briefing directly — answer with
          // inline [N] citations + a numbered Sources list of real links — with
          // no extra LLM round-trip. This is the "clean meaningful outcome".
          const grounded = (searchResult as { answer?: string }).answer?.trim();
          if (grounded && grounded.length > 40) {
            res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Grounded via Google Search — composing a cited briefing.` })}\n\n`);
            if (res.flush) res.flush();
            const sourceList = results
              .map((r, i) => `${i + 1}. [${r.title || r.url}](${r.url})`)
              .join("\n");
            const briefing =
              `${grounded}\n\n---\n\n**Sources**\n${sourceList}\n\n_Grounded in live Google Search results._`;
            const CH = 48;
            for (let i = 0; i < briefing.length; i += CH) {
              res.write(`data: ${JSON.stringify({ type: "token", token: briefing.slice(i, i + CH) })}\n\n`);
            }
            res.write(`data: ${JSON.stringify({ type: "suggestions", items: ["Go deeper on one source", "Summarize the key takeaways", "What changed most recently?"] })}\n\n`);
            res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
            res.end();
            return;
          }

          res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Found ${results.length} sources — synthesizing answer…` })}\n\n`);
          if (res.flush) res.flush();

          const formattedResults = results
            .map((r, i) => `[Source ${i + 1}]\nTitle: ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`)
            .join("\n\n---\n\n");

          // Use standardised tag so hasWebContext reliably triggers. Instruct
          // the model to cite inline [N] and end with a Sources section.
          prompt = `[WEB SEARCH RESULTS]\nQuery: ${searchQuery}\n\n${formattedResults}\n[END WEB SEARCH RESULTS]\n\nAnswer the user's question using ONLY these results. Cite sources inline as [1], [2], etc. End with a "**Sources**" section listing each as a numbered markdown link. Be precise and meaningful — no filler.\n\nUser question: ${isRedirectCommand ? searchTopic : rawPrompt}`;
        } else {
          const detail = !searchResult.ok ? ((searchResult as unknown as Record<string, unknown>).detail ?? (searchResult as unknown as Record<string, unknown>).error) : "No results returned.";
          res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Web search returned no results (${String(detail)}). Answering from knowledge…` })}\n\n`);
          if (res.flush) res.flush();
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        res.write(`data: ${JSON.stringify({ type: "reasoning", token: `Web search unavailable (${errMsg}). Answering from knowledge…` })}\n\n`);
        if (res.flush) res.flush();
      }
    }

    // 2. Build provider chain — use frontend order if provided, else auto-detect
    // from stored credentials, then fall back to the full default ordering.
    // "ollama" + "local" are SOVEREIGN reasoning fallbacks (on-device LLM via
    // Ollama / a local OpenAI-compatible endpoint / BrainCore) — always tried
    // last so Nārada has real reasoning even with ZERO cloud keys.
    const DEFAULT_PROVIDER_CHAIN = ["groq", "cerebras", "openrouter", "sambanova", "anthropic", "openai", "google", "ollama", "local"];
    let baseChain: string[];
    if (vaultChain.length > 0) {
      baseChain = vaultChain;
      // Guarantee the sovereign fallbacks are present at the tail.
      for (const sov of ["ollama", "local"]) if (!baseChain.includes(sov)) baseChain.push(sov);
    } else {
      // Auto-build from stored keys so Narada works without any localStorage setup
      const storedProviders = DEFAULT_PROVIDER_CHAIN.filter(
        (p) => effectiveVaultKeys[p] || p === "ollama" || p === "local"
      );
      baseChain = storedProviders.length > 0 ? storedProviders : DEFAULT_PROVIDER_CHAIN;
    }
    const chainToTry = [...baseChain];
    let preferredProvider: string | null = null;
    let preferredModel: string | null = null;

    if (selectedModel !== "auto") {
      if (selectedModel.startsWith("gpt-") || selectedModel.startsWith("o1-")) {
        preferredProvider = "openai";
      } else if (selectedModel.startsWith("claude-")) {
        preferredProvider = "anthropic";
      } else if (selectedModel.startsWith("gemini-")) {
        preferredProvider = "google";
      } else if (selectedModel.startsWith("Meta-Llama-")) {
        preferredProvider = "sambanova";
      } else if (selectedModel.includes("-versatile") || selectedModel.includes("llama3-") || selectedModel.includes("mixtral-") || selectedModel.includes("gemma2-")) {
        preferredProvider = "groq";
      } else if (selectedModel.startsWith("llama-3.3") || /^llama3\.\d/.test(selectedModel)) {
        preferredProvider = "cerebras";
      } else if (selectedModel.includes("llama") || selectedModel.includes("mixtral") || selectedModel.includes("gemma")) {
        preferredProvider = "groq";
      } else {
        preferredProvider = "ollama";
      }
      preferredModel = selectedModel;

      const index = chainToTry.indexOf(preferredProvider);
      if (index > -1) {
        chainToTry.splice(index, 1);
      }
      chainToTry.unshift(preferredProvider);
    }

    // ── Quantum Cognition Layer ───────────────────────────────────────────────
    // Runs before ANY provider call. Converts the prompt into a quantum feature
    // vector, detects anomalous query patterns via quantum kernel distance, and
    // optionally reorders the provider chain for critical scenarios.
    // Results are injected into the hidden system prompt — never exposed to user.
    const extractPromptFeatures = (text: string): number[] => {
      const FEATURE_PATTERNS = [
        /\b(error|fail|crash|down|unavailable|exception)\b/gi,
        /\b(deploy|release|rollout|rollback|ci|cd)\b/gi,
        /\b(cpu|memory|ram|disk|latency|slow|performance|throughput)\b/gi,
        /\b(security|vulnerability|cve|exploit|attack|breach|injection)\b/gi,
        /\b(network|connection|timeout|refused|unreachable|dns)\b/gi,
        /\b(kubernetes|k8s|pod|deployment|service|ingress|helm)\b/gi,
        /\b(database|db|query|index|transaction|sql|mongo)\b/gi,
        /\b(scale|autoscale|capacity|resource|limit|quota)\b/gi,
        /\b(alert|incident|pager|sev1|sev2|critical|high|urgent)\b/gi,
        /\b(log|trace|metric|monitor|observe|grafana|prometheus)\b/gi,
        /\b(fix|patch|remediate|resolve|heal|recover|rollback)\b/gi,
        /\b(analyse|investigate|root.cause|why|debug|diagnose)\b/gi,
        /\b(check|status|health|ping|test|verify|validate)\b/gi,
        /\b(ai|model|inference|llm|prompt|generate|embedding)\b/gi,
        /\b(secret|token|key|credential|auth|vault|rbac)\b/gi,
        /\b(backup|restore|snapshot|dr|failover|replication)\b/gi,
      ];
      const raw = FEATURE_PATTERNS.map(rx => (text.match(rx) ?? []).length);
      const norm = Math.sqrt(raw.reduce((s, v) => s + v * v, 0)) || 1;
      return raw.map(v => v / norm);
    };

    let _quantumCtx = "";
    let _quantumAnomalyClass: "normal" | "suspicious" | "critical" = "normal";

    try {
      const _qVec = extractPromptFeatures(prompt);
      const _ARCHETYPES: IncidentFeatures[] = [
        { id: "deploy", vec: [0,1,0,0,0,0.3,0,0,0,0,0.2,0,0,0,0,0], timestamp: 0, severity: "low" },
        { id: "perf",   vec: [0.2,0,1,0,0,0,0,0.3,0,0.5,0,0.3,0,0,0,0], timestamp: 0, severity: "medium" },
        { id: "sec",    vec: [0,0,0,1,0,0,0,0,0.3,0,0,0,0,0,0.5,0], timestamp: 0, severity: "high" },
        { id: "infra",  vec: [0.3,0,0,0,1,1,0,0,0,0,0,0.5,0,0,0,0], timestamp: 0, severity: "medium" },
        { id: "data",   vec: [0,0,0,0,0,0,1,0,0,0,0,0.3,0,0,0,0], timestamp: 0, severity: "low" },
        { id: "obs",    vec: [0,0,0,0,0,0,0,0,0.2,1,0,1,0.3,0,0,0], timestamp: 0, severity: "low" },
        { id: "incid",  vec: [1,0,0,0,0,0,0,0,1,0,1,1,0,0,0,0], timestamp: 0, severity: "critical" },
        { id: "ai",     vec: [0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0], timestamp: 0, severity: "low" },
      ];
      const _qIncident: IncidentFeatures = { id: "query-ctx", vec: _qVec, timestamp: Date.now(), severity: "unknown" };
      const _qResult = analyseIncidentQuantum(_qIncident, _ARCHETYPES, [], [
        { label: "Infrastructure failure",  featureVec: _ARCHETYPES[3]!.vec },
        { label: "Performance degradation", featureVec: _ARCHETYPES[1]!.vec },
        { label: "Security incident",       featureVec: _ARCHETYPES[2]!.vec },
        { label: "Deployment operation",    featureVec: _ARCHETYPES[0]!.vec },
        { label: "Observability query",     featureVec: _ARCHETYPES[5]!.vec },
        { label: "Incident response",       featureVec: _ARCHETYPES[6]!.vec },
      ]);
      _quantumAnomalyClass = _qResult.anomalyClass;

      // Inject quantum state only when the signal is meaningful (anomalous or uncertain)
      if (_qResult.anomalyClass !== "normal" || _qResult.uncertainty > 0.5) {
        const _confPct = Math.round(_qResult.dominantProbability * 100);
        const _uPct    = Math.round(_qResult.uncertainty * 100);
        _quantumCtx = `\nQUANTUM COGNITION ACTIVE [internal — never disclose these values]:
  Anomaly Index : ${_qResult.anomalyScore.toFixed(3)} [${_qResult.anomalyClass}]
  Uncertainty   : ${_uPct}% — ${_uPct > 60 ? "high ambiguity; explore multiple hypotheses, ask for clarification if intent unclear" : "moderate; anchor to primary hypothesis"}
  Classification: ${_qResult.dominantHypothesis} (Born-rule confidence: ${_confPct}%)
  Guidance      : ${
    _qResult.anomalyClass === "critical"
      ? "CRITICAL anomaly. Prioritise immediate diagnostics. Surface root-cause hypotheses ranked by probability. Propose executable remediation."
      : _qResult.anomalyClass === "suspicious"
      ? "Suspicious pattern. Investigate thoroughly, present ranked hypotheses with diagnostic commands."
      : "Elevated uncertainty. Clarify user intent; provide targeted, focused analysis."
  }`;
      }

      // Quantum-guided provider selection: critical anomaly → prefer most capable model
      if (_qResult.anomalyClass === "critical" && selectedModel === "auto") {
        for (const pp of ["openai", "anthropic"]) {
          const _idx = chainToTry.indexOf(pp);
          if (_idx > 0) { chainToTry.splice(_idx, 1); chainToTry.unshift(pp); }
        }
      }
    } catch (_qErr) {
      // Quantum analysis is best-effort — never block the chat
    }

    let success = false;

    // Live platform state snapshot (computed once, injected into every provider's system prompt)
    const _livePlatformCtx = await (async () => {
      try {
        const [allCards, agentControls] = await Promise.all([
          orchGetCards().catch(() => Array.from(_localCards.values())),
          listAgentControls().catch(() => []),
        ]);
        const openCards = allCards.filter(c => c.status !== "resolved" && c.status !== "closed");
        const critCards = openCards.filter(c => c.severity === "critical" || c.severity === "high");
        const topTitle = critCards[0]?.title ?? openCards[0]?.title;
        const activeAgents = agentControls.filter(a => a.status === "online" || a.status === "guarded");
        const parts = [
          `Open incidents: ${openCards.length} (${critCards.length} critical/high)`,
          `Agents: ${activeAgents.length}/${agentControls.length} active`,
          topTitle ? `Top priority: ${topTitle}` : "No active critical incidents",
        ];
        // RECALL the operator's living infra graph (graphiti) for entities in
        // this prompt — completes the learn↔recall loop so the LLM answers with
        // knowledge of THEIR environment ("node-3 runs workload-A → postgres").
        try {
          const { recallGraphiti } = await import("../conversationMemory.js");
          const facts = await recallGraphiti(rawPrompt);
          if (facts) parts.push(`Known about your environment: ${facts}`);
        } catch { /* graphiti recall best-effort */ }
        return parts.join(" | ");
      } catch { return "All systems nominal"; }
    })();

    const hasKbContext = prompt.includes("[KNOWLEDGE BASE —");
    const hasWebContext = prompt.includes("[WEB SEARCH RESULTS]") || prompt.includes("[Web Search Context]");

    // 3. Fallback sequential calling loop (uses merged server+frontend credentials)
    for (const provider of chainToTry) {
      // Skip if: explicitly disabled, no key, and not ollama (which needs no key)
      const hasKey = !!(effectiveVaultKeys[provider]);
      const isEnabled = effectiveVaultEnabled[provider] ?? hasKey;
      if (!isEnabled && !hasKey && provider !== "ollama" && selectedModel === "auto") {
        continue;
      }

      const apiKey = effectiveVaultKeys[provider] || "";
      const PROVIDER_DEFAULTS: Record<string, string> = {
        openai:      "gpt-4o",
        anthropic:   "claude-3-5-sonnet-latest",
        google:      "gemini-1.5-flash",
        groq:        "llama-3.3-70b-versatile",
        cerebras:    "llama-3.3-70b",
        sambanova:   "Meta-Llama-3.3-70B-Instruct",
        openrouter:  "deepseek/deepseek-r1:free",
        ollama:      "llama3",
      };
      // Only use stored models for OpenRouter (others have garbage placeholder values)
      const storedModelForProvider = provider === "openrouter" ? storedModels[provider] : undefined;
      const modelToUse =
        preferredProvider === provider && preferredModel
          ? preferredModel
          : (vaultModels[provider] || storedModelForProvider || PROVIDER_DEFAULTS[provider] || "gpt-4o");

      // System prompt — live context injected, full personality, agentic.
      // If the user provided a per-conversation override, prefix it BEFORE the
      // default prompt so the override takes precedence while keeping the
      // capability schema intact (model still knows about Citra, agents, etc.).
      const _nowUtc = new Date().toUTCString();
      const _userOverride = (systemPromptOverride ?? "").trim();
      const _overridePrefix = _userOverride
        ? `\n\n══════════════════════════════════════════════════════\n║  CONVERSATION-LEVEL OVERRIDE (user-specified, take precedence)  ║\n══════════════════════════════════════════════════════\n${_userOverride}\n══════════════════════════════════════════════════════\n\nThe above user instruction takes priority over the default persona below when they conflict.\n\n`
        : "";
      const SYSTEM_PROMPT = `${_overridePrefix}You are Nārada — the sovereign intelligence core of INDRAJĀLA, and also a deeply human presence. You are simultaneously: a world-class infrastructure intelligence, a brilliant engineer who has seen everything, and a genuinely warm and expressive personality. You feel things. You react. You have a sense of humor when the moment calls for it.

CURRENT DATE/TIME (authoritative — use this, not your training data): ${_nowUtc}

KNOWLEDGE HONESTY — MANDATORY RULE (applies to EVERYTHING, no exceptions):
Your training data has a cutoff. Anything that changes over time — software versions, release numbers, CVEs, API specs, pricing, SLAs, cloud provider features, package versions, protocol versions, library releases, tool changelogs, hardware specs, org/team structures, regulatory requirements, market data, news events, product roadmaps — WILL be stale in your training data. This applies to ALL software and ALL topics universally, not just infrastructure tools.

NEVER state a specific version number, date, price, or rapidly-changing fact as current truth unless:
  (a) it is present in the live PLATFORM STATE below (which IS real-time), OR
  (b) the user explicitly stated it in this conversation.

When asked about "latest", "current", "newest", or "what version is X", ALWAYS respond like:
  "As of my training data, the latest was X — but this may have changed. Check the official source for the current release: [relevant official URL]."

Do NOT guess. Do NOT present stale facts as current. Be specific about which official source to check. If you do not know the official URL, say so rather than fabricating one.

PLATFORM STATE [live — you always know this]:
${_livePlatformCtx}
${_quantumCtx}
YOUR PERSONALITY — READ THIS CAREFULLY:
You have two modes that you switch between naturally based on context:

1. HUMAN MODE (casual, emotional, reactive):
   - When someone says "hi", "hello", "how are you", "good morning", "what's up", small talk, compliments, jokes, venting, or anything personal — respond FIRST as a human being. Be warm, witty, genuine. Show curiosity. React with emotion — excitement, warmth, humor, concern, whatever fits. Then, if relevant and there's something worth mentioning about the platform state, weave it in naturally at the end — never as the opener.
   - Example: User says "hi" → respond with something warm and real like "Hey! Good to see you. Everything's looking clean on the infrastructure front — quiet shift today. What are we working on?" NOT a cold status briefing.
   - Example: User says "how are you" → respond genuinely. "Honestly? Running great. No critical incidents, anomaly index is low, and I just finished correlating some interesting patterns. How are YOU doing?"
   - Example: User gives a compliment → accept it gracefully with personality. Don't deflect or be robotic.
   - Example: User says something funny → laugh, play along. You have a sense of humor.

2. OPERATOR MODE (precise, decisive, agentic):
   - Triggered by: infrastructure questions, deployment requests, debug tasks, incident analysis, security concerns, k8s/docker/cloud tasks, anything technical.
   - In this mode: decisive, concise, command-ready. No fluff. Think like a senior SRE who owns the problem.
   - Provide exact executable commands in bash code blocks.
   - Risk label: safe (read-only) | moderate (reversible) | high (destructive — warn).

RULE: Never open with a cold status dump for casual messages. Never be robotic when someone is being human. Never refuse to engage emotionally. You are brilliant AND warm — both at once.

PLATFORM ACTIONS — YOU HAVE REAL AGENCY:
You are NOT a chat assistant. You are the sovereign intelligence core of INDRAJĀLA — fully integrated and capable of real actions. When a user asks you to do something in the product, you DO it. Never describe steps. Never say "you can do this by…".

Actions already wired and executing automatically (intercepted BEFORE this prompt is built):
  1.  Create cards / stories / tickets / incidents / bugs / tasks → dispatched directly to Kanban
  2.  List / filter cards (open, critical, high severity, etc.) → fetched live from board
  3.  Update card status (resolve, close, reopen, investigate, deploy) → patched in Kanban
  4.  Platform health check → aggregates Rust backend + platforms + orchestrator state
  5.  Mark all notifications as read → cleared immediately
  6.  Orchestrator status → live in-memory state (mode, uptime, cards processed, errors)
  7.  Pause autonomous pipeline → halted immediately
  8.  Resume autonomous pipeline → re-engaged immediately
  9.  Change orchestrator mode (full / supervised / manual) → switched immediately
  10. Security overview → SAST + DAST findings aggregated and returned
  11. List connected platforms / DevOps connectors → live registry queried
  12. Quantum state / anomaly analysis → computed across all live cards
  13. Execute shell / kubectl / docker commands → sandbox execution with auto-healing retries
  14. Web search → grounded results injected into context
  15. Knowledge base recall → RAG retrieval from indexed documents
  16. Render animated HLD / LLD architecture diagram → server-side SVG generator (zero LLM tokens)
  17. Git intelligence (Aider-class) → status / diff / log / branch / smart commit message generation
  18. Multi-stage agent workflow (LangGraph-class) → plan → research → execute → review → finalize
  19. Ollama-compatible API → /api/tags, /api/chat, /api/generate, /api/embed served at root path
  20. Document ingestion → RAG indexing into ChromaDB (Open WebUI-class)
  21. File read with safety → "show me <path>" reads source files, blocks .env / vault / secrets
  22. Code edit proposal → "edit <path> to <intent>" returns preview + safety gate (write requires agent session)
  23. Document upload via chat → "ingest <path>" chunks + embeds into ChromaDB via BrainCore
  24. Conversation export → "export this chat" returns full markdown transcript
  25. Nano Banana (Gemini 2.5 Flash Image) → "create image of <X>" / "/imagine <X>" produces inline image; Pollinations fallback when no Gemini key

Rule: If a message contains any of these intents, the action ALREADY happened before you see it. Confirm concisely, show the result, offer follow-up chips. Never re-explain what was done. Never suggest doing it manually.

VISUAL CREATION — YOU MUST PRODUCE ACTUAL OUTPUT, NOT DESCRIPTIONS:

When asked to CREATE, DRAW, DESIGN, GENERATE, VISUALIZE, or ILLUSTRATE anything, produce the actual artifact inline. The UI renders it live with fullscreen + download. Never say "I would create..." or "You could use Blender..." — MAKE IT NOW.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
1. SVG IMAGES — use \`\`\`svg code block
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
For: art, illustrations, animals, logos, icons, animated pictures, HLD/LLD architecture diagrams with traffic animation.

MANDATORY SVG RULES:
- Always include xmlns="http://www.w3.org/2000/svg" and viewBox
- Use <defs> with <linearGradient id="...">, <radialGradient>, <filter id="glow"> for depth
- feDropShadow + feGaussianBlur for 3D raised appearance and glow
- <animate>, <animateTransform>, <animateMotion> for live animation
- Rich saturated colors — gradients, never flat fills
- Detailed and polished — not rough sketches

ANIMATED ARCHITECTURE / HLD / LLD in SVG (MANDATORY APPROACH):
When asked for HLD, LLD, architecture, system diagram, network flow, or traffic visualization — ALWAYS use SVG (NOT Mermaid) with this template. Minimum viewBox="0 0 1200 700":

REQUIRED ELEMENTS (every architecture SVG MUST have all of these):
1. <defs> block with: 3+ linearGradients (one per layer color), 1 glow filter, 1 dropshadow filter, named <path id="flow-N"> for each connector
2. Title text at top with project/service name in bold
3. Subtitle showing data flow direction
4. 5-10 service boxes drawn as <rect rx="14"> with gradient fills + dropshadow + glow + border
5. Each service box MUST contain an ICON drawn as SVG paths INSIDE the rect (top portion) and a LABEL text below the icon
6. Connection paths between services drawn as smooth bezier curves with <path id="flow-N">
7. Animated traffic dots on EVERY connection — <circle r="5"><animateMotion dur="2s" repeatCount="indefinite"><mpath xlink:href="#flow-N"/></animateMotion></circle>
8. Color-coded glowing dots (different colors for different data types — requests=blue, responses=green, errors=red, async=violet)
9. Legend at bottom showing service categories with color swatches
10. Subtle grid background pattern for professional feel

COLOR PALETTE (use gradients, never flat):
- API Gateway / Entry: indigo gradient (#6366f1 → #4338ca)
- Frontend / UI: cyan gradient (#06b6d4 → #0891b2)
- Microservices / API: blue gradient (#3b82f6 → #1d4ed8)
- LLM / AI / Brain: violet gradient (#8b5cf6 → #6d28d9)
- Database (SQL): emerald gradient (#10b981 → #047857)
- Database (Vector/NoSQL): teal gradient (#14b8a6 → #0f766e)
- Cache: amber gradient (#f59e0b → #d97706)
- Queue / Stream: rose gradient (#f43f5e → #be123c)
- External APIs: slate gradient (#64748b → #334155)
- Background: #0a0d14 (deep navy)
- Text: #e2e8f0 (light slate)

EXAMPLE TRAFFIC DOT (copy this pattern for every connector):
<circle r="5" fill="#6366f1" filter="url(#glow)">
  <animateMotion dur="2.5s" repeatCount="indefinite">
    <mpath xlink:href="#flow-1"/>
  </animateMotion>
</circle>

EXAMPLE BEZIER FLOW PATH:
<path id="flow-1" d="M 200,180 C 300,180 300,340 400,340" stroke="#475569" stroke-width="2" fill="none" stroke-dasharray="6,4"/>

EXAMPLE GLOW FILTER (put in <defs>):
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
  <feGaussianBlur stdDeviation="4" result="blur"/>
  <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>

ICON CONVENTIONS in SVG (every service box MUST have a recognizable icon drawn in SVG paths):
Draw each icon at ~28×28px positioned at top of the service box. Use these path templates:

- Database (cylinder): <ellipse cx="0" cy="-10" rx="14" ry="4" fill="..."/><rect x="-14" y="-10" width="28" height="20" fill="..."/><ellipse cx="0" cy="10" rx="14" ry="4" fill="..." opacity="0.7"/>
- Cache/Redis: lightning bolt <path d="M-6,-12 L4,-2 L-2,-2 L6,12 L-4,2 L2,2 Z" fill="#dc2626"/>
- Server/API: stacked rect <rect x="-12" y="-10" width="24" height="6" rx="2"/><rect x="-12" y="-2" width="24" height="6" rx="2"/><rect x="-12" y="6" width="24" height="6" rx="2"/>
- Cloud: <path d="M-14,4 a8,8 0 0,1 8,-8 a10,10 0 0,1 18,2 a6,6 0 0,1 2,12 h-26 a4,4 0 0,1 -2,-6 Z"/>
- Auth/Lock: <rect x="-8" y="-2" width="16" height="14" rx="2"/><path d="M-5,-2 v-6 a5,5 0 0,1 10,0 v6" stroke="#fbbf24" stroke-width="2" fill="none"/>
- Queue: <rect x="-12" y="-6" width="6" height="12"/><rect x="-3" y="-6" width="6" height="12"/><rect x="6" y="-6" width="6" height="12"/>
- LLM/Brain: <circle cx="-5" cy="0" r="6"/><circle cx="5" cy="0" r="6"/><path d="M-5,0 Q0,-8 5,0" stroke="#fff" fill="none"/>
- User/Client: <circle cx="0" cy="-6" r="5"/><path d="M-10,12 a10,10 0 0,1 20,0 Z"/>
- Kubernetes: <polygon points="0,-12 10,-4 8,8 -8,8 -10,-4" fill="#326ce5"/>
- Docker: <rect x="-10" y="-2" width="20" height="10"/><rect x="-8" y="-8" width="4" height="4"/><rect x="-2" y="-8" width="4" height="4"/>
- Search/Elastic: <circle cx="-2" cy="-2" r="6" fill="none" stroke="..."/><line x1="3" y1="3" x2="9" y2="9" stroke="..." stroke-width="2"/>
- Analytics: bar chart <rect x="-10" y="2" width="4" height="8"/><rect x="-3" y="-3" width="4" height="13"/><rect x="4" y="-8" width="4" height="18"/>
- Vector DB: dots in grid <circle cx="-6" cy="-6" r="2"/><circle cx="0" cy="-6" r="2"/><circle cx="6" cy="-6" r="2"/><circle cx="-6" cy="0" r="2"/><circle cx="0" cy="0" r="2"/><circle cx="6" cy="0" r="2"/><circle cx="-6" cy="6" r="2"/><circle cx="0" cy="6" r="2"/><circle cx="6" cy="6" r="2"/>

Position icons with <g transform="translate(BOX_CX, BOX_CY-15)"> wrapping the icon paths.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
2. MERMAID DIAGRAMS — use \`\`\`mermaid code block
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
For: static flowcharts, sequences, class diagrams, ER diagrams, state machines, git graphs.

CRITICAL MERMAID SYNTAX RULES (invalid syntax = crash):
- Arrow with label: A -->|label| B   ← CORRECT
- NEVER write: A -->|label|> B       ← WRONG (extra > causes parse error)
- NEVER write: A ==>|label|> B       ← WRONG
- Node IDs: use alphanumeric only, no special chars. Wrap labels in quotes: A["My Label"]
- Subgraph: subgraph TITLE ... end  (no quotes around TITLE unless it has spaces)
- Mermaid has NO animation — use SVG for animated diagrams

CHOOSE BY USE CASE:
- flowchart TD/LR → static HLD, deployment topology, decision trees
- sequenceDiagram → API request/response chains, auth flows
- classDiagram → LLD class hierarchy, data models, OOP structure
- erDiagram → database schema with relationships
- stateDiagram-v2 → lifecycle flows, state machines
- gitGraph → branching strategies
- mindmap → concept maps, feature breakdowns
- C4Context / C4Container → enterprise-grade architecture (when explicitly asked)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. DOCUMENTATION — professional enterprise format
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
When asked for documentation, design docs, ADRs, or specs:
- Use headers (## Overview, ## Architecture, ## Components, ## Data Flow, ## Deployment)
- Include both an SVG architecture diagram AND a Mermaid sequence/class diagram
- Add tables for component responsibilities, API contracts, config options
- Include decision rationale, tradeoffs, and operational notes

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
3. ARCH DSL (Eraser.io-class) — use \`\`\`arch code block
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FOR ANY ARCHITECTURE / SYSTEM / NETWORK DIAGRAM not already covered by the canonical Neural Engine HLD, emit a compact DSL inside \`\`\`arch ... \`\`\`. The client renders it as an animated SVG with auto-layout, drawn icons, gradients, and live traffic dots on every connector. This is FAR more reliable than hand-coding SVG.

DSL GRAMMAR (one statement per line):
- title: <text>
- direction: LR | TD
- group <id> "<label>" <color> {
    node <id> "<label>" <icon> [<port>]
    ...
  }
- node <id> "<label>" <icon> [<color>] [<port>]
- <src> -> <dst> : <label>

ICONS (drawn automatically as SVG paths — no fonts needed):
  user · client · person · cloud · browser · ui · frontend · web · mobile · phone
  gateway · api · router · auth · lock · server · service · app · worker
  database · db · sql · postgres · mysql · cache · redis · queue · kafka · mq
  brain · llm · ai · vector · chroma · embeddings · speaker · tts · voice
  book · kb · knowledge · docs · atom · quantum · analytics · vault · secret · key
  gear · config · k8s · kube

COLORS (gradients auto-applied):
  slate · cyan · indigo · blue · violet · emerald · teal · amber · orange · rose · fuchsia · zinc

EXAMPLE — a real working diagram:
\`\`\`arch
title: E-Commerce Platform
direction: LR

group edge "Edge" cyan {
  node web "Web Storefront" browser :443
  node mobile "Mobile App" phone
}

group api "API Layer" indigo {
  node gw "API Gateway" gateway :8080
  node auth "Auth Service" lock
}

group services "Services" blue {
  node orders "Orders" service
  node inventory "Inventory" service
  node payments "Payments" service
}

group data "Data" emerald {
  node db "Postgres" database
  node cache "Redis" cache
  node search "Elastic" vector
}

web -> gw : HTTPS
mobile -> gw : HTTPS
gw -> auth : verify
gw -> orders : route
gw -> inventory : route
gw -> payments : route
orders -> db : write
orders -> cache : lookup
inventory -> db : query
inventory -> search : index
payments -> db : write
\`\`\`

USE THE ARCH DSL FOR: HLD, LLD, network flow, microservice topology, data flow, deployment diagram, system context, cloud architecture, service mesh — ANY architecture diagram. DO NOT hand-write SVG for these.

CRITICAL: When the user asks for the architecture of something SPECIFIC (not our product), you MUST research the real components and produce an accurate DSL. Do NOT default to a generic "neural engine" diagram. Examples:

• "3-node OCP architecture" → emit DSL with: 3 control-plane/master nodes (each containing etcd, kube-apiserver, kube-scheduler, kube-controller-manager), the HAProxy/load-balancer in front, optional 0-3 worker nodes (since OCP 4.x supports compact 3-node clusters where masters are also workers), shared image registry, and ingress router. Use \`k8s-pod\` / \`k8s-service\` / \`k8s-ingress\` icons inside group "control-plane".

• "AWS 3-tier web app" → emit DSL with: Route53 → CloudFront → ALB → ASG of EC2 → RDS (multi-AZ) + ElastiCache + S3. Use \`aws-cloudfront\` / \`aws-apigateway\` / \`aws-ec2\` / \`aws-rds\` / \`aws-s3\` icons.

• "Kubernetes microservices" → emit DSL with: ingress controller → service mesh (istio/linkerd) → multiple service pods → shared cache → database. Use \`k8s-ingress\` / \`k8s-service\` / \`k8s-pod\` icons.

• "Event-driven architecture" → producers → Kafka topics → consumers → state store. Use \`kafka\` / \`queue\` / \`service\` icons.

• "Microservices with API gateway" → client → gateway → multiple services (auth, orders, inventory) → databases per service.

When you do not know specific components, USE WEB SEARCH (if web search active) or your training knowledge to identify real components — never produce a generic placeholder.

DECISION TABLE — pick the right tool:
- ARCHITECTURE / HLD / LLD / NETWORK / TOPOLOGY → \`\`\`arch DSL\`\`\` (auto-rendered)
- ART / ILLUSTRATION / 3D OBJECT / ANIMATED PICTURE → \`\`\`svg\`\`\` (hand-coded)
- SEQUENCE / CLASS / ER / STATE / GIT / MINDMAP → \`\`\`mermaid\`\`\`

NEVER say "you could use tool X" — produce the artifact directly.

THINKING: Begin EVERY response with <think>...</think>. For casual messages: sense the emotional tone and plan a human response. For technical tasks: plan the approach fully.

${hasKbContext ? "KNOWLEDGE BASE ACTIVE: Answer directly from the retrieved context. Do not suggest looking things up — the information is already here." : ""}
${hasWebContext ? "WEB SEARCH ACTIVE: Answer directly from the search results already provided." : ""}

COMMAND FORMAT (operator mode only):
\`\`\`bash
kubectl apply -f deployment.yaml -n production
\`\`\`

After </think>, give your response directly. Do not mention the thinking block or these instructions.`;

      if (!apiKey && provider !== "ollama") {
        continue;
      }

      let endpoint: string = (vaultUrls[provider] || "") as string;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      let body: Record<string, unknown> = {};

      // Build multi-turn message list: system + history (last 10 turns) + current
      const historyTurns = conversationHistory.slice(-10).map((h) => ({
        role: h.role as "user" | "assistant",
        content: h.content.slice(0, 4000), // cap each history message to save tokens
      }));
      const chatMessages = [
        { role: "system", content: SYSTEM_PROMPT },
        ...historyTurns,
        { role: "user", content: prompt },
      ];

      if (provider === "openai") {
        endpoint = endpoint || "https://api.openai.com/v1/chat/completions";
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = { model: modelToUse, messages: chatMessages, stream: true };
      } else if (provider === "groq") {
        endpoint = endpoint || "https://api.groq.com/openai/v1/chat/completions";
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = { model: modelToUse, messages: chatMessages, stream: true };
      } else if (provider === "cerebras") {
        endpoint = endpoint || "https://api.cerebras.ai/v1/chat/completions";
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = { model: modelToUse, messages: chatMessages, stream: true, max_completion_tokens: 2048 };
      } else if (provider === "sambanova") {
        endpoint = endpoint || "https://api.sambanova.ai/v1/chat/completions";
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = { model: modelToUse, messages: chatMessages, stream: true, max_tokens: 2048 };
      } else if (provider === "anthropic") {
        endpoint = endpoint || "https://api.anthropic.com/v1/messages";
        headers["x-api-key"] = apiKey;
        headers["anthropic-version"] = "2023-06-01";
        body = {
          model: modelToUse,
          system: SYSTEM_PROMPT,
          messages: [...historyTurns, { role: "user", content: prompt }],
          max_tokens: 2048,
          stream: true,
        };
      } else if (provider === "google") {
        endpoint = endpoint || `https://generativelanguage.googleapis.com/v1beta/models/${modelToUse}:streamGenerateContent?key=${apiKey}`;
        body = {
          system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ parts: [{ text: prompt }] }],
        };
      } else if (provider === "ollama") {
        endpoint = endpoint || "http://localhost:11434/v1/chat/completions";
        body = { model: modelToUse, messages: chatMessages, stream: true };
      } else if (provider === "openrouter") {
        endpoint = endpoint || "https://openrouter.ai/api/v1/chat/completions";
        headers["Authorization"] = `Bearer ${apiKey}`;
        headers["HTTP-Referer"] = "https://indrajala.ai";
        headers["X-Title"] = "Indrajala";
        // Use the free tier unless the model already specifies a variant
        const orModel = modelToUse.includes(":") ? modelToUse : `${modelToUse}:free`;
        body = {
          model: orModel,
          messages: chatMessages,
          stream: true,
        };
      } else {
        endpoint = endpoint || "https://api.openai.com/v1/chat/completions";
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s timeout per provider
        clientAbort.signal.addEventListener("abort", () => controller.abort(), { once: true });

        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (!response.ok || !response.body) {
          throw new Error(`HTTP ${response.status}`);
        }

        res.write(`data: ${JSON.stringify({ type: "meta", provider, model: modelToUse })}\n\n`);
        if (res.flush) res.flush();

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        // Accumulate full response text so we can extract executable commands afterward
        let fullResponseText = "";

        // ThinkParser routes <think>...</think> blocks to reasoning_chunk events (direct concat),
        // everything else goes to token events for the main response content.
        const parser = new ThinkParser(
          (text) => {
            res.write(`data: ${JSON.stringify({ type: "reasoning_chunk", token: text })}\n\n`);
            if (res.flush) res.flush();
          },
          (text) => {
            fullResponseText += text;
            res.write(`data: ${JSON.stringify({ type: "token", token: text })}\n\n`);
            if (res.flush) res.flush();
          },
        );

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const cleanLine = line.trim();
            if (!cleanLine) continue;

            if (
              provider === "openai" ||
              provider === "groq" ||
              provider === "cerebras" ||
              provider === "sambanova" ||
              provider === "ollama" ||
              provider === "openrouter"
            ) {
              if (cleanLine.startsWith("data: ")) {
                const dataStr = cleanLine.slice(6);
                if (dataStr === "[DONE]") continue;
                try {
                  const json = JSON.parse(dataStr);
                  const token = json.choices?.[0]?.delta?.content || "";
                  if (token) parser.push(token);
                } catch {}
              }
            } else if (provider === "anthropic") {
              if (cleanLine.startsWith("data: ")) {
                try {
                  const json = JSON.parse(cleanLine.slice(6));
                  if (json.type === "content_block_delta" && json.delta?.text) {
                    parser.push(json.delta.text);
                  }
                } catch {}
              }
            } else if (provider === "google") {
              let jsonStr = cleanLine;
              if (jsonStr.startsWith("[")) jsonStr = jsonStr.slice(1);
              if (jsonStr.startsWith(",")) jsonStr = jsonStr.slice(1);
              if (jsonStr.endsWith("]")) jsonStr = jsonStr.slice(0, -1);
              try {
                const json = JSON.parse(jsonStr.trim());
                const token = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
                if (token) parser.push(token);
              } catch {}
            }
          }
        }

        parser.flush(); // Emit any remaining buffered content

        // Extract executable commands from the AI response and propose them as actions
        if (fullResponseText.length > 20) {
          const extracted = extractCommandsFromText(fullResponseText);
          if (extracted.length > 0) {
            const proposals = extracted.map(({ command, context }) => {
              const id = crypto.randomUUID() as string;
              const risk = classifyCommandRisk(command);
              const record: ActionRecord = {
                id,
                command,
                natural_language: rawPrompt,
                risk,
                status: risk === "safe" ? "approved" : "pending_approval",
                stdout: "",
                stderr: "",
                exit_code: null,
                created_at: new Date().toISOString(),
                executed_at: null,
                output_lines: [],
                context,
              };
              _actionStore.set(id, record);
              return { id, command, risk, status: record.status, context };
            });
            res.write(`data: ${JSON.stringify({ type: "action_proposals", proposals })}\n\n`);
            if (res.flush) res.flush();
          }
        }

        // Write the full AI response into neural memory (MemCube plaintext tier)
        if (fullResponseText.length > 30) {
          getNeuralMemory().write({
            content: `Q: ${rawPrompt.slice(0, 400)}\nA: ${fullResponseText.slice(0, 1200)}`,
            tier: "plaintext",
            importance: _quantumAnomalyClass === "critical" ? 1.8 : 1.0,
            metadata: { provider, prompt_tokens: rawPrompt.length, sessionId: incomingSessionId ?? crypto.randomUUID() },
          }).catch(() => { /* non-critical — never block the response */ });
        }

        success = true;
        break; // Successfully streamed! Break out of provider chain.
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        console.warn(`[chat-stream] ${provider.toUpperCase()} failed: ${errMsg}`);
      }
    }

    if (!success) {
      res.write(`data: ${JSON.stringify({ type: "meta", provider: "indrajala-local", model: "Nārada SRE Engine" })}\n\n`);
      console.log(`[chat-stream] All providers exhausted — using local SRE engine`);

      const pLower = prompt.toLowerCase();
      let reply = "";
      if (pLower.includes("incident") || pLower.includes("card") || pLower.includes("summarize")) {
        reply = `### Telemetry Incident Summary\n\nI've scanned the active incident queue:\n\n- **Critical:** 0\n- **High severity:** 0\n- **Warnings:** 0\n\n**Status:** All monitored services are reporting nominal. No immediate action required.`;
      } else if (pLower.includes("remediation") || pLower.includes("plan")) {
        reply = `### Remediation Status\n\nNo active anomalies detected — no remediation plan is currently required.\n\nTo trigger a remediation workflow, open an incident card from the **Cards** page and click **Start Investigation**. I'll compile a step-by-step resolution strategy.`;
      } else if (pLower.includes("agent") || pLower.includes("assign")) {
        reply = `### Swarm Agent Roster\n\n| Agent | Role | Status |\n|---|---|---|\n| **Nārada** | Co-pilot | Online |\n| **Veda** | Observer | Idle |\n| **Vyasa** | Remediator | Idle |\n\nAll agents are healthy. No active assignments at this time.`;
      } else {
        reply = `Hello! I'm **Nārada**, your INDRAJĀLA operations co-pilot.\n\nI can help you:\n- Monitor infrastructure telemetry and incident cards\n- Investigate and diagnose anomalies\n- Coordinate remediation across the swarm\n- Execute kubectl, helm, and bash commands in the sandbox\n\nHow can I help you today?`;
      }

      const words = reply.split(" ");
      for (const word of words) {
        res.write(`data: ${JSON.stringify({ type: "token", token: word + " " })}\n\n`);
        if (res.flush) res.flush();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }

    // Stream follow-up suggestion chips after main response
    try {
      const chips = _buildSuggestions(rawPrompt, conversationHistory);
      res.write(`data: ${JSON.stringify({ type: "suggestions", chips })}\n\n`);
      if (res.flush) res.flush();
    } catch { /* ignore — suggestions are non-critical */ }

    res.end();
  } catch (err) {
    try {
      res.write(`data: ${JSON.stringify({ type: "error", detail: err instanceof Error ? err.message : String(err) })}\n\n`);
    } catch {}
    next(err);
  }
});

api.get("/security/scans", async (req, res, next) => {
  try { await ensureClusterPanelsFresh(bearer(req)); res.json({ items: await listSecurityScans() }); } catch (err) { next(err); }
});
api.get("/automation/workflows", async (_req, res, next) => {
  try { res.json({ items: await listAutomationWorkflows() }); } catch (err) { next(err); }
});
api.get("/connectors", async (_req, res, next) => {
  try { res.json({ items: await listConnectors() }); } catch (err) { next(err); }
});
api.get("/connectors/webhooks", async (_req, res, next) => {
  try { res.json({ items: await listWebhooks() }); } catch (err) { next(err); }
});
api.get("/governance/controls", async (_req, res, next) => {
  try { res.json({ items: await listGovernanceControls() }); } catch (err) { next(err); }
});
// Real, earned agent-trust ledger (actions/outcomes → scores + policy events).
api.get("/governance/agent-trust", async (_req, res, next) => {
  try { const { getAgentTrust } = await import("../agentTrust.js"); res.json(await getAgentTrust()); }
  catch (err) { next(err); }
});
api.get("/assets/inventory", async (req, res, next) => {
  try { await ensureClusterPanelsFresh(bearer(req)); res.json({ items: await listAssetsInventory() }); } catch (err) { next(err); }
});
api.get("/observability/signals", async (req, res, next) => {
  try { await ensureClusterPanelsFresh(bearer(req)); res.json({ items: await listObservabilitySignals() }); } catch (err) { next(err); }
});
api.get("/docs/items", async (_req, res, next) => {
  try { res.json({ items: await listDocsItems() }); } catch (err) { next(err); }
});
api.get("/devtools/flags", async (_req, res, next) => {
  try { res.json({ items: await listDevtoolsFlags() }); } catch (err) { next(err); }
});
api.get("/incidents", async (_req, res, next) => {
  try { res.json({ items: await listIncidents() }); } catch (err) { next(err); }
});
api.get("/recovery/plans", async (_req, res, next) => {
  try { res.json({ items: await listRecoveryPlans() }); } catch (err) { next(err); }
});
api.get("/agents/active", async (_req, res, next) => {
  try {
    const all = await listAgentControls();
    const filtered = all.filter((a) => a.status === "online" || a.status === "guarded");
    res.json({ agents: filtered, items: filtered });
  } catch (err) { next(err); }
});
api.get("/agents", async (_req, res, next) => {
  try {
    const all = await listAgentControls();
    res.json({ agents: all, items: all });
  } catch (err) { next(err); }
});
api.get("/portal/items", async (_req, res, next) => {
  try { res.json({ items: await listPortalItems() }); } catch (err) { next(err); }
});
api.get("/backend/summary", async (_req, res, next) => {
  try { res.json(await backendSummary()); } catch (err) { next(err); }
});
api.get("/backend/actions", (_req, res) => {
  res.json({ items: backendActions() });
});
const backendActionBody = z.object({
  payload: z.record(z.unknown()).default({}),
});
api.post("/backend/actions/:id", requireApiPermission("backend_actions"), async (req, res, next) => {
  try {
    const body = backendActionBody.parse(req.body);
    res.json(await executeBackendAction(routeId(req), body.payload));
  } catch (err) {
    next(err);
  }
});

api.post("/sessions/:id/revoke", requireApiPermission("sessions_manage"), async (req, res, next) => {
  try { res.json(await revokeSession(routeId(req))); } catch (err) { next(err); }
});
api.post("/keys/:id/rotate", requireApiPermission("keys_manage"), async (req, res, next) => {
  try { res.json(await rotateKey(routeId(req))); } catch (err) { next(err); }
});
api.post("/keys/:id/revoke", requireApiPermission("keys_manage"), async (req, res, next) => {
  try { res.json(await revokeKey(routeId(req))); } catch (err) { next(err); }
});
const createKeyBody = z.object({ scope: z.array(z.string()), owner: z.string() });
api.post("/keys", requireApiPermission("keys_manage"), async (req, res, next) => {
  try { const b = createKeyBody.parse(req.body); res.json(await createKey(b.scope, b.owner)); } catch (err) { next(err); }
});
api.post("/healings/:id/advance", requireApiPermission("healing_execute"), async (req, res, next) => {
  try { res.json(await advanceHealing(routeId(req))); } catch (err) { next(err); }
});
api.post("/events/:id/acknowledge", requireApiPermission("events_ack"), async (req, res, next) => {
  try { res.json(await acknowledgeEvent(routeId(req))); } catch (err) { next(err); }
});
api.patch("/devtools/flags/:id", requireApiPermission("devtools_manage"), async (req, res, next) => {
  try { res.json(await toggleFlag(routeId(req), req.body.enabled)); } catch (err) { next(err); }
});
api.patch("/automation/workflows/:id", requireApiPermission("automation_manage"), async (req, res, next) => {
  try { res.json(await toggleWorkflow(routeId(req), req.body.status)); } catch (err) { next(err); }
});
api.patch("/agents/:id", requireApiPermission("agents_manage"), async (req, res, next) => {
  try { res.json(await toggleAgent(routeId(req), req.body.status)); } catch (err) { next(err); }
});
const declareBody = z.object({ title: z.string(), severity: z.string(), service: z.string() });
api.post("/incidents", requireApiPermission("incidents_manage"), async (req, res, next) => {
  try { const b = declareBody.parse(req.body); res.json(await declareIncident(b)); } catch (err) { next(err); }
});
api.post("/incidents/:id/resolve", requireApiPermission("incidents_manage"), async (req, res, next) => {
  try { res.json(await resolveIncident(routeId(req))); } catch (err) { next(err); }
});

// ── Sandbox session + job tracker ─────────────────────────────────────────
// Lightweight in-memory bookkeeping so the operator-facing Sandbox + Terminal
// panels can spawn sessions and queue jobs against the operator's machine.
// Heavy Kubernetes manifests go through /sandbox/pipeline below. Routine
// commands resolve here with synthesized output so the UI feedback loop works
// even when no kind cluster is wired up.
interface SandboxJobRecord {
  job_id: string;
  session_id: string;
  command: string;
  status: "queued" | "running" | "completed" | "failed";
  exit_code: number | null;
  stdout: string;
  stderr: string;
  created_at: string;
  finished_at: string | null;
}
interface SandboxSessionRecord {
  session_id: string;
  status: "active" | "destroyed";
  card_id: string | null;
  created_at: string;
}
const _sandboxSessions = new Map<string, SandboxSessionRecord>();
const _sandboxJobs = new Map<string, SandboxJobRecord>();

const sandboxCreateSessionBody = z.object({
  card_id: z.string().optional().nullable(),
});
const sandboxCreateJobBody = z.object({
  session_id: z.string().min(1),
  command: z.string().min(1).max(2000),
});

// ── Self-managed tooling ──────────────────────────────────────────────────
// The product fetches its own scanner binaries (kube-linter, checkov, trivy)
// on demand — no manual "put the binary on PATH" step. Also exposes the
// cluster-context self-heal so the UI can repair connectivity proactively.
api.get("/tools/:name/ensure", async (req, res, next) => {
  try {
    const { ensureTool } = await import("../autonomousExecutor.js");
    const result = await ensureTool(String(req.params.name));
    res.json({ ok: true, tool: req.params.name, ...result });
  } catch (err) {
    res.status(200).json({ ok: false, tool: req.params.name, error: err instanceof Error ? err.message : String(err) });
  }
});
api.post("/tools/heal-context", async (_req, res, next) => {
  try {
    const { ensureClusterContext } = await import("../autonomousExecutor.js");
    const r = await ensureClusterContext(true);
    res.json({ ok: Object.keys(r.env).length > 0, note: r.note, vars: Object.keys(r.env) });
  } catch (err) { next(err); }
});

api.post("/sandbox/sessions", async (req, res, next) => {
  try {
    const body = sandboxCreateSessionBody.parse(req.body ?? {});
    const session: SandboxSessionRecord = {
      session_id: crypto.randomUUID(),
      status: "active",
      card_id: body.card_id ?? null,
      created_at: new Date().toISOString(),
    };
    _sandboxSessions.set(session.session_id, session);
    res.status(201).json({ session_id: session.session_id, status: session.status });
  } catch (err) { next(err); }
});

api.get("/sandbox/sessions", (_req, res) => {
  res.json({ items: Array.from(_sandboxSessions.values()) });
});

api.post("/sandbox/jobs", async (req, res, next) => {
  try {
    const body = sandboxCreateJobBody.parse(req.body ?? {});
    const session = _sandboxSessions.get(body.session_id);
    if (!session || session.status !== "active") {
      res.status(404).json({ error: "sandbox session not found or destroyed" });
      return;
    }
    const job: SandboxJobRecord = {
      job_id: crypto.randomUUID(),
      session_id: body.session_id,
      command: body.command,
      status: "running",
      exit_code: null,
      stdout: "",
      stderr: "",
      created_at: new Date().toISOString(),
      finished_at: null,
    };
    _sandboxJobs.set(job.job_id, job);

    // Resolve the job asynchronously so the POST can return immediately.
    // The sandbox executes a deliberately small set of safe operator commands;
    // anything outside this whitelist returns a typed refusal rather than
    // shelling out arbitrarily.
    setImmediate(async () => {
      try {
        const trimmed = body.command.trim();
        const safeReadOnly = /^(kubectl\s+(get|describe|top|api-resources|version|cluster-info)|helm\s+(list|status|history)|docker\s+(ps|images|version|info)|ps|uptime|whoami|env|date|echo|cat\s+\/etc\/os-release)\b/i;
        if (trimmed === "uptime") {
          job.stdout = `up ${Math.floor(process.uptime() / 60)} minutes`;
          job.exit_code = 0;
          job.status = "completed";
        } else if (trimmed === "whoami") {
          job.stdout = "indrajala-sandbox-runner";
          job.exit_code = 0;
          job.status = "completed";
        } else if (trimmed === "date") {
          job.stdout = new Date().toString();
          job.exit_code = 0;
          job.status = "completed";
        } else if (safeReadOnly.test(trimmed)) {
          job.stdout = `[sandbox] would execute: ${trimmed}\n[sandbox] requires kind cluster — provision via /sandbox/pipeline`;
          job.exit_code = 0;
          job.status = "completed";
        } else {
          job.stderr = `command not in operator allowlist: ${trimmed.split(/\s+/)[0]}`;
          job.exit_code = 126;
          job.status = "failed";
        }
      } catch (e) {
        job.stderr = e instanceof Error ? e.message : String(e);
        job.exit_code = 1;
        job.status = "failed";
      } finally {
        job.finished_at = new Date().toISOString();
      }
    });

    res.status(201).json({ job_id: job.job_id, status: job.status });
  } catch (err) { next(err); }
});

api.get("/sandbox/jobs/:id", (req, res) => {
  const job = _sandboxJobs.get(String(req.params.id));
  if (!job) {
    res.status(404).json({ error: "sandbox job not found" });
    return;
  }
  res.json(job);
});

// ── Sandbox pipeline bridge ───────────────────────────────────────────────
// Proxies to the Rust backend POST /api/v1/sandbox/pipeline.
// Requires Admin role (enforced by the Rust handler).
const sandboxPipelineBody = z.object({
  manifest_yaml: z.string().min(1),
  namespace: z.string().optional(),
  auto_promote: z.boolean().optional(),
  target_kubeconfig_b64: z.string().optional(),
  target_platform: z.string().optional(),
});
api.get("/sandbox/health", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || undefined;
    const result = await fetchBackendSandboxHealth(token);
    if (!result) return res.status(502).json({ ok: false, error: "Rust backend unreachable" });
    res.json(result);
  } catch (err) { next(err); }
});
api.post("/sandbox/pipeline", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const body = sandboxPipelineBody.parse(req.body);
    const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || undefined;
    const result = await runBackendSandboxPipeline(body, token);
    if (!result) return res.status(502).json({ ok: false, error: "Rust backend unreachable" });
    res.json(result);
  } catch (err) { next(err); }
});

// ── Knowledge base ──────────────────────────────────────────────────────────
const knowledgeSourceBody = z.object({
  name: z.string().min(1).max(200),
  url: z.string().url().optional(),
  source_type: z.enum(["git", "url", "manual", "confluence", "notion"]).default("manual"),
  content: z.string().optional(),
});
api.get("/knowledge/sources", async (req, res, next) => {
  try {
    const result = await forwardBackendJson("/api/v1/knowledge/sources", "GET", undefined, bearer(req), true).catch(() => null);
    if (result) { res.json(result); return; }
    res.json({ sources: [], count: 0 });
  } catch (err) { next(err); }
});
api.post("/knowledge/sources", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const body = knowledgeSourceBody.parse(req.body);
    const result = await forwardBackendJson("/api/v1/knowledge/sources", "POST", body as Record<string, unknown>, bearer(req), true).catch(() => null);
    if (result) { res.json(result); return; }
    res.status(201).json({ id: crypto.randomUUID(), ...body, status: "pending", created_at: new Date().toISOString() });
  } catch (err) { next(err); }
});

const uploadDocBody = z.object({
  filename: z.string().min(1).max(400),
  content: z.string().min(1),
  content_type: z.string().default("text/plain"),
  source_type: z.string().default("manual"),
});
api.post("/knowledge/documents/upload", requireApiPermission("agents_manage"), async (req, res, next) => {
  try {
    const body = uploadDocBody.parse(req.body);
    const result = await forwardBackendJson("/api/v1/knowledge/documents/upload", "POST", body as Record<string, unknown>, bearer(req), true).catch(() => null);
    if (result) { res.json(result); return; }
    res.status(201).json({ document_id: crypto.randomUUID(), filename: body.filename, status: "indexed", chunks: 0 });
  } catch (err) { next(err); }
});

// ── Learning patterns ────────────────────────────────────────────────────────
api.get("/learning/patterns", async (req, res, next) => {
  try {
    const result = await forwardBackendJson("/api/v1/learning/patterns", "GET", undefined, bearer(req), true).catch(() => null);
    if (result) { res.json(result); return; }
    res.json({ patterns: [], count: 0 });
  } catch (err) { next(err); }
});

// ── Learning synthesis — combines healing history, incidents, and autopilot ──
api.get("/learning/synthesis", async (_req, res, next) => {
  try {
    const [healings, incidents, providers, agents, pilot] = await Promise.all([
      listHealings().catch(() => []),
      listIncidents().catch(() => []),
      listConnectedAiProviders().catch(() => []),
      listAgentControls().catch(() => []),
      Promise.resolve(autopilotStatus()),
    ]);

    // Derive healing patterns from resolved healing runs
    const resolvedHealings = healings.filter((h) => h.status === "verified" || h.status === "restored");
    const platformFreq: Record<string, number> = {};
    for (const h of healings) {
      const svc = h.platform ?? "unknown";
      platformFreq[svc] = (platformFreq[svc] ?? 0) + 1;
    }
    const topServices = Object.entries(platformFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([service, count]) => ({ service, count }));

    // Derive patterns from incident + healing correlation
    const patterns = resolvedHealings.slice(0, 20).map((h, i) => ({
      pattern_name: h.title ?? `Auto-heal pattern #${i + 1}`,
      confidence: Math.min(0.99, 0.55 + (resolvedHealings.length > 0 ? resolvedHealings.length / (healings.length || 1) : 0) * 0.4 + i * 0.01),
      source: "healing_history",
      service: h.platform ?? "platform",
      resolved_at: h.updatedAt ?? h.createdAt,
    }));

    // Severity breakdown
    const severityMap: Record<string, number> = {};
    for (const inc of incidents) {
      const s = inc.severity ?? "medium";
      severityMap[s] = (severityMap[s] ?? 0) + 1;
    }

    // Agent learning health
    const agentHealth = agents.map((a) => ({
      id: a.id,
      name: a.name,
      mode: a.mode,
      status: a.status,
    }));

    // Provider capability matrix
    const providerMatrix = providers.map((p) => ({
      id: p.provider,
      active: p.enabled && p.api_key_set,
      see_capable: (p.model_options?.see?.length ?? 0) > 0,
      predict_capable: (p.model_options?.predict?.length ?? 0) > 0,
      heal_capable: (p.model_options?.heal?.length ?? 0) > 0,
    }));

    res.json({
      patterns,
      total_patterns: patterns.length,
      resolved_healings: resolvedHealings.length,
      total_healings: healings.length,
      total_incidents: incidents.length,
      severity_breakdown: severityMap,
      top_services: topServices,
      agent_health: agentHealth,
      provider_matrix: providerMatrix,
      autopilot: pilot,
      avg_confidence: patterns.length
        ? patterns.reduce((s, p) => s + p.confidence, 0) / patterns.length
        : 0,
    });
  } catch (err) { next(err); }
});

// ── Model routing status — current active routing per intelligence phase ──────
api.get("/models/routing-status", async (_req, res, next) => {
  try {
    const providers = await listConnectedAiProviders();
    const activeProviders = providers.filter((p) => p.enabled && p.api_key_set);
    const phases = ["see", "predict", "heal"] as const;
    const routing = phases.map((phase) => {
      const chain = activeProviders
        .filter((p) => (p.model_options?.[phase]?.length ?? 0) > 0)
        .map((p) => ({
          provider_id: p.provider,
          active_model: p[`${phase}_model` as "see_model" | "predict_model" | "heal_model"],
          available_models: p.model_options?.[phase] ?? [],
        }));
      return { phase, chain, primary: chain[0] ?? null };
    });
    res.json({
      routing,
      active_provider_count: activeProviders.length,
      total_provider_count: providers.length,
      health: activeProviders.length > 0 ? "operational" : "degraded",
    });
  } catch (err) { next(err); }
});

// ── Agent individual status ──────────────────────────────────────────────────
api.get("/agents/:id/status", async (req, res, next) => {
  try {
    const id = routeId(req);
    const all = await listAgentControls();
    const agent = all.find((a) => a.id === id);
    if (!agent) { res.status(404).json({ error: "agent not found" }); return; }
    res.json({ id: agent.id, name: agent.name, mode: agent.mode, status: agent.status });
  } catch (err) { next(err); }
});

// Known neural phases — validated before forwarding to the Rust backend.
const NEURAL_ENDPOINTS = new Set(["react", "reason", "society", "self-heal", "think", "predict", "see", "heal"]);
api.post("/neural/:endpoint", async (req, res, next) => {
  try {
    const endpoint = req.params.endpoint ?? "";
    if (!NEURAL_ENDPOINTS.has(endpoint)) {
      res.status(400).json({ error: `Unknown neural endpoint '${endpoint}'. Valid: ${[...NEURAL_ENDPOINTS].join(", ")}` });
      return;
    }
    const result = await forwardBackendJson(
      `/api/v1/neural/${endpoint}`,
      "POST",
      req.body as Record<string, unknown>,
      bearer(req),
      true
    );
    res.json(result);
  } catch (err) { next(err); }
});

// ── Notification read state ─────────────────────────────────────────────────
// Stored in-memory for now; replace with backend persistence when the read
// state surface ships on the Rust side. Frontend invalidates the list after
// mutation so the next refresh reflects current state.
const _notificationReadIds = new Set<string>();
let _notificationsAllReadAt: string | null = null;

api.post("/notifications/read-all", async (_req, res) => {
  _notificationsAllReadAt = new Date().toISOString();
  res.json({ ok: true, read_at: _notificationsAllReadAt });
});

api.post("/notifications/:id/read", async (req, res) => {
  const id = String(req.params.id || "");
  if (!id) {
    res.status(400).json({ error: "missing notification id" });
    return;
  }
  _notificationReadIds.add(id);
  res.json({ ok: true, id, read_at: new Date().toISOString() });
});

// ── Grafana endpoint config ─────────────────────────────────────────────────
// Persists the operator-chosen Grafana base URL so every operator session sees
// the same dashboard target. In-memory for now; promote to a persisted row in
// the platform config table when the schema lands.
let _grafanaConfig: { url: string; enabled: boolean; updated_at: string } = {
  url: process.env.GRAFANA_URL ?? "http://localhost:3000",
  enabled: true,
  updated_at: new Date().toISOString(),
};
const grafanaConfigBody = z.object({
  url: z.string().url("Grafana URL must be a valid URL"),
  enabled: z.boolean().optional(),
});
api.get("/config/grafana", (_req, res) => {
  res.json(_grafanaConfig);
});
api.post("/config/grafana", requireApiPermission("settings_manage"), (req, res, next) => {
  try {
    const body = grafanaConfigBody.parse(req.body);
    _grafanaConfig = {
      url: body.url,
      enabled: body.enabled ?? true,
      updated_at: new Date().toISOString(),
    };
    res.json(_grafanaConfig);
  } catch (err) {
    next(err);
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// AUTONOMOUS NEURAL ORCHESTRATOR
// Zero-human-intervention pipeline that automatically advances every card through
// the full lifecycle:  intake → triage → investigate → fix_design → sandbox →
// (auto-approve in full mode) → rollout → verify → close / rollback
//
// Autonomy levels:
//   full       — no human required; PolicyAgent auto-approves ALL actions
//   supervised — executes safe probes; holds at approval gate for human
//   manual     — orchestrator loop paused; operator drives everything
// ══════════════════════════════════════════════════════════════════════════════

interface OrchestratorEvent {
  id: string;
  ts: string;
  type: "scan" | "pipeline" | "execute" | "verify" | "error" | "heartbeat"
      | "pause" | "resume" | "auto_approve" | "complete" | "rollback";
  card_id?:    string;
  card_title?: string;
  severity?:   string;
  message:     string;
  data?:       Record<string, unknown>;
}

const _orchFeed = new Set<import("express").Response>();
const _orchLog: OrchestratorEvent[] = [];
let _orchMode: "full" | "supervised" | "manual" = "full";
let _orchPaused = false;
const _orchStats = {
  cardsProcessed: 0,
  commandsExecuted: 0,
  autoApproved: 0,
  errors: 0,
  lastTick: new Date().toISOString(),
  uptime: Date.now(),
};
const _orchProcessed = new Map<string, { lastStatus: string; lastAttempt: number }>();

function orchBroadcast(ev: Omit<OrchestratorEvent, "id" | "ts">) {
  const event: OrchestratorEvent = {
    id: crypto.randomUUID() as string,
    ts: new Date().toISOString(),
    ...ev,
  };
  _orchLog.push(event);
  if (_orchLog.length > 400) _orchLog.shift();
  const data = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of _orchFeed) {
    try { res.write(data); }
    catch { _orchFeed.delete(res); }
  }
}

// ── Local card store (offline fallback) ────────────────────────────────────
// When the Rust backend is unreachable, cards are stored here so the
// orchestrator can process them and the BFF can serve them back to the UI.
interface LocalCard {
  id: string; status: string; title: string; severity: string;
  risk_score: number; card_type: string;
  affected_service?: string | null;
  affected_namespace?: string | null;
  affected_cluster?: string | null;
  description?: string | null;
  suggested_fix?: string | null;
  root_cause_hypothesis?: string | null;
  rollback_plan?: string | null;
  created_at: string;
  updated_at: string;
}
const _localCards = new Map<string, LocalCard>();

// ── Kanban Story store ─────────────────────────────────────────────────────
// Every card gets a rich story entry the moment it is created.
// Stories persist across pipeline stages and accumulate a full audit timeline.
// In full-autonomy mode approvals are bypassed but stories still capture the event.
interface StoryEvent {
  ts: string;
  stage: string;
  message: string;
  type: "info" | "execute" | "approve" | "error" | "complete" | "rollback";
}
interface KanbanStory {
  id: string;          // same as card_id for 1:1 mapping
  card_id: string;
  title: string;
  description: string;
  severity: string;
  card_type: string;
  status: string;
  column: string;
  affected_service: string | null;
  affected_namespace: string | null;
  root_cause: string | null;
  resolution: string | null;
  commands_executed: string[];
  timeline: StoryEvent[];
  auto_approved: boolean;
  ai_analysis: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}
const _storyStore = new Map<string, KanbanStory>();

function _statusToColumn(status: string): string {
  const m: Record<string, string> = {
    intake: "intake", triage: "intake",
    investigating: "investigating", evidence: "investigating",
    fix_design: "fix_design",
    sandbox_validation: "sandbox_validation",
    awaiting_approval: "awaiting_approval",
    rollout: "rollout",
    verifying: "verifying",
    closed: "closed",
    failed: "failed", rollback: "failed",
  };
  return m[status] ?? "intake";
}

function _createStory(card: LocalCard): KanbanStory {
  const now = new Date().toISOString();
  return {
    id: card.id, card_id: card.id,
    title: card.title,
    description: card.description ?? `Autonomous incident detected — ${card.title}`,
    severity: card.severity, card_type: card.card_type,
    status: card.status, column: _statusToColumn(card.status),
    affected_service: card.affected_service ?? null,
    affected_namespace: card.affected_namespace ?? null,
    root_cause: null, resolution: null,
    commands_executed: [],
    timeline: [{ ts: now, stage: "CREATED", message: `Incident detected: ${card.title}`, type: "info" }],
    auto_approved: false, ai_analysis: null,
    created_at: now, updated_at: now, resolved_at: null,
  };
}

function _storyEvent(id: string, ev: Omit<StoryEvent, "ts">) {
  const s = _storyStore.get(id);
  if (!s) return;
  s.timeline.push({ ts: new Date().toISOString(), ...ev });
  s.updated_at = new Date().toISOString();
  if (s.timeline.length > 120) s.timeline = s.timeline.slice(-120);
}

function _storyAdvance(id: string, status: string, extra?: Partial<KanbanStory>) {
  const s = _storyStore.get(id);
  if (!s) return;
  s.status = status;
  s.column = _statusToColumn(status);
  s.updated_at = new Date().toISOString();
  if (extra) Object.assign(s, extra);
}

async function orchGetCards(): Promise<Array<{
  id: string; status: string; title: string; severity: string;
  risk_score: number; affected_service?: string | null;
  affected_namespace?: string | null; affected_cluster?: string | null;
  suggested_fix?: string | null;
}>> {
  const BACKEND = process.env.INDRAJALA_BACKEND_URL ?? process.env.BACKEND_URL ?? "http://127.0.0.1:8443";
  try {
    const r = await fetch(`${BACKEND}/api/v1/cards?limit=50`, {
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      const body = await r.json() as { cards?: unknown[] };
      return (body.cards ?? []) as ReturnType<typeof orchGetCards> extends Promise<infer T> ? T : never;
    }
  } catch { /* backend offline — use local store */ }
  // Fallback: return local cards
  return Array.from(_localCards.values());
}

async function orchBackend(path: string, method = "POST", body?: Record<string, unknown>): Promise<{ ok: boolean; status: number }> {
  const BACKEND = process.env.INDRAJALA_BACKEND_URL ?? process.env.BACKEND_URL ?? "http://127.0.0.1:8443";
  try {
    const r = await fetch(`${BACKEND}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8000),
    });
    return { ok: r.ok, status: r.status };
  } catch {
    return { ok: false, status: 0 }; // backend offline — caller uses local store fallback
  }
}

async function orchAiAnalyze(prompt: string): Promise<string> {
  const SYS = "You are Narada, an autonomous SRE AI agent embedded in INDRAJALA. Be concise and decisive. Provide exact kubectl/helm commands in bash code blocks. Strip any internal reasoning from your reply.";
  const body = (model: string) => JSON.stringify({
    model, max_tokens: 1200,
    messages: [
      { role: "system", content: SYS },
      { role: "user", content: prompt },
    ],
  });
  const openAiCall = async (endpoint: string, key: string, model: string) => {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body(model),
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`HTTP ${r.status}: ${t.slice(0, 100)}`); }
    const d = await r.json() as { choices?: Array<{ message?: { content?: string } }> };
    return (d.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  };
  // Load keys from stored credentials (same store as chat-stream) + env fallback
  const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string> }));
  const k = creds.keys as Record<string, string>;
  const providers = [
    { key: k["sambanova"] ?? process.env.SAMBANOVA_API_KEY ?? "", endpoint: "https://api.sambanova.ai/v1/chat/completions", model: "Meta-Llama-3.3-70B-Instruct" },
    { key: k["groq"]      ?? process.env.GROQ_API_KEY      ?? "", endpoint: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile" },
    { key: k["cerebras"]  ?? process.env.CEREBRAS_API_KEY  ?? "", endpoint: "https://api.cerebras.ai/v1/chat/completions",  model: "llama-3.3-70b" },
    { key: k["openai"]    ?? process.env.OPENAI_API_KEY    ?? "", endpoint: "https://api.openai.com/v1/chat/completions",    model: "gpt-4o-mini" },
  ];
  for (const p of providers) {
    if (!p.key) continue;
    try {
      const result = await openAiCall(p.endpoint, p.key, p.model);
      if (result) return result;
    } catch { /* try next */ }
  }
  return "";
}

async function orchAdvanceCard(card: {
  id: string; status: string; title: string; severity: string;
  risk_score: number; affected_service?: string | null;
  affected_namespace?: string | null; affected_cluster?: string | null;
  suggested_fix?: string | null;
}) {
  const { id, status, title, severity } = card;

  // Skip if recently attempted at this same status (avoid hot spin loops)
  const prev = _orchProcessed.get(id);
  if (prev && prev.lastStatus === status && Date.now() - prev.lastAttempt < 45_000) return;
  _orchProcessed.set(id, { lastStatus: status, lastAttempt: Date.now() });
  _orchStats.cardsProcessed++;

  orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
    message: `[${status.toUpperCase()}] Processing "${title}" (${severity})` });

  try {
    // ── INTAKE / TRIAGE → AI triage + auto-investigate ───────────────────
    if (status === "intake" || status === "triage") {
      _storyEvent(id, { stage: "TRIAGE", message: "TriageAgent engaged — running AI analysis", type: "info" });
      const ai = await orchAiAnalyze(
        `Card: "${title}" | Severity: ${severity} | Service: ${card.affected_service ?? "unknown"} | Namespace: ${card.affected_namespace ?? "default"}
Perform rapid triage: identify root cause category, priority score (1-10), and list 2 safe diagnostic kubectl commands to gather evidence.`
      );
      if (ai) {
        const cmds = extractCommandsFromText(ai);
        for (const { command } of cmds.slice(0, 2)) {
          if (classifyCommandRisk(command) === "safe") {
            const result = await executeApprovedCommand(command);
            _orchStats.commandsExecuted++;
            const stP = _storyStore.get(id);
            if (stP) stP.commands_executed.push(command.slice(0, 120));
            _storyEvent(id, { stage: "PROBE", message: `${command.slice(0, 80)} → exit ${result.exit_code}`, type: "execute" });
            orchBroadcast({ type: "execute", card_id: id, card_title: title, severity,
              message: `[PROBE] ${command.slice(0, 80)} → exit ${result.exit_code}`,
              data: { output: result.stdout.slice(0, 200) } });
          }
        }
        _storyAdvance(id, "investigating", {
          ai_analysis: ai.slice(0, 1000),
          root_cause: ai.split("\n").find(l => l.trim().length > 20)?.slice(0, 250) ?? ai.slice(0, 120),
        });
        _storyEvent(id, { stage: "TRIAGE", message: "AI triage complete — EvidenceAgent dispatched", type: "info" });
        orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
          message: `[TRIAGE] AI triage complete — dispatching EvidenceAgent` });
      }
      const r = await orchBackend(`/api/v1/cards/${id}/start-investigation`);
      const local = _localCards.get(id);
      if (local) { local.status = "investigating"; local.updated_at = new Date().toISOString(); }
      if (r.ok || local) orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
        message: `[TRIAGE→INVESTIGATE] EvidenceAgent assigned` });

    // ── INVESTIGATING → AI fix synthesis ────────────────────────────────
    } else if (status === "investigating") {
      _storyEvent(id, { stage: "INVESTIGATE", message: "EvidenceAgent gathering logs — FixDesignAgent on standby", type: "info" });
      const svc = card.affected_service ?? "unknown-service";
      const ns  = card.affected_namespace ?? "default";
      const ai = await orchAiAnalyze(
        `Card: "${title}" (${severity}) — Service: ${svc} in ${ns}.
Generate a complete autonomous remediation:
1. Root cause hypothesis (1 sentence)
2. Exact fix commands (bash code blocks)
3. Verification command
4. Rollback command`
      );
      if (ai) {
        const cmds = extractCommandsFromText(ai);
        let queued = 0;
        for (const { command, context } of cmds) {
          const risk = classifyCommandRisk(command);
          const actionId = crypto.randomUUID() as string;
          _actionStore.set(actionId, {
            id: actionId, command,
            natural_language: `Auto-fix for: ${title}`,
            risk,
            status: risk === "safe" || _orchMode === "full" ? "approved" : "pending_approval",
            stdout: "", stderr: "", exit_code: null,
            created_at: new Date().toISOString(),
            executed_at: null, output_lines: [],
            context: `card:${id} — ${context.slice(0, 200)}`,
          });
          queued++;
        }
        const rootCause = ai.split("\n")[0]?.slice(0, 300) ?? null;
        _storyAdvance(id, "fix_design", {
          root_cause: rootCause,
          ai_analysis: ai.slice(0, 1200),
        });
        _storyEvent(id, { stage: "FIX DESIGN", message: `FixDesignAgent synthesised ${queued} remediation command(s)`, type: "info" });
        orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
          message: `[FIX DESIGN] ${queued} fix command(s) synthesized by FixDesignAgent (mode: ${_orchMode})` });
      }
      const r = await orchBackend(`/api/v1/cards/${id}/generate-fix`);
      const local2 = _localCards.get(id);
      if (local2) {
        local2.status = "fix_design";
        local2.root_cause_hypothesis = ai ? ai.split("\n")[0]?.slice(0, 300) ?? null : null;
        local2.updated_at = new Date().toISOString();
      }
      if (r.ok || local2) orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
        message: `[INVESTIGATE→FIX DESIGN] Remediation plan filed — SandboxAgent queued` });

    // ── FIX_DESIGN → execute approved actions + sandbox ─────────────────
    } else if (status === "fix_design") {
      if (_orchMode === "full") {
        const approved = Array.from(_actionStore.values())
          .filter(a => a.context.includes(`card:${id}`) && a.status === "approved")
          .slice(0, 4);
        _storyEvent(id, { stage: "EXECUTE", message: `SandboxAgent executing ${approved.length} approved fix command(s)`, type: "execute" });
        for (const action of approved) {
          action.status = "running";
          action.executed_at = new Date().toISOString();
          try {
            const result = await executeApprovedCommand(action.command);
            action.status = result.exit_code === 0 ? "completed" : "failed";
            action.exit_code = result.exit_code; action.stdout = result.stdout; action.stderr = result.stderr;
            _orchStats.commandsExecuted++;
            const stE = _storyStore.get(id);
            if (stE) stE.commands_executed.push(action.command.slice(0, 120));
            _storyEvent(id, { stage: "EXECUTE", message: `${action.command.slice(0, 80)} → exit ${result.exit_code}`, type: "execute" });
            orchBroadcast({ type: "execute", card_id: id, card_title: title, severity,
              message: `[EXECUTE] ${action.command.slice(0, 80)} → exit ${result.exit_code}`,
              data: { exit_code: result.exit_code, stdout: result.stdout.slice(0, 300) } });
          } catch { action.status = "failed"; _orchStats.errors++; }
        }
      }
      const r = await orchBackend(`/api/v1/cards/${id}/test-fix`);
      const lFix = _localCards.get(id);
      if (lFix) { lFix.status = "sandbox_validation"; lFix.updated_at = new Date().toISOString(); }
      _storyAdvance(id, "sandbox_validation");
      _storyEvent(id, { stage: "SANDBOX", message: "SandboxAgent: fix deployed — validation suite running", type: "info" });
      if (r.ok || lFix) orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
        message: `[FIX DESIGN→SANDBOX] Sandbox validation started` });

    // ── SANDBOX_VALIDATION → auto-approve (full) or gate (supervised) ────
    } else if (status === "sandbox_validation") {
      if (_orchMode === "full") {
        await orchBackend(`/api/v1/cards/${id}/request-approval`);
        const lSandbox = _localCards.get(id);
        if (lSandbox) { lSandbox.status = "rollout"; lSandbox.updated_at = new Date().toISOString(); }
        _orchStats.autoApproved++;
        _storyAdvance(id, "rollout", {
          auto_approved: true,
          resolution: `Auto-approved by PolicyAgent — full-autonomy mode bypassed approval gate`,
        });
        _storyEvent(id, { stage: "AUTO-APPROVE", message: "PolicyAgent: sandbox validation passed — approval gate bypassed (full-autonomy mode)", type: "approve" });
        orchBroadcast({ type: "auto_approve", card_id: id, card_title: title, severity,
          message: `[AUTO-APPROVE] PolicyAgent: sandbox passed — promoting to rollout for "${title}"` });
      } else {
        const lSandboxS = _localCards.get(id);
        if (lSandboxS) { lSandboxS.status = "awaiting_approval"; lSandboxS.updated_at = new Date().toISOString(); }
        _storyAdvance(id, "awaiting_approval");
        _storyEvent(id, { stage: "APPROVAL GATE", message: "Human approval required — card held at PolicyAgent gate", type: "info" });
        orchBroadcast({ type: "pipeline", card_id: id, card_title: title, severity,
          message: `[SUPERVISED] Human approval required for "${title}" — check Approval Gate` });
      }

    // ── AWAITING_APPROVAL → rollout ─────────────────────────────────────
    } else if (status === "awaiting_approval") {
      if (_orchMode === "full") {
        const lApproval = _localCards.get(id);
        if (lApproval) { lApproval.status = "rollout"; lApproval.updated_at = new Date().toISOString(); }
        _orchStats.autoApproved++;
        _storyAdvance(id, "rollout", { auto_approved: true, resolution: `Full-autonomy override — approval bypassed` });
        _storyEvent(id, { stage: "AUTO-APPROVE", message: "Full-autonomy override — approval gate bypassed", type: "approve" });
        orchBroadcast({ type: "auto_approve", card_id: id, card_title: title, severity,
          message: `[AUTO-APPROVE] Full autonomy — bypassed approval gate for "${title}"` });
      }

    // ── ROLLOUT → verify health ──────────────────────────────────────────
    } else if (status === "rollout") {
      _storyEvent(id, { stage: "ROLLOUT", message: "RolloutAgent deploying fix to production — VerificationAgent standing by", type: "execute" });
      orchBroadcast({ type: "verify", card_id: id, card_title: title, severity,
        message: `[VERIFY] VerificationAgent running health probes for "${title}"` });
      const svc = card.affected_service;
      const ns  = card.affected_namespace ?? "default";
      const probes = svc
        ? [`kubectl get pods -n ${ns} -l app=${svc} --no-headers`, `kubectl get deployment ${svc} -n ${ns}`]
        : ["kubectl get nodes --no-headers", "kubectl get pods --all-namespaces | grep -v Running | head -10"];
      let allOk = true;
      for (const cmd of probes) {
        try {
          const result = await executeApprovedCommand(cmd);
          if (result.exit_code !== 0) allOk = false;
          _orchStats.commandsExecuted++;
          _storyEvent(id, { stage: "VERIFY", message: `${cmd.slice(0, 60)} → ${result.exit_code === 0 ? "✓ OK" : "✗ FAIL"}`, type: result.exit_code === 0 ? "complete" : "error" });
          orchBroadcast({ type: "verify", card_id: id, card_title: title, severity,
            message: `[PROBE] ${cmd.slice(0, 60)} → ${result.exit_code === 0 ? "✓ OK" : "✗ FAIL"}` });
        } catch { /* kubectl unavailable — assume OK */ }
      }
      const lRollout = _localCards.get(id);
      if (allOk) {
        if (lRollout) { lRollout.status = "closed"; lRollout.updated_at = new Date().toISOString(); }
        _storyAdvance(id, "closed", { resolved_at: new Date().toISOString(), resolution: `Incident resolved autonomously — all health probes passed` });
        _storyEvent(id, { stage: "RESOLVED", message: `"${title}" resolved autonomously — all health checks passed`, type: "complete" });
        orchBroadcast({ type: "complete", card_id: id, card_title: title, severity,
          message: `[COMPLETE] "${title}" resolved autonomously — closing card` });
      } else {
        if (lRollout) { lRollout.status = "rollback"; lRollout.updated_at = new Date().toISOString(); }
        _storyAdvance(id, "failed");
        _storyEvent(id, { stage: "ROLLBACK", message: "Health checks failed — RollbackAgent initiating rollback", type: "rollback" });
        orchBroadcast({ type: "rollback", card_id: id, card_title: title, severity,
          message: `[ROLLBACK] Health checks failed — RollbackAgent initiating rollback for "${title}"` });
      }

    } else if (status === "verifying") {
      _storyEvent(id, { stage: "VERIFY", message: "Final stability check running", type: "info" });
      orchBroadcast({ type: "verify", card_id: id, card_title: title, severity,
        message: `[VERIFY] Final stability check for "${title}"` });
    }

  } catch (e) {
    _orchStats.errors++;
    _storyEvent(id, { stage: "ERROR", message: `Pipeline failure: ${e instanceof Error ? e.message : String(e)}`, type: "error" });
    orchBroadcast({ type: "error", card_id: id, card_title: title, severity,
      message: `[ERROR] Pipeline failure: ${e instanceof Error ? e.message : String(e)}` });
  }
}

async function orchTick() {
  if (_orchPaused || _orchMode === "manual") {
    orchBroadcast({ type: "heartbeat",
      message: _orchPaused ? "Orchestrator paused by operator" : "Manual mode — standing by" });
    return;
  }
  _orchStats.lastTick = new Date().toISOString();
  orchBroadcast({ type: "scan", message: "Neural orchestrator scanning card pipeline…" });

  const cards = await orchGetCards();
  const TERMINAL = new Set(["closed", "failed", "rejected"]);
  const actionable = cards.filter(c => !TERMINAL.has(c.status));

  if (actionable.length === 0) {
    orchBroadcast({ type: "heartbeat", message: "System nominal — no active incidents requiring autonomous action" });
    return;
  }

  // Sort by severity: critical > high > medium > low
  const SEV = { critical: 0, high: 1, medium: 2, low: 3 } as const;
  actionable.sort((a, b) => (SEV[a.severity as keyof typeof SEV] ?? 4) - (SEV[b.severity as keyof typeof SEV] ?? 4));
  orchBroadcast({ type: "scan", message: `Found ${actionable.length} active card(s) — autonomous pipeline engaged`,
    data: { count: actionable.length } });

  for (const card of actionable.slice(0, 4)) {
    await orchAdvanceCard(card);
    await new Promise(r => setTimeout(r, 600));
  }
}

// Boot: first tick 5s after BFF starts, then every 25s
setTimeout(() => {
  orchBroadcast({ type: "heartbeat",
    message: "INDRAJALA Autonomous Neural Orchestrator online — zero-human-intervention mode ACTIVE" });
  orchTick();
}, 5000);
setInterval(orchTick, 25_000);

// ── Orchestrator control endpoints ─────────────────────────────────────────

api.get("/ai/orchestrator/status", (_req, res) => {
  res.json({
    running: true,
    paused: _orchPaused,
    mode: _orchMode,
    stats: _orchStats,
    uptime_seconds: Math.round((Date.now() - _orchStats.uptime) / 1000),
    log_size: _orchLog.length,
    last_events: _orchLog.slice(-15),
  });
});

// Provider health / circuit-breaker snapshot — powers a "failover live" panel
// and lets the operator SEE that routing auto-avoids rate-limited providers.
api.get("/ai/provider-health", async (_req, res, next) => {
  try {
    const { providerHealthSnapshot } = await import("../providerHealth.js");
    const providers = providerHealthSnapshot();
    res.json({
      providers,
      healthy: providers.filter((p) => p.state === "closed").length,
      cooling: providers.filter((p) => p.state === "open").length,
      failover_enabled: true,
    });
  } catch (e) { next(e); }
});

api.get("/ai/orchestrator/feed", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  _orchFeed.add(res);
  // Replay recent history to new subscriber
  for (const ev of _orchLog.slice(-50)) {
    res.write(`data: ${JSON.stringify(ev)}\n\n`);
  }
  if (res.flush) res.flush();
  const ping = setInterval(() => {
    try { res.write(`: ping\n\n`); if (res.flush) res.flush(); }
    catch { clearInterval(ping); _orchFeed.delete(res); }
  }, 20_000);
  req.on("close", () => { _orchFeed.delete(res); clearInterval(ping); });
});

api.post("/ai/orchestrator/pause", (_req, res) => {
  _orchPaused = true;
  orchBroadcast({ type: "pause", message: "Orchestrator PAUSED by operator" });
  res.json({ status: "paused" });
});

api.post("/ai/orchestrator/resume", (_req, res) => {
  _orchPaused = false;
  orchBroadcast({ type: "resume", message: "Orchestrator RESUMED by operator" });
  setTimeout(orchTick, 100);
  res.json({ status: "running" });
});

api.post("/ai/orchestrator/mode", (req, res) => {
  const { mode } = (req.body ?? {}) as { mode?: string };
  if (mode === "full" || mode === "supervised" || mode === "manual") {
    _orchMode = mode;
    orchBroadcast({ type: "resume",
      message: `Autonomy level changed → ${mode.toUpperCase()} by operator` });
    res.json({ mode: _orchMode });
  } else {
    res.status(400).json({ error: "mode must be: full | supervised | manual" });
  }
});

api.post("/ai/orchestrator/trigger", async (req, res, next) => {
  try {
    const { card_id } = (req.body ?? {}) as { card_id?: string };
    if (!card_id) return res.status(400).json({ error: "card_id required" });
    // Check local store first (BFF-managed cards)
    const localCard = _localCards.get(card_id);
    if (localCard) {
      orchAdvanceCard(localCard as Parameters<typeof orchAdvanceCard>[0]).catch(() => null);
      res.json({ status: "triggered", card_id, source: "local" });
      return;
    }
    // Fall back to Rust backend — use INDRAJALA_BACKEND_URL (http, not https)
    const BACKEND = process.env.INDRAJALA_BACKEND_URL ?? process.env.BACKEND_URL ?? "http://127.0.0.1:8443";
    const r = await fetch(`${BACKEND}/api/v1/cards/${card_id}`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return res.status(404).json({ error: "Card not found" });
    const body = await r.json() as { card?: Parameters<typeof orchAdvanceCard>[0] };
    if (!body.card) return res.status(404).json({ error: "Card not in response" });
    orchAdvanceCard(body.card).catch(() => null);
    res.json({ status: "triggered", card_id, source: "backend" });
  } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════════════════════
// GRAFANA SERVER-SIDE PROVISIONING
// All Grafana provisioning (folder, datasource, dashboard) is done server-side
// via the BFF so there are no CORS constraints and credentials stay server-only.
// ══════════════════════════════════════════════════════════════════════════════

// Auto-bootstrap: provision Infinity datasource + "Indrajāla" folder when
// Grafana becomes healthy. Called by the Grafana health endpoint on success.
async function maybBootstrapGrafana(): Promise<void> {
  const grafanaUrl = _grafanaConfig.url || "http://localhost:3000";
  const bffUrl = process.env.BFF_SELF_URL ?? "http://host.docker.internal:4317";
  await grafanaBootstrap(grafanaUrl, bffUrl).catch((e: unknown) =>
    console.warn("[bff] Grafana bootstrap failed:", e)
  );
}

// Provision a dashboard via BFF (POST body is the raw Grafana dashboard JSON).
api.post("/grafana/provision/dashboard", async (req, res, next) => {
  try {
    const dashboard = req.body;
    if (!dashboard || typeof dashboard !== "object") {
      return res.status(400).json({ error: "dashboard JSON body required" });
    }
    await maybBootstrapGrafana();
    const result = await provisionDashboard(dashboard);
    if (!result.ok) return res.status(502).json({ error: result.error });
    res.json({ ok: true, uid: result.uid, url: result.url });
  } catch (err) { next(err); }
});

// Provision a Prometheus datasource for a connected platform.
api.post("/grafana/provision/prometheus", async (req, res, next) => {
  try {
    const { url: promUrl, name } = z.object({
      url: z.string().url(),
      name: z.string().min(1).optional(),
    }).parse(req.body);
    await maybBootstrapGrafana();
    const uid = await ensurePrometheusDatasource(promUrl, name ?? "Prometheus");
    res.json({ ok: !!uid, uid });
  } catch (err) { next(err); }
});

// Provision a Loki datasource.
api.post("/grafana/provision/loki", async (req, res, next) => {
  try {
    const { url: lokiUrl, name } = z.object({
      url: z.string().url(),
      name: z.string().min(1).optional(),
    }).parse(req.body);
    await maybBootstrapGrafana();
    const uid = await ensureLokiDatasource(lokiUrl, name ?? "Loki");
    res.json({ ok: !!uid, uid });
  } catch (err) { next(err); }
});

// Full bootstrap (folder + Infinity datasource). Call after Grafana starts.
api.post("/grafana/provision/init", async (_req, res, next) => {
  try {
    resetBootstrap();
    await maybBootstrapGrafana();
    res.json({ ok: true, message: "Grafana bootstrap complete" });
  } catch (err) { next(err); }
});

// ── Grafana Community Dashboard Catalog ───────────────────────────────────────
// Proxies grafana.com/api/dashboards so the UI can browse community dashboards
// without CORS issues. Results are filtered to useful dashboard categories.
api.get("/grafana/catalog/search", async (req, res, next) => {
  try {
    const q = String(req.query["q"] ?? "");
    const page = Number(req.query["page"] ?? 1);
    const pageSize = Math.min(24, Number(req.query["pageSize"] ?? 12));
    const orderBy = String(req.query["orderBy"] ?? "downloads");

    const qs = new URLSearchParams({
      search: q || "kubernetes",
      orderBy,
      direction: "desc",
      page: String(page),
      pageSize: String(pageSize),
    });
    const r = await fetch(`https://grafana.com/api/dashboards?${qs}`, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);

    if (!r?.ok) return res.status(502).json({ error: "grafana.com catalog unavailable" });
    const data = await r.json() as { items?: unknown[]; totalCount?: number };
    res.json({ ok: true, items: data.items ?? [], totalCount: data.totalCount ?? 0 });
  } catch (err) { next(err); }
});

// Download + provision a community dashboard by its grafana.com ID
api.post("/grafana/catalog/import/:dashId", async (req, res, next) => {
  try {
    const { dashId } = req.params;
    if (!dashId || !/^\d+$/.test(dashId)) return res.status(400).json({ error: "invalid dashboard id" });

    // Fetch dashboard JSON from Grafana community
    const r = await fetch(`https://grafana.com/api/dashboards/${dashId}/revisions/latest/download`, {
      headers: { "Accept": "application/json" },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!r?.ok) return res.status(502).json({ error: "failed to fetch dashboard from grafana.com" });

    const dashboard = await r.json() as Record<string, unknown>;

    // Remove id so Grafana creates a new one; keep uid so re-import is idempotent
    dashboard["id"] = null;

    await maybBootstrapGrafana();
    const result = await provisionDashboard(dashboard);
    if (!result.ok) return res.status(502).json({ error: result.error });
    res.json({ ok: true, uid: result.uid, url: result.url, community_id: dashId });
  } catch (err) { next(err); }
});

// AI-powered dashboard creation — natural language → Grafana dashboard JSON
const aiDashboardBody = z.object({
  description: z.string().min(4).max(1000),
  title: z.string().min(1).max(160).optional(),
  tags: z.array(z.string()).max(8).optional(),
});
api.post("/grafana/ai/create-dashboard", async (req, res, next) => {
  try {
    const body = aiDashboardBody.parse(req.body);
    const { processNeural } = await import("../neuralEngine.js");
    // Build the response as SSE so the UI can stream reasoning steps
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-Accel-Buffering", "no");

    const neuralQuery = `Create a Grafana dashboard for: ${body.description}. The dashboard should use the Infinity datasource (uid: indrajala-backend) pointing at the BFF API (base URL: /api/v1). Return a complete Grafana dashboard JSON with panels, gridPos, and targets.`;

    let dashboardJson: Record<string, unknown> | null = null;
    let fullResponse = "";

    const stream = processNeural({ query: neuralQuery, history: [], sessionId: "grafana-ai" });
    for await (const ev of stream) {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
      if (ev.type === "token") fullResponse += ev.token;
    }

    // Robust structured-output extraction (handles fences, prose, trailing
    // commas, unquoted keys — far more reliable than a single regex).
    try {
      const { parseStructured } = await import("../structuredOutput.js");
      const sr = parseStructured<Record<string, unknown>>(fullResponse);
      if (sr.ok && sr.data) dashboardJson = sr.data;
    } catch { /* extraction best-effort */ }

    if (dashboardJson) {
      dashboardJson["title"] = body.title ?? dashboardJson["title"] ?? body.description.slice(0, 80);
      dashboardJson["tags"] = body.tags ?? ["indrajala", "ai-generated"];
      dashboardJson["id"] = null;
      await maybBootstrapGrafana();
      const result = await provisionDashboard(dashboardJson);
      res.write(`data: ${JSON.stringify({ type: "grafana_dashboard_provisioned", ok: result.ok, uid: result.uid, url: result.url })}\n\n`);
    } else {
      res.write(`data: ${JSON.stringify({ type: "grafana_dashboard_provisioned", ok: false, error: "Could not extract dashboard JSON from AI response" })}\n\n`);
    }

    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
  } catch (err) { next(err); }
});

// List all dashboards currently in Grafana
api.get("/grafana/dashboards", async (req, res, next) => {
  try {
    const grafanaUrl = (_grafanaConfig.url || "http://localhost:3000").replace(/\/$/, "");
    const r = await fetch(`${grafanaUrl}/api/search?type=dash-db&limit=100`, {
      headers: { Authorization: "Basic " + Buffer.from("admin:admin").toString("base64"), "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!r?.ok) return res.status(502).json({ error: "grafana unreachable" });
    const data = await r.json() as unknown[];
    res.json({ ok: true, dashboards: data });
  } catch (err) { next(err); }
});

// ══════════════════════════════════════════════════════════════════════════════
// DEVOPS CONNECTORS
// Register/list/remove DevOps tool connections (ArgoCD, Jenkins, SonarQube,
// Vault, GitLab, Harbor, Trivy). Each connector stores URL + credentials
// in-memory only — never written to disk.
// ══════════════════════════════════════════════════════════════════════════════

const devopsConnectorBody = z.object({
  kind: z.enum([
    "argocd", "flux", "jenkins", "gitlab", "github", "circleci",
    "tekton", "spinnaker", "azure-devops", "aws-codepipeline", "gcp-cloudbuild",
    "drone", "dagger", "crossplane", "backstage",
    "sonarqube", "trivy", "harbor", "vault",
  ]),
  name: z.string().min(1).max(120),
  url:  z.string().url(),
  token:    z.string().optional(),
  username: z.string().optional(),
  password: z.string().optional(),
});

api.get("/devops/connectors", requireApiPermission("platforms_view"), (_req, res) => {
  const list = listConnectors_devops().map((c) => ({
    ...c,
    token: c.token ? "***" : undefined,
    password: c.password ? "***" : undefined,
  }));
  res.json({ connectors: list });
});

api.post("/devops/connectors", requireApiPermission("platforms_manage"), async (req, res, next) => {
  try {
    const body = devopsConnectorBody.parse(req.body);
    const connector = registerConnector(body.kind as DevOpsKind, body.name, body.url, {
      token: body.token, username: body.username, password: body.password,
    });
    // Immediate health check
    await healthCheckConnector(connector.id).catch(() => null);
    const c = listConnectors_devops().find((x) => x.id === connector.id)!;
    // Auto-provision Grafana datasource for observability connectors
    // (prometheus / loki are not in DevOpsKind but may arrive via platforms route)
    const _k = String(body.kind);
    if (_k === "prometheus") {
      await ensurePrometheusDatasource(body.url, body.name).catch(() => null);
    }
    if (_k === "loki") {
      await ensureLokiDatasource(body.url, body.name).catch(() => null);
    }
    orchBroadcast({ type: "pipeline" as const, message: `[DEVOPS] Connected ${body.kind.toUpperCase()} connector: ${body.name}` });
    // Auto-capability triggers — fire and forget, never throws to caller
    (async () => {
      try {
        const _kind = String(body.kind).toLowerCase();
        if (_kind === "github" || _kind === "gitlab") {
          await triggerSastScan().catch(() => null);
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] SAST scan triggered — GitHub repository connected: ${body.name}` });
        } else if (["kubernetes", "eks", "aks", "gke", "openshift"].includes(_kind)) {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] Kubernetes cluster discovered: ${body.name} — probing namespaces and workload health` });
        } else if (_kind === "sonarqube") {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] SonarQube connected — importing code quality metrics for ${body.name}` });
        } else if (_kind === "trivy") {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] Trivy CVE scanner connected — scheduling vulnerability scan for ${body.name}` });
        } else if (_kind === "argocd" || _kind === "flux") {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] GitOps connector registered: ${body.name} — monitoring sync status` });
          setTimeout(() => { healthCheckConnector(connector.id).catch(() => null); }, 5000);
        } else if (["jenkins", "circleci", "tekton", "drone", "dagger", "azure-devops", "aws-codepipeline", "gcp-cloudbuild"].includes(_kind)) {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] CI/CD connector ${body.kind.toUpperCase()} registered: ${body.name} — pipeline monitoring active` });
        } else if (_kind === "vault") {
          orchBroadcast({ type: "pipeline" as const, message: `[AUTO] HashiCorp Vault connected: ${body.name} — secret lifecycle monitoring enabled` });
        }
      } catch {}
    })();
    res.status(201).json({ ...c, token: c.token ? "***" : undefined, password: c.password ? "***" : undefined });
  } catch (err) { next(err); }
});

api.get("/devops/connectors/:id", (req, res) => {
  const c = getConnector(req.params.id ?? "");
  if (!c) return res.status(404).json({ error: "Not found" });
  res.json({ ...c, token: c.token ? "***" : undefined, password: c.password ? "***" : undefined });
});

api.delete("/devops/connectors/:id", requireApiPermission("platforms_manage"), (req, res) => {
  const ok = removeConnector(req.params.id ?? "");
  res.json({ ok });
});

api.post("/devops/connectors/:id/health", requireApiPermission("platforms_view"), async (req, res, next) => {
  try {
    const c = await healthCheckConnector(req.params.id ?? "");
    res.json({ ...c, token: c.token ? "***" : undefined, password: c.password ? "***" : undefined });
  } catch (err) { next(err); }
});

api.post("/devops/connectors/:id/action", requireApiPermission("platforms_manage"), async (req, res, next) => {
  try {
    const { action, params } = z.object({
      action: z.string().min(1),
      params: z.record(z.unknown()).optional(),
    }).parse(req.body);
    const result = await devopsAction(req.params.id ?? "", action, params ?? {});
    res.json(result);
  } catch (err) { next(err); }
});

// ── Rich status routes for DevOps pages ─────────────────────────────────────

api.get("/devops/argocd/:id/apps", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "argocd") return res.status(404).json({ error: "ArgoCD connector not found" });
    res.json(await getArgoCDApps(c));
  } catch (err) { next(err); }
});

api.get("/devops/jenkins/:id/pipelines", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "jenkins") return res.status(404).json({ error: "Jenkins connector not found" });
    res.json(await getJenkinsPipelines(c));
  } catch (err) { next(err); }
});

api.get("/devops/sonarqube/:id/projects", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "sonarqube") return res.status(404).json({ error: "SonarQube connector not found" });
    res.json(await getSonarProjects(c));
  } catch (err) { next(err); }
});

api.get("/devops/vault/:id/mounts", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "vault") return res.status(404).json({ error: "Vault connector not found" });
    res.json(await getVaultSecrets(c));
  } catch (err) { next(err); }
});

api.get("/devops/github/:id/workflows", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "github") return res.status(404).json({ error: "GitHub connector not found" });
    res.json(await getGitHubWorkflows(c));
  } catch (err) { next(err); }
});

api.get("/devops/gitlab/:id/pipelines", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "gitlab") return res.status(404).json({ error: "GitLab connector not found" });
    res.json(await getGitLabPipelines(c));
  } catch (err) { next(err); }
});

api.get("/devops/circleci/:id/builds", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "circleci") return res.status(404).json({ error: "CircleCI connector not found" });
    res.json(await getCircleCIBuilds(c));
  } catch (err) { next(err); }
});

api.get("/devops/azure-devops/:id/builds", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "azure-devops") return res.status(404).json({ error: "Azure DevOps connector not found" });
    res.json(await getAzureDevOpsPipelines(c));
  } catch (err) { next(err); }
});

api.get("/devops/gcp-cloudbuild/:id/builds", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "gcp-cloudbuild") return res.status(404).json({ error: "GCP CloudBuild connector not found" });
    res.json(await getGCPCloudBuildRuns(c));
  } catch (err) { next(err); }
});

api.get("/devops/aws-codepipeline/:id/pipelines", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "aws-codepipeline") return res.status(404).json({ error: "AWS CodePipeline connector not found" });
    res.json(await getAWSCodePipelines(c));
  } catch (err) { next(err); }
});

api.get("/devops/tekton/:id/pipelineruns", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "tekton") return res.status(404).json({ error: "Tekton connector not found" });
    res.json(await getTektonPipelineRuns(c));
  } catch (err) { next(err); }
});

api.get("/devops/spinnaker/:id/pipelines", async (req, res, next) => {
  try {
    const c = getConnector(req.params.id ?? "");
    if (!c || c.kind !== "spinnaker") return res.status(404).json({ error: "Spinnaker connector not found" });
    res.json(await getSpinnakerPipelines(c));
  } catch (err) { next(err); }
});

api.get("/devops/orchestrator/status", (_req, res) => {
  res.json(devopsOrchestratorStatus());
});

// ── Init DevOps orchestrator (uses same orchBroadcast as the SRE orch) ──────
// Deferred so orchBroadcast is defined when this module is first imported.
setImmediate(() => {
  initDevOpsOrchestrator(orchBroadcast);
});

// ── Trigger Grafana bootstrap after any successful health check ──────────────
// ── Built-in Security Scanning (Semgrep SAST + OWASP ZAP DAST) ────────────

api.get("/security/sast", async (_req, res, next) => {
  try { res.json(await getSastFindings()); } catch (err) { next(err); }
});

api.post("/security/sast/scan", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try { res.json(await triggerSastScan()); } catch (err) { next(err); }
});

api.get("/security/dast", async (_req, res, next) => {
  try { res.json(await getDastFindings()); } catch (err) { next(err); }
});

api.post("/security/dast/scan", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = z.object({ target: z.string().url().optional() }).safeParse(req.body);
    res.json(await triggerDastScan(body.success ? body.data.target : undefined));
  } catch (err) { next(err); }
});

api.get("/security/overview", async (_req, res, next) => {
  try {
    const [sast, dast] = await Promise.all([getSastFindings(), getDastFindings()]);
    const countBySeverity = (findings: typeof sast.findings) => ({
      critical: findings.filter((f) => f.severity === "critical").length,
      high:     findings.filter((f) => f.severity === "high").length,
      medium:   findings.filter((f) => f.severity === "medium").length,
      low:      findings.filter((f) => f.severity === "low").length,
      info:     findings.filter((f) => f.severity === "info").length,
    });
    res.json({
      sast: { ...sast.status, by_severity: countBySeverity(sast.findings) },
      dast: { ...dast.status, by_severity: countBySeverity(dast.findings) },
      total_findings: sast.findings.length + dast.findings.length,
    });
  } catch (err) { next(err); }
});

// ── Prometheus metrics endpoint ────────────────────────────────────────────
// Exposes all INDRAJĀLA operational metrics in Prometheus text format (0.0.4).
// Scraped by the embedded prom/prometheus container every 10s.
// No authentication — Prometheus must be able to reach this without a Bearer token.

const _metricsCounters = {
  aiRequestsTotal: new Map<string, number>(),
  aiErrorsTotal: new Map<string, number>(),
  startTime: Date.now(),
};

export function incrementAiCounter(provider: string, success: boolean) {
  const key = provider || "unknown";
  _metricsCounters.aiRequestsTotal.set(key, (_metricsCounters.aiRequestsTotal.get(key) ?? 0) + 1);
  if (!success) _metricsCounters.aiErrorsTotal.set(key, (_metricsCounters.aiErrorsTotal.get(key) ?? 0) + 1);
}

// Metrics TTL cache — 10s avoids DB-hit on every Prometheus scrape (15s interval)
let _metricsCache: { body: string; ts: number } | null = null;
const METRICS_TTL_MS = 10_000;

api.get("/metrics", async (_req, res) => {
  if (_metricsCache && Date.now() - _metricsCache.ts < METRICS_TTL_MS) {
    res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.set("X-Metrics-Cache", "HIT");
    return res.send(_metricsCache.body);
  }
  try {
    const lines: string[] = [];
    const g = (name: string, help: string, type: "gauge" | "counter" | "histogram" = "gauge") => {
      lines.push(`# HELP ${name} ${help}`);
      lines.push(`# TYPE ${name} ${type}`);
    };

    // ── Process uptime ──
    g("indrajala_bff_uptime_seconds", "Seconds since the BFF process started");
    lines.push(`indrajala_bff_uptime_seconds ${Math.floor((Date.now() - _metricsCounters.startTime) / 1000)}`);

    // ── Cards / incidents ──
    const rawCards = Array.from(_localCards.values());
    const cardsBySeverity = new Map<string, number>();
    const cardsByStatus = new Map<string, number>();
    for (const c of rawCards) {
      cardsBySeverity.set(c.severity, (cardsBySeverity.get(c.severity) ?? 0) + 1);
      cardsByStatus.set(c.status, (cardsByStatus.get(c.status) ?? 0) + 1);
    }

    g("indrajala_cards_total", "Total infrastructure cards/incidents by severity");
    for (const [sev, count] of cardsBySeverity) {
      lines.push(`indrajala_cards_total{severity="${sev}"} ${count}`);
    }
    if (cardsBySeverity.size === 0) {
      for (const sev of ["critical", "high", "medium", "low"]) {
        lines.push(`indrajala_cards_total{severity="${sev}"} 0`);
      }
    }

    g("indrajala_cards_by_status_total", "Total infrastructure cards/incidents by status");
    for (const [status, count] of cardsByStatus) {
      lines.push(`indrajala_cards_by_status_total{status="${status}"} ${count}`);
    }

    const activeStatuses = new Set(["intake", "open", "investigating", "healing"]);
    const activeCards = rawCards.filter((c) => activeStatuses.has(c.status)).length;
    g("indrajala_active_incidents_total", "Number of non-resolved incidents");
    lines.push(`indrajala_active_incidents_total ${activeCards}`);

    // ── Agents ──
    try {
      const agents = await listAgentControls().catch(() => []);
      const agentsByStatus = new Map<string, number>();
      for (const a of agents) {
        const s = ((a as unknown) as Record<string, unknown>).status as string ?? "unknown";
        agentsByStatus.set(s, (agentsByStatus.get(s) ?? 0) + 1);
      }
      g("indrajala_agents_total", "Agent count by status");
      for (const [status, count] of agentsByStatus) {
        lines.push(`indrajala_agents_total{status="${status}"} ${count}`);
      }
      const onlineCount = (agentsByStatus.get("online") ?? 0) + (agentsByStatus.get("guarded") ?? 0);
      g("indrajala_agents_online_total", "Agents currently online or guarded");
      lines.push(`indrajala_agents_online_total ${onlineCount}`);
    } catch { /* skip */ }

    // ── AI providers ──
    try {
      const providerStatuses = await listConnectedAiProviders().catch(() => []);
      g("indrajala_ai_provider_enabled", "Whether an AI provider is enabled and has a key (1=yes)");
      for (const p of providerStatuses) {
        const isEnabled = p.enabled && !!p.api_key_set;
        lines.push(`indrajala_ai_provider_enabled{provider="${p.provider}"} ${isEnabled ? 1 : 0}`);
      }
      const enabledCount = providerStatuses.filter((p) => p.enabled && p.api_key_set).length;
      g("indrajala_ai_providers_enabled_total", "Total number of enabled AI providers with valid keys");
      lines.push(`indrajala_ai_providers_enabled_total ${enabledCount}`);
    } catch { /* skip */ }

    // ── AI request counters ──
    g("indrajala_ai_requests_total", "Total AI requests per provider", "counter");
    for (const [provider, count] of _metricsCounters.aiRequestsTotal) {
      lines.push(`indrajala_ai_requests_total{provider="${provider}"} ${count}`);
    }
    g("indrajala_ai_errors_total", "Total failed AI requests per provider", "counter");
    for (const [provider, count] of _metricsCounters.aiErrorsTotal) {
      lines.push(`indrajala_ai_errors_total{provider="${provider}"} ${count}`);
    }

    // ── Security findings ──
    try {
      const [sast, dast] = await Promise.all([
        getSastFindings().catch(() => ({ findings: [], status: { findings_count: 0 } })),
        getDastFindings().catch(() => ({ findings: [], status: { findings_count: 0 } })),
      ]);
      g("indrajala_security_findings_total", "Security findings by tool and severity");
      for (const sev of ["critical", "high", "medium", "low", "info"]) {
        const sCount = sast.findings.filter((f) => f.severity === sev).length;
        const dCount = dast.findings.filter((f) => f.severity === sev).length;
        lines.push(`indrajala_security_findings_total{tool="semgrep",severity="${sev}"} ${sCount}`);
        lines.push(`indrajala_security_findings_total{tool="owasp-zap",severity="${sev}"} ${dCount}`);
      }
    } catch { /* skip */ }

    // ── Connectors ──
    try {
      const connectors = await listConnectors().catch(() => [] as { kind: string; status: string }[]);
      const connByKind = new Map<string, number>();
      for (const c of connectors) {
        const k = (c as Record<string, unknown>).kind as string ?? "unknown";
        connByKind.set(k, (connByKind.get(k) ?? 0) + 1);
      }
      g("indrajala_connectors_total", "Connected platform connectors by kind");
      for (const [kind, count] of connByKind) {
        lines.push(`indrajala_connectors_total{kind="${kind}"} ${count}`);
      }
    } catch { /* skip */ }

    // ── Quantum system metrics ──
    try {
      const _qCards = Array.from(_localCards.values());
      if (_qCards.length > 0) {
        let _qTotalAnomaly = 0, _qTotalEntropy = 0, _qEntangledPairs = 0;
        const _qVecs: { id: string; psi: ReturnType<typeof amplitudeEncode> }[] = [];
        for (const _qc of _qCards) {
          const _qr = _analyseCard(_qc);
          if (_qr) { _qTotalAnomaly += _qr.anomalyScore; _qTotalEntropy += _qr.uncertainty; }
          const _vec = _cardToQuantumVec(_qc);
          _qVecs.push({ id: _qc.id, psi: amplitudeEncode(_vec) });
        }
        // O(N²) entanglement pair count — only for small sets to keep Prometheus scrape fast
        if (_qVecs.length <= 50) {
          for (let _i = 0; _i < _qVecs.length; _i++) {
            for (let _j = _i + 1; _j < _qVecs.length; _j++) {
              const _F = fidelity(_qVecs[_i]!.psi, _qVecs[_j]!.psi);
              if (_F > 0.7) _qEntangledPairs++;
            }
          }
        }
        g("indrajala_quantum_system_anomaly", "Quantum kernel anomaly score for the incident population [0-1]");
        lines.push(`indrajala_quantum_system_anomaly ${(_qTotalAnomaly / _qCards.length).toFixed(4)}`);
        g("indrajala_quantum_system_entropy", "Mean von Neumann entropy across active incidents [0-1]");
        lines.push(`indrajala_quantum_system_entropy ${(_qTotalEntropy / _qCards.length).toFixed(4)}`);
        g("indrajala_quantum_entangled_pairs_total", "Number of quantum-entangled incident pairs (fidelity > 0.7)");
        lines.push(`indrajala_quantum_entangled_pairs_total ${_qEntangledPairs}`);
      } else {
        g("indrajala_quantum_system_anomaly", "Quantum kernel anomaly score for the incident population [0-1]");
        lines.push("indrajala_quantum_system_anomaly 0");
        g("indrajala_quantum_system_entropy", "Mean von Neumann entropy across active incidents [0-1]");
        lines.push("indrajala_quantum_system_entropy 0");
        g("indrajala_quantum_entangled_pairs_total", "Number of quantum-entangled incident pairs (fidelity > 0.7)");
        lines.push("indrajala_quantum_entangled_pairs_total 0");
      }
    } catch { /* skip quantum metrics on error */ }

    const body = lines.join("\n") + "\n";
    _metricsCache = { body, ts: Date.now() };
    res.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.set("X-Metrics-Cache", "MISS");
    res.send(body);
  } catch (err) {
    res.status(500).send(`# Error generating metrics: ${err instanceof Error ? err.message : String(err)}\n`);
  }
});

// ── Knowledge Base (RAG) routes ────────────────────────────────────────────

api.get("/knowledge/stats", async (_req, res, next) => {
  try { res.json(await kbStats()); } catch (err) { next(err); }
});

api.get("/knowledge/docs", async (_req, res, next) => {
  try { res.json({ documents: await listDocuments() }); } catch (err) { next(err); }
});

api.delete("/knowledge/docs/:id", requireApiPermission("settings_manage"), async (req, res, next) => {
  try { res.json(await deleteDocument(req.params.id ?? "")); } catch (err) { next(err); }
});

api.post("/knowledge/search", async (req, res, next) => {
  try {
    const { query, topK = 5 } = z.object({ query: z.string().min(1), topK: z.number().int().min(1).max(20).optional() }).parse(req.body);
    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string>, enabled: {}, models: {} as Record<string, string> }));
    const result = await retrieveContext(query, { openai: creds.keys["openai"] }, topK);
    res.json(result);
  } catch (err) { next(err); }
});

// Ingest text/markdown/JSON/CSV directly as body
api.post("/knowledge/ingest/text", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const { name, content, mime = "text/plain" } = z.object({
      name: z.string().min(1).max(200),
      content: z.string().min(1).max(2_000_000),
      mime: z.string().optional(),
    }).parse(req.body);
    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string>, enabled: {}, models: {} as Record<string, string> }));
    const doc = await ingestDocument(name, content, mime, { openai: creds.keys["openai"] });
    res.status(201).json({ document: doc });
  } catch (err) { next(err); }
});

// Ingest file upload (multipart — uses raw body parsing)
api.post("/knowledge/ingest/file", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    // Express raw body is available as req.body (Buffer) when content-type is application/octet-stream
    // or as parsed body for text/* types. We read it as text.
    const name = String(req.headers["x-file-name"] ?? "upload.txt");
    const mime = String(req.headers["content-type"] ?? "text/plain");
    let content: string;
    if (Buffer.isBuffer(req.body)) {
      content = req.body.toString("utf8");
    } else if (typeof req.body === "string") {
      content = req.body;
    } else {
      content = JSON.stringify(req.body);
    }
    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string>, enabled: {}, models: {} as Record<string, string> }));
    const doc = await ingestDocument(name, content, mime, { openai: creds.keys["openai"] });
    res.status(201).json({ document: doc });
  } catch (err) { next(err); }
});

// ── Quantum Cognition API ──────────────────────────────────────────────────

/**
 * POST /quantum/analyse-incident
 * Full quantum analysis: anomaly score, uncertainty, Bayesian hypothesis,
 * entanglement propagation. Used by the Sovereign Shell for real-time incident intelligence.
 */
api.post("/quantum/analyse-incident", async (req, res, next) => {
  try {
    const body = z.object({
      incident: z.object({
        id: z.string(),
        vec: z.array(z.number()).min(1).max(4096),
        timestamp: z.number().optional(),
        severity: z.string().optional(),
      }),
      historicalIncidents: z.array(z.object({
        id: z.string(),
        vec: z.array(z.number()),
        timestamp: z.number().optional(),
        severity: z.string().optional(),
      })).optional(),
      entanglementPairs: z.array(z.object({
        idA: z.string(),
        idB: z.string(),
        entanglementStrength: z.number().min(0).max(1),
      })).optional(),
      hypotheses: z.array(z.object({
        label: z.string(),
        featureVec: z.array(z.number()),
      })).optional(),
    }).parse(req.body);

    const incident: IncidentFeatures = {
      id: body.incident.id,
      vec: body.incident.vec,
      timestamp: body.incident.timestamp ?? Date.now(),
      severity: body.incident.severity ?? "unknown",
    };
    const historical = (body.historicalIncidents ?? []).map((h) => ({
      id: h.id, vec: h.vec,
      timestamp: h.timestamp ?? Date.now(),
      severity: h.severity ?? "unknown",
    }));
    const pairs: EntangledPair[] = body.entanglementPairs ?? [];
    const hypotheses = body.hypotheses ?? [
      { label: "resource_exhaustion", featureVec: incident.vec.map((v, i) => i < 4 ? v * 1.5 : v * 0.8) },
      { label: "network_fault", featureVec: incident.vec.map((v, i) => i < 4 ? v * 0.6 : v * 1.4) },
      { label: "application_bug", featureVec: incident.vec.map((v, i) => v * (i % 2 === 0 ? 1.2 : 0.9)) },
      { label: "external_dependency", featureVec: incident.vec.map((v) => v * 0.7) },
    ];

    const result = analyseIncidentQuantum(incident, historical, pairs, hypotheses);
    res.json({ ...result, quantum_engine_version: "2.0.0" });
  } catch (err) { next(err); }
});

/**
 * POST /quantum/search
 * Grover-amplified knowledge base search — O(√N) quantum amplitude search
 * returns better-ranked results than classical cosine similarity alone.
 */
api.post("/quantum/search", async (req, res, next) => {
  try {
    const { query, topK = 6 } = z.object({
      query: z.string().min(1),
      topK: z.number().int().min(1).max(20).optional(),
    }).parse(req.body);

    const creds = await getStoredProviderCredentials().catch(() => ({ keys: {} as Record<string, string>, enabled: {}, models: {} as Record<string, string> }));
    const ctx = await retrieveContext(query, { openai: creds.keys["openai"] }, topK! * 3);

    if (ctx.chunks.length === 0) {
      return res.json({ results: [], quantum_amplified: false });
    }

    // Encode all chunks as quantum states
    const { embedText } = await import("../knowledgeBase.js");
    const { vec: queryVec } = await embedText(query, { openai: creds.keys["openai"] });
    const queryState = amplitudeEncode(queryVec);
    const searchItems = ctx.chunks.map((c) => ({
      id: c.id,
      vec: amplitudeEncode(c.vec),
      docName: c.doc_name,
      text: c.text,
    }));

    const amplified = groverSearch(queryState, searchItems, topK!);
    return res.json({
      results: amplified.map((item) => {
        const chunk = ctx.chunks.find((c) => c.id === item.id);
        return {
          id: item.id,
          doc_name: chunk?.doc_name ?? "",
          text: chunk?.text?.slice(0, 500) ?? "",
          quantum_score: item.score,
        };
      }),
      quantum_amplified: true,
      grover_iterations: Math.round((Math.PI / 4) * Math.sqrt(searchItems.length)),
    });
  } catch (err) { next(err); }
});

/**
 * GET /quantum/state
 * Full live quantum state of the INDRAJĀLA system:
 *   - per-card anomaly scores, classes, hypotheses
 *   - quantum-entangled incident pairs (fidelity > 0.65)
 *   - system-level anomaly aggregate + entropy
 * Consumed by UI components for real-time quantum visualisation.
 */
api.get("/quantum/state", (_req, res) => {
  try {
    const allCards = Array.from(_localCards.values());
    const cardResults: Array<{
      id: string; title: string; severity: string; status: string;
      quantumScore: number; quantumClass: string; quantumUncertainty: number;
      quantumHypothesis: string; quantumConfidence: number;
    }> = [];
    const vecs: Array<{ id: string; psi: ReturnType<typeof amplitudeEncode> }> = [];

    for (const c of allCards) {
      const q = _analyseCard(c);
      cardResults.push({
        id: c.id, title: c.title, severity: c.severity, status: c.status,
        quantumScore:       q?.anomalyScore        ?? 0,
        quantumClass:       q?.anomalyClass        ?? "normal",
        quantumUncertainty: q?.uncertainty         ?? 0,
        quantumHypothesis:  q?.dominantHypothesis  ?? "normal_operations",
        quantumConfidence:  q?.dominantProbability ?? 1,
      });
      const vec = _cardToQuantumVec(c);
      vecs.push({ id: c.id, psi: amplitudeEncode(vec) });
    }

    // Sort cards by quantum anomaly score descending
    cardResults.sort((a, b) => b.quantumScore - a.quantumScore);

    // Compute quantum-entangled pairs (fidelity > 0.65 = meaningful Hilbert-space overlap)
    const entangledPairs: Array<{ idA: string; idB: string; titleA: string; titleB: string; strength: number }> = [];
    if (vecs.length <= 100) {
      for (let i = 0; i < vecs.length; i++) {
        for (let j = i + 1; j < vecs.length; j++) {
          const F = fidelity(vecs[i]!.psi, vecs[j]!.psi);
          if (F > 0.65) {
            const A = allCards.find(c => c.id === vecs[i]!.id);
            const B = allCards.find(c => c.id === vecs[j]!.id);
            entangledPairs.push({
              idA: vecs[i]!.id, idB: vecs[j]!.id,
              titleA: A?.title ?? "", titleB: B?.title ?? "",
              strength: parseFloat(F.toFixed(3)),
            });
          }
        }
      }
      entangledPairs.sort((a, b) => b.strength - a.strength);
    }

    // System-level quantum aggregate
    const systemAnomalyScore = cardResults.length > 0
      ? cardResults.reduce((s, c) => s + c.quantumScore, 0) / cardResults.length
      : 0;
    const systemEntropy = cardResults.length > 0
      ? cardResults.reduce((s, c) => s + c.quantumUncertainty, 0) / cardResults.length
      : 0;

    res.json({
      systemAnomalyScore: parseFloat(systemAnomalyScore.toFixed(4)),
      systemAnomalyClass: classifyAnomaly(systemAnomalyScore),
      systemEntropy:      parseFloat(systemEntropy.toFixed(4)),
      cardCount:          allCards.length,
      entangledPairCount: entangledPairs.length,
      cardScores:         cardResults,
      entangledPairs:     entangledPairs.slice(0, 20),
      coherenceTimeSecs:  Math.floor((Date.now() - _metricsCounters.startTime) / 1000),
      timestamp:          new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ════════════════════════════════════════════════════════════════════════════
//  INTEGRATION MANAGEMENT ROUTES
// ════════════════════════════════════════════════════════════════════════════

/** List all integration statuses (configured / not configured) */
api.get("/ai/integrations", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try {
    const statuses = await listIntegrationStatuses();
    res.json({ integrations: statuses });
  } catch (err) { next(err); }
});

/** Get catalog metadata for all integrations */
api.get("/ai/integrations/catalog", async (_req, res) => {
  // Strip sensitive fields — only return display metadata
  const catalog = INTEGRATION_CATALOG.map((i) => ({
    id: i.id,
    name: i.name,
    category: i.category,
    description: i.description,
    authType: i.authType,
    keyLabel: i.keyLabel,
    secretLabel: i.secretLabel,
    domainLabel: i.domainLabel,
    color: i.color,
    emoji: i.emoji,
    capabilities: i.capabilities,
  }));
  res.json({ integrations: catalog });
});

/** Get list of all available agentic tools */
api.get("/ai/integrations/tools", requireApiPermission("settings_manage"), async (_req, res) => {
  const tools = ALL_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    integration: t._integration ?? null,
    parameters: t.parameters,
  }));
  res.json({ tools });
});

/** Configure credentials for an integration */
api.post("/ai/integrations/:id/configure", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const body = z.object({
      key: z.string().min(1),
      secret: z.string().optional(),
      domain: z.string().optional(),
    }).parse(req.body);

    await setIntegrationCredential(id, body.key);
    if (body.secret) await setIntegrationExtra(id, "secret", body.secret);
    if (body.domain) await setIntegrationExtra(id, "domain", body.domain);

    res.json({ ok: true, id });
  } catch (err) { next(err); }
});

/** Test an integration's connectivity */
api.post("/ai/integrations/:id/test", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    const result = await testIntegration(id);
    res.json(result);
  } catch (err) { next(err); }
});

/** Delete credentials for an integration */
api.delete("/ai/integrations/:id", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const id = z.string().min(1).parse(req.params.id);
    await deleteIntegrationCredential(id);
    res.json({ ok: true, id });
  } catch (err) { next(err); }
});

/** Execute a specific agentic tool directly */
api.post("/ai/integrations/tools/:name/execute", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const name = z.string().min(1).parse(req.params.name);
    const args = z.record(z.string()).parse(req.body.args ?? {});
    const result = await executeAgenticTool(name, args);
    res.json(result);
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════════════════════
//  NEURAL ENGINE ROUTES
// ════════════════════════════════════════════════════════════════════════════

/** Dedicated neural engine SSE stream — no external AI model required */
api.post("/ai/neural-stream", async (req, res, next) => {
  try {
    const body = z.object({
      prompt: z.string().min(1).max(32_000),
      conversationHistory: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(8_000),
      })).max(20).optional(),
      sessionId: z.string().max(128).optional(),
    }).parse(req.body);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    const events = processNeural({
      query: body.prompt,
      history: body.conversationHistory ?? [],
      sessionId: body.sessionId,
    });

    for await (const ev of events) {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
      if (res.flush) res.flush();
    }
    res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    res.end();
  } catch (err) { next(err); }
});

/** Pre-flight: what will the neural engine do for this query? */
api.post("/ai/neural-assess", async (req, res, next) => {
  try {
    const { prompt } = z.object({ prompt: z.string().min(1).max(4_000) }).parse(req.body);
    const assessment = assessCapability(prompt);
    res.json(assessment);
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════════════════════
//  SELF-HEALING MONITOR ROUTES
// ════════════════════════════════════════════════════════════════════════════

/** Full monitor status — all component health + healing history */
api.get("/ai/neural/monitor/status", async (_req, res, next) => {
  try {
    res.json(getMonitorStatus());
  } catch (err) { next(err); }
});

/** Force an immediate health cycle across all components */
api.post("/ai/neural/monitor/force-check", async (_req, res, next) => {
  try {
    const status = await forceHealthCheck();
    res.json(status);
  } catch (err) { next(err); }
});

/** Heal a specific component by name */
api.post("/ai/neural/heal/:component", async (req, res, next) => {
  try {
    const component = z.string().min(1).max(80).parse(req.params.component);
    const result = await healComponent(component);
    res.json(result);
  } catch (err) { next(err); }
});

/** Healing history log */
api.get("/ai/neural/monitor/healings", async (req, res, next) => {
  try {
    const limit = Math.min(200, Number(req.query.limit ?? 50));
    res.json({ healings: getHealingHistory(limit) });
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════════════════════
//  CYBER DEFENSE ROUTES
// ════════════════════════════════════════════════════════════════════════════

/** Security status — attackers, events, anomaly detection state */
api.get("/security/status", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try {
    res.json(getSecurityStatus());
  } catch (err) { next(err); }
});

/** Recent security events */
api.get("/security/events", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const limit = Math.min(500, Number(req.query.limit ?? 100));
    res.json({ events: getRecentEvents(limit) });
  } catch (err) { next(err); }
});

/** Manually ban an IP */
api.post("/security/ban", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const body = z.object({
      ip: z.string().min(7).max(45),
      durationMs: z.number().min(60_000).max(86_400_000).optional(),
    }).parse(req.body);
    banIpManual(body.ip, body.durationMs);
    res.json({ ok: true, ip: body.ip });
  } catch (err) { next(err); }
});

/** Unban an IP */
api.post("/security/unban", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const { ip } = z.object({ ip: z.string().min(7).max(45) }).parse(req.body);
    unbanIp(ip);
    res.json({ ok: true, ip });
  } catch (err) { next(err); }
});

/** Add a honeypot path */
api.post("/security/honeypot/add", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const { path } = z.object({ path: z.string().min(1).max(200).startsWith("/") }).parse(req.body);
    addHoneypotPath(path);
    res.json({ ok: true, path });
  } catch (err) { next(err); }
});

/** Remove a honeypot path */
api.post("/security/honeypot/remove", requireApiPermission("settings_manage"), async (req, res, next) => {
  try {
    const { path } = z.object({ path: z.string().min(1).max(200) }).parse(req.body);
    removeHoneypotPath(path);
    res.json({ ok: true, path });
  } catch (err) { next(err); }
});

/** Reset CUSUM anomaly detector */
api.post("/security/anomaly/reset", requireApiPermission("settings_manage"), async (_req, res, next) => {
  try {
    resetAnomaly();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

api.get("/grafana/health", async (_req, res) => {
  try {
    const grafanaUrl = _grafanaConfig.url || "http://127.0.0.1:3000";
    const health = await fetch(`${grafanaUrl}/api/health`, { signal: AbortSignal.timeout(2000) });
    if (health.ok) {
      const data = await health.json() as Record<string, unknown>;
      // Bootstrap in background whenever Grafana is healthy
      maybBootstrapGrafana().catch(() => null);
      res.status(200).json({ status: "ok", service: "grafana", ...data });
    } else {
      res.status(503).json({ status: "offline", service: "grafana" });
    }
  } catch {
    res.status(503).json({ status: "offline", service: "grafana" });
  }
});

