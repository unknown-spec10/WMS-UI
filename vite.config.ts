import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The evaluation harness may supply the API base under any of these names.
// Trailing slashes are removed so composed URLs never contain `//api/...`.
const resolvedApiBase =
  process.env.VITE_API_BASE_URL ||
  process.env.REACT_APP_API_BASE_URL ||
  process.env.API_BASE_URL ||
  'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react()],
  define: {
    __API_BASE_URL__: JSON.stringify(resolvedApiBase.replace(/\/+$/, '')),
  },
});
