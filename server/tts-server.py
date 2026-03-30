#!/usr/bin/env python3
"""
Local TTS server using edge-tts (free Microsoft neural voices).
Streams PCM audio chunks over HTTP for the Jarvis pipeline.
No API key needed. No model download. Instant startup.

Voices: en-US-GuyNeural (male), en-US-JennyNeural (female),
        en-GB-RyanNeural (British male), en-US-AriaNeural (conversational female)
"""

import asyncio
import io
import struct
import sys
from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import threading
import edge_tts

PORT = 5757
DEFAULT_VOICE = "en-US-GuyNeural"

class TTSHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/synthesize":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)
            req = json.loads(body)
            text = req.get("text", "")
            voice = req.get("voice", DEFAULT_VOICE)

            if not text.strip():
                self.send_response(400)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "empty text"}).encode())
                return

            # Run async edge-tts in a new event loop
            audio_data = asyncio.run(self._synthesize(text, voice))

            if audio_data:
                # Convert MP3 to raw PCM 24kHz 16-bit mono
                pcm_data = mp3_to_pcm(audio_data)

                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("X-Sample-Rate", "24000")
                self.send_header("X-Channels", "1")
                self.send_header("X-Bit-Depth", "16")
                self.end_headers()
                self.wfile.write(pcm_data)
            else:
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "synthesis failed"}).encode())

        elif self.path == "/voices":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            voices = asyncio.run(self._list_voices())
            self.wfile.write(json.dumps(voices).encode())

        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"status": "ok", "engine": "edge-tts"}).encode())
        else:
            self.send_response(404)
            self.end_headers()

    async def _synthesize(self, text: str, voice: str) -> bytes:
        communicate = edge_tts.Communicate(text, voice)
        audio = b""
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio += chunk["data"]
        return audio

    async def _list_voices(self):
        voices = await edge_tts.list_voices()
        # Filter to English only
        en_voices = [v for v in voices if v["Locale"].startswith("en")]
        return [{"name": v["ShortName"], "gender": v["Gender"]} for v in en_voices]

    def log_message(self, format, *args):
        print(f"[TTS] {args[0]}", file=sys.stderr)


def mp3_to_pcm(mp3_data: bytes) -> bytes:
    """Convert MP3 to raw PCM using ffmpeg (available on macOS)."""
    import subprocess
    try:
        result = subprocess.run(
            [
                "ffmpeg", "-i", "pipe:0",
                "-f", "s16le",       # raw PCM 16-bit signed LE
                "-ar", "24000",      # 24kHz sample rate
                "-ac", "1",          # mono
                "pipe:1"
            ],
            input=mp3_data,
            capture_output=True,
            timeout=10,
        )
        if result.returncode == 0:
            return result.stdout
        else:
            print(f"[TTS] ffmpeg error: {result.stderr.decode()[:200]}", file=sys.stderr)
            return b""
    except FileNotFoundError:
        print("[TTS] ffmpeg not found — install with: brew install ffmpeg", file=sys.stderr)
        return b""
    except Exception as e:
        print(f"[TTS] conversion error: {e}", file=sys.stderr)
        return b""


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", PORT), TTSHandler)
    print(f"[TTS] Local TTS server running on http://127.0.0.1:{PORT}")
    print(f"[TTS] Engine: edge-tts (Microsoft Neural Voices)")
    print(f"[TTS] Default voice: {DEFAULT_VOICE}")
    print(f"[TTS] Endpoints: POST /synthesize, GET /health, POST /voices")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[TTS] Shutting down")
        server.shutdown()
