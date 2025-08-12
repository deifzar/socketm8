#!/bin/sh
set -e

echo "🔧 Starting SocketM8 with pre-built Prisma clients..."

# Read database URLs from mounted secret files for runtime
if [ -f "/run/secrets/postgresql_database_url" ]; then
    export PPG_DATABASE_URL=$(cat /run/secrets/postgresql_database_url)
    echo "✅ PostgreSQL database URL loaded for runtime"
else
    echo "❌ WARNING: PostgreSQL database URL secret not found"
fi

if [ -f "/run/secrets/mongodb_database_url" ]; then
    export PMG_DATABASE_URL=$(cat /run/secrets/mongodb_database_url)
    echo "✅ MongoDB database URL loaded for runtime"
else
    echo "❌ WARNING: MongoDB database URL secret not found"
fi

# Check if Prisma clients exist (from build-time generation)
if [ -d "/app/node_modules/.prisma" ]; then
    echo "✅ Using pre-built Prisma clients from build stage"
else
    echo "⚠️  No pre-built Prisma clients found, generating at runtime..."
    npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma
    npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma  
    npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma
    echo "✅ Runtime Prisma clients generated successfully!"
fi

echo "🚀 Starting SocketM8 application..."

# Execute the main command
exec "$@"