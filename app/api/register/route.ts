import { inschrijfCategorieen } from '@/lib/register-categorieen';
import { ribbaLogoHtml } from '@/lib/email-store-badges';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimit } from '@/lib/rate-limit';
import { isValidEmail, isValidInternationalPhone, isMinimumAge } from '@/utils/validation';
import { isValidPostalCode } from '@/lib/validation';
import { recordReferralAttribution } from '@/lib/referral-attribution';
import {
  isEmailAlBekendConflict,
  emailAlBekendAntwoord,
} from '@/lib/students-registratie-fout';
import {
  aanvullingVoorBestaandeLeerling,
  statusLabel,
  VELDLABELS,
  type Verschil,
} from '@/lib/register-bestaande-leerling';
import {
  moetUitnodigen,
  nodigUitViaServer,
  stuurEigenBevestiging,
  uitnodigingsRegelSchool,
  watGebeurtErNuHtml,
  type UitnodigingsUitkomst,
} from '@/lib/register-uitnodiging';
import { sendAdminNotification, studentRegisteredInfo } from '@/lib/admin-notifications';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const resendApiKey = process.env.RESEND_API_KEY;
// Voor de interne aanroep van invite-student-to-app; zie lib/register-uitnodiging.ts.
const internalFunctionSecret = process.env.INTERNAL_FUNCTION_SECRET;

