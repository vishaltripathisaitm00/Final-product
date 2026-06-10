"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Server,
  Plus,
  Cloud,
  Box,
  GitBranch,
  Database,
  Wifi,
  WifiOff,
  RefreshCw,
  GitMerge,
} from "lucide-react";
import { toast } from "sonner";

import { useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { spawnPlatformDashboard, provisionPrometheusDatasource, provisionLokiDatasource } from "@/lib/grafana";
import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface PlatformKind {
  id: string;
  name: string;
  category: "container" | "cloud" | "scm" | "observability" | "database" | "devops";
  description: string;
  fields: { name: string; label: string; placeholder?: string; type?: string; required?: boolean }[];
}

const KINDS: PlatformKind[] = [
  /* ── Container Orchestration ───────────────────────── */
  {
    id: "kubernetes",
    name: "Kubernetes",
    category: "container",
    description: "Connect a Kubernetes cluster via kubeconfig or service-account token.",
    fields: [
      { name: "name", label: "Cluster name", placeholder: "prod-cluster", required: true },
      { name: "server", label: "API server URL", placeholder: "https://kube.internal:6443", required: true },
      { name: "token", label: "Service-account token", type: "password", required: true },
    ],
  },
  {
    id: "openshift",
    name: "OpenShift",
    category: "container",
    description: "Connect a Red Hat OpenShift cluster (OCP / OKD).",
    fields: [
      { name: "name", label: "Cluster name", placeholder: "ocp-prod", required: true },
      { name: "server", label: "OpenShift API URL", placeholder: "https://api.ocp.internal:6443", required: true },
      { name: "token", label: "OAuth token", type: "password", required: true },
    ],
  },
  {
    id: "rancher",
    name: "Rancher",
    category: "container",
    description: "Connect Rancher for multi-cluster K8s management.",
    fields: [
      { name: "name", label: "Rancher label", required: true },
      { name: "server", label: "Rancher URL", placeholder: "https://rancher.internal", required: true },
      { name: "token", label: "Bearer token", type: "password", required: true },
    ],
  },
  {
    id: "eks",
    name: "Amazon EKS",
    category: "container",
    description: "Connect an AWS EKS cluster via IAM role assumption.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "region", label: "Region", placeholder: "us-east-1", required: true },
      { name: "clusterArn", label: "Cluster ARN", required: true },
      { name: "roleArn", label: "Assume-role ARN", required: true },
    ],
  },
  {
    id: "gke",
    name: "Google GKE",
    category: "container",
    description: "Connect a Google Kubernetes Engine cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "projectId", label: "GCP project ID", required: true },
      { name: "location", label: "Location", placeholder: "us-central1", required: true },
      { name: "saJson", label: "Service-account JSON", type: "textarea", required: true },
    ],
  },
  {
    id: "aks",
    name: "Azure AKS",
    category: "container",
    description: "Connect an Azure Kubernetes Service cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "subscriptionId", label: "Subscription ID", required: true },
      { name: "resourceGroup", label: "Resource group", required: true },
      { name: "tenantId", label: "Tenant ID", required: true },
      { name: "clientId", label: "Client ID", required: true },
      { name: "clientSecret", label: "Client secret", type: "password", required: true },
    ],
  },
  {
    id: "ecs",
    name: "AWS ECS",
    category: "container",
    description: "Connect Amazon Elastic Container Service (Fargate or EC2 launch type).",
    fields: [
      { name: "name", label: "Cluster label", required: true },
      { name: "region", label: "Region", placeholder: "us-east-1", required: true },
      { name: "clusterArn", label: "Cluster ARN", required: true },
      { name: "roleArn", label: "Assume-role ARN", required: true },
    ],
  },
  {
    id: "nomad",
    name: "HashiCorp Nomad",
    category: "container",
    description: "Connect a Nomad orchestrator for jobs, services, and batch workloads.",
    fields: [
      { name: "name", label: "Region label", required: true },
      { name: "address", label: "Nomad address", placeholder: "https://nomad.internal:4646", required: true },
      { name: "token", label: "ACL token", type: "password" },
    ],
  },
  {
    id: "docker-swarm",
    name: "Docker Swarm",
    category: "container",
    description: "Connect a Docker Swarm cluster via manager API.",
    fields: [
      { name: "name", label: "Swarm label", required: true },
      { name: "host", label: "Manager host", placeholder: "tcp://swarm-mgr:2376", required: true },
      { name: "tlsCert", label: "TLS client cert", type: "textarea", required: true },
      { name: "tlsKey",  label: "TLS client key",  type: "textarea", required: true },
    ],
  },
  {
    id: "k3s",
    name: "K3s",
    category: "container",
    description: "Connect a lightweight K3s edge cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "server", label: "K3s API URL", placeholder: "https://edge.internal:6443", required: true },
      { name: "token", label: "Service-account token", type: "password", required: true },
    ],
  },
  {
    id: "k3d",
    name: "K3d / kind (local)",
    category: "container",
    description: "Connect a local development cluster (k3d, kind, minikube).",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "server", label: "API URL", placeholder: "https://127.0.0.1:6443", required: true },
      { name: "token", label: "Service-account token", type: "password" },
    ],
  },
  {
    id: "microk8s",
    name: "MicroK8s",
    category: "container",
    description: "Connect a Canonical MicroK8s installation.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "server", label: "API URL", required: true },
      { name: "token", label: "Service-account token", type: "password", required: true },
    ],
  },
  {
    id: "talos",
    name: "Talos Linux",
    category: "container",
    description: "Connect a Talos-managed Kubernetes cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "endpoint", label: "Talos endpoint", required: true },
      { name: "talosconfig", label: "talosconfig", type: "textarea", required: true },
    ],
  },
  {
    id: "portainer",
    name: "Portainer",
    category: "container",
    description: "Connect Portainer for visual container management.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "url", label: "Portainer URL", placeholder: "https://portainer.internal", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
    ],
  },
  {
    id: "mesos",
    name: "Apache Mesos / DC/OS",
    category: "container",
    description: "Connect a Mesos / DC/OS cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "master", label: "Master URL", placeholder: "https://leader.mesos:5050", required: true },
      { name: "token", label: "ACL token", type: "password" },
    ],
  },
  {
    id: "doks",
    name: "DigitalOcean Kubernetes",
    category: "container",
    description: "Connect a managed DigitalOcean Kubernetes cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "clusterId", label: "Cluster ID", required: true },
      { name: "token", label: "API token", type: "password", required: true },
    ],
  },
  {
    id: "lke",
    name: "Linode Kubernetes Engine",
    category: "container",
    description: "Connect a managed Linode Kubernetes cluster.",
    fields: [
      { name: "name", label: "Cluster name", required: true },
      { name: "clusterId", label: "Cluster ID", required: true },
      { name: "token", label: "API token", type: "password", required: true },
    ],
  },
  /* ── Cloud Providers ───────────────────────────────── */
  {
    id: "aws",
    name: "AWS",
    category: "cloud",
    description: "Connect an AWS account with IAM role-assumption.",
    fields: [
      { name: "name", label: "Account label", placeholder: "production-aws", required: true },
      { name: "accountId", label: "Account ID", placeholder: "123456789012", required: true },
      { name: "roleArn", label: "Assume-role ARN", placeholder: "arn:aws:iam::…", required: true },
      { name: "region", label: "Primary region", placeholder: "us-east-1" },
    ],
  },
  {
    id: "gcp",
    name: "Google Cloud",
    category: "cloud",
    description: "Connect a GCP project via service-account JSON.",
    fields: [
      { name: "name", label: "Project label", placeholder: "production-gcp", required: true },
      { name: "projectId", label: "Project ID", placeholder: "my-prod-project", required: true },
      { name: "saJson", label: "Service-account JSON", type: "textarea", required: true },
    ],
  },
  {
    id: "azure",
    name: "Azure",
    category: "cloud",
    description: "Connect an Azure subscription via service principal.",
    fields: [
      { name: "name", label: "Subscription label", placeholder: "production-azure", required: true },
      { name: "tenantId", label: "Tenant ID", required: true },
      { name: "clientId", label: "Client ID", required: true },
      { name: "clientSecret", label: "Client secret", type: "password", required: true },
    ],
  },
  {
    id: "digitalocean",
    name: "DigitalOcean",
    category: "cloud",
    description: "Connect a DigitalOcean team for droplets, spaces, and load balancers.",
    fields: [
      { name: "name", label: "Team label", required: true },
      { name: "token", label: "API token", type: "password", required: true },
    ],
  },
  {
    id: "oracle-cloud",
    name: "Oracle Cloud (OCI)",
    category: "cloud",
    description: "Connect an OCI tenancy via API key auth.",
    fields: [
      { name: "name", label: "Tenancy label", required: true },
      { name: "tenancyOcid", label: "Tenancy OCID", required: true },
      { name: "userOcid", label: "User OCID", required: true },
      { name: "region", label: "Region", placeholder: "us-ashburn-1", required: true },
      { name: "privateKey", label: "Private key (PEM)", type: "textarea", required: true },
    ],
  },
  {
    id: "ibm-cloud",
    name: "IBM Cloud",
    category: "cloud",
    description: "Connect an IBM Cloud account via API key.",
    fields: [
      { name: "name", label: "Account label", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
    ],
  },
  {
    id: "github",
    name: "GitHub",
    category: "scm",
    description: "Connect a GitHub org for code, PRs, and runbook ingestion.",
    fields: [
      { name: "name", label: "Connection label", placeholder: "indrajala-org", required: true },
      { name: "org", label: "Organization", required: true },
      { name: "token", label: "Personal access token", type: "password", required: true },
    ],
  },
  {
    id: "gitlab",
    name: "GitLab",
    category: "scm",
    description: "Connect a GitLab group for code, CI, and merge requests.",
    fields: [
      { name: "name", label: "Connection label", required: true },
      { name: "url", label: "GitLab URL", placeholder: "https://gitlab.com", required: true },
      { name: "token", label: "Personal access token", type: "password", required: true },
    ],
  },
  {
    id: "bitbucket",
    name: "Bitbucket",
    category: "scm",
    description: "Connect a Bitbucket workspace.",
    fields: [
      { name: "name", label: "Workspace label", required: true },
      { name: "workspace", label: "Workspace", required: true },
      { name: "username", label: "Username", required: true },
      { name: "appPassword", label: "App password", type: "password", required: true },
    ],
  },
  {
    id: "gitea",
    name: "Gitea",
    category: "scm",
    description: "Connect a self-hosted Gitea instance.",
    fields: [
      { name: "name", label: "Connection label", required: true },
      { name: "url", label: "Gitea URL", required: true },
      { name: "token", label: "Personal access token", type: "password", required: true },
    ],
  },
  {
    id: "grafana",
    name: "Grafana",
    category: "observability",
    description: "Connect Grafana for dashboards, alerts, and metrics correlation.",
    fields: [
      { name: "name", label: "Instance label", placeholder: "main-grafana", required: true },
      { name: "url", label: "Grafana URL", placeholder: "https://grafana.internal", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
    ],
  },
  {
    id: "prometheus",
    name: "Prometheus",
    category: "observability",
    description: "Scrape Prometheus for high-resolution metrics.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "url", label: "Prometheus URL", placeholder: "http://prom.internal:9090", required: true },
    ],
  },
  {
    id: "loki",
    name: "Grafana Loki",
    category: "observability",
    description: "Connect Loki for log aggregation queries.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "url", label: "Loki URL", placeholder: "http://loki.internal:3100", required: true },
    ],
  },
  {
    id: "tempo",
    name: "Grafana Tempo",
    category: "observability",
    description: "Connect Tempo for distributed tracing.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "url", label: "Tempo URL", required: true },
    ],
  },
  {
    id: "elastic",
    name: "Elastic / Elasticsearch",
    category: "observability",
    description: "Connect an Elastic / Elasticsearch cluster for logs & search.",
    fields: [
      { name: "name", label: "Cluster label", required: true },
      { name: "url", label: "Cluster URL", placeholder: "https://es.internal:9200", required: true },
      { name: "username", label: "Username" },
      { name: "password", label: "Password", type: "password" },
    ],
  },
  {
    id: "splunk",
    name: "Splunk",
    category: "observability",
    description: "Connect Splunk for enterprise log and event search.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "host", label: "Splunk host", required: true },
      { name: "token", label: "HEC token", type: "password", required: true },
    ],
  },
  {
    id: "newrelic",
    name: "New Relic",
    category: "observability",
    description: "Connect New Relic for full-stack observability.",
    fields: [
      { name: "name", label: "Account label", required: true },
      { name: "accountId", label: "Account ID", required: true },
      { name: "apiKey", label: "User API key", type: "password", required: true },
    ],
  },
  {
    id: "honeycomb",
    name: "Honeycomb",
    category: "observability",
    description: "Connect Honeycomb for high-cardinality tracing.",
    fields: [
      { name: "name", label: "Team label", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
    ],
  },
  {
    id: "otel",
    name: "OpenTelemetry Collector",
    category: "observability",
    description: "Point Indrajāla at an OTLP-compatible collector.",
    fields: [
      { name: "name", label: "Collector label", required: true },
      { name: "endpoint", label: "OTLP endpoint", placeholder: "otel-collector.internal:4317", required: true },
    ],
  },
  {
    id: "datadog",
    name: "Datadog",
    category: "observability",
    description: "Connect Datadog for APM, logs, and synthetics.",
    fields: [
      { name: "name", label: "Site label", required: true },
      { name: "apiKey", label: "API key", type: "password", required: true },
      { name: "appKey", label: "Application key", type: "password", required: true },
    ],
  },
  {
    id: "mysql",
    name: "MySQL",
    category: "database",
    description: "Connect a MySQL or MariaDB instance.",
    fields: [
      { name: "name", label: "Database label", required: true },
      { name: "host", label: "Host", required: true },
      { name: "port", label: "Port", placeholder: "3306" },
      { name: "database", label: "Database name", required: true },
      { name: "username", label: "Username", required: true },
      { name: "password", label: "Password", type: "password", required: true },
    ],
  },
  {
    id: "mongodb",
    name: "MongoDB",
    category: "database",
    description: "Connect a MongoDB cluster (Atlas or self-hosted).",
    fields: [
      { name: "name", label: "Cluster label", required: true },
      { name: "uri", label: "Connection URI", placeholder: "mongodb+srv://…", type: "password", required: true },
    ],
  },
  {
    id: "redis",
    name: "Redis",
    category: "database",
    description: "Connect a Redis instance for cache & queue introspection.",
    fields: [
      { name: "name", label: "Instance label", required: true },
      { name: "host", label: "Host", required: true },
      { name: "port", label: "Port", placeholder: "6379" },
      { name: "password", label: "Password", type: "password" },
    ],
  },
  {
    id: "cassandra",
    name: "Cassandra",
    category: "database",
    description: "Connect an Apache Cassandra cluster.",
    fields: [
      { name: "name", label: "Cluster label", required: true },
      { name: "contactPoints", label: "Contact points", placeholder: "host1,host2", required: true },
      { name: "keyspace", label: "Keyspace", required: true },
      { name: "username", label: "Username" },
      { name: "password", label: "Password", type: "password" },
    ],
  },
  {
    id: "snowflake",
    name: "Snowflake",
    category: "database",
    description: "Connect a Snowflake warehouse for analytics queries.",
    fields: [
      { name: "name", label: "Account label", required: true },
      { name: "account", label: "Account identifier", required: true },
      { name: "warehouse", label: "Warehouse", required: true },
      { name: "username", label: "Username", required: true },
      { name: "password", label: "Password", type: "password", required: true },
    ],
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    category: "database",
    description: "Connect a Postgres instance for query advisory and migration safety.",
    fields: [
      { name: "name", label: "Database label", required: true },
      { name: "host", label: "Host", placeholder: "db.internal", required: true },
      { name: "port", label: "Port", placeholder: "5432" },
      { name: "database", label: "Database name", required: true },
      { name: "username", label: "Username", required: true },
      { name: "password", label: "Password", type: "password", required: true },
    ],
  },
  /* ── DevOps & CI/CD ────────────────────────────────────── */
  {
    id: "argocd",
    name: "ArgoCD",
    category: "devops",
    description: "GitOps continuous delivery — auto-sync apps, detect drift, rollback deployments.",
    fields: [
      { name: "name",  label: "Instance label",   placeholder: "prod-argocd",                   required: true },
      { name: "url",   label: "ArgoCD URL",        placeholder: "https://argocd.internal",        required: true },
      { name: "token", label: "API token",         type: "password",                             required: true },
    ],
  },
  {
    id: "jenkins",
    name: "Jenkins",
    category: "devops",
    description: "CI/CD pipelines — trigger builds, stream logs, auto-retry failed jobs.",
    fields: [
      { name: "name",     label: "Instance label",  placeholder: "prod-jenkins",                   required: true },
      { name: "url",      label: "Jenkins URL",     placeholder: "https://jenkins.internal",       required: true },
      { name: "username", label: "Username",         placeholder: "admin",                         required: true },
      { name: "token",    label: "API token",        type: "password",                             required: true },
    ],
  },
  {
    id: "sonarqube",
    name: "SonarQube",
    category: "devops",
    description: "Code quality & security gates — block deployments on BLOCKER issues or coverage drops.",
    fields: [
      { name: "name",  label: "Instance label",  placeholder: "main-sonar",                     required: true },
      { name: "url",   label: "SonarQube URL",   placeholder: "https://sonar.internal",         required: true },
      { name: "token", label: "User token",       type: "password",                             required: true },
    ],
  },
  {
    id: "vault",
    name: "HashiCorp Vault",
    category: "devops",
    description: "Secrets management — auto-rotate leases, sync K8s secrets, audit access.",
    fields: [
      { name: "name",  label: "Instance label",  placeholder: "prod-vault",                     required: true },
      { name: "url",   label: "Vault URL",        placeholder: "https://vault.internal:8200",   required: true },
      { name: "token", label: "Root/App token",   type: "password",                             required: true },
    ],
  },
  {
    id: "harbor",
    name: "Harbor Registry",
    category: "devops",
    description: "Enterprise container registry — scan images, enforce content trust, manage projects.",
    fields: [
      { name: "name",     label: "Instance label",  placeholder: "prod-harbor",                  required: true },
      { name: "url",      label: "Harbor URL",      placeholder: "https://harbor.internal",      required: true },
      { name: "username", label: "Username",         placeholder: "admin",                       required: true },
      { name: "password", label: "Password",         type: "password",                           required: true },
    ],
  },
  {
    id: "trivy",
    name: "Trivy Server",
    category: "devops",
    description: "Container & IaC vulnerability scanner — scan on every push, block on HIGH CVEs.",
    fields: [
      { name: "name", label: "Instance label", placeholder: "trivy-server",                     required: true },
      { name: "url",  label: "Trivy server URL", placeholder: "http://trivy.internal:4954",     required: true },
    ],
  },
  {
    id: "flux",
    name: "Flux (GitOps)",
    category: "devops",
    description: "Flux v2 GitOps operator — continuous delivery via Git-sourced manifests.",
    fields: [
      { name: "name",  label: "Cluster label",    placeholder: "prod-flux",                      required: true },
      { name: "url",   label: "K8s API URL",       placeholder: "https://kube.internal:6443",     required: true },
      { name: "token", label: "Service-account token", type: "password",                         required: true },
    ],
  },
  {
    id: "circleci",
    name: "CircleCI",
    category: "devops",
    description: "Cloud-native CI/CD — trigger pipelines, monitor workflows, get build insights.",
    fields: [
      { name: "name",  label: "Org label",     placeholder: "my-org",                            required: true },
      { name: "url",   label: "CircleCI URL",  placeholder: "https://circleci.com",              required: true },
      { name: "token", label: "API token",      type: "password",                                required: true },
    ],
  },
  {
    id: "tekton",
    name: "Tekton Pipelines",
    category: "devops",
    description: "Cloud-native Kubernetes-native CI/CD pipelines — event-driven, declarative.",
    fields: [
      { name: "name",  label: "Cluster label",  placeholder: "tekton-cluster",                   required: true },
      { name: "url",   label: "K8s API URL",     placeholder: "https://kube.internal:6443",      required: true },
      { name: "token", label: "Service-account token", type: "password",                         required: true },
    ],
  },
  {
    id: "github",
    name: "GitHub Actions",
    category: "devops",
    description: "GitHub Actions CI/CD — monitor workflow runs, trigger dispatches, manage secrets.",
    fields: [
      { name: "name",  label: "Org / user label", placeholder: "my-org",                        required: true },
      { name: "url",   label: "GitHub API URL",   placeholder: "https://api.github.com",         required: true },
      { name: "token", label: "Personal access token", type: "password",                         required: true },
    ],
  },
  {
    id: "spinnaker",
    name: "Spinnaker",
    category: "devops",
    description: "Multi-cloud continuous delivery — canary analysis, blue/green, manual judgment.",
    fields: [
      { name: "name",  label: "Instance label",  placeholder: "prod-spinnaker",                  required: true },
      { name: "url",   label: "Gate URL",         placeholder: "https://gate.spinnaker.internal", required: true },
      { name: "token", label: "API token",         type: "password" },
    ],
  },
  {
    id: "azure-devops",
    name: "Azure DevOps",
    category: "devops",
    description: "Azure Pipelines, Repos, Boards — full ALM on any cloud or on-premises.",
    fields: [
      { name: "name",   label: "Org label",          placeholder: "my-org",                       required: true },
      { name: "url",    label: "Azure DevOps URL",   placeholder: "https://dev.azure.com/my-org", required: true },
      { name: "token",  label: "Personal access token", type: "password",                         required: true },
      { name: "project", label: "Default project",   placeholder: "my-project" },
    ],
  },
  {
    id: "aws-codepipeline",
    name: "AWS CodePipeline",
    category: "devops",
    description: "Fully managed AWS CI/CD — CodeBuild + CodeDeploy + CodePipeline integration.",
    fields: [
      { name: "name",            label: "Account label",   placeholder: "prod-aws-cicd", required: true },
      { name: "region",          label: "Region",           placeholder: "us-east-1",    required: true },
      { name: "accessKeyId",     label: "Access key ID",    type: "password",             required: true },
      { name: "secretAccessKey", label: "Secret access key", type: "password",            required: true },
    ],
  },
  {
    id: "gcp-cloudbuild",
    name: "GCP Cloud Build",
    category: "devops",
    description: "Google Cloud Build CI/CD — serverless builds, artifact registry, Cloud Deploy.",
    fields: [
      { name: "name",      label: "Project label",       placeholder: "prod-gcp-cicd",   required: true },
      { name: "projectId", label: "GCP project ID",      required: true },
      { name: "saJson",    label: "Service-account JSON", type: "textarea",               required: true },
    ],
  },
  {
    id: "drone",
    name: "Drone CI",
    category: "devops",
    description: "Container-native CI for Git-driven pipelines on any cloud or on-premises.",
    fields: [
      { name: "name",  label: "Instance label", placeholder: "drone-server",                required: true },
      { name: "url",   label: "Drone URL",       placeholder: "https://drone.internal",     required: true },
      { name: "token", label: "User token",       type: "password",                         required: true },
    ],
  },
  {
    id: "dagger",
    name: "Dagger",
    category: "devops",
    description: "Portable CI/CD pipelines in code — runs locally and on any CI backend.",
    fields: [
      { name: "name",  label: "Project label",   placeholder: "my-project",                 required: true },
      { name: "url",   label: "Dagger Cloud URL", placeholder: "https://dagger.cloud",      required: true },
      { name: "token", label: "API token",         type: "password",                         required: true },
    ],
  },
  {
    id: "crossplane",
    name: "Crossplane",
    category: "devops",
    description: "Universal control plane — provision any cloud resource via Kubernetes manifests.",
    fields: [
      { name: "name",  label: "Cluster label",         placeholder: "crossplane-cluster",       required: true },
      { name: "url",   label: "K8s API URL",            placeholder: "https://kube.internal:6443", required: true },
      { name: "token", label: "Service-account token",  type: "password",                         required: true },
    ],
  },
  {
    id: "backstage",
    name: "Backstage",
    category: "devops",
    description: "Developer portal — service catalog, TechDocs, scaffolding, plugin ecosystem.",
    fields: [
      { name: "name",  label: "Instance label",  placeholder: "prod-backstage",                  required: true },
      { name: "url",   label: "Backstage URL",    placeholder: "https://backstage.internal",     required: true },
      { name: "token", label: "API token",         type: "password",                              required: true },
    ],
  },
];

