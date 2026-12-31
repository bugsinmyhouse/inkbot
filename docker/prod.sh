#!/bin/sh
# production commands that need only docker, git and sh: ./docker/prod.sh deploy|logs|backup|restore <file>, or any compose args
set -e
cd "$(dirname "$0")/.."

compose() { sh docker/compose.sh -f docker/compose.prod.yaml --env-file docker/.env.prod "$@"; }

case "$1" in
	deploy)
		git pull --ff-only
		compose up -d --build
		;;
	logs) compose logs -f --tail=200 bot ;;
	backup)
		file="inkbot-$(date +%F-%H%M).sqlite"
		compose exec -T bot bun -e '
			import { Database } from "bun:sqlite";
			const db = new Database(process.env.DB_FILE, { readonly: true });
			await Bun.write(Bun.stdout, db.serialize());
		' > "$file" || { rm -f "$file"; exit 1; }
		echo "$file"
		;;
	restore)
		[ -f "$2" ] || { echo "usage: $0 restore <file.sqlite>" >&2; exit 1; }
		printf "replace the production database with %s? [y/N] " "$2"
		read -r answer
		[ "$answer" = y ] || exit 1
		compose build bot
		compose stop bot
		# a journal left by the old database would corrupt the restored one
		compose run --rm -T bot sh -c 'cat > /data/restore.tmp && rm -f /data/db.sqlite-* && mv /data/restore.tmp /data/db.sqlite' < "$2" ||
			{ compose start bot; exit 1; }
		compose up -d
		;;
	"") echo "usage: $0 deploy|logs|backup|restore <file>|<compose args>" >&2; exit 1 ;;
	*) compose "$@" ;;
esac
