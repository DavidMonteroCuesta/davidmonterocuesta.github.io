import {createClient} from 'npm:@supabase/supabase-js@2.120.0'

const origins = new Set((Deno.env.get('FORGE_ORIGINS') ??
  'https://davidmonterocuesta.github.io,http://localhost:5173,http://127.0.0.1:5173').split(',').map(s=>s.trim()))

Deno.serve(async request=>{
  const origin=request.headers.get('origin')??''
  const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Vary':'Origin'}
  const reply=(status:number,body:unknown)=>Response.json(body,{status,headers:{...cors,'Cache-Control':'no-store'}})
  if(!origins.has(origin))return new Response(null,{status:403})
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors})
  if(request.method!=='POST')return reply(405,{detail:'Método no permitido'})
  const length=Number(request.headers.get('content-length')||0)
  if(length>4096)return reply(413,{detail:'Solicitud demasiado grande'})
  let input:any
  try{
    const reader=request.body?.getReader()
    if(!reader)throw new Error()
    const decoder=new TextDecoder()
    let bytes=0,text=''
    while(true){
      const segment=await reader.read()
      if(segment.done)break
      bytes+=segment.value.byteLength
      if(bytes>4096){await reader.cancel();return reply(413,{detail:'Solicitud demasiado grande'})}
      text+=decoder.decode(segment.value,{stream:true})
    }
    input=JSON.parse(text+decoder.decode())
  }catch{return reply(422,{detail:'Datos de invitación inválidos'})}
  const {username,email,password,code}=input||{}
  if(typeof username!=='string'||username.trim().length<1||username.trim().length>80||
      typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||
      typeof password!=='string'||password.length<12||password.length>72||
      typeof code!=='string'||!/^[a-f0-9]{48}$/.test(code.trim()))return reply(422,{detail:'Revisa los datos de la cuenta y la invitación'})
  const url=Deno.env.get('SUPABASE_URL')
  const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if(!url||!secret)return reply(503,{detail:'Falta configurar el registro privado en Supabase'})
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}})
  const reserved=await admin.rpc('forge_reserve_invite',{p_code:code.trim()})
  if(reserved.error||!reserved.data)return reply(403,{detail:'Invitación inválida, revocada o agotada'})
  const reservation=reserved.data
  let created:string|undefined
  let completed=false
  try{
    const user=await admin.auth.admin.createUser({email:email.trim(),password,email_confirm:true})
    if(user.error||!user.data.user)return reply(409,{detail:'No se pudo crear esta cuenta. Comprueba el correo o inicia sesión.'})
    created=user.data.user.id
    const saved=await admin.rpc('forge_complete_invite',{p_reservation:reservation,p_user:created,p_name:username.trim()})
    if(saved.error)return reply(409,{detail:'No se pudo completar el alta. Elige otro nombre e inténtalo de nuevo.'})
    completed=true
    return reply(201,{ok:true})
  }finally{
    if(!completed){
      if(created)await admin.auth.admin.deleteUser(created)
      await admin.rpc('forge_release_invite',{p_reservation:reservation})
    }
  }
})
