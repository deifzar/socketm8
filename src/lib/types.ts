import { Socket } from "socket.io";
// Extend Socket interface to include user data
export interface AuthenticatedSocket extends Socket {
  useremail?: string;
  userData?: {
    id: string;
    name: string;
    email: string;
    colour: number;
    role: "user" | "admin";
    image?: string | null;
  };
}

export type user = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "user" | "admin";
};

export enum roletypeenum {
  admin = "admin", // high privilege
  user = "user", // low privilege
}

export enum notificationchanneltype {
  app = "app",
  email = "email",
  sms = "sms",
}

export enum notificationeventtype {
  message = "message",
  security = "security",
  error = "system_error",
  warning = "system_warning",
}

export type chatmessage = {
  room?: string;
  sendersystem?: boolean;
  senderid: string;
  sendername: string;
  senderemail: string;
  senderrole: "user" | "admin";
  senderimage?: string;
  sendercolour: number;
  relativepath: string;
  message: string;
  timestamp?: Date;
};

export type chatmessage_mention_metadata = {
  senderid: string;
  sendername: string;
  senderemail: string;
  senderimage?: string;
  room: string;
  channeltype: notificationchanneltype;
  eventtype: notificationeventtype;
  relativepath: string;
  severity: string;
};

export type chatmessage_mention = {
  userIds: string[];
  metadata: chatmessage_mention_metadata;
};

export type notification = {
  id?: string;
  userid?: string | null;
  userrole?: "user" | "admin" | null;
  type: "message" | "security" | "system_error" | "system_warning";
  message: string;
  metadata?: any;
  read?: boolean;
  created_at?: Date;
};

export type notification_toast = {
  type: "message" | "security" | "system_error" | "system_warning";
  message: string;
  severity: string;
  userid?: string | null;
  userrole?: "user" | "admin" | null;
  relativepath?: string;
  timestamp?: Date;
};
export interface TopicMQMessage {
  channel: string;
  payload: any;
  timestamp: Date;
  source: string;
}
