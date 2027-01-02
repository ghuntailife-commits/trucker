// Activation for the private pilot on Dispatch's production branch only.
// These switches contain no data. Every read and write still checks the signed-in owner server-side.
const productionMain = process.env.VERCEL_ENV === 'production' && process.env.VERCEL_GIT_COMMIT_REF === 'main';
const pilot = productionMain && (process.env.PRODUCTION_PILOT ?? 'on') === 'on'
  && (process.env.NEXT_PUBLIC_PRODUCTION_PILOT ?? 'on') === 'on';

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  ...(process.env.VERCEL_ENV ? { env: { NEXT_PUBLIC_PRODUCTION_PILOT: pilot ? 'on' : 'off', PRODUCTION_PILOT: pilot ? 'on' : 'off' } } : {}),
  // the follow-up emails' PDFs and signature logo are read by the send route on the server (never public)
  outputFileTracingIncludes: { '/api/eapp': ['./assets/eapp/**'], '/api/email/send': ['./assets/email/**'], '/api/arc/video': ['./node_modules/ffmpeg-static/ffmpeg'], '/api/arc/video/step': ['./node_modules/ffmpeg-static/ffmpeg'] },
  // Spotter's training videos run ffmpeg on the server (src/arc/videoServer.ts)
  serverExternalPackages: ['ffmpeg-static'],
};
