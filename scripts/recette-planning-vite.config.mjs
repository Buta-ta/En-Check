// Réservé au scénario local dans deux contextes Chromium : aucune donnée réelle.
import { mergeConfig } from 'vite'
import base from '../vite.config.js'
export default mergeConfig(base, {
  server: {
    host:'0.0.0.0', port:5173, strictPort:true, allowedHosts:['planning.test','.e2b.app'],
    proxy:{ '/auth/v1': 'http://127.0.0.1:54399', '/rest/v1': 'http://127.0.0.1:54399', '/storage/v1': 'http://127.0.0.1:54399' },
  },
})
