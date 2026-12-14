import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata = { title: "Privacy notice" };

const S = ({ h, children }: { h: string; children: React.ReactNode }) => (
  <section className="mt-10"><h2 className="text-xl font-semibold">{h}</h2><div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-ink-2">{children}</div></section>
);

export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <Logo />
      <main id="main" className="mt-12">
        <h1 className="text-[32px] leading-tight md:text-[40px]">Privacy notice</h1>
        <p className="mt-3 text-muted">How IskolarFinder handles your personal information under the Data Privacy Act of 2012 (RA 10173).</p>
        <S h="What we collect">
          <p>Account details (name, email, password stored as a one-way hash) and the profile you choose to give: location, school, program, year level and GWA.</p>
          <p>Optional sensitive information (household income, household size, PWD, Indigenous Peoples, solo-parent or 4Ps status) is collected only after you give separate, explicit consent, is encrypted at rest, and is used only to check scholarship requirements that ask for it.</p>
        </S>
        <S h="Why we use it">
          <p>To compare your profile with scholarship requirements, rank recommendations, and send the reminders you switch on. We do not sell your data or show it to other students.</p>
          <p>When the AI assistant answers your questions it receives a minimized profile (level, program, year, province, region, GWA) and per-scholarship eligibility results. Your name, email, income figure and special categories are not sent.</p>
        </S>
        <S h="Your rights">
          <p>From Profile & settings you can download all your data, withdraw consent for sensitive information (which erases it), and delete your account, which removes your profile, matches, saved items, applications and notifications.</p>
        </S>
        <S h="Where scholarship data comes from">
          <p>Scholarship records are extracted from publicly accessible announcements. Each record links to its source. Always confirm details with the provider before applying.</p>
        </S>
        <p className="mt-12"><Link href="/" className="font-semibold text-brand-700 hover:underline">Back to IskolarFinder</Link></p>
      </main>
    </div>
  );
}
