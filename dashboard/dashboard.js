/* RON Family Agape Counselling: dashboard
   Talks to Supabase (login, bookings, customers, calendar, visit stats) and the
   send-booking-email Edge Function. Add ?demo to the URL to preview
   with sample data, without signing in. */

const cfg = window.RON_CONFIG || {};
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const TZ = "America/Toronto";
// "Rosemond" signs in as rosemond@<site domain>; a full email works too.
const toEmail = (v) => {
  v = v.trim();
  const domain = ((window.RON_CONFIG || {}).fallbackEmail || "").split("@")[1];
  return v.includes("@") || !domain ? v : v.toLowerCase() + "@" + domain;
};
const DEMO = new URLSearchParams(location.search).has("demo");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (d, opts) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, ...opts }).format(new Date(d));
const fmtWhen = (d) => fmt(d, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fmtAgo = (d) => {
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 60) return m <= 1 ? "just now" : m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + " h ago";
  const days = Math.round(h / 24);
  return days < 7 ? days + " d ago" : fmt(d, { month: "short", day: "numeric" });
};
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2600); };
const show = (id) => ["setup", "login", "set-password", "app"].forEach((x) => ($("#" + x).hidden = x !== id));

/* ------------------------------------------------------------------ */
/* Data layer: real Supabase, or sample data for ?demo                  */
/* ------------------------------------------------------------------ */
let api;

function demoApi() {
  const now = Date.now(), H = 3600e3, D = 24 * H;
  const at = (days, hour, min = 0) => { const d = new Date(now + days * D); d.setHours(hour, min, 0, 0); return d.toISOString(); };
  const people = [
    ["Grace Mensah", "grace@example.com", "(647) 555-0142", "Relationship / Couples Counselling"],
    ["Daniel Okafor", "daniel@example.com", null, "Workplace Issues"],
    ["Ama Boateng", "ama@example.com", "(905) 555-0187", "Parenting"],
    ["Samuel Asante", "sam@example.com", "(416) 555-0110", "Anxiety Disorder"],
    ["Linda Kwarteng", "linda@example.com", null, "Depression"],
    ["Priya Nair", null, "(437) 555-0163", "Post-Partum Depression"],
    ["Marcus Reid", "marcus@example.com", "(647) 555-0199", "Migrants / Immigrants / Refugees"],
  ];
  let ref = 0;
  const mk = (i, extra) => {
    const [name, email, phone, service] = people[i];
    return { id: String(++ref), ref, created_at: new Date(now - (ref + 1) * 9 * H).toISOString(), name, email, phone, service,
      preferred_time: null, message: null, notes: null, fee: null, source: "dashboard", emailed_at: null, ...extra };
  };
  // Past sessions over the last ~11 weeks, a few upcoming ones and some new requests
  const plan = [[3, -76, 150], [6, -72, 120], [3, -69, 150], [0, -62, 150], [3, -55, 150], [6, -51, 120], [0, -48, 150], [3, -41, 150],
    [4, -38, 120], [0, -34, 150], [3, -27, 150], [4, -24, 120], [6, -20, 120], [0, -13, 150], [3, -9, 150], [4, -6, 120], [0, -3, 150]];
  const hours = [[18, 0], [18, 30], [19, 0], [17, 0], [11, 0], [14, 0]];
  let rows = plan.map(([who, d, fee], i) => mk(who, { status: "done", appointment_at: at(d, ...hours[i % hours.length]), fee }));
  rows.push(mk(3, { status: "approved", appointment_at: at(1, 18, 0), fee: 150 }));
  rows.push(mk(0, { status: "approved", appointment_at: at(2, 19, 0), fee: 150 }));
  rows.push(mk(4, { status: "approved", appointment_at: at(4, 11, 0), fee: 120 }));
  rows.push(mk(2, { status: "approved", appointment_at: at(8, 18, 30), source: "website", emailed_at: new Date(now - 20 * H).toISOString(), service: "Parenting", message: "Looking for support with my teenager." }));
  rows.push(mk(6, { status: "declined", source: "website", preferred_time: "Monday morning" }));
  rows.push(mk(1, { status: "new", source: "website", preferred_time: "Saturday", created_at: new Date(now - 9 * H).toISOString() }));
  rows.push({ ...mk(0, {}), name: "Kofi & Esi Owusu", email: "kofi@example.com", phone: "(647) 555-0175", service: "Relationship / Couples Counselling",
    status: "new", source: "website", preferred_time: "Thursday evening", message: "My wife and I would like to talk to someone together.", created_at: new Date(now - 2 * H).toISOString() });
  const seed = [14, 9, 12, 18, 11, 7, 15, 21, 16, 13, 19, 24, 17, 12, 20, 26, 22, 18, 15, 23, 28, 25, 19, 22, 30, 27, 24, 31, 29, 34];
  return {
    async session() { return { user: { email: "rosemond@ronagapecounselling.com" } }; },
    async signIn() {}, async signOut() { location.search = ""; },
    async list() { return rows.map((r) => ({ ...r })).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)); },
    async insert(row) { const r = { id: String(++ref), ref, created_at: new Date().toISOString(), emailed_at: null, preferred_time: null, message: null, ...row }; rows.push(r); return { ...r }; },
    async update(id, patch) { rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r)); },
    async remove(id) { rows = rows.filter((r) => r.id !== id); },
    async stats(days) { return seed.slice(-days).map((v, i) => ({ day: new Date(now - (days - 1 - i) * D).toISOString().slice(0, 10), views: v })); },
    async sources() {
      return [["page", "/", 412], ["page", "/privacy.html", 18], ["from", "Direct / typed in", 201], ["from", "www.google.com", 164], ["from", "l.instagram.com", 41], ["from", "www.facebook.com", 33]]
        .map(([kind, label, views]) => ({ kind, label, views }));
    },
    async email() { await new Promise((r) => setTimeout(r, 400)); },
    onAuth() {}, async resetPassword() {}, async setPassword() {},
  };
}

