function env(name: string, fallback = "") {
  const value = process.env[name];
  return value === undefined || value.trim() === "" ? fallback : value.trim();
}

export const config = {
  get sarvamApiKey() {
    return env("SARVAM_API_KEY");
  },
  get sttProvider() {
    return env("STT_PROVIDER", "sarvam") as "sarvam" | "mock" | "none";
  },
  get understandingProvider() {
    return env("UNDERSTANDING_PROVIDER", "sarvam") as "sarvam" | "rule";
  },
  get sarvamLlmModel() {
    return env("SARVAM_LLM_MODEL", "sarvam-105b-conversations");
  },
  get sttModel() {
    return env("SARVAM_STT_MODEL", "saaras:v4");
  },
  get sttMode() {
    return env("SARVAM_STT_MODE", "codemix");
  },
  get orderSink() {
    return env("ORDER_SINK", "sqlite") as "sqlite";
  },
  get llmTimeoutMs() {
    return Number(env("LLM_TIMEOUT_MS", "8000"));
  },
};

export function providerStatus() {
  const hasKey = Boolean(config.sarvamApiKey);
  return {
    stt: {
      provider: config.sttProvider,
      ready: config.sttProvider === "mock" || (config.sttProvider === "sarvam" && hasKey),
      reason:
        config.sttProvider === "mock"
          ? "Mock speech provider (testing)"
          : config.sttProvider !== "sarvam"
            ? "Voice input disabled"
            : hasKey
              ? ""
              : "SARVAM_API_KEY not set",
      model: config.sttModel,
    },
    understanding: {
      provider: config.understandingProvider === "sarvam" && hasKey ? "sarvam" : "rule",
      model: config.understandingProvider === "sarvam" && hasKey ? config.sarvamLlmModel : "RuleUnderstanding",
      fallback: "rule",
    },
    orderSink: config.orderSink,
  };
}
