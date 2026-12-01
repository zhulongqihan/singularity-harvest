import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    modulePreload: false,
    rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
  },
  plugins: [
    {
      name: 'source-game-entry',
      transformIndexHtml: {
        order: 'pre',
        handler: html => html.replace(/<script id="local-launch"[^>]*><\/script>/,
          '<script type="module" src="/src/main.ts"></script>'),
      },
    },
    {
      name: 'file-compatible-production-html',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: html => html
          .replace(/<script type="module" crossorigin src=/g, '<script defer src=')
          .replace(/<link rel="stylesheet" crossorigin href=/g, '<link rel="stylesheet" href='),
      },
    },
  ],
})

