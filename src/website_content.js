/**
 * The words and pictures the website starts with (src/website.js). The couple change them in
 * the control panel under Pages (src/site_content.js); a page they've published there no
 * longer reads this file. These photos are in public/_site/gallery/, square, 1000 px.
 */

export const SITE = {
  header: "Kaitlyn & Patrick",
  footer: "Patrick & Kaitlyn",
};

// The date and place the site shows while Settings leaves
// them blank. Read them through weddingFacts in src/site_common.js, never from here.
export const WEDDING = {
  date: "2027-05-15",
  venue: "The Harrison Center",
  address: "1505 N Delaware St, Indianapolis, IN 46202",
};

// The menu, in order. `guide` shows only while Settings publishes Things to Do.
export const MENU = [
  { path: "", label: "Home" },
  { path: "photo", label: "Gallery" },
  { path: "travel", label: "Travel" },
  { path: "faq", label: "FAQs" },
  { path: "things-to-do", label: "Things to Do", guide: true },
  // The honeymoon registry (src/registry.js): in the menu once it's shown to guests.
  { path: "registry", label: "Registry", registry: true },
];

export const photo = (n) => `/_site/gallery/${String(n).padStart(2, "0")}.jpg`;

// The gallery, in order: [photo, its center point across and down, in percent]. How big each
// tile is follows from its place (tileSizes in src/website.js). A click opens the whole photo.
export const GALLERY = [
  [1, 50, 70], [3, 72, 40], [8, 50, 50], [5, 50, 50], [2, 50, 30], [7, 50, 57],
  [4, 66, 40], [9, 50, 60], [6, 50, 45], [11, 30, 100], [10, 86, 100],
].map(([n, x, y]) => ({
  n,
  src: photo(n),
  x,
  y,
  alt: n === 1 ? "Patrick proposing to Kaitlyn in Highland Park, with the downtown skyline behind them" : `Patrick and Kaitlyn's engagement photo ${n}`,
}));

// `near` hotels are listed under "Near the venue", the rest under "Downtown". `menu` puts a
// downtown one in the Travel drop-down.
export const TRAVEL = {
  intro: "Given that our wedding is in the marvelous month of May here in beautiful Indianapolis, we recommend securing your stay accommodations as early as possible to beat the Indy 500 crowd.",
  hotels: [
    { near: true, name: "Stone Soup Inn", address: ["1304 Central Ave", "Indianapolis, IN 46202"], note: "A cozy B&B a mere five blocks from the venue!", url: "https://www.stonesoupinn.com/rooms-overview" },
    { near: true, name: "Looking Glass Inn", address: ["1319 North New Jersey Street", "Indianapolis, IN 46202"], note: "Another sweet B&B within walking distance of the venue!", url: "http://www.thelookingglassinn.com/" },
    { near: true, name: "Mansion On The Mile B&B", address: ["228 North East Street", "Indianapolis, IN 46204"], note: "A little farther from the venue but another cute option just north of Downtown Indianapolis.", url: "http://www.mansiononthemile.com/" },
    { name: "Sheraton", address: ["31 W Ohio St", "Indianapolis, IN 46204"], phone: "(317) 225-7473", url: "https://www.marriott.com/en-us/hotels/indsc-sheraton-indianapolis-city-centre-hotel/overview/" },
    { name: "Aloft by Marriott Indianapolis Downtown", address: ["136 East Market Street", "Indianapolis, IN"], phone: "(317) 755-2399", url: "https://www.marriott.com/en-us/hotels/indal-aloft-indianapolis-downtown/overview/" },
    { menu: true, name: "Conrad Indianapolis", address: ["50 West Washington St.", "Indianapolis, IN"], phone: "(317) 713-5000", url: "https://www.hilton.com/en/hotels/indcici-conrad-indianapolis/" },
    { name: "Indianapolis Marriott Downtown", address: ["350 West Maryland Street", "Indianapolis, IN 46225"], url: "https://www.marriott.com/en-us/hotels/indcc-indianapolis-marriott-downtown/overview/" },
    { name: "The Westin Indianapolis", address: ["241 West Washington Street", "Indianapolis, IN 46204"], url: "https://www.marriott.com/en-us/hotels/indwi-the-westin-indianapolis/overview/" },
    { menu: true, name: "JW Marriott Indianapolis", address: ["10 South West Street", "Indianapolis, IN 46204"], url: "https://www.marriott.com/en-us/hotels/indjw-jw-marriott-indianapolis/overview/" },
  ],
};

export const FAQS = [
  { q: "Can I bring my kids?", a: "We're keeping the celebration adults only, and we hope it gives you a chance to enjoy a night out!" },
  { q: "How many nights should I plan to be in town?", a: "For our out-of-town guests, we will be hosting a rehearsal dinner on Friday, May 14th." },
];
