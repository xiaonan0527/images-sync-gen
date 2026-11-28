#!/usr/bin/env node
/**
 * GPT-Image 同步生图脚本（Nange AI · OpenAI 兼容 /v1/images/generations）
 * 一次请求直接返回图片，无需轮询；每张固定价，不分尺寸与模型。
 * 传 --image 时走 /v1/images/edits（图生图/改图/局部重绘），否则走 /v1/images/generations。
 * 提交请求 → 取回 data[].url / b64_json → 下载到本地。
 */

const path = require('path');
const fs = require('fs');
const os = require('os');

const CONFIG_PATH = path.join(os.homedir(), '.nange-ai', 'config.json');
const BASE_URL = (process.env.NANGE_BASE_URL || 'https://api.nange-ai.com').replace(/\/+$/, '');

const MODELS = [
  'gpt-image-2',
  'gpt-image-2.5',
  'gpt-image-2.5-flare',
  'gpt-image-2.5-sunburst',
  'gpt-image-2.6',
  'gpt-image-2.6-flare',
  'gpt-image-2.6-sunburst',
];
const DEFAULT_MODEL = 'gpt-image-2.6';
const DEFAULT_SIZE = '1024x1024';
const MAX_N = 4;
const MAX_IMAGES = 16;
const FORMATS = ['png', 'jpeg', 'webp', 'gif', 'svg'];
// 上游对 jpeg / webp / gif / svg 的输出是概率性的，可能静默退化成 PNG；校验文件头后最多尝试这么多次（每次都按张计费）
const FORMAT_MAX_ATTEMPTS = 3;
// xhigh / max 官方仅 gpt-image-2.5 / 2.6 系列支持（gpt-image-2 最高 high）；上游对 gpt-image-2 不报错，但不保证有效
const QUALITIES = ['low', 'medium', 'high', 'xhigh', 'max', 'auto'];
const BACKGROUNDS = ['transparent', 'opaque', 'auto'];
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};
const EXT_BY_MIME = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
const REQUEST_TIMEOUT_MS = 180000;

// 已实测的尺寸：1024x1024、1536x1024、2048x2048。其余 WxH 原样透传，是否可用以上游为准。
const SIZE_ALIASES = {
  '1k': '1024x1024',
  '2k': '2048x2048',
  square: '1024x1024',
  landscape: '1536x1024',
  portrait: '1024x1536',
};

function loadApiKey() {
  const envKey = process.env.NANGE_IMAGE_KEY;
  if (envKey && envKey.trim()) return envKey.trim();

  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
      const key = config.image_key;
      if (key && key !== 'YOUR_KEY' && key.trim()) return key.trim();
    } catch (_) { /* ignore */ }
  }

  console.error('错误：未找到生图 API Key');
  console.error('');
  console.error('请选择以下任一方式配置：');
  console.error('');
  console.error('  方式 A（环境变量）：');
  console.error('    export NANGE_IMAGE_KEY="your-api-key"');
  console.error('');
  console.error('  方式 B（配置文件，合并写入，不会覆盖其他 skill 的 api_key）：');
  console.error(`    node -e "const fs=require('fs'),path=require('path'),p=path.join(require('os').homedir(),'.nange-ai','config.json');fs.mkdirSync(path.dirname(p),{recursive:true});let c={};try{c=JSON.parse(fs.readFileSync(p,'utf8'))}catch(e){};c.image_key=process.argv[1];fs.writeFileSync(p,JSON.stringify(c,null,2))" "YOUR_KEY"`);
  console.error('');
  console.error('API Key 创建地址：https://api.nange-ai.com/keys（选择「GPT-生图」分组）');
  process.exit(1);
}

