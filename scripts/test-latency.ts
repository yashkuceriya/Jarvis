#!/usr/bin/env npx tsx

// End-to-end latency measurement tool
// Simulates a voice interaction and measures per-stage timing

import WebSocket from 'ws';

const WS_URL = process.env.WS_URL || 'ws://localhost:3001/ws';
const FRAME_TYPE_JSON = 0x00;
const FRAME_TYPE_AUDIO = 0x01;

function encodeJson(msg: object): Buffer {
  const json = Buffer.from(JSON.stringify(msg), 'utf-8');
  const frame = Buffer.alloc(1 + json.length);
  frame[0] = FRAME_TYPE_JSON;
  json.copy(frame, 1);
  return frame;
}

function generateSilence(durationMs: number, sampleRate = 16000): Buffer {
  const samples = Math.floor(sampleRate * durationMs / 1000);
  return Buffer.alloc(samples * 2); // 16-bit silence
}

async function runLatencyTest() {
  console.log(`\nJarvis Latency Test`);
  console.log(`Connecting to ${WS_URL}...\n`);

  const ws = new WebSocket(WS_URL);
  const startTime = Date.now();

  const timestamps: Record<string, number> = {};

  return new Promise<void>((resolve) => {
    ws.on('open', () => {
      timestamps['connected'] = Date.now();
      console.log(`Connected in ${timestamps['connected'] - startTime}ms`);

      // Start session
      ws.send(encodeJson({ type: 'session.start' }));
      timestamps['session_start'] = Date.now();
    });

    ws.on('message', (data: Buffer) => {
      if (data[0] === FRAME_TYPE_JSON) {
        const msg = JSON.parse(data.subarray(1).toString());

        switch (msg.type) {
          case 'state.change':
            timestamps[`state_${msg.state}`] = Date.now();
            console.log(`State: ${msg.state} (+${Date.now() - startTime}ms)`);
            break;

          case 'transcript.interim':
            if (!timestamps['first_transcript']) {
              timestamps['first_transcript'] = Date.now();
              console.log(`First transcript: "${msg.text}" (+${Date.now() - startTime}ms)`);
            }
            break;

          case 'assistant.text_delta':
            if (!timestamps['first_text']) {
              timestamps['first_text'] = Date.now();
              console.log(`First LLM text (+${Date.now() - startTime}ms)`);
            }
            break;

          case 'latency':
            console.log(`\nLatency Report:`);
            console.log(`  STT:         ${msg.sttMs}ms`);
            console.log(`  LLM TTFT:    ${msg.llmTtftMs}ms`);
            console.log(`  TTS 1st:     ${msg.ttsFirstChunkMs}ms`);
            console.log(`  Total E2E:   ${msg.totalMs}ms`);
            break;

          case 'assistant.done':
            console.log(`\nResponse: "${msg.fullText.slice(0, 100)}..."`);
            console.log(`\nTotal wall time: ${Date.now() - startTime}ms`);
            ws.close();
            resolve();
            break;
        }
      } else if (data[0] === FRAME_TYPE_AUDIO) {
        if (!timestamps['first_audio']) {
          timestamps['first_audio'] = Date.now();
          console.log(`First audio chunk (+${Date.now() - startTime}ms)`);
        }
      }
    });

    ws.on('error', (err) => {
      console.error('WebSocket error:', err.message);
      resolve();
    });

    ws.on('close', () => {
      resolve();
    });
  });
}

runLatencyTest().catch(console.error);
