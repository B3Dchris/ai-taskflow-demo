// Families through the real screens: a parent with two kids signs up once, sees the whole family on Me, books them with "who's
// coming?" toggles (no switching), adds a third kid from that kid's invite link, pays once for the family, and the coach sends one
// reminder for brothers and sisters.
// Usage: DATABASE_URL=postgres://.../<something>test node tests/families-ui.js  (wipes that database)
const { chromium, devices } = require("playwright"); const { spawn } = require("child_process"); const path = require("path"); const { Pool } = require("pg");
const { startMailSink } = require("./fixture-gym");
const DB = process.env.DATABASE_URL; if (!DB || !/test/.test(DB)) { console.error("Set DATABASE_URL to a *test* database."); process.exit(2); }
let pass = 0, fail = 0; const fails = []; const ok = (c, m) => { if (c) pass++; else { fail++; fails.push(m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const pool = new Pool({ connectionString: DB });
  await pool.query("drop table if exists payfast_ops, card_checkouts, payfast_flags, assistant_proposals, autopay_charges, autopay, class_skips, plan_breaks, notices, left_owing, packs, pop_files, competitors, competitions, plans, password_resets, payments, attendance, classes, training_logs, progress, sessions, users, gyms cascade");
  const sink = await startMailSink();
  const port = 9500 + Math.floor(Math.random() * 90), URL = `http://localhost:${port}`;
  const srv = spawn("node", [path.resolve(__dirname, "../server.js")], { env: { ...process.env, PORT: String(port), DATABASE_URL: DB, RESEND_API_KEY: "test-key", RESEND_API_URL: sink.url, ANTHROPIC_API_KEY: "" }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 60; i++) { try { await fetch(URL + "/healthz"); break; } catch (e) { await wait(150); } }
  const b = await chromium.launch(); const errs = [];
  const phone = async (name) => { const c = await b.newContext({ ...devices["iPhone 13"] }); await c.addInitScript(() => { if (!localStorage.getItem("rtb.progress")) localStorage.setItem("rtb.progress", JSON.stringify({ settings: { onboarded: true } })); }); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(name + ": " + e.message)); return p; };
  const ev = (p, f, a) => p.evaluate(f, a), toast = (p) => ev(p, () => document.getElementById("toast").textContent), sheet = (p) => ev(p, () => document.getElementById("sheet").innerText);
  const narrow = async (p, label) => ok(await ev(p, () => document.documentElement.scrollWidth <= 390), label + ": no sideways scroll");
  const closeIntro = async (p) => { if (await ev(p, () => S.ui.sheet && S.ui.sheet.k === "onboard")) await p.tap('#sheetbar [data-a="obdone"]'); if (await ev(p, () => S.ui.sheet && S.ui.sheet.k === "welcome")) { await p.tap('#sheetbar [data-a="back"]'); await p.waitForTimeout(200); } };
  const fill = async (p, path, fields) => { await p.goto(URL + path); await p.waitForTimeout(900); for (const [k, v] of Object.entries(fields)) await p.fill(k, v); await p.tap("#sheetbar [type=submit]"); await p.waitForTimeout(1300); };
  const bar = (p) => ev(p, () => { const x = document.querySelector(".forwho"); return x ? x.innerText.replace(/\s+/g, " ").trim() : ""; });
  try {
    const co = await phone("coach");
    await fill(co, "/app/?start=1", { "#a-gym": "Family BJJ", "#a-name": "Coach Kim", "#a-email": "kim@fam.test", "#a-pass": "coachpass1" }); await closeIntro(co);
    const code = await ev(co, () => API.me.gym.studentCode);
    // The coach's kids, added before anyone's on the app: two share mom's number; a third has a link of his own. A Kids plan for each.
    const ids = await ev(co, async () => {
      const plan = (await api("POST", "/coach/plans", { name: "Kids", priceCents: 50000, period: "month" })).plan.id, out = {};
      for (const [k, n, ph] of [["lerato", "Lerato Dlamini", "082 555 1234"], ["sipho", "Sipho Dlamini", "082 555 1234"], ["kabelo", "Kabelo Dlamini", "083 999 0000"]]) {
        out[k] = (await api("POST", "/coach/students", { name: n, parentName: "Thandi", phone: ph })).id; await api("PATCH", "/coach/students/" + out[k], { planId: plan }); }
      await api("PATCH", "/coach/gym/pay", { holder: "Family BJJ", bank: "FNB", account: "62000000000", branch: "250655", dueDay: 1 });
      await api("POST", "/classes", { title: "Kids BJJ", startsAt: new Date(Date.now() + 2 * 864e5).toISOString(), durationMin: 60, capacity: 10 });
      out.claim = new URL((await api("POST", `/coach/students/${out.kabelo}/claim-link`)).url).search;
      out.claimL = new URL((await api("POST", `/coach/students/${out.lerato}/claim-link`)).url).search; return out; });

    // ---- A kid's invite link, signed out: the form says who it's for and asks for the parent's name.
    const peek = await phone("peek"); await peek.goto(URL + "/app/" + ids.claim); await peek.waitForTimeout(1200);
    ok(await ev(peek, () => /Signing up for\s+Kabelo Dlamini/.test(document.getElementById("a-joining").innerText) && /Your name \(parent\)/.test(document.querySelector("#sheet label.f").innerText)), "a kid's link says 'Signing up for Kabelo' and asks for 'Your name (parent)'");
    await peek.context().close();

    // ---- Mom signs up with Lerato's invite link: asked once about Sipho, whom the coach added with the same number.
    // (The gym's own link with her number would make a new account and link nobody: see tests/security.js.)
    const mom = await phone("mom");
    await fill(mom, "/app/" + ids.claimL, { "#a-name": "Thandi Dlamini", "#a-email": "thandi@fam.test", "#a-pass": "thandipass1" });
    let t = await sheet(mom);
    ok(/Signing up for Lerato/.test(t) && /Lerato Dlamini/.test(t) && /Sipho Dlamini/.test(t) && await ev(mom, () => document.querySelectorAll("#kidsform [name=kid]:checked").length === 2), "one question about the kids with her number, both ticked: " + t.slice(0, 200));
    await narrow(mom, "kids question");
    await mom.tap('#sheetbar [data-a="authkids"][data-v="go"]'); await mom.waitForTimeout(1500); await closeIntro(mom);
    ok(!(await bar(mom)) && await ev(mom, () => !document.querySelector('[data-a="famopen"]')), "signed in, there's no 'Booking for' switch at the top any more");
    ok(await ev(mom, () => API.me.family.length === 2 && API.me.account.name === "Thandi Dlamini"), "both kids on one login, the parent's own");

    // ---- Me: the whole family at once. The parent first ("You"), each kid with a fees dot and next class; tapping a kid opens their page here.
    await ev(mom, () => { API.fam = undefined; go("me"); }); await mom.waitForTimeout(1200);
    let strip = await ev(mom, () => { const x = document.getElementById("famstrip"); return x ? { text: x.innerText.replace(/\s+/g, " "), who: [...x.querySelectorAll('[data-a="famperson"] b')].map((b) => b.textContent), dots: [...x.querySelectorAll(".famav .fdot")].map((d) => d.className), top: x.getBoundingClientRect().top } : null; });
    ok(strip && strip.who.join(",") === "You,Lerato,Sipho" && /Your family/i.test(strip.text), "Me starts with Your family: You, Lerato and Sipho: " + JSON.stringify(strip));
    ok(strip && strip.dots.length === 2 && strip.dots.every((d) => /owed/.test(d)) && /R\s?1[\s ]000 due/.test(strip.text) && /Pay/.test(strip.text), "a red dot on each kid who owes, and one family total with Pay: " + JSON.stringify(strip));
    ok(strip && strip.top < 420, "the strip is at the top of Me (" + (strip && Math.round(strip.top)) + "px)");
    ok(await ev(mom, () => !/On this login|Book for/.test(document.getElementById("app").innerText)), "the old 'On this login · Book for' list is gone");
    await narrow(mom, "Me with the family strip");
    await mom.tap(`#famstrip [data-a="famperson"][data-v="${ids.sipho}"]`); await mom.waitForTimeout(500);
    t = await sheet(mom); ok(/Sipho Dlamini/.test(t) && /R\s?500 due/.test(t) && /Nov/.test(t) && /No class booked/.test(t) && await ev(mom, (id) => S.ui.sheet.k === "famperson" && API.me.id !== id, ids.sipho), "tapping Sipho opens his page inside the parent's account (fees, next class), without switching: " + t.slice(0, 200));
    await narrow(mom, "a kid's page");
    await mom.tap('#sheetbar [data-a="famclasses"]'); await mom.waitForTimeout(1200);
    ok(await ev(mom, () => S.ui.tab === "classes"), "Book a class goes to Classes");

    // ---- Booking: "who's coming?" toggles on the class. One tap books Sipho; the app stays on Lerato.
    const day = await ev(mom, () => dayKey(API.classes.find((c) => c.title === "Kids BJJ").startsAt)); await mom.tap(`[data-a="calday"][data-v="${day}"]`); await mom.waitForTimeout(300);
    let tg = await ev(mom, () => [...document.querySelectorAll(".bookcard .famwho .whob")].map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-pressed")));
    ok(tg.join(",") === "Lerato:false,Sipho:false", "the class card has a toggle per kid, none booked: " + JSON.stringify(tg));
    ok(await ev(mom, () => { const f0 = API.me.family; try { API.me.family = [{ id: "p1", name: "Mom Self", here: true, self: true, login: true }, ...f0.filter((x) => !x.self)];
      const k = API.classes.find((c) => c.title === "Kids BJJ"), a = API.classes.find((c) => c.kind !== "private" && !kidsClass(c));
      const ids = (c) => [...new DOMParser().parseFromString(famWho({ ...c, fam: [] }), "text/html").querySelectorAll(".whob")].map((b) => b.dataset.who);
      return !ids(k).includes("p1") && ids(k).length >= 1 && (!a || ids(a).includes("p1")); } finally { API.me.family = f0; } }), "a parent who trains isn't offered on a kids class, but is on an adults class");
    ok(await ev(mom, () => [...document.querySelectorAll(".bookcard .whob")].every((b) => b.getBoundingClientRect().height >= 44)), "the toggles are big enough to tap (44px)");
    await mom.tap(`.bookcard .whob[data-who="${ids.sipho}"]`); await mom.waitForTimeout(1500);
    ok(/Sipho is booked/.test(await toast(mom)) && await ev(mom, (id) => document.querySelector(`.bookcard .whob[data-who="${id}"]`).getAttribute("aria-pressed") === "true", ids.sipho), "one tap: 'Sipho is booked', and his toggle is on");
    ok(await ev(mom, (id) => API.me.id === id, ids.lerato), "the app is still on Lerato (no switch)");
    const att = await ev(co, async () => { const c = (await api("GET", "/classes")).classes.find((x) => x.title === "Kids BJJ"); return (await api("GET", "/coach/classes/" + c.id)).attendees.map((a) => a.name); });
    ok(att.length === 1 && att[0] === "Sipho Dlamini", "the coach sees Sipho booked: " + JSON.stringify(att));
    ok(await ev(mom, () => /Booked/i.test(document.getElementById("fambooked").innerText) && /Kids BJJ\s*·\s*Sipho/.test(document.getElementById("fambooked").innerText)), "Classes lists the family's bookings together: 'Kids BJJ · Sipho'");
    // The same toggles in the class's sheet; booking Lerato too.
    await ev(mom, () => bookSheet(API.classes.find((c) => c.title === "Kids BJJ").id)); await mom.waitForTimeout(400);
    ok(/Who's coming\?/i.test(await sheet(mom)) && await ev(mom, () => document.querySelectorAll("#famcoming .whob").length === 2), "the class sheet asks Who's coming?, with the same toggles");
    await mom.tap(`#famcoming .whob[data-who="${ids.lerato}"]`); await mom.waitForTimeout(1500);
    ok(await ev(mom, () => [...document.querySelectorAll("#famcoming .whob")].every((b) => b.getAttribute("aria-pressed") === "true")), "both kids are on now");
    await narrow(mom, "class sheet with who's coming");
    await ev(mom, () => { hideSheet(); go("map"); }); await mom.waitForTimeout(1200);
    t = await ev(mom, () => (document.querySelector(".mapstrip .scls") || {}).innerText || "");
    ok(/Kids BJJ/.test(t) && /Lerato, Sipho/.test(t), "the Map's class line names who's going: " + t);
    // Cancelling one is one tap too.
    await ev(mom, () => go("classes")); await mom.waitForTimeout(900); await mom.tap(`[data-a="calday"][data-v="${day}"]`); await mom.waitForTimeout(300);
    await mom.tap(`.bookcard .whob[data-who="${ids.lerato}"]`); await mom.waitForTimeout(1500);
    ok(/Lerato's booking is cancelled/.test(await toast(mom)), "tapping Lerato again cancels hers: " + (await toast(mom)));
    // Each kid's own training: their map and journal, picked from their page (the one thing that's still per person).
    await ev(mom, (id) => { go("me"); famPersonSheet(id); }, ids.sipho); await mom.waitForTimeout(500);
    await mom.tap(`#sheet [data-a="famswitch"][data-v="${ids.sipho}"]`); await mom.waitForTimeout(1500);
    ok(/Sipho's map and journal/.test(await toast(mom)) && await ev(mom, (id) => API.me.id === id, ids.sipho), "'Show Sipho's map and journal' shows his");
    ok(await ev(mom, () => addSession({ id: "sipho-log", date: todayK(), mins: 60, notes: "Sipho trained" })) === true, "Sipho's journal entry is saved to his account");
    await ev(mom, (id) => famPersonSheet(id), ids.lerato); await mom.waitForTimeout(400); await mom.tap(`#sheet [data-a="famswitch"][data-v="${ids.lerato}"]`); await mom.waitForTimeout(1500);
    ok(await ev(mom, () => !S.sessions.some((s) => s.id === "sipho-log")), "back on Lerato's, his journal isn't hers");
    const coachView = await ev(co, async () => (await api("GET", "/coach/roster")).people.filter((p) => /Dlamini/.test(p.name)).map((p) => [p.name, p.parentName, p.offline]));
    ok(coachView.length === 3 && coachView.filter((x) => x[1] === "Thandi Dlamini" && !x[2]).length === 2, "the coach sees each kid on their own, with the parent: " + JSON.stringify(coachView));

    // ---- Kabelo's invite link opened while signed in: one tap adds him, and the app stays where it was.
    await mom.goto(URL + "/app/" + ids.claim); await mom.waitForTimeout(1600);
    t = await sheet(mom); ok(/Add Kabelo to your login\?/.test(t), "a kid's link opened while signed in offers to add him: " + t.slice(0, 120));
    await mom.tap('#sheetbar [data-a="kidclaim"]'); await mom.waitForTimeout(2000);
    ok(await ev(mom, (id) => API.me.family.length === 3 && API.me.id === id, ids.lerato) && /Kabelo is on your login/.test(await toast(mom)), "Kabelo is on the login, and the app didn't turn into his");
    await ev(mom, () => { API.fam = undefined; go("me"); }); await mom.waitForTimeout(1200);
    ok(await ev(mom, () => [...document.querySelectorAll('#famstrip [data-a="famperson"] b')].map((b) => b.textContent).join(",") === "You,Lerato,Sipho,Kabelo"), "and he's in the family strip");
    await narrow(mom, "family strip with three kids");

    // ---- One family Pay: one total, who and which months it covers, one Pay. The Map's red chip opens the same sheet.
    await ev(mom, async () => { API.pay = undefined; await loadPay(); go("map"); }); await mom.waitForTimeout(1200);
    t = await ev(mom, () => (document.getElementById("duechip") || {}).innerText || "");
    ok(/R\s?1[\s ]500 due · Pay/.test(t), "the Map's chip has the family total: " + t);
    await mom.tap("#duechip"); await mom.waitForTimeout(600);
    t = await ev(mom, () => (document.getElementById("payfamily") || {}).innerText || "");
    ok(/Lerato/.test(t) && /Sipho/.test(t) && /Kabelo/.test(t) && (t.match(/Nov/g) || []).length === 3 && /Family total:?\s*R\s?1[\s ]500/.test(t) && /One payment covers everyone/.test(t), "the family Pay sheet: who, which months, one total: " + t);
    ok(await ev(mom, () => S.ui.sheet.k === "mypay" && /Family fees/.test(document.querySelector("#sheet .sheettitle").innerText) && !document.querySelector("#sheet .feedots")), "titled Family fees, without one person's month dots");
    ok(await ev(mom, () => Number(document.getElementById("mypop-amt").value) === 1500), "the proof amount starts at the family total");
    await narrow(mom, "family Pay sheet");
    await ev(mom, () => { hideSheet(); go("me"); }); await mom.waitForTimeout(800); await mom.tap("#famfee"); await mom.waitForTimeout(600);
    ok(await ev(mom, () => S.ui.sheet && S.ui.sheet.k === "mypay" && !!document.getElementById("payfamily")), "the strip's Pay opens the same sheet");
    await ev(mom, () => hideSheet());

    // ---- The coach's Money: one WhatsApp reminder for brothers and sisters, with one total and a line per kid.
    await ev(co, async () => { await coachLoad("roster"); COACH.money = null; COACH.moneyView = "month"; COACH.moneyFilter = "owing"; coachGo("money"); }); await co.waitForTimeout(1500);
    const rem = await ev(co, () => [...document.querySelectorAll(".mrow")].filter((r) => /Dlamini/.test(r.innerText)).map((r) => { const a = r.querySelector("a.wa"); return { name: r.querySelector(".nm") ? r.querySelector(".nm").innerText : r.innerText.split("\n")[0], text: a ? decodeURIComponent(new URL(a.href).searchParams.get("text") || "") : null, line: r.innerText }; }));
    const withBtn = rem.filter((x) => x.text), fam = withBtn[0];
    ok(withBtn.length === 1, "one Remind for the three kids on mom's login (Kabelo too, though the coach had another number for him): " + JSON.stringify(rem.map((x) => [x.name, !!x.text])));
    ok(fam && /^Hi Thandi/.test(fam.text) && /R\s?1[\s ]500 is due for your kids/.test(fam.text) && /Lerato: R\s?500/.test(fam.text) && /Sipho: R\s?500/.test(fam.text) && /Kabelo: R\s?500/.test(fam.text) && (fam.text.match(/JF[A-Z0-9]+/g) || []).length === 3, "the family reminder has one total, a line and a reference per kid: " + (fam && fam.text));
    ok(rem.filter((x) => /one reminder with Kabelo/.test(x.line)).length === 2, "the other kids' rows say they're in that reminder");
    await narrow(co, "Money with families");

    // ---- A family payment recorded for Lerato pays Sipho too, with Undo.
    await ev(co, (id) => paySheet(id), ids.lerato); await co.waitForTimeout(400); await co.fill("#p-amt", "1000"); await co.dispatchEvent("#p-amt", "change"); await co.waitForTimeout(900);
    t = await ev(co, () => document.getElementById("p-for-hint").innerText);
    ok(/R\s?500 for Lerato's Nov/.test(t) && /R\s?500 to Sipho/.test(t) && /Pick a month to keep it all on Lerato/.test(t), "before saving, the For line says R500 is for Lerato and R500 goes to Sipho: " + t);
    await co.tap("#sheetbar [type=submit]"); await co.waitForTimeout(1500);
    t = await toast(co); ok(/R\s?500 went to Sipho/.test(t), "recording R1 000 for Lerato says the rest went to Sipho: " + t);
    const owed = await ev(co, () => Object.fromEntries(COACH.money.students.filter((s) => /Lerato|Sipho/.test(s.name)).map((s) => [s.name.split(" ")[0], s.owedCents])));
    ok(owed.Lerato === 0 && owed.Sipho === 0, "and both are paid: " + JSON.stringify(owed));
    await ev(mom, async () => { await loadPay(); myPaySheet(); }); await mom.waitForTimeout(400);
    ok(await ev(mom, () => /Kabelo/.test((document.getElementById("payfamily") || {}).innerText || "") || !document.getElementById("payfamily")), "the parent's Pay sheet updates");
    // Recent payments: both lines say they're part of the family payment, and Undo split works long after the toast.
    await ev(co, async () => { hideSheet(); await coachLoad(); COACH.moneyView = "payments"; coachGo("money"); }); await co.waitForTimeout(900);
    const famRows = await ev(co, () => [...document.querySelectorAll(".sess")].filter((r) => /Part of a family payment of R\s?1[\s ]000/.test(r.innerText)).map((r) => r.innerText.split("\n")[0]));
    ok(famRows.length === 2 && famRows.some((x) => /Lerato/.test(x)) && famRows.some((x) => /Sipho/.test(x)), "Recent payments show 'Part of a family payment of R1 000' on Lerato's and Sipho's lines: " + JSON.stringify(famRows));
    await ev(co, () => { const r = [...document.querySelectorAll(".sess")].find((x) => /Sipho/.test(x.innerText) && /family payment/.test(x.innerText)); r.querySelector('[data-a="payunsplit"]').click(); }); await co.waitForTimeout(1200);
    ok(/all on one kid again/.test(await toast(co)) && await ev(co, async () => (await api("GET", "/coach/money")).students.find((s) => /Sipho/.test(s.name)).owedCents === 50000), "Undo split from Sipho's line puts it back on Lerato");
    // Deleting the account names the kids who stay at the gym.
    t = await ev(mom, () => { S.ui.delOpen = true; const h = accountSection(); S.ui.delOpen = false; return h; });
    ok(/Lerato, Sipho and Kabelo stay members of the gym/.test(t), "the delete text says the kids stay members: " + (t.match(/permanently[^<]*/) || [""])[0]);

    // ---- Mom opens another kid's link signed out: her email has an account, so she signs in and adds him there.
    const nal = await ev(co, async () => { const id = (await api("POST", "/coach/students", { name: "Naledi Dlamini", parentName: "Thandi", phone: "084 000 1111" })).id; return { id, claim: new URL((await api("POST", `/coach/students/${id}/claim-link`)).url).search }; });
    const mom3 = await phone("mom3");
    await fill(mom3, "/app/" + nal.claim, { "#a-name": "Thandi Dlamini", "#a-email": "thandi@fam.test", "#a-pass": "thandipass1" });
    t = await sheet(mom3);
    ok(/Sign in to add Naledi/.test(await toast(mom3)) && /Sign in to add\s+Naledi Dlamini\s+to your login/.test(t) && await ev(mom3, () => document.getElementById("a-email").value === "thandi@fam.test"), "signing up with her email says 'Sign in to add Naledi', and switches to Sign in: " + t.slice(0, 160) + " | " + (await toast(mom3)));
    await mom3.fill("#a-pass", "thandipass1"); await mom3.tap("#sheetbar [type=submit]"); await mom3.waitForTimeout(1600);
    t = await sheet(mom3);
    ok(/Signed in as Thandi Dlamini/.test(await toast(mom3)) || /Add Naledi to your login\?/.test(t), "the welcome uses the parent's name");
    ok(/Add Naledi to your login\?/.test(t), "and Naledi is offered right away: " + t.slice(0, 120));
    await mom3.tap('#sheetbar [data-a="kidclaim"]'); await mom3.waitForTimeout(1500);
    ok(await ev(mom3, () => API.me.family.length === 4 && !/Naledi/.test(API.me.name)), "one tap adds Naledi to her login (the app stays where it was)");
    await mom3.context().close();

    // ---- The coach can unlink a kid from a login.
    await ev(co, async (id) => { await coachLoad("roster"); await studentSheet(id); }, nal.id); await co.waitForTimeout(800);
    ok(/On Lerato Dlamini's login/.test(await sheet(co)), "a kid's page says whose login they're on");
    await co.tap('#sheet [data-a="unlinkask"]'); await co.waitForTimeout(400); await co.tap('#sheetbar [data-a="unlinkyes"]'); await co.waitForTimeout(1500);
    ok(await ev(co, async (id) => (await api("GET", "/coach/roster")).people.find((p) => p.id === id).offline, nal.id), "'Unlink from this login' puts her back as not on the app");
    ok(!errs.length, "no script errors: " + errs.join(" | "));
  } catch (e) { fail++; fails.push("CRASH " + (e.stack || e)); }
  await b.close(); srv.kill(); sink.close(); await pool.end().catch(() => {});
  console.log(`families-ui: ${pass} passed, ${fail} failed`); fails.forEach((f) => console.log("  FAIL", f));
  process.exit(fail ? 1 : 0);
})();
