// VTOP Attendance: a Scriptable app and home screen widget for VIT Chennai.
// VTOP endpoints, table layouts and the slot map are based on UniCC by Arya4930 (MIT License, Copyright (c) 2025 UniCC).
// You type the CAPTCHA yourself on VTOP's login page. The password is kept only in the iPhone Keychain.

const HOST = "vtopcc.vit.ac.in"
const HOME = `https://${HOST}/vtop/open/page`
const USER_KEY = "vtop.username"
const PASS_KEY = "vtop.password"

const CALENDAR_TYPES = {
  ALL: "General Semester",
  ALL02: "General Flexible",
  ALL03: "General Freshers",
  ALL05: "General LAW",
  ALL06: "Flexible Freshers",
  ALL08: "Cohort LAW",
  ALL11: "Flexible Research",
  WEI: "Weekend Intra Semester",
}

// Index is the weekday, 0 = Sunday. One slot is one attendance unit, so a two-slot lab counts as 2.
const SLOTS = [
  "Y11 Y12 X11 X12 S10 Y21 Z21 X21 W21 W22 Z22 L83 L84 L85 L86 L87 L88 L89 L90 L91 L92 L93 L94",
  "A1 F1 D1 TB1 TG1 S11 A2 F2 D2 TB2 TG2 S3 L1 L2 L3 L4 L5 L6 L31 L32 L33 L34 L35 L36 M1 M2 M3 M4 M5 M6 M7 M8 M9 M10",
  "B1 G1 E1 TC1 TAA1 L12 B2 G2 E2 TC2 TAA2 S1 L7 L8 L9 L10 L11 L37 L38 L39 L40 L41 L42 U1 U2 U3 U4 U5 U6 U7 U8 U9 U10",
  "C1 A1 F1 TD1 TBB1 L18 C2 A2 F2 TD2 TBB2 S4 L13 L14 L15 L16 L17 L43 L44 L45 L46 L47 L48 N1 N2 N3 N4 N5 N6 N7 N8 N9 N10",
  "D1 B1 G1 TE1 TCC1 L24 D2 B2 G2 TE2 TCC2 S2 L19 L20 L21 L22 L23 L49 L50 L51 L52 L53 L54 R1 R2 R3 R4 R5 R6 R7 R8 R9 R10",
  "E1 C1 TA1 TF1 TDD1 S15 E2 C2 TA2 TF2 TDD2 L25 L26 L27 L28 L29 L30 L55 L56 L57 L58 L59 L60 I1 I2 I3 I4 I5 I6 I7 I8 I9 I10",
  "X11 X12 Y11 Y12 S8 X21 Z21 Y21 W21 W22 Z22 L71 L72 L73 L74 L75 L76 L77 L78 L79 L80 L81 L82",
].map(day => day.split(" "))

// ---------- Attendance maths ----------

function percent(attended, total) {
  return total ? (attended / total) * 100 : null
}

function formatPercent(value) {
  // Round down, so 74.96% never shows as 75.0%.
  return value === null ? "–" : `${(Math.floor(value * 10 + 1e-9) / 10).toFixed(1)}%`
}

function unitsOnDay(course, weekday) {
  return course.slots.filter(slot => SLOTS[weekday].includes(slot)).length
}

function unitsPerClass(course) {
  const most = Math.max(...SLOTS.map((_, weekday) => unitsOnDay(course, weekday)))
  return most || (course.isLab ? 2 : 1)
}

function analyse(course, calendar, fetchedOn) {
  const { attended, total } = course
  const unit = unitsPerClass(course)
  const result = {
    unit,
    percent: percent(attended, total),
    canSkip: Math.max(0, Math.floor((4 * attended - 3 * total) / 3 / unit)),
    mustAttend: Math.max(0, Math.ceil((3 * total - 4 * attended) / unit)),
    semester: null,
  }
  const lastDay = calendar && (course.isLab ? calendar.lastLab : calendar.lastTheory)
  const knownSlots = SLOTS.some((_, weekday) => unitsOnDay(course, weekday) > 0)
  if (lastDay && knownSlots) {
    const remaining = calendar.days
      .filter(day => day.date > fetchedOn && day.date <= lastDay)
      .reduce((sum, day) => sum + unitsOnDay(course, day.weekday), 0)
    const spare = Math.floor((total + remaining) / 4) - (total - attended)
    result.semester = {
      remaining: Math.floor(remaining / unit),
      canSkip: Math.max(0, Math.floor(Math.min(spare, remaining) / unit)),
      reachable: spare >= 0,
    }
  }
  return result
}

