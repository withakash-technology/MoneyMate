import React from 'react';
import Svg, { Rect } from 'react-native-svg';

// Tiny bar chart of daily values. Used inside the hero card, so it draws in
// white: faint bars for the days, a solid one for the busiest day.
const Sparkline = ({ data = [], width = 300, height = 52, gap = 3 }) => {
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.value));
  const barW = Math.max(2, (width - gap * (data.length - 1)) / data.length);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const MIN = 3; // empty days still show a stub so the rhythm reads

  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {data.map((d, i) => {
        const h = Math.max(MIN, (d.value / max) * height);
        return (
          <Rect
            key={i}
            x={i * (barW + gap)}
            y={height - h}
            width={barW}
            height={h}
            rx={Math.min(barW / 2, 3)}
            fill="#FFFFFF"
            opacity={d.value === 0 ? 0.18 : i === peak ? 1 : 0.5}
          />
        );
      })}
    </Svg>
  );
};

export default Sparkline;
