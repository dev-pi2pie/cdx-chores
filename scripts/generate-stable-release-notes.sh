#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Generate stable release notes from a git range.

Usage:
  scripts/generate-stable-release-notes.sh \
    [--mode <commit|pr|hybrid>] \
    [--offline] \
    --range <git-range> \
    --current-tag <tag> \
    [--previous-tag <tag>] \
    [--repository <owner/repo>] \
    [--fallback-login <@login>]

Examples:
  scripts/generate-stable-release-notes.sh \
    --mode commit \
    --range "abc123..def456" \
    --current-tag "v1.2.3" \
    --previous-tag "v1.2.2" \
    --repository "<owner>/<repo>"
  scripts/generate-stable-release-notes.sh \
    --mode pr \
    --range "abc123..def456" \
    --current-tag "v1.2.3" \
    --repository "<owner>/<repo>"
  scripts/generate-stable-release-notes.sh \
    --mode hybrid \
    --offline \
    --range "abc123..def456" \
    --current-tag "v1.2.3" \
    --repository "<owner>/<repo>"
  scripts/generate-stable-release-notes.sh \
    --mode commit \
    --range "abc123..def456" \
    --current-tag "v1.2.3" \
    --fallback-login "@your-account-name"

Notes:
  - --offline uses local Git data and still uses the repository for the compare link.
  - GitHub login/PR resolution uses GitHub REST API via curl+jq.
  - Set GH_TOKEN or GITHUB_TOKEN to avoid low unauthenticated API rate limits.
EOF
}

MODE="commit"
OFFLINE=false
RELEASE_RANGE=""
CURRENT_TAG=""
PREVIOUS_TAG=""
REPOSITORY=""
FALLBACK_LOGIN=""

while [ $# -gt 0 ]; do
  case "$1" in
    --mode)
      MODE="${2:-}"
      shift 2
      ;;
    --offline)
      OFFLINE=true
      shift
      ;;
    --range)
      RELEASE_RANGE="${2:-}"
      shift 2
      ;;
    --current-tag)
      CURRENT_TAG="${2:-}"
      shift 2
      ;;
    --previous-tag)
      PREVIOUS_TAG="${2:-}"
      shift 2
      ;;
    --repository)
      REPOSITORY="${2:-}"
      shift 2
      ;;
    --fallback-login)
      FALLBACK_LOGIN="${2:-}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ -z "$RELEASE_RANGE" ] || [ -z "$CURRENT_TAG" ]; then
  echo "Both --range and --current-tag are required." >&2
  usage >&2
  exit 1
fi

if [ "$MODE" != "commit" ] && [ "$MODE" != "pr" ] && [ "$MODE" != "hybrid" ]; then
  echo "Invalid --mode: $MODE (expected: commit, pr, or hybrid)" >&2
  usage >&2
  exit 1
fi

if [ "$OFFLINE" = true ]; then
  export GIT_NO_LAZY_FETCH=1
  if ! git rev-parse --show-toplevel >/dev/null 2>&1; then
    echo "Run --offline from inside the Git checkout whose history you want to preview." >&2
    exit 1
  fi
fi

