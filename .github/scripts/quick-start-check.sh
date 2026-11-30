#!/usr/bin/env bash
# Waits until the development stack started by .github/workflows/test-quick-start.yml answers, and
# fails as soon as one of the watched containers stops or reports a module it cannot find.
#
# Asked from inside the containers, so it does not depend on the published ports. Compose is
# configured as usual (COMPOSE_FILE, COMPOSE_PROJECT_NAME).
set -euo pipefail

cd "$(dirname "$0")/../.."

timeout="${TIMEOUT:-900}"

# <service> <URL inside its container>
checks=(
  'backend http://localhost:4000/?query=%7B__typename%7D'
  'webapp http://localhost:3000/'
  'webapp-storybook http://localhost:3002/iframe.html'
  'maintenance http://localhost:3000/'
)

# Succeeds when the URL answers with a 2xx status.
# shellcheck disable=SC2016 # JavaScript, nothing for the shell to expand
probe='fetch(process.argv[1], {
  headers: { accept: "text/html,application/json", "apollo-require-preflight": "1" },
  signal: AbortSignal.timeout(20000),
}).then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))'

# What a package without a built dist/ looks like in the logs. The last one is Nuxt's warning in
# maintenance, which serves its page all the same.
broken='Cannot find (module|package)|Module not found|Can.t resolve|Cannot resolve|could not be resolved: @ocelot-social'

# The webapp may answer before its first build is through, and only the build shows what is missing.
compiled() {
  [ "$1" != webapp ] || docker compose logs --no-color webapp | grep 'Client: Compiled successfully' > /dev/null
}

fail() {
  echo "::error::$1"
  docker compose ps --all
  docker compose logs --no-color --tail=200 packages backend webapp webapp-storybook maintenance
  exit 1
}

require_running() {
  if [ -z "$(docker compose ps --status running --quiet "$1")" ]; then
    fail "$1 is not running"
  fi
}

# Backend and webapp stay up under their watchers after a crash, so the logs tell it first.
require_resolved() {
  if docker compose logs --no-color "$1" | grep -E "$broken"; then
    fail "$1 cannot resolve a module"
  fi
}

pending=("${checks[@]}")
while [ "${#pending[@]}" -gt 0 ]; do
  waiting=()
  for check in "${pending[@]}"; do
    read -r service url <<< "$check"
    require_running "$service"
    if docker compose exec -T "$service" node -e "$probe" "$url" && compiled "$service"; then
      echo "$service answers after ${SECONDS}s"
    else
      waiting+=("$check")
    fi
    require_resolved "$service"
  done
  # An empty array counts as unset for `set -u` in older versions of bash.
  pending=(${waiting[@]+"${waiting[@]}"})
  if [ "${#pending[@]}" -gt 0 ]; then
    if [ "$SECONDS" -ge "$timeout" ]; then
      fail "no answer after ${timeout}s from: ${pending[*]%% *}"
    fi
    sleep 10
  fi
done

# A service that answered early may have stopped, or logged a missing module, while the others were
# still starting.
for check in "${checks[@]}"; do
  read -r service url <<< "$check"
  require_running "$service"
  docker compose exec -T "$service" node -e "$probe" "$url" || fail "$service no longer answers"
  require_resolved "$service"
done
echo "all services are up after ${SECONDS}s"
