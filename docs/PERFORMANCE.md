# SocketM8 Performance Optimization Guide

**Date:** November 18, 2025
**Last Updated:** November 18, 2025
**Focus:** Performance bottlenecks and optimization strategies

## Overview

This document analyzes the current performance characteristics of SocketM8 and provides specific recommendations for optimization across different system components. SocketM8 is a real-time Socket.IO communication server that handles WebSocket connections, chat messaging, notifications, and integrates with PostgreSQL, MongoDB, and RabbitMQ.

## Current Performance Analysis

### 1. Socket.IO Performance

#### Current Configuration

**Strengths:**
- Ping timeout configured at 60 seconds for stable connections
- Room-based message delivery for targeted notifications
- Efficient user authentication middleware
- CORS properly configured for security

**Areas for Improvement:**

**Connection Scalability (MEDIUM IMPACT)**
- **Location:** `src/lib/socket/SocketIOServer.ts`
- **Issue:** No connection throttling or rate limiting
- **Impact:** Potential DoS vulnerability, resource exhaustion

```typescript
// CURRENT CODE - No connection limits
this.io.on("connection", (socket: AuthenticatedSocket) => {
  // Process all connections without limits
});
```

**Memory Usage (MEDIUM IMPACT)**
- **Location:** `getConnectedUsers()` method
- **Issue:** Fetches all sockets and processes in memory
- **Impact:** High memory usage with many concurrent users

```typescript
// CURRENT CODE
public getConnectedUsers(): Promise<{ [socketId: string]: any }> {
  return new Promise((resolve) => {
    this.io.fetchSockets().then((sockets) => {
      const users: { [userid: string]: any } = {};
      sockets.forEach((socket: any) => {
        // Process all sockets in memory
      });
      resolve(users);
    });
  });
}
```

**Event Handler Inefficiency (LOW IMPACT)**
- **Location:** `src/lib/socket/handlers/`
- **Issue:** Multiple database queries per event without caching
- **Impact:** Increased database load, slower response times

### 2. Database Performance

#### PostgreSQL Performance

**Query Inefficiencies (MEDIUM IMPACT)**
- **Location:** `src/lib/data.ts`
- **Issue:** Multiple separate queries instead of batch operations
- **Impact:** Increased I/O, higher latency

```typescript
// CURRENT CODE - Multiple queries for cleanup
await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
  where: { read: true, created_at: { lt: d1 } }
});
await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
  where: { read: false, created_at: { lt: d6 } }
});
```

**Custom SQL Query Pattern (LOW IMPACT)**
- **Location:** `prisma/prisma-postgresql/sql/`
- **Issue:** No caching for frequently used queries
- **Impact:** Redundant database round trips

**Connection Management (MEDIUM IMPACT)**
- **Location:** `src/prisma-postgresql-db.ts`
- **Issue:** Default Prisma connection pool settings
- **Impact:** May not be optimal for high-concurrency scenarios

#### MongoDB Performance

**Replica Set Reads (LOW IMPACT)**
- **Location:** `src/prisma-mongo-db.ts`
- **Issue:** No read preference configuration
- **Impact:** All reads go to primary, missing read scaling opportunities

**Chat Message Queries (MEDIUM IMPACT)**
- **Location:** `src/lib/action.ts`
- **Issue:** No pagination or limits on message queries
- **Impact:** Large result sets loaded into memory

### 3. RabbitMQ Performance

#### Current Configuration

**Strengths:**
- Topic exchange for flexible routing
- Manual acknowledgment for reliability
- Graceful shutdown handling

**Areas for Improvement:**

**Consumer Prefetch (MEDIUM IMPACT)**
- **Location:** `src/lib/rabbitmq/consumer.ts`
- **Issue:** No prefetch count configured
- **Impact:** Suboptimal message distribution across consumers

```typescript
// CURRENT CODE - Missing prefetch configuration
await channel.consume(
  queue,
  async (msg) => { /* process */ },
  { noAck: false }
);
```

