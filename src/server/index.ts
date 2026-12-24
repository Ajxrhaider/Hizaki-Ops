/** Start the development-only workspace. Sessions are intentionally ephemeral. */
import { randomBytes } from 'node:crypto';
import { apiPort } from '../config/ports.js';
import { createApp } from './app.js';
import { openWorkspace } from './workspace.js';
import { mockMail } from './mail/mock.js';

if (process.env.NODE_ENV === 'production') throw new Error('The local workspace is not production-ready; see README.md.');
const mailSetting = process.env.HIZAKI_MOCK_MAIL ?? 'on';
if (mailSetting !== 'on' && mailSetting !== 'off') throw new Error('HIZAKI_MOCK_MAIL must be on or off.');
const port = apiPort(process.env.HIZAKI_API_PORT);
const db = openWorkspace(process.env.DATABASE_FILE || 'hizaki-ops.sqlite');
const server = createApp({ db, secret: randomBytes(48).toString('hex') }, { mockMail: mailSetting === 'on' ? mockMail : null }).listen(port, '127.0.0.1', () => console.log(`Local workspace API listening on 127.0.0.1:${port}`));
server.on('error', error => {
  if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') console.error(`Hizaki Ops API port ${port} is already in use. Stop this dev server and choose another with HIZAKI_API_PORT; do not stop other applications without checking.`);
  else console.error('Unable to start the Hizaki Ops API:', error.message);
  db.close();
  process.exitCode = 1;
});
