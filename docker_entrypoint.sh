#!/bin/sh

NAME="stonk-bot"

__bot_pid=""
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
  mkdir -p "${_oc}/config"

  # Ensure the file exists even if nothing has written yet.
  touch "${_oc}/pid"

  XDG_DATA_HOME="${_oc}/data" \
    XDG_STATE_HOME="${_oc}/state" \
    XDG_CACHE_HOME="${_oc}/cache" \
    XDG_CONFIG_HOME="${_oc}/config" \
    opencode serve --hostname 127.0.0.1 --port 4096 >"${_oc}/pid" &
  __opencode_pid="$!"

  # Wait for the server to launch and print it's port and password
  _setup=0

  while :; do
    if [ ! -f "${_oc}/pid" ]; then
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

    export BOT_LLM_HOST="${_listening_on_hostname}"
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

_run_bot() {
  _bot="/rw-work/bot"
  mkdir -p "${_bot}"

  # Ensure the file exists even if nothing has written yet.
  touch "${_bot}/pid"

  pnpm prod >"${_bot}/pid" &
  __bot_pid="$!"

  unset _bot
  return 0
}

_cleanup() {
  if [ -n "${__opencode_pid}" ]; then
    if ! kill "${__opencode_pid}" >/dev/null 2>&1; then
      kill -9 "${__opencode_pid}"
    fi
    unset __opencode_pid
  fi

  if [ -n "${__bot_pid}" ]; then
    if ! kill "${__bot_pid}" >/dev/null 2>&1; then
      kill -9 "${__bot_pid}"
    fi
    unset __bot_pid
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

  # Launch in the background
  _run_opencode
  _run_bot

  if [ -z "${__opencode_pid}" ]; then
    _elog 'Failed to launch opencode sidecar'

    _cleanup
    return 2
  fi

  if [ -z "${__bot_pid}" ]; then
    _elog 'Failed to launch bot'

    _cleanup
    return 3
  fi

  # Wait for finish
  _log "Waiting for PIDs to exit: %s %s" "${__bot_pid}" "${__opencode_pid}"
  wait "${__bot_pid}" "${__opencode_pid}"

  _cleanup
  return 0
}

main "$@"
exit "$?"
