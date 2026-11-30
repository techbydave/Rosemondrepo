/* RON practice manager: appointments, clients, services and insights.
   Loaded by dashboard.js. Data lives in Supabase tables that only the
   signed-in admin can read (see supabase/practice.sql). */

const TZ = "America/Toronto";
// Weekly opening hours, used for the occupancy rate (0 = Sunday).
const OPEN_WINDOWS = { 0: [], 1: [], 2: [[18, 21]], 3: [[18, 21]], 4: [[18, 21]], 5: [[17, 19.5]], 6: [[10, 18]] };
const OPEN_HOURS = Object.fromEntries(Object.entries(OPEN_WINDOWS).map(([d, w]) => [d, w.reduce((s, [a, b]) => s + b - a, 0)]));
const GRID_START = 9, GRID_END = 22, HOUR_PX = 52; // week/day view: 9 am to 10 pm
const STATUS = { scheduled: "Scheduled", completed: "Completed", cancelled: "Cancelled", no_show: "No-show" };
const MODE = { in_person: "In person", video: "Video", phone: "Phone" };

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (d, o) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, ...o }).format(new Date(d));
const money = (n) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(n) || 0);
const dayKey = (d) => fmt(d, { year: "numeric", month: "2-digit", day: "2-digit" }); // YYYY-MM-DD in Toronto
const timeOf = (d) => fmt(d, { hour: "numeric", minute: "2-digit" });
const dateOf = (d) => fmt(d, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const localIso = (date, time) => new Date(`${date}T${time}`).toISOString();
const addDays = (key, n) => { const d = new Date(key + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const todayKey = () => dayKey(Date.now());
const monthStart = (key) => key.slice(0, 8) + "01";
const monthEnd = (key) => { const d = new Date(key.slice(0, 8) + "01T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.toISOString().slice(0, 10); };
const billable = (a) => a.status === "completed" || a.status === "no_show";

/* ------------------------------------------------------------------ */
/* Data                                                                 */
/* ------------------------------------------------------------------ */
export function practiceApi(sb) {
  const must = ({ data, error }) => { if (error) throw error; return data; };
  const table = (name, order) => ({
    async list() { return must(await sb.from(name).select("*").order(order.col, { ascending: order.asc }).limit(5000)); },
    async insert(row) { return must(await sb.from(name).insert(row).select().single()); },
    async update(id, patch) { return must(await sb.from(name).update(patch).eq("id", id).select().single()); },
    async remove(id) { must(await sb.from(name).delete().eq("id", id)); },
  });
  return {
    services: table("services", { col: "sort", asc: true }),
    clients: table("clients", { col: "name", asc: true }),
    appointments: table("appointments", { col: "starts_at", asc: true }),
  };
}

export function practiceDemo() {
  const id = () => Math.random().toString(36).slice(2);
  const svcNames = [["Free consultation", 20, 0], ["Anxiety Disorder", 50, 140], ["Depression", 50, 140], ["Relationship / Couples Counselling", 60, 160], ["Parenting", 50, 140], ["Workplace Issues", 50, 140], ["Migrants / Immigrants / Refugees", 50, 120]];
  const services = svcNames.map(([name, duration_min, price], i) => ({ id: "s" + i, name, duration_min, price, active: true, sort: i }));
  const clients = [
    ["Grace Mensah", "grace@example.com", "(647) 555-0142"], ["Daniel Okafor", "daniel@example.com", "(416) 555-0110"],
    ["Ama Boateng", "ama@example.com", "(905) 555-0187"], ["Linda K.", "linda@example.com", null], ["Samuel Asante", "sam@example.com", "(437) 555-0199"],
  ].map(([name, email, phone], i) => ({ id: "c" + i, name, email, phone, notes: i === 0 ? "Prefers evening sessions. Sample note." : null, created_at: new Date(Date.now() - (60 - i * 10) * 864e5).toISOString() }));
  const appts = [];
  const plan = [[-40, 0, 1, 18], [-33, 0, 1, 18], [-26, 0, 1, 18], [-21, 1, 5, 11], [-19, 2, 4, 19], [-12, 2, 4, 19], [-9, 3, 2, 17], [-5, 1, 5, 12], [-3, 0, 1, 18], [-2, 4, 0, 18], [1, 2, 4, 19], [2, 0, 1, 18], [4, 4, 3, 13], [6, 1, 5, 11], [9, 3, 2, 17]];
  plan.forEach(([days, c, s, hour], i) => {
    const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0);
    const svc = services[s];
    const past = days < 0;
    appts.push({ id: "a" + i, client_id: "c" + c, service_id: svc.id, service_name: svc.name, starts_at: d.toISOString(), duration_min: svc.duration_min,
      status: past ? (i === 6 ? "no_show" : i === 3 ? "cancelled" : "completed") : "scheduled", mode: i % 3 === 0 ? "video" : "in_person",
      meeting_link: i % 3 === 0 ? "https://meet.google.com/abc-defg-hij" : null, price: svc.price, paid: past && i % 4 !== 0, notes: null });
  });
  const mem = (rows) => ({
    async list() { return rows.map((r) => ({ ...r })); },
    async insert(row) { const r = { id: id(), created_at: new Date().toISOString(), ...row }; rows.push(r); return r; },
    async update(rid, patch) { const r = rows.find((x) => x.id === rid); Object.assign(r, patch); return { ...r }; },
    async remove(rid) { rows.splice(rows.findIndex((x) => x.id === rid), 1); },
  });
  return { services: mem(services), clients: mem(clients), appointments: mem(appts) };
}

/* ------------------------------------------------------------------ */
/* UI                                                                   */
/* ------------------------------------------------------------------ */
export function setupPractice({ api, toast, onChange }) {
  const P = api.practice;
  let services = [], clients = [], appts = [];
  const byId = (list, i) => list.find((x) => x.id === i);
  const clientOf = (a) => byId(clients, a.client_id) || { name: "Unknown client" };

  const state = {
    filter: "upcoming", q: "",
    calView: window.matchMedia("(max-width: 700px)").matches ? "day" : "week", calDate: todayKey(),
    from: monthStart(todayKey()), to: monthEnd(todayKey()),
    clientQ: "",
    insFrom: monthStart(todayKey()), insTo: monthEnd(todayKey()), insPreset: "month",
  };

  async function load() {
    try {
      [services, clients, appts] = await Promise.all([P.services.list(), P.clients.list(), P.appointments.list()]);
    } catch (e) { toast("Couldn't load appointments: " + e.message); }
    renderAll();
    onChange && onChange({ services, clients, appts });
  }
  function renderAll() { renderAppts(); renderCalendar(); renderClients(); renderServices(); renderInsights(); }

  /* ---------------- Appointments ---------------- */
  function matches(a) {
    const q = state.q.trim().toLowerCase();
    if (!q) return true;
    const c = clientOf(a);
    return [c.name, c.email, c.phone, a.service_name].some((v) => String(v || "").toLowerCase().includes(q));
  }
  function filtered() {
    const now = Date.now();
    return appts.filter((a) => {
      const k = dayKey(a.starts_at);
      if (state.filter === "upcoming") { if (!(a.status === "scheduled" && new Date(a.starts_at) >= now - 3600e3)) return false; }
      else {
        if (k < state.from || k > state.to) return false;
        if (state.filter !== "all" && a.status !== state.filter) return false;
      }
      return matches(a);
    }).sort((x, y) => (state.filter === "upcoming" ? 1 : -1) * (new Date(x.starts_at) - new Date(y.starts_at)));
  }
  function apptRow(a) {
    const c = clientOf(a);
    return `<tr data-id="${esc(a.id)}">
      <td><b>${dateOf(a.starts_at)}</b><br><span class="muted small">${timeOf(a.starts_at)} · ${a.duration_min} min</span></td>
      <td><b>${esc(c.name)}</b>${c.phone ? `<br><span class="muted small">${esc(c.phone)}</span>` : ""}</td>
      <td>${esc(a.service_name || "")}<br><span class="mode mode--${esc(a.mode)}">${MODE[a.mode] || ""}</span></td>
      <td class="num">${money(a.price)}<br>${billable(a) || a.status === "scheduled" ? `<span class="paid ${a.paid ? "is-paid" : ""}">${a.paid ? "Paid" : "Unpaid"}</span>` : ""}</td>
      <td><span class="pill pill--${esc(a.status)}">${STATUS[a.status]}</span></td>
      <td class="row-actions">
        ${a.status === "scheduled" ? `<button class="btn btn--ghost btn--sm" data-a="complete">Done</button>` : ""}
        <button class="btn btn--ghost btn--sm" data-a="edit">Edit</button>
      </td></tr>`;
  }
  function renderAppts() {
    const isUp = state.filter === "upcoming";
    $("#appt-range").hidden = isUp;
    $$("#appt-filters .chip").forEach((c) => c.classList.toggle("is-on", c.dataset.f === state.filter));
    $("#appt-from").value = state.from; $("#appt-to").value = state.to;
    const rows = filtered();
    $("#appt-list").innerHTML = rows.length ? `
      <div class="table-wrap"><table class="table">
        <thead><tr><th>When</th><th>Client</th><th>Service</th><th class="num">Fee</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.map(apptRow).join("")}</tbody></table></div>
      <p class="muted small">${rows.length} appointment${rows.length === 1 ? "" : "s"}${isUp ? " coming up" : ""}</p>`
      : `<div class="card empty">${isUp ? "Nothing booked yet. Tap <b>+ New appointment</b>, or confirm a website request." : "No appointments match."}</div>`;
  }
  /* ---------------- Calendar ---------------- */
  const weekStart = (k) => addDays(k, -new Date(k + "T12:00:00").getDay());
  const minutesIn = (d) => { const [h, m] = fmt(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number); return h * 60 + m; };
  const shortTime = (d) => { const m = minutesIn(d), h = Math.floor(m / 60), mm = m % 60; return (h % 12 || 12) + (mm ? ":" + String(mm).padStart(2, "0") : "") + (h < 12 ? "a" : "p"); };
  const hourLabel = (h) => (h % 12 || 12) + (h < 12 ? " am" : " pm");
  function shiftCal(dir) {
    if (dir === "today") { state.calDate = todayKey(); return; }
    const n = Number(dir);
    if (state.calView === "month") { const d = new Date(monthStart(state.calDate) + "T12:00:00"); d.setMonth(d.getMonth() + n); state.calDate = d.toISOString().slice(0, 10); }
    else state.calDate = addDays(state.calDate, n * (state.calView === "week" ? 7 : 1));
  }
  function renderCalendar() {
    $$("#cal-views button").forEach((b) => b.classList.toggle("is-on", b.dataset.v === state.calView));
    const k = state.calDate, v = state.calView;
    if (v === "month") $("#cal-title").textContent = fmt(k + "T12:00:00", { month: "long", year: "numeric" });
    else if (v === "day") $("#cal-title").textContent = fmt(k + "T12:00:00", { weekday: "long", month: "long", day: "numeric" });
    else {
      const a = weekStart(k), b = addDays(a, 6);
      $("#cal-title").textContent = a.slice(0, 7) === b.slice(0, 7)
        ? `${fmt(a + "T12:00:00", { month: "long", day: "numeric" })} – ${Number(b.slice(8))}, ${b.slice(0, 4)}`
        : `${fmt(a + "T12:00:00", { month: "short", day: "numeric" })} – ${fmt(b + "T12:00:00", { month: "short", day: "numeric", year: "numeric" })}`;
    }
    $("#cal-body").innerHTML = v === "month" ? monthView(k) : timeGrid(v === "week" ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(k), i)) : [k]);
    const scroller = $("#cal-body .tg__scroll");
    if (scroller) scroller.scrollTop = (17 - GRID_START) * HOUR_PX - 20; // start near her evening hours
  }
  function monthView(k) {
    const m = monthStart(k), last = monthEnd(m), today = todayKey();
    let cells = "";
    for (let i = 0, d = weekStart(m); i < 42; i++, d = addDays(d, 1)) {
      if (i >= 35 && d > last) break;
      const day = appts.filter((a) => dayKey(a.starts_at) === d).sort((x, y) => new Date(x.starts_at) - new Date(y.starts_at));
      const open = OPEN_HOURS[new Date(d + "T12:00:00").getDay()] > 0;
      cells += `<div class="cal__day ${d.slice(0, 7) !== m.slice(0, 7) ? "is-out" : ""} ${d === today ? "is-today" : ""} ${open ? "is-open" : ""}" data-day="${d}">
        <span class="cal__n">${Number(d.slice(8))}</span>
        ${day.slice(0, 3).map((a) => `<button class="cal__ev cal__ev--${esc(a.status)}" data-id="${esc(a.id)}" title="${esc(clientOf(a).name)} · ${esc(a.service_name || "")}"><i></i>${shortTime(a.starts_at)} ${esc(clientOf(a).name.split(" ")[0])}</button>`).join("")}
        ${day.length > 3 ? `<button class="cal__more" data-goday="${d}">+${day.length - 3} more</button>` : ""}
      </div>`;
    }
    return `<div class="cal"><div class="cal__head">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x) => `<span>${x}</span>`).join("")}</div><div class="cal__grid">${cells}</div></div>`;
  }
  function timeGrid(days) {
    const today = todayKey(), rows = GRID_END - GRID_START, H = rows * HOUR_PX;
    const nowMin = minutesIn(Date.now());
    const head = days.map((d) => `<button class="tg__dh ${d === today ? "is-today" : ""}" data-goday="${d}"><small>${fmt(d + "T12:00:00", { weekday: "short" })}</small><b>${Number(d.slice(8))}</b>${OPEN_WINDOWS[new Date(d + "T12:00:00").getDay()].length ? "" : "<em>Closed</em>"}</button>`).join("");
    const gutter = Array.from({ length: rows }, (_, i) => `<span style="top:${i * HOUR_PX}px">${hourLabel(GRID_START + i)}</span>`).join("");
    const cols = days.map((d) => {
      const wd = new Date(d + "T12:00:00").getDay();
      const open = OPEN_WINDOWS[wd].map(([a, b]) => `<div class="tg__open" style="top:${(a - GRID_START) * HOUR_PX}px;height:${(b - a) * HOUR_PX}px"></div>`).join("");
      const evs = appts.filter((a) => dayKey(a.starts_at) === d).map((a) => {
        const start = Math.max(GRID_START * 60, minutesIn(a.starts_at));
        const top = (start / 60 - GRID_START) * HOUR_PX, h = Math.max(24, (a.duration_min / 60) * HOUR_PX - 3);
        const c = clientOf(a);
        return `<button class="tg__ev cal__ev--${esc(a.status)}" data-id="${esc(a.id)}" style="top:${top}px;height:${h}px">
          <b>${esc(c.name)}</b><span>${timeOf(a.starts_at)} · ${esc(a.service_name || "")}</span>${a.mode !== "in_person" ? `<em>${MODE[a.mode]}</em>` : ""}</button>`;
      }).join("");
      const now = d === today && nowMin >= GRID_START * 60 && nowMin <= GRID_END * 60 ? `<div class="tg__now" style="top:${(nowMin / 60 - GRID_START) * HOUR_PX}px"></div>` : "";
      return `<div class="tg__col ${d === today ? "is-today" : ""}" data-day="${d}" style="height:${H}px">${open}${now}${evs}</div>`;
    }).join("");
    return `<div class="tg" style="--cols:${days.length}">
      <div class="tg__head"><span></span>${head}</div>
      <div class="tg__scroll"><div class="tg__body" style="height:${H}px"><div class="tg__gutter">${gutter}</div>${cols}</div></div>
    </div>`;
  }

  /* ---------------- Appointment dialog ---------------- */
  function svcOptions(sel) {
    return services.filter((s) => s.active || s.id === sel).map((s) => `<option value="${esc(s.id)}" ${s.id === sel ? "selected" : ""}>${esc(s.name)}</option>`).join("") + `<option value="" ${sel === null ? "" : ""}>Other</option>`;
  }
  function clientOptions(sel) {
    return `<option value="__new">+ New client</option>` + clients.map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}${c.email ? " · " + esc(c.email) : ""}</option>`).join("");
  }
  function openAppt(a, preset = {}) {
    const dlg = $("#adlg"), f = $("#adlg-form");
    f.reset(); $(".status", f).textContent = ""; $(".status", f).classList.remove("err");
    const editing = !!a;
    a = a || { client_id: preset.client_id || (clients[0] ? null : "__new"), service_id: services[0]?.id || null, starts_at: null, duration_min: services[0]?.duration_min || 50, mode: "in_person", price: services[0]?.price || 0, paid: false, status: "scheduled" };
    $("#adlg-title").textContent = editing ? "Appointment" : "New appointment";
    f.client.innerHTML = clientOptions(a.client_id);
    f.client.value = a.client_id || (preset.client_id || "__new");
    f.service.innerHTML = svcOptions(a.service_id);
    f.service.value = a.service_id || "";
    f.service_other.value = a.service_id ? "" : (a.service_name || "");
    const when = a.starts_at ? new Date(a.starts_at) : null;
    f.date.value = when ? dayKey(when) : (preset.date || todayKey());
    f.time.value = when ? fmt(when, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : (preset.time || "18:00");
    f.duration.value = a.duration_min; f.mode.value = a.mode; f.link.value = a.meeting_link || "";
    f.price.value = Number(a.price).toFixed(2); f.paid.checked = !!a.paid; f.status.value = a.status; f.notes.value = a.notes || "";
    $("#adlg-status").hidden = !editing; $("#adlg-del").hidden = !editing;
    const sync = () => {
      $("#adlg-newclient").hidden = f.client.value !== "__new";
      f.cname.required = f.client.value === "__new";
      $("#adlg-other").hidden = f.service.value !== "";
      $("#adlg-link").hidden = f.mode.value !== "video";
    };
    f.client.onchange = sync; f.mode.onchange = sync;
    f.service.onchange = () => { const s = byId(services, f.service.value); if (s) { f.duration.value = s.duration_min; f.price.value = Number(s.price).toFixed(2); } sync(); };
    sync();
    $("#adlg-del").onclick = async () => {
      if (!confirm("Delete this appointment? This can't be undone. To keep a record, set the status to Cancelled instead.")) return;
      try { await P.appointments.remove(a.id); dlg.close(); toast("Deleted"); await load(); } catch (e) { toast("Couldn't delete: " + e.message); }
    };
    f.onsubmit = async (e) => {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      const s = $(".status", f);
      try {
        let client_id = f.client.value;
        if (client_id === "__new") {
          const c = await P.clients.insert({ name: f.cname.value.trim(), email: f.cemail.value.trim() || null, phone: f.cphone.value.trim() || null });
          client_id = c.id;
        }
        const svc = byId(services, f.service.value);
        const row = {
          client_id, service_id: svc ? svc.id : null, service_name: svc ? svc.name : (f.service_other.value.trim() || "Session"),
          starts_at: localIso(f.date.value, f.time.value), duration_min: Number(f.duration.value), mode: f.mode.value,
          meeting_link: f.mode.value === "video" ? (f.link.value.trim() || null) : null, price: Number(f.price.value || 0),
          paid: f.paid.checked, status: editing ? f.status.value : "scheduled", notes: f.notes.value.trim() || null,
        };
        const clash = appts.find((x) => x.id !== a.id && x.status === "scheduled" &&
          new Date(x.starts_at) < new Date(new Date(row.starts_at).getTime() + row.duration_min * 60e3) &&
          new Date(row.starts_at) < new Date(new Date(x.starts_at).getTime() + x.duration_min * 60e3));
        if (clash && !confirm(`This overlaps with ${clientOf(clash).name} at ${timeOf(clash.starts_at)}. Save anyway?`)) return;
        if (editing) await P.appointments.update(a.id, row); else await P.appointments.insert(row);
        dlg.close(); toast(editing ? "Saved ✓" : "Appointment booked ✓"); await load();
      } catch (err) { s.classList.add("err"); s.textContent = "Couldn't save: " + err.message; }
    };
    dlg.showModal();
  }

  /* ---------------- Clients ---------------- */
  function clientStats(c) {
    const mine = appts.filter((a) => a.client_id === c.id);
    const now = Date.now();
    const kept = mine.filter((a) => a.status !== "cancelled");
    const past = kept.filter((a) => new Date(a.starts_at) < now).sort((x, y) => new Date(y.starts_at) - new Date(x.starts_at));
    const next = mine.filter((a) => a.status === "scheduled" && new Date(a.starts_at) >= now).sort((x, y) => new Date(x.starts_at) - new Date(y.starts_at))[0];
    const owing = mine.filter((a) => billable(a) && !a.paid).reduce((s, a) => s + Number(a.price), 0);
    return { mine, count: kept.length, last: past[0], next, owing };
  }
  function renderClients() {
    const q = state.clientQ.trim().toLowerCase();
    const rows = clients.filter((c) => !q || [c.name, c.email, c.phone].some((v) => String(v || "").toLowerCase().includes(q)));
    $("#client-list").innerHTML = rows.length ? `
      <div class="table-wrap"><table class="table table--click">
        <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th class="num">Sessions</th><th>Last visit</th><th>Next</th><th class="num">Owing</th></tr></thead>
        <tbody>${rows.map((c) => { const st = clientStats(c); return `<tr data-cid="${esc(c.id)}">
          <td><b>${esc(c.name)}</b>${c.notes ? ` <span class="note-dot" title="Has private notes">•</span>` : ""}</td>
          <td>${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>` : "–"}</td>
          <td>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : "–"}</td>
          <td class="num">${st.count}</td>
          <td>${st.last ? fmt(st.last.starts_at, { month: "short", day: "numeric", year: "numeric" }) : "–"}</td>
          <td>${st.next ? fmt(st.next.starts_at, { month: "short", day: "numeric" }) : "–"}</td>
          <td class="num">${st.owing ? `<b class="owing">${money(st.owing)}</b>` : "–"}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="muted small">${rows.length} client${rows.length === 1 ? "" : "s"}</p>`
      : `<div class="card empty">${clients.length ? "No clients match." : "No clients yet. They're added automatically when you confirm a request, or tap <b>+ New client</b>."}</div>`;
  }
  function openClient(c) {
    const dlg = $("#cdlg"), f = $("#cdlg-form");
    f.reset(); $(".status", f).textContent = ""; $(".status", f).classList.remove("err");
    const editing = !!c;
    $("#cdlg-title").textContent = editing ? c.name : "New client";
    f.name.value = c?.name || ""; f.email.value = c?.email || ""; f.phone.value = c?.phone || ""; f.notes.value = c?.notes || "";
    $("#cdlg-history").hidden = !editing; $("#cdlg-del").hidden = !editing; $("#cdlg-book").hidden = !editing;
    if (editing) {
      const st = clientStats(c);
      $("#cdlg-summary").textContent = `${st.count} session${st.count === 1 ? "" : "s"} · client since ${fmt(c.created_at, { month: "short", year: "numeric" })}${st.owing ? " · owing " + money(st.owing) : ""}`;
      const hist = st.mine.sort((x, y) => new Date(y.starts_at) - new Date(x.starts_at));
      $("#cdlg-appts").innerHTML = hist.length ? hist.map((a) => `<li data-id="${esc(a.id)}"><span>${dateOf(a.starts_at)} · ${timeOf(a.starts_at)}<br><small class="muted">${esc(a.service_name || "")} · ${money(a.price)}${billable(a) ? (a.paid ? " · paid" : " · unpaid") : ""}</small></span><span class="pill pill--${esc(a.status)}">${STATUS[a.status]}</span></li>`).join("") : `<li class="muted">No appointments yet.</li>`;
    }
    $("#cdlg-book").onclick = () => { dlg.close(); openAppt(null, { client_id: c.id }); };
    $("#cdlg-appts").onclick = (e) => { const li = e.target.closest("[data-id]"); if (!li) return; dlg.close(); openAppt(byId(appts, li.dataset.id)); };
    $("#cdlg-del").onclick = async () => {
      if (!confirm(`Delete ${c.name} and all of their appointments? This can't be undone.`)) return;
      try { await P.clients.remove(c.id); dlg.close(); toast("Client deleted"); await load(); } catch (e) { toast("Couldn't delete: " + e.message); }
    };
    f.onsubmit = async (e) => {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      const row = { name: f.name.value.trim(), email: f.email.value.trim() || null, phone: f.phone.value.trim() || null, notes: f.notes.value.trim() || null };
      try {
        if (editing) await P.clients.update(c.id, row); else await P.clients.insert(row);
        dlg.close(); toast("Saved ✓"); await load();
      } catch (err) {
        const s = $(".status", f); s.classList.add("err");
        s.textContent = /duplicate|unique/i.test(err.message) ? "A client with this email already exists." : "Couldn't save: " + err.message;
      }
    };
    dlg.showModal();
  }

  /* ---------------- Services ---------------- */
  function renderServices() {
    $("#svc-list").innerHTML = `
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Service</th><th class="num">Minutes</th><th class="num">Fee (CAD)</th><th>Offered</th><th></th></tr></thead>
        <tbody>${services.map((s) => `<tr data-sid="${esc(s.id)}">
          <td><input class="cell" data-k="name" value="${esc(s.name)}" maxlength="120"></td>
          <td class="num"><input class="cell cell--num" data-k="duration_min" type="number" min="10" max="480" step="5" value="${s.duration_min}"></td>
          <td class="num"><input class="cell cell--num" data-k="price" type="number" min="0" step="5" value="${Number(s.price).toFixed(2)}"></td>
          <td><label class="switch"><input type="checkbox" data-k="active" ${s.active ? "checked" : ""}><span></span></label></td>
          <td class="row-actions"><button class="btn btn--danger btn--sm" data-del>Remove</button></td></tr>`).join("")}</tbody></table></div>`;
  }

  /* ---------------- Insights ---------------- */
  function setPreset(p) {
    const t = todayKey();
    state.insPreset = p;
    if (p === "month") { state.insFrom = monthStart(t); state.insTo = monthEnd(t); }
    if (p === "last") { const s = monthStart(addDays(monthStart(t), -1)); state.insFrom = s; state.insTo = monthEnd(s); }
    if (p === "3m") { const d = new Date(monthStart(t) + "T12:00:00"); d.setMonth(d.getMonth() - 2); state.insFrom = d.toISOString().slice(0, 10); state.insTo = monthEnd(t); }
    if (p === "year") { state.insFrom = t.slice(0, 4) + "-01-01"; state.insTo = t.slice(0, 4) + "-12-31"; }
  }
  function renderInsights() {
    $$("#ins-presets .chip").forEach((c) => c.classList.toggle("is-on", c.dataset.p === state.insPreset));
    $("#ins-from").value = state.insFrom; $("#ins-to").value = state.insTo;
    const inRange = appts.filter((a) => { const k = dayKey(a.starts_at); return k >= state.insFrom && k <= state.insTo; });
    const kept = inRange.filter((a) => a.status !== "cancelled");
    const cancelled = inRange.length - kept.length;
    const noShow = inRange.filter((a) => a.status === "no_show").length;
    const revenue = inRange.filter(billable).reduce((s, a) => s + Number(a.price), 0);
    const paid = inRange.filter((a) => billable(a) && a.paid).reduce((s, a) => s + Number(a.price), 0);
    const ahead = inRange.filter((a) => a.status === "scheduled").reduce((s, a) => s + Number(a.price), 0);
    // New vs returning clients: new = their first-ever appointment falls in this range
    const firstSeen = {};
    appts.filter((a) => a.status !== "cancelled").forEach((a) => { const k = dayKey(a.starts_at); if (!firstSeen[a.client_id] || k < firstSeen[a.client_id]) firstSeen[a.client_id] = k; });
    const seen = [...new Set(kept.map((a) => a.client_id))];
    const fresh = seen.filter((c) => firstSeen[c] >= state.insFrom).length;
    // Occupancy: booked hours vs opening hours
    let avail = 0;
    for (let k = state.insFrom; k <= state.insTo; k = addDays(k, 1)) avail += OPEN_HOURS[new Date(k + "T12:00:00").getDay()];
    const booked = kept.reduce((s, a) => s + a.duration_min / 60, 0);
    const occ = avail ? Math.min(100, (booked / avail) * 100) : 0;
    const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0) + "%";

    $("#ins-cards").innerHTML = `
      <div class="stat"><span>Appointments</span><b>${kept.length}</b><small>${cancelled} cancelled · ${noShow} no-show</small></div>
      <div class="stat"><span>Clients seen</span><b>${seen.length}</b><small>${fresh} new · ${seen.length - fresh} returning</small><div class="split"><i style="width:${pct(fresh, seen.length)}"></i></div></div>
      <div class="stat"><span>Earned</span><b>${money(revenue)}</b><small>${money(paid)} paid · <span class="${revenue - paid ? "owing" : ""}">${money(revenue - paid)} unpaid</span>${ahead ? ` · ${money(ahead)} booked ahead` : ""}</small></div>
      <div class="stat"><span>Occupancy</span><b>${occ.toFixed(occ < 10 ? 1 : 0)}%</b><small>${booked.toFixed(1)} h booked of ${avail.toFixed(1)} h open</small><div class="split"><i style="width:${occ}%"></i></div></div>`;

    // Chart: appointments per day (short ranges) or per week
    const days = Math.round((new Date(state.insTo) - new Date(state.insFrom)) / 864e5) + 1;
    const weekly = days > 45;
    const buckets = [];
    for (let k = state.insFrom; k <= state.insTo; k = addDays(k, weekly ? 7 : 1)) buckets.push(k);
    const counts = buckets.map((b, i) => kept.filter((a) => { const k = dayKey(a.starts_at); return k >= b && (i === buckets.length - 1 ? k <= state.insTo : k < buckets[i + 1]); }).length);
    $("#ins-chart-title").textContent = weekly ? "Appointments per week" : "Appointments per day";
    $("#ins-chart").innerHTML = barChart(buckets, counts, weekly);

    // Services breakdown
    const bySvc = {};
    kept.forEach((a) => { const n = a.service_name || "Other"; bySvc[n] = bySvc[n] || { n: 0, r: 0 }; bySvc[n].n++; if (billable(a)) bySvc[n].r += Number(a.price); });
    const svcRows = Object.entries(bySvc).sort((x, y) => y[1].n - x[1].n);
    const max = Math.max(1, ...svcRows.map(([, v]) => v.n));
    $("#ins-services").innerHTML = svcRows.length ? svcRows.map(([name, v]) => `<li><i style="width:${(v.n / max) * 100}%"></i><span>${esc(name)}</span><b>${v.n} · ${money(v.r)}</b></li>`).join("") : `<li class="muted">No appointments in this range.</li>`;
  }
  function barChart(keys, vals, weekly) {
    const W = 760, H = 200, pad = { l: 28, r: 8, t: 10, b: 26 };
    const max = Math.max(2, ...vals), step = Math.ceil(max / 2), top = step * 2;
    const bw = (W - pad.l - pad.r) / Math.max(1, keys.length);
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= 2; i++) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(step * i)}" y2="${y(step * i)}" stroke="rgba(16,58,64,.1)"/><text x="${pad.l - 6}" y="${y(step * i) + 4}" text-anchor="end">${step * i}</text>`;
    const every = Math.ceil(keys.length / 8);
    keys.forEach((k, i) => {
      const x = pad.l + i * bw + bw * 0.18, w = Math.max(2, bw * 0.64), v = vals[i];
      s += `<rect x="${x}" y="${y(v)}" width="${w}" height="${y(0) - y(v)}" rx="3" fill="#12807c" opacity="${v ? 0.85 : 0.2}"><title>${weekly ? "Week of " : ""}${k}: ${v}</title></rect>`;
      if (i % every === 0) s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${fmt(k + "T12:00:00", { month: "short", day: "numeric" })}</text>`;
    });
    return s + "</svg>";
  }

  /* ---------------- Wiring ---------------- */
  $("#appt-new").addEventListener("click", () => openAppt(null));
  $("#appt-q").addEventListener("input", (e) => { state.q = e.target.value; renderAppts(); });
  $("#appt-filters").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (!c) return; state.filter = c.dataset.f; renderAppts(); });
  $("#appt-from").addEventListener("change", (e) => { state.from = e.target.value || state.from; renderAppts(); });
  $("#appt-to").addEventListener("change", (e) => { state.to = e.target.value || state.to; renderAppts(); });
  $("#appt-list").addEventListener("click", async (e) => {
    const tr = e.target.closest("tr[data-id]"); if (!tr) return;
    const a = byId(appts, tr.dataset.id);
    const act = e.target.closest("[data-a]")?.dataset.a;
    if (act === "complete") {
      try { await P.appointments.update(a.id, { status: "completed" }); toast("Marked as done ✓"); await load(); } catch (err) { toast("Couldn't update: " + err.message); }
      return;
    }
    openAppt(a);
  });
  $("#cal-new").addEventListener("click", () => openAppt(null, { date: state.calDate }));
  $("#cal-views").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (!b) return; state.calView = b.dataset.v; renderCalendar(); });
  $("[data-panel=calendar] .cal-nav").addEventListener("click", (e) => { const b = e.target.closest("[data-cal]"); if (!b) return; shiftCal(b.dataset.cal); renderCalendar(); });
  $("#cal-body").addEventListener("click", (e) => {
    const ev = e.target.closest("[data-id]"); if (ev) return openAppt(byId(appts, ev.dataset.id));
    const go = e.target.closest("[data-goday]"); if (go) { state.calDate = go.dataset.goday; state.calView = "day"; return renderCalendar(); }
    const col = e.target.closest(".tg__col");
    if (col) {
      const y = e.clientY - col.getBoundingClientRect().top;
      const mins = Math.round(((y / HOUR_PX) + GRID_START) * 60 / 15) * 15;
      const time = String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0");
      return openAppt(null, { date: col.dataset.day, time });
    }
    const day = e.target.closest(".cal__day"); if (day) openAppt(null, { date: day.dataset.day });
  });

  $("#client-new").addEventListener("click", () => openClient(null));
  $("#client-q").addEventListener("input", (e) => { state.clientQ = e.target.value; renderClients(); });
  $("#client-list").addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    const tr = e.target.closest("tr[data-cid]"); if (tr) openClient(byId(clients, tr.dataset.cid));
  });

  $("#svc-add").addEventListener("click", async () => {
    try { await P.services.insert({ name: "New service " + (services.length + 1), duration_min: 50, price: 0, sort: services.length }); await load(); toast("Service added: rename it in the list"); }
    catch (err) { toast("Couldn't add: " + err.message); }
  });
  $("#svc-list").addEventListener("change", async (e) => {
    const el = e.target.closest("[data-k]"); if (!el) return;
    const sid = el.closest("tr").dataset.sid, k = el.dataset.k;
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (k === "duration_min") v = Math.min(480, Math.max(10, Number(v) || 50));
    if (k === "price") v = Math.max(0, Number(v) || 0);
    if (k === "name" && String(v).trim().length < 2) return toast("Give the service a name");
    try { await P.services.update(sid, { [k]: k === "name" ? String(v).trim() : v }); Object.assign(byId(services, sid), { [k]: v }); toast("Saved ✓"); }
    catch (err) { toast(/duplicate|unique/i.test(err.message) ? "Another service already has that name" : "Couldn't save: " + err.message); load(); }
  });
  $("#svc-list").addEventListener("click", async (e) => {
    if (!e.target.closest("[data-del]")) return;
    const s = byId(services, e.target.closest("tr").dataset.sid);
    if (!confirm(`Remove "${s.name}"? Past appointments keep their service name. To hide it from new bookings instead, switch off "Offered".`)) return;
    try { await P.services.remove(s.id); toast("Removed"); await load(); } catch (err) { toast("Couldn't remove: " + err.message); }
  });

  $("#ins-presets").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (!c) return; setPreset(c.dataset.p); renderInsights(); });
  $("#ins-from").addEventListener("change", (e) => { state.insFrom = e.target.value || state.insFrom; state.insPreset = ""; renderInsights(); });
  $("#ins-to").addEventListener("change", (e) => { state.insTo = e.target.value || state.insTo; state.insPreset = ""; renderInsights(); });

  return { load, renderCalendar, get appts() { return appts; }, get clients() { return clients; } };
}
