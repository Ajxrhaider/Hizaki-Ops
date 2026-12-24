/** Provider contracts are design-only: no real mail transport or credentials are implemented. */
export type MailMessage = { id:string; sender:string; subject:string; receivedAt:string; bodyText:string };
export interface MailReader {
  listMessages(): Promise<readonly MailMessage[]>;
  getMessage(id:string): Promise<MailMessage | undefined>;
}
/** A future SMTP adapter must model uncertain outcomes; this interface is not wired to a route. */
export interface MailSender {
  send(input:{operationId:string; recipients:readonly string[]; subject:string; bodyText:string}): Promise<{status:'accepted'|'unknown'}>;
}
