// Interface language: the one picked in the Language menu, or else the first of the browser's languages
// that has a translation, or else English. Strings are keyed by their English text.
const LANGS = ["en", "da"];
const pickLang = (prefs) => [...prefs].map((l) => l.slice(0, 2).toLowerCase()).find((l) => LANGS.includes(l)) || "en";
const LANG = pickLang([localStorage.getItem("dtu-course-map-lang") || "", ...(navigator.languages || [navigator.language || ""])]);
console.assert(pickLang(["de-DE", "da"]) === "da" && pickLang(["", "en-GB", "da"]) === "en" && pickLang(["fr"]) === "en", "pickLang");
document.documentElement.lang = LANG;

const DA = {
  // Page
  "DTU course map": "DTU-kursuskort",
  "Education": "Uddannelsestype",
  "Programme": "Uddannelse",
  "Find or add a course": "Find eller tilføj et kursus",
  "Code or name": "Kode eller navn",
  "My courses": "Mine kurser",
  "Dark theme": "Mørkt tema",
  "Language": "Sprog",
  "About": "Om",
  "Legend": "Signaturforklaring",
  "Shortcuts": "Genveje",
  "Data sources": "Datakilder",
  "Source code": "Kildekode",
  "Filters": "Filtre",
  "Runs in": "Udbydes i",
  "My status": "Min status",
  "Topic": "Emne",
  "Specialization": "Specialisering",
  "Outside prerequisites": "Forudsætninger udefra",
  "Hide filtered out": "Skjul frafiltrerede",
  "Mandatory prerequisite": "Obligatorisk forudsætning",
  "Recommended prerequisite": "Anbefalet forudsætning",
  "Hover a course to trace its prerequisites": "Hold musen over et kursus for at spore dets forudsætninger",
  "Click a course to focus on it": "Klik på et kursus for at fokusere på det",
  "<kbd>Ctrl</kbd> click to mark done": "<kbd>Ctrl</kbd>-klik for at markere som færdig",
  "<kbd>Shift</kbd> click to mark planned": "<kbd>Shift</kbd>-klik for at markere som planlagt",
  "<kbd>Ctrl</kbd><kbd>Shift</kbd> click to mark taking": "<kbd>Ctrl</kbd><kbd>Shift</kbd>-klik for at markere som i gang",
  "Hover and press <kbd>D</kbd>, <kbd>T</kbd> or <kbd>P</kbd> to mark done, taking or planned":
    "Hold musen over og tryk <kbd>D</kbd>, <kbd>T</kbd> eller <kbd>P</kbd> for at markere som færdig, i gang eller planlagt",
  "<kbd>Ctrl</kbd><kbd>M</kbd> to toggle My courses": "<kbd>Ctrl</kbd><kbd>M</kbd> for at åbne eller lukke Mine kurser",
  "<kbd>Ctrl</kbd><kbd>K</kbd> to toggle course search": "<kbd>Ctrl</kbd><kbd>K</kbd> for at gå til eller forlade kursussøgningen",
  "Courses from the": "Kurser fra",
  "scrape of kurser.dtu.dk · Curricula from": "-udtrækket af kurser.dtu.dk · Studieordninger fra",
  "Source code on": "Kildekode på",
  "Have a suggestion, or is something not working?": "Har du et forslag, eller virker noget ikke?",
  "Open an issue": "Opret et issue",
  "Course focus": "Kursusfokus",
  "Order by": "Sortér efter",
  "Semester, then study period": "Semester, derefter studieperiode",
  "Study period": "Studieperiode",
  "Status": "Status",
  "Import CSV": "Importér CSV",
  "Export CSV": "Eksportér CSV",
  "Clear all": "Ryd alt",
  "Close": "Luk",
  // Educations and groups
  "MSc (civilingeniør)": "Civilingeniør (kandidat)",
  "BSc (civilbachelor)": "Civilbachelor",
  "BEng (diplomingeniør)": "Diplomingeniør",
  "Polytechnical foundation": "Polyteknisk grundlag",
  "Sustainability": "Bæredygtighed",
  "Programme specific": "Retningsspecifikke kurser",
  "Core competences": "Kernekompetencer",
  "Programme electives": "Retningsvalgfag",
  "Free electives": "Frie valgfag",
  "Any MSc course counts as an elective. Add one with the search above":
    "Ethvert kandidatkursus tæller som valgfag. Tilføj et med søgningen ovenfor",
  "Outside the programme": "Uden for uddannelsen",
  "Builds on": "Bygger på",
  "Prerequisites from outside the programme": "Forudsætninger uden for uddannelsen",
  "Study plan": "Studieplan",
  "Projects": "Projekter",
  "Electives": "Valgfag",
  "Added by you": "Tilføjet af dig",
  "Not in this programme": "Ikke i denne uddannelse",
  // Statuses
  "Done": "Færdig",
  "Taking": "I gang",
  "Planned": "Planlagt",
  "Not marked": "Ikke markeret",
  // Map
  "course": "kursus",
  "courses": "kurser",
  "rated {n}": "bedømt {n}",
  "Unknown course": "Ukendt kursus",
  "Remove {c}": "Fjern {c}",
  "List courses from": "Vis kurser fra",
  "No department": "Intet institut",
  "Level": "Niveau",
  "All levels": "Alle niveauer",
  "Semester {n}": "{n}. semester",
  "No prerequisites": "Ingen forudsætninger",
  "{n} course before": "{n} kursus før",
  "{n} courses before": "{n} kurser før",
  "AI & ML": "AI & ML",
  "Data & statistics": "Data & statistik",
  "Software": "Software",
  "Security": "Sikkerhed",
  "Robotics & control": "Robotter & regulering",
  "Energy & climate": "Energi & klima",
  "Health & bio": "Sundhed & bio",
  "Business": "Erhverv",
  "Electronics": "Elektronik",
  "Math & optimization": "Matematik & optimering",
  "Add topic: keywords": "Nyt emne: nøgleord",
  "Add a topic, keywords separated by commas": "Tilføj et emne, nøgleord adskilt af kommaer",
  "All courses": "Alle kurser",
  "No specializations": "Ingen specialiseringer",
  // Tooltip
  "No data": "Ingen data",
  "Click again or press Esc to close": "Klik igen eller tryk Esc for at lukke",
  "Click to focus": "Klik for at fokusere",
  "Semester": "Semester",
  "Time slot": "Skemaplacering",
  "Rating": "Vurdering",
  "votes": "stemmer",
  "Learning": "Læring",
  "Workload": "Arbejdsbyrde",
  "higher is heavier": "højere er tungere",
  "Avg grade": "Gns. karakter",
  "Failed": "Dumpet",
  "Exam": "Eksamen",
  // Focus view
  "Description": "Beskrivelse",
  "Learning objectives": "Læringsmål",
  "Content": "Indhold",
  "Phone": "Telefon",
  "No responsibles listed": "Ingen kursusansvarlige angivet",
  "Loading…": "Indlæser…",
  "No details for this course": "Ingen detaljer for dette kursus",
  "Could not load course details": "Kunne ikke indlæse kursusdetaljer",
  "Course view": "Kursusvisning",
  "Map": "Kort",
  "Course details": "Kursusdetaljer",
  "Responsibles": "Kursusansvarlige",
  "Home page": "Hjemmeside",
  "(opens in a new tab)": "(åbner i en ny fane)",
  "No prerequisites or follow-up courses on this map": "Ingen forudsætninger eller opfølgende kurser på dette kort",
  "Selected": "Valgt",
  "Leads to": "Fører til",
  // My courses
  "No semester set": "Intet semester valgt",
  "No study period": "Ingen studieperiode",
  "Runs in {p}, not {s}": "Udbydes i {p}, ikke {s}",
  " and ": " og ",
  "No courses marked yet. Ctrl+click a course to mark it done, Shift+click to plan it, or press D, T or P while hovering it":
    "Ingen kurser markeret endnu. Ctrl-klik et kursus for at markere det færdigt, Shift-klik for at planlægge det, eller tryk D, T eller P mens musen er over det",
  "clear": "ryd",
  "Status of {c}": "Status for {c}",
  "Semester for {c}": "Semester for {c}",
  "Remove {c} from my courses": "Fjern {c} fra mine kurser",
  "Code": "Kode",
  "Course": "Kursus",
  "Slot": "Skema",
  "Name": "Navn",
  "Category": "Kategori",
  "my-dtu-courses.csv": "mine-dtu-kurser.csv",
  "This file has no Status and Code columns. Choose a CSV made with Export CSV.":
    "Filen har ingen Status- og Kode-kolonner. Vælg en CSV lavet med Eksportér CSV.",
  "Imported {n}.": "Importerede {n}.",
  " Skipped {n} with an unknown course code or status.": " Sprang {n} over med en ukendt kursuskode eller status.",
  "row": "række",
  "rows": "rækker",
  "Remove all {n} from My courses? This can't be undone. Export the CSV first if you want a copy.":
    "Fjern alle {n} fra Mine kurser? Det kan ikke fortrydes. Eksportér CSV'en først, hvis du vil have en kopi.",
  "Remove all {n} in {g} from My courses? This can't be undone.": "Fjern alle {n} i {g} fra Mine kurser? Det kan ikke fortrydes.",
};

