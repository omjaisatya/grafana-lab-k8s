#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${1:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/backups/pre-v13-20261130}"

pass() { echo "[PASS] $*"; }
fail() { echo "[FAIL] $*" >&2; exit 1; }

echo "=== Verifying Grafana Backup: ${BACKUP_DIR} ==="
[[ -d "${BACKUP_DIR}" ]] || fail "Backup directory not found: ${BACKUP_DIR}"

# 1. Backup files exist
required_files=(
  "grafana.db"
  "grafana-data.tar.gz"
  "helm-values.yaml"
  "helm-release.yaml"
  "helm-manifest.yaml"
  "configmap-grafana.yaml"
  "configmap-grafana-dashboards.yaml"
  "pvc-grafana-data.yaml"
  "metadata.json"
  "SHA256SUMS"
)
for f in "${required_files[@]}"; do
  [[ -s "${BACKUP_DIR}/${f}" ]] || fail "Missing or empty backup file: ${f}"
done
[[ -d "${BACKUP_DIR}/provisioning" && -d "${BACKUP_DIR}/dashboards" ]] || fail "Missing provisioning/ or dashboards/ directory"
pass "All required backup files and directories exist"

# 2. Checksums and archive integrity
(cd "${BACKUP_DIR}" && sha256sum -c SHA256SUMS >/dev/null) || fail "SHA256SUMS verification failed"
tar_list=$(tar -tzf "${BACKUP_DIR}/grafana-data.tar.gz") || fail "Archive integrity check failed for grafana-data.tar.gz"
grep -q "^grafana.db$" <<< "${tar_list}" || fail "grafana.db missing inside grafana-data.tar.gz"
grep -q "^plugins/" <<< "${tar_list}" || fail "plugins/ missing inside grafana-data.tar.gz"
pass "SHA-256 checksums and tar.gz archive integrity verified"

# 3. SQLite database integrity & expected records
python3 - "${BACKUP_DIR}/grafana.db" <<'PYEOF'
import sqlite3, sys
db_path = sys.argv[1]
conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
res = conn.execute("PRAGMA integrity_check;").fetchall()
if res != [("ok",)]:
    raise SystemExit(f"SQLite integrity_check failed: {res}")
users = [r[0] for r in conn.execute("SELECT login FROM user ORDER BY id;").fetchall()]
if "admin" not in users or "viewer" not in users:
    raise SystemExit(f"Expected admin and viewer users in SQLite, got: {users}")
dash_count = conn.execute("SELECT COUNT(*) FROM dashboard WHERE is_folder = 0;").fetchone()[0]
if dash_count < 4:
    raise SystemExit(f"Expected >= 4 dashboards in SQLite, got: {dash_count}")
print(f"  SQLite OK: users={users}, dashboards={dash_count}")
conn.close()
PYEOF
pass "SQLite database integrity and schema records verified"

# 4. Backup metadata & original Grafana version
python3 - "${BACKUP_DIR}/metadata.json" <<'PYEOF'
import json, sys
m = json.load(open(sys.argv[1]))
assert m.get("original_app_version", "").startswith("12."), f"Unexpected app version: {m}"
assert m.get("original_chart") == "grafana-10.5.15", f"Unexpected chart: {m}"
assert m.get("original_image") == "docker.io/grafana/grafana:12.3.1", f"Unexpected image: {m}"
print(f"  Metadata OK: chart={m['original_chart']} app={m['original_app_version']} image={m['original_image']}")
PYEOF
pass "Backup metadata and original Grafana version verified"

# 5. Helm values backup check
grep -q "tag: 12.3.1" "${BACKUP_DIR}/helm-values.yaml" || fail "Original tag 12.3.1 missing in helm-values.yaml"
grep -q "existingClaim: grafana-data" "${BACKUP_DIR}/helm-values.yaml" || fail "existingClaim missing in helm-values.yaml"
grep -q "app_version: 12.3.1" "${BACKUP_DIR}/helm-release.yaml" || fail "app_version missing in helm-release.yaml"
pass "Helm values and release metadata verified"

echo "=== BACKUP VERIFICATION PASSED ==="
