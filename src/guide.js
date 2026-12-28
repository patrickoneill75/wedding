/**
 * "Things to Do": our guide to Indy, a page on the public website at /things-to-do.
 *
 * It stays hidden until Settings publishes it (settings.things_to_do_published). While
 * it's hidden, guests get a 404 and a signed-in admin gets a preview with a banner.
 * Once it's published, the website's menu links to it. src/website.js serves it, with
 * the site's header, menu and footer around it.
 *
 * The copy is below. In each line, [Name](key) names a place: PLACES has its Google Maps
 * link and src/guide_spots.js its pin on the map. A line that names two places is
 * `{ text, without }`: `without[key]` is what it says once that place is hidden (Settings'
 * guide_hidden, on the Things to Do page of the control panel).
 *
 * The list works without JavaScript. public/_site/guide.js adds the tabs and the map.
 */

import { CHECK_SPOTS, LABELS, SPOTS, toMap, UNIT, VENUE_SPOT } from "./guide_spots.js";

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const LINK = /\[([^\]]+)\]\(([a-z0-9-]+)\)/g;

// The tabs over the map, and the sections (below, by `short`) in each.
export const TABS = [
  { id: "start", label: "Start here", sections: ["Welcome", "Neighborhoods"] },
  { id: "coffee", label: "Coffee", sections: ["Coffee"] },
  { id: "breakfast", label: "Breakfast", sections: ["Breakfast"] },
  { id: "drinks", label: "Drinks", sections: ["Drinks"] },
  { id: "eat", label: "Eat", sections: ["Where to eat"] },
  { id: "beyond", label: "Beyond eating", sections: ["Beyond eating"] },
];

/** The places a line names, as [{ name, key }]. */
export const placesIn = (line) => [...line.matchAll(LINK)].map((m) => ({ name: m[1], key: m[2] }));

/** One line of the guide as HTML: text escaped, each place's name in bold. */
export const guideLine = (line) => line.split(LINK)
  .map((part, i) => (i % 3 === 0 ? escapeHtml(part) : i % 3 === 1 ? `<strong>${escapeHtml(part)}</strong>` : "")).join("");

/** What a line says with the `hidden` places left out, or null once none of its places are left. */
export function lineWithout(item, hidden) {
  const text = item.text || item;
  const all = placesIn(text);
  const gone = all.filter((p) => hidden.has(p.key));
  if (!gone.length) return text;
  return gone.length < all.length ? item.without[gone[0].key] : null;
}

/** The sections with the hidden places left out, and no empty groups. */
function sectionsWithout(hidden) {
  return SECTIONS.map((s) => ({
    ...s,
    groups: s.groups.map((g) => ({ ...g, items: g.items.map((i) => lineWithout(i, hidden)).filter(Boolean) })).filter((g) => g.items.length),
  }));
}

function entry(line) {
  const found = placesIn(line);
  const which = (p) => (found.length > 1 ? ` to ${escapeHtml(p.name)}` : `<span class="sr"> to ${escapeHtml(p.name)}</span>`);
  return `<li class="ent"><p>${guideLine(line)}</p><div class="act">`
    + found.filter((p) => Object.hasOwn(SPOTS, p.key)).map((p) => `<button type="button" data-spot="${p.key}">${found.length > 1 ? `${escapeHtml(p.name)} on the map` : `Show on map<span class="sr">: ${escapeHtml(p.name)}</span>`}</button>`).join("")
    + found.map((p) => `<a class="place" data-place="${p.key}" href="${escapeHtml(PLACES[p.key])}" target="_blank" rel="noopener">Directions${which(p)}</a>`).join("")
    + `</div></li>`;
}

/**
 * The page's content. `hidden` is the list of places left out; `venue` is the wedding's
 * place on the map ({ name }), or null to leave it off; `note` and `foot` are HTML the
 * website adds at the top and bottom of the list.
 */
export function guideBody({ hidden = [], venue = null, note = "", foot = "" } = {}) {
  const sections = sectionsWithout(new Set(hidden));
  const names = Object.create(null);
  for (const s of sections) for (const g of s.groups) for (const i of g.items) for (const p of placesIn(i)) names[p.key] ??= p.name;
  const panels = TABS.map((t) => `<div class="tab" id="${t.id}" data-tab="${t.id}">`
    + sections.filter((s) => t.sections.includes(s.short)).map((s) => `<section><h2>${escapeHtml(s.title)}</h2>`
      + (s.intro || []).map((p) => `<p class="itr">${escapeHtml(p)}</p>`).join("")
      + s.groups.map((g) => (g.title ? `<h3>${escapeHtml(g.title)}</h3>` : "")
        + (g.intro ? `<p class="itr">${escapeHtml(g.intro)}</p>` : "")
        + `<ul>${g.items.map(entry).join("")}</ul>`).join("") + `</section>`).join("")
    + `</div>`).join("");
  // What the map draws. "<" is escaped so nothing in a name can end the tag.
  const data = JSON.stringify({
    unit: UNIT,
    venue: venue ? { name: venue.name, at: toMap(...VENUE_SPOT) } : null,
    center: toMap(...VENUE_SPOT),
    labels: LABELS.map(([name, lat, lon]) => [name, ...toMap(lat, lon)]),
    spots: Object.fromEntries(Object.entries(names).filter(([key]) => Object.hasOwn(SPOTS, key)).map(([key, name]) => [key, { name, at: SPOTS[key].map((p) => toMap(...p)) }])),
  }).replace(/</g, "\\u003c");
  return `<div class="gd-page" id="guide"><div class="map" id="map" hidden><canvas aria-hidden="true"></canvas><div class="pins" role="group" aria-label="Places on the map"></div>`
    + `<div class="glass zoom"><button type="button" class="ic" data-zoom="1.6" aria-label="Zoom in"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`
    + `<button type="button" class="ic" data-zoom="0.625" aria-label="Zoom out"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg></button></div>`
    + `<a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>`
    + `<article class="card pc" aria-live="polite" hidden></article></div>`
    + `<nav class="ft" aria-label="Parts of the guide"><div class="glass pill"><div class="sx">${TABS.map((t) => `<a class="lk" href="#${t.id}">${escapeHtml(t.label)}</a>`).join("")}</div></div></nav>`
    + `<div class="gd">${note}<h1>Things to Do</h1>${panels}${foot}</div>`
    + `<div class="glass pill sw" hidden><button type="button" class="lk">Show the map</button></div></div>`
    + `<script type="application/json" id="guide-data">${data}</script>`;
}

