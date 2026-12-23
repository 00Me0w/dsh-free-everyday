/**
 * dsh-free-everyday — Host 侧。
 *
 * 设计要点
 * ─────────────────────────────────────────────────────────────
 * 1. **快照永不阻塞**：GET /snapshot 只读进程内缓存 + 本地计数，不发任何网络请求。
 *    额度与目录由后台定时器刷新（首次启动立刻刷一次）。这是「打开设置就等 11 秒」
 *    的修法：模型页/接入页不依赖网络结果。
 * 2. **一个 provider**：所有渠道的模型注册在 `free-everyday` 下，渠道用 badge 区分。
 * 3. **顺序唯一真源**：state.order 决定 额度页/模型页/接入页/模型选择器 的渠道顺序。
 * 4. **免费判定**：动态拉到的目录里混着收费模型，必须逐条判定并标记，否则用户
 *    勾一个 glm-5 就会被计费。
 * 5. **计数**：适配器 stream() 出口记录（含失败），按本地日期分桶，跨日自动归零。
 */
import { homedir } from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { URL } from 'node:url';
import { execFileSync } from 'node:child_process';

const NS = 'dsh-free-everyday';

export const PROVIDER_ID = 'free-everyday';
const PROVIDER_NAME = 'EverydayFree';

const SNAPSHOT_PATH = `/api/${NS}/snapshot`;
const KEY_PATH = `/api/${NS}/key`;
const KEY_FORGET_PATH = `/api/${NS}/key/forget`;
const CHANNEL_PATH = `/api/${NS}/channel`;
const MODELS_PATH = `/api/${NS}/models`;
const ORDER_PATH = `/api/${NS}/order`;
const ACCOUNT_PATH = `/api/${NS}/account`;
const UNBLOCK_PATH = `/api/${NS}/unblock`;
const REFRESH_PATH = `/api/${NS}/refresh`;
const PROBE_PATH = `/api/${NS}/probe`;
const QUOTA_PATH = `/api/${NS}/quota`;
const PROXY_PATH = `/api/${NS}/proxy`;

const FETCH_TIMEOUT_MS = 120 * 1000;
const DISCOVER_TIMEOUT_MS = 15000;
const QUOTA_TIMEOUT_MS = 10000;
const DISCOVER_TTL_MS = 10 * 60 * 1000;
const MAX_JSON_BODY_BYTES = 16384;

export const name = NS;
export const inject = ['webServer'];

export const ERROR_CODES = {
  AUTH: 'AUTH_INVALID',
  QUOTA: 'QUOTA_EXHAUSTED',
  RATE: 'RATE_LIMITED',
  TPM: 'TPM_EXCEEDED',
  TOOLS: 'TOOLS_UNSUPPORTED',
  CONTEXT: 'CONTEXT_OVERFLOW',
  NET: 'NETWORK',
  DISABLED: 'CHANNEL_DISABLED',
  UNAVAILABLE: 'MODEL_UNAVAILABLE',
  UNKNOWN: 'UNKNOWN',
};

/** 模型可用性：ok=实测可用 / untested=动态发现未验证 / paid=该渠道要付费。 */
export const MODEL_STATUS = { OK: 'ok', UNTESTED: 'untested', PAID: 'paid' };

/**
 * 预置「已证实上游无 provider」的模型。
 * ModelScope 的 /v1/models 返回的是推理目录，但个别条目已下线且没有 provider，
 * 调用必定 400 "has no provider supported"。实测（2026-12-22）以下模型在 CN 与 INTL 均如此，
 * 预先剔除可避免用户在选择器里点到就报错——尤其是切模型时的上下文压缩会直接失败。
 * 上游若恢复，面板「模型」页可一键「恢复」。
 */
const KNOWN_UNAVAILABLE = {
  modelscope: ['deepseek-ai/DeepSeek-V4-Pro-0813'],
  'modelscope-intl': ['deepseek-ai/DeepSeek-V4-Pro-0813'],
};

/**
 * 渠道目录。
 *   isFree(id)  动态目录里这条模型在该渠道是否免费（决定要不要提醒「付费」）
 *   tools(id)   该模型是否支持工具调用（决定 badge 颜色）
 *   quota       'api' = 有官方额度接口；'local' = 只能本机计数；'none' = 永久免费仅限速
 */
export const CHANNELS = [
  {
    id: 'openrouter',
    label: 'openrouter',
    displayName: 'OpenRouter',
    baseURL: 'https://openrouter.ai/api/v1',
    credentialRef: 'OPENROUTER_API_KEY',
    linkUrl: 'https://openrouter.ai/settings/keys',
    linkHint: '获取 API Key',
    quota: 'api',
    discoverable: true,
    isFree: (id) => id.endsWith(':free'),
    models: [
      { id: 'z-ai/glm-5.3:free', name: 'Z.ai: GLM 5.3', contextWindow: 1048576, maxTokens: 32768 },
      { id: 'nvidia/nemotron-3.5-lightning:free', name: 'NVIDIA: Nemotron 3.5 Lightning', contextWindow: 1000000, maxTokens: 32768 },
      { id: 'google/gemma-4-31b-it:free', name: 'Google: Gemma 4 31B', contextWindow: 262144, maxTokens: 16384 },
    ],
  },
  {
    id: 'gemini',
    label: 'gemini',
    displayName: 'Gemini',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    credentialRef: 'GOOGLE_API_KEY',
    linkUrl: 'https://aistudio.google.com/apikey',
    linkHint: '获取 API Key',
    quota: 'local',
    // 免费层覆盖 Flash / Flash-Lite / Gemma；Pro、图像、TTS、Live、Embedding 均计费。
    isFree: (id) => /flash|gemma/i.test(id) && !/pro|image|tts|live|audio|embedding|robotics|computer|deep-research/i.test(id),
    models: [
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', contextWindow: 1048576, maxTokens: 32768 },
      { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', contextWindow: 1048576, maxTokens: 32768 },
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite', contextWindow: 1048576, maxTokens: 32768 },
    ],
  },
  {
    id: 'cloudflare',
    label: 'cloudflare',
    displayName: 'Cloudflare',
    baseURL: 'https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1',
    credentialRef: 'CLOUDFLARE_API_KEY',
    linkUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    linkHint: '获取 API Token',
    quota: 'local',
    needsAccountId: true,
    discoverable: false,
    isFree: () => true,
    models: [
      { id: '@cf/zai-org/glm-4.7-flash', name: 'GLM 4.7 Flash (CF)', contextWindow: 131072, maxTokens: 32768 },
      { id: '@cf/qwen/qwen3-30b-a3b-fp8', name: 'Qwen3 30B A3B (CF)', contextWindow: 32768, maxTokens: 32768 },
    ],
  },
  {
    id: 'zhipu',
    label: 'zhipu',
    displayName: '智谱',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    credentialRef: 'ZHIPU_API_KEY',
    linkUrl: 'https://open.bigmodel.cn/apikey/platform',
    linkHint: '获取 API Key',
    quota: 'none',
    // 只有 4.x 的 Flash 系列是 0 元；5.x 与不带 flash 的 4.x 全部计费。
    isFree: (id) => /^glm-4/i.test(id) && /flash/i.test(id),
    models: [
      { id: 'glm-4.7-flash', name: 'GLM 4.7 Flash', contextWindow: 200000, maxTokens: 32768 },
    ],
  },
  {
    id: 'modelscope',
    label: 'modelscope',
    displayName: '魔搭',
    baseURL: 'https://api-inference.modelscope.cn/v1',
    siteBase: 'https://modelscope.cn',
    earnUrl: 'https://www.modelscope.cn/magicube/usage?tab=earn',
    linkHint: '前往领取魔粒',
    credentialRef: 'MODELSCOPE_API_KEY',
    quota: 'magicube',
    discoverable: true,
    isFree: () => true,
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1-Flash-1017', contextWindow: 131072, maxTokens: 32768 },
      { id: 'zai-org/GLM-4.7-Flash', contextWindow: 200000, maxTokens: 32768 },
    ],
  },
  {
    id: 'modelscope-intl',
    label: 'modelscope-intl',
    displayName: '魔搭国际',
    baseURL: 'https://api-inference.modelscope.ai/v1',
    siteBase: 'https://modelscope.ai',
    earnUrl: 'https://modelscope.ai/magicube/usage?tab=earn',
    linkHint: '前往领取魔粒',
    credentialRef: 'MODELSCOPE_INTERNATIONAL_API_KEY',
    quota: 'magicube',
    discoverable: true,
    isFree: () => true,
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1-Flash-1017', contextWindow: 131072, maxTokens: 32768 },
    ],
  },
];

