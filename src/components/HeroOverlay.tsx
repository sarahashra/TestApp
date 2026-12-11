import { memo } from 'react';

/**
 * Static, GPU-composited scrim overlay for the hero carousel.
 * Memoized with no props so slide transitions and parent re-renders never
 * re-render or unmount the overlay node.
 */
export const HeroOverlay = memo(function HeroOverlay() {
  return <div className="hero-overlay" aria-hidden="true" />;
});
