import {NextRequest} from 'next/server';
import {withSupportAccess,SupportRequestError} from '@/lib/support-auth';
import {isUuid,parseCaseRequest} from '@/lib/owner-journey';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const params=new URL(req.url).searchParams;
 const school=params.get('school');
 return withSupportAccess(req,{action:'owner.journey.read',level:0,ownerOnly:true,targetSchoolId:isUuid(school)?school:undefined},async({supabase,user})=>{
  if(school!==null&&!isUuid(school))throw new SupportRequestError('Ongeldige rijschool.',400);
  const {data,error}=await supabase.rpc('owner_school_journey',{p_actor:user.id,p_school:school});
  if(error||!data)throw new SupportRequestError('De klantreis is nog niet beschikbaar. Probeer het later opnieuw.',503);
  if(data.status==='not_found')throw new SupportRequestError('Rijschool niet gevonden.',404);
  if(params.get('summary')==='1'){
   const {open,due}=data.support_summary??{};
   if(!Number.isSafeInteger(open)||!Number.isSafeInteger(due)||open<0||due<0||due>open)
    throw new SupportRequestError('De stand van de hulpvragen is tijdelijk niet beschikbaar.',503);
   return {open,due};
  }
  // Same owner/MFA/audit gate; missing migration must not break existing support.
  let workflows;
  try {
   const result=await supabase.rpc('owner_workflow_summary',{p_actor:user.id,p_school:school});
   workflows=result.error||result.data?.status!=='ready'?{status:'unavailable'}:result.data;
  } catch { workflows={status:'unavailable'}; }
  return {...data,workflows};
 });
}
export async function POST(req:NextRequest){
 return withSupportAccess(req,{action:'owner.support_case.save',level:0,ownerOnly:true},async({supabase,user})=>{
  let raw:string;
  try{raw=await req.text();}catch{throw new SupportRequestError('Ongeldige registratie.',400);}
  if(raw.length>4096)throw new SupportRequestError('Registratie is te groot.',413);
  let body:ReturnType<typeof parseCaseRequest>;
  try{body=parseCaseRequest(JSON.parse(raw));}catch{body=null;}
  if(!body)throw new SupportRequestError('Controleer de ingevulde velden.',400);
  const {data,error}=await supabase.rpc('owner_save_support_case',{p_actor:user.id,p_school:body.school_id,p_id:body.id,p_revision:body.revision,p_case:body.case});
  if(error||!data)throw new SupportRequestError('Opslaan is niet bevestigd. Probeer opnieuw; dezelfde registratie wordt niet dubbel opgeslagen.',503);
  if(data.status==='conflict')throw new SupportRequestError('Deze registratie is inmiddels gewijzigd. Laad de gegevens opnieuw.',409);
  if(data.status==='not_found')throw new SupportRequestError('Rijschool niet gevonden.',404);
  return data;
 });
}
