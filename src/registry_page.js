/**
 * The registry page on the website (/registry): the items as cards with their progress,
 * the giving dialog, and the thank-you when Stripe sends a guest back. Part of the
 * coded website (src/website.js), in its look. The data comes from registryForPage
 * (src/registry.js): totals only, never who gave.
 */

const escapeHtml = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (c) => {
  const v = (Number(c) || 0) / 100;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

const svg = (paths) => `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
// Line icons for the items, one per choice in ICONS (src/registry.js).
export const ICON_SVG = {
  plane: svg(`<path d="M10.5 13.5 3 11l1.5-1.5 8 1 4-4c1-1 2.6-1.3 3.2-.7s.3 2.2-.7 3.2l-4 4 1 8L14.5 22 12 14.5"/><path d="M6 17l-2 .5L3 16.5"/>`),
  hotel: svg(`<path d="M3 19V7"/><path d="M3 15h18v4"/><path d="M21 15v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.5" r="1.8"/>`),
  dinner: svg(`<path d="M6 3v7a2 2 0 0 0 2 2v9"/><path d="M10 3v7a2 2 0 0 1-2 2"/><path d="M8 3v5"/><path d="M17 21V3c-2 1.5-3 4-3 7h3"/>`),
  drinks: svg(`<path d="M5 4h10l-5 7z"/><path d="M10 11v8"/><path d="M7 19h6"/><circle cx="17.5" cy="6.5" r="2.5"/>`),
  beach: svg(`<path d="M12 21V10"/><path d="M4 10a8 8 0 0 1 16 0z"/><path d="M3 21h18"/><path d="M12 2v2"/>`),
  boat: svg(`<path d="M3 16h18l-2.5 4h-13z"/><path d="M12 3v13"/><path d="M12 4l6 9h-6"/><path d="M12 7l-5 6h5"/>`),
  car: svg(`<path d="M5 16V12l2-5h10l2 5v4"/><path d="M3 16h18v2H3z"/><circle cx="7.5" cy="13" r=".8"/><circle cx="16.5" cy="13" r=".8"/><path d="M6 18v2M18 18v2"/>`),
  camera: svg(`<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>`),
  spa: svg(`<path d="M12 20c-4 0-8-3-8-8 3 0 6 1.5 8 4 2-2.5 5-4 8-4 0 5-4 8-8 8z"/><path d="M12 16c-1.5-2-1.5-6 0-10 1.5 4 1.5 8 0 10z"/>`),
  ticket: svg(`<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4 2 2 0 0 0 0-4V6H3z"/><path d="M14 6v12" stroke-dasharray="2 2"/>`),
  heart: svg(`<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>`),
  gift: svg(`<path d="M4 11h16v9H4z"/><path d="M3 7h18v4H3z"/><path d="M12 7v13"/><path d="M12 7C10 3 6.5 4 7.5 6s4.5 1 4.5 1zM12 7c2-4 5.5-3 4.5-1S12 7 12 7z"/>`),
};

