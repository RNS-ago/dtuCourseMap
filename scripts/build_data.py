"""Build web/data.js for the course map.

Sources:
- Course facts, ratings and grades: course_df.csv from
  github.com/JonatanRasmussen/dtu-course-browser (scraped from kurser.dtu.dk).
- Programme curricula: MSc programme specifications on student.dtu.dk.
- Course responsibles' contacts: each course's public info page on kurser.dtu.dk.
- Danish course texts: each course's Danish page on kurser.dtu.dk.

Each run refetches every page into .cache/; --cached reuses it instead. Standard library only.
"""

import argparse
import csv
import html
import io
import json
import re
import shutil
import threading
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.cookiejar import CookieJar
from pathlib import Path

ROOT = Path(__file__).parent
CACHE = ROOT / ".cache"
COURSES_URL = "https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/main/website/static/csv_files/course_df.csv"
STUDENT = "https://student.dtu.dk"
MSC_INDEX = STUDENT + "/en/programme-specifications/master-of-science-in-engineering"
# Bachelor study plans are only published in Danish, except General Engineering, which is taught in English.
BACHELOR_INDEXES = [
    ("BSc", STUDENT + "/studieordninger/Bachelor", r"/studieordninger/Bachelor/[\w-]+"),
    ("BSc", STUDENT + "/en/programme-specifications/Bachelor-of-science-in-engineering-1",
     r"/en/programme-specifications/Bachelor-of-science-in-engineering/[\w-]+"),
    ("BEng", STUDENT + "/studieordninger/diplomingenioer", r"/studieordninger/diplomingenioer/[\w-]+"),
]
CODE = r"[0-9A-Z]{5}"
INFO_URL = "https://kurser.dtu.dk/course/{}/info?lang=en-GB"
DA_URL = "https://kurser.dtu.dk/course/{}?lang=da-DK"
INFO_WORKERS = 8  # kurser.dtu.dk is a shared service, keep this modest
_local = threading.local()


def kurser():
    """One cookie session per thread: kurser.dtu.dk serializes requests that share a session cookie."""
    if not hasattr(_local, "opener"):
        _local.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    return _local.opener


def fetch(url, name):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            path.write_bytes(r.read())
    return path.read_bytes().decode("utf-8", errors="replace")


def fetch_kurser(url, name):
    """A kurser.dtu.dk page, or "" if it can't be had. The first visit only gets a reload stub that sets a cookie."""
    path = CACHE / name
    if not path.exists():
        try:
            for _ in range(2):
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with kurser().open(req, timeout=30) as r:
                    page = r.read()
                if b"loginFrame" not in page:
                    path.write_bytes(page)
                    break
        except (urllib.error.URLError, TimeoutError):
            pass  # not cached, so the next build retries
    return path.read_bytes().decode("utf-8", errors="replace") if path.exists() else ""


def fetch_info(code):
    return fetch_kurser(INFO_URL.format(code), f"info_{code}.html")


def fetch_da(code):
    return fetch_kurser(DA_URL.format(code), f"da_{code}.html")


