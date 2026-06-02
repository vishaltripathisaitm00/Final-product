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

/** Generate a control-plane+worker node block with all the services that
 *  actually run inside an OCP node (etcd member, apiserver, scheduler,
 *  controller-manager, kubelet, CRI-O runtime, OVN-K SDN). */
function ocpNodeWithSubs(id: string, label: string, isControlPlane: boolean): string {
  const subs = isControlPlane
    ? `    sub ${id}_etcd "etcd member" database
    sub ${id}_api "kube-apiserver" gateway
    sub ${id}_sched "kube-scheduler" gear
    sub ${id}_ctrm "controller-manager" service
    sub ${id}_kubelet "kubelet" service
    sub ${id}_crio "CRI-O runtime" k8s-pod
    sub ${id}_ovn "OVN-Kubernetes" router`
    : `    sub ${id}_kubelet "kubelet" service
    sub ${id}_crio "CRI-O runtime" k8s-pod
    sub ${id}_ovn "OVN-Kubernetes" router
    sub ${id}_apps "application pods" k8s-pod`;
  return `  node ${id} "${label}" k8s-pod {
${subs}
  }`;
}

/** OCP / OpenShift cluster — compact (3 nodes that act as both control plane and workers)
 *  or standard (separate masters + workers). */
export function buildOcpArch(opts: { nodeCount: number; mode?: "compact" | "standard" }): ArchTemplate {
  const n = Math.max(1, Math.min(opts.nodeCount, 12));
  const mode = opts.mode ?? (n <= 3 ? "compact" : "standard");

  if (mode === "compact") {
    // Compact cluster: each node runs control plane + workloads
    const nodeBlocks = Array.from({ length: n }, (_, i) =>
      ocpNodeWithSubs(`node${i + 1}`, `Node ${i + 1} · master+worker`, true)
    ).join("\n\n");

    // Connections: LB → every node, etcd raft between nodes, router → every node
    const lbConns = Array.from({ length: n }, (_, i) => `haproxy -> node${i + 1} : :6443 apiserver`).join("\n");
    const raftConns = Array.from({ length: n }, (_, i) => {
      const next = ((i + 1) % n) + 1;
      return `node${i + 1} -> node${next} : etcd raft`;
    }).join("\n");
    const routerConns = Array.from({ length: n }, (_, i) => `router -> node${i + 1} : :443 ingress`).join("\n");
    const promConns = Array.from({ length: n }, (_, i) => `prom -> node${i + 1} : scrape`).join("\n");

    const dsl = `title: OpenShift ${n}-Node Compact Cluster
direction: LR

group ext "External" slate {
  node users "Users / Clients" user
  node devops "Cluster Admins" person
}

group lb "Load Balancer (HA)" indigo {
  node haproxy "HAProxy + Keepalived" loadbalancer
  node vip "Virtual IP" gateway
}

group cluster "Cluster Nodes (${n} × master+worker)" blue {
${nodeBlocks}
}

group plat "Platform Services" emerald {
  node router "OCP Router (HAProxy)" k8s-ingress
  node reg "Internal Registry" aws-s3
  node oauth "OAuth Server" auth
  node console "Web Console" browser
}

group obs "Observability Stack" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki + Vector" logs
  node alert "Alertmanager" aws-sns
}

users -> vip : HTTPS
devops -> vip : oc / kubectl
vip -> haproxy : forward
${lbConns}
${raftConns}
${routerConns}
${promConns}
prom -> alert : fire
graf -> prom : query
graf -> loki : query
oauth -> node1 : :6443
reg -> node1 : :5000 push/pull
console -> node1 : :6443`;

    return {
      title: `OpenShift ${n}-Node Compact Cluster`,
      dsl,
      notes:
        `**Compact cluster topology** — each of the ${n} nodes runs the FULL control plane stack ` +
        `(etcd, kube-apiserver, kube-scheduler, controller-manager) AND application workloads. ` +
        `This is the production-supported topology for edge sites, lab clusters, and small-prod ` +
        `deployments. Enabled by setting \`mastersSchedulable: true\` in install-config.yaml.\n\n` +
        `**Per-node stack (shown as chips inside each node):** etcd member · kube-apiserver · ` +
        `kube-scheduler · controller-manager · kubelet · CRI-O runtime · OVN-Kubernetes SDN · ` +
        `application pods.\n\n` +
        `**HA load-balancer**: HAProxy + Keepalived front a Virtual IP; clients hit the VIP only. ` +
        `HAProxy balances :6443 (kube-apiserver) across all ${n} nodes and :443/:80 (ingress) ` +
        `across nodes running Router pods.\n\n` +
        `**etcd quorum**: ${n} members form a Raft ring (tolerates ${Math.floor((n - 1) / 2)} failure${Math.floor((n - 1) / 2) === 1 ? "" : "s"}). ` +
        `Platform services (OAuth, internal registry, Web Console) and the observability stack ` +
        `(Prometheus + Grafana + Loki + Alertmanager) run as workloads on the same nodes.`,
    };
  }

  // Standard topology: 3 masters + N workers
  const masters = 3;
  const workers = Math.max(3, n);
  const masterBlocks = Array.from({ length: masters }, (_, i) =>
    ocpNodeWithSubs(`m${i + 1}`, `master-${i + 1}`, true)
  ).join("\n\n");
  const workerBlocks = Array.from({ length: workers }, (_, i) =>
    ocpNodeWithSubs(`w${i + 1}`, `worker-${i + 1}`, false)
  ).join("\n\n");
  const lbToMasters = Array.from({ length: masters }, (_, i) =>
    `haproxy -> m${i + 1} : :6443 apiserver`
  ).join("\n");
  const raftBetweenMasters = Array.from({ length: masters }, (_, i) => {
    const next = ((i + 1) % masters) + 1;
    return `m${i + 1} -> m${next} : etcd raft`;
  }).join("\n");
  const routerToWorkers = Array.from({ length: Math.min(workers, 3) }, (_, i) =>
    `router -> w${i + 1} : :443 ingress`
  ).join("\n");
  const apiToWorkers = Array.from({ length: workers }, (_, i) =>
    `m1 -> w${i + 1} : kubelet API`
  ).join("\n");

  const dsl = `title: OpenShift Standard Cluster (${masters} masters + ${workers} workers)
direction: LR

group ext "External" slate {
  node users "Users / Clients" user
  node devops "Cluster Admins" person
}

group lb "Load Balancer (HA)" indigo {
  node haproxy "HAProxy + Keepalived" loadbalancer
  node vip "Virtual IP" gateway
}

group cp "Control Plane (${masters} masters)" violet {
${masterBlocks}
}

group wn "Workers (${workers} nodes)" blue {
${workerBlocks}
}

group plat "Platform Services" emerald {
  node router "OCP Router (HAProxy)" k8s-ingress
  node reg "Internal Registry" aws-s3
  node oauth "OAuth Server" auth
  node console "Web Console" browser
}

group obs "Observability Stack" amber {
  node prom "Prometheus" monitor
  node graf "Grafana" metrics
  node loki "Loki + Vector" logs
  node alert "Alertmanager" aws-sns
}

users -> vip : HTTPS
devops -> vip : oc / kubectl
vip -> haproxy : forward
${lbToMasters}
${raftBetweenMasters}
${apiToWorkers}
${routerToWorkers}
prom -> m1 : scrape
prom -> alert : fire
graf -> prom : query`;

  return {
    title: `OpenShift Standard Cluster · ${masters} masters + ${workers} workers`,
    dsl,
    notes:
      `**Standard topology** — dedicated control-plane masters separate raft consensus from ` +
      `workload scheduling. Use for production clusters with predictable scale and strict ` +
      `tenancy/isolation requirements.\n\n` +
      `**Masters (${masters})**: each runs the full control plane stack as chips inside the node ` +
      `box — etcd member, kube-apiserver, kube-scheduler, controller-manager. Quorum tolerates 1 ` +
      `master failure.\n\n` +
      `**Workers (${workers})**: each runs kubelet, CRI-O, OVN-Kubernetes, and application pods. ` +
      `N+1 redundancy is recommended for production.\n\n` +
      `**HA load-balancer**: HAProxy + Keepalived VIP at the edge. Workers expose :443/:80 for ingress.\n\n` +
      `**Platform services and observability** run as workloads on the worker tier.`,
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
