#!/bin/sh

#
# Copyright 2026 pyamsoft
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at:
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#

NAME="stonk-bot"

__opencode_pid=""

##
# Logs a message with newline, formatting, and a name tag
_log() {
  _msg="$1"
  shift

  printf -- "[%s]: ${_msg}\n" "${NAME}" "$@" || return 1

  unset _msg
  return 0
}

##
# Log a message to stderr
_elog() {
  _log "$@" 1>&2 || return 1
  return 0
}

_run_opencode() {
  _oc="/rw-work/opencode"
  mkdir -p "${_oc}/data"
  mkdir -p "${_oc}/state"
  mkdir -p "${_oc}/cache"

  # Ensure the file exists even if nothing has written yet.
  touch "${_oc}/pid"

  # Create opencode config
  mkdir -p "${_oc}/config/opencode"

  # Pre-load the opencode config with approve configuration
  # Enables websearch to avoid websearching timing out
  cat <<'EOF' >"${_oc}/config/opencode/opencode.jsonc"
{
  "$schema": "https://opencode.ai/config.json",
  "websearch": { "provider": "exa" }
}
EOF

  XDG_DATA_HOME="${_oc}/data" \
    XDG_STATE_HOME="${_oc}/state" \
    XDG_CACHE_HOME="${_oc}/cache" \
    XDG_CONFIG_HOME="${_oc}/config" \
    opencode serve --hostname 127.0.0.1 --port 4096 --log-level all --print-logs >"${_oc}/pid" 2>&1 &
  __opencode_pid="$!"

  # Wait for the server to launch and print it's port and password
  _setup=0

  while :; do
    if [ ! -f "${_oc}/pid" ]; then
      break
    fi

    if ! kill -0 "${__opencode_pid}" 2>/dev/null; then
      _elog 'opencode serve exited during startup'
      break
    fi

    _server_listen=0
    _server_password=0

    if grep -q "server listening on " "${_oc}/pid"; then
      _server_listen=1
    fi

    if grep -q "server password " "${_oc}/pid"; then
      _server_password=1
    fi

    if [ "${_server_listen}" -eq 1 ] && [ "${_server_password}" -eq 1 ]; then
      _setup=1
      break
    fi

    unset _server_listen
    unset _server_password

    sleep 1
  done
  unset _server_listen
  unset _server_password

  if [ "${_setup}" -eq 1 ]; then
    _listening_on="$(grep "server listening on" "${_oc}/pid")"
    _listening_on="$(printf -- '%s' "${_listening_on}" | awk '{ print $4 }')"

    _listening_on_scheme="${_listening_on%%://*}"
    _listening_on_port="${_listening_on##*:}"

    _listening_on_no_scheme="${_listening_on#*://}"
    _listening_on_hostname="${_listening_on_no_scheme%%[:/]*}"
    unset _listening_on_no_scheme

    _password="$(grep "server password" "${_oc}/pid")"
    _password="$(printf -- '%s' "${_password}" | awk '{ print $3 }')"

    export BOT_LLM_HOSTNAME="${_listening_on_hostname}"
    export BOT_LLM_PORT="${_listening_on_port}"
    export BOT_LLM_SCHEME="${_listening_on_scheme}"
    export BOT_LLM_PASSWORD="${_password}"

    unset _listening_on_scheme
    unset _listening_on_port
    unset _listening_on_hostname

    unset _listening_on
    unset _password

    _log 'Recovered opencode server location and creds from running process sniff.'
  fi

  unset _setup

  unset _oc
  return 0
}

_cleanup() {
  if [ -n "${__opencode_pid}" ]; then
    if ! kill "${__opencode_pid}" >/dev/null 2>&1; then
      kill -9 "${__opencode_pid}"
    fi
    unset __opencode_pid
  fi

  return 0
}

main() {
  trap _cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  cd "/stonk-bot" || {
    _elog 'Unable to cd into workdir'

    _cleanup
    return 1
  }

  _use_opencode_sidecar=1
  if [ -n "${BOT_LLM_DISABLE}" ] && [ "${BOT_LLM_DISABLE}" -eq 1 ]; then
    _use_opencode_sidecar=0
  fi

  if [ "${_use_opencode_sidecar}" -eq 1 ]; then
    # Launch in the background
    _run_opencode
  fi

  # Run the bot
  pnpm run prod

  if [ "${_use_opencode_sidecar}" -eq 1 ]; then
    if [ -z "${__opencode_pid}" ]; then
      _elog 'Failed to launch opencode sidecar'
    else
      # Wait for finish
      _log "Waiting for OpenCode server to exit: %s" "${__opencode_pid}"
      wait "${__opencode_pid}"
    fi
  fi

  _cleanup
  return 0
}

main "$@"
exit "$?"
