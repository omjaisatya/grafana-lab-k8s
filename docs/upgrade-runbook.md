# Grafana 12 → Grafana 13 Upgrade Runbook

## Version Strategy (Dual Pinning)

- **Source Release:** `grafana/grafana` chart `10.5.15`, image `docker.io/grafana/grafana:12.3.1`
- **Target Release:** `oci://ghcr.io/grafana-community/helm-charts/grafana` chart `14.6.1`, image `docker.io/grafana/grafana:13.3.2`
- **Avoid `v13.0.0`:** Grafana `v13.0.0` had a pulled Unified Storage migration bug with Git Sync feature flags; always target `13.0.1+` (`13.3.2` verified).
- **Never assume chart version = app version:** Because `helm/grafana-values.yaml` sets `image.tag` explicitly, both `--version 14.6.1` and `image.tag: "13.3.2"` must be updated and pinned.

## Grafana 13 Migration Behavior

On first startup, Grafana 13 runs:

1. Standard relational SQL migrations (`logger=migrator`).
2. **Unified Storage Migration (`logger=unifiedstorage-migrator`):** Migrates folders (`folders.folder.grafana.app`) and dashboards (`dashboards.dashboard.grafana.app`), playlists, shorturls, and preferences into Unified Storage (`mode 5`), tracked via `unifiedstorage_migration_log`. Legacy relational tables (`dashboard`, `folder`, `dashboard_acl`, etc.) are deprecated.
3. Search index build via Bleve (`GF_UNIFIED_STORAGE_INDEX_PATH=/var/lib/grafana-search/bleve`).

## Upgrade Procedure

1. **Pre-flight gates (manual approval required):**

   ```bash
   ./scripts/verify-backup.sh backups/pre-v13-20261130
   helm list -n monitoring
   helm template grafana oci://ghcr.io/grafana-community/helm-charts/grafana \
     --version 14.6.1 --namespace monitoring -f helm/grafana-values.yaml >/dev/null
   ```

2. **Stop Grafana 12 safely (prevents concurrent access to SQLite):**

   ```bash
   kubectl scale deployment/grafana -n monitoring --replicas=0
   kubectl wait --for=delete pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=90s
   ```

3. **Upgrade `grafana` release only (never touch `prometheus`):**

   ```bash
   helm upgrade grafana oci://ghcr.io/grafana-community/helm-charts/grafana \
     --version 14.6.1 \
     --namespace monitoring \
     -f helm/grafana-values.yaml \
     --wait --timeout 5m
   ```

4. **Monitor rollout, events, PVC, migration logs, and health:**

   ```bash
   kubectl rollout status deployment/grafana -n monitoring --timeout=120s
   kubectl get pvc grafana-data -n monitoring
   kubectl describe pod -l app.kubernetes.io/name=grafana -n monitoring
   kubectl logs -n monitoring deploy/grafana | grep -iE "migrator|unified|http server|all modules"
   curl -s http://127.0.0.1:30300/api/health
   ```

## Expected Downtime & Recovery Time

- **Grafana UI maintenance window:** ~1–2 minutes (`replicas: 0` → `13.3.2` ready).
- **Prometheus downtime:** **0 seconds** (scrapes and alerts run continuously throughout).
- **Full rollback RTO (if needed):** ~3–4 minutes following [rollback-runbook.md](rollback-runbook.md).
