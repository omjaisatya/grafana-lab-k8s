# Troubleshooting Guide

## Real Issues Encountered & Verified Fixes

### 1. Grafana Pod Stuck in `Init:Error` (`chown: Permission denied`)

- **Cause:** The chart's `init-chown-data` container drops `DAC_OVERRIDE`, so UID `0` fails `chown -R 472:472` across `0700` subdirectories (`csv/`, `pdf/`, `png/`) on subsequent restarts.
- **Fix:** Set `initChownData.enabled: false` in `helm/grafana-values.yaml` and rely on Pod `securityContext.fsGroup: 472`.

### 2. SQLite WAL Missing Recent Users/Dashboards in Backup

- **Cause:** With `grafana.ini.database.wal: true`, recent writes live in `grafana.db-wal` (`~4 MiB`) even after Pod termination.
- **Fix:** Copy `grafana.db`, `grafana.db-wal`, and `grafana.db-shm` together, then run `PRAGMA wal_checkpoint(TRUNCATE)` and SQLite `.backup()` to create a self-contained `grafana.db`.

### 3. Helm `another operation (install/upgrade/rollback) is in progress`

- **Cause:** Interrupting `helm upgrade --wait` leaves a revision in `pending-upgrade`.
- **Fix:** Inspect `helm history grafana -n monitoring` and run `helm rollback grafana <last-deployed-rev> -n monitoring`.

### 4. Cross-Namespace Test Grafana Times Out Querying Prometheus

- **Cause:** `NetworkPolicy/restrict-prometheus-ingress` in `monitoring` is enforced by `kindnet` and blocks Pods outside `monitoring`.
- **Fix:** Apply a temporary scoped additive `NetworkPolicy` (`allow-restore-test-to-prometheus.yaml`) during isolated testing and delete it afterward.

### 5. `409 Conflict` When Applying Exported ConfigMap YAML

- **Cause:** `kubectl get cm -o yaml` includes `resourceVersion` and `uid`.
- **Fix:** Regenerate cleanly with `kubectl create configmap ... --from-file=... --dry-run=client -o yaml | kubectl apply -f -`.

### 6. Benign `501` on `/apis/quotas.grafana.app/.../usage` in Grafana 13 OSS Logs

- **Cause:** Quotas API is Enterprise/Cloud-only; the Grafana 13 UI still queries it when browsing folders.
- **Fix:** Harmless in Grafana OSS — ignore unless running Enterprise.

### 7. Diagnostic Commands

```bash
./scripts/status.sh
./scripts/validate.sh
./scripts/verify-backup.sh
kubectl get events -n monitoring --sort-by=.lastTimestamp
kubectl logs -n monitoring deploy/grafana --tail=50
```
