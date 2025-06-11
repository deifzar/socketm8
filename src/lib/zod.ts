import { z } from "zod";
import { sendertype } from "./types";
export const MessageSchema = z.object({
  sendertype: z.enum([sendertype.system, sendertype.user]).optional(),
  senderid: z.string().uuid({ message: "Please enter a valid format." }),
  senderemail: z
    .string({ required_error: "Email is required" })
    .min(1, "Email is required")
    .email("Invalid email"),
  message: z.string({ required_error: "message cannot be empty" }),
  room: z.string({ required_error: "room cannot be empty" }),
});
