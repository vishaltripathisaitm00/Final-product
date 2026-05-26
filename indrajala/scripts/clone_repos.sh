#!/usr/bin/env bash
# Script to clone all recommended autonomous agent frameworks into /home/vistripa/github-llm
set -uo pipefail

TARGET_DIR="/home/vistripa/github-llm"
mkdir -p "$TARGET_DIR"

echo "🚀 Starting multi-repository clone process..."
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# Array of repo name and url pairs
declare -A repos=(
  ["langgraph"]="https://github.com/langchain-ai/langgraph.git"
  ["crewai"]="https://github.com/crewaiinc/crewai.git"
  ["autogen"]="https://github.com/ag2ai/ag2.git"
  ["openhands"]="https://github.com/All-Hands-AI/OpenHands.git"
  ["pydantic-ai"]="https://github.com/pydantic/pydantic-ai.git"
  ["browser-use"]="https://github.com/browser-use/browser-use.git"
  ["meka-agent"]="https://github.com/trymeka/agent.git"
  ["pilot-ai"]="https://github.com/pilot-aiagents/PILOTAI.git"
  ["mente"]="https://github.com/jspwrd/mente.git"
  ["entelix"]="https://github.com/junyeong-ai/entelix.git"
  ["kowalski"]="https://github.com/yarenty/kowalski.git"
  ["cascade-agent"]="https://github.com/paluigi/cascade-agent.git"
  ["autoagents"]="https://github.com/liquidos-ai/AutoAgents.git"
  ["ironclaw"]="https://github.com/JoasASantos/ironclaw.git"
)

for name in "${!repos[@]}"; do
  url="${repos[$name]}"
  target="$TARGET_DIR/$name"
  echo ""
  if [ -d "$target" ]; then
    echo "✓ Repository '$name' already exists at $target. Skipping clone."
  else
    echo "▸ Cloning '$name' into $target..."
    git clone --depth 1 "$url" "$target"
    if [ $? -eq 0 ]; then
      echo "✓ Successfully cloned '$name'!"
    else
      echo "❌ Failed to clone '$name'!"
    fi
  fi
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✓ Repository clone process completed. All repositories are in $TARGET_DIR"
