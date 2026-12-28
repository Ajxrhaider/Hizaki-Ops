/** Synthetic-only adapter boundary. Provider access never authorizes a user. */
export type MailboxId = 'inbox' | 'studio';
export type MailMessage = { id:string; sender:string; subject:string; receivedAt:string; bodyText:string };
export interface MailReader {
  listMessages(mailbox:MailboxId): Promise<readonly MailMessage[]>;
  getMessage(mailbox:MailboxId,id:string): Promise<MailMessage | undefined>;
}
/** Design-only: no sender, send authorization, or transport is implemented. */
export interface MailSender {
  send(input:{operationId:string; recipients:readonly string[]; subject:string; bodyText:string}): Promise<{status:'accepted'|'unknown'}>;
}
