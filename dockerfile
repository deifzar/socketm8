# Multi-stage Docker build for SocketM8 production deployment
# Stage 1: Build stage
FROM node:22-alpine AS builder

# Set working directory
WORKDIR /app

# Install dependencies for native modules (required for some Node.js packages)
RUN apk add --no-cache python3 make g++ libc6-compat

# Copy package files for dependency installation
COPY package*.json pnpm-lock.yaml* ./

# Install dependencies (including dev dependencies for build)
RUN npm ci --only=production && npm cache clean --force

# Copy source code
COPY . .

# Generate Prisma clients using secret mount for database URLs
# Mount the build database URLs file where Prisma expects it
RUN --mount=type=secret,id=build_database_urls,target=/app/.env \
  npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma && \
  npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma && \
  npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma

# Build TypeScript to JavaScript
RUN npm run build 2>/dev/null || npx tsc --outDir dist --rootDir src

# Stage 2: Production runtime stage
FROM node:22-alpine AS production

# Create non-root user for security
RUN addgroup --system -gid 1001 socketm8 && \
  adduser --system socketm8 -u 1001 -G socketm8

# Set working directory
WORKDIR /app

# Install runtime dependencies only
RUN apk add --no-cache dumb-init

# Copy package files and install production dependencies
COPY package*.json ./
RUN npm ci --only=production && \
  npm cache clean --force && \
  rm -rf /tmp/*

# Copy built application from builder stage
COPY --from=builder --chown=socketm8:socketm8 /app/dist ./dist
COPY --from=builder --chown=socketm8:socketm8 /app/prisma ./prisma
COPY --from=builder --chown=socketm8:socketm8 /app/node_modules/.prisma ./node_modules/.prisma

# Copy email templates directory from builder stage
COPY --from=builder --chown=socketm8:socketm8 /app/src/emailtemplates ./src/emailtemplates

# Set ownership of the app directory
RUN chown -R socketm8:socketm8 /app

# Switch to non-root user
USER socketm8

# Expose the port the app runs on
EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:4000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) }).on('error', () => process.exit(1))"

# Use dumb-init to handle signals properly in containers
ENTRYPOINT ["dumb-init", "--"]

# Start the application
CMD ["node", "dist/app.js"]