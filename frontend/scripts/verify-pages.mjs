import http from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {verifyBeyond} from './verify-beyond.mjs'
import {goSection,verifySeriesMath} from './verify-ascension.mjs'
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
  let projectRef
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(/\.supabase\.co\//,async route=>{
    if(new URL(route.request().url()).pathname!=='/rest/v1/forge_catalog')return route.abort('blockedbyclient')
    catalog=true
    projectRef=new URL(route.request().url()).hostname.split('.')[0]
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
  verifySeriesMath()
  await verifyOlympus(projectRef)
  await verifyBeyond(browser,site,projectRef)
  console.log('Pages: ruta directa con 404.html, navegación móvil, formulario Supabase, catálogo por SDK y manifiesto comprobados')
}finally{
  await browser.close()
  server.close()
}

async function verifyOlympus(projectRef){
  const page=await browser.newPage({viewport:{width:320,height:740},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  const user={id:'20000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',
    email:'atlas@example.invalid',app_metadata:{},user_metadata:{},created_at:'2026-10-01T10:00:00Z'}
  const expires=Math.floor(Date.now()/1000)+3600
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,role:'authenticated',exp:expires})+'.dGVzdA'
  await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{
    key:'sb-'+projectRef+'-auth-token',
    session:{access_token:token,refresh_token:'local-fixture',token_type:'bearer',expires_in:3600,expires_at:expires,user},
  })
  const title={id:'paso',title:'Primer paso',rarity:'common',condition:'Registra tu primera sesión válida.',
    earned:'2026-12-01T10:00:00Z',progress:1,target:1}
  const identity={id:11,display:'Atlas'}
  const score={scope:'global',subject:'global',mode:'absolute',points:600,official:true,rank:23,coverage:9,needed:9}
  const event={id:1,workout:'test-workout',scope:'global',subject:'global',mode:'absolute',before_rank:22,after_rank:23,
    before_points:560,after_points:600,captured:'2026-12-01T10:00:00Z',season:'2026-t4',version:1,data:{}}
  const home={version:1,id:'current',identity,scores:[score],relative:false,events:[event],rules:[],families:[],
    rewards:[],seasons:[{id:'2026-t4',name:'Olimpo · 2026 T4',starts:'2026-10-01',ends:'2027-01-01',version:1}],
    titles:[title,{id:'inmortal',title:'Inmortal',rarity:'secret',condition:'Condición secreta'}]}
  const errors=[]
  let claims=0
  let equips=0
  let boardRequests=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(/\.supabase\.co\//,async route=>{
    const routePath=new URL(route.request().url()).pathname
    const name=routePath.split('/').at(-1)
    if(routePath==='/auth/v1/user')return route.fulfill({json:user})
    if(['forge_records','forge_photos','forge_catalog','forge_my_records','forge_social'].includes(name))return route.fulfill({json:[]})
    if(name==='forge_account')return route.fulfill({json:{user:identity.display,userId:identity.id,uid:user.id,configured:true}})
    if(name==='forge_ranked_home')return route.fulfill({json:home})
    if(name==='forge_ranked_inbox'){
      claims++
      return route.fulfill({json:claims===1?{events:[event],titles:[title]}:{events:[],titles:[]}})
    }
    if(name==='forge_ranked_equip'){
      assert.equal(route.request().postDataJSON().p_title,'paso')
      title.equipped=true;identity.olympusTitle=title;equips++
      return route.fulfill({json:identity})
    }
    if(name==='forge_ranked_board'){
      const input=route.request().postDataJSON()
      boardRequests++
      return route.fulfill({json:{entries:[{...identity,...score,position:1,own:true,
        history:input.p_compare?[{date:'2026-11-24',points:560},{date:'2026-12-01',points:600}]:[],ascents:[]}],version:1}})
    }
    return route.fulfill({status:501,json:{message:'Ruta fuera del escenario local: '+routePath}})
  })
  await page.goto(site+'/ranking/rangos')
  const dialog=page.getByRole('dialog',{name:'Ascenso competitivo'})
  await dialog.waitFor()
  assert.equal(await dialog.locator('.olympus-reveal').evaluate(el=>getComputedStyle(el).animationName),'none')
  await dialog.getByRole('button',{name:'Ver historial'}).click()
  await page.getByRole('heading',{name:'Historial de ascensos'}).waitFor()
  await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true}))
  const pendingDownload=page.waitForEvent('download')
  await page.getByRole('button',{name:'Compartir ascenso de Rango global'}).click()
  const download=await pendingDownload
  assert.equal(download.suggestedFilename(),'forge-ascenso.svg')
  assert.match(await readFile(await download.path(),'utf8'),/600 puntos/)
  await goSection(page,'Competir','Rangos')
  await page.getByRole('heading',{name:'Rangos musculares'}).waitFor()
  const mode=page.getByRole('combobox',{name:'Modalidad'})
  await mode.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('option',{name:'Fuerza relativa'}).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await mode.getAttribute('aria-expanded'),'false')
  await goSection(page,'Competir','Clasificación Olympus')
  await page.getByText('Mi posición · 1.').waitFor()
  await goSection(page,'Competir','Comparar rangos')
  await page.getByRole('heading',{name:'Comparación competitiva'}).waitFor()
  await page.locator('.olympus-chart svg').first().waitFor()
  await goSection(page,'Competir','Títulos de Olympus')
  await page.getByRole('heading',{name:'Colección de títulos'}).waitFor()
  await page.getByRole('button',{name:'Equipar',exact:true}).click()
  await page.getByRole('button',{name:'Desequipar',exact:true}).waitFor()
  await goSection(page,'Competir','Insignias de Olympus')
  const badges=page.locator('.olympus-title-card')
  await badges.last().waitFor()
  assert.equal(await badges.count(),34)
  assert.equal(await page.locator('select').count(),0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320)
  const sprite=await (await page.request.get(site+'/olympus-badges.svg')).text()
  assert.equal([...sprite.matchAll(/<symbol id="title-/g)].length,56)
  assert.equal(equips,1)
  assert.ok(boardRequests>=2)
  await goSection(page,'Competir','Historial de ascensos')
  await page.reload()
  await page.getByRole('heading',{name:'Historial de ascensos'}).waitFor()
  assert.equal(await page.getByRole('dialog',{name:'Ascenso competitivo'}).count(),0)
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>undefined))
  await page.context().setOffline(true)
  assert.ok(await page.evaluate(()=>fetch('/olympus-badges.svg').then(response=>response.ok)))
  await page.context().setOffline(false)
  assert.equal(errors.length,0,errors.join('\n'))
  await page.close()
  console.log('Olympus: navegación móvil de 320 px, movimiento reducido, ascenso único, teclado, podio, gráfica, títulos e insignias validados con RPC simuladas')
}
