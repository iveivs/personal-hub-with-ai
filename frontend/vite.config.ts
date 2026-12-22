import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import packageInfo from './package.json';
import { createBuildMetadata } from './src/shared/lib/buildMetadata';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const dataMode = env.VITE_DATA_MODE === 'server' ? 'server' : 'preview';
  // This timestamp belongs to this build, not a browser visit or deployment.
  // Never synthesize release metadata in Vite dev/test mode.
  const build = command === 'build'
    ? createBuildMetadata(packageInfo.version, new Date())
    : null;
  return {
    plugins: [react(), {
      name: 'personalhub-build-mode',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'personalhub-mode', content: dataMode }, injectTo: 'head' },
          ...(build ? [
            { tag: 'meta', attrs: { name: 'personalhub-version', content: build.version }, injectTo: 'head' as const },
            { tag: 'meta', attrs: { name: 'personalhub-built-at', content: build.timestamp }, injectTo: 'head' as const },
          ] : []),
        ];
      },
    }],
    define: { __PERSONALHUB_BUILD_LABEL__: JSON.stringify(build?.label ?? null) },
    base: './',
  };
});