function buildCalendar(months) {
  const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
  const calendar = { days: [], lastTheory: null, lastLab: null }
  for (const { year, month, days } of months) {
    for (const { day, text } of days) {
      const date = isoDate(new Date(year, month, day))
      if (/\bLID\b.*theory|last instructional.*theory/i.test(text)) calendar.lastTheory = date
      if (/\bLID\b.*lab|last instructional.*lab/i.test(text)) calendar.lastLab = date
      if (!/instructional/i.test(text) || /holiday|no\s*instructional/i.test(text)) continue
      const order = text.match(/(monday|tuesday|wednesday|thursday|friday)\s+day\s+order/i)
      const weekday = order ? names.indexOf(order[1].toLowerCase()) : new Date(year, month, day).getDay()
      calendar.days.push({ date, weekday })
    }
  }
  const lastDay = calendar.days.length ? calendar.days[calendar.days.length - 1].date : null
  calendar.lastTheory = calendar.lastTheory || lastDay
  calendar.lastLab = calendar.lastLab || lastDay
  return calendar
}

function semesterMonths(semesterId) {
  const start = parseInt(semesterId.slice(2, 6), 10)
  const code = semesterId.slice(-2)
  const pick = (year, months) => months.map(month => ({ year, month }))
  if (code === "01") return pick(start, [6, 7, 8, 9, 10])
  if (code === "05") return [...pick(start, [11]), ...pick(start + 1, [0, 1, 2, 3, 4])]
  return pick(start + 1, [4, 5, 6])
}

function isoDate(date) {
  const two = n => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

// ---------- Code that runs inside the VTOP page ----------

// Injected as source text, so it must not use anything defined outside itself.
function vtopPage() {
  const clean = node => (node ? node.textContent.replace(/\s+/g, " ").trim() : "")
  const valueOf = selector =>
    [...document.querySelectorAll(selector)].map(el => el.value).find(Boolean) || ""
  const parse = html => new DOMParser().parseFromString(html, "text/html")

  const page = {
    session() {
      return {
        id: valueOf('#authorizedID, #authorizedIDX, input[name="authorizedid"], input[name="authorizedID"]'),
        csrf: valueOf('input[name="_csrf"]'),
      }
    },
    async post(path, fields) {
      const { id, csrf } = page.session()
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ authorizedID: id, _csrf: csrf, x: String(Date.now()), ...fields }).toString(),
      })
      if (!response.ok) throw new Error(`VTOP returned HTTP ${response.status}`)
      return response.text()
    },
    parseSemesters(html) {
      return [...parse(html).querySelectorAll("select option")]
        .map(option => ({ id: option.value.trim(), name: clean(option) }))
        .filter(semester => /^CH\d{8}$/.test(semester.id))
    },
    parseAttendance(html) {
      const doc = parse(html)
      const table = doc.querySelector("#AttendanceDetailDataTable")
      if (!table) throw new Error("VTOP did not return an attendance table")
      return [...table.querySelectorAll("tbody tr")]
        .map(row => [...row.querySelectorAll("td")].map(clean))
        .filter(cells => cells.length >= 8)
        .map(cells => {
          const attended = parseInt(cells[5], 10)
          const total = parseInt(cells[6], 10)
          if (Number.isNaN(attended) || Number.isNaN(total)) throw new Error("VTOP's attendance table has changed")
          const course = cells[2].match(/^([A-Z0-9]+)\s*-\s*(.+?)(?:\s*-\s*(Theory Only|Lab Only|Soft Skill|Embedded Lab|Embedded Theory|Online Course))?$/)
          const slots = cells[3].match(/^[^-]+\s*-\s*(.*?)\s*-\s*.+$/)
          return {
            code: course ? course[1] : cells[2],
            title: course ? course[2] : cells[2],
            isLab: /\bLab\b/.test((course && course[3]) || ""),
            slots: slots ? slots[1].split("+").map(slot => slot.trim()).filter(Boolean) : [],
            attended,
            total,
          }
        })
    },
    parseCalendar(html) {
      return [...parse(html).querySelectorAll("table.calendar-table tbody td")]
        .map(cell => [...cell.querySelectorAll("span")].map(clean))
        .map(spans => ({ day: parseInt(spans[0], 10), text: spans.slice(1).join(" | ") }))
        .filter(entry => entry.day && entry.text)
    },
    async semesters() {
      return page.parseSemesters(
        await page.post("/vtop/academics/common/StudentAttendance", { verifyMenu: "true" })
      )
    },
    async attendance(semesterId) {
      return page.parseAttendance(
        await page.post("/vtop/processViewStudentAttendance", { semesterSubId: semesterId })
      )
    },
    async calendar(semesterId, type, months) {
      const names = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
      const result = []
      for (const { year, month } of months) {
        const html = await page.post("/vtop/processViewCalendar", {
          semSubId: semesterId,
          calDate: `01-${names[month]}-${year}`,
          classGroupId: type,
        })
        result.push({ year, month, days: page.parseCalendar(html) })
      }
      return result
    },
  }
  return page
}

