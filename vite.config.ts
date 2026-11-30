import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The evaluation harness may supply the API base under any of these names.
// `.env` files participate in resolution; real process.env values are merged
// by loadEnv and therefore still win for the same variable name.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Trailing slashes are removed so composed URLs never contain `//api/...`.
  const resolvedApiBase =
    env.VITE_API_BASE_URL ||
    env.REACT_APP_API_BASE_URL ||
    env.API_BASE_URL ||
    'http://127.0.0.1:8000';

  return {
    plugins: [react()],
    define: {
      __API_BASE_URL__: JSON.stringify(
        resolvedApiBase.replace(/\s+/g, '').replace(/\/+$/, ''),
      ),
    },
  };
});
