import { MongoDBPrismaClient } from "../prisma-mongo-db";
import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";
import type { chatmessage } from "./types";

export async function saveMessage(input: chatmessage) {
  try {
    await MongoDBPrismaClient.support.create({
      data: {
        sendertype: input.sendertype,
        senderid: input.senderid,
        senderemail: input.senderemail,
        message: input.message,
        room: input.room,
        timestamp: new Date().toISOString(),
      },
    });
    return {
      success: true,
      errors: [],
      message: "",
    };
  } catch (error) {
    console.log(error);
    return {
      success: false,
      errors: [error],
      message: "Database Error: Failed to create message",
    };
  }
}
