import type {NextConfig} from 'next';
const config:NextConfig={
  devIndicators:false,
  async rewrites(){return [{source:'/v3/:path*',destination:(process.env.API_INTERNAL_URL||'http://127.0.0.1:4000')+'/v3/:path*'}];},
  experimental:{proxyClientMaxBodySize:'105mb'}
};
export default config;
