/* ───────────────────────────────────────────────────────────────────────────
 * Canonical Architecture DSL builders
 * ───────────────────────────────────────────────────────────────────────────
 * Returns DSL strings (consumed by the arch-renderer on the client) for
 * frequently-requested architectures. Server-side and deterministic — works
 * without any LLM key, so users always get an accurate diagram even when the
 * cloud providers are unreachable.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface ArchTemplate {
  title: string;
  dsl: string;
  notes: string;
}

/** OCP / OpenShift cluster — compact (3 nodes that act as both control plane and workers)
 *  or standard (separate masters + workers). Defaults to 3-node compact when nodeCount === 3. */
export function buildOcpArch(opts: { nodeCount: number; mode?: "compact" | "standard" }): ArchTemplate {
  const n = Math.max(1, Math.min(opts.nodeCount, 12));
  const mode = opts.mode ?? (n <= 3 ? "compact" : "standard");

  if (mode === "compact") {
    const nodeLines = Array.from({ length: n }, (_, i) =>
      `  node node${i + 1} "Node ${i + 1}" k8s-pod`
    ).join("\n");
    const lbToApi = Array.from({ length: n }, (_, i) =>
      `haproxy -> node${i + 1} : :6443`
    ).join("\n");
    const routerToNodes = Array.from({ length: n }, (_, i) =>
      `router -> node${i + 1} : :443`
    ).join("\n");
    const dsl = `title: OpenShift ${n}-Node Compact Cluster
direction: LR

group lb "Load Balancer" indigo {
  node haproxy "HAProxy" loadbalancer
}

group cluster "Control-Plane + Workers (${n} nodes)" blue {
${nodeLines}
}

group ctrl "Control-Plane Services (per node)" violet {
  node etcd "etcd cluster" database
  node api "kube-apiserver" gateway
  node sched "kube-scheduler" gear
  node ctrm "kube-controller-manager" service
}

group ingress "Cluster Services" cyan {
  node router "OCP Router" k8s-ingress
  node reg "Internal Registry" aws-s3
  node mon "Monitoring (Prometheus)" monitor
}

${lbToApi}
api -> etcd : raft
api -> sched : schedule
api -> ctrm : reconcile
${routerToNodes}
mon -> api : scrape
reg -> etcd : metadata`;

    return {
      title: `OpenShift ${n}-Node Compact Cluster`,
      dsl,
      notes:
        `**Compact cluster** — each of the ${n} nodes runs BOTH control-plane and workload pods. ` +
        `This is the recommended topology for edge / lab / small-prod deployments where running ` +
        `dedicated master nodes would be wasteful. Supported natively by OCP 4.x via the ` +
        `\`mastersSchedulable: true\` install-config option.\n\n` +
        `**Components per node:** etcd member · kube-apiserver · kube-scheduler · kube-controller-manager · ` +
        `kubelet · CRI-O runtime · OpenShift SDN/OVN-Kubernetes. **Workloads:** application pods, OCP Router, ` +
        `internal image registry, monitoring stack.\n\n` +
        `**External:** HAProxy load-balances :6443 (kube-apiserver) across all ${n} nodes and :443/:80 ` +
        `(ingress router) across the nodes where the Router pods are scheduled.`,
    };
  }

  // standard: 3 masters + (n-3) workers when n>3, or 3+3 when n<=3
  const masters = 3;
  const workers = Math.max(3, n);
  const masterLines = Array.from({ length: masters }, (_, i) =>
    `  node m${i + 1} "master-${i + 1}" k8s-pod`
  ).join("\n");
  const workerLines = Array.from({ length: workers }, (_, i) =>
    `  node w${i + 1} "worker-${i + 1}" k8s-pod`
  ).join("\n");
  const lbToMasters = Array.from({ length: masters }, (_, i) =>
    `haproxy -> m${i + 1} : :6443`
  ).join("\n");
  const routerToWorkers = Array.from({ length: Math.min(workers, 3) }, (_, i) =>
    `router -> w${i + 1} : :443`
  ).join("\n");

  const dsl = `title: OpenShift Standard Cluster (${masters} masters + ${workers} workers)
direction: LR

group lb "Load Balancer" indigo {
  node haproxy "HAProxy" loadbalancer
}

group cp "Control Plane (${masters} masters)" violet {
${masterLines}
}

group wn "Workers (${workers} nodes)" blue {
${workerLines}
}

group ctrl "Control-Plane Services" amber {
  node etcd "etcd cluster" database
  node api "kube-apiserver" gateway
  node sched "kube-scheduler" gear
  node ctrm "controller-manager" service
}

group apps "Cluster Services" cyan {
  node router "OCP Router" k8s-ingress
  node reg "Image Registry" aws-s3
  node mon "Monitoring" monitor
}

${lbToMasters}
m1 -> etcd : raft
api -> sched : queue
api -> ctrm : events
${routerToWorkers}
mon -> api : scrape`;

  return {
    title: `OpenShift Standard Cluster · ${masters} masters + ${workers} workers`,
    dsl,
    notes:
      `**Standard topology** — dedicated control-plane separates raft consensus from workload scheduling. ` +
      `Use for production clusters with predictable scale. ${masters} masters guarantee quorum tolerance ` +
      `to 1 failure; ${workers} workers provide app capacity with N+1 redundancy.\n\n` +
      `**HAProxy** balances :6443 across the 3 masters (kube-apiserver) and :443/:80 across workers ` +
      `running the OCP Router. Add a second HAProxy + keepalived VIP for HA at the LB tier.`,
  };
}

