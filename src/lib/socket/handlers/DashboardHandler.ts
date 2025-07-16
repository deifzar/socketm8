import {
  AuthenticatedSocket,
  notification,
  notificationeventtype,
} from "../../types";
import {
  cleanUpRoleAndUserNotifications,
  fetchRoleAndUserNotificationsByType,
} from "../../data";
import { NotificationHelper } from "../../utils/NotificationHelper";

export class DashboardHandler {
  public handleJoinDashboard(socket: AuthenticatedSocket): void {
    socket.on("join-dashboard", async () => {
      try {
        if (socket.userData) {
          NotificationHelper.logSuccess(
            socket,
            "Dashboard",
            "User joined dashboard",
            {}
          );

          const clean = await cleanUpRoleAndUserNotifications(
            socket.userData.id,
            socket.userData.role
          );
          if (clean.success) {
            const notifsecurity = await fetchRoleAndUserNotificationsByType(
              notificationeventtype.security,
              socket.userData.role,
              socket.userData.id
            );
            const notifmessage = await fetchRoleAndUserNotificationsByType(
              notificationeventtype.message,
              socket.userData.role,
              socket.userData.id
            );

            if (notifsecurity.success) {
              socket.emit("notification-security", notifsecurity.message);
            } else {
              NotificationHelper.emitDashboardError(
                socket,
                "DB_ERROR",
                "Failed to fetch security notifications",
                {
                  errors: notifsecurity.errors,
                  message: notifsecurity.message,
                }
              );
            }

            if (notifmessage.success) {
              socket.emit("notification-message", notifmessage.message);
            } else {
              NotificationHelper.emitDashboardError(
                socket,
                "DB_ERROR",
                "Failed to fetch message notifications",
                {
                  errors: notifmessage.errors,
                  message: notifmessage.message,
                }
              );
            }
          } else {
            NotificationHelper.logError(
              socket,
              "Dashboard",
              "Failed to clean up notifications",
              {
                errors: clean.errors,
                message: clean.message,
              }
            );
          }
        } else {
          NotificationHelper.emitDashboardError(
            socket,
            "AUTH_FAILED",
            "Failed to join dashboard - authentication required"
          );
        }
      } catch (error) {
        NotificationHelper.emitDashboardError(
          socket,
          "INTERNAL_ERROR",
          "Failed to join dashboard due to internal errors",
          {
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    });
  }
}
