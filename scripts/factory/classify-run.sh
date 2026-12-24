#!/usr/bin/env bash
# Classifies one claude-code-action run as:
#   ok     - Claude finished and wrote a valid JSON result file
#   paused - Claude hit the subscription usage limit / rate limit / overload.
#            Not a failure: labels stay as they are, no counters, no needs-human.
#            wake-up.yml starts the resume sweep (tech-lead-assign.yml) after the reset.
#   failed - anything else (crash, max turns, missing/invalid result file)
#
# Env: STEP_OUTCOME (steps.<claude>.outcome), EXECUTION_FILE, RESULT_FILE (default .factory/result.json)
# Output: outcome=<ok|paused|failed> to $GITHUB_OUTPUT
set -euo pipefail

result_file="${RESULT_FILE:-.factory/result.json}"
exec_file="${EXECUTION_FILE:-}"
step_outcome="${STEP_OUTCOME:-failure}"

# Only look at error-ish fields, never at tool output: the code under work may
# legitimately mention "rate limit" (e.g. the API's own request limiter).
errors=""
if [[ -n "$exec_file" && -f "$exec_file" ]]; then
  errors="$(jq -r '
    [ .[]? | select(.type == "result" and (.is_error == true or (.subtype // "" | startswith("error")))) | ((.result // "") + " " + (.subtype // "")) ]
    + [ .[]? | select(.error? != null) | (.error | tostring) ]
    + [ .[]? | select(.type == "assistant" and (.message.model? == "<synthetic>")) | (.message.content[]?.text // "") ]
    | join("\n")' "$exec_file" 2>/dev/null || true)"
fi

limit_re='usage limit|hit your limit|limit reached|limit will reset|rate[_ ]limit|out of extra usage|overloaded|status 429|status 529|"429"|"529"'

valid_result=false
if [[ -s "$result_file" ]] && jq -e 'type == "object"' "$result_file" >/dev/null 2>&1; then valid_result=true; fi

# The action fails a run that finished normally but used more turns than allowed ("reported a successful result
# after 69 turns, exceeding the configured maximum of 60"). The work is done, so its result counts.
finished=false
if [[ -n "$exec_file" && -f "$exec_file" ]] &&
  jq -e '[ .[]? | select(.type == "result") ] | last | .subtype == "success" and .is_error == false' "$exec_file" >/dev/null 2>&1; then
  finished=true
fi

outcome=failed
if [[ "$step_outcome" == "success" && "$valid_result" == true ]]; then
  outcome=ok
elif [[ -n "$errors" ]] && grep -qiE "$limit_re" <<<"$errors"; then
  outcome=paused
elif [[ "$valid_result" == true && "$finished" == true ]]; then
  echo "::warning::Agent finished but the step was marked failed (usually over the turn limit); using its result."
  outcome=ok
elif [[ "$valid_result" == true ]] && grep -q "error_max_turns" <<<"$errors"; then
  # Out of turns, but the agent kept a partial result up to date (e.g. triage): apply what was decided.
  echo "::warning::Agent ran out of turns; applying its partial result."
  outcome=ok
fi

case "$outcome" in
  ok) echo "Agent finished with a valid result." ;;
  paused)
    echo "::warning::Claude usage limit reached - run paused. Labels unchanged; the factory continues after the reset (wake-up.yml)."
    # The limit message normally says when it resets: keep it visible in the log and the run summary.
    reset_msg="$(grep -iE 'reset|limit' <<<"$errors" | head -n 3 || true)"
    if [[ -n "$reset_msg" ]]; then
      echo "$reset_msg"
      if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then printf '> %s
' "$reset_msg" >>"$GITHUB_STEP_SUMMARY"; fi
    fi
    "$(dirname "$0")/wake-up.sh" request <<<"$errors" ||
      echo "::warning::Could not schedule the wake-up. Run tech-lead-assign.yml by hand after the reset."
    ;;
  failed)
    echo "::error::Agent run failed (step outcome: $step_outcome)."
    if [[ -n "$errors" ]]; then echo "$errors" | head -n 20; fi
    ;;
esac

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  echo "### Agent outcome: \`$outcome\`" >>"$GITHUB_STEP_SUMMARY"
fi
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "outcome=$outcome" >>"$GITHUB_OUTPUT"
else
  echo "outcome=$outcome"
fi
