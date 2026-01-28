--cf850e89d11ca14fffe64fe004703e6bd15fd3f8c41c454d1c6f0839cc4e
Content-Disposition: form-data; name="index.js"

var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// index.js
var BASE = "https://api.hubapi.com";
var DF2HS = {
  data_contact_first_name: "firstname",
  data_contact_last_name: "lastname",
  data_contact_linkedin_url: "hublead_linkedin_profile_url",
  data_contact_linkedin_uid: "linkedin_uid",
  data_contact_headline: "headline",
  data_contact_location: "location",
  data_contact_picture: "profile_picture_url",
  data_conversation_latest_content: "last_message",
  data_conversation_latest_timestamp: "last_message_ts",
  data_conversation_starred: "is_starred",
  data_conversation_status: "conversation_status",
  data_conversation_state: "conversation_state",
  data_kondo_url: "kondo_url",
  data_kondo_note: "kondo_note"
};
var LABELS_COL = "data_kondo_labels";
var PROPERTY_SPECS = {
  hublead_linkedin_profile_url: { label: "LinkedIn profile URL", type: "string", fieldType: "text" },
  linkedin_uid: { label: "LinkedIn UID", type: "string", fieldType: "text", hasUniqueValue: true },
  headline: { label: "Headline", type: "string", fieldType: "text" },
  location: { label: "Location", type: "string", fieldType: "text" },
  profile_picture_url: { label: "Profile picture URL", type: "string", fieldType: "text" },
  last_message: { label: "Last message", type: "string", fieldType: "textarea" },
  last_message_ts: { label: "Last message timestamp", type: "datetime", fieldType: "date" },
  is_starred: { label: "Conversation starred", type: "bool", fieldType: "booleancheckbox" },
  conversation_status: { label: "Conversation status", type: "string", fieldType: "text" },
  conversation_state: { label: "Conversation state", type: "string", fieldType: "text" },
  kondo_url: { label: "Kondo URL", type: "string", fieldType: "text" },
  kondo_note: { label: "Kondo note", type: "string", fieldType: "textarea" },
  kondo_label_name: { label: "Kondo label name", type: "string", fieldType: "text" },
  kondo_label_at: { label: "Kondo label at", type: "string", fieldType: "text" },
  sending_account: { label: "Sending Account", type: "enumeration", fieldType: "select" }
};
var index_default = {
  async fetch(req, env) {
    try {
      if (req.method === "OPTIONS") return new Response(null, { headers: cors() });
      if (req.method !== "POST") return new Response("POST only", { status: 405, headers: cors() });
      const token = env.HUBSPOT_ACCESS_TOKEN || env.HUBSPOT_TOKEN;
      if (!token) return j({ error: "Missing HUBSPOT_TOKEN" }, 400);
      let body;
      try {
        body = await req.json();
      } catch {
        return j({ error: "Invalid JSON" }, 400);
      }
      const row = await toSingleObject("data" in body ? body.data : body);
      if (!row) return j({ error: "No record" }, 400);
      const accountEmail = body.event?.email;
      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      };
      if (env.ENABLE_PROPERTY_CREATE === "1") {
        for (const [name, spec] of Object.entries(PROPERTY_SPECS)) {
          await ensureProperty(name, spec, headers);
        }
      }
      const res = await upsertRow(row, accountEmail, headers);
      return j(res, 200);
    } catch (e) {
      return j({ error: "Unhandled", message: String(e?.message || e) }, 500);
    }
  }
};
async function upsertRow(row, accountEmail, headers) {
  log("---- Processing new row ----");
  const wantProps = ["hs_object_id", "firstname", "lastname", "hublead_linkedin_profile_url", "linkedin_uid", "sending_account"];
  let contact = null;
  const uid = toStr(sget(row, "data_contact_linkedin_uid")) ?? toStr(sget(row, "contact_linkedin_uid"));
  if (uid) {
    const rs = await hsSearch("linkedin_uid", uid, wantProps, headers);
    contact = first(rs);
  }
  if (!contact) {
    const url = toStr(sget(row, "data_contact_linkedin_url")) ?? toStr(sget(row, "contact_linkedin_url"));
    if (url) {
      const rs = await hsSearch("hublead_linkedin_profile_url_temp", url, wantProps, headers);
      contact = first(rs);
    }
  }
  if (!contact) {
    const fn = toStr(sget(row, "data_contact_first_name")) ?? toStr(sget(row, "contact_first_name"));
    const ln = toStr(sget(row, "data_contact_last_name")) ?? toStr(sget(row, "contact_last_name"));
    if (fn && ln && isValidLastName(ln)) {
      const rs = await hsSearchByNameContains(fn, ln, wantProps, headers);
      contact = first(rs);
    }
  }
  const props = buildProps(row, accountEmail, contact);
  if (!contact) {
    log("No existing contact found. Creating new one.");
    const r = await fetch(`${BASE}/crm/v3/objects/contacts`, {
      method: "POST",
      headers,
      body: JSON.stringify({ properties: props })
    });
    const out = await safeBody(r);
    return { action: "create", http: r.status, hubspot: out, props };
  } else {
    log(`Contact found: ${contact.id}. Updating.`);
    const r = await fetch(`${BASE}/crm/v3/objects/contacts/${contact.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ properties: props })
    });
    const out = await safeBody(r);
    return { action: "update", id: contact.id, http: r.status, hubspot: out, props };
  }
}
__name(upsertRow, "upsertRow");
function buildProps(row, accountEmail, contact) {
  const props = {};
  for (const [dfCol, hsProp] of Object.entries(DF2HS)) {
    const val = sget(row, dfCol, sget(row, dfCol.replace(/^data_/, "")));
    if (val == null) continue;
    if (hsProp === "hublead_linkedin_profile_url" || hsProp === "linkedin_uid") continue;
    props[hsProp] = val;
  }
  const labels = sget(row, LABELS_COL, sget(row, "kondo_labels", []));
  Object.assign(props, pickLatestLabel(labels));
  if (accountEmail) {
    const account = getAccountFromEmail(accountEmail);
    if (account) {
      props["sending_account"] = account;
    } else {
      log(`Unmapped email encountered: ${accountEmail}`);
    }
  }
  const incomingUrl = toStr(sget(row, "data_contact_linkedin_url") ?? sget(row, "contact_linkedin_url"));
  const incomingUid = toStr(sget(row, "data_contact_linkedin_uid") ?? sget(row, "contact_linkedin_uid"));
  const currentUrl = contact?.properties?.hublead_linkedin_profile_url;
  const currentUid = contact?.properties?.linkedin_uid;
  if (incomingUrl && !toStr(currentUrl)) {
    props["hublead_linkedin_profile_url"] = incomingUrl;
  }
  if (incomingUid && !toStr(currentUid)) {
    props["linkedin_uid"] = incomingUid;
  }
  log(`Final props for record: ${JSON.stringify(props)}`);
  return props;
}
__name(buildProps, "buildProps");
function getAccountFromEmail(email) {
  if (!email) return null;
  const lower = String(email).trim().toLowerCase();
  if (lower.includes("aronchick")) return "david";
  if (lower.includes("david")) return "david";
  if (lower.includes("mahmoud")) return "mahmoud";
  if (lower.includes("walid")) return "walid";
  if (lower.includes("jason")) return "Jason";
  return null;
}
__name(getAccountFromEmail, "getAccountFromEmail");
async function hsSearch(prop, value, props, headers) {
  log(`Searching by ${prop} = ${value}`);
  const body = { filterGroups: [{ filters: [{ propertyName: prop, operator: "EQ", value }] }], properties: props, limit: 5 };
  const r = await fetch(`${BASE}/crm/v3/objects/contacts/search`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const json = await safeBody(r);
  const res = json && json.results || [];
  log(`Found ${res.length} results for ${prop}`);
  return res;
}
__name(hsSearch, "hsSearch");
async function hsSearchByNameContains(fn, ln, props, headers) {
  log(`Searching by name contains: ${fn} ${ln}`);
  const body = {
    filterGroups: [{
      filters: [
        { propertyName: "firstname", operator: "CONTAINS_TOKEN", value: String(fn) },
        { propertyName: "lastname", operator: "CONTAINS_TOKEN", value: String(ln) }
      ]
    }],
    properties: props,
    limit: 10
  };
  const r = await fetch(`${BASE}/crm/v3/objects/contacts/search`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const json = await safeBody(r);
  const res = json && json.results || [];
  log(`Found ${res.length} results for name search`);
  return res;
}
__name(hsSearchByNameContains, "hsSearchByNameContains");
async function ensureProperty(name, spec, headers) {
  let r = await fetch(`${BASE}/crm/v3/properties/contacts/${name}`, { headers, method: "GET" });
  if (r.status === 200) {
    const existing = await r.json().catch(() => ({}));
    if (spec?.hasUniqueValue && !existing?.hasUniqueValue) log(`Property '${name}' exists but is not unique.`);
    return;
  }
  if (![404, 410].includes(r.status)) {
    const t = await r.text().catch(() => "");
    throw new Error(`Read property ${name} failed ${r.status}: ${t}`);
  }
  const s = { label: name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), type: "string", fieldType: "text", ...spec || {} };
  const body = { name, label: s.label, type: s.type, fieldType: s.fieldType, groupName: "contactinformation", ...s.hasUniqueValue ? { hasUniqueValue: true } : {} };
  log(`Creating property: ${name}`);
  for (let i = 0; i < 5; i++) {
    r = await fetch(`${BASE}/crm/v3/properties/contacts`, { method: "POST", headers, body: JSON.stringify(body) });
    if ([200, 201, 409].includes(r.status)) return;
    if ([429, 502, 503, 504].includes(r.status)) {
      await backoff(i);
      continue;
    }
    const t = await r.text().catch(() => "");
    throw new Error(`Create property ${name} failed ${r.status}: ${t}`);
  }
}
__name(ensureProperty, "ensureProperty");
function log(m) {
  try {
    console.log("[LOG]", m);
  } catch {
  }
}
__name(log, "log");
function backoff(i) {
  return new Promise((r) => setTimeout(r, Math.min(2 ** i, 8) * 1e3));
}
__name(backoff, "backoff");
function isNA(v) {
  return v == null || typeof v === "number" && Number.isNaN(v);
}
__name(isNA, "isNA");
function sget(obj, key, def = void 0) {
  const v = obj?.[key];
  return isNA(v) ? def : v;
}
__name(sget, "sget");
function toStr(v) {
  if (isNA(v)) return null;
  const s = String(v).trim();
  return s || null;
}
__name(toStr, "toStr");
function isValidLastName(s) {
  if (!s) return false;
  const t = String(s).trim().toLowerCase();
  return !["-", "null", "none"].includes(t);
}
__name(isValidLastName, "isValidLastName");
function first(a) {
  return Array.isArray(a) && a.length ? a[0] : null;
}
__name(first, "first");
function pickLatestLabel(labels) {
  if (!Array.isArray(labels)) return {};
  const items = labels.filter((x) => x && typeof x === "object");
  if (!items.length) return {};
  const score = /* @__PURE__ */ __name((d) => {
    try {
      const z = String(d?.kondo_labeled_at || "");
      if (!z) return null;
      const ts = Date.parse(z);
      return Number.isFinite(ts) ? ts : null;
    } catch {
      return null;
    }
  }, "score");
  const withTs = items.map((d) => [score(d), d]).filter((t) => t[0] != null);
  if (withTs.length) {
    const best = withTs.reduce((a, b) => a[0] > b[0] ? a : b)[1];
    log(`Latest label: ${JSON.stringify(best)}`);
    return { kondo_label_name: toStr(best.kondo_label_name), kondo_label_at: toStr(best.kondo_labeled_at) };
  }
  const any = items.find((d) => d?.kondo_label_name);
  return any ? { kondo_label_name: toStr(any.kondo_label_name), kondo_label_at: null } : {};
}
__name(pickLatestLabel, "pickLatestLabel");
async function toSingleObject(input) {
  if (typeof input === "string") {
    try {
      const j2 = JSON.parse(input);
      return Array.isArray(j2) ? j2[0] : j2;
    } catch {
      const line = input.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      return line ? JSON.parse(line) : null;
    }
  }
  if (Array.isArray(input)) return input[0] || null;
  if (input && typeof input === "object") return input;
  return null;
}
__name(toSingleObject, "toSingleObject");
async function safeBody(res) {
  try {
    return await res.clone().json();
  } catch {
  }
  try {
    return await res.clone().text();
  } catch {
  }
  return null;
}
__name(safeBody, "safeBody");
function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type"
  };
}
__name(cors, "cors");
function j(o, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...cors(), "Content-Type": "application/json" } });
}
__name(j, "j");
export {
  index_default as default
};
//# sourceMappingURL=index.js.map

--cf850e89d11ca14fffe64fe004703e6bd15fd3f8c41c454d1c6f0839cc4e--
