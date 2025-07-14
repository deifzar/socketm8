import amqp from "amqplib";
import "dotenv/config";
import {
  TopicMQMessage,
  chatmessage,
  chatmessage_mention,
  notification,
  notificationchanneltype,
  notificationeventtype,
  roletypeenum,
} from "../types";

class TopicMQProducer {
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

  async publishMessage(
    routingKey: string,
    payload: any,
    options?: amqp.Options.Publish
  ): Promise<void> {
    if (!this.channel) {
      throw new Error("Channel not initialized. Call connect() first.");
    }

    const message: TopicMQMessage = {
      channel: routingKey.split(".")[0],
      payload,
      timestamp: new Date(),
      source: "socketm8",
    };

    const messageBuffer = Buffer.from(JSON.stringify(message));

    this.channel.publish(this.exchangeName, routingKey, messageBuffer, {
      persistent: true,
      ...options,
    });

    console.log(
      `Success - Message published to exchange '${this.exchangeName}' with routing key '${routingKey}':`,
      payload
    );
  }

  async publishNotification(
    channeltype: notificationchanneltype, //"app" | email" | "sms" | "security" ,
    eventtype: notificationeventtype, // "message" | "security" | "error" | "warning",
    severity: string, // "normal" | "urgent" | "critical" | "high" | "medium" | "low" | "info"
    payload: any
  ): Promise<void> {
    const routingKey = `${channeltype}.${eventtype}.${severity}`;
    await this.publishMessage(routingKey, payload);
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

export async function runProducerForChatMessages(
  room: string,
  input: chatmessage
) {
  const producer = new TopicMQProducer();

  try {
    await producer.connect();

    const metadata = {
      room,
      relativepath: input.relativepath,
      callerid: input.senderid,
      callername: input.sendername,
      calleremail: input.senderemail,
      callerimage: input.senderimage ?? "",
      severity: "normal",
      channeltype: notificationchanneltype.app,
      eventtype: notificationeventtype.message,
    };

    const payload: notification = {
      userid: null,
      userrole:
        input.senderrole == roletypeenum.admin
          ? roletypeenum.user
          : roletypeenum.admin,
      message: `New messages that require attention in ${room}`,
      type: notificationeventtype.message,
      metadata: JSON.parse(JSON.stringify(metadata)),
    };

    await producer.publishNotification(
      notificationchanneltype.app,
      notificationeventtype.message,
      "normal",
      payload
    );

    console.log("Success - All chat messages sent to MQ");
  } finally {
    await producer.close();
  }
}

export async function runProducerForChatMentions(
  room: string,
  input: chatmessage_mention
) {
  const producer = new TopicMQProducer();

  try {
    await producer.connect();

    if (input.userIds) {
      // Use for...of loop instead of forEach to properly handle async operations
      for (const userid of input.userIds) {
        const payload: notification = {
          userid,
          message: `You have new message from ${input.metadata.sendername}`,
          type: input.metadata.eventtype,
          metadata: JSON.parse(JSON.stringify(input.metadata)),
        };

        await producer.publishNotification(
          input.metadata.channeltype,
          input.metadata.eventtype,
          input.metadata.severity,
          payload
        );
      }
    }
    console.log("Success - All chat messages notifications sent to MQ");
  } finally {
    await producer.close();
  }
}