export const REGISTRY_CSS = `
.reg-head{padding:120px 0 0;text-align:center}
.reg-head h1{margin:0;font:400 30px/1.4 var(--display);letter-spacing:4px;text-transform:uppercase}
.reg-head p{width:min(640px,100%);margin:20px auto 0}
.reg-note{width:min(640px,100%);margin:28px auto 0;padding:12px 16px;border:1px solid var(--line);border-radius:10px;text-align:center;font:14px/1.5 var(--sans)}
.reg-grid{list-style:none;margin:56px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.reg-card{display:flex;flex-direction:column;align-items:center;text-align:center;padding:30px 22px 26px;background:#FBF8F4;border:1px solid var(--line);border-radius:16px}
.reg-card .ic{width:60px;height:60px;border-radius:50%;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--ink)}
.reg-card h2{margin:16px 0 0;font:400 18px/1.45 var(--display);letter-spacing:3px;text-transform:uppercase}
.reg-card .desc{margin:10px 0 0;font-size:14.5px;line-height:1.6}
.reg-card .price{margin:12px 0 0;font-size:14.5px;font-style:italic}
.reg-card .grow{flex:1}
.reg-bar{width:100%;height:8px;margin:20px 0 0;border-radius:99px;background:#EADCD2;overflow:hidden}
.reg-bar span{display:block;height:100%;border-radius:99px;background:var(--accent)}
.reg-sums{margin:8px 0 0;font:13.5px/1.4 var(--sans)}
.reg-sums b{font-weight:600}
.reg-give{display:inline-flex;align-items:center;justify-content:center;min-width:160px;height:46px;margin:20px 0 0;padding:0 24px;border:0;border-radius:4px;background:var(--button);color:#fff;font:600 16px/1 var(--serif);cursor:pointer}
.reg-give:hover{filter:brightness(1.08)}
.reg-give:disabled{opacity:.5;cursor:default;filter:none}
.reg-full{margin:20px 0 0;padding:10px 18px;border-radius:999px;background:#EFE4DC;font:600 13.5px/1.3 var(--sans)}
.give-dlg{width:min(480px,calc(100% - 24px));max-height:calc(100% - 24px);padding:0;border:0;border-radius:16px;background:var(--bg);color:var(--ink);box-shadow:0 20px 60px rgba(40,28,25,.3)}
.give-dlg::backdrop{background:rgba(40,28,25,.55)}
.give-dlg form{padding:28px 28px 24px;font:15px/1.5 var(--sans)}
.give-dlg .x{position:absolute;top:10px;right:10px;width:40px;height:40px;border:0;border-radius:50%;background:none;color:var(--ink);cursor:pointer;display:flex;align-items:center;justify-content:center}
.give-dlg .x:hover{background:rgba(137,100,92,.12)}
.give-dlg h2{margin:0 36px 0 0;font:400 20px/1.4 var(--display);letter-spacing:3px;text-transform:uppercase}
.give-dlg .lead{margin:6px 0 0;font:15px/1.5 var(--serif)}
.give-dlg fieldset{border:0;margin:18px 0 0;padding:0}
.give-dlg legend,.give-dlg label.lbl{display:block;margin:0 0 6px;font-weight:600;font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips button{min-width:72px;height:42px;padding:0 14px;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--ink);font:600 15px/1 var(--sans);cursor:pointer}
.chips button[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:#fff}
.chips button:disabled{opacity:.4;cursor:default}
.dollar{position:relative;margin:10px 0 0}
.dollar span{position:absolute;left:12px;top:50%;transform:translateY(-50%);font-weight:600}
.dollar input{padding-left:26px !important}
.give-dlg input[type=text],.give-dlg input[type=email],.give-dlg input[inputmode],.give-dlg textarea{width:100%;height:44px;padding:0 12px;border:1px solid var(--line);border-radius:8px;background:#fff;color:#3c2c28;font:16px/1.3 var(--sans)}
.give-dlg textarea{height:76px;padding:10px 12px;resize:vertical}
.give-dlg .row2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0 0}
.give-dlg .one{margin:14px 0 0}
.give-dlg .cap{margin:8px 0 0;font-size:13px;opacity:.85}
.qty{display:flex;align-items:center;gap:12px}
.qty button{width:42px;height:42px;border:1px solid var(--line);border-radius:50%;background:#fff;color:var(--ink);font:600 20px/1 var(--sans);cursor:pointer}
.qty button:disabled{opacity:.4;cursor:default}
.qty output{min-width:28px;text-align:center;font:600 20px/1 var(--sans)}
.fee{display:flex;gap:10px;align-items:flex-start;margin:18px 0 0;padding:12px 14px;border-radius:10px;background:#EFE4DC;font-size:14px;cursor:pointer}
.fee input{width:18px;height:18px;margin:2px 0 0;accent-color:var(--ink)}
.pay{width:100%;height:50px;margin:20px 0 0;border:0;border-radius:6px;background:var(--button);color:#fff;font:600 16px/1 var(--serif);cursor:pointer}
.pay:disabled{opacity:.6;cursor:default}
.secure{margin:10px 0 0;text-align:center;font-size:12.5px;opacity:.8}
.give-err{margin:12px 0 0;color:#9B2C2C;font-weight:600;font-size:14px}
.give-err:empty{display:none}
.thanks-dlg form{text-align:center;padding:36px 28px 28px}
.thanks-dlg .heart{color:var(--accent)}
.thanks-dlg h2{margin:12px 0 0}
.thanks-dlg p{margin:12px 0 0;font:16px/1.6 var(--serif)}
@media (max-width:900px){.reg-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:767px){
  .reg-head{padding:91px 0 0}
  .reg-head h1{font-size:24px}
  .reg-grid{grid-template-columns:minmax(0,1fr);gap:18px;margin:36px 0 0}
  .give-dlg form{padding:24px 18px 20px}
  .give-dlg .row2{grid-template-columns:minmax(0,1fr)}
}`;

