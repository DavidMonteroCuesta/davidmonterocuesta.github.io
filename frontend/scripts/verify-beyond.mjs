import assert from 'node:assert/strict'
import {choosePlates} from '../src/beyond/plates.ts'
import {madridDate} from '../src/ascension/series.ts'
import {checkMobileSection,editDropSet,goSection,verifyEvolution} from './verify-ascension.mjs'

export async function verifyBeyond(browser,site,projectRef){
  const limited=choosePlates(100,20,0,{25:1,20:1,15:1})
  assert.deepEqual(limited.exact.discs,[25,15])
  assert.equal(choosePlates(22,20,0,{2.5:1}).lower.total,20)
  assert.equal(choosePlates(22,20,0,{2.5:1}).upper.total,25)
  assert.equal(choosePlates(20.5,20,0,{.25:1}).exact.total,20.5)
  assert.equal(choosePlates(10,20,0,{5:1}).lower,undefined)

  const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true})
  const user={id:'50000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',
    email:'beyond-test@example.invalid',app_metadata:{},user_metadata:{},created_at:'2026-10-01T10:00:00Z'}
  const until=Math.floor(Date.now()/1000)+3600
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:user.id,role:'authenticated',exp:until})+'.dGVzdA'
  await page.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{
    key:'sb-'+projectRef+'-auth-token',
    session:{access_token:token,refresh_token:'local-fixture',token_type:'bearer',expires_in:3600,expires_at:until,user},
  })
  const exercise={id:'ex-003',name:'Press plano con barra',group:'Pecho',equipment:'Barra',mode:'total',side:'Bilateral'}
  const settings={id:'preferences',kind:'settings',revision:1,updated_at:'2026-12-01',data:{rest:90,timezone:'Europe/Madrid'}}
  const documents=new Map([[settings.id,settings]])
  const auth={user:'Atenea',userId:51,uid:user.id,configured:true}
  const title={id:'paso',title:'Primer paso',rarity:'common',earned:'2026-12-01T10:00:00Z',progress:1,target:1,equipped:true}
  const athlete={id:51,display:'Atenea',username:'atenea',avatar:'/app.svg',banner:'/gym.jpg',joined:'2026-10-01',
    bio:'Entrenamiento de fuerza',xp:200,level:2,rank:'BRONZE',workouts:4,records:2,badges:[{id:'one',label:'Primer entrenamiento'}],olympusTitle:title}
  const global={scope:'global',subject:'global',mode:'absolute',points:600,official:true,rank:23,coverage:9,needed:9}
  const ranked={version:1,id:'current',identity:athlete,scores:[global],relative:false,events:[],rules:[],families:[],
    rewards:[],seasons:[],titles:[title]}
  const mission={id:'weekly-days',name:'Ritmo constante',description:'Entrena en dos días distintos.',cadence:'week',rarity:'common',
    progress:2,target:2,xp:45,earned:'2026-12-01'}
  const awards={xp:180,level:2,priorLevel:1,missions:[mission],awards:[{id:mission.id,name:mission.name,xp:45}],newTitles:1,activeDuels:0}
  const errors=[]
  const cosmeticRequests=[]
  let mutations=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(/\.supabase\.co\//,async route=>{
    const routePath=new URL(route.request().url()).pathname
    const name=routePath.split('/').at(-1)
    if(routePath==='/auth/v1/user')return route.fulfill({json:user})
    if(name==='forge_account')return route.fulfill({json:auth})
    if(name==='forge_records')return route.fulfill({json:[...documents.values()]})
    if(name==='forge_catalog')return route.fulfill({json:[{detail:exercise}]})
    if(['forge_photos','forge_my_records','forge_duels','forge_sharing','forge_feed'].includes(name))return route.fulfill({json:[]})
    if(name==='forge_competition')return route.fulfill({json:{entries:[]}})
    if(name==='forge_profile'){
      const id=route.request().postDataJSON().p_id
      return route.fulfill({json:id===52?{...athlete,id:52,display:'Atlas',username:'atlas',xp:400,level:3}:athlete})
    }
    if(name==='forge_social'){
      const input=route.request().postDataJSON()
      if(input.p_action==='me')return route.fulfill({json:{settings:{...athlete,visibility:{},relative:false},admin:false}})
      return route.fulfill({json:[]})
    }
    if(name==='forge_ranked_inbox')return route.fulfill({json:{events:[],titles:[]}})
    if(name==='forge_ranked_summary')return route.fulfill({json:{scores:[global],rules:[]}})
    if(name==='forge_ranked_home')return route.fulfill({json:ranked})
    if(name==='forge_beyond_sync')return route.fulfill({json:{ranked:'confirmed'}})
    if(name==='forge_missions')return route.fulfill({json:awards})
    if(name==='forge_cosmetics'||routePath.includes('/forge-banners/')){
      cosmeticRequests.push(routePath)
      return route.fulfill({status:501,json:{message:'Ruta cosmética retirada'}})
    }
    if(name==='forge_write'){
      const input=route.request().postDataJSON()
      mutations++
      const row={id:input.p_id,kind:input.p_kind,data:input.p_data,revision:input.p_revision+1,updated_at:new Date().toISOString()}
      documents.set(row.id,row)
      return route.fulfill({json:row})
    }
    return route.fulfill({status:501,json:{message:'Ruta fuera del escenario local: '+routePath}})
  })
  assert.equal((await page.goto(site+'/programas')).status(),404)
  await page.getByRole('heading',{name:'Programas',exact:true}).waitFor()
  await page.getByRole('button',{name:'Crear programa'}).click()
  await page.getByRole('textbox',{name:'Nombre',exact:true}).fill('Bloque de prueba')
  await page.getByRole('button',{name:'Añadir día'}).click()
  await page.getByRole('button',{name:'Repetir semana 1'}).click()
  await page.getByRole('button',{name:'Guardar programa'}).click()
  await page.getByRole('heading',{name:'Bloque de prueba'}).waitFor()
  const plan=[...documents.values()].find(row=>row.kind==='program')
  assert.equal(plan.data.weeks.length,2)
  assert.notEqual(plan.data.weeks[0].slots[0].id,plan.data.weeks[1].slots[0].id)

  await page.goto(site+'/discos')
  await page.getByRole('textbox',{name:'Peso total deseado',exact:true}).fill('100')
  await page.getByRole('heading',{name:'Combinación exacta · 100 kg'}).waitFor()
  await page.getByRole('textbox',{name:'Peso total deseado',exact:true}).fill('20,5')
  await page.getByRole('heading',{name:'Combinación exacta · 20,5 kg'}).waitFor()
  await verifyRefinement(page,site)

  await page.goto(site+'/recuperacion')
  await page.getByText('Mapa de molestias',{exact:true}).click()
  await page.getByRole('button',{name:'Posterior',exact:true}).click()
  await page.getByRole('button',{name:'Dorsales izquierdo'}).click()
  await page.getByRole('heading',{name:'Dorsales'}).waitFor()
  await page.getByRole('combobox',{name:'Intensidad percibida'}).click()
  await page.getByRole('option',{name:'Moderada',exact:true}).click()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
  await page.getByRole('textbox',{name:'Horas de sueño',exact:true}).fill('7,5')
  await page.getByRole('button',{name:'Guardar registro'}).click()
  await page.getByText('Registro personal',{exact:true}).waitFor()
  assert.equal([...documents.values()].find(row=>row.kind==='recovery').data.sleep,7.5)
  assert.equal([...documents.values()].find(row=>row.kind==='recovery').data.soreness.lats,2)
  for(const [path,heading] of [['duelos','FORGE Duels'],['misiones','Misiones'],['compartidos','Planes compartidos']]){
    await page.goto(site+'/'+path)
    await page.getByRole('heading',{name:heading,exact:true}).waitFor()
    assert.equal(await page.locator('select').count(),0)
    if(path==='misiones'){
      await page.getByRole('heading',{name:'Nuevo nivel · 2'}).waitFor()
      await page.getByText('Ritmo constante · +45 XP',{exact:true}).waitFor()
    }
  }

  await page.goto(site+'/entrenar')
  await page.getByRole('navigation',{name:'Principal'}).getByRole('link',{name:'Competir'}).waitFor()
  await page.getByRole('button',{name:'Iniciar',exact:true}).first().click()
  await page.getByRole('heading',{name:'Entrenamiento en curso'}).waitFor()
  await page.getByRole('button',{name:'Añadir ejercicio',exact:true}).click()
  await page.getByRole('button',{name:/Press plano con barra/}).click()
  await page.getByRole('button',{name:'Modo rápido'}).click()
  await page.getByRole('textbox',{name:'Peso (kg) serie 1',exact:true}).fill('12,5')
  await page.getByRole('textbox',{name:'Reps serie 1',exact:true}).fill('8')
  await editDropSet(page)
  await page.getByRole('button',{name:'Completar serie 1'}).click()
  await page.getByRole('button',{name:'Pausar',exact:true}).click()
  await page.getByText('Descanso pausado',{exact:false}).first().waitFor()
  await page.getByRole('button',{name:'Modo clásico'}).click()
  assert.equal(await page.getByRole('textbox',{name:'Peso (kg) serie 1',exact:true}).inputValue(),'12,5')
  await page.waitForFunction(()=>[...document.querySelectorAll('[role=status]')].some(element=>element.textContent==='Guardado'))
  const workout=[...documents.values()].find(row=>row.kind==='workout')
  assert.equal(workout.data.exercises[0].sets[0].weight,12.5)
  await page.goto(site+'/ranking/rangos')
  await page.getByRole('button',{name:/Continuar Entrenamiento libre/}).waitFor()
  await page.getByRole('button',{name:/Continuar Entrenamiento libre/}).click()
  await page.getByRole('heading',{name:'Entrenamiento en curso'}).waitFor()
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller))
  const priorWrites=mutations
  await page.context().setOffline(true)
  await page.reload()
  const cachedWeight=page.getByRole('textbox',{name:'Peso (kg) serie 1',exact:true})
  await cachedWeight.waitFor()
  assert.equal(await cachedWeight.inputValue(),'12,5')
  await cachedWeight.fill('14,75')
  await page.getByText('Guardado localmente · pendiente',{exact:true}).waitFor()
  await page.reload()
  await page.getByRole('textbox',{name:'Peso (kg) serie 1',exact:true}).waitFor()
  assert.equal(await page.getByRole('textbox',{name:'Peso (kg) serie 1',exact:true}).inputValue(),'14,75')
  assert.equal(mutations,priorWrites)
  await page.context().setOffline(false)
  await page.waitForFunction(()=>[...document.querySelectorAll('[role=status]')].some(element=>element.textContent==='Guardado'))
  const written=documents.get(workout.id)
  assert.equal(written.data.exercises[0].sets[0].weight,14.75)
  const set=written.data.exercises[0].sets[0]
  assert.equal(set.type,'Drop set')
  assert.deepEqual(set.drops.map(drop=>[drop.weight,drop.reps,drop.done]),[[10,4,true]])
  assert.equal([...documents.values()].filter(row=>row.kind==='workout').length,1)
  assert.ok(mutations>=5)
  await page.getByRole('button',{name:'Finalizar',exact:true}).click()
  await page.getByRole('button',{name:'Guardar y finalizar',exact:true}).click()
  await page.getByRole('heading',{name:'Resumen de la sesión'}).waitFor()
  await page.getByText('158 kg de volumen efectivo',{exact:true}).waitFor()

  await page.getByRole('dialog',{
    name:'Finalizar entrenamiento',
    exact:true
  }).waitFor({state:'hidden'})

  await page.locator('.workout-top').getByText(
    'Guardado',{exact:true}
  ).waitFor()

  assert.ok(
    documents.get(workout.id)?.data.ended,
    'El entrenamiento debe estar finalizado y guardado antes de consultar su evolución'
  )

  await verifyEvolution(page,site,workout.id)
  await page.goto(site+'/rutinas')
  await page.getByRole('button',{name:'Crear rutina',exact:true}).click()
  const editor=page.getByRole('dialog',{name:'Crear rutina',exact:true})
  await editor.getByLabel('Nombre',{exact:true}).fill('Rutina con descensos')
  await editor.getByRole('button',{name:'Añadir ejercicio',exact:true}).click()
  await page.getByRole('button',{name:/Press plano con barra/}).click()
  await editor.getByLabel('Peso (kg)',{exact:true}).fill('20')
  await editor.getByText('Tipo de serie e intensidad',{exact:true}).click()
  await editor.getByRole('combobox',{name:'Tipo',exact:true}).click()
  await editor.getByRole('option',{name:'Drop set / descendente',exact:true}).click()
  await editor.getByRole('button',{name:'Añadir descenso',exact:true}).click()
  await editor.getByRole('textbox',{name:'Peso (kg) descenso 1 de serie 1'}).fill('10')
  await editor.getByRole('textbox',{name:'Reps descenso 1 de serie 1'}).fill('4')
  await editor.getByRole('button',{name:'Guardar rutina',exact:true}).click()
  await page.getByRole('heading',{name:'Rutina con descensos',exact:true}).waitFor()
  const routine=[...documents.values()].find(row=>row.kind==='routine')
  assert.equal(routine.data.exercises[0].drops[0].weight,10)
  const program={id:'ascension-plan',kind:'program',revision:1,updated_at:new Date().toISOString(),
    data:{name:'Plan de prueba',status:'active',start:madridDate.format(new Date()),
      weeks:[{kg:5,reps:6,sets:1,slots:[{id:'slot-a',day:0,routine:routine.id}]}]}}
  documents.set(program.id,program)
  await page.goto(site+'/entrenar?rutina='+routine.id+'&programa='+program.id+'&dia=slot-a')
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click()
  await page.getByRole('heading',{name:'Entrenamiento en curso',exact:true}).waitFor()
  const planned=[...documents.values()].find(row=>row.kind==='workout'&&row.data.program?.id===program.id)
  assert.ok(planned)
  const plannedSets=planned.data.exercises[0].sets
  assert.equal(plannedSets.length,1)
  assert.deepEqual([plannedSets[0].weight,plannedSets[0].reps,plannedSets[0].type],[25,6,'Drop set'])
  assert.deepEqual(plannedSets[0].drops.map(drop=>[drop.weight,drop.reps,drop.done]),[[15,4,false]])
  assert.deepEqual(cosmeticRequests,[])
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Beyond: discos, ruta directa, programas, diario anatómico con decimales, navegación a 360 px, modo rápido, recarga sin red y sincronización sin duplicar la sesión verificados con fixture local del SDK')
}


