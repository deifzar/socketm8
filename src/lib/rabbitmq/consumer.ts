import amqp from "amqplib";
import "dotenv/config";
import { Server } from "socket.io";
import {
  user,
  notificationeventtype,
  type TopicMQMessage,
  type notification_toast,
} from "../types";
import {
  createNotification,
  fetchRoleAndUserNotificationsByType,
  fetchUserById,
  fetchUsersByRole,
  fetchUsers,
} from "../data";
import { sendEmail, compileNotificationEmailTemplate } from "../email";

export interface ConsumerConfig {
  exchangeName: string;
  queueName: string;
  routingKeys: string[];
}

export class TopicConsumer {
  private connection: amqp.ChannelModel | null = null;
  private channel: amqp.Channel | null = null;
  private exchangeName: string;

  constructor(
    exchangeName: string = process.env.RabbitMQ_EXCHANGE || "notification"
  ) {
    this.exchangeName = exchangeName;
  }

  async connect(): Promise<void> {
    const uriconnection = process.env.RabbitMQ_URL || "amqp://localhost";
    this.connection = await amqp.connect(uriconnection);
    this.channel = await this.connection.createChannel();

    await this.channel.assertExchange(this.exchangeName, "topic", {
      durable: true,
    });
  }

  async createConsumer(
    queueName: string,
    routingKeys: string[],
    messageHandler: (
      message: TopicMQMessage,
      routingKey: string
    ) => Promise<void>
  ): Promise<void> {
    if (!this.channel) {
      throw new Error("Channel not initialized. Call connect() first.");
    }

    const queue = await this.channel.assertQueue(queueName, {
      durable: true,
    });

    // Bind queue to exchange with routing keys
    for (const routingKey of routingKeys) {
      await this.channel.bindQueue(queue.queue, this.exchangeName, routingKey);
    }

    await this.channel.consume(
      queue.queue,
      async (msg) => {
        if (msg) {
          try {
            const message: TopicMQMessage = JSON.parse(msg.content.toString());
            const routingKey = msg.fields.routingKey;

            console.log(
              `Received message on routing key '${routingKey}':`,
              message.payload
            );

            await messageHandler(message, routingKey);
            this.channel!.ack(msg);
          } catch (error) {
            console.error("Error processing message:", error);
            this.channel!.nack(msg, false, false);
          }
        }
      },
      { noAck: false }
    );

    console.log(
      `Consumer subscribed to queue '${queueName}' with routing keys: ${routingKeys.join(
        ", "
      )}`
    );
  }

  async close(): Promise<void> {
    if (this.channel) {
      await this.channel.close();
    }
    if (this.connection) {
      await this.connection.close();
    }
  }
}

const handleAppNotification = async (
  message: TopicMQMessage,
  routingKey: string,
  io?: Server
): Promise<void> => {
  try {
    const { payload } = message;

    console.log(`Processing app notification (${routingKey}):`, {
      payload: payload,
      timestamp: message.timestamp,
    });

    // Create notification in database
    const notification = await createNotification(payload);

    const toastdata: notification_toast = {
      type: notification.type as notificationeventtype,
      message: notification.message,
      severity: notification.metadata.severity,
      userid: notification.userid,
      userrole: notification.userrole,
      relativepath: notification.metadata.relativepath,
      timestamp: notification.created_at,
    };

    // Emit socket notification if Socket.IO server is available
    if (io && notification) {
      // chat mentions
      if (notification.userid) {
        // Emit to specific user's room
        io.to(`user:${notification.userid}`).emit(
          "toast-notification",
          toastdata
        );
        io.to(`user:${notification.userid}`).emit(
          `notification-${notification.type}-append`,
          notification
        );
        console.log(`Sending App notification to user: ${notification.userid}`);
      }
      // chat messages
      else if (notification.userrole) {
        io.to(`role:${notification.userrole}`).emit(
          "toast-notification",
          toastdata
        );
        io.to(`role:${notification.userrole}`).emit(
          `notification-${notification.type}-append`,
          notification
        );
        console.log(
          `Sending App notification to all users with role: ${payload.userrole}`
        );
      } else {
        // Broadcast to all connected users
        // Maybe due to a security event
        io.emit("toast-notification", toastdata);
        io.emit(`notification-${notification.type}-append`, notification);
        console.log(`Sending App notification to all users`);
      }
    }
  } catch (error) {
    console.error("Error handling app notification:", error);
  }
};

