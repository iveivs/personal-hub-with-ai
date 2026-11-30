import { defineConfig,loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({mode})=>{
 const env=loadEnv(mode,'.','VITE_');
 const dataMode=env.VITE_DATA_MODE==='server'?'server':'preview';
 return {
  plugins:[react(),{name:'personalhub-build-mode',transformIndexHtml(){return [{tag:'meta',attrs:{name:'personalhub-mode',content:dataMode},injectTo:'head'}];}}],
  base:'./',
 };
});
