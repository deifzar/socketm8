import { AuthenticatedSocket, notificationeventtype } from "../../types";
import {
  cleanUpNotificationsByUserId,
  fetchNotificationsByTypeAndUserId,
} from "../../data";

export class DashboardHandler {
  public handleJoinDashboard(socket: AuthenticatedSocket): void {
    socket.on("join-dashboard", async () => {
      try {
        if (socket.userData) {
          console.log(
            `${socket.userData.email} [${socket.userData.id}]' joined dashboard - Socket: ${socket.id}`
          );

          const clean = await cleanUpNotificationsByUserId(socket.userData.id);
          if (clean.success) {
            const notifsecurity = await fetchNotificationsByTypeAndUserId(
              notificationeventtype.security,
              socket.userData.id
            );
            const notifmessage = await fetchNotificationsByTypeAndUserId(
              notificationeventtype.message,
              socket.userData.id
            );

            if (notifsecurity.success) {
              socket.emit("notification-security", notifsecurity.message);
            } else {
              socket.emit("toast-notification", {
                type: notificationeventtype.error,
                message: "failed to fetch security notifications",
                severity: "",
                userid: "",
                userrole: "",
                relativepath: "",
                timestamp: new Date().toISOString(),
              });
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - failed to fetch security notifications:`,
                notifsecurity.message,
                "Errors:",
                notifsecurity.errors
              );
            }

            if (notifmessage.success) {
              socket.emit("notification-message", notifmessage.message);
            } else {
              socket.emit("toast-notification", {
                type: notificationeventtype.error,
                message: "failed to fetch notifications messages",
                severity: "",
                userid: "",
                userrole: "",
                relativepath: "",
                timestamp: new Date().toISOString(),
              });
              console.log(
                `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - failed to fetch notifications messages:`,
                notifmessage.message,
                "Errors:",
                notifmessage.errors
              );
            }
          } else {
            console.log(
              `${socket.userData.email} [${socket.userData.id}]' - Socket: ${socket.id} - failed to clean notifications:`,
              clean.message,
              "Errors:",
              clean.errors
            );
          }
        } else {
          console.log(
            `Socket: ${socket.id} - Connection error: failed to join the dashboard due to socket authentication issues`
          );
          socket.emit("toast-notification", {
            type: notificationeventtype.error,
            message:
              "Connection error: failed to join the dashboard due to socket authentication issues",
            severity: "",
            userid: "",
            userrole: "",
            relativepath: "",
            timestamp: new Date().toISOString(),
          });
          socket.emit(
            "connect_error",
            new Error(
              "Connection error: failed to join the dashboard due to socket authentication issues"
            )
          );
        }
      } catch (error) {
        console.error(
          `Socket: ${socket.id} - Failed to join the dashboard due to important errors:`,
          error
        );
        socket.emit("toast-notification", {
          type: notificationeventtype.error,
          message:
            "Connection error: failed to join the dashboard due to internal errors",
          severity: "",
          userid: "",
          userrole: "",
          relativepath: "",
          timestamp: new Date().toISOString(),
        });
        socket.emit(
          "connect_error",
          new Error(
            "Connection error: failed to join the dashboard due to internal errors"
          )
        );
      }
    });
  }
}
