export interface EventEntry {
  id: string;
  type: string;
  date: string; // yyyy-mm-dd
  start: string; // HH:MM
  end: string; // HH:MM
  venue: string;
  location: string;
  setting: "" | "Indoor" | "Outdoor";
  guests: string;
  locations: number;
  notes: string;
}

export interface Customer {
  name: string;
  whatsapp: string;
  email: string;
  city: string;
  contact: "WhatsApp" | "Phone call" | "Email";
  notes: string;
}

export interface PackageState {
  events: EventEntry[];
  /** eventId → serviceId → quantity (photography / videography). */
  eventServices: Record<string, Record<string, number>>;
  /** serviceId → quantity (albums, frames, add-ons, digital). */
  extras: Record<string, number>;
  customer: Customer;
  promo: string;
  source: "manual" | "assistant" | "package";
  sourceLabel: string;
  assistantNotes: string[];
}

export const emptyCustomer: Customer = { name: "", whatsapp: "", email: "", city: "", contact: "WhatsApp", notes: "" };

export const emptyState = (): PackageState => ({
  events: [],
  eventServices: {},
  extras: {},
  customer: { ...emptyCustomer },
  promo: "",
  source: "manual",
  sourceLabel: "",
  assistantNotes: [],
});

let n = 0;
export const newId = () => `e${Date.now().toString(36)}${(n++).toString(36)}`;

export const newEvent = (type: string, over: Partial<EventEntry> = {}): EventEntry => ({
  id: newId(),
  type,
  date: "",
  start: "",
  end: "",
  venue: "",
  location: "",
  setting: "",
  guests: "",
  locations: 1,
  notes: "",
  ...over,
});
