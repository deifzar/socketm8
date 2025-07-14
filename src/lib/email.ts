import nodemailer from "nodemailer";
import * as handlebars from "handlebars";
import { promises as fs } from "fs";

export async function sendEmail({
  to,
  name,
  subject,
  body,
}: {
  to: string;
  name: string;
  subject: string;
  body: string;
}) {
  const {
    SMTP_SERVER,
    SMTP_PORT,
    SMTP_USERNAME,
    SMTP_PASSWORD,
    SMTP_EMAILSENDER,
  } = process.env;

  const transport = nodemailer.createTransport({
    host: SMTP_SERVER,
    secure: false, // defaults to 587 if is secure is false or 465 if true
    requireTLS: true,
    auth: {
      user: SMTP_USERNAME,
      pass: SMTP_PASSWORD,
    },
  });

  try {
    const testResult = await transport.verify();
  } catch (error) {
    console.log(error);
    throw new Error("error during SMTP verification.");
  }

  try {
    const sendEmail = await transport.sendMail({
      from: SMTP_EMAILSENDER,
      // to: to,
      to: "info@deifzar.me",
      subject: subject,
      html: body,
    });
  } catch (error) {
    console.log(error);
    throw new Error("an error happened in our attempt to send the email");
  }
}

export async function compileNotificationEmailTemplate({
  username,
  link,
}: {
  username: string;
  link: string;
}) {
  const emailtemplate = await fs.readFile(
    process.cwd() + "/src/emailtemplates/chatmentionemailtemplate.html",
    "utf8"
  );
  const template = handlebars.compile(emailtemplate);
  const htmlbody = template({
    username: username,
    link: link,
  });
  return htmlbody;
}
