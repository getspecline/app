export function ListSearch({ label, placeholder, value, onChange }: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="6" /><path d="m13 13 5 5" />
      </svg>
      <input aria-label={label} placeholder={placeholder} type="search" value={value}
        onChange={event => onChange(event.target.value)} />
    </label>
  );
}
