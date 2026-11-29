// Fictional demo data for Pulse. Every name here is invented; cities are real.
// Day offsets are relative to "today" at seed time, so the demo always looks current.

export const GENRES = ["techno", "rock", "hip-hop", "indie", "jazz", "pop"];

// Cover photos available in public/covers (see SOURCES.md), rotated per genre.
export const COVERS = {
  techno: [1, 2, 3, 4],
  rock: [1, 2, 3, 4],
  "hip-hop": [2, 3, 4],
  indie: [1, 2, 3, 4],
  jazz: [1, 2, 4],
  pop: [1, 2, 3, 4],
};

export const CITIES = {
  "Cluj-Napoca": { country: "RO", lat: 46.7712, lng: 23.6236, currency: "RON" },
  "București": { country: "RO", lat: 44.4268, lng: 26.1025, currency: "RON" },
  Berlin: { country: "DE", lat: 52.52, lng: 13.405, currency: "EUR" },
  Amsterdam: { country: "NL", lat: 52.3676, lng: 4.9041, currency: "EUR" },
  Barcelona: { country: "ES", lat: 41.3874, lng: 2.1686, currency: "EUR" },
  Lisboa: { country: "PT", lat: 38.7223, lng: -9.1393, currency: "EUR" },
  Budapest: { country: "HU", lat: 47.4979, lng: 19.0402, currency: "EUR" },
  Praha: { country: "CZ", lat: 50.0755, lng: 14.4378, currency: "EUR" },
  Wien: { country: "AT", lat: 48.2082, lng: 16.3738, currency: "EUR" },
  Warszawa: { country: "PL", lat: 52.2297, lng: 21.0122, currency: "EUR" },
};

// [name, city, capacity, dLat, dLng, address]
export const VENUES = [
  ["Hala Fabricii", "Cluj-Napoca", 2000, 0.004, -0.012, "Str. Fabricii 12"],
  ["Clubul Subsol", "Cluj-Napoca", 450, -0.002, 0.003, "Piața Unirii 7"],
  ["Depoul Vechi", "București", 3500, 0.018, -0.021, "Bd. Feroviarilor 40"],
  ["Grădina Tei", "București", 900, 0.024, 0.031, "Str. Lacul Tei 3"],
  ["Werk 9", "Berlin", 1800, -0.011, 0.034, "Revaler Str. 9"],
  ["Halle am Kanal", "Berlin", 5000, 0.006, -0.028, "Kanalufer 21"],
  ["De Loods", "Amsterdam", 1200, 0.013, -0.019, "Houthavenkade 4"],
  ["Nau Marina", "Barcelona", 2500, -0.012, 0.024, "Carrer de la Marina 88"],
  ["Armazém 14", "Lisboa", 1600, -0.015, 0.02, "Rua do Cais 14"],
  ["Duna Udvar", "Budapest", 1400, -0.008, 0.012, "Rakpart 5"],
  ["Sklad Holešovice", "Praha", 1100, 0.027, 0.008, "Dělnická 22"],
  ["Remise Favoriten", "Wien", 1300, -0.027, 0.004, "Gudrunstraße 120"],
  ["Hala Wola", "Warszawa", 2200, 0.004, -0.031, "ul. Kolejowa 11"],
  ["Sala Lumina", "București", 12000, -0.031, -0.014, "Bd. Expoziției 2"],
  ["Noorderhal", "Amsterdam", 700, 0.021, 0.006, "Buiksloterweg 30"],
];

// [name, slug, bio EN, bio RO]
export const ORGANIZERS = [
  ["Nocturna Live", "nocturna-live", "Independent promoter from Cluj running club nights and warehouse shows since 2015.", "Promoter independent din Cluj, cu nopți de club și concerte în hale industriale din 2015."],
  ["Cerc Sonor", "cerc-sonor", "Bucharest-based concert agency booking pop, hip-hop and jazz across Romania.", "Agenție de concerte din București, cu pop, hip-hop și jazz în toată țara."],
  ["Tiefton Kollektiv", "tiefton-kollektiv", "Berlin techno collective focused on long sets and good sound.", "Colectiv techno din Berlin, axat pe seturi lungi și sunet bun."],
  ["Polder Sound", "polder-sound", "Small Amsterdam promoter for indie, rock and late-night jazz.", "Promoter mic din Amsterdam pentru indie, rock și jazz de noapte."],
  ["Ona Clara", "ona-clara", "Barcelona events by the sea: electronic and hip-hop.", "Evenimente lângă mare în Barcelona: electronic și hip-hop."],
  ["Maré Viva", "mare-viva", "Lisbon riverside venue programmer for jazz, indie and bass music.", "Programator de evenimente pe malul râului în Lisabona: jazz, indie și bass."],
  ["Hangár Collective", "hangar-collective", "Central European touring network for Budapest and Prague.", "Rețea de turnee din Europa Centrală, pentru Budapesta și Praga."],
  ["Vistula Nights", "vistula-nights", "Warsaw and Vienna promoter for rock, indie and jazz.", "Promoter din Varșovia și Viena pentru rock, indie și jazz."],
];

