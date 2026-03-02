"use client";

export default function LocalDateTime({
  value,
  fallback = "N/A",
}: {
  value: string | null;
  fallback?: string;
}) {
  if (!value) return <span>{fallback}</span>;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>{fallback}</span>;

  const formatted = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  return (
    <time dateTime={value} suppressHydrationWarning>
      {formatted}
    </time>
  );
}
