# Buyer tracker

The owner deck shows a Buyer tracker tile only when the signed-in token is Michael's (an approver). Ed's token and the lead-manager phones never receive the list. The names and history live in the private repo `michaelfichman/clt-buyer-tracker`, file `buyer_tracker.json`. This repo holds the shape and a fake sample only.

`test/buyer-tracker.sample.json` is fake. Do not put a real buyer in this repo.

## JSON

```json
{
  "properties": [
    {
      "id": "timber-ridge",
      "address": "108 Timber Ridge Dr, Raeford",
      "offerDeadline": "2026-12-31"
    }
  ],
  "buyers": [
    {
      "name": "Alex Rivera",
      "company": "Northline Capital",
      "property": "timber-ridge",
      "status": "New lead",
      "vetting": "Not started",
      "last_action": "Asked what the assignment fee looks like",
      "next_step": "Wait for owner OK, then send the packet",
      "history": [
        { "date": "2026-12-10", "type": "note", "text": "Introduced by the assistant." }
      ]
    }
  ]
}
```

`property` is the property `id`. One `offerDeadline` per property, as `YYYY-MM-DD`.

Buyer fields:

| field | meaning |
|---|---|
| `name` | person |
| `company` | company, or `""` |
| `property` | property `id` |
| `status` | pipeline status, one of the values below |
| `vetting` | one of Not started, Waiting, Cleared, Caution, Hold |
| `last_action` | short line for the list |
| `next_step` | what happens next |
| `history` | `{date, type, text}` oldest first. `type` is `note`, `message`, or `status` |

Status values:

- New lead
- Waiting on vetting
- Needs send - waiting on owner OK
- Sent
- Replied - needs our reply
- Replied - handled
- Offer received
- On hold/Avoid
- Owner handling

Do not put phone numbers or email addresses in any field. The endpoint drops keys named phone or email (any spacing or punctuation, including `phone_number` and `e-mail`) and replaces phone-number and email patterns in every remaining string, including `last_action`, `next_step`, and `history[].text`. A date such as `2026-12-31` and a street number such as `108` are left as written.

## How a read works

`Code-owner.gs` `doGet`, only when `approver` is true, fetches:

`https://api.github.com/repos/michaelfichman/clt-buyer-tracker/contents/buyer_tracker.json`

The GitHub token is Script Property `BUYER_TRACKER_PAT`. It is not in this repo. The request sends `Authorization: Bearer` and `Accept: application/vnd.github.raw`. A contents-API JSON envelope (base64 `content`) is accepted too.

On success the payload gains `buyerTracker` (`properties` and `buyers`) and `buyerTrackerError: ""`. Ed's payload omits both keys. If the property is missing, the file is missing, the token is rejected, or the JSON cannot be parsed, Michael's payload is still `ok: true` with the rest of the deck, `buyerTracker: null`, and a short `buyerTrackerError`. The tile then opens that message.

The deck refetches every 60 seconds while it is open, and again when the phone app comes forward. A commit to the private repo shows up on the next fetch. Nothing is pushed to that repo from this one.

## Redeploy (Michael)

Do this in the owner Apps Script project (KPI Staging workbook → Extensions → Apps Script), the one `index.html` already calls. Do not make a new deployment.

1. On GitHub, create a fine-grained personal access token. Resource owner: `michaelfichman`. Repository access: only `clt-buyer-tracker`. Permission: Contents, Read-only. No other permissions. Copy the token once. It does not go in git.
2. In the Apps Script project, open Project Settings → Script properties → Add script property. Property: `BUYER_TRACKER_PAT`. Value: the token. Save. A later paste of `Code.gs` does not clear Script properties.
3. Copy the live `TOKENS` values out of the editor first (Michael's and Ed's). The file in git has placeholders and will not authorize anyone.
4. Paste `apps-script/Code-owner.gs` over the editor's `Code.gs`.
5. Put the live tokens back. Michael's token maps to `Michael Fichman`, Ed's to `Edward Peugh`. `APPROVERS` stays `['Michael Fichman']`.
6. Save (Cmd-S). An unsaved paste deploys nothing.
7. Deploy → Manage deployments → pencil on the deployment whose `/exec` URL the deck already uses → Version: New version → Deploy. Do not choose New deployment. A new deployment mints a new URL and the home-screen app keeps calling the old one.
8. Check the live `/exec`. Michael's token: `ok: true`, and `buyerTracker` is the list (or `buyerTrackerError` if the property or the file is missing). Ed's token: `ok: true`, and neither `buyerTracker` nor `buyerTrackerError` is present. A bad token is still `{"ok":false,"error":"unauthorized"}`. The other tabs are unchanged.

The tile ships when this repo's `index.html` is on `main` (GitHub Pages). Merging is a separate step. Until then the phone keeps the current deck. An old client ignores the new keys. A new client with the old script simply does not show the tile.
