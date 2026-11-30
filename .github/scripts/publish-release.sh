#!/usr/bin/env bash
set -euo pipefail

tag="v$(jq -er '.version' web/package.json)"
release=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" |
  jq -r --arg tag "$tag" '.[] | select(.tag_name == $tag) | if .draft then .target_commitish else "published" end')

if [[ "$release" == "published" ]]; then
  echo "$tag is already published."
  exit 0
fi

if [[ -n "$release" && "$release" != "$GITHUB_SHA" ]]; then
  echo "An existing draft for $tag targets a different revision." >&2
  exit 1
fi

ref=$(gh api "repos/$GITHUB_REPOSITORY/git/matching-refs/tags/$tag" |
  jq -r --arg ref "refs/tags/$tag" '.[] | select(.ref == $ref) | .ref')
if [[ -n "$ref" ]]; then
  tagged_sha=$(gh api "repos/$GITHUB_REPOSITORY/commits/$tag" --jq .sha)
  if [[ "$tagged_sha" != "$GITHUB_SHA" ]]; then
    echo "$tag already points to a different revision." >&2
    exit 1
  fi
fi

work=$(mktemp -d)
asset="$work/moviathorium-$tag.tar.gz"
gh run download "$GITHUB_RUN_ID" --repo "$GITHUB_REPOSITORY" --name github-pages --dir "$work/pages"
gzip -nc "$work/pages/artifact.tar" > "$asset"

if [[ -n "$release" ]]; then
  # Resume a draft left by an interrupted asset upload.
  gh release upload "$tag" "$asset" --repo "$GITHUB_REPOSITORY" --clobber
  gh release edit "$tag" --repo "$GITHUB_REPOSITORY" --draft=false
else
  printf '[Open Moviathorium](%s)\n' "$PAGE_URL" > "$work/notes.md"
  gh release create "$tag" "$asset" --repo "$GITHUB_REPOSITORY" \
    --target "$GITHUB_SHA" --title "Moviathorium $tag" \
    --notes-file "$work/notes.md" --generate-notes
fi
