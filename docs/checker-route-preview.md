# Checker route and candidate-first UI

Preview scope only: landing and checker routes, candidate/custom layout order, engineering detail disclosure and stale-result protection. Calculation engine, catalog, quotation, pricing, checkout and payment behavior are unchanged.

- `/` describes the tool and links to `/checker`. Legacy `/#calculator` and `/#order` remain valid anchor destinations on the landing page, each with a link to the checker; hash fragments are not sent to the HTTP server.
- `/checker` is directly navigable and refreshable. `/checker#order` targets the engineering-review section.
- Existing redirects for equipment/community-buy/solar-value stay unchanged.
- The picker is followed by recommended and custom layouts. Engineering specifications, Datasheets and calculation formulas remain available in the disclosure; assumptions and rule findings remain accessible. Calculation results and review CTA are withheld during pending/failed recalculation to prevent presenting an old result for another configuration.
- No checkout draft or public price is implemented as part of this UI preview.
