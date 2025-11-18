# Development Guide

## Prerequisites

### System Requirements
- **Node.js 18+** installed
- **pnpm** package manager (recommended for this project)
- **PostgreSQL 12+** database server
- **MongoDB 5.0+** replica set (3 nodes for production)
- **RabbitMQ 3.x+** message broker
- **TypeScript 5.x** compiler

### Database Setup

#### PostgreSQL Setup
1. Install PostgreSQL and create database:
```sql
CREATE DATABASE cptm8;
CREATE USER cpt_dbuser WITH PASSWORD '!!cpt!!';
GRANT ALL PRIVILEGES ON DATABASE cptm8 TO cpt_dbuser;
```

2. Required tables (managed by Prisma migrations):
```sql
-- User authentication table
CREATE TABLE "User" (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255),
    email VARCHAR(255) NOT NULL UNIQUE,
    role VARCHAR(50) DEFAULT 'user',
    image TEXT,
    colour VARCHAR(10),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Notifications table
CREATE TABLE cptm8notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    severity VARCHAR(20),
    userid UUID,
    userrole VARCHAR(20),
    read BOOLEAN DEFAULT false,
    relativepath TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Security scan tables
CREATE TABLE cptm8domain (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    companyname VARCHAR(255) NOT NULL,
    enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cptm8hostname (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    domain_id UUID REFERENCES cptm8domain(id),
    hostname VARCHAR(255) NOT NULL,
    live BOOLEAN DEFAULT false,
    enabled BOOLEAN DEFAULT true,
    foundfirsttime TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cptm8service (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hostname_id UUID REFERENCES cptm8hostname(id),
    port INTEGER NOT NULL,
    service_name VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cptm8vulnerability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    endpoint_id UUID,
    title VARCHAR(500) NOT NULL,
    severity VARCHAR(50),
    cvss_score DECIMAL(3,1),
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

#### MongoDB Setup
1. Initialize MongoDB replica set:
```bash
# Start MongoDB instances
mongod --replSet rs0 --port 27017 --dbpath /data/mongodb-1
mongod --replSet rs0 --port 27018 --dbpath /data/mongodb-2
mongod --replSet rs0 --port 27019 --dbpath /data/mongodb-3

# Connect to primary and initialize replica set
mongosh --port 27017
rs.initiate({
  _id: "rs0",
  members: [
    { _id: 0, host: "localhost:27017" },
    { _id: 1, host: "localhost:27018" },
    { _id: 2, host: "localhost:27019" }
  ]
})
```

2. Create database and user:
```javascript
use cptm8;
db.createUser({
  user: "cpt_dbuser",
  pwd: "!!cpt!!",
  roles: [{ role: "readWrite", db: "cptm8" }]
});
```

3. Required collections (managed by Prisma):
```javascript
// Support chat messages collection
db.createCollection("support");
```

### Message Queue Setup
1. Install RabbitMQ server
2. Enable management plugin:
```bash
rabbitmq-plugins enable rabbitmq_management
```

3. Create user and configure access:
```bash
sudo rabbitmqctl add_user deifzar deifzar85
sudo rabbitmqctl set_user_tags deifzar administrator
sudo rabbitmqctl set_permissions -p / deifzar ".*" ".*" ".*"
```

4. Create exchanges and queues (automatically done by application):
```bash
# Topic exchange for notifications
Exchange: notifications.topic (type: topic, durable: true)

# Routing keys pattern:
# - email.*
# - sms.*
# - security.{severity}.*
# - app.*
```

## Development Environment

### Environment Configuration

#### Development Environment Variables
Create `.env.development` file:
```bash
# Server configuration
PORT=4000
NODE_ENV=development
CORS="http://localhost:3000 http://localhost:3001"

# PostgreSQL connection
PPG_DATABASE_URL="postgresql://cpt_dbuser:!!cpt!!@localhost:5432/cptm8"

