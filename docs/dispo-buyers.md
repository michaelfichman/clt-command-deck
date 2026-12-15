# Dispo Buyers

The owner deck shows a **Dispo Buyers** tile to Michael and Ed. There is no new bottom-bar button. Lead-manager phones (`lm.html`) never receive the list.

The names are not in this repo. `Code-owner.gs` reads GoHighLevel opportunities for one pipeline and returns an allowlisted record. The token is Script Property `GHL_DISPO_READ_TOKEN`. It is not in this file.

## What a buyer record contains

Only these fields:

| field | source |
|---|---|
| `name` | `contact.name` |
| `stage` | pipeline stage id, mapped below |
| `property` | custom field `1Ke72FuZ7KTW16vLCOI4` |
| `offer` | `monetaryValue`, or `null` |
| `proofOfFunds` | custom field `JLR3BZxYiTfv37AVP7Q1` |
| `gate1Result` | custom field `IPfe73NwCyHEnNPL0Scq` |
| `gate1Note` | custom field `C36MWJWat4yQVaUnRd9B`, then scrubbed |
| `closeSpeed` | custom field `b58kGFizzDasWEBRN87N` |
| `buyerSource` | custom field `JNHJuTy8pbEYm2YXmEgv` |

Stage ids:

| id | name |
|---|---|
| `335cfb50-71ea-45d5-991e-618ae54cef00` | Replied |
| `e738f14a-8cc6-43bf-a54d-b74082b33271` | Interested |
| `e4921068-8e7e-41fc-a46b-c8effb47cd55` | Offer In |
| `4777973b-3a39-44c8-b65d-f561f9550917` | Selected |
| `f8623336-b6ba-4d14-a3b7-16df5a0827e2` | Passed |

Any other id is `Other stage`.

Contact email, contact phone, and every other GoHighLevel field are dropped. The output object is built by copying those nine keys and no others. Phone-looking and email-looking text is removed from the Gate 1 note. A number written after `FB profile` stays, including `FB profile (1275292929)`.

## How a read works

`doGet`, after a valid owner token (Michael or Ed), calls:

`GET https://services.leadconnectorhq.com/opportunities/search`

Query: `location_id=8ZyuO8zm2zuGEdBfB70M`, `pipeline_id=cQG16mJOlZWknKDqezEx`, `limit=100`. Further pages use `startAfterId` and `startAfter` from `meta`. Headers: `Authorization: Bearer` and `Version: 2021-07-28`. The token is never placed in the URL.

A successful list is stored in `CacheService` for 300 seconds. A missing token or a failed read is not cached. The deck still returns `ok: true`. `dispoBuyers` is `null` and `dispoBuyersError` is a short sentence. The response body from GoHighLevel is never copied into that sentence.

`kpi_feed` on this endpoint stays unauthorized and does not call GoHighLevel. `Code-LM.gs` does not call it either.

The private integration needs **View Opportunities** only (`opportunities.readonly`). The search response already includes `contact.name` on each opportunity. Do not add a contacts scope. The embedded contact also carries email and phone; those are discarded before the payload is built.

## Redeploy

Do this in the owner Apps Script project (KPI Staging workbook → Extensions → Apps Script), the one `index.html` already calls. Do not make a new deployment. The steps, in plain language, are in the pull request that added this file.
