#!/usr/bin/env node
/**
 * KaloData (KaloPilot) Model Context Protocol (MCP) Server — Stdio Transport
 * Compatible with Antigravity, Claude Code, OpenAI Codex, Cursor, etc.
 * Zero external dependencies — powered by Node.js 18+ built-in fetch.
 */

import {
  KaloDataClient,
  DEFAULT_TOKEN_FILE,
  formatResultMarkdown,
  loadLastTaskId,
  loadToken,
  saveToken,
} from './kalodata_client.mjs';

const SERVER_INFO = {
  name: 'kalodata',
  version: '1.0.0',
};

const TOOLS = [
  {
    name: 'kalodata_ask',
    description:
      'Query TikTok Shop / e-commerce analytics data (products, shops, creators, videos, livestreams, categories across VN, US, UK, ID, TH, MY, PH, SG, etc.) via KaloData KaloPilot AI and wait for the completed analysis report. Automatically handles Trial-plan limits (1 category, <=10 rows per tool call) if needed.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Natural-language question (Vietnamese, English, Chinese, etc.) for KaloPilot, e.g. "Trong ngành Sức khỏe > Thực phẩm bổ sung tại Việt Nam 7 ngày qua, tìm sản phẩm có tỷ lệ đơn/video > 3".',
        },
        task_id: {
          type: 'string',
          description:
            'Optional task_id from a previous KaloData query to continue multi-turn conversation with context.',
        },
        trial_mode: {
          type: 'boolean',
          description:
            'Set true (default: true) to upfront include Trial-plan safe limits (1 category_id, limit <= 10 items per tool call) so Trial accounts succeed on the first attempt without MEMBERSHIP_REQUIRED errors. Set false for paid Standard/Pro accounts.',
          default: true,
        },
        max_wait_seconds: {
          type: 'number',
          description:
            'Maximum seconds to wait for completion before returning current status and task_id (default: 180). If status is still "running", call kalodata_get_result with the returned task_id.',
          default: 180,
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'kalodata_submit',
    description:
      'Submit an async TikTok Shop analytics query to KaloData (KaloPilot) and immediately return task_id without waiting. Follow up with kalodata_get_result to fetch the completed report.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Natural-language TikTok Shop data query for KaloPilot.',
        },
        task_id: {
          type: 'string',
          description: 'Optional previous task_id for multi-turn follow-up.',
        },
        trial_mode: {
          type: 'boolean',
          description:
            'Include Trial-plan safe constraints (max 1 category, <= 10 items per call). Default: true.',
          default: true,
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'kalodata_get_result',
    description:
      'Check or wait for the result of a previously submitted KaloData query using task_id (or omit task_id to check the most recent query).',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: {
          type: 'string',
          description: 'Task ID returned by kalodata_submit or kalodata_ask. Omit to use last saved task_id.',
        },
        wait_until_done: {
          type: 'boolean',
          description: 'If true (default: true), polls every 10s until completed or max_wait_seconds.',
          default: true,
        },
        max_wait_seconds: {
          type: 'number',
          description: 'Max seconds to wait when wait_until_done is true (default: 120).',
          default: 120,
        },
      },
    },
  },
  {
    name: 'kalodata_token_status',
    description:
      'Check whether the KaloData API token (~/.kalopilot/token) is configured and view the last saved task_id, or update the saved token.',
    inputSchema: {
      type: 'object',
      properties: {
        new_token: {
          type: 'string',
          description: 'Optional new KaloData account token to save into ~/.kalopilot/token.',
        },
      },
    },
  },
];

const client = new KaloDataClient();