// ---------- VTOP session ----------

async function callPage(web, method, ...args) {
  // Ends in `true` because iOS rejects a script whose last value is a Promise.
  const reply = await web.evaluateJavaScript(
    `(async () => {
      try {
        const page = (${vtopPage.toString()})()
        completion(JSON.stringify({ ok: await page[${JSON.stringify(method)}](...${JSON.stringify(args)}) }))
      } catch (error) {
        completion(JSON.stringify({ error: String(error.message || error) }))
      }
    })(); true`,
    true
  )
  const { ok, error } = JSON.parse(reply)
  if (error) throw new Error(error)
  return ok
}

async function isLoggedIn(web) {
  const host = await web.evaluateJavaScript("location.protocol + location.host")
  if (host !== `https:${HOST}`) return false
  return Boolean((await callPage(web, "session")).id)
}

async function fillLogin(web) {
  const ready = await web.evaluateJavaScript(
    `location.protocol + location.host === "https:${HOST}" && [...document.querySelectorAll('input[type="password"]')].some(el => !el.value)`
  )
  if (!ready || !Keychain.contains(USER_KEY) || !Keychain.contains(PASS_KEY)) return
  await web.evaluateJavaScript(
    `(() => {
      const user = document.querySelector('#username, input[name="username"]')
      const pass = document.querySelector('input[type="password"]')
      if (!user || !pass || pass.dataset.filled) return
      user.value = ${JSON.stringify(Keychain.get(USER_KEY))}
      pass.value = ${JSON.stringify(Keychain.get(PASS_KEY))}
      pass.dataset.filled = "1"
      for (const el of [user, pass]) el.dispatchEvent(new Event("input", { bubbles: true }))
    })(); true`
  )
}

async function openSession() {
  const web = new WebView()
  await web.loadURL(HOME)
  if (await isLoggedIn(web)) return web

  await message("Log in to VTOP", "Choose Student if asked, type the CAPTCHA and log in. When your VTOP home page appears, tap Close.")
  const timer = Timer.schedule(1000, true, () => fillLogin(web).catch(() => {}))
  try {
    await web.present(true)
  } finally {
    timer.invalidate()
  }
  if (await isLoggedIn(web)) return web
  await web.loadURL(HOME)
  if (await isLoggedIn(web)) return web
  throw new Error("Not logged in to VTOP. Your saved attendance was not changed.")
}

// ---------- Saved data ----------

const files = typeof FileManager === "undefined" ? null : FileManager.local()
const dataPath = files && files.joinPath(files.documentsDirectory(), "vtop-attendance.json")