function parseArgs(argv) {
  const args = { model: DEFAULT_MODEL, size: DEFAULT_SIZE, n: 1 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) fail(`参数 ${a} 缺少值`);
      return argv[++i];
    };
    switch (a) {
      case '--prompt': args.prompt = next(); break;
      case '--model': args.model = next(); break;
      case '--size': args.size = next(); args.sizeGiven = true; break;
      case '--format': args.format = next(); break;
      case '--quality': args.quality = next(); break;
      case '--background': args.background = next(); break;
      case '--n': args.n = parseInt(next(), 10); break;
      case '--out': args.out = next(); break;
      case '--image': (args.image = args.image || []).push(next()); break;
      case '--mask': args.mask = next(); break;
      case '--list-models': console.log(MODELS.join('\n')); process.exit(0); break;
      case '-h':
      case '--help': usage(); process.exit(0); break;
      default: fail(`未知参数：${a}`);
    }
  }
  args.image = args.image || [];
  if (args.image.length > MAX_IMAGES) fail(`--image 最多 ${MAX_IMAGES} 张`);
  if (args.mask && args.image.length === 0) fail('--mask 必须和 --image 一起使用');
  if (!args.prompt || !args.prompt.trim()) fail('缺少 --prompt');
  if (!MODELS.includes(args.model)) fail(`不支持的模型：${args.model}\n可用模型：${MODELS.join(', ')}`);
  if (!Number.isInteger(args.n) || args.n < 1 || args.n > MAX_N) fail(`--n 必须是 1-${MAX_N} 的整数`);
  args.format = String(args.format || 'png').toLowerCase();
  if (args.format === 'jpg') args.format = 'jpeg';
  if (!FORMATS.includes(args.format)) fail(`不支持的输出格式：${args.format}\n可用格式：${FORMATS.join(', ')}`);

  if (args.quality !== undefined && !QUALITIES.includes(String(args.quality).toLowerCase())) fail(`--quality 可选：${QUALITIES.join(', ')}`);
  if (args.background !== undefined) {
    args.background = String(args.background).toLowerCase();
    if (!BACKGROUNDS.includes(args.background)) fail(`--background 可选：${BACKGROUNDS.join(', ')}`);
    if (args.background === 'transparent' && args.format !== 'png' && args.format !== 'webp') fail('透明背景需要配合 --format png（或 webp）');
  }

  if (args.format === 'gif') {
    if (args.model.startsWith('gpt-image-2.5')) fail('GIF 输出不支持 gpt-image-2.5 系列（上游返回 400）。可用：gpt-image-2、gpt-image-2.6 / 2.6-flare / 2.6-sunburst');
    if (args.sizeGiven) console.error('提示：GIF 输出不支持指定尺寸，已忽略 --size');
    args.size = 'auto';
    // 上游只有在提示词里明确要求动图时才稳定输出 GIF（实测：写明 "animated GIF" 近乎 100%，仅描述"循环动画"只有约 1/3）
    if (!/animated\s+gif/i.test(args.prompt)) args.prompt = `Generate an animated GIF: ${args.prompt.trim()}`;
  } else if (args.format === 'svg') {
    if (!args.model.startsWith('gpt-image-2.6')) fail('SVG 输出仅 gpt-image-2.6 / 2.6-flare / 2.6-sunburst 支持（gpt-image-2 基本返回 400，2.5 系列一律 400）');
    if (args.image.length > 0) fail('SVG 输出仅支持文生图，不能同时使用 --image（官方 edits 接口不支持 SVG）');
    if (args.n !== 1) fail('SVG 输出官方要求 n=1，请去掉 --n 或设为 1');
    if (args.sizeGiven) console.error('提示：SVG 输出由上游决定画布尺寸，已忽略 --size');
    args.size = null;
  } else {
    args.size = SIZE_ALIASES[String(args.size).toLowerCase()] || args.size;
    if (!/^\d{3,5}x\d{3,5}$/i.test(args.size)) fail(`--size 格式应为 宽x高（如 1024x1024），或 1k / 2k / landscape / portrait`);
  }
  if (!args.out) args.out = `./output.${args.format === 'jpeg' ? 'jpg' : args.format}`;
  return args;
}

