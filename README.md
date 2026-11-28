# GPT-Image Sync Skill

A skill for AI coding agents (Claude Code, Codex, etc.) that generates images through the Nange AI **OpenAI-compatible synchronous** endpoint `POST /v1/images/generations`.

- One request returns the image directly — no task polling.
- Models: `gpt-image-2`, `gpt-image-2.5`, `gpt-image-2.5-flare`, `gpt-image-2.5-sunburst`, `gpt-image-2.6`, `gpt-image-2.6-flare`, `gpt-image-2.6-sunburst`.
- Flat price per image, independent of size and model.
- Text-to-image only. For image-to-image / GIF output, use the async `gpt-image-25` or `gpt-image-26-ext` skills.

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

**Option B: Config file** `~/.nange-ai/config.json` (keep any existing `api_key`, only add `image_key`)

```bash
mkdir -p ~/.nange-ai && echo '{"image_key":"PASTE_YOUR_KEY_HERE"}' > ~/.nange-ai/config.json
```

Create the key at https://api.nange-ai.com/keys and choose the **GPT-Image 同步生图** group.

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
| `--out` | `./output.png` | Output path |

The script prints the absolute path of every saved image to stdout.

Verified sizes: `1024x1024`, `1536x1024`, `2048x2048`. Other sizes are passed through as-is.

## Environment variables

| Variable | Description |
|---|---|
| `NANGE_IMAGE_KEY` | API key (takes precedence over the config file) |
| `NANGE_BASE_URL` | Override the API base URL (default `https://api.nange-ai.com`) |