ORIGIN_REPOSITORY=""
if [ -z "$REPOSITORY" ] || [ "$OFFLINE" = true ]; then
  ORIGIN_URL=$(git config --get remote.origin.url 2>/dev/null || true)
  if [[ "$ORIGIN_URL" =~ ^(https?|git|ssh)://([^/@]+@)?github\.com/(.+)$ ]]; then
    ORIGIN_REPOSITORY="${BASH_REMATCH[3]}"
  elif [[ "$ORIGIN_URL" =~ ^([^/@:]+@)?github\.com:(.+)$ ]]; then
    ORIGIN_REPOSITORY="${BASH_REMATCH[2]}"
  fi
  ORIGIN_REPOSITORY="${ORIGIN_REPOSITORY%/}"
  ORIGIN_REPOSITORY="${ORIGIN_REPOSITORY%.git}"
  if [[ ! "$ORIGIN_REPOSITORY" =~ ^[[:alnum:]_.-]+/[[:alnum:]_.-]+$ ]]; then
    ORIGIN_REPOSITORY=""
  fi
fi

if [ -z "$REPOSITORY" ]; then
  REPOSITORY="$ORIGIN_REPOSITORY"
elif [ "$OFFLINE" = true ] && [ -n "$ORIGIN_REPOSITORY" ] &&
  ! printf '%s\n' "$ORIGIN_REPOSITORY" | grep -Fxiq -- "$REPOSITORY"; then
  printf 'In offline mode, --repository must match the GitHub origin (%s).\n' "$ORIGIN_REPOSITORY" >&2
  exit 1
fi

if [ -n "$FALLBACK_LOGIN" ] && [[ "$FALLBACK_LOGIN" != @* ]]; then
  FALLBACK_LOGIN="@$FALLBACK_LOGIN"
fi

TMP_DIR=$(mktemp -d)
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

if [[ "$CURRENT_TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  TAG_REF="refs/tags/$CURRENT_TAG"
  OVERRIDE_PATH="CHANGELOGS/$CURRENT_TAG.md"
  # A pre-tag preview is valid. Once tagged, only a missing path permits fallback.
  if git show-ref --verify --quiet "$TAG_REF"; then
    if ! ENTRY=$(git ls-tree --full-tree "$TAG_REF" -- "$OVERRIDE_PATH"); then
      echo "Cannot inspect $OVERRIDE_PATH at $CURRENT_TAG. Fetch the tagged tree and retry." >&2
      exit 1
    fi
    if [ -n "$ENTRY" ]; then
      if ! git cat-file blob "$TAG_REF:$OVERRIDE_PATH" > "$TMP_DIR/override.md"; then
        echo "Cannot read $OVERRIDE_PATH at $CURRENT_TAG. Fetch the tagged file and retry." >&2
        exit 1
      fi
      if ! grep -q '[^[:space:]]' "$TMP_DIR/override.md"; then
        echo "Stable release notes override exists but is empty: $OVERRIDE_PATH" >&2
        exit 1
      fi
      cat "$TMP_DIR/override.md"
      exit 0
    fi
  elif [ "$?" -ne 1 ]; then
    echo "Cannot check stable release tag $CURRENT_TAG." >&2
    exit 1
  fi
fi

GROUP_KEYS=(
  "new_features"
  "bug_fixes"
  "performance"
  "refactors"
  "documentation"
  "tests"
  "build"
  "ci"
  "chores"
  "reverts"
  "other_changes"
)

group_label() {
  case "$1" in
    new_features) echo "New Features" ;;
    bug_fixes) echo "Bug Fixes" ;;
    performance) echo "Performance" ;;
    refactors) echo "Refactors" ;;
    documentation) echo "Documentation" ;;
    tests) echo "Tests" ;;
    build) echo "Build" ;;
    ci) echo "CI" ;;
    chores) echo "Chores" ;;
    reverts) echo "Reverts" ;;
    other_changes) echo "Other Changes" ;;
    *) echo "Other Changes" ;;
  esac
}

group_file() {
  printf '%s/%s.txt\n' "$TMP_DIR" "$1"
}

GITHUB_LOOKUPS=false
GITHUB_RESPONSE="$TMP_DIR/github-response.json"
GITHUB_LOOKUP_BUDGET=60
GITHUB_LOOKUP_DEADLINE=0

stop_github_lookups() {
  printf 'Warning: %s. Continuing with local Git metadata.\n' "$1" >&2
  GITHUB_LOOKUPS=false
}

