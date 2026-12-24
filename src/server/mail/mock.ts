/** Fixed synthetic data: this provider never opens a socket or reads a mailbox. */
import type { MailMessage, MailReader, MailboxId } from './provider.js';
const messages: Record<MailboxId,readonly MailMessage[]> = {
 inbox: [
  {id:'mock-repair',sender:'Alex Example',subject:'Example: laptop diagnostics',receivedAt:'2026-01-15',bodyText:'Hello Hizaki Labs,\n\nCould you assess a sample laptop that will not start?\n\nThis is a simulated message.'},
  {id:'mock-web',sender:'Sam Example',subject:'Example: website project',receivedAt:'2026-01-14',bodyText:'Hello,\n\nThis synthetic example asks about a website project.\n\nMarkup is displayed as text: <img src="https://example.invalid/tracker" onerror="alert(1)">'},
 ],
 studio: [{id:'mock-studio',sender:'Taylor Example',subject:'Example: creative brief',receivedAt:'2026-01-16',bodyText:'A fictional studio request. No mailbox is connected.'}],
};
export const mockMail: MailReader = {
 async listMessages(mailbox){return messages[mailbox].map(message=>({...message}));},
 async getMessage(mailbox,id){const message=messages[mailbox].find(item=>item.id===id);return message?{...message}:undefined;},
};
