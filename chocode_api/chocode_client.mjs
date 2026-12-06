#!/usr/bin/env node
/**
 * ChoCode TikTok App API Client for Node.js (ES Module + CLI)
 * Docs: https://chocode.com.vn/api-docs?platform=tiktok-app
 * Gateway: https://tiktok-app.chocode.com.vn (145 endpoints + 2,963 DEX APIs)
 * Zero external dependencies — powered by Node.js 18+ built-in fetch.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_BASE_URL = 'https://tiktok-app.chocode.com.vn';
export const CHOCODE_DIR = path.join(os.homedir(), '.chocode');
export const DEFAULT_KEY_FILE = path.join(CHOCODE_DIR, 'api_key');
export const OPENAPI_PATH = path.join(__dirname, 'schema', 'openapi.json');

let cachedOpenApi = null;
export function loadOpenApiSpec() {
  if (cachedOpenApi) return cachedOpenApi;
  if (fs.existsSync(OPENAPI_PATH)) {
    try {
      cachedOpenApi = JSON.parse(fs.readFileSync(OPENAPI_PATH, 'utf8'));
    } catch {
      cachedOpenApi = null;
    }
  }
  return cachedOpenApi;
}

export function loadApiKey(customKey) {
  const key = (customKey || process.env.CHOCODE_API_KEY || '').trim();
  if (key) return key;
  if (!fs.existsSync(DEFAULT_KEY_FILE)) {
    throw new Error(
      `ChoCode API key not found at ${DEFAULT_KEY_FILE}. Set CHOCODE_API_KEY or call saveApiKey().`
    );
  }
  const fileKey = fs.readFileSync(DEFAULT_KEY_FILE, 'utf8').trim();
  if (!fileKey) {
    throw new Error(`ChoCode API key file at ${DEFAULT_KEY_FILE} is empty.`);
  }
  return fileKey;
}

export function saveApiKey(newKey) {
  const clean = String(newKey || '').trim();
  if (!clean) throw new Error('API key cannot be empty.');
  fs.mkdirSync(CHOCODE_DIR, { recursive: true });
  fs.writeFileSync(DEFAULT_KEY_FILE, clean, { encoding: 'utf8', mode: 0o600 });
  return DEFAULT_KEY_FILE;
}

export function normalizeEndpointPath(endpoint) {
  const raw = String(endpoint || '').trim();
  if (!raw) throw new Error('Endpoint cannot be empty.');
  if (raw === '/health' || raw === 'health') return '/health';
  if (raw.startsWith('/v1/')) return raw;
  if (raw.startsWith('v1/')) return `/${raw}`;
  if (raw.startsWith('/')) return raw;
  return `/v1/tiktok/${raw}`;
}

export function detectHttpMethod(normalizedPath, fallback = 'GET') {
  const spec = loadOpenApiSpec();
  const item = spec?.paths?.[normalizedPath];
  if (!item) return fallback;
  if (item.get && !item.post) return 'GET';
  if (item.post && !item.get) return 'POST';
  return fallback;
}

export function extractShopAnchors(aweme) {
  if (!aweme || typeof aweme !== 'object') return [];
  const found = [];
  for (const anc of aweme.anchors || []) {
    if (anc?.type === 35 && anc?.extra) {
      try {
        const items = JSON.parse(anc.extra);
        for (const it of items) {
          const ie = typeof it.extra === 'string' ? JSON.parse(it.extra) : it.extra || {};
          const pid = String(ie.product_id || '');
          if (!pid) continue;
          found.push({
            product_id: pid,
            seller_id: ie.seller_id ? String(ie.seller_id) : null,
            title: (ie.title || '').trim(),
            seo_url: ie.seo_url || `https://shop.tiktok.com/vn/pdp/${pid}?source=anchor`,
            web_url: `https://www.tiktok.com/view/product/${pid}`,
            cover_url: ie.cover_url || null,
            sku_ids: (ie.skus || []).map((s) => String(s.sku_id)).filter(Boolean),
            categories: (ie.categories || []).map((c) => c.category_name).filter(Boolean),
          });
        }
      } catch {
        // ignore malformed anchor JSON
      }
    }
  }
  return found;
}

export function extractNoWatermarkUrl(videoResp) {
  if (!videoResp || typeof videoResp !== 'object') return null;
  if (videoResp.no_watermark_url) return videoResp.no_watermark_url;
  if (videoResp.no_watermark_play_url) return videoResp.no_watermark_play_url;
  if (videoResp.play_url) return videoResp.play_url;
  if (videoResp.data?.no_watermark_url) return videoResp.data.no_watermark_url;
  if (videoResp.data?.play_url) return videoResp.data.play_url;
  const urls =
    videoResp.aweme_detail?.video?.play_addr?.url_list ||
    videoResp.video?.play_addr?.url_list ||
    [];
  return urls[0] || null;
}

export class ChoCodeTikTokClient {
  constructor({ apiKey, baseUrl = DEFAULT_BASE_URL, timeoutMs = 45000 } = {}) {
    this.apiKey = apiKey || null;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.lastQuotaRemaining = null;
  }

  getApiKey() {
    return loadApiKey(this.apiKey);
  }

  async call(endpoint, { method = 'AUTO', params = null, body = null } = {}) {
    const normPath = normalizeEndpointPath(endpoint);
    let resolvedMethod = String(method || 'AUTO').toUpperCase();
    if (resolvedMethod === 'AUTO') {
      resolvedMethod = detectHttpMethod(normPath, body ? 'POST' : 'GET');
    }

    const url = new URL(`${this.baseUrl}${normPath}`);
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '') {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers = {
      'X-API-Key': this.getApiKey(),
      'User-Agent': 'ChoCodeTikTokSDK/1.0',
    };

    const fetchOpts = {
      method: resolvedMethod,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    };

    if (resolvedMethod !== 'GET' && resolvedMethod !== 'HEAD') {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      fetchOpts.body = JSON.stringify(body || {});
    }

    const resp = await fetch(url, fetchOpts);
    const quota = resp.headers.get('x-quota-remaining');
    if (quota !== null) this.lastQuotaRemaining = quota;

    const rawText = await resp.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { raw_text: rawText };
    }

    if (!resp.ok) {
      const msg = data?.detail || data?.message || data?.error || rawText.slice(0, 400);
      throw new Error(`ChoCode HTTP ${resp.status} on ${normPath}: ${JSON.stringify(msg)}`);
    }

    return {
      endpoint: normPath,
      method: resolvedMethod,
      status: resp.status,
      quotaRemaining: this.lastQuotaRemaining,
      data,
    };
  }

  // --- System & Auth ---
  health() {
    return this.call('/health', { method: 'GET' });
  }
  getCookieStatus() {
    return this.call('get_cookie_status', { method: 'GET' });
  }
  setCookie(cookie) {
    return this.call('set_cookie', { method: 'POST', body: { cookie } });
  }

  // --- Creator & User ---
  getCreatorProfile(username) {
    return this.call('get_creator_profile', {
      method: 'GET',
      params: { username: String(username).replace(/^@/, '') },
    });
  }
  getCreatorVideos(username, { limit = 20, since = null } = {}) {
    return this.call('get_creator_videos', {
      method: 'GET',
      params: { username: String(username).replace(/^@/, ''), limit, since },
    });
  }
  getCreatorAffiliateProfile(username) {
    return this.call('get_creator_affiliate_profile', {
      method: 'GET',
      params: { username: String(username).replace(/^@/, '') },
    });
  }
  getCreatorAffiliateProducts({ creatorId = null, secUserId = null, count = 20 } = {}) {
    return this.call('get_creator_affiliate_products', {
      method: 'GET',
      params: { creator_id: creatorId, sec_user_id: secUserId, count },
    });
  }
  getUserProfile({ userId = null, secUserId = null } = {}) {
    return this.call('get_user_profile', {
      method: 'GET',
      params: { user_id: userId, sec_user_id: secUserId },
    });
  }
  getUserPosts({ userId = null, secUserId = null, count = 20, maxCursor = 0 } = {}) {
    return this.call('get_user_posts', {
      method: 'GET',
      params: { user_id: userId, sec_user_id: secUserId, count, max_cursor: maxCursor },
    });
  }

  // --- Video & No-Watermark Download ---
  getVideoDetail(awemeId) {
    return this.call('get_video_detail', { method: 'GET', params: { aweme_id: awemeId } });
  }
  getVideoBatch(awemeIds) {
    const ids = Array.isArray(awemeIds) ? awemeIds.join(',') : String(awemeIds);
    return this.call('get_video_batch', { method: 'GET', params: { aweme_ids: ids } });
  }
  getVideoPlayUrl(awemeId) {
    return this.call('get_video_play_url', { method: 'GET', params: { aweme_id: awemeId } });
  }
  getVideoComments(awemeId, { cursor = 0, count = 20 } = {}) {
    return this.call('get_video_comments', {
      method: 'GET',
      params: { aweme_id: awemeId, cursor, count },
    });
  }
  async downloadVideoNoWatermark(awemeId, outputPath) {
    const res = await this.getVideoPlayUrl(awemeId);
    const playUrl = extractNoWatermarkUrl(res.data);
    if (!playUrl) {
      throw new Error(`Could not extract no_watermark_url for aweme_id=${awemeId}`);
    }
    const dlResp = await fetch(playUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Referer: 'https://www.tiktok.com/',
      },
      signal: AbortSignal.timeout(120000),
    });
    if (!dlResp.ok) {
      throw new Error(`Failed to download MP4 (HTTP ${dlResp.status})`);
    }
    const buf = Buffer.from(await dlResp.arrayBuffer());
    fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
    fs.writeFileSync(outputPath, buf);
    return {
      awemeId: String(awemeId),
      noWatermarkUrl: playUrl,
      savedTo: path.resolve(outputPath),
      sizeBytes: buf.length,
      sizeMb: Number((buf.length / (1024 * 1024)).toFixed(2)),
      quotaRemaining: res.quotaRemaining,
    };
  }

  // --- TikTok Shop Products, Affiliate & Reviews ---
  getProductDetail({ productId, sellerId = null, awemeId = null, ...extra } = {}) {
    const body = { product_id: String(productId), ...extra };
    if (sellerId) body.seller_id = String(sellerId);
    if (awemeId) body.aweme_id = String(awemeId);
    return this.call('get_product_detail', { method: 'POST', body });
  }
  getProductSkus({ productId, sellerId = null, awemeId = null } = {}) {
    return this.call('get_product_skus', {
      method: 'GET',
      params: { product_id: productId, seller_id: sellerId, aweme_id: awemeId },
    });
  }
  getProductReviews({ productId, sellerId = null, page = 1, size = 20, ...extra } = {}) {
    const body = { product_id: String(productId), page, size, ...extra };
    if (sellerId) body.seller_id = String(sellerId);
    return this.call('get_product_reviews', { method: 'POST', body });
  }
  getProductAffiliateInfo({ productId, sellerId = null, awemeId = null } = {}) {
    return this.call('get_product_affiliate_info', {
      method: 'GET',
      params: { product_id: productId, seller_id: sellerId, aweme_id: awemeId },
    });
  }
  getProductAffiliateVideos({ productId, sellerId = null, keyword = null, count = 20 } = {}) {
    return this.call('get_product_affiliate_videos', {
      method: 'GET',
      params: { product_id: productId, seller_id: sellerId, keyword, count },
    });
  }
  getAffiliateShareLink({ productId, sellerId = null, awemeId = null } = {}) {
    return this.call('get_affiliate_share_link', {
      method: 'GET',
      params: { product_id: productId, seller_id: sellerId, aweme_id: awemeId },
    });
  }
  getShopProducts({ sellerId, creatorId = null, keyword = null, count = 20 } = {}) {
    return this.call('get_shop_products', {
      method: 'GET',
      params: { seller_id: sellerId, creator_id: creatorId, keyword, count },
    });
  }
  getShopHomepage({ sellerId, ...extra } = {}) {
    return this.call('get_shop_homepage', {
      method: 'POST',
      body: { seller_id: String(sellerId), ...extra },
    });
  }

  // --- Search ---
  searchShopProducts(keyword, count = 20) {
    return this.call('search_shop_products', { method: 'GET', params: { keyword, count } });
  }
  searchAffiliateProducts(keyword, count = 20, extra = {}) {
    return this.call('search_affiliate_products', {
      method: 'POST',
      body: { keyword, count, ...extra },
    });
  }
  searchAffiliateVideos(keyword, count = 20) {
    return this.call('search_affiliate_videos', { method: 'GET', params: { keyword, count } });
  }
  searchAffiliateCreators(keyword, count = 20, extra = {}) {
    return this.call('search_affiliate_creators', {
      method: 'POST',
      body: { keyword, count, ...extra },
    });
  }
  searchVideos(keyword, { count = 20, offset = 0, sortType = 0 } = {}) {
    return this.call('search_videos', {
      method: 'GET',
      params: { keyword, count, offset, sort_type: sortType },
    });
  }
  searchGeneral(keyword, { count = 20, offset = 0, sortType = 0, publishTime = 0 } = {}) {
    return this.call('search_general', {
      method: 'GET',
      params: { keyword, count, offset, sort_type: sortType, publish_time: publishTime },
    });
  }

  // --- Live & DEX ---
  resolveLiveRoom(target) {
    return this.call('resolve_live_room', { method: 'GET', params: { target } });
  }
  getLiveRoomInfo(target) {
    return this.call('get_live_room_info', { method: 'GET', params: { target } });
  }
  searchDexCatalog(q, limit = 30) {
    return this.call('search_dex_catalog', { method: 'GET', params: { q, limit } });
  }
}

// CLI entrypoint
const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const [, , cmd, arg1, arg2] = process.argv;
  const client = new ChoCodeTikTokClient();

  (async () => {
    if (cmd === 'status') {
      const key = loadApiKey();
      const health = await client.health();
      console.log(
        JSON.stringify(
          {
            configured: true,
            keyPreview: `${key.slice(0, 10)}...${key.slice(-6)}`,
            health: health.data,
            quotaRemaining: health.quotaRemaining,
          },
          null,
          2
        )
      );
    } else if (cmd === 'creator') {
      const out = await client.getCreatorProfile(arg1);
      console.log(JSON.stringify(out, null, 2));
    } else if (cmd === 'video') {
      const out = await client.getVideoPlayUrl(arg1);
      console.log(JSON.stringify(out, null, 2));
    } else if (cmd === 'download') {
      const out = await client.downloadVideoNoWatermark(arg1, arg2 || `./${arg1}.mp4`);
      console.log(JSON.stringify(out, null, 2));
    } else if (cmd === 'call') {
      const params = arg2 ? JSON.parse(arg2) : null;
      const out = await client.call(arg1, { method: 'AUTO', params, body: params });
      console.log(JSON.stringify(out, null, 2));
    } else {
      console.error(
        'Usage:\n' +
          '  node chocode_client.mjs status\n' +
          '  node chocode_client.mjs creator <username>\n' +
          '  node chocode_client.mjs video <aweme_id>\n' +
          '  node chocode_client.mjs download <aweme_id> [out.mp4]\n' +
          '  node chocode_client.mjs call <endpoint> [json_params]'
      );
      process.exit(1);
    }
  })().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
