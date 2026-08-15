/**
 * Recorded Odoo wire payloads.
 *
 * ⚠️  These are hand-authored from the Odoo 17 external API documentation and
 * the `appointment` / `product` / `res.company` model definitions. They have
 * NOT yet been captured from Soft Spa's own instance.
 *
 * When staging credentials arrive, run `pnpm --filter @softspa/odoo record`
 * against the real database and replace these wholesale. Anything that
 * differs is a genuine finding, and the contract tests will say exactly which
 * field moved.
 *
 * The deliberate awkwardness — `false` instead of `""`, `[id, name]` tuples,
 * a company with no coordinates — is how Odoo actually behaves, and it is the
 * point of having fixtures at all.
 */

export const UID = 7;

export const companiesArabic = [
  {
    id: 1,
    name: "سوفت سبا — المدينة المنورة",
    street: "حي الأزهري",
    city: "المدينة المنورة",
    phone: "+966148000000",
    partner_id: [11, "سوفت سبا — المدينة المنورة"],
    x_softspa_published: true,
    x_softspa_slug: "al-madinah",
  },
  {
    id: 2,
    name: "سوفت سبا بلس — الرياض",
    street: "حي الملقا",
    city: "الرياض",
    phone: "+966118000000",
    partner_id: [12, "سوفت سبا بلس — الرياض"],
    x_softspa_published: true,
    x_softspa_slug: "riyadh-plus",
  },
  {
    id: 3,
    name: "سوفت سبا — شمال الرياض",
    // Odoo returns `false`, not an empty string, for an unset char field.
    street: false,
    city: "الرياض",
    phone: false,
    partner_id: [13, "سوفت سبا — شمال الرياض"],
    x_softspa_published: false,
    // A branch created before an administrator filled in the slug.
    x_softspa_slug: false,
  },
];

export const companiesEnglish = [
  {
    id: 1,
    name: "Soft Spa — Al-Madinah",
    street: "Al-Azhari District",
    city: "Al-Madinah",
    phone: "+966148000000",
    partner_id: [11, "Soft Spa — Al-Madinah"],
    x_softspa_published: true,
    x_softspa_slug: "al-madinah",
  },
  {
    id: 2,
    name: "Soft Spa Plus — Riyadh",
    street: "Al-Malqa District",
    city: "Riyadh",
    phone: "+966118000000",
    partner_id: [12, "Soft Spa Plus — Riyadh"],
    x_softspa_published: true,
    x_softspa_slug: "riyadh-plus",
  },
  {
    id: 3,
    name: "Soft Spa — North Riyadh",
    street: false,
    city: "Riyadh",
    phone: false,
    partner_id: [13, "Soft Spa — North Riyadh"],
    x_softspa_published: false,
    x_softspa_slug: false,
  },
];

export const partnerGeo = [
  { id: 11, partner_latitude: 24.4686, partner_longitude: 39.6142 },
  { id: 12, partner_latitude: 24.7743, partner_longitude: 46.6386 },
  // Odoo initialises these to 0.0, which is a point in the Atlantic.
  { id: 13, partner_latitude: 0, partner_longitude: 0 },
];