github_api_get() {
  if [ "$GITHUB_LOOKUPS" = false ]; then
    return 1
  fi

  local remaining=$((GITHUB_LOOKUP_DEADLINE - SECONDS))
  if [ "$remaining" -le 0 ]; then
    stop_github_lookups "GitHub lookups reached the ${GITHUB_LOOKUP_BUDGET}s time budget"
    return 1
  fi

  local timeout=8
  if [ "$remaining" -lt "$timeout" ]; then
    timeout="$remaining"
  fi

  local status exit_code=0
  local args=(-q -sSL --connect-timeout 3 --max-time "$timeout"
    --output "$GITHUB_RESPONSE" --write-out '%{http_code}'
    -H 'Accept: application/vnd.github+json' -H 'X-GitHub-Api-Version: 2022-11-28')
  local api_url="https://api.github.com/$1"

  if [ -n "$GITHUB_LOOKUP_TOKEN" ]; then
    # Pass credentials through stdin rather than exposing them in curl's arguments.
    status=$(builtin printf '%s\n' "Authorization: Bearer $GITHUB_LOOKUP_TOKEN" |
      curl "${args[@]}" -H @- "$api_url" 2>/dev/null) || exit_code=$?
  else
    status=$(curl "${args[@]}" "$api_url" 2>/dev/null) || exit_code=$?
  fi

  if [ "$exit_code" -ne 0 ]; then
    if [ "$exit_code" -eq 28 ]; then
      stop_github_lookups "A GitHub request timed out"
    else
      stop_github_lookups "A GitHub request failed (curl exit $exit_code)"
    fi
    return 1
  fi

  case "$status" in
    200)
      if jq -e 'type == "array" or type == "object"' "$GITHUB_RESPONSE" >/dev/null 2>&1; then
        return 0
      fi
      stop_github_lookups "GitHub returned invalid metadata"
      ;;
    404)
      # Local commits may not exist on GitHub yet.
      ;;
    401) stop_github_lookups "GitHub rejected the configured credentials (HTTP 401)" ;;
    403|429) stop_github_lookups "GitHub denied or rate-limited the request (HTTP $status)" ;;
    *) stop_github_lookups "GitHub returned HTTP $status" ;;
  esac
  return 1
}

set_group_and_display_from_subject() {
  local subject="$1"
  GROUP_KEY="other_changes"
  DISPLAY_MESSAGE="$subject"

  if [[ "$subject" =~ ^([[:alpha:]]+)(\(([[:alnum:]./_-]+)\))?:[[:space:]]+(.+)$ ]]; then
    local type="${BASH_REMATCH[1]}"
    local type_lower
    type_lower=$(printf '%s' "$type" | tr '[:upper:]' '[:lower:]')
    local scope="${BASH_REMATCH[3]:-}"
    local message="${BASH_REMATCH[4]}"

    case "$type_lower" in
      feat) GROUP_KEY="new_features" ;;
      fix) GROUP_KEY="bug_fixes" ;;
      perf) GROUP_KEY="performance" ;;
      refactor) GROUP_KEY="refactors" ;;
      docs) GROUP_KEY="documentation" ;;
      test) GROUP_KEY="tests" ;;
      build) GROUP_KEY="build" ;;
      ci) GROUP_KEY="ci" ;;
      chore) GROUP_KEY="chores" ;;
      revert) GROUP_KEY="reverts" ;;
      *) GROUP_KEY="other_changes" ;;
    esac

    if [ -n "$scope" ]; then
      DISPLAY_MESSAGE="**$scope:** $message"
    else
      DISPLAY_MESSAGE="$message"
    fi
  elif [[ "$subject" =~ ^Bump[[:space:]] ]]; then
    GROUP_KEY="chores"
  fi
}

print_changelog_range() {
  if [ -n "$PREVIOUS_TAG" ]; then
    if [ -n "$REPOSITORY" ]; then
      printf 'Full Changelog: https://github.com/%s/compare/%s...%s\n' "$REPOSITORY" "$PREVIOUS_TAG" "$CURRENT_TAG"
    else
      printf 'Full Changelog: %s...%s\n' "$PREVIOUS_TAG" "$CURRENT_TAG"
    fi
  else
    printf 'Full Changelog: %s\n' "$CURRENT_TAG"
  fi
}

COMMITS_FILE="$TMP_DIR/commits.tsv"
ALL_CHANGES_FILE="$TMP_DIR/all_changes.txt"
PR_ITEMS_FILE="$TMP_DIR/pr_items.tsv"
PR_ITEMS_SEEN_FILE="$TMP_DIR/pr_items_seen.txt"
MERGE_REFS_FILE="$TMP_DIR/merge-references"

for KEY in "${GROUP_KEYS[@]}"; do
  : > "$(group_file "$KEY")"
done

: > "$ALL_CHANGES_FILE"
: > "$PR_ITEMS_FILE"
: > "$PR_ITEMS_SEEN_FILE"

if ! git log --no-merges --reverse --format='%H%x09%s%x09%an%x09%ae' "$RELEASE_RANGE" > "$COMMITS_FILE"; then
  if [ "$OFFLINE" = true ]; then
    echo "Offline preview requires the requested range to be available in this checkout's local Git history." >&2
  fi
  exit 1
