# Describe the missing capability

Search for the operation that is missing, not for the user's prompt. Use the **action, the service when known, and the object or constraint**: `create Stripe invoice`, `read CI job logs`, `permanently redact PDF text`.

- Leave out parcel numbers, post text, names, email addresses, paths and anything else about this one task.
- Pass `--service` when the user named one, and `--operation write` to change something or `read` to fetch it.
- Search skills and plugins together unless the user named a format.
- Pass `--offline` to limit results to skills that work without network access, and `--platform windows|macos|linux` when it matters. The search itself always goes to AtlasVerb: when the query itself must not leave this computer, do not search at all.
- Similar topics can be opposite operations. Sending a draft is not creating one; drawing over text does not redact it. Keep forbidden effects out of the query and check them against the result.
- For the user's own account in an unknown service ("update our CRM"), ask which service first.
- For a task with several steps, search only for the step that is missing.

| User goal | Query |
| --- | --- |
| "Post something on Twitter." | `publish posts tweets to Twitter X account`, service `twitter`, operation `write` |
| "Track this USPS shipment." | `USPS package shipment tracking delivery status`, service `usps`, operation `read` |
| "Change a price in my Shopify store." | `Shopify update product price`, service `shopify`, operation `write` |
| "Design a landing page." | `frontend design responsive interface typography layout` |

Pick the result whose summary covers the exact operation and service. Popularity does not make up for doing something else.