# MongoDB connection (replica set)
MONGODB_DATABASE_URL="mongodb://cpt_dbuser:!!cpt!!@localhost:27017,localhost:27018,localhost:27019/cptm8?replicaSet=rs0"

# RabbitMQ connection
RabbitMQ_URL="amqp://deifzar:deifzar85@localhost:5672"
RabbitMQ_EXCHANGE="notifications.topic"

# Email configuration (optional for development)
SMTP_SERVER="localhost"
SMTP_PORT=1025
SMTP_USERNAME=""
SMTP_PASSWORD=""
```

#### Production Environment Variables
Create `.env.production` file:
```bash
# Server configuration
PORT=4000
NODE_ENV=production
CORS="https://app.example.com https://dashboard.example.com"

# PostgreSQL connection (use Docker secrets in production)
PPG_DATABASE_URL_FILE="/run/secrets/postgresql_database_url"

# MongoDB connection (use Docker secrets in production)
MONGODB_DATABASE_URL_FILE="/run/secrets/mongodb_database_url"

# RabbitMQ connection (use Docker secrets in production)
RabbitMQ_URL_FILE="/run/secrets/rabbitmq_url"
RabbitMQ_EXCHANGE="notifications.topic"

# Email configuration
SMTP_SERVER_FILE="/run/secrets/smtp_server"
SMTP_PORT=587
SMTP_USERNAME_FILE="/run/secrets/smtp_username"
SMTP_PASSWORD_FILE="/run/secrets/smtp_password"
```

### Development Commands

#### Installation
```bash
# Install dependencies
pnpm install

# Generate Prisma clients
pnpm dotenv -e .env.development -- npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma
pnpm dotenv -e .env.development -- npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma
```

#### Build and Run
```bash
# Development server with hot reload
pnpm dev

# Build TypeScript to JavaScript
pnpm build

# Run production build
pnpm prod:build
pnpm prod:start

# Or using npm
npm run dev
npm run build
npm start
```

#### Database Operations
```bash
# Run database migrations (PostgreSQL)
pnpm dotenv -e .env.development -- npx prisma migrate dev --schema ./prisma/prisma-postgresql/schema.prisma

# Deploy migrations (production)
pnpm dotenv -e .env.production -- npx prisma migrate deploy --schema ./prisma/prisma-postgresql/schema.prisma

# Generate Prisma clients
pnpm dotenv -e .env.development -- npx prisma generate --schema ./prisma/prisma-postgresql/schema.prisma
pnpm dotenv -e .env.development -- npx prisma generate --schema ./prisma/prisma-mongodb/schema.prisma

# Generate SQL queries
pnpm dotenv -e .env.development -- npx prisma generate --sql --schema ./prisma/prisma-postgresql/schema.prisma

# Open Prisma Studio (database GUI)
pnpm dotenv -e .env.development -- npx prisma studio --schema ./prisma/prisma-postgresql/schema.prisma
pnpm dotenv -e .env.development -- npx prisma studio --schema ./prisma/prisma-mongodb/schema.prisma --port 5556
```

#### Testing
```bash
# Run tests (not currently implemented)
pnpm test

# Run linter
pnpm eslint src/

