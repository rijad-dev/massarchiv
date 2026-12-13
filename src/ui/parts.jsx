// Kleine wiederverwendbare Bausteine: Passform-Chip, Segment-Regler,
// Akkordeon, Scroll-Reveal, Seitenkopf.

import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';

const GROUP_LABEL = { passt: 'Passt', eng: 'Eng', weit: 'Weit', offen: 'Offen' };

export function FitChip({ group, label, className = '' }) {
  return <span className={`chip fit-${group} ${className}`}>{label ?? GROUP_LABEL[group]}</span>;
}

// Gruppe eines Labels −2..+2 für die Farbe.
export function valueGroup(v) {
  if (v === 0) return 'passt';
  if (v < 0) return 'eng';
  if (v > 0) return 'weit';
  return 'offen';
}

// Fünfstufiger Regler (−2..+2), Auswahl in der Farbe ihrer Gruppe.
export function Segmented({ value, onChange, labels, ariaLabel }) {
  // Eindeutig pro Regler: Gleich beschriftete Regler (Panel und Dialog) dürfen
  // sich die Auswahl-Animation nicht teilen.
  const id = useId();
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-5 gap-1 rounded-pill border border-line bg-canvas p-1">
      {labels.map((label, i) => {
        const v = i - 2;
        const selected = value === v;
        return (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(selected ? null : v)}
            className={`relative h-8 rounded-md px-1 text-[13px] leading-none transition-colors duration-200 ${selected ? '' : 'text-ink-2 hover:text-ink'}`}
          >
            {selected && (
              <motion.span
                layoutId={`seg-${id}`}
                className={`absolute inset-0 rounded-md fit-${valueGroup(v)}`}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className={`relative ${selected ? `fit-${valueGroup(v)} bg-transparent` : ''}`}>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Accordion({ title, hint, icon: Icon, open, onToggle, children }) {
  return (
    <div className="border-t border-[#efefef]">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-3.5 text-left">
        {Icon && (
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-canvas text-ink-2">
            <Icon size={17} strokeWidth={1.5} />
          </span>
        )}
        <span className="flex-1">
          <span className="block text-[15px]">{title}</span>
          {hint && <span className="block text-[13px] text-ink-3">{hint}</span>}
        </span>
        <ChevronDown size={17} strokeWidth={1.5} className={`text-ink-3 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="pb-5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Blendet Inhalte beim Hereinscrollen gestaffelt ein.
export function Reveal({ as: Tag = 'div', index = 0, className = '', children, ...rest }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true);
        io.disconnect();
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${inView ? 'is-in' : ''} ${className}`} style={{ '--i': index }} {...rest}>
      {children}
    </Tag>
  );
}

// Großer Titel, Zeile für Zeile maskiert eingeblendet.
export function DisplayTitle({ lines, className = '' }) {
  return (
    <h1 className={`t-display ${className}`}>
      {lines.map((line, i) => (
        <span key={line} className="line-mask" style={{ '--i': i }}>
          <span>{line}</span>
        </span>
      ))}
    </h1>
  );
}

// Kopf jeder Ansicht: Titel, darunter ein Satz und rechts die Aktionen.
// Kompakt gehalten, damit der Inhalt früh sichtbar ist.
export function PageHead({ title, titleKey, text, children }) {
  return (
    <section className="mb-6">
      <DisplayTitle key={titleKey ?? title} lines={[title]} />
      {(text || children) && (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {text && <p className="max-w-[56ch] text-[16px] leading-snug text-ink-2">{text}</p>}
          {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
      )}
    </section>
  );
}
