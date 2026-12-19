import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@napi-rs/canvas', '@ffmpeg-installer/ffmpeg'],
  outputFileTracingIncludes: {
    '/api/export': [
      './node_modules/@fontsource/*/files/*-latin-*.woff2',
      './node_modules/@ffmpeg-installer/*/ffmpeg',
      './public/scenes/*.jpg',
    ],
  },
};

export default nextConfig;