# Format code with Prettier
pnpm prettier --write src/
```

## Development Workflow

### 1. Code Organization
- **`src/app.ts`** - Express server setup and application entry point
- **`src/lib/socket/`** - Socket.IO server and event handlers
  - `SocketIOServer.ts` - Main Socket.IO server class
  - `handlers/DashboardHandler.ts` - Dashboard notification handlers
  - `handlers/ChatRoomHandler.ts` - Chat room message handlers
- **`src/lib/rabbitmq/`** - RabbitMQ integration
  - `producer.ts` - Message publisher for notifications
  - `consumer.ts` - Message consumer with Socket.IO integration
- **`src/lib/data.ts`** - PostgreSQL data operations (notifications, users)
- **`src/lib/action.ts`** - MongoDB operations (chat messages)
- **`src/lib/email.ts`** - Email sending utilities
- **`src/lib/types.ts`** - TypeScript type definitions
- **`src/lib/zod.ts`** - Input validation schemas
- **`src/lib/utils/NotificationHelper.ts`** - Error handling and logging utilities
- **`src/lib/helperservicechecks.ts`** - Health check utilities for dependencies
- **`src/prisma-postgresql-db.ts`** - PostgreSQL Prisma client configuration
- **`src/prisma-mongo-db.ts`** - MongoDB Prisma client configuration
- **`prisma/`** - Database schemas and migrations
  - `prisma-postgresql/schema.prisma` - PostgreSQL schema
  - `prisma-mongodb/schema.prisma` - MongoDB schema
  - `prisma-postgresql/sql/` - Custom SQL queries

### 2. Configuration Management
- Environment-specific `.env` files (`.env.development`, `.env.production`)
- Docker secrets for production credentials (mounted at `/run/secrets/`)
- TypeScript configuration in `tsconfig.json`
- ESLint configuration in `eslint.config.mts`

### 3. Database Development

#### Prisma Client Usage
```typescript
// PostgreSQL client
import { postgresqlDBPrismaClient } from "./prisma-postgresql-db";

const notifications = await postgresqlDBPrismaClient.cptm8notifications.findMany({
  where: { userid: userId },
  orderBy: { created_at: 'desc' }
});

// MongoDB client
import { mongoDBPrismaClient } from "./prisma-mongo-db";

const messages = await mongoDBPrismaClient.support.findMany({
  where: { room: "support-chat" },
  orderBy: { timestamp: 'desc' }
});
```

#### Custom SQL Queries
```typescript
import {
  fetchNonReadNotificationsInChatRoomByUserRole,
  fetchNonReadMentionsInChatRoomBetweenUserIdAndSenderId
} from "../../prisma/prisma-postgresql/prisma-postgresql-client-types/sql";

// Execute custom SQL query
const results = await postgresqlDBPrismaClient.$queryRawTyped(
  fetchNonReadNotificationsInChatRoomByUserRole(userrole, room)
);
```

#### Connection Management
- PostgreSQL: Singleton connection via `postgresqlDBPrismaClient`
- MongoDB: Singleton connection via `mongoDBPrismaClient`
- Automatic connection retry: 10 attempts with 5-second intervals
- Graceful disconnection on application shutdown

### 4. Socket.IO Development

#### Event Handlers Pattern
```typescript
// Handler class structure
export class DashboardHandler {
  public handleJoinDashboard(socket: AuthenticatedSocket): void {
    socket.on("join-dashboard", async (data) => {
      try {
        // Validate user
        if (!socket.userData) {
          NotificationHelper.emitDashboardError(
            socket,
            "AUTH_FAILED",
            "User not authenticated"
          );
          return;
        }

        // Perform operation
        const notifications = await fetchNotificationsByUserId(
          socket.userData.id,
          socket.userData.role
        );

        // Emit response
        socket.emit("notification-success", notifications);
      } catch (error) {
        NotificationHelper.emitDashboardError(
          socket,
          "DB_ERROR",
          "Failed to fetch notifications",
          error
        );
      }
    });
  }
}
```

#### Authentication Flow
```typescript
// Authentication middleware in SocketIOServer
this.io.use(async (socket: AuthenticatedSocket, next) => {
  const userEmail = socket.handshake.auth?.userEmail ||
                    socket.handshake.query?.userEmail;

  if (!userEmail) {
    return next(new Error("Authentication error: A valid email is required"));
  }

  const userData = await fetchUserByEmail(userEmail as string);

  if (!userData) {
    return next(new Error("Authentication error: Invalid user email"));
  }

  socket.userData = userData;
  next();
});
```

#### Room Management
```typescript
// Join user-specific rooms for targeted notifications
socket.join(`user:${socket.userData.id}`);
socket.join(`role:${socket.userData.role}`);

