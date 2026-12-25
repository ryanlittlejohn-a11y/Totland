# Record 44 Count-and-Build narration clips

## What I checked just now (nothing changed)
- The 44 lines you listed come to exactly 44 lines and 1,806 characters, with 44 distinct library keys.
- None of the 44 is in the `voice-clips` library yet, so all 44 need recording.
- The workspace I work in already has the ElevenLabs key and the backend storage access it needs. This is the same route used for the earlier narration batches.
- `CountBuildGame.tsx` still says "pulsa" and will stay that way in this task.

## Approach: one-off script in my workspace, no endpoint
I will run a single throwaway script from my own workspace. Nothing is added to the app: no route, no server function, no secret, no change to `speakText` or its 40-per-hour limit. The public limit is not touched or bypassed, because the script never goes through the app at all.

## Files
- Added to the project: none.
- Removed from the project: none.
- Changed in the project: `roadmap.md` only (one ticked line recording the batch).
- The script lives in a temporary folder outside the project and is deleted when the run is verified.

## Who can run it
Only this session. The script is never committed, published or reachable by URL, and it reads the keys from the workspace without printing them. There is nothing left afterwards that could spend ElevenLabs credits.

## Steps
1. Build the 44 lines from your templates (singular for 1), collapse whitespace and trim, then compute each key exactly as the app does: sha256 of `<lang>:<text>`, file `<hex>.mp3`.
2. Guards before any spend:
   - stop if the total is over 5,000 characters (expected 1,806);
   - stop if the line count is not 44 or any line fails the app's allowed-text rule;
   - read the ElevenLabs balance and stop if it cannot cover the batch.
3. For each line, in order:
   - if the key is already in the library, skip it;
   - otherwise make one request to ElevenLabs, with no retry;
   - on 401, 402 or 429, stop the whole run immediately; any other failure also stops the run and is reported, never looped;
   - check the reply is a non-empty MP3, then save it with content type `audio/mpeg`, upsert on.
4. Verify (below), update `roadmap.md`, delete the script.

## Verification of the 44 clips
- Download every one of the 44 keys back from the library and confirm each is non-empty and starts with a valid MP3 header.
- Run the app's own lookup-only path (`allowGenerate: false`) for all 44 lines and confirm 44 of 44 are found, which proves the keys match what the game will ask for.
- Re-read the ElevenLabs balance after a short wait and report credits used and credits remaining.
- Report the per-line list: text, language, key, file size, and whether it was recorded or skipped.

## If the run stops part-way
Already-saved clips stay. I report which lines are missing and wait for you; a later re-run skips what exists, so nothing is recorded twice.

## Technical details
- Settings copied from `src/lib/tts.functions.ts`: model `eleven_multilingual_v2`, `output_format=mp3_44100_128` as a query parameter, voice settings stability 0.5, similarity_boost 0.75, style 0.4, use_speaker_boost true, speed 0.95.
- Voices: Hannah `ZSNL4hPqCnqoMPaI4jGX` for `en`, Lucy `Bh4tkGuEEIADxUACafG5` for `es`.
- Requests run one at a time, not in parallel, so a stop condition halts spend at once.
- Storage writes use the service role from the workspace environment; no policy or bucket setting changes.

## Not in this task
- No change to `CountBuildGame.tsx` or any game code, tests, catalog, auth, payments, parental gate or Premium.
- No publish.
- The old "pulsa" clips stay in the library, so the current wording keeps working until you change the text.
