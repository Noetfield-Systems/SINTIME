#!/usr/bin/env bash
set -euo pipefail
test "$#" = 1
tag="$1"
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
test -z "$(git status --porcelain)"
test "$(git branch --show-current)" = main
git merge-base --is-ancestor 8c9b2cb02e839b61a73c9ed0c605fb02f49f51c7 HEAD
test "$(git remote get-url upstream)" = https://github.com/openclaw/openclaw.git
git fetch --no-tags upstream "refs/tags/$tag:refs/tags/upstream-$tag"
git switch -c "upstream/sync-$tag"
git merge --no-ff "refs/tags/upstream-$tag" -m "Merge OpenClaw $tag"
echo "Run tests, review, push and merge without squash."