/** The page's body. `data` is registryForPage; `preview` adds the admin's note. */
export function registryBody(data, { preview = false, mode = null } = {}) {
  const cards = data.items.map((item) => {
    const pct = item.goal ? Math.min(100, Math.round((item.raised / item.goal) * 100)) : 0;
    const progress = item.show_progress
      ? `<div class="reg-bar" role="progressbar" aria-label="${escapeHtml(item.title)}: ${money(item.raised)} of ${money(item.goal)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`
        + `<p class="reg-sums"><b>${money(item.raised)}</b> of ${money(item.goal)}${item.full ? "" : ` · ${money(item.left)} left`}</p>`
      : "";
    const price = item.kind === "unit"
      ? `<p class="price">${money(item.unit_price)}${item.unit_label ? ` ${escapeHtml(item.unit_label)}` : " each"}${item.full ? "" : ` · ${item.units_left} left`}</p>`
      : "";
    const action = item.full
      ? `<p class="reg-full">Fully given. Thank you!</p>`
      : `<button type="button" class="reg-give" data-give="${item.id}"${data.ready ? "" : " disabled"}>Give<span class="sr"> toward ${escapeHtml(item.title)}</span></button>`;
    return `<li class="reg-card"><span class="ic">${ICON_SVG[item.icon] || ICON_SVG.gift}</span><h2>${escapeHtml(item.title)}</h2>`
      + (item.description ? `<p class="desc">${escapeHtml(item.description)}</p>` : "")
      + `${price}<span class="grow"></span>${progress}${action}</li>`;
  }).join("");
  const notes = [
    preview ? `<b>Only you can see this page.</b> ${data.live ? "" : "Guests see it once you click Show to guests on the control panel's Registry page."}${mode === "test" ? " Stripe is in test mode: pay with card 4242 4242 4242 4242, any future date and any CVC." : ""}` : "",
    data.ready ? "" : "Giving online opens soon. Please check back.",
  ].filter(Boolean);
  // The script reads the items from here; "<" is escaped so nothing in a title can end the tag.
  const json = JSON.stringify({ items: data.items, cover_fee: data.cover_fee, fee_percent: data.fee_percent, fee_fixed: data.fee_fixed }).replace(/</g, "\\u003c");
  return `<section class="reg-head"><h1>Registry</h1>${data.intro ? `<p>${escapeHtml(data.intro)}</p>` : ""}</section>`
    + notes.map((n) => `<p class="reg-note">${n}</p>`).join("")
    + (data.items.length ? `<ul class="reg-grid">${cards}</ul>` : `<p class="reg-note">Our registry is on its way. Please check back soon.</p>`)
    + `<dialog class="give-dlg" id="give" aria-labelledby="give-title"><form method="dialog" novalidate>`
    + `<button type="button" class="x" data-close aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`
    + `<h2 id="give-title"></h2><p class="lead" id="give-lead"></p><div id="give-amount"></div>`
    + `<div class="row2"><div><label class="lbl" for="give-name">Your name</label><input type="text" id="give-name" autocomplete="name" maxlength="100" required></div>`
    + `<div><label class="lbl" for="give-email">Your email</label><input type="email" id="give-email" autocomplete="email" maxlength="200" required></div></div>`
    + `<div class="one"><label class="lbl" for="give-note">A note for us (optional)</label><textarea id="give-note" maxlength="500"></textarea></div>`
    + `<label class="fee" id="give-fee-row" hidden><input type="checkbox" id="give-fee" checked><span id="give-fee-text"></span></label>`
    + `<p class="give-err" id="give-err" role="alert"></p>`
    + `<button type="submit" class="pay" id="give-pay">Continue to payment</button>`
    + `<p class="secure">Secure payment by Stripe. You'll come back here after.</p></form></dialog>`
    + `<dialog class="give-dlg thanks-dlg" id="thanks" aria-labelledby="thanks-title"><form method="dialog">`
    + `<span class="heart">${ICON_SVG.heart.replace('width="30" height="30"', 'width="44" height="44"')}</span>`
    + `<h2 id="thanks-title">Thank you!</h2><p id="thanks-text"></p><button type="submit" class="pay">Close</button></form></dialog>`
    + `<script type="application/json" id="registry-data">${json}</script>`;
}

