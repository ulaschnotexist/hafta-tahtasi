import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    // Firebase SDK'sı ayrı ve tembel yüklenen bir parçadır; ilk açılış paketini etkilemez.
    chunkSizeWarningLimit: 700,
  },
});
