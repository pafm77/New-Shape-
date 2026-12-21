#!/usr/bin/env bash
# CI-only; fresh virtual Android device; no host firewall changes.
set -euo pipefail
export ANDROID_SERIAL=emulator-5554
adb root
adb wait-for-device
test "$(adb shell id -u | tr -d '\r')" = "0"
# Install dedicated egress gate before application installation or execution.
# Fail closed: no remote IPv4 or IPv6 traffic permitted from the virtual device.
adb shell 'set -e; iptables -N NS_TEST_EGRESS; iptables -A NS_TEST_EGRESS -o lo -j ACCEPT; iptables -A NS_TEST_EGRESS -d 10.0.2.2 -p tcp -m multiport --dports 8085,9099 -j ACCEPT; iptables -A NS_TEST_EGRESS -j REJECT; iptables -I OUTPUT 1 -j NS_TEST_EGRESS'
adb shell 'set -e; ip6tables -N NS_TEST_EGRESS; ip6tables -A NS_TEST_EGRESS -o lo -j ACCEPT; ip6tables -A NS_TEST_EGRESS -j REJECT; ip6tables -I OUTPUT 1 -j NS_TEST_EGRESS'
adb shell 'set -e; iptables -C OUTPUT -j NS_TEST_EGRESS; ip6tables -C OUTPUT -j NS_TEST_EGRESS; iptables -C NS_TEST_EGRESS -o lo -j ACCEPT; iptables -C NS_TEST_EGRESS -d 10.0.2.2 -p tcp -m multiport --dports 8085,9099 -j ACCEPT; iptables -C NS_TEST_EGRESS -j REJECT; ip6tables -C NS_TEST_EGRESS -o lo -j ACCEPT; ip6tables -C NS_TEST_EGRESS -j REJECT'
adb shell 'iptables -S NS_TEST_EGRESS && ip6tables -S NS_TEST_EGRESS'

# Both APK manifests have already passed verify-sandbox-apk.py. Never uninstall
# between phases. Only emit the test outcome, not the UI tree or account details.
if [[ "${NS_ANDROID_API:?}" == 37 ]]; then
    # sys.boot_completed can already be set while system_server is restarting.
    # Require the package service to respond twice and recheck both egress gates.
    ready=0
    for i in {1..45}; do
        if timeout 5 adb shell pm path android 2>/dev/null | grep -q '^package:'; then
            ready=$((ready + 1))
            if (( ready == 2 )); then break; fi
        else
            ready=0
        fi
        sleep 2
    done
    if (( ready != 2 )); then
        echo "::error::Android package manager unavailable before install"
        exit 1
    fi
    adb shell 'set -e; iptables -C OUTPUT -j NS_TEST_EGRESS; ip6tables -C OUTPUT -j NS_TEST_EGRESS; iptables -C NS_TEST_EGRESS -j REJECT; ip6tables -C NS_TEST_EGRESS -j REJECT'
    echo "PASS: package manager ready and network isolation verified"

    run_instrumentation() {
        local label=$1 expected=$2 result code=0
        shift 2
        result=$(timeout 240 adb shell am instrument -w "$@" \
            com.aistudio.newshape.kxmpzq.sandbox.test/androidx.test.runner.AndroidJUnitRunner) || code=$?
        if (( code != 0 )) || ! grep -Fxq "OK ($expected)" <<<"${result//$'\r'/}"; then
            echo "::error::Android instrumented test failed ($label)"
            # Never include raw logcat, exception messages or account values in CI.
            grep -Eo 'Process crashed|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED|OK \([0-9]+ tests?\)|[A-Za-z]+\.kt:[0-9]+|[A-Za-z]+(Exception|Error)' <<<"$result" | sort -u | head -15 || true
            adb logcat -b crash -d -t 120 | grep -Eo '[A-Za-z]+\.(kt|java):[0-9]+|[A-Za-z]+(Exception|Error)|Fatal signal [0-9]+' | head -25 || true
            adb logcat -d -v raw -s SandboxUpdate:I | grep -Ex 'activity-ready|pending-account-verified' || true
            return 1
        fi
        echo "PASS: $label ($expected)"
    }

    # Copy each APK completely before invoking the Android 17 package manager.
    if cmp -s previous-sandbox/app/build/outputs/apk/debug/app-debug.apk app/build/outputs/apk/debug/app-debug.apk; then
        echo "::error::The two sandbox APKs must differ"
        exit 1
    fi
    adb install --no-streaming -t previous-sandbox/app/build/outputs/apk/debug/app-debug.apk
    adb install --no-streaming -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
    run_instrumentation 'pending trainer session before update' '1 test' \
        -e class com.example.SandboxUpdateTest -e nsPhase before
    adb install --no-streaming -r -t app/build/outputs/apk/debug/app-debug.apk
    status=0
    run_instrumentation 'pending trainer session after update' '1 test' \
        -e class com.example.SandboxUpdateTest -e nsPhase after || status=1
    # Keep the upgraded installation for these tests instead of reinstalling via Gradle.
    run_instrumentation 'Firebase and bookings' '2 tests' \
        -e class com.example.SandboxFirebaseInstrumentedTest || status=1
    run_instrumentation 'student achievements' '2 tests' \
        -e class com.example.StudentHomeAchievementsTest || status=1
    exit "$status"
fi

# Restrict to the known test package and synthetic instrumentation tests.
if bash ./gradlew :app:connectedDebugAndroidTest --no-daemon -Pandroid.testInstrumentationRunnerArguments.class=com.example.SandboxFirebaseInstrumentedTest,com.example.StudentHomeAchievementsTest; then exit 0; fi
# Surface the first test source location, without logging any assertion values.
python3 - <<'CHECK'
from pathlib import Path
import re
import xml.etree.ElementTree as ET

for report in Path('app/build/outputs/androidTest-results/connected').rglob('TEST-*.xml'):
    for case in ET.parse(report).iter('testcase'):
        for failure in [*case.findall('failure'), *case.findall('error')]:
            hit = re.search(r'\b(SandboxFirebaseInstrumentedTest|StudentHomeAchievementsTest)\.kt:(\d+)\b',
                            failure.text or '')
            if hit:
                print(f'::error file=app/src/androidTest/java/com/example/{hit[1]}.kt,line={hit[2]}::Android instrumentation')
CHECK
exit 1
