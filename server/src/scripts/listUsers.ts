import mongoose from 'mongoose';
import { env } from '../config/env';
import { User } from '../models/User';

async function main() {
  await mongoose.connect(env.mongoUri);
  try {
    const users = await User.find({}, { email: 1, name: 1, createdAt: 1 }).sort({ createdAt: 1 });
    if (users.length === 0) {
      console.log('No users found in the database.');
      return;
    }
    console.log(`Found ${users.length} user(s):`);
    for (const user of users) {
      console.log(`- ${user.email}${user.name ? ` (${user.name})` : ''}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Failed to list users:', err);
  process.exit(1);
});
