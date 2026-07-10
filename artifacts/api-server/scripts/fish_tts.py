#!/usr/bin/env python3
import json
import os
import sys

from fish_audio_sdk import Session, TTSRequest


def fail(message: str, code: int = 1) -> None:
    print(message, file=sys.stderr)
    sys.exit(code)


def main() -> None:
    api_key = os.environ.get("FISH_API_KEY", "").strip()
    if not api_key:
        fail("FISH_API_KEY is not configured", 2)

    try:
        payload = json.load(sys.stdin)
    except Exception as exc:
        fail(f"Invalid JSON payload: {exc}", 3)

    text = str(payload.get("text", "")).strip()
    reference_id = str(payload.get("reference_id", "")).strip()
    model = str(payload.get("model", "s2.1-pro-free")).strip() or "s2.1-pro-free"
    out_format = str(payload.get("format", "mp3")).strip() or "mp3"

    if not text:
        fail("text is required", 4)

    if not reference_id:
        fail("reference_id is required", 5)

    session = Session(apikey=api_key)
    request = TTSRequest(
        text=text,
        reference_id=reference_id,
        format=out_format,
    )

    try:
        for chunk in session.tts(request, backend=model):
            if chunk:
                sys.stdout.buffer.write(chunk)
        sys.stdout.flush()
    except Exception as exc:
        fail(f"Fish Audio synthesis failed: {exc}", 6)


if __name__ == "__main__":
    main()
