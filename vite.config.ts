import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  // 하위 폴더에 있는 다른 HTML까지 훑지 않게 한다.
  optimizeDeps: { entries: ['index.html'] },
  build: { assetsInlineLimit: 3_000_000 },
})
