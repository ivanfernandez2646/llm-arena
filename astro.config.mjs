// @ts-check
import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [react()],
  server: {
    allowedHosts: ['llm-arena-ui-design-b6081aa488f1e3ce.v0.build'],
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
