# Where the data comes from and how it is used

The map reads three generated files in `web/`. `scripts/build_data.py` builds them from public DTU pages and a community scrape of kurser.dtu.dk. It uses only the Python standard library.

```mermaid
flowchart LR
  subgraph Sources
    csv["course_df.csv<br/>(dtu-course-browser scrape)"]
    student["student.dtu.dk<br/>programme specifications<br/>and study plans"]
    spec["dtu.dk<br/>specialization pages"]
    info["kurser.dtu.dk<br/>/course/&lt;code&gt;/info"]
    da["kurser.dtu.dk<br/>/course/&lt;code&gt;?lang=da-DK"]
  end

  build["scripts/build_data.py"]
  cache[("scripts/.cache/")]

  subgraph web["web/"]
    data["data.js<br/>courses, programmes,<br/>groups, prerequisites"]
    details["details.js<br/>long course texts,<br/>responsibles"]
    detailsda["details.da.js<br/>Danish course texts"]
  end

  page["index.html + app.js"]

  csv & student & spec & info & da --> build
  build <--> cache
  build --> data & details & detailsda
  data -->|"loaded with the page"| page
  details -->|"loaded when Course details<br/>or Responsibles opens"| page
  detailsda -->|"same, only in Danish"| page
```

## Sources

- **Course facts, ratings and grades** come from `course_df.csv` in [JonatanRasmussen/dtu-course-browser](https://github.com/JonatanRasmussen/dtu-course-browser). That file is a scrape of [kurser.dtu.dk](https://kurser.dtu.dk/archive/volumes), refreshed by its author once or twice a year.
- **Curricula** come from the [MSc programme specifications](https://student.dtu.dk/en/programme-specifications/master-of-science-in-engineering) on student.dtu.dk, and from the study plans of the [BSc](https://student.dtu.dk/studieordninger/Bachelor) and [BEng](https://student.dtu.dk/studieordninger/diplomingenioer) programmes. Bachelor study plans are only published in Danish, except General Engineering, so their programme names and group wording are Danish. Plans for earlier intakes are left out.
- **Specializations** come from the specialization pages on dtu.dk that each programme specification links to. A specialization's courses are the courses its page links to. If one of those links is dead, as when a specialization was renamed, the build also follows the side menus of the programme's other specialization pages, which link the current page. General Engineering's four tracks, such as Living Systems, are its specializations, with the courses listed under each track in its study plan.
- **Responsibles' contacts** come from each course's public info page on kurser.dtu.dk (`/course/<code>/info`). The build fetches about 1,750 pages, eight at a time, and caches them in `scripts/.cache/`. If a page can't be fetched, the course falls back to the names in the CSV.
- **Danish course texts** come from each course's Danish page on kurser.dtu.dk (`/course/<code>?lang=da-DK`), another 1,750 pages fetched and cached the same way. Danish course names come from the CSV.

## How the build uses them

The curriculum pages are free text, so the build sorts courses into groups by keywords in the headings. Each group shows the page's own wording, so you can check how courses were sorted. These programmes have no curriculum table and are skipped: the MSc programmes Ocean Engineering, Petroleum Engineering, Quantitative Biology and Disease Modelling, Sustainable Energy, and Transport and Logistics, and the BEng programme Industriel Teknologi, whose study plan page is empty.

Prerequisites are taken from the course numbers that appear in each course's prerequisite text.

## Generated files

- `web/data.js` holds what the map needs to draw: courses, programmes, their groups and specializations, and prerequisites. The page loads it up front.
- `web/details.js` holds the long course texts and the responsibles' contacts. It is kept out of `data.js` so the map loads fast, and is loaded the first time someone opens the Course details or Responsibles tab.
- `web/details.da.js` holds the Danish course texts. It is loaded the same way, only when the page is in Danish, and replaces the English texts it covers.
