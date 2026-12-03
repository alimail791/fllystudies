// Starter course list, researched Dec 2026 from university pages and course databases.
// Tuition = first-year international tuition converted to INR at the app's rates
// (GBP 112, CAD 62, EUR 98, AUD 57, USD 86). Living = the visa minimum for the country
// (real costs are often higher). min_percent is a typical entry level, not an official cut-off.
// Admin should re-check fees each intake (Admin → Courses → Edit).

const R = { GBP: 112, CAD: 62, EUR: 98, AUD: 57, USD: 86 };
const LIVING = { 'United Kingdom': 1203 * 12 * R.GBP, Canada: 23448 * R.CAD, Germany: 11904 * R.EUR, Australia: 29710 * R.AUD, Ireland: 10000 * R.EUR, USA: 16000 * R.USD };
const inr = (amt, cur) => Math.round(amt * R[cur]);

// [university, course, country, level, field, tuition, currency, months, min%, ielts, intakes, post-study work, scholarship, url]
const LIST = [
  ['University of Leeds', 'MSc Advanced Computer Science (Data Analytics)', 'United Kingdom', 'PG', 'Computer Science & Data', 34250, 'GBP', 12, 60, 6.5, 'Sept', '2 years (Graduate route)', '', 'https://courses.leeds.ac.uk/202627/g314/advanced-computer-science-data-analytics-msc'],
  ['University of Glasgow', 'MSc Data Analytics', 'United Kingdom', 'PG', 'Computer Science & Data', 34470, 'GBP', 12, 60, 6.5, 'Sept', '2 years (Graduate route)', 'World Changers Glasgow Scholarship for Indian applicants (fee discount)', 'https://www.gla.ac.uk/postgraduate/taught/dataanalytics/'],
  ['University of Edinburgh', 'MSc Business Analytics', 'United Kingdom', 'PG', 'Business & Management', 34800, 'GBP', 12, 60, 7.0, 'Sept', '2 years (Graduate route)', '', 'https://www.business-school.ed.ac.uk/msc/business-analytics/fees-living-expenses'],
  ['University of Birmingham', 'MSc International Business', 'United Kingdom', 'PG', 'Business & Management', 33660, 'GBP', 12, 60, 6.5, 'Sept, Jan', '2 years (Graduate route)', '', 'https://www.birmingham.ac.uk/postgraduate/courses/taught/business/international-business'],
  ['University of Leicester', 'MSc Data Science', 'United Kingdom', 'PG', 'Computer Science & Data', 24250, 'GBP', 12, 55, 6.5, 'Sept', '2 years (Graduate route)', '', 'https://le.ac.uk/courses/data-science-msc'],
  ['Coventry University', 'MSc Computer Science', 'United Kingdom', 'PG', 'Computer Science & Data', 19500, 'GBP', 12, 50, 6.5, 'Sept, Nov, Jan, Mar, May, Jul', '2 years (Graduate route)', 'International scholarships available', 'https://www.coventry.ac.uk/course-structure/pg/ees/computer-science-msc/'],
  ['Leeds Trinity University', 'MSc Computer Science', 'United Kingdom', 'PG', 'Computer Science & Data', 15000, 'GBP', 12, 50, 6.5, 'Sept, Jan', '2 years (Graduate route)', '', 'https://leedstrinity.ac.uk/international/international-fees-and-funding/tuition-fees'],
  ['Leeds Trinity University', 'MSc Business Analytics', 'United Kingdom', 'PG', 'Business & Management', 15000, 'GBP', 12, 50, 6.5, 'Sept, Jan', '2 years (Graduate route)', '', 'https://leedstrinity.ac.uk/international/international-fees-and-funding/tuition-fees'],
  ['Humber Polytechnic', 'Graduate Certificate: AI with Machine Learning', 'Canada', 'Diploma', 'Computer Science & Data', 19561, 'CAD', 12, 60, 6.5, 'Sept, Jan, May', 'Check PGWP eligibility for this program', 'Entrance scholarships', 'https://humber.ca'],
  ['Humber Polytechnic', 'Graduate Certificate: Project Management (IT)', 'Canada', 'Diploma', 'Business & Management', 19028, 'CAD', 12, 60, 6.5, 'Sept, Jan', 'Check PGWP eligibility for this program', 'Entrance scholarships', 'https://humber.ca'],
  ['University of Windsor', 'MEng Mechanical Engineering (optional co-op)', 'Canada', 'PG', 'Engineering', 28800, 'CAD', 16, 65, 6.5, 'Sept, Jan, May', 'Up to 3 years (PGWP)', 'Merit entrance scholarships', 'https://www.uwindsor.ca'],
  ['University of Windsor', 'Master of Applied Computing', 'Canada', 'PG', 'Computer Science & Data', 28500, 'CAD', 16, 65, 6.5, 'Sept, Jan, May', 'Up to 3 years (PGWP)', 'Merit entrance scholarships', 'https://www.uwindsor.ca'],
  ['RWTH Aachen University', 'MSc Data Science (tuition-free, semester fee only)', 'Germany', 'PG', 'Computer Science & Data', 800, 'EUR', 24, 75, 7.0, 'Oct', '18 months job-search permit', 'DAAD (external)', 'https://www.rwth-aachen.de'],
  ['RWTH Aachen University', 'MSc Robotic Systems Engineering', 'Germany', 'PG', 'Engineering', 12000, 'EUR', 24, 70, 6.5, 'Oct', '18 months job-search permit', '10% early-bird discount (apply by 15 Jan)', 'https://www.academy.rwth-aachen.de/en/programs/masters-degree-programs/your-way-to-us'],
  ['Monash University', 'Master of Information Technology', 'Australia', 'PG', 'Computer Science & Data', 55500, 'AUD', 24, 60, 6.5, 'Feb, Jul', '2 years (Temporary Graduate)', 'Monash International Merit Scholarship', 'https://www.monash.edu/study/courses/find-a-course/information-technology-c6001'],
  ['Deakin University', 'Master of Business Analytics', 'Australia', 'PG', 'Business & Management', 44200, 'AUD', 24, 60, 6.5, 'Mar, Jul, Nov', '2 years (Temporary Graduate)', 'Deakin International Merit Scholarship (South Asia)', 'https://www.deakin.edu.au/course/master-business-analytics-international'],
  ['Deakin University', 'Master of Cyber Security', 'Australia', 'PG', 'Computer Science & Data', 34400, 'AUD', 24, 60, 6.5, 'Mar, Jul, Nov', '2 years (Temporary Graduate)', 'Deakin International Merit Scholarship (South Asia)', 'https://www.deakin.edu.au'],
  ['University College Dublin', 'MSc Data & Computational Science', 'Ireland', 'PG', 'Computer Science & Data', 26660, 'EUR', 12, 60, 6.5, 'Sept', '2 years (Stamp 1G)', 'Fee waivers available', 'https://www.ucd.ie'],
  ['TU Dublin', 'MSc Computer Science (Data Science)', 'Ireland', 'PG', 'Computer Science & Data', 21750, 'EUR', 12, 60, 6.5, 'Sept', '2 years (Stamp 1G)', '', 'https://www.tudublin.ie/study/postgraduate/courses/computing-data-science/'],
  ['Dublin City University', 'MSc International Accounting and Business', 'Ireland', 'PG', 'Business & Management', 23500, 'EUR', 12, 60, 6.5, 'Sept', '2 years (Stamp 1G)', '', 'https://www.dcu.ie/fees/postgraduate-fees-2024-25-fees-are-subject-annual-increase'],
  ['University at Buffalo (SUNY)', 'MS Computer Science and Engineering', 'USA', 'PG', 'Computer Science & Data', 29100, 'USD', 24, 65, 6.5, 'Fall, Spring', 'OPT 1 year (+2 years STEM)', 'Assistantships (department)', 'https://www.buffalo.edu/internationaladmissions/costs.html'],
];

