export function UrgencyBadge({ level }: { level: string }) {
  const cls = level === "RED" ? "badge-red"
    : level === "ORANGE" ? "badge-orange"
    : level === "YELLOW" ? "badge-yellow"
    : "badge-green";
  return <span className={cls}>{level}</span>;
}
