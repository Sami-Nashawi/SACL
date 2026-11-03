/** @type {import('next').NextConfig} */
const nextConfig = {
  // The DWG reader (WebAssembly) is written for both Node and the browser. In the browser bundle, leave out the Node-only
  // parts (it only uses them when it runs in Node).
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => { resource.request = resource.request.replace(/^node:/, ""); }));
      config.resolve.fallback = { ...config.resolve.fallback, module: false, fs: false, path: false, url: false, crypto: false };
    }
    return config;
  },
};
export default nextConfig;
