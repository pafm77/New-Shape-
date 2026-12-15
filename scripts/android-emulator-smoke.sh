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
