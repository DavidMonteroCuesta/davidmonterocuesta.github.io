import assert from 'node:assert/strict'
import {buildMuscleHistory,copySeries,discardsDrops,metricHistory,madridDate,patchSeries,summarizeSeries} from '../src/ascension/series.ts'

export function verifySeriesMath(){
 const bar={id:'bar',group:'Pecho',mode:'total',name:'Press'}
 const db={id:'db',group:'Pecho',mode:'dumbbell',name:'Press inclinado'}
 const uni={id:'uni',group:'Pierna',mode:'unilateral',name:'Remo unilateral'}
 const done=(weight,reps,extra={})=>({weight,reps,done:true,...extra})
 const combined=[
   {exercise:bar,sets:[done(100,10,{type:'Calentamiento',rir:3}),done(20,5,{type:'Aproximación'}),
    done(30,8,{type:'Drop set',drops:[done(20,4,{toFailure:true}),done(10,4,{done:false})]}),
    done(10,6,{type:'Back-off'}),done(90,8,{done:false})]},
   {exercise:db,sets:[done(10,4)]},
   {exercise:uni,sets:[done(10,4,{side:'Ambos',rightWeight:12,rightReps:5})]},
 ]
 const stats=summarizeSeries(combined)
 assert.equal(stats.completed,6)
 assert.equal(stats.effective,4)
 assert.equal(stats.volume,1660)
 assert.equal(stats.effectiveVolume,560)
 assert.equal(stats.load,30)
 assert.equal(stats.reps,46)
 assert.equal(stats.failure,1)
 assert.equal(stats.drop,1)
 assert.equal(summarizeSeries([{exercise:{...bar,mode:'cardio'},sets:[{done:true,duration:900,distance:2}]}]).reps,null)
 assert.equal(summarizeSeries([{exercise:{...bar,mode:'smith',smith:'discs',barWeight:20},sets:[done(30,1)]}]).rm,50)
 assert.ok(Math.abs(summarizeSeries([{exercise:bar,sets:[done(100,8)]}],'Brzycki').rm-100*36/29)<1e-10)
 assert.equal(patchSeries({rir:2},{type:'Calentamiento'},'total').rir,undefined)
 assert.equal(patchSeries({rir:2},{type:'Aproximación'},'total').rir,undefined)
 const failure=patchSeries({rir:2},{type:'Al fallo'},'total')
 assert.equal(failure.rir,0)
 assert.equal(patchSeries(failure,{type:'Normal'},'total').rir,undefined)
 assert.equal(patchSeries({type:'Normal'},{rir:0},'total').rir,0)
 assert.equal(patchSeries({type:'Back-off'},{toFailure:true},'total').rir,0)
 const drop=combined[0].sets[2]
 assert.ok(discardsDrops(drop,'Normal'))
 assert.ok(!discardsDrops(drop,'Descendente'))
 const copy=copySeries(drop,'total',()=>Math.random().toString(36))
 assert.equal(copy.type,'Drop set')
 assert.ok(!copy.done&&copy.drops.every(stage=>!stage.done))
 assert.equal(copy.drops[0].rir,0)
 assert.equal(patchSeries(drop,{type:'Normal'},'total').drops,undefined)

 const logged=(iso,sets,exercise=bar,complete=true)=>({id:iso,data:{started:iso,ended:complete?iso:undefined,exercises:[{exercise,sets}]}})
 const base=buildMuscleHistory([
  logged('2026-03-01T22:00:00Z',[done(0,5)]),
  logged('2026-03-02T00:00:00Z',[done(30,5)]),
  logged('2026-03-02T12:00:00Z',[done(40,5)]),
  logged('2026-03-04T00:00:00Z',[done(50,5)]),
  logged('2026-03-05T00:00:00Z',[done(90,5)],bar,false),
  logged('2026-03-05T12:00:00Z',[done(25,5)],{...db,group:'Espalda'}),
 ],[{...db,group:'Bíceps'}])
 assert.equal(base.length,2)
 assert.equal(base.find(line=>line.exercise==='db').group,'Bíceps')
 const line=base.find(line=>line.exercise==='bar')
 assert.deepEqual(metricHistory(line,'load','2026-03-01','2026-03-04',true).points.map(p=>[p.date,p.value]),[
  ['2026-03-01',null],['2026-03-02',0],['2026-03-04',25],
 ])
 assert.equal(metricHistory(line,'average','2026-03-02','2026-03-02',false).last,35)
 assert.equal(metricHistory(line,'load','2026-03-01','2026-03-01',true).hasBaseline,false)
 assert.equal(madridDate.format(new Date('2026-06-05T22:30:00Z')),'2026-06-06')
 assert.equal(buildMuscleHistory([],[]).length,0)
 const many=Array.from({length:1600},(_,i)=>logged(new Date(Date.UTC(2020,0,i+1)).toISOString(),[done(30+i,4)]))
 assert.equal(buildMuscleHistory(many,[])[0].days.size,1600)
 console.log('Ascension: cálculos de series, volumen, 1RM, porcentajes y 1600 sesiones comprobados')
}

