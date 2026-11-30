// Admin navigation (inspired by classic ticketing back offices, adapted to biletzel).
// Each rail section opens a flyout with grouped links.
export type NavItem = { key: string; href: string };
export type NavGroup = { key: string; items: NavItem[] };
export type NavSection = { key: string; icon: string; href?: string; groups?: NavGroup[] };

export const ADMIN_NAV: NavSection[] = [
  { key: "dashboard", icon: "gauge", href: "/admin" },
  {
    key: "tickets",
    icon: "ticket",
    groups: [
      { key: "tickets", items: [{ key: "manageTickets", href: "/admin/tickets" }, { key: "templates", href: "/admin/tickets/templates" }] },
      {
        key: "accreditations",
        items: [
          { key: "accGroups", href: "/admin/accreditations/groups" },
          { key: "accImports", href: "/admin/accreditations/imports" },
          { key: "accUpload", href: "/admin/accreditations/upload" },
          { key: "accList", href: "/admin/accreditations" },
        ],
      },
      {
        key: "pos",
        items: [
          { key: "posManage", href: "/admin/pos" },
          { key: "posStock", href: "/admin/pos/stock" },
          { key: "posByCashier", href: "/admin/pos/by-cashier" },
          { key: "posByPos", href: "/admin/pos/by-pos" },
        ],
      },
    ],
  },
  {
    key: "reports",
    icon: "chart",
    groups: [
      {
        key: "reports",
        items: [
          { key: "reportsOverview", href: "/admin/reports" },
          { key: "repAccounting", href: "/admin/reports/accounting" },
          { key: "repSales", href: "/admin/reports/sales" },
          { key: "repDemographics", href: "/admin/reports/demographics" },
          { key: "repTraffic", href: "/admin/reports/traffic" },
          { key: "repDaily", href: "/admin/reports/daily" },
          { key: "repBundles", href: "/admin/reports/bundles" },
          { key: "repInstalments", href: "/admin/reports/instalments" },
          { key: "repArtists", href: "/admin/reports/artists" },
        ],
      },
    ],
  },
  {
    key: "sales",
    icon: "coins",
    groups: [
      {
        key: "operations",
        items: [
          { key: "orders", href: "/admin/sales/orders" },
          { key: "invoices", href: "/admin/sales/invoices" },
          { key: "deliveries", href: "/admin/sales/deliveries" },
          { key: "refunds", href: "/admin/sales/refunds" },
          { key: "agreements", href: "/admin/sales/agreements" },
          { key: "transactions", href: "/admin/sales/transactions" },
        ],
      },
    ],
  },
  {
    key: "catalog",
    icon: "box",
    groups: [
      {
        key: "inventory",
        items: [
          { key: "events", href: "/admin/catalog" },
          { key: "organizers", href: "/admin/catalog/organizers" },
          { key: "venues", href: "/admin/catalog/venues" },
          { key: "artists", href: "/admin/catalog/artists" },
        ],
      },
    ],
  },
  {
    key: "customers",
    icon: "users",
    groups: [{ key: "customers", items: [{ key: "allCustomers", href: "/admin/customers" }, { key: "online", href: "/admin/customers/online" }, { key: "customerGroups", href: "/admin/customers/groups" }] }],
  },
  { key: "marketing", icon: "megaphone", groups: [{ key: "promotions", items: [{ key: "promoCodes", href: "/admin/marketing" }] }] },
  { key: "content", icon: "layout", groups: [{ key: "media", items: [{ key: "mediaGallery", href: "/admin/content" }] }] },
  { key: "system", icon: "settings", groups: [{ key: "tools", items: [{ key: "cache", href: "/admin/system" }, { key: "indexes", href: "/admin/system/indexes" }] }] },
];
