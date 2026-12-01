# Complete Project Running Guide

Everything you need to start, access, test, and operate this repository in one place.

---

## 1. Quick Access URLs & Credentials

| Service | URL | How It Is Exposed |
| --- | --- | --- |
| **Grafana 12.3.1** | **<http://127.0.0.1:30300>** | Always available via `kind` `NodePort 30300` (no `port-forward` needed) |
| **KubeMart MERN App** | **<http://127.0.0.1:8080>** | `kubectl port-forward` (`ClusterIP` service in `ecommerce` namespace) |
| **Prometheus UI** | **<http://127.0.0.1:9090>** | `kubectl port-forward` (`ClusterIP` service in `monitoring` namespace) |

### One-Command Port Forwarding (Recommended)

Run this whenever you want **KubeMart (`:8080`)** and **Prometheus (`:9090`)** open locally:

```bash
./scripts/port-forward.sh
```

*(Press `Ctrl+C` to stop forwarding.)*

### Individual `kubectl port-forward` Commands (If Needed Separately)

```bash
# KubeMart React + Express + MongoDB Storefront (open http://127.0.0.1:8080)
kubectl port-forward -n ecommerce svc/ecommerce-frontend 8080:80

# Prometheus Targets & Alerts UI (open http://127.0.0.1:9090)
kubectl port-forward -n monitoring svc/prometheus-kube-prometheus-prometheus 9090:9090
```

### Retrieve Grafana Passwords from Kubernetes Secrets

```bash
# Admin password (username: admin)
kubectl get secret grafana-admin-credentials -n monitoring -o jsonpath="{.data.admin-password}" | base64 -d ; echo

# Read-only Viewer password (username: viewer)
kubectl get secret grafana-viewer-credentials -n monitoring -o jsonpath="{.data.viewer-password}" | base64 -d ; echo
```

---

## 2. Everyday Operations & Health Checks

```bash
# 1. Confirm kubectl points to the kind cluster
kubectl config use-context kind-grafana-lab

# 2. Check all Pods, Services, Helm releases, and PVCs
./scripts/status.sh
kubectl get pods,svc,pvc -n ecommerce

# 3. Run full automated validation (Grafana 12.3.1, 16/16 targets UP, 5 dashboards, 10 alerts, RBAC)
./scripts/validate.sh

# 4. Generate sample MERN user registrations, logins, and orders for Grafana dashboards
./scripts/simulate-ecommerce-traffic.sh http://127.0.0.1:8080
```

### Grafana Dashboards (`http://127.0.0.1:30300` → Dashboards → Kubernetes Monitoring)

1. **1. Kubernetes Cluster Monitoring**
2. **2. Kubernetes Node Monitoring**
3. **3. Kubernetes Pod and Container Monitoring**
4. **4. Grafana Application Monitoring**
5. **5. MERN E-Commerce & Auth Monitoring**

---

## 3. Fresh Setup From Scratch (New Cluster)

1. **Create Secrets from committed templates (real Secret YAMLs are gitignored):**

   ```bash
   cp kubernetes/secrets/grafana-admin-secret.yaml.example kubernetes/secrets/grafana-admin-secret.yaml
   cp kubernetes/secrets/grafana-viewer-secret.yaml.example kubernetes/secrets/grafana-viewer-secret.yaml
   cp kubernetes/ecommerce/secrets/ecommerce-secrets.yaml.example kubernetes/ecommerce/secrets/ecommerce-secrets.yaml
   ```

   Edit all three Secret files with strong passwords and JWT secret.

2. **Create the `kind` cluster:**

   ```bash
   kind create cluster --config kubernetes/kind-config.yaml
   ```

3. **Install Prometheus + Grafana monitoring stack:**

   ```bash
   ./scripts/install.sh
   ```

4. **Build and load MERN images into `kind`:**

   ```bash
   docker build -t ecommerce-api:1.0.0 apps/ecommerce-api
   docker build -t ecommerce-frontend:1.1.0 apps/ecommerce-frontend
   docker pull mongo:7.0.15

   kind load docker-image ecommerce-api:1.0.0 --name grafana-lab
   kind load docker-image ecommerce-frontend:1.1.0 --name grafana-lab
   docker save mongo:7.0.15 | docker exec -i grafana-lab-control-plane ctr --namespace=k8s.io images import -
   ```

5. **Deploy the MERN E-Commerce stack:**

   ```bash
   kubectl apply -f kubernetes/ecommerce/namespace.yaml
   kubectl apply -f kubernetes/ecommerce/secrets/ecommerce-secrets.yaml
   kubectl apply -f kubernetes/ecommerce/mongodb-statefulset.yaml
   kubectl apply -f kubernetes/ecommerce/api-deployment.yaml
   kubectl apply -f kubernetes/ecommerce/frontend-deployment.yaml
   kubectl apply -f kubernetes/ecommerce/network-policies.yaml
   kubectl apply -f kubernetes/ecommerce/ecommerce-alerts.yaml
   ```

6. **Validate everything:**

   ```bash
   ./scripts/validate.sh
   ```

---

## 4. Backup, Upgrade & Rollback Quick Commands

```bash
# Verify the pre-v13 SQLite + plugin backup integrity
./scripts/verify-backup.sh
```

For full step-by-step SRE procedures, see:

- [Backup Runbook](backup-runbook.md)
- [Restore & Verification Runbook](restore-runbook.md)
- [Upgrade Runbook (12 → 13)](upgrade-runbook.md)
- [Rollback & Disaster Recovery Runbook](rollback-runbook.md)
- [Troubleshooting Guide](troubleshooting.md)