// The interface text for an English string, with {name} placeholders filled from vars.
const t = (s, vars = {}) => ((LANG === "da" && DA[s]) || s).replace(/\{(\w+)\}/g, (_, k) => vars[k]);

// Words inside course data, such as study periods, time slots, exam forms and languages.
const VOCAB_DA = {
  Autumn: "Efterår", Spring: "Forår", January: "Januar", June: "Juni", July: "Juli", August: "August",
  Unspecified: "Ikke angivet", "Special schedule": "Særligt skema", "3-week": "3-ugers",
  Mon: "man", Tues: "tirs", Wed: "ons", Thurs: "tors", Fri: "fre",
  "Oral exam": "Mundtlig eksamen", "Written exam": "Skriftlig eksamen", "Report hand-in": "Rapportaflevering",
  Danish: "Dansk", English: "Engelsk",
};
const VOCAB_RE = new RegExp(`\\b(${Object.keys(VOCAB_DA).join("|")})\\b`, "g");
const vocabDa = (s) => s.replace(VOCAB_RE, (w) => VOCAB_DA[w]);
const vocab = (s) => (LANG === "da" && s ? vocabDa(s) : s);
console.assert(vocabDa("E5B (Autumn, Wed 13-17)") === "E5B (Efterår, ons 13-17)" && vocabDa("Spring + June") === "Forår + Juni", "vocab");

// Static text in index.html: elements marked data-t get their content, placeholder and aria-label translated.
if (LANG === "da") {
  document.title = t(document.title);
  for (const el of document.querySelectorAll("[data-t]")) {
    if (DA[el.innerHTML.trim()]) el.innerHTML = DA[el.innerHTML.trim()];
    for (const a of ["placeholder", "aria-label"]) if (el.hasAttribute(a)) el.setAttribute(a, t(el.getAttribute(a)));
  }
}
