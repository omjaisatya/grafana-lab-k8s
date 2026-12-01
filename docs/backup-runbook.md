# Backup Runbook

## Why a PVC Is Not a Backup

A `PersistentVolumeClaim` (`grafana-data`) is live primary storage, not point-in-time recovery. Grafana 13 mutates `grafana.db` in-place during Unified Storage migration, and `standard` StorageClass uses `ReclaimPolicy: Delete`.

## Critical SQLite WAL Rule

When `grafana.ini.database.wal: true` is enabled, recent writes (users, dashboards, settings) often remain inside `grafana.db-wal` even after Grafana stops. **Never copy `grafana.db` alone** — always copy `grafana.db`, `grafana.db-wal`, and `grafana.db-shm` together and run `PRAGMA wal_checkpoint(TRUNCATE)` on the backup copy.

## Controlled SQLite & Config Backup Procedure

1. **Create a protected backup directory (`backups/` is gitignored):**

   ```bash
   BACKUP_DIR="backups/pre-v13-$(date +%Y%m%d-%H%M%S)"
   mkdir -p "${BACKUP_DIR}"
   chmod 700 backups "${BACKUP_DIR}"
   ```

2. **Stop Grafana safely (zero writers):**

   ```bash
   kubectl scale deployment/grafana -n monitoring --replicas=0
   kubectl wait --for=delete pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=90s
   ```

3. **Record Helm values, manifests, ConfigMaps, PVC, and provisioning files:**

   ```bash
   helm list -n monitoring --filter '^grafana$' -o yaml > "${BACKUP_DIR}/helm-release.yaml"
   helm get values grafana -n monitoring > "${BACKUP_DIR}/helm-values.yaml"
   helm get values grafana -n monitoring --all > "${BACKUP_DIR}/helm-values-all.yaml"
   helm get manifest grafana -n monitoring > "${BACKUP_DIR}/helm-manifest.yaml"
   kubectl get configmap grafana -n monitoring -o yaml > "${BACKUP_DIR}/configmap-grafana.yaml"
   kubectl get configmap grafana-dashboards -n monitoring -o yaml > "${BACKUP_DIR}/configmap-grafana-dashboards.yaml"
   kubectl get pvc grafana-data -n monitoring -o yaml > "${BACKUP_DIR}/pvc-grafana-data.yaml"
   cp -r grafana/provisioning "${BACKUP_DIR}/provisioning"
   cp -r grafana/dashboards "${BACKUP_DIR}/dashboards"
   ```

4. **Mount `grafana-data` read-only via [grafana-backup-pod.yaml](../kubernetes/backup/grafana-backup-pod.yaml) and extract DB + WAL + plugins:**

   ```bash
   kubectl apply -f kubernetes/backup/grafana-backup-pod.yaml
   kubectl wait --for=condition=Ready pod/grafana-backup -n monitoring --timeout=60s
   kubectl exec -n monitoring pod/grafana-backup -- sh -c 'tar -czf - -C /backup-source grafana.db grafana.db-wal grafana.db-shm plugins 2>/dev/null || tar -czf - -C /backup-source grafana.db plugins' > "${BACKUP_DIR}/grafana-data-raw-wal.tar.gz"
   kubectl exec -n monitoring pod/grafana-backup -- cat /backup-source/grafana.db > "${BACKUP_DIR}/grafana.db"
   kubectl exec -n monitoring pod/grafana-backup -- cat /backup-source/grafana.db-wal > "${BACKUP_DIR}/grafana.db-wal" 2>/dev/null || true
   kubectl exec -n monitoring pod/grafana-backup -- cat /backup-source/grafana.db-shm > "${BACKUP_DIR}/grafana.db-shm" 2>/dev/null || true
   kubectl delete -f kubernetes/backup/grafana-backup-pod.yaml
   ```

5. **Scale Grafana back to `1` replica:**

   ```bash
   kubectl scale deployment/grafana -n monitoring --replicas=1
   kubectl wait --for=condition=Ready pod -l app.kubernetes.io/name=grafana -n monitoring --timeout=90s
   ```

6. **Checkpoint WAL into a clean self-contained `grafana.db` & `grafana-data.tar.gz`, generate `SHA256SUMS`, and verify with `./scripts/verify-backup.sh "${BACKUP_DIR}"`.**

## Recovery Time Objective (RTO)

- Backup window (stop → stream → restart): **~1–2 minutes** (Prometheus continues scraping uninterrupted).
