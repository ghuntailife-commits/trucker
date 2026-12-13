/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  // the follow-up emails' PDFs and signature logo are read by the send route on the server (never public)
  outputFileTracingIncludes: { '/api/email/send': ['./assets/email/**'], '/api/arc/video': ['./node_modules/ffmpeg-static/ffmpeg'], '/api/arc/video/step': ['./node_modules/ffmpeg-static/ffmpeg'] },
  // Spotter's training videos run ffmpeg on the server (src/arc/videoServer.ts)
  serverExternalPackages: ['ffmpeg-static'],
};