function usage() {
  console.log(`用法：node generate.js --prompt "提示词" [--model ${DEFAULT_MODEL}] [--size 1024x1024] [--n 1] [--out ./output.png]
      图生图/改图：追加 --image ./ref.png（可重复，最多 ${MAX_IMAGES} 张）[--mask ./mask.png]

  --image        参考图/待修改图：本地路径或 http(s) 链接，可重复；传入后自动走改图接口（png/jpg/webp）
  --mask         局部重绘蒙版（PNG，透明区域为要修改的部分），需与 --image 一起使用

  --format       输出格式：png(默认) | jpeg | webp | gif | svg
                 gif：动图，gpt-image-2 与 2.6 系列支持（2.5 系列 400），自动 size=auto，可带 --image（图生动图）
                 svg：矢量图，仅 2.6 系列，仅文生图，不能带 --image
                 jpeg/webp/gif/svg 上游可能退化成 PNG，脚本会校验文件头并自动重试（最多 ${FORMAT_MAX_ATTEMPTS} 次，每次计费）
  --quality      low | medium | high | xhigh | max | auto（xhigh/max 官方仅 2.5 / 2.6 系列支持）
  --background   transparent | opaque | auto（transparent 需配合 --format png/webp）
  --model        ${MODELS.join(' | ')}
  --size         宽x高；别名 1k / 2k / square / landscape / portrait
  --n            一次生成张数（1-${MAX_N}），多张时文件名自动加 -1、-2 后缀
  --list-models  列出可用模型`);
}

function fail(msg) {
  console.error(`错误：${msg}`);
  process.exit(1);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// 仅在"连接都没建立"时重试：请求还没发出，不会重复计费。
// 请求已发出后的失败（超时、连接被重置）不重试，避免重复生成和重复扣费。
const CONNECT_RETRY_CODES = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);

function errorCode(err) {
  return (err && err.cause && err.cause.code) || (err && err.code) || '';
}

async function postWithConnectRetry(url, options) {
  const maxAttempts = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchWithTimeout(url, options, REQUEST_TIMEOUT_MS);
    } catch (err) {
      if (!CONNECT_RETRY_CODES.has(errorCode(err)) || attempt >= maxAttempts) {
        if (err && err.message === 'fetch failed') {
          err.message = `无法连接 ${BASE_URL}（${errorCode(err) || 'network error'}）`;
        }
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

// 读取参考图：本地路径或 http(s) 链接，返回 { blob, name }
async function loadImageSource(src) {
  let buf;
  let name;
  let contentType = '';
  if (/^https?:\/\//i.test(src)) {
    const res = await fetchWithTimeout(src, {}, 60000);
    if (!res.ok) fail(`下载参考图失败（HTTP ${res.status}）：${src}`);
    buf = Buffer.from(await res.arrayBuffer());
    contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    name = path.basename(new URL(src).pathname) || 'image';
  } else {
    const abs = path.resolve(src);
    if (!fs.existsSync(abs)) fail(`参考图不存在：${src}`);
    buf = fs.readFileSync(abs);
    name = path.basename(abs);
  }
  if (buf.length === 0) fail(`参考图为空：${src}`);
  if (buf.length > MAX_IMAGE_BYTES) fail(`参考图过大（>${MAX_IMAGE_BYTES / 1024 / 1024}MB）：${src}`);

  const ext = path.extname(name).toLowerCase();
  let mime = MIME_BY_EXT[ext] || (contentType.startsWith('image/') ? contentType : '');
  if (!mime) {
    // 按文件头嗅探
    if (buf.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) mime = 'image/png';
    else if (buf.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) mime = 'image/jpeg';
    else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') mime = 'image/webp';
    else fail(`无法识别图片格式（仅支持 png/jpg/webp）：${src}`);
  }
  const wanted = EXT_BY_MIME[mime];
  if (!wanted) fail(`不支持的图片格式 ${mime}（仅支持 png/jpg/webp）：${src}`);
  if (!MIME_BY_EXT[ext]) name = `${path.basename(name, ext) || 'image'}${wanted}`;
  return { blob: new Blob([buf], { type: mime }), name };
}

// 请求公共字段：png 保持不传 output_format（沿用上游默认），svg 不传 size
function jsonBodyFields(args, n) {
  const fields = { model: args.model, prompt: args.prompt, n };
  if (args.size) fields.size = args.size;
  if (args.format !== 'png' || args.background === 'transparent') fields.output_format = args.format;
  if (args.quality) fields.quality = String(args.quality).toLowerCase();
  if (args.background) fields.background = args.background;
  return fields;
}

async function buildRequest(apiKey, args, n) {
  if (args.image.length === 0) {
    return {
      url: `${BASE_URL}/v1/images/generations`,
      options: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(jsonBodyFields(args, n)),
      },
    };
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(jsonBodyFields(args, n))) form.append(k, String(v));
  for (const src of args.image) {
    const { blob, name } = await loadImageSource(src);
    form.append('image[]', blob, name);
  }
  if (args.mask) {
    const { blob, name } = await loadImageSource(args.mask);
    form.append('mask', blob, name);
  }
  // 不手动设置 Content-Type，由 fetch 生成带 boundary 的 multipart 头
  return {
    url: `${BASE_URL}/v1/images/edits`,
    options: { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form },
  };
}

async function generate(apiKey, args, n) {
  const req = await buildRequest(apiKey, args, n);
  const res = await postWithConnectRetry(req.url, req.options);

  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (_) { /* non-json */ }
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || text.slice(0, 300) || `HTTP ${res.status}`;
    fail(`生图失败（HTTP ${res.status}）：${msg}`);
  }
  if (!json || !Array.isArray(json.data) || json.data.length === 0) {
    fail(`响应中没有图片数据：${text.slice(0, 300)}`);
  }
  return json.data;
}

