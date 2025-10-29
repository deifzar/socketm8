import { Server } from "socket.io";
import { AuthenticatedSocket, notificationeventtype } from "../types";
import { Server as HttpServer } from "http";
import { runConsumer, shutdownConsumer } from "../rabbitmq/consumer";
import { DashboardHandler } from "./handlers/DashboardHandler";
import { ChatRoomHandler } from "./handlers/ChatRoomHandler";
import { fetchUserByEmail } from "../data";

export class SocketIOServer {
  private io: Server;
  private dashboardHandler: DashboardHandler;
  private chatRoomHandler: ChatRoomHandler;

  constructor(server: HttpServer, corsOrigins?: string[]) {
    this.io = new Server(server, {
      pingTimeout: 60000,
      cors: {
        origin: corsOrigins || ["http://localhost:3000"],
        methods: ["GET", "POST"],
        credentials: true,
      },
    });

    this.dashboardHandler = new DashboardHandler();
    this.chatRoomHandler = new ChatRoomHandler();

    this.initializeEventHandlers();
    this.startConsumer();
  }

  private initializeEventHandlers(): void {
    // Authentication middleware
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const userEmail =
          socket.handshake.auth?.userEmail || socket.handshake.query?.userEmail;

        if (!userEmail) {
          console.log(
            `Connection rejected: No email provided for socket ${socket.id}`
          );
          return next(
            new Error("Authentication error: A valid email is required")
          );
        }

        // Validate userId and fetch user data
        const userData = await fetchUserByEmail(userEmail as string);

        if (!userData) {
          console.log(
            `Connection rejected: Invalid user email ${userEmail} for socket ${socket.id}`
          );
          return next(new Error("Authentication error: Invalid user email"));
        }

        // Attach user data to socket
        socket.userData = userData;

        console.log(
          `User authenticated: ${userData.email} [${userData.id}] - Socket: ${socket.id}`
        );
        next();
      } catch (error) {
        console.error(`Authentication error for socket ${socket.id}:`, error);
        next(
          new Error(
            "Authentication error: Failed to validate user socket connection"
          )
        );
      }
    });

    this.io.on("connection", (socket: AuthenticatedSocket) => {
      if (socket.userData) {
        console.log(
          `Connection success: ${socket.userData.email} [${socket.userData.id}] - Socket: ${socket.id}`
        );

        // Join user to their personal room for targeted notifications
        socket.join(`user:${socket.userData.id}`);
        // Join user to their personal role room for targeted notifications
        socket.join(`role:${socket.userData.role}`);

        // Dashboard events
        this.dashboardHandler.handleJoinDashboard(socket);

        // Chat room events
        this.chatRoomHandler.handleJoinChatRoom(socket);
        this.chatRoomHandler.handleChatMessage(socket);
        this.chatRoomHandler.handleChatMentions(socket);

        // Connection events
        this.handleDisconnection(socket);
      } else {
        console.log(`Connection error for socket ${socket.id}:`);
        socket.emit("toast-notification", {
          type: notificationeventtype.error,
          message:
            "Connection error: failed to validate user socket connection",
          severity: "",
          userid: "",
          userrole: "",
          relativepath: "",
          timestamp: new Date().toISOString(),
        });
        socket.emit(
          "connect_error",
          new Error(
            "Connection error: failed to validate user socket connection"
          )
        );
      }
    });
  }

  private handleDisconnection(socket: AuthenticatedSocket): void {
    socket.on("disconnecting", () => {
      console.log(
        `User disconnecting: ${socket.userData?.name} (${socket.userData?.email}) - Socket: ${socket.id}`
      );
    });

    socket.on("disconnect", () => {
      console.log(
        `User disconnected: ${socket.userData?.name} (${socket.userData?.email}) - Socket: ${socket.id}`
      );
    });
  }

  // Method to emit notification to specific user
  public emitToUser(userId: string, event: string, data: any): void {
    this.io.to(`${userId}`).emit(event, data);
    console.log(`Notification sent to user ID ${userId} - Event: ${event}`);
  }

  // Method to emit notification to all authenticated users
  public emitToAll(event: string, data: any): void {
    this.io.emit(event, data);
    console.log(`Broadcast notification sent - Event: ${event}`);
  }

  // Method to get connected users
  public getConnectedUsers(): Promise<{ [socketId: string]: any }> {
    return new Promise((resolve) => {
      this.io.fetchSockets().then((sockets) => {
        const users: { [userid: string]: any } = {};
        sockets.forEach((socket: any) => {
          if (socket.userData) {
            let rooms;
            if (
              users[socket.userData.id] &&
              users[socket.userData.id].rooms.length > 0
            ) {
              rooms = [
                ...new Set([
                  ...users[socket.userData.id].rooms,
                  ...Array.from(socket.rooms),
                ]),
              ];
            } else {
              rooms = Array.from(socket.rooms);
            }

            users[socket.userData.id] = {
              userId: socket.userData.iser,
              userData: socket.userData,
              rooms,
            };
          }
        });
        resolve(users);
      });
    });
  }

  private async startConsumer(): Promise<void> {
    const maxRetries = 10;
    const retryDelay = 5000; // 5 seconds

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await runConsumer(this.io);
        console.log("RabbitMQ Consumer is running...");
        return;
      } catch (error) {
        console.error(
          `Failed to connect to RabbitMQ (attempt ${attempt}/${maxRetries}):`,
          error
        );
        if (attempt < maxRetries) {
          console.log(`Retrying in ${retryDelay / 1000} seconds...`);
          await new Promise((resolve) => setTimeout(resolve, retryDelay));
        } else {
          console.error(
            "Max retries reached. RabbitMQ consumer will not be available."
          );
          // Don't throw - allow app to start without RabbitMQ
        }
      }
    }

    // runConsumer(this.io)
    //   .then(() => {
    //     console.log("RabbitMQ Consumer is running...");
    //   })
    //   .catch((error) => {
    //     console.error("Failed to run RabbitMQ consumer", error);
    //   });
  }

  public getIO(): Server {
    return this.io;
  }

  public handleConnectionError(): void {
    this.io.engine.on("connection_error", (err) => {
      console.log(`Connection abnormally closed: '${err.code}'/${err.message}`);
    });
  }

  public async shutdown(): Promise<void> {
    try {
      console.log("Shutting down Socket.IO server...");

      // Shutdown RabbitMQ consumer first
      await shutdownConsumer();

      // Close Socket.IO server
      await new Promise<void>((resolve) => {
        this.io.close(() => {
          console.log("Socket.IO server closed");
          resolve();
        });
      });

      console.log("Socket.IO server shutdown complete");
    } catch (error) {
      console.error("Error shutting down Socket.IO server:", error);
      throw error;
    }
  }
}
