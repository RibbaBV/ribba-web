// Niveau 0 — "Gebruik van de app" voor het supportportaal (10 nov 2026).
//
// Alleen aantallen uit app_events (schermen, knoppen, actieve gebruikers,
// plannen-trechter). Geen personen, dus niveau 0 en voor alle supportmedewerkers,
// niet alleen de eigenaar. Wie erbij mag bepaalt withSupportAccess (sessie +
// tweefactor + platform_staff + logregel); wát er terugkomt bepaalt de
// databasefunctie support_app_gebruik() in ribbaPro.
//
// ?dagen=1|7|30|90 (standaard 30), ?intern=1 telt ook test- en pilotscholen mee.
// Beide keuzes gaan mee het logboek in.

import { NextRequest } from 'next/server';
import { withSupportAccess, SupportRequestError } from '@/lib/support-auth';
import {readPeriod} from '@/lib/support-period';
import { parsePeriode } from '@/lib/app-gebruik';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const period=readPeriod(url.searchParams);
  const segment=url.searchParams.get('doelgroep');
  const dagen = parsePeriode(url.searchParams.get('dagen'));
  const intern = url.searchParams.get('intern') === '1';

  return withSupportAccess(
    req,
    { action: 'appgebruik.view', level: 0, targetType: 'app_events', meta: { dagen:period?.days??dagen, intern, van:period?.from,tot:period?.to } },
    async ({ supabase }) => {
      if(period && (segment==='leerlingen'||segment==='rijscholen')){
        const {data,error}=await supabase.rpc('support_usage_range',{p_from:period.from,p_to:period.to,p_segment:segment,p_internal:intern});
        if(error||!data)throw new SupportRequestError('Appgebruik kon niet worden geladen.',503);
        return data;
      }
      if(url.searchParams.has('van')||url.searchParams.has('tot'))throw new SupportRequestError('Ongeldige periode of doelgroep.',400);
      const { data, error } = await supabase.rpc('support_app_gebruik', {
        p_dagen: dagen,
        p_school: null,
        p_include_internal: intern,
      });
      if (error || !data) throw new SupportRequestError('Gebruiksgegevens zijn nog niet beschikbaar. Probeer later opnieuw.', 503);
      return data;
    },
  );
}
