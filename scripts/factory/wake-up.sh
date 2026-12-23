#!/usr/bin/env bash
# Wakes the factory after a Claude usage-limit pause. GitHub starts the 30-minute schedule of
# tech-lead-assign.yml only a few times a day, so a paused factory cannot rely on it.
#   wake-up.sh request  - (classify-run.sh, on a pause) read the limit message on stdin and dispatch wake-up.yml
#   wake-up.sh wait     - (wake-up.yml) sleep until $UNTIL (epoch seconds), then start the resume sweep
#   wake-up.sh reset-at - print the reset time (epoch seconds) of the message on stdin
# shellcheck source=scripts/factory/lib.sh
source "$(dirname "$0")/lib.sh"

cmd="${1:?command required}"
NOW="${NOW:-$(date +%s)}"
RETRY_SECONDS=1800             # the message has no readable reset time (for example "overloaded")
MAX_WAIT_SECONDS=$((8 * 86400)) # the longest limit is weekly
MAX_SLEEP_SECONDS=18000        # a GitHub job may run 6 hours: longer waits continue in a new run

# "You've hit your 5-hour limit · resets 12:20pm (UTC)" or "... resets Dec 26, 5am (UTC)" -> epoch seconds.
reset_at() {
  local text when at
  text="$(cat)"
  when="$(grep -oiE 'resets? +(at +)?[^()]*\(UTC\)' <<<"$text" | head -n1 |
    sed -E 's/^[Rr]esets? +([Aa]t +)?//; s/ *\(UTC\)$//; s/,/ /g; s/ at / /g' || true)"
  if [[ -z "$when" ]] || ! at="$(date -u -d "$(date -u -d "@$NOW" +%F) $when" +%s 2>/dev/null ||
    date -u -d "$when" +%s 2>/dev/null)"; then
    echo $((NOW + RETRY_SECONDS))
    return 0
  fi
  # Well past: a time alone means tomorrow, a date without a year means next year. Just past: already reset.
  if ((at < NOW - 3600)); then
    if [[ "$when" =~ ^[0-9:]+\ *[AaPp][Mm]$ ]]; then
      at=$((at + 86400))
    else
      at="$(date -u -d "$(date -u -d "@$at" '+%F %T') UTC + 1 year" +%s)"
    fi
  fi
  if ((at < NOW)); then at=$NOW; fi
  if ((at > NOW + MAX_WAIT_SECONDS)); then at=$((NOW + RETRY_SECONDS)); fi
  echo "$at"
}

wait_and_wake() {
  : "${UNTIL:?}"
  [[ "$UNTIL" =~ ^[0-9]+$ ]] || { echo "::error::UNTIL must be epoch seconds"; exit 1; }
  local left=$((UNTIL + 120 - NOW)) # two minutes of margin
  if ((left > MAX_SLEEP_SECONDS)); then
    sleep "$MAX_SLEEP_SECONDS"
    dispatch wake-up.yml -f until="$UNTIL"
    return 0
  fi
  if ((left > 0)); then sleep "$left"; fi
  dispatch tech-lead-assign.yml
  # The sweep skips tickets touched in the last RESUME_STALE_MINUTES: sweep once more for those.
  sleep $(((${RESUME_STALE_MINUTES:-20} + 5) * 60))
  dispatch tech-lead-assign.yml
}

case "$cmd" in
  request)
    at="$(reset_at)"
    summary "Factory wakes up at $(date -u -d "@$at" '+%F %H:%M') UTC."
    dispatch wake-up.yml -f until="$at"
    ;;
  wait) wait_and_wake ;;
  reset-at) reset_at ;;
  *) echo "unknown command $cmd" >&2; exit 2 ;;
esac