function getSupabase() {
  return createClient(supabaseUrl, supabaseServiceKey);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendEmail(to: string, subject: string, html: string) {
  if (!resendApiKey) {
    console.warn('RESEND_API_KEY not set, skipping email');
    return;
  }

  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Ribba <noreply@ribba.nl>',
      to,
      // BCC het team zodat we studenten-aanvragen (inschrijvingen) kunnen meelezen.
      bcc: 'team@ribba.nl',
      subject,
      html,
    }),
  });
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0] ?? 'unknown';
  if (!rateLimit(`register:${ip}`, { maxRequests: 5, windowMs: 60_000 })) {
    return NextResponse.json({ error: 'Te veel verzoeken. Probeer het later opnieuw.' }, { status: 429 });
  }

  try {
    const body = await request.json();

    const {
      first_name,
      last_name,
      email,
      phone,
      address,
      postal_code,
      city,
      license_type,
      date_of_birth,
      drivingschool_id,
      ref_code,
    } = body;

    // Server-side validation
    if (!first_name || !last_name || !email || !phone || !address || !postal_code || !city || !license_type || !date_of_birth || !drivingschool_id) {
      return NextResponse.json(
        { error: 'Alle velden zijn verplicht.' },
        { status: 400 },
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Ongeldig e-mailadres.' }, { status: 400 });
    }
    if (!isValidInternationalPhone(phone)) {
      return NextResponse.json({ error: 'Ongeldig telefoonnummer.' }, { status: 400 });
    }
    if (!isValidPostalCode(postal_code)) {
      return NextResponse.json({ error: 'Ongeldige postcode.' }, { status: 400 });
    }
    if (!isMinimumAge(date_of_birth, 16)) {
      return NextResponse.json({ error: 'Je moet minimaal 16 jaar oud zijn.' }, { status: 400 });
    }

    // NB: geen juridische consent hier — die wordt door de Ribba app afgedwongen
    // bij de eerste login van de leerling (blokkerende modal met per-school
    // documenten). Zie docs/handoff/leerling-voorwaarden-registratie.md in ribbaPro.

    const supabase = getSupabase();
    // Get school info for notification email
    const { data: school } = await supabase
      .from('drivingschools')
      .select('name, email, registration_enabled')
      .eq('id', drivingschool_id)
      .single();

    if (!school || !school.registration_enabled) {
      return NextResponse.json(
        { error: 'Rijschool niet gevonden.' },
        { status: 404 },
      );
    }

    // Ook server-side controleren: aangepaste of verouderde formulieren mogen
    // geen opleiding toevoegen die deze rijschool niet aanbiedt.
    const { data: aanbod, error: aanbodFout } = await supabase.from('school_categories')
      .select('lesson_category_code, display_name, is_active').eq('school_id', drivingschool_id).eq('is_active', true);
    if (aanbodFout) return NextResponse.json({ error: 'De opleidingen konden niet worden geladen. Probeer het later opnieuw.' }, { status: 503 });
    if (!inschrijfCategorieen(aanbod ?? []).some(c => c.value === license_type)) {
      return NextResponse.json({ error: 'Deze opleiding wordt niet aangeboden door de rijschool. Kies een beschikbare opleiding.' }, { status: 400 });
    }


    // Check of email al bekend is bij deze rijschool
    const { data: existing } = await supabase
      .from('students')
      .select('id, user_id, status, first_name, last_name, phone, address, postal_code, city, license_type, date_of_birth')
      .eq('email', email.trim().toLowerCase())
      .eq('drivingschool_id', drivingschool_id)
      .limit(1);

    const existingStudent = existing && existing.length > 0 ? existing[0] : null;

    // Als de student al een auth-account heeft (=echt geregistreerd) → blokkeren.
    //
    // De melding zegt bewust niet dat het bij DEZE rijschool is. Dit endpoint
    // is publiek en de aanvrager heeft niet bewezen dat het adres van hem is;
    // zou dit geval anders klinken dan een adres bij een andere school, dan is
    // uit het verschil af te leiden waar een adres hoort. Intern weten we het
    // onderscheid nog gewoon — zie de logregel hieronder.
    if (existingStudent && existingStudent.user_id) {
      console.warn('[register] bestaand account bij deze rijschool', {
        drivingschool_id,
        student_id: existingStudent.id,
      });
      const { error, status } = emailAlBekendAntwoord();
      return NextResponse.json({ error }, { status });
    }

    const studentData = {
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      address: address.trim(),
      postal_code: postal_code.trim().toUpperCase(),
      city: city.trim(),
      license_type,
      date_of_birth,
      drivingschool_id,
      status: 'waitlist',
    };

    let studentId: string;
    // De rij zoals de database hem heeft opgeslagen: een trigger zet
    // "Mag proefles plannen" bij een nieuwe wachtlijstrij, dus die waarde
    // lezen we terug in plaats van hem te raden. Zie lib/register-uitnodiging.ts.
    let nieuweRij: { mag_proefles_plannen: boolean | null; user_id: string | null } | null = null;
    // Bestaat er al een rij die de rijschool aanmaakte (zelfde e-mail, nog geen
    // account), dan vult het formulier alleen lege velden aan en laat het de
    // status staan. Afwijkingen gaan naar de school. Zie
    // lib/register-bestaande-leerling.ts (SEC003).
    let verschillen: Verschil[] = [];
    const status = existingStudent ? existingStudent.status : studentData.status;
    if (existingStudent) {
      const uitkomst = aanvullingVoorBestaandeLeerling(existingStudent, studentData);
      verschillen = uitkomst.verschillen;
      const { error: updateError } = Object.keys(uitkomst.aanvulling).length
        ? await supabase
            .from('students')
            .update(uitkomst.aanvulling)
            .eq('id', existingStudent.id)
            .is('user_id', null)
        : { error: null };
      if (updateError) {
        console.error('Update error:', updateError);
        return NextResponse.json(
          { error: 'Er ging iets mis bij het bijwerken. Probeer het opnieuw.' },
          { status: 500 },
        );
      }
      studentId = existingStudent.id;
    } else {
      const { data: insertedStudent, error: insertError } = await supabase
        .from('students')
        .insert(studentData)
        .select('id, mag_proefles_plannen, user_id')
        .single();
      if (insertError || !insertedStudent) {
        console.error('Insert error:', insertError);
        // De globale UNIQUE(email) op students: dit adres hoort al bij een
        // leerlingrij ergens in Ribba. Geen storing en geen zaak om opnieuw te
        // proberen.
        //
        // Exact hetzelfde antwoord als het blok hierboven, met opzet: dat is
        // het enige wat voorkomt dat de twee gevallen uit elkaar te houden
        // zijn. Zie lib/students-registratie-fout.ts.
        if (isEmailAlBekendConflict(insertError)) {
          console.warn('[register] e-mailadres bestaat al elders in students', {
            drivingschool_id,
          });
          const { error, status } = emailAlBekendAntwoord();
          return NextResponse.json({ error }, { status });
        }
        return NextResponse.json(
          { error: 'Er ging iets mis bij het opslaan. Probeer het opnieuw.' },
          { status: 500 },
        );
      }
      studentId = insertedStudent.id;
      nieuweRij = {
        mag_proefles_plannen: insertedStudent.mag_proefles_plannen ?? null,
        user_id: insertedStudent.user_id ?? null,
      };
    }

    // Mag deze leerling direct een proefles plannen? Dan krijgt hij meteen de
    // wachtwoordmail voor de app, via dezelfde functie die de app gebruikt.
    // Een mislukking laat de inschrijving staan; de school leest het in haar
    // melding. Zie lib/register-uitnodiging.ts (5 nov 2026).
    let uitnodiging: UitnodigingsUitkomst = { soort: 'niet' };
    if (
      moetUitnodigen({
        nieuw: nieuweRij !== null,
        status,
        mag_proefles_plannen: nieuweRij?.mag_proefles_plannen,
        user_id: nieuweRij?.user_id,
        email: studentData.email,
      })
    ) {
      uitnodiging = await nodigUitViaServer({
        supabaseUrl,
        serviceKey: supabaseServiceKey,
        internalSecret: internalFunctionSecret,
        studentId,
        email: studentData.email,
      });
      if (uitnodiging.soort === 'mislukt') {
        console.error('[register] uitnodiging voor de app mislukt', {
          drivingschool_id,
          student_id: studentId,
          fout: uitnodiging.fout,
        });
      }
    }

    // Referral-attributie (?ref=CODE / cookie). Best-effort: vangt intern
    // alle fouten af en mag de registratie nooit laten falen.
    if (ref_code) {
      await recordReferralAttribution({
        refCode: ref_code,
        drivingschoolId: drivingschool_id,
        schoolName: school.name,
        studentId,
        firstName: first_name.trim(),
        email: email.trim().toLowerCase(),
      });
    }

    // Bevestiging aan de leerling — alleen als er geen uitnodiging uitging.
    // Anders heeft hij de ene welkomstmail van de school al (6 nov 2026).
    if (stuurEigenBevestiging(uitnodiging)) await sendEmail(
      email.trim().toLowerCase(),
      `Bevestiging inschrijving bij ${escapeHtml(school.name)}`,
      `
      <div style="font-family: Inter, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px;">
        <div style="margin-bottom: 24px;">${ribbaLogoHtml()}</div>
        <h1 style="font-size: 24px; font-weight: 800; color: #1e293b; margin-bottom: 16px;">Inschrijving ontvangen 🎉</h1>
        <p style="color: #64748b; line-height: 1.6; font-size: 15px;">
          Hoi ${escapeHtml(first_name)},<br><br>
          Je inschrijving bij <strong>${escapeHtml(school.name)}</strong> is goed ontvangen. De rijschool neemt binnenkort contact met je op om je rijlessen in te plannen.
        </p>
        <div style="margin-top: 24px; padding: 16px; background: #f0fdfa; border-radius: 12px;">
          <p style="font-size: 13px; color: #64748b; margin: 0;">
            <strong>Naam:</strong> ${escapeHtml(first_name)} ${escapeHtml(last_name)}<br>
            <strong>E-mail:</strong> ${escapeHtml(email)}<br>
            <strong>Rijbewijs:</strong> ${escapeHtml(license_type)}
          </p>
        </div>
        <div style="margin-top: 24px; padding: 16px; background: #eff6ff; border-radius: 12px;">
          <p style="font-size: 14px; color: #1e293b; font-weight: 700; margin: 0 0 8px 0;">📱 Wat gebeurt er nu?</p>
          <p style="font-size: 13px; color: #475569; margin: 0; line-height: 1.7;">
            ${watGebeurtErNuHtml()}
          </p>
        </div>
        <p style="color: #94a3b8; font-size: 13px; margin-top: 32px;">
          Dit is een automatisch bericht van Ribba.<br>
          Vragen? Mail ons op <a href="mailto:team@ribba.nl" style="color: #2563EB;">team@ribba.nl</a>
        </p>
      </div>
      `,
    );

    // Send notification to driving school
    if (school.email) {
      await sendEmail(
        school.email,
        `Nieuwe inschrijving: ${escapeHtml(first_name)} ${escapeHtml(last_name)}`,
        `
        <div style="font-family: Inter, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; padding: 40px 20px;">
          <div style="margin-bottom: 24px;">${ribbaLogoHtml()}</div>
          <h1 style="font-size: 24px; font-weight: 800; color: #1e293b; margin-bottom: 16px;">Nieuwe inschrijving</h1>
          <p style="color: #64748b; line-height: 1.6; font-size: 15px;">
            ${existingStudent
              ? 'Een leerling die al in je leerlingenlijst stond, heeft het inschrijfformulier op de website ingevuld. Lege velden zijn aangevuld; wat je al had ingevuld en de status zijn niet veranderd.'
              : 'Er is een nieuwe leerling aangemeld via de website.'}
          </p>
          <div style="margin-top: 24px; padding: 16px; background: #f0fdfa; border-radius: 12px;">
            <p style="font-size: 13px; color: #64748b; margin: 0;">
              <strong>Naam:</strong> ${escapeHtml(first_name)} ${escapeHtml(last_name)}<br>
              <strong>E-mail:</strong> ${escapeHtml(email)}<br>
              <strong>Telefoon:</strong> ${escapeHtml(phone)}<br>
              <strong>Adres:</strong> ${escapeHtml(address)}, ${escapeHtml(postal_code)} ${escapeHtml(city)}<br>
              <strong>Geboortedatum:</strong> ${escapeHtml(date_of_birth)}<br>
              <strong>Rijbewijs:</strong> ${escapeHtml(license_type)}<br>
              <strong>Status:</strong> ${escapeHtml(statusLabel(status))}
            </p>
          </div>
          ${verschillen.length
            ? `<div style="margin-top: 16px; padding: 16px; background: #fffbeb; border-radius: 12px;">
            <p style="font-size: 13px; color: #92400e; margin: 0 0 8px 0;"><strong>Anders ingevuld dan bij jou bekend (niet overgenomen):</strong></p>
            <p style="font-size: 13px; color: #64748b; margin: 0;">
              ${verschillen
                .map(
                  (v) =>
                    `<strong>${VELDLABELS[v.veld]}:</strong> bij jou ${escapeHtml(v.bestaand)}, ingevuld ${escapeHtml(v.ingevuld)}`,
                )
                .join('<br>')}
            </p>
            <p style="font-size: 13px; color: #64748b; margin: 8px 0 0 0;">Klopt het nieuwe gegeven? Pas het dan aan in de Ribba app. Ken je deze aanmelding niet, neem dan contact op met de leerling.</p>
          </div>`
            : ''}
          <p style="color: #64748b; font-size: 14px; margin-top: 24px;">
            ${uitnodigingsRegelSchool(uitnodiging)}
          </p>
        </div>
        `,
      );
    }

    // Melding aan het team. Tot 16 nov 2026 zag het team een nieuwe leerling
    // pas bij het openen van de supportpagina; de school en de leerling kregen
    // wél mail. Zonder contactgegevens van de leerling: die zijn van de school.
    // Vangt zelf alle fouten af; de registratie is op dit punt al gelukt.
    await sendAdminNotification('student_registered', studentRegisteredInfo({
      schoolName: school.name,
      studentName: `${first_name.trim()} ${last_name.trim()}`,
      city: city.trim(),
      licenseType: license_type,
      statusLabel: statusLabel(status),
      bestaand: Boolean(existingStudent),
      uitnodiging: uitnodiging.soort,
    }));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Registration error:', error);
    return NextResponse.json(
      { error: 'Er ging iets mis. Probeer het opnieuw.' },
      { status: 500 },
    );
  }
}
