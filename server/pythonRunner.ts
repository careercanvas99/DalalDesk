import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PYTHON_BASE_DIR = path.resolve(__dirname, 'python');
const TREND_SCRIPT_PATH = path.resolve(PYTHON_BASE_DIR, 'trend_engine.py');

if (!TREND_SCRIPT_PATH.startsWith(PYTHON_BASE_DIR + path.sep)) {
  throw new Error('Invalid Python script path configuration');
}

export async function runPythonTrendEngine<TResult>(payload: unknown): Promise<TResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [TREND_SCRIPT_PATH], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Python market trend engine timed out'));
    }, 8000);

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to start Python engine: ${err.message}`));
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const stdoutText = Buffer.concat(stdoutChunks).toString('utf8').trim();
      const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();

      if (code !== 0) {
        reject(new Error(stderrText || stdoutText || `Python engine exited with code ${code}`));
        return;
      }

      try {
        const parsed = JSON.parse(stdoutText) as TResult & { error?: string };
        if (parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error) {
          reject(new Error(parsed.error));
          return;
        }
        resolve(parsed);
      } catch (parseErr) {
        reject(
          new Error(
            `Invalid JSON from Python engine: ${
              parseErr instanceof Error ? parseErr.message : String(parseErr)
            }`
          )
        );
      }
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}
