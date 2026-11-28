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
| `--quality` | 不传 | `low` / `medium` / `high` / `auto` |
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

以下为对上游逐模型实测的结果（文生图；✅=稳定支持，⚠️=概率性，❌=上游明确返回 400）：

| 能力 | gpt-image-2 | gpt-image-2.5（含 flare / sunburst） | gpt-image-2.6（含 flare / sunburst） |
|---|---|---|---|
| PNG | ✅ | ✅ | ✅ |
| JPEG | ✅ | ⚠️ 约 1/4 | ✅（个别版本偶尔退化） |
| WebP | ✅ | ⚠️ 约 3/4 | ⚠️ 经常退化成 PNG |
| **GIF 动图** | ✅ | ❌ | ✅ |
| **SVG 矢量图** | ❌（基本 400） | ❌ | ⚠️ 约一半成功，其余退化成 PNG |
| 透明背景 PNG | ✅ | ✅ | ✅ |
| `--quality`、2048x2048、3840x2160 | ✅ | ✅ | ✅ |

- **GIF**：文生、图生（传 `--image`）都支持。脚本自动 `size=auto`，并在提示词前补上 `Generate an animated GIF:`——实测提示词里明确写"animated GIF"时成功率接近 100%，只描述"循环动画"时大约只有三分之一。
- **SVG**：仅文生，传 `--image` 会被拒绝（上游返回 PNG）；画面越简单（图标、Logo、几何图形）越容易成功。
- **会静默退化**：jpeg / webp / gif / svg 上游有时会返回 PNG 且**照样计费**。脚本会校验文件头，不符就自动重试（最多 3 次，每次计费 0.006），3 次都不对时按实际格式保存并给出警告，扩展名随之修正。
- **不支持的组合在本地直接拒绝**（gif+2.5、svg+非 2.6、svg+`--image`、透明背景+jpeg），不会发请求、不会扣费。
- 用户要 GIF/SVG 时，没指定模型就用默认 `gpt-image-2.6`。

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