export const productsArabic = [
  {
    id: 101,
    name: "حمّام مغربي",
    description_sale: "تقشير وتنعيم يعيد لبشرتك صفاءها.",
    list_price: 350.0,
    categ_id: [5, "العناية بالجسم"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: "حمام-مغربي",
    x_softspa_appointment_type_id: [21, "حمّام مغربي"],
  },
  {
    id: 102,
    name: "مساج استرخائي",
    // An untranslated description: Odoo falls back to the source term.
    description_sale: false,
    list_price: 420.0,
    categ_id: [6, "المساج"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [22, "مساج استرخائي"],
  },
  {
    id: 104,
    name: "مانيكير وبديكير",
    description_sale: "عناية كاملة باليدين والقدمين.",
    list_price: 220.0,
    categ_id: [7, "العناية بالأظافر"],
    // Riyadh only.
    company_id: [2, "سوفت سبا بلس — الرياض"],
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [24, "مانيكير وبديكير"],
  },
  {
    id: 201,
    name: "باقة الهدوء",
    description_sale: "حمّام مغربي ومساج استرخائي في زيارة واحدة.",
    list_price: 690.0,
    categ_id: [9, "الباقات"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [25, "باقة الهدوء"],
  },
  {
    id: 105,
    name: "خدمة غير منشورة",
    description_sale: false,
    list_price: 100.0,
    // The root category Odoo creates on every database.
    categ_id: [1, "All"],
    company_id: false,
    type: "service",
    x_softspa_published: false,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: false,
  },
];

export const productsEnglish = [
  {
    id: 101,
    name: "Moroccan Bath",
    description_sale: "Exfoliation and softening that restores your skin's clarity.",
    list_price: 350.0,
    categ_id: [5, "Body care"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: "حمام-مغربي",
    x_softspa_appointment_type_id: [21, "Moroccan Bath"],
  },
  {
    id: 102,
    name: "Relaxation Massage",
    description_sale: "An unhurried session that begins where tiredness ends.",
    list_price: 420.0,
    categ_id: [6, "Massage"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [22, "Relaxation Massage"],
  },
  {
    id: 104,
    name: "Manicure & Pedicure",
    description_sale: "Complete care for hands and feet.",
    list_price: 220.0,
    categ_id: [7, "Nail care"],
    company_id: [2, "Soft Spa Plus — Riyadh"],
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [24, "Manicure & Pedicure"],
  },
  {
    id: 201,
    name: "The Calm Package",
    description_sale: "A Moroccan bath and a relaxation massage in one visit.",
    list_price: 690.0,
    categ_id: [9, "Packages"],
    company_id: false,
    type: "service",
    x_softspa_published: true,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: [25, "The Calm Package"],
  },
  {
    id: 105,
    name: "Unpublished service",
    description_sale: false,
    list_price: 100.0,
    categ_id: [1, "All"],
    company_id: false,
    type: "service",
    x_softspa_published: false,
    x_softspa_slug: false,
    x_softspa_appointment_type_id: false,
  },
];

/**
 * `appointment_duration` is a float number of HOURS. 1.5 is ninety minutes.
 * Reading it as minutes turns a ninety-minute massage into a slot of one and
 * a half minutes, and the resulting grid still looks plausible.
 */
export const appointmentTypes = [
  { id: 21, name: "حمّام مغربي", appointment_duration: 1.0, resource_ids: [31, 32] },
  { id: 22, name: "مساج استرخائي", appointment_duration: 1.5, resource_ids: [33] },
  { id: 24, name: "مانيكير وبديكير", appointment_duration: 1.0, resource_ids: [34] },
  { id: 25, name: "باقة الهدوء", appointment_duration: 2.5, resource_ids: [31, 33] },
];

export const pricelists = [{ id: 3 }];

/** Odoo datetimes are naive strings in UTC, with no timezone marker. */
export const addonSlots = {
  slots: [
    { start: "2026-08-16 07:00:00", end: "2026-08-16 08:00:00", resource_ids: [31], remaining: 1 },
    { start: "2026-08-16 08:00:00", end: "2026-08-16 09:00:00", resource_ids: [31], remaining: 2 },
    // A fully booked slot. The client filters these out rather than showing a
    // time the customer cannot take.
    { start: "2026-08-16 09:00:00", end: "2026-08-16 10:00:00", resource_ids: [32], remaining: 0 },
    { start: "2026-08-16 14:00:00", end: "2026-08-16 15:00:00", resource_ids: [32], remaining: 1 },
  ],
};

export const addonHold = {
  hold_token: "hold_01JQZ8W7K5N2M4P6R8T0V2X4Y6",
  expires_at: "2026-08-15 07:10:00",
  price: 350.0,
  currency: "SAR",
  duration_minutes: 60,
};

export const addonBooking = {
  event_id: 5001,
  reference: "SS-2026-000123",
  start: "2026-08-16 07:00:00",
  stop: "2026-08-16 08:00:00",
  status: "confirmed",
  price: 350.0,
  currency: "SAR",
  partner_id: 908,
  invoice_id: null,
};
