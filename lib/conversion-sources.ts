/** Server-only bronlezer. Geen leerlinginhoud/contactvelden; de API geeft alleen aggregaten terug. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Activity, Segment, ConversionSources, ReceiptRow, ReferralRow, SchoolRow, SourceState } from './conversion-metrics';
const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;
export type PageResult = { data: unknown[] | null; error: unknown };
/** Een harde limiet wordt nooit stil als een volledige populatie getoond. */
export async function readCompletePages<T>(read: (from: number, to: number) => PromiseLike<PageResult>): Promise<{ rows: T[]; state: SourceState }> {
 const rows: T[] = [];
 try {
  for (let from = 0; from <= MAX_ROWS; from += PAGE_SIZE) {
   const page = await read(from, from + PAGE_SIZE - 1);
   if (page.error || !Array.isArray(page.data)) return { rows: [], state: { status: 'unavailable', reason: 'Bron kon niet volledig worden gelezen.' } };
   if (from === MAX_ROWS && page.data.length) return { rows: [], state: { status: 'truncated', reason: 'Meer dan 50.000 bronrecords; een databaseaggregaat is nodig.' } };
   rows.push(...page.data as T[]);
   if (page.data.length < PAGE_SIZE) return { rows, state: { status: 'ready' } };
  }
 } catch { return { rows: [], state: { status: 'unavailable', reason: 'Bron kon niet volledig worden gelezen.' } }; }
 return { rows: [], state: { status: 'truncated', reason: 'De bron overschrijdt de leesgrens.' } };
}
export async function loadConversionSources(supabase: SupabaseClient, from:string, to:string, segment:Segment, internal:boolean, now = new Date()): Promise<ConversionSources> {
 const capturedAt = now.toISOString();
 const [events, schools, receipts, referrals] = await Promise.all([
  supabase.rpc('support_activity_report',{p_from:from,p_to:to,p_segment:segment,p_internal:internal}),
  readCompletePages<SchoolRow>((from, to) => supabase.from('drivingschools').select('id,is_internal,created_at').lte('created_at',capturedAt).order('id').range(from,to)),
  readCompletePages<ReceiptRow>((from, to) => supabase.from('billing_webhook_receipts').select('id,school_id,provider,event_kind,status,side_effect_stage,first_received_at,external_event_id').lte('first_received_at',capturedAt).order('id').range(from,to)),
  readCompletePages<ReferralRow>((from, to) => supabase.from('ribba_referrals').select('id,school_id,aangemeld_op,verdiend_op,void_op').lte('aangemeld_op',capturedAt).order('id').range(from,to)),
 ]);
 const activity:Activity|undefined=events.error?undefined:events.data??undefined;
 const measurement:SourceState=activity?{status:'ready'}:{status:'unavailable',reason:'Appgebruik kon niet worden opgehaald.'};
 return {
   capturedAt,activity,events:[],accounts:[],links:[],schools:schools.rows,
   receipts:receipts.rows,referrals:referrals.rows,
   states:{events:measurement,accounts:measurement,schools:schools.state,links:{status:'ready'},
     receipts:receipts.state,referrals:referrals.state},
 };
}
