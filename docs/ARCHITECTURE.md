# SocketM8 Architecture Documentation

**Date:** November 18, 2025
**Last Updated:** November 18, 2025
**Version:** 1.0

## Overview

SocketM8 is a TypeScript-based Socket.IO server designed for real-time communication in cybersecurity penetration testing platforms. It provides authenticated WebSocket connections, chat functionality, security notifications, and integrates with RabbitMQ for message queuing and dual databases (PostgreSQL + MongoDB) for data persistence.

## System Architecture

### High-Level Architecture
```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   DashboardM8   │    │   Web Clients   │    │   Other Services│
│   (Next.js)     │    │                 │    │   (Scanners)    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
         │                       │                       │
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │
                                 ▼
                    ┌─────────────────────┐
                    │   SocketM8 Server   │
                    │   (Socket.IO)       │
                    │   + Express Health  │
                    └─────────────────────┘
                                 │
                 ┌───────────────┼───────────────┐
                 │               │               │
                 ▼               ▼               ▼
    ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
    │   Dashboard     │ │   Chat Room     │ │   Notification  │
    │   Handler       │ │   Handler       │ │   Handler       │
    └─────────────────┘ └─────────────────┘ └─────────────────┘
                 │               │               │
                 └───────────────┼───────────────┘
                                 │
                 ┌───────────────┼───────────────┐
                 │               │               │
                 ▼               ▼               ▼
    ┌─────────────────┐ ┌─────────────────┐ ┌─────────────────┐
    │   PostgreSQL    │ │   MongoDB       │ │   RabbitMQ      │
    │   (Security)    │ │   (Chat)        │ │   (Messaging)   │
    └─────────────────┘ └─────────────────┘ └─────────────────┘
```

## Component Architecture

### 1. Application Entry Point (`src/app.ts`)

**Purpose:** Express server setup and SocketIOServer initialization
**Responsibilities:**
- Express server creation
- Health check endpoint configuration
- Socket.IO server instantiation
- Connected users monitoring
- Graceful shutdown handling

**Key Features:**
- Health check at `/health` (liveness probe)
- Connected users endpoint at `/connected-users`
- CORS configuration from environment
- Graceful shutdown on SIGTERM/SIGINT

**Code Size:** ~100 lines

### 2. Socket.IO Server (`src/lib/socket/SocketIOServer.ts`)

**Purpose:** Main Socket.IO server with authentication middleware
**Pattern:** Class-based architecture with modular handlers
**Responsibilities:**
- Socket.IO server initialization
- Authentication middleware
- Event handler coordination
- RabbitMQ consumer management
- Connection lifecycle management

**Key Features:**
- Authentication via email in handshake
- User data attachment to socket
- Personal room joining (`user:{userId}`, `role:{userRole}`)
- Modular event handlers
- Ping timeout: 60 seconds

**Authentication Flow:**
```typescript
1. Socket connects with email in auth/query
2. fetchUserByEmail() validates against PostgreSQL
3. User data attached to socket.userData
4. Socket joins personal rooms
5. Handlers registered for events
```

### 3. Event Handler Architecture

#### Dashboard Handler (`src/lib/socket/handlers/DashboardHandler.ts`)

**Purpose:** User dashboard join and notification fetching
**Events:**
- `join-dashboard` - User authentication and notification fetching
- `notification-security` / `notification-message` - Typed notification delivery

**Responsibilities:**
- User validation
- Notification retrieval from PostgreSQL
- Notification cleanup (30 days read, 6 months unread)
- Error handling and logging

**Database Operations:**
- `fetchNotificationsByUserId()` - User-specific notifications
- `cleanUpNotificationsByUserId()` - Retention policy enforcement

#### Chat Room Handler (`src/lib/socket/handlers/ChatRoomHandler.ts`)

**Purpose:** Chat room management and message handling
**Events:**
- `join-chatroom` - Room joining with user validation
- `messageserver-chatroom` - Client to server messages
- `messageclient-chatroom` - Server to client messages
- `user-joined-chatroom` - Room join announcements

