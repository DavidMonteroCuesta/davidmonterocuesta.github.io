import http from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const folder=path.resolve('dist')
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1')
  let file=path.join(folder,url.pathname==='/'?'index.html':url.pathname)
  if(!file.startsWith(folder+'/')){res.writeHead(400).end();return}
  let content
  try{content=await readFile(file)}catch{
    file=path.join(folder,'404.html')
    content=await readFile(file)
    res.statusCode=404
  }
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream')
  res.end(content)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const site='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({executablePath:process.env.FORGE_CHROMIUM||undefined})
try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  let catalog=false
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(/\.supabase\.co\/rest\/v1\/forge_catalog/,async route=>{
    catalog=true
    assert.ok(route.request().headers().apikey.startsWith('sb_publishable_'))
    await route.fulfill({json:[]})
  })
  const response=await page.goto(site+'/ranking/comparar')
  assert.equal(response.status(),404)
  await page.getByRole('heading',{name:'Ranking'}).waitFor()
  await page.getByRole('link',{name:'Entrenar',exact:true}).click()
  await page.getByRole('heading',{name:'Entrenar',exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  await page.goto(site+'/#invitacion=abc')
  await page.getByRole('dialog',{name:'Crear cuenta con invitación'}).waitFor()
  await page.getByLabel('Correo electrónico').waitFor()
  assert.equal(await page.getByLabel('Código de invitación').inputValue(),'abc')
  assert.ok(catalog)
  assert.equal((await (await page.request.get(site+'/manifest.webmanifest')).json()).display,'standalone')
  await page.evaluate(async()=>{await navigator.serviceWorker.ready})
  await page.context().setOffline(true)
  await page.goto(site+'/ranking/comparar')
  await page.getByRole('heading',{name:'Ranking'}).waitFor()
  await page.context().setOffline(false)
  assert.equal(errors.length,0,errors.join('\n'))
  console.log('Pages: ruta directa con 404.html, navegación móvil, formulario Supabase, catálogo por SDK y manifiesto comprobados')
}finally{
  await browser.close()
  server.close()
}
