import { A, CONTACT, CONTROLLER, LegalPage, S } from "@/components/Legal";
import { DISCLAIMER } from "@/lib/format";

export const metadata = { title: "Terms of use" };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" intro="The rules for using IskoFinder. By creating an account or using the site, you agree to them. Last updated December 19, 2026.">
      <S h="What IskoFinder is">
        <p>IskoFinder is a free tool that helps Filipino students find scholarships and compare them with their own profile.{CONTROLLER ? ` It is run by ${CONTROLLER}.` : ""}</p>
        <p>{DISCLAIMER}</p>
        <p>We do not give out scholarships, accept applications or decide who is chosen. You apply directly to the provider, under the provider&apos;s own rules.</p>
      </S>
      <S h="Check before you apply">
        <p>Much of the information is collected and summarized automatically, including with AI, and not every listing has been reviewed by a person. Deadlines, amounts and requirements can be wrong, missing or out of date.</p>
        <p>Match results and the assistant&apos;s answers are guidance based on what you entered. They are not a decision by the provider, or legal or financial advice.</p>
      </S>
      <S h="We never ask for money">
        <p>IskoFinder is free for students. We never charge a fee to view, match with or apply for a scholarship, and never ask for your bank, e-wallet or one-time PIN. If someone asks for these in our name, do not pay or reply{CONTACT ? <>, and tell us at <A href={`mailto:${CONTACT}`}>{CONTACT}</A></> : ""}.</p>
      </S>
      <S h="Your account">
        <p>Use your own name and email, give true information, and keep your password private. You can delete your account at any time from Profile &amp; settings.</p>
        <p>If you are under 18, use IskoFinder only with the permission of a parent or guardian who has read these terms with you.</p>
      </S>
      <S h="What you may not do">
        <p>Do not use the site to break the law, pretend to be someone else, or mislead students or providers. Do not try to get into other accounts or staff tools, overload the site, or copy its listings in bulk with automated tools.</p>
        <p>We may limit or close an account that breaks these rules or puts the site or other people at risk.</p>
      </S>
      <S h="Content and links">
        <p>Scholarship names, logos and announcements belong to their providers. We summarize public announcements and link to where we found them. The IskoFinder name, logo and design belong to us.</p>
        <p>Links lead to sites we do not control, and their own terms and privacy rules apply there.</p>
        {CONTACT && <p>If you are a provider or rights holder and want something corrected or removed, write to <A href={`mailto:${CONTACT}`}>{CONTACT}</A> with a link to the listing.</p>}
      </S>
      <S h="Your privacy">
        <p>Our <A href="/privacy">privacy notice</A> explains what we collect, why, and your rights under the Data Privacy Act of 2012 (RA 10173).</p>
      </S>
      <S h="No guarantees">
        <p>The site is provided as it is. We work to keep it accurate and online, but we cannot promise that it will always be available, complete or free of errors.</p>
        <p>As far as the law allows, we are not responsible for losses that come from relying on a listing without confirming it, such as a missed deadline or a rejected application, or from what providers and other sites do. Nothing in these terms removes rights or responsibilities that the law does not allow us to limit.</p>
      </S>
      <S h="Changes and governing law">
        <p>We may update these terms as the site changes, and will change the date at the top when we do. If you do not agree with an update, you can stop using the site and delete your account.</p>
        <p>The laws of the Republic of the Philippines apply to these terms.</p>
      </S>
      {CONTACT && <S h="Contact"><p>Questions about these terms: <A href={`mailto:${CONTACT}`}>{CONTACT}</A>.</p></S>}
    </LegalPage>
  );
}
