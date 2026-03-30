#!/bin/bash
set -e

echo "Starting Jarvis development environment..."

# Start Docker services if not running
if ! docker compose ps --status running | grep -q postgres; then
  echo "Starting PostgreSQL and Redis..."
  docker compose up -d
  sleep 2
fi

# Run migrations
echo "Running database migrations..."
npx knex migrate:latest --knexfile knexfile.ts 2>/dev/null || echo "Migrations skipped (DB may not be ready yet)"

# Start server and client concurrently
echo "Starting server and client..."
npx tsx watch --clear-screen=false server/src/index.ts &
SERVER_PID=$!

cd client && npx vite &
CLIENT_PID=$!

trap "kill $SERVER_PID $CLIENT_PID 2>/dev/null; exit" SIGINT SIGTERM

wait