// The page's script: the giving dialog, its live total (the fee as feeFor in
// src/registry.js works it out), and the thank-you after Stripe.
export const REGISTRY_SCRIPT = `(function(){
var dataEl=document.getElementById("registry-data");if(!dataEl)return;
var D=JSON.parse(dataEl.textContent),dlg=document.getElementById("give"),$=function(id){return document.getElementById(id)};
var money=function(c){var v=c/100;return "$"+v.toLocaleString("en-US",{minimumFractionDigits:c%100?2:0,maximumFractionDigits:2})};
var fee=function(a){var r=D.fee_percent/100;return Math.ceil((a+D.fee_fixed)/(1-r))-a};
var item=null,amount=0,units=1,busy=false;
function total(){return amount+(D.cover_fee&&$("give-fee").checked?fee(amount):0)}
function refresh(){
  var ok=item&&amount>=item.min&&(item.left===null||amount<=item.left);
  if(D.cover_fee&&amount>0){$("give-fee-row").hidden=false;$("give-fee-text").textContent="Add "+money(fee(amount))+" to cover the card fee, so we get the whole "+money(amount)+"."}else{$("give-fee-row").hidden=true}
  $("give-pay").textContent=amount>0?"Continue to payment: "+money(total()):"Continue to payment";
  $("give-pay").disabled=busy||!ok;
}
function chip(c){var b=document.createElement("button");b.type="button";b.textContent=money(c);b.setAttribute("aria-pressed","false");
  if(item.left!==null&&c>item.left)b.disabled=true;
  b.addEventListener("click",function(){amount=c;$("give-other").value="";[].forEach.call(dlg.querySelectorAll(".chips button"),function(x){x.setAttribute("aria-pressed",String(x===b))});refresh()});return b}
function open(id){
  item=D.items.filter(function(i){return i.id===id})[0];if(!item)return;
  $("give-title").textContent=item.title;$("give-err").textContent="";busy=false;
  var box=$("give-amount");box.textContent="";
  if(item.kind==="unit"){
    units=1;amount=item.unit_price;
    $("give-lead").textContent=money(item.unit_price)+(item.unit_label?" "+item.unit_label:" each")+". "+item.units_left+" left.";
    var fs=document.createElement("fieldset");fs.innerHTML='<legend>How many?</legend><div class="qty"><button type="button" data-q="-1" aria-label="One fewer">−</button><output aria-live="polite"></output><button type="button" data-q="1" aria-label="One more">+</button></div>';
    var out=fs.querySelector("output");
    var setQ=function(n){units=Math.max(1,Math.min(item.units_left,n));amount=units*item.unit_price;out.textContent=units;fs.querySelector('[data-q="-1"]').disabled=units<=1;fs.querySelector('[data-q="1"]').disabled=units>=item.units_left;refresh()};
    [].forEach.call(fs.querySelectorAll("[data-q]"),function(b){b.addEventListener("click",function(){setQ(units+Number(b.getAttribute("data-q")))})});
    box.appendChild(fs);setQ(1);
  }else{
    amount=0;
    $("give-lead").textContent=item.left===null?"Give any amount you like.":"Give any amount up to "+money(item.left)+".";
    var f=document.createElement("fieldset");var lg=document.createElement("legend");lg.textContent="Your gift";f.appendChild(lg);
    var chips=document.createElement("div");chips.className="chips";
    item.suggested.forEach(function(c){chips.appendChild(chip(c))});if(item.suggested.length)f.appendChild(chips);
    var d=document.createElement("div");d.className="dollar";d.innerHTML='<span aria-hidden="true">$</span><input id="give-other" inputmode="decimal" autocomplete="off" aria-label="Another amount, in dollars" placeholder="Another amount">';
    f.appendChild(d);
    var cap=document.createElement("p");cap.className="cap";cap.textContent=(item.left===null?"":"Up to "+money(item.left)+" left. ")+"Smallest gift "+money(item.min)+".";f.appendChild(cap);
    box.appendChild(f);
    var other=d.querySelector("input");
    other.addEventListener("input",function(){var v=other.value.replace(/[$,\\s]/g,"");amount=/^\\d+(\\.\\d{0,2})?$/.test(v)?Math.round(Number(v)*100):0;
      [].forEach.call(chips.querySelectorAll("button"),function(x){x.setAttribute("aria-pressed","false")});
      if(item.left!==null&&amount>item.left)$("give-err").textContent="Only "+money(item.left)+" is left on this one.";else $("give-err").textContent="";refresh()});
    var pick=item.suggested.filter(function(c){return item.left===null||c<=item.left});
    if(pick.length){var mid=chips.querySelectorAll("button:not(:disabled)")[Math.min(1,pick.length-1)];if(mid)mid.click()}
  }
  refresh();dlg.showModal();
}
[].forEach.call(document.querySelectorAll("[data-give]"),function(b){b.addEventListener("click",function(){open(Number(b.getAttribute("data-give")))})});
if(dlg){
  dlg.querySelector("[data-close]").addEventListener("click",function(){dlg.close()});
  $("give-fee").addEventListener("change",refresh);
  dlg.querySelector("form").addEventListener("submit",function(e){e.preventDefault();if(busy)return;
    var name=$("give-name").value.trim(),email=$("give-email").value.trim();
    if(!name){$("give-err").textContent="Please add your name, so we know who to thank.";return}
    if(!/^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$/i.test(email)){$("give-err").textContent="Please check your email address.";return}
    busy=true;refresh();$("give-pay").textContent="Opening the payment page…";$("give-err").textContent="";
    fetch("/api/public/registry/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({item_id:item.id,amount:amount,units:item.kind==="unit"?units:null,name:name,email:email,note:$("give-note").value,cover_fee:Boolean(D.cover_fee&&$("give-fee").checked)})})
      .then(function(r){return r.json().then(function(j){if(!r.ok||!j.url)throw new Error((j.error||"Something went wrong. Please try again.")+(j.detail?" (Only you see this: "+j.detail+")":""));location.href=j.url})})
      .catch(function(err){busy=false;refresh();$("give-err").textContent=err.message});
  });
}
var q=new URLSearchParams(location.search).get("thanks");
if(q){var t=$("thanks"),tries=0;history.replaceState(null,"",location.pathname);
  var show=function(text,title){$("thanks-text").textContent=text;if(title)$("thanks-title").textContent=title;if(!t.open)t.showModal()};
  var check=function(){fetch("/api/public/registry/thanks?session="+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(g){
    if(g.status==="paid")show("Your "+money(g.amount)+" gift toward "+g.item+" came through. A receipt is on its way to your email. We're so grateful.","Thank you, "+g.first_name+"!");
    else if(g.status==="processing"&&tries++<6){show("Your payment is going through…");setTimeout(check,2000)}
    else if(g.status==="processing")show("Your payment is still going through. You'll get an email from us once it's done.");
    else show("That payment didn't go through, so nothing was charged. You're welcome to try again.","Not quite");
  }).catch(function(){})};check();
  t.addEventListener("close",function(){location.reload()});
}
})();`;
