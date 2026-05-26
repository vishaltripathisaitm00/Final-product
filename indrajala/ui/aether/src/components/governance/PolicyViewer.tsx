import { useState } from "react";

interface Policy {
  id: string;
  name: string;
  language: "cedar" | "rego";
  code: string;
  description: string;
  rulesCount: number;
}

const SAMPLE_POLICIES: Policy[] = [
  {
    id: "autonomy-cedar",
    name: "autonomy.cedar",
    language: "cedar",
    code: `// INDRAJĀLA Graduated Autonomy Engine (Cedar Engine)
// Enforces action authorization based on agent characteristics

permit(
  principal == Agent::"healing-agent",
  action in [Action::"restart", Action::"reboot"],
  resource == Target
)
when {
  resource.blast_radius_percent < 5 &&
  principal.autonomy_level >= 2 &&
  principal.success_rate_30d > 0.90
};

permit(
  principal == Agent::"healing-agent",
  action in [Action::"scale", Action::"drain", Action::"delete"],
  resource == Target
)
when {
  resource.blast_radius_percent < 15 &&
  principal.autonomy_level >= 4 &&
  principal.success_rate_30d > 0.95
};`,
    description: "Defines agent action permissions by matching blast radius limits, success rates, and assigned autonomy levels.",
    rulesCount: 2,
  },
  {
    id: "admission-rego",
    name: "admission.rego",
    language: "rego",
    code: `# INDRAJĀLA Admission Control Policy (OPA Rego)
# Validates platform changes before scheduling execution

package indrajala.admission

default allow = false

# Allow if change is classified as Low-Risk
allow {
    input.risk_score < 0.3
    input.operator_approved == true
}

# Require High-autonomy approvals for critical actions
allow {
    input.action == "drain"
    input.agent.autonomy_level >= 4
    input.risk_score < 0.7
    input.has_dry_run_passed == true
}

# Enforce no destructive acts during high traffic peaks
deny[msg] {
    input.action == "delete"
    input.system_load > 0.85
    msg := "Destructive action blocked during system peak load (>85%)"
}`,
    description: "Gatekeeps high-impact cluster modifications by evaluating current cluster load, dry-run outcomes, and manual approvals.",
    rulesCount: 3,
  },
];

export function PolicyViewer() {
  const [selectedId, setSelectedId] = useState<string>(SAMPLE_POLICIES[0]!.id);
  const currentPolicy = SAMPLE_POLICIES.find((p) => p.id === selectedId) ?? SAMPLE_POLICIES[0]!;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "var(--sov-space-4)" }}>
      {/* Sidebar List */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}>
        <div
          className="text-micro"
          style={{
            color: "var(--sov-text-muted)",
            letterSpacing: "0.1em",
            marginBottom: "var(--sov-space-1)",
            textTransform: "uppercase",
          }}
        >
          ACTIVE POLICIES
        </div>
        {SAMPLE_POLICIES.map((p) => {
          const isSelected = p.id === selectedId;
          return (
            <button
              key={p.id}
              onClick={() => setSelectedId(p.id)}
              style={{
                padding: "var(--sov-space-3)",
                borderRadius: "var(--sov-radius)",
                border: `1px solid ${isSelected ? "var(--sov-cyan-500)" : "var(--sov-border-hairline)"}`,
                textAlign: "left",
                transition: "all 150ms ease",
                background: isSelected ? "var(--sov-d2)" : "transparent",
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--sov-text-primary)", fontFamily: "var(--font-sovereign-code)" }}>
                  {p.name}
                </span>
                <span
                  style={{
                    fontSize: 8,
                    fontFamily: "var(--font-sovereign-mono)",
                    textTransform: "uppercase",
                    padding: "1px 4px",
                    borderRadius: 3,
                    backgroundColor: p.language === "cedar" ? "rgba(245,158,11,0.15)" : "rgba(78,205,196,0.15)",
                    color: p.language === "cedar" ? "var(--sov-amber-500)" : "var(--sov-cyan-400)",
                  }}
                >
                  {p.language}
                </span>
              </div>
              <p style={{ fontSize: 11, color: "var(--sov-text-muted)", marginTop: 6, lineHeight: 1.4, margin: "6px 0 0 0" }}>
                {p.description}
              </p>
              <div style={{ marginTop: 8, fontSize: 8, fontFamily: "var(--font-sovereign-mono)", color: "var(--sov-text-muted)" }}>
                RULES: {p.rulesCount}
              </div>
            </button>
          );
        })}
      </div>

      {/* Editor/Viewer Area */}
      <div
        style={{
          background: "var(--sov-d2)",
          border: "1px solid var(--sov-border-hairline)",
          borderRadius: "var(--sov-radius)",
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
        }}
      >
        <div style={{ padding: "var(--sov-space-3)", borderBottom: "1px solid var(--sov-border-hairline)" }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--sov-text-primary)", fontFamily: "var(--font-sovereign-code)" }}>
              {currentPolicy.name}
            </div>
            <div style={{ fontSize: 11, color: "var(--sov-text-muted)", marginTop: 2 }}>
              {currentPolicy.description}
            </div>
          </div>
        </div>

        <div style={{ padding: 0, flex: 1, overflowY: "auto" }}>
          <pre
            style={{
              padding: "var(--sov-space-4)",
              fontSize: 11,
              fontFamily: "var(--font-sovereign-code)",
              textAlign: "left",
              lineHeight: 1.6,
              overflowX: "auto",
              background: "var(--sov-d1)",
              margin: 0,
            }}
          >
            <code>
              {currentPolicy.code.split("\n").map((line, idx) => {
                // Inline basic syntax parsing for aesthetic rendering
                let lineElem = <span>{line}</span>;
                if (line.startsWith("//") || line.startsWith("#")) {
                  lineElem = <span style={{ color: "rgba(78,205,196,0.6)" }}>{line}</span>;
                } else {
                  // highlight keywords
                  const words = line.split(" ");
                  const highlighted = words.map((word, wIdx) => {
                    const isKeyword = /^(permit|when|allow|deny|package|default|principal|action|resource)/.test(word);
                    if (isKeyword) {
                      return <span key={wIdx} style={{ color: "var(--sov-cyan-400)", fontWeight: 600 }}>{word} </span>;
                    }
                    if (word.includes("==") || word.includes(">") || word.includes("<")) {
                      return <span key={wIdx} style={{ color: "#ef4444", fontWeight: 700 }}>{word} </span>;
                    }
                    if (word.startsWith('"') || word.endsWith('"')) {
                      return <span key={wIdx} style={{ color: "var(--sov-amber-500)" }}>{word} </span>;
                    }
                    return <span key={wIdx}>{word} </span>;
                  });
                  lineElem = <span>{highlighted}</span>;
                }

                return (
                  <div key={idx} style={{ display: "table-row" }}>
                    <span
                      style={{
                        display: "table-cell",
                        textAlign: "right",
                        paddingRight: 16,
                        userSelect: "none",
                        opacity: 0.3,
                        fontSize: 9,
                        width: 24,
                        color: "var(--sov-text-muted)",
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ display: "table-cell", color: "var(--sov-text-primary)" }}>{lineElem}</span>
                  </div>
                );
              })}
            </code>
          </pre>
        </div>
      </div>
    </div>
  );
}