function load() {
  return files.fileExists(dataPath) ? JSON.parse(files.readString(dataPath)) : {}
}

function save(data) {
  files.writeString(dataPath, JSON.stringify(data))
}

async function refresh({ newSemester = false } = {}) {
  const data = load()
  const web = await openSession()

  if (newSemester || !data.semester) {
    const semesters = await callPage(web, "semesters")
    if (!semesters.length) throw new Error("VTOP returned no semesters")
    const semester = await choose("Which semester?", semesters, item => item.name || item.id)
    if (!semester) return
    const type = await choose("Which academic calendar?", Object.keys(CALENDAR_TYPES), key => CALENDAR_TYPES[key])
    if (!type) return
    Object.assign(data, { semester, calendarType: type, calendar: null })
  }

  const courses = await callPage(web, "attendance", data.semester.id)
  if (!courses.length) throw new Error("VTOP has no attendance for this semester yet. Your saved attendance was not changed.")
  Object.assign(data, { courses, fetchedAt: new Date().toISOString() })
  save(data)

  if (!data.calendar) {
    const months = await callPage(web, "calendar", data.semester.id, data.calendarType, semesterMonths(data.semester.id))
    const calendar = buildCalendar(months)
    if (!calendar.days.length) {
      throw new Error("Attendance is saved, but VTOP returned an empty calendar. The app will try again at the next refresh. If it stays empty, use Change semester and pick another calendar.")
    }
    data.calendar = calendar
    save(data)
  }
}

// ---------- Screens ----------

async function message(title, text) {
  const alert = new Alert()
  alert.title = title
  alert.message = text
  alert.addAction("OK")
  await alert.presentAlert()
}

async function choose(title, items, label) {
  const alert = new Alert()
  alert.title = title
  for (const item of items) alert.addAction(label(item))
  alert.addCancelAction("Cancel")
  const index = await alert.presentSheet()
  return index < 0 ? null : items[index]
}

async function editLogin() {
  const alert = new Alert()
  alert.title = "VTOP login"
  alert.message = "Saved only in this iPhone's Keychain."
  alert.addTextField("Username", Keychain.contains(USER_KEY) ? Keychain.get(USER_KEY) : "")
  alert.addSecureTextField("Password", "")
  alert.addAction("Save")
  alert.addDestructiveAction("Delete saved login")
  alert.addCancelAction("Cancel")
  const choice = await alert.presentAlert()
  if (choice === 0) {
    const username = alert.textFieldValue(0).trim()
    const password = alert.textFieldValue(1)
    if (!username || !password) return message("Not saved", "Enter both the username and the password.")
    Keychain.set(USER_KEY, username)
    Keychain.set(PASS_KEY, password)
  } else if (choice === 1) {
    for (const key of [USER_KEY, PASS_KEY]) if (Keychain.contains(key)) Keychain.remove(key)
  }
}

function plural(count, course) {
  return course.isLab ? `${count} lab${count === 1 ? "" : "s"}` : `${count} class${count === 1 ? "" : "es"}`
}

function advice(course, info) {
  if (info.percent === null) return "No classes yet"
  if (info.mustAttend) return `Attend next ${plural(info.mustAttend, course)}`
  return info.canSkip ? `Can skip ${plural(info.canSkip, course)}` : "Can't skip any"
}

function colourFor(info) {
  if (info.percent === null) return Color.gray()
  if (info.mustAttend) return Color.red()
  return info.canSkip ? Color.green() : Color.orange()
}

function summary(data) {
  const fetchedOn = isoDate(new Date(data.fetchedAt))
  const rows = data.courses.map(course => ({ course, info: analyse(course, data.calendar, fetchedOn) }))
  const order = row => (row.info.percent === null ? Infinity : row.info.percent)
  rows.sort((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)))
  const sum = key => data.courses.reduce((total, course) => total + course[key], 0)
  return { rows, overall: percent(sum("attended"), sum("total")) }
}

