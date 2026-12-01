#!/usr/bin/env bash
set -euo pipefail

NAMESPACE="monitoring"

echo "=== Kubectl Context ==="
kubectl config current-context

echo ""
echo "=== Helm Releases (${NAMESPACE}) ==="
helm list -n "${NAMESPACE}"

echo ""
echo "=== Pods (${NAMESPACE}) ==="
kubectl get pods -n "${NAMESPACE}" -o wide

echo ""
echo "=== Services (${NAMESPACE}) ==="
kubectl get svc -n "${NAMESPACE}"

echo ""
echo "=== PVCs & PVs (${NAMESPACE}) ==="
kubectl get pvc -n "${NAMESPACE}"
kubectl get pv

echo ""
echo "=== PrometheusRules & ServiceMonitors (${NAMESPACE}) ==="
kubectl get prometheusrule lab-monitoring-alerts -n "${NAMESPACE}"
kubectl get servicemonitor grafana -n "${NAMESPACE}"