**Responsibilities:**
- Room joining validation
- Message sanitization (DOMPurify)
- Message storage in MongoDB
- Message broadcasting
- User join announcements

**Security Features:**
- HTML sanitization for all messages
- Zod schema validation
- User authentication required
- Room-based message isolation

#### Notification Handler (`src/lib/socket/handlers/NotificationHandler.ts`)

**Purpose:** Chat mention notifications
**Events:**
- `user-notify-chatroom` - Chat mention processing
- `toast-notification` - UI notification delivery
- `urgent-notification` - High-priority alerts

**Responsibilities:**
- Chat mention detection
- Notification deduplication
- PostgreSQL notification creation
- Real-time notification delivery
- Role-based notification targeting

**Notification Types:**
```typescript
enum notificationeventtype {
  success = "success",
  warning = "warning",
  error = "error",
  message = "message",
  security = "security"
}
```

### 4. Database Layer

#### PostgreSQL Client (`src/prisma-postgresql-db.ts`)

**Purpose:** PostgreSQL connection for security platform data
**Technology:** Prisma Client
**Schema Location:** `prisma/prisma-postgresql/schema.prisma`

**Key Models:**
- `User` - User accounts (id, email, name, role, image, colour)
- `cptm8notifications` - Notification system
- `cptm8domain`, `cptm8hostname` - Security scan data
- `cptm8service`, `cptm8vulnerability` - Vulnerability tracking
- `cptm8endpoint` - HTTP endpoint data

**Connection Features:**
- Prisma Client connection pooling
- Schema-specific client generation
- SQL query support via `prisma/prisma-postgresql/sql/`

#### MongoDB Client (`src/prisma-mongodb-db.ts`)

**Purpose:** MongoDB connection for chat messages
**Technology:** Prisma Client
**Schema Location:** `prisma/prisma-mongodb/schema.prisma`

**Key Collections:**
- `support` - Chat messages with sender info and room management

**Document Structure:**
```typescript
{
  id: String @id @default(auto()) @map("_id") @db.ObjectId
  room: String
  senderId: String
  senderName: String
  senderEmail: String
  senderRole: String
  message: String
  timestamp: DateTime @default(now())
}
```

#### Data Access Layer (`src/lib/data.ts`)

**Purpose:** PostgreSQL data operations
**Pattern:** Functional approach with Prisma queries

**Key Functions:**
- `fetchUserByEmail()` - User authentication
- `fetchUserById()` - User data retrieval
- `fetchNotificationsByUserId()` - Notification retrieval
- `cleanUpNotificationsByUserId()` - Retention policy (30 days read, 6 months unread)
- `existNonReadNotificationsInChatRoomForUserRole()` - Deduplication

**SQL Queries:**
- Custom SQL in `prisma/prisma-postgresql/sql/`
- Parameter order: `(userrole, room)` for role-based queries

#### Action Layer (`src/lib/action.ts`)

**Purpose:** MongoDB operations
**Pattern:** Functional approach with Prisma queries

**Key Functions:**
- `sendChatMessage()` - Store chat messages in MongoDB
- Message validation before storage
- Error handling and logging

### 5. RabbitMQ Integration

#### Producer (`src/lib/rabbitmq/producer.ts`)

**Purpose:** Topic exchange producer for notifications
**Technology:** amqplib
**Exchange:** `notifications.topic` (topic exchange)

**Routing Keys:**
- `email.{category}` - Email notifications
- `sms.{category}` - SMS notifications
- `security.{severity}.{event}` - Security events (critical, high, medium, low)
- `app.{category}` - Application notifications

**Features:**
- Persistent messages (deliveryMode: 2)
- Timestamp and source metadata
- JSON message format
- Error handling and logging

#### Consumer (`src/lib/rabbitmq/consumer.ts`)

**Purpose:** Topic exchange consumer with Socket.IO integration
**Exchange:** Configured via `RabbitMQ_EXCHANGE` environment variable
**Queue:** Auto-generated exclusive queue

