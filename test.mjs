// Runs "VTOP Attendance.js" in headless Edge with a fake VTOP and fake Scriptable APIs. Usage: node test.mjs
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const EDGE = process.env.BROWSER_EXE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
const source = readFileSync(new URL("./VTOP Attendance.js", import.meta.url), "utf8")

async function browserTests(source) {
  const results = []
  const same = (name, actual, expected) => {
    const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)]
    results.push(a === e ? `ok   ${name}` : `FAIL ${name}\n     got      ${a}\n     expected ${e}`)
  }
  const AsyncFunction = (async () => {}).constructor

  // Maths
  const app = await new AsyncFunction(`${source}\nreturn { analyse, buildCalendar, semesterMonths, formatPercent, unitsPerClass, vtopPage }`)()
  const course = (attended, total, slots = ["A1", "TA1"], isLab = false) => ({ attended, total, slots, isLab })
  const now = (...args) => { const { canSkip, mustAttend } = app.analyse(course(...args), null, "2026-01-01"); return [canSkip, mustAttend] }
  same("40/48 can skip 5", now(40, 48), [5, 0])
  same("exactly 75% can skip 0", now(3, 4), [0, 0])
  same("below 75% must attend", now(7, 10), [0, 2])
  same("lab units are paired", now(20, 22, ["L1", "L2"], true), [2, 0])
  same("no classes yet", now(0, 0), [0, 0])
  let broken = 0
  for (const [slots, lab] of [[["A1", "TA1"], false], [["L1", "L2"], true]])
    for (let total = 1; total <= 80; total++)
      for (let attended = 0; attended <= total; attended++) {
        const { canSkip: s, mustAttend: m, unit: u } = app.analyse(course(attended, total, slots, lab), null, "2026-01-01")
        const okAfter = (a, t) => 4 * a >= 3 * t
        if (okAfter(attended, total)) { if (m || !okAfter(attended, total + s * u) || okAfter(attended, total + (s + 1) * u)) broken++ }
        else if (s || !okAfter(attended + m * u, total + m * u) || okAfter(attended + (m - 1) * u, total + (m - 1) * u)) broken++
      }
  same("skip and recover counts are exact for every total up to 80", broken, 0)
  same("74.96% is not shown as 75%", app.formatPercent(74.96), "74.9%")
  same("winter semester months", app.semesterMonths("CH20262705").map(m => `${m.year}-${m.month + 1}`), ["2026-12", "2027-1", "2027-2", "2027-3", "2027-4", "2027-5"])

  // Calendar wording taken from UniCC's sample data
  const calendar = app.buildCalendar([
    { year: 2026, month: 0, days: [
      { day: 9, text: "Instructional Day | (Working Day)" },
      { day: 10, text: "Instructional Day | (Instructional Day / Wednesday Day Order)" },
      { day: 15, text: "Holiday | (Pongal (Holiday)" },
      { day: 24, text: "CAT - I | (CAT I)" },
    ] },
    { year: 2026, month: 3, days: [
      { day: 3, text: "No Instructional Day | (Good Friday)" },
      { day: 10, text: "Instructional Day | (Working Day / LID for laboratory classes)" },
      { day: 11, text: "Instructional Day | (LAB FAT /Instructional Day / Tuesday Day Order)" },
      { day: 17, text: "Instructional Day | (Working Day / LAB FAT / LID for theory classes)" },
    ] },
  ])
  same("calendar keeps working days and day orders", calendar, {
    days: [
      { date: "2026-01-09", weekday: 5 }, { date: "2026-01-10", weekday: 3 },
      { date: "2026-04-10", weekday: 5 }, { date: "2026-04-11", weekday: 2 }, { date: "2026-04-17", weekday: 5 },
    ],
    lastTheory: "2026-04-17", lastLab: "2026-04-10",
  })
  // A1 is Mon/Wed, TA1 is Fri. After 9 Jan: 10 Jan (Wed order), 10 Apr, 17 Apr = 3 left.
  same("semester forecast", app.analyse(course(16, 20), calendar, "2026-01-09").semester, { remaining: 3, canSkip: 1, reachable: true })

  // Whole app against a fake VTOP
  const row = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join("")}</tr>`
  const attendanceHtml = `<div id="getStudentDetails"><table id="AttendanceDetailDataTable"><tbody>${[
    ["1", "x", "BCSE101E - Computer Programming - Python - Embedded Theory", "CH2026270500101 - A1+TA1 - AB1 - 101", "FACULTY", "40", "48", "84%", "", "View"],
    ["2", "x", "BCSE101E - Computer Programming - Python - Embedded Lab", "CH2026270500102 - L1+L2 - AB1 - 102", "FACULTY", "14", "20", "70%", "", "View"],
  ].map(row).join("")}</tbody></table></div>`
  const pages = {
    "/vtop/academics/common/StudentAttendance": '<select><option value="">Choose</option><option value="CH20262705">Winter Semester 2026-27</option></select>',
    "/vtop/processViewStudentAttendance": attendanceHtml,
    "/vtop/processViewCalendar": '<h4>JANUARY 2027</h4><table class="calendar-table"><tbody><tr><td></td><td><span>4</span><span style="color:green">Instructional Day</span><span>(Working Day)</span></td></tr></tbody></table>',
  }
  const requests = []
  window.fetch = async (path, options) => {
    requests.push([path, Object.fromEntries(new URLSearchParams(options.body))])
    return { ok: true, status: 200, text: async () => pages[path] }
  }
  const vtop = document.createElement("div")
  document.body.append(vtop)
  const loginPage = '<input name="_csrf" value="c0"><input id="username"><input type="password"><input id="captchaStr">'
  const homePage = '<input name="_csrf" value="c1"><input id="authorizedID" value="TESTID">'
  let loggedIn = false
  let filled = null
  let willLogIn = true
  const storage = {}
  const keychain = { "vtop.username": "TESTUSER", "vtop.password": 'p"a\\ss' }
  const messages = []
  const links = []
  let closed = 0

  async function run({ taps = [], picks = [], widget = null, screenWidth = 393, query = {} }) {
    let shown = null
    class WebView {
      async loadURL() { vtop.innerHTML = loggedIn ? homePage : loginPage }
      evaluateJavaScript(code, useCallback) {
        const local = code.replaceAll("location.protocol + location.host", '"https:vtopcc.vit.ac.in"')
        return new Promise((resolve, reject) => {
          window.completion = resolve
          const value = (0, eval)(local)
          // iOS can't return a Promise or other object from the page, even when completion() is used.
          if (value !== null && typeof value === "object") reject(new Error("JavaScript execution returned a result of an unsupported type"))
          if (!useCallback) resolve(value)
        })
      }
      async present() {
        await new Promise(resolve => setTimeout(resolve, 60))
        filled = [vtop.querySelector("#username").value, vtop.querySelector('[type="password"]').value, vtop.querySelector("#captchaStr").value]
        if (willLogIn) { loggedIn = true; vtop.innerHTML = homePage }
      }
    }
    class Alert {
      constructor() { this.actions = [] }
      addAction(label) { this.actions.push(label) }
      addCancelAction() {}
      async presentAlert() { messages.push(`${this.title}: ${this.message}`); return 0 }
      async presentSheet() { return this.actions.indexOf(picks.shift()) }
    }
    class UITableRow {
      constructor() { this.cells = [] }
      addText(title, subtitle) { const cell = { title, subtitle, rightAligned() {} }; this.cells.push(cell); return cell }
    }
    class UITable {
      constructor() { this.rows = [] }
      addRow(row) { this.rows.push(row) }
      async present() {
        shown = this.rows.map(r => r.cells.map(c => [c.title, c.subtitle].filter(Boolean).join(" / ")).join(" # "))
        const tap = taps.shift()
        if (tap) this.rows.find(r => r.cells[0].title === tap).onSelect()
      }
    }
    const text = []
    links.length = 0
    const stack = () => ({
      addText(value) { text.push(value); return {} }, addImage: () => ({}), addStack: stack, set url(value) { links.push(value) },
      addSpacer() {}, setPadding() {}, centerAlignContent() {}, layoutVertically() {},
    })
    const Plain = class {}
    const anyMethod = new Proxy(function () {}, { get: () => () => "" })
    class ListWidget { constructor() { return stack() } }
    const globals = {
      WebView, Alert, UITable, UITableRow, ListWidget,
      config: { runsInWidget: Boolean(widget), widgetFamily: widget },
      Script: { setWidget() {}, complete() {} },
      URLScheme: { forRunningScript: () => "scriptable:///run/VTOP%20Attendance" },
      args: { queryParameters: query },
      App: { close() { closed++ } },
      DateFormatter: class { string() { return "DATE" } },
      Color: anyMethod, Size: Plain, Point: Plain, Rect: Plain, LinearGradient: Plain,
      Path: class { addRoundedRect() {} addLines() {} },
      DrawContext: class { addPath() {} setFillColor() {} fillPath() {} fillRect() {} setStrokeColor() {} setLineWidth() {} strokePath() {} getImage() {} },
      Device: { screenSize: () => ({ width: screenWidth, height: 852 }) },
      Font: new Proxy({}, { get: () => () => "" }),
      Timer: { schedule(ms, repeats, action) { const id = setInterval(action, 10); return { invalidate: () => clearInterval(id) } } },
      Keychain: { contains: k => k in keychain, get: k => keychain[k] },
      FileManager: { local: () => ({
        documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: p => p in storage,
        readString: p => storage[p], writeString: (p, value) => { storage[p] = value },
      }) },
    }
    await new AsyncFunction(...Object.keys(globals), source)(...Object.values(globals))
    return widget ? text : shown
  }
  const calendarCalls = () => requests.filter(([path]) => path === "/vtop/processViewCalendar").length

  same("widget before first fetch", await run({ widget: "small" }), ["Tap to fetch your attendance"])
  const screen = await run({ taps: ["Fetch my attendance"], picks: ["Winter Semester 2026-27", "General Semester"] })
  same("login is filled but the CAPTCHA is left for the user", filled, ["TESTUSER", 'p"a\\ss', ""])
  same("course list", screen.filter(line => line.includes("BCSE")), [
    "Computer Programming - Python / BCSE101E (Lab) · Attend next 2 labs # 70.0% / 14/20",
    "Computer Programming - Python / BCSE101E · Can skip 5 classes # 83.3% / 40/48",
  ])
  same("overall", screen[0].startsWith("Overall 79.4%"), true)
  same("requests carry the session", [requests[1][1].authorizedID, requests[1][1]._csrf, requests[1][1].semesterSubId], ["TESTID", "c1", "CH20262705"])
  same("calendar fetched once per month", calendarCalls(), 6)
  same("password is not in the saved file", JSON.stringify(storage).includes("a\\\\"), false)
  await run({ taps: ["Refresh from VTOP"] })
  same("refresh does not fetch the calendar again", calendarCalls(), 6)
  same("small widget", await run({ widget: "small" }), ["79.4%", "overall", "BCSE101E Lab", "70.0%", "BCSE101E", "83.3%", "As of DATE"])
  // The tall iPhone widget reports a family name this script doesn't know.
  const saved = storage["vtop-attendance.json"]
  for (const [family, count] of [["tall", 14], ["large", 12], ["medium", 10]]) {
    const many = JSON.parse(saved)
    many.courses = Array.from({ length: count }, (_, i) => ({ code: `C${i}`, title: `Course ${i}`, isLab: false, slots: ["A1"], attended: 9, total: 10 }))
    storage["vtop-attendance.json"] = JSON.stringify(many)
    const shown = await run({ widget: family })
    same(`${family} widget shows all ${count} courses`, [shown.filter(line => line === "90.0%").length - (family === "medium" ? 1 : 0), shown.at(-1)], [count, "As of DATE"])
  }
  const thirteen = JSON.parse(saved)
  thirteen.courses = Array.from({ length: 13 }, (_, i) => ({ code: `C${i}`, title: `Course ${i}`, isLab: false, slots: ["A1"], attended: 9, total: 10 }))
  storage["vtop-attendance.json"] = JSON.stringify(thirteen)
  for (const screenWidth of [375, 390, 393, 402, 430, 440]) {
    const shown = await run({ widget: "tall", screenWidth })
    same(`tall widget says how many classes to skip for 13 courses at ${screenWidth} pt`, shown.filter(line => line === "Can skip 2 classes").length, 13)
  }
  same("large widget says how many classes to skip", (await run({ widget: "large" })).filter(line => line === "Skip 2").length, 13 - 1)
  storage["vtop-attendance.json"] = saved
  const open = "scriptable:///run/VTOP%20Attendance"
  await run({ widget: "small" })
  same("small widget only opens the app", links, [open])
  await run({ widget: "tall" })
  same("tall widget has a Refresh button", links, [open, `${open}?action=refresh`])
  const fetches = () => requests.filter(([path]) => path === "/vtop/processViewStudentAttendance").length
  const fetchesBefore = fetches()
  same("Refresh button fetches without showing the list, then closes", [await run({ query: { action: "refresh" } }), fetches() - fetchesBefore, closed], [null, 1, 1])
  const before = storage["vtop-attendance.json"]
  loggedIn = false
  willLogIn = false
  await run({ taps: ["Refresh from VTOP"] })
  same("failed login keeps saved data", storage["vtop-attendance.json"] === before, true)
  same("failed login is reported", messages.at(-1).includes("Not logged in to VTOP"), true)
  await run({ query: { action: "refresh" } })
  same("failed button refresh reports the error and stays open", [messages.at(-1).includes("Not logged in to VTOP"), closed, storage["vtop-attendance.json"] === before], [true, 1, true])
  return results
}

const dir = mkdtempSync(join(tmpdir(), "vtop-test-"))
try {
  const embed = value => JSON.stringify(value).replaceAll("<", "\\u003c")
  const page = join(dir, "test.html")
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><body><script>
    (${browserTests.toString().replaceAll("</", "<\\/")})(${embed(source)})
      .catch(error => ["FAIL " + (error.stack || error)])
      .then(lines => { document.body.textContent = "RESULTS" + btoa(unescape(encodeURIComponent(lines.join("\\n")))) + "END" })
  </script>`)
  const dom = execFileSync(EDGE, ["--headless=new", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`, "--virtual-time-budget=20000", "--dump-dom", pathToFileURL(page).href], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60000 })
  const match = dom.match(/RESULTS([A-Za-z0-9+/=]*)END/)
  const output = match ? Buffer.from(match[1], "base64").toString("utf8") : "FAIL the test page did not finish"
  console.log(output)
  process.exitCode = /^FAIL/m.test(output) ? 1 : 0
} finally {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch {}
}
