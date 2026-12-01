"""Run with: python3 test_build_data.py"""

import build_data
from build_data import codes, parse_programme, parse_specs, parse_staff, prose


def row(code):
    return f'<tr><td><a href="https://kurser.dtu.dk/course/2026-2027/{code}">{code}</a></td><td>Name {code}</td><td>5</td><td>point</td><td>Autumn E1A (Mon 8-12)</td></tr>'


def table(*codes):
    return "<table>" + "".join(row(c) for c in codes) + "</table>"


PAGE = (
    '<h2 id="Curriculum">Curriculum</h2>'
    "<p><strong>Polytechnical foundation courses (10 ECTS)</strong></p><p>The following courses are mandatory:</p>"
    + table("12100", "38400")
    + "<p><strong>Programme specific courses (50 ECTS)</strong></p>"
    "<p>Innovation course II - choose 5 ECTS among the following courses:</p>"
    + table("38102")
    + "<p>Core competence courses - choose 2 courses</p><p>Note: something about innovation</p>"
    + table("02203", "38400")  # 38400 stays foundation: higher-ranked group wins
    + table("02201")  # unlabelled table after a labelled one: plain programme-specific
    + "<p>Elective courses</p>"
    + table("02999")
    + '<h2 id="Next">Next</h2>'
    + table("99999")  # outside the curriculum section
)

groups = parse_programme(PAGE)
kinds = {code: g["kind"] for code, g in groups.items()}
assert kinds == {
    "12100": "foundation",
    "38400": "foundation",
    "38102": "innovation",
    "02203": "core",
    "02201": "specific",
    "02999": "elective",
}, kinds
assert groups["02203"]["rule"] == "Core competence courses - choose 2 courses", groups["02203"]["rule"]
assert groups["12100"]["ects"] == 5 and groups["12100"]["slot"] == "Autumn E1A (Mon 8-12)"
assert parse_programme("<h2>No curriculum here</h2>") is None
# Letter course codes count; tool names of the same length do not.
assert codes("01005 or KU011, 23F11 and 41B2A; uses BLAST, HAWC2, MAPLE") == ["01005", "23F11", "41B2A", "KU011"]
# Scraped HTML becomes plain lines; the scrape's empty markers become "".
assert prose("A &amp; B<br />- one<br/>- <a href='x'>two</a>\u200b") == "A & B\n- one\n- two"
assert prose("NO_DATA") == "" and prose("None") == ""
# Responsibles from a kurser.dtu.dk info page; missing fields are left out.
INFO = (
    '<div class="bar">Course reponsibles</div>'
    '<div class="row" style="margin:20px"><div class="col-md-6"><b>Ann Ex</b><p>Professor</p>'
    "<p>Department of Physics building 309, room 1</p><p>Phone: 45251234<br />Email: anex@dtu.dk<br /></p></div>"
    '<div class="col-md-6"><img src="https://www.dtubasen.dtu.dk/showimage.aspx?id=1&amp;x=2" /></div></div>'
    '<div class="row" style="margin:20px"><div class="col-md-6"><b>Bo Why</b><p></p></div></div>'
)
assert parse_staff(INFO) == [
    {"name": "Ann Ex", "lines": ["Professor", "Department of Physics building 309, room 1"], "phone": "45251234",
     "email": "anex@dtu.dk", "photo": "https://www.dtubasen.dtu.dk/showimage.aspx?id=1&x=2"},
    {"name": "Bo Why"},
], parse_staff(INFO)
assert parse_staff("<html>no responsibles</html>") == []
# Specializations: each linked page gives a name and its listed courses; pages without courses are left out.
# A dead link makes the side menu add renamed siblings of the same programme, not other programmes' specializations.
MENU = (
    '<a href="/x/msc-programmes/cse/specialization/ai">AI</a><a href="/x/msc-programmes/cse/specialization/cloud/">Cloud</a>'
    '<a href="/x/msc-programmes/other/specialization/z">Other</a>'
)
SPEC_PAGES = {
    "spec_cse_ai.html": MENU + "<h1> AI and Algorithms - Specialization </h1>" + table("02249", "02280", "02249"),
    "spec_cse_empty.html": MENU + "<h1>Empty</h1><p>No list</p>",
    "spec_cse_cloud.html": MENU + "<h1>Cloud - Specialization</h1>" + table("02226"),
}


def fake_fetch(url, name):
    if name not in SPEC_PAGES:
        raise build_data.urllib.error.HTTPError(url, 404, "Not Found", None, None)
    return SPEC_PAGES[name]


build_data.fetch = fake_fetch
SPECS = (
    '<h2 id="Specializations">Specializations</h2><ul>'
    '<li><a href="http://www.dtu.dk/x/msc-programmes/cse/specialization/ai">AI</a></li>'
    '<li><a href="http://www.dtu.dk/x/msc-programmes/cse/specialization/empty">Empty</a></li>'
    '<li><a href="http://www.dtu.dk/x/msc-programmes/cse/specialization/old-name">Old</a></li>'
    '<li><a href="http://cse.compute.dtu.dk">Info</a></li></ul><h2 id="Curriculum">Curriculum</h2>'
)
assert parse_specs(SPECS) == [
    {"name": "AI and Algorithms", "url": "https://www.dtu.dk/x/msc-programmes/cse/specialization/ai", "courses": ["02249", "02280"]},
    {"name": "Cloud", "url": "https://www.dtu.dk/x/msc-programmes/cse/specialization/cloud", "courses": ["02226"]},
], parse_specs(SPECS)
# With no dead link, the side menu isn't followed.
assert [x["name"] for x in parse_specs(SPECS.replace("old-name", "ai"))] == ["AI and Algorithms"]
assert parse_specs("<h2>None</h2>") == []
print("ok")
