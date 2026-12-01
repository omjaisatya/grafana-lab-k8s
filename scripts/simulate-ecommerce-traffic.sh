#!/usr/bin/env bash
set -euo pipefail

APP_URL="${1:-http://127.0.0.1:8080}"
EMAIL="demo-$(date +%s)@kubemart.local"
PASS="KubeMartPass123!"

echo "=== Generating MERN E-Commerce + Auth Traffic against ${APP_URL} ==="
reg_resp=$(curl -sf -X POST "${APP_URL}/api/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Demo Shopper\",\"email\":\"${EMAIL}\",\"password\":\"${PASS}\"}")
TOKEN=$(echo "${reg_resp}" | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
echo "Registered user: ${EMAIL}"

# 2 successful logins + 1 failed login for auth metrics
curl -sf -X POST "${APP_URL}/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASS}\"}" >/dev/null
curl -sf -X POST "${APP_URL}/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASS}\"}" >/dev/null
curl -s -X POST "${APP_URL}/api/auth/login" -H "Content-Type: application/json" -d "{\"email\":\"${EMAIL}\",\"password\":\"wrongpass\"}" >/dev/null || true

# Browse catalog
products_json=$(curl -sf "${APP_URL}/api/products")
PROD_IDS=$(echo "${products_json}" | python3 -c "import sys,json; ps=json.load(sys.stdin)['products']; print(ps[0]['_id'], ps[1]['_id'])")
read -r P1 P2 <<< "${PROD_IDS}"

# Place 2 authenticated orders
for pid in "${P1}" "${P2}"; do
  ord=$(curl -sf -X POST "${APP_URL}/api/orders" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer ${TOKEN}" \
    -d "{\"items\":[{\"productId\":\"${pid}\",\"quantity\":1}]}")
  echo "Order created: $(echo "${ord}" | python3 -c "import sys,json; o=json.load(sys.stdin)['order']; print(o['_id'], '$'+str(o['totalUsd']))")"
done

# Verify order history
curl -sf -H "Authorization: Bearer ${TOKEN}" "${APP_URL}/api/orders" | python3 -c "import sys,json; print('Order history count:', len(json.load(sys.stdin)['orders']))"
