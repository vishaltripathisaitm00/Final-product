import { motion } from "framer-motion";

interface DimensionScore {
  name: string;
  score: number;
}

const DIMENSIONS: DimensionScore[] = [
  { name: "MCP Configuration", score: 95 },
  { name: "Agent Sandbox Isolation", score: 90 },
  { name: "Policy Schema Validity", score: 100 },
  { name: "Attestation Compliance", score: 88 },
  { name: "Secrets & Access Exposure", score: 92 },
  { name: "Audit Trail Cryptography", score: 98 },
];

export function ComplianceScoreRing() {
  const averageScore = Math.round(
    DIMENSIONS.reduce((a, b) => a + b.score, 0) / DIMENSIONS.length
  );

  // SVG Radial parameters
  const size = 120;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const strokeDashoffset = circumference - (averageScore / 100) * circumference;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "160px 1fr",
        gap: "var(--sov-space-6)",
        alignItems: "center",
        textAlign: "left",
      }}
    >
      {/* SVG Radial Gauge */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          width: 160,
          height: 160,
          margin: "0 auto",
        }}
      >
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="var(--sov-border-hairline)"
            strokeWidth={strokeWidth}
          />
          {/* Progress circle */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="var(--sov-cyan-500)"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ duration: 1, ease: "easeOut" }}
            strokeLinecap="round"
          />
        </svg>

        {/* Text score centered inside */}
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
          <span
            style={{
              fontFamily: "var(--font-sovereign-display)",
              fontSize: 28,
              fontWeight: 800,
              color: "var(--sov-text-primary)",
            }}
          >
            {averageScore}%
          </span>
          <span
            style={{
              fontFamily: "var(--font-sovereign-mono)",
              fontSize: 8,
              color: "var(--sov-text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.12em",
              marginTop: 2,
            }}
          >
            WARDEN SCORE
          </span>
        </div>
      </div>

      {/* Dimensions detailed scores list */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}>
        <div
          className="text-micro"
          style={{
            color: "var(--sov-text-muted)",
            letterSpacing: "0.1em",
            marginBottom: "var(--sov-space-2)",
            textTransform: "uppercase",
          }}
        >
          WARDEN COMPLIANCE SCORING (17-DIMENSIONAL SYSTEM POSTURE)
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
            gap: "var(--sov-space-2)",
          }}
        >
          {DIMENSIONS.map((dim) => {
            const isPerfect = dim.score === 100;
            const scoreColor = isPerfect
              ? "var(--sov-cyan-400)"
              : dim.score >= 90
              ? "var(--sov-cyan-500)"
              : "var(--sov-amber-500)";

            return (
              <div
                key={dim.name}
                style={{
                  background: "var(--sov-d2)",
                  border: "1px solid var(--sov-border-hairline)",
                  borderRadius: "var(--sov-radius)",
                  padding: "var(--sov-space-2) var(--sov-space-3)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--sov-text-muted)",
                    fontWeight: 500,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    maxWidth: 150,
                  }}
                >
                  {dim.name}
                </span>
                <span
                  style={{
                    fontFamily: "var(--font-sovereign-mono)",
                    fontSize: 12,
                    fontWeight: 700,
                    color: scoreColor,
                  }}
                >
                  {dim.score}%
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