/** Kubernetes reference cluster (vendor-neutral). */
export function buildK8sRefArch(): ArchTemplate {
  const dsl = `title: Kubernetes Reference Architecture
direction: LR

group cp "Control Plane" violet {
  node api "kube-apiserver" gateway
  node etcd "etcd" database
  node sched "kube-scheduler" gear
  node ctrm "controller-manager" service
  node ccm "cloud-controller-manager" cloud
}

group nodes "Worker Nodes" blue {
  node kubelet "kubelet" service
  node proxy "kube-proxy" router
  node runtime "container runtime (containerd)" k8s-pod
}

group net "Networking" cyan {
  node cni "CNI (Calico/Cilium)" k8s-service
  node ing "Ingress Controller (nginx)" k8s-ingress
  node svc "Service / ClusterIP" k8s-service
}

group obs "Observability" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki" logs
}

api -> etcd : state
api -> sched : pod queue
api -> ctrm : events
api -> kubelet : pod spec
kubelet -> runtime : start pod
kubelet -> cni : attach
ing -> svc : route
svc -> runtime : forward
prom -> api : scrape
prom -> kubelet : metrics
graf -> prom : query`;

  return {
    title: "Kubernetes Reference Architecture",
    dsl,
    notes:
      `Vendor-neutral K8s topology suitable for self-managed clusters (kubeadm) or managed ` +
      `services (EKS / GKE / AKS). Control plane separates state (etcd) from API surface ` +
      `(kube-apiserver) and reconciliation loops (scheduler + controller-manager). ` +
      `Worker nodes run kubelet + a container runtime + kube-proxy.\n\n` +
      `**Networking:** CNI plugin handles pod IP allocation and overlay/underlay routing. ` +
      `Ingress controller terminates external traffic and forwards to ClusterIP services.`,
  };
}

