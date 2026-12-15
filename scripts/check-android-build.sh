#!/usr/bin/env bash
# Run only the two existing sandbox target combinations.
set -euo pipefail
case "${1:-}" in
  unit) target=:app:testDebugUnitTest ;;
  device) target=:app:assembleDebugAndroidTest ;;
  *) exit 2 ;;
esac
log="$(mktemp "${RUNNER_TEMP:?}/ns-android.XXXXXX")"
build() {
  bash ./gradlew :app:assembleDebug "$target" --no-daemon 2>&1 | tee "$log"
}
if build; then exit 0; fi
if grep -Eq 'Received status code 429 from server|Plugin .* was not found in any of the following sources:' "$log"; then
  echo "::warning::Dependency resolution failed; retrying the same build once after 20 seconds"
  sleep 20
  if build; then exit 0; fi
fi
# Include location and category only. Do not copy raw diagnostic text, user
# data, paths outside the source tree or environment values into annotations.
python3 - "$log" <<'PY'
import re
import sys

categories = ("Unresolved reference", "Cannot infer", "Argument type mismatch",
              "No value passed", "None of the following", "Return type mismatch",
              "Cannot access", "Type mismatch", "Syntax error", "Cannot smart cast",
              "Smart cast", "Only safe", "Overload resolution", "Assignment type mismatch")
with open(sys.argv[1], errors="replace") as log:
    for line in log:
        source = re.search(r"^e: .*?/(app/src/[\w/]+\.kt):(\d+):(\d+)(.*)", line)
        task = re.search(r"^> Task (:app:\w+) FAILED", line)
        if source:
            path, row, column, diagnostic = source.groups()
            label = next((name for name in categories if name in diagnostic), "Kotlin")
            print(f"::error file={path},line={row},col={column}::{label}")
        elif task:
            print(f"::error::Gradle {task[1]} failed")
PY
exit 1