def text(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def num(value):
    try:
        return float(value)
    except ValueError:
        return None


def codes(value):
    # Course numbers start with two digits (01005, 23F11, 41B2A) or two letters and three digits (KU011);
    # not plain [0-9A-Z]{5}, which also matches tool names like BLAST or HAWC2 in the prerequisite text.
    return sorted(set(re.findall(r"\b(\d{2}[0-9A-Z]{3}|[A-Z]{2}\d{3})\b", value or "")))


# The CSV's department labels are shortened, and some are out of date; these follow the current departments.
DEPT_NAMES = {
    "Mechanical Engineering": "Civil and Mechanical Engineering",
    "Photonics Engineering": "Electrical and Photonics Engineering",
}


def load_courses():
    csv.field_size_limit(10**9)
    rows = csv.DictReader(io.StringIO(fetch(COURSES_URL, "course_df.csv")))
    courses = {}
    for r in rows:
        code = r["COURSE"]
        mandatory = codes(r["MANDATORY_PREREQUISITES"])
        recommended = [c for c in codes(r["RECOMMENDED_PREREQUISITES"]) if c not in mandatory]
        courses[code] = {
            "name": r["NAME"],
            "ects": num(r["ECTS_POINTS"]),
            "level": r["COURSE_TYPE"],
            "period": r["SEMESTER_PERIOD"],
            "slots": [s for s in r["TIME_OF_WEEK"].split("<br />") if s],
            "language": r["LANGUAGE"],
            "exam": r["EXAM_TYPE"],
            "institute": DEPT_NAMES.get(r["INSTITUTE"], r["INSTITUTE"]),
            "rating": num(r["RATING_AVERAGE_SCORE"]),
            "votes": int(num(r["RATING_VOTES"]) or 0),
            "learning": num(r["LEARNING_AVERAGE_SCORE"]),
            "workload": num(r["WORKLOAD_AVERAGE_SCORE"]),
            "grade": num(r["AVERAGE_GRADE"]),
            "failed": num(r["PERCENT_FAILED"]),
            "pre": mandatory,
            "rec": [c for c in recommended if c != code],
        }
        if r["HOME_PAGE"].startswith(("https://", "http://")):
            courses[code]["home"] = r["HOME_PAGE"]
        name_da = prose(r["DANISH_NAME"])
        if name_da and name_da != r["NAME"]:
            courses[code]["nameDa"] = name_da
    return courses


def prose(value):
    """Scraped HTML field to plain text with line breaks; "" for the scrape's empty markers."""
    if value in ("None", "NO_DATA", "No data"):
        return ""
    value = re.sub(r"<br\s*/?>|</li>|</p>", "\n", value, flags=re.I)
    value = html.unescape(re.sub(r"<[^>]+>", "", value)).replace("\u200b", "")
    return "\n".join(re.sub(r"\s+", " ", line).strip() for line in value.split("\n") if line.strip())


def parse_staff(page):
    """Course responsibles from an info page: name, title and office lines, phone, email, photo."""
    staff = []
    for block in page.split('<div class="row" style="margin:20px">')[1:]:
        name = re.search(r"<b>(.*?)</b>", block, re.S)
        if not name:
            continue
        paras = re.findall(r"<p>(.*?)</p>", block, re.S)
        phone = re.search(r"Phone:\s*([\d +]+?)\s*<", block)
        email = re.search(r"Email:\s*([\w.+-]+@[\w.-]+\.\w+)", block)
        photo = re.search(r'<img src="(https://[^"]+)"', block)
        person = {
            "name": text(name.group(1)),
            "lines": [text(p) for p in paras if not re.search(r"Phone:|Email:", p) and text(p)],
            "phone": phone.group(1).strip() if phone else "",
            "email": email.group(1) if email else "",
            "photo": html.unescape(photo.group(1)) if photo else "",
        }
        staff.append({k: v for k, v in person.items() if v})
    return staff


def load_details():
    """Long texts for the focus view, kept out of data.js so the map loads fast."""
    rows = list(csv.DictReader(io.StringIO(fetch(COURSES_URL, "course_df.csv"))))
    CACHE.mkdir(exist_ok=True)
    with ThreadPoolExecutor(INFO_WORKERS) as pool:
        pages = dict(zip((r["COURSE"] for r in rows), pool.map(fetch_info, (r["COURSE"] for r in rows))))
    details, missing = {}, 0
    for r in rows:
        staff = parse_staff(pages[r["COURSE"]])
        if not staff:  # page unavailable: fall back to the names in the CSV
            missing += 1
            names = [r["MAIN_RESPONSIBLE_NAME"]] + [r[f"CO_RESPONSIBLE_{i}_NAME"] for i in range(1, 5)]
            staff = [{"name": n} for n in names if prose(n)]
        d = {
            "staff": staff,
            "about": prose(r["COURSE_DESCRIPTION"]),
            "goals": prose(r["LEARNING_OBJECTIVES"]),
            "content": prose(r["COURSE_CONTENT"]),
        }
        details[r["COURSE"]] = {k: v for k, v in d.items() if v}
    if missing:
        print(f"No responsibles on kurser.dtu.dk for {missing} courses; using names from the CSV")
    return details


# Headings of the texts on a Danish course page, as keys of details.js.
DA_PARTS = {"Overordnede kursusmål": "about", "Læringsmål": "goals", "Kursusindhold": "content"}


def parse_texts(page):
    """Description, learning objectives and content from a Danish course page; each runs to the next heading."""
    out = {}
    for heading, key in DA_PARTS.items():
        m = re.search(rf'<div class="bar">{heading}</div>(.*?)<div class="bar">', page, re.S)
        # The page hard-wraps its lines; list items become "- " lines, as in the English texts.
        body = prose(re.sub(r"<li\b[^>]*>", "<br />- ", re.sub(r"\s+", " ", m.group(1)))) if m else ""
        if body:
            out[key] = body
    return out


def load_danish(details):
    """Danish texts for details.da.js, where they differ from the English ones; the page shows English when it has no Danish."""
    CACHE.mkdir(exist_ok=True)
    with ThreadPoolExecutor(INFO_WORKERS) as pool:
        pages = dict(zip(details, pool.map(fetch_da, details)))
    out = {}
    for code, page in pages.items():
        d = {k: v for k, v in parse_texts(page).items() if v != details[code].get(k)}
        if d:
            out[code] = d
    print(f"Danish texts for {len(out)} of {len(details)} courses")
    return out


def sub_kind(line):
    """Group named by a label line inside the programme-specific block, or None for notes."""
    low = line.lower()
    if re.match(r"(please )?note|remark|this consists", low):
        return None
    if re.search(r"remaining|rest of|must add up|choose courses among|advanced programme", low):
        return "specific"
    if re.search(r"innovation|\binno\b", low):
        return "innovation"
    if re.search(r"\bcore\b|competence|competance", low):
        return "core"
    if re.search(r"choose|kalundborg", low):
        return "specific"
    return None


RANK = ["foundation", "core", "innovation", "plan", "specific", "project", "elective"]


def parse_programme(page):
    start = page.find('<h2 id="Curriculum"')
    if start < 0:
        return None
    end = page.find("<h2", start + 5)
    section = page[start:end if end > 0 else None]
    groups, block, sub, rule = {}, "", None, ""
    token = re.compile(r"<table\b.*?</table>|<strong>.*?</strong>|<p\b[^>]*>.*?</p>|<h3\b.*?</h3>", re.S)
    for m in token.finditer(section):
        frag = m.group(0)
        if not frag.startswith("<table"):
            t = text(frag)
            if re.match(r"(polytechni\w* foundation|programme.specific|program specific|other programme|elective)", t.lower()) and len(t) < 80:
                block, sub, rule = t, None, t
            elif t and sub is None and sub_kind(t):  # first label after a table wins over notes below it
                sub, rule = sub_kind(t), t
            continue
        low = block.lower()
        kind = "foundation" if "foundation" in low else "elective" if "elective" in low else sub or "specific"
        sub, label, rule = None, rule, block  # an unlabelled table after this one is plain programme-specific
        for row in re.findall(r"<tr\b.*?</tr>", frag, re.S):
            m2 = re.search(rf"kurser\.dtu\.dk/course/[^/\"]+/({CODE})", row)
            if not m2:
                continue
            code = m2.group(1)
            cells = [text(c) for c in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S)]
            old = groups.get(code)
            if old and RANK.index(old["kind"]) <= RANK.index(kind):
                continue
            groups[code] = {
                "kind": kind,
                "rule": label[:220],
                # Fallback facts for courses missing from the course CSV.
                "name": cells[1] if len(cells) > 1 else "",
                "ects": num(cells[2]) if len(cells) > 2 else None,
                "slot": cells[4] if len(cells) > 4 else "",
            }
    return groups or None


