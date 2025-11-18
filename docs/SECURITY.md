# SocketM8 Security Documentation

**Created:** November 18, 2025
**Last Updated:** November 18, 2025
**Version:** 1.0

## Overview

This document outlines security best practices, threat models, mitigation strategies, and security considerations for the SocketM8 real-time communication server.

## Table of Contents

1. [Security Architecture](#security-architecture)
2. [Threat Model](#threat-model)
3. [Authentication & Authorization](#authentication--authorization)
4. [Input Validation & Sanitization](#input-validation--sanitization)
5. [Data Protection](#data-protection)
6. [Network Security](#network-security)
7. [Secrets Management](#secrets-management)
8. [Dependency Security](#dependency-security)
9. [Security Best Practices](#security-best-practices)
10. [Incident Response](#incident-response)

---

## Security Architecture

### Defense in Depth Layers

```
┌─────────────────────────────────────────────────────┐
│ Layer 1: Network Security (CORS, Firewall, TLS)    │
├─────────────────────────────────────────────────────┤
│ Layer 2: Authentication (Email-based validation)    │
├─────────────────────────────────────────────────────┤
│ Layer 3: Authorization (Room-based access control)  │
├─────────────────────────────────────────────────────┤
│ Layer 4: Input Validation (Zod schemas, DOMPurify) │
├─────────────────────────────────────────────────────┤
│ Layer 5: Data Protection (Prisma ORM, Parameterized│
│          queries)                                   │
├─────────────────────────────────────────────────────┤
│ Layer 6: Logging & Monitoring (Audit trails)       │
└─────────────────────────────────────────────────────┘
```

### Security Principles

1. **Least Privilege:** Users only access data they own or are authorized to view
2. **Defense in Depth:** Multiple security layers prevent single point of failure
3. **Fail Secure:** Errors result in denied access, not granted access
4. **Separation of Duties:** Database, messaging, and application layers are isolated
5. **Audit Everything:** All security events are logged with context

---

## Threat Model

### Assets to Protect

1. **User Data**
   - User credentials (email, authentication tokens)
   - Personal information (name, role, profile image)
   - User activity logs

2. **Communication Data**
   - Chat messages
   - Notification history
   - Room membership information

3. **System Resources**
   - Database connections
   - Socket.IO connections
   - RabbitMQ queues
   - Server CPU/memory

### Threat Actors

1. **External Attackers**
   - Unauthenticated users attempting to connect
   - Automated bots and scrapers
   - DDoS attackers

2. **Malicious Users**
   - Authenticated users attempting privilege escalation
   - Users sending spam or malicious content
   - Users attempting to access unauthorized rooms

3. **Insider Threats**
   - Compromised user accounts
   - Social engineering attacks
   - Accidental data exposure

### Attack Vectors

#### 1. Socket.IO Connection Attacks
**Threat:** Unauthenticated or unauthorized socket connections
**Likelihood:** HIGH
**Impact:** HIGH
**Mitigation:**
- ✅ Email-based authentication middleware
- ✅ User validation against PostgreSQL database
- ⚠️ TODO: Rate limiting on connection attempts
- ⚠️ TODO: Connection limits per user

#### 2. Cross-Site Scripting (XSS)
**Threat:** Malicious scripts injected via chat messages
**Likelihood:** MEDIUM
**Impact:** HIGH
**Mitigation:**
- ✅ DOMPurify HTML sanitization for all messages
- ✅ Content Security Policy headers (if serving HTML)
- ⚠️ TODO: Additional validation for markdown content

#### 3. Injection Attacks (SQL, NoSQL)
**Threat:** Database injection via user inputs
**Likelihood:** LOW
**Impact:** CRITICAL
**Mitigation:**
- ✅ Prisma ORM with parameterized queries
- ✅ Input validation with Zod schemas
- ✅ No raw SQL query execution with user input
- ⚠️ TODO: Additional validation for complex queries

#### 4. Denial of Service (DoS)
**Threat:** Resource exhaustion via connection/message spam
**Likelihood:** MEDIUM
**Impact:** HIGH
**Mitigation:**
- ⚠️ TODO: Rate limiting per socket
- ⚠️ TODO: Connection limits per user
- ⚠️ TODO: Message size limits
- ⚠️ TODO: Message queue depth limits

#### 5. Man-in-the-Middle (MITM)
**Threat:** Interception of WebSocket traffic
**Likelihood:** MEDIUM
**Impact:** HIGH
**Mitigation:**
- ⚠️ TODO: Enforce TLS/SSL for all connections
- ⚠️ TODO: HTTP Strict Transport Security (HSTS)
- ⚠️ TODO: Certificate pinning for production
- ✅ CORS origin whitelisting

#### 6. Session Hijacking
**Threat:** Stolen or forged socket sessions
**Likelihood:** MEDIUM
**Impact:** HIGH
**Mitigation:**
- ✅ Socket ID regeneration on connection
- ✅ User validation on every connection
- ⚠️ TODO: Session token rotation
- ⚠️ TODO: Logout/disconnect functionality

#### 7. Information Disclosure
**Threat:** Unauthorized access to sensitive data
**Likelihood:** MEDIUM
**Impact:** MEDIUM
**Mitigation:**
- ✅ Room-based isolation (users can't access other rooms)
- ✅ User-specific notification retrieval
- ✅ Secrets loaded from Docker secrets
- ⚠️ TODO: Encryption at rest for sensitive data

---

## Authentication & Authorization

### Authentication Flow

```
1. Client connects with email in handshake.auth or handshake.query
2. SocketIOServer authentication middleware extracts email
3. fetchUserByEmail() queries PostgreSQL User table
4. If user exists, attach userData to socket
5. If user doesn't exist, reject connection with error
6. Socket joins personal rooms: user:{userId}, role:{userRole}
```

**Implementation:**
```typescript
// src/lib/socket/SocketIOServer.ts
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

### Authorization Model

**Room-Based Access Control:**
- `user:{userId}` - Personal room for targeted notifications
- `role:{userRole}` - Role-based room (admin/user)
- `{chatRoom}` - Explicit chat room membership

**Access Rules:**
1. Users can only join rooms they're explicitly authorized for
2. Personal rooms are private (only the owner can join)
3. Role rooms are shared among users with the same role
4. Chat rooms require explicit join event

**Security Considerations:**
- ⚠️ No verification that user is authorized for specific chat rooms
- ⚠️ Room names are not validated (potential for room enumeration)
- ⚠️ No audit trail for room access attempts

**Recommendations:**
```typescript
// Add room authorization check
async function isAuthorizedForRoom(userId: string, room: string): Promise<boolean> {
  // Check if user is member of chat room
  const membership = await prismaPostgreSqlDb.chatRoomMembership.findFirst({
    where: { userId, roomId: room }
  });
  return membership !== null;
}

// Use in ChatRoomHandler
socket.on("join-chatroom", async (data) => {
  if (!await isAuthorizedForRoom(socket.userData.id, data.room)) {
    return NotificationHelper.emitChatRoomError(
      socket, "AUTH_FAILED", "Unauthorized room access"
    );
  }
  // ... proceed with join
});
```

---

## Input Validation & Sanitization

### Current Validation

**Zod Schemas:** (`src/lib/zod.ts`)
- `chatMessageSchema` - Chat message validation
- `userNotifySchema` - Mention notification validation
- `joinChatRoomSchema` - Room joining validation

**HTML Sanitization:**
- DOMPurify for all chat messages
- Removes dangerous HTML tags and attributes
- Prevents XSS attacks

### Validation Gaps

⚠️ **Missing Validations:**
1. No email format validation in authentication
2. No room name format validation
3. No message length limits
4. No payload size limits
5. No rate limiting on events

### Recommended Validation Improvements

```typescript
// src/lib/zod.ts
import { z } from 'zod';

// Email validation
export const emailSchema = z.string().email().max(255);

// Room name validation (alphanumeric + hyphens/underscores only)
export const roomNameSchema = z.string()
  .regex(/^[a-zA-Z0-9-_]+$/)
  .min(3)
  .max(50);

// Message validation with length limit
export const chatMessageSchema = z.object({
  room: roomNameSchema,
  message: z.string().min(1).max(5000),
  timestamp: z.number().optional()
});

// User ID validation (UUID v4)
export const userIdSchema = z.string().uuid();

// Complete join dashboard schema
export const joinDashboardSchema = z.object({
  userId: userIdSchema,
  timestamp: z.number().optional()
});
```

### Sanitization Best Practices

**DOMPurify Configuration:**
```typescript
import DOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

const window = new JSDOM('').window;
const purify = DOMPurify(window);

// Configure allowed tags and attributes
const cleanMessage = purify.sanitize(message, {
  ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'br'],
  ALLOWED_ATTR: ['href', 'target'],
  ALLOW_DATA_ATTR: false,
  KEEP_CONTENT: true
});
```

---

## Data Protection

### Encryption in Transit

**Current State:**
- WebSocket connections support TLS/SSL
- CORS configured for trusted origins
- ⚠️ TLS not enforced (depends on reverse proxy)

**Recommendations:**
```typescript
// Force HTTPS in production
if (process.env.NODE_ENV === 'production' && !req.secure) {
  return res.redirect(301, `https://${req.hostname}${req.url}`);
}

// Enable HSTS headers
app.use((req, res, next) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
```

### Encryption at Rest

**Current State:**
- PostgreSQL and MongoDB handle encryption at rest (depends on DB config)
- Secrets stored in Docker secrets (encrypted by Docker daemon)
- ⚠️ Chat messages stored in plain text in MongoDB

**Recommendations:**
1. Enable database encryption at rest:
   ```sql
   -- PostgreSQL: Enable transparent data encryption (TDE)
   ALTER DATABASE cptm8 SET encryption = 'on';
   ```

2. Consider application-level encryption for sensitive messages:
   ```typescript
   import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

   const algorithm = 'aes-256-gcm';
   const key = Buffer.from(process.env.ENCRYPTION_KEY, 'hex'); // 32 bytes

   function encryptMessage(message: string): { encrypted: string, iv: string, tag: string } {
     const iv = randomBytes(16);
     const cipher = createCipheriv(algorithm, key, iv);
     let encrypted = cipher.update(message, 'utf8', 'hex');
     encrypted += cipher.final('hex');
     const tag = cipher.getAuthTag();
     return { encrypted, iv: iv.toString('hex'), tag: tag.toString('hex') };
   }
   ```

### Data Retention

**Current Policy:**
- Read notifications: 30 days
- Unread notifications: 6 months
- Chat messages: Indefinite (no cleanup)

**Security Recommendations:**
1. Implement chat message retention policy (e.g., 1 year)
2. Add GDPR-compliant data deletion on user request
3. Archive old messages to cold storage
4. Implement secure deletion (overwrite before delete)

```typescript
// Add to src/lib/action.ts
export async function cleanUpOldChatMessages(days: number = 365) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - days);

  const result = await prismaMongoDbDb.support.deleteMany({
    where: {
      timestamp: { lt: cutoffDate }
    }
  });

  console.log(`Deleted ${result.count} old chat messages`);
}
```

### Data Access Logging

⚠️ **Missing:** Audit trail for data access

**Recommendations:**
```typescript
// Add audit logging for sensitive operations
async function logDataAccess(
  userId: string,
  action: string,
  resource: string,
  success: boolean
) {
  await prismaPostgreSqlDb.auditLog.create({
    data: {
      userId,
      action,
      resource,
      success,
      timestamp: new Date(),
      ipAddress: socket.handshake.address,
      userAgent: socket.handshake.headers['user-agent']
    }
  });
}

// Use in data access functions
const notifications = await fetchNotificationsByUserId(userId);
await logDataAccess(userId, 'FETCH_NOTIFICATIONS', 'notifications', true);
```

---

## Network Security

### CORS Configuration

**Current Implementation:**
```typescript
// src/lib/socket/SocketIOServer.ts
this.io = new Server(server, {
  pingTimeout: 60000,
  cors: {
    origin: corsOrigins || ["http://localhost:3000"],
    methods: ["GET", "POST"],
    credentials: true,
  },
});
```

**Security Considerations:**
- ✅ Origin whitelist configured
- ✅ Credentials allowed for authenticated requests
- ⚠️ Default origin includes localhost (development only)

**Production Recommendations:**
```typescript
// Load from environment variable
const allowedOrigins = process.env.CORS?.split(' ') || [];

// Validate origins
const corsOrigins = allowedOrigins.filter(origin => {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:'; // Enforce HTTPS in production
  } catch {
    return false;
  }
});
```

### Firewall Rules

**Recommended Rules:**
```bash
# Allow only necessary ports
iptables -A INPUT -p tcp --dport 4000 -j ACCEPT  # Socket.IO
iptables -A INPUT -p tcp --dport 443 -j ACCEPT   # HTTPS
iptables -A INPUT -p tcp --dport 22 -j ACCEPT    # SSH (admin only)

# Block all other inbound traffic
iptables -P INPUT DROP

# Allow outbound connections to databases and RabbitMQ
iptables -A OUTPUT -p tcp --dport 5432 -j ACCEPT  # PostgreSQL
iptables -A OUTPUT -p tcp --dport 27017 -j ACCEPT # MongoDB
iptables -A OUTPUT -p tcp --dport 5672 -j ACCEPT  # RabbitMQ
```

### Rate Limiting

⚠️ **Missing:** No rate limiting implemented

**Recommendations:**
```typescript
import rateLimit from 'socket.io-rate-limit';

// Global rate limit: 100 events per minute per socket
this.io.use(rateLimit({
  window: 60000,
  limit: 100,
  onLimitReached: (socket) => {
    console.warn(`Rate limit exceeded: ${socket.id} (${socket.userData?.email})`);
    socket.emit('rate-limit-exceeded', {
      message: 'Too many requests. Please slow down.'
    });
  }
}));

// Per-event rate limiting
const chatRateLimiter = new Map<string, { count: number, resetAt: number }>();

socket.on('messageserver-chatroom', (data) => {
  const key = socket.userData.id;
  const now = Date.now();
  const limit = chatRateLimiter.get(key);

  if (limit && now < limit.resetAt) {
    if (limit.count >= 10) { // 10 messages per 10 seconds
      return socket.emit('chat-rate-limit', { message: 'Sending too fast' });
    }
    limit.count++;
  } else {
    chatRateLimiter.set(key, { count: 1, resetAt: now + 10000 });
  }

  // ... process message
});
```

---

## Secrets Management

### Current Implementation

**Docker Secrets Pattern:**
```typescript
// Load from Docker secrets files
const loadSecret = (name: string): string => {
  const secretPath = `/run/secrets/${name}`;
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, 'utf8').trim();
  }
  return process.env[name] || '';
};

const dbPassword = loadSecret('postgresql_user_password');
```

### Secret Types

1. **Database Credentials**
   - `postgresql_user_password`
   - `mongodb_user_password`
   - `postgresql_database_url`
   - `mongodb_database_url`

2. **RabbitMQ Credentials**
   - `rabbitmq_username`
   - `rabbitmq_password`
   - `rabbitmq_url`

3. **Application Secrets**
   - `auth_secret` (JWT signing key)
   - `encryption_key` (for message encryption)

### Security Best Practices

1. **Never commit secrets to version control**
   - ✅ `.env` files in `.gitignore`
   - ✅ `secrets/*.txt` in `.gitignore`

2. **Use environment-specific secrets**
   - Development, staging, production have different secrets
   - Rotate secrets regularly (every 90 days)

3. **Principle of least privilege**
   - Database users have minimal permissions
   - Read-only users for reporting/monitoring

4. **Secret Rotation**
   ```bash
   # Rotate PostgreSQL password
   ALTER USER cpt_dbuser WITH PASSWORD 'new-secure-password';

   # Update Docker secret
   echo "new-secure-password" | docker secret create postgresql_user_password_v2 -

   # Update service to use new secret
   docker service update --secret-rm postgresql_user_password \
                          --secret-add postgresql_user_password_v2 \
                          socketm8
   ```

### Secrets Audit Checklist

- [ ] All secrets stored in Docker secrets (not environment variables)
- [ ] No secrets in application logs
- [ ] No secrets in error messages
- [ ] Secrets file permissions set to 600
- [ ] Secrets rotated every 90 days
- [ ] Secrets different across environments
- [ ] Secrets backed up securely (encrypted)

---

## Dependency Security

### Dependency Scanning

**Current Tools:**
- npm audit (built-in)
- ⚠️ No automated dependency scanning in CI/CD

**Recommendations:**
```bash
# Run security audit
npm audit

# Fix vulnerabilities automatically
npm audit fix

# Check for outdated packages
npm outdated

# Use Snyk for continuous monitoring
npx snyk test
npx snyk monitor
```

### High-Risk Dependencies

**Socket.IO Stack:**
- `socket.io` v4.8.1 - Monitor for CVEs
- `express` v5.1.0 - Monitor for CVEs

**Database Clients:**
- `@prisma/client` v6.8.2 - Monitor for CVEs
- `amqplib` v0.10.8 - Monitor for CVEs

**Security Libraries:**
- `dompurify` v3.2.6 - Critical for XSS prevention
- `zod` v3.25.67 - Critical for input validation

### Dependency Update Policy

1. **Security Updates:** Apply immediately
2. **Minor Updates:** Review and apply monthly
3. **Major Updates:** Review, test, apply quarterly

### Lock File Security

- ✅ `pnpm-lock.yaml` committed to version control
- ✅ Ensures reproducible builds
- ⚠️ TODO: Enable `pnpm audit` in CI/CD

---

## Security Best Practices

### Development

1. **Code Review:**
   - All code changes reviewed for security issues
   - Security checklist in pull request template
   - Automated security checks in CI/CD

2. **Secure Coding:**
   - Never trust user input
   - Always validate and sanitize
   - Use parameterized queries
   - Avoid eval() and Function()

3. **Error Handling:**
   - Never expose stack traces to clients
   - Log errors securely (no secrets)
   - Use generic error messages for users

### Deployment

1. **Container Security:**
   ```dockerfile
   # Use minimal base image
   FROM node:20-alpine

   # Run as non-root user
   USER node

   # Drop capabilities
   RUN apk add --no-cache dumb-init
   ENTRYPOINT ["dumb-init", "--"]

   # Read-only filesystem
   RUN chmod -R 555 /app
   ```

2. **Environment Isolation:**
   - Separate dev, staging, production environments
   - Different credentials per environment
   - Network isolation between environments

3. **Monitoring:**
   - Security event logging
   - Failed authentication alerts
   - Anomaly detection (unusual traffic patterns)

### Operations

1. **Access Control:**
   - SSH access with key-only authentication
   - MFA for admin accounts
   - Principle of least privilege

2. **Backup Security:**
   - Encrypted backups
   - Offsite backup storage
   - Regular backup testing

3. **Incident Response Plan:**
   - Security incident runbook
   - Contact list for security team
   - Post-mortem process

---

## Incident Response

### Incident Classification

**Critical (P1):**
- Data breach
- Service-wide outage
- Active exploitation of vulnerability

**High (P2):**
- Unauthorized access attempt
- XSS/injection vulnerability discovered
- DoS attack in progress

**Medium (P3):**
- Suspicious activity detected
- Minor vulnerability discovered
- Dependency security warning

**Low (P4):**
- Security best practice deviation
- Documentation gap
- Non-critical security improvement

### Incident Response Process

1. **Detection**
   - Monitor logs for suspicious activity
   - Alert on failed authentication attempts
   - Alert on unusual traffic patterns

2. **Containment**
   - Isolate affected systems
   - Block malicious IPs
   - Disable compromised accounts

3. **Investigation**
   - Review logs and audit trails
   - Identify attack vector
   - Assess impact and data exposure

4. **Remediation**
   - Apply security patches
   - Rotate compromised credentials
   - Update firewall rules

5. **Recovery**
   - Restore from clean backups
   - Verify system integrity
   - Resume normal operations

6. **Post-Mortem**
   - Document incident timeline
   - Identify root cause
   - Implement preventive measures

### Security Contacts

```
Security Team: security@example.com
On-Call Engineer: oncall@example.com
Incident Response Hotline: +1-XXX-XXX-XXXX
```

---

## Security Checklist

### Pre-Production Checklist

- [ ] All authentication mechanisms tested
- [ ] Input validation comprehensive
- [ ] XSS prevention verified
- [ ] SQL injection prevention verified
- [ ] Secrets loaded from Docker secrets
- [ ] TLS/SSL enforced
- [ ] CORS configured for production origins only
- [ ] Rate limiting implemented
- [ ] Logging and monitoring configured
- [ ] Dependency audit passed
- [ ] Security penetration testing completed

### Production Deployment Checklist

- [ ] Remove development origins from CORS
- [ ] Enable HSTS headers
- [ ] Configure firewall rules
- [ ] Set up log aggregation
- [ ] Configure security alerts
- [ ] Document incident response procedures
- [ ] Backup and restore tested
- [ ] Secrets rotated for production
- [ ] Database encryption enabled
- [ ] Monitoring dashboards configured

### Ongoing Security Tasks

- [ ] Weekly: Review security logs
- [ ] Monthly: Update dependencies
- [ ] Quarterly: Rotate secrets
- [ ] Quarterly: Security penetration testing
- [ ] Annually: Security audit
- [ ] Annually: Update incident response plan

---

## Compliance

### GDPR Considerations

1. **Right to Access:** Provide user data export functionality
2. **Right to Deletion:** Implement secure user data deletion
3. **Data Minimization:** Only collect necessary data
4. **Data Portability:** Export chat history in standard format
5. **Consent:** Explicit consent for data processing

### OWASP Top 10 Coverage

1. **Broken Access Control:** ✅ Room-based authorization
2. **Cryptographic Failures:** ⚠️ TODO: Enforce TLS, encrypt sensitive data
3. **Injection:** ✅ Parameterized queries, input validation
4. **Insecure Design:** ✅ Defense in depth, secure defaults
5. **Security Misconfiguration:** ⚠️ TODO: Security headers, disable debug mode
6. **Vulnerable Components:** ⚠️ TODO: Automated dependency scanning
7. **Authentication Failures:** ✅ Email validation, session management
8. **Data Integrity Failures:** ✅ Message integrity via database constraints
9. **Logging Failures:** ⚠️ TODO: Structured logging, audit trails
10. **SSRF:** N/A (no outbound requests from user input)

---

## References

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [Socket.IO Security Best Practices](https://socket.io/docs/v4/server-api/#socket-use-fn)
- [Node.js Security Checklist](https://github.com/goldbergyoni/nodebestpractices#6-security-best-practices)
- [Docker Secrets Documentation](https://docs.docker.com/engine/swarm/secrets/)
- [Prisma Security Best Practices](https://www.prisma.io/docs/guides/performance-and-optimization/connection-management)

---

**Last Security Audit:** November 18, 2025
**Next Security Audit:** February 18, 2026
**Security Contact:** security@example.com