// Emit to specific user
io.to(`user:${userId}`).emit("notification-security", data);

// Emit to role-based room
io.to(`role:admin`).emit("urgent-notification", data);

// Emit to chat room
io.to(`chatroom:${roomName}`).emit("messageclient-chatroom", message);
```

### 5. RabbitMQ Development

#### Topic Exchange Routing
```typescript
// Producer: Publish notification to topic exchange
import { publishNotification } from "./lib/rabbitmq/producer";

await publishNotification({
  routingKey: "security.critical.vulnerability",
  message: {
    type: "security",
    severity: "critical",
    message: "Critical vulnerability detected",
    userid: userId,
    userrole: userRole
  }
});

// Consumer: Subscribe to routing patterns
const bindingKeys = [
  "email.#",
  "sms.#",
  "security.*.#",
  "app.#"
];

channel.bindQueue(queue, exchange, bindingKey);
```

#### Message Acknowledgment
```typescript
// Manual acknowledgment mode for reliability
channel.consume(queue, async (msg) => {
  try {
    const notification = JSON.parse(msg.content.toString());

    // Process message
    io.to(`user:${notification.userid}`).emit("toast-notification", notification);

    // Acknowledge successful processing
    channel.ack(msg);
  } catch (error) {
    console.error("Message processing failed:", error);
    // Requeue message for retry
    channel.nack(msg, false, true);
  }
}, { noAck: false });
```

### 6. API Development

#### Health Check Endpoints
```typescript
// Basic health check
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    service: "SocketM8"
  });
});

// Readiness check (validates dependencies)
app.get("/ready", async (req, res) => {
  const [postgresCheck, mongoCheck, rabbitMQCheck] = await Promise.all([
    checkPostgreSQLConnection(),
    checkMongoDBConnection(),
    checkRabbitMQConnection()
  ]);

  const allHealthy = postgresCheck.healthy &&
                     mongoCheck.healthy &&
                     rabbitMQCheck.healthy;

  if (allHealthy) {
    res.status(200).json({ status: "ready", checks: {...} });
  } else {
    res.status(503).json({ status: "not ready", checks: {...} });
  }
});

// Connected users monitoring
app.get("/connected-users", async (req, res) => {
  const users = await socketIOServer.getConnectedUsers();
  res.status(200).json({ connectedUsers: Object.keys(users).length, users });
});
```

## Debugging

### Logging
- Console logging for development (stdout)
- Structured logging with timestamp and context
- Socket event logging with user info and socket ID
- RabbitMQ connection and message logging
- Error logging with stack traces

### Common Debug Commands
```bash
# Enable verbose logging
NODE_ENV=development pnpm dev

# Check database connectivity
psql -h localhost -U cpt_dbuser -d cptm8 -c "SELECT 1;"
mongosh --host localhost:27017 --username cpt_dbuser --password --eval "db.runCommand({ ping: 1 })"

# Check RabbitMQ connectivity
rabbitmq-diagnostics ping
rabbitmq-diagnostics listeners

# Monitor RabbitMQ queues
rabbitmqadmin list queues name messages messages_ready messages_unacknowledged

# Watch TypeScript compilation
pnpm tsc --watch

# Monitor Socket.IO connections
curl http://localhost:4000/connected-users
```

### Browser Developer Tools
```javascript
// Client-side Socket.IO debugging
const socket = io("http://localhost:4000", {
  auth: { userEmail: "user@example.com" }
});

socket.on("connect", () => {
  console.log("Connected:", socket.id);
});

socket.on("disconnect", () => {
  console.log("Disconnected");
});

socket.on("toast-notification", (data) => {
  console.log("Notification:", data);
});

