import React from 'react';

interface ZavarehBackdropProps {
  subtle?: boolean;
}

const MOTES = [
  { left: '12%', bottom: '18%', delay: '0s', duration: '7.5s', size: 'w-2 h-2' },
  { left: '26%', bottom: '28%', delay: '1.8s', duration: '8.2s', size: 'w-1.5 h-1.5' },
  { left: '44%', bottom: '14%', delay: '3.1s', duration: '6.8s', size: 'w-2 h-2' },
  { left: '68%', bottom: '22%', delay: '0.9s', duration: '8.8s', size: 'w-1.5 h-1.5' },
  { left: '84%', bottom: '16%', delay: '2.4s', duration: '7.1s', size: 'w-2.5 h-2.5' },
  { left: '91%', bottom: '32%', delay: '4.2s', duration: '9s', size: 'w-1.5 h-1.5' },
];

/**
 * Animated SVG backdrop inspired by Zavareh's architectural heritage:
 * 1. Eight-lobed turquoise fountain (حوض هشت‌پر فیروزه‌ای)
 * 2. Seljuk carved stucco arabesque rosettes (گچ‌بری اسلیمی)
 * 3. Four-iwan Jameh Mosque & mudbrick desert skyline (مسجد جامع چهارایوانی و بافت خشتی)
 */
export const ZavarehBackdrop: React.FC<ZavarehBackdropProps> = ({ subtle = false }) => {
  const opacityScale = subtle ? 0.55 : 1;

  return (
    <div
      className="fixed inset-0 pointer-events-none overflow-hidden -z-10"
      aria-hidden="true"
      style={{ opacity: opacityScale }}
    >
      {/* Warm Desert Horizon & Turquoise Azure Sky Gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(196, 224, 230, 0.42) 0%, rgba(245, 239, 228, 0.92) 48%, rgba(235, 219, 192, 0.96) 100%)',
        }}
      />

      {/* Soft Desert Sun Glow */}
      <div
        className="animate-gentle-glow absolute -top-24 left-1/2 -translate-x-1/2 w-[460px] h-[460px] rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(232, 184, 96, 0.28) 0%, rgba(232, 184, 96, 0.06) 55%, transparent 72%)',
        }}
      />

      {/* Top-Right Rotating Eight-Lobed Turquoise Fountain Rosette (حوض هشت‌پر) */}
      <svg
        viewBox="0 0 240 240"
        className="animate-spin-slow absolute -top-20 -right-20 w-64 h-64 sm:w-80 sm:h-80 text-teal-800/18"
        fill="none"
      >
        <g stroke="currentColor" strokeWidth="1.4">
          <circle cx="120" cy="120" r="102" strokeDasharray="4 5" />
          <circle cx="120" cy="120" r="82" />
          {/* 8-lobed fountain petals */}
          {Array.from({ length: 8 }).map((_, idx) => (
            <g key={`lobe-${idx}`} transform={`rotate(${idx * 45} 120 120)`}>
              <path
                d="M 120 34 C 138 34, 146 54, 134 68 C 127 76, 113 76, 106 68 C 94 54, 102 34, 120 34 Z"
                fill="rgba(15, 118, 110, 0.08)"
              />
              <path d="M 120 74 L 120 120" strokeDasharray="2 3" />
            </g>
          ))}
          <circle cx="120" cy="120" r="26" fill="rgba(180, 120, 32, 0.09)" />
        </g>
      </svg>

      {/* Top-Left Counter-Rotating Seljuk Stucco Arabesque Rosette (گچ‌بری اسلیمی) */}
      <svg
        viewBox="0 0 240 240"
        className="animate-spin-slow-reverse absolute -top-24 -left-24 w-64 h-64 sm:w-80 sm:h-80 text-amber-900/16"
        fill="none"
      >
        <g stroke="currentColor" strokeWidth="1.3">
          <circle cx="120" cy="120" r="98" />
          <circle cx="120" cy="120" r="76" strokeDasharray="3 4" />
          {Array.from({ length: 12 }).map((_, idx) => (
            <g key={`stucco-${idx}`} transform={`rotate(${idx * 30} 120 120)`}>
              <path d="M 120 26 Q 134 52 120 72 Q 106 52 120 26 Z" />
              <circle cx="120" cy="48" r="3" fill="currentColor" />
            </g>
          ))}
        </g>
      </svg>

      {/* Drifting Golden Lantern / Sunlight Motes */}
      {!subtle &&
        MOTES.map((mote, i) => (
          <span
            key={`mote-${i}`}
            style={{
              left: mote.left,
              bottom: mote.bottom,
              animationDelay: mote.delay,
              animationDuration: mote.duration,
            }}
            className={`animate-float-mote absolute rounded-full bg-amber-500/45 ${mote.size}`}
          />
        ))}

      {/* Bottom Zavareh Historic Mudbrick & Four-Iwan Mosque Skyline */}
      <svg
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        className="absolute bottom-0 inset-x-0 w-full h-32 sm:h-44 text-[#6d4f32]/18"
        fill="currentColor"
      >
        {/* Distant desert mountains */}
        <path
          d="M0 155 Q 210 112 420 145 T 920 138 T 1440 150 L 1440 220 L 0 220 Z"
          fill="rgba(138, 107, 72, 0.10)"
        />

        {/* Mudbrick rooftops, domes, windcatchers & Jameh Mosque Four-Iwan profile */}
        <path d="M0 220 L0 172 L58 172 L58 154 L92 154 L92 170 L138 170 L138 136 L146 136 L146 118 L184 118 L184 136 L192 136 L192 168 L250 168 C262 142 296 142 308 168 L360 168 L360 144 L415 144 L415 162 L475 162 L475 112 L515 112 L515 104 L535 104 L535 138 C565 92 615 92 645 138 L665 138 L665 96 L748 96 L748 148 L792 148 L792 84 L824 84 L824 146 L865 146 C885 115 925 115 945 146 L995 146 L995 160 L1055 160 L1055 132 L1102 132 L1102 165 L1162 165 C1176 140 1206 140 1220 165 L1285 165 L1285 144 L1342 144 L1342 166 L1440 166 L1440 220 Z" />

        {/* Recessed Pointed Iwan Arch Cutouts */}
        <g fill="#f2e7d3" fillOpacity="0.65">
          <path d="M 684 190 L 684 134 Q 706 112 728 134 L 728 190 Z" />
          <path d="M 578 195 L 578 152 Q 605 130 632 152 L 632 195 Z" />
          <path d="M 885 195 L 885 154 Q 905 136 925 154 L 925 195 Z" />
        </g>

        {/* Subtle Turquoise Dome Accent on Jameh Mosque */}
        <path
          d="M 556 138 C 578 96 632 96 654 138 Z"
          fill="rgba(15, 118, 110, 0.16)"
        />
      </svg>
    </div>
  );
};