**Routing Patterns:**
- Subscribes to all patterns: `#` (all messages)
- Parses routing keys for event categorization
- Delivers to Socket.IO clients via personal rooms

**Message Flow:**
```
Scanner Service → RabbitMQ Producer → notifications.topic Exchange
                                              ↓
                                      Consumer (SocketM8)
                                              ↓
                                    Socket.IO emit to user:{userId}
```

**Features:**
- Auto-reconnect on connection loss
- Message acknowledgment
- Error handling and logging
- Graceful shutdown support

### 6. Utilities and Helpers

#### NotificationHelper (`src/lib/utils/NotificationHelper.ts`)

**Purpose:** Standardized error handling and logging
**Pattern:** Static utility class

**Key Methods:**
- `emitChatRoomError()` - Chat room error emission
- `emitDashboardError()` - Dashboard error emission
- `emitMentionError()` - Mention error emission
- `logSuccess()` - Success logging with socket context
- `logError()` - Error logging with socket context

**Error Types:**
```typescript
type ErrorType = "AUTH_FAILED" | "DB_ERROR" | "INTERNAL_ERROR" | "VALIDATION_ERROR"
```

**Logging Format:**
```typescript
[Context] Message - Socket: {socketId} | User: {userId} | Additional: {data}
```

#### Type Definitions (`src/lib/types.ts`)

**Purpose:** TypeScript type definitions
**Key Types:**
- `AuthenticatedSocket` - Socket with user data
- `notificationeventtype` - Notification types enum
- `ChatMessage` - Chat message structure
- `RabbitMQMessage` - Message queue format

#### Input Validation (`src/lib/zod.ts`)

**Purpose:** Zod schemas for input validation
**Schemas:**
- `chatMessageSchema` - Chat message validation
- `userNotifySchema` - Mention notification validation
- `joinChatRoomSchema` - Room joining validation

## Design Patterns

### 1. Dependency Injection
- Handlers receive Socket.IO server instance
- Database clients injected at module level
- Configuration via environment variables

### 2. Middleware Pattern
- Socket.IO authentication middleware
- Request validation middleware
- Error handling middleware

### 3. Event-Driven Architecture
- Socket.IO event-based communication
- RabbitMQ message-driven notifications
- Asynchronous message processing

### 4. Repository Pattern
- Data layer abstraction (data.ts, action.ts)
- Database-specific clients isolated
- Query encapsulation

### 5. Strategy Pattern
- Different handlers for different event types
- Pluggable notification strategies
- Flexible routing key patterns

## Concurrency and Performance

### Socket.IO Configuration
- Ping timeout: 60 seconds
- Connection pooling via underlying HTTP server
- Room-based message targeting (reduces broadcast overhead)

### Database Connection Pooling
- Prisma Client automatic connection pooling
- Dual database strategy (PostgreSQL + MongoDB)
- Connection reuse across requests

### RabbitMQ Integration
- Asynchronous message consumption
- Non-blocking message delivery
- Topic exchange for efficient routing

### Error Handling
- Try-catch blocks in all async operations
- Graceful error emission to clients
- Comprehensive logging for debugging

## Security Architecture

### Authentication
- Email-based authentication on connection
- User validation against PostgreSQL
- User data attachment to socket

### Authorization
- Role-based room joining (`user:{userId}`, `role:{userRole}`)
- User-specific data retrieval
- Message sender validation

### Input Validation
- Zod schema validation for all inputs
- HTML sanitization with DOMPurify
- SQL injection prevention via Prisma

### Data Protection
- Secrets loaded from Docker secrets (`*_FILE` pattern)
- Environment variable configuration
- CORS origin whitelisting

## Deployment Architecture

### Docker Configuration
- Multi-stage build for optimization
- Non-root user execution
- Health check endpoint
- Secret mounting support

