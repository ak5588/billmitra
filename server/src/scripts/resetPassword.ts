import mongoose from 'mongoose';
import { env } from '../config/env';
import { resetPasswordByEmail } from '../services/authService';
import { promptHidden, promptLine } from '../utils/interactivePrompt';
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_BYTES } from '../validators/authValidator';

async function main() {
  if (process.argv.slice(2).length > 0) {
    console.error(
      'Error: Do not pass passwords or emails as command-line arguments. Run this script interactively.'
    );
    console.log('Usage: npm run reset-password');
    console.log('To list existing accounts, run: npm run list-users');
    process.exit(1);
  }

  console.log('=== BillMitra Password Reset ===');
  console.log(
    `Password policy: ${MIN_PASSWORD_LENGTH} characters minimum, max ${MAX_PASSWORD_BYTES} UTF-8 bytes. Spaces/passphrases allowed.`
  );

  const email = await promptLine('Account email: ');
  const newPassword = await promptHidden('New password (hidden): ');
  const confirmPassword = await promptHidden('Confirm new password (hidden): ');

  if (newPassword !== confirmPassword) {
    console.error('Error: Passwords do not match.');
    process.exit(1);
  }

  await mongoose.connect(env.mongoUri);
  try {
    const updated = await resetPasswordByEmail(email, newPassword);
    console.log(
      `Success: Password reset for ${updated.email}. All previous sessions have been invalidated.`
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('Failed to reset password:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
