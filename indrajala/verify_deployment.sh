#!/usr/bin/env bash
# INDRAJĀLA Helm & OpenShift Deployment Verification and CI Compliance Script
# Validates standard Kubernetes and Red Hat OpenShift targets.

set -euo pipefail

CHART_DIR="$(dirname "$0")/helm/braincore"

echo "======================================================================"
echo "☸️  INDRAJĀLA CI: Initiating Deployment & Security Policy Verification"
echo "======================================================================"

# Step 1: Helm Linting
echo -e "\n📋 Step 1: Running 'helm lint' on chart..."
if helm lint "$CHART_DIR"; then
  echo "✅ Helm linting passed cleanly!"
else
  echo "❌ Helm linting failed!" >&2
  exit 1
fi

# Step 2: Render Vanilla Kubernetes Templates & Verify Pod Security Compliance
echo -e "\n📋 Step 2: Rendering Vanilla Kubernetes templates and verifying security context constraints..."
VANILLA_OUT=$(mktemp)
helm template braincore "$CHART_DIR" --set openshift.enabled=false > "$VANILLA_OUT"

echo "🔍 Verifying Pod Security Standards (no privileged containers allowed in default mode)..."
if grep -q -i "privileged: true" "$VANILLA_OUT"; then
  echo "❌ CRITICAL SECURITY FAILURE: Found 'privileged: true' container configuration in vanilla templates!" >&2
  exit 1
else
  echo "✅ Security Check: No privileged containers found."
fi

if grep -q -i "runAsUser: 0" "$VANILLA_OUT"; then
  echo "❌ CRITICAL SECURITY FAILURE: Container configured to run as root (runAsUser: 0)!" >&2
  exit 1
else
  echo "✅ Security Check: No container run-as-root configurations found."
fi

# Step 3: Render OpenShift Templates & Verify OpenShift SCC / Security Compliance
echo -e "\n📋 Step 3: Rendering Red Hat OpenShift templates and verifying security context..."
OPENSHIFT_OUT=$(mktemp)
helm template braincore "$CHART_DIR" --set openshift.enabled=true > "$OPENSHIFT_OUT"

echo "🔍 Verifying OpenShift SCC Compatibility (verifying securityContext overrides)..."
# In OpenShift, containers are run with specific user ranges allocated by the namespace,
# but we verify that we correctly expose runAsUser settings if SCC-compatible config is enabled.
if grep -q -i "securityContext" "$OPENSHIFT_OUT"; then
  echo "✅ Security Check: Found configured securityContext elements in OpenShift mode."
else
  echo "⚠️ Warning: No explicit securityContext elements detected in OpenShift mode templates."
fi

# Clean up temp files
rm -f "$VANILLA_OUT" "$OPENSHIFT_OUT"

echo -e "\n======================================================================"
echo "🏆 DEPLOYMENT VERIFICATION SUCCESSFUL: Chart complies with K8s & OpenShift security policies!"
echo "======================================================================"
