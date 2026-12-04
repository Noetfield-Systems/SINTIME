#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
test "$(git rev-parse --is-shallow-repository)" = false
test -z "$(git status --porcelain)"
test "$(git branch --show-current)" = main
git remote get-url origin | grep -E 'github.com[:/]Noetfield-Systems/WildCrew(\.git)?$'
if git remote get-url upstream >/dev/null 2>&1; then
  test "$(git remote get-url upstream)" = https://github.com/openclaw/openclaw.git
else
  git remote add upstream https://github.com/openclaw/openclaw.git
fi
pin=8c9b2cb02e839b61a73c9ed0c605fb02f49f51c7
git fetch --no-tags upstream refs/tags/v2026.12.2:refs/tags/upstream-v2026.12.2
test "$(git rev-parse 'refs/tags/upstream-v2026.12.2^{commit}')" = "$pin"
git show "$pin:LICENSE" | grep -q 'OpenClaw Foundation'
if git merge-base --is-ancestor "$pin" HEAD; then echo "Already imported"; exit 0; fi
git switch -c upstream/import-v2026.12.2
git merge --allow-unrelated-histories --no-ff "$pin" -m "Import pinned OpenClaw upstream with history"
git merge-base --is-ancestor "$pin" HEAD
test -f LICENSE
git push -u origin upstream/import-v2026.12.2
echo "Review the import branch, then merge without squash/rebase."
