"""Build web/data.js for the course map.

Sources:
- Course facts, ratings and grades: course_df.csv from
  github.com/JonatanRasmussen/dtu-course-browser (scraped from kurser.dtu.dk).
- Programme curricula: MSc programme specifications on student.dtu.dk.

Downloads are cached in .cache/; delete it to refetch. Standard library only.
"""

import csv
import html
import io
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent
CACHE = ROOT / ".cache"
COURSES_URL = "https://raw.githubusercontent.com/JonatanRasmussen/dtu-course-browser/main/website/static/csv_files/course_df.csv"
STUDENT = "https://student.dtu.dk"
MSC_INDEX = STUDENT + "/en/programme-specifications/master-of-science-in-engineering"
CODE = r"[0-9A-Z]{5}"


def fetch(url, name):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r:
            path.write_bytes(r.read())
    return path.read_bytes().decode("utf-8", errors="replace")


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
            "institute": r["INSTITUTE"],
            "rating": num(r["RATING_AVERAGE_SCORE"]),
            "votes": int(num(r["RATING_VOTES"]) or 0),
            "learning": num(r["LEARNING_AVERAGE_SCORE"]),
            "workload": num(r["WORKLOAD_AVERAGE_SCORE"]),
            "grade": num(r["AVERAGE_GRADE"]),
            "failed": num(r["PERCENT_FAILED"]),
            "pre": mandatory,
            "rec": [c for c in recommended if c != code],
        }
    return courses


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


RANK = ["foundation", "core", "innovation", "specific", "elective"]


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


def main():
    courses = load_courses()
    index = fetch(MSC_INDEX, "msc_index.html")
    links = sorted(set(re.findall(r'href="(/en/programme-specifications/Master-of-Science-in-Engineering/[^"#]+)"', index)))
    programmes, skipped = [], []
    for link in links:
        slug = link.rsplit("/", 1)[1]
        page = fetch(STUDENT + link, f"msc_{slug}.html")
        title = re.search(r"<h1[^>]*>(.*?)</h1>", page, re.S)
        name = text(title.group(1)) if title else slug.replace("-", " ")
        groups = parse_programme(page)
        if not groups:
            skipped.append(name)
            continue
        for code, g in groups.items():
            if code not in courses:
                courses[code] = {
                    "name": g["name"], "ects": g["ects"], "level": "MSc", "period": "",
                    "slots": [g["slot"]] if g["slot"] else [], "pre": [], "rec": [], "votes": 0,
                }
            del g["name"], g["ects"], g["slot"]
        programmes.append({"name": name, "url": STUDENT + link, "courses": groups})

    out = {"programmes": programmes, "courses": courses}
    js = "window.DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT.parent / "web" / "data.js").write_text(js, encoding="utf-8")
    print(f"{len(programmes)} programmes, {len(courses)} courses, {len(js) // 1024} KB")
    if skipped:
        print("No curriculum table found:", ", ".join(skipped))


if __name__ == "__main__":
    main()
