# Post-Upgrade Validation Runbook

## Automated Validation

Run [validate.sh](../scripts/validate.sh) after upgrading to Grafana 13.x:

```bash
./scripts/status.sh
./scripts/validate.sh
```

## Validation Checklist & Observed Post-Upgrade State

| Item | Verification Method | Observed Result (`13.3.2`) |
| --- | --- | --- |
| **Grafana 13.x running** | `helm list -n monitoring` & `/api/health` | `grafana-14.6.1` (rev `7`), `version: 13.3.2`, `database: ok` |
| **Dashboards & Folders** | `GET /api/search?type=dash-db`, `GET /api/folders` | `4` dashboards in `Kubernetes Monitoring` (`cg5u4j1wpo9ogd`) |
| **Users & Permissions** | `GET /api/org/users`, auth checks | `admin` (`Admin`), `viewer` (`Viewer`); `viewer` `/api/org/users` → `403`, anon → `401` |
| **Prometheus Datasource** | `GET /api/datasources` & proxy query | `Prometheus` (`uid: prometheus`), `14/14` targets `UP` |
| **Alerting & Contact Points** | `/api/v1/provisioning/{policies,contact-points}`, `/api/v1/rules` | `policies.yaml` active, `email receiver`, all `6` `PrometheusRule` alerts `ok` |
| **Plugins** | `kubectl exec -n monitoring deploy/grafana -- grafana cli plugins ls` | `4` original apps + bundled `grafana-advisor-app @ 1.1.4` |
| **Provisioning Mounts** | `kubectl exec ... ls -la /etc/grafana/provisioning/*` | `datasources.yaml`, `dashboardproviders.yaml`, `policies.yaml`, `4` JSON dashboards |
| **Prometheus Metrics** | `up{job="grafana"}`, `grafana_build_info`, node/pod queries | `up{job="grafana"} == 1`, `version="13.3.2"`, node/pod/cAdvisor series healthy |
| **PVC Integrity** | `kubectl get pvc grafana-data -n monitoring` | `Bound` to original PV `pvc-439921d4-4fec-4f61-af7b-59c98215433d` |
| **Application Logs** | `kubectl logs -n monitoring deploy/grafana` | `All modules healthy`, `HTTP Server Listen`; OSS `501` on `/apis/quotas.grafana.app/.../usage` is benign |
