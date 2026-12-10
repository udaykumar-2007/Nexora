import { env, validateEnvOnStartup } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

const startServer = async () => {
  const { hasCriticalMissing } = validateEnvOnStartup();
  if (hasCriticalMissing) {
    process.exit(1);
  }

  try {
    await connectDB();
  } catch {
    console.error('[Startup] Cannot start Nexora AI server without a MongoDB connection.');
    process.exit(1);
  }

  const app = createApp();

  app.listen(env.port, () => {
    console.log(`[Nexora AI] Server running in ${env.nodeEnv} mode on ${env.serverUrl}`);
    console.log(`[Nexora AI] Active Groq Model: ${env.groqModel}`);
  });
};

startServer();
