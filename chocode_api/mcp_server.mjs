#!/usr/bin/env node
/**
 * ChoCode TikTok App API — Model Context Protocol (MCP) Server (Stdio Transport)
 * Exposes all 145 TikTok Mobile App endpoints (https://tiktok-app.chocode.com.vn)
 * Compatible with Antigravity, Claude Code, OpenAI Codex, Cursor, etc.
 */

import {
  ChoCodeTikTokClient,
  DEFAULT_KEY_FILE,
  extractNoWatermarkUrl,
  extractShopAnchors,
  loadApiKey,
  loadOpenApiSpec,
  normalizeEndpointPath,
  saveApiKey,
} from './chocode_client.mjs';

const SERVER_INFO = {
  name: 'chocode',
  version: '1.0.0',
};

const TOOLS = [
  {
    name: 'chocode_creator',
    description:
      'Fetch TikTok Creator profile, latest videos (with attached TikTok Shop product anchors & no-watermark URLs), or TikTok Shop Affiliate GMV/showcase profile by @username via ChoCode TikTok App API.',
    inputSchema: {
      type: 'object',
      properties: {
        username: {
          type: 'string',
          description: 'TikTok @username (with or without @), e.g. "daumegym31".',
        },
        mode: {
          type: 'string',
          enum: ['profile', 'videos', 'affiliate'],
          description:
            '"profile" = follower/heart stats & recent videos; "videos" = latest videos with limit/since; "affiliate" = TikTok Shop Affiliate GMV, units sold, commission & showcase.',
          default: 'profile',
        },
        limit: {
          type: 'number',
          description: 'For mode="videos": number of videos to fetch (1..50, default 20).',
          default: 20,
        },
        since: {
          type: 'number',
          description: 'Optional unix timestamp filter for mode="videos".',
        },
      },
      required: ['username'],
    },
  },
  {
    name: 'chocode_video',
    description:
      'Inspect TikTok video details, batch video details (up to 20 aweme_ids), comments, or extract/download no-watermark MP4 video file to local disk.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['play_url', 'detail', 'batch', 'comments', 'download'],
          description:
            '"play_url" = get no-watermark link; "detail" = full aweme & shop anchors; "batch" = multiple aweme_ids; "comments" = video comments; "download" = save no-watermark .mp4 to disk.',
          default: 'play_url',
        },
        aweme_id: {
          type: 'string',
          description: 'Single TikTok video ID (aweme_id), or comma-separated IDs when action="batch".',
        },
        save_mp4_to: {
          type: 'string',
          description: 'Required when action="download": local file path to save the .mp4 without watermark.',
        },
        count: {
          type: 'number',
          description: 'For action="comments": number of comments to return (default 20).',
          default: 20,
        },
        cursor: {
          type: 'number',
          description: 'For action="comments": pagination cursor (default 0).',
          default: 0,
        },
      },
      required: ['aweme_id'],
    },
  },
  {
    name: 'chocode_shop_product',
    description:
      'Query real-time TikTok Shop product PDP details, SKU list, customer reviews, affiliate commission rate/chain_key, share links, or creator affiliate videos promoting a product_id.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['detail', 'skus', 'reviews', 'affiliate_info', 'affiliate_videos', 'share_link'],
          description: 'Which TikTok Shop product dataset to retrieve.',
          default: 'affiliate_info',
        },
        product_id: {
          type: 'string',
          description: 'TikTok Shop product_id (e.g. "1732173344297682359").',
        },
        seller_id: {
          type: 'string',
          description: 'Optional seller_id (shop ID) when known.',
        },
        aweme_id: {
          type: 'string',
          description: 'Optional sample aweme_id that attaches this product.',
        },
        keyword: {
          type: 'string',
          description: 'Optional product title keyword for action="affiliate_videos".',
        },
        count: {
          type: 'number',
          description: 'Max items/reviews to return (default 20).',
          default: 20,
        },
      },
      required: ['product_id'],
    },
  },
  {
    name: 'chocode_search',
    description:
      'Search TikTok Shop products, affiliate products (with commission), affiliate videos (with shop anchors & no-watermark URLs), affiliate creators, general videos, users, or live rooms.',
    inputSchema: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: [
            'shop_products',
            'affiliate_products',
            'affiliate_videos',
            'affiliate_creators',
            'videos',
            'general',
            'users',
            'live',
          ],
          description: 'Search target type.',
          default: 'shop_products',
        },
        keyword: {
          type: 'string',
          description: 'Search keyword in Vietnamese or any language.',
        },
        count: {
          type: 'number',
          description: 'Number of results to fetch (default 20).',
          default: 20,
        },
        offset: {
          type: 'number',
          description: 'Pagination offset/cursor where applicable (default 0).',
          default: 0,
        },
      },
      required: ['keyword'],
    },
  },
  {
    name: 'chocode_call_api',
    description:
      'Universal caller for ANY of the 145 ChoCode TikTok App API endpoints (/v1/tiktok/<endpoint>). Auto-detects GET vs POST from OpenAPI schema when method is "AUTO". Use chocode_list_endpoints to inspect endpoint names and parameters.',
    inputSchema: {
      type: 'object',
      properties: {
        endpoint: {
          type: 'string',
          description:
            'Endpoint name or path, e.g. "get_shop_products", "get_shop_homepage", "resolve_live_room", "/v1/tiktok/get_trending_searches".',
        },
        method: {
          type: 'string',
          enum: ['AUTO', 'GET', 'POST'],
          default: 'AUTO',
        },
        params: {
          type: 'object',
          description: 'Query string parameters (for GET or mixed requests).',
        },
        body: {
          type: 'object',
          description: 'JSON request body (for POST requests).',
        },
      },
      required: ['endpoint'],
    },
  },
  {
    name: 'chocode_list_endpoints',
    description:
      'Browse or search the 145 ChoCode TikTok App API endpoints offline (zero quota used), or view the full OpenAPI parameter/body schema for a specific endpoint.',
    inputSchema: {
      type: 'object',
      properties: {
        tag: {
          type: 'string',
          description:
            'Optional category tag: Feed, Video, User, Search, Comment, Social, Shop, Cart, Order, Upload, Live, Music, Notification, Auth, Catalog, System.',
        },
        keyword: {
          type: 'string',
          description: 'Optional keyword to filter endpoint paths or descriptions.',
        },
        endpoint: {
          type: 'string',
          description: 'Optional exact endpoint name to inspect its detailed OpenAPI parameter & body schema.',
        },
      },
    },
  },
  {
    name: 'chocode_key_status',
    description:
      'Check ChoCode X-API-Key configuration (~/.chocode/api_key), gateway health, and remaining quota, or save a new ChoCode API key.',
    inputSchema: {
      type: 'object',
      properties: {
        new_api_key: {
          type: 'string',
          description: 'Optional new ChoCode X-API-Key (e.g. "tk_live_...") to save into ~/.chocode/api_key.',
        },
      },
    },
  },
];

