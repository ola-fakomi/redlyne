#!/usr/bin/env bash
# Prints the GitHub release notes for a version: its CHANGELOG.md section plus install steps.
# Usage: scripts/release-notes.sh 0.0.4
set -euo pipefail
version="${1#v}"
section=$(awk -v v="$version" '
  index($0, "## [" v "]") == 1 { found = 1; next }
  found && /^## \[/ { exit }
  found { print }
' CHANGELOG.md | sed -e '/^---$/d')
if [ -z "$(printf '%s' "$section" | tr -d '[:space:]')" ]; then
  echo "No CHANGELOG.md section for $version" >&2
  exit 1
fi
printf '%s\n' "$section"
cat <<NOTES

### Install

1. Download \`redlyne-v$version.zip\` below and unzip it.
2. Open \`chrome://extensions\` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.

Updating: unzip the new version over the old folder, then click reload on the Redlyne card.
NOTES
