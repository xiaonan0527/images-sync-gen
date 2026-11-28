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
| `--quality` | none | `low` / `medium` / `high` / `xhigh` / `max` / `auto` (xhigh/max: officially 2.5/2.6 only) |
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

### Output formats: what OpenAI documents vs. what this upstream does

**Per the official OpenAI Image API docs** (developers.openai.com): only `gpt-image-2.6-flare` / `gpt-image-2.6-sunburst` document **GIF** (generations *and* edits) and **SVG** (generations only, `n=1`; edits do not support SVG). PNG / JPEG / WebP and transparent background (PNG/WebP) are available on all GPT Image models. `quality` accepts `xhigh` / `max` on 2.5 and 2.6 (up to `high` on `gpt-image-2`, which is deprecated). The official model IDs only have the `-flare` / `-sunburst` variants — the unsuffixed `gpt-image-2.5` / `gpt-image-2.6` are this upstream's own aliases.

**Measured on this upstream**

| Capability | gpt-image-2 | gpt-image-2.5 (+flare/sunburst) | gpt-image-2.6 (+flare/sunburst) |
|---|---|---|---|
| GIF (animated) | works (not in official docs) | HTTP 400 `... not enabled for this image model` | works |
| SVG (text-to-image only) | almost always 400 | HTTP 400 | probabilistic (see below) |
| JPEG / WebP | stable | partly falls back to PNG | partly falls back to PNG |
| Transparent PNG | works | works | works |

Parameters that the upstream **ignores**: `frame_count`, `frame_duration_ms` (always 9 frames / 200 ms), `output_compression`, `complexity` (identical token usage and latency for low/medium/high) and `markup` (accepted, but the marked area is not used for placement — a circle in the top-left corner still produced a centered balloon). That is why the script does not expose them; use `--mask` or describe the position in the prompt for localized edits.

Other measured limits: **`n` is capped at 4** (official docs say 10; `n>=5` fails upstream with 422/400 and surfaces through the gateway as 502; `n=4` returns 4 images and is billed as 4). Custom `size` does not follow the official rules and the output size is approximate: `1024x1024` → 1254x1254, `1536x864` and `1280x720` → 1672x941, a non-multiple-of-16 `1000x1000` → 1254x1254, `3840x1024` → 3840x1396, and `4096x2304` (above the official 3840 limit) is still produced. Do not rely on `--size` for exact pixel dimensions. A GIF with an explicit `size` such as `512x512` timed out (524), so the script always uses `size=auto`.

**Why formats "degrade" and why only some requests succeed.** The same model name sits behind two upstream backend paths and each request lands on one of them at random:

| | Path that honors the format | Path that does not |
|---|---|---|
| Response shape | `b64_json` (SVG also has `mime_type`) | `url` |
| `output_format` field in the response | absent | always echoes `png` |
| Result | real GIF / SVG / JPEG / WebP | requested format silently replaced by PNG (still billed) |

Repeating the same request 10 times: webp on `gpt-image-2.6-flare` hit the bad path 10/10; SVG on `gpt-image-2.6-sunburst` hit the good path 3/10; `gpt-image-2` jpeg/webp/gif were 4/4 stable. This is upstream routing, not a model limitation and not the gateway.

What the script does about it:

- GIF supports text-to-GIF and image-to-GIF (`--image`). It sets `size=auto` and prefixes the prompt with `Generate an animated GIF:` (explicit wording gave ~100% GIFs, a bare "loop animation" description about one third).
- SVG is text-to-image only, `--n` must be 1, `--image` is rejected. Simple subjects (icons, logos) succeed more often.
- For `jpeg` / `webp` / `gif` / `svg` it checks the file header and retries up to 3 times (each attempt is billed). If it still fails, the file is saved with its real extension and a warning is printed. For stable JPEG/WebP prefer `gpt-image-2`.
- Unsupported combinations (gif on 2.5, svg on non-2.6 models, svg with `--image`, svg with `--n > 1`, transparent jpeg) are rejected locally without sending a request.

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