SPEC_LINK = r'href="((?:https?://(?:www\.)?dtu\.dk)?/[^"#?]*/specialization/[^"#?]+)"'


def spec_path(href):
    return re.sub(r"^https?://(www\.)?dtu\.dk", "", href).rstrip("/")


def spec_page(path):
    """A specialization page, or "" if it can't be fetched."""
    url = "https://www.dtu.dk" + path
    try:
        return fetch(url, f"spec_{'_'.join(path.split('/')[-3::2])}.html")  # spec_programme_specialization
    except (urllib.error.URLError, TimeoutError):
        print("Could not fetch", url)
        return ""


def parse_specs(page):
    """Specializations: name, link and suggested courses from each specialization page on dtu.dk.

    A programme page can still link to the old, dead URL of a renamed specialization. Then the side
    menus of its other specialization pages are followed, as they have the current URL. They aren't
    followed otherwise, because they also list pages that aren't specializations, like General electives.
    """
    start = page.find('<h2 id="Specializations"')
    if start < 0:
        return []
    section = page[start:page.find("<h2", start + 5)]
    pages = {p: spec_page(p) for p in dict.fromkeys(map(spec_path, re.findall(SPEC_LINK, section)))}
    if not all(pages.values()):
        menus = [q for p, spec in pages.items() for q in map(spec_path, re.findall(SPEC_LINK, spec))
                 if q.startswith(p.rsplit("/", 1)[0] + "/")]  # same programme only
        pages.update({q: spec_page(q) for q in dict.fromkeys(menus) if q not in pages})
    specs = []
    for path, spec in pages.items():
        found = list(dict.fromkeys(re.findall(rf"kurser\.dtu\.dk/course/[^/\"]+/({CODE})", spec)))
        if found:
            title = re.search(r"<h1[^>]*>(.*?)</h1>", spec, re.S)
            name = re.sub(r"\s*-\s*Speciali[sz]ation$", "", text(title.group(1))) if title else path.rsplit("/", 1)[1]
            specs.append({"name": name, "url": "https://www.dtu.dk" + path, "courses": found})
    return specs