function courseDetails(course, info) {
  const lines = [`${course.attended} of ${course.total} attended (${formatPercent(info.percent)})`, advice(course, info)]
  if (info.semester) {
    lines.push(
      "",
      `Rest of semester: ${plural(info.semester.remaining, course)} left`,
      info.semester.reachable
        ? `You can skip ${plural(info.semester.canSkip, course)} in total and finish at 75% or more.`
        : "You can't reach 75% even if you attend all of them."
    )
  }
  lines.push("", "If you skip the next:")
  for (let count = 1; count <= 5; count++) {
    lines.push(`${plural(count, course)}: ${formatPercent(percent(course.attended, course.total + count * info.unit))}`)
  }
  return lines.join("\n")
}

function buttonRow(title, onTap) {
  const row = new UITableRow()
  const cell = row.addText(title)
  cell.titleColor = Color.blue()
  row.onSelect = onTap
  return row
}

async function showApp() {
  while (true) {
    const data = load()
    const table = new UITable()
    table.showSeparators = true
    let next = null
    const button = (title, action) => table.addRow(buttonRow(title, () => { next = action }))

    if (data.courses) {
      const { rows, overall } = summary(data)
      const header = new UITableRow()
      header.isHeader = true
      header.height = 70
      const updated = new Date(data.fetchedAt).toLocaleString()
      const headerCell = header.addText(`Overall ${formatPercent(overall)}`, `${data.semester.name} · Updated ${updated}`)
      headerCell.titleFont = Font.boldSystemFont(26)
      table.addRow(header)
      button("Refresh from VTOP", () => refresh())
      for (const { course, info } of rows) {
        const row = new UITableRow()
        row.height = 60
        const name = row.addText(course.title, `${course.code}${course.isLab ? " (Lab)" : ""} · ${advice(course, info)}`)
        name.widthWeight = 75
        name.subtitleColor = Color.gray()
        const value = row.addText(formatPercent(info.percent), `${course.attended}/${course.total}`)
        value.widthWeight = 25
        value.titleColor = colourFor(info)
        value.rightAligned()
        row.onSelect = () => { next = () => message(course.title, courseDetails(course, info)) }
        table.addRow(row)
      }
      button("Change semester or refetch calendar", () => refresh({ newSemester: true }))
    } else {
      button("Fetch my attendance", () => refresh())
    }
    button("VTOP login", editLogin)

    await table.present()
    if (!next) return
    try {
      await next()
    } catch (error) {
      await message("Something went wrong", String(error.message || error))
    }
  }
}

// ---------- Widget ----------

const THEME = {
  background: ["#15152B", "#1C1C3A", "#101F3D"],
  good: "#34E08A", // green: at least one class can be skipped
  limit: "#FFD60A", // yellow: at 75% or more, but skipping one class drops below it
  low: "#FF5A5F", // red: below 75%
  none: "#B8B8CC", // grey: no classes held yet
}

function widgetColour(info) {
  if (info.percent === null) return THEME.none
  if (info.mustAttend) return THEME.low
  return info.canSkip ? THEME.good : THEME.limit
}

// iOS doesn't tell a script its widget's size, so this estimates it slightly small from the screen width.
function widgetLayout(family, count) {
  const compact = family === "small" || family === "medium"
  const width = Device.screenSize().width * 0.84
  // Any other size is the tall extra-large iPhone widget.
  const height = width * ({ small: 0.45, medium: 0.45, large: 1 }[family] || 1.65)
  const columns = family === "medium" ? 2 : 1
  const gap = compact ? 2 : family === "large" ? 3 : 4
  const smallestRow = 15
  const available = height - (compact ? 20 : 28) - (compact ? 24 : 54) - 16
  const lines = Math.max(1, Math.ceil(count / columns))
  const rowHeight = Math.max(smallestRow, Math.min(compact ? 22 : 48, Math.floor(available / lines) - gap))
  const visible = Math.min(count, Math.floor(available / (rowHeight + gap)) * columns)
  return { compact, columns, gap, rowHeight, visible, cellWidth: columns > 1 ? Math.floor((width - 32) / columns) : 0 }
}

