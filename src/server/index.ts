/** Start the development-only workspace. Sessions are intentionally ephemeral. */
import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { openWorkspace } from './workspace.js';
if (process.env.NODE_ENV === 'production') throw new Error('The local workspace is not production-ready; see README.md.');
const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
const db = openWorkspace(process.env.DATABASE_FILE || 'hizaki-ops.sqlite');
createApp({ db, secret: randomBytes(48).toString('hex') }).listen(port, '127.0.0.1', () => console.log(`Local workspace API listening on port ${port}`));
