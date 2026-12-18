import Link from "next/link";
import { Logo } from "@/components/Logo";
import { DISCLAIMER } from "@/lib/format";

export const metadata = { title: "Privacy notice" };

// Set both before a public launch: the Data Privacy Act requires a named controller and a way to reach them.
const CONTROLLER = process.env.NEXT_PUBLIC_PRIVACY_CONTROLLER;
const CONTACT = process.env.NEXT_PUBLIC_PRIVACY_EMAIL;
const UPDATED = "December 17, 2026";

const S = ({ h, children }: { h: string; children: React.ReactNode }) => (
  <section className="mt-10"><h2 className="text-xl font-semibold">{h}</h2><div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-ink-2">{children}</div></section>
);

export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <Logo />
      <main id="main" className="mt-12">
        <h1 className="text-[32px] leading-tight md:text-[40px]">Privacy notice</h1>
        <p className="mt-3 text-muted">How IskolarFinder handles your personal information under the Data Privacy Act of 2012 (RA 10173). Last updated {UPDATED}.</p>
        {CONTROLLER && CONTACT && (
          <S h="Who is responsible">
            <p>{CONTROLLER} runs IskolarFinder and is responsible for your personal information. For any privacy question or request, write to our Data Protection Officer at <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-700 hover:underline">{CONTACT}</a>.</p>
          </S>
        )}
        <S h="What we collect">
          <p>Account details (name, email, and a password stored only as a one-way hash) and the profile you choose to give: birth date, location, school, program, year level and GWA.</p>
          <p>Optional sensitive information (household income, household size, PWD, Indigenous Peoples, solo-parent or 4Ps status) is collected only after you give separate, explicit consent, is encrypted at rest, and is used only to check scholarship requirements that ask for it.</p>
          <p>When you search for a town or a scholarship name we have nothing on, we save that search term so we can look it up on the web. We do not record who searched for it.</p>
        </S>
        <S h="Why we use it">
          <p>To compare your profile with scholarship requirements, rank recommendations, and send the reminders you switch on. We do not sell your data, use it for advertising, or show it to other students.</p>
        </S>
        <S h="AI and other services">
          <p>The assistant writes its answers on our own servers by default. If an outside AI service is switched on for it, that service receives only a minimized profile (level, program, year, province, region, GWA) and per-scholarship eligibility results, never your name, email, income or special categories.</p>
          <p>To find scholarships we use an AI service (Google Gemini) and a web search service (Tavily) on public announcements only. They never receive student information.</p>
          <p>The site and its database are hosted by Vercel and Neon. Their servers may be outside the Philippines; they process data only to run the service for us.</p>
        </S>
        <S h="Cookies">
          <p>We use one sign-in cookie to keep you logged in. It cannot be read by scripts on the page. We use no advertising or tracking cookies.</p>
        </S>
        <S h="How long we keep it">
          <p>We keep your information while your account exists. When you delete your account, your profile, matches, saved items, applications and notifications are deleted; copies in encrypted database backups expire within a short period.</p>
        </S>
        <S h="Security and breaches">
          <p>Passwords are hashed, sensitive fields are encrypted, and staff tools are limited by role and recorded in an audit log. If a breach puts your information at risk, we will notify you and the National Privacy Commission within 72 hours of learning of it, as the law requires.</p>
        </S>
        <S h="Your rights">
          <p>You can see and download all your data and correct your profile at any time from Profile &amp; settings. You can withdraw consent for sensitive information (which erases it) and delete your account. You may also object to processing or ask us any question about it{CONTACT ? " using the email above" : ""}.</p>
          <p>If you think we mishandled your information, you can complain to the National Privacy Commission at <a href="https://privacy.gov.ph" className="font-semibold text-brand-700 hover:underline">privacy.gov.ph</a>.</p>
          <p>If you are under 18, please read this notice with a parent or guardian before you add sensitive information.</p>
        </S>
        <S h="Where scholarship data comes from">
          <p>Scholarship records are extracted from publicly accessible announcements, and each record links to its source. The programs, names and announcements belong to their providers. {DISCLAIMER}</p>
          {CONTACT && <p>If you are a provider and want a record corrected or removed, write to <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-700 hover:underline">{CONTACT}</a>.</p>}
        </S>
        <p className="mt-12"><Link href="/" className="font-semibold text-brand-700 hover:underline">Back to IskolarFinder</Link></p>
      </main>
    </div>
  );
}
