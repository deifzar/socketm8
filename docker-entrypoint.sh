#!/bin/sh
set -e

echo "🔧 Starting SocketM8 with runtime secret loading..."

# Load database URLs from mounted secret files
if [ -f "/run/secrets/postgresql_database_url" ]; then
    export PPG_DATABASE_URL=$(cat /run/secrets/postgresql_database_url)
    echo "✅ PostgreSQL database URL loaded"
else
    echo "❌ ERROR: PostgreSQL database URL secret not found"
    exit 1
fi

if [ -f "/run/secrets/mongodb_database_url" ]; then
    export PMG_DATABASE_URL=$(cat /run/secrets/mongodb_database_url)
    echo "✅ MongoDB database URL loaded"
else
    echo "❌ ERROR: MongoDB database URL secret not found"
    exit 1
fi

# Load RabbitMQ URL
if [ -f "/run/secrets/rabbitmq_url" ]; then
    export RabbitMQ_URL=$(cat /run/secrets/rabbitmq_url)
    echo "✅ RabbitMQ URL loaded"
else
    echo "❌ ERROR: RabbitMQ URL secret not found"
    exit 1
fi

# Load SMTP credentials
if [ -f "/run/secrets/smtp_username" ]; then
    export SMTP_USERNAME=$(cat /run/secrets/smtp_username)
    echo "✅ SMTP username loaded"
else
    echo "⚠️  WARNING: SMTP username secret not found"
fi

if [ -f "/run/secrets/smtp_password" ]; then
    export SMTP_PASSWORD=$(cat /run/secrets/smtp_password)
    echo "✅ SMTP password loaded"
else
    echo "⚠️  WARNING: SMTP password secret not found"
fi

# Generate Prisma clients at runtime (using real database URLs)
echo "🔧 Generating Prisma clients..."
npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma
npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma
npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma
echo "✅ Prisma clients generated successfully!"

echo "🚀 Starting SocketM8 application..."

# Execute the main command passed as arguments
exec "$@"