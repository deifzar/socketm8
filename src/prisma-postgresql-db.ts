import { PrismaClient } from "../prisma/prisma-postgresql/prisma-postgresql-client-types";

const getPrisma = () => new PrismaClient();

const globalForPostgreSQLDBPrismaClient = global as unknown as {
  postgresqlDBPrismaClient: ReturnType<typeof getPrisma>;
};

export const postgresqlDBPrismaClient =
  globalForPostgreSQLDBPrismaClient.postgresqlDBPrismaClient || getPrisma();

if (process.env.NODE_ENV !== "production")
  globalForPostgreSQLDBPrismaClient.postgresqlDBPrismaClient =
    postgresqlDBPrismaClient;

// declare const globalThis: {
//   prismaGlobal: ReturnType<typeof prismaClientSingleton>;
// } & typeof global;

// const postgresqlDBPrismaClient =
//   globalThis.prismaGlobal ?? prismaClientSingleton();

// export default postgresqlDBPrismaClient;

// if (process.env.NODE_ENV !== "production")
//   globalThis.prismaGlobal = postgresqlDBPrismaClient;
