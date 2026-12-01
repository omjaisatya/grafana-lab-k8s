# Grafana Monitoring Stack & Production 12 → 13 Upgrade Lab

A complete Kubernetes monitoring stack built on `kind`, Helm, `kube-prometheus-stack`, and standalone **Grafana OSS 13.3.2** (upgraded from **12.3.1** with WAL-safe SQLite backup, isolated restore/migration testing, Unified Storage migration, failure simulations, and verified rollback procedures).

## Architecture Overview

- **Namespace:** `monitoring` ([namespace.yaml](kubernetes/namespace.yaml))
- **Prometheus Stack:** `prometheus-community/kube-prometheus-stack` (`94.2.2`, `appVersion: v0.95.2`) with bundled Grafana **disabled**, `5Gi` `ReadWriteOnce` PVC, and `ClusterIP` internal exposure ([prometheus-values.yaml](helm/prometheus-values.yaml))
- **Grafana 13.x:** `oci://ghcr.io/grafana-community/helm-charts/grafana` (`14.6.1`, `appVersion: 13.3.2`) with `1` replica, `Recreate` deployment strategy, SQLite WAL database on a `2Gi` `ReadWriteOnce` PVC ([grafana-pvc.yaml](kubernetes/storage/grafana-pvc.yaml)), Secret-backed credentials, ConfigMap-mounted dashboards, and `NodePort` `30300` mapped to `127.0.0.1:30300` ([grafana-values.yaml](helm/grafana-values.yaml))

## Quick Start & Operations

See the complete one-page **[Running Guide](docs/running-guide.md)** for all `port-forward` commands, URLs, credentials, and setup steps.

```bash
# Start local port-forwarding for KubeMart (:8080) and Prometheus (:9090)
./scripts/port-forward.sh

# Check live cluster, Helm releases, Pods, Services, and PVCs
./scripts/status.sh

# Validate Grafana 13.3.2, Prometheus targets, dashboards, alerts, and RBAC
./scripts/validate.sh

# Verify pre-upgrade SQLite + config backup integrity
./scripts/verify-backup.sh
```

- **Grafana 13.3.2:** <http://127.0.0.1:30300> (always open via NodePort)
- **KubeMart MERN App:** <http://127.0.0.1:8080> (via `./scripts/port-forward.sh`)
- **Prometheus UI:** <http://127.0.0.1:9090> (via `./scripts/port-forward.sh`)

## SRE Runbooks & Documentation (`docs/`)

- [Complete Running Guide](docs/running-guide.md)

- [Architecture Guide](docs/architecture.md)
- [Pre-Upgrade Assessment](docs/pre-upgrade-assessment.md)
- [Backup Runbook](docs/backup-runbook.md)
- [Restore & Verification Runbook](docs/restore-runbook.md)
- [Upgrade Runbook (12 → 13)](docs/upgrade-runbook.md)
- [Post-Upgrade Validation](docs/post-upgrade-validation.md)
- [Rollback & Disaster Recovery Runbook](docs/rollback-runbook.md)
- [Failure Simulation Drills](docs/failure-simulation.md)
- [Troubleshooting Guide](docs/troubleshooting.md)
