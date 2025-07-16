import { InputJsonValue } from "@prisma/client/runtime/library";
import { Prisma } from "../../prisma/prisma-postgresql/prisma-postgresql-client-types";
import { MongoDBPrismaClient } from "../prisma-mongo-db";
import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";
import type { chatmessage, notification } from "./types";
import { MessageSchema, CreateNotificationSchema } from "./zod";

export async function saveMessage(input: chatmessage) {
  try {
    const validatedFields = MessageSchema.safeParse({
      sendersystem: input.sendersystem,
      senderid: input.senderid,
      senderemail: input.senderemail,
      sendername: input.sendername,
      senderrole: input.senderrole,
      senderimage: input.senderimage,
      sendercolour: input.sendercolour,
      relativepath: input.relativepath,
      message: input.message,
      room: input.room,
    });
    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Database parse error: Failed to create message",
      };
    }
    await MongoDBPrismaClient.support.create({
      data: {
        ...validatedFields.data,
        timestamp: new Date().toISOString(),
      },
    });
    return {
      success: true,
      errors: [],
      message: "",
    };
  } catch (error) {
    return {
      success: false,
      errors: [error],
      message: "Database Error: Failed to create message",
    };
  }
}

export async function createNotification(input: notification) {
  try {
    const validatedFields = CreateNotificationSchema.safeParse({
      input,
    });
    if (!validatedFields.success) {
      console.error(validatedFields.error.flatten().fieldErrors);
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Database parse error: Failed to create notification",
      };
    }

    const { metadata } = validatedFields.data;

    await postgresqlDBPrismaClient.cptm8notifications.create({
      data: {
        ...validatedFields.data,
        metadata: metadata as any,
        created_at: new Date().toISOString(),
      },
    });
    return {
      success: true,
      errors: [],
      message: "",
    };
  } catch (error) {
    return {
      success: false,
      errors: [error],
      message: "Database Error: Failed to create notification",
    };
  }
}

export async function updateNotificationDateById(id: string) {
  try {
    const data: notification =
      await postgresqlDBPrismaClient.cptm8notifications.update({
        data: {
          created_at: new Date().toISOString(),
        },
        where: {
          id,
        },
      });
    return {
      success: true,
      errors: [],
      message: data,
    };
  } catch (error) {
    return {
      success: false,
      errors: [error],
      message: "Database Error: Failed to update notification `created_at`",
    };
  }
}
