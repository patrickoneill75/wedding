/**
 * Where each place in the guide (src/guide.js) sits on the Things to Do map, as
 * [latitude, longitude]. A chain has one spot for each of its locations.
 *
 * The positions come from OpenStreetMap (© OpenStreetMap contributors, ODbL), looked up by
 * name or street address. Never copy one from Google Maps: its terms don't allow keeping
 * them. A place with no entry here still shows in the list, only without a pin.
 */

// The map's units: UNIT meters each, right and down from ORIGIN.
export const UNIT = 3;
const ORIGIN = [39.96, -86.32];
export const toMap = (lat, lon) => [Math.round(((lon - ORIGIN[1]) * 85390) / UNIT), Math.round(((ORIGIN[0] - lat) * 111030) / UNIT)];

export const VENUE_SPOT = [39.78763, -86.15367];

export const SPOTS = {
  commissary: [[39.77137, -86.15228]],
  "love-handle": [[39.7793, -86.14252]],
  bodhi: [[39.78022, -86.14184]],
  bluebeard: [[39.75762, -86.14602]],
  commodore: [[39.75255, -86.14076]],
  kismetic: [[39.76478, -86.11575]],
  "fountain-square": [[39.75332, -86.14123]],
  "mass-ave": [[39.7756, -86.1481]],
  "broad-ripple": [[39.8696, -86.1417]],
  provider: [[39.78823, -86.13953]],
  "coat-check": [[39.7737, -86.15034]],
  amberson: [[39.76076, -86.14571]],
  "blue-mind": [[39.82529, -86.14585]],
  rabble: [[39.78119, -86.12427]],
  helm: [[39.73513, -86.14]],
  amelias: [[39.78143, -86.16189], [39.75753, -86.14571], [39.78471, -86.13008]],
  leviathan: [[39.78192, -86.14445]],
  "sidedoor-bagels": [[39.78106, -86.13905]],
  "lincoln-square": [[39.78144, -86.16964], [39.77104, -86.07061], [39.79991, -86.15756], [39.76915, -86.16141], [39.91123, -86.18341], [39.85552, -86.08556]],
  upland: [[39.75201, -86.13802]],
  sobro: [[39.84268, -86.14592]],
  "taxman-at-city-way": [[39.76297, -86.15503]],
  mashcraft: [[39.79767, -86.15319]],
  daredevil: [[39.7824, -86.24059]],
  "guggman-haus": [[39.79053, -86.18245]],
  "st-joseph": [[39.77494, -86.14572]],
  metazoa: [[39.76412, -86.14611]],
  turners: [[39.78121, -86.16189]],
  "dorman-street": [[39.7791, -86.13882]],
  "sams-silver-circle": [[39.75803, -86.13966]],
  "mass-ave-pub": [[39.77702, -86.14584]],
  "the-chatterbox": [[39.77329, -86.15122]],
  bowhaus: [[39.74393, -86.14925]],
  "j-clydes": [[39.78176, -86.09072]],
  "the-inferno-room": [[39.75477, -86.14237]],
  "ball-and-biscuit": [[39.77159, -86.15347]],
  parlor: [[39.77011, -86.14703]],
  snug: [[39.76753, -86.07051]],
  "king-dough": [[39.77394, -86.13749]],
  futuro: [[39.76761, -86.14063]],
  "sams-square-pie": [[39.78126, -86.11621]],
  "strange-bird": [[39.76805, -86.07083]],
  kyuramen: [[39.77505, -86.1493]],
  "india-sizzling-ii": [[39.83031, -86.24223]],
  saraga: [[39.90965, -86.05886]],
  livery: [[39.7767, -86.14561]],
  oakmont: [[39.77215, -86.15386]],
  vida: [[39.77097, -86.147]],
  kumas: [[39.75221, -86.13879]],
  "bru-burger": [[39.77329, -86.1521]],
  "half-liter": [[39.84933, -86.1411]],
  "twenty-tap": [[39.85131, -86.14607]],
  "broad-ripple-brew-pub": [[39.87361, -86.1429]],
  "mayfair-taproom": [[39.78148, -86.12532]],
  julieta: [[39.78129, -86.16177]],
  "el-puerto-de-san-blas": [[39.824, -86.2435]],
  "la-parada": [[39.77168, -86.13124]],
  yolis: [[39.70496, -86.15904]],
  maialina: [[39.75221, -86.13963]],
  monti: [[39.7519, -86.14004]],
  vicino: [[39.77243, -86.15296]],
  iarias: [[39.76189, -86.14569]],
  bocca: [[39.7975, -86.15511]],
  "shapiros-delicatessen": [[39.75632, -86.15961]],
  yats: [[39.77941, -86.14233], [39.92772, -86.02], [39.85063, -86.14558], [39.91267, -86.18481]],
  abyssinia: [[39.82486, -86.25352]],
  "al-rayan": [[39.82302, -86.24237]],
  "state-street-pub": [[39.77023, -86.13032]],
  "hi-fi": [[39.7526, -86.14064]],
  "duckpin-bowling": [[39.75222, -86.13946]],
  fowling: [[39.78394, -86.13347]],
  "speedway-indoor-karting": [[39.78157, -86.24036]],
  "garfield-park": [[39.73357, -86.1454]],
  "the-canal-walk": [[39.77077, -86.1651]],
  "white-river-state-park": [[39.76765, -86.17719]],
  "highland-park": [[39.77081, -86.13805]],
  newfields: [[39.82546, -86.18514]],
  "the-eiteljorg": [[39.76855, -86.1678]],
  "the-indianapolis-motor-speedway-museum": [[39.79031, -86.23369]],
  "the-ncaa-hall-of-champions": [[39.76831, -86.1713]],
  borage: [[39.78749, -86.25062]],
  "plumps-last-shot": [[39.87314, -86.14269]],
  "the-rooftop-garden": [[39.7522, -86.1395]],
  "daisy-bar": [[39.78137, -86.13815]],
  "la-piedad": [[39.87427, -86.14269]],
  "midland-arts-antiques-market": [[39.77329, -86.14186]],
};

// Pins worth a second look, and why. The Things to Do page in the control panel shows these.
export const CHECK_SPOTS = {
  commodore: "On the Murphy Building. Its listed address is 1107 Prospect St, a block east.",
  "el-puerto-de-san-blas": "Estimated along W 38th St from its address.",
  "al-rayan": "Listings give both 4857 and 4873 W 38th St.",
  "fountain-square": "The middle of the neighborhood.",
  "mass-ave": "The middle of the street.",
  "broad-ripple": "The middle of the neighborhood.",
};

// Neighborhood names on the map: [name, latitude, longitude].
export const LABELS = [
  ["Downtown", 39.7672, -86.1605], ["Mass Ave", 39.7768, -86.1412], ["Old Northside", 39.7862, -86.1475],
  ["Fountain Square", 39.7487, -86.1375], ["Near Eastside", 39.7765, -86.121], ["Garfield Park", 39.7302, -86.1475],
  ["Midtown", 39.829, -86.153], ["SoBro", 39.852, -86.139], ["Broad Ripple", 39.8735, -86.134],
  ["Speedway", 39.7995, -86.248], ["Irvington", 39.7725, -86.066], ["Castleton", 39.9065, -86.066],
  ["Newfields", 39.8285, -86.1905],
];
