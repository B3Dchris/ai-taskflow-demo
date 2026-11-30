/* ============ ACCOUNTS, SYNC, CLASSES AND THE COACH DASHBOARD (website only) ============ */
const API={on:false,me:null,classes:null,classesAt:0,status:{}};
const COACH={view:"home",roster:null,classes:null,payments:null,loading:false,q:""};
// key: one per opened form, so the server adds it once even if it arrives twice (formKey below).
async function api(method,url,body,key){
  const h=method==="GET"?{}:{"content-type":"application/json","x-jf":"1"};if(key)h["x-jf-key"]=key;
  // The preview of a gym outreach built (see previewInit): reads carry its link; a change asks them to claim it instead.
  const pv=!!API.preview&&!PV_FREE.test(url);
  if(pv){if(method!=="GET"){pvAsk();const err=new Error("Claim your gym first. It's free.");err.status=403;err.preview=true;throw err}h["x-jf-preview"]=API.preview.token}
  if(API.support)h["x-jf-support"]=API.support.id; // support mode: the server refuses anything once it has ended (never runs it as you)
  let r;try{r=await fetch("/api"+url,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),credentials:"same-origin"})}
  catch(e){const err=new Error("No signal right now. Try again when you're back online.");err.offline=true;throw err}
  let j={};try{j=await r.json()}catch(e){}
  // Signed out while using the app: sign in on top of what's open, then send this again.
  if(r.status===401&&j.signedOut&&API.me&&!url.startsWith("/auth/"))return reauth().then(()=>api(method,url,body,key));
  if(pv&&j.previewGone){pvExit();render()}
  if(j.supportEnded&&API.support)supEnded(j.error);
  if(j.supportOther){toast(j.error);setTimeout(()=>location.reload(),1500)}
  if(!r.ok){const err=new Error(j.error||"Something went wrong. Try again.");err.status=r.status;err.data=j;throw err}
  return j;
}
// Where they first came from (utm tags, a Google Ads click, the site that linked here): the website saves it in this browser
// (server.js, SRC_TAG) and it goes with their sign-up only, so JitsFlow can see which ads and links bring people.
const signupSrc=()=>{try{const s=JSON.parse(localStorage.getItem("jf.src")||"null");return s&&typeof s==="object"&&Date.now()-s.t<30*864e5?s:undefined}catch(e){return undefined}};
const formKey=f=>f.dataset.key||(f.dataset.key=Date.now().toString(36)+Math.random().toString(36).slice(2,8));
/* Signed out while using the app (the session ended, or they signed out on another device): the sign-in sheet opens on top of
   whatever was open. Once they're back in, the form comes back as it was and what they were saving is sent again. */
let REAUTH=null;
function reauth(){if(REAUTH)return REAUTH.p;const sh=document.getElementById("sheet"),sb=document.getElementById("sheetbar");let ok,no;
  REAUTH={p:new Promise((a,b)=>{ok=a;no=b}),keep:sh.hidden?null:{sheet:[...sh.childNodes],bar:[...sb.childNodes],ui:S.ui.sheet,stack:S.ui.stack}};REAUTH.ok=ok;REAUTH.no=no;
  S.ui.authMode="login";authSheet();return REAUTH.p}
function reauthDone(ok){const R=REAUTH;if(!R)return;REAUTH=null;
  if(R.keep){const sh=document.getElementById("sheet"),sb=document.getElementById("sheetbar");sh.replaceChildren(...R.keep.sheet);sb.replaceChildren(...R.keep.bar);S.ui.sheet=R.keep.ui;S.ui.stack=R.keep.stack}
  else{hideSheet();render()}
  if(ok)R.ok();else{const e=new Error("Sign in to save this.");e.status=401;R.no(e)}}
const isCoach=()=>!!(API.me&&API.me.role==="coach"&&API.me.gym);
// The head coach is the only coach who sees money: the Money tab, fees, plans and payments.
const isHead=()=>isCoach()&&!!API.me.gym.head;
const money=(c,cur)=>{try{return new Intl.NumberFormat("en-ZA",{style:"currency",currency:cur||"ZAR",maximumFractionDigits:c%100?2:0}).format((c||0)/100)}catch(e){return "R "+((c||0)/100).toFixed(2)}};
const fmtWhen=iso=>{try{const d=new Date(iso);return d.toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"})+" · "+d.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}catch(e){return iso}};
const joinURL=c=>location.origin+"/app/?join="+encodeURIComponent(c);
function readinessFor(m,belt){let s=0,w=0;TECH.forEach(t=>{if(t.p==="plus"||beltOf(t)!==belt)return;const k=t.p==="core"?2:1;w+=k;s+=k*Math.min(4,Number((m||{})[t.id])||0)/4});return w?Math.round(100*s/w):0}
function areasFor(m,belt){return AREAS.map(a=>{const ts=TECH.filter(t=>t.p!=="plus"&&beltOf(t)===belt&&a.f(t));return {n:a.n,f:a.f,pct:ts.length?Math.round(100*ts.reduce((x,t)=>x+Math.min(4,Number((m||{})[t.id])||0),0)/(ts.length*4)):0,count:ts.length}}).filter(a=>a.count)}
const goalOf=p=>RANK[p.goal]?p.goal:({white:"blue",blue:"purple",purple:"brown",brown:"black",black:"black"})[p.belt]||"blue";
const beltChip=(b,st)=>`<span class="beltchip" style="--bc:${BCOL[b]||"#F4F4F0"}"><i></i>${esc((b||"white")[0].toUpperCase()+(b||"white").slice(1))}${st?` · ${st} stripe${st>1?"s":""}`:""}</span>`;

/* ----- sign-in state and sync ----- */
async function acctInit(){
  if(inClaude()||!/^https?:$/.test(location.protocol)){API.checked=true;return}
  try{const j=await api("GET","/me");API.on=true;API.me=j.me;api("GET","/status").then(x=>{API.status=x}).catch(()=>{});
    if(API.me&&API.me.support){API.support=API.me.support;supStart()}
    else if(API.me)await startSync();else if(lsGet("rtb.owner")){if(pendingLogs().size){S.ui.authMode="login";S.ui.deep=true;setTimeout(()=>{authSheet();toast("Sign in to send the sessions saved on this phone to your account.")},50)}else wipeLocal();S.mode="local"}} // signed out elsewhere or session expired: don't leave their data on the phone (unless it hasn't reached the account yet)
  catch(e){API.on=false}
  API.checked=true; // who's signed in is known now (the Map waits for it to pick where it opens)
  const qs=new URLSearchParams(location.search),want=qs.has("signin")?"login":qs.has("start")?"gym":null;
  // Into support mode (/app/?support=1, a fresh load as the gym's head coach), and back out (/app/?dash=1: the team's dashboard again).
  if(qs.has("dash")||qs.has("support")){try{const k=new URLSearchParams(location.search);k.delete("dash");k.delete("support");history.replaceState(null,"",location.pathname+(k.toString()?"?"+k:"")+location.hash)}catch(e){}
    if(qs.get("dash")==="1"&&API.me&&API.me.admin&&!API.support){S.ui.deep=true;setTimeout(dashOpen,80)}}
  S.ui.deep=["signin","start","join","claim","reset","claimgym","gym"].some(k=>qs.has(k)); // invite and sign-in links skip the "How are you using JitsFlow?" screen
  if(want){try{history.replaceState(null,"",location.pathname+location.hash)}catch(e){}
    if(API.on&&!API.me){S.ui.authMode=want;setTimeout(authSheet,50)}else if(!API.on)setTimeout(()=>toast("Sign-in isn't switched on for this site yet."),400)}
  const rt=qs.get("reset");
  if(rt){try{history.replaceState(null,"",location.pathname+location.hash)}catch(e){}
    if(API.on){S.ui.authMode="reset";S.ui.resetTok=rt;setTimeout(authSheet,50)}}
  // The link in a "confirm your email" email: confirmed in the background, whoever (if anyone) is signed in on this phone.
  const vt=qs.get("verify");
  if(vt){try{const k=new URLSearchParams(location.search);k.delete("verify");history.replaceState(null,"",location.pathname+(k.toString()?"?"+k:"")+location.hash)}catch(e){}
    if(API.on)api("POST","/auth/verify",{token:vt}).then(j=>{if(j.me)API.me=j.me;render();toast("Your email is confirmed. Thanks!")}).catch(e=>toast(e.message))}
  const cl=qs.get("claim");if(cl)S.ui.claim=cl;
  // A gym owner's "Claim <gym>" button on their preview page: sign up (or, signed in without a gym, one tap) and the gym is theirs.
  // The gym outreach built for them (the email's link, and the older preview page's Claim button): the app opens as a preview of it.
  const cg=qs.get("gym")||qs.get("claimgym");if(cg){try{history.replaceState(null,"",location.pathname)}catch(e){}if(API.on)setTimeout(()=>previewInit(cg),50);else setTimeout(()=>toast("Sign-in isn't switched on for this site yet."),400)}
  // A fee reminder's "Pay now" button (/app/?pay=1): Me, with the Pay sheet open once they're signed in (signed out: Me after sign-in).
  if(qs.get("pay")==="1"){try{const k=new URLSearchParams(location.search);k.delete("pay");history.replaceState(null,"",location.pathname+(k.toString()?"?"+k:"")+"#me")}catch(e){}
    const openPay=async n=>{if(!API.me){if(n<30)setTimeout(()=>openPay(n+1),400);return}if(isCoach()||!API.me.gym)return;if(!API.pay)await loadPay();if(API.pay){go("me");myPaySheet()}};setTimeout(()=>openPay(0),300)}
  // Back from PayFast, or from Paystack (which adds its reference: asked about straight away, see psBack)
  const paid=qs.get("paid"),bill=qs.get("billing"),ap=qs.get("autopay"),pref=qs.get("reference")||qs.get("trxref");
  if(paid||bill||ap){try{const k=new URLSearchParams(location.search);["paid","billing","autopay","reference","trxref"].forEach(x=>k.delete(x));history.replaceState(null,"",location.pathname+(k.toString()?"?"+k:"")+location.hash)}catch(e){}
    if(pref&&paid==="card")setTimeout(()=>psBack(pref,ap==="on"),300);
    else if(paid==="cancel")setTimeout(()=>psCancelled(pref),300);
    else if(ap==="on")setTimeout(()=>{toast("Card saved. Your fees are paid automatically from now on. You'll get a receipt each time.");setTimeout(()=>loadPay().then(render),8000)},400);
    else if(paid==="card")setTimeout(()=>{toast("Thanks! Your payment shows as paid once PayFast confirms it, usually within a minute.");setTimeout(()=>loadPay().then(render),8000)},400);
    if(bill==="done")setTimeout(()=>{toast("Card saved with PayFast. Thanks!");COACH.bill=undefined;setTimeout(render,6000)},400);
    if(bill==="cancel")setTimeout(()=>toast("No card added. You can add one any time under Gym."),400)}
  const q=qs.get("join");
  if(q){try{history.replaceState(null,"",location.pathname+location.hash)}catch(e){}
    if(API.on&&!API.me){S.ui.authMode="register";S.ui.authCode=q.toUpperCase();S.ui.authGym=null;
      api("GET","/gyms/by-code/"+encodeURIComponent(S.ui.authCode)+(S.ui.claim?"?claim="+encodeURIComponent(S.ui.claim):"")).then(j=>{S.ui.authGym=j.gym&&j.gym.name;S.ui.authKid=j.gym&&j.gym.kid||""}).catch(()=>{}).finally(()=>setTimeout(authSheet,50))}
    // A kid's own invite link, opened by a parent who's signed in: one tap adds the kid to their login.
    else if(API.me&&S.ui.claim&&!isCoach()){const c=q.toUpperCase();api("GET","/gyms/by-code/"+encodeURIComponent(c)+"?claim="+encodeURIComponent(S.ui.claim)).then(j=>{if(j.gym&&j.gym.kid)kidAddSheet(j.gym.kid,j.gym.name);else if(!API.me.gym){S.ui.joinCode=c;joinSheet()}
      else if(j.gym&&j.gym.id!==API.me.gym.id){S.ui.joinCode=c;moveSheet(j.gym.name)}else toast("That invite link was used already. You're in "+API.me.gym.name+".")}).catch(()=>{})}
    else if(API.me&&!API.me.gym){S.ui.joinCode=q.toUpperCase();setTimeout(joinSheet,50)}
    else if(API.me&&!isCoach()){const c=q.toUpperCase();api("GET","/gyms/by-code/"+encodeURIComponent(c)).then(j=>{if(j.gym&&j.gym.id!==API.me.gym.id){S.ui.joinCode=c;moveSheet(j.gym.name)}}).catch(()=>{})}}
  render();
}
let apTimer=null,apDirty=false;
/* Whose data is on this phone? "rtb.owner" holds the account id once someone signs in here.
   - Data that belongs to a different account is cleared before this account's data loads.
   - Data from before anyone signed in is only carried into an account that's being created now (adopt).
   - Signing out clears the phone; the data stays in the account. */
function wipeLocal(){S.progress=blankProgress();S.sessions=[];try{["rtb.progress","rtb.sessions","rtb.owner","rtb.pending"].forEach(k=>localStorage.removeItem(k))}catch(e){}}
async function startSync(opts){
  opts=opts||{};S.mode="api";setSync("Saved to your account","db");
  const owner=lsGet("rtb.owner"),mine=String(API.me.id);
  const foreign=!!owner&&String(owner)!==mine,adopt=!owner&&!!opts.adopt;
  if(foreign||(!owner&&!adopt))wipeLocal();
  try{
    const [p,l]=await Promise.all([api("GET","/progress"),api("GET","/logs")]);
    if(p.data){S.progress=normalize(p.data)}else{if(!adopt)S.progress=blankProgress();await api("PUT","/progress",{data:clone(S.progress)})}
    lsSet("rtb.progress",S.progress);
    const have=new Set(l.logs.map(x=>x.id));const extra=adopt?S.sessions.filter(x=>x&&x.id&&!have.has(x.id)):[];
    for(const s of extra.slice(0,200)){try{await api("PUT","/logs/"+encodeURIComponent(s.id),{data:s})}catch(e){}}
    // Sessions saved on this phone without signal stay (the phone's copy is the newest) and are sent now.
    const pend=pendingLogs(),waiting=foreign?[]:S.sessions.filter(x=>x&&pend.has(x.id));
    S.sessions=[...waiting,...l.logs.filter(x=>!pend.has(x.id)),...extra];lsSet("rtb.sessions",S.sessions);lsSet("rtb.owner",mine);
    flushLogs();setTimeout(()=>autoLog(true),300);
  }catch(e){setSync("Saved on this device","err");toast("Couldn't reach your account. Changes are kept on this device for now.");if(!foreign)lsSet("rtb.owner",mine)}
}
function apiSaveProgress(){clearTimeout(apTimer);apTimer=setTimeout(async()=>{apTimer=null;try{await api("PUT","/progress",{data:clone(S.progress)});apDirty=false;if(S.syncState==="err")setSync("Saved to your account","db")}catch(e){apDirty=true;setSync("Offline: saved on this device","err")}},700)}
let flushing=false;
async function flushLogs(){if(S.mode!=="api"||!API.me||flushing)return;flushing=true;let left=0;
  for(const id of pendingLogs()){const s=S.sessions.find(x=>x.id===id);if(!s){setPending(id,false);continue}
    try{await api("PUT","/logs/"+encodeURIComponent(id),{data:s});setPending(id,false)}catch(e){if(e.offline||e.status>=500){left++;break}setPending(id,false)}}
  flushing=false;if(!left&&!apDirty&&S.syncState==="err")setSync("Saved to your account","db")}
addEventListener("online",()=>{if(S.mode==="api"&&apDirty)apiSaveProgress();flushLogs()});
/* An app left open (on the home screen for days) asks, when it comes back into view and at most every 3 hours, whether a new
   version is out. It reloads quietly when nothing is half done (no sheet or form open), else as soon as the sheet closes. */
let verAt=Date.now();
function checkVersion(){if(inClaude()||!window.JF_BUILD||!API.on||Date.now()-verAt<3*3600e3)return;verAt=Date.now();
  api("GET","/status").then(x=>{if(x.build&&x.build!==window.JF_BUILD){API.stale=true;reloadIfIdle()}}).catch(()=>{})}
function reloadIfIdle(){const a=document.activeElement;if(!API.stale||!document.getElementById("sheet").hidden||a&&a.matches("input,textarea,select"))return;API.stale=false;location.reload()}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible")return;checkVersion();flushLogs()});
async function signedIn(me,opts){API.me=me;S.ui.fromHow=false;API.classes=null;API.comps=null;API.mem=undefined;GYM.data=null;await startSync(opts);hideSheet();if(!isCoach())maybeOnboardAfterSync();isCoach()?coachGo("home"):go("home");toast(`Signed in as ${(me.account||me).name}.`)}
// A kid on a parent's login isn't asked the study questions: the parent is there to book and pay for them.
function maybeOnboardAfterSync(){S.ui.obChecked=false;if(API.support)return;const f=API.me&&API.me.family;if(S.ui.claim&&S.ui.authKid)return; // about to offer the kid whose link they opened
  if(f&&!(f.find(x=>x.id===API.me.id)||{}).login)return;if(!P().settings.onboarded)maybeOnboard()}
async function signOut(){try{await api("POST","/auth/logout",{})}catch(e){}API.me=null;API.classes=null;API.comps=null;API.mem=undefined;GYM.data=null;COACH.roster=COACH.classes=COACH.payments=COACH.insights=null;COACH.packs=COACH.payInfo=COACH.pf=COACH.bill=undefined;wipeLocal();S.mode="local";setSync("Saved on this device","local");go("home");toast("Signed out. Your progress is saved in your account, not on this phone.")}

/* ----- account sheets ----- */
function authSheet(){
  const m=S.ui.authMode||"login",c=S.ui.authCode||"",kid=m==="register"&&S.ui.claim?S.ui.authKid:"";S.ui.sheet={k:"auth"};S.ui.stack=[];
  if(m==="forgot"||m==="reset")return resetSheet(m);
  if(REAUTH&&m==="login")return openSheet(`${sheetHead("Your account")}<div class="stack-lg"><h1>Sign in again</h1><p>You were signed out. Sign in and you'll carry on where you left off. Nothing you typed is lost.</p>
   <form id="authform" class="stack" novalidate><label class="f">Email<input id="a-email" name="email" type="email" autocomplete="email" required value="${esc(API.me.email||"")}"></label>
    <label class="f">Password<input id="a-pass" name="password" type="password" autocomplete="current-password" minlength="8" required></label>
    <p class="small"><button type="button" class="linkbtn small" data-a="authmode" data-v="forgot">Forgot your password?</button></p></form></div>`,false,{back:"Cancel",act:`<button class="btn primary grow" type="submit" form="authform">Sign in</button>`});
  const CL=S.ui.claimGym&&S.ui.claimInfo,tabs=CL?[["gym","New account"],["login","Sign in to claim"]]:[["login","Sign in"],["register","Create account"],["gym","Start a gym"]];
  openSheet(`${sheetHead("Your account")}<div class="stack-lg"><h1>${CL?`Claim ${esc(S.ui.claimInfo.name)}`:m==="gym"&&S.ui.claimGym&&S.ui.claimInfo?"Claim your gym":m==="gym"?"Start your gym":m==="register"?"Create your account":"Sign in"}</h1>
   ${seg("Account","authmode",tabs,m)}
   ${m==="register"&&S.ui.authGym&&c?`<p class="panel accent small" id="a-joining">Joining <b>${esc(S.ui.authGym)}</b>.${kid?` Signing up for <b>${esc(kid)}</b>.`:""}</p>`:""}
   ${S.ui.claimGym&&S.ui.claimInfo&&m!=="login"?`<div class="panel accent small" id="a-claiming"><div style="display:flex;flex-direction:row;align-items:center;gap:12px">${S.ui.claimInfo.logo?`<img src="${esc(S.ui.claimInfo.logo)}" alt="" style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:#fff;flex:none">`:""}<span>Claiming <b>${esc(S.ui.claimInfo.name)}</b>: ${esc(claimReady(S.ui.claimInfo))} ${S.ui.claimInfo.classes+S.ui.claimInfo.coaches+S.ui.claimInfo.prices>1?"are":"is"} ready. Make your account and it's yours.</span></div></div>
   <ul class="pvlist small">${(S.ui.claimInfo.pitch||[]).slice(0,3).map(t=>`<li>${esc(t)}</li>`).join("")}</ul>`:""}
   ${m==="login"&&S.ui.claimGym&&S.ui.claimInfo?`<p class="panel accent small" id="a-claiming"><span>Sign in to claim <b>${esc(S.ui.claimInfo.name)}</b>.</span></p>`:""}
   ${m==="login"&&S.ui.claim&&S.ui.authKid?`<p class="panel accent small" id="a-joining">Sign in to add <b>${esc(S.ui.authKid)}</b> to your login.</p>`:""}
   <p class="muted">${m==="gym"&&S.ui.claimGym&&S.ui.claimInfo?`You'll be its head coach. ${esc(S.ui.claimInfo.deal||"3 months free, no card needed.")}`:m==="gym"?"For coaches. You'll get an invite link to send your students.":m==="register"?"Save your progress online and use it on any device. Got a code from your coach? Add it to join your gym.":"Pick up where you left off on any device."}</p>
   <form id="authform" class="stack" novalidate>
    ${m==="gym"&&S.ui.claimGym&&S.ui.claimInfo?`<label class="f">Gym name<input id="a-gym" name="gym" autocomplete="organization" required value="${esc(S.ui.claimInfo.name)}"></label>`:m==="gym"?`<label class="f">Gym name<input id="a-gym" name="gym" autocomplete="organization" required></label><label class="f">Your gym's website (optional)<input id="a-site" name="site" type="text" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="url" placeholder="yourgym.co.za"><span class="small muted">We'll read your timetable, prices, coaches and logo while you look around.</span></label>`:""}
    ${m!=="login"?`<label class="f">${kid?"Your name (parent)":"Your name"}<input id="a-name" name="name" autocomplete="name" required></label>`:""}
    <label class="f">Email<input id="a-email" name="email" type="email" autocomplete="email" required value="${esc(CL&&S.ui.claimInfo.email||"")}"></label>
    <label class="f">Password<input id="a-pass" name="password" type="password" autocomplete="${m==="login"?"current-password":"new-password"}" minlength="8" required></label>
    ${CL?betaTick():""}
    ${m==="register"?`<label class="f">Gym code (optional)<input id="a-code" name="code" value="${esc(c)}" autocapitalize="characters" placeholder="From your coach"></label><label class="f">WhatsApp number (optional)<input id="a-wa" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="082 123 4567"><span class="small muted">Only your coaches see it.</span></label>`:""}
    ${m==="login"?`<p class="small"><button type="button" class="linkbtn small" data-a="authmode" data-v="forgot">Forgot your password?</button></p>`:""}
    ${m!=="login"?`<p class="small muted">Your name, email, training log and payments (if your gym uses them) are stored on JitsFlow's server so you and your coach can see them. You can delete your account and data any time in Me.</p>`:""}
   </form></div>`,false,{act:`<button class="btn primary grow" type="submit" form="authform">${m==="gym"&&S.ui.claimGym?"Claim gym":m==="gym"?"Start gym":m==="register"?"Create account":"Sign in"}</button>`});
}
function resetSheet(m){
  const sent=S.ui.resetSent;
  openSheet(`${sheetHead("Your account")}<div class="stack-lg"><h1>${m==="reset"?"Choose a new password":"Reset your password"}</h1>
   ${m==="reset"?`<p class="muted">Pick a new password. You'll be signed out on your other devices.</p>`
     :sent?`<div class="panel accent"><p><b>Check your email.</b> If ${esc(sent)} has a JitsFlow account, a reset link is on its way. It works for 1 hour. Check spam if it isn't there in a few minutes.</p></div>`
     :`<p class="muted">Enter the email you signed up with and we'll send you a link to choose a new password.</p>`}
   <form id="authform" class="stack" novalidate>
    ${m==="reset"?`<label class="f">New password<input id="a-pass" name="password" type="password" autocomplete="new-password" minlength="8" required></label>`
      :`<label class="f">Email<input id="a-email" name="email" type="email" autocomplete="email" required value="${esc(sent||"")}"></label>`}
   </form>
   <p class="small"><button type="button" class="linkbtn" data-a="authmode" data-v="login">Back to sign in</button></p></div>`,false,{act:`<button class="btn primary grow" type="submit" form="authform">${m==="reset"?"Save new password":sent?"Send again":"Send reset link"}</button>`});
}
async function submitAuth(form){
  const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"",m=S.ui.authMode||"login";
  if(m==="forgot"||m==="reset"){const btn=document.querySelector('#sheetbar [type=submit]');if(btn)btn.disabled=true;
    try{if(m==="forgot"){await api("POST","/auth/forgot",{email:v("email")});S.ui.resetSent=v("email").trim();resetSheet("forgot")}
      else{const j=await api("POST","/auth/reset",{token:S.ui.resetTok,password:v("password")});S.ui.resetTok=null;S.ui.authMode="login";await signedIn(j.me);toast("Password changed. You're signed in.")}}
    catch(e){toast(e.message);if(btn)btn.disabled=false}
    return}
  const btn=document.querySelector('#sheetbar [type=submit]');if(btn){btn.disabled=true;btn.textContent="One moment…"}
  try{
    const tz=(()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone}catch(e){return ""}})();
    const claiming=m==="gym"&&S.ui.claimGym,wantBeta=!!(form.querySelector("[name=beta]")||{}).checked;if(S.ui.claimGym)S.ui.wantBeta=wantBeta?{note:""}:null;
    const j=m==="gym"?await api("POST","/auth/start-gym",{gym:v("gym"),name:v("name"),email:v("email"),password:v("password"),timezone:tz,source:signupSrc(),...(claiming?{prospect:S.ui.claimGym}:{})})
      :m==="register"?await api("POST","/auth/register",S.ui.regBody={name:v("name"),email:v("email"),password:v("password"),code:v("code"),phone:v("phone"),claim:S.ui.claim||undefined,source:signupSrc()})
      :await api("POST","/auth/login",{email:v("email"),password:v("password")});
    if(j.ask)return askSheet(j.ask);
    if(API.preview){pvExit();API.me=null} // signed in or claimed: out of the preview, into their own account
    if(REAUTH){if(m==="login"&&String(j.me.id)===String(API.me.id)){API.me=j.me;reauthDone(true);return}reauthDone(false)} // someone else signed in: they get their own account
    jfTrack(m==="login"?"login":"sign_up",{method:"email",role:m==="gym"?"coach":j.me.role,with_gym:!!j.me.gym});
    await signedIn(j.me,{adopt:m!=="login"});
    // Signed in with a kid's invite link in hand (a parent with a login already): offer to add that kid now.
    if(m==="login"&&S.ui.claim&&S.ui.authKid&&!isCoach())kidAddSheet(S.ui.authKid,S.ui.authGym||j.me.gym&&j.me.gym.name||"your gym");
    if(m==="register"&&j.me.gym&&j.me.role==="student"){API.askPlan=true;loadMembership()}
    if(m==="gym"){if(claiming){S.ui.claimGym=null;S.ui.claimInfo=null;jfTrack("claim_gym",{});await betaAfterClaim()}const site=v("site");if(site)await impStart(site);setTimeout(welcomeSheet,250)}
    else if(m==="login"&&S.ui.claimGym&&API.me&&!API.me.gym)claimSheet();
    else if(m==="login"&&S.ui.claimGym&&S.ui.claimInfo&&API.me&&API.me.gym){toast(`You're in ${API.me.gym.name} already. To claim ${S.ui.claimInfo.name}, sign out and claim it with another email.`);S.ui.claimGym=null;S.ui.claimInfo=null}
  }catch(e){toast(e.message);if(btn){btn.disabled=false;btn.textContent=m==="gym"&&S.ui.claimGym?"Claim gym":m==="gym"?"Start gym":m==="register"?"Create account":"Sign in"}
    // A kid's link with an email that has an account already: straight to Sign in, email filled in. Signing in adds the kid.
    if(m==="register"&&S.ui.claim&&/Sign in to add/.test(e.message)){const em=v("email");S.ui.authMode="login";authSheet();const x=document.getElementById("a-email");if(x)x.value=em}}
}
// Signed in without a gym and opened a gym's invite link: offer to join it there and then.
function joinSheet(){const c=S.ui.joinCode;if(!c||!API.me||API.me.gym)return;S.ui.sheet={k:"join"};S.ui.stack=[];
  openSheet(`${sheetHead("Join your gym")}<div class="stack-lg"><h1>Join your gym?</h1><p>You opened an invite link with the gym code <b class="mono">${esc(c)}</b>. Join to book classes and see your membership.</p></div>`,false,
   {act:`<button class="btn grow" data-a="close">Not now</button><button class="btn primary grow" data-a="joingym" data-v="${esc(c)}">Join gym</button>`})}
// Already in a gym and opened another gym's invite link: one tap moves them there (leaving the old gym), with anything still owed shown first.
async function moveSheet(to){if(!API.pay)await loadPay();const p=API.pay,from=esc(API.me.gym.name),owe=myOwed(p);S.ui.sheet={k:"join"};S.ui.stack=[];
  openSheet(`${sheetHead("Change gym")}<div class="stack-lg"><h1>Move from ${from} to ${esc(to)}?</h1>${owe?`<p class="insight warn"><b>You still owe ${money(owe,p.currency)} to ${from}.</b></p>`:""}
   <p>You keep your account, technique library and training log. Your bookings at ${from} are cancelled and its coaches no longer see you.</p></div>`,false,
   {act:`<button class="btn grow" data-a="close">Stay</button><button class="btn primary grow" data-a="joingym" data-v="${esc(S.ui.joinCode)}">Move</button>`})}
async function joinGym(c){try{const j=await api("POST","/me/join",{code:c});API.me=j.me;API.classes=null;API.comps=null;API.mem=undefined;API.pay=undefined;GYM.data=null;S.ui.joinCode="";hideSheet();render();toast("You've joined "+j.me.gym.name+".");
  if(j.me.role==="student"){API.askPlan=true;loadMembership()}}catch(e){toast(e.message)}}
// Signing up with the gym's code when the coach already added them: "Are you Sipho?" links the account to that record.
function askSheet(a){S.ui.sheet={k:"authask"};S.ui.stack=[];
  if(a.kids&&a.kids.length)return kidsAsk(a);
  openSheet(`${sheetHead("Your account")}<div class="stack-lg"><h1>${a.kid?`Signing up for ${esc(a.name)}?`:`Are you ${esc(a.name)}?`}</h1>
   <p>Your coach already has <b>${esc(a.name)}</b> on their list. ${a.kid?"If you're signing up for them":"If that's you"}, we'll link your account to it, so the plan, payments and classes carry over.</p></div>`,false,
   {act:`<button class="btn grow" data-a="authlink" data-v="no">${a.kid?"No":"No, that's not me"}</button><button class="btn primary grow" data-a="authlink" data-v="${esc(a.id)}">${a.kid?`Yes, link ${esc(first(a.name))}`:"Yes, that's me"}</button>`})}
// An invite link whose record the coach has with the same number as some kids: ask once which of them train here. They all go on this
// one login. a.claim: whose link it is (always on). a.id: a member's own link (the parent trains too).
function kidsAsk(a){const me=a.id&&!a.kid,cl=!me&&a.claim,k0=first(a.kids[0].name);
  const box=(n,v,on,lock,label)=>`<label class="row kidpick" style="flex-wrap:nowrap;gap:10px"><input type="checkbox" name="${n}" value="${esc(v)}"${on?" checked":""}${lock?" disabled":""}><span>${label}</span></label>`;
  openSheet(`${sheetHead("Your account")}<form id="kidsform" class="stack-lg" novalidate><h1>${cl?`Signing up for ${esc(k0)}`:me?`Are you ${esc(a.name)}?`:"Which of your kids train here?"}</h1>
    ${me?box("self",a.id,true,!!a.claim,`I'm <b>${esc(a.name)}</b>, and I train here too`):""}
    <p>${cl?`Your coach also has these kids with your number. Which of them train here?`:me?"Your coach also has these kids with your number. Which of them are yours?":"Your coach has these kids with your number. Tick the ones that are yours."}</p>
    <div class="stack" style="gap:8px">${a.kids.map(k=>box("kid",k.id,true,cl&&k.id===a.claim,`<b>${esc(k.name)}</b>`)).join("")}</div>
    <p class="small muted">They all go on this one login: book and pay for everyone in one place.</p></form>`,false,
   {act:`<button class="btn grow" data-a="authkids" data-v="none">${cl?`Just ${esc(k0)}`:me&&a.claim?"Just me":"None of them"}</button><button class="btn primary grow" data-a="authkids" data-v="go">Continue</button>`})}
async function authKids(v){const b=S.ui.regBody,f=document.getElementById("kidsform");if(!b||!f)return authSheet();
  const kids=v==="none"?[]:[...f.querySelectorAll("[name=kid]:checked")].map(x=>x.value),self=f.querySelector("[name=self]"),body={...b,kids};
  if(self)body.link=v!=="none"&&self.checked?self.value:"no";
  document.querySelectorAll("#sheetbar button").forEach(x=>x.disabled=true);
  try{const j=await api("POST","/auth/register",body);S.ui.regBody=null;S.ui.claim=null;jfTrack("sign_up",{method:"email",role:j.me.role,with_gym:!!j.me.gym});await signedIn(j.me,{adopt:true});
    if(kids.length>1||(kids.length&&self))toast(`Signed in. ${kids.length+(self&&self.checked?1:0)} on your login: see them all under Me.`)}
  catch(e){toast(e.message);document.querySelectorAll("#sheetbar button").forEach(x=>x.disabled=false)}}
/* ----- families: one parent login, several kids ----- */
const namesTxt=ns=>{const f=ns.map(first);return f.length>1?f.slice(0,-1).join(", ")+" and "+f[f.length-1]:f[0]||""};
/* A parent's login: the whole family at once. Me starts with a strip (the parent and each kid: fees dot and next class), the class
   list has "who's coming?" toggles, and one Pay covers everyone. Nobody switches the app to a kid to book or pay. Whose map and
   journal show is the one thing that's still per person (their own training): picked from that person's page. */
const isFam=()=>!!(API.me&&API.me.family&&API.me.family.length>1&&!isCoach());
// Who can be booked into this gym's classes together: the parent (if they train here) first, then the kids.
const famHere=()=>isFam()?API.me.family.filter(x=>x.here).sort((a,b)=>(b.self?1:0)-(a.self?1:0)):[];
const famName=x=>x.self?"You":first(x.name);
async function loadFam(){if(!isFam())return;try{API.fam=(await api("GET","/me/family")).family}catch(e){}}
const FEEL={owed:"owes",checking:"payment being checked",paid:"paid up"};
const famPeople=()=>{const f=API.fam,ppl=f?f.people:API.me.family.map(x=>({...x}));const out=ppl.slice().sort((a,b)=>(b.self?1:0)-(a.self?1:0));
  // The login is a kid's own record (the parent signed up for them): the parent still gets a "You" of their own, first.
  if(!out.some(x=>x.self))out.unshift({id:"you",name:(API.me.account||{}).name||"You",self:true,parentOnly:true});return out};
const dayHM=iso=>`${dayKey(iso)===todayK()?"Today":new Date(iso).toLocaleDateString("en-ZA",{weekday:"short"})} ${fmtHM(iso)}`;
function famStrip(){if(!isFam())return "";
  if(API.fam===undefined){API.fam=null;loadFam().then(()=>{if(S.ui.tab==="me"&&!S.ui.sheet)render()})}
  const f=API.fam,cur=f?f.currency:(API.me.gym||{}).currency,ppl=famPeople();
  const av=x=>`<button class="famp" data-a="famperson" data-v="${esc(x.id)}" aria-label="${esc(x.self?"You":x.name)}${x.fee&&FEEL[x.fee]?`, ${FEEL[x.fee]}`:""}${x.next?`, next class ${esc(x.next.title)} ${esc(dayHM(x.next.startsAt))}`:""}">
    <span class="famav${x.self?" you":""}">${esc(initials(x.name))}${x.fee&&x.fee!=="none"?`<i class="fdot ${x.fee}" aria-hidden="true"></i>`:""}</span><b>${esc(famName(x))}</b><small>${x.next?esc(dayHM(x.next.startsAt)):x.self&&!x.here?"":"—"}</small></button>`;
  // Next classes, one line a class with who's going ("Kids BJJ · Lwazi, Ayanda").
  const by={};ppl.forEach(x=>{if(x.next){(by[x.next.id]=by[x.next.id]||{c:x.next,who:[]}).who.push(famName(x))}});
  const nx=Object.values(by).sort((a,b)=>String(a.c.startsAt).localeCompare(String(b.c.startsAt)));
  const owe=f?f.people.filter(x=>x.fee==="owed"):[];
  return `<section class="stack famsec" id="famstrip" aria-label="Your family"><h2 class="label">Your family</h2>
    <div class="famstrip">${ppl.map(av).join("")}<button class="famp" data-a="famadd" aria-label="Add a kid"><span class="famav add" aria-hidden="true">+</span><b>Add</b><small>&nbsp;</small></button></div>
    ${f&&f.totalCents>0?`<button class="famfee" data-a="mypay" id="famfee"><span><b class="mono">${money(f.totalCents,cur)} due</b><span class="small muted">${owe.map(x=>`${esc(famName(x))} · ${esc(monthsTxt(x.months||[]))}`).join(" · ")}</span></span><span class="btn primary sm" aria-hidden="true">Pay</span></button>`:""}
    ${nx.length?`<div class="list famnext">${nx.map(n=>`<button class="famrow" data-a="bookopen" data-v="${esc(n.c.id)}"><b>${esc(n.c.title)}</b><span class="small muted"> · ${esc(n.who.join(", "))}</span><span class="mono small">${esc(dayHM(n.c.startsAt))}</span></button>`).join("")}</div>`:""}</section>`}
// One person's page, inside the parent's account: fees, next class, book, and (their own training) their map and journal.
function famPersonSheet(id){const x=famPeople().find(p=>p.id===id);if(!x)return;S.ui.sheet={k:"famperson",id};S.ui.stack=[];
  const cur=API.fam?API.fam.currency:(API.me.gym||{}).currency,gym=gymName(),acting=API.me.id===x.id;
  const fee=x.fee==="owed"?`<div class="row between" style="flex-wrap:nowrap"><span><b class="mono">${money(x.owedCents,cur)} due</b><br><span class="small muted">${esc(monthsTxt(x.months||[]))}</span></span><button class="btn primary sm" data-a="mypay">Pay</button></div>`
    :x.fee==="checking"?`<p><span class="pill">Payment being checked</span></p>`:x.fee==="paid"?`<p><span class="pill ok">Paid up</span></p>`:"";
  const nx=x.next?`<button class="famrow" data-a="bookopen" data-v="${esc(x.next.id)}"><b>${esc(x.next.title)}</b><span class="small muted">${x.next.waitlisted?" · waiting list":""}</span><span class="mono small">${esc(dayHM(x.next.startsAt))}</span></button>`
    :x.here?`<p class="small muted">No class booked.</p>`:"";
  openSheet(`${sheetHead(x.self?"You":"Your family")}<div class="stack-lg"><div class="row" style="flex-wrap:nowrap;gap:14px"><span class="famav big${x.self?" you":""}" aria-hidden="true">${esc(initials(x.name))}</span>
      <div style="min-width:0"><h1 style="overflow-wrap:anywhere">${esc(x.name)}</h1><p class="small muted" style="margin:0">${x.belt?beltChip(x.belt,x.stripes)+" ":""}${x.plan?esc(x.plan):""}</p></div></div>
    ${fee}${x.here?`<section class="stack"><h2 class="label">Next class</h2>${x.next?`<div class="list famnext">${nx}</div>`:nx}</section>`:""}
    ${x.self&&!x.here&&!x.parentOnly&&API.me.gym?`<p class="small">You don't train at ${esc(gym)} yourself. <button class="linkbtn small" data-a="traintoo">I train too</button></p>`:""}
    ${x.self&&x.parentOnly||x.self&&!x.here?`${kidForm()}`:""}
    ${x.id!=="you"&&!acting?`<button class="linkbtn small" data-a="famswitch" data-v="${esc(x.id)}" style="justify-self:start">${x.self?"Show my map and journal":`Show ${esc(first(x.name))}'s map and journal`}</button>`:x.id!=="you"?`<p class="small muted">${x.self?"Your":esc(first(x.name))+"'s"} map and journal are showing.</p>`:""}</div>`,false,
    x.here?{act:`<button class="btn primary grow" data-a="famclasses">Book a class</button>`}:undefined)}
function famAddSheet(){S.ui.sheet={k:"famadd"};S.ui.stack=[];openSheet(`${sheetHead("Your family")}<div class="stack-lg"><h1>Add a kid</h1>${kidForm()}</div>`)}
const kidForm=()=>API.me&&API.me.gym&&!isCoach()?`<form id="kidform" class="stack" style="gap:6px" novalidate><label class="f">Add a kid who trains at ${esc(API.me.gym.name)}<span class="row" style="flex-wrap:nowrap"><input id="k-name" name="kid" autocomplete="off" placeholder="Their name" style="flex:1"><button class="btn" type="submit">Add</button></span></label>${learnMore("They go on your login.","If your coach already has them, they're linked, not added twice.")}</form>`:"";
// Before the app switches to someone else, what's saved on this phone goes to the account it belongs to.
async function sendFirst(){if(apTimer||apDirty){clearTimeout(apTimer);apTimer=null;try{await api("PUT","/progress",{data:clone(S.progress)});apDirty=false}catch(e){toast("No signal right now. Try again when you're back online.");return false}}
  await flushLogs();if(pendingLogs().size){toast("Your journal isn't sent yet. Try again when you have signal.");return false}return true}
async function switched(me){API.me=me;API.classes=null;API.comps=null;API.mem=undefined;API.pay=undefined;API.notices=undefined;API.fam=undefined;API.usual=[];GYM.data=null;hideSheet();await startSync();render()}
// Whose map and journal this phone shows (a family's own training is each person's own). Booking and paying never need it.
async function famSwitch(id){if(!API.me||id===API.me.id)return hideSheet();if(!(await sendFirst()))return;
  try{const j=await api("POST","/me/as",{id});await switched(j.me);toast(`${API.me.family&&API.me.family.find(x=>x.id===id&&x.self)?"Your":first(j.me.name)+"'s"} map and journal.`)}catch(e){toast(e.message)}}
// Adding a kid keeps the app on who it was on (the server moves the session to the new kid: moved back here), unless the parent
// doesn't train (they come off the members list, and the app shows the kid's).
async function keepOn(was,j){if(!j.parentOnly&&was&&j.me.id!==was&&(j.me.family||[]).some(x=>x.id===was&&x.inGym)){try{return (await api("POST","/me/as",{id:was})).me}catch(e){}}return j.me}
async function addKid(f){const n=f.querySelector("[name=kid]").value.trim();if(!n)return toast("Type your kid's name.");if(!(await sendFirst()))return;
  try{const was=API.me.id,j=await api("POST","/me/kids",{name:n},formKey(f));await switched(await keepOn(was,j));API.askPlan=true;loadMembership();
    if(j.parentOnly)toast(`${first(j.kid.name)} is on your login. You're off the members list yourself, since you don't train.`,{label:"I train too",fn:trainToo});
    else toast(`${first(j.kid.name)} is on your login.`)}catch(e){toast(e.message)}}
async function trainToo(){try{const j=await api("POST","/me/train",{});API.me=j.me;API.fam=undefined;hideSheet();render();toast(`You're on ${j.me.gym?j.me.gym.name:"the gym"}'s members list too.`)}catch(e){toast(e.message)}}
// A kid's invite link opened while signed in.
function kidAddSheet(kid,gym){S.ui.sheet={k:"join"};S.ui.stack=[];
  openSheet(`${sheetHead("Add your kid")}<div class="stack-lg"><h1>Add ${esc(first(kid))} to your login?</h1><p>This is ${esc(kid)}'s invite link for <b>${esc(gym)}</b>. Add them and you can book, pay and keep a journal for them here, without another email.</p></div>`,false,
   {act:`<button class="btn grow" data-a="close">Not now</button><button class="btn primary grow" data-a="kidclaim">Add ${esc(first(kid))}</button>`})}
async function kidClaim(btn){if(btn)btn.disabled=true;if(!(await sendFirst())){if(btn)btn.disabled=false;return}
  try{const was=API.me.id,j=await api("POST","/me/kids",{claim:S.ui.claim});S.ui.claim=null;await switched(await keepOn(was,j));toast(`${first(j.kid.name)} is on your login.`)}catch(e){toast(e.message);if(btn)btn.disabled=false}}
async function authLink(v){const b=S.ui.regBody;if(!b)return authSheet();document.querySelectorAll('#sheetbar button').forEach(x=>x.disabled=true);
  try{const j=await api("POST","/auth/register",{...b,link:v});S.ui.regBody=null;jfTrack("sign_up",{method:"email",role:j.me.role,with_gym:!!j.me.gym});await signedIn(j.me,{adopt:true})}
  catch(e){toast(e.message);document.querySelectorAll('#sheetbar button').forEach(x=>x.disabled=false)}}
// Coaches (their gym's emails go out once it's confirmed) and the JitsFlow team (the team tools open once it's confirmed) are asked,
// gently, to confirm their email. Members aren't: nothing they do needs it.
function verifyLine(){const me=API.me;if(!me||me.emailVerified||!(me.adminVerify||me.role==="coach"))return "";
  return `<div class="insight" id="verifyline"><p class="small">${me.adminVerify?"<b>Verify your email to open the team tools.</b> ":"<b>Confirm your email</b> so your gym can email your members (invites and messages). "}We'll send a link: one tap and you're done.</p><button class="btn sm" data-a="verifysend">Send the link</button></div>`}
// A gym email waiting on the coach's email check: one tap sends the link. WhatsApp works as before meanwhile.
function verifySheet(msg){S.ui.sheet={k:"verify"};S.ui.stack=[];
  openSheet(`${sheetHead("Confirm your email")}<div class="stack-lg"><h1>Confirm your email</h1><p>${esc(msg)}</p><p class="small muted">The link goes to ${esc((API.me.account||API.me).email||"your email")}.</p></div>`,false,
   {act:`<button class="btn grow" data-a="close">Not now</button><button class="btn primary grow" data-a="verifysend">Send the link</button>`})}
async function verifySend(){try{const j=await api("POST","/me/verify-email",{});if(S.ui.sheet&&S.ui.sheet.k==="verify")hideSheet();if(j.me)API.me=j.me;render();
  toast(j.already?"Your email is confirmed already.":`Sent. Open the email to ${j.email} and tap the link.`)}catch(e){toast(e.message)}}
function accountSection(){
  if(inClaude()||!API.on)return "";
  if(!API.me)return `<section class="panel accent"><h2 class="label">Your account</h2><p>Save your progress online so it's safe and on every device. Coaches can start a gym and invite students.</p>
    <div class="row"><button class="btn primary" data-a="auth" data-v="register">Create account</button><button class="btn" data-a="auth" data-v="login">Sign in</button><button class="btn" data-a="auth" data-v="gym">Start a gym</button></div></section>`;
  const g=API.me.gym;
  const ac=API.me.account||API.me,fam=API.me.family;
  return `<section class="panel"><h2 class="label">Your account</h2><div><b>${esc(ac.name)}</b><br><span class="small muted">${esc(ac.email||"")}</span></div>${verifyLine()}
    <form id="phoneform" class="row" style="flex-wrap:nowrap"><input id="a-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="WhatsApp number (optional)" value="${esc(API.me.phone||"")}" aria-label="WhatsApp number" style="flex:1"><button class="btn" type="submit">Save</button></form>
    <p class="small muted" style="margin-top:-6px">${API.me.role==="coach"?"Shown to nobody; used for your own WhatsApp links.":"So your coach can WhatsApp you. Only coaches see it."}</p>
    ${fam?"":g&&API.me.role!=="coach"?`<details class="more"><summary>Add your kids</summary><div style="padding-top:8px">${kidForm()}</div></details>`:""}
    ${g?`<p class="small">${API.me.role==="coach"?"Coach at":fam?`${esc(first(API.me.name))} trains at`:"Training at"} <b>${esc(g.name)}</b>${API.me.role==="coach"?"":` · <button type="button" class="linkbtn small" data-a="leavegym">Leave gym</button>`}</p>`:`<form id="joinform" class="row" style="flex-wrap:nowrap"><input id="j-code" name="code" placeholder="Gym code from your coach" value="${esc(S.ui.joinCode||"")}" autocapitalize="characters" style="flex:1"><button class="btn" type="submit">Join gym</button></form>`}
    <div class="row"><button class="btn" data-a="signout">Sign out</button>${S.ui.delOpen?"":`<button class="btn danger" data-a="delacct">Delete account</button>`}</div>
    <button type="button" class="linkbtn small" data-a="signoutall" style="justify-self:start">Sign out on all your other devices</button>
    ${S.ui.delOpen?`<form id="delform" class="stack"><p class="small">${API.me.stays?`This permanently deletes your login and the progress and training logs kept on it. ${esc(namesTxt(API.me.stays))} ${API.me.stays.length>1?"stay members":"stays a member"} of the gym, with their classes and payments, and your coach sees them as not on the app.`:"This permanently deletes your account, progress, training log and attendance from the server."} Type your password to confirm.</p><input id="d-pass" name="password" type="password" autocomplete="current-password" placeholder="Password"><div class="row"><button class="btn danger" type="submit">Delete everything</button><button class="btn" type="button" data-a="delcancel">Keep my account</button></div></form>`:""}</section>`;
}

/* ----- next class (students and coaches) ----- */
async function loadClasses(force){if(!API.me||!API.me.gym)return;if(!force&&API.classes&&Date.now()-API.classesAt<60000)return;
  try{const j=await api("GET","/classes");API.classes=j.classes;API.usual=j.usual||[];API.privAccess=j.privateAccess||null;API.classesAt=Date.now();if((S.ui.tab==="map"||S.ui.tab==="classes")&&(!S.ui.sheet||S.ui.sheet.k==="book"))S.ui.sheet&&S.ui.sheet.k==="book"?bookSheet(S.ui.sheet.id):render()}catch(e){}}
const kidsClass=c=>/\b(kids?|juniors?|children|tots)\b/i.test(`${c.level||""} ${c.title||""}`);
/* The line at the top of the Map: the next class (tap it to book or see it), fees only when something's owed (a parent sees the
   family's total; "Checking" while a payment is being checked; nothing at all when paid up), and after a class, "How did it go?". */
function mapStrip(){if(inClaude()||!API.me||!API.me.gym||isCoach())return "";
  if(!API.classes)loadClasses();
  if(API.pay===undefined){API.pay=null;loadPay().then(()=>{if(S.ui.tab==="map"&&!S.ui.sheet)render()})}
  const out=[],up=(API.classes||[]).filter(c=>clsEnd(c)>Date.now()&&(c.kind!=="private"||c.myGoing));
  // An adult isn't offered the kids class (and a kid isn't offered the adults' one) when there's one that fits.
  const fc=famToggles({kind:"class"})&&up.find(x=>x.kind!=="private"&&famNames(x).length);
  if(fc){const nm=famNames(fc).join(", ");out.push(`<button class="schip scls ok" data-a="bookopen" data-v="${fc.id}" aria-label="Next class: ${esc(fc.title)}, ${esc(fmtWhen(fc.startsAt))}. Booked: ${esc(nm)}"><span class="sct">${esc(dayHM(fc.startsAt))} ${esc(fc.title)}</span><b>· ${esc(nm)}</b></button>`)}
  const c=fc?null:up.find(x=>x.myGoing||x.myWaitlisted)||up.find(x=>x.kind!=="private"&&kidsClass(x)===!!API.me.kid)||up.find(x=>x.kind!=="private")||up[0];
  if(c){const day=dayKey(c.startsAt)===todayK()?"Today":new Date(c.startsAt).toLocaleDateString("en-ZA",{weekday:"short"}),st=c.myGoing?"Booked":c.myWaitlisted?"Waiting list":"Book";
    out.push(`<button class="schip scls${c.myGoing?" ok":""}" data-a="bookopen" data-v="${c.id}" aria-label="Next class: ${esc(c.title)}, ${esc(fmtWhen(c.startsAt))}. ${c.myGoing?"You're booked":c.myWaitlisted?"You're on the waiting list":"Tap to book"}"><span class="sct">${esc(day)} ${esc(fmtHM(c.startsAt))} ${esc(c.title)}</span><b>· ${st}</b></button>`)}
  const p=API.pay;
  if(p){const back=owesBack(p),td=!back&&termOwed(p),all=p.owedCents!==undefined?p.owedCents:Math.max(0,p.dueCents-p.paidCents),left=td||all,fam=famPay(p);
    if((p.plans||[]).length&&!p.plan)out.push(`<button class="schip sdue" data-a="planpick">Pick your plan</button>`);
    else if((procOf(p)||pend0(p))&&(left>0||fam))out.push(`<button class="schip schk" data-a="mypay" aria-label="Checking your payment. Open payments">Checking</button>`);
    else if(left>0||fam)out.push(`<button class="schip sdue" data-a="mypay" id="duechip" aria-label="${money(fam?fam.totalCents:left,p.currency)} due${fam?" for your family":""}. Pay">${money(fam?fam.totalCents:left,p.currency)} due · Pay</button>`)}
  const s=typeof lastClassOpen==="function"&&lastClassOpen();
  if(s)out.push(`<button class="schip show" data-a="howgo">How did ${esc(s.title||"class")} go?</button>`);
  return out.length?`<nav class="mapstrip" aria-label="Coming up">${out.join("")}</nav>`:""}
function accountNudge(){if(inClaude()||!API.on||API.me)return "";
  return `<section class="panel"><h2 class="label">Keep your progress safe</h2><p class="small">Right now it's only on this phone. Create a free account to save it online and join your gym's classes.</p><div class="row"><button class="btn primary" data-a="auth" data-v="register">Create account</button><button class="btn" data-a="auth" data-v="login">Sign in</button></div></section>`}

/* ----- coach dashboard ----- */
// Everything loads at once, not one after another, and Home draws as soon as the classes are in (the roster can take a while on 3G).
async function coachLoad(what,around){
  COACH.loading=true;const all=!what,jobs=[];
  if(all||what==="roster")jobs.push(api("GET","/coach/roster").then(j=>{COACH.roster=j;COACH.rosterAt=Date.now();COACH.insights=null}));
  if(all||what==="classes"){const base=fromYmd(around||(COACH.cal&&COACH.cal.anchor)||todayK()),f=new Date(base),t=new Date(base);f.setDate(f.getDate()-60);t.setDate(t.getDate()+100);
    jobs.push(api("GET",`/classes?from=${encodeURIComponent(f.toISOString())}&to=${encodeURIComponent(t.toISOString())}`).then(j=>{COACH.classes=j.classes;COACH.rFrom=f;COACH.rTo=t;API.classes=null;
      if(!COACH.roster&&S.ui.tab==="coach"&&COACH.view==="home")render()}))}
  if((all||what==="payments")&&isHead())jobs.push(api("GET","/coach/payments").then(j=>{COACH.payments=j.payments;COACH.payAt=Date.now()}));
  if(all&&isHead())jobs.push(api("GET","/coach/packs").then(j=>{COACH.packs=j.packs}));
  try{await Promise.all(jobs)}catch(e){toast(e.message)}
  if(all||what==="payments"||what==="roster")COACH.money=null;
  if(all)API.notices=undefined;
  COACH.loading=false;if(S.ui.tab==="coach")render();
}
/* Coaches get their own app: Today (route coach-home), Schedule (classes and privates), Members (students; Competitions inside it),
   then Money and Gym for the head coach, or Me for other coaches. Their own moves and journal are "My training" (the Train page),
   opened from Gym or Me: the coach tabs stay, and a back link returns. */
const COACH_VIEWS=["home","schedule","members","comps","money","gym","me"];
const managing=()=>isCoach();
try{localStorage.removeItem("jf.coachMode")}catch(e){} // the old "training mode" switch is gone
function coachGo(v){const legacy={today:["home"],classes:["schedule"],students:["members"],roster:["members","all"],insights:["members","risk"],payments:["money"]};const l=legacy[v];
  if(l){v=l[0];if(l[1])COACH.memFilter=l[1]}const head=isHead()||!!API.preview;if(v==="gym"&&!head)v="me";if(v==="me"&&head)v="gym";
  if(!COACH_VIEWS.includes(v)||(v==="money"&&!isHead()))v="home";COACH.view=v;go("coach-"+v)}
function viewCoach(){
  if(!isCoach())return `${header()}<div class="empty">This part is for coaches. Start a gym in Me to use it.</div>`;
  if(!COACH.roster&&!COACH.loading)coachLoad();
  if(!GYM.data)loadGym(); // website timetable, coaches and prices: used by Classes, Money and Today, not just the Gym tab
  const v=COACH_VIEWS.includes(COACH.view)&&(COACH.view!=="money"||isHead())?COACH.view:"home";
  const title={home:"Today",schedule:"Schedule",members:"Members",comps:"Members",money:"Money",gym:"Gym",me:"Me"}[v];
  const body=!COACH.roster&&!(v==="home"&&COACH.classes)?`<div class="empty">Loading your gym…</div>`:v==="schedule"?coachClasses():v==="members"||v==="comps"?coachMembers(v):v==="money"?coachMoney():v==="gym"?coachGym():v==="me"?coachMe():coachToday();
  return `${header()}<div class="stack-lg">${v==="gym"?"":`<section class="stack" style="gap:6px"><div class="gymhead"><div><p class="small muted" style="margin:0">${esc(v==="me"?API.me.name:API.me.gym.name)}</p><h1 style="font-size:34px;margin:0">${esc(title)}${API.me.gym.beta==="accepted"&&v!=="me"?` <span class="pill ok betapill">Beta</span>`:""}</h1></div></div></section>`}${body}</div>`;
}
// Members: one list with filter chips. Competitions and the longer insights open from rows at the bottom.
const backTo=(label,a,v)=>`<button class="linkbtn backlink" data-a="${a}" data-v="${v}">‹ ${esc(label)}</button>`;
function coachMembers(v){return v==="comps"?`${backTo("Members","coachgo","members")}${coachComps()}`:coachRoster()}
/* ----- Money: one page (what came in, who owes, what to check, recent payments). Setup and the full payments list open from rows at
   the bottom, each with a way back. ----- */
function coachMoney(){const v=COACH.moneyView||"month";
  if(v==="setup"){COACH.moneyView="month";setTimeout(()=>gymSec("pay"),0)} // an old way in: Getting paid is in Gym now
  if(v==="payments")return `<section class="stack">${backTo("Money","moneyview","month")}<h2 class="pageh">All payments</h2></section>${coachPayments()}`;
  return moneyMonth()}
async function loadMoney(month){COACH.moneyLoading=true;try{COACH.money=await api("GET","/coach/money"+(month?`?month=${month}`:""));COACH.payAt=Date.now()}catch(e){toast(e.message)}COACH.moneyLoading=false;if(S.ui.tab==="coach"&&COACH.view==="money")render()}
const monthLabel=m=>new Date(m+"-01T12:00:00").toLocaleDateString(undefined,{month:"long",year:"numeric"});
const monthShift=(m,n)=>{const d=new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7)-1+n,1));return d.toISOString().slice(0,7)};
// This month: by their running balance (every month still owed), so someone who paid November but not October is Overdue, not Paid.
// An earlier month (paging back): what's left of that month.
function moneyStatus(s,M){const cur=M.today.slice(0,7),now=M.month===cur&&s.owedCents!==undefined,left=now?s.owedCents:s.feeCents-s.paidCents;
  if(left<=0){if(now&&!s.feeCents&&!s.paidCents)return ["nofee",s.planStatus==="trial"?"Trial":s.pause?"Paused":s.billFrom?`From ${shortMon(s.billFrom)}`:s.planStatus==="cancelled"?"Cancelled":"No fee",""];
    return s.feeCents||s.paidCents?["paid","Paid","ok"]:["nofee","No fee",""]}
  if(now&&s.cardProcessing)return ["checking","Processing","due"]; // a card payment Paystack hasn't confirmed yet: not Paid by hand, not reminded
  if(now?s.pendingAllCents:s.pendingCents)return ["checking","Checking","due"];
  const late=M.month<cur||(now&&(s.owedMonths||[]).some(o=>o.month<cur))||(M.month===cur&&Number(M.today.slice(8,10))>M.dueDay+6);return late?["late","Overdue","bad"]:s.paidCents?["part","Part paid","due"]:["due","Due","due"]}
// "Oct + Nov" (or "Jun to Nov" for more than three months), and in full for messages: "October and November".
const shortMon=m=>new Date(m.slice(0,7)+"-15T12:00:00").toLocaleDateString(undefined,{month:"short"});
const longMon=m=>new Date(m.slice(0,7)+"-15T12:00:00").toLocaleDateString(undefined,{month:"long"});
const monthsTxt=ms=>ms.length>3?`${shortMon(ms[0])} to ${shortMon(ms[ms.length-1])}`:ms.map(shortMon).join(" + ");
const monthsLong=ms=>ms.length>1?`${ms.slice(0,-1).map(longMon).join(", ")} and ${longMon(ms[ms.length-1])}`:ms.length?longMon(ms[0]):"";
// What someone owes in all ("Owes R1 700 · Oct + Nov"), from the running balance.
const owedTxt=(s,cur)=>s&&s.owedCents>0?`Owes ${money(s.owedCents,cur)} · ${monthsTxt((s.owedMonths||[]).map(o=>o.month))}`:"";
// Owing more than this month: before it, or several months.
const owesBack=s=>!!s&&(s.owedMonths||[]).length>0&&((s.owedMonths.length>1)||s.owedMonths[0].month!==(s.month||(COACH.money||{}).month||todayK().slice(0,7)));
// What makes up someone's fees this month, when it's more than their membership: "Access fee: R150", "Private lesson, 12 Nov: R450".
function dueLines(s,cur){if(!s.accessCents&&!s.privatesCents)return [];
  return [s.membershipCents&&`Membership: ${money(s.membershipCents,cur)}`,s.accessCents&&`Access fee: ${money(s.accessCents,cur)}`,...(s.privates||[]).map(o=>`Private lesson, ${new Date(o.startsAt).toLocaleDateString(undefined,{day:"numeric",month:"short"})}: ${money(o.priceCents,cur)}`)].filter(Boolean)}
// A year or term plan with nothing paid this month: what it really costs (R8 500 for the year), not a monthly slice of it.
const termOwed=s=>s.term&&!s.paidCents&&!s.pendingCents&&s.membershipCents>0?(s.feeCents??s.dueCents)-s.membershipCents+s.term.priceCents:0;
const termTxt=(t,cur)=>`${money(t.priceCents,cur)} for the ${t.period==="year"?"year":"term"}`;
const termLines=(s,cur)=>[`${s.term.name}: ${termTxt(s.term,cur)}`,...dueLines({...s,membershipCents:0},cur)];
// What a reminder asks someone for: the amount, what it's for ("October and November") and the lines that make it up.
function remindParts(s,M){const now=M.month===(M.today||todayK()).slice(0,7),back=now&&owesBack({...s,month:M.month}),t=!back&&termOwed(s),ms=(s.owedMonths||[]);
  return {left:t||(now&&s.owedCents!==undefined?s.owedCents:s.feeCents-s.paidCents),parts:t?termLines(s,M.currency):back?ms.map(o=>`${longMon(o.month)}: ${money(o.cents,M.currency)}`):dueLines(s,M.currency),
    what:t?`the ${s.term.period==="year"?"year":"term"} from ${monthLabel(M.month)}`:back?monthsLong(ms.map(o=>o.month)):monthLabel(M.month)}}
const eftTxt=()=>{const b=((COACH.payInfo||{}).pay)||{};return b.account?`\n\nEFT: ${b.bank?b.bank+" ":""}${b.account}${b.branch?`, branch ${b.branch}`:""}${b.holder?` (${b.holder})`:""}`:""};
const paidTxt=s=>s.claimUrl?`Already paid? Join ${gymName()} on JitsFlow and send your proof of payment there: ${s.claimUrl}`:`Already paid? Send your proof of payment in JitsFlow: ${appLink("#classes")}`;
function remindText(s,M){const r=remindParts(s,M);
  return `Hi ${hiName(s)}, a friendly reminder that ${money(r.left,M.currency)} is due for ${r.what}${s.parentName?` for ${first(s.name)}`:""} at ${gymName()}.${r.parts.length?"\n"+r.parts.join("\n"):""}${eftTxt()}\nReference: ${s.reference}\n\n${paidTxt(s)}\nThanks!`}
// Brothers and sisters (they share a parent) who owe: one WhatsApp between them, with one total, a line per kid and each kid's own reference.
const famOwing=(s,M)=>{if(!s.family)return null;const ow=M.students.filter(x=>x.family===s.family&&["due","late","part"].includes(moneyStatus(x,M)[0]));return ow.length>1?ow:null};
function famRemindText(fam,M){const rs=fam.map(s=>({s,...remindParts(s,M)})),cur=M.currency;
  return `Hi ${hiName(fam[0])}, a friendly reminder that ${money(rs.reduce((a,r)=>a+r.left,0),cur)} is due for your kids at ${gymName()}:\n${rs.map(r=>`${first(r.s.name)}: ${money(r.left,cur)} for ${r.what}`).join("\n")}${eftTxt()}\n\nPay it all in one go if you like, with any one of these references. We split it between them:\n${rs.map(r=>`${first(r.s.name)}: ${r.s.reference}`).join("\n")}\n\n${paidTxt(fam.find(x=>x.claimUrl)||fam[0])}\nThanks!`}
function remindBtn(s,M){const fam=famOwing(s,M);if(!fam)return s.phone?waBtn(remindText(s,M),"Remind",{phone:s.phone,kind:"fee_reminder",cls:"sm"}):"";
  if(fam[0].id!==s.id)return "";const ph=(fam.find(x=>x.phone)||{}).phone;return ph?waBtn(famRemindText(fam,M),"Remind",{phone:ph,kind:"fee_reminder",cls:"sm"}):""}
// How many emails "Email reminders" sends: brothers and sisters get one between them.
const remindN=ss=>new Set(ss.map(s=>s.family||"u"+s.id)).size;
function moneyMonth(){
  const want=COACH.moneyMonth||null,M=COACH.money;
  if(COACH.payInfo===undefined){COACH.payInfo=null;api("GET","/coach/gym/pay").then(j=>{COACH.payInfo=j;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  if((!M||(want&&M.month!==want))&&!COACH.moneyLoading){loadMoney(want);return `<div class="empty">Loading…</div>`}
  if(!M)return `<div class="empty">Loading…</div>`;
  const cur=M.currency,st=M.students.map(s=>({...s,status:moneyStatus(s,M)})),billed=st.filter(s=>s.feeCents>0),isCur=M.month===M.today.slice(0,7);
  // This month, Owing and Still owed are everyone's running balance (older months still owed count); an earlier month, just that month.
  const left=s=>isCur&&s.owedCents!==undefined?s.owedCents:s.feeCents-s.paidCents;
  const owing=st.filter(s=>["due","late","part"].includes(s.status[0])),outstanding=owing.reduce((a,s)=>a+left(s),0),rest=st.filter(s=>!["due","late","part"].includes(s.status[0]));
  const ps=COACH.payments||[],pend=ps.filter(p=>p.status==="pending"),cards=M.cardCheck||[],unmatched=ps.filter(p=>p.status==="confirmed"&&!p.userId);
  const ready=pend.filter(popReady),byId=Object.fromEntries(((COACH.roster||{}).people||[]).map(p=>[p.id,p])),ppl=students(),nCheck=pend.length+cards.length+unmatched.length;
  const max=Math.max(1,...M.history.map(h=>Math.max(h.expectedCents,h.collectedCents))),isNow=M.month>=M.today.slice(0,7);
  const how=paidHow(),quick=isNow&&owing.length,tr=toRemind(owing),noWay=owing.filter(s=>!s.phone&&!s.email);
  const recent=ps.filter(p=>p.userId&&["confirmed","test","refunded"].includes(p.status)).slice(0,3);
  const side=(s,k,plan)=>[plan?s.plan:"",isCur&&s.planStatus==="trial"&&s.trialEnds?`trial to ${fmtDate(s.trialEnds)}`:"",isCur&&s.pause?`paused ${s.pause.until?`to end of ${longMon(s.pause.until)}`:"until you restart it"}`:"",isCur&&s.billFrom?`billing starts ${longMon(s.billFrom)}`:"",
    isCur&&s.creditCents>0?`${money(s.creditCents,cur)} paid ahead`:"",isCur&&s.cardProcessing?`card payment of ${money(s.cardProcessing.cents,cur)} processing`:"",s.autopayFailed?"card payment didn't go through":s.autopayUnsure?"card payment not confirmed yet":s.autopay?"pays by card automatically":"",s.mailStopped?"stopped emails · WhatsApp instead":"",
    ["due","late","part"].includes(k)&&s.remindedRecently?remindedTxt(s.remindedAt):"",(()=>{const fm=["due","late","part"].includes(k)&&famOwing(s,M);return fm&&fm[0].id!==s.id?`one reminder with ${first(fm[0].name)}`:""})(),
    s.accessCents?`access fee ${money(s.accessCents,cur)}`:"",s.privatesCents?`${privN(s.privates.length)} ${money(s.privatesCents,cur)}`:""].filter(Boolean).map(esc).join(" · ");
  const owRow=s=>{const [k,l,tone]=s.status,ms=isCur?(s.owedMonths||[]).map(o=>o.month):[M.month],b=byId[s.id]||{};
    return `<div class="mrow"><button class="mrow-main withav" data-a="student" data-v="${s.id}">${mav(s.name,b.belt)}<span class="mrow-t"><span class="nm">${esc(s.name)}${s.offline?` <span class="pill">Not on app</span>`:""}</span><span class="small"><b class="mono">${money(left(s),cur)}</b> · ${esc(monthsTxt(ms))}</span>${side(s,k)?`<span class="small muted">${side(s,k)}</span>`:""}</span></button>
      <span class="mrow-side rowside">${remindBtn(s,M)}${quick?`<button class="btn sm" data-a="paidnow" data-v="${s.id}" aria-label="${esc(s.name)} paid ${esc(money(paidAmount(s),cur))}">Paid</button>`:""}</span></div>`};
  const chkRow=p=>{const who=p.userId?(byId[p.userId]||{}).name||"Former student":null,fl=proofFlags(p),r=p.read||{};
    return `<div class="mrow popcard" data-pop="${p.id}"><div class="mrow-main withav">${mav(who||"?",(byId[p.userId]||{}).belt)}<span class="mrow-t"><span class="nm">${who?esc(who):`<span class="warn-t">Which student?</span>`}</span><span class="small"><b class="mono">${p.amountCents?money(p.amountCents,p.currency):"Amount?"}</b> · ${esc(PSRC_S[p.source]||"Proof")}${p.packLessons?` · ${esc(packText(p))}`:""} · ${esc(fmtDate(p.paidOn))}</span>${r.reading?`<span class="small muted">Reading the proof…</span>`:""}${fl?`<span class="row" style="gap:6px">${fl}</span>`:""}</span></div>
      <div class="chkact">${p.userId&&p.amountCents&&!r.duplicateOf?`<button class="btn sm primary" data-a="popok" data-v="${p.id}">Confirm</button>`:""}<button class="btn sm" data-a="poprej" data-v="${p.id}">Not received</button>${p.hasProof?`<a class="btn sm" href="/api/payments/${p.id}/proof" target="_blank" rel="noopener" aria-label="View proof">View</a>`:""}<button class="btn sm" data-a="popcheck" data-v="${p.id}">${p.userId&&p.amountCents?"Edit":"Check"}</button></div></div>`};
  const cardRow=c=>`<div class="mrow" id="cardchk-${esc(c.id)}"><span class="mrow-main withav">${mav(c.name)}<span class="mrow-t"><span class="nm">${esc(c.name)}</span><span class="small"><b class="mono">${money(c.cents,cur)}</b> · card for ${esc(longMon(c.month))} · PayFast hasn't confirmed it. Did it go through?</span></span></span><div class="chkact"><button class="btn sm primary" data-a="cardok" data-v="${esc(c.id)}">It went through</button><button class="btn sm" data-a="cardnot" data-v="${esc(c.id)}">It didn't</button></div></div>`;
  const unRow=p=>`<div class="mrow"><span class="mrow-main withav">${mav("?")}<span class="mrow-t"><span class="nm">Not matched</span><span class="small"><b class="mono">${money(p.amountCents,p.currency)}</b> · ${esc(fmtDate(p.paidOn))}${p.reference||p.emailSubject?` · ${esc(p.reference||p.emailSubject)}`:""}</span></span></span><span class="mrow-side"><select data-assign="${p.id}" aria-label="Assign to a student"><option value="">Who paid?</option>${ppl.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></span></div>`;
  return `<section class="stack moneypage">
    <div class="row between" style="flex-wrap:nowrap"><button class="btn sm" data-a="moneymonth" data-v="-1" aria-label="Previous month">‹</button><h2 style="margin:0">${esc(monthLabel(M.month))}</h2><button class="btn sm" data-a="moneymonth" data-v="1" aria-label="Next month"${isNow?" disabled":""}>›</button></div>
    <div class="mtiles money"><div class="mtile good"><b>${money(M.collectedCents,cur)}</b><span>collected</span></div><div class="mtile${owing.length?" bad":""}"><b>${money(outstanding,cur)}</b><span>still owed · ${owing.length}</span></div><div class="mtile${nCheck?" chk":""}"><b>${nCheck}</b><span>to check</span></div></div>
    ${isCur&&owing.length?(tr.length?`<button class="btn primary full" data-a="remindall" id="remindtop">Remind the ${owing.length} who owe</button>`:`<p class="small muted" style="margin:0">Everyone with an email was reminded this week. Use WhatsApp on their row.</p>`):""}
    <figure class="mchart" aria-label="Collected against expected, last six months">${M.history.map(h=>`<button class="mcol${h.month===M.month?" on":""}" data-a="moneyjump" data-v="${h.month}" aria-label="${esc(monthLabel(h.month))}: ${money(h.collectedCents,cur)} of ${money(h.expectedCents,cur)}"><span class="mbar" style="height:${Math.round(100*Math.max(h.expectedCents,h.collectedCents)/max)}%"><i style="height:${h.expectedCents?Math.min(100,Math.round(100*h.collectedCents/Math.max(h.expectedCents,h.collectedCents))):100}%"></i></span><small>${esc(new Date(h.month+"-01T12:00:00").toLocaleDateString(undefined,{month:"short"}))}</small></button>`).join("")}
      <figcaption class="small muted"><i class="mkey"></i> collected · outline: expected</figcaption></figure>
    ${nCheck?`<section class="stack" id="tocheck"><div class="row between"><h2 class="label">To check (${nCheck})</h2>${ready.length>1?`<button class="btn sm primary" data-a="popall">Confirm ${ready.length} ready</button>`:""}</div>
      <div class="list">${cards.map(cardRow).join("")}${pend.map(chkRow).join("")}${unmatched.map(unRow).join("")}</div></section>`:""}
    <section class="stack" id="owing"><h2 class="label">Owing (${owing.length})</h2>
      ${quick?`<div class="row small" style="gap:8px">Paid records it today, by <span class="seg2" role="group" aria-label="Paid by" style="display:inline-flex"><button data-a="paidhow" data-v="cash" aria-pressed="${how==="cash"}">Cash</button><button data-a="paidhow" data-v="eft" aria-pressed="${how==="eft"}">EFT</button></span></div>`:""}
      ${owing.length?`<div class="list">${owing.map(owRow).join("")}</div>`:`<div class="empty">${billed.length?(isCur?"Nobody owes anything.":"Everyone's paid for this month."):"No fees set yet. Add plans in Setup below."}</div>`}
      ${noWay.length?`<p class="small muted">No number or email for ${esc(noWay.map(s=>first(s.name)).join(", "))}.</p>`:""}</section>
    ${rest.length?`<details class="more" data-g="m-rest"${(S.ui.openG||{})["m-rest"]?" open":""}><summary>Everyone else (${rest.length})</summary><div class="list">${rest.map(s=>{const [k,l,tone]=s.status,b=byId[s.id]||{};return `<div class="mrow"><button class="mrow-main withav" data-a="student" data-v="${s.id}">${mav(s.name,b.belt)}<span class="mrow-t"><span class="nm">${esc(s.name)}</span><span class="small muted">${side(s,k,1)}</span></span></button><span class="mrow-side">${tone?`<span class="pill ${tone==="due"&&k==="checking"?"chk":tone}">${esc(l)}</span>`:`<span class="small muted">${esc(l)}</span>`}</span></div>`}).join("")}</div></details>`:""}
    ${(M.left||[]).length?`<h2 class="label">Left the gym</h2><div class="list">${M.left.map(x=>`<div class="mrow"><span class="mrow-main"><span class="mrow-t"><span class="nm">${esc(x.name)}</span><span class="small muted">Left ${esc(fmtDate(x.leftOn))}</span></span></span><span class="mrow-side"><span class="pill bad">Left · owes ${esc(money(x.owedCents,cur))}</span></span></div>`).join("")}</div>`:""}
    <section class="stack" id="recentpays"><h2 class="label">Recent payments</h2>${recent.length?`<div class="list">${recent.map(p=>`<div class="mrow"><span class="mrow-main withav">${mav((byId[p.userId]||{}).name,(byId[p.userId]||{}).belt)}<span class="mrow-t"><span class="nm">${esc((byId[p.userId]||{}).name||"Former student")}</span><span class="small muted">${esc(fmtDate(p.paidOn))}${p.method?" · "+esc(PMETH[p.method]||p.method):""}${p.status==="refunded"?" · refunded":""}</span></span></span><b class="mono small">${money(p.amountCents,p.currency)}</b></div>`).join("")}</div>`:`<p class="small muted">No payments yet.</p>`}
      <button class="btn" data-a="moneyview" data-v="payments">All payments</button></section>
    <div class="grid2"><button class="btn primary" data-a="paynew">Record a payment</button><label class="btn" for="pop-up" style="cursor:pointer">Upload proof</label></div><input type="file" id="pop-up" accept="image/*,application/pdf" hidden>
    <div class="list navrows"><button class="navrow" data-a="setupgo" data-v="pay" id="m-gotpaid"><span><b>Getting paid</b><span class="small muted">Bank details, cards, reminders · in Gym</span></span><span class="chev" aria-hidden="true">›</span></button>
      <button class="navrow" data-a="moneycsv"><span><b>Download CSV</b><span class="small muted">${esc(monthLabel(M.month))}, for your bookkeeper</span></span><span class="chev" aria-hidden="true">›</span></button></div>
  </section>`}
// One tap on "Paid": the full amount they owe, today, by cash or EFT (the last one used). Undo takes it off again.
const paidHow=()=>lsGet("jf.payMethod")==="eft"?"eft":"cash";
const paidAmount=s=>(!owesBack(s)&&termOwed(s))||Math.max(0,s.owedCents!==undefined&&COACH.money&&COACH.money.month===COACH.money.today.slice(0,7)?s.owedCents:s.feeCents-s.paidCents);
const PAYING=new Set(); // one-tap Paid: a double tap records it once
// A card payment PayFast never confirmed: the head coach says whether it went through, in one tap (Undo for "it went through").
async function cardSettle(id,went){const M=COACH.money,c=M&&(M.cardCheck||[]).find(x=>x.id===id);if(!c||PAYING.has("card"+id))return;PAYING.add("card"+id);
  try{await api("POST",`/coach/money/card/${id}`,{went});await coachLoad();
    if(went)toast(`Recorded ${money(c.cents,M.currency)} by card for ${c.name}.`,{label:"Undo",fn:async()=>{try{await api("POST",`/coach/money/card/${id}/undo`,{});await coachLoad();toast("Undone.")}catch(e){toast(e.message)}}});
    else toast(`Marked as not paid. We've asked ${first(c.name)} to pay another way.`)}
  catch(e){toast(e.message);await coachLoad()}finally{PAYING.delete("card"+id)}}
async function paidNow(id){const M=COACH.money,s=M&&M.students.find(x=>x.id===id);if(!s||PAYING.has(id))return;const how=paidHow(),amt=paidAmount(s),btn=document.querySelector(`[data-a="paidnow"][data-v="${id}"]`);
  PAYING.add(id);if(btn)btn.disabled=true;
  try{const j=await api("POST","/coach/payments",{userId:id,amountCents:amt,paidOn:M.today,method:how});await coachLoad();
    toast(`Recorded ${money(amt,M.currency)} (${PMETH[how]}) for ${s.name}.${splitTxt(j.split,M.currency)}`,{label:"Undo",fn:async()=>{try{await api("DELETE",`/coach/payments/${j.payment.id}`);await coachLoad();toast("Undone.")}catch(e){toast(e.message)}}})}
  catch(e){toast(e.message)}finally{PAYING.delete(id);if(btn)btn.disabled=false}}
// Who "Email N reminders" goes to: people who owe, with an email, who weren't reminded in the last 6 days (by the app or by hand).
const toRemind=ss=>ss.filter(s=>s.email&&!s.remindedRecently&&!s.mailStopped);
const remindedTxt=at=>{const d=Math.round((fromYmd(todayK())-fromYmd(dayKey(at)))/864e5);return d<=0?"reminded today":d===1?"reminded yesterday":`reminded ${d} days ago`};
// auto: the coach's answer the first time ("Send these automatically?"), sent with the reminders.
let REMINDING=false; // a double tap sends them once
async function remindAll(auto){const M=COACH.money;if(!M||REMINDING)return;const ids=toRemind(M.students.filter(s=>["due","late","part"].includes(moneyStatus(s,M)[0]))).map(s=>s.id);
  REMINDING=true;try{const j=await api("POST","/coach/money/remind",{month:M.month,userIds:ids,...(typeof auto==="boolean"?{auto}:{})});M.autoRemind=j.autoRemind;if(COACH.payInfo)COACH.payInfo.autoRemind=j.autoRemind;hideSheet();
    toast(`Sent ${j.sent} reminder${j.sent===1?"":"s"}.${auto===true?" From now on they go by themselves. Turn it off in Gym › Getting paid.":""}${(j.recent||[]).length?` ${j.recent.length} already had one this week.`:""}${(j.checking||[]).length?` Not sent to ${j.checking.join(", ")}: their family sent a payment this week, or one is being checked.`:""}${j.noEmail.length?` No email for ${j.noEmail.join(", ")}.`:""}${(j.stopped||[]).length?` ${j.stopped.join(", ")} stopped your gym's emails: WhatsApp them instead.`:""}`);jfTrack("fee_reminders",{count:j.sent,auto:auto===true});
    loadMoney(M.month===M.today.slice(0,7)?null:M.month)}catch(e){toast(e.message)}finally{REMINDING=false}}
// Who "Remind the N who owe" can't email (no address, stopped your emails, or reminded this week): Remind on their row is WhatsApp.
const remindGap=M=>{const ow=M.students.filter(s=>["due","late","part"].includes(moneyStatus(s,M)[0])),n=ow.length-toRemind(ow).length;return n>0?` ${n} can't be emailed now: use Remind on their row for WhatsApp.`:""};
// The first time the head coach emails reminders: once, whether to send them by themselves from now on.
function remindAsk(){const M=COACH.money;if(!M)return;const n=remindN(toRemind(M.students.filter(s=>["due","late","part"].includes(moneyStatus(s,M)[0]))));if(!n)return;
  if(M.autoRemind!==null&&M.autoRemind!==undefined||M.month!==M.today.slice(0,7))return confirmSheet(`Email ${n} reminder${n>1?"s":""}?`,`Everyone who still owes ${M.month===M.today.slice(0,7)?"":"for "+esc(monthLabel(M.month))+" "}and has an email gets a friendly reminder with the amount, your bank details and their reference.${remindGap(M)}`,["remindyes",""],"Send reminders");
  S.ui.sheet={k:"confirm"};S.ui.stack=[];
  openSheet(`${sheetHead(`Email ${n} reminder${n>1?"s":""}`)}<div class="stack-lg"><h1>Send these automatically?</h1><p>We'll email everyone who still owes on the due day (the ${ordinal(M.dueDay||1)}) and 7 days later. Nobody who's paused, on trial, or paid in the last week. You can switch it off in Gym › Getting paid.</p><p class="small muted">Either way, these ${n} go now.${remindGap(M)}</p></div>`,false,
    {act:`<button class="btn grow" data-a="remindyes" data-v="once">Just this once</button><button class="btn primary grow" data-a="remindyes" data-v="auto">Yes, automatically</button>`})}
function moneyCSV(){const M=COACH.money;if(!M)return;const q=v=>`"${String(v==null?"":v).replace(/"/g,'""')}"`,r=c=>(c/100).toFixed(2);
  const rows=[["Student","Plan","Fee","Access fee","Privates","Paid","Checking","Owing","Owing in all","Months owed","Status","Reference","Email","WhatsApp"]].concat(M.students.map(s=>[s.name,s.plan||"",r(s.feeCents),r(s.accessCents||0),r(s.privatesCents||0),r(s.paidCents),r(s.pendingCents),r(Math.max(0,s.feeCents-s.paidCents)),r(s.owedCents||0),(s.owedMonths||[]).map(o=>o.month).join(" "),moneyStatus(s,M)[1],s.reference,s.email,s.phone]));
  const ps=(COACH.payments||[]).filter(p=>p.paidOn.slice(0,7)===M.month),by=Object.fromEntries(M.students.map(s=>[s.id,s.name]));
  const pay=[[],["Payments"],["Date","Student","Amount","Method","Reference","Status","Source"]].concat(ps.map(p=>[p.paidOn,by[p.userId]||"",r(p.amountCents),PMETH[p.method]||p.method||"",p.reference,p.status,p.source]));
  const csv=rows.concat(pay).map(x=>x.map(q).join(",")).join("\r\n");
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["﻿"+csv],{type:"text/csv"}));a.download=`${gymName().replace(/[^\w]+/g,"-")}-fees-${M.month}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

/* ----- students a coach adds who aren't on the app ----- */
// Invite members › Add by hand (also Members › + Add): someone who isn't on the app yet. Back returns to Invite members when it came from there.
function addStudentSheet(fromInvite){const plans=(COACH.roster.plans||[]).filter(p=>p.active);S.ui.sheet={k:"addstu",from:fromInvite?"invite":null};S.ui.stack=fromInvite?["invite","addstu"]:[];
  openSheet(`${sheetHead("Invite members")}<form id="addstuform" class="stack-lg" novalidate><h1>Add by hand</h1><button type="button" class="btn primary" data-a="bulkopen">Add several at once</button><p class="small muted" style="margin-top:-12px">From a screenshot of your WhatsApp group${canPickContacts()?", your contacts":""} or a list of names.</p><p class="small">Their payments, classes and plan carry over when they join the app.${fromInvite?"":` <button type="button" class="linkbtn small" data-a="invite">Send an invite link instead</button>`}</p>
    <label class="f">Name<input name="name" autocomplete="off" required></label>
    <label class="f">Parent's name (only for a kid)<input name="parent" autocomplete="off" placeholder="Leave empty for adults"></label>
    <label class="f">WhatsApp number<input name="phone" type="tel" inputmode="tel" placeholder="082 123 4567"></label>
    <label class="f">Email (optional)<input name="email" type="email" inputmode="email" autocomplete="off"></label>
    <div class="grid2"><label class="f">Belt<select name="belt">${["white","blue","purple","brown","black"].map(b=>`<option value="${b}">${cap1(b)}</option>`).join("")}</select></label><label class="f">Stripes<select name="stripes">${[0,1,2,3,4].map(n=>`<option>${n}</option>`).join("")}</select></label></div>
    ${plans.length?`<label class="f">Membership<select name="plan"><option value="">No plan</option>${plans.map(p=>`<option value="${p.id}">${esc(p.name)} · ${money(p.priceCents,COACH.roster.currency)}</option>`).join("")}</select></label>`:""}
    <label class="f">Notes<input name="notes" placeholder="e.g. pays cash on Mondays"></label></form>`,false,{back:fromInvite?"‹ Back":undefined,act:`<button class="btn primary grow" type="submit" form="addstuform">Add student</button>`})}
async function submitAddStudent(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  try{const j=await api("POST","/coach/students",{name:v("name"),parentName:v("parent"),phone:v("phone"),email:v("email"),belt:v("belt"),stripes:Number(v("stripes")||0),planId:v("plan")||null,notes:v("notes")},formKey(form));
    hideSheet();await coachLoad("roster");COACH.money=null;toast("Student added.");studentSheet(j.id)}catch(e){toast(e.message)}}

/* ----- notices for students: classes cancelled or moved ----- */
async function loadNotices(){if(!API.me||!API.me.gym)return;try{API.notices=await api("GET","/me/notices")}catch(e){}}
function noticesCard(){const N=API.notices;if(!N||!N.notices.length)return "";const recent=N.notices.filter(n=>n.unread||Date.now()-new Date(n.at).getTime()<3*864e5).slice(0,5);if(!recent.length)return "";
  if(N.unread&&!API.noticesSeenSent){API.noticesSeenSent=true;setTimeout(()=>api("POST","/me/notices/seen").then(()=>{N.unread=0}).catch(()=>{}),1500)}
  return `<section class="panel stack notices"><h2 class="label">${isCoach()?"News":"Gym updates"}</h2>${recent.map(n=>`<div class="notice ${esc(n.kind)}${n.unread?" new":""}"><b>${esc(n.title)}</b><span class="small">${esc(n.body)}</span><span class="small muted">${esc(fmtDate(String(n.at).slice(0,10)))}</span></div>`).join("")}</section>`}

function coachToday(){
  const t=todayK(),cs=COACH.classes||[],g=byDay(cs),todays=g[t]||[],ws=weekStart(t),week=cs.filter(c=>{const k=dayKey(c.startsAt);return k>=ws&&k<=addDays2(ws,6)});
  if(!API.comps)loadComps();
  const ppl=students(),pendN=(COACH.payments||[]).filter(p=>p.status==="pending").length,due=ppl.filter(owesNow),fresh=ppl.filter(p=>Date.now()-new Date(p.joined).getTime()<7*864e5);
  const risk=ppl.filter(p=>p.visits&&p.visits.segment==="at_risk"),idle=(COACH.roster&&COACH.roster.idle)||[],rem=COACH.roster&&COACH.roster.reminders;
  const asking=upcomingComps().reduce((s,c)=>s+(c.requested||0),0);
  const full=cs.filter(c=>c.waiting&&clsEnd(c)>Date.now()&&dayKey(c.startsAt)<=addDays2(t,7));
  const item=(tone,txt,a,v,btn)=>`<div class="insight ${tone}"><div class="row between" style="flex-wrap:nowrap;gap:10px"><span>${txt}</span><button class="btn sm" data-a="${a}" data-v="${v}">${btn}</button></div></div>`;
  const needs=[
    asking&&item("warn",`<b>${asking}</b> asking to compete`,"coachgo","comps","Review"),
    ...full.slice(0,3).map(c=>item("warn",`<b>${esc(c.title)}</b> ${esc(dayLabel(c.startsAt).toLowerCase())} ${esc(fmtTime(c.startsAt))} is full with ${c.waiting} waiting`,"classopen",c.id,"Open")),
    isHead()&&pendN&&item("warn",`<b>${pendN}</b> payment${pendN>1?"s":""} to check`,"moneygo","month","Check"),
    // Card refunds that failed (until tried again or dismissed), and chargebacks still open: what's at stake and the next step.
    ...(isHead()?(COACH.payments||[]).filter(p=>p.source==="paystack"&&psFailed(p)).slice(0,3).map(p=>{const f=psFailed(p),nm=(ppl.find(x=>x.id===p.userId)||{}).name||"a member";
      return `<div class="insight warn" id="needrefund-${esc(p.id)}"><div class="stack" style="gap:8px"><span><b>Refund of ${money(f.cents,p.currency)} to ${esc(first(nm))} failed</b>${f.reason?`: ${esc(f.reason)}`:""}. Nothing was refunded.</span><span class="row" style="gap:6px"><button class="btn sm primary" data-a="refundask" data-v="${esc(p.id)}:retry">Try again</button><button class="btn sm" data-a="refunddismiss" data-v="${esc(p.id)}:${esc(f.id)}">Dismiss</button></span></div></div>`}):[]),
    ...(isHead()?(COACH.payments||[]).filter(p=>p.chargeback&&p.chargeback.status==="open").slice(0,3).map(p=>{const cb=p.chargeback,nm=(ppl.find(x=>x.id===p.userId)||{}).name||"a member";
      return item("warn",`<span id="needcb-${esc(p.id)}"><b>Chargeback: ${money(cb.cents,p.currency)} from ${esc(first(nm))}</b>${cb.dueAt?`, answer by ${esc(dayMon(cb.dueAt))}`:""}. Our team answers Paystack; we'll email you if we need proof.</span>`,"moneygo","payments","See")}):[]),
    isHead()&&due.length&&item("warn",`<b>${due.length}</b> owe · ${money(due.reduce((a,p)=>a+p.owedCents,0),COACH.roster.currency)}`,"moneygo","month","See who"),
    // A trial that's run out: one tap to keep them (fees start this month) or to cancel.
    ...(isHead()?ppl.filter(p=>p.active&&p.planStatus==="trial"&&p.trialEnds&&p.trialEnds<t).slice(0,3).map(p=>`<div class="insight warn"><div class="row between" style="gap:10px"><span><b>${esc(first(p.name))}'s</b> trial ended.</span><span class="row" style="gap:6px"><button class="btn sm primary" data-a="trialset" data-v="${p.id}:active" aria-label="Make ${esc(p.name)} active">Make active</button><button class="btn sm" data-a="trialset" data-v="${p.id}:cancelled" aria-label="Cancel ${esc(p.name)}'s membership">Cancel</button></span></div></div>`):[]),
    // People who stopped coming: one tap pauses their fees (until they book again), or Keep hides them for 30 days.
    isHead()&&idle.length&&`<div class="insight warn"><div class="stack" style="gap:8px"><span><b>${idle.length}</b> ${idle.length===1?"hasn't":"haven't"} trained in 60 days.<br><span class="small muted">${esc(idle.slice(0,4).map(p=>p.name).join(", "))}${idle.length>4?` and ${idle.length-4} more`:""}</span></span><span class="row" style="gap:6px"><button class="btn sm primary" data-a="idlepause">Pause their fees</button><button class="btn sm" data-a="idlekeep">Keep</button></span></div></div>`,
    risk.length&&item("warn",`<b>${risk.length}</b> student${risk.length>1?"s":""} at risk of dropping off`,"coachgo","insights","See who"),
    isHead()&&rem&&(rem.sent||(rem.failed||[]).length)&&item((rem.failed||[]).length?"warn":"good",`Reminders sent to <b>${rem.sent}</b> today${(rem.failed||[]).length?` · ${rem.failed.length} couldn't be sent`:""}${rem.noEmail.length?` · ${rem.noEmail.length} with no email`:""}`,"remindsee","","See who"),
    fresh.length&&item("good",`<b>${fresh.length}</b> new student${fresh.length>1?"s":""} this week`,"memfilter","new","See"),
  ].filter(Boolean);
  const booked=week.filter(c=>c.kind!=="private").reduce((s,c)=>s+c.going,0);
  impLoad();
  // Privates booked or cancelled, members who left: a notice on Home as well as the email.
  if(API.notices===undefined){API.notices=null;loadNotices().then(()=>{if(S.ui.tab==="coach"&&COACH.view==="home"&&!S.ui.sheet)render()})}
  return `${pvHome()}${dueBanner()}${impBanner()}${setupCard()}${noticesCard()}<section class="stack"><div class="row between"><h2 class="label">${esc(fromYmd(t).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"}))}</h2><button class="btn sm" data-a="classnewday" data-v="${t}">+ Add</button></div>
      ${todays.length?`<div class="calrows">${todays.map(calRow).join("")}</div>`:`<p class="small muted">No classes today.</p>`}</section>
    <section class="stack"><h2 class="label">Needs you</h2>${!COACH.roster?`<p class="small muted">Loading…</p>`:needs.length?needs.join(""):`<p class="small muted">All clear. Nothing needs you.</p>`}</section>
    <section class="stack"><h2 class="label">This week</h2><div class="stats"><div class="stat"><b>${week.filter(c=>c.kind!=="private").length}</b><span>Classes</span></div><div class="stat"><b>${booked}</b><span>Bookings</span></div><div class="stat"><b>${COACH.roster?ppl.filter(p=>p.active).length:"…"}</b><span>Students</span></div></div></section>
    <section class="stack"><h2 class="label">Quick actions</h2><div class="quick">
      ${isHead()?`<button class="btn" data-a="paynew">Record a payment</button>`:""}
      ${/data-a="invite"/.test(setupCard())?"":`<button class="btn" data-a="invite">Invite members</button>`}${waBtn(WA_T.week(),"Send this week's classes",{kind:"week"})}</div></section>`; // Invite once: in Getting started while nobody has joined. One Add per screen: a class is added with the day's + Add above.
}
const students=()=>(COACH.roster?.people||[]).filter(p=>p.role==="student");
// Finding someone: by name or parent's name, accents or not ("Ane" finds Ané-Marié), or by a few digits of their phone ("082 001").
const personMatch=(p,q)=>{q=String(q||"").trim();if(!q)return true;if(!p)return false;const n=norm(q),d=q.replace(/\D/g,"").replace(/^0+/,"");
  return !!n&&norm(`${p.name} ${p.parentName||""}`).includes(n)||d.length>=3&&String(p.phone||"").replace(/\D/g,"").includes(d)};
// Paused and cancelled members don't pay fees.
const owesFees=p=>p.feeCents>0&&p.planStatus!=="paused"&&p.planStatus!=="cancelled";
// Owes something: this month or any month before it (the running balance).
const owing=p=>p.owedCents>0;
/* One answer to "who owes?", the same on Today ("9 owe"), Members (the Owing chip), Money (Owing, Remind) and a member's page:
   something still owed for this month or a month before it, not counting anyone whose proof is being checked or whose card payment
   is still processing (they've paid as far as they know, so they're not asked again). */
const pendAll=p=>(p.pendingAllCents!==undefined?p.pendingAllCents:p.pendingThisMonthCents)||0;
const owesNow=p=>!!p&&p.active!==false&&p.owedCents>0&&!pendAll(p)&&!p.cardProcessing;
// The fees pill on a member's row and page: [key, label, tone]. tone: ok (paid), due (amber), bad (owes from before), chk (being checked).
function feeState(p){if(!p||p.owedCents===undefined)return null;const cur=todayK().slice(0,7);
  if(p.owedCents>0){if(p.cardProcessing)return ["processing","Processing","due"];if(pendAll(p))return ["checking","Checking","chk"];
    return (p.owedMonths||[]).some(o=>o.month<cur)?["owes","Owes","bad"]:["due","Due","due"]}
  if(p.planStatus==="trial")return ["none","Trial",""];if(p.pause||p.planStatus==="paused")return ["none","Paused",""];
  return p.feeCents>0||p.paidThisMonthCents>0?["paid","Paid","ok"]:["none","",""]}
const feePill=p=>{const f=feeState(p);return f&&f[1]?`<span class="pill ${f[2]||"plain"} fpill" data-fee="${f[0]}"><i aria-hidden="true"></i>${esc(f[1])}</span>`:""};
// Initials in a circle, edged in their belt colour (rows on Members and Money).
const mav=(name,belt)=>`<span class="mav" style="--bc:${BCOL[belt]||"#D9D9D2"}" aria-hidden="true">${esc(initials(name||"?"))}</span>`;
// "trained today", "trained Tue", "3 weeks ago", "not yet"
function lastTrained(v){const l=v&&v.last;if(!l)return "not trained yet";const d=Math.round((fromYmd(todayK())-fromYmd(dayKey(l)))/864e5);
  return d<=0?"trained today":d===1?"trained yesterday":d<7?"trained "+fromYmd(dayKey(l)).toLocaleDateString(undefined,{weekday:"short"}):d<14?"last week":d<60?`${Math.floor(d/7)} weeks ago`:`${Math.floor(d/30)} months ago`}
// Home's "Reminders sent to N today · See who": who was emailed, who couldn't be, and who has no email (Money has their WhatsApp Remind).
function remindSheet(){const R=COACH.roster&&COACH.roster.reminders;if(!R)return;const fl=R.failed||[],to=R.to||[];
  const list=(t,ns,note)=>ns.length?`<h2 class="label">${t}</h2>${note?`<p class="small muted">${note}</p>`:""}<div class="list">${ns.map(n=>`<div class="mrow"><span class="mrow-main"><span class="nm">${esc(n)}</span></span></div>`).join("")}</div>`:"";
  openSheet(`${sheetHead("Fee reminders")}<div class="stack-lg"><h1>Reminders today</h1>${list(`Emailed (${R.sent})`,to)}${list(`Couldn't be sent (${fl.length})`,fl,"We'll try these again later today.")}${list(`No email (${R.noEmail.length})`,R.noEmail,"Send them a reminder on WhatsApp from Money.")}${list(`Stopped your emails (${(R.stopped||[]).length})`,R.stopped||[],"They asked not to get your gym's emails. Remind them on WhatsApp from Money.")}
    ${R.sent&&!to.length?`<p class="small muted">${R.sent} sent.</p>`:""}</div>`,false,{act:`<button class="btn primary grow" data-a="remindmoney">Open Money</button>`})}
// Home's "haven't trained in 60 days": pause them all (Undo puts them back before anyone hears), or keep them off the card for 30 days.
// The buttons are off while it runs, so a double tap does it once. People with no email get the "we miss you" on WhatsApp from the coach.
let IDLE_BUSY=false;
const missText=p=>`Hi ${hiName(p)}, we haven't seen ${p.parentName?first(p.name):"you"} on the mat at ${gymName()} for a while, and we miss ${p.parentName?"them":"you"}. We've put ${p.parentName?"their":"your"} monthly fees on hold for now. Whenever ${p.parentName?"they're":"you're"} ready, just come to a class and ${p.parentName?"they're":"you're"} back. See you soon!`;
async function idleUndo(ids){hideSheet();try{await api("POST","/coach/idle",{action:"undo",userIds:ids});await coachLoad("roster");toast("Undone. Nobody was told.")}catch(e){toast(e.message)}}
async function idleAct(action){const ids=((COACH.roster&&COACH.roster.idle)||[]).map(p=>p.id);if(!ids.length||IDLE_BUSY)return;
  IDLE_BUSY=true;document.querySelectorAll('[data-a="idlepause"],[data-a="idlekeep"]').forEach(b=>b.disabled=true);
  try{const j=await api("POST","/coach/idle",{action,userIds:ids});await coachLoad("roster");
    if(action==="keep")return toast("Kept. We won't ask about them for 30 days.");
    const ne=j.noEmail||[];COACH.idleUndo=ids;
    if(!ne.length)return toast(`Paused ${j.paused}. They'll get a friendly “we miss you”, and booking again starts their fees.`,{label:"Undo",fn:()=>idleUndo(ids)});
    // No email: the coach sends it on WhatsApp (one tap each, the message filled in).
    openSheet(`${sheetHead("Fees paused")}<div class="stack-lg"><h1>Paused ${j.paused}</h1><p>${j.paused>ne.length?`${j.paused-ne.length} will get a friendly “we miss you” email. `:""}${ne.length} ${ne.length===1?"has":"have"} no email: send them a WhatsApp.</p>
      <div class="list">${ne.map(p=>`<div class="mrow"><span class="mrow-main"><span class="nm">${esc(p.name)}</span>${p.phone?"":`<span class="small muted">No number either. Add one on their page.</span>`}</span>${p.phone?`<span class="mrow-side">${waBtn(missText(p),"WhatsApp",{phone:p.phone,kind:"miss_you",cls:"sm"})}</span>`:""}</div>`).join("")}</div>
      <p class="small muted">When they come to a class and a coach ticks them in, their fees start again by themselves.</p></div>`,false,{act:`<button class="btn grow" data-a="idleundo">Undo</button>`})}
  catch(e){toast(e.message)}finally{IDLE_BUSY=false;document.querySelectorAll('[data-a="idlepause"],[data-a="idlekeep"]').forEach(b=>b.disabled=false)}}
// A trial that's ended: Make active (fees start this month) or Cancel.
async function trialSet(v){const [id,st]=String(v).split(":"),p=students().find(x=>x.id===id),n=first(p?p.name:"");
  try{await api("PATCH",`/coach/students/${id}`,{planStatus:st});await coachLoad("roster");toast(st==="active"?`${n} is active. Fees start this month.`:`${n}'s membership is cancelled.`)}catch(e){toast(e.message)}}
/* ----- calendar (coach Classes tab and the student Classes tab) ----- */
const pad2=n=>String(n).padStart(2,"0");
const ymd=d=>`${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const fromYmd=k=>{const [y,m,d]=k.split("-").map(Number);return new Date(y,m-1,d)};
const addDays2=(k,n)=>{const d=fromYmd(k);d.setDate(d.getDate()+n);return ymd(d)};
const weekStart=k=>{const d=fromYmd(k);d.setDate(d.getDate()-((d.getDay()+6)%7));return ymd(d)};
const todayK=()=>ymd(new Date());
function calState(who){const st=who==="coach"?(COACH.cal=COACH.cal||{mode:"week",sel:todayK(),anchor:todayK()}):(S.ui.bcal=S.ui.bcal||{mode:"week",sel:null,anchor:todayK()});return st}
function byDay(list){const g={};list.forEach(c=>{const k=dayKey(c.startsAt);(g[k]=g[k]||[]).push(c)});Object.values(g).forEach(a=>a.sort((x,y)=>new Date(x.startsAt)-new Date(y.startsAt)));return g}
// A day button reads like it looks ("10 Tuesday November, 2 classes"), says which day is picked, and which is today.
function dayAria(d,n,t,sel){const x=fromYmd(d),f=o=>x.toLocaleDateString("en-ZA",o);
  return ` aria-label="${x.getDate()} ${esc(f({weekday:"long"}))} ${esc(f({month:"long"}))}, ${n} class${n===1?"":"es"}" aria-pressed="${d===sel}"${d===t?' aria-current="date"':""}`}
function calHeader(who,st,g){
  const k=who==="coach"?"coach":"book",t=todayK();
  if(st.mode==="month"){
    const first=fromYmd(st.anchor.slice(0,8)+"01"),label=first.toLocaleDateString(undefined,{month:"long",year:"numeric"});
    let d=weekStart(ymd(first));const cells=[];
    for(let i=0;i<42;i++){const inM=fromYmd(d).getMonth()===first.getMonth();if(i>=35&&!inM)break;const n=(g[d]||[]).length;
      cells.push(`<button class="mcell${inM?"":" out"}${d===t?" today":""}${d===st.sel?" sel":""}" data-a="calday" data-k="${k}" data-v="${d}"${dayAria(d,n,t,st.sel)}><span>${fromYmd(d).getDate()}</span>${n?`<i>${n}</i>`:""}</button>`);d=addDays2(d,1)}
    return `<div class="calnav"><button class="btn ghost" data-a="calnav" data-k="${k}" data-v="-1" aria-label="Previous month">‹</button><b>${esc(label)}</b><button class="btn ghost" data-a="calnav" data-k="${k}" data-v="1" aria-label="Next month">›</button></div>
      <div class="mgrid">${DN.map(n=>`<span class="mdow">${n[0]}</span>`).join("")}${cells.join("")}</div>`}
  const ws=weekStart(st.anchor),we=addDays2(ws,6),f=x=>fromYmd(x).toLocaleDateString(undefined,{day:"numeric",month:"short"});
  const days=[0,1,2,3,4,5,6].map(i=>{const d=addDays2(ws,i),n=(g[d]||[]).length;return `<button class="wday${d===t?" today":""}${d===st.sel?" sel":""}" data-a="calday" data-k="${k}" data-v="${d}"${dayAria(d,n,t,st.sel)}><small>${DN[i]}</small><b>${fromYmd(d).getDate()}</b><i>${n?n:""}</i></button>`}).join("");
  return `<div class="calnav"><button class="btn ghost" data-a="calnav" data-k="${k}" data-v="-1" aria-label="Previous week">‹</button><b>${esc(f(ws))} – ${esc(f(we))}</b>${ws!==weekStart(t)?`<button class="linkbtn small" data-a="caltoday" data-k="${k}">Today</button>`:""}<button class="btn ghost" data-a="calnav" data-k="${k}" data-v="1" aria-label="Next week">›</button></div>
    <div class="wstrip">${days}</div>`}
function calRow(c){
  const priv=c.kind==="private",past=clsEnd(c)<Date.now(),fill=c.capacity?Math.min(100,Math.round(100*c.going/c.capacity)):null;
  const who=priv?(c.attendees&&c.attendees.length?esc(c.attendees.map(a=>a.name).join(", ")):"Open slot"):"";
  return swipeWrap(`<button class="calrow${priv?" priv":""}${past?" past":""}" data-a="classopen" data-v="${c.id}">
    <span class="cr-time mono"><span>${timeHTML(c.startsAt)}</span><small>${c.durationMin} min</small></span>
    <span class="cr-body"><b>${esc(c.title)}</b><small>${[priv?"Private":typeTag(c),priv?"":c.level,c.coach,priv&&c.priceCents?money(c.priceCents,API.me.gym.currency):""].filter(Boolean).map(esc).join(" · ")}</small>${priv?`<small class="${c.attendees&&c.attendees.length?"ok":""}">${priv&&c.attendees&&c.attendees.length?"Booked by ":""}${who}</small>`:""}</span>
    ${priv?"":`<span class="cr-cap mono"><b>${c.going}${c.capacity?`<small>/${c.capacity}</small>`:""}</b><small>${past?"came":"booked"}</small>${fill!==null?`<span class="cap"><i style="width:${fill}%"></i></span>`:""}${c.waiting?`<small class="w">+${c.waiting} waiting</small>`:""}</span>`}</button>`,{edit:["classeditid",c.id],del:["classdelask",c.id]})}
function coachClasses(){
  if(!API.comps)loadComps();
  const st=calState("coach"),cs=COACH.classes||[],g=byDay(cs),t=todayK();
  const ws=weekStart(st.anchor),weekHas=[0,1,2,3,4,5,6].some(i=>(g[addDays2(ws,i)]||[]).some(c=>c.kind!=="private"));
  const day=d=>`<section class="stack calday"><div class="row between"><h2 class="label">${esc(d===t?"Today":fromYmd(d).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"short"}))}</h2>${d>=t?`<button class="btn sm" data-a="classnewday" data-v="${d}">+ Add</button>`:""}</div>
    ${(API.comps||[]).filter(c=>c.startsOn<=d&&(c.endsOn||c.startsOn)>=d).map(c=>`<button class="compbar" data-a="compopen" data-v="${c.id}">🏆 ${esc(c.name)} <small>${c.entered} on the team</small></button>`).join("")}
    ${(g[d]||[]).length?`<div class="calrows">${g[d].map(calRow).join("")}</div>${(()=>{try{return localStorage.getItem("jf.swiped")}catch(e){return 1}})()?"":`<p class="swipetip">Tip: swipe a class right to edit it, left to delete it.</p>`}`:`<p class="small muted">No classes${d>=t?". Tap + Add to plan one.":"."}</p>`}</section>`;
  return `<section class="stack">${typeof progSchedRow==="function"?progSchedRow():""}
    <div class="row" style="flex-wrap:nowrap"><button class="btn primary grow" data-a="classnew">+ Plan a class</button><button class="btn" data-a="privnew">+ Private slots</button></div>
    ${seg("Calendar view","calmode",[["week","Week"],["month","Month"]],st.mode,"seg2",' data-k="coach"')}
    ${calHeader("coach",st,g)}
    ${day(st.sel||t)}
    ${st.mode==="week"&&weekHas&&!(gymProfile().timetable||[]).length?`<button class="btn full" data-a="copyweek">Copy this week's classes to next week</button>`:""}
    ${!cs.length?`<div class="empty">No classes yet. Tap + Plan a class and pick Every week: it stays on the calendar 8 weeks ahead by itself. Or import your timetable in the Gym tab.</div>`:""}
  </section>`}
async function calMove(k,dir){const st=calState(k==="coach"?"coach":"book");
  if(st.mode==="month"){const d=fromYmd(st.anchor.slice(0,8)+"01");d.setMonth(d.getMonth()+dir);st.anchor=ymd(d);st.sel=ymd(d)}
  else{st.anchor=addDays2(weekStart(st.anchor),7*dir);st.sel=k==="coach"||st.sel?(st.anchor<todayK()&&addDays2(st.anchor,6)>=todayK()?todayK():st.anchor):null}
  if(k==="coach")await ensureRange(st.anchor);else{const ok=API.classes;if(!ok)loadClasses(true)}render()}
async function ensureRange(k){const d=fromYmd(k);if(COACH.rFrom&&d>=COACH.rFrom&&d<=COACH.rTo)return;await coachLoad("classes",k)}
async function copyWeek(){
  const st=calState("coach"),ws=weekStart(st.anchor),list=(COACH.classes||[]).filter(c=>c.kind!=="private"&&dayKey(c.startsAt)>=ws&&dayKey(c.startsAt)<=addDays2(ws,6));
  const out=list.map(c=>{const d=new Date(c.startsAt);d.setDate(d.getDate()+7);return {title:c.title,startsAt:d.toISOString(),durationMin:c.durationMin,capacity:c.capacity,coach:c.coach,level:c.level,discipline:c.discipline||"",kind:"class",shared:c.shared,plan:{focus:"",notes:"",ids:[]}}});
  if(!out.length)return;
  try{const j=await api("POST","/coach/classes/bulk",{classes:out});st.anchor=addDays2(ws,7);st.sel=st.anchor;await coachLoad("classes",st.anchor);toast(`Copied ${j.added} class${j.added===1?"":"es"} to next week${j.skipped?` (${j.skipped} already there)`:""}.`)}catch(e){toast(e.message)}}

/* ----- adding and editing a class ----- */
function knownTitles(){const m=new Map();(gymProfile().timetable||[]).forEach(r=>{const t=r.title+(r.level&&!r.title.toLowerCase().includes(r.level.toLowerCase())?` (${r.level})`:"");if(!m.has(t.toLowerCase()))m.set(t.toLowerCase(),t)});
  (COACH.classes||[]).filter(c=>c.kind!=="private").forEach(c=>{if(!m.has(c.title.toLowerCase()))m.set(c.title.toLowerCase(),c.title)});return [...m.values()].sort()}
function classAutofill(title){
  const f=document.getElementById("classform");if(!f||!title)return;const tl=title.trim().toLowerCase();
  const last=(COACH.classes||[]).filter(c=>c.title.toLowerCase()===tl).sort((a,b)=>new Date(b.startsAt)-new Date(a.startsAt))[0];
  const tt=(gymProfile().timetable||[]).find(r=>(r.title+(r.level?` (${r.level})`:"")).toLowerCase()===tl||r.title.toLowerCase()===tl);
  const set=(id,v)=>{const el=document.getElementById(id);if(el&&v!==undefined&&v!==null&&v!=="")el.value=v};
  const cp=v=>setCoachPick(document.getElementById("c-coach"),v);
  set("c-type",(last&&last.discipline)||(tt&&tt.type)||guessType(title));
  if(last){set("c-dur",last.durationMin);set("c-cap",last.capacity||"");cp(last.coach);set("c-level",last.level);set("c-time",fmtHM(last.startsAt))}
  else if(tt){cp(tt.coach);set("c-level",tt.level);set("c-time",tt.start);if(tt.end){const [a,b]=tt.start.split(":").map(Number),[c2,d]=tt.end.split(":").map(Number);const m=(c2*60+d)-(a*60+b);if(m>=15)set("c-dur",m)}}}
/* Coach picker: the gym's coach accounts plus coaches from its profile; a free name for guests. */
function coachNames(){const m=new Map(),add=n=>{n=String(n||"").trim();if(n&&!m.has(n.toLowerCase()))m.set(n.toLowerCase(),n)};
  ((COACH.roster||{}).people||[]).filter(p=>p.role==="coach").map(p=>p.name).concat((gymProfile().coaches||[]).map(c=>c.name)).sort((a,b)=>String(a).localeCompare(String(b))).forEach(add);
  const me=String(API.me.name||"").trim(),rest=[...m.values()].filter(n=>n.toLowerCase()!==me.toLowerCase());return me?[me,...rest]:rest}
function coachField(id,cur,isEdit){const names=coachNames();cur=String(cur||"").trim();
  if(names.length<2)return `<label class="f">Coach<input id="${id}" name="coach" value="${esc(cur)}"></label>`;
  const has=names.some(n=>n.toLowerCase()===cur.toLowerCase()),opts=names.map(n=>`<option${n.toLowerCase()===cur.toLowerCase()?" selected":""}>${esc(n)}</option>`).join("");
  return `<label class="f">Coach<select id="${id}" name="coach" data-coachpick="1">${isEdit&&!cur?`<option value="" selected>Not set</option>`:""}${cur&&!has?`<option selected>${esc(cur)}</option>`:""}${opts}<option value="__other">Someone else…</option></select><input id="${id}-other" name="coachOther" placeholder="Coach's name" aria-label="Coach's name" hidden style="margin-top:8px"></label>`}
const coachVal=f=>{const s=f.querySelector('[name="coach"]'),o=f.querySelector('[name="coachOther"]');return s?(s.value==="__other"?(o&&o.value||"").trim():s.value.trim()):""};
function setCoachPick(el,v){if(!el||!v)return;if(el.tagName==="SELECT"&&![...el.options].some(o=>o.value===v)){const o=document.createElement("option");o.textContent=v;el.insertBefore(o,el.querySelector('option[value="__other"]'))}el.value=v;const x=document.getElementById(el.id+"-other");if(x)x.hidden=true}
/* Class types: a gym runs more than jiu-jitsu. */
const CLASS_TYPES=["BJJ","BJJ No-Gi","MMA","Muay Thai","Boxing","Kickboxing","Wrestling","Judo","Karate","Taekwondo","Krav Maga","Self-defence","Strength & conditioning","CrossFit","HIIT","Yoga","Pilates","Open mat","Other"];
const TYPE_GUESS=[[/no[- ]?gi|grappling|submission/i,"BJJ No-Gi"],[/\bgi\b|bjj|jiu|jitsu/i,"BJJ"],[/\bmma\b|mixed martial/i,"MMA"],[/muay|thai\b/i,"Muay Thai"],[/kick ?box/i,"Kickboxing"],[/box/i,"Boxing"],[/wrestl/i,"Wrestling"],[/judo/i,"Judo"],[/karate/i,"Karate"],[/taekwon|\btkd\b/i,"Taekwondo"],[/krav/i,"Krav Maga"],[/self[- ]?def/i,"Self-defence"],[/yoga/i,"Yoga"],[/pilates/i,"Pilates"],[/crossfit/i,"CrossFit"],[/hiit|boot ?camp|circuit/i,"HIIT"],[/strength|conditioning|s ?& ?c\b|weights|lifting/i,"Strength & conditioning"],[/open mat/i,"Open mat"]];
const guessType=t=>{for(const [re,v] of TYPE_GUESS)if(re.test(t||""))return v;return ""};
// Show the type next to a class unless its name already says it ("Muay Thai Fundamentals").
// Belt readiness and technique suggestions are BJJ advice: only for BJJ and no-gi classes (or classes with no style set), not Muay Thai, boxing or yoga.
const isBJJ=c=>{const d=c.discipline||guessType(c.title);return !d||/^BJJ/.test(d)};
const typeTag=c=>{const d=c.discipline||"";return d&&!String(c.title||"").toLowerCase().includes(d.toLowerCase().split(" ")[0])?d:""};
const fmtHM=iso=>{const d=new Date(iso);return pad2(d.getHours())+":"+pad2(d.getMinutes())};
function classForm(c,onDay){
  const st=calState("coach"),def=onDay||(st.sel&&st.sel>todayK()?st.sel:addDays2(todayK(),1));
  const date=c?dayKey(c.startsAt):def,time=c?fmtHM(c.startsAt):"18:00";
  S.ui.cplan=S.ui.cplan||{ids:(c&&c.plan&&c.plan.ids||[]).slice()};
  const picked=S.ui.cplan.ids.filter(id=>TM[id]).map(id=>`<button type="button" class="chip" data-a="cplanrm" data-v="${id}">${esc(TM[id].n)} <span class="x">×</span></button>`).join("");
  const priv=c&&c.kind==="private",hasPlan=c&&c.plan&&(c.plan.focus||c.plan.notes||(c.plan.ids||[]).length);
  S.ui.sheet={k:"classform",id:c&&c.id};S.ui.stack=[];
  openSheet(`${sheetHead(c?"Edit class":"Add a class")}<form id="classform" class="stack-lg" novalidate>
    <label class="f">Class<input id="c-title" name="title" list="c-titles" autocomplete="off" value="${esc(c?c.title:"")}" placeholder="e.g. Fundamentals, Muay Thai, Kids"></label>
    <datalist id="c-titles">${knownTitles().map(t=>`<option value="${esc(t)}">`).join("")}</datalist>
    ${c?"":`<p class="small muted" style="margin-top:-12px">Pick a class you've run before and the rest fills itself in.</p>`}
    <div class="grid2"><label class="f">Date<input id="c-date" name="date" type="date" value="${date}"></label><label class="f">Start<input id="c-time" name="time" type="time" value="${time}"></label></div>
    <div class="grid2"><label class="f">Minutes<input id="c-dur" name="dur" type="number" inputmode="numeric" min="15" max="600" value="${c?c.durationMin:60}"></label><label class="f">Spots<input id="c-cap" name="cap" type="number" inputmode="numeric" min="1" max="500" value="${c&&c.capacity?c.capacity:""}" placeholder="No limit"></label></div>
    <div class="grid2"><label class="f">Style<input id="c-type" name="discipline" list="c-types" autocomplete="off" value="${esc(c?c.discipline||"":"")}" placeholder="e.g. Muay Thai"></label><datalist id="c-types">${CLASS_TYPES.map(t=>`<option value="${esc(t)}">`).join("")}</datalist><label class="f">Level<input id="c-level" name="level" value="${esc(c?c.level||"":"")}" placeholder="All levels"></label></div>
    ${coachField("c-coach",c?c.coach:API.me.name,!!c)}
    ${c&&c.weekly?`<p class="small muted">This changes this week's class only. To change it every week, edit the weekly timetable in Gym details.</p>`:""}
    ${c?"":`<label class="f">Repeat<select id="c-repeat" name="repeat">${repeatOpts(date)}</select></label>`}
    <div class="grid2"><label class="f">Group or private<select id="c-kind" name="kind"><option value="class"${priv?"":" selected"}>Group class</option><option value="private"${priv?" selected":""}>Private lesson</option></select></label>
      <label class="f" id="c-price-wrap"${priv?"":" hidden"}>Price (${esc(API.me.gym.currency||"ZAR")})<input id="c-price" name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${c&&c.priceCents?c.priceCents/100:""}"></label></div>
    ${typeof progClassHint==="function"&&!priv?progClassHint(date):""}<details class="planbox"${hasPlan?" open":""}><summary>Lesson plan (optional)</summary><div class="stack-lg" style="padding-top:12px">
      <label class="f">Focus<input id="c-focus" name="focus" value="${esc(c&&c.plan?c.plan.focus||"":"")}" placeholder="e.g. Half guard bottom: underhook and dogfight"></label>
      <div class="stack"><label class="f" for="c-add">Techniques to teach</label><select id="c-add" data-cplan="1"><option value="">Add a technique…</option>${techOptions()}</select><div class="chips" id="cplan-chips">${picked}</div></div>
      <div class="f"><span class="row between" style="flex-wrap:nowrap"><label for="c-notes">Notes</label>${micBtn("c-notes")}</span><textarea id="c-notes" name="notes" placeholder="Warm-up, drills, positional rounds…">${esc(c&&c.plan?c.plan.notes||"":"")}</textarea></div>
      <label class="row small"><input id="c-shared" name="shared" type="checkbox"${!c||c.shared?" checked":""}> Show the plan to students so they can study before class</label></div></details>
    ${c?`<button class="btn danger" type="button" data-a="classdel" data-v="${c.id}">Delete class</button>`:""}
  </form>`,false,{act:`<button class="btn primary grow" type="submit" form="classform">${c?"Save class":"Add class"}</button>`});
  // An edit sends only what this coach changed, so two coaches editing the same class don't undo each other.
  if(c){S.ui.sheet.orig=classBodyOf(document.getElementById("classform"));S.ui.sheet.at=c.startsAt}
}
// Every week is the usual choice for a class still to come. A class on a day already here or gone (to take its register) is just that once.
const repeatOpts=date=>{const once=date<=todayK();return `<option value="weekly"${once?"":" selected"}>Every week</option><option value="0"${once?" selected":""}>Just this once</option>`};
function classRepeatFor(date){const r=document.getElementById("c-repeat");if(r&&!r.dataset.set)r.value=date&&date<=todayK()?"0":"weekly"}
function classBodyOf(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  const when=new Date(`${v("date")}T${v("time")||"18:00"}`);
  return {title:v("title").trim(),startsAt:when.toISOString(),durationMin:Number(v("dur"))||60,shared:form.querySelector("[name=shared]").checked,plan:{focus:v("focus"),notes:v("notes"),ids:(S.ui.cplan||{ids:[]}).ids},
    kind:v("kind")||"class",capacity:v("cap")?Number(v("cap")):null,coach:coachVal(form),level:v("level"),discipline:v("discipline").trim()||guessType(v("title")),priceCents:v("kind")==="private"&&v("price")?Math.round(Number(v("price"))*100):null}}
async function submitClass(form){
  const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  if(!v("title").trim()){toast("Give the class a name.");return}
  const when=new Date(`${v("date")}T${v("time")||"18:00"}`);if(isNaN(when)){toast("Pick a date and time.");return}
  const body=classBodyOf(form),sh=S.ui.sheet||{},id=sh.id,weekly=!id&&v("repeat")==="weekly",reps=weekly&&body.kind==="private"?8:0;
  const mine=id&&sh.orig?Object.fromEntries(Object.entries(body).filter(([k,x])=>JSON.stringify(x)!==JSON.stringify(sh.orig[k]))):body;
  try{
    if(id&&!Object.keys(mine).length){toast("No changes to save.")}
    // Every week: a row on the gym's weekly timetable, which keeps it on the calendar 8 weeks ahead. Private slots: the next 8 weeks.
    else if(weekly&&!reps){const j=await api("POST","/coach/timetable/slot",body,formKey(form));GYM.data=null;loadGym(true);
      toast(`Added. ${body.title} is on the calendar every ${when.toLocaleDateString(undefined,{weekday:"long"})}, 8 weeks ahead, and stays that way.`,j.undo?{label:"Undo",fn:()=>slotUndo(j.undo,when)}:undefined)}
    else if(reps>1){const list=[];for(let i=0;i<reps;i++){const d=new Date(when);d.setDate(d.getDate()+7*i);list.push({...body,startsAt:d.toISOString()})}
      const j=await api("POST","/coach/classes/bulk",{classes:list});toast(`Added ${j.added} weekly class${j.added===1?"":"es"}${j.skipped?` (${j.skipped} already there)`:""}.`)}
    else if(id){await api("PUT",`/classes/${id}`,{...mine,wasStartsAt:sh.at});toast("Class saved.")}
    else{await api("POST","/classes",body,formKey(form));toast("Class added. Students can book it now.")}
    S.ui.cplan=null;hideSheet();const st=calState("coach");st.sel=ymd(when);st.anchor=st.sel;await coachLoad("classes",st.anchor);coachGo("schedule")}
  catch(e){toast(e.message);
    // Another coach moved it meanwhile: open it again as it is now, with this coach's other changes still in the form.
    if(e.status===409&&e.data&&e.data.class){const c=e.data.class,{startsAt,...keep}=mine;S.ui.cplan=null;classForm(c);const base=S.ui.sheet;S.ui.cplan=null;classForm({...c,...keep});Object.assign(S.ui.sheet,{orig:base.orig,at:base.at})}}
}
// Undo "Added": a new weekly class comes off the timetable with its classes (any already booked stay, as one-offs).
async function slotUndo(u,when){try{await api("POST","/coach/timetable/slot/undo",u);GYM.data=null;loadGym(true);await coachLoad("classes",ymd(when));render();toast("Undone.")}catch(e){toast(e.message)}}
// Undo "Class deleted": it's back as it was, and the "cancelled" notice goes.
async function classRestore(c){try{await api("POST","/coach/classes/restore",{class:c});await coachLoad("classes",dayKey(c.startsAt));render();toast("Undone. The class is back.")}catch(e){toast(e.message)}}
async function classSheet(id){
  S.ui.sheet={k:"class",id};S.ui.stack=[];S.ui.addPick=false;S.ui.clsQ="";
  openSheet(`${sheetHead("Class")}<div class="empty">Loading who's coming…</div>`);
  let j;try{j=await api("GET",`/coach/classes/${id}`)}catch(e){toast(e.message);hideSheet();render();return}
  S.ui.classData=j;drawClassSheet();
}
function drawClassSheet(keep){
  const {class:c,attendees}=S.ui.classData,waitlist=S.ui.classData.waitlist||[];const going=attendees.filter(a=>a.going),bjj=isBJJ(c);
  const rows=attendees.map(a=>{const g=goalOf(a),ar=areasFor(a.mastery,g),lo=ar.slice().sort((x,y)=>x.pct-y.pct)[0];
    return `<div class="attrow"><div><b>${esc(a.name)}</b> ${beltChip(a.belt,a.stripes)}<br><span class="small muted">${c.kind==="private"&&a.priceCents!==undefined?`<b class="mono">${a.pack?"From a pack":esc(money(a.priceCents,API.me.gym.currency)+(a.priceLabel?" · "+a.priceLabel:""))}</b> · `:""}${c.kind==="private"&&a.privatesLeft!==undefined?`${privN(a.privatesLeft)} left · `:""}${bjj&&!a.kid?`${readinessFor(a.mastery,g)}% ready for ${BELT[g].to}${lo?" · weakest: "+esc(lo.n):""}`:""}</span></div>
      <button class="chip" data-a="attend" data-v="${a.id}" aria-pressed="${!!a.attended}">${a.attended?(a.self?"✓ Checked in":"✓ Here"):"Mark here"}</button></div>`}).join("");
  // Suggested focus from everyone who's coming
  let sug="";
  if(going.length&&bjj){
    const tot={};going.forEach(a=>areasFor(a.mastery,goalOf(a)).forEach(x=>{(tot[x.n]=tot[x.n]||{n:x.n,f:x.f,s:0,c:0});tot[x.n].s+=x.pct;tot[x.n].c++}));
    const areas=Object.values(tot).map(x=>({...x,avg:Math.round(x.s/x.c)})).sort((a,b)=>a.avg-b.avg);const weak=areas[0];
    const stuck={},tapped={};going.forEach(a=>{Object.entries(a.stuck||{}).forEach(([k,n])=>stuck[k]=(stuck[k]||0)+n);Object.entries(a.tapped||{}).forEach(([k,n])=>tapped[k]=(tapped[k]||0)+n)});
    const topStuck=Object.entries(stuck).filter(([k])=>POS[k]).sort((a,b)=>b[1]-a[1]).slice(0,3),topTap=Object.entries(tapped).filter(([k])=>TM[k]).sort((a,b)=>b[1]-a[1]).slice(0,3);
    const pool=TECH.filter(t=>t.p!=="plus"&&beltOf(t)==="blue"&&weak&&weak.f(t)).map(t=>({t,avg:going.reduce((s,a)=>s+Math.min(4,Number((a.mastery||{})[t.id])||0),0)/going.length})).sort((a,b)=>a.avg-b.avg).slice(0,4);
    const inPlan=new Set((c.plan&&c.plan.ids)||[]);
    sug=`<section class="panel accent"><h2 class="label">Suggested focus</h2>
      ${weak?`<p>Weakest area for the ${going.length} coming: <b>${esc(weak.n)}</b> (${weak.avg}% on average).</p>`:""}
      ${topStuck.length?`<p class="small">Getting stuck in: ${topStuck.map(([k,n])=>`${esc(POS[k].l)} ×${n}`).join(", ")}</p>`:""}
      ${topTap.length?`<p class="small">Getting tapped by: ${topTap.map(([k,n])=>`${esc(TM[k].n)} ×${n}`).join(", ")}</p>`:""}
      ${pool.length?`<div class="list">${pool.map(x=>`<div class="row between" style="flex-wrap:nowrap;border-top:1px solid var(--line);padding-block:6px"><span><b>${esc(x.t.n)}</b><br><span class="small muted">Group average: ${LEVELS[Math.round(x.avg)].n}</span></span>${inPlan.has(x.t.id)?`<span class="small" style="color:var(--good);font-weight:700">In plan</span>`:`<button class="btn" data-a="addtoplan" data-v="${x.t.id}">Add to plan</button>`}</div>`).join("")}</div>`:""}</section>`;
  }
  const p=c.plan||{};
  openSheet(`${sheetHead("Class")}<div class="stack-lg"><div><h1>${esc(c.title)}</h1><p class="muted">${esc(fmtWhen(c.startsAt))} · ${c.durationMin} min${c.shared?"":" · plan hidden from students"}</p></div>
    <section class="stack"><h2 class="label">The plan</h2>${p.focus?`<p><b>${esc(p.focus)}</b></p>`:""}${(p.ids||[]).filter(id=>TM[id]).length?`<div class="list">${p.ids.filter(id=>TM[id]).map(id=>tRow(TM[id])).join("")}</div>`:`<p class="small muted">No techniques picked yet.</p>`}${p.notes?`<p class="small">${esc(p.notes)}</p>`:""}</section>
    ${sug}
    <section class="stack"><div class="row between"><h2 class="label">Who's coming</h2><span class="small muted mono">${going.filter(a=>a.attended).length?`${attendees.filter(a=>a.attended).length} here · `:""}${going.length}${c.capacity?"/"+c.capacity:""} going</span></div>
      ${going.some(a=>!a.attended)&&new Date(c.startsAt).getTime()-Date.now()<3*36e5?`<button class="btn primary" data-a="attendall">Mark all here (${going.filter(a=>!a.attended).length})</button>`:""}
      ${rows||`<div class="empty">Nobody has booked yet. Students book from Classes or their Home screen.</div>`}${addPicker(c,attendees)}</section>
    ${waitlist.length?`<section class="stack"><h2 class="label">Waitlist (${waitlist.length})</h2><div class="list">${waitlist.map((a,i)=>`<div class="attrow"><span><b>${i+1}. ${esc(a.name)}</b> ${beltChip(a.belt,a.stripes)}</span><span class="small muted">gets the next spot</span></div>`).join("")}</div></section>`:""}
  </div>`,keep,{act:`<button class="btn grow" data-a="classedit" data-v="${c.id}">Edit plan</button>`});
}
// Coaches put someone on a class or private themselves (students who aren't on the app too, and anyone the gym's rules wouldn't let book).
// The regulars ("Usually here": same weekday and time in the last 4 weeks) come first, with one button to mark them all; the coach unticks anyone absent.
function addPicker(c,attendees){const have=new Set(attendees.filter(a=>a.going||a.attended).map(a=>a.id)),us=new Set(S.ui.classData.usual||[]);
  const regs=COACH.roster?students().filter(p=>p.active&&!have.has(p.id)&&us.has(p.id)):[],soon=new Date(c.startsAt).getTime()-Date.now()<3*36e5;
  const markAll=regs.length&&soon?`<button class="btn primary" data-a="clsusual">Mark the usual ${regs.length} here</button>`:"";
  if(!S.ui.addPick)return `${markAll}<button class="btn" data-a="clsaddopen">+ Add a student</button>`;
  if(!COACH.roster)return `<p class="small muted">Loading your students…</p>`;
  const ppl=students().filter(p=>p.active&&!have.has(p.id)).sort((a,b)=>us.has(b.id)-us.has(a.id)),q=S.ui.clsQ||"",nr=regs.length;
  return `<div class="panel stack" id="clsadd"><div class="row between"><h2 class="label">Add a student</h2><button class="linkbtn small" data-a="clsaddopen" data-v="0">Done</button></div>
    <input id="cls-q" type="search" placeholder="Search your students" aria-label="Search your students" autocomplete="off" value="${esc(S.ui.clsQ||"")}">
    <p class="small muted" style="margin:0">${c.kind==="private"?"They're booked at their private price, like booking it themselves.":"They're booked like they booked it themselves."}${new Date(c.startsAt).getTime()<=Date.now()?" This class has started, so they're marked here.":""}</p>
    ${markAll}<div class="list addlist">${ppl.map((p,i)=>`${nr&&i===0?`<h3 class="label">Usually here</h3>`:nr&&i===nr?`<h3 class="label">Everyone else</h3>`:""}<button class="trow" data-a="clsadd" data-v="${p.id}"${personMatch(p,q)?"":" hidden"} style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(p.name)}${p.offline?` <span class="pill">Not on app</span>`:""}</span><span class="small" style="color:var(--blue);font-weight:700">Add</span></button>`).join("")||`<p class="small muted">Everyone's already on it.</p>`}</div></div>`}
// Mark all here: everyone booked who isn't ticked yet, in one tap, with Undo (unticks just those). Each person still has their own toggle.
async function markAllHere(){const cd=S.ui.classData;if(!cd||markAllHere.busy)return;const c=cd.class,ids=cd.attendees.filter(a=>a.going&&!a.attended).map(a=>a.id);if(!ids.length)return;markAllHere.busy=true;
  try{await api("PUT",`/coach/classes/${c.id}/attendance`,{userIds:ids,attended:true});cd.attendees.forEach(a=>{if(ids.includes(a.id))a.attended=true});drawClassSheet(true);COACH.classes=null;coachLoad("classes");
    toast(`Marked ${ids.length} here.`,{label:"Undo",fn:async()=>{try{await api("PUT",`/coach/classes/${c.id}/attendance`,{userIds:ids,attended:false});const d=S.ui.classData;if(d&&d.class.id===c.id){d.attendees.forEach(a=>{if(ids.includes(a.id))a.attended=false});if(S.ui.sheet&&S.ui.sheet.k==="class")drawClassSheet(true)}COACH.classes=null;coachLoad("classes");toast("Undone.")}catch(e){toast(e.message)}}})}
  catch(e){toast(e.message)}finally{markAllHere.busy=false}}
async function classUsual(){const cd=S.ui.classData,c=cd.class,us=new Set(cd.usual||[]),have=new Set(cd.attendees.filter(a=>a.going||a.attended).map(a=>a.id));
  const ids=students().filter(p=>p.active&&us.has(p.id)&&!have.has(p.id)).map(p=>p.id);if(!ids.length)return;
  try{await api("PUT",`/coach/classes/${c.id}/attendance`,{userIds:ids,attended:true,going:true});
    S.ui.classData=await api("GET",`/coach/classes/${c.id}`);drawClassSheet(true);COACH.classes=null;coachLoad("classes");toast(`Marked ${ids.length} here. Untick anyone who isn't.`)}catch(e){toast(e.message)}}
async function classAdd(id){const cd=S.ui.classData,c=cd.class,started=new Date(c.startsAt).getTime()<=Date.now(),p=students().find(x=>x.id===id);
  try{await api("PUT",`/coach/classes/${c.id}/attendance`,{userId:id,attended:started,going:true});
    S.ui.classData=await api("GET",`/coach/classes/${c.id}`);drawClassSheet(true);COACH.classes=null;coachLoad("classes");toast(`${p?p.name:"They"}${started?" marked here.":" added."}`)}catch(e){toast(e.message)}}
// Who's on the comp team: entered in a competition that's still to come.
function compTeamIds(){const s=new Set();upcomingComps().forEach(c=>(c.team||[]).forEach(x=>{if(x.status==="entered")s.add(String(x.id))}));return s}
const MEMF=[["all","All"],["owing","Owing"],["risk","At risk"],["kids","Kids"],["comp","Comp team"],["coaches","Coaches"]];
function coachRoster(){
  const all=students(),head=isHead(),q=COACH.q,coaches=((COACH.roster||{}).people||[]).filter(p=>p.role==="coach");
  if(!API.comps)loadComps();
  const team=compTeamIds(),ws=weekStart(todayK()),act=all.filter(p=>p.active);
  const sets={all,owing:head?all.filter(owesNow):[],risk:act.filter(p=>p.visits&&p.visits.segment==="at_risk"),kids:all.filter(p=>p.parentName),comp:all.filter(p=>team.has(p.id)),coaches,
    new:act.filter(p=>Date.now()-new Date(p.joined).getTime()<30*864e5),week:act.filter(p=>p.visits&&p.visits.last&&dayKey(p.visits.last)>=ws)};
  let f=COACH.memFilter||"all";if(!sets[f]||(f==="owing"&&!head))f="all";
  const show=MEMF.filter(([k])=>k==="owing"?head:k==="coaches"?coaches.length>1:true);
  const tile=(k,n,l,tone)=>`<button class="mtile${tone?" "+tone:""}" data-a="memfilter" data-v="${k}" aria-pressed="${f===k}"><b>${n}</b><span>${l}</span></button>`;
  const list=sets[f].filter(p=>personMatch(p,q));
  const ups=API.comps?upcomingComps().length:0;
  return `<section class="stack">
    <div class="mtiles">${tile("week",sets.week.length,"trained this week","")}${tile("risk",sets.risk.length,"at risk",sets.risk.length?"warn":"")}${tile("new",sets.new.length,"new","")}</div>
    <div class="row" style="flex-wrap:nowrap"><input id="r-q" type="search" placeholder="Search" value="${esc(COACH.q)}" aria-label="Search members" style="flex:1"><button class="btn" data-a="addstu">+ Add</button></div>
    <div class="chips memchips" role="group" aria-label="Show">${show.map(([k,l])=>`<button class="chip" data-a="memfilter" data-v="${k}" aria-pressed="${f===k}">${l} <b>${sets[k].length}</b></button>`).join("")}</div>
    <div class="list" id="roster-list">${list.map(p=>{const vs=p.visits||{};
      return `<button class="trow mem" data-a="student" data-v="${p.id}">${mav(p.name,p.belt)}<span><span class="nm">${esc(p.name)}${p.active?"":` <span class="pill plain">Inactive</span>`}${p.offline?` <span class="pill">Not on app</span>`:""}${p.sameAs?` <span class="pill due">Possible duplicate</span>`:""}</span><span class="meta">${beltChip(p.belt,p.stripes)}${p.role==="coach"?"<span>Coach</span>":`<span>${esc(lastTrained(vs))}</span>`}${p.parentName?`<span>Kid · ${esc(p.parentName==="Parent"?"parent":p.parentName)}</span>`:""}${vs.segment==="at_risk"?`<span class="segtag at_risk">At risk</span>`:""}</span></span>${head?feePill(p):""}</button>`}).join("")||`<div class="empty">${!all.length?(API.preview?"Your members go here. Once it's yours: send your invite link (members join in a tap), bring everyone over from your WhatsApp group with a screenshot of it, or add people who aren't on the app with + Add.":"No members yet. Send your invite link from the Gym tab, or tap + Add."):"Nobody here."}</div>`}</div>
    <div class="list navrows"><button class="navrow" data-a="coachgo" data-v="comps"><span><b>Competitions</b><span class="small muted">${ups?`${ups} coming up`:"Add one, see who's entered"}</span></span><span class="chev" aria-hidden="true">›</span></button>
      <button class="navrow" data-a="moreinsights"><span><b>More insights</b><span class="small muted">Visits, class times, belt reviews</span></span><span class="chev" aria-hidden="true">›</span></button></div></section>`;
}
// More insights: the charts and lists that used to be a tab of their own, in a sheet.
function insightsSheet(keep){S.ui.sheet={k:"insights"};S.ui.stack=[];openSheet(`${sheetHead("Members")}<div class="stack-lg"><h1>More insights</h1>${coachInsights()}</div>`,keep)}
async function studentSheet(id){
  const from=S.ui.sheet&&S.ui.sheet.k==="insights"?"insights":null;S.ui.sheet={k:"student",id,from};S.ui.stack=from?["insights","student"]:[];openSheet(`${sheetHead("Student")}<div class="empty">Loading…</div>`,false,from?{back:"‹ Back"}:undefined);
  let j;try{j=await api("GET",`/coach/students/${id}`)}catch(e){toast(e.message);hideSheet();render();return}
  let claim=null;if(j.student.offline){try{claim=(await api("POST",`/coach/students/${id}/claim-link`)).url}catch(e){}}
  const s=j.student,g=goalOf(s),ar=areasFor(s.mastery,g),cur=COACH.roster.currency,dup=(((COACH.roster||{}).people||[]).find(p=>p.id===String(id))||{}).sameAs;
  const stuck=Object.entries(s.stuck||{}).filter(([k])=>POS[k]).sort((a,b)=>b[1]-a[1]).slice(0,3),tapped=Object.entries(s.tapped||{}).filter(([k])=>TM[k]).sort((a,b)=>b[1]-a[1]).slice(0,3);
  const rp=(((COACH.roster||{}).people||[]).find(p=>p.id===String(id)));
  openSheet(`${sheetHead(s.role==="coach"?"Coach":"Student")}<div class="stack-lg"><div><h1>${esc(s.name)}${s.head?` <span class="pill ok">Head coach</span>`:""}${isHead()&&s.role==="student"?" "+feePill(rp):""}</h1><p class="muted small">${s.parentName?`Kid${s.parentName==="Parent"?"":` · parent ${esc(s.parentName)}`}${s.parentAccount?" (on the app)":""}${s.email?" · ":""}`:""}${esc(s.email)}${s.offline?`${s.email?" · ":""}<span class="pill">Not on the app</span>`:""}</p>
      ${s.parentAccount?`<p class="small muted">On ${esc(s.parentAccount)}'s login. <button class="linkbtn small" data-a="unlinkask" data-v="${esc(id)}">Unlink from this login</button></p>`:""}</div>
    ${dup?`<section class="panel accent stack"><p class="small"><b>Possible duplicate.</b> ${s.offline?`${esc(dup.name)} signed up on the app with the same name or number.`:`You also added ${esc(dup.name)}, who isn't on the app, with the same name or number.`} If it's the same person, ${isHead()?"merge them so their payments and classes are in one place.</p>":"ask your head coach to merge them, so their payments and classes are in one place.</p>"}${isHead()?`<button class="btn" style="justify-self:start" data-a="mergeask" data-v="${esc(s.offline?id:dup.id)},${esc(s.offline?dup.id:id)}">Merge</button>`:""}</section>`:""}
    ${s.offline?`<section class="panel stack"><p class="small">${esc(first(s.name))} isn't on the app yet. Their invite link signs them straight into this record, so their plan, payments and classes carry over.</p>${claim?`<div class="row">${s.phone?waBtn(`Hi ${hiName(s)}, join ${gymName()} on JitsFlow to book classes${s.parentName?` for ${first(s.name)}`:""}, see your membership and pay your fees: ${claim}`,"Invite on WhatsApp",{phone:s.phone,kind:"claim_invite"}):""}<input id="claim-url" value="${esc(claim)}" hidden><button class="btn" data-a="copytext" data-v="claim-url">Copy invite link</button></div>`:""}<button class="linkbtn small" style="color:var(--ink-2);justify-self:start" data-a="studelask" data-v="${s.id}">Remove ${esc(first(s.name))}</button></section>`:""}
    <section class="beltwrap"><div class="row between"><div><div class="bignum mono">${readinessFor(s.mastery,g)}%</div><p class="muted small">Ready for ${BELT[g].to} belt</p></div>${beltChip(s.belt,s.stripes)}</div>
      <div class="areas">${ar.map(x=>`<div class="area"><span>${esc(x.n)}</span><span class="track"><span class="fill" style="width:${x.pct}%"></span></span><span class="mono">${x.pct}%</span></div>`).join("")}</div>
      <p class="small muted">${s.visits?`${s.visits.d28} classes in the last 4 weeks (${s.visits.p28} the 4 before)${s.visits.streak>1?`, ${s.visits.streak}-week streak`:""}${s.visits.last?`, last trained ${esc(fmtDate(s.visits.last.slice(0,10)))}`:""}. ${s.visits.sinceRank} classes since their last promotion. `:""}${s.n30} sessions logged in 30 days.${stuck.length?" Stuck in: "+stuck.map(([k,n])=>esc(POS[k].l)+" ×"+n).join(", ")+".":""}${tapped.length?" Tapped by: "+tapped.map(([k,n])=>esc(TM[k].n)+" ×"+n).join(", ")+".":""}</p></section>
    <form id="studentform" class="stack"><h2 class="label">${isHead()?"Rank, fee and notes":"Rank and notes"}</h2>
      <div class="grid2"><label class="f">Belt<select id="s-belt" name="belt">${["white","blue","purple","brown","black"].map(b=>`<option value="${b}"${s.belt===b?" selected":""}>${b[0].toUpperCase()+b.slice(1)}</option>`).join("")}</select></label>
      <label class="f">Stripes<select id="s-stripes" name="stripes">${[0,1,2,3,4].map(n=>`<option${s.stripes===n?" selected":""}>${n}</option>`).join("")}</select></label></div>
      ${isHead()?`<h2 class="label">Membership</h2>
      <div class="grid2"><label class="f">Plan<select id="s-plan" name="plan"><option value="">No plan</option>${(COACH.roster.plans||[]).map(p=>`<option value="${p.id}"${s.planId===p.id?" selected":""}>${esc(p.name)} · ${money(p.priceCents,cur)}</option>`).join("")}</select></label>
      <label class="f">Status<select id="s-status" name="pstatus">${["active","trial","paused","cancelled"].map(x=>`<option value="${x}"${(s.planStatus||"active")===x?" selected":""}>${cap1(x)}</option>`).join("")}</select></label></div>
      ${pauseBox(s)}${statusNote(s,cur)}
      <label class="f">Started<input id="s-started" name="pstarted" type="date" value="${esc(s.planStarted||"")}"></label>
      <label class="f">Monthly fee override (${esc(cur)})<input id="s-fee" name="fee" type="number" inputmode="decimal" min="0" step="0.01" value="${s.feeOverride!=null?s.feeOverride/100:""}" placeholder="${(s.feeCents||0)/100} from plan or gym fee"></label>
      ${s.accessCents||s.privatesCents?`<p class="small muted">This month: ${[s.accessCents&&`access fee ${money(s.accessCents,cur)}`,s.privatesCents&&`privates with no lessons left ${money(s.privatesCents,cur)}`].filter(Boolean).join(", ")}.</p>`:""}`:""}
      <label class="f">Parent's name (for a kid)<input id="s-parent" name="parent" value="${esc(s.parentName||"")}" placeholder="Leave empty for adults" autocomplete="off"></label>
      <div class="row" style="flex-wrap:nowrap;align-items:flex-end"><label class="f" style="flex:1">${s.parentName?"Parent's WhatsApp":"WhatsApp number"}<input id="s-phone" name="phone" type="tel" inputmode="tel" value="${esc(s.phone||"")}" placeholder="e.g. 082 123 4567"></label>${s.phone?waBtn(`Hi ${hiName(s)}, `,"Message",{phone:s.phone,kind:"student"}):""}</div>
      <div class="f"><span class="row between" style="flex-wrap:nowrap"><label for="s-notes">Coach notes (only coaches see these)</label>${micBtn("s-notes")}</span><textarea id="s-notes" name="notes">${esc(s.notes||"")}</textarea></div>
      <label class="row small"><input id="s-active" name="active" type="checkbox"${s.active?" checked":""}> Active student</label></form>
    ${s.role==="student"?privSection(j.privates,s):""}
    ${isHead()?`<section class="stack"><div class="row between"><h2 class="label">Payments</h2><button class="btn" data-a="paynew" data-v="${s.id}">Record payment</button></div>
      ${j.payments.length?`<div class="list">${j.payments.map(p=>p.status==="rejected"?goneRow(p,s.name):`<div class="sess"><div class="row between"><b>${money(p.amountCents,p.currency)}${p.status==="test"?` <span class="pill">TEST</span>`:""}</b><span class="small muted">${esc(fmtDate(p.paidOn))}${coversText(p)}</span></div>${p.packName||p.packLessons?`<span class="small">${esc(packText(p))}</span>`:""}${p.reference?`<span class="small muted">${esc(p.reference)}</span>`:""}</div>`).join("")}</div>`:`<div class="empty">No payments recorded.</div>`}</section>`:""}
    ${(j.classes||[]).length?`<section class="stack"><h2 class="label">Recent classes</h2><div class="list">${j.classes.slice(0,8).map(x=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:6px"><span>${x.kind==="private"?"🔒 ":""}${esc(x.title)}</span><span class="small muted">${esc(fmtWhen(x.startsAt))}${x.attended?" · ✓":""}</span></div>`).join("")}</div></section>`:""}
    ${!s.offline&&s.role==="student"?`<button class="linkbtn small" style="color:var(--ink-2);justify-self:start" data-a="studelask" data-v="${s.id}">Remove ${esc(first(s.name))} from your gym</button>`:""}
    <section class="stack"><h2 class="label">Recent sessions</h2>${j.logs.length?j.logs.slice(0,8).map(l=>`<div class="sess"><b>${esc(fmtDate(l.date))} · ${esc(l.type||"Class")}</b><span class="small muted">${Number(l.mins)||0} min · ${Number(l.rolls)||0} rolls${(l.tapped||[]).filter(i=>TM[i]).length?" · tapped by "+l.tapped.filter(i=>TM[i]).map(i=>esc(TM[i].n)).join(", "):""}</span>${l.fix?`<span class="small">Fix: ${esc(l.fix)}</span>`:""}</div>`).join(""):`<div class="empty">No sessions logged yet.</div>`}</section>
  </div>`,false,{act:s.role==="coach"&&!isHead()&&String(s.id)!==String(API.me.id)?`<p class="small muted grow">Only the head coach can change another coach's details.</p>`:`<button class="btn primary grow" type="submit" form="studentform">Save</button>`});
}
async function submitStudent(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value;const id=S.ui.sheet.id;
  const fees=isHead()?{feeCents:v("fee")===""?null:Math.round(Number(v("fee"))*100),planId:v("plan")||null,planStatus:v("pstatus")||"active",planStarted:v("pstarted")||null}:{};
  // How long a pause is: sent when they're being paused, or when the coach changed it.
  const pm=form.querySelector("[name=pmonths]:checked"),box=document.getElementById("s-pause");if(isHead()&&fees.planStatus==="paused"&&pm&&(box.dataset.was!=="paused"||pm.value!==box.dataset.len))fees.pauseMonths=Number(pm.value);
  try{await api("PATCH",`/coach/students/${id}`,{belt:v("belt"),stripes:Number(v("stripes")),notes:v("notes"),phone:v("phone")||"",parentName:v("parent")||"",active:form.querySelector("[name=active]").checked,...fees});
    // Back to where they were (the same place in the roster, with the same search), not the top of the list.
    toast(fees.pauseMonths!==undefined?pauseToast(fees.pauseMonths):"Student saved.");await coachLoad("roster");closeSheet()}catch(e){toast(e.message)}}
// Pausing: 1 month (to the end of next month, the default), 2 months, or until the coach restarts it. Fees stop next month: this month
// is still billed, unless it's one of the first 5 days and nothing's paid toward it yet (like the server works it out).
const pauseFrom=s=>{const t=todayK(),cur=t.slice(0,7);return s.pause?s.pause.from:+t.slice(8,10)<=5&&!(s.paidThisMonthCents>0)?cur:monthShift(cur,1)};
const pauseEnd=n=>{const t=todayK();return n?longMon(monthShift(t.slice(0,7),n)):""};
const pauseToast=n=>n?`Paused. Fees start again in ${longMon(monthShift(todayK().slice(0,7),n+1))}, by themselves.`:"Paused until you restart it.";
function pauseBox(s){const p=s.pause,cur=todayK().slice(0,7),len=!p?"1":!p.until?"0":String(Math.max(1,Math.min(2,(Number(p.until.slice(0,4))-Number(cur.slice(0,4)))*12+Number(p.until.slice(5,7))-Number(cur.slice(5,7)))));
  return `<fieldset id="s-pause" class="stack" data-was="${esc(s.planStatus||"")}" data-len="${len}" style="border:0;padding:0;margin:0"${s.planStatus==="paused"?"":" hidden"}><legend class="small"><b>Pause for</b></legend>
    <div class="chips">${[["1",`1 month (to end of ${pauseEnd(1)})`],["2",`2 months (to end of ${pauseEnd(2)})`],["0","Until I say"]].map(([v,l])=>`<label class="chip"><input type="radio" name="pmonths" value="${v}"${v===len?" checked":""}> ${l}</label>`).join("")}</div>
    <p class="small muted">No fees from ${esc(longMon(pauseFrom(s)))}. Months they owe from before stay owed. They're active again by themselves when it ends.</p></fieldset>`}
// What their status means for their fees: what they owe in all, a trial's end, a pause's months, when billing starts.
function statusNote(s,cur){const L=[s.owedCents>0?owedTxt(s,cur):"",s.planStatus==="trial"&&s.trialEnds?`Free trial until ${fmtDate(s.trialEnds)}. It ends when you confirm their first payment.`:"",
    s.pause?`Paused: no fees from ${longMon(s.pause.from)}${s.pause.until?` to the end of ${longMon(s.pause.until)}`:" until you restart it"}.`:"",s.billFrom?`Billing starts in ${longMon(s.billFrom)}.`:""].filter(Boolean);
  return L.length?`<p class="small" id="s-status-note">${L.map(esc).join(" ")}</p>`:""}
/* ----- money: proof of payment, EFT details, recording ----- */
const PMETH={eft:"EFT",cash:"Cash",card:"Card",snapscan:"SnapScan",payfast:"PayFast",other:"Other"};
const coversText=p=>p.forMonths&&p.forMonths.length?` · for ${monthsTxt(p.forMonths)}`:p.months>1?` · covers ${p.months} months`:"";
/* ----- private lessons: packs of credits ----- */
const privN=n=>`${n} private${n===1?"":"s"}`;
const packText=p=>p.packName?`${p.packName}${p.packLessons?` (${p.packLessons} lessons)`:""}`:`${p.packLessons} private lessons`;
const LEDGER={pack:"Bought",used:"Used",booked:"Booked",expired:"Expired"};
function privSection(pv,s){if(!pv)return "";const L=pv.ledger||[];if(!L.length&&!pv.left)return "";
  return `<section class="stack" id="stu-privs"><div class="row between"><h2 class="label">Private lessons</h2><span class="pill${pv.left?" ok":""}">${privN(pv.left)} left</span></div>
    <p class="small muted">${pv.booked?`${pv.booked} booked still to come. `:""}${pv.expiresOn?`The oldest expire on ${esc(fmtDate(pv.expiresOn))}. `:""}${esc(first(s.name))} uses one for each private they're checked into or still booked on when it starts.</p>
    ${L.length?`<div class="list">${L.slice(0,10).map(e=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:6px;flex-wrap:nowrap"><span><b>${esc(LEDGER[e.kind]||e.kind)}</b> <span class="small muted">${esc(e.title||"")}</span></span><span class="small mono">${e.lessons>0?"+":""}${e.lessons} · ${esc(fmtDate(e.day))}</span></div>`).join("")}</div>`:""}</section>`}
// How many months a payment for this student usually covers: a year's plan 12, a term 3, else 1.
// A year or term plan: a payment covers amount ÷ plan price × its months (R8 500 on R8 500 a year is 12 months), like the server works it out.
const TERM={year:12,term:3},termPlan=id=>{const s=students().find(x=>x.id===id),pl=s&&!["paused","cancelled"].includes(s.planStatus)&&(COACH.roster.plans||[]).find(x=>x.id===s.planId);return pl&&TERM[pl.period]&&pl.priceCents>0?pl:null};
const autoCovers=(id,cents)=>{const pl=termPlan(id);return pl?Math.min(24,Math.max(1,Math.round(cents/pl.priceCents*TERM[pl.period]))):1};
// What someone pays when they pay: their fee this month, or a year or term plan's full price (plus anything else due this month).
const owedFor=id=>{const s=students().find(x=>x.id===id);if(!s)return 0;const pl=termPlan(id);if(s.owedCents>0&&!(pl&&!(s.owedMonths||[]).some(o=>o.month<todayK().slice(0,7))))return s.owedCents;
  return pl?(s.accessCents||0)+(s.privatesCents||0)+pl.priceCents:s.feeCents||0};
// Which months the payment will pay, asked of the server as the sheet is filled in (the student, amount, date paid, For and Covers),
// so the sheet always names the months that will be saved. Left alone, For says them; with a month picked, the line under it does.
let forSeq=0;
async function syncFor(){const g=k=>document.getElementById(k),u=g("p-user"),a=g("p-amt"),f=g("p-for"),d=g("p-date"),mo=g("p-months"),pk=g("p-pack"),h=g("p-for-hint");if(!u||!a||!f)return;
  const cents=Math.round(Number(a.value||0)*100),n=++forSeq;let ms=[],j={};
  if(u.value&&cents>0&&!(pk&&pk.value))try{j=await api("GET",`/coach/payments/months?userId=${encodeURIComponent(u.value)}&amountCents=${cents}&paidOn=${encodeURIComponent(d?d.value:"")}&forMonth=${encodeURIComponent(f.value)}${mo&&mo.dataset.set?`&months=${mo.value}`:""}`);ms=j.forMonths||[]}catch(e){}
  if(n!==forSeq||!document.body.contains(f))return;
  // A family payment (more than this kid owes): what goes to their brothers and sisters, said before it's saved.
  const sp=j.split||[],cur=(COACH.roster||{}).currency,nm=first(((students().find(x=>x.id===u.value))||{}).name||"them");
  f.options[0].textContent=!f.value&&sp.length?"Worked out for you (family)":!f.value&&ms.length?`${monthsTxt(ms)} (worked out for you)`:"Worked out for you";
  if(h)h.textContent=!f.value&&sp.length?`${j.keepCents>0?`${money(j.keepCents,cur)} for ${nm}'s ${monthsTxt(ms)}, `:""}${sp.map(x=>`${money(x.cents,cur)} to ${first(x.name)}${x.forMonths&&x.forMonths.length?` (${monthsTxt(x.forMonths)})`:""}`).join(", ")}: it's more than ${nm} owes, so it pays the family. Pick a month to keep it all on ${nm}.`
    :f.value&&ms.length?`Pays ${monthsTxt(ms)}.`:"This month if it's owed, then older months still owed, then next month. Change it if they told you otherwise."}
// Covers follows the student and amount until the coach picks it themselves.
function syncCovers(k){const u=document.getElementById(k+"-user"),a=document.getElementById(k+"-amt"),m=document.getElementById(k+"-months");if(!u||!a||!m||m.dataset.set)return;
  const n=autoCovers(u.value,Math.round(Number(a.value||0)*100));if(![...m.options].some(o=>o.value===String(n)))m.insertAdjacentHTML("beforeend",`<option value="${n}">${n} months</option>`);m.value=String(n);
  const t=document.getElementById(k+"-cov-txt");if(t)t.querySelector("b").textContent=n===1?"1 month":`${n} months`;
  const box=document.getElementById(k+"-covers"),pk=document.getElementById(k+"-pack");if(box&&k==="pop")box.hidden=!!(pk&&pk.value)||!(termPlan(u.value)||n>1)}
const PSRC_S={student:"EFT proof",email:"Emailed proof",upload:"Uploaded proof",manual:"By hand"};
const PSRC={student:"Sent by the student in the app",email:"Forwarded email",upload:"You uploaded it",manual:"Recorded by hand"};
// Big phone photos are shrunk to a JPEG before upload (this also turns iPhone HEIC photos into something every browser and Claude can read).
async function fileToProof(file){
  if(file.size>12*1024*1024)throw new Error("That file is too big. Send a screenshot of the payment instead.");
  const isPdf=file.type==="application/pdf"||/\.pdf$/i.test(file.name);
  if(!isPdf&&(file.size>1.5*1024*1024||!/^image\/(jpeg|png|webp|gif)$/.test(file.type))){
    try{const url=URL.createObjectURL(file);const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
      const k=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);const d=c.toDataURL("image/jpeg",.85);return {name:file.name.replace(/\.\w+$/,"")+".jpg",data:d.split(",")[1]}}catch(e){}}
  const d=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(new Error("Couldn't read that file."));r.readAsDataURL(file)});
  return {name:file.name,data:String(d).split(",")[1]}}
function proofLine(p){const r=p.read,cur=p.currency;if(!r)return "";if(r.reading)return `<span class="small muted">Reading the proof…</span>`;
  const bits=[r.amountCents?money(r.amountCents,cur):"",r.date?esc(fmtDate(r.date)):"",r.reference?`ref ${esc(r.reference)}`:"",r.payer?`from ${esc(r.payer)}`:"",r.bank?esc(r.bank):""].filter(Boolean);
  return bits.length?`<span class="small">Proof says: ${bits.join(" · ")}</span>`:r.error?`<span class="small muted">${esc(r.error)} Open it and fill in the amount.</span>`:""}
function proofFlags(p){const r=p.read||{},f=[];if(r.duplicateOf)f.push("Looks like a payment you already have");if(r.isPayment===false)f.push("Doesn't look like a proof of payment");
  if(r.amountCents&&p.amountCents&&r.amountCents!==p.amountCents)f.push(`Proof shows ${money(r.amountCents,p.currency)}`);if(r.match==="name")f.push("Matched by name: check it's the right person");if(r.otherRef)f.push(`Reference ${r.otherRef} is another student's`);if(r.match==="several names")f.push("More than one student could match");
  return f.map(x=>`<span class="pill due">${esc(x)}</span>`).join("")}
function bankRows(b){return [["Account holder",b.holder],["Bank",b.bank],["Account number",b.account,1],["Branch code",b.branch,1],["Account type",b.type]].filter(r=>r[1])
  .map(([k,v,c])=>`<div class="kv"><span class="small muted">${k}</span><span class="mono">${esc(v)}</span>${c?`<button class="linkbtn small" data-a="copy" data-v="${esc(String(v).replace(/\s/g,""))}">Copy</button>`:"<span></span>"}</div>`).join("")}
// Proofs with the student and amount filled in and nothing to look at twice: these can be confirmed together.
const popReady=p=>p.status==="pending"&&p.userId&&p.amountCents>0&&!(p.read||{}).reading&&!proofFlags(p);
async function popAll(){const ids=(COACH.payments||[]).filter(popReady).map(p=>p.id);if(!ids.length)return;let n=0;
  try{for(const id of ids){await api("PATCH",`/coach/payments/${id}`,{status:"confirmed"});n++}}catch(e){toast(e.message)}
  await coachLoad();if(!n)return;const done=ids.slice(0,n);
  toast(`Confirmed ${n} payment${n>1?"s":""}.`,{label:"Undo",fn:async()=>{try{for(const id of done)await api("PATCH",`/coach/payments/${id}`,{status:"pending"});await coachLoad();toast("Undone. They're back under To check.")}catch(e){toast(e.message)}}})}
function coachPayments(){
  const ps=COACH.payments||[],cur=COACH.roster.currency,ppl=students(),byId=Object.fromEntries((COACH.roster.people||[]).map(p=>[p.id,p])),ready=ps.filter(popReady);
  if(COACH.payInfo===undefined){COACH.payInfo=null;api("GET","/coach/gym/pay").then(j=>{COACH.payInfo=j;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  const pi=COACH.payInfo,bank=(pi&&pi.pay)||{},ok=ps.filter(p=>p.status==="confirmed"),pend=ps.filter(p=>p.status==="pending"),recent=ps.filter(p=>p.userId&&(p.status==="confirmed"||p.status==="test"||p.status==="refunded")),gone=ps.filter(p=>p.status==="rejected");
  const mStart=new Date();mStart.setDate(1);const mk=ds(mStart);const month=ok.filter(p=>p.paidOn>=mk);
  const due=ppl.filter(p=>p.active&&owing(p)),unmatched=ok.filter(p=>!p.userId),og=S.ui.openG||{};
  return `<section class="stack">
    ${pend.length?`<p class="small"><b>${pend.length} to check</b> on the Money page. <button class="linkbtn small" data-a="moneyview" data-v="month">Check them</button></p>`:""}
    <div class="grid2"><label class="btn primary" for="pop-up" style="cursor:pointer">Upload proof</label><button class="btn" data-a="paynew">Record a payment</button></div>
    <input type="file" id="pop-up" accept="image/*,application/pdf" hidden>
    <p class="small muted" style="margin-top:-6px">JitsFlow reads a proof's amount and reference and finds the student. You confirm.</p>
    ${unmatched.length?`<h2 class="label">Not matched to a student (${unmatched.length})</h2><div class="list">${unmatched.map(p=>`<div class="sess"><div class="row between"><b>${money(p.amountCents,p.currency)}</b><span class="small muted">${esc(fmtDate(p.paidOn))}</span></div><span class="small muted">${esc(p.reference||p.emailSubject||"")}</span><select data-assign="${p.id}" aria-label="Assign to a student"><option value="">Assign to…</option>${ppl.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div>`).join("")}</div>`:""}
    <h2 class="label">Recent payments</h2>${recent.length?`<div class="list">${recent.slice(0,40).map(p=>swipeWrap(`<div class="sess"><div class="row between"><b>${esc((byId[p.userId]||{}).name||"Former student")}${p.status==="test"?` <span class="pill">TEST</span>`:""}</b><b class="mono">${money(p.amountCents,p.currency)}</b></div><span class="small muted">${esc(fmtDate(p.paidOn))}${p.packLessons?" · "+esc(packText(p)):coversText(p)}${p.method?" · "+esc(PMETH[p.method]||p.method):""}${p.reference?" · "+esc(p.reference):""}${p.source==="email"?" · from email":p.source==="student"?" · sent in the app":""}${p.hasProof?` · <a href="/api/payments/${p.id}/proof" target="_blank" rel="noopener">proof</a>`:""}</span>${p.source==="paystack"?psLine(p):""}${p.family?`<span class="small">Part of a family payment of ${money(p.family.totalCents,p.currency)} · <button class="linkbtn small" data-a="payunsplit" data-v="${esc(p.family.of)}">Undo split</button></span>`:""}</div>`,{del:["paydelask",p.id]})).join("")}</div>`:`<div class="empty">No payments recorded yet.</div>`}
    ${gone.length?`<h2 class="label">Not received (${gone.length})</h2><p class="small muted" style="margin-top:-6px">Set aside in the last 30 days. Restore one if the money turns up.</p><div class="list">${gone.map(p=>goneRow(p,(byId[p.userId]||{}).name)).join("")}</div>`:""}</section>`;
}
// A proof marked Not received (Payments, and the member's sheet): greyed, with why, and Restore.
const goneRow=(p,name)=>`<div class="sess gone" data-gone="${esc(p.id)}"><div class="row between"><b>${esc(name||(p.userId?"Former student":"No student"))}</b><b class="mono">${p.amountCents?money(p.amountCents,p.currency):"No amount"}</b></div>
  <span class="small muted">${esc(fmtDate(p.paidOn))} · Not received${rejLine(p)?` · ${esc(rejLine(p))}`:""}${p.hasProof?` · <a href="/api/payments/${p.id}/proof" target="_blank" rel="noopener">proof</a>`:""}</span>
  <button class="linkbtn small" style="align-self:flex-start" data-a="payrestore" data-v="${esc(p.id)}">Restore</button></div>`;
// A card payment through Paystack, in Money: its fees, a refund (done or on its way), a chargeback, and Refund.
// A refund that failed says so plainly, with why and Try again (until it's tried again or dismissed). A chargeback says how much is
// at risk, by when it's answered, and what happens next.
const psFailed=p=>{const rs=p.refunds||[],last=rs[rs.length-1];return last&&last.status==="failed"&&!last.dismissed?last:null};
const dayMon=d=>new Date(d).toLocaleDateString(undefined,{day:"numeric",month:"short"});
function cbLine(p){const cb=p.chargeback,c=p.currency;if(!cb)return "";
  if(cb.status==="open")return `<span class="small cbline"><span class="pill bad">Chargeback</span> <b>${money(cb.cents,c)} at risk</b>${cb.dueAt?` · answer by ${esc(dayMon(cb.dueAt))}`:""}<br><span class="muted">The member asked their bank for this money back. Our team answers Paystack for you, and emails you if we need proof (like their attendance).</span></span>`;
  if(cb.status==="lost")return `<span class="small cbline"><span class="pill bad">Chargeback lost</span> The bank gave ${money(cb.cents,c)} back to the member, so it no longer counts as paid and they owe it again.</span>`;
  return `<span class="small cbline"><span class="pill ok">Chargeback won</span> You keep it.</span>`}
function psLine(p){const c=p.currency,bits=[p.feeCents?`JitsFlow fee ${money(p.feeCents,c)}`:"",p.pspFeeCents?`Paystack fee ${money(p.pspFeeCents,c)}`:"",p.refundedCents?`${money(p.refundedCents,c)} refunded`:""].filter(Boolean),f=psFailed(p);
  const can=(p.status==="confirmed"||p.status==="test")&&p.dispute!=="open"&&p.dispute!=="lost"&&(p.refundLeftCents===undefined||p.refundLeftCents>0);
  return `${cbLine(p)}${f?`<span class="small refundfail"><b class="bad-t">Refund of ${money(f.cents,c)} failed${f.reason?`: ${esc(f.reason)}`:""}.</b> Nothing was refunded.${can?` <button class="linkbtn small" data-a="refundask" data-v="${esc(p.id)}:retry">Try again</button>`:""} <button class="linkbtn small" data-a="refunddismiss" data-v="${esc(p.id)}:${esc(f.id)}">Dismiss</button></span>`:""}<span class="small">${p.status==="refunded"&&p.dispute!=="lost"?`<span class="pill">Refunded</span> `:""}${esc(bits.join(" · "))}${p.refundPending?`${bits.length?" · ":""}refund on its way`:can&&!f?`${bits.length?" · ":""}<button class="linkbtn small" data-a="refundask" data-v="${esc(p.id)}">Refund</button>`:""}</span>`}
const ordinal=d=>`${d}${d===1||d===21?"st":d===2||d===22?"nd":d===3||d===23?"rd":"th"}`;
function moneySetup(){const pi=COACH.payInfo,bank=(pi&&pi.pay)||{},og=S.ui.openG||{};
  if(COACH.payInfo===undefined){COACH.payInfo=null;api("GET","/coach/gym/pay").then(j=>{COACH.payInfo=j;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  return `<section class="stack">
    <details class="more" data-g="m-bank"${pi&&!bank.account&&!bank.link&&og["m-bank"]!==false||og["m-bank"]?" open":""}><summary><span><b>How students pay</b><br><span class="small muted">${bank.account?`${esc(bank.bank||"Bank")} · ${esc(bank.account)}`:bank.link?"Payment link":"Add your bank details"}</span></span><span class="chev" aria-hidden="true">›</span></summary><div class="body stack">
      <p class="small">Members see these with their own reference, so every EFT says who paid.</p>
      <form id="bankform" class="stack" novalidate>
        <div class="grid2"><label class="f">Account holder<input name="holder" value="${esc(bank.holder||API.me.gym.name)}"></label><label class="f">Bank<input name="bank" value="${esc(bank.bank||"")}" placeholder="FNB, Capitec…"></label></div>
        <div class="grid2"><label class="f">Account number<input name="account" inputmode="numeric" value="${esc(bank.account||"")}"></label><label class="f">Branch code<input name="branch" inputmode="numeric" value="${esc(bank.branch||"")}"></label></div>
        <div class="grid2"><label class="f">Account type<select name="type">${["","Cheque","Current","Savings","Business"].map(t=>`<option${t===(bank.type||"")?" selected":""}>${t}</option>`).join("")}</select></label><label class="f">Pay link (optional)<input name="link" type="url" value="${esc(bank.link||"")}" placeholder="https://pay.yoco.com/…"></label></div>
        <label class="f">Fees are due on<select name="dueDay">${Array.from({length:28},(_,i)=>i+1).map(d=>`<option value="${d}"${d===(bank.dueDay||1)?" selected":""}>the ${ordinal(d)} of the month</option>`).join("")}</select></label>
        <label class="f">Note for students (optional)<input name="note" value="${esc(bank.note||"")}" placeholder="Fees are due by the 3rd of each month"></label>
        <button class="btn" type="submit">Save payment details</button></form></div></details>
    ${pi?`<div class="panel stack"><h2 class="label">Fee reminders</h2><label class="row small" style="flex-wrap:nowrap"><input id="m-auto" type="checkbox"${pi.autoRemind?" checked":""}> Email everyone who owes on the ${ordinal(bank.dueDay||1)}, and a week later</label><details class="learn small"><summary>Learn more</summary><p class="small muted">Not to anyone paused, on trial, or who paid this week. You can still remind people yourself from Money.</p></details></div>`:""}
    ${cardsPanel()}
    <details class="more" data-g="m-mail"${og["m-mail"]?" open":""}><summary><span><b>Forward proof-of-payment emails</b><br><span class="small muted">A Gmail or Outlook rule to your JitsFlow address</span></span><span class="chev" aria-hidden="true">›</span></summary><div class="body stack">
      ${pi?`${pi.popReady?"":`<p class="small warn-t">Email forwarding is being switched on. You can set up the rule now; emails are read once it's live.</p>`}
      <div class="codebox" style="word-break:break-all">${esc(pi.popAddress)}</div><input id="pop-addr" value="${esc(pi.popAddress)}" hidden><div class="row"><button class="btn sm" data-a="copytext" data-v="pop-addr">Copy address</button><button class="linkbtn small" data-a="popnewaddr">Get a new address</button></div>
      ${pi.popNotice&&pi.popNotice.code?`<div class="insight good"><b>Gmail confirmation code: <span class="mono">${esc(pi.popNotice.code)}</span></b><br><span class="small">Enter it in Gmail › Settings › Forwarding${pi.popNotice.from?` for ${esc(pi.popNotice.from)}`:""} to finish.</span></div>`:""}
      <ol class="small steps qrsteps"><li><span><b>Gmail:</b> Settings › Forwarding › Add a forwarding address, and paste the address above. Gmail sends a code, which appears here within a minute.</span></li>
      <li><span>Then make a filter for your proof-of-payment emails (for example from your bank's notification address, or containing "proof of payment") and choose <i>Forward it to</i> this address.</span></li>
      <li><span><b>Outlook:</b> Settings › Mail › Rules › Add a rule › <i>Forward to</i> this address.</span></li>
      <li><span>Each email shows up under <b>To check</b> with the amount and student filled in. Nothing counts as paid until you confirm it.</span></li></ol>
      <p class="small muted">Keep this address private: anyone who has it can send proofs to your list (you still check each one).</p>`:`<p class="small muted">Loading…</p>`}</div></details>
  </section>`}
async function saveBank(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  try{const j=await api("PATCH","/coach/gym/pay",{holder:v("holder"),bank:v("bank"),account:v("account"),branch:v("branch"),type:v("type"),link:v("link"),note:v("note"),dueDay:Number(v("dueDay")||1)});COACH.money=null;COACH.payInfo={...(COACH.payInfo||{}),pay:j.pay};S.ui.openG={...(S.ui.openG||{}),"m-bank":false};render();toast("Payment details saved. Students see them on the Pay sheet (Home or Me › How to pay).")}catch(e){toast(e.message)}}
async function coachProof(file){toast("Reading the proof…");
  try{const f=await fileToProof(file);const j=await api("POST","/coach/payments/proof",f);await coachLoad("payments");const p=j.payment,who=p.userId&&(students().find(s=>s.id===p.userId)||{}).name;
    popSheet(p.id);toast(p.amountCents?`Read ${money(p.amountCents,p.currency)}${who?` from ${who}`:""}. Check it and confirm.`:"Added. Fill in the amount and confirm.")}catch(e){toast(e.message)}}
function popSheet(id){const p=(COACH.payments||[]).find(x=>x.id===id);if(!p)return;const ppl=students(),cur=COACH.roster.currency,fl=proofFlags(p),n=p.status==="confirmed"?p.months:autoCovers(p.userId,p.amountCents);S.ui.sheet={k:"pop",id};S.ui.stack=[];
  openSheet(`${sheetHead("Check payment")}<form id="popform" class="stack-lg" novalidate><input type="hidden" name="id" value="${p.id}">
    ${proofLine(p)?`<div class="stack" style="gap:4px">${proofLine(p)}${fl?`<div class="row" style="gap:6px">${fl}</div>`:""}</div>`:""}
    ${p.hasProof?`<a class="btn" href="/api/payments/${p.id}/proof" target="_blank" rel="noopener">View the proof</a>`:""}
    <label class="f">Student<select id="pop-user" name="user"><option value="">Pick the student</option>${ppl.map(s=>`<option value="${s.id}"${s.id===p.userId?" selected":""}>${esc(s.name)}</option>`).join("")}</select></label>
    <div class="grid2"><label class="f">Amount (${esc(cur)})<input id="pop-amt" name="amount" type="number" inputmode="decimal" min="0" step="0.01" value="${p.amountCents?p.amountCents/100:""}"></label><label class="f">Date paid<input name="date" type="date" value="${esc(p.paidOn)}"></label></div>
    <div id="pop-covers" class="stack"${!p.packLessons&&(termPlan(p.userId)||n>1)?"":" hidden"}><p class="small" id="pop-cov-txt" style="margin:0">Covers <b>${n===1?"1 month":n+" months"}</b> · <button type="button" class="linkbtn small" data-a="popcov">Change</button></p>
      <label class="f" id="pop-cov-pick" hidden>Covers<select id="pop-months" name="months">${coverOpts(n)}</select></label></div>
    <div class="grid2"><label class="f">Method<select name="method">${Object.entries(PMETH).map(([k,l])=>`<option value="${k}"${k===(p.method||"eft")?" selected":""}>${l}</option>`).join("")}</select></label><label class="f">Reference<input name="ref" value="${esc(p.reference||"")}"></label></div>
    ${packPick("pop-pack",p.packId)}
    <label class="f">Note<input name="note" value="${esc(p.note||"")}"></label></form>`,false,{act:`<button class="btn danger" data-a="poprej" data-v="${p.id}">Not received</button><button class="btn primary grow" type="submit" form="popform">Confirm payment</button>`})}
async function savePop(form,status){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  const pk=form.querySelector("[name=pack]"),cv=document.getElementById("pop-covers");
  try{const j=await api("PATCH",`/coach/payments/${v("id")}`,{userId:v("user")||null,amountCents:Math.round(Number(v("amount"))*100)||0,paidOn:v("date"),method:v("method"),reference:v("ref"),note:v("note"),status:status||"confirmed",...(pk?{packId:pk.value||null}:{}),...(cv&&!cv.hidden?{months:Number(v("months")||1)}:{})});
    hideSheet();await coachLoad();confirmToast(j)}catch(e){toast(e.message)}}
async function popQuick(id,status){try{const j=await api("PATCH",`/coach/payments/${id}`,{status});await coachLoad();confirmToast(j)}catch(e){toast(e.message)}}
// Confirmed, with Undo (back under To check; a family payment's shares come back with it). The member's receipt goes a little
// later, so Undo comes first.
function confirmToast(j){const p=j&&j.payment,cur=(COACH.roster||{}).currency;if(!p)return toast("Payment confirmed.");
  toast("Payment confirmed."+splitTxt(j.split,cur),{label:"Undo",fn:async()=>{try{await api("PATCH",`/coach/payments/${p.id}`,{status:"pending"});await coachLoad();toast("Undone. It's back under To check.")}catch(e){toast(e.message)}}})}
/* Not received: a proof the money for didn't come (or not all of it, or not from them). The head coach picks why (and can add a
   note) right there in the sheet, then it's set aside with Undo. The member is told why in the app and by email, with a link
   to send a new proof; it stays on the coach's lists, greyed, for 30 days, with Restore. */
const REJ_WHY=[["arrived","Money hasn't arrived"],["amount","Wrong amount"],["member","Not this member's"],["other","Other"]];
const REJ_TXT={arrived:"money hasn't arrived",amount:"wrong amount",member:"not this member's",other:""};
const rejLine=p=>[REJ_TXT[p.rejectReason]||"",p.rejectNote?`“${p.rejectNote}”`:""].filter(Boolean).join(" · ");
function rejAsk(id){const sb=document.getElementById("sheetbar"),w=sb&&sb.querySelector(".wrap");if(!w)return;S.ui.rej={id,why:"",bar:w.innerHTML};
  w.innerHTML=`<div class="rejpick stack" id="rejpick" style="gap:8px;padding-bottom:8px"><b class="small">Why wasn't it received?</b><div class="chips" role="group" aria-label="Why">${REJ_WHY.map(([k,l])=>`<button type="button" class="chip" data-a="rejwhy" data-v="${k}" aria-pressed="false">${l}</button>`).join("")}</div>
    <label class="f small">Note for them (optional)<input id="rej-note" maxlength="300" placeholder="e.g. I can only see R500 from you"></label></div>
    <div class="main"><button class="btn back" data-a="rejback">Back</button><button class="btn danger grow" data-a="rejgo" data-v="${esc(id)}">Mark as not received</button></div>`;
  const c=w.querySelector('[data-a="rejwhy"]');if(c)c.focus()}
function rejPick(k){if(!S.ui.rej)return;S.ui.rej.why=k;document.querySelectorAll('#rejpick [data-a="rejwhy"]').forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.v===k)));
  if(k==="other"){const n=document.getElementById("rej-note");if(n)n.focus()}}
function rejBack(){const R=S.ui.rej,w=document.querySelector("#sheetbar .wrap");if(R&&w)w.innerHTML=R.bar;S.ui.rej=null}
async function rejGo(id){const R=S.ui.rej||{},note=((document.getElementById("rej-note")||{}).value||"").trim();if(!R.why){toast("Pick why it wasn't received.");return}
  const p=(COACH.payments||[]).find(x=>x.id===id),nm=p&&p.userId&&(students().find(x=>x.id===p.userId)||{}).name;
  try{await api("PATCH",`/coach/payments/${id}`,{status:"rejected",reason:R.why,reasonNote:note});S.ui.rej=null;hideSheet();await coachLoad();
    toast(`Marked as not received.${nm?` We'll tell ${first(nm)} why.`:""}`,{label:"Undo",fn:()=>payRestore(id)})}catch(e){toast(e.message)}}
// Undo, or Restore later (Payments, or the member's sheet): back under To check, and the member isn't told (or no more than they were).
async function payRestore(id,btn){if(btn)btn.disabled=true;
  try{await api("PATCH",`/coach/payments/${id}`,{status:"pending"});await coachLoad();if(S.ui.sheet&&S.ui.sheet.k==="student")studentSheet(S.ui.sheet.id);toast("Restored. It's back under To check.")}
  catch(e){toast(e.message);if(btn)btn.disabled=false}}

/* ----- students: fees and paying by EFT ----- */
// Leaving the gym. Someone who still owes is told how much first, with Pay now or Leave anyway (the coach still sees it in Money).
async function leaveSheet(){if(!API.pay)await loadPay();const p=API.pay,g=esc((API.me.gym||{}).name||"your gym"),owe=myOwed(p);
  const keep=`You keep your account, technique library and training log. You stop being a member of ${g}: your bookings are cancelled, and its coaches no longer see you. You can join a gym again with a gym code.`;
  if(!owe)return confirmSheet("Leave your gym?",keep,["leavegymyes",""],"Leave gym");
  S.ui.sheet={k:"confirm"};S.ui.stack=[];
  openSheet(`${sheetHead("Leave your gym?")}<div class="stack-lg"><h1>Leave your gym?</h1><p class="insight warn"><b>You still owe ${money(owe,p.currency)} to ${g}.</b></p><p>${keep}</p></div>`,false,
    {act:`<button class="btn danger grow" data-a="leavegymyes">Leave anyway</button><button class="btn primary grow" data-a="mypay">Pay now</button>`})}
async function loadPay(){if(!API.me||!API.me.gym||isCoach())return;try{API.pay=(await api("GET","/me/pay")).pay;API.payAt=Date.now()}catch(e){}}
/* Money screens stay current while the app is open (a coach confirms a proof, a card payment lands): a member's fees are asked for
   again when the app comes back into view or they switch tabs, once they're more than 30 seconds old, and every time the Pay sheet
   opens (what's known shows first, then it's updated in place). The head coach's Money and Payments the same way. One request at a
   time; nothing is redrawn while someone's typing, or when nothing changed. */
function payFresh(maxAge){if(!API.me||!API.me.gym||isCoach()||API.payBusy||!API.pay)return;if(maxAge&&Date.now()-(API.payAt||0)<maxAge)return;
  const was=JSON.stringify(API.pay);API.payBusy=true;
  loadPay().finally(()=>{API.payBusy=false;if(JSON.stringify(API.pay||null)===was)return;const sh=S.ui.sheet,a=document.activeElement,typing=a&&a.matches&&a.matches("input,textarea,select");
    if(sh&&sh.k==="mypay"){if(!typing&&!document.getElementById("sheet").hidden)myPaySheet(true)}
    else if(document.getElementById("sheet").hidden&&["map","me","classes"].includes(S.ui.tab))render()})}
function coachFresh(maxAge){if(!API.me||!isHead()||COACH.payBusy||!COACH.payments||Date.now()-(COACH.payAt||0)<maxAge)return;COACH.payBusy=true;const M=COACH.money;
  Promise.all([api("GET","/coach/payments").then(j=>{COACH.payments=j.payments;COACH.payAt=Date.now()}),M?api("GET","/coach/money"+(M.month&&M.month!==M.today.slice(0,7)?`?month=${M.month}`:"")).then(j=>{if(COACH.money===M)COACH.money=j}):null])
    .catch(()=>{}).finally(()=>{COACH.payBusy=false;if(S.ui.tab==="coach"&&document.getElementById("sheet").hidden){const a=document.activeElement;if(!(a&&a.matches&&a.matches("input,textarea,select")))render()}})}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible")return;payFresh(30000);coachFresh(30000)});
// What a student still has to pay: every month still owed (their running balance), less what their coach is checking.
const myOwed=p=>!p?0:Math.max(0,(p.owedCents!==undefined?p.owedCents:p.dueCents-p.paidCents)-(p.pendingAllCents!==undefined?p.pendingAllCents:p.pendingCents));
const PSTAT={pending:["Checking","due"],confirmed:["Received","ok"],rejected:["Not received","bad"],test:["TEST",""],refunded:["Refunded",""]};
// Under a payment in the member's own list: why a proof wasn't received (and what to do), or a card payment their bank took back.
const REJ_MINE={arrived:"The money hasn't arrived in your gym's account yet.",amount:"The amount doesn't match what arrived.",member:"It looks like someone else's payment.",other:""};
const payNote=x=>x.status==="rejected"?`<span class="small rejnote">${esc(REJ_MINE[x.rejectReason]||"")}${x.rejectNote?` Your coach says: “${esc(x.rejectNote)}”`:""} If you've paid, send a new proof of payment.</span>`
  :x.dispute==="lost"?`<span class="small">Your bank gave this payment back to you, so it no longer counts as paid.</span>`:"";
const fullDate=d=>new Date(d+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
// A parent's family (brothers and sisters who share them) when another kid owes too: the family total and a line per kid.
const famPay=p=>{const f=p&&p.family;return f&&f.totalCents>0&&f.kids.some(k=>!k.me&&k.owedCents>0)?f:null};
const famLine=(f,cur)=>`Family total: <b>${money(f.totalCents,cur)}</b> (${f.kids.filter(k=>k.owedCents>0).map(k=>`${esc(first(k.name))} ${money(k.owedCents,cur)}`).join(" · ")}).`;
// Fees live on the Pay sheet (from the Map's "R850 due · Pay" and from Me): where they stand, a dot a month (paid, due, checking,
// processing), then how to pay, packs, saving a card and the history.
const DOTL={paid:"Paid",due:"Due",checking:"Checking",processing:"Processing",none:"Nothing due"};
function feeDots(p){const ds=p.dots||[];if(!ds.some(d=>d.status!=="none"))return ""; // nothing billed in four months: no row of empty dots
  return `<div class="feedots" role="list" aria-label="Your last ${ds.length} months">${ds.map(d=>`<span class="fd ${d.status}" role="listitem" aria-label="${esc(longMon(d.month))}: ${DOTL[d.status]||d.status}"><i aria-hidden="true"></i><small>${esc(shortMon(d.month))}</small></span>`).join("")}</div>`}
// "3 privates left" for students who've bought a pack (or have privates they still owe for).
function privLeftLine(p){const l=p.privatesLeft||{};if(!l.left&&!l.booked&&!(p.privates||[]).length)return "";
  return `<p class="small"><b>${privN(l.left||0)} left</b>${l.booked?` · ${l.booked} booked`:""}${l.left&&l.expiresOn?` · use by ${esc(fmtDate(l.expiresOn))}`:""}${!l.left&&(p.packs||[]).length?". Buy a pack on the Pay sheet.":""}</p>`}
// Card autopay, only when the gym's PayFast takes saved cards (otherwise p.autopay is null and nothing shows).
// Off: one button to save a card. On: what it does, and Stop (with Undo for a few minutes).
const autoWho=a=>a.names&&a.names.length>1?a.names.slice(0,-1).join(", ")+" and "+a.names[a.names.length-1]:"your fees";
// Declined: they pay another way. Not confirmed by PayFast yet: they may well have paid, so nothing to do (the head coach checks).
// Months owed from before the card was saved aren't the card's: said plainly, so they pay those themselves.
const autoBad=a=>a&&a.on&&a.last&&a.last.status==="failed";
const autoWait=a=>a&&a.on&&a.last&&a.last.status==="unsure";
// Who processes card payments for this member's gym: Paystack (JitsFlow's, paying the gym's bank account) or the gym's own PayFast.
const viaPs=p=>!!p&&p.provider==="paystack";
const viaName=p=>viaPs(p)?"Paystack":"PayFast";
// What the Pay sheet says about a saved card when it needs saying: a payment that didn't go through, one still being checked, and
// months from before the card was saved (the card doesn't pay those).
function autoLine(p){const a=p.autopay;if(!a||!a.on)return "";const old=(p.owedMonths||[]).filter(o=>a.from&&o.month<a.from),oc=old.reduce((t,o)=>t+o.cents,0);
  return `${autoBad(a)||autoWait(a)?`<p class="small insight warn" id="autowarn">${autoBad(a)?`<b>Your card payment for ${esc(longMon(a.last.month))} didn't go through.</b> Please pay it another way.`:`We're checking your card payment for ${esc(longMon(a.last.month))} with ${viaName(p)}. There's nothing you need to do.`}</p>`:""}${oc>0?`<p class="small" id="autoold"><b>Your card doesn't pay ${money(oc,p.currency)} for ${esc(monthsLong(old.map(o=>o.month)))}</b>, from before you saved it. Please pay that yourself.</p>`:""}`}
async function autoOn(){toast(`Opening ${viaName(API.pay)}…`);try{const c=await api("POST","/me/autopay",{});jfTrack("autopay_on",{});if(c.url){location.href=c.url;return}payfastGo(c)}catch(e){toast(e.message)}}
async function autoStop(){try{await api("DELETE","/me/autopay");await loadPay();if(S.ui.sheet&&S.ui.sheet.k==="mypay")myPaySheet();else render();
  toast("Stopped. Your card won't be charged.",{label:"Undo",fn:async()=>{try{await api("POST","/me/autopay/undo",{});await loadPay();if(S.ui.sheet&&S.ui.sheet.k==="mypay")myPaySheet();else render();toast("Paying automatically again.")}catch(e){toast(e.message)}}})}catch(e){toast(e.message)}}
// Proofs waiting for the coach (this month or any): then the sheet isn't "paid up" yet, it's being checked.
const pend0=p=>(p.pendingAllCents!==undefined?p.pendingAllCents:p.pendingCents)>0;
// A card payment on its way: being checked right now (back from Paystack's checkout), or one Paystack hasn't confirmed yet (the
// server keeps it until it does). Shown on the fees card and the Pay sheet, and not asked for again, so nobody pays twice.
const procOf=p=>API.psChecking?{cents:API.psChecking.cents||0,now:true}:p&&p.cardProcessing?{cents:p.cardProcessing.cents||0}:null;
const procLine=(p,cur)=>{const pr=procOf(p);return !pr?"":pr.now?`<p class="small" id="feeproc"><b>Checking your card payment…</b> This takes a few seconds.</p>`
  :`<p class="small insight warn" id="feeproc"><b>Card payment processing${pr.cents?` (${money(pr.cents,cur)})`:""}.</b> It shows here once Paystack confirms, so there's no need to pay again.</p>`};
function myPaySheet(keep){const p=API.pay;if(!p)return;const b=p.bank||{},cur=p.currency,back=owesBack(p),td=!back&&termOwed(p),left=td||myOwed(p),ks=p.packs||[],pls=p.plans||[];S.ui.sheet={k:"mypay"};S.ui.stack=[];
  // How to pay: Apple Pay / Google Pay (whichever this phone has), card, EFT. EFT opens the bank details and proof of payment;
  // with no card payments at the gym (and no "coming soon"), EFT is the only way, so it's simply open.
  const tiles=payTiles(p,b),eft=!tiles||S.ui.payEft;
  // Owing for more than this month: one line a month ("October: R850"). Otherwise what makes up this month's fees.
  const parts=td?termLines(p,cur):back?p.owedMonths.map(o=>[longMon(o.month),money(o.cents,cur)]):dueLines(p,cur);
  // Joining a plan to book privates: with one plan to pick, what to pay is its price plus what's due now, and the amounts below say so.
  const ja=p.privateAccess||API.privAccess,one=ja&&!ja.status&&ja.plans.length===1?ja.plans[0]:null,fam=famPay(p),pr=procOf(p),amt=Math.max(0,(fam?fam.totalCents:left)+(one?one.priceCents:0)-(pr?pr.cents:0));
  // Paid up (nothing owed, no family total, not joining a plan): say so first, and nothing is filled in to pay. They can still pay
  // ahead, buy a pack or save a card, but never by one tap on an amount they don't owe.
  const upToDate=amt<=0&&!pend0(p)&&!pr,via=viaName(p),a=p.autopay;
  const row=(l,r,cls="")=>`<div class="row between payline${cls}" style="flex-wrap:nowrap"><span class="small">${l}</span><b class="small mono">${r}</b></div>`;
  // Where they stand, under the amount: the plan and next payment (or trial, pause), a dot a month, credit, privates left, a card problem.
  const dd=p.dueDay||b.dueDay||1,nx=p.next,trialFree=p.planStatus==="trial"&&!p.dueCents&&!myOwed(p);
  const plan=p.term&&p.term.renews?`${esc(p.term.name)} · renews ${esc(fullDate(p.term.renews))}`:trialFree?`Free trial${p.trialEnds?` to ${esc(fullDate(p.trialEnds))}`:""}`
    :p.pause&&p.pause.idle&&!p.dueCents?"On hold while you're away. Book a class to come back.":p.pause&&!p.dueCents?`Paused${p.pause.until?` to end of ${esc(longMon(p.pause.until))}`:""}`
    :p.billFrom&&!p.dueCents?`Starts in ${esc(longMon(p.billFrom))}`:nx?`${p.plan?esc(p.plan.name)+" · ":""}next ${money(nx.cents,cur)} on ${dd} ${esc(shortMon(nx.month))}`:"";
  const status=`${upToDate&&plan?`<p class="small muted" id="payplan">${plan}</p>`:""}${fam?"":feeDots(p)}${p.creditCents>0&&upToDate?`<p class="small">${money(p.creditCents,cur)} paid ahead.</p>`:""}${ks.length?"":privLeftLine(p)}
${autoLine(p)}`;
  openSheet(`${sheetHead(upToDate?"Pay ahead":fam?"Family fees":"Pay your fees")}<div class="stack-lg">${procLine(p,cur)}
    ${upToDate?`<section class="stack" id="paidup"><div class="feeamt"><span class="pill ok">Paid</span><b>You're paid up.</b></div>${status}<p class="small muted">Pay ahead${ks.length?", buy a pack":""} or send a proof below.</p></section>`
      :`<section class="stack" id="paydue"><div class="feeamt"><b class="mono">${money(amt,cur)}</b><span class="small muted">${fam?"Family total":pend0(p)?"Being checked by your coach":esc(back?monthsTxt(p.owedMonths.map(o=>o.month)):td?p.term.name:longMon(p.month||todayK().slice(0,7)))}</span></div>
      ${!fam&&parts.length>1?`<div class="panel stack" style="gap:4px">${parts.map(x=>Array.isArray(x)?row(esc(x[0]),esc(x[1])):`<span class="small">${esc(x)}</span>`).join("")}</div>`:""}${status}</section>`}
    ${fam?`<section class="stack" id="payfamily"><div class="panel stack" style="gap:8px">${fam.kids.filter(k=>k.owedCents>0||k.checking).map(k=>`<div class="row between famline" style="flex-wrap:nowrap"><span class="small"><i class="fdot ${k.owedCents>0?"owed":"checking"}" aria-hidden="true"></i><b>${esc(k.me&&API.me.family&&API.me.family.some(x=>x.id===k.id&&x.self)?"You":first(k.name))}</b> · <span class="muted">${k.owedCents>0?esc(monthsTxt(k.months||[])):"being checked"}</span></span><b class="small mono">${k.owedCents>0?money(k.owedCents,cur):""}</b></div>`).join("")}
      <div class="row between"><b class="small">Family total</b><b class="small mono">${money(fam.totalCents,cur)}</b></div></div><p class="small muted">One payment covers everyone. We split it between them.</p></section>`:""}
    ${ja&&ja.status?`<section class="stack" id="payjoin"><p class="small"><b>${esc(ja.message)}</b> Once it's active again, you can book privates.</p></section>`
    :ja?`<section class="stack" id="payjoin"><h2 class="label">Join to book privates</h2><p class="small"><b>${esc(ja.message)}</b></p>${ja.plans.length?joinPlans(ja,cur):""}
      <p class="small">${one?`Pay <b>${money(one.priceCents,cur)}</b> for ${esc(one.name)}${left?` plus ${money(left,cur)} due now: <b>${money(amt,cur)}</b>`:""}. The amounts below include it.`
        :`Pay the plan's price${left?` plus ${money(left,cur)} due now`:""}.`} Tell your coach which plan; they put you on it.</p>${joinAsk(ja)}</section>`:""}
    ${tiles?`<section class="stack" id="paymethods"><h2 class="label">Pay with</h2>
      ${p.card&&viaPs(p)&&pls.length?`<label class="f">What's it for?<select id="card-for"><option value="">My fees</option>${pls.map(x=>`<option value="${x.id}" data-price="${x.priceCents}"${p.plan&&p.plan.id===x.id&&p.planStatus==="trial"?" selected":""}>Joining: ${esc(x.name)} · ${money(x.priceCents,cur)} ${esc(PERL[x.period]||"")}</option>`).join("")}</select></label>`:""}
      ${p.card?`<label class="f">Amount (${esc(cur)})<input id="card-amt" type="number" inputmode="decimal" min="5" step="0.01" value="${amt?amt/100:""}"${amt?"":` placeholder="Amount to pay ahead"`}></label>`:""}${tiles}
      <p class="small muted" style="margin-top:-6px">${p.card?`Secure checkout with ${viaPs(p)?"Paystack":"PayFast"}. It shows as paid by itself.${viaPs(p)?"":` <button class="linkbtn small" data-a="paycard" data-v="ef">Instant EFT</button>`}`:"Card payments are coming soon. For now, pay by EFT."}</p></section>`:""}
    ${eft?`<div class="stack-lg" id="payeft">
    ${b.account?`<section class="stack"><h2 class="label">Pay by EFT</h2><div class="panel stack" style="gap:8px">${bankRows(b)}
      <div class="kv refrow"><span class="small muted">Reference</span><b class="mono">${esc(p.reference)}</b><button class="linkbtn small" data-a="copy" data-v="${esc(p.reference)}">Copy</button></div></div>
      <p class="small">Always use <b class="mono">${esc(p.reference)}</b> as the reference.${amt?` Amount: <b>${money(amt,cur)}</b>${one?` (${esc(one.name)} ${money(one.priceCents,cur)}${left?` + ${money(left,cur)} due now`:""})`:""}.`:""}</p></section>`:""}
    ${b.link?`<a class="btn${b.account?"":" primary"}" href="${esc(b.link)}" target="_blank" rel="noopener">Pay online</a>`:""}
    ${!b.account&&!b.link?`<p class="small">Your coach hasn't added bank details yet. Ask them how to pay, then send the proof here. Your reference: <b class="mono">${esc(p.reference)}</b>.</p>`:""}
    ${b.note?`<p class="small muted">${esc(b.note)}</p>`:""}
    <section class="stack"><h2 class="label">Already paid?</h2>
      ${ks.length||pls.length?`<label class="f">What's it for?<select id="mypop-pack"><option value="">My fees</option>${ks.map(k=>`<option value="${k.id}" data-price="${k.priceCents}">${esc(k.name)}</option>`).join("")}${pls.map(x=>`<option value="plan:${x.id}" data-price="${x.priceCents}"${p.plan&&p.plan.id===x.id&&p.planStatus==="trial"?" selected":""}>Joining: ${esc(x.name)} · ${money(x.priceCents,cur)} ${esc(PERL[x.period]||"")}</option>`).join("")}</select></label>`:""}
      <label class="f">Amount you paid (${esc(cur)})<input id="mypop-amt" type="number" inputmode="decimal" min="0" step="0.01" value="${amt?amt/100:p.plan&&p.planStatus==="trial"&&pls.length?p.plan.priceCents/100:""}"></label>
      <div class="popzone" id="popzone"><b>Send the proof of payment</b><span class="small muted">A screenshot or your bank's PDF. Your coach checks it.</span>
        <div class="row"><button class="btn" type="button" data-a="poppaste">Paste</button><label class="btn primary" for="mypop" style="cursor:pointer">Choose the proof of payment</label></div></div><input type="file" id="mypop" accept="image/*,application/pdf" hidden></section></div>`:""}
    ${a?`<section class="stack" id="autopay"><h2 class="label">${a.on?"Paid":"Pay"} automatically</h2>${a.on?`<div class="row between" id="autoline" style="flex-wrap:nowrap"><span class="small">Your card${a.card?` (${esc(a.card)})`:""} pays ${esc(autoWho(a))} on the ${ordinal(a.dueDay)}. Only what's owed.</span><button class="btn sm" data-a="autostop">Stop paying automatically</button></div>`
      :`<div class="row between" style="flex-wrap:nowrap"><span class="small">Only what you owe, on the ${ordinal(a.dueDay)} of each month. Stop any time.</span><button class="btn sm" data-a="autoon">Save my card and pay automatically</button></div>
      <details class="learn small"><summary>Learn more</summary><p class="small muted">${viaPs(p)?`You pay ${myOwed(p)>=500?`what's due now (${money(myOwed(p),cur)})`:"a month's fees now"} with ${via} and your card is kept. Then each month we charge only what you owe`:`Each month ${via} charges only what you owe`}, and nothing if you've paid or are paused. You get a receipt each time.</p></details>`}</section>`:""}
    ${ks.length?`<section class="stack" id="mypacks"><h2 class="label">Private lesson packs</h2>${privLeftLine(p)}<div class="list">${ks.map(k=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><span><b>${esc(k.name)}</b><br><span class="small muted">${money(k.priceCents,cur)}${k.expiryMonths?` · ${k.expiryMonths} month${k.expiryMonths>1?"s":""} to use`:""}</span></span>${p.card?`<button class="btn sm" data-a="packcard" data-v="${k.id}">Pay by card</button>`:""}</div>`).join("")}</div>
      <p class="small muted">${p.card?"Or pay":"Pay"} by EFT and pick the pack when you send the proof.</p></section>`:""}
    ${(p.payments||[]).length?`<section class="stack" id="mypayments"><h2 class="label">Your payments</h2><div class="list">${p.payments.map(x=>{const st=PSTAT[x.status]||["",""];return `<div class="sess"><div class="row between"><b class="mono">${x.amountCents?money(x.amountCents,x.currency):"Amount being checked"}</b><span class="pill ${st[1]}">${st[0]}</span></div><span class="small muted">${esc(fmtDate(x.paidOn))}${x.packLessons?" · "+esc(packText(x)):x.status==="confirmed"?esc(coversText(x)):""}${x.method?" · "+esc(PMETH[x.method]||x.method):""}${x.hasProof?` · <a href="/api/payments/${x.id}/proof" target="_blank" rel="noopener">proof</a>`:""}</span>${payNote(x)}</div>`}).join("")}</div></section>`:""}
    ${p.card||a?payTerms("By paying by card or saving a card",via):""}
  </div>`,!!keep)}
// The line under every card checkout button: the terms and refund policy (on the website), and who processes the payment.
const legalA=(u,t)=>`<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
const payTerms=(what="By continuing",via="Payfast")=>`<p class="small muted payterms">${what}, you agree to the ${legalA("/terms/","Terms")} and ${legalA("/refunds/","Refund policy")}. Payments are processed securely by ${via==="PayFast"?"Payfast":via}.</p>`;
// Apple Pay only where the phone or Mac can use it; Google Pay everywhere else (PayFast shows each only where it works).
// Through Paystack: Apple Pay (where it works), card and Capitec Pay; Paystack doesn't offer Google Pay in South Africa. Every
// tile opens Paystack's checkout, which shows the methods it has for this device.
function canApplePay(){try{return !!(window.ApplePaySession&&ApplePaySession.canMakePayments())}catch(e){return false}}
const PAYICON={card:`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 9.5h19" stroke="currentColor" stroke-width="2.4"/><path d="M6 15h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  bank:`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 9.5 12 4l9 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5.5 10.5v6.5M10 10.5v6.5M14 10.5v6.5M18.5 10.5v6.5M3.5 19.5h17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  g:`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z"/><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>`};
function payTiles(p,b){const live=!!p.card,soon=!live&&!!b.cardSoon;if(!live&&!soon)return "";
  const a=live?"paycard":"paysoon",ps=viaPs(p),ap=canApplePay(),gp=!ps&&!ap&&!/iPhone|iPad|iPod/.test(navigator.userAgent),badge=soon?`<span class="pill">Soon</span>`:"";
  const t=(v,label,inner,cls="")=>`<button class="paytile ${cls}" data-a="${a}" data-v="${v}" aria-label="${label}${soon?" (coming soon)":""}">${inner}${badge}</button>`;
  return `<div class="paytiles" role="group" aria-label="How to pay">${ap?t("ap","Apple Pay",`<img class="apmark" src="/img/pay/apple-pay-mark.svg" alt="" width="62" height="40">`):""}${gp?t("gp","Google Pay",`<span class="gpmark">${PAYICON.g}<span>Pay</span></span>`):""}${t("cc","Card",`${PAYICON.card}<span>Card</span>`)}${ps?t("cp","Capitec Pay",`<span class="cpmark"><b>Capitec</b><span>Pay</span></span>`):""}
    <button class="paytile${S.ui.payEft?" on":""}" data-a="payeft" aria-pressed="${!!S.ui.payEft}" aria-label="EFT: bank details and proof of payment">${PAYICON.bank}<span>EFT</span></button></div>`}
// Proof of payment from the clipboard: the Paste button (asks the browser), or pasting/dropping anywhere on the Pay sheet.
async function pasteProof(){try{for(const it of await navigator.clipboard.read()){const ty=it.types.find(x=>/^image\//.test(x));if(ty){const bl=await it.getType(ty);return sendMyProof(new File([bl],"proof."+(ty.split("/")[1]||"png"),{type:ty}))}}
  toast("There's no picture to paste. Take a screenshot of the payment, copy it, then tap Paste.")}catch(e){toast("This browser won't paste here. Tap Choose instead, or long-press and paste.")}}
const popTarget=()=>S.ui.sheet&&S.ui.sheet.k==="mypay"&&document.getElementById("popzone");
const popFile=list=>[...(list||[])].find(f=>/^image\/|\/pdf$/.test(f.type));
document.addEventListener("paste",e=>{if(!popTarget())return;const f=popFile(e.clipboardData&&e.clipboardData.files);if(f){e.preventDefault();sendMyProof(f)}});
document.addEventListener("dragover",e=>{const z=popTarget();if(z&&e.target.closest&&e.target.closest("#popzone")){e.preventDefault();z.classList.add("over")}});
document.addEventListener("dragleave",e=>{const z=popTarget();if(z&&e.target.id==="popzone")z.classList.remove("over")});
document.addEventListener("drop",e=>{const z=popTarget();if(!z||!(e.target.closest&&e.target.closest("#popzone")))return;e.preventDefault();z.classList.remove("over");const f=popFile(e.dataTransfer&&e.dataTransfer.files);if(f)sendMyProof(f);else toast("Drop a picture or PDF of the payment.")});
async function sendMyProof(file){const amt=Number((document.getElementById("mypop-amt")||{}).value||0),w=(document.getElementById("mypop-pack")||{}).value||"",plan=/^plan:/.test(w)?w.slice(5):null,pack=plan?null:w||null;toast("Sending…");
  try{const f=await fileToProof(file);await api("POST","/me/pay/proof",{...f,amountCents:Math.round(amt*100)||0,packId:pack,planId:plan});if(plan)API.mem=undefined;await loadPay();myPaySheet();toast("Sent. Your coach will check it and mark you as paid.");jfTrack("pop_sent",{})}catch(e){toast(e.message)}}
const coverOpts=n=>[1,2,3,4,5,6,7,8,9,10,11,12,...(n>12?[n]:[])].map(m=>`<option value="${m}"${m===n?" selected":""}>${m===1?"1 month":m+" months"}</option>`).join("");
function paySheet(forId){
  const ppl=students(),cur=COACH.roster.currency,amt=forId?owedFor(forId):0,how=lsGet("jf.payMethod")||"eft";S.ui.sheet={k:"pay",back:forId};S.ui.stack=[];
  openSheet(`${sheetHead("Record a payment")}<form id="payform" class="stack-lg" novalidate>
    <label class="f">Student<select id="p-user" name="user"><option value="">Not sure yet</option>${ppl.map(s=>`<option value="${s.id}"${s.id===forId?" selected":""}>${esc(s.name)}</option>`).join("")}</select></label>
    <div class="grid2"><label class="f">Amount (${esc(cur)})<input id="p-amt" name="amount" type="number" inputmode="decimal" min="0" step="0.01" value="${amt?amt/100:""}"></label><label class="f">Date paid<input id="p-date" name="date" type="date" value="${today()}"></label></div>
    <div class="grid2"><label class="f">Method<select id="p-method" name="method">${Object.entries(PMETH).filter(([k])=>k!=="payfast").map(([k,l])=>`<option value="${k}"${k===how?" selected":""}>${l}</option>`).join("")}</select></label><label class="f">Reference<input id="p-ref" name="ref" placeholder="e.g. CHRIS NOV"></label></div>
    ${packPick("p-pack","")}
    <div id="p-covers" class="stack"><label class="f">For<select id="p-for" name="for"><option value="">Worked out for you</option>${[-3,-2,-1,0,1,2].map(n=>monthShift(todayK().slice(0,7),n)).map(m=>`<option value="${m}">${esc(monthLabel(m))}</option>`).join("")}</select></label>
    <p id="p-for-hint" class="small muted" style="margin-top:-12px">This month if it's owed, then older months still owed, then next month. Change it if they told you otherwise.</p>
    <label class="f">Covers<select id="p-months" name="months">${coverOpts(forId?autoCovers(forId,amt):1)}</select></label>
    <p class="small muted" style="margin-top:-12px">A year paid up front counts as paid for 12 months.</p></div>
    <label class="f">Note<input id="p-note" name="note"></label></form>`,false,{act:`<button class="btn primary grow" type="submit" form="payform">Record payment</button>`});
  if(forId&&amt)syncFor();
}
async function submitPay(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  // Covers and For are only sent when the coach set them: otherwise the server works out the months (several, for someone paying what they owe).
  const mo=document.getElementById("p-months"),months=mo&&mo.dataset.set?{months:Number(v("months")||1)}:{};
  try{const j=await api("POST","/coach/payments",{userId:v("user")||null,amountCents:Math.round(Number(v("amount"))*100),paidOn:v("date"),method:v("method"),reference:v("ref"),note:v("note"),...months,forMonth:v("for")||undefined,packId:v("pack")||null},formKey(form));lsSet("jf.payMethod",v("method"));
    hideSheet();await coachLoad();coachGo("money");splitToast("Payment recorded.",j)}catch(e){toast(e.message)}}
// A family payment that was more than that kid owed pays their brothers and sisters: the toast says who got what, with Undo.
const splitTxt=(sp,cur)=>sp&&sp.length?` More than they owed, so ${sp.map(x=>`${money(x.cents,cur)} went to ${first(x.name)}`).join(" and ")}.`:"";
function splitToast(msg,j){const sp=j&&j.split,cur=(COACH.roster||{}).currency;if(!sp||!sp.length)return toast(msg);
  toast(msg+splitTxt(sp,cur),{label:"Undo split",fn:async()=>{try{await api("POST",`/coach/payments/${j.payment.id}/unsplit`,{});await coachLoad();toast("Undone. It's all on one kid again.")}catch(e){toast(e.message)}}})}
/* ============ GYM: ONE SETUP CHECKLIST ============ */
/* The head coach's Gym tab: the gym's name with a ring (how many of six are set up), one Invite members button, six rows that each
   open a short sheet, and a small Settings group. Today's "Getting started" card reads the same list (gymChecklist), so they agree.
   Assistant coaches have no Gym tab: their Me tab holds their account, My training and the gym rows they can change. */
const GYMSHEETS=new Set(["gymsec","invite"]);
// Redraw the coach screen, and the gym sheet when one is open (its panels load their data after it opens).
function coachRedraw(){if(S.ui.tab==="coach"&&(!S.ui.sheet||GYMSHEETS.has(S.ui.sheet.k)))render()}
// A ring: n of max done (the Gym checklist), or a percentage (belt readiness on Train).
function ringSVG(n,max,label,cls){const r=22,c=+(2*Math.PI*r).toFixed(1),f=+(c*Math.max(0,Math.min(1,n/(max||1)))).toFixed(1);
  return `<svg class="ring${cls?" "+cls:""}" viewBox="0 0 52 52" role="img" aria-label="${esc(label)}"><circle class="rt" cx="26" cy="26" r="${r}"/>${f>0?`<circle class="rf" cx="26" cy="26" r="${r}" stroke-dasharray="${f} ${c}" transform="rotate(-90 26 26)"/>`:""}<text x="26" y="30.5" text-anchor="middle">${max===100?n+"%":n+"/"+max}</text></svg>`}
const GYM_ROWS=[["profile","Profile and timetable"],["plans","Plans and prices"],["pay","Getting paid"],["coaches","Coaches"],["look","Look and logo"],["plan","Your JitsFlow plan"]];
// Each row: done (ok), needs you (warn) or not yet (todo), with one line of status. null data = still loading.
function gymChecklist(){const g=API.me.gym,p=gymProfile(),R=COACH.roster,pi=COACH.payInfo,bank=(pi&&pi.pay)||{},b=COACH.bill;
  if(isHead()){if(COACH.payInfo===undefined){COACH.payInfo=null;api("GET","/coach/gym/pay").then(j=>{COACH.payInfo=j;coachRedraw()}).catch(()=>{})}
    if(COACH.ps===undefined)cardsPanel();if(COACH.bill===undefined)planPanel();if(COACH.packs===undefined)packsPanel()}
  if(!GYM.data)loadGym();
  const ws=weekStart(todayK()),wk=(COACH.classes||[]).filter(c=>c.kind!=="private"&&dayKey(c.startsAt)>=ws&&dayKey(c.startsAt)<=addDays2(ws,6)).length,tt=(p.timetable||[]).length,n=tt||wk;
  const plans=R?(R.plans||[]).filter(x=>x.active).length:null,packs=(COACH.packs||[]).filter(k=>k.active).length;
  const coaches=R?(R.people||[]).filter(x=>x.role==="coach"&&x.active!==false).length:null,acct=COACH.ps&&COACH.ps.account,eft=!!(bank.account||bank.link),accent=(g.brand||{}).accent;
  const s=(st,line)=>({st,line});
  const rows={
    profile:n?s("ok",`${n} class${n===1?"":"es"} a week`):hasProfile(p)?s("warn","Add your timetable"):s("todo","Add your details and timetable"),
    plans:plans===null?s("todo","…"):plans?s("ok",[`${plans} plan${plans===1?"":"s"}`,packs?`${packs} pack${packs===1?"":"s"}`:""].filter(Boolean).join(" · ")):s("todo","Add your membership plans"),
    pay:!pi?s("todo","…"):(()=>{const card=acct?acct.status==="active"?"Cards on":acct.status==="pending_verification"?"Cards waiting for JitsFlow":"Cards paused":"";
      const line=[eft?"EFT ✓":"",card].filter(Boolean).join(" · ");
      if(acct&&acct.status!=="active")return s("warn",line);if(eft||acct)return s("ok",line+(eft&&!acct&&COACH.ps&&COACH.ps.on?" · cards not set up":""));return s("todo","Add your bank details")})(),
    coaches:coaches===null?s("todo","…"):coaches>1?s("ok",`${coaches} coaches`):(g.setup||{}).soloCoach?s("ok","Just you"):s("todo","Just you · add a coach"),
    look:g.logo||accent?s("ok",g.logo&&accent?"Logo and colour":g.logo?"Logo":"Colour"):s("todo","Not set"),
    plan:!b?s("todo","…"):b.status==="active"?s("ok",`${money(b.priceCents,"ZAR")} a month`):b.beta?s("ok","Beta"):b.status==="cancelled"?s("warn","Cancelled"):todayK()<b.trialEnds?s("ok",`Free until ${dayMon(b.trialEnds)}`):s("warn","Free months over")};
  return GYM_ROWS.filter(([k])=>isHead()||["profile","coaches","look"].includes(k)).map(([k,l])=>({k,l,...rows[k]}))}
const ckMark=st=>`<span class="ckmark ${st}" aria-hidden="true">${st==="ok"?"✓":st==="warn"?"!":""}</span>`;
const ckWord={ok:"done",warn:"needs you",todo:"not set up yet"};
function ckRow(r){return `<button class="navrow ckrow ${r.st}" data-a="gymsec" data-v="${r.k}" aria-label="${esc(r.l)}: ${ckWord[r.st]}. ${esc(r.line)}">${ckMark(r.st)}<span class="cktxt"><b>${esc(r.l)}</b><span class="small muted">${esc(r.line)}</span></span><span class="chev" aria-hidden="true">›</span></button>`}
const navRow=(a,v,t,sub,id)=>`<button class="navrow" data-a="${a}" data-v="${v}"${id?` id="${id}"`:""}><span><b>${t}</b>${sub?`<span class="small muted">${sub}</span>`:""}</span><span class="chev" aria-hidden="true">›</span></button>`;
function gymSettingsRows(){const g=API.me.gym;
  return `<section class="stack gymsettings"><h2 class="label">Settings</h2><div class="list navrows">
    ${navRow("gymsec","bookings","Bookings",`${g.showAttendees!==false?"Members see who's booked":"Booking lists private"}${g.waPhoneSet?" · WhatsApp for lessons":""}`)}
    ${navRow("gymsec","wa","WhatsApp messages","This week's classes, fees, competitions")}
    ${navRow("mytrain","","My training","Your moves, flow map and journal")}
    ${isHead()?navRow("gymsec","support","Support access","Who from JitsFlow opened your gym"):""}
    ${navRow("gymsec","account","Account and appearance",isHead()?"Sign out, dark mode, delete gym":"Sign out, dark mode")}</div></section>`}
function coachGym(){const g=API.me.gym,rows=gymChecklist(),done=rows.filter(r=>r.st==="ok").length;
  return `<section class="gymtop">${g.logo?`<img src="${esc(g.logo)}" alt="" class="gymlogo">`:""}<div class="grow"><h1>${esc(g.name)}${g.beta==="accepted"?` <span class="pill ok betapill">Beta</span>`:""}</h1><p class="small muted">${done===rows.length?"All set up":`${done} of ${rows.length} set up`}</p></div>${ringSVG(done,rows.length,`${done} of ${rows.length} set up`)}</section>
    ${impBanner()}
    <button class="btn primary invitebtn" data-a="invite">Invite members</button>
    <div class="list navrows checklist" id="gymcheck">${rows.map(ckRow).join("")}</div>
    ${gymSettingsRows()}`}
// Assistant coaches: Me holds their account, their own training, and the parts of the gym they can change.
function coachMe(){const g=API.me.gym,rows=gymChecklist();
  return `<button class="btn primary invitebtn" data-a="invite">Invite members</button>
    <div class="list navrows">${navRow("mytrain","","My training","Your moves, flow map and journal")}</div>
    <section class="stack"><h2 class="label">${esc(g.name)}</h2><div class="list navrows checklist">${rows.map(ckRow).join("")}</div></section>
    <section class="stack gymsettings"><h2 class="label">Settings</h2><div class="list navrows">${navRow("gymsec","bookings","Bookings","Who's booked, WhatsApp for lessons")}${navRow("gymsec","wa","WhatsApp messages","This week's classes, competitions")}</div></section>
    ${accountSection()}${appearanceSection()}`}
// One sheet per row. A redraw (data loaded, something saved) keeps what's typed in the boxes.
const GYM_T={profile:"Profile and timetable",plans:"Plans and prices",pay:"Getting paid",coaches:"Coaches",look:"Look and logo",plan:"Your JitsFlow plan",bookings:"Bookings",wa:"WhatsApp messages",support:"Support access",account:"Account and appearance"};
function gymSecBody(k){const g=API.me.gym;
  if(k==="profile")return `${impBanner()}${gymCard(true)}${gymImportPanel()}
    <form id="gymform" class="panel stack"><h2 class="label">Gym name</h2><input id="g-name" name="name" value="${esc(g.name)}" aria-label="Gym name"><button class="btn" type="submit" style="justify-self:start">Save name</button></form>
    <div class="list navrows">${navRow("coachgo","schedule","Classes on the calendar","Add classes and private slots in Schedule")}</div>`;
  if(k==="plans")return `${plansPanel()}${isHead()?`<form id="gymfeeform" class="panel stack"><h2 class="label">Standard monthly fee</h2><p class="small muted">For anyone not on a plan.</p><div class="row" style="flex-wrap:nowrap"><input id="g-fee" name="fee" type="number" inputmode="decimal" min="0" step="0.01" value="${(g.monthlyFeeCents||0)/100}" aria-label="Standard monthly fee (${esc(g.currency||"ZAR")})" style="flex:1"><button class="btn" type="submit">Save</button></div></form>`:""}${privatesPanel()}`;
  if(k==="pay")return `${moneySetup()}`;
  if(k==="coaches")return `<section class="panel stack">${headLine()}<p class="small">Send this link only to coaches. It gives access to classes and the roster; fees stay with the head coach.</p>
      <div class="codebox mono">${esc(joinURL(g.coachCode))}</div><div class="row"><button class="btn primary" data-a="copy" data-v="${esc(joinURL(g.coachCode))}">Copy coach link</button>${waBtn(WA_T.coach(),"WhatsApp",{kind:"coach"})}</div>
      <div class="row between"><span class="small muted">Coach code <b class="mono">${esc(g.coachCode)}</b></span><button class="linkbtn small" data-a="rotate" data-v="coach">New coach code</button></div></section>
    ${coachesPanel()?`<section class="panel stack"><h2 class="label">Your coaches</h2>${coachesPanel()}</section>`:isHead()&&!(g.setup||{}).soloCoach?`<button class="linkbtn small" data-a="solocoach" style="justify-self:start">It's just me for now</button>`:""}`;
  if(k==="look")return `${lookPanel()}<div class="panel stack"><h2 class="label">Logo</h2>${g.logo?`<img src="${esc(g.logo)}" alt="Your logo" class="gymlogo big">`:`<p class="small muted">No logo yet.</p>`}<button class="btn" style="justify-self:start" data-a="gymedit">${g.logo?"Change logo":"Add your logo"}</button></div>`;
  if(k==="plan")return `${planPanel()||`<p class="small muted">Loading…</p>`}${betaPanel()}`;
  if(k==="bookings")return `<div class="panel stack"><label class="row small" style="flex-wrap:nowrap"><input id="g-show" type="checkbox"${g.showAttendees!==false?" checked":""}> Members can see who else has booked a class (first name, last initial and belt). Private lessons are never shown.</label>
      <form id="gwaform" class="stack" style="gap:6px" novalidate><label class="f">WhatsApp number for lesson requests<span class="row" style="flex-wrap:nowrap"><input id="g-wa" name="wa" type="tel" inputmode="tel" placeholder="082 123 4567" value="${esc(g.waPhoneSet||API.me.phone||"")}" style="flex:1"><button class="btn" type="submit">Save</button></span></label>
        <span class="small muted">${g.waPhoneSet?"Members' \"Ask for a time\" button opens a chat with this number.":"Not saved yet: \"Ask for a time\" opens WhatsApp without a contact."}</span></form></div>`;
  if(k==="wa")return waPanel();
  if(k==="support")return supportPanel();
  if(k==="account")return `${accountSection()}${appearanceSection()}${gymDelPanel()}`;
  return ""}
function gymSec(k,redraw){if(!GYM_T[k]||!isCoach())return;if(!isHead()&&!["profile","coaches","look","bookings","wa"].includes(k))return;
  const sh=document.getElementById("sheet"),keep={};
  if(redraw&&!sh.hidden)sh.querySelectorAll("input,select,textarea").forEach(x=>{const id=x.id||(x.form&&x.form.id&&x.name?x.form.id+"|"+x.name+"|"+(x.type==="radio"||x.type==="checkbox"?x.value:""):"");if(!id)return;
    if(x.type==="checkbox"||x.type==="radio"){if(x.checked!==x.defaultChecked)keep[id]={c:x.checked}}else if(x.value!==x.defaultValue&&x.type!=="file")keep[id]={v:x.value}});
  if(!redraw)S.ui.secFrom=null;
  S.ui.sheet={k:"gymsec",id:k};S.ui.stack=[];
  const row=gymChecklist().find(r=>r.k===k);
  openSheet(`${sheetHead(isHead()?"Gym":"Me")}<div class="stack-lg gymsheet"><div class="row between" style="flex-wrap:nowrap"><h1>${GYM_T[k]}</h1>${row?`<span class="pill ${row.st==="ok"?"ok":row.st==="warn"?"due":"plain"}">${row.st==="ok"?"✓ Done":row.st==="warn"?"Needs you":"To do"}</span>`:""}</div>${gymSecBody(k)}</div>`,!!redraw);
  Object.entries(keep).forEach(([id,v])=>{let x=document.getElementById(id);if(!x&&id.includes("|")){const [f,n,val]=id.split("|");x=document.querySelector(`#sheet #${CSS.escape(f)} [name="${CSS.escape(n)}"]${val?`[value="${CSS.escape(val)}"]`:""}`)}
    if(!x)return;if("c" in v)x.checked=v.c;else x.value=v.v})}
/* ----- one Invite members sheet: copy the link, WhatsApp, email, add by hand, the gym code ----- */
function inviteSheet(redraw){const g=API.me.gym,link=joinURL(g.studentCode),ta=document.getElementById("inv-emails"),typed=redraw&&ta?ta.value:"";
  S.ui.sheet={k:"invite"};S.ui.stack=[];
  openSheet(`${sheetHead("Invite members")}<div class="stack-lg invitesheet"><h1>Invite members</h1>
    <section class="panel stack"><p class="small">Send your link. It opens JitsFlow with your gym code filled in.</p><div class="codebox mono" id="inv-link">${esc(link)}</div>
      <div class="invgrid"><button class="btn primary" data-a="copy" data-v="${esc(link)}">Copy link</button>${waBtn(WA_T.invite(),"WhatsApp",{kind:"invite"})}</div></section>
    ${API.status.mail?`<form id="inviteform" class="panel stack"><h2 class="label">Email</h2>${verifyLine()}<textarea id="inv-emails" name="emails" rows="2" placeholder="sam@example.com, lee@example.com" autocapitalize="none" inputmode="email" aria-label="Their emails, one per line or with commas">${esc(typed)}</textarea><button class="btn" type="submit" style="justify-self:start">Send invites</button></form>`:""}
    <div class="list navrows">${navRow("addstu","invite","Add by hand","For someone not on the app yet: one, or a WhatsApp group screenshot","inv-add")}</div>
    <section class="panel stack"><div class="row between" style="flex-wrap:nowrap"><span><span class="small muted">Gym code</span><br><b class="mono gymcode">${esc(g.studentCode)}</b></span><button class="linkbtn small" data-a="rotate" data-v="student">New code</button></div>
      <p class="small muted">A new code stops the old link working. People already in your gym aren't affected.</p>
      <label class="row small" style="flex-wrap:nowrap"><input id="g-invite" type="checkbox"${g.studentsInvite!==false?" checked":""}> Members can invite friends too</label></section></div>`,!!redraw)}
// Closing the gym (head coach only): deletes it and everything it keeps. People with their own accounts keep them, with no gym.
function gymDelPanel(){const g=API.me.gym;if(!isHead())return "";
  return `<section class="panel stack" id="gymdel"><h2 class="label">Delete gym</h2>${S.ui.gymDelOpen?`<form id="gymdelform" class="stack"><p class="small">This permanently deletes ${esc(g.name)}: classes and bookings, plans, payments and proofs of payment, competitions, notices, your notes on students, and students you added who aren't on the app. Students and coaches with their own accounts keep them, with no gym. Type your password to confirm.</p><input name="password" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password"><div class="row"><button class="btn danger" type="submit">Delete gym</button><button class="btn" type="button" data-a="gymdelcancel">Keep my gym</button></div></form>`:`<p class="small">Closing your gym? This deletes it and everything it keeps about your students.</p><button class="btn danger" style="justify-self:start" data-a="gymdel">Delete gym</button>`}</section>`}
async function deleteGym(f){try{const j=await api("DELETE","/coach/gym",{password:f.querySelector("[name=password]").value});API.me=j.me;S.ui.gymDelOpen=false;
  hideSheet();Object.assign(COACH,{roster:null,classes:null,payments:null,money:null,view:"home"});API.classes=null;API.comps=null;API.mem=undefined;GYM.data=null;go("map");toast("Your gym is deleted.")}catch(e){toast(e.message)}}
// The other coaches in the gym. Removing one ends their coach access straight away and makes a new coach code.
// The head coach can hand their role to another active coach; nobody can remove the head coach.
function coachesPanel(){const cs=((COACH.roster||{}).people||[]).filter(p=>p.role==="coach"&&p.id!==API.me.id);if(!cs.length)return "";
  return `<div class="list" id="coach-list">${cs.map(c=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:6px"><span>${esc(c.name)}${c.head?` <span class="pill ok">Head coach</span>`:""}${c.active?"":` <span class="small muted">(inactive)</span>`}</span>
    <span class="row" style="gap:12px">${isHead()&&c.active&&!c.offline?`<button class="linkbtn small" data-a="headask" data-v="${c.id}">Make head coach</button>`:""}${c.head?"":`<button class="linkbtn small" data-a="coachdelask" data-v="${c.id}">Remove</button>`}</span></div>`).join("")}</div>`}
function headLine(){const h=API.me.gym.headCoach;
  return isHead()?`<p class="small"><span class="pill ok">Head coach</span> You see the money: fees, payments, bank details and PayFast, and payment emails come to you.</p>`
    :`<p class="small">${h?`<b>${esc(h.name)}</b> is the head coach. They`:"The head coach"} handle${h?"":"s"} fees and payments, so you won't see those.</p>`}
async function makeHead(id){try{const j=await api("POST","/coach/head",{userId:id});API.me=j.me;Object.assign(COACH,{payments:null,money:null,payInfo:undefined,pf:undefined,bill:undefined,packs:undefined});hideSheet();await coachLoad("roster");coachGo("gym");gymSec("coaches");
  toast(`${first((j.me.gym.headCoach||{}).name||"They")} is the head coach now.`)}catch(e){toast(e.message)}}
async function sendInvites(form){const ta=form.querySelector("[name=emails]"),btn=form.querySelector("[type=submit]");btn.disabled=true;btn.textContent="Sending…";
  try{const j=await api("POST","/coach/invite",{emails:ta.value});ta.value="";if(j.sent)jfTrack("share",{method:"email",content_type:"gym_invite",count:j.sent});
    toast(`Sent ${j.sent} invite${j.sent===1?"":"s"}.${j.already.length?` ${j.already.length} already in your gym.`:""}${j.failed.length?` Couldn't send to ${j.failed.join(", ")} today: share your invite link on WhatsApp instead.`:""}${(j.stopped||[]).length?` ${j.stopped.join(", ")} asked not to get your gym's emails.`:""}`)}
  catch(e){if(e.data&&e.data.verify)verifySheet(e.message);else toast(e.message)}btn.disabled=false;btn.textContent="Send invites"}
async function copyText(t){if(/[?&]join=/.test(t))jfTrack("share",{method:"copy",content_type:"gym_invite"});try{await navigator.clipboard.writeText(t);toast("Copied.")}catch(e){toast(t)}}

/* ----- gym profile: import from the gym's website, timetable, coaches, rates ----- */
const GYM={data:null,at:0,loading:false};
const TTD=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],TTDL=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const PERL={month:"/ month",week:"/ week",class:"/ class",year:"/ year",term:"/ term",once:"once-off",other:""};
const dayNow=()=>(new Date().getDay()+6)%7;
async function loadGym(force){if(!API.me||!API.me.gym||GYM.loading)return;if(!force&&GYM.data&&Date.now()-GYM.at<300000)return;
  GYM.loading=true;try{const j=await api("GET","/gym");GYM.data=j.gym;GYM.at=Date.now()}catch(e){}GYM.loading=false;if(["me","coach"].includes(S.ui.tab)&&(!S.ui.sheet||GYMSHEETS.has(S.ui.sheet.k)))render()}
const gymProfile=()=>(GYM.data&&GYM.data.profile)||{};
const hasProfile=p=>!!(p&&((p.timetable||[]).length||(p.coaches||[]).length||(p.rates||[]).length||p.address||p.phone||p.email));
const priceTxt=(r,cur)=>{const c=r.currency||cur||"ZAR";try{return new Intl.NumberFormat("en-ZA",{style:"currency",currency:c,maximumFractionDigits:r.price%1?2:0}).format(r.price)}catch(e){return c+" "+r.price}};
function ttUpcoming(n){const tt=gymProfile().timetable||[];if(!tt.length)return [];const out=[],now=new Date();
  for(let k=0;k<8&&out.length<n;k++){const d=new Date(now);d.setDate(now.getDate()+k);const di=(d.getDay()+6)%7;
    tt.filter(r=>r.day===TTD[di]).forEach(r=>{const [h,m]=r.start.split(":").map(Number);const at=new Date(d);at.setHours(h,m,0,0);if(at>now)out.push({r,at,k})})}
  return out.sort((a,b)=>a.at-b.at).slice(0,n)}
function gymContact(p){const b=[];const L=(href,t)=>`<a class="btn" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  if(p.phone)b.push(`<a class="btn" href="tel:${esc(p.phone.replace(/[^\d+]/g,""))}">Call</a>`);
  if(p.socials&&p.socials.whatsapp)b.push(L(p.socials.whatsapp,"WhatsApp"));
  if(p.email)b.push(`<a class="btn" href="mailto:${esc(p.email)}">Email</a>`);
  if(p.address)b.push(L("https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(p.address),"Directions"));
  if(p.socials&&p.socials.instagram)b.push(L(p.socials.instagram,"Instagram"));
  if(p.socials&&p.socials.facebook)b.push(L(p.socials.facebook,"Facebook"));
  if(p.website)b.push(L(p.website,"Website"));
  return b.length?`<div class="row gymlinks">${b.join("")}</div>`:""}
function gymTimetable(p){const tt=p.timetable||[];if(!tt.length)return "";const t=dayNow();
  return `<section class="stack"><h2 class="label">Weekly timetable</h2><div class="ttweek">${TTD.map((d,i)=>{const rows=tt.filter(r=>r.day===d);if(!rows.length)return "";
    return `<div class="ttday${i===t?" today":""}"><b>${TTDL[i]}${i===t?" · today":""}</b>${rows.map(r=>`<div class="ttline"><span class="mono">${esc(r.start)}${r.end?"–"+esc(r.end):""}</span><span>${esc(r.title)}${r.level?` <span class="muted small">· ${esc(r.level)}</span>`:""}${r.coach?`<br><span class="small muted">${esc(r.coach)}</span>`:""}</span></div>`).join("")}</div>`}).join("")}</div></section>`}
function gymCard(forCoach,noTimetable){
  if(inClaude()||!API.me||!API.me.gym)return "";
  if(!GYM.data){loadGym();return ""}
  const p=gymProfile(),g=API.me.gym,cur=g.currency;
  if(!hasProfile(p)&&!forCoach)return "";
  if(noTimetable&&!(p.tagline||p.address||gymContact(p)||(p.rates||[]).length||(p.coaches||[]).length||p.notes))return ""; // only a timetable: that's on Classes
  return `<section class="panel stack gymcard"><div class="gymhead">${g.logo?`<img src="${esc(g.logo)}" alt="" class="gymlogo">`:""}<div><h2 style="margin:0">${esc(g.name)}</h2>${p.tagline?`<p class="small muted">${esc(p.tagline)}</p>`:""}</div></div>
    ${p.address?`<p class="small">${esc(p.address)}</p>`:""}${gymContact(p)}
    ${noTimetable?"":gymTimetable(p)}
    ${(p.rates||[]).length?`<section class="stack"><h2 class="label">Rates</h2><div class="list">${p.rates.map(r=>`<div class="row between rate"><span><b>${esc(r.name)}</b>${r.note?`<br><span class="small muted">${esc(r.note)}</span>`:""}</span><span class="mono"><b>${esc(priceTxt(r,cur))}</b> <span class="small muted">${esc(PERL[r.period]||"")}</span></span></div>`).join("")}</div></section>`:""}
    ${(p.coaches||[]).length?`<section class="stack"><h2 class="label">Coaches</h2>${p.coaches.map(c=>`<div class="coachrow"><b>${esc(c.name)}</b>${c.rank?` <span class="small muted">· ${esc(c.rank)}</span>`:""}${c.bio?`<p class="small">${esc(c.bio)}</p>`:""}</div>`).join("")}</section>`:""}
    ${p.notes?`<p class="small">${esc(p.notes)}</p>`:""}
    ${forCoach&&!hasProfile(p)?`<p class="small muted">No timetable, rates or contact details yet. Import them from your website below, or add them by hand.</p>`:""}
    ${forCoach?`<div class="row"><button class="btn" data-a="gymedit">${hasProfile(p)?"Edit details":"Add details by hand"}</button></div>`:""}</section>`}
function gymImportPanel(){const p=gymProfile();
  return `<form id="gymimpform" class="panel stack"><h2 class="label">Import from your website</h2>
    <p class="small">Paste your gym's website. JitsFlow reads the public pages (home, timetable, prices, coaches, contact) and shows you what it found. Nothing is saved until you check it.</p>
    <div class="row" style="flex-wrap:nowrap"><input id="gi-url" name="url" type="text" inputmode="url" autocorrect="off" spellcheck="false" autocapitalize="none" autocomplete="url" placeholder="yourgym.co.za" value="${esc(p.website||"")}" style="flex:1" aria-label="Your gym's website"><button class="btn primary" type="submit">Import</button></div></form>`}
async function gymImport(form){const url=form.querySelector("[name=url]").value.trim();await impStart(url)}
// Opens with the details as saved now (another coach may have changed them), and remembers that copy: Save sends only this coach's changes.
async function gymEditOpen(){await loadGym(true);const p=clone(gymProfile());p.name=p.name||API.me.gym.name;
  ["timetable","coaches","rates"].forEach(k=>p[k]=p[k]||[]);p.socials=p.socials||{};
  S.ui.gimp={profile:p,base:clone(p.timetable),logos:[],logoPick:API.me.gym.logo?"keep":"none",imported:false};drawGymEdit()}
function drawGymEdit(keep){if(!keep&&!(S.ui.sheet&&S.ui.sheet.k==="gymedit"))S.ui.gimpFrom=S.ui.sheet&&S.ui.sheet.k==="gymsec"?S.ui.sheet.id:null; // Back and Save return to that Gym sheet
  const G=S.ui.gimp,p=G.profile,cur=API.me.gym.currency||"ZAR";S.ui.sheet={k:"gymedit"};S.ui.stack=[];
  const sel=(name,opts,v)=>`<select name="${name}">${opts.map(([k,l])=>`<option value="${k}"${k===v?" selected":""}>${l}</option>`).join("")}</select>`;
  const x=(k,i)=>`<button type="button" class="btn ghost rm" data-a="germ" data-k="${k}" data-v="${i}" aria-label="Remove">✕</button>`;
  const logoOpts=[...G.logos.map((l,i)=>[String(i),`<img src="${l.dataUrl}" alt="Logo option ${i+1}">`]),...(API.me.gym.logo?[["keep",`<img src="${esc(API.me.gym.logo)}" alt="Current logo"><span class="small">Keep current</span>`]]:[]),["none",`<span class="small">No logo</span>`]];
  const soc=p.socials||{};
  openSheet(`${sheetHead(G.imported?"Check what we found":"Gym details")}<form id="gymeditform" class="stack-lg" novalidate>
    ${G.imported?`<div class="panel ${G.method==="claude"?"":"accent"}"><p class="small"><b>Read ${G.pages.length} page${G.pages.length===1?"":"s"} of your site</b>: ${G.pages.slice(0,6).map(x=>esc((x.title||x.url).split(/\s+[|–—-]\s+/)[0])).join(" · ")}${G.pages.length>6?` and ${G.pages.length-6} more`:""}</p>
      ${G.dropped&&(G.dropped.timetable||G.dropped.rates||G.dropped.coaches)?`<p class="small"><b>Left out ${[G.dropped.timetable?G.dropped.timetable+" class time"+(G.dropped.timetable>1?"s":""):"",G.dropped.rates?G.dropped.rates+" price"+(G.dropped.rates>1?"s":""):"",G.dropped.coaches?G.dropped.coaches+" coach"+(G.dropped.coaches>1?"es":""):""].filter(Boolean).join(", ")}</b> that we couldn't find written on your site. Add the real ones below.</p>`:""}
      ${G.method==="claude"&&!p.timetable.length?`<p class="small">No class times are written on your site${G.pages.length?"":" pages we could read"}. If your timetable is an image or on another site, add the times below.</p>`:""}
      <p class="small muted">${G.method==="claude"?"Read with Claude. Check the times and prices: anything wrong here is what your students will see.":"Basic read: timetables in grids or images, and price cards, are often missed. Check each section and fill in the gaps."}</p></div>`:""}
    <section class="stack"><h2 class="label">Logo</h2><div class="logopick">${logoOpts.map(([k,h])=>`<label class="logoopt"><input type="radio" name="logo" value="${k}"${G.logoPick===k?" checked":""}>${h}</label>`).join("")}</div></section>
    <section class="stack"><h2 class="label">Basics</h2>
      <label class="f">Gym name<input name="name" value="${esc(p.name)}"></label>
      <label class="f">Short description<textarea name="tagline" rows="2">${esc(p.tagline||"")}</textarea></label>
      <label class="f">Address<input name="address" value="${esc(p.address||"")}" autocomplete="street-address"></label>
      <div class="grid2"><label class="f">Phone<input name="phone" type="tel" value="${esc(p.phone||"")}"></label><label class="f">Email<input name="email" type="email" value="${esc(p.email||"")}"></label></div>
      <label class="f">Website<input name="website" type="url" value="${esc(p.website||"")}"></label>
      <div class="grid2">${[["instagram","Instagram"],["facebook","Facebook"],["whatsapp","WhatsApp link"],["youtube","YouTube"]].map(([k,l])=>`<label class="f">${l}<input name="soc-${k}" type="url" value="${esc(soc[k]||"")}" placeholder="https://"></label>`).join("")}</div></section>
    <section class="stack"><div class="row between"><h2 class="label">Weekly timetable (${p.timetable.length})</h2></div>
      ${p.timetable.map((r,i)=>`<div class="edrow tt">${r._kept?`<p class="small muted">Not on your website: keep it? Tap ✕ to take it off.</p>`:r._was?`<p class="small muted">New time on your website (was ${esc(r._was)}). Its classes move with it.</p>`:""}<div class="grid3">${sel(`tt-day-${i}`,TTD.map(d=>[d,d]),r.day)}<input name="tt-start-${i}" type="time" value="${esc(r.start)}" aria-label="Starts"><input name="tt-end-${i}" type="time" value="${esc(r.end||"")}" aria-label="Ends"></div>
        <div class="row" style="flex-wrap:nowrap"><input name="tt-title-${i}" value="${esc(r.title)}" placeholder="Class" aria-label="Class" style="flex:2"><input name="tt-coach-${i}" value="${esc(r.coach||"")}" placeholder="Coach" aria-label="Coach" style="flex:1">${x("timetable",i)}</div>
        <input type="hidden" name="tt-level-${i}" value="${esc(r.level||"")}"><input type="hidden" name="tt-type-${i}" value="${esc(r.type||"")}"><input type="hidden" name="tt-id-${i}" value="${esc(r.id||"")}"><input type="hidden" name="tt-cap-${i}" value="${esc(r.cap||"")}"><input type="hidden" name="tt-from-${i}" value="${esc(r.from||"")}"><input type="hidden" name="tt-off-${i}" value="${r.off?1:""}"><input type="hidden" name="tt-kept-${i}" value="${r._kept?1:""}"><input type="hidden" name="tt-was-${i}" value="${esc(r._was||"")}"></div>`).join("")||`<p class="small muted">No class times found.</p>`}
      ${!G.imported&&p.timetable.some(r=>r.off)?`<label class="row small"><input type="checkbox" name="ge-cal"${G.cal?" checked":""}> Put these classes on the calendar too, kept 8 weeks ahead</label>`:""}
      <button type="button" class="btn" data-a="geadd" data-v="timetable">+ Add a class time</button></section>
    <section class="stack"><h2 class="label">Rates (${p.rates.length})</h2>
      ${p.rates.map((r,i)=>`<div class="edrow"><div class="row" style="flex-wrap:nowrap"><input name="rt-name-${i}" value="${esc(r.name)}" placeholder="e.g. Adult unlimited" aria-label="Name" style="flex:1">${x("rates",i)}</div>
        <div class="grid2"><input name="rt-price-${i}" type="number" inputmode="decimal" min="0" step="0.01" value="${r.price}" aria-label="Price (${esc(r.currency||cur)})">${sel(`rt-period-${i}`,Object.keys(PERL).map(k=>[k,k==="once"?"Once-off":k==="other"?"Other":"Per "+k]),r.period)}</div>
        <input name="rt-note-${i}" value="${esc(r.note||"")}" placeholder="Note (optional)" aria-label="Note"><input type="hidden" name="rt-cur-${i}" value="${esc(r.currency||cur)}"></div>`).join("")||`<p class="small muted">No prices found.</p>`}
      <button type="button" class="btn" data-a="geadd" data-v="rates">+ Add a rate</button></section>
    <section class="stack"><h2 class="label">Coaches (${p.coaches.length})</h2>
      ${p.coaches.map((c,i)=>`<div class="edrow"><div class="row" style="flex-wrap:nowrap"><input name="co-name-${i}" value="${esc(c.name)}" placeholder="Name" aria-label="Name" style="flex:1">${x("coaches",i)}</div>
        <input name="co-rank-${i}" value="${esc(c.rank||"")}" placeholder="Rank or role, e.g. Black belt, head coach" aria-label="Rank"><textarea name="co-bio-${i}" rows="2" placeholder="Short bio (optional)" aria-label="Bio">${esc(c.bio||"")}</textarea></div>`).join("")||`<p class="small muted">No coaches found.</p>`}
      <button type="button" class="btn" data-a="geadd" data-v="coaches">+ Add a coach</button></section>
    <label class="f">Anything else students should know<textarea name="notes" rows="3" placeholder="Free trial, what to bring, kids' ages…">${esc(p.notes||"")}</textarea></label>
    <p class="small muted">Students in your gym see these details in the app. Coach notes and fees per student stay private.</p>
    ${G.imported?gimpTicks(G,p):""}
  </form>`,keep,{act:`<button class="btn primary grow" type="submit" form="gymeditform">Save to my gym</button>`});
}
function gimpRead(form){
  const G=S.ui.gimp,p=G.profile,v=n=>{const el=form.querySelector(`[name="${n}"]`);return el?el.value:""};
  ["name","tagline","address","phone","email","website","notes"].forEach(k=>p[k]=v(k).trim());
  p.socials={...(p.socials||{})};["instagram","facebook","whatsapp","youtube"].forEach(k=>{const s=v("soc-"+k).trim();if(s)p.socials[k]=s;else delete p.socials[k]});
  p.timetable=p.timetable.map((r,i)=>({day:v(`tt-day-${i}`),start:v(`tt-start-${i}`),end:v(`tt-end-${i}`),title:v(`tt-title-${i}`).trim(),coach:v(`tt-coach-${i}`).trim(),level:v(`tt-level-${i}`),type:v(`tt-type-${i}`),
    ...(v(`tt-id-${i}`)?{id:v(`tt-id-${i}`)}:{}),...(v(`tt-cap-${i}`)?{cap:Number(v(`tt-cap-${i}`))}:{}),...(v(`tt-from-${i}`)?{from:v(`tt-from-${i}`)}:{}),...(v(`tt-off-${i}`)?{off:true}:{}),...(v(`tt-kept-${i}`)?{_kept:true}:{}),...(v(`tt-was-${i}`)?{_was:v(`tt-was-${i}`)}:{})}));
  const tick=n=>{const el=form.querySelector(`[name="${n}"]`);return el?el.checked:undefined};if(tick("ge-cal")!==undefined)G.cal=tick("ge-cal");if(tick("ge-plans")!==undefined)G.plans=tick("ge-plans");
  p.rates=p.rates.map((r,i)=>({name:v(`rt-name-${i}`).trim(),price:Number(v(`rt-price-${i}`)),period:v(`rt-period-${i}`),note:v(`rt-note-${i}`).trim(),currency:v(`rt-cur-${i}`)}));
  p.coaches=p.coaches.map((c,i)=>({name:v(`co-name-${i}`).trim(),rank:v(`co-rank-${i}`).trim(),bio:v(`co-bio-${i}`).trim()}));
  const lp=form.querySelector("[name=logo]:checked");G.logoPick=lp?lp.value:G.logoPick;
}
function gimpChange(kind,i){const form=document.getElementById("gymeditform");if(!form)return;gimpRead(form);const p=S.ui.gimp.profile;
  if(i===null)p[kind].push(kind==="timetable"?{day:TTD[dayNow()],start:"18:00",end:"19:00",title:"",coach:"",level:""}:kind==="rates"?{name:"",price:"",period:"month",note:"",currency:API.me.gym.currency||"ZAR"}:{name:"",rank:"",bio:""});
  else p[kind].splice(i,1);
  drawGymEdit(true);
  if(i===null){const rows=document.querySelectorAll("#gymeditform .edrow");const last=[...rows].filter(r=>r.querySelector(`[name^="${kind==="timetable"?"tt":kind==="rates"?"rt":"co"}-"]`)).pop();if(last){last.scrollIntoView({block:"center"});const inp=last.querySelector(kind==="timetable"?"[name^=tt-title]":"input");if(inp)inp.focus()}}}
// The import review says what Save will do, each already ticked: save the details, make the membership plans, and put the
// new weekly classes on the calendar. Untick to leave one out. Classes already on the calendar keep going either way.
const ttToAdd=p=>p.timetable.filter(r=>!r.id||r.off);
function gimpTicks(G,p){const add=ttToAdd(p),n=add.length,allNew=add.every(r=>!r.id),pl=isHead()?planRates(p.rates,((COACH.roster||{}).plans||[]).map(x=>x.name)):[];
  const other=isHead()?(p.rates||[]).filter(r=>r.name&&!pl.includes(r)&&!PRIV_RE.test(`${r.name} ${r.note||""}`)&&!((COACH.roster||{}).plans||[]).some(x=>x.name.toLowerCase()===r.name.toLowerCase())):[];
  return `<section class="panel stack" id="ge-does"><h2 class="label">Save will</h2>
    <label class="row small"><input type="checkbox" checked disabled> Save your gym's details</label>
    ${pl.length?`<label class="row small"><input type="checkbox" name="ge-plans"${G.plans!==false?" checked":""}> Create ${pl.length} membership plan${pl.length>1?"s":""} (${esc(pl.map(r=>r.name).join(", "))})</label>`:""}
    ${n?`<label class="row small"><input type="checkbox" name="ge-cal"${G.cal!==false?" checked":""}> Put ${allNew?"your ":""}${n} ${allNew?"new ":""}weekly class${n>1?"es":""} on the calendar (kept 8 weeks ahead)</label>`:""}
    ${other.length?`<p class="small muted">${esc(other.map(r=>r.name).join(", "))} ${other.length>1?"stay as prices":"stays as a price"} on your gym page, not a monthly plan.</p>`:""}</section>`}
// After a timetable change: classes people had booked keep their old time until the coach says. One tap moves them and tells everyone booked.
function ttHeldSheet(held){const n=held.reduce((a,h)=>a+h.bookings,0),gone=held.every(h=>h.removed);
  S.ui.sheet={k:"ttheld",slots:held.map(h=>h.slot),ids:held.flatMap(h=>h.ids||[])};S.ui.stack=[];
  openSheet(`${sheetHead("Booked classes")}<div class="stack-lg"><h1>${n} booking${n===1?"":"s"} at the old time</h1>
    <div class="list">${held.map(h=>`<div style="border-top:1px solid var(--line);padding-block:8px"><b>${esc(h.title)}</b><br><span class="small muted">${h.removed?`Off the timetable (was ${esc(h.was)})`:`${esc(h.was)} → ${esc(h.now)}`} · ${h.bookings} booked</span></div>`).join("")}</div>
    <p class="small">The other weeks have changed already. ${held.length>1?"These classes keep":"This class keeps"} the old time until you choose, so nobody's booking changes without them knowing.</p></div>`,false,
    {act:`<button class="btn grow" data-a="close">Leave ${held.reduce((a,h)=>a+h.classes,0)>1?"them":"it"}</button><button class="btn primary grow" data-a="ttapply">${gone?"Cancel":"Move"} ${n} booking${n===1?"":"s"} and tell them</button>`})}
async function ttApply(btn){const sh=S.ui.sheet||{};if(btn)btn.disabled=true;
  try{const j=await api("POST","/coach/timetable/apply",{slots:sh.slots||[],...(sh.ids&&sh.ids.length?{classes:sh.ids}:{})});hideSheet();await coachLoad("classes");render();
    toast(`${j.moved?`Moved ${j.moved} class${j.moved===1?"":"es"}`:`Cancelled ${j.cancelled} class${j.cancelled===1?"":"es"}`}${j.moved&&j.cancelled?` and cancelled ${j.cancelled}`:""}. ${j.told} ${j.told===1?"person":"people"} told.`)}
  catch(e){toast(e.message);if(btn)btn.disabled=false}}
async function gymSave(form){
  gimpRead(form);const G=S.ui.gimp,p=G.profile;
  if(p.timetable.some(r=>!r.start)){toast("Each class time needs a start time.");return}
  const logoUrl=G.logoPick==="keep"?undefined:G.logoPick==="none"?null:(G.logos[Number(G.logoPick)]||{}).url;
  const btn=document.querySelector('#sheetbar [type=submit]');if(btn){btn.disabled=true;btn.textContent="Saving…"}
  const fromJob=S.ui.gimp&&S.ui.gimp.fromJob;
  // Rows this coach took off (✕) go; anything another coach added meanwhile stays. ttBase: the timetable as this coach opened it.
  const ids=new Set(p.timetable.map(r=>r.id).filter(Boolean)),body={profile:p,logoUrl,removed:(G.base||[]).map(r=>r.id).filter(id=>id&&!ids.has(id)),...(G.base?{ttBase:G.base}:{})};
  if(G.imported){if(ttToAdd(p).length)body.calendar=G.cal!==false;body.plans=isHead()&&G.plans!==false}else if(G.cal)body.calendar=true;
  try{const j=await api("PUT","/coach/gym/profile",body);API.me=j.me;S.ui.gimp=null;if(fromJob){COACH.imp=null;api("DELETE","/coach/import/job").catch(()=>{})}if(API.me.gym.logo&&!(API.me.gym.brand||{}).accent)setTimeout(()=>brandFromLogo(true),600);hideSheet();GYM.data=null;await loadGym(true);
    if(j.classesAdded||j.moved||(j.held||[]).length)await coachLoad("classes");if(j.plansAdded)await coachLoad("roster");{const f=S.ui.gimpFrom;S.ui.gimpFrom=null;coachGo("gym");if(f)gymSec(f)}
    const did=[j.plansAdded?`${j.plansAdded} membership plan${j.plansAdded===1?"":"s"} added`:"",j.classesAdded?`${j.classesAdded} class${j.classesAdded===1?"":"es"} on the calendar`:"",j.moved?`${j.moved} class${j.moved===1?"":"es"} moved`:""].filter(Boolean);
    toast(j.logoNote||`Saved.${j.feeSet?` Standard fee set to ${money(j.feeSet,API.me.gym.currency)} a month.`:""}${did.length?" "+cap1(did.join(". "))+".":j.feeSet?"":" Your students can see these details now."}`);
    if((j.held||[]).length)ttHeldSheet(j.held)}
  catch(e){toast(e.message);if(btn){btn.disabled=false;btn.textContent="Save to my gym"}}
}
/* ----- booking classes and private lessons (students) ----- */
const fmtTime=iso=>{try{return new Date(iso).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}catch(e){return ""}};
/* Short time for narrow columns: "18:00" on 24-hour phones, "6:00" with a small "pm" on 12-hour ones. */
const H12=(()=>{try{return /h1[12]/.test(new Intl.DateTimeFormat(undefined,{hour:"numeric"}).resolvedOptions().hourCycle||"")}catch(e){return false}})();
const timeHTML=iso=>{const d=new Date(iso),m=pad2(d.getMinutes());return H12?`${d.getHours()%12||12}:${m}<span class="ap">${d.getHours()<12?"am":"pm"}</span>`:`${pad2(d.getHours())}:${m}`};
const dayKey=iso=>{const d=new Date(iso);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const dayLabel=iso=>{const k=dayKey(iso),t=dayKey(new Date().toISOString()),tm=dayKey(new Date(Date.now()+864e5).toISOString());return k===t?"Today":k===tm?"Tomorrow":new Date(iso).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"short"})};
const clsEnd=c=>new Date(c.startsAt).getTime()+c.durationMin*6e4;
const canCheckIn=c=>{const s=new Date(c.startsAt).getTime(),n=Date.now();return n>=s-45*6e4&&n<=clsEnd(c)};
const isFull=c=>!!c.capacity&&c.going>=c.capacity;
async function loadMembership(){if(!API.me||!API.me.gym||isCoach())return;const ask=API.askPlan;API.askPlan=false;try{API.mem=(await api("GET","/me/membership")).membership}catch(e){}
  // Just joined a gym with plans: ask which one, once, straight away.
  if(ask&&API.mem&&!API.mem.plan&&(API.mem.plans||[]).length&&!S.ui.sheet)planPickSheet()}
// What a private costs this student: "R900 for you · Full membership", or "Uses 1 of your 3 privates" when a pack covers it.
// The gym's access fee is added once in a month they have a private: "R400 for you + R150 access fee this month".
const accessTxt=m=>!m||!m.accessCents?"":` + ${money(m.accessCents,(API.me.gym||{}).currency)} access fee ${m.month===todayK().slice(0,7)?"this month":"in "+new Date(m.month+"-01T12:00:00").toLocaleDateString(undefined,{month:"long"})}`;
function myPriceTxt(c){const m=c.myPrice;if(!m)return "";const cur=(API.me.gym||{}).currency,f=accessTxt(m);
  if(m.pack)return (c.myGoing?"Uses 1 of your privates":`Uses 1 of your ${privN(m.left)}`)+f;
  return m.cents?`${money(m.cents,cur)} for you${f}${m.label?" · "+m.label:""}`:m.label?`Free for you${f} · ${m.label}`:f.slice(3)}
// A slot only members can book: what it costs once they're on a plan ("R200 on Full"), not the price they can't book at.
function memberPriceTxt(c){const a=API.privAccess,cur=(API.me.gym||{}).currency;if(!a||!a.plans.length)return "Members only";
  const ps=a.plans.map(p=>({n:p.name,c:p.privateCents??c.priceCents}));
  return ps.filter(p=>p.c!==null&&p.c!==undefined).map(p=>`${p.c?money(p.c,cur):"Free"} on ${p.n}`).join(" · ")||"Members only"}
function spotsTxt(c){const pl=!isCoach()&&API.pay&&API.pay.privatesLeft,n=pl&&pl.left;
  if(c.kind==="private"&&!isCoach()&&API.privAccess&&!c.myGoing&&!c.myAttended)return memberPriceTxt(c);
  if(c.kind==="private"&&myPriceTxt(c))return myPriceTxt(c);
  return c.kind==="private"?[c.priceCents?money(c.priceCents,(API.me.gym||{}).currency):"Private",n&&!c.myGoing?`${privN(n)} left`:""].filter(Boolean).join(" · "):`${c.going}${c.capacity?"/"+c.capacity:""} booked${c.waiting?` · ${c.waiting} waiting`:""}`}
// "Join the Full membership to book privates", with each plan's price and how to join. a: privateAccess from the server.
const joinPlans=(a,cur)=>`<div class="list">${a.plans.map(p=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><b>${esc(p.name)}</b><span class="mono small">${money(p.priceCents,cur)} ${esc(PERL[p.period]||"")}</span></div>`).join("")}</div>`;
const joinAsk=a=>waBtn(`Hi coach, I'd like to join the ${a.plans.map(p=>p.name).join(" or ")} membership so I can book private lessons.`,"Ask to join on WhatsApp",{phone:(API.me.gym||{}).waPhone,kind:"private_join"});
function privJoinCard(){const a=API.privAccess;if(!a||isCoach())return "";const cur=(API.me.gym||{}).currency;
  if(a.status)return `<section class="panel stack" id="privjoin"><h2 class="label">Your membership is ${esc(a.status)}</h2><p><b>${esc(a.message)}</b></p>
    <p class="small">Once it's active again, you can book privates here.</p><div class="row">${waBtn(`Hi coach, could you restart my ${a.plans.map(p=>p.name).join(" ")||""} membership? I'd like to book private lessons.`.replace("my  ","my "),"Ask on WhatsApp",{phone:(API.me.gym||{}).waPhone,kind:"private_join"})}</div></section>`;
  return `<section class="panel stack" id="privjoin"><h2 class="label">Private lessons are for members</h2><p><b>${esc(a.message)}</b></p>${a.plans.length?joinPlans(a,cur):""}
    <p class="small">Ask your coach to put you on the plan, and pay with your reference. Once you're on it, you can book privates here.</p>
    <div class="row"><button class="btn primary" data-a="mypay">How to join and pay</button>${joinAsk(a)}</div></section>`}
function whoLine(c,max){const a=c.attendees;if(!a||!a.length)return "";const n=max||3;
  return `<span class="who-line">${a.slice(0,n).map(x=>`<span class="whochip${x.me?" me":""}"><i style="--bc:${BCOL[x.belt]||"#F4F4F0"}"></i>${esc(x.me?"You":x.name)}</span>`).join("")}${a.length>n?`<span class="small muted">+${a.length-n}</span>`:""}</span>`}
function bookActions(c,big){
  // Book, Cancel and Check in say which class they're for ("Cancel No-gi, Tomorrow 19:00"), so a screen reader's list of buttons is clear.
  const b=(a,v,going,label,cls)=>`<button class="btn${cls?" "+cls:""}${big?" grow":""}" data-a="${a}" data-v="${v}"${going!==null?` data-going="${going}"`:""}${a==="mypay"?"":` aria-label="${esc(`${label} ${c.title||"class"}, ${dayLabel(c.startsAt)} ${fmtTime(c.startsAt)}`)}"`}>${label}</button>`;
  if(new Date(c.startsAt).getTime()+c.durationMin*6e4<Date.now())return c.myAttended?`<span class="booked">✓ Trained</span>`:"";
  if(c.myAttended)return `<span class="booked">✓ Checked in</span>`;
  // A private can't be cancelled once it has started (its lesson is used, or owed).
  if(c.myGoing)return `${canCheckIn(c)?b("checkin",c.id,null,"Check in","primary"):`<span class="booked">✓ You're booked</span>`}${c.kind==="private"&&new Date(c.startsAt).getTime()<=Date.now()?"":b("rsvp",c.id,0,"Cancel","ghost")}`;
  if(c.myWaitlisted)return `<span class="booked wait">Waitlist #${c.myPosition||"?"}</span>${b("rsvp",c.id,0,"Leave waitlist","ghost")}`;
  if(isFull(c))return c.kind==="private"?`<span class="small muted">Booked</span>`:b("rsvp",c.id,1,"Join waitlist","");
  // The gym only lets members on certain plans book privates: show how to join instead of Book.
  if(c.kind==="private"&&!isCoach()&&API.privAccess)return API.privAccess.status?`<span class="small muted">Membership ${esc(API.privAccess.status)}</span>`:`<span class="small muted">Members only</span>${b("mypay","",null,"How to join","")}`;
  return b("rsvp",c.id,1,c.kind==="private"?"Book this slot":"Book","primary");
}
// A family's group class: "who's coming?" toggles, one per person at this gym (only the kids on a kids class). One tap books or cancels
// that person; the app stays the parent's. famOn(c): who of the family is booked or waiting.
const famOf=c=>(c.fam||[]).filter(x=>x.going||x.waitlisted||x.attended);
const famNames=c=>{const on=new Set(famOf(c).map(x=>x.id));return famHere().filter(x=>on.has(x.id)).map(famName)};
const famToggles=c=>famHere().length>1&&c.kind!=="private";
function famWho(c){let ppl=famHere().slice();const ended=clsEnd(c)<Date.now(),st=id=>(c.fam||[]).find(x=>x.id===id)||{};
  // A kids class offers only the kids (the parent stays listed only if already booked into it).
  if(kidsClass(c)){const k=ppl.filter(x=>!x.self||(st(x.id).going||st(x.id).waitlisted||st(x.id).attended));if(k.length)ppl=k}
  return `<div class="famwho" role="group" aria-label="Who's coming to ${esc(c.title)}, ${esc(dayLabel(c.startsAt))} ${esc(fmtTime(c.startsAt))}?">${ppl.map(x=>{const t=st(x.id),on=!!(t.going||t.waitlisted||t.attended);
    return `<button class="whob${t.waitlisted?" wait":""}" data-a="famrsvp" data-v="${esc(c.id)}" data-who="${esc(x.id)}" aria-pressed="${on}"${ended||t.attended?" disabled":""}>${on?`<i aria-hidden="true">✓</i>`:""}${esc(famName(x))}${t.waitlisted?" · waiting":t.attended?" · trained":""}</button>`}).join("")}</div>`}
function bookCard(c){
  const fill=c.capacity?Math.min(100,Math.round(100*c.going/c.capacity)):null;
  return `<div class="bookcard${c.myGoing?" mine":""}${c.kind==="private"?" priv":""}">
    <button class="bc-main" data-a="bookopen" data-v="${c.id}"><span class="bc-time mono"><span>${timeHTML(c.startsAt)}</span><small>${c.durationMin} min</small></span>
      <span class="bc-body"><b>${esc(c.title)}</b><span class="small muted">${[typeTag(c),c.level,c.coach&&("with "+c.coach)].filter(Boolean).map(esc).join(" · ")}</span>
      <span class="small mono">${esc(spotsTxt(c))}</span>${fill!==null&&c.kind!=="private"?`<span class="cap" aria-hidden="true"><i style="width:${fill}%"></i></span>`:""}${whoLine(c)}</span></button>
    <div class="bc-act row">${famToggles(c)?famWho(c)+(c.myGoing&&canCheckIn(c)&&!c.myAttended?`<button class="btn primary" data-a="checkin" data-v="${c.id}">Check in</button>`:""):bookActions(c)}</div></div>`}
// One line, then "Learn more" for the detail that matters but needn't be read every time.
const learnMore=(short,more)=>`<div class="small">${short}${more?` <details class="learn"><summary>Learn more</summary><p class="small muted">${more}</p></details>`:""}</div>`;
// Classes: on a plan with a weekly limit, one line saying how many are booked this week (the plan and fees are on Home's fees card).
function weekLimitLine(){const m=API.mem,p=m&&m.plan;if(!p||!p.classesPerWeek)return "";const full=m.bookedThisWeek>=p.classesPerWeek;
  return `<p class="small weeklimit" id="weeklimit"><span class="pill ${full?"due":"plain"}">${m.bookedThisWeek}/${p.classesPerWeek}</span> booked this week on ${esc(p.name)}</p>`}
const cap1=s=>String(s||"").charAt(0).toUpperCase()+String(s||"").slice(1);
// New members pick their plan: when they join, or from their membership card. It's a trial until the coach confirms their first payment.
const planList=ps=>{const cur=(API.me.gym||{}).currency;return `<div class="list">${ps.map(p=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><span><b>${esc(p.name)}</b><br><span class="small muted">${money(p.priceCents,cur)} ${esc(PERL[p.period]||"")}${p.classesPerWeek?` · ${p.classesPerWeek} classes a week`:""}</span></span><button class="btn sm primary" data-a="pickplan" data-v="${p.id}" aria-label="Pick ${esc(p.name)}">Pick</button></div>`).join("")}</div>`};
function planPickSheet(){const m=API.mem&&(API.mem.plans||[]).length?API.mem:API.pay;if(!m||!(m.plans||[]).length)return;S.ui.sheet={k:"planpick"};S.ui.stack=[];
  openSheet(`${sheetHead("Your plan")}<div class="stack-lg"><h1>Pick your plan</h1><p class="small">Which membership are you joining ${esc(gymName())} on? It starts as a free trial. Once your coach confirms your first payment, you're a member.</p><div id="pickplan">${planList(m.plans)}</div></div>`)}
async function pickPlan(id){try{const j=await api("POST","/me/plan",{planId:id});API.me=j.me;API.mem=undefined;API.pay=undefined;await Promise.all([loadMembership(),loadPay()]);if(S.ui.sheet&&S.ui.sheet.k==="planpick")hideSheet();render();
  toast(`You picked ${j.plan.name}. Pay with your reference and send the proof to start.`)}catch(e){toast(e.message)}}
// "Book my usual": one tap books this week's classes like last week's (same day, time and class), with the normal rules, and one toast says how it went.
async function bookUsual(btn){if(btn)btn.disabled=true;const at=c=>`${dayLabel(c.startsAt).replace(/,.*$/,"")} ${fmtTime(c.startsAt)}`;
  try{const j=await api("POST","/me/book-usual"),b=j.booked.length,w=j.waiting,f=j.failed;API.mem=undefined;await loadClasses(true);
    const bits=[b?`Booked ${b} class${b===1?"":"es"}`:"",w.length?`on the waitlist for ${w.map(c=>`${c.title} ${at(c)}${c.position?` (#${c.position})`:""}`).join(", ")}`:"",
      f.length?`couldn't book ${f.map(c=>`${c.title} ${at(c)}`).join(", ")}: ${f[0].reason.replace(/\.$/,"")}`:""].filter(Boolean);
    // Undo cancels just the bookings this made.
    const made=[...j.booked,...w].map(c=>c.id);
    render();toast(bits.length?cap1(bits.join(". "))+".":"You're already booked for your usual classes.",made.length?{label:"Undo",fn:async()=>{try{for(const id of made)await api("PUT",`/classes/${id}/rsvp`,{going:false});API.mem=undefined;await loadClasses(true);render();toast("Undone. Those bookings are cancelled.")}catch(e){toast(e.message)}}}:undefined)}
  catch(e){toast(e.message);if(btn)btn.disabled=false}}
function viewBook(){
  if(!API.me||!API.me.gym)return `${header()}<div class="empty">Join your gym (Me › Your account) to book classes.</div>`;
  if(!API.classes){loadClasses(true);return `${header()}<div class="empty">Loading classes…</div>`}
  if(API.mem===undefined){API.mem=null;loadMembership().then(()=>{if(S.ui.tab==="classes")render()})}
  if(API.notices===undefined){API.notices=null;loadNotices().then(()=>{if(S.ui.tab==="classes"&&!S.ui.sheet)render()})}
  if(API.pay===undefined){API.pay=null;loadPay().then(()=>{if(["classes","map","me"].includes(S.ui.tab)&&!S.ui.sheet)render()})}
  const v=S.ui.bookView||"classes",now=Date.now();
  const up=API.classes.filter(c=>clsEnd(c)>now);
  const groups=(list)=>{const g={};list.forEach(c=>{(g[dayKey(c.startsAt)]=g[dayKey(c.startsAt)]||[]).push(c)});return Object.values(g).map(cs=>`<section class="stack"><h2 class="label">${esc(dayLabel(cs[0].startsAt))}</h2>${cs.map(bookCard).join("")}</section>`).join("")};
  const cls=up.filter(c=>c.kind!=="private"),priv=up.filter(c=>c.kind==="private"),mineP=priv.filter(c=>c.myGoing),openP=priv.filter(c=>!c.myGoing&&!isFull(c));
  const mine=cls.filter(c=>c.myGoing||c.myWaitlisted);
  const p=gymProfile();
  return `${header()}<div class="stack-lg"><section class="stack"><h1 style="font-size:34px">Classes</h1>
    ${noticesCard()}${seg("Show","bookview",[["classes","Classes"],["private",`Privates${openP.length?` (${openP.length})`:""}`],["comps",`Comps${API.comps&&upcomingComps().length?` (${upcomingComps().length})`:""}`]],v)}</section>
    ${v==="comps"?compsList(false):v==="classes"?`${weekLimitLine()}
      ${(API.usual||[]).length?`<div class="stack" style="gap:6px"><button class="btn primary full" data-a="bookusual">Book my usual (${API.usual.length})</button><p class="small muted">Books this week's classes like the ones you did last week.</p></div>`:""}
      ${famToggles({kind:"class"})?(()=>{const fb=cls.filter(c=>famNames(c).length);return fb.length?`<section class="stack" id="fambooked"><h2 class="label">Booked</h2><div class="list famnext">${fb.slice(0,8).map(c=>`<button class="famrow" data-a="bookopen" data-v="${esc(c.id)}"><b>${esc(c.title)}</b><span class="small muted"> · ${esc(famNames(c).join(", "))}</span><span class="mono small">${esc(dayHM(c.startsAt))}</span></button>`).join("")}</div></section>`:""})()
      :mine.length?`<p class="small"><b>You're booked for ${mine.filter(c=>c.myGoing).length} class${mine.filter(c=>c.myGoing).length===1?"":"es"}</b>${mine.some(c=>c.myWaitlisted)?` and waiting for ${mine.filter(c=>c.myWaitlisted).length}`:""}.</p>`:""}
      ${(()=>{if(!S.ui.bcal){const nx=cls.map(c=>dayKey(c.startsAt)).sort()[0];calState("book");if(nx&&nx>addDays2(weekStart(todayK()),6))S.ui.bcal.anchor=nx}/* nothing left this week (e.g. Sunday night): open on the week of the next class */
        const st=calState("book"),g=byDay(cls),ws=weekStart(st.anchor);
        const shown=st.sel?(g[st.sel]||[]):cls.filter(c=>{const k=dayKey(c.startsAt);return k>=ws&&k<=addDays2(ws,6)});
        return `${calHeader("book",st,g)}${st.sel?`<p class="small muted">Showing ${esc(dayLabel(fromYmd(st.sel).toISOString()))}. <button class="linkbtn small" data-a="calday" data-k="book" data-v="${st.sel}">Show the whole week</button></p>`:""}
          ${shown.length?groups(shown):`<div class="empty">${cls.length?(st.sel?"No classes that day.":"No classes this week. Try next week."):"No classes on the calendar yet. When your coach adds them, they show up here."}</div>`}`})()}`
    :`${privJoinCard()}${API.pay?privLeftLine(API.pay):""}${mineP.length?`<section class="stack"><h2 class="label">Your private lessons</h2>${mineP.map(bookCard).join("")}</section>`:""}
      ${openP.length?groups(openP):`<div class="empty">No open private lesson slots right now.</div>`}
      <section class="panel stack"><h2 class="label">Want a different time?</h2>${learnMore("Ask your coach on WhatsApp.","The message is written for you: add the day and time that suit you.")}
        ${waBtn(privAskText(openP.concat(mineP)),"Ask for a time on WhatsApp",{phone:API.me.gym.waPhone,kind:"private_ask"})}
        ${API.me.gym.waPhone?"":`<p class="small muted">WhatsApp opens your chats: pick your coach.</p>`}${gymContact({phone:p.phone,email:p.email})}</section>`}
  </div>`}
function bookSheet(id){
  const c=(API.classes||[]).find(x=>x.id===id);if(!c)return;S.ui.sheet={k:"book",id};S.ui.stack=[];
  const pl=c.plan||{};const a=c.attendees;
  openSheet(`${sheetHead(c.kind==="private"?"Private lesson":"Class")}<div class="stack-lg"><div><h1>${esc(c.title)}</h1>
    <p class="muted">${esc(fmtWhen(c.startsAt))} · ${c.durationMin} min${c.coach?" · with "+esc(c.coach):""}${typeTag(c)?" · "+esc(typeTag(c)):""}${c.level?" · "+esc(c.level):""}</p>
    <p class="mono small">${esc(spotsTxt(c))}</p>${c.kind==="private"&&c.myPrice&&c.myPrice.accessCents&&!c.myGoing&&!API.privAccess?`<p class="small muted">Your gym charges an access fee of ${money(c.myPrice.accessCents,(API.me.gym||{}).currency)} in each month you have a private, if you're not on a membership.</p>`:""}</div>
    ${pl&&(pl.focus||(pl.ids||[]).length||pl.notes)?`<section class="stack"><h2 class="label">Coach's plan</h2>${pl.focus?`<p><b>${esc(pl.focus)}</b></p>`:""}${(pl.ids||[]).filter(i=>TM[i]).length?`<div class="list">${pl.ids.filter(i=>TM[i]).map(i=>tRow(TM[i])).join("")}</div>`:""}${pl.notes?`<p class="small">${esc(pl.notes)}</p>`:""}</section>`:""}
    ${famToggles(c)?`<section class="stack" id="famcoming"><h2 class="label">Who's coming?</h2>${famWho(c)}</section>`:""}
    ${c.kind!=="private"?`<section class="stack"><h2 class="label">Who's booked${c.capacity?` (${c.going}/${c.capacity})`:` (${c.going})`}</h2>
      ${a?(a.length?`<div class="list">${a.map(x=>`<div class="attrow"><span><b>${esc(x.me?"You":x.name)}</b></span>${beltChip(x.belt,x.stripes)}</div>`).join("")}</div>`:`<p class="small muted">Nobody yet. Be the first.</p>`):`<p class="small muted">Your gym keeps the list private.</p>`}
      ${c.waiting?`<p class="small muted">${c.waiting} on the waitlist.</p>`:""}</section>`:""}
    ${c.myGoing&&c.kind!=="private"&&!inClaude()?waBtn(`I'm going to ${c.title} at ${gymName()}, ${fmtWhen(c.startsAt)}. Coming? Book here: ${appLink("#classes")}`,"Ask a training partner to come",{kind:"class"}):""}
  </div>`,false,famToggles(c)?undefined:{act:`<div class="row grow" style="flex-wrap:nowrap;gap:8px;justify-content:flex-end">${bookActions(c,true)}</div>`});
}
// who: someone on a parent's login (the "who's coming?" toggles), booked without switching the app to them.
async function doBook(id,going,sure,who){
  // An adult booking a kids class is asked first: it's usually a mis-tap.
  const fm=who&&API.me&&(API.me.family||[]).find(x=>x.id===who),adult=who?!!(fm&&fm.self):API.me&&!API.me.kid,nm=fm&&!fm.self?first(fm.name):"";
  const k=going&&!sure&&API.me&&adult&&!isCoach()&&(API.classes||[]).find(x=>x.id===id);
  if(k&&k.kind!=="private"&&kidsClass(k)){S.ui.sheet={k:"kidsask"};S.ui.stack=[];
    return openSheet(`${sheetHead("Book a class")}<div class="stack-lg"><h1>This is a kids class</h1><p><b>${esc(k.title)}</b> · ${esc(fmtWhen(k.startsAt))}. Book it anyway?</p></div>`,false,
      {act:`<button class="btn grow" data-a="close">Not now</button><button class="btn primary grow" data-a="rsvpsure" data-v="${esc(id)}"${who?` data-who="${esc(who)}"`:""}>Book anyway</button>`})}
  try{const r=await api("PUT",`/classes/${id}/rsvp`,{going,...(who&&who!==API.me.id?{who}:{})});jfTrack(going?"book":"cancel_booking",{waitlisted:!!r.waitlisted,family:!!who});API.fam=undefined;
    toast(going?(r.waitlisted?`It's full, so ${nm||"you"}${nm?" is":"'re"} on the waitlist at #${r.position}. We'll email you if a spot opens.`:nm?`${nm} is booked.`:"Booked. See you on the mat."):nm?`${nm}'s booking is cancelled.`:"Cancelled.");
    await loadClasses(true);{const c=going&&!r.waitlisted&&(API.classes||[]).find(x=>x.id===id);if(c&&c.kind==="private")toast(`Booked.${myPriceTxt(c)?` ${myPriceTxt(c)}.`:""} Free to cancel until it starts.`)}API.mem=undefined;await loadMembership();if(API.pay)await loadPay();afterBook(id)}
  catch(e){toast(e.message);
    // The gym may have changed who can book privates since the list loaded: reload it, so the "how to join" card and buttons show.
    const c=going&&e.status===403&&(API.classes||[]).find(x=>x.id===id);if(c&&c.kind==="private"){await loadClasses(true);if(API.pay)await loadPay();afterBook(id)}}}
async function doCheckin(id){try{await api("POST",`/classes/${id}/checkin`);jfTrack("check_in",{});toast("Checked in. Have a good session.");await loadClasses(true);afterBook(id)}catch(e){toast(e.message)}}
function afterBook(id){if(S.ui.sheet&&S.ui.sheet.k==="book")bookSheet(id);else render()}

/* ----- coach: insights ----- */
const SEG={regular:["Regulars","1.5+ classes a week"],occasional:["Occasional","Trains, but less than weekly-plus"],at_risk:["At risk","Stopped or dropped off"],new:["New","Joined in the last 30 days"],inactive:["Not training","Nothing in 60 days"]};
const DOW=["","Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
async function loadInsights(){try{COACH.insights=await api("GET","/coach/insights")}catch(e){toast(e.message)}if(S.ui.sheet&&S.ui.sheet.k==="insights")insightsSheet(true)}
function weekChart(weeks){
  const max=Math.max(1,...weeks.map(w=>w.visits)),W=340,H=150,pad=22,bw=Math.floor((W-8)/weeks.length)-2;
  const bars=weeks.map((w,i)=>{const h=Math.round((H-pad-14)*w.visits/max),x=4+i*(bw+2),y=H-pad-h;const lbl=new Date(w.wk+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"});
    return `<g class="bar" tabindex="0" aria-label="Week of ${esc(lbl)}: ${w.visits} visits by ${w.people} people"><rect class="hit" x="${x-1}" y="0" width="${bw+2}" height="${H-pad}" fill="transparent"/>${h?`<path d="M${x},${H-pad} V${y+4} q0,-4 4,-4 h${bw-8} q4,0 4,4 V${H-pad} Z" fill="var(--chart)"/>`:""}<title>Week of ${esc(lbl)}: ${w.visits} visits by ${w.people} people</title></g>`}).join("");
  const first=new Date(weeks[0].wk+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"});
  const last=weeks[weeks.length-1];
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Visits per week for the last 12 weeks, from ${weeks[0].visits} to ${last.visits}"><line x1="0" x2="${W}" y1="${H-pad}" y2="${H-pad}" stroke="var(--line)"/>${bars}
    <text x="4" y="${H-6}" class="ax">${esc(first)}</text><text x="${W-4}" y="${H-6}" text-anchor="end" class="ax">This week</text>${weeks.some(w=>w.visits)?`<text x="4" y="11" class="ax">${max} max</text>`:`<text x="${W/2}" y="${(H-pad)/2}" text-anchor="middle" class="ax">No visits recorded yet</text>`}</svg>
    <figcaption class="small muted">Visits per week. Bars count check-ins (or bookings, for classes nobody checked in at). Tap a bar for the number.</figcaption>
    <details class="small"><summary>Show as a table</summary><table class="tbl"><tr><th>Week of</th><th>Visits</th><th>People</th></tr>${weeks.map(w=>`<tr><td>${esc(w.wk)}</td><td>${w.visits}</td><td>${w.people}</td></tr>`).join("")}</table></details></figure>`}
function trend(a,b){if(!b&&!a)return "";if(!b)return `<span class="tr up">new</span>`;const p=Math.round(100*(a-b)/b);return p===0?`<span class="tr">±0%</span>`:`<span class="tr ${p>0?"up":"down"}">${p>0?"▲":"▼"} ${Math.abs(p)}%</span>`}
function coachInsights(){
  const I=COACH.insights;if(!I){loadInsights();return `<div class="empty">Working out who's training…</div>`}
  const cur=I.currency,k=I.kpis,f=COACH.segFilter||"";
  const st=I.students.map(s=>({...s,ready:readinessFor(s.mastery,goalOf(s))}));
  const atRisk=st.filter(s=>s.segment==="at_risk").sort((a,b)=>b.p28-a.p28);
  const review=st.filter(s=>(s.sinceRank>=24&&s.ready>=60)||s.sinceRank>=40).sort((a,b)=>b.sinceRank-a.sinceRank);
  const newQuiet=st.filter(s=>s.segment==="new"&&s.total180<=1);
  const busy=I.slots.filter(s=>(s.fill!==null&&s.fill>=85)||s.waitlisted>=2),quiet=I.slots.filter(s=>s.avg<3&&s.n>=3);
  const ids=a=>a.map(s=>s.id).join(",");
  const card=(tone,title,body,act)=>`<div class="insight ${tone}"><b>${title}</b><div class="small">${body}</div>${act?`<div class="row">${act}</div>`:""}</div>`;
  const nm=a=>a.slice(0,6).map(s=>`<button class="linkbtn tap" data-a="student" data-v="${s.id}">${esc(s.name)}</button>`).join(", ")+(a.length>6?` and ${a.length-6} more`:"");
  const byId={};st.forEach(x=>byId[x.id]=x);
  // Who owes: the same people as Today, Money and the Owing chip (not anyone whose proof is being checked or card is processing).
  const ros=Object.fromEntries(students().map(p=>[p.id,p])),unpaid=I.revenue?I.revenue.unpaid.filter(u=>!ros[u.id]||owesNow(ros[u.id])):[];
  const mailBtn=(kind,a)=>{const one=a.length===1&&byId[a[0].id]&&byId[a[0].id].phone;const m=MSG[kind]||MSG.blank;
    return (API.status.mail?`<button class="btn" data-a="msgnew" data-k="${kind}" data-v="${ids(a)}">Email ${a.length===1?"them":"all "+a.length}</button>`:"")+waBtn((one?`Hi ${hiName(byId[a[0].id])}, `:"")+m[1].replace(/\n\n/g,"\n\n"),one?"WhatsApp them":"WhatsApp",{phone:one||"",kind:"insight_"+kind})};
  const cards=[
    atRisk.length&&card("warn",`${atRisk.length} student${atRisk.length>1?"s":""} at risk of dropping off`,`${nm(atRisk)}. They used to come regularly but have stopped or halved in the last 4 weeks. A short personal message often brings people back.`,mailBtn("risk",atRisk)),
    unpaid.length&&card("warn",`${unpaid.length} owe`,`${unpaid.slice(0,6).map(u=>`<button class="linkbtn tap" data-a="student" data-v="${u.id}">${esc(u.name)}</button> (${money(u.dueCents,cur)})`).join(", ")}${unpaid.length>6?` and ${unpaid.length-6} more`:""}.`,mailBtn("pay",unpaid)),
    review.length&&card("good",`${review.length} might be ready for a stripe or belt review`,`${review.slice(0,6).map(s=>`<button class="linkbtn tap" data-a="student" data-v="${s.id}">${esc(s.name)}</button> (${s.sinceRank} classes since last promotion, ${s.ready}% of their next-belt techniques)`).join(", ")}.`,""),
    newQuiet.length&&card("",`${newQuiet.length} new member${newQuiet.length>1?"s":""} haven't really started`,`${nm(newQuiet)} joined recently and have trained once or not at all. Getting them to a few classes early helps them stick.`,mailBtn("welcome",newQuiet)),
    ...busy.slice(0,3).map(s=>card("good",`${DOW[s.dow]} ${esc(s.hm)} ${esc(s.title)} is busy`,`${s.fill!==null?`Runs ${s.fill}% full on average`:`Averages ${s.avg} people`}${s.waitlisted?`, with a waitlist ${s.waitlisted} of the last ${s.n} weeks`:""}. Consider raising the limit or adding a second session.`,"")),
    ...quiet.slice(0,3).map(s=>card("",`${DOW[s.dow]} ${esc(s.hm)} ${esc(s.title)} is quiet`,`Averages ${s.avg} ${s.avg===1?"person":"people"} over the last ${s.n} weeks. Move it, merge it, or turn it into an open mat or privates.`,"")),
    I.plans&&I.noPlan&&I.plans.length?card("",`${I.noPlan} student${I.noPlan>1?"s have":" has"} no membership plan`,`Put them on a plan from their page in Members.`,`<button class="btn" data-a="coachgo" data-v="roster">Open Members</button>`):"",
  ].filter(Boolean);
  const list=st.filter(s=>!f||s.segment===f).sort((a,b)=>b.d28-a.d28||a.name.localeCompare(b.name));
  const ret=k.retention.base?Math.round(100*k.retention.retained/k.retention.base):null;
  const pct=I.revenue&&I.revenue.expected?Math.min(100,Math.round(100*I.revenue.collected/I.revenue.expected)):0;
  return `<section class="stack-lg">
    <div class="stats four"><div class="stat"><b>${k.active}</b><span>Active members</span></div><div class="stat"><b>${k.perWeek}</b><span>Visits / week ${trend(k.visits28,k.prev28)}</span></div><div class="stat"><b>${k.perMember}</b><span>Per member / week</span></div><div class="stat"><b>${ret===null?"–":ret+"%"}</b><span>Still training after 90 days</span></div></div>
    ${weekChart(I.weeks)}
    <section class="stack"><h2 class="label">Needs your attention</h2>${cards.length?cards.join(""):`<p class="small muted">Nothing urgent. Everyone's training${I.revenue?" and paid up":""}.</p>`}</section>
    <section class="stack"><h2 class="label">Students</h2>
      <div class="segpills">${["","regular","occasional","at_risk","new","inactive"].map(s=>`<button data-a="segf" data-v="${s}" aria-pressed="${f===s}">${s?esc(SEG[s][0]):"All"} <b>${s?I.segments[s]:st.length}</b></button>`).join("")}</div>
      ${f?`<p class="small muted">${esc(SEG[f][1])}.</p>`:""}
      <div class="list">${list.map(s=>`<button class="trow" data-a="student" data-v="${s.id}" style="grid-template-columns:minmax(0,1fr) auto"><span><span class="nm">${esc(s.name)}</span><span class="meta">${beltChip(s.belt,s.stripes)}<span class="segtag ${s.segment}">${esc(SEG[s.segment][0])}</span><span>${s.last?`Last ${s.daysSince===0?"today":s.daysSince===1?"yesterday":s.daysSince+" days ago"}`:"Never trained"}</span>${s.streak>1?`<span>${s.streak}-week streak</span>`:""}${s.planName?`<span>${esc(s.planName)}</span>`:""}</span></span><span class="mono" style="text-align:right"><b>${s.d28}</b><small class="muted"> / 4 wks</small><br>${trend(s.d28,s.p28)}</span></button>`).join("")||`<div class="empty">Nobody here.</div>`}</div></section>
    ${I.slots.length?`<section class="stack"><h2 class="label">Class times (last 8 weeks)</h2><table class="tbl"><tr><th>When</th><th>Class</th><th>Avg</th><th>Full</th></tr>${I.slots.map(s=>`<tr><td class="mono">${DOW[s.dow]} ${esc(s.hm)}</td><td>${esc(s.title)}</td><td class="mono">${s.avg}</td><td class="mono">${s.fill===null?"–":s.fill+"%"}${s.waitlisted?" · waitlist":""}</td></tr>`).join("")}</table></section>`:""}
    ${I.revenue?`<section class="stack"><h2 class="label">Money this month</h2>
      <div class="meter"><div class="row between"><b class="mono">${money(I.revenue.collected,cur)}</b><span class="small muted">of ${money(I.revenue.expected,cur)} expected</span></div><span class="cap"><i style="width:${pct}%"></i></span></div>
      ${I.plans.length?`<table class="tbl"><tr><th>Plan</th><th>Members</th><th>Per month</th></tr>${I.plans.map(p=>`<tr><td>${esc(p.name)}</td><td class="mono">${p.members}</td><td class="mono">${money(p.monthlyCents,cur)}</td></tr>`).join("")}</table>`:`<p class="small muted">Add membership plans in the Gym tab to see revenue by plan.</p>`}</section>`:""}
  </section>`}

/* ----- coach: email students ----- */
const MSG={risk:["Missed you on the mats","Hey! We haven't seen you at training for a little while and wanted to check in.\n\nIf something's getting in the way (time, an injury, anything), reply and let us know. We'd love to see you back. Have a look at this week's classes in the app and book one."],
  comp:["Competition: what you need to know","Hi team!\n\nHere's what you need for the competition: weigh-in time, what to bring, and when we're meeting.\n\n"],
  pay:["Membership payment for this month","Hi! A quick reminder that this month's membership hasn't come through yet.\n\nIf you've already paid, reply with your proof of payment and we'll sort it out. Thanks!"],
  welcome:["How's your first month going?","Welcome to the gym! We noticed you haven't made it to many classes yet.\n\nThe first few weeks are the hardest. Book two classes this week in the app and come say hi. Questions? Just reply to this email."],
  blank:["",""]};
function msgSheet(kind,ids){
  const ppl=(COACH.insights?COACH.insights.students:[]).concat(COACH.roster?COACH.roster.people:[]);const by={};ppl.forEach(p=>by[p.id]=p);
  S.ui.msg={ids:ids.filter(i=>by[i]),kind};const m=MSG[kind]||MSG.blank;S.ui.sheet={k:"msg"};S.ui.stack=[];
  openSheet(`${sheetHead("Email students")}<form id="msgform" class="stack-lg" novalidate>${verifyLine()}
    <div class="stack"><span class="small muted">To</span><div class="chips">${S.ui.msg.ids.map(i=>`<span class="chip">${esc(by[i].name)}</span>`).join("")}</div><p class="small muted">Each person gets their own email. Replies come to ${esc(API.me.email)}.</p></div>
    <label class="f">Subject<input id="m-sub" name="subject" value="${esc(m[0])}"></label>
    <label class="f">Message<textarea id="m-text" name="text" rows="8">${esc(m[1])}</textarea></label></form>`,false,{act:`<button class="btn primary grow" type="submit" form="msgform">Send ${S.ui.msg.ids.length} email${S.ui.msg.ids.length===1?"":"s"}</button>`});
}
async function sendMsg(form){const btn=document.querySelector('#sheetbar [type=submit]');if(btn)btn.disabled=true;
  try{const j=await api("POST","/coach/message",{userIds:S.ui.msg.ids,subject:form.querySelector("[name=subject]").value,text:form.querySelector("[name=text]").value});
    jfTrack("coach_message",{kind:S.ui.msg.kind,count:j.sent});hideSheet();render();toast(`Sent ${j.sent} email${j.sent===1?"":"s"}.${j.failed.length?" Couldn't send to "+j.failed.join(", ")+" today.":""}${(j.noEmail||[]).length?` No email for ${j.noEmail.join(", ")}: use WhatsApp.`:""}${(j.held||[]).length?` ${j.held.join(", ")} ${j.held.length>1?"aren't":"isn't"} on the app: use WhatsApp for now (email reaches them once your gym is a week old).`:""}${(j.stopped||[]).length?` ${j.stopped.join(", ")} asked not to get your gym's emails.`:""}`)}
  catch(e){if(e.data&&e.data.verify){verifySheet(e.message);return}toast(e.message);if(btn)btn.disabled=false}}

/* ----- coach: membership plans ----- */
function plansPanel(){const ps=(COACH.roster&&COACH.roster.plans)||[],cur=API.me.gym.currency,ed=S.ui.planEdit;
  // Website prices that become plans: memberships paid each week, month, term or year. Joining fees, drop-ins and private lessons stay as prices.
  const rates=planRates(gymProfile().rates,ps.map(p=>p.name));
  const form=p=>`<form id="planform" class="stack" data-id="${p?p.id:""}"><div class="grid2"><label class="f">Plan name<input name="name" value="${esc(p?p.name:"")}" placeholder="e.g. Unlimited"></label><label class="f">Price (${esc(cur)})<input name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${p?p.priceCents/100:""}"></label></div>
    <div class="grid2"><label class="f">Per<select name="period">${["month","week","year","term","class","once"].map(x=>`<option value="${x}"${(p?p.period:"month")===x?" selected":""}>${x==="once"?"Once-off":x==="term"?"Term (3 months)":cap1(x)}</option>`).join("")}</select></label><label class="f">Classes a week<input name="cpw" type="number" inputmode="numeric" min="1" max="30" value="${p&&p.classesPerWeek?p.classesPerWeek:""}" placeholder="Unlimited"></label></div>
    <label class="f">Private lesson price (${esc(cur)})<input id="pl-priv" name="priv" type="number" inputmode="decimal" min="0" step="0.01" value="${p&&p.privateCents!=null?p.privateCents/100:""}" placeholder="The slot's price"></label>${rateChips("pl-priv")}
    ${p?`<label class="row small"><input name="active" type="checkbox"${p.active?" checked":""}> Offered to new members</label>`:""}
    <div class="row"><button class="btn primary" type="submit">${p?"Save plan":"Add plan"}</button><button class="btn ghost" type="button" data-a="planedit" data-v="">Cancel</button></div></form>`;
  return `<div class="panel stack"><h2 class="label">Membership plans</h2>${learnMore("Weekly limits stop extra bookings.","Put each student on a plan from their page in Members. More insights shows revenue by plan.")}
    ${ps.length?`<div class="list">${ps.map(p=>ed===p.id?form(p):`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><span><b>${esc(p.name)}</b>${p.active?"":" <span class='small muted'>(not offered)</span>"}<br><span class="small muted">${money(p.priceCents,cur)} ${esc(PERL[p.period]||"")}${p.classesPerWeek?` · ${p.classesPerWeek}/week`:" · unlimited"}${p.privateCents!=null?` · privates ${money(p.privateCents,cur)}`:""}</span></span><button class="btn ghost" data-a="planedit" data-v="${p.id}">Edit</button></div>`).join("")}</div>`:""}
    ${ed==="new"?form(null):`<div class="row"><button class="btn" data-a="planedit" data-v="new">+ Add a plan</button>${rates.length?`<button class="btn" data-a="plansfromrates">Use my website prices (${rates.length})</button>`:""}</div>`}</div>`}
// "What's it for?" on a payment: fees, or one of the gym's private-lesson packs.
function packPick(id,cur){const ks=(COACH.packs||[]).filter(k=>k.active||k.id===cur);if(!ks.length)return "";
  return `<label class="f">What's it for?<select id="${id}" name="pack"><option value="">Fees</option>${ks.map(k=>`<option value="${k.id}" data-price="${k.priceCents}"${k.id===cur?" selected":""}>${esc(k.name)} · ${k.lessons} lessons</option>`).join("")}</select></label>`}
function packsPanel(){if(COACH.packs===undefined){COACH.packs=null;api("GET","/coach/packs").then(j=>{COACH.packs=j.packs;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  const ks=COACH.packs||[],cur=API.me.gym.currency,ed=S.ui.packEdit;
  const form=k=>`<form id="packform" class="stack" data-id="${k?k.id:""}" novalidate><div class="grid2"><label class="f">Pack name<input name="name" value="${esc(k?k.name:"")}" placeholder="e.g. 10 private lessons"></label><label class="f">Lessons<input name="lessons" type="number" inputmode="numeric" min="1" max="100" value="${k?k.lessons:""}" placeholder="10"></label></div>
    <div class="grid2"><label class="f">Price (${esc(cur)})<input name="price" type="number" inputmode="decimal" min="5" step="0.01" value="${k?k.priceCents/100:""}"></label><label class="f">Expires after (months)<input name="exp" type="number" inputmode="numeric" min="0" max="36" value="${k&&k.expiryMonths?k.expiryMonths:""}" placeholder="Never"></label></div>
    ${k?`<label class="row small"><input name="active" type="checkbox"${k.active?" checked":""}> Students can buy it</label>`:""}
    <div class="row"><button class="btn primary" type="submit">${k?"Save pack":"Add pack"}</button><button class="btn ghost" type="button" data-a="packedit" data-v="">Cancel</button></div></form>`;
  return `<div class="stack subpanel" id="packs-panel"><h2 class="label">Packs</h2>${learnMore("Bought on the Pay sheet. Each private uses one lesson.","They pay by card or EFT. Once it's paid, each private they're checked into, or still booked on when it starts, uses one lesson. With none left, a private costs their price above, that month.")}
    ${ks.length?`<div class="list">${ks.map(k=>ed===k.id?form(k):`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><span><b>${esc(k.name)}</b>${k.active?"":" <span class='small muted'>(not offered)</span>"}<br><span class="small muted">${k.lessons} lessons · ${money(k.priceCents,cur)}${k.expiryMonths?` · expires after ${k.expiryMonths} month${k.expiryMonths>1?"s":""}`:""}</span></span><button class="btn ghost" data-a="packedit" data-v="${k.id}">Edit</button></div>`).join("")}</div>`:""}
    ${ed==="new"?form(null):`<div class="row"><button class="btn" data-a="packedit" data-v="new">+ Add a pack</button></div>`}</div>`}
async function savePack(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";const id=form.dataset.id;
  const body={name:v("name"),lessons:Number(v("lessons")),priceCents:Math.round(Number(v("price"))*100),expiryMonths:v("exp")?Number(v("exp")):null,active:form.querySelector("[name=active]")?form.querySelector("[name=active]").checked:true};
  try{const j=await api(id?"PATCH":"POST",id?`/coach/packs/${id}`:"/coach/packs",body);COACH.packs=(COACH.packs||[]).filter(k=>k.id!==j.pack.id).concat([j.pack]).sort((a,b)=>a.lessons-b.lessons);S.ui.packEdit=null;render();toast(id?"Pack saved.":"Pack added. Students see it on their Pay sheet.")}catch(e){toast(e.message)}}
// What clients who only take private lessons need: nothing extra, an access fee each month they have a private, or a membership
// (one of the plans ticked here) to book one. Coaches can still add anyone to a private themselves.
function accessPanel(){const pi=COACH.payInfo;if(!pi)return "";const cur=API.me.gym.currency||"ZAR",c=pi.accessFeeCents||0,ids=pi.privatePlanIds||[];
  const m=pi.accessMode==="membership"?"membership":pi.accessMode==="fee"&&c?"fee":"none";
  const ps=((COACH.roster&&COACH.roster.plans)||[]).filter(p=>p.active||ids.includes(p.id)),on=ps.filter(p=>ids.includes(p.id)).map(p=>p.name);
  const now=m==="membership"?`Right now they need the <b>${esc(on.join(" or ")||"chosen")}</b> membership to book a private.`:m==="fee"?`Right now they pay an access fee of <b>${money(c,cur)}</b> per month, in each month they book or attend a private.`:"Right now they pay only their private lesson price.";
  const opt=(v,t,d,more)=>`<label class="row small" style="flex-wrap:nowrap;align-items:flex-start"><input type="radio" name="mode" value="${v}" style="width:auto;flex:none;margin-top:3px"${m===v?" checked":""}><span><b>${t}</b><br><span class="muted">${d}</span></span></label>${more?`<div class="stack" data-acc="${v}" style="padding-left:28px"${m===v?"":" hidden"}>${more}</div>`:""}`;
  return `<form id="accessform" class="stack subpanel" novalidate><h2 class="label">Clients who only take private lessons…</h2>
    <p class="small">${now}</p>
    ${opt("none","Pay nothing extra","Only their private lesson price.")}
    ${opt("fee",`Pay an access fee${c?` of ${money(c,cur)}`:""} a month`,"In each month they book or attend a private.",`<label class="f">Access fee per month (${esc(cur)})<input id="acc-fee" name="fee" type="number" inputmode="decimal" min="0" step="0.01" value="${c?c/100:""}"></label>`)}
    ${opt("membership","Need a membership to book","Only plans you tick can book a private.",ps.length?`<span class="small muted">Plans that allow privates</span>${ps.map(p=>`<label class="row small"><input type="checkbox" name="plan" value="${p.id}" style="width:auto;flex:none"${ids.includes(p.id)?" checked":""}> ${esc(p.name)} <span class="muted">· ${money(p.priceCents,cur)} ${esc(PERL[p.period]||"")}</span></label>`).join("")}`:`<p class="small muted">Add a membership plan above first.</p>`)}
    <details class="learn small"><summary>Learn more</summary><p class="small muted">Access fee: only clients with no plan and no monthly fee pay it. To charge it to someone, set their monthly fee override to 0. Membership: they see how to join instead of Book. You can still add anyone to a private yourself from the slot in Schedule.</p></details>
    <div class="row"><button class="btn" type="submit">Save</button></div></form>`}
function accessModeShow(form){const m=(form.querySelector("[name=mode]:checked")||{}).value;form.querySelectorAll("[data-acc]").forEach(x=>{x.hidden=x.dataset.acc!==m})}
async function saveAccess(form){const mode=(form.querySelector("[name=mode]:checked")||{}).value||"none",body={mode},cur=API.me.gym.currency;
  if(mode==="fee")body.accessFeeCents=Math.round(Number(form.querySelector("[name=fee]").value||0)*100);
  if(mode==="membership")body.planIds=[...form.querySelectorAll("[name=plan]:checked")].map(x=>x.value);
  try{const j=await api("PATCH","/coach/gym/access-fee",body);COACH.payInfo={...(COACH.payInfo||{}),...j};COACH.money=null;await coachLoad("roster");
    const names=((COACH.roster&&COACH.roster.plans)||[]).filter(p=>j.privatePlanIds.includes(p.id)).map(p=>p.name).join(" or ");
    toast(j.accessMode==="membership"?`Saved. Only members on ${names} can book privates.`:j.accessMode==="fee"&&j.accessFeeCents?`Access fee saved: ${money(j.accessFeeCents,cur)} a month.`:"Saved. Private-only clients pay just their private lesson price.")}catch(e){toast(e.message)}}
/* ----- private lessons: what each client pays (price tiers), the access fee and packs, together in Money > Setup ----- */
// Prices on the gym's website that look like private lessons, offered as one-tap prices.
const PRIV_RE=/private|\b1[\s-]?on[\s-]?1\b|one[\s-]on[\s-]one|personal train|\bpt\b/i;
// Website prices that are memberships: paid each week, month, term or year. A joining fee, drop-in, trial or private lesson is a price, not a plan.
// Read from the name only: a note like "No joining fee" is about a membership.
const NOT_PLAN_RE=/joining|registration|sign[\s-]?up|admin(istration)? fee|drop[\s-]?in|casual|single class|per class|once[\s-]?off|trial|grading|uniform/i;
const planRates=(rates,have=[])=>{const seen=new Set(have.map(n=>String(n).toLowerCase()));return (rates||[]).filter(r=>{const k=String(r.name||"").toLowerCase(),t=`${r.name} ${r.note||""}`,ok=!!k&&!seen.has(k)&&["month","week","term","year"].includes(r.period)&&!PRIV_RE.test(t)&&!NOT_PLAN_RE.test(r.name);if(ok)seen.add(k);return ok})};
const privRates=()=>(gymProfile().rates||[]).filter(r=>Number(r.price)>0&&PRIV_RE.test(`${r.name} ${r.note||""}`));
function rateChips(target){const rs=privRates();if(!rs.length)return "";
  return `<div class="stack" style="gap:6px"><span class="small muted">From your website: tap one to use it</span><div class="chips">${rs.map(r=>`<button type="button" class="chip" data-a="ratefill" data-v="${Number(r.price)}" data-for="${target}">${esc(r.name)} · ${esc(priceTxt(r,API.me.gym.currency))}</button>`).join("")}</div></div>`}
function privatesPanel(){const pi=COACH.payInfo,cur=API.me.gym.currency||"ZAR",c=pi?pi.privateCents:null,ps=((COACH.roster&&COACH.roster.plans)||[]).filter(p=>p.active||p.privateCents!=null);
  const line=(a,b)=>`<div class="row between" style="border-top:1px solid var(--line);padding-block:8px;flex-wrap:nowrap"><span>${a}</span><b class="mono">${b}</b></div>`;
  return `<section class="panel stack" id="privates-panel"><h2 class="label">Private lessons</h2>
    ${learnMore("What a private costs. A pack lesson is used first.","Then members pay their plan's private price, and clients without a membership (no plan and no monthly fee) pay the price below. With no price set, it's the slot's price. The price is fixed when they book: changing it later doesn't change privates already booked.")}
    ${pi?`<form id="privpriceform" class="stack" novalidate><div class="row" style="flex-wrap:nowrap;align-items:flex-end"><label class="f" style="flex:1">Clients without a membership (${esc(cur)})<input id="pp-fee" name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${c!=null?c/100:""}" placeholder="The slot's price"></label><button class="btn" type="submit">Save</button></div>${rateChips("pp-fee")}</form>`:`<p class="small muted">Loading…</p>`}
    <div class="stack" style="gap:0"><span class="small muted">Members, by plan</span>${ps.length?ps.map(p=>line(esc(p.name),p.privateCents!=null?esc(money(p.privateCents,cur)):`<span class="small muted">Slot price</span>`)).join(""):`<p class="small muted">No plans yet. Add one above, with its private lesson price.</p>`}
      ${ps.length?`<p class="small muted" style="margin-top:6px">Set a plan's private price with Edit, under Membership plans.</p>`:""}</div>
    ${accessPanel()}${packsPanel()}</section>`}
async function savePrivPrice(form){const raw=form.querySelector("[name=price]").value.trim(),c=raw===""?null:Math.round(Number(raw)*100);
  try{const j=await api("PATCH","/coach/gym/private-price",{privateCents:c});COACH.payInfo={...(COACH.payInfo||{}),privateCents:j.privateCents};COACH.money=null;render();
    toast(j.privateCents==null?"Cleared. Clients without a membership pay the slot's price.":`Saved: ${money(j.privateCents,API.me.gym.currency)} a private for clients without a membership. Privates already booked keep their price.`)}catch(e){toast(e.message)}}
async function savePlan(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";const id=form.dataset.id;
  const body={name:v("name"),priceCents:Math.round(Number(v("price"))*100),period:v("period"),classesPerWeek:v("cpw")?Number(v("cpw")):null,privateCents:v("priv")===""?null:Math.round(Number(v("priv"))*100),active:form.querySelector("[name=active]")?form.querySelector("[name=active]").checked:true};
  try{await api(id?"PATCH":"POST",id?`/coach/plans/${id}`:"/coach/plans",body);S.ui.planEdit=null;await coachLoad("roster");toast(id?"Plan saved.":"Plan added. Put students on it from the Roster.")}catch(e){toast(e.message)}}

/* ----- coach: private lesson slots ----- */
/* Private lesson slots: tap the hours you're free (no typing times on a phone keypad), add an odd time if needed, repeat weekly. */
const PV_HOURS=Array.from({length:16},(_,i)=>String(i+6).padStart(2,"0")+":00");
const pvChip=(t,on)=>`<button type="button" class="tchip" data-a="pvtime" data-v="${t}" aria-pressed="${on}">${t}</button>`;
function privSheet(){S.ui.sheet={k:"priv"};S.ui.stack=[];const ds2=addDays2(todayK(),1),last=lsGet("jf.pvTimes")||[],extra=last.filter(t=>!PV_HOURS.includes(t));
  openSheet(`${sheetHead("Private lesson slots")}<form id="privform" class="stack-lg" novalidate><p class="small">Tap the times you're free. Students see open slots under Classes › Privates and book one; a booked slot disappears for everyone else.</p>
    <label class="f">Date<input id="pv-date" name="date" type="date" value="${ds2}" min="${todayK()}"></label>
    <div class="stack"><div class="row between"><span class="flabel">Start times</span><button type="button" class="linkbtn small" data-a="pvclear">Clear</button></div>
      <div class="tgrid" id="pv-grid">${[...PV_HOURS,...extra].sort().map(t=>pvChip(t,last.includes(t))).join("")}</div>
      <div class="row" style="flex-wrap:nowrap"><input id="pv-other" type="time" step="900" aria-label="Another start time" style="flex:1"><button type="button" class="btn" data-a="pvadd">Add time</button></div></div>
    <label class="f">Repeat<select id="pv-rep" name="rep"><option value="1">Just this day</option><option value="4">Same times every week, 4 weeks</option><option value="8">Every week, 8 weeks</option><option value="12">Every week, 12 weeks</option></select></label>
    <div class="grid2"><label class="f">Minutes<select id="pv-dur" name="dur">${[30,45,60,75,90,120].map(m=>`<option${m===(lsGet("jf.pvDur")||60)?" selected":""}>${m}</option>`).join("")}</select></label><label class="f">Price (${esc(API.me.gym.currency||"ZAR")})<input id="pv-price" name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${esc((lsGet("jf.pvPrice")??""))}"></label></div>
    <div class="grid2">${coachField("pv-coach",API.me.name,false)}<label class="f">People<select name="cap"><option value="1">1 (private)</option><option value="2">2 (semi-private)</option><option value="3">3</option></select></label></div>
    <label class="f">Title<input name="title" value="Private lesson"></label>
    <p class="small muted" id="pv-sum" aria-live="polite"></p></form>`,false,{act:`<button class="btn primary grow" type="submit" form="privform" id="pv-go">Add slots</button>`});pvSum()}
function pvPicked(){return [...document.querySelectorAll('#pv-grid .tchip[aria-pressed="true"]')].map(b=>b.dataset.v).sort()}
function pvSum(){const el=document.getElementById("pv-sum");if(!el)return;const n=pvPicked().length,w=Number((document.getElementById("pv-rep")||{}).value||1),go=document.getElementById("pv-go");
  el.textContent=n?`${n} time${n>1?"s":""}${w>1?` × ${w} weeks`:""} = ${n*w} slot${n*w>1?"s":""}`:"Pick at least one start time.";if(go)go.textContent=n?`Add ${n*w} slot${n*w>1?"s":""}`:"Add slots"}
function pvAdd(){const i=document.getElementById("pv-other"),t=(i&&i.value||"").slice(0,5);if(!/^\d{2}:\d{2}$/.test(t)){toast("Pick a time first.");return}
  const g=document.getElementById("pv-grid"),have=g.querySelector(`[data-v="${t}"]`);if(have)have.setAttribute("aria-pressed","true");
  else{const after=[...g.children].find(b=>b.dataset.v>t);after?after.insertAdjacentHTML("beforebegin",pvChip(t,true)):g.insertAdjacentHTML("beforeend",pvChip(t,true))}i.value="";pvSum()}
async function savePriv(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  const times=pvPicked();if(!times.length){toast("Tap at least one start time.");return}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v("date"))){toast("Pick a date.");return}
  const weeks=Math.max(1,Number(v("rep"))||1),dur=Number(v("dur"))||60;
  const classes=[];for(let w=0;w<weeks;w++){const day=addDays2(v("date"),7*w);for(const t of times)classes.push({kind:"private",title:v("title")||"Private lesson",startsAt:new Date(`${day}T${t}`).toISOString(),durationMin:dur,priceCents:v("price")?Math.round(Number(v("price"))*100):null,coach:coachVal(form),capacity:Number(v("cap"))||1})}
  const future=classes.filter(c=>new Date(c.startsAt)>Date.now());if(!future.length){toast("Those times have already passed. Pick a later time or another day.");return}
  lsSet("jf.pvTimes",times);lsSet("jf.pvDur",dur);lsSet("jf.pvPrice",v("price"));
  try{const j=await api("POST","/coach/classes/bulk",{classes:future});hideSheet();const st=calState("coach");st.sel=v("date");st.anchor=st.sel;await coachLoad("classes",st.anchor);coachGo("schedule");toast(`Added ${j.added} private slot${j.added===1?"":"s"}${j.skipped?` (${j.skipped} already there)`:""}.`)}catch(e){toast(e.message)}}

/* ----- competitions ----- */
const CSTAT={requested:["Asked to enter","due"],entered:["On the team","ok"],declined:["Not this time",""],withdrawn:["Withdrawn",""]};
const STYLE={gi:"Gi",nogi:"No-gi",both:"Gi and no-gi"};
const compDates=c=>{const f=d=>fromYmd(d).toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"});return c.endsOn&&c.endsOn!==c.startsOn?`${f(c.startsOn)} – ${f(c.endsOn)}`:f(c.startsOn)};
const kg=w=>w&&/^\d+([.,]\d+)?$/.test(String(w).trim())?String(w).trim()+" kg":w;
const daysTo=d=>Math.round((fromYmd(d)-fromYmd(todayK()))/864e5);
const regLine=c=>{if(!c.registerBy)return "";const n=daysTo(c.registerBy);return n<0?`<span class="small muted">Registration closed</span>`:n===0?`<span class="small warn-t">Registration closes today</span>`:`<span class="small${n<=7?" warn-t":" muted"}">Registration closes in ${n} day${n===1?"":"s"}</span>`};
async function loadComps(force){if(!API.me||!API.me.gym)return;if(!force&&API.comps&&Date.now()-API.compsAt<60000)return;
  try{API.comps=(await api("GET","/competitions")).competitions;API.compsAt=Date.now();if(["classes","coach","train"].includes(S.ui.tab)&&!S.ui.sheet)render();else if(S.ui.sheet&&S.ui.sheet.k==="comp")compSheet(S.ui.sheet.id,true)}catch(e){}}
const upcomingComps=()=>(API.comps||[]).filter(c=>(c.endsOn||c.startsOn)>=todayK());
function teamChips(c,max){const t=(c.team||[]).filter(x=>x.status==="entered");if(!t.length)return "";const n=max||5;
  return `<span class="who-line">${t.slice(0,n).map(x=>`<span class="whochip${x.me?" me":""}"><i style="--bc:${BCOL[x.belt]||"#F4F4F0"}"></i>${esc(x.me?"You":x.name)}</span>`).join("")}${t.length>n?`<span class="small muted">+${t.length-n}</span>`:""}</span>`}
function compCard(c,coach){const past=(c.endsOn||c.startsOn)<todayK(),m=c.mine,st=m&&CSTAT[m.status];
  const card=`<button class="compcard${past?" past":""}" data-a="compopen" data-v="${c.id}"><span class="cc-date mono"><b>${fromYmd(c.startsOn).getDate()}</b><small>${esc(fromYmd(c.startsOn).toLocaleDateString(undefined,{month:"short"}))}</small></span>
    <span class="cc-body"><b>${esc(c.name)}</b><small>${[compDates(c),c.city,STYLE[c.style]].filter(Boolean).map(esc).join(" · ")}</small>${past?"":regLine(c)}
    ${coach?`<small><b>${c.entered}</b> on the team${c.requested?` · <b class="warn-t">${c.requested} asking</b>`:""}</small>`:st?`<span class="pill ${st[1]}">${esc(st[0])}${m.status==="entered"&&m.division?" · "+esc(m.division):""}</span>`:""}${teamChips(c,4)}</span></button>`;
  return coach?swipeWrap(card,{edit:["compedit",c.id],del:["compdelask",c.id]}).replace('class="swipe"','class="swipe cardsw"'):card}
function compsList(coach){
  if(!API.comps){loadComps(true);return `<div class="empty">Loading competitions…</div>`}
  const up=upcomingComps(),past=(API.comps||[]).filter(c=>(c.endsOn||c.startsOn)<todayK()).reverse();
  return `${up.length?`<div class="stack">${up.map(c=>compCard(c,coach)).join("")}</div>`:`<div class="empty">${coach?"No competitions yet. Paste an event link above, or add one by hand.":"No competitions coming up yet. Your coach adds the ones the gym is entering."}</div>`}
    ${past.length?`<h2 class="label">Recent</h2><div class="stack">${past.map(c=>compCard(c,coach)).join("")}</div>`:""}`}
function coachComps(){
  return `<section class="stack">
    <form id="compimpform" class="panel stack"><h2 class="label">Add a competition from its web page</h2>
      <div class="row" style="flex-wrap:nowrap"><input id="ci-url" name="url" type="url" inputmode="url" autocapitalize="none" placeholder="Paste the event link" style="flex:1" aria-label="Competition web page"><button class="btn primary" type="submit">Read</button></div>
      <p class="small muted">JitsFlow reads the name, dates, venue, entry deadline, fees and divisions. You check them before saving.</p></form>
    <button class="btn" data-a="compnew">+ Add a competition by hand</button>
    ${compsList(true)}</section>`}
function compForm(c,imp){
  c=c||{};const cur=API.me.gym.currency||"ZAR";S.ui.sheet={k:"compform",id:c.id||null};S.ui.stack=[];
  openSheet(`${sheetHead(c.id?"Edit competition":"Add a competition")}<form id="compform" class="stack-lg" novalidate>
    ${imp?`<div class="panel ${imp.dateChecked?"":"accent"}"><p class="small"><b>Read from ${imp.pages.length} page${imp.pages.length===1?"":"s"}${imp.method==="claude"?" with Claude":""}.</b> ${imp.dateChecked?"The date was found on the page.":"Couldn't confirm the date on the page: check it."} Check everything before saving.</p></div>`:""}
    <label class="f">Name<input id="cp-name" name="name" value="${esc(c.name||"")}" placeholder="e.g. Gauteng Open No-Gi"></label>
    <div class="grid2"><label class="f">Date<input id="cp-start" name="startsOn" type="date" value="${esc(c.startsOn||"")}"></label><label class="f">Last day (if longer)<input id="cp-end" name="endsOn" type="date" value="${esc(c.endsOn||"")}"></label></div>
    <div class="grid2"><label class="f">Venue<input name="venue" value="${esc(c.venue||"")}"></label><label class="f">City<input name="city" value="${esc(c.city||"")}"></label></div>
    <div class="grid2"><label class="f">Registration closes<input id="cp-reg" name="registerBy" type="date" value="${esc(c.registerBy||"")}"></label><label class="f">Gi or no-gi<select name="style"><option value="">Not sure</option>${Object.entries(STYLE).map(([k,l])=>`<option value="${k}"${c.style===k?" selected":""}>${l}</option>`).join("")}</select></label></div>
    <label class="f">Entry fee<input name="fee" value="${esc(c.fee||"")}" placeholder="e.g. ${esc(cur)} 650, ${esc(cur)} 800 after the 1st"></label>
    <label class="f">Organiser<input name="organiser" value="${esc(c.organiser||"")}"></label>
    <label class="f">Event page<input name="url" type="url" value="${esc(c.url||"")}" placeholder="https://"></label>
    <label class="f">Divisions (one per line)<textarea name="divisions" rows="4" placeholder="Adult blue belt -76kg&#10;Masters white belt">${esc((c.divisions||[]).join("\n"))}</textarea></label>
    <label class="f">Details for students<textarea name="details" rows="3" placeholder="Weigh-in, rules, what to bring">${esc(c.details||"")}</textarea></label>
    ${c.id?`<button class="btn danger" type="button" data-a="compdel" data-v="${c.id}">Delete competition</button>`:""}
  </form>`,false,{act:`<button class="btn primary grow" type="submit" form="compform">${c.id?"Save":"Add competition"}</button>`})}
async function saveComp(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";const id=S.ui.sheet&&S.ui.sheet.id;
  const body={name:v("name"),startsOn:v("startsOn"),endsOn:v("endsOn")||null,venue:v("venue"),city:v("city"),registerBy:v("registerBy")||null,style:v("style"),fee:v("fee"),organiser:v("organiser"),url:v("url"),divisions:v("divisions").split("\n").map(x=>x.trim()).filter(Boolean),details:v("details")};
  try{const j=await api(id?"PUT":"POST",id?`/coach/competitions/${id}`:"/coach/competitions",body);jfTrack("competition_saved",{imported:!!S.ui.compImp});S.ui.compImp=null;await loadComps(true);compSheet(j.competition.id);toast(id?"Saved.":"Competition added. Students can see it and ask to enter.")}catch(e){toast(e.message)}}
async function compImport(form){const url=form.querySelector("[name=url]").value.trim();if(!url){toast("Paste the competition's link first.");return}
  const btn=form.querySelector("[type=submit]");btn.disabled=true;btn.textContent="Reading…";
  try{const j=await api("POST","/coach/competitions/import",{url});S.ui.compImp=j;compForm(j.event,j)}catch(e){toast(e.message)}btn.disabled=false;btn.textContent="Read"}
function compSheet(id,keep){
  const c=(API.comps||[]).find(x=>x.id===id);if(!c)return;S.ui.sheet={k:"comp",id};S.ui.stack=[];const coach=isCoach(),m=c.mine,past=(c.endsOn||c.startsOn)<todayK();
  const req=(c.team||[]).filter(x=>x.status==="requested"),team=(c.team||[]).filter(x=>x.status==="entered"),other=(c.team||[]).filter(x=>x.status==="declined"||x.status==="withdrawn");
  const row=x=>`<div class="attrow"><span><b>${esc(x.me?"You":x.name)}</b> ${beltChip(x.belt,x.stripes)}<br><span class="small muted">${[x.division,kg(x.weight),coach&&x.note?`“${x.note}”`:"",x.result?cap1(x.result):""].filter(Boolean).map(esc).join(" · ")||"Division not set"}${coach&&x.paid?" · <b class='ok-t'>Paid</b>":""}</span></span>${coach?`<button class="btn sm" data-a="compentry" data-v="${x.id}">Edit</button>`:""}</div>`;
  const notIn=coach&&COACH.roster?students().filter(p=>p.active&&!(c.team||[]).some(x=>x.id===p.id)):[];
  openSheet(`${sheetHead("Competition")}<div class="stack-lg"><div class="stack" style="gap:6px"><h1>${esc(c.name)}</h1>
      <p class="muted">${esc(compDates(c))}${c.venue||c.city?" · "+esc([c.venue,c.city].filter(Boolean).join(", ")):""}</p>${past?"":regLine(c)}
      <p class="small">${[STYLE[c.style],c.fee&&("Entry: "+c.fee),c.organiser&&("By "+c.organiser)].filter(Boolean).map(esc).join(" · ")}</p>
      <div class="row">${c.url?`<a class="btn" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Event page</a>`:""}${coach?waBtn(WA_T.comp(c),"Share on WhatsApp",{kind:"comp"}):m&&m.status==="entered"?waBtn(`I'm competing at ${c.name} on ${compDates(c)}${m.division?` (${m.division})`:""}! Wish me luck 🤙`,"Share on WhatsApp",{kind:"comp_me"}):""}</div></div>
    ${c.details?`<p class="small">${esc(c.details)}</p>`:""}
    ${(c.divisions||[]).length?`<details class="planbox"><summary>Divisions (${c.divisions.length})</summary><ul class="small" style="margin:8px 0 0;padding-left:18px">${c.divisions.map(d=>`<li>${esc(d)}</li>`).join("")}</ul></details>`:""}
    ${!coach?`<section class="stack"><h2 class="label">You</h2>${!m||m.status==="withdrawn"?(past?`<p class="small muted">This one's over.</p>`:`<p class="small">${m?"You withdrew. Changed your mind?":"Want to compete? Ask your coach here."}</p><button class="btn primary" data-a="compreq" data-v="${c.id}">I want to compete</button>`)
      :m.status==="requested"?`<p><span class="pill due">Asked to enter</span> ${m.division?esc(m.division):""}</p><p class="small muted">Your coach will let you know. Usually it's about readiness and whether there's a division for you.</p><button class="btn ghost" data-a="compwithdraw" data-v="${c.id}">Withdraw request</button>`
      :m.status==="entered"?`<p><span class="pill ok">You're on the team</span> ${esc([m.division,kg(m.weight)].filter(Boolean).join(" · "))}</p>${m.coachNote?`<p class="small">Coach: ${esc(m.coachNote)}</p>`:""}${m.result?`<p><b>Result: ${esc(cap1(m.result))}</b></p>`:""}${past?"":`<button class="btn ghost" data-a="compwithdraw" data-v="${c.id}">Withdraw</button>`}`
      :`<p><span class="pill">Not this time</span></p>${m.coachNote?`<p class="small">Coach: ${esc(m.coachNote)}</p>`:""}`}</section>`:""}
    ${coach&&req.length?`<section class="stack"><h2 class="label">Asking to enter (${req.length})</h2><div class="list">${req.map(x=>`<div class="attrow"><span><b>${esc(x.name)}</b> ${beltChip(x.belt,x.stripes)}<br><span class="small muted">${esc([x.division,kg(x.weight),x.note&&`“${x.note}”`].filter(Boolean).join(" · ")||"No division given")}</span></span><span class="row" style="flex-wrap:nowrap;gap:6px"><button class="btn sm primary" data-a="compyes" data-v="${x.id}">Enter</button><button class="btn sm" data-a="compno" data-v="${x.id}">Not now</button></span></div>`).join("")}</div></section>`:""}
    <section class="stack"><div class="row between"><h2 class="label">The team (${coach?team.length:Math.max(team.length,c.entered||0)})</h2>${coach&&team.length&&API.status.mail?`<button class="btn sm" data-a="msgnew" data-k="comp" data-v="${team.map(x=>x.id).join(",")}">Email the team</button>`:""}</div>
      ${team.length?`<div class="list">${team.map(row).join("")}</div>`:""}${!coach&&(c.entered||0)>team.length?`<p class="small muted">Your gym doesn't show who else is entered.</p>`:team.length?"":`<p class="small muted">Nobody entered yet.</p>`}
      ${coach&&notIn.length&&!past?`<div class="row" style="flex-wrap:nowrap"><select id="comp-add" aria-label="Add a student" style="flex:1"><option value="">Add a student…</option>${notIn.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select><button class="btn" data-a="compadd" data-v="${c.id}">Add</button></div>`:""}</section>
    ${coach&&other.length?`<details class="planbox"><summary>Not entered (${other.length})</summary><div class="list">${other.map(x=>`<div class="attrow"><span>${esc(x.name)} <span class="small muted">· ${esc(CSTAT[x.status][0])}</span></span><button class="btn sm" data-a="compyes" data-v="${x.id}">Enter</button></div>`).join("")}</div></details>`:""}
  </div>`,keep,coach?{act:`<button class="btn grow" data-a="compedit" data-v="${c.id}">Edit details</button>`}:undefined)}
function compReqSheet(id){const c=(API.comps||[]).find(x=>x.id===id);if(!c)return;S.ui.sheet={k:"compreq",id};S.ui.stack=[];const m=c.mine||{};
  openSheet(`${sheetHead("Ask to compete")}<form id="compreqform" class="stack-lg" novalidate><div><h1>${esc(c.name)}</h1><p class="muted">${esc(compDates(c))}</p></div>
    <label class="f">Division<input name="division" list="cr-div" value="${esc(m.division||"")}" placeholder="e.g. Adult blue belt -76kg"><datalist id="cr-div">${(c.divisions||[]).map(d=>`<option value="${esc(d)}">`).join("")}</datalist></label>
    <label class="f">Your weight (kg)<input name="weight" inputmode="decimal" value="${esc(m.weight||"")}" placeholder="e.g. 74"><span class="small muted">Only your coaches see this.</span></label>
    <label class="f">Anything your coach should know<textarea name="note" rows="3" placeholder="First competition, injuries, travel…">${esc(m.note||"")}</textarea></label>
    <p class="small muted">Your coach gets a message and decides who goes. You'll get an email either way.</p></form>`,false,{act:`<button class="btn primary grow" type="submit" form="compreqform">Send request</button>`})}
async function sendCompReq(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";const id=S.ui.sheet.id;
  try{await api("POST",`/competitions/${id}/request`,{division:v("division"),weight:v("weight"),note:v("note")});jfTrack("competition_request",{});toast("Request sent to your coach.");await loadComps(true);compSheet(id)}catch(e){toast(e.message)}}
function compEntrySheet(cid,uid){const c=(API.comps||[]).find(x=>x.id===cid),x=c&&(c.team||[]).find(t=>t.id===uid);if(!x)return;S.ui.sheet={k:"compentry",id:cid,uid};S.ui.stack=[];const past=(c.endsOn||c.startsOn)<todayK();
  openSheet(`${sheetHead("Competitor")}<form id="compentryform" class="stack-lg" novalidate><div><h1>${esc(x.name)}</h1><p class="muted">${esc(c.name)}</p></div>
    <label class="f">Division<input name="division" list="ce-div" value="${esc(x.division||"")}"><datalist id="ce-div">${(c.divisions||[]).map(d=>`<option value="${esc(d)}">`).join("")}</datalist></label>
    <div class="grid2"><label class="f">Weight (kg)<input name="weight" inputmode="decimal" value="${esc(x.weight||"")}"></label><label class="f">Status<select name="status">${Object.entries(CSTAT).map(([k,l])=>`<option value="${k}"${x.status===k?" selected":""}>${l[0]}</option>`).join("")}</select></label></div>
    <label class="row small"><input name="paid" type="checkbox"${x.paid?" checked":""}> Entry fee paid</label>
    <label class="f">Result${past?"":" (after the event)"}<select name="result">${["","gold","silver","bronze","competed","didn't compete"].map(r=>`<option value="${r}"${x.result===r?" selected":""}>${r?cap1(r):"Not yet"}</option>`).join("")}</select></label>
    <label class="f">Note to the student<textarea name="coachNote" rows="2">${esc(x.coachNote||"")}</textarea></label>
    <button class="btn danger" type="button" data-a="compremove" data-v="${uid}">Remove from this competition</button></form>`,false,{act:`<button class="btn primary grow" type="submit" form="compentryform">Save</button>`})}
async function saveCompEntry(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";const {id,uid}=S.ui.sheet;
  try{await api("PUT",`/coach/competitions/${id}/competitors/${uid}`,{division:v("division"),weight:v("weight"),status:v("status"),paid:form.querySelector("[name=paid]").checked,result:v("result"),coachNote:v("coachNote")});await loadComps(true);compSheet(id);toast("Saved.")}catch(e){toast(e.message)}}
async function compSet(cid,uid,status){try{await api("PUT",`/coach/competitions/${cid}/competitors/${uid}`,{status});await loadComps(true);compSheet(cid,true);toast(status==="entered"?"Entered. They'll get an email.":"Done. They'll get an email.")}catch(e){toast(e.message)}}
function compTodayCard(){if(!API.me||!API.me.gym)return "";if(!API.comps){loadComps();return ""}
  const mine=upcomingComps().filter(c=>c.mine&&c.mine.status==="entered").filter(c=>daysTo(c.startsOn)<=45);
  return mine.map(c=>{const n=daysTo(c.startsOn);return `<section class="panel accent"><h2 class="label">Competing</h2><p><b>${esc(c.name)}</b> ${n<=0?"is today. Good luck!":`in ${n} day${n===1?"":"s"}`}</p><p class="small muted">${esc([compDates(c),c.city,c.mine.division].filter(Boolean).join(" · "))}</p><button class="btn" data-a="compopen" data-v="${c.id}">Details and team</button></section>`}).join("")}

/* ----- WhatsApp: opens WhatsApp with the message already written. With a number it opens that person's chat;
   without one, WhatsApp asks which chat or group to send it to. ----- */
const WA_CC={"Africa/Johannesburg":"27","Africa/Windhoek":"264","Africa/Gaborone":"267","Africa/Harare":"263","Africa/Maputo":"258","Africa/Nairobi":"254","Africa/Lagos":"234","Europe/London":"44","Europe/Dublin":"353","Europe/Lisbon":"351","Europe/Amsterdam":"31","Australia/Sydney":"61","Australia/Melbourne":"61","Australia/Perth":"61","Pacific/Auckland":"64","America/New_York":"1","America/Chicago":"1","America/Denver":"1","America/Los_Angeles":"1","America/Sao_Paulo":"55","Asia/Dubai":"971"};
function waNum(ph){const raw=String(ph||"").trim();let d=raw.replace(/\D/g,"");if(!d)return "";if(raw.startsWith("+"))return d;if(d.startsWith("00"))return d.slice(2);
  if(d.startsWith("0")){const tz=(API.me&&API.me.gym&&API.me.gym.timezone)||"Africa/Johannesburg";return (WA_CC[tz]||"27")+d.slice(1)}return d}
const waURL=(text,phone)=>`https://wa.me/${phone?waNum(phone):""}?text=${encodeURIComponent(text)}`;
const WA_ICON=`<svg class="waico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1.2-3.6A8 8 0 1 1 8.4 18.6z"/><path d="M9 9.2c.3 2.6 2.2 4.6 4.9 5.4l1.2-1.2 1.9.8-.5 1.8c-3.9.4-8-3.4-8.1-7.6l1.8-.4.7 1.9z"/></svg>`;
function waBtn(text,label,o){o=o||{};return `<a class="btn wa${o.cls?" "+o.cls:""}" href="${esc(waURL(text,o.phone))}" target="_blank" rel="noopener noreferrer" data-wa="${esc(o.kind||"share")}">${WA_ICON}<span>${esc(label||"WhatsApp")}</span></a>`}
const first=n=>String(n||"").trim().split(/\s+/)[0]||"";
// A private-lesson request for the student to finish: the coach's name if every slot is with the same coach, then blanks for day and time.
function privAskText(slots){const cs=[...new Set((slots||[]).map(c=>(c.coach||"").trim()).filter(Boolean))];const hi=cs.length===1?first(cs[0]):"coach";
  return `Hi ${hi}, it's ${first(API.me.name)} from ${gymName()}. Could I book a private lesson?\n\nDay: \nTime: \n\nThanks!`}
const appLink=h=>location.origin+"/app/"+(h||"");
const gymName=()=>(API.me&&API.me.gym&&API.me.gym.name)||"the gym";
function classLine(c){const left=c.capacity?Math.max(0,c.capacity-c.going):null;return `${fmtTime(c.startsAt)} ${c.title}${c.level&&!c.title.includes(c.level)?` (${c.level})`:""}${left===null?"":left===0?" (full, waitlist open)":` (${left} spot${left===1?"":"s"} left)`}`}
function classesText(from,days,heading){const list=(isCoach()?COACH.classes:API.classes)||[];const out=[];
  for(let i=0;i<days;i++){const k=addDays2(from,i),cs=list.filter(c=>c.kind!=="private"&&dayKey(c.startsAt)===k&&clsEnd(c)>Date.now()).sort((a,b)=>new Date(a.startsAt)-new Date(b.startsAt));
    if(cs.length)out.push(`*${fromYmd(k).toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"short"})}*\n${cs.map(c=>"• "+classLine(c)).join("\n")}`)}
  return out.length?`${heading}\n\n${out.join("\n\n")}\n\nBook your spot in JitsFlow: ${appLink("#classes")}`:""}
const WA_T={
  invite:()=>`Join ${gymName()} on JitsFlow. You can book classes, see who's training, and study every technique between sessions.\n\nTap to join (our gym code is filled in for you):\n${joinURL(API.me.gym.studentCode)}`,
  week:()=>classesText(todayK(),7,`*${gymName()}: classes this week*`)||`No classes on the calendar for the next 7 days yet.`,
  tomorrow:()=>classesText(addDays2(todayK(),1),1,`*Tomorrow at ${gymName()}*`)||`No classes on the calendar tomorrow.`,
  fees:()=>`Hi everyone, a reminder that ${new Date().toLocaleDateString(undefined,{month:"long"})} fees are due. Please use your name as the payment reference and send your proof of payment to the gym. Thank you!`,
  coach:()=>`You're invited to coach at ${gymName()} on JitsFlow. This link gives coach access (the roster and payments), so please keep it to yourself:\n${joinURL(API.me.gym.coachCode)}`,
  comp:(c)=>{if(!c)return "";const team=(c.team||[]).filter(x=>x.status==="entered");
    return `*${c.name}*\n${compDates(c)}${c.city?" · "+c.city:""}${c.registerBy?`\nRegistration closes ${fromYmd(c.registerBy).toLocaleDateString(undefined,{day:"numeric",month:"long"})}`:""}${c.fee?`\nEntry: ${c.fee}`:""}${team.length?`\n\nOur team (${team.length}): ${team.map(x=>first(x.name)).join(", ")}`:""}\n\nWant to compete? Ask in JitsFlow: ${appLink("#classes")}`},
};
// Inviting members and coaches have their own places (Invite members, Gym › Coaches); these are the gym's other messages.
const WA_KINDS=[["week","This week's classes"],["tomorrow","Tomorrow's classes"],["fees","Fees reminder"],["comp","A competition"]];
function waPanel(){const st=S.ui.wa=S.ui.wa&&WA_KINDS.some(k=>k[0]===S.ui.wa.kind)?S.ui.wa:{kind:"week"};const comps=upcomingComps();if(st.kind==="comp"&&!st.comp&&comps[0])st.comp=comps[0].id;
  if(st.kind==="week"||st.kind==="tomorrow"){if(!COACH.classes)coachLoad("classes")}
  const text=st.kind==="comp"?WA_T.comp(comps.find(c=>c.id===st.comp)):WA_T[st.kind]();
  return `<section class="panel stack" id="wa-panel"><p class="small">Pick a message, change it if you like, then choose the chat or group in WhatsApp.</p>
    <div class="chips" role="group" aria-label="Message">${WA_KINDS.map(([k,l])=>`<button class="chip" data-a="wakind" data-v="${k}" aria-pressed="${st.kind===k}">${l}</button>`).join("")}</div>
    ${st.kind==="comp"?(comps.length?`<select id="wa-comp" aria-label="Competition">${comps.map(c=>`<option value="${c.id}"${c.id===st.comp?" selected":""}>${esc(c.name)}</option>`).join("")}</select>`:`<p class="small muted">Add a competition in Comps first.</p>`):""}
    <textarea id="wa-text" rows="8" aria-label="Message">${esc(text)}</textarea>
    <div class="row"><a id="wa-go" class="btn wa primary-wa" href="${esc(waURL(text))}" target="_blank" rel="noopener noreferrer" data-wa="${st.kind}">${WA_ICON}<span>Open WhatsApp</span></a><button class="btn" data-a="copytext" data-v="wa-text">Copy text</button></div></section>`}
function studentWaSection(){if(inClaude()||!API.me||!API.me.gym||isCoach())return "";const g=API.me.gym,next=(API.classes||[]).find(c=>c.myGoing&&clsEnd(c)>Date.now());
  const inv=g.inviteCode?`Come train with me at ${g.name}! I use JitsFlow to book classes and study techniques between sessions. Join here (the gym code is filled in):\n${joinURL(g.inviteCode)}`:`I'm using JitsFlow to study no-gi between classes: every position, attack chain and escape, with videos. ${location.origin}`;
  return `<section class="stack"><h2 class="label">Share on WhatsApp</h2><div class="quick">${waBtn(inv,g.inviteCode?"Invite a friend to the gym":"Tell a friend about JitsFlow",{kind:"invite_friend"})}${next?waBtn(`I'm going to ${next.title} at ${g.name}, ${fmtWhen(next.startsAt)}. Coming? Book here: ${appLink("#classes")}`,"Ask someone to join my next class",{kind:"class"}):""}</div></section>`}

/* ----- training log that fills itself in from the classes you attended ----- */
const bySess=(a,b)=>(a.date===b.date?String(b.time||"").localeCompare(String(a.time||"")):a.date<b.date?1:-1);
async function autoLog(force){
  if(S.mode!=="api"||!API.me||!API.me.gym||isCoach())return;
  if(!force&&API.autoLogAt&&Date.now()-API.autoLogAt<5*60e3)return;API.autoLogAt=Date.now();
  let cs;try{cs=(await api("GET","/me/attended?days=45")).classes}catch(e){return}
  const have=new Set(S.sessions.map(s=>s.classId).filter(Boolean)),skip=new Set(P().logSkip||[]);
  const add=cs.filter(c=>!have.has(c.id)&&!skip.has(c.id)).slice(0,40);if(!add.length)return;
  let n=0,fresh=0;
  for(const c of add){const taught=(c.ids||[]).filter(id=>TM[id]);
    const s={id:"k"+c.id,classId:c.id,auto:true,date:dayKey(c.startsAt),time:c.startsAt,type:c.kind==="private"?"Private":"Class",title:c.title,coach:c.coach,focus:c.focus,mins:c.durationMin,rolls:0,taught,hits:[],tapped:[],stuck:[],worked:"",fix:""};
    // anything taught that's new to you goes into your reviews
    taught.forEach(id=>{if(lv(id)<1){P().mastery[id]=1;ensureCard(id);fresh++}});
    if(await addSession(s))n++}
  if(fresh)saveProgress();
  if(n){if(["train","map"].includes(S.ui.tab)&&!S.ui.sheet)render();toast(`Logged ${n} class${n>1?"es":""} from your bookings${fresh?`; ${fresh} new move${fresh>1?"s":""} added to your reviews`:""}.`)}
}
/* What to do next, worked out from your last few weeks of training. */
function nextSteps(){const out=[],seen=new Set();
  const st=stuckCounts(21)[0];
  if(st){const p=st[0],t=fromPos(p).filter(t=>["escape","defense","sweep","guard"].includes(t.c)).sort((a,b)=>lv(a.id)-lv(b.id))[0];if(t){seen.add(t.id);out.push({why:`You got stuck in ${POS[p].l.toLowerCase()}${st[1]>1?` ${st[1]} times`:""} lately`,t})}}
  const tc={};recent(21).forEach(s=>(s.tapped||[]).forEach(id=>{if(TM[id])tc[id]=(tc[id]||0)+1}));
  const top=Object.entries(tc).sort((a,b)=>b[1]-a[1])[0];if(top){const d=defFor(top[0]);if(d&&!seen.has(d.id)){seen.add(d.id);out.push({why:`${TM[top[0]].n} got you${top[1]>1?` ${top[1]} times`:""}`,t:d})}}
  const taught=[...new Set(S.sessions.slice().sort(bySess).slice(0,6).flatMap(s=>s.taught||[]))].filter(id=>TM[id]&&lv(id)<3&&!seen.has(id));
  if(taught.length)out.push({why:"Taught in your recent classes",ids:taught.slice(0,8)});
  return out.slice(0,3)}
function nextStepsCard(){const n=nextSteps();if(!n.length)return "";
  return `<section class="panel stack nextsteps"><h2 class="label">What to work on next</h2>${n.map(x=>`<div class="nstep"><span class="small muted">${esc(x.why)}</span>${x.t?`<button class="btn" data-a="open" data-v="${x.t.id}">Study: ${esc(x.t.n)}</button>`:`<button class="btn" data-a="reviewids" data-v="${x.ids.join(",")}">Review ${x.ids.length} move${x.ids.length>1?"s":""}: ${esc(x.ids.slice(0,2).map(i=>TM[i].n).join(", "))}${x.ids.length>2?"…":""}</button>`}</div>`).join("")}</section>`}
function sessCard(s){
  const tags=[...(s.hits||[]).filter(i=>TM[i]).map(i=>`<span class="ltag ok">✓ ${esc(TM[i].n)}</span>`),...(s.tapped||[]).filter(i=>TM[i]).map(i=>`<span class="ltag bad">Tapped: ${esc(TM[i].n)}</span>`),...(s.stuck||[]).filter(p=>POS[p]).map(p=>`<span class="ltag warn">Stuck: ${esc(POS[p].l)}</span>`)];
  const note=[s.worked,s.fix].filter(Boolean).join(" · ");
  return swipeWrap(`<div class="sess lcard"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><div style="min-width:0"><b>${esc(s.title||s.type||"Training")}</b><div class="small muted">${esc(fmtDate(s.date))}${s.time?` · ${esc(fmtTime(s.time))}`:""}${s.coach?` · ${esc(s.coach)}`:""}${Number(s.mins)?` · ${Number(s.mins)} min`:""}${Number(s.rolls)?` · ${Number(s.rolls)} rolls`:""}</div></div><span class="pill">${s.auto?"Booked":esc(s.type||"Class")}</span></div>
    ${(s.taught||[]).filter(i=>TM[i]).length?`<div class="small"><span class="muted">Taught:</span> ${s.taught.filter(i=>TM[i]).map(i=>`<button class="linkbtn" data-a="open" data-v="${i}">${esc(TM[i].n)}</button>`).join(", ")}</div>`:s.focus?`<div class="small"><span class="muted">Focus:</span> ${esc(s.focus)}</div>`:""}
    ${tags.length?`<div class="ltags">${tags.join("")}</div>`:""}${note?`<div class="small">${esc(note)}</div>`:""}
    <div class="qtags"><button class="chip" data-a="tag" data-k="hits" data-v="${s.id}" aria-label="What worked">✓ Worked</button><button class="chip" data-a="tag" data-k="tapped" data-v="${s.id}" aria-label="What got you">Tapped</button><button class="chip" data-a="tag" data-k="stuck" data-v="${s.id}" aria-label="Where you got stuck">Stuck</button><button class="chip" data-a="tag" data-k="note" data-v="${s.id}">${note?"Note ✎":"+ Note"}</button></div>
    <div class="row" style="justify-content:flex-end;gap:14px"><button class="linkbtn small" data-a="editlog" data-v="${s.id}">Edit</button><button class="linkbtn small" style="color:var(--ink-2)" data-a="del" data-v="${s.id}">Delete</button></div></div>`,{edit:["editlog",s.id],del:["del",s.id]})}
/* Train (and a nudge on the Map): the last class you went to, waiting for a quick tap or two. */
function lastClassOpen(){const s=S.sessions.filter(x=>x.auto).sort(bySess)[0];if(!s)return null;
  return Date.now()-new Date(s.time||s.date).getTime()>3*864e5||(s.hits||[]).length||(s.tapped||[]).length||(s.stuck||[]).length||s.worked?null:s}
function lastClassCard(){const s=lastClassOpen();if(!s)return "";
  return `<section class="panel stack" id="lastclass"><div><h2 class="label">How did it go?</h2><b>${esc(s.title||"Class")}</b> <span class="small muted">${esc(fmtDate(s.date))}${s.time?` · ${esc(fmtTime(s.time))}`:""}</span></div>
    ${(s.taught||[]).filter(i=>TM[i]).length?`<p class="small"><span class="muted">Taught:</span> ${s.taught.filter(i=>TM[i]).map(i=>esc(TM[i].n)).join(", ")}. Already in your reviews.</p>`:""}
    <div class="qtags"><button class="chip" data-a="tag" data-k="hits" data-v="${s.id}" aria-label="What worked">✓ Worked</button><button class="chip" data-a="tag" data-k="tapped" data-v="${s.id}" aria-label="What got you">Tapped</button><button class="chip" data-a="tag" data-k="stuck" data-v="${s.id}" aria-label="Where you got stuck">Stuck</button><button class="chip" data-a="tag" data-k="note" data-v="${s.id}">+ Note</button></div></section>`}
/* One sheet per tag type; every tap saves straight away. */
function tagChoices(s,k,q){const sel=new Set(s[k]||[]);q=(q||"").trim().toLowerCase();
  const first=k==="hits"?(s.taught||[]).filter(i=>TM[i]):[...new Set(recent(90).flatMap(x=>x.tapped||[]))].filter(i=>TM[i]);
  const hit=q?searchTechIds(q):null;
  const pool=(k==="tapped"?TECH.filter(t=>t.t==="sub"):TECH).filter(t=>!hit||hit.has(t.id)).map(t=>t.id);
  const chip=i=>`<button class="tchip wide" data-a="tagset" data-k="${k}" data-v="${i}" aria-pressed="${sel.has(i)}">${esc(TM[i].n)}</button>`;
  const rest=pool.filter(i=>q||!first.includes(i));
  return `${first.length&&!q?`<h2 class="label">${k==="hits"?"Taught in this class":"Got you before"}</h2><div class="tlist">${first.map(chip).join("")}</div><h2 class="label">${k==="hits"?"Anything else":"Other submissions"}</h2>`:""}<div class="tlist">${rest.slice(0,q?80:30).map(chip).join("")}</div>${!q&&rest.length>30?`<p class="small muted">Search to find more.</p>`:""}${q&&!rest.length?`<p class="small muted">Nothing matches “${esc(q)}”.</p>`:""}`}
function tagSheet(id,k){const s=S.sessions.find(x=>x.id===id);if(!s)return;S.ui.sheet={k:"tag",id,kind:k};S.ui.stack=[];
  const head={hits:"What worked?",tapped:"What got you?",stuck:"Where did you get stuck?",note:"Notes"}[k];
  const body=k==="stuck"?`<p class="small muted">Tap every position you got stuck in. JitsFlow points you to its escapes.</p><div class="tgrid2">${ORDER.map(p=>`<button class="tchip" data-a="tagset" data-k="stuck" data-v="${p}" aria-pressed="${(s.stuck||[]).includes(p)}">${esc(POS[p].l)}</button>`).join("")}</div>`
    :k==="note"?`<div class="row" style="justify-content:flex-end">${micBtn("tag-note")}</div><textarea id="tag-note" rows="6" placeholder="What clicked, what to ask your coach, how you felt…">${esc([s.worked,s.fix].filter(Boolean).join("\n"))}</textarea><p class="small muted" id="tag-st" aria-live="polite">${pendingLogs().has(s.id)?SAVED_LATER:"Saved as you type."}</p>`
    :`<p class="small muted">${k==="hits"?"Tap anything you landed or that worked in rolls. It moves up your progress.":"Tap what you got caught with. JitsFlow lines up the defense."}</p><input id="tag-q" type="search" placeholder="${k==="tapped"?"Find a submission":"Find a move"}" autocomplete="off"><div id="tag-list" class="stack">${tagChoices(s,k,"")}</div>`;
  openSheet(`${sheetHead(esc(s.title||s.type||"Session"))}<div class="stack-lg"><h1>${head}</h1>${body}</div>`,false,{back:"Done"})}
let tagNoteT=null;
function tagSet(el){const sh=S.ui.sheet;if(!sh||sh.k!=="tag")return;const s=S.sessions.find(x=>x.id===sh.id);if(!s)return;const k=el.dataset.k,v=el.dataset.v;
  const arr=s[k]=(s[k]||[]).slice(),on=!arr.includes(v);if(on)arr.push(v);else arr.splice(arr.indexOf(v),1);
  document.querySelectorAll(`#sheet [data-a="tagset"][data-v="${v}"]`).forEach(b=>b.setAttribute("aria-pressed",String(on)));
  // the app learns from it: what worked moves up to "live", what got you puts its defense in your reviews
  if(on&&k==="hits"&&lv(v)<4){P().mastery[v]=4;ensureCard(v);saveProgress()}
  if(on&&k==="tapped"){const d=defFor(v);if(d){if(lv(d.id)<1)P().mastery[d.id]=1;ensureCard(d.id);P().srs[d.id].due=today();saveProgress()}}
  addSession(s).then(tagSaved)}
function tagNote(v){const sh=S.ui.sheet;if(!sh||sh.k!=="tag")return;const s=S.sessions.find(x=>x.id===sh.id);if(!s)return;s.worked=String(v).slice(0,2000);s.fix="";clearTimeout(tagNoteT);tagNoteT=setTimeout(()=>addSession(s).then(tagSaved),600)}
// Says what really happened: saved, or saved on the phone until there's signal.
function tagSaved(r){const el=document.getElementById("tag-st");if(el)el.textContent=r==="later"?SAVED_LATER:r?"Saved as you type.":"Not saved. Try again.";
  if(r==="later"&&!el&&Date.now()-(API.laterAt||0)>60e3){API.laterAt=Date.now();toast(SAVED_LATER)}}

/* ============ DICTATION: talk instead of type (any text box with a mic button) ============ */
const SRec=window.SpeechRecognition||window.webkitSpeechRecognition;let REC=null;
function dictate(targetId,btn){const el=document.getElementById(targetId);if(!el)return;
  if(!SRec){el.focus();toast("Tap the mic on your keyboard to dictate.");return}
  if(REC){try{REC.stop()}catch(e){}return}
  let r;try{r=new SRec()}catch(e){el.focus();toast("Tap the mic on your keyboard to dictate.");return}
  REC=r;r.lang=navigator.language||"en-ZA";r.interimResults=true;r.continuous=false;
  const base=el.value&&!/\s$/.test(el.value)?el.value+" ":el.value||"";
  r.onresult=e=>{let t="";for(const res of e.results)t+=res[0].transcript;el.value=base+t;el.dispatchEvent(new Event("input",{bubbles:true}))};
  const off=()=>{REC=null;if(btn)btn.classList.remove("on")};
  r.onend=()=>{off();if(el.id==="ast-in"&&el.value.trim()&&S.ui.sheet&&S.ui.sheet.k==="ast")astSend(el.value)};
  r.onerror=e=>{off();if(e.error==="not-allowed"||e.error==="service-not-allowed")toast("Allow the microphone to dictate, or use the mic on your keyboard.")};
  if(btn)btn.classList.add("on");try{r.start()}catch(e){off()}}
const micBtn=id=>`<button type="button" class="btn mic" data-a="dictate" data-v="${id}" aria-label="Dictate" title="Dictate"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>`;

/* ============ COACH ASSISTANT: "update my bank details", "add Thabo, blue belt…" ============ */
const AST={msgs:[],busy:false};
const AST_EXAMPLES=["Update my bank details","Add a student","Thabo paid R650 cash","Add a class every Monday at 18:00 for 8 weeks","Note for Ana: great guard retention today","Move Sipho to blue belt"];
// A change to money or contact details the assistant proposed: nothing is saved until the coach taps Confirm on its card.
const astCard=p=>`<div class="insight stack astcard" style="gap:6px"><b>${esc(p.summary)}</b>${(p.lines||[]).length?`<span class="small" style="white-space:pre-line">${p.lines.map(esc).join("\n")}</span>`:""}
  ${p.done?`<span class="ltag ok">✓ Saved</span>`:p.dropped?`<span class="small muted">Not changed</span>`:`<div class="row" style="gap:8px"><button class="btn sm primary" data-a="astok" data-v="${esc(p.id)}">Confirm</button><button class="btn sm" data-a="astno" data-v="${esc(p.id)}">Cancel</button></div>`}</div>`;
function astBubble(m){return `<div class="bub ${m.role==="user"?"me":"ai"}"><div>${esc(m.text)}</div>${(m.proposals||[]).map(astCard).join("")}${(m.actions||[]).map(a=>`<span class="ltag ok">✓ ${esc(a.summary)}</span>`).join("")}</div>`}
const astProp=id=>{for(const m of AST.msgs)for(const p of m.proposals||[])if(p.id===id)return p;return null};
async function astConfirm(id,yes){const p=astProp(id);if(!p||p.done||p.dropped||p.busy)return;
  if(!yes){p.dropped=true;assistantSheet();return}
  p.busy=true;try{const j=await api("POST","/coach/assistant/confirm",{id});p.done=true;await astRefresh(j.refresh||[]);toast(`Saved: ${p.summary}.`)}
  catch(e){toast(e.message);if(/expired|already/.test(e.message))p.dropped=true}
  p.busy=false;if(S.ui.sheet&&S.ui.sheet.k==="ast")assistantSheet()}
function assistantSheet(){S.ui.sheet={k:"ast"};S.ui.stack=[];
  const intro=AST.msgs.length?"":`<div class="stack"><p>Tell me what to change, in your own words. Type it, or tap the mic and say it. I'll ask if I need anything else.</p><div class="chips">${AST_EXAMPLES.map(x=>`<button class="chip" data-a="astsay" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</div></div>`;
  openSheet(`${sheetHead("Assistant")}<div class="stack-lg"><h1>Ask JitsFlow</h1>${intro}<div class="astlog" id="astlog">${AST.msgs.map(astBubble).join("")}${AST.busy?`<div class="bub ai"><span class="dots" aria-label="Thinking"><i></i><i></i><i></i></span></div>`:""}</div></div>`,true,
    {top:`<form id="astform" class="astbar" novalidate>${micBtn("ast-in")}<input id="ast-in" placeholder="e.g. Add Thabo, blue belt, 082 123 4567" autocomplete="off" enterkeyhint="send" aria-label="Message"><button class="btn primary" type="submit"${AST.busy?" disabled":""}>Send</button></form>`});
  setTimeout(()=>{const l=document.getElementById("astlog");if(l&&l.lastElementChild)l.lastElementChild.scrollIntoView({block:"end"})},30)}
async function astSend(text){text=String(text||"").trim();if(!text||AST.busy)return;
  AST.msgs.push({role:"user",text});AST.busy=true;assistantSheet();
  try{const j=await api("POST","/coach/assistant",{messages:AST.msgs.slice(-12).map(m=>({role:m.role,text:m.text}))});
    AST.msgs.push({role:"assistant",text:j.reply,actions:j.actions||[],proposals:j.proposals||[]});if(API.me.gym.setup)API.me.gym.setup.assistantUsed=true;await astRefresh(j.refresh||[]);jfTrack("assistant",{actions:(j.actions||[]).length})}
  catch(e){AST.msgs.push({role:"assistant",text:e.message})}
  AST.busy=false;if(S.ui.sheet&&S.ui.sheet.k==="ast")assistantSheet()}
async function astRefresh(kinds){if(!kinds.length)return;
  if(kinds.includes("pay"))COACH.payInfo=undefined;COACH.money=null;
  if(kinds.some(k=>["roster","payments","classes"].includes(k)))await coachLoad();
  if(kinds.includes("me")){try{API.me=(await api("GET","/me")).me;applyBrand()}catch(e){}}}

/* ============ WEBSITE IMPORT IN THE BACKGROUND ============ */
const impHost=u=>String(u||"").replace(/^[a-z]+:\/\//i,"").replace(/^www\./i,"").split(/[/?#\s]/)[0]||"your website";
async function impStart(url){url=String(url||"").trim();if(!url){toast("Type your gym's website first, like yourgym.co.za");return}
  try{const j=await api("POST","/coach/import/start",{url});COACH.imp=j.job;impPoll();if(S.ui.tab==="coach")render();toast("Reading your website in the background. Keep going: we'll show you what we found.");jfTrack("gym_import_start",{})}
  catch(e){toast(e.message)}}
function impPoll(){clearTimeout(COACH.impT);COACH.impT=setTimeout(async()=>{let j;try{j=(await api("GET","/coach/import/job")).job}catch(e){impPoll();return}
  const was=COACH.imp&&COACH.imp.status;COACH.imp=j;
  if(j&&j.status==="running"){impPoll();return}
  if(was==="running"&&j){toast(j.status==="done"?"Your website is read. Tap Review to add what we found.":j.error);jfTrack("gym_import",{ok:j.status==="done"})}
  coachRedraw()},4000)}
async function impLoad(){if(COACH.imp!==undefined)return;COACH.imp=null;try{COACH.imp=(await api("GET","/coach/import/job")).job;if(COACH.imp&&COACH.imp.status==="running")impPoll();if(COACH.imp)coachRedraw()}catch(e){}}
function impBanner(){const j=COACH.imp;if(!j)return "";const host=esc(impHost(j.url));
  if(j.status==="running")return `<div class="impban run"><span class="spin" aria-hidden="true"></span><span><b>Reading ${host}…</b><br><span class="small">Usually under a minute. Keep using the app.</span></span></div>`;
  if(j.status==="error")return `<div class="impban err"><span><b>Couldn't read ${host}</b><br><span class="small">${esc(j.error||"")}</span></span><span class="row"><button class="btn sm" data-a="impretry">Try again</button><button class="linkbtn small" data-a="impdismiss">Hide</button></span></div>`;
  const r=j.result||{},p=r.profile||{},n=(a,w)=>a&&a.length?`${a.length} ${w}${a.length>1?(/(s|ch)$/.test(w)?"es":"s"):""}`:"";
  const found=[n(p.timetable,"class"),n(p.coaches,"coach"),n(p.rates,"price"),(r.logos||[]).length?"your logo":""].filter(Boolean);
  return `<div class="impban ok"><span><b>We read ${host}</b><br><span class="small">${found.length?`Found ${found.join(", ")}.`:"Found your details."} Nothing's added until you check it.</span></span><span class="row"><button class="btn sm primary" data-a="impreview">Review and add</button><button class="linkbtn small" data-a="impdismiss">Hide</button></span></div>`}
// The import's timetable is checked against the one already saved: a class time already there keeps its place on the calendar,
// a class the website now has at another time that day is the same class moved (its classes move with it), and weekly classes
// added in the app (not on the website) stay in the list, marked, so saving never drops them by surprise.
function impTimetable(tt){const lo=x=>String(x||"").toLowerCase(),k=r=>`${r.day}|${r.start}|${lo(r.title)}`,have=(gymProfile().timetable||[]).filter(r=>r.id),out=(tt||[]).map(r=>({...r}));
  const mins=t=>{const [h,m]=String(t).split(":").map(Number);return h*60+m},link=(m,h)=>Object.assign(m,{id:h.id},h.cap?{cap:h.cap}:{},h.from?{from:h.from}:{},h.off?{off:true}:{});
  const left=have.filter(h=>{const m=out.find(r=>!r.id&&k(r)===k(h));if(m)link(m,h);return !m});
  left.slice().forEach(h=>{if(out.some(r=>r.id&&r.day===h.day&&lo(r.title)===lo(h.title)))return;
    const m=out.filter(r=>!r.id&&r.day===h.day&&lo(r.title)===lo(h.title)).sort((a,b)=>Math.abs(mins(a.start)-mins(h.start))-Math.abs(mins(b.start)-mins(h.start)))[0];
    if(m){link(m,h);m._was=h.start;left.splice(left.indexOf(h),1)}});
  left.forEach(h=>out.push({...h,_kept:true}));
  return out.sort((a,b)=>TTD.indexOf(a.day)-TTD.indexOf(b.day)||String(a.start).localeCompare(String(b.start)))}
async function impReview(){const j=COACH.imp;if(!j||j.status!=="done")return;const r=j.result||{};await loadGym(true);
  S.ui.gimp={base:clone(gymProfile().timetable||[]),profile:{...r.profile,timetable:impTimetable((r.profile||{}).timetable)},logos:r.logos||[],logoPick:r.logos&&r.logos.length?"0":(API.me.gym.logo?"keep":"none"),method:r.method,pages:r.pages||[],dropped:r.dropped||null,imported:true,fromJob:true};drawGymEdit()}

/* ============ GETTING STARTED (new coaches) ============ */
function welcomeSheet(){S.ui.sheet={k:"welcome"};S.ui.stack=[];
  openSheet(`${sheetHead("Welcome")}<div class="stack-lg"><h1>Welcome to JitsFlow</h1><p class="lead">${esc(API.me.gym.name)} is set up. Three things to know:</p>
    <ol class="steps qrsteps"><li><span><b>Today</b> is your gym's day: classes, who's booked, and what needs you.</span></li>
    <li><span><b>Members</b>: add students one by one, from your contacts, or paste a list. They don't need the app.</span></li>
    <li><span><b>Getting started</b> on Today walks you through the rest.</span></li></ol>
    ${COACH.imp&&COACH.imp.status==="running"?`<p class="small muted">We're reading ${esc(impHost(COACH.imp.url))} in the background. It shows up on Today when it's ready.</p>`:""}</div>`,false,{back:"Let's go"});
  api("PATCH","/coach/gym",{setup:{welcomed:true}}).then(j=>{API.me=j.me}).catch(()=>{})}
// Today's "Getting started": the Gym checklist's rows still to do (the same list, so the two always agree), and Invite members until
// someone has joined. Shown to the head coach until it's all done or hidden.
function setupCard(){const st=API.me.gym.setup||{};if(st.dismissed||!COACH.roster||!isHead())return "";
  const rows=gymChecklist();if(rows.some(r=>r.line==="…"))return "";
  const done=rows.filter(r=>r.st==="ok").length,left=rows.filter(r=>r.st!=="ok"),none=!students().length;if(!left.length&&!none)return "";
  return `<section class="panel stack setupcard"><div class="row between"><h2 class="label">Getting started · ${done} of ${rows.length}</h2><button class="linkbtn small" data-a="setuphide">Hide</button></div>
    <div class="progress"><i style="width:${Math.round(100*done/rows.length)}%"></i></div>
    ${left.length?`<div class="list navrows checklist">${left.map(r=>ckRow(r).replace('data-a="gymsec"','data-a="setupgo"')).join("")}</div>`:""}${none?`<button class="btn primary" data-a="invite">Invite members</button>`:""}</section>`}

/* ============ ADD STUDENTS: A WHATSAPP GROUP SCREENSHOT, CONTACTS OR A LIST ============ */
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
// In the App Store app, the phone's own contacts (Capacitor); in Android browsers, the browser's contact picker.
const NATIVE=()=>!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform());
const nativeContacts=()=>NATIVE()&&Capacitor.Plugins&&Capacitor.Plugins.Contacts;
const canPickContacts=()=>!!(nativeContacts()||(navigator.contacts&&navigator.contacts.select&&window.ContactsManager));
// "Lerato's mom", "Thabo (Lwazi's dad)", "Mama Sipho": the student is the kid, the parent is who we message.
const PARENT_W="mom|mum|mommy|mummy|mother|mama|dad|daddy|father|papa|parent|ouma|oupa|granny|gran";
function kidFromName(n){const t=String(n||"").replace(/^[~\s]+/,"").replace(/\s+/g," ").trim();let m;
  if((m=t.match(new RegExp(`^(.+?)\\s*\\(\\s*(.+?)['’]s\\s+(?:${PARENT_W})\\s*\\)$`,"i"))))return {name:m[2].trim(),parentName:m[1].trim()};
  if((m=t.match(new RegExp(`^(.+?)['’]s\\s+(?:${PARENT_W})\\b\\s*(.*)$`,"i"))))return {name:m[1].trim(),parentName:m[2].trim()||"Parent"};
  if((m=t.match(new RegExp(`^(?:${PARENT_W})(?:\\s+of)?\\s*[-:]?\\s+(.+)$`,"i"))))return {name:m[1].trim(),parentName:"Parent"};
  return null}
const intake=ppl=>ppl.map(p=>{if(p.parentName)return p;const k=kidFromName(p.name);return k?{...p,...k}:{...p,parentName:""}});
const hiName=s=>!s?"":s.parentName?(s.parentName==="Parent"?"there":first(s.parentName)):first(s.name);
function parseVcf(txt){const un=String(txt).replace(/\r?\n[ \t]/g,"");const out=[];
  for(const card of un.split(/BEGIN:VCARD/i).slice(1)){const L=card.split(/\r?\n/);const get=re=>{for(const l of L){const m=l.match(re);if(m)return m[1].trim()}return ""};
    let name=get(/^(?:item\d+\.)?FN[^:]*:(.+)$/i);if(!name){const n=get(/^(?:item\d+\.)?N[^:]*:(.+)$/i);if(n){const [ln,fn]=n.split(";");name=[fn,ln].filter(Boolean).join(" ")}}
    const tel=get(/^(?:item\d+\.)?TEL[^:]*:(.+)$/i),email=get(/^(?:item\d+\.)?EMAIL[^:]*:(.+)$/i);
    if(name)out.push({name:name.replace(/\\,/g,",").replace(/\\/g,""),phone:tel,email})}
  return out}
// One person per line. A number or email is nice to have, not required: a name on its own is fine.
// How coaches write a kid and their parent on one line: "Ayanda (mom Thandi)", "Ayanda, parent: Thandi", "Ayanda – Thandi", "Thandi - Ayanda's mom".
function kidLine(l){const t=l.replace(/[,;|\t]+/g," ").replace(/\s+/g," ").trim().replace(/[\s:–—-]+$/,""),cap=s=>/^\p{Lu}/u.test(s)&&!/\d/.test(s);let m;
  if((m=t.match(/^(.+?)\s+[–—-]\s+(.+)$/))){const a=kidFromName(m[1]),b=kidFromName(m[2]);
    if(b)return {name:b.name,parentName:b.parentName==="Parent"?m[1]:b.parentName};if(a)return {name:a.name,parentName:a.parentName==="Parent"?m[2]:a.parentName};
    if(cap(m[1])&&cap(m[2]))return {name:m[1],parentName:m[2]}}
  if((m=t.match(new RegExp(`^(.+?)\\s*\\(\\s*(?:${PARENT_W})\\s*[:-]?\\s*(.+?)\\s*\\)$`,"i"))))return {name:m[1],parentName:m[2]};
  if((m=t.match(new RegExp(`^(.+?)\\s+(?:${PARENT_W})\\s*:\\s*(.+)$`,"i"))))return {name:m[1],parentName:m[2]};
  return kidFromName(t)}
function parseList(txt){const out=[];
  for(const raw of String(txt).split(/\r?\n/)){const l=raw.trim();if(!l)continue;
    const email=(l.match(/[^\s,;<>]+@[^\s,;<>]+\.[a-z]{2,}/i)||[""])[0],phone=(l.replace(email,"").match(/\+?\d[\d\s().-]{6,}\d/)||[""])[0];
    const kid=kidLine(l.replace(email,"").replace(phone,"").replace(/[<>]/g," "));if(kid&&kid.name&&kid.parentName){out.push({...kid,phone:phone.trim(),email});continue}
    const name=l.replace(email,"").replace(phone,"").replace(/[<>,;:|\t]+/g," ").replace(/\s-\s/g," ").replace(/\s+/g," ").trim();
    if(name&&/[a-z]/i.test(name)&&name.length<=60)out.push({name,phone:phone.trim(),email})}
  return out}
function bulkSheet(people){const prev=S.ui.bulk||{people:[],pick:[]};if(!people)people=prev.people;const keep=people.length>=prev.people.length&&prev.people.every((p,i)=>people[i]===p);
  S.ui.bulk={people,pick:people.map((p,i)=>keep&&i<prev.pick.length?prev.pick[i]:!p.already),busy:keep?prev.busy:0,planId:prev.planId,kidsPlanId:prev.kidsPlanId,planOpen:prev.planOpen};const b=S.ui.bulk;S.ui.sheet={k:"bulk"};S.ui.stack=[];
  const n=b.pick.filter(Boolean).length;
  const row=(p,i)=>`<div class="bulkrow${b.pick[i]?" on":""}"><button class="bx" data-a="bulkpick" data-v="${i}" aria-pressed="${!!b.pick[i]}" aria-label="${b.pick[i]?"Leave out":"Include"} ${esc(p.name||p.parentName)}">${b.pick[i]?"✓":""}</button>
    <div class="bk"><input data-bk="name" data-i="${i}" value="${esc(p.name)}" placeholder="${p.parentName?"Kid's name":"Name"}" aria-label="${p.parentName?"Kid's name":"Name"}" autocomplete="off">
    <span class="meta">${[p.parentName?(p.parentName==="Parent"?"Parent":`Parent: ${esc(p.parentName)}`):"",p.phone?esc(p.phone):p.email?esc(p.email):"No number yet",p.already?"Already on your list":""].filter(Boolean).join(" · ")}</span></div>
    <button class="chip kindchip${p.parentName?" on":""}" data-a="bulkkind" data-v="${i}" aria-label="${p.parentName?"This is a kid: tap for an adult":"This is an adult: tap if it's a parent with a kid"}">${p.parentName?"Kid":"Adult"}</button></div>`;
  openSheet(`${sheetHead("Add students")}<div class="stack-lg"><h1>Add students</h1>
    ${canPickContacts()?`<button class="btn primary bigpick" data-a="pickcontacts">Choose from my contacts</button><p class="small muted" style="margin-top:-12px">Tick everyone who trains, then tap Done. Names and numbers come straight in.</p>`
      :isIOS()?`<details class="planbox"><summary>Choose from your iPhone contacts</summary><ol class="steps small" style="padding-top:8px"><li>Open <b>Settings</b> → <b>Apps</b> → <b>Safari</b> → <b>Advanced</b> → <b>Feature Flags</b> (older iPhones: Settings → Safari → Advanced → Experimental Features).</li><li>Turn on <b>Contact Picker API</b>.</li><li>Come back here and pull down to reload. A <b>Choose from my contacts</b> button appears.</li></ol></details>`:""}
    <label class="btn${canPickContacts()?"":" primary bigpick"}" for="ppl-in">Screenshot of your WhatsApp group</label><input type="file" id="ppl-in" accept="image/*,.vcf,.csv,text/vcard,text/x-vcard,text/csv" multiple hidden>
    <p class="small muted" style="margin-top:-12px">In WhatsApp, open your gym's group, tap its name and scroll to the members. Screenshot the list and choose it here. Only numbers WhatsApp shows come through.</p>
    ${b.busy?`<p class="small busyline"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> Reading ${b.busy>1?b.busy+" screenshots":"your screenshot"}…</p>`:""}
    <details class="planbox"><summary>Or type the names</summary><div class="stack" style="padding-top:12px"><textarea id="bulk-paste" rows="5" placeholder="Thabo Mokoena 082 123 4567&#10;Lerato's mom 083 555 1234&#10;Sipho Ndlovu"></textarea><span class="small muted">One person per line. A number helps but isn't needed.</span><button class="btn" data-a="bulkparse">Add to the list</button></div></details>
    ${b.people.length?`<section class="stack"><h2 class="label">${b.people.length} found · ${n} ticked</h2><p class="small muted" style="margin-top:-6px">Untick anyone who doesn't train. If a parent is in the group for their child, tap <b>Adult</b> to make it <b>Kid</b> and type the kid's name.</p><div class="list bulklist">${b.people.map(row).join("")}</div>${bulkPlanLine(b)}</section>`:""}
  </div>`,true,{act:`<button class="btn primary grow" data-a="bulkadd"${n?"":" disabled"}>${n?`Add ${n} student${n>1?"s":""}`:"Add students"}</button>`})}
// One line for the plans everyone goes on (head coach only): "Plan: Adult unlimited (kids: Kids) · change". Kids go on a plan called
// Kids or Junior if there is one; adults on the plan most members are on, or the cheapest monthly one. Billing starts on the next due date.
const bulkPlans=b=>{const R=COACH.roster||{},d=R.defaultPlans||{};return {a:b.planId!==undefined?b.planId:d.adultPlanId||null,k:b.kidsPlanId!==undefined?b.kidsPlanId:d.kidsPlanId||null}};
function bulkPlanLine(b){const R=COACH.roster||{},ps=(R.plans||[]).filter(p=>p.active);if(!isHead()||!ps.length)return "";const {a,k}=bulkPlans(b),nm=id=>(ps.find(p=>p.id===id)||{}).name||"No plan";
  const kids=b.people.some((p,i)=>b.pick[i]&&p.parentName),opts=cur=>`<option value="">No plan</option>${ps.map(p=>`<option value="${p.id}"${p.id===cur?" selected":""}>${esc(p.name)} · ${money(p.priceCents,R.currency)}</option>`).join("")}`;
  return `<div class="stack" id="bulk-plan"><p class="small">Plan: <b>${esc(nm(a))}</b>${kids||a!==k?` (kids: <b>${esc(nm(k))}</b>)`:""} · <button class="linkbtn small" data-a="bulkplan" aria-expanded="${!!b.planOpen}">change</button></p>
    ${b.planOpen?`<div class="grid2"><label class="f">Plan<select id="bulk-pa">${opts(a)}</select></label><label class="f">Kids' plan<select id="bulk-pk">${opts(k)}</select></label></div>`:""}
    <p class="small muted" style="margin-top:-6px">They've paid this month already, so their fees start on the next due date.</p></div>`}
function bulkKind(i){const b=S.ui.bulk,p=b&&b.people[i];if(!p)return;
  if(p.parentName){p.name=p.name||(p.parentName==="Parent"?"":p.parentName);p.parentName=""}else{p.parentName=p.name||"Parent";p.name=""}
  b.pick[i]=true;bulkSheet();if(p.parentName)setTimeout(()=>{const el=document.querySelector(`[data-bk="name"][data-i="${i}"]`);if(el)el.focus()},60)}
// Screenshots are shrunk on the phone first: smaller uploads, and Claude reads them at this size anyway.
async function shrinkShot(file){const url=URL.createObjectURL(file);try{const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
  const k=Math.min(1,1568/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c.toDataURL("image/jpeg",.85).split(",")[1]}finally{URL.revokeObjectURL(url)}}
async function peopleFiles(fs){const isImg=f=>/^image\//.test(f.type)||/\.(png|jpe?g|webp|gif|heic)$/i.test(f.name),imgs=fs.filter(isImg),docs=fs.filter(f=>!isImg(f));let add=[];
  for(const f of docs){try{const t=await f.text();add=add.concat(/BEGIN:VCARD/i.test(t)?parseVcf(t):parseList(t.split(/\r?\n/).filter((l,i)=>!(i===0&&/name/i.test(l)&&!/\d/.test(l))).join("\n")))}catch(e){}}
  if(docs.length&&!add.length&&!imgs.length){toast("Couldn't find any names in that file.");return}
  const base=((S.ui.bulk||{}).people||[]).concat(intake(add));
  if(!imgs.length){bulkSheet(base);return}
  S.ui.bulk={...(S.ui.bulk||{pick:[]}),people:(S.ui.bulk||{}).people||[]};bulkSheet(base);S.ui.bulk.busy=imgs.length;bulkSheet();
  try{const images=[];for(const f of imgs.slice(0,8))images.push(await shrinkShot(f));
    const j=await api("POST","/coach/students/read-people",{images}),got=intake(j.people||[]);S.ui.bulk.busy=0;bulkSheet(S.ui.bulk.people.concat(got));
    const kids=got.filter(p=>p.parentName).length,old=got.filter(p=>p.already).length;
    toast(got.length?`Found ${got.length} ${got.length===1?"person":"people"}${kids?` (${kids} kid${kids>1?"s":""})`:""}${old?`, ${old} already on your list`:""}. Check them, then add.`:"Couldn't see any names. Screenshot the group's member list and try again.");jfTrack("people_read",{n:got.length,shots:images.length})}
  catch(e){if(S.ui.bulk){S.ui.bulk.busy=0;if(S.ui.sheet&&S.ui.sheet.k==="bulk")bulkSheet()}toast(e.message)}}
async function pickContacts(){if(nativeContacts())return pickNative();try{const cs=await navigator.contacts.select(["name","tel","email"],{multiple:true});
  const ppl=cs.map(c=>({name:(c.name||[])[0]||"",phone:(c.tel||[])[0]||"",email:(c.email||[])[0]||""})).filter(p=>p.name);
  bulkSheet(((S.ui.bulk||{}).people||[]).concat(intake(ppl)));if(!ppl.length)toast("None of those had a name.")}catch(e){}}
async function bulkAdd(){const b=S.ui.bulk;if(!b)return;const idx=b.people.map((_,i)=>i).filter(i=>b.pick[i]);if(!idx.length)return;
  const gap=idx.find(i=>!String(b.people[i].name||"").trim());
  if(gap!==undefined){const p=b.people[gap];toast(p.parentName?`Type the kid's name for ${p.parentName==="Parent"?"that parent":p.parentName}, or untick them.`:"One ticked row has no name. Type it, or untick it.");const el=document.querySelector(`[data-bk="name"][data-i="${gap}"]`);if(el)el.focus();return}
  const people=idx.map(i=>{const p=b.people[i];return {name:p.name.trim(),parentName:p.parentName||"",phone:p.phone||"",email:p.email||""}}),pl=isHead()&&(COACH.roster.plans||[]).some(p=>p.active)?bulkPlans(b):null;
  if(b.sending)return;b.sending=true;
  try{const j=await api("POST","/coach/students/bulk",{people,...(pl?{planId:pl.a,kidsPlanId:pl.k}:{})},b.key||(b.key=Date.now().toString(36)));hideSheet();S.ui.bulk=null;await coachLoad("roster");COACH.money=null;coachGo("members");
    const msg=`Added ${j.added} student${j.added===1?"":"s"}${j.skipped?`; ${j.skipped} already on your list`:""}.`;
    // They start billing next month; one tap bills this month too (and Undo takes that back). The server only offers a month that counts.
    if(isHead()&&j.added&&j.billFrom){const ids=j.ids,from=fullDay(j.billFrom),prev=j.billPrev&&longMon(j.billPrev);
      toast(`${msg} Billing starts ${from}`,prev?{label:`Bill ${prev} too`,fn:()=>billFrom(ids,j.billPrev,`${prev} is billed too.`,{label:"Undo",fn:()=>billFrom(ids,j.billFrom,`Billing starts ${from}.`)})}:undefined)}
    else toast(msg);jfTrack("bulk_students",{added:j.added})}catch(e){toast(e.message)}finally{if(S.ui.bulk)S.ui.bulk.sending=false}}
const fullDay=d=>new Date(d+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short"});
async function billFrom(ids,from,msg,undo){try{await api("POST","/coach/students/bill-from",{userIds:ids,from});await coachLoad("roster");toast(msg,undo)}catch(e){toast(e.message)}}

/* ============ THE GYM'S LOOK: their logo up top and their colour, still JitsFlow underneath ============ */
const hex2rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),rgb2hex=c=>"#"+c.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")).join("");
const lumin=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};const [r,g,b]=c.map(f);return .2126*r+.7152*g+.0722*b};
const contrast=(a,b)=>{const x=lumin(a),y=lumin(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function brandVars(accent){const c=hex2rgb(accent),W=[255,255,255],B=[12,18,32],LB=[238,241,245],DB=[12,15,20];
  let light=c,i=0;while(contrast(light,W)<4.5&&i++<20)light=mix(light,[0,0,0],.08);
  let dark=c;i=0;while(contrast(dark,DB)<5&&i++<20)dark=mix(dark,W,.1);
  return {light:{blue:rgb2hex(light),soft:rgb2hex(mix(LB,light,.14)),on:"#ffffff"},dark:{blue:rgb2hex(dark),soft:rgb2hex(mix([21,26,34],dark,.22)),on:rgb2hex(B)}}}
function applyBrand(){let st=document.getElementById("brandcss");const a=API.me&&API.me.gym?API.me.gym.brand&&API.me.gym.brand.accent:!API.me&&S.ui.claimGym&&S.ui.claimInfo&&S.ui.claimInfo.accent; // claiming a gym: its colour already
  if(!a){if(st)st.remove();return}
  if(!st){st=document.createElement("style");st.id="brandcss";document.head.appendChild(st)}
  const v=brandVars(a),L=`--blue:${v.light.blue};--blue-soft:${v.light.soft};--on-blue:${v.light.on}`,D=`--blue:${v.dark.blue};--blue-soft:${v.dark.soft};--on-blue:${v.dark.on}`;
  st.textContent=`:root{${L}}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${D}}}:root[data-theme="dark"]{${D}}`;
  const m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",v.light.blue)}
/* the logo's main colour (skipping white, black and greys), to offer as the app colour */
function logoAccent(src){return new Promise(ok=>{const im=new Image();im.onload=()=>{try{const c=document.createElement("canvas"),n=48;c.width=n;c.height=n;const x=c.getContext("2d");x.drawImage(im,0,0,n,n);
  const d=x.getImageData(0,0,n,n).data,bins={};for(let i=0;i<d.length;i+=4){if(d[i+3]<128)continue;const r=d[i],g=d[i+1],b=d[i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/510,s=mx===mn?0:(mx-mn)/(255-Math.abs(mx+mn-255));
    if(s<.35||l<.12||l>.85)continue;const k=[r,g,b].map(v=>v>>5).join(",");(bins[k]=bins[k]||{n:0,c:[0,0,0]}).n++;bins[k].c=bins[k].c.map((v,j)=>v+[r,g,b][j])}
  const top=Object.values(bins).sort((a,b)=>b.n-a.n)[0];ok(top&&top.n>20?rgb2hex(top.c.map(v=>v/top.n)):null)}catch(e){ok(null)}};im.onerror=()=>ok(null);im.src=src})}
async function brandFromLogo(silent){if(!API.me.gym.logo)return;const a=await logoAccent(API.me.gym.logo);if(!a)return;
  try{const j=await api("PATCH","/coach/gym",{brandAccent:a});API.me=j.me;applyBrand();render();if(!silent)toast("App colour matched to your logo.")}catch(e){}}
const BRAND_SWATCHES=["#1d4fb5","#c62828","#2e7d32","#6a1b9a","#ef6c00","#00838f","#111827"];
function lookPanel(){const cur=(API.me.gym.brand||{}).accent||"";
  return `<div class="panel stack"><h2 class="label">Look</h2><p class="small">Your logo shows at the top of the app for you and your students, and buttons use your colour. The rest stays JitsFlow.</p>
    <div class="row" style="gap:8px">${(API.me.gym.logo?[`<button class="swatch fromlogo" data-a="brandlogo" title="Match my logo" aria-label="Match my logo"><img src="${esc(API.me.gym.logo)}" alt=""></button>`]:[]).join("")}${BRAND_SWATCHES.map(c=>`<button class="swatch" data-a="brandset" data-v="${c}" style="--sw:${c}" aria-pressed="${cur===c}" aria-label="Use ${c}"></button>`).join("")}<button class="swatch none" data-a="brandset" data-v="" aria-pressed="${!cur}" aria-label="JitsFlow blue">JF</button></div></div>`}

/* ============ PAYFAST: students pay by card; the gym's JitsFlow plan ============ */
// PayFast takes a normal form post: build it and send the browser there.
function payfastGo(c){const f=document.createElement("form");f.method="POST";f.action=c.action;f.style.display="none";
  for(const [k,v] of Object.entries(c.fields)){const i=document.createElement("input");i.type="hidden";i.name=k;i.value=v;f.appendChild(i)}
  document.body.appendChild(f);f.submit()}
async function payByCard(packId,method){const amt=Math.round(Number((document.getElementById("card-amt")||{}).value||0)*100);
  if(!packId&&!(amt>=500)){toast("Enter the amount, from R5.");return}
  // Paystack: its checkout opens on its own page and shows the ways to pay it has (card, Apple Pay, Capitec Pay…).
  if(viaPs(API.pay)){const planId=!packId&&(document.getElementById("card-for")||{}).value||"";toast("Opening Paystack…");
    try{const j=await api("POST","/me/pay/paystack",packId?{packId}:{amountCents:amt,...(planId?{planId}:{})});jfTrack("pay_card",{...(packId?{pack:1}:{cents:amt}),method:method||"any",via:"paystack"});location.href=j.url}catch(e){toast(e.message)}return}
  toast("Opening PayFast…");try{const c=await api("POST","/me/pay/payfast",{...(packId?{packId}:{amountCents:amt}),...(method?{method}:{})});jfTrack("pay_card",{...(packId?{pack:1}:{cents:amt}),method:method||"any"});payfastGo(c)}catch(e){toast(e.message)}}
function pfPanel(){const og=S.ui.openG||{},pi=COACH.payInfo;
  if(COACH.pf===undefined){COACH.pf=null;api("GET","/coach/payfast").then(j=>{COACH.pf=j.payfast;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  const p=COACH.pf;if(!p)return "";
  return `<details class="more" data-g="m-pf"${og["m-pf"]?" open":""}><summary><span><b>Card and Instant EFT (PayFast)</b><br><span class="small muted">${p.connected?`Connected · ${esc(p.merchantId)}${p.test?" (test account)":""}`:p.needsReconnect?`<span class="warn-t">PayFast needs reconnecting</span>`:"Students pay in the app; it's marked paid by itself"}</span></span><span class="chev" aria-hidden="true">›</span></summary><div class="body stack">
    ${p.needsReconnect?`<p class="small warn-t" id="pf-reconnect"><b>PayFast needs reconnecting.</b> We can't use the PayFast details saved for your gym any more, so card payments are paused. Enter your Merchant ID, Merchant Key and passphrase again below. If anyone paid by card meanwhile, check PayFast and record it by hand.</p>`:""}
    ${p.needsPassphrase?`<p class="small warn-t" id="pf-pass"><b>Add your PayFast passphrase.</b> It keeps card payments safe: without it, someone could change the amount on a payment. Set one in PayFast (step 3 below), then enter your details again here with it.</p>`:""}
    <label class="row small" style="flex-wrap:nowrap"><input id="pf-soon" type="checkbox"${pi&&pi.pay&&pi.pay.cardSoon?" checked":""}> Show students a PayFast button. Until card payments are switched on, it says “coming soon”.</label>
    <p class="small">Students tap <b>Pay by card or Instant EFT</b>. The money goes into your own PayFast account and the payment shows here as paid, with no proof to check. JitsFlow's fee is ${p.feePct}% of each payment, taken by PayFast at the time; PayFast's own fee applies too.</p>
    ${p.connected?`<div class="row"><span class="pill ok">Connected</span><span class="small mono">${esc(p.merchantId)}</span><button class="linkbtn small" data-a="pfremove">Disconnect</button></div>`:""}
    <ol class="small steps qrsteps"><li><span>Open a PayFast business account at payfast.io (free) and finish their verification.</span></li>
      <li><span>In PayFast, go to <b>Settings › Integration</b>. Switch on <b>Split Payments</b> and add <b class="mono">${esc(p.jitsflowMerchantId)}</b> to the <i>Destination Merchant ID Whitelist</i>. That's how JitsFlow's ${p.feePct}% reaches JitsFlow.</span></li>
      <li><span>On the same page, set a <b>passphrase</b>. Then copy your Merchant ID, Merchant Key and passphrase into the boxes below.</span></li></ol>
    <form id="pfform" class="stack" novalidate>
      <div class="grid2"><label class="f">Merchant ID<input name="merchantId" inputmode="numeric" autocomplete="off" placeholder="8 digits" value="${esc(p.connected?p.merchantId:"")}"></label><label class="f">Merchant Key<input name="merchantKey" autocomplete="off" placeholder="13 letters and numbers"></label></div>
      <label class="f">Passphrase<input name="passphrase" type="password" autocomplete="off"></label>
      <button class="btn" type="submit">${p.connected?"Update PayFast details":"Connect PayFast"}</button></form>
    ${p.testMode?`<button class="linkbtn small" data-a="pftest">Use PayFast's test account (for trying it out; no real money)</button>`:""}</div></details>`}
async function savePf(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"";
  try{await api("PUT","/coach/payfast",{merchantId:v("merchantId"),merchantKey:v("merchantKey"),passphrase:v("passphrase")});COACH.pf=undefined;toast("PayFast connected. Students can now pay by card or Instant EFT.");render()}catch(e){toast(e.message)}}
async function pfTest(){try{await api("PUT","/coach/payfast",{test:true});COACH.pf=undefined;toast("Test account connected. Payments go to PayFast's sandbox; no real money.");render()}catch(e){toast(e.message)}}
async function pfRemove(){try{await api("DELETE","/coach/payfast");COACH.pf=undefined;toast("PayFast disconnected. Students can still pay by EFT.");render()}catch(e){toast(e.message)}}
/* ============ PAYSTACK: members pay by card; Paystack pays the gym's bank account ============ */
// Back from Paystack's checkout (/app/?paid=card&reference=…): "Checking your payment…" until Paystack says what happened. JitsFlow
// asks straight away, then again less and less often for about 90 seconds (Paystack's webhook records it too, whichever comes first).
// Paid: says so. Declined: says so, and that nothing was charged. Still not confirmed: the fees card and Pay sheet show it as
// processing (the server keeps it) until Paystack confirms it, so they don't pay twice.
const PS_WAITS=Array.isArray(window.jfPsWaits)?window.jfPsWaits:[1500,2000,2500,3000,4000,5000,6000,8000,10000,12000,15000,20000]; // (tests shorten it: jfPsWaits)
function drawPay(){if(S.ui.sheet&&S.ui.sheet.k==="mypay"&&!document.getElementById("sheet").hidden)myPaySheet(true);else if(document.getElementById("sheet").hidden)render()}
async function psBack(ref,save){API.psChecking={ref,cents:0};toast("Checking your payment…",{ms:120000});drawPay();let gone=0;
  const done=async msg=>{API.psChecking=null;await loadPay();drawPay();if(msg)toast(msg)};
  for(let i=0;i<=PS_WAITS.length;i++){let r={status:"waiting"};
    try{r=await api("POST","/me/pay/paystack/check",{reference:ref})}catch(e){if(e.status===404||e.status===401)return done("");if(e.status===429)break}
    if(r.status==="paid"){jfTrack("pay_card_done",{save:save?1:0});return done(save?"Paid, and your card is saved for automatic payments. You'll get a receipt each time.":"Paid. Thanks! Your receipt is on its way by email.")}
    if(r.status==="declined")return done(`Your card was declined${r.reason?` (${r.reason})`:""}. Nothing was charged. Try again, or pay another way.`);
    // Left the checkout: twice in a row, in case Paystack was still starting it.
    if(r.status==="cancelled"){if(++gone>=2){API.psChecking=null;return psCancelled(null)}}else gone=0;
    if(i<PS_WAITS.length)await new Promise(res=>setTimeout(res,PS_WAITS[i]))}
  done("Your card payment is still processing. It shows here once Paystack confirms. There's no need to pay again.")}
// Cancel on Paystack's checkout (/app/?paid=cancel&reference=…): nothing was charged, and the Pay sheet opens again.
async function psCancelled(ref){toast("Payment cancelled. Nothing was charged.",{ms:6000});
  if(ref)await api("POST","/me/pay/paystack/check",{reference:ref}).catch(()=>{}); // so it isn't kept as a payment on its way
  const open=async n=>{if(!API.me){if(n<30)setTimeout(()=>open(n+1),400);return}if(isCoach()||!API.me.gym)return;await loadPay();if(API.pay){if(S.ui.tab!=="me")go("me");S.ui.payEft=false;myPaySheet()}};open(0)}
// Money › Settings: how card payments reach the gym. While JitsFlow's Paystack is on, the gym gives its bank account once (no
// payment account of its own) and the JitsFlow team checks it; otherwise the gym connects its own PayFast (pfPanel), as before.
// While the payout account waits for the team, look again now and then (at most every 30 s, when this screen is drawn): once the team
// marks it verified, the coach sees "Card payments are on" without reloading.
function cardsPanel(){const p0=COACH.ps,stale=p0&&p0.account&&p0.account.status==="pending_verification"&&Date.now()-(COACH.psAt||0)>30000&&!COACH.psBusy;
  if(COACH.ps===undefined||stale){if(COACH.ps===undefined)COACH.ps=null;COACH.psBusy=true;api("GET","/coach/paystack").then(j=>{const was=COACH.ps&&COACH.ps.account&&COACH.ps.account.status;COACH.ps=j.paystack;COACH.psAt=Date.now();COACH.psBusy=false;
    if(S.ui.tab==="coach"&&(!was||was!==(j.paystack.account&&j.paystack.account.status)))render()}).catch(()=>{COACH.psBusy=false;if(!COACH.ps)COACH.ps={on:false}})}
  const p=COACH.ps;if(!p)return "";return p.on?psPanel(p):pfPanel()}
const PS_STATE={pending_verification:["due","Waiting for JitsFlow to verify"],active:["ok","Card payments are on"],disabled:["bad","Paused"]};
function psPanel(p){const og=S.ui.openG||{},a=p.account,st=a?PS_STATE[a.status]||["",a.status]:null,edit=!a||S.ui.psEdit;
  if(edit&&!API.preview&&COACH.psBanks===undefined){COACH.psBanks=null;api("GET","/coach/paystack/banks").then(j=>{COACH.psBanks=j.banks;if(S.ui.tab==="coach")render()}).catch(e=>{COACH.psBanks=[];toast(e.message)})}
  const banks=COACH.psBanks||[],fee=p.feePct,bear=p.bearer==="account"?"JitsFlow pays that one for you":"taken from your share, like a card machine's fee";
  return `<details class="more" data-g="m-ps" id="pspanel"${og["m-ps"]||!a&&og["m-ps"]!==false||a&&a.status!=="active"&&og["m-ps"]!==false?" open":""}><summary><span><b>Get paid by card</b><br><span class="small muted">${a?`${st[1]} · ${esc(a.bankName)} •••• ${esc(a.last4)}`:"Card, Apple Pay and Capitec Pay, paid into your bank account"}</span></span><span class="chev" aria-hidden="true">›</span></summary><div class="body stack">
    ${a&&a.status==="pending_verification"?`<div class="insight warn" id="ps-wait"><b>Waiting for JitsFlow to verify your bank account (usually within a day).</b> We'll email you when card payments are on. Until then, members pay by EFT.</div>`
      :a&&a.status==="active"?`<div class="insight good" id="ps-on"><b>Card payments are on.</b> Paystack pays them into ${esc(a.bankName)} •••• ${esc(a.last4)} (${esc(a.holder)}).</div>`
      :a&&a.status==="disabled"?`<div class="insight warn"><b>Card payments are paused for your gym.</b> Email support@jitsflow.com and we'll sort it out.</div>`:""}
    <p class="small">Members pay by card, Apple Pay or Capitec Pay in the app. <b>Paystack pays your share straight into your bank account</b>, normally 2 working days after each payment, and the payment shows here as paid by itself. JitsFlow never holds your money, and you don't need a Paystack account.</p>
    <p class="small">From each card payment: JitsFlow's ${fee}% platform fee and Paystack's processing fee (${esc(bear)}; see <a href="https://paystack.com/za/pricing" target="_blank" rel="noopener">paystack.com/za/pricing</a>). EFT payments have no fees.</p>
    ${!a||a.status!=="active"?`<label class="row small" style="flex-wrap:nowrap"><input id="pf-soon" type="checkbox"${p.cardSoon?" checked":""}> Until then, show members “Card payments coming soon” on their Pay sheet.</label>`:""}
    ${p.test?`<p class="small muted">Paystack test mode: no real money moves.</p>`:""}
    ${API.preview?`<p class="small">Claim your gym first to add its bank account. It's free.</p>`:!edit?`<button class="btn" style="justify-self:start" data-a="psedit">Change bank account</button><p class="small muted" style="margin-top:-6px">Changing it pauses card payments until we've checked the new account.</p>`
    :`<form id="psform" class="stack" novalidate>
      <label class="f">Bank<select name="bankCode" required><option value="">${COACH.psBanks===null?"Loading banks…":"Pick your bank"}</option>${banks.map(b=>`<option value="${esc(b.code)}"${a&&a.bankCode===b.code?" selected":""}>${esc(b.name)}</option>`).join("")}</select></label><span class="small muted" style="margin-top:-8px">Bank not listed? Email ${esc((API.status&&API.status.support)||"support@jitsflow.com")} and we'll add it.</span>
      <div class="grid2"><label class="f">Account number<input name="account" inputmode="numeric" autocomplete="off" placeholder="${a?"•••• "+esc(a.last4):"Digits only"}"></label><label class="f">Account holder<input name="holder" autocomplete="off" value="${esc(a?a.holder:"")}" placeholder="As the bank has it"></label></div>
      <label class="f">Your gym's registered business name<input name="business" autocomplete="organization" value="${esc(a?a.business:API.me.gym.name)}"></label>
      <fieldset class="stack" style="border:0;padding:0;margin:0;gap:6px"><legend class="small" style="font-weight:600;margin-bottom:6px">To check the account is the gym's</legend>
        <label class="row small" style="flex-wrap:nowrap"><input type="radio" name="idKind" value="reg"${!a||a.idKind!=="id"?" checked":""}> Company registration number</label><label class="row small" style="flex-wrap:nowrap"><input type="radio" name="idKind" value="id"${a&&a.idKind==="id"?" checked":""}> Owner's SA ID number (not a company)</label></fieldset>
      <label class="f"><span id="ps-idlabel">${a&&a.idKind==="id"?"Owner's ID number":"Registration number"}</span><input name="idNumber" autocomplete="off" inputmode="${a&&a.idKind==="id"?"numeric":"text"}" placeholder="${a&&a.idLast4?"•••• "+esc(a.idLast4):a&&a.idKind==="id"?"13 digits":"2019/123456/07"}"></label>
      <p class="small muted" style="margin-top:-6px">Kept encrypted, only to check the account is your gym's. You'll only ever see the last 4 digits.</p>
      <div class="row"><button class="btn primary" type="submit">${a?"Save new bank account":"Save bank account"}</button>${a?`<button class="linkbtn small" type="button" data-a="psedit" data-v="0">Cancel</button>`:""}</div></form>`}</div></details>`}
async function savePs(form){const v=n=>(form.querySelector(`[name="${n}"]`)||{}).value||"",k=(form.querySelector('[name="idKind"]:checked')||{}).value||"reg";
  try{const j=await api("PUT","/coach/paystack",{bankCode:v("bankCode"),account:v("account"),holder:v("holder"),business:v("business"),idKind:k,idNumber:v("idNumber")});
    COACH.ps={...(COACH.ps||{}),account:j.paystack};S.ui.psEdit=false;render();
    toast(j.same?"Nothing changed.":j.paystack.status==="active"?"Saved.":"Saved. JitsFlow checks your bank account, usually within a day. We'll email you when card payments are on.")}catch(e){toast(e.message)}}
// A card payment refunded back to the card (head coach, Money): all of it, or part. Earlier tries show first (done, on its way, or
// failed and why); what's left to refund counts only the ones done or on their way. Try again (v "id:retry") fills in what failed.
const REFUND_TXT={done:["Refunded","ok"],pending:["On its way","due"],failed:["Failed","bad"]};
function refundSheet(v){const [id,retry]=String(v).split(":"),p=(COACH.payments||[]).find(x=>x.id===id);if(!p)return;const cur=p.currency,rs=p.refunds||[],f=psFailed(p),
  left=p.refundLeftCents!==undefined?p.refundLeftCents:(p.family?p.family.totalCents:p.amountCents),fill=retry&&f?Math.min(f.cents,left):left,nm=((((COACH.roster||{}).people||[]).find(y=>y.id===p.userId))||{}).name||"the member";
  S.ui.sheet={k:"refund",id,key:Date.now().toString(36)+Math.random().toString(36).slice(2,8)};S.ui.stack=[];
  openSheet(`${sheetHead("Refund to the card")}<div class="stack-lg"><h1>Refund to the card</h1>
    <p>${esc(money(p.amountCents+(p.refundedCents||0),cur))} from ${esc(nm)}, paid ${esc(fmtDate(p.paidOn))} by card (Paystack ${esc(p.reference)}).</p>
    ${rs.length?`<section class="stack" id="refundtries"><h2 class="label">Refunds so far</h2><div class="list">${rs.map(r=>{const t=REFUND_TXT[r.status]||[r.status,""];return `<div class="row between" style="flex-wrap:nowrap;padding-block:6px"><span class="small"><b>${money(r.cents,cur)}</b> · ${esc(dayMon(r.at))}${r.status==="failed"&&r.reason?`<br><span class="muted">${esc(r.reason)}</span>`:""}</span><span class="pill ${t[1]}">${esc(t[0])}</span></div>`}).join("")}</div>
      ${f?`<p class="small">The last one failed, so nothing was refunded then. You can try again below.</p>`:""}</section>`:""}
    ${left>0?`<label class="f">Amount to refund (${esc(cur)})<input id="refund-amt" type="number" inputmode="decimal" min="1" step="0.01" max="${left/100}" value="${fill/100}"></label>
    <p class="small muted" style="margin-top:-6px">Up to ${money(left,cur)}.</p>
    <p class="small">Paystack refunds it to the card it was paid with. Once Paystack confirms it (usually within minutes), it comes off what ${esc(first(nm))} paid here, and they're emailed. Banks take about 5 to 10 working days to show it.</p>
    <p class="small muted">Paystack reverses the payment's split (your share and JitsFlow's fee) under its own refund rules.</p>`:`<p><b>There's nothing left to refund.</b>${p.refundPending?" A refund is on its way.":""}</p>`}</div>`,false,
    left>0?{back:"Keep it",act:`<button class="btn danger grow" data-a="refundyes" data-v="${esc(id)}">Refund</button>`}:{})}
// One tap sends it once: the button waits while it's sent, and the same key goes with a second try, so the server refunds once.
async function refundGo(id,btn){const c=Math.round(Number((document.getElementById("refund-amt")||{}).value||0)*100);if(!(c>=100)){toast("Enter the amount to refund, from R1.");return}
  if(btn){if(btn.disabled)return;btn.disabled=true;btn.textContent="Sending…"}
  const key=(S.ui.sheet&&S.ui.sheet.k==="refund"&&S.ui.sheet.key)||undefined;
  try{await api("POST",`/coach/payments/${id}/refund`,{amountCents:c},key);hideSheet();await coachLoad("payments");render();toast("Refund sent to Paystack. It comes off the payment once Paystack confirms it.")}
  catch(e){toast(e.message);if(btn&&btn.isConnected){btn.disabled=false;btn.textContent="Refund"}if(S.ui.sheet&&S.ui.sheet.k==="refund")S.ui.sheet.key=Date.now().toString(36)+Math.random().toString(36).slice(2,8)}}
// A failed refund the head coach has dealt with another way: off Home's Needs you and the payment's line.
async function refundDismiss(v){const [id,rid]=String(v).split(":");try{await api("POST",`/coach/payments/${id}/refunds/${rid}/dismiss`,{});await coachLoad("payments");render();toast("Dismissed.")}catch(e){toast(e.message)}}
// A gym's bank account to check in Paystack's dashboard (from Team's Needs you), then Mark verified.
function psvSheet(id,keep){const x=((DASH.data||{}).system||{}).paystack||{},g=(x.toVerify||[]).find(y=>y.id===id);if(!g){hideSheet();return}S.ui.sheet={k:"psv",id};S.ui.stack=[];
  openSheet(`${sheetHead("Verify payout")}<div class="stack-lg" id="dashpayouts"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><h1 style="overflow-wrap:anywhere">${esc(g.gym)}</h1><span class="pill due">${g.verifiedAt||g.createdAt!==g.updatedAt?"Changed":"New"}</span></div>
    ${x.test?`<span class="pill" style="justify-self:start">Paystack test mode</span>`:""}
    <div class="panel stack" style="gap:6px"><p class="small"><b>${esc(g.holder)}</b> · ${esc(g.bankName)} •••• ${esc(g.last4)}<br>${esc(g.business)} · ${g.idKind==="id"?"Owner's ID":"Company reg."} •••• ${esc(g.idLast4)}<br>Subaccount <span class="mono">${esc(g.subaccount)}</span>${g.head?` · Head coach ${esc(g.head.name)}${g.head.email?` · <a href="mailto:${esc(g.head.email)}">${esc(g.head.email)}</a>`:""}`:""}</p>
      <div id="psrev-${esc(g.id)}"></div><button class="linkbtn small" style="justify-self:start" data-a="psreveal" data-v="${esc(g.id)}">Show full numbers</button></div>
    ${learnMore(`Check it in <a href="${esc(x.dashboard)}" target="_blank" rel="noopener">Paystack › Subaccounts</a>, then Mark verified.`,"Compare the code, bank, account number and name. Once verified, card payments switch on for the gym and the head coach is emailed.")}</div>`,keep,
    {act:`<a class="btn grow" href="${esc(x.dashboard)}" target="_blank" rel="noopener">Open Paystack</a><button class="btn primary grow" data-a="psverify" data-v="${esc(g.id)}">Mark verified</button>`})}
async function psReveal(id){try{const j=await api("POST",`/admin/paystack/gyms/${id}/reveal`,{}),el=document.getElementById("psrev-"+id);
  if(el)el.innerHTML=`<p class="psrev">Account ${esc(j.account)} · ${j.idKind==="id"?"ID":"Reg."} ${esc(j.idNumber)}</p>`}catch(e){toast(e.message)}}
async function psVerify(id){try{await api("POST",`/admin/paystack/gyms/${id}/verify`,{});toast("Verified. Card payments are on for that gym, and the head coach has been emailed.");if(S.ui.sheet&&S.ui.sheet.k==="psv")hideSheet();await dashLoad()}catch(e){toast(e.message)}}
// The gym's own JitsFlow plan.
function planPanel(){
  if(COACH.bill===undefined){COACH.bill=null;api("GET","/coach/billing").then(j=>{COACH.bill=j.billing;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  const b=COACH.bill;if(!b)return "";const price=money(b.priceCents,"ZAR"),normal=money(b.normalCents||b.priceCents,"ZAR"),until=fmtDate(b.trialEnds),trial=todayK()<b.trialEnds,bt=b.beta;
  // Nothing ever locks: past the free months with no card, JitsFlow keeps working and this just says how to keep it.
  const line=b.status==="active"?`${price} a month, on the card you added${trial?`, starting ${esc(until)}`:""}.`:b.status==="cancelled"?`Your plan was cancelled. Add a card to keep JitsFlow for ${price} a month.`
    :bt?`${esc(bt.line)}.`
    :trial?`Free until <b>${esc(until)}</b>. After that ${normal}/month only if you want to keep going — no card needed to start, no contract, nothing charged unless you add a card.`
    :`Your free months ended on ${esc(until)}. Keep JitsFlow for ${price}/month${b.cardOpen===false?"":": add a card whenever you're ready"}. Everything keeps working in the meantime.`;
  // Paying for the plan by card opens once Payfast is live for JitsFlow (b.test: still Payfast's sandbox): until then no Add a card.
  const needCard=b.status!=="active"&&b.priceCents>0&&b.cardOpen!==false;
  return `<div class="panel stack planpanel"><div class="row between"><h2 class="label">Your JitsFlow plan</h2>${b.status==="active"?`<span class="pill ok">Active</span>`:bt?`<span class="pill ok">Beta</span>`:trial?`<span class="pill">Free</span>`:`<span class="pill due">Free months over</span>`}</div>
    <p class="small">${line}</p>${b.status==="active"&&b.card&&!NATIVE()?`<button class="linkbtn small" data-a="billcancel" style="justify-self:start">Cancel plan</button>`:""}${!needCard?"":NATIVE()?`<p class="small muted">Your plan is managed on the JitsFlow website.</p>`:`<button class="btn${trial||bt?"":" primary"}" data-a="billcard">Add a card</button><p class="small muted payterms">Once you add a card, Payfast charges the plan price monthly${trial?" from the day after your free months end":""}, until you cancel here. Cancel any time; no part-month refunds. By tapping Add a card, you agree to the ${legalA("/terms/","Terms")} and ${legalA("/refunds/","Refund policy")}. Payments are processed securely by Payfast.</p>`}${b.cardOpen===false&&b.status!=="active"&&b.priceCents>0?`<p class="small muted">Paying for your plan opens soon. We'll email you before anything is due, and nothing is charged until you add a card.</p>`:""}</div>`}
// Home, head coach only: the calm reminder once the free months are over and there's no card (never shown to members).
function dueBanner(){if(!isHead()||API.preview)return "";const b=COACH.bill;if(b===undefined){planPanel();return ""}
  if(!b||!b.due)return "";return `<div class="insight dueline"><div class="row between" style="flex-wrap:nowrap;gap:10px"><span>Your free months ended. Keep JitsFlow for ${money(b.priceCents,"ZAR")}/month.</span><button class="btn sm" data-a="setupgo" data-v="plan">See plan</button></div></div>`}
async function billCard(){toast("Opening PayFast…");try{const c=await api("POST","/coach/billing/checkout",{});jfTrack("bill_card",{});payfastGo(c)}catch(e){toast(e.message)}}

/* The whole address book in the App Store app: search and tick several people. */
async function pickNative(){const C=nativeContacts();
  try{let st=await C.checkPermissions();if(st.contacts!=="granted"&&st.contacts!=="limited")st=await C.requestPermissions();
    if(st.contacts!=="granted"&&st.contacts!=="limited"){toast("JitsFlow can't see your contacts. Allow it in Settings › JitsFlow › Contacts.");return}
    const r=await C.getContacts({projection:{name:true,phones:true,emails:true}});
    const all=(r.contacts||[]).map(c=>({name:((c.name&&(c.name.display||[c.name.given,c.name.family].filter(Boolean).join(" ")))||"").trim(),phone:((c.phones||[]).find(p=>p.isPrimary)||(c.phones||[])[0]||{}).number||"",email:((c.emails||[])[0]||{}).address||""}))
      .filter(c=>c.name).sort((a,b)=>a.name.localeCompare(b.name));
    if(!all.length){toast("No contacts found on this phone.");return}
    S.ui.cpick={all,pick:new Set(),q:""};contactSheet()}catch(e){toast("Couldn't open your contacts.")}}
function contactRows(){const c=S.ui.cpick,q=(c.q||"").toLowerCase().trim();
  const list=c.all.map((p,i)=>[p,i]).filter(([p])=>!q||p.name.toLowerCase().includes(q)||String(p.phone).replace(/\D/g,"").includes(q.replace(/\D/g,"")||"~"));
  return list.slice(0,300).map(([p,i])=>`<div class="bulkrow${c.pick.has(i)?" on":""}"><button class="bx" data-a="cpick" data-v="${i}" aria-pressed="${c.pick.has(i)}" aria-label="${esc(p.name)}">${c.pick.has(i)?"✓":""}</button><div class="bk" data-a="cpick" data-v="${i}"><b>${esc(p.name)}</b><span class="meta">${esc(p.phone||p.email||"No number")}</span></div><span></span></div>`).join("")+(list.length>300?`<p class="small muted">Showing 300 of ${list.length}. Search to find more.</p>`:"")||`<p class="small muted">No one called that.</p>`}
function contactSheet(){const c=S.ui.cpick;if(!c)return;S.ui.sheet={k:"cpick"};S.ui.stack=[];const n=c.pick.size;
  openSheet(`${sheetHead("Your contacts")}<div class="stack-lg"><h1>Who trains with you?</h1><input id="cp-q" type="search" placeholder="Search ${c.all.length} contacts" value="${esc(c.q)}" autocomplete="off"><div class="list bulklist" id="cp-list">${contactRows()}</div></div>`,true,
    {act:`<button class="btn primary grow" data-a="cpdone"${n?"":" disabled"}>${n?`Add ${n} to the list`:"Tick the people to add"}</button>`})}
function cpToggle(i){const c=S.ui.cpick;if(!c)return;c.pick.has(i)?c.pick.delete(i):c.pick.add(i);const l=document.getElementById("cp-list");if(l)l.innerHTML=contactRows();
  const b=document.querySelector('#sheetbar [data-a="cpdone"]');if(b){const n=c.pick.size;b.disabled=!n;b.textContent=n?`Add ${n} to the list`:"Tick the people to add"}}
function cpDone(){const c=S.ui.cpick;if(!c)return;const ppl=[...c.pick].map(i=>c.all[i]);S.ui.cpick=null;bulkSheet(((S.ui.bulk||{}).people||[]).concat(intake(ppl)))}

/* ============ OUTREACH (JitsFlow's own team: JF_ADMIN_EMAILS) ============ */
/* Paste gym websites; each becomes a private preview of that gym on JitsFlow (/try/<token>) with an email to its owner.
   Tucked into Me (and the coach's Gym tab) for admins only; the server refuses everyone else. */
const OUT={list:null,cur:null,timer:null,draft:""};
const outPill=p=>{const c=p.status==="claimed"?" ok":p.status==="optedout"||p.blocked||(p.importError&&!p.counts.classes&&!p.counts.coaches)?" bad":p.views?" ok":p.status==="sent"?" due":" plain";return `<span class="pill${c}">${esc(p.label)}</span>`};
const outRows=()=>!OUT.list?`<p class="small muted">Loading…</p>`:!OUT.list.length?`<p class="small muted">No gyms yet. Paste a website above.</p>`
  :OUT.list.map(p=>`<button class="outrow" data-a="outpro" data-v="${esc(p.id)}"><span class="outname"><b>${esc(p.name)}</b><span class="small muted">${p.name!==p.domain?esc(p.domain):""}${p.ownerEmail?`${p.name!==p.domain?" · ":""}${esc(p.ownerEmail)}`:""}</span></span>${outPill(p)}</button>`).join("");
// Imports run on the server one after another: while any is running, look again every few seconds.
async function outLoad(){try{const j=await api("GET","/admin/prospects");OUT.list=j.prospects;OUT.mail=j.mail;OUT.days=j.followupDays}catch(e){toast(e.message)}
  const el=document.getElementById("outlist");if(el)el.innerHTML=outRows();
  if(OUT.cur){const p=(OUT.list||[]).find(x=>x.id===OUT.cur.prospect.id);if(p&&OUT.cur.prospect.importing&&!p.importing&&S.ui.sheet&&S.ui.sheet.k==="outpro")outPro(p.id,true)}
  clearTimeout(OUT.timer);if((OUT.list||[]).some(p=>p.importing))OUT.timer=setTimeout(()=>{if(S.ui.sheet&&/^out/.test(S.ui.sheet.k))outLoad()},3000)}
function outreachSheet(){S.ui.sheet={k:"outreach"};S.ui.stack=[];OUT.cur=null;const ta=document.getElementById("out-text");if(ta)OUT.draft=ta.value;
  openSheet(`${sheetHead("JitsFlow team")}<div class="stack-lg"><h1>Outreach</h1>
    ${DASH.data&&DASH.data.outreach.added?`<p class="small" id="outfunnel">${(o=>[[o.added,"added"],[o.built||0,"built"],[o.sent,"emailed"],[o.opened,"opened"],[o.claimed,"claimed"]].map(([n,l])=>`<b class="mono">${nf(n)}</b> ${l}`).join(" · ")+(o.optedOut?` · ${nf(o.optedOut)} opted out`:""))(DASH.data.outreach)}</p>`:""}
    ${learnMore("Paste gym websites: each becomes a private preview of that gym, with an email to its owner.","We read each website (a minute or two each), build the gym on JitsFlow, and write the owner an email you check before it's sent.")}
    <form id="outform" class="stack" novalidate><label class="f">Websites, one per line<textarea id="out-text" name="text" rows="4" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="jpbuys.com/academy, JP Buys, jp@example.com">${esc(OUT.draft)}</textarea>
      <span class="small muted">Add the owner's name and email after a comma if you have them.</span></label><button class="btn primary" style="justify-self:start" type="submit">Add gyms</button></form>
    ${OUT.mail===false?`<p class="insight warn small">Email isn't switched on here. Use Copy email to send it from your own inbox.</p>`:""}
    <div class="stack" style="gap:0"><h2 class="label">Gyms</h2><div id="outlist" class="outlist">${outRows()}</div></div></div>`,true);
  outLoad()}
async function outAdd(f){const ta=f.querySelector("[name=text]");if(!ta.value.trim()){toast("Paste at least one website.");return}
  try{const j=await api("POST","/admin/prospects",{text:ta.value},formKey(f));delete f.dataset.key;OUT.draft="";ta.value="";
    toast(`${j.added.length?`Reading ${j.added.length} website${j.added.length===1?"":"s"}.`:"Nothing added."}${j.skipped.length?` Skipped: ${j.skipped.map(s=>s.why).join(" ")}`:""}`);await outLoad()}catch(e){toast(e.message)}}
const outDay=d=>d?new Date(d).toLocaleDateString(undefined,{day:"numeric",month:"short"}):"";
async function outPro(id,keep){try{const j=await api("GET","/admin/prospects/"+encodeURIComponent(id));OUT.cur=j;if(!keep)OUT.key=null}catch(e){toast(e.message);return}
  const p=OUT.cur.prospect,e=OUT.cur.email,gone=p.status==="optedout";S.ui.sheet={k:"outpro",id};S.ui.stack=["list","pro"];
  const found=`${p.counts.classes} class${p.counts.classes===1?"":"es"}, ${p.counts.coaches} coach${p.counts.coaches===1?"":"es"}, ${p.counts.rates} price${p.counts.rates===1?"":"s"}`;
  const sent=p.sentAt?`Sent to ${esc(p.sentTo||p.ownerEmail)} on ${outDay(p.sentAt)}.`:"";
  const seen=p.views?` Opened ${p.views} time${p.views===1?"":"s"}, last on ${outDay(p.lastViewedAt)}.`:p.sentAt?" Not opened yet.":"";
  const fu=p.followupSentAt?`Follow-up sent on ${outDay(p.followupSentAt)}.`:p.followupReady?"":p.followupFrom?`A follow-up can go from ${outDay(p.followupFrom)} if they haven't claimed it.`:"";
  const canSend=!gone&&p.status==="draft"&&!p.importing&&!p.blocked&&!!e;
  openSheet(`${sheetHead("Outreach")}<div class="stack-lg">
    <div class="row" style="flex-wrap:nowrap;gap:12px">${p.logo?`<img class="outlogo" src="${esc(p.logo)}" alt="">`:""}<div style="min-width:0"><h1 style="overflow-wrap:anywhere">${esc(p.name)}</h1><p class="small muted" style="margin:0">${esc(p.domain)} · ${outPill(p)}</p></div></div>
    ${p.importing?`<p class="insight small">Reading ${esc(p.domain)}… This page updates when it's done.</p>`:""}
    ${p.importError?`<p class="insight warn small">${esc(p.importError)}</p>`:""}
    ${p.blocked&&!gone?`<p class="insight warn small">This gym or address is on the do-not-contact list. It can't be emailed.</p>`:""}
    ${gone?`<p class="insight small">They opted out on ${outDay(p.optedOutAt||p.createdAt)||"their page"}. What we read is deleted and the gym won't be contacted again.</p>`:`
    ${p.status==="claimed"?`<div class="insight good small"><p style="margin:0"><b>Claimed on ${outDay(p.claimedAt)}</b>${p.claimedBy?` by ${esc(p.claimedBy.name)} (<a href="mailto:${esc(p.claimedBy.email)}">${esc(p.claimedBy.email)}</a>)`:""}. They're on JitsFlow now.</p>
      ${p.gym?`<p class="small muted" style="margin:0">Claimed by the wrong person? Anyone with the link can claim it first. Give it back to its link, or to the right account.</p>
      <div class="row"><button class="btn sm" data-a="outunclaim">${OUT.unAsk===p.id?"Tap again to unclaim":"Unclaim"}</button></div>
      <form id="reassignform" class="row" style="flex-wrap:nowrap" novalidate><input name="email" type="email" inputmode="email" autocapitalize="none" placeholder="Right person's email" aria-label="Right person's email" style="flex:1;min-width:0"><button class="btn sm" type="submit">Reassign</button></form>`:""}</div>`:""}
    ${p.gym&&p.gym.unclaimed&&!gone?`<p class="small"><b>Gym built</b> ${outDay(p.gym.builtAt)}: their timetable, plans and logo are in, waiting to be claimed. The email's button opens it. Unclaimed gyms nobody opens go after 60 days.</p>`
      :!gone&&p.status!=="claimed"&&!p.importing&&e?`<p class="small muted">No gym built yet.</p>`:""}
    ${!p.importing?`<p class="small">Found on their website: ${found}${p.accent?` · <span style="white-space:nowrap"><span class="outsw" style="background:${esc(p.accent)}"></span> their colour</span>`:" · no colour of its own (JitsFlow blue)"}</p>`:""}
    ${sent||seen||fu?`<p class="small">${sent}${seen} ${fu}</p>`:""}
    ${e?`<div class="row"><a class="btn" href="${esc(p.appUrl||p.previewUrl)}" target="_blank" rel="noopener">${p.appUrl?"Open their gym":"Open preview"}</a><a class="btn" href="/api/admin/prospects/${esc(p.id)}/email" target="_blank" rel="noopener">View email</a></div>`:""}
    ${p.status!=="claimed"?`<form id="outedit" class="panel stack" novalidate><h2 class="label">The email</h2>
      <label class="f">Owner's name<input name="ownerName" autocomplete="off" value="${esc(p.ownerName)}" placeholder="So the email says Hi JP"></label>
      <label class="f">Owner's email<input name="ownerEmail" type="email" inputmode="email" autocapitalize="none" autocomplete="off" value="${esc(p.ownerEmail)}" placeholder="From their website or Instagram"></label>
      <label class="f">Your own first line (optional)<textarea name="personalLine" rows="2" maxlength="300" placeholder="Saw your team won gold at the Gauteng Open: congrats!">${esc(p.personalLine)}</textarea></label>
      <label class="f">Subject<input name="subject" maxlength="150" value="${esc(p.subject||(e&&e.subject)||"")}"></label>
      <p class="small muted">From: ${esc(OUT.cur.from)} · replies go to ${esc(OUT.cur.replyTo)}</p>
      <button class="btn" style="justify-self:start" type="submit">Save</button></form>`:""}
    ${e?`<div class="row"><button class="btn" data-a="outcopy" data-v="html">Copy email HTML</button><button class="btn" data-a="outcopy" data-v="text">Copy plain text</button></div>`:""}
    ${p.followupReady&&OUT.cur.followup&&!p.blocked?`<div class="panel stack"><h2 class="label">Follow-up</h2><p class="small">One short reminder, ${OUT.days||5} days or more after the first email. There's only ever one.</p><div class="row"><button class="btn primary" data-a="outfollow">Send follow-up</button><a class="btn" href="/api/admin/prospects/${esc(p.id)}/email?followup=1" target="_blank" rel="noopener">View it</a></div></div>`:""}`}
    <div class="row">${!gone&&p.status!=="claimed"?`<button class="btn" data-a="outre">Re-import</button>`:""}${!gone&&p.status!=="claimed"&&!p.importing&&e?`<button class="btn" data-a="outbuild">${p.gym&&p.gym.unclaimed?"Rebuild gym":"Build gym"}</button>`:""}${p.gym&&p.gym.unclaimed&&!gone?`<button class="btn" data-a="outgymdel">Delete gym</button>`:""}<button class="btn danger" data-a="outdel">${OUT.delAsk===p.id?"Tap again to delete":"Delete"}</button></div></div>`,keep,
    {act:canSend?`<button class="btn primary grow" data-a="outsend">Send email</button>`:`<span class="grow small muted" style="align-self:center;text-align:center">${p.status==="sent"?"Sent":p.status==="claimed"?"Claimed":gone?"Opted out":p.importing?"Reading website…":p.blocked?"Do not contact":""}</span>`});
  if(p.importing)outLoad()}
function outForm(){const f=document.getElementById("outedit");if(!f)return null;const v=n=>f.querySelector(`[name=${n}]`).value;return {ownerName:v("ownerName"),ownerEmail:v("ownerEmail").trim(),personalLine:v("personalLine"),subject:v("subject")}}
async function outSave(quiet){const b=outForm();if(!b)return true;try{await api("PATCH","/admin/prospects/"+OUT.cur.prospect.id,b);if(!quiet){toast("Saved.");await outPro(OUT.cur.prospect.id,true)}return true}catch(e){toast(e.message);return false}}
// Send and the follow-up carry one key per opened gym (x-jf-key), and the server sends each once, so a double tap sends one email.
async function outSend(kind,el){const p=OUT.cur.prospect;if(kind==="send"){const b=outForm();if(b&&!b.ownerEmail){toast("Add the owner's email first.");return}if(!(await outSave(true)))return}
  if(el){el.disabled=true;el.textContent="Sending…"}OUT.key=OUT.key||Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  try{await api("POST",`/admin/prospects/${p.id}/${kind==="send"?"send":"followup"}`,{},OUT.key+kind);OUT.key=null;toast(kind==="send"?"Sent. You'll see here when they open it.":"Follow-up sent.");await outLoad();await outPro(p.id,true)}
  catch(e){toast(e.message);if(el){el.disabled=false;el.textContent=kind==="send"?"Send":"Send follow-up"}}}
async function outAct(a,f){const p=OUT.cur&&OUT.cur.prospect;if(!p)return;
  if(a==="outcopy-html"||a==="outcopy-text"){const e=OUT.cur.email;if(e)copyText(a==="outcopy-html"?e.html:`Subject: ${e.subject}\n\n${e.text}`);return}
  if(a==="outbuild"){try{await api("POST",`/admin/prospects/${p.id}/build`,{});toast("Gym built from their website.");await outPro(p.id,true)}catch(e){toast(e.message)}return}
  if(a==="outgymdel"){try{await api("DELETE",`/admin/prospects/${p.id}/gym`);toast("Gym deleted. Build it again any time.");await outPro(p.id,true)}catch(e){toast(e.message)}return}
  if(a==="outunclaim"){if(OUT.unAsk!==p.id){OUT.unAsk=p.id;outPro(p.id,true);return}OUT.unAsk=null;try{await api("POST",`/admin/gyms/${p.gym.id}/unclaim`,{});toast("Unclaimed. Its link works again.");await outLoad();await outPro(p.id,true)}catch(e){toast(e.message)}return}
  if(a==="outreassign"){const em=(f&&f.querySelector("[name=email]").value||"").trim();if(!em){toast("Type the right person's email.");return}try{await api("POST",`/admin/gyms/${p.gym.id}/reassign`,{email:em});toast("Reassigned.");await outLoad();await outPro(p.id,true)}catch(e){toast(e.message)}return}
  if(a==="outre"){try{await api("POST",`/admin/prospects/${p.id}/reimport`,{});toast("Reading their website again.");await outLoad();await outPro(p.id,true)}catch(e){toast(e.message)}return}
  if(a==="outdel"){if(OUT.delAsk!==p.id){OUT.delAsk=p.id;outPro(p.id,true);return}OUT.delAsk=null;try{await api("DELETE","/admin/prospects/"+p.id);OUT.list=(OUT.list||[]).filter(x=>x.id!==p.id);toast("Deleted.");outreachSheet()}catch(e){toast(e.message)}}}

/* ============ DASHBOARD (JitsFlow's own team: JF_ADMIN_EMAILS) ============ */
/* Visitors (counted on our server without cookies), sign-ups and where they came from, who's using the app, every gym, outreach.
   In Me, next to Outreach, for admins only; the server refuses everyone else (GET /api/admin/overview). */
const DASH={days:30,data:null,q:"",sort:"members",at:0};
const nf=n=>Number(n||0).toLocaleString("en-ZA");
const dShort=d=>{try{return new Date(d+"T12:00:00Z").toLocaleDateString(undefined,{day:"numeric",month:"short"})}catch(e){return d}};
const dWeek=d=>{try{return new Date(d+"T12:00:00Z").toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"})}catch(e){return d}};
const dAgo=iso=>{if(!iso)return "never";const m=Math.round((Date.now()-new Date(iso))/60000);if(m<2)return "just now";if(m<60)return `${m} min ago`;const h=Math.round(m/60);if(h<24)return `${h} hour${h===1?"":"s"} ago`;const d=Math.round(h/24);return d===1?"yesterday":d<14?`${d} days ago`:outDay(iso)};
async function dashLoad(days){if(days)DASH.days=days;const want=DASH.days;DASH.busy=true;
  try{const j=await api("GET","/admin/overview?days="+want);if(want!==DASH.days)return;DASH.data=j;DASH.at=Date.now()}catch(e){toast(e.message)}
  DASH.busy=false;teamRefresh()}
function dashOpen(){if(!document.getElementById("sheet").hidden)hideSheet();go("team")} // the old way in (/app/?dash=1, Exit from support mode): the Team tab
// Bars per day. keys: [[field, colour, label]] stacked bottom-up. Tap a bar for its numbers (like the coach's visits chart).
function dashChart(series,keys,what){
  const W=340,H=140,pad=20,n=series.length,slot=(W-8)/n,bw=Math.max(1.5,slot*(n>40?.7:.78)),tot=s=>keys.reduce((a,k)=>a+(s[k[0]]||0),0),max=Math.max(1,...series.map(tot));
  const bars=series.map((s,i)=>{const x=4+i*slot+(slot-bw)/2,lbl=`${dWeek(s.day)}: ${keys.map(k=>`${nf(s[k[0]])} ${k[2]}`).join(", ")}`;let y=H-pad,parts="";
    for(const k of keys){const h=(H-pad-14)*(s[k[0]]||0)/max;if(h>0){y-=h;parts+=`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${bw>=8?2:0}" style="fill:${k[1]}"/>`}}
    return `<g class="bar" aria-label="${esc(lbl)}"><rect class="hit" x="${(4+i*slot).toFixed(1)}" y="0" width="${slot.toFixed(1)}" height="${H-pad}" fill="transparent"/>${parts}<title>${esc(lbl)}</title></g>`}).join("");
  const any=series.some(s=>tot(s));
  // The labels are outside the drawing, so they stay the same size when the chart is stretched across a wide screen.
  return `<figure class="chart dchart"><span class="dax">${any?`${nf(max)} a day at most`:"Nothing yet in these days"}</span><svg viewBox="0 0 ${W} ${H-pad}" preserveAspectRatio="none" role="img" aria-label="${esc(what)} per day, ${esc(dShort(series[0].day))} to ${esc(dShort(series[n-1].day))}"><line x1="0" x2="${W}" y1="${H-pad}" y2="${H-pad}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>
    <line x1="0" x2="${W}" y1="${((H-pad+14)/2).toFixed(1)}" y2="${((H-pad+14)/2).toFixed(1)}" stroke="var(--line)" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/>${bars}</svg>
    <span class="dax row between"><span>${esc(dShort(series[0].day))}</span><span>Today</span></span>
    ${keys.length>1?`<figcaption class="small muted dlegend">${keys.map(k=>`<span><i style="background:${k[1]}"></i>${esc(cap1(k[2]))}</span>`).join("")}</figcaption>`:""}
    <details class="small"><summary>Show as a table</summary><table class="tbl"><tr><th>Day</th>${keys.map(k=>`<th>${esc(cap1(k[2]))}</th>`).join("")}</tr>${series.slice().reverse().map(s=>`<tr><td>${esc(dWeek(s.day))}</td>${keys.map(k=>`<td>${nf(s[k[0]])}</td>`).join("")}</tr>`).join("")}</table></details></figure>`}
// A list of named counts with a bar each (sources, pages, countries). extra(r): text after the name.
function dashBars(rows,{name=r=>r.name,num=r=>r.n,extra=()=>"",empty="Nothing yet."}={}){if(!rows.length)return `<p class="small muted">${empty}</p>`;const max=Math.max(1,...rows.map(num));
  return `<div class="dbars">${rows.map(r=>`<div class="dbar"><span class="dbname">${esc(name(r))}${extra(r)}</span><b class="mono">${nf(num(r))}</b><i style="width:${Math.max(2,Math.round(100*num(r)/max))}%"></i></div>`).join("")}</div>`}
const paidPill=r=>r.paid?` <span class="pill due">paid</span>`:"";
const PAGE_NAMES={"/":"Home page","/coaches/":"For gyms page","/techniques/":"Techniques","/privacy/":"Privacy"};
const pageName=p=>PAGE_NAMES[p]||p;
const dCountry=c=>{if(!c)return "Unknown";try{return new Intl.DisplayNames(undefined,{type:"region"}).of(c)||c}catch(e){return c}};
const BILL={trial:["plain","Free trial"],card:["ok","Card added"],paying:["ok","Paying"],due:["due","Free months over"],cancelled:["bad","Cancelled"],beta:["ok","Beta, free"]};
function billTxt(b){if(!b)return "";const until=dShort(b.trialEnds);
  return b.state==="trial"?`Free until ${until}`:b.state==="card"?`Card added, first charge ${until}`:b.state==="paying"?`Paying${b.lastPaidAt?`, last paid ${outDay(b.lastPaidAt)}`:""}`:b.state==="due"?`Free months ended ${until}, no card yet (still works)`:b.state==="beta"?"In the beta, nothing to pay right now":`Plan cancelled (free until ${until})`}
function dashGyms(){const d=DASH.data;if(!d)return "";const q=DASH.q.trim().toLowerCase();
  const by={members:(a,b)=>b.members-a.members,active:(a,b)=>b.active7-a.active7||b.bookings7-a.bookings7,newest:(a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)),seen:(a,b)=>String(b.lastSeen||"").localeCompare(String(a.lastSeen||""))}[DASH.sort];
  const list=d.gyms.filter(g=>!q||[g.name,g.head&&g.head.name,g.head&&g.head.email].some(x=>String(x||"").toLowerCase().includes(q))).sort((a,b)=>by(a,b)||a.name.localeCompare(b.name));
  if(!d.gyms.length)return `<p class="small muted">No gyms yet. When a coach starts a gym it shows here.</p>`;
  if(!list.length)return `<p class="small muted">No gym or head coach called that.</p>`;
  const many=!q&&!DASH.allGyms&&list.length>15;
  return (many?list.slice(0,12):list).map(g=>{const b=BILL[(g.billing||{}).state]||["plain",""],pay=g.payments.n?`${g.payments.n} payment${g.payments.n===1?"":"s"} recorded this month (${money(g.payments.cents,g.payments.currency)})`:"No payments recorded this month";
    return `<div class="dgym"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><b class="dgname">${esc(g.name)}</b>${b[1]?`<span class="pill ${b[0]}">${b[1]}</span>`:""}</div>
      <div class="dgstats"><span><b class="mono">${nf(g.members)}</b>members</span><span><b class="mono">${nf(g.active7)}</b>used the app this week</span><span><b class="mono">${nf(g.classes7)}</b>classes next 7 days</span><span><b class="mono">${nf(g.bookings7)}</b>bookings last 7 days</span></div>
      <p class="small">${g.head?`Head coach <b>${esc(g.head.name)}</b>${g.head.email?` · <a href="mailto:${esc(g.head.email)}">${esc(g.head.email)}</a>`:""}`:"No head coach"}</p>
      ${g.support?`<button class="btn sm" style="justify-self:start" data-a="supask" data-v="${esc(g.id)}">Manage as support</button>`:""}
      <p class="small muted">${esc(billTxt(g.billing))}. ${esc(pay)}. ${g.onApp} of ${g.members} member${g.members===1?"":"s"} on the app · ${g.coaches} coach${g.coaches===1?"":"es"} · started ${esc(outDay(g.createdAt))} · last active ${esc(dAgo(g.lastSeen))}</p></div>`}).join("")+(many?`<button class="btn" style="justify-self:start" data-a="dashallgyms">Show all ${list.length} gyms</button>`:"")}
const roleTxt=u=>u.role==="coach"?"Coach":u.parent?"Parent":u.kid?"Kid":u.gym?"Student":"On their own";
/* Google Ads conversions: sign-ups from ad clicks go back to Google Ads by themselves (it fetches a file daily: backend/adsfeed.js).
   The file's address, username and password show here after a tap, with the one-time set-up in Google Ads. */
const ADS={feed:null,ask:false};
function dashAds(a){if(!a)return "";const f=ADS.feed,n=a.gym+a.member;
  const line=(l,v)=>`<div class="stack" style="gap:2px"><span class="small muted">${l}</span><div class="row between" style="gap:12px;flex-wrap:nowrap;align-items:center"><code class="small" style="min-width:0;overflow-wrap:anywhere">${esc(v)}</code><button class="linkbtn small" data-a="adscopy" data-v="${esc(v)}">Copy</button></div></div>`;
  return `<section class="panel stack" id="dashads"><div class="row between"><h2 class="label">Google Ads conversions</h2><span class="small muted">${nf(n)} sign-up${n===1?"":"s"} from ads in ${a.days} days</span></div>
    <p class="small">Sign-ups that came from a Google Ads click go back to Google Ads by themselves once a day, so it learns which ads bring gyms (${nf(a.gym)}) and members (${nf(a.member)}). Only the ad's click id and the time are sent: no names or emails.</p>
    ${f?`<div class="stack" style="gap:6px">${line("Address",f.url)}${line("Username",f.user)}${line("Password",f.password)}</div>
    <details class="more"><summary>Set it up in Google Ads (once)</summary><ol class="small stack" style="gap:6px;padding-left:18px">
      <li>Goals › Conversions › New conversion action › Import › <i>CRM, files or other data sources</i> › <i>Track conversions from clicks</i>. Make two, named exactly <b>${esc(f.names.gym)}</b> and <b>${esc(f.names.member)}</b>.</li>
      <li>Goals › Uploads › Schedules › New schedule: source <i>HTTPS</i>, paste the address, username and password above, and pick <i>daily</i>.</li>
      <li>Leave auto-tagging on (Admin › Account settings). It's on unless someone turned it off.</li></ol></details>
    <div class="row"><a class="btn" href="/api/admin/ads-conversions.csv" download>Download the file</a><button class="btn" data-a="adsnew">${ADS.ask?"Sure? Google Ads needs the new one":"New password"}</button></div>`
    :`<button class="btn" style="justify-self:start" data-a="adsshow">Show address and password</button>`}</section>`}
async function adsFeed(fresh){try{ADS.feed=await api("POST","/admin/ads-feed/"+(fresh?"new":"reveal"),{});if(fresh)toast("New password made. Paste it into the schedule in Google Ads.")}catch(e){toast(e.message)}ADS.ask=false;teamRefresh()}
/* ============ TEAM (a tab for the JitsFlow team only) ============ */
/* What needs the team first (each with its one button), three numbers, then Gyms, Sign-ups, Visitors and ads, Outreach and Beta,
   each its own sheet. Two columns on a computer. Support mode (managing a gym as its head coach) starts from a gym in Gyms. */
const isTeamUser=()=>!!(API.me&&API.me.admin&&!API.support&&!API.preview);
const PS_DISPUTES="https://dashboard.paystack.com/#/disputes";
function teamLoad(){if((!DASH.data||Date.now()-DASH.at>60000)&&!DASH.busy)dashLoad();if(!BETA.data&&!BETA.busy){BETA.busy=1;betaLoad().finally(()=>{BETA.busy=0})}}
// Whatever is showing again, after new numbers: the open Team sheet, or the Team page.
function teamRefresh(){const sh=document.getElementById("sheet"),open=sh&&!sh.hidden,k=open&&S.ui.sheet&&S.ui.sheet.k;
  if(k==="team")teamSheet(S.ui.sheet.v,true);else if(k==="psv")psvSheet(S.ui.sheet.id,true);else if(!open&&S.ui.tab==="team")render()}
function dashSheet(){teamRefresh()}
// Needs you: [{t: what, sub: which gym and how much, btn: its one button, more: the full story (Details)}].
function teamNeeds(){TEAM.notes=[];const d=DASH.data,y=(d&&d.system)||{},x=y.paystack||{},pfo=y.payfastOps||{},b=BETA.data,out=[];
  const B=(a,v,l,pri)=>`<button class="btn sm${pri?" primary":""}" data-a="${a}" data-v="${esc(v)}">${l}</button>`,R=(t,sub,btn,more)=>out.push({t,sub,btn,more});
  for(const g of x.toVerify||[])R("Verify payout",`${g.gym} · ${g.bankName} ••${g.last4}`,B("psverifyopen",g.id,"Verify",1));
  for(const v of x.disputes||[])if(v.status==="resolved")R(`Chargeback resolved · ${money(v.cents||0,"ZAR")}`,`${v.gym||"A gym"} · ${v.resolution||"no resolution given"}`,B("psseen","dispute:"+v.id,"Done"));
    else R(`Chargeback · ${money(v.cents||0,"ZAR")}`,`${v.gym||"A gym"}${v.dueAt?` · answer by ${outDay(v.dueAt)}`:""}`,`<a class="btn sm primary" href="${PS_DISPUTES}" target="_blank" rel="noopener">Open</a>`,
      `Paystack reference ${v.reference}. Answer it in Paystack › Disputes with the gym's evidence (the head coach has been asked). It stays here until Paystack resolves it.`);
  for(const r of x.refundsFailed||[])R(`Refund failed · ${money(r.cents,"ZAR")}`,`${r.gym||"A gym"} · ${r.error||"no reason given"}`,B("psseen","refund:"+r.id,"Done"),`Paystack reference ${r.reference}. The head coach has been told.`);
  for(const m of x.moveFailed||[])R(`${m.gym} can't take cards`,`Payout account not moved to live: ${m.error||"no reason given"}`,B("teamgym",m.gym,"Gym"),"JitsFlow tries again every hour. If it keeps failing, ask the head coach to save their bank details again under Gym › Getting paid.");
  for(const o of pfo.failed||[])R("Cancel by hand in PayFast",o.label||"a subscription",B("pfseen","op:"+o.id,"Done"),`JitsFlow tried for a day; PayFast said: ${o.error||"no answer"}.`);
  for(const f of y.payfastFlags||[])R(`Check a ${/^ps-/.test(f.kind)?"Paystack":"PayFast"} payment`,`${f.gym?f.gym+" · ":""}${f.note}`,B("pfseen","flag:"+f.id,"Done"));
  const det=(t,sub,more)=>R(t,sub,null,more);
  for(const g of y.planSync||[])det(`${g.name}'s plan price isn't at PayFast yet`,"Still trying",g.error);
  if((y.payfastBroken||[]).length)det("PayFast needs reconnecting",y.payfastBroken.map(g=>g.name).join(", "),"Their saved keys can't be decrypted; the head coaches have been emailed.");
  if(d&&y.secretOk===false)TEAM.notes.push({t:"JF_SECRET isn't set (optional)",sub:"Set it in Render",more:"Gyms' PayFast keys are sealed with a key made from the database address, which changes with the database password. Set JF_SECRET in Render (a long random value); keys are sealed again with it on the next start."});
  if(y.cardsTestMode&&y.production)det("Plan payments in test mode","PAYFAST_MERCHANT_ID isn't set","Payments go to PayFast's sandbox and no real money moves.");
  if(x.test&&y.production)det("Member card payments in test mode","PAYSTACK_SECRET_KEY is a test key","No real money moves.");
  if(y.ai&&y.ai.paused)det("Reading with AI is paused today","The daily budget is used up","Proofs are kept for coaches to check by hand.");
  if(b){for(const g of b.gyms.filter(g=>g.beta&&g.beta.status==="applied"))R("Beta application",g.name,B("teamsheet","beta","Open"));
    const fb=b.feedback.filter(f=>!f.done).length;if(fb)R(`Beta feedback · ${fb}`,"To read",B("teamsheet","beta","Open"))}
  return out}
function viewTeam(){if(!isTeamUser())return `${header()}<div class="empty">Team tools are for the JitsFlow team.</div>`;teamLoad();
  const d=DASH.data,T=d&&d.totals,ns=d?teamNeeds():[],notes=d?TEAM.notes:[];TEAM.needs=ns.concat(notes);
  const tile=(n,l,k)=>`<button class="mtile" data-a="teamsheet" data-v="${k}"><b>${d?nf(n):"…"}</b><span>${l}</span></button>`;
  const row=(k,l,sub)=>`<button class="navrow" data-a="teamsheet" data-v="${k}"><span><b>${l}</b>${sub?`<span class="small muted">${sub}</span>`:""}</span><span class="chev" aria-hidden="true">›</span></button>`;
  const o=d&&d.outreach,bg=BETA.data?BETA.data.gyms.filter(g=>g.beta&&g.beta.status==="accepted").length:null;
  return `${header()}<div class="stack-lg team"><div class="row between"><h1 style="font-size:34px">Team</h1>${d?`<button class="linkbtn small" data-a="dashload">Updated ${esc(new Date(DASH.at).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"}))} · Refresh</button>`:""}</div>
    <div class="teamgrid"><section class="stack" id="teamneeds" aria-label="Needs you"><h2 class="label">${!d?"Needs you":ns.length?`Needs you · ${ns.length}`:"Needs you"}</h2>
      ${!d?`<p class="small muted">Loading…</p>`:ns.length?`<div class="list needlist">${ns.map((n,i)=>`<div class="needrow"><span class="needic" aria-hidden="true">!</span><span class="needt"><b>${esc(n.t)}</b><span class="small muted">${esc(n.sub||"")}</span></span>${n.btn||`<button class="btn sm" data-a="teamwhy" data-v="${i}">Details</button>`}</div>`).join("")}</div>`
        :`<p class="nothing" id="teamnothing"><span aria-hidden="true">✓</span> Nothing needs you</p>`}</section>
    <div class="stack-lg"><div class="mtiles" id="teamtiles">${tile(d&&d.visitors.today,"visitors today","visitors")}${tile(T&&T.new7,"sign-ups this week","signups")}${tile(T&&T.gyms,`gym${T&&T.gyms===1?"":"s"}`,"gyms")}</div>
    <div class="list navrows" id="teamrows">${row("gyms",`Gyms${d?" · "+nf(d.gyms.length):""}`,"Manage as support from here")}${row("signups","Sign-ups",T?`${nf(T.new7)} this week · ${nf(T.active7)} used the app`:"")}
      ${row("visitors","Visitors and ads",d?`${nf(d.visitors.week)} this week${d.ads?` · ${nf(d.ads.gym+d.ads.member)} from ads`:""}`:"")}${row("outreach","Outreach",o?`${nf(o.sent)} sent · ${nf(o.claimed)} claimed`:"")}${row("beta","Beta",bg!==null?`${nf(bg)} in the beta`:"")}</div>
    ${notes.map((n,j)=>`<p class="small muted teamnote">${esc(n.t)} · <button class="linkbtn small" data-a="teamwhy" data-v="${ns.length+j}">Details</button></p>`).join("")}${d&&d.system&&d.system.ai&&d.system.ai.on?`<p class="small muted">AI today: ${nf(d.system.ai.calls)} of ${nf(d.system.ai.maxCalls)} reads${(d.system.payfastOps||{}).trying?` · ${nf(d.system.payfastOps.trying)} PayFast cancel${d.system.payfastOps.trying===1?"":"s"} being retried`:""}.</p>`:""}</div></div></div>`}
const TEAM={needs:[],notes:[]};
function teamWhy(i){const n=TEAM.needs[+i];if(!n)return;S.ui.sheet={k:"teamwhy"};S.ui.stack=[];openSheet(`${sheetHead("Needs you")}<div class="stack-lg"><h1>${esc(n.t)}</h1><p><b>${esc(n.sub||"")}</b></p>${n.more?`<p>${esc(n.more)}</p>`:""}</div>`)}
const daysSeg=()=>`<div class="seg3" role="group" aria-label="Days shown">${[7,30,90].map(n=>`<button data-a="dashdays" data-v="${n}" aria-pressed="${DASH.days===n}">${n} days</button>`).join("")}</div>`;
// One Team sheet: gyms, sign-ups, visitors and ads, beta. (Outreach has its own.)
function teamSheet(k,keep){if(k==="outreach"){outreachSheet();return}S.ui.sheet={k:"team",v:k};S.ui.stack=[];const d=DASH.data;
  const title={gyms:"Gyms",signups:"Sign-ups",visitors:"Visitors and ads",beta:"Beta"}[k]||"Team";
  if(!d&&k!=="beta"){openSheet(`${sheetHead("Team")}<div class="stack-lg dash"><h1>${title}</h1><p class="small muted">Loading…</p></div>`,keep);teamLoad();return}
  const S7=d?d.series:[],sum=f=>S7.reduce((a,s)=>a+s[f],0),T=d&&d.totals,since=d&&d.countingSince;let body="";
  if(k==="gyms"){const sorts=[["members","Members"],["active","Active"],["seen","Last seen"],["newest","Newest"]];
    body=`${d.gyms.length>3?`<input id="dash-q" type="search" placeholder="Search gyms or head coaches" value="${esc(DASH.q)}" autocomplete="off" aria-label="Search gyms">`:""}
      ${d.gyms.length>1?`<div class="seg4" role="group" aria-label="Sort gyms by">${sorts.map(([s,l])=>`<button data-a="dashsort" data-v="${s}" aria-pressed="${DASH.sort===s}">${l}</button>`).join("")}</div>`:""}
      <div id="dash-gyms" class="dgyms">${dashGyms()}</div>`}
  else if(k==="signups"){const ppl=[[T.active1,"used the app today"],[T.active7,"used the app this week"],[T.active30,"used the app in 30 days"],[T.coaches,"coaches"],[T.members,`students in gyms (${nf(T.membersOnApp)} on the app)`],[T.kids,"kids on a parent's login"],[T.selfStudy,"studying without a gym"],[T.new1,"signed up today"],[T.new30,"signed up in 30 days"]];
    body=`${daysSeg()}<section class="panel stack"><div class="row between"><h2 class="label">Sign-ups</h2><span class="small muted">${nf(sum("students")+sum("coaches"))} in ${d.days} days · ${nf(sum("gyms"))} new gym${sum("gyms")===1?"":"s"}</span></div>
        ${dashChart(S7,[["students","var(--chart)","students"],["coaches","var(--good)","coaches"]],"Sign-ups")}</section>
      <section class="panel stack"><h2 class="label">Newest</h2>${d.recent.length?`<div class="drecent">${d.recent.map((u,i)=>`${i===8?`<details class="drest"><summary class="linkbtn">Show ${d.recent.length-8} more</summary>`:""}<div class="drow"><div class="row between" style="flex-wrap:nowrap"><b class="dgname">${esc(u.name)}</b><span class="small muted" style="white-space:nowrap">${esc(dAgo(u.at))}</span></div>
        <span class="small">${u.email?`<a href="mailto:${esc(u.email)}">${esc(u.email)}</a> · `:""}${roleTxt(u)}${u.gym?` at ${esc(u.gym)}`:""}</span><span class="small muted">From ${esc(u.source.name)}${u.source.paid?" (paid)":""}${u.campaign?`, campaign “${esc(u.campaign)}”`:""}</span></div>`).join("")}${d.recent.length>8?"</details>":""}</div>`:`<p class="small muted">No one has signed up yet.</p>`}</section>
      <section class="panel stack"><h2 class="label">Where sign-ups come from</h2>${dashBars(d.signupSources,{extra:r=>paidPill(r)+`<span class="small muted"> ${[r.students?`${r.students} student${r.students===1?"":"s"}`:"",r.coaches?`${r.coaches} coach${r.coaches===1?"":"es"}`:""].filter(Boolean).join(", ")}</span>`,empty:"No sign-ups in these days."})}</section>
      <section class="panel stack"><h2 class="label">People</h2><div class="dppl">${ppl.map(([n,l])=>`<div><b class="mono">${nf(n)}</b><span>${esc(l)}</span></div>`).join("")}</div></section>`}
  else if(k==="visitors"){const ss=d.seenSince,vNote=!since?"Counting starts with the next visit to the website.":since>d.from?`Counting started on ${dShort(since)}.`:"";
    body=`${daysSeg()}<section class="panel stack"><div class="row between"><h2 class="label">Website visitors</h2><span class="small muted">${nf(sum("visitors"))} in ${d.days} days</span></div>
        ${dashChart(S7,[["visitors","var(--chart)","visitors"]],"Website visitors")}
        ${learnMore(`${nf(sum("views"))} pages viewed · app opened ${nf(sum("appOpens"))} times. ${vNote}`,`${ss?`A visitor counts only when a page opens in front of someone (a tap, a scroll or 8 seconds on screen), so email scanners and robots are left out. Pages were sent to ${nf(sum("sentTo"))} in these days, those included.${ss>d.from?` Before ${dShort(ss)}, every page sent counted.`:""}`:"These count every page sent, including email scanners and robots that pretend to be browsers."} Counted on JitsFlow's own server, without cookies. One phone or computer on one day is one visitor. No addresses are kept; counts are kept for 13 months. Days run on UTC time (they start at 02:00 in South Africa).`)}</section>
      ${dashAds(d.ads)}
      <div class="dgrid"><section class="panel stack"><h2 class="label">Where visitors come from</h2>${dashBars(d.sources,{extra:paidPill,empty:since?"No visitors in these days yet.":"Counting starts with the next visit."})}
        ${d.campaigns.length?`<h3 class="label dsub">Campaigns</h3>${dashBars(d.campaigns,{extra:r=>r.ads?` <span class="pill due">ads</span>`:""})}`:""}</section>
      <section class="panel stack"><h2 class="label">Most viewed pages</h2>${dashBars(d.pages,{name:r=>pageName(r.path),empty:"No pages viewed in these days yet."})}</section>
      <section class="panel stack"><h2 class="label">Countries</h2>${dashBars(d.countries,{name:r=>dCountry(r.code),empty:"No visitors in these days yet."})}</section></div>`}
  else if(k==="beta")body=`<div id="dash-beta" class="dgyms">${betaAdmin()}</div>`;
  openSheet(`${sheetHead("Team")}<div class="stack-lg dash"><h1>${title}</h1>${body}</div>`,keep)}
// Needs you's "Gym" button: the Gyms sheet, searched for that gym.
function teamGym(name){DASH.q=name||"";teamSheet("gyms")}

/* ============ CLAIMING A GYM FROM ITS PREVIEW (/try/<token> → /app/?claimgym=<token>) ============ */
async function claimInit(tok){S.ui.claimGym=tok;
  let j;try{j=await api("GET","/prospects/"+encodeURIComponent(tok))}catch(e){S.ui.claimGym=null;toast(e.message);return}
  if(j.gym.claimed){S.ui.claimGym=null;toast(`${j.gym.name} has been claimed already. If it's yours, sign in.`);if(!API.me){S.ui.authMode="login";authSheet()}return}
  S.ui.claimInfo=j.gym;applyBrand();
  if(!API.me){S.ui.authMode="gym";authSheet()}else if(!API.me.gym)claimSheet();
  else{S.ui.claimGym=null;toast(`You're already in ${API.me.gym.name}. To claim ${j.gym.name}, sign out and start it with another email.`)}}
const claimReady=g=>{const n=[g.classes?`${g.classes} class${g.classes===1?"":"es"}`:"",g.coaches?`${g.coaches} coach${g.coaches===1?"":"es"}`:"",g.prices?`${g.prices} price${g.prices===1?"":"s"}`:""].filter(Boolean);return n.length?n.join(", ").replace(/, ([^,]*)$/," and $1")+" from your website":"your logo and details"};
function claimSheet(){const g=S.ui.claimInfo;if(!g)return;S.ui.sheet={k:"claim"};S.ui.stack=[];
  openSheet(`${sheetHead("Claim your gym")}<div class="stack-lg"><h1>Claim ${esc(g.name)}?</h1><p>You'll be its head coach, with ${esc(claimReady(g))} already in.</p>
    <ul class="pvlist small">${(g.pitch||[]).slice(0,3).map(t=>`<li>${esc(t)}</li>`).join("")}</ul><p class="small">${esc(g.deal||"Free for 3 months.")}</p>${betaTick()}</div>`,false,
    {act:`<button class="btn primary grow" data-a="claimgo">Claim ${esc(g.name)}</button>`})}
// "Also apply for the beta" on the claim: applied for them straight after.
function betaTick(){return `<label class="row small betatick" style="flex-wrap:nowrap;align-items:flex-start"><input type="checkbox" name="beta" id="a-beta" style="margin-top:3px"> <span><b>Also apply for the JitsFlow beta</b>: features built for your gym and reduced or free fees (free for 6 months, then R49/month), in exchange for testing and feedback.</span></label>`}
async function betaAfterClaim(){const w=S.ui.wantBeta;S.ui.wantBeta=null;if(!w||!isHead())return;try{const j=await api("POST","/coach/beta",{action:"apply",note:w.note||""});API.me.gym.beta=j.beta.status;COACH.beta=undefined}catch(e){}}
async function claimGo(el){if(el){el.disabled=true;el.textContent="One moment…"}
  const tick=document.getElementById("a-beta");S.ui.wantBeta=tick&&tick.checked?{note:""}:null;
  try{const tz=(()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone}catch(e){return ""}})();const j=await api("POST","/me/claim-gym",{token:S.ui.claimGym,timezone:tz});
    pvExit();S.ui.claimGym=null;S.ui.claimInfo=null;API.me=j.me;hideSheet();coachGo("home");jfTrack("claim_gym",{});await betaAfterClaim();setTimeout(welcomeSheet,250)}
  catch(e){toast(e.message);if(el){el.disabled=false;el.textContent="Claim gym"}}}

/* ============ THE PREVIEW OF A GYM OUTREACH BUILT (the email's link: /app/?gym=<token>) ============ */
/* The owner opens the real app as their gym's head coach would see it: Home, Schedule with their classes, Members, Money with
   their plans, Gym. Nothing is saved: the server lets the link read that one gym and refuses every change ("Claim your gym first"),
   and here every change (a form, a copy or share, a payment) opens the claim instead. The bar at the top claims it in one step.
   Nothing about the preview is kept on the phone: no account data is synced, and the visitor's own progress stays as it was. */
const PV_FREE=/^\/(auth\/|me\/claim-gym$|prospects\/)/; // calls that are about the visitor, not the preview
const PV_BLOCK=new Set(["copy","rotate","signout","signoutall","billcancel","delacct","gymdel","billcard","mytrain","solocoach","plansfromrates","attendall","outopen","dashopen","pfremove","pftest","contacts","pickcontacts"]);
async function previewInit(tok){
  let g;try{g=(await api("GET","/prospects/"+encodeURIComponent(tok))).gym}catch(e){toast(e.message);return}
  if(g.claimed){toast(`${g.name} has been claimed already. If it's yours, sign in.`);if(!API.me){S.ui.authMode="login";authSheet()}return}
  if(!g.built)return claimInit(tok); // not built yet (its website is still being read): claim it straight away
  API.real=API.me;API.preview={token:tok,info:g};S.ui.claimGym=tok;S.ui.claimInfo=g;
  try{API.me=(await api("GET","/me")).me}catch(e){pvExit();toast(e.message);return}
  COACH.view="home";hideSheet();go("coach-home",true);
  // A view counts like the old preview page's: once it's on screen for a moment (never the team's own, robots or the same person again).
  const beacon=()=>{if(document.visibilityState!=="visible"||!API.preview||API.preview.counted)return;API.preview.counted=1;
    fetch(`/try/${encodeURIComponent(tok)}/view`,{method:"POST",headers:{"x-jf":"1"},credentials:"same-origin",keepalive:true}).catch(()=>{})};
  setTimeout(beacon,1500);document.addEventListener("visibilitychange",()=>setTimeout(beacon,1500));
}
// Out of the preview (claimed, or signed in): what it loaded goes, so the real gym loads fresh.
function pvExit(){if(!API.preview)return;API.preview=null;API.me=API.real||null;API.real=null;GYM.data=null;API.notices=undefined;API.comps=null;API.classes=null;
  COACH.roster=COACH.classes=COACH.payments=COACH.insights=COACH.money=null;COACH.packs=COACH.payInfo=COACH.pf=COACH.bill=COACH.beta=COACH.imp=undefined;}
// A change in the preview: the claim (only straight after a tap, so a background refresh never pops it up).
function pvAsk(){const ua=navigator.userActivation;if(!ua||ua.isActive)previewClaim()}
// The JitsFlow team opening a gym's link ("Open their gym"): a look only. Only the owner can claim it (the server refuses the team too).
const pvTeam=()=>!!(API.preview&&API.real&&API.real.admin);
function previewClaim(){if(!API.preview)return;const g=API.preview.info,r=API.real;
  if(pvTeam())return toast("Team preview: only the owner can claim this gym. Nothing here can be changed.");
  if(r&&!r.gym)return claimSheet();
  if(r&&r.gym){S.ui.sheet={k:"claim"};S.ui.stack=[];return openSheet(`${sheetHead("Claim your gym")}<div class="stack-lg"><h1>Claim ${esc(g.name)}</h1><p>You're signed in as <b>${esc(r.name)}</b>, who's in ${esc(r.gym.name)}. To claim ${esc(g.name)}, sign out and claim it with the gym's own email.</p></div>`,false,{act:`<button class="btn primary grow" data-a="pvsignout">Sign out and claim</button>`})}
  S.ui.authMode="gym";authSheet()}
function pvBar(){const p=API.preview;if(!p)return "";const g=p.info;
  if(pvTeam())return `<div class="pvbar team" id="pvbar" role="region" aria-label="Team preview of ${esc(g.name)}"><span><b>Team preview</b> — only the owner can claim ${esc(g.name)}.</span></div>`;
  return `<div class="pvbar" id="pvbar" role="region" aria-label="Preview of ${esc(g.name)}"><span>This is <b>${esc(g.name)}</b>, built from your website.</span><button class="btn primary sm" data-a="pvclaim">Claim it free →</button></div>`}
// Home's first card in the preview: what JitsFlow does for them, in short.
function pvHome(){const p=API.preview;if(!p)return "";const g=p.info;
  return `<section class="panel stack pvcard"><h2 class="label">Your gym, already set up</h2><p><b>Run ${esc(g.name)} from your phone</b>: less admin for you, and room to grow. ${esc(claimReady(g).replace(/^./,c=>c.toUpperCase()))} ${g.classes+g.coaches+g.prices>1?"are":"is"} in already.</p>
    <ul class="pvlist">${(g.pitch||[]).slice(0,3).map(t=>`<li>${esc(t)}</li>`).join("")}</ul>
    <p class="small"><b>No obligation.</b> ${esc(g.deal||"")}</p>${pvTeam()?`<p class="small muted">Team preview: only the owner can claim it.</p>`:`<button class="btn primary" data-a="pvclaim">Claim ${esc(g.name)} free</button>`}
    <p class="small muted">Look around: this is your real gym, ready to go. Nothing you tap here changes anything until it's yours.</p></section>`}
document.addEventListener("click",e=>{if(!API.preview)return;const el=e.target.closest("[data-a],[data-wa],a.wa,a[href*='wa.me'],input[type=file],label");if(!el)return;
  if(el.matches("label")&&!el.querySelector("input[type=file]"))return;
  if(el.dataset.a&&!PV_BLOCK.has(el.dataset.a)&&!el.matches("[data-wa]"))return;
  e.preventDefault();e.stopImmediatePropagation();previewClaim()},true);
document.addEventListener("submit",e=>{if(!API.preview||e.target.id==="authform")return;e.preventDefault();e.stopImmediatePropagation();previewClaim()},true);

/* ============ SUPPORT MODE (the JitsFlow team helping a gym, as its head coach) ============ */
/* The team starts it from the dashboard's gym list (Manage as support). The server then runs this phone's requests as the gym's
   head coach (it keeps who is really there, and logs every change) until Exit or 2 hours. The app shows the gym exactly as its head
   coach sees it, with an amber bar on every screen. Every request says it's support mode (x-jf-support), so a change never runs as
   the team member's own account after it ends. Nothing is synced to or from the phone: the owner's own training stays theirs.
   What support can't do (bank details, payouts, refunds, the owner's login, the gym's ownership and plan) is refused by the server;
   here those buttons are switched off with the reason, before anyone taps them. */
const SUP_NO="Support can't change this. Ask the owner.";
const SUP_A=new Set(["billcard","billcancel","pfremove","pftest","psedit","refundask","refundyes","refunddismiss","headask","gymdel","signout","signoutall","delacct","leavegym","verifysend","betaopen","betaleave","betafb","popnewaddr","famswitch","kidclaim","astok","astsay","mytrain","supend"]);
const SUP_F=new Set(["bankform","pfform","psform","delform","gymdelform","phoneform","joinform","kidform","kidsform","betaform","fbform","astform"]);
const supLeft=()=>{const s=API.support;if(!s)return 0;return Math.max(0,new Date(s.endsAt)-Date.now())};
const supLeftTxt=()=>{const m=Math.ceil(supLeft()/60000);if(m<=0)return "time's up";const h=Math.floor(m/60),r=m%60;return (h?`${h} h ${r?r+" min":""}`:`${r} min`).trim()+" left"};
function supStart(){const s=API.support;if(!s)return;let bar=document.getElementById("supbar");
  if(!bar){bar=document.createElement("div");bar.id="supbar";bar.className="supbar";bar.setAttribute("role","region");document.body.insertBefore(bar,document.getElementById("app"))}
  bar.setAttribute("aria-label",`Support mode for ${s.gym}`);
  bar.innerHTML=`<div class="wrap"><span class="suptxt">Managing <b>${esc(s.gym)}</b> as JitsFlow support · <span id="suptime">${esc(supLeftTxt())}</span></span><button class="btn sm" data-a="supexit">Exit</button></div>`;
  document.documentElement.classList.add("support");
  clearInterval(supStart._t);supStart._t=setInterval(()=>{const t=document.getElementById("suptime");if(t)t.textContent=supLeftTxt();if(supLeft()<=0){clearInterval(supStart._t);api("GET","/me").catch(()=>{})}},20000);
  if(!supStart._mo){supStart._mo=new MutationObserver(()=>{if(!supStart._q){supStart._q=1;requestAnimationFrame(()=>{supStart._q=0;supGuard()})}});supStart._mo.observe(document.body,{childList:true,subtree:true})}
  supGuard()}
// Guarded buttons and forms: switched off (dimmed), with the reason once per card, under its title (the server refuses them anyway).
function supGuard(){if(!API.support)return;
  const note=el=>{const box=el.closest("details,.panel,.sheet .wrap,section")||el.parentElement;if(!box||box.querySelector(":scope > .supnote"))return;
    const h=box.tagName==="DETAILS"?box.querySelector(":scope > summary"):box.querySelector(":scope > h2.label,:scope > .row > h2.label");const html=`<p class="supnote small" role="note">${SUP_NO}</p>`;
    if(h)(h.parentElement===box?h:h.parentElement).insertAdjacentHTML("afterend",html);else box.insertAdjacentHTML("afterbegin",html)};
  const off=x=>{x.disabled=true;x.dataset.sup="1";x.setAttribute("aria-disabled","true");x.title=SUP_NO};
  document.querySelectorAll("[data-a]").forEach(el=>{if(!SUP_A.has(el.dataset.a)||el.dataset.sup||el.closest("#supbar"))return;off(el);note(el)});
  SUP_F.forEach(id=>{const f=document.getElementById(id);if(!f||f.dataset.sup)return;f.dataset.sup="1";f.querySelectorAll("input,select,textarea,button").forEach(off);
    const sub=document.querySelector(`[form="${id}"]`);if(sub)off(sub);note(f)})}
// Just in case something guarded is reached another way (a keyboard, an old screen): it says why instead.
document.addEventListener("click",e=>{if(!API.support)return;const el=e.target.closest("[data-a]");if(!el||!SUP_A.has(el.dataset.a)||el.closest("#supbar"))return;e.preventDefault();e.stopImmediatePropagation();toast(SUP_NO)},true);
document.addEventListener("submit",e=>{if(!API.support||!SUP_F.has(e.target.id))return;e.preventDefault();e.stopImmediatePropagation();toast(SUP_NO)},true);
// Support ended (Exit, 2 hours, or signed out elsewhere): back to their own app, on the dashboard.
function supEnded(msg){if(supEnded._d)return;supEnded._d=1;API.support=null;clearInterval(supStart._t);toast(msg||"Support mode has ended.");setTimeout(()=>location.replace("/app/?dash=1"),1400)}
async function supExit(el){if(el){el.disabled=true;el.textContent="Exiting…"}
  try{await api("POST","/admin/support/exit",{})}catch(e){}supEnded._d=1;API.support=null;location.replace("/app/?dash=1")}
// The dashboard's gym list: "Manage as support", asked once (the owner gets an email, and everything is logged).
function supAsk(id){const g=((DASH.data||{}).gyms||[]).find(x=>x.id===id);if(!g)return;S.ui.sheet={k:"supask"};S.ui.stack=[];
  openSheet(`${sheetHead("JitsFlow team")}<div class="stack-lg"><h1>Manage ${esc(g.name)}?</h1><p>You'll see and change ${esc(g.name)} as its head coach${g.head?`, ${esc(g.head.name)}`:""}, for up to 2 hours.</p>
    <ul class="pvlist small"><li>${g.head?esc(first(g.head.name)):"The head coach"} gets an email that you're helping, and sees every change you make.</li><li>You can't change bank details, payouts or PayFast, refund, change their login, hand over or delete the gym, or change their JitsFlow plan.</li></ul></div>`,false,
    {act:`<button class="btn primary grow" data-a="supgo" data-v="${esc(id)}">Manage as support</button>`})}
async function supGo(id,el){if(el){el.disabled=true;el.textContent="One moment…"}
  try{await api("POST",`/admin/gyms/${encodeURIComponent(id)}/support`,{});location.replace("/app/?support=1#coach-home")}catch(e){toast(e.message);if(el){el.disabled=false;el.textContent="Manage as support"}}}
// The head coach's Gym tab: who from JitsFlow support opened the gym, when, and what they changed.
const SUPP={data:undefined};
function supportPanel(){if(!isHead())return "";
  if(SUPP.data===undefined){SUPP.data=null;api("GET","/coach/support").then(j=>{SUPP.data=j;coachRedraw()}).catch(()=>{SUPP.data=undefined})}
  const ss=(SUPP.data&&SUPP.data.sessions)||[];
  const when=d=>{try{return new Date(d).toLocaleString(undefined,{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}catch(e){return d}};
  const tm=d=>{try{return new Date(d).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}catch(e){return ""}};
  return `<section class="panel stack" id="supportacc"><h2 class="label">Support access</h2>
    <p class="small">JitsFlow support can open your gym to help when needed. You get an email each time, and every change shows here.</p>
    ${!SUPP.data?`<p class="small muted">Loading…</p>`:!ss.length?`<p class="small muted">No support sessions yet.</p>`:`<div class="list supsess">${ss.map(x=>`<div class="supitem"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><span><b>${esc(when(x.startedAt))}</b><br><span class="small">${esc(x.who)}${x.email?` · ${esc(x.email)}`:""}</span></span>${x.live?`<span class="pill due">On now</span>`:""}</div>
      ${x.changes.length?supChanges(x.changes,tm):`<p class="small muted">No changes.</p>`}
      ${x.live?`<button class="linkbtn small" data-a="supend" style="justify-self:start">End support access now</button>`:""}</div>`).join("")}</div>`}
    <p class="small muted">Questions? Write to support@jitsflow.com.</p></section>`}
// A session's changes, oldest first: the first 8, the rest one tap away.
function supChanges(cs,tm){const li=c=>`<li${c.blocked?' class="muted"':""}><span class="mono muted">${esc(tm(c.at))}</span> ${esc(c.summary)}</li>`;
  return `<ul class="small suplist">${cs.slice(0,8).map(li).join("")}</ul>${cs.length>8?`<details class="more"><summary class="small">Show ${cs.length-8} more</summary><ul class="small suplist">${cs.slice(8).map(li).join("")}</ul></details>`:""}`}
async function supEnd(){try{const j=await api("POST","/coach/support/end",{});SUPP.data=undefined;render();toast(j.ended?"Support access ended.":"Support had already finished.")}catch(e){toast(e.message)}}

/* ============ THE BETA ("FOUNDING GYMS") ============ */
// Head coach, in the Gym tab: apply in one tap (with what they'd want built), see where it stands, send feedback once in.
function betaPanel(){if(!isHead())return "";
  if(COACH.beta===undefined){COACH.beta=null;api("GET","/coach/beta").then(j=>{COACH.beta=j;if(S.ui.tab==="coach")render()}).catch(()=>{})}
  const B=COACH.beta;if(!B)return "";const b=B.beta||{},st=b.status;
  const pill=st==="accepted"?`<span class="pill ok">Beta</span>`:st==="applied"?`<span class="pill due">Applied</span>`:st==="declined"?`<span class="pill plain">Not this round</span>`:"";
  const head=`<div class="row between"><h2 class="label">JitsFlow beta</h2>${pill}</div>`;
  if(st==="accepted")return `<section class="panel stack betacard" id="betacard">${head}<p><b>You're in the beta.</b> ${esc(String(b.line||"").replace(/^Beta: (\w)/,(m,c)=>c.toUpperCase()))}.</p>
    ${(b.features||[]).length?`<p class="small">Switched on for ${esc(API.me.gym.name)}: ${b.features.map(f=>`<span class="pill plain">${esc(f)}</span>`).join(" ")}</p>`:""}
    <p class="small">Use it with your members and tell us what works and what doesn't. A short check-in comes once a month.</p>
    <div class="row"><button class="btn primary" data-a="betafb">Send feedback</button><button class="linkbtn small" data-a="betaleave">${S.ui.betaLeave?"Tap again to leave the beta":"Leave the beta"}</button></div></section>`;
  if(st==="applied")return `<section class="panel stack betacard" id="betacard">${head}<p>Thanks for applying. We read every application and reply within a few days.</p>${b.note?`<p class="small muted">You'd want: ${esc(b.note)}</p>`:""}</section>`;
  if(st==="declined")return `<section class="panel stack betacard" id="betacard">${head}<p class="small">Not this round: the beta is full for now. Thanks for applying. We'll tell you when there's room.</p></section>`;
  return `<form id="betaform" class="panel stack betacard" novalidate>${head}<p><b>Join the JitsFlow beta</b>: get features built for your gym and reduced or free fees in exchange for testing and feedback.</p>
    <p class="small">The deal: ${esc(B.deal)}. You use JitsFlow with your members and answer a short monthly check-in.</p>
    <label class="f">What would you want built? (optional)<textarea name="note" rows="2" maxlength="1000" placeholder="Grading sheets, a check-in kiosk, family discounts…"></textarea></label>
    <button class="btn primary" style="justify-self:start" type="submit">Apply for the beta</button></form>`}
async function betaApply(f){const note=f?(f.querySelector("[name=note]")||{}).value||"":"";
  try{const j=await api("POST","/coach/beta",{action:"apply",note});COACH.beta=Object.assign(COACH.beta||{},{beta:j.beta});API.me.gym.beta=j.beta.status;toast("Applied. We'll be in touch soon.");render()}catch(e){toast(e.message)}}
async function betaLeave(){if(!S.ui.betaLeave){S.ui.betaLeave=true;render();return}S.ui.betaLeave=false;
  try{await api("POST","/coach/beta",{action:"leave"});COACH.beta=undefined;API.me.gym.beta="left";API.me.gym.features=[];COACH.bill=undefined;toast("You've left the beta.");render()}catch(e){toast(e.message)}}
function fbSheet(){S.ui.sheet={k:"betafb"};S.ui.stack=[];S.ui.fbShot=null;
  openSheet(`${sheetHead("JitsFlow beta")}<div class="stack-lg"><h1>Send feedback</h1><p class="muted">What works, what doesn't, what you'd want next. It goes straight to the JitsFlow team.</p>
    <form id="fbform" class="stack" novalidate><label class="f">Your feedback<textarea id="fb-text" name="text" rows="5" maxlength="4000" placeholder="Paste a screenshot here too, if it helps."></textarea></label>
    <div class="row"><label class="btn" for="fb-file">Add a screenshot</label><input id="fb-file" type="file" accept="image/*" hidden><span class="small muted" id="fb-shot">No screenshot</span></div></form></div>`,false,
    {act:`<button class="btn primary grow" type="submit" form="fbform">Send feedback</button>`})}
async function fbPick(file){if(!file||!/^image\//.test(file.type)){toast("Add a picture (a screenshot).");return}
  try{S.ui.fbShot=await fileToProof(file);const s=document.getElementById("fb-shot");if(s)s.textContent="Screenshot added: "+(file.name||"pasted")}catch(e){toast(e.message)}}
document.addEventListener("change",e=>{if(e.target.id==="fb-file"&&e.target.files[0])fbPick(e.target.files[0])});
document.addEventListener("paste",e=>{if(!(S.ui.sheet&&S.ui.sheet.k==="betafb"))return;const f=[...((e.clipboardData&&e.clipboardData.files)||[])].find(x=>/^image\//.test(x.type));if(f){e.preventDefault();fbPick(f)}});
async function fbSend(f){const text=(f.querySelector("[name=text]")||{}).value||"";if(!text.trim()&&!S.ui.fbShot){toast("Write what you'd like us to know.");return}
  try{await api("POST","/coach/beta/feedback",{text,...(S.ui.fbShot?{file:{data:S.ui.fbShot.data,name:S.ui.fbShot.name}}:{})},formKey(f));S.ui.fbShot=null;closeSheet();toast("Thanks! The JitsFlow team has it.")}catch(e){toast(e.message)}}

/* ============ THE TEAM'S BETA SECTION (dashboard) ============ */
const BETA={data:null,open:null};
async function betaLoad(){try{BETA.data=await api("GET","/admin/beta")}catch(e){toast(e.message)}const el=document.getElementById("dash-beta");if(el)el.innerHTML=betaAdmin();else teamRefresh()}
const BSTAT={applied:["due","Applied"],accepted:["ok","In the beta"],declined:["plain","Declined"],left:["bad","Left"]};
function betaAdmin(){const d=BETA.data;if(!d)return `<p class="small muted">Loading…</p>`;
  const gyms=d.gyms,fb=d.feedback,dd=d.defaults,open=fb.filter(x=>!x.done).length;
  const row=g=>{const b=g.beta||{},s=BSTAT[b.status]||["plain",b.status||""],ed=BETA.open===g.id;
    return `<div class="dgym betarow" data-g="${esc(g.id)}"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><b class="dgname">${esc(g.name)}</b><span class="pill ${s[0]}">${esc(s[1])}</span></div>
      <p class="small">${g.head?`${esc(g.head.name)} · <a href="mailto:${esc(g.head.email)}">${esc(g.head.email)}</a> · `:""}${g.members} member${g.members===1?"":"s"} · ${g.active7} active this week · ${g.classes7} classes last week</p>
      ${b.note?`<p class="small">Wants: ${esc(b.note)}</p>`:""}${b.line?`<p class="small"><b>${esc(b.line)}</b></p>`:""}
      ${(b.features||[]).length?`<p class="small">Features: ${b.features.map(f=>`<span class="pill plain">${esc(f)}</span>`).join(" ")}</p>`:""}${b.adminNote?`<p class="small muted">Note: ${esc(b.adminNote)}</p>`:""}
      ${ed?`<form id="betaadm" class="stack" data-g="${esc(g.id)}" novalidate>
        <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="small"><b>Fee while in the beta</b></legend>
        <label class="row small radrow"><input type="radio" name="fee" value="default" checked> Default: free for ${dd.freeMonths} months, then ${money(dd.afterCents,"ZAR")}/month</label>
        <label class="row small radrow"><input type="radio" name="fee" value="0"> Free for as long as they're in the beta</label>
        <label class="row small radrow"><input type="radio" name="fee" value="4900"> ${money(4900,"ZAR")}/month</label>
        <label class="row small radrow"><input type="radio" name="fee" value="custom"> Custom: <input name="amount" type="number" inputmode="decimal" min="0" step="1" placeholder="Rand a month" style="width:120px"></label>
        <label class="f">Until (optional)<input name="until" type="date"></label></fieldset>
        <label class="f">Features switched on (comma separated)<input name="features" value="${esc((b.features||[]).join(", "))}" autocapitalize="none" placeholder="kiosk, grading-sheets"></label>
        <label class="f">Team note<input name="adminNote" value="${esc(b.adminNote||"")}"></label>
        <div class="row">${b.status==="accepted"?`<button class="btn primary" type="submit" data-v="fee">Save</button>`:`<button class="btn primary" type="submit" data-v="accept">Accept</button>`}<button class="btn" type="button" data-a="betaclose">Cancel</button></div></form>`
      :`<div class="row">${b.status!=="accepted"?`<button class="btn primary sm" data-a="betaopen" data-v="${esc(g.id)}">Accept…</button>`:`<button class="btn sm" data-a="betaopen" data-v="${esc(g.id)}">Fee and features</button>`}${b.status==="applied"?`<button class="btn sm" data-a="betaset" data-v="${esc(g.id)}:decline">Decline</button>`:""}${b.status==="accepted"?`<button class="btn sm danger" data-a="betaset" data-v="${esc(g.id)}:remove">Remove</button>`:""}</div>`}</div>`};
  return `${gyms.length?gyms.map(row).join(""):`<p class="small muted">No gym has applied yet. Head coaches apply from the Gym tab.</p>`}
    <h3 class="label dsub">Feedback${open?` · ${open} to read`:""}</h3>${fb.length?fb.map(x=>`<div class="drow fbrow${x.done?" done":""}"><div class="row between" style="flex-wrap:nowrap"><b class="dgname">${esc(x.gym)}</b><span class="small muted" style="white-space:nowrap">${esc(dAgo(x.at))}</span></div>
      <span class="small" style="white-space:pre-wrap">${esc(x.text)}</span>${x.shot?`<a class="small" href="/api/admin/feedback/${esc(x.id)}/shot" target="_blank" rel="noopener">Open screenshot</a>`:""}
      <span class="small muted">${esc(x.who||"")}${x.email?` · ${esc(x.email)}`:""}</span><button class="btn sm" style="justify-self:start" data-a="fbdone" data-v="${esc(x.id)}:${x.done?"0":"1"}">${x.done?"Mark not done":"Mark done"}</button></div>`).join(""):`<p class="small muted">No feedback yet.</p>`}`}
async function betaAdminSave(f,action){const g=f.dataset.g,v=n=>(f.querySelector(`[name="${n}"]`)||{}).value||"",fee=(f.querySelector("[name=fee]:checked")||{}).value||"default";
  const body={action,features:v("features"),adminNote:v("adminNote")};
  if(fee!=="default"){body.feeCents=fee==="custom"?Math.round(Number(v("amount"))*100):Number(fee);if(fee==="custom"&&!(Number(v("amount"))>=0&&v("amount")!=="")){toast("Type the monthly amount in rand.");return}if(v("until"))body.feeUntil=v("until")}
  try{await api("PATCH",`/admin/gyms/${g}/beta`,body);BETA.open=null;toast(action==="accept"?"Accepted. They'll see it in their Gym tab.":"Saved.");await betaLoad()}catch(e){toast(e.message)}}
async function betaSet(v){const [g,action]=String(v).split(":");try{await api("PATCH",`/admin/gyms/${g}/beta`,{action});toast(action==="decline"?"Declined.":"Removed from the beta.");await betaLoad()}catch(e){toast(e.message)}}
async function fbDone(v){const [id,d]=String(v).split(":");try{await api("POST",`/admin/feedback/${id}/done`,{done:d==="1"});await betaLoad()}catch(e){toast(e.message)}}

// Actions and forms added here (app.html's click and submit handlers pass on what they don't know).
function moreAct(a,v,el){switch(a){
  case "pvclaim": previewClaim();break;
  case "pvsignout": (async()=>{try{await fetch("/api/auth/logout",{method:"POST",headers:{"content-type":"application/json","x-jf":"1"},credentials:"same-origin",body:"{}"})}catch(e){}API.real=null;wipeLocal();previewClaim()})();break;
  case "betafb": fbSheet();break;
  case "betaleave": betaLeave();break;
  case "betaopen": BETA.open=v;{const el2=document.getElementById("dash-beta");if(el2)el2.innerHTML=betaAdmin()}break;
  case "betaclose": BETA.open=null;{const el2=document.getElementById("dash-beta");if(el2)el2.innerHTML=betaAdmin()}break;
  case "betaset": betaSet(v);break;
  case "fbdone": fbDone(v);break;
  case "outbuild": outAct("outbuild");break;
  case "outgymdel": outAct("outgymdel");break;
  case "outunclaim": outAct("outunclaim");break;
  case "verifysend": verifySend();break;
  case "pfseen": (async()=>{const [k,id]=String(v).split(":");try{await api("POST",`/admin/payfast/${k}/${id}/seen`,{});await dashLoad()}catch(e){toast(e.message)}})();break;
  case "astok": astConfirm(v,true);break;
  case "astno": astConfirm(v,false);break;
  case "signoutall": (async()=>{try{const j=await api("POST","/me/sessions/end",{});toast(j.ended?`Signed out on ${j.ended} other device${j.ended===1?"":"s"}. You're still signed in here.`:"You weren't signed in anywhere else.")}catch(e){toast(e.message)}})();break;
  case "billcancel": confirmSheet("Cancel your JitsFlow plan?","PayFast won't charge your card again. JitsFlow keeps working, and you can add a card again any time.",["billcancelyes",""],"Cancel plan");break;
  case "billcancelyes": (async()=>{try{await api("DELETE","/coach/billing");hideSheet();COACH.bill=undefined;render();if(S.ui.tab==="coach"&&isHead())gymSec("plan");toast("Your plan is cancelled. Your card won't be charged again.")}catch(e){toast(e.message)}})();break;
}}
const MORE_FORMS=["betaform","fbform","betaadm","reassignform"];
async function moreForm(fid,f,submitter){
  if(fid==="betaform")return betaApply(f);
  if(fid==="fbform")return fbSend(f);
  if(fid==="betaadm")return betaAdminSave(f,(submitter&&submitter.dataset.v)||"accept");
  if(fid==="reassignform")return outAct("outreassign",f);
}
