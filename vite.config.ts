import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Используем относительный base './', чтобы собранный бандл работал и локально, и на GitHub Pages
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
