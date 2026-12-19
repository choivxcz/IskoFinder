import { A, CONTACT, CONTROLLER, LegalPage, S } from "@/components/Legal";
import { DISCLAIMER } from "@/lib/format";

export const metadata = { title: "Privacy notice" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy notice" intro="How IskoFinder handles your personal information under the Data Privacy Act of 2012 (RA 10173). Last updated December 19, 2026.">
      {CONTROLLER && CONTACT && (
        <S h="Who is responsible">
          <p>{CONTROLLER} runs IskoFinder and is responsible for your personal information. For any privacy question or request, write to our Data Protection Officer at <A href={`mailto:${CONTACT}`}>{CONTACT}</A>.</p>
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
        <p>Account emails (confirming your address, resetting your password) and any reminders you switch on are sent through an email delivery service, which receives your email address and the message.</p>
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
        <p>If you think we mishandled your information, you can complain to the National Privacy Commission at <A href="https://privacy.gov.ph">privacy.gov.ph</A>.</p>
        <p>If you are under 18, please read this notice with a parent or guardian before you add sensitive information.</p>
      </S>
      <S h="Where scholarship data comes from">
        <p>Scholarship records are extracted from publicly accessible announcements, and each record links to its source. The programs, names and announcements belong to their providers. {DISCLAIMER}</p>
        {CONTACT && <p>If you are a provider and want a record corrected or removed, write to <A href={`mailto:${CONTACT}`}>{CONTACT}</A>.</p>}
      </S>
    </LegalPage>
  );
}