const client = new ChoCodeTikTokClient();

function textContent(obj) {
  const str = typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2);
  // Prevent massive >150KB raw payloads from overflowing LLM context unless needed
  const capped =
    str.length > 120000
      ? `${str.slice(0, 120000)}\n... [truncated ${str.length - 120000} chars]`
      : str;
  return { content: [{ type: 'text', text: capped }] };
}

async function handleToolCall(name, args = {}) {
  if (name === 'chocode_key_status') {
    if (args.new_api_key && String(args.new_api_key).trim()) {
      const savedPath = saveApiKey(String(args.new_api_key).trim());
      const key = loadApiKey();
      return textContent({
        updated: true,
        keyFile: savedPath,
        keyPreview: `${key.slice(0, 10)}...${key.slice(-6)}`,
      });
    }
    const key = loadApiKey();
    const health = await client.health();
    return textContent({
      configured: true,
      keyFile: DEFAULT_KEY_FILE,
      keyPreview: `${key.slice(0, 10)}...${key.slice(-6)}`,
      health: health.data,
      quotaRemaining: health.quotaRemaining,
    });
  }

  if (name === 'chocode_list_endpoints') {
    const spec = loadOpenApiSpec();
    if (!spec?.paths) {
      return textContent({ error: 'Local OpenAPI spec not found.' });
    }
    if (args.endpoint) {
      const norm = normalizeEndpointPath(args.endpoint);
      return textContent({
        path: norm,
        spec: spec.paths[norm] || null,
      });
    }
    const kw = (args.keyword || '').toLowerCase();
    const tagFilter = (args.tag || '').toLowerCase();
    const matches = [];
    for (const [p, methods] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(methods)) {
        if (m !== 'get' && m !== 'post') continue;
        const tags = op.tags || [];
        if (tagFilter && !tags.some((t) => t.toLowerCase() === tagFilter)) continue;
        const summary = op.summary || '';
        const desc = op.description || '';
        if (
          kw &&
          !p.toLowerCase().includes(kw) &&
          !summary.toLowerCase().includes(kw) &&
          !desc.toLowerCase().includes(kw)
        ) {
          continue;
        }
        const queryParams = (op.parameters || []).map((prm) => prm.name);
        matches.push({
          method: m.toUpperCase(),
          path: p,
          tags,
          summary,
          queryParams: queryParams.length ? queryParams : undefined,
          hasJsonBody: Boolean(op.requestBody),
        });
      }
    }
    return textContent({ count: matches.length, endpoints: matches });
  }

  if (name === 'chocode_creator') {
    const mode = args.mode || 'profile';
    if (mode === 'videos') {
      const res = await client.getCreatorVideos(args.username, {
        limit: args.limit || 20,
        since: args.since || null,
      });
      return textContent(res);
    }
    if (mode === 'affiliate') {
      const res = await client.getCreatorAffiliateProfile(args.username);
      return textContent(res);
    }
    const res = await client.getCreatorProfile(args.username);
    return textContent(res);
  }

  if (name === 'chocode_video') {
    const action = args.action || 'play_url';
    if (action === 'download') {
      if (!args.save_mp4_to) {
        throw new Error('save_mp4_to file path is required when action="download".');
      }
      const dl = await client.downloadVideoNoWatermark(args.aweme_id, args.save_mp4_to);
      return textContent(dl);
    }
    if (action === 'detail') {
      const res = await client.getVideoDetail(args.aweme_id);
      const aw = res.data?.aweme_detail || res.data;
      return textContent({
        quotaRemaining: res.quotaRemaining,
        noWatermarkUrl: extractNoWatermarkUrl(res.data),
        attachedProducts: extractShopAnchors(aw),
        data: res.data,
      });
    }
    if (action === 'batch') {
      const res = await client.getVideoBatch(args.aweme_id);
      const details = res.data?.aweme_details || [];
      const summary = details.map((aw) => ({
        aweme_id: aw.id || aw.aweme_id,
        desc: aw.desc,
        create_time: aw.create_time,
        stats: aw.statistics || aw.stats,
        no_watermark_url: extractNoWatermarkUrl(aw),
        attached_products: extractShopAnchors(aw),
      }));
      return textContent({
        quotaRemaining: res.quotaRemaining,
        count: summary.length,
        videos: summary,
      });
    }
    if (action === 'comments') {
      const res = await client.getVideoComments(args.aweme_id, {
        cursor: args.cursor || 0,
        count: args.count || 20,
      });
      return textContent(res);
    }
    const res = await client.getVideoPlayUrl(args.aweme_id);
    return textContent(res);
  }

  if (name === 'chocode_shop_product') {
    const action = args.action || 'affiliate_info';
    const opts = {
      productId: args.product_id,
      sellerId: args.seller_id || null,
      awemeId: args.aweme_id || null,
      keyword: args.keyword || null,
      count: args.count || 20,
      size: args.count || 20,
    };
    if (action === 'detail') return textContent(await client.getProductDetail(opts));
    if (action === 'skus') return textContent(await client.getProductSkus(opts));
    if (action === 'reviews') return textContent(await client.getProductReviews(opts));
    if (action === 'affiliate_videos') return textContent(await client.getProductAffiliateVideos(opts));
    if (action === 'share_link') return textContent(await client.getAffiliateShareLink(opts));
    return textContent(await client.getProductAffiliateInfo(opts));
  }

  if (name === 'chocode_search') {
    const type = args.type || 'shop_products';
    const count = args.count || 20;
    const offset = args.offset || 0;
    if (type === 'affiliate_products') {
      return textContent(await client.searchAffiliateProducts(args.keyword, count));
    }
    if (type === 'affiliate_videos') {
      return textContent(await client.searchAffiliateVideos(args.keyword, count));
    }
    if (type === 'affiliate_creators') {
      return textContent(await client.searchAffiliateCreators(args.keyword, count));
    }
    if (type === 'videos') {
      return textContent(await client.searchVideos(args.keyword, { count, offset }));
    }
    if (type === 'general') {
      return textContent(await client.searchGeneral(args.keyword, { count, offset }));
    }
    if (type === 'users') {
      return textContent(
        await client.call('search_users', {
          method: 'GET',
          params: { keyword: args.keyword, count, cursor: offset },
        })
      );
    }
    if (type === 'live') {
      return textContent(
        await client.call('search_live', {
          method: 'GET',
          params: { keyword: args.keyword, count, offset },
        })
      );
    }
    return textContent(await client.searchShopProducts(args.keyword, count));
  }

  if (name === 'chocode_call_api') {
    const res = await client.call(args.endpoint, {
      method: args.method || 'AUTO',
      params: args.params || null,
      body: args.body || null,
    });
    return textContent(res);
  }

  throw new Error(`Unknown tool: ${name}`);
}

// --- JSON-RPC 2.0 Stdio Transport ---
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
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
        },
      });
      return;
    }

    if (isNotification) return;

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
    const preview = rawBuffer.subarray(0, Math.min(rawBuffer.length, 32)).toString('utf8');
    if (/^content-length:/i.test(preview.trimStart())) {
      useContentLength = true;
      const headerEnd = rawBuffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const headerStr = rawBuffer.subarray(0, headerEnd).toString('utf8');
      const match = headerStr.match(/content-length:\s*(\d+)/i);
      if (!match) {
        rawBuffer = rawBuffer.subarray(headerEnd + 4);
        continue;
      }
      const len = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      if (rawBuffer.length < bodyStart + len) return;
      const jsonStr = rawBuffer.subarray(bodyStart, bodyStart + len).toString('utf8');
      rawBuffer = rawBuffer.subarray(bodyStart + len);
      try {
        handleRpcMessage(JSON.parse(jsonStr));
      } catch (e) {
        process.stderr.write(`Failed to parse Content-Length JSON: ${e.message}\n`);
      }
    } else {
      const nlIndex = rawBuffer.indexOf(0x0a);
      if (nlIndex === -1) return;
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
