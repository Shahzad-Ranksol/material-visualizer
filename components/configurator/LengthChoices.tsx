import React from 'react';
import { Check } from 'lucide-react';
import { APP } from '../../apps';
import { formatPrice, lengthOptions, priceFor } from './pricing';

interface Props {
  // The design the prices are for (a style option id, or the photo's own)
  design: string;
  activeId: string | null;
  onPick: (lengthId: string) => void;
}

/**
 * The length step: one card per length on the price list (100 m, 1000 m), each with the total for
 * the chosen design and what that comes to per metre. Side by side on every screen.
 */
export const LengthChoices: React.FC<Props> = ({ design, activeId, onPick }) => (
  <div className="grid grid-cols-2 gap-2.5">
    {lengthOptions(APP).map((l) => {
      const total = priceFor(APP, design, l.id);
      const active = l.id === activeId;
      return (
        <button
          key={l.id}
          type="button"
          data-testid="length-card"
          data-length={l.id}
          aria-pressed={active}
          onClick={() => onPick(l.id)}
          className={`relative rounded-xl border bg-white px-4 pb-4 pt-5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-spruce ${
            active ? 'border-spruce shadow-[0_10px_24px_-14px_rgba(30,43,41,0.6)]' : 'border-line [@media(hover:hover)]:hover:border-spruce/40'
          }`}
        >
          {active && (
            <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-spruce text-paper">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          )}
          <span className="block font-serif text-[30px] leading-none text-spruce">{l.label}</span>
          <span className="mt-1 block text-[12px] font-medium uppercase tracking-[0.12em] text-spruce-soft">of fencing</span>
          <span className="mt-4 block h-px bg-line" />
          {total === null ? (
            <span className="mt-3 block text-[14px] text-spruce-soft">Price on request</span>
          ) : (
            <>
              <span data-testid="length-price" className="mt-3 block text-[22px] font-semibold leading-tight text-spruce">
                {formatPrice(APP, total)}
              </span>
              <span className="mt-0.5 block text-[13px] text-spruce-soft">{formatPrice(APP, total / l.metres, true)} per metre</span>
            </>
          )}
        </button>
      );
    })}
  </div>
);