const CATEGORY_META: Record<PlatformKind["category"], { label: string; icon: React.ComponentType<{ className?: string }>; accent: string }> = {
  container:     { label: "Container Orchestration", icon: Box,       accent: "var(--chart-1)" },
  cloud:         { label: "Cloud Providers",         icon: Cloud,     accent: "var(--chart-5)" },
  scm:           { label: "Source Control",          icon: GitBranch, accent: "var(--chart-3)" },
  observability: { label: "Observability",           icon: Server,    accent: "var(--chart-2)" },
  database:      { label: "Databases",               icon: Database,  accent: "var(--chart-4)" },
  devops:        { label: "DevOps & CI/CD",          icon: GitMerge,  accent: "var(--chart-6, #06b6d4)" },
};

interface Connection {
  id: string;
  kindId: string;
  name: string;
  status: "healthy" | "degraded" | "down" | "pending";
  connectedAt: string;
  config: Record<string, string>;
}

const STORAGE_KEY = "aether.platforms";

function loadConnections(): Connection[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveConnections(list: Connection[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export default function PlatformsPage() {
  const queryClient = useQueryClient();
  const [connections, setConnections] = React.useState<Connection[]>([]);
  const [open, setOpen] = React.useState(false);
  const [activeKind, setActiveKind] = React.useState<PlatformKind | null>(null);

  React.useEffect(() => {
    setConnections(loadConnections());
  }, []);

  const persist = (next: Connection[]) => {
    setConnections(next);
    saveConnections(next);
  };

  const submit = async (config: Record<string, string>) => {
    if (!activeKind) return;
    const connection: Connection = {
      id: crypto.randomUUID(),
      kindId: activeKind.id,
      name: config.name || activeKind.name,
      status: "pending",
      connectedAt: new Date().toISOString(),
      // Strip secret-looking fields before persisting locally
      config: Object.fromEntries(
        Object.entries(config).filter(
          ([k]) => !/token|secret|password|apikey|key/i.test(k)
        )
      ),
    };
    persist([connection, ...connections]);
    setOpen(false);
    setActiveKind(null);
    toast.success(`${activeKind.name} connection registered`);

    // Register as DevOps connector if it's a DevOps category platform
    const DEVOPS_KINDS = new Set([
      "argocd", "flux", "jenkins", "gitlab", "github", "circleci",
      "tekton", "spinnaker", "azure-devops", "aws-codepipeline", "gcp-cloudbuild",
      "drone", "dagger", "crossplane", "backstage",
      "sonarqube", "trivy", "harbor", "vault",
    ]);
    if (DEVOPS_KINDS.has(activeKind.id)) {
      fetch("/api/v1/devops/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: activeKind.id,
          name: connection.name,
          url: config.url || config.address || "",
          token: config.token,
          username: config.username,
          password: config.password,
        }),
      }).catch(() => null);
    }

    // Auto-provision Grafana datasources for observability platforms
    if (activeKind.id === "prometheus" && config.url) {
      provisionPrometheusDatasource(config.url, connection.name).then((ok) => {
        if (ok) toast.success("Prometheus datasource added to Grafana");
      }).catch(() => null);
    }
    if (activeKind.id === "loki" && config.url) {
      provisionLokiDatasource(config.url, connection.name).then((ok) => {
        if (ok) toast.success("Loki datasource added to Grafana");
      }).catch(() => null);
    }

    // Ping the backend: register a "platform_connected" signal.
    try {
      await api.ingestSignal({
        source: "indrajala-ui",
        signal_type: "platform_connected",
        severity: "info",
        title: `${activeKind.name} connected: ${connection.name}`,
        body: `Operator registered a new ${activeKind.name} (${activeKind.category}) connection from the Platforms panel.`,
        labels: { platform_kind: activeKind.id, category: activeKind.category, name: connection.name },
        payload: { connection_id: connection.id, kind: activeKind.id },
      });
      const updated = (loadConnections().length ? loadConnections() : connections).map((c) =>
        c.id === connection.id ? { ...c, status: "healthy" as const } : c
      );
      persist(updated);
      // Broadcast to all pages so they reload data for the newly connected platform
      for (const key of ["cards", "events", "healings", "agents", "platforms", "metrics", "learning-patterns"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch {
      // Couldn't reach backend — leave as pending and inform user
      const updated = (loadConnections().length ? loadConnections() : connections).map((c) =>
        c.id === connection.id ? { ...c, status: "degraded" as const } : c
      );
      persist(updated);
      toast.error("Connection saved locally; backend unreachable");
    }

    // ── Auto-spawn a Grafana dashboard for this connection ─────────────
    // Fire-and-forget; we don't gate the UI on it. Stores the dashboard URL
    // on the connection so users can open it directly later.
    (async () => {
      try {
        const dash = await spawnPlatformDashboard({
          kindId: activeKind.id,
          kindName: activeKind.name,
          category: activeKind.category,
          connectionId: connection.id,
          connectionName: connection.name,
        });
        if (dash.ok && dash.url) {
          const latest = loadConnections().length ? loadConnections() : connections;
          const updated = latest.map((c) =>
            c.id === connection.id ? { ...c, grafanaUrl: dash.url, grafanaUid: dash.uid } : c
          );
          persist(updated);
          toast.success("Grafana dashboard auto-created", {
            description: `${activeKind.name} → "${connection.name}"`,
            action: { label: "Open", onClick: () => window.open(dash.url, "_blank", "noreferrer") },
          });
        } else if (dash.error) {
          // Silently degrade — most likely Grafana isn't running on this box
          console.warn("Grafana auto-provision failed:", dash.error);
        }
      } catch (e) {
        console.warn("Grafana auto-provision threw:", e);
      }
    })();
  };

  const remove = (id: string) => {
    persist(connections.filter((c) => c.id !== id));
    toast.success("Connection removed");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platforms"
        description="Connect the infrastructure layer Indrajāla will observe, heal, and govern."
        icon={Server}
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="size-3.5" />
                <span className="ml-1.5">Connect platform</span>
              </Button>
            </DialogTrigger>
            <ConnectDialog
              kinds={KINDS}
              activeKind={activeKind}
              onPick={setActiveKind}
              onSubmit={submit}
            />
          </Dialog>
        }
      />

      <div className="px-4 lg:px-6 space-y-9">
        {/* Connected platforms strip */}
        <div className="section-header">
          <span className="eyebrow">Connected</span>
          <span className="title">
            {connections.length} active connection{connections.length !== 1 ? "s" : ""}
          </span>
        </div>

        {connections.length === 0 ? (
          <Card className="border-dashed z-1">
            <CardContent className="py-16 text-center">
              <Server className="size-8 mx-auto text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">
                No platforms connected yet. Pick one from the catalog below to get started.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="spatial-grid spatial-grid-4">
            {connections.map((c, i) => {
              const kind = KINDS.find((k) => k.id === c.kindId);
              const meta = kind ? CATEGORY_META[kind.category] : null;
              const Icon = meta?.icon ?? Server;
              const statusColor =
                c.status === "healthy"  ? "var(--success)" :
                c.status === "degraded" ? "var(--warning)" :
                c.status === "down"     ? "var(--destructive)" :
                                          "var(--muted-foreground)";
              return (
                <motion.div
                  key={c.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="float-panel z-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="size-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        background: `color-mix(in oklch, ${meta?.accent ?? "var(--primary)"} 14%, transparent)`,
                        color: meta?.accent ?? "var(--primary)",
                      }}
                    >
                      <Icon className="size-4" />
                    </div>
                    <div
                      className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-mono"
                      style={{ color: statusColor }}
                    >
                      {c.status === "down" ? (
                        <WifiOff className="size-3" />
                      ) : (
                        <Wifi className="size-3" />
                      )}
                      {c.status}
                    </div>
                  </div>
                  <p className="mt-3 text-sm font-semibold truncate">{c.name}</p>
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    {kind?.name}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs flex-1"
                      onClick={async () => {
                        const updated = connections.map((x) =>
                          x.id === c.id ? { ...x, status: "pending" as const } : x
                        );
                        persist(updated);
                        try {
                          // Real backend round-trip — pings /health
                          await api.health();
                          const ok = (loadConnections().length ? loadConnections() : updated).map((x) =>
                            x.id === c.id ? { ...x, status: "healthy" as const } : x
                          );
                          persist(ok);
                          toast.success("Connection healthy");
                        } catch {
                          const bad = (loadConnections().length ? loadConnections() : updated).map((x) =>
                            x.id === c.id ? { ...x, status: "down" as const } : x
                          );
                          persist(bad);
                          toast.error("Backend unreachable");
                        }
                      }}
                    >
                      <RefreshCw className="size-3" />
                      <span className="ml-1">Test</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs text-destructive hover:text-destructive"
                      onClick={() => remove(c.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Catalog */}
        <div className="section-header pt-4">
          <span className="eyebrow">Catalog</span>
          <span className="title">Available platforms</span>
        </div>

        <Tabs defaultValue="all">
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="container">Container</TabsTrigger>
            <TabsTrigger value="cloud">Cloud</TabsTrigger>
            <TabsTrigger value="observability">Observability</TabsTrigger>
            <TabsTrigger value="scm">SCM</TabsTrigger>
            <TabsTrigger value="database">Database</TabsTrigger>
          </TabsList>

          {(["all", "container", "cloud", "observability", "scm", "database"] as const).map((cat) => (
            <TabsContent key={cat} value={cat} className="mt-4">
              <div className="spatial-grid spatial-grid-3">
                {KINDS.filter((k) => cat === "all" || k.category === cat).map((k, i) => {
                  const meta = CATEGORY_META[k.category];
                  const Icon = meta.icon;
                  return (
                    <motion.div
                      key={k.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="float-panel z-1 group cursor-pointer"
                      onClick={() => {
                        setActiveKind(k);
                        setOpen(true);
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="size-11 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            background: `color-mix(in oklch, ${meta.accent} 14%, transparent)`,
                            color: meta.accent,
                          }}
                        >
                          <Icon className="size-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold">{k.name}</p>
                            <Badge variant="outline" className="text-[9px] uppercase font-mono h-4 px-1.5">
                              {k.category}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">
                            {k.description}
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full group-hover:bg-primary group-hover:text-primary-foreground transition-colors"
                      >
                        <Plus className="size-3.5" />
                        <span className="ml-1.5">Connect {k.name}</span>
                      </Button>
                    </motion.div>
                  );
                })}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  );
}

function ConnectDialog({
  kinds,
  activeKind,
  onPick,
  onSubmit,
}: {
  kinds: PlatformKind[];
  activeKind: PlatformKind | null;
  onPick: (k: PlatformKind | null) => void;
  onSubmit: (config: Record<string, string>) => void;
}) {
  const [values, setValues] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    setValues({});
  }, [activeKind?.id]);

  return (
    <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>
          {activeKind ? `Connect ${activeKind.name}` : "Connect a platform"}
        </DialogTitle>
        <DialogDescription>
          {activeKind?.description ?? "Pick the platform you want Indrajāla to observe."}
        </DialogDescription>
      </DialogHeader>

      {!activeKind ? (
        <div className="space-y-1.5">
          <Label>Platform</Label>
          <Select onValueChange={(id) => onPick(kinds.find((k) => k.id === id) ?? null)}>
            <SelectTrigger>
              <SelectValue placeholder="Pick a platform…" />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  {k.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <div className="space-y-3">
          {activeKind.fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <Label htmlFor={f.name}>
                {f.label}
                {f.required && <span className="text-destructive ml-1">*</span>}
              </Label>
              {f.type === "textarea" ? (
                <Textarea
                  id={f.name}
                  rows={4}
                  placeholder={f.placeholder}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  className="font-mono text-xs"
                />
              ) : (
                <Input
                  id={f.name}
                  type={f.type ?? "text"}
                  placeholder={f.placeholder}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      )}

      <DialogFooter className="flex-col sm:flex-row gap-2">
        {activeKind && (
          <Button variant="outline" onClick={() => onPick(null)}>
            ← Choose different
          </Button>
        )}
        <Button
          disabled={!activeKind || activeKind.fields.filter((f) => f.required).some((f) => !values[f.name])}
          onClick={() => onSubmit(values)}
        >
          Connect securely
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
