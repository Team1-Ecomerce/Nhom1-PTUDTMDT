export const APP_CONFIG = {
  BACKEND_TYPE: "mock", // "mock" | "aspnet" | "node" | "python"
  API_BASE_URL: "http://localhost:5000/api",
  // Local browser testing only. Never use a production key here.
  DEMO_AI_API_KEY: "YOUR_GEMINI_OR_OPENAI_KEY_HERE",
  PAYMENT_CONFIG: {
    DEFAULT_PROVIDER: "MOMO", // "MOMO" | "VNPAY"
    RETURN_URL: window.location.origin + "/frontend/buyer-dashboard.html?tab=orders"
  },
  FEATURE_FLAGS: {
    USE_REAL_AUTH_API: false,
    USE_REAL_PRICING_API: false,
    USE_REAL_RFQ_API: false,
    USE_REAL_VOUCHER_API: false,
    USE_REAL_CHAT_API: false,
    USE_REAL_PAYMENT_API: false,
    USE_REAL_UPLOAD_API: false
  }
};
