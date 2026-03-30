import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(3001),
  nodeEnv: z.enum(['development', 'production', 'test']).default('development'),
  logLevel: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('debug'),

  anthropicApiKey: z.string().default(''),
  claudeModel: z.string().default('claude-sonnet-4-5-20250929'),
  claudeMaxTokens: z.coerce.number().default(4096),

  deepgramApiKey: z.string().default(''),
  deepgramModel: z.string().default('nova-3'),
  deepgramLanguage: z.string().default('en'),
  deepgramEndpointingMs: z.coerce.number().default(300),
  deepgramUtteranceEndMs: z.coerce.number().default(1000),

  elevenlabsApiKey: z.string().default(''),
  elevenlabsVoiceId: z.string().default('21m00Tcm4TlvDq8ikWAM'),
  elevenlabsModelId: z.string().default('eleven_turbo_v2_5'),
  elevenlabsOutputFormat: z.string().default('pcm_24000'),

  databaseUrl: z.string().default('postgresql://jarvis:jarvis@localhost:5433/jarvis'),
  redisUrl: z.string().default('redis://localhost:6380'),

  openaiApiKey: z.string().optional(),
  githubToken: z.string().optional(),

  dataApiBaseUrl: z.string().optional(),
  dataApiKey: z.string().optional(),
  dataCacheTtlSeconds: z.coerce.number().default(180),

  workingCueDelayMs: z.coerce.number().default(800),
  maxToolIterations: z.coerce.number().default(10),
});

export type Config = z.infer<typeof configSchema>;

function loadConfig(): Config {
  const raw = {
    port: process.env.PORT,
    nodeEnv: process.env.NODE_ENV,
    logLevel: process.env.LOG_LEVEL,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    claudeModel: process.env.CLAUDE_MODEL,
    claudeMaxTokens: process.env.CLAUDE_MAX_TOKENS,
    deepgramApiKey: process.env.DEEPGRAM_API_KEY,
    deepgramModel: process.env.DEEPGRAM_MODEL,
    deepgramLanguage: process.env.DEEPGRAM_LANGUAGE,
    deepgramEndpointingMs: process.env.DEEPGRAM_ENDPOINTING_MS,
    deepgramUtteranceEndMs: process.env.DEEPGRAM_UTTERANCE_END_MS,
    elevenlabsApiKey: process.env.ELEVENLABS_API_KEY,
    elevenlabsVoiceId: process.env.ELEVENLABS_VOICE_ID,
    elevenlabsModelId: process.env.ELEVENLABS_MODEL_ID,
    elevenlabsOutputFormat: process.env.ELEVENLABS_OUTPUT_FORMAT,
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    openaiApiKey: process.env.OPENAI_API_KEY,
    githubToken: process.env.GITHUB_TOKEN,
    dataApiBaseUrl: process.env.DATA_API_BASE_URL,
    dataApiKey: process.env.DATA_API_KEY,
    dataCacheTtlSeconds: process.env.DATA_CACHE_TTL_SECONDS,
    workingCueDelayMs: process.env.WORKING_CUE_DELAY_MS,
    maxToolIterations: process.env.MAX_TOOL_ITERATIONS,
  };

  const result = configSchema.safeParse(raw);
  if (!result.success) {
    console.error('Configuration validation failed:');
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }

  return result.data;
}

export const config = loadConfig();
