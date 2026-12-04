"""Preserve upstream Git ancestry with resumable fast-forward checkpoints."""
import subprocess
PIN="8c9b2cb02e839b61a73c9ed0c605fb02f49f51c7"
REF="refs/heads/upstream/pinned-history"
UP="https://github.com/openclaw/openclaw.git"
def git(*args):
    return subprocess.check_output(["git",*args],text=True).strip()
def run(*args):
    subprocess.run(["git",*args],check=True)
def remote():
    result=git("ls-remote","origin",REF)
    return result.split()[0] if result else ""
assert git("rev-parse","--is-shallow-repository")=="false"
if "upstream" not in git("remote").splitlines(): run("remote","add","upstream",UP)
assert git("remote","get-url","upstream")==UP
run("fetch","--no-tags","upstream","refs/tags/v2026.12.2:refs/tags/upstream-v2026.12.2")
assert git("rev-parse","refs/tags/upstream-v2026.12.2^{commit}")==PIN
assert "OpenClaw Foundation" in git("show",PIN+":LICENSE")
commits=git("rev-list","--first-parent","--reverse",PIN).splitlines()
head=remote()
last=commits.index(head) if head else -1
step=1000
while last<len(commits)-1:
    nxt=min(last+step,len(commits)-1)
    target=commits[nxt]
    r=subprocess.run(["git","-c","http.version=HTTP/1.1","push","origin",target+":"+REF])
    if r.returncode==0 or remote()==target:
        last=nxt
        print(f"Upstream checkpoint {last+1}/{len(commits)}",flush=True)
    else:
        if step==1: raise SystemExit("Checkpoint failed; existing ancestry retained")
        step=max(1,step//2)
assert remote()==PIN
run("switch","-c","upstream/import-v2026.12.2")
run("merge","--allow-unrelated-histories","--no-ff",PIN,"-m","Import pinned OpenClaw upstream with history")
run("merge-base","--is-ancestor",PIN,"HEAD")
run("push","origin","HEAD:refs/heads/upstream/import-v2026.12.2")
