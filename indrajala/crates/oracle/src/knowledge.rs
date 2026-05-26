use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum DocumentSource {
    Internal,
    RedHatKcs,
    Kubernetes,
    Community,
    UserDefined,
    CveAdvisory,
}

impl std::fmt::Display for DocumentSource {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Internal => write!(f, "internal"),
            Self::RedHatKcs => write!(f, "redhat-kcs"),
            Self::Kubernetes => write!(f, "kubernetes"),
            Self::Community => write!(f, "community"),
            Self::UserDefined => write!(f, "user"),
            Self::CveAdvisory => write!(f, "cve"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Document {
    pub id: String,
    pub title: String,
    pub content: String,
    pub summary: String,
    pub keywords: Vec<String>,
    pub platform: Option<String>,
    pub commands: Vec<String>,
    pub source: DocumentSource,
    pub url: Option<String>,
    pub updated: DateTime<Utc>,
}

impl Document {
    pub fn internal(id: &str, title: &str, content: &str, commands: Vec<&str>) -> Self {
        Self {
            id: id.to_string(),
            title: title.to_string(),
            content: content.to_string(),
            summary: content.chars().take(300).collect(),
            keywords: Vec::new(),
            platform: None,
            commands: commands.into_iter().map(str::to_string).collect(),
            source: DocumentSource::Internal,
            url: None,
            updated: Utc::now(),
        }
    }
    pub fn with_platform(mut self, p: &str) -> Self {
        self.platform = Some(p.to_string());
        self
    }
    pub fn with_keywords(mut self, kws: Vec<&str>) -> Self {
        self.keywords = kws.into_iter().map(str::to_string).collect();
        self
    }
    pub fn index_text(&self) -> String {
        format!(
            "{} {} {} {}",
            self.title,
            self.keywords.join(" "),
            self.content,
            self.summary
        )
    }
}

pub fn builtin_documents() -> Vec<Document> {
    vec![


    Document::internal("k8s-node-notready",
        "Kubernetes Node NotReady",
        "A node enters NotReady state when the kubelet stops sending heartbeats to the API server. \
         Root causes: (1) kubelet process crashed or stopped — check systemctl status kubelet and journalctl -u kubelet; \
         (2) Network partition between node and control plane — verify CNI pod is Running on the node; \
         (3) Node memory/disk/PID pressure — conditions in `kubectl describe node` show pressure taints; \
         (4) Certificate expiry — kubelet TLS cert or CA has expired; \
         (5) Container runtime (containerd/crio) crash — check containerd or crio service status. \
         Recovery: cordon the node, drain workloads, restart kubelet, or replace the node.",
        vec!["kubectl describe node <NODE>",
             "kubectl get events --field-selector involvedObject.name=<NODE>",
             "journalctl -u kubelet -f --since '10 min ago'",
             "systemctl restart kubelet",
             "kubectl cordon <NODE> && kubectl drain <NODE> --ignore-daemonsets --delete-emptydir-data"],
    ).with_platform("kubernetes").with_keywords(vec!["node","notready","kubelet","heartbeat","pressure","condition"]),

    Document::internal("k8s-node-resource-pressure",
        "Node Memory/Disk/PID Pressure and Eviction",
        "Kubernetes evicts pods when node resources are critically low. \
         MemoryPressure: available memory below threshold (default 100Mi) — check /proc/meminfo, \
         identify memory-hungry pods with `kubectl top pod`, set resource limits. \
         DiskPressure: available disk below 10% — prune unused images, rotate logs, check ephemeral storage limits. \
         PIDPressure: max-pid limit reached — common with thread-heavy JVM apps. \
         Eviction order: BestEffort → Burstable → Guaranteed. Add resource requests/limits to prevent eviction.",
        vec!["kubectl top nodes", "kubectl top pods -A --sort-by=memory",
             "kubectl describe node <NODE> | grep -A5 Conditions",
             "crictl rmi --prune", "journalctl --vacuum-size=500M",
             "kubectl get events -A --field-selector reason=Evicted"],
    ).with_platform("kubernetes").with_keywords(vec!["memory","disk","pid","pressure","eviction","oom","limit"]),


    Document::internal("k8s-crashloop",
        "CrashLoopBackOff Resolution",
        "CrashLoopBackOff means the container starts, crashes, and Kubernetes keeps restarting it with exponential back-off. \
         Diagnostic steps: (1) `kubectl logs <pod> --previous` — check last crash output; \
         (2) `kubectl describe pod <pod>` — check exit code: 137=OOMKilled, 1=app error, 2=misuse, 143=SIGTERM; \
         (3) OOMKilled: increase memory limit or fix memory leak; \
         (4) App error: wrong env vars, missing ConfigMap/Secret, bad entrypoint; \
         (5) Liveness probe too aggressive: increase initialDelaySeconds and failureThreshold. \
         Use `kubectl debug` to attach an ephemeral container for live investigation.",
        vec!["kubectl logs <POD> --previous -c <CONTAINER>",
             "kubectl describe pod <POD> | grep -A5 'Last State'",
             "kubectl get events -n <NS> --field-selector involvedObject.name=<POD>",
             "kubectl debug -it <POD> --image=busybox --target=<CONTAINER>",
             "kubectl top pod <POD> --containers"],
    ).with_platform("kubernetes").with_keywords(vec!["crashloop","crash","restart","oom","killed","backoff","exit","liveness"]),

    Document::internal("k8s-pending-pod",
        "Pod Stuck in Pending State",
        "Pod remains Pending when the scheduler cannot place it. \
         Causes: (1) Insufficient CPU/memory — check `kubectl top nodes` and allocatable vs requested; \
         (2) Node selector or affinity mismatch — `kubectl describe pod` shows FailedScheduling event; \
         (3) Taints without toleration — node has taint that pod does not tolerate; \
         (4) PVC not bound — storage class unavailable or provisioner failing; \
         (5) Namespace ResourceQuota exceeded — check quota with `kubectl describe resourcequota`. \
         Fix: add nodes, adjust resource requests, fix PVC, or add tolerations.",
        vec!["kubectl describe pod <POD> | grep -A10 Events",
             "kubectl get nodes -o json | jq '.items[].status.allocatable'",
             "kubectl describe pvc <PVC> -n <NS>",
             "kubectl describe resourcequota -n <NS>",
             "kubectl get events --field-selector reason=FailedScheduling"],
    ).with_platform("kubernetes").with_keywords(vec!["pending","scheduler","affinity","taint","toleration","pvc","quota","resources"]),

    Document::internal("k8s-imagepullbackoff",
        "ImagePullBackOff and ErrImagePull",
        "Container image cannot be pulled. Causes: (1) Image tag does not exist — typo or deleted tag; \
         (2) Registry authentication failure — missing or expired imagePullSecret; \
         (3) Network access blocked — firewall or proxy between node and registry; \
         (4) Rate limiting — Docker Hub has anonymous pull limits; \
         (5) Private registry TLS certificate not trusted by containerd. \
         Fix: verify image name, create/update registry secret, configure proxy or mirror.",
        vec!["kubectl describe pod <POD> | grep -A5 'Failed'",
             "crictl pull <IMAGE>",
             "kubectl create secret docker-registry regcred --docker-server=<REG> --docker-username=<U> --docker-password=<P>",
             "kubectl patch serviceaccount default -p '{\"imagePullSecrets\": [{\"name\": \"regcred\"}]}'",
             "kubectl get secret regcred -o jsonpath='{.data.\\.dockerconfigjson}' | base64 -d"],
    ).with_platform("kubernetes").with_keywords(vec!["image","pull","imagepullbackoff","registry","secret","docker","containerd","mirror"]),

    Document::internal("k8s-oomkilled",
        "OOMKilled — Out Of Memory Container Termination",
        "OOMKilled (exit code 137) means Linux OOM Killer terminated the container. \
         Root cause: container exceeded its memory limit OR node ran out of memory. \
         Fix: (1) Increase memory limit in pod spec; \
         (2) Add memory profiling to find leak (heap dump, pprof, async-profiler); \
         (3) Set proper JAVA_OPTS -Xmx for JVM apps; \
         (4) Use VPA (Vertical Pod Autoscaler) to auto-right-size. \
         Monitoring: alert on container_oom_events_total > 0 in Prometheus.",
        vec!["kubectl describe pod <POD> | grep -i 'oom\\|memory\\|limit'",
             "kubectl top pod <POD> --containers",
             "kubectl get events -A --field-selector reason=OOMKilling",
             "kubectl patch deploy <D> -p '{\"spec\":{\"template\":{\"spec\":{\"containers\":[{\"name\":\"<C>\",\"resources\":{\"limits\":{\"memory\":\"512Mi\"}}}]}}}}'"],
    ).with_platform("kubernetes").with_keywords(vec!["oom","memory","killed","137","limit","jvm","heap","vpa"]),


    Document::internal("etcd-high-latency",
        "ETCD High Latency and Leader Election",
        "ETCD performance degrades when disk p99 commit latency exceeds 10 ms or inter-node network latency is high. \
         Symptoms: API server timeouts, watch delays, leader elections, control plane unresponsive. \
         Causes: ETCD on HDD (must be SSD/NVMe), I/O contention, excessive object count, large events. \
         Fixes: (1) Move ETCD data directory to fast SSD (dedicated disk); \
         (2) Run etcdctl defrag to reclaim space after deletions; \
         (3) Compact history: etcdctl compact $(etcdctl endpoint status --write-out=json | jq '.[0].Status.header.revision'); \
         (4) Delete large resources (Events are biggest offender); \
         (5) Check network: etcd members need <10ms RTT. \
         On OpenShift use the etcd cluster operator status.",
        vec!["etcdctl endpoint health --cluster -w table",
             "etcdctl endpoint status --cluster -w table",
             "etcdctl defrag --cluster --command-timeout=60s",
             "oc get etcd -o yaml", "oc get co etcd",
             "ETCDCTL_API=3 etcdctl --endpoints=... --cacert=... --cert=... --key=... endpoint status -w json | jq"],
    ).with_platform("kubernetes").with_keywords(vec!["etcd","latency","leader","election","disk","defrag","compact","ssd","p99"]),

    Document::internal("etcd-backup-restore",
        "ETCD Backup and Restore",
        "ETCD is the single source of truth for Kubernetes cluster state. \
         Backup: use etcdctl snapshot save to create a snapshot. On OpenShift, use the automated backup script. \
         Restore: stop all API servers, restore snapshot, restart components. \
         Best practice: backup before every cluster upgrade, store snapshots off-cluster (S3, NFS). \
         For OpenShift: /usr/local/bin/cluster-backup.sh /home/core/backups/.",
        vec!["ETCDCTL_API=3 etcdctl snapshot save /backup/etcd-$(date +%Y%m%d).db --endpoints=... --cacert=... --cert=... --key=...",
             "ETCDCTL_API=3 etcdctl snapshot status /backup/etcd.db -w table",
             "/usr/local/bin/cluster-backup.sh /home/core/backups/  # OpenShift",
             "ETCDCTL_API=3 etcdctl snapshot restore /backup/etcd.db --data-dir=/var/lib/etcd-restore"],
    ).with_platform("kubernetes").with_keywords(vec!["etcd","backup","restore","snapshot","disaster","recovery","openshift"]),


    Document::internal("ocp-degraded-operator",
        "OpenShift Degraded ClusterOperator",
        "ClusterOperator Degraded=True indicates a core OCP platform component has failed. \
         Critical operators: authentication, console, dns, etcd, ingress, kube-apiserver, \
         kube-controller-manager, network, node-tuning, openshift-apiserver. \
         Diagnosis: check operator conditions, collect must-gather, inspect operator pod logs, \
         verify pending CSRs (common cause), check node readiness. \
         Pending CSRs block node certificate rotation — approve them promptly.",
        vec!["oc get co", "oc describe co <OPERATOR>",
             "oc get csr | grep Pending",
             "oc adm certificate approve $(oc get csr -o name | head -10)",
             "oc adm must-gather --dest-dir=/tmp/must-gather",
             "oc logs -n openshift-<OP> -l app=<OP> --tail=100"],
    ).with_platform("openshift").with_keywords(vec!["operator","degraded","clusteroperator","openshift","csr","certificate","must-gather"]),

    Document::internal("ocp-certificate-expiry",
        "OpenShift Certificate Rotation and Expiry",
        "OCP auto-rotates most certs but manual action is needed when: \
         kube-apiserver/etcd certs expire before auto-rotation triggers, \
         the cluster was offline >24h causing cert drift, or after a major upgrade. \
         Check expiry dates with openssl. Force rotation by deleting the operator-managed secret \
         (operator will regenerate). For kubelet certs, approve pending CSRs.",
        vec!["oc get secret -n openshift-kube-apiserver-operator kube-apiserver-to-kubelet-signer -o jsonpath='{.metadata.annotations}'",
             "openssl s_client -connect api.<CLUSTER>:6443 2>/dev/null | openssl x509 -noout -dates",
             "oc get csr | grep Pending",
             "oc adm certificate approve <CSR>",
             "oc patch secret/<SECRET> -n <NS> --type=json -p '[{\"op\":\"remove\",\"path\":\"/data\"}]'"],
    ).with_platform("openshift").with_keywords(vec!["certificate","expiry","rotation","tls","x509","csr","openshift","apiserver"]),

    Document::internal("ocp-scc",
        "OpenShift Security Context Constraints (SCC)",
        "SCCs control what a pod can do on the host. If a pod fails to start with \
         'unable to validate against any security context constraint', the serviceaccount \
         lacks the required SCC. \
         Common SCCs: restricted (default), anyuid (allows any UID), privileged, hostnetwork. \
         Fix: grant the SCC to the serviceaccount with oc adm policy. \
         In OCP 4.11+ use Pod Security Admission labels alongside SCCs.",
        vec!["oc adm policy add-scc-to-user anyuid -z <SERVICEACCOUNT> -n <NS>",
             "oc get scc", "oc describe scc restricted",
             "oc get pod <POD> -o yaml | grep -i 'scc\\|security'",
             "oc auth can-i use scc/anyuid --as=system:serviceaccount:<NS>:<SA>"],
    ).with_platform("openshift").with_keywords(vec!["scc","security","context","constraint","anyuid","privileged","openshift","pod","permission"]),

    Document::internal("ocp-routes-ingress",
        "OpenShift Routes and Ingress Troubleshooting",
        "Routes expose services externally via the HAProxy-based Ingress Controller. \
         Common issues: route not admitted (check oc describe route for events), \
         TLS passthrough misconfigured, ingress controller not running (oc get pods -n openshift-ingress), \
         wildcard DNS not pointing to ingress IP. \
         For custom ingress controllers: check IngressController CRD, node selector, replica count.",
        vec!["oc get route -n <NS>", "oc describe route <ROUTE>",
             "oc get pods -n openshift-ingress",
             "oc get ingresscontroller -n openshift-ingress-operator",
             "oc describe ingresscontroller default -n openshift-ingress-operator",
             "oc get svc -n openshift-ingress router-default -o jsonpath='{.status.loadBalancer}'"],
    ).with_platform("openshift").with_keywords(vec!["route","ingress","haproxy","tls","dns","ingress-controller","openshift","expose"]),


    Document::internal("k8s-pvc-pending",
        "PersistentVolumeClaim Stuck Pending",
        "PVC stays Pending when: (1) No StorageClass matches the request — check accessModes and storageClassName; \
         (2) StorageClass provisioner pod is down or failing; \
         (3) Underlying storage (Ceph, NFS, vSAN) is full or degraded; \
         (4) WaitForFirstConsumer binding mode — PVC binds only when pod is scheduled (by design). \
         Check provisioner pod logs in the storage namespace.",
        vec!["kubectl get pvc -A", "kubectl describe pvc <PVC> -n <NS>",
             "kubectl get storageclass", "kubectl get pods -n rook-ceph",
             "kubectl logs -n rook-ceph <PROVISIONER_POD> --tail=50"],
    ).with_platform("kubernetes").with_keywords(vec!["pvc","persistent","volume","storage","pending","storageclass","ceph","provisioner","nfs"]),

    Document::internal("ceph-degraded",
        "Ceph Storage Degraded or Unhealthy",
        "Ceph cluster health WARN or ERROR degrades K8s storage operations. \
         HEALTH_WARN: check for undersized PGs, clock skew, or near-full OSDs. \
         HEALTH_ERR: OSD down, mon quorum lost, or MDSs failing. \
         Common fix: check failing OSDs, review OSD weight, reweight if needed, \
         increase PG count if undersized, fix time sync (NTP/chrony). \
         On Rook-Ceph: use ceph toolbox pod for diagnostics.",
        vec!["kubectl exec -it -n rook-ceph $(kubectl get pod -n rook-ceph -l app=rook-ceph-tools -o name) -- ceph status",
             "kubectl exec -it -n rook-ceph <TOOLS_POD> -- ceph health detail",
             "kubectl exec -it -n rook-ceph <TOOLS_POD> -- ceph osd tree",
             "kubectl exec -it -n rook-ceph <TOOLS_POD> -- ceph df",
             "kubectl get -n rook-ceph cephcluster"],
    ).with_platform("kubernetes").with_keywords(vec!["ceph","rook","osd","pg","storage","degraded","health","block","rbd","mds"]),

    Document::internal("node-disk-pressure",
        "Node Disk Pressure and Pod Eviction",
        "DiskPressure taint causes pod eviction when available disk < 10% (configurable). \
         Top disk consumers: container images, container logs, emptyDir/ephemeral volumes, coredumps. \
         Fix: prune unused images, configure log rotation, clean /tmp and /var/log, \
         set ephemeral-storage limits on pods. \
         Prevent: set eviction-hard and eviction-soft thresholds in kubelet config.",
        vec!["df -h", "du -sh /var/lib/containers/* /var/lib/kubelet/* /var/log/*",
             "crictl rmi --prune",
             "journalctl --vacuum-size=500M --vacuum-time=7d",
             "kubectl get pod -A -o wide | grep <NODE>",
             "kubectl drain <NODE> --ignore-daemonsets --delete-emptydir-data"],
    ).with_platform("kubernetes").with_keywords(vec!["disk","pressure","eviction","storage","inode","image","log","ephemeral"]),


    Document::internal("k8s-service-unreachable",
        "Kubernetes Service Not Reachable / Pod-to-Pod Connectivity",
        "Service endpoints not reachable: (1) Selector mismatch — labels on pods don't match service selector; \
         (2) Endpoints not populated — check `kubectl get endpoints <SVC>`; \
         (3) CNI plugin failure — Calico/Cilium/OVN pod is down or CrashLooping; \
         (4) NetworkPolicy blocking traffic — explicit deny or missing allow rule; \
         (5) kube-proxy not running or iptables rules corrupted. \
         Debug: use kubectl exec into a pod and curl the ClusterIP directly.",
        vec!["kubectl get endpoints <SVC> -n <NS>",
             "kubectl describe svc <SVC> -n <NS>",
             "kubectl get pods -n kube-system | grep -E 'calico|cilium|ovn|flannel|kube-proxy'",
             "kubectl exec -it <POD> -- curl -v http://<SVC>.<NS>.svc.cluster.local",
             "kubectl get networkpolicy -n <NS>",
             "iptables -t nat -L KUBE-SERVICES -n | grep <CLUSTER_IP>"],
    ).with_platform("kubernetes").with_keywords(vec!["service","endpoint","network","cni","networkpolicy","calico","cilium","connectivity","dns","kube-proxy"]),

    Document::internal("k8s-dns-failure",
        "CoreDNS Failure / DNS Resolution Issues",
        "DNS resolution fails in pods: (1) CoreDNS pods not running or CrashLooping; \
         (2) CoreDNS config (Corefile) misconfigured; \
         (3) Upstream DNS unreachable from cluster (firewall/proxy); \
         (4) ndots:5 causing excessive upstream queries — tune resolv.conf dnsConfig. \
         Debug: exec into pod, run nslookup/dig against CoreDNS ClusterIP (default 10.96.0.10).",
        vec!["kubectl get pods -n kube-system -l k8s-app=kube-dns",
             "kubectl logs -n kube-system -l k8s-app=kube-dns --tail=50",
             "kubectl exec -it <POD> -- nslookup kubernetes.default.svc.cluster.local",
             "kubectl exec -it <POD> -- cat /etc/resolv.conf",
             "kubectl describe configmap coredns -n kube-system"],
    ).with_platform("kubernetes").with_keywords(vec!["dns","coredns","nslookup","resolv","service","discovery","ndots","upstream"]),

    Document::internal("calico-bgp-issues",
        "Calico BGP Session Issues",
        "Calico uses BGP to distribute pod CIDR routes. If BGP sessions fail, \
         pods cannot communicate across nodes. Causes: MTU mismatch, AS number conflict, \
         firewall blocking port 179, BIRD crash. \
         Check calicoctl node status, verify BGP peers are established, \
         ensure MTU is consistent (use IP-in-IP or VXLAN if BGP not feasible).",
        vec!["calicoctl node status",
             "kubectl exec -n calico-system -it <CALICO_NODE> -- birdcl show protocols",
             "kubectl logs -n calico-system ds/calico-node -c calico-node | grep -i bgp",
             "calicoctl get bgppeers",
             "calicoctl get ippool -o yaml"],
    ).with_platform("kubernetes").with_keywords(vec!["calico","bgp","network","mtu","bird","route","peer","overlay","vxlan"]),


    Document::internal("k8s-rbac",
        "Kubernetes RBAC — Role, ClusterRole, Bindings",
        "RBAC errors: 'User cannot ... in namespace ...' — the identity lacks the required verb on the resource. \
         Fix: create Role (namespace-scoped) or ClusterRole (cluster-wide) with needed rules, \
         then bind via RoleBinding or ClusterRoleBinding. \
         Principle of least privilege: grant only needed verbs (get,list,watch vs create,update,delete,patch). \
         Audit: `kubectl auth can-i` for any user, `kubectl auth reconcile` to apply from file.",
        vec!["kubectl auth can-i <VERB> <RESOURCE> --as=<USER> -n <NS>",
             "kubectl create role <ROLE> --verb=get,list,watch --resource=pods -n <NS>",
             "kubectl create rolebinding <RB> --role=<ROLE> --serviceaccount=<NS>:<SA> -n <NS>",
             "kubectl get rolebinding,clusterrolebinding -A | grep <USER_OR_SA>",
             "kubectl describe clusterrolebinding cluster-admin"],
    ).with_platform("kubernetes").with_keywords(vec!["rbac","role","clusterrole","rolebinding","permission","access","unauthorized","403","serviceaccount"]),

    Document::internal("k8s-network-policy",
        "Kubernetes NetworkPolicy — Traffic Isolation",
        "NetworkPolicy restricts pod-to-pod and pod-to-external traffic. \
         Default: allow all (no policies). Once any policy selects a pod, all unlisted traffic is denied. \
         Common mistake: policy denies egress to CoreDNS (port 53) breaking DNS. \
         Best practice: default-deny-all + explicit allow policies. \
         Calico, Cilium, and OVN support NetworkPolicy; Flannel does NOT.",
        vec!["kubectl get networkpolicy -n <NS>",
             "kubectl describe networkpolicy <NP> -n <NS>",
             "kubectl exec -it <POD> -- nc -zv <TARGET_IP> <PORT>",
             "# Default deny-all ingress:", "kubectl apply -f - <<EOF\napiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: default-deny-all\nspec:\n  podSelector: {}\n  policyTypes: [Ingress,Egress]\nEOF"],
    ).with_platform("kubernetes").with_keywords(vec!["networkpolicy","network","ingress","egress","policy","isolate","deny","allow","traffic"]),

    Document::internal("k8s-pod-security",
        "Kubernetes Pod Security Standards and Admission",
        "Pod Security Admission (PSA) replaced PodSecurityPolicy in k8s 1.25+. \
         Levels: restricted (most secure), baseline (balanced), privileged (no restrictions). \
         Set via namespace labels. Common issues: privileged containers rejected in restricted namespace, \
         hostPath volumes not allowed, runAsRoot blocked. \
         Migration path from PSP: use psp-migration tool, then apply PSA labels.",
        vec!["kubectl label ns <NS> pod-security.kubernetes.io/enforce=restricted",
             "kubectl label ns <NS> pod-security.kubernetes.io/warn=restricted",
             "kubectl get ns -o jsonpath='{range .items[*]}{.metadata.name}: {.metadata.labels}{\"\\n\"}{end}'",
             "kubectl get podsecuritypolicy  # deprecated in 1.25"],
    ).with_platform("kubernetes").with_keywords(vec!["pod","security","psp","psa","admission","restricted","baseline","privileged","namespace"]),

    Document::internal("k8s-secrets-management",
        "Kubernetes Secrets and Vault Integration",
        "K8s Secrets are base64-encoded (NOT encrypted at rest by default). \
         Best practices: enable etcd encryption at rest, use external-secrets-operator with HashiCorp Vault \
         or a Kubernetes-native secret backend. Never commit secrets to git. \
         Rotate secrets regularly. For sealed-secrets (Bitnami): encrypt in git, decrypt in cluster.",
        vec!["kubectl get secret <S> -o jsonpath='{.data.<KEY>}' | base64 -d",
             "kubectl create secret generic <S> --from-literal=key=value --from-file=./file.conf",
             "kubectl seal --cert mycert.pem < secret.yaml > sealedsecret.yaml  # sealed-secrets",
             "vault kv put secret/myapp db_password=xxx",
             "kubectl annotate secret <S> reflector.v1.k8s.emberstack.com/reflection-allowed=true"],
    ).with_platform("kubernetes").with_keywords(vec!["secret","vault","encryption","kms","sealed","external-secrets","rotation","credentials"]),


    Document::internal("k8s-hpa",
        "HorizontalPodAutoscaler Not Scaling",
        "HPA does not scale: (1) metrics-server not running — required for CPU/memory based HPA; \
         (2) No resource requests set on pods — HPA cannot calculate utilization ratio; \
         (3) Metrics API not available — `kubectl top pods` fails; \
         (4) Min/max replicas not allowing scale; \
         (5) Custom/external metrics: verify KEDA or Prometheus adapter is running. \
         Check HPA status with `kubectl describe hpa`.",
        vec!["kubectl describe hpa <HPA> -n <NS>",
             "kubectl get apiservice v1beta1.metrics.k8s.io",
             "kubectl top pods -n <NS>",
             "kubectl get pods -n kube-system | grep metrics-server",
             "kubectl get hpa -A"],
    ).with_platform("kubernetes").with_keywords(vec!["hpa","autoscale","scale","metrics","cpu","memory","keda","replicas","horizontal"]),

    Document::internal("k8s-vpa",
        "VerticalPodAutoscaler — Right-Sizing Resources",
        "VPA automatically adjusts pod CPU/memory requests based on actual usage. \
         Modes: Off (recommendation only), Initial (set at pod creation), Auto (evict and restart). \
         VPA conflicts with HPA on the same metric — use VPA for memory, HPA for CPU. \
         Install VPA from kubernetes/autoscaler repo. Check recommendations in VPA object.",
        vec!["kubectl get vpa -n <NS>",
             "kubectl describe vpa <VPA> -n <NS>",
             "kubectl get vpa <VPA> -n <NS> -o jsonpath='{.status.recommendation}'"],
    ).with_platform("kubernetes").with_keywords(vec!["vpa","vertical","autoscale","resource","right-size","request","recommendation"]),


    Document::internal("prometheus-alerts",
        "Prometheus AlertManager — Firing Alerts Investigation",
        "Investigating Prometheus alerts: check alert labels to identify cluster/namespace/pod, \
         review PromQL expression to understand what threshold was crossed, \
         correlate with Grafana dashboards, silence if known maintenance. \
         Critical alerts: KubePodCrashLooping, NodeNotReady, KubeContainerWaiting, \
         TargetDown, WatchdogAbsent. \
         On OpenShift: access Prometheus via oc port-forward svc/prometheus-k8s 9090:9090 -n openshift-monitoring.",
        vec!["kubectl port-forward -n monitoring svc/prometheus-k8s 9090:9090",
             "kubectl get prometheusrule -A",
             "kubectl get alertmanagerconfig -A",
             "kubectl exec -n monitoring prometheus-k8s-0 -- promtool query instant http://localhost:9090 '<EXPR>'",
             "oc port-forward svc/prometheus-k8s 9090:9090 -n openshift-monitoring"],
    ).with_platform("kubernetes").with_keywords(vec!["prometheus","alert","alertmanager","promql","monitoring","grafana","metric","watchdog"]),

    Document::internal("grafana-dashboard",
        "Grafana Datasource and Dashboard Issues",
        "Grafana shows 'No data' or 'Data source error': (1) Prometheus URL wrong or auth missing; \
         (2) Time range too narrow — check Grafana clock vs Prometheus scrape interval; \
         (3) Label mismatch — metric names changed between Prometheus versions; \
         (4) Loki not configured for logs. \
         Import standard dashboards: kubernetes/kubernetes (ID 315), node-exporter (ID 1860).",
        vec!["kubectl get svc -n monitoring", "kubectl port-forward -n monitoring svc/grafana 3000:3000",
             "kubectl get secret -n monitoring grafana-admin-credentials -o jsonpath='{.data.GF_SECURITY_ADMIN_PASSWORD}' | base64 -d",
             "kubectl logs -n monitoring deploy/grafana --tail=50"],
    ).with_platform("kubernetes").with_keywords(vec!["grafana","dashboard","datasource","prometheus","loki","metrics","visualization","panel"]),

    Document::internal("k8s-log-aggregation",
        "Log Aggregation — Loki, Fluentd, FluentBit",
        "Centralized logging pipeline: Fluentbit/Fluentd collects logs from nodes, \
         ships to Loki (or Elasticsearch). Common issues: Fluentbit DaemonSet pods crashing \
         (check resource limits), Loki ingestion rate limit exceeded, \
         missing logs due to container log rotation before scrape. \
         On OpenShift: Cluster Logging Operator deploys complete EFK or LokiStack.",
        vec!["kubectl get pods -n logging -l app.kubernetes.io/name=fluent-bit",
             "kubectl logs -n logging ds/fluent-bit --tail=50",
             "kubectl get clusterlogging -n openshift-logging  # OpenShift",
             "kubectl get lokistack -A"],
    ).with_platform("kubernetes").with_keywords(vec!["log","loki","fluentd","fluentbit","elk","elasticsearch","kibana","logging","audit"]),


    Document::internal("k8s-slow-api",
        "Kubernetes API Server Slow or Unresponsive",
        "API server latency: (1) ETCD degraded — see etcd-high-latency; \
         (2) Too many watchers — excessive `kubectl get -w` or operator loops; \
         (3) Audit logging to slow disk; \
         (4) API server resource exhaustion — check CPU/memory on master nodes; \
         (5) Too many objects — large Secrets, Events namespace not cleaned. \
         Metrics: apiserver_request_duration_seconds in Prometheus.",
        vec!["kubectl get --raw /metrics | grep apiserver_request_duration",
             "kubectl get events -A --sort-by=lastTimestamp | tail -20",
             "kubectl top nodes",
             "oc adm top node  # OpenShift",
             "kubectl delete events -n kube-system --field-selector reason!=NodeNotSchedulable"],
    ).with_platform("kubernetes").with_keywords(vec!["api","apiserver","slow","latency","performance","watch","etcd","master"]),

    Document::internal("jvm-memory-tuning",
        "JVM Memory Tuning in Kubernetes",
        "JVM does not respect container memory limits by default (pre-JDK 11). \
         Fix: use JDK 11+ (container-aware) or set -XX:MaxRAMPercentage=75.0. \
         G1GC is default from JDK 9. For low-latency: ZGC (JDK 15+). \
         Heap dump: -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/tmp/heap.hprof. \
         Thread dump: kill -3 <PID> or jstack <PID>. \
         Metrics: expose JMX via Prometheus JMX exporter.",
        vec!["kubectl exec -it <POD> -- jcmd 1 VM.flags",
             "kubectl exec -it <POD> -- jstat -gc 1 5000",
             "kubectl exec -it <POD> -- jmap -heap 1",
             "JAVA_OPTS='-XX:MaxRAMPercentage=75.0 -XX:+UseG1GC -XX:+PrintGCDetails'"],
    ).with_platform("kubernetes").with_keywords(vec!["jvm","java","heap","memory","gc","g1gc","zgc","oom","metaspace","thread"]),


    Document::internal("argocd-sync-failed",
        "ArgoCD Application Sync Failed",
        "ArgoCD sync failure: (1) Resource health check failing — app degraded/progressing too long; \
         (2) Hook failure — pre/post-sync Job failed; \
         (3) RBAC — ArgoCD service account lacks permission to create resource; \
         (4) Invalid YAML/Helm template — check app diff; \
         (5) Target cluster unreachable. \
         Check application status, sync operation details, and resource events.",
        vec!["argocd app get <APP>",
             "argocd app sync <APP> --retry-limit 3",
             "argocd app history <APP>",
             "kubectl get application <APP> -n argocd -o yaml",
             "kubectl logs -n argocd deploy/argocd-application-controller --tail=100"],
    ).with_platform("kubernetes").with_keywords(vec!["argocd","gitops","sync","application","helm","kustomize","webhook","hook","cd"]),

    Document::internal("tekton-pipeline-failure",
        "Tekton Pipeline Run Failures",
        "Tekton PipelineRun failure: check TaskRun logs, verify PipelineResources/Params, \
         ServiceAccount permissions for registry push/pull, workspace PVC availability. \
         Common: git-clone task fails (wrong branch/credentials), \
         kaniko build fails (insufficient resources), \
         deploy task fails (no push access to cluster).",
        vec!["kubectl get pipelinerun -n <NS>",
             "kubectl describe pipelinerun <PR> -n <NS>",
             "tkn pipelinerun logs <PR> -n <NS> -f",
             "tkn taskrun logs <TR> -n <NS> -f",
             "kubectl get taskrun -n <NS>"],
    ).with_platform("kubernetes").with_keywords(vec!["tekton","pipeline","pipelinerun","taskrun","ci","cd","git","kaniko","build"]),


    Document::internal("rhacm-managed-cluster",
        "Red Hat Advanced Cluster Management — Managed Cluster Issues",
        "ACM managed cluster shows Unknown/Unavailable: (1) klusterlet agent pods failing; \
         (2) Network connectivity from hub to spoke (port 443, 8443); \
         (3) Spoke certificate rotation needed; \
         (4) Hub APIserver overloaded. \
         On spoke: check open-cluster-management-agent namespace pods.",
        vec!["oc get managedcluster  # on hub",
             "oc describe managedcluster <CLUSTER>",
             "kubectl get pods -n open-cluster-management-agent  # on spoke",
             "kubectl logs -n open-cluster-management-agent klusterlet-agent-<POD>",
             "oc get manifestwork -n <CLUSTER>"],
    ).with_platform("openshift").with_keywords(vec!["acm","rhacm","managed","cluster","klusterlet","hub","spoke","multicluster","federation"]),


    Document::internal("velero-backup",
        "Velero Backup and Restore",
        "Velero backs up K8s resources and PV data to object storage (S3, MinIO, GCS). \
         Backup includes: namespaced resources, cluster-scoped resources (optional), PV snapshots. \
         Restore: velero restore create --from-backup <BACKUP>. \
         Check backup status, storage credentials, restic/kopia daemonset for PV backup.",
        vec!["velero backup create <BACKUP> --include-namespaces <NS>",
             "velero backup get", "velero backup describe <BACKUP> --details",
             "velero restore create --from-backup <BACKUP>",
             "kubectl get backupstoragelocations -n velero",
             "kubectl logs -n velero deploy/velero --tail=100"],
    ).with_platform("kubernetes").with_keywords(vec!["velero","backup","restore","disaster","recovery","s3","minio","pv","snapshot"]),


    Document::internal("k8s-resource-quota",
        "Kubernetes ResourceQuota Exceeded",
        "ResourceQuota limits CPU/memory/object counts in a namespace. \
         When exceeded, new pod/service creation is rejected. \
         Fix: increase quota (requires cluster-admin), or clean up unused resources. \
         LimitRange sets default requests/limits for containers without explicit values — \
         prevents unbounded resource consumption.",
        vec!["kubectl describe resourcequota -n <NS>",
             "kubectl get resourcequota -n <NS> -o yaml",
             "kubectl get limitrange -n <NS>",
             "kubectl delete pods --field-selector=status.phase=Failed -n <NS>",
             "kubectl top pods -n <NS> --sort-by=cpu"],
    ).with_platform("kubernetes").with_keywords(vec!["quota","resourcequota","limit","limitrange","namespace","exceeded","cpu","memory","count"]),

    Document::internal("k8s-pdb",
        "PodDisruptionBudget — Preventing Disruptive Drains",
        "PDB ensures minimum available replicas during voluntary disruptions (drain, rolling update). \
         If drain blocks: a PDB is preventing eviction. \
         Fix temporarily with --disable-eviction flag on drain (last resort). \
         Best practice: set maxUnavailable: 1 or minAvailable: 60% for stateless apps. \
         Stateful apps: set minAvailable: n-1 where n = replica count.",
        vec!["kubectl get pdb -n <NS>",
             "kubectl describe pdb <PDB> -n <NS>",
             "kubectl drain <NODE> --ignore-daemonsets --delete-emptydir-data --force  # unsafe",
             "kubectl drain <NODE> --disable-eviction  # bypasses PDB, use only in emergency"],
    ).with_platform("kubernetes").with_keywords(vec!["pdb","disruption","budget","drain","eviction","rolling","update","minAvailable"]),


    Document::internal("k8s-upgrade",
        "Kubernetes Cluster Upgrade Procedure",
        "Upgrade path: control plane first, then workers. Never skip minor versions. \
         Pre-upgrade: backup ETCD, review deprecation API migrations, check PDB/HPA, \
         verify add-ons compatibility (CNI, CSI, CoreDNS versions). \
         kubeadm upgrade plan → kubeadm upgrade apply → drain workers → upgrade kubelet/kubectl. \
         On managed K8s (EKS/GKE/AKS): use cloud console or CLI upgrade commands.",
        vec!["kubeadm upgrade plan",
             "kubeadm upgrade apply v1.<X>.<Y>",
             "kubectl drain <NODE> --ignore-daemonsets --delete-emptydir-data",
             "apt-mark unhold kubeadm && apt-get install -y kubeadm=1.<X>.<Y>-00",
             "systemctl daemon-reload && systemctl restart kubelet",
             "kubectl uncordon <NODE>"],
    ).with_platform("kubernetes").with_keywords(vec!["upgrade","kubeadm","version","migration","api","deprecation","rolling","control-plane"]),

    Document::internal("ocp-upgrade",
        "OpenShift Cluster Upgrade",
        "OCP upgrades are managed by the Cluster Version Operator (CVO). \
         Upgrade channels: stable (recommended), fast, candidate, eus (LTS). \
         Pre-upgrade: oc adm upgrade --to=<VERSION> (check upgrade graph first). \
         Monitor: oc get clusterversion and oc get co. \
         Common blockers: degraded operators, pending CSRs, ETCD latency, \
         insufficient resources, restricted Kubernetes API usage in operators.",
        vec!["oc get clusterversion",
             "oc adm upgrade",
             "oc adm upgrade --to-latest --allow-not-recommended  # careful",
             "oc get co | grep -v '.True.*False.*False'",
             "oc get csr | grep Pending",
             "watch oc get clusterversion"],
    ).with_platform("openshift").with_keywords(vec!["upgrade","openshift","cvo","channel","operator","clusterversion","eus","stable"]),


    Document::internal("cve-container-escape",
        "Container Escape CVEs and Mitigation",
        "Critical container escape vulnerabilities: CVE-2022-0492 (cgroup v1 bypass), \
         CVE-2019-5736 (runc overwrite), CVE-2021-30465 (symlink attack). \
         Mitigations: update container runtime (containerd/runc), use seccomp profiles, \
         run as non-root, use read-only root filesystem, disable privileged containers, \
         enable Seccomp RuntimeDefault or custom profile.",
        vec!["kubectl get pods -A -o json | jq '.items[] | select(.spec.containers[].securityContext.privileged==true) | .metadata.name'",
             "crictl version",
             "containerd --version",
             "kubectl apply -f seccomp-profile.yaml",
             "kubectl get pod <POD> -o json | jq '.spec.securityContext'"],
    ).with_platform("kubernetes").with_keywords(vec!["cve","security","escape","container","privileged","seccomp","runc","containerd","vulnerability"]),

    Document::internal("log4shell-k8s",
        "Log4Shell (CVE-2021-44228) in Kubernetes Workloads",
        "Log4Shell affects Java apps using Log4j 2.x. In Kubernetes: identify affected pods \
         by scanning image SBOMs or using Trivy/Grype. Mitigate: \
         (1) Upgrade Log4j to 2.17.1+; (2) Set LOG4J_FORMAT_MSG_NO_LOOKUPS=true; \
         (3) Block JNDI outbound traffic via NetworkPolicy; \
         (4) Use Falco to detect exploit attempts.",
        vec!["trivy image <IMAGE>:latest | grep -i log4j",
             "grype <IMAGE> | grep log4j",
             "kubectl set env deploy/<APP> LOG4J_FORMAT_MSG_NO_LOOKUPS=true",
             "kubectl get pods -A -o json | jq '.items[].spec.containers[].image' | sort -u"],
    ).with_platform("kubernetes").with_keywords(vec!["log4shell","log4j","cve","java","jndi","vulnerability","trivy","grype","sbom"]),


    Document::internal("eks-node-group",
        "EKS Node Group Issues",
        "EKS managed node group: nodes failing to join — check worker node role policy bindings, \
         registry pull access, and CNI policy attachment. \
         VPC CNI failures: IP exhaustion in subnet or incorrect prefix delegation settings. \
         Node drain on spot interruption: enable node termination handler. \
         Upgrade node group: create new node group, drain old, delete old.",
        vec!["eksctl get nodegroup --cluster <C>",
             "kubectl get nodes -L eks.amazonaws.com/nodegroup",
             "kubectl logs -n kube-system -l k8s-app=<CNI_DAEMONSET> --tail=50",
             "kubectl describe node <NODE>",
             "kubectl get events -A --field-selector involvedObject.kind=Node --sort-by=.lastTimestamp"],
    ).with_platform("kubernetes").with_keywords(vec!["eks","node","group","iam","vpc","cni","spot","fargate","managed"]),


    Document::internal("cert-manager",
        "cert-manager Certificate Issuance Issues",
        "cert-manager automates TLS certificate lifecycle. Certificate not issued: \
         (1) Issuer/ClusterIssuer not ready — check ACME/DNS solver pods; \
         (2) DNS-01 challenge failing — verify Route53/Cloudflare credentials; \
         (3) HTTP-01 challenge failing — ingress not routing .well-known/acme-challenge; \
         (4) Rate limit hit on Let's Encrypt production. \
         Use staging ACME for testing to avoid rate limits.",
        vec!["kubectl get certificate,certificaterequest,order,challenge -n <NS>",
             "kubectl describe certificate <CERT> -n <NS>",
             "kubectl logs -n cert-manager deploy/cert-manager --tail=100",
             "kubectl describe challenge -n <NS>",
             "cmctl status certificate <CERT> -n <NS>"],
    ).with_platform("kubernetes").with_keywords(vec!["cert-manager","certificate","tls","acme","letsencrypt","dns","http","issuer","renewal","expiry"]),


    Document::internal("nginx-ingress",
        "NGINX Ingress Controller Troubleshooting",
        "NGINX ingress 502/503/504: backend pods not ready (check readiness probe), \
         upstream timeout (increase proxy-read-timeout), \
         too many connections (worker_connections limit). \
         Ingress not applied: check ingress class annotation, controller pod running. \
         TLS termination: verify secret exists in same namespace as ingress. \
         Reload issues: invalid configuration snippet — check nginx-ingress controller logs.",
        vec!["kubectl logs -n ingress-nginx deploy/ingress-nginx-controller --tail=100",
             "kubectl exec -n ingress-nginx <POD> -- nginx -T | grep -A5 <HOST>",
             "kubectl get ingress -A",
             "kubectl describe ingress <ING> -n <NS>",
             "kubectl get svc -n ingress-nginx ingress-nginx-controller"],
    ).with_platform("kubernetes").with_keywords(vec!["ingress","nginx","502","503","504","timeout","proxy","tls","loadbalancer","annotation"]),


    Document::internal("k8s-statefulset",
        "StatefulSet Pod Failing to Start",
        "StatefulSet guarantees ordered, sticky pod identities and persistent storage. \
         If pod-N fails: pod-N+1 will NOT start (ordered rollout). \
         Common issues: PVC not found or full, init container failing, \
         pod anti-affinity preventing scheduling, readiness probe failing on startup. \
         Scale down to 0 and back up to reset if stuck. For databases: check data directory permissions.",
        vec!["kubectl get statefulset -n <NS>",
             "kubectl describe statefulset <SS> -n <NS>",
             "kubectl get pods -n <NS> -l app=<APP>",
             "kubectl delete pod <SS>-0 -n <NS>  # force restart (data preserved via PVC)",
             "kubectl scale statefulset <SS> --replicas=0 -n <NS>"],
    ).with_platform("kubernetes").with_keywords(vec!["statefulset","database","postgres","mysql","redis","mongodb","ordered","pvc","identity","sticky"]),


    Document::internal("ocp-build-failure",
        "OpenShift Build and ImageStream Failures",
        "OCP BuildConfig failures: Source strategy (S2I) — check buildah/assemble logs; \
         Docker strategy — Dockerfile build errors; \
         ImageStream not updated — check registry credentials, imagePullPolicy. \
         Trigger not firing: webhook secret mismatch, Git server unreachable. \
         Import image manually: oc import-image or oc tag.",
        vec!["oc get builds -n <NS>", "oc logs build/<BUILD>",
             "oc describe build/<BUILD>",
             "oc start-build <BC> --follow",
             "oc import-image <IS>:<TAG> --from=<REGISTRY>/<IMAGE>:<TAG> --confirm",
             "oc tag <SOURCE_IMAGE> <NS>/<IS>:<TAG>"],
    ).with_platform("openshift").with_keywords(vec!["build","buildconfig","s2i","imagestream","openshift","source2image","webhook","docker","pipeline"]),


    Document::internal("k8s-namespace-isolation",
        "Kubernetes Multi-Tenancy and Namespace Isolation",
        "Namespace isolation requires: (1) RBAC — users bound to roles within namespaces only; \
         (2) NetworkPolicy — deny cross-namespace traffic by default; \
         (3) ResourceQuota + LimitRange — prevent noisy neighbors; \
         (4) Pod Security Admission — enforce security standards per namespace. \
         Hierarchical namespaces (HNC): parent-child namespace policies with Kubernetes SIG-multitenancy.",
        vec!["kubectl create ns <NS>",
             "kubectl label ns <NS> environment=production",
             "kubectl apply -f network-policy-deny-all.yaml -n <NS>",
             "kubectl create quota <Q> --hard=requests.cpu=4,requests.memory=8Gi -n <NS>"],
    ).with_platform("kubernetes").with_keywords(vec!["namespace","multitenancy","isolation","rbac","quota","network","policy","tenant","security"]),


    Document::internal("def-openshift",
        "What is OpenShift — Red Hat OpenShift Container Platform",
        "OpenShift is an enterprise Kubernetes platform developed by Red Hat (acquired by IBM). \
         It extends upstream Kubernetes with enterprise features: built-in CI/CD (Tekton, Jenkins), \
         a developer console, Source-to-Image (S2I) builds, integrated monitoring (Prometheus/Grafana), \
         logging (Loki/EFK), service mesh (Istio/OpenShift Service Mesh), and GitOps (ArgoCD/Argo Rollouts). \
         OpenShift enforces stricter security by default: Security Context Constraints (SCCs) replace PSP, \
         containers run as non-root random UIDs, and the platform installs as a full-stack OS on RHCOS. \
         \
         Key editions: OCP (OpenShift Container Platform) — self-managed on-prem or cloud; \
         managed OpenShift offerings and OpenShift Dedicated. \
         \
         Architecture: control plane nodes run etcd, kube-apiserver, kube-controller-manager, \
         openshift-apiserver, oauth-server, and cluster operators that manage every component. \
         Worker nodes run application pods. Infrastructure nodes host ingress (HAProxy), image registry, monitoring. \
         \
         OpenShift vs vanilla Kubernetes: OpenShift = Kubernetes + RHCOS + operator framework + \
         developer tooling + enterprise support. Every OCP release is a tested, supported Kubernetes version \
         with Red Hat backporting security fixes.",
        vec!["oc get clusterversion", "oc get nodes", "oc get co",
             "oc whoami", "oc project", "oc status"],
    ).with_platform("openshift").with_keywords(vec![
        "openshift","ocp","red hat","rosa","aro","kubernetes","enterprise","what is","explain",
        "describe","overview","architecture","platform","container","rhcos","s2i","operator"
    ]),

    Document::internal("def-kubernetes",
        "What is Kubernetes — Container Orchestration Platform",
        "Kubernetes (K8s) is an open-source container orchestration system originally developed \
         by Google and donated to the CNCF in 2014. It automates deployment, scaling, and management \
         of containerized applications across clusters of nodes. \
         \
         Core concepts: \
         Pod — smallest deployable unit, one or more containers sharing network/storage. \
         Deployment — manages ReplicaSets, handles rolling updates and rollbacks. \
         Service — stable DNS name and IP address load-balancing to pods. \
         Ingress — HTTP/HTTPS routing from outside the cluster to services. \
         ConfigMap/Secret — inject configuration and credentials into pods. \
         PersistentVolume (PV) / PVC — storage abstraction for stateful workloads. \
         Namespace — logical isolation between teams or environments. \
         Node — physical or virtual machine running the kubelet agent and container runtime. \
         \
         Control plane components: kube-apiserver (REST API gateway), \
         etcd (distributed key-value state store), kube-scheduler (assigns pods to nodes), \
         kube-controller-manager (reconciliation loops), cloud-controller-manager (cloud integration). \
         \
         Key distributions supported here: vanilla upstream, OpenShift (Red Hat), \
         EKS, GKE, and AKS.",
        vec!["kubectl get nodes", "kubectl get pods -A", "kubectl cluster-info",
             "kubectl version", "kubectl get all -n kube-system"],
    ).with_keywords(vec![
        "kubernetes","k8s","what is","explain","overview","architecture","pod","deployment",
        "service","ingress","container","orchestration","cluster","node","etcd","describe"
    ]),

    Document::internal("def-prometheus",
        "What is Prometheus — Monitoring and Alerting",
        "Prometheus is an open-source systems monitoring and alerting toolkit, part of the CNCF. \
         It collects metrics by scraping HTTP endpoints (/metrics) at regular intervals, \
         stores them in a time-series database, and evaluates alerting rules. \
         \
         Architecture: Prometheus server (scrape, storage, query), \
         Alertmanager (deduplication, routing, notification: PagerDuty, Slack, email), \
         Pushgateway (for batch jobs), exporters (node_exporter, kube-state-metrics, \
         blackbox_exporter, etc.), Grafana (dashboard UI). \
         \
         PromQL: Prometheus Query Language. Examples: \
         - CPU usage: 100 - (avg by(instance)(irate(node_cpu_seconds_total{mode='idle'}[5m])) * 100) \
         - Memory: node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes \
         - Pod restarts: increase(kube_pod_container_status_restarts_total[1h]) > 0 \
         \
         In Kubernetes: kube-prometheus-stack Helm chart deploys the full monitoring stack. \
         On OpenShift: built-in cluster monitoring uses Prometheus Operator.",
        vec!["kubectl port-forward -n monitoring svc/prometheus-k8s 9090:9090",
             "kubectl get prometheusrule -A",
             "kubectl get servicemonitor -A",
             "promtool check rules /etc/prometheus/rules.yml"],
    ).with_keywords(vec![
        "prometheus","monitoring","alerting","metrics","grafana","alertmanager","promql",
        "what is","explain","describe","scrape","exporter","time-series","kube-state-metrics"
    ]),

    Document::internal("def-etcd",
        "What is etcd — Distributed Key-Value Store",
        "etcd is a strongly consistent, distributed key-value store written in Go by CoreOS (now part of Red Hat). \
         It is the primary datastore for Kubernetes — all cluster state (pods, services, secrets, configmaps, \
         deployments, RBAC, etc.) is stored in etcd. \
         \
         Architecture: etcd uses the Raft consensus algorithm to maintain consistency across \
         a cluster of odd-numbered members (3 or 5 recommended for production). \
         Leader election happens automatically. Majority quorum is required for writes. \
         \
         Performance requirements: etcd is extremely sensitive to disk and network latency. \
         Disk p99 commit latency must stay below 10 ms — use NVMe/SSD, never HDD. \
         Network RTT between members should be <5 ms. \
         \
         Key operations: \
         - defrag: reclaims disk space after deleted keys accumulate \
         - compact: removes old revision history to bound storage growth \
         - snapshot: full backup of all key-value data \
         \
         In Kubernetes: a 3-member etcd cluster typically runs as static pods on control plane nodes. \
         In OpenShift 4.x: managed by the etcd Cluster Operator.",
        vec!["etcdctl endpoint health --cluster -w table",
             "etcdctl endpoint status --cluster -w table",
             "ETCDCTL_API=3 etcdctl snapshot save /backup/etcd.db",
             "etcdctl defrag --cluster"],
    ).with_keywords(vec![
        "etcd","what is","explain","describe","raft","consensus","key-value","datastore",
        "kubernetes","state","distributed","leader","quorum","backup","overview"
    ]),

    Document::internal("def-helm-security-openshift",
        "What is Helm — Kubernetes Package Manager",
        "Helm is the package manager for Kubernetes, often called 'the apt/yum for K8s'. \
         It packages Kubernetes YAML manifests into reusable, versioned charts. \
         \
         Core concepts: \
         Chart — a collection of YAML templates + values.yaml default configuration. \
         Release — a deployed instance of a chart in a namespace. \
         Repository — index of available charts (ArtifactHub, Bitnami, official repos). \
         values.yaml — user overrides passed via --set or -f values file. \
         \
         Helm 3 (current): removed Tiller (server-side component), uses kubeconfig directly, \
         stores release state as Secrets in the namespace. \
         \
         Common commands: helm install, helm upgrade --install, helm rollback, \
         helm template (render YAML without deploying), helm lint (validate chart). \
         \
         Alternatives: Kustomize (no templating, uses patches), Helmfile (multi-chart orchestration).",
        vec!["helm list -A", "helm install <NAME> <CHART> -n <NS> -f values.yaml",
             "helm upgrade --install <NAME> <CHART> --set key=val",
             "helm rollback <NAME> <REVISION>",
             "helm template <NAME> <CHART> > rendered.yaml"],
    ).with_keywords(vec![
        "helm","what is","explain","chart","package","manager","release","values","template",
        "kubernetes","repository","kustomize","describe","helmfile","artifact"
    ]),

    Document::internal("def-docker",
        "What is Docker — Container Runtime and Image Format",
        "Docker is a platform for developing, packaging, and running applications in containers. \
         A container is an isolated process running on the host OS kernel, sharing the kernel \
         but with its own filesystem, network, and process namespace. Unlike VMs, containers \
         don't need a full OS — they are lightweight, start in milliseconds. \
         \
         Docker image: a layered read-only filesystem built from a Dockerfile. \
         Each instruction (RUN, COPY, ADD) creates a new layer. Layers are cached and reused. \
         Images are pushed to registries (Docker Hub, Quay.io, ECR, GCR, Harbor). \
         \
         Docker vs containerd: In Kubernetes 1.24+, Docker (dockershim) was removed. \
         containerd or CRI-O are now the standard container runtimes. \
         Docker images still work — the OCI image format is the standard. \
         \
         Key concepts: Dockerfile, image, container, volume, network, registry, \
         docker-compose (multi-container local dev), BuildKit (faster builds).",
        vec!["docker build -t myapp:latest .", "docker run -d -p 8080:8080 myapp:latest",
             "docker ps", "docker images", "docker exec -it <CONTAINER> /bin/sh",
             "docker logs <CONTAINER> -f"],
    ).with_keywords(vec![
        "docker","what is","explain","container","image","dockerfile","registry","runtime",
        "containerd","crio","oci","compose","describe","overview","build","layer"
    ]),

    Document::internal("def-service-mesh-openshift",
        "What is a Service Mesh — Istio, Linkerd, OpenShift Service Mesh",
        "A service mesh is a dedicated infrastructure layer for managing service-to-service \
         communication inside a microservices application. It handles traffic management, \
         observability, and security without changing application code. \
         \
         How it works: a sidecar proxy (Envoy in Istio, Linkerd-proxy in Linkerd) is injected \
         alongside every application pod. All traffic flows through these proxies. \
         The control plane (istiod in Istio) configures proxies via xDS APIs. \
         \
         Features: mTLS between services (zero-trust), traffic shifting (canary/blue-green), \
         circuit breaking, retries, timeouts, distributed tracing (Jaeger/Zipkin), \
         access policies (AuthorizationPolicy), observability (Kiali dashboard). \
         \
         OpenShift Service Mesh: based on Istio + Kiali + Jaeger + Prometheus, \
         deployed via the OpenShift Service Mesh Operator. \
         \
         Alternatives: Linkerd (lighter, eBPF-based), Consul Connect, Cilium Service Mesh.",
        vec!["istioctl analyze", "kubectl get virtualservice -A",
             "kubectl get destinationrule -A",
             "kubectl get peerauthentication -A",
             "oc get servicemeshmemberroll -n istio-system"],
    ).with_keywords(vec![
        "service mesh","istio","linkerd","envoy","sidecar","what is","explain","describe",
        "mtls","traffic","canary","circuit","tracing","kiali","openshift service mesh"
    ]),

    Document::internal("def-cni",
        "What is CNI — Container Network Interface",
        "CNI (Container Network Interface) is the specification and set of libraries for \
         configuring network interfaces in Linux containers. Kubernetes uses CNI plugins \
         to set up pod networking — assigning IP addresses to pods and enabling pod-to-pod \
         communication across nodes. \
         \
         Popular CNI plugins: \
         Calico — BGP-based, supports NetworkPolicy, high performance, widely used. \
         Cilium — eBPF-based, high performance, L7 NetworkPolicy, Hubble observability. \
         OVN-Kubernetes — used in OpenShift 4, software-defined networking with OVS. \
         Flannel — simple VXLAN overlay, no NetworkPolicy support. \
         Weave Net — mesh overlay, supports NetworkPolicy. \
         Multus — meta-CNI allowing multiple CNI plugins on a single pod (for SR-IOV, DPDK). \
         \
         Each CNI plugin handles: pod IP allocation (from a CIDR pool), \
         route programming, ARP/NDP, node-to-node connectivity (BGP, VXLAN, Geneve, direct routing).",
        vec!["kubectl get pods -n kube-system | grep -E 'calico|cilium|ovn|flannel'",
             "kubectl get nodes -o jsonpath='{.items[*].spec.podCIDR}'",
             "calicoctl node status",
             "cilium status"],
    ).with_keywords(vec![
        "cni","network","calico","cilium","ovn","flannel","weave","multus","what is",
        "explain","describe","pod","ip","overlay","bgp","vxlan","ebpf","sriov"
    ]),

    Document::internal("def-operator-olm",
        "What is a Kubernetes Operator",
        "A Kubernetes Operator is an application-specific controller that extends the Kubernetes API \
         to create, configure, and manage complex stateful applications (databases, message queues, \
         certificates, etc.) using Kubernetes primitives (CRDs + custom controllers). \
         \
         Concept originated at CoreOS (2016): encode operational knowledge into software. \
         An operator watches Custom Resources and reconciles actual state to desired state, \
         just like Kubernetes built-in controllers watch Deployments. \
         \
         Operator Maturity Model (OperatorHub.io): \
         Level 1: Basic Install — automated deployment. \
         Level 2: Seamless Upgrades — patch and minor version upgrades. \
         Level 3: Full Lifecycle — backup, failure recovery. \
         Level 4: Deep Insights — metrics, alerts, dashboards. \
         Level 5: Autopilot — horizontal/vertical scaling, anomaly detection. \
         \
         Building operators: Operator SDK (Go, Ansible, Helm-based operators), \
         Kubebuilder, KUDO, Java Operator SDK. \
         \
         OLM (Operator Lifecycle Manager): manages operator installation, updates, \
         and dependencies on OpenShift and K8s.",
        vec!["kubectl get crd", "kubectl get csv -A",
             "oc get operators", "oc get operatorgroup -A",
             "kubectl get packagemanifest -n olm"],
    ).with_keywords(vec![
        "operator","what is","explain","describe","crd","controller","olm","csv","operatorhub",
        "kubernetes","reconcile","custom","resource","stateful","sdk","kubebuilder"
    ]),

    Document::internal("def-ceph",
        "What is Ceph — Distributed Storage System",
        "Ceph is an open-source, software-defined distributed storage system providing \
         object storage (RGW / S3-compatible), block storage (RBD), and \
         filesystem storage (CephFS). \
         \
         Architecture: \
         MON (Monitors) — cluster state and quorum (odd number, typically 3 or 5). \
         MGR (Managers) — metrics, orchestration, dashboard. \
         OSD (Object Storage Daemons) — one per physical disk, store actual data. \
         MDS (Metadata Servers) — required only for CephFS filesystem metadata. \
         RGW (RADOS Gateway) — S3/Swift-compatible object storage API. \
         \
         In Kubernetes: Rook-Ceph is the standard Kubernetes operator for Ceph. \
         It deploys and manages Ceph clusters as Kubernetes CRDs (CephCluster, CephBlockPool, etc.). \
         \
         CRUSH algorithm: Ceph's placement algorithm distributes data across OSDs \
         according to a topology-aware hierarchy (host, rack, datacenter) to ensure \
         replicas land on different fault domains. \
         \
         Replication: default 3-way replication (size=3, min_size=2). \
         Erasure coding for space efficiency at the cost of more CPU.",
        vec!["ceph status", "ceph health detail", "ceph df", "ceph osd tree",
             "kubectl get cephcluster -n rook-ceph",
             "kubectl exec -n rook-ceph <TOOLS> -- ceph -s"],
    ).with_keywords(vec![
        "ceph","rook","what is","explain","describe","osd","mon","rgw","rbd","cephfs",
        "storage","distributed","block","object","filesystem","crush","replication"
    ]),

    Document::internal("def-gitops",
        "What is GitOps — Declarative Infrastructure from Git",
        "GitOps is a set of practices where infrastructure and application configuration \
         is stored in Git as the single source of truth, and a reconciliation loop \
         continuously syncs the live cluster state to match what is declared in Git. \
         \
         Principles (OpenGitOps): \
         1. Declarative — desired state described declaratively (YAML/Helm/Kustomize). \
         2. Versioned and immutable — all changes tracked in Git with history and rollback. \
         3. Pulled automatically — software agents pull changes and apply them. \
         4. Continuously reconciled — agents detect and correct drift. \
         \
         Tools: ArgoCD (widely used, UI-driven, multi-cluster), \
         Flux (CNCF graduated, GitOps Toolkit, Helm/Kustomize controllers), \
         RHACM (Red Hat Advanced Cluster Management, multi-cluster GitOps at scale). \
         \
         Benefits: audit trail, reproducibility, disaster recovery, \
         separation of dev and ops, self-healing against manual cluster changes.",
        vec!["argocd app list", "argocd app sync <APP>",
             "flux get all -A", "flux reconcile kustomization <NAME>",
             "oc get application -n argocd"],
    ).with_keywords(vec![
        "gitops","what is","explain","describe","argocd","flux","rhacm","git","declarative",
        "reconcile","sync","helm","kustomize","drift","opengiops","continuous"
    ]),

    Document::internal("def-ci-cd",
        "What is CI/CD — Continuous Integration and Deployment",
        "CI/CD (Continuous Integration / Continuous Delivery or Deployment) is the practice \
         of automating the build, test, and deployment of software. \
         \
         CI (Continuous Integration): developers merge code frequently, automated tests \
         run on every commit (unit, integration, security scans, linting). \
         Tools: GitHub Actions, GitLab CI, Jenkins, Tekton (Kubernetes-native), CircleCI. \
         \
         CD (Continuous Delivery): every passing build is deployable to production on demand. \
         CD (Continuous Deployment): every passing build is automatically deployed to production. \
         \
         In Kubernetes/OpenShift: \
         Tekton — Kubernetes-native pipeline (PipelineRun, TaskRun, Triggers). \
         OpenShift Pipelines — Tekton-based, integrated with OCP. \
         OpenShift GitOps — ArgoCD-based GitOps operator for OCP. \
         Jenkins X — cloud-native Jenkins for Kubernetes. \
         \
         Pipeline stages: Source → Build (Kaniko/Buildah) → Test → Security Scan (Trivy/Snyk) \
         → Push Image → Deploy (Helm/Kustomize/ArgoCD sync) → Smoke Test.",
        vec!["tkn pipeline list", "tkn pipelinerun logs <PR> -f",
             "oc get pipeline -n <NS>",
             "kubectl get pipelinerun -A"],
    ).with_keywords(vec![
        "ci","cd","cicd","pipeline","what is","explain","describe","tekton","jenkins",
        "github actions","gitops","argocd","build","deploy","automation","continuous"
    ]),

    Document::internal("def-rbac",
        "What is RBAC — Role-Based Access Control in Kubernetes",
        "RBAC (Role-Based Access Control) is Kubernetes's authorisation mechanism that \
         regulates access to cluster resources based on roles assigned to users, groups, \
         or service accounts. Enabled by default since Kubernetes 1.8. \
         \
         Four core API objects: \
         Role — grants access to resources within a single namespace. \
         ClusterRole — grants access cluster-wide or to non-namespaced resources. \
         RoleBinding — binds a Role to subjects (users/groups/service accounts) in a namespace. \
         ClusterRoleBinding — binds a ClusterRole to subjects cluster-wide. \
         \
         Subjects: User (human, X.509 cert CN), Group (cert O field), \
         ServiceAccount (workload identity in-cluster, has token mounted at /var/run/secrets). \
         \
         Verbs: get, list, watch, create, update, patch, delete, deletecollection, impersonate. \
         \
         Principle of least privilege: grant only the minimum verbs and resources needed. \
         Avoid binding cluster-admin to service accounts. \
         Audit with: kubectl auth can-i --list --as=<user>",
        vec!["kubectl auth can-i <VERB> <RESOURCE> --as=<USER>",
             "kubectl create role reader --verb=get,list,watch --resource=pods",
             "kubectl create rolebinding rb --role=reader --serviceaccount=<NS>:<SA>",
             "kubectl get rolebinding,clusterrolebinding -A | grep <USER>",
             "kubectl auth who-can get pods"],
    ).with_keywords(vec![
        "rbac","what is","explain","describe","role","clusterrole","rolebinding","access",
        "permission","authorisation","serviceaccount","user","group","verb","kubernetes"
    ]),

    Document::internal("def-hpa",
        "What is HPA — Horizontal Pod Autoscaler",
        "HPA (HorizontalPodAutoscaler) automatically scales the number of pod replicas \
         in a Deployment, ReplicaSet, or StatefulSet based on observed metrics. \
         \
         Scaling metrics: \
         CPU utilisation — most common, requires resource requests to be set. \
         Memory utilisation — requires metrics-server 0.6+ or custom metrics. \
         Custom metrics — via Prometheus Adapter (queries PromQL). \
         External metrics — via KEDA (Kafka lag, SQS queue depth, HTTP request rate, etc.). \
         \
         Algorithm: desired_replicas = ceil(current_replicas * (current_metric / desired_metric)) \
         Scale-up: happens when metric > target for >3 consecutive periods (15s default). \
         Scale-down: conservative, waits 5 minutes by default to prevent flapping. \
         \
         HPA v2 (stable since K8s 1.23): supports multiple metrics, custom/external sources, \
         container-level metrics, and scaling behaviour policies (stabilisation windows). \
         \
         Prerequisites: metrics-server must be running for CPU/memory-based HPA.",
        vec!["kubectl get hpa -A",
             "kubectl describe hpa <HPA> -n <NS>",
             "kubectl autoscale deploy <D> --min=2 --max=10 --cpu-percent=70",
             "kubectl top pods -n <NS>"],
    ).with_keywords(vec![
        "hpa","what is","explain","autoscale","scaling","replicas","cpu","memory",
        "keda","custom metrics","horizontal","describe","overview","metrics-server"
    ]),

    Document::internal("def-ingress",
        "What is Kubernetes Ingress — HTTP Routing",
        "Ingress is a Kubernetes API object that manages external access to services \
         inside a cluster, typically HTTP/HTTPS. It provides: \
         host-based and path-based routing, TLS termination, \
         name-based virtual hosting, and load balancing. \
         \
         Ingress requires an Ingress Controller to implement the rules: \
         NGINX Ingress — most popular, feature-rich, supports annotations for fine-tuning. \
         HAProxy Ingress — high performance. \
         Traefik — modern, automatic TLS, middlewares, supports TCP/UDP. \
         Managed Kubernetes Ingress — uses the provider load balancer integration. \
         \
         In OpenShift: Routes are the OpenShift equivalent of Ingress (predates K8s Ingress). \
         Routes are served by the built-in HAProxy-based Ingress Controller (Router). \
         OCP 4.x also supports standard K8s Ingress objects. \
         \
         Ingress vs Service LoadBalancer: Ingress is L7 (HTTP-aware, path routing, TLS), \
         LoadBalancer is L4 (TCP, one IP per service, more expensive on cloud).",
        vec!["kubectl get ingress -A", "kubectl describe ingress <ING> -n <NS>",
             "oc get route -A", "kubectl get ingressclass"],
    ).with_keywords(vec![
        "ingress","what is","explain","describe","nginx","haproxy","traefik","route",
        "http","https","tls","routing","loadbalancer","openshift","host","path"
    ]),

    Document::internal("def-persistent-volume",
        "What is PersistentVolume — Kubernetes Storage",
        "PersistentVolume (PV) and PersistentVolumeClaim (PVC) are Kubernetes abstractions \
         for durable storage that survives pod restarts. \
         \
         PV: a piece of storage provisioned by an admin or dynamically via a StorageClass. \
         PVC: a request for storage by a user (size, access mode, storageClass). \
         \
         Access modes: ReadWriteOnce (RWO) — single node R/W; \
         ReadOnlyMany (ROX) — multiple nodes read; \
         ReadWriteMany (RWX) — multiple nodes R/W (requires a compatible CSI backend); \
         ReadWriteOncePod (RWOP) — single pod, K8s 1.22+. \
         \
         StorageClass: defines the provisioner (csi-driver) and parameters. Dynamic provisioning \
         creates PVs on-demand when a PVC is created. \
         \
         CSI (Container Storage Interface): standard for storage plugins. \
         Drivers: cluster-scoped CSI plugins such as Rook Ceph, NFS, Longhorn, and managed Kubernetes CSI drivers. \
         \
         Reclaim policy: Retain (manual cleanup), Delete (auto-delete PV on PVC delete), Recycle (deprecated).",
        vec!["kubectl get pv,pvc -A", "kubectl describe pvc <PVC> -n <NS>",
             "kubectl get storageclass",
             "kubectl patch pv <PV> -p '{\"spec\":{\"persistentVolumeReclaimPolicy\":\"Retain\"}}'"],
    ).with_keywords(vec![
        "pv","pvc","persistent","volume","storage","what is","explain","describe",
        "storageclass","csi","nfs","ceph","longhorn","rwo","rwx","provisioner","claim"
    ]),

    Document::internal("def-configmap-secret",
        "What is ConfigMap and Secret in Kubernetes",
        "ConfigMap stores non-sensitive configuration data as key-value pairs, \
         injected into pods as environment variables or mounted as files. \
         Use for: app config, feature flags, external endpoint URLs, log levels. \
         \
         Secret stores sensitive data (passwords, tokens, TLS certs, SSH keys). \
         Data is base64-encoded at rest (NOT encrypted by default in etcd). \
         Types: Opaque (generic), kubernetes.io/dockerconfigjson (registry creds), \
         kubernetes.io/tls (TLS cert+key), kubernetes.io/service-account-token. \
         \
         Security: enable etcd encryption at rest (EncryptionConfiguration), \
         or use external secrets with HashiCorp Vault or a Kubernetes-native secret backend. \
         \
         Usage patterns: envFrom (inject all keys as env vars), \
         valueFrom.secretKeyRef (inject specific key), \
         volume mount (files inside pod). \
         \
         Size limit: both ConfigMap and Secret have a 1 MiB data limit.",
        vec!["kubectl get cm,secret -n <NS>",
             "kubectl create configmap <NAME> --from-file=config.yaml",
             "kubectl create secret generic <NAME> --from-literal=password=xxx",
             "kubectl describe secret <NAME> -n <NS>",
             "kubectl get secret <NAME> -o jsonpath='{.data.<KEY>}' | base64 -d"],
    ).with_keywords(vec![
        "configmap","secret","what is","explain","describe","env","config","credentials",
        "vault","encryption","base64","opaque","tls","inject","kubernetes"
    ]),


    Document::internal("def-container",
        "What is a Container",
        "A container is a lightweight, portable, self-contained unit of software that packages \
         application code along with its dependencies (libraries, config files, runtime). \
         Containers share the host OS kernel but run in isolated namespaces (PID, network, mount, IPC). \
         \
         Key concepts: \
         Image: read-only blueprint (OCI format). Built via Dockerfile/Containerfile. \
         Container: running instance of an image. \
         Registry: stores images (Docker Hub, Quay.io, ECR, ACR, GCR, Harbor). \
         \
         Isolation mechanisms: Linux namespaces (process isolation), cgroups (resource limits), \
         seccomp (syscall filtering), AppArmor/SELinux (mandatory access control). \
         \
         Containers vs VMs: containers share the kernel (faster startup, smaller footprint); \
         VMs have full OS per instance (stronger isolation). \
         \
         Container runtimes: Docker, containerd (k8s default), CRI-O (OpenShift default), podman. \
         \
         Best practices: run as non-root, read-only root filesystem, drop all capabilities, \
         set CPU/memory limits, use distroless or minimal base images.",
        vec!["docker run --rm -it alpine sh",
             "podman run --rm -it --security-opt=no-new-privileges registry/image",
             "docker build -t myapp:latest .",
             "docker inspect <container>",
             "kubectl get pods -A -o wide"],
    ).with_keywords(vec![
        "container","what is","docker","podman","image","registry","oci","namespace",
        "cgroup","isolation","runtime","containerd","crio","explain"
    ]),

    Document::internal("def-helm",
        "What is Helm — Kubernetes Package Manager",
        "Helm is the package manager for Kubernetes. It uses 'charts' — bundles of \
         pre-configured Kubernetes manifests — to define, install, and upgrade applications. \
         \
         Key concepts: \
         Chart: a collection of YAML templates + values.yaml defaults. \
         Release: a running instance of a chart in the cluster. \
         Repository: a collection of charts (ArtifactHub, Bitnami, OpenShift Helm Charts). \
         Values: override chart defaults for a specific environment (--set or -f values.yaml). \
         Hooks: pre/post install/upgrade jobs for database migrations, cert setup, etc. \
         \
         Helm 3 vs 2: Helm 3 removed Tiller (server-side component), uses kubeconfig directly. \
         \
         Common commands: helm install, helm upgrade --install, helm rollback, helm template (dry-run), \
         helm list, helm history. \
         \
         Security: scan charts with helm-secrets (SOPS), scan values for exposed secrets, \
         use OCI registries for chart storage. \
         \
         OpenShift: Helm charts must use SCC-compliant images (non-root by default).",
        vec!["helm repo add bitnami https://charts.bitnami.com/bitnami",
             "helm install myrelease bitnami/nginx -f values.yaml",
             "helm upgrade --install myapp ./chart --namespace prod --create-namespace",
             "helm rollback myrelease 1",
             "helm template myapp ./chart | kubectl apply -f -",
             "helm list -A"],
    ).with_keywords(vec![
        "helm","chart","package","manager","what is","explain","release","values",
        "install","upgrade","rollback","hook","tiller","kubernetes"
    ]),

    Document::internal("def-argocd",
        "What is ArgoCD — GitOps Continuous Delivery",
        "ArgoCD is a declarative, GitOps continuous delivery tool for Kubernetes. \
         It keeps cluster state synchronized with a Git repository. \
         \
         Core concepts: \
         Application: a mapping from a Git repo path to a cluster/namespace. \
         Project: logical grouping of applications with access controls. \
         Sync: ArgoCD compares desired state (Git) vs live state (cluster) and applies diffs. \
         Sync waves: control order of resource creation (waves run sequentially within a sync). \
         Health: ArgoCD tracks health of Deployments, Services, Ingresses, etc. \
         \
         ApplicationSet: generates many Applications from a template (cluster generators, \
         list generators, git directory generators) — used in multi-cluster GitOps. \
         \
         Sync policies: Automated (auto-apply on Git push), Manual (operator approves). \
         Prune: delete resources removed from Git. \
         Self-heal: revert out-of-band changes in cluster. \
         \
         Bank/enterprise use: enforce image policies, use Sealed Secrets or ESO for secrets, \
         RBAC via SSO (LDAP, OIDC), audit trail in Git history.",
        vec!["argocd app list",
             "argocd app sync myapp",
             "argocd app get myapp --show-operation",
             "argocd app diff myapp",
             "kubectl get applications -n argocd",
             "kubectl get applicationsets -n argocd"],
    ).with_keywords(vec![
        "argocd","gitops","what is","continuous","delivery","cd","sync","application",
        "applicationset","git","explain","argo","declarative","repository"
    ]),

    Document::internal("def-service-mesh",
        "What is a Service Mesh — Istio and OpenShift Service Mesh",
        "A service mesh is an infrastructure layer for managing service-to-service communication \
         in microservices. It provides: mutual TLS (mTLS), traffic management, observability, \
         and policy enforcement — without changing application code. \
         \
         How it works: a sidecar proxy (Envoy) is injected into every pod. All traffic flows \
         through sidecars, which enforce policies and report telemetry. \
         \
         Istio components: \
         istiod (control plane): manages config, certificate rotation, service discovery. \
         Envoy sidecar: handles actual traffic (L7 policies, retries, circuit breaking). \
         Ingress/Egress gateway: entry/exit point for mesh traffic. \
         \
         Key features: \
         mTLS: encrypts and authenticates all service communication (zero-trust). \
         Traffic rules: canary deployments, A/B testing, weighted routing (VirtualService). \
         Observability: traces (Jaeger/Zipkin), metrics (Prometheus), access logs. \
         Authorization policies: allow/deny based on source service, JWT claims, IP. \
         \
         OpenShift Service Mesh (OSSM): based on Istio + Kiali + Jaeger + Prometheus, \
         deployed via Operator. Supports multi-tenancy via ServiceMeshMemberRoll.",
        vec!["oc get smcp -A",
             "oc get smmr -A",
             "istioctl proxy-status",
             "kubectl get virtualservices,destinationrules -A",
             "kubectl get peerauthentication -A"],
    ).with_keywords(vec![
        "service mesh","istio","envoy","mtls","sidecar","what is","explain",
        "traffic","routing","canary","kiali","jaeger","ossm","openshift service mesh"
    ]),

    Document::internal("def-operator",
        "What is a Kubernetes Operator",
        "A Kubernetes Operator is a software extension that uses custom resources to manage \
         applications and their components. Operators encode operational knowledge (day-2 ops) \
         into software — backups, upgrades, scaling, failover. \
         \
         How it works: an Operator is a controller that watches Custom Resource Definitions (CRDs). \
         When a CR is created/changed, the controller reconciles the cluster to match desired state. \
         \
         Operator Lifecycle Manager (OLM): OpenShift's framework for installing/upgrading Operators \
         from OperatorHub. Uses CatalogSource, Subscription, InstallPlan, ClusterServiceVersion (CSV). \
         \
         Operator maturity levels (OperatorHub): \
         Level 1 Basic Install → Level 2 Seamless Upgrades → Level 3 Full Lifecycle → \
         Level 4 Deep Insights → Level 5 Auto Pilot. \
         \
         Examples: Ceph (Rook), Prometheus (kube-prometheus-stack), etcd Operator, \
         Strimzi (Kafka), ArgoCD Operator, RHACM (Advanced Cluster Management). \
         \
         OpenShift Operators: Red Hat-certified operators available via OperatorHub in console.",
        vec!["oc get csv -A",
             "oc get subscription -A",
             "oc get catalogsource -n openshift-marketplace",
             "kubectl get crds | grep <operator>",
             "oc describe installplan <plan> -n <ns>"],
    ).with_keywords(vec![
        "operator","what is","kubernetes operator","olm","crd","custom resource",
        "subscription","csv","operatorhub","explain","controller","reconcile"
    ]),


    Document::internal("sec-pci-dss-k8s",
        "PCI-DSS Compliance for Kubernetes — Banking and Fintech",
        "PCI-DSS (Payment Card Industry Data Security Standard) v4.0 requirements for \
         Kubernetes environments handling cardholder data: \
         \
         Requirement 1 — Network segmentation: \
         - Use NetworkPolicy to restrict pod-to-pod traffic (deny-all default, allow explicitly). \
         - Isolate CDE (Cardholder Data Environment) namespace from non-CDE workloads. \
         - Use separate node pools / taints for CDE workloads. \
         \
         Requirement 2 — Secure configuration: \
         - Apply CIS Kubernetes Benchmark (kube-bench). \
         - Disable anonymous API server access. \
         - Enable audit logging on API server. \
         \
         Requirement 3 — Protect stored data: \
         - Enable etcd encryption at rest (EncryptionConfiguration with AES-256-GCM). \
         - Use External Secrets Operator with HSM-backed vault for cardholder data. \
         \
         Requirement 4 — Encrypt in transit: \
         - Enable mTLS via service mesh (Istio/OSSM) for all CDE service communication. \
         - TLS 1.2+ only; disable TLS 1.0/1.1. \
         \
         Requirement 6 — Vulnerability management: \
         - Scan container images (Trivy, Quay security scanning, ACS/StackRox). \
         - Patch OS and container images within defined SLAs (critical: 15 days). \
         \
         Requirement 7 — Access control: \
         - Enforce RBAC with least privilege. Use OIDC/SSO. \
         - No shared service accounts; each application has its own SA with minimal permissions. \
         \
         Requirement 10 — Audit logging: \
         - API server audit policy: log RequestResponse for sensitive resources (secrets, configmaps). \
         - Forward logs to SIEM (Splunk, QRadar, Elastic Security) with 12-month retention. \
         - Use Falco for runtime anomaly detection. \
         \
         Requirement 11 — Security testing: \
         - Run kube-bench, kube-hunter, Trivy, Kubescape regularly. \
         - Penetration testing of ingress / API endpoints quarterly.",
        vec!["kube-bench run --targets master,node",
             "trivy image --severity HIGH,CRITICAL <image>",
             "kubectl get networkpolicy -A",
             "kubectl auth can-i --list --as system:serviceaccount:<ns>:<sa>",
             "oc get apiservers cluster -o yaml | grep audit"],
    ).with_keywords(vec![
        "pci","pci-dss","compliance","banking","fintech","cardholder","cde",
        "security standard","encrypt","audit","network policy","sbi","enterprise",
        "payment","card","data security"
    ]),

    Document::internal("sec-fips-openshift",
        "FIPS-140-2 Compliance in OpenShift — Bank Grade Cryptography",
        "FIPS (Federal Information Processing Standard) 140-2 defines cryptographic module \
         requirements. Financial institutions (banks, NBFCs, payment processors) require FIPS 140-2 \
         Level 1 or Level 2 compliance for all cryptographic operations. \
         \
         OpenShift FIPS mode: \
         - Enable at install time: set fips: true in install-config.yaml. \
         - RHCOS nodes boot with FIPS-validated crypto (OpenSSL in FIPS mode). \
         - Cannot be enabled post-install (requires full reinstall). \
         \
         Verification: \
         - Check: fips-mode-setup --check on any node. \
         - Check kernel: cat /proc/sys/crypto/fips_enabled (should return 1). \
         \
         Impact on workloads: \
         - Java apps must use FIPS-validated JCE providers (Bouncy Castle FIPS, IBM IBMJCEFIPS). \
         - Go apps: use go-fips build tag (Red Hat Go toolchain is FIPS-enabled). \
         - OpenSSL: use system OpenSSL (linked via RHEL); avoid bundled OpenSSL in base images. \
         - Prohibited algorithms in FIPS mode: MD5, SHA-1 (for signatures), DES/3DES, RC4. \
         - Allowed: AES-128/256-GCM, SHA-256/384/512, RSA-2048+, ECDSA-P256+, ECDH-P256+. \
         \
         TLS in FIPS mode: \
         - Only TLS 1.2 and TLS 1.3 with FIPS-approved cipher suites. \
         - Cipher suites: TLS_AES_128_GCM_SHA256, TLS_AES_256_GCM_SHA384, \
           TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384. \
         \
         HSM integration: \
         - Use PKCS#11 interface to offload key operations to HSMs. \
         - OpenShift uses cert-manager with PKCS#11 issuer for HSM-backed certificates.",
        vec!["cat /proc/sys/crypto/fips_enabled",
             "fips-mode-setup --check",
             "oc get infrastructure cluster -o jsonpath='{.status.platformStatus}'",
             "openssl ciphers -v 'FIPS' | head -20",
             "oc get kubeapiserver cluster -o yaml | grep -i fips"],
    ).with_keywords(vec![
        "fips","fips-140","fips 140-2","compliance","bank","cryptography","encryption",
        "hsm","aes","tls","cipher","openshift fips","java fips","what is fips","explain fips"
    ]),

    Document::internal("sec-zero-trust",
        "Zero Trust Security Architecture for Kubernetes",
        "Zero Trust: never trust, always verify — applies to all network traffic, users, \
         and workloads regardless of network location. \
         \
         Zero Trust in Kubernetes: \
         \
         1. Identity verification: \
         - Every pod gets a unique service account with projected service account tokens (OIDC-compliant). \
         - Use SPIFFE/SPIRE for cryptographic workload identity (SVIDs). \
         - Rotate service account tokens automatically (bound tokens, 1h TTL default). \
         \
         2. Network micro-segmentation: \
         - Default-deny NetworkPolicy in all namespaces. \
         - Cilium NetworkPolicy with DNS-aware egress (allow by FQDN, not IP). \
         - Service mesh mTLS for east-west traffic authentication. \
         \
         3. Least privilege access: \
         - Minimal RBAC roles: no cluster-admin for workloads. \
         - OPA/Gatekeeper policies to enforce security constraints at admission. \
         - Pod Security Standards: Restricted profile enforced cluster-wide. \
         \
         4. Continuous verification: \
         - Falco runtime security: detect privilege escalation, unexpected shells, file writes. \
         - ACS/StackRox: image scanning + runtime compliance + network flow visibility. \
         - Periodic re-authentication: short-lived tokens, session limits. \
         \
         5. Encryption everywhere: \
         - mTLS for service-to-service. \
         - etcd encryption at rest. \
         - Sealed Secrets or ESO for secret management. \
         - LUKS disk encryption on nodes. \
         \
         OpenShift Zero Trust stack: OSSM (Istio) + Keycloak (SSO) + ACS + OPA Gatekeeper + Falco.",
        vec!["kubectl get networkpolicy -A",
             "kubectl get peerauthentication -A",
             "oc get constrainttemplate",
             "kubectl get serviceaccount -A",
             "falco --list | grep -i privileged"],
    ).with_keywords(vec![
        "zero trust","security","architecture","what is","explain","spiffe","spire",
        "mtls","opa","gatekeeper","falco","acs","stackrox","identity","micro-segmentation"
    ]),

    Document::internal("sec-image-scanning",
        "Container Image Security Scanning — Trivy, ACS, Quay",
        "Image scanning detects OS package CVEs, application dependency vulnerabilities, \
         misconfigurations, and exposed secrets before images reach production. \
         \
         Trivy (open source): \
         - Scans images, filesystems, git repos, K8s clusters. \
         - Detects OS CVEs (RHEL, Debian, Alpine), language packages (Go, Java, Python, Node). \
         - Modes: trivy image (pull+scan), trivy k8s (scan running cluster), trivy fs (local). \
         \
         Red Hat Advanced Cluster Security (ACS) / StackRox: \
         - Admission controller: block images with critical CVEs from deploying. \
         - Deploy-time policies: enforce image registry allowlists, image age, required labels. \
         - Runtime policies: detect exec-in-pod, privilege escalation, netcat usage. \
         - Compliance: CIS K8s, NIST 800-190, PCI-DSS, HIPAA dashboards. \
         \
         Quay.io / Red Hat Quay: \
         - Built-in Clair security scanning for all pushed images. \
         - Repository mirroring for air-gapped disconnected environments. \
         - Robot accounts with per-repo permissions (bank policy: no shared creds). \
         \
         CI/CD integration: \
         - Add trivy scan step in Tekton pipeline or GitHub Actions. \
         - Fail build if CRITICAL CVE count > 0 (configurable exit-code threshold). \
         - Sign images with Sigstore Cosign + policy enforcement via Connaisseur or Kyverno. \
         \
         Best practice — SBI/bank: \
         - Allowlist only Red Hat Certified images from registry.access.redhat.com or registry.redhat.io. \
         - Quay internal registry with GPG image signing mandatory. \
         - Zero tolerance for CRITICAL CVEs in production images.",
        vec!["trivy image --severity CRITICAL registry.example.com/myapp:latest",
             "trivy k8s --report=summary cluster",
             "roxctl image scan -e central.example.com:443 --image registry/image:tag",
             "cosign sign --key cosign.key registry/image:tag",
             "cosign verify --key cosign.pub registry/image:tag"],
    ).with_keywords(vec![
        "image scan","trivy","acs","stackrox","quay","cve","vulnerability","security",
        "container security","signing","cosign","bank","production","compliance"
    ]),


    Document::internal("ocp-disconnected",
        "OpenShift Disconnected / Air-Gapped Installation",
        "Disconnected (air-gapped) installations deploy OpenShift without internet access. \
         Required for secure banking/government environments. \
         \
         Mirror setup: \
         1. On a connected machine: use oc-mirror or oc adm release mirror to pull images. \
         2. Create a mirror registry (Quay, Harbor, or mirror-registry from Red Hat). \
         3. Transfer images to disconnected network via removable media or secure file transfer. \
         4. Create ImageContentSourcePolicy (ICSP) or ImageDigestMirrorSet (IDMS) to redirect \
            pulls from registry.redhat.io to internal mirror. \
         \
         oc-mirror plugin (recommended for OCP 4.12+): \
         - imageset-config.yaml defines which OCP versions, operators, and additional images to mirror. \
         - Generates IDMS and CatalogSource manifests for disconnected clusters. \
         \
         Operator mirroring: \
         - Mirror OperatorHub catalogs: redhat-operators, certified-operators, community-operators. \
         - Use filtered catalog (pruned) to reduce mirror size. \
         \
         Registry certificate trust: \
         - Add internal CA to additionalTrustBundle in install-config.yaml. \
         - Post-install: oc create configmap registry-ca -n openshift-config and patch proxy. \
         \
         Updates: \
         - OpenShift Update Service (OSUS) / Cincinnati: run internally for disconnected update graph. \
         - oc adm upgrade --to <version> after mirroring target release.",
        vec!["oc-mirror --config=imageset-config.yaml file://mirror --dest-skip-tls",
             "oc adm release mirror --from=quay.io/openshift-release-dev/ocp-release:4.15.0-x86_64 --to=<mirror>/ocp4/openshift4",
             "oc apply -f imagecontentsourcepolicy.yaml",
             "oc get imagecontentsourcepolicy",
             "oc get idms"],
    ).with_keywords(vec![
        "disconnected","air-gapped","mirror","offline","oc-mirror","icsp","idms",
        "openshift offline","registry","install","bank","secure","no internet"
    ]),

    Document::internal("ocp-login-auth",
        "OpenShift Authentication — Login, Token, RBAC",
        "OpenShift uses OAuth for user authentication and Kubernetes RBAC for authorization. \
         \
         Login methods: \
         - oc login <api-url> -u <user> -p <pass>  — username/password (HTPasswd, LDAP, AD) \
         - oc login <api-url> --token=<token>  — service account or OAuth token \
         - oc login (interactive browser flow for SSO/OIDC) \
         \
         Identity Providers (configured in OAuth cluster): \
         - HTPasswd: local file-based (dev/test only, not for production). \
         - LDAP/AD: enterprise standard for SBI — bind DN, search filter, TLS. \
         - OIDC: Keycloak/RHSSO, Okta, Ping Identity, or any compatible identity provider. \
         - GitHub/GitLab: for development environments. \
         \
         Service Account tokens: \
         - oc serviceaccounts get-token <sa> -n <ns>  (legacy long-lived token) \
         - oc create token <sa> -n <ns> --duration=1h  (short-lived, preferred) \
         \
         RBAC: \
         - ClusterRole + ClusterRoleBinding: cluster-wide permissions. \
         - Role + RoleBinding: namespace-scoped permissions. \
         - OpenShift built-in roles: cluster-admin, admin (namespace), edit, view. \
         - SCC roles: anyuid, privileged, restricted (default for all pods). \
         \
         kubeconfig: \
         - oc login populates ~/.kube/config with server, user, token. \
         - Multiple contexts: oc config use-context <name>. \
         - View current: oc whoami --show-server.",
        vec!["oc login https://api.cluster.example.com:6443 -u admin",
             "oc login --token=$(oc create token my-sa -n mynamespace)",
             "oc whoami",
             "oc get users",
             "oc get oauth cluster -o yaml",
             "oc create token <sa> -n <ns> --duration=8h",
             "oc auth can-i get pods --as system:serviceaccount:ns:sa"],
    ).with_keywords(vec![
        "login","token","auth","authentication","oc login","rbac","ldap","sso","oidc",
        "service account","kubeconfig","openshift login","credential","user","password"
    ]),

    Document::internal("ocp-resource-limits",
        "OpenShift Resource Management — LimitRange, ResourceQuota, QoS",
        "Resource management in OpenShift ensures fair sharing of cluster resources and \
         prevents noisy-neighbor issues. Critical for multi-tenant banking environments. \
         \
         LimitRange: sets default/min/max CPU and memory per container/pod in a namespace. \
         - defaultRequest: applied when container has no requests specified. \
         - default (limit): applied when container has no limit specified. \
         - min/max: admission rejects pods outside these bounds. \
         \
         ResourceQuota: limits total resources consumed by a namespace. \
         - Tracks: cpu, memory, pods, services, configmaps, secrets, PVCs. \
         - Scope selectors: apply quota to Terminating/NotTerminating pods, BestEffort pods. \
         \
         QoS classes (based on requests vs limits): \
         - Guaranteed: requests == limits (all containers). Highest priority, not killed under pressure. \
         - Burstable: limits > requests. Killed after BestEffort under memory pressure. \
         - BestEffort: no requests or limits set. Killed first under memory pressure. \
         Bank rule: all production workloads MUST be Guaranteed class. \
         \
         Vertical Pod Autoscaler (VPA): recommends/sets requests automatically. \
         Horizontal Pod Autoscaler (HPA): scales replica count based on CPU/memory/custom metrics. \
         KEDA: event-driven autoscaling (scale to zero, Kafka lag, queue depth). \
         \
         Priority classes: ensure critical system pods (etcd, api-server) always get resources. \
         PodDisruptionBudget (PDB): ensures minimum available replicas during drain/upgrades.",
        vec!["kubectl get limitrange -n <ns>",
             "kubectl get resourcequota -n <ns>",
             "kubectl describe resourcequota -n <ns>",
             "kubectl top pods -n <ns>",
             "kubectl get hpa -A",
             "kubectl get vpa -A"],
    ).with_keywords(vec![
        "limit","quota","resource","limitrange","resourcequota","qos","guaranteed","burstable",
        "hpa","vpa","keda","autoscale","cpu","memory","requests","limits"
    ]),


    Document::internal("rhacm-policy",
        "RHACM Governance — Policy-as-Code for Multi-Cluster Compliance",
        "Red Hat Advanced Cluster Management (RHACM) policies enforce configuration and \
         compliance across all managed clusters. Essential for bank-grade multi-cluster governance. \
         \
         Policy framework components: \
         - Policy: defines desired state (ConfigurationPolicy, CertificatePolicy, IamPolicy). \
         - PolicySet: groups related policies. \
         - PlacementRule / Placement + Binding: selects which clusters receive the policy. \
         - remediationAction: inform (audit only) or enforce (auto-remediate). \
         \
         ConfigurationPolicy: checks/enforces K8s objects (any YAML). Use cases: \
         - Enforce namespace labels (cost center, env, team). \
         - Ensure LimitRange exists in every namespace. \
         - Enforce NetworkPolicy deny-all in CDE namespaces. \
         - Verify etcd encryption is enabled. \
         - Check API server audit policy. \
         \
         Compliance view: RHACM console shows per-cluster, per-policy compliance status. \
         Export reports to CSV for audit teams. \
         \
         Hub-of-hubs (Multicluster Global Hub): for very large fleet (100+ clusters) — \
         centralizes policy compliance reporting across multiple RHACM hubs. \
         \
         Bank use case — SBI: \
         - Central RHACM hub at DC1 manages prod, uat, dr clusters. \
         - Policy set: PCI-DSS, FIPS, image registry allowlist, RBAC minimum. \
         - All clusters must report Compliant before any production deployment window.",
        vec!["oc get policy -A",
             "oc get placementrule -A",
             "oc get managedclusters",
             "oc get managedclusteraddons -A",
             "oc describe policy <name> -n <ns>"],
    ).with_keywords(vec![
        "rhacm","policy","governance","compliance","multi-cluster","managed cluster",
        "configurationpolicy","placement","remediation","hub","bank","sbi","audit"
    ]),

    Document::internal("submariner-multicluster",
        "Submariner — Multi-Cluster Network Connectivity",
        "Submariner provides direct pod-to-pod and service network connectivity between \
         separate Kubernetes / OpenShift clusters. No need to expose services via Ingress or \
         LoadBalancer for inter-cluster communication. \
         \
         Architecture: \
         - Gateway node: routes inter-cluster traffic via encrypted IPsec or WireGuard tunnel. \
         - Route agent: runs on all nodes, installs routes for remote cluster CIDRs. \
         - Broker: facilitates endpoint and service discovery metadata exchange (runs on hub cluster). \
         - Lighthouse: DNS-based cross-cluster service discovery (cluster.local → clusterset.local). \
         \
         Key requirements: \
         - Non-overlapping pod/service CIDRs across clusters. \
         - Gateway nodes need direct IP connectivity through VPN, peered VPC, or routed L2. \
         - Ports: UDP 4500, 4800, 8080 (NAT-T, cable, metrics) between gateways. \
         \
         ServiceExport / ServiceImport: \
         - Export a service: kubectl apply -f serviceexport.yaml — makes it reachable cluster-wide. \
         - Import is automatic via Lighthouse. \
         - Access from another cluster: <svc>.<ns>.svc.clusterset.local \
         \
         RHACM integration: \
         - Enable Submariner via RHACM ManagedClusterAddOn. \
         - subctl diagnose to verify connectivity and component health. \
         \
         Use case (SBI): \
         - Primary DC cluster (Mumbai) ↔ DR cluster (Hyderabad) via Submariner. \
         - Core banking services exported; DR cluster accesses via clusterset DNS.",
        vec!["subctl deploy-broker --kubeconfig broker.kubeconfig",
             "subctl join broker-info.subm --clusterid cluster1",
             "subctl show connections",
             "subctl diagnose all",
             "kubectl get serviceexport -A",
             "kubectl get serviceimport -A"],
    ).with_keywords(vec![
        "submariner","multi-cluster","network","connectivity","ipsec","wireguard",
        "service export","lighthouse","clusterset","cross-cluster","dr","disaster recovery"
    ]),


    Document::internal("tekton-openshift",
        "Tekton Pipelines on OpenShift — CI/CD",
        "Tekton is a cloud-native CI/CD framework that runs pipelines as Kubernetes resources. \
         OpenShift Pipelines Operator installs Tekton on OpenShift. \
         \
         Key resources: \
         Task: a sequence of steps (containers) performing a unit of work (build, test, scan). \
         TaskRun: a single execution of a Task. \
         Pipeline: an ordered graph of Tasks with parameters, workspaces, and conditions. \
         PipelineRun: a single execution of a Pipeline. \
         Workspace: shared storage between Tasks (PVC, ConfigMap, Secret, emptyDir). \
         Trigger: EventListener + TriggerTemplate + TriggerBinding — starts PipelineRun on webhook. \
         \
         OpenShift-specific: \
         - S2I (Source-to-Image): Tekton S2I tasks build images from source without Dockerfile. \
         - OpenShift Pipelines UI: visual pipeline status in OpenShift console (Pipelines tab). \
         - Integration with OpenShift GitOps (ArgoCD) for full CI→CD flow. \
         \
         Bank/production pipeline stages: \
         1. Source clone (git-clone task). \
         2. Unit test + code analysis (SonarQube). \
         3. Build image (buildah or s2i). \
         4. Trivy vulnerability scan (fail on CRITICAL). \
         5. Push to internal Quay registry. \
         6. Sign image with Cosign. \
         7. Update GitOps repo (kustomize image tag). \
         8. ArgoCD auto-sync deploys to staging. \
         9. Smoke test gate. \
         10. Manual approval gate → ArgoCD sync to production.",
        vec!["oc get pipeline -n <ns>",
             "oc get pipelinerun -n <ns>",
             "tkn pipeline list",
             "tkn pipelinerun logs -f <run-name>",
             "oc create -f pipeline.yaml",
             "tkn pipeline start build-deploy --param IMAGE=quay.io/org/app:latest"],
    ).with_keywords(vec![
        "tekton","pipeline","cicd","ci/cd","openshift pipelines","task","taskrun",
        "pipelinerun","s2i","build","deploy","what is tekton","explain","workflow"
    ]),


    Document::internal("ocp-monitoring-stack",
        "OpenShift Monitoring Stack — Prometheus, Alertmanager, Thanos",
        "OpenShift ships a pre-configured monitoring stack based on kube-prometheus. \
         It runs in openshift-monitoring namespace and is managed by the cluster-monitoring-operator. \
         \
         Components: \
         - Prometheus: collects metrics from all cluster components (API server, nodes, etcd, kubelet). \
         - Alertmanager: routes alerts to email, PagerDuty, Slack, Opsgenie, webhook. \
         - Thanos Querier + Ruler: long-term storage queries (connected to object store). \
         - Grafana (optional): via grafana-operator, custom dashboards. \
         - Prometheus Adapter: serves custom metrics for HPA. \
         - User Workload Monitoring: enabled separately for application metrics. \
         \
         Enable user workload monitoring: \
         - Set enableUserWorkload: true in openshift-monitoring ConfigMap. \
         - Runs separate prometheus-user-workload in openshift-user-workload-monitoring ns. \
         \
         Custom alerting rules: \
         - Create PrometheusRule CR in application namespace. \
         - Sends alerts to Alertmanager via user workload monitoring. \
         \
         Long-term storage (bank requirement — 13 months): \
         - Thanos with S3-compatible object store such as MinIO or Ceph RGW. \
         - Configure via additionalAlertManagerConfigs or ThanosRuler. \
         \
         Key metrics to monitor: \
         - etcd_disk_backend_commit_duration_seconds (etcd health). \
         - apiserver_request_duration_seconds (API latency). \
         - container_memory_working_set_bytes (memory usage). \
         - node_filesystem_avail_bytes (disk space). \
         - kubelet_running_pods (pod count per node).",
        vec!["oc get prometheusrule -A",
             "oc get alertmanager -n openshift-monitoring",
             "oc -n openshift-monitoring get secret alertmanager-main --template='{{index .data \"alertmanager.yaml\"}}' | base64 -d",
             "oc get configmap cluster-monitoring-config -n openshift-monitoring -o yaml",
             "kubectl port-forward -n openshift-monitoring svc/prometheus-operated 9090"],
    ).with_keywords(vec![
        "monitoring","prometheus","alertmanager","grafana","thanos","metrics","alert",
        "observability","openshift monitoring","user workload","what is","explain"
    ]),

    Document::internal("k8s-logging-elk",
        "Kubernetes Logging — OpenShift Logging, EFK, Loki",
        "Centralized logging aggregates logs from all pods/containers for troubleshooting, \
         audit, and compliance (PCI-DSS Req 10 requires 12-month log retention). \
         \
         OpenShift Logging (LokiStack recommended, OCP 4.11+): \
         - Installs via Red Hat OpenShift Logging Operator. \
         - Components: Collector (Vector/Fluentd), Log Storage (LokiStack), Log Console (built-in). \
         - LokiStack: multi-tenant log storage backed by object store (S3/MinIO). \
         - Replaces deprecated EFK (Elasticsearch + Fluentd + Kibana) stack. \
         \
         Log types: \
         - Application logs: all pod stdout/stderr from user namespaces. \
         - Infrastructure logs: pods in kube-* and openshift-* namespaces. \
         - Audit logs: kube-apiserver and OpenShift OAuth API server audit events. \
         \
         Log forwarding (ClusterLogForwarder): \
         - Forward to: Splunk (via HEC), IBM QRadar, Elastic, Loki, Kafka, syslog. \
         - Bank requirement: forward ALL audit logs to SIEM with TLS and mTLS authentication. \
         \
         Retention policies: \
         - LokiStack retention: set per tenant, per log type. \
         - Bank minimum: application 30 days, infrastructure 90 days, audit 365 days. \
         \
         Log querying: \
         - OpenShift console Logs tab: LogQL queries. \
         - Grafana Explore: connect to LokiStack datasource.",
        vec!["oc get clusterlogging -n openshift-logging",
             "oc get clusterlogforwarder -n openshift-logging",
             "oc logs -f <pod> -n <ns> --previous",
             "oc adm node-logs --role=master -u crio",
             "oc get lokistack -n openshift-logging"],
    ).with_keywords(vec![
        "logging","log","elk","efk","loki","fluentd","vector","splunk","qradar",
        "audit log","openshift logging","centralized","what is","explain","compliance"
    ]),


    Document::internal("rook-ceph-setup",
        "Rook-Ceph Storage — Setup and Troubleshooting",
        "Rook orchestrates Ceph distributed storage as a Kubernetes native storage provider. \
         Used for RWO (block), RWX (CephFS), and S3-compatible object storage (RGW). \
         \
         Architecture: \
         - Rook Operator: manages Ceph cluster lifecycle via CephCluster CRD. \
         - MONs (Monitors): maintain cluster map (quorum requires 3+ odd count). \
         - MGR (Manager): metrics, dashboard, balancer, orchestrator. \
         - OSDs (Object Storage Daemons): one per disk, store actual data. \
         - MDS (Metadata Server): for CephFS only. \
         - RGW (RADOS Gateway): S3/Swift API endpoint. \
         \
         Deployment requirements: \
         - Dedicated nodes with raw (unformatted) disks. \
         - Minimum 3 nodes, 1+ disk each for production. \
         - Node selector/toleration to isolate Ceph on storage nodes. \
         \
         StorageClasses created by Rook: \
         - rook-ceph-block (RBD, RWO) — block storage for DBs, stateful apps. \
         - rook-cephfs (CephFS, RWX) — shared filesystem for web servers, ML. \
         - rook-ceph-bucket (S3, RGW) — object storage for logs, backups, images. \
         \
         Health checks: \
         - ceph status: HEALTH_OK / HEALTH_WARN / HEALTH_ERR + active+clean PGs. \
         - HEALTH_ERR causes: OSD down, MON quorum lost, full cluster (>95% capacity). \
         - Common fix: restart failed OSDs, check disk health (smartctl), verify network. \
         \
         Encryption: \
         - Enable at rest encryption in CephCluster spec (encryption: enabled: true). \
         - Uses dm-crypt (LUKS) on each OSD disk.",
        vec!["kubectl -n rook-ceph exec deploy/rook-ceph-tools -- ceph status",
             "kubectl -n rook-ceph exec deploy/rook-ceph-tools -- ceph osd tree",
             "kubectl -n rook-ceph exec deploy/rook-ceph-tools -- ceph df",
             "kubectl get cephcluster -n rook-ceph",
             "kubectl get cephblockpool,cephfilesystem -n rook-ceph"],
    ).with_keywords(vec![
        "rook","ceph","storage","distributed","osd","mon","mgr","rbd","cephfs",
        "rgw","s3","what is","explain","setup","troubleshoot","rook-ceph"
    ]),


    Document::internal("dr-rto-rpo",
        "Disaster Recovery — RTO, RPO, and OpenShift DR Strategies",
        "Disaster Recovery (DR) planning defines how quickly services can be restored after \
         a catastrophic failure. Critical for SBI and banking with regulatory DR mandates. \
         \
         Key metrics: \
         RTO (Recovery Time Objective): maximum acceptable downtime. \
         RPO (Recovery Point Objective): maximum acceptable data loss (how old can restored data be). \
         \
         DR tiers for banking: \
         - Tier 1 (Active-Active): RTO=0, RPO=0. Both DC fully serving traffic. \
           Implementation: multi-cluster with RHACM + Submariner + shared Ceph/DB replication. \
         - Tier 2 (Active-Passive Hot Standby): RTO<15min, RPO<5min. \
           Standby cluster ready, sync'd via Velero + database streaming replication. \
         - Tier 3 (Warm Standby): RTO<4h, RPO<1h. \
           Standby cluster down, restores from periodic backups. \
         \
         Velero backup strategy: \
         - Full cluster backup: schedules every 6h for critical namespaces. \
         - TTL: 30 days for audit; 7 days for ephemeral workload states. \
         - Restore: velero restore create --from-backup <name>. \
         - etcd backup: separate from Velero — oc adm backup etcd (critical). \
         \
         Database replication: \
         - PostgreSQL: streaming replication with Patroni (auto-failover). \
         - Oracle: Data Guard Active/Active with Patroni-like broker. \
         - Redis: Redis Sentinel or Redis Cluster with cross-cluster sync. \
         \
         Network failover: \
         - Global server load balancing (GSLB) via F5 GTM, Cloudflare, or RHACM ApplicationSet failover. \
         - DNS failover: update DNS TTL to 60s before DR drill; point to DR cluster VIP. \
         \
         OpenShift Metro DR: \
         - Multi-site OpenShift across 2 data centers with Ceph stretch cluster. \
         - Requires L2 network connectivity between DCs (dark fiber or DWDM).",
        vec!["velero backup create full-backup --include-namespaces prod --ttl 720h",
             "velero restore create --from-backup full-backup",
             "oc adm backup etcd",
             "velero backup describe full-backup --details",
             "velero get backups"],
    ).with_keywords(vec![
        "disaster recovery","dr","rto","rpo","velero","backup","restore","active-active",
        "active-passive","standby","failover","bank","sbi","compliance","etcd backup"
    ]),

    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn document_source_display_values_are_stable() {
        let cases = [
            (DocumentSource::Internal, "internal"),
            (DocumentSource::RedHatKcs, "redhat-kcs"),
            (DocumentSource::Kubernetes, "kubernetes"),
            (DocumentSource::Community, "community"),
            (DocumentSource::UserDefined, "user"),
            (DocumentSource::CveAdvisory, "cve"),
        ];
        for (source, expected) in cases {
            assert_eq!(source.to_string(), expected);
        }
    }

    #[test]
    fn builtin_catalog_is_unique_searchable_and_command_backed() {
        let docs = builtin_documents();
        assert!(docs.len() >= 40, "expected broad inbuilt catalog");

        let mut ids = HashSet::new();
        let mut platforms = HashSet::new();
        let mut command_count = 0usize;

        for doc in &docs {
            assert!(ids.insert(doc.id.clone()), "duplicate doc id {}", doc.id);
            assert!(!doc.title.trim().is_empty(), "missing title for {}", doc.id);
            assert!(
                !doc.content.trim().is_empty(),
                "missing content for {}",
                doc.id
            );
            assert!(
                doc.summary.chars().count() <= 300,
                "summary should be compact for {}",
                doc.id
            );
            assert!(
                doc.index_text().contains(&doc.title),
                "index must include title for {}",
                doc.id
            );
            if let Some(platform) = &doc.platform {
                platforms.insert(platform.clone());
            }
            command_count += doc.commands.len();
        }

        assert!(platforms.contains("kubernetes"));
        assert!(platforms.contains("openshift"));
        assert!(command_count >= docs.len());
        assert!(docs
            .iter()
            .any(|doc| doc.id == "k8s-crashloop" && doc.index_text().contains("CrashLoopBackOff")));
        assert!(docs
            .iter()
            .any(|doc| doc.id == "dr-rto-rpo" && doc.index_text().contains("Velero")));
    }
}
