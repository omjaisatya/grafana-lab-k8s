#!/usr/bin/env bash
set -euo pipefail

NAMESPACE="monitoring"
GRAFANA_URL="http://127.0.0.1:30300"

pass() { echo "[PASS] $*"; }
fail() { echo "[FAIL] $*" >&2; exit 1; }

echo "=== Grafana 12 & MERN Stack Validation ==="

# 1. Helm releases healthy
for rel in prometheus grafana; do
  status=$(helm status "${rel}" -n "${NAMESPACE}" -o json | python3 -c "import sys,json; print(json.load(sys.stdin)['info']['status'])")
  [[ "${status}" == "deployed" ]] || fail "Helm release ${rel} status=${status}"
  pass "Helm release '${rel}' is deployed"
done

# 2. All Pods Ready
not_ready=$(kubectl get pods -n "${NAMESPACE}" --no-headers | awk '{split($2,a,"/"); if (a[1]!=a[2] || $3!="Running") print $1}')
[[ -z "${not_ready}" ]] || fail "Pods not ready: ${not_ready}"
pass "All Pods in '${NAMESPACE}' are Running and Ready"

# 3. PVCs Bound
unbound=$(kubectl get pvc -n "${NAMESPACE}" --no-headers | awk '$2!="Bound"{print $1}')
[[ -z "${unbound}" ]] || fail "Unbound PVCs: ${unbound}"
pass "All PVCs in '${NAMESPACE}' are Bound"

# 4. Grafana 12.x health check
health_json=$(curl -sf "${GRAFANA_URL}/api/health") || fail "Grafana /api/health unreachable at ${GRAFANA_URL}"
graf_ver=$(echo "${health_json}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['version'])")
graf_db=$(echo "${health_json}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['database'])")
[[ "${graf_ver}" == 12.* && "${graf_db}" == "ok" ]] || fail "Unexpected Grafana health: ${health_json}"
pass "Grafana ${graf_ver} is running (database=${graf_db})"

# 5. Grafana -> Prometheus datasource connectivity & targets UP
ADMIN_PASS=$(kubectl get secret grafana-admin-credentials -n "${NAMESPACE}" -o jsonpath='{.data.admin-password}' | base64 -d)

targets_summary=$(curl -sf -u "admin:${ADMIN_PASS}" "${GRAFANA_URL}/api/datasources/proxy/uid/prometheus/api/v1/targets" | python3 -c "
import sys, json
ts = json.load(sys.stdin)['data']['activeTargets']
down = [t['labels'].get('job') for t in ts if t['health'] != 'up']
print(len(ts), len(down), ','.join(down))
")
read -r total_targets down_count down_jobs <<< "${targets_summary}"
[[ "${total_targets}" -gt 0 && "${down_count}" -eq 0 ]] || fail "Targets check failed: total=${total_targets} down=${down_count} (${down_jobs})"
pass "Prometheus accessible via Grafana proxy; ${total_targets}/${total_targets} targets UP"

# 6. Node Exporter, kube-state-metrics, Grafana & MERN E-Commerce metrics present
for expr in "up{job=\"node-exporter\"} == 1" "up{job=\"kube-state-metrics\"} == 1" "up{job=\"grafana\"} == 1" "up{job=\"ecommerce-api\"} == 1"; do
  cnt=$(curl -sf -G -u "admin:${ADMIN_PASS}" --data-urlencode "query=${expr}" "${GRAFANA_URL}/api/datasources/proxy/uid/prometheus/api/v1/query" | python3 -c "import sys,json; print(len(json.load(sys.stdin)['data']['result']))")
  [[ "${cnt}" -ge 1 ]] || fail "Metric check failed for ${expr}"
  pass "Metric verified: ${expr}"
done

# 7. All 5 dashboards loaded
dash_count=$(curl -sf -u "admin:${ADMIN_PASS}" "${GRAFANA_URL}/api/search?type=dash-db" | python3 -c "
import sys, json
uids = {d['uid'] for d in json.load(sys.stdin)}
expected = {'k8s-cluster-monitoring','k8s-node-monitoring','k8s-pod-container-monitoring','grafana-app-monitoring','mern-ecommerce-monitoring'}
missing = expected - uids
if missing:
    raise SystemExit(f'Missing dashboards: {missing}')
print(len(expected))
")
pass "All ${dash_count} provisioned dashboards loaded in Grafana"

# 8. Alert rules evaluate cleanly
rule_count=$(curl -sf -u "admin:${ADMIN_PASS}" "${GRAFANA_URL}/api/datasources/proxy/uid/prometheus/api/v1/rules" | python3 -c "
import sys, json
gs = json.load(sys.stdin)['data']['groups']
target_groups = {'node-resources.rules','kubernetes-pods.rules','monitoring-stack.rules','ecommerce-app.rules'}
rules = [r for g in gs if g['name'] in target_groups for r in g['rules']]
unhealthy = [r['name'] for r in rules if r.get('health') != 'ok']
if len(rules) != 10 or unhealthy:
    raise SystemExit(f'Expected 10 healthy rules, got {len(rules)} unhealthy={unhealthy}')
print(len(rules))
")
pass "All ${rule_count} custom Prometheus alert rules evaluating (health=ok)"

# 9. RBAC least-privilege verification
[[ "$(kubectl auth can-i get pods -n "${NAMESPACE}" --as=system:serviceaccount:${NAMESPACE}:monitoring-viewer)" == "yes" ]] || fail "monitoring-viewer cannot get pods"
[[ "$(kubectl auth can-i get secrets -n "${NAMESPACE}" --as=system:serviceaccount:${NAMESPACE}:monitoring-viewer)" == "no" ]] || fail "monitoring-viewer should not access secrets"
pass "Least-privilege RBAC verified for monitoring-viewer"

echo "=== ALL VALIDATION CHECKS PASSED ==="
