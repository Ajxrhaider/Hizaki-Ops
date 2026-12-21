/** Starts the local stateless estimation API. */
import { createApp } from './app.js';
const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
createApp().listen(port, '0.0.0.0', () => console.log(`Estimator API listening on port ${port}`));
