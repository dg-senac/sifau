import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    // O servidor de desenvolvimento recusa por padrão requisições cujo host
    // não seja localhost. Isso impede abrir o app por túnel, proxy reverso ou
    // ambiente de preview, que é como o time costuma testar em celular.
    // O ponto inicial libera os subdomínios do domínio informado.
    allowedHosts: ['.e2b.app', '.loca.lt', '.ngrok-free.app', 'localhost'],
    host: true,
  },
  preview: {
    // Mesma liberação do servidor de desenvolvimento, e por um motivo do passo
    // 14: o funcionamento sem conexão e a instalação só existem no aplicativo
    // construído — então conferi-los exige servir o `dist` e abrir de fora
    // (do celular, por túnel ou por ambiente de teste).
    allowedHosts: ['.e2b.app', '.loca.lt', '.ngrok-free.app', 'localhost'],
    host: true,
  },
  build: {
    // Separa as bibliotecas que só algumas telas usam. Antes tudo caía num
    // `index.js` de ~400 kB (gzip 117 kB) e quem abria o app num celular em
    // campo baixava PDF, planilha e mapa mesmo sem abrir o painel.
    // `leaflet` também age como fronteira do React: ele é importado só pelo
    // mapa, e mantê-lo num pacote próprio evita o aviso de ciclo no chunk
    // principal.
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          mapas: ['leaflet'],
          // PDF/planilha NÃO entram aqui: o Rollup já os separa por import
          // dinâmico e cada formato carrega só quando a pessoa exporta.
          // Juntá-los num pacote só faria baixar PDF para gerar Excel.
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
