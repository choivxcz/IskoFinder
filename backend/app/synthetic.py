"""SYNTHETIC scholarship announcements: fictional providers, real Philippine places.
Used by the test-suite and by `python -m app.seed --demo`. Records created from these are flagged is_demo and
shown with a "Demo data" badge; they must never be presented as real opportunities."""
from datetime import date, timedelta


def _d(x: date) -> str:
    return f"{x:%B} {x.day}, {x.year}"


def announcements(today: date | None = None) -> list[dict]:
    t = today or date.today()
    D = lambda n: _d(t + timedelta(days=n))  # noqa: E731
    return [
        {"key": "complete", "url": "https://lakeshore-foundation.example.org/scholarships/academic-excellence",
         "title": "Lakeshore Academic Excellence Scholarship now accepting applications",
         "text": f"""The Lakeshore Academic Excellence Scholarship, offered by the Lakeshore Education Foundation, supports
outstanding students from Laguna pursuing degrees in computing and engineering.

Qualifications:
- Must be a Filipino citizen and a bona fide resident of Laguna.
- Incoming first year college students enrolling in BS Computer Science, BS Information Technology or BS Civil Engineering.
- Must have a general weighted average of 1.75 or better.
- Combined monthly household income must not exceed PHP 25,000.

Benefits: Free tuition and other school fees, a monthly stipend of P5,000, and a book allowance of P3,000 per semester.
50 slots are available for A.Y. 2027-2028. No application fee.

Applications are accepted from {D(-10)} to {D(40)}.

Documentary Requirements:
1. Accomplished application form
2. Certified true copy of grades
3. Certificate of residency from the barangay
4. Income tax return of parents or certificate of indigency
5. Two 2x2 ID photos

How to apply: Interested applicants may apply online at https://lakeshore-foundation.example.org/apply and upload the documents."""},

        {"key": "duplicate", "url": "https://news.example.ph/2026/laguna-academic-excellence-scholarship",
         "title": "Lakeshore Academic Excellence Scholarship opens for Laguna students",
         "text": f"""LAGUNA - The Lakeshore Academic Excellence Scholarship offered by the Lakeshore Education Foundation is now
accepting applications from residents of Laguna. Students must have a general weighted average of 1.75 or better.
Applications are accepted from {D(-10)} to {D(40)}. Details at https://lakeshore-foundation.example.org/apply ."""},

        {"key": "no_deadline", "url": "https://bayanihan-educ.example.org/news/educational-assistance",
         "title": "Bayanihan Educational Assistance Program",
         "text": """The Bayanihan Educational Assistance Program, sponsored by the Bayanihan Learning Fund, is now accepting
applications from college students nationwide. Grantees receive a monthly allowance of P2,500 for transportation and
meals. Applicants must be Filipino citizens enrolled in any undergraduate program.

Requirements:
- Certificate of enrollment
- Copy of latest grades
- Valid school ID

Interested applicants may submit the requirements through the online form at https://bayanihan-educ.example.org/form ."""},

        {"key": "conflict", "url": "https://visayas-grants.example.org/cebu-scholars",
         "title": "Cebu Young Scholars Grant",
         "text": f"""The Cebu Young Scholars Grant, offered by the Visayas Bright Futures Foundation, is open to college students
who are residents of Cebu. The application deadline is {D(20)}.
Applicants must have a general weighted average of 2.00 or better.
Benefits include full tuition subsidy.
Please submit the following on or before {D(35)} at the foundation office.
Requirements:
- Application form
- Transcript of records"""},

        {"key": "closed", "url": "https://mindanao-stem.example.org/grant",
         "title": "Northern Mindanao STEM Futures Grant",
         "text": f"""The Northern Mindanao STEM Futures Grant, administered by the Mindanao Innovation Trust, supports students
taking STEM courses who are residents of Bukidnon, Misamis Oriental or Camiguin.
The deadline for submission of applications was {D(-30)}.
Grantees receive a monthly stipend of P4,000."""},

        {"key": "facebook", "url": "https://www.facebook.com/bulacan.scholars.example/posts/1",
         "title": None,
         "text": f"""📢 ATTENTION STUDENTS! 📢
The Bulacan Iskolar ng Bayan Program, sponsored by the Malolos Heritage Foundation, is NOW OPEN for new applicants! 🎓

✅ Open to bona fide residents of Bulacan
✅ College students (1st to 4th year)
✅ GWA of 2.25 or better

Benefits: P10,000 per semester tuition assistance 💰

Requirements:
1. Photocopy of school ID
2. Certificate of grades
3. Barangay certificate of residency

Deadline of submission: {D(5)} ⏰
Apply here 👉 https://bulacan-scholars.example.org/apply
#Iskolar #Scholarship #Bulacan"""},

        {"key": "municipal", "url": "https://stacruz-educ.example.org/municipal-scholarship",
         "title": "Santa Cruz Municipal Scholarship Program",
         "text": f"""The Santa Cruz Municipal Scholarship Program, funded by the Santa Cruz Civic Trust, is open to students who are
residents of the municipality of Santa Cruz, Laguna.
Qualified applicants are college students with a general weighted average of 2.50 or better.
Grantees receive a monthly allowance of P1,500.
Applications open on {D(25)} and the deadline is {D(60)}."""},

        {"key": "course", "url": "https://agri-youth.example.org/scholarship",
         "title": "AgriYouth Scholarship Program",
         "text": f"""The AgriYouth Scholarship Program, offered by the Harvest Hope Foundation, is accepting applications nationwide.
The program is open to college students taking BS Agriculture, BS Agricultural Engineering or BS Fisheries.
Benefits: full tuition and a monthly stipend of P3,000.
Deadline: {D(30)}.
Requirements:
- Certificate of enrollment
- Copy of grades"""},

        {"key": "gwa", "url": "https://capital-merit.example.org/scholarship",
         "title": "Capital Region Merit Scholarship",
         "text": f"""The Capital Region Merit Scholarship, offered by the Pasig River Learning Foundation, is open to residents of Quezon City,
Manila and Makati enrolled in college.
Applicants must have a general weighted average of 1.50 or better and must be at most 25 years old.
Benefits: free tuition and a monthly allowance of P6,000.
Applications are accepted from {D(-5)} to {D(12)}."""},

        {"key": "special", "url": "https://kabataan-grant.example.org/4ps",
         "title": "Kabataang Pag-asa Grant",
         "text": f"""The Kabataang Pag-asa Grant, sponsored by the Pag-asa Community Fund, is open to senior high school and college students
nationwide. Applicants must be members of a 4Ps beneficiary household.
The combined annual family income must not exceed P120,000.
Grantees receive a book allowance of P2,000 and transportation allowance of P1,000 per month.
Deadline: {D(45)}.
Requirements:
- 4Ps ID or certification from DSWD
- Certificate of enrollment"""},

        {"key": "upcoming", "url": "https://science-futures.example.org/national",
         "title": "National Science Futures Scholarship",
         "text": f"""The National Science Futures Scholarship, offered by the Archipelago Science Foundation, will accept applications
from graduating senior high school students in the STEM strand who will enroll in priority science and technology courses.
Applications open on {D(50)} and the deadline is {D(110)}.
Benefits include full tuition, a monthly stipend of P8,000 and a book allowance of P10,000 per year.
Applicants must be Filipino citizens."""},

        {"key": "renewal", "url": "https://bayanihan-educ.example.org/news/renewal",
         "title": "Bayanihan Scholars Renewal Period",
         "text": f"""Reminder to existing scholars of the Bayanihan Learning Fund: the renewal of scholarship grants is open until {D(15)}.
Current scholars must submit their grades and certificate of enrollment. Scholarship application requirements apply."""},

        {"key": "not_scholarship", "url": "https://news.example.ph/2026/awarding",
         "title": "Congratulations to our new scholars!",
         "text": """Congratulations to the 120 new scholars of the Lakeshore Education Foundation who attended the awarding ceremony
last Saturday. The list of grantees is posted at the foundation office."""},
    ]
