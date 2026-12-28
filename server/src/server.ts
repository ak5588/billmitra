import { createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';

async function startServer() {
  try {
    await connectDB(env.mongoUri);
    const app = createApp();
    app.listen(env.port, () => {
      console.log(`Server running on http://localhost:${env.port}`);
      console.log(`Allowed CORS origins: ${env.allowedOrigins.join(', ')}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

void startServer();