async function supabaseApi() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const must = ({ data, error }) => { if (error) throw error; return data; };
  return {
    sb,
    async session() { return must(await sb.auth.getSession()).session; },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); location.reload(); },
    async resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    async setPassword(password) { must(await sb.auth.updateUser({ password })); },
    onAuth(cb) { sb.auth.onAuthStateChange((event, session) => cb(event, session)); },
    async list() { return must(await sb.from("bookings").select("*").order("created_at", { ascending: false }).limit(2000)); },
    async insert(row) { return must(await sb.from("bookings").insert(row).select().single()); },
    async update(id, patch) { must(await sb.from("bookings").update(patch).eq("id", id)); },
    async remove(id) { must(await sb.from("bookings").delete().eq("id", id)); },
    async stats(days) { return must(await sb.rpc("visit_stats", { days })); },
    async sources(days) { return must(await sb.rpc("visit_sources", { days })); },
    async email(booking_id, kind, note) {
      const { data, error } = await sb.functions.invoke("send-booking-email", { body: { booking_id, kind, note } });
      if (error || (data && data.error)) throw new Error((data && data.error) || error.message);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */
let bookings = [];
let filter = "new";
let calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let calDay = null;
let detailId = null;

const statusLabel = { new: "New", approved: "Booked", declined: "Declined", done: "Done" };
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => fmt(d, { year: "numeric", month: "2-digit", day: "2-digit" }); // YYYY-MM-DD in Toronto
const localKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDate = (d) => fmt(d, { month: "short", day: "numeric", year: "numeric" });
const fmtTime = (d) => fmt(d, { hour: "numeric", minute: "2-digit" });
const money = (n) => { const f = Number(n) % 1 ? 2 : 0; return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: f, maximumFractionDigits: f }).format(Number(n) || 0); };
const isAppt = (b) => !!b.appointment_at && (b.status === "approved" || b.status === "done");
const custKey = (b) => (b.email || "").toLowerCase().trim() || (b.phone || "").replace(/\D/g, "") || String(b.name || "").toLowerCase().trim();
const telHref = (p) => "tel:" + String(p).replace(/[^\d+]/g, "");
const byId = (id) => bookings.find((x) => String(x.id) === String(id));

function rangeBounds(r) {
  const now = new Date();
  if (r === "month") return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1), "this month"];
  if (r === "30") return [new Date(now - 30 * 864e5), now, "last 30 days"];
  if (r === "year") return [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear() + 1, 0, 1), "this year"];
  return [new Date(0), new Date(8.64e15), "all time"];
}

function customers() {
  const map = new Map();
  for (const b of bookings) {
    const k = custKey(b);
    if (!k) continue;
    const c = map.get(k) || { key: k, name: b.name, phone: null, email: null, count: 0, appts: 0, total: 0, last: null, first: null, latestSeen: 0 };
    const seen = new Date(b.created_at).getTime();
    if (seen >= c.latestSeen) { c.latestSeen = seen; c.name = b.name; }
    c.phone = c.phone || b.phone; c.email = c.email || b.email;
    c.count++;
    if (isAppt(b)) {
      c.appts++;
      c.total += Number(b.fee) || 0;
      const t = new Date(b.appointment_at);
      if (!c.last || t > c.last) c.last = t;
      if (!c.first || t < c.first) c.first = t;
    }
    map.set(k, c);
  }
  return [...map.values()];
}

