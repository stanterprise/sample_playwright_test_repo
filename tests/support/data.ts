// Seed data that mirrors app/server.mjs.
export const products = {
  trailShoes: { id: 1, sku: "ACM-1001", name: "Trail Running Shoes", price: 12900 },
  hikingBoots: { id: 2, sku: "ACM-1002", name: "Waterproof Hiking Boots", price: 18950, stock: 3 },
  rainJacket: { id: 4, sku: "ACM-1004", name: "Insulated Rain Jacket", price: 21900, stock: 0 },
  campStove: { id: 7, sku: "ACM-1007", name: "Camp Stove", price: 6499 },
  headlamp: { id: 8, sku: "ACM-1008", name: "Headlamp 400lm", price: 3999 },
  bottle: { id: 10, sku: "ACM-1010", name: "Insulated Water Bottle", price: 2999 },
} as const;

export const STANDARD_SHIPPING = 599;
export const EXPRESS_SHIPPING = 1499;

export const cards = {
  valid: "4242 4242 4242 4242",
  declined: "4000 0000 0000 0002",
} as const;

// Shared seeded accounts: sign in with them, but never mutate their data.
export const customer = { email: "casey@acme.test", password: "demo-pass", name: "Casey Customer" } as const;
export const admin = { email: "ada@acme.test", password: "admin-pass", name: "Ada Admin" } as const;
export const adminStorageState = ".auth/admin.json";

export const runEmailSuffix = `@run-${process.env.ACME_RUN_TAG ?? "local"}.acme.test`;

export type Country = "US" | "CA" | "GB" | "DE";
export type Address = { name: string; address: string; city: string; zip: string; country: Country };

const cities: Record<Country, Omit<Address, "name" | "country">> = {
  US: { address: "350 5th Ave", city: "New York", zip: "10118" },
  CA: { address: "290 Bremner Blvd", city: "Toronto", zip: "M5V 3L9" },
  GB: { address: "221B Baker Street", city: "London", zip: "NW1 6XE" },
  DE: { address: "Pariser Platz 1", city: "Berlin", zip: "10117" },
};

export function buildAddress(overrides: Partial<Address> = {}): Address {
  const country = overrides.country ?? "US";
  return { name: "Jordan Tester", country, ...cities[country], ...overrides };
}

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${runEmailSuffix}`;
}
