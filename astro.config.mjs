// @ts-check
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://kwon-s-w.github.io',
  redirects: {
    "/admin": "https://engineering-notes-66527909.kwon-notes-66527909.workers.dev/admin/",
  },
});