/* ------------------------------------------------------------------ */
/* Home                                                                 */
/* ------------------------------------------------------------------ */
function renderHome() {
  const now = Date.now();
  const fresh = bookings.filter((b) => b.status === "new");
  const upcoming = bookings.filter((b) => b.status === "approved" && b.appointment_at && new Date(b.appointment_at) > now)
    .sort((a, b) => new Date(a.appointment_at) - new Date(b.appointment_at));
  const [from, to, label] = rangeBounds($("#range").value);
  const inRange = bookings.filter((b) => isAppt(b) && new Date(b.appointment_at) >= from && new Date(b.appointment_at) < to);
  const custs = customers();
  const firstByKey = new Map(custs.map((c) => [c.key, c.first]));
  const keys = new Set(inRange.map(custKey));
  let fresh2 = 0;
  keys.forEach((k) => { const f = firstByKey.get(k); if (f && f >= from && f < to) fresh2++; });
  const revenue = inRange.reduce((s, b) => s + (Number(b.fee) || 0), 0);

  $("#st-new").textContent = fresh.length;
  $("#st-new-sub").textContent = fresh.length ? "waiting for a reply" : "all caught up";
  $("#st-appts").textContent = inRange.length;
  $("#st-appts-sub").textContent = `${label} · ${upcoming.length} upcoming`;
  $("#st-cust").textContent = keys.size;
  $("#st-cust-sub").textContent = `${fresh2} new · ${keys.size - fresh2} returning`;
  $("#st-rev").textContent = money(revenue);
  $("#st-rev-sub").textContent = label;
  const badge = $("#badge-new");
  badge.hidden = !fresh.length; badge.textContent = fresh.length;

  $("#upcoming").innerHTML = upcoming.length
    ? upcoming.slice(0, 6).map((b) => `<li data-open="${esc(b.id)}"><span>${esc(b.name)}<br><small class="muted">${esc(b.service || "")}</small></span><span class="when">${fmtWhen(b.appointment_at)}</span></li>`).join("")
    : `<li class="muted">Nothing booked yet.</li>`;
  $("#newest").innerHTML = fresh.length
    ? fresh.slice(0, 5).map((b) => `<li data-open="${esc(b.id)}"><span>${esc(b.name)}<br><small class="muted">${esc(b.preferred_time || b.service || "")}</small></span><span class="muted">${fmtAgo(b.created_at)}</span></li>`).join("")
    : `<li class="muted">No new requests.</li>`;

  // Appointments per week, last 12 weeks (weeks start Sunday)
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay() - 11 * 7);
  const weeks = Array.from({ length: 12 }, (_, i) => { const s = new Date(start); s.setDate(s.getDate() + i * 7); return { s, value: 0 }; });
  for (const b of bookings) {
    if (!isAppt(b)) continue;
    const i = Math.floor((new Date(b.appointment_at) - start) / (7 * 864e5));
    if (i >= 0 && i < 12) weeks[i].value++;
  }
  drawBars($("#wk-chart"), weeks.map((w, i) => ({
    value: w.value,
    label: i % 3 === 0 || i === 11 ? fmt(w.s, { month: "short", day: "numeric" }) : "",
    title: `Week of ${fmt(w.s, { month: "short", day: "numeric" })}: ${w.value} appointment${w.value === 1 ? "" : "s"}`,
  })), 160);
}

/* ------------------------------------------------------------------ */
/* Bookings table                                                       */
/* ------------------------------------------------------------------ */
function bookingRows() {
  const q = $("#q").value.trim().toLowerCase();
  const from = $("#from").value, to = $("#to").value;
  let rows = bookings.filter((b) => filter === "all" || b.status === filter);
  if (q) rows = rows.filter((b) => [b.name, b.email, b.phone, b.service, b.ref && "#" + b.ref, b.ref].some((v) => v != null && String(v).toLowerCase().includes(q)));
  if (from || to) rows = rows.filter((b) => { const k = dayKey(b.appointment_at || b.created_at); return (!from || k >= from) && (!to || k <= to); });
  const when = (b) => new Date(b.appointment_at || b.created_at).getTime();
  if (filter === "new") rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  else if (filter === "approved") rows.sort((a, b) => when(a) - when(b));
  else rows.sort((a, b) => when(b) - when(a));
  return rows;
}

