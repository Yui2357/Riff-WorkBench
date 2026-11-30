import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'chrome111' },
  // ブラウザ検証環境のプレビュー用ホストだけを許可する。
  server: { allowedHosts: ['terminal.local'] },
})
