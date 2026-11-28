# GPT-Image Sync Skill

A skill for AI coding agents (Claude Code, Codex, etc.) that generates images through the Nange AI **OpenAI-compatible synchronous** endpoint `POST /v1/images/generations`.

- One request returns the image directly — no task polling.
- Models: `gpt-image-2`, `gpt-image-2.5`, `gpt-image-2.5-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2.6`, `gpt-image-2.6-flare`, `gpt-image-2.6-sunburst`.
- Flat price per image, independent of size and model.
- Text-to-image **and image-to-image / editing** (`POST /v1/images/edits`, reference images and masks) at the same flat price. Also supports **animated GIF** (text-to-GIF and image-to-GIF), **SVG** (text only), JPEG/WebP output and transparent background.

## Installation

Send this to your AI agent:

```
帮我安装 https://github.com/xiaonan0527/images-sync-gen/blob/main/README.md 这个 skill，并生成一张图片
```

Or manually clone:

```bash
git clone https://github.com/xiaonan0527/images-sync-gen.git gpt-image-sync
```

## Setup Instructions (for the agent)

### Step 1: Check Node.js

Run `node -v`. If it fails (or is older than 18), ask the user to install Node.js from https://nodejs.org/.

### Step 2: Check API Key

**Option A: Environment variable (recommended)**

```bash
export NANGE_IMAGE_KEY="your-api-key-here"
```

**Option B: Config file** `~/.nange-ai/config.json`

This file is shared by several Nange skills. **Merge** the key in — do not overwrite the file with `echo >`, or you will delete the `api_key` the other skills rely on:

```bash
node -e "const fs=require('fs'),path=require('path'),p=path.join(require('os').homedir(),'.nange-ai','config.json');fs.mkdirSync(path.dirname(p),{recursive:true});let c={};try{c=JSON.parse(fs.readFileSync(p,'utf8'))}catch(e){};c.image_key=process.argv[1];fs.writeFileSync(p,JSON.stringify(c,null,2))" "PASTE_YOUR_KEY_HERE"
```

Create the key at https://api.nange-ai.com/keys and choose the **GPT-生图** group.

> This key belongs to a different group from `NANGE_API_KEY` used by `gpt-image-25` / `gpt-image-26-ext`. They are not interchangeable.

### Step 3: Generate

```bash
node scripts/generate.js --prompt "a red apple on a white background" --out ./apple.png
```

| Option | Default | Description |
|---|---|---|
| `--prompt` | (required) | Prompt text |
| `--model` | `gpt-image-2.6` | One of the 7 models above (`--list-models` prints them) |
| `--size` | `1024x1024` | `WIDTHxHEIGHT`, or alias `1k`, `2k`, `square`, `landscape` (1536x1024), `portrait` (1024x1536) |
| `--n` | `1` | Images per request, max 4. Multiple files get `-1`, `-2` suffixes |
| `--out` | `./output.<format>` | Output path; the extension is corrected to the real returned format |
| `--format` | `png` | `png`, `jpeg`, `webp`, `gif`, `svg` (see the support table below) |
| `--quality` | none | `low` / `medium` / `high` / `auto` |
| `--background` | none | `transparent` / `opaque` / `auto` (transparent needs `--format png` or `webp`) |
| `--image` | none | Reference / source image (local path or http(s) URL; png/jpg/webp). Repeatable, up to 16. Switches to the edits endpoint |
| `--mask` | none | Inpainting mask (PNG, transparent area = region to change). Requires `--image` |

Image-to-image / editing examples:

```bash
node scripts/generate.js --prompt "replace the background with snowy mountains" --image ./photo.png --out ./edited.png
node scripts/generate.js --prompt "combine these items into one gift-box poster" --image ./a.png --image ./b.png --out ./gift.png
node scripts/generate.js --prompt "make the sky a sunset" --image ./photo.png --mask ./mask.png --out ./edited.png
```

The script prints the absolute path of every saved image to stdout.

Verified sizes: `1024x1024`, `1536x1024`, `2048x2048`, `3840x2160`. Other sizes are passed through as-is.

### Output formats per model (measured against the upstream)

✅ stable, ⚠️ probabilistic (the upstream may silently fall back to PNG and still bill), ❌ HTTP 400 `... output is not enabled for this image model`.

| Capability | gpt-image-2 | gpt-image-2.5 (+flare/sunburst) | gpt-image-2.6 (+flare/sunburst) |
|---|---|---|---|
| PNG | ✅ | ✅ | ✅ |
| JPEG | ✅ | ⚠️ ~1/4 | ✅ (occasional fallback on some variants) |
| WebP | ✅ | ⚠️ ~3/4 | ⚠️ often falls back to PNG |
| GIF (animated) | ✅ | ❌ | ✅ |
| SVG (vector, text-to-image only) | ❌ (almost always 400) | ❌ | ⚠️ ~half succeed |
| Transparent PNG | ✅ | ✅ | ✅ |

Notes:

- **GIF** works for text-to-GIF and image-to-GIF (`--image`). The script sets `size=auto` and prefixes the prompt with `Generate an animated GIF:` — the upstream only reliably animates when the prompt explicitly asks for an animated GIF.
- **SVG** is text-to-image only; `--image` is rejected. Simple subjects (icons, logos, geometric shapes) succeed more often.
- For `jpeg` / `webp` / `gif` / `svg` the script checks the file header and retries up to 3 times if the upstream returned a different format (each attempt is billed). If it still fails, the file is saved with its real extension and a warning is printed.
- Unsupported combinations (gif on 2.5, svg on non-2.6 models, svg with `--image`, transparent jpeg) are rejected locally without sending a request.

```bash
node scripts/generate.js --prompt "a puppy wagging its tail" --format gif --out ./puppy.gif
node scripts/generate.js --prompt "flat logo of a mountain and sun, two colors" --format svg --out ./logo.svg
node scripts/generate.js --prompt "a red apple, isolated" --background transparent --out ./apple.png
node scripts/generate.js --prompt "make the square pulse with a glow" --image ./ref.png --format gif --out ./pulse.gif
```

## Environment variables

| Variable | Description |
|---|---|
| `NANGE_IMAGE_KEY` | API key (takes precedence over the config file) |
| `NANGE_BASE_URL` | Override the API base URL (default `https://api.nange-ai.com`) |