function renderBookings() {
  $$("#filters .chip").forEach((c) => {
    const f = c.dataset.f, n = f === "all" ? bookings.length : bookings.filter((b) => b.status === f).length;
    c.textContent = (f === "all" ? "All" : statusLabel[f]) + (n ? ` (${n})` : "");
    c.classList.toggle("is-on", f === filter);
  });
  $("#clear-filters").hidden = !($("#q").value || $("#from").value || $("#to").value);
  const rows = bookingRows();
  $("#b-rows").innerHTML = rows.map((b) => {
    const appt = !!b.appointment_at;
    const date = appt ? fmtDate(b.appointment_at) : `<span class="muted">Asked ${fmtAgo(b.created_at)}</span>`;
    const time = appt ? fmtTime(b.appointment_at) : `<span class="muted">${esc(b.preferred_time || "Any time")}</span>`;
    const contact = b.phone || b.email || "";
    return `<tr data-open="${esc(b.id)}" tabindex="0">
      <td class="muted" data-l="#">${b.ref != null ? esc(b.ref) : ""}</td>
      <td data-l="Date">${date}</td>
      <td data-l="Time">${time}</td>
      <td data-l="Customer"><b>${esc(b.name)}</b>${contact ? `<small>${esc(contact)}</small>` : ""}</td>
      <td data-l="Service">${esc(b.service || "Not given")}</td>
      <td class="num" data-l="Fee">${b.fee != null ? money(b.fee) : '<span class="muted">–</span>'}</td>
      <td data-l="Status"><span class="pill pill--${esc(b.status)}">${statusLabel[b.status] || esc(b.status)}</span></td>
    </tr>`;
  }).join("");
  const empty = $("#b-empty");
  empty.hidden = !!rows.length;
  empty.textContent = $("#q").value || $("#from").value || $("#to").value ? "Nothing matches your search." : `No ${filter === "all" ? "" : statusLabel[filter].toLowerCase() + " "}bookings.`;
}

/* ------------------------------------------------------------------ */
/* Customers                                                            */
/* ------------------------------------------------------------------ */
function renderCustomers() {
  const q = $("#cq").value.trim().toLowerCase();
  let list = customers().sort((a, b) => (b.last || 0) - (a.last || 0) || String(a.name).localeCompare(b.name));
  $("#c-count").textContent = list.length ? `(${list.length})` : "";
  if (q) list = list.filter((c) => [c.name, c.email, c.phone].some((v) => v && String(v).toLowerCase().includes(q)));
  $("#c-rows").innerHTML = list.map((c) => `<tr data-cust="${esc(c.key)}" tabindex="0">
      <td data-l="Name"><b>${esc(c.name)}</b></td>
      <td data-l="Phone">${c.phone ? esc(c.phone) : '<span class="muted nil">–</span>'}</td>
      <td data-l="Email">${c.email ? esc(c.email) : '<span class="muted nil">–</span>'}</td>
      <td class="num" data-l="Bookings">${c.count}</td>
      <td data-l="Last appointment">${c.last ? fmtDate(c.last) : '<span class="muted">None yet</span>'}</td>
      <td class="num" data-l="Total">${c.total ? money(c.total) : '<span class="muted nil">–</span>'}</td>
    </tr>`).join("");
  $("#c-empty").hidden = !!list.length;
  $("#cust-names").innerHTML = customers().map((c) => `<option value="${esc(c.name)}"></option>`).join("");
}

/* ------------------------------------------------------------------ */
/* Calendar                                                             */
/* ------------------------------------------------------------------ */
function renderCalendar() {
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  $("#cal-title").textContent = calMonth.toLocaleDateString("en-CA", { month: "long", year: "numeric" });
  const byDay = new Map();
  for (const b of bookings) {
    if (!isAppt(b)) continue;
    const k = dayKey(b.appointment_at);
    (byDay.get(k) || byDay.set(k, []).get(k)).push(b);
  }
  byDay.forEach((list) => list.sort((a, b) => new Date(a.appointment_at) - new Date(b.appointment_at)));
  const today = localKey(new Date());
  if (!calDay) calDay = today;
  const first = new Date(y, m, 1), startOffset = first.getDay();
  const weeksNeeded = Math.ceil((startOffset + new Date(y, m + 1, 0).getDate()) / 7);
  let html = "";
  for (let i = 0; i < weeksNeeded * 7; i++) {
    const d = new Date(y, m, 1 - startOffset + i), k = localKey(d);
    const list = byDay.get(k) || [];
    const cls = ["cal__day", d.getMonth() !== m && "is-other", k === today && "is-today", k === calDay && "is-sel"].filter(Boolean).join(" ");
    html += `<button type="button" class="${cls}" data-day="${k}" aria-label="${d.toDateString()}, ${list.length} appointment${list.length === 1 ? "" : "s"}">
      <span class="cal__n">${d.getDate()}</span>
      <span class="cal__evs">${list.slice(0, 3).map((b) => `<i class="cal__ev cal__ev--${esc(b.status)}">${esc(fmtTime(b.appointment_at).replace(":00", "").replace(" ", ""))} ${esc(String(b.name).split(" ")[0])}</i>`).join("")}${list.length > 3 ? `<i class="cal__more">+${list.length - 3} more</i>` : ""}</span>
      ${list.length ? `<span class="cal__dots">${"<i></i>".repeat(Math.min(list.length, 3))}</span>` : ""}
    </button>`;
  }
  $("#cal").innerHTML = html;
  const sel = new Date(calDay + "T12:00:00");
  $("#day-title").textContent = calDay === today ? "Today" : sel.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" });
  const list = byDay.get(calDay) || [];
  $("#day-list").innerHTML = list.length
    ? list.map((b) => `<li data-open="${esc(b.id)}"><span><b class="when">${fmtTime(b.appointment_at)}</b> ${esc(b.name)}<br><small class="muted">${esc(b.service || "")}</small></span><span class="pill pill--${esc(b.status)}">${statusLabel[b.status]}</span></li>`).join("")
    : `<li class="muted">No appointments.</li>`;
}

