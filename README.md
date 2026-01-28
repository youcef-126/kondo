# kondo

Webhook receiver that syncs conversation data from Kondo (LinkedIn inbox tool) to HubSpot with intelligent contact matching.

## Purpose

Accepts webhook data from Kondo and creates/updates HubSpot contacts with LinkedIn conversation data, using multi-strategy contact matching.

## Features

- **30+ Field Mappings**: Maps Kondo fields to HubSpot properties
- **Multi-Strategy Contact Matching**:
  1. LinkedIn UID lookup
  2. LinkedIn URL lookup (normalized)
  3. Name-based search (CONTAINS_TOKEN)
- **Label Handling**: Picks latest Kondo label by timestamp
- **Sending Account Mapping**: Maps email addresses to HubSpot enum values (david, mahmoud, walid, jason)
- **Dynamic Property Creation**: Creates HubSpot properties if `ENABLE_PROPERTY_CREATE=1`
- **LinkedIn URL/UID Protection**: Only updates if not already set in HubSpot
- **Last Name Validation**: Filters out invalid values ("-", "null", "none")
- **Backoff Retry Logic**: Handles rate limits with exponential backoff
- **CORS Enabled**: Supports cross-origin requests

## Quick Start

### Webhook Endpoint

```bash
curl -X POST https://kondo.YOUR-SUBDOMAIN.workers.dev/ \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "linkedin_url": "https://linkedin.com/in/johndoe",
    "linkedin_uid": "johndoe",
    "email": "john@example.com",
    "label": "hot_lead",
    "sending_account": "mahmoud@expanso.io"
  }'
```

### Response

```json
{
  "success": true,
  "hubspotContactId": "123456",
  "action": "updated"
}
```

## Endpoints

### `POST /`
Receives Kondo webhook data and syncs to HubSpot.

**Request Body**: JSON object with Kondo field mappings

**Response**: JSON with sync status and HubSpot contact ID

### `OPTIONS /`
CORS preflight handler.

## Field Mapping

### Kondo → HubSpot

| Kondo Field | HubSpot Property | Notes |
|------------|------------------|-------|
| `name` | `firstname`, `lastname` | Split on space |
| `linkedin_url` | `hublead_linkedin_profile_url` | Normalized URL |
| `linkedin_uid` | `linkedin_uid` | Only if not set |
| `email` | `email` | Primary identifier |
| `company` | `company` | Company name |
| `title` | `jobtitle` | Job title |
| `label` | `linkedin_inbox_label` | Latest label |
| `sending_account` | `sending_account` | Mapped to enum |
| `latest_message_timestamp` | `latest_message_timestamp` | Milliseconds |
| `messages_received_count` | `messages_received_count` | Number |
| `messages_sent_count` | `messages_sent_count` | Number |
| `profile_picture` | `profile_picture` | Image URL |
| `thread_url` | `kondo_url` | Conversation URL |
| `about_section` | `about_section` | Profile bio |
| `headline` | `linkedin_headline` | LinkedIn headline |
| `location` | `location` | Geographic location |
| `occupation` | `occupation` | Current role |
| `premium_status` | `premium_status` | Boolean |
| `has_public_email` | `has_public_email` | Boolean |
| `img_url` | `img_url` | Image URL |

### Sending Account Enum Values

- `mahmoud@expanso.io` → `mahmoud`
- `david@expanso.io` → `david`
- `walid@expanso.io` → `walid`
- `jason@expanso.io` → `jason`

## Contact Matching Strategy

The worker searches for existing contacts in this order:

1. **LinkedIn UID**: Direct match on `linkedin_uid` property
2. **LinkedIn URL**: Normalized URL match (with/without trailing slash)
3. **Name Search**: CONTAINS_TOKEN search on full name

If no match is found, a new contact is created.

## Environment Variables

### Required (Currently Hardcoded)

**WARNING**: This worker has hardcoded HubSpot token that needs to be moved to environment variables.

- `HUBSPOT_TOKEN` - HubSpot Private App Token (set via `wrangler secret put`)

### Optional

- `ENABLE_PROPERTY_CREATE` - Set to "1" to enable automatic property creation

### Configuration

```bash
npx wrangler secret put HUBSPOT_TOKEN
npx wrangler secret put ENABLE_PROPERTY_CREATE
```

## Label Handling

Kondo sends labels as an array:
```json
{
  "label": [
    {"value": "prospect", "timestamp": 1640000000000},
    {"value": "hot_lead", "timestamp": 1640100000000}
  ]
}
```

The worker picks the label with the latest timestamp (`hot_lead` in this example).

## Property Auto-Creation

When `ENABLE_PROPERTY_CREATE=1`, the worker automatically creates missing HubSpot properties with appropriate configurations:

- Text fields for strings
- Number fields for counts
- Boolean fields for flags
- Datetime fields for timestamps

## Deployment

1. Navigate to worker directory:
```bash
cd kondo
```

2. Configure secrets:
```bash
npx wrangler secret put HUBSPOT_TOKEN
```

3. Deploy to Cloudflare Workers:
```bash
npx wrangler deploy
```

## Dashboard Link

Access your worker in the Cloudflare dashboard:
```
https://dash.cloudflare.com/?to=/:account/workers/services/view/kondo
```

## External Services

- **HubSpot CRM API v3**: Contact creation/update and property management
- **Kondo**: LinkedIn inbox management tool (webhook source)

## Rate Limiting

- Implements exponential backoff retry logic for HubSpot rate limits
- Waits 2s, 4s, 8s on successive 429 errors

## Error Handling

The worker handles:
- Missing required fields (logs warnings, continues)
- Invalid last name values (filters out "-", "null", "none")
- HubSpot API errors (returns detailed error messages)
- Malformed JSON payloads

## GitHub Sync

This worker is NOT automatically synced with GitHub. To update the code in version control:

1. Make changes locally in `/Users/joe/work/cloudflare-workers/kondo/`
2. Test the worker
3. Manually commit and push changes to GitHub
4. Deploy to Cloudflare using `npx wrangler deploy`

## Development

### Testing Locally

```bash
npx wrangler dev
```

Then trigger via:
```bash
curl -X POST http://localhost:8787/ \
  -H "Content-Type: application/json" \
  -d '{"name":"Test User","email":"test@example.com","linkedin_url":"https://linkedin.com/in/test"}'
```

### Viewing Logs

```bash
npx wrangler tail
```

## Common Use Cases

### Kondo Webhook Integration
Configure Kondo to send webhook events to this worker's URL whenever:
- New LinkedIn connections are made
- Messages are sent/received
- Contact labels are updated

### Contact Enrichment
Use Kondo data to enrich HubSpot contacts with:
- LinkedIn conversation history
- Message counts
- Latest interaction timestamps
- LinkedIn profile data

## Notes

- LinkedIn URL and UID are protected (only set if empty in HubSpot)
- Name splitting handles multi-word names by taking first word as first name, rest as last name
- CORS is enabled for web application integrations
- Property creation requires explicit opt-in via `ENABLE_PROPERTY_CREATE=1`

## TODO

- [ ] Move hardcoded HubSpot token to environment variable
- [ ] Add support for batch contact updates
- [ ] Implement webhook signature verification for security
- [ ] Add structured logging for better observability
