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
    # Include only known process names and signals from native crash reports.
    # A previous image lost system_server after a UI activity closed.
    report_native_crashes() {
        timeout 10 adb logcat -b crash -d -v raw |
            grep -Eo 'Fatal signal [0-9]+|>>> (system_server|/system/bin/surfaceflinger|/system/bin/hw/[a-zA-Z0-9._-]+|com\.aistudio\.newshape\.kxmpzq\.sandbox(\.test)?) <<<' |
            tail -12 || true
    }

    # Wait for the package and activity managers, including after package replacement.
    # A service restart must not be mistaken for an app or account failure.
    wait_for_services() {
        local phase=$1 samples=$2 pid previous='' stable=0
        for i in {1..45}; do
            pid=$(timeout 5 adb shell pidof system_server 2>/dev/null | tr -d '\r' || true)
            if [[ "$pid" =~ ^[0-9]+$ && "$pid" == "$previous" ]] &&
               timeout 5 adb shell am get-current-user 2>/dev/null | tr -d '\r' | grep -Fxq 0 &&
               timeout 5 adb shell pm path android 2>/dev/null | grep -q '^package:'; then
                stable=$((stable + 1))
                if (( stable >= samples )); then break; fi
            else
                stable=0
            fi
            if [[ -n "$previous" && "$previous" != "$pid" ]]; then
                echo "::warning::Android system service restarted during $phase"
                report_native_crashes
            fi
            previous=$pid
            sleep 3
        done
        if (( stable < samples )); then
            echo "::error::Android services unavailable during $phase"
            exit 1
        fi
        adb shell 'set -e; iptables -C OUTPUT -j NS_TEST_EGRESS; ip6tables -C OUTPUT -j NS_TEST_EGRESS; iptables -C NS_TEST_EGRESS -j REJECT; ip6tables -C NS_TEST_EGRESS -j REJECT'
        echo "PASS: services and network isolation verified during $phase"
    }
    wait_for_services setup 10

    run_instrumentation() {
        local label=$1 expected=$2 result code=0
        shift 2
        result=$(timeout 240 adb shell am instrument -w "$@" \
            com.aistudio.newshape.kxmpzq.sandbox.test/androidx.test.runner.AndroidJUnitRunner) || code=$?
        if (( code != 0 )) || ! grep -Fxq "OK ($expected)" <<<"${result//$'\r'/}"; then
            echo "::error::Android instrumented test failed ($label)"
            # Never include raw logcat, exception messages or account values in CI.
            grep -Eo 'Process crashed|INSTRUMENTATION_FAILED|INSTRUMENTATION_ABORTED|OK \([0-9]+ tests?\)|[A-Za-z]+\.kt:[0-9]+|[A-Za-z]+(Exception|Error)' <<<"$result" | sort -u | head -15 || true
            timeout 10 adb logcat -b crash -d -t 120 | grep -Eo '[A-Za-z]+\.(kt|java):[0-9]+|[A-Za-z]+(Exception|Error)' | head -25 || true
            report_native_crashes
            adb logcat -d -v raw -s SandboxUpdate:I | grep -Ex 'activity-ready|pending-account-verified' || true
            return 1
        fi
        echo "PASS: $label ($expected)"
    }

    # Each job owns a fresh device. Never reinstall between the update and the tests.
    current=app/build/outputs/apk/debug/app-debug.apk
    initial=$current
    case "${NS_INSTALLATION:?}" in
        fresh) ;;
        update)
            initial=previous-sandbox/app/build/outputs/apk/debug/app-debug.apk
            if cmp -s "$initial" "$current"; then
                echo "::error::The two sandbox APKs must differ"
                exit 1
            fi ;;
        *) exit 2 ;;
    esac
    adb install --no-streaming -t "$initial"
    adb install --no-streaming -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
    status=0
    if [[ "$NS_INSTALLATION" == update ]]; then
        run_instrumentation 'pending trainer session before update' '1 test' \
            -e class com.example.SandboxUpdateTest -e nsPhase before
        adb shell am force-stop com.aistudio.newshape.kxmpzq.sandbox
        adb install --no-streaming -r -t "$current"
        wait_for_services update 8
        run_instrumentation 'pending trainer session after update' '1 test' \
            -e class com.example.SandboxUpdateTest -e nsPhase after || status=1
    else
        run_instrumentation 'fresh trainer sign-in' '1 test' \
            -e class com.example.SandboxUpdateTest -e nsPhase before || status=1
    fi
    wait_for_services regression 3
    run_instrumentation 'Firebase and bookings' '2 tests' \
        -e class com.example.SandboxFirebaseInstrumentedTest || status=1
    # Give each Compose activity its own instrumentation process. Never retry
    # an interrupted test or discard a failure when the next one passes.
    wait_for_services profiles 3
    run_instrumentation 'student achievement profiles' '1 test' \
        -e class 'com.example.StudentHomeAchievementsTest#medalsUseOnlyTheSelectedProfileAndLoadOnRequest' || status=1
    wait_for_services thresholds 3
    run_instrumentation 'student achievement thresholds' '1 test' \
        -e class 'com.example.StudentHomeAchievementsTest#allMedalThresholdsUseOnlyTheSelectedStudent' || status=1
    wait_for_services teardown 3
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
