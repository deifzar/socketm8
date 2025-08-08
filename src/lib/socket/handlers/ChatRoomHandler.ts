import {
  type AuthenticatedSocket,
  type chatmessage,
  type chatmessage_mention,
  type notification,
  roletypeenum,
  notificationchanneltype,
} from "../../types";
import {
  existNonReadNotificationsInChatRoomForUserRole,
  fetchNonReadUserMentionsInChatRoomBetweenUserIdAndSenderId,
} from "../../data";
import { saveMessage, updateNotificationDateById } from "../../action";
import {
  runProducerForChatMessages,
  runProducerForChatMentions,
} from "../../rabbitmq/producer";
import { NotificationHelper } from "../../utils/NotificationHelper";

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
              NotificationHelper.emitChatRoomError(
                socket,
                "MISSING_FIELDS",
                "Missing required fields to join chat room",
                { room, inputFields: Object.keys(input) }
              );
            }
          } else {
            NotificationHelper.emitChatRoomError(
              socket,
              "AUTH_FAILED",
              "Failed to join chat room - authentication required",
              { room }
            );
          }
        } catch (error) {
          NotificationHelper.emitChatRoomError(
            socket,
            "INTERNAL_ERROR",
            "Failed to join chat room due to internal errors",
            {
              room,
              error: error instanceof Error ? error.message : String(error),
            }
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
            const msg: chatmessage = {
              ...input,
              senderid: socket.userData.id,
              senderemail: socket.userData.email,
              sendername: socket.userData.name,
              sendercolour: socket.userData.colour,
              senderrole: socket.userData.role,
              senderimage: socket.userData.image ?? "",
            };
            const state = await saveMessage(msg);
            if (state.success) {
              socket.to(room).emit("messageclient-chatroom", msg);
              NotificationHelper.logSuccess(
                socket,
                "ChatMessage",
                `Message sent to room '${room}'`,
                { room, message: msg.message?.substring(0, 50) + "..." }
              );
              const mention = this.existMentions(msg.message);

              // If mentions, NotificationHandler will create the message notification DB entry for the mentioned user, instead.
              // If no mentions,
              if (!mention) {
                // Are there already 'non read' messages for this room?
                const existNonReadNotification =
                  msg.senderrole == roletypeenum.admin
                    ? await existNonReadNotificationsInChatRoomForUserRole(
                        roletypeenum.user,
                        room
                      )
                    : await existNonReadNotificationsInChatRoomForUserRole(
                        roletypeenum.admin,
                        room
                      );
                // if 'non read' messages do not exist, then
                // create a new message notification DB entry for this room
                if (!existNonReadNotification) {
                  await runProducerForChatMessages(room, msg);
                }
              } else {
                NotificationHelper.logSuccess(
                  socket,
                  "ChatMessage",
                  "Message contains user mentions - handled by NotificationHandler",
                  { room }
                );
              }
            } else {
              NotificationHelper.emitChatRoomError(
                socket,
                "SAVE_FAILED",
                "Failed to save the message due to database errors",
                {
                  room,
                  errors: state.errors,
                  message: state.message,
                }
              );
            }
          } else {
            NotificationHelper.emitChatRoomError(
              socket,
              "AUTH_FAILED",
              "Failed to save message - authentication required",
              { room }
            );
          }
        } catch (error) {
          NotificationHelper.emitChatRoomError(
            socket,
            "INTERNAL_ERROR",
            "Failed to save message due to internal errors",
            {
              room,
              error: error instanceof Error ? error.message : String(error),
            }
          );
        }
      }
    );
  }

  public handleChatMentions(socket: AuthenticatedSocket): void {
    socket.on(
      "user-mention-chatroom",
      async ({ room, input }: { room: string; input: chatmessage_mention }) => {
        try {
          if (socket.userData) {
            if (input) {
              const new_mentions: string[] = [];
              const old_mentions: string[] = [];
              for (const userid of input.userIds) {
                const oldmentions: notification[] =
                  await fetchNonReadUserMentionsInChatRoomBetweenUserIdAndSenderId(
                    userid,
                    socket.userData.id,
                    input.metadata.room
                  );
                // Exist old non read mentions between these two users
                if (oldmentions.length > 0) {
                  // update `created_at` column
                  for (const oldmention of oldmentions) {
                    if (oldmention.id) {
                      const update = await updateNotificationDateById(
                        oldmention.id
                      );
                      if (update.success) {
                        old_mentions.push(userid);
                      } else {
                        NotificationHelper.emitMentionError(
                          socket,
                          "INTERNAL_ERROR",
                          "Failed to update the old mentions between users due to database errors",
                          {
                            room,
                            errors: update.errors,
                            message: update.message,
                          }
                        );
                      }
                    }
                  }
                } else {
                  new_mentions.push(userid);
                }
              }
              // new mentions between users
              if (new_mentions.length > 0) {
                const mention: chatmessage_mention = {
                  userIds: new_mentions,
                  metadata: {
                    ...input.metadata,
                    senderid: socket.userData.id,
                    senderemail: socket.userData.email,
                    sendername: socket.userData.name,
                    senderimage: socket.userData.image ?? "",
                  },
                };
                await runProducerForChatMentions(room, mention);
                NotificationHelper.logSuccess(
                  socket,
                  "ChatMention",
                  "Mention notifications sent successfully",
                  {
                    room,
                    mentionedUsers: input.userIds.length,
                    userIds: input.userIds,
                  }
                );
              }
              // old mentions between users
              // notification via email
              if (old_mentions.length > 0) {
                const mention: chatmessage_mention = {
                  userIds: old_mentions,
                  metadata: {
                    ...input.metadata,
                    channeltype: notificationchanneltype.email,
                    senderid: socket.userData.id,
                    senderemail: socket.userData.email,
                    sendername: socket.userData.name,
                    senderimage: socket.userData.image ?? "",
                  },
                };
                await runProducerForChatMentions(room, mention);
                NotificationHelper.logSuccess(
                  socket,
                  "ChatMention",
                  "Repeated mentions via email sent successfully",
                  {
                    room,
                    mentionedUsers: input.userIds.length,
                    userIds: input.userIds,
                  }
                );
              }
            } else {
              NotificationHelper.logError(
                socket,
                "ChatMention",
                "Invalid mention data provided",
                { room }
              );
            }
          } else {
            NotificationHelper.emitMentionError(
              socket,
              "AUTH_FAILED",
              "Failed to send mention notifications - authentication required",
              { room }
            );
          }
        } catch (error) {
          NotificationHelper.emitMentionError(
            socket,
            "INTERNAL_ERROR",
            "Failed to send mention notifications due to internal errors",
            {
              room,
              error: error instanceof Error ? error.message : String(error),
              input: input?.userIds?.length || 0,
            }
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