function outputPaths(out, count) {
  const abs = path.resolve(out);
  if (count === 1) return [abs];
  const ext = path.extname(abs);
  const base = abs.slice(0, abs.length - ext.length);
  return Array.from({ length: count }, (_, i) => `${base}-${i + 1}${ext || '.png'}`);
}

// 按文件头判断真实格式（上游可能把 GIF 请求静默退化成静态图）
function detectKind(buf) {
  if (buf.length >= 3 && buf.slice(0, 3).toString('latin1') === 'GIF') return 'gif';
  if (buf.length >= 8 && buf[0] === 0x89 && buf.slice(1, 4).toString('latin1') === 'PNG') return 'png';
  if (buf.length >= 12 && buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.slice(0, 2048).toString('utf8').includes('<svg')) return 'svg';
  return 'unknown';
}

async function fetchImageBytes(item) {
  if (item.b64_json) return Buffer.from(item.b64_json, 'base64');
  if (!item.url) fail('图片项既没有 url 也没有 b64_json');

  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchWithTimeout(item.url, {}, 60000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  return fail(`下载图片失败：${lastErr && lastErr.message}`);
}

function writeImage(buf, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
}

// 实际格式与目标扩展名不符时，改用真实扩展名，避免 PNG 被存成 .gif
function fixExtension(target, kind) {
  const wanted = kind === 'jpeg' ? '.jpg' : `.${kind}`;
  if (kind === 'unknown' || path.extname(target).toLowerCase() === wanted) return target;
  return target.slice(0, target.length - path.extname(target).length) + wanted;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const apiKey = loadApiKey();

  // 默认 png：一次请求拿 n 张，不校验格式（上游默认输出 PNG）
  if (args.format === 'png') {
    const items = await generate(apiKey, args, args.n);
    const targets = outputPaths(args.out, items.length);
    for (let i = 0; i < items.length; i++) {
      const buf = await fetchImageBytes(items[i]);
      const target = fixExtension(targets[i], detectKind(buf));
      writeImage(buf, target);
      console.log(target);
    }
    return;
  }

  // jpeg / webp / gif / svg：逐张串行生成；返回的不是期望格式时自动重试（每次请求仍会计费）
  const want = args.format; // detectKind 的返回值与格式名一致：jpeg / webp / gif / svg
  const targets = outputPaths(args.out, args.n);
  for (let i = 0; i < args.n; i++) {
    let buf;
    let kind = 'unknown';
    for (let attempt = 1; attempt <= FORMAT_MAX_ATTEMPTS; attempt++) {
      const items = await generate(apiKey, args, 1);
      buf = await fetchImageBytes(items[0]);
      kind = detectKind(buf);
      if (kind === want) break;
      console.error(`提示：请求 ${args.format}，上游本次返回的是 ${kind}（第 ${attempt}/${FORMAT_MAX_ATTEMPTS} 次，每次仍按 0.006 计费）${attempt < FORMAT_MAX_ATTEMPTS ? '，自动重试…' : '，不再重试'}`);
    }
    const target = fixExtension(targets[i], kind);
    if (kind !== want) console.error(`警告：未能得到 ${args.format}，已按实际格式保存为 ${path.basename(target)}`);
    writeImage(buf, target);
    console.log(target);
  }
}

main().catch((err) => {
  fail(err && err.name === 'AbortError' ? `请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）` : (err && err.message) || String(err));
});
