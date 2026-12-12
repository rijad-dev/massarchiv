// Standard-Modelle je Anbieter (in den Einstellungen überschreibbar).
// gpt-5-mini (OpenAI, abgeschaltet am 11.12.2026) und gemini-2.5-flash
// (Google, abgeschaltet am 01.12.2026) wurden durch die Nachfolger ersetzt.
export const DEFAULT_MODELS = {
  anthropic: 'claude-sonnet-5-5',
  openai: 'gpt-6-luna',
  gemini: 'gemini-3.5-flash-lite',
  ollama: 'qwen2.5vl:7b',
  ollamaVision: 'qwen2.5vl:7b',
};

export const PROVIDER_NAMES = { anthropic: 'Claude', openai: 'OpenAI', gemini: 'Gemini', ollama: 'Ollama (lokal)' };
