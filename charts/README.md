# Helm Charts & Pinned Versions

This project pins all Helm chart versions and application versions explicitly (never using `latest`).

## Configured Helm Repositories & Registries

| Source | Type | Purpose |
| --- | --- | --- |
| `prometheus-community` (`https://prometheus-community.github.io/helm-charts`) | Classic Helm Repo | Provides `kube-prometheus-stack` (Prometheus Operator, Prometheus, Node Exporter, kube-state-metrics) |
| `oci://ghcr.io/grafana-community/helm-charts/grafana` | OCI Registry | Official community Grafana chart for Grafana 13.x (`grafana/grafana` `10.5.15` was used for the pre-upgrade 12.3.1 baseline) |

## Pinned Chart Versions (Current Production State)

| Release Name | Chart | Chart Version | App Version | Namespace | Notes |
| --- | --- | --- | --- | --- | --- |
| `prometheus` | `prometheus-community/kube-prometheus-stack` | `94.2.2` | `v0.95.2` (Prometheus `v3.16.0-distroless`) | `monitoring` | Bundled `grafana.enabled` is `false`; requires Kubernetes `>=1.25.0-0` |
| `grafana` | `oci://ghcr.io/grafana-community/helm-charts/grafana` | `14.6.1` | `13.3.2` | `monitoring` | Upgraded from `grafana/grafana` `10.5.15` (`12.3.1`); both chart and `image.tag` pinned |

## Why Grafana Is Managed Separately from `kube-prometheus-stack`

1. **Independent lifecycle & upgrades:** We upgraded Grafana `12.3.1` → `13.3.2` with zero disruption to Prometheus scraping or Alertmanager.
2. **Cleaner `values.yaml` separation:** `helm/grafana-values.yaml` remains concise and auditable independently of `helm/prometheus-values.yaml`.
3. **Safer blast radius & rollback:** Database backups, restores, and rollbacks target only the `grafana` release and `grafana-data` PVC.