export async function goSection(page,area,label){
 const trigger=page.getByRole('navigation',{name:'Secciones de '+area,exact:true}).getByRole('button')
 await trigger.click()
 const menu=page.getByRole('dialog',{name:'Secciones de '+area,exact:true})
 await menu.getByRole('link',{name:label,exact:true}).click()
 await menu.waitFor({state:'hidden'})
}

export async function checkMobileSection(page){
 const trigger=page.getByRole('navigation',{name:'Secciones de Competir',exact:true}).getByRole('button')
 await trigger.focus()
 await trigger.press('Enter')
 const menu=page.getByRole('dialog',{name:'Secciones de Competir',exact:true})
 await menu.waitFor()
 assert.equal(await menu.getByRole('link',{name:'Rangos',exact:true}).getAttribute('aria-current'),'page')
 assert.equal(await menu.getByRole('link',{name:'Rangos',exact:true}).evaluate(el=>el===document.activeElement),true)
 assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden')
 assert.ok((await menu.boundingBox()).y>0)
 await page.keyboard.press('Escape')
 await menu.waitFor({state:'hidden'})
 assert.equal(await trigger.evaluate(el=>el===document.activeElement),true)
 assert.equal(await page.evaluate(()=>document.body.style.overflow),'')
 await trigger.click()
 await menu.waitFor()
 await page.mouse.click(5,5)
 await menu.waitFor({state:'hidden'})
 await trigger.click()
 const header=await menu.locator('.asc-sections-header').boundingBox()
 const controller=await page.context().newCDPSession(page)
 const point={x:Math.round(header.x+header.width/2),y:Math.round(header.y+10)}
 await controller.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]})
 await controller.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,y:point.y+80}]})
 await controller.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 await menu.waitFor({state:'hidden'})
 await controller.detach()
}

