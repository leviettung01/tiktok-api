#!/usr/bin/env node
/**
 * Multi-Machine One-Step Installer for TikTok API Dual-Platform Suite
 * (KaloData + ChoCode 145 Endpoints + Antigravity / Claude / Cursor MCP Servers)
 *
 * Usage on any new machine (Windows / macOS / Linux):
 *   node setup.mjs
 *   node setup.mjs --kalodata-token "<TOKEN>" --chocode-key "<API_KEY>"
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { saveToken, DEFAULT_TOKEN_FILE } from './kalodata_api/kalodata_client.mjs';
import { saveApiKey, DEFAULT_KEY_FILE } from './chocode_api/chocode_client.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KALODATA_MCP = path.join(__dirname, 'kalodata_api', 'mcp_server.mjs');
const CHOCODE_MCP = path.join(__dirname, 'chocode_api', 'mcp_server.mjs');
const SKILL_NAME = 'research-san-pham-tiktok-api';
const LOCAL_SKILL_DIR = path.join(__dirname, '.agents', 'skills', SKILL_NAME);

function parseArgs(argv) {
  const out = {
    kalodataToken: null,
    chocodeKey: null,
    nonInteractive: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--kalodata-token' && argv[i + 1]) {
      out.kalodataToken = argv[++i];
    } else if (a === '--chocode-key' && argv[i + 1]) {
      out.chocodeKey = argv[++i];
    } else if (a === '--non-interactive' || a === '-y') {
      out.nonInteractive = true;
    }
  }
  return out;
}

function updateJsonMcpConfig(configPath, nodeBin) {
  let existing = {};
  if (fs.existsSync(configPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {
      existing = {};
    }
  }
  if (!existing.mcpServers || typeof existing.mcpServers !== 'object') {
    existing.mcpServers = {};
  }
  existing.mcpServers.kalodata = {
    command: nodeBin,
    args: [KALODATA_MCP],
  };
  existing.mcpServers.chocode = {
    command: nodeBin,
    args: [CHOCODE_MCP],
  };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(existing, null, 2) + '\n', 'utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const hasKalo = fs.existsSync(DEFAULT_TOKEN_FILE) && fs.readFileSync(DEFAULT_TOKEN_FILE, 'utf8').trim().length > 0;
  const hasChocode = fs.existsSync(DEFAULT_KEY_FILE) && fs.readFileSync(DEFAULT_KEY_FILE, 'utf8').trim().length > 0;

  console.log('=== TikTok API (KaloData + ChoCode) Multi-Machine Setup ===\n');

  if (opts.kalodataToken) {
    saveToken(opts.kalodataToken);
    console.log(`[OK] Đã lưu KaloData token -> ${DEFAULT_TOKEN_FILE}`);
  }
  if (opts.chocodeKey) {
    saveApiKey(opts.chocodeKey);
    console.log(`[OK] Đã lưu ChoCode API key -> ${DEFAULT_KEY_FILE}`);
  }

  if (!opts.nonInteractive && process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!opts.kalodataToken) {
        const promptKalo = hasKalo
          ? `KaloData token đã có tại ${DEFAULT_TOKEN_FILE}. Nhập token mới để ghi đè (hoặc Enter để giữ nguyên): `
          : `Nhập KaloData Token (lưu vào ${DEFAULT_TOKEN_FILE}, Enter để bỏ qua): `;
        const ans = (await rl.question(promptKalo)).trim();
        if (ans) {
          saveToken(ans);
          console.log(`[OK] Đã lưu KaloData token -> ${DEFAULT_TOKEN_FILE}`);
        }
      }
      if (!opts.chocodeKey) {
        const promptCho = hasChocode
          ? `ChoCode X-API-Key đã có tại ${DEFAULT_KEY_FILE}. Nhập key mới để ghi đè (hoặc Enter để giữ nguyên): `
          : `Nhập ChoCode X-API-Key (lưu vào ${DEFAULT_KEY_FILE}, Enter để bỏ qua): `;
        const ans = (await rl.question(promptCho)).trim();
        if (ans) {
          saveApiKey(ans);
          console.log(`[OK] Đã lưu ChoCode API key -> ${DEFAULT_KEY_FILE}`);
        }
      }
    } finally {
      rl.close();
    }
  }

  // Register Global MCP Servers for Antigravity
  const home = os.homedir();
  const nodeBin = process.execPath;
  const agyGlobalConfig = path.join(home, '.gemini', 'config', 'mcp_config.json');
  updateJsonMcpConfig(agyGlobalConfig, nodeBin);
  console.log(`[OK] Đã đăng ký MCP (kalodata, chocode) vào: ${agyGlobalConfig}`);

  const agyAppDir = path.join(home, '.gemini', 'antigravity');
  if (fs.existsSync(agyAppDir)) {
    const agyLegacyMcp = path.join(agyAppDir, 'mcp_config.json');
    updateJsonMcpConfig(agyLegacyMcp, nodeBin);
    console.log(`[OK] Đã đồng bộ MCP vào: ${agyLegacyMcp}`);
  }

  // Install Global Skill so it works across ALL workspaces on the new machine
  if (fs.existsSync(LOCAL_SKILL_DIR)) {
    const globalSkillTarget = path.join(home, '.gemini', 'config', 'skills', SKILL_NAME);
    fs.mkdirSync(path.dirname(globalSkillTarget), { recursive: true });
    fs.cpSync(LOCAL_SKILL_DIR, globalSkillTarget, { recursive: true, force: true });
    console.log(`[OK] Đã cài đặt Global Skill (${SKILL_NAME}) vào: ${globalSkillTarget}`);
  }

  console.log(
    '\nHoàn tất! Mở bất kỳ thư mục nào trong Antigravity (hoặc mở repo này trong Claude Code / Cursor) là có thể dùng ngay cả 2 MCP (`kalodata`, `chocode`) và Skill `research-san-pham-tiktok-api`.'
  );
}

main().catch((err) => {
  console.error('Setup error:', err.message);
  process.exit(1);
});
