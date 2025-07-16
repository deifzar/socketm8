import {
  AuthenticatedSocket,
  notificationeventtype,
  roletypeenum,
} from "../types";

export interface ToastNotificationData {
  type: notificationeventtype;
  message: string;
  severity?: string;
  userid?: string;
  userrole?: string;
  relativepath?: string;
  timestamp?: string;
}

export interface ConnectErrorData {
  message: string;
  error?: string;
  code?: string;
}

export class NotificationHelper {
  /**
   * Creates a standardized toast notification object
   */
  static createToastNotification(
    type: notificationeventtype,
    message: string,
    options: {
      severity?: string;
      userid?: string;
      userrole?: string | roletypeenum;
      relativepath?: string;
    } = {}
  ): ToastNotificationData {
    return {
      type,
      message,
      severity: options.severity || "",
      userid: options.userid || "",
      userrole: options.userrole || "",
      relativepath: options.relativepath || "",
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Creates a standardized connect error object
   */
  static createConnectError(
    message: string,
    error?: string | Error,
    code?: string
  ): Error {
    const errorMessage =
      error instanceof Error ? error.message : error || message;
    const err = new Error(errorMessage);

    // Add custom properties for better error handling
    (err as any).code = code;
    (err as any).originalMessage = message;

    return err;
  }

  /**
   * Emits a toast notification to a socket
   */
  static emitToastNotification(
    socket: AuthenticatedSocket,
    type: notificationeventtype,
    message: string,
    options: {
      severity?: string;
      userid?: string;
      userrole?: string | roletypeenum;
      relativepath?: string;
      target?: "self" | "room" | "user";
      targetId?: string;
    } = {}
  ): void {
    const notification = this.createToastNotification(type, message, options);

    switch (options.target) {
      case "room":
        if (options.targetId) {
          socket.to(options.targetId).emit("toast-notification", notification);
        }
        break;
      case "user":
        if (options.targetId) {
          socket
            .to(`user:${options.targetId}`)
            .emit("toast-notification", notification);
        }
        break;
      case "self":
      default:
        socket.emit("toast-notification", notification);
        break;
    }
  }

  /**
   * Emits a connect error to a socket
   */
  static emitConnectError(
    socket: AuthenticatedSocket,
    message: string,
    error?: string | Error,
    options: {
      code?: string;
      target?: "self" | "room" | "user";
      targetId?: string;
    } = {}
  ): void {
    const connectError = this.createConnectError(message, error, options.code);

    switch (options.target) {
      case "room":
        if (options.targetId) {
          socket.to(options.targetId).emit("connect_error", connectError);
        }
        break;
      case "user":
        if (options.targetId) {
          socket
            .to(`user:${options.targetId}`)
            .emit("connect_error", connectError);
        }
        break;
      case "self":
      default:
        socket.emit("connect_error", connectError);
        break;
    }
  }

  /**
   * Emits both toast notification and connect error (commonly used together)
   */
  static emitError(
    socket: AuthenticatedSocket,
    message: string,
    error?: string | Error,
    options: {
      severity?: string;
      code?: string;
      userid?: string;
      userrole?: string | roletypeenum;
      relativepath?: string;
      target?: "self" | "room" | "user";
      targetId?: string;
    } = {}
  ): void {
    // Emit toast notification
    this.emitToastNotification(socket, notificationeventtype.error, message, {
      severity: options.severity,
      userid: options.userid,
      userrole: options.userrole,
      relativepath: options.relativepath,
      target: options.target,
      targetId: options.targetId,
    });

    // Emit connect error
    this.emitConnectError(socket, message, error, {
      code: options.code,
      target: options.target,
      targetId: options.targetId,
    });
  }

  /**
   * Logs error with consistent formatting and socket context
   */
  static logError(
    socket: AuthenticatedSocket,
    context: string,
    error: any,
    additionalInfo?: Record<string, any>
  ): void {
    const logData = {
      socketId: socket.id,
      userId: socket.userData?.id,
      userEmail: socket.userData?.email,
      context,
      error: error instanceof Error ? error.message : String(error),
      timestamp: new Date().toISOString(),
      ...additionalInfo,
    };

    console.error(`[${context}]`, logData);
  }

  /**
   * Logs success with consistent formatting and socket context
   */
  static logSuccess(
    socket: AuthenticatedSocket,
    context: string,
    message: string,
    additionalInfo?: Record<string, any>
  ): void {
    const logData = {
      socketId: socket.id,
      userId: socket.userData?.id,
      userEmail: socket.userData?.email,
      context,
      message,
      timestamp: new Date().toISOString(),
      ...additionalInfo,
    };

    console.log(`[${context}]`, logData);
  }

  /**
   * Creates standardized error messages for common scenarios
   */
  static getStandardErrorMessage(errorType: string): string {
    const errorMessages: Record<string, string> = {
      MISSING_FIELDS: "Missing required fields",
      MISSING_DATA: "Missing required data",
      AUTH_FAILED: "Authentication failed",
      SAVE_FAILED: "Failed to save data",
      SEND_FAILED: "Failed to send data",
      DB_ERROR: "Database operation failed",
      VALIDATION_ERROR: "Input validation failed",
      PERMISSION_DENIED: "Permission denied",
      INTERNAL_ERROR: "Internal server error occurred",
      ROOM_JOIN_FAILED: "Failed to join room",
      MESSAGE_SAVE_FAILED: "Failed to save message",
    };

    return errorMessages[errorType] || "An unknown error occurred";
  }

  /**
   * Helper for chat room specific errors
   */
  static emitChatRoomError(
    socket: AuthenticatedSocket,
    errorType:
      | "MISSING_FIELDS"
      | "AUTH_FAILED"
      | "SAVE_FAILED"
      | "INTERNAL_ERROR",
    customMessage?: string,
    additionalContext?: Record<string, any>
  ): void {
    const message = customMessage || this.getStandardErrorMessage(errorType);

    this.logError(socket, "ChatRoom", message, additionalContext);
    this.emitError(socket, message, undefined, {
      code: errorType,
      userid: socket.userData?.id,
      userrole: socket.userData?.role,
    });
  }

  /**
   * Helper for dashboard specific errors
   */
  static emitDashboardError(
    socket: AuthenticatedSocket,
    errorType: "AUTH_FAILED" | "DB_ERROR" | "INTERNAL_ERROR",
    customMessage?: string,
    additionalContext?: Record<string, any>
  ): void {
    const message = customMessage || this.getStandardErrorMessage(errorType);

    this.logError(socket, "Dashboard", message, additionalContext);
    this.emitError(socket, message, undefined, {
      code: errorType,
      userid: socket.userData?.id,
      userrole: socket.userData?.role,
    });
  }

  /**
   * Helper for mention notification specific errors
   */
  static emitMentionError(
    socket: AuthenticatedSocket,
    errorType: "MISSING_DATA" | "AUTH_FAILED" | "SEND_FAILED" | "INTERNAL_ERROR",
    customMessage?: string,
    additionalContext?: Record<string, any>
  ): void {
    const message = customMessage || this.getStandardErrorMessage(errorType);
    
    this.logError(socket, "ChatMention", message, additionalContext);
    this.emitError(socket, message, undefined, {
      code: errorType,
      userid: socket.userData?.id,
      userrole: socket.userData?.role,
    });
  }
}
