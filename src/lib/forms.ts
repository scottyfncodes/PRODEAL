/** What a form gets back from a server action. */
export interface FormState { error?: string; done?: string; at?: number }

export const text = (form: FormData, key: string, max = 500): string => {
  const v = form.get(key);
  return typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "";
};
export const texts = (form: FormData, key: string, max = 200): string[] => form.getAll(key).filter((v): v is string => typeof v === "string" && v !== "").map((v) => v.slice(0, max));
export const checked = (form: FormData, key: string): boolean => form.get(key) === "on" || form.get(key) === "1";
export const wholeNumber = (form: FormData, key: string, min: number, max: number): number | null => {
  const n = Number(text(form, key, 12));
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200;
export const done = (message: string): FormState => ({ done: message, at: Date.now() });
/** `at` changes each time, so the same error twice is announced twice. */
export const fail = (message: string): FormState => ({ error: message, at: Date.now() });
