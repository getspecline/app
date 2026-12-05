import { createTransport } from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Sends the server's few emails: verification and password reset. */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Sends over SMTP, e.g. smtps://user:pass@smtp.example.com. */
export const smtpMailer = (url: string, from: string): Mailer => {
  // Bounded, so a server that does not answer fails the email instead of hanging it.
  const transport = createTransport({ url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }, { from });
  return {
    send: async (mail) => {
      await transport.sendMail(mail);
    },
  };
};

/** Without SMTP: writes each email to the log, so an admin can pass its link on. */
export const logMailer = (): Mailer => ({
  send: async ({ to, subject, text }) => {
    console.log(`email not sent (SMTP is not set up)\n  to: ${to}\n  subject: ${subject}\n${text.replace(/^/gm, "  | ")}`);
  },
});
