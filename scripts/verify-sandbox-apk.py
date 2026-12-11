import sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
ns = "{http://schemas.android.com/apk/res/android}"
app = root.find("application")
assert root.get("package") == "com.aistudio.newshape.kxmpzq.sandbox"
assert app is not None
assert app.get(ns+"name") in (".SandboxApplication", "com.example.SandboxApplication")
assert app.get(ns+"allowBackup") == "false"
assert app.get(ns+"debuggable") == "true"
assert app.get(ns+"networkSecurityConfig") is not None
assert all(p.get(ns+"name") != "com.google.firebase.provider.FirebaseInitProvider" for p in app.findall("provider"))
print("PASS: APK sandbox identity, Application, backup, debug, network policy and no FirebaseInitProvider")
