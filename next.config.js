/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    domains: [
      'streamed.pk', 
      'sportsurge.bz', 
      'live.totalsportek007.com',
      'resources.premierleague.com',
      'upload.wikimedia.org'
    ],
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: '/resolver/:path*',
        destination: 'http://127.0.0.1:3006/:path*',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 's-maxage=60, stale-while-revalidate=300',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