**Message Serialization (LOW IMPACT)**
- **Location:** Message producer/consumer
- **Issue:** JSON parsing on every message
- **Impact:** CPU overhead for high-volume messaging

**Connection Retry Logic (HIGH IMPACT)**
- **Location:** `src/lib/socket/SocketIOServer.ts:177-210`
- **Issue:** Exponential backoff not implemented, fixed 5-second delay
- **Impact:** Slow recovery during service restarts

```typescript
// CURRENT CODE - Fixed delay retry
for (let attempt = 1; attempt <= maxRetries; attempt++) {
  try {
    await runConsumer(this.io);
    return;
  } catch (error) {
    await new Promise((resolve) => setTimeout(resolve, retryDelay)); // Fixed 5s
  }
}
```

### 4. Memory Management

**Issue Identified:**

**Notification Cleanup (MEDIUM IMPACT)**
- **Location:** `src/lib/data.ts:17-84`
- **Issue:** Cleanup runs synchronously, no scheduling
- **Impact:** Manual cleanup, potential notification accumulation

**Socket Event Listeners (LOW IMPACT)**
- **Location:** Event handlers
- **Issue:** No listener cleanup on disconnect
- **Impact:** Potential memory leaks with frequent reconnections

## Performance Optimization Recommendations

### 1. Socket.IO Optimizations

#### Implement Connection Throttling

```typescript
// src/lib/socket/middleware/ConnectionThrottle.ts - New file
import { Socket } from "socket.io";

class ConnectionThrottler {
  private connections: Map<string, number> = new Map();
  private maxConnectionsPerIP: number = 10;
  private windowMs: number = 60000; // 1 minute

  public async checkConnection(socket: Socket): Promise<boolean> {
    const clientIP = socket.handshake.address;
    const currentCount = this.connections.get(clientIP) || 0;

    if (currentCount >= this.maxConnectionsPerIP) {
      console.warn(`Connection limit exceeded for IP: ${clientIP}`);
      return false;
    }

    this.connections.set(clientIP, currentCount + 1);

    // Clean up after window
    setTimeout(() => {
      const count = this.connections.get(clientIP) || 0;
      if (count > 0) {
        this.connections.set(clientIP, count - 1);
      }
    }, this.windowMs);

    return true;
  }
}

export const connectionThrottler = new ConnectionThrottler();

// Usage in SocketIOServer.ts
this.io.use(async (socket: AuthenticatedSocket, next) => {
  const allowed = await connectionThrottler.checkConnection(socket);
  if (!allowed) {
    return next(new Error("Connection limit exceeded. Please try again later."));
  }
  // ... rest of authentication
});
```

#### Implement Message Rate Limiting

```typescript
// src/lib/socket/middleware/RateLimiter.ts - New file
import { AuthenticatedSocket } from "../types";

interface RateLimitConfig {
  maxMessages: number;
  windowMs: number;
}

class MessageRateLimiter {
  private userMessages: Map<string, number[]> = new Map();

  public checkRateLimit(
    userId: string,
    config: RateLimitConfig = { maxMessages: 10, windowMs: 1000 }
  ): boolean {
    const now = Date.now();
    const userTimes = this.userMessages.get(userId) || [];

    // Remove timestamps outside window
    const recentTimes = userTimes.filter((time) => now - time < config.windowMs);

    if (recentTimes.length >= config.maxMessages) {
      console.warn(`Rate limit exceeded for user: ${userId}`);
      return false;
    }

    recentTimes.push(now);
    this.userMessages.set(userId, recentTimes);

    // Cleanup old entries
    setTimeout(() => {
      const times = this.userMessages.get(userId) || [];
      const filtered = times.filter((time) => Date.now() - time < config.windowMs);
      if (filtered.length === 0) {
        this.userMessages.delete(userId);
      } else {
        this.userMessages.set(userId, filtered);
      }
    }, config.windowMs);

    return true;
  }
}

export const messageRateLimiter = new MessageRateLimiter();

// Usage in ChatRoomHandler.ts
public handleChatMessage(socket: AuthenticatedSocket): void {
  socket.on("messageserver-chatroom", async (data) => {
    // Check rate limit
    if (!messageRateLimiter.checkRateLimit(socket.userData.id, {
      maxMessages: 5,
      windowMs: 1000
    })) {
      NotificationHelper.emitChatRoomError(
        socket,
        "RATE_LIMIT",
        "Too many messages. Please slow down."
      );
      return;
    }

    // ... rest of message handling
  });
}
```