// [name, genres]
export const ARTISTS = [
  ["Kalt Echo", ["techno"]], ["Mira Voss", ["techno"]], ["Delta Nine", ["techno"]],
  ["Osmo Kahn", ["techno"]], ["Trace Unit", ["techno"]], ["Lune Tierce", ["techno"]],
  ["Nadia Ferro", ["techno"]], ["Ferrum", ["techno"]],
  ["The Copper Wolves", ["rock"]], ["Static Harbor", ["rock"]], ["Vesna Rae", ["rock", "indie"]],
  ["Brass Teeth", ["rock"]], ["Low Orbit Club", ["rock"]], ["Carmen Dust", ["rock"]],
  ["Raze MC", ["hip-hop"]], ["Kilo Sud", ["hip-hop"]], ["Yara Blaze", ["hip-hop"]],
  ["Dacian Flow", ["hip-hop"]], ["Nightshift Twins", ["hip-hop"]], ["Pavlo K", ["hip-hop"]],
  ["Paper Lanterns", ["indie"]], ["Sorina Vale", ["indie"]], ["Tidepool", ["indie"]],
  ["The Quiet Hours", ["indie"]], ["Moth & Meridian", ["indie"]], ["Iris Novak", ["indie", "pop"]],
  ["Atlas Garden", ["indie"]],
  ["Teodor Ana Quartet", ["jazz"]], ["Blue Iris Trio", ["jazz"]], ["Saxofonia", ["jazz"]],
  ["Elena Mirescu", ["jazz"]], ["Night Bloom Ensemble", ["jazz"]], ["Hugo Lisi", ["jazz"]],
  ["Neon Mae", ["pop"]], ["Cora Bloom", ["pop"]], ["Sunday Club", ["pop"]],
  ["Luma Rey", ["pop"]], ["Ravi & The Glow", ["pop"]], ["Ada June", ["pop"]],
  ["Bright Avenue", ["pop"]],
];

// Real artists (public names only: no photos, no bios beyond the genre). Every event they
// appear in is fictional and the site says so on the event and on the artist profile.
// [name, genres]
export const REAL_ARTISTS = [
  ["Killa Fonic", ["hip-hop"]], ["Irina Rimes", ["pop"]], ["The Motans", ["pop", "indie"]],
  ["Carla's Dreams", ["pop"]], ["Alina Eremia", ["pop"]], ["Antonia", ["pop"]],
  ["Alex Velea", ["pop", "hip-hop"]], ["Erika Isac", ["pop"]], ["Inna", ["pop"]],
  ["Eva Timush", ["pop"]], ["Minelli", ["pop"]], ["Rareș", ["pop", "indie"]],
  ["Noua Unspe", ["rock"]], ["Holy Molly", ["pop"]],
];

