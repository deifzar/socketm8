// Import required modules and packages
import express, { Express, Request, Response } from "express";
import dotenv from "dotenv";

// Load environment-specific .env file
const envFile =
  process.env.NODE_ENV === "production"
    ? ".env.production"
    : ".env.development";
dotenv.config({ path: envFile });
import cors from "cors";
import { SocketIOServer } from "./lib/socket/SocketIOServer";
import { postgresqlDBPrismaClient } from "./prisma-postgresql-db";
import { MongoDBPrismaClient } from "./prisma-mongo-db";
import amqp from "amqplib";

// Define the port for the server to listen on
const PORT = process.env.PORT || 4000;
const CORS = process.env.CORS?.split(" ");

// Health check helper functions
async function checkPostgreSQLConnection(): Promise<{
  healthy: boolean;
  error?: string;
}> {
  try {
    await postgresqlDBPrismaClient.$queryRaw`SELECT 1`;
    return { healthy: true };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function checkMongoDBConnection(): Promise<{
  healthy: boolean;
  error?: string;
}> {
  try {
    await MongoDBPrismaClient.$runCommandRaw({ ping: 1 });
    return { healthy: true };
  } catch (error) {
    return {
      healthy: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function checkRabbitMQConnection(): Promise<{
  healthy: boolean;
  error?: string;
}> {
  let connection: amqp.ChannelModel | undefined = undefined;
  try {
    const uriconnection = process.env.RabbitMQ_URL || "amqp://localhost";
    connection = await amqp.connect(uriconnection);
    await connection.close();
    return { healthy: true };
  } catch (error) {
    if (connection) {
      await connection.close();
    }
    return {
      healthy: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const app: Express = express();

// Configure middleware
app.use(express.json()); // Parse JSON requests
app.use(cors()); // Enable Cross-Origin Resource Sharing (CORS)

// Define a simple route to test if the server is running
app.get("/", (req: Request, res: Response) => {
  res.send("Welcome to SocketM8 - Real-time Communication Server");
});

// Health check endpoint
app.get("/health", (req: Request, res: Response) => {
  res.status(200).json({
    status: "healthy",
    timestamp: new Date().toISOString(),
    service: "SocketM8",
  });
});

// Ready check endpoint
app.get("/ready", async (req: Request, res: Response) => {
  try {
    // Check all connections in parallel
    const [postgresCheck, mongoCheck, rabbitMQCheck] = await Promise.all([
      checkPostgreSQLConnection(),
      checkMongoDBConnection(),
      checkRabbitMQConnection(),
    ]);

    const allHealthy =
      postgresCheck.healthy && mongoCheck.healthy && rabbitMQCheck.healthy;

    const checks = {
      postgresql: {
        status: postgresCheck.healthy ? "healthy" : "unhealthy",
        error: postgresCheck.error,
      },
      mongodb: {
        status: mongoCheck.healthy ? "healthy" : "unhealthy",
        error: mongoCheck.error,
      },
      rabbitmq: {
        status: rabbitMQCheck.healthy ? "healthy" : "unhealthy",
        error: rabbitMQCheck.error,
      },
    };

    if (allHealthy) {
      res.status(200).json({
        status: "ready",
        timestamp: new Date().toISOString(),
        service: "SocketM8",
        checks,
      });
    } else {
      res.status(503).json({
        status: "not ready",
        timestamp: new Date().toISOString(),
        service: "SocketM8",
        checks,
      });
    }
  } catch (error) {
    res.status(503).json({
      status: "error",
      timestamp: new Date().toISOString(),
      service: "SocketM8",
      error: "Failed to perform readiness check",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

// Get connected users endpoint (for debugging/monitoring)
app.get("/connected-users", async (req: Request, res: Response) => {
  try {
    const users = await socketIOServer.getConnectedUsers();
    res.status(200).json({
      connectedUsers: Object.keys(users).length,
      users: users,
    });
  } catch (error) {
    res.status(500).json({
      error: "Failed to fetch connected users",
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

// Start the Express server and listen on the specified port
const server = app.listen(PORT, () => {
  console.log(`SocketM8 server started at port ${PORT}`);
});

// Initialize Socket.IO server with the HTTP server and CORS configuration
const socketIOServer = new SocketIOServer(server, CORS);

// Handle connection errors
socketIOServer.handleConnectionError();

console.log("SocketM8 initialization complete - ready for connections");

// Graceful shutdown handling
const gracefulShutdown = async (signal: string) => {
  console.log(`Received ${signal}, shutting down gracefully...`);

  try {
    // Close Socket.IO server
    await socketIOServer.shutdown();
    console.log("Socket.IO server closed");

    // Close HTTP server
    await new Promise<void>((resolve) => {
      server.close(() => {
        console.log("HTTP server closed");
        resolve();
      });
    });

    console.log("Graceful shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error("Error during graceful shutdown:", error);
    process.exit(1);
  }
};

// Handle different shutdown signals
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGQUIT", () => gracefulShutdown("SIGQUIT"));

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
  gracefulShutdown("uncaughtException");
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  gracefulShutdown("unhandledRejection");
});