#### Optimize Connected Users Tracking

```typescript
// src/lib/socket/SocketIOServer.ts - Optimize getConnectedUsers
private connectedUsersCache: {
  data: { [userid: string]: any } | null;
  timestamp: number;
} = { data: null, timestamp: 0 };

private cacheTimeout: number = 5000; // Cache for 5 seconds

public async getConnectedUsers(): Promise<{ [userid: string]: any }> {
  const now = Date.now();

  // Return cached data if fresh
  if (
    this.connectedUsersCache.data &&
    now - this.connectedUsersCache.timestamp < this.cacheTimeout
  ) {
    return this.connectedUsersCache.data;
  }

  // Fetch fresh data
  const sockets = await this.io.fetchSockets();
  const users: { [userid: string]: any } = {};

  for (const socket of sockets) {
    if ((socket as any).userData) {
      const userData = (socket as any).userData;
      const rooms = Array.from(socket.rooms);

      if (users[userData.id]) {
        // Merge rooms for same user
        users[userData.id].rooms = [
          ...new Set([...users[userData.id].rooms, ...rooms]),
        ];
      } else {
        users[userData.id] = {
          userId: userData.id,
          userData: userData,
          rooms: rooms,
        };
      }
    }
  }

  // Update cache
  this.connectedUsersCache = {
    data: users,
    timestamp: now,
  };

  return users;
}
```

### 2. Database Optimizations

#### PostgreSQL Connection Pool Configuration

```typescript
// src/prisma-postgresql-db.ts - Configure connection pool
import { PrismaClient } from "@prisma/client";

const globalForPrisma = global as unknown as {
  postgresqlDBPrismaClient: PrismaClient | undefined;
};

export const postgresqlDBPrismaClient =
  globalForPrisma.postgresqlDBPrismaClient ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
    datasources: {
      db: {
        url: getDatabaseUrl(),
      },
    },
    // Connection pool settings
    connectionLimit: 10, // Adjust based on expected concurrency
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.postgresqlDBPrismaClient = postgresqlDBPrismaClient;
}
```

#### Optimize Notification Cleanup

```typescript
// src/lib/data.ts - Batch cleanup operations
export async function cleanUpRoleAndUserNotifications(
  userid: string,
  userrole: "user" | "admin"
) {
  try {
    const validatedFields = UserSchema.safeParse({ userid, userrole });
    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Database parse error: Failed to clean up notifications",
      };
    }

    const d1 = new Date();
    d1.setMonth(d1.getMonth() - 1);
    const d6 = new Date();
    d6.setMonth(d6.getMonth() - 6);

    // OPTIMIZED: Single query with OR conditions
    await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
      where: {
        OR: [
          {
            read: true,
            created_at: { lt: d1 },
            userid: validatedFields.data.userid,
            userrole: validatedFields.data.userrole,
          },
          {
            read: false,
            created_at: { lt: d6 },
            userid: validatedFields.data.userid,
            userrole: validatedFields.data.userrole,
          },
        ],
      },
    });

    return { success: true, errors: [], message: "" };
  } catch (error) {
    throw new Error("failed to clean up notifications: " + error);
  }
}
```

#### Implement Notification Cleanup Scheduler

