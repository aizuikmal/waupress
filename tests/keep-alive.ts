// Every fetch() of the test process on a connection of its own, closed after the answer (`Connection: close`). The reference's
// Apache closes an idle kept-alive socket after its KeepAliveTimeout (5 s), and the sync wp-cli calls between two requests
// (execFileSync) block the event loop for longer: the next request then went out on a socket the server had closed meanwhile
// ("other side closed", EPIPE). undici's own Agent (the major version Node's fetch is built on) set as fetch's global dispatcher,
// pipelining 0: no keep-alive. Imported by playwright.config.ts (the runner and each worker) and the test helpers.
import { Agent, setGlobalDispatcher } from 'undici7';

setGlobalDispatcher(new Agent({ pipelining: 0 }));
