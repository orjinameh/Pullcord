import { PORT, HOST } from './config.js';
import { buildApp } from './app.js';

const app = buildApp();

async function main() {
  try {
    await app.listen({ port: PORT, host: HOST });
    console.log(`PullCord API listening on http://127.0.0.1:${PORT}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    process.exit(0);
  });
}

void main();