const channelById = new Map(CHANNELS.map((c) => [c.id, c]));

/** 默认显示顺序（用户未拖拽排序时使用）：魔搭 > 魔搭国际 > OpenRouter > Cloudflare > 智谱 > Gemini。 */
export const DEFAULT_ORDER = ['modelscope', 'modelscope-intl', 'openrouter', 'cloudflare', 'zhipu', 'gemini'];

/**
 * 模型 id 在同一个 provider 内必须唯一；同一真实模型会出现在多个渠道（如魔搭 CN 与
 * 国际版都提供 deepseek-ai/DeepSeek-V4.1-Flash）。因此 DSH 对外的模型 id 用
 * `<channelId>::<realModelId>` 命名空间化，adapter 在出口拆开、还原真实 wire id。
 */
export function namespacedModelId(channelId, realId) {
  return `${channelId}::${realId}`;
}

export function splitModelId(namespaced) {
  const i = String(namespaced).indexOf('::');
  if (i < 0) return null;
  const channelId = String(namespaced).slice(0, i);
  const realId = String(namespaced).slice(i + 2);
  if (!channelById.has(channelId) || realId === '') return null;
  return { channelId, realId };
}

const modelIndex = new Map();
for (const channel of CHANNELS) {
  for (const model of channel.models) {
    if (!modelIndex.has(model.id)) modelIndex.set(model.id, { channel });
  }
}

export function channelOf(modelId) {
  const hit = modelIndex.get(modelId);
  return hit ? hit.channel : null;
}

// ---------------------------------------------------------------------------
// 可选服务
// ---------------------------------------------------------------------------
function readOptionalService(ctx, key) {
  if (ctx && typeof ctx.get === 'function') {
    try { return ctx.get(key); } catch {}
  }
  const reflect = ctx && ctx.reflect;
  if (reflect && typeof reflect.get === 'function') {
    try { return reflect.get(key, false); } catch {}
  }
  try { return ctx ? ctx[key] : undefined; } catch { return undefined; }
}

// ---------------------------------------------------------------------------
// 持久化
// ---------------------------------------------------------------------------
function dshHome() {
  return process.env.DSH_HOME || path.join(homedir(), '.dsh');
}

function isProfileSegment(value) {
  if (typeof value !== 'string') return false;
  const n = value.trim();
  return n.length > 0 && n.length <= 64 && /^(?!\.)[A-Za-z0-9._-]+$/.test(n);
}

function profileSegment(ctx) {
  const raw = readOptionalService(ctx, 'profileContext');
  if (!raw || typeof raw !== 'object') return null;
  const n = raw.name;
  return isProfileSegment(n) ? String(n).trim() : null;
}

function stateDir(ctx) {
  const prof = profileSegment(ctx);
  return prof
    ? path.join(dshHome(), 'state', prof, NS)
    : path.join(dshHome(), 'state', NS);
}

async function writeState(ctx, fileName, payload) {
  const dir = stateDir(ctx);
  const file = path.join(dir, fileName);
  try {
    await fs.mkdir(dir, { recursive: true, mode: 0o600 });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2), { mode: 0o600 });
    await fs.rename(tmp, file);
    return true;
  } catch {
    return false;
  }
}

async function readState(ctx, fileName) {
  try {
    const text = await fs.readFile(path.join(stateDir(ctx), fileName), 'utf8');
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {}
  return null;
}

function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 脱敏：只保留首 4 与末 4，中间打点。快照里绝不回传完整 Account ID。 */
function maskAccountId(id) {
  const s = String(id || '');
  if (s.length <= 8) return s[0] ? `${s[0]}***` : '';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

/** 跨日即归零：本机计数（调用次数 + token 数 + 成功/失败）按本地日期分桶。 */
function ensureToday(counts) {
  const today = localDate();
  if (counts && counts.date === today && counts.byChannel && typeof counts.byChannel === 'object') {
    if (!counts.tokenByChannel || typeof counts.tokenByChannel !== 'object') {
      counts.tokenByChannel = {};
    }
    if (!counts.okByChannel || typeof counts.okByChannel !== 'object') counts.okByChannel = {};
    if (!counts.failByChannel || typeof counts.failByChannel !== 'object') counts.failByChannel = {};
    return counts;
  }
  return { date: today, byChannel: {}, tokenByChannel: {}, okByChannel: {}, failByChannel: {} };
}

/** 距下一个本地 0 点的毫秒数（跨日重置计时器用）。 */
function msUntilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return next.getTime() - now.getTime();
}

// ---------------------------------------------------------------------------
// 凭据
// ---------------------------------------------------------------------------
function credentialService(ctx) {
  return readOptionalService(ctx, 'credentials');
}

async function readKey(ctx, ref) {
  const svc = credentialService(ctx);
  if (!svc || typeof svc.resolve !== 'function') return { value: '', available: false };
  try {
    const resolved = await svc.resolve(ref);
    const value = resolved && resolved.value;
    return { value: typeof value === 'string' ? value.trim() : '', available: true };
  } catch {
    return { value: '', available: false };
  }
}

async function writeKey(ctx, ref, value) {
  const svc = credentialService(ctx);
  if (svc && typeof svc.set === 'function') { await svc.set(ref, value); return true; }
  return false;
}

async function forgetKey(ctx, ref) {
  const svc = credentialService(ctx);
  if (svc && typeof svc.unset === 'function') { await svc.unset(ref); return true; }
  return false;
}

// ---------------------------------------------------------------------------
// HTTP 传输层（支持显式代理）
// ---------------------------------------------------------------------------
/**
 * 为什么不用全局 fetch：
 * Node 的 fetch（undici）**不读 Windows 系统代理**。Clash / v2ray 这类工具即使
 * 开了「系统代理」，插件里的 fetch 仍然是裸连接，于是被 Cloudflare 按地理 403
 * （实测 api.groq.com 直连 403 Forbidden，经代理则 401 invalid_api_key —— 说明
 * 请求根本没到源站）。所以这里自己用 https.request + CONNECT 隧道，代理可选。
 */
function createProxyAgent(proxyUrl) {
  let pu;
  try { pu = new URL(proxyUrl); } catch { return null; }
  // 仅支持 http(s) 代理；Clash / v2rayN 的本地代理都是 http。
  if (pu.protocol !== 'http:') return null;
  const proxyHost = pu.hostname;
  const proxyPort = Number(pu.port) || 8080;
  const auth = pu.username
    ? `Basic ${Buffer.from(`${decodeURIComponent(pu.username)}:${decodeURIComponent(pu.password || '')}`).toString('base64')}`
    : null;

  const agent = new https.Agent({ keepAlive: true, maxSockets: 8 });
  // 用 CONNECT 建隧道，再在隧道里做 TLS —— 这样 keep-alive / 流式都不受影响。
  agent.createConnection = (options, cb) => {
    const targetHost = options.host || options.hostname || options.servername;
    const targetPort = options.port || 443;
    const req = http.request({
      host: proxyHost,
      port: proxyPort,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers: {
        host: `${targetHost}:${targetPort}`,
        ...(auth ? { 'proxy-authorization': auth } : {}),
      },
      timeout: 20000,
    });
    req.once('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        cb(new Error(`proxy CONNECT ${res.statusCode} ${res.statusMessage || ''}`.trim()));
        return;
      }
      const secured = tls.connect({ socket, servername: targetHost }, () => cb(null, secured));
      secured.once('error', (e) => cb(e));
    });
    req.once('error', (e) => cb(new Error(`proxy unreachable: ${e.message}`)));
    req.once('timeout', () => { req.destroy(); cb(new Error('proxy CONNECT timeout')); });
    req.end();
    return undefined;
  };
  return agent;
}

/** 代理 URL 解析结果缓存：避免每次请求都新建 Agent / 复用连接。 */
const agentCache = new Map();

/**
 * 取当前生效的 agent。
 * 配置 > 环境变量（HTTPS_PROXY / ALL_PROXY）。都没有则返回 undefined（直连）。
 */
function agentFor(proxyUrl) {
  const raw = String(proxyUrl || '').trim();
  if (!raw) return undefined;
  if (agentCache.has(raw)) return agentCache.get(raw) || undefined;
  const created = createProxyAgent(raw);
  agentCache.set(raw, created);
  if (created) console.log(`[${NS}] using proxy ${raw}`);
  return created || undefined;
}

/**
 * 解析最终生效的代理地址。
 * 优先级：显式配置 > 环境变量 > Windows 系统代理（Clash / v2rayN 开关即生效）。
 */