/* ------------------------------------------------------------------ */
/* Booking details                                                      */
/* ------------------------------------------------------------------ */
function detailHTML(b) {
  const sameCust = bookings.filter((x) => custKey(x) === custKey(b) && isAppt(x)).length;
  return `
    <article class="req" data-id="${esc(b.id)}">
      <div class="req__head">
        <div><div class="req__name">${esc(b.name)}</div>
          <div class="muted small">${b.ref != null ? `#${esc(b.ref)} · ` : ""}${b.source === "website" ? "Requested on the website" : "Added by you"} ${fmtAgo(b.created_at)}${sameCust > 1 ? ` · ${sameCust} appointments` : ""}</div></div>
        <span class="pill pill--${esc(b.status)}">${statusLabel[b.status] || esc(b.status)}</span>
      </div>
      <div class="req__meta">
        ${b.email ? `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ""}
        ${b.phone ? `<a href="${esc(telHref(b.phone))}">${esc(b.phone)}</a>` : ""}
        <span>Service: <b>${esc(b.service || "Not given")}</b></span>
        ${b.preferred_time ? `<span>Prefers: <b>${esc(b.preferred_time)}</b></span>` : ""}
      </div>
      ${b.message ? `<div class="req__msg">${esc(b.message)}</div>` : ""}
      ${b.appointment_at ? `<div class="req__appt">Appointment: ${fmtWhen(b.appointment_at)}${b.emailed_at ? " · client emailed" : ""}</div>` : ""}
      <div class="dlg-when">
        <label class="field"><span>Fee ($)</span><input type="number" min="0" step="5" inputmode="decimal" data-fee value="${b.fee != null ? esc(b.fee) : ""}" placeholder="0"></label>
      </div>
      <label class="field req__notes"><span>Private notes (only you can see these)</span><textarea rows="3" data-notes placeholder="Add a note…">${esc(b.notes || "")}</textarea></label>
      <div class="req__actions">
        ${b.status === "new" ? `<button class="btn btn--primary btn--sm" data-act="approve">Confirm a time</button><button class="btn btn--ghost btn--sm" data-act="decline">Can't make that time</button>` : ""}
        ${b.status === "approved" ? `<button class="btn btn--ghost btn--sm" data-act="approve">Change time</button><button class="btn btn--ghost btn--sm" data-act="done">Mark as done</button>` : ""}
        ${b.status === "declined" || b.status === "done" ? `<button class="btn btn--ghost btn--sm" data-act="reopen">Move back to New</button>` : ""}
        <button class="btn btn--ghost btn--sm" data-act="again">Book again</button>
        <button class="btn btn--danger btn--sm" data-act="delete">Delete</button>
      </div>
    </article>`;
}

function openDetail(id) {
  const b = byId(id); if (!b) return;
  detailId = b.id;
  $("#detail-body").innerHTML = detailHTML(b);
  const dlg = $("#detail");
  if (!dlg.open) dlg.showModal();
}

function refreshDetail() {
  const dlg = $("#detail");
  if (!dlg.open) return;
  const b = byId(detailId);
  if (b) $("#detail-body").innerHTML = detailHTML(b); else dlg.close();
}

/* ------------------------------------------------------------------ */
/* Load + render                                                        */
/* ------------------------------------------------------------------ */
function renderAll() { renderHome(); renderBookings(); renderCustomers(); renderCalendar(); refreshDetail(); }

async function load() {
  try { bookings = await api.list(); } catch (e) { toast("Couldn't load bookings: " + e.message); bookings = []; }
  renderAll();
}

async function loadVisits() {
  try {
    const [stats, src] = await Promise.all([api.stats(30), api.sources(30)]);
    const total = stats.reduce((s, r) => s + Number(r.views), 0);
    const last7 = stats.slice(-7).reduce((s, r) => s + Number(r.views), 0);
    $("#v-total").textContent = total.toLocaleString() + " page views";
    $("#st-visits").textContent = last7.toLocaleString();
    drawBars($("#chart"), stats.map((s, i) => ({
      value: Number(s.views),
      label: i % 5 === 0 || i === stats.length - 1 ? fmt(s.day + "T12:00:00", { month: "short", day: "numeric" }) : "",
      title: `${s.day}: ${s.views} views`,
    })), 220);
    const list = (kind) => {
      const items = src.filter((r) => r.kind === kind);
      const max = Math.max(1, ...items.map((r) => Number(r.views)));
      return items.length ? items.map((r) => `<li><i style="width:${(Number(r.views) / max) * 100}%"></i><span>${esc(r.label === "/" ? "Home page" : r.label)}</span><b>${Number(r.views).toLocaleString()}</b></li>`).join("") : `<li class="muted">No visits yet.</li>`;
    };
    $("#v-pages").innerHTML = list("page");
    $("#v-from").innerHTML = list("from");
  } catch (e) { $("#st-visits").textContent = "–"; }
}

function drawBars(el, data, H) {
  const W = 760, pad = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(4, ...data.map((d) => d.value));
  const step = Math.ceil(max / 4), top = step * 4;
  const bw = (W - pad.l - pad.r) / Math.max(1, data.length);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" style="height:${H}px">`;
  for (let i = 0; i <= 4; i++) {
    const v = step * i;
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(16,58,64,.1)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  data.forEach((d, i) => {
    const x = pad.l + i * bw + bw * 0.18, w = bw * 0.64, last = i === data.length - 1;
    svg += `<rect x="${x}" y="${y(d.value)}" width="${w}" height="${y(0) - y(d.value)}" rx="3" fill="${last ? "#005153" : "#12807c"}" opacity="${last ? 1 : 0.55}"><title>${esc(d.title)}</title></rect>`;
    if (d.label) svg += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${esc(d.label)}</text>`;
  });
  el.innerHTML = svg + "</svg>";
}

/* ------------------------------------------------------------------ */
/* Actions                                                              */
/* ------------------------------------------------------------------ */
function openDialog(b, kind) {
  const dlg = $("#dlg"), f = $("#dlg-form");
  f.reset();
  $(".status", f).textContent = ""; $(".status", f).classList.remove("err");
  const approve = kind === "approve";
  $("#dlg-title").textContent = approve ? (b.appointment_at ? "Change the time" : "Confirm a time") : "Can't make that time";
  $("#dlg-sub").textContent = approve
    ? `${b.name}${b.preferred_time ? ` prefers: ${b.preferred_time}` : ""}.${b.email ? " They'll get a confirmation email." : ""}`
    : `${b.name} will get a friendly email asking for another time.`;
  $(".dlg-when", f).hidden = !approve;
  f.date.required = f.time.required = approve;
  f.send.checked = !!b.email; f.send.disabled = !b.email;
  if (approve && b.appointment_at) {
    f.date.value = dayKey(b.appointment_at);
    f.time.value = fmt(b.appointment_at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
  $("#dlg-ok").textContent = approve ? "Confirm" : (b.email ? "Send" : "Save");
  dlg.returnValue = "";
  dlg.showModal();
  f.onsubmit = async (e) => {
    if (e.submitter && e.submitter.value === "cancel") return;
    e.preventDefault();
    if (approve && (!f.date.value || !f.time.value)) { $(".status", f).textContent = "Pick a date and time."; return; }
    const ok = $("#dlg-ok"); ok.disabled = true;
    try {
      const patch = approve
        ? { status: "approved", appointment_at: new Date(`${f.date.value}T${f.time.value}`).toISOString() }
        : { status: "declined" };
      await api.update(b.id, patch);
      if (f.send.checked && b.email) {
        $(".status", f).textContent = "Sending email…";
        await api.email(b.id, approve ? "approved" : "declined", f.note.value.trim() || undefined);
      }
      dlg.close();
      toast(approve ? (f.send.checked ? "Confirmed and emailed ✓" : "Confirmed ✓") : (f.send.checked ? "Email sent ✓" : "Updated ✓"));
      await load();
    } catch (err) {
      const s = $(".status", f); s.classList.add("err"); s.textContent = "Saved, but the email didn't send: " + err.message;
      await load();
    } finally { ok.disabled = false; }
  };
}

function openNew(prefill = {}) {
  const dlg = $("#new-dlg"), f = $("#new-form");
  f.reset();
  const s = $(".status", f); s.textContent = ""; s.classList.remove("err");
  f.date.value = prefill.date || calDay || localKey(new Date());
  for (const k of ["name", "phone", "email", "service"]) if (prefill[k]) f[k].value = prefill[k];
  f.send.checked = !!prefill.email;
  dlg.showModal();
  setTimeout(() => (prefill.name ? f.time : f.name).focus(), 50);
}

async function saveNew(e) {
  const f = e.target;
  if (e.submitter && e.submitter.value === "cancel") return;
  e.preventDefault();
  const s = $(".status", f);
  if (!f.reportValidity()) return;
  const email = f.email.value.trim();
  const row = {
    name: f.name.value.trim(), phone: f.phone.value.trim() || null, email: email || null,
    service: f.service.value, appointment_at: new Date(`${f.date.value}T${f.time.value}`).toISOString(),
    fee: f.fee.value === "" ? null : Number(f.fee.value), notes: f.notes.value.trim() || null,
    status: new Date(`${f.date.value}T${f.time.value}`) < new Date() ? "done" : "approved", source: "dashboard",
  };
  const ok = $("#new-ok"); ok.disabled = true; s.classList.remove("err"); s.textContent = "Saving…";
  try {
    const saved = await api.insert(row);
    if (f.send.checked && email && row.status === "approved") { s.textContent = "Sending email…"; await api.email(saved.id, "approved"); }
    $("#new-dlg").close();
    toast(f.send.checked && email ? "Booked and emailed ✓" : "Booked ✓");
    calDay = f.date.value;
    await load();
  } catch (err) {
    s.classList.add("err"); s.textContent = "Couldn't save: " + err.message;
  } finally { ok.disabled = false; }
}

function goTab(tab) {
  $$(".tabs [data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === tab)));
  $$(".panel").forEach((p) => (p.hidden = p.dataset.panel !== tab));
  if (tab === "visits") loadVisits();
  window.scrollTo({ top: 0 });
}

function wire() {
  document.addEventListener("click", (e) => {
    const go = e.target.closest(".tabs [data-tab], [data-go]");
    if (go) {
      e.preventDefault();
      if (go.dataset.f) { filter = go.dataset.f; renderBookings(); }
      goTab(go.dataset.tab || go.dataset.go);
      return;
    }
    const nb = e.target.closest("[data-new]");
    if (nb) return openNew();
    const op = e.target.closest("[data-open]");
    if (op) return openDetail(op.dataset.open);
    const cu = e.target.closest("[data-cust]");
    if (cu) {
      const c = customers().find((x) => x.key === cu.dataset.cust);
      if (!c) return;
      $("#q").value = c.email || c.phone || c.name; $("#from").value = $("#to").value = "";
      filter = "all"; renderBookings(); goTab("bookings");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const row = e.target.closest("tr[data-open], tr[data-cust]");
    if (row) row.click();
  });
  $("#range").addEventListener("change", renderHome);
  $("#filters").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (!c) return; filter = c.dataset.f; renderBookings(); });
  ["#q", "#from", "#to"].forEach((s) => $(s).addEventListener("input", renderBookings));
  $("#clear-filters").addEventListener("click", () => { $("#q").value = $("#from").value = $("#to").value = ""; renderBookings(); });
  $("#cq").addEventListener("input", renderCustomers);
  $("#refresh").addEventListener("click", load);

  // Calendar
  $("#cal-prev").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCalendar(); });
  $("#cal-next").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCalendar(); });
  $("#cal-today").addEventListener("click", () => { const d = new Date(); calMonth = new Date(d.getFullYear(), d.getMonth(), 1); calDay = localKey(d); renderCalendar(); });
  $("#cal").addEventListener("click", (e) => {
    const d = e.target.closest("[data-day]"); if (!d) return;
    calDay = d.dataset.day;
    const dt = new Date(calDay + "T12:00:00");
    if (dt.getMonth() !== calMonth.getMonth()) calMonth = new Date(dt.getFullYear(), dt.getMonth(), 1);
    renderCalendar();
  });
  $("#day-add").addEventListener("click", () => openNew({ date: calDay }));

  // New appointment
  $("#new-form").addEventListener("submit", saveNew);
  $("#new-form").name.addEventListener("change", (e) => {
    const c = customers().find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
    if (!c) return;
    const f = $("#new-form");
    if (!f.phone.value && c.phone) f.phone.value = c.phone;
    if (!f.email.value && c.email) { f.email.value = c.email; f.send.checked = true; }
  });

  // Details dialog
  $("#detail-close").addEventListener("click", () => $("#detail").close());
  $("#detail").addEventListener("click", (e) => { if (e.target === $("#detail")) $("#detail").close(); });
  $("#detail-body").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const b = byId(detailId); if (!b) return;
    const act = btn.dataset.act;
    if (act === "approve") return openDialog(b, "approve");
    if (act === "decline") return openDialog(b, "decline");
    if (act === "again") { $("#detail").close(); return openNew({ name: b.name, phone: b.phone, email: b.email, service: b.service }); }
    if (act === "delete" && !confirm(`Delete this booking for ${b.name}? This can't be undone.`)) return;
    try {
      if (act === "delete") { await api.remove(b.id); $("#detail").close(); }
      if (act === "done") await api.update(b.id, { status: "done" });
      if (act === "reopen") await api.update(b.id, { status: "new" });
      toast(act === "delete" ? "Deleted" : "Updated ✓"); await load();
    } catch (err) { toast("Couldn't update: " + err.message); }
  });
  $("#detail-body").addEventListener("change", async (e) => {
    const b = byId(detailId); if (!b) return;
    try {
      if (e.target.matches("[data-notes]")) { await api.update(b.id, { notes: e.target.value.trim() || null }); toast("Note saved ✓"); }
      if (e.target.matches("[data-fee]")) {
        const v = e.target.value === "" ? null : Number(e.target.value);
        if (v != null && !(v >= 0)) return toast("Enter a fee of 0 or more");
        await api.update(b.id, { fee: v }); toast("Fee saved ✓");
      }
      bookings = await api.list(); renderHome(); renderBookings(); renderCustomers(); renderCalendar();
    } catch (err) { toast("Couldn't save: " + err.message); }
  });

  $("#signout").addEventListener("click", () => api.signOut());
  $("#change-pw").addEventListener("click", () => { $("#pw-cancel").hidden = false; show("set-password"); });
  $("#pw-cancel").addEventListener("click", () => { $("#pw-cancel").hidden = true; show("app"); });
  // Copy buttons in the Google tab
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]"); if (!b) return;
    const box = b.parentElement.querySelector("input, textarea");
    try { await navigator.clipboard.writeText(box.value); toast("Copied ✓"); } catch { box.select(); }
  });
  // Profile setup checklist, remembered on this device
  const KEY = "ron-gbp-steps";
  let done = {}; try { done = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch {}
  const boxes = $$("[data-step]");
  const progress = () => { $("#g-progress").textContent = boxes.filter((x) => x.checked).length + " of " + boxes.length + " done"; };
  boxes.forEach((x) => {
    x.checked = !!done[x.dataset.step];
    x.addEventListener("change", () => { done[x.dataset.step] = x.checked; try { localStorage.setItem(KEY, JSON.stringify(done)); } catch {} progress(); });
  });
  progress();
  const review = cfg.googleReviewLink || "";
  $("#review-link").value = review || "Add your Google review link to js/config.js";
  $("#copy-review").addEventListener("click", async () => {
    if (!review) return toast("Add the review link to js/config.js first");
    try { await navigator.clipboard.writeText(review); toast("Link copied ✓"); } catch { $("#review-link").select(); }
  });
}

