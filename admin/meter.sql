-- Store metering only. No article, prompt, key, or model output.
CREATE TABLE IF NOT EXISTS ai_limits (
  provider TEXT PRIMARY KEY CHECK (provider IN ('openai','claude')),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 0 AND 100000000)
);
CREATE TABLE IF NOT EXISTS ai_calls (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  period TEXT NOT NULL,
  model TEXT NOT NULL,
  created INTEGER NOT NULL,
  input INTEGER NOT NULL DEFAULT 0,
  output INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS ai_period ON ai_calls(provider,period);
