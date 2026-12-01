# Grafana 13 → Grafana 12 Safe Rollback Runbook

## Critical Warning

**Never run `helm rollback` alone after Grafana 13 has started.**

Grafana 13 runs an automatic **Unified Storage Migration** (`unifiedstorage_migration_log`) that moves folders and dashboards out of legacy relational tables into Unified Storage. If you roll back only the Helm release/image to Grafana 12 against a v13-migrated database:

- Grafana 12 will read stale legacy tables and ignore changes made in v13.
- Schema changes and leftover `grafana.db-wal` / v13 plugin files can cause startup failures or silent inconsistency.

**Always restore the verified pre-upgrade database backup (and compatible config/plugins) BEFORE starting Grafana 12.** Never overwrite your only pre-upgrade backup.

---

## Prerequisites

- Verified pre-upgrade backup directory (for example `backups/pre-v13-20261130/`) verified via `./scripts/verify-backup.sh`
- Temporary maintenance loader Pod manifest (`kubernetes/restore-test/grafana-restore-loader-pod.yaml` for test, or equivalent targeting `monitoring`)

---

## Step-by-Step Safe Rollback Procedure

*(Example variables below show `NAMESPACE=monitoring`, `RELEASE=grafana`, `BACKUP_DIR=backups/pre-v13-20261130`. Test in `grafana-restore-test` first!)*

### 1. Verify Backup Integrity Before Touching Anything

```bash
./scripts/verify-backup.sh "${BACKUP_DIR}"
```

### 2. Preserve Failed Deployment Logs & Events (Before Deleting Pod)

```bash
mkdir -p "${BACKUP_DIR}/rollback-evidence"
kubectl describe pod -l app.kubernetes.io/name=grafana -n "${NAMESPACE}" > "${BACKUP_DIR}/rollback-evidence/pod-describe.txt"
kubectl logs -n "${NAMESPACE}" deploy/"${RELEASE}" --all-containers=true > "${BACKUP_DIR}/rollback-evidence/grafana-v13.log" 2>&1 || true
kubectl logs -n "${NAMESPACE}" deploy/"${RELEASE}" --previous > "${BACKUP_DIR}/rollback-evidence/grafana-v13-previous.log" 2>&1 || true
```

### 3. Stop Grafana 13 Safely (Zero Database Writers)

```bash
kubectl scale deployment/"${RELEASE}" -n "${NAMESPACE}" --replicas=0
kubectl wait --for=delete pod -l app.kubernetes.io/name=grafana -n "${NAMESPACE}" --timeout=90s
```

### 4. Restore Pre-Upgrade SQLite Database & Compatible Plugins Into PVC

Mount the existing PVC using the temporary UID `472` loader Pod (never run Grafana 12 against v13 `grafana.db` / `-wal` / `-shm`):

```bash
kubectl apply -n "${NAMESPACE}" -f kubernetes/restore-test/grafana-restore-loader-pod.yaml
kubectl wait --for=condition=Ready pod/grafana-restore-loader -n "${NAMESPACE}" --timeout=60s

# Remove v13 SQLite DB/WAL/SHM and v13 plugins before extracting pre-upgrade backup
kubectl exec -n "${NAMESPACE}" pod/grafana-restore-loader -- sh -c 'rm -rf /restore-target/grafana.db* /restore-target/plugins'
cat "${BACKUP_DIR}/grafana-data.tar.gz" | kubectl exec -i -n "${NAMESPACE}" pod/grafana-restore-loader -- tar -xzf - -C /restore-target

# Confirm restored ownership and files, then remove loader Pod (preserving PVC)
kubectl exec -n "${NAMESPACE}" pod/grafana-restore-loader -- ls -lh /restore-target /restore-target/plugins
kubectl delete -n "${NAMESPACE}" pod/grafana-restore-loader
```

### 5. Restore Original ConfigMaps (If Modified During Upgrade)

Regenerate the ConfigMap cleanly from the backed-up `dashboards/` directory rather than applying raw exported metadata containing `resourceVersion`/`uid` (which causes `409 Conflict`):

```bash
kubectl create configmap grafana-dashboards \
  --from-file="${BACKUP_DIR}/dashboards/" \
  --namespace "${NAMESPACE}" \
  --dry-run=client -o yaml | kubectl apply -f -
```

### 6. Revert Helm Release to Original Chart & Pinned Grafana 12 Image (Starts Grafana 12)

Using `helm rollback <release> <pre-v13-revision> -n <namespace>` (or `helm upgrade` with original `grafana/grafana --version 10.5.15` and `${BACKUP_DIR}/helm-values.yaml`):

```bash
helm rollback "${RELEASE}" <pre-v13-revision> -n "${NAMESPACE}" --wait --timeout 5m
```

*(Wait for `replicas: 1` Pod readiness. Verify `helm list -n ${NAMESPACE}` shows `grafana-10.5.15` / `12.3.1`.)*

## 7. Validate All Original Resources

- Check `/api/health` returns `"version": "12.3.1"` and `"database": "ok"`.
- Verify all `4` dashboards, `Kubernetes Monitoring` folder, `admin` & `viewer` users, `Prometheus` datasource queries, alerting policies, and `4` original plugins.
- Confirm Prometheus remained running uninterrupted throughout rollback.

## Recovery Time & Known Limitations

- **Estimated Rollback RTO:** **~3–4 minutes** (scale down, restore ~20 MiB DB + plugins archive, `helm rollback`, Pod ready).
- **RPO:** Point-in-time of the pre-upgrade backup; any dashboards/users created *after* upgrading to v13 are not included in the pre-upgrade SQLite backup.
- **Limitation:** Never run Grafana 12 against a v13-migrated PVC without wiping `grafana.db*` and `plugins/` first.
