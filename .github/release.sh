#!/bin/bash
# Puts the plugin's own files from this commit on the "release" branch, as one new commit on top of the last release.
# The tests, this workflow and the old control page stay out. Never rewrites the branch, so FPP can always update.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
sha=$(git rev-parse HEAD)

if [ "$(git ls-remote origin refs/heads/main | cut -f1)" != "$sha" ]; then
  echo "main has moved on. The run for the newer commit decides what is released."
  exit 0
fi

export GIT_INDEX_FILE=$(mktemp -u)
git read-tree --empty
git ls-tree -r "$sha" -- pluginInfo.json menu.inc scripts fpp-window-lights/README.md fpp-window-lights/index.php fpp-window-lights/app fpp-window-lights/scripts | git update-index --index-info
tree=$(git write-tree)

last=$(git ls-remote origin refs/heads/release | cut -f1)
if [ -n "$last" ]; then
  git fetch --quiet origin "$last"
  if [ "$(git rev-parse "$last^{tree}")" = "$tree" ]; then
    echo "The plugin's files are the same as in the last release."
    exit 0
  fi
fi

export GIT_AUTHOR_NAME="github-actions[bot]" GIT_AUTHOR_EMAIL="41898282+github-actions[bot]@users.noreply.github.com"
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
new=$(git commit-tree "$tree" ${last:+-p "$last"} -m "$(git log -1 --format=%s "$sha")" -m "Tested build of main at $sha")
git push origin "$new:refs/heads/release"
