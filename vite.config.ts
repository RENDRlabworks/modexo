import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { devApi } from './dev/devApi'

export default defineConfig({
  base: './',
  plugins: [react(), devApi()],
})
