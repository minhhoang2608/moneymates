#!/usr/bin/env bash
# Tech Lead assignment helpers (tech-lead-assign.yml).
#   assign.sh collect - work out idle Devs and eligible tickets (deps merged), write .factory/input.json
#                       outputs: needed (true when there is at least one idle Dev and one eligible ticket)
#   assign.sh apply   - validate and apply Claude's assignments, then dispatch dev.yml
# shellcheck source=scripts/factory/lib.sh
source "$(dirname "$0")/lib.sh"

cmd="${1:?command required}"
INPUT=.factory/input.json

enabled_roles() {
  tr ',' '\n' <<<"${DEV_ROLES_PRIORITY:-dev-fullstack,dev-be,dev-fe,dev-4,dev-5}" | head -n "${MAX_PARALLEL_DEVS:-5}" | tr '\n' ' '
}

# Why <role> cannot take a new ticket now; prints nothing when it can.
# A ticket the Dev has to work on (new, sent back or needing a rebase) keeps it busy. PRs that only wait for CI,
# review or merge do not, up to MAX_PRS_WAITING_PER_DEV of them.
# shellcheck disable=SC2016 # $l is a jq variable
busy_reason_for_role() {
  local n status waiting=0 max="${MAX_PRS_WAITING_PER_DEV:-1}"
  while read -r n status; do
    [[ -z "$n" ]] && continue
    if [[ "$status" == status:review ]]; then
      waiting=$((waiting + 1))
    elif is_in_list "$status" "$ACTIVE_DEV_STATUSES"; then
      echo "works on #$n ($status)"
      return 0
    fi
  done < <(gh issue list --state open --label "agent:$1" --limit 100 --json number,labels \
    --jq '.[] | [.labels[].name] as $l | select($l | index("needs-human") | not)
              | "\(.number) \([$l[] | select(startswith("status:"))][0] // "")"')
  if ((waiting > max)); then echo "has $waiting PRs waiting (MAX_PRS_WAITING_PER_DEV=$max)"; fi
}

collect() {
  mkdir -p .factory
  local role idle="" busy
  for role in $(enabled_roles); do
    busy="$(busy_reason_for_role "$role")"
    if [[ -z "$busy" ]]; then idle="$idle $role"; else log "$role is busy: $busy"; fi
  done
  idle="${idle# }"

  # Tickets labelled claude-duet are kept for Claude Duet: Devs get them only when the others run out.
  local eligible='[]' reserved='[]' row n body dep ok
  local -A dep_ok=() # many tickets share a dependency: look each one up once
  while IFS= read -r row; do
    [[ -z "$row" ]] && continue
    n="$(jq -r .number <<<"$row")"
    body="$(jq -r '.body // ""' <<<"$row")"
    ok=true
    for dep in $( { deps_of_body "$body"; waiting_blockers "$n"; } | sort -u); do
      if [[ -z "${dep_ok[$dep]:-}" ]]; then
        if dep_satisfied "$dep"; then dep_ok[$dep]=true; else dep_ok[$dep]=false; fi
      fi
      if [[ "${dep_ok[$dep]}" == false ]]; then ok=false; log "#$n waits for #$dep"; fi
    done
    # Shorten the body only here: "Depends on" is near the end of a ticket, so the check above needs all of it.
    if [[ "$ok" == true ]]; then
      if jq -e '.labels | index("claude-duet")' <<<"$row" >/dev/null; then
        reserved="$(jq -c --argjson r "$row" '. + [$r | .body = (.body // "")[0:1500]]' <<<"$reserved")"
      else
        eligible="$(jq -c --argjson r "$row" '. + [$r | .body = (.body // "")[0:1500]]' <<<"$eligible")"
      fi
    fi
  done < <(gh issue list --state open --label status:ready --limit 100 --json number,title,body,labels \
    --jq '.[] | select([.labels[].name] | (index("needs-human") or index("type:epic")) | not)
              | {number, title, body, labels: [.labels[].name]} | @json')

  if (($(jq length <<<"$eligible") < $(wc -w <<<"$idle"))); then
    eligible="$(jq -c --argjson r "$reserved" '. + $r' <<<"$eligible")"
  fi

  local inflight
  inflight="$(gh issue list --state open --limit 100 --json number,title,body,labels \
    --jq "[.[] | select([.labels[].name] | any(. as \$l | \"$ACTIVE_DEV_STATUSES\" | split(\" \") | index(\$l)))
              | {number, title, body: (.body[0:800]), labels: [.labels[].name]}]")"

  # Every Dev is full stack, so any idle role can take any eligible ticket. With no eligible ticket
  # no role is usable, which keeps the event-driven runs (see kick_assign) from calling Claude.
  jq -n --arg idle "$idle" --argjson eligible "$eligible" --argjson inflight "$inflight" '
    ($idle | split(" ") | map(select(. != ""))) as $idle_all
    | {idle_roles: (if ($eligible | length) > 0 then $idle_all else [] end),
       eligible: $eligible, in_flight: $inflight}' >"$INPUT"

  local usable n_eligible
  usable="$(jq -r '.idle_roles | join(" ")' "$INPUT")"
  n_eligible="$(jq '.eligible | length' "$INPUT")"
  summary "Idle Devs: ${idle:-none} · with a compatible ticket: ${usable:-none} · eligible tickets: $n_eligible"
  if [[ -n "$usable" ]]; then set_output needed true; else set_output needed false; fi
}

apply() {
  : "${OUTCOME:?}"
  case "$OUTCOME" in
    paused) return 0 ;;
    failed) echo "::error::Assignment run failed"; exit 1 ;;
  esac
  local idle eligible used_roles="" used_issues="" row issue role reason
  idle="$(jq -r '.idle_roles | join(" ")' "$INPUT")"
  eligible="$(jq -r '[.eligible[].number] | join(" ")' "$INPUT")"
  while IFS= read -r row; do
    issue="$(jq -r .issue <<<"$row")"
    role="$(jq -r .role <<<"$row")"
    reason="$(jq -r '.reason // ""' <<<"$row")"
    if ! is_in_list "$role" "$idle" || is_in_list "$role" "$used_roles"; then
      log "rejecting #$issue -> $role (role not idle or already used)"; continue
    fi
    if ! is_in_list "$issue" "$eligible" || is_in_list "$issue" "$used_issues"; then
      log "rejecting #$issue -> $role (ticket not eligible or already used)"; continue
    fi
    used_roles="$used_roles $role"
    used_issues="$used_issues $issue"
    gh issue edit "$issue" --add-label "agent:$role" >/dev/null
    set_status "$issue" status:in-progress
    comment "$issue" ":busts_in_silhouette: **Assigned to $role.** $reason"
    dispatch dev.yml -f issue="$issue" -f role="$role" -f reason=assigned
    summary "Assigned #$issue -> $role"
  done < <(jq -c '.assignments[]?' "$RESULT_FILE")
}

case "$cmd" in
  collect) collect ;;
  apply) apply ;;
  *) echo "unknown command $cmd" >&2; exit 2 ;;
esac
