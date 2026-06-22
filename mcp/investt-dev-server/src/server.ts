/**
 * Локальный MCP-сервер: typecheck, vitest, снимок logcat (adb).
 * Корень приложения — два уровня выше от src/ (каталог investt / project_2).
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');

function formatCmdError(prefix: string, stdout: string, stderr: string, code: number): string {
  const parts = [prefix, `exit ${code}`];
  if (stderr.trim()) parts.push('--- stderr ---\n' + stderr.trimEnd());
  if (stdout.trim()) parts.push('--- stdout ---\n' + stdout.trimEnd());
  return parts.join('\n');
}

async function npmRun(script: string): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync('npm', ['run', script], {
      cwd: PROJECT_ROOT,
      maxBuffer: 20 * 1024 * 1024,
      env: { ...process.env, CI: '1' },
    });
    const out = stdout.toString();
    const err = stderr.toString();
    if (err.trim()) {
      return (out.trim() ? out + '\n\n' : '') + err.trimEnd();
    }
    return out.trimEnd() || '(no output)';
  } catch (e: unknown) {
    const err = e as { stdout?: Buffer; stderr?: Buffer; code?: number };
    const stdout = err.stdout?.toString() ?? '';
    const stderr = err.stderr?.toString() ?? '';
    const code = typeof err.code === 'number' ? err.code : 1;
    throw new Error(formatCmdError(`npm run ${script} failed`, stdout, stderr, code));
  }
}

async function adbLogcatDump(tailLines: number): Promise<string> {
  const { stdout, stderr } = await execFileAsync('adb', ['logcat', '-d', '-t', String(tailLines)], {
    maxBuffer: 20 * 1024 * 1024,
    env: process.env,
  });
  const err = stderr.toString();
  const out = stdout.toString();
  if (err.trim() && !out.trim()) {
    return err.trimEnd();
  }
  return out.trimEnd() || '(empty logcat)';
}

function filterLogForApp(raw: string): string {
  const lines = raw.split('\n');
  const pattern = /investt|ReactNative|ReactNativeJS|AndroidRuntime|FATAL|libc|DEBUG/i;
  const kept = lines.filter((line) => pattern.test(line));
  const limited = kept.slice(-400);
  if (limited.length === 0) {
    return 'Нет строк по фильтру (investt|ReactNative|AndroidRuntime|FATAL|…). Показан хвост сырого лога:\n\n' + lines.slice(-80).join('\n');
  }
  return limited.join('\n');
}

const server = new McpServer(
  {
    name: 'investt-dev',
    version: '1.0.0',
  },
  {
    instructions:
      'Инструменты для репозитория investt (Expo/React Native). Вызывай typecheck перед рефакторингом; test — для unit-тестов; android_logcat_* только при подключённом adb и нужде в логе устройства.',
  },
);

server.registerTool(
  'investt_typecheck',
  {
    description: 'Запускает `npm run typecheck` (tsc --noEmit) в корне приложения.',
    inputSchema: z.object({}),
  },
  async () => {
    try {
      const text = await npmRun('typecheck');
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: 'text', text: msg }], isError: true };
    }
  },
);

server.registerTool(
  'investt_test',
  {
    description: 'Запускает `npm run test` (vitest run) в корне приложения.',
    inputSchema: z.object({}),
  },
  async () => {
    try {
      const text = await npmRun('test');
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { content: [{ type: 'text', text: msg }], isError: true };
    }
  },
);

server.registerTool(
  'investt_android_logcat_tail',
  {
    description:
      'Снимок `adb logcat -d` (последние N строк). Нужен adb и устройство. Не фильтрует шум — для полного дампа.',
    inputSchema: z.object({
      tailLines: z.number().int().min(50).max(5000).optional().default(500),
    }),
  },
  async ({ tailLines }) => {
    try {
      const text = await adbLogcatDump(tailLines);
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        content: [{ type: 'text', text: `adb недоступен или ошибка: ${msg}` }],
        isError: true,
      };
    }
  },
);

server.registerTool(
  'investt_android_logcat_filtered',
  {
    description:
      'То же, что logcat -d -t N, затем фильтр по investt / React Native / AndroidRuntime / FATAL. Удобнее для поиска крашей, чем сырой logcat.',
    inputSchema: z.object({
      tailLines: z.number().int().min(200).max(8000).optional().default(2000),
    }),
  },
  async ({ tailLines }) => {
    try {
      const raw = await adbLogcatDump(tailLines);
      const text = filterLogForApp(raw);
      return { content: [{ type: 'text', text }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return {
        content: [{ type: 'text', text: `adb недоступен или ошибка: ${msg}` }],
        isError: true,
      };
    }
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
