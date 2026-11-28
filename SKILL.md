---
name: gpt-image-sync
description: 通过 Nange AI 的 OpenAI 兼容同步接口生成图片，一次请求直接返回图片、无需轮询，支持 gpt-image-2 / 2.5 / 2.6 全系列（含 flare、sunburst 版本），每张固定价、不分尺寸与模型。当用户说"生图"、"画图"、"生成图片"、"帮我画"、"gpt-image"、"同步生图"、"快速出图"、"便宜生图"、"用 2.6 画"、"用 flare 画"、"用 sunburst 画"等涉及 AI 文生图的请求，以及"图生图"、"改图"、"修改这张图"、"参考这张图画"、"局部重绘"、"换背景"、"风格转换"、"垫图"等基于已有图片生成/修改图片的请求，以及"GIF"、"动图"、"表情包动图"、"SVG"、"矢量图"、"透明背景"、"抠图"等特殊输出格式的请求时触发此技能。首次使用会引导配置 API Key，后续直接生成。
---

# GPT-Image 同步生图

调用 Nange AI 的 `POST /v1/images/generations`（OpenAI 兼容格式）。**同步返回**：请求结束就拿到图片，脚本自动下载到本地。每张图固定价格，和尺寸、模型无关。

同时支持**文生图**和**图生图/改图**：传了 `--image` 就走 `POST /v1/images/edits`（参考图、修改图、局部重绘），价格与文生图相同。还支持 **GIF 动图**（文生/图生）、**SVG 矢量图**（仅文生）、JPEG/WebP 输出和透明背景，见下方「输出格式与模型支持」。

## 前置检查

每次触发时按顺序检查：

1. `node -v`。失败则提示用户安装 Node.js 18+：https://nodejs.org/
2. 检查 API Key：环境变量 `NANGE_IMAGE_KEY`，或 `~/.nange-ai/config.json` 里的 `image_key` 字段。都没有时引导配置：

   ```bash
   export NANGE_IMAGE_KEY="这里粘贴你的Key"
   ```

   或写入配置文件。该文件被多个 Nange skill 共用，**必须合并写入，禁止用 `echo > config.json` 覆盖**，否则会删掉其他 skill 的 `api_key`：

   ```bash
   node -e "const fs=require('fs'),path=require('path'),p=path.join(require('os').homedir(),'.nange-ai','config.json');fs.mkdirSync(path.dirname(p),{recursive:true});let c={};try{c=JSON.parse(fs.readFileSync(p,'utf8'))}catch(e){};c.image_key=process.argv[1];fs.writeFileSync(p,JSON.stringify(c,null,2))" "这里粘贴你的Key"
   ```

   Key 在 https://api.nange-ai.com/keys 创建，分组选 **GPT-生图**。

> 这个 Key 和 `gpt-image-25` / `gpt-image-26-ext` 用的 `NANGE_API_KEY` 属于不同分组，不能混用。

## 生成

```bash
node "$SKILL_DIR/scripts/generate.js" \
  --prompt "用户的提示词" \
  --out "./output.png"
```

可选参数：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--model` | `gpt-image-2.6` | `gpt-image-2`、`gpt-image-2.5`、`gpt-image-2.5-flare`、`gpt-image-2.5-sunburst`、`gpt-image-2.6`、`gpt-image-2.6-flare`、`gpt-image-2.6-sunburst` |
| `--size` | `1024x1024` | `宽x高`，或别名 `1k`、`2k`、`square`、`landscape`（1536x1024）、`portrait`（1024x1536） |
| `--n` | `1` | 一次生成张数，最多 4。多张时文件名自动加 `-1`、`-2` |
| `--out` | `./output.<格式>` | 保存路径，目录不存在会自动创建；扩展名会按实际返回的格式自动修正 |
| `--format` | `png` | `png`、`jpeg`、`webp`、`gif`、`svg`，支持范围见下表 |
| `--quality` | 不传 | `low` / `medium` / `high` / `xhigh` / `max` / `auto`（xhigh、max 官方仅 2.5 / 2.6 系列支持） |
| `--background` | 不传 | `transparent` / `opaque` / `auto`；透明需配合 `--format png`（或 webp） |
| `--image` | 无 | 参考图/待修改图，本地路径或 http(s) 链接（png/jpg/webp），**可重复**，最多 16 张。传入后自动改走改图接口 |
| `--mask` | 无 | 局部重绘蒙版（PNG，透明区域=要修改的部分），必须和 `--image` 一起用 |

## 图生图 / 改图

```bash
# 修改一张图
node "$SKILL_DIR/scripts/generate.js" --prompt "把背景换成雪山，主体不变" --image ./photo.png --out ./edited.png

