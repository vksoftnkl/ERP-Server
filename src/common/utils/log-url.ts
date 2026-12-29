/** GET /whatsapp/parties/stopped is asked with a customer's phone number, which has no place in a log. */
const PRIVATE_QUERY = /\/whatsapp\/parties\/stopped\/?\?/i;

/** The address of a request as a log line shows it. */
export const logUrl = (url: string): string => (PRIVATE_QUERY.test(url) ? url.split('?')[0] : url);
