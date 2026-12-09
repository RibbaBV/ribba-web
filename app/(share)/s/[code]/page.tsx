// Landingspagina van een deellink: link.ribba.app/s/CODE (deelketen, 18 nov
// 2026). Met de app geïnstalleerd opent iOS de app via de AASA (/s/*) en komt
// een vriend hier nooit; Android pas na de store-build met pathPrefix /s
// (ribbaPro werkitem A10). Zonder app: de code groot, stores, en de uitleg
// dat je na het installeren deze link opnieuw opent. Elke echte opening
// wordt geteld (zie lib/deelketen.ts); een onbekende code toont een neutrale
// pagina en telt niets.
import OpenStudyInvite from './OpenStudyInvite';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import RibbaLogo from '@/app/components/RibbaLogo';
import { AppStoreBadge, GooglePlayBadge } from '@/app/components/StoreBadges';
import { appDeelLink, deelketenDb, normaliseerDeelcode, playStoreDeelLink, registreerLinkOpening } from '@/lib/deelketen';

export const dynamic = 'force-dynamic';
type InviteProps = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ samen?: string | string[]; examen?: string | string[] }>;
};

function uitnodigingSoort({ samen, examen }: Awaited<InviteProps['searchParams']>) {
  if (samen === '1') return 'samen';
  return examen === '1' ? 'examen' : 'algemeen';
}

const preview = {
  samen: {
    title: 'Zullen we samen gratis theorie leren op Ribba?',
    description: 'Voeg me toe als studiemaatje. Oefen gratis met theoriekaarten, volg mijn voortgang en vergelijk onze punten.',
    bestand: 'studiemaatjes-uitnodiging.jpg',
    alt: 'Twee studiemaatjes oefenen verkeersborden.',
  },
  examen: {
    title: 'Allebei 1 extra gratis oefenexamen',
    description: 'Nieuw bij Ribba? Meld je aan via deze link en log in via de mail of met Google/Apple. Dan krijgen jij en je vriend allebei een extra oefenexamen.',
    bestand: 'oefenexamen-deelpreview.jpg',
    alt: 'Bij Ribba krijgen jij en je vriend allebei 1 extra gratis oefenexamen.',
  },
  algemeen: {
    title: 'Een vriend nodigt je uit voor Ribba',
    description: 'Oefen gratis voor je theorie-examen in de Ribba-app.',
    bestand: 'leerling-deelpreview.jpg',
    alt: 'Twee Ribba-tickets met de tekst Samen oefenen voor je theorie.',
  },
} as const;

export async function generateMetadata({ searchParams }: InviteProps): Promise<Metadata> {
  const { title, description, bestand, alt } = preview[uitnodigingSoort(await searchParams)];
  const image = { url: 'https://link.ribba.app/' + bestand, width: 1200, height: 630, alt };
  return {
    title, description,
    openGraph: { title, description, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
    robots: { index: false, follow: false },
  };
}

export default async function DeelLinkPagina({ params, searchParams }: InviteProps) {
  const { code: ruw } = await params;
  const uitnodiging = uitnodigingSoort(await searchParams);
  const samen = uitnodiging === 'samen';
  const examen = uitnodiging === 'examen';
  const code = normaliseerDeelcode(ruw);
  const ua = (await headers()).get('user-agent');
  const resultaat = code ? await registreerLinkOpening(code, ua, deelketenDb(), samen ? 'study' : examen ? 'exam' : 'general') : 'onbekende_code';

  if (!code || resultaat === 'onbekende_code') return <Neutraal />;

  return (
    <div className="registration-page">
      <div className="registration-card" style={{ textAlign: 'center' }}>
        <RibbaLogo />
        <h1>{samen ? 'Zullen we samen theorie leren?' : preview[uitnodiging].title}</h1>
        <p className="subtitle">
          {samen
            ? 'Word gratis studiemaatjes op Ribba. Oefen met dagelijkse theoriekaarten en volg elkaars voortgang.'
            : examen ? preview.examen.description
              : 'Oefen gratis voor je theorie-examen in de Ribba-app. Download de app en maak een account aan.'}
        </p>
        {samen ? (
          <p className="subtitle">Open deze link na het installeren opnieuw om de uitnodiging van je studiemaatje te accepteren.</p>
        ) : (
          <>
            <p className="subtitle" style={{ marginTop: 24, marginBottom: 6, fontSize: 13 }}>Code van je vriend</p>
            <p
              aria-label={`Code ${code.split('').join(' ')}`}
              style={{ fontSize: 40, fontWeight: 800, letterSpacing: 6, margin: '0 0 8px', fontVariantNumeric: 'tabular-nums' }}
            >
              {code}
            </p>
            {/* 8 dec 2026: de app heeft geen codeveld (inlogscherm bewust eenvoudig,
                ribbaPro 04b120cce). De code komt alleen binnen via "Open in de app". */}
            <p className="subtitle">Na het installeren: open deze link opnieuw en tik op Open in de app.</p>
          </>
        )}
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
          <AppStoreBadge />
          {/* Android: de Play Store geeft de code mee aan de app (install referrer, 8 dec 2026). */}
          <GooglePlayBadge href={samen ? undefined : playStoreDeelLink(code, examen)} />
        </div>
        {/* 8 dec 2026: een echte knop i.p.v. een klein linkje — dit is de route waarlangs de code de app bereikt. */}
        <p className="subtitle" style={{ marginTop: 28, marginBottom: 0, fontSize: 14 }}>Heb je de app al?</p>
        {samen
          ? <OpenStudyInvite href={appDeelLink(code, true)} className="btn-primary" />
          : <a href={appDeelLink(code, false, examen)} className="btn-primary" style={{ marginTop: 10 }}>Open in de app</a>}
      </div>
    </div>
  );
}

function Neutraal() {
  return (
    <div className="registration-page">
      <div className="registration-card" style={{ textAlign: 'center' }}>
        <RibbaLogo />
        <h1>Deze link klopt niet helemaal</h1>
        <p className="subtitle">
          Vraag je vriend om een nieuwe uitnodigingslink, of download de Ribba-app om zelf te beginnen.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 24, flexWrap: 'wrap' }}>
          <AppStoreBadge />
          <GooglePlayBadge />
        </div>
      </div>
    </div>
  );
}
