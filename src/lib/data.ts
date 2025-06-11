import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";
import type { user } from "./types";

export async function fetchUsers() {
  try {
    const data: user[] = await postgresqlDBPrismaClient.user.findMany({
      select: {
        id: true,
        email: true,
      },
    });
    return data;
  } catch (error) {
    console.error("Database Error:", error);
    throw new Error("Failed to fetch users by role.");
  }
}
