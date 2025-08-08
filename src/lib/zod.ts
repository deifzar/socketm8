import { z } from "zod";
import { JSDOM } from "jsdom";
import DOMPurify from "dompurify";
import { roletypeenum, notificationeventtype } from "./types";

const window = new JSDOM("").window;
const purify = DOMPurify(window);

const literalSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
type Literal = z.infer<typeof literalSchema>;
type Json = Literal | { [key: string]: Json } | Json[];
const jsonSchema: z.ZodType<Json> = z.lazy(() =>
  z.union([literalSchema, z.array(jsonSchema), z.record(jsonSchema)])
);

export const UserSchema = z.object({
  userid: z.string().uuid({ message: "Please enter a valid format." }),
  userrole: z.enum([roletypeenum.admin, roletypeenum.user]),
});

const URIPATH = "^(/[a-z0-9_\\-\\.#]+)+$";
// const RELATIVEPATH = "^(?!https?:\/\/)[\w\/\-_.~]+$";

export const MessageSchema = z
  .object({
    sendersystem: z.boolean().optional(),
    senderid: z.string(),
    senderemail: z.string(),
    sendername: z.string(),
    senderrole: z.string(),
    senderimage: z.string(),
    sendercolour: z.number(),
    message: z.string(),
    relativepath: z.string(),
    room: z.string(),
  })
  .transform((v) => ({
    sendersystem: v.sendersystem,
    senderid: v.senderid,
    senderemail: v.senderemail,
    sendername: v.sendername,
    senderrole: v.senderrole,
    senderimage: v.senderimage,
    sendercolour: v.sendercolour,
    message: purify.sanitize(v.message),
    relativepath: v.relativepath,
    room: v.room,
  }))
  .pipe(
    z.object({
      sendersystem: z.boolean().optional(),
      senderid: z.string().uuid({ message: "Please enter a valid format." }),
      senderemail: z
        .string({ required_error: "Email is required" })
        .min(1, "Email is required")
        .email("Invalid email"),
      sendername: z
        .string({ required_error: "Name is required" })
        .min(1, "Name is required"),
      senderrole: z.enum([roletypeenum.admin, roletypeenum.user]),
      senderimage: z
        .union([
          z.string().url(),
          z
            .string()
            .regex(new RegExp(URIPATH, "i"), "Must be a valid relative path"),
          z.literal(""),
        ])
        .optional(),
      sendercolour: z
        .number({ required_error: "Colour is required" })
        .gte(1, { message: "Colour greater or equal 1." })
        .lte(10, { message: "Colour lower or equal 10." }),
      message: z.string({ required_error: "message cannot be empty" }),
      relativepath: z
        .string()
        .nonempty({ message: "relative path is required" })
        .regex(
          new RegExp(URIPATH, "i"),
          "Please verify relative path is required"
        ),
      room: z.string({ required_error: "room cannot be empty" }),
    })
  );

export const CreateNotificationSchema = z
  .object({
    userid: z.string(),
    userrole: z.string(),
    type: z.string(),
    message: z.string(),
    metadata: jsonSchema,
  })
  .transform((v) => ({
    userid: v.userid,
    userrole: v.userrole,
    type: v.type,
    message: purify.sanitize(v.message),
    metadata: v.metadata,
  }))
  .pipe(
    z.object({
      userid: z.string().uuid({ message: "userid is not the valid format" }),
      userrole: z.enum([roletypeenum.admin, roletypeenum.user]).optional(),
      type: z.enum([
        notificationeventtype.message,
        notificationeventtype.security,
        notificationeventtype.error,
        notificationeventtype.warning,
      ]),
      message: z.string().nonempty({ message: "Please enter a domain." }),
      metadata: jsonSchema,
    })
  );
