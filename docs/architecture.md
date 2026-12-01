# Architecture Guide

## Overview

All production monitoring workloads run inside the `monitoring` namespace on a single-node `kind` cluster (`grafana-lab`, Kubernetes `v1.35.0`), managed by Helm (`v4.3.2`).

```mermaid
flowchart LR
    User["Local Browser (127.0.0.1:30300)"] -->|"NodePort 30300"| GrafanaSvc["Service: grafana (NodePort)"]
    GrafanaSvc --> GrafanaPod["Pod: grafana (13.3.2, SQLite + Unified Storage)"]
    GrafanaPod -->|"RWO PVC"| GrafanaPVC["PVC: grafana-data (2Gi)"]
    GrafanaPod -->|"ConfigMap Mount"| DashCM["ConfigMap: grafana-dashboards"]
    GrafanaPod -->|"Secrets"| AdminSec["Secret: grafana-admin-credentials"]
    GrafanaPod -->|"ClusterIP:9090"| PromSvc["Service: prometheus-kube-prometheus-prometheus"]
    PromSvc --> PromPod["StatefulSet: prometheus-0"]
    PromPod -->|"RWO PVC"| PromPVC["PVC: prometheus-db (5Gi)"]
    PromPod -->|Scrapes| NodeExp["DaemonSet: node-exporter"]
    PromPod -->|Scrapes| KSM["Deployment: kube-state-metrics"]
    PromPod -->|Scrapes| Kubelet["Kubelet & cAdvisor"]
    PromPod -->|Scrapes| APIServer["Kubernetes API Server"]
    PromPod -->|Scrapes| GrafanaSvc
    PromPod -->|Evaluates| PromRules["PrometheusRule: lab-monitoring-alerts"]
```

## Helm Releases

| Release | Chart | Chart Version | App Version | Namespace |
| --- | --- | --- | --- | --- |
| `prometheus` | `prometheus-community/kube-prometheus-stack` | `94.2.2` | `v0.95.2` (Prometheus `v3.16.0-distroless`) | `monitoring` |
| `grafana` | `oci://ghcr.io/grafana-community/helm-charts/grafana` | `14.6.1` | `13.3.2` | `monitoring` |

## Kubernetes Storage & Persistence

- **StorageClass:** `standard (default)` (`rancher.io/local-path`, `ReclaimPolicy: Delete`, `VolumeBindingMode: WaitForFirstConsumer`, `allowVolumeExpansion: false`).
- **Grafana PVC:** `grafana-data` (`2Gi`, `ReadWriteOnce`), external to the Helm release (`persistence.existingClaim: grafana-data`), mounted at `/var/lib/grafana`.
- **Prometheus PVC:** Dynamically provisioned via `StatefulSet` `volumeClaimTemplate` (`5Gi`, `ReadWriteOnce`), mounted at `/prometheus` (`retention: 7d`, `retentionSize: 4GB`).
- **Deployment Strategy:** Grafana uses `replicas: 1` and `deploymentStrategy.type: Recreate` so old and new Pods never contend for the `RWO` volume or SQLite file lock.

## Security & Network Boundaries

- **Prometheus is internal-only (`ClusterIP`):** Never exposed externally. `NetworkPolicy/restrict-prometheus-ingress` (enforced by `kindnet`) restricts port `9090` ingress to `grafana` and `prometheus` Pods in `monitoring`.
- **Grafana Hardening:** Non-root UID/GID `472` (`fsGroup: 472`), `initChownData.enabled: false`, `rbac.namespaced: true`, `automountServiceAccountToken: false`, anonymous auth and self-signup disabled, Secret-backed `admin` and `viewer` accounts.
- **Least-Privilege Viewer RBAC:** `ServiceAccount/monitoring-viewer` bound to namespace `Role/monitoring-viewer` (`get`/`list`/`watch` excluding `secrets`).

## Known Limitations

- Single-node `kind` cluster (`7.1 GiB` host RAM); `kind` control-plane localhost targets (`kube-controller-manager`, `kube-scheduler`, `etcd`, `kube-proxy`) are disabled.
- `rancher.io/local-path` does not support CSI `VolumeSnapshot` or online volume expansion (`allowVolumeExpansion: false`).
- SQLite `RWO` requires `replicas: 1` (not horizontally scalable; production HA requires PostgreSQL/MySQL).