# Bachelor groups by the label above each table, in Danish and English. A label starts with its keyword,
# so a note like "the project is taken in the 4th semester" doesn't start a new group.
PLAN_KINDS = [
    (r"(det |de )?polyte(k|ch)ni\w* (grundlag|grundfag|foundation)", "foundation"),
    (r"retningsspecifik|programme specific", "specific"),
    (r"\bprojekt|\bproject", "project"),
    (r"\d\.\s*semester", "plan"),
    (r"valgfri|tilvalg|elective|kandidatkurser|msc-courses", "elective"),
]


PLAN_TOKEN = re.compile(r"<table\b.*?</table>|<strong>.*?</strong>|<p\b[^>]*>.*?</p>|<h[234]\b.*?</h[234]>", re.S)


def plan_section(page):
    """The current study plan on a bachelor page, without the plans for earlier intakes; "" if there is none."""
    start = re.search(r"<h2[^>]*>\s*(Studieplan|Curriculum)\s*</h2>", page)
    if not start:
        return ""
    stop = re.compile(r"<h2[^>]*>[^<]*(tidligere|previous|Sider under denne|Subpages)", re.I).search(page, start.end())
    return page[start.start():stop.start() if stop else None]


def parse_tracks(page, url):
    """Tracks as specializations, from labels like "Living Systems - Programme Specific Courses" (General Engineering)."""
    specs, track = [], None
    for m in PLAN_TOKEN.finditer(plan_section(page)):
        frag = m.group(0)
        if frag.startswith("<table"):
            if track:
                track["courses"] += [c for c in re.findall(rf"kurser\.dtu\.dk/course/[^/\"]+/({CODE})", frag) if c not in track["courses"]]
            continue
        t = text(frag)
        named = re.match(r"(.+?)\s+-\s+programme specific courses$", t, re.I)
        if named:
            track = {"name": named.group(1), "url": url, "courses": []}
            specs.append(track)
        elif any(re.match(pattern, t, re.I) for pattern, _ in PLAN_KINDS):
            track = None  # the next group, such as Projects, ends the track
    return [s for s in specs if s["courses"]]


