import mongoose from 'mongoose';
import { env } from '../config/env';
import { createSuperAdminAccount } from '../services/authService';
import { promptHidden, promptLine } from '../utils/interactivePrompt';
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_BYTES } from '../validators/authValidator';

async function main() {
  if (process.argv.slice(2).length > 0) {
    console.error(
      'Error: Do not pass credentials as command-line arguments. Run this script interactively.'
    );
    process.exit(1);
  }

  console.log('=== BillMitra V2 Super Admin Bootstrap ===');
  console.log(
    `Password policy: ${MIN_PASSWORD_LENGTH} characters minimum, max ${MAX_PASSWORD_BYTES} UTF-8 bytes. Spaces/passphrases allowed.`
  );

  const name = await promptLine('Full name: ');
  const email = await promptLine('Email address: ');
  const password = await promptHidden('Password (hidden): ');
  const confirmPassword = await promptHidden('Confirm password (hidden): ');

  if (password !== confirmPassword) {
    console.error('Error: Passwords do not match.');
    process.exit(1);
  }

  await mongoose.connect(env.mongoUri);
  try {
    const admin = await createSuperAdminAccount({ name, email, password });
    console.log(`Success: Super Admin created for ${admin.email} (role: ${admin.role}).`);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Bootstrap failed:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
