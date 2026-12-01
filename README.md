# DTU course map

A map of the courses in a DTU programme for choosing a study plan. Open `web/index.html` in a browser. It needs no server and no build step.

- Pick the level in Education: MSc (civilingeniør), BSc (civilbachelor) or BEng (diplomingeniør). Programme then lists that level's programmes and remembers the last one you picked in each.
- In an MSc programme, courses are grouped into two main categories. Polytechnical foundation holds Innovation I and Sustainability. Programme specific holds Innovation II, Core competences and Programme electives. Below them are free electives and prerequisites from outside the programme. A bachelor programme has Polytechnical foundation, Programme specific, Projects and Electives instead. BEng plans list their courses by semester, so their set courses are under Study plan.
- Columns follow prerequisite chains. A course sits one column to the right of the latest course it builds on. BEng plans set the semester of each course, so their columns are semesters instead. A study plan course sits in its semester, and any other course sits in the first semester after everything it builds on. Some recommended prerequisites are planned for the same semester, so a few lines run within a column.
- A coloured dot marks the semester a course runs in. The timetable slot, such as `E2B`, sits in the card's top-right corner.
- Hovering a course shows its time slots, evaluation ratings, grades and prerequisites, and traces its prerequisite chain in both directions.
- Clicking a course opens a focus view over the blurred map. The view shows the course, everything it builds on to the left, and everything it leads to on the right. Click a course there to refocus on it. Press Esc, click ×, or click the selected course again, to close. The Course details tab shows the description, learning objectives and content, and the Responsibles tab lists the teachers with their email, phone and office. Next to the tabs are links to the course on kurser.dtu.dk and, if it has one, its own home page.
- In the focus view, mark a course as Done, Taking or Planned. Marked cards get a coloured stripe and a label, and each category shows ECTS totals for done, taking and planned courses. The marks are saved in the browser and shared across programmes.
- The "Runs in", "My status", Topic and Specialization filters dim courses that don't match. Pick several chips in one filter to see any of them. With several filters on, a course has to match all of them. Tick "Hide filtered out" to leave courses that don't match off the map instead of dimming them. Columns left empty are dropped too.
- The Topic filter dims courses outside the picked topics. A course is on a topic when a keyword appears in its name, or twice in its description. Type keywords separated by commas in Add topic to make your own topic. It's named after the first keyword and saved in the browser. Click its × or press Delete on it to remove it.
- The Specialization filter dims courses that aren't suggested for the picked specialization of the programme. For a programme without specializations it reads "No specializations" and can't be changed.
- Shortcuts: Ctrl+click (Cmd+click on a Mac) marks a course done, Shift+click marks it planned, and Ctrl+Shift+click marks it as taking. You can also hover a course, or focus it with Tab, and press D, T or P. Repeating a shortcut clears the mark.
- My courses lists every marked course. Each course starts in the nearest semester it runs in. For done courses that's the current semester or an earlier one, and for taking and planned courses it's the current semester or a later one. You can change it, and order the list by semester then study period, by study period, or by status. Following DTU's study rules, an Autumn semester runs September to January and a Spring semester runs February to August. A row is flagged when its semester doesn't match when the course runs. Export CSV downloads the list. Import CSV reads an exported file back in: its rows replace the marks of the same courses, and other marks stay. Clear all removes every mark after you confirm, and clear on a section heading removes the marks in that section.
- The theme follows the system setting, and the Theme menu can force light or dark.
- Under Free electives, pick a department in "List courses from" to list its courses on the map, and narrow them by level: MSc, BSc, BEng or Ph.D. Courses already in another section aren't listed again, nor are versions of them with the same name under another code, and the listed courses' own prerequisites aren't added. Combine it with the filters and "Hide filtered out" to browse a department by topic or semester. Each programme starts with the department most of its core and programme elective courses come from, at the programme's own level. A change is saved in the browser for that programme.
- Use the search box to jump to a course. A course that isn't in the programme gets added to Electives. Added courses are saved in the browser.

## Data

`web/data.js` and `web/details.js` (the long course texts and contacts, loaded when the Course details or Responsibles tab is first opened) are generated by `build/build_data.py`, which uses only the Python standard library:

```sh
rm -rf build/.cache    # optional: refetch everything
python3 build/build_data.py
python3 build/test_build_data.py
```

- **Course facts, ratings and grades** come from `course_df.csv` in [JonatanRasmussen/dtu-course-browser](https://github.com/JonatanRasmussen/dtu-course-browser). That file is a scrape of [kurser.dtu.dk](https://kurser.dtu.dk/archive/volumes), refreshed by its author once or twice a year.
- **Curricula** come from the [MSc programme specifications](https://student.dtu.dk/en/programme-specifications/master-of-science-in-engineering) on student.dtu.dk, and from the study plans of the [BSc](https://student.dtu.dk/studieordninger/Bachelor) and [BEng](https://student.dtu.dk/studieordninger/diplomingenioer) programmes. Bachelor study plans are only published in Danish, except General Engineering, so their programme names and group wording are Danish. Plans for earlier intakes are left out.
- **Specializations** come from the specialization pages on dtu.dk that each programme specification links to. A specialization's courses are the courses its page links to. If one of those links is dead, as when a specialization was renamed, the build also follows the side menus of the programme's other specialization pages, which link the current page. General Engineering's four tracks, such as Living Systems, are its specializations, with the courses listed under each track in its study plan.
- **Responsibles' contacts** come from each course's public info page on kurser.dtu.dk (`/course/<code>/info`). The build fetches about 1,750 pages, eight at a time, and caches them in `build/.cache/`. If a page can't be fetched, the course falls back to the names in the CSV.

The curriculum pages are free text, so the build sorts courses into groups by keywords in the headings. Each group shows the page's own wording, so you can check how courses were sorted. These programmes have no curriculum table and are skipped: the MSc programmes Ocean Engineering, Petroleum Engineering, Quantitative Biology and Disease Modelling, Sustainable Energy, and Transport and Logistics, and the BEng programme Industriel Teknologi, whose study plan page is empty.

Prerequisites are taken from the course numbers that appear in each course's prerequisite text.