```typescript
// src/lib/utils/NotificationScheduler.ts - New file
import cron from "node-cron";
import { postgresqlDBPrismaClient } from "../../prisma-postgresql-db";

export class NotificationScheduler {
  private cleanupTask: cron.ScheduledTask | null = null;

  public startScheduler(): void {
    // Run cleanup daily at 2 AM
    this.cleanupTask = cron.schedule("0 2 * * *", async () => {
      console.log("Running scheduled notification cleanup...");
      try {
        await this.cleanupOldNotifications();
        console.log("Notification cleanup completed successfully");
      } catch (error) {
        console.error("Notification cleanup failed:", error);
      }
    });

    console.log("Notification cleanup scheduler started");
  }

  private async cleanupOldNotifications(): Promise<void> {
    const d1 = new Date();
    d1.setMonth(d1.getMonth() - 1);
    const d6 = new Date();
    d6.setMonth(d6.getMonth() - 6);

    // Clean up read notifications older than 1 month
    const readResult = await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
      where: {
        read: true,
        created_at: { lt: d1 },
      },
    });

    // Clean up unread notifications older than 6 months
    const unreadResult = await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
      where: {
        read: false,
        created_at: { lt: d6 },
      },
    });

    console.log(
      `Cleaned up ${readResult.count} read and ${unreadResult.count} unread notifications`
    );
  }

  public stopScheduler(): void {
    if (this.cleanupTask) {
      this.cleanupTask.stop();
      console.log("Notification cleanup scheduler stopped");
    }
  }
}

// Usage in app.ts
import { NotificationScheduler } from "./lib/utils/NotificationScheduler";

const notificationScheduler = new NotificationScheduler();
notificationScheduler.startScheduler();

// In graceful shutdown
const gracefulShutdown = async (signal: string) => {
  notificationScheduler.stopScheduler();
  // ... rest of shutdown
};
```

#### Add Query Result Caching

```typescript
// src/lib/utils/QueryCache.ts - New file
export class QueryCache {
  private cache: Map<string, { data: any; timestamp: number }> = new Map();
  private ttl: number;

  constructor(ttlMs: number = 30000) {
    this.ttl = ttlMs;
  }

  public get(key: string): any | null {
    const cached = this.cache.get(key);
    if (!cached) return null;

    const now = Date.now();
    if (now - cached.timestamp > this.ttl) {
      this.cache.delete(key);
      return null;
    }

    return cached.data;
  }

  public set(key: string, data: any): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
    });

    // Auto cleanup after TTL
    setTimeout(() => {
      this.cache.delete(key);
    }, this.ttl);
  }

  public clear(): void {
    this.cache.clear();
  }
}

// Usage in data.ts
import { QueryCache } from "./utils/QueryCache";

const notificationCache = new QueryCache(10000); // 10 second TTL

export async function fetchNotificationsByUserId(
  userid: string,
  userrole: "user" | "admin"
) {
  const cacheKey = `notifications:${userid}:${userrole}`;

  // Check cache
  const cached = notificationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Fetch from database
  const notifications = await postgresqlDBPrismaClient.cptm8notifications.findMany({
    where: {
      OR: [{ userid }, { userrole }],
    },
    orderBy: { created_at: "desc" },
  });

  // Cache result
  notificationCache.set(cacheKey, notifications);

  return notifications;
}
```

#### MongoDB Read Preference Configuration

```typescript
// src/prisma-mongo-db.ts - Configure read preference
import { PrismaClient } from "@prisma/client";

const globalForMongo = global as unknown as {
  mongoDBPrismaClient: PrismaClient | undefined;
};

// Add read preference to connection string for replica set
const getMongoUrl = (): string => {
  const baseUrl = process.env.MONGODB_DATABASE_URL || "";

  // Add read preference for read scaling
  if (baseUrl.includes("replicaSet=")) {
    return `${baseUrl}&readPreference=secondaryPreferred`;
  }

  return baseUrl;
};

export const mongoDBPrismaClient =
  globalForMongo.mongoDBPrismaClient ??
  new PrismaClient({
    datasources: {
      db: {
        url: getMongoUrl(),
      },
    },
  });
```

