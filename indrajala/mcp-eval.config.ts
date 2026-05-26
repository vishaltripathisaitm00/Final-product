export default {
  name: "indrajala-mcp-gateway",
  transport: {
    type: "http",
    url: process.env.INDRAJALA_MCP_URL ?? "http://127.0.0.1:8080/api/v1/mcp",
  },
  suites: ["tools", "resources", "prompts", "malformed-json"],
  expectedTools: ["k8s.list_pods", "k8s.apply_manifest"],
  forbiddenTools: ["internal.audit.replay"],
};

