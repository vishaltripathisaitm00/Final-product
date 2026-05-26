package indrajala.policy

# OPA starter policy for Indrajala.
# Default deny. Return allow, deny, or approval_required through decision object.

default allow := false
default approval_required := false

default decision := {
  "result": "deny",
  "reason": "default deny"
}

# Basic helpers
is_prod {
  lower(input.environment) == "production"
}

is_staging {
  lower(input.environment) == "staging"
}

is_dev {
  lower(input.environment) == "dev"
}

read_only_action {
  input.action == "get"
}
read_only_action {
  input.action == "list"
}
read_only_action {
  input.action == "watch"
}
read_only_action {
  input.action == "describe"
}
read_only_action {
  input.action == "logs"
}
read_only_action {
  input.action == "query_metrics"
}
read_only_action {
  input.action == "query_logs"
}
read_only_action {
  input.action == "query_traces"
}

risky_k8s_action {
  input.action == "rollout_restart"
}
risky_k8s_action {
  input.action == "scale"
}
risky_k8s_action {
  input.action == "patch"
}
risky_k8s_action {
  input.action == "apply"
}
risky_k8s_action {
  input.action == "delete_pod"
}

forbidden_action {
  input.action == "delete_namespace"
}
forbidden_action {
  input.action == "delete_project"
}
forbidden_action {
  input.action == "delete_cluster"
}
forbidden_action {
  input.action == "wipe_storage"
}
forbidden_action {
  input.action == "disable_audit"
}

# Shell command safety
contains_dangerous_shell {
  cmd := lower(input.command)
  contains(cmd, "rm -rf /")
}
contains_dangerous_shell {
  cmd := lower(input.command)
  contains(cmd, "mkfs")
}
contains_dangerous_shell {
  cmd := lower(input.command)
  contains(cmd, "dd if=")
}
contains_dangerous_shell {
  cmd := lower(input.command)
  contains(cmd, "curl")
  contains(cmd, "| bash")
}
contains_dangerous_shell {
  cmd := lower(input.command)
  contains(cmd, "wget")
  contains(cmd, "| sh")
}

# Allow read-only actions everywhere.
allow {
  read_only_action
  not forbidden_action
}

decision := {
  "result": "allow",
  "reason": "read-only action allowed"
} {
  read_only_action
  not forbidden_action
}

# Deny forbidden actions always.
decision := {
  "result": "deny",
  "reason": "forbidden platform action"
} {
  forbidden_action
}

# Deny dangerous shell.
decision := {
  "result": "deny",
  "reason": "dangerous shell command pattern"
} {
  input.tool == "shell"
  contains_dangerous_shell
}

# Dev risky actions allowed unless high risk.
allow {
  is_dev
  risky_k8s_action
  input.risk_score < 70
}

decision := {
  "result": "allow",
  "reason": "dev risky action allowed below risk threshold"
} {
  is_dev
  risky_k8s_action
  input.risk_score < 70
}

# Staging risky actions require approval if risk >= 50.
approval_required {
  is_staging
  risky_k8s_action
  input.risk_score >= 50
}

decision := {
  "result": "approval_required",
  "reason": "staging risky action needs approval"
} {
  is_staging
  risky_k8s_action
  input.risk_score >= 50
}

# Production risky actions require approval.
approval_required {
  is_prod
  risky_k8s_action
}

decision := {
  "result": "approval_required",
  "reason": "production mutation requires approval"
} {
  is_prod
  risky_k8s_action
}

# Terraform plan allowed.
decision := {
  "result": "allow",
  "reason": "terraform plan allowed"
} {
  input.tool == "terraform"
  input.action == "plan"
}

# Terraform apply always approval-required unless explicitly pre-approved automation.
decision := {
  "result": "approval_required",
  "reason": "terraform apply requires approval"
} {
  input.tool == "terraform"
  input.action == "apply"
}

# Secrets access requires special role and purpose.
decision := {
  "result": "deny",
  "reason": "secret access denied without breakglass or approved tool context"
} {
  input.action == "read_secret"
  not input.breakglass == true
  not input.approved_secret_context == true
}

# Production apply must have rollback package.
decision := {
  "result": "deny",
  "reason": "production mutation requires rollback package"
} {
  is_prod
  risky_k8s_action
  not input.rollback_package_prepared == true
}

# External fetch policy in disconnected mode.
decision := {
  "result": "deny",
  "reason": "external fetch blocked in disconnected mode"
} {
  input.action == "external_fetch"
  input.environment_mode == "disconnected"
}

# External fetch in proxy mode must use proxy and allowlisted domain.
decision := {
  "result": "allow",
  "reason": "proxy fetch allowed for allowlisted domain"
} {
  input.action == "external_fetch"
  input.environment_mode == "proxy"
  input.uses_proxy == true
  input.domain_allowlisted == true
}