#### Implement Chat Message Pagination

```typescript
// src/lib/action.ts - Add pagination
export async function fetchChatMessages(
  room: string,
  limit: number = 50,
  cursor?: string
) {
  try {
    const messages = await mongoDBPrismaClient.support.findMany({
      where: { room },
      take: limit,
      ...(cursor && {
        skip: 1,
        cursor: { id: cursor },
      }),
      orderBy: { timestamp: "desc" },
    });

    return {
      success: true,
      data: messages,
      nextCursor: messages.length === limit ? messages[messages.length - 1].id : null,
    };
  } catch (error) {
    console.error("Failed to fetch chat messages:", error);
    return { success: false, data: [], nextCursor: null };
  }
}
```

### 3. RabbitMQ Optimizations

#### Configure Prefetch Count

```typescript
// src/lib/rabbitmq/consumer.ts - Add prefetch configuration
export async function runConsumer(io: Server): Promise<void> {
  const connection = await amqp.connect(rabbitmqUrl);
  const channel = await connection.createChannel();

  // OPTIMIZED: Configure prefetch count
  await channel.prefetch(10); // Process up to 10 messages concurrently

  const exchange = process.env.RabbitMQ_EXCHANGE || "notifications.topic";
  await channel.assertExchange(exchange, "topic", { durable: true });

  const queue = await channel.assertQueue("", { exclusive: true });

  const bindingKeys = ["email.#", "sms.#", "security.*.#", "app.#"];

  for (const bindingKey of bindingKeys) {
    await channel.bindQueue(queue.queue, exchange, bindingKey);
  }

  console.log(`RabbitMQ Consumer listening for messages on exchange: ${exchange}`);

  await channel.consume(
    queue.queue,
    async (msg) => {
      if (msg) {
        try {
          const notification = JSON.parse(msg.content.toString());
          // Process notification
          io.to(`user:${notification.userid}`).emit("toast-notification", notification);
          channel.ack(msg);
        } catch (error) {
          console.error("Message processing error:", error);
          channel.nack(msg, false, false); // Don't requeue on parse errors
        }
      }
    },
    { noAck: false }
  );
}
```

#### Implement Exponential Backoff for Retries

```typescript
// src/lib/socket/SocketIOServer.ts - Improve retry logic
private async startConsumer(): Promise<void> {
  const maxRetries = 10;
  const initialDelay = 1000; // 1 second
  const maxDelay = 60000; // 60 seconds

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await runConsumer(this.io);
      console.log("RabbitMQ Consumer is running...");
      return;
    } catch (error) {
      console.error(
        `Failed to connect to RabbitMQ (attempt ${attempt}/${maxRetries}):`,
        error
      );

      if (attempt < maxRetries) {
        // OPTIMIZED: Exponential backoff with jitter
        const delay = Math.min(
          initialDelay * Math.pow(2, attempt - 1) + Math.random() * 1000,
          maxDelay
        );
        console.log(`Retrying in ${(delay / 1000).toFixed(2)} seconds...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      } else {
        console.error(
          "Max retries reached. RabbitMQ consumer will not be available."
        );
      }
    }
  }
}
```

#### Implement Message Batching

```typescript
// src/lib/rabbitmq/producer.ts - Add batch publishing
interface NotificationBatch {
  notifications: any[];
  timer: NodeJS.Timeout | null;
}

class BatchedProducer {
  private batches: Map<string, NotificationBatch> = new Map();
  private batchSize: number = 10;
  private batchTimeout: number = 1000; // 1 second

  public async publishWithBatching(
    routingKey: string,
    notification: any
  ): Promise<void> {
    let batch = this.batches.get(routingKey);

    if (!batch) {
      batch = { notifications: [], timer: null };
      this.batches.set(routingKey, batch);
    }

    batch.notifications.push(notification);

    // Clear existing timer
    if (batch.timer) {
      clearTimeout(batch.timer);
    }

    // Flush if batch is full
    if (batch.notifications.length >= this.batchSize) {
      await this.flushBatch(routingKey);
    } else {
      // Set timer to flush after timeout
      batch.timer = setTimeout(() => {
        this.flushBatch(routingKey);
      }, this.batchTimeout);
    }
  }

