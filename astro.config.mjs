// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://kwon-s-w.github.io',
  integrations: [{
    name: 'local-editor',
    hooks: {
      'astro:config:setup'({ command, injectRoute }) {
        if (command === 'dev') {
          injectRoute({
            pattern: '/admin',
            entrypoint: new URL('./src/local/admin/index.astro', import.meta.url),
          });
        }
      },
    },
  }],
});
