// The customer's details for a quote (an app with `quoteForm`). Pure, unit-tested. They live in the
// page only: never in the link, never stored.

export interface Contact {
  name: string;
  phone: string;
  email: string;
}

export const NO_CONTACT: Contact = { name: '', phone: '', email: '' };

/** What is missing or mistyped, per field, in words for the customer. */
export const contactErrors = ({ name, phone, email }: Contact): Partial<Record<keyof Contact, string>> => {
  const digits = phone.replace(/\D/g, '').length;
  return {
    ...(name.trim() ? {} : { name: 'Please enter your name.' }),
    ...(/^[+\d\s().-]+$/.test(phone.trim()) && digits >= 7 && digits <= 15 ? {} : { phone: 'Please enter a phone number we can call.' }),
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? {} : { email: 'Please enter an email address, like name@example.com.' }),
  };
};

/** The request in words: the choices, the design's link, and the customer's details when given. */
export const quoteText = (noun: string, room: string, rows: { title: string; value: string }[], link: string, contact?: Contact): string =>
  [
    'Hello,',
    `I'd like a quote for this ${noun} design (${room}):`,
    rows.map((r) => `• ${r.title}: ${r.value}`).join('\n'),
    ...(contact ? [`My details:\nName: ${contact.name.trim()}\nPhone: ${contact.phone.trim()}\nEmail: ${contact.email.trim()}`] : []),
    `Design link: ${link}\n`,
  ].join('\n\n');
