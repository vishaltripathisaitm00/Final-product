/**
 * INDRAJĀLA Agentic Tool Registry
 *
 * Quantum-enhanced tool selection via amplitude encoding + Grover search.
 * All executors make real API calls — zero mock data.
 *
 * Tool namespaces:
 *   core      — web_search, web_fetch, calculator, image_generate
 *   notion    — search, create_page, update_page, list_databases, query_database
 *   github    — search_repos, list_issues, create_issue, get_file, list_prs
 *   slack     — list_channels, post_message, search_messages
 *   linear    — list_issues, create_issue, update_issue, list_projects
 *   figma     — list_files, get_file, export_node
 *   jira      — search_issues, create_issue, update_issue, list_projects
 *   airtable  — list_bases, list_tables, query_records, create_record
 *   confluence— search, get_page, create_page
 *   discord   — list_guilds, list_channels, send_message
 */

import { amplitudeEncode, groverSearch } from "./quantumCognition.js";
import {
  getIntegrationCredential,
  getIntegrationExtra,
  getConfiguredIntegrationIds,
} from "./integrations.js";
import { webSearchTool, webFetchTool } from "./webTools.js";

// Vault keys for the image_generate tool — set per request from the chat path
// so the agentic image tool uses the operator's configured providers (HF /
// Gemini / Together…) instead of only keyless fallbacks.
let _imageKeys: Record<string, string> = {};
export function setImageKeys(keys: Record<string, string>): void { _imageKeys = keys || {}; }

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ToolDef {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required: string[];
  };
  /** Feature vector for quantum relevance scoring (16-dim) */
  _featureVec: number[];
  /** Which integration this belongs to (undefined = always available) */
  _integration?: string;
}

export interface ToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

// ── Feature dimensions (16) ───────────────────────────────────────────────────
// [0] web      [1] search    [2] read      [3] write
// [4] code     [5] design    [6] project   [7] comms
// [8] data     [9] docs      [10] media    [11] calc
// [12] notion  [13] github   [14] linear   [15] figma

// ── Master tool catalogue ─────────────────────────────────────────────────────

