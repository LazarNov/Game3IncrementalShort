import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
// base './' so the same build runs on GitHub Pages, itch.io and from a file (Electron later).
export default defineConfig({ base: './', plugins: [vue()] });
