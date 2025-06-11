import { PrismaClient } from "../prisma/prisma-mongodb/prisma-mongodb-client-types";

const getPrisma = () => new PrismaClient();

const globalForMongoDBPrismaClient = global as unknown as {
  MongoDBPrismaClient: ReturnType<typeof getPrisma>;
};

export const MongoDBPrismaClient =
  globalForMongoDBPrismaClient.MongoDBPrismaClient || getPrisma();

if (process.env.NODE_ENV !== "production")
  globalForMongoDBPrismaClient.MongoDBPrismaClient = MongoDBPrismaClient;
