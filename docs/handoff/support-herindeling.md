# Support opnieuw ingedeeld op vragen — 7 december 2026

Opdracht Onder: de supportpagina is onduidelijk en de tab Leerlingen is weg.
Hij wil zien: nieuwe aanmeldingen (leerlingen met en zonder rijschool, per dag),
terugkerende leerlingen, een groeigrafiek, nieuwe rijscholen en waar ze staan,
en rijschoolgegevens kunnen aanpassen (dat laatste bestond al).

Niveau B: presentatie en navigatie. Geen nieuwe meting, geen API-, rechten- of
databasewijziging. Alle bestaande routes blijven bereikbaar.

## Nieuwe indeling (`lib/support-nav.ts`)

| Menu | Pagina's |
| --- | --- |
| Vandaag (startpagina na inloggen) | `/support/dashboard/vandaag` |
| Leerlingen | Nieuw en groei (`/dashboard/gebruikers`) · Zoeken en hulp (`/dashboard/learners`) |
| Rijscholen | Overzicht en aandacht (`/dashboard`) · Nieuwe aanmeldingen (`/dashboard/inschrijvingen`) · Zoeken en aanpassen (`/support`) |
| Hulpvragen | `/dashboard/journey` |
| Tegoed | `/dashboard/tegoed` |
| Meer cijfers | Conversie en terugkeer (`/support/gebruik`) · Appversies en techniek (`/dashboard/techniek`) |

- **Vandaag** zet drie bestaande bronnen naast elkaar: `owner_support_usage`
  (7 dagen), `owner_growth_dashboard` (7 dagen) en `owner_signup_weeks` (4 weken).
  Elk blok laadt en faalt apart; een storing toont een streepje, nooit een nul.
  Geen persoonsgegevens: namen van leerlingen worden hier niet opgevraagd.
- **Leerlingen** begint met nieuw vandaag en nieuw met/zonder rijschool in de
  gekozen periode, dan de grafieken, dan terugkeer, dan de huidige stand en de
  personenlijst. Appversies, PostHog en schoolkaarten zijn verhuisd naar
  Meer cijfers → Appversies en techniek (zelfde component, `view="techniek"`).
- **Terugkeer** komt uit het bestaande conversierapport (`retention1`,
  `retention7`): van de leerlingen die op een dag actief waren, wie was dat een
  dag of een week later weer. Nieuwe en bestaande leerlingen samen; het is geen
  percentage van nieuwe aanmeldingen. Dat zou een nieuwe meting zijn.

## Bekende grenzen

- "Nieuwe rijscholen" op Vandaag zijn inschrijvingen via de website; een
  rijschool die op een andere manier is aangemaakt staat daar niet tussen. Het
  rijschooloverzicht telt rijschoolrecords en kan dus een ander getal tonen.
- Oudere leerlingaccounts hebben geen vastgelegde indeling met/zonder
  rijschool; ze staan apart als onbekend.
- De pagina Leerlingen vraagt nu ook het conversierapport op (één keer per
  periodekeuze of handmatig vernieuwen, niet in de 30-secondenverversing).

## Bewijs

Tests, typecheck, lint en productiebuild met isolatiecontrole: zie de PR.
Schermen lokaal bekeken met een tijdelijke voorbeeldroute met uitsluitend
verzonnen gegevens (desktop 1440 px en mobiel 375 px, ook met een falende
bron); die route is vóór de commit verwijderd. Niet bewezen: de schermen met
echte gegevens achter login en tweefactor. Dat kan pas na uitrol.
