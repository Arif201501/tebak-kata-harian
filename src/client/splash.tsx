import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';

// Deliberately light: no game logic, no word lists, no Tailwind import.
// All styling for this view lives inline in splash.html so the first paint
// happens before the JS bundle even loads.

/** Day number, 2026-12-07 = #1 (same epoch as src/shared/logic.ts). */
const dayNumber = (): number => {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((today - Date.UTC(2026, 11, 7)) / 86400000) + 1;
};

export const Splash = () => {
  return (
    <div className="tkh-splash">
      <div className="tkh-splash-card">
        <div className="tkh-splash-tiles" aria-hidden="true">
          <span className="tkh-mini-tile tkh-green">T</span>
          <span className="tkh-mini-tile tkh-yellow">E</span>
          <span className="tkh-mini-tile tkh-grey">B</span>
          <span className="tkh-mini-tile tkh-green">A</span>
          <span className="tkh-mini-tile tkh-yellow">K</span>
        </div>
        <h1 className="tkh-splash-title">TEBAK KATA HARIAN</h1>
        <p className="tkh-splash-sub">
          Day #{dayNumber()} — a new 5-letter word puzzle every day. Guess it
          in 6 tries.
        </p>
        <button
          className="tkh-splash-button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Play today&apos;s puzzle
        </button>
        <p className="tkh-splash-user">
          {context.username ? `Playing as u/${context.username}` : ''}
        </p>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
