# Multi-stage Docker build for SocketM8 production deployment
# Stage 1: Build stage
FROM node:22-alpine AS builder

# Set working directory
WORKDIR /app

# Install dependencies for native modules (required for some Node.js packages)
RUN apk add --no-cache python3 make g++ libc6-compat

# Install pnpm globally
RUN npm install -g pnpm

# Copy package files for dependency installation
COPY package*.json pnpm-lock.yaml* ./

# Install all dependencies (including dev) for build
RUN pnpm install --frozen-lockfile

# Copy source code
COPY . .

# Generate Prisma clients using secret mount directly
# RUN --mount=type=secret,id=build_database_urls,target=/.env \
#   set -a && . /.env && set +a && \
#   npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma && \
#   npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma && \
#   npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma

# Build application
RUN pnpm run build

# Remove dev dependencies after build
RUN pnpm prune --prod

# Stage 2: Production runtime stage
FROM node:22-alpine AS production

# Create non-root user for security
RUN addgroup -g 1001 -S socketm8 && \
  adduser -S socketm8 -u 1001 -G socketm8 && \
  mkdir -p /app/logs && \
  chown socketm8:socketm8 /app/logs

# Set working directory
WORKDIR /app

# Install runtime dependencies only
RUN apk add --no-cache dumb-init

# Install pnpm globally
RUN npm install -g pnpm

# Copy package files and install production dependencies
COPY package*.json pnpm-lock.yaml* ./
RUN pnpm install --prod --frozen-lockfile && \
  pnpm store prune && \
  rm -rf /tmp/*

# Copy built application from builder stage
COPY --from=builder --chown=socketm8:socketm8 /app/dist ./dist
COPY --from=builder --chown=socketm8:socketm8 /app/prisma ./prisma
# COPY --from=builder --chown=socketm8:socketm8 /app/node_modules/.prisma ./node_modules/.prisma

# Copy email templates directory from builder stage
COPY --from=builder --chown=socketm8:socketm8 /app/src/emailtemplates ./src/emailtemplates

# Copy runtime entrypoint script
# COPY --chown=socketm8:socketm8 docker-entrypoint.sh /usr/local/bin/
# RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# Set ownership of the app directory
RUN chown -R socketm8:socketm8 /app

# Switch to non-root user
USER socketm8

# Expose the port the app runs on (dynamic via environment variable)
EXPOSE $SOCKETM8_PORT


# Health check (dynamic port via environment variable)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "const port = process.env.SOCKETM8_PORT || '4000'; require('http').get(\`http://localhost:\${port}/health\`, (res) => { process.exit(res.statusCode === 200 ? 0 : 1) }).on('error', () => process.exit(1))"

# Use dumb-init and custom entrypoint for Prisma generation
# ENTRYPOINT ["dumb-init", "--", "docker-entrypoint.sh"]
ENTRYPOINT ["dumb-init", "--"]

# Generate Prisma clients (no secret mount needed)
# Start the application (passed to entrypoint script)
CMD ["sh", "-c", "\
  export PPG_DATABASE_URL=$(cat /run/secrets/postgresql_database_url) && \
  export PMG_DATABASE_URL=$(cat /run/secrets/mongodb_database_url) && \
  export RabbitMQ_URL=$(cat /run/secrets/rabbitmq_url) && \
  export SMTP_USERNAME=$(cat /run/secrets/smtp_username) && \
  export SMTP_PASSWORD=$(cat /run/secrets/smtp_password) && \
  npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma && \
  npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma && \
  node dist/app.js"]



# CMD ["node", "dist/app.js"]