// Enable Socket.IO debug logs
localStorage.debug = '*';
```

## Code Style and Standards

### TypeScript Best Practices
- Use strict type checking (`strict: true`)
- Define interfaces for data structures
- Use type guards for runtime validation
- Implement proper error handling with try/catch
- Use async/await for asynchronous operations
- Use const for immutable variables

### Project Conventions
- File names in PascalCase for classes (e.g., `SocketIOServer.ts`)
- File names in camelCase for utilities (e.g., `helperservicechecks.ts`)
- Database table names in lowercase with underscores
- Socket event names in kebab-case (e.g., `join-dashboard`, `messageclient-chatroom`)
- RabbitMQ routing keys use dot notation (e.g., `security.critical.vulnerability`)
- Use Zod for input validation
- Use Prisma for database operations (avoid raw SQL unless necessary)

### Error Handling Pattern
```typescript
try {
  // Validate input
  const validatedData = schema.safeParse(input);
  if (!validatedData.success) {
    return { success: false, errors: validatedData.error.flatten().fieldErrors };
  }

  // Perform operation
  const result = await databaseOperation(validatedData.data);

  return { success: true, data: result };
} catch (error) {
  console.error("Operation failed:", error);
  throw new Error(`Failed to perform operation: ${error}`);
}
```

## Testing Strategy

⚠️ **Current Status:** No unit or integration tests are currently implemented.

### Recommended Unit Tests
- Test data validation functions (Zod schemas)
- Test database operations with mock Prisma clients
- Test NotificationHelper utility functions
- Test Socket.IO event handlers with mock sockets
- Test RabbitMQ producer/consumer logic

### Recommended Integration Tests
- Test Socket.IO authentication flow
- Test chat room joining and messaging
- Test notification delivery via Socket.IO
- Test RabbitMQ message routing and consumption
- Test database operations with test databases
- Test health check endpoints

### Recommended End-to-End Tests
- Test complete notification workflow (RabbitMQ → Socket.IO → Client)
- Test chat messaging with multiple connected users
- Test authentication failures and error handling
- Test graceful shutdown and reconnection
- Test concurrent user connections

### Example Test Structure
```bash
# Create test files
mkdir -p src/__tests__
touch src/__tests__/data.test.ts
touch src/__tests__/socket.test.ts
touch src/__tests__/rabbitmq.test.ts

# Install testing dependencies
pnpm add -D jest @types/jest ts-jest supertest @types/supertest

# Configure Jest
npx ts-jest config:init

# Run tests
pnpm test
```

### Example Test
```typescript
// src/__tests__/data.test.ts
import { fetchUserByEmail } from "../lib/data";
import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";

jest.mock("../prisma-postgresql-db");

