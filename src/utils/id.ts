/** Unique id. `crypto.randomUUID` is missing when the page is opened over plain http, for example from a phone in the same Wi-Fi. */
export const uid = (): string => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
