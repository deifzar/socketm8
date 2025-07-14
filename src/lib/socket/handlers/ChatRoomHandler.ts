import {
  type AuthenticatedSocket,
  type chatmessage,
  notificationeventtype,
  roletypeenum,
} from "../../types";
import { existNonReadNotificationsInChatRoomForUserRole } from "../../data";
import { saveMessage } from "../../action";
import { runProducerForChatMessages } from "../../rabbitmq/producer";

export class ChatRoomHandler {
  public handleJoinChatRoom(socket: AuthenticatedSocket): void {
    socket.on(
      "join-chatroom",
      ({ room, input }: { room: string; input: chatmessage }) => {
        try {
          if (socket.userData) {
            if (
              input.room &&
              input.senderid &&
              input.senderemail &&
              input.sendername
            ) {
              socket.join(room);

              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - joined room '${room}'`
              );

              socket
                .to(room)
                .emit(
                  "user-joined-chatroom",
                  `${socket.userData.name} (${socket.userData.email}) joined the chat`
                );
            } else {
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - Invalid chat room join attempt - missing required fields`
              );
              socket.emit("toast-notification", {
                type: notificationeventtype.error,
                message: "Missing required fields to join chat room",
                severity: "",
                userid: "",
                userrole: "",
                relativepath: "",
                timestamp: new Date().toISOString(),
              });
              socket.emit(
                "connect_error",
                new Error("Missing required fields to join chat room")
              );
            }
          } else {
            socket.emit("toast-notification", {
              type: notificationeventtype.error,
              message: "Failed to join dashboard",
              severity: "",
              userid: "",
              userrole: "",
              relativepath: "",
              timestamp: new Date().toISOString(),
            });
            socket.emit("connect_error", new Error("Failed to join dashboard"));
            console.error(`Socket: ${socket.id} - Failed to join dashboard`);
          }
        } catch (error) {
          console.error(
            `Socket: ${socket.id} - failed to join chat room due to important errors:`,
            error
          );
          socket.emit("toast-notification", {
            type: notificationeventtype.error,
            message: "Failed to join chat room due to important errors",
            severity: "",
            userid: "",
            userrole: "",
            relativepath: "",
            timestamp: new Date().toISOString(),
          });
          socket.emit(
            "connect_error",
            "Failed to join chat room due to important errors"
          );
        }
      }
    );
  }

  public handleChatMessage(socket: AuthenticatedSocket): void {
    socket.on(
      "messageserver-chatroom",
      async ({ room, input }: { room: string; input: chatmessage }) => {
        try {
          if (socket.userData) {
            const message: chatmessage = {
              ...input,
              senderid: socket.userData.id,
              senderemail: socket.userData.email,
              sendername: socket.userData.name,
              sendercolour: socket.userData.colour,
              senderrole: socket.userData.role,
              senderimage: socket.userData.image ?? "",
            };
            const state = await saveMessage(message);
            if (state.success) {
              socket.to(room).emit("messageclient-chatroom", input);
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - Message to room '${room}' from ${input.senderemail}: ${input.message}`
              );
              const mention = this.existMentions(input.message);

              // If mentions, NotificationHandler will create the message notification DB entry for the mentioned user, instead.
              // If no mentions,
              if (!mention) {
                // Are there already 'non read' messages for this room?
                const existNonReadNotification =
                  input.senderrole == roletypeenum.admin
                    ? await existNonReadNotificationsInChatRoomForUserRole(
                        room,
                        roletypeenum.user
                      )
                    : await existNonReadNotificationsInChatRoomForUserRole(
                        room,
                        roletypeenum.admin
                      );
                // if 'non read' messages do not exist, then
                // create a new message notification DB entry for this room
                if (!existNonReadNotification) {
                  await runProducerForChatMessages(room, input);
                }
              } else {
                console.log(
                  `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - chat messages have user mentions`
                );
              }
            } else {
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - failed to save the new message:`,
                state.message,
                state.errors
              );
              socket.emit("toast-notification", {
                type: notificationeventtype.error,
                message:
                  "Failed to save the message due to some errors with the DB",
                severity: "",
                userid: "",
                userrole: "",
                relativepath: "",
                timestamp: new Date().toISOString(),
              });
              socket.emit(
                "connect_error",
                new Error(
                  "Failed to save the message due to some errors with the DB"
                )
              );
            }
          } else {
            console.log(
              `Socket: ${socket.id} - Failed to save the message due to socket authentication issues`
            );
            socket.emit("toast-notification", {
              type: notificationeventtype.error,
              message:
                "Failed to save the message due to socket authentication issues",
              severity: "",
              userid: "",
              userrole: "",
              relativepath: "",
              timestamp: new Date().toISOString(),
            });
            socket.emit(
              "connect_error",
              new Error(
                "Failed to save the message due to socket authentication issues"
              )
            );
          }
        } catch (error) {
          console.error(
            `Socket: ${socket.id} - Failed to save the message due to important errors ocurring in the backend:`,
            error
          );
          socket.emit("toast-notification", {
            type: notificationeventtype.error,
            message: "Failed to save the message due to internal errors",
            severity: "",
            userid: "",
            userrole: "",
            relativepath: "",
            timestamp: new Date().toISOString(),
          });
          socket.emit(
            "connect_error",
            new Error("Failed to save the message due to internal errors")
          );
        }
      }
    );
  }

  private existMentions(message: string | undefined): boolean {
    if (!message) return false;

    const mentionRegex =
      /<span[^>]*data-type="mention"[^>]*data-id="([^"]+)"[^>]*>/;

    return mentionRegex.test(message);
  }
}