// Message handlers for different channel types
const handleEmailNotification = async (
  message: TopicMQMessage,
  routingKey: string
): Promise<void> => {
  const { payload } = message;
  console.log(`Processing email notification (${routingKey}):`, {
    to: payload.to,
    subject: payload.subject,
    timestamp: message.timestamp,
  });

  // email
  try {
    if (payload.metadata.relativepath) {
      const link = process.env.NEXT_BASE_URL + payload.metadata.relativepath;

      const users: user[] = [];
      // Email to user only
      if (payload.userid) {
        const data = await fetchUserById(payload.userid);
        if (data) {
          users.push(data);
        }
      }
      // Email to user role users only
      else if (payload.userrole) {
        const data = await fetchUsersByRole(payload.userrole);
        users.push(...data);
      }
      // Email to everybody
      else {
        const data = await fetchUsers();
        users.push(...data);
      }
      if (users) {
        for (const user of users) {
          const body = await compileNotificationEmailTemplate({
            username: user.name,
            link: link,
          });
          await sendEmail({
            to: user.email,
            name: user.name,
            subject: "CPT informs that you have important messages",
            body: body,
          });
        }
      }
      // Simulate email processing
      if (routingKey.includes("mesage")) {
        console.log(
          "Sending email notification due to some important messages"
        );
      } else if (routingKey.includes("security")) {
        console.log(
          "Sending email notification due to some important security event"
        );
      }
    }
  } catch (error) {
    console.error("Error handling email notification:", error);
  }
};

// const handleSMSNotification = async (
//   message: TopicMQMessage,
//   routingKey: string
// ): Promise<void> => {
//   const { payload } = message;
//   console.log(`Processing SMS notification (${routingKey}):`, {
//     message: payload.message,
//     timestamp: message.timestamp,
//   });

//   // Simulate app notification processing
//   if (routingKey.includes("urgent")) {
//     console.log("Processing urgent app notification...");
//   }
// };

// const handleSecurityEvent = async (
//   message: TopicMQMessage,
//   routingKey: string
// ): Promise<void> => {
//   const { payload } = message;
//   const [, severity, event] = routingKey.split(".");

//   console.log(`Processing security event (${severity}/${event}):`, {
//     payload,
//     timestamp: message.timestamp,
//   });

//   // Route based on severity
//   switch (severity) {
//     case "critical":
//       console.log("🚨 CRITICAL SECURITY EVENT - Immediate action required!");
//       // Trigger immediate alerts, notifications to security team
//       break;
//     case "high":
//       console.log("⚠️ HIGH PRIORITY SECURITY EVENT - Action required");
//       // Add to high priority queue, notify security team
//       break;
//     case "medium":
//       console.log("📋 MEDIUM PRIORITY SECURITY EVENT - Review required");
//       // Add to review queue
//       break;
//     case "low":
//     case "info":
//       console.log("ℹ️ INFORMATIONAL SECURITY EVENT - Logged");
//       // Log for analysis
//       break;
//   }

//   // Handle specific event types
//   if (event === "vulnerability.detected") {
//     console.log("Vulnerability detected:", payload.vulnerabilityId);
//   } else if (event === "breach.attempt") {
//     console.log("Breach attempt from:", payload.sourceIp);
//   }
// };

let globalConsumer: TopicConsumer | null = null;

export async function runConsumer(io?: Server) {
  const consumer = new TopicConsumer();
  globalConsumer = consumer;

  try {
    await consumer.connect();

    // App notifications consumer
    await consumer.createConsumer(
      "app-notifications",
      ["app.*.*"],
      (message, routingKey) => handleAppNotification(message, routingKey, io)
    );

    // Email notifications consumer
    await consumer.createConsumer(
      "email-notifications",
      ["email.*.*", "#.urgent", "#.critical", "#.high"],
      handleEmailNotification
    );

    // // SMS notifications consumer
    // await consumer.createConsumer(
    //   "sms-notifications",
    //   ["sms.*", "#.urgent", "#.critical", "#.high"],
    //   handleSMSNotification
    // );

    console.log("All consumers are running and waiting for messages...");
  } catch (error) {
    console.error("Failed to run RabbitMQ consumer:", error);
    await consumer.close();
    globalConsumer = null;
    throw error;
  }
}

export async function shutdownConsumer(): Promise<void> {
  if (globalConsumer) {
    console.log("Shutting down RabbitMQ consumer...");
    await globalConsumer.close();
    globalConsumer = null;
    console.log("RabbitMQ consumer shut down complete");
  }
}

if (require.main === module) {
}