/** Every place, for the control panel: where the guide names it, its links, and its pin. */
export function guidePlaces(hidden = []) {
  const out = new Map();
  for (const s of SECTIONS) for (const g of s.groups) for (const item of g.items) for (const p of placesIn(item.text || item)) {
    if (!out.has(p.key)) {
      const spots = Object.hasOwn(SPOTS, p.key) ? SPOTS[p.key] : [];
      out.set(p.key, {
        key: p.key, name: p.name, sections: [], url: PLACES[p.key], hidden: hidden.includes(p.key),
        pins: spots.map((at) => `https://www.google.com/maps/search/?api=1&query=${at.join("%2C")}`),
        check: Object.hasOwn(CHECK_SPOTS, p.key) ? CHECK_SPOTS[p.key] : "",
      });
    }
    const place = out.get(p.key);
    if (!place.sections.includes(s.short)) place.sections.push(s.short);
  }
  return [...out.values()];
}

/* ------------------------------------------------------------------- the copy ---- */

export const SECTIONS = [
  {
    title: "Welcome to Indy",
    short: "Welcome",
    intro: [
      "This is a joint list of the places the two of us actually go, plus a few honest warnings. We agree on almost everything, and where we don’t, we’ll tell you.",
      "Most of our favorites are clustered in a handful of walkable neighborhoods near downtown, so it’s easy to pick an area and wander.",
    ],
    groups: [
      {
        title: "Short on time? Start here",
        items: [
          {
            text: "Coffee at [Commissary](commissary) for the best espresso in the city or at [Helm](helm) for the best pour over.",
            without: {
              "commissary": "Coffee at [Helm](helm) for the best pour over.",
              "helm": "Coffee at [Commissary](commissary) for the best espresso in the city.",
            },
          },
          "Breakfast at [Love Handle](love-handle) on Mass Ave for a big Southern breakfast",
          {
            text: "Dinner at [Bodhi](bodhi) for Thai and great cocktails, or [Bluebeard](bluebeard) for modern American",
            without: {
              "bodhi": "Dinner at [Bluebeard](bluebeard) for modern American",
              "bluebeard": "Dinner at [Bodhi](bodhi) for Thai and great cocktails",
            },
          },
          {
            text: "A nightcap at [Commodore](commodore) or [Ball and Biscuit](ball-and-biscuit) for the best cocktails in town",
            without: {
              "commodore": "A nightcap at [Ball and Biscuit](ball-and-biscuit) for the best cocktails in town",
              "ball-and-biscuit": "A nightcap at [Commodore](commodore) for the best cocktails in town",
            },
          },
          "A beer at [Kismetic](kismetic), our favorite brewery",
        ],
      },
    ],
  },
  {
    title: "Neighborhoods worth wandering",
    short: "Neighborhoods",
    intro: [
      "If you want to park once and walk between food and drinks, start with one of these.",
    ],
    groups: [
      {
        items: [
          "[Fountain Square](fountain-square) has a laid-back, artsy feel, and several of our favorite coffee, bakery and dinner spots are within a few blocks of each other.",
          "[Mass Ave](mass-ave) is a lively, walkable strip just northeast of downtown, lined with bars, restaurants and shops.",
          "[Broad Ripple](broad-ripple) is a more relaxed neighborhood a few miles north of downtown, with plenty of places to eat and drink and easy access to the Monon Trail.",
        ],
      },
    ],
  },
  {
    title: "Coffee and bakeries",
    short: "Coffee",
    intro: [
      "Patrick is a bit of a coffee nerd, so this section runs long.",
    ],
    groups: [
      {
        title: "Coffee",
        items: [
          {
            text: "[Provider](provider) in the Old Northside and its downtown sibling [Coat Check](coat-check) make the best lattes in Indy. Kaitlyn’s favorite is the Brown Sugar Cinnamon.",
            without: {
              "provider": "[Coat Check](coat-check) downtown makes the best lattes in Indy. Kaitlyn’s favorite is the Brown Sugar Cinnamon.",
              "coat-check": "[Provider](provider) in the Old Northside makes the best lattes in Indy. Kaitlyn’s favorite is the Brown Sugar Cinnamon.",
            },
          },
          "[Amberson](amberson) in Fountain Square does exceptional pour over and AeroPress, and their barista won a US AeroPress championship. It’s also where we went on our second date.",
          "[Blue Mind](blue-mind) is a local roaster with a bright, vibey cafe in Midtown.",
          "[Commissary Coffee](commissary) downtown pulls the best espresso in the city, using beans from Sey in New York.",
          "[Rabble](rabble) is our neighborhood shop on the Near Eastside, with a dope lever espresso machine. Don’t count on food, though.",
          "[Helm](helm) is just south of Fountain Square in Garfield Park, and it’s worth the trip. Their head barista, Justin, won the US Brewers Cup and placed 6th at the World Brewers Cup, so get the pour over. We think they’re the best roaster in the city too.",
        ],
      },
      {
        title: "Bakeries",
        items: [
          "[Amelia’s](amelias) is a newer Indy institution, with locations in Fountain Square, the Stutz and the Near Eastside. Every pastry is naturally fermented with sourdough starter.",
          "[Leviathan](leviathan), just north of Mass Ave, is a great cafe with amazing breakfast sandwiches. They supply pastries to a lot of the coffee shops around town, so you really can’t go wrong.",
        ],
      },
    ],
  },
  {
    title: "Breakfast and brunch",
    short: "Breakfast",
    groups: [
      {
        items: [
          "[Love Handle](love-handle) on Mass Ave is our top pick for breakfast. It’s a Southern spot that’s guaranteed to put meat on your bones. We recommend the shrimp n grits, biscuits n gravy, or chicken n waffle.",
          "[Sidedoor Bagels](sidedoor-bagels) on the Near Eastside has the best bagels and bagel sandwiches in Indy. It’s closed Mondays.",
          "[Lincoln Square](lincoln-square) is a local chain with spots around the city, and a classic Greek-owned breakfast joint.",
          "[Borage](borage) in Speedway is a cafe, sourdough bakery and little market all in one, run by two former Milktooth chefs. Come for brunch and leave with a loaf of bread. It’s a short walk from the Indianapolis Motor Speedway, so it pairs nicely with the museum. It’s closed Mondays.",
        ],
      },
    ],
  },
  {
    title: "Drinks",
    short: "Drinks",
    groups: [
      {
        title: "Breweries",
        items: [
          {
            text: "[Upland](upland) is known for its sours, with locations in Fountain Square and [SoBro](sobro).",
            without: {
              "upland": "[Upland](sobro) in SoBro is known for its sours.",
              "sobro": "[Upland](upland) in Fountain Square is known for its sours.",
            },
          },
          "[Kismetic](kismetic) on the Near Eastside is our faaavorite. They have a super cool mid-century modern vibe and no bad beers.",
          "[Taxman at City Way](taxman-at-city-way), tucked between downtown and Fountain Square near Gainbridge Fieldhouse, is known for great Belgian-style and dark beers. It has the best food (and highest prices) of any brewery in town, too.",
          "[Mashcraft](mashcraft) gets no complaints from us.",
          "[Daredevil](daredevil) is the most technically sound brewery in Indy. Their beers slap.",
          "[Guggman Haus](guggman-haus), near the 16 Tech Innovation District and Patrick’s work, does the most experimental beers in the city. If you’re lactose intolerant, ask which ones contain milk sugars.",
          "[St. Joseph](st-joseph) is a church turned brewery just off Mass Ave, with a really nice patio and solid food. The beer is…fine.",
          "[Metazoa](metazoa) is the one for dog lovers. The beer is…also fine.",
        ],
      },
      {
        title: "Dive bars",
        items: [
          "[Turner’s](turners) at the Stutz is a newer dive bar with a taco hole next door, and it’s where we had our first date.",
          "[Dorman Street](dorman-street) is one of the oldest bars in Indy and Kaitlyn’s favorite. Order a tequila shot and Miller High Life for the Kaitlyn Wright Experience.",
          "[Sam’s Silver Circle](sams-silver-circle) in Fountain Square is a place that inspires inebriation.",
          "[Mass Ave Pub](mass-ave-pub) is one of the two dives on Mass Ave.",
          "[The Chatterbox](the-chatterbox) is the other one. There’s awesome live music every night, mostly jazz, and it may be the last original bar left on Mass Ave.",
          "[Bowhaus](bowhaus) down in the Bates-Hendricks neighborhood is an adventure. Don’t be surprised when the bartender Mark asks to take your picture - it’ll end up on their Facebook stories the next day with a charming GIF of Mark’s choosing.",
          "[J. Clyde’s](j-clydes) on the Near Eastside needs no explanation. If you know, you know (and you should).",
          "[Plump’s Last Shot](plumps-last-shot) in Broad Ripple is named for Bobby Plump, who hit the winning shot for tiny Milan High in the 1954 state championship. That’s the story behind the movie Hoosiers. The walls are covered in basketball memorabilia and the breaded tenderloin hangs way off the bun, which is exactly how it should be.",
          "[The Rooftop Garden](the-rooftop-garden) sits on the fifth floor of the Fountain Square Theatre Building (same building as the duckpin bowling) and has some of the best skyline views in town. It’s seasonal, so save it for a warm night.",
        ],
      },
      {
        title: "Cocktail bars",
        items: [
          "[Commodore](commodore) has the best cocktails in town. It’s technically a speakeasy so good luck finding it. (Hint: it’s near the women’s bathroom on the ground level of the building it’s in.)",
          "[The Inferno Room](the-inferno-room) is a tiki bar and one of our favorites. Very Instagrammable.",
          "[Ball and Biscuit](ball-and-biscuit) is an Indy classic. Have you heard of it?",
          "[Parlor](parlor) is a coffee-til-cocktails spot. The drinks are meh, but it’s also very Instagrammable.",
          "[Snug](snug) is an Irish pub with an unmatched Irish whiskey selection and a truly cozy vibe. Fun fact: it’s named after “the snug”, a semi-secluded area in Irish and British pubs where respectable women could drink away from the working class men at the main counter. For questions about this, ask our officiant Connor Moore who lived several years across the pond.",
        ],
      },
    ],
  },
  {
    title: "Where to eat",
    short: "Where to eat",
    groups: [
      {
        title: "Pizza",
        items: [
          "[King Dough](king-dough) does Neapolitan style and is our favorite. Highland Park, just a block away, has great views of the skyline and is where Patrick proposed.",
          {
            text: "[Futuro](futuro) and [Sam’s Square Pie](sams-square-pie) both do Detroit style very, very well.",
            without: {
              "futuro": "[Sam’s Square Pie](sams-square-pie) does Detroit style very, very well.",
              "sams-square-pie": "[Futuro](futuro) does Detroit style very, very well.",
            },
          },
        ],
      },
      {
        title: "The continent of Asia",
        items: [
          "[Bodhi](bodhi) is maybe our favorite restaurant in the city. Great Thai food and bomb cocktails. Expect a wait on the weekend, though.",
          "[Strange Bird](strange-bird) does ramen and Asian fusion with tropical cocktails.",
          "[Kyuramen](kyuramen) is a Japanese chain, but it’s the best Japanese in Indy, and the beehive seating is very cool.",
          "[India Sizzling II](india-sizzling-ii) is the one to go to. Don’t you dare think about going to India Sizzling I.",
          "[Saraga](saraga) (the one near Castleton and 82nd Street) is a grocery store with a diverse Asian food court.",
        ],
      },
      {
        title: "Modern American",
        items: [
          "[Livery](livery) serves Latin American food and has a great atmosphere. Kaitlyn loves it, while Patrick is lukewarm on the food.",
          "[Oakmont](oakmont) has upbeat, fun vibes and great food. Patrick loves it, while Kaitlyn is lukewarm on the everything.",
          "[Bluebeard](bluebeard) in Fountain Square is a James Beard nominee and our favorite in this category.",
          "[Taxman at City Way](taxman-at-city-way) does elevated pub grub. If we’re craving a really good meal and a beer, this is where you’ll find us.",
          "[Daisy Bar](daisy-bar) has the most innovative menu in the city right now. It’s a modern spin on the classic American diner at the far end of Mass Ave in Windsor Park. It does breakfast, lunch and dinner, the cocktails are excellent, and the patio is a great hang on a nice day.",
          "[Vida](vida) is the highest-end fine dining in Indy and the place for a truly celebratory meal.",
        ],
      },
      {
        title: "Pub grub",
        items: [
          "[Kuma’s](kumas) is rock and roll and burgers. As a Chicago-based establishment, it’s encouraged to get a shot of Malort while you’re there.",
          "[Bru Burger](bru-burger) has the best burger in Indy, in Patrick’s humble opinion.",
          "[Half Liter](half-liter) has solid barbecue and German-style beers, right on the Monon Trail in Broad Ripple. It’s the best outdoor space in Indy and perfect for a summer (or warm mid-spring) day.",
          {
            text: "[Upland Fountain Square](upland) has a solid food menu, and there’s a [SoBro location](sobro) too.",
            without: {
              "upland": "[Upland SoBro](sobro) has a solid food menu.",
              "sobro": "[Upland Fountain Square](upland) has a solid food menu.",
            },
          },
          "[Twenty Tap](twenty-tap) is what pub grub should be. Reliable, right over the plate, and you can’t go wrong.",
          "[St. Joseph](st-joseph) is worth it for the fried brussels sprouts alone.",
          {
            text: "[Broad Ripple Brew Pub](broad-ripple-brew-pub) and [Mayfair Taproom](mayfair-taproom) are classic British pubs with the same owner, one in Broad Ripple and one on the Near Eastside.",
            without: {
              "broad-ripple-brew-pub": "[Mayfair Taproom](mayfair-taproom) is a classic British pub on the Near Eastside.",
              "mayfair-taproom": "[Broad Ripple Brew Pub](broad-ripple-brew-pub) is a classic British pub in Broad Ripple.",
            },
          },
        ],
      },
      {
        title: "Mexican",
        items: [
          "[Julieta](julieta) has the best tacos in town, and it’s the taco hole next to Turner’s.",
          "[El Puerto de San Blas](el-puerto-de-san-blas) does phenomenal coastal Mexican seafood, according to Patrick.",
          "[La Parada](la-parada) is the best near downtown, also according to Patrick.",
          "[La Piedad](la-piedad) is a family-owned spot in Broad Ripple named after the owners’ hometown in Michoacán. It’s steps from the Monon Trail and a block from Plump’s Last Shot, with a patio and big portions. Get the chile rellenos.",
          "[Yolis](yolis) is a bit of a drive from downtown, but worth it. It’s a Mexican grocery store with a griddle in the back serving tacos, tortas y burritos.",
        ],
      },
      {
        title: "Italian",
        items: [
          "[Maialina](maialina) is the best Italian in the city. If you’re lucky, you might spot Caitlin Clark there.",
          "[Monti](monti) has outstanding service and truly authentic Italian food. Literally the best service experience we’ve had in the city.",
          "[Vicino](vicino) is only on this list so we can tell you it’s overrated. Go to Maialina instead.",
          "[Iaria’s](iarias) is old-school American Italian with a truly retro vibe.",
          "[Bocca](bocca) is a cute little spot with a speakeasy underneath called Verita. If you want a slightly fancy night out that still feels relaxed, this is it.",
        ],
      },
      {
        title: "Everything else",
        items: [
          "[Shapiro’s Delicatessen](shapiros-delicatessen) is the Katz’s of Indianapolis, with great pastrami. It’s a regular stop for presidential candidates.",
          "[Yats](yats) is a Cajun spot that was featured on Diners, Drive-Ins and Dives. Get the chili cheese étouffée. They’re also catering our wedding, so you’ll get a taste at the reception. (Patrick will tell you his homemade étouffée is even better.) (Kaitlyn will tell you Patrick’s étouffée recipe almost killed her with spiciness.)",
          "[Abyssinia](abyssinia) is Patrick’s pick for Ethiopian.",
          "[Al Rayan](al-rayan) serves Yemeni meat platters and some of the best rice Patrick’s ever had.",
        ],
      },
    ],
  },
  {
    title: "Beyond eating",
    short: "Beyond eating",
    groups: [
      {
        title: "Small live music venues",
        intro: "For live music in a room small enough to actually see the band, these are our go-tos.",
        items: [
          "[The Chatterbox](the-chatterbox) on Mass Ave is a tiny, packed room with live music every night, mostly jazz.",
          "[State Street Pub](state-street-pub) is a low-key bar on the Near Eastside that books everything from punk to hip-hop to experimental to green-screen karaoke, so you never quite know what you’ll get.",
          "[HI-FI](hi-fi) in Fountain Square holds about 400 people, so you can see great touring bands without it feeling like an arena.",
        ],
      },
      {
        title: "Indoor fun",
        intro: "If the weather doesn’t cooperate or you’re feeling a little competitive, these are a fun way to spend an afternoon.",
        items: [
          "[Duckpin bowling](duckpin-bowling) in the Fountain Square Theatre Building is bowling with smaller balls and pins, on lanes restored with original 1930s equipment.",
          "[Fowling](fowling) is a mashup of football and bowling that was actually invented at the Indy 500, and the Fowling Warehouse on the Near Eastside has 33 lanes and two bars.",
          "[Speedway Indoor Karting](speedway-indoor-karting), a couple of blocks from the Indianapolis Motor Speedway, has gas-powered karts on a multilevel road course and an oval.",
          "[Midland Arts & Antiques Market](midland-arts-antiques-market), just east of downtown, has two floors of antique and vintage booths packed into an old sash and door factory. Plan to lose an afternoon there.",
        ],
      },
      {
        title: "Parks",
        intro: "May is a great time to get outside in Indy, and these are our favorite places to do it.",
        items: [
          "[Garfield Park](garfield-park) has a beautiful conservatory and sunken gardens, and it pairs perfectly with a coffee from Helm.",
          {
            text: "[The Canal Walk](the-canal-walk) and [White River State Park](white-river-state-park) make for downtown’s best walk along the water, and a couple of the museums below are right there. This is Kaitlyn’s favorite spot to play Pokemon Go.",
            without: {
              "the-canal-walk": "[White River State Park](white-river-state-park) makes for downtown’s best walk along the water, and a couple of the museums below are right there. This is Kaitlyn’s favorite spot to play Pokemon Go.",
              "white-river-state-park": "[The Canal Walk](the-canal-walk) makes for downtown’s best walk along the water, and a couple of the museums below are right there. This is Kaitlyn’s favorite spot to play Pokemon Go.",
            },
          },
          "[Highland Park](highland-park) sits on one of the highest points in the city and has one of the best views of the downtown skyline, especially at sunset. This is where Patrick proposed!",
        ],
      },
      {
        title: "Museums",
        intro: "If you have a free afternoon, these are all worth a visit, though the Speedway will be packed on the 15th for the IndyCar Grand Prix.",
        items: [
          "[Newfields](newfields) is the city’s art museum, plus gardens and a 100-acre art and nature park.",
          "[The Eiteljorg](the-eiteljorg) focuses on Native American and Western art and sits right on the canal.",
          "[The Indianapolis Motor Speedway Museum](the-indianapolis-motor-speedway-museum) is packed with historic race cars and is a must if you’re a racing fan.",
          "[The NCAA Hall of Champions](the-ncaa-hall-of-champions) is an interactive college sports museum in White River State Park.",
        ],
      },
    ],
  },
];

