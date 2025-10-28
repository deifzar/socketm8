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

export async function checkRabbitMQConnection(): Promise<{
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
