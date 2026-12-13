import { NextRequest } from 'next/server';
import { withSupportAccess, SupportRequestError } from '@/lib/support-auth';
import { parsePeriode } from '@/lib/app-gebruik';
import {readPeriod} from '@/lib/support-period';
import {amsterdamDay,nextDay,buildConversionReport, parseSegment } from '@/lib/conversion-metrics';
import { loadConversionSources } from '@/lib/conversion-sources';
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
 const url = new URL(req.url), days = parsePeriode(url.searchParams.get('dagen'));
 const period=readPeriod(url.searchParams);
 const to=period?.to??amsterdamDay(Date.now());
 const from=period?.from??nextDay(to,1-days);
 const segment = parseSegment(url.searchParams.get('doelgroep')), includeInternal = url.searchParams.get('intern') === '1';
 return withSupportAccess(req, { action: 'appconversies.view', level: 0, ownerOnly: true, targetType: 'growth_aggregates', meta: { van:from,tot:to,dagen: period?.days??days, doelgroep: segment, intern: includeInternal } }, async ({ supabase }) => {
  if(!period && (url.searchParams.has('van')||url.searchParams.has('tot'))) throw new SupportRequestError('Ongeldige periode',400);
  if (!segment) throw new SupportRequestError('Kies leerlingen of rijscholen.', 400);
  const sources = await loadConversionSources(supabase,from,to,segment,includeInternal);
  return buildConversionReport(sources, period?.days??days, segment, includeInternal,to);
 });
}
