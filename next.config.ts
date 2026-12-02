import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  typescript: {
    // Next 16.4+ type-checks every file tsconfig includes. Keep the production build gate on app code;
    // test files are checked by Vitest and have their own (looser) fixture typings.
    tsconfigPath: 'tsconfig.build.json',
  },
};

export default nextConfig;
