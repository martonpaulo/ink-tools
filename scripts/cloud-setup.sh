#!/usr/bin/env bash
# Cloud session setup for ink-tools. Runs once at the start of a cloud backlog run.
# The plugins and tools install their own dependencies on demand. Swift, which tests the core of
# Ink Pages, is too large and too slow to fetch later, so it is installed here.
set -euo pipefail
if ! bash "$(dirname "${BASH_SOURCE[0]}")/cloud-swift.sh"; then
  # Every other subproject works without Swift, so the session goes on and says what it lacks.
  echo "ink-tools: no Swift here, so the gate ink-pages-core cannot run in this session." >&2
fi
echo "ink-tools: setup finished; each other subproject installs its own toolchain."
