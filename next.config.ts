import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 변환 엔진(WASM·Chromium 포함)은 번들링하지 않고 node_modules 그대로 함수에 싣는다.
  serverExternalPackages: ["kordoc", "@rhwp/core", "@sparticuz/chromium", "puppeteer-core", "pg"],
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./node_modules/@rhwp/core/**/*.wasm",
      "./node_modules/@sparticuz/chromium/bin/**",
      "./assets/fonts/**/*",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
