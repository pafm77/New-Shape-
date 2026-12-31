#!/usr/bin/env bash
# Decides which CI jobs have to run, as name=true|false lines.
# BASE is the last commit that passed on this branch, not the previous push: a
# cancelled or failed run tested nothing. A job is skipped only when every changed
# file is one it never reads, so anything unknown runs.
set -euo pipefail
full="${FULL_CI:-false}"
known=true
if [[ -z "${BASE:-}" ]] || ! files=$(git diff --name-only --no-renames "$BASE" "$HEAD" 2>/dev/null); then known=false; files=''; fi

nobody='docs/|.*\.md$'
android_only='app/|gradle|build\.gradle|settings\.gradle'
needed() { # $1: the files this job never reads
  if [[ $full == true || $known == false ]]; then echo true
  elif [[ -n $files ]] && grep -qvE "^($nobody|$1)" <<<"$files"; then echo true
  else echo false; fi
}
echo "web=$(needed "$android_only|scripts/(android|verify-sandbox)")"
echo "data=$(needed "$android_only|scripts/(android|check-android|verify-sandbox)|web/(public|src/components)/")"
echo "android=$(needed 'web/|security/|firestore|firebase\.(test\.)?json')"
echo "full=$full"