function barImage(value, colour, width, height) {
  const draw = new DrawContext()
  draw.size = new Size(width, height)
  draw.opaque = false
  draw.respectScreenScale = true
  const bar = (length, fill) => {
    const path = new Path()
    path.addRoundedRect(new Rect(0, 0, length, height), height / 2, height / 2)
    draw.addPath(path)
    draw.setFillColor(fill)
    draw.fillPath()
  }
  bar(width, new Color("#FFFFFF", 0.2))
  if (value) bar(Math.max(height, (width * value) / 100), new Color(colour))
  // White tick at 75%.
  draw.setFillColor(Color.white())
  draw.fillRect(new Rect(width * 0.75 - 0.75, 0, 1.5, height))
  return draw.getImage()
}

function ringImage(value, colour, size) {
  const draw = new DrawContext()
  draw.size = new Size(size, size)
  draw.opaque = false
  draw.respectScreenScale = true
  const thickness = size * 0.15
  const arc = (share, stroke) => {
    const points = []
    for (let step = 0; step <= 60; step++) {
      const angle = (step / 60) * share * 2 * Math.PI - Math.PI / 2
      const radius = (size - thickness) / 2
      points.push(new Point(size / 2 + radius * Math.cos(angle), size / 2 + radius * Math.sin(angle)))
    }
    const path = new Path()
    path.addLines(points)
    draw.addPath(path)
    draw.setStrokeColor(stroke)
    draw.setLineWidth(thickness)
    draw.strokePath()
  }
  arc(1, new Color("#FFFFFF", 0.2))
  if (value) arc(value / 100, new Color(colour))
  return draw.getImage()
}

function widgetText(parent, value, font, colour, alpha = 1) {
  const text = parent.addText(value)
  text.font = font
  text.textColor = new Color(colour, alpha)
  text.lineLimit = 1
  return text
}

function refreshURL() {
  const url = URLScheme.forRunningScript()
  return `${url}${url.includes("?") ? "&" : "?"}action=refresh`
}

function addRefreshButton(header) {
  // iOS gives small widgets a single tap area, so they can't have a button.
  if (config.widgetFamily === "small") return
  const button = header.addStack()
  button.url = refreshURL()
  button.setPadding(5, 10, 5, 10)
  button.cornerRadius = 12
  button.backgroundColor = new Color("#FFFFFF", 0.18)
  widgetText(button, "↻ Refresh", Font.semiboldSystemFont(12), "#FFFFFF")
}

function addHeader(widget, rows, overall, compact) {
  const low = rows.filter(row => row.info.mustAttend).length
  const colour = overall === null ? THEME.none : overall < 75 ? THEME.low : THEME.good
  const header = widget.addStack()
  header.centerAlignContent()
  if (compact) {
    widgetText(header, formatPercent(overall), Font.boldSystemFont(18), colour)
    header.addSpacer(5)
    widgetText(header, "overall", Font.mediumSystemFont(12), "#FFFFFF", 0.8)
    header.addSpacer()
    addRefreshButton(header)
    return
  }
  const ring = header.addImage(ringImage(overall, colour, 46))
  ring.imageSize = new Size(46, 46)
  header.addSpacer(12)
  const words = header.addStack()
  words.layoutVertically()
  widgetText(words, `${formatPercent(overall)} overall`, Font.boldSystemFont(22), "#FFFFFF")
  widgetText(words, low ? `${low} of ${rows.length} below 75%` : "All at 75% or more", Font.mediumSystemFont(12), low ? THEME.low : THEME.good)
  header.addSpacer()
  addRefreshButton(header)
}

function shortAdvice(info) {
  if (info.percent === null) return "No classes"
  return info.mustAttend ? `Attend ${info.mustAttend}` : `Skip ${info.canSkip}`
}