fi

GITHUB_LOOKUP_TOKEN="${GH_TOKEN:-${GITHUB_TOKEN:-}}"
COMMIT_INDEX=0
if [ -s "$COMMITS_FILE" ] && [ "$OFFLINE" = false ] && [ -n "$REPOSITORY" ]; then
  if ! command -v curl >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
    stop_github_lookups "GitHub lookups require curl and jq"
  elif [[ "$GITHUB_LOOKUP_TOKEN" == *$'\r'* || "$GITHUB_LOOKUP_TOKEN" == *$'\n'* ]]; then
    stop_github_lookups "The GitHub token contains a line break"
  else
    COMMIT_COUNT=$(wc -l < "$COMMITS_FILE")
    printf 'Looking up GitHub metadata (up to %ds).\n' "$GITHUB_LOOKUP_BUDGET" >&2
    GITHUB_LOOKUP_DEADLINE=$((SECONDS + GITHUB_LOOKUP_BUDGET))
    GITHUB_LOOKUPS=true
  fi
fi

format_contributor_for_mention() {
  local contributor="$1"
  if [ -z "$contributor" ]; then
    printf ''
    return
  fi

  if [[ "$contributor" == @* ]]; then
    printf '%s' "$contributor"
    return
  fi

  # Do not synthesize @mentions from local git author names.
  # Only use @mentions when explicitly resolved from GitHub APIs.
  printf '%s' "$contributor"
}

append_csv_unique() {
  local existing="$1"
  local item="$2"

  if [ -z "$item" ]; then
    printf '%s' "$existing"
    return
  fi

  if [ -z "$existing" ]; then
    printf '%s' "$item"
    return
  fi

  case ",$existing," in
    *",$item,"*) printf '%s' "$existing" ;;
    *) printf '%s, %s' "$existing" "$item" ;;
  esac
}

