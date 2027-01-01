#!/usr/bin/env bash
set -euo pipefail

EXPECTED_BASE="33816ad244c3a6e6c33dcb576599b1923793d9d4"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null || true)"

if [[ -z "$REPO_ROOT" || "$REPO_ROOT" != "$ROOT" ]]; then
  echo "Run this script only after the package has been overlaid onto the existing Git repository." >&2
  exit 1
fi
if [[ "$(git -C "$ROOT" branch --show-current)" != "main" ]]; then
  echo "Stopped: the current branch is not main." >&2
  exit 1
fi
if [[ "$(git -C "$ROOT" rev-parse HEAD)" != "$EXPECTED_BASE" ]]; then
  echo "Stopped: local main is not the audited package base. Reconcile changes first." >&2
  exit 1
fi

REMOTE_SHA="$(git -C "$ROOT" ls-remote origin refs/heads/main | awk 'NR==1 {print $1}')"
if [[ "$REMOTE_SHA" != "$EXPECTED_BASE" ]]; then
  echo "Stopped: GitHub main has changed since this package was prepared." >&2
  exit 1
fi

cd "$ROOT/apps/web"
npm test
cd "$ROOT"
git diff --check
git add -A
git diff --cached --check

if git diff --cached --quiet; then
  echo "No changes are staged; nothing to commit."
  exit 0
fi

if git diff --cached --name-only | grep -Eq '(^|/)\.env$|(^|/)\.env\.local$|(^|/)id_rsa$|\.pem$'; then
  echo "Stopped: a sensitive file appears staged. Review the index before continuing." >&2
  exit 1
fi

git diff --cached --stat
git commit -m "Prepare Neon Object Storage and accountability release"
git push origin main
LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_AFTER="$(git ls-remote origin refs/heads/main | awk 'NR==1 {print $1}')"
if [[ "$LOCAL_SHA" != "$REMOTE_AFTER" ]]; then
  echo "Remote verification failed: local $LOCAL_SHA, remote $REMOTE_AFTER" >&2
  exit 1
fi
printf 'GitHub main verified at %s\n' "$REMOTE_AFTER"
