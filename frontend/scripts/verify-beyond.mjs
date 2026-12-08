import assert from 'node:assert/strict'
import {choosePlates} from '../src/beyond/plates.ts'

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
  const errors=[]
  let mutations=0
  page.on('pageerror',error=>errors.push(error.message))
  await page.route(/\.supabase\.co\//,async route=>{
    const routePath=new URL(route.request().url()).pathname
    const name=routePath.split('/').at(-1)
    if(routePath==='/auth/v1/user')return route.fulfill({json:user})
    if(name==='forge_account')return route.fulfill({json:auth})
    if(name==='forge_records')return route.fulfill({json:[...documents.values()]})
    if(name==='forge_catalog')return route.fulfill({json:[{detail:exercise}]})
    if(['forge_photos','forge_my_records','forge_social','forge_duels','forge_sharing'].includes(name))return route.fulfill({json:[]})
    if(name==='forge_ranked_inbox')return route.fulfill({json:{events:[],titles:[]}})
    if(name==='forge_ranked_summary')return route.fulfill({json:{scores:[],rules:[]}})
    if(name==='forge_beyond_sync')return route.fulfill({json:{ranked:'confirmed'}})
    if(name==='forge_missions')return route.fulfill({json:{xp:0,level:1,missions:[],awards:[],activeDuels:0}})
    if(name==='forge_cosmetics')return route.fulfill({json:{card:null,catalog:[],badges:[],awards:[],level:1}})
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
  await page.goto(site+'/mapa-muscular')
  await page.getByRole('button',{name:'Posterior',exact:true}).click()
  await page.getByRole('button',{name:'Dorsales izquierdo'}).click()
  await page.getByRole('heading',{name:'Dorsales'}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)

  await page.goto(site+'/recuperacion')
  await page.getByRole('textbox',{name:'Horas de sueño',exact:true}).fill('7,5')
  await page.getByRole('button',{name:'Guardar registro'}).click()
  await page.getByText('Registro personal',{exact:true}).waitFor()
  assert.equal([...documents.values()].find(row=>row.kind==='recovery').data.sleep,7.5)
  for(const [path,heading] of [['duelos','FORGE Duels'],['misiones','Misiones'],['personalizacion','Personalización'],['compartidos','Planes compartidos']]){
    await page.goto(site+'/'+path)
    await page.getByRole('heading',{name:heading,exact:true}).waitFor()
    assert.equal(await page.locator('select').count(),0)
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
  assert.equal([...documents.values()].filter(row=>row.kind==='workout').length,1)
  assert.ok(mutations>=5)
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Beyond: discos, ruta directa, programas, mapa, diario decimal, navegación a 360 px, modo rápido, recarga sin red y sincronización sin duplicar la sesión verificados con fixture local del SDK')
}