// Each place's Google Maps link, from the guide.
export const PLACES = {
  "commissary": "https://www.google.com/maps/search/?api=1&query=Commissary+Barber+%26+Barista+Indianapolis&query_place_id=ChIJWaLjj6JRa4gRY8Nad-pJseI",
  "love-handle": "https://www.google.com/maps/search/?api=1&query=Love+Handle+Indianapolis&query_place_id=ChIJZWKKvkdQa4gRTCwAJrPhi_M",
  "bodhi": "https://www.google.com/maps/search/?api=1&query=Bodhi+Indianapolis&query_place_id=ChIJ39rjikdRa4gRp6U-rzc0UiE",
  "bluebeard": "https://www.google.com/maps/search/?api=1&query=Bluebeard+Indianapolis&query_place_id=ChIJ1b2Xo5xQa4gR5sXiiaBDwpM",
  "commodore": "https://www.google.com/maps/search/?api=1&query=The+Commodore+Indianapolis&query_place_id=ChIJvZTOKARba4gRKZlTeed75tM",
  "kismetic": "https://www.google.com/maps/search/?api=1&query=Kismetic+Beer+Company+Indianapolis&query_place_id=ChIJE5XLnytRa4gRd4GhynBQO_M",
  "fountain-square": "https://www.google.com/maps/search/?api=1&query=Fountain+Square%2C+Indianapolis%2C+IN",
  "mass-ave": "https://www.google.com/maps/search/?api=1&query=Mass+Ave+Cultural+District%2C+Indianapolis%2C+IN",
  "broad-ripple": "https://www.google.com/maps/search/?api=1&query=Broad+Ripple%2C+Indianapolis%2C+IN",
  "provider": "https://www.google.com/maps/search/?api=1&query=Provider+Cafe+Indianapolis&query_place_id=ChIJr_brg_xRa4gRiN7N-kE05sE",
  "coat-check": "https://www.google.com/maps/search/?api=1&query=Coat+Check+Coffee+Indianapolis&query_place_id=ChIJVRDBUutQa4gRH-yS4DSl5iM",
  "amberson": "https://www.google.com/maps/search/?api=1&query=Amberson+Coffee+%26+Grocer+Indianapolis&query_place_id=ChIJsxleWQlRa4gRVd5Z7jNKtMU",
  "blue-mind": "https://www.google.com/maps/search/?api=1&query=Blue+Mind+Coffee+Indianapolis&query_place_id=ChIJF4LGK11Ra4gRA7gX5CZilx0",
  "rabble": "https://www.google.com/maps/search/?api=1&query=Rabble+Coffee+Indianapolis&query_place_id=ChIJOy5WLUVQa4gR1xMLac-Ts2M",
  "helm": "https://www.google.com/maps/search/?api=1&query=Helm+Coffee+Indianapolis&query_place_id=ChIJW8vksoJba4gROgh6ZeiwjPM",
  "amelias": "https://www.google.com/maps/search/?api=1&query=Amelia%27s+Bakery+Indianapolis",
  "leviathan": "https://www.google.com/maps/search/?api=1&query=Leviathan+Bakehouse+Indianapolis&query_place_id=ChIJf6bEB4JRa4gRRlevI-3bkAU",
  "sidedoor-bagels": "https://www.google.com/maps/search/?api=1&query=Sidedoor+Bagel+Indianapolis&query_place_id=ChIJO52NtNdRa4gRG3gPEFFkAzI",
  "lincoln-square": "https://www.google.com/maps/search/?api=1&query=Lincoln+Square+Pancake+House+Indianapolis",
  "upland": "https://www.google.com/maps/search/?api=1&query=Upland+FSQ+Brewery+Indianapolis&query_place_id=ChIJX0Gml4dba4gRCzqXLL-Ur78",
  "sobro": "https://www.google.com/maps/search/?api=1&query=Upland+College+Ave+Tasting+Room+Indianapolis&query_place_id=ChIJiTszYdpTa4gR1U-HmMJC784",
  "taxman-at-city-way": "https://www.google.com/maps/search/?api=1&query=Taxman+CityWay+Indianapolis&query_place_id=ChIJ8W689MNRa4gRbASlPgHevn0",
  "mashcraft": "https://www.google.com/maps/search/?api=1&query=MashCraft+on+Delaware+Indianapolis&query_place_id=ChIJHXKfEB9Ra4gRTEyRUeR69jk",
  "daredevil": "https://www.google.com/maps/search/?api=1&query=Daredevil+Brewing+Co+Speedway&query_place_id=ChIJEb3ApsZXa4gRDfcyUiFBgWY",
  "guggman-haus": "https://www.google.com/maps/search/?api=1&query=Guggman+Haus+Brewing+Co+Indianapolis&query_place_id=ChIJhU-sLSlXa4gRzn954vzcgUI",
  "st-joseph": "https://www.google.com/maps/search/?api=1&query=St.+Joseph+Brewery+Indianapolis&query_place_id=ChIJCcioRu1Qa4gRxLW5URcMDTI",
  "metazoa": "https://www.google.com/maps/search/?api=1&query=Metazoa+Brewing+Company+Indianapolis&query_place_id=ChIJyS1abJBQa4gRy9AJf5dZQno",
  "turners": "https://www.google.com/maps/search/?api=1&query=Turner%27s+Bar+Indianapolis&query_place_id=ChIJqaM8JbVba4gRpK4LQl84Z1c",
  "dorman-street": "https://www.google.com/maps/search/?api=1&query=Dorman+Street+Indianapolis&query_place_id=ChIJRy3NuvZQa4gRpLgOwoN4u4s",
  "sams-silver-circle": "https://www.google.com/maps/search/?api=1&query=Sam%27s+Silver+Circle+Indianapolis&query_place_id=ChIJU-rNAYRQa4gRcS5yLezNQTI",
  "mass-ave-pub": "https://www.google.com/maps/search/?api=1&query=Mass+Avenue+Pub+Indianapolis&query_place_id=ChIJl4Znlu1Qa4gRpCSTKYQsw24",
  "the-chatterbox": "https://www.google.com/maps/search/?api=1&query=Chatterbox+Jazz+Club+Indianapolis&query_place_id=ChIJ8f3_yJRQa4gRclyOS6JICUk",
  "bowhaus": "https://www.google.com/maps/search/?api=1&query=Bowhaus+Tap+Indianapolis&query_place_id=ChIJ9Rl-83Faa4gRble4k4Ugutk",
  "j-clydes": "https://www.google.com/maps/search/?api=1&query=J.+Clyde%27s+Pub+Indianapolis&query_place_id=ChIJAYG-19lPa4gRrl_4MIytGxc",
  "the-inferno-room": "https://www.google.com/maps/search/?api=1&query=The+Inferno+Room+Indianapolis&query_place_id=ChIJJSgx94JQa4gRa9JH39TKWKU",
  "ball-and-biscuit": "https://www.google.com/maps/search/?api=1&query=Ball+%26+Biscuit+Indianapolis&query_place_id=ChIJqUdNdJVQa4gR6rHbgE6yhUA",
  "parlor": "https://www.google.com/maps/search/?api=1&query=Parlor+Public+House+Indianapolis&query_place_id=ChIJ5aV3Hw1Ra4gRQ6skjHsmgHs",
  "snug": "https://www.google.com/maps/search/?api=1&query=SNUG+Indianapolis&query_place_id=ChIJrzT-c6RPa4gRTKkL0jvcBUg",
  "king-dough": "https://www.google.com/maps/search/?api=1&query=King+Dough+Indianapolis&query_place_id=ChIJTabQw9ZRa4gReasygKK4ps8",
  "futuro": "https://www.google.com/maps/search/?api=1&query=Futuro+Indianapolis&query_place_id=ChIJP0tLpqtRa4gR1JnmJdWOmEw",
  "sams-square-pie": "https://www.google.com/maps/search/?api=1&query=Sam%27s+Square+Pie+Indianapolis&query_place_id=ChIJl9CTPwBRa4gRVJMicPcFmBU",
  "strange-bird": "https://www.google.com/maps/search/?api=1&query=Strange+Bird+Indianapolis&query_place_id=ChIJJx9xonFPa4gREQbY3SveYjE",
  "kyuramen": "https://www.google.com/maps/search/?api=1&query=Kyuramen+Indianapolis&query_place_id=ChIJ1V6-gg1Ra4gRNza6-6pjEYk",
  "india-sizzling-ii": "https://www.google.com/maps/search/?api=1&query=India+Sizzling+II+Indianapolis",
  "saraga": "https://www.google.com/maps/search/?api=1&query=Saraga+International+Grocery+Indianapolis&query_place_id=ChIJrTC8JuRNa4gRu5Fymuf-31M",
  "livery": "https://www.google.com/maps/search/?api=1&query=Livery+Indianapolis&query_place_id=ChIJwZH4me1Qa4gRZggPtsX015Q",
  "oakmont": "https://www.google.com/maps/search/?api=1&query=The+Oakmont+Indianapolis&query_place_id=ChIJw51D_INRa4gRUqRKJTccgik",
  "vida": "https://www.google.com/maps/search/?api=1&query=Vida+Indianapolis&query_place_id=ChIJCwQGVZJQa4gRXy83ilC2MXY",
  "kumas": "https://www.google.com/maps/search/?api=1&query=Kuma%27s+Corner+Indianapolis&query_place_id=ChIJ5-HjWn9aa4gRndJScIm-TUo",
  "bru-burger": "https://www.google.com/maps/search/?api=1&query=BRU+Burger+Bar+Indianapolis&query_place_id=ChIJEc2YIJVQa4gRGeKM71Blwm0",
  "half-liter": "https://www.google.com/maps/search/?api=1&query=Half+Liter+BBQ+Indianapolis&query_place_id=ChIJ3a9pD1xTa4gRZGLjHLX4kCk",
  "twenty-tap": "https://www.google.com/maps/search/?api=1&query=Twenty+Tap+Indianapolis&query_place_id=ChIJaaZgbcZTa4gRIyiBimv4xcE",
  "broad-ripple-brew-pub": "https://www.google.com/maps/search/?api=1&query=Broad+Ripple+Brewpub+Indianapolis&query_place_id=ChIJv99c9qhTa4gRSkzRQRWtORM",
  "mayfair-taproom": "https://www.google.com/maps/search/?api=1&query=Mayfair+Taproom+Indianapolis&query_place_id=ChIJj4-Mw1pQa4gRtAgN4fPeFb8",
  "julieta": "https://www.google.com/maps/search/?api=1&query=Julieta+Taco+Shop+Indianapolis&query_place_id=ChIJxaHlGI5Ra4gRLXyZO1mv1_E",
  "el-puerto-de-san-blas": "https://www.google.com/maps/search/?api=1&query=El+Puerto+De+San+Blas+Indianapolis&query_place_id=ChIJBwpu0b0bcEAR2vFOt72jfHU",
  "la-parada": "https://www.google.com/maps/search/?api=1&query=La+Parada+Indianapolis&query_place_id=ChIJjx4u7mBQa4gR_mxHUz1_FCk",
  "yolis": "https://www.google.com/maps/search/?api=1&query=Yolis+Supermarket+Indianapolis&query_place_id=ChIJu2D_I8lba4gRrgWs837kMew",
  "maialina": "https://www.google.com/maps/search/?api=1&query=Maialina+Italian+Kitchen+Indianapolis&query_place_id=ChIJLU-KlrRba4gRl6BH1t6Nnf8",
  "monti": "https://www.google.com/maps/search/?api=1&query=Monti+Aperitivo+%26+Cucina+Indianapolis&query_place_id=ChIJq6oasXhaa4gRTjYakE2pjv8",
  "vicino": "https://www.google.com/maps/search/?api=1&query=Vicino+Indianapolis&query_place_id=ChIJZ8KXVQVRa4gRJdxtSvLPfHA",
  "iarias": "https://www.google.com/maps/search/?api=1&query=Iaria%27s+Italian+Restaurant+Indianapolis&query_place_id=ChIJKec1x5pQa4gREZSfW_rpWp4",
  "bocca": "https://www.google.com/maps/search/?api=1&query=Bocca+Indianapolis&query_place_id=ChIJz3_FmJxRa4gR4r2TOKCjKfQ",
  "shapiros-delicatessen": "https://www.google.com/maps/search/?api=1&query=Shapiro%27s+Delicatessen+Indianapolis&query_place_id=ChIJv0dTL6FQa4gRa7_BqZFb5bo",
  "yats": "https://www.google.com/maps/search/?api=1&query=Yats+Indianapolis",
  "abyssinia": "https://www.google.com/maps/search/?api=1&query=Abyssinia+Indianapolis&query_place_id=ChIJL3PiLRxWa4gRFc8DgGp38LE",
  "al-rayan": "https://www.google.com/maps/search/?api=1&query=Al-Rayan+restaurant+Indianapolis&query_place_id=ChIJ5-DIWBFWa4gReVDi2bkAkFA",
  "state-street-pub": "https://www.google.com/maps/search/?api=1&query=State+Street+Pub+Indianapolis&query_place_id=ChIJt03YJmFQa4gRMDvzNMPM_gI",
  "hi-fi": "https://www.google.com/maps/search/?api=1&query=HI-FI+Indy+Indianapolis&query_place_id=ChIJm-6zn3haa4gRQ-3clbAmAIA",
  "duckpin-bowling": "https://www.google.com/maps/search/?api=1&query=Atomic+Bowl+Duckpin+Indianapolis&query_place_id=ChIJ47HUU39aa4gRY8NW_TUE8_o",
  "fowling": "https://www.google.com/maps/search/?api=1&query=The+Fowling+Warehouse+Indianapolis&query_place_id=ChIJlzqR0xtRa4gRzP2N80L7FLU",
  "speedway-indoor-karting": "https://www.google.com/maps/search/?api=1&query=Speedway+Indoor+Karting&query_place_id=ChIJU6mkVsFXa4gRkoqG3fcp1SY",
  "garfield-park": "https://www.google.com/maps/search/?api=1&query=Garfield+Park+Indianapolis&query_place_id=ChIJxeXDEmhaa4gRGN2-NTGZSK0",
  "the-canal-walk": "https://www.google.com/maps/search/?api=1&query=Canal+Walk+Indianapolis&query_place_id=ChIJm7K8cshQa4gRmwU2b61bGJ0",
  "white-river-state-park": "https://www.google.com/maps/search/?api=1&query=White+River+State+Park+Indianapolis&query_place_id=ChIJZ4y_MrJQa4gR12PogzDop5s",
  "highland-park": "https://www.google.com/maps/search/?api=1&query=Highland+Park+Indianapolis&query_place_id=ChIJ7x1PCotQa4gRy_f0VmJgRy0",
  "newfields": "https://www.google.com/maps/search/?api=1&query=Newfields+Indianapolis&query_place_id=ChIJvcr7Ua5Wa4gR6pjfPZL9o9g",
  "the-eiteljorg": "https://www.google.com/maps/search/?api=1&query=Eiteljorg+Museum+Indianapolis&query_place_id=ChIJR21I4rBQa4gRqO49IzDADJo",
  "the-indianapolis-motor-speedway-museum": "https://www.google.com/maps/search/?api=1&query=Indianapolis+Motor+Speedway+Museum&query_place_id=ChIJlz9DX7ZXa4gRAKvjczaK3EQ",
  "the-ncaa-hall-of-champions": "https://www.google.com/maps/search/?api=1&query=NCAA+Hall+of+Champions+Indianapolis&query_place_id=ChIJqZGMNrJQa4gR5hWPWscdEvI",
  "borage": "https://www.google.com/maps/search/?api=1&query=Borage+Speedway+IN",
  "plumps-last-shot": "https://www.google.com/maps/search/?api=1&query=Plump%27s+Last+Shot+Indianapolis",
  "the-rooftop-garden": "https://www.google.com/maps/search/?api=1&query=Rooftop+Garden+Fountain+Square+Theatre+Building+Indianapolis",
  "daisy-bar": "https://www.google.com/maps/search/?api=1&query=Daisy+Bar+Indianapolis",
  "la-piedad": "https://www.google.com/maps/search/?api=1&query=La+Piedad+Broad+Ripple+Indianapolis",
  "midland-arts-antiques-market": "https://www.google.com/maps/search/?api=1&query=Midland+Arts+%26+Antiques+Market+Indianapolis",
};