### Environment Variables
```
PORT - Server port (default: 4000)
CORS - Space-separated allowed origins
PPG_DATABASE_URL - PostgreSQL connection
MONGODB_DATABASE_URL - MongoDB connection
RabbitMQ_URL - RabbitMQ connection
RabbitMQ_EXCHANGE - Exchange name for consumer
```

### Health Checks
- `/health` - Liveness probe (always 200 OK)
- `/connected-users` - Monitoring endpoint (returns count and user list)

## Message Flow Diagrams

### Dashboard Join Flow
```
1. Client emits "join-dashboard"
2. DashboardHandler validates user
3. fetchNotificationsByUserId() retrieves notifications
4. cleanUpNotificationsByUserId() enforces retention
5. Socket emits notifications to client
6. Client dashboard updates
```

### Chat Message Flow
```
1. Client emits "messageserver-chatroom"
2. ChatRoomHandler validates message
3. DOMPurify sanitizes HTML
4. sendChatMessage() stores in MongoDB
5. Socket broadcasts to room via "messageclient-chatroom"
6. All room members receive message
```

### Security Notification Flow
```
1. Scanner service completes scan
2. RabbitMQ producer publishes to security.{severity}.scan_complete
3. SocketM8 consumer receives message
4. Consumer emits to user:{userId} room
5. Client receives real-time notification
6. UI toast notification displays
```

## Code Organization

```
src/
├── app.ts                          # Express + Socket.IO server entry point
├── lib/
│   ├── socket/
│   │   ├── SocketIOServer.ts      # Main Socket.IO server class
│   │   └── handlers/
│   │       ├── DashboardHandler.ts # Dashboard events
│   │       ├── ChatRoomHandler.ts  # Chat room events
│   │       └── NotificationHandler.ts # Notification events
│   ├── rabbitmq/
│   │   ├── producer.ts             # RabbitMQ message publisher
│   │   └── consumer.ts             # RabbitMQ message consumer
│   ├── data.ts                     # PostgreSQL data layer
│   ├── action.ts                   # MongoDB action layer
│   ├── types.ts                    # TypeScript type definitions
│   ├── zod.ts                      # Input validation schemas
│   └── utils/
│       └── NotificationHelper.ts   # Error handling utilities
├── prisma-postgresql-db.ts         # PostgreSQL Prisma client
└── prisma-mongodb-db.ts            # MongoDB Prisma client
```

## Scalability Considerations

### Current Architecture
- Single instance Socket.IO server
- In-memory socket management
- Direct database connections

### Horizontal Scaling Requirements
- Redis adapter for Socket.IO multi-instance
- Sticky session load balancing
- Shared state management
- RabbitMQ clustering

### Vertical Scaling
- Node.js event loop efficiency
- Socket.IO room-based targeting
- Database connection pooling
- Prisma query optimization

## Monitoring and Observability

### Logging
- Console logging with structured format
- Socket context in all logs
- Error stack traces included
- Success/error categorization

### Metrics
- Connected users count (`/connected-users`)
- Socket connection/disconnection events
- Message processing logs
- RabbitMQ consumption logs

### Health Checks
- HTTP `/health` endpoint
- RabbitMQ connection status
- Database connection validation
- Socket.IO server status

## Future Architectural Improvements

### Short-term (Medium Priority)
1. Add Redis adapter for horizontal scaling
2. Implement structured logging (Winston/Pino)
3. Add Prometheus metrics endpoints
4. Implement rate limiting per socket
5. Add comprehensive error recovery

### Long-term (Low Priority)
1. Microservice decomposition (chat, notifications, dashboard)
2. GraphQL subscription alternative
3. WebRTC for peer-to-peer chat
4. Event sourcing for chat history
5. CQRS pattern for read/write separation

## References

- Socket.IO Documentation: https://socket.io/docs/v4/
- Prisma Documentation: https://www.prisma.io/docs
- RabbitMQ Topic Exchange: https://www.rabbitmq.com/tutorials/tutorial-five-javascript.html
- Express.js Documentation: https://expressjs.com/
