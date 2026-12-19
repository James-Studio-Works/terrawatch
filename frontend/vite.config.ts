import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const api = process.env.API_URL ?? 'http://localhost:8000';
export default defineConfig({ plugins: [react()], server: { proxy: { '/api': api, '/ws': { target: api, ws: true } } } });
