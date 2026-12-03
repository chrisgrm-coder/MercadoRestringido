import type { NextConfig } from 'next';

const apiUrl = process.env.API_URL ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  // Same-origin API: the browser calls /api/*, Next forwards it to the NestJS API.
  // Session cookies stay first-party and there is no CORS to configure.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  images: {
    remotePatterns: [{ protocol: 'http', hostname: 'localhost', port: '4000' }],
  },
  poweredByHeader: false,
  transpilePackages: ['@mr/contracts', '@mr/money'],
};

export default nextConfig;
