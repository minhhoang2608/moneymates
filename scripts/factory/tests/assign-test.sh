#!/usr/bin/env bash
# Which Devs may take a new ticket (assign.sh collect), and that opening a PR asks for the next assignment
# (dev.sh apply). Uses a fake `gh` that answers from a JSON list of issues; needs only bash and jq.
set -euo pipefail

FACTORY="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/bin" "$WORK/.factory"

cat >"$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
set -euo pipefail
echo "$*" >>"$CALLS"
cmd="$1 ${2:-}"; label=""; filter="."; number="${3:-}"
while (($# > 0)); do
  case "$1" in
    --label) label="$2"; shift ;;
    --jq) filter="$2"; shift ;;
  esac
  shift
done
case "$cmd" in
  "issue list") jq --arg l "$label" '[.[] | select($l == "" or ([.labels[].name] | index($l)))]' "$ISSUES" | jq -r "$filter" ;;
  "issue view") jq --argjson n "$number" '.[] | select(.number == $n)' "$ISSUES" | jq -r "$filter" ;;
esac
GH
chmod +x "$WORK/bin/gh"

export PATH="$WORK/bin:$PATH" ISSUES="$WORK/issues.json" CALLS="$WORK/calls.log"
export GH_REPO=test/repo DEV_ROLES_PRIORITY=dev-fe MAX_PARALLEL_DEVS=1
unset GITHUB_OUTPUT GITHUB_STEP_SUMMARY
cd "$WORK"
fails=0

check() { # name expected actual
  if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1: expected '$2', got '$3'"; fails=$((fails + 1)); fi
}

# issues "<number> <label>,<label>" ...  (#900 is always there: a ready ticket nobody has)
issues() {
  printf '%s\n' "900 status:ready" "$@" | jq -R 'split(" ") | {number: (.[0] | tonumber), title: "t", body: "",
    state: "OPEN", labels: (.[1] | split(",") | map({name: .}))}' | jq -s . >"$ISSUES"
}

idle() { # <max waiting PRs> -> idle roles
  MAX_PRS_WAITING_PER_DEV="$1" bash "$FACTORY/assign.sh" collect >/dev/null 2>"$WORK/err" || { cat "$WORK/err" >&2; echo ERROR; return; }
  jq -r '.idle_roles | join(" ")' .factory/input.json
}

issues
check "no tickets: idle" dev-fe "$(idle 1)"
issues "1 agent:dev-fe,status:review"
check "one PR in review: idle" dev-fe "$(idle 1)"
check "one PR in review, limit 0: busy" "" "$(idle 0)"
issues "1 agent:dev-fe,status:review" "2 agent:dev-fe,status:review"
check "two PRs in review: busy" "" "$(idle 1)"
check "two PRs in review, limit 2: idle" dev-fe "$(idle 2)"
for s in in-progress changes-requested needs-rebase; do
  issues "1 agent:dev-fe,status:$s"
  check "$s: busy" "" "$(idle 1)"
  issues "1 agent:dev-fe,status:review" "2 agent:dev-fe,status:$s"
  check "one PR in review and one ticket $s: busy" "" "$(idle 1)"
done
issues "1 agent:dev-fe,status:testing" "2 agent:dev-fe,status:testing"
check "merged tickets do not count: idle" dev-fe "$(idle 1)"
issues "1 agent:dev-fe,status:in-progress,needs-human" "2 agent:dev-fe,status:review,needs-human" "3 agent:dev-fe,status:review"
check "needs-human tickets do not count: idle" dev-fe "$(idle 1)"
issues "1 agent:dev-be,status:in-progress"
check "another Dev's ticket does not count: idle" dev-fe "$(idle 1)"
issues "1 agent:dev-fe,status:review"
idle 1 >/dev/null
check "a ticket in review stays in in_flight" 1 "$(jq -r '[.in_flight[].number] | join(" ")' .factory/input.json)"

issues "1 agent:dev-fe,status:in-progress"
echo '{"outcome":"pr_opened","pr":7,"summary":"done"}' >.factory/result.json
: >"$CALLS"
ISSUE=1 ROLE=dev-fe REASON=assigned OUTCOME=success bash "$FACTORY/dev.sh" apply 2>/dev/null
check "an opened PR asks for the next assignment" 1 "$(grep -c 'workflow run tech-lead-assign.yml' "$CALLS" || true)"
review_line="$(grep -n 'add-label status:review' "$CALLS" | cut -d: -f1 | head -n1)"
assign_line="$(grep -n 'workflow run tech-lead-assign.yml' "$CALLS" | cut -d: -f1 | head -n1)"
check "the ticket is in review before that" yes "$([[ -n "$review_line" && "$review_line" -lt "${assign_line:-0}" ]] && echo yes || echo no)"

if ((fails > 0)); then echo "$fails check(s) failed"; exit 1; fi
echo "All checks passed"
