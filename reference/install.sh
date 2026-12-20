#!/bin/sh
# Install the reference site once (safe to re-run). Same title and admin as tools/install.ts.
set -e
cd "$(dirname "$0")"
until curl -s -o /dev/null http://localhost:8081/; do sleep 2; done
wp() { docker compose run --rm -T cli wp "$@"; }
if ! wp core is-installed 2>/dev/null; then
	wp core install --url=http://localhost:8081 --title="WauPress Dev" \
		--admin_user=admin --admin_password=admin --admin_email=admin@example.com --skip-email
	wp rewrite structure '/%year%/%monthnum%/%day%/%postname%/'
fi
echo "reference: http://localhost:8081 (admin / admin)"
