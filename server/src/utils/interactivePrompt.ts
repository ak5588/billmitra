import readline from 'readline';

/**
 * Prompts for text input via terminal stdin without passing secrets in CLI args.
 */
export function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * Prompts for a password without echoing characters to the terminal when TTY is attached.
 */
export function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      // Non-TTY fallback (e.g. piped input in automation): read line without echoing prompt secrets.
      let data = '';
      const onData = (chunk: Buffer) => {
        data += chunk.toString('utf8');
        const newlineIndex = data.search(/\r?\n/);
        if (newlineIndex !== -1) {
          stdin.pause();
          stdin.removeListener('data', onData);
          resolve(data.slice(0, newlineIndex));
        }
      };
      stdout.write(question);
      stdin.resume();
      stdin.on('data', onData);
      stdin.once('error', reject);
      return;
    }

    stdout.write(question);
    let value = '';
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    const onData = (char: string) => {
      // Handle Ctrl+C
      if (char === '\u0003') {
        cleanup();
        stdout.write('\n');
        reject(new Error('Input cancelled.'));
        return;
      }

      // Handle Enter / Return
      if (char === '\r' || char === '\n') {
        cleanup();
        stdout.write('\n');
        resolve(value);
        return;
      }

      // Handle Backspace
      if (char === '\u007f' || char === '\b') {
        if (value.length > 0) {
          value = Array.from(value).slice(0, -1).join('');
        }
        return;
      }

      // Ignore other control sequences (e.g. arrow keys starting with ESC)
      if (char.startsWith('\u001b')) {
        return;
      }

      value += char;
    };

    stdin.on('data', onData);
  });
}