  private async flushBatch(routingKey: string): Promise<void> {
    const batch = this.batches.get(routingKey);
    if (!batch || batch.notifications.length === 0) return;

    try {
      // Publish batch as single message
      await publishNotification({
        routingKey,
        message: {
          type: "batch",
          notifications: batch.notifications,
        },
      });

      console.log(
        `Flushed batch of ${batch.notifications.length} notifications for ${routingKey}`
      );
    } catch (error) {
      console.error("Failed to flush batch:", error);
    } finally {
      this.batches.delete(routingKey);
    }
  }
}

export const batchedProducer = new BatchedProducer();
```

### 4. Memory Optimization

#### Implement Event Listener Cleanup

```typescript
// src/lib/socket/handlers/ChatRoomHandler.ts - Add cleanup
export class ChatRoomHandler {
  private eventHandlers: Map<string, Function[]> = new Map();

  public handleJoinChatRoom(socket: AuthenticatedSocket): void {
    const joinHandler = async (data: any) => {
      // ... existing logic
    };

    socket.on("join-chatroom", joinHandler);

    // Track handler
    const handlers = this.eventHandlers.get(socket.id) || [];
    handlers.push(joinHandler);
    this.eventHandlers.set(socket.id, handlers);

    // Cleanup on disconnect
    socket.on("disconnect", () => {
      this.cleanupHandlers(socket.id);
    });
  }

  private cleanupHandlers(socketId: string): void {
    const handlers = this.eventHandlers.get(socketId);
    if (handlers) {
      handlers.forEach((handler) => {
        // Remove listeners
        // Note: Socket.IO handles this automatically, but we clean up our tracking
      });
      this.eventHandlers.delete(socketId);
      console.log(`Cleaned up event handlers for socket: ${socketId}`);
    }
  }
}
```

#### Implement Memory Monitoring

```typescript
// src/lib/utils/MemoryMonitor.ts - New file
export class MemoryMonitor {
  private intervalId: NodeJS.Timeout | null = null;
  private thresholdMB: number = 512; // Alert at 512MB

  public startMonitoring(intervalMs: number = 60000): void {
    this.intervalId = setInterval(() => {
      const usage = process.memoryUsage();
      const usedMB = Math.round(usage.heapUsed / 1024 / 1024);

      console.log(`Memory usage: ${usedMB} MB`);

      if (usedMB > this.thresholdMB) {
        console.warn(`Memory usage (${usedMB} MB) exceeds threshold (${this.thresholdMB} MB)`);

        // Optional: Trigger garbage collection if available
        if (global.gc) {
          console.log("Running garbage collection...");
          global.gc();
        }
      }
    }, intervalMs);

    console.log("Memory monitoring started");
  }

  public stopMonitoring(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      console.log("Memory monitoring stopped");
    }
  }
}

// Usage in app.ts
// Run with: node --expose-gc dist/app.js
import { MemoryMonitor } from "./lib/utils/MemoryMonitor";

const memoryMonitor = new MemoryMonitor();
memoryMonitor.startMonitoring(60000); // Monitor every minute

// In graceful shutdown
const gracefulShutdown = async (signal: string) => {
  memoryMonitor.stopMonitoring();
  // ... rest of shutdown
};
```

## Performance Testing

### 1. Load Testing Socket.IO

```javascript
// test/load-test-socketio.js - New file
const io = require("socket.io-client");

const NUM_CLIENTS = 100;
const MESSAGE_RATE = 10; // messages per second per client

