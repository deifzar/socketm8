// Import required modules and packages
import express, { CookieOptions, Express, Request, Response } from "express";
import "dotenv/config";
import cors from "cors";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/mongo-adapter";
import InitMongoAdapter from "./lib/mongodb.config";
import { type chatmessage, type user, sendertype } from "./lib/types";
import { saveMessage } from "./lib/action";

// Define the port for the server to listen on
const PORT = process.env.PORT || 4000;
const CORS = process.env.CORS?.split(" ");

// Mongo DB
InitMongoAdapter()
  .then((collection) => {
    if (collection) {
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
          origin: CORS, // Allow connections from specific locations
          methods: ["GET", "POST"],
          // allowedHeaders: ["my-custom-header"],
          credentials: true,
        },
        adapter: createAdapter(collection),
      });

      // Handle incoming socket connections
      io.on("connection", (socket) => {
        // This event is triggered when a client connects to the server using Socket.io.
        // You can think of a socket as a connection between the client and server.
        //   console.log(`User connected: ${socket.id}`);
        //   Handle 'join-room'
        socket.on(
          "join-room",
          ({ room, input }: { room: string; input: chatmessage }) => {
            // When a client wants to join a specific room, this event is triggered.
            // The client is added to the room, and they can now send and receive messages within that room.
            // should we check if the user exists in the PG DB?
            if (
              input.room &&
              input.senderid &&
              input.senderemail != undefined
            ) {
              socket.join(room);

              console.log(
                `${socket.id} - User with ID: '${input.senderid}' and email '${input.senderemail}' joined room '${room}'`
              );
              socket
                .to(room)
                .emit("user_joined", `'${input.senderemail}' joined the chat`);
            }
          }
        );

        socket.on(
          "messageserver",
          ({ room, input }: { room: string; input: chatmessage }) => {
            saveMessage(input).then((state) => {
              if (state.success) {
                // send message to client
                socket.to(socket.id).emit("messageclient", input);
                socket.to(room).emit("messageclient", input);
                console.log(
                  `Message to room '${room}' from ${input.senderemail}: ${input.message}`
                );
              } else {
                console.log(state.message);
                console.log(state.errors);
              }
            });
          }
        );

        socket.on("disconnecting", () => {
          console.log(`User disconnecting ${socket.id}`);
          const rooms = socket.rooms;
          rooms.delete(socket.id);
          socket.emit("user_left", rooms);
        });

        socket.on("disconnect", () => {
          console.log(`User disconnected ${socket.id}`);
        });
      });

      io.engine.on("connection_error", (err) => {
        console.log(
          "connection abnormally closed:'" + err.code + "'/" + err.message
        );
        // console.log(err.req); // the request object
        // console.log(err.code); // the error code, for example 1
        // console.log(err.message); // the error message, for example "Session ID unknown"
        // console.log(err.context); // some additional error context
      });
    }
    console.log("Something wrong with MongoDB");
  })
  .catch((error) => {
    console.log(error);
    return null;
  });
