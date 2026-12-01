# Pre-Upgrade Assessment Runbook

Always inspect the live cluster read-only before planning or executing a major Grafana upgrade.

## Inspection Checklist

1. **Cluster & Tooling Versions:**

   ```bash
   kubectl config current-context
   kubectl version
   helm version
   ```

2. **Helm Releases, Values, and History:**

   ```bash
   helm list -n monitoring
   helm history grafana -n monitoring
   helm get values grafana -n monitoring
   helm get manifest grafana -n monitoring | grep -E "^(kind:|  name:)"
   ```

3. **Workloads, Storage, ConfigMaps, and Secrets:**

   ```bash
   kubectl get deploy,rs,pod,svc -n monitoring -l app.kubernetes.io/name=grafana -o wide
   kubectl get pvc,pv -n monitoring
   kubectl get storageclass
   kubectl get cm,secret -n monitoring
   ```

4. **Grafana Health, SQLite WAL State, Plugins, and Logs:**

   ```bash
   curl -s http://127.0.0.1:30300/api/health
   kubectl exec -n monitoring deploy/grafana -- ls -la /var/lib/grafana /var/lib/grafana/plugins
   kubectl exec -n monitoring deploy/grafana -- grafana cli plugins ls
   kubectl logs -n monitoring deploy/grafana --tail=40
   ```

5. **Prometheus Independence & Target Health:**

   ```bash
   kubectl get pods,svc -n monitoring -l app.kubernetes.io/name=prometheus
   ```

## Pre-Upgrade Baseline Captured Before v13 Migration

- **Cluster:** `kind-grafana-lab` (Kubernetes `v1.35.0`, Helm `v4.3.2`)
- **Grafana:** Chart `grafana-10.5.15` (rev `6`), App `12.3.1` (`docker.io/grafana/grafana:12.3.1`)
- **Database:** SQLite3 at `/var/lib/grafana/grafana.db` with `wal: true` (`grafana.db` `1.1M`, `grafana.db-wal` `4.0M`, `grafana.db-shm` `32K`)
- **PVC / PV:** `grafana-data` (`Bound`, `2Gi`, `RWO`, `standard`, `ReclaimPolicy: Delete`)
- **Plugins:** `grafana-exploretraces-app @ 2.2.1`, `grafana-lokiexplore-app @ 2.6.0`, `grafana-metricsdrilldown-app @ 2.5.1`, `grafana-pyroscope-app @ 2.3.1`
- **Inventory:** `4` dashboards, `1` folder (`Kubernetes Monitoring`), `2` users (`admin`, `viewer`), `0` teams, `1` datasource (`Prometheus`), `0` Grafana-managed alert rules, `6` `PrometheusRule` alerts, `1` contact point (`email receiver`), Prometheus `14/14` targets `UP`.