export function resolveProxyUrl(configured) {
  const fromConfig = String(configured || '').trim();
  if (fromConfig) return fromConfig;
  const fromEnv = String(
    process.env.HTTPS_PROXY || process.env.https_proxy
    || process.env.ALL_PROXY || process.env.all_proxy || '',
  ).trim();
  if (fromEnv) return fromEnv;
  return systemProxyUrl();
}

/** Windows「系统代理」读取结果缓存：注册表不该每次请求都查。 */
let systemProxyCache = { at: 0, value: '' };
const SYSTEM_PROXY_TTL_MS = 60 * 1000;

/**
 * 读 Windows 系统代理（就是「设置 → 网络 → 代理」里那一项）。
 * Clash / v2rayN 的「系统代理」开关改的正是这里，所以打开即生效，无需在面板里配置。
 * 非 Windows 返回空串。
 */
export function systemProxyUrl() {
  if (process.platform !== 'win32') return '';
  const now = Date.now();
  if (now - systemProxyCache.at < SYSTEM_PROXY_TTL_MS) return systemProxyCache.value;

  let value = '';
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
    const out = execFileSync('reg', ['query', key], { encoding: 'utf8', timeout: 3000, windowsHide: true });
    const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
    if (enabled) {
      const m = /ProxyServer\s+REG_SZ\s+(\S+)/i.exec(out);
      if (m) {
        const raw = m[1].trim();
        // 可能是 "127.0.0.1:7897"，也可能是 "http=127.0.0.1:7897;https=..." 这种分协议写法。
        const viaProto = /(?:^|;)\s*(?:https|http)=([^;\s]+)/i.exec(raw);
        const picked = viaProto ? viaProto[1] : raw;
        if (picked) value = /^https?:\/\//i.test(picked) ? picked : `http://${picked}`;
      }
    }
  } catch {
    value = '';
  }
  systemProxyCache = { at: now, value };
  return value;
}

/**
 * 发起 HTTPS 请求并返回原生 IncomingMessage（可流式消费）。
 * 不用全局 fetch，见 createProxyAgent 的注释。
 */
