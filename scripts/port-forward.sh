#!/usr/bin/env bash
set -euo pipefail

cleanup() {
  echo ""
  echo "Stopping port-forwards..."
  kill "${PF_APP:-}" "${PF_PROM:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "=================================================="
echo " KubeMart MERN + Grafana 13 Monitoring Stack"
echo "=================================================="
echo " Grafana UI (NodePort) : http://127.0.0.1:30300"
echo " KubeMart Storefront   : http://127.0.0.1:8080"
echo " Prometheus UI         : http://127.0.0.1:9090"
echo "=================================================="
echo "Press Ctrl+C to stop forwarding."
echo ""

kubectl port-forward -n ecommerce svc/ecommerce-frontend 8080:80 >/tmp/pf-kubemart.log 2>&1 &
PF_APP=$!

kubectl port-forward -n monitoring svc/prometheus-kube-prometheus-prometheus 9090:9090 >/tmp/pf-prometheus.log 2>&1 &
PF_PROM=$!

sleep 2
if ! kill -0 "${PF_APP}" 2>/dev/null; then
  echo "Warning: KubeMart port-forward (8080) exited. Log:"
  cat /tmp/pf-kubemart.log || true
fi
if ! kill -0 "${PF_PROM}" 2>/dev/null; then
  echo "Warning: Prometheus port-forward (9090) exited. Log:"
  cat /tmp/pf-prometheus.log || true
fi

wait
