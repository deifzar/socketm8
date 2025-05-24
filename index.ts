// Import required modules and packages
import express, { Express, Request, Response } from "express";
import cors from "cors";
import { Server } from "socket.io";
import "dotenv/config";

// Define the port for the server to listen on
const PORT = process.env.PORT || 4000;

// Create an Express application
const app: Express = express();

// Configure middleware
app.use(express.json()); // Parse JSON requests
app.use(cors()); // Enable Cross-Origin Resource Sharing (CORS)

// Define a simple route to test if the server is running
app.get("/", (req: Request, res: Response) => {
  res.send("Welcome to SocketioM8");
});

// Start the Express server and listen on the specified port
const server = app.listen(PORT, () => {
  console.log(`SocketioM8 server started at ${PORT}`);
});

// Create a Socket.io server instance and configure it
const io = new Server(server, {
  pingTimeout: 60000, // Set a ping timeout for socket connections
  cors: {
    origin: "*", // Allow connections from any origin (for demonstration purposes)
  },
});

// Handle incoming socket connections
io.on("connection", (socket) => {
  // This event is triggered when a client connects to the server using Socket.io.
  // You can think of a socket as a connection between the client and server.
  //   console.log(`User connected: ${socket.id}`);
  //   Handle 'join-room'
  socket.on("join-room", ({ room, username }) => {
    // When a client wants to join a specific room, this event is triggered.
    // The client is added to the room, and they can now send and receive messages within that room.
    socket.join(room);
    console.log(`User ${username} joined room ${room}`);
    socket.to(room).emit("user_joined", `${username} joined room`);
  });

  socket.on("message", ({ room, message, sender }) => {
    console.log(`Message to room '${room}' from ${sender}: ${message}`);
    socket.to(room).emit("message", { sender, message });
  });

  // Handle 'send-message' event, broadcasting messages to the room
  socket.on("send-message", ({ message, username }, room) => {
    // When a client sends a message, this event is triggered.
    // The message and username are received from the client.

    // socket.to(room) sends the message to all clients in the specified room except the sender.
    socket.to(room).emit("receive-message", { message, username });
  });

  socket.on("disconnect", () => {
    console.log(`User disconnected ${socket.id}`);
  });
});