async function verifyRefinement(page,site){
  const retired=page.getByRole('link',{name:/^(Mapa muscular|Personalización)$/})
  const community=page.getByRole('navigation',{name:'Secciones de Competir',exact:true})
  const ranks=community.getByRole('button',{name:'Rangos',exact:true})
  await page.evaluate(()=>localStorage.setItem('forge-beyond-home:51',JSON.stringify({order:['map','program','rank','missions','duels'],hidden:[]})))
  await page.goto(site+'/')
  await page.getByRole('button',{name:'Ver rangos',exact:true}).waitFor()
  assert.equal(await page.getByText('Ver mapa compacto',{exact:true}).count(),0)
  assert.equal(await page.getByRole('heading',{name:'Mapa muscular',exact:true}).count(),0)
  const mobile=page.getByRole('navigation',{name:'Principal'})
  const train=mobile.getByRole('link',{name:'Entrenar',exact:true})
  await train.waitFor()
  assert.deepEqual(await mobile.getByRole('link').allTextContents(),['Inicio','Progreso','Entrenar','Competir','Perfil'])
  assert.equal(await train.locator('svg.lucide-dumbbell').count(),1)
  assert.ok(await train.evaluate(link=>getComputedStyle(link.querySelector('svg')).stroke!==getComputedStyle(link).backgroundColor))

  await mobile.getByRole('link',{name:'Competir',exact:true}).click()
  await page.getByRole('heading',{name:'Rangos musculares',exact:true}).waitFor()
  assert.equal(new URL(page.url()).pathname,'/ranking')
  await ranks.waitFor()
  await checkMobileSection(page)
  await goSection(page,'Competir','Clasificación')
  await page.waitForURL(site+'/ranking/clasificacion')
  await community.getByRole('button',{name:'Clasificación',exact:true}).waitFor()
  await page.goBack()
  await page.getByRole('heading',{name:'Rangos musculares',exact:true}).waitFor()
  assert.equal(new URL(page.url()).pathname,'/ranking')
  await ranks.waitFor()

  for(const [route,label] of [['clasificacion','Clasificación'],['comparar','Comparar'],['amigos','Amigos'],['grupos','Grupos'],['actividad','Actividad']]){
    assert.equal((await page.goto(site+'/ranking/'+route)).status(),404)
    await community.getByRole('button',{name:label,exact:true}).waitFor()
    assert.equal(await community.getByRole('button',{name:label,exact:true}).getAttribute('aria-expanded'),'false')
    assert.equal(new URL(page.url()).pathname,'/ranking/'+route)
  }

  await page.setViewportSize({width:1024,height:820})
  await page.goto(site+'/mapa-muscular/')
  await page.waitForURL(site+'/progreso')
  await page.getByRole('heading',{name:'Progreso',exact:true}).waitFor()
  assert.equal(await retired.count(),0)
  const desktop=page.locator('aside.sidebar')
  await desktop.getByRole('link',{name:'Competir',exact:true}).click()
  await page.getByRole('heading',{name:'Rangos musculares',exact:true}).waitFor()
  await ranks.waitFor()
  assert.equal(new URL(page.url()).pathname,'/ranking')
  await ranks.click()
  const desktopMenu=page.getByRole('dialog',{name:'Secciones de Competir'})
  await desktopMenu.waitFor()
  const anchor=await ranks.boundingBox()
  const menu=await desktopMenu.boundingBox()
  assert.ok(Math.abs(anchor.x-menu.x)<10)
  await desktopMenu.getByRole('button',{name:'Cerrar secciones'}).click()

  await page.goto(site+'/personalizacion')
  await page.waitForURL(site+'/perfil')
  await page.getByRole('heading',{name:'Atenea',exact:true}).waitFor()
  await page.getByText('180 XP',{exact:true}).waitFor()
  assert.equal(await page.getByRole('heading',{name:'Logros',exact:true}).count(),1)
  assert.equal(await page.locator('.profile-identity .identity-avatar img').count(),1)
  assert.equal(await page.locator('.profile-hero img[src="/gym.jpg"]').count(),0)
  assert.equal(await retired.count(),0)
  await page.getByRole('button',{name:'Editar perfil y privacidad'}).click()
  const profile=page.getByRole('dialog',{name:'Perfil y privacidad'})
  await profile.getByLabel('Foto de perfil',{exact:true}).waitFor()
  assert.equal(await profile.locator('input[type=file]').count(),1)
  assert.equal(await profile.getByLabel('Imagen de cabecera',{exact:true}).count(),0)
  await profile.getByRole('button',{name:'Cerrar',exact:true}).click()
  await profile.waitFor({state:'hidden'})
  await page.getByRole('button',{name:'Mis títulos',exact:true}).click()
  await page.getByRole('heading',{name:'Primer paso',exact:true}).waitFor()
  await page.goto(site+'/perfil/52')
  await page.getByRole('heading',{name:'Atlas',exact:true}).waitFor()
  assert.equal(await page.getByText('400 XP',{exact:true}).count(),1)
  assert.equal(await page.locator('.profile-hero img[src="/gym.jpg"]').count(),0)
  await page.setViewportSize({width:360,height:780})
  console.log('Refinement: navegación móvil y de escritorio, mancuerna visible, rutas retiradas, perfiles, XP y títulos verificados')
}