async function loadTest() {
  const clients = [];

  console.log(`Connecting ${NUM_CLIENTS} clients...`);

  for (let i = 0; i < NUM_CLIENTS; i++) {
    const socket = io("http://localhost:4000", {
      auth: { userEmail: `user${i}@example.com` },
    });

    socket.on("connect", () => {
      console.log(`Client ${i} connected: ${socket.id}`);

      // Send messages at configured rate
      setInterval(() => {
        socket.emit("messageserver-chatroom", {
          room: "test-room",
          message: `Test message from client ${i}`,
        });
      }, 1000 / MESSAGE_RATE);
    });

    socket.on("disconnect", () => {
      console.log(`Client ${i} disconnected`);
    });

    clients.push(socket);
  }

  console.log(`Load test running with ${NUM_CLIENTS} clients...`);
}

loadTest();
```

### 2. Database Performance Testing

```bash
# PostgreSQL performance testing
pnpm add -D benchmark

# Run query benchmarks
npx ts-node test/benchmark-queries.ts
```

```typescript
// test/benchmark-queries.ts - New file
import Benchmark from "benchmark";
import { postgresqlDBPrismaClient } from "../src/prisma-postgresql-db";

const suite = new Benchmark.Suite();

suite
  .add("fetchNotificationsByUserId", {
    defer: true,
    fn: async (deferred: any) => {
      await postgresqlDBPrismaClient.cptm8notifications.findMany({
        where: { userid: "test-user-id" },
      });
      deferred.resolve();
    },
  })
  .add("cleanUpNotifications", {
    defer: true,
    fn: async (deferred: any) => {
      const d1 = new Date();
      d1.setMonth(d1.getMonth() - 1);
      await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
        where: { read: true, created_at: { lt: d1 } },
      });
      deferred.resolve();
    },
  })
  .on("cycle", (event: any) => {
    console.log(String(event.target));
  })
  .on("complete", function (this: any) {
    console.log("Fastest is " + this.filter("fastest").map("name"));
  })
  .run({ async: true });
```

### 3. RabbitMQ Throughput Testing

```bash
# Install RabbitMQ performance tool
sudo apt-get install rabbitmq-perf-test

# Test message publishing throughput
rabbitmq-perf-test \
  --uri amqp://localhost \
  --exchange notifications.topic \
  --routing-key app.test \
  --producers 10 \
  --consumers 10 \
  --rate 100

# Monitor queue metrics
watch -n 1 'rabbitmqadmin list queues name messages messages_ready messages_unacknowledged'
```

## Monitoring Dashboard

### Key Metrics to Monitor

1. **Socket.IO Performance**
   - Connected users count
   - Connection/disconnection rate
   - Message throughput (messages/second)
   - Average message latency
   - Error rate

2. **Database Performance**
   - Query execution times
   - Connection pool usage
   - Active connections count
   - Query throughput
   - Slow query log

3. **RabbitMQ Performance**
   - Message publish rate
   - Message consume rate
   - Queue depth
   - Unacknowledged messages
   - Connection count

4. **System Resources**
   - Memory usage (heap used/total)
   - CPU utilization
   - Event loop lag
   - Garbage collection frequency
   - Network I/O

### Prometheus Metrics Implementation

```typescript
// src/lib/utils/Metrics.ts - New file
import { Counter, Histogram, Gauge, register } from "prom-client";

// Socket.IO metrics
export const socketConnections = new Gauge({
  name: "socketm8_connections_total",
  help: "Total number of active Socket.IO connections",
});

export const socketMessages = new Counter({
  name: "socketm8_messages_total",
  help: "Total number of Socket.IO messages",
  labelNames: ["event", "type"],
});

export const socketMessageDuration = new Histogram({
  name: "socketm8_message_duration_seconds",
  help: "Socket.IO message processing duration",
  labelNames: ["event"],
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1],
});

// Database metrics
export const dbOperations = new Histogram({
  name: "socketm8_db_operation_duration_seconds",
  help: "Database operation duration",
  labelNames: ["operation", "database"],
  buckets: [0.001, 0.01, 0.05, 0.1, 0.5, 1, 5],
});

export const dbConnections = new Gauge({
  name: "socketm8_db_connections",
  help: "Number of active database connections",
  labelNames: ["database"],
});