async function enter(session) {
  const email = session?.user?.email || "";
  $("#hello-name").textContent = cfg.ownerFirstName || (email ? email.split("@")[0] : "there");
  show("app");
  await load();
  loadVisits();
}

/* ------------------------------------------------------------------ */
/* Boot                                                                 */
/* ------------------------------------------------------------------ */
(async () => {
  if (DEMO) { api = demoApi(); wire(); return enter(await api.session()); }
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) return show("setup");
  try { api = await supabaseApi(); } catch (e) { show("setup"); $("#setup p").textContent = "Couldn't reach the database. Check your internet connection and reload."; return; }
  wire();

  let recovering = /type=(recovery|invite)/.test(location.hash);
  api.onAuth((event, session) => {
    if (event === "PASSWORD_RECOVERY") { recovering = true; show("set-password"); }
    if (event === "SIGNED_OUT") show("login");
  });

  const session = await api.session();
  if (recovering && session) show("set-password");
  else if (session) enter(session);
  else show("login");

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, s = $(".status", f);
    s.classList.remove("err"); s.textContent = "Signing in…";
    try { await api.signIn(toEmail(f.email.value), f.password.value); enter(await api.session()); }
    catch { s.classList.add("err"); s.textContent = "That email and password didn't match."; }
  });
  $("#forgot").addEventListener("click", async () => {
    const f = $("#login-form"), s = $(".status", f), email = toEmail(f.email.value);
    if (!email) { s.classList.add("err"); s.textContent = "Type your email first, then tap this again."; return; }
    try { await api.resetPassword(email); s.classList.remove("err"); s.textContent = "Check your email for a link to reset your password."; }
    catch (err) { s.classList.add("err"); s.textContent = err.message; }
  });
  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, s = $(".status", f);
    try { await api.setPassword(f.password.value); history.replaceState(null, "", location.pathname); enter(await api.session()); }
    catch (err) { s.classList.add("err"); s.textContent = err.message; }
  });
})();
