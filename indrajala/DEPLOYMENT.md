# INDRAJĀLA — Enterprise Production Deployment & Infrastructure Guide

Welcome to the **INDRAJĀLA Deployment Guide**. This document consolidates all standalone, systemd, containerized, and Kubernetes-native deployment mechanisms, secure air-gapped installation procedures, baseline operational benchmarks, and disaster recovery protocols.

---

## 🛡️ 1. Secure Air-Gapped Installation

For secure government, health, and financial environments, INDRAJĀLA is designed to operate 100% offline with zero outbound network calls.

### 1.1 Preparing the Offline Package
On an internet-facing staging workstation:
1. **Download model artifacts:** Bootstrap local GGUF models (`gemma-2-2b-it-Q4_K_M.gguf`) into the local cache directory:
   ```bash
   mkdir -p .braincore/models/
   wget -O .braincore/models/gemma-2-2b-it-Q4_K_M.gguf https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf
   ```
2. **Bundle Workspace Dependencies:** Create a complete tarball package containing pre-built Rust binaries, WebUI static assets, and Python wheels:
   ```bash
   tar -czf indrajala-airgap-bundle.tar.gz ./target/release/indrajala ./ui/aether/dist/ .braincore/
   ```

### 1.2 Target Installation Setup
Transfer `indrajala-airgap-bundle.tar.gz` to your target machine using highly secure data diodes or encrypted external HSM volumes, then execute:
```bash
# Extract bundle
tar -xzf indrajala-airgap-bundle.tar.gz -C /opt/indrajala/

# Set strict permissions
sudo chown -R indrajala:indrajala /opt/indrajala
sudo chmod 700 /opt/indrajala
```

---

## 🚀 2. Enterprise Deployment Modes

### 2.1 Systemd Guarded Service (Linux Daemon)
Configure the hardened systemd unit file at `/etc/systemd/system/indrajala.service`:
```ini
[Unit]
Description=INDRAJĀLA Infrastructure Core Daemon
After=network.target

[Service]
Type=simple
User=indrajala
Group=indrajala
WorkingDirectory=/opt/indrajala
ExecStart=/opt/indrajala/indrajala serve --config /etc/indrajala/config.yaml
Restart=on-failure
RestartSec=5

# Security hardening parameters
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/indrajala /var/log/indrajala
NoNewPrivileges=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

### 2.2 Kubernetes Manifest Pipeline
To deploy within a secure namespace inside your cluster:
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: indrajala-core
  namespace: indrajala-system
spec:
  replicas: 1
  selector:
    matchLabels:
      app: indrajala
  template:
    metadata:
      labels:
        app: indrajala
    spec:
      containers:
      - name: core
        image: indrajala:0.1.0
        ports:
        - containerPort: 8443
        env:
        - name: INDRAJALA_MASTER_PASSPHRASE
          valueFrom:
            secretKeyRef:
              name: master-passphrase
              key: secret
        volumeMounts:
        - name: data
          mountPath: /var/lib/indrajala
      volumes:
      - name: data
        persistentVolumeClaim:
          claimName: indrajala-pvc
```

---

## 📈 3. Post-Deployment Baseline Metric Benchmarks

Record these metrics immediately following cluster boot sequence to establish operational baselines:

| Metric Indicator | Optimal Threshold | Verification Command |
| :--- | :--- | :--- |
| **Warm Boot latency:** | $< 1.0$ seconds | `time ./indrajala serve` |
| **Idle Memory Overhead:** | $< 120$ MB (Core) | `ps -o rss -p $(pgrep indrajala)` |
| **Flow processing latency:** | $< 2$ milliseconds | eBPF Agent log verification |
| **RAG Query latency:** | $< 15$ milliseconds | `curl http://localhost:8443/health` |

---

## 🔄 4. Disaster Recovery & Restorations

Daily backups run automatically at **Sunday 02:00 UTC**. In the event of a cluster failure or node intrusion, run the manual restoration script:

```bash
# 1. Gracefully shutdown existing daemon
sudo systemctl stop indrajala

# 2. Re-import cryptographically sealed LMDB transaction logs
indrajala admin restore --backup-archive /var/backups/indrajala/indrajala-2026-05-23.tar.gz

# 3. Restart core daemon
sudo systemctl start indrajala
```
