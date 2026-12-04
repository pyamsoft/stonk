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
  opencode serve --hostname 127.0.0.1 --port 4096 >/rw-work/opencode-server &
  __opencode_pid="$!"

  sleep 1
}

_run_bot() {
  pnpm prod >/rw-work/bot-session &
  _bot_pid="$!"

  sleep 1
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
