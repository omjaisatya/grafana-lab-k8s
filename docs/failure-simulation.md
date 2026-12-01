# Failure Simulation Runbook

All 8 failure drills were tested inside the isolated `grafana-restore-test` namespace (or on disposable `/tmp` backup copies) without affecting production `monitoring` or the original backup.

| # | Scenario | Safe Simulation | Key Observation (`Events` / `Logs`) | Recovery & Verification |
| --- | --- | --- | --- | --- |
| 1 | **Pod crashes at startup** | `kubectl set env deploy/grafana-test GF_DATABASE_TYPE=invalid_db` | `CrashLoopBackOff`; `unknown database type: invalid_db` | Remove invalid env var (`GF_DATABASE_TYPE-`); verify `1/1 Running` |
| 2 | **Health check fails** | Patch `readinessProbe` path to `/api/nonexistent-health` | `0/1 Running`, `endpoints/grafana-test` → `<none>`, `Readiness probe failed` | Restore path `/api/health`; verify `1/1 Ready` and endpoint IP |
| 3 | **PVC unavailable** | Patch `claimName` to `grafana-data-missing` | `0/1 Pending`; `FailedScheduling: pvc "grafana-data-missing" not found` | Restore `claimName: grafana-data`; verify `1/1 Running` |
| 4 | **Corrupted backup** | Append bytes to `/tmp/corrupt-backup-sim/grafana-data.tar.gz` | `verify-backup.sh` failed: `Archive integrity check failed` | Discard corrupt copy; verify original backup passes `verify-backup.sh` |
| 5 | **Plugin fails to load** | Add unsigned `broken-lab-plugin/plugin.json` in `plugins/` | `Plugin validation failed: plugin 'broken-lab-plugin' has no signature` | Remove broken plugin dir, restart, verify `grafana cli plugins ls` |
| 6 | **DB migration fails** | `chmod 0444 /restore-target/grafana.db` on test PVC before `13.3.2` start | `CrashLoopBackOff`; `migration failed ... attempt to write a readonly database (8)` | Restore intact pre-upgrade backup via Scenario 8 |
| 7 | **Dashboards missing** | Apply empty `grafana-dashboards` ConfigMap, restart | `/api/health` = `200 ok`, **yet** `/api/search?type=dash-db` = `[]` | Re-apply `grafana-dashboards` from `dashboards/`, restart, verify `4` dashboards |
| 8 | **Rollback via backup** | Wipe test PVC `grafana.db*` + `plugins/`, extract `grafana-data.tar.gz`, `helm rollback grafana-test 1` | Rolled back to `grafana-10.5.15` (`12.3.1`) | Verify `/api/health` `12.3.1`, `4` dashboards, `admin` + `viewer`, `count(up) == 14` |
