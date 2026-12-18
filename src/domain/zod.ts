// Zod without its eval-based speed-up. The Content-Security-Policy forbids eval, and Zod's
// one-time `new Function` probe would log a CSP violation in the browser; the schemas here are
// small, so the plain parser costs nothing noticeable. Import z from this module, never from
// "zod" directly: Zod reads the setting when a schema is built, so it must run first.
import { z } from "zod";

z.config({ jitless: true });

export { z };
