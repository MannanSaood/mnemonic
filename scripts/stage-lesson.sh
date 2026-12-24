#!/usr/bin/env bash
# Copy one lesson's files from the working folder into the clean build copy (../mnemonic-ci).
# Usage: scripts/stage-lesson.sh <track>/<slug>
# The playground, test and glossary files are named by the lesson's playground.model.
set -e
id=$1; track=${id%%/*}; slug=${id#*/}
dst=$(realpath ../mnemonic-ci)
model=$(sed -n '/^playground:/,/^[a-z]/s/^  model: *//p' "content/$track/$slug.mdx" | head -1 | tr -d '"\r ')
[ -n "$model" ] || { echo "no playground.model in $id" >&2; exit 1; }
mkdir -p "$dst/content/$track" "$dst/content/glossary" "$dst/src/playgrounds/$model"
cp "content/$track/$slug.mdx" "$dst/content/$track/"
cp -r "src/playgrounds/$model/." "$dst/src/playgrounds/$model/"
cp "tests/$model.test.ts" "$dst/tests/"
for g in "$model" "$slug"; do [ -f "content/glossary/$g.yaml" ] && cp "content/glossary/$g.yaml" "$dst/content/glossary/"; done
echo "staged $id ($model)"
