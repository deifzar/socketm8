export type user = {
  id: string;
  email: string;
};

export enum sendertype {
  system = "system",
  user = "user",
}

export type chatmessage = {
  room?: string;
  sendertype: sendertype;
  senderid?: string;
  senderemail?: string;
  message?: string;
};
