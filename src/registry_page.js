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

export const REGISTRY_CSS = `
.reg-note{margin-top:28px;max-width:640px}
.reg-grid{margin-top:32px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
.reg-card{display:flex;flex-direction:column;gap:12px;padding:28px}
.reg-card h2{font:400 28px/1.2 var(--display);letter-spacing:-.01em}
.reg-card .grow{flex:1}
.reg-card .price,.reg-sums{font-weight:600}
.reg-bar{height:10px;border-radius:99px;background:#EADCD2;overflow:hidden}
.reg-bar span{display:block;height:100%;border-radius:99px;background:var(--accent)}
.reg-card .two{align-self:flex-start}
.reg-full{align-self:flex-start;padding:10px 18px;border-radius:999px;background:var(--wash);font-size:15px;font-weight:600}
.give-dlg{width:min(480px,calc(100% - 24px));max-height:calc(100% - 24px);padding:0;border:0;border-radius:28px;background:var(--canvas);color:var(--ink);box-shadow:0 20px 60px rgb(46 33 30 / .3)}
.give-dlg::backdrop{background:rgb(46 33 30 / .5)}
.give-dlg form{padding:30px 28px 26px;font-size:16px;line-height:1.5}
.give-dlg .ic{position:absolute;top:12px;right:12px}
.give-dlg h2{margin-right:44px;font:400 32px/1.15 var(--display);letter-spacing:-.02em}
.give-dlg .lead{margin-top:8px;font-size:17px}
.give-dlg fieldset{border:0;margin:20px 0 0;padding:0}
.give-dlg legend,.give-dlg .lbl{display:block;margin:0 0 8px;padding:0;font-size:15px;font-weight:600}
.give-dlg .in{min-height:48px;padding:0 14px}.give-dlg textarea.in{min-height:80px;padding:12px 14px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chips button,.qty button{min-width:76px;height:44px;padding:0 16px;border:1px solid var(--ribbon);border-radius:999px;background:#fff;color:var(--title);font:600 16px/1 var(--sans);cursor:pointer}
.chips button[aria-pressed="true"]{background:var(--ink);border-color:var(--ink);color:#fff}
.chips button:disabled,.qty button:disabled{opacity:.4;cursor:default}
.dollar{position:relative;margin:10px 0 0}
.dollar span{position:absolute;left:14px;top:50%;transform:translateY(-50%);font-weight:600}
.dollar .in{padding-left:30px}
.give-dlg .row2{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:20px}
.give-dlg .one{margin-top:16px}
.give-dlg .cap,.secure{margin-top:8px;font-size:14px}
.qty{display:flex;align-items:center;gap:14px}
.qty button{min-width:44px;padding:0;font-size:20px}
.qty output{min-width:28px;text-align:center;font-size:20px;font-weight:600}
.fee{display:flex;gap:10px;align-items:flex-start;margin-top:18px;padding:14px 16px;border-radius:16px;background:var(--wash);font-size:15px;cursor:pointer}
.fee input{flex:none;width:20px;height:20px;margin:1px 0 0;accent-color:var(--ink)}
.pay{width:100%;min-height:52px;margin-top:20px}
.secure{text-align:center}
.give-err{margin-top:12px;color:var(--bad);font-size:15px;font-weight:600}
.give-err:empty{display:none}
.thanks-dlg form{padding-top:36px}.thanks-dlg h2{margin-right:0}.thanks-dlg p{margin-top:12px;font-size:17px}
@media (max-width:960px){.reg-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:760px){
.reg-grid{grid-template-columns:minmax(0,1fr)}
.give-dlg form{padding:26px 20px 22px}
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
      : `<button type="button" class="two reg-give" data-give="${item.id}"${data.ready ? "" : " disabled"}>Give<span class="sr"> toward ${escapeHtml(item.title)}</span></button>`;
    return `<li class="card reg-card"><h2>${escapeHtml(item.title)}</h2>`
      + (item.description ? `<p class="desc">${escapeHtml(item.description)}</p>` : "")
      + `${price}<span class="grow"></span>${progress}${action}</li>`;
  }).join("");
  const notes = [
    preview ? `<b>Only you can see this page.</b> ${data.live ? "" : "Guests see it once you click Show to guests on the control panel's Registry page."}${mode === "test" ? " Stripe is in test mode: pay with card 4242 4242 4242 4242, any future date and any CVC." : ""}` : "",
    data.ready ? "" : "Giving online opens soon. Please check back.",
  ].filter(Boolean);
  // The script reads the items from here; "<" is escaped so nothing in a title can end the tag.
  const json = JSON.stringify({ items: data.items, cover_fee: data.cover_fee, fee_percent: data.fee_percent, fee_fixed: data.fee_fixed }).replace(/</g, "\\u003c");
  return `<div class="pad pg"><h1 class="ttl">Registry</h1>${data.intro ? `<p class="lead">${escapeHtml(data.intro)}</p>` : ""}`
    + notes.map((n) => `<p class="note reg-note">${n}</p>`).join("")
    + (data.items.length ? `<ul class="reg-grid">${cards}</ul>` : `<p class="lead">Our registry is on its way. Please check back soon.</p>`)
    + `</div>`
    + `<dialog class="give-dlg" id="give" aria-labelledby="give-title"><form method="dialog" novalidate>`
    + `<button type="button" class="ic" data-close aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`
    + `<h2 id="give-title"></h2><p class="lead" id="give-lead"></p><div id="give-amount"></div>`
    + `<div class="row2"><div><label class="lbl" for="give-name">Your name</label><input class="in" type="text" id="give-name" autocomplete="name" maxlength="100" required></div>`
    + `<div><label class="lbl" for="give-email">Your email</label><input class="in" type="email" id="give-email" autocomplete="email" maxlength="200" required></div></div>`
    + `<div class="one"><label class="lbl" for="give-note">A note for us (optional)</label><textarea class="in" id="give-note" maxlength="500"></textarea></div>`
    + `<label class="fee" id="give-fee-row" hidden><input type="checkbox" id="give-fee" checked><span id="give-fee-text"></span></label>`
    + `<p class="give-err" id="give-err" role="alert"></p>`
    + `<button type="submit" class="go pay" id="give-pay">Continue to payment</button>`
    + `<p class="secure">Secure payment by Stripe. You'll come back here after.</p></form></dialog>`
    + `<dialog class="give-dlg thanks-dlg" id="thanks" aria-labelledby="thanks-title"><form method="dialog">`
    + `<h2 id="thanks-title">Thank you!</h2><p id="thanks-text"></p><button type="submit" class="go pay">Close</button></form></dialog>`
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
    var d=document.createElement("div");d.className="dollar";d.innerHTML='<span aria-hidden="true">$</span><input class="in" id="give-other" inputmode="decimal" autocomplete="off" aria-label="Another amount, in dollars" placeholder="Another amount">';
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