export const ALL_TOOLS: ToolDef[] = [
  // ── Core ──────────────────────────────────────────────────────────────────
  {
    name: "web_search",
    description: "Search the live web for current information, news, facts, or research.",
    parameters: {
      type: "object",
      properties: { query: { type: "string", description: "Search query" } },
      required: ["query"],
    },
    _featureVec: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    name: "web_fetch",
    description: "Fetch and read the text content of a URL.",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: "Full URL to fetch" } },
      required: ["url"],
    },
    _featureVec: [1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    name: "calculator",
    description: "Evaluate mathematical expressions including algebra, trigonometry, and constants.",
    parameters: {
      type: "object",
      properties: { expression: { type: "string", description: "Math expression to evaluate" } },
      required: ["expression"],
    },
    _featureVec: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
  },
  {
    name: "quantum_optimize",
    description: "Quantum-annealing optimizer (QUBO/Simulated Quantum Annealing — the D-Wave method) for NP-hard ops decisions. problem='placement': optimally bin-pack workloads onto nodes with capacity + HA spread. problem='remediation': pick the best subset of fix actions maximizing benefit under a risk budget. Use when the user asks where to place/schedule workloads or which remediation actions to take under constraints.",
    parameters: {
      type: "object",
      properties: {
        problem: { type: "string", description: "'placement' (default) or 'remediation'", enum: ["placement", "remediation"] },
        workloads: { type: "string", description: "JSON array [{name,cpu,mem}] (for placement)" },
        nodes: { type: "string", description: "JSON array [{name,cpu,mem}] of node capacities (for placement)" },
        actions: { type: "string", description: "JSON array [{name,benefit,risk}] (for remediation)" },
        risk_budget: { type: "string", description: "max total risk (for remediation)" },
      },
      required: ["problem"],
    },
    _featureVec: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 1],
  },
  {
    name: "code_exec",
    description: "Run code and get the real result. Use for data analysis, calculations beyond a calculator, parsing/transforming text, simulations, charts (print results), and any task where executing code is more reliable than reasoning it out. Returns stdout/stderr. Prefer python.",
    parameters: {
      type: "object",
      properties: {
        code: { type: "string", description: "The complete program to run. Print() what you want back." },
        language: { type: "string", description: "python (default), node, or bash", enum: ["python", "node", "bash"] },
      },
      required: ["code"],
    },
    _featureVec: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0],
  },
  {
    name: "image_generate",
    description: "Generate an image from a text description using AI image synthesis.",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Detailed image description" },
        model: { type: "string", description: "Model: flux (default), turbo, gptimage", enum: ["flux", "turbo", "gptimage"] },
      },
      required: ["prompt"],
    },
    _featureVec: [0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
  },

  // ── Notion ─────────────────────────────────────────────────────────────────
  {
    name: "notion_search",
    description: "Search pages and databases in Notion.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        filter_type: { type: "string", description: "Filter: page or database", enum: ["page", "database"] },
      },
      required: ["query"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    _integration: "notion",
  },
  {
    name: "notion_create_page",
    description: "Create a new page in a Notion database or as a child of a page.",
    parameters: {
      type: "object",
      properties: {
        parent_id: { type: "string", description: "Parent page or database ID" },
        title: { type: "string", description: "Page title" },
        content: { type: "string", description: "Markdown content for the page body" },
      },
      required: ["parent_id", "title"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    _integration: "notion",
  },
  {
    name: "notion_update_page",
    description: "Update properties or content of an existing Notion page.",
    parameters: {
      type: "object",
      properties: {
        page_id: { type: "string", description: "Notion page ID" },
        title: { type: "string", description: "New title (optional)" },
        content: { type: "string", description: "New content to append (optional)" },
        properties: { type: "string", description: "JSON string of property updates" },
      },
      required: ["page_id"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    _integration: "notion",
  },
  {
    name: "notion_query_database",
    description: "Query a Notion database with filters and sorting.",
    parameters: {
      type: "object",
      properties: {
        database_id: { type: "string", description: "Notion database ID" },
        filter: { type: "string", description: "Notion filter object as JSON string" },
        sorts: { type: "string", description: "Sorts array as JSON string" },
        page_size: { type: "string", description: "Max results (default 20)" },
      },
      required: ["database_id"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0],
    _integration: "notion",
  },
  {
    name: "notion_list_databases",
    description: "List all databases the integration has access to in Notion.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 0, 0],
    _integration: "notion",
  },

  // ── GitHub ────────────────────────────────────────────────────────────────
  {
    name: "github_search_repos",
    description: "Search GitHub repositories by keyword, language, or topic.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "GitHub search query (supports qualifiers like language:typescript)" },
        sort: { type: "string", description: "Sort by: stars, forks, updated", enum: ["stars", "forks", "updated"] },
        per_page: { type: "string", description: "Results per page (max 30)" },
      },
      required: ["query"],
    },
    _featureVec: [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    _integration: "github",
  },
  {
    name: "github_list_issues",
    description: "List issues or pull requests in a GitHub repository.",
    parameters: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repo owner" },
        repo: { type: "string", description: "Repo name" },
        state: { type: "string", description: "open, closed, or all", enum: ["open", "closed", "all"] },
        labels: { type: "string", description: "Comma-separated label names" },
        per_page: { type: "string", description: "Results per page (max 30)" },
      },
      required: ["owner", "repo"],
    },
    _featureVec: [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    _integration: "github",
  },
  {
    name: "github_create_issue",
    description: "Create a new issue in a GitHub repository.",
    parameters: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repo owner" },
        repo: { type: "string", description: "Repo name" },
        title: { type: "string", description: "Issue title" },
        body: { type: "string", description: "Issue body in markdown" },
        labels: { type: "string", description: "Comma-separated label names" },
      },
      required: ["owner", "repo", "title"],
    },
    _featureVec: [0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    _integration: "github",
  },
  {
    name: "github_get_file",
    description: "Read a file from a GitHub repository.",
    parameters: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repo owner" },
        repo: { type: "string", description: "Repo name" },
        path: { type: "string", description: "File path within repo" },
        ref: { type: "string", description: "Branch, tag, or commit SHA (default: main)" },
      },
      required: ["owner", "repo", "path"],
    },
    _featureVec: [0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    _integration: "github",
  },
  {
    name: "github_list_prs",
    description: "List pull requests in a GitHub repository.",
    parameters: {
      type: "object",
      properties: {
        owner: { type: "string", description: "Repo owner" },
        repo: { type: "string", description: "Repo name" },
        state: { type: "string", description: "open, closed, or all", enum: ["open", "closed", "all"] },
        per_page: { type: "string", description: "Results per page (max 30)" },
      },
      required: ["owner", "repo"],
    },
    _featureVec: [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    _integration: "github",
  },

  // ── Slack ──────────────────────────────────────────────────────────────────
  {
    name: "slack_list_channels",
    description: "List channels in the connected Slack workspace.",
    parameters: {
      type: "object",
      properties: {
        types: { type: "string", description: "Channel types: public_channel, private_channel, mpim, im" },
        limit: { type: "string", description: "Max channels to return (default 20)" },
      },
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "slack",
  },
  {
    name: "slack_post_message",
    description: "Send a message to a Slack channel or DM.",
    parameters: {
      type: "object",
      properties: {
        channel: { type: "string", description: "Channel ID or name (e.g. #general)" },
        text: { type: "string", description: "Message text (supports Slack mrkdwn)" },
        thread_ts: { type: "string", description: "Thread timestamp to reply in thread" },
      },
      required: ["channel", "text"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "slack",
  },
  {
    name: "slack_search_messages",
    description: "Search messages across the Slack workspace.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query with optional modifiers like in:#channel or from:@user" },
        count: { type: "string", description: "Max results (default 10)" },
      },
      required: ["query"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "slack",
  },

  // ── Linear ─────────────────────────────────────────────────────────────────
  {
    name: "linear_list_issues",
    description: "List issues in Linear with optional filters.",
    parameters: {
      type: "object",
      properties: {
        team_id: { type: "string", description: "Team ID to filter by" },
        state: { type: "string", description: "State filter: backlog, started, completed, cancelled" },
        assignee_id: { type: "string", description: "Assignee user ID" },
        first: { type: "string", description: "Max results (default 20)" },
      },
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "linear",
  },
  {
    name: "linear_create_issue",
    description: "Create a new issue in Linear.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Issue title" },
        description: { type: "string", description: "Issue description in markdown" },
        team_id: { type: "string", description: "Team ID (required)" },
        priority: { type: "string", description: "Priority: 0=none, 1=urgent, 2=high, 3=medium, 4=low" },
        label_ids: { type: "string", description: "Comma-separated label IDs" },
      },
      required: ["title", "team_id"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "linear",
  },
  {
    name: "linear_update_issue",
    description: "Update an existing Linear issue.",
    parameters: {
      type: "object",
      properties: {
        issue_id: { type: "string", description: "Linear issue ID" },
        title: { type: "string", description: "New title" },
        description: { type: "string", description: "New description" },
        state_id: { type: "string", description: "New state ID" },
        priority: { type: "string", description: "Priority: 0=none, 1=urgent, 2=high, 3=medium, 4=low" },
      },
      required: ["issue_id"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "linear",
  },
  {
    name: "linear_list_projects",
    description: "List all projects in the Linear workspace.",
    parameters: {
      type: "object",
      properties: {
        team_id: { type: "string", description: "Team ID to filter by" },
      },
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "linear",
  },

  // ── Figma ──────────────────────────────────────────────────────────────────
  {
    name: "figma_list_files",
    description: "List files in a Figma project or team.",
    parameters: {
      type: "object",
      properties: {
        project_id: { type: "string", description: "Figma project ID" },
      },
      required: ["project_id"],
    },
    _featureVec: [0, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    _integration: "figma",
  },
  {
    name: "figma_get_file",
    description: "Get the content and structure of a Figma file.",
    parameters: {
      type: "object",
      properties: {
        file_key: { type: "string", description: "Figma file key from the URL" },
        depth: { type: "string", description: "Node tree depth (default 2)" },
      },
      required: ["file_key"],
    },
    _featureVec: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    _integration: "figma",
  },
  {
    name: "figma_export_node",
    description: "Export a Figma node as an image URL.",
    parameters: {
      type: "object",
      properties: {
        file_key: { type: "string", description: "Figma file key" },
        node_id: { type: "string", description: "Node ID to export" },
        format: { type: "string", description: "Export format: png, svg, jpg, pdf", enum: ["png", "svg", "jpg", "pdf"] },
        scale: { type: "string", description: "Export scale (default 1)" },
      },
      required: ["file_key", "node_id"],
    },
    _featureVec: [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    _integration: "figma",
  },

  // ── Jira ───────────────────────────────────────────────────────────────────
  {
    name: "jira_search_issues",
    description: "Search Jira issues using JQL.",
    parameters: {
      type: "object",
      properties: {
        jql: { type: "string", description: "Jira Query Language expression (e.g. project=PROJ AND status=Open)" },
        max_results: { type: "string", description: "Max results (default 20)" },
        fields: { type: "string", description: "Comma-separated fields to return" },
      },
      required: ["jql"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "jira",
  },
  {
    name: "jira_create_issue",
    description: "Create a new Jira issue.",
    parameters: {
      type: "object",
      properties: {
        project_key: { type: "string", description: "Jira project key (e.g. PROJ)" },
        summary: { type: "string", description: "Issue summary/title" },
        description: { type: "string", description: "Issue description" },
        issue_type: { type: "string", description: "Issue type: Bug, Story, Task, Epic", enum: ["Bug", "Story", "Task", "Epic", "Subtask"] },
        priority: { type: "string", description: "Priority: Highest, High, Medium, Low, Lowest" },
        labels: { type: "string", description: "Comma-separated labels" },
      },
      required: ["project_key", "summary"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "jira",
  },
  {
    name: "jira_update_issue",
    description: "Update an existing Jira issue.",
    parameters: {
      type: "object",
      properties: {
        issue_key: { type: "string", description: "Issue key (e.g. PROJ-123)" },
        summary: { type: "string", description: "New summary" },
        description: { type: "string", description: "New description" },
        status_name: { type: "string", description: "Transition to status name (e.g. In Progress, Done)" },
        priority: { type: "string", description: "New priority" },
      },
      required: ["issue_key"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "jira",
  },
  {
    name: "jira_list_projects",
    description: "List all Jira projects the user has access to.",
    parameters: {
      type: "object",
      properties: {
        max_results: { type: "string", description: "Max results (default 20)" },
      },
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
    _integration: "jira",
  },

  // ── Airtable ───────────────────────────────────────────────────────────────
  {
    name: "airtable_list_bases",
    description: "List all Airtable bases the integration can access.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    _integration: "airtable",
  },
  {
    name: "airtable_list_tables",
    description: "List tables in an Airtable base.",
    parameters: {
      type: "object",
      properties: {
        base_id: { type: "string", description: "Airtable base ID (starts with app)" },
      },
      required: ["base_id"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    _integration: "airtable",
  },
  {
    name: "airtable_query_records",
    description: "Query records from an Airtable table with optional filter formula.",
    parameters: {
      type: "object",
      properties: {
        base_id: { type: "string", description: "Airtable base ID" },
        table_name: { type: "string", description: "Table name or ID" },
        filter_formula: { type: "string", description: "Airtable formula string for filtering" },
        max_records: { type: "string", description: "Max records (default 20)" },
        fields: { type: "string", description: "Comma-separated field names to return" },
      },
      required: ["base_id", "table_name"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    _integration: "airtable",
  },
  {
    name: "airtable_create_record",
    description: "Create a new record in an Airtable table.",
    parameters: {
      type: "object",
      properties: {
        base_id: { type: "string", description: "Airtable base ID" },
        table_name: { type: "string", description: "Table name" },
        fields: { type: "string", description: "JSON object of field name → value pairs" },
      },
      required: ["base_id", "table_name", "fields"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    _integration: "airtable",
  },

  // ── Confluence ─────────────────────────────────────────────────────────────
  {
    name: "confluence_search",
    description: "Search Confluence content using CQL.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "CQL search query or plain text" },
        limit: { type: "string", description: "Max results (default 10)" },
      },
      required: ["query"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    _integration: "confluence",
  },
  {
    name: "confluence_get_page",
    description: "Get the content of a Confluence page by ID.",
    parameters: {
      type: "object",
      properties: {
        page_id: { type: "string", description: "Confluence page ID" },
      },
      required: ["page_id"],
    },
    _featureVec: [0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    _integration: "confluence",
  },
  {
    name: "confluence_create_page",
    description: "Create a new Confluence page in a space.",
    parameters: {
      type: "object",
      properties: {
        space_key: { type: "string", description: "Confluence space key" },
        title: { type: "string", description: "Page title" },
        content: { type: "string", description: "Page content in storage format or HTML" },
        parent_id: { type: "string", description: "Parent page ID (optional)" },
      },
      required: ["space_key", "title", "content"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    _integration: "confluence",
  },

  // ── Discord ─────────────────────────────────────────────────────────────────
  {
    name: "discord_list_guilds",
    description: "List Discord servers (guilds) the bot is a member of.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "discord",
  },
  {
    name: "discord_list_channels",
    description: "List channels in a Discord server.",
    parameters: {
      type: "object",
      properties: {
        guild_id: { type: "string", description: "Discord server (guild) ID" },
      },
      required: ["guild_id"],
    },
    _featureVec: [0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "discord",
  },
  {
    name: "discord_send_message",
    description: "Send a message to a Discord channel.",
    parameters: {
      type: "object",
      properties: {
        channel_id: { type: "string", description: "Discord channel ID" },
        content: { type: "string", description: "Message content" },
      },
      required: ["channel_id", "content"],
    },
    _featureVec: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    _integration: "discord",
  },
];

// ── Quantum Tool Selection ────────────────────────────────────────────────────

/**
 * Encode a natural-language query into the 16-dim feature space using
 * keyword matching + amplitude encoding, then run Grover-inspired search
 * over the tool catalogue to surface the most relevant tools.
 */
export async function quantumSelectTools(
  query: string,
  maxTools = 8,
): Promise<ToolDef[]> {
  const configured = await getConfiguredIntegrationIds();
  const q = query.toLowerCase();

  // Build query feature vector (16-dim, same layout as tool _featureVec)
  const qvec: number[] = [
    // [0] web
    /\b(web|http|url|internet|browse|site|online|fetch)\b/.test(q) ? 1 : 0,
    // [1] search
    /\b(search|find|look|list|show|get|query)\b/.test(q) ? 1 : 0,
    // [2] read
    /\b(read|get|fetch|view|show|display|retrieve|list)\b/.test(q) ? 1 : 0,
    // [3] write
    /\b(create|write|post|send|add|new|make|update|edit|set)\b/.test(q) ? 1 : 0,
    // [4] code
    /\b(code|repo|github|git|issue|pr|pull|commit|branch|file)\b/.test(q) ? 1 : 0,
    // [5] design
    /\b(design|figma|ui|ux|layout|prototype|wireframe|frame|component)\b/.test(q) ? 1 : 0,
    // [6] project
    /\b(project|task|ticket|jira|linear|kanban|sprint|backlog|milestone)\b/.test(q) ? 1 : 0,
    // [7] comms
    /\b(slack|discord|message|channel|dm|notify|ping|chat|mention)\b/.test(q) ? 1 : 0,
    // [8] data
    /\b(data|airtable|database|table|record|row|spreadsheet|csv)\b/.test(q) ? 1 : 0,
    // [9] docs
    /\b(doc|notion|confluence|wiki|page|note|knowledge|documentation)\b/.test(q) ? 1 : 0,
    // [10] media
    /\b(image|picture|photo|generate|draw|art|visual|export|png|svg)\b/.test(q) ? 1 : 0,
    // [11] calc
    /\b(calc|math|compute|calculate|formula|equation|number|sum|average)\b/.test(q) ? 1 : 0,
    // [12] notion
    /\bnotion\b/.test(q) ? 1 : 0,
    // [13] github
    /\bgithub\b/.test(q) ? 1 : 0,
    // [14] linear
    /\blinear\b/.test(q) ? 1 : 0,
    // [15] figma
    /\bfigma\b/.test(q) ? 1 : 0,
  ];

  const queryState = amplitudeEncode(qvec);

  // Filter: core tools always available; integration tools only if configured
  const eligible = ALL_TOOLS.filter(
    (t) => !t._integration || configured.has(t._integration),
  );

  const corpus = eligible.map((t) => ({
    id: t.name,
    vec: amplitudeEncode(t._featureVec),
    score: 0,
  }));

  const ranked = groverSearch(queryState, corpus, maxTools);
  const nameSet = new Set(ranked.map((r) => r.id));

  return eligible.filter((t) => nameSet.has(t.name));
}

// ── Tool Executor ─────────────────────────────────────────────────────────────

export async function executeAgenticTool(
  name: string,
  args: Record<string, string>,
): Promise<ToolResult> {
  let ok = false; let detail: string | undefined;
  try {
    const result = await _dispatch(name, args);
    ok = true;
    return { ok: true, data: result };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    detail = msg;
    return { ok: false, error: msg };
  } finally {
    // Record into the agent-trust ledger (real tool-execution outcome).
    try {
      const { recordAgentAction } = await import("./agentTrust.js");
      void recordAgentAction({ agentId: "tool-agent", label: "Tool Agent", specialization: name.split("_")[0] || "Tools", ok, detail });
    } catch { /* best-effort */ }
  }
}

async function _dispatch(name: string, args: Record<string, string>): Promise<unknown> {
  // ── Core tools ────────────────────────────────────────────────────────────
  if (name === "web_search") {
    return webSearchTool({ query: args.query ?? "" });
  }

  if (name === "web_fetch") {
    return webFetchTool({ url: args.url ?? "" });
  }

  if (name === "calculator") {
    return _safeCalc(args.expression ?? "");
  }

  if (name === "quantum_optimize") {
    // Quantum-annealing (QUBO/SQA) optimizer for NP-hard ops decisions.
    const { optimizePlacement, optimizeRemediation } = await import("./quantumAnneal.js");
    const parse = <T>(s: string | undefined, d: T): T => { try { return s ? JSON.parse(s) as T : d; } catch { return d; } };
    if ((args.problem ?? "placement") === "remediation") {
      const actions = parse<Array<{ name: string; benefit: number; risk: number }>>(args.actions, []);
      const budget = Number(args.risk_budget ?? 5);
      if (!actions.length) return { error: "provide actions:[{name,benefit,risk}] and risk_budget" };
      return optimizeRemediation(actions, budget);
    }
    const workloads = parse<Array<{ name: string; cpu: number; mem: number }>>(args.workloads, []);
    const nodes = parse<Array<{ name: string; cpu: number; mem: number }>>(args.nodes, []);
    if (!workloads.length || !nodes.length) return { error: "provide workloads:[{name,cpu,mem}] and nodes:[{name,cpu,mem}]" };
    return optimizePlacement(workloads, nodes);
  }

  if (name === "code_exec") {
    const { runCode } = await import("./codeInterpreter.js");
    const lang = (["python", "node", "bash"].includes(args.language ?? "") ? args.language : "python") as "python" | "node" | "bash";
    const r = await runCode(lang, args.code ?? "");
    // Compact result for the model: the output is what matters.
    return {
      ok: r.ok, language: r.language, exit_code: r.exit_code, elapsed_ms: r.elapsed_ms,
      stdout: r.stdout, stderr: r.stderr, ...(r.error ? { error: r.error } : {}),
    };
  }

  if (name === "image_generate") {
    const prompt = (args.prompt ?? "").trim();
    // Generate server-side (real bytes via the provider cascade) and fall back
    // to a local vector artwork — never a raw Pollinations URL that 402-paywalls
    // or renders broken in the browser.
    try {
      const { generateImageServerSide } = await import("./imageGen.js");
      const r = await generateImageServerSide(prompt, _imageKeys ?? {});
      if (r.ok && r.dataUrl) return { url: r.dataUrl, prompt, provider: r.provider || "ai image" };
    } catch { /* fall through to local */ }
    const { generateLocalSvg, svgToDataUrl } = await import("./svgArtGenerator.js");
    return { url: svgToDataUrl(generateLocalSvg(prompt).svg), prompt, provider: "local vector engine" };
  }

  // ── Notion ─────────────────────────────────────────────────────────────────
  if (name.startsWith("notion_")) {
    return _notion(name, args);
  }

  // ── GitHub ─────────────────────────────────────────────────────────────────
  if (name.startsWith("github_")) {
    return _github(name, args);
  }

  // ── Slack ──────────────────────────────────────────────────────────────────
  if (name.startsWith("slack_")) {
    return _slack(name, args);
  }

  // ── Linear ─────────────────────────────────────────────────────────────────
  if (name.startsWith("linear_")) {
    return _linear(name, args);
  }

  // ── Figma ──────────────────────────────────────────────────────────────────
  if (name.startsWith("figma_")) {
    return _figma(name, args);
  }

  // ── Jira ───────────────────────────────────────────────────────────────────
  if (name.startsWith("jira_")) {
    return _jira(name, args);
  }

  // ── Airtable ───────────────────────────────────────────────────────────────
  if (name.startsWith("airtable_")) {
    return _airtable(name, args);
  }

  // ── Confluence ─────────────────────────────────────────────────────────────
  if (name.startsWith("confluence_")) {
    return _confluence(name, args);
  }

  // ── Discord ─────────────────────────────────────────────────────────────────
  if (name.startsWith("discord_")) {
    return _discord(name, args);
  }

  throw new Error(`Unknown tool: ${name}`);
}

// ── Safe calculator ───────────────────────────────────────────────────────────

function _safeCalc(expr: string): { expression: string; answer: number | string } {
  const sanitised = expr.replace(/[^0-9+\-*/().,%^e\s\w]/gi, "");
  // Allow Math.* references
  const allowed = /^[\d\s+\-*/().,^%eMath.sqrtPIcossinlogpowabsfloorceiling]+$/i;
  if (!allowed.test(sanitised)) throw new Error("Expression contains disallowed characters");

  // eslint-disable-next-line no-new-func
  const fn = new Function(
    "Math",
    `"use strict"; return (${sanitised.replace(/\^/g, "**")});`,
  );
  const answer = fn(Math);
  if (typeof answer !== "number") throw new Error("Expression did not return a number");
  return { expression: expr, answer: Number.isFinite(answer) ? answer : String(answer) };
}

// ── Notion executor ───────────────────────────────────────────────────────────

async function _notion(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("notion");
  if (!token) throw new Error("Notion not configured");
  const h = { Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" };

  if (name === "notion_search") {
    const body: Record<string, unknown> = { query: args.query ?? "" };
    if (args.filter_type) body.filter = { property: "object", value: args.filter_type };
    const res = await fetch("https://api.notion.com/v1/search", { method: "POST", headers: h, body: JSON.stringify(body) });
    return res.json();
  }

  if (name === "notion_create_page") {
    const parentId = args.parent_id ?? "";
    const parent = parentId.length === 32
      ? { database_id: parentId }
      : { page_id: parentId };
    const children = args.content ? _notionMarkdownBlocks(args.content) : [];
    const body = {
      parent,
      properties: { title: { title: [{ text: { content: args.title } }] } },
      children,
    };
    const res = await fetch("https://api.notion.com/v1/pages", { method: "POST", headers: h, body: JSON.stringify(body) });
    return res.json();
  }

  if (name === "notion_update_page") {
    const props: Record<string, unknown> = {};
    if (args.title) props["title"] = { title: [{ text: { content: args.title } }] };
    if (args.properties) {
      try { Object.assign(props, JSON.parse(args.properties)); } catch { /* ignore */ }
    }
    const res = await fetch(`https://api.notion.com/v1/pages/${args.page_id}`, {
      method: "PATCH", headers: h, body: JSON.stringify({ properties: props }),
    });
    if (args.content) {
      await fetch(`https://api.notion.com/v1/blocks/${args.page_id}/children`, {
        method: "PATCH", headers: h,
        body: JSON.stringify({ children: _notionMarkdownBlocks(args.content) }),
      });
    }
    return res.json();
  }

  if (name === "notion_query_database") {
    const body: Record<string, unknown> = {};
    if (args.filter) { try { body.filter = JSON.parse(args.filter); } catch { /* ignore */ } }
    if (args.sorts) { try { body.sorts = JSON.parse(args.sorts); } catch { /* ignore */ } }
    body.page_size = parseInt(args.page_size ?? "20", 10);
    const res = await fetch(`https://api.notion.com/v1/databases/${args.database_id}/query`, {
      method: "POST", headers: h, body: JSON.stringify(body),
    });
    return res.json();
  }

  if (name === "notion_list_databases") {
    const res = await fetch("https://api.notion.com/v1/search", {
      method: "POST", headers: h,
      body: JSON.stringify({ filter: { property: "object", value: "database" } }),
    });
    return res.json();
  }

  throw new Error(`Unknown notion tool: ${name}`);
}

function _notionMarkdownBlocks(md: string) {
  return md.split("\n").filter(Boolean).slice(0, 100).map((line) => ({
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: [{ type: "text", text: { content: line.substring(0, 2000) } }] },
  }));
}

// ── GitHub executor ───────────────────────────────────────────────────────────

async function _github(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("github");
  if (!token) throw new Error("GitHub not configured");
  const h = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const base = "https://api.github.com";

  if (name === "github_search_repos") {
    const params = new URLSearchParams({ q: args.query ?? "", sort: args.sort ?? "stars", per_page: args.per_page ?? "10" });
    const res = await fetch(`${base}/search/repositories?${params}`, { headers: h });
    const data = await res.json() as { items?: unknown[] };
    return { total: (data.items ?? []).length, repos: (data.items ?? []).slice(0, 10) };
  }

  if (name === "github_list_issues") {
    const params = new URLSearchParams({ state: args.state ?? "open", per_page: args.per_page ?? "20" });
    if (args.labels) params.set("labels", args.labels);
    const res = await fetch(`${base}/repos/${args.owner}/${args.repo}/issues?${params}`, { headers: h });
    return res.json();
  }

  if (name === "github_create_issue") {
    const body: Record<string, unknown> = { title: args.title };
    if (args.body) body.body = args.body;
    if (args.labels) body.labels = args.labels.split(",").map((l) => l.trim());
    const res = await fetch(`${base}/repos/${args.owner}/${args.repo}/issues`, {
      method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    return res.json();
  }

  if (name === "github_get_file") {
    const ref = args.ref ?? "main";
    const res = await fetch(`${base}/repos/${args.owner}/${args.repo}/contents/${args.path}?ref=${ref}`, { headers: h });
    const data = await res.json() as { content?: string; encoding?: string; name?: string; size?: number };
    if (data.content && data.encoding === "base64") {
      data.content = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8").substring(0, 8000);
    }
    return data;
  }

  if (name === "github_list_prs") {
    const params = new URLSearchParams({ state: args.state ?? "open", per_page: args.per_page ?? "20" });
    const res = await fetch(`${base}/repos/${args.owner}/${args.repo}/pulls?${params}`, { headers: h });
    return res.json();
  }

  throw new Error(`Unknown github tool: ${name}`);
}

// ── Slack executor ────────────────────────────────────────────────────────────

async function _slack(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("slack");
  if (!token) throw new Error("Slack not configured");
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" };

  if (name === "slack_list_channels") {
    const params = new URLSearchParams({
      types: args.types ?? "public_channel",
      limit: args.limit ?? "20",
      exclude_archived: "true",
    });
    const res = await fetch(`https://slack.com/api/conversations.list?${params}`, { headers: h });
    return res.json();
  }

  if (name === "slack_post_message") {
    const body: Record<string, unknown> = { channel: args.channel, text: args.text };
    if (args.thread_ts) body.thread_ts = args.thread_ts;
    const res = await fetch("https://slack.com/api/chat.postMessage", { method: "POST", headers: h, body: JSON.stringify(body) });
    return res.json();
  }

  if (name === "slack_search_messages") {
    const params = new URLSearchParams({ query: args.query ?? "", count: args.count ?? "10" });
    const res = await fetch(`https://slack.com/api/search.messages?${params}`, { headers: h });
    return res.json();
  }

  throw new Error(`Unknown slack tool: ${name}`);
}

// ── Linear executor ───────────────────────────────────────────────────────────

async function _linear(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("linear");
  if (!token) throw new Error("Linear not configured");
  const h = { Authorization: token, "Content-Type": "application/json" };
  const gql = async (query: string, variables: Record<string, unknown>) => {
    const res = await fetch("https://api.linear.app/graphql", {
      method: "POST", headers: h, body: JSON.stringify({ query, variables }),
    });
    return res.json();
  };

  if (name === "linear_list_issues") {
    const filter: Record<string, unknown> = {};
    if (args.team_id) filter.team = { id: { eq: args.team_id } };
    if (args.state) filter.state = { name: { eq: args.state } };
    if (args.assignee_id) filter.assignee = { id: { eq: args.assignee_id } };
    return gql(`query($filter: IssueFilter, $first: Int) {
      issues(filter: $filter, first: $first) {
        nodes { id identifier title priority state { name } assignee { name } createdAt updatedAt }
      }
    }`, { filter, first: parseInt(args.first ?? "20", 10) });
  }

  if (name === "linear_create_issue") {
    return gql(`mutation($input: IssueCreateInput!) {
      issueCreate(input: $input) {
        success issue { id identifier title url }
      }
    }`, {
      input: {
        title: args.title,
        description: args.description,
        teamId: args.team_id,
        priority: args.priority ? parseInt(args.priority, 10) : undefined,
        labelIds: args.label_ids ? args.label_ids.split(",").map((s) => s.trim()) : undefined,
      },
    });
  }

  if (name === "linear_update_issue") {
    return gql(`mutation($id: String!, $input: IssueUpdateInput!) {
      issueUpdate(id: $id, input: $input) {
        success issue { id identifier title state { name } }
      }
    }`, {
      id: args.issue_id,
      input: {
        title: args.title,
        description: args.description,
        stateId: args.state_id,
        priority: args.priority ? parseInt(args.priority, 10) : undefined,
      },
    });
  }

  if (name === "linear_list_projects") {
    const filter: Record<string, unknown> = {};
    if (args.team_id) filter.accessibleTeams = { some: { id: { eq: args.team_id } } };
    return gql(`query($filter: ProjectFilter) {
      projects(filter: $filter) {
        nodes { id name description state startDate targetDate }
      }
    }`, { filter });
  }

  throw new Error(`Unknown linear tool: ${name}`);
}

// ── Figma executor ────────────────────────────────────────────────────────────

async function _figma(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("figma");
  if (!token) throw new Error("Figma not configured");
  const h = { "X-Figma-Token": token };

  if (name === "figma_list_files") {
    const res = await fetch(`https://api.figma.com/v1/projects/${args.project_id}/files`, { headers: h });
    return res.json();
  }

  if (name === "figma_get_file") {
    const depth = args.depth ?? "2";
    const res = await fetch(`https://api.figma.com/v1/files/${args.file_key}?depth=${depth}`, { headers: h });
    return res.json();
  }

  if (name === "figma_export_node") {
    const params = new URLSearchParams({ ids: args.node_id ?? "", format: args.format ?? "png", scale: args.scale ?? "1" });
    const res = await fetch(`https://api.figma.com/v1/images/${args.file_key}?${params}`, { headers: h });
    return res.json();
  }

  throw new Error(`Unknown figma tool: ${name}`);
}

// ── Jira executor ─────────────────────────────────────────────────────────────

async function _jira(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("jira");
  const email = await getIntegrationExtra("jira", "secret");
  const domain = await getIntegrationExtra("jira", "domain");
  if (!token || !email || !domain) throw new Error("Jira not configured (need API token, email, and domain)");
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  const h = { Authorization: `Basic ${auth}`, "Content-Type": "application/json", Accept: "application/json" };
  const base = `https://${domain.replace(/https?:\/\//, "").replace(/\/$/, "")}/rest/api/3`;

  if (name === "jira_search_issues") {
    const params = new URLSearchParams({
      jql: args.jql ?? "",
      maxResults: args.max_results ?? "20",
      fields: args.fields ?? "summary,status,assignee,priority,created,updated,issuetype",
    });
    const res = await fetch(`${base}/search?${params}`, { headers: h });
    return res.json();
  }

  if (name === "jira_create_issue") {
    const body = {
      fields: {
        project: { key: args.project_key },
        summary: args.summary,
        description: args.description ? { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: args.description }] }] } : undefined,
        issuetype: { name: args.issue_type ?? "Task" },
        priority: args.priority ? { name: args.priority } : undefined,
        labels: args.labels ? args.labels.split(",").map((l) => l.trim()) : undefined,
      },
    };
    const res = await fetch(`${base}/issue`, { method: "POST", headers: h, body: JSON.stringify(body) });
    return res.json();
  }

  if (name === "jira_update_issue") {
    const fields: Record<string, unknown> = {};
    if (args.summary) fields.summary = args.summary;
    if (args.description) fields.description = { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: args.description }] }] };
    if (args.priority) fields.priority = { name: args.priority };
    await fetch(`${base}/issue/${args.issue_key}`, { method: "PUT", headers: h, body: JSON.stringify({ fields }) });

    const statusName = args.status_name;
    if (statusName) {
      const transRes = await fetch(`${base}/issue/${args.issue_key}/transitions`, { headers: h });
      const transData = await transRes.json() as { transitions?: Array<{ id: string; name: string }> };
      const transition = (transData.transitions ?? []).find(
        (t) => t.name.toLowerCase() === statusName.toLowerCase(),
      );
      if (transition) {
        await fetch(`${base}/issue/${args.issue_key}/transitions`, {
          method: "POST", headers: h, body: JSON.stringify({ transition: { id: transition.id } }),
        });
      }
    }
    return { updated: true, issue_key: args.issue_key };
  }

  if (name === "jira_list_projects") {
    const params = new URLSearchParams({ maxResults: args.max_results ?? "20" });
    const res = await fetch(`${base}/project?${params}`, { headers: h });
    return res.json();
  }

  throw new Error(`Unknown jira tool: ${name}`);
}

// ── Airtable executor ─────────────────────────────────────────────────────────

async function _airtable(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("airtable");
  if (!token) throw new Error("Airtable not configured");
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  if (name === "airtable_list_bases") {
    const res = await fetch("https://api.airtable.com/v0/meta/bases", { headers: h });
    return res.json();
  }

  if (name === "airtable_list_tables") {
    const res = await fetch(`https://api.airtable.com/v0/meta/bases/${args.base_id}/tables`, { headers: h });
    return res.json();
  }

  if (name === "airtable_query_records") {
    const params = new URLSearchParams({ maxRecords: args.max_records ?? "20" });
    if (args.filter_formula) params.set("filterByFormula", args.filter_formula);
    if (args.fields) args.fields.split(",").forEach((f) => params.append("fields[]", f.trim()));
    const tableName = encodeURIComponent(args.table_name ?? "");
    const res = await fetch(`https://api.airtable.com/v0/${args.base_id ?? ""}/${tableName}?${params}`, { headers: h });
    return res.json();
  }

  if (name === "airtable_create_record") {
    let fields: Record<string, unknown> = {};
    try { fields = JSON.parse(args.fields ?? "{}"); } catch { throw new Error("fields must be valid JSON"); }
    const tableName2 = encodeURIComponent(args.table_name ?? "");
    const res = await fetch(`https://api.airtable.com/v0/${args.base_id ?? ""}/${tableName2}`, {
      method: "POST", headers: h, body: JSON.stringify({ fields }),
    });
    return res.json();
  }

  throw new Error(`Unknown airtable tool: ${name}`);
}

// ── Confluence executor ────────────────────────────────────────────────────────

async function _confluence(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("confluence");
  const email = await getIntegrationExtra("confluence", "secret");
  const domain = await getIntegrationExtra("confluence", "domain");
  if (!token || !email || !domain) throw new Error("Confluence not configured (need API token, email, and domain)");
  const auth = Buffer.from(`${email}:${token}`).toString("base64");
  const h = { Authorization: `Basic ${auth}`, "Content-Type": "application/json", Accept: "application/json" };
  const base = `https://${domain.replace(/https?:\/\//, "").replace(/\/$/, "")}/wiki/rest/api`;

  if (name === "confluence_search") {
    const rawQuery = args.query ?? "";
    const cql = rawQuery.includes("=") ? rawQuery : `text ~ "${rawQuery}"`;
    const params = new URLSearchParams({ cql, limit: args.limit ?? "10" });
    const res = await fetch(`${base}/content/search?${params}`, { headers: h });
    return res.json();
  }

  if (name === "confluence_get_page") {
    const params = new URLSearchParams({ expand: "body.storage,version" });
    const res = await fetch(`${base}/content/${args.page_id}?${params}`, { headers: h });
    return res.json();
  }

  if (name === "confluence_create_page") {
    const body = {
      type: "page",
      title: args.title,
      space: { key: args.space_key },
      ancestors: args.parent_id ? [{ id: args.parent_id }] : undefined,
      body: { storage: { value: args.content, representation: "storage" } },
    };
    const res = await fetch(`${base}/content`, { method: "POST", headers: h, body: JSON.stringify(body) });
    return res.json();
  }

  throw new Error(`Unknown confluence tool: ${name}`);
}

// ── Discord executor ───────────────────────────────────────────────────────────

async function _discord(name: string, args: Record<string, string>): Promise<unknown> {
  const token = await getIntegrationCredential("discord");
  if (!token) throw new Error("Discord not configured");
  const h = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };
  const base = "https://discord.com/api/v10";

  if (name === "discord_list_guilds") {
    const res = await fetch(`${base}/users/@me/guilds`, { headers: h });
    return res.json();
  }

  if (name === "discord_list_channels") {
    const res = await fetch(`${base}/guilds/${args.guild_id}/channels`, { headers: h });
    return res.json();
  }

  if (name === "discord_send_message") {
    const res = await fetch(`${base}/channels/${args.channel_id}/messages`, {
      method: "POST", headers: h, body: JSON.stringify({ content: args.content }),
    });
    return res.json();
  }

  throw new Error(`Unknown discord tool: ${name}`);
}