function addCourse(parent, { course, info }, layout) {
  const { compact, rowHeight, cellWidth } = layout
  const colour = widgetColour(info)
  const twoLines = rowHeight >= 28
  const row = parent.addStack()
  row.size = new Size(cellWidth, rowHeight)
  row.centerAlignContent()
  row.setPadding(0, 6, 0, compact ? 6 : 10)
  row.cornerRadius = Math.min(11, rowHeight / 3)
  row.backgroundColor = new Color(colour, 0.22)

  const strip = row.addStack()
  strip.size = new Size(4, rowHeight * 0.6)
  strip.cornerRadius = 2
  strip.backgroundColor = new Color(colour)
  row.addSpacer(compact ? 5 : 8)

  const fontSize = compact ? 11 : Math.min(14, Math.max(11, rowHeight * (twoLines ? 0.39 : 0.6)))
  const label = compact ? `${course.code}${course.isLab ? " Lab" : ""}` : `${course.isLab ? "Lab: " : ""}${course.title}`
  if (twoLines) {
    const words = row.addStack()
    words.layoutVertically()
    widgetText(words, label, Font.semiboldSystemFont(fontSize), "#FFFFFF")
    widgetText(words, advice(course, info), Font.systemFont(rowHeight < 36 ? 10 : 11), "#FFFFFF", 0.75)
  } else {
    widgetText(row, label, Font.semiboldSystemFont(fontSize), "#FFFFFF")
  }
  row.addSpacer()

  const value = formatPercent(info.percent)
  if (twoLines) {
    const score = row.addStack()
    score.size = new Size(54, 0)
    score.layoutVertically()
    widgetText(score, value, Font.boldSystemFont(14), colour)
    score.addSpacer(2)
    const bar = score.addImage(barImage(info.percent, colour, 54, 5))
    bar.imageSize = new Size(54, 5)
  } else {
    if (!compact) {
      // Fixed width, so a long course name can't cut it off.
      const hint = row.addStack()
      hint.size = new Size(64, 0)
      hint.addSpacer()
      widgetText(hint, shortAdvice(info), Font.mediumSystemFont(fontSize - 1), "#FFFFFF", 0.8)
      row.addSpacer(8)
    }
    widgetText(row, value, Font.boldSystemFont(fontSize), colour)
  }
}

// Runs when the widget's Refresh button is tapped.
async function refreshFromWidget() {
  try {
    await refresh()
  } catch (error) {
    await message("Something went wrong", String(error.message || error))
    return showApp()
  }
  App.close()
}

function buildWidget() {
  const widget = new ListWidget()
  widget.url = URLScheme.forRunningScript()
  const gradient = new LinearGradient()
  gradient.colors = THEME.background.map(hex => new Color(hex))
  gradient.locations = [0, 0.5, 1]
  gradient.startPoint = new Point(0, 0)
  gradient.endPoint = new Point(1, 1)
  widget.backgroundGradient = gradient

  const data = load()
  if (!data.courses) {
    widgetText(widget, "Tap to fetch your attendance", Font.semiboldSystemFont(14), "#FFFFFF").lineLimit = 3
    return widget
  }
  const { rows, overall } = summary(data)
  const layout = widgetLayout(config.widgetFamily, rows.length)
  const padding = layout.compact ? 10 : 14
  widget.setPadding(padding, padding, padding, padding)
  addHeader(widget, rows, overall, layout.compact)
  widget.addSpacer(layout.compact ? 4 : 8)

  for (let index = 0; index < layout.visible; index += layout.columns) {
    const line = layout.columns > 1 ? widget.addStack() : widget
    for (let column = 0; column < layout.columns && index + column < layout.visible; column++) {
      if (column) line.addSpacer(4)
      addCourse(line, rows[index + column], layout)
    }
    widget.addSpacer(layout.gap)
  }

  widget.addSpacer()
  const formatter = new DateFormatter()
  formatter.dateFormat = "d MMM, h:mm a"
  const hidden = rows.length - layout.visible
  const updated = `As of ${formatter.string(new Date(data.fetchedAt))}`
  widgetText(widget, hidden ? `+${hidden} more · ${updated}` : updated, Font.systemFont(9), "#FFFFFF", 0.65)
  return widget
}

if (typeof config !== "undefined") {
  if (config.runsInWidget) Script.setWidget(buildWidget())
  else if (args.queryParameters.action === "refresh") await refreshFromWidget()
  else await showApp()
  Script.complete()
}
