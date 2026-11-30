/* RON Family Agape Counselling: dashboard
   Talks to Supabase (login, bookings, visit stats) and the
   send-booking-email Edge Function. Add ?demo to the URL to preview
   with sample data, without signing in. */

import { practiceApi, practiceDemo, setupPractice } from "./practice.js";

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
  let rows = [
    { id: "1", created_at: new Date(now - 2 * H).toISOString(), name: "Grace Mensah", email: "grace@example.com", phone: "(647) 555-0142", service: "Relationship / Couples Counselling", preferred_time: "Thursday evening", message: "My husband and I would like to talk to someone together.", status: "new" },
    { id: "2", created_at: new Date(now - 9 * H).toISOString(), name: "Daniel Okafor", email: "daniel@example.com", phone: null, service: "Workplace Issues", preferred_time: "Saturday", message: null, status: "new" },
    { id: "3", created_at: new Date(now - 30 * H).toISOString(), name: "Ama Boateng", email: "ama@example.com", phone: "(905) 555-0187", service: "Parenting", preferred_time: "Tuesday evening", message: "Looking for support with my teenager.", status: "approved", appointment_at: at(2, 18, 30), emailed_at: new Date(now - 20 * H).toISOString() },
    { id: "4", created_at: new Date(now - 3 * D).toISOString(), name: "Samuel Asante", email: "sam@example.com", phone: null, service: "Not sure yet", preferred_time: "Any time", message: null, status: "approved", appointment_at: at(4, 11), emailed_at: new Date(now - 2 * D).toISOString() },
    { id: "5", created_at: new Date(now - 6 * D).toISOString(), name: "Linda K.", email: "linda@example.com", phone: null, service: "Anxiety", preferred_time: "Friday evening", message: null, status: "done", appointment_at: at(-1, 17, 30) },
  ];
  const seed = [14, 9, 12, 18, 11, 7, 15, 21, 16, 13, 19, 24, 17, 12, 20, 26, 22, 18, 15, 23, 28, 25, 19, 22, 30, 27, 24, 31, 29, 34];
  return {
    async session() { return { user: { email: "rosemond@ronagapecounselling.com" } }; },
    async signIn() {}, async signOut() { location.search = ""; },
    async list() { return rows.map((r) => ({ ...r })); },
    async update(id, patch) { rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r)); },
    async remove(id) { rows = rows.filter((r) => r.id !== id); },
    async stats(days) { return seed.slice(-days).map((v, i) => ({ day: new Date(now - (days - 1 - i) * D).toISOString().slice(0, 10), views: v })); },
    async sources() {
      return [["page", "/", 412], ["page", "/privacy.html", 18], ["page", "/book-appointment/", 9],
        ["from", "Direct / typed in", 201], ["from", "www.google.com", 164], ["from", "l.instagram.com", 41], ["from", "www.facebook.com", 33]]
        .map(([kind, label, views]) => ({ kind, label, views }));
    },
    async email() { await new Promise((r) => setTimeout(r, 400)); },
    onAuth() {}, async resetPassword() {}, async setPassword() {},
    practice: practiceDemo(),
  };
}

async function supabaseApi() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  const must = ({ data, error }) => { if (error) throw error; return data; };
  return {
    sb,
    practice: practiceApi(sb),
    async session() { return must(await sb.auth.getSession()).session; },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); location.reload(); },
    async resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    async setPassword(password) { must(await sb.auth.updateUser({ password })); },
    onAuth(cb) { sb.auth.onAuthStateChange((event, session) => cb(event, session)); },
    async list() { return must(await sb.from("bookings").select("*").order("created_at", { ascending: false }).limit(500)); },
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
/* State + rendering                                                    */
/* ------------------------------------------------------------------ */
let bookings = [];
let filter = "new";
let practice = null;

const statusLabel = { new: "New", approved: "Approved", declined: "Declined", done: "Done" };

function renderHome() {
  const now = Date.now();
  const fresh = bookings.filter((b) => b.status === "new");
  const names = Object.fromEntries((practice ? practice.clients : []).map((c) => [c.id, c.name]));
  const upcoming = (practice ? practice.appts : []).filter((a) => a.status === "scheduled" && new Date(a.starts_at) > now)
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  $("#st-new").textContent = fresh.length;
  $("#st-up").textContent = upcoming.length;
  const badge = $("#badge-new");
  badge.hidden = !fresh.length; badge.textContent = fresh.length;
  $("#upcoming").innerHTML = upcoming.length
    ? upcoming.slice(0, 6).map((a) => `<li><span>${esc(names[a.client_id] || "Client")}<br><small class="muted">${esc(a.service_name || "")}</small></span><span class="when">${fmtWhen(a.starts_at)}</span></li>`).join("")
    : `<li class="muted">Nothing booked yet.</li>`;
  $("#newest").innerHTML = fresh.length
    ? fresh.slice(0, 5).map((b) => `<li><span>${esc(b.name)}<br><small class="muted">${esc(b.preferred_time || "")}</small></span><span class="muted">${fmtAgo(b.created_at)}</span></li>`).join("")
    : `<li class="muted">No new requests.</li>`;
}

