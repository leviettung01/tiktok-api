#!/usr/bin/env node
/**
 * KaloData (KaloPilot) API Client for Node.js (ES Module + CLI)
 * Zero external dependencies — requires Node.js 18+ (native fetch).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BASE_URL = 'https://www.kalodata.com/api/pilot/skill/ext/v1';
export const PILOT_DIR = path.join(os.homedir(), '.kalopilot');
export const DEFAULT_TOKEN_FILE = path.join(PILOT_DIR, 'token');
export const DEFAULT_TASK_FILE = path.join(PILOT_DIR, 'task_id');

export const TRIAL_PRIVILEGE_NOTE =
  '\n\n[Lưu ý giới hạn đặc quyền gói hiện tại: khi gọi bất kỳ công cụ nào (Product Rankings, Video Rankings, Shop Rankings...), chỉ truyền tối đa 1 danh mục (1 category_id duy nhất) và đặt số lượng trả về tối đa 10 dòng/sản phẩm/video (limit <= 10 / page_size <= 10) cho mỗi lần gọi công cụ.]';

export const TRIAL_RETRY_PROMPT =
  'Tiếp tục với các đặc quyền hiện tại của gói tài khoản: khi gọi bất kỳ công cụ nào (Product Rankings, Video Rankings, Shop Rankings, Creator Rankings...), BẮT BUỘC chỉ truyền tối đa 1 danh mục duy nhất (1 category_id) và đặt giới hạn kết quả mỗi lần gọi tối đa 10 mục (limit <= 10 / page_size <= 10). Nếu đã lấy đủ dữ liệu sản phẩm ở các bước trước thì không gọi vượt quota video nữa mà hãy tổng hợp và xuất ngay báo cáo kết quả cuối cùng theo đúng yêu cầu ban đầu.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function loadToken(customToken) {
  const tok = (customToken || process.env.KALODATA_TOKEN || '').trim();
  if (tok) return tok;
  if (!fs.existsSync(DEFAULT_TOKEN_FILE)) {
    throw new Error(
      `KaloData token not found at ${DEFAULT_TOKEN_FILE}. Set KALODATA_TOKEN or save token via saveToken().`
    );
  }
  const fileTok = fs.readFileSync(DEFAULT_TOKEN_FILE, 'utf8').trim();
  if (!fileTok) {
    throw new Error(`KaloData token file at ${DEFAULT_TOKEN_FILE} is empty.`);
  }
  return fileTok;
}

export function saveToken(newToken) {
  const clean = String(newToken || '').trim();
  if (!clean) throw new Error('Token cannot be empty.');
  fs.mkdirSync(PILOT_DIR, { recursive: true });
  fs.writeFileSync(DEFAULT_TOKEN_FILE, clean, { encoding: 'utf8', mode: 0o600 });
  return DEFAULT_TOKEN_FILE;
}

export function loadLastTaskId() {
  if (!fs.existsSync(DEFAULT_TASK_FILE)) return null;
  const id = fs.readFileSync(DEFAULT_TASK_FILE, 'utf8').trim();
  return id || null;
}

export function saveLastTaskId(taskId) {
  if (!taskId) return;
  fs.mkdirSync(PILOT_DIR, { recursive: true });
  fs.writeFileSync(DEFAULT_TASK_FILE, String(taskId).trim(), 'utf8');
}

export function formatResultMarkdown(result) {
  if (!result) return '';
  if (result.status === 'error') {
    const code = result.error?.code ? `[${result.error.code}] ` : '';
    const msg = result.error?.message || result.message || 'Unknown error';
    return `ERROR: ${code}${msg}`;
  }
  if (result.status !== 'completed') {
    return `Status: ${result.status} (task_id: ${result.taskId})`;
  }
  const parts = [];
  if (result.text) parts.push(result.text.trim());
  if (result.report) parts.push(result.report.trim());
  if (result.reportUrl) {
    parts.push(`Xem báo cáo đầy đủ: ${result.reportUrl}`);
  }
  const meta = [`task_id: ${result.taskId}`];
  if (result.creditsConsumed !== undefined && result.creditsConsumed !== null) {
    meta.push(`credits_consumed: ${result.creditsConsumed}`);
  }
  parts.push(`\n---\n*(${meta.join(' | ')})*`);
  return parts.join('\n\n');
}

export class KaloDataClient {
  constructor({ token, baseUrl = DEFAULT_BASE_URL, timeoutMs = 30000 } = {}) {
    this.token = token || null;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
  }

  getToken() {
    return loadToken(this.token);
  }

  async submitQuery(query, { taskId = null, trialMode = false } = {}) {
    if (!query || !String(query).trim()) {
      throw new Error('Query must be a non-empty string.');
    }
    const token = this.getToken();
    let finalQuery = String(query).trim();
    if (trialMode && !finalQuery.includes('limit <= 10')) {
      finalQuery += TRIAL_PRIVILEGE_NOTE;
    }

    const payload = taskId
      ? { query: finalQuery, task_id: String(taskId).trim() }
      : { query: finalQuery };

    const resp = await fetch(`${this.baseUrl}/chat/async/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const body = await resp.json();
    const newTaskId = body?.data?.task_id || null;
    if (!body?.success || !newTaskId) {
      const errMsg = body?.message || JSON.stringify(body);
      throw new Error(`KaloData submit rejected: ${errMsg}`);
    }

    saveLastTaskId(newTaskId);
    return {
      taskId: newTaskId,
      status: body.data.status || 'submitted',
      raw: body,
    };
  }

  async getResult(taskId = null) {
    const resolvedTaskId = (taskId || loadLastTaskId() || '').trim();
    if (!resolvedTaskId) {
      throw new Error('No taskId provided and no saved task_id found.');
    }
    const token = this.getToken();
    const url = new URL(`${this.baseUrl}/chat/async/result`);
    url.searchParams.set('task_id', resolvedTaskId);

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    const body = await resp.json();
    if (!body?.success && !body?.data) {
      throw new Error(`KaloData result check failed: ${body?.message || JSON.stringify(body)}`);
    }

    const d = body.data || {};
    return {
      taskId: d.task_id || resolvedTaskId,
      status: d.status || 'unknown',
      messageId: d.message_id ?? null,
      text: d.text ?? null,
      report: d.report ?? null,
      reportUrl: d.report_url ?? null,
      creditsConsumed: d.credits_consumed ?? null,
      tokenUsage: d.token_usage ?? null,
      error: d.error ?? null,
      raw: body,
    };
  }

  async waitForResult(
    taskId,
    { initialDelayMs = 10000, pollIntervalMs = 10000, maxWaitMs = 180000, onProgress = null } = {}
  ) {
    const start = Date.now();
    if (initialDelayMs > 0) {
      await sleep(Math.min(initialDelayMs, maxWaitMs));
    }

    while (true) {
      const res = await this.getResult(taskId);
      if (onProgress) onProgress(res);

      if (res.status !== 'running' && res.status !== 'submitted') {
        return res;
      }

      if (Date.now() - start >= maxWaitMs) {
        return res; // still running; caller can poll again with res.taskId
      }

      await sleep(pollIntervalMs);
    }
  }

  async ask(
    query,
    {
      taskId = null,
      trialMode = false,
      autoFallbackTrial = true,
      initialDelayMs = 12000,
      pollIntervalMs = 10000,
      maxWaitMs = 240000,
      onProgress = null,
    } = {}
  ) {
    const deadline = Date.now() + maxWaitMs;
    const sub = await this.submitQuery(query, { taskId, trialMode });
    let activeTaskId = sub.taskId;
    let fallbackAttempts = 0;

    while (true) {
      const remaining = Math.max(5000, deadline - Date.now());
      const res = await this.waitForResult(activeTaskId, {
        initialDelayMs,
        pollIntervalMs,
        maxWaitMs: remaining,
        onProgress,
      });

      if (
        res.status === 'error' &&
        res.error?.code === 'MEMBERSHIP_REQUIRED' &&
        autoFallbackTrial &&
        fallbackAttempts < 2 &&
        Date.now() + 15000 < deadline
      ) {
        fallbackAttempts += 1;
        const retrySub = await this.submitQuery(TRIAL_RETRY_PROMPT, {
          taskId: activeTaskId,
          trialMode: false,
        });
        activeTaskId = retrySub.taskId;
        continue;
      }

      return {
        ...res,
        markdown: formatResultMarkdown(res),
      };
    }
  }
}

// CLI entrypoint
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const [, , cmd, arg1, arg2] = process.argv;
  const client = new KaloDataClient();

  (async () => {
    if (cmd === 'submit') {
      const out = await client.submitQuery(arg1, { taskId: arg2 || null });
      console.log(JSON.stringify(out, null, 2));
    } else if (cmd === 'result') {
      const out = await client.getResult(arg1 || null);
      console.log(JSON.stringify(out, null, 2));
    } else if (cmd === 'ask') {
      const out = await client.ask(arg1, {
        taskId: arg2 || null,
        trialMode: process.env.KALODATA_TRIAL === '1',
      });
      console.log(out.markdown);
    } else if (cmd === 'status') {
      const tok = loadToken();
      console.log(
        JSON.stringify({
          configured: true,
          tokenPreview: `${tok.slice(0, 6)}...${tok.slice(-6)}`,
          tokenLength: tok.length,
          lastTaskId: loadLastTaskId(),
        })
      );
    } else {
      console.error(
        'Usage:\n' +
          '  node kalodata_client.mjs ask "<question>" [task_id]\n' +
          '  node kalodata_client.mjs submit "<question>" [task_id]\n' +
          '  node kalodata_client.mjs result [task_id]\n' +
          '  node kalodata_client.mjs status'
      );
      process.exit(1);
    }
  })().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
