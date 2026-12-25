const path = require('node:path');
const dotenv = require('dotenv');
const { createApp } = require('./app');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const port = Number(process.env.PORT || 5000);
const host = process.env.HOST || '127.0.0.1';
const app = createApp();
const server = app.listen(port, host, () => {
  console.log(`E-PACK Node API listening at http://${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
