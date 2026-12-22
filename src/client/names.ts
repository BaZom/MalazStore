/** "أحمد محمد" → "أحمد" */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** Avatar letters, as in the mockups: "أحمد محمد" → "أح". */
export const initials = (name: string) => firstName(name).slice(0, 2);
