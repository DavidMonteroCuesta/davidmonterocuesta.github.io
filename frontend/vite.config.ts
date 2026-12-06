import {defineConfig,loadEnv} from 'vite'

export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'VITE_')
  const cloud=env.VITE_FORGE_BACKEND!=='legacy'&&env.VITE_SUPABASE_URL&&env.VITE_SUPABASE_PUBLISHABLE_KEY
  if(env.VITE_FORGE_BACKEND==="cloud"&&!cloud)throw new Error("Faltan VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY")
  return {
    base:'/',
    server:{proxy:{'/api':'http://localhost:3000'}},
    plugins:cloud?[{
      name:'forge-pages-security',
      apply:'build',
      transformIndexHtml(){
        const origin=new URL(env.VITE_SUPABASE_URL).origin
        if(!origin.startsWith('https://'))throw new Error('Supabase requiere una URL HTTPS en Pages')
        return [{tag:'meta',attrs:{'http-equiv':'Content-Security-Policy',content:
          `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ${origin}; img-src 'self' data: blob: ${origin}; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self'`},injectTo:'head-prepend'},
          {tag:'meta',attrs:{name:'referrer',content:'no-referrer'},injectTo:'head-prepend'}]
      }
    }]:[]
  }
})
