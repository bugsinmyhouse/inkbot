#!/bin/sh
# fucking stupid that docker can't handle this shit on its own
if docker compose version >/dev/null 2>&1; then exec docker compose "$@"; fi
exec docker-compose "$@"