function httpOpen(urlStr, { method = 'GET', headers = {}, body, timeoutMs, proxy, signal } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(urlStr); } catch (e) { reject(new Error(`bad url: ${urlStr}`)); return; }
    if (u.protocol !== 'https:') { reject(new Error(`only https supported: ${urlStr}`)); return; }

    const req = https.request({
      hostname: u.hostname,
      port: u.port || 443,
      path: `${u.pathname}${u.search}`,
      method,
      headers,
      agent: agentFor(proxy),
    });

    let settled = false;
    const fail = (e) => { if (!settled) { settled = true; reject(e); } };

    if (timeoutMs) {
      req.setTimeout(timeoutMs, () => { req.destroy(new Error('request timeout')); });
    }
    if (signal) {
      const onAbort = () => req.destroy(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      if (signal.aborted) { onAbort(); }
      else signal.addEventListener('abort', onAbort, { once: true });
      req.once('close', () => signal.removeEventListener('abort', onAbort));
    }

    req.once('response', (res) => { settled = true; resolve(res); });
    req.once('error', fail);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

/** 把响应体读完，返回 { status, headers, text }。 */
export async function httpText(urlStr, opts = {}) {
  const res = await httpOpen(urlStr, opts);
  const chunks = [];
  try {
    for await (const chunk of res) chunks.push(chunk);
  } catch (e) {
    if (opts.allowPartial) return { status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') };
    throw e;
  }
  return { status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') };
}

// ---------------------------------------------------------------------------
// 错误分类（429 归因）
// ---------------------------------------------------------------------------
export function classifyError(status, bodyText) {
  const text = String(bodyText || '');
  const lower = text.toLowerCase();
  // Cloudflare 的边缘封锁也是 403，但文案只有 "Forbidden"，没有密钥相关的字眼。
  // 必须和「密钥无效」区分开，否则会被误判成 AUTH 而白白怀疑自己的 key。
  if (status === 403 && /forbidden/.test(lower) && !/api key|api-key|token|credential|permission|scope|unauthor/i.test(lower)) {
    return { code: ERROR_CODES.NET, message: '被上游边缘节点拦截（403 Forbidden，通常是地域限制，需要开代理）' };
  }
  if (status === 401 || status === 403) return { code: ERROR_CODES.AUTH, message: '密钥无效或无权限' };
  if (status === 429) {
    if (/quota|credit|insufficient|exceeded your current quota|余额|额度/.test(lower)) {
      return { code: ERROR_CODES.QUOTA, message: '额度耗尽' };
    }
    return { code: ERROR_CODES.RATE, message: '上游限流（稍后重试）' };
  }
  // Groq 这类网关的超限不是 429 而是 400/413，文案写的是 tokens per minute。
  // 单独识别，否则会掉进 UNKNOWN 让人以为是配置错了。
  if (/tokens per minute|request too large|tpm/i.test(lower)) {
    const m = /limit\s+(\d+)[^\d]+requested\s+(\d+)/i.exec(text);
    const detail = m ? `（上限 ${m[1]}，本次 ${m[2]}）` : '';
    return {
      code: ERROR_CODES.TPM,
      message: `超出上游每分钟 token 上限${detail}——单次请求就超过配额，重试无用`,
    };
  }
  if (status === 413) {
    return { code: ERROR_CODES.TPM, message: '请求体超过上游大小限制（413）' };
  }
  if (/tool.*(not supported|unsupported)|does not support tools|tools.*illegal/.test(lower)) {
    return { code: ERROR_CODES.TOOLS, message: '该模型不支持工具调用' };
  }
  // 上游目录「列了但没人服务」：ModelScope 的 /v1/models 会返回整个 Hub 目录，
  // 其中一部分模型没有 inference provider，调用即 400 "has no provider supported"。
  if (/no provider supported|has no provider|no available provider|model not found|does not exist|not deployed|模型不存在|无可用/.test(lower)) {
    return { code: ERROR_CODES.UNAVAILABLE, message: '该模型上游无可用 provider（已从目录自动剔除）' };
  }
  if (/context|too long|max_seq_len|maximum context/.test(lower)) {
    return { code: ERROR_CODES.CONTEXT, message: '上下文超限' };
  }
  return { code: ERROR_CODES.UNKNOWN, message: text.slice(0, 200) || `HTTP ${status}` };
}

// ---------------------------------------------------------------------------
// 消息转换
// ---------------------------------------------------------------------------
function textOf(blocks) {
  if (!Array.isArray(blocks)) return typeof blocks === 'string' ? blocks : '';
  return blocks
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
}

export function toWireMessages(messages, signatures) {
  const out = [];
  for (const m of messages || []) {
    if (!m || typeof m !== 'object') continue;
    if (m.role === 'system' || m.role === 'developer') {
      const text = textOf(m.content);
      if (text) out.push({ role: 'system', content: text });
      continue;
    }
    if (m.role === 'user') {
      out.push({ role: 'user', content: textOf(m.content) });
      continue;
    }
    if (m.role === 'assistant') {
      const text = textOf(m.content);
      const toolCalls = (Array.isArray(m.content) ? m.content : [])
        .filter((b) => b && b.type === 'tool-call')
        .map((b) => {
          const id = String(b.id);
          const tc = {
            id,
            type: 'function',
            function: { name: b.name, arguments: typeof b.arguments === 'string' ? b.arguments : JSON.stringify(b.arguments ?? {}) },
          };
          const sig = signatures && signatures.get ? signatures.get(id) : undefined;
          if (typeof sig === 'string' && sig.length > 0) {
            tc.extra_content = { google: { thought_signature: sig } };
          }
          return tc;
        });
      const msg = { role: 'assistant', content: text || (toolCalls.length ? null : '') };
      if (toolCalls.length) msg.tool_calls = toolCalls;
      out.push(msg);
      continue;
    }
    if (m.role === 'tool') {
      const callId = m.source && m.source.callId ? String(m.source.callId) : '';
      out.push({ role: 'tool', tool_call_id: callId, content: textOf(m.content) || '(no output)' });
    }
  }
  return out;
}

export function extractThoughtSignature(tc) {
  if (!tc || typeof tc !== 'object') return undefined;
  const fromExtra = tc.extra_content && tc.extra_content.google && tc.extra_content.google.thought_signature;
  if (typeof fromExtra === 'string' && fromExtra.length > 0) return fromExtra;
  if (typeof tc.thought_signature === 'string' && tc.thought_signature.length > 0) return tc.thought_signature;
  if (tc.function && typeof tc.function.thought_signature === 'string' && tc.function.thought_signature.length > 0) {
    return tc.function.thought_signature;
  }
  return undefined;
}

function toWireTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return tools.map((t) => {
    if (t && t.function) return t;
    return {
      type: 'function',
      function: {
        name: t.name,
        description: t.description ?? '',
        parameters: t.parameters ?? { type: 'object', properties: {} },
      },
    };
  });
}

// ---------------------------------------------------------------------------
// 目录发现
// ---------------------------------------------------------------------------
export async function discoverModels(baseURL, key, { freeOnly = false, isFree, proxy } = {}) {
  const res = await httpText(`${baseURL}/models`, {
    headers: { authorization: `Bearer ${key}`, 'user-agent': 'dsh-free-everyday/0.8.0' },
    timeoutMs: DISCOVER_TIMEOUT_MS,
    proxy,
  });
  {
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    const json = JSON.parse(res.text);
    const raw = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : [];
    const list = [];
    for (const m of raw) {
      const id = typeof m === 'string' ? m : m?.id || m?.name;
      if (typeof id !== 'string' || id === '') continue;
      if (freeOnly && isFree && !isFree(id)) continue;
      // 有些网关（Groq、OpenRouter）在 /models 里直接给出上下文窗口，能省掉猜。
      const ctx = Number(m?.context_window ?? m?.context_length ?? m?.max_context_length);
      const entry = { id, name: (m?.name && String(m.name)) || id };
      if (Number.isFinite(ctx) && ctx > 0) entry.contextWindow = ctx;
      list.push(entry);
    }
    return list;
  }
}

// ---------------------------------------------------------------------------
// 适配器
// ---------------------------------------------------------------------------
export class EverydayFreeAdapter {
  constructor({ resolveKey, onCall, onError, isEnabled, channelState, config, orderOf, catalogueOf, resolveCatalogue } = {}) {
    this.resolveKey = resolveKey || (async () => '');
    this.onCall = onCall || (() => {});
    this.onError = onError || (() => {});
    this.isEnabled = isEnabled || (() => true);
    this.channelState = channelState || (() => ({}));
    this.config = config || {};
    this.orderOf = orderOf || (() => CHANNELS.map((c) => c.id));
    this.catalogueOf = catalogueOf || (() => null);
    this.resolveCatalogue = resolveCatalogue || (() => null);
    this.signatures = new Map();
    /**
     * 出站代理。
     * 注意：必须**每次调用时**再取，不能在这里快照——代理是运行时可变的，
     * 构造时定格会导致「面板里设了代理、流式请求却仍走直连」，
     * 表现为 Groq 直连被 Cloudflare 403、再被归类成「密钥无效或无权限」。
     */
    this.config = config || {};
    this.proxyUrl = this.config.proxyUrl ? String(this.config.proxyUrl) : '';
  }

  /** 当前生效的代理地址（配置优先，其次构造时的兜底值）。 */
  currentProxy() {
    const live = this.config && this.config.proxyUrl;
    if (live) return String(live);
    return this.proxyUrl || '';
  }

  providerInfo(provider) {
    return { id: provider, name: PROVIDER_NAME };
  }

  /** 已解析的扁平形状；嵌套 backoff 会让退避算出 NaN。 */
  providerRetryPolicy() {
    return {
      mode: 'normal',
      maxRetries: 2,
      retryableCodes: ['RATE_LIMITED', 'RATE_LIMIT', 'NETWORK', 'TIMEOUT', 'PROVIDER_ERROR', 'UNKNOWN'],
      initialDelayMs: 1500,
      maxDelayMs: 15000,
      jitterRatio: 0.3,
    };
  }

  imageRequestPricing() {
    return undefined;
  }

  imageRequestTarget(_provider, _model, image) {
    return { width: image.width, height: image.height, maxBytes: image.bytes };
  }

  baseURLOf(channel) {
    if (channel.baseURL.includes('{accountId}')) {
      const id = (this.config.cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
      if (!id) return null;
      return channel.baseURL.replace('{accountId}', id);
    }
    return channel.baseURL;
  }

  statusOf(channel, model, catalogue) {
    const free = catalogue && typeof catalogue.isFree === 'boolean'
      ? catalogue.isFree
      : channel.isFree(model.id);
    if (!free) return MODEL_STATUS.PAID;
    const curated = channel.models.some((m) => m.id === model.id);
    return curated ? MODEL_STATUS.OK : MODEL_STATUS.UNTESTED;
  }

  toneOf(status) {
    if (status === MODEL_STATUS.OK) return 'success';
    if (status === MODEL_STATUS.UNTESTED) return 'success';
    if (status === MODEL_STATUS.PAID) return 'warning';
    return 'neutral';
  }

  listModels(provider) {
    const state = this.channelState() || {};
    const order = this.orderOf();
    const out = [];
    for (const id of order) {
      const channel = channelById.get(id);
      if (!channel) continue;
      if (!this.isEnabled(channel.id)) continue;
      if (!this.baseURLOf(channel)) continue;
      const catalogue = this.catalogueOf(channel.id) || channel.models.map((m) => ({ ...m, status: MODEL_STATUS.OK, isFree: true }));
      // 未显式保存过勾选时，默认只暴露「推荐」模型——保证选择器里不冒出没打勾的模型。
      const selected = state[channel.id] && Array.isArray(state[channel.id].selected)
        ? new Set(state[channel.id].selected)
        : new Set(catalogue.filter((m) => m.recommended).map((m) => m.id));
      for (const model of catalogue) {
        if (!selected.has(model.id)) continue;
        const status = model.status || this.statusOf(channel, model, model);
        out.push({
          provider,
          id: namespacedModelId(channel.id, model.id),
          name: model.name || model.id,
          badge: { text: channel.label, tone: this.toneOf(status) },
        });
      }
    }
    return Promise.resolve(out);
  }

  resolveModel(provider, namespaced) {
    const split = splitModelId(namespaced);
    if (!split) {
      return { provider, id: namespaced, name: namespaced };
    }
    const channel = channelById.get(split.channelId);
    const model = this.metaOf(channel, split.realId);
    return {
      provider,
      id: namespaced,
      name: model.name || split.realId,
      context: { contextWindow: model.contextWindow || 128000 },
      defaultMaxTokens: model.maxTokens || 16384,
    };
  }

  /** 查找一个真实模型的元数据（先查策展，再查动态目录），缺省给保守默认。 */
  metaOf(channel, realId) {
    if (!channel) return { id: realId, name: realId };
    const curated = channel.models.find((m) => m.id === realId);
    if (curated) return curated;
    const catalogue = this.catalogueOf(channel.id);
    if (catalogue) {
      const hit = catalogue.find((m) => m.id === realId);
      if (hit) return hit;
    }
    return { id: realId, name: realId };
  }

  async prepareCall(provider, model, _signal) {
    const info = await this.resolveModel(provider, model);
    return { model: info, stream: (options) => this.stream(options) };
  }

  async *stream(options) {
    const split = splitModelId(options.model);
    if (!split) {
      throw new Error(`unknown model for ${PROVIDER_ID}: ${options.model}`);
    }
    const channel = channelById.get(split.channelId);
    if (!channel) {
      throw new Error(`unknown channel for ${PROVIDER_ID}: ${split.channelId}`);
    }
    const model = this.metaOf(channel, split.realId);
    const modelId = split.realId;
    if (!this.isEnabled(channel.id)) {
      throw Object.assign(new Error(`channel ${channel.id} is disabled`), { code: ERROR_CODES.DISABLED });
    }
    const baseURL = this.baseURLOf(channel);
    if (!baseURL) {
      throw Object.assign(new Error(`channel ${channel.id} has no usable endpoint (missing account id)`), { code: ERROR_CODES.AUTH });
    }
    const key = await this.resolveKey(channel.credentialRef);
    if (!key) {
      throw Object.assign(new Error(`no API key stored for ${channel.displayName} (${channel.credentialRef})`), { code: ERROR_CODES.AUTH });
    }

    const body = { model: modelId, messages: toWireMessages(options.messages, this.signatures), stream: true };
    const tools = toWireTools(options.tools);
    if (tools) body.tools = tools;
    if (typeof options.maxTokens === 'number' && options.maxTokens > 0) body.max_tokens = options.maxTokens;
    if (typeof options.temperature === 'number') body.temperature = options.temperature;

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (options.signal) options.signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const startedAt = Date.now();
    let ok = false;
    let failure = null;
    let usage = null;

    try {
      const res = await httpOpen(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
          'user-agent': 'dsh-free-everyday/0.8.0',
        },
        body: JSON.stringify(body),
        timeoutMs: FETCH_TIMEOUT_MS,
        proxy: this.currentProxy(),
        signal: controller.signal,
      });

      if (res.statusCode < 200 || res.statusCode >= 300) {
        const chunks = [];
        try { for await (const c of res) chunks.push(c); } catch {}
        const text = Buffer.concat(chunks).toString('utf8');
        const cls = classifyError(res.statusCode, text);
        failure = { ...cls, status: res.statusCode, channel: channel.id, model: modelId };
        this.onError(failure);
        throw Object.assign(new Error(cls.message), { code: cls.code, status: res.statusCode });
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let textIndex = -1;
      let textOpen = false;
      let textAcc = '';
      const toolBlocks = new Map();
      let finishReason = null;
      let nextIndex = 0;
      const pending = [];

      const handleEvent = (payload) => {
        if (payload === '[DONE]') return;
        let json;
        try { json = JSON.parse(payload); } catch { return; }
        if (json.usage) {
          usage = {
            inputTokens: json.usage.prompt_tokens ?? 0,
            outputTokens: json.usage.completion_tokens ?? 0,
            totalTokens: json.usage.total_tokens ?? undefined,
          };
        }
        const choice = json.choices && json.choices[0];
        if (!choice) return;
        const delta = choice.delta || {};
        if (typeof delta.content === 'string' && delta.content.length > 0) {
          if (!textOpen) {
            textIndex = nextIndex++;
            textOpen = true;
            pending.push({ type: 'block-start', index: textIndex, blockType: 'text' });
          }
          textAcc += delta.content;
          pending.push({ type: 'text-delta', index: textIndex, text: delta.content });
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const pIndex = typeof tc.index === 'number' ? tc.index : 0;
            if (!toolBlocks.has(pIndex)) {
              toolBlocks.set(pIndex, { jsonIndex: nextIndex++, id: String(tc.id || `call_${pIndex}`), name: tc.function?.name || '', args: '' });
              pending.push({ type: 'block-start', index: toolBlocks.get(pIndex).jsonIndex, blockType: 'tool-call' });
            }
            const rec = toolBlocks.get(pIndex);
            if (tc.id && tc.id !== rec.id) rec.id = String(tc.id);
            if (tc.function?.name) rec.name = tc.function.name;
            const sig = extractThoughtSignature(tc);
            if (sig) this.signatures.set(rec.id, sig);
            const frag = tc.function?.arguments;
            if (typeof frag === 'string' && frag.length > 0) {
              rec.args += frag;
              pending.push({ type: 'tool-call-delta', index: rec.jsonIndex, id: rec.id, name: rec.name || undefined, argumentsDelta: frag });
            }
          }
        }
        if (choice.finish_reason) finishReason = choice.finish_reason;
      };

      const drain = function* () {
        while (pending.length) yield pending.shift();
      };

      for await (const chunk of res) {
        buffer += decoder.decode(chunk, { stream: true });
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).replace(/\r$/, '');
          buffer = buffer.slice(nl + 1);
          if (line.startsWith('data:')) {
            handleEvent(line.slice(5).trim());
            yield* drain();
          }
        }
      }
      if (buffer.trim().startsWith('data:')) {
        handleEvent(buffer.trim().slice(5).trim());
        yield* drain();
      }

      if (textOpen) {
        pending.push({ type: 'block-end', index: textIndex, block: { type: 'text', text: textAcc } });
        yield* drain();
      }
      for (const rec of toolBlocks.values()) {
        pending.push({
          type: 'block-end',
          index: rec.jsonIndex,
          block: { type: 'tool-call', id: rec.id, name: rec.name, arguments: rec.args || '{}' },
        });
        yield* drain();
      }
      if (usage) {
        pending.push({ type: 'usage', usage });
        yield* drain();
      }

      const kind = finishReason === 'tool_calls' || toolBlocks.size > 0
        ? 'tool-calls'
        : finishReason === 'length'
          ? 'max-tokens'
          : 'stop';
      ok = true;
      pending.push({ type: 'finish', reason: { kind } });
      yield* drain();
    } catch (error) {
      if (error && error.name === 'AbortError') {
        const failureInfo = { code: ERROR_CODES.NET, message: '请求超时或被取消', channel: channel.id, model: modelId };
        this.onError(failureInfo);
        throw Object.assign(new Error(failureInfo.message), { code: failureInfo.code });
      }
      if (!failure) {
        const cls = { code: ERROR_CODES.NET, message: (error && error.message) || '网络错误', channel: channel.id, model: modelId };
        this.onError(cls);
      }
      throw error;
    } finally {
      clearTimeout(timer);
      if (options.signal) options.signal.removeEventListener('abort', onAbort);
      try {
        this.onCall(channel.id, { ok, ms: Date.now() - startedAt, code: failure ? failure.code : null, model: modelId, usage });
      } catch {}
    }
  }
}