function renderRequests() {
  const rows = bookings.filter((b) => filter === "all" || b.status === filter);
  $$("#filters .chip").forEach((c) => {
    const f = c.dataset.f, n = f === "all" ? bookings.length : bookings.filter((b) => b.status === f).length;
    c.textContent = (f === "all" ? "All" : statusLabel[f]) + (n ? ` (${n})` : "");
    c.classList.toggle("is-on", f === filter);
  });
  $("#req-list").innerHTML = rows.length ? rows.map((b) => `
    <article class="req" data-id="${esc(b.id)}">
      <div class="req__head">
        <div><div class="req__name">${esc(b.name)}</div><div class="muted small">Requested ${fmtAgo(b.created_at)}</div></div>
        <span class="pill pill--${esc(b.status)}">${statusLabel[b.status] || esc(b.status)}</span>
      </div>
      <div class="req__meta">
        <a href="mailto:${esc(b.email)}">${esc(b.email)}</a>
        ${b.phone ? `<a href="tel:${esc(b.phone.replace(/[^\d+]/g, ""))}">${esc(b.phone)}</a>` : ""}
        <span>Interested in: <b>${esc(b.service || "Not given")}</b></span>
        <span>Prefers: <b>${esc(b.preferred_time || "Any time")}</b></span>
      </div>
      ${b.message ? `<div class="req__msg">${esc(b.message)}</div>` : ""}
      ${b.appointment_at ? `<div class="req__appt">Appointment: ${fmtWhen(b.appointment_at)}${b.emailed_at ? " · client emailed" : ""}</div>` : ""}
      <label class="field req__notes"><span>Private notes (only you can see these)</span><textarea rows="2" data-notes placeholder="Add a note…">${esc(b.notes || "")}</textarea></label>
      <div class="req__actions">
        ${b.status === "new" ? `<button class="btn btn--primary btn--sm" data-act="approve">Confirm a time</button><button class="btn btn--ghost btn--sm" data-act="decline">Can't make that time</button>` : ""}
        ${b.status === "approved" ? `<button class="btn btn--ghost btn--sm" data-act="approve">Change time</button><button class="btn btn--ghost btn--sm" data-act="done">Mark as done</button>` : ""}
        ${b.status === "declined" || b.status === "done" ? `<button class="btn btn--ghost btn--sm" data-act="reopen">Move back to New</button>` : ""}
        <button class="btn btn--danger btn--sm" data-act="delete">Delete</button>
      </div>
    </article>`).join("") : `<div class="card empty">No ${filter === "all" ? "" : statusLabel[filter].toLowerCase() + " "}requests.</div>`;
}

async function load() {
  try { bookings = await api.list(); } catch (e) { toast("Couldn't load requests: " + e.message); bookings = []; }
  renderRequests();
  if (practice) await practice.load(); else renderHome();
}

async function loadVisits() {
  try {
    const [stats, src] = await Promise.all([api.stats(30), api.sources(30)]);
    const total = stats.reduce((s, r) => s + Number(r.views), 0);
    const last7 = stats.slice(-7).reduce((s, r) => s + Number(r.views), 0);
    $("#v-total").textContent = total.toLocaleString() + " page views";
    $("#st-visits").textContent = last7.toLocaleString();
    drawChart(stats);
    const list = (kind) => {
      const items = src.filter((r) => r.kind === kind);
      const max = Math.max(1, ...items.map((r) => Number(r.views)));
      return items.length ? items.map((r) => `<li><i style="width:${(Number(r.views) / max) * 100}%"></i><span>${esc(r.label === "/" ? "Home page" : r.label)}</span><b>${Number(r.views).toLocaleString()}</b></li>`).join("") : `<li class="muted">No visits yet.</li>`;
    };
    $("#v-pages").innerHTML = list("page");
    $("#v-from").innerHTML = list("from");
  } catch (e) { $("#st-visits").textContent = "–"; }
}

function drawChart(stats) {
  const W = 760, H = 220, pad = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(4, ...stats.map((s) => Number(s.views)));
  const step = Math.ceil(max / 4);
  const top = step * 4;
  const bw = (W - pad.l - pad.r) / stats.length;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (let i = 0; i <= 4; i++) {
    const v = step * i;
    svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(16,58,64,.1)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  stats.forEach((s, i) => {
    const v = Number(s.views), x = pad.l + i * bw + bw * 0.18, w = bw * 0.64;
    const last = i === stats.length - 1;
    svg += `<rect x="${x}" y="${y(v)}" width="${w}" height="${y(0) - y(v)}" rx="3" fill="${last ? "#005153" : "#12807c"}" opacity="${last ? 1 : 0.55}"><title>${s.day}: ${v} views</title></rect>`;
    if (i % 5 === 0 || last) svg += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${fmt(s.day + "T12:00:00", { month: "short", day: "numeric" })}</text>`;
  });
  $("#chart").innerHTML = svg + "</svg>";
}

/* ------------------------------------------------------------------ */
/* Actions                                                              */
/* ------------------------------------------------------------------ */
function openDialog(b, kind) {
  const dlg = $("#dlg"), f = $("#dlg-form");
  f.reset();
  $(".status", f).textContent = "";
  const approve = kind === "approve";
  $("#dlg-title").textContent = approve ? "Confirm a time" : "Can't make that time";
  $("#dlg-sub").textContent = approve
    ? `${b.name} prefers: ${b.preferred_time || "any time"}. They'll get a confirmation email.`
    : `${b.name} will get a friendly email asking for another time.`;
  $(".dlg-when", f).hidden = !approve;
  f.date.required = f.time.required = approve;
  if (approve && b.appointment_at) {
    const d = new Date(b.appointment_at);
    f.date.value = fmt(d, { year: "numeric", month: "2-digit", day: "2-digit" });
    f.time.value = fmt(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
  $("#dlg-ok").textContent = approve ? "Confirm" : "Send";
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
      if (f.send.checked) {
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

function wire() {
  practice = setupPractice({ api, toast, onChange: renderHome });
  $$(".tabs [data-tab], [data-go]").forEach((b) => b.addEventListener("click", () => {
    const tab = b.dataset.tab || b.dataset.go;
    $$(".tabs [data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === tab)));
    $$(".panel").forEach((p) => (p.hidden = p.dataset.panel !== tab));
    if (tab === "visits") loadVisits();
    if (tab === "calendar" && practice) practice.renderCalendar();
    $(`.tabs [data-tab="${tab}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
    window.scrollTo({ top: 0 });
  }));
  $("#filters").addEventListener("click", (e) => { const c = e.target.closest(".chip"); if (!c) return; filter = c.dataset.f; renderRequests(); });
  // Menu arrows (phones/tablets, where the menu scrolls sideways)
  const nav = $("#nav");
  const arrows = () => {
    $("#nav-prev").classList.toggle("is-off", nav.scrollLeft <= 4);
    $("#nav-next").classList.toggle("is-off", nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4);
  };
  $("#nav-prev").addEventListener("click", () => nav.scrollBy({ left: -Math.max(160, nav.clientWidth * 0.7), behavior: "smooth" }));
  $("#nav-next").addEventListener("click", () => nav.scrollBy({ left: Math.max(160, nav.clientWidth * 0.7), behavior: "smooth" }));
  nav.addEventListener("scroll", arrows, { passive: true });
  nav.addEventListener("wheel", (e) => {
    if (nav.scrollWidth > nav.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { nav.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  window.addEventListener("resize", arrows);
  setTimeout(arrows, 50);
  $("#refresh").addEventListener("click", load);
  $("#req-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const card = btn.closest(".req"), b = bookings.find((x) => String(x.id) === card.dataset.id);
    const act = btn.dataset.act;
    if (act === "approve") return openDialog(b, "approve");
    if (act === "decline") return openDialog(b, "decline");
    if (act === "delete" && !confirm(`Delete the request from ${b.name}? This can't be undone.`)) return;
    try {
      if (act === "delete") await api.remove(b.id);
      if (act === "done") await api.update(b.id, { status: "done" });
      if (act === "reopen") await api.update(b.id, { status: "new" });
      toast("Updated ✓"); await load();
    } catch (err) { toast("Couldn't update: " + err.message); }
  });
  $("#req-list").addEventListener("change", async (e) => {
    if (!e.target.matches("[data-notes]")) return;
    const id = e.target.closest(".req").dataset.id;
    try { await api.update(id, { notes: e.target.value.trim() || null }); toast("Note saved ✓"); }
    catch (err) { toast("Couldn't save note: " + err.message); }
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
}

async function enter(session) {
  const email = session?.user?.email || "";
  $("#hello-name").textContent = cfg.ownerFirstName || (email ? email.split("@")[0] : "there");
  show("app");
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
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
