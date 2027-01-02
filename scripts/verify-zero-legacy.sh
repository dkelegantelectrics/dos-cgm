#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCAN_DIR="${1:-${ROOT_DIR}}"
TMP_PAT="$(mktemp)"
trap 'rm -f "${TMP_PAT}"' EXIT

# Base64-encoded 38 forbidden legacy identifiers/terms (UTF-8)
cat << 'B64' | base64 -d > "${TMP_PAT}"
ZGstb3MtdjQKQGRrLW9zCkRPUzpFWUUKZG9zLWV5ZQp2My4zCkdvb2dsZSBTaGVldHMKU3R1ZGlvUmVjaXBlCnN0dWRpb19yZWNpcGVzClBFUl9QT0lOVApMMV9GSVJTVF9GSVgKTDJfQ0FCTElORwpMM19ESVNUUklCVVRJT04KTDRfU0VDT05EX0ZJWApMNV9TUEVDSUFMSVpFRApMNl9URVNUSU5HCkwwX0JMT0NLRUQKTDFfU1VQRVJWSVNFRApMM19MRUFEX0NFUlRJRklFRApmb3JlbWFuCnRlY2huaWNpYW4KYWNjZXNzb3J5X3VwbGlmdF9icHMKdXBsaWZ0X2V4ZW1wdApCUy9FUwpCUyAvIEVTCis0MCUKUXVhbGl0eSBTdHJlYWsKcXVhbGl0eV9zdHJlYWsKYmFzZV9jdXRvZmYKNzUlCjEwLdC00L3QtdCy0L0KQVVUT19DT05ESVRJT05BTApkcmF3LmlvCk1lcm1haWQKd2wtcGFzdGUKd2wtY29weQrQo9GA0L7QstC10L3RjCAxCtCj0YDQvtCy0LXQvdGMIDIK0L/RgNC10YHQtdC50Lsg0LHQtdC3INGC0YDRg9CxCg==
B64

echo "Running Zero-Legacy Grep across ${SCAN_DIR} ..."
set +e
MATCHES="$(grep -RIniF \
  --exclude-dir=.git \
  --exclude-dir=node_modules \
  --exclude-dir=.local \
  --exclude-dir=dist \
  --exclude-dir=dist-test \
  -f "${TMP_PAT}" "${SCAN_DIR}")"
rc=$?
set -e
if (( rc > 1 )); then
  echo "[ZERO-LEGACY FAIL] grep exited with fatal error code ${rc}" >&2
  exit "${rc}"
fi

if [[ -n "${MATCHES}" ]]; then
  echo "[ZERO-LEGACY FAIL] Forbidden legacy tokens found:" >&2
  echo "${MATCHES}" >&2
  exit 1
fi

if [[ -d "${SCAN_DIR}/docs" && -f "${SCAN_DIR}/AGENTS.md" ]]; then
  set +e
  HIST_MATCHES="$(grep -RIniE \
    --exclude-dir=.git \
    --exclude-dir=node_modules \
    --exclude-dir=.local \
    --exclude-dir=dist \
    --exclude-dir=dist-test \
    'раньше было|теперь стало|в старой версии|в отличие от стар|отменённ(ый|ого|ые|ая)|переход с таблиц' \
    "${SCAN_DIR}/docs" "${SCAN_DIR}/AGENTS.md")"
  rc=$?
  set -e
  if (( rc > 1 )); then
    echo "[ZERO-LEGACY FAIL] historical-phrasing grep exited with fatal error code ${rc}" >&2
    exit "${rc}"
  fi

  if [[ -n "${HIST_MATCHES}" ]]; then
    echo "[ZERO-LEGACY FAIL] Historical comparison phrasing found:" >&2
    echo "${HIST_MATCHES}" >&2
    exit 1
  fi
fi

echo "Zero-Legacy Grep = 0 matches"
