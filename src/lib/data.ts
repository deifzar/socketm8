import { InputJsonObject } from "../../prisma/prisma-mongodb/prisma-mongodb-client-types/runtime/library";
import { postgresqlDBPrismaClient } from "../prisma-postgresql-db";
import {
  user,
  notificationeventtype,
  notification,
  roletypeenum,
} from "./types";
import { UserSchema } from "./zod";
import {
  fetchNonReadNotificationsInChatRoomByUserRole,
  fetchNonReadMentionsInChatRoomBetweenUserIdAndSenderId,
} from "../../prisma/prisma-postgresql/prisma-postgresql-client-types/sql";

// Recommended Retention Policy
// For a security monitoring application:

// Keep read notifications: 30 days
// Keep unread notifications: 6 months
// Maximum per user: 100 notifications -> Postgresql Trigger trigger_cleanup_cptm8notifications()
// Critical notifications: Consider longer retention (1 year) for compliance

export async function cleanUpRoleAndUserNotifications(
  userid: string,
  userrole: "user" | "admin"
) {
  try {
    const validatedFields = UserSchema.safeParse({
      userid,
      userrole,
    });
    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Database parse error: Failed to clean up notifications",
      };
    }
    // clean up read notifications older than 1 month
    var d1 = new Date();
    d1.setMonth(d1.getMonth() - 1);
    await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
      where: {
        read: true,
        created_at: {
          lt: d1,
        },
        OR: [
          {
            userid: {
              equals: validatedFields.data.userid,
            },
            userrole: {
              equals: validatedFields.data.userrole,
            },
          },
        ],
      },
    });
    // clean up unread notifications older than 6 months
    var d6 = new Date();
    d6.setMonth(d6.getMonth() - 6);
    await postgresqlDBPrismaClient.cptm8notifications.deleteMany({
      where: {
        read: false,
        created_at: {
          lt: d6,
        },
        OR: [
          {
            userid: {
              equals: validatedFields.data.userid,
            },
            userrole: {
              equals: validatedFields.data.userrole,
            },
          },
        ],
      },
    });

    return {
      success: true,
      errors: [],
      message: "",
    };
  } catch (error) {
    throw new Error("failed to clean up notifications: " + error);
  }
}

export async function fetchMessagesByRoleAndUser(
  userrole: "user" | "admin",
  userid: string
) {
  try {
    const validatedFields = UserSchema.safeParse({
      userid,
      userrole,
    });
    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message:
          "Database parse error: Failed to fetch 'messages' notifications for `" +
          userrole +
          "'",
      };
    }
    const data: notification[] =
      await postgresqlDBPrismaClient.cptm8notifications.findMany({
        select: {
          id: true,
          userid: true,
          userrole: true,
          type: true,
          message: true,
          metadata: true,
          read: true,
          created_at: true,
        },
        where: {
          type: notificationeventtype.message,
          OR: [
            {
              userid: validatedFields.data.userid,
            },
            {
              userrole: validatedFields.data.userrole,
            },
          ],
        },
        orderBy: {
          created_at: "desc",
        },
      });
    return {
      success: true,
      errors: [],
      message: data,
    };
  } catch (error) {
    throw new Error("failed to fetch 'messages' notifications: " + error);
  }
}

// These are all the event including security, warning and error
export async function fetchEventsByRoleAndUser(
  userrole: "user" | "admin",
  userid: string
) {
  try {
    const validatedFields = UserSchema.safeParse({
      userid,
      userrole,
    });
    if (!validatedFields.success) {
      return {
        success: false,
        errors: validatedFields.error.flatten().fieldErrors,
        message: "Database parse error: Failed to fetch 'events' notifications",
      };
    }
    const data: notification[] =
      await postgresqlDBPrismaClient.cptm8notifications.findMany({
        select: {
          id: true,
          userid: true,
          userrole: true,
          type: true,
          message: true,
          metadata: true,
          read: true,
          created_at: true,
        },
        where: {
          type: {
            not: notificationeventtype.message,
          },
          OR: [
            {
              userid: validatedFields.data.userid,
            },
            {
              userrole: validatedFields.data.userrole,
            },
          ],
        },
        orderBy: {
          created_at: "desc",
        },
      });
    return {
      success: true,
      errors: [],
      message: data,
    };
  } catch (error) {
    throw new Error("failed to fetch notifications: " + error);
  }
}

export async function fetchNonReadUserMentionsInChatRoomBetweenUserIdAndSenderId(
  userid: string,
  senderid: string,
  room: string
) {
  try {
    const data: notification[] = await postgresqlDBPrismaClient.$queryRawTyped(
      fetchNonReadMentionsInChatRoomBetweenUserIdAndSenderId(
        userid,
        senderid,
        room
      )
    );
    return data;
  } catch (error) {
    throw new Error(
      "failed to fetch non read mentions in chat room for user and sender id: " +
        error
    );
  }
}

export async function existNonReadNotificationsInChatRoomForUserRole(
  userrole: roletypeenum,
  room: string
) {
  try {
    const data = await postgresqlDBPrismaClient.$queryRawTyped(
      fetchNonReadNotificationsInChatRoomByUserRole(userrole, room)
    );
    if (data.length > 0) {
      return true;
    }
    return false;
  } catch (error) {
    throw new Error(
      "failed to fetch non read notification in chat room for user role: " +
        error
    );
  }
}

export async function createNotification(notification: notification) {
  try {
    const result: notification =
      await postgresqlDBPrismaClient.cptm8notifications.create({
        data: {
          message: notification.message,
          userid: notification.userid,
          userrole: notification.userrole,
          type: notification.type,
          metadata: JSON.parse(JSON.stringify(notification.metadata)),
          created_at: new Date().toISOString(),
        },
      });
    return result;
  } catch (error) {
    throw new Error("failed to create notification: " + error);
  }
}

export async function fetchUserById(id: string) {
  try {
    const data = await postgresqlDBPrismaClient.user.findUnique({
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
      },
      where: {
        id,
      },
    });
    return data;
  } catch (error) {
    console.error("Database Error:", error);
    throw new Error("Failed to fetch users by ID.");
  }
}

export async function fetchUserByEmail(email: string) {
  try {
    const data = await postgresqlDBPrismaClient.user.findUnique({
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        colour: true,
        role: true,
      },
      where: {
        email,
      },
    });
    return data;
  } catch (error) {
    console.error("Database Error:", error);
    throw new Error("Failed to fetch users by email.");
  }
}

export async function fetchUsersByRole(role: roletypeenum) {
  try {
    const data = await postgresqlDBPrismaClient.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
      },
      where: {
        role,
      },
    });
    return data;
  } catch (error) {
    console.error("Database Error:", error);
    throw new Error("Failed to fetch users by role.");
  }
}

export async function fetchUsers() {
  try {
    const data = await postgresqlDBPrismaClient.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
      },
    });
    return data;
  } catch (error) {
    console.error("Database Error:", error);
    throw new Error("Failed to fetch users by role.");
  }
}
