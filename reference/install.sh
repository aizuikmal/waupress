#!/bin/sh
# Install the reference site once (safe to re-run). Same title and admin as tools/install.ts.
set -e
cd "$(dirname "$0")"
REF_URL="${REF_URL:-http://localhost:8081}"
until curl -s -o /dev/null "$REF_URL/"; do sleep 2; done
wp() { docker compose run --rm -T cli wp "$@"; }
if ! wp core is-installed 2>/dev/null; then
	wp core install --url="$REF_URL" --title="WauPress Dev" \
		--admin_user=admin --admin_password=admin --admin_email=admin@example.com --skip-email
	wp rewrite structure '/%year%/%monthnum%/%day%/%postname%/'
fi
# Second user for the password-reset tests (same as tools/install.ts).
wp user get resetme >/dev/null 2>&1 || wp user create resetme resetme@example.com --role=subscriber --user_pass=resetme-Pass-1
echo "reference: $REF_URL (admin / admin)"
