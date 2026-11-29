// Supabase Edge Function: send-booking-email
// Sends the client a confirmation (or "let's find another time") email
// when Rosemond approves or declines a request in the dashboard.
//
// Secrets to set (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY  your Resend API key
//   FROM_EMAIL      e.g. RON Counselling <bookings@ronagapecounselling.com>
//   REPLY_TO        e.g. rosemond@ronagapecounselling.com
// SUPABASE_URL and SUPABASE_ANON_KEY are provided automatically.

import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

const PHONE = "(416) 779-9784";

function wrap(title: string, inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#f8f4ed;font-family:Arial,Helvetica,sans-serif;color:#132a2d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#005153;padding:22px 28px;color:#ffffff;font-size:18px;font-weight:bold">RON Family Agape Counselling</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 14px;font-size:22px;color:#005153">${title}</h1>
${inner}
<p style="margin:24px 0 0;font-size:15px;line-height:1.6">Warmly,<br>Rosemond Owusu Nyarko, RSW</p>
</td></tr>
<tr><td style="padding:16px 28px;background:#efe5d6;font-size:12px;line-height:1.5;color:#56696b">
If you are in crisis, call 911 or call or text 9-8-8 any time. This mailbox is not monitored around the clock.
</td></tr></table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return json({ error: "Not allowed" }, 403);

  let payload: { booking_id?: string; kind?: string; note?: string };
  try { payload = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const { booking_id, kind } = payload;
  if (!booking_id || (kind !== "approved" && kind !== "declined")) return json({ error: "Bad request" }, 400);

  const { data: b, error } = await supabase.from("bookings").select("*").eq("id", booking_id).single();
  if (error || !b) return json({ error: "Booking not found" }, 404);
  if (!b.email) return json({ error: "This client has no email address" }, 400);

  const first = esc(String(b.name).split(" ")[0]);
  const note = payload.note ? `<p style="font-size:15px;line-height:1.6">${esc(payload.note)}</p>` : "";
  let subject: string, html: string;

  if (kind === "approved") {
    if (!b.appointment_at) return json({ error: "Pick a date and time first" }, 400);
    const when = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
    }).format(new Date(b.appointment_at));
    // Requests from the website are free consultations; times added in the dashboard are regular appointments.
    const what = b.source === "dashboard" ? "appointment" : "free consultation";
    subject = `Your ${what} is confirmed: ${when}`;
    html = wrap(`Your ${what} is confirmed`, `
<p style="font-size:15px;line-height:1.6">Hi ${first},</p>
<p style="font-size:15px;line-height:1.6">Thank you for reaching out. Your ${what} is booked for:</p>
<p style="font-size:18px;font-weight:bold;background:#e1f0ec;border-radius:10px;padding:14px 16px;margin:16px 0">${esc(when)} (Toronto time)</p>
${note}
<p style="font-size:15px;line-height:1.6">If you need to change the time, just reply to this email or call ${PHONE}.</p>`);
  } else {
    subject = "About your consultation request";
    html = wrap("Let's find a time that works", `
<p style="font-size:15px;line-height:1.6">Hi ${first},</p>
<p style="font-size:15px;line-height:1.6">Thank you for reaching out. I'm not able to offer the time you requested, but I would still love to talk.</p>
${note}
<p style="font-size:15px;line-height:1.6">Please reply to this email with a few times that suit you, or call ${PHONE} during opening hours.</p>`);
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("FROM_EMAIL"),
      to: [b.email],
      reply_to: Deno.env.get("REPLY_TO") || undefined,
      subject,
      html,
    }),
  });
  if (!res.ok) return json({ error: "Email failed", detail: await res.text() }, 502);

  await supabase.from("bookings").update({ emailed_at: new Date().toISOString() }).eq("id", booking_id);
  return json({ ok: true });
});
