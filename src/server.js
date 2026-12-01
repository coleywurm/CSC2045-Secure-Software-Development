import { createApp } from './app.js';
import { readDemoAuthConfig } from './auth/demo-config.js';
import { readDemoDraftFilename } from './storage/demo-database.js';

const host = process.env.HOST ?? '127.0.0.1';
const configuredPort = process.env.PORT ?? '3000';

// Port 0 lets a controlled local check request an OS-assigned temporary port.
if (!/^\d+$/.test(configuredPort) || Number(configuredPort) > 65535) {
  console.error('PORT must be an integer between 0 and 65535.');
  process.exit(1);
}

let app;
try {
  app = createApp({ demoAuth: readDemoAuthConfig(), draftDatabasePath: readDemoDraftFilename() });
} catch (error) {
  console.error(`Configuration rejected: ${error.message}`);
  process.exit(1);
}
const server = app.listen(Number(configuredPort), host, () => {
  const address = server.address();
  console.log(`Listening on http://${host}:${address.port}`);
});

server.on('close', () => app.locals.closeResources?.());

server.on('error', (error) => {
  app.locals.closeResources?.();
  console.error(`Server could not start: ${error.message}`);
  process.exit(1);
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close((error) => {
    process.exitCode = error ? 1 : 0;
  });
  setTimeout(() => {
    console.error('Shutdown timed out.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
