import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Contact, contactErrors } from './quote';

export const QUOTE_FORM = 'quote-form';

const FIELDS = [
  { id: 'name', label: 'Your name', type: 'text', autoComplete: 'name', inputMode: 'text' },
  { id: 'phone', label: 'Phone number', type: 'tel', autoComplete: 'tel', inputMode: 'tel' },
  { id: 'email', label: 'Email', type: 'email', autoComplete: 'email', inputMode: 'email' },
] as const;

interface Props {
  contact: Contact;
  onChange: (contact: Contact) => void;
  // The request as an email (mailto:) and as plain text, with the details in it
  href: string;
  text: string;
}

/**
 * The customer's details, under their colours. The card's Request a quote button submits it: the
 * whole request opens as an email in their mail app, for them to send. Without a mail app the copy
 * button gives the same text.
 */
export const QuoteForm: React.FC<Props> = ({ contact, onChange, href, text }) => {
  const form = useRef<HTMLFormElement>(null);
  const [tried, setTried] = useState(false);
  const [opened, setOpened] = useState(false);
  const [copied, setCopied] = useState(false);
  // The message is under the fields: bring it into view
  const ready = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (opened) ready.current?.scrollIntoView({ block: 'nearest' });
  }, [opened]);
  const errors = contactErrors(contact);
  const valid = !Object.keys(errors).length;

  return (
    <form
      id={QUOTE_FORM}
      ref={form}
      noValidate
      aria-labelledby="quote-title"
      className="mt-5 lg:mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        const first = FIELDS.find((f) => errors[f.id]);
        if (first) {
          form.current?.querySelector<HTMLInputElement>(`[name=${first.id}]`)?.focus({ preventScroll: true });
          document.activeElement?.scrollIntoView({ block: 'nearest' });
          return;
        }
        setOpened(true);
        window.location.href = href;
      }}
    >
      <h2 id="quote-title" className="text-[12px] font-semibold uppercase tracking-[0.16em] text-spruce-soft">
        Your details
      </h2>
      <div className="mt-2.5 space-y-2 lg:mt-2">
        {FIELDS.map((f) => {
          const error = tried ? errors[f.id] : undefined;
          return (
            <div key={f.id}>
              <input
                name={f.id}
                type={f.type}
                autoComplete={f.autoComplete}
                inputMode={f.inputMode}
                aria-label={f.label}
                placeholder={f.label}
                required
                aria-invalid={!!error}
                aria-describedby={error ? `quote-${f.id}-error` : undefined}
                value={contact[f.id]}
                onChange={(e) => {
                  setOpened(false);
                  setCopied(false);
                  onChange({ ...contact, [f.id]: e.target.value });
                }}
                className={`h-11 w-full scroll-mb-36 scroll-mt-[46vh] rounded-xl border bg-white px-4 text-[16px] text-spruce placeholder:text-spruce-soft focus:border-spruce focus:outline-none lg:h-10 lg:scroll-mb-8 lg:scroll-mt-4 lg:text-[14px] ${error ? 'border-[#9b3d33]' : 'border-line'}`}
              />
              {error && (
                <p id={`quote-${f.id}-error`} className="mt-1 px-1 text-[13px] text-[#9b3d33]">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {opened && valid && (
          <div ref={ready} data-testid="quote-ready" className="mt-3 scroll-mb-28 lg:scroll-mb-6 rounded-xl bg-mist px-4 py-3 text-[13px] leading-relaxed text-spruce">
            Your request is ready in your email app, with your details and colours. Press Send there to send it to us.
            <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-semibold">
              <a href={href} data-testid="quote-email" className="underline underline-offset-4">
                Open the email again
              </a>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined)}
                className="flex items-center gap-1.5 underline underline-offset-4"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy the request'}
              </button>
            </span>
          </div>
        )}
      </div>
    </form>
  );
};