def parse_plan(page):
    """Courses on a bachelor study plan, grouped by the label above each table; plans for earlier intakes are left out."""
    section = plan_section(page)
    if not section:
        return None
    # Every bachelor plan opens with its polytechnical foundation, which a few pages leave unlabelled.
    groups, kind, rule = {}, "foundation", ""
    for m in PLAN_TOKEN.finditer(section):
        frag = m.group(0)
        if not frag.startswith("<table"):
            t = text(frag)
            found = next((k for pattern, k in PLAN_KINDS if re.match(pattern, t, re.I)), None)
            if found and (found != kind or len(t) < 80):  # a long note in the same group keeps the heading
                kind, rule = found, t
            continue
        for row in re.findall(r"<tr\b.*?</tr>", frag, re.S):
            m2 = re.search(rf"kurser\.dtu\.dk/course/[^/\"]+/({CODE})", row)
            if not m2:
                continue
            code = m2.group(1)
            old = groups.get(code)
            if old and RANK.index(old["kind"]) <= RANK.index(kind):
                continue
            cells = [text(c) for c in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S)]
            groups[code] = {
                "kind": kind,
                "rule": rule[:220],
                "name": cells[1] if len(cells) > 1 else "",
                "ects": num(cells[2]) if len(cells) > 2 else None,
                "slot": cells[4] if len(cells) > 4 else "",
            }
    return groups or None


def bachelor_programmes():
    """(level, name, url, page) for each bachelor programme's study plan page."""
    for level, index_url, pattern in BACHELOR_INDEXES:
        index = fetch(index_url, f"{level.lower()}_index_{index_url.rsplit('/', 1)[1]}.html")
        for link in sorted(set(re.findall(rf'href="({pattern})"', index))):
            slug = link.rsplit("/", 1)[1].lower()
            home = fetch(STUDENT + link, f"{level.lower()}_{slug}.html")
            plan = re.search(rf'href="((?:{re.escape(STUDENT)})?{re.escape(link)}/(?:studieplan|current-study-plan))"', home, re.I)
            if not plan:
                continue
            url = plan.group(1) if plan.group(1).startswith("http") else STUDENT + plan.group(1)
            title = re.search(r"<h1[^>]*>(.*?)</h1>", home, re.S)
            name = text(title.group(1)) if title else slug
            name = re.sub(r"^(Bachelor i|Diplomingeniør i)\s+|\s*\(tidligere [^)]*\)", "", name, flags=re.I)
            yield level, name, url, fetch(url, f"{level.lower()}_{slug}_plan.html")


def main():
    courses = load_courses()
    programmes, skipped = [], []

    def add(level, name, url, groups, specs):
        if not groups:
            skipped.append(f"{name} ({level})")
            return
        for code, g in groups.items():
            if code not in courses:
                courses[code] = {
                    "name": g["name"], "ects": g["ects"], "level": level, "period": "",
                    "slots": [g["slot"]] if g["slot"] else [], "pre": [], "rec": [], "votes": 0,
                }
            del g["name"], g["ects"], g["slot"]
        programmes.append({"name": name, "level": level, "url": url, "courses": groups, "specs": specs})

    index = fetch(MSC_INDEX, "msc_index.html")
    links = sorted(set(re.findall(r'href="(/en/programme-specifications/Master-of-Science-in-Engineering/[^"#]+)"', index)))
    for link in links:
        slug = link.rsplit("/", 1)[1]
        page = fetch(STUDENT + link, f"msc_{slug}.html")
        title = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
        name = text(title.group(1)) if title else slug.replace("-", " ")
        groups = parse_programme(page)
        add("MSc", name, STUDENT + link, groups, parse_specs(page) if groups else [])
    for level, name, url, page in bachelor_programmes():
        add(level, name, url, parse_plan(page), parse_tracks(page, url))

    out = {"programmes": programmes, "courses": courses}
    js = "window.DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT.parent / "web" / "data.js").write_text(js, encoding="utf-8")
    details = load_details()
    for name, var, value in [("details.js", "DETAILS", details), ("details.da.js", "DETAILS_DA", load_danish(details))]:
        text_js = f"window.{var} = " + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n"
        (ROOT.parent / "web" / name).write_text(text_js, encoding="utf-8")
    print(f"{len(programmes)} programmes, {len(courses)} courses, {len(js) // 1024} KB")
    if skipped:
        print("No curriculum table found:", ", ".join(skipped))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build web/data.js, details.js and details.da.js.")
    parser.add_argument("--cached", action="store_true",
                        help="reuse pages saved in .cache/ and only fetch missing ones, to work on this script or resume a failed run")
    if not parser.parse_args().cached:
        shutil.rmtree(CACHE, ignore_errors=True)
    main()