export async function editDropSet(page){
 const details=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^Opciones de la serie 1(?:$| ·)/})})
 await details.locator('summary').click()
 const type=details.getByRole('combobox',{name:'Tipo',exact:true})
 const rir=details.getByRole('textbox',{name:'RIR avanzado serie 1',exact:true})
 const choose=async label=>{await type.click();await page.getByRole('option',{name:label,exact:true}).click()}
 await rir.fill('2')
 await choose('Calentamiento')
 assert.equal(await rir.count(),0)
 await choose('Aproximación')
 assert.equal(await rir.count(),0)
 await choose('Normal')
 assert.equal(await rir.inputValue(),'')
 await rir.fill('0')
 assert.equal(await rir.inputValue(),'0')
 await choose('Al fallo')
 assert.equal(await rir.count(),0)
 await details.getByLabel('RIR avanzado serie 1 fijo en 0').waitFor()
 await choose('Back-off')
 assert.equal(await rir.inputValue(),'')
 await choose('Drop set / descendente')
 await details.getByRole('button',{name:'Añadir descenso'}).click()
 await details.getByRole('textbox',{name:'Peso (kg) descenso 1 de serie 1'}).fill('9')
 await details.getByRole('textbox',{name:'Peso (kg) descenso 1 de serie 1'}).fill('10')
 await details.getByRole('textbox',{name:'Reps descenso 1 de serie 1'}).fill('4')
 await details.getByRole('checkbox',{name:'Completar descenso 1 de serie 1'}).check()
 await details.getByRole('button',{name:'Añadir descenso'}).click()
 await details.getByRole('button',{name:'Quitar descenso 2 de serie 1'}).click()
 await choose('Normal')
 const confirmation=page.getByRole('dialog',{name:'Quitar descensos registrados'})
 await confirmation.getByRole('button',{name:'Cancelar',exact:true}).click()
 assert.equal(await details.getByRole('textbox',{name:'Reps descenso 1 de serie 1'}).inputValue(),'4')
 await details.getByRole('button',{name:'Duplicar serie'}).click()
 const duplicate=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^Opciones de la serie 2(?:$| ·)/})})
 await duplicate.locator('summary').click()
 assert.equal(await duplicate.getByRole('textbox',{name:'Peso (kg) descenso 1 de serie 2'}).inputValue(),'10')
 assert.equal(await duplicate.getByRole('checkbox',{name:'Completar descenso 1 de serie 2'}).isChecked(),false)
 await duplicate.getByRole('combobox',{name:'Tipo',exact:true}).click()
 await page.getByRole('option',{name:'Back-off',exact:true}).click()
 await confirmation.getByRole('button',{name:'Cambiar tipo y quitar descensos'}).click()
 assert.equal(await duplicate.getByRole('textbox',{name:'Peso (kg) descenso 1 de serie 2'}).count(),0)
 await page.getByRole('button',{name:'Quitar serie 2',exact:true}).click()
}

export async function verifyEvolution(page,site,workout){
 assert.equal((await page.goto(site+'/evolucion-muscular')).status(),404)
 await page.getByRole('heading',{name:'Evolución muscular',exact:true}).waitFor()
 const chest=page.getByRole('heading',{name:'Pecho · 1 ejercicio',exact:true})
 await chest.waitFor()
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
 assert.equal(await page.locator('header.topbar').getByRole('button',{name:'Evolución muscular',exact:true}).isVisible(),true)
 const requests=[]
 const watch=request=>{if(new URL(request.url()).pathname.includes('/rest/v1/'))requests.push(request.url())}
 page.on('request',watch)
 const metric=page.getByRole('combobox',{name:'Métrica',exact:true})
 await metric.click()
 await page.getByRole('option',{name:'Volumen total',exact:true}).click()
 await page.locator('.asc-line-latest').filter({hasText:/^158 kg × reps/}).waitFor()
 const mode=page.getByRole('combobox',{name:'Visualización',exact:true})
 await mode.click()
 await page.getByRole('option',{name:'Evolución porcentual',exact:true}).click()
 await page.getByText('Press plano con barra · 0 %',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Ampliar gráfica de Pecho'}).click()
 const enlarged=page.getByRole('dialog',{name:'Pecho · 1 ejercicio'})
 await enlarged.waitFor()
 await enlarged.getByRole('button',{name:'Cerrar',exact:true}).click()
 await enlarged.waitFor({state:'hidden'})
 await page.getByRole('checkbox',{name:'Solo favoritos',exact:true}).check()
 await page.getByText('Sin ejercicios para esta métrica',{exact:true}).waitFor()
 await page.getByRole('checkbox',{name:'Solo favoritos',exact:true}).uncheck()
 const period=page.getByRole('combobox',{name:'Periodo',exact:true})
 await period.click()
 await page.getByRole('option',{name:'Periodo personalizado',exact:true}).click()
 await page.getByLabel('Desde',{exact:true}).fill('2000-01-01')
 await page.getByLabel('Hasta',{exact:true}).fill('2000-01-31')
 await page.getByText('Sin ejercicios para esta métrica',{exact:true}).waitFor()
 await period.click()
 await page.getByRole('option',{name:'Todo el historial',exact:true}).click()
 await page.getByText('Press plano con barra · 0 %',{exact:true}).waitFor()
 page.off('request',watch)
 assert.deepEqual(requests,[])
 await page.getByRole('button',{name:'Ver entrenamiento',exact:true}).click()
 await page.waitForURL(site+'/entrenar/'+workout)
 console.log('Ascension: descensos sincronizados, gráfica móvil, filtros locales y acceso al entrenamiento comprobados')
}