resolve_pr_for_commit() {
  local sha="$1"
  local subject="$2"
  local pr_info

  PR_NUMBER=""
  PR_TITLE=""
  PR_AUTHOR=""
  if github_api_get "repos/$REPOSITORY/commits/$sha/pulls"; then
    # A non-whitespace separator keeps empty fields in their original positions.
    pr_info=$(jq -r '.[0]? | objects | select(.number != null) |
      [.number, (.title // ""), (.user.login // "")] | join("\u001f")' "$GITHUB_RESPONSE" 2>/dev/null || true)
    IFS=$'\x1f' read -r PR_NUMBER PR_TITLE PR_AUTHOR <<< "$pr_info"
  fi

  if [ -z "$PR_NUMBER" ] && [[ "$subject" =~ ^(.+)[[:space:]]\(#([0-9]+)\)$ ]]; then
    PR_TITLE="${BASH_REMATCH[1]}"
    PR_NUMBER="${BASH_REMATCH[2]}"
  fi
}

resolve_github_login_for_commit() {
  local sha="$1"
  local author_email="$2"
  AUTHOR_GH_LOGIN="$PR_AUTHOR"

  if [ -z "$AUTHOR_GH_LOGIN" ] && github_api_get "repos/$REPOSITORY/commits/$sha"; then
    AUTHOR_GH_LOGIN=$(jq -r '(.author.login | select(. != "")) // .committer.login // empty' \
      "$GITHUB_RESPONSE" 2>/dev/null || true)
  fi

  if [ -z "$AUTHOR_GH_LOGIN" ] && [ "$GITHUB_LOOKUPS" = true ] && [ -n "$author_email" ]; then
    local encoded_email
    encoded_email=$(printf '%s' "$author_email" | jq -sRr @uri)
    if github_api_get "search/users?q=${encoded_email}+in:email&per_page=2"; then
      AUTHOR_GH_LOGIN=$(jq -r 'select(.total_count == 1) | .items[0].login // empty' "$GITHUB_RESPONSE" 2>/dev/null || true)
    fi
  fi
}

while IFS=$'\t' read -r SHA SUBJECT AUTHOR_NAME AUTHOR_EMAIL; do
  [ -n "$SHA" ] || continue
  COMMIT_INDEX=$((COMMIT_INDEX + 1))
  if [ "$GITHUB_LOOKUPS" = true ] && [ $((COMMIT_INDEX % 25)) -eq 0 ]; then
    printf 'Looking up commit %d of %d.\n' "$COMMIT_INDEX" "$COMMIT_COUNT" >&2
  fi

  resolve_pr_for_commit "$SHA" "$SUBJECT"
  resolve_github_login_for_commit "$SHA" "$AUTHOR_EMAIL"
  RESOLVED_CONTRIBUTOR="$AUTHOR_NAME"
  if [ -n "$AUTHOR_GH_LOGIN" ]; then
    RESOLVED_CONTRIBUTOR="@$AUTHOR_GH_LOGIN"
  elif [ -n "$FALLBACK_LOGIN" ]; then
    RESOLVED_CONTRIBUTOR="$FALLBACK_LOGIN"
  fi

  if [ "$MODE" = "commit" ]; then
    set_group_and_display_from_subject "$SUBJECT"

    printf -- '- %s\n' "$DISPLAY_MESSAGE" >> "$(group_file "$GROUP_KEY")"
    COMMIT_CONTRIBUTOR=$(format_contributor_for_mention "$RESOLVED_CONTRIBUTOR")
    CHANGELOG_LINE="- $SHA $DISPLAY_MESSAGE"
    if [ -n "$COMMIT_CONTRIBUTOR" ] && [[ "$COMMIT_CONTRIBUTOR" != *"[bot]"* ]]; then
      CHANGELOG_LINE="$CHANGELOG_LINE by $COMMIT_CONTRIBUTOR"
    fi
    printf '%s\n' "$CHANGELOG_LINE" >> "$ALL_CHANGES_FILE"
    continue
  fi

  # PR mode: one line per PR when possible, with inline contributor attribution.
  ITEM_KEY=""
  ITEM_REF=""
  ITEM_SUBJECT="$SUBJECT"
  ITEM_CONTRIBUTOR="$RESOLVED_CONTRIBUTOR"

  if [ -n "$PR_NUMBER" ]; then
    ITEM_KEY="pr:$PR_NUMBER"
    ITEM_REF="#$PR_NUMBER"
    if [ -n "$PR_TITLE" ]; then
      ITEM_SUBJECT="$PR_TITLE"
    fi
  else
    SHORT_SHA=$(printf '%s' "$SHA" | cut -c1-8)
    ITEM_KEY="commit:$SHA"
    ITEM_REF="$SHORT_SHA"
  fi

  set_group_and_display_from_subject "$ITEM_SUBJECT"
  ITEM_GROUP_KEY="$GROUP_KEY"
  ITEM_DISPLAY="$ITEM_SUBJECT"
  ITEM_CONTRIBUTOR=$(format_contributor_for_mention "$ITEM_CONTRIBUTOR")

  if ! grep -Fqx "$ITEM_KEY" "$PR_ITEMS_SEEN_FILE"; then
    printf '%s\n' "$ITEM_KEY" >> "$PR_ITEMS_SEEN_FILE"
    printf '%s\t%s\t%s\t%s\t%s\n' \
      "$ITEM_KEY" "$ITEM_GROUP_KEY" "$ITEM_REF" "$ITEM_DISPLAY" "$ITEM_CONTRIBUTOR" >> "$PR_ITEMS_FILE"
  else
    TMP_UPDATED="$TMP_DIR/pr_items.updated.tsv"
    : > "$TMP_UPDATED"
    while IFS=$'\t' read -r EXIST_KEY EXIST_GROUP EXIST_REF EXIST_DISPLAY EXIST_CONTRIBS; do
      if [ "$EXIST_KEY" = "$ITEM_KEY" ]; then
        UPDATED_CONTRIBS=$(append_csv_unique "$EXIST_CONTRIBS" "$ITEM_CONTRIBUTOR")
        UPDATED_GROUP="$EXIST_GROUP"
        if [ "$EXIST_GROUP" = "other_changes" ] && [ "$ITEM_GROUP_KEY" != "other_changes" ]; then
          UPDATED_GROUP="$ITEM_GROUP_KEY"
        fi
        printf '%s\t%s\t%s\t%s\t%s\n' \
          "$EXIST_KEY" "$UPDATED_GROUP" "$EXIST_REF" "$EXIST_DISPLAY" "$UPDATED_CONTRIBS" >> "$TMP_UPDATED"
      else
        printf '%s\t%s\t%s\t%s\t%s\n' \
          "$EXIST_KEY" "$EXIST_GROUP" "$EXIST_REF" "$EXIST_DISPLAY" "$EXIST_CONTRIBS" >> "$TMP_UPDATED"
      fi
    done < "$PR_ITEMS_FILE"
    mv "$TMP_UPDATED" "$PR_ITEMS_FILE"
  fi
done < "$COMMITS_FILE"

# Merge subjects supply references only. Prefer PRs already resolved from
# non-merge commits and never infer the PR author from the merge author.
if [ "$MODE" != "commit" ]; then
  git log --merges --reverse -z --format='%s%x00%b' "$RELEASE_RANGE" > "$TMP_DIR/merges"
  while IFS= read -r -d '' SUBJECT && IFS= read -r -d '' BODY; do
    [[ "$SUBJECT" =~ ^Merge[[:space:]]pull[[:space:]]request[[:space:]]#([0-9]+)([[:space:]]|$) ]] || continue
    PR_NUMBER="${BASH_REMATCH[1]}"
    if grep -Fqx "pr:$PR_NUMBER" "$PR_ITEMS_SEEN_FILE"; then
      continue
    fi
    printf 'pr:%s\n' "$PR_NUMBER" >> "$PR_ITEMS_SEEN_FILE"
    printf -- '- #%s' "$PR_NUMBER"
    while read -r TITLE; do
      if [[ "$TITLE" =~ [^[:space:]] ]]; then
        printf ' %s' "$TITLE"
        break
      fi
    done <<< "$BODY"
    printf '\n'
  done < "$TMP_DIR/merges" > "$MERGE_REFS_FILE"
fi

printf '%s\n' "## What's Changed"

if [ ! -s "$COMMITS_FILE" ] && [ ! -s "$MERGE_REFS_FILE" ]; then
  printf '\n%s\n' "- No notable changes in this release."
  printf '\n%s\n' "### Changelog"
  printf '%s\n' "- No commits in selected range."
  print_changelog_range
  exit 0
elif [ "$MODE" = "commit" ]; then
  for KEY in "${GROUP_KEYS[@]}"; do
    FILE=$(group_file "$KEY")
    if [ -s "$FILE" ]; then
      printf '\n### %s\n' "$(group_label "$KEY")"
      cat "$FILE"
    fi
  done
else
  for KEY in "${GROUP_KEYS[@]}"; do
    TMP_GROUP="$TMP_DIR/pr_group_${KEY}.txt"
    : > "$TMP_GROUP"
    while IFS=$'\t' read -r EXIST_KEY EXIST_GROUP EXIST_REF EXIST_DISPLAY EXIST_CONTRIBS; do
      if [ "$EXIST_GROUP" = "$KEY" ]; then
        LINE="- $EXIST_DISPLAY"
        if [ -n "$EXIST_REF" ]; then
          LINE="$LINE ($EXIST_REF)"
        fi
        printf '%s\n' "$LINE" >> "$TMP_GROUP"
      fi
    done < "$PR_ITEMS_FILE"

    if [ -s "$TMP_GROUP" ]; then
      printf '\n### %s\n' "$(group_label "$KEY")"
      cat "$TMP_GROUP"
    fi
  done
fi

printf '\n%s\n' "### Changelog"

if [ "$MODE" = "commit" ]; then
  cat "$ALL_CHANGES_FILE"
else
  while IFS=$'\t' read -r EXIST_KEY EXIST_GROUP EXIST_REF EXIST_DISPLAY EXIST_CONTRIBS; do
    LINE="-"
    if [ -n "$EXIST_REF" ]; then
      LINE="$LINE $EXIST_REF"
    fi
    LINE="$LINE $EXIST_DISPLAY"
    if [ -n "$EXIST_CONTRIBS" ]; then
      LINE="$LINE by $EXIST_CONTRIBS"
    fi
    printf '%s\n' "$LINE"
  done < "$PR_ITEMS_FILE"
  cat "$MERGE_REFS_FILE"
fi
print_changelog_range
