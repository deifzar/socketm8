#!/bin/sh
set -e

echo "🔧 Starting SocketM8 with runtime secret loading and .env generation..."

# Load database URLs from mounted secret files
if [ -f "/run/secrets/postgresql_database_url" ]; then
    export PPG_DATABASE_URL=$(cat /run/secrets/postgresql_database_url)
    echo "PPG_DATABASE_URL=\"$PPG_DATABASE_URL\"" >> /app/.env
    echo "✅ PostgreSQL database URL loaded and written to .env"
else
    echo "❌ ERROR: PostgreSQL database URL secret not found"
    exit 1
fi

if [ -f "/run/secrets/mongodb_database_url" ]; then
    export PMG_DATABASE_URL=$(cat /run/secrets/mongodb_database_url)
    echo "PMG_DATABASE_URL=\"$PMG_DATABASE_URL\"" >> /app/.env
    echo "✅ MongoDB database URL loaded and written to .env"
else
    echo "❌ ERROR: MongoDB database URL secret not found"
    exit 1
fi

# Load RabbitMQ URL
if [ -f "/run/secrets/rabbitmq_url" ]; then
    export RabbitMQ_URL=$(cat /run/secrets/rabbitmq_url)
    echo "RabbitMQ_URL=\"$RabbitMQ_URL\"" >> /app/.env
    echo "✅ RabbitMQ URL loaded and written to .env"
else
    echo "❌ ERROR: RabbitMQ URL secret not found"
    exit 1
fi

# Load SMTP credentials
if [ -f "/run/secrets/smtp_username" ]; then
    export SMTP_USERNAME=$(cat /run/secrets/smtp_username)
    echo "SMTP_USERNAME=\"$SMTP_USERNAME\"" >> /app/.env
    echo "✅ SMTP username loaded and written to .env"
else
    echo "⚠️  WARNING: SMTP username secret not found"
fi

if [ -f "/run/secrets/smtp_password" ]; then
    export SMTP_PASSWORD=$(cat /run/secrets/smtp_password)
    echo "SMTP_PASSWORD=\"$SMTP_PASSWORD\"" >> /app/.env
    echo "✅ SMTP password loaded and written to .env"
else
    echo "⚠️  WARNING: SMTP password secret not found"
fi

# Add other environment variables from Docker Compose to .env file
echo "" >> /app/.env
echo "# Environment variables from Docker Compose" >> /app/.env
[ ! -z "$NODE_ENV" ] && echo "NODE_ENV=\"$NODE_ENV\"" >> /app/.env
[ ! -z "$PORT" ] && echo "PORT=\"$PORT\"" >> /app/.env
[ ! -z "$RabbitMQ_EXCHANGE" ] && echo "RabbitMQ_EXCHANGE=\"$RabbitMQ_EXCHANGE\"" >> /app/.env
[ ! -z "$SMTP_SERVER" ] && echo "SMTP_SERVER=\"$SMTP_SERVER\"" >> /app/.env
[ ! -z "$SMTP_PORT" ] && echo "SMTP_PORT=\"$SMTP_PORT\"" >> /app/.env
[ ! -z "$SMTP_EMAILSENDER" ] && echo "SMTP_EMAILSENDER=\"$SMTP_EMAILSENDER\"" >> /app/.env
[ ! -z "$NEXT_BASE_URL" ] && echo "NEXT_BASE_URL=\"$NEXT_BASE_URL\"" >> /app/.env
[ ! -z "$NEXT_PUBLIC_SOCKET_SERVER" ] && echo "NEXT_PUBLIC_SOCKET_SERVER=\"$NEXT_PUBLIC_SOCKET_SERVER\"" >> /app/.env
[ ! -z "$USER_EMAIL_DOMAIN" ] && echo "USER_EMAIL_DOMAIN=\"$USER_EMAIL_DOMAIN\"" >> /app/.env
[ ! -z "$CORS" ] && echo "CORS=\"$CORS\"" >> /app/.env

echo "📄 Generated .env file with all secrets and environment variables"

# Set proper permissions on .env file
chown socketm8:socketm8 /app/.env
chmod 600 /app/.env

# Generate Prisma clients at runtime (using real database URLs)
echo "🔧 Generating Prisma clients..."
npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma
npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma
npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma
echo "✅ Prisma clients generated successfully!"

echo "🚀 Starting SocketM8 application..."

# Execute the main command passed as arguments
exec "$@"