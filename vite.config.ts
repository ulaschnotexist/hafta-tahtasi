import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const page = (name: string): string => fileURLToPath(new URL(`./${name}`, import.meta.url));

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Firebase SDK'sı ayrı ve tembel yüklenen bir parçadır; ilk açılış paketini etkilemez.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: {
        home: page('index.html'),
        planner: page('planla.html'),
        shared: page('paylasim.html'),
        guide: page('rehber.html'),
        profile: page('profil.html'),
      },
    },
  },
});
