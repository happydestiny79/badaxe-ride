#!/bin/bash
# Bad Axe paper route: push to GitHub Pages (https://happydestiny79.github.io/badaxe-ride/)
set -e
cd "$(dirname "$0")"
MSG="${*:-Update Bad Axe scene}"
if ! git diff --quiet HEAD -- || [ -n "$(git ls-files --others --exclude-standard)" ]; then
  git add -A
  git commit -m "$MSG"
fi
git pull --rebase --autostash -q origin main || true
git push -q origin main
echo "pushed: $(git log --oneline -1)"
echo "live:   https://happydestiny79.github.io/badaxe-ride/ (~30-60s to rebuild)"
