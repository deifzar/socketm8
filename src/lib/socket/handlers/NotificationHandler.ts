import {
  AuthenticatedSocket,
  notificationeventtype,
  type chatmessage_mention,
} from "../../types";
import { runProducerForChatMentions } from "../../rabbitmq/producer";

export class NotificationHandler {
  public handleChatNotification(socket: AuthenticatedSocket): void {
    socket.on(
      "user-notify-chatroom",
      async ({ room, input }: { room: string; input: chatmessage_mention }) => {
        try {
          if (socket.userData) {
            if (input) {
              const message_mention: chatmessage_mention = {
                userIds: input.userIds,
                metadata: {
                  ...input.metadata,
                  senderid: socket.userData.id,
                  senderemail: socket.userData.email,
                  sendername: socket.userData.name,
                  senderimage: socket.userData.image ?? "",
                },
              };
              await runProducerForChatMentions(room, message_mention);
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - Notifications of mentions in new messages sent due to chat mentions`
              );
            } else {
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - empty data to process notifications of mentions in new messages`
              );
            }
          } else {
            console.log(
              `Socket: ${socket.id} - failed to notify the user with mentions in new messages due to socket authentication issues`
            );
            socket.emit("toast-notification", {
              type: notificationeventtype.error,
              message:
                "Failed to notify user with mentions in new messages due to socket authentication issues",
              severity: "",
              userid: "",
              userrole: "",
              relativepath: "",
              timestamp: new Date().toISOString(),
            });
            socket.emit(
              "connect_error",
              new Error(
                "Failed to notify user with mentions in new messages due to socket authentication issues"
              )
            );
          }
        } catch (error) {
          console.error(
            `Socket: ${socket.id} - failed to send notification of mentions in new messages due to important errors:`,
            error
          );
          socket.emit("toast-notification", {
            type: notificationeventtype.error,
            message:
              "Failed to send notification of mentions in new messages due to internal errors",
            severity: "",
            userid: "",
            userrole: "",
            relativepath: "",
            timestamp: new Date().toISOString(),
          });
          socket.emit(
            "connect_error",
            new Error(
              "Failed to send notification of mentions in new messages due to internal errors"
            )
          );
        }
      }
    );
  }
}
