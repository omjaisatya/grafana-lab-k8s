# Backup Verification & Isolated Restore Runbook

## 1. Automated Backup Verification

Run [verify-backup.sh](../scripts/verify-backup.sh) before any upgrade or restore:

```bash
./scripts/verify-backup.sh backups/pre-v13-20261130
```

It validates:

1. All required backup files and directories exist.
2. `SHA256SUMS` and `tar -tzf grafana-data.tar.gz` archive integrity.
3. SQLite `PRAGMA integrity_check` (`ok`) plus `admin`/`viewer` users and dashboards.
4. `metadata.json` (`original_chart`, `original_app_version`, `original_image`).
5. `helm-values.yaml` and `helm-release.yaml`.

## 2. Isolated Test Restore (`grafana-restore-test`)

Never restore over the live `monitoring` namespace during testing.

1. **Create isolated namespace, Secret, ConfigMaps, and PVC:**

   ```bash
   BACKUP_DIR="backups/pre-v13-20261130"
   kubectl apply -f kubernetes/restore-test/namespace.yaml
   sed 's/namespace: monitoring/namespace: grafana-restore-test/' kubernetes/secrets/grafana-admin-secret.yaml | kubectl apply -f -
   kubectl create configmap grafana-dashboards --from-file="${BACKUP_DIR}/dashboards/" -n grafana-restore-test --dry-run=client -o yaml | kubectl apply -f -
   kubectl apply -f kubernetes/restore-test/grafana-pvc.yaml
   ```

2. **Extract backup archive into the isolated PVC as UID `472`:**

   ```bash
   kubectl apply -f kubernetes/restore-test/grafana-restore-loader-pod.yaml
   kubectl wait --for=condition=Ready pod/grafana-restore-loader -n grafana-restore-test --timeout=60s
   cat "${BACKUP_DIR}/grafana-data.tar.gz" | kubectl exec -i -n grafana-restore-test pod/grafana-restore-loader -- tar -xzf - -C /restore-target
   kubectl delete -f kubernetes/restore-test/grafana-restore-loader-pod.yaml
   ```

3. **Install isolated Helm release (`ClusterIP`, no `ServiceMonitor`) & temporary scoped `NetworkPolicy`:**

   ```bash
   helm upgrade --install grafana-test grafana/grafana \
     --version 10.5.15 \
     --namespace grafana-restore-test \
     -f "${BACKUP_DIR}/helm-values.yaml" \
     -f kubernetes/restore-test/helm-override.yaml \
     --wait --timeout 3m
   kubectl apply -f kubernetes/restore-test/allow-restore-test-to-prometheus.yaml
   ```

4. **Verify restored instance via `kubectl port-forward -n grafana-restore-test svc/grafana-test 13300:80`:**
   - `/api/health` (`database: ok`)
   - All `4` dashboards, `admin` & `viewer` users, `Prometheus` datasource queries (`count(up)`), and alerting policies.

5. **Cleanup after testing:**

   ```bash
   kubectl delete -f kubernetes/restore-test/allow-restore-test-to-prometheus.yaml --ignore-not-found
   kubectl delete namespace grafana-restore-test --ignore-not-found
   ```
