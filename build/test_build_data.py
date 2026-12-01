"""Run with: python3 test_build_data.py"""

from build_data import codes, parse_programme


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
print("ok")
