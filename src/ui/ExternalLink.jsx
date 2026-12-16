// Link nach draußen: Ein normaler Klick geht über den Server an den
// eingestellten Browser (siehe lib/external.js). Mit Strg, Umschalt oder der
// mittleren Taste bleibt es beim gewohnten Verhalten des App-Fensters.

import React from 'react';
import { openExternal } from '../lib/external.js';

export default function ExternalLink({ href, onClick, children, ...rest }) {
  const click = (e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openExternal(href);
  };
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={click} {...rest}>
      {children}
    </a>
  );
}
