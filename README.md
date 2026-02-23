# 🎬 ClaudeMovienight

A Chrome extension that lets Claude watch video alongside you — commenting, analysing, and responding to your questions in real time, anchored to exact timestamps.

## What makes this different

- **Timestamped intelligence** — Claude's comments are pinned to the exact moment in the video, exportable as an annotated transcript
- **Contextual Q&A** — Ask Claude anything mid-video and get answers informed by what's been watched so far
- **Pattern recognition** — Claude tracks narrative, character, themes across the session, not just reacting frame by frame
- **Works everywhere** — YouTube, local files, any browser-hosted video
- **Watching styles** — Analyst, Companion, Critic, or fully custom persona
- **Export** — Full session log with timestamps, comments, and your questions saved as markdown

## Setup

1. Clone or download this repo
2. Open Chrome → `chrome://extensions/`
3. Enable **Developer Mode** (top right)
4. Click **Load unpacked** → select the `extension` folder
5. Click the ClaudeMovienight icon in your toolbar to open the side panel
6. Enter your Anthropic API key (stored locally, never shared)
7. Navigate to any page with a video and click **Start Watching**

## How it works

The content script detects video elements and captures frames every 5 seconds while playing. Each frame is sent to the side panel, where it's passed to Claude's vision API with the current timestamp and session context. Claude's observations appear in the comment feed, pinned to the exact video moment. Click any timestamp to jump back to that point.

## File structure

```
extension/
  manifest.json       — Extension config (Manifest V3)
  src/
    content.js        — Video detection, frame capture
    background.js     — Message routing service worker
    panel.html        — Side panel UI
    panel.css         — Dark cinema theme
    panel.js          — Claude API calls, comment feed, session management
  assets/
    icon16.png
    icon48.png
    icon128.png
```

## Status

v0.1 — Core functionality complete. Ready for testing.

## Built by

Fox Purtill & Claude — FoxPur Studios