// ---------------------------------------------------------------------------
// HTTP 工具
// ---------------------------------------------------------------------------
function writeJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function refuseMethod(res) {
  writeJson(res, 405, { ok: false, error: 'method not allowed' });
}

async function readJsonBodyOr400(req, res) {
  const chunks = [];
  let received = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      received += buf.byteLength;
      if (received > MAX_JSON_BODY_BYTES) {
        writeJson(res, 400, { ok: false, error: 'body too large' });
        return null;
      }
      chunks.push(buf);
    }
  } catch {
    writeJson(res, 400, { ok: false, error: 'could not read body' });
    return null;
  }
  if (!chunks.length) { writeJson(res, 400, { ok: false, error: 'a JSON body is required' }); return null; }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    writeJson(res, 400, { ok: false, error: 'invalid JSON' });
    return null;
  }
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------
export function apply(ctx, config = {}) {
  const settings = {
    cloudflareAccountId: typeof config.cloudflareAccountId === 'string' ? config.cloudflareAccountId : '',
    pollSeconds: Number.isFinite(config.pollSeconds) ? Math.max(60, Math.min(3600, config.pollSeconds)) : 300,
    maxEvents: Number.isFinite(config.maxEvents) ? Math.max(10, Math.min(1000, config.maxEvents)) : 50,
    // 出站代理。Clash / v2rayN 的本地 HTTP 代理填这里（例如 http://127.0.0.1:7897）。
    // 留空则回落到环境变量 HTTPS_PROXY / ALL_PROXY。
    proxyUrl: typeof config.proxyUrl === 'string' ? config.proxyUrl.trim() : '',
  };

  const state = {
    version: 2,
    counts: { date: localDate(), byChannel: {}, tokenByChannel: {}, okByChannel: {}, failByChannel: {} },
    channels: {},
    events: [],
    order: [...DEFAULT_ORDER],
    cloudflareAccountId: settings.cloudflareAccountId,
    /** 运行时覆盖的代理地址（面板可改，落盘 channels.json）；空则用配置/环境变量。 */
    proxyUrl: settings.proxyUrl,
    /** channelId → { modelId: isoTs }：上游确认「无可用 provider」的模型，进目录时自动剔除。 */
    unavailable: (() => {
      const seed = {};
      for (const [channelId, ids] of Object.entries(KNOWN_UNAVAILABLE)) {
        seed[channelId] = {};
        for (const id of ids) seed[channelId][id] = 'seed';
      }
      return seed;
    })(),
  };

  /** channelId → { at, list, error }：动态目录缓存（内存，随快照落盘）。 */
  const discovery = new Map();
  /** channelId → 当前用于 listModels 的合并目录。 */
  const catalogueByChannel = new Map();
  /** modelId → { channelId, model }。 */
  const catalogueIndex = new Map();
  /** channelId → 官方余额缓存。 */
  const quotaByChannel = new Map();

  let lastRefreshAt = null;
  let refreshing = false;

  const disposers = [];

  const orderOf = () => {
    const valid = state.order.filter((id) => channelById.has(id));
    for (const id of DEFAULT_ORDER) if (!valid.includes(id)) valid.push(id);
    return valid;
  };

  const channelStateOf = (id) => {
    const entry = state.channels && state.channels[id];
    return entry && typeof entry === 'object' ? entry : { enabled: true };
  };

  const isEnabled = (id) => channelStateOf(id).enabled !== false;

  const accountId = () => (state.cloudflareAccountId || settings.cloudflareAccountId || process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();

  /** 当前生效的出站代理（state 覆盖 > 配置 > 环境变量）。 */
  const proxyUrl = () => resolveProxyUrl(state.proxyUrl || settings.proxyUrl);

  const baseURLOf = (channel) => {
    if (channel.baseURL.includes('{accountId}')) {
      const id = accountId();
      return id ? channel.baseURL.replace('{accountId}', id) : null;
    }
    return channel.baseURL;
  };

  /** 轻量验令牌：不产生 token 费用的只读探测（Cloudflare 无 /models，退化为 1-token 对话）。 */
  const probeChannel = async (channel, key, baseURL) => {
    const proxy = proxyUrl();
    try {
      if (channel.id === 'cloudflare') {
        const model = channel.models[0] ? channel.models[0].id : '';
        const res = await httpText(`${baseURL}/chat/completions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1, stream: false }),
          timeoutMs: DISCOVER_TIMEOUT_MS,
          proxy,
          allowPartial: true,
        });
        const good = res.status >= 200 && res.status < 300;
        return {
          ok: true, valid: good, status: res.status,
          message: good ? '有效' : res.status === 401 || res.status === 403 ? '密钥无效' : `HTTP ${res.status}`,
        };
      }
      const res = await httpText(`${baseURL}/models`, {
        headers: { authorization: `Bearer ${key}`, 'user-agent': 'dsh-free-everyday/0.8.0' },
        timeoutMs: DISCOVER_TIMEOUT_MS,
        proxy,
        allowPartial: true,
      });
      const good = res.status >= 200 && res.status < 300;
      return {
        ok: true, valid: good, status: res.status,
        message: good ? '有效' : res.status === 401 || res.status === 403 ? '密钥无效' : `HTTP ${res.status}`,
      };
    } catch (e) {
      return {
        ok: false, valid: false,
        message: e && e.name === 'AbortError' ? '请求超时（检查网络/代理）' : (e && e.message) || '网络错误',
      };
    }
  };

  const persistChannelState = () => writeState(ctx, 'channels.json', {
    version: 2,
    channels: state.channels,
    order: state.order,
    cloudflareAccountId: state.cloudflareAccountId,
    proxyUrl: state.proxyUrl,
  });

  const persistUsage = () => writeState(ctx, 'usage.json', {
    version: 2,
    counts: ensureToday(state.counts),
    events: state.events,
  });

  const persistUnavailable = () => writeState(ctx, 'unavailable.json', {
    version: 1,
    unavailable: state.unavailable || {},
  });

  const recordCall = (channelId, info) => {
    state.counts = ensureToday(state.counts);
    state.counts.byChannel[channelId] = (state.counts.byChannel[channelId] || 0) + 1;
    // 成功/失败分桶：用于卡片上的成功率（info.ok 由适配器在流结束时给出）。
    const ok = !info || info.ok !== false;
    const bucket = ok ? 'okByChannel' : 'failByChannel';
    state.counts[bucket][channelId] = (state.counts[bucket][channelId] || 0) + 1;
    // 累计成功调用的总 output token（失败的 usage 为 null，跳过）。
    if (info && info.usage && Number.isFinite(info.usage.totalTokens)) {
      state.counts.tokenByChannel[channelId] = (state.counts.tokenByChannel[channelId] || 0) + info.usage.totalTokens;
    }
    if (info && info.code) {
      state.events = [{ at: new Date().toISOString(), channel: channelId, model: info.model, code: info.code, message: info.message || '' }, ...state.events].slice(0, settings.maxEvents);
    }
    persistUsage().catch(() => {});
    // 每轮对话结束时刷新一次官方额度（节流，重试不会每发一枪打一次接口）。
    triggerQuotaRefresh();
  };

  const adapter = new EverydayFreeAdapter({
    resolveKey: async (ref) => (await readKey(ctx, ref)).value,
    onCall: recordCall,
    onError: (event) => {
      state.events = [{ at: new Date().toISOString(), ...event }, ...state.events].slice(0, settings.maxEvents);
      // 上游明确说「这个模型没有可用 provider」：记住并剔除，避免用户反复点同一个死模型。
      if (event && event.code === ERROR_CODES.UNAVAILABLE && event.channel && event.model) {
        markUnavailable(event.channel, event.model);
      }
    },
    isEnabled,
    channelState: () => state.channels,
    config: {
      get cloudflareAccountId() { return accountId(); },
      get proxyUrl() { return proxyUrl(); },
    },
    orderOf,
    catalogueOf: (channelId) => catalogueByChannel.get(channelId) || null,
    resolveCatalogue: (modelId) => catalogueIndex.get(modelId) || null,
  });

  const registration = { llmAvailable: false, registered: false, error: null };
  const llm = readOptionalService(ctx, 'llm');
  registration.llmAvailable = Boolean(llm);
  if (llm && typeof llm.registerAdapter === 'function') {
    try {
      const handle = llm.registerAdapter([PROVIDER_ID], adapter);
      registration.registered = true;
      if (handle && typeof handle.dispose === 'function') disposers.push(() => handle.dispose());
      if (typeof llm.registerConfigurableProviders === 'function') {
        try {
          const off = llm.registerConfigurableProviders([{
            provider: PROVIDER_ID,
            displayName: PROVIDER_NAME,
            settingsNs: NS,
            settingsPath: [],
            declared: false,
          }]);
          if (typeof off === 'function') disposers.push(off);
        } catch (e) {
          console.warn(`[${NS}] registerConfigurableProviders failed:`, e);
        }
      }
    } catch (e) {
      registration.error = (e && e.message) || String(e);
      console.warn(`[${NS}] registerAdapter failed:`, e);
    }
  }

  /** 该渠道里已被上游证实「无可用 provider」的模型 id 集合（小写）。 */
  const unavailableOf = (channelId) => {
    const map = (state.unavailable && state.unavailable[channelId]) || {};
    return new Set(Object.keys(map).map((k) => k.toLowerCase()));
  };

  /** 把一条动态目录合并进策展清单，并重算 catalog / 索引。纯本地，无网络。 */
  const rebuildCatalogue = (channelId) => {
    const channel = channelById.get(channelId);
    if (!channel) return;
    const dead = unavailableOf(channelId);
    const cached = discovery.get(channelId);
    const curated = channel.models
      .filter((m) => !dead.has(String(m.id).toLowerCase()))
      .map((m) => ({
        id: m.id,
        name: m.name || m.id,
        contextWindow: m.contextWindow,
        recommended: true,
        status: MODEL_STATUS.OK,
        isFree: true,
      }));
    const seen = new Set(curated.map((m) => m.id.toLowerCase()));
    const merged = [...curated];
    if (cached && Array.isArray(cached.list)) {
      for (const d of cached.list) {
        // 大小写不敏感去重：同一模型大小写漂移不再产生两条。
        if (seen.has(String(d.id).toLowerCase())) continue;
        // 上游已证实不可服务的模型，永久剔除（否则会一直出现在选择器里点一次错一次）。
        if (dead.has(String(d.id).toLowerCase())) continue;
        // 这个插件的立身之本是「免费」：收费模型直接剔除，不进目录。
        if (!channel.isFree(d.id)) continue;
        seen.add(String(d.id).toLowerCase());
        merged.push({
          id: d.id,
          name: d.name || d.id,
          // 网关自带上下文窗口时用它，否则交给下游默认值。
          ...(Number.isFinite(d.contextWindow) && d.contextWindow > 0 ? { contextWindow: d.contextWindow } : {}),
          recommended: false,
          status: MODEL_STATUS.UNTESTED,
          isFree: true,
        });
      }
    }
    catalogueByChannel.set(channelId, merged);
    for (const m of merged) catalogueIndex.set(m.id, { channelId, model: m });
  };

  /** 记录一个「上游无可用 provider」的模型，并从目录里剔除。 */
  const markUnavailable = (channelId, modelId) => {
    if (!channelId || !modelId || !channelById.has(channelId)) return;
    if (!state.unavailable) state.unavailable = {};
    if (!state.unavailable[channelId]) state.unavailable[channelId] = {};
    if (state.unavailable[channelId][modelId]) return;
    state.unavailable[channelId][modelId] = new Date().toISOString();
    rebuildCatalogue(channelId);
    // 顺手把它从该渠道的勾选里摘掉，避免下次又默认选中。
    const entry = state.channels[channelId];
    if (entry && Array.isArray(entry.selected)) {
      entry.selected = entry.selected.filter((x) => x !== modelId);
      persistChannelState().catch(() => {});
    }
    persistUnavailable().catch(() => {});
  };

  /** 恢复：清掉剔除记录（上游可能后来真的上线了 provider）。 */
  const clearUnavailable = (channelId, modelId) => {
    if (!state.unavailable) return false;
    if (modelId) {
      if (state.unavailable[channelId] && state.unavailable[channelId][modelId]) {
        delete state.unavailable[channelId][modelId];
        if (Object.keys(state.unavailable[channelId]).length === 0) delete state.unavailable[channelId];
      } else return false;
    } else if (channelId) {
      if (!state.unavailable[channelId]) return false;
      delete state.unavailable[channelId];
    } else {
      state.unavailable = {};
    }
    for (const channel of CHANNELS) rebuildCatalogue(channel.id);
    persistUnavailable().catch(() => {});
    return true;
  };

  for (const channel of CHANNELS) rebuildCatalogue(channel.id);

  /** 只读快照：不发网络请求，保证面板瞬间可渲染。 */
  const buildSnapshot = () => {
    state.counts = ensureToday(state.counts);
    const counts = state.counts;
    const channels = orderOf().map((id) => {
      const channel = channelById.get(id);
      const catalogue = catalogueByChannel.get(id) || channel.models.map((m) => ({ ...m, status: MODEL_STATUS.OK, isFree: true, recommended: true }));
      const cached = discovery.get(id);
      const selected = Array.isArray(channelStateOf(id).selected)
        ? channelStateOf(id).selected
        : catalogue.filter((m) => m.recommended).map((m) => m.id);
      return {
        id,
        label: channel.label,
        displayName: channel.displayName,
        credentialRef: channel.credentialRef,
        quotaKind: channel.quota,
        needsAccountId: Boolean(channel.needsAccountId),
        earnUrl: channel.earnUrl || null,
        linkUrl: channel.linkUrl || channel.earnUrl || null,
        linkHint: channel.linkHint || '获取 API Key',
        /** 被上游证实不可服务、已从目录剔除的模型（可在面板里一键恢复）。 */
        excluded: Object.entries((state.unavailable && state.unavailable[id]) || {}).map(([model, at]) => ({ id: model, at })),
        discoveredAt: cached ? new Date(cached.at).toISOString() : null,
        endpointReady: Boolean(baseURLOf(channel)),
        enabled: isEnabled(id),
        configured: channelStateOf(id).configured !== undefined
          ? channelStateOf(id).configured
          : null,
        models: catalogue,
        selected,
        localToday: counts.byChannel[id] || 0,
        localTokens: (counts.tokenByChannel && counts.tokenByChannel[id]) || 0,
        okToday: (counts.okByChannel && counts.okByChannel[id]) || 0,
        failToday: (counts.failByChannel && counts.failByChannel[id]) || 0,
        quota: quotaByChannel.get(id) || null,
        catalogError: cached && cached.error ? cached.error : null,
        catalogCount: Array.isArray(cached && cached.list) ? cached.list.length : 0,
      };
    });
    return {
      ok: true,
      version: 3,
      providerId: PROVIDER_ID,
      registration,
      order: orderOf(),
      cloudflareAccountIdSet: Boolean(accountId()),
      cloudflareAccountIdMasked: accountId() ? maskAccountId(accountId()) : '',
      proxyUrl: proxyUrl(),
      proxyFromEnv: Boolean(resolveProxyUrl('')),
      channels,
      events: state.events.slice(0, 30),
      countsDate: counts.date,
      refreshing,
      lastRefreshAt,
      fetchedAt: new Date().toISOString(),
    };
  };

  /** 单个渠道的官方额度查询（api=? 魔搭魔粒 / 其他）。 */
  const fetchChannelQuota = async (channel, key) => {
    if (channel.quota === 'api') {
      try {
        const res = await httpText('https://openrouter.ai/api/v1/key', {
          headers: { authorization: `Bearer ${key}` },
          timeoutMs: QUOTA_TIMEOUT_MS,
          proxy: proxyUrl(),
          allowPartial: true,
        });
        if (res.status >= 200 && res.status < 300) {
          const data = (JSON.parse(res.text) || {}).data || {};
          const f = data.free_model_daily_requests || null;
          quotaByChannel.set(channel.id, f ? { kind: 'requests', used: f.used, limit: f.limit, remaining: f.remaining } : null);
        } else {
          quotaByChannel.set(channel.id, { error: classifyError(res.status, '').message });
        }
      } catch {
        quotaByChannel.set(channel.id, { error: '额度查询失败' });
      }
    } else if (channel.quota === 'magicube') {
      try {
        const res = await httpText(`${channel.siteBase}/openapi/v1/magicubes/balance`, {
          headers: { authorization: `Bearer ${key}` },
          timeoutMs: QUOTA_TIMEOUT_MS,
          proxy: proxyUrl(),
          allowPartial: true,
        });
        let json = null;
        try { json = JSON.parse(res.text); } catch {}
        const data = json && json.data ? json.data : null;
        const available = data && Number.isFinite(Number(data.available_balance)) ? Number(data.available_balance) : null;
        const total = data && Number.isFinite(Number(data.total_balance)) ? Number(data.total_balance) : null;
        if (available !== null) {
          quotaByChannel.set(channel.id, { kind: 'magicube', available, total });
        } else {
          quotaByChannel.set(channel.id, { error: '魔粒余额读取失败' });
        }
      } catch {
        quotaByChannel.set(channel.id, { error: '魔粒余额读取失败' });
      }
    }
  };

  /**
   * 只刷官方额度（不碰目录发现），供胶囊点击 / 切模型 / 每轮对话触发。
   * 返回 { ok, total, failed } —— 全成功才 ok，一条额度接口都没打（无 key）也算失败。
   */
  const refreshQuotaOnly = async () => {
    let total = 0;
    const failed = [];
    for (const channel of CHANNELS) {
      const read = await readKey(ctx, channel.credentialRef);
      if (!read.value || !channel.quota || channel.quota === 'local' || channel.quota === 'none') continue;
      total += 1;
      await fetchChannelQuota(channel, read.value);
      const q = quotaByChannel.get(channel.id);
      if (!q || q.error) failed.push(channel.id);
    }
    lastRefreshAt = new Date().toISOString();
    return { ok: total > 0 && failed.length === 0, total, failed };
  };

  let lastQuotaRefreshAt = 0;
  /** 节流后的配额刷新：每轮对话结束时触发（避免重试每发一枪都打官方接口）。 */
  const triggerQuotaRefresh = () => {
    const now = Date.now();
    if (now - lastQuotaRefreshAt < 10000) return;
    lastQuotaRefreshAt = now;
    refreshQuotaOnly().catch(() => {});
  };

  /** 后台刷新：凭据状态 → 目录 → 额度。 */
  const refreshNetwork = async () => {
    if (refreshing) return;
    refreshing = true;
    try {
      for (const channel of CHANNELS) {
        const read = await readKey(ctx, channel.credentialRef);
        const entry = { ...channelStateOf(channel.id) };
        entry.configured = read.available ? read.value !== '' : null;
        state.channels[channel.id] = entry;

        const baseURL = baseURLOf(channel);
        if (!baseURL || !read.value) {
          discovery.set(channel.id, { at: Date.now(), list: [], error: read.available ? null : '凭据服务未就绪' });
          rebuildCatalogue(channel.id);
          continue;
        }

        // 目录：只有「明确免费」的渠道才动态拉取。
        // OpenRouter 用 `:free` 后缀，是官方明确的免费标记，可放心拉。
        // Gemini / Zhipu / ModelScope / Cloudflare 没有可靠的免费标记（或没有 /models），
        // 一律只用策展清单——宁可少显示，不把无法确认免费的模型混进来。
        const cached = discovery.get(channel.id);
        const fresh = cached && Date.now() - cached.at < DISCOVER_TTL_MS;
        if (channel.discoverable !== true) {
          discovery.set(channel.id, { at: Date.now(), list: [], error: null });
          rebuildCatalogue(channel.id);
        } else if (!fresh) {
          try {
            const list = await discoverModels(baseURL, read.value, {
              freeOnly: true,
              isFree: channel.isFree,
              proxy: proxyUrl(),
            });
            discovery.set(channel.id, { at: Date.now(), list, error: null });
          } catch (e) {
            const reason = e && e.name === 'AbortError' ? '目录请求超时（检查网络/代理）' : (e && e.message) || '目录请求失败';
            discovery.set(channel.id, { at: Date.now(), list: cached ? cached.list : [], error: reason });
          }
          rebuildCatalogue(channel.id);
        }

        // 额度：只有声明了官方接口的渠道才查。
        await fetchChannelQuota(channel, read.value);
      }
      lastRefreshAt = new Date().toISOString();
      await persistChannelState();
      await persistUsage();
    } finally {
      refreshing = false;
    }
  };

  const web = readOptionalService(ctx, 'webServer');
  if (web && typeof web.register === 'function') {
    disposers.push(web.register({
      kind: 'exact',
      path: SNAPSHOT_PATH,
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') { refuseMethod(res); return; }
        // 只读缓存：绝不 await 网络。
        writeJson(res, 200, buildSnapshot(), { 'cache-control': 'no-store' });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: KEY_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const channel = channelById.get(body.channel);
        if (!channel) { writeJson(res, 400, { ok: false, error: 'unknown channel' }); return; }
        const value = String(body.value ?? '').trim();
        if (!value) { writeJson(res, 400, { ok: false, error: 'a key is required' }); return; }
        try {
          await writeKey(ctx, channel.credentialRef, value);
          discovery.delete(channel.id);
          writeJson(res, 200, { ok: true });
          refreshNetwork().catch(() => {});
        } catch (e) {
          writeJson(res, 200, { ok: false, error: (e && e.message) || 'save failed' });
        }
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: KEY_FORGET_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const channel = channelById.get(body.channel);
        if (!channel) { writeJson(res, 400, { ok: false, error: 'unknown channel' }); return; }
        try {
          await forgetKey(ctx, channel.credentialRef);
          writeJson(res, 200, { ok: true });
          refreshNetwork().catch(() => {});
        } catch (e) {
          writeJson(res, 200, { ok: false, error: (e && e.message) || 'forget failed' });
        }
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: CHANNEL_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const channel = channelById.get(body.channel);
        if (!channel) { writeJson(res, 400, { ok: false, error: 'unknown channel' }); return; }
        state.channels[channel.id] = { ...channelStateOf(channel.id), enabled: body.enabled !== false };
        await persistChannelState();
        try { ctx.emit && ctx.emit('llm/models-updated', PROVIDER_ID); } catch {}
        writeJson(res, 200, { ok: true });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: MODELS_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const channel = channelById.get(body.channel);
        if (!channel) { writeJson(res, 400, { ok: false, error: 'unknown channel' }); return; }
        const selected = Array.isArray(body.selected)
          ? body.selected.filter((id) => typeof id === 'string' && id.length > 0)
          : channel.models.map((m) => m.id);
        state.channels[channel.id] = { ...channelStateOf(channel.id), selected };
        await persistChannelState();
        try { ctx.emit && ctx.emit('llm/models-updated', PROVIDER_ID); } catch {}
        writeJson(res, 200, { ok: true, selected });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: UNBLOCK_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const changed = clearUnavailable(
          typeof body.channel === 'string' ? body.channel : null,
          typeof body.model === 'string' ? body.model : null,
        );
        try { ctx.emit && ctx.emit('llm/models-updated', PROVIDER_ID); } catch {}
        writeJson(res, 200, { ok: true, changed });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: ORDER_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const wanted = Array.isArray(body.order) ? body.order.filter((id) => channelById.has(id)) : [];
        if (wanted.length === 0) { writeJson(res, 400, { ok: false, error: 'empty order' }); return; }
        const dedup = [...new Set(wanted)];
        for (const c of CHANNELS) if (!dedup.includes(c.id)) dedup.push(c.id);
        state.order = dedup;
        await persistChannelState();
        try { ctx.emit && ctx.emit('llm/models-updated', PROVIDER_ID); } catch {}
        writeJson(res, 200, { ok: true, order: state.order });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: ACCOUNT_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const value = String(body.cloudflareAccountId ?? '').trim();
        // 空值 = 保持现状（面板输入框留空只代表「没改」，不代表要清掉）。
        if (value === '') {
          writeJson(res, 200, { ok: true });
          return;
        }
        if (!/^[A-Za-z0-9]{16,64}$/.test(value)) {
          writeJson(res, 400, { ok: false, error: 'account id 格式不对（应为 16–64 位字母数字）' });
          return;
        }
        state.cloudflareAccountId = value;
        await persistChannelState();
        writeJson(res, 200, { ok: true });
        refreshNetwork().catch(() => {});
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: PROXY_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        // 空字符串 = 清空（回到环境变量/直连）；非空必须是 http://host:port
        const raw = String(body.proxyUrl ?? '').trim();
        if (raw !== '') {
          let u = null;
          try { u = new URL(raw); } catch {}
          if (!u || !/^https?:$/.test(u.protocol) || !u.hostname) {
            writeJson(res, 400, { ok: false, error: '代理地址格式应为 http://127.0.0.1:7897' });
            return;
          }
        }
        state.proxyUrl = raw;
        agentCache.clear(); // 换代理后必须丢弃旧连接
        await persistChannelState();
        writeJson(res, 200, { ok: true, proxyUrl: proxyUrl(), fromEnv: Boolean(resolveProxyUrl('')) });
        // 代理变了，之前因网络失败而空着的目录值得立刻重试。
        discovery.clear();
        refreshNetwork().catch(() => {});
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: REFRESH_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        discovery.clear();
        writeJson(res, 200, { ok: true, started: true });
        refreshNetwork().catch(() => {});
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: PROBE_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        const body = await readJsonBodyOr400(req, res);
        if (!body) return;
        const channel = channelById.get(body.channel);
        if (!channel) { writeJson(res, 400, { ok: false, error: 'unknown channel' }); return; }
        const read = await readKey(ctx, channel.credentialRef);
        if (!read.value) { writeJson(res, 200, { ok: false, valid: false, message: '未配置 API Key' }); return; }
        const baseURL = baseURLOf(channel);
        if (!baseURL) { writeJson(res, 200, { ok: false, valid: false, message: '端点未接通（缺 Account ID）' }); return; }
        const r = await probeChannel(channel, read.value, baseURL);
        writeJson(res, 200, r, { 'cache-control': 'no-store' });
      },
    }));

    disposers.push(web.register({
      kind: 'exact',
      path: QUOTA_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') { refuseMethod(res); return; }
        // 显式「刷新额度」：等查询完成再回，让胶囊点击 / 切模型后能立刻读到新值。
        const r = await refreshQuotaOnly();
        writeJson(res, 200, { ok: r.ok, at: lastRefreshAt, total: r.total, failed: r.failed }, { 'cache-control': 'no-store' });
      },
    }));
  }

  ctx.effect(() => {
    (async () => {
      const usage = await readState(ctx, 'usage.json');
      if (usage && usage.counts) state.counts = ensureToday(usage.counts);
      if (usage && Array.isArray(usage.events)) state.events = usage.events;
      const chans = await readState(ctx, 'channels.json');
      if (chans) {
        if (chans.channels && typeof chans.channels === 'object') state.channels = chans.channels;
        // 顺序迁移：旧版本持久化的是旧默认序，与当前 DEFAULT_ORDER 不符时按新默认重排。
        // 用户手动拖过的顺序（含与旧默认不同）会被保留；已下线渠道（如曾经的 groq）自动剔除。
        if (Array.isArray(chans.order)) {
          const OLD_DEFAULT = ['openrouter', 'gemini', 'cloudflare', 'zhipu', 'modelscope', 'modelscope-intl'];
          const V080_DEFAULT = ['modelscope', 'modelscope-intl', 'groq', 'openrouter', 'cloudflare', 'zhipu', 'gemini'];
          const same = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
          const isLegacyDefault = same(chans.order, OLD_DEFAULT) || same(chans.order, V080_DEFAULT) || same(chans.order, DEFAULT_ORDER);
          state.order = isLegacyDefault ? [...DEFAULT_ORDER] : chans.order.filter((id) => channelById.has(id));
        }
        if (typeof chans.cloudflareAccountId === 'string') state.cloudflareAccountId = chans.cloudflareAccountId;
        if (typeof chans.proxyUrl === 'string') state.proxyUrl = chans.proxyUrl;
      }
      // 已剔除模型：必须在 refreshNetwork 之前载入，否则首轮目录会把死模型又加回来。
      // 与预置清单合并（预置项不会被文件覆盖掉）。
      const dead = await readState(ctx, 'unavailable.json');
      if (dead && dead.unavailable && typeof dead.unavailable === 'object') {
        for (const [channelId, map] of Object.entries(dead.unavailable)) {
          if (!map || typeof map !== 'object') continue;
          state.unavailable[channelId] = { ...(state.unavailable[channelId] || {}), ...map };
        }
        for (const channel of CHANNELS) rebuildCatalogue(channel.id);
      }
      refreshNetwork().catch(() => {});
    })();

    const poller = setInterval(() => { refreshNetwork().catch(() => {}); }, settings.pollSeconds * 1000);

    // 跨日归零：到本地 0 点把本机计数与错误事件清空并落盘，再重新排下一次。
    let midnight = null;
    const scheduleMidnight = () => {
      midnight = setTimeout(() => {
        state.counts = { date: localDate(), byChannel: {}, tokenByChannel: {} };
        state.events = [];
        persistUsage().catch(() => {});
        scheduleMidnight();
      }, msUntilMidnight());
    };
    scheduleMidnight();

    return () => {
      clearInterval(poller);
      if (midnight) clearTimeout(midnight);
      for (const d of disposers.splice(0)) { try { d(); } catch {} }
    };
  });
}