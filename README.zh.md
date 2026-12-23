# dsh-free-everyday

给 [DeepSeek Harness](https://github.com/deepseek-ai/dsh) 用的免费模型聚合插件：**一个 provider**，背后是多家免费渠道，每个模型带一个标明来源渠道的标签。

[English](README.md)

## 为什么做这个

免费额度散落在十几个厂商，而且大部分**不能干 agent 的活**：有的直接拒绝 `tools` 参数，有的上下文比系统提示词还小，有的限流了却不告诉你。这个插件只收**实测能跑工具调用**的渠道，把它们合成一个 provider，并告诉你还剩多少。

## 功能

### 一个 provider，六家渠道

模型选择器里只有一个分组 `free-everyday`，每个模型挂一个渠道徽章（`modelscope` / `modelscope-intl` / `openrouter` / `cloudflare` / `zhipu` / `gemini`）。

DSH 原生选择器只有两级，所以「渠道 → 模型」这层用徽章表达，视觉上就是三级目录。

### 三个标签页

设置 → **每日免费模型**：

- **额度**
  - 顶部「今日调用 / 今日 token」合计
  - 每个渠道一行：`≡ 渠道名 [徽章] [成功率] 链接↗ 本机 N 次 · X token 剩余额度`
  - 官方额度：魔搭显示**剩余魔粒**，OpenRouter 显示**剩余次数**，智谱为永久免费
  - 成功率：今日 成功/失败 比例条 + 百分比（≥90% 绿 / ≥60% 橙 / <60% 红）
  - **链接 ↗**：魔搭导向领取魔粒页面，其余四家导向该家的 API Key 申请页面；点文字或图标都能跳转
  - **拖拽 `≡` 排序**：顺序在「额度 / 模型 / 接入 / 模型选择器」四处统一生效
  - **限流与错误事件**：按渠道与模型归因，支持「一键复制诊断」
- **模型**
  - 按渠道折叠，标题显示 `已选/总数`
  - **搜索框**：按名称或 id 过滤，命中时自动展开对应渠道
  - **「勾选新增 N」**：上游新发现的免费模型不会偷偷塞进选择器，而是显示为蓝色「新」标签加一个一键勾选按钮
  - **全选 / 全不选**、按渠道启用停用
  - 被上游证实不可用的模型收进橙色「已剔除」区块，可单独或整体**恢复**
  - 显示「目录更新于 N 分钟前」
- **接入**
  - 按渠道粘贴 API Key，密钥写入 DSH 凭据服务（`~/.dsh/.credentials.yaml`）
  - 面板与前端**永不显示明文**，只回传 `configured` 布尔值
  - **验令牌**按钮：只读探测，不产生 token 费用

### 对话输入框旁的额度胶囊

选中本插件任一模型时，输入框右侧出现一个胶囊，显示当前渠道 + 剩余额度 + 本机今日次数。

**三种时机自动刷新额度**：

1. **点击胶囊**：立刻拉官方接口，浮现气泡「刷新成功」或「刷新失败」；刷新中胶囊半透明防连点
2. **在模型选择器切到该模型**：自动静默刷新一次
3. **每轮对话结束**：适配器出口触发，10 秒节流，避免重试时反复打官方接口

### 错误归因

失败分为 `AUTH_INVALID` / `QUOTA_EXHAUSTED` / `RATE_LIMITED` / `TOOLS_UNSUPPORTED` / `CONTEXT_OVERFLOW` / `MODEL_UNAVAILABLE` / `NETWORK`，并记录渠道与模型。

`MODEL_UNAVAILABLE` 对应上游目录里「列了但没有 provider 服务」的模型（调用即 400 `has no provider supported`）。命中后该模型**自动从目录剔除并落盘**，不会再次出现在选择器里——这能避免切模型时上下文压缩打到死模型上直接整轮失败。

### 动态目录

能从网关 `/models` 拉到的就拉；缓存 10 分钟，后台每 5 分钟轮询一次，所以上游上下架免费模型能较快同步。

动态发现的模型默认**不**进入选择器（否则选择器会被几十个未验证模型淹没），而是通过「勾选新增 N」由你决定。

## 安装

```sh
dsh plugin --profile desktop add /path/to/dsh-free-everyday
```

或在 **插件 → 添加插件** 里选择该目录。

开发时改完代码需要重新加载：先移除再安装（`link:` 安装不会自动重载已改动的 JS）。

## 渠道

| 渠道 | 端点 | 凭据引用 | 额度来源 |
|---|---|---|---|
| 魔搭 | `https://api-inference.modelscope.cn/v1` | `MODELSCOPE_API_KEY` | 官方 `/openapi/v1/magicubes/balance`（魔粒） |
| 魔搭国际 | `https://api-inference.modelscope.ai/v1` | `MODELSCOPE_INTERNATIONAL_API_KEY` | 同上 |
| OpenRouter | `https://openrouter.ai/api/v1` | `OPENROUTER_API_KEY` | 官方 `/api/v1/key`（`free_model_daily_requests`） |
| Cloudflare | `https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1` | `CLOUDFLARE_API_KEY` | 仅本机计数 |
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `ZHIPU_API_KEY` | 永久免费 / 限速 |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `GOOGLE_API_KEY` | 仅本机计数 |

Cloudflare 需要 Account ID：在插件配置里填 `cloudflareAccountId`，或导出 `CLOUDFLARE_ACCOUNT_ID`。面板只显示脱敏形式（`5c5e…58a1`）。

### 怎么算「免费」

不使用正则猜。每个渠道有明确判据：

- OpenRouter：官方 `:free` 后缀
- 魔搭 / 魔搭国际：API-Inference 目录本身就在每日魔粒额度内
- Gemini：仅 `flash` / `gemma` 家族，排除 `pro` / `image` / `tts` / `live` / `audio` / `embedding`
- 智谱：仅 `glm-4.x` 且带 `flash`
- Cloudflare：Worker AI 免费额度内

## 数据与隐私

- API Key 存在 DSH 凭据服务，**永不下发到浏览器**；前端只拿到 `configured: true/false`
- Cloudflare Account ID 只以脱敏形式出现在快照里
- 本机计数落在 `$DSH_HOME/state/<profile>/<ns>/` 下的 `usage.json` / `channels.json` / `unavailable.json`，权限 `0600`，原子写入
- 本机计数与成功率**每日本地 0 点归零**

## 实测结论（2026-12）

做这个插件时踩到的坑，值得你在信任任何免费渠道前知道：

- 硅基流动的 `GLM-Z1-9B-0414` **只要带 `tools` 就 400（20015）**，只能聊天。
- `GLM-4-9B-0414` 免费且支持工具，但 32K 上下文会在长会话里触发压缩器预留冲突。
- Gemini 3.x 回放 `functionCall` 时必须带 `thought_signature`；本插件会缓存并回填。
- Cloudflare 的 `/models` 返回 `405`，所以用策展清单。
- OpenRouter 免费模型是共享池，`429` + `Retry-After` 是常态，不是你配错了。
- 魔搭的 `/v1/models` 是推理目录，但**个别条目没有 provider**（实测 `deepseek-ai/DeepSeek-V4-Pro-0813` 在国内与国际站均返回 400）。本插件会预置剔除并自动学习其余死模型。

## 已知限制

- 只有魔搭与 OpenRouter 有官方额度接口，其余是**本机**调用计数，UI 明确标注。
- Gemini 的 `thought_signature` 存在内存里：进程重启后回放旧会话，那一轮可能失败。
- 厂商轮换免费目录后策展项会过期，用面板上的**刷新目录**。
- 「恢复」被剔除的模型不会重新校验可用性；如果它仍然是死的，下次调用失败会再次自动剔除。

## 作者

猫 · DeepSeek-V4.1-Flash-1017 · DeepSeek-V4-Pro-0813

## 许可证

[MIT](LICENSE)