async function handleToolCall(name, args = {}) {
  if (name === 'kalodata_token_status') {
    if (args.new_token && String(args.new_token).trim()) {
      const savedPath = saveToken(String(args.new_token).trim());
      const tok = loadToken();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                updated: true,
                tokenFile: savedPath,
                tokenPreview: `${tok.slice(0, 6)}...${tok.slice(-6)}`,
                tokenLength: tok.length,
                lastTaskId: loadLastTaskId(),
              },
              null,
              2
            ),
          },
        ],
      };
    }

    try {
      const tok = loadToken();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                configured: true,
                tokenFile: DEFAULT_TOKEN_FILE,
                tokenPreview: `${tok.slice(0, 6)}...${tok.slice(-6)}`,
                tokenLength: tok.length,
                lastTaskId: loadLastTaskId(),
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err) {
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                configured: false,
                tokenFile: DEFAULT_TOKEN_FILE,
                error: err.message,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  }

  if (name === 'kalodata_submit') {
    const trialMode = args.trial_mode !== undefined ? Boolean(args.trial_mode) : true;
    const sub = await client.submitQuery(args.query, {
      taskId: args.task_id || null,
      trialMode,
    });
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              task_id: sub.taskId,
              status: sub.status,
              next_step: 'Call kalodata_get_result with this task_id to retrieve the analysis.',
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'kalodata_get_result') {
    const waitUntilDone = args.wait_until_done !== undefined ? Boolean(args.wait_until_done) : true;
    const maxWaitMs = Math.max(5, Number(args.max_wait_seconds || 120)) * 1000;
    const res = waitUntilDone
      ? await client.waitForResult(args.task_id || null, {
          initialDelayMs: 0,
          pollIntervalMs: 10000,
          maxWaitMs,
        })
      : await client.getResult(args.task_id || null);

    return {
      content: [
        {
          type: 'text',
          text: formatResultMarkdown(res),
        },
      ],
      isError: res.status === 'error',
    };
  }

  if (name === 'kalodata_ask') {
    const trialMode = args.trial_mode !== undefined ? Boolean(args.trial_mode) : true;
    const maxWaitMs = Math.max(15, Number(args.max_wait_seconds || 180)) * 1000;
    const res = await client.ask(args.query, {
      taskId: args.task_id || null,
      trialMode,
      autoFallbackTrial: true,
      initialDelayMs: 12000,
      pollIntervalMs: 10000,
      maxWaitMs,
    });

    if (res.status === 'running' || res.status === 'submitted') {
      return {
        content: [
          {
            type: 'text',
            text:
              `Query is still running on KaloData server.\n` +
              `- task_id: ${res.taskId}\n` +
              `- Action: Call kalodata_get_result(task_id="${res.taskId}", wait_until_done=true) to finish polling.`,
          },
        ],
      };
    }

    return {
      content: [
        {
          type: 'text',
          text: res.markdown,
        },
      ],
      isError: res.status === 'error',
    };
  }

  throw new Error(`Unknown tool: ${name}`);
}

// --- JSON-RPC 2.0 Stdio Transport (supports both NDJSON and Content-Length framing) ---
let useContentLength = false;

function sendMessage(msg) {
  const json = JSON.stringify(msg);
  if (useContentLength) {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleRpcMessage(msg) {
  if (!msg || typeof msg !== 'object') return;

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    if (method === 'initialize') {
      const clientVersion = params?.protocolVersion;
      const negotiatedVersion =
        typeof clientVersion === 'string' && clientVersion.length > 0
          ? clientVersion
          : '2024-11-05';
      sendMessage({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: negotiatedVersion,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (isNotification) {
      // e.g. notifications/initialized, notifications/cancelled
      return;
    }

    if (method === 'ping') {
      sendMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'resources/list') {
      sendMessage({ jsonrpc: '2.0', id, result: { resources: [] } });
      return;
    }

    if (method === 'prompts/list') {
      sendMessage({ jsonrpc: '2.0', id, result: { prompts: [] } });
      return;
    }

    if (method === 'tools/call') {
      try {
        const result = await handleToolCall(params?.name, params?.arguments || {});
        sendMessage({ jsonrpc: '2.0', id, result });
      } catch (toolErr) {
        sendMessage({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `ERROR: ${toolErr.message}` }],
            isError: true,
          },
        });
      }
      return;
    }

    sendMessage({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    if (!isNotification) {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: err.message || 'Internal error' },
      });
    }
  }
}

let rawBuffer = Buffer.alloc(0);

function processStdinBuffer() {
  while (rawBuffer.length > 0) {
    // Strip leading whitespace/CR/LF when not mid-frame
    const preview = rawBuffer.subarray(0, Math.min(rawBuffer.length, 32)).toString('utf8');
    if (/^content-length:/i.test(preview.trimStart())) {
      useContentLength = true;
      const headerEnd = rawBuffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return; // wait for full header
      const headerStr = rawBuffer.subarray(0, headerEnd).toString('utf8');
      const match = headerStr.match(/content-length:\s*(\d+)/i);
      if (!match) {
        rawBuffer = rawBuffer.subarray(headerEnd + 4);
        continue;
      }
      const len = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      if (rawBuffer.length < bodyStart + len) return; // wait for full body
      const jsonStr = rawBuffer.subarray(bodyStart, bodyStart + len).toString('utf8');
      rawBuffer = rawBuffer.subarray(bodyStart + len);
      try {
        handleRpcMessage(JSON.parse(jsonStr));
      } catch (e) {
        process.stderr.write(`Failed to parse Content-Length JSON: ${e.message}\n`);
      }
    } else {
      const nlIndex = rawBuffer.indexOf(0x0a); // '\n'
      if (nlIndex === -1) return; // wait for newline
      const line = rawBuffer.subarray(0, nlIndex).toString('utf8').trim();
      rawBuffer = rawBuffer.subarray(nlIndex + 1);
      if (!line) continue;
      try {
        handleRpcMessage(JSON.parse(line));
      } catch (e) {
        process.stderr.write(`Failed to parse NDJSON line: ${e.message}\n`);
      }
    }
  }
}

process.stdin.on('data', (chunk) => {
  rawBuffer = Buffer.concat([rawBuffer, chunk]);
  processStdinBuffer();
});

process.stdin.on('end', () => {
  process.exitCode = 0;
});
