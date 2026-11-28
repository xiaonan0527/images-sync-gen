---
name: gpt-image-sync
description: 通过 Nange AI 的 OpenAI 兼容同步接口生成图片，一次请求直接返回图片、无需轮询，支持 gpt-image-2 / 2.5 / 2.6 全系列（含 flare、sunburst 版本），每张固定价、不分尺寸与模型。当用户说"生图"、"画图"、"生成图片"、"帮我画"、"gpt-image"、"同步生图"、"快速出图"、"便宜生图"、"用 2.6 画"、"用 flare 画"、"用 sunburst 画"等涉及 AI 文生图的请求时触发此技能。首次使用会引导配置 API Key，后续直接生成。
---

# GPT-Image 同步生图

调用 Nange AI 的 `POST /v1/images/generations`（OpenAI 兼容格式）。**同步返回**：请求结束就拿到图片，脚本自动下载到本地。每张图固定价格，和尺寸、模型无关。

仅支持**文生图**。需要图生图、GIF/SVG 输出时，改用 `gpt-image-25` / `gpt-image-26-ext` 这两个异步 skill。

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
| `--out` | `./output.png` | 保存路径，目录不存在会自动创建 |

脚本把每张图的本地绝对路径逐行输出到 stdout，将路径展示给用户即可。

## 选择参数

- 用户没特别要求：直接用默认值（`gpt-image-2.6`，1024x1024）。
- 用户说"2.5"/"2"：对应 `gpt-image-2.5` / `gpt-image-2`。
- 用户说"flare"/"快速"：选对应版本的 `-flare`；说"sunburst"/"精细"：选 `-sunburst`。
- 横版/宽屏 → `--size landscape`；高清 → `--size 2k`。
- 已实测可用的尺寸：`1024x1024`、`1536x1024`、`2048x2048`。其余尺寸原样透传，是否支持以服务端返回为准。
- 价格与尺寸、模型无关，不需要为省钱降低尺寸。

## 提示词

按用户给的描述直接使用，不自动扩写、不追加"no watermark"之类默认排除项。用户要求渲染文字时，把文案放进引号并说明位置。

## 常见错误

| 现象 | 处理 |
|---|---|
| `未找到生图 API Key` | 按"前置检查"配置 Key |
| HTTP 401/403 | Key 无效，或没有绑定到「GPT-生图」分组 |
| HTTP 402 / 余额不足 | 到 https://api.nange-ai.com 充值 |
| `not supported by any configured account` | 模型名不在上述 7 个里 |
| 请求超时 | 单张通常 20 秒左右；超过 180 秒会超时，重试即可 |
