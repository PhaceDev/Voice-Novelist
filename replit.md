# Continuum Comic Reader

A dark-themed cinematic web app that reads text, PDF, and comic files aloud using 60 built-in TTS voice profiles, custom uploaded/recorded voices, per-character voice assignment, and per-book reading history with resume.

## Run & Operate

- `pnpm --filter @workspace/story-voice run dev` — run the app (port 18275)
- `pnpm run typecheck` — full typecheck across all packages

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- React 19 + Vite 7, Tailwind CSS v4, shadcn/ui
- 100% frontend — no backend, no database
- State: React context + localStorage + IndexedDB (audio blobs)

## Where things live

- `artifacts/story-voice/src/` — all app source
- `src/hooks/use-story-store.tsx` — global state: characters, sessions, narrator voice, playback
- `src/pages/home.tsx` — reader with segment-based reading loop and playback bar
- `src/pages/characters.tsx` — character cards with avatar upload
- `src/pages/history.tsx` — session cards + resume logic
- `src/components/auto-detect-panel.tsx` — smart dialogue detection sheet
- `src/lib/file-parser.ts` — .txt / .pdf / .cbz parser
- `src/lib/dialogue-detector.ts` — detects speaker attributions from dialogue tags
- `src/lib/avatar-utils.ts` — 72×72 JPEG base64 canvas crop helper
- `src/lib/voice-storage.ts` — IndexedDB helpers for custom audio blobs
- `src/data/voiceProfiles.ts` — 60 built-in TTS voice profiles

## Architecture decisions

- Custom voice IDs always start with `"custom-"` — used as a discriminator throughout.
- Quoted-segment parsing (`parseQuotedSegments`) splits each block into quoted/non-quoted runs. Non-quoted → narrator voice; quoted → character voice. Handles straight `"..."` and curly `"…"` quotes; ignores apostrophes.
- Per-book characters are stored in `ReadingSession.characterSnapshot` (full cast array) and `narratorVoiceId`. On resume, a single `setCharacters` call merges the snapshot into the global list — multiple `setCharacters` calls inside a forEach get batched away by React.
- `advanceTo(bi, si)` updates refs first, then calls `setCurrentPosition`, to avoid stale-closure bugs in async TTS callbacks.
- Avatars stored as base64 JPEG data URLs (~5 KB at 72×72) inside the Character object — no separate file store needed.

## Product

- Upload .txt, .pdf, .cbz/.cbr files and have them read aloud
- 60 built-in TTS voice profiles + custom uploaded/recorded voices
- Assign characters to paragraphs; narrator reads non-quoted text, character voice reads quoted text
- Auto-detect dialogue speakers from tags ("said Alice", "John replied")
- Per-book reading history: saves position, character assignments, narrator voice; resume from History tab

## User preferences

- No emojis anywhere in the UI.
- Google Fonts: Lora (serif) + Inter (sans) loaded in `index.css`.
- Dark cinematic theme throughout — background `#0a0908`, sidebar darker.

## Gotchas

- Do NOT call `pnpm run dev` at workspace root — use `restart_workflow` or the workflow panel.
- `tsc --noEmit` / `typecheck` is safe; `build` needs workflow-provided `PORT`/`BASE_PATH`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