describe("fetchUserByEmail", () => {
  it("should return user when email exists", async () => {
    const mockUser = {
      id: "123",
      email: "test@example.com",
      name: "Test User",
      role: "user"
    };

    (postgresqlDBPrismaClient.user.findUnique as jest.Mock).mockResolvedValue(mockUser);

    const result = await fetchUserByEmail("test@example.com");
    expect(result).toEqual(mockUser);
  });

  it("should return null when email does not exist", async () => {
    (postgresqlDBPrismaClient.user.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await fetchUserByEmail("nonexistent@example.com");
    expect(result).toBeNull();
  });
});
```

## Performance Considerations

### Socket.IO Performance
- Configure ping timeout (currently 60 seconds)
- Use rooms for targeted message delivery
- Implement connection throttling for DoS protection
- Monitor connected users count
- Implement message rate limiting per user

### Database Performance
- Use Prisma query optimization
- Implement database connection pooling
- Use indexes on frequently queried columns
- Batch operations where possible
- Monitor query performance with Prisma logging

### Message Queue Performance
- Configure prefetch count for consumers
- Use durable queues for reliability
- Monitor queue depth and processing rates
- Implement dead letter queues for failed messages
- Use topic exchanges for efficient routing

## Security Considerations

### Authentication Security
- Validate user credentials on every socket connection
- Use JWT tokens for stateless authentication
- Implement session timeout and refresh
- Validate email format and user existence

### Database Security
- Use parameterized queries (Prisma handles this)
- Implement proper connection string security
- Use least privilege database accounts
- Store credentials in Docker secrets (production)
- Enable SSL/TLS for database connections

### API Security
- Input validation with Zod on all endpoints
- Rate limiting for API calls
- CORS configuration for allowed origins
- Secure configuration management
- Sanitize chat messages with DOMPurify

### WebSocket Security
- Validate socket events and payloads
- Implement message rate limiting
- Sanitize user-generated content
- Use HTTPS/WSS in production
- Implement proper error handling without leaking sensitive data

## Deployment

### Development Deployment
```bash
# Start dependencies
docker-compose up -d postgresql mongodb rabbitmq

# Run application
pnpm dev
```

### Production Deployment

#### Docker Build
```bash
# Build production image
docker build -t socketm8:latest .

# Run container
docker run -d \
  --name socketm8 \
  -p 4000:4000 \
  --env-file .env.production \
  --secret postgresql_database_url \
  --secret mongodb_database_url \
  --secret rabbitmq_url \
  socketm8:latest
```

#### Environment Setup
- Use Docker secrets for sensitive credentials
- Configure reverse proxy (nginx/traefik) for WebSocket support
- Enable SSL/TLS certificates
- Set appropriate resource limits (memory, CPU)
- Configure monitoring and alerting
- Set up log aggregation (Vector → OpenSearch)

#### Docker Compose Production
```yaml
services:
  socketm8:
    image: socketm8:latest
    environment:
      NODE_ENV: production
      PORT: 4000
    secrets:
      - postgresql_database_url
      - mongodb_database_url
      - rabbitmq_url
    ports:
      - "4000:4000"
    restart: on-failure:3
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:4000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

## Troubleshooting

### Common Issues

1. **Database connection failures**
   - Check PostgreSQL/MongoDB service status
   - Verify connection strings in environment variables
   - Check network connectivity
   - Verify credentials and permissions

2. **RabbitMQ connection issues**
   - Verify RabbitMQ service is running
   - Check user permissions and virtual host
   - Verify exchange and queue configuration
   - Check firewall rules

3. **Socket.IO authentication failures**
   - Verify user email is being sent in handshake
   - Check user exists in database
   - Verify database connection
   - Check CORS configuration

4. **Port conflicts**
   - Ensure port 4000 is available
   - Check for other services using the port
   - Modify PORT environment variable if needed

5. **Prisma client errors**
   - Regenerate Prisma clients after schema changes
   - Verify database connection strings
   - Run migrations before generating clients
   - Check Prisma schema syntax

6. **TypeScript compilation errors**
   - Check TypeScript version compatibility
   - Verify tsconfig.json configuration
   - Clear dist folder and rebuild
   - Check for type definition conflicts

### Debug Checklist
- [ ] Environment files configured (`.env.development` or `.env.production`)
- [ ] PostgreSQL accessible and schema created
- [ ] MongoDB replica set initialized and accessible
- [ ] RabbitMQ accessible and exchanges/queues created
- [ ] Prisma clients generated for both databases
- [ ] Dependencies installed (`pnpm install`)
- [ ] TypeScript compiled successfully (`pnpm build`)
- [ ] Ports not blocked by firewall
- [ ] CORS origins configured correctly
- [ ] Log files for error messages

### Monitoring and Logs
```bash
# Check application logs
docker logs -f socketm8

# Check PostgreSQL logs
docker logs -f postgresqlm8

# Check MongoDB logs
docker logs -f mongodb-1

# Check RabbitMQ logs
docker logs -f rabbitmqm8

# Check connected Socket.IO users
curl http://localhost:4000/connected-users

# Check health status
curl http://localhost:4000/health

# Check readiness status
curl http://localhost:4000/ready
```
