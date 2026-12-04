"""Narrow downstream presentation patch against pinned upstream."""
import pathlib, plistlib, subprocess, sys
root=pathlib.Path(sys.argv[1]).resolve()
pin="8c9b2cb02e839b61a73c9ed0c605fb02f49f51c7"
if subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()!=pin:
    raise SystemExit("Unexpected upstream revision")
def replace(path,pairs):
    p=root/path
    s=p.read_text()
    for old,new in pairs:
        if s.count(old)!=1: raise SystemExit(f"Unexpected source match: {path}: {old}")
        s=s.replace(old,new)
    p.write_text(s)
native="apps/macos/Sources/OpenClaw/"
replace(native+"AppProfile.swift",[
    ("static let current = Self(environment: ProcessInfo.processInfo.environment)",
     'static let current = Self(environment: ProcessInfo.processInfo.environment.merging(["OPENCLAW_PROFILE": "wildcrew"]) { _, profile in profile })')
])
replace(native+"AboutSettings.swift",[
    ('Text("OpenClaw")','Text("WildCrew")'),
    ('Text("The AI that really does things.")','Text("Your agents. Your machine. Your rules.")'),
    ('Text("© 2026 OpenClaw Foundation — MIT License.")','Text("Derived from OpenClaw — © 2026 OpenClaw Foundation, MIT License.")'),
    ('https://github.com/openclaw/openclaw','https://github.com/Noetfield-Systems/WildCrew'),
])
p=root/(native+"Resources/Info.plist")
with p.open("rb") as f: info=plistlib.load(f)
info["CFBundleName"]="WildCrew"
info["CFBundleDisplayName"]="WildCrew"
info["CFBundleIdentifier"]="com.wildcrew.desktop.debug"
info.pop("CFBundleURLTypes",None)
info.setdefault("LSEnvironment",{})["OPENCLAW_PROFILE"]="wildcrew"
with p.open("wb") as f: plistlib.dump(info,f,sort_keys=False)
replace("ui/index.html",[("<title>OpenClaw Control</title>","<title>WildCrew</title>")])
p=root/"ui/src/styles/base.css"
s=p.read_text()
for old,new in [
    ("--accent: #ff5c5c;","--accent: #80aaff;"),
    ("--accent-hover: #ff7070;","--accent-hover: #9cbbff;"),
    ("--accent-muted: #ff5c5c;","--accent-muted: #80aaff;"),
    ("rgba(255, 92, 92, 0.1)","rgba(128, 170, 255, 0.1)"),
    ("rgba(255, 92, 92, 0.2)","rgba(128, 170, 255, 0.2)"),
    ("--accent: #bd4531;","--accent: #2857a8;")
]:
    if old not in s: raise SystemExit("Unexpected palette source: "+old)
    s=s.replace(old,new,1)
p.write_text(s)
print("Applied native product patch; preserved upstream protocol and attribution")