const STARTER = LIST.map((c) => ({
  university: c[0], course: c[1], country: c[2], level: c[3], field: c[4],
  tuition_inr: inr(c[5], c[6]), living_inr: Math.round(LIVING[c[2]]), duration_months: c[7], min_percent: c[8], ielts: c[9],
  intakes: c[10], deadline: 'Check course page', post_study_work: c[11], scholarship: c[12], url: c[13],
}));

// ---- Batch 2 (Dec 2026): official 2026-27 international fee tables ----
const LBORO = 'https://lboro.ac.uk/study/postgraduate/fees-funding/tuition-fees/international-fees-2026-27/';
const GLA = 'https://www.gla.ac.uk/postgraduate/feesandfunding/feetable/2026-27/';
const TUD = 'https://www.tudublin.ie/study/postgraduate/';
const DCU = 'https://www.dcu.ie/fees/postgraduate-fees-2024-25-fees-are-subject-annual-increase';
const F = { C: 'Computer Science & Data', B: 'Business & Management', E: 'Engineering', H: 'Health & Medicine' };
// [university, course, country, field-code, fee, currency, months, url]
const B2 = [
  ...[['Advanced Computer Science', 'C', 30900], ['Artificial Intelligence', 'C', 30900], ['Artificial Intelligence and Data Analytics', 'C', 30900], ['Computer Science', 'C', 30900], ['Cyber Security and Data Analytics', 'C', 30900], ['Data Science', 'C', 30900], ['Business Analytics', 'B', 26300], ['Accounting and Finance', 'B', 26300], ['Finance', 'B', 30400], ['Finance and Management', 'B', 30400], ['International Business', 'B', 26300], ['International Business Management', 'B', 30900], ['Management', 'B', 26300], ['Marketing', 'B', 26300], ['Digital Marketing', 'B', 26300], ['Project Management', 'B', 26300], ['Supply Chain Management', 'B', 30400], ['Engineering Management', 'E', 30900], ['Civil Engineering', 'E', 26300], ['Construction Project Management', 'E', 26300], ['Electrical and Electronic Engineering', 'E', 30900], ['Automotive Engineering', 'E', 31900], ['Advanced Chemical Engineering', 'E', 30900], ['Biomedical Engineering', 'E', 30900], ['Renewable Energy Systems Technology', 'E', 30900], ['Systems Engineering', 'E', 30900], ['Public Health', 'H', 25000], ['Pharmaceutical Science and Medicinal Chemistry', 'H', 30900]]
    .map(([c, f, fee]) => ['Loughborough University', 'MSc ' + c, 'United Kingdom', f, fee, 'GBP', 12, LBORO]),
  ...[['Computing Science', 'C', 34470], ['Cybersecurity', 'C', 34470], ['Data Science & Artificial Intelligence', 'C', 34470], ['Software Development (Conversion)', 'C', 34470], ['Human Computer Interaction', 'C', 34470], ['Statistics', 'C', 34470], ['Business Analytics', 'B', 34470], ['Financial Technology', 'B', 37350], ['International Business', 'B', 34470], ['Finance & Management', 'B', 34470], ['Management', 'B', 36720], ['International Strategic Marketing', 'B', 34470], ['Investment Banking & Finance', 'B', 36720], ['Aerospace Engineering', 'E', 34470], ['Civil Engineering', 'E', 34470], ['Mechanical Engineering', 'E', 34470], ['Electronics & Electrical Engineering', 'E', 34470], ['Robotics & AI', 'E', 34470], ['Structural Engineering', 'E', 34470], ['Sustainable Energy', 'E', 34470], ['Biomedical Engineering', 'E', 34470], ['Global Health Policy & Society', 'H', 26460]]
    .map(([c, f, fee]) => ['University of Glasgow', 'MSc ' + c, 'United Kingdom', f, fee, 'GBP', 12, GLA]),
  ['University of Glasgow', 'MSc Data Analytics for Economics & Finance', 'United Kingdom', 'B', 33210, 'GBP', 12, GLA],
  ['University of Glasgow', 'MSc Financial Engineering', 'United Kingdom', 'B', 36720, 'GBP', 12, GLA],
  ['Leeds Trinity University', 'MSc Financial Technology', 'United Kingdom', 'B', 15000, 'GBP', 12, 'https://leedstrinity.ac.uk/international/international-fees-and-funding/tuition-fees'],
  ['Leeds Trinity University', 'MA International Business', 'United Kingdom', 'B', 15000, 'GBP', 12, 'https://leedstrinity.ac.uk/international/international-fees-and-funding/tuition-fees'],
  ['Leeds Trinity University', 'MSc Data Science and Artificial Intelligence with Professional Placement', 'United Kingdom', 'C', 18000, 'GBP', 24, 'https://leedstrinity.ac.uk/international/international-fees-and-funding/tuition-fees'],
  ['Deakin University', 'Master of Data Analytics', 'Australia', 'C', 43000, 'AUD', 24, 'https://www.deakin.edu.au'],
  ...[['MSc in Data Analytics', 'C', 21750], ['MSc Cybersecurity Management', 'C', 21750], ['MSc in Computing in Applied Cyber Security', 'C', 14500], ['MSc in Sustainable Cloud Computing', 'C', 14500], ['MSc in Development Operations', 'C', 14500], ['MSc in Human Centered AI', 'C', 14500], ['MSc in Marketing', 'B', 13500], ['MSc in Finance', 'B', 13500], ['MSc Accounting', 'B', 13500], ['MSc in Strategic Management', 'B', 13500], ['MSc in Logistics and Supply Chain Management', 'B', 14500], ['MSc in Management', 'B', 15000], ['MSc Electronic & Communications Engineering', 'E', 14500], ['MSc Civil Engineering (Sustainable Infrastructure)', 'E', 14500], ['MSc in Energy Management', 'E', 14500]]
    .map(([c, f, fee]) => ['TU Dublin', c, 'Ireland', f, fee, 'EUR', 12, TUD]),
  ...[['MSc in Computing', 'C', 25000], ['MSc in Electronic & Computer Technology', 'E', 25000], ['MSc in Business Analytics', 'B', 23500], ['MSc in Digital Marketing', 'B', 23500], ['MSc in Finance', 'B', 23500], ['MSc in Accounting', 'B', 23500], ['MSc in Human Resource Management', 'B', 23500], ['MSc in Management (Strategy)', 'B', 23500], ['MSc in Management (Operations and Supply Chain)', 'B', 23500], ['MSc in Financial Mathematics', 'C', 18500]]
    .map(([c, f, fee]) => ['Dublin City University', c, 'Ireland', f, fee, 'EUR', 12, DCU]),
];
const STARTER_V2 = B2.map((c) => ({
  university: c[0], course: c[1], country: c[2], level: 'PG', field: F[c[3]],
  tuition_inr: inr(c[4], c[5]), living_inr: Math.round(LIVING[c[2]]), duration_months: c[6], min_percent: c[0] === 'University of Glasgow' ? 60 : c[0] === 'Leeds Trinity University' ? 50 : 55, ielts: 6.5,
  intakes: c[2] === 'Australia' ? 'Mar, Jul, Nov' : 'Sept', deadline: 'Check course page',
  post_study_work: c[2] === 'Ireland' ? '2 years (Stamp 1G)' : c[2] === 'Australia' ? '2 years (Temporary Graduate)' : '2 years (Graduate route)', scholarship: '', url: c[7],
}));

module.exports = { STARTER, STARTER_V2 };
