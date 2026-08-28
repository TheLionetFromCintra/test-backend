#!/usr/bin/env bash
set -euo pipefail

API_DB=${API_TEST_DB:-tinder_test}
SWIPE_DB=${SWIPE_TEST_DB:-tinder_swipes_test}

docker exec tinder-postgres psql -U tinder -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$API_DB'" \
  | grep -q 1 || docker exec tinder-postgres createdb -U tinder "$API_DB"
docker exec tinder-swipe-postgres psql -U tinder -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$SWIPE_DB'" \
  | grep -q 1 || docker exec tinder-swipe-postgres createdb -U tinder "$SWIPE_DB"

DATABASE_URL="postgres://tinder:tinder@localhost:5432/$API_DB" \
  node ./node_modules/.bin/node-pg-migrate -m services/api/migrations up > /dev/null
DATABASE_URL="postgres://tinder:tinder@localhost:5433/$SWIPE_DB" \
  node ./node_modules/.bin/node-pg-migrate -m services/swipe/migrations up > /dev/null

echo "тестовые базы готовы: $API_DB, $SWIPE_DB"
