#!/usr/bin/env bash
set -euo pipefail

# Shallow clone utility for Indrajala Reference Repositories
# Keeps references clean and isolated inside the v2_repo workspace directory.

REPOS=(
  "https://github.com/makeplane/plane.git"
  "https://github.com/open-webui/open-webui.git"
  "https://github.com/langgenius/dify.git"
  "https://github.com/keephq/keep.git"
  "https://github.com/temporalio/temporal.git"
  "https://github.com/kedacore/keda.git"
  "https://github.com/open-policy-agent/opa.git"
  "https://github.com/keycloak/keycloak.git"
  "https://github.com/hashicorp/vault.git"
  "https://github.com/argoproj/argo-cd.git"
  "https://github.com/prometheus/prometheus.git"
  "https://github.com/open-telemetry/opentelemetry-collector.git"
  "https://github.com/open-telemetry/opentelemetry-collector-contrib.git"
  "https://github.com/grafana/grafana.git"
  "https://github.com/grafana/loki.git"
  "https://github.com/grafana/tempo.git"
  "https://github.com/BerriAI/litellm.git"
  "https://github.com/qdrant/qdrant.git"
  "https://github.com/langfuse/langfuse.git"
  "https://github.com/infiniflow/ragflow.git"
  "https://github.com/novuhq/novu.git"
  "https://github.com/backstage/backstage.git"
  "https://github.com/google/gvisor.git"
  "https://github.com/kata-containers/kata-containers.git"
  "https://github.com/firecracker-microvm/firecracker.git"
  "https://github.com/browser-use/browser-use.git"
  "https://github.com/microsoft/playwright.git"
  "https://github.com/moby/buildkit.git"
  "https://github.com/mendableai/firecrawl.git"
  "https://github.com/unclecode/crawl4ai.git"
  "https://github.com/Unstructured-IO/unstructured.git"
  "https://github.com/apache/tika.git"
  "https://github.com/neo4j/neo4j.git"
  "https://github.com/surrealdb/surrealdb.git"
  "https://github.com/kubernetes/dashboard.git"
  "https://github.com/lensapp/lens.git"
  "https://github.com/rancher/rancher.git"
  "https://github.com/vmware-tanzu/community-edition.git"
  "https://github.com/argoproj/argo-workflows.git"
  "https://github.com/0xPlaygrounds/rig.git"
  "https://github.com/kube-rs/kube.git"
  "https://github.com/fussybeaver/bollard.git"
)

echo "=== Starting Indrajala reference repo alignment inside v2_repo ==="
mkdir -p /home/vistripa/Documents/product-development/final-product/v2_repo
cd /home/vistripa/Documents/product-development/final-product/v2_repo

for repo in "${REPOS[@]}"; do
  # Extract folder name from URL (e.g. plane.git -> plane)
  folder=$(basename "$repo" .git)
  
  if [ -d "$folder" ]; then
    echo "Updating existing reference: $folder..."
    (cd "$folder" && git pull --ff-only || echo "Skipping pull (local modifications or divergent branches)")
  else
    echo "Cloning reference repository (shallow): $folder..."
    git clone --depth 1 "$repo" "$folder"
  fi
done

echo "=== Reference repositories aligned successfully inside v2_repo ==="