// Freely licensed photos from Wikimedia Commons (CC BY / CC BY-SA), shown with author,
// license and a link to the original. Artists without a free photo keep a monogram.
export const ARTIST_PHOTOS = {
  "Killa Fonic": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/73/Killa_Fonic-2021.jpg/500px-Killa_Fonic-2021.jpg", page: "https://commons.wikimedia.org/wiki/File:Killa_Fonic-2021.jpg", credit: "Global Records, CC BY-SA 4.0" },
  "Irina Rimes": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Irina_rimes_2.jpg/500px-Irina_rimes_2.jpg", page: "https://commons.wikimedia.org/wiki/File:Irina_rimes_2.jpg", credit: "Sticletele, CC BY-SA 4.0" },
  "The Motans": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/90/The_Motans_in_2018.jpg/500px-The_Motans_in_2018.jpg", page: "https://commons.wikimedia.org/wiki/File:The_Motans_in_2018.jpg", credit: "Global Records, LLC, CC BY-SA 4.0" },
  "Carla's Dreams": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/Carla%27s_Dreams_CSD.jpg/500px-Carla%27s_Dreams_CSD.jpg", page: "https://commons.wikimedia.org/wiki/File:Carla%27s_Dreams_CSD.jpg", credit: "Global Records, CC BY-SA 4.0" },
  "Alina Eremia": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e6/Alina_Eremia_-_The_Artist_Awards_2021_01.jpg/500px-Alina_Eremia_-_The_Artist_Awards_2021_01.jpg", page: "https://commons.wikimedia.org/wiki/File:Alina_Eremia_-_The_Artist_Awards_2021_01.jpg", credit: "Global Records, LLC, CC BY-SA 4.0" },
  "Antonia": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/32/Antonia_Iacobescu_%28cropped%29.jpg/500px-Antonia_Iacobescu_%28cropped%29.jpg", page: "https://commons.wikimedia.org/wiki/File:Antonia_Iacobescu_(cropped).jpg", credit: "Ovi Gherman, CC BY-SA 2.0" },
  "Alex Velea": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Alex_Velea_%28Jul_2024%29_%28cropped%29.png/500px-Alex_Velea_%28Jul_2024%29_%28cropped%29.png", page: "https://commons.wikimedia.org/wiki/File:Alex_Velea_(Jul_2024)_(cropped).png", credit: "Europa FM, CC BY 3.0" },
  "Inna": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/Inna_at_Masked_Singer_Romania_2021.jpg/500px-Inna_at_Masked_Singer_Romania_2021.jpg", page: "https://commons.wikimedia.org/wiki/File:Inna_at_Masked_Singer_Romania_2021.jpg", credit: "Global Records, CC BY-SA 4.0" },
  "Minelli": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Minelli_The_Artist_Awards_2019.jpg/500px-Minelli_The_Artist_Awards_2019.jpg", page: "https://commons.wikimedia.org/wiki/File:Minelli_The_Artist_Awards_2019.jpg", credit: "Global Records, LLC, CC BY-SA 4.0" },
  "Holy Molly": { url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Holy_Molly_at_The_Artist_Awards_2021.jpg/500px-Holy_Molly_at_The_Artist_Awards_2021.jpg", page: "https://commons.wikimedia.org/wiki/File:Holy_Molly_at_The_Artist_Awards_2021.jpg", credit: "Global Records, LLC, CC BY-SA 4.0" },
};

// Event kinds: on_sale | sold_out | published (launch coming) | ended | draft
// { key, title, genres, venue, day, org, kind, sold, artists?, onsaleDay?, demo? }
export const EVENTS = [
  // ── Demo organizer (Nocturna Live) — exactly 4 events ──
  { key: "nocturna-opening-night", title: "Nocturna Opening Night", genres: ["indie", "techno"], venue: 1, day: -20, org: 0, kind: "ended", sold: 0.92, artists: ["Paper Lanterns", "Nadia Ferro"] },
  { key: "cluj-electric-weekender", title: "Cluj Electric Weekender", genres: ["techno"], venue: 0, day: 42, org: 0, kind: "on_sale", history: true, onsaleDay: -14, artists: ["Kalt Echo", "Lune Tierce", "Ferrum"] },
  { key: "midnight-bloom", title: "Midnight Bloom", genres: ["indie", "pop"], venue: 0, day: 35, org: 0, kind: "published", demoLaunch: true, sold: 0, artists: ["Iris Novak", "Sorina Vale", "Atlas Garden"] },
  { key: "winter-warehouse", title: "Winter Warehouse", genres: ["techno"], venue: 0, day: 75, org: 0, kind: "draft", sold: 0, artists: ["Delta Nine"] },

  // ── Upcoming ──
  { key: "bassline-theory", title: "Bassline Theory", genres: ["techno"], venue: 5, day: 6, org: 2, kind: "sold_out", sold: 1, artists: ["Kalt Echo", "Mira Voss"] },
  { key: "subterra-04", title: "Subterra 04", genres: ["techno"], venue: 4, day: 13, org: 2, kind: "on_sale", sold: 0.78 },
  { key: "canal-static", title: "Canal Static", genres: ["rock"], venue: 6, day: 9, org: 3, kind: "on_sale", sold: 0.44 },
  { key: "polder-nights-tidepool", title: "Polder Nights: Tidepool", genres: ["indie"], venue: 14, day: 17, org: 3, kind: "on_sale", sold: 0.81, artists: ["Tidepool", "The Quiet Hours"] },
  { key: "sol-ritual", title: "Sol Ritual", genres: ["techno"], venue: 7, day: 21, org: 4, kind: "on_sale", sold: 0.52 },
  { key: "barcelona-boom-bap", title: "Barcelona Boom Bap", genres: ["hip-hop"], venue: 7, day: 28, org: 4, kind: "on_sale", sold: 0.33 },
  { key: "mare-jazz-sessions", title: "Maré Jazz Sessions", genres: ["jazz"], venue: 8, day: 11, org: 5, kind: "on_sale", sold: 0.61 },
  { key: "fado-futuro", title: "Fado Futuro", genres: ["jazz", "indie"], venue: 8, day: 39, org: 5, kind: "on_sale", sold: 0.22 },
  { key: "danube-drift", title: "Danube Drift", genres: ["techno"], venue: 9, day: 15, org: 6, kind: "on_sale", sold: 0.47 },
  { key: "holesovice-heat", title: "Holešovice Heat", genres: ["hip-hop"], venue: 10, day: 24, org: 6, kind: "on_sale", sold: 0.58 },
  { key: "remise-jazz-night", title: "Remise Jazz Night", genres: ["jazz"], venue: 11, day: 8, org: 7, kind: "on_sale", sold: 0.71 },
  { key: "wola-warehouse", title: "Wola Warehouse", genres: ["techno"], venue: 12, day: 19, org: 7, kind: "sold_out", sold: 1 },
  { key: "cerc-pop-live", title: "Cerc Pop Live", genres: ["pop"], venue: 13, day: 33, org: 1, kind: "on_sale", sold: 0.64, artists: ["Cora Bloom", "Sunday Club", "Ada June"] },
  { key: "gradina-indie", title: "Grădina Indie", genres: ["indie"], venue: 3, day: 12, org: 1, kind: "on_sale", sold: 0.39 },
  { key: "depoul-hip-hop-summit", title: "Depoul Hip-Hop Summit", genres: ["hip-hop"], venue: 2, day: 26, org: 1, kind: "on_sale", sold: 0.96, artists: ["Kilo Sud", "Yara Blaze", "Dacian Flow"] },
  { key: "neon-mae-glow-tour", title: "Neon Mae — Glow Tour", genres: ["pop"], venue: 2, day: 45, org: 1, kind: "sold_out", sold: 1, artists: ["Neon Mae", "Luma Rey"] },
  { key: "rock-la-fabrica", title: "Rock la Fabrică", genres: ["rock"], venue: 0, day: 18, org: 1, kind: "on_sale", sold: 0.55 },
  { key: "subsol-sessions-raze-mc", title: "Subsol Sessions: Raze MC", genres: ["hip-hop"], venue: 1, day: 10, org: 1, kind: "on_sale", sold: 0.74, artists: ["Raze MC", "Pavlo K"] },
  { key: "jazz-in-subsol", title: "Jazz în Subsol", genres: ["jazz"], venue: 1, day: 31, org: 1, kind: "on_sale", sold: 0.28 },
  { key: "static-harbor-live", title: "Static Harbor Live", genres: ["rock"], venue: 5, day: 36, org: 2, kind: "on_sale", sold: 0.35, artists: ["Static Harbor", "Brass Teeth"] },
  { key: "werk-9-all-night", title: "Werk 9 All Night", genres: ["techno"], venue: 4, day: 52, org: 2, kind: "published", onsaleInDays: 2, sold: 0 },
  { key: "amsterdam-pop-club", title: "Amsterdam Pop Club", genres: ["pop"], venue: 6, day: 48, org: 3, kind: "on_sale", sold: 0.18 },
  { key: "noorderhal-jazz", title: "Noorderhal Jazz", genres: ["jazz"], venue: 14, day: 60, org: 3, kind: "on_sale", sold: 0.12 },
  { key: "nau-indie-fest", title: "Nau Indie Fest", genres: ["indie"], venue: 7, day: 66, org: 4, kind: "on_sale", sold: 0.26 },
  { key: "lisboa-bass-weekender", title: "Lisboa Bass Weekender", genres: ["techno", "hip-hop"], venue: 8, day: 74, org: 5, kind: "published", onsaleInDays: 5, sold: 0 },
  { key: "budapest-brass-night", title: "Budapest Brass Night", genres: ["jazz", "rock"], venue: 9, day: 57, org: 6, kind: "on_sale", sold: 0.31 },
  { key: "prague-pop-matinee", title: "Prague Pop Matinee", genres: ["pop"], venue: 10, day: 81, org: 6, kind: "on_sale", sold: 0.09 },
  { key: "vistula-rock-fest", title: "Vistula Rock Fest", genres: ["rock"], venue: 12, day: 88, org: 7, kind: "on_sale", sold: 0.21 },
  { key: "wien-waves", title: "Wien Waves", genres: ["indie"], venue: 11, day: 95, org: 7, kind: "on_sale", sold: 0.14 },
  { key: "hala-fabricii-lune-tierce", title: "Hala Fabricii: Lune Tierce", genres: ["techno"], venue: 0, day: 56, org: 1, kind: "on_sale", sold: 0.46, artists: ["Lune Tierce", "Osmo Kahn"] },
  // ── Fictional shows with real artists (marked as demo on the site) ──
  { key: "the-motans-cluj-winter", title: "The Motans: Concert de iarnă", genres: ["pop", "indie"], venue: 0, day: 24, org: 0, kind: "on_sale", sold: 0.71, artists: ["The Motans"] },
  { key: "noua-unspe-subsol", title: "Noua Unspe: Unplugged", genres: ["rock"], venue: 1, day: 16, org: 0, kind: "on_sale", sold: 0.88, artists: ["Noua Unspe"] },
  { key: "killa-fonic-depoul", title: "Killa Fonic Live", genres: ["hip-hop"], venue: 2, day: 21, org: 1, kind: "on_sale", sold: 0.62, artists: ["Killa Fonic"] },
  { key: "irina-rimes-sala-lumina", title: "Irina Rimes: Seară acustică", genres: ["pop"], venue: 13, day: 50, org: 1, kind: "on_sale", sold: 0.43, artists: ["Irina Rimes"] },
  { key: "carlas-dreams-show", title: "Carla's Dreams: Show", genres: ["pop"], venue: 13, day: 64, org: 1, kind: "published", onsaleInDays: 3, sold: 0, artists: ["Carla's Dreams"] },
  { key: "pop-nights-cluj", title: "Pop Nights Cluj", genres: ["pop"], venue: 0, day: 40, org: 0, kind: "on_sale", sold: 0.37, artists: ["Erika Isac", "Eva Timush", "Rareș"] },
  { key: "summer-lights-festival", title: "Summer Lights Festival (demo)", genres: ["pop"], venue: 13, day: 110, org: 1, kind: "on_sale", sold: 0.22, artists: ["Inna", "Alina Eremia", "Antonia", "Alex Velea", "Holy Molly", "Minelli"] },
  { key: "bucharest-beat-marathon", title: "Bucharest Beat Marathon", genres: ["hip-hop", "pop"], venue: 13, day: 102, org: 1, kind: "on_sale", sold: 0.19 },
  { key: "kilo-sud-and-friends", title: "Kilo Sud & Friends", genres: ["hip-hop"], venue: 3, day: 70, org: 1, kind: "on_sale", sold: 0.37, artists: ["Kilo Sud", "Nightshift Twins"] },
  { key: "moth-meridian-unplugged", title: "Moth & Meridian Unplugged", genres: ["indie"], venue: 1, day: 84, org: 1, kind: "on_sale", sold: 0.16, artists: ["Moth & Meridian"] },
  { key: "last-light-festival", title: "Last Light Festival", genres: ["pop", "indie"], venue: 13, day: 118, org: 1, kind: "on_sale", sold: 0.08, artists: ["Neon Mae", "Bright Avenue", "Paper Lanterns", "Ravi & The Glow"] },

  // ── Past ──
  { key: "autumn-static", title: "Autumn Static", genres: ["rock"], venue: 6, day: -12, org: 3, kind: "ended", sold: 0.88 },
  { key: "tiefton-closing", title: "Tiefton Closing", genres: ["techno"], venue: 5, day: -30, org: 2, kind: "ended", sold: 1 },
  { key: "cerc-jazz-evening", title: "Cerc Jazz Evening", genres: ["jazz"], venue: 3, day: -9, org: 1, kind: "ended", sold: 0.76 },
  { key: "lisboa-indie-night", title: "Lisboa Indie Night", genres: ["indie"], venue: 8, day: -40, org: 5, kind: "ended", sold: 0.69 },
  { key: "raze-mc-live", title: "Raze MC Live", genres: ["hip-hop"], venue: 1, day: -25, org: 1, kind: "ended", sold: 0.95, artists: ["Raze MC"] },
];

// Base price of "Wave 1" per genre, in major units.
export const BASE_PRICE = {
  RON: { techno: 129, rock: 119, "hip-hop": 139, indie: 99, jazz: 89, pop: 179 },
  EUR: { techno: 35, rock: 32, "hip-hop": 38, indie: 28, jazz: 25, pop: 45 },
};

export const FIRST_NAMES = ["Ana", "Mihai", "Ioana", "Radu", "Elena", "Vlad", "Sofia", "Andrei", "Maria", "Tudor", "Bianca", "Luca",
  "Clara", "Matei", "Irina", "Paul", "Daria", "Victor", "Alina", "Stefan", "Lena", "Jonas", "Marta", "Tomás", "Inês",
  "Pieter", "Nina", "Hugo", "Zofia", "Bence", "Eva", "Karel", "Julia", "Marco", "Lea", "Filip", "Sara", "Emil", "Noa", "Teo"];
export const LAST_INITIALS = "ABCDEFGHIJKLMNOPRSTUVZ".split("");

// Demo fan: 12 fictional friends, each going to 1–3 events (keys above).
export const FRIEND_TICKETS = [
  ["subsol-sessions-raze-mc", "cerc-pop-live"],
  ["gradina-indie"],
  ["rock-la-fabrica", "hala-fabricii-lune-tierce"],
  ["subsol-sessions-raze-mc"],
  ["cerc-pop-live", "moth-meridian-unplugged"],
  ["hala-fabricii-lune-tierce"],
  ["sol-ritual", "subterra-04"],
  ["jazz-in-subsol"],
  ["bassline-theory"],
  ["gradina-indie", "rock-la-fabrica"],
  ["depoul-hip-hop-summit", "subsol-sessions-raze-mc", "cluj-electric-weekender"],
  ["polder-nights-tidepool"],
];

export const DEMO_FAN = {
  name: "Alex (demo)",
  city: "Cluj-Napoca",
  genres: ["techno", "indie", "hip-hop"],
  tickets: ["subsol-sessions-raze-mc", "raze-mc-live", "nocturna-opening-night"],
  followOrganizers: ["cerc-sonor", "nocturna-live"],
  followArtists: ["Raze MC", "Paper Lanterns", "Kalt Echo"],
};

export const DESCRIPTIONS = {
  techno: [
    "{title} brings {artists} to {venue} for a long night of hypnotic techno on a heavy sound system. Doors open at 22:00, last entry 02:00. Strictly 18+.",
    "{title} îi aduce pe {artists} la {venue}, pentru o noapte lungă de techno hipnotic, pe un sistem de sunet serios. Porțile se deschid la 22:00, ultima intrare la 02:00. Strict 18+.",
  ],
  rock: [
    "{artists} play {venue} for {title}: loud guitars, sing-along choruses and a crowd that knows every word. Doors 19:00, show 20:30.",
    "{artists} cântă la {venue} pentru {title}: chitări tari, refrene cântate de toată sala și un public care știe fiecare vers. Acces 19:00, concert 20:30.",
  ],
  "hip-hop": [
    "{title} with {artists} at {venue}. Live band, guest verses and an after-party with local DJs. Doors 20:00.",
    "{title} cu {artists} la {venue}. Trupă live, invitați surpriză și after-party cu DJ locali. Acces 20:00.",
  ],
  indie: [
    "An intimate evening at {venue}: {artists} perform new songs and old favourites at {title}. Doors 19:30, seated and standing areas.",
    "O seară intimă la {venue}: {artists} cântă piese noi și preferatele publicului la {title}. Acces 19:30, zone cu locuri și în picioare.",
  ],
  jazz: [
    "{title}: {artists} at {venue}, two sets with a short break. Table service available. Doors 19:00, first set 20:00.",
    "{title}: {artists} la {venue}, două seturi cu o pauză scurtă. Servire la masă. Acces 19:00, primul set la 20:00.",
  ],
  pop: [
    "{artists} bring their full live show to {venue} for {title}: big production, lights and every hit. Doors 18:30.",
    "{artists} aduc show-ul complet la {venue} pentru {title}: producție mare, lumini și toate hiturile. Acces 18:30.",
  ],
};
