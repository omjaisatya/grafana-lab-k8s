#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAMESPACE="monitoring"
PROM_CHART_VERSION="94.2.2"
GRAFANA_CHART_REF="oci://ghcr.io/grafana-community/helm-charts/grafana"
GRAFANA_CHART_VERSION="14.6.1"

for secret_name in grafana-admin-secret.yaml grafana-viewer-secret.yaml; do
  if [[ ! -f "${ROOT_DIR}/kubernetes/secrets/${secret_name}" ]]; then
    echo "ERROR: Missing ${ROOT_DIR}/kubernetes/secrets/${secret_name}" >&2
    echo "Copy from ${secret_name}.example and set strong passwords first." >&2
    exit 1
  fi
done

echo "[1/6] Adding and updating Helm repositories..."
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null 2>&1 || true
helm repo add grafana https://grafana.github.io/helm-charts >/dev/null 2>&1 || true
helm repo update

echo "[2/6] Applying namespace, secrets, storage, RBAC, and network policies..."
kubectl apply -f "${ROOT_DIR}/kubernetes/namespace.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/secrets/grafana-admin-secret.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/secrets/grafana-viewer-secret.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/storage/grafana-pvc.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/security/monitoring-viewer-rbac.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/security/network-policies.yaml"

echo "[3/6] Regenerating and applying Grafana dashboards ConfigMap..."
kubectl create configmap grafana-dashboards \
  --from-file="${ROOT_DIR}/grafana/dashboards/" \
  --namespace "${NAMESPACE}" \
  --dry-run=client -o yaml > "${ROOT_DIR}/kubernetes/configmaps/grafana-dashboards-configmap.yaml"
kubectl apply -f "${ROOT_DIR}/kubernetes/configmaps/grafana-dashboards-configmap.yaml"

echo "[4/6] Installing/applying kube-prometheus-stack (${PROM_CHART_VERSION})..."
helm upgrade --install prometheus prometheus-community/kube-prometheus-stack \
  --version "${PROM_CHART_VERSION}" \
  --namespace "${NAMESPACE}" \
  -f "${ROOT_DIR}/helm/prometheus-values.yaml" \
  --wait --timeout 5m

echo "[5/6] Applying Prometheus alerting rules..."
kubectl apply -f "${ROOT_DIR}/kubernetes/alerting/prometheus-alerts.yaml"

echo "[6/6] Installing/applying Grafana (${GRAFANA_CHART_VERSION})..."
helm upgrade --install grafana "${GRAFANA_CHART_REF}" \
  --version "${GRAFANA_CHART_VERSION}" \
  --namespace "${NAMESPACE}" \
  -f "${ROOT_DIR}/helm/grafana-values.yaml" \
  --wait --timeout 5m

echo "Installation complete. Run ./scripts/validate.sh to verify."
