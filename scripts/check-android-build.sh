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
  bash ./gradlew :app:assembleDebug "$target" --no-daemon --stacktrace "$@" 2>&1 | tee "$log"
}
# Only dependency resolution can trigger another attempt. The log is
# replaced on every build so a subsequent compiler or test failure stops it.
dependency_failure() {
  if grep -Fq 'Received status code 429 from server' "$log"; then
    echo "Dependency rate limit"
  elif grep -Eq 'Plugin .* was not found in any of the following sources:' "$log"; then
    echo "Plugin resolution"
  else
    return 1
  fi
}
if build; then exit 0; fi
if reason=$(dependency_failure); then
  echo "::warning::$reason failed. Retrying after 20 seconds"
  sleep 20
  if build --max-workers=2; then exit 0; fi
  if reason=$(dependency_failure); then
    echo "::warning::$reason failed. Final retry after 75 seconds"
    sleep 75
    if build --max-workers=1; then exit 0; fi
  fi
fi
if reason=$(dependency_failure); then
  echo "::error::$reason still failing after three attempts"
fi
# Include location and category only. Do not copy raw diagnostic text, user
# data, paths outside the source tree or environment values into annotations.
python3 - "$log" "$1" <<'PY'
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

categories = ("Unresolved reference", "Cannot infer", "Argument type mismatch",
              "No value passed", "None of the following", "Return type mismatch",
              "Cannot access", "Type mismatch", "Syntax error", "Cannot smart cast",
              "Smart cast", "Only safe", "Overload resolution", "Assignment type mismatch")
seen = set()
def report(label):
    if label not in seen and len(seen) < 14:
        seen.add(label)
        print(f"::error::{label}")

if sys.argv[2] == "unit":
    for path in sorted(Path("app/build/test-results/testDebugUnitTest").glob("TEST-*.xml")):
        try:
            cases = ET.parse(path).iter("testcase")
        except (ET.ParseError, OSError):
            continue
        for case in cases:
            if case.find("failure") is None and case.find("error") is None:
                continue
            cls, method = case.get("classname", ""), case.get("name", "")
            if (re.fullmatch(r"com\.example\.(?:[A-Za-z0-9_]+\.)*[A-Za-z0-9_]+Test", cls)
                    and re.fullmatch(r"[A-Za-z0-9_]{1,120}", method)):
                report(f"Android test {cls}.{method} failed")

with open(sys.argv[1], errors="replace") as log:
    for line in log:
        source = re.search(r"^e: .*?/(app/src/[\w/]+\.kt):(\d+):(\d+)(.*)", line)
        task = re.search(r"^> Task (:app:\w+) FAILED", line)
        if source:
            path, row, column, diagnostic = source.groups()
            label = next((name for name in categories if name in diagnostic), "Kotlin")
            print(f"::error file={path},line={row},col={column}::{label}")
        elif task:
            report(f"Gradle {task[1]} failed")
        if "D8:" in line or "ERROR:" in line or "Caused by:" in line or "origin:" in line:
            for name in re.findall(r"/com/example/([a-zA-Z0-9_/$-]{1,210}\.class)", line):
                report("Android class " + name)
            for name in re.findall(r"\b([A-Za-z0-9_]{2,60}(?:Error|Exception))\b", line):
                report("Android build " + name)
        for cause in ("File name too long", "Method too large", "Method code too large",
                      "Java heap space", "No space left", "defined multiple times",
                      "Stack map", "StackMap", "Invalid bytecode", "too many references",
                      "Type inference", "Invoke-custom", "Default interface methods",
                      "Received status code 429", "Plugin resolution", "Unsupported class file"):
            if cause.lower() in line.lower():
                report(cause)
PY
exit 1
