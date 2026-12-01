export default function VerifiedBadge({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Verified"
      className="shrink-0"
    >
      <path
        d="M12 1.6l2.6 2.1 3.3-.5.9 3.2 2.9 1.7-1.3 3.1 1.3 3.1-2.9 1.7-.9 3.2-3.3-.5L12 22.4l-2.6-2.1-3.3.5-.9-3.2-2.9-1.7L3.6 12 2.3 9.2l2.9-1.7.9-3.2 3.3.5L12 1.6z"
        fill="#1A66D9"
      />
      <path
        d="M7.7 12.2l2.7 2.7 5.8-5.8"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
