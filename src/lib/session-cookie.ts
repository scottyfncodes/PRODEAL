/** The __Host- prefix ties the cookie to this exact site over HTTPS. Plain in local development. */
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-prodeal" : "prodeal";
