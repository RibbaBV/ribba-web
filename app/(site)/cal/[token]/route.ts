// Edge-runtime proxy: link.ribba.app/cal/{token}.ics → Supabase ical-feed
// Verbergt de Supabase URL voor eindgebruikers en geeft een nette
// ribba.app-link die ze in Apple Calendar / Google / Outlook kunnen
// toevoegen.
//
// Belangrijk: dit is een PROXY (haalt body op en serveert die), geen redirect —
// veel calendar-apps (Apple Calendar, Outlook) volgen geen redirects voor .ics.

export const dynamic = 'force-dynamic';
export const runtime = 'edge';

const SUPABASE_ICAL_URL =
  'https://vsuhctqdtsxyimzsbjds.supabase.co/functions/v1/ical-feed';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  // Strip eventuele .ics suffix zodat /cal/abc.ics → token=abc werkt
  const cleanToken = token.replace(/\.ics$/i, '');

  if (!/^[a-f0-9-]{36}$/i.test(cleanToken)) {
    return new Response('Ongeldig token formaat.', { status: 400 });
  }

  // ?bezet=1 → alleen tijden, elk item heet "Bezet" (geen namen, adressen of
  // notities). Voor boekingstools van derden, zoals Cal.com. Alleen deze ene
  // waarde gaat door; al het andere uit de query laten we vallen.
  const alleenBezet = new URL(req.url).searchParams.get('bezet') === '1';

  const upstream = await fetch(
    `${SUPABASE_ICAL_URL}?token=${encodeURIComponent(cleanToken)}${alleenBezet ? '&bezet=1' : ''}`,
    // Nooit een opgeslagen antwoord: de volledige en de bezet-vorm mogen
    // elkaar niet in de weg zitten, en een agenda moet actueel zijn.
    { cache: 'no-store' },
  );
  const body = await upstream.text();

  // Een fout van de feed (bv. 503 bij een databasestoring) geven we door als
  // gewone tekst en zonder bewaartermijn. Anders onthoudt een agenda-app de
  // foutmelding als agenda, of blijft een tussenlaag de storing uitserveren.
  if (!upstream.ok) {
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type':
        upstream.headers.get('Content-Type') ?? 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ribba-agenda.ics"',
      'Cache-Control': upstream.headers.get('Cache-Control') ?? 'max-age=900',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
