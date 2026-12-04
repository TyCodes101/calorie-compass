import type { Metadata } from 'next';
import Link from 'next/link';

import { POLICY_LAST_UPDATED, SUPPORT_EMAIL, SUPPORT_PATH } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Privacy Policy · MacroMesh',
  description: 'What MacroMesh collects, why, who processes it, and how to export or delete your data.',
};

const sections: { heading: string; body: React.ReactNode }[] = [
  {
    heading: 'What we collect',
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>Meal logs you save:</strong> the text you type to describe a meal, the foods, portions, calories and
          macros you confirm, and when you logged them.
        </li>
        <li>
          <strong>Profile and goals you enter:</strong> your display name, calorie and protein goals, and optionally
          age, height, weight, activity level, and weight entries.
        </li>
        <li>
          <strong>Apple Health (optional, off until you connect it):</strong> if you connect Apple Health, MacroMesh
          reads your weight and body fat (including from smart scales that sync to Apple Health) and stores those
          weigh-ins with your account so your calorie targets can adjust as your weight changes. It also reads your
          average active energy during a weekly check-in to refine the estimate; that average is used for the
          calculation and not stored. If you allow it, MacroMesh writes the daily calories you log back to Apple Health
          as dietary energy. Health data is never used for advertising or marketing, never sold, and never shared with
          third parties except the hosting and database processors listed below that run the service. You can stop
          syncing in Profile and remove access anytime in the Health app; deleting your account removes imported
          weigh-ins.
        </li>
        <li>
          <strong>Account details:</strong> if you choose Sign in with Apple, we receive a stable Apple user identifier
          and, if you share it, your email address (which may be an Apple private relay address). Guest mode uses a
          random identifier stored in a cookie or on your device instead.
        </li>
        <li>
          <strong>Barcodes and photos:</strong> barcode numbers you scan are looked up to find the product. Photos you
          pick for label review stay on your device and are not uploaded.
        </li>
        <li>
          <strong>Service logs:</strong> we record actions such as saving a meal and related technical errors to keep
          the app working. Some records include the account or guest identifier.
        </li>
        <li>
          <strong>Diagnostics:</strong> we use limited error and connection reports to keep MacroMesh working.
          iPhone reports are optional under Profile → Privacy &amp; About. Reports omit meal text and account details.
        </li>
      </ul>
    ),
  },
  {
    heading: 'What we do not collect',
    body: (
      <p>
        No advertising identifiers, no cross-app tracking, no location, no contacts, and no third-party analytics or ad
        SDKs. We do not sell or share your data for advertising.
      </p>
    ),
  },
  {
    heading: 'How we use it',
    body: (
      <p>
        We use account and meal data to turn your descriptions into nutrition estimates, save and show your history and
        progress, and keep your account working across sessions. Your data is not used to train AI models by us.
      </p>
    ),
  },
  {
    heading: 'Usage statistics',
    body: (
      <div className="space-y-3">
        <p>
          MacroMesh measures app opens, setup progress, AI consent choices, meal reviews and saves, save failures,
          corrections, reminder use, sign-in and deletion, and rating prompts. Events include a random install ID,
          app version, build, event time, and coarse categories such as input method or a count range. App opens
          and meal saves also include your calendar date to measure return visits.
        </p>
        <p>
          Usage records are independent of your account. They contain no meal text, food names, nutrition values,
          name, email, account ID, IP address, or advertising ID. We keep them for up to 400 days and use them to
          improve MacroMesh. Turn off Share anonymous usage stats in Profile → Privacy &amp; About to stop sharing
          and clear usage events waiting to send.
        </p>
      </div>
    ),
  },
  {
    heading: 'Service providers',
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>
          <strong>OpenAI</strong> processes meal descriptions and relevant meal context to identify foods and portions. If you use Restaurant mode,
          the menu photo you take or pick is processed the same way to read the dishes. MacroMesh does not save the photo.
          On iOS, MacroMesh asks for permission before using AI meal logging. You can turn it off under Profile → AI meal
          logging and continue to use food search, barcodes, nutrition labels, and Quick Add.
        </li>
        <li>
          <strong>Nutrition databases</strong> (USDA FoodData Central, FatSecret, Open Food Facts, UPC Database, and
          CalorieAPI) receive food search terms or barcode numbers only.
        </li>
        <li>
          <strong>Vercel</strong> handles app requests and runtime logs. <strong>Neon</strong> stores account, guest,
          profile, and food logging data. Both host this service in the United States.
        </li>
        <li>
          <strong>Apple</strong> handles Sign in with Apple if you use it.
        </li>
        <li>
          <strong>Sentry</strong> processes error reports when monitoring is enabled.
        </li>
      </ul>
    ),
  },
  {
    heading: 'Export and deletion',
    body: (
      <p>
        If you use Sign in with Apple, you can export your data or permanently delete your account from the Account section of Profile in the iOS app. Deleting your account
        removes your meals, profile, weight entries, and sign-in links from our database. We attempt to revoke the Apple
        sign-in token when one is available. Guests can use Profile → Delete my
        data to remove the data tied to their session. Anyone can email us for help exporting or deleting their data.
      </p>
    ),
  },
  {
    heading: 'Retention',
    body: (
      <p>
        We keep your data while your account or guest session is in use. You can delete it from Profile.
        Hosting providers may keep encrypted backups for a short period before they expire.
      </p>
    ),
  },
  {
    heading: 'Children',
    body: <p>MacroMesh is not directed to children under 13, and we do not knowingly collect their data.</p>,
  },
  {
    heading: 'Not medical advice',
    body: (
      <p>
        Nutrition values are estimates from databases and AI and may be wrong. MacroMesh is not a medical device and does
        not give medical advice.
      </p>
    ),
  },
  {
    heading: 'Changes and contact',
    body: (
      <p>
        If this policy changes, we will update the date above. Questions or requests:{' '}
        <a className="font-medium text-teal-700 hover:text-teal-600" href={`mailto:${SUPPORT_EMAIL}`}>
          {SUPPORT_EMAIL}
        </a>{' '}
        or the{' '}
        <Link className="font-medium text-teal-700 hover:text-teal-600" href={SUPPORT_PATH}>
          support page
        </Link>
        .
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <div className="app-page app-screen-wide flex min-w-0 flex-col gap-6 py-6">
      <section className="app-card min-w-0 rounded-[32px] p-6">
        <p className="app-section-label">Privacy</p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-950">MacroMesh Privacy Policy</h1>
        <p className="mt-3 text-sm text-slate-600">Last updated {POLICY_LAST_UPDATED}</p>
      </section>
      {sections.map((section) => (
        <section key={section.heading} className="app-card min-w-0 rounded-[32px] p-6">
          <h2 className="text-lg font-semibold text-slate-950">{section.heading}</h2>
          <div className="mt-3 text-sm leading-6 text-slate-700">{section.body}</div>
        </section>
      ))}
    </div>
  );
}
