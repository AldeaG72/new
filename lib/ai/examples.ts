import type { GeneratedEvent } from "./schema";

// Spec D1: the three clickable examples have answers generated in advance and saved, so they
// appear instantly and cost nothing. venue_name is resolved to the venue id at runtime.
export type Example = { prompt: { en: string; ro: string }; venueName: string; draft: Omit<GeneratedEvent, "venue_id"> };

export const EXAMPLES: Example[] = [
  {
    prompt: {
      en: "Rock concert in Cluj, 2,000 places, 15 March, audience aged 20–35, I want to sell out in 3 weeks.",
      ro: "Concert rock în Cluj, 2.000 de locuri, 15 martie, public 20–35 de ani, vreau să vând tot în 3 săptămâni.",
    },
    venueName: "Hala Fabricii",
    draft: {
      title: "Ides of March: Rock în Hală",
      description_en:
        "Three loud bands, one warehouse. Ides of March fills Hala Fabricii with riff-heavy rock, a light show built for the hall and a crowd that sings every chorus. Doors 19:00, first band 20:00.",
      description_ro:
        "Trei trupe zgomotoase, o singură hală. Ides of March umple Hala Fabricii cu rock plin de riffuri, un show de lumini construit pentru hală și un public care cântă fiecare refren. Acces 19:00, prima trupă la 20:00.",
      genres: ["rock"],
      starts_at_local: "2027-03-15T20:00",
      currency: "RON",
      ticket_types: [
        { name: "Early Bird", wave: 0, price: 89, quantity: 300 },
        { name: "Wave 1", wave: 1, price: 119, quantity: 800 },
        { name: "Wave 2", wave: 2, price: 139, quantity: 700 },
        { name: "VIP", wave: null, price: 289, quantity: 200 },
      ],
      max_per_order: 4,
      launch: { presale_followers: true, presale_hours_before: 24, onsale_days_from_now: 5, queue_rate_per_min: 300 },
      upsells: [
        { kind: "parking", name_en: "Parking", name_ro: "Parcare", price: 40 },
        { kind: "merch", name_en: "Ides of March T-shirt", name_ro: "Tricou Ides of March", price: 89 },
      ],
      social_post: "15 martie, Hala Fabricii: trei trupe, 2.000 de oameni, un singur refren. Early Bird de la 89 lei — doar 300 de bilete. 🎸",
      why: {
        prices: "Rock la Fabrică, in the same hall, sells Wave 1 at 119 RON and is 55% sold; 3 comparable Cluj events price Wave 1 at 119–139 RON.",
        quantities: "A 15% Early Bird (300) drives the first-day spike; comparable Cluj events sold their Early Bird within 2–3 days.",
        date: "15 March is a Monday-free weekend window for a 20–35 audience; comparable Cluj rock shows start at 20:00.",
        venue: "Hala Fabricii holds exactly 2,000 people — the only Cluj venue matching your capacity.",
        launch: "To sell out in 3 weeks, open 3 weeks before the date with a 24 h follower presale; 300/min matches ~1,000 concurrent checkouts.",
        upsells: "Parking makes sense for a 2,000-person venue; merch is offered at 89 RON like other Cluj rock nights.",
      },
    },
  },
  {
    prompt: {
      en: "Techno night in Berlin for about 1,800 people on a Saturday in late April, two headliners, long set until morning.",
      ro: "Noapte techno în Berlin pentru aproximativ 1.800 de oameni, într-o sâmbătă de la sfârșitul lui aprilie, doi headlineri, set lung până dimineața.",
    },
    venueName: "Werk 9",
    draft: {
      title: "Werk 9: Dawn Protocol",
      description_en:
        "Two headliners, one long night. Dawn Protocol runs from 23:00 until the light comes in, on a sound system tuned for the room. Strictly 18+, no photos on the floor.",
      description_ro:
        "Doi headlineri, o noapte lungă. Dawn Protocol ține de la 23:00 până se face lumină, pe un sistem de sunet acordat pentru sală. Strict 18+, fără fotografii pe ring.",
      genres: ["techno"],
      starts_at_local: "2027-04-24T23:00",
      currency: "EUR",
      ticket_types: [
        { name: "Early Bird", wave: 0, price: 26, quantity: 270 },
        { name: "Wave 1", wave: 1, price: 35, quantity: 630 },
        { name: "Wave 2", wave: 2, price: 42, quantity: 720 },
        { name: "VIP", wave: null, price: 88, quantity: 180 },
      ],
      max_per_order: 4,
      launch: { presale_followers: true, presale_hours_before: 24, onsale_days_from_now: 7, queue_rate_per_min: 400 },
      upsells: [{ kind: "merch", name_en: "Dawn Protocol tote bag", name_ro: "Sacoșă Dawn Protocol", price: 20 }],
      social_post: "Sat 24 April, Werk 9: two headliners, 23:00 until sunrise. Early Bird €26, only 270 tickets.",
      why: {
        prices: "Subterra 04 at the same venue sells Wave 1 at 35 EUR and is 78% sold; Bassline Theory in Berlin sold out at a similar ladder.",
        quantities: "Berlin techno nights sell fast (78–100% sold), so Wave 2 gets the largest share to capture late demand at 42 EUR.",
        date: "Late-April Saturdays avoid the Easter weekend; comparable Berlin nights start at 23:00.",
        venue: "Werk 9 holds 1,800 — matches your size; Halle am Kanal (5,000) would look empty.",
        launch: "Bassline Theory sold out, so expect a spike: 400/min with a 24 h follower presale keeps checkout under capacity.",
        upsells: "No parking (city-centre club, public transport); merch is a light 20 EUR item.",
      },
    },
  },
  {
    prompt: {
      en: "Intimate jazz evening in Bucharest, about 900 seats, early February, audience 30+.",
      ro: "Seară de jazz intimă în București, aproximativ 900 de locuri, început de februarie, public 30+.",
    },
    venueName: "Grădina Tei",
    draft: {
      title: "Februarie în Do Minor",
      description_en:
        "A quartet, a quiet room and a long winter evening. Two sets with a short interval, table service and a sound balanced for listening, not shouting.",
      description_ro:
        "Un cvartet, o sală liniștită și o seară lungă de iarnă. Două seturi cu o pauză scurtă, servire la masă și un sunet echilibrat pentru ascultat, nu pentru strigat.",
      genres: ["jazz"],
      starts_at_local: "2027-02-04T20:00",
      currency: "RON",
      ticket_types: [
        { name: "Early Bird", wave: 0, price: 69, quantity: 135 },
        { name: "Wave 1", wave: 1, price: 89, quantity: 315 },
        { name: "Wave 2", wave: 2, price: 109, quantity: 360 },
        { name: "Table for two (VIP)", wave: null, price: 229, quantity: 90 },
      ],
      max_per_order: 4,
      launch: { presale_followers: true, presale_hours_before: 24, onsale_days_from_now: 3, queue_rate_per_min: 150 },
      upsells: [{ kind: "vip_upgrade", name_en: "Bottle of wine at your table", name_ro: "Sticlă de vin la masă", price: 120 }],
      social_post: "4 februarie, Grădina Tei: o seară de jazz pentru ascultat. Early Bird 69 lei, mese pentru doi la 229 lei.",
      why: {
        prices: "Cerc Jazz Evening at Grădina Tei sold 76% at 89 RON Wave 1; Bucharest jazz audiences 30+ accept a 109 RON last wave.",
        quantities: "A 10% table allocation (90) fits a seated 900-place room; comparable jazz nights sell steadily, so waves are evenly sized.",
        date: "Early-February weekdays are quiet for concerts in Bucharest, giving the event less competition.",
        venue: "Grădina Tei holds 900 — exactly your size; Sala Lumina (12,000) is far too big for an intimate show.",
        launch: "Jazz demand is steady, not spiky: a 150/min queue rate is plenty for a 900-seat room.",
        upsells: "A wine upgrade suits table service and a 30+ audience; no parking upsell for a 900-seat venue.",
      },
    },
  },
];