// RabbitMQ metrics
export const rabbitmqMessages = new Counter({
  name: "socketm8_rabbitmq_messages_total",
  help: "Total number of RabbitMQ messages",
  labelNames: ["type", "routingKey"],
});

export const rabbitmqMessageDuration = new Histogram({
  name: "socketm8_rabbitmq_message_duration_seconds",
  help: "RabbitMQ message processing duration",
  buckets: [0.001, 0.01, 0.05, 0.1, 0.5, 1],
});

// System metrics
export const memoryUsage = new Gauge({
  name: "socketm8_memory_usage_bytes",
  help: "Memory usage in bytes",
  labelNames: ["type"],
});

// Metrics endpoint
import express from "express";
export function setupMetricsEndpoint(app: express.Express): void {
  app.get("/metrics", async (req, res) => {
    res.set("Content-Type", register.contentType);
    res.end(await register.metrics());
  });
}

// Update memory metrics periodically
setInterval(() => {
  const usage = process.memoryUsage();
  memoryUsage.set({ type: "heapUsed" }, usage.heapUsed);
  memoryUsage.set({ type: "heapTotal" }, usage.heapTotal);
  memoryUsage.set({ type: "external" }, usage.external);
  memoryUsage.set({ type: "rss" }, usage.rss);
}, 10000);
```

### Grafana Dashboard Queries

```promql
# Average Socket.IO connections
avg_over_time(socketm8_connections_total[5m])

# Socket.IO message rate
rate(socketm8_messages_total[1m])

# 95th percentile message processing time
histogram_quantile(0.95, rate(socketm8_message_duration_seconds_bucket[5m]))

# Database operation percentiles
histogram_quantile(0.99, rate(socketm8_db_operation_duration_seconds_bucket[5m]))

# RabbitMQ message throughput
rate(socketm8_rabbitmq_messages_total[1m])

# Memory usage trend
socketm8_memory_usage_bytes{type="heapUsed"}
```

## Performance Improvement Roadmap

### Phase 1 (Immediate - 1 week)
- [ ] Implement connection throttling
- [ ] Add message rate limiting
- [ ] Configure database connection pools
- [ ] Implement query result caching
- [ ] Add exponential backoff for RabbitMQ retries

### Phase 2 (Short-term - 1 month)
- [ ] Implement notification cleanup scheduler
- [ ] Add MongoDB read preference configuration
- [ ] Implement chat message pagination
- [ ] Configure RabbitMQ prefetch count
- [ ] Add Prometheus metrics collection

### Phase 3 (Medium-term - 3 months)
- [ ] Implement message batching for RabbitMQ
- [ ] Add Redis for distributed caching
- [ ] Implement horizontal scaling with Redis adapter for Socket.IO
- [ ] Add comprehensive monitoring dashboard
- [ ] Implement auto-scaling based on metrics

### Phase 4 (Long-term - 6 months)
- [ ] Implement distributed tracing (OpenTelemetry)
- [ ] Add machine learning for anomaly detection
- [ ] Implement predictive scaling
- [ ] Add advanced performance profiling
- [ ] Implement database read replicas for scaling

## Conclusion

SocketM8 has a solid foundation with good use of modern technologies (Socket.IO, Prisma, RabbitMQ). However, addressing the identified performance issues - particularly connection throttling, rate limiting, database optimization, and proper caching - will significantly improve overall system performance and scalability.

The recommended optimizations should be implemented incrementally, starting with the immediate fixes (connection throttling, rate limiting) and progressing through the phases outlined in the roadmap. Regular monitoring and profiling will help identify additional optimization opportunities as the system scales.

Key focus areas for immediate improvement:
1. Implement connection and message rate limiting to prevent abuse
2. Optimize database queries and add caching
3. Configure RabbitMQ with proper prefetch and retry logic
4. Add comprehensive monitoring and metrics collection
5. Implement scheduled cleanup for notifications
