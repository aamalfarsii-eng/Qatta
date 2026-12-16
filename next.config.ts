import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages:["tesseract.js"],
  outputFileTracingIncludes:{"/api/read-bill":["./node_modules/tesseract.js/src/**/*","./node_modules/tesseract.js-core/**/*","./node_modules/@tesseract.js-data/eng/4.0.0_best_int/*","./node_modules/wasm-feature-detect/**/*","./node_modules/bmp-js/**/*","./node_modules/is-url/**/*","./node_modules/regenerator-runtime/**/*","./node_modules/zlibjs/**/*"]},
};

export default nextConfig;
