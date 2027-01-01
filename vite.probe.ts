import { defineConfig } from 'vite';

// Keep the foundation probe separate from the production renderer.
export default defineConfig({
  base: './',
  publicDir:false,
  build: { outDir:'.test-output', emptyOutDir: false,
    lib: { entry: 'tests/probe.tsx', formats: ['es'], fileName: () => 'probe.js' },
    rolldownOptions: { external: ['react/jsx-runtime', 'react-dom/server'] }
  }
});
