import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages:["tesseract.js"],
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BUILD: (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_BUILD ?? "").slice(0, 12) },
  // ترويسات أمان: منع تضمين الصفحات في إطارات خارجية، ومنع تخمين نوع الملفات، وتقليل المُرسَل في Referer
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
  outputFileTracingIncludes:{"/api/read-bill":["./node_modules/tesseract.js/src/**/*","./node_modules/tesseract.js-core/**/*","./node_modules/@tesseract.js-data/eng/4.0.0_best_int/*","./node_modules/wasm-feature-detect/**/*","./node_modules/bmp-js/**/*","./node_modules/is-url/**/*","./node_modules/regenerator-runtime/**/*","./node_modules/zlibjs/**/*"]},
};

export default nextConfig;
