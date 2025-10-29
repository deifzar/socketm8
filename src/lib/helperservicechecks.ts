import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";
import { MongoDBPrismaClient } from "../prisma-mongo-db";
import amqp from "amqplib";

// Health check helper functions
export async function checkPostgreSQLConnection(): Promise<{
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

export async function checkMongoDBConnection(): Promise<{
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

// Add connection pooling/caching
let cachedRabbitMQHealth: {
  healthy: boolean;
  error?: string;
  timestamp: number;
} | null = null;

const CACHE_TTL = 10000; // 10 seconds

export async function checkRabbitMQConnection(): Promise<{
  healthy: boolean;
  error?: string;
}> {
  // Return cached result if still valid
  if (
    cachedRabbitMQHealth &&
    Date.now() - cachedRabbitMQHealth.timestamp < CACHE_TTL
  ) {
    return {
      healthy: cachedRabbitMQHealth.healthy,
      error: cachedRabbitMQHealth.error,
    };
  }

  let connection: amqp.ChannelModel | undefined = undefined;
  try {
    const uriconnection = process.env.RabbitMQ_URL || "amqp://localhost";
    connection = await amqp.connect(uriconnection);
    await connection.close();
    cachedRabbitMQHealth = { healthy: true, timestamp: Date.now() };
    return { healthy: true };
  } catch (error) {
    if (connection) {
      try {
        await connection.close();
      } catch {
        /* empty */
      }
    }
    const errorMsg = error instanceof Error ? error.message : String(error);
    cachedRabbitMQHealth = {
      healthy: false,
      error: errorMsg,
      timestamp: Date.now(),
    };
    return { healthy: false, error: errorMsg };
  }
}
