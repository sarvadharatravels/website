# Sarathi conversational AI — separate deployment

The flight UI defaults to an on-device, multilingual, context-aware guide. It shows real
displayed fares, rules and verified booking state without sending anything to an AI model.
A separate AI worker can answer **general travel/navigation questions** in conversational
language once enabled. Payment, cancellation amounts, current fares, ticket issuance and
other booking-specific guidance stay grounded in the existing booking page, not an LLM.

## Owner-controlled activation

1. Choose the OpenAI API or Cloudflare Workers AI provider. Configure spending controls in
   the provider account before enabling this public chat. API billing is separate from ChatGPT.
2. On the owner's authenticated Cloudflare machine copy `wrangler.example.toml` to
   `wrangler.toml`. Choose unused rate limit namespace IDs. Configure the provider and
   a model available in that account. For OpenAI, run
   `npx wrangler secret put OPENAI_API_KEY` and enter the **owner's API project key**
   in the secure terminal prompt. Never put it into HTML, Git, chat, or browser storage.
   For Workers AI configure the binding and an AI Gateway with an owner-set spend limit.
3. Deploy the new standalone worker with `npx wrangler deploy` from this directory.
   Do not overwrite or change the existing TBO worker. Verify OPTIONS, POST,
   CORS denial, request-size limit, provider timeout, rate-limit responses and cost monitoring.
4. Only after the endpoint is verified, add the owner's real HTTPS URL ending
   in `/chat` in flights.html:
   `<meta name="sarathi-ai-endpoint" content="https://REAL-WORKER-HOST/chat" />`.
   The server-only secret is never in the client.
5. Review the site's privacy notice and ensure it describes the chosen AI provider;
   enable natural conversation only with the visitor's opt-in. Do not enable remote
   chat for passengers' names or dates of birth, payment data, PNRs, or private booking details.
6. Monitor API spend and errors, and keep a kill switch (remove the meta tag). CORS is
   not authentication; the Cloudflare rate-limit bindings are per location, not a hard
   account-wide budget. Set provider-side budget/usage controls and appropriate edge
   bot/WAF protection before opening this endpoint to public production traffic.
   If stronger quota enforcement is required, add a durable global quota before launch.

No credentials or live model calls were used in the branch's tests. The example
configuration is intentionally not ready to deploy until owner selects a provider,
model, limits and secret/binding. Browser fallback continues functioning if AI times out.
