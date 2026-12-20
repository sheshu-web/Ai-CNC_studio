import React from "react";
import type { MachineType, PartTemplate } from "../../types/cnc";

export const MachineTechnicalIllustration: React.FC<{ type: MachineType; active?: boolean }> = ({
  type,
  active = false,
}) => {
  const stroke = active ? "#26C6DA" : "#929EAD";
  const accent = "#26C6DA";

  if (type === "milling") {
    return (
      <svg viewBox="0 0 180 110" className="w-full h-24" fill="none">
        <rect x="20" y="88" width="140" height="10" rx="1" stroke={stroke} strokeWidth="1.4" fill="#10151D" />
        <rect x="44" y="72" width="92" height="16" stroke={stroke} strokeWidth="1.4" fill="#1B2430" />
        <rect x="64" y="62" width="52" height="10" stroke={accent} strokeWidth="1.2" fill="#26C6DA15" />
        <path d="M126 14 H146 V72 H126 Z" stroke={stroke} strokeWidth="1.4" fill="#151C26" />
        <path d="M74 14 H126 V32 H74 Z" stroke={stroke} strokeWidth="1.4" fill="#1B2430" />
        <rect x="82" y="32" width="16" height="16" stroke={stroke} strokeWidth="1.4" fill="#10151D" />
        <path d="M87 48 L93 48 L91 61 L89 61 Z" fill={accent} />
        <line x1="30" y1="78" x2="150" y2="78" stroke={stroke} strokeWidth="0.8" strokeDasharray="3 3" />
        <text x="16" y="22" fill={accent} fontSize="8" fontFamily="IBM Plex Mono">3-AXIS VMC</text>
      </svg>
    );
  }

  if (type === "lathe") {
    return (
      <svg viewBox="0 0 180 110" className="w-full h-24" fill="none">
        <rect x="16" y="76" width="148" height="18" rx="1" stroke={stroke} strokeWidth="1.4" fill="#10151D" />
        <rect x="20" y="24" width="38" height="52" stroke={stroke} strokeWidth="1.4" fill="#1B2430" />
        <rect x="58" y="34" width="14" height="32" stroke={stroke} strokeWidth="1.4" fill="#151C26" />
        <rect x="72" y="42" width="54" height="16" stroke={accent} strokeWidth="1.3" fill="#26C6DA18" />
        <line x1="14" y1="50" x2="164" y2="50" stroke={accent} strokeWidth="0.9" strokeDasharray="5 3" />
        <polygon points="126,50 144,43 144,57" stroke={stroke} strokeWidth="1.3" fill="#1B2430" />
        <rect x="96" y="64" width="24" height="12" stroke={stroke} strokeWidth="1.3" fill="#1B2430" />
        <path d="M106 64 L106 56 L112 58 L112 64" stroke={accent} strokeWidth="1.3" fill={accent} />
        <text x="108" y="22" fill={accent} fontSize="8" fontFamily="IBM Plex Mono">XZ TURNING</text>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 180 110" className="w-full h-24" fill="none">
      <rect x="18" y="78" width="144" height="14" stroke={stroke} strokeWidth="1.4" fill="#10151D" />
      <rect x="36" y="68" width="108" height="10" stroke={accent} strokeWidth="1.1" fill="#26C6DA14" />
      <path d="M36 78 V24 H144 V78" stroke={stroke} strokeWidth="1.5" />
      <rect x="32" y="20" width="116" height="10" stroke={stroke} strokeWidth="1.4" fill="#1B2430" />
      <rect x="80" y="16" width="20" height="30" stroke={stroke} strokeWidth="1.4" fill="#151C26" />
      <path d="M88 46 L92 46 L91 66 L89 66 Z" fill={accent} />
      <text x="18" y="14" fill={accent} fontSize="8" fontFamily="IBM Plex Mono">GANTRY ROUTER</text>
    </svg>
  );
};

export const PartThumbnailSvg: React.FC<{ template: PartTemplate }> = ({ template }) => {
  switch (template) {
    case "mounting_plate":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <rect x="16" y="12" width="88" height="52" rx="4" stroke="#26C6DA" strokeWidth="1.4" fill="#1B2430" />
          <circle cx="28" cy="24" r="5" stroke="#EDF3FA" strokeWidth="1.2" fill="#0B0E13" />
          <circle cx="92" cy="24" r="5" stroke="#EDF3FA" strokeWidth="1.2" fill="#0B0E13" />
          <circle cx="28" cy="52" r="5" stroke="#EDF3FA" strokeWidth="1.2" fill="#0B0E13" />
          <circle cx="92" cy="52" r="5" stroke="#EDF3FA" strokeWidth="1.2" fill="#0B0E13" />
          <line x1="12" y1="38" x2="108" y2="38" stroke="#4285F4" strokeWidth="0.7" strokeDasharray="3 2" />
          <line x1="60" y1="8" x2="60" y2="68" stroke="#4285F4" strokeWidth="0.7" strokeDasharray="3 2" />
        </svg>
      );
    case "spur_gear":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <circle cx="60" cy="38" r="24" stroke="#26C6DA" strokeWidth="2.5" strokeDasharray="4 3" fill="#1B2430" />
          <circle cx="60" cy="38" r="19" stroke="#EDF3FA" strokeWidth="1.2" fill="#151C26" />
          <circle cx="60" cy="38" r="7" stroke="#26C6DA" strokeWidth="1.3" fill="#0B0E13" />
          <rect x="58" y="29" width="4" height="4" fill="#0B0E13" />
        </svg>
      );
    case "stepped_shaft":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <rect x="14" y="28" width="24" height="20" stroke="#929EAD" strokeWidth="1.2" fill="#1B2430" />
          <rect x="38" y="22" width="28" height="32" stroke="#26C6DA" strokeWidth="1.3" fill="#1B2430" />
          <rect x="66" y="16" width="22" height="44" stroke="#EDF3FA" strokeWidth="1.3" fill="#1B2430" />
          <rect x="88" y="25" width="18" height="26" stroke="#929EAD" strokeWidth="1.2" fill="#1B2430" />
          <line x1="8" y1="38" x2="112" y2="38" stroke="#4285F4" strokeWidth="0.8" strokeDasharray="4 2" />
        </svg>
      );
    case "circular_flange":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <circle cx="60" cy="38" r="26" stroke="#26C6DA" strokeWidth="1.4" fill="#1B2430" />
          <circle cx="60" cy="38" r="17" stroke="#4285F4" strokeWidth="0.8" strokeDasharray="3 2" />
          <circle cx="60" cy="38" r="9" stroke="#EDF3FA" strokeWidth="1.3" fill="#0B0E13" />
          {[0, 60, 120, 180, 240, 300].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return <circle key={deg} cx={60 + 17 * Math.cos(rad)} cy={38 + 17 * Math.sin(rad)} r="2.5" fill="#0B0E13" stroke="#EDF3FA" strokeWidth="1" />;
          })}
        </svg>
      );
    case "enclosure":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <rect x="16" y="12" width="88" height="52" rx="6" stroke="#26C6DA" strokeWidth="1.4" fill="#1B2430" />
          <rect x="24" y="20" width="72" height="36" rx="3" stroke="#EDF3FA" strokeWidth="1.1" fill="#0B0E13" />
          <circle cx="20" cy="16" r="1.8" fill="#26C6DA" />
          <circle cx="100" cy="16" r="1.8" fill="#26C6DA" />
          <circle cx="20" cy="60" r="1.8" fill="#26C6DA" />
          <circle cx="100" cy="60" r="1.8" fill="#26C6DA" />
        </svg>
      );
    case "mechanical_bracket":
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <path d="M24 14 H38 V50 H96 V64 H24 Z" stroke="#26C6DA" strokeWidth="1.4" fill="#1B2430" />
          <circle cx="31" cy="28" r="3" fill="#0B0E13" stroke="#EDF3FA" />
          <circle cx="72" cy="57" r="3" fill="#0B0E13" stroke="#EDF3FA" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 76" className="w-full h-full" fill="none">
          <rect x="20" y="42" width="80" height="20" rx="2" stroke="#929EAD" strokeWidth="1.3" fill="#1B2430" />
          <path d="M40 42 V28 A20 20 0 0 1 80 28 V42" stroke="#26C6DA" strokeWidth="1.4" fill="#1B2430" />
          <circle cx="60" cy="28" r="9" stroke="#EDF3FA" strokeWidth="1.3" fill="#0B0E13" />
        </svg>
      );
  }
};
