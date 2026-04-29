import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['canvas'],
  turbopack: {},
  webpack: (config) => {
    // Prevent canvas from breaking server-side builds
    const existing = Array.isArray(config.externals)
      ? config.externals
      : config.externals
      ? [config.externals]
      : []
    config.externals = [...existing, { canvas: 'canvas' }]
    return config
  },
}

export default nextConfig