# 多张参考图合成（例如把几件商品放进同一张图）
node "$SKILL_DIR/scripts/generate.js" --prompt "把这些商品摆在木桌上做成礼盒海报" --image ./a.png --image ./b.png --out ./gift.png

# 局部重绘：mask 中透明的区域会被重新生成
node "$SKILL_DIR/scripts/generate.js" --prompt "天空改成晚霞" --image ./photo.png --mask ./mask.png --out ./edited.png
```

- 提示词里明确写"保持什么不变、改什么"，效果比泛泛描述好。
- 脚本始终把 `--size` 传给服务端（默认 `1024x1024`），不会自动沿用原图尺寸；想保持原图比例就按原图比例指定 `--size`，实际输出尺寸以上游返回为准。
- 改图每张价格与文生图相同。

脚本把每张图的本地绝对路径逐行输出到 stdout，将路径展示给用户即可。

## 输出格式与模型支持

### 官方文档怎么说（OpenAI 官方 Image API 文档）

| 能力 | gpt-image-2（官方已弃用） | gpt-image-2.5-flare / sunburst | gpt-image-2.6-flare / sunburst |
|---|---|---|---|
| PNG / JPEG / WebP | ✅ | ✅ | ✅ |
| 透明背景（png / webp） | ✅ | ✅ | ✅（SVG 也支持透明） |
| quality | low / medium / high | + xhigh / max | + xhigh / max |
| 自定义尺寸 | 见官方 | 见官方（>2560x1440 为实验性） | 宽高均为 16 的倍数、比例 1:3~3:1、单边 ≤3840、总像素 655,360~8,294,400 |
| **GIF 动图**（generations 和 edits 都支持） | 文档未列出 | 文档未列出 | ✅ |
| **SVG**（仅 generations，**edits 不支持**，要求 n=1） | 文档未列出 | 文档未列出 | ✅ |
| `complexity`、`markup` 改图 | — | — | ✅ |

注意：官方模型名只有 `-flare` / `-sunburst` 两个版本，**不带后缀的 `gpt-image-2.5` / `gpt-image-2.6` 是这个上游自己的别名**，不是官方模型名。

### 这个上游实测到的偏差

- **GIF**：gpt-image-2.6 系列稳定；`gpt-image-2` 实测也能出 GIF（官方文档没有，属上游行为，不保证长期可用）；2.5 系列返回 400 `GIF output is not enabled for this image model`。
- **SVG**：2.5 系列和 `gpt-image-2` 基本 400；2.6 系列**概率性成功**（见下）。
- **`frame_count`、`frame_duration_ms`、`output_compression` 上游不生效**：传 4 帧/100ms 或 16 帧/50ms，返回的始终是默认 9 帧、200ms；jpeg 压缩 20 和 100 文件大小几乎一样。所以脚本没有提供这些开关。
- GIF 指定 `size=512x512` 曾导致 524 超时，脚本固定用 `size=auto`。
- `quality=xhigh/max`、`moderation` 上游不报错（`xhigh/max` 官方只对 2.5/2.6 开放，`gpt-image-2` 上虽被接受，效果不保证）。
- **`n` 上限是 4**（官方是 10）：`n≥5` 上游返回 422/400，经网关会变成 502 `Upstream request failed`。`n=4` 实测返回 4 张，按 4 张计费（0.024）。脚本 `--n` 上限即为 4。
- **`complexity` 无效**：low / medium / high / 不传，输出 token 和耗时都一样，所以脚本没提供该开关。
- **`markup`（标注图改图）无效**：字段会被接受，但不会用来定位——把圆圈画在左上角、提示词说"放在圈出的区域"，3 次结果气球都出现在画面中上部。要指定修改位置请用 `--mask`，或在提示词里直接写位置。
- **自定义尺寸不遵守官方规则，输出尺寸也不精确**：`1024x1024`→1254x1254，`1536x864` 和 `1280x720` 都→1672x941，不是 16 倍数的 `1000x1000`→1254x1254，`3840x1024`→3840x1396（比例被改），超过官方上限的 `4096x2304` 也照常出图；`512x512`、`2880x2880`、`3840x2160` 基本按请求输出。需要精确尺寸请自行后处理，不要依赖 `--size` 控制像素。

### 为什么会"退化"、为什么只有一部分成功

jpeg / webp / svg 在 2.6 系列上时好时坏，**不是模型能力问题，也不是网关问题**，而是上游同一个模型名后面有**两条后端路径**，每次请求随机落到其中一条：

| | 支持格式的路径 | 不支持格式的路径 |
|---|---|---|
| 返回形式 | `b64_json`（SVG 带 `mime_type`） | `url` |
| 响应里的 `output_format` 字段 | 没有 | 固定回显 `png` |
| 结果 | 真 GIF / SVG / JPEG / WebP | 把请求的格式静默改成 PNG，**照样计费** |

实测同一请求重复 10 次：webp 在 `gpt-image-2.6-flare` 上 10/10 落到"不支持"路径；SVG 在 `gpt-image-2.6-sunburst` 上 3/10 落到"支持"路径。`gpt-image-2` 的 jpeg / webp / gif 则 4/4 稳定，说明它背后基本只有"支持"那条路径。

因此：

- **GIF 用文生/图生都可以**（图生传 `--image`），脚本自动补 `Generate an animated GIF:` 前缀并用 `size=auto`；
- **SVG 仅文生**，`--n` 必须为 1，不能带 `--image`；画面越简单越容易成功；
- **jpeg / webp / gif / svg 遇到退化时脚本会校验文件头并自动重试**（最多 3 次，每次计费 0.006），3 次都不对则按实际格式保存、修正扩展名并给出警告；
- 想要稳定拿到 jpeg / webp，优先用 `gpt-image-2`。
- **不支持的组合在本地直接拒绝**（gif+2.5、svg+非 2.6、svg+`--image`、svg+n>1、透明背景+jpeg），不发请求、不扣费。

## 选择参数

- 用户没特别要求：直接用默认值（`gpt-image-2.6`，1024x1024）。
- 用户说"2.5"/"2"：对应 `gpt-image-2.5` / `gpt-image-2`。
- 用户说"flare"/"快速"：选对应版本的 `-flare`；说"sunburst"/"精细"：选 `-sunburst`。
- 横版/宽屏 → `--size landscape`；高清 → `--size 2k`。
- 已实测可用的尺寸：`1024x1024`、`1536x1024`、`2048x2048`。其余尺寸原样透传，是否支持以服务端返回为准。
- 价格与尺寸、模型无关，不需要为省钱降低尺寸。
- 用户说"动图"/"GIF"/"表情包" → `--format gif`；"矢量图"/"SVG"/"Logo 矢量" → `--format svg`；"透明背景"/"抠图"/"PNG 素材" → `--background transparent`。
- 4K 可直接传 `--size 3840x2160`（实测返回 3840x2160/2161）。

## 提示词

按用户给的描述直接使用，不自动扩写、不追加"no watermark"之类默认排除项。用户要求渲染文字时，把文案放进引号并说明位置。

## 常见错误

| 现象 | 处理 |
|---|---|
| `未找到生图 API Key` | 按"前置检查"配置 Key |
| HTTP 401/403 | Key 无效，或没有绑定到「GPT-生图」分组 |
| HTTP 402 / 余额不足 | 到 https://api.nange-ai.com 充值 |
| `not supported by any configured account` | 模型名不在上述 7 个里 |
| 400 `... output is not enabled for this image model` | 该模型不支持这个输出格式，参考上方支持表换模型 |
| 提示"上游本次返回的是 png" | 上游把 gif/svg/jpeg/webp 静默退化成了 PNG，脚本会自动重试；仍失败就换个更简单的提示词或换模型 |
| HTTP 429 `Concurrency limit exceeded` | 同一用户并发过高，降低并发，重试即可 |
| HTTP 502 `Upstream service temporarily unavailable` | 上游偶发故障，稍后重试 |
| HTTP 404（使用 `--image` 时） | 服务端尚未升级到支持 `/v1/images/edits` 的版本，联系管理员 |
| 参考图不存在 / 无法识别图片格式 | 检查路径；仅支持 png/jpg/webp，单张不超过 50MB |
| 请求超时 | 单张通常 20 秒左右；超过 180 秒会超时，重试即可 |
