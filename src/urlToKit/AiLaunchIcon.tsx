export function AiLaunchIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Orbital launch ring */}
      <ellipse
        cx="12"
        cy="12"
        rx="9.5"
        ry="4.2"
        transform="rotate(-32 12 12)"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeOpacity="0.88"
      />
      {/* Crisp 4-point AI star */}
      <path
        d="M12 4.1L13.95 10.05L19.9 12L13.95 13.95L12 19.9L10.05 13.95L4.1 12L10.05 10.05L12 4.1Z"
        fill="currentColor"
      />
      {/* Secondary top-right spark */}
      <circle cx="19.2" cy="5.2" r="1.45" fill="currentColor" />
    </svg>
  );
}