/** AWS 3-tier web application. */
export function buildAws3TierArch(): ArchTemplate {
  const dsl = `title: AWS 3-Tier Web Application
direction: LR

group edge "Edge / DNS" cyan {
  node r53 "Route 53" cloud
  node cf "CloudFront" aws-cloudfront
  node waf "AWS WAF" aws-iam
}

group web "Web Tier" indigo {
  node alb "Application LB" aws-apigateway
  node ec2_web "EC2 Web (ASG)" aws-ec2
}

group app "App Tier" blue {
  node ec2_app "EC2 App (ASG)" aws-ec2
  node lambda "Lambda async" aws-lambda
}

group data "Data Tier" emerald {
  node rds "RDS Multi-AZ" aws-rds
  node cache "ElastiCache" cache
  node ddb "DynamoDB" aws-dynamodb
  node s3 "S3" aws-s3
}

group obs "Observability" rose {
  node cw "CloudWatch" aws-cloudwatch
  node sns "SNS Alerts" aws-sns
}

r53 -> cf : DNS
cf -> waf : edge
waf -> alb : HTTPS
alb -> ec2_web : :443
ec2_web -> ec2_app : REST
ec2_app -> rds : SQL
ec2_app -> cache : KV
ec2_app -> ddb : NoSQL
ec2_app -> s3 : objects
ec2_app -> lambda : async event
cw -> ec2_web : metrics
cw -> ec2_app : metrics
cw -> sns : alarm`;

  return {
    title: "AWS 3-Tier Web Application",
    dsl,
    notes:
      `Classic AWS Well-Architected pattern. **Edge** (Route53 + CloudFront + WAF) terminates ` +
      `users; **Web tier** runs the public-facing reverse proxy / SSR layer; **App tier** runs ` +
      `business logic; **Data tier** owns persistent state. Auto Scaling Groups (ASG) provide ` +
      `horizontal scale across AZs. RDS Multi-AZ for primary, ElastiCache for hot reads, ` +
      `DynamoDB for key-value, S3 for blobs / static assets. CloudWatch + SNS handle alerting.`,
  };
}

/** Microservices reference with API gateway. */
export function buildMicroservicesArch(): ArchTemplate {
  const dsl = `title: Microservices Reference Architecture
direction: LR

group client "Clients" cyan {
  node web "Web App" browser
  node mobile "Mobile App" phone
}

group edge "API Edge" indigo {
  node gw "API Gateway" gateway
  node auth "Auth Service" lock
}

group services "Microservices" blue {
  node users "Users Service" service
  node orders "Orders Service" service
  node inventory "Inventory Service" service
  node payments "Payments Service" service
  node notifs "Notifications" service
}

group bus "Event Bus" violet {
  node kafka "Kafka" kafka
}

group data "Data Stores" emerald {
  node users_db "Users DB" database
  node orders_db "Orders DB" database
  node inv_db "Inventory DB" database
  node pay_db "Payments DB" database
  node cache "Redis Cache" cache
}

web -> gw : HTTPS
mobile -> gw : HTTPS
gw -> auth : verify
gw -> users : route
gw -> orders : route
gw -> inventory : route
gw -> payments : route
users -> users_db : query
orders -> orders_db : write
inventory -> inv_db : query
inventory -> cache : lookup
payments -> pay_db : write
orders -> kafka : OrderPlaced
payments -> kafka : PaymentDone
kafka -> notifs : consume
kafka -> inventory : consume`;

  return {
    title: "Microservices Reference Architecture",
    dsl,
    notes:
      `Database-per-service pattern with an event bus for cross-service async communication. ` +
      `API gateway handles ingress + auth; each microservice owns its data store; Kafka ` +
      `decouples write-heavy services (orders, payments) from consumers (notifications, ` +
      `inventory updates). Redis caches frequently-read data.`,
  };
}

/** Detect which canonical template to use based on the user's prompt. Returns
 *  null if no match (caller should fall through to LLM). */
export function detectArchTemplate(prompt: string): ArchTemplate | null {
  const p = prompt.toLowerCase();

  // OCP / OpenShift
  if (/\b(ocp|openshift)\b/.test(p)) {
    const m = p.match(/(\d+)\s*[-\s]*node/);
    const n = m && m[1] ? Math.max(1, Math.min(parseInt(m[1], 10), 12)) : 3;
    const isStandard = /\bstandard|production|prod\b/.test(p);
    return buildOcpArch({ nodeCount: n, mode: isStandard ? "standard" : (n <= 3 ? "compact" : "standard") });
  }

  // AWS 3-tier
  if (/\baws\b/.test(p) && /\b(3[-\s]?tier|three[-\s]?tier|web\s+app|web\s+application)\b/.test(p)) {
    return buildAws3TierArch();
  }

  // Plain Kubernetes / k8s reference
  if (/\b(kubernetes|k8s)\b/.test(p) && /\b(architecture|reference|cluster|topology|diagram)\b/.test(p)) {
    return buildK8sRefArch();
  }

  // Microservices
  if (/\bmicroservices?\b/.test(p) && /\b(architecture|topology|diagram|design)\b/.test(p)) {
    return buildMicroservicesArch();
  }

  return null;
}
